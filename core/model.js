// Модель проекта — единственный источник истины. Схемы и таблицы — её представления.
//
// Поле — сетка: столбцы — ветки, строки — слои. У каждого слоя есть заголовок — горизонтальное соединение,
// разбитое на участки (segs). Участок — такой же блок, как все: шина, АВР, рубильник, кабель, клеммы;
// conn: "bus" — соединяет ветки участка, "direct" — каждая ветка проходит напрямую (заголовка как бы нет).
// Между участками может стоять секционный аппарат (ties) — тоже обычный блок.
// Блок в клетке подключается к тому, что стоит над ним: шине своего слоя или ближайшему блоку выше в ветке;
// шина — только к аппаратам прямо над её столбцами: пустой столбец ничего не соединяет.
import { FAMILIES, DEFAULTS } from "./families.js";

const uid = () => Math.random().toString(36).slice(2, 10);

export function newProject(number = "001", name = "Проект") {
  const p = { v: 2, id: uid(), number, name, cols: 1, layers: [], blocks: {}, attrs: [], info: [], created: Date.now() };
  addLayer(p, 0);
  return p;
}

export function makeBlock(p, fam, extra = {}) {
  const f = FAMILIES[fam];
  const b = { id: uid(), fam, attrs: { ...(DEFAULTS[fam] || {}) }, on: [...f.on], master: false, of: null, owner: null, chart: !!f.chart, ...extra };
  b.attrs.TAG1 = nextTag(p, f.letter);
  p.blocks[b.id] = b;
  return b;
}

function nextTag(p, letter) {
  let n = 1;
  const used = new Set(Object.values(p.blocks).map((b) => b.attrs.TAG1));
  while (used.has(letter + n)) n++;
  return letter + n;
}

export const layerIndex = (p, id) => p.layers.findIndex((l) => l.id === id);
// слой 0 — верхний ряд (вводы): без заголовка и без имени; дальше «Точка 1», «Точка 2»…
// если вводы убрали и наверху осталась шина — номера точек прежние
export function layerName(p, l, word = "Точка") {
  const n = p.layers.indexOf(l) + (plainHead(p, p.layers[0]) ? 0 : 1);
  return l.name || (n ? `${word} ${n}` : "");
}

export function addLayer(p, index) {
  const head = makeBlock(p, "BUS", { conn: "direct", head: true });
  const l = { id: uid(), name: "", segs: [{ id: head.id, from: 0, to: p.cols - 1 }], ties: [] };
  head.layer = l.id;
  p.layers.splice(index, 0, l);
  return l;
}

export function removeLayer(p, index) {
  const l = p.layers[index];
  if (!l || index === 0) return;
  for (const b of Object.values(p.blocks)) if (b.layer === l.id) removeBlock(p, b.id);
  p.layers.splice(index, 1);
}

// крайний ряд опустел — убрать только его, схема не меняется: сверху верхним становится следующий слой со своим заголовком
// (шина остаётся шиной), снизу — предыдущий; заголовок, который при этом пропадает, должен быть пустым
const rowEmpty = (p, l) => !Object.values(p.blocks).some((b) => b.layer === l.id && !b.head);
const plainHead = (p, l) => !l.ties.length && l.segs.every((s) => p.blocks[s.id]?.fam === "BUS" && p.blocks[s.id].conn === "direct");
// заголовок виден у всех слоёв, кроме верхнего; у верхнего — только если он не простой провод
export const hasHead = (p, l) => p.layers.indexOf(l) > 0 || !plainHead(p, l);
export function trimEdges(p) {
  while (p.layers.length > 1 && rowEmpty(p, p.layers[0]) && plainHead(p, p.layers[0])) {
    const l = p.layers.shift();
    for (const b of Object.values(p.blocks)) if (b.layer === l.id) removeBlock(p, b.id);
  }
  while (p.layers.length > 1 && rowEmpty(p, p.layers.at(-1)) && plainHead(p, p.layers.at(-1))) removeLayer(p, p.layers.length - 1);
}

// старые проекты: заголовок «Провод» с общим соединением — это шина; лист схемы управления — в pr.sheets
export function upgrade(p) {
  // v2: MS — пускатель, как у AutoCAD Electrical (был CR); автомат защиты двигателя — MP (был MS)
  if (p && (p.v || 1) < 2) {
    const to = { MS: "MP", CR: "MS" };
    for (const b of Object.values(p.blocks || {})) if (to[b.fam]) b.fam = to[b.fam];
    for (const s of [...Object.values(p.sheets || {}), p.control]) for (const it of Object.values(s?.items || {})) if (to[it.fam]) it.fam = to[it.fam];
    p.v = 2;
  }
  // схема управления была единственным листом
  if (p?.control) {
    (p.sheets ||= {}).control = p.control;
    delete p.control;
  }
  for (const b of Object.values(p?.blocks || {})) {
    if (!b.head || b.fam !== "BUS" || b.conn !== "bus") continue;
    b.fam = "BB";
    b.attrs = { ...DEFAULTS.BB, ...b.attrs };
    b.on = [...new Set([...FAMILIES.BB.on, ...b.on])];
  }
  // перемычка была одна, «на следующую клемму»: теперь ряд j1, у клемм одной перемычки — одно имя
  for (const s of p?.strips || []) s.rows.forEach((r, i) => {
    if (r.j && s.rows[i + 1]) s.rows[i + 1].j1 = r.j1 ||= uid();
    delete r.j;
  });
  return p;
}

