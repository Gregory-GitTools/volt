// Проекты хранятся только на этом устройстве (localStorage). Перенос — экспортом в файл и импортом:
// один проект — один файл Volt_<номер>_<название>.volt (JSON).
import { newProject, addLayer, addBlock, upgrade } from "./model.js";

const INDEX = "volt.index";
const KEY = (id) => `volt.p.${id}`;

export const list = () => JSON.parse(localStorage.getItem(INDEX) || "[]");

export function save(p) {
  p.updated = Date.now();
  localStorage.setItem(KEY(p.id), JSON.stringify(p));
  const idx = list().filter((x) => x.id !== p.id);
  idx.unshift({ id: p.id, number: p.number, name: p.name, updated: p.updated });
  localStorage.setItem(INDEX, JSON.stringify(idx));
}

export const load = (id) => upgrade(JSON.parse(localStorage.getItem(KEY(id)) || "null"));

export function remove(id) {
  localStorage.removeItem(KEY(id));
  localStorage.setItem(INDEX, JSON.stringify(list().filter((x) => x.id !== id)));
}

export const fileName = (p) => `Volt_${p.number}_${p.name}`.replace(/[\\/:*?"<>|]+/g, "_") + ".volt";

// source — листы исходного чертежа { ключ: плитки }: с ними файл самодостаточен и на другой машине
export async function exportFile(p, source) {
  const text = JSON.stringify(source ? { ...p, source } : p, null, 1);
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: fileName(p), types: [{ description: "Volt", accept: { "application/json": [".volt"] } }] });
      const w = await h.createWritable();
      await w.write(text);
      await w.close();
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: fileName(p) });
  a.click();
  URL.revokeObjectURL(a.href);
}

// открыть из файла — проект сохраняется на устройстве; readFile — только прочитать (для «Добавить (совместить)»);
// листы исходного чертежа, если они в файле, — в хранилище чертежей этого браузера
export async function importFile(keep) {
  const p = await readFile();
  if (!p) return p;
  const src = p.source;
  delete p.source;
  if (src && keep) for (const [k, tiles] of Object.entries(src)) await keep(k, tiles);
  save(p);
  return p;
}

export function readFile() {
  return new Promise((resolve) => {
    const inp = Object.assign(document.createElement("input"), { type: "file", accept: ".volt,application/json" });
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      try {
        const p = upgrade(JSON.parse(await f.text()));
        if (!p.layers || !p.blocks) throw new Error("not a Volt project");
        resolve(p);
      } catch {
        resolve(null);
      }
    };
    inp.click();
  });
}

// пример для первого запуска: ввод, шина с АВР, три отходящие линии, цепочка двигателя
export function demo() {
  const p = newProject("000", "Пример");
  addBlock(p, "SRC", 0, 0).attrs.DESC1 = "Ввод 1";
  addBlock(p, "SRC", 0, 1).attrs.DESC1 = "Ввод 2";
  const L2 = addLayer(p, 1);
  const head = p.blocks[L2.segs[0].id];
  head.fam = "ATS";
  head.conn = "bus";
  Object.assign(head.attrs, { TAG1: "QA1", IN: 100, POLES: "4", DESC1: "АВР" });
  addLayer(p, 2);
  const qf = [["CB", 0, { IN: 16, CURVE: "D", DESC1: "Насос" }], ["CB", 1, { IN: 25, CURVE: "C", DESC1: "Вентиляция" }], ["CB", 2, { IN: 10, CURVE: "B", DESC1: "Освещение" }]];
  for (const [f, c, a] of qf) Object.assign(addBlock(p, f, 2, c).attrs, a);
  addLayer(p, 3);
  addBlock(p, "MS", 3, 0);
  addLayer(p, 4);
  Object.assign(addBlock(p, "OL", 4, 0).attrs, { IR: 8.2 });
  addLayer(p, 5);
  Object.assign(addBlock(p, "MO", 5, 0).attrs, { P: 4, DESC1: "Насос" });
  Object.assign(addBlock(p, "LD", 5, 1).attrs, { P: 9, DESC1: "Вентиляция", COS: 0.85 });
  Object.assign(addBlock(p, "LD", 5, 2).attrs, { P: 1.5, PH: "1", DESC1: "Освещение" });
  save(p);
  return p;
}
