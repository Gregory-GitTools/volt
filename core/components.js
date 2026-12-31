// Компоненты проекта — перечень в свойствах, по группам (семействам); группа сворачивается, все сразу — кнопкой у поиска.
// Поиск сверху подсвечивает найденное в перечне и на поле (лист, чертёж, калькулятор);
// ищется по обозначению, семейству, описанию, артикулу и изготовителю. Строка поиска помнится, пока программа открыта.
// Выбранный аппарат подсвечен на любом виде — со всеми своими контактами, а в перечне открытой панели его группа открывается.
import { FAMILIES, HEADER_FAMILIES, ACCESSORIES, FAM_CHOICE, famName } from "./families.js";
import { changeFamily } from "./model.js";
import { refam } from "./library.js";
import { icon, UI } from "./symbols.js";
import { t, getLang } from "./i18n.js";
import { limit } from "./heights.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const TRI = `<svg viewBox="0 0 24 24"><path d="M7 9.5h10L12 15.5z" fill="currentColor"/></svg>`; // как у разделов
let query = "", last = "";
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

// семейства, из которых выбирает аппарат: заголовок точки, аксессуар или обычный
export const famChoice = (b) => (b.head || b.tie ? HEADER_FAMILIES : FAMILIES[b.fam].kind === "acc" ? ACCESSORIES : FAM_CHOICE);
// «MS  Пускатель» — код AutoCAD Electrical, отступ, название
export const famText = (f) => `${f}\u2003${famName(f, getLang())}`;
// сменить семейство: запись в базе переезжает вместе с аппаратом
export function setFamily(pr, b, v) {
  const from = b.fam;
  changeFamily(pr, b.id, v);
  refam(b, from, pr);
  if (b.head) b.conn = v === "BUS" ? "direct" : "bus";
}
export const canSpec = (b) => b.attrs.U_SUM !== "YES"; // сводная нагрузка для расчёта в спецификацию не идёт
let top = 0; // прокрутка перечня — переживает перерисовку панели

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

// раздел «Компоненты»: строка поиска, свернуть/развернуть всё и перечень по группам; нажать строку — выбрать аппарат;
// справа — семейство и галочка «в спецификацию» (у группы — всей сразу; по галочкам можно вести зажатой мышью)
// шкафы — места, где стоят аппараты (не клеммы, кабели и детали)
const cabs = (pr) => new Set(Object.values(pr.blocks).filter((x) => x.attrs.LOC && !["PART", "T0", "W0", "BUS"].includes(x.fam) && FAMILIES[x.fam]?.kind !== "acc").map((x) => x.attrs.LOC));

