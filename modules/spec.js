// Спецификация: что отмечено галочкой в «Компонентах», сведено по артикулам. Строка — ссылка на компонент.
import { t, getLang } from "../core/i18n.js";
import { UI, icon } from "../core/symbols.js";
import { famName } from "../core/families.js";
import { build, fixed } from "../core/spec.js";
import { listed, canSpec } from "../core/components.js";
import { writeXls, saveXls } from "../core/xls.js";

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const COLS = [["№", 44], ["spTags", 210], ["mkN", 70], ["spUnit", 50], ["spCat", 180], ["spDesc", 0], ["spMfg", 130]];

export function createSpec(ctx, el, calcMod) {
  el.className = "marking";
  const tags = (x) => x.blocks.map((b) => b.attrs.TAG1).filter(Boolean).join(", ");
  const unit = (x) => t(x.fam === "W0" ? "spM" : "spPcs");
  const name = (x) => x.desc || famName(x.fam, getLang());

  function render() {
    const top = el.querySelector(".cat-wrap")?.scrollTop || 0;
    el.innerHTML = "";
    if (!ctx.p) return;
    const list = build(ctx.p), main = h("div", "mark-main"), bar = h("div", "cat-bar");
    const count = h("span", "muted mark-count");
    count.textContent = `${t("spRows")} ${list.length} · ${t("components").toLowerCase()} ${list.reduce((s, x) => s + x.blocks.length, 0)}`;
    const btn = (ic, k, on, fn) => {
      const b = h("button", "ibtn" + (on ? "" : " pale"), UI[ic]);
      b.title = t(k);
      b.onclick = () => on && fn();
      bar.append(b);
    };
    const all = listed(ctx.p), rest = all.filter((b) => b.attrs.CAT && !b.spec && canSpec(b));
    bar.append(count, h("span", "sp-gap"));
    btn("fromProjects", "spAll", rest.length, () => {
      for (const b of rest) b.spec = true;
      ctx.change();
    });
    btn("trash", "spClear", list.length, () => {
      for (const b of all) delete b.spec;
      ctx.change();
    });
    const out = h("button", "tbtn", `${UI.save}<span>${t("mkExport")}</span>`);
    out.onclick = () => exportXls(list);
    bar.append(out);
    const wrap = h("div", "cat-wrap"), table = h("table", "cat-table mark-table spec-table");
    table.innerHTML = `<colgroup>${COLS.map(([, w]) => `<col${w ? ` style="width:${w}px"` : ""}>`).join("")}</colgroup><thead><tr>${COLS.map(([k]) => `<th>${k === "№" ? k : t(k)}</th>`).join("")}</tr></thead><tbody></tbody>`;
    table.style.minWidth = COLS.reduce((s, c) => s + (c[1] || 220), 0) + "px";
    const pick = ctx.sel.type === "block" ? ctx.p.blocks[ctx.sel.id]?.of || ctx.sel.id : null;
    list.forEach((x, i) => {
      const tr = h("tr"), one = x.blocks[0];
      if (x.blocks.some((b) => b.id === pick)) tr.className = "on";
      const cell = (text, cls) => {
        const td = h("td", cls);
        td.textContent = text;
        td.title = text;
        tr.append(td);
        return td;
      };
      cell(i + 1, "muted");
      cell(tags(x)).insertAdjacentHTML("afterbegin", icon(x.fam));
      // количество одной детали правится; у клеммника и кабеля считается, у нескольких аппаратов — это их число
      if (x.blocks.length === 1 && !fixed(one)) {
        const inp = Object.assign(h("input", "inp sp-qty"), { type: "number", min: 1, value: x.qty });
        inp.onclick = (e) => e.stopPropagation();
        inp.onchange = () => {
          const v = Math.max(1, Math.round(+inp.value) || 1);
          if (v === 1) delete one.qty;
          else one.qty = v;
          ctx.change();
        };
        inp.onkeydown = (e) => e.key === "Enter" && inp.blur();
        cell("", "sp-n").append(inp);
      } else cell(x.qty || t("spNoLen"), "sp-n" + (x.qty ? "" : " sp-miss"));
      cell(unit(x));
      cell(x.cat || t("spNoCat"), x.cat ? "" : "sp-miss");
      cell(name(x));
      cell(x.mfg);
      // ещё раз по той же строке — следующий её компонент
      tr.onclick = () => ctx.select({ type: "block", id: x.blocks[(x.blocks.findIndex((b) => b.id === pick) + 1) % x.blocks.length].id });
      table.tBodies[0].append(tr);
    });
    if (!list.length) table.tBodies[0].innerHTML = `<tr class="mark-empty"><td colspan="${COLS.length}" class="muted">${t("spEmpty")}</td></tr>`;
    wrap.append(table);
    main.append(bar, wrap);
    el.append(main);
    wrap.scrollTop = top;
  }

  async function exportXls(list) {
    if (!list.length) return ctx.toast(t("spEmpty"));
    const rows = [COLS.map(([k]) => (k === "№" ? k : t(k))), ...list.map((x, i) => [i + 1, tags(x), x.qty || "", unit(x), x.cat, name(x), x.mfg])];
    const widths = COLS.map((_, i) => Math.min(60, Math.max(5, ...rows.map((r) => String(r[i]).length + 2))));
    if (await saveXls(`${ctx.p.number} ${ctx.p.name} - ${t("spec")}`, writeXls(rows, t("spec"), widths, { head: 1 }))) ctx.toast(`${t("spSaved")}: ${list.length}`);
  }
  function side(title, body, tools) {
    calcMod.side(title, body, tools);
    tools.innerHTML = "";
  }
  return { render, side, removeSelected() {}, showDevice: (id) => ctx.select({ type: "block", id }), place() {}, startDrag() {} };
}
