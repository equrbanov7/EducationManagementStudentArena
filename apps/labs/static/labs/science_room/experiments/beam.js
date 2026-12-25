// Mühəndislik · Tirin əyilməsi. Yük tirin üstündə gəzdirilir, dayaq sürüşdürülür; Q və M epürləri tirin
// düz altında eyni miqyasda dərhal dəyişir. Kəsik xətti istənilən yerdə Q, M və σ-nı oxuyur.
import * as B from "./beam_model.js";
import {G, beamH, createDraw, px, toX} from "./beam_draw.js";

const L = B.L, DEF = {scheme: "simple", xb: 10, P1: 40, x1: 5, P2: 0, x2: 8, q: 0, a: 2, b: 7, shape: "rect", h: 240, mat: "steel", cut: 1.5};
const RANGE = {xb: [4, 10], P1: [0, 100], x1: [0, 10], P2: [0, 100], x2: [0, 10], q: [0, 30], a: [0, 9.5], b: [0.5, 10], h: [80, 500], cut: [0, 10]};
const neg = s => s.replace("-", "−");

export default {
    id: "beam",
    title: "Tirin əyilməsi",
    goal: "Yükün yerindən asılı olaraq reaksiyaları, əyici momenti və çökməni oxuyun, sonra yükü saxlayan ən yüngül en kəsiyi seçin.",
    width: 1200, height: 720,
    tasks: [
        {id: "reactions", text: "İki dayaqlı tirdə tək yükü elə yerə qoyun ki, bir dayaq yükün 75 %-ni daşısın (±1 %)"},
        {id: "moment", text: "Yük aralığın ortasında olmayanda kəsik xəttini ən böyük momentin üstünə qoyub jurnala yazın"},
        {id: "schemes", text: "Eyni yükü eyni yerdə üç dayaq sxemində yazın: moment harada ən böyükdür?"},
        {id: "stiffness", text: "Eyni yük və formada hündürlüyü iki dəfə artırıb çökmənin neçə dəfə azaldığını jurnalda göstərin"},
        {id: "overhang", text: "Bütün tirə yayılmış yük verin və B dayağını elə sürüşdürün ki, müsbət və mənfi momentlər bərabər olsun (±3 %)"},
        {id: "design", text: "Layihə yükü üçün en kəsik seçin: σ ≤ buraxılan, çökmə ≤ 40 mm, kütlə ≤ 75 kq/m"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit, D = createDraw(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {...DEF}; for (const k in RANGE) st[k] = B.num(sv[k], ...RANGE[k], DEF[k]);
        if (Object.hasOwn(B.SCHEMES, sv.scheme)) st.scheme = sv.scheme; if (Object.hasOwn(B.SHAPES, sv.shape)) st.shape = sv.shape; if (Object.hasOwn(B.MATERIALS, sv.mat)) st.mat = sv.mat; if (st.b < st.a + 0.5) { st.a = DEF.a; st.b = DEF.b; }
        const dust = stage.add(fx.createParticles({z: 60})), done = new Set();
        let r = null, sec = null, mat = null, sigma = 0, broken = null, mag = 1, kv = 1, km = 1, touched = false, creak = 0, log = [], secKey = st.shape + st.h;
        const cleanRow = o => o && typeof o === "object" && Object.hasOwn(B.SCHEMES, o.scheme) && ["load", "sec", "shape", "mat"].every(k => typeof o[k] === "string" && o[k].length < 90) && ["h", "M", "s", "f", "m", "cut", "Mc"].every(k => Number.isFinite(o[k]));
        if (Array.isArray(sv.log)) log = sv.log.filter(cleanRow).slice(-40);

        const points = () => [{P: st.P1, x: st.x1}, {P: st.P2, x: st.x2}];
        function solve() {
            mat = B.MATERIALS[st.mat]; sec = B.section(st.shape, st.h); r = B.solve({scheme: st.scheme, xb: st.xb, points: points(), spread: [{q: st.q, a: st.a, b: st.b}], E: mat.E, I: sec.I});
            sigma = B.bending(r.Mmax, sec);
            if (!broken && sigma >= mat.ult) { broken = {x: r.xM, t: 0}; ctx.sound?.play(st.mat === "wood" ? "crack" : "bang"); stage.shake(10, 0.5); dust.emit({x: px(r.xM), y: G.Y, count: 30, kind: "shard", spread: 6, speed: 330, life: 1.6, size: 5, color: mat.color, gravity: 900, floor: G.FLOOR}); ctx.hint("Tir qırıldı! Yükü azaldın və ya kəsiyi böyüdüb «Tiri təzələ» düyməsini basın."); }
            else if (!broken && sigma > mat.yield && stage.time > creak) { creak = stage.time + 1.2; ctx.sound?.play("brake", {volume: 0.4, pitch: 0.3}); }
            // başqa kəsik seçildisə, bu yeni tirdir: möhkəmliyi çatırsa, qırığın yerinə qoyulur
            const key = st.shape + st.h; if (broken && key !== secKey && sigma < mat.ult) { broken = null; ctx.hint(""); } secKey = key;
        }
        const nice = v => { const e = 10 ** Math.floor(Math.log10(v)); return e * (v / e >= 5 ? 5 : v / e >= 2 ? 2 : 1); };
        const wantMag = () => { const m = Math.abs(r.sagMax) * G.PX; return m < 0.02 ? 100 : Math.max(1, Math.min(500, nice(34 / m))); };
        const drop = x => { if (!broken) return 0; const k = fx.ease.outQuad(Math.min(1, broken.t / 0.5)), h = broken.x; if (st.scheme === "cantilever") return Math.max(0, x - h) * k * 0.9 * G.PX * 0.35; const e = r.xb; return x <= h ? 74 * k * (h > 0 ? x / h : 1) : x <= e ? 74 * k * (e - x) / Math.max(0.1, e - h) : -20 * k * (x - e); };
        const yv = x => (broken ? drop(x) : fx.clamp(r.sag(x) * G.PX * mag, -90, 74)), top = x => G.Y + yv(fx.clamp(x, 0, L)) - beamH(st.h) / 2;
        const win = (id, msg) => { if (done.has(id)) return; done.add(id); ctx.complete?.(id); ctx.sound?.play("ding"); ctx.hint(msg); dust.emit({x: px(st.cut), y: G.Y - 30, count: 24, kind: "spark", spread: 6, speed: 320, life: 0.7, size: 4, color: "#ffd45e", drag: 1.4}); };

        function checkLive() {
            if (!touched || broken) return;
            if (st.scheme === "simple" && st.P1 > 0 && !st.P2 && !st.q) { const k = Math.max(r.RA, r.RB) / st.P1; if (Math.abs(k - 0.75) <= 0.01) win("reactions", `Reaksiyalar: ${fmt(r.RA, 1)} və ${fmt(r.RB, 1)} kN. Dayağa yaxın yük ona daha çox düşür (qol qaydası).`); }
            if (st.scheme === "simple" && !st.P1 && !st.P2 && st.q > 0 && st.a <= 0.05 && st.b >= 9.95 && r.Mneg < 0 && Math.abs(r.Mpos / -r.Mneg - 1) <= 0.03) win("overhang", `Dayaq ${fmt(st.xb, 2)} m-dədir: nəzəri yer L/√2 = 7,07 m. Moment qL²/8-dən təxminən 3 dəfə kiçildi.`);
        }
        function change(user = true) { if (user) touched = true; solve(); checkLive(); show(); if (user) ctx.changed(); }

        // ── səhnə ──────────────────────────────────────────────────────
        stage.on("update", (dt, real) => { if (broken) broken.t += dt; const w = wantMag(); mag += (w - mag) * Math.min(1, real * 7); });
        stage.on("background", g => {
            D.base(g, stage.W, stage.H); const c = st.scheme, y0 = G.Y + beamH(st.h) / 2;
            if (c === "simple") D.pin(g, px(0), y0); else { D.wall(g, px(0), -1); if (c === "fixed") D.wall(g, px(L), 1); }
        });
        stage.add({z: 10, inert: true, draw(g) {
            D.beam(g, sec, mat.color, yv, x => (broken ? 0 : r.M(x) * 1e6 / sec.W / mat.allow), broken?.x);
            if (broken) { draw.tag(g, "Tir qırıldı", px(broken.x), G.Y - 66, {bg: "#991b1b", color: "#fff", size: 18}); }
            else { const y0 = G.Y + beamH(st.h) / 2; if (st.scheme === "simple") { D.react(g, px(0), y0, r.RA, "A"); D.react(g, px(st.xb) - (st.xb > 9 ? 210 : 0), y0, r.RB, "B"); } else { D.react(g, px(0), y0 - 8, r.RA, "A"); if (st.scheme === "fixed") D.react(g, px(L) - 200, y0 - 8, r.RB, "B"); } }
            const m = Math.round(mag); if (!broken) draw.tag(g, sigma > mat.yield && !broken ? "Material axır: əyilmə geri qayıtmır!" : m > 1 ? `çökmə ×${m} böyüdülüb` : "çökmə həqiqi miqyasda", 455, 330, sigma > mat.yield ? {bg: "#b45309", color: "#fff", size: 15} : {bg: "rgba(255,253,246,.92)", color: "#4a3a1e", size: 14});
        }});
        stage.add({z: 5, inert: true, draw(g) {
            const V = Math.max(1, Math.abs(r.Vmax)), M = Math.max(1, r.Mmax); kv = G.VH / V; km = G.MH / M;
            D.diagram(g, r.X.filter(x => x < L), r.V, G.VY, kv, -1, D.INK.v, "Q", "kN", [{x: r.X.find(x => Math.abs(r.V(x) - r.Vmax) < 1e-6) ?? 0, v: r.Vmax}].filter(p => Math.abs(p.v) > 0.05));
            D.diagram(g, r.X, r.M, G.MY, km, 1, D.INK.m, "M", "kN·m", [{x: r.xpos, v: r.Mpos}, {x: r.xneg, v: r.Mneg}].filter(p => Math.abs(p.v) > 0.03 * M));
            const at = r.M(st.cut), s = -at * 1e6 / sec.W; D.sectionView(g, sec, mat.color, s, mat.allow, B.shear(r.V(Math.min(st.cut, L - 1e-6)), sec));
            const mass = B.massPerMetre(sec, mat); D.gauges(g, [{name: "Gərginlik σmax", k: sigma / mat.allow, text: `${fmt(sigma, 0)} / ${mat.allow} MPa`}, {name: "Çökmə", k: Math.abs(r.sagMax) / B.DESIGN.sag, text: `${fmt(Math.abs(r.sagMax) * 1000, 1)} / 40 mm`}, {name: "Kütlə", k: mass / B.DESIGN.mass, text: `${fmt(mass, 1)} / ${B.DESIGN.mass} kq/m`}]);
            D.text(g, `Q(x) = ${neg(fmt(r.V(Math.min(st.cut, L - 1e-6)), 1))} kN`, 906, 640, 18, D.INK.v, "left", 800); D.text(g, `M(x) = ${neg(fmt(at, 1))} kN·m`, 906, 670, 18, D.INK.m, "left", 800); D.text(g, "kəsik xəttinin durduğu yerdə", 906, 693, 14, D.INK.dim, "left", 600);
        }});
        const slide = (get, set, snap = 0.05) => p => { const off = toX(p.x) - get(); ctx.hint(""); return {move(q) { set(Math.round((toX(q.x) - off) / snap) * snap); change(); }, up() { change(); }}; };
        const put = (k, v) => { st[k] = fx.clamp(v, ...RANGE[k]); c[k]?.set(st[k]); };
        stage.add({z: 12, cursor: "ew-resize", hit: p => st.scheme === "simple" && Math.abs(p.x - px(st.xb)) < 36 && p.y > G.Y + 8 && p.y < G.FLOOR + 14, onPointerDown: slide(() => st.xb, v => put("xb", v)), draw(g, _s, o) { if (st.scheme === "simple") D.roller(g, px(st.xb), G.Y + beamH(st.h) / 2, o.hovered); }});
        stage.add({z: 20, cursor: "grab", mode: "", hit(p) { if (!st.q) return false; const hh = 12 + st.q * 1.1, near = k => Math.hypot(p.x - px(st[k]), p.y - (top(st[k]) - hh - 12)) < 24; this.mode = near("a") ? "a" : near("b") ? "b" : p.x > px(st.a) && p.x < px(st.b) && p.y > top(toX(p.x)) - hh - 6 && p.y < top(toX(p.x)) + 4 ? "ab" : ""; return !!this.mode; },
            onPointerDown(p) { const m = this.mode, a0 = st.a, b0 = st.b, x0 = toX(p.x); ctx.hint(""); return {move(q) { const d = Math.round((toX(q.x) - x0) / 0.1) * 0.1; if (m === "a") put("a", Math.min(a0 + d, st.b - 0.5)); else if (m === "b") put("b", Math.max(b0 + d, st.a + 0.5)); else { const s = fx.clamp(d, -a0, L - b0); put("a", a0 + s); put("b", b0 + s); } change(); }, up() { change(); }}; },
            draw(g, _s, o) { if (st.q) D.sand(g, st.a, st.b, st.q, top, o.hovered); }});
        for (const [Pk, xk, name] of [["P1", "x1", "P₁"], ["P2", "x2", "P₂"]]) stage.add({z: 30, cursor: "grab", hit: p => st[Pk] > 0 && Math.abs(p.x - px(st[xk])) < 44 && p.y > top(st[xk]) - 80 && p.y < top(st[xk]) + 6, onPointerDown: slide(() => st[xk], v => put(xk, v)), draw(g, _s, o) { if (st[Pk] > 0) D.weight(g, px(st[xk]), top(st[xk]), st[Pk], name, o.hovered || o.dragging); }});
        stage.add({z: 40, cursor: "ew-resize", hit: p => Math.abs(p.x - px(st.cut)) < 50 && p.y > G.KNOB - 28 || (Math.abs(p.x - px(st.cut)) < 20 && p.y > G.BP), onPointerDown: slide(() => st.cut, v => put("cut", v), 0.05), draw(g, _s, o) { D.cut(g, st.cut, yv(st.cut), {v: r.V(Math.min(st.cut, L - 1e-6)), m: r.M(st.cut)}, o.hovered, kv, km); }});

        // ── panel ──────────────────────────────────────────────────────
        const c = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "RA", label: "Reaksiya A", unit: "kN", digits: 1, color: "#15803d"}, {id: "RB", label: "Reaksiya B", unit: "kN", digits: 1, color: "#15803d"}, {id: "M", label: "Ən böyük |M|", unit: "kN·m", digits: 1, color: "#d97706"}, {id: "s", label: "σmax", unit: "MPa", digits: 0, color: "#dc2626"}, {id: "f", label: "Ən böyük çökmə", unit: "mm", digits: 1, color: "#2563eb"}, {id: "n", label: "Ehtiyat (axmaya görə)", digits: 2}, {id: "cq", label: "Kəsikdə Q", unit: "kN", digits: 1}, {id: "cm", label: "Kəsikdə M", unit: "kN·m", digits: 1}]);
        const S = ctx.side, sl = (sec0, k, label, unit, step, digits) => { c[k] = sec0.slider({label, min: RANGE[k][0], max: RANGE[k][1], step, value: st[k], unit, digits, onInput: v => { if (k === "a") v = Math.min(v, st.b - 0.5); if (k === "b") v = Math.max(v, st.a + 0.5); put(k, v); change(); }}); };
        const s1 = S.section("Dayaqlar və kəsik xətti"); c.scheme = s1.chips({label: "Sxem", options: Object.entries(B.SCHEMES).map(([value, label]) => ({value, label})), value: st.scheme, onChange: v => { st.scheme = v; mend(); change(); }}); sl(s1, "xb", "B dayağının yeri", "m", 0.01, 2); sl(s1, "cut", "Kəsik xətti x", "m", 0.05, 2);
        s1.button({label: "Jurnala yaz", kind: "primary", onClick: write});
        const s2 = S.section("Yüklər"); sl(s2, "P1", "Yük P₁", "kN", 1, 0); sl(s2, "x1", "P₁-in yeri", "m", 0.05, 2); sl(s2, "P2", "Yük P₂", "kN", 1, 0); sl(s2, "x2", "P₂-nin yeri", "m", 0.05, 2); sl(s2, "q", "Yayılmış yük q", "kN/m", 1, 0); sl(s2, "a", "q-nün başlanğıcı", "m", 0.1, 1); sl(s2, "b", "q-nün sonu", "m", 0.1, 1);
        const s3 = S.section("En kəsik və material"); c.shape = s3.chips({label: "Forma", options: Object.entries(B.SHAPES).map(([value, label]) => ({value, label})), value: st.shape, onChange: v => { st.shape = v; change(); }}); sl(s3, "h", "Hündürlük h", "mm", 10, 0); c.mat = s3.chips({label: "Material", options: Object.entries(B.MATERIALS).map(([value, m]) => ({value, label: m.name, color: m.color})), value: st.mat, onChange: v => { st.mat = v; mend(); change(); }});
        const mendBtn = s3.button({label: "Tiri təzələ", onClick: () => { mend(); change(); }});
        const s4 = S.section("Layihə"); s4.note("Tapşırıq: iki dayaqlı 10 m-lik tir, ortada 30 kN və bütün uzunluqda 8 kN/m."); s4.button({label: "Layihə yükünü qoy", onClick: designLoad}); s4.button({label: "Layihəni yoxla", kind: "primary", onClick: designCheck});
        S.section("Necə işləyir").note("Tir nazik və elastik sayılır (Eyler–Bernulli): EI·y″ = M. Öz çəkisi nəzərə alınmır. M epürü dartılan lif tərəfində çəkilir: müsbət moment aşağıda. Qırmızı lif dartılır, mavi sıxılır. σ = M/W, çökmə 1/(EI) ilə mütənasibdir; düzbucaqlıda en h/2-dir, ona görə h iki dəfə artanda I 16 dəfə böyüyür. En sabit qalsaydı, 8 dəfə olardı.");
        const chart = ctx.bottom.chart({title: "Jurnal: hündürlük və çökmə", x: {label: "h, mm", min: 0, max: 500}, y: {label: "çökmə, mm", min: 0}, series: [{id: "p", color: "#2563eb", type: "dots"}]});
        const line = ctx.bottom.chart({title: "P₁ tirin üstündə gəzəndə |M|max", x: {label: "P₁-in yeri, m", min: 0, max: 10}, y: {label: "kN·m", min: 0}, series: [{id: "env", color: "#d97706"}, {id: "now", color: "#dc2626", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Sxem", "Yük", "En kəsik", "|M|max, kN·m", "σmax, MPa", "Çökmə, mm", "kq/m", "Kəsik x: M"]});
        function show() {
            read.set("RA", neg(fmt(r.RA, 1)) + " kN"); read.set("RB", st.scheme === "cantilever" ? "—" : neg(fmt(r.RB, 1)) + " kN"); read.set("M", r.Mmax); read.set("s", sigma); read.set("f", Math.abs(r.sagMax) * 1000); read.set("n", sigma > 0.1 ? mat.yield / sigma : "—"); read.set("cq", neg(fmt(r.V(Math.min(st.cut, L - 1e-6)), 1)) + " kN"); read.set("cm", neg(fmt(r.M(st.cut), 1)) + " kN·m");
            c.xb.disable(st.scheme !== "simple"); mendBtn.disable(!broken);
            const env = []; for (let i = 0; i <= 40; i++) { const x = L * i / 40; env.push([x, B.solve({scheme: st.scheme, xb: st.xb, points: [{P: st.P1, x}, {P: st.P2, x: st.x2}], spread: [{q: st.q, a: st.a, b: st.b}], E: mat.E, I: sec.I}).Mmax]); } line.set("env", env); line.set("now", [[st.x1, r.Mmax]]);
        }
        function mend() { broken = null; ctx.hint(""); }
        function loadText() { const t = []; if (st.P1) t.push(`P₁ ${st.P1} kN, ${fmt(st.x1, 2)} m`); if (st.P2) t.push(`P₂ ${st.P2} kN, ${fmt(st.x2, 2)} m`); if (st.q) t.push(`q ${st.q} kN/m, ${fmt(st.a, 1)}–${fmt(st.b, 1)} m`); return t.join("; ") || "yük yoxdur"; }
        const addRow = o => table.add([o.n, B.SCHEMES[o.scheme] + (o.scheme === "simple" ? ` (B: ${fmt(o.xb, 2)} m)` : ""), o.load, o.sec, fmt(o.M, 1), fmt(o.s, 0), fmt(o.f, 2), fmt(o.m, 1), `${fmt(o.cut, 2)} m: ${neg(fmt(o.Mc, 1))}`]);
        function write() {
            if (broken) return ctx.toast("Qırıq tiri ölçmək olmaz: əvvəl təzələyin.", {kind: "warn"}); if (r.Mmax < 0.1) return ctx.toast("Tirə yük qoyun.", {kind: "warn"});
            const o = {n: (log.at(-1)?.n || 0) + 1, scheme: st.scheme, xb: st.xb, load: loadText(), sec: `${B.SHAPES[st.shape]} ${st.h} mm, ${mat.name.toLowerCase()}`, shape: st.shape, mat: st.mat, h: st.h, M: r.Mmax, s: sigma, f: Math.abs(r.sagMax) * 1000, m: B.massPerMetre(sec, mat), cut: st.cut, Mc: r.M(st.cut)};
            log.push(o); if (log.length > 40) log.shift(); addRow(o); chart.add("p", o.h, o.f, 40); ctx.sound?.play("tick");
            if (Math.abs(o.Mc) >= 0.985 * r.Mmax && (!st.P1 || Math.abs(st.x1 - 5) > 0.3)) win("moment", `Ən böyük moment x = ${fmt(st.cut, 2)} m-dədir. Orada Q işarəsini dəyişir${st.scheme === "simple" ? "" : " və ya bərkidilmiş uc var"}.`);
            const same = log.filter(q => q.load === o.load && q.sec === o.sec), by = s => same.filter(q => q.scheme === s && (s !== "simple" || q.xb >= 9.99)).at(-1); if (by("simple") && by("cantilever") && by("fixed")) win("schemes", `|M|max: konsol ${fmt(by("cantilever").M, 0)}, iki dayaq ${fmt(by("simple").M, 0)}, bərkidilmiş ${fmt(by("fixed").M, 0)} kN·m.`);
            const pair = log.filter(q => q.load === o.load && q.scheme === o.scheme && Math.abs(q.xb - o.xb) < 0.01 && q.shape === o.shape && q.mat === o.mat).find(q => Math.abs(Math.max(q.h, o.h) / Math.min(q.h, o.h) - 2) < 0.02); if (pair) win("stiffness", `Hündürlük 2 dəfə, çökmə ${fmt(Math.max(pair.f, o.f) / Math.min(pair.f, o.f), 1)} dəfə dəyişdi (en də h/2 olduğu üçün I h⁴ ilə artır).`);
            if (log.length === 1) ctx.hint("Yazıldı. İndi yükü və ya sxemi dəyişib yenidən yazın."); ctx.changed();
        }
        function designLoad() { mend(); st.scheme = "simple"; c.scheme.set("simple"); for (const [k, v] of [["xb", 10], ["P1", B.DESIGN.P], ["x1", 5], ["P2", 0], ["a", 0], ["b", 10], ["q", B.DESIGN.q]]) put(k, v); change(); ctx.toast("Layihə yükü qoyuldu. İndi forma, hündürlük və materialı seçin."); }
        function designCheck() {
            if (st.scheme !== "simple" || st.xb < 9.99 || st.P1 !== B.DESIGN.P || Math.abs(st.x1 - 5) > 0.01 || st.P2 || st.q !== B.DESIGN.q || st.a > 0.01 || st.b < 9.99) return ctx.toast("Əvvəlcə «Layihə yükünü qoy» düyməsini basın.", {kind: "warn"});
            if (broken) return ctx.toast("Tir qırılıb: kəsiyi böyüdün və ya «Tiri təzələ» düyməsini basın.", {kind: "warn"});
            const v = B.judge(r, sec, mat); if (v.ok) return win("design", `Qəbul olundu: ${B.SHAPES[st.shape].toLowerCase()}, h = ${st.h} mm, ${fmt(v.mass, 1)} kq/m. Material neytral oxdan uzaqda işləyir.`);
            const T = {stress: `gərginlik ${fmt(v.sigma, 0)} MPa, buraxılan ${mat.allow} MPa`, sag: `çökmə ${fmt(Math.abs(r.sagMax) * 1000, 0)} mm, hədd 40 mm`, mass: `kütlə ${fmt(v.mass, 0)} kq/m, hədd 75 kq/m`}; ctx.sound?.play("error"); ctx.toast(`Alınmadı: ${v.bad.map(k => T[k]).join("; ")}.`, {kind: "warn"});
        }
        solve(); mag = wantMag(); for (const o of log) { addRow(o); chart.add("p", o.h, o.f, 40); } show();
        if (!ctx.saved) ctx.hint("Qırmızı yükü tutub tirin üstündə gəzdirin: aşağıdakı epürlər dərhal dəyişir.");
        return {
            save: () => ({...st, log}),
            reset() { Object.assign(st, DEF); for (const k in c) c[k].set(st[k]); log = []; table.clear(); chart.clear(); mend(); touched = false; change(false); },
            destroy() { dust.clear(); },
        };
    },
};