export const cellBlock = (p, li, col) => {
  const id = p.layers[li]?.id;
  return Object.values(p.blocks).find((b) => b.layer === id && b.col === col && !b.head);
};
export const segAt = (p, li, col) => p.layers[li]?.segs.find((s) => s.from <= col && col <= s.to);
export const isBus = (p, s) => s && p.blocks[s.id]?.conn === "bus";

// раздвинуть: вставить столбец перед at во всей схеме
export function insertColumn(p, at) {
  p.cols++;
  for (const b of Object.values(p.blocks)) if (b.col != null && b.col >= at) b.col++;
  for (const l of p.layers) {
    // новый столбец достаётся участку, в котором был столбец at; в конце схемы — последнему участку
    for (const s of l.segs) {
      if (s.from > at) s.from++;
      if (s.to >= at) s.to++;
      else if (s.to === at - 1 && s === l.segs[l.segs.length - 1]) s.to++;
    }
    for (const t of l.ties) if (t.at > at) t.at++;
  }
}

export function setCols(p, n) {
  while (p.cols < n) insertColumn(p, p.cols);
}

export function addBlock(p, fam, li, col) {
  if (col >= p.cols) setCols(p, col + 1);
  if (cellBlock(p, li, col)) insertColumn(p, col);
  const b = makeBlock(p, fam, { layer: p.layers[li].id, col });
  return b;
}

export function moveBlock(p, id, li, col) {
  const b = p.blocks[id];
  if (col >= p.cols) setCols(p, col + 1);
  const there = cellBlock(p, li, col);
  if (there && there !== b) insertColumn(p, col);
  b.layer = p.layers[li].id;
  b.col = col;
}

export function removeBlock(p, id) {
  const b = p.blocks[id];
  if (!b) return;
  for (const o of Object.values(p.blocks)) {
    if (o.owner === id) removeBlock(p, o.id);
    if (o.of === id) o.of = null;
  }
  for (const l of p.layers) l.ties = l.ties.filter((t) => t.id !== id);
  // и провода, которые к нему шли
  for (const s of Object.values(p.sheets || {})) if (s.wires) s.wires = s.wires.filter((w) => w.a[0] !== id && w.z[0] !== id);
  delete p.blocks[id];
}

// изготовитель по первому слову: «Schneider Electric» и «Schneider» — один, «Weidmüller» и «Weidmueller» — тоже
const maker = (s) => String(s || "").toLowerCase().replace(/ü/g, "ue").replace(/ö/g, "oe").replace(/ä/g, "ae").match(/[a-zа-яё0-9]+/)?.[0] || "";
// аксессуары и детали не того изготовителя, что их аппарат: [деталь, аппарат]
export function foreignMakers(p) {
  return Object.values(p.blocks).flatMap((b) => {
    const o = p.blocks[b.owner], a = maker(b.attrs.MFG), z = maker(o?.attrs.MFG);
    return a && z && a !== z ? [[b, o]] : [];
  });
}

// поставить другой аппарат на место блока: свои параметры, обозначение — новое, если другая буква, аксессуары старого уходят;
// остаются место, связи и назначение (DESC1)
export function replaceBlock(p, id, fam) {
  const b = p.blocks[id];
  const f = FAMILIES[fam];
  for (const o of Object.values(p.blocks)) if (o.owner === id) removeBlock(p, o.id);
  const { DESC1: desc, TAG1: tag, LOC: loc, INST: inst } = b.attrs;
  const same = FAMILIES[b.fam].letter === f.letter;
  b.fam = fam;
  b.attrs = { ...(DEFAULTS[fam] || {}) };
  b.attrs.TAG1 = same ? tag : nextTag(p, f.letter);
  if (desc) b.attrs.DESC1 = desc;
  b.on = [...f.on];
  // щит остаётся прежним
  for (const [k, v] of Object.entries({ INST: inst, LOC: loc })) if (v) (b.attrs[k] = v), b.on.includes(k) || b.on.push(k);
  b.chart = !!f.chart;
}

// заменить семейство блока, сохранив место, обозначение и совпадающие атрибуты
export function changeFamily(p, id, fam) {
  const b = p.blocks[id];
  const f = FAMILIES[fam];
  b.fam = fam;
  b.attrs = { ...(DEFAULTS[fam] || {}), ...b.attrs };
  b.on = [...new Set([...f.on, ...b.on.filter((k) => b.attrs[k] != null && b.attrs[k] !== "")])];
  b.chart = !!f.chart && b.chart !== false;
}

