// Оболочка: кнопки справа вверху (лупа → строка поиска проекта и барабан режимов, аппаратура → барабан аппаратов),
// окно справа (настройки), левая панель, рабочее поле со схемой и графиком.
import { t, getLang, setLang, LANGS, READY } from "./i18n.js";
import { UI, icon } from "./symbols.js";
import { PALETTE, ACCESSORIES, GROUPS, famName } from "./families.js";
import { createDrum, LABELS_MS } from "./drum.js";
import * as store from "./store.js";
import { newProject } from "./model.js";
import { createCalculator } from "../modules/calculator.js";
import { createChart } from "../modules/chart.js";

const $ = (id) => document.getElementById(id);
const phone = matchMedia("(max-width: 600px)");
document.documentElement.lang = getLang();

// режимы барабана; ready — сделан, phone — доступен на телефоне; tone — цвет значка
const MODES = [
  { key: "calc", ready: true, phone: true, tone: "#1a73e8" },
  { key: "line", tone: "#43a047" },
  { key: "principal", tone: "#fb8c00" },
  { key: "control", tone: "#7c4dff" },
  { key: "plc", tone: "#039be5" },
  { key: "chart", ready: true, tone: "#e53935" },
  { key: "settings", ready: true, phone: true, tone: "#546e7a" },
];

let searchOpen = false; // лупа: строка поиска и барабан режимов
let partsOpen = false; // барабан аппаратуры
let panel = null; // "settings"
let saveTimer = 0;

const ctx = {
  p: null,
  sel: { type: "project" },
  chart: localStorage.getItem("volt.chart") === "1",
  // изменилась модель: сохранить и перерисовать; side=false — не трогать левую панель (идёт ввод)
  change(side = true) {
    clearTimeout(saveTimer);
    const p = ctx.p;
    saveTimer = setTimeout(() => p && store.save(p), 300);
    renderAll(side);
  },
  select(sel) {
    ctx.sel = sel;
    if (phone.matches && sel.type !== "project") showSide(true);
    renderAll(true);
  },
  toast,
};

const calc = createCalculator(ctx, $("scheme"));
const chart = createChart(ctx, $("chart"));

function renderAll(side = true) {
  saveSession();
  calc.render();
  if (side) renderSide();
  else calc.refreshSide();
  renderChartPane();
}

// ---------- прошлое окно: открытый проект, выбранное, левая панель, барабан аппаратуры ----------
function saveSession() {
  if (!ctx.p) return localStorage.removeItem("volt.session");
  localStorage.setItem("volt.session", JSON.stringify({ id: ctx.p.id, sel: ctx.sel, side: sideWanted, parts: partsOpen }));
}
function restoreSession() {
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem("volt.session"));
  } catch {}
  const p = s && store.list().some((x) => x.id === s.id) && store.load(s.id);
  if (!p) return open(null);
  ctx.p = p;
  const sel = s.sel || {};
  const ok = (sel.type === "block" && p.blocks[sel.id]) || (sel.type === "layer" && p.layers.some((l) => l.id === sel.id)) || sel.type === "cell" || (sel.type === "gap" && p.layers.some((l) => l.id === sel.layer));
  ctx.sel = ok ? sel : { type: "project" };
  sideWanted = !!s.side;
  partsOpen = !!s.parts;
  renderRail(true);
  renderSearch();
  renderAll();
}

// ---------- открыть проект ----------
function open(p) {
  ctx.p = p;
  ctx.sel = { type: "project" };
  searchOpen = false;
  if (!p) partsOpen = false;
  renderRail(true);
  renderSearch();
  renderAll();
}

// ---------- кнопки справа вверху ----------
function modeOn(k) {
  if (k === "calc") return !!ctx.p;
  if (k === "chart") return ctx.chart;
  if (k === "settings") return panel === "settings";
  return false;
}
const modeReady = (m) => m.ready && (!phone.matches || m.phone);

// кнопка: прозрачная, значок цветом tone; подпись слева (видна в барабане); включённая — с крестиком в углу
function btn(svg, title, on, onClick, opts = {}) {
  const b = document.createElement("button");
  b.className = "btn" + (on ? " on" : "") + (opts.pale ? " pale" : "") + (opts.cls ? " " + opts.cls : "");
  if (!opts.label) b.title = title; // со своей подписью слева — без всплывающей
  b.innerHTML = svg;
  if (opts.tone) b.style.setProperty("--tone", opts.tone);
  if (opts.label) {
    const l = document.createElement("span");
    l.className = "drum-label";
    l.textContent = title;
    b.append(l);
  }
  b.onclick = onClick;
  if (on && opts.off) {
    const x = document.createElement("span");
    x.className = "x";
    x.title = t("off");
    x.onclick = (e) => {
      e.stopPropagation();
      opts.off();
    };
    b.append(x);
  }
  return b;
}

