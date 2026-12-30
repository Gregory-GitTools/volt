// Условные обозначения по IEC 60617 — упрощённые, для поля калькулятора.
// Один полюс рисуется в рамке 24×48: провод входит сверху в (12,0), выходит снизу в (12,48).
// Мелкий вид — один полюс (однолинейная схема), крупный — все полюсы с номерами выводов и механической связью.

const S = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
// на схеме линии тоньше, чем на кнопках
const SCH = S.replace('stroke-width="1.6"', 'stroke-width="1.3"');
const SCH_L = S.replace('stroke-width="1.6"', 'stroke-width="1.5"');

// контакт: подвижный нож от нижней точки вверх влево
const blade = '<path d="M12 0V14M12 48V32L4 15"/>';
// тот же контакт в исходном состоянии по атрибуту CONTACT: НЗ — нож справа касается верхнего вывода;
// переключающий — общий вывод сверху, НО снизу по оси, НЗ снизу слева
const BLADES = {
  NC: '<path d="M12 0V14H20M12 48V32L19 11.5"/>',
  CO: '<path d="M12 0V14L4 34M12 48V32M1 48V31.5H7"/>',
};
const POLE = {
  CB: blade + '<path d="M9.5 11.5l5 5M14.5 11.5l-5 5"/>',
  // автомат защиты двигателя: на выводе под ножом — тепловой (сверху) и электромагнитный I> (снизу) расцепители
  MP: '<path d="M12 0V14M12 48V46M12 34V32L4 15"/><path d="M9.5 11.5l5 5M14.5 11.5l-5 5"/><path d="M5 34h14v12H5zM5 40h14"/><path d="M7.5 38.5h3v-3h3v3h3"/><path d="M9 41.5v3M11 41.5l3 1.5-3 1.5"/>',
  DS: blade + '<path d="M8 14h8"/><circle cx="12" cy="14" r="0.1"/>',
  MS: blade + '<path d="M8.5 14a3.5 3.5 0 0 1 7 0"/>',
  FU: '<path d="M12 0V48"/><rect x="7" y="12" width="10" height="24"/>',
  OL: '<path d="M12 0V14M12 34V48"/><path d="M12 14h5v5h-10v5h10v5h-5v5"/>',
  W0: '<path d="M12 0V48"/><ellipse cx="12" cy="24" rx="7" ry="3"/>',
  T0: '<path d="M12 0V20M12 28V48"/><circle cx="12" cy="24" r="4"/>',
  BUS: '<path d="M12 0V48"/>',
  ATS: blade + '<path d="M20 15l-8 17"/>',
};

// символы целиком (без полюсов): ввод, нагрузки, трансформатор, ПЧ
const WHOLE = {
  LINE: '<path d="M1 4h22M1 10h22M1 16h22"/><path d="M12 16V48"/>',
  SRC: '<circle cx="12" cy="18" r="10"/><path d="M7 18c2-4 3-4 5 0s3 4 5 0"/><path d="M12 28V48"/>',
  MO: '<path d="M12 0V10"/><circle cx="12" cy="24" r="13"/><text x="12" y="25" font-size="11" text-anchor="middle" fill="currentColor" stroke="none">M</text><text x="12" y="34" font-size="7" text-anchor="middle" fill="currentColor" stroke="none">3~</text>',
  LD: '<path d="M12 0V12"/><rect x="2" y="12" width="20" height="24"/><path d="M2 12l20 24"/>',
  XF: '<path d="M12 0V6"/><circle cx="12" cy="16" r="9"/><circle cx="12" cy="29" r="9"/><path d="M12 38V48"/>',
  VF: '<path d="M12 0V8"/><rect x="1" y="8" width="22" height="30"/><path d="M1 38L23 8"/><path d="M4 17c1.5-3 2.5-3 4 0s2.5 3 4 0"/><path d="M12 32c1.5-3 2.5-3 4 0s2.5 3 4 0"/><path d="M12 38V48"/>',
  // цепи управления: лампа — круг с крестом; кнопка, аварийный стоп, переключатель, концевик — контакт с приводом
  LT: '<path d="M12 0V14M12 34V48"/><circle cx="12" cy="24" r="10"/><path d="M5 17l14 14M19 17L5 31"/>',
  PB: blade + '<path d="M8 23.5H1" stroke-dasharray="2 1.5"/><path d="M1 19.5v8"/>',
  ES: blade + '<path d="M8 23.5H3" stroke-dasharray="2 1.5"/><path d="M3 18a5.5 5.5 0 0 0 0 11z"/>',
  SS: blade + '<path d="M8 23.5H3" stroke-dasharray="2 1.5"/><path d="M1 19.5l2 4-2 4"/>',
  LS: blade + '<path d="M8 23.5H5l-3 4h6z"/>',
  KA: '<path d="M12 0V15M12 33V48"/><rect x="4" y="15" width="16" height="18"/>',
  PW: '<path d="M12 0V8"/><rect x="1" y="8" width="22" height="30"/><path d="M1 38L23 8"/><path d="M4 17c1.5-3 2.5-3 4 0s2.5 3 4 0"/><path d="M13 30h7M13 33h7"/><path d="M12 38V48"/>',
  AX: blade,
  SX: blade + '<path d="M3 6h4"/>',
  SH: '<rect x="4" y="14" width="16" height="20"/><path d="M12 0V14M12 34V48"/>',
  DR: '<circle cx="12" cy="24" r="10"/><text x="12" y="28" font-size="11" text-anchor="middle" fill="currentColor" stroke="none">M</text>',
};

