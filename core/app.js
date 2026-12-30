// Оболочка: кнопки справа вверху (лупа → строка поиска проекта, режим → барабан режимов, аппаратура → барабан аппаратов),
// окно справа (настройки), левая панель, рабочее поле со схемой и графиком.
import { t, getLang, setLang, LANGS, READY } from "./i18n.js";
import { UI, icon } from "./symbols.js";
import * as COMP from "./components.js";
import { limit, grip } from "./heights.js";
import { createFloat } from "./float.js";
import { PALETTE, ACCESSORIES, CONTROL, GROUPS, VARIANTS, ATTRS, FAMILIES, famName } from "./families.js";
import { createDrum, LABELS_MS } from "./drum.js";
import * as store from "./store.js";
import { newProject, mergeProject, upgrade } from "./model.js";
import * as lib from "./library.js";
import { readTable } from "./xlsx.js";
import * as DXF from "./dxf.js";
import { createView, VIEW_CMDS, needsField } from "./view.js";
import { createCalculator } from "../modules/calculator.js";
import { createSheet } from "../modules/sheet.js";
import { createMarking } from "../modules/marking.js";
import { createStrips } from "../modules/strips.js";
import { createCables } from "../modules/cables.js";
import { createSpec } from "../modules/spec.js";
import { createChart } from "../modules/chart.js";
import { createBooks } from "../modules/books.js";

const $ = (id) => document.getElementById(id);
const phone = matchMedia("(max-width: 600px)");
document.documentElement.lang = getLang();

// режимы барабана; ready — сделан, phone — доступен на телефоне
const MODES = [
  { key: "calc", ready: true, phone: true },
  { key: "line", ready: true },
  { key: "principal", ready: true },
  { key: "control", ready: true },
  { key: "strips", ready: true },
  { key: "cables", ready: true },
  { key: "marking", ready: true },
  { key: "spec", ready: true },
  { key: "catalog", ready: true },
  { key: "books", ready: true },
  { key: "plc" },
  { key: "chart", ready: true },
  { key: "settings", ready: true, phone: true },
];

let modesOpen = false; // барабан режимов
let partsOpen = false; // барабан аппаратуры
let viewOpen = false; // барабан «Вид»
let mode = "calc"; // последний выбранный режим — значок его кнопки
let panel = null; // "settings"
let catFam = null; // категория (таблица каталога) в таблице базы; "" — все
// закладки рабочего поля — открытые виды; окно, вынесенное из закладки, открыто с ?view=…&p=… и помнит только себя
const SOLO = new URLSearchParams(location.search);
const solo = SOLO.get("view");
const wins = new Map(), away = new Map(); // окна видов: вид → окно; какие виды открыты в каждом из них
let tabs = [];
let saveTimer = 0;

const ctx = {
  p: null,
  sel: { type: "project" },
  chart: localStorage.getItem("volt.chart") === "1",
  view: "calc", // на поле: calc — калькулятор или лист из SHEETS
  // изменилась модель: сохранить и перерисовать; side=false — не трогать левую панель (идёт ввод)
  change(side = true) {
    commit(!side);
    clearTimeout(saveTimer);
    const p = ctx.p;
    // сохранить; всё, что вписано в аппараты, — и в базу
    saveTimer = setTimeout(() => p && (store.save(p), lib.absorb(p, store.looksOf(p.id))), 300);
    renderAll(side);
  },
  // база аппаратов для выбранного блока — в окне справа
  catalog() {
    const b = ctx.sel.type === "block" && ctx.p?.blocks[ctx.sel.id];
    if (b) catFam = lib.tableOf(b.fam);
    own.catalog.open();
    own.catalog.render();
  },
  select(sel) {
    ctx.sel = sel;
    // свёрнутую панель выбор не открывает: её убрали ради места
    if (phone.matches && sel.type !== "project") showSide(true);
    renderAll(true);
    // маркировка в другом окне покажет бирки этого аппарата
    if (!onTable() && sel.type === "block") link.postMessage({ do: "device", p: ctx.p.id, id: sel.id });
  },
  goto: (a, quiet) => goto(a, quiet),
  show: (k) => pickMode(MODES.find((m) => m.key === k), true),
  // внешний вид аппарата: из Layout проекта, иначе из базы по производителю и артикулу
  lookOf(b) {
    const own = ctx.p && store.looksOf(ctx.p.id)[b.id];
    if (own) return { ...own, from: "project" };
    const r = lib.find(b.fam, b.attrs.MFG, b.attrs.CAT);
    const svg = lib.lookOf(r);
    return svg ? { svg, w: +r.VOLT_W || 0, h: +r.VOLT_H || 0, from: "base" } : null;
  },
  toast,
};
// база изменилась (подключили папку, дописали записи) — таблица открыта, перерисовать
lib.onChange(() => {
  const n = lib.cleaned();
  if (n) toast(`${t("libCleaned")}: ${n}`);
  own.catalog.render();
  if (ctx.p && onSheet()) renderAll(); // прочитаны описания блоков — символы листа другие
});

// у каждого листа своё поле; калькулятор считается всегда — его расчёт и цвета нужны и другим листам
const SHEETS = ["line", "principal", "control"];
const calcEl = document.createElement("div");
// калькулятор — того же вида, что листы: поле модели AutoCAD, сетка, линии в пиксель
calcEl.className = "cad calc-field";
calcEl.style.setProperty("--g", "15px");
$("scheme").append(calcEl);
const calc = createCalculator(ctx, calcEl);
const sheets = {};
for (const k of SHEETS) {
  const el = document.createElement("div");
  $("scheme").append(el);
  sheets[k] = { el, mod: createSheet(ctx, el, calc, k) };
}
// маркировка — таблица: своё поле без сетки, вместо листа
const markEl = document.createElement("div");
$("scheme").append(markEl);
const marking = createMarking(ctx, markEl, calc);
const onMarks = () => !!ctx.p && ctx.view === "marking";
// клеммник — такая же таблица
const stripEl = document.createElement("div");
$("scheme").append(stripEl);
const strips = createStrips(ctx, stripEl, calc);
const onStrips = () => !!ctx.p && ctx.view === "strips";
// кабели — тоже таблица
const cableEl = document.createElement("div");
$("scheme").append(cableEl);
const cables = createCables(ctx, cableEl, calc);
const onCables = () => !!ctx.p && ctx.view === "cables";
// спецификация — по галочкам «Компонентов»
const specEl = document.createElement("div");
$("scheme").append(specEl);
const spec = createSpec(ctx, specEl, calc);
const onSpec = () => !!ctx.p && ctx.view === "spec";
// база аппаратов и библиотека — закладкой; то же окно бывает и на поле, и отдельным
const own = {}; // вид → его окно (ownWindow)
const ownEl = {};
for (const k of ["catalog", "books"]) {
  ownEl[k] = document.createElement("div");
  ownEl[k].className = "base-tab";
  $("scheme").append(ownEl[k]);
}
const onOwn = () => !!ctx.p && ctx.view in ownEl;
const base = { side: (title, body, tools) => (calc.side(title, body, tools), (tools.innerHTML = "")), removeSelected() {}, place() {}, startDrag() {} };
const onTable = () => onMarks() || onStrips() || onCables() || onSpec() || onOwn();
const onSheet = () => !!ctx.p && SHEETS.includes(ctx.view);