// добавить (совместить) другой проект справа: его столбцы — после наших, точки — по порядку, листы — со сдвигом;
// у всего новые id, совпавшие обозначения — следующие свободные
export function mergeProject(p, o) {
  const ids = {};
  for (const id of [...Object.keys(o.blocks), ...o.layers.map((l) => l.id)]) ids[id] = uid();
  o = JSON.parse(JSON.stringify(o).replace(/[a-z0-9]+/g, (m) => ids[m] || m));
  const off = p.cols, lmap = {}, tags = {};
  setCols(p, off + o.cols);
  while (p.layers.length < o.layers.length) addLayer(p, p.layers.length);
  p.layers.forEach((l, i) => {
    l.segs[l.segs.length - 1].to = off - 1;
    const ol = o.layers[i];
    if (!ol) {
      const hb = makeBlock(p, "BUS", { conn: "direct", head: true, layer: l.id });
      l.segs.push({ id: hb.id, from: off, to: p.cols - 1 });
      return;
    }
    lmap[ol.id] = l.id;
    l.segs.push(...ol.segs.map((s) => ({ ...s, from: s.from + off, to: s.to + off })));
    l.ties.push(...ol.ties.map((x) => ({ ...x, at: x.at + off })));
  });
  for (const b of Object.values(o.blocks)) {
    if (b.layer) b.layer = lmap[b.layer];
    if (b.col != null) b.col += off;
    const tag = b.attrs.TAG1;
    if (tag && Object.values(p.blocks).some((x) => x.attrs.TAG1 === tag)) tags["-" + tag.replace(/^-/, "")] = "-" + (b.attrs.TAG1 = nextTag(p, FAMILIES[b.fam]?.letter || "X"));
    p.blocks[b.id] = b;
  }
  for (const [k, s] of Object.entries(o.sheets || {})) {
    const to = p.sheets?.[k];
    if (!to) continue; // листа ещё нет — соберётся из калькулятора целиком
    for (const [id, it] of Object.entries(s.items)) to.items[id] = { ...it, c: it.c + off };
    to.links.push(...s.links);
    if (s.wires?.length) (to.wires ||= []).push(...s.wires.map((w) => ({ ...w, id: uid() })));
  }
  // бирки — в конец списка; места чертежа другого проекта сюда не переносятся
  if (o.marks?.length) (p.marks ||= []).push(...o.marks.map(({ at, ...x }) => {
    const i = x.m.lastIndexOf(":"), tag = i < 0 ? x.m : x.m.slice(0, i);
    const to = tags[tag] || tag;
    // обозначение стало длиннее или короче — перенос бирки в две строки сдвигается с ним
    return { ...x, id: uid(), m: to + (i < 0 ? "" : x.m.slice(i)), ...(x.br >= tag.length && { br: x.br + to.length - tag.length }) };
  }));
  for (const a of o.attrs || []) if (!(p.attrs ||= []).some((x) => x.key === a.key)) p.attrs.push(a);
}

// разделить участок заголовка по столбцу at; новый участок ничего не наследует, кроме общего соединения —
// у шины, АВР и прочих участков-шин правая часть становится шиной с теми же фазами;
// withTie — поставить между участками секционный аппарат
export function splitSeg(p, li, at, withTie) {
  const l = p.layers[li];
  const s = segAt(p, li, at);
  if (!s || s.from >= at) return;
  const was = p.blocks[s.id];
  const nb = makeBlock(p, "BUS", { conn: "direct", head: true, layer: l.id });
  if (was.conn === "bus") {
    changeFamily(p, nb.id, "BB");
    for (const k of ["IN", "POL", "NEUT", "PE"]) if (was.attrs[k] != null) nb.attrs[k] = was.attrs[k];
    nb.conn = "bus";
  }
  l.segs.splice(l.segs.indexOf(s) + 1, 0, { id: nb.id, from: at, to: s.to });
  s.to = at - 1;
  if (withTie) {
    const t = makeBlock(p, "DS", { layer: l.id, tie: true });
    l.ties.push({ id: t.id, at });
  }
}

// поставить секционный аппарат в разрыв точки (между участками, at — первый столбец правого)
export function addTie(p, li, at, fam) {
  const l = p.layers[li];
  if (l.ties.some((x) => x.at === at) || !l.segs.some((s) => s.from === at)) return null;
  const t = makeBlock(p, fam, { layer: l.id, tie: true });
  l.ties.push({ id: t.id, at });
  return t;
}

// объединить участок с соседом справа
export function mergeSeg(p, li, segId) {
  const l = p.layers[li];
  const i = l.segs.findIndex((s) => s.id === segId);
  const s = l.segs[i], r = l.segs[i + 1];
  if (!r) return;
  s.to = r.to;
  l.ties.filter((t) => t.at === r.from).forEach((t) => delete p.blocks[t.id]);
  l.ties = l.ties.filter((t) => t.at !== r.from);
  delete p.blocks[r.id];
  l.segs.splice(i + 1, 1);
}

// сколько подключений у участка — сколько столбцов он охватывает
export function setSegWidth(p, li, segId, n) {
  const l = p.layers[li];
  const s = l.segs.find((x) => x.id === segId);
  const next = l.segs[l.segs.indexOf(s) + 1];
  const want = s.from + n - 1;
  if (next) {
    while (want >= next.from) insertColumn(p, next.from);
  } else setCols(p, want + 1);
  s.to = want;
}
