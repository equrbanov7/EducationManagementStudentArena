// SERVER — mətn-rejimli interfeys (TUI) mühərriki: BIOS quraşdırması, RAID utiliti, OS quraşdırıcıları eyni
// mexanizmlə işləyir. Vəziyyət (`st`) sadə JSON-dur və dünyada saxlanır; tərif (`def`) koddur.
//
// st  = {page, focus /*widget id*/, values:{}, dialog:null|{id,title,lines,buttons:[{id,label}],focus}, error:""}
// def = {theme, nav:"tabs"|"wizard"|"menu", title(ctx), order:[pageId], pages:{[id]:{title, help?, widgets(ctx,st)→[w]}},
//        onAction(ctx,st,id,w), onChange?(ctx,st,id,value,w), onDialog?(ctx,st,dialogId,buttonId), onKey?(ctx,st,key)→bool,
//        keys?(ctx,st)→[{key,label}]}
// widget = {t:"info"|"sep"|"choice"|"text"|"check"|"action"|"button"|"progress"|"log"|"table", id?, label?, value?, …}
//
// input action: {key:"up"|"down"|"left"|"right"|"enter"|"esc"|"tab"|"btab"|"space"|"backspace"|"f1".."f12"|"+"|"-"}
//             | {text:"abc"} (fokusdakı mətn sahəsinə yazır) | {set:value, id?} (sahəni birbaşa doldurur — başsız skriptlər)
//             | {focus:id} | {action:id} (düyməni/menyu bəndini birbaşa işə salır)

const FOCUSABLE = new Set(["choice", "text", "check", "action", "button"]);
const focusable = w => FOCUSABLE.has(w.t) && !w.disabled;

export function newState(def, page) {
    return {page: page || def.order[0], focus: null, values: {}, dialog: null, error: ""};
}

function widgetsOf(def, st, ctx) {
    const page = def.pages[st.page] || def.pages[def.order[0]];
    const list = (page.widgets(ctx, st) || []).filter(Boolean);
    const foc = list.filter(focusable);
    if (!foc.some(w => w.id === st.focus)) st.focus = foc[0]?.id ?? null;
    return {page, list, foc};
}

export function openDialog(st, id, title, lines, buttons = [{id: "ok", label: "OK"}], extra = {}) {
    st.dialog = {id, title, lines: [].concat(lines), buttons, focus: extra.focus ?? 0, ...extra};
}

function setValue(def, st, ctx, w, value) {
    st.error = "";
    if (def.onChange && def.onChange(ctx, st, w.id, value, w) === true) return;
    st.values[w.id] = value;
}

function cycle(def, st, ctx, w, dir) {
    const opts = (w.options || []).filter(o => !o.disabled);
    if (!opts.length) return;
    const i = opts.findIndex(o => o.v === w.value);
    setValue(def, st, ctx, w, opts[(i + dir + opts.length) % opts.length].v);
}

function move(st, foc, dir) {
    if (!foc.length) return;
    const i = foc.findIndex(w => w.id === st.focus);
    st.focus = foc[(i + dir + foc.length) % foc.length].id;
}

function dialogInput(def, st, ctx, action) {
    const dlg = st.dialog;
    const n = dlg.buttons.length;
    const key = action.key;
    if (action.action) {
        const idx = dlg.buttons.findIndex(b => b.id === action.action);
        if (idx < 0) return false;
        st.dialog = null;
        def.onDialog?.(ctx, st, dlg.id, dlg.buttons[idx].id, dlg);
        return true;
    }
    if (key === "left" || key === "up" || key === "btab") dlg.focus = (dlg.focus - 1 + n) % n;
    else if (key === "right" || key === "down" || key === "tab") dlg.focus = (dlg.focus + 1) % n;
    else if (key === "enter" || key === "space") {
        st.dialog = null;
        def.onDialog?.(ctx, st, dlg.id, dlg.buttons[dlg.focus].id, dlg);
    } else if (key === "esc") {
        st.dialog = null;
        const cancel = dlg.buttons.find(b => b.id === "cancel" || b.id === "no");
        def.onDialog?.(ctx, st, dlg.id, cancel ? cancel.id : "esc", dlg);
    } else return false;
    return true;
}

