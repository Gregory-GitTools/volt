// Библиотека аппаратов: база (записи по классам блоков) и внешний вид компонентов.
// Хранится в браузере (IndexedDB) и, если подключена папка на диске, — в ней же, в формате каталога AutoCAD Electrical:
//   tables/<ТАБЛИЦА>.csv — по таблице на семейство, колонки AutoCAD, справа — колонки Volt (VOLT_…);
//   graphics/<файл>.svg — внешний вид компонента (2D, как вид на панели), имя — в колонке SYMBOL2D.
// База пополняется сама: всё, что вписано в аппараты проектов, переносится в неё.
import { FAMILIES, ATTRS, DEFAULTS } from "./families.js";
import * as BLOCKS from "./blocks.js";

// таблица каталога AutoCAD для семейства Volt; своего семейства у AutoCAD нет — общая MISC_CAT
const TABLE = { CB: "CB", MP: "MS", FU: "FU", DS: "DS", ATS: "DS", MS: "MS", KA: "CR", OL: "OL", MO: "MO", XF: "XF", W0: "W0", T0: "TRMS", LT: "LT", PB: "PB", ES: "PB", SS: "SS", LS: "LS", PW: "PW", AX: "CR", SX: "CR", DR: "MISC_CAT", SH: "MISC_CAT", PART: "MISC_CAT", VF: "MISC_CAT", BB: "MISC_CAT", BUS: "W0", LD: "MISC_CAT", SRC: "MISC_CAT", LINE: "W0" };
// таблица без колонки VOLT_FAM — семейство по ней, если оно одно
const FROM_TABLE = { CB: "CB", MS: "MS", FU: "FU", DS: "DS", CR: "KA", OL: "OL", MO: "MO", XF: "XF", W0: "W0", TRMS: "T0", LT: "LT", PB: "PB", SS: "SS", LS: "LS", PW: "PW", PS: "PW" };
export const tableOf = (fam) => TABLE[fam] || "MISC_CAT";
// категории — таблицы каталога AutoCAD Electrical, все заранее; описания — из _FAMILY_DESCRIPTION (ru-RU), пустые там дописаны
export const CATS = [
  ["AM", "Амперметры", "Ammeters"], ["AN", "Зуммеры, сирены, звонки", "Annunciators, buzzers, bells"], ["C0", "Соединители/выводы", "Connectors"],
  ["CA", "Конденсаторы", "Capacitors"], ["CB", "Автоматические выключатели", "Circuit breakers"], ["CR", "Реле управления", "Control relays"],
  ["DI", "DIN-рейка", "DIN rail"], ["DN", "Сети устройств", "Device networks"], ["DO", "Дискретные выходы", "Discrete outputs"], ["DR", "Приводные узлы", "Drives"],
  ["DS", "Выключатели", "Disconnects"], ["EN", "Шкафы/аппаратные средства", "Enclosures/hardware"], ["FM", "Частотомеры", "Frequency meters"],
  ["FS", "Датчики расхода", "Flow switches"], ["FT", "Педальные выключатели", "Foot switches"], ["FU", "Предохранители", "Fuses"],
  ["LR", "Реле с механической блокировкой", "Latching relays"], ["LS", "Концевые выключатели", "Limit switches"],
  ["LT", "Светильники, сигнальные лампы", "Lights, pilot lights"], ["MISC_CAT", "Разное", "Miscellaneous"], ["MO", "Двигатели", "Motors"],
  ["MS", "Пускатели/контакторы двигателей", "Motor starters/contactors"], ["NP", "Таблички", "Nameplates"], ["OL", "Реле перегрузки", "Overloads"],
  ["PB", "Кнопки включения", "Push buttons"], ["PE", "Фотоэлементы", "Photo eyes"], ["PLCIO", "Программируемые логические контроллеры", "PLC I/O"],
  ["PM", "Ваттметры", "Power meters"], ["PNEU-ACT", "Приводы", "Actuators"], ["PNEU-ALU", "Маслораспылители", "Lubricators"],
  ["PNEU-CYL", "Цилиндры", "Cylinders"], ["PNEU-FLC", "Регуляторы расхода", "Flow controls"], ["PNEU-FLT", "Фильтры", "Filters"],
  ["PNEU-MET", "Счетчики", "Meters"], ["PNEU-MFL", "Глушители", "Mufflers"], ["PNEU-MNF", "Коллекторы", "Manifolds"],
  ["PNEU-MOT", "Пневмодвигатели", "Air motors"], ["PNEU-NOZ", "Сопла", "Nozzles"], ["PNEU-OPR", "Манипуляторы", "Operators"],
  ["PNEU-PMP", "Насосы", "Pumps"], ["PNEU-TNK", "Резервуары", "Tanks"], ["PNEU-VAC", "Пневматические захваты", "Vacuum"],
  ["PNEU-VLV", "Клапаны", "Valves"], ["PS", "Реле давления", "Pressure switches"], ["PW", "Блоки питания", "Power supplies"],
  ["PX", "Датчики приближения", "Proximity sensors"], ["RE", "Резисторы", "Resistors"], ["SS", "Переключатели", "Selector switches"],
  ["SU", "Интерфейсные модули", "Interface modules"], ["SW", "Датчики", "Sensors"], ["TD", "Реле времени", "Timers"],
  ["TRMS", "Клеммы", "Terminals"], ["TS", "Термодатчики", "Temperature switches"], ["VM", "Вольтметры", "Voltmeters"],
  ["W0", "Кабели", "Cables"], ["WW", "Кабельные короба", "Wireways"], ["XF", "Трансформаторы", "Transformers"],
];
// категория записи и её подпись «AM (Амперметры)»
export const catOf = (r) => r.table || tableOf(r.fam);
export function catName(c, lang) {
  const x = CATS.find((y) => y[0] === c);
  const d = x && (lang === "en" ? x[2] : x[1]);
  return d ? `${c} (${d})` : c || "—";
}
// новая запись в категории: класс блока — по категории, если он один
export const famOfCat = (c) => FROM_TABLE[c] || "";
const ACE_COLS = ["CATALOG", "MANUFACTURER", "DESCRIPTION", "TYPE", "RATING", "MISCELLANEOUS1", "MISCELLANEOUS2", "ASSEMBLYCODE", "ASSEMBLYLIST", "ASSEMBLYQUANTITY", "USER1", "USER2", "USER3", "TEXTVALUE", "WEBLINK", "WDBLKNAM", "SYMBOL2D", "SYMBOL3D", "RECNUM"];
// размеры внешнего вида, мм
export const SIZE = ["VOLT_W", "VOLT_H", "VOLT_D"];
// что из аппарата идёт в запись: номиналы и свойства изделия; место, назначение и маркировка — нет
const SKIP = new Set(["TAG1", "INST", "LOC", "DESC1", "DESC2", "DESC3", "WIRENO", "LEN", "COLOR", "MFG", "CAT", "CATDESC", "ASSYCODE"]);
const VOLT_KEYS = ATTRS.map((a) => a.key).filter((k) => !SKIP.has(k));

