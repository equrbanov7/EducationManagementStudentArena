// Mühəndislik · Rəqəmsal sxemlər. Qutudan element sürüklənir, çıxışdan girişə naqil çəkilir; hər element
// 10 ns gecikmə ilə işləyir (logicgates_model.js), siqnal naqildə gözlə görünür, lövhə hesabladığı
// funksiyanı özü tanıyır və tapşırıqları bütün giriş kombinasiyaları üzrə yoxlayır.
import * as L from "./logicgates_model.js";
import {BOARD, ORDER, TRAY, along, createDraw, pin, route, sizeOf} from "./logicgates_draw.js";

const SPAN = 60;                                                   // analizatorun pəncərəsi, element gecikməsi

export default {
    id: "logicgates",
    title: "Rəqəmsal sxemlər",
    goal: "Məntiq elementlərindən cəmləyici, yaddaş və sayğac yığın, həqiqət cədvəlini və siqnalın yayılma gecikməsini ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "xor", text: "Yalnız NAND elementlərindən XOR yığın: iki açar, bir LED"},
        {id: "half", text: "Yarımcəmləyici qurun: iki açar, LED-lərdə cəm və köçürmə"},
        {id: "full", text: "Tam cəmləyici qurun: üç açar, cəm və köçürmə LED-ləri"},
        {id: "majority", text: "Üç səsin çoxluğunu göstərən sxem qurun: bir LED, ən azı iki açar 1 olanda yansın"},
        {id: "latch", text: "Elementlərdən SR trigeri qurun: açarlar sıfıra qayıdanda da LED vəziyyətini yadda saxlasın"},
        {id: "counter", text: "2 bitlik sayğac qurun: hər takt impulsunda LED-lər 00, 01, 10, 11 ardıcıllığı ilə dəyişsin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const D = createDraw(kit, stage.W, stage.H);
        const P = stage.add(fx.createParticles({z: 60}));
        P.max = 200;
        const num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d);
        let c = L.unpack(saved.circuit) || L.starter(), sim = null;
        const st = {
            speed: num(saved.speed, 1, 20, 4), period: num(saved.period, 8, 60, 14), example: saved.example === true,
            sel: null, hover: null, ghost: null, wire: null, touched: !!ctx.saved, delay: null, start: null, last: null, seq: false,
        };
        const undo = [], routes = new Map(), changed = new Map(), hist = new Map(), done = new Set();
        let names = new Map(), table = null, formulas = new Map();
        const sound = (n, o) => ctx.sound?.play(n, o);
        const wkey = w => `${w.a}.${w.ap}>${w.b}.${w.bp}`;
        const partOf = id => c.parts.find(p => p.id === id);
        const say = t => ctx.toast(t, {kind: "warn"});

        // ── sxemin dəyişməsi ──────────────────────────────────────────────
        const remember = () => { undo.push(JSON.stringify(L.pack(c))); if (undo.length > 50) undo.shift(); };
        function rebuild({fresh = false} = {}) {
            const next = L.createSim(c, {period: st.period});
            if (!fresh) next.adopt(sim);
            sim = next;
            sim.onChange = (p, i, v, t) => {
                if (p.type === "switch" || p.type === "clock") note(p.id, t, v);
                for (const w of c.wires) if (w.a === p.id && w.ap === i) {
                    changed.set(wkey(w), t);
                    if (partOf(w.b)?.type === "led") { note(w.b, t, v); st.last = t; }
                }
            };
            names = L.names(c); routes.clear(); st.seq = L.isSequential(c);
            table = st.seq ? null : L.truthTable(c); formulas = new Map();
            if (table) table.outputs.forEach((p, i) => { const f = L.recognise(table, i, q => names.get(q.id)); if (f) formulas.set(p.id, f); });
            if (fresh) { hist.clear(); changed.clear(); st.delay = st.start = null; }
            for (const p of c.parts) if (["switch", "clock", "led"].includes(p.type)) { const v = p.type === "led" ? sim.input(p.id, 0) : sim.output(p.id), h = hist.get(p.id); if (!h) hist.set(p.id, [[sim.time - SPAN, v]]); else if (h.at(-1)[1] !== v) h.push([sim.time, v]); }
            for (const id of hist.keys()) if (!partOf(id)) hist.delete(id);
            renderTable(); renderInputs();
        }
        function note(id, t, v) { const h = hist.get(id); if (!h) return; h.push([t, v]); while (h.length > 2 && h[1][0] < t - SPAN * 1.5) h.shift(); if (h.length > 400) h.splice(1, 100); }
        function edited() {
            st.touched = true; rebuild(); ctx.changed();
            if (c.wires.length) ctx.hint("");
            const ok = L.checkTasks(c).filter(t => !done.has(t));
            if (!ok.length) return;
            if (st.example) return ctx.hint("Hazır nümunə tapşırıq sayılmır: lövhəni təmizləyib sxemi özünüz yığın.");
            for (const t of ok) { done.add(t); ctx.complete?.(t); }
            sound("ding");
            for (const p of L.usedLeds(c)) P.emit({x: p.x, y: p.y, count: 14, kind: "spark", spread: 6.28, speed: 230, life: 0.6, size: 3, color: "#ffcf70", gravity: 200});
        }
        function load(next, example) {
            remember(); c = next; st.example = example; st.sel = null; st.touched = true; rebuild({fresh: true}); ctx.changed();
            sound("thud", {volume: 0.6});
            ctx.hint(example ? "Açarları dəyişin, siqnalın yolunu izləyin. Tapşırıq üçün lövhəni təmizləyib özünüz yığın." : "Qutudan elementləri lövhəyə sürükləyin, sonra çıxışdan girişə naqil çəkin.");
        }
        function toggle(p) {
            p.on = p.on ? 0 : 1; sound("click", {pitch: p.on ? 1.15 : 0.8});
            st.start = sim.time; st.last = null; st.delay = null; st.touched = true;
            sim.set(p.id, p.on); renderInputs(); ctx.changed();
        }
        function remove(sel) {
            if (!sel) return;
            remember(); st.sel = null; sound("drop", {pitch: 0.7});
            if (sel.part) { L.removePart(c, sel.part); if (!c.parts.length) st.example = false; } else c.wires = c.wires.filter(w => wkey(w) !== sel.wire);
            edited();
        }
        const clash = (x, y, type, skip) => c.parts.some(p => { if (p.id === skip) return false; const [a, b] = sizeOf(p.type), [w, h] = sizeOf(type); return Math.abs(p.x - x) < (a + w) / 2 + 30 && Math.abs(p.y - y) < (b + h) / 2 + 20; });
        function fit(x, y, type) {
            const [w, h] = sizeOf(type), sn = v => Math.round(v / 10) * 10;
            return {x: sn(fx.clamp(x, BOARD.x + w / 2 + 26, BOARD.x + BOARD.w - w / 2 - 26)), y: sn(fx.clamp(y, BOARD.y + h / 2 + 30, BOARD.y + BOARD.h - h / 2 - 34))};
        }
        function freeSpot(x, y, type, skip) {
            for (let r = 0; r < 60; r++) for (let k = 0; k < (r ? 12 : 1); k++) { const p = fit(x + Math.cos(k * 0.5236) * r * 18, y + Math.sin(k * 0.5236) * r * 18, type); if (!clash(p.x, p.y, type, skip)) return p; }
            return null;
        }
        function place(type, x, y) {
            if (c.parts.length >= L.MAX_PARTS) return say(`Lövhədə ən çoxu ${L.MAX_PARTS} element olar.`);
            const q = freeSpot(x, y, type);
            if (!q) return say("Lövhədə boş yer qalmayıb.");
            remember(); const p = L.addPart(c, type, q.x, q.y); st.sel = {part: p.id}; sound("thud", {volume: 0.7, pitch: 1.6});
            P.emit({x: q.x, y: q.y + 20, count: 6, kind: "smoke", spread: 6.28, speed: 50, life: 0.5, size: 10, color: "rgba(220,240,230,.35)"});
            edited();
        }

        // ── səhnə ─────────────────────────────────────────────────────────
        const nearPin = (p, side, R = 22) => {
            let best = null, d = R;
            for (const q of c.parts) for (let i = 0; i < L.TYPES[q.type][side]; i++) { const k = pin(q, side, i), e = Math.hypot(p.x - k.x, p.y - k.y); if (e < d) { d = e; best = {id: q.id, i, ...k}; } }
            return best;
        };
        const partAt = p => c.parts.findLast(q => { const [w, h] = sizeOf(q.type); return Math.abs(p.x - q.x) < w / 2 + 6 && Math.abs(p.y - q.y) < Math.max(h / 2 + 4, 20); });
        const routeOf = w => { const k = wkey(w); if (!routes.has(k)) { const a = partOf(w.a), b = partOf(w.b); routes.set(k, route(pin(a, "out", w.ap), pin(b, "in", w.bp))); } return routes.get(k); };
        const wireAt = p => c.wires.find(w => routeOf(w).pts.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 15));
        const cross = () => {                                           // seçilmişin «sil» düyməsi
            if (!st.sel) return null;
            if (st.sel.part) { const p = partOf(st.sel.part); if (!p) return null; const [w, h] = sizeOf(p.type); return {x: p.x + w / 2 + 6, y: p.y - h / 2 - 12}; }
            const w = c.wires.find(q => wkey(q) === st.sel.wire);
            return w ? along(routeOf(w), 0.5) : null;
        };
        stage.on("background", g => D.back(g));
        ORDER.forEach((type, i) => stage.add({                          // element qutusu
            z: 30, cursor: "grab",
            hit: p => p.x > TRAY.x + 6 && p.y > i * D.cell + 4 && p.y < (i + 1) * D.cell - 3,
            onPointerDown(p) {
                const from = {x: p.x, y: p.y}; let moved = false;
                sound("tick");
                return {
                    move(q) { moved = moved || Math.hypot(q.x - from.x, q.y - from.y) > 8; if (moved) st.ghost = {type, x: q.x, y: q.y}; },
                    up(q) { st.ghost = null; if (moved && q.x > TRAY.x) return; if (moved) place(type, q.x, q.y); else place(type, 560, 290); },
                };
            },
            draw(g, s, {hovered}) {
                const y = (i + 0.5) * D.cell, [w, h] = sizeOf(type);
                if (hovered) { g.fillStyle = "rgba(255,255,255,.10)"; draw.roundRect(g, TRAY.x + 7, i * D.cell + 4, TRAY.w - 14, D.cell - 7, 9); g.fill(); }
                const wordy = L.TYPES[type].gate && type !== "dff", k = wordy ? 0.78 : Math.min(0.78, 42 / h, 62 / w);
                D.part(g, {type, x: TRAY.x + (wordy ? 75 : 42), y}, {small: k, on: 1, lit: type === "led"});
                if (!wordy) { g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#eef3f6"; g.fillText(L.TYPES[type].label, TRAY.x + 76, y + 5); }
            },
        }));
        stage.add({                                                     // lövhə: elementlər və naqillər
            z: 10,
            hit(p) { return p.x < BOARD.x + BOARD.w && p.y < BOARD.y + BOARD.h; },
            get cursor() { return st.hover?.pin ? "crosshair" : st.hover?.part ? (partOf(st.hover.part)?.type === "switch" ? "pointer" : "grab") : st.hover?.wire ? "pointer" : "default"; },
            onPointerDown(p) {
                const x = cross();
                if (x && Math.hypot(p.x - x.x, p.y - x.y) < 17) { const s = st.sel; return {up() { remove(s); }}; }
                const o = nearPin(p, "out"), i = nearPin(p, "in");
                if (o || i) {
                    let start = o || i, side = o ? "out" : "in";
                    if (!o) {                                               // bağlı girişdən çəkəndə naqil çıxarılıb başqa yerə aparılır
                        const w = c.wires.find(q => q.b === i.id && q.bp === i.i);
                        if (w) { remember(); c.wires = c.wires.filter(q => q !== w); start = {id: w.a, i: w.ap, ...pin(partOf(w.a), "out", w.ap)}; side = "out"; rebuild(); }
                    }
                    st.wire = {...start, side, to: p}; sound("tick", {pitch: 1.4});
                    return {
                        move(q) { st.wire.to = q; st.wire.near = nearPin(q, side === "out" ? "in" : "out", 30); },
                        up(q) {
                            const e = nearPin(q, side === "out" ? "in" : "out", 30), s = st.wire; st.wire = null;
                            if (!e) return edited();
                            remember();
                            if (side === "out") L.connect(c, s.id, s.i, e.id, e.i); else L.connect(c, e.id, e.i, s.id, s.i);
                            sound("clink", {volume: 0.7, pitch: 1.3}); P.emit({x: e.x, y: e.y, count: 8, kind: "spark", spread: 6.28, speed: 140, life: 0.35, size: 2.4, color: "#ffd98a"});
                            edited();
                        },
                    };
                }
                const q = partAt(p);
                if (!q) { const w = wireAt(p); st.sel = w ? {wire: wkey(w)} : null; if (w) sound("tick"); return {}; }
                const off = {x: p.x - q.x, y: p.y - q.y}, home = {x: q.x, y: q.y}, before = JSON.stringify(L.pack(c)); let moved = false;
                return {
                    move(k) { moved = moved || Math.hypot(k.x - p.x, k.y - p.y) > 6; if (!moved) return; q.x = k.x - off.x; q.y = k.y - off.y; st.lift = q.id; routes.clear(); },
                    up(k) {
                        st.lift = null;
                        if (!moved) { if (q.type === "switch") toggle(q); st.sel = {part: q.id}; return; }
                        undo.push(before);
                        if (k.x > TRAY.x) { undo.pop(); q.x = home.x; q.y = home.y; return remove({part: q.id}); }
                        const f = freeSpot(q.x, q.y, q.type, q.id) || home; q.x = f.x; q.y = f.y; st.sel = {part: q.id};
                        routes.clear(); sound("thud", {volume: 0.4, pitch: 1.8}); ctx.changed();
                    },
                };
            },
            draw: drawBoard,
        });
        function headOf(w) { const t = changed.get(wkey(w)); return t == null ? 1 : fx.clamp((sim.time - t) / 0.92, 0, 1); }
        function seen(p, i) {                                           // girişə gözlə çatan səviyyə
            const w = c.wires.find(q => q.b === p.id && q.bp === i), v = sim.input(p.id, i);
            return w && headOf(w) < 1 ? 1 - v : v;
        }
        function drawBoard(g) {
            for (const w of c.wires) D.wire(g, routeOf(w), sim.output(w.a, w.ap), headOf(w), stage.time, st.sel?.wire === wkey(w) || st.hover?.wire === wkey(w));
            for (const p of c.parts) {
                const T = L.TYPES[p.type], ins = Array.from({length: T.in}, (_, i) => seen(p, i)), outs = Array.from({length: T.out}, (_, i) => sim.output(p.id, i));
                if (st.lift === p.id) draw.shadow(g, p.x + 8, p.y + 44, 150, 0.4);
                D.part(g, p, {in: ins, out: outs, name: names.get(p.id), on: p.on, lit: p.type === "led" && ins[0], value: p.type === "seg7" ? ins[0] * 8 + ins[1] * 4 + ins[2] * 2 + ins[3] : null, sel: st.sel?.part === p.id, hot: st.hover?.part === p.id && !st.wire});
                if (p.type === "led" && formulas.get(p.id)) draw.tag(g, formulas.get(p.id), Math.min(p.x, BOARD.x + BOARD.w - 80), p.y + 42, {size: 14, bg: "rgba(8,28,22,.9)", color: "#ffe2a6", border: "rgba(255,226,166,.35)"});
            }
            if (!st.touched) {                                              // ilk addım: A açarı
                const a = c.parts.find(p => p.type === "switch" && !p.on), k = (stage.time * 0.8) % 1;
                if (a) { g.strokeStyle = `rgba(255,214,74,${1 - k})`; g.lineWidth = 3; draw.roundRect(g, a.x - 45 - 14 * k, a.y - 29 - 14 * k, 90 + 28 * k, 58 + 28 * k, 14); g.stroke(); }
            }
            const x = cross();
            if (x && !st.wire && !st.lift) { g.fillStyle = "#c8311e"; g.beginPath(); g.arc(x.x, x.y, 12, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2.6; g.lineCap = "round"; g.beginPath(); g.moveTo(x.x - 4.5, x.y - 4.5); g.lineTo(x.x + 4.5, x.y + 4.5); g.moveTo(x.x + 4.5, x.y - 4.5); g.lineTo(x.x - 4.5, x.y + 4.5); g.stroke(); }
        }
        stage.on("overlay", g => {
            if (st.wire) {
                const s = {x: st.wire.x, y: st.wire.y}, e = st.wire.near || st.wire.to, side = st.wire.side === "out" ? "in" : "out";
                for (const p of c.parts) for (let i = 0; i < L.TYPES[p.type][side]; i++) { const q = pin(p, side, i); g.strokeStyle = "rgba(255,214,74,.85)"; g.lineWidth = 2; g.beginPath(); g.arc(q.x, q.y, 13 + 2 * Math.sin(stage.time * 6), 0, 6.283); g.stroke(); }
                D.wire(g, st.wire.side === "out" ? route(s, e) : route(e, s), 1, 1, stage.time);
            }
            if (st.ghost) { g.globalAlpha = 0.85; D.part(g, st.ghost, {}); g.globalAlpha = 1; }
            const ch = c.parts.filter(p => hist.has(p.id)).sort((a, b) => (a.type === "led") - (b.type === "led")).slice(0, 8);
            D.scope(g, ch.map(p => ({name: names.get(p.id), ev: hist.get(p.id), out: p.type === "led"})), sim.time, SPAN, L.NS);
        });

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "d", label: "Yayılma gecikməsi", unit: "ns", digits: 0, color: "#b86f00"}, {id: "n", label: "Element sayı", digits: 0, color: "#0f6b55"},
            {id: "kind", label: "Sxemin növü", wide: true},
        ]);
        const inputs = ctx.side.section("Girişlər").row();
        function renderInputs() {
            inputs.clear();
            const sw = c.parts.filter(p => p.type === "switch");
            if (!sw.length) return inputs.note("Lövhədə açar yoxdur.");
            for (const p of sw) inputs.toggle({label: names.get(p.id), value: !!p.on, onChange: () => toggle(p)});
        }
        const meter = ctx.side.section("İdarə");
        const mrow = meter.row();
        mrow.button({label: "Jurnala yaz", kind: "primary", onClick: log});
        mrow.button({label: "Geri al", onClick() { const u = undo.pop(); if (!u) return say("Geri alınacaq addım yoxdur."); c = L.unpack(JSON.parse(u)) || L.emptyCircuit(); st.sel = null; rebuild(); ctx.changed(); }});
        mrow.button({label: "Təmizlə", onClick() { load(L.emptyCircuit(), false); }});
        const speed = meter.slider({label: "Göstərmə sürəti", min: 1, max: 20, step: 1, value: st.speed, format: v => `${v * L.NS} ns / s`, onInput: v => { st.speed = v; }, onChange: () => ctx.changed()});
        const period = meter.slider({label: "Takt dövrü", min: 8, max: 60, step: 2, value: st.period, format: v => `${v * L.NS} ns`, onInput: v => { st.period = v; sim.period = v; }, onChange: () => ctx.changed()});
        const add = ctx.side.section("Element əlavə et").row();
        for (const t of ORDER) add.button({label: L.TYPES[t].label, title: L.TYPES[t].en || "", onClick: () => place(t, 560, 290)});
        const link = ctx.side.section("Naqil və silmə").input({label: "Çıxış və giriş", placeholder: "A U1.2", submitLabel: "Bağla", maxLength: 16, hint: "Məsələn «A U1.2»: A açarı U1-in 2-ci girişinə. Tək ad yazsanız element silinir.", onSubmit(v) {
            const parse = s => { const m = /^([A-Z]+\d*)(?:\.(\d))?$/.exec(s.toUpperCase()), p = m && c.parts.find(q => names.get(q.id) === m[1]); return p ? {p, i: Number(m[2] || 1) - 1} : null; };
            const [a, b] = v.split(/[\s,>→-]+/).filter(Boolean).map(parse);
            if (a && !/\s/.test(v)) { link.set(""); return remove({part: a.p.id}); }
            if (!a || !b) return link.message("Belə ad tapılmadı.", "error");
            remember();
            if (!L.connect(c, a.p.id, a.i, b.p.id, b.i)) { undo.pop(); return link.message("Bu çıxışı həmin girişə bağlamaq olmur.", "error"); }
            link.message("Bağlandı.", "ok"); link.set(""); sound("clink"); edited();
        }});
        const ex = ctx.side.section("Hazır nümunələr").row();
        for (const e of Object.values(L.EXAMPLES)) ex.button({label: e.label, onClick: () => load(e.make(), true)});
        ctx.side.section("Necə işləyir").note(`Hər element girişlərini oxuyur və ${L.NS} ns sonra çıxışını dəyişir (74HC mikrosxemləri üçün tipik qiymət). Gecikmə ona görə ardıcıl elementlərdə toplanır. Çıxış öz girişinə qayıdanda sxem yaddaş qazanır. D-trigger D-ni takt 0-dan 1-ə keçəndə yazır. Boş giriş 0 sayılır. Ekranda vaxt milyonlarla dəfə yavaşıdılıb.`);

        // ── alt panel ─────────────────────────────────────────────────────
        const truth = ctx.bottom.section("Həqiqət cədvəli");
        const box = truth.el("div", "lab-table-wrap");
        truth.host.append(box);
        let bodyRows = [], litRow = -1;
        function renderTable() {
            bodyRows = []; litRow = -1;
            if (!table) { box.replaceChildren(truth.el("p", "lab-empty", st.seq ? "Sxemin yaddaşı var: çıxış yalnız girişlərdən yox, əvvəlki vəziyyətdən də asılıdır. Vaxt diaqramına baxın." : "Açarları elementlərə, elementləri LED-ə bağlayın (ən çoxu 4 giriş).")); return; }
            const t = truth.el("table", "lab-table"), head = truth.el("thead"), tr = truth.el("tr"), body = truth.el("tbody");
            for (const p of table.inputs) tr.append(truth.el("th", null, names.get(p.id)));
            for (const p of table.outputs) tr.append(truth.el("th", null, names.get(p.id) + (formulas.get(p.id) ? ` = ${formulas.get(p.id)}` : "")));
            head.append(tr);
            for (const r of table.rows) { const row = truth.el("tr"); [...r.bits, ...r.out].forEach(v => row.append(truth.el("td", null, v == null ? "rəqs edir" : String(v)))); body.append(row); bodyRows.push(row); }
            t.append(head, body); box.replaceChildren(t);
        }
        const chart = ctx.bottom.chart({title: "Yayılma gecikməsi element sayından asılı (jurnal)", x: {label: "element", min: 0, max: 12}, y: {label: "t, ns", min: 0, max: 60}, series: [{id: "d", color: "#b86f00", type: "dots"}]});
        const journal = ctx.bottom.table({columns: ["#", "Element", "Girişlər", "Çıxışlar", "Gecikmə, ns", "Tanınan funksiya"], max: 40});
        journal.load(saved.rows); plot();
        function plot() { chart.set("d", journal.rows().map(r => [Number(r[1]), Number(r[4])]).filter(p => p.every(Number.isFinite))); }
        const gatesOf = () => c.parts.filter(p => L.TYPES[p.type].gate).length;
        function log() {
            const leds = L.usedLeds(c);
            if (!leds.length) return say("Əvvəlcə sxemə LED bağlayın.");
            const io = (l, f) => l.map(p => `${names.get(p.id)}=${f(p)}`).join(" ") || "—";
            journal.add([journal.rows().length + 1, gatesOf(), io(c.parts.filter(p => p.type === "switch"), p => p.on), io(leds, p => sim.input(p.id, 0)), st.delay == null ? "—" : Math.round(st.delay), leds.map(p => formulas.get(p.id)).filter(Boolean).join("; ") || (st.seq ? "yaddaşlı sxem" : "—")]);
            plot(); sound("tick"); ctx.changed();
            if (st.delay == null) ctx.hint("Gecikməni ölçmək üçün bir açarı dəyişin və LED-in cavabını gözləyin.");
        }

        stage.on("update", dt => {
            const p = stage.pointer;
            if (!p.inside || p.x > BOARD.x + BOARD.w || p.y > BOARD.y + BOARD.h) st.hover = null;
            else { const n = nearPin(p, "out") || nearPin(p, "in"), q = n ? null : partAt(p), w = n || q ? null : wireAt(p); st.hover = n ? {pin: n} : q ? {part: q.id} : w ? {wire: wkey(w)} : null; }
            if (dt) sim.advance(sim.time + dt * st.speed);
            if (st.start != null && !sim.busy) { if (st.last != null && st.last >= st.start) st.delay = (st.last - st.start) * L.NS; st.start = null; }
            read.set("d", st.start != null ? "ölçülür" : st.delay ?? "—");
            read.set("n", gatesOf());
            read.set("kind", !c.wires.length ? "boş" : st.seq ? "yaddaşlı (ardıcıl)" : "kombinasiyalı");
            if (table) { const k = table.inputs.reduce((s, q) => s * 2 + (q.on ? 1 : 0), 0); if (k !== litRow) { if (bodyRows[litRow]) bodyRows[litRow].className = ""; if (bodyRows[k]) bodyRows[k].className = "is-new"; litRow = k; } }
        });
        const onKey = e => { if ((e.key === "Delete" || e.key === "Backspace") && st.sel) { e.preventDefault(); remove(st.sel); } };
        stage.canvas.addEventListener("keydown", onKey);

        rebuild({fresh: true});
        sim.settle(4);
        ctx.hint(ctx.saved ? "" : "B açarını klikləyin və siqnalın yolunu izləyin. Sonra sağdan element sürükləyin.");
        return {
            save: () => ({circuit: L.pack(c), speed: st.speed, period: st.period, example: st.example, rows: journal.rows()}),
            reset() {
                c = L.starter(); Object.assign(st, {speed: 4, period: 14, example: false, sel: null, touched: false}); undo.length = 0; done.clear(); sim = null;
                speed.set(4); period.set(14); journal.clear(); plot(); rebuild({fresh: true}); sim.settle(4);
                ctx.hint("B açarını klikləyin və siqnalın yolunu izləyin.");
            },
            destroy() { stage.canvas.removeEventListener("keydown", onKey); },
        };
    },
};
