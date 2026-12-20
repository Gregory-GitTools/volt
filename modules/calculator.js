// Калькулятор: поле со слоями и ветками, перетаскивание блоков, карточки левой панели, перечень аппаратуры.
// Провода не трассируются: каждый блок соединяется вертикальной линией с тем, что его питает (core/calc.js).
import { FAMILIES, PALETTE, ACCESSORIES, HEADER_FAMILIES, ATTRS, famName, attrName } from "../core/families.js";
import * as M from "../core/model.js";
import { loads, above } from "../core/calc.js";
import { small, large, largeGeom, icon, UI } from "../core/symbols.js";
import { t, getLang } from "../core/i18n.js";
import * as store from "../core/store.js";

const COL_W = 150;
const NAME_W = 84; // слева — имена слоёв
const HEAD_H = 26; // полоса заголовка слоя
const ROW = { collapsed: 0, small: 84, large: 150 };
const WX = 40; // ось провода внутри столбца
const LK = 0.75; // масштаб крупных символов
const SMALL_TOP = 16;
const LARGE_TOP = 6;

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

  // ---------- геометрия ----------
  function layout(pr) {
    const rows = [];
    let y = 0;
    for (const l of pr.layers) {
      const hgt = ROW[l.view] ?? ROW.small;
      rows.push({ l, y, cy: y + HEAD_H, hgt, bus: y + HEAD_H / 2 });
      y += HEAD_H + hgt + 6;
    }
    return { rows, h: y };
  }

  // где у блока вход и выход провода
  function ends(b) {
    const pr = p();
    const li = M.layerIndex(pr, b.layer);
    const r = geo.rows[li];
    if (!r) return null;
    if (b.head || b.tie) return { top: r.bus, bot: r.bus };
    if (r.l.view === "collapsed") return { top: r.bus, bot: r.bus };
    if (r.l.view === "large") {
      const gm = largeGeom(b);
      return { top: r.cy + LARGE_TOP + gm.top * LK, bot: r.cy + LARGE_TOP + gm.bot * LK, gm };
    }
    return { top: r.cy + SMALL_TOP, bot: r.cy + SMALL_TOP + 48 };
  }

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
    const W = colX(pr.cols + 1);
    const H = geo.h + 40;
    const grid = h("div", "grid");
    grid.style.width = W + "px";
    grid.style.height = H + "px";

    const wires = [];
    const line = (x1, y1, x2, y2, color, extra = "") =>
      wires.push(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color || "var(--wire)"}" stroke-width="1.6" fill="none" ${extra}/>`);

    pr.layers.forEach((l, li) => {
      const r = geo.rows[li];
      const sel = ctx.sel;
      // имя слоя
      const name = h("div", "lname" + (sel.type === "layer" && sel.id === l.id ? " on" : ""));
      name.style.top = r.y + "px";
      name.style.height = HEAD_H + "px";
      name.style.width = NAME_W - 8 + "px";
      name.innerHTML = `${UI[l.view === "collapsed" ? "collapsed" : l.view === "large" ? "largeView" : "smallView"].replace(/width="24" height="24"/, 'width="14" height="14"')}<span>${esc(M.layerName(pr, l))}</span>`;
      name.onclick = () => ctx.select({ type: "layer", id: l.id });
      grid.append(name);

      // участки заголовка
      for (const s of l.segs) {
        const b = pr.blocks[s.id];
        const bus = b.conn === "bus";
        const seg = h("div", "seg" + (bus ? "" : " direct") + (sel.type === "block" && sel.id === s.id ? " on" : ""));
        seg.style.left = colX(s.from) + 4 + "px";
        seg.style.top = r.y + "px";
        seg.style.width = (s.to - s.from + 1) * COL_W - 8 + "px";
        seg.dataset.seg = s.id;
        const label = bus || b.fam !== "BUS" ? `${tagOf(b)} ${famName(b.fam, getLang())}${b.attrs.IN ? " " + b.attrs.IN + " A" : ""}` : "";
        seg.innerHTML = `<div class="bar"${bus && colorOf(s.id) ? ` style="background:${colorOf(s.id)}"` : ""}></div>${label ? `<div class="lab">${esc(label)}</div>` : ""}`;
        seg.onclick = () => ctx.select({ type: "block", id: s.id });
        grid.append(seg);
        // провода к участку-шине сверху
        if (bus && li > 0) {
          for (let c = s.from; c <= s.to; c++) {
            const f = above(pr, li - 1, c)[0];
            if (!f) continue;
            const e = ends(pr.blocks[f]);
            if (e) line(colX(c) + WX, e.bot, colX(c) + WX, r.bus, colorOf(f));
          }
        }
      }
      // секционные аппараты
      for (const tie of l.ties) {
        const b = pr.blocks[tie.id];
        const d = h("div", "tie" + (sel.type === "block" && sel.id === tie.id ? " on" : ""), small(b).replace('width="24" height="48"', 'width="13" height="26"'));
        d.style.left = colX(tie.at) + "px";
        d.style.top = r.y - 2 + "px";
        d.title = `${tagOf(b)} ${famName(b.fam, getLang())}`;
        d.onclick = () => ctx.select({ type: "block", id: tie.id });
        grid.append(d);
      }

      // клетки
      if (l.view !== "collapsed") {
        for (let c = 0; c <= pr.cols; c++) {
          const cell = h("div", "cell");
          cell.style.left = colX(c) + "px";
          cell.style.top = r.cy + "px";
          cell.style.width = COL_W + "px";
          cell.style.height = r.hgt + "px";
          cell.dataset.li = li;
          cell.dataset.col = c;
          const b = M.cellBlock(pr, li, c);
          if (b) cell.append(blockEl(b, l.view));
          else {
            cell.classList.add("empty");
            if (sel.type === "cell" && sel.layer === l.id && sel.col === c) cell.classList.add("on");
            cell.onclick = () => ctx.select({ type: "cell", layer: l.id, col: c });
          }
          grid.append(cell);
        }
      }
    });

    // провода от блоков в клетках к тому, что их питает
    for (const b of Object.values(pr.blocks)) {
      if (b.head || b.tie || b.owner || b.col == null) continue;
      const li = M.layerIndex(pr, b.layer);
      const e = ends(b);
      if (!e) continue;
      const x = colX(b.col) + WX;
      const color = colorOf(b.id);
      for (const f of calc.g.up[b.id] || []) {
        const fb = pr.blocks[f];
        const y1 = fb.head ? geo.rows[M.layerIndex(pr, fb.layer)].bus : ends(fb).bot;
        line(x, y1, x, e.top, colorOf(f));
      }
      // крупный вид: гребёнка над и под полюсами
      if (e.gm && e.gm.n > 1 && geo.rows[li].l.view === "large") {
        const x2 = x + (e.gm.n - 1) * e.gm.pitch * LK;
        line(x, e.top, x2, e.top, color);
        line(x, e.bot, x2, e.bot, color);
      }
    }

    const svg = `<svg class="wires" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${wires.join("")}</svg>`;
    grid.insertAdjacentHTML("afterbegin", svg);

    // добавить слой снизу
    const add = h("button", "tbtn add-layer", `${UI.plus}<span>${t("addBelow")}</span>`);
    add.style.top = geo.h + 4 + "px";
    add.onclick = () => {
      const l = M.addLayer(pr, pr.layers.length);
      ctx.sel = { type: "layer", id: l.id };
      ctx.change();
    };
    grid.append(add);
    el.append(grid);
  }

  function blockEl(b, view) {
    const sel = ctx.sel;
    const d = h("div", "block" + (sel.type === "block" && sel.id === b.id ? " on" : ""));
    const r = calc.res[b.id];
    const a = b.attrs;
    const rating = a.IR ? `${a.IR} A` : a.IN ? `${a.IN} A${a.CURVE && fam(b).chart === "cb" ? " " + a.CURVE : ""}` : a.P ? `${a.P} kW` : a.SN ? `${a.SN} kVA` : a.SEC ? `${a.SEC} mm²` : a.UN ? `${a.UN} V` : "";
    const accs = Object.values(p().blocks).filter((x) => x.owner === b.id).length;
    const cur = r && r.I > 0 ? `<div class="${r.over ? "warn" : "muted"}">${fmt(r.I)} A</div>` : "";
    const txt = `<div><b>${esc(tagOf(b))}</b>${accs ? `<span class="acc">+${accs}</span>` : ""}</div><div>${esc(rating)}</div><div class="muted">${esc(a.DESC1 || "")}</div>${cur}`;
    const color = colorOf(b.id);
    if (view === "large") {
      const gm = largeGeom(b);
      d.innerHTML = `<div class="sym" style="left:${WX - gm.ax * LK - 2}px;top:${LARGE_TOP - 2}px;width:${gm.w * LK}px;height:${gm.h * LK}px${color ? ";color:" + color : ""}">${large(b).replace(/width="[\d.]+" height="[\d.]+"/, 'width="100%" height="100%"')}</div><div class="txt" style="left:${WX + 10}px;right:4px;top:${LARGE_TOP + gm.h * LK + 2}px">${txt}</div>`;
    } else {
      d.innerHTML = `<div class="sym" style="left:${WX - 14}px;top:${SMALL_TOP - 2}px${color ? ";color:" + color : ""}">${small(b)}</div><div class="txt" style="left:${WX + 18}px;right:4px;top:${SMALL_TOP - 4}px">${txt}</div>`;
    }
    d.title = famName(b.fam, getLang());
    drag(d, { kind: "move", id: b.id }, () => ctx.select({ type: "block", id: b.id }));
    return d;
  }

  // ---------- перетаскивание (блоки поля и строки перечня) ----------
  function drag(node, payload, onClick) {
    node.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY;
      let ghost = null, target = null;
      node.setPointerCapture(e.pointerId);
      const move = (m) => {
        if (!ghost && Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
        if (!ghost) {
          const b = payload.id ? p().blocks[payload.id] : null;
          const f = b ? b.fam : payload.fam;
          ghost = h("div", "ghost", `${icon(f)}<span>${esc(b ? tagOf(b) : famName(f, getLang()))}</span>`);
          document.body.append(ghost);
        }
        ghost.style.left = m.clientX + 12 + "px";
        ghost.style.top = m.clientY + 8 + "px";
        target?.classList.remove("drop");
        target = dropTarget(m.clientX, m.clientY, payload);
        target?.classList.add("drop");
        autoscroll(m.clientX, m.clientY);
      };
      const up = () => {
        node.removeEventListener("pointermove", move);
        node.removeEventListener("pointerup", up);
        node.removeEventListener("pointercancel", up);
        if (!ghost) return onClick?.();
        ghost.remove();
        target?.classList.remove("drop");
        if (target) drop(target, payload);
      };
      node.addEventListener("pointermove", move);
      node.addEventListener("pointerup", up);
      node.addEventListener("pointercancel", up);
    });
  }

  function dropTarget(x, y, payload) {
    const e = document.elementFromPoint(x, y);
    const cell = e?.closest(".cell");
    const seg = e?.closest(".seg");
    const f = payload.fam || p().blocks[payload.id]?.fam;
    if (seg && payload.fam && HEADER_FAMILIES.includes(f)) return seg;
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
    const li = +target.dataset.li, col = +target.dataset.col;
    if (payload.kind === "move") {
      const b = pr.blocks[payload.id];
      if (b.layer === pr.layers[li].id && b.col === col) return;
      M.moveBlock(pr, payload.id, li, col);
      ctx.sel = { type: "block", id: payload.id };
    } else {
      const b = M.addBlock(pr, payload.fam, li, col);
      ctx.sel = { type: "block", id: b.id };
    }
    ctx.change();
  }

  function setHeader(id, f) {
    const b = p().blocks[id];
    M.changeFamily(p(), id, f);
    if (b.head) b.conn = "bus";
    ctx.sel = { type: "block", id };
    ctx.change();
  }

  // ---------- перечень аппаратуры ----------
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

  // клик по строке перечня — поставить туда, что выбрано
  function place(f) {
    const pr = p();
    const sel = ctx.sel;
    const isAcc = ACCESSORIES.includes(f);
    if (sel.type === "block") {
      const b = pr.blocks[sel.id];
      if (isAcc && !b.owner) {
        M.makeBlock(pr, f, { owner: b.id });
        return ctx.change();
      }
      if ((b.head || b.tie) && HEADER_FAMILIES.includes(f)) return setHeader(b.id, f);
    }
    if (isAcc) return ctx.toast(t("accessories"));
    let li = 0, col = pr.cols;
    if (sel.type === "cell") {
      li = M.layerIndex(pr, sel.layer);
      col = sel.col;
    } else if (sel.type === "layer" || (sel.type === "block" && pr.blocks[sel.id]?.layer)) {
      li = M.layerIndex(pr, sel.type === "layer" ? sel.id : pr.blocks[sel.id].layer);
      col = 0;
      while (M.cellBlock(pr, li, col)) col++;
    } else li = pr.layers.length - 1;
    if (li < 0) li = 0;
    const b = M.addBlock(pr, f, li, col);
    ctx.sel = { type: "block", id: b.id };
    ctx.change();
  }

  // ---------- левая панель ----------
  let sideTitle, sideBody;
  function side(title, body) {
    sideTitle = title;
    sideBody = body;
    const top = body.scrollTop;
    title.innerHTML = "";
    body.innerHTML = "";
    calcBox = null;
    const pr = p();
    if (!pr) return;
    const sel = ctx.sel;
    if (sel.type === "block" && pr.blocks[sel.id]) blockCard(pr.blocks[sel.id], title, body);
    else if (sel.type === "layer" && pr.layers.some((l) => l.id === sel.id)) layerCard(pr.layers.find((l) => l.id === sel.id), title, body);
    else if (sel.type === "cell") cellCard(sel, title, body);
    else projectCard(pr, title, body);
    if (sel.id === lastSel) body.scrollTop = top;
    lastSel = sel.id;
  }
  let lastSel = null;
  function refreshSide() {
    if (calcBox && ctx.sel.type === "block") fillCalc(calcBox, ctx.sel.id);
    else if (sideBody && ctx.sel.type === "layer") side(sideTitle, sideBody);
  }

  const sec = (body, k) => body.append(h("div", "sec", typeof k === "string" ? t(k) : k.text));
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

  function blockCard(b, title, body) {
    const pr = p();
    const lang = getLang();
    title.innerHTML = `${icon(b.fam)}<span>${esc(tagOf(b))} · ${esc(famName(b.fam, lang))}</span>`;
    const isAcc = fam(b).kind === "acc";
    const famList = b.head || b.tie ? HEADER_FAMILIES : isAcc ? ACCESSORIES : PALETTE;
    row(body, h("span", "muted", t("family")), select(famList.map((f) => [f, famName(f, lang)]), b.fam, (v) => {
      M.changeFamily(pr, b.id, v);
      ctx.change();
    })).lastChild.classList.add("wide");
    if (b.owner) {
      const o = pr.blocks[b.owner];
      const back = h("div", "acc-item", `${icon(o.fam)}<span>${esc(tagOf(o))} · ${esc(famName(o.fam, lang))}</span>`);
      back.onclick = () => ctx.select({ type: "block", id: o.id });
      body.append(back);
    }

    calcBox = h("div", "calc-box");
    fillCalc(calcBox, b.id);
    body.append(calcBox);

    // заголовок слоя: соединение и подключения
    if (b.head) {
      const li = M.layerIndex(pr, b.layer);
      const l = pr.layers[li];
      const s = l.segs.find((x) => x.id === b.id);
      sec(body, "header");
      row(body, h("span", "muted", t("conn")), select([["bus", t("bus")], ["direct", t("direct")]], b.conn, (v) => {
        b.conn = v;
        ctx.change();
      })).lastChild.classList.add("wide");
      const width = input(s.to - s.from + 1, (v) => {
        const n = Math.max(1, Math.round(+v) || 1);
        M.setSegWidth(pr, li, s.id, n);
        ctx.change();
      }, "num");
      width.style.width = "70px";
      row(body, h("span", "muted", t("connections")), width, h("span", "unit", `${t("cols")} ${s.from + 1}–${s.to + 1}`));
      if (s.to > s.from) {
        let at = s.from + 1, tie = true;
        const atIn = input(at + 1, (v) => (at = Math.min(s.to, Math.max(s.from + 1, Math.round(+v) - 1))), "num");
        atIn.style.width = "60px";
        row(body, tbtn(null, t("split"), () => {
          M.splitSeg(pr, li, at, tie);
          ctx.change();
        }), atIn, check(t("withTie"), tie, (v) => (tie = v)));
      }
      const i = l.segs.indexOf(s);
      row(body, tbtn(null, t("merge"), () => {
        M.mergeSeg(pr, li, s.id);
        ctx.change();
      }, !l.segs[i + 1]));
    }

    // мастер, подчинённый, график
    sec(body, { text: `${t("master")} / ${t("masterOf")}` });
    row(body, check(t("master"), b.master, (v) => {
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
    const ofRow = row(body, h("span", "muted", t("masterOf")), ofSel);
    ofSel.classList.add("wide");
    if (ofSel.disabled) ofRow.classList.add("pale");
    row(body, check(t("onChart"), !!b.chart && !!fam(b).chart, (v) => {
      b.chart = v;
      ctx.change(false);
    }, !fam(b).chart));

    // атрибуты: включённые — на своих местах, остальные — бледные
    const custom = (pr.attrs || []).map((a) => ({ key: a.key, ru: a.name, en: a.name, type: "text" }));
    const all = [...ATTRS, ...custom];
    const attrRow = (a, on) => {
      const r = h("div", "field-row" + (on ? "" : " pale"));
      const c = h("input");
      c.type = "checkbox";
      c.checked = on;
      c.onchange = () => {
        b.on = on ? b.on.filter((k) => k !== a.key) : [...b.on, a.key];
        ctx.change();
      };
      const lab = h("label", null, esc(attrName(a, lang)) + (a.unit ? ` <span class="unit">${a.unit}</span>` : ""));
      lab.title = a.ace ? `${attrName(a, lang)} — ${a.ace}` : attrName(a, lang);
      let inp;
      const set = (v) => {
        b.attrs[a.key] = a.type === "num" && v !== "" && !isNaN(+v.replace(",", ".")) ? +v.replace(",", ".") : v;
        ctx.change(a.key === "TAG1" || a.key === "POLES" ? true : false);
      };
      if (a.type === "sel") inp = select([["", ""], ...a.opts.map((o) => [o, o])], b.attrs[a.key], set);
      else if (a.type === "color") {
        inp = h("input", "inp");
        inp.type = "color";
        inp.value = b.attrs[a.key] || "#3c4043";
        inp.onchange = () => set(inp.value);
      } else inp = input(b.attrs[a.key], set, a.type);
      inp.disabled = !on;
      r.append(c, lab, inp);
      return r;
    };
    sec(body, "active");
    for (const a of all) if (b.on.includes(a.key)) body.append(attrRow(a, true));
    // свой атрибут
    const nameIn = input("", () => {});
    nameIn.placeholder = t("customName");
    nameIn.classList.add("wide");
    row(body, nameIn, tbtn("plus", t("add"), () => {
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
    sec(body, "inactive");
    for (const a of all) if (!b.on.includes(a.key)) body.append(attrRow(a, false));

    // аксессуары — полноценные блоки
    if (!isAcc) {
      sec(body, "accessories");
      for (const x of Object.values(pr.blocks).filter((x) => x.owner === b.id)) {
        const it = h("div", "acc-item", `${icon(x.fam)}<span>${esc(x.attrs.TAG1)} · ${esc(famName(x.fam, lang))}</span>`);
        it.onclick = () => ctx.select({ type: "block", id: x.id });
        body.append(it);
      }
      const r = row(body);
      for (const f of ACCESSORIES) {
        const a = tbtn(null, famName(f, lang), () => {
          M.makeBlock(pr, f, { owner: b.id });
          ctx.change();
        });
        a.insertAdjacentHTML("afterbegin", icon(f));
        r.append(a);
      }
    }

    if (!b.head) {
      body.append(h("div", "sec", ""));
      row(body, tbtn("trash", t("removeBlock"), () => {
        if (b.tie) for (const l of pr.layers) l.ties = l.ties.filter((x) => x.id !== b.id);
        M.removeBlock(pr, b.id);
        ctx.sel = { type: "project" };
        ctx.change();
      }));
    }
  }

  function layerCard(l, title, body) {
    const pr = p();
    const li = pr.layers.indexOf(l);
    const lang = getLang();
    title.innerHTML = `${UI.smallView}<span>${esc(M.layerName(pr, l))}</span>`;
    const name = input(l.name, (v) => {
      l.name = v.trim();
      ctx.change();
    });
    name.placeholder = M.layerName(pr, { ...l, name: "" });
    name.classList.add("wide");
    row(body, h("span", "muted", t("layerName")), name);
    row(body, ...[["collapsed", "collapsed"], ["small", "smallView"], ["large", "largeView"]].map(([v, ic]) => tbtn(ic, t(v), () => {
      l.view = v;
      ctx.change();
    }, false, l.view === v)));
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

    sec(body, "segments");
    for (const s of l.segs) {
      const b = pr.blocks[s.id];
      const it = h("div", "acc-item" + (b.conn === "bus" ? "" : " pale"), `${icon(b.fam)}<span>${esc(b.attrs.TAG1)} · ${esc(famName(b.fam, lang))}</span><small class="muted">${s.from + 1}–${s.to + 1}</small>`);
      it.onclick = () => ctx.select({ type: "block", id: s.id });
      body.append(it);
    }
    for (const x of l.ties) {
      const b = pr.blocks[x.id];
      const it = h("div", "acc-item", `${icon(b.fam)}<span>${esc(b.attrs.TAG1)} · ${esc(t("tie"))}</span>`);
      it.onclick = () => ctx.select({ type: "block", id: x.id });
      body.append(it);
    }

    // расчёт нагрузок слоя
    sec(body, "loadTable");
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
      const tr = h("tr", r.over ? "warn" : "", `<td title="${esc(famName(b.fam, lang))}">${esc(tagOf(b))}</td><td class="n">${fmt(r.P, 2)}</td><td class="n">${fmt(r.I)}</td><td class="n">${r.In ? fmt(r.In) : "—"}</td>`);
      tr.onclick = () => ctx.select({ type: "block", id: b.id });
      tbody.append(tr);
    }
    tbody.insertAdjacentHTML("beforeend", `<tr><td><b>${t("total")}</b></td><td class="n"><b>${fmt(P, 2)}</b></td><td class="n" colspan="2">S ${fmt(Math.hypot(P, Q), 2)} kVA</td></tr>`);
    tb.append(tbody);
    body.append(tb);

    body.append(h("div", "sec", ""));
    row(body, tbtn("trash", t("removeLayer"), () => {
      M.removeLayer(pr, li);
      ctx.sel = { type: "project" };
      ctx.change();
    }, pr.layers.length === 1));
  }

  // пустая клетка: сразу перечень — нажать, и аппарат встаёт сюда
  function cellCard(sel, title, body) {
    const pr = p();
    title.innerHTML = `${UI.parts}<span>${esc(M.layerName(pr, pr.layers.find((l) => l.id === sel.layer) || pr.layers[0]))} · ${sel.col + 1}</span>`;
    palette(body);
  }

  function projectCard(pr, title, body) {
    title.innerHTML = `${UI.file}<span>${esc(pr.number)} ${esc(pr.name)}</span>`;
    const num = input(pr.number, (v) => {
      pr.number = v.trim() || pr.number;
      ctx.change();
    });
    num.style.width = "90px";
    row(body, h("span", "muted", t("number")), num);
    const name = input(pr.name, (v) => {
      pr.name = v.trim() || pr.name;
      ctx.change();
    });
    name.classList.add("wide");
    row(body, h("span", "muted", t("name")), name);
    // вводы проекта
    sec(body, "load");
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
    body.append(tb);
    body.append(h("div", "sec", ""));
    row(body, tbtn("install", t("export"), () => store.exportFile(pr)));
    row(body, tbtn("trash", t("delete"), async () => {
      if (!confirm(t("confirmDelete"))) return;
      store.remove(pr.id);
      ctx.p = null;
      location.reload();
    }));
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

  return { render, palette, side, refreshSide };
}
