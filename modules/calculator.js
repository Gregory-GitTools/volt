// Калькулятор: поле со слоями и ветками, перетаскивание блоков, карточки левой панели, перечень аппаратуры.
// Провода не трассируются: каждый блок соединяется вертикальной линией с тем, что его питает (core/calc.js).
// Калькулятор всегда в линейном виде: одна линия на присоединение; все фазы — на своих листах (modules/control.js).
import { FAMILIES, PALETTE, ACCESSORIES, HEADER_FAMILIES, TIE_FAMILIES, ATTRS, famName, attrName, shown } from "../core/families.js";
import { termList, termOf } from "../core/terms.js";
import * as M from "../core/model.js";
import { loads, above } from "../core/calc.js";
import { framesSvg, placeOf } from "../core/frames.js";
import { localize, settle } from "../core/locate.js";
import { small, icon, UI } from "../core/symbols.js";
import { t, getLang } from "../core/i18n.js";
import * as store from "../core/store.js";
import * as COMP from "../core/components.js";
import * as SPEC from "../core/spec.js";
import * as lib from "../core/library.js";
import { limit, grip } from "../core/heights.js";

const NAME_W = 94; // слева — имена точек; то же, что --name-w в style.css
// ось провода (WX) — справа в столбце, обозначение и параметры аппарата — слева от него; HEAD_H — полоса заголовка слоя
const COL_W = 150, ROW_H = 84, WX = 104, HEAD_H = 26;
const PERWIRE = ["T0", "CB", "DS"]; // на точке — свой знак на каждом проводе, без линий шины
const LOW = "#e53935"; // провода ниже 230 В
const SMALL_TOP = 16;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fmt = (v, d = 1) => (v == null || isNaN(v) ? "—" : (+v).toLocaleString(getLang(), { maximumFractionDigits: d }));
const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};

