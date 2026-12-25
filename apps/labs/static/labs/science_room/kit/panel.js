// Yan panel (Parametrlər / Ölçmələr) üçün DOM komponentləri: bölmə, sürgü, seçim çipləri,
// açar, düymə, göstəricilər, qrafik və ölçmə jurnalı cədvəli. Native <select> YOXDUR —
// seçimlər çip qrupu kimidir (layihə qaydası). Hər komponent {el, set, get} qaytarır.

let uid = 0;
// Chrome-un ICU-su «az» üçün onluq nöqtə verir («2.5») — ayırıcını özümüz qoyuruq (həmişə vergül).
const nf = new Intl.NumberFormat("en-US", {maximumFractionDigits: 3, useGrouping: false});
export const fmt = (v, digits) => (typeof v === "number"
    ? (digits != null ? v.toFixed(digits) : nf.format(v)).replace(".", ",")
    : String(v ?? "—"));

function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
}

export function createPanel(host) {
    const api = {
        host,
        clear() { host.replaceChildren(); },
        section(title, {open = true, note} = {}) {
            const box = el("section", "lab-sec");
            if (title) box.append(el("h4", "lab-sec-title", title));
            if (note) box.append(el("p", "lab-note", note));
            host.append(box);
            if (!open) box.dataset.collapsed = "";
            return createPanel(box);
        },
        note(text, kind = "") {
            const p = el("p", "lab-note" + (kind ? " is-" + kind : ""), text);
            host.append(p);
            return {el: p, set(t) { p.textContent = t; }};
        },
        slider({label, min = 0, max = 1, step = 0.01, value = min, unit = "", digits, format, onInput, onChange}) {
            const id = "lab-s" + (++uid);
            const wrap = el("div", "lab-slider");
            const head = el("div", "lab-slider-head");
            const lab = el("label", null, label); lab.htmlFor = id;
            const out = el("output", "lab-slider-out"); out.htmlFor = id;
            head.append(lab, out);
            const input = el("input");
            Object.assign(input, {type: "range", id, min, max, step, value});
            const show = v => {
                const text = format ? format(v) : `${fmt(v, digits)}${unit ? " " + unit : ""}`;
                out.textContent = text;
                input.setAttribute("aria-valuetext", text);
                input.style.setProperty("--fill", `${((v - min) / (max - min)) * 100}%`);
            };
            input.addEventListener("input", () => { show(input.valueAsNumber); onInput?.(input.valueAsNumber); });
            input.addEventListener("change", () => onChange?.(input.valueAsNumber));
            show(Number(value));
            wrap.append(head, input);
            host.append(wrap);
            return {el: wrap, input, get: () => input.valueAsNumber, set(v) { input.value = v; show(input.valueAsNumber); }, disable(d) { input.disabled = d; }};
        },
        chips({label, options, value, onChange, wrap = true}) {
            const box = el("div", "lab-chips-wrap");
            if (label) box.append(el("span", "lab-label", label));
            const group = el("div", "lab-chips" + (wrap ? "" : " is-row"));
            group.setAttribute("role", "radiogroup");
            if (label) group.setAttribute("aria-label", label);
            let current = value;
            const buttons = options.map(opt => {
                const b = el("button", "lab-chip");
                b.type = "button";
                b.setAttribute("role", "radio");
                if (opt.color) { const dot = el("span", "lab-chip-dot"); dot.style.background = opt.color; b.append(dot); }
                b.append(document.createTextNode(opt.label));
                if (opt.title) b.title = opt.title;
                b.addEventListener("click", () => { api_set(opt.value); onChange?.(opt.value); });
                b.addEventListener("keydown", e => {
                    const d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
                    if (!d) return;
                    e.preventDefault();
                    const i = (options.indexOf(opt) + d + options.length) % options.length;
                    buttons[i].focus(); buttons[i].click();
                });
                group.append(b);
                return b;
            });
            function api_set(v) {
                current = v;
                buttons.forEach((b, i) => {
                    const on = options[i].value === v;
                    b.setAttribute("aria-checked", String(on));
                    b.tabIndex = on ? 0 : -1;
                });
                if (!options.some(o => o.value === v) && buttons[0]) buttons[0].tabIndex = 0;
            }
            api_set(value);
            box.append(group);
            host.append(box);
            return {el: box, get: () => current, set: api_set};
        },
        toggle({label, value = false, onChange}) {
            const b = el("button", "lab-toggle");
            b.type = "button";
            b.setAttribute("role", "switch");
            b.append(el("span", "lab-toggle-track"), el("span", "lab-toggle-label", label));
            let on = value;
            const show = () => b.setAttribute("aria-checked", String(on));
            b.addEventListener("click", () => { on = !on; show(); onChange?.(on); });
            show();
            host.append(b);
            return {el: b, get: () => on, set(v) { on = !!v; show(); }};
        },
        button({label, icon, kind = "", onClick, title}) {
            const b = el("button", "lab-btn" + (kind ? " is-" + kind : ""));
            b.type = "button";
            if (icon) b.append(el("span", "lab-btn-ico", icon));
            const text = el("span", null, label);
            b.append(text);
            if (title) b.title = title;
            b.addEventListener("click", e => onClick?.(e));
            host.append(b);
            return {el: b, setLabel(t) { text.textContent = t; }, disable(d) { b.disabled = d; }};
        },
        /** Mətn sahəsi (düstur, tənlik). insert: sahəyə simvol əlavə edən düymələr (planşet üçün). */
        input({label, value = "", placeholder = "", prefix, hint: help, insert, submitLabel, mono = true, maxLength = 120, onInput, onSubmit}) {
            const id = "lab-i" + (++uid);
            const wrap = el("div", "lab-input");
            if (label) { const lab = el("label", "lab-label", label); lab.htmlFor = id; wrap.append(lab); }
            const line = el("div", "lab-input-line");
            if (prefix) line.append(el("span", "lab-input-prefix", prefix));
            const input = el("input", mono ? "is-mono" : "");
            Object.assign(input, {type: "text", id, value, placeholder, maxLength, autocomplete: "off", spellcheck: false});
            input.setAttribute("autocapitalize", "off");
            line.append(input);
            const submit = () => onSubmit?.(input.value.trim());
            if (submitLabel) { const b = el("button", "lab-input-go", submitLabel); b.type = "button"; b.addEventListener("click", submit); line.append(b); }
            wrap.append(line);
            if (insert?.length) {
                const keys = el("div", "lab-input-keys");
                for (const key of insert) {
                    const text = typeof key === "string" ? key : key.label, add = typeof key === "string" ? key : key.insert;
                    const b = el("button", "lab-input-key", text);
                    b.type = "button"; b.tabIndex = -1;
                    b.addEventListener("click", () => {
                        const a = input.selectionStart ?? input.value.length, z = input.selectionEnd ?? a;
                        input.setRangeText(add, a, z, "end"); input.focus(); onInput?.(input.value);
                    });
                    keys.append(b);
                }
                wrap.append(keys);
            }
            const msg = el("p", "lab-input-msg", help || "");
            msg.setAttribute("role", "status");
            wrap.append(msg);
            input.addEventListener("input", () => onInput?.(input.value));
            input.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); submit(); } });
            host.append(wrap);
            return {
                el: wrap, input, get: () => input.value.trim(), focus: () => input.focus(),
                set(v) { input.value = v; },
                /** Xəta (qırmızı) və ya adi izah; boş mətn — ilkin izaha qayıdır. */
                message(text, kind = "") { msg.textContent = text || help || ""; wrap.classList.toggle("is-error", kind === "error" && !!text); wrap.classList.toggle("is-ok", kind === "ok" && !!text); },
            };
        },
        row() {
            const r = el("div", "lab-row");
            host.append(r);
            return createPanel(r);
        },
        readouts(items) {
            const grid = el("dl", "lab-readouts");
            const map = {};
            for (const it of items) {
                const cell = el("div", "lab-readout" + (it.wide ? " is-wide" : ""));
                const dt = el("dt", null, it.label);
                const dd = el("dd", null, "—");
                if (it.color) cell.style.setProperty("--accent", it.color);
                cell.append(dt, dd);
                grid.append(cell);
                map[it.id] = {dd, it};
            }
            host.append(grid);
            return {
                el: grid,
                set(id, value, digits) {
                    const m = map[id];
                    if (!m) return;
                    const unit = m.it.unit ? " " + m.it.unit : "";
                    const text = typeof value === "number" ? fmt(value, digits ?? m.it.digits) + unit : String(value);
                    if (m.dd.textContent !== text) m.dd.textContent = text;
                },
            };
        },
        chart(opts) { const c = createChart(opts); host.append(c.el); return c; },
        table({columns, max = 50, empty = "Hələ ölçmə yoxdur."}) {
            const wrap = el("div", "lab-table-wrap");
            const table = el("table", "lab-table");
            const thead = el("thead"); const tr = el("tr");
            columns.forEach(c => tr.append(el("th", null, c)));
            thead.append(tr);
            const tbody = el("tbody");
            const emptyRow = el("p", "lab-empty", empty);
            table.append(thead, tbody);
            wrap.append(table, emptyRow);
            host.append(wrap);
            let rows = [];
            function render() {
                tbody.replaceChildren(...rows.slice().reverse().map((r, i) => {
                    const row = el("tr");
                    r.forEach(cell => row.append(el("td", null, cell)));
                    if (i === 0) row.className = "is-new";
                    return row;
                }));
                emptyRow.hidden = rows.length > 0;
                table.hidden = rows.length === 0;
            }
            render();
            return {
                el: wrap,
                add(cells) { rows.push(cells.map(c => (typeof c === "number" ? fmt(c) : String(c)))); if (rows.length > max) rows.shift(); render(); },
                clear() { rows = []; render(); },
                rows: () => rows.map(r => r.slice()),
                load(saved) { rows = Array.isArray(saved) ? saved.filter(Array.isArray).map(r => r.map(String)).slice(-max) : []; render(); },
            };
        },
        legend(items) {
            const box = el("div", "lab-legend");
            items.forEach(i => { const s = el("span"); const d = el("i"); d.style.background = i.color; s.append(d, document.createTextNode(i.label)); box.append(s); });
            host.append(box);
            return {el: box};
        },
        el,
    };
    return api;
}

