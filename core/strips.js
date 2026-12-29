// Клеммники проекта: p.strips — [{ id, tag, rows: [{ id, t, in, cin, kin, to, cab, core, j1, j2, note, x, y }] }].
// t — номер клеммы. Клеммник бывает транзитным, поэтому стороны равноправны, у каждой — своё подключение, кабель и жила:
// левая — in, cin, kin; правая — to, cab, core. Без кабеля это внутренний провод. Через запятую — несколько по порядку.
// j1, j2 — два ряда перемычек: у клемм одной перемычки одно и то же имя, пропущенная внутри неё клемма — без имени.
// wire — номер провода с чертежа (не показывается), x, y — место клеммы на импортированном чертеже.
// С чертежа AutoCAD Electrical читаются сами: сеть проводов — по слоям, на которых линии кончаются на выводах аппаратов,
// кабель — по надписям жил и метке кабеля на линиях вне этих слоёв; верх (или лево) клеммы на чертеже — левая сторона.
import { termList, termOf } from "./terms.js";
import { cellBlock, layerIndex } from "./model.js";

const uid = () => Math.random().toString(36).slice(2, 10);
export const newRow = (x = {}) => ({ id: uid(), t: "", in: "", cin: "", kin: "", to: "", cab: "", core: "", wire: "", note: "", ...x });
export const newStrip = (tag, rows = []) => ({ id: uid(), tag, rows });

// запятая между цифрами — дробь («4G2,5»), остальные разделяют список
export const list = (s) => String(s || "").split(/\s*,\s+|(?<!\d),|,(?!\d)/).map((x) => x.trim()).filter(Boolean);
const SECTION = /\d\s*[xх×G]\s*\d/i; // «2x0.75», «5G6» — это марка, а не номер
// кабель «W1 · 5G2.5» → номер и марка
export function parts(cab) {
  const [a, ...b] = String(cab || "").split(" · ");
  return b.length ? [a.trim(), b.join(" · ").trim()] : SECTION.test(a) && !a.startsWith("=") ? ["", a.trim()] : [a.trim(), ""];
}
// номера кабелей по умолчанию скрыты: в ячейке только марка, номер при правке остаётся при кабеле
export const typesOf = (s) => list(s).map((c) => parts(c)[1]).filter(Boolean).join(", ");
export function withTypes(old, s) {
  const was = list(old).map(parts);
  return list(s).map((type, i) => [was[i]?.[0], type].filter(Boolean).join(" · ")).join(", ");
}
// стороны местами
export function swap(r) {
  [r.in, r.to] = [r.to || "", r.in || ""];
  [r.cin, r.cab] = [r.cab || "", r.cin || ""];
  [r.kin, r.core] = [r.core || "", r.kin || ""];
}

// ---- перемычки: k — ряд (j1, j2) ----
const spans = (rows, k) => {
  const m = new Map();
  rows.forEach((r, i) => r[k] && m.set(r[k], [m.get(r[k])?.[0] ?? i, i]));
  return m;
};
// провести по клеммам с a по b: одна клемма — к ближайшей перемычке выше (или ниже), несколько — новая перемычка;
// начали внутри чужой перемычки — клеммы входят в неё; off — снять
export function join(rows, k, a, b, off) {
  const [from, to] = a < b ? [a, b] : [b, a], part = rows.slice(from, to + 1);
  if (off) {
    for (const r of part) delete r[k];
    // от перемычки осталась одна клемма — это уже не перемычка
    for (const [id, [x, y]] of spans(rows, k)) if (x === y) delete rows.find((r) => r[k] === id)[k];
    return;
  }
  for (const r of part) delete r[k];
  const around = [...spans(rows, k)].find(([, [x, y]]) => x < from && y > to)?.[0];
  const next = from === to && (rows.slice(0, from).findLast((r) => r[k]) || rows.slice(to + 1).find((r) => r[k]))?.[k];
  const id = around || next || uid();
  for (const r of part) r[k] = id;
}
// вид клеммы в ряду: dot — точка, up и down — линия к соседям, thru — перемычка идёт мимо
export function jumpAt(rows, k) {
  const s = [...spans(rows, k)];
  return rows.map((r, i) => {
    const own = r[k] && s.find(([id]) => id === r[k])[1];
    return { dot: !!own, up: !!own && i > own[0], down: !!own && i < own[1], thru: !own && s.some(([, [x, y]]) => x < i && i < y) };
  });
}
export const JUMPS = ["j1", "j2"];

