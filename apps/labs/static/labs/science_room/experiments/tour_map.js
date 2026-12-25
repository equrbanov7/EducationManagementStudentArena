// Turizm · Xəritə və relyef. Qum qutusunda relyefi əllə yoğururuq, horizontallar o anda dəyişir. A–B yolunun kəsiyi, mailliyi,
// xəritədəki və yerdəki uzunluğu, suyun axını və suayırıcı, qüllədən görünən sahə eyni relyefdən hesablanır.
import * as M from "./tour_map_model.js";
import {BLOCK, BOX, SEC, createDraw, ground, inBox, px} from "./tour_map_draw.js";

const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d), MAXV = 14;
const TOOLS = [["up", "Qaldır"], ["down", "Endir"], ["smooth", "Hamarla"], ["line", "Yol"], ["water", "Su"], ["tower", "Qüllə"]];
const HINT = {up: "Qumun üstündə basıb saxlayın: əlinizin altında təpə qalxır.", down: "Basıb saxlayın: çökək yaranır.", smooth: "Basıb saxlayın: kələ-kötür hamarlanır.", line: "Xətti ortasından çəkin: yeni dönüş yaranır. Dönüşə klikləyin: silinir.", water: "İstənilən yerə klikləyin: yağış damcısı oradan axacaq.", tower: "Klikləyin və ya qülləni çəkin: tünd yerlər oradan görünmür."};
const defaults = () => ({tool: "up", r: 450, step: 50, scale: 25000, eye: 10, a: [900, 2700], b: [3500, 2100], via: [], twr: [1200, 2300], drops: [], rows: [], cur: "p", p: [3400, 1000], yaw: 0.5});