/**
 * Sadə xətti/nöqtə qrafiki. opts: {title, x:{label,min,max}, y:{label,min,max}, series:[{id,label,color,type:"line"|"dots"|"bar"}], height}
 * Ox hədləri verilməyibsə avtomatik genişlənir.
 */
export function createChart({title, x = {}, y = {}, series = [], height = 190}) {
    const box = el("figure", "lab-chart");
    if (title) box.append(el("figcaption", null, title));
    const canvas = el("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", title || "Qrafik");
    box.append(canvas);
    const data = Object.fromEntries(series.map(s => [s.id, []]));
    const extra = {lines: []};
    let pending = false;
    const ro = new ResizeObserver(() => schedule());
    ro.observe(box);
    function bounds() {
        let xmin = x.min, xmax = x.max, ymin = y.min, ymax = y.max;
        const pts = Object.values(data).flat();
        if (xmin == null) xmin = Math.min(0, ...pts.map(p => p[0]));
        if (xmax == null) xmax = Math.max(1, ...pts.map(p => p[0]));
        if (ymin == null) ymin = Math.min(0, ...pts.map(p => p[1]));
        if (ymax == null) ymax = pts.length ? Math.max(1e-9, ...pts.map(p => p[1])) * 1.12 : 1;
        if (xmax === xmin) xmax = xmin + 1;
        if (ymax === ymin) ymax = ymin + 1;
        return {xmin, xmax, ymin, ymax};
    }
    function schedule() { if (!pending) { pending = true; requestAnimationFrame(draw); } }
    function nice(v) { return (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1).replace(/\.0$/, "") : Number(v.toFixed(2)).toString()).replace(".", ","); }
    function draw() {
        pending = false;
        const pad = window.getComputedStyle(box), w = (box.clientWidth - (parseFloat(pad.paddingLeft) || 0) - (parseFloat(pad.paddingRight) || 0)) || 300, h = height;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = w * dpr; canvas.height = h * dpr;
        canvas.style.width = w + "px"; canvas.style.height = h + "px";
        const g = canvas.getContext("2d");
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        const L = 44, R = 10, T = 10, B = 30;
        const {xmin, xmax, ymin, ymax} = bounds();
        const X = v => L + ((v - xmin) / (xmax - xmin)) * (w - L - R);
        const Y = v => h - B - ((v - ymin) / (ymax - ymin)) * (h - T - B);
        g.font = "600 10px system-ui, sans-serif"; g.fillStyle = "#64748b"; g.strokeStyle = "#e2e8f0"; g.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const vy = ymin + ((ymax - ymin) * i) / 4, py = Y(vy);
            g.beginPath(); g.moveTo(L, py); g.lineTo(w - R, py); g.stroke();
            g.textAlign = "right"; g.fillText(nice(vy), L - 5, py + 3);
            const vx = xmin + ((xmax - xmin) * i) / 4, px = X(vx);
            g.textAlign = "center"; g.fillText(nice(vx), px, h - B + 13);
        }
        g.strokeStyle = "#94a3b8"; g.beginPath(); g.moveTo(L, T); g.lineTo(L, h - B); g.lineTo(w - R, h - B); g.stroke();
        g.fillStyle = "#475569"; g.font = "700 10px system-ui, sans-serif";
        if (x.label) { g.textAlign = "right"; g.fillText(x.label, w - R, h - 3); }
        if (y.label) { g.textAlign = "left"; g.fillText(y.label, L + 4, T + 9); }
        for (const ln of extra.lines) {
            g.strokeStyle = ln.color || "#94a3b8"; g.setLineDash([4, 4]); g.beginPath();
            if (ln.x != null) { g.moveTo(X(ln.x), T); g.lineTo(X(ln.x), h - B); }
            if (ln.y != null) { g.moveTo(L, Y(ln.y)); g.lineTo(w - R, Y(ln.y)); }
            g.stroke(); g.setLineDash([]);
        }
        g.save();
        g.beginPath(); g.rect(L, T - 2, w - L - R, h - T - B + 4); g.clip();
        series.forEach((s, si) => {
            const pts = data[s.id];
            if (!pts.length) return;
            g.strokeStyle = s.color; g.fillStyle = s.color; g.lineWidth = 2.2;
            if (s.type === "bar") {
                const bw = Math.max(3, ((w - L - R) / Math.max(1, (xmax - xmin))) * 0.7 / Math.max(1, series.length));
                pts.forEach(([vx, vy]) => {
                    const px = X(vx) - (bw * series.length) / 2 + si * bw;
                    g.globalAlpha = s.alpha ?? 0.85; g.fillRect(px, Y(Math.max(vy, ymin)), bw - 1, Y(ymin) - Y(Math.max(vy, ymin))); g.globalAlpha = 1;
                });
            } else if (s.type === "dots") {
                pts.forEach(([vx, vy]) => { g.beginPath(); g.arc(X(vx), Y(vy), 3.5, 0, 6.283); g.fill(); });
            } else {
                g.beginPath();
                pts.forEach(([vx, vy], i) => (i ? g.lineTo(X(vx), Y(vy)) : g.moveTo(X(vx), Y(vy))));
                g.stroke();
            }
        });
        g.restore();
    }
    const api = {
        el: box,
        add(id, vx, vy, limit = 600) { const d = data[id]; d.push([vx, vy]); if (d.length > limit) d.shift(); schedule(); },
        set(id, points) { data[id] = points.slice(); schedule(); },
        clear(id) { if (id) data[id] = []; else for (const k in data) data[k] = []; schedule(); },
        guides(lines) { extra.lines = lines || []; schedule(); },
        axes(nx, ny) { Object.assign(x, nx || {}); Object.assign(y, ny || {}); schedule(); },
        data: () => JSON.parse(JSON.stringify(data)),
        load(saved) { for (const k in data) data[k] = Array.isArray(saved?.[k]) ? saved[k].slice(-600) : []; schedule(); },
        redraw: schedule,
    };
    schedule();
    return api;
}
