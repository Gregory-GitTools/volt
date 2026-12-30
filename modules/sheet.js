// Листы проекта — линейная схема, принципиальная схема, схема управления: у каждого своя детализация, графика и библиотека.
// Аппараты листа — те же блоки проекта (F1 на листе и в калькуляторе — один аппарат: параметры общие),
// а расстановка и связи листа хранятся в pr.sheets[вид] и сами не перерисовываются. Что разошлось с калькулятором —
// аппарат удалён или есть только на листе, связь не та или не проведена — помечается на листе и собирается в список;
// аппараты калькулятора, которых нет на листе, — в списке «Не нарисованы». Аппарат, поставленный прямо на лист, — block.sheet = вид.
import { FAMILIES, DEFAULTS, CONTROL, ATTRS, famName, shown } from "../core/families.js";
import { cond, condOut, termList, termOf } from "../core/terms.js";
import * as M from "../core/model.js";
import { small, large, largeGeom, poles, isWhole, icon, UI } from "../core/symbols.js";
import { t, getLang } from "../core/i18n.js";
import * as store from "../core/store.js";
import * as DXF from "../core/dxf.js";
import * as BLOCKS from "../core/blocks.js";
import * as LINES from "../core/lines.js";
import { framesSvg, placeOf } from "../core/frames.js";
import { localize } from "../core/locate.js";
import { graph } from "../core/calc.js";
import * as COMP from "../core/components.js";
import * as SPEC from "../core/spec.js";
import { limit, grip } from "../core/heights.js";

// лист — как пространство модели AutoCAD: чёрный фон, сетка с шагом фаз нашего чертежа (5 единиц), шрифт Simplex 0,7
// и высоты текста оттуда же; все размеры кратны шагу сетки G, провода лежат на её линиях
const G = 15; // шаг сетки, px = 5 единиц чертежа
const U = G / 5; // px в единице чертежа
const X0 = G; // левое поле листа
// col — ширина столбца; wx — ось первой фазы справа в столбце, подпись — слева от неё; row — ряд аппаратов, head — ряд шин;
// multi — все фазы, N и PE крупными символами, иначе одна линия; lib — библиотека: силовая или управления
const KINDS = {
  line: { col: 10 * G, wx: 7 * G, row: 6 * G, head: 2 * G, multi: false, lib: "power" },
  principal: { col: 17 * G, wx: 11 * G, row: 11 * G, head: 7 * G, multi: true, lib: "power" },
  control: { col: 17 * G, wx: 11 * G, row: 11 * G, head: 7 * G, multi: true, lib: "control" },
};
const GAP_H = 2 * G; // пустой ряд
const SMALL_TOP = G;
const BUS_STEP = G; // шаг линий шины
const PH_W = G; // шаг вертикальных фаз — такой же
const LK = PH_W / (14 * 1.5); // масштаб крупных символов: шаг их полюсов (14 единиц по 1,5 px) равен шагу фаз
const FAN = G; // фазы сходятся к символу целиком (двигатель, нагрузка) и расходятся от него
const LARGE_TOP = 2 * G; // над символом — место под маркировку выводов
const PERWIRE = ["T0", "CB", "DS"]; // на точке — свой знак на каждом проводе, без линий шины
// цвета — индексы AutoCAD нашего чертежа: провода белые (7), N — синий (0VDC, 5), PE — жёлтый (2), ниже 230 В — красный (24VDC, 1);
// расхождение с калькулятором — красный пунктир
const TONE = { N: "#3355ff", PE: "#ffff00" };
const LOW = "#ff0000";
const BAD = "#ff0000";
// текст — высота в единицах чертежа и цвет слоя, как AutoCAD показывает наш чертёж: выводы TERMS (93), обозначение TAGS (220),
// номиналы и описание DESC (63), установка и место LOC (8), производитель и артикул MISC (220); у Simplex высота прописной — 0,735 кегля
const FONT = { TERM: [3, "#52a552"], TAG1: [3.5, "#ff00bf"], RATE: [3, "#91a552"], DESC: [3, "#91a552"], LOC: [2.5, "#808080"], MISC: [3, "#ff00bf"] };
const size = (h) => +((h * U) / 0.735).toFixed(2);
const styleOf = (key) => FONT[key.startsWith("DESC") ? "DESC" : key === "INST" || key === "LOC" ? "LOC" : key in FONT ? key : "MISC"];
const LINE = 4 * U; // шаг строк подписи — 4 единицы, как в чертеже
// единицы на схеме — латиницей, как в чертеже
const UNIT = { "А": "A", "В": "V", "кВт": "kW", "кВА": "kVA", "кА": "kA", "мм²": "mm²", "м": "m" };
// текст на схеме со сжатием 0,7; rot — повёрнут вдоль вертикального провода
const svgText = (x, y, s, anchor, rot) =>
  `<text transform="translate(${x} ${y})${rot ? " rotate(-90)" : ""} scale(.7 1)" text-anchor="${anchor}" style="font-size:${size(FONT.TERM[0])}px;fill:${FONT.TERM[1]};color:${FONT.TERM[1]}">${esc(s)}</text>`;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};

// символ-прямоугольник во всю ширину фаз: провода входят в него каждый на своей оси, как в нашем чертеже
// (нагрузка, ПЧ, блок питания); знаки внутри: ~ вход, ~ или = выход
const BOX = { LD: [], VF: ["~", "~"], PW: ["~", "="], MO: "M" };
const MOTOR_R = 10 * U; // двигатель — круг диаметром 20 единиц, фазы входят в него прямо, как в чертеже
const tone = (nm, U, base) => TONE[nm] || (U > 0 && U < 230 ? LOW : base);
// линии шины: L1…Ln, N, PE
const busLines = (a) => ["L1", "L2", "L3"].slice(0, +a.POL || 3).concat(a.NEUT === "NO" ? [] : ["N"], a.PE === "NO" ? [] : ["PE"]);
// линии точки: у шины — L1…Ln, N, PE; у аппарата на точке (АВР) — его полюсы; клеммы, автомат, выключатель — без линий
const headLines = (b) => (b.fam === "BB" ? busLines(b.attrs) : PERWIRE.includes(b.fam) ? null : cond(b));

// что из калькулятора рисуется на листе: аппараты, шины и точки с общим соединением, секционные аппараты; не аксессуары
const drawable = (b) => !!b.layer && !b.owner && !(b.head && b.conn !== "bus") && !!FAMILIES[b.fam];

// лист из калькулятора: расстановка как в нём, связи — как сейчас; точка слоя — свой ряд над рядом аппаратов
export function sheetFrom(p, g) {
  const items = {};
  const put = (b, it) => (items[b.id] = { ...it, ...look(b) });
  p.layers.forEach((l, li) => {
    const head = 2 * li - 1, row = 2 * li;
    const headed = M.hasHead(p, l);
    for (const s of headed ? l.segs : []) if (drawable(p.blocks[s.id])) put(p.blocks[s.id], { c: s.from, r: head, w: s.to - s.from + 1, head: true });
    for (const x of headed ? l.ties : []) put(p.blocks[x.id], { c: x.at, r: head, tie: true });
    for (const b of Object.values(p.blocks)) if (b.layer === l.id && !b.head && !b.tie && b.col != null && drawable(b)) put(b, { c: b.col, r: row });
  });
  // пустые ряды точек сверху не нужны
  const top = Math.min(...Object.values(items).map((it) => it.r), 0);
  for (const it of Object.values(items)) it.r -= top;
  return { items, links: calcLinks(p, g, items) };
}

