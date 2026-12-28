// Символы по описанию блоков: графика и точки подключения берутся из папки каталога (describe/Aller/<СЕМЕЙСТВО>.json),
// DWG не нужны. Папка не подключена или подходящего описания нет — лист рисует свой упрощённый символ (symbols.js).
// Годится вертикальный символ, у которого вводы сверху, выводы снизу под ними и шаг полюсов 5 — тогда всё ложится на сетку листа.
// Один полюс повторяется на нужное число полюсов; у первого может быть свой вид — с приводом.
import { FAMILIES } from "./families.js";

export const FILES = ["CB", "CR", "DS", "FU", "MS", "OL", "LT", "PB", "SS", "LS", "TD", "SW"];
const PITCH = 5; // шаг полюсов, единиц чертежа
let syms = new Map(); // имя → { name, fam, k: полюсов, nc, len, box, geom, link }

const near = (a, b) => Math.abs(a - b) < 0.06;
// описание блока → символ; начало координат — верхний вывод первого полюса, y — вниз. null — листу не подходит
function toSym(name, d) {
  if (d.orient !== "V" || !d.geom?.length || !d.size) return null;
  const pin = (side) => d.attrs.filter((a) => new RegExp(`^X${side}TERM\\d+$`).test(a.tag)).sort((a, b) => a.x - b.x);
  const top = pin(2), all = pin(8);
  if (!top.length || d.attrs.some((a) => /^X[014]TERM\d+$/.test(a.tag))) return null;
  const x0 = top[0].x, y0 = top[0].y;
  const under = all.filter((a) => top.some((q) => near(q.x, a.x))), rest = all.filter((a) => !under.includes(a));
  if (under.length !== top.length || top.some((a, i) => !near(a.x, x0 + i * PITCH) || !near(a.y, y0))) return null;
  const len = y0 - under[0].y;
  if (under.some((a) => !near(y0 - a.y, len)) || len < 10 || len > 35) return null;
  // третий вывод переключающего контакта — НЗ, слева от общего
  if (rest.length > 1 || (rest.length && (top.length > 1 || !near(rest[0].x, x0 - PITCH) || !near(rest[0].y, under[0].y)))) return null;
  const geom = d.geom.map((g) => {
    const p = [...g];
    if (g[0] === "L") for (const i of [1, 3]) (p[i] = g[i] - x0), (p[i + 1] = y0 - g[i + 1]);
    else if (g[0] === "P") for (let i = 2; i < g.length; i += 2) (p[i] = g[i] - x0), (p[i + 1] = y0 - g[i + 1]);
    else (p[1] = g[1] - x0), (p[2] = y0 - g[2]);
    return p;
  });
  return { name, fam: d.family, k: top.length, nc: !!rest.length, len, box: [d.size[0] - x0, d.size[2] - x0], geom, link: d.attrs.some((a) => /LINK$/.test(a.tag)) };
}
// файлы описаний: { CB: содержимое CB.json, … } → символы (их и хранит браузер)
export function read(files) {
  const out = [];
  for (const d of Object.values(files))
    for (const [k, b] of Object.entries(d)) {
      const name = String(b.file || b.name || k).replace(/\.dwg$/i, ""), s = toSym(name, b);
      if (s) out.push(s);
    }
  return out;
}
export const use = (list) => (syms = new Map((list || []).map((s) => [s.name, s])));
export const count = () => syms.size;

// ---------- какой символ у аппарата ----------
// контакт реле или контактора на схеме управления — реле, подчинённое мастеру
export const isContact = (b) => b.fam === "KA" && !!b.of;
const byContact = (b, no, nc, co) => ({ NO: no, NC: nc, CO: co })[b.attrs.CONTACT || "NO"];
const USUAL = {
  CB: () => "VCB1", MS: () => "VCB11THI", DS: () => "VDS11", FU: () => "VFU1", CR: () => "VMS21", OL: () => "VOL1",
  LT: () => "VLT1H25",
  KA: (b) => (isContact(b) ? byContact(b, "VCR21", "VCR22", "VCR23") : "VCR1K1"),
  PB: (b) => byContact(b, "VPB11", "VPB12"),
  ES: (b) => byContact(b, "VPB11ML", "VPB12MTL"),
  SS: (b) => byContact(b, b.attrs.POS === "3" ? "VSS11ZB4BD5" : "VSS112"),
  LS: (b) => byContact(b, "VLS11", "VLS12"),
};
// из каких файлов можно выбрать замену
const FROM = { CB: ["CB"], MS: ["CB", "MS"], DS: ["DS", "CB"], FU: ["FU"], CR: ["MS", "CR", "CB"], OL: ["OL", "CB"], LT: ["LT"], PB: ["PB"], ES: ["PB"], SS: ["SS"], LS: ["LS"] };
const from = (b) => (b.fam === "KA" ? (isContact(b) ? ["CR", "TD", "MS", "SW", "OL"] : ["CR", "TD", "MS"]) : FROM[b.fam] || []);
const polesOf = (b) => (["ctl", "acc"].includes(FAMILIES[b.fam]?.kind) ? 1 : Math.max(1, +b.attrs.POLES || 3));
const wantsNc = (b) => b.attrs.CONTACT === "CO" && (isContact(b) || ["PB", "ES", "SS", "LS"].includes(b.fam));
const fits = (s, b) => s && (s.k === 1 || s.k === polesOf(b)) && s.nc === wantsNc(b);

