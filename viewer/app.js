import * as pdfjsLib from './lib/pdf.min.mjs';
import * as voice from './voice/speech.js';
import { readingOrder } from './voice/reading.js';
import * as store from './voice/storage.js';
import { VOICES, EN_VOICES, ET_VOICES, COUNTRY, VOICE_MB, ENGINE_MB } from './voice/piper.js';
import { ICON, setIcon } from './icons.js';
import { translatorReady, canTranslate, translate, langName } from './voice/translate.js';
import { guessLang } from './voice/guess-lang.js';
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.mjs', import.meta.url).href;
const { PDFDocument, PDFName, PDFHexString, PDFString, PDFDict } = PDFLib;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
document.querySelectorAll('[data-i]').forEach(e => setIcon(e, e.dataset.i));
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

// Права для всех, кроме владельца
const PERMS = [
  ['list', 'Смотреть перечень листов'],
  ['marks', 'Смотреть закладки'],
  ['notes', 'Смотреть комментарии'],
  ['annot', 'Добавлять и удалять закладки и комментарии'],
  ['pages', 'Удалять и вставлять листы'],
];
const DEFAULT_ALLOW = { list: true, marks: true, notes: true, annot: false, pages: false };

const S = {
  name: '', srcs: [], pages: [], marks: [], notes: [],
  rights: null, owner: true, dirty: false, edit: false, tab: null,
  cur: 0, sel: null, undo: [], placing: false, nextId: 1, text: new Map(), url: null,
};
const can = k => S.owner || !!S.rights?.allow?.[k];
const pageIdx = id => S.pages.findIndex(p => p.id === id);
const pageById = id => S.pages.find(p => p.id === id);

/* ---------- загрузка ---------- */

async function readSource(s) {
  const pdf = S.srcs[s].pdf, pages = [], notes = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pg = await pdf.getPage(n);
    const vp = pg.getViewport({ scale: 1 });
    const p = { id: S.nextId++, s, n, w: vp.width, h: vp.height, vp };
    pages.push(p);
    const ann = await pg.getAnnotations().catch(() => []);
    for (const a of ann) {
      if (a.subtype !== 'Text') continue;
      const [x, y] = vp.convertToViewportPoint(a.rect[0], a.rect[3]);
      notes.push({
        id: S.nextId++, page: p.id, fx: x / vp.width, fy: y / vp.height,
        text: a.contentsObj?.str ?? a.contents ?? '', author: a.titleObj?.str ?? a.title ?? '',
        date: a.modificationDate || '',
      });
    }
  }
  return { pages, notes };
}

async function readOutline(pdf, pages) {
  const out = [];
  const ol = await pdf.getOutline().catch(() => null);
  if (!ol) return out;
  const walk = async (items, level) => {
    for (const it of items) {
      let page = null;
      try {
        let d = it.dest;
        if (typeof d === 'string') d = await pdf.getDestination(d);
        if (Array.isArray(d) && d[0] != null) {
          const ix = typeof d[0] === 'number' ? d[0] : await pdf.getPageIndex(d[0]);
          page = pages[ix]?.id ?? null;
        }
      } catch {}
      out.push({ id: S.nextId++, title: it.title, page, level });
      if (it.items?.length) await walk(it.items, level + 1);
    }
  };
  await walk(ol, 0);
  return out;
}

async function openBytes(bytes, name, keep, fromLink) {
  busy('Открываю…');
  try {
    const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    for (const s of S.srcs) s.pdf.destroy();
    clearCache();
    S.srcs = [{ pdf, bytes, labels: await pdf.getPageLabels().catch(() => null) }];
    S.name = name;
    const { pages, notes } = await readSource(0);
    S.pages = pages;
    S.notes = notes;
    S.marks = await readOutline(pdf, pages);
    const md = await pdf.getMetadata().catch(() => null);
    const r = md?.info?.Custom?.FlipbookRights;
    S.rights = null;
    if (r) try { S.rights = JSON.parse(r); } catch {}
    S.owner = !S.rights || !!keep?.owner;
    S.dirty = false; S.undo = []; S.sel = null; S.text = new Map();
    if (!keep) S.edit = false;
    stopReading();
    document.body.classList.add('hasDoc');
    updateTitle();
    applyRights();
    // открыли файл снова — на месте, где остановилось чтение (ссылка с #page/N важнее)
    const mark = store.get(readKey());
    build(keep ? Math.min(keep.page, S.pages.length - 1) : fromLink || !mark ? pageFromHash() : mark.page);
  } catch (e) {
    alert('Не удалось открыть PDF: ' + e.message);
  } finally {
    busy();
  }
}

async function openFile(file) {
  if (!file) return;
  if (S.dirty && !confirm('Изменения не сохранены. Открыть другой файл?')) return;
  S.url = null;
  await openBytes(new Uint8Array(await file.arrayBuffer()), file.name);
}

function pageFromHash() {
  const m = location.hash.match(/page\/(\d+)/);
  return m ? Math.max(0, Math.min(S.pages.length - 1, +m[1] - 1)) : 0;
}

/* ---------- книга ---------- */

let pf = null, views = [], spread = false;

function build(start = 0) {
  const wrap = $('bookWrap');
  if (pf) { try { pf.destroy(); } catch {} pf = null; }
  wrap.innerHTML = '';
  views = [];
  renderPanels();
  if (!S.pages.length) { updateFoot(); return; }
  const narrow = innerWidth <= 700;
  const W = wrap.clientWidth - (narrow ? 16 : 120), H = wrap.clientHeight - 24;
  const ref = S.pages[0], ar = ref.w / ref.h;
  const hSpread = Math.min(H, W / (2 * ar)), hSingle = Math.min(H, W / ar);
  spread = S.pages.length > 1 && hSpread >= hSingle * 0.72;
  const ph = Math.floor(spread ? hSpread : hSingle), pw = Math.floor(ph * ar);
  const box = document.createElement('div');
  box.className = 'book';
  box.style.width = (spread ? 2 * pw : pw) + 'px';
  box.style.height = ph + 'px';
  // В режиме одного листа обрезаем анимацию по листу, иначе страница прилетает из пустоты
  box.classList.toggle('single', !spread);
  wrap.appendChild(box);
  views = S.pages.map(p => makeView(p, pw, ph));
  start = Math.max(0, Math.min(start, S.pages.length - 1));
  pf = new St.PageFlip(box, {
    width: pw, height: ph, size: 'fixed', autoSize: false, usePortrait: true,
    showCover: true, startPage: start, flippingTime: 650, maxShadowOpacity: 0.4,
    mobileScrollSupport: false, useMouseEvents: false, showPageCorners: false,
  });
  pf.loadFromHTML(views.map(v => v.el));
  pf.on('flip', e => onPage(e.data));
  onPage(pf.getCurrentPageIndex());
  paintCursor();
}

function makeView(p, pw, ph) {
  const el = document.createElement('div');
  el.className = 'page';
  const k = Math.min(pw / p.w, ph / p.h), w = p.w * k, h = p.h * k;
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  Object.assign(sheet.style, { left: (pw - w) / 2 + 'px', top: (ph - h) / 2 + 'px', width: w + 'px', height: h + 'px' });
  const img = new Image();
  img.draggable = false;
  img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  sheet.appendChild(img);
  el.appendChild(sheet);
  const v = { p, el, sheet, img, w };
  sheet._view = v;
  drawPins(v);
  return v;
}

function drawPins(v) {
  v.sheet.querySelectorAll('.pin').forEach(e => e.remove());
  for (const n of S.notes) {
    if (n.page !== v.p.id) continue;
    const b = document.createElement('button');
    b.className = 'pin';
    b.innerHTML = ICON.note;
    b.style.left = n.fx * 100 + '%';
    b.style.top = n.fy * 100 + '%';
    b.onclick = e => { e.stopPropagation(); showBubble(n, b); };
    v.sheet.appendChild(b);
  }
}
const refreshPins = () => views.forEach(drawPins);

function visibleIdx(i = S.cur) {
  const n = S.pages.length;
  if (!spread || i === 0) return [i];
  const l = i % 2 ? i : i - 1;
  return [l, l + 1].filter(x => x < n);
}

