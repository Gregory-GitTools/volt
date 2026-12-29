// Расчётный ток жил и клемм — из калькулятора (res из calc.js). Чего в расчёте нет, то и не выдумывается: 0 — тока нет в расчёте.
import { FAMILIES } from "./families.js";
import { list, parts, blockOf } from "./strips.js";

const bare = (s) => String(s || "").trim().replace(/^-/, "").toUpperCase();
const PE = /^(PE\d*|PEN|⏚)$/, GREEN = /^(PE|Y-?G|G-?Y|Y\/G|G\/Y|GN-?YE|YE-?GN|GN\/YE|YE\/GN)$/, N = /^N\d*$/;

// обозначение → аппарат: целиком, иначе по первому слову («M1 Насос»)
export function deviceOf(p, tag) {
  const at = (q) => bare(q) && Object.values(p.blocks).find((b) => !b.of && !["BUS", "W0"].includes(b.fam) && bare(b.attrs.TAG1) === bare(q));
  return at(tag) || at(String(tag || "").trim().split(" ")[0]) || null;
}
// ток кабеля: по его номеру в калькуляторе, иначе — потребителя на его конце
function ofCable(p, res, no, ends) {
  const w = bare(no) && Object.values(p.blocks).find((b) => b.fam === "W0" && bare(b.attrs.TAG1) === bare(no));
  if (w && res[w.id]?.I > 0) return res[w.id];
  for (const tag of ends) {
    const b = deviceOf(p, tag);
    if (b && FAMILIES[b.fam]?.kind === "load" && res[b.id]?.I > 0) return res[b.id];
  }
  return null;
}
// защитная жила без тока; ноль трёхфазной цепи — тоже: нагрузка в расчёте симметричная
const idle = (r, terms, cores) => !r || terms.some((x) => PE.test(bare(x))) || cores.some((x) => GREEN.test(bare(x))) || (r.ph === 3 && terms.some((x) => N.test(bare(x))));

// жила r кабеля c
export function ampCore(p, { res }, c, r) {
  const x = ofCable(p, res, c.no, [r.td, r.fd]);
  return idle(x, [r.ft, r.tt], [r.core]) ? 0 : x.I;
}
// клемма r клеммника s: ток её кабеля (несколько с одной стороны — сумма); без кабеля — ток клеммника, если он питает одну цепь
export function ampRow(p, { g, res }, s, r) {
  const tag = (q) => q.replace(/:[^:]*$/, "");
  const side = (cab, to) => {
    const ends = list(to).map(tag), cabs = list(cab);
    return cabs.map((q, i) => ofCable(p, res, parts(q)[0], cabs.length > 1 ? [ends[i]] : ends)).filter(Boolean);
  };
  const both = [side(r.cin, r.in), side(r.cab, r.to)], sum = (l) => l.reduce((q, x) => q + x.I, 0);
  let l = both[0].length && sum(both[0]) >= sum(both[1]) ? both[0] : both[1];
  if (!l.length) {
    const b = blockOf(p, s.tag);
    if (b && res[b.id]?.I > 0 && (g.down[b.id] || []).length < 2) l = [res[b.id]];
  }
  return idle(l[0], [r.t], [r.kin, r.core]) ? 0 : sum(l);
}
