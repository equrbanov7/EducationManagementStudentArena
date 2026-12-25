// Memarlıq · Mənzil planı. Vatman üzərində divar çəkin, qapı, pəncərə və mebel qoyun, otaqlara ad verin;
// sahə, işıq, çıxış yolu, yaş zona və əlil arabası normaları hər dəyişiklikdən sonra yenidən hesablanır.
import * as M from "./arch_plan_model.js";
import {CARD, PX, X, X0, Y, Y0, createDraw} from "./arch_plan_draw.js";

const TOOLS = [["move", "Seç"], ["wall", "Divar"], ["door", "Qapı"], ["window", "Pəncərə"], ["tag", "Otaq adı"], ["item", "Mebel"], ["erase", "Sil"]];
const HINT = {move: "Qapını, pəncərəni və ya mebeli tutub aparın; klik onu döndərir.", wall: "Tor üzrə çəkin: divar otağı tam bağlamalıdır.", door: "Daxili divarın üstünə klikləyin: qapı qoyulur.", window: "Yuxarı, sol və ya sağ xarici divara klikləyin.", tag: "Aşağıdan ad seçin, sonra otağın içinə klikləyin.", item: "Mebeli aşağıdan tutub plana sürüşdürün.", erase: "Silmək üçün divarın, qapının və ya mebelin üstündən keçin."};

