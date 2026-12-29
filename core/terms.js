// Подключения аппарата: проводники по фазам и маркировка выводов. Вывод — атрибут TERMnn (как в AutoCAD Electrical):
// значение по умолчанию — по нашему чертежу, своё значение хранится в b.attrs.TERMnn.
import { FAMILIES } from "./families.js";
import { poles, isWhole } from "./symbols.js";

// проводники присоединения: полюсы аппарата (4-й — N); у символа целиком — фазы нагрузки, у управления — одна линия
export function cond(b) {
  // два полюса в однофазной цепи — фаза и нейтраль (у 24 В — плюс и минус)
  if (!isWhole(b.fam) && poles(b) === 2 && b.attrs.PH === "1") return ["L1", "N"];
  if (!isWhole(b.fam)) return poles(b) === 4 ? ["L1", "L2", "L3", "N"] : ["L1", "L2", "L3"].slice(0, poles(b));
  const k = FAMILIES[b.fam]?.kind;
  if (b.fam === "PW") return ["L1", "N"];
  if (k === "ctl" || k === "acc") return ["L1"];
  if (k === "source" && b.attrs.NEUT === "YES" && b.attrs.PH !== "1") return ["L1", "L2", "L3", "N"];
  return b.attrs.PH === "1" ? ["L1", "N"] : ["L1", "L2", "L3"];
}
// проводники на выходе: трансформатор на 250 В и ниже — два провода, правый — N; у блока питания — плюс и минус
export const condOut = (b) => (b.fam === "PW" ? ["+", "−"] : b.fam === "XF" && +b.attrs.UN > 0 && +b.attrs.UN <= 250 ? ["L1", "N"] : cond(b));

// маркировка выводов — как на нашем чертеже: силовой полюс 1L1/2T1, полюс N — N/N, вспомогательная цепь 1/2;
// двигатель U1 V1 W1, трансформатор 1U…/2U…, ПЧ L1…/U V W, лампа X1/X2, реле A1/A2, расцепитель C1/C2,
// контакт 13/14, 11/12 или 11/14/12 (правила — docs/terminal-numbering.md).
// top — выводы входа по фазам, bot — выхода; у источника нет входа, у нагрузки — выхода
// контакт реле на схеме управления (реле, подчинённое мастеру): первая цифра — номер контакта по порядку, b.place
const isContact = (b) => b.fam === "KA" && !!b.of;
const one = (b) => (b.attrs.PH === "1" ? ["L", "N"] : ["L1", "L2", "L3"]);
const CONTACT_TERMS = { NO: ["13", "14"], NC: ["11", "12"], CO: ["11", "14", "12"] };
function terms(b) {
  if (!isWhole(b.fam)) {
    const n = poles(b);
    // клемма: номер один, проводов два — сверху и снизу
    if (b.fam === "T0") return { top: cond(b).map((_, i) => String(i + 1)), bot: cond(b).map((_, i) => String(i + 1)) };
    const pole = (i, k) => (n === 4 && i === 3 ? "N" : n >= 3 ? `${2 * i + k}${k === 1 ? "L" : "T"}${i + 1}` : String(2 * i + k));
    const at = (k) => cond(b).map((_, i) => pole(i, k));
    return { top: at(1), bot: at(2) };
  }
  let c = CONTACT_TERMS[b.attrs.CONTACT];
  if (isContact(b)) {
    c = (c || CONTACT_TERMS.NO).map((s) => (b.place || 1) + s[1]);
    return { top: [c[0]], bot: [c[1]], nc: c[2] };
  }
  switch (b.fam) {
    case "MO": return { top: b.attrs.PH === "1" ? ["U1", "U2"] : ["U1", "V1", "W1"], bot: [] };
    case "LD": return { top: one(b), bot: [] };
    case "SRC": case "LINE": return { top: [], bot: b.attrs.PH === "1" ? one(b) : cond(b) };
    case "XF": return { top: ["1U", "1V", "1W"], bot: condOut(b).length === 2 ? ["2U", "2N"] : ["2U", "2V", "2W"] };
    case "VF": return { top: one(b), bot: ["U", "V", "W"] };
    case "LT": return { top: ["X1"], bot: ["X2"] };
    case "KA": return { top: ["A1"], bot: ["A2"] };
    case "SH": return { top: ["C1"], bot: ["C2"] };
    case "PW": return { top: ["L", "N"], bot: ["+", "−"] };
    default: return { top: [c ? c[0] : "1"], bot: [c ? c[1] : "2"], nc: c?.[2] };
  }
}

// у шины, провода и кабеля своих выводов нет
const NO_TERMS = ["PART", "BUS", "BB", "W0"];
const termKey = (n) => "TERM" + String(n).padStart(2, "0");
// выводы аппарата по порядку TERMnn: у полюса — вход и выход (TERM01 1L1, TERM02 2T1, TERM03 3L2…),
// у символа целиком — сначала входы, потом выходы; катушка контактора — после полюсов (A1, A2).
// side: top / bot — вход и выход фазы i, coil — вывод катушки, nc — НЗ-вывод переключающего контакта (слева от выхода)
export function termList(b) {
  if (NO_TERMS.includes(b.fam)) return [];
  const T = terms(b), out = [];
  const add = (side, i, def) => out.push({ key: termKey(out.length + 1), side, i, def });
  if (!isWhole(b.fam)) T.top.forEach((s, i) => (add("top", i, s), add("bot", i, T.bot[i])));
  else {
    T.top.forEach((s, i) => add("top", i, s));
    T.bot.forEach((s, i) => add("bot", i, s));
    if (T.nc) add("nc", 0, T.nc);
  }
  if (b.fam === "MS") ["A1", "A2"].forEach((s, i) => add("coil", i, s));
  return out;
}
export const termOf = (b, t) => (b.attrs[t.key] != null && b.attrs[t.key] !== "" ? String(b.attrs[t.key]) : t.def);
