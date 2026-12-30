// Библиотека: слева перечень — мануалы и стандарты, справа оглавление книги, карточка стандарта или найденное.
// Нажатие на строку оглавления, ссылку или найденное открывает книгу на этой странице: свой вьювер (viewer/)
// встроен в это же окно; кнопкой — отдельным окном без адресной строки.
import { t, getLang } from "../core/i18n.js";
import { UI } from "../core/symbols.js";
import * as lib from "../core/books.js";

const VIEWER = "viewer/"; // тот же адрес, что у Volt, — поэтому файл с диска ему виден
const MAX = 40; // найденных страниц на книгу

export function createBooks({ toast, win, openWin }) {
  let body = null, query = "", picked = null, run = 0, drawn = "";
  let reader = null; // открытая книга: { b, frame, page }
  const PAGE = "volt-books-page"; // на какой странице остановились в каждой книге
  const pages = () => JSON.parse(localStorage.getItem(PAGE) || "{}");
  const h = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  lib.onChange(() => body?.isConnected && !reader && draw(body));

  async function connect() {
    if (!window.showDirectoryPicker && lib.folder().state === "none") return void toast(t("libNoFolder"));
    const r = await lib.connect(win());
    if (r === "bad") toast(t("bkBad"));
    return r === "" && lib.folder().state === "on";
  }
  async function open(b, page) {
    const w = win();
    if (lib.folder().state !== "on" && !(await connect())) return;
    const book = lib.books().find((x) => x.id === b.id) || b;
    let url;
    try {
      url = await lib.urlOf(book);
    } catch {
      return toast(`${t("bkLost")}: ${book.file}`);
    }
    show(book, url, page);
  }
  // любой PDF с диска, в библиотеку не попадает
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
  function shut() {
    if (reader.frame.contentDocument?.querySelector("#docName.dirty") && !win().confirm(t("bkDirty"))) return;
    reader = null;
    draw(body);
  }
  function reading(el) {
    const bar = h("div", "cat-bar"), back = h("button", "tbtn"), out = h("button", "tbtn");
    back.innerHTML = `${UI.left}<span>${t("bkBack")}</span>`;
    back.onclick = shut;
    out.innerHTML = `${UI.windows}<span>${t("bkOwn")}</span>`;
    out.onclick = () => {
      const { page, link } = reader, w = win(), W = Math.min(1500, screen.availWidth - 80), H = Math.min(1000, screen.availHeight - 80);
      w.voltDock = dock;
      if (!w.open(link(page), "_blank", `popup,width=${W},height=${H}`)) return toast(t("popupBlocked"));
      shut();
    };
    bar.append(back, h("div", "bk-now", [reader.b.title, reader.b.lang.toUpperCase()].filter(Boolean).join(" · ")), out);
    el.append(bar, reader.frame);
  }

  const meta = (b) => [b.maker, b.lang.toUpperCase(), b.year, b.pages ? `${b.pages} ${t("bkPages")}` : ""].filter(Boolean).join(" · ");
  const row = (cls, text, page, fn) => {
    const e = h("button", "bk-row " + cls);
    e.append(h("span", "", text), h("span", "bk-page", page ?? ""));
    e.title = text;
    e.onclick = fn;
    return e;
  };

  function contents(box, b) {
    const head = h("div", "bk-head"), go = h("button", "tbtn");
    go.innerHTML = `${UI.open}<span>${t("bkOpen")}</span>`;
    go.onclick = () => open(b);
    const name = h("div", "bk-name", b.title);
    name.append(h("div", "muted", meta(b)));
    head.append(name, go);
    box.append(head);
    for (const [lv, text, page] of b.toc) {
      const e = row("lv" + Math.min(lv, 4), text, page, () => open(b, page));
      box.append(e);
    }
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
  // найденное: сначала в оглавлении, потом в тексте; книги по очереди
  async function found(box, q) {
    const mine = ++run, low = q.toLowerCase();
    let any = false;
    for (const s of lib.standards()) if (`${s.no} ${s.title} ${s.local} ${s.text}`.toLowerCase().includes(low)) {
      any = true;
      box.append(row("lv1", `${s.no} — ${s.title}`, "", () => pick(s.no)));
    }
    for (const b of lib.books()) {
      const toc = b.toc.filter((x) => x[1].toLowerCase().includes(low));
      const text = q.length > 2 ? await lib.search(b, q) : [];
      if (mine !== run) return;
      if (!toc.length && !text.length && !b.title.toLowerCase().includes(low)) continue;
      any = true;
      box.append(h("div", "sec", `${b.title} · ${b.lang.toUpperCase()}${text.length ? ` · ${text.length}` : ""}`));
      for (const [, s, page] of toc) box.append(row("lv1", s, page, () => open(b, page)));
      for (const x of text.slice(0, MAX)) {
        const e = row("lv2", "", x.page, () => open(b, x.page));
        e.title = "";
        e.firstChild.append(x.before, h("mark", "", x.hit), x.after);
        box.append(e);
      }
      if (text.length > MAX) box.append(h("div", "muted bk-more", `… ${text.length - MAX}`));
    }
    if (!any) box.append(h("div", "muted", t("bkNone")));
  }
  function pick(id) {
    picked = id;
    query = "";
    draw(body);
  }

  // программа перерисовывает окна на каждое нажатие; книга и прокрутка от этого не должны начинаться заново
  function render(el) {
    if (el === body && el.firstChild && drawn === getLang()) return;
    draw(el);
  }
  function draw(el) {
    drawn = getLang();
    const typing = body === el && el.ownerDocument.activeElement?.classList.contains("bk-find");
    const scroll = el.querySelector(".bk-list")?.scrollTop || 0;
    body = el;
    run++;
    el.innerHTML = "";
    if (reader) return reading(el);
    const bar = h("div", "cat-bar"), find = h("input", "inp wide bk-find"), any = h("button", "ibtn"), fold = h("button", "ibtn"), st = lib.folder();
    Object.assign(find, { type: "search", placeholder: t("bkFind"), value: query, autocomplete: "off" });
    fold.innerHTML = UI.folder;
    fold.title = t(st.state === "on" ? "bkFolderOn" : st.state === "ask" ? "bkFolderAsk" : "bkFolder") + (st.name ? `: ${st.name}` : "");
    fold.classList.toggle("on", st.state === "on");
    fold.onclick = connect;
    any.innerHTML = UI.file;
    any.title = t("bkFile");
    any.onclick = openFile;
    bar.append(find, any, fold);
    const main = h("div", "bk-main"), list = h("div", "bk-list"), view = h("div", "bk-view");
    main.append(list, view);
    el.append(bar, main);

    const books = lib.books(), cards = lib.standards();
    if (!books.length && !cards.length) {
      const b = h("button", "tbtn");
      b.innerHTML = `${UI.folder}<span>${t("bkFolder")}</span>`;
      b.onclick = connect;
      list.append(b);
      return;
    }
    if (!books.some((b) => b.id === picked) && !cards.some((s) => s.no === picked)) picked = books[0]?.id || cards[0].no;
    const item = (id, a, b, pale) => {
      const e = h("button", "bk-item" + (id === picked ? " on" : "") + (pale ? " pale" : ""));
      e.append(h("div", "", a), h("div", "muted", b));
      e.title = a;
      e.onclick = () => pick(id);
      list.append(e);
    };
    if (books.length) list.append(h("div", "sec", t("bkManual")));
    for (const b of books) item(b.id, b.title, meta(b), b.lost);
    if (cards.length) list.append(h("div", "sec", t("bkStandard")));
    for (const s of cards) item(s.no, s.no, s.title);
    list.scrollTop = scroll;

    let timer = 0;
    const show = () => {
      view.innerHTML = "";
      view.scrollTop = 0;
      const q = query.trim();
      if (q.length > 1) return found(view, q);
      run++;
      const b = books.find((x) => x.id === picked);
      if (b) contents(view, b);
      else card(view, cards.find((x) => x.no === picked));
    };
    find.oninput = () => {
      query = find.value;
      clearTimeout(timer);
      timer = setTimeout(show, 200);
    };
    find.onkeydown = (e) => {
      if (e.key !== "Escape") return;
      find.value = query = "";
      show();
    };
    show();
    if (typing) find.focus();
  }
  return { render };
}
