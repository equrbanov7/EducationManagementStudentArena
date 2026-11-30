// Kimya · Reaksiya masası — yanan / közərən çöp sınağı (ayrılan qazı tanımaq).
// Model hər qabda hər qazın ayrılma sürətini verir (v.obs.gas, mol/s; tıxaclı qabda v.head, mol). Açıq qabın
// mayedən yuxarı boşluğu yaxşı qarışan həcm kimi götürülür:  dn/dt = r − (n/n₀)·Σr − n/τ,
//   n₀ = V(boşluq)/Vm — boşluğun tutduğu qaz; (n/n₀)·Σr — ayrılan qazın ağızdan sıxışdırıb çıxardığı qarışıq;
//   n/τ — hava ilə mübadilə (H₂ yüngüldür, tez çıxır; CO₂ havadan ağırdır, qabda qalır; dar boğaz ləngidir).
// Sınaq (həcm payı φ):  φ(H₂) ≥ 4 % (alışma həddi) → «pıq»: 2H₂ + O₂ → 2H₂O;
//   φ(O₂) ≥ 28 % → közərən çöp alovlanır, yanan çöpün alovu parlayır;  φ(O₂) < 15 % (CO₂ havanı sıxışdırıb) → sönür;
//   əks halda dəyişiklik yoxdur (adi hava, φ(O₂) = 21 %).
import {VM20} from "./reactions_data.js";
import {geom} from "./reactions_draw.js";
import {BENCH} from "./reactions_gear.js";

const IDS = ["H2", "O2", "CO2"], TAU = {H2: 3, O2: 14, CO2: 50}, NECK = {beaker: 1, tube: 2.2, flask: 3};
const REST = {x: 984, y: BENCH - 4}, LEN = 116;
const NOTE = {pop: ["PIQ! — H₂", "#ea580c"], puf: ["Puf! — H₂ yanır", "#2563eb"], out: ["Söndü — CO₂", "#475569"], o2: ["Alovlandı — O₂", "#d97706"], none: ["Dəyişiklik yoxdur", "#334155"]};

/** Qabın boşluğundakı qazların həcm payları: {H2, CO2, O2 (havadakı ilə birlikdə)}. */
export function gasFractions(rec) {
    const h = rec.gasHead;
    if (!h || !(h.cap > 0)) return {H2: 0, CO2: 0, O2: 0.21};
    const x = {H2: h.H2 / h.cap, CO2: h.CO2 / h.cap, O2: h.O2 / h.cap};
    return {H2: x.H2, CO2: x.CO2, O2: x.O2 + 0.21 * Math.max(0, 1 - x.H2 - x.CO2 - x.O2)};
}

function gasStep(rec, dt) {
    const v = rec.v, h = (rec.gasHead ??= {H2: 0, O2: 0, CO2: 0, cap: 0});
    if (v.broken) { h.H2 = h.O2 = h.CO2 = 0; return; }
    h.cap = Math.max(2, v.def.cap - v.V - v.foam * 0.5) / (VM20 * 1000) * 293.15 / (v.T + 273.15);
    if (v.sealed) {                     // tıxaclı qab: modelin öz qaz fazası
        let sum = 0;
        for (const x of Object.values(v.head)) sum += x;
        for (const id of IDS) h[id] = sum > 0 ? (v.head[id] || 0) / sum * h.cap : 0;
        return;
    }
    let R = v.obs.boil / 18, sum = 0;   // qaynayanda buxar da boşluğu yuyur
    for (const id of IDS) R += v.obs.gas[id] || 0;
    for (const id of IDS) {
        h[id] = (h[id] + (v.obs.gas[id] || 0) * dt) / (1 + (R / h.cap + 1 / (TAU[id] * NECK[v.def.type])) * dt);
        sum += h[id];
    }
    if (sum > h.cap) for (const id of IDS) h[id] *= h.cap / sum;
}