export function createCalculator(ctx, el) {
  let calc = { g: { up: {}, down: {} }, res: {} };
  let geo = null;
  let calcBox = null; // блок расчёта в карточке — обновляется без перерисовки панели

  const p = () => ctx.p;
  const fam = (b) => FAMILIES[b.fam] || {};
  const tagOf = (b) => (b.of && p().blocks[b.of] ? p().blocks[b.of].attrs.TAG1 : b.attrs.TAG1) || "";
  const colX = (c) => NAME_W + c * COL_W;

  // нажатие мимо блоков и клеток — выбор снимается
  el.addEventListener("click", (e) => {
    if (!p() || ctx.sel.type === "project") return;
    if (e.target.closest(".cell, .block, .seg, .tie, .joint, .lname, .proj-row, .hit")) return;
    ctx.select({ type: "project" });
  });

  // ---------- геометрия ----------
  // пустые области вокруг схемы: ряд сверху, столбец справа, слой снизу — появляются с первым аппаратом
  const hasBlocks = (pr) => Object.values(pr.blocks).some((b) => !b.head);
  function layout(pr) {
    const rows = [];
    const margin = hasBlocks(pr);
    let y = margin ? ROW_H + 6 + HEAD_H : 0;
    pr.layers.forEach((l, li) => {
      const head = M.hasHead(pr, l) ? HEAD_H : 0; // над верхним рядом слоя — только если там шина или аппарат
      rows.push({ l, y, cy: y + head, hgt: ROW_H, bus: y + head / 2 });
      y += head + ROW_H + 6;
    });
    return { rows, h: y, margin, strip: y, bottom: y + HEAD_H, end: margin ? y + HEAD_H + ROW_H : y };
  }

  // где у блока вход и выход провода
  function ends(b) {
    const pr = p();
    const li = M.layerIndex(pr, b.layer);
    const r = geo.rows[li];
    if (!r) return null;
    if (b.head || b.tie) return { top: r.bus, bot: r.bus };
    return { top: r.cy + SMALL_TOP, bot: r.cy + SMALL_TOP + 48 };
  }

  // цвет провода: ниже 230 В — красный; base — свой цвет провода или того, что питает
  const tone = (U, base) => (U > 0 && U < 230 ? LOW : base);

  // цвет провода: свой COLOR или цвет того, что питает
  function colorOf(id, seen = new Set()) {
    const b = p().blocks[id];
    if (!b || seen.has(id)) return "";
    if (b.attrs.COLOR) return b.attrs.COLOR;
    seen.add(id);
    for (const f of calc.g.up[id] || []) {
      const c = colorOf(f, seen);
      if (c) return c;
    }
    return "";
  }

  // ---------- поле ----------
  function render() {
    el.innerHTML = "";
    const pr = p();
    if (!pr) return;
    calc = loads(pr);
    geo = layout(pr);
    const W = colX(pr.cols + (geo.margin ? 1 : 0));
    const H = geo.end + 6;
    const grid = h("div", "grid");
    grid.style.width = W + "px";
    grid.style.height = H + "px";

    const wires = [], hits = [], marks = new Map(); // marks — знаки поверх линий: точки подключения, клеммы, автоматы на точке
    const line = (x1, y1, x2, y2, color, extra = "") =>
      wires.push(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color || "var(--wire)"}" stroke-width="1.2" fill="none" ${extra}/>`);
    // знак точки t0 на проводе в (x, y): клемма — кружок, автомат и разъединитель — свой символ, шина — точка подключения
    const mark = (t0, x, y, color) => {
      if (!t0.head || t0.conn !== "bus") return;
      const c = color || "var(--wire)";
      let m;
      if (t0.fam === "T0") m = `<circle cx="${x}" cy="${y}" r="3" fill="var(--soft)" stroke="${c}" stroke-width="1.2"/>`;
      else if (PERWIRE.includes(t0.fam)) {
        const hh = 20, ww = hh / 2;
        m = `<rect x="${x - 3}" y="${y - hh / 2}" width="6" height="${hh}" fill="var(--soft)"/>` +
          small(t0).replace('class="sym"', `x="${x - ww / 2}" y="${y - hh / 2}" style="color:${c}"`).replace('width="24" height="48"', `width="${ww}" height="${hh}"`);
      } else m = `<circle cx="${x}" cy="${y}" r="3" fill="${c}"/>`;
      marks.set(x + "," + y, m);
    };
    // вертикальный провод от u (выше) к b (ниже) в столбце c; ключ провода в pr.wires — «u>b»
    const link = (u, b, c) => {
      const key = u.id + ">" + b.id;
      const w = pr.wires?.[key] || {};
      const on = ctx.sel.type === "wire" && ctx.sel.id === key;
      const U = calc.res[u.id]?.U ?? calc.res[b.id]?.U;
      const color = on ? "var(--accent)" : w.COLOR || tone(U, colorOf(u.id));
      const x = colX(c) + WX;
      const lo = ends(u).bot, hi = ends(b).top;
      line(x, lo, x, hi, color, on ? 'stroke-width="2"' : "");
      mark(u, x, lo, color);
      mark(b, x, hi, color);
      if (hi - lo < 6) return;
      const label = [w.WIRENO, w.SEC ? w.SEC + " mm²" : ""].filter(Boolean).join(" ");
      if (label) wires.push(`<text x="${x - 5}" y="${(lo + hi) / 2 + 3}" text-anchor="end">${esc(label)}</text>`);
      hits.push(`<rect class="hit${on ? " on" : ""}" data-w="${key}" x="${x - 6}" y="${lo + 3}" width="12" height="${hi - lo - 4}" rx="3"/>`);
    };

    pr.layers.forEach((l, li) => {
      const r = geo.rows[li];
      const sel = ctx.sel;
      // имя слоя
      const name = h("div", "lname" + (sel.type === "layer" && sel.id === l.id ? " on" : ""));
      name.style.top = r.y + "px";
      name.style.height = HEAD_H + "px";
      name.style.width = NAME_W - 8 + "px";
      name.innerHTML = `<span>${esc(M.layerName(pr, l, t("layer")) || t("inputs"))}</span>`;
      const headed = M.hasHead(pr, l);
      if (!headed) name.style.top = r.cy + "px";
      name.onclick = () => li && ctx.select({ type: "layer", id: l.id });
      grid.append(name);

      // участки заголовка (у верхнего ряда — простой провод, его не рисуем)
      for (const s of headed ? l.segs : []) {
        const b = pr.blocks[s.id];
        const bus = b.conn === "bus";
        const multi = bus && PERWIRE.includes(b.fam);
        const seg = h("div", "seg" + (bus ? "" : " direct") + (multi ? " multi" : "") + (sel.type === "block" && sel.id === s.id ? " on" : ""));
        seg.style.left = colX(s.from) + 4 + "px";
        seg.style.top = r.y + "px";
        seg.style.height = HEAD_H + "px";
        seg.style.width = (s.to - s.from + 1) * COL_W - 8 + "px";
        seg.dataset.seg = s.id;
        const label = bus || b.fam !== "BUS" ? `${tagOf(b)} ${famName(b.fam, getLang())}${b.attrs.IN ? " " + b.attrs.IN + " A" : ""}${b.fam === "BB" ? " " + busPol(b.attrs) : ""}` : "";
        seg.innerHTML = `<div class="bar"${bus && colorOf(s.id) ? ` style="background:${colorOf(s.id)}"` : ""}></div>${label ? `<div class="lab">${esc(label)}</div>` : ""}`;
        seg.dataset.id = s.id;
        seg.onclick = () => ctx.select({ type: "block", id: s.id });
        grid.append(seg);
        // провода к участку-шине сверху
        if (bus && li > 0) {
          for (let c = s.from; c <= s.to; c++) {
            const f = above(pr, li - 1, c, true)[0];
            if (f) link(pr.blocks[f], b, c);
          }
        }
      }
      // швы точки: наведение — «×», нажатие — выделить место; точка здесь замкнута,
      // пока сюда не поставят секционный аппарат (провод — снова замкнуть)
      for (let c = 1; headed && c < pr.cols; c++) {
        if (l.ties.some((x) => x.at === c)) continue;
        const on = sel.type === "gap" && sel.layer === l.id && sel.at === c;
        const j = h("div", "joint" + (on ? " on" : ""), on ? "" : "×");
        j.style.left = colX(c) - 12 + "px";
        j.style.top = r.y + "px";
        j.style.height = HEAD_H + "px";
        j.dataset.li = li;
        j.dataset.at = c;
        j.onclick = () => ctx.select({ type: "gap", layer: l.id, at: c });
        grid.append(j);
      }
      // секционные аппараты
      for (const tie of headed ? l.ties : []) {
        const b = pr.blocks[tie.id];
        const d = h("div", "tie" + (sel.type === "block" && sel.id === tie.id ? " on" : ""), small(b).replace('width="24" height="48"', 'width="13" height="26"'));
        d.style.left = colX(tie.at) + "px";
        d.style.top = r.bus - 15 + "px";
        d.onclick = () => ctx.select({ type: "block", id: tie.id });
        grid.append(d);
      }

      // клетки
      for (let c = 0; c < pr.cols + (geo.margin ? 1 : 0); c++) {
        const cell = h("div", "cell");
        cell.style.left = colX(c) + "px";
        cell.style.top = r.cy + "px";
        cell.style.width = COL_W + "px";
        cell.style.height = r.hgt + "px";
        cell.dataset.li = li;
        cell.dataset.col = c;
        const b = M.cellBlock(pr, li, c);
        if (b) cell.append(blockEl(b));
        else {
          cell.classList.add("empty");
          if (sel.type === "cell" && sel.layer === l.id && sel.col === c) cell.classList.add("on");
          cell.onclick = () => ctx.select({ type: "cell", layer: l.id, col: c });
        }
        grid.append(cell);
      }
    });

    // провода от блоков в клетках к тому, что их питает
    for (const b of Object.values(pr.blocks)) {
      if (b.head || b.tie || b.owner || b.col == null) continue;
      const e = ends(b);
      if (!e) continue;
      for (const f of calc.g.up[b.id] || []) link(pr.blocks[f], b, b.col);
    }

    // рамки щитов: ряд слоя li — 2·li + 1, ряд его точки — 2·li
    const framed = [];
    pr.layers.forEach((l, li) => {
      for (const s of l.segs) if (pr.blocks[s.id].conn === "bus") framed.push({ r: 2 * li, c: s.from, w: s.to - s.from + 1, loc: placeOf(pr, calc.g, s.id) });
      for (let c = 0; c < pr.cols; c++) {
        const b = M.cellBlock(pr, li, c);
        if (b) framed.push({ r: 2 * li + 1, c, loc: placeOf(pr, calc.g, b.id) });
      }
    });
    const rowY = (r) => (r >= 2 * geo.rows.length ? geo.h : r % 2 ? geo.rows[(r - 1) / 2].cy : geo.rows[r / 2].y);
    const svg = `<svg class="wires" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${framesSvg(framed, colX, rowY)}${wires.join("")}${[...marks.values()].join("")}</svg>`;
    grid.insertAdjacentHTML("afterbegin", svg);

    // пустые ряды сверху и снизу: поставить сюда — значит добавить слой
    if (geo.margin) {
      const edge = (where, li, y) => {
        for (let c = 0; c <= pr.cols; c++) {
          const cell = h("div", "cell empty" + (ctx.sel.type === "cell" && ctx.sel.layer === where && ctx.sel.col === c ? " on" : ""));
          cell.style.left = colX(c) + "px";
          cell.style.top = y + "px";
          cell.style.width = COL_W + "px";
          cell.style.height = ROW_H + "px";
          cell.dataset.li = li;
          cell.dataset.col = c;
          cell.onclick = () => ctx.select({ type: "cell", layer: where, col: c });
          grid.append(cell);
        }
      };
      edge("top", -1, 0);
      edge("bottom", pr.layers.length, geo.bottom);
      // точка под последним рядом — видна сразу, становится настоящей, когда ниже ставят аппарат
      const name = h("div", "lname pale", `<span>${esc(t("layer"))} ${pr.layers.length + (M.hasHead(pr, pr.layers[0]) ? 1 : 0)}</span>`);
      name.style.top = geo.strip + "px";
      name.style.height = HEAD_H + "px";
      name.style.width = NAME_W - 8 + "px";
      const bar = h("div", "seg direct", '<div class="bar"></div>');
      bar.style.left = colX(0) + 4 + "px";
      bar.style.top = geo.strip + "px";
      bar.style.width = pr.cols * COL_W - 8 + "px";
      bar.style.pointerEvents = "none";
      grid.append(name, bar);
    }
    grid.insertAdjacentHTML("beforeend", `<svg class="hits" width="${W}" height="${H}">${hits.join("")}</svg>`);
    grid.lastChild.onclick = (e) => e.target.dataset?.w && ctx.select({ type: "wire", id: e.target.dataset.w });
    el.append(h("div", "fold-row"), projectHead(pr), grid); // пустая строка на уровне строки поиска
  }

  function blockEl(b) {
    const sel = ctx.sel;
    const d = h("div", "block" + (sel.type === "block" && sel.id === b.id ? " on" : ""));
    d.dataset.id = b.id;
    const r = calc.res[b.id];
    const a = b.attrs;
    // аппарат управления: напряжение («24 DC» → «24 V DC»), цвет, контакт
    const ctl = fam(b).kind === "ctl" && [a.UC ? String(a.UC).replace(" ", " V ") : "", a.LCOLOR ? t("color" + a.LCOLOR).toLowerCase() : "", a.CONTACT || ""].filter(Boolean).join(" ");
    const rating = ctl ? ctl : a.IR ? `${a.IR} A` : a.IN ? `${a.IN} A${a.CURVE && fam(b).chart === "cb" ? " " + a.CURVE : ""}` : a.P ? `${a.P} kW` : a.SN ? `${a.SN} kVA` : a.SEC ? `${a.SEC} mm²` : a.UN ? `${a.UN} V` : "";
    const accs = Object.values(p().blocks).filter((x) => x.owner === b.id).length;
    const cur = r && r.I > 0 ? `<div class="${r.over ? "warn" : "muted"}">${fmt(r.I)} A</div>` : "";
    const txt = `<div><b>${esc(tagOf(b))}</b>${accs ? `<span class="acc">+${accs}</span>` : ""}</div><div>${esc(rating)}</div><div class="muted">${esc(a.DESC1 || "")}</div>${cur}`;
    const color = colorOf(b.id);
    // подпись — слева от оси провода, по правому краю
    const left = `left:4px;right:${COL_W - WX + 18}px`;
    d.innerHTML = `<div class="sym" style="left:${WX - 14}px;top:${SMALL_TOP - 2}px${color ? ";color:" + color : ""}">${small(b)}</div><div class="txt" style="${left};top:${SMALL_TOP - 4}px">${txt}</div>`;
    drag(d, { kind: "move", id: b.id }, () => ctx.select({ type: "block", id: b.id }));
    return d;
  }

  // ---------- перетаскивание: блок по полю, аппарат из барабана или перечня ----------
  // блок поля: короткое нажатие — выбрать, потянуть — переставить
  function drag(node, payload, onClick) {
    node.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY;
      const move = (m) => {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
        off();
        startDrag(payload, m);
      };
      const up = () => {
        off();
        onClick?.();
      };
      const off = () => {
        removeEventListener("pointermove", move);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", off);
      };
      addEventListener("pointermove", move);
      addEventListener("pointerup", up);
      addEventListener("pointercancel", off);
    });
  }

  // тянуть уже начали: призрак за пальцем, подсветка клетки, отпустили — поставить
  function startDrag(payload, e) {
    if (!p()) return;
    const b = payload.id ? p().blocks[payload.id] : null;
    const f = b ? b.fam : payload.fam;
    const ghost = h("div", "ghost", `${icon(f)}<span>${esc(b ? tagOf(b) : famName(f, getLang()))}</span>`);
    document.body.append(ghost);
    let target = null;
    const move = (m) => {
      ghost.style.left = m.clientX + 12 + "px";
      ghost.style.top = m.clientY + 8 + "px";
      target?.classList.remove("drop");
      target = dropTarget(m.clientX, m.clientY, payload);
      target?.classList.add("drop");
      autoscroll(m.clientX, m.clientY);
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      ghost.remove();
      target?.classList.remove("drop");
      if (target) withPreset(payload.fam, payload.attrs, () => drop(target, payload));
    };
    move(e);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  }

  function dropTarget(x, y, payload) {
    const e = document.elementsFromPoint(x, y).find((n) => !n.closest(".hits"));
    const cell = e?.closest(".cell");
    const seg = e?.closest(".seg");
    const gap = e?.closest(".joint");
    const f = payload.fam || p().blocks[payload.id]?.fam;
    if (gap && payload.fam && (f === "BUS" || f === "BB" || TIE_FAMILIES.includes(f))) return gap;
    if (seg && payload.fam && HEADER_FAMILIES.includes(f)) return seg;
    if (payload.point || f === "BB") return null;
    if (cell && !ACCESSORIES.includes(f)) return cell;
    return null;
  }

  function autoscroll(x, y) {
    const r = el.getBoundingClientRect();
    if (y > r.bottom - 30) el.scrollTop += 12;
    if (y < r.top + 30) el.scrollTop -= 12;
    if (x > r.right - 30) el.scrollLeft += 12;
    if (x < r.left + 30) el.scrollLeft -= 12;
  }

  function drop(target, payload) {
    const pr = p();
    if (target.dataset.seg) {
      setHeader(target.dataset.seg, payload.fam);
      return;
    }
    if (target.dataset.at) return fillGap(pr, +target.dataset.li, +target.dataset.at, payload.fam);
    const col = +target.dataset.col;
    const li = grow(pr, +target.dataset.li);
    if (payload.kind === "move") {
      const b = pr.blocks[payload.id];
      if (b.layer === pr.layers[li].id && b.col === col) return;
      M.moveBlock(pr, payload.id, li, col);
      M.trimEdges(pr);
      localize(pr);
      ctx.sel = { type: "block", id: payload.id };
    } else {
      const b = M.addBlock(pr, payload.fam, li, col);
      settle(pr, b);
      localize(pr);
      ctx.sel = { type: "block", id: b.id };
    }
    ctx.change();
  }

  // клетка в пустом ряду сверху или снизу — сначала добавить слой
  function grow(pr, li) {
    if (li < 0) {
      M.addLayer(pr, 0);
      return 0;
    }
    if (li >= pr.layers.length) M.addLayer(pr, pr.layers.length);
    return Math.min(li, pr.layers.length - 1);
  }

  // 3L+N+PE
  const busPol = (a) => `${a.POL || 3}L${a.NEUT === "NO" ? "" : "+N"}${a.PE === "NO" ? "" : "+PE"}`;

  function setHeader(id, f) {
    const b = p().blocks[id];
    M.changeFamily(p(), id, f);
    if (b.head) b.conn = f === "BUS" ? "direct" : "bus"; // провод — каждая ветка сама по себе
    ctx.sel = { type: "block", id };
    ctx.change();
  }

  // ---------- перечень аппаратуры (в карточке пустой клетки) ----------
  function palette(body) {
    const add = (f) => {
      const row = h("button", "pal-item", `${icon(f)}<span>${esc(famName(f, getLang()))}</span><small>${FAMILIES[f].letter}</small>`);
      drag(row, { kind: "new", fam: f }, () => place(f));
      body.append(row);
    };
    PALETTE.forEach(add);
    body.insertAdjacentHTML("beforeend", `<div class="sec">${t("accessories")}</div>`);
    ACCESSORIES.forEach(add);
  }

  // место в точке: провод — замкнуть (собрать участки), секционный аппарат — разделить и поставить его
  function fillGap(pr, li, at, f) {
    const l = pr.layers[li];
    const i = l.segs.findIndex((s) => s.from === at);
    if (f === "BUS" || f === "BB") {
      if (i > 0) M.mergeSeg(pr, li, l.segs[i - 1].id);
      // шина в разрыв — участки собраны в одну шину
      if (f === "BB" && i > 0) {
        M.changeFamily(pr, l.segs[i - 1].id, "BB");
        pr.blocks[l.segs[i - 1].id].conn = "bus";
      }
      ctx.sel = { type: "layer", id: l.id };
      return ctx.change();
    }
    if (i < 0) M.splitSeg(pr, li, at, false);
    const tb = M.addTie(pr, li, at, f);
    if (tb) ctx.sel = { type: "block", id: tb.id };
    ctx.change();
  }

  // исполнение из барабана (attrs) — дописать в аппарат, который поставили или заменили
  function withPreset(f, attrs, run) {
    const pr = p();
    if (!attrs || !pr) return run();
    const before = new Set(Object.keys(pr.blocks));
    run();
    const hit = Object.values(pr.blocks).filter((b) => b.fam === f && (!before.has(b.id) || (ctx.sel.type === "block" && ctx.sel.id === b.id)));
    hit.forEach((b) => Object.assign(b.attrs, attrs));
    if (hit.length) ctx.change();
  }

  // нажатие по аппарату — поставить туда, что выбрано
  // point — из группы «Точка»: только поверх точки (её участок) или в разрыв
  function place(f, attrs, point = false) {
    if (attrs) return withPreset(f, attrs, () => place(f, null, point));
    const pr = p();
    if (!pr) return;
    const sel = ctx.sel;
    const isAcc = ACCESSORIES.includes(f);
    if (sel.type === "gap") {
      if (f !== "BUS" && f !== "BB" && !TIE_FAMILIES.includes(f)) return ctx.toast(t("tieOnly"));
      return fillGap(pr, M.layerIndex(pr, sel.layer), sel.at, f);
    }
    const onPoint = sel.type === "block" && (pr.blocks[sel.id]?.head || pr.blocks[sel.id]?.tie);
    if ((point || f === "BB") && !onPoint) return ctx.toast(t("pointOnly"));
    if (sel.type === "block") {
      const b = pr.blocks[sel.id];
      if (isAcc && !b.owner) {
        M.makeBlock(pr, f, { owner: b.id });
        return ctx.change();
      }
      if ((b.head || b.tie) && HEADER_FAMILIES.includes(f)) return setHeader(b.id, f);
      if (!b.head && !b.tie && isAcc === (fam(b).kind === "acc")) {
        M.replaceBlock(pr, b.id, f);
        return ctx.change();
      }
    }
    if (isAcc) return ctx.toast(t("accessories"));
    let li = 0, col = pr.cols;
    if (sel.type === "cell") {
      li = grow(pr, sel.layer === "top" ? -1 : sel.layer === "bottom" ? pr.layers.length : M.layerIndex(pr, sel.layer));
      col = sel.col;
    } else if (sel.type === "layer" || (sel.type === "block" && pr.blocks[sel.id]?.layer)) {
      li = M.layerIndex(pr, sel.type === "layer" ? sel.id : pr.blocks[sel.id].layer);
      col = 0;
      while (M.cellBlock(pr, li, col)) col++;
    } else if (!hasBlocks(pr)) col = 0;
    else li = pr.layers.length - 1;
    if (li < 0) li = 0;
    const b = M.addBlock(pr, f, li, col);
    settle(pr, b);
    localize(pr);
    ctx.sel = { type: "block", id: b.id };
    ctx.change();
  }

  // ---------- удаление выбранного (корзина в шапке левой панели, клавиша Delete) ----------
  function removeSelected() {
    const pr = p();
    if (!pr) return;
    const sel = ctx.sel;
    if (sel.type === "block" && pr.blocks[sel.id]) {
      const b = pr.blocks[sel.id];
      if (b.head) {
        // участок заголовка не удаляется — становится «ничем»: отдельное соединение без аппарата
        for (const o of Object.values(pr.blocks)) if (o.owner === b.id) M.removeBlock(pr, o.id);
        b.attrs = { TAG1: b.attrs.TAG1 };
        b.on = [];
        M.changeFamily(pr, b.id, "BUS");
        b.conn = "direct";
        M.trimEdges(pr);
        if (!pr.blocks[b.id]) ctx.sel = { type: "project" };
      } else {
        const owner = b.owner;
        if (b.tie) for (const l of pr.layers) l.ties = l.ties.filter((x) => x.id !== b.id);
        M.removeBlock(pr, b.id);
        M.trimEdges(pr);
        ctx.sel = owner ? { type: "block", id: owner } : { type: "project" };
      }
      return ctx.change();
    }
    if (sel.type === "layer") {
      const li = M.layerIndex(pr, sel.id);
      if (li <= 0) return;
      M.removeLayer(pr, li);
      ctx.sel = { type: "project" };
      return ctx.change();
    }
  }

  // ---------- левая панель ----------
  let sideTitle, sideBody, sideTools;
  function side(title, body, tools) {
    sideTitle = title;
    sideBody = body;
    sideTools = tools;
    const top = body.scrollTop;
    title.innerHTML = "";
    body.innerHTML = "";
    tools.innerHTML = "";
    calcBox = null;
    const pr = p();
    if (!pr) return;
    const sel = ctx.sel;
    // перечень компонентов — первым при любом выборе: выбрать следующий аппарат можно сразу
    const cp = part(body, "components", "");
    cp.previousSibling.firstChild.textContent = `${t("components")} · ${COMP.fill(cp, pr, ctx, sel)}`;
    const sp = part(body, "spec", "");
    sp.previousSibling.firstChild.textContent = `${t("spec")} · ${SPEC.panel(sp, pr, ctx)}`;
    if (sel.type === "block" && pr.blocks[sel.id]) blockCard(pr.blocks[sel.id], title, body);
    else if (sel.type === "layer" && M.layerIndex(pr, sel.id) > 0) layerCard(pr.layers.find((l) => l.id === sel.id), title, body);
    else if (sel.type === "cell") cellCard(sel, title, body);
    else if (sel.type === "wire" && sel.id.split(">").every((id) => pr.blocks[id])) wireCard(sel.id, title, body);
    else if (sel.type === "gap" && pr.layers.some((l) => l.id === sel.layer)) layerCard(pr.layers.find((l) => l.id === sel.layer), title, body);
    else projectCard(pr, title, body);
    // корзина — удалить то, что в карточке
    const del = sel.type === "block" ? t("removeBlock") : sel.type === "layer" ? t("removeLayer") : sel.type === "project" ? t("delete") : "";
    if (del) {
      const b = h("button", "ibtn", UI.trash);
      b.onclick = () => (sel.type === "project" ? deleteProject() : removeSelected());
      tools.append(b);
    }
    if (sel.id === lastSel) body.scrollTop = top;
    lastSel = sel.id;
  }
  let lastSel = null;
  function refreshSide() {
    if (calcBox && ctx.sel.type === "block") fillCalc(calcBox, ctx.sel.id);
    else if (sideBody && ctx.sel.type === "layer") side(sideTitle, sideBody, sideTools);
  }

  // раздел: подсвеченный заголовок, нажать — свернуть; свёрнутые помнятся
  function part(body, key, text) {
    const shut = localStorage.getItem("volt.shut." + key) === "1";
    const head = h("button", "part-head" + (shut ? " shut" : ""), `<span>${esc(text ?? t(key))}</span><svg viewBox="0 0 24 24"><path d="M7 9.5h10L12 15.5z" fill="currentColor"/></svg>`);
    const box = h("div", "part");
    box.hidden = shut;
    head.onclick = () => {
      box.hidden = !box.hidden;
      head.classList.toggle("shut", box.hidden);
      localStorage.setItem("volt.shut." + key, box.hidden ? "1" : "0");
    };
    // у «Компонентов» и «Спецификации» прокручивается список внутри раздела — предел ставят они сами
    if (key !== "components" && key !== "spec") limit(box, key);
    body.append(head, box, grip(key));
    return box;
  }

  // имя в шапке: двойной щелчок — переименовать на месте; Enter — сохранить, Esc — отменить
  function renameTitle(title, current, onSave) {
    const span = title.querySelector("span");
    span.title = t("layerName");
    span.ondblclick = () => {
      span.contentEditable = "true";
      span.textContent = current;
      span.focus();
      getSelection().selectAllChildren(span);
      const done = (save) => {
        span.contentEditable = "false";
        span.onblur = span.onkeydown = null;
        if (save) onSave(span.textContent.trim());
        else ctx.change();
      };
      span.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          done(true);
        }
        if (e.key === "Escape") done(false);
      };
      span.onblur = () => done(true);
    };
  }

  function input(value, onChange, type = "text") {
    const i = h("input", "inp");
    i.type = type === "num" ? "text" : type;
    if (type === "num") i.inputMode = "decimal";
    i.value = value ?? "";
    i.onchange = () => onChange(i.value);
    i.onkeydown = (e) => e.key === "Enter" && i.blur();
    return i;
  }
  function select(opts, value, onChange) {
    const s = h("select", "inp");
    for (const [v, text] of opts) {
      const o = h("option");
      o.value = v;
      o.textContent = text;
      if (String(v) === String(value ?? "")) o.selected = true;
      s.append(o);
    }
    s.onchange = () => onChange(s.value);
    return s;
  }
  function check(label, on, onChange, pale = false) {
    const l = h("label", "check" + (pale ? " pale" : ""));
    const c = h("input");
    c.type = "checkbox";
    c.checked = on;
    c.disabled = pale;
    c.onchange = () => onChange(c.checked);
    l.append(c, document.createTextNode(label));
    return l;
  }
  function tbtn(iconName, text, onClick, pale = false, on = false) {
    const b = h("button", "tbtn" + (pale ? " pale" : "") + (on ? " on" : ""), `${iconName ? UI[iconName] : ""}<span>${esc(text)}</span>`);
    b.onclick = () => !pale && onClick();
    return b;
  }
  const row = (body, ...kids) => {
    const r = h("div", "row");
    r.append(...kids);
    body.append(r);
    return r;
  };

  function fillCalc(box, id) {
    const r = calc.res[id];
    if (!r) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const b = p().blocks[id];
    box.innerHTML =
      (r.connected ? "" : `<span class="warn">${t("notConnected")}</span><span></span>`) +
      `<span>P</span><b>${fmt(r.P, 2)} kW</b><span>Q</span><b>${fmt(r.Q, 2)} kvar</b><span>S</span><b>${fmt(r.S, 2)} kVA</b>` +
      `<span>U</span><b>${fmt(r.U, 0)} V</b><span>${t("calcCurrent")}</span><b class="${r.over ? "warn" : ""}">${fmt(r.I)} A</b>` +
      (r.In ? `<span>${b.attrs.IR ? "Ir" : t("rated")}</span><b>${fmt(r.In)} A</b>` : "") +
      (r.over ? `<span class="warn">${t("over")}</span><b class="warn">${fmt((r.I / r.In) * 100, 0)} %</b>` : "");
  }

  // хозяин аксессуара — аппарат с обозначением: не провод, не кабель, не другой аксессуар и не контакт реле
  const canOwn = (x) => x.attrs.TAG1 && !x.of && !x.owner && !["BUS", "W0"].includes(x.fam) && !["acc", "part"].includes(fam(x).kind);
  // запись базы — принадлежность: аксессуар, деталь, соединители, разное, шкафы, DIN-рейка, таблички
  const isAccRec = (x) => x.CATALOG && !["W0", "BUS"].includes(x.fam) && (["acc", "part"].includes(FAMILIES[x.fam]?.kind) || ["C0", "MISC_CAT", "EN", "DI", "NP"].includes(lib.catOf(x)));
  function blockCard(b, title, body) {
    const pr = p();
    const lang = getLang();
    title.innerHTML = `${icon(b.fam)}<span>${esc(tagOf(b))} · ${esc(famName(b.fam, lang))}</span>`;
    const isAcc = fam(b).kind === "acc";
    const famList = COMP.famChoice(b);
    row(body, h("span", "muted", t("family")), select(famList.map((f) => [f, COMP.famText(f)]), b.fam, (v) => {
      COMP.setFamily(pr, b, v);
      ctx.change();
    })).lastChild.classList.add("wide");
    // у детали нет электрических параметров: ни нагрузки, ни мастера, ни аксессуаров
    const isPart = fam(b).kind === "part";
    // аксессуар и деталь — чьи: аппарат выбирается здесь, нажатие на него — к нему
    if (isAcc || isPart || b.owner) {
      const hosts = Object.values(pr.blocks).filter(canOwn).sort((x, y) => String(x.attrs.TAG1).localeCompare(String(y.attrs.TAG1), undefined, { numeric: true }));
      // деталь может принадлежать и шкафу — месту, где стоят аппараты (кабельный ввод)
      const count = {};
      for (const x of hosts) if (x.attrs.LOC) count[x.attrs.LOC] = (count[x.attrs.LOC] || 0) + 1;
      const cabs = isPart ? Object.keys(count).sort((x, y) => count[y] - count[x]) : [];
      const cur = b.owner || (cabs.includes(b.attrs.LOC) ? "@" + b.attrs.LOC : "");
      const opts = [["", t("none")], ...cabs.map((c) => ["@" + c, `${t("enclosure")} +${c}`]), ...hosts.map((x) => [x.id, `${x.attrs.TAG1} · ${famName(x.fam, lang)}`])];
      row(body, h("span", "muted", t("accOwner")), select(opts, cur, (v) => {
        b.owner = v && v[0] !== "@" ? v : null;
        if (v[0] === "@") {
          b.attrs.LOC = v.slice(1);
          if (!b.on.includes("LOC")) b.on.push("LOC");
        }
        ctx.change();
      })).lastChild.classList.add("wide");
      const o = pr.blocks[b.owner];
      if (o) {
        const back = h("div", "acc-item", `${icon(o.fam)}<span>${esc(tagOf(o))} · ${esc(famName(o.fam, lang))}</span>`);
        back.onclick = () => ctx.select({ type: "block", id: o.id });
        body.append(back);
      }
    }
    calcBox = isPart ? null : h("div", "calc-box");
    if (calcBox) {
      fillCalc(calcBox, b.id);
      part(body, "calc", t("load")).append(calcBox);
    }

    // внешний вид: из Layout проекта или из базы — по производителю и артикулу
    const lk = ctx.lookOf?.(b);
    const vb = part(body, "look");
    if (!lk) vb.append(h("div", "muted look-none", esc(t("lookNone"))));
    else {
      vb.append(h("div", "look-box", lk.svg));
      vb.append(h("div", "look-src muted", `${esc(t(lk.from === "project" ? "lookProject" : "lookBase"))}${lk.w ? ` · ${lk.w}×${lk.h} ${t("mm")}` : ""}`));
    }

    // заголовок слоя: соединение и подключения
    if (b.head) {
      const li = M.layerIndex(pr, b.layer);
      const l = pr.layers[li];
      const s = l.segs.find((x) => x.id === b.id);
      const box = part(body, "header");
      row(box, h("span", "muted", t("conn")), select([["bus", t("bus")], ["direct", t("direct")]], b.conn, (v) => {
        b.conn = v;
        // общее соединение — шина, отдельное — провод
        if (v === "bus" && b.fam === "BUS") M.changeFamily(pr, b.id, "BB");
        if (v === "direct" && b.fam === "BB") M.changeFamily(pr, b.id, "BUS");
        ctx.change();
      })).lastChild.classList.add("wide");
      const width = input(s.to - s.from + 1, (v) => {
        const n = Math.max(1, Math.round(+v) || 1);
        M.setSegWidth(pr, li, s.id, n);
        ctx.change();
      }, "num");
      width.style.width = "70px";
      row(box, h("span", "muted", t("connections")), width, h("span", "unit", `${t("cols")} ${s.from + 1}–${s.to + 1}`));
      if (s.to > s.from) {
        let at = s.from + 1, tie = true;
        const atIn = input(at + 1, (v) => (at = Math.min(s.to, Math.max(s.from + 1, Math.round(+v) - 1))), "num");
        atIn.style.width = "60px";
        row(box, tbtn(null, t("split"), () => {
          M.splitSeg(pr, li, at, tie);
          ctx.change();
        }), atIn, check(t("withTie"), tie, (v) => (tie = v)));
      }
      const i = l.segs.indexOf(s);
      row(box, tbtn(null, t("merge"), () => {
        M.mergeSeg(pr, li, s.id);
        ctx.change();
      }, !l.segs[i + 1]));
    }

    // мастер, подчинённый, график
    const ms = isPart ? h("div") : part(body, "master", `${t("master")} / ${t("masterOf")}`);
    row(ms, check(t("master"), b.master, (v) => {
      b.master = v;
      if (v) b.of = null;
      ctx.change();
    }, !!b.of));
    const masters = Object.values(pr.blocks).filter((x) => x.master && x.id !== b.id);
    const ofSel = select([["", t("none")], ...masters.map((x) => [x.id, `${x.attrs.TAG1} · ${famName(x.fam, lang)}`])], b.of || "", (v) => {
      b.of = v || null;
      if (b.of) b.master = false;
      ctx.change();
    });
    ofSel.disabled = b.master || !masters.length;
    const ofRow = row(ms, h("span", "muted", t("masterOf")), ofSel);
    ofSel.classList.add("wide");
    if (ofSel.disabled) ofRow.classList.add("pale");
    row(ms, check(t("onChart"), !!b.chart && !!fam(b).chart, (v) => {
      b.chart = v;
      ctx.change(false);
    }, !fam(b).chart));

    // атрибуты: в списке — добавленные и все заполненные, даже невидимые; галочка — виден ли на схеме;
    // снять галочку у пустого — убрать его из списка. Выводы TERMnn — тоже атрибуты: всегда заполнены (по умолчанию —
    // маркировка нашего чертежа), своё значение можно вписать, пустое — снова по умолчанию
    const custom = (pr.attrs || []).map((a) => ({ key: a.key, ru: a.name, en: a.name, type: "text" }));
    const all = [...ATTRS, ...custom];
    const filled = (k) => b.attrs[k] != null && b.attrs[k] !== "";
    const listed = (a) => b.on.includes(a.key) || filled(a.key);
    const setVis = (k, v) => {
      b.vis = { ...b.vis, [k]: v };
      ctx.change();
    };
    // английское имя атрибута — своим столбцом, описание его не закрывает
    const aceCell = (s) => h("span", "ace", esc(s));
    // производитель и артикул — с кнопкой базы аппаратов
    const withBase = (inp) => {
      const w = h("div", "with-base");
      const k = h("button", "base-btn", UI.catalog);
      k.title = t("catalog");
      k.onclick = () => ctx.catalog();
      w.append(inp, k);
      return w;
    };
    const visBox = (k, onOff) => {
      const c = h("input");
      c.type = "checkbox";
      c.checked = shown(b, k);
      c.onchange = () => (onOff ? onOff(c.checked) : setVis(k, c.checked));
      return c;
    };
    const ab = part(body, "active");
    // FAMILY AutoCAD Electrical — код семейства; здесь только показывается, меняется в «Компонентах» и строкой «Семейство»
    {
      const r = h("div", "field-row");
      const fs = input(COMP.famText(b.fam), () => {});
      fs.disabled = true;
      r.append(h("span"), h("label", null, esc(t("family"))), aceCell("FAMILY"), fs);
      ab.append(r);
    }
    for (const a of all) {
      if (!listed(a)) continue;
      const r = h("div", "field-row");
      const c = visBox(a.key, (v) => {
        if (!v && !filled(a.key)) {
          b.on = b.on.filter((k) => k !== a.key);
          if (b.vis) delete b.vis[a.key];
          return ctx.change();
        }
        setVis(a.key, v);
      });
      const lab = h("label", null, esc(attrName(a, lang)) + (a.unit ? ` <span class="unit">${a.unit}</span>` : ""));
      let inp;
      const set = (v) => {
        b.attrs[a.key] = a.type === "num" && v !== "" && !isNaN(+v.replace(",", ".")) ? +v.replace(",", ".") : v;
        // другой щит — аппарат уходит в его точки
        if (a.key === "LOC") localize(pr);
        ctx.change(a.key === "TAG1" || a.key === "POLES");
      };
      if (a.type === "sel") inp = select([["", ""], ...a.opts.map((o) => [o, a.say ? t(a.say + o) : o])], b.attrs[a.key], set);
      else if (a.type === "color") {
        inp = h("input", "inp");
        inp.type = "color";
        inp.value = b.attrs[a.key] || "#ffffff";
        inp.onchange = () => set(inp.value);
      } else inp = input(b.attrs[a.key], set, a.type);
      r.append(c, lab, aceCell(a.ace || a.key), a.key === "MFG" || a.key === "CAT" ? withBase(inp) : inp);
      ab.append(r);
    }
    for (const tm of termList(b)) {
      const r = h("div", "field-row");
      const lab = h("label", null, `${esc(t("terminal"))} ${+tm.key.slice(4)}`);
      const inp = input(termOf(b, tm), (v) => {
        v = v.trim();
        if (!v || v === tm.def) delete b.attrs[tm.key];
        else b.attrs[tm.key] = v;
        ctx.change();
      });
      inp.placeholder = tm.def;
      r.append(visBox(tm.key), lab, aceCell(tm.key), inp);
      ab.append(r);
    }
    const off = all.filter((a) => !listed(a));
    const more = select([["", t("inactive")], ...off.map((a) => [a.key, attrName(a, lang) + (a.ace && a.ace !== a.key ? ` · ${a.ace}` : "")])], "", (v) => {
      if (!v) return;
      b.on = [...b.on, v];
      ctx.change();
    });
    more.classList.add("wide");
    more.disabled = !off.length;
    row(ab, more);
    // свой атрибут
    const nameIn = input("", () => {});
    nameIn.placeholder = t("customName");
    nameIn.classList.add("wide");
    row(ab, nameIn, tbtn("plus", t("add"), () => {
      const name = nameIn.value.trim();
      if (!name) return;
      pr.attrs ||= [];
      let a = pr.attrs.find((x) => x.name === name);
      if (!a) {
        a = { key: "U_" + name.toUpperCase().replace(/[^A-Z0-9А-ЯЁ]+/gi, "_").slice(0, 24), name };
        pr.attrs.push(a);
      }
      if (!b.on.includes(a.key)) b.on.push(a.key);
      ctx.change();
    }));

    // аксессуары — полноценные блоки: свои, по семейству и из базы
    if (!isAcc && !isPart) {
      const ac = part(body, "accessories");
      for (const x of Object.values(pr.blocks).filter((x) => x.owner === b.id)) {
        const it = h("div", "acc-item", `${icon(x.fam)}<span>${esc(x.attrs.TAG1)} · ${esc(x.attrs.CAT || famName(x.fam, lang))}${+x.qty > 1 ? ` <small class="muted">× ${x.qty}</small>` : ""}</span>`);
        it.onclick = () => ctx.select({ type: "block", id: x.id });
        ac.append(it);
      }
      const r = row(ac);
      for (const f of [...ACCESSORIES, "PART"]) {
        const a = tbtn(null, famName(f, lang), () => {
          M.makeBlock(pr, f, { owner: b.id });
          ctx.change();
        });
        a.insertAdjacentHTML("afterbegin", icon(f));
        r.append(a);
      }
      // из базы: принадлежности того же изготовителя — первыми
      const recs = lib.all().filter(isAccRec);
      const mine = (x) => !!b.attrs.MFG && String(x.MANUFACTURER || "").toLowerCase().startsWith(String(b.attrs.MFG).toLowerCase().slice(0, 4));
      recs.sort((x, y) => mine(y) - mine(x) || String(x.CATALOG).localeCompare(String(y.CATALOG)));
      const fromBase = select([["", t("accFromBase")], ...recs.map((x, i) => [String(i), `${x.CATALOG} · ${x.MANUFACTURER || ""} · ${x.DESCRIPTION || ""}`.slice(0, 90)])], "", (v) => {
        const x = recs[+v];
        if (!x) return;
        const f = ["acc", "part"].includes(FAMILIES[x.fam]?.kind) ? x.fam : "PART";
        const n = M.makeBlock(pr, f, { owner: b.id });
        Object.assign(n.attrs, { MFG: x.MANUFACTURER || "", CAT: x.CATALOG || "", CATDESC: x.DESCRIPTION || "" });
        for (const k of ["MFG", "CAT", "CATDESC"]) if (!n.on.includes(k)) n.on.push(k);
        ctx.change();
      });
      fromBase.disabled = !recs.length;
      row(ac, fromBase).lastChild.classList.add("wide");
    }
  }

  function layerCard(l, title, body) {
    const pr = p();
    const li = pr.layers.indexOf(l);
    const lang = getLang();
    title.innerHTML = `${UI.lineView}<span>${esc(M.layerName(pr, l, t("layer")))}</span>`;
    renameTitle(title, M.layerName(pr, l, t("layer")), (v) => {
      // пусто или как по умолчанию — снова порядковый номер
      l.name = v === M.layerName(pr, { ...l, name: "" }, t("layer")) ? "" : v;
      ctx.change();
    });
    row(body, tbtn("up", t("addAbove"), () => {
      const n = M.addLayer(pr, li);
      ctx.sel = { type: "layer", id: n.id };
      ctx.change();
    }), tbtn("down", t("addBelow"), () => {
      const n = M.addLayer(pr, li + 1);
      ctx.sel = { type: "layer", id: n.id };
      ctx.change();
    }));
    const cols = input(pr.cols, (v) => {
      const n = Math.max(1, Math.round(+v) || 1);
      if (n > pr.cols) M.setCols(pr, n);
      else trimCols(pr, n);
      ctx.change();
    }, "num");
    cols.style.width = "70px";
    row(body, h("span", "muted", t("connections")), cols);

    const sg = part(body, "segments");
    for (const s of l.segs) {
      const b = pr.blocks[s.id];
      const it = h("div", "acc-item" + (b.conn === "bus" ? "" : " pale"), `${icon(b.fam)}<span>${esc(b.attrs.TAG1)} · ${esc(famName(b.fam, lang))}</span><small class="muted">${s.from + 1}–${s.to + 1}</small>`);
      it.onclick = () => ctx.select({ type: "block", id: s.id });
      sg.append(it);
    }
    for (const x of l.ties) {
      const b = pr.blocks[x.id];
      const it = h("div", "acc-item", `${icon(b.fam)}<span>${esc(b.attrs.TAG1)} · ${esc(t("tie"))}</span>`);
      it.onclick = () => ctx.select({ type: "block", id: x.id });
      sg.append(it);
    }

    // расчёт нагрузок слоя
    const ld = part(body, "loadTable");
    const rows = [...l.segs.map((s) => pr.blocks[s.id]).filter((b) => b.conn === "bus"), ...l.ties.map((x) => pr.blocks[x.id])];
    for (let c = 0; c < pr.cols; c++) {
      const b = M.cellBlock(pr, li, c);
      if (b) rows.push(b);
    }
    const tb = h("table", "loads");
    tb.innerHTML = `<thead><tr><th>${t("tag")}</th><th class="n">P kW</th><th class="n">${t("calcCurrent")}</th><th class="n">${t("rated")}</th></tr></thead>`;
    const tbody = h("tbody");
    let P = 0, Q = 0;
    for (const b of rows) {
      const r = calc.res[b.id];
      if (!r) continue;
      if (!b.head && !b.tie) {
        P += r.P;
        Q += r.Q;
      }
      const tr = h("tr", r.over ? "warn" : "", `<td>${esc(tagOf(b))}</td><td class="n">${fmt(r.P, 2)}</td><td class="n">${fmt(r.I)}</td><td class="n">${r.In ? fmt(r.In) : "—"}</td>`);
      tr.onclick = () => ctx.select({ type: "block", id: b.id });
      tbody.append(tr);
    }
    tbody.insertAdjacentHTML("beforeend", `<tr><td><b>${t("total")}</b></td><td class="n"><b>${fmt(P, 2)}</b></td><td class="n" colspan="2">S ${fmt(Math.hypot(P, Q), 2)} kVA</td></tr>`);
    tb.append(tbody);
    ld.append(tb);
  }

  // вертикальный провод: номер, сечение, материал, длина, цвет; хранится в pr.wires под ключом «откуда>куда»
  const WIRE_ATTRS = ["WIRENO", "SEC", "MAT", "LEN", "COLOR"];
  function wireCard(key, title, body) {
    const pr = p();
    const lang = getLang();
    const [u, b] = key.split(">").map((id) => pr.blocks[id]);
    title.innerHTML = `${icon("BUS")}<span>${esc(t("wire"))} · ${esc(tagOf(u))} → ${esc(tagOf(b))}</span>`;
    const w = pr.wires?.[key] || {};
    for (const k of WIRE_ATTRS) {
      const a = ATTRS.find((x) => x.key === k);
      const set = (v) => {
        const o = ((pr.wires ||= {})[key] ||= {});
        if (v === "") delete o[k];
        else o[k] = a.type === "num" && !isNaN(+v.replace(",", ".")) ? +v.replace(",", ".") : v;
        if (!Object.keys(o).length) delete pr.wires[key];
        ctx.change(false);
      };
      let inp;
      if (a.type === "sel") inp = select([["", ""], ...a.opts.map((o) => [o, o])], w[k], set);
      else if (a.type === "color") {
        inp = h("input", "inp");
        inp.type = "color";
        inp.value = w[k] || "#ffffff";
        inp.onchange = () => set(inp.value);
      } else inp = input(w[k], set, a.type);
      inp.classList.add("wide");
      row(body, h("span", "muted", esc(attrName(a, lang)) + (a.unit ? ` <span class="unit">${a.unit}</span>` : "")), inp);
    }
  }

  // пустая клетка: сразу перечень — нажать, и аппарат встаёт сюда
  function cellCard(sel, title, body) {
    const pr = p();
    const l = pr.layers.find((x) => x.id === sel.layer);
    title.innerHTML = `${UI.parts}<span>${esc([l ? M.layerName(pr, l, t("layer")) : "", sel.col + 1].filter(Boolean).join(" · "))}</span>`;
    palette(body);
  }

  function projectCard(pr, title, body) {
    title.innerHTML = `${UI.file}<span>${esc(pr.number)} ${esc(pr.name)}</span>`;
    // вводы проекта
    const ld = part(body, "load");
    const tb = h("table", "loads");
    tb.innerHTML = `<thead><tr><th>${t("tag")}</th><th class="n">P kW</th><th class="n">S kVA</th><th class="n">${t("calcCurrent")}</th></tr></thead>`;
    const tbody = h("tbody");
    for (const b of Object.values(pr.blocks).filter((x) => fam(x).kind === "source")) {
      const r = calc.res[b.id];
      if (!r) continue;
      const tr = h("tr", "", `<td>${esc(b.attrs.TAG1)} <span class="muted">${esc(b.attrs.DESC1 || "")}</span></td><td class="n">${fmt(r.P, 2)}</td><td class="n">${fmt(r.S, 2)}</td><td class="n">${fmt(r.I)}</td>`);
      tr.onclick = () => ctx.select({ type: "block", id: b.id });
      tbody.append(tr);
    }
    tb.append(tbody);
    ld.append(tb);
    mismatches(pr, body);
  }

  // несовпадения проекта: аксессуар не того изготовителя, что его аппарат
  function mismatches(pr, body) {
    const bad = M.foreignMakers(pr);
    const mm = part(body, "mismatch", `${t("mismatch")} · ${bad.length}`);
    for (const [b, o] of bad) {
      const it = h("div", "acc-item diff", `${icon(b.fam)}<span>${esc(b.attrs.TAG1)} · ${esc(b.attrs.MFG)} — ${t("otherMaker")} ${esc(o.attrs.TAG1)} · ${esc(o.attrs.MFG)}</span>`);
      it.onclick = () => ctx.select({ type: "block", id: b.id });
      mm.append(it);
    }
  }

  function deleteProject() {
    if (!confirm(t("confirmDelete"))) return;
    store.remove(p().id);
    location.reload();
  }


  // ---------- шапка проекта — строка как точка: значок вида и «Проект» слева, нажатие — свернуть/развернуть ----------
  // свёрнута — номер и название в строку; развёрнута — поля
  const INFO = ["customer", "customerAddr", "customerContact", "contractor", "contractorAddr", "contractorContact", "siteAddr"];
  function projectHead(pr) {
    const open = pr.head === "large";
    const box = h("div", "proj-row");
    const name = h("div", "lname", `${UI[open ? "largeView" : "collapsed"].replace(/width="24" height="24"/, 'width="14" height="14"')}<span>${t("project")}</span>`);
    name.style.width = NAME_W - 8 + "px";
    name.onclick = () => {
      pr.head = open ? "collapsed" : "large";
      ctx.change();
    };
    const body = h("div", "proj-body");
    box.append(name, body);
    if (!open) {
      body.innerHTML = `<div class="proj-line">${esc(pr.number)} ${esc(pr.name)}</div>`;
      return box;
    }
    const grid = h("div", "proj-fields");
    const field = (label, value, onChange, onRemove) => {
      const lab = typeof label === "string" ? h("span", "muted", esc(label)) : label;
      const x = h("button", "ibtn", onRemove ? UI.close : "");
      if (onRemove) x.onclick = onRemove;
      else x.disabled = true;
      grid.append(lab, input(value, onChange), x);
    };
    field(t("number"), pr.number, (v) => {
      pr.number = v.trim() || pr.number;
      ctx.change();
    });
    field(t("name"), pr.name, (v) => {
      pr.name = v.trim() || pr.name;
      ctx.change();
    });
    pr.info ||= [];
    pr.info.forEach((f, i) => {
      let lab = t(f.k);
      if (f.k === "custom") {
        lab = input(f.label, (v) => {
          f.label = v.trim();
          ctx.change();
        });
        lab.placeholder = t("customField");
      }
      field(lab, f.v, (v) => {
        f.v = v;
        ctx.change();
      }, () => {
        pr.info.splice(i, 1);
        ctx.change();
      });
    });
    // «Поле +» — строка как остальные: подпись и список полей, которые можно добавить
    const add = select([["", ""], ...INFO.filter((k) => !pr.info.some((f) => f.k === k)).map((k) => [k, t(k)]), ["custom", t("customField")]], "", (k) => {
      if (!k) return;
      pr.info.push({ k, label: "", v: "" });
      ctx.change();
    });
    const x = h("button", "ibtn");
    x.disabled = true;
    grid.append(h("span", "muted", `${esc(t("field"))} +`), add, x);
    body.append(grid);
    return box;
  }

  // убрать пустые столбцы справа
  function trimCols(pr, n) {
    while (pr.cols > n) {
      const c = pr.cols - 1;
      const busy = Object.values(pr.blocks).some((b) => b.col === c && !b.head && !b.tie) || pr.layers.some((l) => l.ties.some((x) => x.at === c) || l.segs.some((s) => s.from === c));
      if (busy) break;
      pr.cols--;
      for (const l of pr.layers) for (const s of l.segs) if (s.to > pr.cols - 1) s.to = pr.cols - 1;
    }
  }

  return { render, palette, place, startDrag, removeSelected, side, refreshSide, colorOf: (id) => colorOf(id), results: () => calc };
}
