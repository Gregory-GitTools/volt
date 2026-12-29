// Подвижное окно справа (база аппаратов): за шапку — в любое место поля, а за край программы — в отдельное окно,
// его можно поставить на другой монитор. Отдельное окно — та же самая панель, перенесённая в него целиком: данные и выбор общие.
const POS = "volt-panel-pos", OUT = "volt-panel-out", BOX = "volt-panel-box";
const load = (k) => JSON.parse(localStorage.getItem(k) || "null");
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const MIN_W = 640, HEAD = 30;

// title() — заголовок окна; closed() — окно закрыли его крестиком; blocked() — браузер не дал открыть окно
export function createFloat(panel, head, { title, closed, blocked, opened }) {
  const home = panel.parentNode, next = panel.nextSibling;
  let win = null, active = false;

  // место на поле: шапка всегда видна, нижний край не уходит за окно
  function place(at = load(POS)) {
    const s = panel.style;
    if (!active || win || !at) return void (s.left = s.top = s.right = s.height = s.maxHeight = "");
    const x = Math.max(120 - panel.offsetWidth, Math.min(innerWidth - 120, at.x)), y = Math.max(0, Math.min(innerHeight - HEAD - 10, at.y));
    s.left = x + "px";
    s.top = y + "px";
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
  // вернуть панель в программу
  function back() {
    if (!win) return;
    remember();
    const o = win;
    win = null;
    home.insertBefore(document.adoptNode(panel), next);
    save(OUT, false);
    place();
    return o;
  }
  const over = (m) => m.screenX >= screenX && m.screenX <= screenX + outerWidth && m.screenY >= screenY && m.screenY <= screenY + outerHeight;
  // точка экрана → точка этого окна
  const inner = (m) => ({ x: m.screenX - screenX - (outerWidth - innerWidth) / 2, y: m.screenY - screenY - (outerHeight - innerHeight - (outerWidth - innerWidth) / 2) });
  function dock(m, dx, dy) {
    const p = inner(m);
    save(POS, { x: p.x - dx, y: p.y - dy });
    back()?.close();
  }

  head.addEventListener("pointerdown", (e) => {
    if (!active || e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault();
    const w = head.ownerDocument.defaultView, r = panel.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const sx = e.screenX, sy = e.screenY, wx = w.screenX, wy = w.screenY, inside = !win;
    let moved = false, failed = false;
    // указатель ловит страница, а не шапка: шапка по дороге может переехать в другое окно
    const root = w.document.documentElement;
    root.setPointerCapture(e.pointerId);
    const move = (m) => {
      if (!moved && Math.hypot(m.screenX - sx, m.screenY - sy) < 4) return;
      moved = true;
      if (!inside) return w.moveTo(wx + m.screenX - sx, wy + m.screenY - sy);
      const gone = m.clientX < 0 || m.clientY < 0 || m.clientX > innerWidth || m.clientY > innerHeight;
      if (gone && !win && !failed) failed = !out({ x: m.screenX - Math.min(dx, 300), y: m.screenY - 15 });
      if (win) win.moveTo(Math.round(m.screenX - Math.min(dx, 300)), Math.round(m.screenY - 15));
      else {
        const at = { x: m.clientX - dx, y: m.clientY - dy };
        save(POS, at);
        place(at);
      }
    };
    const end = (m) => {
      for (const [k, f] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) root.removeEventListener(k, f);
      if (!moved) return;
      if (win && over(m) && m.type === "pointerup") dock(m, dx, dy);
      else if (win) remember();
      if (failed) blocked();
    };
    for (const [k, f] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) root.addEventListener(k, f);
  });
  addEventListener("pagehide", () => {
    remember();
    win?.close();
  });

  return {
    get win() {
      return win;
    },
    // панель открыта (в прошлый раз была отдельным окном — снова там) или закрыта
    show(on) {
      const first = on && !active;
      active = on;
      head.classList.toggle("float-head", on);
      if (first && load(OUT) && !win) out();
      if (!on && win) {
        back().close();
        save(OUT, true);
      }
      if (win) win.document.title = title();
      place();
    },
    toggle() {
      if (win) return void back().close();
      if (!out()) blocked();
    },
  };
}