export default {
    id: "tour_map",
    title: "Xəritə və relyef",
    goal: "Relyefi əllə yoğurun və xəritəsini oxuyun: horizontallar, kəsik, faiz və dərəcə ilə maillik, xəritədəki və yerdəki məsafə, suyun yolu, görünən sahə.",
    width: 1200, height: 720,
    tasks: [
        {id: "saddle", text: "Qumdan iki zirvəli dağ yoğurun: hər zirvə ən azı 900 m olsun və aralarındakı yəhərdən ən azı 250 m yüksəkdə dursun"},
        {id: "slope", text: "Ən azı 300 m uzunluqda elə A–B yolu tapın ki, orta mailliyi 100 % (±5) olsun, və jurnala yazın: bu neçə dərəcədir?"},
        {id: "stretch", text: "Yastı xəritənin təhrifi: xəritədə ən azı 8 sm uzunluqda elə yol çəkin ki, yerdəki uzunluğu xəritədən ölçüləndən ən azı 15 % çox olsun, jurnala yazın"},
        {id: "divide", text: "Suayırıcını tapın: ən çox 200 m aralı iki yerə damcı salın, suları isə xəritədən ən azı 1,5 km aralı yerlərdən çıxsın"},
        {id: "view", text: "Hündürlük fərqi ən azı 700 m olan relyefdə qülləni elə yerə qoyun ki, ərazinin ən azı 65 %-i görünsün, və jurnala yazın"},
        {id: "road", text: "Turist yolu: A ilə B arasında ən azı 400 m qalxma, hər 100 m-də maillik ən çox 18 %, yerdəki uzunluq ən çox 6,5 km — dönüşlərlə qurub jurnala yazın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, draw, fx} = kit, D = createDraw(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null, st = defaults();
        let z = M.grid(M.PRESETS.ridge.f), F, pr, V = null, B = null, list = [], undo = [], dirty = false, slow = 0, held = null, hover = null, hoverS = null, hot = -1, touched = false;
        if (saved) {
            z = M.unpack(saved.z) || z; if (TOOLS.some(t => t[0] === saved.tool)) st.tool = saved.tool; st.r = num(saved.r, 150, 900, 450); if ([20, 50, 100].includes(saved.step)) st.step = saved.step; if ([10000, 25000, 50000].includes(saved.scale)) st.scale = saved.scale; st.eye = Math.round(num(saved.eye, 2, 40, 10)); st.a = M.cleanPt(saved.a, st.a); st.b = M.cleanPt(saved.b, st.b); st.twr = M.cleanPt(saved.twr, st.twr); st.yaw = num(saved.yaw, -99, 99, 0.5); touched = saved.touched === true;
            st.via = (Array.isArray(saved.via) ? saved.via : []).map(p => M.cleanPt(p, null)).filter(Boolean).slice(0, MAXV);
            st.rows = (Array.isArray(saved.rows) ? saved.rows : []).filter(r => r && ["cm", "flat", "ground", "dh", "mean", "worst"].every(k => Number.isFinite(r[k]))).slice(-30).map(r => ({cm: r.cm, flat: r.flat, ground: r.ground, dh: r.dh, mean: r.mean, worst: r.worst, scale: num(r.scale, 1, 1e6, 25000), share: Number.isFinite(r.share) ? r.share : null}));
        }
        const pts = () => [st.a, ...st.via, st.b];

        // ── relyef dəyişəndə ──────────────────────────────────────
        function light() { D.relief(z, st.step); D.paintBlock(z, st.yaw); measure(); }
        function heavy() { F = M.flow(z); D.rivers(F); list = M.peaks(z); st.drops.forEach(d => { d.path = M.trickle(F, d.x, d.y); d.out = d.path[d.path.length - 1]; }); overlay(); chartH(); measure(); }
        function measure() { pr = M.profile(z, pts()); sync(); }
        function overlay() {
            V = B = null; if (st.tool === "tower") { V = M.viewshed(z, st.twr[0], st.twr[1], st.eye); D.paintMask(k => !V.seen[k], 18, 22, 44, 150); }
            else if (st.tool === "water" && st.drops.length) { const d = st.drops[st.drops.length - 1]; B = M.basin(F, d.out); D.paintMask(k => B.mark[k] === 1, 40, 120, 180, 95); } sync();
        }
        function keep() { undo.push(z.slice()); if (undo.length > 15) undo.shift(); }
        function back() { const o = undo.pop(); if (!o) { ctx.toast("Geri qaytarmağa addım yoxdur.", {}); return; } z = o; light(); heavy(); ctx.sound?.play("whoosh", {volume: 0.4}); ctx.changed(); }
        function preset(k) { keep(); z = M.grid(M.PRESETS[k].f); st.drops = []; touched = false; light(); heavy(); ctx.sound?.play("pour"); ctx.changed(); }
        function press(p, dt) { if (st.tool === "smooth") M.smooth(z, p[0], p[1], st.r, dt * 9); else M.sculpt(z, p[0], p[1], st.r, (st.tool === "up" ? 1 : -1) * 260 * dt); dirty = true; touched = true; }
        function shaped() { heavy(); if (touched && M.twinPeaks(list)) { ctx.complete?.("saddle"); ctx.sound?.play("ding"); } ctx.changed(); }
        function rain(x, y) {
            const path = M.trickle(F, x, y), d = {x, y, path, out: path[path.length - 1], k: 0, color: st.drops.length % 2 ? "#7b3f98" : "#1d6fa5"}; st.drops.push(d); if (st.drops.length > 6) st.drops.shift(); stage.tween(d, {k: 1}, Math.min(2.4, 0.4 + path.length * 0.03)).then(() => { if (st.drops.includes(d) && M.divide(st.drops)) { ctx.complete?.("divide"); ctx.sound?.play("ding"); } });
            ctx.sound?.play("drop"); ctx.hint(""); overlay(); ctx.changed();
        }
        function setTower(p) { st.twr = p; overlay(); }
        function use(p) { if (["up", "down", "smooth"].includes(st.tool)) { keep(); for (let i = 0; i < 8; i++) press(p, 0.05); light(); shaped(); ctx.sound?.play("pour", {volume: 0.5}); } else if (st.tool === "water") rain(...p); else if (st.tool === "tower") { setTower(p.slice()); ctx.changed(); } else addVia(nearest(p), p.slice()); }
        const nearest = p => { const P = pts(); let b = 0, bd = Infinity; for (let i = 1; i < P.length; i++) { const d = segDist(p, P[i - 1], P[i]); if (d < bd) { bd = d; b = i - 1; } } return b; };
        function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], t = fx.clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); }
        function addVia(i, p) { if (st.via.length >= MAXV) { ctx.toast(`Ən çox ${MAXV} dönüş qoymaq olar.`, {kind: "warn"}); return false; } st.via.splice(i, 0, p); ctx.sound?.play("pop", {volume: 0.5}); measure(); ctx.changed(); return true; }
        function record() {
            const share = V ? V.share : null; st.rows.push({cm: M.onMap(pr.flat, st.scale), flat: pr.flat, ground: pr.ground, dh: pr.dh, mean: pr.mean, worst: pr.worst, scale: st.scale, share}); if (st.rows.length > 30) st.rows.shift(); showRows(); ctx.sound?.play("click"); let ok = false; const done = id => { ctx.complete?.(id); ok = true; };
            if (M.steepLine(pr)) done("slope"); if (M.stretched(pr, st.scale)) done("stretch"); if (M.roadOk(pr)) done("road"); if (V && M.wideView(V.share, z)) done("view"); if (ok) ctx.sound?.play("ding"); ctx.announce(`Maillik ${fmt(100 * pr.mean, 1)} faiz, ${fmt(M.degrees(pr.mean), 1)} dərəcə`); ctx.changed();
        }

        // ── səhnə ─────────────────────────────────────────────────
        let puff = 0; const parts = fx.createParticles({z: 30}); stage.add(parts);
        stage.on("update", dt => {
            const p = stage.pointer; hover = p.inside && inBox(p) ? ground(p) : null; hoverS = p.inside && p.x > SEC.x + 52 && p.x < SEC.x + SEC.w - 20 && p.y > SEC.y && p.y < SEC.y + SEC.h ? ((p.x - SEC.x - 52) / (SEC.w - 72)) * pr.flat : null; hot = p.inside && inBox(p) ? vertexAt(p) : -1;
            if (held && dt) { press(held, dt); if ((puff += dt) > 0.3) { puff = 0; ctx.sound?.play("pour", {volume: 0.35, pitch: st.tool === "down" ? 0.7 : 1.1}); const [x, y] = px(...held); parts.emit({x, y, count: 7, kind: "dot", color: "rgba(236,210,150,.8)", size: 2, speed: 60, spread: 6.28, life: 0.5, gravity: 80, jitter: st.r * 0.08}); } }
            if (dirty) { dirty = false; light(); slow += dt; if (slow > 0.16) { slow = 0; F = M.flow(z); D.rivers(F); if (st.tool === "tower") overlay(); } }
        });
        stage.on("background", g => {
            g.drawImage(D.room, 0, 0, 1200, 720); D.sand(g, {t: stage.time, water: st.tool === "water", masked: !!(V || B)}); g.save(); g.beginPath(); g.rect(BOX.x - 8, BOX.y - 14, BOX.w + 16, BOX.h + 28); g.clip();
            if (st.tool === "water") st.drops.forEach(d => D.dropRun(g, d, stage.time)); D.route(g, pts(), hot); if (st.tool === "tower") D.tower(g, st.twr, st.eye);
            if (!["water", "tower"].includes(st.tool)) for (const q of list.filter(q => q.prom >= 100).slice(0, 6)) { const [x, y] = px(...M.cellXY(q.k)); g.fillStyle = "#3b1c08"; g.beginPath(); g.moveTo(x - 6, y + 5); g.lineTo(x, y - 6); g.lineTo(x + 6, y + 5); g.fill(); draw.tag(g, `${Math.round(q.h)} m`, fx.clamp(x, BOX.x + 34, BOX.x + BOX.w - 34), y > BOX.y + 40 ? y - 19 : y + 20, {size: 13, bg: "rgba(255,248,226,.9)"}); }
            const at = held || hover; if (at && ["up", "down", "smooth"].includes(st.tool) && hot < 0) { const [x, y] = px(...at), r = st.r * BOX.w / M.W; g.strokeStyle = "rgba(255,252,238,.95)"; g.lineWidth = 2.4; g.setLineDash([7, 6]); g.lineDashOffset = -stage.time * 14; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.stroke(); g.setLineDash([]); arrow(g, x, y); }
            if (!ctx.saved && !touched && !hover && st.tool === "up") { const [x, y] = px(3450, 1150), k = (stage.time % 2.4) / 2.4; g.strokeStyle = `rgba(255,252,238,${1 - k})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 16 + 46 * k, 0, 6.283); g.stroke(); arrow(g, x, y - 6 * Math.sin(k * 3.14)); }
            g.restore(); if (hover && !held) { const s = M.gradient(z, hover[0], hover[1]).tan, [x, y] = px(...hover), h = M.sample(z, hover[0], hover[1]); draw.tag(g, `${Math.round(h)} m, maillik ${fmt(100 * s, 0)} % = ${fmt(M.degrees(s), 0)}°`, fx.clamp(x, BOX.x + 112, BOX.x + BOX.w - 112), y > BOX.y + 400 ? y - 44 : y + 44, {size: 14, bg: "rgba(40,24,10,.9)", color: "#fff3d6"}); }
            D.drawBlock(g, z, pr); D.section(g, pr, hoverS); D.card(g, {pr, scale: st.scale, step: st.step, line: V ? `görünən sahə: ${fmt(100 * V.share, 0)} %` : B ? `hövzə: ${fmt(B.area / 1e6, 2)} km²` : `qalxma: ${fmt(pr.up, 0)} m, enmə: ${fmt(pr.down, 0)} m`});
        });
        function arrow(g, x, y) { const s = st.tool === "down" ? 1 : -1; if (st.tool === "smooth") return; g.strokeStyle = "rgba(255,252,238,.95)"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y - 9 * s); g.lineTo(x, y + 9 * s); g.moveTo(x - 6, y + 3 * s); g.lineTo(x, y + 9 * s); g.lineTo(x + 6, y + 3 * s); g.stroke(); }
        const clampPt = p => [fx.clamp(p[0], 0, M.W), fx.clamp(p[1], 0, M.H)];
        function vertexAt(p) { const P = pts(); let b = -1, bd = 21; P.forEach((q, i) => { const [x, y] = px(...q), d = Math.hypot(x - p.x, y - p.y) + (i && i < P.length - 1 ? 3 : 0); if (d < bd) { bd = d; b = i; } }); return b; }
        const move = (i, q) => { const n = st.via.length; if (!i) st.a = q; else if (i === n + 1) st.b = q; else st.via[i - 1] = q; measure(); };
        stage.add({z: 8, cursor: "grab", hit: p => inBox(p) && vertexAt(p) >= 0, onPointerDown(p) { const i = vertexAt(p); let moved = false; return {move(q) { if (!moved && Math.hypot(q.x - p.x, q.y - p.y) < 4) return; moved = true; move(i, clampPt(ground(q))); }, up() { if (!moved && st.tool === "line" && i > 0 && i <= st.via.length) { st.via.splice(i - 1, 1); ctx.sound?.play("whoosh", {volume: 0.4}); measure(); } ctx.changed(); }}; }});
        stage.add({z: 7, cursor: "grab", hit: p => st.tool === "line" && inBox(p) && lineAt(p) >= 0, onPointerDown(p) { const i = lineAt(p); if (!addVia(i, clampPt(ground(p)))) return null; ctx.hint(""); return {move(q) { move(i + 1, clampPt(ground(q))); }, up() { ctx.changed(); }}; }});
        function lineAt(p) { const q = ground(p), i = nearest(q), P = pts(); return segDist(q, P[i], P[i + 1]) < 110 ? i : -1; }
        stage.add({z: 5, cursor: "crosshair", hit: p => inBox(p) && st.tool !== "line", onPointerDown(p) {
            const q = ground(p); ctx.hint(""); if (st.tool === "water") { rain(...q); return {up() {}}; } if (st.tool === "tower") { setTower(q); return {move(e) { setTower(clampPt(ground(e))); }, up() { ctx.sound?.play("tick"); ctx.changed(); }}; }
            keep(); held = q; return {move(e) { held = clampPt(ground(e)); }, up() { held = null; light(); shaped(); }};
        }});
        stage.add({z: 5, cursor: "ew-resize", hit: p => p.x > BLOCK.x && p.x < BLOCK.x + BLOCK.w && p.y > BLOCK.y && p.y < BLOCK.y + BLOCK.h, onPointerDown(p) { const y0 = st.yaw; return {move(q) { st.yaw = y0 - (q.x - p.x) * 0.008; D.paintBlock(z, st.yaw); }, up() { yawS.set(deg(st.yaw)); ctx.changed(); }}; }});

        // ── panel ─────────────────────────────────────────────────
        const deg = a => ((Math.round((a * 180) / Math.PI) % 360) + 360) % 360;
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "cm", label: "Xəritədə", unit: "sm", digits: 1, color: "#b57a1e"}, {id: "flat", label: "Üfüqi məsafə", unit: "km", digits: 2, color: "#b57a1e"}, {id: "gr", label: "Yerdəki uzunluq", unit: "km", digits: 2, color: "#b9382a"}, {id: "ex", label: "Yerdə artıq", unit: "%", digits: 1, color: "#b9382a"},
            {id: "dh", label: "B ilə A-nın fərqi", unit: "m", color: "#1f6a5e"}, {id: "mean", label: "Orta maillik", color: "#1f6a5e"}, {id: "worst", label: "Ən dik 100 m", unit: "%", digits: 1, color: "#b9382a"}, {id: "extra", label: "Görünən / hövzə", color: "#256f9c"},
        ]);
        const tools = ctx.side.section("Alət");
        const toolC = tools.chips({label: "Nə edirik", value: st.tool, options: TOOLS.map(([value, label]) => ({value, label})), onChange: v => { st.tool = v; ctx.hint(HINT[v]); overlay(); ctx.changed(); }});
        tools.button({label: "Jurnala yaz", kind: "primary", onClick: record});
        const rS = tools.slider({label: "Əlin radiusu", min: 150, max: 900, step: 50, value: st.r, unit: "m", digits: 0, onInput: v => { st.r = v; }, onChange: () => ctx.changed()});
        const eyeS = tools.slider({label: "Qüllənin hündürlüyü", min: 2, max: 40, step: 1, value: st.eye, unit: "m", digits: 0, onInput: v => { st.eye = v; overlay(); }, onChange: () => ctx.changed()});
        const tr = tools.row(); tr.button({label: "Geri qaytar", onClick: back}); tr.button({label: "Yolu düzləndir", onClick: () => { st.via = []; measure(); ctx.changed(); }});
        const sheet = ctx.side.section("Xəritə vərəqi");
        const scaleC = sheet.chips({label: "Miqyas", value: st.scale, options: [10000, 25000, 50000].map(v => ({value: v, label: `1 : ${v / 1000} 000`})), onChange: v => { st.scale = v; sync(); ctx.changed(); }});
        const stepC = sheet.chips({label: "Horizontalların addımı", value: st.step, options: [20, 50, 100].map(v => ({value: v, label: `${v} m`})), onChange: v => { st.step = v; light(); ctx.changed(); }});
        const yawS = sheet.slider({label: "Blokun dönməsi", min: 0, max: 359, step: 1, value: deg(st.yaw), unit: "°", digits: 0, onInput: v => { st.yaw = (v * Math.PI) / 180; D.paintBlock(z, st.yaw); }, onChange: () => ctx.changed()});
        sheet.note("Hazır relyef:"); const pre = sheet.row(); for (const k of Object.keys(M.PRESETS)) pre.button({label: M.PRESETS[k].name, onClick: () => preset(k)});
        const key = ctx.side.section("Koordinatla işləmək"), get = () => (st.cur === "p" ? st.p : st.cur === "t" ? st.twr : st[st.cur]);
        const curC = key.chips({label: "Nöqtə", value: st.cur, options: [{value: "p", label: "İş nöqtəsi"}, {value: "a", label: "A"}, {value: "b", label: "B"}, {value: "t", label: "Qüllə"}], onChange: v => { st.cur = v; sync(); }});
        const put = (x, y) => { const q = clampPt([x, y]); if (st.cur === "p") st.p = q; else if (st.cur === "t") setTower(q); else { st[st.cur] = q; measure(); } };
        const eS = key.slider({label: "Şərqə", min: 0, max: 4800, step: 10, value: 0, unit: "m", digits: 0, onInput: v => put(v, get()[1]), onChange: () => ctx.changed()}), nS = key.slider({label: "Şimala", min: 0, max: 3200, step: 10, value: 0, unit: "m", digits: 0, onInput: v => put(get()[0], M.H - v), onChange: () => ctx.changed()});
        key.button({label: "Aləti iş nöqtəsində işlət", onClick: () => use(st.p)});
        ctx.side.section("Necə işləyir").note("Ərazi 4,8 × 3,2 km-dir, hündürlük hər 50 m-də bir ədədlə saxlanır. Horizontal eyni hündürlükdəki nöqtələri birləşdirir: sıx xətlər dik yamac deməkdir. Maillik, % = 100 · tan α, ona görə 100 % 90° yox, 45°-dir. Xəritə yalnız üfüqi məsafəni göstərir, yerdəki yol isə √(üfüqi² + qalxma²) hissələrinin cəmidir. Su hər xanadan ən dik qonşuya axır, çuxurlar dolandan sonra daşır (sızma nəzərə alınmır). Görünmədə Yerin əyriliyi və şüanın sınması var: d²·0,87 / 2R. Bitki və binalar yoxdur, relyef uydurmadır.");
        const cs = ctx.bottom.chart({title: "Faiz və dərəcə: jurnaldakı mailliklər", x: {label: "maillik, %", min: 0, max: 200}, y: {label: "bucaq, °", min: 0, max: 90}, series: [{id: "c", color: "#c9a26a"}, {id: "d", color: "#b9382a", type: "dots"}]}); cs.set("c", Array.from({length: 41}, (_, i) => [i * 5, M.degrees(i / 20)]));
        const ch = ctx.bottom.chart({title: "Hipsometrik əyri: verilən hündürlükdən yuxarı sahə", x: {label: "sahə, %", min: 0, max: 100}, y: {label: "m", min: 0, max: 1500}, series: [{id: "h", color: "#1f6a5e"}]});
        function chartH() { const a = Array.from(z).sort((p, q) => q - p); ch.set("h", Array.from({length: 51}, (_, i) => [i * 2, a[Math.min(a.length - 1, Math.floor((i / 50) * a.length))]])); }
        const table = ctx.bottom.table({columns: ["Miqyas", "Xəritədə, sm", "Üfüqi, km", "Yerdə, km", "Fərq, m", "Maillik, %", "Bucaq, °", "Ən dik 100 m, %", "Görünən, %"], empty: "Jurnal boşdur: A və B-ni yerinə qoyub «Jurnala yaz» basın."});
        function showRows() { table.clear(); for (const r of st.rows) table.add([`1 : ${r.scale / 1000} 000`, fmt(r.cm, 1), fmt(r.flat / 1000, 2), fmt(r.ground / 1000, 2), fmt(r.dh, 0).replace("-", "−"), fmt(100 * r.mean, 1), fmt(M.degrees(r.mean), 1), fmt(100 * r.worst, 1), r.share == null ? "—" : fmt(100 * r.share, 0)]); cs.set("d", st.rows.map(r => [100 * r.mean, M.degrees(r.mean)])); }
        function sync() {
            if (!pr) return; read.set("cm", M.onMap(pr.flat, st.scale)); read.set("flat", pr.flat / 1000); read.set("gr", pr.ground / 1000); read.set("ex", 100 * pr.stretch); read.set("dh", `${fmt(pr.dh, 0).replace("-", "−")} m`); read.set("mean", `${fmt(100 * pr.mean, 1)} % = ${fmt(M.degrees(pr.mean), 1)}°`); read.set("worst", 100 * pr.worst); read.set("extra", V ? `${fmt(100 * V.share, 0)} % görünür` : B ? `${fmt(B.area / 1e6, 2)} km²` : "—");
            toolC.set(st.tool); rS.set(st.r); eyeS.set(st.eye); eyeS.disable(st.tool !== "tower"); scaleC.set(st.scale); stepC.set(st.step); curC.set(st.cur); eS.set(get()[0]); nS.set(M.H - get()[1]);
        }
        light(); heavy(); showRows(); if (!ctx.saved) ctx.hint(HINT.up);
        return {
            save: () => ({z: M.pack(z), tool: st.tool, r: st.r, step: st.step, scale: st.scale, eye: st.eye, a: st.a, b: st.b, via: st.via, twr: st.twr, yaw: st.yaw, touched, rows: st.rows}),
            reset() { Object.assign(st, defaults()); z = M.grid(M.PRESETS.ridge.f); undo = []; held = null; touched = false; V = B = null; parts.clear(); light(); heavy(); showRows(); yawS.set(deg(st.yaw)); },
            destroy() { held = null; parts.clear(); undo = []; },
        };
    },
};
