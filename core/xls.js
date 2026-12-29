// Запись .xls (Excel 97–2003, BIFF8 в контейнере OLE) без библиотек: один лист, только текст.
// Ячейки текстовые — «-X1:1» не станет формулой, «0» и «01» не станут числом.
const u16 = (v) => [v & 255, (v >> 8) & 255];
const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
const wide = (s) => [...Array(s.length).keys()].flatMap((i) => u16(s.charCodeAt(i)));
const rec = (id, data) => [...u16(id), ...u16(data.length), ...data];
const bof = (type) => rec(0x809, [...u16(0x600), ...u16(type), ...u16(0x0dbb), ...u16(0x07cc), ...u32(0x41), ...u32(6)]);
const EOF = rec(0x0a, []);

// таблица строк книги; запись не длиннее 8224 байт — продолжение в CONTINUE, строка целиком в одной записи
function sst(list, total) {
  const parts = [[...u32(total), ...u32(list.length)]];
  for (const s of list) {
    const b = [...u16(s.length), 1, ...wide(s)];
    if (parts.at(-1).length + b.length > 8224) parts.push([]);
    parts.at(-1).push(...b);
  }
  return parts.flatMap((p, i) => rec(i ? 0x3c : 0xfc, p));
}

// rows — строки из текста; name — имя листа; widths — ширина столбцов в знаках;
// merges — объединённые ячейки [строка, по строку, столбец, по столбец]; head — сколько строк заголовка: тогда таблица с рамкой
function workbook(rows, name, widths, { merges = [], head: top = 0 } = {}) {
  const index = new Map(), list = [];
  let total = 0;
  const cells = rows.map((r) => r.map((v) => {
    const s = String(v ?? "").slice(0, 4000);
    total++;
    if (!index.has(s)) index.set(s, list.push(s) - 1);
    return index.get(s);
  }));
  const font = rec(0x31, [...u16(200), ...u16(0), ...u16(0x7fff), ...u16(400), ...u16(0), 0, 0, 0, 0, 5, 1, ...wide("Arial")]);
  const bold = rec(0x31, [...u16(200), ...u16(0), ...u16(0x7fff), ...u16(700), ...u16(0), 0, 0, 0, 0, 5, 1, ...wide("Arial")]);
  // ячейки таблицы с рамкой: тонкие линии, перенос по словам, по середине высоты; шрифт 5 — пятый по счёту (номера 4 в формате нет)
  const framed = (f, align) => rec(0xe0, [...u16(f), ...u16(49), ...u16(1), align, 0, 0, 0x3c, ...u32(0x20401111), ...u32(0x2040), ...u16(0x20c0)]);
  // формат: 0 — общий, 49 — текст
  const xf = (fmt, style, wrap) => rec(0xe0, [...u16(0), ...u16(fmt), ...u16(style ? 0xfff5 : 1), wrap ? 0x28 : 0x20, 0, 0, style ? 0 : wrap ? 0x14 : 0x04, ...u32(0), ...u32(0), ...u16(0x20c0)]);
  const nm = name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Volt";
  const head = [
    ...bof(5), ...rec(0x42, u16(1200)),
    ...rec(0x3d, [...u16(0), ...u16(0), ...u16(16000), ...u16(9000), ...u16(0x38), ...u16(0), ...u16(0), ...u16(1), ...u16(600)]),
    ...font, ...font, ...font, ...font, ...bold,
    ...Array.from({ length: 15 }, () => xf(0, true)).flat(), ...xf(0, false), ...xf(49, false), ...xf(49, false, true), ...framed(0, 0x18), ...framed(5, 0x1a),
    ...rec(0x293, [...u16(0x8000), 0, 0xff]),
  ];
  const strings = sst(list, total);
  const sheetAt = head.length + 4 + 8 + nm.length * 2 + strings.length + EOF.length;
  const cols = Math.max(1, ...cells.map((r) => r.length));
  const out = [
    ...head, ...rec(0x85, [...u32(sheetAt), 0, 0, nm.length, 1, ...wide(nm)]), ...strings, ...EOF,
    ...bof(0x10),
    ...widths.flatMap((w, i) => rec(0x7d, [...u16(i), ...u16(i), ...u16(w * 256), ...u16(16), ...u16(0), ...u16(0)])),
    ...rec(0x200, [...u32(0), ...u32(cells.length), ...u16(0), ...u16(cols), ...u16(0)]),
  ];
  // текст в несколько строк — с переносом, высота строки таблицы — по их числу
  const lines = (k) => list[k].split("\n").length;
  cells.forEach((r, ri) => {
    const n = Math.max(1, ...r.map(lines));
    if (n > 1) out.push(...rec(0x208, [...u16(ri), ...u16(0), ...u16(r.length), ...u16(n * 260), ...u16(0), ...u16(0), ...u32(0x0f0140)]));
  });
  cells.forEach((r, ri) => r.forEach((k, ci) => out.push(...rec(0xfd, [...u16(ri), ...u16(ci), ...u16(top ? (ri < top ? 19 : 18) : lines(k) > 1 ? 17 : 16), ...u32(k)]))));
  // не больше 1027 объединений в записи
  for (let i = 0; i < merges.length; i += 1000) {
    const part = merges.slice(i, i + 1000);
    out.push(...rec(0xe5, [...u16(part.length), ...part.flat().flatMap(u16)]));
  }
  out.push(...rec(0x23e, [...u16(0x6b6), ...u16(0), ...u16(0), ...u16(64), ...u16(0), ...u16(0), ...u16(0), ...u32(0)]), ...EOF);
  return out;
}

