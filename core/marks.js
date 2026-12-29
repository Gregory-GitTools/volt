// Маркировка проводов: список бирок проекта p.marks и его проверка.
// Бирка: { id, m: "-X3:L", n: проводов в точке, ok: проверена, note: уточнение,
// br: в две строки — вторая начинается с этого знака по счёту; сам текст m при этом цельный,
// own: дописана вручную,
// free: без проверки — намеренный повтор или бирка без адреса, at: [{ s: "/3.B2", x, y }] — места на листах чертежа }
import { termList, termOf } from "./terms.js";
import { ends, wiresOf } from "./lines.js";

const uid = () => Math.random().toString(36).slice(2, 10);
export const newMark = (m = "", extra = {}) => ({ id: uid(), m, n: 1, ...extra });

// бирка, как она печатается: одна строка или две
export const shown = (x) => (x.br > 0 && x.br < x.m.length ? x.m.slice(0, x.br).trimEnd() + "\n" + x.m.slice(x.br).trimStart() : x.m);
// вписать текст, набранный в одну или две строки; true — изменилось само обозначение
export function setText(x, s) {
  const [a, ...rest] = s.split(/\r?\n/).map((q) => q.trim()).filter(Boolean), m = (a || "") + rest.join("");
  const was = x.m;
  x.m = m;
  if (rest.length) x.br = a.length;
  else delete x.br;
  return m !== was;
}
// место переноса по знаку: до него или после; где одна из строк вышла бы пустой — не годится. 0 — знака нет
export function breakAt(m, sign, before) {
  for (let i = m.indexOf(sign); sign && i >= 0; i = m.indexOf(sign, i + 1)) {
    if (i === 0 && sign === "-") continue; // дефис спереди — не разделитель
    const at = before ? i : i + sign.length;
    if (m.slice(0, at).trim() && m.slice(at).trim()) return at;
  }
  return 0;
}
// дефис спереди: поставить или убрать; перенос остаётся на своём месте
export function dash(x, on) {
  const m = x.m.replace(/^-+/, "");
  if (!m) return;
  const next = (on ? "-" : "") + m, d = next.length - x.m.length;
  x.m = next;
  if (x.br && (x.br += d) <= 0) delete x.br;
}

// «-X3:L» → аппарат и вывод; двоеточие может быть и в обозначении — вывод после последнего
export function split(m) {
  const i = m.lastIndexOf(":");
  return i < 0 ? { tag: m.trim(), term: "" } : { tag: m.slice(0, i).trim(), term: m.slice(i + 1).trim() };
}
const bare = (tag) => String(tag || "").trim().replace(/^-/, "").toUpperCase();

// похожие русские буквы — латиницей, дефис спереди, регистр и нули впереди не важны: так видно повтор, который глазом не отличить
const LOOK = { "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T", "У": "Y", "Х": "X" };
const same = (m) => m.toUpperCase().replace(/[АВЕКМНОРСТУХ]/g, (c) => LOOK[c]).replace(/\s+/g, "").replace(/^-+/, "").replace(/:0+(?=\d)/, ":");

// аппараты проекта, у которых бывают бирки: не шины-провода, не кабели, не аксессуары
const devices = (p) => Object.values(p.blocks).filter((b) => !b.owner && !b.of && b.attrs.TAG1 && !["BUS", "W0"].includes(b.fam));

// обозначение → аппарат
export function finder(p) {
  const map = new Map();
  for (const b of devices(p)) if (!map.has(bare(b.attrs.TAG1))) map.set(bare(b.attrs.TAG1), b);
  return (m) => map.get(bare(split(m).tag)) || null;
}

// «аппарат:вывод» → проводов по схеме; только аппараты, нарисованные на листах Volt (у чертежа из файла провода — рисунок)
function drawnEnds(p) {
  const e = ends(p), out = new Map();
  const on = new Set(["principal", "control"].flatMap((k) => Object.keys(p.sheets?.[k]?.items || {})));
  for (const id of on) {
    const b = p.blocks[id];
    if (!b || b.head || b.tie) continue;
    const tag = (p.blocks[b.of] || b).attrs.TAG1;
    for (const x of termList(b)) {
      const k = same(`-${bare(tag)}:${termOf(b, x)}`);
      out.set(k, (out.get(k) || 0) + (e.get(id + "|" + x.key) || 0));
    }
  }
  return out;
}