let rows = []; // записи: плоские объекты колонок, у каждой ещё fam
const looks = new Map(); // имя файла → svg
const heads = {}; // таблица → колонки из файла папки
let dir = null; // папка библиотеки на диске
let state = "none"; // none — папки нет, ask — нужна выдача доступа, on — подключена
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());

export const key = (r) => `${r.fam || ""}|${(r.MANUFACTURER || "").trim().toLowerCase()}|${(r.CATALOG || "").trim().toLowerCase()}`;
export const all = () => rows;

// ---------- повторы: одно изделие — одна запись ----------
// Изготовителя пишут по-разному («Schneider El», «Schneider Electric», «Schneider»; Weidmüller, Weidmueller):
// при том же артикуле это один изготовитель, если одно написание — начало другого
const maker = (r) => {
  const s = (r.MANUFACTURER || "").toLowerCase().replace(/ue/g, "u").normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");
  return s === "ge" ? "generalelectric" : s;
};
const article = (r) => (r.CATALOG || "").replace(/\s/g, "").toLowerCase();
// запись, в которой кроме изготовителя, артикула и параметров аппарата из проекта ничего нет
const PLAIN = new Set(["fam", "table", "MANUFACTURER", "CATALOG", "ASSEMBLYCODE"]);
const bare = (r) =>
  Object.entries(r).every(([k, v]) => v === "" || v == null || PLAIN.has(k) || (k === "DESCRIPTION" && /^(NO|NC|SW)$/.test(v)) || (k.startsWith("VOLT_") && !SIZE.includes(k)));