// масштаб рабочего поля, а не браузера: Ctrl+колесо (и щипок тачпада), Ctrl+плюс/минус/0, два пальца на экране.
// У калькулятора и каждого листа свой масштаб, точка под курсором остаётся на месте
const ZOOM_MIN = 0.1, ZOOM_MAX = 4;
const zooms = JSON.parse(localStorage.getItem("volt-zoom") || "{}");
const zoomKey = () => (onSheet() || onTable() ? ctx.view : "calc");
const zoomEl = (k) => (k === "calc" ? calcEl : k === "marking" ? markEl : k === "strips" ? stripEl : k === "cables" ? cableEl : k === "spec" ? specEl : ownEl[k] || sheets[k].el);
for (const k of ["calc", ...SHEETS, "strips", "cables", "marking", "spec", ...Object.keys(ownEl)]) zoomEl(k).style.zoom = zooms[k] || 1;
// линии листов и калькулятора — в один пиксель экрана, как AutoCAD, при любой плотности экрана и масштабе поля
const hair = () => ["calc", ...SHEETS].forEach((k) => zoomEl(k).style.setProperty("--hair", 1 / devicePixelRatio / (+zoomEl(k).style.zoom || 1) + "px"));
const watchDpr = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => (hair(), watchDpr()), { once: true });
hair();
watchDpr();
function zoomTo(z, cx, cy) {
  const k = zoomKey(), el = zoomEl(k), sc = $("scheme"), r = sc.getBoundingClientRect();
  const old = +el.style.zoom || 1;
  z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
  if (Math.abs(z - 1) < 0.04) z = 1;
  if (z === old) return;
  const px = (cx ?? r.left + r.width / 2) - r.left, py = (cy ?? r.top + r.height / 2) - r.top;
  const x = (sc.scrollLeft + px) / old, y = (sc.scrollTop + py) / old;
  el.style.zoom = z;
  zooms[k] = z;
  hair();
  localStorage.setItem("volt-zoom", JSON.stringify(zooms));
  sc.scrollLeft = x * z - px;
  sc.scrollTop = y * z - py;
}
const zoomNow = () => +zoomEl(zoomKey()).style.zoom || 1;
$("scheme").addEventListener("wheel", (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  view.wheel();
  zoomTo(zoomNow() * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002)), e.clientX, e.clientY);
}, { passive: false });
addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key === "+" || e.key === "=" ? 1.2 : e.key === "-" ? 1 / 1.2 : e.key === "0" ? 0 : null;
  if (k == null) return;
  e.preventDefault();
  zoomTo(k ? zoomNow() * k : 1);
});
const pinch = { d: 0, z: 1 };
const fingers = (t) => [Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
$("scheme").addEventListener("touchstart", (e) => {
  if (e.touches.length === 2) Object.assign(pinch, { d: fingers(e.touches)[0], z: zoomNow() });
}, { passive: true });
$("scheme").addEventListener("touchmove", (e) => {
  if (e.touches.length !== 2 || !pinch.d) return;
  e.preventDefault();
  const [d, x, y] = fingers(e.touches);
  zoomTo(pinch.z * (d / pinch.d), x, y);
}, { passive: false });
$("scheme").addEventListener("touchend", (e) => {
  if (e.touches.length < 2) pinch.d = 0;
});
const sheet = () => (onSheet() ? sheets[ctx.view].mod : onMarks() ? marking : onStrips() ? strips : onCables() ? cables : onSpec() ? spec : onOwn() ? base : calc); // куда ставить и что удалять
const view = createView({ scheme: $("scheme"), el: () => zoomEl(zoomKey()), key: zoomKey, zoom: zoomNow, zoomTo, onTool: () => renderRail(), tags: viewTags, find: findTag });
const chart = createChart(ctx, $("chart"));

// ---------- отмена (Ctrl+Z) и возврат (Ctrl+Y): снимок модели после каждого изменения; набор в поле — одним шагом ----------
const hist = { id: null, p: "", sel: null, undo: [], redo: [], typing: 0 };
// открыли другой проект — история с чистого листа
function track() {
  const id = ctx.p?.id ?? null;
  if (id !== hist.id) Object.assign(hist, { id, p: ctx.p ? JSON.stringify(ctx.p) : "", sel: ctx.sel, undo: [], redo: [], typing: 0 });
}
function commit(typing) {
  track();
  const now = JSON.stringify(ctx.p);
  if (now === hist.p) return;
  if (!(typing && performance.now() - hist.typing < 1500)) {
    hist.undo.push({ p: hist.p, sel: hist.sel });
    if (hist.undo.length > 200) hist.undo.shift();
  }
  hist.redo = [];
  Object.assign(hist, { p: now, sel: ctx.sel, typing: typing ? performance.now() : 0 });
}
function travel(from, to) {
  track();
  if (!from.length) return;
  to.push({ p: hist.p, sel: ctx.sel });
  const s = from.pop();
  Object.assign(hist, { p: s.p, sel: s.sel, typing: 0 });
  ctx.p = JSON.parse(s.p);
  ctx.sel = s.sel;
  clearTimeout(saveTimer);
  store.save(ctx.p);
  renderAll();
}

function renderAll(side = true) {
  track();
  saveSession();
  calc.render();
  calcEl.hidden = onSheet() || onTable();
  markEl.hidden = !onMarks();
  if (onMarks()) marking.render();
  stripEl.hidden = !onStrips();
  if (onStrips()) strips.render();
  cableEl.hidden = !onCables();
  if (onCables()) cables.render();
  specEl.hidden = !onSpec();
  if (onSpec()) spec.render();
  for (const k in ownEl) ownEl[k].hidden = !(onOwn() && ctx.view === k);
  for (const k of SHEETS) {
    const on = onSheet() && ctx.view === k;
    sheets[k].el.hidden = !on;
    if (on) sheets[k].mod.render();
    else sheets[k].el.innerHTML = "";
  }
  if (side) renderSide();
  else calc.refreshSide();
  COMP.mark(ctx.p, ctx.sel);
  renderChartPane();
  renderTabs();
}

// ---------- закладки: нажать — вид; перетащить по полосе — порядок; утащить с полосы — вид в своём окне,
// его можно поставить на другой монитор; окна одного проекта видят изменения друг друга ----------
const VIEWS = ["calc", ...SHEETS, "strips", "cables", "marking", "spec", ...Object.keys(ownEl)];
function renderTabs() {
  const bar = $("tabs");
  bar.hidden = phone.matches;
  tellViews();
  if (ctx.p && !tabs.includes(ctx.view)) tabs.push(ctx.view);
  document.title = ctx.p ? `${ctx.p.number} ${ctx.p.name} — ${t(ctx.view)} · Volt` : "Volt";
  bar.innerHTML = "";
  for (const k of tabs) {
    const tab = document.createElement("div");
    tab.className = "tab" + (k === ctx.view ? " on" : "");
    tab.dataset.k = k;
    tab.innerHTML = `${UI[k]}<span></span><button class="tab-x">${UI.close}</button>`;
    tab.children[1].textContent = t(k);
    tab.lastChild.onclick = () => closeTab(k);
    tab.onpointerdown = (e) => dragTab(e, tab, k);
    bar.append(tab);
  }
  if (!ctx.p || solo) return;
  // «+» — открыть вид, которого ещё нет в закладках
  const more = VIEWS.filter((k) => !tabs.includes(k));
  const plus = document.createElement("button");
  plus.className = "tab-plus" + (more.length ? "" : " pale");
  plus.innerHTML = UI.plus;
  plus.title = t("openView");
  plus.onclick = () => {
    if (!more.length) return;
    const menu = document.createElement("div");
    menu.className = "tab-menu";
    for (const k of more) {
      const b = document.createElement("button");
      b.innerHTML = `${UI[k]}<span></span>`;
      b.lastChild.textContent = t(k);
      b.onclick = () => (own[k] ? own[k].dock() : pickMode(MODES.find((m) => m.key === k), true));
      menu.append(b);
    }
    const r = plus.getBoundingClientRect();
    menu.style.left = r.left + "px";
    menu.style.top = r.bottom + "px";
    document.body.append(menu);
    setTimeout(() => addEventListener("pointerdown", (e) => !menu.contains(e.target) && menu.remove(), { once: true }));
    menu.addEventListener("click", () => menu.remove());
  };
  bar.append(plus);
}
function showView(k) {
  if (ctx.view === k) return;
  mode = ctx.view = k;
  // выбранный аппарат остаётся выбранным и на другом виде — там он тоже подсвечен; остальное выбрано только на своём виде
  ctx.sel = ctx.sel.type === "block" && ctx.p?.blocks[ctx.sel.id] ? { type: "block", id: ctx.sel.id } : { type: "project" };
  renderRail();
  renderAll();
  if (ctx.sel.type === "block") COMP.reveal();
}
function closeTab(k) {
  const i = tabs.indexOf(k);
  tabs = tabs.filter((x) => x !== k);
  if (!tabs.length) return solo ? close() : open(null);
  if (ctx.view === k) showView(tabs[Math.min(i, tabs.length - 1)]);
  else {
    renderRail();
    renderAll(false);
  }
}
function dragTab(e, tab, k) {
  if (e.button !== 0 || e.target.closest(".tab-x")) return;
  if (solo) return dragWindow(e, tab, k);
  const bar = $("tabs"), x0 = e.clientX, y0 = e.clientY, r0 = tab.getBoundingClientRect();
  let moved = false, out = false, ghost = null, win = null;
  tab.setPointerCapture(e.pointerId);
  tab.onpointermove = (m) => {
    if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
    moved = true;
    // закладка едет за указателем над всем окном; ниже полосы — уже окно
    if (!ghost) {
      ghost = tab.cloneNode(true);
      ghost.className = "tab tab-ghost on";
      ghost.style.width = r0.width + "px";
      document.body.append(ghost);
      tab.classList.add("drag");
    }
    const b = bar.getBoundingClientRect();
    out = m.clientY > b.bottom + 30 || m.clientY < 0 || m.clientX < 0 || m.clientX > innerWidth;
    // база и библиотека с полосы — сразу окно на поле; дальше его ведёт float: за край программы — отдельным окном, обратно — закладкой
    if (out && own[k]) {
      tab.onpointermove = tab.onpointerup = tab.onpointercancel = null;
      ghost.remove();
      own[k].undock();
      return own[k].float.grab(m, Math.min(x0 - r0.left, 200), y0 - r0.top, e);
    }
    // утащили с полосы — сразу настоящее окно, оно едет за указателем и за пределами программы, на другой монитор;
    // окно открывается одно на одно нажатие, поэтому над полосой оно не закрывается, а ждёт: отпустили здесь — закроется
    if (out && !win) win = openView(k, m.screenX, m.screenY);
    if (win) win.moveTo(Math.round(m.screenX - 60), Math.round(m.screenY - 15));
    ghost.hidden = !!win && out;
    tab.classList.toggle("away", !!win && out);
    ghost.classList.toggle("out", out);
    ghost.style.left = r0.left + m.clientX - x0 + "px";
    ghost.style.top = (out ? r0.top + m.clientY - y0 : r0.top) + "px";
  };
  tab.onpointerup = tab.onpointercancel = (m) => {
    tab.onpointermove = tab.onpointerup = tab.onpointercancel = null;
    ghost?.remove();
    tab.classList.remove("drag", "away");
    if (!moved) return showView(k);
    if (win && out) return detached(k, win);
    win?.close();
    if (out) return detach(k, m.screenX, m.screenY);
    dropAt(k, m.clientX);
  };
}
// новое место закладки — по центрам остальных
function dropAt(k, x) {
  const others = [...$("tabs").querySelectorAll(".tab")].filter((t) => t.dataset.k !== k);
  const at = others.filter((t) => { const r = t.getBoundingClientRect(); return r.left + r.width / 2 < x; }).length;
  tabs = tabs.filter((t) => t !== k);
  tabs.splice(at, 0, k);
  saveSession();
  renderTabs();
}
// вынесенное окно: тянуть закладку — тянуть окно; отпустить над полосой закладок главного окна — вид возвращается туда
function dragWindow(e, tab, k) {
  const sx = e.screenX, sy = e.screenY, wx = screenX, wy = screenY;
  let moved = false;
  tab.setPointerCapture(e.pointerId);
  tab.onpointermove = (m) => {
    if (!moved && Math.hypot(m.screenX - sx, m.screenY - sy) < 6) return;
    moved = true;
    moveTo(wx + m.screenX - sx, wy + m.screenY - sy);
  };
  tab.onpointerup = tab.onpointercancel = (m) => {
    tab.onpointermove = tab.onpointerup = tab.onpointercancel = null;
    const home = JSON.parse(localStorage.getItem("volt.home") || "null");
    if (!moved) return showView(k);
    if (!home) return;
    const over = m.screenX >= home.x && m.screenX <= home.x + home.w && m.screenY >= home.y - 20 && m.screenY <= home.y + home.h + 30;
    if (!over) return;
    localStorage.setItem("volt.dock", JSON.stringify({ p: ctx.p.id, view: k, x: m.screenX - home.x, t: Date.now() }));
    closeTab(k); // последняя закладка — закроется и окно
  };
}
// главное окно сообщает, где на экране его полоса закладок, — когда уходят в другое окно
function tellHome() {
  if (solo || phone.matches) return;
  const r = $("tabs").getBoundingClientRect(), dx = (outerWidth - innerWidth) / 2, dy = outerHeight - innerHeight - dx;
  localStorage.setItem("volt.home", JSON.stringify({ x: screenX + dx + r.left, y: screenY + dy + r.top, w: r.width, h: r.height }));
}
addEventListener("blur", tellHome);
addEventListener("resize", tellHome);
tellHome();
function openView(k, sx, sy) {
  const w = Math.round(outerWidth * 0.75), hh = Math.round(outerHeight * 0.75);
  return window.open(`${location.pathname}?view=${k}&p=${ctx.p.id}`, "_blank", `popup,left=${Math.round(sx - 60)},top=${Math.round(sy - 15)},width=${w},height=${hh}`);
}
// окно не открылось, пока тянули (браузер не дал), — ещё раз при отпускании
function detach(k, sx, sy) {
  const win = openView(k, sx, sy);
  if (!win) {
    renderTabs();
    return toast(t("popupBlocked"));
  }
  detached(k, win);
}
function detached(k, win) {
  win.focus();
  wins.set(k, win);
  allowScreens();
  if (tabs.length > 1) closeTab(k);
  else renderTabs();
}
// окна на другие мониторы браузер ставит только с разрешением «Управление окнами» — спросить один раз
function allowScreens() {
  if (!("getScreenDetails" in window) || localStorage.getItem("volt-screens")) return;
  localStorage.setItem("volt-screens", "1");
  getScreenDetails().catch(() => {});
}
// виды аппаратов проекта прочитаны — карточка аппарата их покажет
store.whenLooks((id) => ctx.p?.id === id && renderAll());
// хранилище браузера переполнено — изменения не сохранены
addEventListener("volt-full", () => toast(t("storeFull")));
// другое окно сохранило этот проект — взять его версию
addEventListener("storage", (e) => {
  // вид вернули из своего окна
  if (e.key === "volt.dock" && e.newValue && !solo) {
    const d = JSON.parse(e.newValue);
    if (!ctx.p || d.p !== ctx.p.id) return;
    tabs = tabs.filter((x) => x !== d.view);
    tabs.push(d.view);
    showView(d.view);
    dropAt(d.view, $("tabs").getBoundingClientRect().left + d.x);
    return focus();
  }
  if (!ctx.p || e.key !== `volt.p.${ctx.p.id}` || !e.newValue) return;
  clearTimeout(saveTimer);
  ctx.p = upgrade(JSON.parse(e.newValue));
  const s = ctx.sel;
  if ((s.type === "block" && !ctx.p.blocks[s.id]) || (s.type === "layer" && !ctx.p.layers.some((l) => l.id === s.id))) ctx.sel = { type: "project" };
  hist.p = JSON.stringify(ctx.p);
  renderAll(!document.activeElement?.closest?.("#side input, #side select, #side textarea"));
});

// ---------- ссылка из маркировки: показать вывод на чертеже. Показывает окно, где чертёж уже открыт, потом главное окно,
// а если других окон нет — новое ----------
const link = new BroadcastChannel("volt");
let answered = null;
// виды, вынесенные в свои окна: каждое сообщает главному, что в нём открыто
const me = Math.random().toString(36).slice(2);
let told = "";
function tellViews(list = ctx.p ? tabs : [], force = false) {
  const s = JSON.stringify([ctx.p?.id, list]);
  if (!solo || (s === told && !force)) return;
  told = s;
  link.postMessage({ do: "views", p: ctx.p?.id, from: me, list });
}
addEventListener("pagehide", () => tellViews([]));
link.onmessage = ({ data: d }) => {
  if (d.do === "who") return tellViews(undefined, true);
  if (d.do === "views") {
    if (solo || (d.p !== ctx.p?.id && !away.has(d.from))) return;
    if (d.p === ctx.p?.id && d.list.length) away.set(d.from, d.list);
    else away.delete(d.from);
    return renderRail();
  }
  if (d.do === "shut") return void (solo && d.p === ctx.p?.id && tabs.includes(d.k) && closeTab(d.k));
  if (d.do === "taken") return answered?.(d.n);
  if (!ctx.p || d.p !== ctx.p.id) return;
  if (d.do === "device" && onMarks()) return marking.showDevice(d.id);
  if (d.do === "device" && onStrips()) return strips.showDevice(d.id);
  if (d.do === "device" && onCables()) return cables.showDevice(d.id);
  // аппарат выбрали в другом окне — выбран и здесь: подсвечен на любом виде
  if (d.do === "device") {
    if (!ctx.p.blocks[d.id] || (ctx.sel.type === "block" && ctx.sel.id === d.id)) return;
    ctx.sel = { type: "block", id: d.id };
    return renderAll(!document.activeElement?.closest?.("#side input, #side select, #side textarea"));
  }
  if (d.do !== "goto") return;
  const view = placeView(d.a);
  const mine = d.main ? !solo : ctx.view === view;
  if (!mine) return;
  link.postMessage({ do: "taken", n: d.n });
  showPlace(d.a);
};
// вид, где есть это место: чертёж с координатами или местом аппарата, лист с аппаратом, иначе калькулятор
function placeView(a) {
  const has = (k) => ctx.p.sheets?.[k];
  if (a.view && has(a.view)) return a.view;
  return SHEETS.find((k) => has(k)?.dxf && (a.x != null || has(k).dxf.hits.some((x) => x.id === a.id))) || SHEETS.find((k) => has(k)?.items[a.id]) || "calc";
}
const ask = (msg, ms) => new Promise((ok) => {
  const n = Math.random(), done = (v) => {
    clearTimeout(timer);
    answered = null;
    ok(v);
  };
  const timer = setTimeout(() => done(false), ms);
  answered = (k) => k === n && done(true);
  link.postMessage({ do: "goto", p: ctx.p.id, n, ...msg });
});
// quiet — показать, только если чертёж есть в другом окне: это окно с места не уходит и новое не открывается
async function goto(a, quiet) {
  if (await ask({ a }, 150)) return;
  if (!solo) return quiet ? undefined : showPlace(a);
  if (await ask({ a, main: true }, 250) || quiet) return;
  localStorage.setItem("volt.goto", JSON.stringify({ p: ctx.p.id, a, t: Date.now() }));
  if (!openView(placeView(a), screenX + 120, screenY + 60)) toast(t("popupBlocked"));
}
function showPlace(a) {
  const view = placeView(a), b = ctx.p.blocks[a.id];
  mode = ctx.view = view;
  // spots, pins — сами места подключения: подсвечиваются они, а не все места аппарата; a.all — несколько мест сразу
  const all = (a.all || [a]).filter((q) => placeView({ ...q, id: q.id || a.id }) === view), spots = all.filter((q) => q.x != null);
  ctx.sel = b ? { type: "block", id: b.id, spots: spots.map(({ x, y }) => ({ x, y })), pins: all.map((q) => q.k).filter(Boolean) } : { type: "project" };
  renderRail();
  renderAll();
  const el = zoomEl(view), dxf = el.querySelector(".dxf");
  const hit = ctx.p.sheets?.[view]?.dxf?.hits.find((x) => x.id === a.id);
  // несколько мест — все в поле зрения, если надо — мельче
  const X = spots.map((q) => q.x), Y = spots.map((q) => q.y), box = { x: (Math.min(...X) + Math.max(...X)) / 2, y: (Math.min(...Y) + Math.max(...Y)) / 2, w: Math.max(...X) - Math.min(...X), h: Math.max(...Y) - Math.min(...Y) };
  const at = spots.length > 1 ? box : a.x != null ? a : hit && { x: hit.x + hit.w / 2, y: hit.y + hit.h / 2 };
  if (a.k || !dxf || !at) return (el.querySelector(".pin.spot") || el.querySelector(".block.on, .seg.on, .tie.on"))?.scrollIntoView({ block: "center", inline: "center" });
  const fit = spots.length > 1 ? Math.min($("scheme").clientWidth / (box.w + 160), $("scheme").clientHeight / (box.h + 160)) : 9;
  if (Math.min(1, fit) !== 1 ? zoomNow() !== fit : zoomNow() < 0.8 || zoomNow() > fit) zoomTo(Math.min(1, fit));
  const sc = $("scheme"), s = sc.getBoundingClientRect(), d = dxf.getBoundingClientRect(), z = zoomNow();
  sc.scrollLeft += d.left + at.x * z - (s.left + sc.clientWidth / 2);
  sc.scrollTop += d.top + at.y * z - (s.top + sc.clientHeight / 2);
}

const drawnHere = () => new Set(ctx.p.sheets?.[ctx.view]?.dxf?.hits.map((x) => x.id) || Object.keys(ctx.p.sheets?.[ctx.view]?.items || {}));
// поиск в поле: обозначения аппаратов этого вида — сперва нарисованные здесь
function viewTags() {
  const here = drawnHere();
  const all = Object.values(ctx.p.blocks).filter((b) => b.attrs.TAG1);
  const tags = (l) => l.map((b) => b.attrs.TAG1).sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
  return [...new Set([...tags(all.filter((b) => here.has(b.id))), ...tags(all.filter((b) => !here.has(b.id)))])];
}
// точное обозначение, без него — начало («X1» — первая клемма X1); большие и малые буквы, «-» впереди не важны
function findTag(q) {
  const bare = (s) => s.toUpperCase().replace(/^[-=+]+/, "");
  const want = bare(q), list = viewTags().map((t) => [t, bare(t)]);
  const tag = (list.find(([, t]) => t === want) || list.find(([, t]) => t.startsWith(want)) || [])[0];
  const b = tag && Object.values(ctx.p.blocks).find((x) => x.attrs.TAG1 === tag);
  if (!b) return false;
  showPlace(drawnHere().has(b.id) ? { id: b.id, view: ctx.view } : { id: b.id }); // нет на этом виде — там, где есть
  return true;
}

// ---------- прошлое окно: открытый проект, выбранное, левая панель, барабан аппаратуры ----------
function saveSession() {
  if (solo) return;
  if (!ctx.p) return localStorage.removeItem("volt.session");
  localStorage.setItem("volt.session", JSON.stringify({ id: ctx.p.id, sel: ctx.sel, side: sideWanted, parts: partsOpen, view: ctx.view, tabs }));
}
function restoreSession() {
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem("volt.session"));
  } catch {}
  if (solo) s = { ...s, id: SOLO.get("p"), view: solo, sel: null, tabs: [solo] };
  const p = s && store.list().some((x) => x.id === s.id) && store.load(s.id);
  if (!p) {
    sideWanted = true; // проекта нет — сразу список проектов
    return open(null);
  }
  ctx.p = p;
  const sel = s.sel || {};
  ctx.view = VIEWS.includes(s.view) ? s.view : "calc";
  tabs = (s.tabs || []).filter((k) => VIEWS.includes(k));
  mode = ctx.view;
  const ok = (sel.type === "block" && p.blocks[sel.id]) || (sel.type === "item" && p.sheets?.[ctx.view]?.items[sel.id]) || sel.type === "spot" || (sel.type === "layer" && p.layers.some((l) => l.id === sel.id)) || sel.type === "cell" || (sel.type === "gap" && p.layers.some((l) => l.id === sel.layer));
  ctx.sel = ok ? sel : { type: "project" };
  sideWanted = !!s.side;
  partsOpen = !!s.parts;
  renderRail(true);
  renderAll();
  // окно открыли по ссылке из маркировки
  const g = JSON.parse(localStorage.getItem("volt.goto") || "null");
  if (solo && g?.p === p.id && Date.now() - g.t < 15000) {
    localStorage.removeItem("volt.goto");
    showPlace(g.a);
  }
}

