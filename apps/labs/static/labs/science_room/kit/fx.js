// Effektlər: yumşaltma funksiyaları, hissəcik sistemi (qabarcıq, köpük, tüstü, qığılcım,
// damcı, qırıntı), rəng köməkçiləri. Hissəcik sistemi səhnə obyekti kimi əlavə olunur.

export const ease = {
    linear: t => t,
    inQuad: t => t * t,
    outQuad: t => 1 - (1 - t) * (1 - t),
    outCubic: t => 1 - Math.pow(1 - t, 3),
    inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outBack: t => { const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
    outElastic: t => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);

export function hexToRgb(hex) {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.replace(/./g, c => c + c) : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex([r, g, b]) {
    return "#" + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
}
export function mix(a, b, t) {
    const x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex(x.map((v, i) => lerp(v, y[i], clamp(t, 0, 1))));
}
export function rgba(hex, alpha) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r},${g},${b},${alpha})`;
}

/** Dalğa uzunluğu (nm) → görünən rəng (hex). 380–780 nm xaricində boz-bənövşəyi/tünd qırmızı. */
export function wavelengthToHex(nm) {
    let r = 0, g = 0, b = 0;
    if (nm < 380) return "#7c5cc4";
    if (nm < 440) { r = -(nm - 440) / 60; b = 1; }
    else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
    else if (nm < 510) { g = 1; b = -(nm - 510) / 20; }
    else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
    else if (nm < 645) { r = 1; g = -(nm - 645) / 65; }
    else if (nm <= 780) { r = 1; }
    else return "#7a1f1f";
    let f = 1;
    if (nm < 420) f = 0.3 + 0.7 * (nm - 380) / 40;
    else if (nm > 700) f = 0.3 + 0.7 * (780 - nm) / 80;
    return rgbToHex([r, g, b].map(c => 255 * Math.pow(c * f, 0.8)));
}

/**
 * Hissəcik sistemi. emit({...}) parametrləri:
 *   x, y, count, kind ("bubble"|"foam"|"smoke"|"spark"|"drop"|"shard"|"dot"),
 *   vx, vy, spread (bucaq səpələnməsi, radian), speed, life, size, color, gravity, drag,
 *   ceil (qabarcığın partladığı y), floor (yerə düşmə y), wobble, fade
 */
export function createParticles({z = 50} = {}) {
    const list = [];
    const system = {
        z, list, max: 1400,
        emit(o) {
            const n = o.count ?? 1;
            for (let i = 0; i < n && list.length < system.max; i++) {
                const angle = (o.angle ?? -Math.PI / 2) + (Math.random() - 0.5) * (o.spread ?? 0.6);
                const speed = (o.speed ?? 0) * rand(0.6, 1.2);
                list.push({
                    kind: o.kind || "dot",
                    x: o.x + rand(-(o.jitter ?? 0), o.jitter ?? 0),
                    y: o.y + rand(-(o.jitterY ?? 0), o.jitterY ?? 0),
                    vx: (o.vx ?? 0) + Math.cos(angle) * speed,
                    vy: (o.vy ?? 0) + Math.sin(angle) * speed,
                    life: (o.life ?? 1.5) * rand(0.7, 1.15), age: 0,
                    size: (o.size ?? 4) * rand(0.6, 1.3),
                    grow: o.grow ?? 0,
                    color: o.color || "#ffffff",
                    gravity: o.gravity ?? 0,
                    drag: o.drag ?? 0,
                    ceil: o.ceil, floor: o.floor, left: o.left, right: o.right,
                    wobble: o.wobble ?? 0, phase: Math.random() * 6.28,
                    rot: Math.random() * 6.28, vr: rand(-6, 6),
                    alpha: o.alpha ?? 1,
                    onPop: o.onPop,
                });
            }
        },
        update(dt) {
            if (!dt) return;
            for (let i = list.length - 1; i >= 0; i--) {
                const p = list[i];
                p.age += dt;
                p.vy += p.gravity * dt;
                const k = 1 - Math.min(1, p.drag * dt);
                p.vx *= k; p.vy *= k;
                p.x += (p.vx + (p.wobble ? Math.sin(p.age * 9 + p.phase) * p.wobble : 0)) * dt;
                p.y += p.vy * dt;
                p.size += p.grow * dt;
                p.rot += p.vr * dt;
                if (p.left != null && p.x < p.left) { p.x = p.left; p.vx = Math.abs(p.vx) * 0.4; }
                if (p.right != null && p.x > p.right) { p.x = p.right; p.vx = -Math.abs(p.vx) * 0.4; }
                if (p.floor != null && p.y > p.floor) {
                    p.y = p.floor;
                    if (p.kind === "shard" || p.kind === "drop") { p.vy *= -0.25; p.vx *= 0.6; p.vr *= 0.5; }
                    else p.vy = 0;
                }
                let dead = p.age >= p.life;
                const ceil = typeof p.ceil === "function" ? p.ceil(p.x) : p.ceil;
                if (ceil != null && p.y <= ceil) { dead = true; p.onPop?.(p); }
                if (dead) list.splice(i, 1);
            }
        },
        draw(g) {
            for (const p of list) {
                const t = p.age / p.life;
                const fade = p.kind === "bubble" ? 1 : Math.min(1, (1 - t) * 1.6);
                g.globalAlpha = Math.max(0, p.alpha * fade);
                switch (p.kind) {
                    case "bubble":
                        g.beginPath(); g.arc(p.x, p.y, p.size, 0, 6.283);
                        g.fillStyle = "rgba(255,255,255,.28)"; g.fill();
                        g.lineWidth = 1.2; g.strokeStyle = "rgba(255,255,255,.85)"; g.stroke();
                        g.beginPath(); g.arc(p.x - p.size * 0.35, p.y - p.size * 0.35, p.size * 0.28, 0, 6.283);
                        g.fillStyle = "rgba(255,255,255,.9)"; g.fill();
                        break;
                    case "foam":
                        g.beginPath(); g.arc(p.x, p.y, p.size, 0, 6.283);
                        g.fillStyle = p.color; g.fill();
                        g.lineWidth = 1; g.strokeStyle = "rgba(0,0,0,.06)"; g.stroke();
                        break;
                    case "smoke": {
                        const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
                        grad.addColorStop(0, p.color); grad.addColorStop(1, "rgba(255,255,255,0)");
                        g.fillStyle = grad; g.beginPath(); g.arc(p.x, p.y, p.size, 0, 6.283); g.fill();
                        break;
                    }
                    case "spark":
                        g.globalCompositeOperation = "lighter";
                        g.strokeStyle = p.color; g.lineWidth = p.size * 0.6; g.lineCap = "round";
                        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); g.stroke();
                        g.globalCompositeOperation = "source-over";
                        break;
                    case "shard":
                        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
                        g.fillStyle = p.color; g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1;
                        g.beginPath(); g.moveTo(-p.size, -p.size * 0.4); g.lineTo(p.size * 0.8, -p.size * 0.6); g.lineTo(p.size * 0.2, p.size); g.closePath();
                        g.fill(); g.stroke(); g.restore();
                        break;
                    case "drop":
                        g.fillStyle = p.color;
                        g.beginPath(); g.ellipse(p.x, p.y, p.size * 0.75, p.size, 0, 0, 6.283); g.fill();
                        break;
                    default:
                        g.fillStyle = p.color;
                        g.beginPath(); g.arc(p.x, p.y, p.size, 0, 6.283); g.fill();
                }
            }
            g.globalAlpha = 1;
        },
        clear() { list.length = 0; },
        get count() { return list.length; },
    };
    return system;
}
