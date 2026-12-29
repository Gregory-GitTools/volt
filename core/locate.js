// Локализация щитов: каждый щит (одно «Место +», LOC) занимает свои точки целиком, без ступенек.
// — кабель между щитами — в своей точке, ниже последнего ряда питающего щита;
// — следующий щит начинается с точки под своими кабелями (без кабеля — сразу под питающим);
// — кабели, выходящие из щита, — в одну линию; нагрузки щита — тоже в одну, по самой нижней;
// — столбцы, порядок в ветке и связи не меняются, блоки только опускаются. Не получилось — схема остаётся как была.
import { makeBlock, hasHead } from "./model.js";
import { graph } from "./calc.js";
import { placeOf } from "./frames.js";
import { FAMILIES } from "./families.js";

const up = (g) => JSON.stringify(Object.entries(g.up).filter(([, v]) => v.length).map(([k, v]) => [k, [...v].sort()]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

// новый аппарат — в щите того, что его питает; кабель и всё после кабеля — без места
export function settle(p, b) {
  if (b.attrs.LOC || b.fam === "W0" || b.owner) return;
  const g = graph(p);
  for (const k of ["LOC", "INST"]) {
    const from = new Set((g.up[b.id] || []).map((f) => (k === "LOC" ? placeOf(p, g, f) : p.blocks[f].attrs.INST || "")));
    const v = from.size === 1 ? [...from][0] : "";
    if (!v) return;
    b.attrs[k] = v;
    if (!b.on.includes(k)) b.on.push(k);
  }
}

// true — схема переставлена; линии кабелей и нагрузок не сошлись — хотя бы без ступенек
export const localize = (p) => arrange(p, true) || arrange(p, false);

function arrange(p, inLine) {
  const g = graph(p);
  const items = new Map(); // id → { row, from, to, head, loc }; секционные аппараты идут за своей точкой
  p.layers.forEach((l, li) => {
    if (!hasHead(p, l)) return;
    for (const s of l.segs) {
      const b = p.blocks[s.id];
      if (b.conn === "bus" || b.fam !== "BUS") items.set(s.id, { li, row: li, from: s.from, to: s.to, head: true, loc: placeOf(p, g, s.id) });
    }
  });
  const index = new Map(p.layers.map((l, i) => [l.id, i]));
  for (const b of Object.values(p.blocks))
    if (!b.head && !b.tie && !b.owner && b.col != null && index.has(b.layer)) items.set(b.id, { li: index.get(b.layer), row: index.get(b.layer), from: b.col, to: b.col, loc: placeOf(p, g, b.id) });
  const places = new Set([...items.values()].map((x) => x.loc).filter(Boolean));
  if (places.size < 2) return false;

  // правила вида «b не выше a + d»; exact — a прямо над b
  const rules = [];
  for (let c = 0; c < p.cols; c++) {
    const col = [...items.values()].filter((x) => x.from <= c && c <= x.to).sort((a, b) => a.li - b.li || !!b.head - !!a.head);
    col.forEach((b, i) => {
      const a = col[i - 1];
      if (!a) return;
      if (b.li === a.li) rules.push({ a, b, d: 0 });
      else rules.push({ a, b, d: b.head && b.li - a.li > 1 ? 2 : 1, exact: b.head && !a.head && b.li - a.li === 1 });
    });
  }
  // точки, связанные секционным аппаратом, — в одном ряду
  const level = [];
  for (const l of p.layers) if (l.ties.length) level.push(l.segs.map((s) => items.get(s.id)).filter(Boolean));

  // от щита к щиту: сразу или через блоки без места (кабели)
  const owner = new Map([...items].map(([id, x]) => [x, id]));
  const hops = []; // { from, to, via: [блоки без места] }
  for (const [id, x] of items) {
    if (!x.loc) continue;
    const walk = (f, via) => {
      const u = items.get(f);
      if (!u || via.includes(u)) return;
      if (u.loc) return void (u.loc !== x.loc && hops.push({ from: u.loc, to: x.loc, via }));
      for (const n of g.up[f] || []) walk(n, [...via, u]);
    };
    for (const f of g.up[id] || []) walk(f, []);
  }
  // кабель, за которым пока ничего нет, — тоже за щитом
  for (const x of items.values()) {
    if (x.loc || x.head) continue;
    for (const f of g.up[owner.get(x)] || []) if (items.get(f)?.loc) hops.push({ from: items.get(f).loc, to: "", via: [x] });
  }
  // щиты, которые питают друг друга по кругу, друг под друга не поставить
  const reach = (a, b, seen = new Set()) => a === b || (!seen.has(a) && seen.add(a) && hops.some((h) => h.to && h.from === a && reach(h.to, b, seen)));
  const list = hops.filter((h) => !h.to || !reach(h.to, h.from));
  if (!list.length) return false;
  const of = new Map([...places].map((n) => [n, [...items.values()].filter((x) => x.loc === n)]));
  if (inLine) {
    const kind = (x) => p.blocks[owner.get(x)];
    for (const n of places) {
      level.push(of.get(n).filter((x) => !x.head && FAMILIES[kind(x).fam]?.kind === "load"));
      level.push([...new Set(list.filter((h) => h.from === n).map((h) => h.via.at(-1)))].filter((x) => x && !x.head && kind(x).fam === "W0"));
    }
  }
  // ряд под блоком: под аппаратом — следующий, под шиной — её же
  const under = (x) => (x.head ? x.row : x.row + 1);

  const cap = 4 * (p.layers.length + 2) * (items.size + 1);
  for (let step = 0, moved = true; moved; step++) {
    if (step > cap) return false;
    moved = false;
    const down = (x, row) => row > x.row && ((x.row = row), (moved = true));
    for (const r of rules) {
      down(r.b, r.a.row + r.d);
      if (r.exact) down(r.a, r.b.row - 1);
    }
    for (const l of level) for (const x of l) down(x, Math.max(...l.map((y) => y.row)));
    for (const h of list) {
      const low = Math.max(...of.get(h.from).map(under));
      for (const x of h.via) down(x, x.head ? low + 1 : low);
      if (!h.to) continue;
      // шина щита стоит в той же строке, что и шина над кабелем, — щиту нужен свой ряд
      const start = Math.max(low, ...h.via.map(under));
      const heads = of.get(h.from).some((x) => x.head && x.row === start);
      for (const x of of.get(h.to)) down(x, x.head && heads ? start + 1 : start);
    }
  }
  if ([...items.values()].every((x) => x.row === x.li)) return false;

  const was = JSON.stringify({ layers: p.layers, blocks: p.blocks, cols: p.cols }), links = up(g);
  // опустевшие ряды убираются; если это меняет связи — остаются
  for (const squeeze of [true, false]) {
    build(p, items, squeeze);
    if (up(graph(p)) === links) return true;
    const o = JSON.parse(was);
    p.layers.splice(0, Infinity, ...o.layers);
    for (const id of Object.keys(p.blocks)) if (!o.blocks[id]) delete p.blocks[id];
    for (const [id, b] of Object.entries(o.blocks)) if (p.blocks[id]) Object.assign(p.blocks[id], { layer: b.layer });
      else p.blocks[id] = b;
  }
  return false;
}

// собрать слои заново по рядам; слой с именем и id идёт за своей шиной, без шины — за своими аппаратами
function build(p, items, squeeze) {
  const used = [...new Set([...items.values()].map((x) => x.row))].sort((a, b) => a - b);
  const last = used.at(-1);
  const rows = squeeze ? used : Array.from({ length: last + 1 }, (_, i) => i);
  const old = p.layers.map((l) => ({ ...l }));
  const now = rows.map(() => null);
  old.forEach((l, li) => {
    const mine = [...items.values()].filter((x) => x.li === li);
    const lead = mine.find((x) => x.head) || mine.sort((a, b) => a.row - b.row)[0];
    const i = lead ? rows.indexOf(lead.row) : -1;
    if (i >= 0 && !now[i]) now[i] = { id: l.id, name: l.name, segs: [], ties: [] };
  });
  rows.forEach((_, i) => (now[i] ||= { id: Math.random().toString(36).slice(2, 10), name: "", segs: [], ties: [] }));
  const heads = new Set([...items].filter(([, x]) => x.head).map(([id]) => id));
  for (const l of old) for (const s of l.segs) if (!heads.has(s.id)) delete p.blocks[s.id]; // простые провода — заново
  for (const [id, x] of items) {
    const l = now[rows.indexOf(x.row)];
    p.blocks[id].layer = l.id;
    if (x.head) l.segs.push({ id, from: x.from, to: x.to });
  }
  old.forEach((l) => {
    for (const t of l.ties) {
      const n = now.find((q) => q.segs.some((s) => s.from === t.at || s.to + 1 === t.at) && l.segs.some((s) => q.segs.some((z) => z.id === s.id)));
      if (!n) continue;
      n.ties.push(t);
      p.blocks[t.id].layer = n.id;
    }
  });
  p.layers.splice(0, Infinity, ...now);
  for (const l of now) {
    l.segs.sort((a, b) => a.from - b.from);
    const cuts = l.ties.map((t) => t.at), full = [];
    let at = 0;
    const wire = (to) => {
      while (at <= to) {
        const cut = cuts.find((c) => c > at && c <= to);
        const end = cut ? cut - 1 : to;
        const b = makeBlock(p, "BUS", { conn: "direct", head: true, layer: l.id });
        full.push({ id: b.id, from: at, to: end });
        at = end + 1;
      }
    };
    for (const s of l.segs) {
      wire(s.from - 1);
      full.push(s);
      at = s.to + 1;
    }
    wire(p.cols - 1);
    l.segs = full;
  }
}
