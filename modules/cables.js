// Кабели (Cable List): у каждого кабеля номер и марка, по строке на жилу — откуда, жила, куда. Всё правится на месте.
import { t, getLang } from "../core/i18n.js";
import { UI } from "../core/symbols.js";
import { blockOf, list, parts } from "../core/strips.js";
import { newCable, newCore, check, collect, ENDS } from "../core/cables.js";
import { writeXls, saveXls } from "../core/xls.js";
import { linker, target } from "../core/links.js";
import { ampCore, deviceOf } from "../core/amps.js";

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const text = (e, s) => e.textContent !== s && (e.textContent = s);
const amps = (v) => (v ? v.toLocaleString(getLang(), { maximumFractionDigits: 1 }) : "");
const numbers = () => localStorage.getItem("volt-cable-no") === "1"; // номера кабелей — только если нужны
const HEADS = () => (numbers() ? [["no", "cbNo"], ["type", "cbType"]] : [["type", "cbType"]]);
const COLS = [["fc", "cbPlace"], ["fd", "cbComp"], ["ft", "cbTerm"], ["core", "cbWire"], ["tc", "cbPlace"], ["td", "cbComp"], ["tt", "cbTerm"]];
const EXTRA = ["tsPlace", "amp"]; // не правятся: ссылка на чертёж и ток из калькулятора
const WIDTHS = [190, 190, 130, 170, 90, 90, 130, 0, 90, 120, 70], widthList = () => WIDTHS.slice(numbers() ? 0 : 1);

