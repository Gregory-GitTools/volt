// Ссылки на чертёж: где нарисован вывод аппарата — на листах Volt и на импортированном чертеже. Общее для маркировки, клемм и кабелей.
import * as DXF from "./dxf.js";
import { t } from "./i18n.js";
import { texts, find, best, pinsOf } from "./places.js";

// redraw — перерисовать таблицу, когда чертёж прочитан
export function linker(ctx, redraw) {
  const words = new WeakMap(), read = new Map(), found = new Map();
  const wordsOf = (tile) => words.get(tile) || words.set(tile, texts(tile)).get(tile);
  // места вывода term аппарата b с обозначением tag: [{ s, x, y, view, k, id }]; null — чертёж ещё читается
  function at(b, tag, term) {
    if (!b) return [];
    const p = ctx.p, out = [];
    for (const view of Object.keys(p.sheets || {})) {
      for (const a of pinsOf(p, view, tag, term)) out.push({ ...a, view, s: t(view) });
      const d = p.sheets[view].dxf;
      if (!d) continue;
      const tiles = read.get(d.key);
      if (!tiles) {
        if (!read.has(d.key)) {
          read.set(d.key, null);
          DXF.tiles(d.key).then((l) => {
            read.set(d.key, l || []);
            if (ctx.p === p) redraw();
          });
        }
        return null;
      }
      const k = [d.key, b.id, term].join("|");
      if (!found.has(k)) found.set(k, best(find(tiles, wordsOf, d.hits, b.id, term, (id) => p.blocks[id]?.fam === "T0")));
      out.push(...found.get(k).map(({ s, x, y }) => ({ s, x, y, view })));
    }
    return out;
  }
  // одно место для таблицы: вывод на чертеже, иначе сам аппарат на нём, иначе — лист Volt
  function one(b, tag, term) {
    const l = at(b, tag, term);
    if (!l) return null;
    return l.find((a) => a.x != null) || at(b, tag, "").find((a) => a.x != null) || l[0] || null;
  }
  return { at, one, clear: () => (read.clear(), found.clear()) };
}
export const target = (a, b) => ({ x: a.x, y: a.y, view: a.view, k: a.k, id: a.id || b?.id });
