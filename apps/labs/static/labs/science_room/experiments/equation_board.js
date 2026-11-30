// Kimya · Reaksiya konstruktoru — yazı lövhəsi. Tənlik iri, alt indekslərlə yazılır; əmsallar yazılandan
// (və ya 1-dən) düzgün qiymətə «sayaraq» keçir, altında hər elementin atom sayı sol = sağ yoxlanır.
import {formula} from "./equation_gear.js";

const CHALK = "#f4f1e6", COEF = "#ffd84d", BAD = "#ff9a8a", GOOD = "#9be7a8";

export function createBoard({kit, chem}) {
    const {draw, fx} = kit;
    const R = {x: 20, y: 62, w: 724, h: 90};
    const FAMILY = draw.FONT;
    let plan = null, anim = 1, error = null, pop = 0, mg = null;

    function tokens(size) {
        // → [{kind: "coef"|"formula"|"op"|"arrow", …}], hər biri eni ilə
        const g = mg, list = [];
        const n = plan.left.length, k = fx.ease.inOutCubic(fx.clamp((anim - 0.25) / 0.6, 0, 1));
        const productAlpha = plan.mode === "reagents" ? fx.clamp((anim - 0.08) / 0.3, 0, 1) : 1;
        mg.font = `600 ${Math.min(14, size * 0.44)}px ${FAMILY}`;
        const arrowW = Math.max(size * 1.9, plan.cond ? mg.measureText(plan.cond).width + size * 0.9 : 0);
        plan.species.forEach((s, i) => {
            if (i === n) list.push({kind: "arrow", w: arrowW});
            else if (i > 0) list.push({kind: "op", t: "+", w: size * 0.95, alpha: i > n ? productAlpha : 1});
            const from = plan.typed ? plan.typed[i] : 1, to = s.coef;
            const val = Math.round(from + (to - from) * k), moving = from !== to && anim < 1;
            if (val !== 1 || moving) {
                g.font = `800 ${size}px ${FAMILY}`;
                list.push({kind: "coef", t: String(val), w: g.measureText(String(val)).width + size * 0.08, ok: val === to, changed: from !== to, alpha: i >= n ? productAlpha : 1});
            }
            const text = s.f.text + (s.mark || "");
            list.push({kind: "formula", t: text, w: formula(g, text, 0, 0, size, CHALK, FAMILY, false), alpha: i >= n ? productAlpha : 1, i});
        });
        if (plan.none) list.push({kind: "arrow", w: size * 1.9, crossed: true}, {kind: "note", t: "reaksiya getmir", w: size * 6.6});
        if (plan.flameTest) list.push({kind: "note", t: " — alov sınağı", w: size * 6.2, soft: true});
        return list;
    }

    function tally() {
        // Göstərilən əmsallarla hər elementin atom sayı: [el, sol, sağ]
        const n = plan.left.length, k = fx.ease.inOutCubic(fx.clamp((anim - 0.25) / 0.6, 0, 1)), sum = {};
        plan.species.forEach((s, i) => {
            const from = plan.typed ? plan.typed[i] : 1, c = Math.round(from + (s.coef - from) * k);
            for (const [el, a] of Object.entries(s.f.atoms)) { sum[el] ??= [0, 0]; sum[el][i < n ? 0 : 1] += a * c; }
        });
        return Object.entries(sum).map(([el, [l, r]]) => [el, l, r]);
    }

    return {
        rect: R,
        setPlan(p, animate = true) { plan = p; error = null; anim = animate ? 0 : 1; pop = 0; },
        setError(text, message) { error = {text, message}; },
        get settled() { return anim >= 1; },
        update(dt) {
            if (!plan || anim >= 1) { pop = Math.max(0, pop - dt * 2); return false; }
            anim = Math.min(1, anim + dt / 2.1);
            if (anim >= 1) { pop = 1; return true; }       // true — əmsallar yerinə oturdu (səs üçün)
            return false;
        },
        draw(g) {
            mg = g;
            // taxta çərçivə + yaşıl lövhə
            g.fillStyle = "rgba(20,30,40,.18)"; draw.roundRect(g, R.x + 3, R.y + 5, R.w, R.h, 10); g.fill();
            g.fillStyle = "#8a6a45"; draw.roundRect(g, R.x - 6, R.y - 6, R.w + 12, R.h + 12, 10); g.fill();
            const bg = g.createLinearGradient(0, R.y, 0, R.y + R.h);
            bg.addColorStop(0, "#27493d"); bg.addColorStop(1, "#1d382f");
            g.fillStyle = bg; draw.roundRect(g, R.x, R.y, R.w, R.h, 5); g.fill();
            g.fillStyle = "rgba(255,255,255,.035)";
            for (let i = 0; i < 9; i++) g.fillRect(R.x + 30 + i * 78, R.y + 8 + (i % 3) * 22, 60, 2);
            g.fillStyle = "#e9e4d4"; draw.roundRect(g, R.x + R.w - 70, R.y + R.h + 1, 34, 6, 2); g.fill();   // təbaşir
            g.textBaseline = "alphabetic";
            if (error) {
                g.textAlign = "center"; g.font = `700 26px ${FAMILY}`; g.fillStyle = BAD;
                const txt = error.text.length > 44 ? error.text.slice(0, 43) + "…" : error.text;
                g.fillText(txt, R.x + R.w / 2, R.y + 38);
                const tw = g.measureText(txt).width;
                g.strokeStyle = BAD; g.lineWidth = 2; g.beginPath();
                for (let x = -tw / 2; x <= tw / 2; x += 6) g.lineTo(R.x + R.w / 2 + x, R.y + 46 + (Math.round(x / 6) % 2 ? 3 : 0));
                g.stroke();
                g.font = `600 13px ${FAMILY}`; g.fillStyle = "#f6d6cf";
                const msg = error.message.length > 108 ? error.message.slice(0, 107) + "…" : error.message;
                g.fillText(msg, R.x + R.w / 2, R.y + 70);
                g.textAlign = "left";
                return;
            }
            if (!plan) {
                g.textAlign = "center"; g.font = `600 22px ${FAMILY}`; g.fillStyle = "rgba(244,241,230,.55)";
                g.fillText("Reaksiyanı yazın, məsələn:  Zn + HCl", R.x + R.w / 2, R.y + 52); g.textAlign = "left";
                return;
            }
            let size = 34, list = tokens(size), total = list.reduce((a, t) => a + t.w, 0);
            if (total > R.w - 44) { size = Math.max(15, size * (R.w - 44) / total); list = tokens(size); total = list.reduce((a, t) => a + t.w, 0); }
            let x = R.x + (R.w - total) / 2;
            const y = R.y + 40 + size * 0.18;
            g.textAlign = "left";
            for (const tk of list) {
                g.globalAlpha = tk.alpha ?? 1;
                if (tk.kind === "formula") formula(g, tk.t, x, y, size, CHALK, FAMILY);
                else if (tk.kind === "coef") {
                    const sc = tk.changed && anim >= 1 ? 1 + pop * 0.25 : 1;
                    g.save(); g.translate(x + tk.w / 2, y - size * 0.32); g.scale(sc, sc);
                    g.font = `800 ${size}px ${FAMILY}`; g.textAlign = "center"; g.fillStyle = tk.ok ? COEF : BAD;
                    g.fillText(tk.t, 0, size * 0.32); g.restore(); g.textAlign = "left";
                } else if (tk.kind === "op") {
                    g.font = `600 ${size * 0.85}px ${FAMILY}`; g.fillStyle = "rgba(244,241,230,.8)"; g.textAlign = "center";
                    g.fillText(tk.t, x + tk.w / 2, y); g.textAlign = "left";
                } else if (tk.kind === "note") {
                    g.font = `700 ${size * 0.62}px ${FAMILY}`; g.fillStyle = tk.soft ? "rgba(244,241,230,.85)" : BAD; g.fillText(tk.t, x + 4, y - size * 0.08);
                } else {
                    const ax = x + size * 0.28, bx = x + tk.w - size * 0.28, ay = y - size * 0.3;
                    g.strokeStyle = tk.crossed ? BAD : CHALK; g.fillStyle = g.strokeStyle; g.lineWidth = Math.max(2, size * 0.075); g.lineCap = "round";
                    if (plan.reversible && !tk.crossed) {
                        for (const [dy, dir] of [[-size * 0.1, 1], [size * 0.1, -1]]) {
                            const x1 = dir > 0 ? ax : bx, x2 = dir > 0 ? bx : ax;
                            g.beginPath(); g.moveTo(x1, ay + dy); g.lineTo(x2, ay + dy); g.lineTo(x2 - dir * size * 0.2, ay + dy - dir * size * 0.14); g.stroke();
                        }
                    } else {
                        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx - 2, ay); g.stroke();
                        g.beginPath(); g.moveTo(bx, ay); g.lineTo(bx - size * 0.26, ay - size * 0.15); g.lineTo(bx - size * 0.26, ay + size * 0.15); g.closePath(); g.fill();
                    }
                    if (tk.crossed) { g.beginPath(); g.moveTo(x + tk.w / 2 - size * 0.2, ay + size * 0.3); g.lineTo(x + tk.w / 2 + size * 0.2, ay - size * 0.3); g.stroke(); }
                    if (plan.cond && !tk.crossed) {
                        const cs = Math.min(14, size * 0.44), cw = formula(g, plan.cond, 0, 0, cs, "", FAMILY, false);
                        formula(g, plan.cond, x + tk.w / 2 - cw / 2, ay - size * 0.24, cs, "#bfe6d2", FAMILY);
                    }
                }
                x += tk.w;
            }
            g.globalAlpha = 1;
            // atom sayğacı və növ
            const ty = R.y + R.h - 11;
            if (plan.right.length) {
                let tx = R.x + 14;
                g.font = `700 13.5px ${FAMILY}`;
                for (const [el, l, r] of tally().slice(0, 7)) {
                    g.fillStyle = chem.ELEMENTS[el][2]; g.beginPath(); g.arc(tx + 5, ty - 4, 5, 0, 6.283); g.fill();
                    g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1; g.stroke();
                    const txt = `${el} ${l}${l === r ? " = " : " ≠ "}${r}`;
                    g.fillStyle = l === r ? GOOD : BAD; g.fillText(txt, tx + 14, ty);
                    tx += g.measureText(txt).width + 28;
                }
            }
            g.textAlign = "right"; g.font = `700 13.5px ${FAMILY}`; g.fillStyle = "rgba(244,241,230,.82)";
            const dh = plan.dH != null ? ` · ΔH = ${plan.dH > 0 ? "+" : "−"}${Math.abs(plan.dH)} kJ` : "";
            g.fillText(plan.typeLabel + dh + (plan.sign < 0 ? " · ekzotermik" : plan.sign > 0 ? " · endotermik" : ""), R.x + R.w - 14, ty);
            g.textAlign = "left";
        },
    };
}
