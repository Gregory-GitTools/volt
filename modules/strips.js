// Клеммные листы — таблица клемм по клеммникам: клемма посередине, стороны равноправны — у каждой кабель, жила и подключение
// (клеммник бывает транзитным). Всё правится на месте; перемычки — два ряда, проводятся зажатой мышью. «Ссылка» открывает клемму на чертеже.
import { t, getLang } from "../core/i18n.js";
import { UI } from "../core/symbols.js";
import { newRow, newStrip, check, collect, blockOf, typesOf, withTypes, swap, join, jumpAt, JUMPS } from "../core/strips.js";
import { writeXls, saveXls } from "../core/xls.js";
import { linker, target } from "../core/links.js";
import { ampRow } from "../core/amps.js";

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const text = (e, s) => e.textContent !== s && (e.textContent = s);
const COLS = [["cin", "tsCab", 170], ["kin", "tsCore", 64], ["in", "tsEnd", 210], ["t", "tsTerm", 70], ["j1", "tsJ1", 42], ["j2", "tsJ2", 42],
  ["to", "tsEnd", 210], ["core", "tsCore", 64], ["cab", "tsCab", 170], ["at", "tsPlace", 110], ["amp", "amp", 60], ["note", "tsNote", 0]];
const FIELDS = ["cin", "kin", "in", "t", "to", "core", "cab", "note"], CABS = ["cin", "cab"];
const amps = (v) => (v ? v.toLocaleString(getLang(), { maximumFractionDigits: 1 }) : "");
const numbers = () => localStorage.getItem("volt-cable-no") === "1"; // номера кабелей — только если нужны
const seen = (r, k) => (CABS.includes(k) && !numbers() ? typesOf(r[k]) : r[k] || "");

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
    btn("swap", "tsSwap", () => {
      const w = where(cur);
      for (const r of w.r ? [w.r] : w.s.rows) swap(r);
      ctx.change();
    });
    btn("fromProjects", "tsCollect", () => {
      const n = collect(ctx.p);
      if (n) ctx.change();
      ctx.toast(n ? `${t("tsAdded")}: ${n}` : t("libNone"));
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
    wrap = h("div", "cat-wrap");
    table = h("table", "cat-table mark-table strip-table");
    const top = [[t("tsLeft"), 3], ["", 1], [t("tsJumps"), 2], [t("tsRight"), 3], ["", 3]];
    table.innerHTML = `<colgroup>${COLS.map(([, , w]) => `<col${w ? ` style="width:${w}px"` : ""}>`).join("")}</colgroup><thead><tr>${top.map(([s, n]) => `<th colspan="${n}">${s}</th>`).join("")}</tr><tr>${COLS.map(([, k]) => `<th>${t(k)}</th>`).join("")}</tr></thead>`;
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
      if (!o || seen(o, key) === i.value.trim()) return;
      o[key] = CABS.includes(key) && !numbers() ? withTypes(o[key], i.value) : i.value.trim();
      ctx.change();
    };
    i.onkeydown = (e) => {
      if (e.key === "Escape") {
        i.value = get() ? (key === "tag" ? get().tag : seen(get(), key)) : "";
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
    for (const k of JUMPS) cells[k].onpointerdown = (e) => paint(e, id, k);
    const link = h("button", "mark-link");
    link.onclick = (e) => {
      e.stopPropagation();
      const w = where(id), a = placeOf(w.s, w.r);
      pick(id);
      if (a) ctx.goto(target(a, blockOf(ctx.p, w.s.tag)));
    };
    cells.at.append(link);
    tr.onclick = () => pick(id);
    x = { tr, f, cells, link };
    rows.set(id, x);
    return x;
  }

  function drawJumps(s) {
    for (const k of JUMPS) jumpAt(s.rows, k).forEach((j, i) => {
      const td = rows.get(s.rows[i].id)?.cells[k];
      if (td) td.className = ["ts-jump", ...Object.keys(j).filter((q) => j[q])].join(" ");
    });
  }
  // перемычка: провести зажатой мышью по клеммам — соединить их; начать с точки — снять; один щелчок — добавить клемму к перемычке
  // выше, даже через клемму. Пока ведут, всё считается заново от того, что было, — назад тоже можно; отмена — одним шагом
  function paint(e, id, k) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (table.contains(document.activeElement)) document.activeElement.blur();
    const s = where(id).s, a = s.rows.findIndex((r) => r.id === id), off = !!s.rows[a][k], was = s.rows.map((r) => r[k]);
    const wrap = table.parentNode;
    let b = -1, y = e.clientY;
    const step = () => {
      const box = wrap.getBoundingClientRect(), top = box.top + table.tHead.offsetHeight;
      if (y < top + 8) wrap.scrollTop -= 14;
      else if (y > box.bottom - 14) wrap.scrollTop += 14;
      // строки, скрытые поиском, пропускаются
      let to = a, best = Infinity;
      s.rows.forEach((r, i) => {
        const q = rows.get(r.id).tr;
        if (!q.isConnected) return;
        const c = q.getBoundingClientRect(), d = y < c.top ? c.top - y : y > c.bottom ? y - c.bottom : 0;
        if (d < best) [to, best] = [i, d];
      });
      if (to === b) return;
      b = to;
      s.rows.forEach((r, i) => (was[i] ? (r[k] = was[i]) : delete r[k]));
      join(s.rows, k, a, b, off);
      drawJumps(s);
    };
    const move = (m) => {
      y = m.clientY;
      step();
    };
    const end = () => {
      clearInterval(timer);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      ctx.change();
    };
    step();
    const timer = setInterval(step, 40);
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  }

  // место клеммы: записанное при сборе с чертежа, иначе ищется на нём
  const links = linker(ctx, () => el.isConnected && !el.hidden && fill());
  const placeOf = (s, r) => (r.s ? { x: r.x, y: r.y, view: "control", s: r.s } : r.t && links.one(blockOf(ctx.p, s.tag), s.tag, r.t));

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
      let last = b.tr, shownRows = 0;
      for (const r of s.rows) row(r);
      drawJumps(s);
      s.rows.forEach((r) => {
        const x = row(r), codes = list.filter((c) => c.row === r.id).map((c) => t(c.code));
        for (const k of FIELDS) {
          if (x.f[k] !== document.activeElement) x.f[k].value = seen(r, k);
          x.f[k].title = seen(r, k);
          // кабель есть, а марки у него нет
          if (CABS.includes(k)) x.f[k].placeholder = r[k] && !seen(r, k) ? t("cbNoType") : "";
        }
        text(x.link, placeOf(s, r)?.s || "");
        text(x.cells.amp, amps(ampRow(ctx.p, calcMod.results(), s, r)));
        x.f.note.placeholder = codes.join("; ");
        x.tr.className = [cur === r.id ? "on" : "", codes.length ? "ts-bad" : "", !r.cab && !r.cin ? "ts-inner" : ""].join(" ").trim();
        x.tr.title = codes.join("; ");
        if (!hit(r)) return x.tr.remove();
        shownRows++;
        if (last.nextSibling !== x.tr) last.after(x.tr);
        last = x.tr;
      });
      if (q && !shownRows) {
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
    buttons.tsSwap.classList.toggle("pale", !w);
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
    const mark = (j) => (j.dot ? "●" : j.thru ? "│" : "");
    const out = [[t("strips"), t("tsLeft"), "", "", t("tsTerm"), t("tsJumps"), "", t("tsRight"), "", "", t("amp"), t("tsNote")], ["", ...COLS.filter(([k]) => k !== "at").map(([k, n]) => (["t", "amp", "note"].includes(k) ? "" : t(n)))]];
    const head = out[1], merges = [[0, 1, 0, 0], [0, 0, 1, 3], [0, 1, 4, 4], [0, 0, 5, 6], [0, 0, 7, 9], [0, 1, 10, 10], [0, 1, 11, 11]];
    for (const s of strips()) {
      const from = out.length, [a, b] = JUMPS.map((k) => jumpAt(s.rows, k));
      s.rows.forEach((r, i) => out.push([i ? "" : s.tag, seen(r, "cin"), r.kin, r.in, r.t, mark(a[i]), mark(b[i]), r.to, r.core, seen(r, "cab"), amps(ampRow(p, calcMod.results(), s, r)), r.note]));
      if (s.rows.length > 1) merges.push([from, out.length - 1, 0, 0]);
    }
    const widths = head.map((_, i) => Math.min(48, Math.max(4, ...out.slice(1).map((r) => String(r[i] ?? "").length + 2))));
    if (await saveXls(`${p.number} ${p.name} - ${t("strips")}`, writeXls(out, t("strips"), widths, { merges, head: 2 }))) ctx.toast(`${t("tsSaved")}: ${n}`);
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