// ---------- открыть проект ----------
function open(p) {
  // прежний проект — сохранить сразу, не дожидаясь паузы
  if (saveTimer && ctx.p) {
    clearTimeout(saveTimer);
    store.save(ctx.p);
  }
  saveTimer = 0;
  ctx.p = p;
  tabs = [];
  away.clear();
  link.postMessage({ do: "who" });
  ctx.sel = { type: "project" };
  if (!p) partsOpen = false;
  renderRail(true);
  renderAll();
}

// ---------- кнопки справа вверху ----------
function modeOn(k) {
  if (k === "calc") return !!ctx.p && ctx.view === "calc";
  if (own[k]?.on) return true;
  if (VIEWS.includes(k)) return !!ctx.p && ctx.view === k;
  if (k === "chart") return ctx.chart;
  if (k === "settings") return panel === "settings";
  return false;
}
// открытые окна: закладки этого окна, виды в своих окнах, график, настройки — у каждого в барабане крестик
const isOpen = (k) => !!own[k]?.on || (VIEWS.includes(k) ? !!ctx.p && (tabs.includes(k) || [...away.values()].some((l) => l.includes(k))) : modeOn(k));
const modeReady = (m) => m.ready && (!phone.matches || m.phone);

// кнопка: значки одного цвета, цветной — только лампа (tone — цвет линзы); подпись слева (видна в барабане); включённая — с крестиком в углу.
// Нажатие никогда не пропадает: у кнопки с крестиком оно убирает крестик (off), где бы ни нажали;
// x: false — без крестика (вид), но повторное нажатие так же выключает
function btn(svg, title, on, onClick, opts = {}) {
  const b = document.createElement("button");
  b.className = "btn" + (on ? " on" : "") + (opts.pale ? " pale" : "") + (opts.cls ? " " + opts.cls : "");
  b.innerHTML = svg;
  if (opts.tone) b.style.setProperty("--tone", opts.tone);
  if (opts.label) {
    const l = document.createElement("span");
    l.className = "drum-label";
    l.textContent = title;
    b.append(l);
  }
  const crossed = (on || opts.open) && opts.off;
  b.onclick = crossed ? () => opts.off() : onClick;
  if (crossed && opts.x !== false) {
    const x = document.createElement("span");
    x.className = "x";
    b.append(x);
  }
  return b;
}

