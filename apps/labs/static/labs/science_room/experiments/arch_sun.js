// Memarlıq · Günəş və kölgə. Memar masasında maket: binanı sürüşdürün, döndərin, ucaldın; Günəş öz yolu ilə
// gedir, kölgə həqiqi həndəsə ilə düşür. Pəncərənin və həyətin günəş saatları, kölgəlik, enliyin tapılması.
import * as M from "./arch_sun_model.js";
import {BAR, CARD, barT, barX, createDraw, createView, skyPoint} from "./arch_sun_draw.js";

export default {
    id: "arch_sun",
    title: "Günəş və kölgə",
    goal: "Binanı yerləşdirib kölgəsini, pəncərəyə və həyətə düşən günəş saatlarını ölçün, yayda kölgə, qışda işıq verən kölgəlik tapın.",
    width: 1200, height: 720,
    tasks: [
        {id: "noon", text: "21 iyunda və 21 dekabrda saat 12:00-da Günəşin hündürlüyünü jurnala yazıb müqayisə edin"},
        {id: "equal", text: "Kölgənin uzunluğu binanın hündürlüyünə bərabər olan anı tapıb jurnala yazın (fərq ən çoxu 3 %)"},
        {id: "window", text: "21 dekabrda baxılan pəncərəyə ən azı 7 saat günəş düşən yer tapın"},
        {id: "yard", text: "Hündürlüyü ən azı 21 m olan binanı elə qoyun ki, 21 martda həyətə orta hesabla ən azı 10 saat günəş düşsün"},
        {id: "shade", text: "Bakıda elə kölgəlik qurun ki, günorta pəncərə 21 iyunda tam kölgədə, 21 dekabrda isə ən azı 90 % işıqda olsun"},
        {id: "city", text: "Naməlum şəhərdə yalnız günorta kölgəsini ölçüb şəhərin enliyini hesablayın (səhv ən çoxu 1°)"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, fmt} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const num = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(v, a, b) : d);
        const view = createView(), D = createDraw(kit, view, stage.W, stage.H), S0 = M.START;
        const st = {
            x: num(sv.x, M.PLOT.x0, M.PLOT.x1, S0.x), y: num(sv.y, M.PLOT.y0, M.PLOT.y1, S0.y), rot: num(sv.rot, ...M.LIMITS.rot, 0), h: Math.round(num(sv.h, ...M.LIMITS.h, S0.h) / 3) * 3,
            over: num(sv.over, ...M.LIMITS.over, 0), lat: num(sv.lat, ...M.LIMITS.lat, M.BAKU), day: Math.round(num(sv.day, 1, 365, S0.day)), hour: num(sv.hour, 0, 24, S0.hour),
            city: num(sv.city, 25, 60, null), map: sv.map === true, play: !ctx.saved,
        };
        if (!M.fits({...M.SIZE, ...st})) { st.x = S0.x; st.y = S0.y; st.rot = 0; }
        view.set(num(sv.yaw, -Math.PI, Math.PI, -0.75));
        const sound = (n, o) => ctx.sound?.play(n, o), lat = () => st.city ?? st.lat, box = () => ({...M.SIZE, x: st.x, y: st.y, rot: st.rot, h: st.h});
        const done = id => ctx.complete?.(id);
        let sun = null, day = null, heat = null, heatDirty = true, heatWait = 0, arcs = [], known = false, logs = Array.isArray(sv.logs) ? sv.logs.filter(q => q && [q.day, q.alt].every(Number.isFinite)).slice(-60) : [];

        // ── hesablamalar ──────────────────────────────────────────────────
        const path = n => Array.from({length: 121}, (_, i) => M.sun(lat(), n, i / 5).v);
        function skyChanged() { arcs = [[M.DAYS.june, "rgba(214,120,40,.75)"], [M.DAYS.march, "rgba(160,120,60,.65)"], [M.DAYS.dec, "rgba(70,120,170,.8)"]].map(([n, color]) => ({pts: path(n), color})); arcs.push({pts: path(st.day), color: "#ffe08a", own: true}); }
        function siteChanged() { day = M.windowDay(box(), st.over, lat(), st.day); heatDirty = true; }
        function shadowLength() { const alt = sun.alt; return alt > 0.5 ? st.h * M.shadowRatio(alt) : null; }
        function all() { skyChanged(); siteChanged(); syncChart(); }
        /** Tapşırıqların yoxlanması — yalnız istifadəçi nəyisə dəyişib buraxandan sonra. */
        function settle() {
            if (!heat || heatDirty) makeHeat();
            const home = st.city == null && Math.abs(st.lat - M.BAKU) < 0.6;
            if (home && Math.abs(st.day - M.DAYS.dec) <= 2 && day.hours >= 7) done("window");
            if (home && Math.abs(st.day - M.DAYS.march) <= 2 && st.h >= 21 && heat.yard >= 10) done("yard");
            if (home && st.over > 0.05) { const q = M.shadeTest(box(), st.over, st.lat); if (q.summer < 0.005 && q.winter >= 0.9) done("shade"); }
            syncChart(); ctx.changed();
        }
        function makeHeat() { heat = M.sunMap(box(), lat(), st.day); heatDirty = false; heatWait = 0.12; }

        // ── binanı tərpətmək ──────────────────────────────────────────────
        function place(next) {
            const b = {...box(), ...next};
            if (!M.fits(b)) return false;
            Object.assign(st, {x: b.x, y: b.y, rot: b.rot, h: b.h}); siteChanged(); st.play = false; syncControls(); return true;
        }
        /** Sərhədə dirənəndə bina kənar boyu sürüşsün. */
        const slide = (x, y) => place({x, y}) || place({x}) || place({y});
        function setHour(h) { const L = M.dayLength(lat(), st.day); st.hour = M.clamp(h, Math.max(0, 12 - L / 2 - 0.5), Math.min(24, 12 + L / 2 + 0.5)); c.hour.set(st.hour); }
        const snapDrag = {up() { sound("thud", {volume: 0.4, pitch: 1.4}); settle(); }};

        const roofPoint = () => view.to(st.x, st.y, st.h + 1.6);
        const spinPoint = () => { const f = M.facadeNormal(box()); return view.to(st.x + f.x * 6.6, st.y + f.y * 6.6, 0.3); };
        const near = (p, q, r) => Math.hypot(p.x - q.x, p.y - q.y) < r;
        const inBody = p => { for (let z = 0; z <= st.h; z += 1.5) { const q = view.ground(p, z), f = M.footprint(box()); if (f.every((a, i) => { const b = f[(i + 1) % 4]; return (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) >= 0; })) return true; } return false; };
        const sunXY = () => { const q = skyPoint(sun.v); return view.to(q.x, q.y, q.z); };

        sun = M.sun(lat(), st.day, st.hour);
        stage.on("background", g => {
            sun = M.sun(lat(), st.day, st.hour); const p = sunXY(); D.studio(g, sun.alt, p); D.board(g, sun.alt);
            if (st.map && heat) D.heat(g, heat.map, heat.max, Math.max(heat.max, 1)); else D.shadows(g, box(), sun.v, sun.alt);
            D.horizon(g, false, sun.alt); for (const a of arcs) D.skyArc(g, a.pts, false, a.color, a.own ? 3 : 1.8, a.own ? null : [6, 5]);
        });
        stage.add({z: 1, hit: p => p.y > 90 && p.y < 630 && p.x < 925, cursor: "move", onPointerDown(p) { let x = p.x; return {move(q) { view.set(view.yaw + (q.x - x) * 0.006); if (view.yaw > Math.PI) view.set(view.yaw - 2 * Math.PI); if (view.yaw < -Math.PI) view.set(view.yaw + 2 * Math.PI); x = q.x; }, up() { ctx.changed(); }}; }, draw() {}});
        const body = stage.add({z: 20, hit: inBody, cursor: "grab",
            onPointerDown(p) { const a = view.ground(p), dx = st.x - a.x, dy = st.y - a.y; ctx.hint(""); return {move(q) { const b = view.ground(q); slide(M.clamp(b.x + dx, -23, 23), M.clamp(b.y + dy, -18, 18)); }, ...snapDrag}; },
            draw(g) {
                const b = box(), list = [{d: view.depth(b.x, b.y), f: () => D.building(g, b, M.NEIGHBOUR, sun.v, sun.alt, {study: true, over: st.over, lit: M.windowLit(b, st.over, sun.v)})}, {d: view.depth(M.NEIGHBOUR.x, M.NEIGHBOUR.y), f: () => D.building(g, M.NEIGHBOUR, b, sun.v, sun.alt, {color: "#c9ab86"})}, ...M.TREES.map(t => ({d: view.depth(t.x, t.y), f: () => D.tree(g, t, sun.v, sun.alt)}))];
                list.sort((p, q) => q.d - p.d).forEach(q => q.f());
            }});
        stage.add({z: 24, draw(g) { D.horizon(g, true, sun.alt); for (const a of arcs) D.skyArc(g, a.pts, true, a.color, a.own ? 3 : 1.8, a.own ? null : [6, 5]); }});
        const sunObj = stage.add({z: 30, cursor: "grab", hit: p => sun.alt > -2 && near(p, sunXY(), 30), onPointerDown() { st.play = false; ctx.hint(""); return {move(q) {
            let best = st.hour, e = Infinity; for (let t = 0; t <= 24; t += 0.05) { const s = M.sun(lat(), st.day, t); if (s.v.z < 0) continue; const k = skyPoint(s.v), w = view.to(k.x, k.y, k.z), r = Math.hypot(w.x - q.x, w.y - q.y) + Math.abs(t - st.hour) * 6; if (r < e) { e = r; best = t; } } setHour(best);
        }, up() { ctx.changed(); }}; }, draw(g, _, {hovered}) { if (sun.alt > -1) D.sunBall(g, sunXY(), sun.alt, hovered); }});
        stage.add({z: 32, cursor: "ns-resize", hit: p => near(p, roofPoint(), 22), onPointerDown(p) { const y0 = p.y, h0 = st.h; return {move(q) { const h = M.clamp(Math.round((h0 + (y0 - q.y) / 11.7) / 3) * 3, ...M.LIMITS.h); if (h !== st.h && place({h})) sound("tick", {volume: 0.5, pitch: 0.7 + h / 30}); }, ...snapDrag}; }, draw(g, _, {hovered}) { D.knob(g, roofPoint(), "up", hovered); }});
        stage.add({z: 33, cursor: "grab", hit: p => near(p, spinPoint(), 22), onPointerDown() { return {move(q) { const w = view.ground(q), a = Math.atan2(w.x - st.x, -(w.y - st.y)) / M.RAD; place({rot: Math.round(M.clamp(a, ...M.LIMITS.rot))}); }, ...snapDrag}; }, draw(g, _, {hovered}) { D.knob(g, spinPoint(), "turn", hovered); }});
        const tip = () => ({x: CARD.wall - 12 - st.over * CARD.k, y: CARD.floor - 3 * CARD.k});
        const card = stage.add({z: 60, cursor: "ew-resize", hit: p => near(p, tip(), 24), onPointerDown(p) { const x0 = p.x, o0 = st.over; st.play = false; return {move(q) { st.over = Math.round(M.clamp(o0 + (x0 - q.x) / CARD.k, ...M.LIMITS.over) * 50) / 50; c.over.set(st.over); siteChanged(); }, ...snapDrag}; },
            draw(g, _, {hovered}) { const b = box(), prof = M.profile(b, sun.v), lit = M.windowLit(b, st.over, sun.v), cov = prof ? M.covered(st.over, Math.tan(prof * M.RAD)) : 1; D.section(g, {over: st.over, prof, lit, blocked: prof && cov < 0.99 && lit < 0.01, hot: hovered, night: sun.alt <= 0}); }});
        stage.add({z: 61, hit: p => p.x > BAR.x - 14 && p.x < BAR.x + BAR.w + 14 && p.y > 652 && p.y < 712, cursor: "ew-resize", onPointerDown(p) { st.play = false; setHour(barT(p.x)); return {move(q) { setHour(barT(q.x)); }, up() { ctx.changed(); }}; },
            draw(g, _, {hovered}) { D.timeline(g, {list: day.list, hours: day.hours, hour: st.hour, playing: st.play, hot: hovered, known: true}); }});
        stage.add({z: 62, hit: p => near(p, {x: 50, y: 687}, 24), onClick() { st.play = !st.play; sound("click"); }, draw() {}});
        stage.add({z: 63, hit: p => p.x > 936 && p.x < 1184 && p.y > 406 && p.y < 446, onClick() { setMap(!st.map); }, draw(g, _, {hovered}) {
            g.fillStyle = st.map ? "#d4502c" : hovered ? "#4a3220" : "rgba(28,18,10,.84)"; kit.draw.roundRect(g, 936, 406, 248, 40, 10); g.fill(); g.strokeStyle = "rgba(222,184,110,.6)"; g.lineWidth = 1; g.stroke(); g.fillStyle = "#fff6df"; g.font = kit.draw.font(14, 700); g.textAlign = "center"; g.fillText(st.map ? "Kölgəyə qayıt" : "Günəş saatları xəritəsi", 1060, 431); if (st.map && heat) D.heatKey(g, heat.max);
        }});
        stage.on("overlay", g => { const L = shadowLength(), secret = st.city != null; D.hud(g, [[M.dateText(st.day), M.clock(st.hour)], ["Enlik φ", secret ? "?" : `${fmt(st.lat, 1)}°`], ["Hündürlük h", secret ? "?" : `${fmt(sun.alt, 1)}°`], ["Kölgə", L ? `${fmt(L, 1)} m` : "—"]]); });

        // ── yan panel ─────────────────────────────────────────────────────
        const c = {}, end = {onChange: settle};
        const read = ctx.side.section("Ölçmələr").readouts([{id: "alt", label: "Günəşin hündürlüyü h", unit: "°", digits: 1, color: "#d98a12"}, {id: "az", label: "Azimut (şimaldan)", unit: "°", digits: 0}, {id: "sh", label: "Kölgənin uzunluğu", unit: "m", digits: 1, color: "#3b4a7a"}, {id: "len", label: "Günün uzunluğu", unit: "saat", digits: 1}, {id: "win", label: "Pəncərədə günəş", unit: "saat", digits: 1, color: "#d4502c"}, {id: "yard", label: "Həyətdə günəş, orta", unit: "saat", digits: 1, color: "#5c8a4a"}]);
        const tm = ctx.side.section("Tarix və vaxt");
        c.date = tm.chips({label: "Tarix", options: [{value: 80, label: "21 mart"}, {value: 172, label: "21 iyun"}, {value: 266, label: "23 sentyabr"}, {value: 355, label: "21 dekabr"}], value: st.day, onChange: v => { setDay(v); settle(); }});
        c.day = tm.slider({label: "İlin günü", min: 1, max: 365, step: 1, value: st.day, format: M.dateText, onInput: setDay, ...end});
        c.hour = tm.slider({label: "Günəş vaxtı", min: 0, max: 24, step: 1 / 12, value: st.hour, format: M.clock, onInput: v => { st.play = false; setHour(v); }, ...end});
        const tr = tm.row(); tr.button({label: "Saat 12:00", onClick() { st.play = false; setHour(12); }}); tr.button({label: "Jurnala yaz", kind: "primary", onClick: log});
        const bs = ctx.side.section("Bina");
        const move = key => v => { if (!place({[key]: v})) c[key].set(st[key]); };
        c.x = bs.slider({label: "Şərqə doğru", min: -17, max: 17, step: 0.5, value: st.x, unit: "m", digits: 1, onInput: move("x"), ...end});
        c.y = bs.slider({label: "Şimala doğru", min: -14, max: 14, step: 0.5, value: st.y, unit: "m", digits: 1, onInput: move("y"), ...end});
        c.rot = bs.slider({label: "Dönmə", min: -90, max: 90, step: 1, value: st.rot, unit: "°", digits: 0, onInput: move("rot"), ...end});
        c.h = bs.slider({label: "Binanın hündürlüyü", min: 6, max: 24, step: 3, value: st.h, unit: "m", digits: 0, onInput: move("h"), ...end});
        c.over = bs.slider({label: "Kölgəliyin çıxıntısı", min: 0, max: 2.5, step: 0.02, value: st.over, unit: "m", digits: 2, onInput: v => { st.over = v; st.play = false; siteChanged(); }, ...end});
        c.map = bs.toggle({label: "Günəş saatları xəritəsi", value: st.map, onChange: v => setMap(v)});
        c.yaw = bs.slider({label: "Maketə baxış bucağı", min: -180, max: 180, step: 2, value: view.yaw / M.RAD, unit: "°", digits: 0, onInput: v => view.set(v * M.RAD), onChange: () => ctx.changed()});
        const cs = ctx.side.section("Şəhər");
        c.lat = cs.slider({label: "Enlik φ", min: 0, max: 66, step: 0.1, value: st.lat, unit: "° şm.", digits: 1, onInput: v => { st.lat = v; if (st.city != null) leaveCity(); all(); setHour(st.hour); }, ...end});
        const cr = cs.row(); cr.button({label: "Bakı", onClick() { leaveCity(); st.lat = M.BAKU; c.lat.set(M.BAKU); all(); settle(); }}); cr.button({label: "Naməlum şəhər", onClick: enterCity});
        const answer = cs.input({label: "Şəhərin enliyi, dərəcə", placeholder: "məsələn 52", submitLabel: "Yoxla", maxLength: 6, hint: "Saat 12:00-da tan h = binanın hündürlüyü ÷ kölgə, sonra φ = 90° − h + δ.", onSubmit: check});
        ctx.side.section("Necə işləyir").note("Meyl δ = 23,44°·sin(360°(284 + n)/365), saat bucağı H = 15°·(t − 12). Hündürlük: sin h = sin φ·sin δ + cos φ·cos δ·cos H. Vaxt Günəş vaxtıdır, saat qurşağı və havanın şüanı sındırması nəzərə alınmır. Pəncərə yarıdan çox işıqlananda «günəşli» sayılır, kölgəlik yanlara doğru uzun götürülür. 21 iyunda δ = +23,4°, 21 dekabrda δ = −23,4°.");

        const chAlt = ctx.bottom.chart({title: "Günəşin hündürlüyü: seçilmiş gün qırmızı, 21 iyun narıncı, 21 dekabr mavi", x: {label: "saat", min: 0, max: 24}, y: {label: "h, °", min: 0, max: 90}, series: [{id: "june", color: "#e2904a"}, {id: "dec", color: "#5c8fc0"}, {id: "own", color: "#c22f12"}]});
        const chYear = ctx.bottom.chart({title: "Pəncərədə günəş saatları il boyu", x: {label: "ilin günü", min: 0, max: 365}, y: {label: "saat", min: 0, max: 12}, series: [{id: "w", color: "#d4502c"}]});
        const table = ctx.bottom.table({columns: ["#", "Tarix", "Vaxt", "φ, °", "h, °", "Bina, m", "Kölgə, m", "Pəncərə, saat", "Həyət, saat"]});
        table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 9));

        function syncChart() {
            if (st.city == null) { const line = n => Array.from({length: 97}, (_, i) => [i / 4, Math.max(0, M.sun(st.lat, n, i / 4).alt)]); chAlt.set("june", line(172)); chAlt.set("dec", line(355)); chAlt.set("own", line(st.day)); } else chAlt.clear();
            const b = box(); chYear.set("w", Array.from({length: 27}, (_, i) => [1 + i * 14, M.windowDay(b, st.over, lat(), 1 + i * 14, 0.25).hours])); chYear.guides([{x: st.day, color: "#94a3b8"}]);
        }
        function syncControls() { for (const k of ["x", "y", "rot", "h", "over", "lat", "day"]) c[k].set(st[k]); }
        function setDay(v) { st.day = v; c.day.set(v); c.date.set(v); skyChanged(); siteChanged(); setHour(st.hour); }
        function setMap(v) { st.map = v; c.map.set(v); if (v) makeHeat(); sound("tick"); ctx.changed(); }
        function enterCity() { st.city = M.cityFrom(Math.random); st.play = false; all(); setHour(9); answer.message(""); answer.set(""); sound("whoosh"); ctx.hint("Saat 12:00-da kölgəni ölçün və şəhərin enliyini hesablayın."); ctx.toast("Günəşin hündürlüyü gizlidir: onu kölgədən tapın."); ctx.changed(); }
        function leaveCity() { st.city = null; }
        function check(text) {
            if (st.city == null) return answer.message("Əvvəlcə «Naməlum şəhər» düyməsini basın.", "error");
            const v = parseFloat(String(text).replace(",", "."));
            if (!Number.isFinite(v)) return answer.message("Dərəcə ilə ədəd yazın.", "error");
            if (Math.abs(v - st.city) <= 1) { const was = st.city; leaveCity(); st.lat = was; c.lat.set(was); all(); done("city"); sound("ding"); answer.message(`Düzdür: enlik ${was}° şimaldır.`, "ok"); ctx.hint(""); ctx.changed(); } else { sound("error", {volume: 0.4}); answer.message("Uyğun gəlmir. Kölgəni məhz 12:00-da ölçün və δ-nın işarəsinə baxın.", "error"); }
        }
        function log() {
            const L = shadowLength(); if (L == null) return ctx.toast("Günəş üfüqdən aşağıdadır: ölçmə alınmır.", {kind: "warn"});
            if (heatDirty) makeHeat(); const secret = st.city != null;
            table.add([table.rows().length + 1, M.dateText(st.day), M.clock(st.hour), secret ? "?" : fmt(st.lat, 1), secret ? "?" : fmt(sun.alt, 1), st.h, fmt(L, 1), fmt(day.hours, 1), fmt(heat.yard, 1)]); sound("tick");
            if (!secret) {
                if (Math.abs(st.hour - 12) < 0.05) logs.push({day: st.day, alt: sun.alt, lat: st.lat});
                const j = logs.find(q => q.day === M.DAYS.june), d = logs.filter(q => q.day === M.DAYS.dec).find(q => j && q.lat === j.lat); if (j && d) { done("noon"); ctx.toast(`Fərq ${fmt(j.alt - d.alt, 1)}°: bu, 2 × 23,44°-dir.`, {kind: "ok"}); }
                if (Math.abs(L / st.h - 1) <= 0.03) done("equal");
            }
            ctx.changed();
        }

        // ── dövr ──────────────────────────────────────────────────────────
        let tick = 0;
        stage.on("update", (dt, real) => {
            if (st.play && dt) { st.hour += dt * 0.75; const L = M.dayLength(lat(), st.day); if (st.hour > 12 + L / 2 + 0.3) st.hour = 12 - L / 2 - 0.3; c.hour.set(st.hour); }
            heatWait -= real; if (heatDirty && heatWait <= 0) makeHeat();
            if (++tick % 6) return;
            const s = M.sun(lat(), st.day, st.hour), secret = st.city != null, L = s.alt > 0.5 ? st.h * M.shadowRatio(s.alt) : null;
            read.set("alt", secret ? "?" : s.alt); read.set("az", s.az); read.set("sh", L ?? "—"); read.set("len", secret ? "?" : M.dayLength(st.lat, st.day)); read.set("win", day.hours); read.set("yard", heat ? heat.yard : "—"); c.yaw.set(view.yaw / M.RAD);
        });
        all();
        if (!ctx.saved) ctx.hint("Binanı tutub sürüşdürün: qonşunun kölgəsi pəncərəni örtür.");
        return {
            save: () => ({x: st.x, y: st.y, rot: st.rot, h: st.h, over: st.over, lat: st.lat, day: st.day, hour: st.hour, city: st.city, map: st.map, yaw: view.yaw, logs: logs.slice(-60), rows: table.rows()}),
            reset() { Object.assign(st, S0, {city: null, play: true}); logs = []; view.set(-0.75); setMap(false); table.clear(); all(); syncControls(); c.date.set(st.day); setHour(st.hour); answer.set(""); answer.message(""); ctx.hint("Binanı tutub sürüşdürün: qonşunun kölgəsi pəncərəni örtür."); },
            destroy() { for (const o of [body, sunObj, card]) stage.remove(o); },
        };
    },
};
