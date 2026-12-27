// Семейства блоков и зарезервированный перечень атрибутов.
// code — значение FAMILY в логике AutoCAD Electrical (CB, FU, DS, CR, OL, MO, XF, W0, T0…);
// где у AutoCAD Electrical своего кода нет (ввод, шина, АВР, нагрузка, ПЧ) — свой короткий код.
// letter — буква класса по IEC 81346-2 для обозначения (Q1, K1, M1…).
// kind: source — ввод, header — может стоять в заголовке слоя, load — потребитель, acc — аксессуар.
// chart — у блока есть время-токовая характеристика (галочка «на график»).

export const FAMILIES = {
  SRC: { ru: "Генератор", en: "Generator", letter: "G", kind: "source", on: ["TAG1", "DESC1", "UN", "IK"] },
  LINE: { ru: "Линия", en: "Line", letter: "W", kind: "source", on: ["TAG1", "DESC1", "UN", "IK"] },
  BUS: { ru: "Провод", en: "Wire", letter: "W", kind: "header", on: ["TAG1", "DESC1", "IN", "COLOR"] },
  ATS: { ru: "АВР", en: "ATS", letter: "Q", kind: "header", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES"] },
  CB: { ru: "Автоматический выключатель", en: "Circuit breaker", letter: "Q", chart: "cb", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "CURVE", "POLES", "ICU"] },
  MS: { ru: "Автомат защиты двигателя", en: "Motor protection breaker", letter: "Q", chart: "ms", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "IR", "POLES"] },
  FU: { ru: "Предохранитель", en: "Fuse", letter: "F", chart: "fu", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES"] },
  DS: { ru: "Выключатель-разъединитель", en: "Switch disconnector", letter: "Q", kind: "header", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES"] },
  CR: { ru: "Контактор", en: "Contactor", letter: "Q", on: ["TAG1", "DESC1", "MFG", "CAT", "IN", "POLES", "UC"] },
  OL: { ru: "Тепловое реле", en: "Overload relay", letter: "F", chart: "ol", on: ["TAG1", "DESC1", "MFG", "CAT", "IR"] },
  VF: { ru: "Преобразователь частоты", en: "Frequency converter", letter: "T", on: ["TAG1", "DESC1", "MFG", "CAT", "P", "IN"] },
  XF: { ru: "Трансформатор", en: "Transformer", letter: "T", on: ["TAG1", "DESC1", "MFG", "CAT", "SN", "UN", "UK"] },
  W0: { ru: "Кабель", en: "Cable", letter: "W", kind: "header", on: ["TAG1", "CAT", "SEC", "LEN", "MAT", "COLOR"] },
  T0: { ru: "Клеммы", en: "Terminals", letter: "X", kind: "header", on: ["TAG1", "MFG", "CAT", "SEC"] },
  MO: { ru: "Двигатель", en: "Motor", letter: "M", kind: "load", on: ["TAG1", "DESC1", "P", "UN", "COS", "EFF", "KI"] },
  LD: { ru: "Нагрузка", en: "Load", letter: "E", kind: "load", on: ["TAG1", "DESC1", "P", "UN", "PH", "COS"] },
  AX: { ru: "Блок-контакт", en: "Auxiliary contact", letter: "B", kind: "acc", on: ["TAG1", "MFG", "CAT", "CONTACT"] },
  SX: { ru: "Сигнальный контакт", en: "Signal contact", letter: "B", kind: "acc", on: ["TAG1", "MFG", "CAT", "CONTACT"] },
  SH: { ru: "Расцепитель", en: "Release", letter: "B", kind: "acc", on: ["TAG1", "MFG", "CAT", "UC"] },
  DR: { ru: "Моторный привод", en: "Motor operator", letter: "M", kind: "acc", on: ["TAG1", "MFG", "CAT", "UC"] },
};

// порядок в перечне аппаратуры
export const PALETTE = ["LINE", "SRC", "BUS", "ATS", "DS", "CB", "MS", "FU", "CR", "OL", "VF", "XF", "W0", "T0", "MO", "LD"];
export const ACCESSORIES = ["AX", "SX", "SH", "DR"];
// группы барабана аппаратуры — по образцу графического меню AutoCAD Electrical (IEC): кнопка группы раскрывает барабан левее
export const GROUPS = [
  { key: "sources", icon: "SOURCES", items: ["LINE", "SRC"] },
  { key: "switches", icon: "CB", items: ["CB", "MS", "DS", "ATS"] },
  { key: "fusesXf", icon: "FU", items: ["FU", "XF"] },
  { key: "motorCtl", icon: "MO", items: ["MO", "CR", "OL", "VF"] },
  { key: "terminals", icon: "T0", items: ["T0", "W0", "BUS"] },
  { key: "accessories", icon: "AX", items: ["AX", "SX", "SH", "DR"] },
];
// семейства, которые могут быть заголовком слоя (горизонтальным соединением)
// третий уровень барабана — исполнения аппарата, как «1-, 2-, 3-полюсный» в меню AutoCAD Electrical;
// исполнение — это готовые значения атрибутов, семейство то же
const poles = (...n) => n.map((v) => ({ key: "poles" + v, attrs: { POLES: v } }));
const contacts = ["NO", "NC", "CO"].map((v) => ({ key: "contact" + v, attrs: { CONTACT: v } }));
export const VARIANTS = {
  CB: poles("1", "2", "3", "4"),
  DS: poles("1", "2", "3", "4"),
  FU: poles("1", "2", "3"),
  ATS: poles("3", "4"),
  CR: poles("3", "4"),
  AX: contacts,
  SX: contacts,
  LD: [{ key: "ph3", attrs: { PH: "3" } }, { key: "ph1", attrs: { PH: "1" } }],
};

export const HEADER_FAMILIES = ["BUS", "ATS", "DS", "W0", "T0", "CB", "FU"];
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
  { key: "CONTACT", ace: "CONTACT", ru: "Контакт", en: "Contact", type: "sel", opts: ["NO", "NC", "CO"] },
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
  CB: { IN: 16, CURVE: "C", POLES: "3", ICU: 10 },
  MS: { IN: 10, IR: 8, POLES: "3" },
  FU: { IN: 16, POLES: "3" },
  DS: { IN: 63, POLES: "3" },
  ATS: { IN: 100, POLES: "4" },
  CR: { IN: 18, POLES: "3", UC: "230 AC" },
  OL: { IR: 8 },
  VF: { P: 4, IN: 9 },
  XF: { SN: 630, UN: 400, UK: 6 },
  W0: { SEC: "5x6", LEN: 20, MAT: "Cu" },
  T0: { SEC: "6" },
  MO: { P: 4, UN: 400, COS: 0.82, EFF: 0.87, KI: 7 },
  LD: { P: 3, UN: 400, PH: "3", COS: 0.95 },
  AX: { CONTACT: "NO" },
  SX: { CONTACT: "NO" },
  SH: { UC: "230 AC" },
  DR: { UC: "230 AC" },
};

export const famName = (code, lang) => FAMILIES[code]?.[lang] || FAMILIES[code]?.ru || code;
export const attrName = (a, lang) => a[lang] || a.ru;