const modesDrum = createDrum({ onLayout: () => drawThreads() });
const viewDrum = createDrum({ onLayout: () => drawThreads() });
const partsDrum = createDrum({ onLayout: () => drawThreads(), onDragOut: (i, e) => {
  if (typeof parts()[i] !== "string") return false;
  dragOut();
  sheet().startDrag({ kind: "new", fam: parts()[i] }, e);
} });
// у каждого листа своя библиотека: калькулятор — силовые группы, потом аппараты и аксессуары не из групп;
// схема управления — аппараты управления
const CALC_GROUPS = GROUPS.filter((g) => g.key !== "ctlDev");
const PARTS = [...CALC_GROUPS, ...[...PALETTE, ...ACCESSORIES].filter((f) => !CONTROL.includes(f) && !GROUPS.some((g) => g.items.includes(f)))];
const parts = () => (onSheet() && ctx.view === "control" ? CONTROL : PARTS);
partsDrum.el.addEventListener("wheel", () => closeSub());

// ---------- барабаны групп и исполнений: каждый следующий левее на шаг значка, нити — от нажатой кнопки ----------
const SUB_STEP = 50;
const levels = []; // { drum, owner, items } — 0: группа, 1: аппарат группы, 2…: глубже
function level(i) {
  if (levels[i]) return levels[i];
  const L = { owner: null, items: [] };
  L.drum = createDrum({ onLayout: () => drawThreads(), onDragOut: (k, e) => {
    const it = L.items[k];
    if (it.items) return false; // группу не вытянуть — нажатие остаётся нажатием
    dragOut();
    sheet().startDrag({ kind: "new", fam: it.fam ?? it, attrs: it.attrs, point: L.point }, e);
  } });
  L.drum.el.classList.add("sub");
  L.drum.el.hidden = true;
  L.drum.el.addEventListener("wheel", () => closeSub(i + 1));
  document.body.append(L.drum.el);
  watch(L.drum.el);
  return (levels[i] = L);
}
// кнопка перечня: группа или аппарат с исполнениями раскрывает барабан уровня next, остальное — ставит аппарат;
// point — внутри группы «Точка»: короткие имена, ставится только на точку
function partBtn(it, next, point = false) {
  if (typeof it === "string" && VARIANTS[it]) it = { fam: it, items: VARIANTS[it].map((v) => ({ ...v, fam: it })), point };
  const f = typeof it === "string" ? it : it.icon || it.fam;
  const name = (c) => (point && t("pt" + c) !== "pt" + c ? t("pt" + c) : famName(c, getLang()));
  const label = typeof it === "string" ? name(it) : it.fam && !it.attrs ? name(it.fam) : t(it.key);
  const tone = LENS[it.attrs?.LCOLOR];
  if (it.items) {
    const b = btn(icon(f), label, false, () => openSub(it, b, next), { tone, label: true, cls: "fam group" + (tone ? " lens" : "") });
    return b;
  }
  return btn(icon(f), label, false, () => {
    sheet().place(f, it.attrs, point);
    pick();
  }, { tone, label: true, cls: "fam" + (tone ? " lens" : "") });
}

// ---------- движение: с оттяжкой и инерцией, появление и угасание нелинейные ----------
const EASE_OUT = "cubic-bezier(.16, 1, .3, 1)"; // быстро трогается, плавно замедляется к остановке
const EASE_IN = "cubic-bezier(.6, 0, .8, .3)"; // медленно трогается, быстро уходит
const showDrum = (el) => {
  el.animate([{ opacity: 0, transform: "translateX(34px) scale(.94)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: EASE_OUT });
  followThreads(560);
};
const hideDrum = (el, done) => {
  const a = el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(34px) scale(.94)" }], { duration: 340, easing: EASE_IN, fill: "forwards" });
  followThreads(360);
  setTimeout(() => {
    done();
    a.cancel();
  }, 340);
};
// нити перерисовываются каждый кадр, пока что-то едет
let threadsUntil = 0;
function followThreads(ms) {
  const busy = threadsUntil > performance.now();
  threadsUntil = Math.max(threadsUntil, performance.now() + ms);
  if (busy) return;
  const loop = () => {
    drawThreads();
    if (performance.now() < threadsUntil) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// ---------- сворачивание: 5 с покоя; после выбора — через 1 с (успеть отменить или выбрать другое);
// барабаны по очереди, материнский — ещё через 1 с, чтобы успеть его подхватить ----------
const FOLD_MS = 5000, PICK_MS = 1000, CATCH_MS = 1000, CANCEL_STEP = 220;
let foldTimer = 0, steps = [], picking = false, thawed = false; // thawed — выбор сделан: поле живое, пока барабаны уходят
const anyOpen = () => modesOpen || partsOpen || viewOpen;
function stopFold() {
  clearTimeout(foldTimer);
  steps.forEach(clearTimeout);
  steps = [];
}
function idle(ms = FOLD_MS) {
  stopFold();
  if (anyOpen()) foldTimer = setTimeout(foldAll, ms);
}
// выбрана функция барабана
function pick() {
  picking = true;
  thawed = true;
  veil.classList.remove("on");
  idle(PICK_MS);
}
// кнопку вытянули на поле — поле снова живое, барабаны уходят как после выбора
function dragOut() {
  pick();
}
function foldAll(gap = CATCH_MS) {
  stopFold();
  picking = false;
  const queue = [];
  for (let k = levels.length - 1; k >= 0; k--) if (levels[k].owner) queue.push(() => hideDrum(levels[k].drum.el, () => closeSub(k)));
  if (partsOpen) queue.push(() => {
    partsOpen = false;
    renderRail();
  });
  if (modesOpen) queue.push(() => {
    modesOpen = false;
    renderRail();
  });
  if (viewOpen) queue.push(() => {
    viewOpen = false;
    renderRail();
  });
  steps = queue.map((fold, i) => setTimeout(fold, i * gap));
}
watch($("rail"));
function watch(el) {
  el.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    if (steps.length) return idle(); // подхватили материнский барабан
    if (!picking) idle();
  });
  el.addEventListener("pointerdown", () => {
    picking = false;
    idle();
  });
  el.addEventListener("wheel", () => {
    picking = false;
    idle();
  }, { passive: true });
}

// пока крутят барабаны, окно проекта не активно; нажатие по нему — отмена
const veil = document.createElement("div");
veil.className = "veil";
document.body.append(veil);
veil.addEventListener("pointerdown", () => foldAll(CANCEL_STEP));
$("tabs").addEventListener("pointerdown", () => anyOpen() && foldAll(CANCEL_STEP)); // закладки работают и при открытом барабане

const parentOf = (i) => (i ? levels[i - 1].drum : partsDrum);
function openSub(g, owner, i) {
  if (levels[i]?.owner === owner) {
    if (performance.now() - levels[i].at < 500) return; // второй щелчок двойного клика
    return closeSub(i);
  }
  closeSub(i);
  const L = level(i), parent = parentOf(i);
  L.items = g.items;
  L.point = !!g.point;
  L.owner = owner;
  L.at = performance.now();
  owner.classList.add("on");
  L.drum.set(g.items.map((it) => partBtn(it, i + 1, !!g.point)));
  L.drum.el.hidden = false;
  parent.el.classList.add("dim");
  // по центру барабана: нажатая кнопка докручивается туда
  const r = parent.el.getBoundingClientRect();
  const h = Math.min(L.drum.need(), innerHeight - 20);
  L.drum.el.style.height = h + "px";
  L.drum.el.style.left = r.left - SUB_STEP + "px";
  L.drum.el.style.top = Math.max(10, Math.min(innerHeight - h - 10, r.top + r.height / 2 - h / 2)) + "px";
  L.drum.layout();
  L.drum.intro();
  showDrum(L.drum.el);
  idle();
}
// закрыть барабаны с уровня i и глубже
function closeSub(i = 0) {
  for (let k = levels.length - 1; k >= i; k--) {
    const L = levels[k];
    if (!L.owner) continue;
    L.owner.classList.remove("on");
    L.owner = null;
    L.drum.el.hidden = true;
    parentOf(k).el.classList.remove("dim");
  }
  drawThreads();
}

// ---------- нити: S-образные, из активной кнопки (она в центре своего барабана) к каждой кнопке барабана ----------
const threads = document.createElementNS("http://www.w3.org/2000/svg", "svg");
threads.classList.add("threads");
document.body.append(threads);
function drawThreads() {
  let out = "";
  const branch = (drum, from) => {
    const o = from.getBoundingClientRect(), ax = o.left + 10, ay = o.top + o.height / 2;
    const fade = +getComputedStyle(drum.el).opacity;
    for (const c of drum.el.children) {
      if (c.hidden) continue;
      const b = c.firstElementChild, r = b.getBoundingClientRect();
      const ex = r.right - 10, ey = r.top + r.height / 2, mx = (ax + ex) / 2;
      out += `<path d="M${ax} ${ay}C${mx} ${ay} ${mx} ${ey} ${ex} ${ey}" opacity="${((+c.style.opacity || 1) * 0.5 * fade).toFixed(2)}"/>`;
    }
  };
  if (!viewDrum.el.hidden) branch(viewDrum, viewBtn);
  if (!modesDrum.el.hidden) branch(modesDrum, modeBtn);
  if (!partsDrum.el.hidden) branch(partsDrum, partsBtn);
  for (const L of levels) if (L.owner && !L.drum.el.hidden) branch(L.drum, L.owner);
  threads.innerHTML = out;
}
modesDrum.el.hidden = partsDrum.el.hidden = viewDrum.el.hidden = true; // первый показ — с подписями
const viewBtn = document.createElement("span");
const modeBtn = document.createElement("span");
const partsBtn = document.createElement("span");
viewBtn.className = modeBtn.className = partsBtn.className = "main";
// подпись слева — как у барабана: при наведении сразу, через 1 с покоя гаснет
for (const m of [viewBtn, modeBtn, partsBtn]) {
  let timer = 0;
  const talk = (e) => {
    if (e.pointerType !== "mouse") return;
    m.classList.add("talk");
    clearTimeout(timer);
    timer = setTimeout(() => m.classList.remove("talk"), LABELS_MS);
  };
  m.addEventListener("pointerenter", talk);
  m.addEventListener("pointermove", talk);
}
// кнопка барабана справа от него, по центру: открыт — кнопка встаёт в середину барабана
const pair = (drum, main) => {
  const g = document.createElement("div");
  g.className = "pair";
  g.append(drum.el, main);
  return g;
};
$("rail").append(pair(viewDrum, viewBtn), pair(modesDrum, modeBtn), pair(partsDrum, partsBtn));

// высота барабана: все кнопки без повторов, если хватает места; иначе — сколько влезет, по кругу
function sizeDrums() {
  const B = 40, G = 10;
  const room = innerHeight - $("tabs").offsetHeight - (G + B + G) - (B + G) - G;
  for (const d of [viewDrum, modesDrum, partsDrum]) {
    d.el.style.height = Math.min(d.need(), room) + "px";
    d.layout();
  }
  drawThreads();
}
addEventListener("resize", sizeDrums);

// кнопки барабанов доезжают до нового места с оттяжкой
function slide(change) {
  const before = [viewBtn, modeBtn, partsBtn].map((m) => m.getBoundingClientRect().top);
  change();
  [viewBtn, modeBtn, partsBtn].forEach((m, i) => {
    const dy = before[i] - m.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) m.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 620, easing: EASE_OUT });
  });
  followThreads(660);
}

