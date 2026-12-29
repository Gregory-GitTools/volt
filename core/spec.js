// Спецификация — сводная таблица по отмеченным компонентам (b.spec): одинаковый артикул — одна строка.
// Количество считается: у клеммника — его клеммы, у кабеля — длина, у остального — один; своё — в b.qty.
import { FAMILIES } from "./families.js";
import { termList } from "./terms.js";
import { blockOf } from "./strips.js";
import { listed, canSpec } from "./components.js";
import { find } from "./library.js";

const norm = (s) => String(s ?? "").trim().toUpperCase();
// вид контакта (NO, NC, SW) стоит в описании у части записей и блоков — описанием не считается
const text = (s) => (/^(NO|NC|SW)([/+](NO|NC))?$/.test(norm(s)) ? "" : s);
export const fixed = (b) => b.fam === "T0" || b.fam === "W0"; // считается само
export function qtyOf(p, b) {
  if (b.fam === "T0") {
    const s = (p.strips || []).find((x) => blockOf(p, x.tag)?.id === b.id);
    return s ? s.rows.length : termList(b).filter((q) => q.side === "top").length || 1;
  }
  if (b.fam === "W0") return +b.attrs.LEN || 0;
  return +b.qty > 0 ? +b.qty : 1;
}

export function build(p) {
  const by = new Map(), order = Object.keys(FAMILIES);
  for (const b of listed(p)) {
    if (!b.spec || !canSpec(b)) continue;
    const a = b.attrs, r = find(b.fam, a.MFG, a.CAT);
    // без артикула одинаковым считается одно семейство с одним описанием; без описания — каждый сам по себе
    const key = a.CAT ? `${norm(a.MFG)}|${norm(a.CAT)}` : `${b.fam}|${norm(a.DESC1) || b.id}`;
    const x = by.get(key) || by.set(key, { key, fam: b.fam, blocks: [], qty: 0, cat: a.CAT || "", mfg: a.MFG || "", desc: text(r?.DESCRIPTION) || text(a.CATDESC) || (a.CAT ? "" : a.DESC1) || "" }).get(key);
    x.blocks.push(b);
    x.qty += qtyOf(p, b);
  }
  return [...by.values()].sort((x, y) => order.indexOf(x.fam) - order.indexOf(y.fam) || x.cat.localeCompare(y.cat, undefined, { numeric: true }));
}
