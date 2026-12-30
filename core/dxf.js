// Импорт чертежа AutoCAD (DXF — «Сохранить как» в AutoCAD): все листы — разом на поле «Схема управления»,
// аппараты чертежа (вставки блоков с атрибутом TAG1 или TAG1F) — блоками проекта, Layout чертежа — их внешним видом.
// Лист — вставка рамки (атрибут WD_TB или имя блока «рамка/штамп/frame/title»); что вне рамок — отдельным листом.
// Внешний вид аппарата на Layout ищется так: вставка с атрибутом P_TAG1 (посадочное место AutoCAD Electrical) или NAME = обозначению,
// иначе надпись, равная обозначению аппарата, внутри наименьшего замкнутого контура, где других обозначений нет.
// Силовая схема (провода слоя «ПРОВОДА») — цепочкой в калькулятор: ввод, шины, отходящие линии, кабели, двигатели.
import { FAMILIES, ATTRS, LAMP_COLORS } from "./families.js";
import { makeBlock, addLayer, addBlock } from "./model.js";
import { localize } from "./locate.js";
import { read as readStrips } from "./strips.js";
import { spot } from "./places.js";
import * as lib from "./library.js";

const U = 3; // px в единице чертежа — как на листах Volt
const r2 = (v) => Math.round(v * 100) / 100;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------- цвета AutoCAD (ACI) ----------
const ACI = ["#000000", "#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff", "#ffffff", "#808080", "#c0c0c0"];
function aci(i) {
  i = Math.abs(i);
  if (i < 10) return ACI[i] || "#ffffff";
  if (i >= 250) return "#" + Math.round(51 + (i - 250) * 40.8).toString(16).padStart(2, "0").repeat(3);
  const hue = Math.floor((i - 10) / 10) * 15, k = i % 10;
  const v = [1, 0.65, 0.5, 0.3, 0.15][k >> 1], s = k & 1 ? 0.5 : 1;
  const f = (n) => {
    const kk = (n + hue / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(kk, 4 - kk, 1))));
  };
  return "#" + [f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const trueColor = (n) => "#" + (+n).toString(16).padStart(6, "0");

// ---------- чтение: пары «код — значение» ----------
function decode(buf) {
  const head = new TextDecoder("latin1").decode(buf.slice(0, 4000));
  const ver = (head.match(/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*AC(\d+)/) || [])[1];
  const utf = !ver || +ver >= 1021;
  let text = new TextDecoder(utf ? "utf-8" : "windows-1251").decode(buf);
  return text.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}
function groups(text) {
  const L = text.split(/\r?\n/), out = [];
  for (let i = 0; i + 1 < L.length; i += 2) out.push([+L[i].trim(), L[i + 1]]);
  return out;
}
// сущность: тип и её пары; вложенные (ATTRIB, VERTEX) — в sub
function entities(G, from, to) {
  const list = [];
  let main = null, e = null;
  for (let i = from; i < to; i++) {
    const [c, v] = G[i];
    if (c !== 0) {
      e?.g.push([c, v]);
      continue;
    }
    const tp = v.trim();
    e = { type: tp, g: [], sub: [] };
    if (tp === "SEQEND") main = null;
    else if ((tp === "ATTRIB" || tp === "VERTEX") && main) main.sub.push(e);
    else {
      list.push(e);
      main = tp === "INSERT" || tp === "POLYLINE" ? e : null;
    }
  }
  return list;
}
const get = (e, c, d) => {
  const x = e.g.find((p) => p[0] === c);
  return x ? x[1] : d;
};
const num = (e, c, d = 0) => {
  const v = get(e, c);
  return v == null ? d : +v;
};
const all = (e, c) => e.g.filter((p) => p[0] === c).map((p) => p[1]);

export function parse(text) {
  const G = groups(text);
  const secs = {};
  for (let i = 0; i < G.length; i++)
    if (G[i][0] === 0 && G[i][1].trim() === "SECTION") {
      const name = G[i + 1][1].trim();
      let j = i + 2;
      while (j < G.length && !(G[j][0] === 0 && G[j][1].trim() === "ENDSEC")) j++;
      secs[name] = [i + 2, j];
      i = j;
    }
  const layers = {}, styles = {}, blocks = {};
  if (secs.TABLES)
    for (const e of entities(G, ...secs.TABLES)) {
      if (e.type === "LAYER") {
        const c = num(e, 62, 7), tc = get(e, 420);
        layers[get(e, 2, "0").trim()] = { color: tc ? trueColor(tc) : aci(c), off: c < 0 || (num(e, 70) & 1) === 1 };
      }
      if (e.type === "STYLE") styles[get(e, 2, "").trim().toUpperCase()] = { wf: num(e, 41, 1) || 1 };
    }
  if (secs.BLOCKS) {
    let b = null;
    for (const e of entities(G, ...secs.BLOCKS)) {
      if (e.type === "BLOCK") blocks[(b = { name: get(e, 2, "").trim(), x: num(e, 10), y: num(e, 20), ents: [] }).name] = b;
      else if (e.type === "ENDBLK") b = null;
      else if (b) b.ents.push(e);
    }
  }
  const ents = secs.ENTITIES ? entities(G, ...secs.ENTITIES) : [];
  return { layers, styles, blocks, ents };
}

// ---------- в примитивы: линии, круги, тексты в координатах модели ----------
const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const app = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
const ID = [1, 0, 0, 1, 0, 0];
const arcPts = (cx, cy, r, a1, a2) => {
  let sw = a2 - a1;
  while (sw <= 0) sw += 2 * Math.PI;
  const n = Math.max(4, Math.ceil(sw / (Math.PI / 18)));
  return Array.from({ length: n + 1 }, (_, k) => [cx + r * Math.cos(a1 + (sw * k) / n), cy + r * Math.sin(a1 + (sw * k) / n)]);
};
// отрезок полилинии с выпуклостью — дугой
function bulgeTo(out, [x1, y1], [x2, y2], b) {
  if (Math.abs(b) < 1e-9) return out.push([x2, y2]);
  const th = 4 * Math.atan(b), d = Math.hypot(x2 - x1, y2 - y1);
  if (!d) return;
  const ux = (x2 - x1) / d, uy = (y2 - y1) / d, hh = d / 2 / Math.tan(th / 2);
  const cx = (x1 + x2) / 2 - uy * hh, cy = (y1 + y2) / 2 + ux * hh, r = Math.hypot(x1 - cx, y1 - cy);
  const a1 = Math.atan2(y1 - cy, x1 - cx), n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 18)));
  for (let k = 1; k <= n; k++) out.push([cx + r * Math.cos(a1 + (th * k) / n), cy + r * Math.sin(a1 + (th * k) / n)]);
}
const mtext = (s) =>
  s
    .replace(/\\P/g, "\n")
    .replace(/\\S([^^;]*)\^([^;]*);/g, "$1/$2")
    .replace(/\\[ACFHQTWfhcqtwap][^;\\]*;/g, "")
    .replace(/\\[LlOoKk]/g, "")
    .replace(/\\~/g, " ")
    .replace(/\\\\/g, "\\")
    .replace(/[{}]/g, "");