let byArticle = null; // артикул → записи; собирается заново после правки базы
function alike(r) {
  const a = article(r), m = maker(r);
  if (!a) return [];
  if (!byArticle) {
    byArticle = new Map();
    for (const x of rows) if (article(x)) byArticle.set(article(x), [...(byArticle.get(article(x)) || []), x]);
  }
  return (byArticle.get(a) || []).filter((x) => x !== r && (maker(x).startsWith(m) || m.startsWith(maker(x))));
}
// то же изделие в базе — в любой категории; лучше своего класса, потом — заполненная запись
export const known = (r) => alike(r).sort((x, y) => (y.fam === r.fam) - (x.fam === r.fam) || bare(x) - bare(y))[0] || null;
// убрать пустые повторы: рядом есть заполненная запись того же изделия
let gone = 0;
function single() {
  byArticle = null;
  const out = new Set(rows.filter((r) => bare(r) && alike(r).some((x) => !bare(x))));
  rows = rows.filter((r) => !out.has(r));
  byArticle = null;
  gone += out.size;
}
// сколько повторов убрано с прошлого вопроса
export function cleaned() {
  const n = gone;
  gone = 0;
  return n;
}
export const folder = () => ({ state, name: dir?.name || "" });
export const look = (name) => (name ? looks.get(name) : null);

