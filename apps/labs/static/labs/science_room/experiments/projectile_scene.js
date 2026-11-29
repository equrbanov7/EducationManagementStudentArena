// Atılan cismin hərəkəti — səhnə obyektləri və jestlər: lüləni fırlatmaq (bucaq), yay dəstəyini
// geri çəkmək (v₀), platformanı qaldırmaq (h₀), qutudan mərmini topa sürükləmək, hədəfi və
// ruletkanı daşımaq, ATƏŞ düyməsi; uçan cisimlər, izlər, zaman nişanları, vektorlar, ipucu etiketləri.
import * as M from "./projectile_model.js";
import {makeArt} from "./projectile_draw.js";

const {X0, GROUND, DEG} = M;
const CRATE = {x: 846, y: 700, w: 168};
const BOX = {x: 1066, y: 648};
const FIRE = {x: 770, y: 650};
const VS = 2.4;                 // piksel / (m/s) — sürət vektorları
const ICON_R = {ball: 8, cannonball: 10.5, pumpkin: 11.5, piano: 15};

export function createScene(ctx, st, api) {
    const {stage, kit} = ctx;
    const {draw, fx} = kit;
    const art = makeArt(kit);
    const fmt = kit.fmt;
    const scale = () => M.AVAIL_W / st.viewCur;
    const X = m => X0 + m * scale();
    const Y = m => GROUND - m * scale();
    const toWorld = p => ({x: (p.x - X0) / scale(), y: (GROUND - p.y) / scale()});
    const pivotY = () => Y(st.h0);
    const dark = () => st.planet === "moon";
    let look = null, targetFlash = 0, firePressed = 0;
    const tmp = {};

    // ── fon: mənzərə, oxlar, qutular ───────────────────────────────────────
    stage.on("background", g => {
        look = art.scenery(g, st.planet, stage.time);
        art.axes(g, scale(), st.viewCur, st.show.grid, look, dark());
        art.crate(g, CRATE.x, CRATE.y, CRATE.w);
        art.toolbox(g, BOX.x, BOX.y);
    });

    // ── izlər, nişanlar, nəzəri əyri ──────────────────────────────────────
    stage.add({
        z: 5,
        draw(g) {
            const sc = scale();
            if (st.show.theory) {
                const th = M.theory(st.angle, st.v0, st.h0, api.planet().g), c = Math.cos(st.angle * DEG), s = Math.sin(st.angle * DEG);
                g.strokeStyle = dark() ? "rgba(226,232,240,.7)" : "rgba(15,23,42,.55)"; g.lineWidth = 2; g.setLineDash([7, 6]);
                g.beginPath();
                for (let i = 0; i <= 80; i++) {
                    const t = th.T * i / 80, x = st.v0 * c * t, y = st.h0 + st.v0 * s * t - api.planet().g * t * t / 2;
                    if (i) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y));
                }
                g.stroke(); g.setLineDash([]);
            }
            const n = st.trails.length;
            st.trails.forEach((tr, i) => {
                const alpha = i === n - 1 ? 1 : 0.35 + 0.45 * (i / Math.max(1, n - 1));
                const pts = tr.pts, tEnd = tr.done ? Infinity : tr.t;
                g.globalAlpha = alpha; g.strokeStyle = tr.color; g.lineWidth = i === n - 1 ? 3 : 2.2; g.lineJoin = "round";
                g.beginPath(); g.moveTo(X(pts[1]), Y(pts[2]));
                for (let k = 3; k < pts.length && pts[k] <= tEnd; k += 3) g.lineTo(X(pts[k + 1]), Y(pts[k + 2]));
                if (!tr.done) { const p = M.trailAt(pts, tr.t); g.lineTo(X(p.x), Y(p.y)); }
                g.stroke();
                if (st.show.markers) {
                    for (const mk of tr.marks) {
                        if (mk.t > tEnd) break;
                        g.fillStyle = "#ffffff"; g.strokeStyle = tr.color; g.lineWidth = 1.6;
                        g.beginPath(); g.arc(X(mk.x), Y(mk.y), 3.4, 0, 6.283); g.fill(); g.stroke();
                    }
                }
                if (tr.done) {
                    const lx = X(tr.R);
                    g.strokeStyle = tr.color; g.lineWidth = 2.5;
                    g.beginPath(); g.moveTo(lx - 5, GROUND - 5); g.lineTo(lx + 5, GROUND + 5); g.moveTo(lx + 5, GROUND - 5); g.lineTo(lx - 5, GROUND + 5); g.stroke();
                    if (tr.apexT > 0) {
                        g.fillStyle = tr.color; g.beginPath();
                        g.moveTo(X(tr.apexX), Y(tr.H) - 7); g.lineTo(X(tr.apexX) - 5, Y(tr.H) - 14); g.lineTo(X(tr.apexX) + 5, Y(tr.H) - 14); g.closePath(); g.fill();
                    }
                }
                g.globalAlpha = 1;
            });
            const last = st.trails.at(-1);
            if (last?.done && !st.flights.length) {
                const pr = M.projOf(last.proj);
                const r = projPx(pr, sc);
                art.projectile(g, pr.id, X(last.R), GROUND - (pr.id === "piano" ? r * 0.85 : r * 0.8), r, pr.id === "piano" ? 0 : last.R);
                if (last.miss != null) {
                    const miss = last.miss;
                    const mx = fx.clamp(X(last.R), 300, 1120), low = mx < 600;
                    draw.tag(g, `Hədəfdən ${miss > 0 ? "+" : "−"}${fmt(Math.abs(miss), 1)} m`, mx, low ? GROUND + 60 : GROUND - 96,
                        {size: 11, bg: Math.abs(miss) <= M.TARGET_R ? "#16a34a" : "#0f172a", color: "#fff"});
                }
            }
        },
    });
    const projPx = (pr, sc) => Math.max(pr.px, (pr.d / 2) * sc);

    // ── hədəf (yer üzərində sürüşdürülür) ─────────────────────────────────
    const tgtRx = () => Math.max(16, M.TARGET_R * scale());
    stage.add({
        z: 8, cursor: "ew-resize",
        hit(p) { const sx = X(st.target); return p.x > sx - tgtRx() - 8 && p.x < sx + tgtRx() + 36 && p.y > GROUND - 76 && p.y < GROUND + 12; },
        onPointerDown(p) {
            const dx = p.x - X(st.target);
            st.freeze = true; ctx.hint("");
            return {
                move(q) { st.target = fx.clamp(Math.round(((q.x - dx - X0) / scale()) * 2) / 2, M.LIM.target[0], (1160 - X0) / scale()); api.sync(); },
                up() { st.freeze = false; api.changed(); },
            };
        },
        update(dt, s, real) { targetFlash = Math.max(0, targetFlash - (real || 0) * 0.8); },
        draw(g, s, {hovered}) { art.target(g, X(st.target), tgtRx(), targetFlash, `Hədəf · ${fmt(st.target, 1)} m`, hovered || stage.dragging === this); },
    });

    // ── top + platforma ───────────────────────────────────────────────────
    function partAt(p) {
        const py = pivotY(), a = st.angle * DEG, ux = Math.cos(a), uy = -Math.sin(a);
        const lx = (p.x - X0) * ux + (p.y - py) * uy, ly = -(p.x - X0) * uy + (p.y - py) * ux;
        const kx = -(30 + 62 * pull());
        if (Math.hypot(lx - kx, ly) < 17) return "knob";
        if (lx > -26 && lx < 84 && Math.abs(ly) < 17) return "barrel";
        const top = py + 22;
        if (Math.hypot(p.x - X0, p.y - py) < 26) return "height";
        if (p.x > X0 - 62 && p.x < X0 + 54 && p.y > top - 6 && p.y < Math.max(top + 16, GROUND + 4)) return "height";
        return null;
    }
    const pull = () => (st.v0 - M.LIM.v0[0]) / (M.LIM.v0[1] - M.LIM.v0[0]) * st.pullAnim;
    const cannon = stage.add({
        z: 25,
        hit: p => !!partAt(p),
        get cursor() { const pt = partAt(stage.pointer); return pt === "height" ? "ns-resize" : "grab"; },
        onPointerDown(p) {
            const part = partAt(p);
            if (!part) return null;
            st.active = part; st.freeze = true; ctx.hint("");
            const dy = p.y - pivotY();
            return {
                move(q) {
                    const py = pivotY();
                    if (part === "barrel") {
                        if (Math.hypot(q.x - X0, q.y - py) < 14) return;
                        st.angle = fx.clamp(Math.round(Math.atan2(py - q.y, q.x - X0) / DEG), M.LIM.angle[0], M.LIM.angle[1]);
                    } else if (part === "knob") {
                        const a = st.angle * DEG, d = -((q.x - X0) * Math.cos(a) - (q.y - py) * Math.sin(a));
                        const k = fx.clamp((d - 30) / 62, 0, 1);
                        st.v0 = Math.round((M.LIM.v0[0] + k * (M.LIM.v0[1] - M.LIM.v0[0])) * 2) / 2;
                    } else {
                        st.h0 = fx.clamp(Math.round(((GROUND - (q.y - dy)) / scale()) * 2) / 2, M.LIM.h0[0], M.LIM.h0[1]);
                    }
                    api.sync();
                },
                up() { st.active = null; st.freeze = false; api.changed(); },
            };
        },
        update(dt, s, real) {
            const r = real || 0;
            st.recoil = Math.max(0, st.recoil - r * 40);
            if (st.pullAnim < 1) st.pullAnim = Math.min(1, st.pullAnim + r * 1.6);
            firePressed = Math.max(0, firePressed - r * 4);
        },
        draw(g, s, {hovered}) {
            const py = pivotY(), part = st.active || (hovered ? partAt(stage.pointer) : null);
            art.platform(g, py + 22, part === "height", st.h0 > 0 ? `h₀ = ${fmt(st.h0, 1)} m` : "");
            if (part === "barrel" || st.active === "barrel") art.angleArc(g, py, st.angle);
            art.cannon(g, {py, angle: st.angle, pull: pull(), recoil: st.recoil, part: part === "height" ? null : part, active: !!st.active});
            if (st.active === "knob" || part === "knob") {
                const a = st.angle * DEG, d = 30 + 62 * pull();
                draw.tag(g, `v₀ = ${fmt(st.v0, 1)} m/s`, X0 - Math.cos(a) * d, py + Math.sin(a) * d + 26, {bg: "#dc2626", color: "#fff", size: 12});
            }
        },
    });
    stage.zone({
        get x() { return X0 - 80; }, get y() { return pivotY() - 74; }, w: 196, h: 124, label: "Topa doldur",
        accepts: o => !!o.projItem,
        onDrop(o) { api.load(o.projItem.id); return false; },
    });

    // ── uçan cisimlər + vektorlar ────────────────────────────────────────
    stage.add({
        z: 9,
        draw(g) {
            const sc = scale();
            for (const f of st.flights) {
                const s = M.stateAt(f.sim, f.t, tmp), pr = M.projOf(f.proj), r = projPx(pr, sc);
                const sx = X(s.x), sy = Y(s.y);
                draw.shadow(g, sx, GROUND + 3, r * 3, 0.22 * Math.max(0, 1 - (GROUND - sy) / 500));
                art.projectile(g, pr.id, sx, sy, r, f.t * f.spin);
                if (st.show.vectors) vectors(g, sx, sy, s.vx, s.vy);
                if (st.show.forces) forces(g, sx, sy, s.vx, s.vy, f.kpm, r);
            }
        },
    });
    function vectors(g, sx, sy, vx, vy) {
        const ex = sx + vx * VS, ey = sy - vy * VS;
        if (Math.abs(vx) * VS > 6) draw.arrow(g, sx, sy, ex, sy, "#2563eb", 2.5);
        if (Math.abs(vy) * VS > 6) draw.arrow(g, sx, sy, sx, ey, "#16a34a", 2.5);
        if (Math.hypot(vx, vy) * VS > 6) draw.arrow(g, sx, sy, ex, ey, "#dc2626", 3);
        sub(g, "v", "x", ex + (vx >= 0 ? 8 : -20), sy + 4, "#1d4ed8");
        sub(g, "v", "y", sx - 22, ey + (vy >= 0 ? 4 : 12), "#15803d");
        sub(g, "v", "", ex + 6, ey - 6, "#b91c1c");
    }
    function sub(g, base, s, x, y, color) {
        g.textAlign = "left"; g.fillStyle = color;
        g.font = draw.font(13, 800); g.fillText(base, x, y);
        if (s) { const w = g.measureText(base).width; g.font = draw.font(9, 800); g.fillText(s, x + w + 0.5, y + 3); }
    }
    function forces(g, sx, sy, vx, vy, kpm, r) {
        const gg = api.planet().g, L = 40;
        draw.arrow(g, sx, sy + r, sx, sy + r + L, "#7c3aed", 3);
        sub(g, "mg", "", sx + 6, sy + r + L, "#6d28d9");
        const v = Math.hypot(vx, vy);
        if (kpm > 0 && v > 0.01) {
            const f = Math.min(3, (kpm * v * v) / gg) * L;
            if (f > 3) {
                const ux = -vx / v, uy = vy / v;
                draw.arrow(g, sx + ux * r, sy + uy * r, sx + ux * (r + f), sy + uy * (r + f), "#ea580c", 3);
                sub(g, "F", "m", sx + ux * (r + f) + 4, sy + uy * (r + f) - 4, "#c2410c");
            }
        }
    }

    // ── mərmi qutusu ──────────────────────────────────────────────────────
    const items = M.PROJECTILES.map((pr, i) => stage.add({
        projItem: pr, x: CRATE.x + 24 + i * 38 + (pr.id === "piano" ? 6 : 0), y: CRATE.y - 2, z: 20, draggable: true,
        w: ICON_R[pr.id] * 2 + 12, h: ICON_R[pr.id] * 2 + 12,
        hidden: st.proj === pr.id,
        onGrab() { ctx.hint(""); },
        draw(g, s, {hovered, dragging}) {
            const r = ICON_R[pr.id] * (dragging ? 1.15 : 1), cy = this.y - r - 3;
            if (!dragging) draw.shadow(g, this.x, this.y, r * 2.4, 0.3);
            art.projectile(g, pr.id, this.x, cy, r, 0);
            if (hovered || dragging) draw.tag(g, `${pr.label} · ${M.dec(pr.m)} kq`, this.x, cy - r - 16, {size: 11});
            if (hovered && !dragging) draw.grabHalo(g, this.x, cy, r + 7, false);
        },
    }));
    function syncItems() {
        for (const it of items) { it.hidden = it.projItem.id === st.proj; if (!it.hidden && stage.dragging !== it) { it.x = it.home.x; it.y = it.home.y; } }
    }

    // ── atəş düyməsi ──────────────────────────────────────────────────────
    stage.add({
        x: FIRE.x, y: FIRE.y + 34, w: 86, h: 66, z: 15, cursor: "pointer",
        onClick() { firePressed = 1; api.fire(); },
        draw(g, s, {hovered}) { art.fireButton(g, FIRE.x, FIRE.y, firePressed > 0, hovered, st.flights.length > 0); },
    });

    // ── ruletka ───────────────────────────────────────────────────────────
    const tapeScreen = () => {
        if (!st.tape.out) return {a: {x: BOX.x + 60, y: BOX.y + 22}, b: {x: BOX.x + 60, y: BOX.y + 22}};
        return {a: {x: X(st.tape.ax), y: Y(st.tape.ay)}, b: {x: X(st.tape.bx), y: Y(st.tape.by)}};
    };
    function tapePart(p) {
        const {a, b} = tapeScreen();
        if (st.tape.out && Math.hypot(p.x - b.x, p.y - b.y) < 13) return "tip";
        if (Math.abs(p.x - a.x) < 19 && Math.abs(p.y - a.y) < 19) return "body";
        return null;
    }
    function snap(p) {
        const w = toWorld(p), cands = [[0, st.h0], [0, 0], [st.target, 0]];
        for (const tr of st.trails) if (tr.done) { cands.push([tr.R, 0]); if (tr.apexT > 0) cands.push([tr.apexX, tr.H]); }
        for (const [cx, cy] of cands) if (Math.hypot(X(cx) - p.x, Y(cy) - p.y) < 11) return {x: cx, y: cy};
        if (Math.abs(p.y - GROUND) < 7) w.y = 0;
        return w;
    }
    stage.add({
        z: 30,
        hit: p => !!tapePart(p),
        get cursor() { return "grab"; },
        onPointerDown(p) {
            const part = tapePart(p);
            if (!part) return null;
            st.tapeActive = part; ctx.hint("");
            if (!st.tape.out) {
                const w = toWorld(p);
                Object.assign(st.tape, {out: true, ax: w.x, ay: w.y, bx: w.x + 70 / scale(), by: w.y});
            }
            const s0 = tapeScreen(), off = {x: p.x - s0.a.x, y: p.y - s0.a.y}, d = {x: st.tape.bx - st.tape.ax, y: st.tape.by - st.tape.ay};
            st.freeze = true;
            return {
                move(q) {
                    if (part === "tip") { const w = snap(q); st.tape.bx = w.x; st.tape.by = w.y; return; }
                    const w = snap({x: q.x - off.x, y: q.y - off.y});
                    st.tape.ax = w.x; st.tape.ay = w.y; st.tape.bx = w.x + d.x; st.tape.by = w.y + d.y;
                },
                up(q) {
                    st.tapeActive = null; st.freeze = false;
                    if (part === "body" && q.x > BOX.x - 10 && q.x < BOX.x + 130 && q.y > BOX.y - 20) st.tape.out = false;
                    api.sync(); api.changed();
                    if (st.tape.out) ctx.announce(`Ruletka: ${fmt(tapeLen(), 2)} metr`);
                },
            };
        },
        draw(g, s, {hovered}) {
            const {a, b} = tapeScreen();
            const part = st.tapeActive || (hovered ? tapePart(stage.pointer) : null);
            const len = tapeLen(), dg = scale() >= 10 ? 2 : 1;
            art.tape(g, a, b, scale(), st.tape.out ? `${fmt(len, dg)} m` : "", part);
            if (st.tape.out && st.tapeActive) {
                draw.tag(g, `Δx = ${fmt(st.tape.bx - st.tape.ax, dg)} m · Δy = ${fmt(st.tape.by - st.tape.ay, dg)} m`, (a.x + b.x) / 2, Math.max(a.y, b.y) + 30, {size: 11});
            }
        },
    });
    const tapeLen = () => Math.hypot(st.tape.bx - st.tape.ax, st.tape.by - st.tape.ay);

    // ── hissəciklər, HUD, ipucu etiketləri ────────────────────────────────
    const fxp = stage.add(fx.createParticles({z: 40}));
    stage.on("overlay", g => {
        const pl = api.planet(), pr = M.projOf(st.proj);
        g.fillStyle = dark() ? "rgba(15,23,42,.78)" : "rgba(255,255,255,.86)";
        draw.roundRect(g, 16, 14, 300, 52, 12); g.fill();
        g.font = draw.font(13, 800); g.textAlign = "left"; g.fillStyle = dark() ? "#f1f5f9" : "#0f172a";
        g.fillText(`θ = ${fmt(st.angle, 0)}°   v₀ = ${fmt(st.v0, 1)} m/s   h₀ = ${fmt(st.h0, 1)} m`, 28, 35);
        g.font = draw.font(12, 600); g.fillStyle = dark() ? "#cbd5e1" : "#475569";
        g.fillText(`${pr.label} · ${M.dec(pr.m)} kq · Hava: ${api.airOn() ? "var" : "yoxdur"}`, 28, 55);
        draw.tag(g, `${pl.label} · g = ${fmt(pl.g, 2)} m/s²`, 1110, 30, {size: 12});
        hoverTips(g);
    });
    function hoverTips(g) {
        const p = stage.pointer;
        if (!p.inside || stage.dragging) return;
        for (let i = st.trails.length - 1; i >= 0; i--) {
            const tr = st.trails[i];
            if (!tr.done) continue;
            const near = (x, y) => Math.hypot(X(x) - p.x, Y(y) - p.y) < 8;
            let text = null, at = null;
            if (near(tr.R, 0)) { text = `R = ${fmt(tr.R, 2)} m · t = ${fmt(tr.T, 2)} s`; at = [tr.R, 0]; }
            else if (tr.apexT > 0 && near(tr.apexX, tr.H)) { text = `H = ${fmt(tr.H, 2)} m · t = ${fmt(tr.apexT, 2)} s`; at = [tr.apexX, tr.H]; }
            else if (st.show.markers) {
                const mk = tr.marks.find(m => near(m.x, m.y));
                if (mk) { text = `t = ${fmt(mk.t, 2)} s · x = ${fmt(mk.x, 2)} m · y = ${fmt(mk.y, 2)} m`; at = [mk.x, mk.y]; }
            }
            if (text) { draw.tag(g, text, fx.clamp(X(at[0]), 140, 1060), Y(at[1]) - 24, {size: 12, bg: tr.color, color: "#fff"}); return; }
        }
    }

    return {
        X, Y, scale, pivotY, syncItems, tapeLen,
        muzzle() { const a = st.angle * DEG; return {x: X0 + Math.cos(a) * 82, y: pivotY() - Math.sin(a) * 82, a}; },
        flashTarget() { targetFlash = 1; },
        particles: fxp,
        cannon,
    };
}