// последний вид аппарата — лист помнит его на случай, если аппарат удалят в калькуляторе
const look = (b) => ({ fam: b.fam, tag: b.attrs.TAG1 || "", attrs: { ...b.attrs } });

// связи калькулятора между аппаратами листа: «кто питает>кого»
function calcLinks(p, g, items) {
  const out = [];
  for (const [id, ups] of Object.entries(g.up)) {
    if (!items[id] || !drawable(p.blocks[id])) continue;
    for (const f of ups) if (items[f] && drawable(p.blocks[f])) out.push(f + ">" + id);
  }
  return out;
}

export function createSheet(ctx, el, calcMod, kind) {
  const { col: COL_W, wx: WX, row: ROW_H, head: HEAD_H, multi: MULTI, lib: LIB } = KINDS[kind];
  let rows = [], cols = 0; // ряды листа: { y, h }; столбцов с запасом справа
  let diff = null; // расхождения с калькулятором
  el.classList.add("cad");
  el.dataset.kind = kind;
  el.style.setProperty("--g", G + "px");

  const p = () => ctx.p;
  const sheet = () => p().sheets?.[kind];
  const colX = (c) => X0 + c * COL_W;
  const tagOf = (b) => (b.of && p().blocks[b.of] ? p().blocks[b.of].attrs.TAG1 : b.attrs.TAG1) || "";
  // блок аппарата листа; удалённый в калькуляторе — по последнему виду, который запомнил лист
  const blockOf = (id) => {
    const b = p().blocks[id];
    if (b) return b;
    const it = sheet().items[id];
    return { id, fam: it.fam, attrs: { ...(DEFAULTS[it.fam] || {}), ...it.attrs, TAG1: it.tag }, head: !!it.head, tie: !!it.tie, conn: "bus", gone: true };
  };
  const tagOfId = (id) => (p().blocks[id] ? tagOf(p().blocks[id]) : sheet().items[id]?.tag || "?");

  el.addEventListener("click", (e) => {
    if (!p() || ctx.sel.type === "project") return;
    if (e.target.closest(".cell, .block, .seg, .tie, .dxf-hit, .pin, .line-hit")) return;
    ctx.select({ type: "project" });
  });

  // ---------- сравнение с калькулятором ----------
  function compare(pr, g) {
    const s = sheet();
    const now = new Set(calcLinks(pr, g, s.items));
    const have = new Set(s.links);
    const calcOnly = (id) => pr.blocks[id] && !pr.blocks[id].sheet;
    return {
      gone: Object.keys(s.items).filter((id) => !pr.blocks[id]),
      // силовой аппарат, поставленный прямо на лист, в калькуляторе не участвует
      sheetOnly: LIB === "power" ? Object.keys(s.items).filter((id) => pr.blocks[id]?.sheet === kind) : [],
      // на листе из чертежа аппарат уже нарисован, если на нём есть его место
      undrawn: Object.values(pr.blocks).filter((b) => drawable(b) && !b.noSheet && !s.items[b.id] && !s.dxf?.hits?.some((x) => x.id === b.id)),
      extra: s.links.filter((k) => !now.has(k) && k.split(">").every(calcOnly)),
      missing: [...now].filter((k) => !have.has(k)),
    };
  }

  // ---------- геометрия ----------
  const spans = (it) => (it.head ? it.w || 1 : 1);
  function layout(s) {
    const its = Object.values(s.items);
    const nr = Math.max(0, ...its.map((it) => it.r + 1)) + 1; // и пустой ряд снизу
    cols = Math.max(1, ...its.map((it) => it.c + spans(it))) + 1;
    rows = [];
    let y = 0;
    for (let r = 0; r < nr; r++) {
      const here = its.filter((it) => it.r === r);
      const hgt = here.some((it) => !it.head && !it.tie) || r === nr - 1 ? ROW_H : here.length ? HEAD_H : GAP_H;
      rows.push({ y, h: hgt, mid: y + G * Math.floor(hgt / G / 2) }); // середина — на линии сетки
      y += hgt;
    }
    return y;
  }
  // занятые клетки: «ряд,столбец» → id
  function occupied(s) {
    const m = new Map();
    for (const [id, it] of Object.entries(s.items)) if (!it.tie) for (let k = 0; k < spans(it); k++) m.set(it.r + "," + (it.c + k), id);
    return m;
  }
  // символ по описанию блока из каталога; нет — null, рисуется упрощённый
  const symOf = (b) => (MULTI ? BLOCKS.symbolOf(b) : null);
  // где у аппарата вход и выход провода
  function ends(it, b) {
    const r = rows[it.r];
    if (it.head || it.tie) return { top: r.mid, bot: r.mid };
    if (!MULTI) return { top: r.y + SMALL_TOP, bot: r.y + SMALL_TOP + 48 };
    const y = symOf(b);
    if (y) return { top: r.y + LARGE_TOP, bot: r.y + LARGE_TOP + y.len * U };
    const gm = largeGeom(b);
    const top = r.y + LARGE_TOP + gm.top * LK, bot = r.y + LARGE_TOP + gm.bot * LK;
    return isWhole(b.fam) ? { top: top - FAN, bot: bot + FAN, sym: [top, bot] } : { top, bot };
  }
  // прямоугольник символа: слева от оси первой фазы, сверху от верха клетки — в пикселях
  function boxOf(b) {
    const u = 1.5 * LK, span = (Math.max(cond(b).length, condOut(b).length) - 1) * PH_W;
    if (b.fam === "MO") return { x: span / 2 - MOTOR_R, y: LARGE_TOP + largeGeom(b).top * LK, w: 2 * MOTOR_R, h: 2 * MOTOR_R };
    const w = Math.max(span + 14, 30), y = LARGE_TOP + largeGeom(b).top * LK + 4 * u;
    return { x: span / 2 - w / 2, y, w, h: 38 * u };
  }
  function boxSym(b) {
    const { w, h } = boxOf(b), [a, z] = BOX[b.fam];
    if (b.fam === "MO") {
      const R = MOTOR_R, txt = (y, hh, s) => `<text transform="translate(${R} ${y}) scale(.7 1)" text-anchor="middle" style="font-size:${size(hh)}px;fill:${FONT.MISC[1]};color:${FONT.MISC[1]}">${s}</text>`;
      return `<svg class="sym" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><circle cx="${R}" cy="${R}" r="${R - 0.6}" fill="none" stroke="currentColor"/>${txt(R + 2 * U, 7, "M")}${b.attrs.PH === "1" ? "" : txt(R + 6.5 * U, 3.5, "3~")}</svg>`;
    }
    const wave = (x, y) => `M${x} ${y}c1.5-3 2.5-3 4 0s2.5 3 4 0`;
    const sign = (s, x, y) => (s === "~" ? wave(x, y) : s === "=" ? `M${x} ${y - 1.5}h8M${x} ${y + 1.5}h8` : "");
    const d = `M.6 .6H${w - 0.6}V${h - 0.6}H.6zM.6 ${h - 0.6}L${w - 0.6} .6${a ? sign(a, 3, 7) : ""}${z ? sign(z, w - 11, h - 7) : ""}`;
    return `<svg class="sym" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  }
  // выводы аппарата на листе: место и сторона выхода провода (-1 — вверх, 1 — вниз)
  function pins(it, b) {
    if (it.head || it.tie || !MULTI) return [];
    const r = rows[it.r], e = ends(it, b), y = symOf(b), x0 = colX(it.c) + WX, u = 1.5 * LK;
    const cx = y?.coil ? x0 + y.coil.x * U : x0 + (poles(b) * 14 + 9 - 13) * u;
    return termList(b).map((tm) => {
      const p = { tm, x: x0 + tm.i * PH_W, y: tm.side === "top" ? e.top : e.bot, d: tm.side === "top" ? -1 : 1 };
      if (tm.side === "nc") p.x = y ? x0 + y.ncX * U : x0 - 11 * u;
      if (tm.side === "coil") {
        const [t, z] = y?.coil ? [e.top, e.top + y.coil.len * U] : [r.y + LARGE_TOP + 16 * u, r.y + LARGE_TOP + 36 * u];
        Object.assign(p, { x: cx, y: tm.i ? z : t, d: tm.i ? 1 : -1 });
      }
      return p;
    });
  }

  // ---------- провода листа: трасса — по сетке, считается заново, только если что-то сдвинулось ----------
  let traced = { key: "" };
  function trace(s, linkPaths) {
    const at = new Map(), walls = new Set(), slow = new Set(); // вывод → место
    const cell = (v) => Math.round(v / G);
    for (const [id, it] of Object.entries(s.items)) {
      if (it.tie) continue;
      const r = rows[it.r];
      if (it.head) {
        for (let x = cell(colX(it.c)); x <= cell(colX(it.c + spans(it))); x++) for (let y = cell(r.y); y <= cell(r.y + r.h); y++) slow.add(x + "," + y);
        continue;
      }
      const b = blockOf(id), y = symOf(b), e = ends(it, b), x0 = colX(it.c) + WX, P = pins(it, b);
      for (const q of P) at.set(id + "|" + q.tm.key, q);
      const bx = !y && BOX[b.fam] ? boxOf(b) : null;
      const L = y ? y.left * U : bx ? bx.x : -8, R = y ? y.right * U : bx ? bx.x + bx.w : largeGeom(b).w * LK - 8;
      for (let x = Math.ceil((x0 + L) / G - 0.4); x <= Math.floor((x0 + R) / G + 0.4); x++) for (let v = Math.ceil(e.top / G); v <= Math.floor(e.bot / G); v++) walls.add(x + "," + v);
      for (let x = cell(colX(it.c)); x < cell(x0 + L); x++) for (let v = cell(r.y); v < cell(r.y + r.h); v++) slow.add(x + "," + v);
    }
    const net = LINES.nets(p());
    const list = (s.wires || []).filter((w) => at.has(w.a.join("|")) && at.has(w.z.join("|")));
    // выход — на первой линии сетки за выводом
    const door = (q) => ({ x: cell(q.x), y: q.d > 0 ? Math.floor(q.y / G + 1) : Math.ceil(q.y / G - 1), d: q.d });
    const jobs = list.map((w) => ({ net: net(w), from: door(at.get(w.a.join("|"))), to: door(at.get(w.z.join("|"))) }));
    const taken = linkPaths.map((pts, i) => ({ net: "link" + i, pts: pts.map(([x, y]) => [cell(x), cell(y)]).filter((q, k, a) => !k || q[0] !== a[k - 1][0] || q[1] !== a[k - 1][1]) }));
    const size = { w: cell(colX(cols)), h: cell(rows.at(-1).y + rows.at(-1).h) + 1 };
    const key = JSON.stringify([jobs, [...walls], [...slow].length, size, taken]);
    if (traced.key !== key) {
      // короткие — первыми: им обходить нечего
      const order = jobs.map((j, i) => [Math.abs(j.from.x - j.to.x) + Math.abs(j.from.y - j.to.y), i]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
      const got = LINES.route(order.map((i) => jobs[i]), { walls, slow, ...size, taken }), paths = [];
      order.forEach((i, k) => (paths[i] = got[k]));
      traced = { key, paths, dots: LINES.joints(jobs, paths) };
    }
    return { list, at, paths: traced.paths, dots: traced.dots };
  }

  // высота линии nm шины; у остального — сама точка
  function lineY(it, b, nm, def) {
    const L = MULTI && it.head && b.conn === "bus" ? headLines(b) : null;
    if (!L) return def;
    const k = L.indexOf(nm);
    if (k < 0) return null;
    const r = rows[it.r];
    return r.y + G * Math.max(0, Math.floor((r.h / G - (L.length - 1)) / 2)) + k * BUS_STEP; // линии — на сетке
  }

  // ---------- лист ----------
  function render() {
    el.innerHTML = "";
    const pr = p();
    if (!pr) return;
    const calc = calcMod.results();
    // первый раз — как в калькуляторе; дальше лист живёт сам
    if (!sheet()) {
      localize(pr); // щиты — по своим точкам, без ступенек
      (pr.sheets ||= {})[kind] = sheetFrom(pr, graph(pr));
      store.save(pr);
    }
    const s = sheet();
    for (const [id, it] of Object.entries(s.items)) if (pr.blocks[id]) Object.assign(it, look(pr.blocks[id]));
    diff = compare(pr, calc.g);
    const H = layout(s) + 6;
    const W = colX(cols);
    const grid = h("div", "grid sheet");
    grid.style.width = W + "px";
    grid.style.height = H + "px";
    const sel = ctx.sel;
    const wires = [], marks = new Map();
    const line = (d, color, extra = "") => wires.push(`<path d="${d}" stroke="${color || "var(--wire)"}" stroke-width="1.2" fill="none" ${extra}/>`);
    const color = (id) => calcMod.colorOf(id);
    const linkPaths = []; // где уже идут связи калькулятора — провода их обходят

    // знак точки на проводе: клемма — кружок, автомат и выключатель — свой символ, шина — точка подключения
    const mark = (it, b, x, y, c) => {
      if (!it.head || b.conn !== "bus") return;
      c ||= "var(--wire)";
      let m;
      const hh = MULTI ? 36 : 20; // символ на проводе
      if (b.fam === "T0") m = `<circle cx="${x}" cy="${y}" r="${MULTI ? 3.5 : 3}" fill="var(--soft)" stroke="${c}" stroke-width="1.2"/>`;
      else if (PERWIRE.includes(b.fam))
        m = `<rect x="${x - 3}" y="${y - hh / 2}" width="6" height="${hh}" fill="var(--soft)"/>` +
          small(b).replace('class="sym"', `x="${x - hh / 4}" y="${y - hh / 2}" style="color:${c}"`).replace('width="24" height="48"', `width="${hh / 2}" height="${hh}"`);
      else m = `<circle cx="${x}" cy="${y}" r="${MULTI ? 2.2 : 3}" fill="${c}"/>`;
      marks.set(x + "," + y, m);
    };

    // провод «a>b» листа: по проводнику на фазу; в другой столбец — вниз, вбок над аппаратом, снова вниз;
    // bad — такой связи в калькуляторе нет
    const wire = (key, bad) => {
      const [ia, ib] = key.split(">");
      const A = s.items[ia], B = s.items[ib];
      if (!A || !B || A.tie || B.tie) return;
      const a = blockOf(ia), b = blockOf(ib);
      // к шине — в столбце того, что к ней подключено
      const x1 = colX(A.head ? B.c : A.c) + WX, x2 = B.head ? x1 : colX(B.c) + WX;
      const y1 = ends(A, a).bot, y2 = ends(B, b).top;
      const names = !MULTI ? ["L1"] : A.head ? cond(b) : B.head ? condOut(a) : cond(b).slice(0, condOut(a).length);
      const U = calcMod.results().res[ia]?.U ?? calcMod.results().res[ib]?.U;
      const n = names.length;
      names.forEach((nm, i) => {
        const ya = lineY(A, a, nm, y1), yb = lineY(B, b, nm, y2);
        if (ya == null || yb == null) return;
        const xi = x1 + i * PH_W, xj = x2 + i * PH_W;
        const c = bad ? BAD : pr.wires?.[key]?.COLOR || tone(nm, U, color(ia));
        // жилы не пересекаются: при уходе вправо первой поворачивает правая
        const ym = yb - 10 - (xj > xi ? i : n - 1 - i) * 4;
        linkPaths.push(xi === xj ? [[xi, ya], [xi, yb]] : [[xi, ya], [xi, ym], [xj, ym], [xj, yb]]);
        line(xi === xj ? `M${xi} ${ya}V${yb}` : `M${xi} ${ya}V${ym}H${xj}V${yb}`, c, bad ? 'stroke-dasharray="4 3"' : "");
        if (!bad) {
          mark(A, a, xi, ya, c);
          mark(B, b, xj, yb, c);
        }
      });
    };
    const extra = new Set(diff.extra);
    for (const k of s.links) wire(k, extra.has(k) || k.split(">").some((id) => !pr.blocks[id]));
    // связь калькулятора, которой нет на листе, — тонкий красный пунктир от выхода к входу
    for (const k of diff.missing) {
      const [ia, ib] = k.split(">");
      const A = s.items[ia], B = s.items[ib];
      const xa = colX(A.head ? B.c : A.c) + WX, xb = B.head ? xa : colX(B.c) + WX;
      line(`M${xa} ${ends(A, blockOf(ia)).bot}L${xb} ${ends(B, blockOf(ib)).top}`, BAD, 'stroke-dasharray="2 3" opacity=".8"');
    }

    const on = (id) => (sel.type === "block" || sel.type === "item") && sel.id === id;
    const occ = occupied(s);
    for (const [id, it] of Object.entries(s.items)) {
      const b = blockOf(id);
      const r = rows[it.r];
      const pick = () => ctx.select(b.gone ? { type: "item", id } : { type: "block", id });
      if (it.head) {
        const multi = MULTI || PERWIRE.includes(b.fam);
        const d = h("div", "seg" + (multi ? " multi" : "") + (on(id) ? " on" : "") + (b.gone ? " gone" : ""));
        d.style.left = colX(it.c) + 4 + "px";
        d.style.top = r.y + "px";
        d.style.height = r.h + "px";
        d.style.width = spans(it) * COL_W - 8 + "px";
        const label = `${tagOf(b)} ${famName(b.fam, getLang())}${b.attrs.IN ? " " + b.attrs.IN + " A" : ""}`;
        const bar = b.gone ? BAD : color(id);
        d.innerHTML = `<div class="bar"${bar ? ` style="background:${bar}"` : ""}></div><div class="lab">${esc(label)}</div>`;
        drag(d, id, pick);
        grid.append(d);
        // шина — по линии на фазу, имена линий у левого торца
        for (const nm of (MULTI && headLines(b)) || []) {
          const y = lineY(it, b, nm);
          line(`M${colX(it.c) + 40} ${y}H${colX(it.c + spans(it)) - 10}`, b.gone ? BAD : tone(nm, calcMod.results().res[id]?.U, color(id)), b.gone ? 'stroke-dasharray="4 3"' : "");
          // у шины постоянного тока — плюс и минус
          wires.push(svgText(colX(it.c) + 20, y + 4, /V\s*DC/i.test(b.attrs.DESC1 || "") ? { L1: "+", N: "−" }[nm] || nm : nm, "start"));
        }
        continue;
      }
      if (it.tie) {
        const d = h("div", "tie" + (on(id) ? " on" : "") + (b.gone ? " gone" : ""), small(b).replace('width="24" height="48"', 'width="13" height="26"'));
        d.style.left = colX(it.c) + "px";
        // все фазы — разрыв на всю высоту шины; одна линия — знак на ней
        if (MULTI) {
          d.style.top = r.y + "px";
          d.style.height = r.h + "px";
        } else d.style.top = r.mid - 15 + "px";
        drag(d, id, pick);
        grid.append(d);
        continue;
      }
      const cell = h("div", "cell");
      cell.style.left = colX(it.c) + "px";
      cell.style.top = r.y + "px";
      cell.style.width = COL_W + "px";
      cell.style.height = r.h + "px";
      cell.dataset.r = it.r;
      cell.dataset.c = it.c;
      cell.append(blockEl(b, on(id), pick));
      grid.append(cell);
      if (MULTI) termLabels(it, b, wires);
      // символ целиком: фазы сходятся к его оси сверху и расходятся снизу — если на листе есть провод
      const e = ends(it, b);
      if (e.sym && !b.gone) {
        const x = colX(it.c) + WX, cx = x + ((cond(b).length - 1) * PH_W) / 2;
        // в прямоугольник — прямо, каждый провод на своей оси
        const bx = BOX[b.fam] && boxOf(b);
        const to = (i) => (bx ? x + i * PH_W : cx), y0 = bx ? r.y + bx.y + 1 : e.sym[0], y1 = bx ? r.y + bx.y + bx.h - 1 : e.sym[1]; // до линии рамки
        // у двигателя — до окружности
        const dx = (i) => i * PH_W - bx.x - MOTOR_R;
        const top = (i) => (b.fam === "MO" ? r.y + bx.y + MOTOR_R - Math.sqrt(Math.max(0, MOTOR_R ** 2 - dx(i) ** 2)) : y0);
        if (s.links.some((k) => k.endsWith(">" + id)) || s.wires?.some((w) => [w.a, w.z].some((q) => q[0] === id && termList(b).some((x) => x.key === q[1] && x.side === "top")))) cond(b).forEach((nm, i) => line(`M${x + i * PH_W} ${e.top}L${to(i)} ${top(i)}`, tone(nm, 0, color(id))));
        // у блока питания выводы есть и без провода дальше — к ним подписаны + и −
        if (s.links.some((k) => k.startsWith(id + ">")) || b.fam === "PW" || s.wires?.some((w) => [w.a, w.z].some((q) => q[0] === id && termList(b).some((x) => x.key === q[1] && x.side === "bot")))) condOut(b).forEach((nm, i) => line(`M${to(i)} ${y1}L${x + i * PH_W} ${e.bot}`, tone(nm, calcMod.results().res[id]?.U, color(id))));
      }
    }
    // пустые клетки: выбрать место или перетащить сюда
    rows.forEach((r, ri) => {
      for (let c = 0; c < cols; c++) {
        if (occ.has(ri + "," + c)) continue;
        const cell = h("div", "cell empty" + (sel.type === "spot" && sel.r === ri && sel.c === c ? " on" : ""));
        cell.style.left = colX(c) + "px";
        cell.style.top = r.y + "px";
        cell.style.width = COL_W + "px";
        cell.style.height = r.h + "px";
        cell.dataset.r = ri;
        cell.dataset.c = c;
        cell.onclick = () => ctx.select({ type: "spot", r: ri, c });
        grid.append(cell);
      }
    });
    if (MULTI) drawLines(s, grid, wires, linkPaths, W, H);
    // рамки щитов
    const framed = Object.entries(s.items).filter(([, it]) => !it.tie).map(([id, it]) => ({ r: it.r, c: it.c, w: spans(it), loc: pr.blocks[id] ? placeOf(pr, calc.g, id) : "" }));
    const rowY = (r) => (rows[r] ? rows[r].y : rows.at(-1).y + rows.at(-1).h);
    grid.insertAdjacentHTML("afterbegin", `<svg class="wires" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${framesSvg(framed, colX, rowY)}${wires.join("")}${[...marks.values()].join("")}</svg>`);
    el.append(h("div", "fold-row"), grid);
    if (s.dxf) el.append(drawing(s.dxf));
    // сетка всего поля — через оси фаз
    el.style.backgroundPosition = `${grid.offsetLeft + ((X0 + WX) % G)}px ${grid.offsetTop}px`;
  }

  // провода и выводы, за которые их тянут
  function drawLines(s, grid, wires, linkPaths, W, H) {
    const T = trace(s, linkPaths), hits = [];
    const busy = new Set(T.list.flatMap((w) => [w.a.join("|"), w.z.join("|")]));
    const linked = LINES.ends(p());
    T.list.forEach((w, i) => {
      const a = T.at.get(w.a.join("|")), z = T.at.get(w.z.join("|")), pts = T.paths[i].map(([x, y]) => [x * G, y * G]);
      const all = [[a.x, a.y], ...pts, [z.x, z.y]];
      const d = "M" + all.map((q) => q.join(" ")).join("L"), on = ctx.sel.type === "line" && ctx.sel.id === w.id;
      wires.push(`<path d="${d}" stroke="${esc(w.COLOR || "var(--wire)")}" fill="none"${on ? ' class="line-on"' : ""}/>`);
      hits.push(`<path class="line-hit${on ? " on" : ""}" data-id="${w.id}" d="${d}"/>`);
      if (!w.WIRENO) return;
      // номер — над самым длинным участком
      let k = 1;
      const len = (j) => Math.abs(all[j][0] - all[j - 1][0]) + Math.abs(all[j][1] - all[j - 1][1]);
      for (let j = 2; j < all.length; j++) if (len(j) > len(k)) k = j;
      const mx = (all[k][0] + all[k - 1][0]) / 2, my = (all[k][1] + all[k - 1][1]) / 2;
      wires.push(all[k][1] === all[k - 1][1] ? svgText(mx, my - 3, w.WIRENO, "middle") : svgText(mx - 3, my, w.WIRENO, "middle", true));
    });
    for (const [x, y] of T.dots) wires.push(`<circle cx="${x * G}" cy="${y * G}" r="2.4" fill="var(--wire)" stroke="none"/>`);
    grid.insertAdjacentHTML("beforeend", `<svg class="hits line-hits" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${hits.join("")}</svg>`);
    for (const e of grid.querySelectorAll(".line-hit")) e.onclick = () => ctx.select({ type: "line", id: e.dataset.id });
    for (const [k, q] of T.at) {
      if (!p().blocks[k.split("|")[0]]) continue;
      const e = h("button", "pin" + (busy.has(k) || linked.get(k) ? "" : " free"));
      e.dataset.k = k;
      if (ctx.sel.pins?.includes(k)) e.classList.add("spot");
      e.style.left = q.x + "px";
      e.style.top = q.y + "px";
      e.onpointerdown = (ev) => pull(ev, e, grid);
      grid.append(e);
    }
  }
  // провести провод: тянуть от вывода к выводу или нажать один, потом другой; Esc или нажатие мимо — отменить
  let pulling = null;
  function pull(e, from, grid) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (pulling) return pulling.done(from);
    const sx = e.clientX, sy = e.clientY, x0 = parseFloat(from.style.left), y0 = parseFloat(from.style.top);
    const band = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    band.classList.add("wires", "band");
    grid.append(band);
    from.classList.add("on");
    const pinAt = (m) => document.elementsFromPoint(m.clientX, m.clientY).find((n) => n.matches?.(".pin"));
    const move = (m) => {
      const r = grid.getBoundingClientRect(), z = r.width / grid.offsetWidth;
      band.innerHTML = `<path d="M${x0} ${y0}L${(m.clientX - r.left) / z} ${(m.clientY - r.top) / z}" fill="none" stroke="var(--accent)" stroke-dasharray="4 3"/>`;
    };
    const stop = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointerdown", away, true);
      removeEventListener("keydown", esc_, true);
      band.remove();
      from.classList.remove("on");
      pulling = null;
    };
    const done = (to) => {
      stop();
      if (!to || to === from) return;
      const w = LINES.connect(sheet(), from.dataset.k.split("|"), to.dataset.k.split("|"));
      if (!w) return ctx.toast(t("lnExists"));
      // номер потенциала уже есть — провод его получает
      const net = LINES.nets(p()), no = LINES.wiresOf(p()).find((x) => x.WIRENO && net(x) === net(w))?.WIRENO;
      if (no) w.WIRENO = no;
      ctx.sel = { type: "line", id: w.id };
      ctx.change();
    };
    const up = (m) => {
      const to = pinAt(m);
      if (to === from || (!to && Math.hypot(m.clientX - sx, m.clientY - sy) < 6)) return; // просто нажали — ждём второй вывод
      done(to);
    };
    const away = (m) => m.target !== from && !pinAt(m) && stop();
    const esc_ = (k) => {
      if (k.key !== "Escape") return;
      k.stopPropagation();
      stop();
    };
    pulling = { done };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", esc_, true);
  }

  // маркировка выводов: вдоль провода слева от него, снизу вверх, как TERMnn вертикального символа ACE;
  // входы — над выводом, выходы — под ним (у символа целиком — от точки, где фазы расходятся)
  function termLabels(it, b, out) {
    const r = rows[it.r], e = ends(it, b), u = 1.5 * LK; // пикселей в единице крупного символа
    const x0 = colX(it.c) + WX;
    // символ из каталога: маркировка — внутри габарита, у конца вывода, как в описаниях блоков
    if (symOf(b)) {
      for (const q of pins(it, b)) if (shown(b, q.tm.key)) out.push(svgText(q.x - U, q.y - q.d * U, termOf(b, q.tm), q.d < 0 ? "end" : "start", true));
      return;
    }
    // выводы — атрибуты TERMnn, видимые; катушка контактора — A1 над ней, A2 под ней
    const cx = x0 + (poles(b) * 14 + 9 - 13) * u;
    const cy = (v) => r.y + LARGE_TOP + (v + 4) * u;
    for (const tm of termList(b)) {
      if (!shown(b, tm.key)) continue;
      const s = termOf(b, tm), x = x0 + tm.i * PH_W - 2;
      if (tm.side === "top") out.push(svgText(x, e.top - 2, s, "start", true));
      else if (tm.side === "bot") out.push(svgText(x, e.bot + 2, s, "end", true));
      else if (tm.side === "nc") out.push(svgText(x0 - 11 * u - 2, e.bot + 2, s, "end", true));
      else out.push(svgText(cx, tm.i ? cy(28) + 3 * U : cy(16) - 2, s, "middle"));
    }
  }

  // строки подписи, как у AutoCAD Electrical: установка и место, обозначение, параметры, описания, производитель, артикул,
  // свои атрибуты — только заполненные и видимые; характеристика автомата — в строке тока
  function labelLines(b) {
    const a = b.attrs;
    const order = ["INST", "LOC", "TAG1", ...ATTRS.filter((x) => x.unit || x.type === "sel").map((x) => x.key), "DESC1", "DESC2", "DESC3", "MFG", "CAT", "CATDESC", "ASSYCODE", ...(p().attrs || []).map((x) => x.key)];
    const val = (k) => {
      const d = ATTRS.find((x) => x.key === k);
      const v = k === "TAG1" ? tagOf(b) : a[k];
      if (v == null || v === "" || !shown(b, k)) return "";
      if (d?.say) return t(d.say + v);
      if (k === "SEC") return `${v} mm²`; // «5G6» — жилы и сечение, а не число с припиской
      // единица — сразу за числом: 24 DC → 24V DC
      return d?.unit ? String(v).replace(/^([\d.,]+)\s*(.*)$/, (_, n, rest) => `${n}${UNIT[d.unit] || d.unit}${rest ? " " + rest : ""}`) : String(v);
    };
    const rate = (k) => ATTRS.find((x) => x.key === k && (x.unit || x.type === "sel"));
    const out = [], rates = [];
    for (const k of new Set(order)) {
      if (k === "CURVE" || k === "COLOR") continue;
      let s = val(k);
      if (k === "IN" && s && val("CURVE")) s += " " + val("CURVE");
      else if (k === "IN" && !s && val("CURVE")) s = val("CURVE");
      if (!s) continue;
      if (!rate(k)) out.push({ key: k, text: s });
      else if (ATTRS.find((x) => x.key === k).unit) rates.push(s);
      else out.push({ key: "RATE", text: s });
    }
    if (rates.length) out.splice(out.findIndex((l) => !["INST", "LOC", "TAG1", "RATE"].includes(l.key)) >>> 0, 0, { key: "RATE", text: rates.join("; ") });
    return out;
  }

  function blockEl(b, on, pick) {
    const d = h("div", "block" + (on ? " on" : "") + (b.gone ? " gone" : ""));
    const L = labelLines(b);
    const above = L.filter((l) => l.key === "INST" || l.key === "LOC").length; // строка обозначения — на середине символа
    const txt = L.map((l) => {
      const [hh, c] = styleOf(l.key);
      return `<div style="font-size:${size(hh)}px;color:${c}"><span>${esc(l.text)}</span></div>`;
    }).join("");
    const color = b.gone ? BAD : calcMod.colorOf(b.id);
    const left = `left:4px;right:${COL_W - WX + 18}px`;
    if (!MULTI) {
      d.innerHTML = `<div class="sym" style="left:${WX - 14}px;top:${SMALL_TOP - 2}px${color ? ";color:" + color : ""}">${small(b)}</div><div class="txt" style="${left};top:${SMALL_TOP + 24 - (above + 0.5) * LINE - 2}px">${txt}</div>`;
      drag(d, b.id, pick);
      return d;
    }
    if (BOX[b.fam]) {
      const bx = boxOf(b);
      d.innerHTML = `<div class="sym" style="left:${WX + bx.x - 2}px;top:${bx.y - 2}px;width:${bx.w}px;height:${bx.h}px${color ? ";color:" + color : ""}">${boxSym(b)}</div><div class="txt" style="${left};top:${bx.y + bx.h / 2 - (above + 0.5) * LINE - 2}px">${txt}</div>`;
      drag(d, b.id, pick);
      return d;
    }
    const y = symOf(b);
    if (y) {
      const w = COL_W - WX + Math.max(18, 6 - y.left * U);
      d.innerHTML = `<div class="sym" style="left:${WX + y.left * U - 2}px;top:${LARGE_TOP - 2}px${color ? ";color:" + color : ""}">${BLOCKS.svg(y, U)}</div><div class="txt" style="left:4px;right:${w}px;top:${LARGE_TOP + (y.len / 2) * U - (above + 0.5) * LINE - 2}px">${txt}</div>`;
      drag(d, b.id, pick);
      return d;
    }
    const gm = largeGeom(b);
    const off = isWhole(b.fam) ? ((cond(b).length - 1) * PH_W) / 2 : 0; // символ целиком — посередине фаз
    d.innerHTML = `<div class="sym" style="left:${WX + off - gm.ax * LK - 2}px;top:${LARGE_TOP - 2}px;width:${gm.w * LK}px;height:${gm.h * LK}px${color ? ";color:" + color : ""}">${large(b).replace(/width="[\d.]+" height="[\d.]+"/, 'width="100%" height="100%"')}</div><div class="txt" style="${left};top:${LARGE_TOP + ((gm.top + gm.bot) / 2) * LK - (above + 0.5) * LINE - 2}px">${txt}</div>`;
    drag(d, b.id, pick);
    return d;
  }

  // ---------- перетаскивание: аппарат по листу, новый — из барабана ----------
  function drag(node, id, onClick) {
    node.dataset.id = id;
    node.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY;
      const move = (m) => {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
        off();
        startDrag({ id }, m);
      };
      const up = () => {
        off();
        onClick();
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

  function startDrag(payload, e) {
    const pr = p();
    if (!pr || !sheet()) return;
    const f = payload.id ? blockOf(payload.id).fam : payload.fam;
    const ghost = h("div", "ghost", `${icon(f)}<span>${esc(payload.id ? tagOfId(payload.id) : famName(f, getLang()))}</span>`);
    document.body.append(ghost);
    let target = null;
    const move = (m) => {
      ghost.style.left = m.clientX + 12 + "px";
      ghost.style.top = m.clientY + 8 + "px";
      target?.classList.remove("drop");
      target = document.elementsFromPoint(m.clientX, m.clientY).find((n) => n.matches?.(".sheet .cell.empty")) || null;
      target?.classList.add("drop");
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      ghost.remove();
      target?.classList.remove("drop");
      if (!target) return;
      const spot = { r: +target.dataset.r, c: +target.dataset.c };
      if (payload.id) moveTo(payload.id, spot);
      else if (fits(payload.fam)) add(payload.fam, payload.attrs, spot, payload.point);
    };
    move(e);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  }

  // переставить: шина помещается целиком, иначе укорачивается до свободного места
  function moveTo(id, spot) {
    const s = sheet(), it = s.items[id];
    const occ = occupied(s);
    if (it.head) {
      let w = 0;
      while (w < spans(it) && (!occ.has(spot.r + "," + (spot.c + w)) || occ.get(spot.r + "," + (spot.c + w)) === id)) w++;
      it.w = Math.max(1, w);
    }
    Object.assign(it, spot);
    ctx.change();
  }

  // свободная клетка: выбранная или первая в нижнем ряду аппаратов
  function freeSpot() {
    const s = sheet(), occ = occupied(s);
    if (ctx.sel.type === "spot" && !occ.has(ctx.sel.r + "," + ctx.sel.c)) return { r: ctx.sel.r, c: ctx.sel.c };
    const r = Math.max(0, rows.length - 1);
    let c = 0;
    while (occ.has(r + "," + c)) c++;
    return { r, c };
  }

  // своя библиотека листа: схема управления — аппараты управления и клеммы, силовые листы — всё, кроме управления
  function fits(f) {
    const ok = LIB === "control" ? CONTROL.includes(f) || f === "T0" : !CONTROL.includes(f) || f === "PW";
    if (!ok) ctx.toast(t(LIB === "control" ? "controlOnly" : "powerOnly"));
    return ok;
  }
  // аппарат прямо на лист; шина и аппарат из группы «Точка» — участком точки
  function add(f, attrs, spot = freeSpot(), point = false) {
    const pr = p();
    if (kind === "control" && f === "T0" && !point) attrs = { POLES: "1", ...attrs }; // в цепи управления — одна клемма
    const head = point || f === "BB";
    const b = M.makeBlock(pr, f, head ? { sheet: kind, head: true, conn: "bus" } : { sheet: kind });
    if (attrs) Object.assign(b.attrs, attrs);
    sheet().items[b.id] = { ...spot, ...look(b), ...(head ? { head: true, w: 1 } : {}) };
    ctx.sel = { type: "block", id: b.id };
    ctx.change();
  }
  function place(f, attrs, point = false) {
    const pr = p();
    if (!pr || !sheet()) return;
    const sel = ctx.sel.type === "block" ? pr.blocks[ctx.sel.id] : null;
    // аксессуар — выбранному аппарату
    if (FAMILIES[f].kind === "acc") {
      if (!sel || sel.owner) return ctx.toast(t("accessories"));
      M.makeBlock(pr, f, { owner: sel.id });
      return ctx.change();
    }
    if (!fits(f)) return;
    // выбран аппарат этого листа — заменить
    if (sel?.sheet === kind && !sel.head) {
      M.replaceBlock(pr, sel.id, f);
      if (attrs) Object.assign(sel.attrs, attrs);
      return ctx.change();
    }
    add(f, attrs, freeSpot(), point);
  }

  // нарисовать аппарат калькулятора: на его место в калькуляторе, если там свободно; связи не проводятся
  function draw(id) {
    const pr = p(), s = sheet();
    const from = sheetFrom(pr, calcMod.results().g).items[id];
    const occ = occupied(s);
    let spot = from && !occ.has(from.r + "," + from.c) ? { r: from.r, c: from.c } : freeSpot();
    if (from?.tie) spot = { r: from.r, c: from.c };
    s.items[id] = { ...from, ...spot };
    if (from?.head) {
      let w = 0;
      while (w < from.w && !occupied(s).has(spot.r + "," + (spot.c + w))) w++;
      s.items[id].w = Math.max(1, w);
    }
  }

  // убрать с листа: аппарат калькулятора остаётся в проекте (уходит в «Не нарисованы»), поставленный прямо на лист — удаляется
  function unplace(id) {
    const pr = p(), s = sheet();
    delete s.items[id];
    s.links = s.links.filter((k) => !k.split(">").includes(id));
    LINES.drop(s, id);
    if (pr.blocks[id]?.sheet === kind) M.removeBlock(pr, id);
  }
  function removeSelected() {
    const sel = ctx.sel;
    if (sel.type === "line" && lineOf(sel.id)) {
      sheet().wires = sheet().wires.filter((w) => w.id !== sel.id);
      ctx.sel = { type: "project" };
      return ctx.change();
    }
    if ((sel.type === "block" || sel.type === "item") && sheet()?.items[sel.id]) {
      unplace(sel.id);
      ctx.sel = { type: "project" };
      ctx.change();
    }
  }

  // ---------- левая панель: карточка аппарата — общая с калькулятором; без выбора — расхождения ----------
  function side(title, body, tools) {
    const pr = p();
    if (!pr || !sheet()) return;
    const sel = ctx.sel;
    if (sel.type === "block" && pr.blocks[sel.id]) {
      calcMod.side(title, body, tools);
      tools.innerHTML = "";
      if (sheet().items[sel.id]) {
        const del = h("button", "ibtn", UI.trash);
        del.title = t(pr.blocks[sel.id].sheet === kind ? "removeBlock" : "unplace");
        del.onclick = removeSelected;
        tools.append(del);
        if (MULTI) symbolPart(pr.blocks[sel.id], body);
      }
      return;
    }
    if (sel.type === "line" && lineOf(sel.id)) return lineCard(lineOf(sel.id), title, body, tools);
    title.innerHTML = `${UI[kind]}<span>${esc(t(kind))}</span>`;
    body.innerHTML = "";
    tools.innerHTML = "";
    const d = diff || compare(pr, calcMod.results().g);
    const act = (text, onClick) => {
      const b = h("button", "tbtn", `<span>${esc(text)}</span>`);
      b.onclick = (e) => {
        e.stopPropagation();
        onClick();
        ctx.change();
      };
      return b;
    };
    const item = (box, id, text, button) => {
      const b = pr.blocks[id];
      const it = h("div", "acc-item diff", `${icon(b?.fam || sheet().items[id]?.fam || "BUS")}<span>${esc(text)}</span>`);
      it.onclick = () => ctx.select(b ? { type: "block", id } : { type: "item", id });
      it.append(button);
      box.append(it);
    };
    const pair = (k) => k.split(">").map(tagOfId).join(" → ");
    const cp = partBox(body, "components", "");
    cp.previousSibling.textContent = `${t("components")} · ${COMP.fill(cp, pr, ctx, ctx.sel)}`;
    const sp = partBox(body, "spec", "");
    sp.previousSibling.textContent = `${t("spec")} · ${SPEC.panel(sp, pr, ctx)}`;
    const bad = M.foreignMakers(pr);
    const n = d.gone.length + d.sheetOnly.length + d.extra.length + d.missing.length + bad.length;
    const mm = partBox(body, "mismatch", `${t("mismatch")} · ${n}`);
    for (const id of d.gone) item(mm, id, `${tagOfId(id)} — ${t("goneInCalc")}`, act(t("unplace"), () => unplace(id)));
    for (const id of d.sheetOnly) item(mm, id, `${tagOfId(id)} — ${t("notInCalc")}`, act(t("removeBlock"), () => unplace(id)));
    for (const k of d.extra) item(mm, k.split(">")[1], `${pair(k)} — ${t("extraLink")}`, act(t("unplace"), () => (sheet().links = sheet().links.filter((x) => x !== k))));
    for (const k of d.missing) item(mm, k.split(">")[1], `${pair(k)} — ${t("missingLink")}`, act(t("drawLink"), () => sheet().links.push(k)));
    for (const [b, o] of bad) item(mm, b.id, `${b.attrs.TAG1} · ${b.attrs.MFG} — ${t("otherMaker")} ${o.attrs.TAG1} · ${o.attrs.MFG}`, h("span"));
    const ud = partBox(body, "undrawn", `${t("undrawn")} · ${d.undrawn.length}`);
    for (const b of d.undrawn) item(ud, b.id, `${tagOf(b)} · ${famName(b.fam, getLang())}`, act(t("drawIt"), () => draw(b.id)));
    if (d.undrawn.length > 1) ud.append(act(t("drawAll"), () => d.undrawn.forEach((b) => draw(b.id))));
    if (MULTI) linesPart(body, act);
    const again = act(t("redrawSheet"), () => {});
    again.onclick = () => {
      if (!confirm(t("confirmRedraw"))) return;
      // провода остаются у тех, кто остался на листе
      const was = pr.sheets[kind], now = (localize(pr), sheetFrom(pr, graph(pr)));
      now.wires = (was.wires || []).filter((w) => now.items[w.a[0]] && now.items[w.z[0]]);
      if (was.dxf) now.dxf = was.dxf;
      pr.sheets[kind] = now;
      ctx.change();
    };
    const r = h("div", "row");
    r.append(again);
    body.append(r);
  }
  // ---------- символ аппарата, контакты реле ----------
  function symbolPart(b, body) {
    const box = h("div"), names = BLOCKS.choices(b);
    box.insertAdjacentHTML("beforeend", `<div class="sec">${esc(t("symbol"))}</div>`);
    const now = symOf(b);
    if (names.length) {
      const s = h("select", "inp");
      s.append(new Option(t("symUsual"), ""), ...names.map((n) => new Option(n, n)));
      s.value = names.includes(b.sym) ? b.sym : "";
      s.onchange = () => {
        if (s.value) b.sym = s.value;
        else delete b.sym;
        ctx.change();
      };
      box.append(s);
      if (now) box.append(h("div", "sym-view cad", BLOCKS.svg(now, U)), h("div", "muted look-src", esc(now.name)));
    } else if (!BLOCKS.count()) box.append(h("div", "muted look-none", esc(t("symNone"))));
    if (kind === "control" && ["KA", "MS"].includes(b.fam) && !b.of) {
      const c = h("button", "tbtn", `${UI.plus}<span>${esc(t("addContact"))}</span>`);
      c.onclick = () => addContact(b);
      const r = h("div", "row");
      r.append(c);
      box.append(r);
    }
    if (box.children.length > 1) body.children[0] ? body.children[0].after(box) : body.append(box);
  }
  // контакт реле или контактора — отдельный символ с тем же обозначением, номер — следующий по порядку
  function addContact(b) {
    const pr = p(), used = Object.values(pr.blocks).filter((x) => x.of === b.id).map((x) => x.place || 1);
    let place = 1;
    while (used.includes(place)) place++;
    const c = M.makeBlock(pr, "KA", { sheet: kind, of: b.id, place });
    b.master = true;
    c.attrs = { TAG1: c.attrs.TAG1, CONTACT: "NO" };
    sheet().items[c.id] = { ...freeSpot(), ...look(c) };
    ctx.sel = { type: "block", id: c.id };
    ctx.change();
  }

  // ---------- провод: карточка; список проводов листа, номера, выводы без провода ----------
  const lineOf = (id) => sheet()?.wires?.find((w) => w.id === id);
  const lineName = (w) => `${LINES.endName(p(), w.a)} → ${LINES.endName(p(), w.z)}`;
  function lineCard(w, title, body, tools) {
    title.innerHTML = `${icon("BUS")}<span>${esc(lineName(w))}</span>`;
    body.innerHTML = "";
    tools.innerHTML = "";
    const del = h("button", "ibtn", UI.trash);
    del.title = t("lnRemove");
    del.onclick = removeSelected;
    tools.append(del);
    for (const k of ["WIRENO", "SEC", "MAT", "LEN", "COLOR"]) {
      const a = ATTRS.find((x) => x.key === k);
      const i = h(a.type === "sel" ? "select" : "input", "inp wide");
      if (a.type === "sel") i.append(new Option("", ""), ...a.opts.map((o) => new Option(o, o)));
      if (a.type === "color") i.type = "color";
      i.value = w[k] ?? (a.type === "color" ? "#c0c0c0" : "");
      i.onchange = () => {
        const v = i.value.trim();
        if (k === "WIRENO") LINES.setNumber(p(), w, v);
        else if (v === "") delete w[k];
        else w[k] = v;
        ctx.change();
      };
      const r = h("div", "row", `<span class="muted">${esc(a[getLang()] || a.ru)}${a.unit ? ` <span class="unit">${a.unit}</span>` : ""}</span>`);
      r.append(i);
      body.append(r);
    }
  }
  function linesPart(body, act) {
    const pr = p(), s = sheet(), list = s.wires || [];
    const entry = (box, text, go) => {
      const it = h("div", "acc-item", `<span>${esc(text)}</span>`);
      it.onclick = go;
      box.append(it);
    };
    const box = partBox(body, "lines", `${t("lines")} · ${list.length}`);
    box.append(h("div", "muted look-src", esc(t("lnHint"))));
    for (const w of list) entry(box, `${w.WIRENO || t("noNumber")} · ${lineName(w)}`, () => ctx.select({ type: "line", id: w.id }));
    if (list.length) {
      const r = h("div", "row");
      r.append(act(t("lnNumber"), () => ctx.toast(`${t("lnNumbered")}: ${LINES.number(pr)}`)));
      box.append(r);
    }
    const bad = LINES.clashes(pr);
    if (bad.length) {
      const cb = partBox(body, "clash", `${t("lnClash")} · ${bad.length}`);
      for (const c of bad) entry(cb, `${c.text} — ${t(c.code)}`, () => lineOf(c.wire.id) && ctx.select({ type: "line", id: c.wire.id }));
    }
    // незаконченное — только у цепей управления: у силовых аппаратов связи ведёт калькулятор
    if (kind !== "control" || !list.length) return;
    const n = LINES.ends(pr), open = [];
    for (const id of Object.keys(s.items)) {
      const b = pr.blocks[id];
      if (b?.sheet === kind && !b.head) for (const x of termList(b)) if (!n.get(id + "|" + x.key)) open.push([id, x.key]);
    }
    const ob = partBox(body, "open", `${t("lnOpen")} · ${open.length}`);
    for (const e of open) entry(ob, LINES.endName(pr, e), () => ctx.select({ type: "block", id: e[0] }));
  }

  // раздел со своим заголовком; пустой — только заголовок
  function partBox(body, key, text) {
    body.insertAdjacentHTML("beforeend", `<div class="sec">${esc(text)}</div>`);
    const box = h("div", "part");
    if (key !== "components" && key !== "spec") limit(box, key);
    body.append(box, grip(key));
    return box;
  }

  // листы чертежа, импортированного из AutoCAD, — как есть, ниже листа Volt; аппарат на них (и на Layout) — нажать, чтобы выбрать
  let dxfEl = null, dxfKey = "";
  function drawing(d) {
    if (dxfKey !== d.key) {
      dxfKey = d.key;
      dxfEl = h("div", "dxf");
      dxfEl.style.width = d.w + "px";
      dxfEl.style.height = d.h + "px";
      DXF.tiles(d.key).then((list) => {
        if (dxfKey !== d.key) return;
        // файл сохранён без исходного чертежа — нечего и выбирать
        if (!list.length) for (const e of dxfEl.querySelectorAll(".dxf-hit")) e.remove();
        for (const x of list) {
          const tile = h("div", "dxf-sheet", x.svg);
          Object.assign(tile.style, { left: x.x + "px", top: x.y + "px", width: x.w + "px", height: x.h + "px" });
          dxfEl.prepend(tile);
        }
      });
      for (const x of d.hits) {
        const e = h("div", "dxf-hit");
        e.dataset.id = x.id;
        Object.assign(e.style, { left: x.x - 2 + "px", top: x.y - 2 + "px", width: x.w + 4 + "px", height: x.h + 4 + "px" });
        e.onclick = () => p().blocks[x.id] && ctx.select({ type: "block", id: x.id });
        dxfEl.append(e);
      }
    }
    const id = ctx.sel.type === "block" ? ctx.sel.id : null;
    // пришли по ссылке на вывод — кружок на нём, а из мест аппарата подсвечено только ближнее
    const spots = (id && ctx.sel.spots) || [];
    const off = (x, at) => Math.hypot(Math.max(x.x - at.x, 0, at.x - x.x - x.w), Math.max(x.y - at.y, 0, at.y - x.y - x.h));
    const near = new Set(spots.map((at) => d.hits.filter((x) => x.id === id).sort((a, b) => off(a, at) - off(b, at))[0]));
    for (const e of dxfEl.querySelectorAll(".dxf-pin")) e.remove();
    for (const at of spots) {
      const pin = h("div", "dxf-pin");
      Object.assign(pin.style, { left: at.x + "px", top: at.y + "px" });
      dxfEl.append(pin);
    }
    const hitEls = dxfEl.querySelectorAll(".dxf-hit");
    for (const [i, e] of [...hitEls].entries()) {
      e.classList.toggle("on", e.dataset.id === id && (!near.size || near.has(d.hits[i])));
      e.hidden = !p().blocks[e.dataset.id];
    }
    return dxfEl;
  }

  return { render, side, place, startDrag, removeSelected };
}