export function createCables(ctx, el, calcMod) {
  let built = "", cur = null, query = "", table, findEl, countEl, buttons = {};
  const bodies = new Map(), rows = new Map(); // id кабеля → tbody, id жилы → строка
  const cables = () => (ctx.p.cables ||= []);
  const where = (id) => {
    for (const c of cables()) {
      if (c.id === id) return { c, i: -1, r: null };
      const i = c.rows.findIndex((r) => r.id === id);
      if (i >= 0) return { c, i, r: c.rows[i] };
    }
    return null;
  };
  el.className = "marking";

  function build() {
    el.innerHTML = "";
    bodies.clear();
    rows.clear();
    const main = h("div", "mark-main"), bar = h("div", "cat-bar");
    const btn = (ic, k, fn) => {
      const b = h("button", "ibtn", UI[ic]);
      b.title = t(k);
      b.onclick = () => !b.classList.contains("pale") && fn();
      bar.append(b);
      buttons[k] = b;
    };
    findEl = Object.assign(h("input", "inp wide"), { type: "search", placeholder: t("cbFind"), value: query });
    findEl.oninput = () => {
      query = findEl.value;
      fill();
    };
    countEl = h("span", "muted mark-count");
    bar.append(findEl, countEl);
    btn("cables", "cbAddCable", addCable);
    btn("plus", "cbAdd", addCore);
    btn("trash", "cbDelete", removeSelected);
    btn("up", "tsUp", () => shift(-1));
    btn("down", "tsDown", () => shift(1));
    btn("fromProjects", "cbCollect", () => {
      const n = collect(ctx.p);
      if (n) ctx.change();
      ctx.toast(n ? `${t("cbAdded")}: ${n}` : t("libNone"));
    });
    const no = h("button", "ibtn cb-numbers" + (numbers() ? " on" : ""), "№");
    no.title = t("cbNumbers");
    no.onclick = () => {
      localStorage.setItem("volt-cable-no", numbers() ? "0" : "1");
      render();
    };
    bar.append(no);
    const out = h("button", "tbtn", `${UI.save}<span>${t("mkExport")}</span>`);
    out.onclick = exportXls;
    bar.append(out);
    const wrap = h("div", "cat-wrap");
    const WIDTH = widthList(), HEAD = HEADS();
    table = h("table", "cat-table mark-table cable-table");
    table.innerHTML = `<colgroup>${WIDTH.map((w) => `<col${w ? ` style="width:${w}px"` : ""}>`).join("")}</colgroup><thead>
      <tr><th colspan="${HEAD.length}">${t("tsCab")}</th><th colspan="3">${t("cbFrom")}</th><th>${t("cbWire")}</th><th colspan="3">${t("cbTo")}</th><th colspan="2"></th></tr>
      <tr>${[...HEAD.map((x) => x[1]), ...COLS.map(([k, x]) => (k === "core" ? "cbCore" : x)), ...EXTRA].map((k) => `<th>${t(k)}</th>`).join("")}</tr></thead>`;
    table.style.minWidth = WIDTH.reduce((s, w) => s + (w || 170), 0) + "px";
    wrap.append(table);
    main.append(bar, wrap);
    el.append(main);
  }

  // правка сразу в проект; Enter и стрелки — та же ячейка соседней строки
  function field(get, key) {
    const i = h("input", "inp cb-" + key);
    i.spellcheck = false;
    i.onchange = () => {
      const o = get(), v = i.value.trim();
      if (!o || o[key] === v) return;
      o[key] = v;
      ctx.change();
    };
    i.onkeydown = (e) => {
      if (e.key === "Escape") {
        i.value = get()?.[key] ?? "";
        return i.blur();
      }
      const d = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const all = [...table.querySelectorAll(".cb-" + key)], to = all[all.indexOf(i) + d];
      if (to) to.focus();
      else i.blur();
    };
    return i;
  }
  function body(c) {
    let b = bodies.get(c.id);
    if (b) return b;
    const id = c.id, get = () => cables().find((x) => x.id === id), tb = h("tbody"), f = {}, cells = [];
    for (const [k] of HEADS()) {
      const td = h("td", "cb-head");
      td.append((f[k] = field(get, k)));
      f[k].addEventListener("focus", () => pick(id));
      td.onclick = (e) => {
        e.stopPropagation();
        pick(id);
      };
      cells.push(td);
    }
    b = { tb, f, cells, blank: h("tr", "", `<td colspan="${COLS.length + EXTRA.length}"></td>`) };
    bodies.set(id, b);
    return b;
  }
  function row(r) {
    let x = rows.get(r.id);
    if (x) return x;
    const id = r.id, get = () => where(id)?.r, tr = h("tr"), f = {};
    for (const [k] of COLS) {
      const td = h("td", "cb-c-" + k);
      td.append((f[k] = field(get, k)));
      f[k].addEventListener("focus", () => pick(id));
      tr.append(td);
    }
    const at = h("td", "mark-at"), amp = h("td", "amp");
    tr.append(at, amp);
    tr.onclick = () => pick(id);
    x = { tr, f, at, amp };
    rows.set(id, x);
    return x;
  }

  // где жила подключена: место клеммы записано в клеммнике, остальное ищется на чертеже; оба конца в одной зоне — одна ссылка
  const links = linker(ctx, () => el.isConnected && !el.hidden && fill());
  function placesOf(c, r) {
    let out = [];
    for (const [tag, term] of [[r.fd, r.ft], [r.td, r.tt]]) {
      const b = deviceOf(ctx.p, tag), row = b?.fam === "T0" && ctx.p.strips?.find((s) => blockOf(ctx.p, s.tag) === b)?.rows.filter((q) => q.t === term && q.s);
      // клемм с одним номером несколько (PE) — та, к которой записан этот кабель
      const own = row?.length > 1 ? row.find((q) => c.no && [...list(q.cab), ...list(q.cin)].some((s) => parts(s)[0] === c.no)) : row?.[0];
      const a = own ? { x: own.x, y: own.y, view: "control", s: own.s } : b && links.one(b, b.attrs.TAG1, term);
      if (a && !out.some((q) => q.s === a.s)) out.push({ ...target(a, b), s: a.s });
    }
    // лист Volt — только когда на чертеже жилы нет
    if (out.some((q) => q.x != null)) out = out.filter((q) => q.x != null);
    return out;
  }
  function showLinks(x, c, r) {
    const l = placesOf(c, r), key = JSON.stringify(l);
    if (x.key === key) return;
    x.key = key;
    x.at.replaceChildren(...l.map((a) => {
      const b = h("button", "mark-link");
      b.textContent = a.s;
      b.onclick = (e) => {
        e.stopPropagation();
        pick(r.id);
        ctx.goto(a);
      };
      return b;
    }));
  }

  function fill() {
    const q = query.trim().toLowerCase(), all = cables(), live = new Set(all.flatMap((c) => [c.id, ...c.rows.map((r) => r.id)]));
    if (!live.has(cur)) cur = null;
    for (const m of [bodies, rows]) for (const [id, x] of m) if (!live.has(id)) {
      (x.tb || x.tr).remove();
      m.delete(id);
    }
    const bad = new Map();
    for (const { id, code } of check(all)) bad.set(id, [...(bad.get(id) || []), t(code)]);
    const put = (i, v, codes) => {
      if (i !== document.activeElement) i.value = v ?? "";
      i.title = v || "";
      i.placeholder = codes || "";
    };
    let n = 0, prev = table.tHead;
    for (const c of all) {
      const b = body(c), own = [c.no, c.type].join(" ").toLowerCase().includes(q);
      n += c.rows.length;
      if (b.f.no) put(b.f.no, c.no);
      put(b.f.type, c.type, t("cbNoType"));
      const seen = c.rows.filter((r) => own || ["core", ...ENDS].some((k) => (r[k] || "").toLowerCase().includes(q)));
      if (q && !seen.length && !own) {
        b.tb.remove();
        continue;
      }
      const trs = seen.map((r) => {
        const x = row(r), codes = bad.get(r.id);
        for (const [k] of COLS) put(x.f[k], r[k]);
        showLinks(x, c, r);
        text(x.amp, amps(ampCore(ctx.p, calcMod.results(), c, r)));
        x.tr.className = [cur === r.id ? "on" : "", codes ? "ts-bad" : ""].join(" ").trim();
        x.tr.title = codes?.join("; ") || "";
        return x.tr;
      });
      if (!trs.length) trs.push(b.blank);
      // номер и марка — одной ячейкой на все жилы; двигать только то, что стоит не на месте: иначе теряется курсор
      [...b.tb.rows].forEach((r) => !trs.includes(r) && r.remove());
      trs.forEach((r, i) => b.tb.rows[i] !== r && b.tb.insertBefore(r, b.tb.rows[i] || null));
      b.cells.forEach((td, i) => {
        td.rowSpan = trs.length;
        td.classList.toggle("on", cur === c.id);
        if (trs[0].cells[i] !== td) trs[0].insertBefore(td, trs[0].cells[i] || null);
      });
      if (prev.nextSibling !== b.tb) prev.after(b.tb);
      prev = b.tb;
    }
    table.querySelector(".strip-none")?.remove();
    if (prev === table.tHead) table.append(h("tbody", "strip-none", `<tr class="mark-empty"><td colspan="${widthList().length}" class="muted">${t(all.length ? "catalogEmpty" : "cbEmpty")}</td></tr>`));
    text(countEl, `${t("cbCables")} ${all.length} · ${t("cbCores")} ${n} · ${t("mkNotes")} ${[...bad.values()].flat().length}`);
    const w = cur && where(cur);
    buttons.cbDelete.classList.toggle("pale", !w);
    buttons.tsUp.classList.toggle("pale", !w || !(w.r ? w.i : all.indexOf(w.c)));
    buttons.tsDown.classList.toggle("pale", !w || (w.r ? w.i === w.c.rows.length - 1 : w.c === all.at(-1)));
  }

  // ---------- действия ----------
  const blockFor = (c) => c?.no && Object.values(ctx.p.blocks).find((b) => b.fam === "W0" && b.attrs.TAG1 === c.no);
  function pick(id) {
    if (cur === id) return;
    cur = id;
    const b = blockFor(where(id)?.c);
    ctx.select(b ? { type: "block", id: b.id } : { type: "project" });
  }
  function showDevice(blockId) {
    const c = cables().find((x) => blockFor(x)?.id === blockId);
    if (!c) return;
    if (where(cur)?.c !== c) cur = null;
    pick(cur || c.id);
    bodies.get(c.id)?.tb.scrollIntoView({ block: "nearest" });
  }
  function addCable() {
    const c = newCable("", "", [newCore()]), at = where(cur)?.c;
    cables().splice(at ? cables().indexOf(at) + 1 : cables().length, 0, c);
    findEl.value = query = "";
    cur = c.id;
    ctx.change();
    bodies.get(c.id).tb.scrollIntoView({ block: "nearest" });
    (bodies.get(c.id).f.no || bodies.get(c.id).f.type).focus();
  }
  function addCore() {
    const c = where(cur)?.c || cables().at(-1);
    if (!c) return addCable();
    const w = where(cur), at = w?.r ? w.i + 1 : c.rows.length, prev = c.rows[at - 1] || {};
    // шкаф и аппарат обычно те же, номер жилы — следующий
    const no = /^\d+$/.test(prev.core || "") ? String(+prev.core + 1) : "";
    const r = newCore({ core: c.rows.some((x) => x.core === no) ? "" : no });
    c.rows.splice(at, 0, r);
    findEl.value = query = "";
    cur = r.id;
    ctx.change();
    rows.get(r.id).f.core.focus();
    rows.get(r.id).tr.scrollIntoView({ block: "nearest" });
  }
  function removeSelected() {
    const w = cur && where(cur);
    if (!w) return;
    if (w.r) {
      w.c.rows.splice(w.i, 1);
      cur = (w.c.rows[w.i] || w.c.rows[w.i - 1] || w.c).id;
    } else {
      if (w.c.rows.length && !confirm(t("cbDrop"))) return;
      cables().splice(cables().indexOf(w.c), 1);
      cur = null;
    }
    ctx.change();
  }
  function shift(d) {
    const w = where(cur), l = w.r ? w.c.rows : cables(), i = w.r ? w.i : cables().indexOf(w.c);
    if (!l[i + d]) return;
    [l[i], l[i + d]] = [l[i + d], l[i]];
    ctx.change();
    (rows.get(cur)?.tr || bodies.get(cur)?.tb)?.scrollIntoView({ block: "nearest" });
  }

  // файл — той же формы, что таблица: две строки заголовка, номер и марка объединены на все жилы кабеля
  async function exportXls() {
    const p = ctx.p, all = cables();
    if (!all.length) return ctx.toast(t("cbEmpty"));
    const HEAD = HEADS(), n = HEAD.length;
    const out = [[t("tsCab"), ...(n > 1 ? [""] : []), t("cbFrom"), "", "", t("cbWire"), t("cbTo"), "", "", t("amp")], [...HEAD.map((x) => x[1]), ...COLS.map(([k, x]) => (k === "core" ? "cbCore" : x))].map(t).concat("")];
    const merges = [...(n > 1 ? [[0, 0, 0, 1]] : []), [0, 0, n, n + 2], [0, 0, n + 4, n + 6], [0, 1, n + 7, n + 7]];
    for (const c of all) {
      const from = out.length, l = c.rows.length ? c.rows : [newCore()];
      l.forEach((r, i) => out.push([...HEAD.map(([k]) => (i ? "" : c[k])), ...COLS.map(([k]) => r[k]), amps(ampCore(p, calcMod.results(), c, r))]));
      if (l.length > 1) merges.push(...HEAD.map((_, i) => [from, out.length - 1, i, i]));
    }
    const widths = out[0].map((_, i) => Math.min(40, Math.max(8, ...out.slice(1).map((r) => String(r[i] ?? "").length + 2))));
    if (await saveXls(`${p.number} ${p.name} - ${t("cables")}`, writeXls(out, t("cables"), widths, { merges, head: 2 }))) ctx.toast(`${t("cbSaved")}: ${all.length}`);
  }

  function render() {
    if (!ctx.p) return (el.innerHTML = built = "");
    const key = ctx.p.id + getLang() + numbers();
    if (built !== key) {
      if (!built.startsWith(ctx.p.id)) cur = null;
      built = key;
      links.clear();
      build();
    }
    fill();
  }
  function side(title, body, tools) {
    calcMod.side(title, body, tools);
    tools.innerHTML = "";
  }
  return { render, side, removeSelected, showDevice, place() {}, startDrag() {} };
}
