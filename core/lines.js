// Линии листа: провод от вывода до вывода. Хранится в pr.sheets[вид].wires: { id, a: [аппарат, TERMnn], z: [аппарат, TERMnn], WIRENO, SEC, … }.
// Трасса не хранится — прокладывается по сетке заново: обходит символы, чужие провода только пересекает, свои — сливает в узел.
import { cond, condOut, termList, termOf } from "./terms.js";

const uid = () => Math.random().toString(36).slice(2, 10);
const pin = ([id, k]) => id + "|" + k;
export const wiresOf = (p) => Object.values(p.sheets || {}).flatMap((s) => s.wires || []);

// новый провод; такой уже есть или оба конца — один вывод — null
export function connect(s, a, z) {
  const x = pin(a), y = pin(z);
  if (x === y || (s.wires || []).some((w) => [pin(w.a), pin(w.z)].sort().join() === [x, y].sort().join())) return null;
  const w = { id: uid(), a, z };
  (s.wires ||= []).push(w);
  return w;
}
export const drop = (s, id) => (s.wires = (s.wires || []).filter((w) => w.a[0] !== id && w.z[0] !== id));

// ---------- потенциалы: выводы, соединённые проводами; клемма пропускает провод насквозь ----------
const sets = () => {
  const up = new Map();
  const find = (k) => {
    while (up.has(k) && up.get(k) !== k) k = up.get(k);
    return k;
  };
  return { find, join: (a, b) => up.set(find(a), find(b)) };
};
export function nets(p) {
  const u = sets();
  for (const w of wiresOf(p)) u.join(pin(w.a), pin(w.z));
  for (const b of Object.values(p.blocks)) {
    if (b.fam !== "T0") continue;
    const T = termList(b);
    for (const x of T) if (x.side === "bot") u.join(pin([b.id, T.find((q) => q.side === "top" && q.i === x.i).key]), pin([b.id, x.key]));
  }
  return (w) => u.find(pin(w.a));
}
// номер — один на потенциал
export function setNumber(p, wire, v) {
  const net = nets(p), n = net(wire);
  for (const w of wiresOf(p)) if (net(w) === n) v ? (w.WIRENO = v) : delete w.WIRENO;
}
// пронумеровать: свои номера остаются и распространяются на весь потенциал, остальным — следующие свободные
export function number(p) {
  const all = wiresOf(p), net = nets(p), has = new Map();
  for (const w of all) if (w.WIRENO && !has.has(net(w))) has.set(net(w), String(w.WIRENO));
  const used = new Set(has.values());
  let i = 1, n = 0;
  for (const w of all) {
    if (!has.has(net(w))) {
      while (used.has(String(i))) i++;
      used.add(String(i));
      has.set(net(w), String(i));
    }
    if (!w.WIRENO) (w.WIRENO = has.get(net(w))), n++;
  }
  return n;
}
// номера, с которыми что-то не так: один номер у разных потенциалов, разные номера у одного
export function clashes(p) {
  const net = nets(p), byNo = new Map(), byNet = new Map();
  const put = (m, k, v, w) => {
    if (!m.has(k)) m.set(k, new Map());
    if (!m.get(k).has(v)) m.get(k).set(v, w);
  };
  for (const w of wiresOf(p)) if (w.WIRENO) put(byNo, String(w.WIRENO), net(w), w), put(byNet, net(w), String(w.WIRENO), w);
  const out = [];
  for (const [no, m] of byNo) if (m.size > 1) out.push({ code: "lnSameNo", text: no, wire: [...m.values()][1] });
  for (const m of byNet.values()) if (m.size > 1) out.push({ code: "lnManyNo", text: [...m.keys()].join(", "), wire: [...m.values()][1] });
  return out;
}

// ---------- сколько проводов приходит на вывод: проведённые руками и связи калькулятора (по проводу на фазу) ----------
export function ends(p) {
  const out = new Map(), add = (k) => out.set(k, (out.get(k) || 0) + 1);
  for (const w of wiresOf(p)) if (p.blocks[w.a[0]] && p.blocks[w.z[0]]) add(pin(w.a)), add(pin(w.z));
  const links = new Set(["principal", "control"].flatMap((k) => p.sheets?.[k]?.links || []));
  for (const l of links) {
    const [a, b] = l.split(">").map((id) => p.blocks[id]);
    if (!a || !b || a.tie || b.tie) continue;
    const names = a.head ? cond(b) : b.head ? condOut(a) : cond(b).slice(0, condOut(a).length);
    const ta = a.head ? [] : termList(a), tb = b.head ? [] : termList(b);
    names.forEach((_, i) => {
      const x = ta.find((q) => q.side === "bot" && q.i === i), y = tb.find((q) => q.side === "top" && q.i === i);
      if (x) add(pin([a.id, x.key]));
      if (y) add(pin([b.id, y.key]));
    });
  }
  return out;
}
export const endName = (p, [id, k]) => {
  const b = p.blocks[id], x = b && termList(b).find((q) => q.key === k), tag = b && (p.blocks[b.of] || b).attrs.TAG1;
  return x ? `${tag}:${termOf(b, x)}` : "?";
};

