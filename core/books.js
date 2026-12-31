// Библиотека: PDF из выбранных папок и отдельных файлов. Папки и файлы только читаются.
// Папка с index.json — библиотека Volt (её собирает tools/index.py): в перечне оглавления и карточки стандартов,
//   manuals/ — сами PDF, text/<id>.txt — их текст, страницы через \f; voices/ — голоса для чтения вслух.
// В остальных папках — все PDF, оглавление берётся из закладок самого PDF.
// Перечень помнится в браузере: он виден и без доступа к папкам; доступ возвращает нажатие.
import { seed } from "./voices.js";

const DB = "volt-books";
function kv(k, v) {
  return new Promise((ok, no) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore("kv");
    q.onerror = () => no(q.error);
    q.onsuccess = () => {
      const st = q.result.transaction("kv", v === undefined ? "readonly" : "readwrite").objectStore("kv");
      const r = v === undefined ? st.get(k) : st.put(v, k);
      r.onsuccess = () => (ok(r.result), q.result.close());
      r.onerror = () => (no(r.error), q.result.close());
    };
  });
}

// источник: { key, kind: "dir" | "file", h, name, state: "on" | "ask", books, standards }
let srcs = [];
let hide = []; // скрытые урной вложенные папки — путь группы
const tocs = new Map(); // id → { toc, pages } из закладок PDF
const urls = new Map(), texts = new Map(); // id → ссылка на файл; id → страницы текста
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());
export const FILES = "*"; // группа отдельных файлов, папка которых неизвестна
const shown = (b) => !hide.includes(b.group);
export const books = () => srcs.flatMap((s) => s.books.map((b) => ({ ...b, ...tocs.get(b.id) }))).filter(shown);
export const standards = () => srcs.flatMap((s) => s.standards);
export const sourceOf = (b) => srcs.find((s) => s.key === b.src);
// источник, к которому относится группа: корень папки, вложенная папка или отдельные файлы
export const groupInfo = (g) => {
  const s = srcs.find((x) => x.books.some((b) => b.group === g));
  return { state: s?.state || "on", root: !s || s.kind === "file" || s.name === g };
};

const store = () =>
  Promise.all([
    kv("srcs", srcs.map(({ key, kind, h, name, books, standards }) => ({ key, kind, h, name, books, standards }))),
    kv("hide", hide),
    kv("tocs", Object.fromEntries(tocs)),
  ]).catch(() => {});

async function fileAt(d, path) {
  const parts = path.split("/");
  for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
  return (await d.getFileHandle(parts.at(-1))).getFile();
}
async function pdfs(d, path, out) {
  for await (const [name, h] of d.entries()) {
    const at = path ? `${path}/${name}` : name;
    if (h.kind === "directory") await pdfs(h, at, out);
    else if (/\.pdf$/i.test(name)) out.push(at);
  }
  return out;
}
const dirOf = (f) => f.split("/").slice(0, -1).join("/");
const plain = (s, f, id) => ({ id, src: s.key, file: f, group: [s.name, dirOf(f)].filter(Boolean).join("/"), title: f.split("/").at(-1).replace(/\.pdf$/i, ""), maker: "", lang: "", year: "", topics: [], pages: 0, toc: [] });

// перечитать источник; false — нет доступа
async function read(s) {
  try {
    if (s.kind === "file") {
      await s.h.getFile();
      s.books = [{ ...plain(s, s.name, `file/${s.name}`), group: FILES }];
      s.standards = [];
    } else {
      const lib = await fileAt(s.h, "index.json").then((f) => f.text()).then(JSON.parse).catch(() => null);
      const files = await pdfs(s.h, "", []);
      const real = new Set(files);
      if (Array.isArray(lib?.books)) {
        const have = new Set(lib.books.map((b) => b.file));
        for (const f of files) if (!have.has(f)) lib.books.push(plain(s, f, f));
        for (const b of lib.books) Object.assign(b, { src: s.key, group: [s.name, dirOf(b.file)].filter(Boolean).join("/"), lost: !real.has(b.file), lib: true });
        s.books = lib.books;
        s.standards = lib.standards || [];
        seed((p) => fileAt(s.h, p)).catch(() => {});
      } else {
        s.books = files.map((f) => plain(s, f, `${s.name}/${f}`));
        s.standards = [];
      }
    }
  } catch {
    s.state = "ask";
    return false;
  }
  s.state = "on";
  return true;
}

