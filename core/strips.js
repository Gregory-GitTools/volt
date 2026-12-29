// Клеммники проекта: p.strips — [{ id, tag, rows: [{ id, t, in, wire, j, core, cab, to, note, x, y }] }].
// t — номер клеммы, in — что подключено внутри щита, wire — номер провода, j — перемычка на следующую клемму,
// core / cab / to — жила, кабель и второй его конец, x, y — место клеммы на импортированном чертеже.
// С чертежа AutoCAD Electrical читаются сами: сеть проводов — по слоям, на которых линии кончаются на выводах аппаратов,
// сторона кабеля — по надписям жил и метке кабеля на линиях вне этих слоёв.
import { termList, termOf } from "./terms.js";
import { cellBlock, layerIndex } from "./model.js";

const uid = () => Math.random().toString(36).slice(2, 10);
export const newRow = (x = {}) => ({ id: uid(), t: "", in: "", wire: "", j: false, core: "", cab: "", to: "", note: "", ...x });
export const newStrip = (tag, rows = []) => ({ id: uid(), tag, rows });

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
const tagOf = (ins) => ins.attrs.TAGSTRIP || ins.attrs.TAG1 || ins.attrs.TAG1F || ins.attrs.TAG2 || "";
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
  const wire = (l) => /wire|провод|abiliin/i.test(l) || layers.get(l).hit >= layers.get(l).n * 0.45;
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
    const row = newRow({ t: t.attrs.TERM01 || "", ...place(t) });
    const inner = own.find((q) => netAt(q.x, q.y) >= 0);
    row._ = { ins: t, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    if (inner) {
      const n = net(root(netAt(inner.x, inner.y)));
      row.wire = [...n.no].sort(natural).join(", ");
      row._.net = n;
    }
    for (const q of own) {
      if (q === inner) continue;
      const c = follow(q.x, q.y);
      if (c.core || c.cab) {
        Object.assign(row, c);
        break;
      }
    }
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
    return newStrip(tag, rows);
  }).sort((a, b) => natural(a.tag, b.tag));

  // распределительный клеммник — с перемычками: от него идут провода к аппаратам, у остальных клемм той же цепи пишется он
  const hubs = new Set(out.filter((s) => s.rows.some((r) => r.j)).map((s) => s.tag));
  const label = (q) => `${tagOf(q.ins)}:${q.pin}`;
  for (const s of out) for (const r of s.rows) {
    const n = r._.net;
    if (!n) continue;
    const mine = n.pins.filter((q) => q.ins !== r._.ins && tagOf(q.ins) !== s.tag);
    const hub = hubs.has(s.tag) ? null : n.pins.find((q) => isStrip(q.ins) && hubs.has(tagOf(q.ins)));
    const d = (q) => Math.abs(q.x - r.x) + Math.abs(q.y - r.y);
    r.in = [...new Set((hub ? [hub] : mine.sort((a, b) => d(a) - d(b))).map(label))].join(", ");
  }
  for (const s of out) for (const r of s.rows) delete r._;
  return out;
}

// проверка: что в клеммнике не заполнено или повторяется — [{ row, code }]
export function check(s) {
  const out = [], seen = new Map();
  s.rows.forEach((r, i) => {
    const t = r.t.trim(), prev = s.rows[i - 1];
    if (!t) out.push({ row: r.id, code: "tsNoNumber" });
    // один номер у соседних клемм с перемычкой — так и задумано («+», «+», «PE», «PE»)
    else if (seen.has(t) && !(prev?.t.trim() === t && prev.j)) out.push({ row: r.id, code: "tsDouble" });
    seen.set(t, r);
    if (!r.in && !r.cab && !r.core && !r.j && !prev?.j) out.push({ row: r.id, code: "tsEmpty" });
    // у одной цепи — один номер провода
    if (r.wire.includes(",")) out.push({ row: r.id, code: "tsTwoNumbers" });
    if (r.cab && !r.core) out.push({ row: r.id, code: "tsNoCore" });
    if (r.core && !r.cab && !r.to) out.push({ row: r.id, code: "tsNoCable" });
  });
  return out;
}

const bare = (s) => String(s || "").trim().replace(/^-/, "").toUpperCase();
export const blockOf = (p, tag) => Object.values(p.blocks).find((b) => b.fam === "T0" && !b.of && bare(b.attrs.TAG1) === bare(tag)) || null;

// клеммы калькулятора, у которых клеммника ещё нет: номера — выводы клеммы, соседи — по столбцу над ней и под ней;
// сторона, где до соседа идёт кабель, — наружная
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
    const up = step(b, -1), down = step(b, 1), out = up.cab && !down.cab ? up : down;
    const rows = termList(b).filter((q) => q.side === "top").map((q, i) => newRow({
      t: termOf(b, q),
      in: out === down ? end(up.dev, "bot", i) : end(down.dev, "top", i),
      to: out === down ? end(down.dev, "top", i) : end(up.dev, "bot", i),
      cab: out.cab ? [out.cab.attrs.TAG1, out.cab.attrs.DESC1].filter(Boolean).join(" · ") : "",
    }));
    made.push(newStrip(b.attrs.TAG1, rows));
  }
  (p.strips ||= []).push(...made);
  return made.length;
}