// ---------- трассировка ----------
// всё в шагах сетки. walls — занятые символами клетки «x,y», slow — где лучше не идти (надписи); w, h — размер поля
// job: { net, from: { x, y, d }, to: { x, y, d } }; d — куда выходит вывод: 1 вниз, -1 вверх. Ответ — точки трассы
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export function route(jobs, { walls, slow, w, h, taken = [] }) {
  const used = new Map(); // клетка → [сеть по горизонтали, сеть по вертикали, сеть поворота или конца]
  const at = (x, y) => used.get(x + "," + y);
  const mark = (net, pts) => {
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
      if (sx && sy) continue;
      for (let x = x0, y = y0; ; x += sx, y += sy) {
        const c = at(x, y) || [];
        c[sx ? 0 : 1] = net;
        if ((x === x0 && y === y0) || (x === x1 && y === y1)) c[2] = net;
        used.set(x + "," + y, c);
        if (x === x1 && y === y1) break;
      }
    }
  };
  for (const t of taken) mark(t.net, t.pts);
  // места выхода выводов — чужим проводам их лучше не занимать
  const doors = new Map();
  for (const j of jobs) for (const e of [j.from, j.to]) doors.set(e.x + "," + e.y, j.net);
  return jobs.map((j) => {
    const pts = search(j) || [[j.from.x, j.from.y], [j.to.x, j.from.y], [j.to.x, j.to.y]].filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    mark(j.net, pts);
    return pts;
  });

  function search({ net, from, to }) {
    const W = w + 1, key = (x, y, d) => (y * W + x) * 4 + d;
    const cost = new Map(), prev = new Map(), heap = [];
    const push = (f, k) => {
      let i = heap.push([f, k]) - 1;
      while (i) {
        const q = (i - 1) >> 1;
        if (heap[q][0] <= heap[i][0]) break;
        [heap[q], heap[i]] = [heap[i], heap[q]];
        i = q;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= heap[i][0]) break;
          [heap[c], heap[i]] = [heap[i], heap[c]];
          i = c;
        }
      }
      return top;
    };
    const far = (x, y) => (Math.abs(x - to.x) + Math.abs(y - to.y)) * 0.3;
    const d0 = from.d > 0 ? 1 : 3, end = to.d > 0 ? 3 : 1; // к выводу провод приходит навстречу ему
    const start = key(from.x, from.y, d0);
    cost.set(start, 0);
    push(far(from.x, from.y), start);
    const other = (n) => n != null && n !== net;
    while (heap.length) {
      const [f, k] = pop(), d = k % 4, c = (k - d) / 4, x = c % W, y = (c - x) / W, g = cost.get(k);
      if (f > g + far(x, y) + 1e-6) continue;
      if (x === to.x && y === to.y && d === end) {
        const pts = [];
        for (let q = k; q != null; q = prev.get(q)) {
          const n = (q - (q % 4)) / 4;
          const q0 = [n % W, Math.floor(n / W)];
          if (!pts.length || pts[0][0] !== q0[0] || pts[0][1] !== q0[1]) pts.unshift(q0); // поворот на месте — та же клетка
        }
        return pts.filter((p, i) => !i || i === pts.length - 1 || !((pts[i - 1][0] === p[0] && pts[i + 1][0] === p[0]) || (pts[i - 1][1] === p[1] && pts[i + 1][1] === p[1])));
      }
      const here = at(x, y);
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4) continue;
        const goal = x === to.x && y === to.y;
        let s = g;
        let nx = x, ny = y;
        if (nd !== d) {
          // поворот — на месте; на чужом проводе выглядел бы соединением
          s += 4 + (here?.some(other) ? 60 : 0);
        } else {
          if (goal) continue;
          nx += DIRS[d][0];
          ny += DIRS[d][1];
          if (nx < 0 || ny < 0 || nx > w || ny > h) continue;
          const id = nx + "," + ny;
          if (walls.has(id)) continue;
          const u = used.get(id), i = d % 2;
          if (u && other(u[i])) s += 200; // поверх чужого провода
          else if (u && (other(u[2]) || other(u[1 - i]))) s += other(u[2]) ? 60 : 2;
          s += u && u[i] === net && here?.[i] === net ? 0.3 : 1;
          if (slow.has(id)) s += 2;
          if (other(doors.get(id))) s += 6;
        }
        const nk = key(nx, ny, nd);
        if (s < (cost.get(nk) ?? Infinity)) {
          cost.set(nk, s);
          prev.set(nk, k);
          push(s + far(nx, ny), nk);
        }
      }
    }
    return null;
  }
}
// узлы: где провода одного потенциала сходятся с трёх сторон
export function joints(jobs, paths) {
  const m = new Map(), out = [];
  paths.forEach((pts, j) => {
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
      if (sx && sy) continue;
      for (let x = x0, y = y0; ; x += sx, y += sy) {
        const k = jobs[j].net + "|" + x + "|" + y, s = m.get(k) || m.set(k, new Set()).get(k);
        if (x !== x1 || y !== y1) s.add(sx + "," + sy);
        if (x !== x0 || y !== y0) s.add(-sx + "," + -sy);
        if (x === x1 && y === y1) break;
      }
    }
    // сам вывод — тоже сторона
    for (const [e, p] of [[jobs[j].from, pts[0]], [jobs[j].to, pts.at(-1)]]) (m.get(jobs[j].net + "|" + p[0] + "|" + p[1]) || new Set()).add("0," + -e.d);
  });
  for (const [k, s] of m) if (s.size > 2) out.push(k.split("|").slice(-2).map(Number));
  return out;
}