const EPS = 0.1;
const near = (ax, ay, bx, by) => Math.abs(ax - bx) <= EPS && Math.abs(ay - by) <= EPS;
const on = (x, y, s) => {
  if (x < Math.min(s[0], s[2]) - EPS || x > Math.max(s[0], s[2]) + EPS || y < Math.min(s[1], s[3]) - EPS || y > Math.max(s[1], s[3]) + EPS) return false;
  const l = Math.hypot(s[2] - s[0], s[3] - s[1]);
  return !l || Math.abs((s[2] - s[0]) * (y - s[1]) - (s[3] - s[1]) * (x - s[0])) / l <= EPS;
};
const isEnd = (x, y, s) => near(x, y, s[0], s[1]) || near(x, y, s[2], s[3]);

// выводы аппаратов: точки TERMnn (TERMDESCnn — подпись, не вывод)
const pinsOf = (ins) => ins.pins.filter((q) => /^TERM\d+$/.test(q.k));
const isStrip = (ins) => !!ins.attrs.TAGSTRIP;
const isCable = (ins) => /^(CBL|W0)$/i.test(ins.attrs.FAMILY || "") && !!(ins.attrs.TAG1 || ins.attrs.TAG1F || ins.attrs.DESC1);
// жила: вставка в разрыв линии без обозначения, с цветом или номером
const isCore = (ins) => /INLINE/i.test(ins.name) && !!ins.attrs.DESC1;
const tagOf = (ins) => ins.attrs.TAGSTRIP || ins.attrs.TAG1 || ins.attrs.TAG1F || ins.attrs.TAG2 || (/^PLCIO/i.test(ins.name) && ins.attrs.TAG) || ""; // у модуля ПЛК обозначение — TAG
const cableOf = (ins) => [ins.attrs.TAG1 || ins.attrs.TAG1F, ins.attrs.DESC1].filter(Boolean).join(" · ");
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });

