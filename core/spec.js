// Спецификация — сводная таблица по отмеченным компонентам (b.spec): одинаковый артикул — одна строка.
// Количество считается: у клеммника — его клеммы, у кабеля — длина, у остального — один; своё — в b.qty.
import { FAMILIES, famName } from "./families.js";
import { icon, UI } from "./symbols.js";
import { t, getLang } from "./i18n.js";
import { termList } from "./terms.js";
import { blockOf } from "./strips.js";
import { listed, canSpec } from "./components.js";
import { find } from "./library.js";
import { limit } from "./heights.js";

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

// раздел «Спецификация» левой панели, под «Компонентами»: артикул, обозначения, количество; нажать — выбрать аппарат,
// ещё раз — следующий с тем же артикулом. Полная таблица — кнопкой внизу. Возвращает число отмеченных компонентов.
let top = 0; // прокрутка переживает перерисовку панели
export function panel(box, pr, ctx) {
  const rows = build(pr), list = document.createElement("div");
  const pick = ctx.sel.type === "block" ? pr.blocks[ctx.sel.id]?.of || ctx.sel.id : null;
  const put = (tag, cls, text, to) => {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = text;
    to.append(e);
    return e;
  };
  list.className = "spec-list";
  limit(list, "spec");
  for (const x of rows) {
    const it = document.createElement("div"), at = x.blocks.findIndex((b) => b.id === pick);
    const tags = x.blocks.map((b) => b.attrs.TAG1).filter(Boolean).join(", ");
    it.className = "acc-item" + (at >= 0 ? " on" : "");
    it.innerHTML = icon(x.fam);
    it.title = [x.cat, x.desc || famName(x.fam, getLang()), tags].filter(Boolean).join("\n");
    const s = put("span", "", (x.cat || famName(x.fam, getLang())) + " ", it);
    put("small", "muted", tags, s);
    put("b", x.qty ? "" : "sp-miss", x.qty ? `${x.qty} ${t(x.fam === "W0" ? "spM" : "spPcs")}` : t("spNoLen"), it);
    it.onclick = () => ctx.select({ type: "block", id: x.blocks[(at + 1) % x.blocks.length].id });
    list.append(it);
  }
  if (!rows.length) put("div", "muted spec-none", t("spHint"), list);
  list.onscroll = () => (top = list.scrollTop);
  box.append(list);
  const open = document.createElement("button");
  open.className = "tbtn spec-open";
  open.innerHTML = `${UI.spec}<span>${t("spOpen")}</span>`;
  open.disabled = ctx.view === "spec";
  open.onclick = () => ctx.show("spec");
  box.append(open);
  list.scrollTop = top;
  return rows.reduce((s, x) => s + x.blocks.length, 0);
}
