// Компоненты проекта — перечень в свойствах, по группам (семействам); группа сворачивается, все сразу — кнопкой у поиска.
// Поиск сверху подсвечивает найденное в перечне и на поле (лист, чертёж, калькулятор);
// ищется по обозначению, семейству, описанию, артикулу и изготовителю. Строка поиска помнится, пока программа открыта.
// Выбранный аппарат подсвечен на любом виде — со всеми своими контактами, а в перечне открытой панели его группа открывается.
import { FAMILIES, famName } from "./families.js";
import { icon, UI } from "./symbols.js";
import { t, getLang } from "./i18n.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const TRI = `<svg viewBox="0 0 24 24"><path d="M7 9.5h10L12 15.5z" fill="currentColor"/></svg>`; // как у разделов
let query = "";
let opened = null; // аппарат, ради которого последний раз открыли перечень: свернуть группу снова можно
const shut = new Set(JSON.parse(localStorage.getItem("volt-comp-shut") || "[]"));
const keepShut = () => localStorage.setItem("volt-comp-shut", JSON.stringify([...shut]));

// в перечне — аппараты; провода между участками и контакты реле (у них обозначение мастера) — нет
export const listed = (pr) =>
  Object.values(pr.blocks)
    .filter((b) => FAMILIES[b.fam] && !(b.head && b.fam === "BUS") && !b.of)
    .sort((a, b) => String(a.attrs.TAG1 || "").localeCompare(String(b.attrs.TAG1 || ""), undefined, { numeric: true }));
const words = (b) => [b.attrs.TAG1, famName(b.fam, getLang()), b.attrs.DESC1, b.attrs.CAT, b.attrs.MFG].filter(Boolean).join(" ");
const hit = (b) => !!query && words(b).toLowerCase().includes(query);

// подсветить на поле: найденное поиском и выбранный аппарат с его контактами — всё, что помечено data-id
export function mark(pr, sel) {
  const ids = new Set(pr && query ? listed(pr).filter(hit).map((b) => b.id) : []);
  const own = new Set();
  if (pr && sel?.type === "block" && pr.blocks[sel.id]) {
    own.add(sel.id);
    for (const b of Object.values(pr.blocks)) if (b.of === sel.id) own.add(b.id);
  }
  for (const e of document.querySelectorAll("#work [data-id]")) {
    e.classList.toggle("found", ids.has(e.dataset.id));
    e.classList.toggle("picked", own.has(e.dataset.id));
  }
}

// выбранный аппарат не виден на поле — прокрутить к нему
export function reveal() {
  const e = [...document.querySelectorAll("#work .picked")].find((x) => x.getClientRects().length);
  if (!e) return;
  const r = e.getBoundingClientRect(), w = document.getElementById("work").getBoundingClientRect();
  if (r.right < w.left || r.left > w.right || r.bottom < w.top || r.top > w.bottom) e.scrollIntoView({ block: "center", inline: "center" });
}

// раздел «Компоненты»: строка поиска, свернуть/развернуть всё и перечень по группам; нажать строку — выбрать аппарат
export function fill(box, pr, select, sel) {
  // выбран контакт — в перечне его аппарат
  const pick = sel?.type === "block" && pr.blocks[sel.id] ? pr.blocks[sel.id].of || sel.id : null;
  // панель свёрнута — в перечне ничего не выделяется и не открывается, пока её не развернут
  const side = document.getElementById("side"), seen = !side.hidden && !side.classList.contains("props-shut");
  let fresh = seen && !!pick && pick !== opened && !!pr.blocks[pick];
  if (fresh) {
    shut.delete(pr.blocks[pick].fam);
    keepShut();
    if (box.hidden) box.previousSibling.click();
  }
  if (seen) opened = pick;
  const field = document.createElement("div");
  field.className = "comp-find";
  field.innerHTML = `${UI.search}<input class="inp" type="search" autocomplete="off"><button class="ibtn"></button>`;
  const [, inp, all] = field.children;
  inp.title = t("compFind");
  inp.value = query;
  const list = document.createElement("div");
  list.className = "comp-list";
  box.append(field, list);
  const groups = () => {
    const by = new Map(Object.keys(FAMILIES).map((f) => [f, []]));
    for (const b of listed(pr)) by.get(b.fam).push(b);
    return [...by].filter(([, bs]) => bs.length);
  };
  const show = () => {
    list.innerHTML = "";
    let first = null;
    const gs = groups();
    const allShut = gs.every(([f]) => shut.has(f));
    all.innerHTML = allShut ? UI.unfold : UI.fold;
    all.title = t(allShut ? "unfoldAll" : "foldAll");
    for (const [f, bs] of gs) {
      const found = bs.filter(hit).length;
      // при поиске группа с найденным открыта
      const closed = shut.has(f) && !found;
      const head = document.createElement("button");
      head.className = "comp-group" + (closed ? " shut" : "");
      head.innerHTML = `${TRI}<span>${esc(famName(f, getLang()))}</span><small class="muted">${found ? `${found} / ` : ""}${bs.length}</small>`;
      head.onclick = () => {
        if (closed) shut.delete(f);
        else shut.add(f);
        keepShut();
        show();
      };
      list.append(head);
      if (closed) continue;
      for (const b of bs) {
        const tag = String(b.attrs.TAG1 || ""), on = hit(b);
        const at = on ? tag.toLowerCase().indexOf(query) : -1;
        const name = at < 0 ? esc(tag) : `${esc(tag.slice(0, at))}<mark>${esc(tag.slice(at, at + query.length))}</mark>${esc(tag.slice(at + query.length))}`;
        const it = document.createElement("div");
        it.className = "acc-item" + (on ? " found" : "") + (seen && pick === b.id ? " on" : "");
        it.innerHTML = `${icon(b.fam)}<span>${name} <small class="muted">${esc(b.attrs.DESC1 || "")}</small></span>`;
        it.onclick = () => {
          select({ type: "block", id: b.id });
          reveal();
        };
        list.append(it);
        if (on && !first) first = it;
      }
    }
    const now = list.querySelector(".acc-item.on");
    const cur = (fresh && now) || first || now;
    fresh = false;
    if (cur) list.scrollTop = cur.offsetTop - list.offsetTop - (list.clientHeight - cur.offsetHeight) / 2;
    mark(pr, sel);
  };
  all.onclick = () => {
    const gs = groups().map(([f]) => f);
    if (gs.every((f) => shut.has(f))) shut.clear();
    else gs.forEach((f) => shut.add(f));
    keepShut();
    show();
  };
  inp.oninput = () => {
    query = inp.value.trim().toLowerCase();
    show();
  };
  show();
  return listed(pr).length;
}