const modesDrum = createDrum({ onLayout: () => drawThreads() });
const partsDrum = createDrum({ onLayout: () => drawThreads(), onDragOut: (i, e) => typeof PARTS[i] === "string" && calc.startDrag({ kind: "new", fam: PARTS[i] }, e) });
// перечень: сначала группы, потом аппараты не из групп, потом аксессуары
const PARTS = [...GROUPS, ...PALETTE.filter((f) => !GROUPS.some((g) => g.items.includes(f))), ...ACCESSORIES];
partsDrum.el.addEventListener("wheel", () => closeSub());

// ---------- барабан группы: левее на шаг значка, нити — от кнопки группы ----------
const SUB_STEP = 50;
const subDrum = createDrum({ onLayout: () => drawThreads(), onDragOut: (i, e) => {
  const f = subItems[i];
  closeSub();
  calc.startDrag({ kind: "new", fam: f }, e);
} });
subDrum.el.classList.add("sub");
subDrum.el.hidden = true;
document.body.append(subDrum.el);
let subItems = [], subOwner = null;

// ---------- 5 с без движения над барабанами — схлопываются все открытые по очереди: группа, аппаратура, режимы ----------
const FOLD_STEP = 280; // пауза между барабанами
let foldTimer = 0, overRail = false;
function idleSub() {
  clearTimeout(foldTimer);
  if (!overRail) foldTimer = setTimeout(foldAll, LABELS_MS);
}
function foldAll() {
  const steps = [];
  if (subOwner) steps.push([subDrum.el, closeSub]);
  if (partsOpen) steps.push([partsDrum.el, () => {
    partsOpen = false;
    renderRail();
  }]);
  // пока в строке поиска курсор — поиск не закрываем
  if (searchOpen && !$("search").contains(document.activeElement)) steps.push([modesDrum.el, () => {
    searchOpen = false;
    renderRail();
    renderSearch();
  }]);
  steps.forEach(([el, close], i) => setTimeout(() => {
    if (overRail) return;
    el.classList.add("folding");
    drawThreads();
    setTimeout(() => {
      el.classList.remove("folding");
      if (!overRail) close();
    }, FOLD_STEP - 60);
  }, i * FOLD_STEP));
}
for (const el of [$("rail"), subDrum.el]) {
  el.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    overRail = true;
    clearTimeout(foldTimer);
  });
  el.addEventListener("pointerleave", () => {
    overRail = false;
    idleSub();
  });
  el.addEventListener("pointerdown", idleSub);
}
function openSub(g, owner) {
  if (subOwner === owner) return closeSub();
  closeSub();
  subItems = g.items;
  subOwner = owner;
  owner.classList.add("on");
  subDrum.set(subItems.map((f) => btn(icon(f), famName(f, getLang()), false, () => {
    calc.place(f);
    closeSub();
  }, { tone: famTone(f), label: true, cls: "fam" })));
  subDrum.el.hidden = false;
  partsDrum.el.classList.add("dim");
  // по центру барабана: нажатая кнопка группы докручивается туда
  const r = partsDrum.el.getBoundingClientRect();
  const h = Math.min(subDrum.need(), innerHeight - 20);
  subDrum.el.style.height = h + "px";
  subDrum.el.style.left = r.left - SUB_STEP + "px";
  subDrum.el.style.top = Math.max(10, Math.min(innerHeight - h - 10, r.top + r.height / 2 - h / 2)) + "px";
  subDrum.layout();
  subDrum.intro();
  idleSub();
}
function closeSub() {
  if (!subOwner) return;
  subOwner.classList.remove("on");
  subOwner = null;
  subDrum.el.hidden = true;
  partsDrum.el.classList.remove("dim");
  drawThreads();
}