// символ аппарата целиком: контакт рисуется таким, какой выбран; у НЗ привод дотягивается до ножа справа
function whole(b) {
  if (b.fam === "KA" && b.of) b = { ...b, fam: "AX" }; // контакт реле, а не катушка
  const g = WHOLE[b.fam], v = BLADES[b.attrs?.CONTACT];
  if (!v || !g?.startsWith(blade)) return g;
  return v + g.slice(blade.length) + (b.attrs.CONTACT === "NC" && /M8 23\.5H/.test(g) ? '<path d="M15 23.5H8" stroke-dasharray="2 1.5"/>' : "");
}

const POLE_W = 14; // шаг полюсов крупного символа — как шаг линий шины

export function poles(b) {
  if (WHOLE[b.fam]) return 1;
  return Math.max(1, +b.attrs.POLES || 3);
}

export const isWhole = (fam) => !!WHOLE[fam];

// размеры крупного символа в пикселях: ширина, высота, ось первого полюса, вход и выход провода, шаг полюсов;
// у катушки контактора середина при x = 14n + 9
export function largeGeom(b) {
  if (WHOLE[b.fam]) return { w: 36, h: 96, ax: 18, top: 18, bot: 90, n: 1, pitch: 0 };
  const n = poles(b);
  const extra = b.fam === "MS" ? 18 : 0;
  return { w: (n * POLE_W + extra) * 1.5, h: 84, ax: 13 * 1.5, top: 6, bot: 78, n, pitch: POLE_W * 1.5 };
}

// мелкий вид — один полюс
export function small(b) {
  const g = whole(b) || POLE[b.fam] || POLE.BUS;
  return `<svg class="sym" viewBox="0 0 24 48" width="24" height="48"><g ${SCH}>${g}</g></svg>`;
}

// крупный вид — все полюсы и пунктир механической связи; маркировку выводов подписывает лист — шрифтом линий шины
const OPEN = 'style="overflow:visible"'; // крайний полюс с приводом шире своего шага — не обрезать
export function large(b) {
  if (WHOLE[b.fam]) return `<svg class="sym" viewBox="0 -12 24 64" width="36" height="96" ${OPEN}><g ${SCH_L}>${whole(b)}</g></svg>`;
  const n = poles(b);
  const g = POLE[b.fam] || POLE.BUS;
  const w = n * POLE_W;
  let s = "";
  for (let i = 0; i < n; i++) {
    s += `<g transform="translate(${i * POLE_W + 1} 0)">${g}</g>`;
  }
  // механическая связь — по одной тонкой чёрточке между ножами (нож на высоте связи — x = 8.3 + 14i);
  // у контактора — и до катушки, у автомата защиты двигателя — от ручного привода слева
  const at = [];
  if (["CB", "MP", "DS", "MS", "ATS"].includes(b.fam) && (n > 1 || b.fam !== "CB")) for (let i = 0; i < n; i++) at.push(8.3 + i * POLE_W);
  if (b.fam === "MP") at.unshift(-1);
  if (b.fam === "MS") at.push(w + 4);
  let link = "";
  for (let i = 1; i < at.length; i++) {
    const c = (at[i - 1] + at[i]) / 2;
    link += `M${c - 3} 22H${c + 3}`;
  }
  link = link ? `<path d="${link}" stroke-width=".7" style="stroke:var(--link, currentColor)"/>` : "";
  const hand = b.fam === "MP" ? '<path d="M-7 19h6v6h-6zM-4 19v6M-7 22h6"/>' : "";
  const coil = b.fam === "MS" ? `<rect x="${w + 4}" y="16" width="10" height="12"/>` : "";
  const extra = b.fam === "MS" ? 18 : 0;
  return `<svg class="sym" viewBox="0 -4 ${w + extra} 56" width="${(w + extra) * 1.5}" height="84" ${OPEN}><g ${SCH_L}>${s}${link}${hand}${coil}</g></svg>`;
}