function onPage(i) {
  S.cur = i;
  updateFoot();
  history.replaceState(null, '', '#page/' + (i + 1));
  document.querySelectorAll('.thumb.cur').forEach(t => t.classList.remove('cur'));
  for (const ix of visibleIdx()) {
    const t = document.querySelector(`.thumb[data-id="${S.pages[ix]?.id}"]`);
    if (t) t.classList.add('cur');
  }
  document.querySelector('.thumb.cur')?.scrollIntoView({ block: 'nearest' });
  scheduleRender();
  // перелистнули сами во время чтения — читаем с нового листа
  if (readIx >= 0 && !visibleIdx().includes(readIx)) startReading(S.cur);
  // читаем в увеличенном виде — показываем в нём новый разворот в том же масштабе
  if (readIx >= 0 && !$('zoom').hidden) openZoom(true);
}

function updateFoot() {
  const n = S.pages.length, sl = $('slider');
  sl.max = Math.max(1, n);
  sl.value = S.cur + 1;
  const vis = visibleIdx().map(x => x + 1);
  $('pageNo').textContent = n ? `${vis.join('–')} / ${n}` : '';
  tip();
}

// номер листа в самой книге («H7») — если PDF его хранит и он не совпадает с номером в файле
const label = ix => { const p = S.pages[ix], l = p && S.srcs[p.s]?.labels?.[p.n - 1]; return l && l !== String(ix + 1) ? l : ''; };

// номер листа — на бегунке ползунка, едет вместе с ним; у книги со своими номерами — оба, бегунок шире на всю книгу
function tip() {
  const sl = $('slider'), t = $('slTip'), max = +sl.max - 1, l = label(sl.value - 1);
  const own = S.srcs.some(s => s.labels);
  $('slWrap').classList.toggle('lbl', own);
  $('goPage').inputMode = own ? 'text' : 'numeric'; // на телефоне — клавиатура с буквами для «H7»
  t.textContent = l ? `${sl.value} · ${l}` : sl.value;
  t.style.left = `calc(${max ? (sl.value - 1) / max : 0} * (100% - var(--thumb)))`;
}

function goTo(i, animate = true) {
  if (!pf) return;
  i = Math.max(0, Math.min(S.pages.length - 1, i));
  if (visibleIdx().includes(i)) return;
  if (animate && Math.abs(i - S.cur) <= 2) pf.flip(i);
  else { pf.turnToPage(i); onPage(pf.getCurrentPageIndex()); }
}

/* ---------- отрисовка листов ---------- */

const cache = new Map();   // id страницы -> { url, w }
const thumbs = new Map();  // id страницы -> canvas
let mainQ = [], thumbQ = [], pumping = false;

function clearCache() {
  for (const c of cache.values()) URL.revokeObjectURL(c.url);
  cache.clear();
  thumbs.clear();
}

async function drawPage(p, pxW) {
  const k = pxW / p.w;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(p.w * k));
  c.height = Math.max(1, Math.round(p.h * k));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  if (p.s >= 0) {
    const pg = await S.srcs[p.s].pdf.getPage(p.n);
    await pg.render({ canvas: c, canvasContext: ctx, viewport: pg.getViewport({ scale: k }) }).promise;
  }
  return c;
}

function scheduleRender() {
  const n = views.length, near = new Set(), order = [];
  const c = S.cur;
  for (let d = 0; d <= 6; d++) for (const i of [c + d, c - d]) {
    if (i >= 0 && i < n && !near.has(i)) { near.add(i); order.push(views[i]); }
  }
  // далёкие листы освобождаем, чтобы не держать сотни картинок в памяти
  views.forEach((v, i) => {
    if (Math.abs(i - c) > 12 && cache.has(v.p.id)) {
      URL.revokeObjectURL(cache.get(v.p.id).url);
      cache.delete(v.p.id);
      v.img.removeAttribute('src');
    }
  });
  mainQ = order;
  pump();
}

async function pump() {
  if (pumping) return;
  pumping = true;
  while (mainQ.length || thumbQ.length) {
    try {
      if (mainQ.length) await renderView(mainQ.shift());
      else await renderThumb(thumbQ.shift());
    } catch (e) { console.warn(e); }
  }
  pumping = false;
}

async function renderView(v) {
  if (!v.el.isConnected) return;
  const need = Math.round(v.w * dpr());
  const c = cache.get(v.p.id);
  if (c && c.w >= need * 0.9) { if (v.img.src !== c.url) v.img.src = c.url; return; }
  const cv = await drawPage(v.p, need);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
  if (c) URL.revokeObjectURL(c.url);
  const url = URL.createObjectURL(blob);
  cache.set(v.p.id, { url, w: need });
  for (const x of views) if (x.p.id === v.p.id) x.img.src = url;
}

async function renderThumb(t) {
  if (!t.isConnected || thumbs.has(+t.dataset.id)) return;
  const p = pageById(+t.dataset.id);
  if (!p) return;
  const c = await drawPage(p, 260);
  thumbs.set(p.id, c);
  t.querySelector('.tImg').appendChild(c);
}

/* ---------- панель ---------- */

const thumbObs = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) {
    thumbObs.unobserve(e.target);
    thumbQ.push(e.target);
  }
  pump();
}, { root: $('panel'), rootMargin: '300px' });

function setTab(tab) {
  S.tab = S.tab === tab ? null : tab;
  const panel = $('panel');
  panel.hidden = !S.tab;
  if (S.tab) panel.dataset.tab = S.tab;
  document.querySelectorAll('#bar .tab').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  if (innerWidth > 700) build(S.cur); else renderPanels();
  if (S.tab === 'search') $('q').focus();
}

function renderPanels() {
  if (S.tab === 'list') renderList();
  if (S.tab === 'marks') renderMarks();
  if (S.tab === 'notes') renderNotes();
}

function renderList() {
  const box = $('pList');
  box.innerHTML = '';
  const del = S.edit && can('pages');
  const vis = visibleIdx().map(i => S.pages[i]?.id);
  S.pages.forEach((p, i) => {
    const t = document.createElement('div');
    t.className = 'thumb';
    t.dataset.id = p.id;
    if (vis.includes(p.id)) t.classList.add('cur');
    if (S.edit && S.sel === p.id) t.classList.add('sel');
    t.innerHTML = `<div class="tImg" style="--ar:${p.w / p.h}"></div><div>${i + 1}</div>`;
    const c = thumbs.get(p.id);
    if (c) t.firstChild.appendChild(c); else thumbObs.observe(t);
    if (del) {
      const b = document.createElement('button');
      b.className = 'tDel';
      b.title = 'Удалить лист';
      b.innerHTML = ICON.trash;
      b.onclick = e => { e.stopPropagation(); deletePage(p.id); };
      t.appendChild(b);
    }
    t.onclick = () => {
      S.sel = p.id;
      document.querySelectorAll('.thumb.sel').forEach(x => x.classList.remove('sel'));
      if (S.edit) t.classList.add('sel');
      goTo(i);
    };
    box.appendChild(t);
  });
  if (!S.pages.length) box.innerHTML = '<div class="empty">Нет листов</div>';
  box.querySelector('.thumb.cur')?.scrollIntoView({ block: 'center' });
}

function renderMarks() {
  const box = $('pMarks');
  box.innerHTML = '';
  const ed = S.edit && can('annot');
  for (const m of S.marks) {
    const ix = pageIdx(m.page);
    const r = document.createElement('div');
    r.className = 'row';
    r.style.paddingLeft = 8 + m.level * 16 + 'px';
    r.innerHTML = `<span class="t">${esc(m.title)}</span><span class="p">${ix >= 0 ? ix + 1 : '—'}</span>`;
    if (ed) {
      r.append(btn('edit', 'Переименовать', () => renameMark(m)), btn('trash', 'Удалить', () => deleteMark(m)));
    }
    r.onclick = () => ix >= 0 && goTo(ix);
    box.appendChild(r);
  }
  if (!S.marks.length) box.innerHTML = '<div class="empty">Закладок нет</div>';
}

