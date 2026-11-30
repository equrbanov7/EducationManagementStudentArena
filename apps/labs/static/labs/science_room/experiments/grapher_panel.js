// Riyaziyyat · Funksiya qrafikləri — yan panel və jurnal: funksiya sahəsi + siyahı (rəng, göstər/gizlət,
// sil), parametr sürgüləri (▶ canlandırma), hazır nümunələr, alətlər, sürüş, təhlil, pəncərə idarəsi,
// jurnal və qiymətlər cədvəli. Bütün DOM panel API-si və createElement ilə qurulur (inline style/JS yoxdur).
import {KEYS, MAX_FNS, PRESETS} from "./grapher_presets.js";

const SVG = "http://www.w3.org/2000/svg";
const ICONS = {
    eye: ["M1.5 8s2.4-4.3 6.5-4.3S14.5 8 14.5 8s-2.4 4.3-6.5 4.3S1.5 8 1.5 8z", "M8 6.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 0 0 0-3.6z"],
    eyeOff: ["M1.5 8s2.4-4.3 6.5-4.3S14.5 8 14.5 8s-2.4 4.3-6.5 4.3S1.5 8 1.5 8z", "M2.5 13.5l11-11"],
    trash: ["M3 4.5h10", "M6.2 4.5V3h3.6v1.5", "M4.3 4.5l.6 8.5h6.2l.6-8.5", "M6.8 7v3.5", "M9.2 7v3.5"],
};
function icon(name) {
    const svg = document.createElementNS(SVG, "svg");
    for (const [k, v] of Object.entries({viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"})) svg.setAttribute(k, v);
    for (const d of ICONS[name]) { const p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); svg.append(p); }
    return svg;
}
export const STEPS = [0.25, 0.5, 1, 2];

export function buildPanel(ctx, st, ride, api, N) {
    const {side, bottom} = ctx, el = side.el, ui = {sliders: {}};
    const show = (node, on) => { node.style.display = on ? "" : "none"; };

    // ── funksiyalar ──────────────────────────────────────────────────────
    const secF = side.section("Funksiyalar");
    ui.input = secF.input({
        label: "Yeni funksiya", prefix: "y =", placeholder: "x² − 4", maxLength: 80, insert: KEYS, submitLabel: "Qur",
        hint: "Yazın və Enter basın. x-dən başqa hərflər (a, b, k …) sürgüyə çevrilir.",
        onInput: api.preview, onSubmit: api.submit,
    });
    const inputLabel = ui.input.el.querySelector("label");
    const listBox = el("div");
    Object.assign(listBox.style, {display: "grid", gap: ".35rem"});
    listBox.setAttribute("role", "radiogroup"); listBox.setAttribute("aria-label", "Funksiyalar");
    secF.host.append(listBox);
    const addBtn = secF.button({label: "Yeni funksiya", icon: "+", onClick: api.newFn});
    function mini(name, title, onClick) {
        const b = el("button", "lab-input-key");
        b.type = "button"; b.title = title; b.setAttribute("aria-label", title);
        Object.assign(b.style, {display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: "2.1rem", flex: "none"});
        b.append(icon(name));
        b.addEventListener("click", onClick);
        return b;
    }
    ui.renderList = () => {
        listBox.replaceChildren(...st.fns.map(f => {
            const name = `y = ${f.c.text}`, row = el("div", "lab-row");
            Object.assign(row.style, {flexWrap: "nowrap", alignItems: "center"});
            const chip = el("button", "lab-chip");
            chip.type = "button"; chip.title = name;
            chip.setAttribute("role", "radio"); chip.setAttribute("aria-checked", String(f.id === st.sel));
            const on = f.id === st.sel;
            Object.assign(chip.style, {flex: "1 1 auto", minWidth: "0", justifyContent: "flex-start", borderRadius: ".6rem", opacity: f.visible ? "1" : ".55", color: "inherit",
                background: on ? `color-mix(in srgb, ${f.color} 13%, #fff)` : "", borderColor: on ? f.color : "", boxShadow: on ? `inset 4px 0 0 ${f.color}` : ""});
            const dot = el("span", "lab-chip-dot");
            Object.assign(dot.style, {background: f.color, flex: "none"});
            const text = el("span", null, name);
            Object.assign(text.style, {overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"});
            chip.append(dot, text);
            chip.addEventListener("click", () => api.select(f.id));
            row.append(chip, mini(f.visible ? "eye" : "eyeOff", `${f.visible ? "Gizlət" : "Göstər"}: ${name}`, () => api.toggle(f.id)), mini("trash", `Sil: ${name}`, () => api.remove(f.id)));
            return row;
        }));
        addBtn.disable(st.fns.length >= MAX_FNS);
        const editing = st.fns.find(f => f.id === st.editing);
        inputLabel.textContent = editing ? `Funksiya ${st.fns.indexOf(editing) + 1} — düzəliş` : `Yeni funksiya (${st.fns.length}/${MAX_FNS})`;
    };

    // ── parametrlər ──────────────────────────────────────────────────────
    const secP = side.section("Parametrlər");
    const paramBox = el("div");
    Object.assign(paramBox.style, {display: "grid", gap: ".6rem"});
    secP.host.append(paramBox);
    const pp = ctx.kit.createPanel(paramBox);
    ui.renderParams = names => {
        pp.clear(); ui.sliders = {};
        if (!names.length) { pp.note("Düsturda x-dən başqa hərf yazın (məsələn: a·x² + b) — hər hərf üçün sürgü və ▶ canlandırma düyməsi yaranacaq."); return; }
        for (const name of names) {
            const row = pp.row();
            Object.assign(row.host.style, {flexWrap: "nowrap", alignItems: "end"});
            const s = row.slider({label: `Parametr ${name}`, min: -10, max: 10, step: 0.1, value: st.scope[name], format: v => `${name} = ${N(v, 1)}`,
                onInput: v => api.setParam(name, v), onChange: () => ctx.changed()});
            Object.assign(s.el.style, {flex: "1 1 auto", minWidth: "0"});
            const b = row.button({label: "▶", title: `${name} parametrini canlandır`, onClick: () => api.toggleAnim(name)});
            b.el.setAttribute("aria-label", `${name} parametrini canlandır`);
            Object.assign(b.el.style, {flex: "none", minWidth: "2.5rem", padding: ".3rem"});
            ui.sliders[name] = {s, b};
            ui.setAnim(name, !!st.anim[name]);
        }
    };
    ui.setParam = (name, v) => ui.sliders[name]?.s.set(v);
    ui.setAnim = (name, on) => {
        const b = ui.sliders[name]?.b;
        if (!b) return;
        b.setLabel(on ? "■" : "▶"); b.el.classList.toggle("is-primary", on); b.el.setAttribute("aria-pressed", String(on));
    };

    // ── hazır nümunələr ──────────────────────────────────────────────────
    ui.presets = side.section("Hazır nümunələr").chips({options: PRESETS.map(p => ({value: p.value, label: p.label})), value: null, onChange: api.preset});

    // ── alətlər ──────────────────────────────────────────────────────────
    const secT = side.section("Alətlər");
    ui.tTrace = secT.toggle({label: "İz nöqtəsi (əyri üzrə sürüşür)", value: st.trace.on, onChange: v => api.tool("trace", v)});
    ui.traceX = secT.slider({label: "İz nöqtəsi: x", min: -10, max: 10, step: 0.05, value: st.trace.x, format: v => `x = ${N(v)}`, onInput: v => api.traceX(v), onChange: () => ctx.changed()});
    ui.tTangent = secT.toggle({label: "Toxunan və meyl (törəmə)", value: st.tangent, onChange: v => api.tool("tangent", v)});
    ui.tArea = secT.toggle({label: "Sahə (inteqral)", value: st.area.on, onChange: v => api.tool("area", v)});
    ui.boundA = secT.slider({label: "Sərhəd a", min: -10, max: 10, step: 0.1, value: st.area.a, format: v => `a = ${N(v, 1)}`, onInput: v => api.bound("a", v), onChange: () => ctx.changed()});
    ui.boundB = secT.slider({label: "Sərhəd b", min: -10, max: 10, step: 0.1, value: st.area.b, format: v => `b = ${N(v, 1)}`, onInput: v => api.bound("b", v), onChange: () => ctx.changed()});
    ui.tMarkers = secT.toggle({label: "Xüsusi nöqtələr (sıfır, ekstremum, kəsişmə)", value: st.markers, onChange: v => api.tool("markers", v)});
    secT.note("Jurnala yaz (seçilmiş funksiya):");
    const rec = secT.row();
    rec.button({label: "Sıfırlar", onClick: () => api.record("zero")});
    rec.button({label: "Ekstremumlar", onClick: () => api.record("extrema")});
    rec.button({label: "Kəsişmələr", onClick: () => api.record("isect")});
    rec.button({label: "İz nöqtəsi", kind: "primary", onClick: () => api.record("trace")});
    ui.recArea = rec.button({label: "İnteqral", onClick: () => api.record("area")});

    // ── qrafik üzrə sür ──────────────────────────────────────────────────
    const secR = side.section("Qrafik üzrə sür");
    const rr = secR.row();
    ui.rideBtn = rr.button({label: "Sür", icon: "▶", kind: "primary", onClick: api.rideToggle});
    ui.tCart = rr.toggle({label: "Araba", value: ride.show, onChange: v => api.ride("show", v)});
    ui.rideX = secR.slider({label: "Başlanğıc yer x₀", min: -10, max: 10, step: 0.1, value: ride.x0, format: v => `x₀ = ${N(v, 1)}`, onInput: v => api.ride("x0", v), onChange: () => ctx.changed()});
    ui.rideV = secR.slider({label: "Başlanğıc sürət v₀", min: -10, max: 10, step: 0.5, value: ride.v0, format: v => `${N(v, 1)} m/s`, onInput: v => api.ride("v0", v), onChange: () => ctx.changed()});
    ui.rideMu = secR.slider({label: "Sürtünmə μ", min: 0, max: 1, step: 0.05, value: ride.mu, format: v => N(v), onInput: v => api.ride("mu", v), onChange: () => ctx.changed()});
    ui.rideRead = secR.readouts([
        {id: "v", label: "Sürət |v|", unit: "m/s", digits: 2, color: "#dc2626"}, {id: "h", label: "Hündürlük h", color: "#16a34a"},
    ]);
    secR.note("Oyuncaq model: araba sürtünməsiz məftildəki muncuq kimidir — qrafikdən ayrılmır. 1 vahid = 1 m, g = 9,81 m/s², v² = v₀² + 2g(h₀ − h). Öz dağ yolunuzu funksiya kimi yazın!", "key");

    // ── təhlil ───────────────────────────────────────────────────────────
    ui.read = side.section("Təhlil — seçilmiş funksiya").readouts([
        {id: "fn", label: "Funksiya", wide: true},
        {id: "domain", label: "Təyin oblastı (pəncərədə)", wide: true, color: "#64748b"},
        {id: "zeros", label: "Sıfırlar (y = 0)", wide: true, color: "#16a34a"},
        {id: "yint", label: "Oy ilə kəsişmə", color: "#0891b2"}, {id: "trace", label: "İz nöqtəsi", color: "#7c3aed"},
        {id: "extrema", label: "Ekstremumlar", wide: true, color: "#ea580c"},
        {id: "mono", label: "Monotonluq", wide: true, color: "#2563eb"},
        {id: "slope", label: "Meyl f′(x)", color: "#9333ea"}, {id: "area", label: "İnteqral ∫", color: "#e11d48"},
    ]);

    // ── pəncərə ──────────────────────────────────────────────────────────
    const secW = side.section("Pəncərə");
    const nav = secW.row();
    [["←", "Sola", () => api.pan(1, 0)], ["→", "Sağa", () => api.pan(-1, 0)], ["↑", "Yuxarı", () => api.pan(0, 1)], ["↓", "Aşağı", () => api.pan(0, -1)],
        ["+", "Böyüt", () => api.zoom(1.25)], ["−", "Kiçilt", () => api.zoom(0.8)], ["1:1", "Standart pəncərə", api.home]]
        .forEach(([label, title, onClick]) => { const b = nav.button({label, title, onClick}); b.el.setAttribute("aria-label", title); Object.assign(b.el.style, {minWidth: "2.3rem", padding: ".3rem .5rem"}); });
    ui.tEqual = secW.toggle({label: "Bərabər miqyas (x və y)", value: st.equal, onChange: v => api.tool("equal", v)});
    const sc = secW.row();
    [["x miqyası +", "x", 1.25], ["x miqyası −", "x", 0.8], ["y miqyası +", "y", 1.25], ["y miqyası −", "y", 0.8]]
        .forEach(([label, axis, k]) => { const b = sc.button({label, onClick: () => api.scale(axis, k)}); Object.assign(b.el.style, {fontSize: ".78rem", padding: ".25rem .5rem", minHeight: "2rem"}); });
    ui.tDark = secW.toggle({label: "Tünd lövhə", value: st.dark, onChange: v => api.tool("dark", v)});
    side.section("Necə işləyir").note("Boş yeri sürükləyin — müstəvi sürüşür; siçan çarxı göstəricinin altına böyüdür (Shift — yalnız x, Alt — yalnız y). Əyriyə klikləyin — seçilir, iz nöqtəsi onun üzərində sürüşür. Xüsusi nöqtəyə (○ sıfır, ▲▼ ekstremum, ● kəsişmə) klik — jurnala yazılır. Lövhə seçiləndə ox düymələri, + və − də işləyir.");

    // ── jurnal və qiymətlər cədvəli ──────────────────────────────────────
    const secJ = bottom.section("Jurnal — qeyd olunan nöqtələr");
    secJ.host.style.alignContent = "start";
    ui.table = secJ.table({columns: ["#", "Növ", "x", "y", "Qeyd", "Funksiya [parametrlər]"], max: 60, empty: "Hələ nöqtə yoxdur — qrafikdəki xüsusi nöqtəyə klikləyin."});
    ui.table.el.querySelector("table").style.whiteSpace = "nowrap";
    const jr = secJ.row();
    jr.button({label: "Son sətri sil", onClick: api.undoRow});
    jr.button({label: "Jurnalı təmizlə", kind: "danger", onClick: api.clearJournal});
    ui.journal = rows => ui.table.load(rows.map((r, i) => [i + 1, ...r.cells]));
    const secV = bottom.section("Qiymətlər cədvəli (x = −5 … 5)");
    secV.host.style.alignContent = "start";
    ui.step = secV.slider({label: "Addım Δx", min: 0, max: STEPS.length - 1, step: 1, value: Math.max(0, STEPS.indexOf(st.step)), format: i => `Δx = ${N(STEPS[i])}`,
        onInput: i => api.step(STEPS[i]), onChange: () => ctx.changed()});
    let vt = null, vtKey = null;
    ui.values = (cols, rows) => {
        const key = cols.join("|");
        if (key !== vtKey) { vt?.el.remove(); vt = secV.table({columns: cols, max: 60, empty: "Göstərilən funksiya yoxdur."}); vtKey = key; }
        vt.load(rows);
    };

    /** Vəziyyətdən (bərpa / sıfırlama / nümunə) bütün idarə elementlərini yenilə. */
    ui.sync = () => {
        ui.tTrace.set(st.trace.on); ui.traceX.set(st.trace.x); ui.tTangent.set(st.tangent); ui.tArea.set(st.area.on);
        ui.boundA.set(st.area.a); ui.boundB.set(st.area.b); ui.tMarkers.set(st.markers); ui.tEqual.set(st.equal); ui.tDark.set(st.dark);
        ui.tCart.set(ride.show); ui.rideX.set(ride.x0); ui.rideV.set(ride.v0); ui.rideMu.set(ride.mu);
        ui.step.set(Math.max(0, STEPS.indexOf(st.step)));
        show(ui.traceX.el, st.trace.on); show(ui.boundA.el, st.area.on); show(ui.boundB.el, st.area.on); show(ui.recArea.el, st.area.on);
        ui.rideBtn.setLabel(ride.on ? "Dayandır" : "Sür");
        ui.rideBtn.el.querySelector(".lab-btn-ico").textContent = ride.on ? "■" : "▶";
    };
    return ui;
}