const special = (s) => s.replace(/%%[cC]/g, "⌀").replace(/%%[dD]/g, "°").replace(/%%[pP]/g, "±").replace(/%%[uUoOkK]/g, "").replace(/%%%/g, "%");

function flatten(D) {
  const prims = [];
  const colorOf = (e, layer, byBlock) => {
    const tc = get(e, 420);
    if (tc) return trueColor(tc);
    const c = num(e, 62, 256);
    if (c === 0) return byBlock || "#ffffff";
    if (c === 256) return D.layers[layer]?.color || "#ffffff";
    return aci(c);
  };
  // texts: [x, y, h, rot, s, ha, va, color, wf]
  const text = (M, x, y, h, rot, s, ha, va, color, wf) => {
    const [X, Y] = app(M, x, y), sc = Math.hypot(M[2], M[3]);
    const ang = (rot * Math.PI) / 180 + Math.atan2(M[1], M[0]);
    if (s.trim()) prims.push({ t: "text", x: X, y: Y, h: h * sc, rot: ang, s, ha, va, color, wf });
  };
  function draw(e, M, byBlock, byLayer, depth, onInsert) {
    let layer = get(e, 8, "0").trim();
    if (layer === "0" && byLayer) layer = byLayer;
    if (D.layers[layer]?.off) return;
    const color = colorOf(e, layer, byBlock);
    const line = (pts, closed) => pts.length > 1 && prims.push({ t: "line", pts: pts.map(([x, y]) => app(M, x, y)), closed, color });
    switch (e.type) {
      case "LINE":
        return line([[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]]);
      case "LWPOLYLINE": {
        const xs = all(e, 10).map(Number), ys = all(e, 20).map(Number);
        // выпуклость стоит после координат своей вершины
        const bs = [];
        let vi = -1;
        for (const [c, v] of e.g) {
          if (c === 10) vi++, (bs[vi] = 0);
          if (c === 42 && vi >= 0) bs[vi] = +v;
        }
        const closed = (num(e, 70) & 1) === 1;
        const out = [[xs[0], ys[0]]];
        const n = xs.length;
        for (let k = 1; k < n + (closed ? 1 : 0); k++) bulgeTo(out, [xs[k - 1], ys[k - 1]], [xs[k % n], ys[k % n]], bs[k - 1] || 0);
        return line(out, closed);
      }
      case "POLYLINE": {
        const vs = e.sub.filter((v) => v.type === "VERTEX");
        if (!vs.length) return;
        const closed = (num(e, 70) & 1) === 1;
        const out = [[num(vs[0], 10), num(vs[0], 20)]];
        for (let k = 1; k < vs.length + (closed ? 1 : 0); k++) bulgeTo(out, [num(vs[k - 1], 10), num(vs[k - 1], 20)], [num(vs[k % vs.length], 10), num(vs[k % vs.length], 20)], num(vs[k - 1], 42));
        return line(out, closed);
      }
      case "CIRCLE": {
        const pts = arcPts(num(e, 10), num(e, 20), num(e, 40), 0, 2 * Math.PI);
        return line(pts, true);
      }
      case "ARC":
        return line(arcPts(num(e, 10), num(e, 20), num(e, 40), (num(e, 50) * Math.PI) / 180, (num(e, 51) * Math.PI) / 180));
      case "ELLIPSE": {
        const cx = num(e, 10), cy = num(e, 20), mx = num(e, 11), my = num(e, 21), k = num(e, 40, 1);
        let a1 = num(e, 41), a2 = num(e, 42, 2 * Math.PI);
        if (a2 <= a1) a2 += 2 * Math.PI;
        const n = Math.max(8, Math.ceil((a2 - a1) / (Math.PI / 18)));
        const pts = Array.from({ length: n + 1 }, (_, i) => {
          const a = a1 + ((a2 - a1) * i) / n;
          return [cx + mx * Math.cos(a) - my * k * Math.sin(a), cy + my * Math.cos(a) + mx * k * Math.sin(a)];
        });
        return line(pts, Math.abs(a2 - a1 - 2 * Math.PI) < 1e-6);
      }
      case "SOLID":
      case "TRACE": {
        const p = [[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)], [num(e, 13), num(e, 23)], [num(e, 12), num(e, 22)]];
        return prims.push({ t: "line", pts: p.map(([x, y]) => app(M, x, y)), closed: true, color, fill: true });
      }
      case "TEXT":
      case "ATTRIB": {
        if (e.type === "ATTRIB" && (num(e, 70) & 1)) return;
        const ha = num(e, 72), va = num(e, e.type === "ATTRIB" ? 74 : 73);
        const st = D.styles[get(e, 7, "STANDARD").trim().toUpperCase()];
        const al = ha || va;
        const x = al ? num(e, 11) : num(e, 10), y = al ? num(e, 21) : num(e, 20);
        return text(M, x, y, num(e, 40, 2.5), num(e, 50), special(get(e, 1, "")), ["start", "middle", "end", "start", "middle", "start"][ha] || "start", va, color, num(e, 41, 0) || st?.wf || 1);
      }
      case "MTEXT": {
        const s = special(mtext(all(e, 3).join("") + get(e, 1, "")));
        const at = num(e, 71, 1), h = num(e, 40, 2.5);
        const rot = get(e, 11) != null ? (Math.atan2(num(e, 21), num(e, 11)) * 180) / Math.PI : num(e, 50);
        const lines = s.split("\n"), step = h * 1.667;
        const va = at <= 3 ? 3 : at <= 6 ? 2 : 1, ha = ["start", "middle", "end"][(at - 1) % 3];
        const st = D.styles[get(e, 7, "STANDARD").trim().toUpperCase()];
        // первая строка — от точки вставки, остальные ниже
        const shift = va === 3 ? 0 : va === 2 ? ((lines.length - 1) * step) / 2 : (lines.length - 1) * step;
        const a = (rot * Math.PI) / 180;
        lines.forEach((ln, i) => {
          const d = i * step - shift;
          text(M, num(e, 10) + Math.sin(a) * d, num(e, 20) - Math.cos(a) * d, h, rot, ln, ha, va, color, st?.wf || 1);
        });
        return;
      }
      case "INSERT":
      case "ACAD_TABLE":
      case "DIMENSION": {
        const B = D.blocks[get(e, 2, "").trim()];
        if (!B || depth > 12) return;
        const sx = e.type === "INSERT" ? num(e, 41, 1) : 1, sy = e.type === "INSERT" ? num(e, 42, 1) : 1;
        const a = e.type === "INSERT" ? (num(e, 50) * Math.PI) / 180 : 0;
        const px = e.type === "DIMENSION" ? 0 : num(e, 10), py = e.type === "DIMENSION" ? 0 : num(e, 20);
        const L = [Math.cos(a) * sx, Math.sin(a) * sx, -Math.sin(a) * sy, Math.cos(a) * sy, px, py];
        const M2 = mul(M, mul(L, [1, 0, 0, 1, -B.x, -B.y]));
        const from = prims.length;
        for (const x of B.ents) if (x.type !== "ATTDEF") draw(x, M2, color, layer, depth + 1);
        for (const x of e.sub) draw(x, M, color, layer, depth + 1);
        onInsert?.(e, B, from, prims.length);
        return;
      }
    }
  }
  const inserts = [];
  for (const e of D.ents)
    draw(e, ID, null, null, 0, (ins, B, from, to) => {
      const attrs = {}, pins = [];
      for (const a of ins.sub) {
        if (a.type !== "ATTRIB") continue;
        const k = get(a, 2, "").trim().toUpperCase(), v = special(get(a, 1, "")).trim();
        attrs[k] = v;
        // точка подключения провода — атрибут X?TERMnn AutoCAD Electrical; имя вывода — в TERMnn
        if (/^X\dTERM/.test(k)) pins.push({ x: num(a, 10), y: num(a, 20), k: k.slice(2) });
      }
      for (const q of pins) q.pin = attrs[q.k] || "";
      inserts.push({ name: B.name, attrs, pins, from, to, x: num(ins, 10), y: num(ins, 20), table: ins.type === "ACAD_TABLE" ? cells(ins, from, to) : null });
    });
  // таблица AutoCAD: ячейка текста — по ширинам колонок и высотам строк от левого верхнего угла
  function cells(ins, from, to) {
    const X = num(ins, 10), Y = num(ins, 20), ws = all(ins, 142).map(Number), hs = all(ins, 141).map(Number);
    const at = (d, list) => {
      let s = 0;
      for (let i = 0; i < list.length; i++) if (d < (s += list[i])) return i;
      return -1;
    };
    const out = hs.map(() => ws.map(() => ""));
    for (let i = from; i < to; i++) {
      const q = prims[i];
      if (q.t !== "text") continue;
      const r = at(Y - q.y, hs), c = at(q.x - X, ws);
      if (r >= 0 && c >= 0) out[r][c] = (out[r][c] ? out[r][c] + " " : "") + q.s.trim();
    }
    return out;
  }
  return { prims, inserts };
}