export function choices(b) {
  const f = from(b);
  return [...syms.values()].filter((s) => f.includes(s.fam) && fits(s, b)).map((s) => s.name).sort();
}
// выбранный для аппарата, иначе обычный для семейства; null — описания нет
export function symbolOf(b) {
  if (!USUAL[b.fam] || !syms.size) return null;
  const own = syms.get(b.sym);
  const s = fits(own, b) ? own : syms.get(USUAL[b.fam](b));
  if (!fits(s, b)) return null;
  const n = polesOf(b), parts = [];
  if (s.k === n) parts.push([s, 0]);
  else {
    // второй и следующие полюсы — без привода: VCB11THI → VCB21THI
    const child = ["CB", "DS"].includes(s.fam) && s.name[3] === "1" ? syms.get(s.name.slice(0, 3) + "2" + s.name.slice(4)) : null;
    const next = child && child.k === 1 && !child.nc && near(child.len, s.len) ? child : s;
    for (let i = 0; i < n; i++) parts.push([i ? next : s, i * PITCH]);
  }
  // катушка контактора — справа от полюсов
  const coil = b.fam === "CR" ? syms.get("VMS1") || syms.get("VCR1K1") : null, coilX = (n + 1) * PITCH;
  if (coil) parts.push([coil, coilX]);
  const links = [];
  if (s.link && s.k === 1) for (let i = 1; i < n; i++) links.push(i * PITCH - 4);
  if (coil) links.push(n * PITCH - 3.2);
  return {
    name: s.name, n, len: s.len, coil: coil ? { x: coilX, len: coil.len } : null, ncX: s.nc ? -PITCH : null,
    left: Math.min(...parts.map(([q, x]) => q.box[0] + x)), right: Math.max(...parts.map(([q, x]) => q.box[1] + x)),
    parts, links,
  };
}

// ---------- рисунок: в единицах чертежа, px — точек в единице ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const r3 = (v) => Math.round(v * 1000) / 1000;
function draw(geom, dx) {
  let d = "", rest = "";
  for (const g of geom) {
    const [k, a, b, c, e, f] = g;
    if (k === "L") d += `M${r3(a + dx)} ${r3(b)}L${r3(c + dx)} ${r3(e)}`;
    else if (k === "P") {
      let s = "";
      for (let i = 2; i < g.length; i += 2) s += (i > 2 ? "L" : "M") + r3(g[i] + dx) + " " + r3(g[i + 1]);
      d += s;
    } else if (k === "C") rest += `<circle cx="${r3(a + dx)}" cy="${r3(b)}" r="${r3(c)}"/>`;
    else if (k === "A") {
      // углы — против часовой от оси X; y уже вниз
      const at = (q) => `${r3(a + dx + c * Math.cos((q * Math.PI) / 180))} ${r3(b - c * Math.sin((q * Math.PI) / 180))}`;
      d += `M${at(e)}A${r3(c)} ${r3(c)} 0 ${(((f - e) % 360) + 360) % 360 > 180 ? 1 : 0} 0 ${at(f)}`;
    } else if (k === "T") rest += `<text transform="translate(${r3(a + dx)} ${r3(b)}) rotate(${-(e || 0)}) scale(.7 1)" font-size="${r3(c / 0.735)}" text-anchor="${["start", "middle", "end"][f] || "middle"}" fill="currentColor" stroke="none">${esc(g[6] ?? "")}</text>`;
  }
  return `<path d="${d}"/>${rest}`;
}
export function svg(y, px) {
  const h = Math.max(y.len, y.coil?.len || 0), w = y.right - y.left;
  const link = y.links.map((x) => `M${r3(x - 1)} 10H${r3(x + 1)}`).join("");
  return `<svg class="sym-d" width="${w * px}" height="${h * px}" viewBox="${r3(y.left)} 0 ${r3(w)} ${r3(h)}" fill="none" stroke="currentColor" style="overflow:visible">${y.parts.map(([s, x]) => draw(s.geom, x)).join("")}${link ? `<path d="${link}" style="stroke:var(--link, currentColor)"/>` : ""}</svg>`;
}
