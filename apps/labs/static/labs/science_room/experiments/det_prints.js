// Detektiv · Barmaq izi. 1) lak səthdə gizli izi tozla üzə çıxarmaq; 2) naxış, nüvə, delta, xətt sayı, minusiyalar;
// 3) dörd şübhəli ilə tutuşdurma və hədd; 4) 1000 yad adamlıq bazada kiçik parçanın nə qədər aldatdığını ölçmək.
import * as M from "./det_prints_model.js";
import {CMP, GRID, PS, SPOTS, SURF, VIEW, createDraw, inside, printImage} from "./det_prints_draw.js";

const MODES = [["dust", "1. Toz"], ["mark", "2. İşarə"], ["match", "3. Müqayisə"], ["base", "4. Baza"]], TOOLS = [["core", "Nüvə"], ["delta", "Delta"], ["end", "Ucluq"], ["fork", "Haça"]];
const HINT = {dust: "Gizli izi işıqla axtarıb üstünü fırçalayın.", mark: "Alət seçin və vərəqdəki nöqtəni göstərin.", match: "Qırmızı izi çəkib altdakına oturdun.", base: "İşarə sayını seçib bazada axtarın."};
const NX = SURF.w / SURF.c, NY = SURF.h / SURF.c, FULL = 1.7, GOLD = "#a8431f", GREEN = "#1f7a45";
const PATC = i => ({x: 574 + i * 206, y: 66, w: 198, h: 178}), TOOLC = i => ({x: 574 + i * 153, y: 254, w: 146, h: 40}), LOUPE = {x: 690, y: 424, r: 112}, PROF = {x: 590, y: 600, w: 580, h: 84};
const B2 = {less: {x: 828, y: 500, w: 44, h: 38}, more: {x: 952, y: 500, w: 44, h: 38}, ok: {x: 1008, y: 500, w: 166, h: 38}}, B1 = {blow: {x: 850, y: 600, w: 326, h: 46}}, B3 = {id: {x: 756, y: 640, w: 420, h: 46}}, B4 = {less: {x: 850, y: 372, w: 44, h: 40}, more: {x: 956, y: 372, w: 44, h: 40}, run: {x: 1012, y: 372, w: 164, h: 40}, ok: {x: 850, y: 654, w: 326, h: 42}};
const SUS = i => ({x: 22, y: 62 + i * 161, w: 178, h: 154}), num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