// ---------- нити: S-образные, из точки у видимого края поля к каждой кнопке; у группы — от её кнопки ----------
const threads = document.createElementNS("http://www.w3.org/2000/svg", "svg");
threads.classList.add("threads");
document.body.append(threads);
function drawThreads() {
  let out = "";
  const branch = (drum, ax, ay, fan = 0) => {
    for (const c of drum.el.children) {
      if (c.hidden) continue;
      const b = c.firstElementChild, r = b.getBoundingClientRect();
      const ex = r.right - 10, ey = r.top + r.height / 2, mx = (ax + ex) / 2;
      const sy = ay + (ey - ay) * fan; // начала нитей разведены по вертикали
      const tone = b.style.getPropertyValue("--tone") || "#80868b";
      out += `<path d="M${ax} ${sy}C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}" stroke="${tone}" opacity="${((+c.style.opacity || 1) * 0.5).toFixed(2)}"/>`;
    }
  };
  for (const d of [modesDrum, partsDrum]) {
    if (d.el.hidden || d.el.classList.contains("folding")) continue;
    const r = d.el.getBoundingClientRect();
    // край поля — левее полосы прокрутки, чтобы точку схождения было видно
    const sc = $("scheme"), edge = sc.getBoundingClientRect().left + sc.clientWidth - 2;
    branch(d, edge, r.top + r.height / 2);
  }
  if (subOwner && !subDrum.el.hidden && !subDrum.el.classList.contains("folding")) {
    const r = subOwner.getBoundingClientRect();
    branch(subDrum, r.left + 10, r.top + r.height / 2);
  }
  threads.innerHTML = out;
}
modesDrum.el.hidden = partsDrum.el.hidden = true; // первый показ — с подписями
const searchBtn = document.createElement("span");
const partsBtn = document.createElement("span");
searchBtn.className = partsBtn.className = "main";
// подпись слева — как у барабана: при наведении сразу, после ухода курсора гаснет через 5 с
for (const m of [searchBtn, partsBtn]) {
  let timer = 0;
  m.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(timer);
    m.classList.add("talk");
  });
  m.addEventListener("pointerleave", () => {
    clearTimeout(timer);
    timer = setTimeout(() => m.classList.remove("talk"), LABELS_MS);
  });
}
$("rail").append(searchBtn, modesDrum.el, partsBtn, partsDrum.el);

// высота барабана: все кнопки без повторов, если хватает места; иначе — сколько влезет, по кругу
function sizeDrums() {
  const B = 40, G = 10;
  const room = innerHeight - (G + B + G) - (B + G) - G;
  modesDrum.el.style.height = Math.min(modesDrum.need(), room) + "px";
  partsDrum.el.style.height = Math.min(partsDrum.need(), room) + "px";
  modesDrum.layout();
  partsDrum.layout();
  drawThreads();
}
addEventListener("resize", sizeDrums);

function renderRail(intro = false) {
  closeSub();
  searchBtn.replaceChildren(btn(UI.search, t("search"), searchOpen, () => {
    searchOpen = !searchOpen;
    if (searchOpen) partsOpen = false;
    renderRail(true);
    renderSearch();
  }, { label: true }));
  const wasModes = !modesDrum.el.hidden, wasParts = !partsDrum.el.hidden;
  modesDrum.el.hidden = !searchOpen;
  modesDrum.set(MODES.map((m) => {
    const ready = modeReady(m);
    return btn(UI[m.key], t(m.key), ready && modeOn(m.key), () => pickMode(m, ready), { pale: !ready, off: () => modeOff(m.key), tone: m.tone, label: true });
  }), wasModes);
  partsBtn.replaceChildren(btn(UI.parts, t("parts"), partsOpen, () => {
    if (!ctx.p) return;
    partsOpen = !partsOpen;
    if (partsOpen) searchOpen = false;
    renderRail(true);
    renderSearch();
  }, { pale: !ctx.p, tone: "#26a69a", label: true }));
  partsDrum.el.hidden = !partsOpen;
  saveSession();
  partsDrum.set(PARTS.map((f) => {
    if (typeof f === "string") return btn(icon(f), famName(f, getLang()), false, () => calc.place(f), { tone: famTone(f), label: true, cls: "fam" });
    const b = btn(icon(f.icon), t(f.key), false, () => openSub(f, b), { tone: famTone(f.icon), label: true, cls: "fam group" });
    return b;
  }), wasParts);
  sizeDrums();
  if (intro && searchOpen && !wasModes) modesDrum.intro();
  if (intro && partsOpen && !wasParts) partsDrum.intro();
  if (intro && (searchOpen || partsOpen)) idleSub();
}

// цвет значка аппарата по группе
function famTone(f) {
  if (ACCESSORIES.includes(f)) return "#039be5";
  if (["CB", "MS", "FU", "OL"].includes(f)) return "#e53935";
  if (["ATS", "DS", "CR"].includes(f)) return "#fb8c00";
  if (["VF", "XF", "SRC", "LINE", "SOURCES"].includes(f)) return "#7c4dff";
  if (["MO", "LD"].includes(f)) return "#1a73e8";
  return "#43a047";
}