function renderNotes() {
  const box = $('pNotes');
  box.innerHTML = '';
  const list = S.notes.map(n => [pageIdx(n.page), n]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0] || a[1].fy - b[1].fy);
  for (const [ix, n] of list) {
    const r = document.createElement('div');
    r.className = 'row note';
    r.innerHTML = `<span class="t">${esc(n.text) || '…'}</span><span class="p">${ix + 1}</span>`;
    r.onclick = () => {
      goTo(ix);
      setTimeout(() => {
        const pin = [...document.querySelectorAll('.pin')].find(b => b.style.left === n.fx * 100 + '%' && b.style.top === n.fy * 100 + '%');
        if (pin) showBubble(n, pin);
      }, 750);
    };
    box.appendChild(r);
  }
  if (!list.length) box.innerHTML = '<div class="empty">Комментариев нет</div>';
}

function btn(icon, title, fn) {
  const b = document.createElement('button');
  b.innerHTML = ICON[icon];
  b.title = title;
  b.onclick = e => { e.stopPropagation(); fn(); };
  return b;
}

/* ---------- поиск ---------- */

let searchToken = 0;
async function pageText(p) {
  if (p.s < 0) return '';
  const key = p.s + ':' + p.n;
  if (!S.text.has(key)) {
    const pg = await S.srcs[p.s].pdf.getPage(p.n);
    const tc = await pg.getTextContent();
    S.text.set(key, joinText(tc.items).text);
  }
  return S.text.get(key);
}

// Текст листа одной строкой; at — для каждого знака [номер куска, знак в нём], чтобы найти его на листе
function joinText(items, breaks) {
  let text = '';
  const at = [];
  items.forEach((it, n) => {
    if (breaks && n) { text += breaks[n] ? '\n' : ' '; at.push([n, 0]); }
    const s = it.str + (it.hasEOL ? ' ' : '');
    for (let i = 0; i < s.length; i++) {
      const space = /\s/.test(s[i]);
      if (space && /\s$/.test(text)) continue;
      text += space ? ' ' : s[i];
      at.push([n, i]);
    }
  });
  return { text, at };
}

async function search(q) {
  const tok = ++searchToken, res = $('qRes');
  res.innerHTML = '';
  q = q.trim().toLowerCase();
  if (q.length < 2) return;
  let found = 0;
  for (let i = 0; i < S.pages.length && found < 300; i++) {
    const txt = await pageText(S.pages[i]);
    if (tok !== searchToken) return;
    const low = txt.toLowerCase();
    let at = low.indexOf(q);
    while (at >= 0 && found < 300) {
      const a = Math.max(0, at - 40), b = Math.min(txt.length, at + q.length + 40);
      const r = document.createElement('div');
      r.className = 'row';
      r.innerHTML = `<span class="t">${a ? '…' : ''}${esc(txt.slice(a, at))}<mark>${esc(txt.slice(at, at + q.length))}</mark>${esc(txt.slice(at + q.length, b))}${b < txt.length ? '…' : ''}</span><span class="p">${i + 1}</span>`;
      const ix = i;
      r.onclick = () => goTo(ix);
      res.appendChild(r);
      found++;
      at = low.indexOf(q, at + q.length);
    }
  }
  if (!found) res.innerHTML = '<div class="empty">Ничего не найдено</div>';
}

/* ---------- правка ---------- */

function snapshot() {
  S.undo.push({ pages: S.pages.slice(), marks: S.marks.map(m => ({ ...m })), notes: S.notes.map(n => ({ ...n })), rights: S.rights });
  if (S.undo.length > 60) S.undo.shift();
  updateEditBar();
}

function changed(rebuild) {
  S.dirty = true;
  updateTitle();
  updateEditBar();
  if (rebuild) build(S.cur);
  else { renderPanels(); refreshPins(); }
}

function undo() {
  const u = S.undo.pop();
  if (!u) return;
  const pagesChanged = u.pages.length !== S.pages.length || u.pages.some((p, i) => p !== S.pages[i]);
  Object.assign(S, u);
  applyRights();
  changed(pagesChanged);
}

function anchorIdx() {
  const i = pageIdx(S.sel);
  if (i >= 0) return i;
  const vis = visibleIdx();
  return vis[vis.length - 1];
}

function deletePage(id) {
  const i = pageIdx(id);
  if (i < 0) return;
  snapshot();
  S.pages.splice(i, 1);
  const to = S.pages[i] || S.pages[i - 1];
  for (const m of S.marks) if (m.page === id) m.page = to ? to.id : null;
  S.notes = S.notes.filter(n => n.page !== id);
  if (S.sel === id) S.sel = to ? to.id : null;
  if (S.cur >= S.pages.length) S.cur = Math.max(0, S.pages.length - 1);
  changed(true);
}

async function insertPdf(file) {
  if (!file) return;
  busy('Вставляю…');
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    const s = S.srcs.push({ pdf, bytes, labels: await pdf.getPageLabels().catch(() => null) }) - 1;
    const { pages, notes } = await readSource(s);
    snapshot();
    const at = S.pages.length ? anchorIdx() + 1 : 0;
    S.pages.splice(at, 0, ...pages);
    S.notes.push(...notes);
    S.sel = pages[pages.length - 1].id;
    S.cur = at;
    changed(true);
  } catch (e) {
    alert('Не удалось вставить PDF: ' + e.message);
  } finally {
    busy();
  }
}

function insertBlank() {
  const a = S.pages.length ? S.pages[anchorIdx()] : null;
  const p = { id: S.nextId++, s: -1, n: 0, w: a ? a.w : 595.28, h: a ? a.h : 841.89, vp: null };
  snapshot();
  const at = a ? anchorIdx() + 1 : 0;
  S.pages.splice(at, 0, p);
  S.sel = p.id;
  S.cur = at;
  changed(true);
}

async function addMark() {
  const ix = visibleIdx()[0], p = S.pages[ix];
  if (!p) return;
  const f = await ask('Закладка', `<label>Название<input type="text" name="t" value="Лист ${ix + 1}" required></label>`);
  if (!f) return;
  snapshot();
  let at = S.marks.length;
  for (let k = S.marks.length - 1; k >= 0; k--) {
    if (pageIdx(S.marks[k].page) <= ix) { at = k + 1; break; }
    at = k;
  }
  S.marks.splice(at, 0, { id: S.nextId++, title: f.get('t').trim(), page: p.id, level: 0 });
  changed(false);
  if (S.tab !== 'marks') setTab('marks');
}

async function renameMark(m) {
  const f = await ask('Закладка', `<label>Название<input type="text" name="t" value="${esc(m.title)}" required></label>`);
  if (!f) return;
  snapshot();
  S.marks.find(x => x.id === m.id).title = f.get('t').trim();
  changed(false);
}

function deleteMark(m) {
  snapshot();
  S.marks = S.marks.filter(x => x.id !== m.id);
  changed(false);
}

function notePrompt(n) {
  const author = n?.author ?? localStorage.getItem('pdfFlipbook.author') ?? '';
  return ask('Комментарий',
    `<label>Текст<textarea name="t" required>${esc(n?.text ?? '')}</textarea></label>
     <label>Автор<input type="text" name="a" value="${esc(author)}"></label>`);
}

async function placeNote(sheet, fx, fy) {
  const f = await notePrompt(null);
  if (!f) return;
  localStorage.setItem('pdfFlipbook.author', f.get('a').trim());
  snapshot();
  S.notes.push({ id: S.nextId++, page: sheet._view.p.id, fx, fy, text: f.get('t'), author: f.get('a').trim(), date: new Date().toISOString() });
  changed(false);
}

async function editNote(n) {
  const f = await notePrompt(n);
  if (!f) return;
  snapshot();
  Object.assign(S.notes.find(x => x.id === n.id), { text: f.get('t'), author: f.get('a').trim(), date: new Date().toISOString() });
  changed(false);
}

function deleteNote(n) {
  snapshot();
  S.notes = S.notes.filter(x => x.id !== n.id);
  changed(false);
}

function setPlacing(on) {
  S.placing = on;
  document.body.classList.toggle('placing', on);
  $('eNote').classList.toggle('on', on);
}

// Пока ставим комментарий, клик по листу не должен листать книгу
function placingDown(e) {
  if (!S.placing || e.target.closest('#editBar')) return;
  const pt = e.touches ? e.touches[0] : e;
  const sheet = document.elementsFromPoint(pt.clientX, pt.clientY).find(el => el.classList.contains('sheet'));
  e.preventDefault();
  e.stopPropagation();
  setPlacing(false);
  if (!sheet) return;
  const r = sheet.getBoundingClientRect();
  placeNote(sheet, (pt.clientX - r.left) / r.width, (pt.clientY - r.top) / r.height);
}
window.addEventListener('mousedown', placingDown, true);
window.addEventListener('touchstart', placingDown, { capture: true, passive: false });