export default {
    id: "det_prints",
    title: "Barmaq izi",
    goal: "Gizli barmaq izini tozla üzə çıxarın, xətlərini oxuyun və kimə aid olduğunu uyğun nöqtələrin sayı ilə əsaslandırın.",
    width: 1200, height: 720,
    tasks: [
        {id: "dust", text: "Lak qutuda gizli izi tapıb tozlayın: izin ən azı 85 %-i aydın olsun, xətlərin arası tozla dolmasın"},
        {id: "pattern", text: "İzdə nüvə və delta nöqtələrini göstərin, sonra naxışın növünü seçin"},
        {id: "count", text: "Nüvə ilə delta arasındakı xətt neçə qabarıq xətti kəsir? Sayıb ±1 dəqiqliklə yazın"},
        {id: "minutiae", text: "Ən azı 10 xırda nöqtə işarələyin, onların arasında ən azı 3 ucluq və 3 haça olsun"},
        {id: "identify", text: "İzi şübhəlilərin izləri üzərinə oturdun, ən azı 8 uyğun nöqtə ilə kimə aid olduğunu göstərin"},
        {id: "false", text: "1000 yad adamlıq bazada parçanı yoxlayın: neçə nöqtədən başlayaraq ən çox 1 yad adam təsadüfən uyğun gəlir?"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, fmt} = kit, D = createDraw(kit), {text} = D;
        const fresh = () => ({seed: M.SEEDS[Math.floor(Math.random() * M.SEEDS.length)], mode: "dust", dev: false, core: false, delta: false, pat: null, cnt: 0, count: null, tool: "end", marks: [], sus: 0, t: {r: 0, x: 0, y: 0}, found: null, n: 3, base: {}, okN: null});
        const st = Object.assign(fresh(), restore(ctx.saved)), sparks = fx.createParticles({z: 90}), is = m => st.mode === m;
        let c, P, L, img = {}, amt = new Float32Array(NX * NY), dirty = true, brushing = false, cur = {x: 420, y: 340}, idle = true, sway = 0, note = null, scan = null, drag = null, stats = {good: 0, over: 0}, icons = null, jobs = [], cmp = null, verdict = "";
        const layer = document.createElement("canvas"), cov = document.createElement("canvas"), ovr = document.createElement("canvas"); layer.width = SURF.w; layer.height = SURF.h; cov.width = ovr.width = NX; cov.height = ovr.height = NY;

        function restore(s) {
            if (!s || typeof s !== "object" || !M.SEEDS.includes(s.seed)) return {};
            const o = {seed: s.seed, dev: s.dev === true}, C = M.caseInfo(s.seed), l = M.latent(C, M.suspect(C, C.thief)); if (MODES.some(m => m[0] === s.mode)) o.mode = s.mode; if (TOOLS.some(t => t[0] === s.tool)) o.tool = s.tool; if (!o.dev) { o.mode = "dust"; return o; }
            o.core = s.core === true; o.delta = s.delta === true; if (s.pat === C.types[C.thief]) o.pat = s.pat; o.cnt = Math.round(num(s.cnt, 0, 25, 0)); if (Number.isFinite(s.count)) o.count = Math.round(num(s.count, 0, 25, 0));
            if (Array.isArray(s.marks)) o.marks = [...new Set(s.marks.filter(k => Number.isInteger(k) && k >= 0 && k < l.min.length))]; o.sus = Math.round(num(s.sus, 0, 3, 0)); if (s.t && typeof s.t === "object") o.t = {r: num(s.t.r, -0.7, 0.7, 0), x: num(s.t.x, -70, 70, 0), y: num(s.t.y, -90, 90, 0)};
            if (s.found === C.thief) o.found = s.found; o.n = Math.round(num(s.n, 2, 10, 3)); o.base = {}; if (s.base && typeof s.base === "object") for (let n = 2; n <= 10; n++) if (Number.isFinite(s.base[n])) o.base[n] = Math.round(num(s.base[n], 0, 1000, 0)); if (Number.isFinite(s.okN)) o.okN = Math.round(num(s.okN, 2, 10, 5)); return o;
        }
        const win = (id, s, x = 600, y = 300) => { ctx.sound?.play("ding"); if (s) ctx.hint(s); ctx.complete?.(id); sparks.emit({x, y, count: 26, kind: "spark", spread: 6.283, speed: 320, life: 0.8, size: 4, color: "#ffd98a", gravity: 360, drag: 1.4}); };
        const warn = s => { ctx.sound?.play("error", {volume: 0.6}); ctx.toast(s, {kind: "warn"}); }, marks = () => st.marks.map(k => L.min[k]);
        const susImg = i => (img["s" + i] ??= (() => { const p = i === c.thief ? P : M.suspect(c, i); return {p, im: printImage(p.f, [58, 58, 66], {seed: 40 + i, grain: 0.18})}; })());
        const latIm = () => (img.dark ??= printImage(L.f, [44, 42, 50], {m: L.m, grain: 0.42, seed: 3})), redIm = () => (img.red ??= printImage(L.f, [206, 40, 28], {m: L.m, grain: 0.1, seed: 3}));
        const getIcons = () => (icons ??= M.PATTERNS.map((p, i) => { const q = M.makePrint(900 + i, p.id); return {p: q, im: printImage(q.f, [58, 58, 66], {seed: i, grain: 0.1, scale: 2})}; }));

        // ── 1. toz ──────────────────────────────────────────────────────
        const spot = () => ({x: SPOTS[c.spot][0], y: SPOTS[c.spot][1]});
        function measure() {
            const s = spot(); let n = 0, good = 0, over = 0; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const u = (i * 10 + 5 - s.x) / PS, v = (j * 10 + 5 - s.y) / PS; if (M.at(L.m, u, v) < 0.6) continue; n++; const a = amt[j * NX + i]; if (a >= 0.55 && a <= FULL) good++; else if (a > FULL) over++; } stats = {good: good / n, over: over / n};
        }
        function dab(x, y, dt) { const R = 5.2, a = (x - SURF.x) / 10, b = (y - SURF.y) / 10; for (let j = Math.max(0, Math.floor(b - R)); j < Math.min(NY, b + R); j++) for (let i = Math.max(0, Math.floor(a - R)); i < Math.min(NX, a + R); i++) { const d = ((i + 0.5 - a) ** 2 + (j + 0.5 - b) ** 2) / R / R; if (d < 1) amt[j * NX + i] = Math.min(3, amt[j * NX + i] + 2.6 * dt * (1 - d)); } dirty = true; }
        function paint() {
            dirty = false; const g = layer.getContext("2d"), s = spot(), a = cov.getContext("2d"), b = ovr.getContext("2d"), A = a.createImageData(NX, NY), O = b.createImageData(NX, NY); for (let i = 0; i < amt.length; i++) { A.data[i * 4 + 3] = 255 * Math.min(1, amt[i] / 0.8); O.data[i * 4] = 226; O.data[i * 4 + 1] = 232; O.data[i * 4 + 2] = 238; O.data[i * 4 + 3] = 255 * Math.min(0.85, 0.07 * Math.min(1.5, amt[i]) + Math.max(0, amt[i] - 1.4) * 0.6); } a.putImageData(A, 0, 0); b.putImageData(O, 0, 0);
            g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, SURF.w, SURF.h); g.imageSmoothingEnabled = true; g.drawImage(img.white ??= printImage(L.f, [232, 238, 244], {m: L.m, grain: 0.35, seed: 3}), s.x, s.y, M.GW * PS, M.GH * PS); g.globalCompositeOperation = "destination-in"; g.drawImage(cov, 0, 0, SURF.w, SURF.h); g.globalCompositeOperation = "source-over"; g.drawImage(ovr, 0, 0, SURF.w, SURF.h);
        }
        function checkDust() { measure(); if (!st.dev && stats.good >= 0.85 && stats.over <= 0.1) { st.dev = true; table.add(["Tozlama", `${Math.round(stats.good * 100)} % aydın`, "iz vərəqə köçürüldü"]); win("dust", "İz çıxdı. «2. İşarə»yə keçin.", SURF.x + spot().x + 140, SURF.y + spot().y + 175); sync(); ctx.changed(); } }
        function blow() { let k = 0; for (let i = 0; i < amt.length; i++) if (amt[i] > 1.25) { amt[i] = 1.25; k++; } dirty = true; ctx.sound?.play("whoosh"); if (k) sparks.emit({x: cur.x, y: cur.y, count: 40, kind: "dot", angle: 0, spread: 1.2, speed: 260, life: 0.9, size: 2, color: "#e6ecf2", drag: 1.2, jitter: 60}); checkDust(); }
        function aim(x, y) { idle = false; cur = {x, y}; }
        const zone = {dust: SURF, mark: VIEW};
        stage.add({z: 2, cursor: "crosshair", hit: p => !!zone[st.mode] && inside(zone[st.mode], p), onPointerDown(p) {
            aim(p.x, p.y); if (is("mark")) return {move(q) { aim(q.x, q.y); }, up(q) { if (inside(VIEW, q)) putMark(q); }}; brushing = true; return {move(q) { sway = Math.max(-1, Math.min(1, (q.x - cur.x) / 8)); aim(q.x, q.y); }, up() { brushing = false; checkDust(); }};
        }});
        let lastP = null, sweep = 0;
        stage.on("update", (dt, real) => {
            const p = stage.pointer; if (p.inside && p !== lastP && lastP && zone[st.mode] && inside(zone[st.mode], p)) aim(p.x, p.y); lastP = p; if (idle && is("dust")) cur = {x: 420 + Math.sin(stage.time * 0.6) * 300, y: 350 + Math.sin(stage.time * 0.9) * 190};
            sway *= 1 - Math.min(1, real * 6); if (brushing && is("dust") && dt) { dab(cur.x, cur.y, dt); if ((sweep += dt) > 0.18) { sweep = 0; measure(); ctx.sound?.play("fizz", {volume: 0.15, pitch: 0.7}); } } if (dirty && is("dust")) paint();
            if (note && (note.t -= real) <= 0) note = null; sparks.update(dt); if (jobs.length) jobs.shift()();
            if (scan && dt) { const end = Math.min(M.BASE, scan.i + 12); for (; scan.i < end; scan.i++) if (M.falseHit(scan.m, scan.i)) scan.hits.add(scan.i); if (scan.i >= M.BASE && !scan.done) endScan(); }
        });
        function drawDust(g) {
            g.drawImage(D.lac, 0, 0, 1200, 720); g.save(); g.beginPath(); g.roundRect(SURF.x, SURF.y, SURF.w, SURF.h, 24); g.clip(); g.drawImage(layer, SURF.x, SURF.y);
            const s = spot(), gx = SURF.x + s.x, gy = SURF.y + s.y; if (cur.x > gx - 90 && cur.x < gx + 370 && cur.y > gy - 90 && cur.y < gy + 440) { g.save(); g.beginPath(); g.arc(cur.x, cur.y, 74, 0, 6.283); g.clip(); g.globalAlpha = 0.17; g.drawImage(img.white, gx, gy, M.GW * PS, M.GH * PS); g.restore(); }
            const k = g.createRadialGradient(cur.x, cur.y, 5, cur.x, cur.y, 130); k.addColorStop(0, "rgba(255,226,176,.22)"); k.addColorStop(1, "rgba(255,226,176,0)"); g.fillStyle = k; g.fillRect(cur.x - 130, cur.y - 130, 260, 260); g.restore(); D.brush(g, cur.x, cur.y, sway + (brushing ? Math.sin(stage.time * 26) * 0.3 : 0), brushing);
            D.box(g, 850, 62, 326, 522, 14, "rgba(18,26,31,.88)", "rgba(255,255,255,.2)"); text(g, "İzin vəziyyəti", 872, 96, 18, "#ffe2b4", "left", 800);
            const bar = (y, label, v, col, lim) => { text(g, label, 872, y, 14, "#e8edf0"); text(g, `${Math.round(v * 100)} %`, 1154, y, 15, col, "right", 800); D.box(g, 872, y + 10, 282, 14, 7, "#0c1317"); if (v > 0.01) D.box(g, 872, y + 10, Math.max(8, 282 * v), 14, 7, col); g.fillStyle = "#fff"; g.fillRect(872 + 282 * lim, y + 6, 2, 22); };
            bar(134, "Aydın hissə (ən azı 85 %)", stats.good, "#7fdca4", 0.85); bar(190, "Tozla dolmuş hissə (ən çoxu 10 %)", stats.over, "#ff9a7a", 0.1);
            ["Barmaq səthdə nazik tər və yağ", "xətləri qoyur. Toz yalnız onlara", "yapışır. İşığı yavaş gəzdirin: iz", "parıltı kimi görünəcək. Basıb", "saxlayaraq yüngül fırçalayın."].forEach((l, i) => text(g, l, 872, 262 + i * 22, 14.5, "#c9d3d9", "left", 500));
            text(g, "Çox toz xətlərin arasını doldurur:", 872, 398, 14.5, "#c9d3d9", "left", 500); text(g, "onda artığını üfürün.", 872, 420, 14.5, "#c9d3d9", "left", 500); if (st.dev) { D.box(g, 872, 446, 282, 116, 10, "#e7f4e4", "#7fdca4"); text(g, "İz vərəqə köçürüldü", 1013, 490, 17, GREEN, "center", 800); text(g, "Tünd xətt = barmağın qabarığı", 1013, 520, 14, "#2f4a38", "center"); }
            D.button(g, B1.blow, "Artıq tozu üfür", true, false);
        }

        // ── 2. işarələr ──────────────────────────────────────────────────
        const toG = p => ({x: (p.x - VIEW.x) / VIEW.z, y: (p.y - VIEW.y) / VIEW.z}), toV = p => ({x: VIEW.x + p.x * VIEW.z, y: VIEW.y + p.y * VIEW.z});
        function putMark(p) {
            if (!st.dev) return; const q = toG(p), near = (l, R) => { let b = -1, d = R; l.forEach((m, i) => { const e = Math.hypot(m.x - q.x, m.y - q.y); if (e < d) { d = e; b = i; } }); return b; }, say = (t, bad) => { note = {x: p.x, y: p.y, s: t, t: 2.2, bad}; if (bad) ctx.sound?.play("tick", {volume: 0.5, pitch: 0.5}); };
            if (st.tool === "core" || st.tool === "delta") { const l = st.tool === "core" ? L.cores : L.deltas, i = near(l, 10); if (i < 0) return say(st.tool === "core" ? "nüvə burada deyil: ən içəri xəttin təpəsini axtarın" : "delta burada deyil: üç istiqamətin görüşdüyü yeri axtarın", true); if (st.tool === "core" && i !== 0) say("bu, aşağı nüvədir, sayma yuxarıdakından aparılır"); st[st.tool] = true; ctx.sound?.play("pop"); checkPattern(); sync(); ctx.changed(); return; }
            const i = near(L.min, 6); if (i < 0) return say("burada xətt nə bitir, nə də ayrılır", true); if (st.marks.includes(i)) { st.marks = st.marks.filter(k => k !== i); st.base = {}; say("işarə silindi"); sync(); ctx.changed(); return; }
            if (L.min[i].t !== st.tool) return say(st.tool === "end" ? "xətt bitmir, ikiyə ayrılır" : "xətt ayrılmır, burada bitir", true); st.marks.push(i); st.base = {}; ctx.sound?.play("pop"); const m = marks(), e = m.filter(k => k.t === "end").length;
            if (m.length >= M.MARKS && e >= 3 && m.length - e >= 3) { table.add(["Minusiyalar", `${e} ucluq, ${m.length - e} haça`, `${m.length} nöqtə`]); if (m.length === M.MARKS || !cmp?.told) { cmp = {...cmp, told: true}; win("minutiae", "İşarələr yetərlidir. Müqayisəyə keçin.", p.x, p.y); } } sync(); ctx.changed();
        }
        function pickPattern(id) { if (!st.dev) return warn("Əvvəlcə izi tozlayın."); if (!st.core || !st.delta) return warn("Əvvəlcə nüvə və delta nöqtələrini göstərin: naxış onların sayından bilinir."); st.pat = id; if (id !== L.type) { st.pat = null; warn(id === "arch" ? "Qövsdə nüvə və delta olmur, siz isə onları tapdınız." : id === "loop" ? "İlgəkdə xətlər girdiyi tərəfdən çıxır. Bu izdə mərkəz qapalı dövrələrlə əhatələnib." : "Burulğanda qapalı dövrələr və iki delta olur. Bu izdə xətlər geri dönüb çıxır."); } checkPattern(); sync(); ctx.changed(); }
        function checkPattern() { if (st.core && st.delta && st.pat === L.type) { table.add(["Naxış", M.PATTERNS.find(p => p.id === L.type).name, `${L.type === "loop" ? "1 nüvə, 1 delta" : "2 nüvə, 2 delta"}`]); win("pattern", "Naxış düzgündür. İndi xətləri sayın.", 870, 160); } }
        const trueCount = () => M.ridgeCount(L.f, L.cores[0], L.deltas[0]);
        function noteCount() { if (!st.core || !st.delta) return warn("Əvvəlcə nüvəni və deltanı göstərin."); if (Math.abs(st.cnt - trueCount()) > 1) return warn("Uyğun gəlmir. Aşağıdakı profildə hər təpə bir qabarıq xətdir, onları sayın."); st.count = st.cnt; table.add(["Xətt sayı", "nüvə → delta", String(st.cnt)]); win("count", "Xətt sayı yazıldı.", 900, 640); sync(); ctx.changed(); }
        const setCnt = v => { st.cnt = Math.max(0, Math.min(25, v)); cntS.set(st.cnt); };
        function sheet(g, V, im, alpha = 1) { D.paper(g, V.x, V.y, V.w, V.h); if (im) { g.globalAlpha = alpha; g.drawImage(im, V.x, V.y, V.w, V.h); g.globalAlpha = 1; } }
        function drawMarks(g) { if (st.core) { const p = toV(L.cores[0]); D.mark(g, "core", p.x, p.y, "#1f5fae", 10); } if (st.delta) { const p = toV(L.deltas[0]); D.mark(g, "delta", p.x, p.y, "#1f5fae", 10); } st.marks.forEach((k, i) => { const p = toV(L.min[k]); D.mark(g, L.min[k].t, p.x, p.y, GOLD, 9, String(i + 1)); }); }
        const locked = g => { D.box(g, 330, 300, 540, 90, 14, "rgba(18,26,31,.95)", "rgba(255,255,255,.3)"); text(g, "Əvvəlcə «1. Toz» lövhəsində izi üzə çıxarın.", 600, 352, 18, "#ffe2b4", "center", 700); };
        function drawMark(g) {
            g.drawImage(D.plain, 0, 0, 1200, 720); if (!st.dev) { sheet(g, VIEW, null); return locked(g); } sheet(g, VIEW, latIm()); if (st.core && st.delta) { const a = toV(L.cores[0]), b = toV(L.deltas[0]); g.strokeStyle = "rgba(31,95,174,.9)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } drawMarks(g);
            const ic = getIcons(); M.PATTERNS.forEach((p, i) => { const r = PATC(i), on = st.pat === p.id; D.box(g, r.x, r.y, r.w, r.h, 10, on ? "#e3f3df" : "#f5f0e3", on ? GREEN : "#8b98a0", on ? 3 : 1.5); g.save(); g.beginPath(); g.rect(r.x + 8, r.y + 8, r.w - 16, 136); g.clip(); g.drawImage(ic[i].im, r.x + 20, r.y - 22, 158, 198); const s = ic[i].p.s; for (const q of s.cores) D.mark(g, "core", r.x + 20 + q.x * 0.99, r.y - 22 + q.y * 0.99, "#1f5fae", 6); for (const q of s.deltas) D.mark(g, "delta", r.x + 20 + q.x * 0.99, r.y - 22 + q.y * 0.99, "#c23b2a", 6); g.restore(); text(g, p.name, r.x + r.w / 2, r.y + 166, 15, "#2b2f33", "center", 800); });
            TOOLS.forEach(([id, label], i) => { const r = TOOLC(i), on = st.tool === id; D.box(g, r.x, r.y, r.w, r.h, 9, on ? "#e8a24a" : "#33424c", "rgba(255,255,255,.3)"); D.mark(g, id, r.x + 24, r.y + 20, on ? "#5a2405" : "#33424c", 6); text(g, label, r.x + 46, r.y + 26, 15, on ? "#251202" : "#fff", "left", 800); });
            // lupa
            g.save(); g.beginPath(); g.arc(LOUPE.x, LOUPE.y, LOUPE.r, 0, 6.283); g.fillStyle = "#fbf8ef"; g.fill(); g.clip(); const q = inside(VIEW, cur) ? cur : {x: VIEW.x + 256, y: VIEW.y + 320}, z = VIEW.z * 2.2, o = toG(q); g.drawImage(latIm(), LOUPE.x - o.x * z, LOUPE.y - o.y * z, M.GW * z, M.GH * z); g.strokeStyle = "rgba(31,95,174,.8)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(LOUPE.x - 16, LOUPE.y); g.lineTo(LOUPE.x + 16, LOUPE.y); g.moveTo(LOUPE.x, LOUPE.y - 16); g.lineTo(LOUPE.x, LOUPE.y + 16); g.stroke(); g.restore(); g.strokeStyle = "#5a3d10"; g.lineWidth = 12; g.beginPath(); g.arc(LOUPE.x, LOUPE.y, LOUPE.r + 3, 0, 6.283); g.stroke(); g.strokeStyle = "#e3b95d"; g.lineWidth = 7; g.stroke();
            D.sample(g, "end", 828, 312); text(g, "ucluq: xətt bitir", 922, 347, 14, "#e8edf0"); D.sample(g, "fork", 828, 380); text(g, "haça: xətt ikiyə ayrılır", 922, 415, 14, "#e8edf0"); const e = marks().filter(m => m.t === "end").length; text(g, `İşarələnib: ${st.marks.length} (${e} ucluq, ${st.marks.length - e} haça)`, 828, 470, 15, "#ffe2b4", "left", 800);
            D.button(g, B2.less, "−", true, false); D.button(g, B2.more, "+", true, false); D.box(g, 878, 500, 68, 38, 7, "#0d1a14"); text(g, String(st.cnt), 912, 527, 22, "#8ff0bd", "center", 800); D.button(g, B2.ok, st.count != null ? "Yazıldı" : "Xətt sayını yaz", st.core && st.delta);
            D.box(g, PROF.x - 14, PROF.y - 42, PROF.w + 28, PROF.h + 56, 10, "#f7f2e4"); text(g, "Nüvədən deltaya kəsik: hər təpə bir qabarıq xətdir", PROF.x, PROF.y - 20, 14, "#3a2a18", "left", 700); if (st.core && st.delta) { img.prof ??= M.profile(L.f, L.cores[0], L.deltas[0]); g.strokeStyle = "rgba(90,70,40,.4)"; g.lineWidth = 1; g.beginPath(); g.moveTo(PROF.x, PROF.y + PROF.h / 2); g.lineTo(PROF.x + PROF.w, PROF.y + PROF.h / 2); g.stroke(); g.strokeStyle = "#1f5fae"; g.lineWidth = 2.5; g.beginPath(); img.prof.forEach((v, i) => g.lineTo(PROF.x + PROF.w * i / 400, PROF.y + PROF.h / 2 - v * PROF.h * 0.44)); g.stroke(); } else text(g, "nüvəni və deltanı göstərəndən sonra çəkiləcək", PROF.x + PROF.w / 2, PROF.y + 48, 14, "#7a6648", "center");
        }

        // ── 3. müqayisə ─────────────────────────────────────────────────
        const hits = () => { const i = st.sus, key = `${i}|${st.t.r}|${st.t.x}|${st.t.y}|${st.marks.join()}`; if (cmp?.key !== key) cmp = {...cmp, key, l: M.pairs(marks(), susImg(i).p.min, st.t)}; return cmp.l; };
        const rot = () => ({x: CMP.x + CMP.w / 2 + (st.t.x) * CMP.z + Math.sin(st.t.r) * 290, y: CMP.y + CMP.h / 2 + st.t.y * CMP.z - Math.cos(st.t.r) * 290}), clampH = p => ({x: Math.max(CMP.x + 22, Math.min(CMP.x + CMP.w - 22, p.x)), y: Math.max(CMP.y + 22, Math.min(CMP.y + CMP.h - 22, p.y))});
        function setT(r, x, y) { st.t = {r: num(Math.round(r * 200) / 200, -0.7, 0.7, 0), x: num(Math.round(x * 2) / 2, -70, 70, 0), y: num(Math.round(y * 2) / 2, -90, 90, 0)}; verdict = ""; rS.set(Math.round(st.t.r * 180 / Math.PI * 2) / 2); xS.set(st.t.x); yS.set(st.t.y); }
        function setSus(i) { st.sus = i; susC.set(i); verdict = ""; ctx.sound?.play("tick"); ctx.changed(); }
        function identify() {
            const n = hits().length, name = c.names[st.sus]; if (st.marks.length < M.MARKS) return warn(`Əvvəlcə ən azı ${M.MARKS} nöqtə işarələyin (indi ${st.marks.length}).`); table.add([`Müqayisə: ${name}`, `${n} / ${st.marks.length} uyğun`, n >= M.NEED ? "hədd keçilib" : "sübut olunmayıb"]);
            if (n >= M.NEED && st.sus === c.thief) { st.found = st.sus; verdict = `Uyğundur: ${n} nöqtə, hədd ${M.NEED}.`; win("identify", `İz ${name} ilə uyğundur.`, 470, 360); } else { verdict = c.types[st.sus] !== L.type ? "Naxışın növü fərqlidir: inkar üçün bir fərq bəsdir." : `${n} uyğunluq həddən (${M.NEED}) azdır: təsadüf ola bilər.`; ctx.sound?.play("error"); } sync(); ctx.changed();
        }
        stage.add({z: 3, cursor: "grab", hit: p => is("match") && st.dev && inside(CMP, p), onPointerDown(p) {
            const h = clampH(rot()), t0 = {...st.t}, turn = Math.hypot(p.x - h.x, p.y - h.y) < 26, cx = CMP.x + CMP.w / 2 + t0.x * CMP.z, cy = CMP.y + CMP.h / 2 + t0.y * CMP.z, a0 = Math.atan2(p.y - cy, p.x - cx); drag = turn ? "turn" : "move";
            return {move(q) { if (turn) setT(t0.r + Math.atan2(Math.sin(Math.atan2(q.y - cy, q.x - cx) - a0), Math.cos(Math.atan2(q.y - cy, q.x - cx) - a0)), t0.x, t0.y); else setT(t0.r, t0.x + (q.x - p.x) / CMP.z, t0.y + (q.y - p.y) / CMP.z); }, up() { drag = null; ctx.changed(); }};
        }});
        function drawMatch(g) {
            g.drawImage(D.plain, 0, 0, 1200, 720); if (!st.dev) { sheet(g, CMP, null); return locked(g); }
            for (let i = 0; i < 4; i++) { const r = SUS(i), on = st.sus === i; D.box(g, r.x, r.y, r.w, r.h, 9, on ? "#fff3d6" : "#e9e4d6", on ? "#e8a24a" : "#7d8a92", on ? 4 : 1.5); g.save(); g.beginPath(); g.rect(r.x + 6, r.y + 6, r.w - 12, 116); g.clip(); if (img["s" + i]) g.drawImage(img["s" + i].im, r.x + 30, r.y - 2, 118, 148); g.restore(); text(g, c.names[i], r.x + r.w / 2, r.y + 143, 14, "#2b2f33", "center", 800); }
            const s = susImg(st.sus); sheet(g, CMP, s.im, 0.62); g.save(); g.beginPath(); g.rect(CMP.x, CMP.y, CMP.w, CMP.h); g.clip(); g.save(); g.translate(CMP.x + CMP.w / 2 + st.t.x * CMP.z, CMP.y + CMP.h / 2 + st.t.y * CMP.z); g.rotate(st.t.r); g.globalAlpha = 0.6; g.drawImage(redIm(), -CMP.w / 2, -CMP.h / 2, CMP.w, CMP.h); g.restore();
            const l = hits(), ok = new Map(l); marks().forEach((m, i) => { const p = M.move(m, st.t), x = CMP.x + p.x * CMP.z, y = CMP.y + p.y * CMP.z; if (ok.has(i)) { g.fillStyle = "rgba(60,190,110,.35)"; g.beginPath(); g.arc(x, y, 19, 0, 6.283); g.fill(); } D.mark(g, m.t, x, y, ok.has(i) ? GREEN : GOLD, 8, String(i + 1)); }); g.restore();
            const h = clampH(rot()); g.fillStyle = drag === "turn" ? "#ffd257" : "#fff"; g.strokeStyle = "#c23b2a"; g.lineWidth = 3; g.beginPath(); g.arc(h.x, h.y, 17, 0, 6.283); g.fill(); g.stroke(); g.lineWidth = 2.4; g.beginPath(); g.arc(h.x, h.y, 8, -2.6, 1.6); g.stroke(); g.fillStyle = "#c23b2a"; g.beginPath(); g.moveTo(h.x - 4, h.y + 4); g.lineTo(h.x + 4, h.y + 8); g.lineTo(h.x - 3, h.y + 12); g.fill();
            D.box(g, 742, 62, 446, 562, 14, "rgba(18,26,31,.9)", "rgba(255,255,255,.2)"); text(g, c.names[st.sus], 766, 100, 20, "#ffe2b4", "left", 800); text(g, String(l.length), 850, 196, 84, l.length >= M.NEED ? "#7fdca4" : "#ffb59a", "center", 800); text(g, `uyğun nöqtə, ${st.marks.length} işarədən`, 922, 168, 17, "#e8edf0"); text(g, `qəbul həddi: ${M.NEED}`, 922, 194, 15, "#c9d3d9");
            for (let i = 0; i < 16; i++) D.box(g, 766 + i * 25, 224, 20, 26, 5, i < l.length ? (l.length >= M.NEED ? "#5cc487" : "#ff9a7a") : "#2c3a43"); g.fillStyle = "#fff"; g.fillRect(766 + M.NEED * 25 - 4, 216, 2.5, 42); text(g, "hədd", 766 + M.NEED * 25 - 3, 276, 13, "#fff", "center", 700);
            marks().slice(0, 24).forEach((m, i) => { const x = 772 + (i % 6) * 68, y = 312 + Math.floor(i / 6) * 34, on = ok.has(i); D.box(g, x - 8, y - 18, 62, 28, 7, on ? "#214f36" : "#26333b"); D.mark(g, m.t, x + 8, y - 4, on ? GREEN : GOLD, 5); text(g, String(i + 1), x + 26, y + 1, 14, on ? "#8ff0bd" : "#c9d3d9", "left", 800); });
            ["Nöqtə o vaxt uyğundur ki, həm növü, həm yeri", "(5 piksel ≈ 0,6 xətt aralığı), həm də xəttin", "istiqaməti (±29°) eyni olsun."].forEach((t, i) => text(g, t, 766, 484 + i * 21, 14, "#c9d3d9", "left", 500)); if (verdict) { D.box(g, 758, 556, 414, 48, 8, st.found === st.sus ? "#e2f2dc" : "#fbe6df"); text(g, verdict, 965, 586, 14.5, st.found === st.sus ? "#1f5a33" : "#8c231b", "center", 700, 400); }
            D.button(g, B3.id, `İz bu şəxsə aiddir: ${c.names[st.sus]}`, st.marks.length >= M.MARKS);
        }

        // ── 4. baza ─────────────────────────────────────────────────────
        const piece = () => { const m = marks(); if (!m.length) return []; return m.slice().sort((a, b) => Math.hypot(a.x - m[0].x, a.y - m[0].y) - Math.hypot(b.x - m[0].x, b.y - m[0].y)).slice(0, st.n); };
        const setN = v => { if (scan && !scan.done) return nS.set(st.n); st.n = Math.max(2, Math.min(10, v)); nS.set(st.n); scan = null; };
        function runScan() { if (!st.dev || st.marks.length < M.MARKS) return warn(`Parça üçün əvvəlcə ən azı ${M.MARKS} nöqtə işarələyin.`); if (scan && !scan.done) return; scan = {i: 0, hits: new Set(), m: piece(), n: st.n, done: false}; ctx.sound?.play("whoosh"); ctx.hint(""); }
        function endScan() { scan.done = true; const k = scan.hits.size; st.base[scan.n] = k; table.add([`Baza: ${scan.n} nöqtə`, `${M.BASE} yad adam`, `${k} təsadüfi uyğunluq`]); ctx.sound?.play(k ? "error" : "ding"); ctx.hint(k ? `${k} yad adam da «uyğun» gəldi.` : "Heç bir yad adam uyğun gəlmədi."); chart(); ctx.changed(); }
        function confirmN() {
            const n = st.n, a = st.base[n], b = st.base[n - 1]; if (a == null) return warn("Əvvəlcə bu sayla bazada axtarın."); if (a > 1) return warn(`${n} nöqtə ilə hələ ${a} yad adam uyğun gəlir.`); if (n > 2 && b == null) return warn(`Bir addım aşağını da yoxlayın: ${n - 1} nöqtə bəs etmirmi?`); if (n > 2 && b <= 1) return warn(`${n - 1} nöqtə də kifayət edir, ən kiçiyini tapın.`);
            st.okN = n; table.add(["Nəticə", `ən azı ${n} nöqtə`, "1000 adamda ən çox 1 yad"]); win("false", `1000 adam üçün ${n} nöqtə bəs etdi.`, 1010, 560); ctx.changed();
        }
        function drawBase(g) {
            g.drawImage(D.plain, 0, 0, 1200, 720); D.box(g, 18, 62, 800, 634, 14, "rgba(12,19,23,.82)", "rgba(255,255,255,.18)"); text(g, "Baza: 1000 yad adam, hər nöqtə bir nəfər", 34, 90, 16, "#ffe2b4", "left", 800); const n = scan ? scan.i : 0;
            for (let i = 0; i < M.BASE; i++) { const x = GRID.x + 10 + (i % GRID.cols) * GRID.s, y = GRID.y + 12 + Math.floor(i / GRID.cols) * GRID.s, hit = scan?.hits.has(i); g.fillStyle = hit ? "#ff5a3c" : i < n ? "#3f7a63" : "#36454f"; g.beginPath(); g.ellipse(x, y, hit ? 6.6 : 5, hit ? 8.2 : 6.4, 0, 0, 6.283); g.fill(); } if (scan && !scan.done) { const y = GRID.y + 12 + Math.floor(n / GRID.cols) * GRID.s; g.fillStyle = "rgba(150,240,200,.25)"; g.fillRect(GRID.x, y - 10, GRID.cols * GRID.s, 20); }
            text(g, scan ? `yoxlanıb: ${n}, təsadüfən uyğun gələn: ${scan.hits.size}` : "Bazada sizin şübhəliləriniz yoxdur, hər uyğunluq yanlışdır", 34, 620, 17, scan?.hits.size ? "#ff9a7a" : "#e8edf0", "left", 700); text(g, "Real bazalarda milyonlarla iz olur, ona görə orada daha çox nöqtə lazımdır.", 34, 652, 14, "#c9d3d9", "left", 500); text(g, "Bu ədədlər bu təcrübənin sadə qaydası üçündür, rəsmi hədd deyil.", 34, 676, 14, "#c9d3d9", "left", 500);
            D.paper(g, 850, 62, 326, 296); const m = st.dev ? piece() : []; if (m.length) { const cx = m.reduce((s, p) => s + p.x, 0) / m.length, cy = m.reduce((s, p) => s + p.y, 0) / m.length, R = Math.max(14, ...m.map(p => Math.hypot(p.x - cx, p.y - cy))) + 7, z = 136 / R; g.save(); g.beginPath(); g.arc(1013, 210, 138, 0, 6.283); g.clip(); g.drawImage(latIm(), 1013 - cx * z, 210 - cy * z, M.GW * z, M.GH * z); m.forEach((p, i) => D.mark(g, p.t, 1013 + (p.x - cx) * z, 210 + (p.y - cy) * z, GOLD, 9, String(i + 1))); g.restore(); g.strokeStyle = "#8b6a36"; g.lineWidth = 2; g.beginPath(); g.arc(1013, 210, 138, 0, 6.283); g.stroke(); } else text(g, "Burada izin parçası olacaq", 1013, 214, 15, "#5a4630", "center");
            D.button(g, B4.less, "−", true, false); D.button(g, B4.more, "+", true, false); D.box(g, 900, 372, 50, 40, 7, "#0d1a14"); text(g, String(st.n), 925, 400, 22, "#8ff0bd", "center", 800); D.button(g, B4.run, scan && !scan.done ? "Axtarılır…" : "Bazada axtar", !(scan && !scan.done));
            D.box(g, 850, 424, 326, 218, 10, "#f7f2e4"); text(g, "Təsadüfi uyğunluq, 1000 nəfərdə", 866, 446, 14, "#3a2a18", "left", 700); const Y = v => 612 - (v > 0 ? 18 + Math.log10(v) * 42 : 0); for (let k = 2; k <= 10; k++) { const x = 872 + (k - 2) * 33, v = st.base[k]; text(g, String(k), x + 11, 632, 13, k === st.n ? "#a8431f" : "#5a4630", "center", 800); if (v == null) { g.strokeStyle = "rgba(90,70,40,.35)"; g.setLineDash([3, 4]); g.strokeRect(x, 560, 22, 52); g.setLineDash([]); } else { g.fillStyle = v > 1 ? "#c8573c" : "#3f8a5c"; g.fillRect(x, Math.min(609, Y(v)), 22, 612 - Math.min(609, Y(v))); text(g, String(v), x + 11, Math.min(609, Y(v)) - 6, 13, "#2b1a08", "center", 800); } }
            D.button(g, B4.ok, st.okN ? `Nəticə: ən azı ${st.okN} nöqtə` : `Ən kiçik etibarlı say: ${st.n}`, st.base[st.n] != null);
        }

        // ── klik düymələri, lövhəciklər ──────────────────────────────────
        const hitBtn = p => {
            const f = (o, act) => { for (const k in o) if (inside(o[k], p)) return act[k]; return null; }; if (is("dust")) return f(B1, {blow}); if (!st.dev) return null;
            if (is("mark")) { for (let i = 0; i < 3; i++) if (inside(PATC(i), p)) return () => pickPattern(M.PATTERNS[i].id); for (let i = 0; i < 4; i++) if (inside(TOOLC(i), p)) return () => setTool(TOOLS[i][0]); return f(B2, {less: () => setCnt(st.cnt - 1), more: () => setCnt(st.cnt + 1), ok: noteCount}); }
            if (is("match")) { for (let i = 0; i < 4; i++) if (inside(SUS(i), p)) return () => setSus(i); return f(B3, {id: identify}); } return f(B4, {less: () => setN(st.n - 1), more: () => setN(st.n + 1), run: runScan, ok: confirmN});
        };
        stage.add({z: 5, cursor: "pointer", hit: p => !!hitBtn(p), onClick(p) { hitBtn(p)?.(); }});
        stage.on("background", g => { (is("dust") ? drawDust : is("mark") ? drawMark : is("match") ? drawMatch : drawBase)(g); if (note) kit.draw.tag(g, note.s, Math.max(220, Math.min(980, note.x)), Math.max(80, note.y - 34), {bg: note.bad ? "rgba(110,28,18,.95)" : "rgba(20,60,38,.95)", color: "#fff", size: 14}); });
        stage.on("overlay", g => { sparks.draw(g); read.set("q", stats.good * 100); });
        const tab = i => ({x: 14 + i * 99, y: 11, w: 95, h: 36});
        stage.add({z: 80, cursor: "pointer", hit: p => MODES.some((_, i) => inside(tab(i), p)), onClick(p) { const i = MODES.findIndex((_, j) => inside(tab(j), p)); if (i >= 0) setMode(MODES[i][0]); }, draw(g) { MODES.forEach(([id, label], i) => { const t = tab(i), on = is(id); D.box(g, t.x, t.y, t.w, t.h, 9, on ? "#e8a24a" : "rgba(18,26,31,.92)", "rgba(255,214,150,.45)"); text(g, label, t.x + t.w / 2, t.y + 23, 13.5, on ? "#251202" : "#f3eee2", "center", 800); }); }});

        // ── panel ──────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "q", label: "İzin aydın hissəsi", unit: "%", digits: 0, color: "#0f766e"}, {id: "m", label: "İşarələr", digits: 0, color: "#b45309"}, {id: "c", label: "Xətt sayı", color: "#1d4ed8"}, {id: "p", label: "Naxış"}]);
        const modeC = ctx.side.section("Mərhələ").chips({options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: setMode});
        const Pd = ctx.side.section("Toz və işarə"), cx = Pd.slider({label: "Kursor: sağa-sola", min: 0, max: 100, step: 0.5, value: 50, unit: "%", digits: 1, onInput: v => { const z = zone[st.mode]; if (z) aim(z.x + z.w * v / 100, cur.y); }}), cy = Pd.slider({label: "Kursor: aşağı-yuxarı", min: 0, max: 100, step: 0.5, value: 50, unit: "%", digits: 1, onInput: v => { const z = zone[st.mode]; if (z) aim(cur.x, z.y + z.h * v / 100); }});
        const dabB = Pd.button({label: "Burada fırçala", kind: "primary", onClick() { idle = false; dab(cur.x, cur.y, 0.45); checkDust(); }}), blowB = Pd.button({label: "Artıq tozu üfür", onClick: blow});
        const toolC = Pd.chips({label: "Nə işarələnir", options: TOOLS.map(([value, label]) => ({value, label})), value: st.tool, onChange: setTool}), putB = Pd.button({label: "Kursorun yerini işarələ", kind: "primary", onClick: () => putMark(cur)}); const patC = Pd.chips({label: "Naxış", options: M.PATTERNS.map(p => ({value: p.id, label: p.name})), value: st.pat, onChange: pickPattern}), cntS = Pd.slider({label: "Xətlərin sayı", min: 0, max: 25, step: 1, value: st.cnt, digits: 0, onInput: v => { st.cnt = v; }}), cntB = Pd.button({label: "Xətt sayını yaz", onClick: noteCount});
        const Pm = ctx.side.section("Müqayisə"), susC = Pm.chips({label: "Şübhəli", options: [0, 1, 2, 3].map(i => ({value: i, label: `Nümunə ${i + 1}`})), value: st.sus, onChange: setSus}), rS = Pm.slider({label: "Fırlanma", min: -40, max: 40, step: 0.5, value: 0, unit: "°", digits: 1, onInput: v => setT(v * Math.PI / 180, st.t.x, st.t.y), onChange: () => ctx.changed()}), xS = Pm.slider({label: "Sürüşmə: sağa-sola", min: -70, max: 70, step: 0.5, value: 0, digits: 1, onInput: v => setT(st.t.r, v, st.t.y), onChange: () => ctx.changed()}), yS = Pm.slider({label: "Sürüşmə: aşağı-yuxarı", min: -90, max: 90, step: 0.5, value: 0, digits: 1, onInput: v => setT(st.t.r, st.t.x, v), onChange: () => ctx.changed()}); Pm.button({label: "İz bu şəxsə aiddir", kind: "primary", onClick: () => (st.dev ? identify() : warn("Əvvəlcə izi tozlayın."))});
        const Pb = ctx.side.section("Baza"), nS = Pb.slider({label: "Parçadakı nöqtələr", min: 2, max: 10, step: 1, value: st.n, digits: 0, onInput: setN}); Pb.button({label: "Bazada axtar", kind: "primary", onClick: runScan}); Pb.button({label: "Ən kiçik etibarlı sayı təsdiqlə", onClick: confirmN});
        const Pc = ctx.side.section("İş"); Pc.note("Lak qutunu icazəsiz açıblar. Qutuya toxuna biləcək dörd nəfərin izləri var, qapağın üstündə isə bir gizli iz qalıb."); Pc.button({label: "Yeni iş", onClick() { let f = fresh(); while (f.seed === st.seed) f = fresh(); load(f); table.clear(); ctx.toast("Yeni iş: iz və şəxslər dəyişdi.", {}); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("İzlər istiqamət sahəsindən böyüdülür: nüvə ətrafında xətlər yarım dövrə bir tərəfə, delta ətrafında əks tərəfə dönür. Minusiyalar (ucluq və haça) xətlər incəldiləndən sonra tapılır. Tutuşdurmada hər nöqtənin növü, yeri və istiqaməti yoxlanır. Bütün ölkələr üçün vahid hədd yoxdur, burada 8 götürülüb. Kiçik parça çoxlu adama uyğun gələ bilər, ona görə uyğunluq ehtimaldır, qəti hökm deyil. İzlər və adlar uydurmadır.");
        const table = ctx.bottom.table({columns: ["Addım", "Nə ölçüldü", "Nəticə"], empty: "Jurnal boşdur. Naxış, xətt sayı, müqayisələr və baza axtarışları bura yazılır."}); if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows.slice(-40));
        const fC = ctx.bottom.chart({title: "Yad adamın təsadüfən uyğun gəlmə ehtimalı", x: {label: "parçadakı nöqtə", min: 0, max: 12}, y: {label: "%", min: 0}, series: [{id: "l", color: "#c8573c"}, {id: "p", color: "#7a2a18", type: "dots"}]});
        function chart() { const p = Object.keys(st.base).map(k => [+k, st.base[k] / M.BASE * 100]); fC.set("l", p); fC.set("p", p); }
        function setTool(id) { st.tool = id; toolC.set(id); ctx.sound?.play("click", {volume: 0.4}); }
        function setMode(v) { if (scan && !scan.done) scan = null; st.mode = v; brushing = false; note = null; ctx.hint(HINT[v]); sync(); ctx.changed(); }
        function sync() {
            modeC.set(st.mode); const d = is("dust"), k = is("mark"); Pd.host.hidden = !d && !k; dabB.el.hidden = blowB.el.hidden = !d; for (const e of [toolC, putB, patC, cntS, cntB]) e.el.hidden = !k; Pm.host.hidden = !is("match"); Pb.host.hidden = !is("base");
            read.set("m", st.marks.length); read.set("c", st.count != null ? String(st.count) : "—"); read.set("p", st.pat ? M.PATTERNS.find(p => p.id === st.pat).name : "—"); patC.set(st.pat); toolC.set(st.tool); cntS.set(st.cnt); nS.set(st.n); susC.set(st.sus); chart();
        }
        function load(s) {
            Object.assign(st, s); c = M.caseInfo(st.seed); P = M.suspect(c, c.thief); L = M.latent(c, P); img = {}; cmp = null; scan = null; verdict = ""; note = null; amt.fill(0); idle = true; if (st.dev) { const q = spot(); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (M.at(L.m, (i * 10 + 5 - q.x) / PS, (j * 10 + 5 - q.y) / PS) > 0.02) amt[j * NX + i] = 1; } paint(); measure(); setT(st.t.r, st.t.x, st.t.y);
            jobs = [latIm, redIm, getIcons, ...[0, 1, 2, 3].map(i => () => susImg(i))]; ctx.hint(HINT[st.mode]); sync();
        }
        load({});
        return {
            save: () => ({seed: st.seed, mode: st.mode, dev: st.dev, core: st.core, delta: st.delta, pat: st.pat, cnt: st.cnt, count: st.count, tool: st.tool, marks: st.marks, sus: st.sus, t: st.t, found: st.found, n: st.n, base: st.base, okN: st.okN, rows: table.rows()}),
            reset() { table.clear(); load(fresh()); }, destroy() { jobs = []; scan = null; sparks.clear(); },
        };
    },
};