// ---------- рамки, габариты ----------
function bboxOf(prims, from = 0, to = prims.length) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = from; i < to; i++) grow(b, prims[i]);
  return b;
}
function grow(b, p) {
  if (p.t === "line") for (const [x, y] of p.pts) (b[0] = Math.min(b[0], x)), (b[1] = Math.min(b[1], y)), (b[2] = Math.max(b[2], x)), (b[3] = Math.max(b[3], y));
  else {
    // строка текста — прямоугольник от точки вставки, повёрнутый вместе с текстом (подпись реле на Layout — вертикальная)
    const w = p.s.length * p.h * 0.7 * p.wf;
    const x0 = p.ha === "middle" ? -w / 2 : p.ha === "end" ? -w : 0;
    const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0);
    for (const [u, v] of [[x0, -p.h * 0.3], [x0 + w, -p.h * 0.3], [x0, p.h], [x0 + w, p.h]]) {
      const x = p.x + u * c - v * s, y = p.y + u * s + v * c;
      (b[0] = Math.min(b[0], x)), (b[1] = Math.min(b[1], y)), (b[2] = Math.max(b[2], x)), (b[3] = Math.max(b[3], y));
    }
  }
}
const inside = (b, B, tol = 1e-6) => b[0] >= B[0] - tol && b[1] >= B[1] - tol && b[2] <= B[2] + tol && b[3] <= B[3] + tol;
const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
const FRAME = /frame|title|border|рамк|штамп|формат/i;

