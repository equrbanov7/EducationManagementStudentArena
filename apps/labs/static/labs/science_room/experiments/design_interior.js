// Dizayn · İnteryer planlayıcı: planı qurun, mebeli gəzdirin, keçidi, qapını, işığı və büdcəni ölçün, nəticəyə 3D baxın.
import * as M from "./design_interior_model.js";
import {COLORS, createPlan} from "./design_interior_plan.js";
import {createView3d} from "./design_interior_3d.js";
import {ACCENT, INK, MUTED, createUi, fitStage, inside, isNarrow, savePng} from "./design_ui.js";

const KINDS = Object.keys(M.ITEMS);

export default {
    id: "design_interior", title: "İnteryer planlayıcı",
    goal: "Otağı elə qurun ki, qapı açılsın, keçidlər rahat, iş yeri işıqlı olsun və büdcə çatsın.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 940 : 720; }, pausable: false,
    tasks: [
        {id: "area", text: "Divarları çəkib otağın sahəsini 18 m² edin (fərq ən çox 0,2 m²)"},
        {id: "door", text: "Qapı tam (90°) açılsın və heç bir mebel başqasına və ya divara girməsin"},
        {id: "passage", text: "Ən azı 4 əsas mebel qalsın və qapıdan hər birinə ən azı 80 sm enində keçid olsun"},
        {id: "light", text: "Yazı masasının üstündə buludlu gündə ən azı 300 lx, axşam lampalarla ən azı 500 lx alın"},
        {id: "budget", text: "Tələbə otağının siyahısını yığın: tək çarpayı, yazı masası, stul, şkaf, kitab rəfi. Hamısı 2000 ₼-dan və sahənin 40 %-indən çox tutmasın"},
        {id: "brief", text: "Bütün şərtləri birlikdə ödəyin (sahə 18 m²-dən çox olmasın) və otağa 3D-də içəridən baxın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, W = stage.W, H = stage.H, unfit = fitStage(stage);
        const VIEWS = small ? [{value: "plan", label: "Plan"}, {value: "3d", label: "3D görünüş"}] : [{value: "split", label: "Plan və 3D"}, {value: "plan", label: "Yalnız plan"}, {value: "3d", label: "Yalnız 3D"}];
        const st = {...M.START(), view: small ? "plan" : "split", day: true, heatOn: false, sel: -1, rep: null, heatKey: "", heat: null, looked: false}; load(ctx.saved);
        function load(sv) {
            if (!sv || typeof sv !== "object") return; const o = v => (v && typeof v === "object" ? v : {}), n = M.num; st.room = {w: n(o(sv.room).w, 2.4, 8, st.room.w), d: n(o(sv.room).d, 2.4, 6, st.room.d)}; const wall = (v, d) => (["n", "e", "s", "w"].includes(v) ? v : d);
            st.door = M.fitGap({wall: wall(o(sv.door).wall, "s"), at: n(o(sv.door).at, 0, 8, 4), hinge: o(sv.door).hinge === -1 ? -1 : 1}, M.DOOR_W, st.room); if (Array.isArray(sv.windows)) st.windows = sv.windows.slice(0, 2).map(w => { const ww = n(o(w).w, 0.6, 2.2, 1.6); return M.fitGap({wall: wall(o(w).wall, "n"), at: n(o(w).at, 0, 8, 2), w: ww}, ww, st.room); });
            if (Array.isArray(sv.items)) st.items = sv.items.map(i => M.cleanItem(i, st.room)).filter(Boolean).slice(0, 24); st.ceiling = sv.ceiling !== false; st.day = sv.day !== false; st.heatOn = sv.heatOn === true; if (VIEWS.some(v => v.value === sv.view)) st.view = sv.view;
        }
        const TOP = small ? 82 : 66, BOT = small ? 588 : 556, full = {x: 16, y: TOP, w: W - 32, h: BOT - TOP}, planR = () => (st.view === "split" ? {x: 16, y: TOP, w: 650, h: BOT - TOP} : full), threeR = () => (st.view === "split" ? {x: 678, y: TOP, w: 506, h: BOT - TOP} : full);
        let held = null; const P = createPlan(ctx, ui, planR), V = () => held || P.view(st.room), hasPlan = () => st.view !== "3d", has3 = () => st.view !== "plan";
        const lux = () => M.lights(st.room, st.items, st.windows, {day: st.day, ceiling: st.ceiling});

        // ── 3D qatı ──
        let three = null, dead = false, failed = false; const host = stage.canvas.parentElement;
        const cssRect = () => { const b = host.getBoundingClientRect(), s = Math.min(b.width / W, b.height / H), ox = (b.width - W * s) / 2, oy = (b.height - H * s) / 2, r = threeR(); return {x: ox + r.x * s, y: oy + r.y * s, w: r.w * s, h: r.h * s}; };
        createView3d(ctx, host, cssRect).then(v => { if (dead) v.destroy(); else three = v; }).catch(() => { failed = true; });

        // ── hesab ──
        let version = 0, busy = false; const modelKey = () => JSON.stringify([st.room, st.door, st.windows, st.items, st.ceiling]);
        function recount() { st.rep = M.report(st); st.heatKey = String(++version); refresh(); }
        function check() {
            const r = st.rep; if (Math.abs(r.area - 18) <= 0.2) ctx.complete?.("area"); if (r.opens >= 90 && !r.clash && st.items.length >= 4) ctx.complete?.("door"); if (r.pass >= M.PASS - 0.005 && r.access >= 4 && !r.clash) ctx.complete?.("passage");
            if (r.day >= M.LUX.day && r.night >= M.LUX.desk) ctx.complete?.("light"); if (!r.missing.length && r.price <= M.BRIEF.budget && r.fill <= M.BRIEF.fill) ctx.complete?.("budget"); if (M.briefOk(r) && st.looked) ctx.complete?.("brief");
        }
        function done() { busy = false; held = null; recount(); check(); ctx.changed(); }
        function add(k) {
            if (st.items.length >= 24) return ctx.toast("Otaq doludur: əvvəl nəyisə silin.", {kind: "warn"}); const t = M.ITEMS[k], table = st.items.find(o => o.k === "desk" || o.k === "table"); let best = null;
            if (k === "desklamp" && table) best = {k, x: table.x + 0.3 * Math.cos(table.r * Math.PI / 180), y: table.y + 0.3 * Math.sin(table.r * Math.PI / 180), r: table.r}; else for (let y = t.d / 2; y <= st.room.d - t.d / 2 && !best; y += 0.2) for (let x = t.w / 2; x <= st.room.w - t.w / 2; x += 0.2) { const o = {k, x, y, r: 0}; if (!st.items.some(q => !M.mayOverlap(k, q.k) && M.hits(o, q)) && M.doorOpens(st.door, [...st.items, o], st.room) >= Math.min(90, st.rep.opens)) { best = o; break; } }
            if (!best) ctx.toast("Boş yer tapılmadı: mebeli özünüz yerləşdirin.", {kind: "warn"}); st.items.push(best || M.keepIn({k, x: st.room.w / 2, y: st.room.d / 2, r: 0}, st.room)); st.sel = st.items.length - 1; sound?.play("pop"); syncSel(); done();
        }
        function rotate(by = 90) { const o = st.items[st.sel]; if (!o) return ctx.toast("Əvvəl planda mebelə toxunun.", {kind: "warn"}); Object.assign(o, M.snap(M.keepIn({...o, r: (o.r + by + 360) % 360}, st.room), st.room)); sound?.play("tick"); syncSel(); done(); }
        function remove() { if (!st.items[st.sel]) return ctx.toast("Əvvəl planda mebelə toxunun.", {kind: "warn"}); st.items.splice(st.sel, 1); st.sel = -1; sound?.play("whoosh", {volume: 0.4}); done(); }
        function setRoom(w, d) { st.room = {w: Math.round(M.clamp(w, 2.4, 8) * 20) / 20, d: Math.round(M.clamp(d, 2.4, 6) * 20) / 20}; st.door = M.fitGap(st.door, M.DOOR_W, st.room); st.windows = st.windows.map(q => M.fitGap(q, q.w, st.room)); st.items = st.items.map(o => M.keepIn(o, st.room)); c.w.set(st.room.w); c.d.set(st.room.d); recount(); }
        function setView(v) { st.view = v; c.view.set(v); if (v === "3d" && three) three.setInside(false); ctx.changed(); }
        function lookInside() { if (!three) return ctx.toast(failed ? "Bu cihazda 3D görünüş açılmadı." : "3D görünüş hazırlanır, bir az gözləyin.", {kind: "warn"}); if (!has3()) setView("3d"); three.setInside(!three.inside); if (three.inside) { st.looked = true; check(); ctx.changed(); } }
        function setDay(v) { st.day = v; c.day.set(v ? "day" : "night"); recount(); ctx.changed(); }

        // ── plan üzərində hərəkətlər ──
        const toM = p => { const v = V(); return [(p.x - v.x) / v.s, (p.y - v.y) / v.s]; }, itemAt = p => { if (!hasPlan() || !inside(planR(), p)) return -1; const [x, y] = toM(p), tol = small ? 0.1 : 0.05; let best = -1, a = Infinity; st.items.forEach((o, i) => { const t = M.ITEMS[o.k], s = o.k === "rug" ? 99 : t.w * t.d; if (M.distTo(o, x, y) <= tol && s <= a) { a = s; best = i; } }); return best; };
        const wallNear = p => { const [x, y] = toM(p), r = st.room, d = {n: Math.abs(y), s: Math.abs(y - r.d), w: Math.abs(x), e: Math.abs(x - r.w)}, wall = Object.keys(d).reduce((a, b) => (d[b] < d[a] ? b : a)); return {wall, at: wall === "n" || wall === "s" ? x : y}; };
        const gapPos = g => { const v = V(), [x, y] = M.wallPoint(g.wall, g.at, st.room), n = M.inward(g.wall); return {x: v.x + (x - n[0] * 0.09) * v.s, y: v.y + (y - n[1] * 0.09) * v.s}; };
        const wallHandles = [{pos: () => { const v = V(); return {x: v.x + (st.room.w + 0.36) * v.s, y: v.y + st.room.d / 2 * v.s}; }, axis: 0}, {pos: () => { const v = V(); return {x: v.x + st.room.w / 2 * v.s, y: v.y + (st.room.d + 0.38) * v.s}; }, axis: 1}];

        stage.on("update", () => { if (!three) return; three.frame(has3()); if (!busy) three.sync({room: st.room, door: st.door, windows: st.windows, items: st.items, ceiling: st.ceiling, day: st.day, opens: st.rep.opens}, modelKey() + st.day); });
        stage.on("background", g => {
            const k = g.createLinearGradient(0, 0, 0, H); k.addColorStop(0, "#eef0ea"); k.addColorStop(1, "#dcdfd6"); g.fillStyle = k; g.fillRect(0, 0, W, H);
            if (hasPlan()) {
                const r = planR(), v = V(), rep = st.rep, bad = M.collisions(st.items, st.room); g.save(); kit.draw.roundRect(g, r.x, r.y, r.w, r.h, 12); g.fillStyle = "#fbfaf5"; g.fill(); g.clip(); g.strokeStyle = "rgba(70,110,140,.11)"; g.lineWidth = 1; for (let x = v.x % (v.s / 2); x < W; x += v.s / 2) { g.beginPath(); g.moveTo(x, r.y); g.lineTo(x, r.y + r.h); g.stroke(); } for (let y = v.y % (v.s / 2); y < r.y + r.h; y += v.s / 2) { g.beginPath(); g.moveTo(r.x, y); g.lineTo(r.x + r.w, y); g.stroke(); }
                P.walls(g, v, st); const order = st.items.map((o, i) => i).sort((a, b) => rank(st.items[a].k) - rank(st.items[b].k)); if (st.heatOn) P.heat(g, v, st, lux()); g.globalAlpha = st.heatOn ? 0.55 : 1; for (const i of order) P.piece(g, v, st.items[i], {selected: i === st.sel, bad: bad.has(i)}); g.globalAlpha = 1; if (!st.heatOn) P.route(g, v, rep, stage.time); P.sizes(g, v, st.room);
                const desk = st.items.find(o => o.k === "desk"); if (desk) { const e = st.day ? rep.day : rep.night, ok = e >= (st.day ? M.LUX.day : M.LUX.desk); kit.draw.tag(g, `${fmt(e, 0)} lx`, v.x + desk.x * v.s, v.y + desk.y * v.s, {size: small ? 20 : 15, color: ok ? P.OK : P.BAD, bg: "rgba(255,250,225,.95)"}); }
                g.restore(); if (st.heatOn) { const x = r.x + 14, y = r.y + r.h - 24, w = small ? 300 : 240, q = g.createLinearGradient(x, 0, x + w, 0); ["#1c2b52", "#5b4a8a", "#d9683f", "#f3b13c", "#fff6c9"].forEach((col, i) => q.addColorStop(i / 4, col)); g.fillStyle = "rgba(255,255,255,.92)"; kit.draw.roundRect(g, x - 8, y - 26, w + 70, 46, 8); g.fill(); g.fillStyle = q; g.fillRect(x, y, w, 10); ["0", "150", "300", "500", "2000 lx"].forEach((t, i) => ui.label(g, t, x + i * w / 4, y - 7, {size: small ? 18 : 14, align: i ? "center" : "left"})); }
            }
            if (has3() && !three) { const r = threeR(); g.fillStyle = "#cfd6d6"; kit.draw.roundRect(g, r.x, r.y, r.w, r.h, 12); g.fill(); ui.label(g, failed ? "Bu cihazda 3D görünüş açılmadı" : "3D görünüş hazırlanır…", r.x + r.w / 2, r.y + r.h / 2, {align: "center"}); }
        });
        const rank = k => (k === "rug" ? 0 : k === "chair" ? 1 : k === "desklamp" ? 3 : 2);
        ui.tabs(VIEWS, () => st.view, setView);
        // mebel
        stage.add({z: 30, cursor: "grab", hit: p => itemAt(p) >= 0, onPointerDown(p0) { const i = itemAt(p0), o = st.items[i], [x0, y0] = toM(p0), a = {x: o.x, y: o.y}; st.sel = i; busy = true; syncSel(); sound?.play("tick"); return {move(p) { const [x, y] = toM(p); Object.assign(o, M.snap(M.keepIn({...o, x: a.x + x - x0, y: a.y + y - y0}, st.room), st.room)); soon(); }, up() { syncSel(); done(); }}; }});
        let wait = 0; function soon() { const now = performance.now(); if (now - wait > 45) { wait = now; recount(); } }
        // döndərmə tutacağı
        const rot = () => { const o = st.items[st.sel], v = V(), t = M.ITEMS[o.k], R = t.d / 2 * v.s + (small ? 40 : 30), a = o.r * Math.PI / 180; return {x: v.x + o.x * v.s - R * Math.sin(a), y: v.y + o.y * v.s + R * Math.cos(a)}; };
        ui.handle({visible: () => hasPlan() && !!st.items[st.sel], z: 60, r: small ? 17 : 12, color: "#2563b0", pos: rot, set(x, y) { const o = st.items[st.sel], v = V(); o.r = ((Math.round(Math.atan2(v.x + o.x * v.s - x, y - v.y - o.y * v.s) * 180 / Math.PI / 15) * 15) % 360 + 360) % 360; Object.assign(o, M.keepIn(o, st.room)); busy = true; syncSel(); soon(); }, done, icon(g, x, y) { g.strokeStyle = "#fff"; g.lineWidth = 2.2; g.beginPath(); g.arc(x, y, 6, 0.6, 5.2); g.stroke(); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(x + 8, y - 7); g.lineTo(x + 7, y + 1); g.lineTo(x, y - 4); g.fill(); }});
        // divar, qapı, pəncərə
        for (const w of wallHandles) ui.handle({visible: hasPlan, z: 55, r: small ? 19 : 14, color: "#39424c", cursor: w.axis ? "ns-resize" : "ew-resize", pos: w.pos, set(x, y) { busy = true; const v = V(); held = v; if (w.axis) setRoom(st.room.w, (y - v.y) / v.s - 0.38); else setRoom((x - v.x) / v.s - 0.36, st.room.d); }, done, icon(g, x, y) { g.save(); g.translate(x, y); if (w.axis) g.rotate(Math.PI / 2); g.strokeStyle = "#fff"; g.lineWidth = 2.4; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(s * 3, -5); g.lineTo(s * 8, 0); g.lineTo(s * 3, 5); } g.stroke(); g.restore(); }});
        const moveGap = (get, set, width) => ({pos: () => gapPos(get()), set(x, y) { busy = true; const q = wallNear({x, y}); set(M.fitGap({...get(), ...q}, width(), st.room)); soon(); }});
        ui.handle({visible: hasPlan, z: 50, r: small ? 15 : 11, color: "#8a5a34", ...moveGap(() => st.door, d => { st.door = d; }, () => M.DOOR_W), done}); for (const i of [0, 1]) ui.handle({visible: () => hasPlan() && !!st.windows[i], z: 50, r: small ? 15 : 11, color: "#5f9cc4", ...moveGap(() => st.windows[i], w => { st.windows[i] = w; }, () => st.windows[i].w), done});
        // alətlər
        const ty = BOT + 10, th = small ? 52 : 40, tools = [["Döndər", () => rotate(90)], ["Sil", remove], ["İşıq xəritəsi", () => { st.heatOn = !st.heatOn; c.heat.set(st.heatOn); ctx.changed(); }, () => st.heatOn], [() => (st.day ? "Gündüz" : "Axşam"), () => setDay(!st.day), () => !st.day], [() => (three?.inside && has3() ? "Kənardan bax" : "İçəridən bax"), lookInside, () => !!three?.inside && has3()]];
        tools.forEach(([t, fn, on], i) => { const n = tools.length, w0 = small ? [98, 70, 128, 104, 136][i] : (W - 32 - 8 * (n - 1)) / n, x = small ? 16 + [0, 104, 180, 314, 424][i] : 16 + i * (w0 + 8); ui.button({x, y: ty, w: small ? w0 + 8 - 6 : w0, h: th}, t, fn, {active: on, kind: i === 4 ? "primary" : ""}); });
        const cols = small ? 3 : 7, gy = ty + th + 8, gh = small ? 50 : 44, gw = (W - 32 - 6 * (cols - 1)) / cols; KINDS.forEach((k, i) => stage.add({z: 800, hit: p => inside(cell(i), p, 2), onClick: () => add(k), draw(g, _s, {hovered}) { const r = cell(i); g.fillStyle = hovered ? "#ffffff" : "#f7f5ee"; kit.draw.roundRect(g, r.x, r.y, r.w, r.h, 9); g.fill(); g.strokeStyle = "rgba(31,42,55,.22)"; g.lineWidth = 1.3; g.stroke(); g.fillStyle = COLORS[k]; kit.draw.roundRect(g, r.x + 7, r.y + 8, small ? 9 : 10, r.h - 16, 4); g.fill(); g.textAlign = "left"; let s = small ? 19 : 15; const name = M.ITEMS[k].name, pr = `${M.ITEMS[k].price} ₼`; g.font = ui.font(s, 700); while (s > 13 && g.measureText(name).width > r.w - 26) g.font = ui.font(--s, 700); g.fillStyle = INK; g.fillText(name, r.x + 23, r.y + (small ? 22 : 19)); g.font = ui.font(small ? 17 : 14, 600); g.fillStyle = MUTED; g.fillText(pr, r.x + 23, r.y + (small ? 41 : 36)); }}));
        function cell(i) { return {x: 16 + (i % cols) * (gw + 6), y: gy + Math.floor(i / cols) * (gh + 5), w: gw, h: gh}; }

        // ── panel ──
        const c = {}, end = {onChange: done}, read = ctx.side.section("Ölçmələr").readouts([{id: "area", label: "Sahə", color: "#5f9cc4"}, {id: "price", label: "Qiymət", color: "#cf954f"}, {id: "pass", label: "Ən dar keçid", color: "#2f7d4a"}, {id: "door", label: "Qapı açılır"}, {id: "day", label: "Masada gündüz"}, {id: "night", label: "Masada axşam"}, {id: "fill", label: "Mebelin payı"}, {id: "clash", label: "Üst-üstə düşən"}, {id: "need", label: "Siyahıda çatmayan", wide: true, color: ACCENT}]);
        const rs = ctx.side.section("Otaq"); c.w = rs.slider({label: "Eni", min: 2.4, max: 8, step: 0.05, digits: 2, unit: "m", value: st.room.w, onInput: v => setRoom(v, st.room.d), ...end}); c.d = rs.slider({label: "Uzunu", min: 2.4, max: 6, step: 0.05, digits: 2, unit: "m", value: st.room.d, onInput: v => setRoom(st.room.w, v), ...end});
        const walls = [["n", "Yuxarı"], ["e", "Sağ"], ["s", "Aşağı"], ["w", "Sol"]].map(([value, label]) => ({value, label})); c.dw = rs.chips({label: "Qapının divarı", options: walls, value: st.door.wall, onChange: v => { st.door = M.fitGap({...st.door, wall: v}, M.DOOR_W, st.room); done(); }}); c.dp = rs.slider({label: "Qapının yeri", min: 0, max: 100, step: 1, unit: "%", digits: 0, value: 80, onInput: v => { st.door = M.fitGap({...st.door, at: v / 100 * M.wallLen(st.door.wall, st.room)}, M.DOOR_W, st.room); recount(); }, ...end}); rs.button({label: "Qapının həncəsini dəyiş", onClick: () => { st.door = {...st.door, hinge: -st.door.hinge}; done(); }});
        c.ww = rs.chips({label: "Pəncərənin divarı", options: walls, value: st.windows[0]?.wall ?? "n", onChange: v => { if (!st.windows[0]) st.windows.push({wall: v, at: 2, w: 1.6}); st.windows[0] = M.fitGap({...st.windows[0], wall: v}, st.windows[0].w, st.room); done(); }}); c.wp = rs.slider({label: "Pəncərənin yeri", min: 0, max: 100, step: 1, unit: "%", digits: 0, value: 40, onInput: v => { const q = st.windows[0]; if (q) st.windows[0] = M.fitGap({...q, at: v / 100 * M.wallLen(q.wall, st.room)}, q.w, st.room); recount(); }, ...end}); c.wz = rs.slider({label: "Pəncərənin eni", min: 0.6, max: 2.2, step: 0.1, digits: 1, unit: "m", value: st.windows[0]?.w ?? 1.6, onInput: v => { const q = st.windows[0]; if (q) st.windows[0] = M.fitGap({...q, w: v}, v, st.room); recount(); }, ...end});
        rs.button({label: "İkinci pəncərə: əlavə et / götür", onClick: () => { if (st.windows.length > 1) st.windows.pop(); else st.windows.push(M.fitGap({wall: "w", at: 2, w: 1.4}, 1.4, st.room)); done(); }});
        const os = ctx.side.section("Seçilmiş mebel"); c.name = os.note("Planda mebelə toxunun."); c.x = os.slider({label: "Soldan", min: 0, max: 8, step: 0.05, digits: 2, unit: "m", value: 0, onInput: v => moveSel({x: v}), ...end}); c.y = os.slider({label: "Yuxarıdan", min: 0, max: 6, step: 0.05, digits: 2, unit: "m", value: 0, onInput: v => moveSel({y: v}), ...end}); c.r = os.slider({label: "Dönmə", min: 0, max: 345, step: 15, digits: 0, unit: "°", value: 0, onInput: v => moveSel({r: v}), ...end}); const r1 = os.row(); r1.button({label: "Növbəti", onClick: () => { if (st.items.length) { st.sel = (st.sel + 1) % st.items.length; syncSel(); } }}); r1.button({label: "Sil", onClick: remove});
        const ls = ctx.side.section("İşıq və görünüş"); c.day = ls.chips({options: [{value: "day", label: "Gündüz"}, {value: "night", label: "Axşam"}], value: st.day ? "day" : "night", onChange: v => setDay(v === "day")}); c.view = ls.chips({label: "Görünüş", options: VIEWS, value: st.view, onChange: setView}); c.ceil = ls.toggle({label: "Tavan çırağı (2400 lm)", value: st.ceiling, onChange: v => { st.ceiling = v; done(); }}); c.heat = ls.toggle({label: "İşıq xəritəsi", value: st.heatOn, onChange: v => { st.heatOn = v; ctx.changed(); }}); const lr = ls.row(); for (const [t, x, y] of [["Sola fırlat", 40, 0], ["Sağa fırlat", -40, 0], ["Yuxarıdan", 0, 40], ["Aşağıdan", 0, -40]]) lr.button({label: t, onClick: () => three?.turn(x, y)}); ls.button({label: "Planı şəkil kimi saxla", onClick: () => savePng(stage.canvas, "otaq-plani.png", ctx)}); ls.button({label: "Jurnala yaz", kind: "primary", onClick: log});
        ctx.side.section("Necə işləyir").note("Keçid: qapıdan hər mebelin önünə ən geniş yol axtarılır və onun ən dar yeri göstərilir. Əsas keçid 80 sm-dən az olmamalıdır (əlil arabası üçün 90 sm). Stul və xalça keçidə mane sayılmır. İşıq 0,75 m hündürlükdə hesablanır: lampa E = I·cosθ/r², pəncərə bərabər parlaq səth kimi, üstəgəl divarlardan qayıdan orta işıq (əksetmə 50 %). Çöldə buludlu gün 10 000 lx götürülür; mebelin kölgəsi nəzərə alınmır. Yazı işi üçün norma 500 lx-dir. Qiymətlər şərtidir.");
        const chart = ctx.bottom.chart({title: "Pəncərədən uzaqlaşdıqca gündüz işığı", x: {label: "məsafə, m", min: 0}, y: {label: "lx", min: 0}, series: [{id: "l", color: "#cf954f"}, {id: "n", color: "#2f7d4a"}]}), table = ctx.bottom.table({columns: ["Sahə, m²", "Mebel", "Qiymət, ₼", "Keçid, sm", "Gündüz, lx", "Axşam, lx", "Qapı"], max: 30}); table.load(ctx.saved?.rows);
        function moveSel(p) { const o = st.items[st.sel]; if (!o) return; Object.assign(o, M.keepIn({...o, ...p}, st.room)); recount(); }
        function syncSel() { const o = st.items[st.sel]; c.name.set(o ? `${M.ITEMS[o.k].name}: ${fmt(M.ITEMS[o.k].w, 2)} × ${fmt(M.ITEMS[o.k].d, 2)} m, ${M.ITEMS[o.k].price} ₼` : "Planda mebelə toxunun."); if (o) { c.x.set(o.x); c.y.set(o.y); c.r.set(o.r); } }
        function log() { const r = st.rep; table.add([fmt(r.area, 1), st.items.length, r.price, fmt(r.pass * 100, 0), fmt(r.day, 0), fmt(r.night, 0), `${r.opens}°`]); sound?.play("tick"); ctx.changed(); }
        function refresh() {
            const r = st.rep; read.set("area", `${fmt(r.area, 1)} m²`); read.set("price", `${r.price} ₼`); read.set("pass", r.access ? `${fmt(r.pass * 100, 0)} sm` : "—"); read.set("door", `${r.opens}°`); read.set("day", r.day ? `${fmt(r.day, 0)} lx` : "masa yoxdur"); read.set("night", r.night ? `${fmt(r.night, 0)} lx` : "masa yoxdur"); read.set("fill", `${fmt(r.fill * 100, 0)} %`); read.set("clash", String(r.clash)); read.set("need", r.missing.length ? r.missing.map(k => M.ITEMS[k].name.toLowerCase()).join(", ") : "hamısı var");
            c.dw.set(st.door.wall); c.dp.set(st.door.at / M.wallLen(st.door.wall, st.room) * 100); const w = st.windows[0]; if (w && !busy) { c.ww.set(w.wall); c.wp.set(w.at / M.wallLen(w.wall, st.room) * 100); c.wz.set(w.w); const L = w.wall === "n" || w.wall === "s" ? st.room.d : st.room.w, n = M.inward(w.wall), [x, y] = M.wallPoint(w.wall, w.at, st.room), f = M.lights(st.room, st.items, st.windows, {day: true, ceiling: false}); chart.set("l", Array.from({length: 30}, (_, i) => { const d = 0.15 + i * (L - 0.3) / 29; return [d, f(x + n[0] * d, y + n[1] * d)]; })); chart.set("n", [[0, M.LUX.day], [L, M.LUX.day]]); }
        }
        recount();
        return {
            save: () => ({room: st.room, door: st.door, windows: st.windows, items: st.items, ceiling: st.ceiling, day: st.day, heatOn: st.heatOn, view: st.view, rows: table.rows().slice(-30)}),
            reset() { Object.assign(st, M.START(), {sel: -1, day: true, heatOn: false, looked: false}); table.clear(); c.w.set(st.room.w); c.d.set(st.room.d); c.day.set("day"); c.heat.set(false); c.ceil.set(true); three?.setInside(false); syncSel(); recount(); },
            picture: () => three?.canvas() || null, destroy() { dead = true; three?.destroy(); unfit(); },
        };
    },
};
