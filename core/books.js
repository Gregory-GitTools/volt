// Библиотека: мануалы (PDF) и карточки стандартов из папки library на диске. Папка только читается:
//   index.json — перечень с оглавлениями и карточками (его собирает tools/index.py той же папки);
//   manuals/ — сами PDF, text/<id>.txt — их текст, страницы через \f; voices/ — голоса для чтения вслух.
// Перечень помнится в браузере: оглавления и карточки видны и без доступа к папке.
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

let dir = null;
let state = "none"; // none — папки нет, ask — нужна выдача доступа, on — подключена
let index = { books: [], standards: [] };
const urls = new Map(), texts = new Map(); // id → ссылка на файл; id → страницы текста
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());
export const books = () => index.books;
export const standards = () => index.standards;
export const folder = () => ({ state, name: dir?.name || "" });

async function fileAt(path) {
  const parts = path.split("/");
  let d = dir;
  for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
  return (await d.getFileHandle(parts.at(-1))).getFile();
}
async function pdfs(d, path, out) {
  for await (const [name, h] of d.entries()) {
    if (h.kind === "directory") await pdfs(h, `${path}/${name}`, out);
    else if (/\.pdf$/i.test(name)) out.push(`${path}/${name}`);
  }
  return out;
}
// прочитать перечень; PDF, которых в нём ещё нет, — тоже в списке, без оглавления
async function read(from) {
  const was = dir;
  dir = from;
  try {
    const got = JSON.parse(await (await fileAt("index.json")).text());
    if (!Array.isArray(got.books)) throw 0;
    const files = await pdfs(await dir.getDirectoryHandle("manuals"), "manuals", []).catch(() => []);
    const have = new Set(got.books.map((b) => b.file));
    for (const f of files) if (!have.has(f)) got.books.push({ id: f, file: f, title: f.split("/").at(-1).replace(/\.pdf$/i, ""), maker: f.split("/").length > 2 ? f.split("/")[1] : "", lang: "", year: "", topics: [], pages: 0, toc: [] });
    const real = new Set(files);
    for (const b of got.books) b.lost = !real.has(b.file);
    index = { books: got.books, standards: got.standards || [] };
  } catch {
    dir = was;
    return false;
  }
  urls.clear();
  texts.clear();
  state = "on";
  await kv("index", index).catch(() => {});
  changed();
  seed(fileAt).catch(() => {});
  return true;
}
// выбрать папку или вернуть доступ (нужно нажатие); win — окно, где нажали. "" — получилось, "no" — отказ, "bad" — не та папка
export async function connect(win = window, h = null) {
  if (!h && dir && state === "ask") {
    if ((await (win === window ? dir : win.structuredClone(dir)).requestPermission({ mode: "read" })) !== "granted") return "no";
    return (await read(dir)) ? "" : "bad";
  }
  if (!h) {
    try {
      h = await win.showDirectoryPicker({ id: "volt-books", mode: "read", startIn: "documents" });
    } catch {
      return "no";
    }
    if (win !== window) h = structuredClone(h);
  }
  if (!(await read(h))) return "bad";
  await kv("dir", dir).catch(() => {});
  return "";
}
export const ready = (async () => {
  try {
    index = (await kv("index")) || index;
    dir = (await kv("dir")) || null;
    if (dir) {
      state = "ask";
      if ((await dir.queryPermission?.({ mode: "read" })) === "granted") await read(dir);
    }
  } catch {}
  changed();
})();

// ссылка на PDF для вьювера: файл отдаётся ему прямо с диска; имя после # — он показывает его заголовком
export async function urlOf(b) {
  if (!urls.has(b.id)) urls.set(b.id, URL.createObjectURL(await fileAt(b.file)));
  return `${urls.get(b.id)}#/${encodeURIComponent(b.title.replace(/[/?]/g, " "))}`;
}

// ---------- поиск ----------
async function textOf(b) {
  if (!texts.has(b.id)) texts.set(b.id, fileAt(`text/${b.id}.txt`).then((f) => f.text()).then((s) => s.split("\f")).catch(() => []));
  return texts.get(b.id);
}
const AROUND = 60;
// страницы книги, где есть все слова подряд: [{ page, before, hit, after }]
export async function search(b, q) {
  if (state !== "on") return [];
  const out = [], low = q.toLowerCase();
  (await textOf(b)).forEach((s, i) => {
    const at = s.toLowerCase().indexOf(low);
    if (at >= 0) out.push({ page: i + 1, before: s.slice(Math.max(0, at - AROUND), at), hit: s.slice(at, at + q.length), after: s.slice(at + q.length, at + q.length + AROUND) });
  });
  return out;
}
