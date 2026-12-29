// Рамки щитов: аппараты с одним «Место +» (LOC) обводятся штрихпунктиром с подписью места, как на чертеже.
// Рамка идёт по клеткам: пустое внутри — её, чужое (кабель, аппарат другого места) остаётся снаружи.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const INSET = 4; // рамки соседних щитов не сливаются

// место аппарата; точка без своего места — там же, где то, что её питает
export function placeOf(p, g, id) {
  const b = p.blocks[id];
  const own = String(b?.attrs.LOC || "").trim();
  if (own || !b?.head) return own;
  const up = new Set((g.up[id] || []).map((f) => String(p.blocks[f]?.attrs.LOC || "").trim()));
  return up.size === 1 ? [...up][0] : "";
}

// items: [{ r, c, w, loc }] — ряд, столбец, ширина; → [{ loc, cells: Set("r,c") }], каждая — одним куском
export function regions(items) {
  const occ = new Map(), byLoc = new Map();
  for (const it of items)
    for (let c = it.c; c < it.c + (it.w || 1); c++) {
      occ.set(it.r + "," + c, it.loc);
      if (it.loc) (byLoc.get(it.loc) || byLoc.set(it.loc, []).get(it.loc)).push([it.r, c]);
    }
  const out = [], claimed = new Set();
  const list = [...byLoc].map(([loc, own]) => ({ loc, own, r0: Math.min(...own.map((q) => q[0])), r1: Math.max(...own.map((q) => q[0])) })).sort((a, b) => a.r0 - b.r0);
  for (const { loc, own, r0, r1 } of list) {
    const cells = new Set(own.map((q) => q.join(",")));
    const free = (r, c) => cells.has(r + "," + c) || (!occ.has(r + "," + c) && !claimed.has(r + "," + c));
    const fill = (c, a, z) => {
      for (let r = a; r <= z; r++) if (!free(r, c)) return;
      for (let r = a; r <= z; r++) cells.add(r + "," + c);
    };
    const c0 = Math.min(...own.map((q) => q[1])), c1 = Math.max(...own.map((q) => q[1]));
    for (let c = c0; c <= c1; c++) {
      const mine = own.filter((q) => q[1] === c).map((q) => q[0]).sort((a, b) => a - b);
      if (!mine.length) {
        fill(c, r0, r1);
        continue;
      }
      fill(c, r0, mine[0]);
      mine.forEach((r, i) => i && fill(c, mine[i - 1], r));
      fill(c, mine.at(-1), r1);
    }
    cells.forEach((k) => claimed.add(k));
    // куски, которые не касаются друг друга, — отдельные рамки
    const left = new Set(cells);
    while (left.size) {
      const part = new Set(), q = [left.values().next().value];
      left.delete(q[0]);
      while (q.length) {
        const k = q.pop(), [r, c] = k.split(",").map(Number);
        part.add(k);
        for (const n of [`${r - 1},${c}`, `${r + 1},${c}`, `${r},${c - 1}`, `${r},${c + 1}`]) if (left.delete(n)) q.push(n);
      }
      out.push({ loc, cells: part });
    }
  }
  return out;
}

// контуры куска: обход по часовой стрелке, углы сдвинуты внутрь; x(c), y(r) — левый и верхний край клетки
function outline(cells, x, y) {
  const next = new Map(); // «r,c,направление» → конец ребра; направления: 0 вправо, 1 вниз, 2 влево, 3 вверх
  const has = (r, c) => cells.has(r + "," + c);
  for (const k of cells) {
    const [r, c] = k.split(",").map(Number);
    if (!has(r - 1, c)) next.set(`${r},${c},0`, [r, c + 1]);
    if (!has(r, c + 1)) next.set(`${r},${c + 1},1`, [r + 1, c + 1]);
    if (!has(r + 1, c)) next.set(`${r + 1},${c + 1},2`, [r + 1, c]);
    if (!has(r, c - 1)) next.set(`${r + 1},${c},3`, [r, c]);
  }
  const N = [[0, 1], [-1, 0], [0, -1], [1, 0]]; // внутрь: для каждого направления [dx, dy]
  let d = "";
  while (next.size) {
    let key = next.keys().next().value, pts = [];
    while (next.has(key)) {
      const dir = +key.split(",")[2], [r, c] = next.get(key);
      next.delete(key);
      // сначала правый поворот — так угол остаётся у своей клетки
      const nd = [(dir + 1) % 4, dir, (dir + 3) % 4].find((n) => next.has(`${r},${c},${n}`)) ?? -1;
      pts.push([r, c, dir]);
      key = `${r},${c},${nd}`;
    }
    d += pts.map(([r, c, dir], i) => [r, c, dir, pts[(i + 1) % pts.length][2]])
      .filter((q) => q[2] !== q[3])
      .map(([r, c, a, b], i) => `${i ? "L" : "M"}${x(c) + (N[a][0] + N[b][0]) * INSET} ${y(r) + (N[a][1] + N[b][1]) * INSET}`)
      .join("") + "Z";
  }
  return d;
}

// svg рамок и подписей; подпись — на верхней линии у левого угла
export function framesSvg(items, x, y) {
  return regions(items).map(({ loc, cells }) => {
    const [r, c] = [...cells].map((k) => k.split(",").map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
    return `<path class="frame" d="${outline(cells, x, y)}"/><text class="frame-name" x="${x(c) + 12}" y="${y(r) + INSET + 4}">${esc(loc)}</text>`;
  }).join("");
}
