// Маркировка — список бирок на провода: таблица слева (правится на месте), справа — что проверка нашла: ошибки, повторы, уточнения.
// Место на листе («/3.B2») — ссылка: чертёж открывается на этом выводе, в том числе в другом окне программы.
// Таблица при изменениях не пересоздаётся, а подправляется — ввод и курсор не теряются.
import { t, getLang } from "../core/i18n.js";
import { UI, icon } from "../core/symbols.js";
import { famName } from "../core/families.js";
import { newMark, check, finder, merge, collect, split, shown, setText, breakAt, dash } from "../core/marks.js";
import * as DXF from "../core/dxf.js";
import { texts, find as findPlaces, best, pinsOf } from "../core/places.js";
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
  let built = "", cur = null, picked = new Set(), // cur — текущая бирка, picked — все выделенные вместе с ней
     query = "", list = [];
  let tb, side, tools, pickEl, findEl, countEl, wrap, buttons = {};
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
    btn("copy", "mkCopy", copySelected);
    btn("noCheck", "mkFree", () => {
      const l = chosen(), off = l.every((x) => x.free);
      for (const x of l) off ? delete x.free : (x.free = true);
      ctx.change();
    });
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
    // что сделать с выделенными бирками
    tools = h("div", "cat-bar mark-tools");
    pickEl = h("span", "muted mark-count");
    const act = (k, fn) => {
      const b = h("button", "tbtn", `<span>${t(k)}</span>`);
      b.onclick = () => {
        fn(chosen());
        ctx.change();
      };
      return b;
    };
    const sign = Object.assign(h("input", "inp mark-sign"), { value: localStorage.getItem("volt-mark-sign") ?? ":", title: t("mkSign") });
    const side2 = h("select", "inp mark-where", `<option value="after">${t("mkAfter")}</option><option value="before">${t("mkBefore")}</option>`);
    side2.value = localStorage.getItem("volt-mark-where") || "after";
    sign.onchange = () => localStorage.setItem("volt-mark-sign", sign.value);
    side2.onchange = () => localStorage.setItem("volt-mark-where", side2.value);
    const two = act("mkTwo", (l) => {
      let miss = 0;
      for (const x of l) {
        const at = breakAt(x.m, sign.value, side2.value === "before");
        if (at) x.br = at;
        else miss++;
      }
      if (miss) ctx.toast(`${t("mkNoSign")}: ${miss}`);
    });
    tools.append(pickEl, act("mkDashOn", (l) => l.forEach((x) => dash(x, true))), act("mkDashOff", (l) => l.forEach((x) => dash(x, false))),
      h("span", "muted mark-gap", t("mkBreak")), side2, sign, two, act("mkOneRow", (l) => l.forEach((x) => delete x.br)));
    wrap = h("div", "cat-wrap");
    const table = h("table", "cat-table mark-table", `<thead><tr>${["№", "mkOk", "mkMark", "mkN", "mkDevice", "mkPlace", "mkNote"].map((k) => `<th>${t(k)}</th>`).join("")}</tr></thead><tbody></tbody>`);
    tb = table.tBodies[0];
    // «№» — выделить всё, что в списке сейчас видно
    const no = table.tHead.rows[0].cells[0];
    no.title = t("mkAll");
    no.classList.add("mark-all");
    no.onclick = () => {
      const ids = [...rows].filter(([, r]) => r.tr.isConnected).map(([id]) => id);
      if (ids.length) choose(ids, ids.includes(cur) ? cur : ids[0]);
    };
    wrap.append(table);
    main.append(bar, tools, wrap);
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
      const i = td().appendChild(h(key === "m" ? "textarea" : "input", "inp " + cls));
      i.onchange = () => {
        const m = get();
        if (!m) return;
        if (key === "m") {
          const was = shown(m);
          // изменили обозначение — проверка снова нужна, а прежнее место на листе уже не про него
          if (setText(m, i.value)) {
            m.ok = false;
            delete m.at;
          }
          if (shown(m) !== was) ctx.change();
          return void (i.value = shown(m));
        }
        const v = read ? read(i.value) : i.value.trim();
        if (m[key] !== v) {
          m[key] = v;
          ctx.change();
        }
        i.value = m[key] ?? "";
      };
      i.onkeydown = (e) => {
        if (e.key === "Escape") {
          const m = get();
          i.value = (key === "m" ? m && shown(m) : m?.[key]) ?? "";
          i.blur();
        }
        // Shift+Enter — перенос на вторую строку бирки
        if (key === "m" && e.key === "Enter" && e.shiftKey) return void setTimeout(() => tall(i));
        const step = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const to = (step > 0 ? tr.nextElementSibling : tr.previousElementSibling)?.querySelector("." + cls.split(" ")[0]);
        if (to) to.focus();
        else i.blur();
      };
      i.onfocus = () => pick(id);
      if (key === "m") {
        i.rows = 1;
        i.spellcheck = false;
        i.oninput = () => tall(i);
      }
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
    // Ctrl — добавить бирку к выделенным или убрать, Shift — выделить подряд
    tr.onpointerdown = (e) => {
      if (e.button !== 0 || !(e.ctrlKey || e.metaKey || e.shiftKey) || e.target.closest("button, [type=checkbox]")) return;
      if (e.shiftKey && !cur) return;
      e.preventDefault();
      if (tb.contains(document.activeElement)) document.activeElement.blur();
      if (e.shiftKey) {
        const ids = [...tb.rows].map((q) => q.dataset.id), a = ids.indexOf(cur), b = ids.indexOf(id);
        return choose(a < 0 ? [id] : ids.slice(Math.min(a, b), Math.max(a, b) + 1), a < 0 ? id : cur);
      }
      const ids = new Set(picked);
      if (!ids.delete(id)) ids.add(id);
      choose([...ids], ids.has(id) ? id : [...ids].at(-1) ?? null);
    };
    // обработчики ничего не возвращают: false отменил бы курсор в поле и галочку
    tr.onmousedown = (e) => {
      if ((e.ctrlKey || e.metaKey || e.shiftKey) && !e.target.closest("button, [type=checkbox]")) e.preventDefault();
    };
    tr.dataset.id = id;
    tr.onclick = (e) => {
      if (!(e.ctrlKey || e.metaKey || e.shiftKey) && !e.target.closest("input, textarea, button")) pick(id);
    };
    r = { tr, num, ok, m, n, dev, at, note, places: null };
    rows.set(id, r);
    return r;
  }
  function update(r, x, no, find, bad) {
    const b = find(x.m);
    text(r.num, String(no));
    r.ok.checked = !!x.ok;
    for (const [k, i] of [["m", r.m], ["n", r.n], ["note", r.note]]) if (i !== document.activeElement) i.value = (k === "m" ? shown(x) : x[k]) ?? "";
    tall(r.m);
    r.tr.className = [picked.has(x.id) ? "on" : "", x.ok ? "ok" : "", bad ? "bad-" + bad : ""].join(" ").trim();
    const dev = b ? b.attrs.DESC1 || famName(b.fam, getLang()) : "";
    text(r.dev, [dev, x.free && t("mkFreeRow")].filter(Boolean).join(" · ") || "—");
    // ссылка — на место подключения, а не на аппарат целиком: клеммник тянется по всей схеме
    const at = placesOf(x, b), key = JSON.stringify([at, b?.id]);
    if (r.places === key) return;
    r.places = key;
    r.at.innerHTML = "";
    if (!at?.length) r.at.append(h("span", "muted", at && b ? t("mkNoPlace") : ""));
    for (const a of at || []) {
      const link = h("button", "mark-link");
      link.textContent = a.s;
      link.onclick = () => {
        pick(x.id);
        ctx.goto({ x: a.x, y: a.y, view: a.view, k: a.k, id: a.id || b?.id });
      };
      r.at.append(link);
    }
  }

  // места бирки: записанные в ней, иначе — вывод на листах Volt и номер вывода на импортированном чертеже; null — чертёж ещё читается
  const words = new WeakMap(), read = new Map(), found = new Map();
  const wordsOf = (tile) => words.get(tile) || words.set(tile, texts(tile)).get(tile);
  function placesOf(x, b) {
    if (x.at?.length) return x.at;
    if (!b) return [];
    const p = ctx.p, { tag, term } = split(x.m), out = [];
    for (const view of Object.keys(p.sheets || {})) {
      for (const a of pinsOf(p, view, tag, term)) out.push({ ...a, view, s: t(view) });
      const d = p.sheets[view].dxf;
      if (!d) continue;
      const tiles = read.get(d.key);
      if (!tiles) {
        if (!read.has(d.key)) {
          read.set(d.key, null);
          DXF.tiles(d.key).then((l) => {
            read.set(d.key, l || []);
            if (ctx.p === p && el.isConnected) fill();
          });
        }
        return null;
      }
      const k = [d.key, b.id, term].join("|");
      if (!found.has(k)) found.set(k, best(findPlaces(tiles, wordsOf, d.hits, b.id, term, (id) => p.blocks[id]?.fam === "T0")));
      out.push(...found.get(k).map(({ s, x, y }) => ({ s, x, y, view })));
    }
    return out;
  }

  const chosen = () => marks().filter((x) => picked.has(x.id));
  // поле бирки — высотой в столько строк, сколько в ней есть
  const tall = (i) => i.classList.toggle("two", i.value.includes("\n"));

  function fill() {
    // выделение держится за текущую бирку: удалённых и чужих в нём не остаётся
    if (!picked.has(cur)) picked = new Set(cur ? [cur] : []);
    const ids = new Set(marks().map((x) => x.id));
    for (const id of picked) if (!ids.has(id)) picked.delete(id);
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
      const hit = !q || `${x.m} ${x.note || ""} ${b?.attrs.DESC1 || ""} ${(placesOf(x, b) || []).map((a) => a.s).join(" ")}`.toLowerCase().includes(q);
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
    const sel = chosen(), none = !sel.length;
    for (const k of ["mkDelete", "mkCopy", "mkFree"]) buttons[k].classList.toggle("pale", none);
    buttons.mkFree.classList.toggle("on", !none && sel.every((x) => x.free));
    buttons.mkUp.classList.toggle("pale", none || sel[0] === all[0]);
    buttons.mkDown.classList.toggle("pale", none || sel.at(-1) === all.at(-1));
    text(pickEl, `${t("mkPicked")}: ${sel.length}`);
    for (const b of tools.querySelectorAll("button")) b.disabled = none;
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
        // так и задумано: у повтора проверяется только первая бирка, у ошибки — ни одной
        if (kind !== "note" && c.ids.length) {
          const k = h("button", "tbtn", `<span>${t("mkKeep")}</span>`);
          k.onclick = (e) => {
            e.stopPropagation();
            for (const id of kind === "double" ? c.ids.slice(1) : c.ids) byId.get(id).free = true;
            ctx.change();
          };
          it.append(k);
        }
        side.append(it);
      }
    }
    side.scrollTop = top;
  }

  // ---------- действия ----------
  function pick(id) {
    if (cur === id && picked.size === 1) return;
    choose([id], id);
  }
  function choose(ids, id) {
    picked = new Set(ids);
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
  // ещё одна такая же бирка — намеренный повтор, в ошибки не попадает
  function copySelected() {
    const made = [];
    for (const { id, ok, ...x } of chosen()) {
      const c = newMark(x.m, { ...structuredClone(x), free: true });
      marks().splice(marks().findIndex((m) => m.id === id) + 1, 0, c);
      made.push(c.id);
    }
    picked = new Set(made);
    cur = made[0];
    ctx.change();
    rows.get(cur)?.tr.scrollIntoView({ block: "nearest" });
  }
  function removeSelected() {
    const at = marks().findIndex((m) => picked.has(m.id));
    if (at < 0) return;
    ctx.p.marks = marks().filter((m) => !picked.has(m.id));
    cur = (marks()[at] || marks()[at - 1])?.id ?? null;
    ctx.sel = { type: "project" };
    ctx.change();
  }
  function shift(d) {
    const l = marks(), sel = chosen();
    if (!sel.length || sel.at(d < 0 ? 0 : -1) === l.at(d < 0 ? 0 : -1)) return;
    for (const x of d < 0 ? sel : sel.reverse()) {
      const i = l.indexOf(x);
      [l[i], l[i + d]] = [l[i + d], l[i]];
    }
    ctx.change();
    rows.get(cur).tr.scrollIntoView({ block: "nearest" });
  }

  const labels = () => marks().filter((x) => x.m.trim()).flatMap((x) => Array(each() ? x.n : 1).fill(shown(x).trim()));
  // один столбик без заголовка — как его берёт принтер бирок
  async function exportXls() {
    const out = labels(), p = ctx.p;
    if (!out.length) return ctx.toast(t("mkEmptyList"));
    const bad = list.filter((c) => c.kind !== "note").length;
    if (bad && !confirm(`${t("mkBad")}: ${bad}. ${t("mkAnyway")}`)) return;
    const name = `${p.number} ${p.name} - ${t("marking")}`.replace(/[\\/:*?"<>|]+/g, "_") + ".xls";
    const file = new Blob([writeXls(out.map((m) => [m]), t("marking"), [Math.max(16, ...out.flatMap((m) => m.split("\n").map((s) => s.length + 2)))])], { type: "application/vnd.ms-excel" });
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
      // проект открыли заново — чертёж мог смениться
      found.clear();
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
