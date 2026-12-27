// Барабан — как в Atlas: кнопки по дуге, в центре промежутки больше, к краям меньше, кнопки темнеют и уходят за край.
// Крутится колёсиком мыши или пальцем, по кругу; после прокрутки встаёт ближайшей кнопкой в центр.
// Меньше четырёх кнопок — не крутится, все кнопки видны.
// Подписи слева от кнопок: видны при открытии, пока крутят и пока по барабану водят мышью; через 1 с покоя гаснут.
// onDragOut(i, e) — кнопку потянули влево из барабана (перечень аппаратуры: поставить блок на поле); false — эту кнопку не тянут.
// onLayout() — кнопки сдвинулись (нарисовать нити к ним).
const GAP = 50, DETENT = 0.7, BTN = 40, SPIN_FROM = 4;
export const LABELS_MS = 1000;

export function createDrum({ onDragOut = null, onLayout = null } = {}) {
  const el = document.createElement("div");
  el.className = "drum";
  let cells = [];
  let raw = 0, target = 0, frame = 0, onArrive = null;
  const n = () => cells.length;
  const still = () => n() < SPIN_FROM;

  // ---------- подписи ----------
  let labelTimer = 0, moving = false;
  const talk = () => {
    clearTimeout(labelTimer);
    el.classList.add("talk");
  };
  const quiet = () => {
    clearTimeout(labelTimer);
    if (moving) return;
    labelTimer = setTimeout(() => el.classList.remove("talk"), LABELS_MS);
  };
  el.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    talk();
    quiet();
  });

  // ---------- геометрия ----------
  const geom = () => {
    const full = el.clientHeight / 2 - BTN / 2 - 4;
    const half = Math.max(1, Math.min(n() / 2 + 0.5, Math.PI / 2 / Math.asin(Math.min(1, GAP / Math.max(full, 1)))));
    const step = Math.PI / 2 / half;
    return { step, radius: Math.min(full, GAP / Math.sin(step)) };
  };
  const shownAt = (v) => v - (DETENT * Math.sin(2 * Math.PI * v)) / (2 * Math.PI);
  const wrap = (d) => {
    const k = n();
    return (((d % k) + k + k / 2) % k) - k / 2;
  };
  const centerIndex = () => ((Math.round(raw) % n()) + n()) % n();

  function layout() {
    if (!n() || !el.clientHeight) return;
    const cy = el.clientHeight / 2;
    const { radius, step } = geom();
    const off = shownAt(raw);
    cells.forEach((cell, i) => {
      const a = (still() ? i - (n() - 1) / 2 : wrap(i - off)) * step;
      if (Math.abs(a) >= Math.PI / 2) {
        cell.hidden = true;
        return;
      }
      const k = Math.cos(a);
      cell.hidden = false;
      cell.style.transform = `translateY(${cy + radius * Math.sin(a) - BTN / 2}px)`;
      cell.style.filter = `brightness(${0.55 + 0.45 * k})`;
      cell.style.opacity = String(Math.min(1, 0.25 + k));
      cell.style.zIndex = String(Math.round(k * 100));
      cell.classList.toggle("edge", k < 0.5); // у края кнопки тесно — подписи налезли бы друг на друга
    });
    onLayout?.();
  }

  const animate = () => {
    cancelAnimationFrame(frame);
    moving = true;
    const tick = () => {
      const d = target - raw;
      if (Math.abs(d) < 0.002) {
        raw = target;
        moving = false;
        layout();
        const done = onArrive;
        onArrive = null;
        done?.();
        quiet();
        return;
      }
      raw += d * 0.18;
      layout();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  const spinTo = (i) => {
    target = Math.round(raw) + wrap(i - Math.round(raw));
    animate();
  };

  // колёсико: шаг — кнопка
  let snapTimer = 0;
  el.addEventListener("wheel", (e) => {
    e.preventDefault();
    talk();
    if (still()) return;
    target += e.deltaY / (e.deltaMode === 1 ? 3 : 100);
    onArrive = null;
    animate();
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => {
      target = Math.round(target);
      animate();
    }, 160);
  }, { passive: false });

  // палец и мышь: вверх-вниз — крутить с разгоном, влево — вытянуть кнопку (onDragOut)
  let drag = null, suppressClick = false;
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    suppressClick = false;
    const cell = e.target.closest(".drum-cell");
    drag = { x: e.clientX, y: e.clientY, raw, t: performance.now(), v: 0, moved: false, id: e.pointerId, i: cells.indexOf(cell) };
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (onDragOut && drag.i >= 0 && dx < -10 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
        if (onDragOut(drag.i, e) !== false) {
          drag = null;
          suppressClick = true;
          return;
        }
        drag.i = -1;
      }
      // дрожание руки при нажатии — ещё не прокрутка
      if (Math.abs(dy) < (e.pointerType === "mouse" ? 12 : 8) || still()) return;
      drag.moved = true;
      el.setPointerCapture(e.pointerId);
      onArrive = null;
      talk();
      cancelAnimationFrame(frame);
    }
    const { radius, step: a } = geom();
    const now = performance.now(), next = drag.raw - dy / (radius * a);
    drag.v = (next - raw) / Math.max(1, now - drag.t);
    drag.t = now;
    raw = target = next;
    moving = true;
    layout();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) {
      suppressClick = true;
      target = Math.round(raw + Math.max(-3, Math.min(3, drag.v * 250)));
      animate();
    }
    drag = null;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("click", (e) => {
    // второй щелчок двойного клика: кнопка уже уехала в центр, под мышью — соседняя
    if (suppressClick || e.detail > 1) {
      e.stopPropagation();
      e.preventDefault();
      suppressClick = false;
      return;
    }
    // нажали не центральную — докрутить её в центр, действие — сразу
    const i = cells.indexOf(e.target.closest(".drum-cell"));
    if (i >= 0 && !still() && i !== centerIndex()) spinTo(i);
  }, true);

  return {
    el,
    // buttons — готовые кнопки с подписями; keep — оставить положение (перерисовка того же барабана)
    set(buttons, keep = false) {
      cells = buttons.map((b) => {
        const c = document.createElement("div");
        c.className = "drum-cell";
        c.append(b);
        return c;
      });
      el.replaceChildren(...cells);
      if (!keep) raw = target = 0;
      requestAnimationFrame(layout);
    },
    // высота, в которую встают все кнопки без повторов по кругу
    need() {
      const step = Math.PI / 2 / (n() / 2 + 0.5);
      return 2 * Math.min(GAP / Math.sin(step), 400) + BTN + 8;
    },
    layout,
    // только что открыт — подписи видны, через 1 с покоя гаснут
    intro() {
      talk();
      quiet();
    },
  };
}