// контейнер OLE: заголовок, поток Workbook (не короче 4096 байт), каталог, таблица секторов
export function writeXls(rows, name = "Volt", widths = [20], opts) {
  const book = workbook(rows, name, widths, opts);
  const S = 512, n = Math.max(8, Math.ceil(book.length / S)); // секторов в потоке
  let fatN = 1;
  while (fatN * 128 < n + 1 + fatN) fatN++;
  const file = new Uint8Array(S * (1 + n + 1 + fatN)), v = new DataView(file.buffer);
  file.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  v.setUint16(24, 0x3e, true);
  v.setUint16(26, 3, true);
  v.setUint16(28, 0xfffe, true);
  v.setUint16(30, 9, true);
  v.setUint16(32, 6, true);
  v.setUint32(44, fatN, true);
  v.setUint32(48, n, true); // каталог — сразу за потоком
  v.setUint32(56, 4096, true);
  v.setInt32(60, -2, true);
  v.setInt32(68, -2, true);
  for (let i = 0; i < 109; i++) v.setInt32(76 + i * 4, i < fatN ? n + 1 + i : -1, true);
  file.set(book, S);
  const dir = S * (1 + n);
  const entry = (i, title, type, child, start, size) => {
    const at = dir + i * 128;
    file.set(wide(title), at);
    v.setUint16(at + 64, title ? title.length * 2 + 2 : 0, true);
    file[at + 66] = type;
    file[at + 67] = 1;
    v.setInt32(at + 68, -1, true);
    v.setInt32(at + 72, -1, true);
    v.setInt32(at + 76, child, true);
    v.setInt32(at + 116, start, true);
    v.setUint32(at + 120, size, true);
  };
  entry(0, "Root Entry", 5, 1, -2, 0);
  entry(1, "Workbook", 2, -1, 0, n * S);
  entry(2, "", 0, -1, 0, 0);
  entry(3, "", 0, -1, 0, 0);
  const fat = S * (2 + n);
  for (let i = 0; i < fatN * 128; i++) v.setInt32(fat + i * 4, i < n - 1 ? i + 1 : i <= n ? -2 : i <= n + fatN ? -3 : -1, true);
  return file;
}

// сохранить: окно выбора места, где его нет — загрузкой; false — отменили
export async function saveXls(title, bytes) {
  const name = title.replace(/[\\/:*?"<>|]+/g, "_") + ".xls", file = new Blob([bytes], { type: "application/vnd.ms-excel" });
  if (window.showSaveFilePicker) {
    try {
      const f = await showSaveFilePicker({ suggestedName: name, types: [{ description: "Excel 97–2003", accept: { "application/vnd.ms-excel": [".xls"] } }] });
      const w = await f.createWritable();
      await w.write(file);
      await w.close();
      return true;
    } catch (e) {
      if (e.name === "AbortError") return false;
    }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
  a.click();
  URL.revokeObjectURL(a.href);
  return true;
}