// добавить в библиотеку папку (kind "dir") или файлы ("file"); win — окно, где нажали. Возвращает "" или "no"
export async function add(kind, win = window, picked = null) {
  let hs = picked;
  if (!hs) {
    try {
      hs = kind === "dir" ? [await win.showDirectoryPicker({ id: "volt-books", mode: "read", startIn: "documents" })]
        : await win.showOpenFilePicker({ id: "volt-books", multiple: true, types: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }] });
    } catch {
      return "no";
    }
    if (win !== window) hs = hs.map((h) => structuredClone(h));
  }
  for (const h of hs) {
    // уже в библиотеке — сама папка, файл или папка, в которой они лежат
    let inside = null;
    for (const s of srcs) {
      if (s.kind !== "dir" || s.state !== "on") continue;
      const path = await s.h.resolve(h).catch(() => null);
      if (path) inside = { s, path: [s.name, ...(kind === "dir" ? path : path.slice(0, -1))].join("/") };
      if (inside) break;
    }
    if (inside) {
      hide = hide.filter((g) => g !== inside.path && !g.startsWith(inside.path + "/"));
      await read(inside.s);
      continue;
    }
    // новая папка вобрала прежние — прежние убираются
    if (kind === "dir")
      for (const s of [...srcs]) if ((await h.resolve(s.h).catch(() => null)) || (await h.isSameEntry(s.h))) srcs = srcs.filter((x) => x !== s);
    const s = { key: `${kind}:${h.name}:${Date.now()}:${Math.random()}`, kind, h, name: h.name, books: [], standards: [] };
    if (!(await read(s))) continue;
    srcs = srcs.filter((x) => !(x.kind === "file" && s.kind === "file" && x.name === s.name));
    srcs.push(s);
  }
  urls.clear();
  texts.clear();
  await store();
  changed();
  return "";
}
// урна у группы: корень — источник из библиотеки, вложенная папка — скрыть, отдельные файлы — все
export async function remove(g) {
  const s = srcs.find((x) => x.books.some((b) => b.group === g));
  if (g === FILES) srcs = srcs.filter((x) => x.kind !== "file");
  else if (s && s.name === g) {
    srcs = srcs.filter((x) => x !== s);
    hide = hide.filter((x) => x !== g && !x.startsWith(g + "/"));
  } else hide.push(g);
  await store();
  changed();
}
// вернуть доступ к источникам группы (нужно нажатие); true — получилось
export async function allow(g, win = window) {
  const mine = srcs.filter((s) => s.state === "ask" && (g === FILES ? s.kind === "file" : s.books.some((b) => b.group === g)));
  for (const s of mine) {
    const h = win === window ? s.h : win.structuredClone(s.h);
    if ((await h.requestPermission({ mode: "read" }).catch(() => "denied")) === "granted") await read(s);
  }
  await store();
  changed();
  return mine.every((s) => s.state === "on");
}

export const ready = (async () => {
  try {
    srcs = (await kv("srcs")) || [];
    hide = (await kv("hide")) || [];
    for (const [k, v] of Object.entries((await kv("tocs")) || {})) tocs.set(k, v);
    // прежняя библиотека — одна папка library
    const old = !srcs.length && (await kv("dir"));
    if (old) {
      const was = (await kv("index")) || {};
      const books = (was.books || []).map((b) => ({ ...b, src: "library", group: [old.name, dirOf(b.file)].join("/"), lib: true }));
      srcs = [{ key: "library", kind: "dir", h: old, name: old.name, books, standards: was.standards || [] }];
    }
    for (const s of srcs) {
      s.state = "ask";
      if ((await s.h.queryPermission?.({ mode: "read" })) === "granted") await read(s);
    }
    if (old) await store();
  } catch {}
  changed();
})();

async function fileOf(b) {
  const s = sourceOf(b);
  if (!s) throw new Error("lost");
  return s.kind === "file" ? s.h.getFile() : fileAt(s.h, b.file);
}
// ссылка на PDF для вьювера: файл отдаётся ему прямо с диска; имя после # — он показывает его заголовком
export async function urlOf(b, win = window) {
  const s = sourceOf(b);
  if (s?.state === "ask") await allow(b.group, win);
  if (!urls.has(b.id)) urls.set(b.id, URL.createObjectURL(await fileOf(b)));
  return `${urls.get(b.id)}#/${encodeURIComponent(b.title.replace(/[/?]/g, " "))}`;
}

// оглавление книги без index.json — из закладок PDF, один раз
let pdfjs = null;
export async function tocOf(b) {
  if (b.lib || tocs.has(b.id) || sourceOf(b)?.state !== "on") return;
  pdfjs ??= import("../viewer/lib/pdf.min.mjs").then((m) => ((m.GlobalWorkerOptions.workerSrc = new URL("../viewer/lib/pdf.worker.min.mjs", import.meta.url).href), m));
  const P = await pdfjs, doc = await P.getDocument({ data: new Uint8Array(await (await fileOf(b)).arrayBuffer()) }).promise;
  const toc = [];
  const walk = async (items, lv) => {
    for (const x of items || []) {
      const dest = typeof x.dest === "string" ? await doc.getDestination(x.dest).catch(() => null) : x.dest;
      const page = dest?.[0] ? (await doc.getPageIndex(dest[0]).catch(() => -1)) + 1 : 0;
      toc.push([lv, x.title, page || ""]);
      await walk(x.items, lv + 1);
    }
  };
  await walk(await doc.getOutline(), 1);
  tocs.set(b.id, { toc, pages: doc.numPages });
  doc.destroy();
  await store();
  changed();
}

// ---------- поиск ----------
async function textOf(b) {
  const s = sourceOf(b);
  if (!texts.has(b.id)) texts.set(b.id, fileAt(s.h, `text/${b.id}.txt`).then((f) => f.text()).then((x) => x.split("\f")).catch(() => []));
  return texts.get(b.id);
}
const AROUND = 60;
// страницы книги, где есть все слова подряд: [{ page, before, hit, after }]
export async function search(b, q) {
  if (!b.lib || sourceOf(b)?.state !== "on") return [];
  const out = [], low = q.toLowerCase();
  (await textOf(b)).forEach((s, i) => {
    const at = s.toLowerCase().indexOf(low);
    if (at >= 0) out.push({ page: i + 1, before: s.slice(Math.max(0, at - AROUND), at), hit: s.slice(at, at + q.length), after: s.slice(at + q.length, at + q.length + AROUND) });
  });
  return out;
}