export function createSplint(ctx, lab, api) {      // api: {snd, blast(x, y, güc), log(rec, text), select(id)}
    const {stage, kit} = ctx, {fx, draw} = kit, fmt = kit.fmt, particles = lab.particles, snd = api.snd;
    const sp = {mode: "flame", lit: "flame", hand: null, at: null, dwell: 0, cool: 0, saidNone: false, flare: 0, relight: 0, auto: null, used: false, note: null, tip: {x: REST.x + 12, y: REST.y - LEN}};
    const said = {};
    lab.splint = sp;

    function mouthOf(rec) { return {x: rec.obj.x, y: rec.obj.y - rec.v.def.h, w: geom(rec.v.def, draw).mouth}; }
    function target(p) {
        for (const rec of lab.vessels) {
            if (rec.v.broken || rec.obj.lifted) continue;
            const m = mouthOf(rec);
            if (Math.abs(p.x - m.x) < m.w / 2 + 16 && p.y > m.y - 30 && p.y < m.y + 44) return rec;
        }
        return null;
    }
    function pose() {       // {tip, end}: yanan uc və tutacaq
        if (!sp.hand) return {tip: {x: REST.x + 12, y: REST.y - LEN}, end: {...REST}};
        const raw = {x: sp.hand.x - 24, y: sp.hand.y + 30};
        const m = sp.at && !sp.at.v.sealed ? mouthOf(sp.at) : null;
        const tip = m ? {x: m.x, y: m.y + 5} : raw;
        return {tip, end: {x: tip.x + 74, y: tip.y - 89}};
    }

    const obj = stage.add({
        kind: "splint", z: 29, cursor: "grab",
        get pourTo() { return sp.at && !sp.at.v.sealed ? sp.at : null; },
        get blocked() { return sp.at?.v.sealed ? sp.at : null; },
        hit(p) { return !sp.hand && Math.abs(p.x - (REST.x + 6 + (REST.y - p.y) * 0.05)) < 13 && p.y > REST.y - LEN - 22 && p.y < REST.y + 4; },
        draw(g, s, st) {
            const {tip, end} = pose();
            sp.tip = tip;
            if (!sp.hand) {     // dayaq
                g.fillStyle = "#8b5e3c"; draw.roundRect(g, REST.x - 17, BENCH - 15, 34, 15, 4); g.fill();
                g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(REST.x - 15, BENCH - 14, 30, 2);
                const busy = lab.vessels.some(r => !r.v.broken && Object.values(r.v.obs.gas).some(x => x > 2e-6));
                if (st.hovered || (busy && !sp.used)) draw.grabHalo(g, REST.x + 6, REST.y - 60, 30 + (st.hovered ? 0 : 3 * Math.sin(stage.time * 5)), !st.hovered);
                if (st.hovered) draw.tag(g, "Çöp sınağı · klik: yanan ⇄ közərən", REST.x - 6, REST.y - LEN - 44, {size: 11, bg: "rgba(15,23,42,.88)", color: "#f8fafc"});
            }
            g.lineCap = "round";
            g.strokeStyle = "#c9a36b"; g.lineWidth = 4.5; g.beginPath(); g.moveTo(end.x, end.y); g.lineTo(tip.x, tip.y); g.stroke();
            g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1.2; g.stroke();
            const cx = tip.x + (end.x - tip.x) * 0.13, cy = tip.y + (end.y - tip.y) * 0.13;
            g.strokeStyle = sp.lit === "out" ? "#2b211c" : "#4a2f22"; g.lineWidth = 4.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(tip.x, tip.y); g.stroke();
            drawFire(g, tip);
            if (sp.note) {
                const a = Math.min(1, sp.note.t * 1.2);
                draw.tag(g, sp.note.text, fx.clamp(sp.note.x, 110, 1090), sp.note.y - 34 - (2.4 - sp.note.t) * 9, {size: 14, bg: fx.rgba(sp.note.color, a), color: `rgba(255,255,255,${a})`, border: "rgba(0,0,0,0)"});
            }
        },
        onPointerDown(p) {
            if (sp.auto) return null;
            let moved = 0, last = p;
            sp.hand = {x: p.x + 24, y: p.y - 30}; sp.used = true;
            ctx.hint("Çöpün ucunu qabın ağzına gətirib saxlayın — alov qazı tanıdacaq.");
            return {
                move(q) { moved += Math.hypot(q.x - last.x, q.y - last.y); last = q; sp.hand = {x: q.x, y: q.y}; },
                up() {
                    release();
                    if (moved < 5) toggle();
                    ctx.hint("");
                },
            };
        },
    });
    void obj;
    function release() { sp.hand = null; sp.at = null; sp.auto = null; sp.dwell = 0; if (sp.lit !== sp.mode) sp.relight = 0.8; }
    function toggle() {
        sp.mode = sp.mode === "flame" ? "glow" : "flame";
        sp.lit = sp.mode; sp.flare = 0; sp.relight = 0;
        snd.play(sp.mode === "flame" ? "whoosh" : "hiss", {volume: 0.3, pitch: 2});
        ctx.toast(sp.mode === "flame" ? "Yanan çöp: H₂ «pıq» edir, CO₂-də sönür." : "Közərən çöp (alovu üfürülüb): O₂-də yenidən alovlanır.", {kind: "ok"});
    }

    function drawFire(g, tip) {
        const t = stage.time;
        if (sp.lit === "flame") {
            const H = (17 + 30 * sp.flare) * (1 + 0.13 * Math.sin(t * 27) + 0.07 * Math.sin(t * 41)), r = 4.5 + 5 * sp.flare, sway = Math.sin(t * 11) * 1.6;
            g.save(); g.globalCompositeOperation = "lighter";
            const gl = g.createRadialGradient(tip.x, tip.y - H * 0.4, 1, tip.x, tip.y - H * 0.4, H * 1.5);
            gl.addColorStop(0, `rgba(255,200,90,${0.35 + 0.4 * sp.flare})`); gl.addColorStop(1, "rgba(255,170,40,0)");
            g.fillStyle = gl; g.fillRect(tip.x - H * 1.5, tip.y - H * 2, H * 3, H * 3);
            g.restore();
            const gr = g.createLinearGradient(0, tip.y + 2, 0, tip.y - H);
            gr.addColorStop(0, "rgba(120,170,255,.9)"); gr.addColorStop(0.25, "rgba(255,246,200,.98)"); gr.addColorStop(0.6, "rgba(255,190,50,.92)"); gr.addColorStop(1, "rgba(255,110,0,0)");
            g.fillStyle = gr;
            g.beginPath(); g.moveTo(tip.x - r, tip.y + 1);
            g.quadraticCurveTo(tip.x - r * 1.2, tip.y - H * 0.45, tip.x + sway, tip.y - H);
            g.quadraticCurveTo(tip.x + r * 1.2, tip.y - H * 0.45, tip.x + r, tip.y + 1);
            g.closePath(); g.fill();
        } else if (sp.lit === "glow") {
            const k = 0.75 + 0.25 * Math.sin(t * 6);
            g.save(); g.globalCompositeOperation = "lighter";
            const gl = g.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, 13);
            gl.addColorStop(0, `rgba(255,150,60,${0.95 * k})`); gl.addColorStop(0.4, `rgba(255,70,20,${0.5 * k})`); gl.addColorStop(1, "rgba(255,60,10,0)");
            g.fillStyle = gl; g.fillRect(tip.x - 13, tip.y - 13, 26, 26);
            g.restore();
            g.fillStyle = "#ff8a3d"; g.beginPath(); g.arc(tip.x, tip.y, 2.4, 0, 6.283); g.fill();
        }
    }

    function fractionsText(fr) { return `φ(H₂) ≈ ${fmt(fr.H2 * 100, 0)} %, φ(O₂) ≈ ${fmt(fr.O2 * 100, 0)} %, φ(CO₂) ≈ ${fmt(fr.CO2 * 100, 0)} %`; }
    function report(rec, kind, text) {
        const [label, color] = NOTE[kind];
        sp.note = {text: label, color, x: sp.tip.x, y: sp.tip.y, t: 2.4};
        const key = rec.v.def.id + kind;
        if (said[key] && stage.time - said[key] < 8) return;
        said[key] = stage.time;
        api.log(rec, `Çöp sınağı (${sp.mode === "flame" ? "yanan" : "közərən"} çöp): ${text}`);
        ctx.toast(text, {kind: kind === "none" ? "warn" : "ok"});
        ctx.announce(text);
    }
    function test(rec) {
        const fr = gasFractions(rec), tip = sp.tip, h = rec.gasHead;
        if (fr.H2 >= 0.04) {
            // 4–75 % — partlayıcı qarışıq (ən güclü ~30 %-də); > 75 % — az hava: qabın ağzında sakit «puf» ilə yanır
            const rich = fr.H2 > 0.75, s = fr.H2 < 0.3 ? fx.lerp(0.35, 1, (fr.H2 - 0.04) / 0.26) : fx.clamp(fx.lerp(1, 0.3, (fr.H2 - 0.3) / 0.45), 0.3, 1);
            h.H2 = 0;                                   // boşluqdakı hidrogen yandı
            particles.emit({x: tip.x, y: tip.y - 4, kind: "flash", size: 46 + 80 * s, life: 0.22, color: "rgba(255,205,120,.9)"});
            particles.emit({x: tip.x, y: tip.y - 2, kind: "ring", size: 6, grow: 200 + 260 * s, life: 0.4, color: "rgba(255,255,255,.8)"});
            particles.emit({x: tip.x, y: tip.y - 6, count: Math.round(4 + 8 * s), kind: "flame", angle: -Math.PI / 2, spread: 1.8, speed: 120 + 160 * s, size: 14 + 14 * s, life: 0.32, color: rich ? "rgba(150,190,255,.75)" : "rgba(255,170,70,.8)", drag: 2});
            particles.emit({x: tip.x, y: tip.y - 4, count: Math.round(6 + 14 * s), kind: "spark", color: "#ffe2a0", angle: -Math.PI / 2, spread: 3.2, speed: 240, gravity: 500, life: 0.4, size: 2.5});
            if (!rich) api.blast(tip.x, tip.y - 6, 0.25 + 0.4 * s);
            stage.shake(2 + 5 * s, 0.22);
            if (rich) snd.play("whoosh", {volume: 0.6, pitch: 0.8});
            else { snd.play("pop", {volume: 1, pitch: 1.9 - 0.9 * s}); snd.play("crack", {volume: 0.25 + 0.4 * s, delay: 0.01}); }
            if (s > 0.7) snd.play("bang", {volume: 0.45, pitch: 1.6});
            if (sp.lit === "glow") { sp.lit = "flame"; sp.flare = 0.4; }
            sp.cool = 0.95;
            report(rec, rich ? "puf" : "pop", rich ? `«Puf!» — demək olar ki, təmiz hidrogen qabın ağzında sakit, solğun-göy alovla yandı (${fractionsText(fr)}): 2H₂ + O₂ → 2H₂O.`
                : `«Pıq!» — hidrogenlə havanın qarışığı partlayışla yandı (${fractionsText(fr)}): 2H₂ + O₂ → 2H₂O.`);
        } else if (fr.O2 < 0.15) {
            const was = sp.lit === "flame" ? "Alov" : "Közərmə";
            sp.lit = "out"; sp.flare = 0;
            particles.emit({x: tip.x, y: tip.y - 4, count: 7, kind: "smoke", color: "rgba(110,110,116,.4)", vy: -34, spread: 0.9, speed: 12, size: 7, grow: 13, life: 1.6});
            snd.play("hiss", {volume: 0.35, pitch: 1.5});
            report(rec, "out", `${was} söndü — qabı karbon qazı doldurub (${fractionsText(fr)}); CO₂ yanmanı saxlamır.`);
        } else if (fr.O2 >= 0.28 && sp.flare < 0.5) {
            const was = sp.lit;
            sp.lit = "flame"; sp.flare = 1; sp.cool = 2;
            particles.emit({x: tip.x, y: tip.y - 6, kind: "flash", size: 70, life: 0.3, color: "rgba(255,225,150,.85)"});
            particles.emit({x: tip.x, y: tip.y - 6, count: 10, kind: "spark", color: "#fff1c2", angle: -Math.PI / 2, spread: 2.4, speed: 160, gravity: 300, life: 0.45, size: 2.4});
            snd.play("whoosh", {volume: 0.7, pitch: 1.3});
            report(rec, "o2", `${was === "glow" ? "Közərən çöp yenidən alovlandı" : "Alov parlaqlaşdı"} — qabda oksigen çoxdur (${fractionsText(fr)}).`);
        } else if (!sp.saidNone && sp.dwell > 1 && sp.flare < 0.5) {
            sp.saidNone = true;
            report(rec, "none", fr.CO2 > 0.05 ? `Alov hələ yanır — karbon qazı yığılır, amma oksigen hələ kifayət edir (${fractionsText(fr)}). Bir az gözləyin: φ(O₂) 15 %-dən aşağı düşəndə sönəcək.` : fr.H2 > 0.005 ? `Dəyişiklik yoxdur — hidrogen var, amma alışma həddindən (4 %) azdır: geniş qabdan tez uçur (${fractionsText(fr)}). Dar sınaq şüşəsində yığıb yoxlayın.`
                : `Dəyişiklik yoxdur — qabın ağzında, demək olar ki, adi havadır (${fractionsText(fr)}).`);
        }
    }

    function frame(dt, real) {
        if (dt > 0) for (const rec of lab.vessels) gasStep(rec, dt);
        if (sp.note) { sp.note.t -= real; if (sp.note.t <= 0) sp.note = null; }
        sp.flare = Math.max(0, sp.flare - real * 0.8);
        sp.cool = Math.max(0, sp.cool - real);
        const a = sp.auto;
        if (a) {            // klaviatura: çöp özü qabın ağzına gedir, saxlayır, qayıdır
            a.t += real;
            const m = mouthOf(a.rec), k = fx.ease.inOutCubic(fx.clamp(a.t < 2.3 ? a.t / 0.55 : 1 - (a.t - 2.3) / 0.45, 0, 1));
            sp.hand = {x: fx.lerp(REST.x + 36, m.x + 24, k), y: fx.lerp(REST.y - LEN - 30, m.y - 25, k)};
            if (a.t > 2.75) release();
        }
        if (!sp.hand) {
            if (sp.lit !== sp.mode && (sp.relight -= real) <= 0) { sp.lit = sp.mode; sp.flare = 0; }
        } else {
            const t = a ? (a.t > 0.5 && a.t < 2.3 ? a.rec : null) : target({x: sp.hand.x - 24, y: sp.hand.y + 30});
            if (t !== sp.at) { sp.at = t; sp.dwell = 0; sp.saidNone = false; }
            if (t && dt > 0) {
                sp.dwell += dt;
                if (t.v.sealed) { if (!sp.saidNone) { sp.saidNone = true; ctx.toast("Qab tıxacla bağlıdır — çöpü salmaq üçün əvvəlcə tıxacı çıxarın.", {kind: "warn"}); } }
                else if (sp.dwell > 0.35 && sp.cool <= 0 && sp.lit !== "out") { api.select(t.v.def.id); test(t); }
                if (sp.lit === "flame" && !t.v.sealed && gasFractions(t).O2 >= 0.28) sp.flare = Math.max(sp.flare, 0.6);
            }
        }
        if (dt > 0 && sp.lit === "glow" && Math.random() < dt * 2.5) particles.emit({x: sp.tip.x, y: sp.tip.y - 3, kind: "smoke", color: "rgba(150,150,150,.28)", vy: -24, vx: fx.rand(-5, 5), size: 3, grow: 7, life: 1.1});
        if (dt > 0 && sp.lit === "flame" && sp.flare > 0.5 && Math.random() < dt * 14) particles.emit({x: sp.tip.x, y: sp.tip.y - 12, kind: "spark", color: "#fff1c2", angle: -Math.PI / 2, spread: 2, speed: 110, gravity: 200, life: 0.35, size: 2});
    }

    return {
        frame, state: sp, toggle,
        auto(rec) {
            if (sp.hand || sp.auto) return;
            if (rec.v.broken) { ctx.toast("Qab partlayıb — «Təmizlə» ilə yenisini götürün.", {kind: "warn"}); return; }
            sp.used = true; sp.auto = {rec, t: 0};
        },
        reset() { release(); sp.lit = sp.mode; sp.flare = 0; sp.note = null; for (const rec of lab.vessels) rec.gasHead = null; for (const k of Object.keys(said)) delete said[k]; },
    };
}