function showBubble(n, anchor) {
  const b = $('bubble'), ix = pageIdx(n.page);
  const ed = S.edit && can('annot');
  b.innerHTML = `<div class="who">${esc(n.author || 'Без имени')}${n.date ? ' · ' + esc(fmtDate(n.date)) : ''} · лист ${ix + 1}</div>
    <div class="txt">${esc(n.text)}</div>
    ${ed ? '<div class="acts"><button data-a="edit">Изменить</button><button data-a="del">Удалить</button></div>' : ''}`;
  b.hidden = false;
  const r = anchor.getBoundingClientRect();
  b.style.left = Math.max(8, Math.min(r.right + 6, innerWidth - b.offsetWidth - 8)) + 'px';
  b.style.top = Math.max(8, Math.min(r.top, innerHeight - b.offsetHeight - 8)) + 'px';
  b.onclick = e => {
    const a = e.target.dataset.a;
    if (!a) return;
    b.hidden = true;
    if (a === 'edit') editNote(n); else deleteNote(n);
  };
}

function fmtDate(d) {
  const dt = d.startsWith('D:') ? pdfjsLib.PDFDateString.toDateObject(d) : new Date(d);
  return dt && !isNaN(dt) ? dt.toLocaleDateString('ru-RU') : '';
}

/* ---------- права ---------- */

async function sha(text) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function applyRights() {
  const show = (id, on) => { $(id).style.visibility = on ? '' : 'hidden'; };
  show('bList', can('list'));
  show('bMarks', can('marks'));
  show('bNotes', can('notes'));
  show('bEdit', can('annot') || can('pages'));
  document.body.classList.toggle('hideNotes', !can('notes'));
  setIcon($('bRights'), !S.rights ? 'key' : S.owner ? 'unlock' : 'lock');
  if (S.tab && S.tab !== 'search' && !can(S.tab)) setTab(S.tab);
  if (S.edit && !(can('annot') || can('pages'))) toggleEdit(false);
  updateEditBar();
}

async function rightsDialog() {
  if (S.rights && !S.owner) {
    const f = await ask('Права владельца', `<label>Пароль<input type="password" name="pw" required autofocus></label><div class="err"></div>`,
      async fd => (await sha(S.rights.salt + ':' + fd.get('pw'))) === S.rights.hash ? '' : 'Неверный пароль');
    if (!f) return;
    S.owner = true;
    applyRights();
    toast('Вы владелец этого файла');
    return;
  }
  const allow = { ...DEFAULT_ALLOW, ...S.rights?.allow };
  const f = await ask('Права остальных',
    PERMS.map(([k, t]) => `<label class="chk"><input type="checkbox" name="${k}" ${allow[k] ? 'checked' : ''}>${t}</label>`).join('') +
    `<div class="sub">Пароль владельца</div>
     <label>${S.rights ? 'Новый пароль (пусто — оставить прежний)' : 'Пароль'}<input type="password" name="pw" ${S.rights ? '' : 'required'}></label>
     <label>Повторите<input type="password" name="pw2"></label>
     ${S.rights ? '<label class="chk"><input type="checkbox" name="off">Снять защиту</label>' : ''}
     <div class="err"></div>`,
    fd => fd.get('pw') !== fd.get('pw2') ? 'Пароли не совпадают' : '');
  if (!f) return;
  snapshot();
  if (f.get('off')) {
    S.rights = null;
  } else {
    const a = {};
    for (const [k] of PERMS) a[k] = !!f.get(k);
    let { salt, hash } = S.rights || {};
    if (f.get('pw')) {
      salt = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
      hash = await sha(salt + ':' + f.get('pw'));
    }
    S.rights = { v: 1, salt, hash, allow: a };
  }
  S.owner = true;
  applyRights();
  changed(false);
  toast('Права запишутся в файл при сохранении');
}

/* ---------- сохранение ---------- */

function toPdfPoint(p, fx, fy) {
  return p.vp ? p.vp.convertToPdfPoint(fx * p.w, fy * p.h) : [fx * p.w, (1 - fy) * p.h];
}

function stripNotes(doc, pg) {
  const arr = pg.node.Annots();
  if (!arr) return;
  const keep = [];
  for (let i = 0; i < arr.size(); i++) {
    const ref = arr.get(i), d = doc.context.lookup(ref);
    const st = d instanceof PDFDict ? d.get(PDFName.of('Subtype')) : null;
    if (st === PDFName.of('Text') || st === PDFName.of('Popup')) continue;
    keep.push(ref);
  }
  pg.node.set(PDFName.of('Annots'), doc.context.obj(keep));
}

function addNote(doc, pg, p, n) {
  const [x, y] = toPdfPoint(p, n.fx, n.fy);
  const d = doc.context.obj({
    Type: 'Annot', Subtype: 'Text', Name: 'Comment', F: 4, Open: false,
    Rect: [x, y - 20, x + 20, y], C: [0.94, 0.71, 0.16], P: pg.ref,
    Contents: PDFHexString.fromText(n.text || ''), T: PDFHexString.fromText(n.author || ''),
    M: n.date?.startsWith('D:') ? PDFString.of(n.date) : PDFString.fromDate(new Date(n.date || Date.now())),
  });
  const ref = doc.context.register(d);
  let arr = pg.node.Annots();
  if (!arr) { arr = doc.context.obj([]); pg.node.set(PDFName.of('Annots'), arr); }
  arr.push(ref);
}

function writeOutline(doc, pageRefs) {
  const ctx = doc.context;
  doc.catalog.delete(PDFName.of('Outlines'));
  if (!S.marks.length) return;
  const root = { kids: [] }, stack = [root];
  for (const m of S.marks) {
    while (stack.length - 1 > m.level) stack.pop();
    const node = { m, kids: [] };
    stack[stack.length - 1].kids.push(node);
    stack.push(node);
  }
  const rootRef = ctx.nextRef();
  const make = (parentRef, kids) => {
    const refs = kids.map(() => ctx.nextRef());
    kids.forEach((k, i) => {
      const d = { Title: PDFHexString.fromText(k.m.title || ''), Parent: parentRef };
      const pg = pageRefs.get(k.m.page);
      if (pg) d.Dest = [pg.ref, 'Fit'];
      if (i > 0) d.Prev = refs[i - 1];
      if (i < refs.length - 1) d.Next = refs[i + 1];
      if (k.kids.length) {
        const sub = make(refs[i], k.kids);
        d.First = sub[0];
        d.Last = sub[sub.length - 1];
        d.Count = -k.kids.length;
      }
      ctx.assign(refs[i], ctx.obj(d));
    });
    return refs;
  };
  const top = make(rootRef, root.kids);
  ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: top[0], Last: top[top.length - 1], Count: top.length }));
  doc.catalog.set(PDFName.of('Outlines'), rootRef);
}

async function exportPdf() {
  const libs = [];
  const lib = async s => libs[s] ??= await PDFDocument.load(S.srcs[s].bytes, { ignoreEncryption: true, updateMetadata: false });
  // Основной файл правим на месте: так сохраняются его свойства, ссылки и формы
  const doc = await lib(0);
  const keepNums = new Set(S.pages.filter(p => p.s === 0).map(p => p.n));
  // pdf-lib после removePage отдаёт устаревший getPage(), поэтому листы берём заранее
  const orig = doc.getPages();
  for (let i = orig.length - 1; i >= 0; i--) if (!keepNums.has(i + 1)) doc.removePage(i);
  const pageRefs = new Map();
  let pos = 0;
  for (const p of S.pages) {
    let pg;
    if (p.s === 0) pg = orig[p.n - 1];
    else if (p.s < 0) pg = doc.insertPage(pos, [p.w, p.h]);
    else {
      const [c] = await doc.copyPages(await lib(p.s), [p.n - 1]);
      pg = doc.insertPage(pos, c);
    }
    pageRefs.set(p.id, pg);
    stripNotes(doc, pg);
    pos++;
  }
  for (const n of S.notes) {
    const pg = pageRefs.get(n.page);
    if (pg) addNote(doc, pg, pageById(n.page), n);
  }
  writeOutline(doc, pageRefs);
  const info = doc.getInfoDict();
  if (S.rights) info.set(PDFName.of('FlipbookRights'), PDFHexString.fromText(JSON.stringify(S.rights)));
  else info.delete(PDFName.of('FlipbookRights'));
  return await doc.save();
}

