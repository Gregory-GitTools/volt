// Границы разделов левой панели — подвижные: тянуть за нижний край раздела, двойной щелчок — высота по умолчанию.
// Помнится предел высоты: короткий раздел не занимает лишнего места, длинный прокручивается внутри.
import { t } from "./i18n.js";

const MIN = 44;
const name = (key) => "volt.height." + key;

// применить запомненный предел к тому, что прокручивается; вызывать до восстановления прокрутки
export function limit(el, key) {
  const v = +localStorage.getItem(name(key)) || 0;
  el.dataset.height = key;
  el.style.setProperty("--h", v + "px");
  el.classList.toggle("limited", !!v);
}

// граница под разделом. Панель может перерисоваться, пока границу тянут, поэтому раздел ищется каждый раз заново
export function grip(key) {
  const g = document.createElement("div");
  const now = () => document.querySelector(`#side [data-height="${key}"]`);
  g.className = "h-grip";
  g.title = t("dragHeight");
  g.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const y0 = e.clientY, h0 = now().getBoundingClientRect().height;
    let moved = false;
    g.classList.add("on");
    document.body.classList.add("h-drag");
    const move = (m) => {
      if (!moved && Math.abs(m.clientY - y0) < 3) return;
      moved = true;
      localStorage.setItem(name(key), Math.round(Math.max(MIN, Math.min(innerHeight, h0 + m.clientY - y0))));
      if (now()) limit(now(), key);
    };
    const end = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      g.classList.remove("on");
      document.body.classList.remove("h-drag");
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };
  g.ondblclick = () => {
    localStorage.removeItem(name(key));
    if (now()) limit(now(), key);
  };
  return g;
}
