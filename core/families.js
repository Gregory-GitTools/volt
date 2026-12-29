// Семейства блоков и зарезервированный перечень атрибутов.
// code — значение FAMILY в логике AutoCAD Electrical (CB, FU, DS, MS, OL, MO, XF, W0, T0…);
// где у AutoCAD Electrical своего кода нет (ввод, шина, АВР, нагрузка, ПЧ, автомат защиты двигателя MP) — свой короткий код.
// letter — буква обозначения по нашей практике (как в чертежах): контактор K, автоматы F, разъединитель Q, лампа H…
// kind: source — ввод, header — может стоять в заголовке слоя, load — потребитель, acc — аксессуар,
// ctl — аппарат цепей управления (пока ставится на поле как есть, в схему управления — следующим шагом),
// part — деталь без электрических параметров (кабельный ввод, торцевая пластина, упор): только вид, артикул, спецификация.
// chart — у блока есть время-токовая характеристика (галочка «на график»).

export const FAMILIES = {
  SRC: { ru: "Генератор", en: "Generator", letter: "G", kind: "source", on: ["TAG1", "DESC1", "UN", "IK"] },
  LINE: { ru: "Линия", en: "Line", letter: "W", kind: "source", on: ["TAG1", "DESC1", "UN", "IK"] },
  BUS: { ru: "Провод", en: "Wire", letter: "W", kind: "header", on: ["TAG1", "DESC1", "IN", "COLOR"] },
  BB: { ru: "Шина", en: "Busbar", letter: "W", kind: "header", on: ["TAG1", "DESC1", "IN", "POL", "NEUT", "PE", "COLOR"] },
  ATS: { ru: "АВР", en: "ATS", letter: "Q", kind: "header", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES"] },
  CB: { ru: "Автоматический выключатель", en: "Circuit breaker", letter: "F", chart: "cb", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "CURVE", "POLES", "ICU"] },
  MP: { ru: "Автомат защиты двигателя", en: "Motor protection breaker", letter: "F", chart: "ms", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "IR", "POLES"] },
  FU: { ru: "Предохранитель", en: "Fuse", letter: "F", chart: "fu", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES"] },
  DS: { ru: "Выключатель-разъединитель", en: "Switch disconnector", letter: "Q", kind: "header", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES"] },
  MS: { ru: "Пускатель (контактор)", en: "Motor starter (contactor)", letter: "K", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES", "UC"] },
  OL: { ru: "Тепловое реле", en: "Overload relay", letter: "F", chart: "ol", on: ["TAG1", "DESC1", "MFG", "CAT", "IR"] },
  VF: { ru: "Преобразователь частоты", en: "Frequency converter", letter: "T", on: ["TAG1", "DESC1", "MFG", "CAT", "P", "IN"] },
  XF: { ru: "Трансформатор", en: "Transformer", letter: "T", on: ["TAG1", "DESC1", "MFG", "CAT", "SN", "UN", "UK"] },
  W0: { ru: "Кабель", en: "Cable", letter: "W", kind: "header", on: ["TAG1", "CAT", "SEC", "LEN", "MAT", "COLOR"] },
  T0: { ru: "Клемма", en: "Terminal", letter: "X", kind: "header", on: ["TAG1", "MFG", "CAT", "SEC"] },
  MO: { ru: "Двигатель", en: "Motor", letter: "M", kind: "load", on: ["TAG1", "DESC1", "P", "UN", "COS", "EFF", "KI"] },
  LD: { ru: "Нагрузка", en: "Load", letter: "E", kind: "load", on: ["TAG1", "DESC1", "P", "UN", "PH", "COS"] },
  LT: { ru: "Сигнальная лампа", en: "Pilot light", letter: "H", kind: "ctl", on: ["TAG1", "DESC1", "MFG", "CAT", "UC", "SOCKET", "LED", "LCOLOR"] },
  PB: { ru: "Кнопка", en: "Pushbutton", letter: "S", kind: "ctl", on: ["TAG1", "DESC1", "MFG", "CAT", "CONTACT", "LCOLOR", "LED"] },
  ES: { ru: "Аварийный стоп", en: "Emergency stop", letter: "S", kind: "ctl", on: ["TAG1", "DESC1", "MFG", "CAT", "CONTACT"] },
  SS: { ru: "Переключатель", en: "Selector switch", letter: "S", kind: "ctl", on: ["TAG1", "DESC1", "MFG", "CAT", "CONTACT", "POS"] },
  KA: { ru: "Реле", en: "Relay", letter: "R", kind: "ctl", on: ["TAG1", "DESC1", "MFG", "CAT", "UC", "CONTACT"] },
  LS: { ru: "Концевой выключатель", en: "Limit switch", letter: "B", kind: "ctl", on: ["TAG1", "DESC1", "MFG", "CAT", "CONTACT"] },
  PW: { ru: "Блок питания", en: "Power supply", letter: "G", kind: "ctl", on: ["TAG1", "DESC1", "MFG", "CAT", "UN", "UC", "IN"] },
  AX: { ru: "Блок-контакт", en: "Auxiliary contact", letter: "B", kind: "acc", on: ["TAG1", "MFG", "CAT", "CONTACT"] },
  SX: { ru: "Сигнальный контакт", en: "Signal contact", letter: "B", kind: "acc", on: ["TAG1", "MFG", "CAT", "CONTACT"] },
  SH: { ru: "Расцепитель", en: "Release", letter: "B", kind: "acc", on: ["TAG1", "MFG", "CAT", "UC"] },
  PART: { ru: "Деталь", en: "Mechanical part", letter: "U", kind: "part", on: ["TAG1", "DESC1", "MFG", "CAT"] },
  DR: { ru: "Моторный привод", en: "Motor operator", letter: "M", kind: "acc", on: ["TAG1", "MFG", "CAT", "UC"] },
};

// порядок в перечне аппаратуры
export const CONTROL = ["PB", "ES", "SS", "LT", "KA", "LS", "PW"];
export const PALETTE = ["LINE", "SRC", "BUS", "ATS", "DS", "CB", "MP", "FU", "MS", "OL", "VF", "XF", "W0", "T0", "MO", "LD", ...CONTROL];
export const ACCESSORIES = ["AX", "SX", "SH", "DR"];
// семейство в карточке аппарата: всё из перечня и деталь (её на поле не ставят — она приходит из Layout чертежа)
export const FAM_CHOICE = [...PALETTE, "PART"];
// группы барабана аппаратуры — по образцу графического меню AutoCAD Electrical (IEC): кнопка группы раскрывает барабан левее
// «Точка» — то, что встаёт поверх точки или в её разрыв; вертикальные провода это не меняет
export const GROUPS = [
  { key: "point", icon: "BB", point: true, items: ["T0", "BB", "ATS", "CB", "DS"] },
  { key: "sources", icon: "SOURCES", items: ["LINE", "SRC"] },
  { key: "switches", icon: "CB", items: ["CB", "MP", "DS"] },
  { key: "fusesXf", icon: "FU", items: ["FU", "XF", "PW"] },
  { key: "motorCtl", icon: "MO", items: ["MO", "MS", "OL", "VF"] },
  { key: "terminals", icon: "T0", items: ["T0", "W0", "BUS"] },
  { key: "ctlDev", icon: "PB", items: CONTROL },
  { key: "accGroup", icon: "AX", items: ["AX", "SX", "SH", "DR"] },
];
// семейства, которые могут быть заголовком слоя (горизонтальным соединением)
// третий уровень барабана — исполнения аппарата, как «1-, 2-, 3-полюсный» в меню AutoCAD Electrical;
// исполнение — это готовые значения атрибутов, семейство то же
const poles = (...n) => n.map((v) => ({ key: "poles" + v, attrs: { POLES: v } }));
export const LAMP_COLORS = ["WHITE", "RED", "GREEN", "YELLOW", "BLUE", "ORANGE"];
const contacts = ["NO", "NC", "CO"].map((v) => ({ key: "contact" + v, attrs: { CONTACT: v } }));
export const VARIANTS = {
  CB: poles("1", "2", "3", "4"),
  DS: poles("1", "2", "3", "4"),
  FU: poles("1", "2", "3"),
  ATS: poles("3", "4"),
  MS: poles("3", "4"),
  AX: contacts,
  SX: contacts,
  LD: [{ key: "ph3", attrs: { PH: "3" } }, { key: "ph1", attrs: { PH: "1" } }],
  // лампа одна, меняется цвет линзы; напряжение, патрон и LED — в карточке
  LT: LAMP_COLORS.map((v) => ({ key: "color" + v, attrs: { LCOLOR: v } })),
  PB: [
    { key: "pbStart", attrs: { CONTACT: "NO", LCOLOR: "GREEN", LED: "NO" } },
    { key: "pbStop", attrs: { CONTACT: "NC", LCOLOR: "RED", LED: "NO" } },
    { key: "pbLit", attrs: { CONTACT: "NO", LCOLOR: "GREEN", LED: "YES", UC: "24 DC" } },
  ],
  SS: [{ key: "pos2", attrs: { POS: "2" } }, { key: "pos3", attrs: { POS: "3" } }],
  LS: contacts.slice(0, 2),
};

export const HEADER_FAMILIES = ["BUS", "BB", "ATS", "DS", "W0", "T0", "CB", "FU"];
// секционные аппараты — встают в разрыв точки
export const TIE_FAMILIES = ["ATS", "DS", "CB"];

// Зарезервированный перечень атрибутов — постоянный порядок в карточке блока.
// ace — имя атрибута AutoCAD Electrical, если оно есть (RATING1 и т. п. назначаются при выгрузке в DXF)
export const ATTRS = [
  { key: "TAG1", ace: "TAG1", ru: "Обозначение", en: "Tag", type: "text" },
  { key: "INST", ace: "INST", ru: "Установка =", en: "Installation =", type: "text" },
  { key: "LOC", ace: "LOC", ru: "Место +", en: "Location +", type: "text" },
  { key: "DESC1", ace: "DESC1", ru: "Описание 1", en: "Description 1", type: "text" },
  { key: "DESC2", ace: "DESC2", ru: "Описание 2", en: "Description 2", type: "text" },
  { key: "DESC3", ace: "DESC3", ru: "Описание 3", en: "Description 3", type: "text" },
  { key: "MFG", ace: "MFG", ru: "Производитель", en: "Manufacturer", type: "text" },
  { key: "CAT", ace: "CAT", ru: "Артикул", en: "Catalog no.", type: "text" },
  { key: "CATDESC", ace: "CATDESC", ru: "Описание артикула", en: "Catalog description", type: "text" },
  { key: "ASSYCODE", ace: "ASSYCODE", ru: "Код сборки", en: "Assembly code", type: "text" },
  { key: "UN", ru: "Напряжение", en: "Voltage", unit: "В", type: "num" },
  { key: "PH", ru: "Фазы", en: "Phases", type: "sel", opts: ["3", "1"] },
  { key: "IN", ace: "RATING1", ru: "Номинальный ток", en: "Rated current", unit: "А", type: "num" },
  { key: "IR", ru: "Уставка", en: "Setting", unit: "А", type: "num" },
  { key: "CURVE", ru: "Характеристика", en: "Curve", type: "sel", opts: ["B", "C", "D"] },
  { key: "POLES", ru: "Полюсы", en: "Poles", type: "sel", opts: ["3", "1", "2", "4"] },
  { key: "ICU", ru: "Отключающая способность", en: "Breaking capacity", unit: "кА", type: "num" },
  { key: "IK", ru: "Ток КЗ на вводе", en: "Short-circuit current", unit: "кА", type: "num" },
  { key: "SN", ru: "Мощность", en: "Rated power", unit: "кВА", type: "num" },
  { key: "UK", ru: "Напряжение КЗ", en: "Impedance voltage", unit: "%", type: "num" },
  { key: "P", ru: "Мощность", en: "Power", unit: "кВт", type: "num" },
  { key: "COS", ru: "cos φ", en: "cos φ", type: "num" },
  { key: "EFF", ru: "КПД", en: "Efficiency", type: "num" },
  { key: "KS", ru: "Коэффициент спроса", en: "Demand factor", type: "num" },
  { key: "KI", ru: "Пусковой ток Iп/Iн", en: "Starting current Is/In", type: "num" },
  { key: "UC", ru: "Напряжение управления", en: "Control voltage", unit: "В", type: "text" },
  { key: "SOCKET", ru: "Патрон", en: "Socket", type: "sel", opts: ["INT", "BA9S"], say: "socket" },
  { key: "LED", ru: "Светодиод", en: "LED", type: "sel", opts: ["YES", "NO"], say: "yn" },
  { key: "POL", ru: "Полярность", en: "Phases", type: "sel", opts: ["1", "2", "3"], say: "pol" },
  { key: "NEUT", ru: "N", en: "N", type: "sel", opts: ["YES", "NO"], say: "yn" },
  { key: "PE", ru: "PE", en: "PE", type: "sel", opts: ["YES", "NO"], say: "yn" },
  { key: "LCOLOR", ru: "Цвет линзы", en: "Lens colour", type: "sel", opts: LAMP_COLORS, say: "color" },
  { key: "POS", ru: "Положений", en: "Positions", type: "sel", opts: ["2", "3"] },
  { key: "CONTACT", ace: "CONTACT", ru: "Контакт", en: "Contact", type: "sel", opts: ["NO", "NC", "CO"] },
  { key: "WIRENO", ace: "WIRENO", ru: "Номер провода", en: "Wire number", type: "text" },
  { key: "SEC", ru: "Сечение", en: "Cross-section", unit: "мм²", type: "text" },
  { key: "LEN", ru: "Длина", en: "Length", unit: "м", type: "num" },
  { key: "MAT", ru: "Материал", en: "Material", type: "sel", opts: ["Cu", "Al"] },
  { key: "COLOR", ru: "Цвет", en: "Colour", type: "color" },
];

// значения по умолчанию для нового блока
export const DEFAULTS = {
  SRC: { UN: 400, IK: 10 },
  LINE: { UN: 400, IK: 10 },
  BUS: { IN: 250 },
  BB: { IN: 250, POL: "3", NEUT: "YES", PE: "YES" },
  CB: { IN: 16, CURVE: "C", POLES: "3", ICU: 10 },
  MP: { IN: 10, IR: 8, POLES: "3" },
  FU: { IN: 16, POLES: "3" },
  DS: { IN: 63, POLES: "3" },
  ATS: { IN: 100, POLES: "4" },
  MS: { IN: 18, POLES: "3", UC: "230 AC" },
  OL: { IR: 8 },
  VF: { P: 4, IN: 9 },
  XF: { SN: 630, UN: 400, UK: 6 },
  W0: { SEC: "5x6", LEN: 20, MAT: "Cu" },
  T0: { SEC: "6" },
  MO: { P: 4, UN: 400, COS: 0.82, EFF: 0.87, KI: 7 },
  LD: { P: 3, UN: 400, PH: "3", COS: 0.95 },
  LT: { UC: "24 DC", SOCKET: "INT", LED: "YES", LCOLOR: "WHITE" },
  PB: { CONTACT: "NO", LCOLOR: "GREEN", LED: "NO" },
  ES: { CONTACT: "NC" },
  SS: { CONTACT: "NO", POS: "2" },
  KA: { UC: "24 DC", CONTACT: "CO" },
  LS: { CONTACT: "NC" },
  PW: { UN: 230, UC: "24 DC", IN: 2.5 },
  AX: { CONTACT: "NO" },
  SX: { CONTACT: "NO" },
  SH: { UC: "230 AC" },
  DR: { UC: "230 AC" },
};

export const famName = (code, lang) => FAMILIES[code]?.[lang] || FAMILIES[code]?.ru || code;
export const attrName = (a, lang) => a[lang] || a.ru;

// виден ли атрибут на схеме: своё решение пользователя — b.vis[key]; иначе по умолчанию — как на нашем чертеже:
// обозначение, установка и место, описания, производитель и артикул, основной параметр и все выводы
const SHOWN = ["TAG1", "INST", "LOC", "DESC1", "DESC2", "DESC3", "MFG", "CAT"];
export function mainRating(b) {
  const a = b.attrs, has = (k) => a[k] != null && a[k] !== "";
  if (FAMILIES[b.fam]?.kind === "ctl") return ["UC", "LCOLOR", "CONTACT"].filter(has);
  const k = ["IR", "IN", "P", "SN", "SEC", "UN"].find(has);
  if (!k) return [];
  return k === "IN" && FAMILIES[b.fam]?.chart === "cb" && has("CURVE") ? ["IN", "CURVE"] : [k];
}
export function shown(b, key) {
  if (b.vis && key in b.vis) return !!b.vis[key];
  return key.startsWith("TERM") || SHOWN.includes(key) || mainRating(b).includes(key);
}
