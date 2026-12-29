// Вид — команды масштаба и панорамы рабочего поля, как в AutoCAD: рука, до границ, рамкой, предыдущий, в реальном времени,
// все, в динамике, с заданием масштаба, центра, объект.
// Поле — прокручиваемый scheme, у содержимого свой CSS zoom. Командам, которым нужно место на поле, — прозрачный слой над ним;
// Esc или правая кнопка — выход
export const VIEW_CMDS = ["select", "zHand", "zExtents", "zWindow", "zPrev", "zRealtime", "zAll", "zDynamic", "zScale", "zCenter", "zObject", "zFind"];
const ON_FIELD = ["zHand", "zWindow", "zRealtime", "zDynamic", "zCenter"];
export const needsField = (k) => ON_FIELD.includes(k) || k === "zScale" || k === "zFind";

// api: scheme — прокручиваемое поле; el() — текущий лист; key() — чей масштаб; zoom() — масштаб; zoomTo(z, x, y) — задать;
// onTool() — команда началась или кончилась; tags() — обозначения аппаратов; find(tag) — показать аппарат, нашёлся ли
export function createView(api) {
  const { scheme } = api;
  let tool = null, end = null, dynWheel = null;

  // ---------- предыдущие виды: у каждого листа свои ----------
  const back = {};
  const state = () => ({ z: api.zoom(), x: scheme.scrollLeft, y: scheme.scrollTop });
  function remember() {
    const s = (back[api.key()] ||= []), now = state(), last = s[s.length - 1];
    if (last && last.z === now.z && Math.abs(last.x - now.x) < 2 && Math.abs(last.y - now.y) < 2) return;
    s.push(now);
    if (s.length > 30) s.shift();
  }
  // колёсико — один шаг на серию
  let wheelAt = 0;
  function wheel() {
    if (performance.now() - wheelAt > 700) remember();
    wheelAt = performance.now();
  }
  const restore = (s) => {
    api.zoomTo(s.z);
    scheme.scrollLeft = s.x;
    scheme.scrollTop = s.y;
  };

  // ---------- поле и листы: в точках листа при масштабе 1 ----------
  const toSheet = (x, y) => {
    const r = scheme.getBoundingClientRect(), z = api.zoom();
    return { x: (x - r.left + scheme.scrollLeft) / z, y: (y - r.top + scheme.scrollTop) / z };
  };
  // точку листа — в середину поля
  const centerOn = (x, y) => {
    const z = api.zoom();
    scheme.scrollLeft = x * z - scheme.clientWidth / 2;
    scheme.scrollTop = y * z - scheme.clientHeight / 2;
  };
  // прямоугольник листа — во всё поле
  function fitSheet(x, y, w, h, pad = 0.92) {
    api.zoomTo(Math.min(scheme.clientWidth / Math.max(w, 1), scheme.clientHeight / Math.max(h, 1)) * pad);
    centerOn(x + w / 2, y + h / 2);
  }
  function fit(r) {
    if (!r) return;
    remember();
    const a = toSheet(r.left, r.top), b = toSheet(r.right, r.bottom);
    fitSheet(a.x, a.y, b.x - a.x, b.y - a.y);
  }
  const union = (els) => {
    let r = null;
    for (const e of els) {
      const q = e.getBoundingClientRect();
      if (!q.width && !q.height) continue;
      r = r ? { left: Math.min(r.left, q.left), top: Math.min(r.top, q.top), right: Math.max(r.right, q.right), bottom: Math.max(r.bottom, q.bottom) } : { left: q.left, top: q.top, right: q.right, bottom: q.bottom };
    }
    return r;
  };
  // нарисованное: аппараты, участки, перемычки, имена линий, провода и надписи
  const drawn = () => api.el().querySelectorAll(".block, .seg, .tie, .lname, svg path, svg text");
  const selected = () => api.el().querySelectorAll(".on");

  // ---------- слой над полем ----------
  const layer = document.createElement("div");
  layer.className = "view-layer";
  layer.hidden = true;
  const box = document.createElement("div");
  box.className = "view-box";
  box.hidden = true;
  document.body.append(layer, box);
  const place = () => {
    const r = scheme.getBoundingClientRect();
    Object.assign(layer.style, { left: r.left + "px", top: r.top + "px", width: scheme.clientWidth + "px", height: scheme.clientHeight + "px" });
  };
  const showBox = (x0, y0, x1, y1) => {
    box.hidden = false;
    Object.assign(box.style, { left: Math.min(x0, x1) + "px", top: Math.min(y0, y1) + "px", width: Math.abs(x1 - x0) + "px", height: Math.abs(y1 - y0) + "px" });
  };
  // колёсико над слоем — как над полем
  layer.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (tool === "zDynamic") return dynWheel(e);
    if (e.ctrlKey || e.metaKey) {
      wheel();
      return api.zoomTo(api.zoom() * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002)), e.clientX, e.clientY);
    }
    scheme.scrollLeft += e.shiftKey ? e.deltaY : e.deltaX;
    scheme.scrollTop += e.shiftKey ? 0 : e.deltaY;
  }, { passive: false });
  layer.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    stop();
  });

  function stop() {
    if (!tool) return false;
    const fin = end;
    end = tool = null;
    fin?.();
    layer.hidden = box.hidden = true;
    layer.className = "view-layer";
    layer.onpointerdown = layer.onpointermove = layer.onpointerup = null;
    api.onTool();
    return true;
  }
  function start(k) {
    stop();
    tool = k;
    place();
    layer.hidden = false;
    layer.classList.add(k);
    api.onTool();
  }
  // нажать и вести; up(m, moved) — отпустили
  const press = (move, up) => {
    layer.onpointerdown = (e) => {
      if (e.button !== 0) return;
      layer.setPointerCapture(e.pointerId);
      const x0 = e.clientX, y0 = e.clientY;
      let moved = false;
      layer.onpointermove = (m) => {
        moved ||= Math.hypot(m.clientX - x0, m.clientY - y0) > 4;
        move?.(m, x0, y0, moved);
      };
      layer.onpointerup = (m) => {
        layer.onpointermove = layer.onpointerup = null;
        up?.(m, x0, y0, moved);
      };
      down?.(e);
    };
    let down = null;
    return (fn) => (down = fn);
  };

  // ---------- команды ----------
  const RUN = {
    // рука: тянуть лист; до Esc
    zHand() {
      start("zHand");
      let s0 = null;
      press((m, x0, y0) => {
        scheme.scrollLeft = s0.x - (m.clientX - x0);
        scheme.scrollTop = s0.y - (m.clientY - y0);
      }, () => layer.classList.remove("grab"))(() => {
        remember();
        s0 = state();
        layer.classList.add("grab");
      });
    },
    // в реальном времени: вверх — крупнее, вниз — мельче; до Esc
    zRealtime() {
      start("zRealtime");
      let z0 = 1;
      press((m, x0, y0) => api.zoomTo(z0 * Math.exp((y0 - m.clientY) * 0.01)))(() => {
        remember();
        z0 = api.zoom();
      });
    },
    // рамкой: протянуть или два щелчка по углам
    zWindow() {
      start("zWindow");
      let first = null;
      const done = (x0, y0, x1, y1) => {
        stop();
        if (Math.abs(x1 - x0) > 4 && Math.abs(y1 - y0) > 4) fit({ left: Math.min(x0, x1), top: Math.min(y0, y1), right: Math.max(x0, x1), bottom: Math.max(y0, y1) });
      };
      layer.onpointermove = (m) => first && showBox(first.x, first.y, m.clientX, m.clientY);
      layer.onpointerdown = (e) => {
        if (e.button !== 0) return;
        if (first) return done(first.x, first.y, e.clientX, e.clientY);
        const x0 = e.clientX, y0 = e.clientY;
        layer.setPointerCapture(e.pointerId);
        layer.onpointerup = (m) => {
          layer.onpointerup = null;
          if (Math.hypot(m.clientX - x0, m.clientY - y0) > 4) return done(x0, y0, m.clientX, m.clientY);
          first = { x: x0, y: y0 }; // щелчок — первый угол, второй — следующим щелчком
        };
        layer.onpointermove = (m) => showBox(first?.x ?? x0, first?.y ?? y0, m.clientX, m.clientY);
      };
    },
    // с заданием центра: щелчок — эта точка в середину поля
    zCenter() {
      start("zCenter");
      layer.onpointerdown = (e) => {
        if (e.button !== 0) return;
        const p = toSheet(e.clientX, e.clientY);
        stop();
        remember();
        centerOn(p.x, p.y);
      };
    },
    // в динамике: весь лист и рамка прежнего вида; вести — двигать, колёсико — размер, щелчок — показать рамку
    zDynamic() {
      const was = state();
      const z0 = api.zoom(), w0 = scheme.clientWidth / z0, h0 = scheme.clientHeight / z0;
      remember();
      all();
      start("zDynamic");
      let k = 1, at = { x: innerWidth / 2, y: innerHeight / 2 };
      const draw = () => {
        const z = api.zoom(), w = w0 * k * z, h = h0 * k * z;
        showBox(at.x - w / 2, at.y - h / 2, at.x + w / 2, at.y + h / 2);
      };
      const r = layer.getBoundingClientRect();
      at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      draw();
      layer.onpointermove = (m) => {
        at = { x: m.clientX, y: m.clientY };
        draw();
      };
      dynWheel = (e) => {
        k *= Math.exp(e.deltaY * 0.002);
        draw();
      };
      layer.onpointerdown = (e) => {
        if (e.button !== 0) return;
        const p = toSheet(e.clientX, e.clientY);
        end = null;
        stop();
        fitSheet(p.x - (w0 * k) / 2, p.y - (h0 * k) / 2, w0 * k, h0 * k, 1);
      };
      end = () => restore(was); // Esc — как было
    },
    // с заданием масштаба: число в процентах
    zScale() {
      start("zScale");
      layer.hidden = true;
      const ask = document.createElement("label");
      ask.className = "view-ask";
      ask.innerHTML = `<input class="inp" type="number" min="10" max="400" step="10"><span>%</span>`;
      const inp = ask.firstChild;
      inp.value = Math.round(api.zoom() * 100);
      const r = scheme.getBoundingClientRect();
      ask.style.left = r.left + r.width / 2 + "px";
      ask.style.top = r.top + 12 + "px";
      document.body.append(ask);
      inp.focus();
      inp.select();
      end = () => ask.remove();
      inp.onkeydown = (e) => {
        if (e.key === "Escape") return stop();
        if (e.key !== "Enter") return;
        const v = parseFloat(inp.value);
        stop();
        if (v > 0) {
          remember();
          api.zoomTo(v / 100);
        }
      };
      inp.onblur = () => stop();
    },
    // найти: обозначение аппарата — выбран и в середине поля
    zFind() {
      start("zFind");
      layer.hidden = true;
      const ask = document.createElement("label");
      ask.className = "view-ask find";
      ask.innerHTML = `<input class="inp" list="view-tags" spellcheck="false"><datalist id="view-tags"></datalist>`;
      const inp = ask.firstChild;
      ask.lastChild.append(...api.tags().map((t) => Object.assign(document.createElement("option"), { value: t })));
      const r = scheme.getBoundingClientRect();
      ask.style.left = r.left + r.width / 2 + "px";
      ask.style.top = r.top + 12 + "px";
      document.body.append(ask);
      inp.focus();
      end = () => ask.remove();
      inp.onkeydown = (e) => {
        if (e.key === "Escape") return stop();
        if (e.key !== "Enter" || !inp.value.trim()) return;
        // не нашёлся — поле остаётся: поправить и ещё раз
        if (!api.find(inp.value.trim())) return ask.classList.add("miss");
        stop();
      };
      inp.oninput = () => ask.classList.remove("miss");
      inp.onblur = () => stop();
    },
    select: () => stop(), // стрелка — обычная работа с полем
    zExtents: () => fit(union(drawn())),
    zAll: () => all(),
    zObject: () => fit(union(selected())),
    zPrev() {
      const s = back[api.key()];
      if (s?.length) restore(s.pop());
    },
  };
  // весь лист — сетка со всеми столбцами и строками
  function all() {
    fit(union(api.el().children));
  }

  return {
    run: (k) => RUN[k](),
    stop,
    wheel,
    remember,
    tool: () => tool,
    hasPrev: () => !!back[api.key()]?.length,
    hasSelected: () => !!union(selected()),
  };
}