// lines: [x1, y1, x2, y2, слой]
export function read(lines, inserts) {
  const terms = inserts.filter((i) => isStrip(i) && pinsOf(i).length);
  if (!terms.length) return [];
  const dev = inserts.filter((i) => tagOf(i) && !isCable(i) && !isCore(i));
  const pins = dev.flatMap((ins) => pinsOf(ins).map((q) => ({ x: q.x, y: q.y, pin: q.pin, ins })));

  // слой проводов: у большей части его линий конец стоит на выводе аппарата
  const layers = new Map();
  for (const s of lines) {
    const l = layers.get(s[4]) || layers.set(s[4], { n: 0, hit: 0 }).get(s[4]);
    l.n++;
    if (pins.some((q) => isEnd(q.x, q.y, s))) l.hit++;
  }
  const wire = (l) => /wire|провод|abiliin|^pe$/i.test(l) || layers.get(l).hit >= layers.get(l).n * 0.45;
  const wires = lines.filter((s) => wire(s[4]));
  let other = lines.filter((s) => !wire(s[4]));
  // провод, начерченный не на своём слое: от вывода аппарата, до которого провода нет, по концам линий до провода
  for (const q of pins) {
    if (isStrip(q.ins) || wires.some((s) => on(q.x, q.y, s))) continue;
    const path = [];
    let at = [q.x, q.y];
    for (let n = 0; n < 4 && at; n++) {
      const s = other.find((o) => !path.includes(o) && isEnd(at[0], at[1], o));
      if (!s) break;
      path.push(s);
      at = near(at[0], at[1], s[0], s[1]) ? [s[2], s[3]] : [s[0], s[1]];
      if (!wires.some((o) => on(at[0], at[1], o))) continue;
      wires.push(...path);
      other = other.filter((o) => !path.includes(o));
      break;
    }
  }

  // ---- сеть: провода, соединённые концами; дальше — по стрелкам на другие листы (SIGCODE) ----
  const par = wires.map((_, i) => i);
  const root = (i) => (par[i] === i ? i : (par[i] = root(par[i])));
  wires.forEach((s, i) => wires.forEach((o, j) => {
    if (i !== j && (on(s[0], s[1], o) || on(s[2], s[3], o))) par[root(i)] = root(j);
  }));
  const netAt = (x, y) => {
    const i = wires.findIndex((s) => on(x, y, s));
    return i < 0 ? -1 : root(i);
  };
  const sig = new Map();
  for (const ins of inserts) if (ins.attrs.SIGCODE) for (const q of ins.pins) {
    const n = netAt(q.x, q.y);
    if (n < 0) continue;
    if (sig.has(ins.attrs.SIGCODE)) par[root(n)] = root(sig.get(ins.attrs.SIGCODE));
    else sig.set(ins.attrs.SIGCODE, n);
  }
  const nets = new Map();
  const net = (n) => nets.get(n) || nets.set(n, { pins: [], no: new Set() }).get(n);
  for (const q of pins) {
    const n = netAt(q.x, q.y);
    if (n >= 0) net((q.net = root(n))).pins.push(q);
  }
  for (const ins of inserts) if (ins.attrs.WIRENO) {
    const n = netAt(ins.x, ins.y);
    if (n >= 0) net(root(n)).no.add(ins.attrs.WIRENO);
  }

  // ---- кабель: от вывода клеммы по линиям, которые с него начинаются (рамка щита проходит через клеммы насквозь) ----
  const cores = inserts.filter(isCore), cables = inserts.filter(isCable);
  function follow(x, y) {
    const seen = new Set(), queue = [], out = { core: "", cab: "" };
    // на саму клемму не возвращаемся — через неё идёт рамка
    const go = (px, py) => !near(px, py, x, y) && queue.push([px, py]);
    const core = (px, py) => {
      const c = cores.find((i) => !seen.has(i) && i.pins.some((q) => near(q.x, q.y, px, py)));
      if (!c) return;
      seen.add(c);
      out.core ||= c.attrs.DESC1.replace(/\s*\?+$/, "");
      for (const q of c.pins) go(q.x, q.y);
    };
    const take = (s) => {
      seen.add(s);
      const k = cables.find((i) => on(i.x, i.y, s) || i.pins.some((q) => on(q.x, q.y, s)));
      if (k) return k;
      go(s[0], s[1]);
      go(s[2], s[3]);
      // общий ствол кабеля может отходить от середины этой линии
      for (const o of other) for (const [px, py] of [[o[0], o[1]], [o[2], o[3]]]) if (!seen.has(o) && on(px, py, s)) go(px, py);
    };
    core(x, y);
    let step = other.filter((s) => isEnd(x, y, s));
    // надпись жилы, наложенная на линию без разрыва
    const over = cores.find((i) => step.some((s) => i.pins.some((q) => on(q.x, q.y, s))));
    if (over) core(over.pins[0].x, over.pins[0].y);
    for (let n = 0; n < 60; n++) {
      for (const s of step) {
        const k = take(s);
        if (k) return { ...out, cab: cableOf(k) };
      }
      if (!queue.length) break;
      const [px, py] = queue.shift();
      core(px, py);
      step = other.filter((s) => !seen.has(s) && on(px, py, s));
    }
    return out;
  }

  const strips = new Map();
  const place = (t) => ({ x: t.x, y: t.y });
  for (const t of terms) {
    const own = pinsOf(t), ys = own.map((q) => q.y), xs = own.map((q) => q.x);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
    const row = newRow({ t: t.attrs.TERM01 || "", ...place(t) }), no = new Set();
    row._ = { ins: t, box, in: null, to: null };
    for (const q of own) {
      const dx = q.x - cx, dy = q.y - cy, left = Math.abs(dy) >= Math.abs(dx) ? dy >= 0 : dx < 0;
      const at = netAt(q.x, q.y);
      if (at >= 0) {
        const n = net(root(at));
        row._[left ? "in" : "to"] ||= n;
        for (const w of n.no) no.add(w);
        continue;
      }
      const c = follow(q.x, q.y), [cab, core] = left ? ["cin", "kin"] : ["cab", "core"];
      if ((c.core || c.cab) && !row[cab] && !row[core]) {
        row[cab] = c.cab;
        row[core] = c.core;
      }
    }
    row.wire = [...no].sort(natural).join(", ");
    const tag = t.attrs.TAGSTRIP;
    (strips.get(tag) || strips.set(tag, []).get(tag)).push(row);
  }

  const out = [...strips].map(([tag, rows]) => {
    rows.sort((a, b) => Math.abs(b.y - a.y) > 5 ? b.y - a.y : a.x - b.x);
    // перемычка — линия внутри клемм, от одной до другой
    rows.forEach((r, i) => {
      const b = rows[i + 1]?._.box, a = r._.box;
      if (b) r.j = other.some((s) => {
        const inside = (x, y, B) => x > B[0] - EPS && x < B[2] + EPS && y > B[1] + EPS && y < B[3] - EPS;
        const hit = (B) => inside(s[0], s[1], B) || inside(s[2], s[3], B) || (Math.min(s[0], s[2]) < B[0] && Math.max(s[0], s[2]) > B[2] && s[1] > B[1] + EPS && s[1] < B[3] - EPS && Math.abs(s[1] - s[3]) < EPS && Math.abs(s[2] - s[0]) < (B[2] - B[0]) * (rows.length + 1));
        return s[0] !== s[2] && hit(a) && hit(b);
      });
    });
    rows.forEach((r, i) => {
      if (r.j) rows[i + 1].j1 = r.j1 ||= uid();
      delete r.j;
    });
    return newStrip(tag, rows);
  }).sort((a, b) => natural(a.tag, b.tag));

  // распределительный клеммник — с перемычками: от него идут провода к аппаратам, у остальных клемм той же цепи пишется он
  const hubs = new Set(out.filter((s) => s.rows.some((r) => r.j1)).map((s) => s.tag));
  const label = (q) => `${tagOf(q.ins)}:${q.pin}`;
  for (const s of out) for (const r of s.rows) for (const side of ["in", "to"]) {
    const n = r._[side];
    // один и тот же провод у обеих сторон записывается один раз
    if (!n || (side === "to" && n === r._.in)) continue;
    const mine = n.pins.filter((q) => q.ins !== r._.ins && tagOf(q.ins) !== s.tag);
    const hub = hubs.has(s.tag) ? null : n.pins.find((q) => isStrip(q.ins) && hubs.has(tagOf(q.ins)));
    const d = (q) => Math.abs(q.x - r.x) + Math.abs(q.y - r.y);
    r[side] = [...new Set((hub ? [hub] : mine.sort((a, b) => d(a) - d(b))).map(label))].join(", ");
  }
  for (const s of out) for (const r of s.rows) delete r._;
  return out;
}