// список проверки: { kind: error | double | note, code, text, ids: бирки, block: аппарат }
export function check(p) {
  const marks = p.marks || [], find = finder(p), out = [];
  const add = (kind, code, text, ids, block) => out.push({ kind, code, text, ids, block });
  const groups = new Map();
  for (const x of marks) {
    const m = x.m.trim(), { tag, term } = split(m);
    if (x.free) continue;
    if (!m) {
      add("error", "mkEmpty", "", [x.id]);
      continue;
    }
    groups.set(same(m), [...(groups.get(same(m)) || []), x]);
    if (/[^\x20-\x7e]/.test(m)) add("error", "mkLetters", m, [x.id]);
    else if (!/^-?[^:\s-][^\s]*$/.test(m) || (m.includes(":") && !term) || tag === "-") add("error", "mkForm", m, [x.id]);
    if (!find(m)) add("error", "mkNoDevice", m, [x.id]);
    if (!term) add("note", "mkNoTerm", m, [x.id]);
    if (x.n > 1) add("note", "mkWires", `${m} × ${x.n}`, [x.id]);
    if (x.note) add("note", "", `${m} — ${x.note}`, [x.id]);
  }
  for (const g of groups.values()) if (g.length > 1) add("double", "mkDouble", `${g[0].m} × ${g.length}`, g.map((x) => x.id));
  // провода проведены — сверить с ними
  if (wiresOf(p).length) {
    const drawn = drawnEnds(p), have = new Set(marks.map((x) => same(x.m.trim())));
    for (const x of marks) {
      if (x.free) continue;
      const n = drawn.get(same(x.m.trim()));
      if (n === 0) add("note", "mkNoWire", x.m, [x.id]);
      else if (n && n !== x.n) add("note", "mkOtherN", `${x.m}: ${x.n} ≠ ${n}`, [x.id]);
    }
    if (marks.length) for (const [k, n] of drawn) if (n && !have.has(k)) add("error", "mkNoLabel", "-" + k, [], find(k)?.id);
  }
  // одно обозначение у двух аппаратов в одном месте
  const tags = new Map();
  for (const b of devices(p)) {
    const k = [b.attrs.INST || "", b.attrs.LOC || "", bare(b.attrs.TAG1)].join("|");
    tags.set(k, [...(tags.get(k) || []), b]);
  }
  for (const g of tags.values()) if (g.length > 1) add("double", "mkTagDouble", `${g[0].attrs.TAG1} × ${g.length}`, [], g[1].id);
  // аппараты того же шкафа (места), у которых нет ни одной бирки
  const marked = new Set(marks.map((x) => find(x.m)).filter(Boolean));
  const places = new Set([...marked].map((b) => b.attrs.LOC || ""));
  for (const b of devices(p)) if (!marked.has(b) && places.has(b.attrs.LOC || "")) add("note", "mkNoMarks", b.attrs.TAG1, [], b.id);
  return out;
}

// повторы — в одну бирку: провода складываются, места и уточнения собираются
export function merge(p, ids) {
  const [first, ...rest] = p.marks.filter((x) => ids.includes(x.id));
  for (const x of rest) {
    first.n += x.n;
    first.at = [...(first.at || []), ...(x.at || [])].filter((a, i, l) => l.findIndex((b) => b.x === a.x && b.y === a.y) === i);
    first.note = [first.note, x.note].filter(Boolean).join("; ");
  }
  first.ok = false;
  p.marks = p.marks.filter((x) => x === first || !ids.includes(x.id));
}

// бирки из выводов аппаратов проекта: аппараты, у которых бирки уже есть, не трогаются; у аппарата с чертежа — только
// выводы, которые на нём подписаны (TERMnn): остальные номера — наши, по умолчанию, чертежу они не принадлежат
export function collect(p) {
  const have = new Set((p.marks || []).map((x) => bare(split(x.m).tag)));
  const drawn = new Set(Object.values(p.sheets || {}).flatMap((s) => (s.dxf?.hits || []).map((h) => h.id)));
  const out = new Set(), n = drawnEnds(p);
  for (const b of Object.values(p.blocks)) {
    const main = p.blocks[b.owner] || p.blocks[b.of] || b, tag = main.attrs.TAG1;
    if (!tag || have.has(bare(tag))) continue;
    for (const x of termList(b)) {
      if (drawn.has(main.id) && !b.attrs[x.key]) continue;
      const v = termOf(b, x);
      if (v) out.add(`${tag.startsWith("-") ? "" : "-"}${tag}:${v}`);
    }
  }
  (p.marks ||= []).push(...[...out].map((m) => newMark(m, { n: Math.max(1, n.get(same(m)) || 1) })));
  return out.size;
}