/** Bir giriş hadisəsini emal edir. → true (vəziyyət dəyişdi) | false (nəzərə alınmadı) */
export function input(def, st, ctx, action) {
    if (!action) return false;
    if (st.dialog) return dialogInput(def, st, ctx, action);
    const {list, foc} = widgetsOf(def, st, ctx);
    if (action.focus !== undefined) {
        if (!foc.some(w => w.id === action.focus)) return false;
        st.focus = action.focus;
        return true;
    }
    if (action.action !== undefined) {
        const w = list.find(x => x.id === action.action && (x.t === "action" || x.t === "button"));
        if (!w || w.disabled) return false;
        st.focus = w.id; st.error = "";
        def.onAction(ctx, st, w.id, w);
        return true;
    }
    if (action.set !== undefined) {
        const w = list.find(x => x.id === (action.id ?? st.focus));
        if (!w || !focusable(w)) return false;
        if (w.t === "choice" && !(w.options || []).some(o => o.v === action.set && !o.disabled)) return false;
        st.focus = w.id;
        setValue(def, st, ctx, w, w.t === "check" ? !!action.set : w.t === "text" ? String(action.set) : action.set);
        return true;
    }
    const cur = foc.find(w => w.id === st.focus) || null;
    if (action.text !== undefined) {
        if (!cur || cur.t !== "text") return def.onKey ? !!def.onKey(ctx, st, action.text) : false;
        const next = (String(cur.value ?? "") + action.text).slice(0, cur.max || 64);
        setValue(def, st, ctx, cur, next);
        return true;
    }
    const key = action.key;
    if (def.onKey && /^f\d+$/.test(key || "") && def.onKey(ctx, st, key)) return true;
    switch (key) {
        case "up": case "btab": move(st, foc, -1); return true;
        case "down": case "tab": move(st, foc, 1); return true;
        case "left": case "right": {
            const dir = key === "left" ? -1 : 1;
            if (def.nav === "tabs") {
                const i = def.order.indexOf(st.page);
                st.page = def.order[(i + dir + def.order.length) % def.order.length];
                st.focus = null; st.error = "";
            } else if (cur?.t === "choice") cycle(def, st, ctx, cur, dir);
            else if (cur?.t === "button") move(st, foc, dir);
            return true;
        }
        case "+": case "-":
            if (cur?.t === "choice") { cycle(def, st, ctx, cur, key === "+" ? 1 : -1); return true; }
            if (cur?.t === "text") { setValue(def, st, ctx, cur, (String(cur.value ?? "") + key).slice(0, cur.max || 64)); return true; }
            return false;
        case "space":
            if (cur?.t === "text") { setValue(def, st, ctx, cur, (String(cur.value ?? "") + " ").slice(0, cur.max || 64)); return true; }
            // fallthrough
        case "enter":
            if (!cur) return def.onKey ? !!def.onKey(ctx, st, key) : false;
            if (cur.t === "choice") cycle(def, st, ctx, cur, 1);
            else if (cur.t === "check") setValue(def, st, ctx, cur, !cur.value);
            else if (cur.t === "text") move(st, foc, 1);
            else { st.error = ""; def.onAction(ctx, st, cur.id, cur); }
            return true;
        case "backspace":
            if (cur?.t === "text") { setValue(def, st, ctx, cur, String(cur.value ?? "").slice(0, -1)); return true; }
            return false;
        case "esc":
            return def.onKey ? !!def.onKey(ctx, st, "esc") : false;
        default:
            return false;
    }
}

/** Ekran modeli (saf JSON) — UI bunu çəkir; testlər bunun üzərində yoxlayır. */
export function view(def, st, ctx) {
    const {page, list} = widgetsOf(def, st, ctx);
    const idx = def.order.indexOf(st.page);
    const cur = list.find(w => w.id === st.focus);
    return {
        kind: "tui", theme: def.theme, title: def.title(ctx, st), page: st.page, pageTitle: page.title || "",
        tabs: def.nav === "tabs" ? def.order.map(id => ({id, title: def.pages[id].title, active: id === st.page})) : null,
        step: def.nav === "wizard" && idx >= 0 ? {n: idx + 1, total: def.order.length} : null,
        widgets: list.map(w => ({...w, focused: !st.dialog && w.id !== undefined && w.id === st.focus})),
        help: cur?.hint || page.help || "",
        error: st.error || "",
        keys: def.keys ? def.keys(ctx, st) : [],
        dialog: st.dialog ? {...st.dialog} : null,
    };
}

/** Başsız doldurma: {id: value} — hər biri {set} kimi tətbiq olunur. → tətbiq olunmayan id-lər */
export function fill(def, st, ctx, values) {
    const missed = [];
    for (const [id, value] of Object.entries(values || {})) if (!input(def, st, ctx, {set: value, id})) missed.push(id);
    return missed;
}

/** Ekran modelini düz mətnə çevirir (testlər, BMC uzaq konsolunun mətn rejimi, əlçatanlıq). */
export function toText(model) {
    if (!model) return "";
    if (model.kind === "text") return (model.lines || []).map(l => (typeof l === "string" ? l : l.text)).join("\n");
    if (model.kind !== "tui") return model.kind || "";
    const out = [`== ${model.title} ==`];
    if (model.tabs) out.push(model.tabs.map(t => (t.active ? `[${t.title}]` : t.title)).join("  "));
    else if (model.pageTitle) out.push(model.pageTitle);
    for (const w of model.widgets) {
        const mark = w.focused ? "> " : "  ";
        if (w.t === "info") out.push(...[].concat(w.lines || w.text || "").map(x => `  ${x}`));
        else if (w.t === "choice") out.push(`${mark}${w.label}: [${(w.options.find(o => o.v === w.value) || {}).label ?? w.value}]`);
        else if (w.t === "text") out.push(`${mark}${w.label}: ${w.secret ? "*".repeat(String(w.value || "").length) : w.value ?? ""}`);
        else if (w.t === "check") out.push(`${mark}[${w.value ? "X" : " "}] ${w.label}`);
        else if (w.t === "action" || w.t === "button") out.push(`${mark}<${w.label}>${w.right ? "  " + w.right : ""}`);
        else if (w.t === "progress") out.push(`  ${w.label || ""} ${Math.floor(w.pct)}%`);
        else if (w.t === "log") out.push(...(w.lines || []).map(x => `  ${x}`));
        else if (w.t === "table") out.push(...[w.head, ...w.rows].filter(Boolean).map(r => "  " + r.join(" | ")));
    }
    if (model.error) out.push(`! ${model.error}`);
    if (model.dialog) out.push(`[${model.dialog.title}] ${model.dialog.lines.join(" ")} (${model.dialog.buttons.map(b => b.label).join("/")})`);
    return out.join("\n");
}
