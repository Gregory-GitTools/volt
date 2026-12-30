// Что и в каком порядке читать на листе. В PDF куски текста лежат как попало: часто сначала колонтитулы, а
// заголовок — в конце. Здесь убираются колонтитулы, номера листов и значки списков, заголовок ставится первым,
// а между абзацами появляется перенос строки — на нём голос делает паузу.
// Кусок: { x, y, w, size, str, src, aside }: y — от верха листа, в точках; src — исходный кусок PDF
// поля, где ищут колонтитулы: строка там убирается, только если повторяется на соседних листах на том же месте
const TOP = 0.12, BOTTOM = 0.86, SIDE = 0.07;
const pageNo = s => /^[\p{L}]{0,2}[-–.\s]*\d{1,4}[-–.\s]*$/u.test(s.trim()) || /^[ivxlc]{1,6}$/i.test(s.trim());
// строка без цифр: «Глава 3 · 41» и «Глава 3 · 42» — один и тот же колонтитул
const keyOf = s => s.replace(/\d+/g, '').replace(/[^\p{L}]+/gu, ' ').trim().toLowerCase();

const median = a => a.sort((x, y) => x - y)[a.length >> 1];

// строки у верхнего и нижнего края листа
function edgeLines(page) {
  const out = [];
  for (const it of page.items) {
    if (!it.str.trim() || (it.y > page.h * TOP && it.y < page.h * BOTTOM)) continue;
    let l = out.find(q => Math.abs(q.y - it.y) < 3);
    if (!l) out.push(l = { y: it.y, top: it.y <= page.h * TOP, size: 0, items: [] });
    l.items.push(it);
    l.size = Math.max(l.size, it.size);
  }
  for (const l of out) {
    l.text = l.items.sort((a, b) => a.x - b.x).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
    l.key = keyOf(l.text);
  }
  return out;
}

// page — { w, h, items }, before и after — соседние листы (ближний первым); ответ — [{ it, br }], br — с новой строки
export function readingOrder(page, before = [], after = []) {
  // aside — текст рисунка или служебный; убирается, если на листе есть и обычный текст
  const len = a => a.reduce((n, i) => n + i.str.trim().length, 0), main = page.items.filter(i => !i.aside);
  if (len(main) > len(page.items) / 3) page = { ...page, items: main };
  const chars = {};
  for (const it of page.items) { const s = Math.round(it.size * 2) / 2; chars[s] = (chars[s] || 0) + it.str.trim().length; }
  const body = +(Object.entries(chars).sort((a, b) => b[1] - a[1])[0]?.[0] || 10);

  const drop = new Set(), head = [];
  const lines = edgeLines(page), prev = before.map(edgeLines), next = after.map(edgeLines);
  const on = l => q => q.some(o => o.key === l.key && Math.abs(o.y - l.y) < 4);
  const top = ls => Math.max(0, ...ls.filter(l => l.top).map(l => l.size)), biggest = top(lines);
  // на соседнем листе над этой же строкой есть заголовок крупнее — значит, это колонтитул, а не заголовок
  const minor = l => [...prev, ...next].some(q => on(l)(q) && top(q) > l.size * 1.1);
  // колонтитул, к строке которого прилип посторонний текст, узнаётся по самому куску
  const same = it => { const k = keyOf(it.str); return k.length > 5 && [...before, ...after].some(p => p.items.some(o => Math.abs(o.y - it.y) < 4 && Math.abs(o.size - it.size) < 1 && keyOf(o.str) === k)); };
  const repeats = l => prev.some(on(l)) || next.some(on(l));
  // строка вплотную к обычному тексту того же размера — часть абзаца, даже если на соседнем листе такая же
  const glued = new Set();
  const inner = [...lines].sort((a, b) => (a.top ? b.y - a.y : a.y - b.y));
  for (const l of inner) {
    const near = page.items.filter(i => i.str.trim() && Math.abs(i.x - l.items[0].x) < l.size && Math.abs(i.size - l.size) < 0.6 && (l.top ? i.y - l.y : l.y - i.y) > 3 && Math.abs(i.y - l.y) < l.size * 1.6);
    if (near.some(i => { const q = lines.find(o => o.items.includes(i)); return !q || glued.has(q) || !(q.key ? repeats(q) : pageNo(q.text)); })) glued.add(l);
  }
  for (const l of lines) {
    const title = l.top && l.size === biggest && l.size > body * 1.3 && !minor(l);
    const running = l.key ? repeats(l) && !glued.has(l) : l.items.length === 1 && pageNo(l.items[0].str);
    // название раздела вверху каждого листа читается один раз — там, где раздел начинается
    if (running && !(title && !prev.some(q => q.some(o => o.text === l.text && Math.abs(o.y - l.y) < 4)))) l.items.forEach(i => drop.add(i));
    else if (title) head.push(...l.items);
    else if (!glued.has(l)) l.items.filter(same).forEach(i => drop.add(i));
  }
  // номер листа на боковом поле
  for (const it of page.items) if ((it.x < page.w * SIDE || it.x > page.w * (1 - SIDE)) && pageNo(it.str)) drop.add(it);

  const kept = page.items.filter(it => it.str && !drop.has(it) && !head.includes(it) && !/^\S+\.(eps|ai|tiff?|indd)$/i.test(it.str.trim()));
  const list = [...head, ...kept];
  const steps = [];
  const words = list.filter(i => i.str.trim());
  words.forEach((b, i) => { const a = words[i - 1], d = a && (b.y - a.y) / a.size; if (d > 0.9 && d < 2.5) steps.push(d); });
  const gap = (steps.length ? median(steps) : 1.2) * 1.18;

  const out = [];
  let a = null, bullet = false;
  words.forEach((b, i) => {
    const same = a && Math.abs(b.y - a.y) < Math.max(a.size, b.size) * 0.5, n = words[i + 1];
    // значок списка в начале строки (в символьных шрифтах это буквы b, v, n, l)
    if (!same && /^[bvnlqu•●■□▪◦–-]$/.test(b.str.trim()) && n && Math.abs(n.y - b.y) < 2 && n.x > b.x + b.w + 1 && n.src.fontName !== b.src.fontName) { bullet = true; a = b; return; }
    let br = !a || bullet;
    if (a && !same && !bullet) {
      const d = b.y - a.y, flows = /^[\p{Ll}(]/u.test(b.str.trim()) && !/[.!?:;…]\s*$/.test(a.str);
      br = Math.abs(a.size - b.size) > a.size * 0.15 || (d < 0 ? !flows : d / a.size > gap);
    }
    out.push({ it: b, br: br || (head.length > 0 && a === head.at(-1)) });
    bullet = false;
    a = b;
  });
  return out;
}