// значки только для барабана (на схеме — с выводами): клемма — перечёркнутый кружок
// шина — три линии, АВР — стрелка в обе стороны
const ICON = {
  PART: '<path d="M12 15l7.8 4.5v9L12 33l-7.8-4.5v-9z"/><circle cx="12" cy="24" r="3.5"/>',
  T0: '<circle cx="12" cy="24" r="6"/><path d="M7.5 28.5l9-9"/>',
  BB: '<path d="M5 12V36M12 12V36M19 12V36"/>',
  ATS: '<path d="M2 24h20M6 20l-4 4 4 4M18 20l4 4-4 4"/>',
};
// крупные значки барабана — без выводов, квадрат 24×24 вокруг середины
const M = (y, size, s) => `<text x="12" y="${y}" font-size="${size}" text-anchor="middle" fill="currentColor" stroke="none">${s}</text>`;
const WAVE = '<circle cx="12" cy="24" r="11"/><path d="M6 24c2-5 4-5 6 0s4 5 6 0"/>';
const BIG = {
  MO: '<circle cx="12" cy="24" r="11"/>' + M(25.5, 10, "M") + M(32.5, 6, "3~"),
  DR: '<circle cx="12" cy="24" r="11"/>' + M(28, 12, "M"),
  SRC: WAVE,
  SOURCES: WAVE,
  LINE: '<path d="M1 17h22M1 24h22M1 31h22"/><path d="M14.5 13l-5 10.5h5l-5 10.5"/>',
};

// значок семейства для перечня аппаратуры
export function icon(fam) {
  if (BIG[fam]) return `<svg class="big" viewBox="0 12 24 24" width="22" height="22"><g ${S} stroke-width="2">${BIG[fam]}</g></svg>`;
  const g = ICON[fam] || WHOLE[fam] || POLE[fam] || POLE.BUS;
  return `<svg viewBox="0 0 24 48" width="14" height="28"><g ${S} stroke-width="2">${g}</g></svg>`;
}

