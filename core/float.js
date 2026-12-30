// База аппаратов и библиотека — такие же рабочие окна, как виды: закладку тянут, и она встаёт куда отпустили:
// над полосой закладок — закладкой, над полем — окном внутри программы, за краем программы — отдельным окном
// (его можно поставить на другой монитор). Это всегда одна и та же панель, поэтому данные и выбор общие.
const load = (k) => JSON.parse(localStorage.getItem(k) || "null");
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const MIN_W = 640, HEAD = 30;

// key — под каким именем помнить место окна; strip — полоса закладок; canDock() — можно ли встать в неё; docked(x) — встала у x; title() — заголовок окна;
// closed() — окно закрыли его крестиком; blocked() — браузер не дал открыть окно; opened() — окно открылось
export function createFloat(panel, head, { key, strip, canDock, docked, title, closed, blocked, opened }) {
  const POS = `${key}-pos`, OUT = `${key}-out`, BOX = `${key}-box`;
  const home = panel.parentNode;
  let win = null, active = false;

  // место на поле: закладка всегда видна, нижний край не уходит за окно
  function place(at = load(POS)) {
    const s = panel.style;
    if (!active || win || !at) return void (s.left = s.top = s.right = s.height = s.maxHeight = s.margin = "");
    const x = Math.max(120 - panel.offsetWidth, Math.min(innerWidth - 120, at.x)), y = Math.max(0, Math.min(innerHeight - HEAD - 10, at.y));
    s.left = x + "px";
    s.top = y + "px";
    s.margin = "0";
    s.right = "auto";
    s.height = `min(100vh - 80px - var(--tabs), ${Math.max(160, innerHeight - y - 10)}px)`;
    s.maxHeight = "none";
  }
  addEventListener("resize", () => place());

  // границы отдельного окна помнятся — следующий раз оно откроется там же
  const remember = () => win && !win.closed && win.outerWidth && save(BOX, { x: win.screenX, y: win.screenY, w: win.innerWidth, h: win.innerHeight });
  function out(at) {
    if (win) return win;
    const r = panel.getBoundingClientRect(), b = load(BOX), w = Math.max(MIN_W, Math.round(b?.w || r.width || 980)), h = Math.max(240, Math.round(b?.h || r.height || 700));
    const x = Math.round(at ? at.x : b?.x ?? screenX + 80), y = Math.round(at ? at.y : b?.y ?? screenY + 80);
    const o = window.open("", "_blank", `popup,left=${x},top=${y},width=${w},height=${h}`);
    if (!o) return null;
    win = o;
    const d = o.document;
    d.documentElement.lang = document.documentElement.lang;
    d.title = title();
    for (const l of document.querySelectorAll('link[rel="stylesheet"], link[rel="icon"]')) d.head.append(Object.assign(d.createElement("link"), { rel: l.rel, href: l.href }));
    d.body.className = "float";
    d.body.append(panel);
    place();
    save(OUT, true);
    // окно закрыли или обновили — панель возвращается в программу закрытой
    o.addEventListener("pagehide", () => {
      if (win !== o) return;
      back();
      save(OUT, true);
      closed();
      o.close();
    });
    opened(o);
    return o;
  }
  // вернуть панель в программу; возвращает опустевшее окно
  function back() {
    if (!win) return null;
    remember();
    const o = win;
    win = null;
    home.append(document.adoptNode(panel));
    save(OUT, false);
    place();
    return o;
  }
  // точка экрана → точка этого окна
  const inner = (m) => ({ x: m.screenX - screenX - (outerWidth - innerWidth) / 2, y: m.screenY - screenY - (outerHeight - innerHeight - (outerWidth - innerWidth) / 2) });

  // вести панель за указателем; dx, dy — за какую её точку держат; from — где нажали
  function grab(e, dx, dy, from = e) {
    const w = win || window, inside = !win, wx = w.screenX, wy = w.screenY, grip = Math.min(dx, 300);
    let moved = from !== e, failed = false;
    // указатель ловит страница, а не закладка: закладка по дороге может переехать в другое окно
    const root = w.document.documentElement;
    root.setPointerCapture(e.pointerId);
    const point = (m) => (inside ? { x: m.clientX, y: m.clientY } : inner(m));
    // над самим полем: шапка и адресная строка браузера — уже за краем
    const over = (m) => {
      const p = point(m);
      return p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight;
    };
    const onStrip = (m) => {
      const p = point(m), r = strip.getBoundingClientRect();
      return canDock() && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
    };
    const move = (m) => {
      if (!moved && Math.hypot(m.screenX - from.screenX, m.screenY - from.screenY) < 6) return;
      moved = true;
      strip.classList.toggle("drop", onStrip(m));
      if (!inside) return w.moveTo(wx + m.screenX - from.screenX, wy + m.screenY - from.screenY);
      const gone = m.clientX < 0 || m.clientY < 0 || m.clientX > innerWidth || m.clientY > innerHeight;
      if (gone && !win && !failed) failed = !out({ x: m.screenX - grip, y: m.screenY - 15 });
      if (win) return win.moveTo(Math.round(m.screenX - grip), Math.round(m.screenY - 15));
      const at = { x: m.clientX - dx, y: m.clientY - dy };
      save(POS, at);
      place(at);
    };
    const end = (m) => {
      for (const [k, f] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) root.removeEventListener(k, f);
      strip.classList.remove("drop");
      if (!moved) return;
      const up = m.type === "pointerup";
      if (up && onStrip(m)) {
        const x = point(m).x, o = back();
        docked(x);
        o?.close();
      } else if (up && win && over(m)) {
        const p = point(m);
        save(POS, { x: p.x - dx, y: p.y - dy });
        back().close();
      } else if (win) remember();
      // окно не открылось, пока тянули (браузер не дал), — ещё раз при отпускании
      else if (failed && !(up && !over(m) && out({ x: m.screenX - grip, y: m.screenY - 15 }))) blocked();
    };
    for (const [k, f] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) root.addEventListener(k, f);
    if (moved) move(e);
  }
  head.addEventListener("pointerdown", (e) => {
    if (!active || e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault();
    const r = panel.getBoundingClientRect();
    grab(e, e.clientX - r.left, e.clientY - r.top);
  });
  addEventListener("pagehide", () => {
    remember();
    win?.close();
  });

  return {
    get win() {
      return win;
    },
    grab,
    // панель открыта окном (в прошлый раз была отдельным — снова там; field — на поле в любом случае) или закрыта
    show(on, field) {
      const first = on && !active;
      active = on;
      head.classList.toggle("float-head", on);
      if (on && !win && panel.parentNode !== home) home.append(panel);
      if (first && !field && load(OUT) && !win) out();
      if (!on && win) {
        back().close();
        save(OUT, true);
      }
      if (win) win.document.title = title();
      place();
    },
  };
}
