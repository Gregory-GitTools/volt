// Связи и расчёт нагрузок.
// Связи выводятся из положения: блок в клетке питается от шины своего слоя или от ближайшего блока выше в ветке;
// шина — от аппаратов прямо над её столбцами (пустой столбец ничего не соединяет) и через секционные аппараты — от соседних участков.
// Нагрузка считается для каждого узла как сумма всего, что питается через него (худший случай:
// при двух вводах или АВР каждый ввод несёт всю нагрузку шины).
import { FAMILIES } from "./families.js";
import { cellBlock, segAt, isBus } from "./model.js";

const num = (v, d = 0) => (v === "" || v == null || isNaN(+v) ? d : +v);

// что стоит над клеткой (li, col), начиная со слоя li: блок клетки, затем шина заголовка слоя, выше и т. д.;
// near — только сама клетка: так шина ищет, что её питает
export function above(p, li, col, near = false) {
  for (let k = li; k >= 0; k--) {
    const b = cellBlock(p, k, col);
    if (b) return [b.id];
    if (near) return [];
    const s = segAt(p, k, col);
    if (isBus(p, s)) return [s.id];
  }
  return [];
}

export function feeders(p, id) {
  const b = p.blocks[id];
  const li = p.layers.findIndex((l) => l.id === b.layer);
  if (li < 0) return [];
  const l = p.layers[li];
  if (b.head) {
    const s = l.segs.find((x) => x.id === id);
    if (!s || b.conn !== "bus") return [];
    const out = new Set();
    for (let c = s.from; c <= s.to; c++) above(p, li - 1, c, true).forEach((x) => out.add(x));
    for (const t of l.ties) if (t.at === s.from || t.at === s.to + 1) out.add(t.id);
    return [...out];
  }
  if (b.tie) {
    const t = l.ties.find((x) => x.id === id);
    return l.segs.filter((s) => s.to + 1 === t.at || s.from === t.at).map((s) => s.id);
  }
  if (b.col == null) return [];
  const s = segAt(p, li, b.col);
  if (isBus(p, s)) return [s.id];
  return above(p, li - 1, b.col);
}

// все связи схемы: кто кого питает
export function graph(p) {
  const up = {}, down = {};
  for (const id of Object.keys(p.blocks)) down[id] = [];
  for (const id of Object.keys(p.blocks)) {
    up[id] = feeders(p, id);
    for (const f of up[id]) down[f]?.push(id);
  }
  return { up, down };
}

// мощность одного потребителя, кВт и квар
function own(b) {
  const a = b.attrs;
  const kind = FAMILIES[b.fam]?.kind;
  // блок питания для сети — потребитель: выходное напряжение × ток
  if (b.fam === "PW") return { P: (parseFloat(a.UC) * num(a.IN)) / 1000 || 0, Q: 0 };
  if (kind !== "load") return null;
  const cos = Math.min(Math.max(num(a.COS, 1), 0.05), 1);
  const pe = num(a.P) / (b.fam === "MO" ? num(a.EFF, 1) || 1 : 1);
  return { P: pe, Q: pe * Math.tan(Math.acos(cos)) };
}

// напряжение узла: своё или ближайшего источника выше
function voltage(p, g, id, seen = new Set()) {
  const b = p.blocks[id];
  if (num(b.attrs.UN)) return num(b.attrs.UN);
  seen.add(id);
  for (const f of g.up[id] || []) if (!seen.has(f)) {
    const u = voltage(p, g, f, seen);
    if (u) return u;
  }
  return 0;
}

// однофазная ли ветвь: задано у самого блока или все потребители ниже однофазные
function single(p, g, id, seen = new Set()) {
  const b = p.blocks[id];
  if (b.fam === "PW") return true;
  if (b.attrs.PH) return b.attrs.PH === "1";
  if (FAMILIES[b.fam]?.kind === "load") return false; // двигатель без указанных фаз — трёхфазный
  if (seen.has(id)) return null;
  seen.add(id);
  let any = false;
  for (const c of g.down[id]) {
    const s = single(p, g, c, seen);
    if (s === false) return false;
    if (s) any = true;
  }
  return any || null;
}

export function loads(p) {
  const g = graph(p);
  const res = {};
  const sum = (id, seen) => {
    if (seen.has(id)) return { P: 0, Q: 0 };
    seen.add(id);
    const b = p.blocks[id];
    const o = own(b);
    if (o) return o;
    let P = 0, Q = 0;
    for (const c of g.down[id]) {
      const r = sum(c, seen);
      P += r.P;
      Q += r.Q;
    }
    const ks = num(b.attrs.KS, 1) || 1;
    return { P: P * ks, Q: Q * ks };
  };
  for (const id of Object.keys(p.blocks)) {
    const b = p.blocks[id];
    if (b.head && b.conn !== "bus") continue;
    const { P, Q } = sum(id, new Set());
    const U = voltage(p, g, id) || 400;
    const ph = single(p, g, id) ? 1 : 3;
    const S = Math.hypot(P, Q);
    const uph = U > 250 ? U / Math.sqrt(3) : U; // однофазный: фазное напряжение
    const I = ph === 1 ? (S * 1000) / uph : (S * 1000) / (Math.sqrt(3) * U);
    const In = num(b.attrs.IR) || num(b.attrs.IN);
    res[id] = { P, Q, S, U, I, In, ph, over: In > 0 && I > In * 1.0001, connected: g.up[id].length > 0 || FAMILIES[b.fam]?.kind === "source" };
  }
  return { g, res };
}