// проверка: что в клеммнике не заполнено или повторяется — [{ row, code }]
export function check(s) {
  const out = [], seen = new Map();
  const lone = new Set(JUMPS.flatMap((k) => [...spans(s.rows, k)].filter(([, [a, b]]) => a === b).map(([id]) => id)));
  s.rows.forEach((r, i) => {
    const t = r.t.trim(), prev = s.rows[i - 1], tied = prev && JUMPS.some((k) => r[k] && r[k] === prev[k]);
    if (!t) out.push({ row: r.id, code: "tsNoNumber" });
    // один номер у соседних клемм с перемычкой — так и задумано («+», «+», «PE», «PE»)
    else if (seen.has(t) && !(prev?.t.trim() === t && tied)) out.push({ row: r.id, code: "tsDouble" });
    seen.set(t, r);
    if (!["in", "cin", "kin", "to", "cab", "core"].some((k) => r[k]) && !r.j1 && !r.j2) out.push({ row: r.id, code: "tsEmpty" });
    if ((r.cab && !r.core) || (r.cin && !r.kin)) out.push({ row: r.id, code: "tsNoCore" });
    if ((r.core && !r.cab && !r.to) || (r.kin && !r.cin && !r.in)) out.push({ row: r.id, code: "tsNoCable" });
    if (JUMPS.some((k) => lone.has(r[k]))) out.push({ row: r.id, code: "tsLone" });
  });
  return out;
}

const bare = (s) => String(s || "").trim().replace(/^-/, "").toUpperCase();
export const blockOf = (p, tag) => Object.values(p.blocks).find((b) => b.fam === "T0" && !b.of && bare(b.attrs.TAG1) === bare(tag)) || null;

// клеммы калькулятора, у которых клеммника ещё нет: номера — выводы клеммы; сосед над ней в столбце — слева, под ней — справа
export function collect(p) {
  const have = new Set((p.strips || []).map((s) => bare(s.tag))), made = [];
  const step = (b, d) => {
    let li = layerIndex(p, b.layer), cab = null;
    while (p.layers[(li += d)]) {
      const o = cellBlock(p, li, b.col);
      if (!o) continue;
      if (o.fam !== "W0") return { dev: o, cab };
      cab ||= o;
    }
    return { dev: null, cab };
  };
  const end = (o, side, i) => {
    if (!o) return "";
    const x = termList(o).filter((q) => q.side === side)[i];
    return o.attrs.TAG1 + (x ? ":" + termOf(o, x) : "");
  };
  for (const b of Object.values(p.blocks)) {
    if (b.fam !== "T0" || b.head || b.col == null || !b.attrs.TAG1 || have.has(bare(b.attrs.TAG1))) continue;
    have.add(bare(b.attrs.TAG1));
    const up = step(b, -1), down = step(b, 1), name = (o) => (o ? [o.attrs.TAG1, o.attrs.DESC1].filter(Boolean).join(" · ") : "");
    const rows = termList(b).filter((q) => q.side === "top").map((q, i) => newRow({
      t: termOf(b, q),
      in: end(up.dev, "bot", i),
      cin: name(up.cab),
      to: end(down.dev, "top", i),
      cab: name(down.cab),
    }));
    made.push(newStrip(b.attrs.TAG1, rows));
  }
  (p.strips ||= []).push(...made);
  return made.length;
}
