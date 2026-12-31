// Библиотека: слева книги по папкам (группа — путь к папке) и стандарты, справа оглавление книги, карточка
// стандарта или найденное. У каждой половины свой поиск, граница между ними двигается.
// Двойное нажатие на книгу, нажатие на строку оглавления, ссылку или найденное открывает книгу: свой вьювер
// (viewer/) встроен в это же окно; кнопкой — отдельным окном без адресной строки.
import { t, getLang } from "../core/i18n.js";
import { UI } from "../core/symbols.js";
import * as lib from "../core/books.js";

const VIEWER = "viewer/"; // тот же адрес, что у Volt, — поэтому файл с диска ему виден
const MAX = 40; // найденных страниц на книгу
const TRI = `<svg viewBox="0 0 24 24"><path d="M5 8h14l-7 9z" fill="currentColor"/></svg>`; // большая стрелка группы
const STD = "\u0000std"; // группа стандартов

// view — свой показ книги вместо встроенного вьювера (PDF Flipbook открывает книгу в себе)
export function createBooks({ toast, win, openWin, view }) {
  let body = null, qLib = "", qToc = "", picked = null, run = 0, drawn = "";
  let reader = null; // открытая книга: { b, frame, page }
  const PAGE = "volt-books-page"; // на какой странице остановились в каждой книге
  const pages = () => JSON.parse(localStorage.getItem(PAGE) || "{}");
  const SHUT = "volt-books-shut", shut = new Set(JSON.parse(localStorage.getItem(SHUT) || "[]"));
  const WIDTH = "volt-books-w";
  const h = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  lib.onChange(() => body?.isConnected && !reader && draw(body));

  // «Папка» и «Файл» добавляют в библиотеку; браузер без выбора файлов просто открывает PDF
  async function add(kind) {
    const w = win();
    if (kind === "dir" ? !w.showDirectoryPicker : !w.showOpenFilePicker) return kind === "dir" ? toast(t("libNoFolder")) : openFile();
    await lib.add(kind, w);
  }
  async function open(b, page) {
    let url;
    try {
      url = await lib.urlOf(b, win());
    } catch {
      return toast(`${t("bkLost")}: ${b.file}`);
    }
    show(b, url, page);
  }
  function openFile() {
    const i = h("input");
    Object.assign(i, { type: "file", accept: "application/pdf,.pdf" });
    i.onchange = () => {
      const f = i.files[0], title = f.name.replace(/\.pdf$/i, "");
      show({ id: "file/" + f.name, title, lang: "" }, `${URL.createObjectURL(f)}#/${encodeURIComponent(title)}`);
    };
    i.click();
  }
  function show(book, url, page) {
    if (view) return view(book, url, page);
    const at = page || pages()[book.id] || 1, frame = h("iframe", "bk-frame");
    const link = (n) => `${new URL(VIEWER, location.href)}?file=${encodeURIComponent(url)}&id=${encodeURIComponent(book.id)}#page/${n}`;
    const mine = (reader = { b: book, frame, page: at, link });
    frame.allow = "autoplay; fullscreen; clipboard-write";
    frame.src = link(at);
    // окно вынесли или вернули закладкой — браузер загружает вьювер заново: вернуть на ту же страницу
    frame.addEventListener("load", () => {
      if (hashPage(frame) !== mine.page) frame.contentWindow.location.hash = `page/${mine.page}`;
      mine.live = true;
      frame.contentWindow.focus(); // стрелки сразу листают книгу
    });
    keep();
    draw(body);
  }
  // отдельное окно вернуло книгу на панель: та же книга — по адресу, другой файл — его листами
  function dock({ id, name, page, url, bytes }) {
    const book = lib.books().find((x) => x.id === id) || { id, title: name, lang: "" };
    url ||= `${URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))}#/${encodeURIComponent(name)}`;
    openWin();
    show(book, url, page);
  }
  const keep = () => localStorage.setItem(PAGE, JSON.stringify({ ...pages(), [reader.b.id]: reader.page }));
  const hashPage = (f) => {
    try {
      return +f.contentWindow.location.hash.match(/page\/(\d+)/)?.[1] || 0;
    } catch {
      return 0;
    }
  };
  setInterval(() => {
    const n = reader?.live && reader.frame.isConnected && hashPage(reader.frame);
    if (!n || n === reader.page) return;
    reader.page = n;
    keep();
  }, 500);
  // закрыть книгу; в ней есть несохранённые правки — спросить
  function close() {
    if (reader.frame.contentDocument?.querySelector("#docName.dirty") && !win().confirm(t("bkDirty"))) return;
    reader = null;
    draw(body);
  }
  function reading(el) {
    const bar = h("div", "cat-bar"), back = h("button", "tbtn"), out = h("button", "tbtn");
    back.innerHTML = `${UI.left}<span>${t("bkBack")}</span>`;
    back.onclick = close;
    out.innerHTML = `${UI.windows}<span>${t("bkOwn")}</span>`;
    out.onclick = () => {
      const { page, link } = reader, w = win(), W = Math.min(1500, screen.availWidth - 80), H = Math.min(1000, screen.availHeight - 80);
      w.voltDock = dock;
      if (!w.open(link(page), "_blank", `popup,width=${W},height=${H}`)) return toast(t("popupBlocked"));
      close();
    };
    bar.append(back, h("div", "bk-now", [reader.b.title, reader.b.lang?.toUpperCase()].filter(Boolean).join(" · ")), out);
    el.append(bar, reader.frame);
  }

  const meta = (b) => [b.maker, b.lang?.toUpperCase(), b.year, b.pages ? `${b.pages} ${t("bkPages")}` : ""].filter(Boolean).join(" · ");
  // подсказка — только у строки, которая не уместилась
  const whole = (e) => (e.onmouseenter = () => (e.title = e.scrollWidth > e.clientWidth ? e.textContent : ""));
  const row = (cls, text, page, fn) => {
    const e = h("button", "bk-row " + cls), s = h("span", "", text);
    e.append(s, h("span", "bk-page", page ?? ""));
    whole(s);
    e.onclick = fn;
    return e;
  };

  function contents(box, b) {
    if (!b.toc?.length) return void box.append(h("div", "muted bk-more", b.lib || b.pages ? t("bkNoToc") : ""));
    for (const [lv, text, page] of b.toc) box.append(row("lv" + Math.min(lv, 4), text, page, () => open(b, page || 1)));
  }
  function card(box, s) {
    const head = h("div", "bk-head"), name = h("div", "bk-name", s.no);
    name.append(h("div", "", s.title));
    head.append(name);
    box.append(head);
    const field = (k, v) => {
      if (!v) return;
      const e = h("div", "bk-field");
      e.append(h("span", "muted", t(k)), h("span", "", v));
      box.append(e);
    };
    field("bkEdition", s.edition);
    field("bkLocal", s.local);
    box.append(h("p", "bk-text", s.text));
    if (s.url) {
      const a = h("a", "bk-link", s.url.replace(/^https?:\/\//, ""));
      Object.assign(a, { href: s.url, target: "_blank", rel: "noopener" });
      box.append(a);
    }
    for (const b of lib.books()) {
      const pages = s.refs?.[b.id];
      if (!pages?.length) continue;
      box.append(h("div", "sec", `${b.title} · ${b.lang.toUpperCase()}`));
      const list = h("div", "bk-refs");
      for (const n of pages) {
        const e = h("button", "bk-ref", n);
        e.onclick = () => open(b, n);
        list.append(e);
      }
      box.append(list);
    }
  }
  // найденное в книге: сначала в оглавлении, потом в тексте
  async function found(box, b, q) {
    const mine = ++run, low = q.toLowerCase();
    const toc = (b.toc || []).filter((x) => x[1].toLowerCase().includes(low));
    const text = q.length > 2 ? await lib.search(b, q) : [];
    if (mine !== run) return;
    for (const [, s, page] of toc) box.append(row("lv1", s, page, () => open(b, page || 1)));
    if (toc.length && text.length) box.append(h("div", "sec", String(text.length)));
    for (const x of text.slice(0, MAX)) {
      const e = row("lv1", "", x.page, () => open(b, x.page));
      e.firstChild.append(x.before, h("mark", "", x.hit), x.after);
      box.append(e);
    }
    if (text.length > MAX) box.append(h("div", "muted bk-more", `… ${text.length - MAX}`));
    if (!toc.length && !text.length) box.append(h("div", "muted bk-more", t("bkNone")));
  }
  function pick(id) {
    if (picked === id) return;
    picked = id;
    qToc = "";
    draw(body);
  }

  // книга подходит под поиск слева: название, путь, производитель или строка оглавления
  const hitBook = (b, q) => !q || `${b.title} ${b.group} ${meta(b)}`.toLowerCase().includes(q) || b.toc?.some((x) => x[1].toLowerCase().includes(q));
  const hitStd = (s, q) => !q || `${s.no} ${s.title} ${s.local} ${s.text}`.toLowerCase().includes(q);

  // граница между перечнем и оглавлением: тянуть
  function grip(g, side) {
    g.onpointerdown = (e) => {
      g.setPointerCapture(e.pointerId);
      g.classList.add("on");
      const r = g.parentElement.getBoundingClientRect();
      g.onpointermove = (m) => (side.style.width = `${Math.round(Math.min(r.width - 240, Math.max(180, m.clientX - r.left)))}px`);
      g.onpointerup = () => {
        g.onpointermove = g.onpointerup = null;
        g.classList.remove("on");
        localStorage.setItem(WIDTH, parseInt(side.style.width));
      };
    };
  }

  // программа перерисовывает окна на каждое нажатие; книга и прокрутка от этого не должны начинаться заново
  function render(el) {
    if (el === body && el.firstChild && drawn === getLang()) return;
    draw(el);
  }
  function draw(el) {
    drawn = getLang();
    const doc = el.ownerDocument, typing = body === el && doc.activeElement?.dataset.find;
    const scroll = el.querySelector(".bk-list")?.scrollTop || 0;
    body = el;
    run++;
    el.innerHTML = "";
    if (reader) return reading(el);
    const main = h("div", "bk-main"), side = h("div", "bk-side"), g = h("div", "bk-grip"), right = h("div", "bk-right");
    const field = (k, q, ph) => {
      const e = h("input", "inp bk-find");
      Object.assign(e, { type: "search", placeholder: t(ph), value: q, autocomplete: "off" });
      e.dataset.find = k;
      return e;
    };
    const findLib = field("lib", qLib, "bkFindLib"), findToc = field("toc", qToc, "bkFindToc");
    const adds = h("div", "bk-add"), fileB = h("button", "tbtn"), dirB = h("button", "tbtn");
    fileB.innerHTML = `${UI.file}<span>${t("bkAddFile")}</span>`;
    fileB.onclick = () => add("file");
    dirB.innerHTML = `${UI.folder}<span>${t("bkAddFolder")}</span>`;
    dirB.onclick = () => add("dir");
    const all = h("button", "ibtn bar-fold");
    all.innerHTML = TRI;
    adds.append(fileB, dirB, all);
    const list = h("div", "bk-list"), view = h("div", "bk-view");
    side.append(findLib, adds, list);
    right.append(findToc, view);
    side.style.width = `${+localStorage.getItem(WIDTH) || 320}px`;
    grip(g, side);
    main.append(side, g, right);
    el.append(main);

    const q = qLib.trim().toLowerCase();
    const books = lib.books().filter((b) => hitBook(b, q)), cards = lib.standards().filter((s) => hitStd(s, q));
    if (!books.some((b) => b.id === picked) && !cards.some((s) => s.no === picked)) picked = books[0]?.id || cards[0]?.no || null;
    const groups = new Map();
    for (const b of books) groups.set(b.group, [...(groups.get(b.group) || []), b]);
    const head = (g, n) => {
      const info = g === STD ? { state: "on", root: false } : lib.groupInfo(g), closed = shut.has(g) && !q;
      const e = h("div", "bk-group" + (closed ? " shut" : "") + (info.state === "ask" ? " pale" : ""));
      e.tabIndex = 0;
      e.setAttribute("role", "button");
      const name = h("span", "", g === STD ? t("bkStandard") : g === lib.FILES ? t("bkFiles") : g);
      whole(name);
      e.innerHTML = TRI;
      e.append(name, h("small", "muted", n));
      // нет доступа к папке — нажатие его просит, группа раскрывается
      e.onclick = async () => {
        if (info.state === "ask") {
          shut.delete(g);
          await lib.allow(g, win());
        } else if (closed) shut.delete(g);
        else shut.add(g);
        localStorage.setItem(SHUT, JSON.stringify([...shut]));
        draw(body);
      };
      e.onkeydown = (k) => {
        if (k.target !== e || (k.key !== "Enter" && k.key !== " ")) return;
        k.preventDefault();
        e.onclick();
      };
      if (g !== STD) {
        const del = h("button", "ibtn");
        del.innerHTML = UI.trash;
        del.onclick = (k) => {
          k.stopPropagation();
          lib.remove(g);
        };
        e.append(del);
      }
      list.append(e);
      return closed;
    };
    const item = (id, a, b, pale, fn) => {
      const e = h("button", "bk-item" + (id === picked ? " on" : "") + (pale ? " pale" : "")), name = h("div", "", a);
      e.append(name, h("div", "muted", b));
      whole(name);
      e.onclick = () => pick(id);
      if (fn) {
        e.ondblclick = fn;
        e.onkeydown = (k) => k.key === "Enter" && (k.preventDefault(), fn());
      }
      list.append(e);
    };
    const keys = [...groups.keys(), ...(cards.length ? [STD] : [])], allShut = keys.length > 0 && keys.every((g) => shut.has(g));
    all.classList.toggle("shut", allShut);
    all.disabled = !keys.length;
    all.onclick = () => {
      keys.forEach((g) => (allShut ? shut.delete(g) : shut.add(g)));
      localStorage.setItem(SHUT, JSON.stringify([...shut]));
      draw(body);
    };
    for (const [g, bs] of groups) {
      if (head(g, bs.length)) continue;
      for (const b of bs) item(b.id, b.title, meta(b), b.lost, () => open(b));
    }
    if (cards.length && !head(STD, cards.length)) for (const s of cards) item(s.no, s.no, s.title);
    list.scrollTop = scroll;

    let timer = 0;
    const fill = () => {
      view.innerHTML = "";
      view.scrollTop = 0;
      run++;
      const b = books.find((x) => x.id === picked), s = !b && cards.find((x) => x.no === picked);
      const qq = (qToc || qLib).trim();
      if (b && qq.length > 1) return found(view, b, qq);
      if (b) {
        contents(view, b);
        lib.tocOf(b).catch(() => {});
      } else if (s) card(view, s);
    };
    const typed = (e, set) => {
      e.oninput = () => {
        set(e.value);
        clearTimeout(timer);
        timer = setTimeout(() => (e === findLib ? draw(body) : fill()), 200);
      };
      e.onkeydown = (k) => {
        if (k.key !== "Escape") return;
        set((e.value = ""));
        e === findLib ? draw(body) : fill();
      };
    };
    typed(findLib, (v) => (qLib = v));
    typed(findToc, (v) => (qToc = v));
    fill();
    if (typing) {
      const f = typing === "lib" ? findLib : findToc;
      f.focus();
      f.setSelectionRange(f.value.length, f.value.length);
    }
  }
  return { render };
}
