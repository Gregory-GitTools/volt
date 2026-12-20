// График отсечки: время-токовые полосы аппаратов с галочкой «На графике».
// Оси логарифмические; график подстраивается под свою область (ResizeObserver), схема над ним — в своём масштабе.
// Курсор — нажать или вести по графику: вертикаль и горизонталь, показания по каждой полосе.
import { FAMILIES } from "../core/families.js";
import { loads, tripBand } from "../core/calc.js";
import { t, getLang } from "../core/i18n.js";

const COLORS = ["#1a73e8", "#e53935", "#43a047", "#fb8c00", "#7c4dff", "#039be5", "#e91e63", "#546e7a"];
const T0 = -2, T1 = 4; // 0,01 … 10 000 с
const PAD = { l: 52, r: 16, t: 10, b: 24 };

const lg = Math.log10;
const fmt = (v) => (v >= 100 ? Math.round(v) : +v.toPrecision(2)).toLocaleString(getLang());
const amp = (v) => (v >= 1000 ? fmt(v / 1000) + " kA" : fmt(v) + " A");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function createChart(ctx, el) {
  let cursor = null; // { I, t }
  let view = null;
  new ResizeObserver(() => !el.hidden && render()).observe(el);

  function bands() {
    const p = ctx.p;
    const { res } = loads(p);
    const out = [];
    for (const b of Object.values(p.blocks)) {
      if (!b.chart || !FAMILIES[b.fam]?.chart) continue;
      const band = tripBand(b);
      if (!band || !(band.ref > 0)) continue;
      out.push({ b, band, color: COLORS[out.length % COLORS.length], I: res[b.id]?.I || 0 });
    }
    return out;
  }

  function render() {
    if (!ctx.p || el.hidden) return;
    const W = el.clientWidth, H = el.clientHeight;
    if (W < 50 || H < 50) return;
    const list = bands();
    // диапазон токов — от десятой доли наименьшего номинала до сотни наибольших
    const refs = list.map((x) => x.band.ref);
    const I0 = refs.length ? Math.floor(lg(Math.min(...refs) / 2)) : 0;
    const I1 = refs.length ? Math.max(I0 + 2, Math.ceil(lg(Math.max(...refs) * 40))) : 5;
    const X = (i) => PAD.l + ((lg(i) - I0) / (I1 - I0)) * (W - PAD.l - PAD.r);
    const Y = (s) => PAD.t + ((T1 - lg(s)) / (T1 - T0)) * (H - PAD.t - PAD.b);
    view = { W, H, I0, I1, X, Y, list };

    let s = "";
    // сетка
    for (let d = I0; d <= I1; d++) {
      for (let k = 1; k < 10; k++) {
        const v = k * 10 ** d;
        if (lg(v) > I1) break;
        s += `<path d="M${X(v)} ${PAD.t}V${H - PAD.b}" stroke="var(--line)" stroke-width="${k === 1 ? 1 : 0.5}" opacity="${k === 1 ? 1 : 0.6}"/>`;
      }
      s += `<text x="${X(10 ** d)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="var(--muted)">${amp(10 ** d)}</text>`;
    }
    for (let d = T0; d <= T1; d++) {
      for (let k = 1; k < 10; k++) {
        const v = k * 10 ** d;
        if (lg(v) > T1) break;
        s += `<path d="M${PAD.l} ${Y(v)}H${W - PAD.r}" stroke="var(--line)" stroke-width="${k === 1 ? 1 : 0.5}" opacity="${k === 1 ? 1 : 0.6}"/>`;
      }
      s += `<text x="${PAD.l - 6}" y="${Y(10 ** d) + 3}" font-size="10" text-anchor="end" fill="var(--muted)">${fmt(10 ** d)} s</text>`;
    }

    // полосы
    const clampT = (v) => Math.min(10 ** T1, Math.max(10 ** T0, v));
    for (const { b, band, color, I } of list) {
      const hi = [], lo = [];
      for (let k = 0; k <= 240; k++) {
        const i = 10 ** (I0 + ((I1 - I0) * k) / 240);
        const [tmin, tmax] = band.at(i / band.ref);
        if (tmin === Infinity) continue;
        lo.push(`${X(i).toFixed(1)} ${Y(clampT(tmin)).toFixed(1)}`);
        hi.push(`${X(i).toFixed(1)} ${Y(clampT(tmax)).toFixed(1)}`);
      }
      if (!lo.length) continue;
      s += `<path d="M${hi.join("L")}L${lo.reverse().join("L")}Z" fill="${color}" fill-opacity="0.16" stroke="none"/>`;
      s += `<path d="M${hi.join("L")}" fill="none" stroke="${color}" stroke-width="1.6"/>`;
      s += `<path d="M${lo.reverse().join("L")}" fill="none" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 3"/>`;
      // расчётный ток аппарата — короткая черта внизу
      if (I > 0 && lg(I) > I0 && lg(I) < I1) s += `<path d="M${X(I)} ${H - PAD.b}v-14" stroke="${color}" stroke-width="2"/><text x="${X(I) + 3}" y="${H - PAD.b - 4}" font-size="9" fill="${color}">${esc(b.attrs.TAG1)}</text>`;
    }

    // легенда
    let ly = PAD.t + 4;
    for (const { b, band, color } of list) {
      s += `<rect x="${PAD.l + 8}" y="${ly}" width="10" height="10" rx="2" fill="${color}"/><text x="${PAD.l + 22}" y="${ly + 9}" font-size="11" fill="var(--text)">${esc(b.attrs.TAG1)} · ${esc(b.attrs.CURVE && FAMILIES[b.fam].chart === "cb" ? b.attrs.CURVE : FAMILIES[b.fam].letter)} ${amp(band.ref)}</text>`;
      ly += 15;
    }

    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><title>${esc(t("chartNote"))}</title><rect x="${PAD.l}" y="${PAD.t}" width="${W - PAD.l - PAD.r}" height="${H - PAD.t - PAD.b}" fill="none" stroke="var(--line)"/>${s}<g class="cur"></g></svg><div class="read"></div>`;
    const svg = el.firstChild;
    svg.onpointerdown = (e) => {
      svg.setPointerCapture(e.pointerId);
      pick(e);
      svg.onpointermove = pick;
      svg.onpointerup = () => (svg.onpointermove = svg.onpointerup = null);
    };
    drawCursor();
  }

  function drawCursor() {
    const g = el.querySelector(".cur");
    if (!g) return;
    el.querySelector(".read").innerHTML = readout();
    if (!cursor) return (g.innerHTML = "");
    const { X, Y, W, H } = view;
    const cx = X(cursor.I), cy = Y(cursor.t);
    g.innerHTML = `<path d="M${cx} ${PAD.t}V${H - PAD.b}M${PAD.l} ${cy}H${W - PAD.r}" stroke="var(--text)" stroke-width="1" stroke-dasharray="3 3"/><circle cx="${cx}" cy="${cy}" r="3.5" fill="var(--text)"/>`;
  }

  function pick(e) {
    const r = el.getBoundingClientRect();
    const { W, H, I0, I1 } = view;
    const x = Math.min(W - PAD.r, Math.max(PAD.l, e.clientX - r.left));
    const y = Math.min(H - PAD.b, Math.max(PAD.t, e.clientY - r.top));
    cursor = {
      I: 10 ** (I0 + ((x - PAD.l) / (W - PAD.l - PAD.r)) * (I1 - I0)),
      t: 10 ** (T1 - ((y - PAD.t) / (H - PAD.t - PAD.b)) * (T1 - T0)),
    };
    drawCursor();
  }

  // показания: ток и время курсора, время срабатывания каждой полосы при этом токе
  function readout() {
    if (!cursor) return "";
    let s = `<div><b>${t("cursor")}</b>: ${amp(cursor.I)} · ${fmt(cursor.t)} s</div>`;
    for (const { b, band, color } of view.list) {
      const [tmin, tmax] = band.at(cursor.I / band.ref);
      let v;
      if (tmin === Infinity) v = t("noTrip");
      else if (tmax <= 0.0101) v = t("instant");
      else v = `${fmt(tmin)} – ${tmax === Infinity ? "∞" : fmt(tmax)} s`;
      s += `<div><span class="key" style="background:${color}"></span>${esc(b.attrs.TAG1)}: ${v}</div>`;
    }
    return s;
  }

  return { render };
}