function pickMode(m, ready) {
  if (!ready) return toast(m.ready ? t("phoneOnly") : t("soon"));
  if (m.key === "calc" && !ctx.p) {
    $("search-input").focus();
    return;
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
  if (k === "calc") open(null);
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

// ---------- строка поиска проекта ----------
function renderSearch() {
  $("search").hidden = !searchOpen;
  if (!searchOpen) return;
  const inp = $("search-input");
  inp.placeholder = t("search");
  projectList($("search-list"), inp.value);
}
$("search-input").oninput = renderSearch;

// список проектов: в выпадающем списке поиска и в левой панели, пока проект не открыт
function projectList(list, query = "") {
  const q = query.trim().toLowerCase();
  list.innerHTML = "";
  const item = (icon, text, sub, on, onClick) => {
    const b = document.createElement("button");
    b.className = "search-item" + (on ? " on" : "");
    b.innerHTML = `${UI[icon]}<span></span><small></small>`;
    b.children[1].textContent = text;
    b.children[2].textContent = sub || "";
    b.onclick = onClick;
    list.append(b);
  };
  for (const x of store.list()) {
    if (q && !`${x.number} ${x.name}`.toLowerCase().includes(q)) continue;
    item("file", `${x.number} ${x.name}`, new Date(x.updated).toLocaleDateString(getLang()), ctx.p?.id === x.id, () => open(store.load(x.id)));
  }
  item("plus", t("newProject"), "", false, () => {
    const nums = store.list().map((x) => parseInt(x.number, 10)).filter((n) => !isNaN(n));
    const p = newProject(String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, "0"), query.trim() || t("newProject"));
    store.save(p);
    $("search-input").value = "";
    open(p);
  });
  item("open", t("import"), "", false, async () => {
    const p = await store.importFile();
    if (p) open(p);
    else toast(t("importFail"));
  });
}

// ---------- окно справа ----------
function renderPanel() {
  $("panel").hidden = !panel;
  if (!panel) return;
  $("panel-close").innerHTML = UI.close;
  $("panel-close").title = t("close");
  $("panel-close").onclick = () => togglePanel(panel);
  $("panel-title").innerHTML = `${UI[panel]}<span>${t(panel)}</span>`;
  const body = $("panel-body");
  body.innerHTML = "";
  if (panel === "settings") settings(body);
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
      renderSearch();
      renderPanel();
      renderAll();
    };
    langs.append(b);
  }
  body.append(langs);
}

// ---------- левая панель: без проекта в ней список проектов ----------
let sideWanted = false; // при старте закрыта, видна только стрелка
function showSide(on) {
  sideWanted = on;
  applySide();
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

function renderSide() {
  applySide();
  $("side-hide").title = t("hidePanel");
  $("side-show").title = t("showPanel");
  if (ctx.p) return calc.side($("side-title"), $("side-body"), $("side-tools"));
  $("side-title").innerHTML = `${UI.file}<span>${t("projects")}</span>`;
  $("side-tools").innerHTML = "";
  projectList($("side-body"));
}

// Delete — удалить выбранное, Esc — снять выбор (не при вводе текста)
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
  if (e.key === "Escape" && ctx.p && ctx.sel.type !== "project") ctx.select({ type: "project" });
  if (e.key !== "Delete") return;
  calc.removeSelected();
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
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 2500);
}

phone.onchange = () => {
  renderRail();
  renderAll();
};

// ---------- запуск: работали с проектом — прошлое окно; нет — пустое поле; пример — в списке ----------
if (!store.list().length) store.demo();
restoreSession();
renderPanel();

// подписи при наведении — свои, без рамки браузера: title переносится в data-tip
const tip = document.createElement("div");
tip.className = "tip";
document.body.append(tip);
let tipTimer = 0;
addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return;
  const el = e.target.closest?.("[title], [data-tip]");
  if (!el) return;
  if (el.title) {
    el.dataset.tip = el.title;
    el.removeAttribute("title");
  }
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => {
    if (!el.isConnected || !el.matches(":hover")) return;
    tip.textContent = el.dataset.tip;
    const r = el.getBoundingClientRect();
    tip.style.left = Math.min(r.left, innerWidth - tip.offsetWidth - 8) + "px";
    tip.style.top = (r.bottom + 30 > innerHeight ? r.top - 26 : r.bottom + 4) + "px";
    tip.classList.add("on");
  }, 500);
});
const hideTip = () => {
  clearTimeout(tipTimer);
  tip.classList.remove("on");
};
addEventListener("pointerout", (e) => e.target.closest?.("[data-tip]") && hideTip());
addEventListener("pointerdown", hideTip);
addEventListener("wheel", hideTip, { passive: true });

if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