// барабан показать или убрать; открыли другой — этот гаснет, потом кнопки съезжаются
const fading = new Set();
function showOrFold(drum, open, was) {
  if (open) {
    drum.el.hidden = false;
    if (!was) showDrum(drum.el);
    return;
  }
  if (!was || fading.has(drum)) return;
  fading.add(drum);
  hideDrum(drum.el, () => {
    fading.delete(drum);
    if (!(drum === modesDrum ? modesOpen : drum === viewDrum ? viewOpen : partsOpen)) slide(() => (drum.el.hidden = true));
  });
}

function renderRail(intro = false) {
  slide(() => fillRail(intro));
}
// кнопка барабана: открытый — закрыть; другой открыт — сначала он гаснет и кнопки съезжаются, потом открывается этот
const SWAP_MS = 340 + 480;
let swapTimer = 0;
function toggleDrum(k) {
  clearTimeout(swapTimer);
  thawed = false;
  const open = { view: viewOpen, modes: modesOpen, parts: partsOpen };
  const other = Object.keys(open).some((o) => o !== k && open[o]);
  const set = (v) => (k === "view" ? (viewOpen = v) : k === "modes" ? (modesOpen = v) : (partsOpen = v));
  if (open[k]) {
    set(false);
    return renderRail();
  }
  if (!other) {
    set(true);
    return renderRail(true);
  }
  viewOpen = modesOpen = partsOpen = false;
  renderRail();
  swapTimer = setTimeout(() => {
    set(true);
    renderRail(true);
  }, SWAP_MS);
}
function fillRail(intro) {
  closeSub();
  // вид: стрелка, рука и показать — до границ, рамкой, предыдущий…; значок — идущая команда, без неё — стрелка
  const tool = view.tool() || "select";
  viewBtn.replaceChildren(btn(UI[tool], t(tool), viewOpen, () => {
    if (!ctx.p || onMarks()) return;
    toggleDrum("view");
  }, { pale: !ctx.p || onMarks(), label: true }));
  const wasView = !viewDrum.el.hidden && !fading.has(viewDrum);
  viewDrum.set(VIEW_CMDS.map((k) => {
    const ready = !!ctx.p && (k !== "zPrev" || view.hasPrev()) && (k !== "zObject" || view.hasSelected());
    return btn(UI[k], t(k), tool === k, () => {
      if (!ready) return;
      if (needsField(k)) dragOut(); // поле нужно сразу — барабаны уходят, поле живое
      else pick();
      view.run(k);
      renderRail();
    }, { pale: !ready, off: k === "select" ? null : () => (view.stop(), pick()), x: false, label: true });
  }), wasView);
  // значок один и тот же: открытых окон много, и кнопка — ко всем сразу
  modeBtn.replaceChildren(btn(UI.windows, t("windows"), modesOpen, () => toggleDrum("modes"), { label: true }));
  const wasModes = !modesDrum.el.hidden && !fading.has(modesDrum), wasParts = !partsDrum.el.hidden && !fading.has(partsDrum);
  modesDrum.set(MODES.map((m) => {
    const ready = modeReady(m);
    return btn(UI[m.key], t(m.key), ready && modeOn(m.key), () => {
      pickMode(m, ready);
      if (ready) pick();
    }, { pale: !ready, open: ready && isOpen(m.key), off: () => modeOff(m.key), label: true });
  }), wasModes);
  partsBtn.replaceChildren(btn(UI.parts, t("parts"), partsOpen, () => {
    if (!ctx.p || onMarks()) return;
    toggleDrum("parts");
  }, { pale: !ctx.p || onMarks(), label: true }));
  saveSession();
  partsDrum.set(parts().map((f) => partBtn(f, 0)), wasParts);
  showOrFold(viewDrum, viewOpen, wasView);
  showOrFold(modesDrum, modesOpen, wasModes);
  showOrFold(partsDrum, partsOpen, wasParts);
  sizeDrums();
  if (!anyOpen()) thawed = false;
  veil.classList.toggle("on", anyOpen() && !thawed);
  if (intro && viewOpen && !wasView) viewDrum.intro();
  if (intro && modesOpen && !wasModes) modesDrum.intro();
  if (intro && partsOpen && !wasParts) partsDrum.intro();
  if (intro && anyOpen()) idle();
}

// цвет значка — только у лампы и кнопки с подсветкой: цвет линзы
const LENS = { WHITE: "#9aa0a6", RED: "#e53935", GREEN: "#43a047", YELLOW: "#f9a825", BLUE: "#1e88e5", ORANGE: "#fb8c00" };

function pickMode(m, ready) {
  if (!ready) return toast(m.ready ? t("phoneOnly") : t("soon"));
  mode = m.key;
  if (own[m.key]) return own[m.key].open();
  const field = VIEWS.includes(m.key);
  if (field && ctx.p && ctx.view !== m.key) {
    ctx.view = m.key;
    ctx.sel = { type: "project" };
    renderAll();
  }
  if (field && !ctx.p) {
    ctx.view = m.key;
    renderRail();
    return findProject();
  }
  if (m.key === "chart") {
    ctx.chart = !ctx.chart;
    localStorage.setItem("volt.chart", ctx.chart ? "1" : "0");
    renderAll(false);
  }
  if (m.key === "settings") return togglePanel("settings");
  renderRail();
}

function modeOff(k) {
  if (own[k]?.on) return own[k].close();
  if (VIEWS.includes(k)) {
    // вид открыт только в своём окне — закрыть его там
    if (!tabs.includes(k)) return link.postMessage({ do: "shut", p: ctx.p.id, k });
    if (!solo && k !== "calc" && tabs.length === 1) tabs.unshift("calc");
    return closeTab(k);
  }
  if (k === "chart") {
    ctx.chart = false;
    localStorage.setItem("volt.chart", "0");
    renderChartPane();
  }
  if (k === "settings") panel = null;
  renderRail();
  renderPanel();
}

function togglePanel(k) {
  panel = panel === k ? null : k;
  renderRail();
  renderPanel();
}

