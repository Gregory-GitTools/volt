// Кабели (Cable List): кабель — жилы — откуда и куда каждая.
// p.cables = [{ id, no: "W1", type: "5G2.5", rows: [{ id, core, fc, fd, ft, tc, td, tt }] }]:
// f… — откуда, t… — куда; c — шкаф (место), d — аппарат или клеммник, t — вывод. Незанятая жила — строка без концов.
import { blockOf, list, parts } from "./strips.js";

const uid = () => Math.random().toString(36).slice(2, 10);
export const ENDS = ["fc", "fd", "ft", "tc", "td", "tt"];
export const newCore = (x = {}) => ({ id: uid(), core: "", fc: "", fd: "", ft: "", tc: "", td: "", tt: "", ...x });
export const newCable = (no = "", type = "", rows = []) => ({ id: uid(), no, type, rows });

const bare = (s) => String(s || "").trim().replace(/^-/, "").toUpperCase();
// «X1:3» → аппарат и вывод
export function point(s) {
  const i = s.lastIndexOf(":");
  return i < 0 ? [s.trim(), ""] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
}
// место аппарата: по обозначению целиком, иначе по первому слову («M1 Насос»)
function placeOf(p, tag) {
  const all = Object.values(p.blocks).filter((b) => !b.of && !["W0", "BUS", "BB"].includes(b.fam) && b.attrs.TAG1);
  const at = (q) => all.find((b) => bare(b.attrs.TAG1) === bare(q));
  return (blockOf(p, tag) || at(tag) || at(tag.split(" ")[0]))?.attrs.LOC || "";
}

// собрать из клеммных листов: только кабели, которых в списке ещё нет. Кабель между двумя клеммниками виден с обоих концов —
// его жила записывается один раз
export function collect(p) {
  // кабель без номера узнаётся по марке и аппаратам на концах
  const name = (no, type, a, b) => bare(no) || (type && [bare(type), ...[bare(a), bare(b)].sort()].join("|"));
  const have = new Set((p.cables || []).map((c) => name(c.no, c.type, c.rows[0]?.fd, c.rows[0]?.td))), made = new Map();
  const add = (cab, core, from, to) => {
    const [no, type] = parts(cab), k = name(no, type, point(from)[0], point(to)[0]);
    if (!k || have.has(k)) return;
    if (!made.has(k)) made.set(k, newCable(no, type));
    const c = made.get(k), [fd, ft] = point(from), [td, tt] = point(to);
    c.type ||= type;
    const a = bare(from), b = bare(to);
    const twin = c.rows.find((r) => {
      const x = bare(r.ft ? `${r.fd}:${r.ft}` : r.fd), y = bare(r.tt ? `${r.td}:${r.tt}` : r.td);
      return (x === b && y === a) || (x === a && y === b && r.core === core);
    });
    if (twin) return void (twin.core ||= core);
    c.rows.push(newCore({ core, fc: placeOf(p, fd), fd, ft, tc: placeOf(p, td), td, tt }));
  };
  for (const s of p.strips || []) for (const r of s.rows) {
    const here = `${s.tag}:${r.t}`;
    // у каждой стороны кабелей может быть несколько: по одному на подключение, один — на все
    for (const [cab, core, end, left] of [["cin", "kin", "in", true], ["cab", "core", "to", false]]) {
      const cabs = list(r[cab]), cores = list(r[core]), ends = list(r[end]);
      cabs.forEach((c, i) => {
        // назначение словами может быть с запятой — у одного кабеля это одно подключение
        const to = cabs.length > 1 ? [ends[i] || ""] : ends.length > 1 && ends.every((q) => q.includes(":")) ? ends : [r[end] || ""];
        for (const q of to) left ? add(c, cores[i] || "", q, here) : add(c, cores[i] || "", here, q);
      });
    }
  }
  (p.cables ||= []).push(...made.values());
  return made.size;
}

// проверка: [{ id, code }] — id кабеля или жилы
export function check(cables) {
  const out = [], nos = new Set();
  for (const c of cables) {
    if (c.no && nos.has(bare(c.no))) out.push({ id: c.id, code: "tsDouble" });
    nos.add(bare(c.no));
    if (!c.type) out.push({ id: c.id, code: "cbNoType" });
    const cores = new Set();
    for (const r of c.rows) {
      if (!r.core) out.push({ id: r.id, code: "cbNoCore" });
      else if (cores.has(bare(r.core))) out.push({ id: r.id, code: "cbCoreTwice" });
      cores.add(bare(r.core));
      // занят один конец, второй пуст
      if (!!r.fd !== !!r.td) out.push({ id: r.id, code: "cbOneEnd" });
    }
  }
  return out;
}