export function fill(box, pr, ctx, sel) {
  const { select } = ctx;
  const places = cabs(pr);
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
  limit(list, "components");
  box.append(field, list);
  const groups = () => {
    const by = new Map(Object.keys(FAMILIES).map((f) => [f, []]));
    for (const b of listed(pr)) by.get(b.fam).push(b);
    return [...by].filter(([, bs]) => bs.length);
  };
  const tick = (on, title) => {
    const c = document.createElement("input");
    c.type = "checkbox";
    c.className = "comp-pick";
    c.checked = on;
    c.title = title;
    return c;
  };
  const setSpec = (bs, v) => bs.forEach((b) => (v ? (b.spec = true) : delete b.spec));
  // по галочкам — зажатой мышью: всем то же, что первой; щелчок с клавиатуры и пальцем — обычный
  const paint = (e, b) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    e.preventDefault();
    const v = !b.spec;
    const set = (c) => {
      const x = c && pr.blocks[c.dataset.id];
      if (!x || c.disabled) return;
      setSpec([x], v);
      c.checked = v;
    };
    set(e.currentTarget);
    const move = (m) => set(document.elementFromPoint(m.clientX, m.clientY)?.closest(".comp-pick[data-id]"));
    const end = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      ctx.change();
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };
  const show = () => {
    list.innerHTML = "";
    let first = null;
    const gs = groups();
    const allShut = gs.every(([f]) => shut.has(f));
    all.innerHTML = TRI;
    all.classList.add("bar-fold");
    all.classList.toggle("shut", allShut);
    all.removeAttribute("title");
    for (const [f, bs] of gs) {
      const found = bs.filter(hit).length;
      // при поиске группа с найденным открыта
      const closed = shut.has(f) && !found;
      const head = document.createElement("div");
      head.tabIndex = 0;
      head.setAttribute("role", "button");
      head.className = "comp-group" + (closed ? " shut" : "");
      head.innerHTML = `${TRI}<small class="muted">${found ? `${found} / ` : ""}${bs.length}</small><b class="comp-code">${f}</b><span>${esc(famName(f, getLang()))}</span>`;
      head.onclick = () => {
        if (closed) shut.delete(f);
        else shut.add(f);
        keepShut();
        show();
      };
      head.onkeydown = (e) => {
        if (e.target !== head || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        head.onclick();
      };
      const can = bs.filter(canSpec), n = can.filter((b) => b.spec).length;
      const whole = tick(!!can.length && n === can.length, t("spPickAll"));
      whole.indeterminate = n > 0 && n < can.length;
      whole.disabled = !can.length;
      whole.onclick = (e) => e.stopPropagation();
      whole.onchange = () => {
        setSpec(can, n < can.length);
        ctx.change();
      };
      head.append(whole);
      list.append(head);
      if (closed) continue;
      for (const b of bs) {
        const tag = String(b.attrs.TAG1 || ""), on = hit(b);
        const at = on ? tag.toLowerCase().indexOf(query) : -1;
        const name = at < 0 ? esc(tag) : `${esc(tag.slice(0, at))}<mark>${esc(tag.slice(at, at + query.length))}</mark>${esc(tag.slice(at + query.length))}`;
        const it = document.createElement("div");
        it.className = "acc-item" + (on ? " found" : "") + (seen && pick === b.id ? " on" : "");
        // аксессуар — с обозначением своего аппарата, деталь шкафа — с его местом
        const host = pr.blocks[b.owner]?.attrs.TAG1 || (b.fam === "PART" && places.has(b.attrs.LOC) ? "+" + b.attrs.LOC : "");
        it.innerHTML = `${icon(b.fam)}<span>${name} <small class="muted">${esc(host ? "→ " + host : b.attrs.DESC1 || "")}</small></span>`;
        it.onclick = () => {
          select({ type: "block", id: b.id });
          reveal();
        };
        // семейство: список заполняется, когда его открывают
        const fs = document.createElement("select");
        fs.className = "inp comp-fam";
        fs.title = famText(b.fam);
        fs.append(new Option(b.fam, b.fam));
        fs.onpointerdown = fs.onfocus = () => {
          if (fs.options.length > 1) return;
          const l = famChoice(b);
          fs.replaceChildren(...(l.includes(b.fam) ? l : [b.fam, ...l]).map((x) => new Option(famText(x), x, false, x === b.fam)));
        };
        fs.onclick = (e) => e.stopPropagation();
        fs.onchange = () => {
          setFamily(pr, b, fs.value);
          ctx.change();
        };
        const c = tick(!!b.spec, t("spPick"));
        c.dataset.id = b.id;
        c.disabled = !canSpec(b);
        c.onpointerdown = (e) => !c.disabled && paint(e, b);
        c.onclick = (e) => {
          e.stopPropagation();
          if (e.detail && e.pointerType !== "touch") e.preventDefault(); // мышью отмечает paint
        };
        c.onchange = () => {
          setSpec([b], c.checked);
          ctx.change();
        };
        it.append(fs, c);
        list.append(it);
        if (on && !first) first = it;
      }
    }
    const now = list.querySelector(".acc-item.on");
    const cur = (fresh && now) || (query !== last && first);
    fresh = false;
    last = query;
    list.scrollTop = top;
    if (cur) list.scrollTop = cur.offsetTop - list.offsetTop - (list.clientHeight - cur.offsetHeight) / 2;
    mark(pr, sel);
  };
  list.onscroll = () => (top = list.scrollTop);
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
