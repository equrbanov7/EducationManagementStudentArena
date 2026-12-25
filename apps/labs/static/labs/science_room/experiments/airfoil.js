// Mühəndislik · Aerodinamik boru. Qanad kəsiyini tutub çevirin: tüstü xətləri, təzyiq və tərəzi dərhal cavab verir.
// Axın və qüvvələr: airfoil_model.js. Eyni profillə «Uçuş» rejimində təyyarəni qaldırmaq olar.
import * as A from "./airfoil_model.js";
import {BOX, DESK, PIVOT, createScene} from "./airfoil_scene.js";
import {createFlight} from "./airfoil_flight.js";

const START = {t: 12, f: 4, v: 30, c: 0.3, a: 2, m: 700}, L = A.LIMITS, PX = 470;
const PROFILES = [{value: "12,0", label: "Simmetrik"}, {value: "12,4", label: "Əyri"}, {value: "6,2", label: "Nazik"}, {value: "18,3", label: "Qalın"}];

export default {
    id: "airfoil",
    title: "Aerodinamik boru",
    goal: "Qanad kəsiyinin qaldırıcı və müqavimət qüvvəsini hücum bucağından və sürətdən asılı ölçün, axının qopmasını görün.",
    width: 1200, height: 720,
    tasks: [
        {id: "zero", text: "Əyri profilin qaldırıcı qüvvəsi sıfır olan bucağı tapıb jurnala yazın (|Cl| < 0,03)"},
        {id: "slope", text: "Cl–α xəttinin meylini ölçün: −5° ilə 8° arasında eyni profil və sürətdə 4 nöqtə yazın"},
        {id: "square", text: "L ~ v² qanununu yoxlayın: eyni bucaqda sürəti iki dəfə artırıb hər iki ölçünü yazın"},
        {id: "stall", text: "Axının qopmasını tapın: daha böyük bucaqda Cl-in 10 %-dən çox azaldığını iki ölçü ilə göstərin"},
        {id: "ratio", text: "Ən böyük L/D bucağını tapın: ən azı 5 nöqtə, ən yaxşısı hər iki tərəfdən yoxlanılsın"},
        {id: "takeoff", text: "«Uçuş»da 900 kq və ya daha ağır təyyarəni 28 m/s-dən kiçik sürətlə havaya qaldırın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const scene = createScene(kit, stage.W, stage.H), sky = createFlight(kit, stage.W, stage.H, DESK);
        const st = {show: {map: saved.map === true, arrows: saved.arrows === true, smoke: true}, fly: false, h: 0, vh: 0, dirty: true, last: 0, shown: {L: 0, D: 0}, stalled: null, touched: !!ctx.saved, air: false};
        for (const k of Object.keys(START)) st[k] = Number.isFinite(saved[k]) ? fx.clamp(saved[k], ...L[k]) : START[k];
        const now = () => ({alpha: st.a, v: st.v, c: st.c, m: st.m});
        let sec = A.section(st.t, st.f), k = A.forces(sec, now()), plane = A.flight(sec, now()), rows = [], wind = null, buffet = null;
        const sound = (n, o) => ctx.sound?.play(n, o);

        function refresh(shape) {
            if (shape) sec = A.section(st.t, st.f);
            k = A.forces(sec, now()); plane = A.flight(sec, now()); st.dirty = true;
            if (k.stalled !== st.stalled) {
                if (st.stalled === false && k.stalled) { sound("whoosh", {pitch: 0.5, volume: 0.9}); ctx.hint("Axın üst səthdən qopdu: qaldırıcı qüvvə azalır, müqavimət kəskin artır."); }
                else if (st.stalled && !k.stalled) ctx.hint("");
                st.stalled = k.stalled;
            }
        }
        const set = (key, v, shape) => { st[key] = v; st.touched = true; refresh(shape); };
        function angle(v) { set("a", fx.clamp(Math.round(v * 2) / 2, ...L.a)); aS.set(st.a); }

        // ── səhnə ─────────────────────────────────────────────────────────
        stage.on("background", g => scene.background(g));
        stage.add({z: 2, draw(g) {
            if (st.fly) return;
            const t = stage.time, dt = st.dt || 0;
            scene.fan(g, dt, st.v); g.save(); scene.clip(g);
            if (st.show.map) scene.map(g);
            if (st.show.smoke) { scene.smoke(g, t, dt, st.v); scene.vortices(g, t, st.v); }
            scene.protractor(g, st.a, L.a);
            g.restore();
        }});
        const tail = () => { const q = st.a * Math.PI / 180, r = 0.75 * scene.cpx; return {x: PIVOT.x + r * Math.cos(q), y: PIVOT.y + r * Math.sin(q)}; };
        const shake = () => (k.stalled ? Math.sin(stage.time * 47) * 0.35 * Math.min(1, st.v / 40) * (stage.paused ? 0 : 1) : 0);
        stage.add({
            z: 10, cursor: "grab",
            hit(p) { if (st.fly) return false; const e = tail(), q = -st.a * Math.PI / 180, dx = p.x - PIVOT.x, dy = p.y - PIVOT.y, x = dx * Math.cos(q) - dy * Math.sin(q), y = dx * Math.sin(q) + dy * Math.cos(q); return Math.hypot(p.x - e.x, p.y - e.y) < 24 || (x > -0.27 * scene.cpx && x < 0.77 * scene.cpx && Math.abs(y) < 26); },
            onPointerDown(p) {
                const dir = q => Math.atan2(q.y - PIVOT.y, q.x - PIVOT.x) * 180 / Math.PI, front = p.x < PIVOT.x - 12, d = q => { const a = front ? Math.atan2(PIVOT.y - q.y, PIVOT.x - q.x) * 180 / Math.PI : dir(q); return a; }, off = st.a - d(p);
                st.drag = true; sound("tick"); if (!st.touched) ctx.hint("Bucağı artırın, tərəzidə L-in necə dəyişdiyinə baxın.");
                return {move(q) { angle(d(q) + off); }, up() { st.drag = false; ctx.changed(); }};
            },
            draw(g, s, {hovered}) {
                if (st.fly) return;
                g.save(); scene.clip(g); const hot = hovered || st.drag;
                scene.wing(g, sec, st.a + shake(), PIVOT.x, PIVOT.y, scene.cpx, hot);
                if (st.show.arrows) scene.arrows(g);
                else {
                    const l = Math.sign(k.L) * Math.min(185, 14 + Math.abs(k.L) * 0.9), d = Math.min(240, 14 + k.D * 4.5);
                    draw.arrow(g, PIVOT.x, PIVOT.y, PIVOT.x, PIVOT.y - l, "#7ff0a8", 5); draw.arrow(g, PIVOT.x, PIVOT.y, PIVOT.x + d, PIVOT.y, "#ff8a6b", 5);
                    draw.tag(g, `L = ${kit.fmt(st.shown.L, 1)} N`, PIVOT.x - 12, PIVOT.y - l * 0.86, {size: 14, align: "right", bg: "rgba(8,18,26,.88)", color: "#7ff0a8"});
                }
                const e = tail(), pulse = st.touched ? 0 : (stage.time * 0.7) % 1;
                g.fillStyle = hot ? "#ffe3a3" : "#ffd166"; g.beginPath(); g.arc(e.x, e.y, 11, 0, 6.283); g.fill(); g.strokeStyle = "#5b3c00"; g.lineWidth = 2; g.stroke();
                if (pulse) { g.strokeStyle = `rgba(255,209,102,${1 - pulse})`; g.lineWidth = 3; g.beginPath(); g.arc(e.x, e.y, 12 + 22 * pulse, 0, 6.283); g.stroke(); }
                const inf = (t, y, c) => draw.tag(g, t, BOX.x + BOX.w - 14, y, {size: 14, align: "right", bg: "rgba(8,18,26,.85)", color: c});
                inf(`α = ${kit.fmt(st.a, 1)}°`, BOX.y + BOX.h - 22, "#ffd166"); if (k.stalled) inf("Axın qopub", BOX.y + BOX.h - 52, "#ff9d84");
                if (st.show.map) { inf("mavi: sorma (təzyiq azdır)", BOX.y + 22, "#8ccbff"); inf("qırmızı: təzyiq çoxdur", BOX.y + 50, "#ff9d84"); }
                g.restore(); scene.glass(g);
            },
        });
        stage.add({z: 12, draw(g) {                                     // uçuş rejimi
            if (!st.fly) return;
            g.save(); g.beginPath(); g.rect(0, 0, stage.W, DESK); g.clip();
            const dt = st.dt || 0, y = sky.GY + 62 - Math.min(190, st.h * 9), pitch = fx.clamp(st.air ? st.vh * 2.2 : 0, -5, 11);
            sky.backdrop(g, Math.max(0, st.h - 21), dt, st.v);
            const s = Math.max(0.2, 1 - st.h / 18); if (st.h < 16) draw.shadow(g, PX, sky.GY + 62, 280 * s, 0.4 * s);
            sky.plane(g, PX, y, pitch, dt, st.v, (gg, x, yy, size) => { gg.save(); gg.translate(x + size * 0.25, yy); gg.scale(-1, 1); scene.wing(gg, sec, st.a, 0, 0, size, false); gg.restore(); });
            const l = Math.sign(plane.L) * Math.min(150, Math.abs(plane.L) * 0.75 / 80), w = Math.min(150, plane.W / 80), top = y - 112;
            draw.arrow(g, PX, top, PX, top - l, "#0c7a3d", 6); draw.arrow(g, PX - 40, y - 78, PX - 40, y - 78 + w * 0.75, "#a3261a", 6);
            draw.tag(g, `L = ${kit.fmt(plane.L / 1000, 2)} kN`, PX + 14, top - l * 0.6, {size: 15, align: "left", bg: "rgba(255,255,255,.94)", color: "#0a5c2f"});
            draw.tag(g, `m·g = ${kit.fmt(plane.W / 1000, 2)} kN`, PX - 54, y - 66 + w * 0.6, {size: 15, align: "right", bg: "rgba(255,255,255,.94)", color: "#8a1f15"});
            draw.tag(g, st.air ? `Havadadır: ${kit.fmt(st.h, 0)} m` : plane.L > plane.W ? "Qalxır" : `Çatmır: ${kit.fmt(Math.max(0, 1 - plane.L / plane.W) * 100, 0)} %`, 1170, 110, {size: 17, align: "right", bg: "rgba(12,30,44,.88)", color: st.air ? "#7ff0a8" : "#ffd166"});
            if (k.stalled) draw.tag(g, "Axın qopub", 1170, 146, {size: 15, align: "right", bg: "rgba(12,30,44,.88)", color: "#ff9d84"});
            g.restore();
        }});
        // pult: tərəzi, sürətölçən, düymələr
        stage.add({z: 60, draw(g) {
            const cell = (x, w, label, v, color) => { g.font = draw.font(13, 700); g.textAlign = "left"; g.fillStyle = "#c3ced4"; g.fillText(label, x + 2, 580); draw.lcd(g, x, 588, w, 40, v, {color, size: 23}); };
            const q = st.fly ? plane : null;
            cell(556, 146, st.fly ? "L, kN" : "L, N", st.fly ? kit.fmt(q.L / 1000, 2) : kit.fmt(st.shown.L, 1), "#7ff0a8"); cell(714, 146, st.fly ? "m·g, kN" : "D, N", st.fly ? kit.fmt(q.W / 1000, 2) : kit.fmt(st.shown.D, 2), "#ff9d84");
            cell(872, 146, "Cl", kit.fmt(st.fly ? q.clw : k.cl, 2), "#ffd166"); cell(1030, 146, st.fly ? "L / m·g" : "L / D", kit.fmt(st.fly ? q.L / q.W : k.ratio, st.fly ? 2 : 1), "#8ccbff");
            const cx = 100, cy = 628, r = 62; g.fillStyle = "#0e151a"; g.beginPath(); g.arc(cx, cy, r + 9, 0, 6.283); g.fill(); g.strokeStyle = "#8c9aa3"; g.lineWidth = 3; g.stroke(); g.fillStyle = "#f3f1e8"; g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.fill();
            g.strokeStyle = "#2c363c"; g.lineWidth = 1.6; g.font = draw.font(13, 700); g.textAlign = "center"; g.fillStyle = "#2c363c";
            for (let v = 0; v <= 80; v += 10) { const a = (135 + v / 80 * 270) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); g.beginPath(); g.moveTo(cx + c * (r - 2), cy + s * (r - 2)); g.lineTo(cx + c * (r - 9), cy + s * (r - 9)); g.stroke(); if (v % 20 === 0) g.fillText(String(v), cx + c * (r - 21), cy + s * (r - 21) + 5); }
            const a = (135 + st.v / 80 * 270) * Math.PI / 180; g.strokeStyle = "#c8402c"; g.lineWidth = 3.4; g.lineCap = "round"; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14)); g.stroke(); g.fillStyle = "#2c363c"; g.beginPath(); g.arc(cx, cy, 5, 0, 6.283); g.fill(); g.fillText("m/s", cx, cy + 50);
            const info = [["Profil", `qalınlıq ${st.t} %, əyrilik ${st.f} %`], ["Bucaq", `${kit.fmt(st.a, 1)}°`], [st.fly ? "Kütlə" : "Xorda", st.fly ? `${st.m} kq` : `${kit.fmt(st.c, 2)} m`]];
            info.forEach(([a1, b1], i) => { const y = 580 + i * 42; g.textAlign = "left"; g.font = draw.font(13, 700); g.fillStyle = "#a8b6bd"; g.fillText(a1, 200, y); g.font = draw.font(17, 700); g.fillStyle = "#eef3f5"; g.fillText(b1, 200, y + 20); });
        }});
        const toggle = key => { st.show[key] = !st.show[key]; toggles[key]?.set(st.show[key]); st.dirty = true; sound("click"); ctx.changed(); };
        const btn = (x, y, w, text, go, on, main) => stage.add({z: 62, hit: p => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + 42, onClick: go, draw(g, s, {hovered}) {
            const lit = on?.(); g.fillStyle = main ? (hovered ? "#3c8df0" : "#2673d8") : lit ? "#ffd166" : hovered ? "#66767f" : "#4c5a62"; draw.roundRect(g, x, y, w, 42, 9); g.fill(); g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1; g.stroke();
            g.font = draw.font(15, 700); g.textAlign = "center"; g.fillStyle = lit && !main ? "#3a2800" : "#fff"; g.fillText(typeof text === "function" ? text() : text, x + w / 2, y + 26);
        }});
        btn(552, 652, 150, () => (st.fly ? "Bucaq +0,5°" : "Təzyiq xəritəsi"), () => (st.fly ? angle(st.a + 0.5) : toggle("map")), () => !st.fly && st.show.map);
        btn(712, 652, 150, () => (st.fly ? "Sürət +1 m/s" : "Təzyiq oxları"), () => { if (!st.fly) return toggle("arrows"); set("v", Math.min(L.v[1], st.v + 1)); vS.set(st.v); }, () => !st.fly && st.show.arrows);
        btn(872, 652, 150, () => (st.fly ? "Boruya qayıt" : "Uçuş"), () => fly(!st.fly), () => st.fly); btn(1032, 652, 148, "Jurnala yaz", () => log(), null, true);

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "cl", label: "Cl (qaldırma)", digits: 2, color: "#0c7a3d"}, {id: "cd", label: "Cd (müqavimət)", digits: 4, color: "#c8452f"},
            {id: "q", label: "Dinamik təzyiq", unit: "Pa", digits: 0, color: "#a77400"}, {id: "re", label: "Reynolds ədədi", color: "#1f6fc0"},
        ]);
        const ctl = ctx.side.section("İdarə"), slide = (o, key, shape) => ctl.slider({min: L[key][0], max: L[key][1], value: st[key], ...o, onInput: v => { set(key, v, shape); if (shape) prof.set(`${st.t},${st.f}`); }, onChange: () => ctx.changed()});
        const aS = slide({label: "Hücum bucağı α", step: 0.5, unit: "°", digits: 1}, "a"), vS = slide({label: "Hava sürəti v", step: 1, unit: "m/s", digits: 0}, "v");
        const row = ctl.row(); row.button({label: "Jurnala yaz", kind: "primary", onClick: () => log()});
        const shapeSec = ctx.side.section("Profil");
        const prof = shapeSec.chips({options: PROFILES, value: `${st.t},${st.f}`, onChange(v) { [st.t, st.f] = v.split(",").map(Number); tS.set(st.t); fS.set(st.f); refresh(true); sound("clink"); ctx.changed(); }});
        const shapeS = (o, key) => shapeSec.slider({min: L[key][0], max: L[key][1], value: st[key], ...o, onInput: v => { set(key, v, true); prof.set(`${st.t},${st.f}`); }, onChange: () => ctx.changed()});
        const tS = shapeS({label: "Qalınlıq", step: 1, unit: "%", digits: 0}, "t"), fS = shapeS({label: "Əyrilik", step: 1, unit: "%", digits: 0}, "f"), cS = shapeS({label: "Xorda (öndən arxaya)", step: 0.05, unit: "m", digits: 2}, "c");
        const seeS = ctx.side.section("Görünüş"), toggles = {
            smoke: seeS.toggle({label: "Tüstü xətləri", value: true, onChange: v => { st.show.smoke = v; }}),
            map: seeS.toggle({label: "Təzyiq xəritəsi", value: st.show.map, onChange: v => { st.show.map = v; st.dirty = true; ctx.changed(); }}),
            arrows: seeS.toggle({label: "Səthdə təzyiq oxları", value: st.show.arrows, onChange: v => { st.show.arrows = v; ctx.changed(); }}),
        };
        const flyS = ctx.side.section("Uçuş"), flyT = flyS.toggle({label: "Təyyarə rejimi", value: false, onChange: v => fly(v)});
        const mS = flyS.slider({label: "Təyyarənin kütləsi", min: L.m[0], max: L.m[1], step: 50, value: st.m, unit: "kq", digits: 0, onInput: v => set("m", v), onChange: () => ctx.changed()});
        ctx.side.section("Necə işləyir").note("L = Cl·ρv²/2·S, hava 1,225 kq/m³, borudakı qanadın eni 0,5 m. Axın Jukovski profili üçün Kutta şərti ilə hesablanır: hər dərəcə Cl-ə təxminən 0,11 əlavə edir. Böyük bucaqda axın üst səthdən qopur; qopma və müqavimət təcrübəyə uyğunlaşdırılmış sadə modellə verilir. Topalar eyni anda buraxılır: yuxarıdakılar arxaya tez çatır. Hərəkət yavaşıdılıb, borunun divarlarının təsiri nəzərə alınmayıb. Uçuşda qanad 16 m²-dir və uclarından axın Cl-i təxminən 21 % azaldır.");

        const chCl = ctx.bottom.chart({title: "Cl hücum bucağından asılı (jurnal, sarı xətt: axın qopmasaydı)", x: {label: "α, °", min: -8, max: 22}, y: {label: "Cl", min: -1, max: 2}, series: [{id: "th", color: "#c99a1d"}, {id: "old", color: "#9aa7b2", type: "dots"}, {id: "now", color: "#0c7a3d", type: "dots"}]});
        const chPol = ctx.bottom.chart({title: "Polyar: Cl müqavimətdən asılı (yaşıl: indiki profil)", x: {label: "Cd", min: 0, max: 0.1}, y: {label: "Cl", min: -1, max: 2}, series: [{id: "old", color: "#9aa7b2", type: "dots"}, {id: "now", color: "#0c7a3d", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Profil", "Xorda, m", "v, m/s", "α, °", "L, N", "D, N", "Cl", "Cd", "L/D"], max: 60});
        const note = ctx.bottom.section("Nəticə").note("4 nöqtədən sonra burada Cl–α xəttinin meyli görünəcək.");
        const good = r => r && ["t", "f", "c", "v", "a", "L", "D"].every(q => Number.isFinite(r[q])) && r.v > 0 && r.c > 0 && r.D > 0;
        function line(r, i) { const q = A.pressure(r.v) * r.c * A.SPAN; return [i + 1, `${r.t} / ${r.f} %`, kit.fmt(r.c, 2), kit.fmt(r.v, 0), kit.fmt(r.a, 1), kit.fmt(r.L, 1), kit.fmt(r.D, 2), kit.fmt(r.L / q, 2), kit.fmt(r.D / q, 4), kit.fmt(r.L / r.D, 1)]; }
        function plot() {
            const pts = {now: [[], []], old: [[], []]};
            for (const r of rows) { const q = A.pressure(r.v) * r.c * A.SPAN, o = pts[r.t === st.t && r.f === st.f ? "now" : "old"]; o[0].push([r.a, r.L / q]); o[1].push([r.D / q, r.L / q]); }
            for (const id of ["now", "old"]) { chCl.set(id, pts[id][0]); chPol.set(id, pts[id][1]); }
            const th = []; for (let a = -8; a <= 14; a += 2) th.push([a, 0.93 * 8 * Math.PI * sec.R / sec.chord * Math.sin(a * Math.PI / 180 + sec.beta)]); chCl.set("th", th.filter(p => p[1] < 2 && p[1] > -1));
            const lin = rows.filter(r => r.t === st.t && r.f === st.f && r.a >= -5 && r.a <= 8);
            if (new Set(lin.map(r => r.a)).size >= 3) { const f = A.fitSlope(lin); note.set(`İndiki profil: meyl ${kit.fmt(f.k, 3)} 1/° (${kit.fmt(f.perRad, 2)} 1/rad, nazik profil nəzəriyyəsi 2π = 6,28), Cl = 0 bucağı ${kit.fmt(f.zero, 1)}°.`); }
            else note.set("Eyni profil üçün 3–4 nöqtədən sonra burada Cl–α xəttinin meyli görünəcək.");
        }
        function log() {
            if (st.fly) { ctx.toast("Jurnal boruda aparılır: «Boruya qayıt» basın.", {kind: "warn"}); return; }
            if (rows.length >= 60) rows.shift();
            const n = 1 + 0.004 * Math.sin(rows.length * 12.9 + st.a * 3.1), r = {t: st.t, f: st.f, c: st.c, v: st.v, a: st.a, L: k.L * n, D: k.D * (2 - n)};   // tərəzinin 0,4 % xətası
            rows.push(r); table.add(line(r, table.rows().length)); plot(); sound("tick"); ctx.changed();
            for (const id of A.checkRows(rows)) ctx.complete?.(id);      // "zero", "slope", "square", "stall", "ratio"
        }
        function fly(on) {
            st.fly = on; st.h = 0; st.vh = 0; st.air = false; flyT.set(on); sound("click");
            ctx.hint(on ? "Sürəti və bucağı artırın: L çəkidən böyük olanda təyyarə qalxır. Uçuşda bu qanad 16 m²-dir." : "");
        }
        function flightStep(dt) {
            const raw = (plane.L - plane.W) / st.m, acc = raw > 0 ? Math.max(raw, 0.35) : raw;
            if (st.h <= 0 && acc <= 0) { if (st.air && st.vh < -1) sound("thud"); st.h = 0; st.vh = 0; st.air = false; return; }
            st.vh = fx.clamp(st.vh + (acc * 1.4 - st.vh * 0.9) * dt, -4, 5); st.h = fx.clamp(st.h + st.vh * dt * 2, 0, 60);
            if (!st.air && st.h > 1.5) { st.air = true; sound("whoosh", {pitch: 1.3}); ctx.toast(`Qalxdı: v = ${kit.fmt(st.v, 0)} m/s, ən kiçik sürət ${kit.fmt(plane.vTake, 1)} m/s`, {kind: "ok"}); if (st.m >= 900 && st.v < 28) ctx.complete?.("takeoff"); }
        }

        stage.on("update", dt => {
            st.dt = dt;
            if (st.dirty && (stage.time - st.last > 0.03 || !dt || !scene.flow)) { st.last = stage.time; st.dirty = false; scene.compute(sec, st.a, k, st.c, st.show.map); if (!st.drag) plot(); st.replot = st.drag; }
            if (st.replot && !st.drag) { st.replot = false; plot(); }
            const jit = k.stalled && dt ? 1 + 0.05 * Math.sin(stage.time * 21) * Math.sin(stage.time * 8.3) : 1;
            for (const key of ["L", "D"]) st.shown[key] += (k[key] * jit - st.shown[key]) * (dt ? Math.min(1, dt * 9) : 1);
            if (st.fly && dt) flightStep(dt);
            wind ??= ctx.sound?.loop("wind", {volume: 0.1}) ?? null; buffet ??= ctx.sound?.loop("hum", {volume: 0, pitch: 0.5}) ?? null;
            if (Math.floor(stage.time * 10) !== st.hz) { st.hz = Math.floor(stage.time * 10); wind?.set({volume: 0.06 + st.v * 0.004, pitch: 0.7 + st.v * 0.012}); buffet?.set({volume: k.stalled ? 0.12 : 0}); }
            const show = st.fly ? plane : k; read.set("cl", st.fly ? plane.clw : k.cl); read.set("cd", show.cd); read.set("q", A.pressure(st.v)); read.set("re", `${kit.fmt(A.reynolds(st.v, st.fly ? 1.5 : st.c) / 1000, 0)} min`);
        });
        rows = (Array.isArray(saved.rows) ? saved.rows : []).filter(good).slice(-60); rows.forEach((r, i) => table.add(line(r, i)));
        refresh(true); st.shown = {L: k.L, D: k.D};
        ctx.hint(ctx.saved ? "" : "Qanadın sarı ucunu tutub çevirin: tüstü xətləri və tərəzi dərhal dəyişir.");
        return {
            save: () => ({t: st.t, f: st.f, v: st.v, c: st.c, a: st.a, m: st.m, map: st.show.map, arrows: st.show.arrows, rows: rows.map(r => ({...r, L: +r.L.toFixed(3), D: +r.D.toFixed(4)}))}),
            reset() {
                Object.assign(st, START, {touched: false, stalled: null, show: {map: false, arrows: false, smoke: true}}); rows = []; table.clear(); fly(false);
                aS.set(st.a); vS.set(st.v); tS.set(st.t); fS.set(st.f); cS.set(st.c); mS.set(st.m); prof.set(`${st.t},${st.f}`); for (const q of Object.keys(toggles)) toggles[q].set(st.show[q]);
                refresh(true); ctx.hint("Qanadın sarı ucunu tutub çevirin.");
            },
            destroy() { wind?.stop(); buffet?.stop(); },
        };
    },
};
