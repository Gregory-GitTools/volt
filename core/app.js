// Оболочка: кнопки справа вверху (лупа → строка поиска проекта и барабан режимов, аппаратура),
// окно справа (аппаратура, настройки), левая панель, рабочее поле со схемой и графиком.
import { t, getLang, setLang, LANGS, READY } from "./i18n.js";
import { UI } from "./symbols.js";
import * as store from "./store.js";
import { newProject } from "./model.js";
import { createCalculator } from "../modules/calculator.js";
import { createChart } from "../modules/chart.js";

const $ = (id) => document.getElementById(id);
const phone = matchMedia("(max-width: 600px)");
document.documentElement.lang = getLang();

// режимы барабана; ready — сделан, phone — доступен на телефоне
const MODES = [
  { key: "calc", ready: true, phone: true },
  { key: "line" },
  { key: "principal" },
  { key: "control" },
  { key: "plc" },
  { key: "chart", ready: true },
  { key: "settings", ready: true, phone: true },
];

let searchOpen = false;
let panel = null; // "parts" | "settings"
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
  closePanel() {
    panel = null;
    renderRail();
  },
};

const calc = createCalculator(ctx, $("scheme"));
const chart = createChart(ctx, $("chart"));

function renderAll(side = true) {
  calc.render();
  if (side) renderSide();
  else calc.refreshSide();
  renderChartPane();
  if (panel === "parts") renderPanel();
}

// ---------- открыть проект ----------
function open(p) {
  ctx.p = p;
  ctx.sel = { type: "project" };
  if (p) localStorage.setItem("volt.last", p.id);
  else localStorage.removeItem("volt.last");
  searchOpen = !p;
  renderRail();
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

function btn(icon, title, on, onClick, opts = {}) {
  const b = document.createElement("button");
  b.className = "btn" + (on ? " on" : "") + (opts.pale ? " pale" : "");
  b.title = title;
  b.innerHTML = UI[icon];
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

function renderRail() {
  const rail = $("rail");
  rail.innerHTML = "";
  rail.append(
    btn("search", t("search"), searchOpen, () => {
      searchOpen = !searchOpen;
      renderRail();
      renderSearch();
    }),
  );
  const drum = document.createElement("div");
  drum.className = "drum";
  drum.hidden = !searchOpen;
  for (const m of MODES) {
    const ready = modeReady(m);
    const on = ready && modeOn(m.key);
    drum.append(btn(m.key, t(m.key), on, () => pickMode(m, ready), { pale: !ready, off: () => modeOff(m.key) }));
  }
  rail.append(drum);
  rail.append(btn("parts", t("parts"), panel === "parts", () => togglePanel("parts"), { pale: !ctx.p }));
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
  if (k === "parts" && !ctx.p) return;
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
  const q = inp.value.trim().toLowerCase();
  const list = $("search-list");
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
    const p = newProject(String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, "0"), inp.value.trim() || t("newProject"));
    store.save(p);
    inp.value = "";
    open(p);
  });
  item("open", t("import"), "", false, async () => {
    const p = await store.importFile();
    if (p) open(p);
    else toast(t("importFail"));
  });
}
$("search-input").oninput = renderSearch;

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
  if (panel === "parts") calc.palette(body);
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

// ---------- левая панель ----------
function showSide(on) {
  localStorage.setItem("volt.side", on ? "1" : "0");
  $("side").hidden = !on;
  $("side-show").hidden = on;
  document.body.classList.toggle("no-side", !on);
}
$("side-hide").innerHTML = UI.left;
$("side-show").innerHTML = UI.right;
$("side-hide").onclick = () => showSide(false);
$("side-show").onclick = () => showSide(true);
showSide(localStorage.getItem("volt.side") !== "0" && !phone.matches);

function renderSide() {
  $("side-hide").title = t("hidePanel");
  $("side-show").title = t("showPanel");
  calc.side($("side-title"), $("side-body"));
}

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

// ---------- запуск ----------
if (!store.list().length) localStorage.setItem("volt.last", store.demo().id);
const last = localStorage.getItem("volt.last");
open(last ? store.load(last) : null);
renderPanel();

if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
