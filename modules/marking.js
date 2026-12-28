// Маркировка — список бирок на провода: таблица слева (правится на месте), справа — что проверка нашла: ошибки, повторы, уточнения.
// Место на листе («/3.B2») — ссылка: чертёж открывается на этом выводе, в том числе в другом окне программы.
// Таблица при изменениях не пересоздаётся, а подправляется — ввод и курсор не теряются.
import { t, getLang } from "../core/i18n.js";
import { UI, icon } from "../core/symbols.js";
import { famName } from "../core/families.js";
import { newMark, check, finder, merge, collect } from "../core/marks.js";
import { writeXls } from "../core/xls.js";

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const text = (e, s) => (e.textContent !== s && (e.textContent = s), e);
const KINDS = [["error", "mkErrors"], ["double", "mkDoubles"], ["note", "mkNotes"]];

export function createMarking(ctx, el, calcMod) {
  let built = "", cur = null, query = "", list = [];
  let tb, side, findEl, countEl, wrap, buttons = {};
  const rows = new Map(); // id бирки → строка
  const marks = () => (ctx.p.marks ||= []);
  const each = () => localStorage.getItem("volt-mark-each") === "1"; // по бирке на каждый провод
  el.className = "marking";

  function build() {
    el.innerHTML = "";
    rows.clear();
    const main = h("div", "mark-main"), bar = h("div", "cat-bar");
    const btn = (ic, k, fn) => {
      const b = h("button", "ibtn", UI[ic]);
      b.title = t(k);
      b.onclick = () => !b.classList.contains("pale") && fn();
      bar.append(b);
      return (buttons[k] = b);
    };
    findEl = Object.assign(h("input", "inp wide"), { type: "search", placeholder: t("mkFind"), value: query });
    findEl.oninput = () => {
      query = findEl.value;
      fill();
    };
    countEl = h("span", "muted mark-count");
    bar.append(findEl, countEl);
    btn("plus", "mkAdd", addRow);
    btn("trash", "mkDelete", removeSelected);
    btn("up", "mkUp", () => shift(-1));
    btn("down", "mkDown", () => shift(1));
    btn("fromProjects", "mkCollect", () => {
      const n = collect(ctx.p);
      if (n) ctx.change();
      ctx.toast(n ? `${t("mkAdded")}: ${n}` : t("libNone"));
    });
    const lab = h("label", "check-row", `<input type="checkbox"${each() ? " checked" : ""}><span>${t("mkEach")}</span>`);
    lab.firstChild.onchange = (e) => {
      localStorage.setItem("volt-mark-each", e.target.checked ? "1" : "0");
      fill();
    };
    const out = h("button", "tbtn", `${UI.save}<span>${t("mkExport")}</span>`);
    out.onclick = exportXls;
    bar.append(lab, out);
    wrap = h("div", "cat-wrap");
    const table = h("table", "cat-table mark-table", `<thead><tr>${["№", "mkOk", "mkMark", "mkN", "mkDevice", "mkPlace", "mkNote"].map((k) => `<th>${t(k)}</th>`).join("")}</tr></thead><tbody></tbody>`);
    tb = table.tBodies[0];
    wrap.append(table);
    main.append(bar, wrap);
    side = h("div", "mark-side");
    el.append(main, side);
  }

  // ---------- строка ----------
  function row(x) {
    let r = rows.get(x.id);
    if (r) return r;
    const tr = h("tr"), td = () => tr.appendChild(h("td"));
    const id = x.id, get = () => marks().find((m) => m.id === id);
    const num = td();
    num.className = "muted";
    const ok = td().appendChild(Object.assign(h("input"), { type: "checkbox" }));
    ok.onchange = () => {
      get().ok = ok.checked;
      ctx.change();
    };
    const field = (key, cls, read) => {
      const i = td().appendChild(h("input", "inp " + cls));
      i.onchange = () => {
        const m = get();
        if (!m) return;
        const v = read ? read(i.value) : i.value.trim();
        if (m[key] !== v) {
          m[key] = v;
          // изменили обозначение — проверка снова нужна, а прежнее место на листе уже не про него
          if (key === "m") {
            m.ok = false;
            delete m.at;
          }
          ctx.change();
        }
        i.value = m[key] ?? "";
      };
      i.onkeydown = (e) => {
        if (e.key === "Escape") {
          i.value = get()?.[key] ?? "";
          i.blur();
        }
        const step = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const to = (step > 0 ? tr.nextElementSibling : tr.previousElementSibling)?.querySelector("." + cls.split(" ")[0]);
        if (to) to.focus();
        else i.blur();
      };
      i.onfocus = () => pick(id);
      return i;
    };
    const m = field("m", "mk-m");
    // вставили столбик из Excel — по строке на бирку
    m.onpaste = (e) => {
      const lines = e.clipboardData.getData("text").split(/\r?\n/).map((s) => s.split("\t")[0].trim()).filter(Boolean);
      if (lines.length < 2) return;
      e.preventDefault();
      const first = get(), at = marks().indexOf(first), empty = !first.m;
      marks().splice(at + (empty ? 0 : 1), empty ? 1 : 0, ...lines.map((s) => newMark(s)));
      ctx.change();
    };
    const n = field("n", "mk-n", (v) => Math.min(20, Math.max(1, parseInt(v, 10) || 1)));
    n.type = "number";
    n.min = 1;
    n.max = 20;
    const dev = td(), at = td(), note = field("note", "mk-note");
    tr.onclick = (e) => !e.target.closest("input, button") && pick(id);
    r = { tr, num, ok, m, n, dev, at, note, places: null };
    rows.set(id, r);
    return r;
  }
  function update(r, x, no, find, bad) {
    const b = find(x.m);
    text(r.num, String(no));
    r.ok.checked = !!x.ok;
    for (const [k, i] of [["m", r.m], ["n", r.n], ["note", r.note]]) if (i !== document.activeElement) i.value = x[k] ?? "";
    r.tr.className = [x.id === cur ? "on" : "", x.ok ? "ok" : "", bad ? "bad-" + bad : ""].join(" ").trim();
    text(r.dev, b ? b.attrs.DESC1 || famName(b.fam, getLang()) : "—");
    // места на листах; у бирки без места — ссылка на сам аппарат
    const key = JSON.stringify([x.at, b?.id]);
    if (r.places === key) return;
    r.places = key;
    r.at.innerHTML = "";
    for (const a of x.at?.length ? x.at : b ? [null] : []) {
      const link = h("button", "mark-link");
      link.textContent = a ? a.s : b.attrs.TAG1;
      link.onclick = () => {
        pick(x.id);
        ctx.goto({ x: a?.x, y: a?.y, id: b?.id });
      };
      r.at.append(link);
    }
  }

  function fill() {
    const p = ctx.p, all = marks(), find = finder(p), q = query.trim().toLowerCase();
    list = check(p);
    const bad = new Map();
    for (const c of list) for (const id of c.ids) if (c.kind !== "note" && bad.get(id) !== "error") bad.set(id, c.kind);
    for (const id of [...rows.keys()]) if (!all.some((x) => x.id === id)) {
      rows.get(id).tr.remove();
      rows.delete(id);
    }
    let prev = null, seen = 0;
    all.forEach((x, i) => {
      const r = row(x);
      update(r, x, i + 1, find, bad.get(x.id));
      const b = find(x.m);
      const hit = !q || `${x.m} ${x.note || ""} ${b?.attrs.DESC1 || ""} ${(x.at || []).map((a) => a.s).join(" ")}`.toLowerCase().includes(q);
      if (!hit) return r.tr.remove();
      seen++;
      const next = prev ? prev.nextSibling : tb.firstChild;
      if (next !== r.tr) tb.insertBefore(r.tr, next);
      prev = r.tr;
    });
    tb.querySelector(".mark-empty")?.remove();
    if (!seen) tb.append(h("tr", "mark-empty", `<td colspan="7" class="muted">${t(all.length ? "catalogEmpty" : "mkEmptyList")}</td>`));
    const n = labels().length;
    text(countEl, `${t("mkChecked")} ${all.filter((x) => x.ok).length}/${all.length} · ${t("mkLabels")} ${n}`);
    const at = all.findIndex((x) => x.id === cur);
    buttons.mkDelete.classList.toggle("pale", at < 0);
    buttons.mkUp.classList.toggle("pale", at < 1);
    buttons.mkDown.classList.toggle("pale", at < 0 || at === all.length - 1);
    problems();
  }

  // ---------- что нашла проверка ----------
  function problems() {
    const top = side.scrollTop, byId = new Map(marks().map((x) => [x.id, x]));
    side.innerHTML = "";
    for (const [kind, title] of KINDS) {
      const items = list.filter((c) => c.kind === kind);
      const sec = h("div", "sec " + (items.length ? "mk-" + kind : ""));
      sec.textContent = `${t(title)} · ${items.length}`;
      side.append(sec);
      for (const c of items) {
        // уточнение у проверенной бирки уже не ждёт решения
        const done = kind === "note" && c.ids.length && c.ids.every((id) => byId.get(id)?.ok);
        const b = c.block && ctx.p.blocks[c.block];
        const it = h("div", "acc-item diff" + (done ? " pale" : ""), "<span></span>");
        it.firstChild.textContent = [c.text, c.code && t(c.code)].filter(Boolean).join(" — ");
        if (b) it.insertAdjacentHTML("afterbegin", icon(b.fam));
        it.onclick = () => (c.ids.length ? show(c.ids[0]) : b && ctx.goto({ id: b.id }));
        if (c.code === "mkDouble") {
          const m = h("button", "tbtn", `<span>${t("mkMerge")}</span>`);
          m.onclick = (e) => {
            e.stopPropagation();
            merge(ctx.p, c.ids);
            ctx.change();
          };
          it.append(m);
        }
        side.append(it);
      }
    }
    side.scrollTop = top;
  }

  // ---------- действия ----------
  function pick(id) {
    if (cur === id) return;
    cur = id;
    const b = finder(ctx.p)(marks().find((x) => x.id === id)?.m || "");
    ctx.select(b ? { type: "block", id: b.id } : { type: "project" });
  }
  function show(id) {
    if (query && !rows.get(id)?.tr.isConnected) findEl.value = query = "";
    cur = null;
    pick(id);
    rows.get(id)?.tr.scrollIntoView({ block: "center" });
  }
  // на чертеже в другом окне выбрали аппарат — показать его бирки
  function showDevice(blockId) {
    const find = finder(ctx.p), x = marks().find((m) => find(m.m)?.id === blockId);
    if (x) show(x.id);
  }
  function addRow() {
    const x = newMark(), at = marks().findIndex((m) => m.id === cur);
    marks().splice(at < 0 ? marks().length : at + 1, 0, x);
    findEl.value = query = "";
    cur = x.id;
    ctx.sel = { type: "project" };
    ctx.change();
    rows.get(x.id).m.focus();
    rows.get(x.id).tr.scrollIntoView({ block: "nearest" });
  }
  function removeSelected() {
    const at = marks().findIndex((m) => m.id === cur);
    if (at < 0) return;
    marks().splice(at, 1);
    cur = (marks()[at] || marks()[at - 1])?.id ?? null;
    ctx.sel = { type: "project" };
    ctx.change();
  }
  function shift(d) {
    const l = marks(), i = l.findIndex((m) => m.id === cur);
    if (i < 0 || !l[i + d]) return;
    [l[i], l[i + d]] = [l[i + d], l[i]];
    ctx.change();
    rows.get(cur).tr.scrollIntoView({ block: "nearest" });
  }

  const labels = () => marks().filter((x) => x.m.trim()).flatMap((x) => Array(each() ? x.n : 1).fill(x.m.trim()));
  // один столбик без заголовка — как его берёт принтер бирок
  async function exportXls() {
    const out = labels(), p = ctx.p;
    if (!out.length) return ctx.toast(t("mkEmptyList"));
    const bad = list.filter((c) => c.kind !== "note").length;
    if (bad && !confirm(`${t("mkBad")}: ${bad}. ${t("mkAnyway")}`)) return;
    const name = `${p.number} ${p.name} - ${t("marking")}`.replace(/[\\/:*?"<>|]+/g, "_") + ".xls";
    const file = new Blob([writeXls(out.map((m) => [m]), t("marking"), [Math.max(16, ...out.map((m) => m.length + 2))])], { type: "application/vnd.ms-excel" });
    if (window.showSaveFilePicker) {
      try {
        const f = await showSaveFilePicker({ suggestedName: name, types: [{ description: "Excel 97–2003", accept: { "application/vnd.ms-excel": [".xls"] } }] });
        const w = await f.createWritable();
        await w.write(file);
        await w.close();
        return ctx.toast(`${t("mkSaved")}: ${out.length}`);
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
    a.click();
    URL.revokeObjectURL(a.href);
    ctx.toast(`${t("mkSaved")}: ${out.length}`);
  }

  function render() {
    if (!ctx.p) return (el.innerHTML = built = "");
    const key = ctx.p.id + getLang();
    if (built !== key) {
      if (!built.startsWith(ctx.p.id)) cur = null;
      built = key;
      build();
    }
    fill();
  }

  // левая панель: аппарат выбранной бирки, без выбора — сам вид
  function sidePanel(title, body, tools) {
    if (ctx.sel.type === "block" && ctx.p.blocks[ctx.sel.id]) calcMod.side(title, body, tools);
    else {
      title.innerHTML = `${UI.marking}<span>${t("marking")}</span>`;
      body.innerHTML = "";
    }
    tools.innerHTML = "";
  }

  return { render, side: sidePanel, removeSelected, showDevice, place() {}, startDrag() {} };
}
