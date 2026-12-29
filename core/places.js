// Где на чертеже вывод аппарата: ищется сам номер вывода рядом с обозначением аппарата, а не аппарат целиком —
// клеммник может быть нарисован по всему листу и на нескольких листах. Координаты — поля чертежа (как у tiles и hits).
import { termList, termOf } from "./terms.js";

const UN = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' };

// надписи листа: { s, x, y, fs } — середина надписи и высота букв
export function texts(tile) {
  const out = [];
  for (const m of tile.svg.matchAll(/<text transform="translate\(([-\d.]+) ([-\d.]+)\)([^"]*)"([^>]*)>([\s\S]*?)<\/text>/g)) {
    const s = m[5].replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot);/g, (q) => UN[q]).trim();
    if (!s || s.length > 24) continue;
    const at = m[4], num = (re, d) => +(at.match(re)?.[1] ?? d);
    const fs = num(/font-size:([\d.]+)/, 10), len = num(/textLength="([\d.]+)"/, s.length * fs * 0.45);
    const anchor = at.match(/text-anchor="(\w+)"/)?.[1], a = (+(m[3].match(/rotate\((-?[\d.]+)/)?.[1] || 0) * Math.PI) / 180;
    const along = anchor === "middle" ? 0 : anchor === "end" ? -len / 2 : len / 2;
    const put = (s, k) => out.push({ s, fs, x: tile.x + +m[1] + (along + k) * Math.cos(a) + fs * 0.35 * Math.sin(a), y: tile.y + +m[2] + (along + k) * Math.sin(a) - fs * 0.35 * Math.cos(a) });
    put(s, 0);
    // выводы полюсов одной надписью: «T1T2T3», «L1 L2 L3»
    const parts = s.match(/^(?:[A-Z]{0,2}\d{1,2}\s?){2,}$/) && s.match(/[A-Z]{1,2}\d{1,2}|(?<=^|\s)\d{1,2}(?=\s|$)/g);
    if (parts?.length > 1) parts.forEach((q, i) => put(q, len * ((i + 0.5) / parts.length - 0.5)));
  }
  return out;
}

const gap = (v, a, b) => Math.max(a - v, 0, v - b);
const median = (l) => l.sort((a, b) => a - b)[l.length >> 1] || 0;
const inside = (t, h) => h.x >= t.x && h.x < t.x + t.w && h.y >= t.y && h.y < t.y + t.h;
// клеммы ряда подписаны один раз, слева — у клеммника ближе то, что в одном ряду с обозначением;
// у остальных номера вывода стоят над обозначением или под ним
function far(w, h, strip) {
  const dx = gap(w.x, h.x, h.x + h.w), dy = gap(w.y, h.y, h.y + h.h);
  if (strip) return dy < 14 ? dy + dx * 0.2 : 40 + (dx < 14 ? dx + dy * 0.6 : Math.hypot(dx, dy));
  return dx < 8 ? dx + dy * 0.4 : Math.hypot(dx, dy);
}
// зона листа по цифрам и буквам его рамки: «/3.B2», без рамки — «/3»
function zone(words, tile, x, y) {
  const near = (l, k, v) => l.sort((a, b) => Math.abs(a[k] - v) - Math.abs(b[k] - v))[0]?.s || "";
  const col = words.filter((w) => /^\d{1,2}$/.test(w.s) && w.y - tile.y < tile.h * 0.03), row = words.filter((w) => /^[A-Z]$/.test(w.s) && w.x - tile.x < tile.w * 0.03);
  return col.length > 2 ? "." + (row.length > 2 ? near(row, "y", y) : "") + near(col, "x", x) : "";
}
// точка поля чертежа → ссылка «/3.B2»
export function spot(tiles, x, y) {
  const n = tiles.findIndex((t) => inside(t, { x, y }));
  return n < 0 ? "" : `/${n + 1}` + zone(texts(tiles[n]), tiles[n], x, y);
}
// Места вывода term аппарата id: лучшее на каждом листе, ближние — первыми, общий вид щита (мелкие надписи) — последним.
// hits — места всех аппаратов: номер, который ближе к соседнему аппарату, — его. strip(id) — это клеммник.
// Без вывода («-PE») — места самого обозначения
export function find(tiles, cacheOf, hits, id, term, strip = () => false) {
  const out = [], want = term.trim().toUpperCase();
  const size = tiles.map((t) => median(cacheOf(t).map((w) => w.fs))), usual = median(size.filter(Boolean));
  tiles.forEach((tile, n) => {
    const all = hits.filter((h) => inside(tile, h)), here = all.filter((h) => h.id === id);
    if (!here.length) return;
    const small = size[n] < usual / 2, add = (x, y, d) => ({ x: Math.round(x), y: Math.round(y), d, sheet: n + 1, small });
    if (!want) return out.push(...here.map((h) => add(h.x + h.w / 2, h.y + h.h / 2, 0)));
    let best = null;
    for (const w of cacheOf(tile)) {
      if (w.s.toUpperCase() !== want) continue;
      // рамка листа с номерами зон — не выводы
      if (w.y - tile.y < tile.h * 0.017 || w.x - tile.x < tile.w * 0.012 || w.y - tile.y > tile.h * 0.885) continue;
      const d = Math.min(...here.map((h) => far(w, h, strip(id))));
      if (d > 120 || (best && d >= best.d)) continue;
      if (all.some((h) => h.id !== id && far(w, h, strip(h.id)) < d * 0.6 - 3)) continue;
      best = add(w.x, w.y, d);
    }
    if (best) out.push(best);
  });
  for (const a of out) a.s = `/${a.sheet}` + zone(cacheOf(tiles[a.sheet - 1]), tiles[a.sheet - 1], a.x, a.y);
  return out.sort((a, b) => a.small - b.small || a.d - b.d);
}
// что показать ссылками: общий вид щита — только когда на схемах вывода нет, далёкое — только когда нет близкого
export const best = (l) => l.filter((a) => a.small === l[0].small && a.d < l[0].d + 40);

// вывод на листах, нарисованных в Volt: у одного обозначения может быть несколько символов (ряд клемм, контакты реле)
export function pinsOf(p, view, tag, term) {
  const bare = (s) => String(s || "").trim().replace(/^-/, "").toUpperCase(), out = [];
  for (const id of Object.keys(p.sheets?.[view]?.items || {})) {
    const b = p.blocks[id];
    if (!b || bare((p.blocks[b.of] || b).attrs.TAG1) !== bare(tag)) continue;
    const x = term ? termList(b).find((x) => termOf(b, x).toUpperCase() === term.toUpperCase()) : null;
    if (x) out.push({ id, k: id + "|" + x.key });
    else if (!term) out.push({ id });
  }
  return out;
}