// примитивы → svg; X0, Y1 — левый верхний угол в координатах чертежа, k — px на единицу
function toSvg(prims, B, k, cls = "") {
  const w = r2((B[2] - B[0]) * k), h = r2((B[3] - B[1]) * k);
  const X = (x) => r2((x - B[0]) * k), Y = (y) => r2((B[3] - y) * k);
  const out = [];
  for (const p of prims) {
    if (p.t === "line") {
      const d = "M" + p.pts.map(([x, y]) => X(x) + " " + Y(y)).join("L") + (p.closed ? "Z" : "");
      out.push(`<path d="${d}" stroke="${p.color}" fill="${p.fill ? p.color : "none"}"/>`);
    } else {
      const fs = r2((p.h * k) / 0.735), deg = r2((-p.rot * 180) / Math.PI);
      const dy = p.va === 3 ? r2(p.h * k) : p.va === 2 ? r2((p.h * k) / 2) : 0;
      const lines = p.s;
      out.push(`<text transform="translate(${X(p.x)} ${Y(p.y)})${deg ? ` rotate(${deg})` : ""}${p.wf !== 1 ? ` scale(${r2(p.wf)} 1)` : ""}" y="${dy}" text-anchor="${p.ha}" style="font-size:${fs}px;fill:${p.color};color:${p.color}">${esc(lines)}</text>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg"${cls ? ` class="${cls}"` : ""} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${out.join("")}</svg>`;
}

// ---------- аппараты ----------
// семейство: атрибут FAMILY, затем имя блока AutoCAD Electrical (H/V + семейство), затем буква обозначения
const ACE_FAM = { CB: "CB", CR: "MS", PB: "PB", SS: "SS", LT: "LT", LS: "LS", PS: "PW", FU: "FU", DS: "DS", OL: "OL", MO: "MO", XF: "XF", T0: "T0", TRMS: "T0", MS: "MS", ES: "ES", CBL: "W0", TB: "T0", TS: "T0", PW: "PW", KA: "KA", VF: "VF", DR: "DR" };
function famOf(ins, tag) {
  const f = (ins.attrs.FAMILY || "").toUpperCase(), nm = ins.name.toUpperCase().replace(/^\*/, "");
  // символ говорит о семействе вернее, чем FAMILY: лампу и кнопку часто копируют из автомата вместе с его атрибутами
  const by = nm.match(/^[HV](LT|PB|PW)/)?.[1];
  if (by === "LT" && ins.lit) return "PB";
  if (by) return /EMERGENCY|АВАР/i.test(Object.values(ins.attrs).join(" ")) && by === "PB" ? "ES" : by;
  if (/^[HV]CB\d*THI/.test(nm) && byArticle(ins) === "MP") return "MP";
  if (/^(DS|CB)$/.test(f) && /^\s*g[GLRM]\s*\d/i.test(ins.attrs.RATING1 || "")) return "FU";
  // лампу рисуют символом автомата: цвет в описании и нет номинала
  if (/^(DS|CB)$/.test(f) && LAMP.test(ins.attrs.DESC1 || "") && !ins.attrs.RATING1) return "LT";
  if (/^(CR|MS)$/.test(f)) {
    // реле: так и названо, переключающие контакты (2CO) или изготовитель реле
    if (/\brelay\b|реле|\d\s*CO\b/i.test([1, 2, 3].map((n) => ins.attrs["DESC" + n] || "").join(" ")) || RELAY_MFG.test(ins.attrs.MFG || "")) return "KA";
    // ни одного вывода и контактов — упор, пластина, блокировка: деталь, а не контактор
    if (!ins.pins.length && !ins.kids) return "PART";
  }
  // CR у AutoCAD Electrical — реле, но в чертежах им помечают и контакторы; силовую цепочку решают провода
  if (f === "CR") return "MS";
  if (FAMILIES[f]) return f;
  if (ACE_FAM[f]) return ACE_FAM[f];
  if (ins.attrs.TAGSTRIP) return "T0";
  const n = ins.name.toUpperCase().replace(/^\*/, "");
  if (/^[HV]/.test(n)) for (const k of [n.slice(1, 5), n.slice(1, 3)]) if (ACE_FAM[k]) return ACE_FAM[k];
  // ни FAMILY, ни выводов — не электрический аппарат: деталь с Layout (кабельный ввод M16, End plate…)
  if (!ins.pins.length && !ins.attrs.TAG2) return "PART";
  return lib.famByTag(tag) || "LD";
}
const LAMP = /^\s*(WHITE|RED|GREEN|YELLOW|BLUE|ORANGE|AMBER|БЕЛ|КРАСН|ЗЕЛ|ЖЁЛТ|ЖЕЛТ|СИН)/i;
const RELAY_MFG = /\b(finder|relpol)\b/i;
// автомат защиты двигателя от обычного отличает уставка: «set 7.0A», «6.0…10A»
const byArticle = (ins) => (/\bset\s*\d|\d\s*(\.{2,3}|…|-)\s*\d+\s*A\b/i.test([1, 2, 3].map((n) => ins.attrs["DESC" + n] || "").join(" ")) ? "MP" : "CB");
// уточнить аппарат по тому, как он нарисован: число полюсов и их выводы сверху и снизу, уставка, напряжение катушки, сечение
const POLE_PIN = /^(\d[LT]\d|\d|N)$/i;
function refine(b, own, kids, mine) {
  const d = [1, 2, 3].map((n) => b.attrs["DESC" + n] || "").join(" "), a = b.attrs;
  const set = (k, v) => {
    a[k] = v;
    if (!b.on.includes(k)) b.on.push(k);
  };
  if (["DS", "CB", "MP", "FU", "MS"].includes(b.fam)) {
    const pole = [...own, ...kids].map((x) => x.pins.filter((q) => /^TERM\d+$/.test(q.k) && POLE_PIN.test(q.pin)).sort((u, v) => v.y - u.y)).filter((l) => l.length === 2 && l[0].y > l[1].y).sort((u, v) => u[0].x - v[0].x);
    if (pole.length && pole.length < 5) {
      set("POLES", String(pole.length));
      pole.forEach((l, i) => l.forEach((q, k) => (a["TERM" + String(2 * i + k + 1).padStart(2, "0")] = q.pin)));
    }
  }
  const amps = (re) => +(d.match(re)?.[1] || "").replace(",", ".") || null;
  if (b.fam === "MP" && amps(/set\s*(\d+(?:[.,]\d+)?)/i)) set("IR", amps(/set\s*(\d+(?:[.,]\d+)?)/i));
  if (b.fam === "FU" && amps(/g[GLRM]\s*(\d+(?:[.,]\d+)?)/i)) set("IN", amps(/g[GLRM]\s*(\d+(?:[.,]\d+)?)/i));
  // контакт у этих аппаратов — след символа, из которого их скопировали; сечение клеммы — только с чертежа
  if (["LT", "CB", "MP", "DS", "FU"].includes(b.fam)) delete a.CONTACT;
  if (b.fam === "T0" && !mine.has("SEC")) delete a.SEC;
  const uc = d.match(/(?:Ctrl\.?\s*|\b)(\d{2,3})\s*V\s*(AC|DC)/i);
  if (uc && ["MS", "KA", "LT"].includes(b.fam)) set("UC", `${uc[1]} ${uc[2].toUpperCase()}`);
  if (["LT", "PB"].includes(b.fam)) {
    if (LAMP_COLORS.includes(a.DESC1)) set("LCOLOR", a.DESC1);
    if (b.fam === "PB" && own.some((x) => /^[HV]LT/i.test(x.name))) set("LED", "YES");
    if (a.IN === 100) delete a.IN; // номинал автомата, из которого скопировали символ
  }
  if (b.fam === "W0") {
    // «LKSM-HF 4G2,5», «RFE-HF 2x2x0.75» — сечение из типа; длины на чертеже нет — и у нас её нет
    const s = d.match(/\b(\d+\s*[xх]\s*\d+\s*[xх]\s*\d+(?:[.,]\d+)?|\d+\s*[GxXх]\s*\d+(?:[.,]\d+)?)/);
    if (s) a.SEC = s[1].replace(/\s/g, "").replace(",", ".");
    else if (!mine.has("SEC")) delete a.SEC;
    if (!mine.has("LEN")) delete a.LEN;
  }
}
// служебные атрибуты AutoCAD Electrical — не в аппарат; и данные изделия из блоков изготовителя (WAGO, EPLAN): артикул и изготовитель из них — в CAT и MFG
const JUNK = /^(WD_|XREF|X\dTERM|X\dLINK|LINKTERM|TAG2|TAG1F|FAMILY|P_TAG|CAT2|MFG2|WDBLKNAM|DESC\d?F|TAGSTRIP|INST_|LOC_|TERMDESC|WIRENO|SIGCODE|CBL|XDESC|RDESC|RXREF)/;
const MAKER = /^(NN|NB|NBSYN|NT|LINA|OFFICIAL_STANDARD_NUMBERS|INFODE|INFOEN|LOD|HOEHE|BREITE|TIEFE|FARBE|GEWICHT|ECLASS\d*|BESTNR|COMPANY)$/;
// принадлежность клеммника: торцевая пластина, упор, перемычка, разделитель
// кабельный ввод — деталь шкафа
const GLAND = /gland|kabelverschraub|кабельн\S* ввод|^HEN\d*_M\d+/i;
const STRIP_ACC = /end\s*(plate|stop|bracket|clamp|cover)|endplatte|endklammer|jumper|separator|partition|торц|упор|перемычк|разделит/i;

// чертёж → в проект p (новый): листы, аппараты, внешний вид
export function importInto(p, buf) {
  const D = parse(decode(buf));
  const { prims, inserts } = flatten(D);
  if (!prims.length) return null;
  // обозначение: TAG1, у закреплённых — TAG1F, у клеммы — «клеммник:номер», каждая клемма — свой компонент; рамки листов — не аппараты
  const tagOf = (x) => x.attrs.TAG1 || x.attrs.TAG1F || (x.attrs.TAGSTRIP ? x.attrs.TAGSTRIP + (x.attrs.TERM01 ? ":" + x.attrs.TERM01 : "") : "");
  const tagged = inserts.filter((x) => tagOf(x) && !("WD_TB" in x.attrs) && !FRAME.test(x.name));
  // блок изготовителя: артикул, изготовитель и описание — в свои атрибуты
  for (const x of tagged) {
    const a = x.attrs;
    if (!a.CAT && a.BESTNR) a.CAT = a.BESTNR;
    if (!a.MFG && a.COMPANY) a.MFG = a.COMPANY === a.COMPANY.toLowerCase() ? a.COMPANY.toUpperCase() : a.COMPANY;
    if (!a.CATDESC && a.NT) a.CATDESC = a.NT;
  }
  const frames = inserts.filter((x) => "WD_TB" in x.attrs || FRAME.test(x.name)).map((x) => bboxOf(prims, x.from, x.to)).filter((b) => b[2] > b[0]);
  // аппараты: по обозначению — один блок; дочерние (контакты с TAG2) — к нему же
  const byTag = new Map();
  const blockOf = (tag, ins) => {
    let b = byTag.get(tag);
    if (!b) {
      b = makeBlock(p, famOf(ins, tag), { sheet: "control" });
      b.attrs.TAG1 = tag;
      byTag.set(tag, b);
    }
    return b;
  };
  const hits = [];
  const fromFile = {};
  const attrDef = (k) => ATTRS.find((a) => a.key === k || a.ace === k);
  // AutoCAD теряет главную вставку и оставляет одни контакты (TAG2) — аппарат собирается из них, первым — с изготовителем
  const lost = inserts.filter((x) => x.attrs.TAG2 && !tagOf(x) && !tagged.some((y) => tagOf(y) === x.attrs.TAG2));
  lost.sort((u, v) => !!v.attrs.MFG - !!u.attrs.MFG);
  const kids = new Map();
  for (const x of inserts) if (x.attrs.TAG2 && !tagOf(x) && !lost.includes(x)) (kids.get(x.attrs.TAG2) || kids.set(x.attrs.TAG2, []).get(x.attrs.TAG2)).push(x);
  // кнопка с подсветкой нарисована дважды — лампой и кнопкой: это кнопка
  const lit = new Set(tagged.filter((x) => /^[HV]PB/i.test(x.name)).map(tagOf));
  for (const x of tagged) {
    x.kids = kids.has(tagOf(x));
    x.lit = lit.has(tagOf(x));
  }
  for (const ins of [...tagged, ...lost]) {
    const b = blockOf(tagOf(ins) || ins.attrs.TAG2, ins);
    for (const [k, v] of Object.entries(ins.attrs)) {
      if (!v || k === "TAG1" || JUNK.test(k) || MAKER.test(k) || /^\d+$/.test(k)) continue;
      const a = attrDef(k);
      // RATING1 у кабеля — цвет жилы (BRN), не ток: нечисловое значение числового атрибута — своим атрибутом
      let key = a?.type === "num" && !/^\d/.test(v) ? null : a?.key;
      if (!key) {
        key = "U_" + k.replace(/[^A-Z0-9]+/g, "_").slice(0, 24);
        p.attrs ||= [];
        if (!p.attrs.some((x) => x.key === key)) p.attrs.push({ key, name: k });
      }
      // из чертежа — вместо значений по умолчанию; у повторов (контакты, катушка) — только пустое
      const mine = (fromFile[b.id] ||= new Set());
      const n = a?.type === "num" && v.match(/^(\d+(?:[.,]\d+)?)\s*[^\d\s.,]*$/); // «16A» — число 16, единица у атрибута своя
      // переключающий контакт в AutoCAD Electrical — NCNO, у нас CO
      if (!mine.has(key)) b.attrs[key] = n ? +n[1].replace(",", ".") : key === "CONTACT" && /^(NCNO|NONC)$/i.test(v) ? "CO" : v;
      mine.add(key);
      if (!b.on.includes(key)) b.on.push(key);
    }
    hits.push((ins.hit = { id: b.id, b: bboxOf(prims, ins.from, ins.to) }));
  }
  for (const ins of inserts.filter((x) => x.attrs.TAG2 && !tagOf(x) && !lost.includes(x))) {
    const b = byTag.get(ins.attrs.TAG2);
    if (b) hits.push({ id: b.id, b: bboxOf(prims, ins.from, ins.to) });
  }

  // изготовитель и артикул часто записаны только у первой клеммы клеммника — остальным от неё
  const strips = new Map();
  for (const x of tagged) if (x.attrs.TAGSTRIP && !x.attrs.TAG1) (strips.get(x.attrs.TAGSTRIP) || strips.set(x.attrs.TAGSTRIP, new Set()).get(x.attrs.TAGSTRIP)).add(byTag.get(tagOf(x)));
  for (const set of strips.values()) {
    const from = [...set].find((b) => b.attrs.CAT);
    if (from) for (const b of set) for (const k of ["MFG", "CAT"]) if (!b.attrs[k] && from.attrs[k]) {
      b.attrs[k] = from.attrs[k];
      if (!b.on.includes(k)) b.on.push(k);
    }
  }
  owners(p, tagged, inserts, byTag, strips, tagOf);
  for (const [tag, b] of byTag) refine(b, [...tagged, ...lost].filter((x) => (tagOf(x) || x.attrs.TAG2) === tag), kids.get(tag) || [], fromFile[b.id] || new Set());
  // в чертежах место у каждого аппарата бывает заполнено его же обозначением, а щит стоит в «Установке» — место щита оттуда
  const main = [...byTag.values()].filter((b) => b.fam !== "PART");
  if (main.filter((b) => b.attrs.LOC && b.attrs.LOC === b.attrs.TAG1).length > main.length / 2)
    for (const b of byTag.values()) {
      if (b.fam === "W0") delete b.attrs.LOC;
      else if (b.attrs.INST) b.attrs.LOC = b.attrs.INST;
      delete b.attrs.INST;
    }
  // кабельные вводы — шкафа: место — то, где стоит больше всего аппаратов
  const count = {};
  for (const b of main) if (b.attrs.LOC && !["T0", "W0", "BUS"].includes(b.fam)) count[b.attrs.LOC] = (count[b.attrs.LOC] || 0) + 1;
  const cab = Object.keys(count).sort((x, y) => count[y] - count[x])[0];
  for (const ins of tagged) {
    const b = ins.hit && p.blocks[ins.hit.id];
    if (!cab || b?.fam !== "PART" || b.owner || !GLAND.test(ins.name + " " + (ins.attrs.CATDESC || ""))) continue;
    b.attrs.LOC = cab;
    if (!b.on.includes("LOC")) b.on.push("LOC");
  }

  // Layout: посадочные места P_TAG1, иначе надпись-обозначение в наименьшем контуре
  p.looks ||= {};
  const own = new Set(); // примитивы внутри вставок-аппаратов и таблиц — не надписи Layout
  for (const ins of [...tagged, ...inserts.filter((x) => x.attrs.TAG2 || x.table)]) for (let i = ins.from; i < ins.to; i++) own.add(i);
  const looks = [];
  // посадочное место: P_TAG1 AutoCAD Electrical или NAME (подпись блока Layout) = обозначение аппарата
  const placeOf = (x) => (byTag.has(x.attrs.P_TAG1) && x.attrs.P_TAG1) || (!tagOf(x) && byTag.has(x.attrs.NAME) && x.attrs.NAME) || "";
  for (const ins of inserts) {
    const t = placeOf(ins);
    if (t && !looks.some((x) => x.b === byTag.get(t))) looks.push({ b: byTag.get(t), box: bboxOf(prims, ins.from, ins.to) });
  }
  const labels = [];
  prims.forEach((q, i) => q.t === "text" && !own.has(i) && byTag.has(q.s.trim()) && labels.push({ tag: q.s.trim(), x: q.x, y: q.y + q.h / 2 }));
  const shapes = [];
  prims.forEach((q, i) => q.t === "line" && q.closed && !own.has(i) && shapes.push(bboxOf(prims, i, i + 1)));
  for (const ins of inserts) if (!tagOf(ins) && !ins.attrs.TAG2 && !placeOf(ins) && !ins.table && !("WD_TB" in ins.attrs) && !FRAME.test(ins.name)) shapes.push(bboxOf(prims, ins.from, ins.to));
  const at = (b, l) => l.x >= b[0] && l.x <= b[2] && l.y >= b[1] && l.y <= b[3];
  for (const l of labels) {
    const b = byTag.get(l.tag);
    if (looks.some((x) => x.b === b)) continue;
    const box = shapes.filter((s) => at(s, l) && labels.filter((o) => at(s, o)).length === 1 && !frames.some((f) => inside(f, s, 0.5))).sort((u, v) => area(u) - area(v))[0];
    if (box) looks.push({ b, box });
  }
  for (const { b, box } of looks) {
    const pad = 0.01;
    const B = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
    const mine = [];
    prims.forEach((q, i) => {
      if (own.has(i)) return;
      const bb = [Infinity, Infinity, -Infinity, -Infinity];
      grow(bb, q);
      if (inside(bb, B, 0.5)) mine.push(q);
    });
    const w = box[2] - box[0], h = box[3] - box[1];
    // вид — в мм чертежа, цвета как есть
    p.looks[b.id] = { svg: toSvg(mine, box, 1).replace(/ width="[^"]*" height="[^"]*"/, ""), w: r2(w), h: r2(h) };
    hits.push({ id: b.id, b: box });
  }

  // листы: по рамке на лист; остальное — отдельным листом
  const used = new Set();
  const tiles = [];
  const tileOf = (B, test) => {
    const mine = [];
    prims.forEach((q, i) => {
      if (used.has(i)) return;
      const bb = [Infinity, Infinity, -Infinity, -Infinity];
      grow(bb, q);
      if (test(bb)) mine.push(q), used.add(i);
    });
    return mine;
  };
  for (const F of frames) {
    const mine = tileOf(F, (bb) => {
      const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
      return cx >= F[0] && cx <= F[2] && cy >= F[1] && cy <= F[3];
    });
    tiles.push({ B: F, prims: mine });
  }
  const rest = tileOf(null, () => true);
  if (rest.length) tiles.push({ B: bboxOf(rest), prims: rest });
  // поле — от левого верхнего угла всего чертежа
  const W = [Math.min(...tiles.map((x) => x.B[0])), Math.min(...tiles.map((x) => x.B[1])), Math.max(...tiles.map((x) => x.B[2])), Math.max(...tiles.map((x) => x.B[3]))];
  const pos = (b) => ({ x: r2((b[0] - W[0]) * U), y: r2((W[3] - b[3]) * U), w: r2((b[2] - b[0]) * U), h: r2((b[3] - b[1]) * U) });
  const out = tiles
    .sort((a, b) => b.B[3] - a.B[3] || a.B[0] - b.B[0])
    .map((x) => ({ ...pos(x.B), svg: toSvg(x.prims, x.B, U) }));
  // клеммники — из сети проводов чертежа; место клеммы — в координатах поля
  const wires = [];
  for (const e of D.ents) {
    const l = get(e, 8, "").trim();
    if (e.type === "LINE") wires.push([num(e, 10), num(e, 20), num(e, 11), num(e, 21), l]);
    else if (e.type === "LWPOLYLINE") {
      const xs = all(e, 10).map(Number), ys = all(e, 20).map(Number);
      for (let i = 1; i < xs.length; i++) wires.push([xs[i - 1], ys[i - 1], xs[i], ys[i], l]);
    }
  }
  p.strips = readStrips(wires, inserts);
  for (const s of p.strips) for (const r of s.rows) {
    r.x = r2((r.x - W[0]) * U);
    r.y = r2((W[3] - r.y) * U);
    r.s = spot(out, r.x, r.y);
  }
  const sheet = { w: r2((W[2] - W[0]) * U), h: r2((W[3] - W[1]) * U), tiles: out, hits: hits.filter((x) => x.b[2] > x.b[0]).map((x) => ({ id: x.id, ...pos(x.b) })) };
  // таблицы чертежа — спецификации для базы; продолжение на другом листе с испорченной шапкой получает шапку первой
  const tables = inserts.filter((x) => x.table?.length > 1).map((x) => x.table);
  const head = tables.find((d) => d[0].some((c) => /manufacturer|изготовитель|производитель/i.test(c)))?.[0];
  if (head) for (const d of tables) if (d[0] !== head && d[0].length === head.length && d[0].filter((c, i) => c === head[i]).length >= head.length - 1) d[0] = head;
  // в силовой цепочке клеммник — одно звено: его первая клемма
  const unit = (x) => {
    if (!x.attrs.TAGSTRIP || x.attrs.TAG1) return byTag.get(tagOf(x) || x.attrs.TAG2);
    const set = strips.get(x.attrs.TAGSTRIP);
    return set && [...set][0];
  };
  const chain = power(p, D, inserts, byTag, unit, tables);
  return { sheet, tables, chain, blocks: byTag.size, looks: looks.length, sheets: frames.length + (rest.length ? 1 : 0) };
}

// ---------- детали — к своему аппарату ----------
// Деталь без выводов (блокировка LAD9R1V, торцевая пластина, упор) принадлежит тому, что нарисовано рядом:
// принадлежность клеммника — ближайшей надписи клеммника на Layout, остальное — ближайшему аппарату в том же ряду.
// Одинаковые детали одного хозяина — один блок с количеством; рядом никого — деталь остаётся сама по себе
function owners(p, tagged, inserts, byTag, strips, tagOf) {
  const bare = (s) => String(s || "").trim().replace(/^-/, "").toUpperCase();
  // клеммник — его первая клемма по номеру
  const first = (set) => [...set].sort((u, v) => String(u.attrs.TAG1).localeCompare(String(v.attrs.TAG1), undefined, { numeric: true }))[0];
  const stripOf = new Map([...strips].map(([k, set]) => [bare(k), first(set)]));
  // надпись клеммника: вставка без обозначения с одним коротким значением (XES, X1SH); клеммника нет в схеме — хозяина нет
  const labels = inserts.flatMap((x) => {
    if (tagOf(x) || x.attrs.TAG2) return [];
    const v = Object.values(x.attrs).filter(Boolean);
    return v.length === 1 && v[0].length < 12 && /^-?X/i.test(v[0]) ? [{ x: x.x, y: x.y, b: stripOf.get(bare(v[0])) || null }] : [];
  });
  const devs = inserts.flatMap((x) => {
    const b = byTag.get(tagOf(x) || x.attrs.TAG2);
    return b && !["PART", "T0", "W0", "BUS"].includes(b.fam) && FAMILIES[b.fam]?.kind !== "acc" ? [{ x: x.x, y: x.y, b }] : [];
  });
  const near = (ins, list) =>
    list
      .map((c) => ({ c, d: Math.hypot(c.x - ins.x, (c.y - ins.y) * 3) }))
      .filter((q) => q.d < 40)
      .sort((u, v) => u.d - v.d || u.c.x - v.c.x)[0]?.c.b || null;
  const groups = new Map(); // блок детали → хозяин → вставки
  for (const ins of tagged) {
    const b = byTag.get(tagOf(ins));
    if (b?.fam !== "PART" || ins.pins.length) continue;
    const text = [tagOf(ins), ins.attrs.CATDESC, ins.attrs.DESC1].join(" ");
    const o = near(ins, STRIP_ACC.test(text) ? labels : devs);
    const g = groups.get(b) || groups.set(b, new Map()).get(b);
    (g.get(o) || g.set(o, []).get(o)).push(ins);
  }
  for (const [b, g] of groups) {
    let once = true;
    for (const [o, list] of g) {
      const x = once ? b : Object.assign(makeBlock(p, "PART", { sheet: b.sheet, on: [...b.on] }), { attrs: { ...b.attrs } });
      once = false;
      x.owner = o?.id || null;
      if (list.length > 1) x.qty = list.length;
      for (const ins of list) if (ins.hit) ins.hit.id = x.id;
    }
  }
}

// ---------- силовая цепочка — в калькулятор ----------
// Провода — линии слоёв «провод/wire»; аппараты соединены, если их точки подключения на одном проводе (PE не в счёт).
// От ввода (аппарат, от которого дальше всего до нагрузок) — дерево: одна ветка — блоки друг под другом,
// разветвление — шина слоя; параллельные одинаковые аппараты (реверс K1F/K1R) — первым; кабели на проводе — между аппаратами.
const POWER = new Set(["DS", "CB", "MP", "FU", "MS", "OL", "VF", "XF", "W0", "T0", "MO", "LD", "BB", "ATS"]);
const WIRE = /wire|провод|abiliin/i;
// выводы цепей управления: катушка A1/A2, расцепители C1/C2 и D1/D2, лампа X1/X2, блок-контакты 11…44 — силовую цепочку не соединяют
const CTL_PIN = /^([A-EX]\d|\d\d)$/i;
function power(p, D, inserts, byTag, unit, tables) {
  const segs = [];
  for (const e of D.ents) {
    if (!WIRE.test(get(e, 8, "")) || /^PE$/i.test(get(e, 8, "").trim())) continue;
    if (e.type === "LINE") segs.push([num(e, 10), num(e, 20), num(e, 11), num(e, 21)]);
    else if (e.type === "LWPOLYLINE") {
      const xs = all(e, 10).map(Number), ys = all(e, 20).map(Number);
      for (let i = 1; i < xs.length; i++) segs.push([xs[i - 1], ys[i - 1], xs[i], ys[i]]);
    }
  }
  if (!segs.length) return 0;
  const par = segs.map((_, i) => i);
  const root = (i) => (par[i] === i ? i : (par[i] = root(par[i])));
  const on = (x, y, s, eps = 0.05) => Math.abs((s[2] - s[0]) * (y - s[1]) - (s[3] - s[1]) * (x - s[0])) <= eps * Math.hypot(s[2] - s[0], s[3] - s[1]) + 1e-9 && x >= Math.min(s[0], s[2]) - eps && x <= Math.max(s[0], s[2]) + eps && y >= Math.min(s[1], s[3]) - eps && y <= Math.max(s[1], s[3]) + eps;
  // концы и Т-образные примыкания соединяют провода
  segs.forEach((s, i) => {
    for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) segs.forEach((o, j) => j !== i && on(x, y, o) && (par[root(i)] = root(j)));
  });
  const nets = new Map();
  for (const ins of inserts) {
    const b = unit(ins);
    if (!b || !POWER.has(b.fam)) continue;
    for (const q of ins.pins) {
      const i = segs.findIndex((s) => on(q.x, q.y, s));
      if (i < 0 || (b.fam !== "T0" && CTL_PIN.test(q.pin))) continue;
      const n = nets.get(root(i)) || nets.set(root(i), { pe: false, ids: new Set() }).get(root(i));
      if (/^PE$/i.test(q.pin) || b.attrs.TAG1 === "PE") n.pe = true;
      n.ids.add(b.id);
    }
  }
  const adj = new Map();
  for (const n of nets.values()) {
    if (n.pe) continue;
    for (const a of n.ids) for (const c of n.ids) if (a !== c) (adj.get(a) || adj.set(a, new Set()).get(a)).add(c);
  }
  if (!adj.size) return 0;
  const B = (id) => p.blocks[id];
  const load = (id) => FAMILIES[B(id).fam].kind === "load";
  const bfs = (s) => {
    const d = new Map([[s, 0]]), q = [s];
    while (q.length) {
      const a = q.shift();
      for (const c of adj.get(a) || []) if (!d.has(c)) d.set(c, d.get(a) + 1), q.push(c);
    }
    return d;
  };
  // ввод — откуда видно больше нагрузок и дальше всего до них
  let top = null, best = [-1, -1];
  for (const id of adj.keys()) {
    if (load(id) || B(id).fam === "W0") continue;
    const d = bfs(id), ls = [...d.keys()].filter(load);
    const sc = [ls.length, ls.reduce((s, x) => s + d.get(x), 0)];
    if (sc[0] > best[0] || (sc[0] === best[0] && sc[1] > best[1])) (top = id), (best = sc);
  }
  if (!top || !best[0]) return 0;
  const depth = bfs(top);
  const kids = new Map();
  for (const [id, d] of depth) {
    if (id === top) continue;
    const up = [...adj.get(id)].filter((x) => depth.get(x) === d - 1).sort((u, v) => (B(u).fam === "W0") - (B(v).fam === "W0"))[0];
    (kids.get(up) || kids.set(up, []).get(up)).push(id);
  }
  // ветки без нагрузок (цепи управления, резерв) — не в калькулятор
  const fed = new Map();
  const feeds = (id) => {
    if (!fed.has(id)) fed.set(id, load(id) || (kids.get(id) || []).some(feeds));
    return fed.get(id);
  };
  const same = (a, c) => B(a).fam === B(c).fam && B(a).attrs.CAT === B(c).attrs.CAT;
  // дети узла: параллельные одинаковые — одним; кабели на проводе к единственному аппарату — перед ним
  const next = (id) => {
    const got = kids.get(id) || [];
    let ch = got.filter(feeds);
    ch = ch.filter((c, i) => !ch.slice(0, i).some((o) => same(o, c) && [...(kids.get(o) || [])].some((k) => adj.get(c).has(k))));
    const dev = ch.filter((c) => B(c).fam !== "W0");
    if (dev.length !== 1) return { list: dev.length ? dev : ch };
    // кабель, который в дереве повис рядом с аппаратом, но идёт к нему, — между ними; заполненный в спецификации важнее
    const cab = got.filter((c) => B(c).fam === "W0" && !feeds(c) && adj.get(c).has(dev[0]));
    const use = cab.filter((c) => B(c).attrs.CAT)[0] || cab[0];
    return use ? { series: [use, dev[0]] } : { list: dev };
  };
  // ветка — цепочка до разветвления
  const run = (id) => {
    const out = [id];
    for (;;) {
      const n = next(out.at(-1));
      if (n.series) out.push(...n.series);
      else if (n.list.length === 1) out.push(n.list[0]);
      else return { out, branch: n.list };
    }
  };
  const width = (id) => {
    const r = run(id);
    return r.branch.length ? r.branch.reduce((s, c) => s + width(c), 0) : 1;
  };
  // мощность двигателя — из его атрибутов или из описания артикула в спецификации
  const desc = new Map();
  for (const d of tables || []) {
    const h = d[0].map((c) => c.toLowerCase());
    const ci = h.findIndex((c) => /code|catalog|артикул/.test(c)), di = h.findIndex((c) => /descr|описан/.test(c));
    if (ci >= 0 && di >= 0) for (const row of d.slice(1)) if (row[ci]) desc.set(row[ci].trim(), row[di]);
  }
  const kw = (b) => {
    for (const s of [...Object.values(b.attrs), desc.get(String(b.attrs.CAT || "").trim()) || ""]) {
      const m = String(s).match(/(\d+(?:[.,]\d+)?)\s*kW/i);
      if (m) return +m[1].replace(",", ".");
    }
    return null;
  };
  // раскладка: слой 0 — ввод, дальше строки сетки
  p.layers = [];
  for (const id of Object.keys(p.blocks)) if (p.blocks[id].head) delete p.blocks[id];
  p.cols = Math.max(1, width(top));
  addLayer(p, 0);
  const src = addBlock(p, "SRC", 0, 0);
  src.attrs.DESC1 = "Ввод";
  src.noSheet = true; // ввод нужен расчёту, на чертеже его нет — в «Не нарисованы» не идёт
  const row = (r) => {
    while (p.layers.length <= r) addLayer(p, p.layers.length);
    return p.layers[r];
  };
  const put = (id, r, col) => {
    const b = B(id);
    delete b.sheet;
    b.layer = row(r).id;
    b.col = col;
    if (b.fam === "MO" || b.fam === "LD") {
      const P = kw(b);
      if (P) b.attrs.P = P;
    }
  };
  // шина слоя над столбцами from..to: аппарат-разветвление или простая шина
  const bus = (r, from, to, id) => {
    const l = row(r);
    const s = l.segs.find((x) => x.from <= from && to <= x.to);
    const old = p.blocks[s.id];
    const pieces = [];
    if (s.from < from) pieces.push({ from: s.from, to: from - 1 });
    pieces.push({ from, to, mine: true });
    if (to < s.to) pieces.push({ from: to + 1, to: s.to });
    const made = pieces.map((x) => {
      if (!x.mine) {
        const w = makeBlock(p, "BUS", { conn: "direct", head: true, layer: l.id });
        return { id: w.id, from: x.from, to: x.to };
      }
      let h;
      if (id && FAMILIES[B(id).fam].kind === "header") {
        h = B(id);
        delete h.sheet;
        delete h.col;
      } else h = makeBlock(p, "BB", { head: true });
      Object.assign(h, { head: true, conn: "bus", layer: l.id });
      return { id: h.id, from, to };
    });
    delete p.blocks[old.id];
    l.segs.splice(l.segs.indexOf(s), 1, ...made);
  };
  let n = 0;
  const place = (id, r, col) => {
    const { out, branch } = run(id);
    let k = r;
    const last = branch.length ? out.at(-1) : null;
    for (const x of out) {
      if (x === last && FAMILIES[B(x).fam].kind === "header") break;
      put(x, k++, col);
      n++;
    }
    if (!branch.length) return;
    const w = branch.map(width);
    bus(k, col, col + w.reduce((s, v) => s + v, 0) - 1, FAMILIES[B(last).fam].kind === "header" ? last : null);
    if (FAMILIES[B(last).fam].kind === "header") n++;
    let c = col;
    branch.forEach((x, i) => {
      place(x, k, c);
      c += w[i];
    });
  };
  place(top, 1, 0);
  localize(p);
  return n;
}

// ---------- листы чертежа — в IndexedDB (в проекте они не помещаются) ----------
function idb() {
  return new Promise((ok, no) => {
    const q = indexedDB.open("volt-dxf", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("tiles");
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
export async function keepTiles(key, tiles) {
  const db = await idb();
  return new Promise((ok, no) => {
    const tx = db.transaction("tiles", "readwrite");
    tx.objectStore("tiles").put(tiles, key);
    tx.oncomplete = ok;
    tx.onerror = () => no(tx.error);
  });
}
const cache = new Map();
export function tiles(key) {
  if (!cache.has(key))
    cache.set(
      key,
      idb().then(
        (db) =>
          new Promise((ok) => {
            const q = db.transaction("tiles").objectStore("tiles").get(key);
            q.onsuccess = () => ok(q.result || []);
            q.onerror = () => ok([]);
          }),
      ),
    );
  return cache.get(key);
}
