// База аппаратов: производитель, артикул и номиналы, которые уже встречались в проектах на этом устройстве, — по семействам.
// Выбрать запись — вписать её в аппарат
import * as store from "./store.js";
import { ATTRS } from "./families.js";

// что переносится с записью: всё, кроме места, назначения и маркировки
const SKIP = new Set(["TAG1", "INST", "LOC", "DESC1", "DESC2", "DESC3", "WIRENO", "LEN", "COLOR"]);
const KEYS = ATTRS.map((a) => a.key).filter((k) => !SKIP.has(k));

export function entries(fam, current) {
  const seen = new Map();
  const projects = store.list().map((x) => (x.id === current?.id ? current : store.load(x.id)));
  for (const p of projects) {
    for (const b of Object.values(p?.blocks || {})) {
      if (b.fam !== fam || !(b.attrs.MFG || b.attrs.CAT)) continue;
      const k = `${b.attrs.MFG || ""}|${b.attrs.CAT || ""}`;
      if (!seen.has(k)) seen.set(k, { attrs: Object.fromEntries(KEYS.filter((x) => b.attrs[x] != null && b.attrs[x] !== "").map((x) => [x, b.attrs[x]])), n: 0 });
      seen.get(k).n++;
    }
  }
  return [...seen.values()].sort((a, b) => b.n - a.n);
}
