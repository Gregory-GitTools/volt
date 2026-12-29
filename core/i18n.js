// Язык интерфейса. Русский — основной; English — для заказчиков; Eesti — позже.
const DICT = {
  ru: {
    search: "Поиск проекта", parts: "Аппаратура", point: "Точка", sources: "Источник", switches: "Выключатель", fusesXf: "Предохранитель, трансформатор, блок питания", motorCtl: "Управление двигателем", ctlDev: "Управление и сигнализация", colorWHITE: "Белая", colorRED: "Красная", colorGREEN: "Зелёная", colorYELLOW: "Жёлтая", colorBLUE: "Синяя", colorORANGE: "Оранжевая", socketINT: "Встроенный", socketBA9S: "BA9s", ynYES: "Да", ynNO: "Нет", pbStart: "Пуск", pbStop: "Стоп", pbLit: "С подсветкой", pos2: "2 положения", pos3: "3 положения", poles1: "1-полюсный", poles2: "2-полюсный", poles3: "3-полюсный", poles4: "4-полюсный", contactNO: "Замыкающий", contactNC: "Размыкающий", contactCO: "Переключающий", ph3: "Трёхфазная", ph1: "Однофазная", terminals: "Клемма и соединитель", accGroup: "Аксессуар", ptT0: "Клемма", ptBB: "Шина", ptATS: "АВР", ptCB: "Автомат", ptDS: "Разъединитель", pol1: "1 фаза", pol2: "2 фазы", pol3: "3 фазы", pointOnly: "Выделите линию точки или место между участками", tieOnly: "В разрыв точки — шина, провод, АВР, разъединитель или автомат", calc: "Калькулятор", line: "Линейная схема", principal: "Принципиальная схема", viewLine: "Линейная", viewPrincipal: "Принципиальная", wire: "Провод", shown: "Виден на схеме", terminal: "Вывод",
    control: "Схема управления", plc: "Логика PLC", chart: "График", settings: "Настройки", soon: "В разработке",
    phoneOnly: "На телефоне — только калькулятор и настройки", newProject: "Проект", projects: "Проекты", field: "Поле", foldAll: "Свернуть", unfoldAll: "Развернуть", customField: "Своё поле", customer: "Заказчик", customerAddr: "Адрес заказчика", customerContact: "Контакты заказчика", contractor: "Подрядчик", contractorAddr: "Адрес подрядчика", contractorContact: "Контакты подрядчика", siteAddr: "Адрес объекта", noProjects: "Проектов нет",
    projectFile: "Файл проекта", withSource: "Сохранять с исходным чертежом", sourceWarn: "Проект сохраняется вместе с исходным чертежом — файл станет больше, примерно на", mb: "МБ", kb: "КБ",
    share: "Поделиться", install: "Установить", language: "Язык интерфейса", panel: "Панель параметров",
    project: "Проект", number: "Номер", name: "Название", export: "Экспорт в файл", import: "Импорт из файла",
    delete: "Удалить", layer: "Точка", layerName: "Название точки", view: "Вид", collapsed: "Свернуть", small: "Мелко", large: "Крупно", inputs: "Источник",
    addAbove: "Добавить точку выше", addBelow: "Добавить точку ниже", removeLayer: "Удалить точку", connections: "Подключений",
    header: "Заголовок точки", conn: "Соединение", bus: "Общее (шина)", direct: "Отдельное", split: "Разделить у столбца",
    withTie: "через аппарат", merge: "Объединить с соседним", family: "Семейство", master: "Мастер", masterOf: "Подчинён",
    none: "—", onChart: "На графике", active: "Атрибуты", inactive: "Добавить атрибут", custom: "Свой атрибут", accessories: "Аксессуары",
    add: "Добавить", load: "Нагрузка", loadTable: "Нагрузки точки", tag: "Обозн.", nothing: "Ничего не выбрано",
    current: "Ток", calcCurrent: "Iрасч", rated: "Iном", over: "Перегрузка", notConnected: "Не подключён",
    noCurves: "Отметьте «На графике» у аппаратов с характеристикой", instant: "мгновенно", noTrip: "не срабатывает",
    cell: "Пустая клетка — выберите аппарат в перечне", customName: "Название атрибута", chartNote: "Стандартные полосы B, C, D по IEC 60898-1: по номиналу и букве, без данных изготовителя",
    color: "Цвет", hidePanel: "Скрыть панель", showPanel: "Показать панель", columns: "столбцов",
    tie: "Секционный аппарат", segments: "Участки заголовка", cols: "Столбцы", total: "Итого", removeBlock: "Удалить блок",
    copied: "Ссылка скопирована", confirmDelete: "Удалить проект с этого устройства?", importFail: "Файл не похож на проект Volt",
    blocks: "блоков", close: "Закрыть", off: "Выключить", power: "Мощность", cursor: "Курсор", time: "Время",
    mismatch: "Несовпадения", undrawn: "Не нарисованы", goneInCalc: "удалён в калькуляторе", extraLink: "связи нет в калькуляторе",
    missingLink: "связь не проведена", unplace: "Убрать со схемы", drawLink: "Провести", drawIt: "Нарисовать", drawAll: "Нарисовать все",
    redrawSheet: "Перерисовать из калькулятора", confirmRedraw: "Расставить схему заново по калькулятору? Своя расстановка и связи пропадут.",
    controlOnly: "На схему управления ставятся аппараты управления", powerOnly: "Аппараты управления — на схеме управления",
    notInCalc: "нет в калькуляторе", components: "Компоненты", compFind: "Найти аппарат", storeFull: "В хранилище браузера нет места — изменения не сохранены. Удалите ненужные проекты",
    pm: "Диспетчер проектов", props: "Свойства", pmOpen: "Открыть", pmNew: "Создать", pmSave: "Сохранить", pmMerge: "Добавить (совместить)",
    catalog: "База аппаратов", catalogEmpty: "Нет записей", catalogFind: "Поиск в базе",
    allFams: "Все категории", colTable: "Категория", colType: "Тип", colFam: "Класс Volt", colMfg: "Изготовитель", colCat: "Каталожный номер", colDesc: "Описание", colRate: "Номинальное значение", colParams: "Параметры", colSize: "Ш×В×Г, мм", colLook: "Вид",
    libAdd: "Новая запись", libFromProjects: "Перенести из проектов", libFromSpec: "Из спецификации (Excel, CSV)", libApply: "Вписать в аппарат",
    libFolder: "Папка библиотеки на диске", libFolderAsk: "Папка библиотеки: нажмите, чтобы разрешить доступ", libFolderOn: "Папка библиотеки", libNoFolder: "Этот браузер не умеет работать с папками — база хранится только в нём",
    libAdded: "Добавлено записей", libNone: "Нового нет", libXls: "Старый формат .xls не читается — сохраните как .xlsx или .csv", libNoHeads: "Не нашёл столбец артикула",
    libDelete: "Удалить запись", look: "Внешний вид", lookProject: "Layout проекта", lookBase: "База", mm: "мм", lookNone: "Нет — появится после импорта Layout или из базы",
    importDxf: "Импорт DXF", dxfFail: "Не удалось прочитать DXF", dxfDone: "Чертёж импортирован", dxfSheets: "листов", dxfBlocks: "аппаратов", dxfLooks: "внешних видов", dxfBase: "новых в базе", dxfChain: "в калькуляторе", openView: "Открыть вид", zHand: "Рука", zExtents: "Показать до границ", zWindow: "Показать рамкой", zPrev: "Показать предыдущий", zRealtime: "Показать в реальном времени", zAll: "Показать все", zDynamic: "Показать в динамике", zScale: "Показать с заданием масштаба", zCenter: "Показать с заданием центра", zObject: "Показать объект", popupBlocked: "Браузер не дал открыть окно — разрешите всплывающие окна для Volt", merged: "Проект добавлен справа",
    marking: "Маркировка", mkFind: "Поиск бирки", mkAdd: "Добавить бирку", mkCopy: "Дублировать бирку", mkFree: "Без проверки", mkFreeRow: "без проверки", mkKeep: "Оставить так", mkPicked: "Выделено", mkAll: "Выделить всё, что видно", mkDashOn: "Добавить дефис", mkDashOff: "Убрать дефис", mkBreak: "Перенос", mkAfter: "после знака", mkBefore: "перед знаком", mkSign: "Буква или знак, по которому делится бирка", mkTwo: "В две строки", mkOneRow: "В одну строку", mkNoSign: "Нет такого знака, бирок", mkDelete: "Удалить бирку", mkUp: "Выше", mkDown: "Ниже", mkCollect: "Собрать из аппаратов проекта", mkAdded: "Добавлено бирок", mkEach: "Бирка на каждый провод", mkExport: "Экспорт .xls", mkOk: "Проверено", mkMark: "Маркировка", mkN: "Кол.", mkNFull: "Проводов в точке", mkCheck: "Проверка", mkNoneOk: "Нет проверенных бирок — в файл идут только они", mkDevice: "Аппарат", mkNoPlace: "вывод не найден", mkPlace: "Ссылка", mkNote: "Уточнение", mkEmptyList: "Бирок нет", mkChecked: "Проверено", mkLabels: "Бирок в файле", mkErrors: "Ошибки", mkDoubles: "Повторы", mkNotes: "Уточнения", mkMerge: "Объединить", mkBad: "Ошибок и повторов", mkAnyway: "Всё равно экспортировать?", mkSaved: "Сохранено бирок", mkEmpty: "пустая бирка", mkLetters: "нелатинские знаки в обозначении", mkForm: "не по форме аппарат:вывод", mkNoDevice: "такого аппарата нет в проекте", mkNoTerm: "номер вывода не указан", mkWires: "столько проводов в точке, столько нужно и бирок", mkDouble: "одинаковые бирки", mkTagDouble: "одно обозначение у разных аппаратов", mkNoMarks: "аппарат без бирок", mkNoWire: "на схеме к выводу провод не проведён", mkOtherN: "число проводов не как на схеме", mkNoLabel: "провод на схеме есть, бирки нет",
    lines: "Линии", lnNumber: "Пронумеровать", lnNumbered: "Пронумеровано проводов", lnHint: "Тяните от вывода к выводу или нажмите один, потом другой", lnExists: "Эти выводы уже соединены", lnRemove: "Удалить провод", lnOpen: "Выводы без провода", lnClash: "Номера проводов", lnSameNo: "один номер у разных цепей", lnManyNo: "разные номера у одной цепи", symbol: "Символ", symUsual: "Обычный", symNone: "Описаний блоков нет — подключите папку каталога в базе аппаратов", addContact: "Добавить контакт", noNumber: "без номера",
  },
  en: {
    search: "Search project", parts: "Equipment", point: "Point", sources: "Source", switches: "Switch", fusesXf: "Fuse and transformer", motorCtl: "Motor control", ctlDev: "Control and signalling", colorWHITE: "White", colorRED: "Red", colorGREEN: "Green", colorYELLOW: "Yellow", colorBLUE: "Blue", colorORANGE: "Orange", socketINT: "Integrated", socketBA9S: "BA9s", ynYES: "Yes", ynNO: "No", pbStart: "Start", pbStop: "Stop", pbLit: "Illuminated", pos2: "2 positions", pos3: "3 positions", poles1: "1-pole", poles2: "2-pole", poles3: "3-pole", poles4: "4-pole", contactNO: "Normally open", contactNC: "Normally closed", contactCO: "Changeover", ph3: "Three-phase", ph1: "Single-phase", terminals: "Terminal and connector", accGroup: "Accessory", ptT0: "Terminal", ptBB: "Busbar", ptATS: "ATS", ptCB: "Breaker", ptDS: "Disconnector", pol1: "1 phase", pol2: "2 phases", pol3: "3 phases", pointOnly: "Select a point line or a gap between sections", tieOnly: "A point gap takes a busbar, wire, ATS, disconnector or breaker", calc: "Calculator", line: "Single-line diagram", principal: "Schematic", viewLine: "Single-line", viewPrincipal: "Schematic", wire: "Wire", shown: "Visible on the drawing", terminal: "Terminal",
    control: "Control circuit", plc: "PLC logic", chart: "Chart", settings: "Settings", soon: "In development",
    phoneOnly: "On phone: calculator and settings only", newProject: "Project", projects: "Projects", field: "Field", foldAll: "Collapse", unfoldAll: "Expand", customField: "Custom field", customer: "Customer", customerAddr: "Customer address", customerContact: "Customer contacts", contractor: "Contractor", contractorAddr: "Contractor address", contractorContact: "Contractor contacts", siteAddr: "Site address", noProjects: "No projects",
    projectFile: "Project file", withSource: "Save with the source drawing", sourceWarn: "The project is saved together with the source drawing — the file grows by about", mb: "MB", kb: "KB",
    share: "Share", install: "Install", language: "Interface language", panel: "Properties panel",
    project: "Project", number: "Number", name: "Name", export: "Export to file", import: "Import from file",
    delete: "Delete", layer: "Point", layerName: "Point name", view: "View", collapsed: "Collapse", small: "Compact", large: "Detailed", inputs: "Source",
    addAbove: "Add point above", addBelow: "Add point below", removeLayer: "Delete point", connections: "Connections",
    header: "Point header", conn: "Connection", bus: "Common (busbar)", direct: "Separate", split: "Split at column",
    withTie: "via device", merge: "Merge with next", family: "Family", master: "Master", masterOf: "Child of",
    none: "—", onChart: "On chart", active: "Attributes", inactive: "Add attribute", custom: "Custom attribute", accessories: "Accessories",
    add: "Add", load: "Load", loadTable: "Point loads", tag: "Tag", nothing: "Nothing selected",
    current: "Current", calcCurrent: "Icalc", rated: "In", over: "Overload", notConnected: "Not connected",
    noCurves: "Tick “On chart” on devices with a characteristic", instant: "instant", noTrip: "no trip",
    cell: "Empty cell — pick a device in the equipment list", customName: "Attribute name", chartNote: "Standard B, C, D bands per IEC 60898-1: by rating and letter, no manufacturer data",
    color: "Colour", hidePanel: "Hide panel", showPanel: "Show panel", columns: "columns",
    tie: "Bus coupler", segments: "Header sections", cols: "Columns", total: "Total", removeBlock: "Delete block",
    copied: "Link copied", confirmDelete: "Delete the project from this device?", importFail: "Not a Volt project file",
    blocks: "blocks", close: "Close", off: "Turn off", power: "Power", cursor: "Cursor", time: "Time",
    mismatch: "Mismatches", undrawn: "Not drawn", goneInCalc: "deleted in calculator", extraLink: "no such link in calculator",
    missingLink: "link not drawn", unplace: "Remove from diagram", drawLink: "Draw", drawIt: "Draw", drawAll: "Draw all",
    redrawSheet: "Redraw from calculator", confirmRedraw: "Lay out the diagram again from the calculator? Your layout and links will be lost.",
    controlOnly: "The control circuit takes control devices", powerOnly: "Control devices go to the control circuit",
    notInCalc: "not in calculator", components: "Components", compFind: "Find a device", storeFull: "Browser storage is full — changes are not saved. Delete projects you do not need",
    pm: "Project manager", props: "Properties", pmOpen: "Open", pmNew: "New", pmSave: "Save", pmMerge: "Add (merge)",
    allFams: "All categories", colTable: "Category", colType: "Type", colFam: "Volt class", colMfg: "Manufacturer", colCat: "Catalog", colDesc: "Description", colRate: "Rating", colParams: "Parameters", colSize: "W×H×D, mm", colLook: "Look",
    libAdd: "New record", libFromProjects: "Take from projects", libFromSpec: "From specification (Excel, CSV)", libApply: "Apply to the device",
    libFolder: "Library folder on disk", libFolderAsk: "Library folder: click to allow access", libFolderOn: "Library folder", libNoFolder: "This browser can't use folders — the database stays in the browser",
    libAdded: "Records added", libNone: "Nothing new", libXls: "Old .xls can't be read — save as .xlsx or .csv", libNoHeads: "No catalog column found",
    libDelete: "Delete record", look: "Appearance", lookProject: "Project layout", lookBase: "Database", mm: "mm", lookNone: "None — comes from an imported layout or the database",
    importDxf: "Import DXF", dxfFail: "Could not read the DXF", dxfDone: "Drawing imported", dxfSheets: "sheets", dxfBlocks: "devices", dxfLooks: "appearances", dxfBase: "new in the library", dxfChain: "in the calculator",
    catalog: "Device database", catalogEmpty: "No entries", catalogFind: "Search the database", openView: "Open view", zHand: "Pan", zExtents: "Zoom extents", zWindow: "Zoom window", zPrev: "Zoom previous", zRealtime: "Zoom realtime", zAll: "Zoom all", zDynamic: "Zoom dynamic", zScale: "Zoom scale", zCenter: "Zoom center", zObject: "Zoom object", popupBlocked: "The browser blocked the window — allow pop-ups for Volt", merged: "Project added on the right",
    marking: "Wire marking", mkFind: "Find a label", mkAdd: "Add label", mkCopy: "Duplicate label", mkFree: "Do not check", mkFreeRow: "not checked", mkKeep: "Keep as is", mkPicked: "Selected", mkAll: "Select all shown", mkDashOn: "Add dash", mkDashOff: "Remove dash", mkBreak: "Break", mkAfter: "after", mkBefore: "before", mkSign: "Letter or sign to split the label at", mkTwo: "Two lines", mkOneRow: "One line", mkNoSign: "Sign not found, labels", mkDelete: "Delete label", mkUp: "Move up", mkDown: "Move down", mkCollect: "Collect from project devices", mkAdded: "Labels added", mkEach: "One label per wire", mkExport: "Export .xls", mkOk: "Checked", mkMark: "Label", mkN: "Qty", mkNFull: "Wires at the point", mkCheck: "Check", mkNoneOk: "No checked labels — only checked ones are exported", mkDevice: "Device", mkNoPlace: "terminal not found", mkPlace: "Link", mkNote: "Remark", mkEmptyList: "No labels", mkChecked: "Checked", mkLabels: "Labels in file", mkErrors: "Errors", mkDoubles: "Duplicates", mkNotes: "To clarify", mkMerge: "Merge", mkBad: "Errors and duplicates", mkAnyway: "Export anyway?", mkSaved: "Labels saved", mkEmpty: "empty label", mkLetters: "non-Latin characters", mkForm: "not in the form device:terminal", mkNoDevice: "no such device in the project", mkNoTerm: "no terminal number", mkWires: "that many wires at the point, that many labels needed", mkDouble: "identical labels", mkTagDouble: "same tag on different devices", mkNoMarks: "device without labels", mkNoWire: "no wire drawn to this terminal", mkOtherN: "wire count differs from the diagram", mkNoLabel: "wire drawn, no label",
    lines: "Lines", lnNumber: "Number wires", lnNumbered: "Wires numbered", lnHint: "Drag from terminal to terminal, or click one and then the other", lnExists: "These terminals are already connected", lnRemove: "Delete wire", lnOpen: "Terminals without a wire", lnClash: "Wire numbers", lnSameNo: "one number on different circuits", lnManyNo: "different numbers on one circuit", symbol: "Symbol", symUsual: "Default", symNone: "No block descriptions — connect the catalog folder in the device database", addContact: "Add contact", noNumber: "no number",
  },
};

export const LANGS = [["ru", "Русский"], ["en", "English"], ["et", "Eesti"]];
export const READY = new Set(["ru", "en"]);
let lang = localStorage.getItem("volt.lang") || "ru";
if (!READY.has(lang)) lang = "ru";

export const getLang = () => lang;
export function setLang(l) {
  if (!READY.has(l)) return;
  lang = l;
  localStorage.setItem("volt.lang", l);
  document.documentElement.lang = l;
}
export const t = (k) => DICT[lang][k] ?? DICT.ru[k] ?? k;
