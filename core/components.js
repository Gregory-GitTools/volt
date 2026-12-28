// Компоненты проекта — перечень в свойствах. Поиск сверху подсвечивает найденное в перечне и на поле (лист, чертёж, калькулятор);
// ищется по обозначению, семейству, описанию, артикулу и изготовителю. Строка поиска помнится, пока программа открыта.
import { FAMILIES, famName } from "./families.js";
import { icon, UI } from "./symbols.js";
import { t, getLang } from "./i18n.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
let query = "";

// в перечне — аппараты; провода между участками и контакты реле (у них обозначение мастера) — нет
export const listed = (pr) =>
  Object.values(pr.blocks)
    .filter((b) => FAMILIES[b.fam] && !(b.head && b.fam === "BUS") && !b.of)
    .sort((a, b) => String(a.attrs.TAG1 || "").localeCompare(String(b.attrs.TAG1 || ""), undefined, { numeric: true }));
const words = (b) => [b.attrs.TAG1, famName(b.fam, getLang()), b.attrs.DESC1, b.attrs.CAT, b.attrs.MFG].filter(Boolean).join(" ");
const hit = (b) => !!query && words(b).toLowerCase().includes(query);

// подсветить найденное на поле: всё, что помечено data-id аппарата
export function mark(pr) {
  const ids = new Set(pr && query ? listed(pr).filter(hit).map((b) => b.id) : []);
  for (const e of document.querySelectorAll("#work [data-id]")) e.classList.toggle("found", ids.has(e.dataset.id));
}

// раздел «Компоненты»: строка поиска и перечень; нажать строку — выбрать аппарат
export function fill(box, pr, select) {
  const field = document.createElement("div");
  field.className = "comp-find";
  field.innerHTML = `${UI.search}<input class="inp" type="search" autocomplete="off">`;
  const inp = field.lastChild;
  inp.title = t("compFind");
  inp.value = query;
  const list = document.createElement("div");
  list.className = "comp-list";
  box.append(field, list);
  const show = () => {
    list.innerHTML = "";
    let first = null;
    for (const b of listed(pr)) {
      const tag = String(b.attrs.TAG1 || ""), on = hit(b);
      const at = on ? tag.toLowerCase().indexOf(query) : -1;
      const name = at < 0 ? esc(tag) : `${esc(tag.slice(0, at))}<mark>${esc(tag.slice(at, at + query.length))}</mark>${esc(tag.slice(at + query.length))}`;
      const it = document.createElement("div");
      it.className = "acc-item" + (on ? " found" : "");
      it.innerHTML = `${icon(b.fam)}<span>${name} <small class="muted">${esc(famName(b.fam, getLang()))}</small></span>`;
      it.onclick = () => select({ type: "block", id: b.id });
      list.append(it);
      if (on && !first) first = it;
    }
    if (first) list.scrollTop = first.offsetTop - list.offsetTop - 4;
    mark(pr);
  };
  inp.oninput = () => {
    query = inp.value.trim().toLowerCase();
    show();
  };
  show();
  return listed(pr).length;
}
