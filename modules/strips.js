// Клеммник — таблица клемм по клеммникам: слева то, что внутри щита, справа жила, кабель и куда он идёт.
// Всё правится на месте; кружок у номера — перемычка на следующую клемму. «Ссылка» открывает клемму на чертеже в другом окне.
import { t, getLang } from "../core/i18n.js";
import { UI } from "../core/symbols.js";
import { newRow, newStrip, check, collect, blockOf } from "../core/strips.js";
import { writeXls } from "../core/xls.js";

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const text = (e, s) => e.textContent !== s && (e.textContent = s);
const COLS = [["in", "tsIn", 230], ["wire", "tsWire", 64], ["t", "tsTerm", 84], ["core", "tsCore", 60], ["cab", "tsCab", 260], ["to", "tsTo", 200], ["at", "tsPlace", 64], ["note", "tsNote", 0]];
const FIELDS = ["in", "wire", "t", "core", "cab", "to", "note"];

export function createStrips(ctx, el, calcMod) {
  let built = "", cur = null, query = "", wrap, table, findEl, countEl, buttons = {};
  const bodies = new Map(), rows = new Map(); // id клеммника → tbody с заголовком, id клеммы → строка
  const strips = () => (ctx.p.strips ||= []);
  const where = (id) => {
    for (const s of strips()) {
      const i = s.rows.findIndex((r) => r.id === id);
      if (i >= 0) return { s, i, r: s.rows[i] };
    }
    const s = strips().find((x) => x.id === id);
    return s ? { s, i: -1, r: null } : null;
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
    findEl = Object.assign(h("input", "inp wide"), { type: "search", placeholder: t("tsFind"), value: query });
    findEl.oninput = () => {
      query = findEl.value;
      fill();
    };
    countEl = h("span", "muted mark-count");
    bar.append(findEl, countEl);
    btn("strips", "tsAddStrip", addStrip);
    btn("plus", "tsAdd", addRow);
    btn("trash", "tsDelete", removeSelected);
    btn("up", "tsUp", () => shift(-1));
    btn("down", "tsDown", () => shift(1));
    btn("fromProjects", "tsCollect", () => {
      const n = collect(ctx.p);
      if (n) ctx.change();
      ctx.toast(n ? `${t("tsAdded")}: ${n}` : t("libNone"));
    });
    const out = h("button", "tbtn", `${UI.save}<span>${t("mkExport")}</span>`);
    out.onclick = exportXls;
    bar.append(out);
    wrap = h("div", "cat-wrap");
    table = h("table", "cat-table mark-table strip-table");
    table.innerHTML = `<colgroup>${COLS.map(([, , w]) => `<col${w ? ` style="width:${w}px"` : ""}>`).join("")}</colgroup><thead><tr>${COLS.map(([, k]) => `<th>${t(k)}</th>`).join("")}</tr></thead>`;
    table.style.minWidth = COLS.reduce((s, c) => s + (c[2] || 180), 0) + "px";
    wrap.append(table);
    main.append(bar, wrap);
    el.append(main);
  }

  // поле ячейки: правка сразу в проект, Enter и стрелки — та же ячейка соседней клеммы
  function field(get, key, cls) {
    const i = h("input", "inp " + (cls || ""));
    i.spellcheck = false;
    i.onchange = () => {
      const o = get();
      if (!o || o[key] === i.value.trim()) return;
      o[key] = i.value.trim();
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
      const all = [...table.querySelectorAll("." + i.dataset.k)], to = all[all.indexOf(i) + d];
      if (to) to.focus();
      else i.blur();
    };
    i.dataset.k = "ts-" + key;
    i.classList.add("ts-" + key);
    return i;
  }

  function body(s) {
    let b = bodies.get(s.id);
    if (b) return b;
    const id = s.id, get = () => strips().find((x) => x.id === id);
    const tb = h("tbody"), tr = h("tr", "strip-head"), td = h("td");
    td.colSpan = COLS.length;
    const name = field(get, "tag"), info = h("span", "muted");
    name.title = t("tsName");
    name.addEventListener("focus", () => pick(id));
    td.append(name, info);
    tr.append(td);
    tr.onclick = () => pick(id);
    tb.append(tr);
    b = { tb, tr, name, info };
    bodies.set(id, b);
    return b;
  }
  function row(r) {
    let x = rows.get(r.id);
    if (x) return x;
    const id = r.id, get = () => where(id)?.r, tr = h("tr"), f = {}, cells = {};
    for (const [k] of COLS) {
      const td = h("td", "ts-c-" + k);
      cells[k] = td;
      if (FIELDS.includes(k)) {
        td.append((f[k] = field(get, k)));
        f[k].addEventListener("focus", () => pick(id));
      }
      tr.append(td);
    }
    const jump = h("button", "ts-jump");
    jump.title = t("tsJump");
    jump.onclick = () => {
      const o = get();
      o.j = !o.j;
      ctx.change();
    };
    cells.t.append(jump);
    const link = h("button", "mark-link");
    link.onclick = (e) => {
      e.stopPropagation();
      const w = where(id);
      pick(id);
      ctx.goto({ x: w.r.x, y: w.r.y, view: "control", id: blockOf(ctx.p, w.s.tag)?.id });
    };
    cells.at.append(link);
    tr.onclick = () => pick(id);
    x = { tr, f, cells, jump, link };
    rows.set(id, x);
    return x;
  }

  function fill() {
    const q = query.trim().toLowerCase(), all = strips(), live = new Set(all.flatMap((s) => [s.id, ...s.rows.map((r) => r.id)]));
    if (!live.has(cur)) cur = null;
    for (const m of [bodies, rows]) for (const [id, x] of m) if (!live.has(id)) {
      (x.tb || x.tr).remove();
      m.delete(id);
    }
    let n = 0, bad = 0, prev = table.tHead;
    for (const s of all) {
      const b = body(s), dev = blockOf(ctx.p, s.tag), list = check(s), a = dev?.attrs || {};
      if (b.name !== document.activeElement) b.name.value = s.tag;
      text(b.info, [a.LOC && "+" + a.LOC, a.DESC1, a.MFG, a.CAT, `${s.rows.length} ${t("tsCount")}`].filter(Boolean).join(" · "));
      b.tr.classList.toggle("on", cur === s.id);
      n += s.rows.length;
      bad += list.length;
      const hit = (r) => !q || [s.tag, `${s.tag}:${r.t}`, ...FIELDS.map((k) => r[k])].join(" ").toLowerCase().includes(q);
      let last = b.tr, seen = 0;
      s.rows.forEach((r, i) => {
        const x = row(r), codes = list.filter((c) => c.row === r.id).map((c) => t(c.code));
        for (const k of FIELDS) {
          if (x.f[k] !== document.activeElement) x.f[k].value = r[k] ?? "";
          x.f[k].title = r[k] || "";
        }
        const up = !!s.rows[i - 1]?.j;
        x.jump.className = "ts-jump" + (r.j || up ? " on" : "") + (r.j ? " next" : "") + (up ? " prev" : "");
        text(x.link, r.s || "");
        x.f.note.placeholder = codes.join("; ");
        x.tr.className = [cur === r.id ? "on" : "", codes.length ? "ts-bad" : "", !r.cab && !r.core && !r.to ? "ts-inner" : ""].join(" ").trim();
        x.tr.title = codes.join("; ");
        if (!hit(r)) return x.tr.remove();
        seen++;
        if (last.nextSibling !== x.tr) last.after(x.tr);
        last = x.tr;
      });
      if (q && !seen) {
        b.tb.remove();
        continue;
      }
      if (prev.nextSibling !== b.tb) prev.after(b.tb);
      prev = b.tb;
    }
    table.querySelector(".strip-none")?.remove();
    if (prev === table.tHead) table.append(h("tbody", "strip-none", `<tr class="mark-empty"><td colspan="${COLS.length}" class="muted">${t(all.length ? "catalogEmpty" : "tsEmptyList")}</td></tr>`));
    text(countEl, `${t("tsStrips")} ${all.length} · ${t("tsCount")} ${n} · ${t("mkNotes")} ${bad}`);
    const w = cur && where(cur);
    buttons.tsDelete.classList.toggle("pale", !w);
    buttons.tsUp.classList.toggle("pale", !w || !(w.r ? w.i : all.indexOf(w.s)));
    buttons.tsDown.classList.toggle("pale", !w || (w.r ? w.i === w.s.rows.length - 1 : w.s === all.at(-1)));
  }

  // ---------- действия ----------
  function pick(id) {
    if (cur === id) return;
    cur = id;
    const b = blockOf(ctx.p, where(id)?.s.tag);
    ctx.select(b ? { type: "block", id: b.id } : { type: "project" });
  }
  const reveal = (id) => (rows.get(id)?.tr || bodies.get(id)?.tr)?.scrollIntoView({ block: "nearest" });
  function showDevice(blockId) {
    const s = strips().find((x) => blockOf(ctx.p, x.tag)?.id === blockId);
    if (!s) return;
    if (where(cur)?.s !== s) cur = null;
    pick(cur || s.id);
    bodies.get(s.id)?.tr.scrollIntoView({ block: "start" });
  }
  function addStrip() {
    const nums = strips().map((s) => +(s.tag.match(/^-?X(\d+)$/i)?.[1] || 0));
    const s = newStrip("X" + (Math.max(0, ...nums) + 1), [newRow({ t: "1" })]), at = where(cur)?.s;
    strips().splice(at ? strips().indexOf(at) + 1 : strips().length, 0, s);
    findEl.value = query = "";
    cur = s.id;
    ctx.change();
    reveal(s.rows[0].id);
    bodies.get(s.id).name.select();
  }
  function addRow() {
    const w = (cur && where(cur)) || (strips().length ? { s: strips().at(-1), i: strips().at(-1).rows.length - 1 } : null);
    if (!w) return addStrip();
    // следующий номер — за выбранной клеммой, если он ещё свободен
    const at = w.i < 0 ? w.s.rows.length : w.i + 1, prev = w.s.rows[at - 1]?.t, no = /^\d+$/.test(prev || "") ? String(+prev + 1) : "";
    const r = newRow({ t: w.s.rows.some((x) => x.t === no) ? "" : no || (at ? "" : "1") });
    w.s.rows.splice(at, 0, r);
    findEl.value = query = "";
    cur = r.id;
    ctx.change();
    rows.get(r.id).f.t.focus();
    reveal(r.id);
  }
  function removeSelected() {
    const w = cur && where(cur);
    if (!w) return;
    if (w.r) {
      w.s.rows.splice(w.i, 1);
      cur = (w.s.rows[w.i] || w.s.rows[w.i - 1] || w.s).id;
    } else {
      if (w.s.rows.length && !confirm(t("tsDropStrip"))) return;
      strips().splice(strips().indexOf(w.s), 1);
      cur = null;
    }
    ctx.change();
  }
  function shift(d) {
    const w = where(cur), l = w.r ? w.s.rows : strips(), i = w.r ? w.i : strips().indexOf(w.s);
    if (!l[i + d]) return;
    [l[i], l[i + d]] = [l[i + d], l[i]];
    ctx.change();
    reveal(cur);
  }

  async function exportXls() {
    const p = ctx.p, n = strips().reduce((s, x) => s + x.rows.length, 0);
    if (!n) return ctx.toast(t("tsEmptyList"));
    const head = [t("strips"), t("tsTerm"), t("tsIn"), t("tsWire"), "", t("tsCore"), t("tsCab"), t("tsTo"), t("tsNote")];
    const out = [head, ...strips().flatMap((s) => s.rows.map((r) => [s.tag, r.t, r.in, r.wire, r.j ? "┐" : "", r.core, r.cab, r.to, r.note]))];
    const widths = head.map((_, i) => Math.min(48, Math.max(6, ...out.map((r) => String(r[i] ?? "").length + 2))));
    const name = `${p.number} ${p.name} - ${t("strips")}`.replace(/[\\/:*?"<>|]+/g, "_") + ".xls";
    const file = new Blob([writeXls(out, t("strips"), widths)], { type: "application/vnd.ms-excel" });
    if (window.showSaveFilePicker) {
      try {
        const f = await showSaveFilePicker({ suggestedName: name, types: [{ description: "Excel 97–2003", accept: { "application/vnd.ms-excel": [".xls"] } }] });
        const w = await f.createWritable();
        await w.write(file);
        await w.close();
        return ctx.toast(`${t("tsSaved")}: ${n}`);
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
    a.click();
    URL.revokeObjectURL(a.href);
    ctx.toast(`${t("tsSaved")}: ${n}`);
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
  function side(title, body, tools) {
    if (ctx.sel.type === "block" && ctx.p.blocks[ctx.sel.id]) calcMod.side(title, body, tools);
    else {
      title.innerHTML = `${UI.strips}<span>${t("strips")}</span>`;
      body.innerHTML = "";
    }
    tools.innerHTML = "";
  }
  return { render, side, removeSelected, showDevice, place() {}, startDrag() {} };
}
