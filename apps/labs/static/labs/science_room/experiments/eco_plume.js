// Ekologiya · Bacadan çıxan tüstü: bacanın başını, ölçü maşınını və inversiya qatını çəkin; hava şəraitindən
// Pasquill sinfi çıxır, SO₂ qatılığı Qauss şleyfi ilə hesablanır. Model: eco_plume_model.js.
import * as M from "./eco_plume_model.js";
import {GY, X, X0, Z, createScene, toM, toZ} from "./eco_plume_scene.js";

const START = {h: 60, sky: "slight", u: 4, lid: 0, filter: 0, x: 2400}, BUDGET = 10.5, BINS = 270;

export default {
    id: "eco_plume",
    title: "Bacadan çıxan tüstü",
    goal: "Küləyin, havanın dayanıqlığının və bacanın yerdəki SO₂ qatılığına təsirini ölçün, şəhəri 500 µq/m³ həddindən aşağı salın.",
    width: 1200, height: 720,
    tasks: [
        {id: "peak", text: "Ölçü maşınını sürün, yerdə SO₂-nin ən çox olduğu yeri tapıb jurnala yazın"},
        {id: "classes", text: "Eyni baca ilə üç fərqli dayanıqlıq sinfində ən yüksək qatılığı ölçüb jurnala yazın"},
        {id: "wind", text: "Buludlu havada ən pis küləyi tapın: ondan zəif və güclü küləkdə qatılıq az olsun (3 ölçmə)"},
        {id: "stack", text: "Buludlu hava, külək 5 m/s, filtr 0: şəhəri normaya salan ən alçaq bacanı tapıb yazın (dəqiqlik 4 m)"},
        {id: "inversion", text: "İnversiya qatını endirin: eyni havada ən yüksək qatılıq azı 1,5 dəfə artsın, hər iki halı yazın"},
        {id: "allweather", text: "Büdcə 10,5 mln manat: elə baca və filtr seçin ki, 14 hava şəraitinin hamısında şəhər normada qalsın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d), sound = (n, o) => ctx.sound?.play(n, o);
        const st = {h: num(sv.h, 30, 200, START.h), sky: M.SKIES.some(s => s.id === sv.sky) ? sv.sky : START.sky, u: num(sv.u, 1, 12, START.u), lid: num(sv.lid, 0, 550, 0), filter: num(sv.filter, 0, 95, 0), x: num(sv.x, 100, M.XMAX, START.x)};
        if (st.lid && st.lid < 100) st.lid = 100;
        let log = (Array.isArray(sv.log) ? sv.log : []).filter(r => r && ["h", "u", "x", "C", "lid", "filter"].every(k => Number.isFinite(r[k])) && M.CLASSES.includes(r.cls) && M.SKIES.some(s => s.id === r.sky)).slice(-40);
        const scene = createScene(kit, stage.W, stage.H), trail = new Map();
        let c = M.setup(st), top = M.peak(c), city = M.cityPeak(c), dirty = true, computed = 0, audit = null, wind = null, touched = !!ctx.saved, hot = "";
        const K = () => (stage.canvas.clientWidth < 620 ? 1.75 : 1);

        function refresh() { c = M.setup(st); top = M.peak(c); city = M.cityPeak(c); trail.clear(); probe(st.x, st.x); dirty = true; audit = null; show(); }
        function probe(a, b) { const i = v => fx.clamp(Math.floor(v / M.XMAX * BINS), 0, BINS - 1); for (let q = Math.min(i(a), i(b)); q <= Math.max(i(a), i(b)); q++) trail.set(q, M.ground(c, (q + 0.5) / BINS * M.XMAX)); }
        const setters = {
            h(v) { st.h = Math.round(fx.clamp(v, 30, 200)); ui.h.set(st.h); refresh(); },
            x(v) { const old = st.x; st.x = fx.clamp(v, 100, M.XMAX); probe(old, st.x); ui.x.set(st.x / 1000); show(); },
            u(v) { st.u = Math.round(fx.clamp(v, 1, 12) * 2) / 2; ui.u.set(st.u); refresh(); },
            lid(v) { st.lid = v ? Math.round(fx.clamp(v, 100, 550) / 5) * 5 : 0; ui.lidOn.set(!!st.lid); if (st.lid) ui.lid.set(st.lid); refresh(); },
        };
        const touch = () => { if (!touched) { touched = true; ctx.hint(""); } };

        // ── jurnal və tapşırıqlar ─────────────────────────────────────────
        const near = (r, t) => r.C >= 0.97 * t;
        function write() {
            const C = M.ground(c, st.x), peakHere = near({C}, top.C) && C > 1;
            const r = {sky: st.sky, u: st.u, cls: c.cls, h: st.h, filter: st.filter, lid: st.lid, x: Math.round(st.x), C: Math.round(C), top: peakHere};
            log.push(r); if (log.length > 40) log.shift(); rows(); sound(peakHere ? "ding" : "tick", {volume: 0.5});
            if (peakHere) ctx.toast(`Ən yüksək nöqtə: ${kit.fmt(C, 0)} µq/m³, bacadan ${kit.fmt(st.x / 1000, 2)} km`, {kind: "ok"}); else ctx.toast("Yazıldı. Bu, hələ ən yüksək nöqtə deyil.", {kind: "warn"});
            check(r); ctx.changed();
        }
        function check(r) {
            const same = (a, b, keys) => keys.every(k => a[k] === b[k]), tops = log.filter(q => q.top);
            if (r.top) ctx.complete?.("peak");
            if (r.top && new Set(tops.filter(q => same(q, r, ["h", "filter", "lid"])).map(q => q.cls)).size >= 3) ctx.complete?.("classes");
            if (r.top && r.sky === "overcast") {
                const set = tops.filter(q => same(q, r, ["h", "filter", "lid", "sky"])), worst = M.worstWind({...r, lid: r.lid, filter: r.filter});
                const mid = set.find(q => q.C >= 0.99 * worst.C); if (mid && set.some(q => q.u < mid.u && q.C < mid.C) && set.some(q => q.u > mid.u && q.C < mid.C)) ctx.complete?.("wind");
            }
            if (r.sky === "overcast" && r.u === 5 && !r.filter && !r.lid) {
                const need = M.minStack({sky: "overcast", u: 5});
                if (r.h >= need && r.h <= need + 4) ctx.complete?.("stack"); else ctx.hint(r.h < need ? "Şəhər hələ normadan yuxarıdadır: bacanı ucaldın." : "Şəhər normadadır, amma daha alçaq baca da kifayət edər.");
            }
            for (const a of tops) for (const b of tops) if (a.lid && !b.lid && same(a, b, ["h", "u", "sky", "filter"]) && a.C >= 1.5 * b.C) ctx.complete?.("inversion");
        }
        function runAudit() {
            audit = M.audit(st); const bad = audit.filter(a => a.C > M.LIMIT).length, price = M.cost(st.h, st.filter);
            chart.set("ok", audit.map((a, i) => [i + 1, a.C <= M.LIMIT ? a.C : 0])); chart.set("bad", audit.map((a, i) => [i + 1, a.C > M.LIMIT ? a.C : 0]));
            sound(bad ? "error" : "ding", {volume: 0.5});
            if (bad) ctx.toast(`${bad} hava şəraitində şəhər normadan yuxarıdır (qrafikdə qırmızı).`, {kind: "warn"});
            else if (price > BUDGET) ctx.toast(`Hava təmizdir, amma layihə ${kit.fmt(price, 1)} mln manatdır: büdcə ${kit.fmt(BUDGET, 1)} mln.`, {kind: "warn"});
            else { ctx.complete?.("allweather"); ctx.toast(`Layihə qəbul olundu: baca ${st.h} m, filtr ${st.filter} %, ${kit.fmt(price, 1)} mln manat`, {kind: "ok"}); }
        }

        // ── səhnə obyektləri ──────────────────────────────────────────────
        stage.on("background", g => scene.background(g, st.sky));
        stage.add({z: 1, draw(g) {
            if (dirty && stage.time - computed > 0.04 || !computed) { scene.compute(c, st.sky === "night"); computed = stage.time || 0.001; dirty = false; }
            const k = K(), night = st.sky === "night";
            if (st.lid) { const y = Z(st.lid), q = g.createLinearGradient(0, y - 46, 0, y + 4); q.addColorStop(0, "rgba(255,190,120,0)"); q.addColorStop(1, "rgba(255,190,120,.42)"); g.fillStyle = q; g.fillRect(0, y - 46, stage.W, 50); g.strokeStyle = "rgba(255,226,180,.95)"; g.lineWidth = 2.5; g.setLineDash([14, 8]); g.beginPath(); g.moveTo(0, y); g.lineTo(stage.W, y); g.stroke(); g.setLineDash([]); }
            scene.plume(g); scene.smoke(g, stage.paused ? 0 : 1 / 60, c, night); scene.stack(g, st.h, night, stage.time);
            if (!M.pierces(c)) { g.strokeStyle = night ? "rgba(255,255,255,.55)" : "rgba(20,30,40,.55)"; g.lineWidth = 1.8; g.setLineDash([4, 7]); g.beginPath(); for (let m = 0; m <= M.XMAX; m += 160) { const y = Z(Math.min(M.axisAt(c, m), c.lid || 1e9)); m ? g.lineTo(X(m), y) : g.moveTo(X(m), y); } g.stroke(); g.setLineDash([]); }
            scene.topMap(g, st.x, k); scene.strip(g, trail, st.x, Math.max(1000, Math.ceil(top.C / 500) * 500), k);
            const over = city.C > M.LIMIT; draw.tag(g, `Şəhər: ${kit.fmt(city.C, 0)} µq/m³ · ${over ? "normadan yuxarı" : "norma"}`, X(3500), GY + 40, {size: 16 * (k > 1 ? 1.6 : 1), bg: over ? "#8f2c1c" : "#1c6b48", color: "#fff", border: "rgba(255,255,255,.4)"});
        }});
        const halo = (g, x, y, r) => { if (touched) return; const q = (stage.time * 0.8) % 1; g.strokeStyle = `rgba(255,220,90,${1 - q})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r + 20 * q, 0, 6.283); g.stroke(); };
        const knob = (g, x, y, hov, side) => { g.fillStyle = hov ? "#ffe89a" : "#ffd34d"; g.strokeStyle = "#5b4300"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 15, 0, 6.283); g.fill(); g.stroke(); g.fillStyle = "#4d3900"; g.beginPath(); for (const d of [-1, 1]) { if (side) { g.moveTo(x + d * 10, y); g.lineTo(x + d * 3, y - 6); g.lineTo(x + d * 3, y + 6); } else { g.moveTo(x, y + d * 10); g.lineTo(x - 6, y + d * 3); g.lineTo(x + 6, y + d * 3); } } g.fill(); };
        const handle = (name, z, hit, apply, paint) => stage.add({z, cursor: "grab", hit, onPointerDown(p) { touch(); hot = name; sound("tick"); const go = apply(p); return {move: go, up() { hot = ""; ctx.changed(); }}; }, draw: paint});
        const R = () => (K() > 1 ? 62 : 28);
        handle("h", 22, p => Math.hypot(p.x - X0 - 34, p.y - Z(st.h) + 4) < R(), p => { const d = p.y - Z(st.h); return q => setters.h(toZ(q.y - d)); }, (g, s, {hovered}) => {
            const y = Z(st.h) - 4, k = K(); halo(g, X0 + 34, y, 16); knob(g, X0 + 34, y, hovered || hot === "h"); draw.tag(g, `Baca ${st.h} m`, 6, y - 36 - 12 * (k - 1), {size: 15 * k, align: "left", bg: "rgba(14,22,30,.86)", color: "#ffd34d"});
        });
        handle("x", 24, p => Math.abs(p.x - X(st.x)) < R() + 12 && Math.abs(p.y - GY) < (K() > 1 ? 66 : 42), p => { const d = p.x - X(st.x); return q => setters.x(toM(q.x - d)); }, (g, s, {hovered}) => {
            const C = M.ground(c, st.x), x = X(st.x), k = K(); scene.van(g, x, hovered || hot === "x", C > M.LIMIT);
            draw.tag(g, `${kit.fmt(C, 0)} µq/m³`, fx.clamp(x, 60 * k, stage.W - 64 * k), GY - 48 - 10 * k, {size: 17 * k, bg: C > M.LIMIT ? "#fff0ec" : "#f2fbf6", color: C > M.LIMIT ? "#a32914" : "#125c3b"});
        });
        handle("lid", 23, p => st.lid && Math.abs(p.y - Z(st.lid)) < R() && p.x > 600 && p.x < 800, p => { const d = p.y - Z(st.lid); ctx.hint(""); return q => setters.lid(Math.max(100, toZ(q.y - d))); }, (g, s, {hovered}) => {
            if (!st.lid) return; const y = Z(st.lid); knob(g, 760, y, hovered || hot === "lid"); draw.tag(g, `İnversiya ${st.lid} m`, 738, y, {size: 15 * K(), align: "right", bg: "rgba(90,48,14,.9)", color: "#ffe2bd"});
        });
        const WX = 232, WY = 128, wx = () => WX + 30 + st.u * 15;
        handle("u", 25, p => Math.hypot(p.x - wx(), p.y - WY) < R() && p.y < 210, p => { const d = p.x - wx(); return q => setters.u((q.x - d - WX - 30) / 15); }, (g, s, {hovered}) => {
            const k = K(); g.strokeStyle = "#fff"; g.lineCap = "round"; g.lineWidth = 5; g.beginPath(); g.moveTo(WX, WY); g.lineTo(wx() - 16, WY); g.stroke(); knob(g, wx(), WY, hovered || hot === "u", true);
            draw.tag(g, `Külək ${kit.fmt(st.u, 1)} m/s`, WX - 12, WY - 30 * (k > 1 ? 1.3 : 1), {size: 15 * k, align: "left", bg: "rgba(14,22,30,.82)", color: "#fff"});
            draw.tag(g, `Sinif ${c.cls}: ${M.CLASS_INFO[c.cls]}`, WX - 12, WY + 32 * (k > 1 ? 1.4 : 1), {size: 15 * k, align: "left", bg: "rgba(14,22,30,.82)", color: "#a9dcff"});
        });

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "C", label: "Maşının yerində SO₂", unit: "µq/m³", digits: 0, color: "#c8452f"}, {id: "city", label: "Şəhərdə ən çox", unit: "µq/m³", digits: 0, color: "#a77400"},
            {id: "H", label: "Tüstünün hündürlüyü", unit: "m", digits: 0, color: "#4b7a93"}, {id: "cost", label: "Layihənin xərci", unit: "mln ₼", digits: 1, color: "#3f9a6b"},
        ]);
        const ui = {}, sec = ctx.side.section("Ölçü maşını");
        ui.x = sec.slider({label: "Bacadan məsafə", min: 0.1, max: 8, step: 0.025, value: st.x / 1000, unit: "km", digits: 2, onInput: v => { touch(); setters.x(v * 1000); }, onChange: () => ctx.changed()});
        sec.button({label: "Jurnala yaz", kind: "primary", onClick: write});
        const plant = ctx.side.section("Zavod");
        ui.h = plant.slider({label: "Bacanın hündürlüyü", min: 30, max: 200, step: 1, value: st.h, unit: "m", digits: 0, onInput: v => { touch(); st.h = v; refresh(); }, onChange: () => ctx.changed()});
        ui.filter = plant.slider({label: "Kükürd filtri", min: 0, max: 95, step: 1, value: st.filter, unit: "%", digits: 0, onInput: v => { st.filter = v; refresh(); }, onChange: () => ctx.changed()});
        plant.button({label: "14 hava şəraitində yoxla", onClick: runAudit});
        const air = ctx.side.section("Hava");
        ui.sky = air.chips({label: "Səma", value: st.sky, options: M.SKIES.map(s => ({value: s.id, label: s.label})), onChange(v) { st.sky = v; refresh(); ctx.changed(); }});
        ui.u = air.slider({label: "Külək (10 m-də)", min: 1, max: 12, step: 0.5, value: st.u, unit: "m/s", digits: 1, onInput: v => { st.u = v; refresh(); }, onChange: () => ctx.changed()});
        ui.lidOn = air.toggle({label: "İnversiya qatı", value: !!st.lid, onChange(v) { setters.lid(v ? 300 : 0); if (v) ctx.hint("Yuxarıdakı isti hava qapaq kimidir. Xəttin düyməsini aşağı çəkin."); ctx.changed(); }});
        ui.lid = air.slider({label: "Qatın hündürlüyü", min: 100, max: 550, step: 5, value: st.lid || 300, unit: "m", digits: 0, onInput: v => { if (st.lid) { st.lid = v; refresh(); } else ctx.hint("Əvvəl inversiya qatını qoşun."); }, onChange: () => ctx.changed()});
        ctx.side.section("Necə işləyir").note("Qatılıq C = Q/(2π·u·σy·σz)·exp(−H²/2σz²)·2. σy və σz havanın dayanıqlığından asılıdır: Pasquill cədvəli onu külək və günəşlə təyin edir. H bacanın hündürlüyü ilə isti qazın qalxmasının cəmidir. Güclü külək tüstünü durulaşdırır, amma onu aşağı da əyir. İnversiya tüstünü əks etdirir. Zavod saniyədə 600 q SO₂ buraxır, ərazi düzdür. Şəkildə hündürlük üfüqi miqyasdan təxminən 5 dəfə böyük çəkilib.");
        const chart = ctx.bottom.chart({title: "Şəhərdə ən çox SO₂: 14 hava şəraiti (yaşıl: norma)", x: {label: "hava şəraiti, №", min: 0, max: 15}, y: {label: "µq/m³", min: 0, max: 2500}, series: [{id: "ok", color: "#3f9a6b", type: "bar"}, {id: "bad", color: "#d4573e", type: "bar"}]});
        chart.guides([{y: M.LIMIT, color: "#b3261e"}]);
        const windChart = ctx.bottom.chart({title: "Ən yüksək qatılıq küləkdən asılı (jurnal, buludlu hava)", x: {label: "külək, m/s", min: 0, max: 12}, y: {label: "µq/m³", min: 0, max: 1500}, series: [{id: "p", color: "#2f78b7", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Səma", "Külək, m/s", "Sinif", "Baca, m", "Filtr, %", "İnversiya, m", "Məsafə, km", "SO₂, µq/m³", "Ən yüksək nöqtə"], max: 40});
        function rows() {
            table.load(log.map((r, i) => [i + 1, M.SKIES.find(s => s.id === r.sky).label, kit.fmt(r.u, 1), r.cls, r.h, r.filter, r.lid || "yox", kit.fmt(r.x / 1000, 2), r.C, r.top ? "bəli" : "xeyr"]));
            windChart.set("p", log.filter(r => r.top && r.sky === "overcast").map(r => [r.u, r.C]));
        }
        function show() { read.set("C", M.ground(c, st.x)); read.set("city", city.C); read.set("H", c.H); read.set("cost", M.cost(st.h, st.filter)); }
        rows(); refresh();
        stage.on("update", () => { wind ??= ctx.sound?.loop("wind", {volume: 0.04}) ?? null; if (Math.floor(stage.time * 4) !== st.w) { st.w = Math.floor(stage.time * 4); wind?.set({volume: 0.02 + st.u * 0.015, pitch: 0.7 + st.u * 0.05}); } });
        ctx.hint(ctx.saved ? "" : "Ölçü maşınını yol boyu sürün və SO₂-nin ən çox olduğu yeri tapın.");
        return {
            save: () => ({h: st.h, sky: st.sky, u: st.u, lid: st.lid, filter: st.filter, x: st.x, log}),
            reset() { Object.assign(st, START); log = []; touched = false; ui.h.set(st.h); ui.filter.set(0); ui.sky.set(st.sky); ui.u.set(st.u); ui.lidOn.set(false); ui.lid.set(300); ui.x.set(st.x / 1000); chart.clear(); rows(); refresh(); ctx.hint("Ölçü maşınını yol boyu sürün."); },
            destroy() { wind?.stop(); },
        };
    },
};
