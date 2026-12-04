// SERVER UI — mətn-rejimli ekranların (POST, BIOS, RAID utiliti, quraşdırıcılar, vHost konsolu) DOM təsviri.
// Model sim/server/screens.js-dən gəlir; burada yalnız çəkilir. Siçan da işləyir: bəndə klik — fokus, fokusdakı bəndə
// klik — Enter (real BIOS-da siçan olmur, amma planşetdə klaviaturasız keçmək mümkün olmalıdır).
import {h} from "../dom.js";

const OK_TAG = "[  OK  ]";
function lineEl(line) {
    if (typeof line === "string") return h("div", {class: "itl-srv-ln"}, line || "\u00a0");
    if (line.cls === "ok-tag" && line.text.startsWith(OK_TAG)) return h("div", {class: "itl-srv-ln"}, "[", h("span", {class: "itl-srv-oktag"}, "  OK  "), "]", line.text.slice(OK_TAG.length));
    return h("div", {class: ["itl-srv-ln", line.cls && `is-${line.cls}`]}, line.text || "\u00a0");
}

/** Düymə işarələri sətri (klaviatura qısayolları kliklə də işləsin). */
export function keyBar(keys, send) {
    return h("div", {class: "itl-srv-keys", role: "toolbar", "aria-label": "Klaviatura düymələri"},
        (keys || []).map(k => h("button", {type: "button", class: "itl-srv-key", tabindex: "-1", "aria-label": k.label, onClick: () => send({key: k.key})}, k.label)));
}

/** Mətn ekranı (POST, kernel jurnalı…). Düymə sətri ayrıca çəkilir ki, hər kadrda yenilənən ekranda kliklər itməsin. */
export function renderText(model) {
    const body = h("div", {class: ["itl-srv-text", `is-${model.theme || "post"}`], role: "document", "aria-label": "Server ekranı"}, (model.lines || []).map(lineEl));
    if (typeof model.progress === "number") body.append(h("div", {class: "itl-srv-postbar", "aria-hidden": "true"}, h("i", {vars: {"--p": `${Math.round(model.progress * 100)}%`}})));
    return h("div", {class: ["itl-srv-scr", `is-${model.theme || "post"}`]}, body);
}

function widgetEl(w, send) {
    const cls = ["itl-srv-w", `is-${w.t}`, w.focused && "is-focus", w.disabled && "is-disabled", w.cls && `is-${w.cls}`];
    const click = () => { if (w.disabled) return; if (!w.focused) send({focus: w.id}); if (w.t === "action" || w.t === "button") send({action: w.id}); else if (w.t !== "text") send({key: "enter"}); };
    switch (w.t) {
        case "sep": return h("div", {class: "itl-srv-sep", "aria-hidden": "true"});
        case "info": return h("div", {class: cls}, [].concat(w.lines || w.text || "").map(x => h("div", null, x || " ")));
        case "log": return h("div", {class: cls}, (w.lines || []).map(x => h("div", null, x)));
        case "progress": return h("div", {class: cls, role: "progressbar", "aria-valuenow": Math.floor(w.pct), "aria-valuemin": "0", "aria-valuemax": "100"},
            h("div", {class: "itl-srv-bar"}, h("i", {vars: {"--p": `${Math.max(0, Math.min(100, w.pct))}%`}})), h("div", {class: "itl-srv-barlabel"}, h("span", null, w.label || ""), h("b", null, `${Math.floor(w.pct)}%`)));
        case "table": return h("table", {class: "itl-srv-table"}, w.head && h("thead", null, h("tr", null, w.head.map(c => h("th", null, c)))), h("tbody", null, w.rows.map(r => h("tr", null, r.map(c => h("td", null, c))))));
        case "choice": {
            const cur = (w.options || []).find(o => o.v === w.value);
            return h("div", {class: cls, onClick: click}, h("span", {class: "itl-srv-lbl"}, w.label), h("span", {class: "itl-srv-val"}, `[${cur ? cur.label : w.value ?? ""}]`));
        }
        case "text": {
            const val = w.secret ? "•".repeat(String(w.value || "").length) : String(w.value ?? "");
            return h("div", {class: cls, onClick: click}, h("span", {class: "itl-srv-lbl"}, w.label), h("span", {class: "itl-srv-val is-edit"}, val, w.focused ? h("i", {class: "itl-srv-caret", "aria-hidden": "true"}) : null));
        }
        case "check": return h("div", {class: cls, onClick: click}, h("span", {class: "itl-srv-box"}, w.value ? "[X]" : "[ ]"), h("span", {class: "itl-srv-lbl"}, w.label));
        case "action": return h("div", {class: cls, onClick: click}, h("span", {class: "itl-srv-lbl"}, w.label), w.right ? h("span", {class: "itl-srv-right"}, w.right) : null);
        case "button": return h("button", {type: "button", tabindex: "-1", class: cls, onClick: click}, `[ ${w.label} ]`);
        default: return null;
    }
}

export function renderTui(model, send) {
    const rows = [];
    let buttons = null;
    for (const w of model.widgets) {
        if (w.t === "button") { if (!buttons) { buttons = h("div", {class: "itl-srv-btnrow"}); rows.push(buttons); } buttons.append(widgetEl(w, send)); continue; }
        buttons = null;
        const el = widgetEl(w, send);
        if (el) rows.push(el);
    }
    const head = h("div", {class: "itl-srv-tui-head"}, h("span", null, model.title), model.step ? h("span", {class: "itl-srv-step"}, `${model.step.n} / ${model.step.total}`) : null);
    const tabs = model.tabs ? h("div", {class: "itl-srv-tui-tabs", role: "tablist"}, model.tabs.map(t => h("span", {class: ["itl-srv-tab", t.active && "is-on"], role: "tab", "aria-selected": t.active ? "true" : "false"}, t.title))) : null;
    const main = h("div", {class: "itl-srv-tui-main"}, !model.tabs && model.pageTitle ? h("div", {class: "itl-srv-tui-title"}, model.pageTitle) : null, rows,
        model.error ? h("div", {class: "itl-srv-tui-err", role: "alert"}, model.error) : null);
    const help = h("aside", {class: "itl-srv-tui-help", "aria-label": "Kömək"}, model.help || "");
    const root = h("div", {class: ["itl-srv-scr", "itl-srv-tui", `is-${model.theme}`], role: "application", "aria-label": model.title},
        head, tabs, h("div", {class: "itl-srv-tui-body"}, main, help), keyBar(model.keys, send));
    if (model.dialog) {
        const d = model.dialog;
        root.append(h("div", {class: "itl-srv-dlg-wrap"}, h("div", {class: "itl-srv-dlg", role: "alertdialog", "aria-label": d.title},
            h("div", {class: "itl-srv-dlg-title"}, d.title), h("div", {class: "itl-srv-dlg-body"}, d.lines.map(x => h("div", null, x))),
            h("div", {class: "itl-srv-btnrow"}, d.buttons.map((b, i) => h("button", {type: "button", tabindex: "-1", class: ["itl-srv-w", "is-button", i === d.focus && "is-focus"], onClick: () => send({action: b.id})}, `[ ${b.label} ]`))))));
    }
    return root;
}