async function save() {
  if (!S.srcs.length) return;
  busy('Сохраняю…');
  try {
    const bytes = S.dirty ? await exportPdf() : S.srcs[0].bytes;
    const name = /\.pdf$/i.test(S.name) ? S.name : S.name + '.pdf';
    busy();
    if (window.showSaveFilePicker) {
      let h;
      try {
        h = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
      } catch (e) { if (e.name === 'AbortError') return; throw e; }
      const w = await h.createWritable();
      await w.write(bytes);
      await w.close();
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    if (S.dirty) { S.url = null; await openBytes(bytes, name, { page: S.cur, owner: S.owner }); }
    toast('Сохранено');
  } catch (e) {
    busy();
    alert('Не удалось сохранить: ' + e.message);
  }
}

/* ---------- увеличение ---------- */

const Z = { s: 1, x: 0, y: 0, fit: 1 };
const ptrs = new Map();

async function openZoom(keep) {
  const idxs = visibleIdx(), zin = $('zoomIn');
  zin.innerHTML = '';
  $('zoom').hidden = false;
  const H = innerHeight * 3;
  let totalW = 0;
  const jobs = idxs.map(i => {
    const p = S.pages[i], w = H * p.w / p.h;
    totalW += w;
    const slot = document.createElement('div');
    slot.className = 'zPage';
    slot.dataset.id = p.id;
    slot.style.width = w + 'px';
    slot.style.height = H + 'px';
    zin.appendChild(slot);
    return { p, w, slot };
  });
  Z.fit = Math.min(innerWidth * 0.96 / totalW, innerHeight * 0.96 / H);
  if (!keep) Z.s = Z.fit;
  Z.x = (innerWidth - totalW * Z.s) / 2;
  Z.y = (innerHeight - H * Z.s) / 2;
  applyZoom();
  paintCursor();
  for (const j of jobs) {
    const px = Math.min(4096, H * dpr()) * j.p.w / j.p.h;
    const c = await drawPage(j.p, px);
    j.slot.prepend(c);
  }
}

function applyZoom() {
  $('zoomIn').style.transform = `translate(${Z.x}px,${Z.y}px) scale(${Z.s})`;
}

function zoomAt(cx, cy, f) {
  const ns = Math.max(Z.fit * 0.5, Math.min(1.5, Z.s * f));
  f = ns / Z.s;
  Z.x = cx - (cx - Z.x) * f;
  Z.y = cy - (cy - Z.y) * f;
  Z.s = ns;
  applyZoom();
}

function closeZoom() {
  $('zoom').hidden = true;
  $('zoomIn').innerHTML = '';
  ptrs.clear();
}

const zoomEl = $('zoom');
zoomEl.addEventListener('wheel', e => { e.preventDefault(); handMoved(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
zoomEl.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return;
  zoomEl.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
zoomEl.addEventListener('pointermove', e => {
  const prev = ptrs.get(e.pointerId);
  if (!prev) return;
  handMoved();
  const cur = { x: e.clientX, y: e.clientY };
  if (ptrs.size === 1) {
    Z.x += cur.x - prev.x;
    Z.y += cur.y - prev.y;
    applyZoom();
  } else if (ptrs.size === 2) {
    const other = [...ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
    const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(cur.x - other.x, cur.y - other.y);
    const mx = (cur.x + other.x) / 2, my = (cur.y + other.y) / 2;
    Z.x += (cur.x - prev.x) / 2;
    Z.y += (cur.y - prev.y) / 2;
    if (d0 > 0) zoomAt(mx, my, d1 / d0); else applyZoom();
  }
  ptrs.set(e.pointerId, cur);
});
const ptrUp = e => ptrs.delete(e.pointerId);
zoomEl.addEventListener('pointerup', ptrUp);
zoomEl.addEventListener('pointercancel', ptrUp);
zoomEl.addEventListener('dblclick', e => {
  handMoved();
  if (Z.s < Z.fit * 1.5) zoomAt(e.clientX, e.clientY, 2.5 * Z.fit / Z.s);
  else zoomAt(e.clientX, e.clientY, Z.fit / Z.s);
});

/* ---------- разное ---------- */

let dlgCheck = null;
function ask(title, html, check) {
  const dlg = $('dlg');
  $('dlgTitle').textContent = title;
  $('dlgBody').innerHTML = html;
  dlgCheck = check || null;
  dlg.returnValue = '';
  dlg.showModal();
  const first = $('dlgBody').querySelector('input:not([type=checkbox]), textarea');
  if (first) { first.focus(); first.select?.(); }
  return new Promise(res => {
    dlg.onclose = () => res(dlg.returnValue === 'ok' ? dlg._data : null);
  });
}
$('dlgForm').addEventListener('submit', async e => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  const fd = new FormData($('dlgForm'));
  const err = dlgCheck ? await dlgCheck(fd) : '';
  const box = $('dlgBody').querySelector('.err');
  if (err) { if (box) box.textContent = err; return; }
  $('dlg')._data = fd;
  $('dlg').close('ok');
});

function busy(msg) {
  const b = $('busy');
  clearTimeout(b._t);
  b.hidden = !msg;
  if (msg) b.textContent = msg;
}
function toast(msg) {
  busy(msg);
  $('busy')._t = setTimeout(() => busy(), 2200);
}

function updateTitle() {
  $('docName').textContent = S.name;
  $('docName').classList.toggle('dirty', S.dirty);
  document.title = (S.dirty ? '• ' : '') + (S.name || 'Volt');
}

function updateEditBar() {
  $('eUndo').disabled = !S.undo.length;
  document.querySelectorAll('#editBar [data-need]').forEach(b => { b.disabled = !can(b.dataset.need); });
}

function toggleEdit(on = !S.edit) {
  S.edit = on;
  $('editBar').hidden = !on;
  $('bEdit').classList.toggle('on', on);
  if (!on) { setPlacing(false); S.sel = null; }
  updateEditBar();
  if (pf) build(S.cur);
}

/* ---------- кнопки и клавиши ---------- */

$('bOpen').onclick = $('bOpenBig').onclick = () => $('fOpen').click();
$('fOpen').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
$('fIns').onchange = e => { insertPdf(e.target.files[0]); e.target.value = ''; };
document.querySelectorAll('#bar .tab').forEach(b => { b.onclick = () => setTab(b.dataset.tab); });
$('bZoom').onclick = openZoom;
$('zoomClose').onclick = closeZoom;
$('bFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
$('bEdit').onclick = () => toggleEdit();
$('bRights').onclick = rightsDialog;
$('bSave').onclick = save;
$('eUndo').onclick = undo;
$('eInsPdf').onclick = () => $('fIns').click();
$('eInsBlank').onclick = insertBlank;
$('eMark').onclick = addMark;
$('eNote').onclick = () => setPlacing(!S.placing);

// Листаем сами: нажатие слева от середины книги — назад, справа — вперёд; свайп — в его сторону
let gest = null;
$('stage').addEventListener('pointerdown', e => {
  gest = null;
  if (!pf || !e.isPrimary || e.button > 0 || S.placing || e.target.closest('.pin, button, input')) return;
  gest = { x: e.clientX, y: e.clientY, t: Date.now() };
});
$('stage').addEventListener('pointerup', e => {
  const g = gest; gest = null;
  if (!g || !pf || !e.isPrimary) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y;
  if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) return dx > 0 ? pf.flipPrev() : pf.flipNext();
  if (Math.hypot(dx, dy) > 12 || Date.now() - g.t > 600) return;
  const r = document.querySelector('.book').getBoundingClientRect();
  e.clientX < r.left + r.width / 2 ? pf.flipPrev() : pf.flipNext();
});
$('stage').addEventListener('pointercancel', () => { gest = null; });
$('slider').oninput = e => { tip(); goTo(+e.target.value - 1, false); };
$('goPage').onkeydown = e => {
  if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); }
  if (e.key !== 'Enter') return;
  // цифры — номер в файле, иначе номер в книге: «H7», «н7» и «Н7» — одно и то же
  const v = e.target.value.trim(), norm = s => s.toUpperCase().replace(/\s+/g, '').replace(/[АВСЕНКМОРТХ]/g, c => 'ABCEHKMOPTX'['АВСЕНКМОРТХ'.indexOf(c)]);
  const n = /^\d+$/.test(v) ? +v : S.pages.findIndex((_, i) => label(i) && norm(label(i)) === norm(v)) + 1;
  if (n >= 1 && n <= S.pages.length) { goTo(n - 1, false); e.target.value = ''; e.target.blur(); }
  else e.target.select();
};

let qTimer;
$('q').oninput = e => { clearTimeout(qTimer); qTimer = setTimeout(() => search(e.target.value), 300); };

document.addEventListener('mousedown', e => {
  const b = $('bubble');
  if (!b.hidden && !b.contains(e.target) && !e.target.closest('.pin')) b.hidden = true;
});

document.addEventListener('keydown', e => {
  if ($('dlg').open) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
  if (e.target.closest('input, textarea')) return;
  if (e.key === 'Escape') {
    if (!$('zoom').hidden) closeZoom();
    toggleMenu(false);
    $('bubble').hidden = true;
    setPlacing(false);
    return;
  }
  if (!pf || !$('zoom').hidden) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); pf.flipNext(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); pf.flipPrev(); }
  else if (e.key === 'Home') goTo(0, false);
  else if (e.key === 'End') goTo(S.pages.length - 1, false);
});

