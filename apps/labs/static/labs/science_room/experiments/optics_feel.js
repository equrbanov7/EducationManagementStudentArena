// İşığın sınması — «hiss» qatı: şüalar boyunca axan «fotonlar», ekranda (masanın kənarında) parıltı,
// dispersiyada göy qurşağı sayrışması, tam daxili qayıdışın başlanğıcında səthdə parıltı + çıqqıltı,
// cisim masaya qoyulanda / transportir yapışanda klik, lazer dəstəyində tutma halqası.
// Axın fizikidir: nöqtələrin sürəti v = c/n (şüşədə yavaşıyır), aralarındakı məsafə λ/n kimi qısalır,
// tezlik isə dəyişmir — sərhəddən saniyədə eyni sayda nöqtə keçir (optik yol fazanı saxlayır).
import {geom, toWorld, nOf} from "./optics_trace.js";

const V0 = 300;          // piksel/s — vakuumdakı c-nin ekran miqyası
const GAP0 = 48;         // piksel — vakuumda qonşu nöqtələr arasındakı məsafə
const DEG = Math.PI / 180;
const armed = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true);

export function createFeel(ctx, st) {
    const {stage, kit} = ctx;
    const {fx, draw} = kit;
    const P = stage.add(fx.createParticles({z: 32}));
    P.max = 200;
    const play = (name, o) => { if (armed()) ctx.sound?.play(name, o); };
    const now = () => performance.now() / 1000;
    let prevTir = null, lastTir = 0, lastDetent = 0, lastRot = null, touched = !!ctx.saved;

    stage.on("update", () => { if (stage.dragging) touched = true; });
    stage.add({
        z: 47,
        draw(g) {
            if (st.view.labels && st.view.flow) {
                const el = st.elements.find(e => e.id === st.sel);
                if (el && el.type !== "mirror" && st.dragging !== el) {
                    const b = geom(el).box, [x, y] = toWorld(el, (b[0] + b[2]) / 2, b[3] - 16), n = nOf(el.mat, st.laser.nm);
                    draw.tag(g, `v = c/n = ${kit.fmt(1 / n, 2)}·c`, x, y, {size: 11, bg: "rgba(15,23,42,.72)", color: "#a5f3fc", border: "rgba(103,232,249,.35)"});
                }
            }
            if (touched) return;
            const [hx, hy] = toWorld(st.laser, -112, 0), k = (now() * 0.8) % 1;
            g.strokeStyle = `rgba(96,165,250,${0.95 * (1 - k)})`; g.lineWidth = 3;
            g.beginPath(); g.arc(hx, hy, 13 + 18 * k, 0, 6.283); g.stroke();
        },
    });

    return {
        /** Şüalar boyunca axan nöqtələr (s.n — mühitin sındırma əmsalı, s.opl — mənbədən optik yol). */
        flow(g, res, white) {
            const t = stage.time, period = GAP0 / V0;
            g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineWidth = white ? 2.6 : 4;
            for (const s of res.segs) {
                if (s.I < 0.2 || !s.n) continue;
                const gap = GAP0 / s.n, ph = (((t - s.opl / V0) % period) + period) % period;
                const col = s.color || fx.wavelengthToHex(s.nm);
                g.strokeStyle = fx.rgba(white ? col : fx.mix(col, "#ffffff", 0.55), Math.min(1, 0.3 + s.I) * (white ? 0.3 : 1));
                g.setLineDash([0.1, gap - 0.1]); g.lineDashOffset = -(V0 / s.n) * ph;
                g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke();
            }
            g.setLineDash([]); g.restore();
        },
        /** Şüanın masanın kənarına (ekrana) düşdüyü yerdə parıltı; ağ işıq ayrılanda rəngli sayrışma. */
        bloom(g, res, white, spread) {
            const t = stage.time;
            g.save(); g.globalCompositeOperation = "lighter";
            for (const s of res.segs) {
                if (!s.edge || s.I < 0.08) continue;
                const col = s.color || fx.wavelengthToHex(s.nm), a = Math.min(1, s.I) * (white ? 0.2 : 0.85);
                const r = (white ? 7 + 7 * s.I : 12 + 22 * s.I) * (1 + 0.07 * Math.sin(t * 7 + s.nm));
                const gr = g.createRadialGradient(s.x2, s.y2, 0, s.x2, s.y2, r);
                gr.addColorStop(0, fx.rgba(fx.mix(col, "#ffffff", 0.5), a)); gr.addColorStop(0.35, fx.rgba(col, a * 0.5)); gr.addColorStop(1, fx.rgba(col, 0));
                g.fillStyle = gr; g.beginPath(); g.arc(s.x2, s.y2, r, 0, 6.283); g.fill();
                const tw = Math.sin(t * 8 + s.nm * 0.61);
                if (white && spread && s.I > 0.3 && tw > 0.5) {           // dispersiya: sayrışan ulduzcuq
                    const q = 3 + 9 * (tw - 0.5) * 2, dx = s.x2 - s.x1, dy = s.y2 - s.y1, L = Math.hypot(dx, dy) || 1;
                    const x = s.x2 - dx / L * 5, y = s.y2 - dy / L * 5;
                    g.strokeStyle = fx.rgba(fx.mix(col, "#ffffff", 0.4), 0.9); g.lineWidth = 1.4;
                    g.beginPath(); g.moveTo(x - q, y); g.lineTo(x + q, y); g.moveTo(x, y - q); g.lineTo(x, y + q); g.stroke();
                }
            }
            g.restore();
        },
        /** Hər izləmədən sonra: tam daxili qayıdış yeni səthdə başlayıbsa — parıltı və çıqqıltı. */
        tir(events) {
            const cur = new Set();
            let fresh = null;
            for (const e of events) {
                if (!e.tir) continue;
                const key = e.el.id + ":" + e.si;
                cur.add(key);
                if (prevTir && !prevTir.has(key) && !fresh) fresh = e;
            }
            prevTir = cur;
            if (!fresh || now() - lastTir < 0.3) return;
            lastTir = now();
            P.emit({x: fresh.x, y: fresh.y, kind: "flash", size: 46, life: 0.3, color: "rgba(165,243,252,.95)"});
            P.emit({x: fresh.x, y: fresh.y, kind: "ring", size: 6, grow: 150, life: 0.4, color: "rgba(165,243,252,.85)"});
            play("tick", {volume: 0.7, pitch: 1.8});
        },
        /** Fırlatma dəstəyi: hər 5°-də yüngül çıqqıltı. */
        rotated(rot) {
            const step = Math.floor(rot / DEG / 5);
            if (step === lastRot || now() - lastDetent < 0.06) return;
            lastRot = step; lastDetent = now();
            play("tick", {volume: 0.3, pitch: 1.3});
        },
        sfx(kind) {
            if (kind === "place") play("click", {volume: 0.9, pitch: 0.8});
            else if (kind === "remove") play("drop", {volume: 0.6, pitch: 0.8});
            else if (kind === "snap") play("click", {volume: 0.8, pitch: 1.5});
            else play("click", {volume: 0.7, pitch: 1.1});
        },
        reset() { P.clear(); prevTir = null; touched = false; },
    };
}