// ---------- значки интерфейса (24×24, линия одной толщины) ----------
const I = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const UI = {
  search: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'),
  // команды вида
  select: I('<path d="M6 3v16l4.2-4 2.8 6.5 2.6-1.1-2.8-6.4H19z"/>'),
  zHand: I('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V13M17 9.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8l-2.1-3.3a1.6 1.6 0 0 1 2.6-1.8L8 16"/>'),
  zExtents: I('<path d="M3 8V3h5M3 3l5 5M21 8V3h-5M21 3l-5 5M3 16v5h5M3 21l4-4"/><circle cx="14" cy="14" r="4"/><path d="M17 17l4 4"/>'),
  zWindow: I('<path d="M3 3h13v8M3 3v11h6" stroke-dasharray="2.5 2"/><circle cx="14" cy="14" r="4"/><path d="M17 17l4 4"/>'),
  zPrev: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M13.5 10.5h-6M10 8l-2.5 2.5L10 13"/>'),
  zRealtime: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M7.5 9h4M9.5 7v4M10 13h4"/>'),
  zAll: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><rect x="7.5" y="7.5" width="6" height="6"/>'),
  zDynamic: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><rect x="7" y="8" width="7" height="5" stroke-dasharray="2 1.5"/>'),
  zScale: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M8 13l2.5-5M13 13l-2.5-5M8.8 11.5h3.4"/>'),
  zCenter: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><circle cx="10.5" cy="10.5" r="1.4" fill="currentColor"/>'),
  zFind: I('<path d="M3 5h18M3 10h7M3 15h5"/><circle cx="16" cy="15" r="4"/><path d="M19 18l3 3"/>'),
  zObject: I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><rect x="8" y="8" width="5" height="5" fill="currentColor"/>'),
  parts: I('<rect x="3" y="3" width="7.5" height="7.5" rx="1"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1"/><path d="M17.25 14v6.5M14 17.25h6.5"/>'),
  calc: I('<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M8 6.5h8"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01" stroke-width="2.6"/>'),
  line: I('<path d="M12 2v4M12 18v4"/><rect x="9" y="6" width="6" height="5"/><path d="M12 11v2"/><circle cx="12" cy="15.5" r="2.5"/>'),
  principal: I('<path d="M6 2v6l-3 6M6 22v-8M12 2v6l-3 6M12 22v-8M18 2v6l-3 6M18 22v-8"/><path d="M4.5 11H16" stroke-dasharray="1.5 2"/>'),
  control: I('<path d="M3 4v16M21 4v16M3 8h5l3-3M14 8h7M3 16h6"/><rect x="9" y="13" width="7" height="6"/><path d="M16 16h5"/>'),
  windows: I('<rect x="7.5" y="3" width="14" height="11.5" rx="1.5"/><path d="M7.5 6.5h14"/><path d="M4.5 9H4a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 4 21h11a1.5 1.5 0 0 0 1.5-1.5v-2"/>'),
  strips: I('<rect x="2.5" y="5" width="19" height="14" rx="1.5"/><path d="M8.8 5v14M15.2 5v14"/><circle cx="5.6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.4" cy="12" r="1.2"/>'),
  swap: I('<path d="M3 8h15M14 4l4 4-4 4M21 16H6M10 12l-4 4 4 4"/>'),
  spec: I('<path d="M4 6h2M4 12h2M4 18h2M9 6h11M9 12h11M9 18h11"/>'),
  cables: I('<path d="M2 12h6M16 6h6M16 12h6M16 18h6M8 12c4 0 4-6 8-6M8 12h8M8 12c4 0 4 6 8 6"/>'),
  marking: I('<path d="M2 12h3M9 5h11a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H9l-4-7z"/><path d="M11.5 10h6.5M11.5 14h6.5"/>'),
  plc: I('<rect x="6" y="4" width="12" height="16" rx="1"/><path d="M3 8h3M3 12h3M3 16h3M18 8h3M18 12h3M18 16h3"/>'),
  chart: I('<path d="M3 3v18h18"/><path d="M6 6c3 0 4 6 7 9s4 2 7 2"/><path d="M14 3v18" stroke-dasharray="2 2"/>'),
  // шестерёнка — по мотивам Lucide «settings» (ISC)
  settings: I('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  left: I('<path d="M15 5l-7 7 7 7"/>'),
  right: I('<path d="M9 5l7 7-7 7"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  minus: I('<path d="M5 12h14"/>'),
  copy: I('<path d="M8 8h13v13H8z"/><path d="M4 16V3h13"/>'),
  noCheck: I('<path d="M4 12.5l5 5L20 6.5"/><path d="M4 3l16 18"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  collapsed: I('<path d="M4 12h16"/>'),
  // виды точки: линейная — один выключатель, принципиальная — три параллельно
  lineView: I('<path d="M12 3v5"/><path d="M12 21v-6l-4.5-6"/>'),
  principalView: I('<path d="M5 3v5M12 3v5M19 3v5"/><path d="M5 21v-6l-3-5.5M12 21v-6l-3-5.5M19 21v-6l-3-5.5"/>'),
  largeView: I('<rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/>'),
  up: I('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  down: I('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  fold: I('<path d="M7 4l5 5 5-5M7 20l5-5 5 5"/>'),
  unfold: I('<path d="M7 9l5-5 5 5M7 15l5 5 5-5"/>'),
  chev: I('<path d="M6 9l6 6 6-6"/>'),
  share: I('<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="5.5" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4M8.2 13.2l7.6 4"/>'),
  install: I('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>'),
  file: I('<path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5"/>'),
  open: I('<path d="M3 6h7l2 2h9v12H3z"/>'),
  save: I('<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v5h8V4M7 20v-6h10v6"/>'),
  merge: I('<path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5M12.5 11v7M9 14.5h7"/>'),
  catalog: I('<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>'),
  books: I('<path d="M4 4h4v16H4zM8 4h4v16H8z"/><path d="M13 5.2l3.9-1 4 15.4-3.9 1z"/><path d="M4 8h4M8 8h4"/>'),
  dxf: I('<path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5M9 17l3-6 3 6M9.8 15.5h4.4"/>'),
  sheetIn: I('<rect x="3" y="4" width="18" height="16"/><path d="M3 9h18M3 14h18M9 4v16"/>'),
  folder: I('<path d="M3 6h7l2 2h9v12H3z"/><path d="M12 11v6M9 14h6"/>'),
  fromProjects: I('<path d="M4 4h10v12H4z"/><path d="M14 10h6M17 7l3 3-3 3"/><path d="M7 8h4M7 11h4"/>'),
  apply: I('<path d="M4 12.5l5 5L20 6.5"/>'),
};