window.addEventListener('hashchange', () => { if (S.pages.length) goTo(pageFromHash(), false); });

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (S.pages.length) build(S.cur); }, 200);
});

window.addEventListener('beforeunload', e => { if (S.dirty) e.preventDefault(); });

window.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
window.addEventListener('drop', e => {
  e.preventDefault();
  document.body.classList.remove('drag');
  if (embedded) return; // встроена в библиотеку Volt — другую книгу выбирают там
  const f = [...e.dataTransfer.files].find(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
  if (f) openFile(f);
});

// Ссылка вида ?file=book.pdf#page/12 открывает файл сразу
const fileParam = new URLSearchParams(location.search).get('file');
const embedded = window.parent !== window;
if (fileParam) {
  busy('Загружаю…');
  S.url = fileParam;
  fetch(fileParam)
    .then(r => { if (!r.ok) throw new Error(r.status + ' ' + r.statusText); return r.arrayBuffer(); })
    .then(b => openBytes(new Uint8Array(b), decodeURIComponent(fileParam.split('/').pop().split('?')[0]), null, /page\/\d/.test(location.hash)))
    .catch(e => { busy(); alert('Не удалось загрузить файл: ' + e.message); });
}

/* ---------- курсор чтения ---------- */

// Подсвечены предложение (мягко) и слово, которое звучит. Места — доли листа, поэтому одни и те же
// для книги и увеличенного вида. RC = { id листа, sent, word } или null, когда не читаем
let RC = null, handAt = 0;
const handMoved = () => { handAt = Date.now(); $('zoomIn').classList.remove('follow'); };
const ruler = document.createElement('canvas').getContext('2d');

// Куски текста листа с местом от верхнего левого угла — для порядка чтения
async function textItems(p) {
  if (p.s < 0) return { w: p.w, h: p.h, items: [] };
  const tc = await (await S.srcs[p.s].pdf.getPage(p.n)).getTextContent({ includeMarkedContent: true });
  // текст внутри рисунка (часто это вставленный чужой лист, от которого видна одна формула) и служебный текст
  // размеченного PDF не читаются
  const tags = [], items = [];
  for (const i of tc.items) {
    if (i.type === 'beginMarkedContent' || i.type === 'beginMarkedContentProps') tags.push(i.tag);
    else if (i.type === 'endMarkedContent') tags.pop();
    else if (i.transform) {
      const [x, y] = p.vp.convertToViewportPoint(i.transform[4], i.transform[5]);
      items.push({ x, y, w: i.width, size: Math.hypot(i.transform[2], i.transform[3]) || i.height || 1, str: i.str, src: i, aside: tags.some(t => t === 'Figure' || t === 'Artifact') });
    }
  }
  return { w: p.w, h: p.h, items };
}

// Где на листе знаки: rects(от, до) → прямоугольники по строкам
async function pageLayout(p) {
  if (p.s < 0) return { text: '', rects: () => [] };
  const pg = await S.srcs[p.s].pdf.getPage(p.n);
  const tc = await pg.getTextContent();
  // соседние листы — чтобы узнать колонтитулы: они повторяются на том же месте
  const ix = pageIdx(p.id), near = d => Promise.all(d.map(k => S.pages[ix + k]).filter(Boolean).map(textItems));
  const [me, before, after] = await Promise.all([textItems(p), near([-1, -2]), near([1, 2])]);
  const order = readingOrder(me, before, after), items = order.map(o => o.it.src);
  const { text, at } = joinText(items, order.map(o => o.br));
  const box = (it, a, b) => {
    const [ta, tb, c, d, e, f] = it.transform, ul = Math.hypot(ta, tb) || 1, h = Math.hypot(c, d) || it.height || 1;
    const st = tc.styles[it.fontName];
    // ширина начала куска — по похожему шрифту, в долях всего куска
    ruler.font = '100px ' + (st?.fontFamily || 'sans-serif');
    const full = ruler.measureText(it.str).width || 1;
    let x0 = ruler.measureText(it.str.slice(0, a)).width / full, x1 = ruler.measureText(it.str.slice(0, b)).width / full;
    if (it.dir === 'rtl') [x0, x1] = [1 - x1, 1 - x0];
    if (st?.vertical) { x0 = 0; x1 = 1; }
    const pts = [[x0, -0.24], [x1, -0.24], [x0, 0.9], [x1, 0.9]].map(([x, y]) =>
      p.vp.convertToViewportPoint(e + ta / ul * it.width * x + c * y, f + tb / ul * it.width * x + d * y));
    const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  const rects = (from, to) => {
    const out = [];
    for (let i = from; i < to;) {
      const n = at[i][0], a = at[i][1];
      let b = a;
      while (i < to && at[i][0] === n) b = at[i++][1] + 1;
      const it = items[n];
      b = Math.min(b, it.str.length);
      if (!it.str.slice(a, b).trim()) continue;
      const r = box(it, a, b), q = out.at(-1), h = r.y1 - r.y0;
      // куски одной строки — один прямоугольник; далёкий кусок (другая колонка) — отдельно
      const same = q && Math.min(q.y1, r.y1) - Math.max(q.y0, r.y0) > Math.min(h, q.y1 - q.y0) / 2 && r.x0 - q.x1 < h * 2 && q.x0 - r.x1 < h * 2;
      if (same) Object.assign(q, { x0: Math.min(q.x0, r.x0), y0: Math.min(q.y0, r.y0), x1: Math.max(q.x1, r.x1), y1: Math.max(q.y1, r.y1) });
      else out.push(r);
    }
    return out.map(r => ({ x: r.x0 / p.w, y: r.y0 / p.h, w: (r.x1 - r.x0) / p.w, h: (r.y1 - r.y0) / p.h }));
  };
  return { text, rects };
}

function paintCursor() {
  const hosts = RC ? [...views.filter(v => v.p.id === RC.id).map(v => v.sheet), ...document.querySelectorAll(`.zPage[data-id="${RC.id}"]`)] : [];
  document.querySelectorAll('.readCur').forEach(l => { if (!hosts.includes(l.parentElement)) l.remove(); });
  for (const host of hosts) {
    let layer = host.querySelector('.readCur');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'readCur';
      layer.innerHTML = '<div></div><div></div>';
      host.appendChild(layer);
    }
    fillRects(layer.firstChild, RC.sent, 'rcSent');
    fillRects(layer.lastChild, RC.word, 'rcWord');
  }
  followZoom();
}

function fillRects(box, rects, cls) {
  while (box.children.length > rects.length) box.lastChild.remove();
  rects.forEach((r, i) => {
    let el = box.children[i];
    if (!el) { el = document.createElement('i'); el.className = cls; box.appendChild(el); }
    const top = r.y * 100 + '%';
    // вдоль строки слово скользит, на новую строку — сразу
    el.style.transition = el.style.top === top ? '' : 'none';
    Object.assign(el.style, { left: r.x * 100 + '%', top, width: r.w * 100 + '%', height: r.h * 100 + '%' });
  });
}

// Увеличенный лист едет за словом, если оно ушло за край; подвинули рукой — 4 секунды не мешаем
function followZoom() {
  const w = RC?.word[0], page = RC && document.querySelector(`.zPage[data-id="${RC.id}"]`);
  if (!w || !page || $('zoom').hidden || ptrs.size || Date.now() - handAt < 4000) return;
  const x0 = Z.x + (page.offsetLeft + w.x * page.offsetWidth) * Z.s, x1 = x0 + w.w * page.offsetWidth * Z.s;
  const y0 = Z.y + (page.offsetTop + w.y * page.offsetHeight) * Z.s, y1 = y0 + w.h * page.offsetHeight * Z.s;
  const m = 24;
  let dx = 0, dy = 0;
  if (x0 < m || x1 > innerWidth - m) dx = innerWidth * 0.2 - x0;
  if (y0 < m || y1 > innerHeight - m) dy = innerHeight * 0.3 - y0;
  if (!dx && !dy) return;
  Z.x += dx;
  Z.y += dy;
  $('zoomIn').classList.add('follow');
  applyZoom();
}

/* ---------- чтение вслух ---------- */

// Место, где остановилось чтение, помнится для каждого файла: лист и предложение на нём
const readKey = () => 'read/' + S.name;
let readRun = 0, readIx = -1;

function stopReading() {
  readRun++;
  readIx = -1;
  RC = null;
  paintCursor();
  voice.stopSpeech();
  $('bRead').classList.remove('on');
  setIcon($('bRead'), 'read');
  $('subs').hidden = true;
}

// Перевод вслух: предложения листа переводятся на язык из списка под кнопкой «Перевод» и читаются голосом этого языка;
// лист уже на нём — читается как есть. На листе подсвечено исходное предложение, под книгой — перевод.
// Перевод листа помнится, следующий готовится, пока звучит этот
const trans = new Map();
const TRANS_TO = [['ru', 'Русский', 'ru-RU'], ['en', 'Английский', 'en-US'], ['et', 'Эстонский', 'et-EE']];
const srcLang = parts => { const t = parts.join(' '); return /[а-яё]/i.test(t) ? 'ru' : guessLang(t) || 'en'; };
const transTo = () => (TRANS_TO.some(t => t[0] === store.get('transLang')) ? store.get('transLang') : 'ru');
const speechLang = to => TRANS_TO.find(t => t[0] === to)?.[2] || 'ru-RU';
function translated(p, parts) {
  const from = srcLang(parts), to = transTo();
  if (from === to) return null;
  const key = p.id + '/' + parts.length + '/' + to;
  if (!trans.has(key)) {
    const job = translatorReady().then(() => {
      if (!canTranslate(from, to)) throw new Error(`перевода с языка «${langName(from)}» на «${langName(to)}» нет`);
      return translate(parts, from, to, (f, what) => busy(`Переводчик: скачивается ${what} — ${Math.min(99, Math.round(Math.min(f, 1) * 100))} %`));
    });
    job.catch(() => trans.delete(key));
    trans.set(key, job);
  }
  return trans.get(key);
}
async function sentencesOf(ix) {
  const lay = await pageLayout(S.pages[ix]);
  return { lay, parts: voice.sentences(lay.text) };
}
const showTrans = on => {
  $('bTrans').classList.toggle('on', on);
  $('bLang').classList.toggle('pale', !on);
  $('bLang').textContent = transTo().toUpperCase();
  store.set('translate', on);
};
showTrans(store.get('translate', false));
// чтение продолжается с того же предложения — переведённым или исходным
const restartReading = () => { const m = store.get(readKey()); startReading(readIx, m?.page === readIx ? m.k : 0); };
$('bTrans').onclick = () => { showTrans(!$('bTrans').classList.contains('on')); if (readIx >= 0) restartReading(); };

// список под кнопкой панели открывается слева от неё
function pop(id, btn, on) {
  $(id).hidden = !on;
  $(btn).classList.toggle('on', on);
  if (!on) return;
  const r = $(btn).getBoundingClientRect(), m = $(id);
  m.style.top = Math.min(r.top, innerHeight - m.offsetHeight - 6) + 'px';
  m.style.right = innerWidth - r.left + 6 + 'px';
}
const outside = (id, btn, close) => document.addEventListener('mousedown', e => {
  if (!$(id).hidden && !e.target.closest(`#${id}, #${btn}`)) close();
});

// скорость чтения — на панели: число на кнопке, под ней ползунок со шкалой
const rateNo = r => (+r).toFixed(1);
$('rate').value = voice.rate();
$('bRate').textContent = rateNo(voice.rate());
for (let i = 0; i <= 25; i++) {
  const at = `left:${i * 4}%`, v = 0.5 + i / 10, int = i % 10 === 5;
  $('rateScale').insertAdjacentHTML('beforeend', `<i class="${int ? 'int' : ''}" style="${at}"></i>` + (int ? `<b style="${at}">${Math.round(v)}</b>` : ''));
}
$('rate').oninput = e => { voice.setRate(+e.target.value); $('bRate').textContent = rateNo(e.target.value); };
function toggleRate(on = $('rateMenu').hidden) {
  if (on) { toggleMenu(false); toggleLang(false); }
  pop('rateMenu', 'bRate', on);
}
$('bRate').onclick = e => { e.stopPropagation(); toggleRate(); };
outside('rateMenu', 'bRate', () => toggleRate(false));

// список языков открывается слева от кнопки; выбранный язык включает перевод
function toggleLang(on = $('langMenu').hidden) {
  if (!on) return pop('langMenu', 'bLang', false);
  toggleMenu(false);
  toggleRate(false);
  const m = $('langMenu');
  m.innerHTML = '';
  for (const [c, name] of TRANS_TO) {
    const b = document.createElement('button');
    b.textContent = name;
    b.classList.toggle('on', c === transTo());
    b.onclick = () => {
      store.set('transLang', c);
      toggleLang(false);
      showTrans(true);
      if (readIx >= 0) restartReading();
    };
    m.appendChild(b);
  }
  pop('langMenu', 'bLang', true);
}
$('bLang').onclick = e => { e.stopPropagation(); toggleLang(); };
outside('langMenu', 'bLang', () => toggleLang(false));

// from — лист, с которого читать, at — предложение на нём; без from — с запомненного места, если его лист на экране,
// иначе с текущего
async function startReading(from, at = 0) {
  stopReading();
  const run = readRun;
  const mark = store.get(readKey());
  let ix = from ?? S.cur, k = from == null ? 0 : at;
  if (from == null && mark && visibleIdx().includes(mark.page)) { ix = mark.page; k = mark.k; }
  $('bRead').classList.add('on');
  setIcon($('bRead'), 'pause');
  for (; run === readRun && ix < S.pages.length; ix++, k = 0) {
    readIx = ix;
    if (!visibleIdx().includes(ix)) goTo(ix);
    const { lay, parts } = await sentencesOf(ix);
    if (run !== readRun) return;
    // где каждое предложение начинается в тексте листа
    let end = 0;
    const starts = parts.map(s => { const a = Math.max(end, lay.text.indexOf(s, end)); end = a + s.length; return a; });
    if (!parts.length) continue;
    if (k >= parts.length) k = 0;
    const lang = /[а-яё]/i.test(parts.join(' ')) ? 'ru-RU' : 'en-US';
    const page = ix, from0 = k;
    let heard = false;
    let sent = null, wordAt = -1;
    let tr = null;
    if ($('bTrans').classList.contains('on')) {
      try { tr = await translated(S.pages[ix], parts); } catch (e) { if (run === readRun) { stopReading(); toast('Перевод не получился: ' + e.message); } return; }
      if (run !== readRun) return;
      busy();
      // следующий лист переводится, пока звучит этот
      if (tr && ix + 1 < S.pages.length) sentencesOf(ix + 1).then(n => n.parts.length && translated(S.pages[ix + 1], n.parts)).catch(() => {});
    }
    const onPart = i => { heard = true; if (run === readRun) store.set(readKey(), { page, k: from0 + i }); };
    const whole = tr ? await voice.speakParts(tr.slice(k), speechLang(transTo()), i => {
      onPart(i);
      if (run !== readRun) return;
      const n = from0 + i, a = starts[n];
      RC = { id: S.pages[page].id, sent: lay.rects(a, a + parts[n].length), word: [] };
      paintCursor();
      $('subs').textContent = tr[n];
      $('subs').hidden = false;
    }) : await voice.speakParts(parts.slice(k), lang, onPart, (i, ch) => {
      if (run !== readRun) return;
      const n = from0 + i, s = parts[n], a = starts[n];
      // слово, на которое пришёлся знак; пробел — уже следующее
      while (ch < s.length - 1 && /\s/.test(s[ch])) ch++;
      const w0 = s.slice(0, ch + 1).search(/\S+$/);
      if (w0 < 0 || (sent === n && wordAt === w0)) return;
      const w1 = w0 + s.slice(w0).match(/^\S+/)[0].length;
      RC = { id: S.pages[page].id, sent: sent === n ? RC.sent : lay.rects(a, a + s.length), word: lay.rects(a + w0, a + w1) };
      sent = n;
      wordAt = w0;
      paintCursor();
    });
    // голос молчит и сразу «дочитал» — не пролистываем всю книгу впустую
    if (run === readRun && !heard) { stopReading(); toast('Голос не читает — выберите другой: «Настройка» → «Голос»'); return; }
    // дальше — только когда лист прочитан до конца; место помнится
    if (run === readRun && whole === false) { stopReading(); toast('Голос прервался — нажмите «Читать вслух», чтобы продолжить'); return; }
  }
  if (run === readRun) stopReading();
}

$('bRead').onclick = () => (readIx >= 0 ? stopReading() : startReading());
voice.onStatus(t => (t ? busy(t) : busy()));

async function voiceDialog() {
  toggleMenu(false);
  const have = k => !!store.models()[k];
  const engine = have('piper-ort') && have('piper-espeak');
  const ET = COUNTRY.et.id;
  const cur = { voice: voice.piperVoice() || '', en: store.get('voice.en') || EN_VOICES[0].id, et: store.get('voice.et') || COUNTRY.et.speaker };
  // у эстонского один файл на четырёх дикторов: значение — диктор, слушать — файл и диктор
  const row = (id, title, sub, name = 'voice', model = id) => `<label class="vRow"><input type="radio" name="${name}" value="${id}" ${id === cur[name] ? 'checked' : ''}>
    <span class="vt">${esc(title)}${sub ? `<div class="vs">${esc(sub)}</div>` : ''}</span><button type="button" data-try="${model}" data-who="${name === 'et' ? id : ''}">Послушать</button></label>`;
  const own = (v, name, model = v.id, license = v.license) => row(v.id, v.name + (name ? '' : ' — свой голос'), `${v.male ? 'мужской' : 'женский'}${v.accent ? ', ' + v.accent : ''} · ${have('piper-' + model) ? 'скачан, работает без сети'
    : `скачается один раз — ${VOICE_MB} МБ${engine ? '' : ` и ${ENGINE_MB} МБ общей части`}`} · ${license}`, name, model);
  const got = Object.values(store.models()).reduce((a, m) => a + m.bytes, 0);
  const html = row('', 'Голос браузера', '')
    + VOICES.map(v => own(v)).join('')
    // английский и эстонский текст свой голос читает этими голосами
    + '<div class="vSec">Английский текст</div>' + EN_VOICES.map(v => own(v, 'en')).join('')
    + '<div class="vSec">Эстонский текст</div>' + ET_VOICES.map(v => own(v, 'et', ET, COUNTRY.et.license)).join('')
    + (got ? `<div class="sub">Скачано для голоса и перевода: ${store.formatBytes(got)} <button type="button" id="vDel">Удалить</button></div>` : '');
  const res = ask('Голос', html);
  const body = $('dlgBody');
  body.querySelectorAll('[data-try]').forEach(b => b.onclick = async e => {
    e.preventDefault();
    const sub = b.previousElementSibling.querySelector('.vs') || b.previousElementSibling, was = sub.textContent;
    b.disabled = true;
    try {
      await voice.tryVoice(b.dataset.try || null, (f, what) => { sub.textContent = `Скачивается ${what} — ${Math.round(Math.min(f, 1) * 100)} %`; }, b.dataset.who || undefined);
      sub.textContent = b.dataset.try ? was.replace(/скачается один раз.*?(?= · )/, 'скачан, работает без сети') : was;
    } catch (err) { sub.textContent = 'Не скачалось: ' + err.message; }
    b.disabled = false;
  });
  const del = body.querySelector('#vDel');
  if (del) del.onclick = async () => { voice.stopSpeech(); await store.removeModels(); del.parentElement.textContent = 'Скачанное удалено'; };
  const fd = await res;
  voice.stopSpeech();
  if (!fd) return;
  store.set('voice.piper', fd.get('voice') || null);
  store.set('voice.en', fd.get('en'));
  store.set('voice.et', fd.get('et'));
  if (readIx >= 0) restartReading();
}
$('mVoice').onclick = voiceDialog;

// Правку можно спрятать: на панели останется только просмотр
function showEditing(on) {
  store.set('editing', on);
  document.body.classList.toggle('noEdit', !on);
  $('mEdit').classList.toggle('on', on);
  if (!on && S.edit) $('bEdit').click();
}
$('mEdit').onclick = () => showEditing(!$('mEdit').classList.contains('on'));
showEditing(store.get('editing', true));

/* ---------- настройки: поделиться ---------- */

function toggleMenu(on = $('menu').hidden) {
  $('menu').hidden = !on;
  $('bMenu').classList.toggle('on', on);
  if (on) { toggleLang(false); toggleRate(false); }
}
$('bMenu').onclick = e => { e.stopPropagation(); toggleMenu(); };
document.addEventListener('mousedown', e => {
  if (!$('menu').hidden && !e.target.closest('#menu, #bMenu')) toggleMenu(false);
});

$('mShare').onclick = async () => {
  toggleMenu(false);
  const title = S.name || 'Volt';
  const site = location.origin + location.pathname;
  let data;
  if (S.url && !S.url.startsWith('blob:') && !S.dirty) {
    data = { title, url: site + '?file=' + encodeURIComponent(S.url) + '#page/' + (S.cur + 1) };
  } else if (S.srcs.length) {
    // Файл открыт с компьютера: ссылки на него нет, делимся самим файлом
    busy('Готовлю файл…');
    try {
      const bytes = S.dirty ? await exportPdf() : S.srcs[0].bytes;
      const file = new File([bytes], /\.pdf$/i.test(S.name) ? S.name : S.name + '.pdf', { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] })) data = { title, files: [file] };
    } finally { busy(); }
  }
  data ??= { title: 'Volt', url: site };
  try {
    if (navigator.share) { await navigator.share(data); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  if (data.url) {
    await navigator.clipboard.writeText(data.url);
    toast('Ссылка скопирована');
  } else toast('Поделиться не получилось');
};

// Встроена в окно библиотеки Volt — только чтение: там это мануалы, другой файл выбирают в библиотеке.
// Отдельным окном — полный набор: открыть, правка, права, сохранить. Значки везде — полосой справа
document.body.classList.toggle('inVolt', embedded);
document.body.classList.add('rail');

// окно открыла библиотека Volt — книгу можно вернуть ей на панель
const dockTo = () => { try { return !embedded && window.opener && !window.opener.closed && window.opener.voltDock; } catch { return null; } };
$('bDock').hidden = !dockTo();
$('bDock').onclick = async () => {
  const dock = dockTo();
  if (!dock) { $('bDock').hidden = true; return; }
  if (S.dirty && !confirm('Правки не сохранены — на панели их не будет. Вернуть книгу?')) return;
  const id = new URLSearchParams(location.search).get('id') || 'file/' + S.name;
  // книга та же, что дала библиотека, — её адрес; другой файл — сами листы
  const same = S.url && S.url === fileParam;
  dock({ id: same ? id : 'file/' + S.name, name: S.name.replace(/\.pdf$/i, ''), page: S.cur + 1, url: same ? S.url : null, bytes: same ? null : S.srcs[0]?.bytes });
  S.dirty = false;
  window.close();
};

updateTitle();
