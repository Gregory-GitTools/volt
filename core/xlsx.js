// Чтение таблиц: .xlsx (zip с листами XML) и .csv — в массив строк. Старый .xls не читается — его сохранить как .xlsx или .csv
import { parseCSV } from "./library.js";

// zip: оглавление в конце файла, файлы — без сжатия или deflate
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("zip");
  const n = v.getUint16(e + 10, true);
  let at = v.getUint32(e + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true);
    const nl = v.getUint16(at + 28, true), xl = v.getUint16(at + 30, true), cl = v.getUint16(at + 32, true);
    const off = v.getUint32(at + 42, true);
    const name = dec.decode(u8.subarray(at + 46, at + 46 + nl));
    files[name] = { method, size, off };
    at += 46 + nl + xl + cl;
  }
  const read = async (name) => {
    const f = files[name];
    if (!f) return null;
    const start = f.off + 30 + v.getUint16(f.off + 26, true) + v.getUint16(f.off + 28, true);
    const raw = u8.subarray(start, start + f.size);
    if (f.method === 0) return dec.decode(raw);
    const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(s).text();
  };
  return { names: Object.keys(files), read };
}

const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const col = (ref) => {
  let n = 0;
  for (const c of ref.replace(/\d+$/, "")) n = n * 26 + c.charCodeAt(0) - 64;
  return n - 1;
};

// все листы книги подряд — заголовки ищутся в каждом
async function readXlsx(buf) {
  const z = await unzip(buf);
  const ss = [];
  const sst = await z.read("xl/sharedStrings.xml");
  if (sst) for (const si of xml(sst).getElementsByTagName("si")) ss.push([...si.getElementsByTagName("t")].map((t) => t.textContent).join(""));
  const sheets = z.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
  const out = [];
  for (const name of sheets) {
    const rows = [];
    for (const r of xml(await z.read(name)).getElementsByTagName("row")) {
      const line = [];
      for (const c of r.getElementsByTagName("c")) {
        const t = c.getAttribute("t"), vv = c.getElementsByTagName("v")[0]?.textContent ?? "";
        const val = t === "s" ? ss[+vv] ?? "" : t === "inlineStr" ? [...c.getElementsByTagName("t")].map((x) => x.textContent).join("") : vv;
        line[col(c.getAttribute("r") || "A")] = val;
      }
      rows.push([...line].map((x) => x ?? ""));
    }
    out.push(rows);
  }
  return out;
}

// файл → список листов (у CSV — один)
export async function readTable(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith(".xlsx") || n.endsWith(".xlsm")) return readXlsx(await file.arrayBuffer());
  if (n.endsWith(".csv") || n.endsWith(".txt")) {
    const buf = await file.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(buf);
    // не UTF-8 — значит, Excel сохранил в кодировке Windows
    if (text.includes("�")) text = new TextDecoder("windows-1251").decode(buf);
    return [parseCSV(text)];
  }
  return null;
}