// ---------- время-токовые характеристики ----------
// Полосы по стандартам (IEC 60898-1 для B/C/D, IEC 60947-4-1 класс 10 для тепловой защиты двигателя,
// типовая полоса gG по IEC 60269). Это обобщённые кривые; кривые конкретных изделий придут из каталога.
// Возвращают для кратности тока m = I/In время срабатывания: [tmin, tmax] в секундах, null — не срабатывает.
const INSTANT = 0.01;
const thermal = (m, mLo, mHi, aLo, aHi) => {
  const tmax = m > mHi ? aHi / (m * m - 1) : Infinity;
  const tmin = m > mLo ? aLo / (m * m - 1) : Infinity;
  return [tmin, tmax];
};
// автоматы B, C, D — по точкам проверки IEC 60898-1, без данных изготовителя: зависят только от номинала и буквы.
// 1,13·In — не срабатывает за условное время, 1,45·In — срабатывает (1 ч; больше 63 А — 2 ч); 2,55·In — 1…60 с (больше 32 А — до 120 с);
// нижняя граница расцепителя (3, 5, 10·In) — от 0,1 с до slow; верхняя (5, 10, 20·In) — быстрее 0,1 с
const MAG = { B: { lo: 3, hi: 5, slow: [45, 90] }, C: { lo: 5, hi: 10, slow: [15, 30] }, D: { lo: 10, hi: 20, slow: [4, 8] } };
const FAST = 0.1;
// время между точками — прямая в логарифмическом масштабе
const between = (pts, m) => {
  const i = Math.max(1, pts.findIndex((q) => m <= q[0]));
  const [[a, ta], [b, tb]] = [pts[i - 1], pts[i]];
  return ta * Math.pow(m / a, Math.log(tb / ta) / Math.log(b / a));
};

export function tripBand(b) {
  const a = b.attrs;
  const kind = FAMILIES[b.fam]?.chart;
  if (kind === "cb") {
    const In = num(a.IN);
    const curve = MAG[a.CURVE] ? a.CURVE : "C";
    const { lo, hi, slow } = MAG[curve];
    const big = In > 32 ? 1 : 0, hour = In > 63 ? 7200 : 3600;
    const low = [[1.13, hour], [2.55, 1], [lo, FAST]], high = [[1.45, hour], [2.55, big ? 120 : 60], [lo, slow[big]]];
    return {
      ref: In,
      curve,
      knots: [1.13, 1.45, 2.55, lo, hi], // изломы и отвесные участки — график ставит точки по обе стороны
      at(m) {
        const tmin = m <= 1.13 ? Infinity : m < lo ? between(low, m) : INSTANT;
        // после последней точки верхняя граница идёт по I²t
        const tmax = m < 1.45 ? Infinity : m <= lo ? between(high, m) : m < hi ? slow[big] * (lo / m) ** 2 : FAST;
        return [tmin, tmax];
      },
    };
  }
  if (kind === "ms" || kind === "ol") {
    const Ir = num(a.IR) || num(a.IN);
    // класс 10: при 7,2·Ir — от 4 до 10 с; не срабатывает при 1,05·Ir, срабатывает при 1,2·Ir
    return {
      ref: Ir,
      at(m) {
        let [tmin, tmax] = thermal(m, 1.05, 1.2, 4 * (7.2 ** 2 - 1), 10 * (7.2 ** 2 - 1));
        if (kind === "ms") {
          if (m >= 13 * 0.8) tmin = Math.min(tmin, INSTANT);
          if (m >= 13 * 1.2) tmax = Math.min(tmax, INSTANT);
        }
        return [tmin, tmax];
      },
    };
  }
  if (kind === "fu") {
    const In = num(a.IN);
    // gG: условный ток неплавления 1,25·In, плавления 1,6·In за 1 ч; к 0,01 с — около 15 и 25·In
    // прямая в логарифмическом масштабе от (m0; 1 ч) до (m1; 0,01 с)
    const curve = (m, m0, m1) => (m <= m0 ? Infinity : Math.max(INSTANT, 3600 * Math.pow(m / m0, Math.log(INSTANT / 3600) / Math.log(m1 / m0))));
    return { ref: In, at: (m) => [curve(m, 1.25, 15), curve(m, 1.6, 25)] };
  }
  return null;
}