// ---------- IndexedDB ----------
const DB = "volt-library";
function idb() {
  return new Promise((ok, no) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => {
      q.result.createObjectStore("kv");
    };
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
async function kv(k, v) {
  const db = await idb();
  return new Promise((ok, no) => {
    const tx = db.transaction("kv", v === undefined ? "readonly" : "readwrite");
    const st = tx.objectStore("kv");
    const q = v === undefined ? st.get(k) : st.put(v, k);
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
let keepTimer = 0;
function keep() {
  clearTimeout(keepTimer);
  keepTimer = setTimeout(() => kv("rows", rows).catch(() => {}), 200);
}

// ---------- CSV ----------
export function parseCSV(text) {
  text = text.replace(/^﻿/, "");
  const first = text.slice(0, text.indexOf("\n") + 1 || text.length);
  const sep = [";", "\t", ","].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const out = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) row.push(cell), out.push(row);
  return out.filter((r) => r.some((x) => x !== ""));
}
const csvCell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

// ---------- папка на диске ----------
async function sub(name) {
  return dir.getDirectoryHandle(name, { create: true });
}
// CR — прежний код контактора Volt, теперь MS, как у AutoCAD Electrical
const famNow = (f) => (f === "CR" ? "MS" : f);
// Копии контакторов: база браузера со старым кодом CR дописывалась в таблицы при каждом запуске.
// Убирается только строка, в которой нет ничего сверх другой строки той же таблицы с тем же артикулом
function uncopied(list) {
  const by = new Map(), gone = new Set();
  for (const r of list) if (r.fam === "MS" && r.CATALOG) {
    const k = r.table + "|" + key(r);
    by.set(k, [...(by.get(k) || []), r]);
  }
  const within = (a, b) => Object.entries(a).every(([c, v]) => v === "" || v == null || b[c] === v);
  for (const l of by.values())
    l.forEach((a, i) => l.some((b, j) => i !== j && !gone.has(b) && within(a, b) && (!within(b, a) || j < i)) && gone.add(a));
  return list.filter((r) => !gone.has(r));
}
async function readFolder() {
  const t = await sub("tables");
  const got = [];
  for await (const [name, h] of t.entries()) {
    if (h.kind !== "file" || !/\.csv$/i.test(name) || name.startsWith("_")) continue;
    const table = name.replace(/\.csv$/i, "");
    const data = parseCSV(await (await h.getFile()).text());
    if (!data.length) continue;
    heads[table] = data[0];
    for (const line of data.slice(1)) {
      const r = Object.fromEntries(data[0].map((c, i) => [c, line[i] ?? ""]));
      r.fam = famNow(r.VOLT_FAM) || FROM_TABLE[table] || "";
      delete r.VOLT_FAM;
      r.table = table;
      got.push(r);
    }
  }
  const g = await sub("graphics");
  for await (const [name, h] of g.entries()) if (h.kind === "file" && /\.svg$/i.test(name)) looks.set(name, await (await h.getFile()).text());
  await readBlocks();
  got.splice(0, got.length, ...uncopied(got));
  // в папке — главное; записи только из браузера дописываются в неё, кроме повторов
  const have = new Map(got.map((r) => [key(r), r])), tables = new Set(got.map((r) => r.table));
  for (const r of rows) if (!have.has(key(r))) got.push(r);
  rows = got;
  single();
  // в таблице были одни повторы — её тоже переписать
  for (const x of tables) dirty.add(x);
  await kv("looks", Object.fromEntries(looks));
  keep();
  await writeAll();
}
// описания блоков (describe/) — только читаются; нет их в папке — остаются прочитанные раньше
async function readBlocks() {
  try {
    const d = await (await dir.getDirectoryHandle("describe")).getDirectoryHandle("Aller"), files = {};
    for (const f of BLOCKS.FILES) {
      try {
        files[f] = JSON.parse(await (await (await d.getFileHandle(f + ".json")).getFile()).text());
      } catch {}
    }
    const list = BLOCKS.read(files);
    if (!list.length) return;
    BLOCKS.use(list);
    await kv("blocks", list);
  } catch {}
}
const dirty = new Set();
let writeTimer = 0;
function write(table) {
  dirty.add(table);
  clearTimeout(writeTimer);
  writeTimer = setTimeout(flush, 400);
}
async function flush() {
  if (state !== "on") return;
  const list = [...dirty];
  dirty.clear();
  const t = await sub("tables");
  for (const table of list) {
    const these = rows.filter((r) => tableOf(r.fam) === table || r.table === table).filter((r) => (r.table || tableOf(r.fam)) === table);
    const volt = [...new Set(these.flatMap((r) => Object.keys(r).filter((k) => k.startsWith("VOLT_"))))].sort();
    const cols = [...(heads[table] || ACE_COLS).filter((c) => c !== "VOLT_FAM" && !c.startsWith("VOLT_")), "VOLT_FAM", ...SIZE, ...volt.filter((c) => !SIZE.includes(c))];
    heads[table] = cols;
    const text = [cols.join(","), ...these.map((r) => cols.map((c) => csvCell(c === "VOLT_FAM" ? r.fam : r[c])).join(","))].join("\r\n") + "\r\n";
    const w = await (await t.getFileHandle(table + ".csv", { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }
}
async function writeAll() {
  for (const r of rows) dirty.add(r.table || tableOf(r.fam));
  await flush();
  const g = await sub("graphics");
  for (const [name, svg] of looks) {
    const w = await (await g.getFileHandle(name, { create: true })).createWritable();
    await w.write(svg);
    await w.close();
  }
}
// readme для папки, если её нет
const README = `# Библиотека Volt

- tables/ — база аппаратов: по таблице на семейство, колонки каталога AutoCAD Electrical (default_cat.mdb),
  справа — колонки Volt: VOLT_FAM (класс блока), VOLT_W/VOLT_H/VOLT_D (габарит, мм), VOLT_<атрибут> (номиналы).
- graphics/ — внешний вид компонентов (SVG, вид на панели); файл указан в колонке SYMBOL2D.

Таблицы можно править в Excel — кодировка UTF-8, разделитель запятая.
`;
// выбрать папку (нужно нажатие пользователя); h — уже выбранная папка (проверка без диалога)
// win — окно, где нажали: доступ к папке браузер даёт только ему
export async function connect(h, win = window) {
  if (!h) {
    if (dir && state === "ask") {
      if ((await (win === window ? dir : win.structuredClone(dir)).requestPermission({ mode: "readwrite" })) !== "granted") return false;
    } else {
      if (!win.showDirectoryPicker) return false;
      try {
        h = await win.showDirectoryPicker({ id: "volt-library", mode: "readwrite", startIn: "documents" });
      } catch {
        return false;
      }
    }
  }
  // папка, выбранная в другом окне, перестала бы открываться с его закрытием — взять её себе
  if (h) dir = win === window ? h : structuredClone(h);
  state = "on";
  await kv("dir", dir).catch(() => {});
  try {
    await dir.getFileHandle("README.md");
  } catch {
    const w = await (await dir.getFileHandle("README.md", { create: true })).createWritable();
    await w.write(README);
    await w.close();
  }
  await readFolder();
  changed();
  return true;
}

// ---------- запуск: база из браузера, папка — если доступ уже выдан ----------
export const ready = (async () => {
  try {
    // и в базе браузера — новый код, иначе её контакторы сочтутся недостающими в папке и допишутся ещё раз
    rows = ((await kv("rows")) || []).map((r) => ({ ...r, fam: famNow(r.fam) }));
    single();
    for (const [k, v] of Object.entries((await kv("looks")) || {})) looks.set(k, v);
    BLOCKS.use(await kv("blocks"));
    dir = (await kv("dir")) || null;
    if (dir) {
      state = "ask";
      if ((await dir.queryPermission?.({ mode: "readwrite" })) === "granted") await connect(dir);
    }
  } catch {}
  changed();
})();

// ---------- записи ----------
// запись из аппарата: производитель, артикул, описание артикула, код сборки, номиналы
export function fromBlock(b) {
  const a = b.attrs;
  const r = { fam: b.fam, MANUFACTURER: a.MFG || "", CATALOG: a.CAT || "", DESCRIPTION: a.CATDESC || "", ASSEMBLYCODE: a.ASSYCODE || "" };
  for (const k of VOLT_KEYS) if (a[k] != null && a[k] !== "" && a[k] !== DEFAULTS[b.fam]?.[k]) r["VOLT_" + k] = String(a[k]);
  return r;
}
// значения записи — в атрибуты аппарата
export function toAttrs(r) {
  const a = { MFG: r.MANUFACTURER || "", CAT: r.CATALOG || "" };
  if (r.DESCRIPTION) a.CATDESC = r.DESCRIPTION;
  if (r.ASSEMBLYCODE) a.ASSYCODE = r.ASSEMBLYCODE;
  for (const [k, v] of Object.entries(r)) {
    if (!k.startsWith("VOLT_") || SIZE.includes(k) || k === "VOLT_FAM" || v === "") continue;
    const at = ATTRS.find((x) => x.key === k.slice(5));
    if (at) a[at.key] = at.type === "num" && !isNaN(+v) ? +v : v;
  }
  return a;
}
// дописать или обновить: пустые поля заполняются, заполненные не трогаются (force — заменить);
// изделие уже есть под другим написанием или в другой категории — новой записи нет, найденная не меняется
export function upsert(r, force = false) {
  if (!(r.MANUFACTURER || r.CATALOG)) return null;
  const k = key(r);
  let x = rows.find((y) => key(y) === k);
  if (!x) {
    const same = known(r);
    if (same && (!bare(same) || bare(r))) return same;
    x = same;
  }
  if (!x) {
    x = { ...r };
    rows.push(x);
    byArticle = null;
  } else for (const [c, v] of Object.entries(r)) if (v !== "" && v != null && (force || x[c] == null || x[c] === "")) x[c] = v;
  keep();
  write(x.table || tableOf(x.fam));
  return x;
}
// аппарат сменил семейство — его запись в базе переезжает в таблицу нового семейства, а не остаётся дублем;
// запись нового семейства уже есть — прежняя удаляется, если в проекте p её больше никто не носит
export function refam(b, from, p) {
  const k = (fam) => key({ fam, MANUFACTURER: b.attrs.MFG, CATALOG: b.attrs.CAT });
  const r = rows.find((y) => key(y) === k(from));
  if (!r) return;
  if (!rows.some((y) => key(y) === k(b.fam))) return edit(r, "fam", b.fam);
  if (!Object.values(p?.blocks || {}).some((o) => key(fromBlock(o)) === k(from))) remove(r);
}
export function edit(r, col, v) {
  byArticle = null;
  const was = r.table || tableOf(r.fam);
  if (col === "fam") {
    r.fam = v;
    delete r.table;
  } else if (col === "table") {
    r.table = v;
    if (FROM_TABLE[v]) r.fam = FROM_TABLE[v];
  } else r[col] = v;
  keep();
  write(was);
  write(r.table || tableOf(r.fam));
  changed();
}
// запись вписана целиком (колонки уже поменяны) — сохранить
export function touch(r) {
  byArticle = null;
  delete r.table;
  keep();
  write(tableOf(r.fam));
  changed();
}
// новая запись — даже пустая, её заполнят в таблице
export function add(r) {
  const x = { fam: "LD", MANUFACTURER: "", CATALOG: "", DESCRIPTION: "", ...r };
  rows.push(x);
  byArticle = null;
  keep();
  write(catOf(x));
  changed();
  return x;
}
export function remove(r) {
  rows = rows.filter((x) => x !== r);
  byArticle = null;
  keep();
  write(r.table || tableOf(r.fam));
  changed();
}
export function find(fam, mfg, cat) {
  if (!(mfg || cat)) return null;
  const k = key({ fam, MANUFACTURER: mfg, CATALOG: cat });
  return rows.find((r) => key(r) === k) || rows.find((r) => key({ ...r, fam }) === k) || known({ fam, MANUFACTURER: mfg, CATALOG: cat });
}
// внешний вид записи: svg из файла или прямоугольник по габариту
export function lookOf(r) {
  if (!r) return null;
  if (r.SYMBOL2D && looks.has(r.SYMBOL2D)) return looks.get(r.SYMBOL2D);
  const w = +r.VOLT_W, h = +r.VOLT_H;
  return w > 0 && h > 0 ? boxSvg(w, h) : null;
}
export const boxSvg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="currentColor"/></svg>`;
export function setLook(r, svg, w, h) {
  const name = (`${r.MANUFACTURER || "x"}_${r.CATALOG || "x"}`.replace(/[^\w.-]+/g, "_") + ".svg").slice(0, 120);
  looks.set(name, svg);
  r.SYMBOL2D = name;
  if (w && !+r.VOLT_W) r.VOLT_W = String(Math.round(w));
  if (h && !+r.VOLT_H) r.VOLT_H = String(Math.round(h));
  kv("looks", Object.fromEntries(looks)).catch(() => {});
  keep();
  write(r.table || tableOf(r.fam));
  if (state === "on")
    sub("graphics").then(async (g) => {
      const wr = await (await g.getFileHandle(name, { create: true })).createWritable();
      await wr.write(svg);
      await wr.close();
    });
  changed();
}

// всё, что вписано в аппараты проекта, — в базу (вид из Layout проекта — тоже; own — виды проекта)
export function absorb(p, own) {
  let n = 0;
  for (const b of Object.values(p?.blocks || {})) {
    if (!FAMILIES[b.fam] || !(b.attrs.MFG || b.attrs.CAT)) continue;
    const before = rows.length;
    const mine = fromBlock(b), r = upsert(mine);
    const L = (p.looks || own)?.[b.id];
    // в чужую запись вид не пишется поверх имён блоков AutoCAD
    if (r && L && !lookOf(r) && (key(r) === key(mine) || !r.SYMBOL2D)) {
      setLook(r, L.svg, L.w, L.h);
    }
    if (rows.length > before) n++;
  }
  if (n) changed();
  return n;
}

// ---------- спецификация (CSV / XLSX): строка заголовков ищется сама ----------
const HEAD = {
  CATALOG: /^(cat|catalog|catalogue|component ?code|cat\.? ?(no|nr|number|#)|catalog ?(no|nr|number|#)|part ?(no|nr|number|#)?|article|art\.? ?(no|nr)?|артикул|каталожный номер|кат\.? ?номер|order ?(no|code|number)|type ?(no|code)|код( заказа)?|ordering code|item ?code)$/i,
  MANUFACTURER: /^(mfg|mfr|manufacturer|maker|brand|vendor|производитель|изготовитель|фирма|завод)$/i,
  DESCRIPTION: /^(desc|description|desc1|catdesc|описание|наименование|name|designation|название|item description)$/i,
  TAG: /^(tag|tags|tag1|item|component ?name|обозначение|поз\.?|позиция|pos\.?|position|reference|ref\.?|device tag|des\.?)$/i,
  FAMILY: /^(family|семейство|класс)$/i,
};
// семейство по букве обозначения — по нашей практике
const LETTER = { K: "MS", R: "KA", F: "CB", Q: "DS", H: "LT", S: "PB", G: "PW", M: "MO", T: "XF", X: "T0", W: "W0", B: "LS" };
export function famByTag(tag) {
  const s = String(tag || "").split(/[,;\s]/)[0].replace(/^.*-/, "").replace(/^[=+]+/, "").toUpperCase();
  return LETTER[s[0]] || "";
}
export function fromTable(data) {
  let at = -1, map = null;
  for (let i = 0; i < Math.min(30, data.length) && at < 0; i++) {
    const m = {};
    data[i].forEach((c, j) => {
      const s = String(c).trim();
      for (const [k, re] of Object.entries(HEAD)) if (m[k] == null && re.test(s)) m[k] = j;
    });
    if (m.CATALOG != null) (at = i), (map = m);
  }
  if (at < 0) return [];
  const out = [];
  for (const line of data.slice(at + 1)) {
    const v = (k) => (map[k] == null ? "" : String(line[map[k]] ?? "").trim());
    if (!v("CATALOG")) continue;
    const famRaw = v("FAMILY").toUpperCase();
    const fam = FAMILIES[famRaw] ? famRaw : FROM_TABLE[famRaw] || famByTag(v("TAG"));
    out.push({ fam, CATALOG: v("CATALOG"), MANUFACTURER: v("MANUFACTURER"), DESCRIPTION: v("DESCRIPTION") });
  }
  return out;
}
export function addMany(list) {
  let n = 0;
  for (const r of list) {
    const before = rows.length;
    upsert(r);
    if (rows.length > before) n++;
  }
  changed();
  return n;
}