// список проектов устройства в диспетчере — всегда на виду, по номеру (строки не прыгают при правке); поиск его сужает;
// ищется любая часть проекта — номер, имя, обозначения, описания, артикулы, имена линий
const findText = new Map(); // id → [строки проекта], на время поиска
function projectHit(x, q) {
  if (`${x.number} ${x.name}`.toLowerCase().includes(q)) return "";
  if (!findText.has(x.id)) {
    const p = x.id === ctx.p?.id ? ctx.p : store.load(x.id);
    const rows = [];
    for (const b of Object.values(p?.blocks || {})) {
      const vals = Object.entries(b.attrs || {}).filter(([k, v]) => k !== "TAG1" && v !== "" && v != null).map(([, v]) => String(v));
      rows.push(...vals.map((v) => [b.attrs.TAG1 || famName(b.fam, getLang()), v]), [b.attrs.TAG1 || "", famName(b.fam, getLang())]);
    }
    for (const l of p?.layers || []) if (l.name) rows.push(["", l.name]);
    findText.set(x.id, rows);
  }
  const r = findText.get(x.id).find(([tag, v]) => `${tag} ${v}`.toLowerCase().includes(q));
  return r ? r.filter(Boolean).join(" · ") : null;
}
// строка с выделенным совпадением
function marked(el, text, q) {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return (el.textContent = text);
  const m = document.createElement("mark");
  m.textContent = text.slice(i, i + q.length);
  el.replaceChildren(text.slice(0, i), m, text.slice(i + q.length));
}
let pmQuery = "", pmTop = 0; // строка поиска и прокрутка списка — переживают перерисовку панели
function projectList(list) {
  const q = pmQuery.trim().toLowerCase();
  list.innerHTML = "";
  const order = (a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }) || a.name.localeCompare(b.name);
  for (const x of store.list().sort(order)) {
    const hit = q ? projectHit(x, q) : "";
    if (hit == null) continue;
    const on = ctx.p?.id === x.id, b = document.createElement("button");
    b.className = "search-item proj" + (on ? " on" : "");
    b.innerHTML = `${UI.file}<span class="proj-name"></span><small></small>`;
    b.title = `${x.number} ${x.name}`;
    marked(b.children[1], b.title, q);
    marked(b.children[2], hit || new Date(x.updated).toLocaleDateString(getLang()), hit ? q : "");
    b.onclick = () => {
      pmQuery = "";
      findText.clear();
      if (on) return renderPM();
      open(store.load(x.id));
    };
    // корзина — удалить проект с устройства; открытый — и закрыть (несохранённое не дописывается)
    const del = document.createElement("span");
    del.className = "item-del";
    del.innerHTML = UI.trash;
    del.onclick = (e) => {
      e.stopPropagation();
      if (!confirm(`${t("confirmDelete")}\n${x.number} ${x.name}`)) return;
      if (on) {
        clearTimeout(saveTimer);
        store.remove(x.id);
        localStorage.removeItem("volt.session");
        return location.reload();
      }
      store.remove(x.id);
      findText.delete(x.id);
      projectList(list);
    };
    b.append(del);
    list.append(b);
  }
  if (!list.children.length) list.innerHTML = `<div class="muted pm-none">${t(q ? "pmNone" : "pmEmpty")}</div>`;
}

function numbered(name) {
  const nums = store.list().map((x) => parseInt(x.number, 10)).filter((n) => !isNaN(n));
  return newProject(String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, "0"), name || t("newProject"));
}
function create(name) {
  const p = numbered(name);
  store.save(p);
  open(p);
}
function pickFile(accept, doc = document) {
  return new Promise((ok) => {
    const inp = Object.assign(doc.createElement("input"), { type: "file", accept });
    inp.onchange = () => ok(inp.files[0] || null);
    inp.click();
  });
}
// чертёж AutoCAD (DXF) — новым проектом: все листы — на поле «Схема управления», аппараты — блоками, Layout — их видом
async function importDxf(file) {
  const f = file || (await pickFile(".dxf"));
  if (!f) return;
  const p = numbered(f.name.replace(/\.dxf$/i, ""));
  let r = null;
  try {
    r = DXF.importInto(p, await f.arrayBuffer());
  } catch (e) {
    console.error(e);
  }
  if (!r) return toast(t("dxfFail"));
  await DXF.keepTiles(p.id, r.sheet.tiles);
  (p.sheets ||= {}).control = { items: {}, links: [], dxf: { key: p.id, w: r.sheet.w, h: r.sheet.h, hits: r.sheet.hits } };
  store.save(p);
  lib.absorb(p, store.looksOf(p.id));
  // таблицы спецификации чертежа — в базу аппаратов
  const toBase = lib.addMany(r.tables.flatMap((d) => lib.fromTable(d)));
  open(p);
  showView("control");
  toast(`${t("dxfDone")}: ${t("dxfSheets")} ${r.sheets}, ${t("dxfBlocks")} ${r.blocks}, ${t("dxfLooks")} ${r.looks}, ${t("dxfChain")} ${r.chain}, ${t("dxfBase")} ${toBase}`);
}
async function openFile() {
  const p = await store.importFile(DXF.keepTiles);
  if (p) open(p);
  else if (p !== false) toast(t("importFail"));
}

// сохранить в файл; с исходным чертежом — если стоит галочка в настройках, и тогда каждый раз предупредить о размере
const withSource = () => localStorage.getItem("volt-source") !== "0";
async function saveFile() {
  const p = ctx.p;
  const keys = Object.values(p.sheets || {}).map((s) => s.dxf?.key).filter(Boolean);
  if (!keys.length || !withSource()) return store.exportFile(p);
  const source = {};
  for (const k of keys) source[k] = await DXF.tiles(k);
  const n = JSON.stringify(source).length / 1024;
  const size = n < 1024 ? `${Math.ceil(n)} ${t("kb")}` : `${(n / 1024).toFixed(1)} ${t("mb")}`;
  if (!confirm(`${t("sourceWarn")} ${size}`)) return;
  store.exportFile(p, source);
}

// ---------- диспетчер проектов: открыть файл, создать, сохранить в файл, добавить (совместить) файл справа; проекты устройства ----------
function renderPM() {
  const pm = $("pm"), typing = document.activeElement?.classList.contains("pm-find");
  pm.innerHTML = "";
  const bar = document.createElement("div");
  bar.className = "pm-bar";
  const b = (ic, k, on, fn) => {
    const x = document.createElement("button");
    x.className = "ibtn" + (on ? "" : " pale");
    x.innerHTML = UI[ic];
    x.title = t(k);
    x.onclick = () => on && fn();
    bar.append(x);
  };
  b("open", "pmOpen", true, openFile);
  b("plus", "pmNew", true, () => create());
  b("save", "pmSave", !!ctx.p, saveFile);
  b("merge", "pmMerge", !!ctx.p, async () => {
    const o = await store.readFile();
    if (!o) return toast(t("importFail"));
    mergeProject(ctx.p, o);
    ctx.change();
    toast(t("merged"));
  });
  b("dxf", "importDxf", true, () => importDxf());
  b("catalog", "catalog", true, () => own.catalog.open());
  b("books", "books", true, () => own.books.open());
  const find = Object.assign(document.createElement("input"), { type: "search", className: "inp pm-find", placeholder: t("search"), value: pmQuery, autocomplete: "off" });
  const list = document.createElement("div");
  list.className = "pm-list";
  find.oninput = () => {
    pmQuery = find.value;
    if (!pmQuery) findText.clear();
    projectList(list);
  };
  find.onkeydown = (e) => {
    if (e.key === "Escape") {
      find.value = "";
      find.oninput();
    }
    // Enter — открыть первый найденный проект; новый так не создаётся
    if (e.key === "Enter" && pmQuery.trim()) list.querySelector(".proj")?.click();
  };
  if (ctx.p) findText.delete(ctx.p.id); // открытый проект мог измениться
  projectList(list);
  list.onscroll = () => (pmTop = list.scrollTop);
  limit(list, "pm");
  pm.append(bar, find, list, grip("pm"));
  list.scrollTop = pmTop;
  if (typing) find.focus();
}
// открыть диспетчер проектов и встать в поиск
function findProject() {
  if (!sideWanted) showSide(true);
  if (SHUT.pm) $("pm-fold").click();
  $("pm").querySelector(".pm-find").focus();
}

// ---------- окно справа ----------
function renderPanel() {
  $("panel").hidden = !panel;
  if (!panel) return;
  $("panel-close").innerHTML = UI.close;
  $("panel-close").onclick = () => togglePanel(panel);
  $("panel-title").innerHTML = `${UI[panel]}<span>${t(panel)}</span>`;
  const body = $("panel-body");
  body.innerHTML = "";
  if (panel === "settings") settings(body);
}

// ---------- окна базы аппаратов и библиотеки: закладкой, на поле или отдельным окном ----------
const canDock = () => !!ctx.p && !solo && !phone.matches;
// k — вид; name — под каким именем помнить место; draw(body) — нарисовать содержимое
function ownWindow(k, name, draw) {
  const el = ownEl[k], TAB = `volt-${k === "catalog" ? "base" : k}-tab`; // в прошлый раз была закладкой — откроется закладкой
  const box = document.createElement("section");
  box.className = `panel wide own-${k}`;
  box.hidden = true;
  box.innerHTML = `<div class="tabs base-head"><div class="tab on">${UI[k]}<span></span><button class="tab-x">${UI.close}</button></div></div><div class="panel-body"></div>`;
  document.body.append(box);
  // открытое или нажатое окно — поверх другого
  const front = () => Object.values(own).forEach((o) => o.box.classList.toggle("front", o.box === box));
  box.addEventListener("pointerdown", front, true);
  const w = {
    box,
    on: false, // открыта окном — на поле или отдельным; закладкой — она в tabs
    // открыть там, где была; уже открыта — показать
    open() {
      if (tabs.includes(k)) return showView(k);
      front();
      if (w.float.win) return w.float.win.focus();
      if (!w.on && canDock() && localStorage.getItem(TAB) === "1") return w.dock();
      w.on = true;
      renderRail();
      w.render();
    },
    close() {
      w.on = false;
      renderRail();
      w.render();
    },
    // закладкой: x — место на полосе, без него — последней
    dock(x) {
      if (!canDock()) return w.open();
      localStorage.setItem(TAB, "1");
      w.on = false;
      w.float.show(false);
      el.append(box);
      if (!tabs.includes(k)) tabs.push(k);
      if (ctx.view === k) renderAll();
      else showView(k);
      if (x != null) dropAt(k, x);
    },
    // с полосы закладок — окном на поле
    undock() {
      localStorage.setItem(TAB, "0");
      w.on = true;
      w.float.show(true, true);
      if (tabs.length === 1) tabs.unshift("calc");
      closeTab(k);
    },
    render() {
      const tab = !!ctx.p && tabs.includes(k);
      if (tab) {
        if (box.parentNode !== el) el.append(box);
      } else w.float.show(w.on && !phone.matches);
      box.hidden = !tab && !w.on;
      if (!(tab ? onOwn() && ctx.view === k : w.on)) return;
      if (!tab && phone.matches && box.parentNode === el) document.body.append(box);
      box.querySelector(".tab > span").textContent = t(k);
      draw(box.lastChild);
    },
  };
  w.float = createFloat(box, box.firstChild, {
    key: name,
    strip: $("tabs"),
    canDock,
    docked: (x) => w.dock(x),
    title: () => `${t(k)} · Volt`,
    opened: allowScreens,
    blocked: () => toast(t("popupBlocked")),
    closed: () => w.close(),
  });
  box.querySelector(".tab-x").onclick = () => w.close();
  return w;
}
own.catalog = ownWindow("catalog", "volt-panel", (body) => {
  const top = body.querySelector(".cat-wrap")?.scrollTop || 0;
  body.innerHTML = "";
  catalogPanel(body, top);
});
const books = createBooks({ toast, win: () => own.books.float.win || window, openWin: () => own.books.open() });
own.books = ownWindow("books", "volt-books", (body) => books.render(body));