export default {
    id: "arch_plan",
    title: "Mənzil planı",
    goal: "96 m²-lik mənzili planlaşdırın: sahəni, pəncərə payını, işığı, çıxış yolunu və əlil arabasının dönməsini ölçüb bütün hədləri birlikdə ödəyin.",
    width: 1200, height: 720,
    tasks: [
        {id: "rooms", text: "Divarlarla mənzili bölüb hər otağa ad verin: qonaq otağı, yataq otağı, mətbəx, hamam və dəhliz olsun"},
        {id: "area", text: "İki yataq otaqlı plan qurun və bütün otaqların sahəsini həddə çatdırın (16 / 10 / 8 / 3,5 m²)"},
        {id: "light", text: "Qonaq, yataq otaqları və mətbəxdə pəncərə sahəsi döşəmənin ən azı 1/8-i, işıqlı hissə ən azı 70 % olsun"},
        {id: "exit", text: "Hər otağa qapı ilə yol açın: ən uzaq nöqtədən girişə ən çoxu 14 m, dəhlizin ən dar yeri ən azı 1,2 m"},
        {id: "wet", text: "Hamamı aşağı mərtəbənin yaş zonası üstündə yerləşdirin, mətbəxi ona çatdırın, vanna, unitaz və dəzgahı qoyun"},
        {id: "chair", text: "İki yataq otaqlı planda 8 yoxlamanın hamısını birlikdə ödəyin: əlil arabası hər otağa girib 1,5 m dairədə dönsün"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx, fmt} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, D = createDraw(kit, stage.W, stage.H), P = stage.add(fx.createParticles({z: 45}));
        const sound = (n, o) => ctx.sound?.play(n, o), done = id => ctx.complete?.(id), pickOne = (v, list, d) => (list.includes(v) ? v : d);
        const st = {tool: pickOne(sv.tool, TOOLS.map(t => t[0]), "wall"), door: pickOne(sv.door, M.DOORS, 0.9), window: pickOne(sv.window, M.WINDOWS, 1.5), tag: pickOne(sv.tag, Object.keys(M.TYPES), "living"), item: pickOne(sv.item, Object.keys(M.ITEMS), "bed2")};
        const show = {light: false, path: false, chair: false, zone: false}; for (const k of Object.keys(show)) show[k] = sv.show?.[k] === true;
        let plan = M.unpack(sv.plan) || M.starter(), ev = null, fresh = !M.unpack(sv.plan), ghost = null, hover = null, busy = false; const undo = [];
        const at = p => ({x: (p.x - X0) / PX, y: (p.y - Y0) / PX}), inside = p => p.x > X0 - 24 && p.x < X(M.W) + 24 && p.y > Y0 - 24 && p.y < Y(M.H) + 20;

        // ── dəyişiklik ────────────────────────────────────────────────────
        function refresh() { ev = M.evaluate(plan); D.render(plan, ev); }
        function keep() { undo.push(M.pack(plan)); if (undo.length > 60) undo.shift(); }
        function settle() {
            refresh(); syncChart(); const K = ev.checks, two = ev.list.filter(r => r.type === "bed").length >= 2, has = (t, k) => ev.list.some(r => r.type === t && r.items.includes(k)); fresh = false;
            if (K.rooms) done("rooms"); if (K.area && two) done("area"); if (K.light) done("light"); if (K.exit && K.hall) done("exit");
            if (K.wet && has("bath", "tub") && has("bath", "toilet") && has("kitchen", "counter") && !ev.bad.size) done("wet"); if (ev.all && two) { done("chair"); sound("ding"); }
            ctx.changed();
        }
        function stepBack() { const q = undo.pop(); if (!q) return ctx.toast("Geri alınacaq addım yoxdur.", {kind: "warn"}); plan = M.unpack(q); sound("tick"); settle(); }
        function no(text) { sound("error", {volume: 0.4}); ctx.toast(text, {kind: "warn"}); return false; }
        function wall(a, b) {
            if (!M.edgesOf(a.x, a.y, b.x, b.y).length) return false; keep(); const doors = plan.doors.length + plan.windows.length, n = M.addWall(plan, a.x, a.y, b.x, b.y); if (!n) { undo.pop(); return no("Burada divar artıq var."); }
            sound("hit", {volume: 0.6, pitch: 1.2}); P.emit({x: X(b.x), y: Y(b.y), count: 8, kind: "smoke", spread: 6.28, speed: 26, life: 0.7, size: 9, grow: 16, color: "rgba(160,140,110,.5)"}); if (plan.doors.length + plan.windows.length < doors) ctx.toast("Divar açılışın ortasına dirəndi, həmin qapı və ya pəncərə silindi.", {kind: "warn"}); settle(); return true;
        }
        /** Nöqtəyə ən yaxın divar xəttindəki açılış yeri. */
        function slot(q, kind) {
            const w = st[kind]; let best = null, e = 0.42;
            const cand = [{o: "h", x: M.snap(q.x, M.FINE), y: M.snap(q.y, M.STEP), w}, {o: "v", x: M.snap(q.x, M.STEP), y: M.snap(q.y, M.FINE), w}];
            for (const c of cand) { const d = c.o === "h" ? Math.abs(c.y - q.y) : Math.abs(c.x - q.x), line = c.o === "h" ? M.isWall(plan, "h", M.clamp(Math.floor(q.x / M.STEP), 0, M.NX - 1), Math.round(c.y / M.STEP)) : M.isWall(plan, "v", Math.round(c.x / M.STEP), M.clamp(Math.floor(q.y / M.STEP), 0, M.NY - 1)); if (!line || d >= e) continue; e = d; best = c; for (const s of [0, 0.25, -0.25, 0.5, -0.5]) { const t = {...c, [c.o === "h" ? "x" : "y"]: c[c.o === "h" ? "x" : "y"] + s}; if ((kind === "door" ? M.canDoor : M.canWindow)(plan, t)) { best = {...t, ok: true}; break; } } }
            return best;
        }
        function opening(q, kind) {
            const s = slot(q, kind); if (!s) return no(kind === "door" ? "Qapı yalnız divarın üstünə qoyulur." : "Pəncərə xarici divara qoyulur."); if (!s.ok) return no(kind === "door" ? "Qapı üçün düz və boş daxili divar lazımdır." : M.outer(s) && s.y > M.H - 0.1 ? "Aşağı divar pilləkən qəfəsinə baxır: pəncərə olmaz." : "Pəncərə buraya sığmır.");
            keep(); if (kind === "door") M.addDoor(plan, s.o, s.x, s.y, s.w); else M.addWindow(plan, s.o, s.x, s.y, s.w); sound(kind === "door" ? "thud" : "clink", {volume: 0.6}); settle(); return true;
        }
        function name(q) { if (q.x < 0 || q.y < 0 || q.x > M.W || q.y > M.H) return false; keep(); M.setTag(plan, q.x, q.y, st.tag); sound("tick"); settle(); return true; }
        const fit = it => { const s = M.sizeOf(it); it.x = M.clamp(M.snap(it.x, 0.05), s.w / 2 + 0.02, M.W - s.w / 2 - 0.02); it.y = M.clamp(M.snap(it.y, 0.05), s.h / 2 + 0.02, M.H - s.h / 2 - 0.02); return it; };
        function put(k, q, r = 0) { if (plan.items.length >= 40) return no("Mebel çoxdur."); keep(); plan.items.push(fit({k, x: q.x, y: q.y, r})); sound("thud", {volume: 0.5, pitch: 1.3}); settle(); return true; }
        function find(q) {
            for (let i = plan.items.length - 1; i >= 0; i--) { const it = plan.items[i], s = M.sizeOf(it); if (Math.abs(q.x - it.x) < Math.max(0.28, s.w / 2) && Math.abs(q.y - it.y) < Math.max(0.28, s.h / 2)) return {kind: "items", o: it}; }
            for (const kind of ["doors", "windows"]) for (const d of plan[kind]) { const a = d.o === "h" ? Math.abs(q.x - d.x) : Math.abs(q.y - d.y), b = d.o === "h" ? Math.abs(q.y - d.y) : Math.abs(q.x - d.x); if (a < d.w / 2 && b < 0.3) return {kind, o: d}; }
            return null;
        }
        function wallAt(q) { const i = M.clamp(Math.floor(q.x / M.STEP), 0, M.NX - 1), j = M.clamp(Math.floor(q.y / M.STEP), 0, M.NY - 1), a = Math.round(q.y / M.STEP), b = Math.round(q.x / M.STEP), ka = `h:${i}:${a}`, kb = `v:${b}:${j}`, da = plan.walls.has(ka) ? Math.abs(q.y - a * M.STEP) : 9, db = plan.walls.has(kb) ? Math.abs(q.x - b * M.STEP) : 9; return Math.min(da, db) > 0.2 ? null : da < db ? ka : kb; }
        function erase(q) { const f = find(q), w = f ? null : wallAt(q); if (!f && !w) return false; if (f) plan[f.kind] = plan[f.kind].filter(o => o !== f.o); else M.removeWall(plan, w); sound("drop", {volume: 0.4, pitch: 0.8}); return true; }
        function turn(f) { if (f.kind === "items") { f.o.r = (f.o.r + 1) % 4; fit(f.o); } else if (f.kind === "doors") f.o.flip = ((f.o.flip || 0) + 1) % 4; sound("tick"); }

        // ── planla iş ─────────────────────────────────────────────────────
        const node = q => ({x: M.clamp(M.snap(q.x, M.STEP), 0, M.W), y: M.clamp(M.snap(q.y, M.STEP), 0, M.H)}), axis = (a, b) => (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? {x: b.x, y: a.y} : {x: a.x, y: b.y});
        stage.on("background", g => { D.scene(g, plan, ev, show, stage.time); });
        stage.add({z: 10, hit: inside, get cursor() { return st.tool === "move" ? (hover ? "grab" : "default") : st.tool === "erase" ? "not-allowed" : "crosshair"; },
            onPointerDown(p) {
                const q = at(p); ctx.hint("");
                if (st.tool === "wall") { const a = node(q); ghost = {a, b: a}; busy = true; sound("tick", {volume: 0.5}); return {move(e) { ghost.b = axis(a, node(at(e))); }, up() { const b = ghost.b; ghost = null; busy = false; if (a.x !== b.x || a.y !== b.y) wall(a, b); else ctx.hint(HINT.wall); }}; }
                if (st.tool === "door" || st.tool === "window") { const f = find(q); if (f && f.kind === `${st.tool}s`) { keep(); turn(f); settle(); } else opening(q, st.tool); return {}; }
                if (st.tool === "tag") { name(q); return {}; }
                if (st.tool === "erase") { keep(); let any = erase(q); if (any) refresh(); return {move(e) { if (erase(at(e))) { any = true; refresh(); } }, up() { if (any) settle(); else undo.pop(); }}; }
                const f = find(q); if (!f) { if (st.tool === "item") put(st.item, q); return {}; } keep(); const o = f.o, dx = o.x - q.x, dy = o.y - q.y, from = {x: o.x, y: o.y}; let moved = false; busy = true;
                return {move(e) { const w = at(e); if (!moved && Math.hypot(w.x - q.x, w.y - q.y) < 0.08) return; moved = true; if (f.kind === "items") { o.x = w.x + dx; o.y = w.y + dy; fit(o); } else { const t = {...o, [o.o === "h" ? "x" : "y"]: M.snap(o.o === "h" ? w.x + dx : w.y + dy, M.FINE)}; if ((f.kind === "doors" ? M.canDoor : M.canWindow)(plan, t, o)) Object.assign(o, t); } refresh(); }, up() { busy = false; if (!moved) turn(f); else if (o.x === from.x && o.y === from.y) undo.pop(); else sound("thud", {volume: 0.4, pitch: 1.3}); settle(); }};
            },
            draw(g) {
                if (fresh && !ghost) { const k = (stage.time * 0.35) % 1, a = {x: X(3.5), y: Y(4.5)}, b = {x: X(12), y: Y(4.5)}; g.setLineDash([12, 9]); g.strokeStyle = "#e59a2c"; g.lineWidth = 4; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]); g.fillStyle = "#fff"; g.strokeStyle = "#b9711a"; g.lineWidth = 3; g.beginPath(); g.arc(a.x + (b.x - a.x) * fx.ease.inOutCubic(k), a.y, 9, 0, 6.283); g.fill(); g.stroke(); }
                const p = stage.pointer, over = p.inside && inside(p); if (!over && !ghost) { hover = null; return; } const q = at(p);
                if (st.tool === "wall") { const a = ghost?.a || node(q), b = ghost?.b || a; g.strokeStyle = "rgba(200,66,31,.75)"; g.lineWidth = 8; g.lineCap = "round"; g.beginPath(); g.moveTo(X(a.x), Y(a.y)); g.lineTo(X(b.x), Y(b.y)); g.stroke(); g.lineCap = "butt"; for (const n of [a, b]) { g.fillStyle = "#fff"; g.strokeStyle = "#c8421f"; g.lineWidth = 3; g.beginPath(); g.arc(X(n.x), Y(n.y), 7, 0, 6.283); g.fill(); g.stroke(); } const L = Math.hypot(b.x - a.x, b.y - a.y); if (L) draw.tag(g, `${fmt(L, 1)} m`, (X(a.x) + X(b.x)) / 2, (Y(a.y) + Y(b.y)) / 2 - 24, {size: 14, bg: "#c8421f", color: "#fff"}); return; }
                if (st.tool === "door" || st.tool === "window") { const s = slot(q, st.tool); if (s?.ok) { g.globalAlpha = 0.65; if (st.tool === "door") D.door(g, {...s, flip: 0}); else D.windowMark(g, s); g.globalAlpha = 1; } return; }
                if (busy) return; hover = find(q); if (hover && st.tool !== "tag") { const o = hover.o, s = hover.kind === "items" ? M.sizeOf(o) : o.o === "h" ? {w: o.w, h: 0.4} : {w: 0.4, h: o.w}; g.strokeStyle = "#e59a2c"; g.lineWidth = 3; g.setLineDash([6, 4]); g.strokeRect(X(o.x) - s.w * PX / 2 - 4, Y(o.y) - s.h * PX / 2 - 4, s.w * PX + 8, s.h * PX + 8); g.setLineDash([]); }
            }});

        // ── alət zolaqları ────────────────────────────────────────────────
        const btn = (b, on, click, icon, down) => stage.add({z: 50, hit: p => !b.off?.() && p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h, ...(down ? {onPointerDown: down} : {onClick: click}), draw(g, _, {hovered}) { if (!b.off?.()) D.button(g, b, on(), hovered, icon); }});
        [...TOOLS, ["undo", "Geri al"]].forEach(([id, label], i) => btn({x: CARD.x + (i % 4) * 93, y: 612 + Math.floor(i / 4) * 51, w: 85, h: 44, label}, () => st.tool === id, () => { if (id === "undo") stepBack(); else setTool(id); }));
        const row = (tool, list, key, label, w) => list.forEach((v, i) => btn({x: 10 + i * (w + 8), y: 608, w, h: 46, label: label(v), off: () => st.tool !== tool}, () => st[key] === v, () => { st[key] = v; c[key].set(v); sound("click", {volume: 0.5}); }));
        row("door", M.DOORS, "door", v => `${fmt(v, 1)} m qapı`, 116); row("window", M.WINDOWS, "window", v => `${fmt(v, 1)} m pəncərə`, 132); row("tag", Object.keys(M.TYPES), "tag", v => M.TYPES[v].label, 122);
        Object.keys(M.ITEMS).forEach((k, i) => btn({x: 10 + i * 100, y: 606, w: 94, h: 56, label: M.ITEMS[k].label, off: () => st.tool !== "item"}, () => st.item === k, null, k, () => { st.item = k; c.item.set(k); let on = false; return {move(e) { on = inside(e); ghost = on ? {item: fit({k, x: at(e).x, y: at(e).y, r: 0})} : null; }, up(e) { ghost = null; if (on && inside(e)) put(k, at(e)); }}; }));
        stage.add({z: 60, draw(g) { if (!ghost?.item) return; g.globalAlpha = 0.8; D.furniture(g, ghost.item); g.globalAlpha = 1; }});
        const LAYERS = [["light", "Gün işığı"], ["path", "Çıxış yolu"], ["chair", "Əlil arabası"], ["zone", "Yaş zona"]];
        stage.add({z: 48, draw(g) { D.card(g, ev); }});
        LAYERS.forEach(([k, label], i) => btn({x: CARD.x + 18 + (i % 2) * 172, y: CARD.y + 444 + Math.floor(i / 2) * 44, w: 164, h: 38, label}, () => show[k], () => { setLayer(k, !show[k]); sound("click", {volume: 0.5}); }));

        // ── yan panel ─────────────────────────────────────────────────────
        const c = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "n", label: "Otaqların sayı", digits: 0}, {id: "ok", label: "Ödənən yoxlamalar"}, {id: "ratio", label: "Ən kiçik pəncərə payı", color: "#b9711a"}, {id: "far", label: "Ən uzun çıxış yolu", unit: "m", digits: 1, color: "#c8421f"}, {id: "hall", label: "Dəhlizin ən dar yeri", unit: "m", digits: 1}, {id: "wet", label: "Hamam yaş zonada", unit: "%", digits: 0, color: "#1c6ea8"}]);
        const ts = ctx.side.section("Alət"); c.tool = ts.chips({label: "Nə edirik?", options: TOOLS.map(([value, label]) => ({value, label})), value: st.tool, onChange: setTool});
        c.door = ts.chips({label: "Qapının eni, m", options: M.DOORS.map(v => ({value: v, label: fmt(v, 1)})), value: st.door, onChange: v => { st.door = v; }}); c.window = ts.chips({label: "Pəncərənin eni, m", options: M.WINDOWS.map(v => ({value: v, label: fmt(v, 1)})), value: st.window, onChange: v => { st.window = v; }});
        c.tag = ts.chips({label: "Otağın adı", options: Object.entries(M.TYPES).map(([value, t]) => ({value, label: t.label})), value: st.tag, onChange: v => { st.tag = v; }}); c.item = ts.chips({label: "Mebel", options: Object.entries(M.ITEMS).map(([value, t]) => ({value, label: t.label})), value: st.item, onChange: v => { st.item = v; }});
        const field = ts.input({label: "Koordinatla qoy (metr)", placeholder: "3,5 4,5 12 4,5", submitLabel: "Tətbiq et", maxLength: 40, hint: "Divar: x₁ y₁ x₂ y₂. Qalan alətlər: x y. Başlanğıc sol yuxarı küncdür.", onSubmit: typed});
        const tr = ts.row(); tr.button({label: "Geri al", onClick: stepBack}); tr.button({label: "Jurnala yaz", kind: "primary", onClick: log}); tr.button({label: "Hamısını sil", onClick() { keep(); plan = M.empty(); sound("drop"); settle(); }});
        const vs = ctx.side.section("Qatlar"); for (const [k, label] of LAYERS) c[`l${k}`] = vs.toggle({label, value: show[k], onChange: v => setLayer(k, v)});
        ctx.side.section("Hədlər").note("Bunlar tədris üçün qəbul edilmiş hədlərdir, konkret normativ sənədin mətni deyil: qonaq otağı 16, yataq otağı 10, mətbəx 8, hamam 3,5 m²; pəncərə sahəsi döşəmənin 1/8-i; dəhlizin eni 1,2 m; çıxış yolu 14 m; dönmə dairəsi 1,5 m.");
        ctx.side.section("Necə işləyir").note("Sahə divar oxları üzrə, 0,5 m-lik xanalarla sayılır. Pəncərənin hündürlüyü 1,5 m, üst kənarı 2,4 m-dədir; işıq 2 × 2,4 = 4,8 m dərinliyə qədər və yalnız birbaşa görünən yerə çatır. Çıxış yolu 0,25 m-lik torda ən qısa yoldur: adam üçün 0,6 m, araba üçün 0,84 m boş en lazımdır, ona görə araba 0,8 m-lik qapıdan keçmir. Yataq otağına çarpayı, qonaq otağına divan, mətbəxə dəzgah, hamama vanna və unitaz qoyulmalıdır.");
        const chR = ctx.bottom.chart({title: "Pəncərə sahəsi / döşəmə (qırıq xətt 1/8)", x: {label: "otaq", min: 0, max: 8}, y: {label: "pay", min: 0, max: 0.4}, series: [{id: "r", color: "#e0a02c", type: "bar"}]}); chR.guides([{y: 0.125, color: "#c8421f"}]);
        const chA = ctx.bottom.chart({title: "Otaqların sahəsi: sütun ölçülən, nöqtə hədd", x: {label: "otaq", min: 0, max: 8}, y: {label: "m²", min: 0, max: 40}, series: [{id: "a", color: "#5f8f8a", type: "bar"}, {id: "n", color: "#c8421f", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Otaq", "Qapı / pəncərə", "Ən kiçik pəncərə payı", "Çıxış yolu, m", "Dəhliz, m", "Yaş zona, %", "Yoxlama"]}); table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 8));

        const ratioText = () => { const l = ev.list.filter(r => r.type && M.TYPES[r.type].light); if (!l.length) return "—"; const m = Math.min(...l.map(r => r.ratio)); return m > 0 ? `1 : ${fmt(1 / m, 1)}` : "0"; }, score = () => `${Object.values(ev.checks).filter(Boolean).length} / 8`;
        function setTool(t) { st.tool = t; c.tool.set(t); hover = null; for (const k of ["door", "window", "tag", "item"]) c[k].el.hidden = t !== k; ctx.hint(HINT[t]); sound("click", {volume: 0.5}); }
        function setLayer(k, v) { show[k] = v; c[`l${k}`].set(v); ctx.changed(); }
        function typed(text) {
            const v = text.replace(/,(?=\d)/g, ".").split(/[\s;]+/).map(Number), n = st.tool === "wall" ? 4 : 2; if (v.length !== n || !v.every(Number.isFinite)) return field.message(n === 4 ? "Dörd ədəd yazın: x₁ y₁ x₂ y₂." : "İki ədəd yazın: x y.", "error");
            const q = {x: v[0], y: v[1]}; if (v.some(k => k < 0 || k > M.W) || v[1] > M.H || (v[3] ?? 0) > M.H) return field.message("Nöqtə mənzildən kənardadır (12 × 8 m).", "error"); let ok = true;
            if (st.tool === "wall") { const a = node(q); ok = wall(a, axis(a, node({x: v[2], y: v[3]}))); } else if (st.tool === "door" || st.tool === "window") ok = opening(q, st.tool); else if (st.tool === "tag") ok = name(q); else if (st.tool === "item") ok = put(st.item, q); else if (st.tool === "erase") { keep(); ok = erase(q); if (ok) settle(); else undo.pop(); } else { const f = find(q); ok = !!f; if (f) { keep(); turn(f); settle(); } }
            field.message(ok ? "Hazırdır." : "Burada alınmadı.", ok ? "ok" : "error"); if (ok) field.set("");
        }
        function log() { table.add([table.rows().length + 1, ev.list.length, `${plan.doors.length + 1} / ${plan.windows.length}`, ratioText(), ev.far.far ? fmt(ev.far.far, 1) : "—", ev.narrow ? fmt(ev.narrow, 1) : "—", fmt(ev.wetShare * 100, 0), score()]); sound("tick"); ctx.changed(); }
        function syncChart() { const l = ev.list.filter(r => r.type).slice(0, 7), top = Math.max(20, ...l.map(r => r.area)) * 1.1; chR.set("r", l.map((r, i) => [i + 1, r.ratio])); chA.axes(null, {max: Math.ceil(top / 5) * 5}); chA.set("a", l.map((r, i) => [i + 1, r.area])); chA.set("n", l.map((r, i) => [i + 1, M.TYPES[r.type].area]).filter(q => q[1])); }
        let tick = 0;
        stage.on("update", () => { if (++tick % 10) return; read.set("n", ev.list.length); read.set("ok", score()); read.set("ratio", ratioText()); read.set("far", ev.far.far || "—"); read.set("hall", ev.narrow || "—"); read.set("wet", ev.wetShare * 100); });
        refresh(); syncChart(); setTool(st.tool); ctx.hint(fresh ? "Sarı xətt boyunca sürüşdürün: ilk divarı tamamlayın." : "");
        return {
            save: () => ({plan: M.pack(plan), tool: st.tool, door: st.door, window: st.window, tag: st.tag, item: st.item, show: {...show}, rows: table.rows()}),
            reset() { plan = M.starter(); undo.length = 0; ghost = null; P.clear(); for (const [k] of LAYERS) setLayer(k, false); table.clear(); refresh(); syncChart(); setTool("wall"); fresh = true; ctx.hint("Sarı xətt boyunca sürüşdürün: ilk divarı tamamlayın."); },
            destroy() { ghost = null; P.clear(); },
        };
    },
};
