// Kimya · Reaksiya masası — görünən effektlər: buxar, natriumun alovu və qığılcımları,
// qabın partlaması (şüşə qırıntıları, maye sıçraması, sarsıntı), turşuya su töküləndə sıçrama,
// tıxac çıxarılanda qazın çıxması. Hamısı modelin vəziyyətindən (T, qaynama, sürət, təzyiq) asılıdır.
import {geom, heightFor, foamColor} from "./reactions_draw.js";
import {BENCH} from "./reactions_gear.js";

export function createFx(kit, particles, stage) {
    const {fx, draw} = kit;
    let flash = 0, flashAt = {x: 0, y: 0};
    const steamClock = new Map(), naPeak = new Map(), blasts = [];
    /** Açıq fonda da görünən partlayış: alov kürəsi (hot) + tünd zərbə halqası + narıncı qığılcımlar. */
    function blast(x, y, power, hot = true) {
        blasts.push({x, y, power, hot, t0: stage.time});
        if (hot) particles.emit({x, y, count: Math.round(18 * power), kind: "dot", color: "#f59e0b", angle: -Math.PI / 2, spread: 5, speed: 300 * power, gravity: 700, drag: 1.5, life: 0.6, size: 2.2, floor: BENCH + 6});
        particles.emit({x, y: y - 8, count: Math.round(7 * power), kind: "smoke", color: "rgba(105,105,112,.42)", angle: -Math.PI / 2, spread: 2.2, speed: 50 * power, size: 12 * power, grow: 26, life: 1.7, gravity: -30, drag: 0.8, jitter: 10});
    }

    function mouth(rec) {
        const o = rec.obj, d = rec.v.def;
        return {x: o.x, y: o.y - d.h, w: geom(d, draw).mouth};
    }
    function naPos(rec) {
        const gm = geom(rec.v.def, draw);
        return {x: rec.obj.x + rec.vis.na.x, y: rec.obj.y - heightFor(gm, rec.v.V) - 2};
    }
    const naPower = rec => {
        const r = rec.v.rxs.na_water;
        return r?.active ? r.rate * 368e3 : 0;
    };

    return {
        blast,
        frame(rec, dt) {
            if (!dt || rec.v.broken || rec.obj.lifted) return;
            const v = rec.v, m = mouth(rec);
            // buxar
            let rate = 0;
            if (!v.sealed && v.V > 0.05) rate = v.obs.boil > 0.01 ? 18 + v.obs.boil * 20 : v.T > 62 ? 1.2 + (v.T - 62) / 38 * 7 : v.T > 42 ? (v.T - 42) / 20 * 1.2 : 0;
            let c = (steamClock.get(rec) || 0) + rate * dt;
            while (c >= 1) {
                c -= 1;
                particles.emit({x: m.x + fx.rand(-m.w / 3, m.w / 3), y: m.y - 4, kind: "smoke", color: "rgba(244,247,250,.55)", vy: -fx.rand(28, 60), vx: fx.rand(-8, 8), size: 7, grow: 16, life: 1.7, drag: 0.4});
            }
            steamClock.set(rec, c);
            // qaynayan səthdə partlayan qabarcıqların sıçrantısı
            if (v.obs.boil > 0.06 && !v.sealed && Math.random() < dt * 9) {
                const gm = geom(v.def, draw);
                particles.emit({x: m.x + fx.rand(-m.w / 3, m.w / 3), y: rec.obj.y - heightFor(gm, v.V) - 1, kind: "drop", color: v.color.hex, angle: -Math.PI / 2, spread: 1.2, speed: 80, gravity: 520, life: 0.32, size: 1.5});
            }
            // natrium: qığılcım və alov; alovlanmış natrium tükənən anda partlayır («napop» qaytarılır)
            const pw = naPower(rec);
            if (pw > 450) naPeak.set(rec, true);
            else if (naPeak.get(rec) && !((v.s.Na || 0) > 1e-6)) { naPeak.delete(rec); this.naPop(rec); return "napop"; }
            if (pw > 0) {
                const p = naPos(rec);
                if (Math.random() < dt * 14) particles.emit({x: p.x, y: p.y - 2, kind: "bubble", size: 1.6, vy: -60, life: 0.3});
                if (pw > 450) {
                    particles.emit({x: p.x, y: p.y - 4, count: Math.random() < 0.5 ? 1 : 2, kind: "spark", color: "#ffcf4a", angle: -Math.PI / 2, spread: 2.2, speed: 160, gravity: 500, life: 0.45, size: 3});
                    if (Math.random() < dt * 6) particles.emit({x: p.x, y: p.y - 10, kind: "smoke", color: "rgba(236,236,230,.45)", vy: -40, size: 6, grow: 12, life: 1.4});
                    if (Math.random() < dt * 22) particles.emit({x: p.x + fx.rand(-3, 3), y: p.y - 8, kind: "flame", vy: -fx.rand(60, 120), size: 11 + Math.min(12, pw / 120), life: 0.28, color: "rgba(255,196,60,.6)"});
                }
            }
        },
        overlay(g, recs) {
            for (const rec of recs) {
                const pw = naPower(rec);
                if (pw <= 450 || rec.v.broken) continue;
                const p = naPos(rec), k = Math.min(1, (pw - 450) / 900), t = stage.time;
                const r = 7 + 7 * k, H = (26 + 30 * k) * (1 + 0.12 * Math.sin(t * 29)), sway = Math.sin(t * 13) * 3;
                const glow = g.createRadialGradient(p.x, p.y - H * 0.35, 1, p.x, p.y - H * 0.35, H);
                glow.addColorStop(0, "rgba(255,214,90,.45)"); glow.addColorStop(1, "rgba(255,170,40,0)");
                g.fillStyle = glow; g.fillRect(p.x - H, p.y - H * 1.4, H * 2, H * 1.5);
                const grad = g.createLinearGradient(0, p.y, 0, p.y - H);
                grad.addColorStop(0, "rgba(255,248,215,.98)"); grad.addColorStop(0.35, "rgba(255,196,40,.92)"); grad.addColorStop(1, "rgba(255,120,0,0)");
                g.fillStyle = grad;
                g.beginPath(); g.moveTo(p.x - r, p.y);
                g.quadraticCurveTo(p.x - r * 1.1, p.y - H * 0.45, p.x + sway, p.y - H);
                g.quadraticCurveTo(p.x + r * 1.1, p.y - H * 0.45, p.x + r, p.y);
                g.closePath(); g.fill();
            }
            for (let i = blasts.length - 1; i >= 0; i--) {
                const b = blasts[i], u = (stage.time - b.t0) / 0.45;
                if (u >= 1) { blasts.splice(i, 1); continue; }
                const R = (24 + 100 * b.power * fx.ease.outCubic(u)), a = Math.pow(1 - u, 1.4);
                if (b.hot) {
                    const gr = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, R);
                    gr.addColorStop(0, `rgba(255,250,215,${a})`); gr.addColorStop(0.35, `rgba(255,200,55,${a})`); gr.addColorStop(0.72, `rgba(238,105,20,${a * 0.75})`); gr.addColorStop(1, "rgba(220,80,10,0)");
                    g.fillStyle = gr; g.beginPath(); g.arc(b.x, b.y, R, 0, 6.283); g.fill();
                }
                g.strokeStyle = `rgba(70,60,50,${0.55 * a})`; g.lineWidth = 1 + 5 * (1 - u);
                g.beginPath(); g.arc(b.x, b.y, R * 1.3, 0, 6.283); g.stroke();
            }
            if (flash > 0) {
                flash = Math.max(0, flash - 0.04);
                const grad = g.createRadialGradient(flashAt.x, flashAt.y, 0, flashAt.x, flashAt.y, 260);
                grad.addColorStop(0, `rgba(255,255,240,${flash})`); grad.addColorStop(1, "rgba(255,255,240,0)");
                g.fillStyle = grad; g.fillRect(flashAt.x - 260, flashAt.y - 260, 520, 520);
            }
        },
        naPop(rec) {
            const p = naPos(rec);
            particles.emit({x: p.x, y: p.y - 6, count: 34, kind: "spark", color: "#ffd25e", spread: 6.28, speed: 260, gravity: 600, life: 0.6, size: 3});
            particles.emit({x: p.x, y: p.y - 6, count: 8, kind: "drop", color: rec.v.color.hex, angle: -Math.PI / 2, spread: 1.6, speed: 180, gravity: 900, life: 0.8, size: 2.5, floor: BENCH + 6});
            fx.explode(particles, {x: p.x, y: p.y - 6, power: 0.75, color: "#ffd25e", smoke: null, floor: BENCH + 6});
            blast(p.x, p.y - 6, 0.85);
            flash = 0.4; flashAt = p;
            stage.shake(8, 0.42);
        },
        burst(rec, spilled) {
            const o = rec.obj, d = rec.v.def, cy = o.y - d.h * 0.55;
            particles.emit({x: o.x, y: cy, count: 30, kind: "shard", color: "rgba(214,236,246,.9)", spread: 6.28, speed: 380, gravity: 1300, life: 2.4, size: d.type === "tube" ? 5 : 8, floor: BENCH + 8, drag: 0.3});
            particles.emit({x: o.x, y: cy, count: 46, kind: "drop", color: spilled.color, spread: 6.28, speed: 330, gravity: 1100, life: 1.3, size: 3.2, floor: BENCH + 8});
            if (spilled.foam > 1) particles.emit({x: o.x, y: cy, count: 26, kind: "foam", color: foamColor(rec.v, fx), spread: 6.28, speed: 240, gravity: 700, life: 1.8, size: 7, floor: BENCH + 6, drag: 0.5});
            particles.emit({x: o.x, y: o.y - d.h, count: 1, kind: "shard", color: "#8f3b2c", angle: -Math.PI / 2 + fx.rand(-0.4, 0.4), spread: 0.3, speed: 620, gravity: 1300, life: 2.2, size: 10, floor: BENCH + 6});
            particles.emit({x: o.x, y: cy, count: 10, kind: "smoke", color: "rgba(240,240,240,.6)", spread: 6.28, speed: 80, size: 12, grow: 30, life: 1.4});
            particles.emit({x: o.x, y: cy, kind: "ring", size: 10, grow: 520, life: 0.5, color: "rgba(120,140,155,.7)"});
            blast(o.x, cy, 1.5, false);
            flash = 0.55; flashAt = {x: o.x, y: cy};
            stage.shake(16, 0.7);
        },
        splatter(rec) {
            const m = mouth(rec), gm = geom(rec.v.def, draw), sy = rec.obj.y - heightFor(gm, rec.v.V);
            particles.emit({x: m.x, y: sy - 2, count: 22, kind: "drop", color: "#f1f5f9", angle: -Math.PI / 2, spread: 1.8, speed: 300, gravity: 1100, life: 1.1, size: 2.6, floor: BENCH + 6});
            particles.emit({x: m.x, y: m.y, count: 6, kind: "smoke", color: "rgba(244,247,250,.6)", vy: -50, size: 9, grow: 20, life: 1.3});
            stage.shake(3, 0.25);
        },
        whoosh(rec, P) {
            const m = mouth(rec);
            const n = Math.min(24, Math.round(4 + (P - 1) * 14));
            particles.emit({x: m.x, y: m.y - 6, count: n, kind: "smoke", color: "rgba(230,236,240,.55)", angle: -Math.PI / 2, spread: 1.2, speed: 60 + (P - 1) * 120, size: 6, grow: 18, life: 1.1});
            if (P > 1.4) stage.shake(3 + (P - 1.4) * 4, 0.25);
            if (P > 1.6) particles.emit({x: m.x, y: m.y - 14, count: 5, kind: "drop", color: "#e8eef2", angle: -Math.PI / 2, spread: 1, speed: 160 + P * 60, gravity: 700, life: 0.5, size: 1.6});
        },
    };
}