// база аппаратов — таблицей: класс (по умолчанию — класс выбранного аппарата, можно любой или все), поиск по всем полям;
// нажать строку — выбрать, нажать ячейку выбранной — править, двойной щелчок — вписать в выбранный аппарат
let catRow = null; // выбранная запись
const RATE = ["VOLT_IN", "RATING"];
const famLabel = (f) => (FAMILIES[f] ? famName(f, getLang()) : f || "—");
const catLabel = (c) => lib.catName(c, getLang());
const sizeOf = (r) => ["VOLT_W", "VOLT_H", "VOLT_D"].map((k) => r[k]).filter(Boolean).join("×");
const params = (r) =>
  Object.entries(r)
    .filter(([k, v]) => k.startsWith("VOLT_") && !lib.SIZE.includes(k) && k !== "VOLT_IN" && v !== "")
    .map(([k, v]) => {
      const a = ATTRS.find((x) => x.key === k.slice(5));
      return `${a?.ace || k.slice(5)}=${v}${a?.unit || ""}`;
    })
    .join("; ");
// столбцы: подпись, значение, правка (нет — не правится)
const CAT_COLS = [
  ["colLook", null],
  ["colTable", (r) => lib.catOf(r), (r, v) => lib.edit(r, "table", v)],
  ["colCat", (r) => r.CATALOG || "", (r, v) => lib.edit(r, "CATALOG", v)],
  ["colMfg", (r) => r.MANUFACTURER || "", (r, v) => lib.edit(r, "MANUFACTURER", v)],
  ["colDesc", (r) => r.DESCRIPTION || "", (r, v) => lib.edit(r, "DESCRIPTION", v)],
  ["colRate", (r) => r.VOLT_IN || r.RATING || "", (r, v) => lib.edit(r, r.VOLT_IN || !r.RATING ? "VOLT_IN" : "RATING", v)],
  ["colType", (r) => r.TYPE || "", (r, v) => lib.edit(r, "TYPE", v)],
  ["colFam", (r) => famLabel(r.fam), (r, v) => lib.edit(r, "fam", v)],
  ["colParams", params, (r, v) => {
    for (const k of Object.keys(r)) if (k.startsWith("VOLT_") && !lib.SIZE.includes(k) && k !== "VOLT_IN") delete r[k];
    for (const part of v.split(/[;\n]/)) {
      const [k, ...rest] = part.split("=");
      const name = k.trim().toUpperCase();
      if (!name || !rest.length) continue;
      const a = ATTRS.find((x) => x.key === name || x.ace === name);
      const val = rest.join("=").trim().replace(a?.unit || "\u0000", "").trim();
      r["VOLT_" + (a?.key || name)] = val;
    }
    lib.touch(r);
  }],
  ["colSize", sizeOf, (r, v) => {
    const [w = "", hh = "", d = ""] = v.split(/[×xх*\s]+/i);
    r.VOLT_W = w;
    r.VOLT_H = hh;
    lib.edit(r, "VOLT_D", d);
  }],
];
function catalogPanel(body, top) {
  const b = ctx.sel.type === "block" && ctx.p?.blocks[ctx.sel.id];
  if (catFam == null) catFam = b ? lib.tableOf(b.fam) : "";
  const bar = document.createElement("div");
  bar.className = "cat-bar";
  const fam = document.createElement("select");
  fam.className = "inp cat-fam";
  fam.append(new Option(t("allFams"), ""));
  for (const [c] of lib.CATS) fam.append(new Option(catLabel(c), c, false, c === catFam));
  fam.value = catFam;
  fam.onchange = () => {
    catFam = fam.value;
    fill();
  };
  const find = document.createElement("input");
  find.className = "inp wide";
  find.type = "search";
  find.placeholder = t("catalogFind");
  find.value = catalogPanel.q || "";
  const btn = (ic, k, fn, on = true) => {
    const x = document.createElement("button");
    x.className = "ibtn" + (on ? "" : " pale");
    x.innerHTML = UI[ic];
    x.title = t(k);
    x.onclick = () => on && fn();
    bar.append(x);
    return x;
  };
  bar.append(fam, find);
  btn("plus", "libAdd", () => {
    // изделие выбранного аппарата уже есть — показать его, а не заводить второй раз
    const same = b && b.attrs.CAT && lib.known(lib.fromBlock(b));
    if (same) {
      catRow = same;
      catFam = lib.catOf(same);
      find.value = catalogPanel.q = "";
      own.catalog.render();
      return toast(`${t("libHave")}: ${catLabel(catFam)}`);
    }
    catRow = lib.add({ ...(b ? lib.fromBlock(b) : {}), fam: lib.famOfCat(catFam) || b?.fam || "LD", ...(catFam ? { table: catFam } : {}) });
    find.value = catalogPanel.q = "";
    own.catalog.render();
    body.querySelector(".cat-table tr.on td:nth-child(3)")?.click();
  });
  btn("fromProjects", "libFromProjects", () => {
    let n = 0;
    for (const x of store.list()) n += lib.absorb(x.id === ctx.p?.id ? ctx.p : store.load(x.id), store.looksOf(x.id));
    toast(n ? `${t("libAdded")}: ${n}` : t("libNone"));
  });
  btn("sheetIn", "libFromSpec", async () => {
    const f = await pickFile(".xlsx,.xlsm,.csv,.txt,.xls", body.ownerDocument);
    if (!f) return;
    if (/\.xls$/i.test(f.name)) return toast(t("libXls"));
    const books = await readTable(f).catch(() => null);
    const list = (books || []).flatMap((rows) => lib.fromTable(rows));
    if (!list.length) return toast(t("libNoHeads"));
    const n = lib.addMany(list);
    toast(n ? `${t("libAdded")}: ${n}` : t("libNone"));
  });
  const st = lib.folder();
  const fb = btn("folder", st.state === "on" ? "libFolderOn" : st.state === "ask" ? "libFolderAsk" : "libFolder", async () => {
    if (!window.showDirectoryPicker && st.state === "none") return toast(t("libNoFolder"));
    if (await lib.connect(null, own.catalog.float.win || window)) toast(`${t("libFolderOn")}: ${lib.folder().name}`);
  });
  fb.classList.toggle("on", st.state === "on");
  if (st.name) fb.title += `: ${st.name}`;
  const rowOn = catRow && lib.all().includes(catRow);
  btn("trash", "libDelete", () => {
    lib.remove(catRow);
    catRow = null;
  }, rowOn);
  const apply = (r) => {
    if (!b || !r) return;
    Object.assign(b.attrs, lib.toAttrs(r));
    for (const k of Object.keys(lib.toAttrs(r))) if (!b.on.includes(k) && ATTRS.some((a) => a.key === k)) b.on.push(k);
    ctx.change();
    toast(`${b.attrs.TAG1 || famLabel(b.fam)} ← ${r.CATALOG || r.MANUFACTURER}`);
  };
  btn("apply", "libApply", () => apply(catRow), !!b && rowOn);

  const wrap = document.createElement("div");
  wrap.className = "cat-wrap";
  const table = document.createElement("table");
  table.className = "cat-table";
  table.innerHTML = `<thead><tr>${CAT_COLS.map(([k]) => `<th>${t(k)}</th>`).join("")}</tr></thead><tbody></tbody>`;
  const tb = table.tBodies[0];
  wrap.append(table);
  const MAX = 500;
  function fill() {
    const q = (catalogPanel.q = find.value).trim().toLowerCase();
    const rows = lib
      .all()
      .filter((r) => !catFam || lib.catOf(r) === catFam)
      .filter((r) => !q || `${catLabel(lib.catOf(r))} ${famLabel(r.fam)} ${Object.values(r).join(" ")}`.toLowerCase().includes(q))
      .sort((x, y) => lib.catOf(x).localeCompare(lib.catOf(y)) || (x.MANUFACTURER || "").localeCompare(y.MANUFACTURER || "") || (x.CATALOG || "").localeCompare(y.CATALOG || ""));
    tb.innerHTML = "";
    if (!rows.length) tb.innerHTML = `<tr><td colspan="${CAT_COLS.length}" class="muted">${t("catalogEmpty")}</td></tr>`;
    for (const r of rows.slice(0, MAX)) {
      const tr = document.createElement("tr");
      if (r === catRow) tr.className = "on";
      if (b && r.fam === b.fam && r.MANUFACTURER === b.attrs.MFG && r.CATALOG === b.attrs.CAT) tr.classList.add("mine");
      for (const [k, val, set] of CAT_COLS) {
        const td = document.createElement("td");
        if (!val) {
          td.className = "cat-look";
          td.innerHTML = lib.lookOf(r) || "";
        } else td.textContent = val(r);
        td.onclick = () => {
          if (r !== catRow) {
            catRow = r;
            return own.catalog.render();
          }
          if (!set || td.querySelector("input,select")) return;
          editCell(td, k, r, val, set);
        };
        tr.append(td);
      }
      tr.ondblclick = (e) => !e.target.closest("input,select") && apply(r);
      tb.append(tr);
    }
    if (rows.length > MAX) tb.insertAdjacentHTML("beforeend", `<tr><td colspan="${CAT_COLS.length}" class="muted">… ${rows.length - MAX}</td></tr>`);
  }
  // правка ячейки на месте: Enter или уход — записать, Esc — отменить; класс — списком
  function editCell(td, k, r, val, set) {
    let inp;
    const list = k === "colFam" ? Object.keys(FAMILIES).map((f) => [f, famLabel(f)]) : k === "colTable" ? lib.CATS.map(([c]) => [c, catLabel(c)]) : null;
    if (list) {
      inp = document.createElement("select");
      for (const [v, l] of list) inp.append(new Option(l, v));
      inp.value = k === "colFam" ? r.fam : val(r);
    } else {
      inp = document.createElement("input");
      inp.value = val(r);
    }
    inp.className = "inp";
    td.replaceChildren(inp);
    inp.focus();
    let done = false;
    const save = (ok) => {
      if (done) return;
      done = true;
      const v = list ? inp.value : inp.value.trim();
      if (ok && v !== (k === "colFam" ? r.fam : val(r))) {
        set(r, v);
        const same = (k === "colCat" || k === "colMfg") && lib.known(r);
        if (same) toast(`${t("libHave")}: ${catLabel(lib.catOf(same))}`);
      } else own.catalog.render();
    };
    inp.onkeydown = (e) => {
      if (e.key === "Enter") save(true);
      if (e.key === "Escape") save(false);
    };
    inp.onchange = () => list && save(true);
    inp.onblur = () => save(true);
  }
  find.oninput = fill;
  fill();
  body.append(bar, wrap);
  wrap.scrollTop = top;
  wrap.querySelector("tr.on")?.scrollIntoView({ block: "nearest" });
}

let installPrompt = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  if (panel === "settings") renderPanel();
});

function settings(body) {
  const sec = (k) => body.insertAdjacentHTML("beforeend", `<div class="sec">${t(k)}</div>`);
  const row = document.createElement("div");
  row.className = "row";
  const share = document.createElement("button");
  share.className = "tbtn";
  share.innerHTML = `${UI.share}<span>${t("share")}</span>`;
  share.onclick = async () => {
    const url = location.origin + location.pathname;
    if (navigator.share) navigator.share({ title: "Volt", url }).catch(() => {});
    else {
      await navigator.clipboard.writeText(url);
      toast(t("copied"));
    }
  };
  const inst = document.createElement("button");
  inst.className = "tbtn" + (installPrompt ? "" : " pale");
  inst.innerHTML = `${UI.install}<span>${t("install")}</span>`;
  inst.onclick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    renderPanel();
  };
  row.append(share, inst);
  body.append(row);
  sec("language");
  const langs = document.createElement("div");
  langs.className = "row";
  for (const [code, name] of LANGS) {
    const b = document.createElement("button");
    b.className = "tbtn" + (code === getLang() ? " on" : "") + (READY.has(code) ? "" : " pale");
    b.textContent = name;
    b.onclick = () => {
      if (!READY.has(code)) return toast(t("soon"));
      setLang(code);
      renderRail();
      renderPanel();
      renderAll();
    };
    langs.append(b);
  }
  body.append(langs);
  sec("projectFile");
  const src = document.createElement("label");
  src.className = "check-row";
  src.innerHTML = `<input type="checkbox"${withSource() ? " checked" : ""}><span>${t("withSource")}</span>`;
  src.querySelector("input").onchange = (e) => localStorage.setItem("volt-source", e.target.checked ? "1" : "0");
  body.append(src);
}

// ---------- левая панель: без проекта в ней список проектов ----------
let sideWanted = false; // при старте закрыта, видна только стрелка; без проекта — открыта
function showSide(on) {
  sideWanted = on;
  renderSide(); // пока была свёрнута, выбранное в ней не выделялось
  saveSession();
}
function applySide() {
  const on = sideWanted;
  $("side").hidden = !on;
  $("side-show").hidden = on;
  document.body.classList.toggle("no-side", !on);
}
$("side-hide").innerHTML = UI.left;
$("side-show").innerHTML = UI.right;
$("side-hide").onclick = () => showSide(false);
$("side-show").onclick = () => showSide(true);

// палитры «Диспетчер проектов» и «Свойства» сворачиваются в свою полосу; помнится
const SHUT = JSON.parse(localStorage.getItem("volt-shut") || "{}");
function applyShut() {
  for (const k of ["pm", "props"]) {
    const b = $(`${k}-fold`);
    b.innerHTML = `<svg viewBox="0 0 24 24"><path d="M7 9.5h10L12 15.5z" fill="currentColor"/></svg>`; // как у разделов
    b.classList.toggle("shut", !!SHUT[k]);
    b.title = t(SHUT[k] ? "unfoldAll" : "foldAll");
  }
  $("pm").hidden = !!SHUT.pm;
  $("side").classList.toggle("props-shut", !!SHUT.props);
}
for (const k of ["pm", "props"]) $(`${k}-fold`).onclick = () => {
  SHUT[k] = !SHUT[k];
  localStorage.setItem("volt-shut", JSON.stringify(SHUT));
  applyShut();
  if (k === "props") renderSide();
};
applyShut();

// ширина левой панели — тянуть за правый край; помнится
const SIDE_MIN = 240, SIDE_MAX = 720;
const sideW = (w) => {
  w = Math.round(Math.max(SIDE_MIN, Math.min(SIDE_MAX, innerWidth * 0.6, w)));
  document.documentElement.style.setProperty("--side", w + "px");
  return w;
};
if (localStorage.getItem("volt-side")) sideW(+localStorage.getItem("volt-side"));
$("side-grip").onpointerdown = (e) => {
  e.preventDefault();
  const g = e.currentTarget;
  g.setPointerCapture(e.pointerId);
  g.classList.add("on");
  g.onpointermove = (m) => localStorage.setItem("volt-side", sideW(m.clientX));
  g.onpointerup = g.onpointercancel = () => {
    g.onpointermove = null;
    g.classList.remove("on");
  };
};

function renderSide() {
  applySide();
  $("pm-title").textContent = t("pm");
  $("props-title").textContent = t("props");
  renderPM();
  own.catalog.render();
  own.books.render();
  if (ctx.p) return sheet().side($("side-title"), $("side-body"), $("side-tools"));
  $("side-title").innerHTML = `<span class="muted">${t("nothing")}</span>`;
  $("side-tools").innerHTML = "";
  $("side-body").innerHTML = "";
}

// Delete — удалить выбранное, Esc — снять выбор (не при вводе текста)
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
  if (e.key === "Escape" && view.stop()) return; // сначала — выйти из команды вида
  if (e.key === "Escape" && ctx.p && ctx.sel.type !== "project") ctx.select({ type: "project" });
  const k = e.code === "KeyZ" ? "z" : e.code === "KeyY" ? "y" : "";
  if ((e.ctrlKey || e.metaKey) && k && ctx.p) {
    e.preventDefault();
    if (k === "z" && !e.shiftKey) travel(hist.undo, hist.redo);
    else travel(hist.redo, hist.undo);
    return;
  }
  if (e.key !== "Delete") return;
  sheet().removeSelected();
});

// ---------- график внизу поля: ползунок меняет долю схемы и графика ----------
let chartH = +localStorage.getItem("volt.chartH") || 0.4;
function renderChartPane() {
  const on = ctx.chart && !!ctx.p && !phone.matches;
  $("grip").hidden = !on;
  $("chart").hidden = !on;
  if (!on) return;
  $("chart").style.height = Math.round(chartH * 100) + "%";
  chart.render();
}
$("grip").onpointerdown = (e) => {
  const g = e.currentTarget;
  g.setPointerCapture(e.pointerId);
  const r = $("work").getBoundingClientRect();
  g.onpointermove = (m) => {
    chartH = Math.min(0.85, Math.max(0.12, (r.bottom - m.clientY) / r.height));
    $("chart").style.height = Math.round(chartH * 100) + "%";
  };
  g.onpointerup = () => {
    g.onpointermove = g.onpointerup = null;
    localStorage.setItem("volt.chartH", String(chartH));
  };
};

let toastTimer = 0;
function toast(msg) {
  $("toast").textContent = msg;
  // база в своём окне — сообщение видно и в нём
  for (const w of Object.values(own)) {
    const there = w.float.win?.document.body;
    if (there) (there.querySelector(".toast") || there.appendChild(Object.assign(document.createElement("div"), { className: "toast" }))).textContent = msg;
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").textContent = "";
    for (const w of Object.values(own)) {
      const x = w.float.win?.document.querySelector(".toast");
      if (x) x.textContent = "";
    }
  }, 2500);
}

phone.onchange = () => {
  renderRail();
  renderAll();
};

// ---------- запуск: работали с проектом — прошлое окно; нет — пустое поле; пример — в списке ----------
// пример — только при самом первом запуске; удалённый не возвращается
if (!localStorage.getItem("volt.index")) store.demo();
restoreSession();
renderPanel();

// подписи при наведении — свои, как в AutoCAD: тёмная рамка под указателем; title переносится в data-tip;
// видна 1 с, появляется и гаснет плавно
const tip = document.createElement("div");
tip.className = "tip";
document.body.append(tip);
let tipTimer = 0, tipOff = 0, tipX = 0;
addEventListener("pointermove", (e) => (tipX = e.clientX), { passive: true });
addEventListener("pointerover", (e) => {
  const el = e.target.closest?.("[title], [data-tip]");
  if (!el) return;
  // подписи — только у кнопок; у остального описание убирается совсем
  if (!el.matches("button, .btn")) return el.removeAttribute("title");
  if (e.pointerType !== "mouse") return;
  if (el.title) {
    el.dataset.tip = el.title;
    el.removeAttribute("title");
  }
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => {
    if (!el.isConnected || !el.matches(":hover")) return;
    tip.textContent = el.dataset.tip;
    const r = el.getBoundingClientRect();
    const below = r.bottom + 4 + tip.offsetHeight < innerHeight - 4;
    tip.style.left = Math.max(4, Math.min(tipX + 4, innerWidth - 4 - tip.offsetWidth)) + "px";
    tip.style.top = (below ? r.bottom + 4 : r.top - 4 - tip.offsetHeight) + "px";
    tip.classList.add("on");
    clearTimeout(tipOff);
    tipOff = setTimeout(() => tip.classList.remove("on"), LABELS_MS);
  }, 500);
});
const hideTip = () => {
  clearTimeout(tipTimer);
  clearTimeout(tipOff);
  tip.classList.remove("on");
};
addEventListener("pointerout", (e) => e.target.closest?.("[data-tip]") && hideTip());
addEventListener("pointerdown", hideTip);
addEventListener("wheel", hideTip, { passive: true });

if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
