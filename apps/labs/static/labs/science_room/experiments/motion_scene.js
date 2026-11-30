// Avtomobilin hərəkəti — yol səhnəsi: kamera (maşını izləyir, sürət artdıqca uzaqlaşır, nəticəni
// kadra alır), paralaks mənzərə, yol və nişanlar, maşın (asqı, təkərlər, işıqlar), tüstü/sıçrantı
// hissəcikləri, əyləc izləri, svetofor + maneə (konuslar, qutular, top), vektorlar və ölçü xətləri.
import {G, PPM, hash, vehOf, clamp} from "./motion_model.js";
import {makeArt, PAL, HORIZON} from "./motion_draw.js";

export const ROAD_Y = 512, ANCHOR_X = 400, DASH_Y = 596;
const FAR = -64, NEAR = 34, LANE2 = -30, TAU = Math.PI * 2;
const SMOKE = {dry: "226,229,234", wet: "200,222,242", snow: "255,255,255", ice: "232,246,253"};
const MARK = {dry: "rgba(18,20,24,.6)", wet: "rgba(12,14,18,.4)", snow: "rgba(110,126,142,.55)", ice: "rgba(255,255,255,.75)"};

export function createScene(ctx, st) {
    const {stage, kit} = ctx;
    const {draw, fx} = kit;
    const art = makeArt(kit), fmt = kit.fmt, W = stage.W;
    const cam = {x: 4, z: 1, off: 4};
    const puffs = Array.from({length: 190}, () => ({on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 4, grow: 0, c: "", a: 1}));
    const debris = [], marks = [], pt = {x: 0, y: 0}, pt2 = {x: 0, y: 0};
    const body = {pitch: 0, pv: 0}, hz = {on: false, x: 0, state: "green", hit: false};
    const rain = {x: 0, y: 0};
    let puffI = 0, openMark = null, exhaustAcc = 0, smokeAcc = 0, sprayAcc = 0, wheelAngle = 0, ghostAngle = 0;
    const particles = stage.add(fx.createParticles({z: 40}));
    const slope = () => st.slope * Math.PI / 180;
    const veh = () => vehOf(st.veh);

    /** Dünya nöqtəsi (x — metr, Y — yol xəttindən piksel) → ekran. */
    function toScreen(xm, Y, out = pt) {
        const X = (xm - cam.x) * PPM * cam.z, Yz = Y * cam.z, th = slope(), c = Math.cos(th), s = Math.sin(th);
        out.x = ANCHOR_X + X * c + Yz * s; out.y = ROAD_Y - X * s + Yz * c;
        return out;
    }
    function puff(x, y, vx, vy, life, size, grow, c, a) {
        const p = puffs[puffI = (puffI + 1) % puffs.length];
        p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.age = 0; p.life = life; p.size = size; p.grow = grow; p.c = c; p.a = a;
    }
    function camTarget() {
        if (st.view) {
            const span = st.view.x1 - st.view.x0 + 16, z = clamp((W - 110) / (span * PPM), 0.2, 1);
            return {z, off: st.view.x0 - 7 + (ANCHOR_X - 55) / (PPM * z) - st.x};
        }
        const v = Math.abs(st.v), big = st.veh === "truck";
        return {z: clamp(1.25 - (v - 2) / 46 * 0.85, 0.4, 1.25) * (big ? 0.75 : 1), off: 2.4 + v * 0.13 - (big ? 1.2 : 0)};
    }
    function snap() { const t = camTarget(); cam.z = t.z; cam.off = t.off; cam.x = st.x + cam.off; }

    // ── yeniləmə: kamera, asqı, hissəciklər, izlər, uçan əşyalar ───────────
    stage.on("update", (dt, real) => {
        const t = camTarget(), v = st.v, vh = veh(), F = st.F, len = vh.len, sm = SMOKE[st.surf];
        cam.z += (t.z - cam.z) * (1 - Math.exp(-real * 1.7));
        cam.off += (t.off - cam.off) * (1 - Math.exp(-real * 2.2));
        cam.x = st.x + cam.off;
        if (!dt) return;
        const target = clamp(-st.a * 0.0058, -0.055, 0.055) * (vh.id === "bike" ? 0 : vh.id === "truck" ? 0.5 : 1);
        body.pv += ((target - body.pitch) * 95 - body.pv * 10) * Math.min(dt, 0.03);
        body.pitch += body.pv * Math.min(dt, 0.03);
        const r = art.AXLES[vh.id].r / PPM;
        wheelAngle += (F.lock ? v * 0.35 : v + (F.spin ? 9 : 0)) * dt / r;
        if (st.ghost.on) ghostAngle += st.ghost.v * dt / 0.32;
        rain.x += (70 + Math.abs(v) * 16) * dt; rain.y += dt;
        const rearX = st.x - len + art.AXLES[vh.id].r / PPM, frontX = st.x + art.AXLES[vh.id].xs[0] / PPM;
        if (vh.id !== "bike") {                                         // işlənmiş qaz
            exhaustAcc += (2.2 + st.gas * 24) * dt;
            while (exhaustAcc >= 1) {
                exhaustAcc--;
                if (vh.id === "truck") puff(st.x - 79.5 / PPM, -130, v * 0.5 - 0.8, -46, 1.1, 5, 16, "70,74,82", 0.4 + st.gas * 0.3);
                else puff(st.x - len - 0.05, -9, v * 0.45 - 1.4, -14 - Math.random() * 10, 0.9, 3.5, 13, "150,156,165", 0.22 + st.gas * 0.3);
            }
        }
        const slip = (F.lock && Math.abs(v) > 1.5) || (F.spin && Math.abs(v) < 30);
        if (slip) {                                                     // təkər tüstüsü / qar / su
            smokeAcc += (F.lock ? 34 + Math.abs(v) * 1.6 : 40) * dt;
            while (smokeAcc >= 1) {
                smokeAcc--;
                const x = F.lock && Math.random() < 0.5 ? frontX : rearX;
                puff(x + (Math.random() - 0.5) * 0.4, -2, F.lock ? v * 0.42 : -2.5 - Math.random() * 2, -22 - Math.random() * 46, 0.95, 5 + Math.random() * 4, 30, sm, st.surf === "ice" ? 0.3 : 0.5);
            }
            if (F.lock) {
                if (!openMark) { openMark = {x0: st.x, x1: st.x}; marks.push(openMark); if (marks.length > 40) marks.shift(); }
                openMark.x1 = st.x;
            }
        }
        if (!F.lock) openMark = null;
        if ((st.surf === "wet" || st.surf === "snow") && Math.abs(v) > 5) {    // təkərin arxasına sıçrayan su/qar
            sprayAcc += Math.min(60, Math.abs(v) * 1.6) * dt;
            while (sprayAcc >= 1) { sprayAcc--; puff((Math.random() < 0.5 ? rearX : frontX) - 0.3, -3, v * 0.55 - 2, -18 - Math.random() * 52, 0.5, 2.6, 9, sm, 0.5); }
        }
        for (const p of puffs) {
            if (!p.on) continue;
            p.age += dt; if (p.age >= p.life) { p.on = false; continue; }
            p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - Math.min(1, 1.6 * dt); p.size += p.grow * dt;
        }
        for (const d of debris) {
            if (d.enter > 0) {                                          // top yola diyirlənir
                d.enter = Math.max(0, d.enter - dt * 1.25);
                d.d = -86 * d.enter; d.h = Math.abs(Math.sin(d.enter * 9.4)) * 34 * d.enter; d.rot += dt * 9;
                continue;
            }
            if (!d.fly) continue;
            d.x += d.vx * dt; d.h += d.vy * dt; d.vy -= 1150 * dt; d.rot += d.vr * dt; d.d = clamp(d.d + d.vd * dt, -58, 26);
            if (d.h <= 0) {
                d.h = 0; d.vx *= 0.7; d.vr *= 0.6;
                d.vy = d.vy < -90 ? -d.vy * 0.42 : 0;
                if (!d.vy) { d.vx -= Math.sign(d.vx) * Math.min(Math.abs(d.vx), 7 * dt); d.vd *= 0.9; if (Math.abs(d.vx) < 0.05) { d.fly = false; if (d.kind !== "ball") d.rot = Math.round(d.rot / (Math.PI / 2)) * Math.PI / 2; } }
            }
        }
    });

    // ── dünya (yol, əşyalar, maşınlar) ─────────────────────────────────────
    function world(g) {
        const id = st.surf, p = PAL[id], k = PPM, z = cam.z, vh = veh(), t = stage.time;
        const half = 1 / (k * z), x0 = cam.x - (ANCHOR_X + 150) * half, x1 = cam.x + (W - ANCHOR_X + 150) * half, X0 = x0 * k, XW = (x1 - x0) * k;
        g.save();
        g.translate(ANCHOR_X, ROAD_Y); g.rotate(-slope()); g.scale(z, z); g.translate(-cam.x * k, 0);
        g.fillStyle = p.field[1]; g.fillRect(X0, FAR - 38, XW, 40);
        g.fillStyle = art.vgrad(g, "bank" + id, FAR - 40, FAR, p.field[0], p.bank); g.fillRect(X0, FAR - 40, XW, 40);
        for (let row = 0; row < 2; row++) {                             // ağaclar: uzaq və yaxın cərgə
            const sp = 7, Y = row ? FAR - 10 : FAR - 34, sc = row ? 1 : 0.8;
            for (let i = Math.floor(x0 / sp) - 1; i * sp < x1 + 4; i++) {
                const h = hash(i, row + 1);
                if (h < 0.42 || (row && Math.abs(i * sp + 3.5) < 6)) continue;
                g.save(); g.translate((i * sp + row * 3.5 + hash(i, 7) * 2) * k, Y);
                art.tree(g, Math.floor(hash(i, 8 + row) * 3), sc * (0.8 + h * 0.5), p, Math.sin(t * 1.3 + i) * 1.6);
                g.restore();
            }
        }
        g.fillStyle = art.vgrad(g, "road" + id, FAR, NEAR, p.road[0], p.road[1]); g.fillRect(X0, FAR, XW, NEAR - FAR);
        g.fillStyle = art.vgrad(g, "verge" + id, NEAR, NEAR + 90, p.verge[0], p.verge[1]); g.fillRect(X0, NEAR, XW, 900);
        g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(X0, NEAR, XW, 4);
        g.fillStyle = p.edge; g.fillRect(X0, FAR + 4, XW, 2.4); g.fillRect(X0, NEAR - 8, XW, 3.2);
        g.fillStyle = p.dash;
        for (let i = Math.floor(x0 / 8); i * 8 < x1; i++) g.fillRect(i * 8 * k, -17.5, 3.6 * k, 3);
        if (p.gloss) {                                                  // yaş / buzlu səthin parıltısı
            for (let i = Math.floor(x0 / 11) - 1; i * 11 < x1; i++) {
                const X = (i * 11 + hash(i, 41) * 6) * k, Y = FAR + 10 + hash(i, 42) * 70, w = (60 + hash(i, 43) * 150);
                g.fillStyle = `rgba(255,255,255,${p.gloss * (0.1 + hash(i, 44) * 0.14)})`;
                if (id === "ice") { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + w, Y); g.lineTo(X + w - 26, Y + 12); g.lineTo(X - 26, Y + 12); g.closePath(); g.fill(); }
                else { g.beginPath(); g.ellipse(X, Y, w * 0.5, 4 + hash(i, 45) * 5, 0, 0, TAU); g.fill(); }
            }
        }
        if (p.snow) { g.fillStyle = "rgba(120,138,156,.28)"; for (const Y of [-3, -11, -33, -41]) g.fillRect(X0, Y, XW, 3); }
        if (x0 < 1 && x1 > -1) { g.save(); art.checker(g, FAR + 7, NEAR - 9); g.restore(); }
        if (st.finish != null) { g.save(); g.translate(st.finish * k, 0); art.checker(g, FAR + 7, NEAR - 9); g.restore(); }
        if (hz.on) { g.fillStyle = "#f8fafc"; g.fillRect(hz.x * k - 5, FAR + 8, 10, NEAR - FAR - 18); }
        g.fillStyle = MARK[id];                                         // əyləc izləri
        for (const m of marks) {
            const a = (m.x0 - vh.len) * k + 20, w = (m.x1 - m.x0) * k + vh.len * k - 50;
            g.fillRect(a, -3.5, w, 3.2); g.globalAlpha = 0.6; g.fillRect(a + 6, -10, w, 2.2); g.globalAlpha = 1;
        }
        const ks = Math.max(1, 0.72 / z);                               // nişanlar uzaqdan da oxunsun
        for (let i = Math.floor(x0 / 40) - 1; i * 40 < x1 + 2; i++) { g.save(); g.translate((i * 40 + 20) * k, FAR - 2); art.lamp(g, !p.sun); g.restore(); }
        for (let i = Math.max(1, Math.floor(x0 / 50)); i * 50 < x1 + 2; i++) {
            g.save(); g.translate(i * 50 * k, FAR - 4); g.scale(ks, ks); art.marker(g, i % 2 ? String(i * 50) : `${i * 50} m`, i % 2 === 0); g.restore();
        }
        if (x0 < 4 && x1 > -4) {
            g.save(); g.translate(0, FAR - 6); art.banner(g, "START", "#2563eb"); g.restore();
            if (st.startLight) { g.save(); g.translate(2.4 * k, FAR - 3); art.light(g, st.startLight, t, 22); g.restore(); }
        }
        if (st.finish != null) { g.save(); g.translate(st.finish * k, FAR - 6); g.scale(ks, ks); art.banner(g, "FİNİŞ", "#dc2626"); g.restore(); }
        if (hz.on) { g.save(); g.translate(hz.x * k, FAR - 3); g.scale(Math.min(ks, 1.6), Math.min(ks, 1.6)); art.light(g, hz.state, t, 24); g.restore(); }
        things(g, false);
        if (st.ghost.on) {
            g.save(); g.translate(st.ghost.x * k, LANE2); g.scale(0.93, 0.93);
            art.vehicle(g, "city", {color: "#8b5cf6", wheelAngle: ghostAngle, pitch: clamp(-st.ghost.a * 0.005, -0.04, 0.04), alpha: 0.82, blur: clamp((st.ghost.v - 8) / 14, 0, 1)});
            g.restore();
        }
        g.save(); g.translate(st.x * k, 0);
        art.vehicle(g, vh.id, {color: vh.color, wheelAngle, pitch: body.pitch, bob: vh.id === "bike" ? 0 : Math.sin(t * 52) * 0.4 * (1 - Math.min(1, Math.abs(st.v) / 4)),
            brake: st.brk > 0.03, lights: !p.sun, blur: clamp((Math.abs(st.v) - 8) / 14, 0, 1)});
        g.restore();
        for (const q of puffs) {
            if (!q.on) continue;
            const f = q.age / q.life;
            g.fillStyle = `rgba(${q.c},${(q.a * (1 - f) * (1 - f)).toFixed(3)})`;
            g.beginPath(); g.arc(q.x * k, q.y, q.size, 0, TAU); g.fill();
        }
        things(g, true);
        for (let i = Math.floor(x0 / 5.5) - 1; i * 5.5 < x1 + 2; i++) {   // ön plandakı kollar
            const h = hash(i, 51);
            if (h < 0.5) continue;
            const X = (i * 5.5 + hash(i, 52) * 3) * k, Y = NEAR + 16 + hash(i, 53) * 26, r = 7 + h * 8;
            g.fillStyle = p.leaf[p.frost ? 2 : 0]; art.circle(g, X, Y, r); art.circle(g, X + r * 0.9, Y + 2, r * 0.75);
            g.fillStyle = p.leaf[p.frost ? 2 : 1]; art.circle(g, X - r * 0.3, Y - r * 0.35, r * 0.6);
        }
        g.restore();
    }
    function things(g, flying) {
        for (const d of debris) {
            if (!!d.fly !== flying) continue;
            g.save(); g.translate(d.x * PPM, d.d - d.h);
            if (!d.fly && !d.enter) { g.fillStyle = "rgba(10,16,24,.22)"; g.beginPath(); g.ellipse(0, 1, 12, 3, 0, 0, TAU); g.fill(); }
            if (d.rot) { const c = d.kind === "ball" ? -9 : d.kind === "cone" ? -12 : -12 * d.s; g.translate(0, c); g.rotate(d.rot); g.translate(0, -c); }
            if (d.kind === "cone") art.cone(g); else if (d.kind === "box") art.box(g, d.s); else art.ball(g);
            g.restore();
        }
    }

    // ── ekran üstü: hava, vektorlar, ölçü xətləri, sınaq yazıları ─────────
    function weather(g) {
        const p = PAL[st.surf];
        if (p.rain) {
            g.strokeStyle = "rgba(226,238,250,.5)"; g.lineWidth = 1.3; g.beginPath();
            const sl = Math.min(22, 4 + Math.abs(st.v) * 0.5);
            for (let i = 0; i < 90; i++) {
                const h = hash(i, 61), x = ((hash(i, 62) * (W + 120) - rain.x * (0.7 + h * 0.6)) % (W + 120) + W + 120) % (W + 120) - 60;
                const y = (hash(i, 63) * DASH_Y + rain.y * (620 + h * 380)) % DASH_Y;
                g.moveTo(x, y); g.lineTo(x - sl, y + 17);
            }
            g.stroke();
        } else if (p.snow) {
            g.fillStyle = "rgba(255,255,255,.9)";
            for (let i = 0; i < 70; i++) {
                const h = hash(i, 61), x = ((hash(i, 62) * (W + 120) - rain.x * (0.5 + h * 0.5) + Math.sin(rain.y * 2 + i) * 14) % (W + 120) + W + 120) % (W + 120) - 60;
                const y = (hash(i, 63) * DASH_Y + rain.y * (60 + h * 70)) % DASH_Y;
                art.circle(g, x, y, 1.4 + h * 2);
            }
        }
    }
    function vec(g, len, y, color, label) {
        const L = clamp(len, -260, 260);
        if (Math.abs(L) > 3) draw.arrow(g, 0, y, L, y, color, 4);
        else { g.fillStyle = color; art.circle(g, 0, y, 3.5); }
        draw.tag(g, label, Math.max(L, 0) + 9, y, {size: 12, align: "left", color, bg: "rgba(255,255,255,.94)"});
    }
    function vectors(g) {
        const vh = veh(), top = {city: 62, sport: 50, truck: 134, bike: 80}[vh.id], F = st.F, th = slope();
        const kN = v => (Math.abs(v) >= 1000 ? `${fmt(v / 1000, 2)} kN` : `${fmt(v, 0)} N`), fs = 105 / (vh.m * G);
        toScreen(st.x - vh.len / 2, -top);
        g.save(); g.translate(pt.x, pt.y); g.rotate(-th); g.scale(Math.max(0.8, cam.z), Math.max(0.8, cam.z));
        if (st.show.vectors) {
            vec(g, st.v * 3.4, -18, "#15803d", `v = ${fmt(st.v, 1)} m/s`);
            vec(g, st.a * 12, -42, "#ea580c", `a = ${fmt(st.a, 2)} m/s²`);
            vec(g, F.net * fs, -66, "#7c3aed", `F = ${kN(F.net)}`);
        }
        if (st.show.forces) {
            let y = st.show.vectors ? -92 : -18;
            if (F.engine > 1) { vec(g, F.engine * fs, y, "#2563eb", `mühərrik ${kN(F.engine)}`); y -= 24; }
            if (Math.abs(F.resist) > 1) { vec(g, F.resist * fs, y, "#dc2626", `əyləc + sürtünmə ${kN(Math.abs(F.resist))}`); y -= 24; }
            if (Math.abs(F.drag) > 1) { vec(g, F.drag * fs, y, "#0891b2", `hava ${kN(Math.abs(F.drag))}`); y -= 24; }
            if (Math.abs(F.grav) > 1) vec(g, F.grav * fs, y, "#a16207", `ağırlıq∥ ${kN(Math.abs(F.grav))}`);
        }
        g.restore();
    }
    function dim(g, xa, xb, Y, color, label, up) {
        toScreen(xa, Y, pt); toScreen(xb, Y, pt2);
        g.strokeStyle = color; g.lineWidth = 4; g.lineCap = "round";
        g.beginPath(); g.moveTo(pt.x, pt.y); g.lineTo(pt2.x, pt2.y); g.moveTo(pt.x, pt.y - 8); g.lineTo(pt.x, pt.y + 8); g.moveTo(pt2.x, pt2.y - 8); g.lineTo(pt2.x, pt2.y + 8); g.stroke();
        draw.tag(g, label, clamp((pt.x + pt2.x) / 2, 110, W - 110), (pt.y + pt2.y) / 2 + (up ? -20 : 21), {size: 13, bg: color, color: "#ffffff", border: "rgba(255,255,255,.5)"});
    }
    function overlays(g) {
        const vh = veh(), r = st.result;
        if (hz.on && !r && !hz.hit && st.x < hz.x) {
            toScreen(hz.x, FAR - 3);
            const gap = hz.x - st.x;
            draw.tag(g, `maneəyə ${fmt(gap, 1)} m`, clamp(pt.x, 90, W - 90), Math.max(150, pt.y - 172 * Math.min(1.6, Math.max(1, 0.72 / cam.z)) * cam.z), {size: 12});
        }
        if (r) {
            dim(g, r.x0, r.x1, NEAR - 14, "#d97706", `reaksiya yolu ${fmt(r.x1 - r.x0, 1)} m`, false);
            if (r.x2 != null) {
                dim(g, r.x1, r.x2, NEAR - 14, "#dc2626", `əyləc yolu ${fmt(r.x2 - r.x1, 1)} m`, false);
                dim(g, r.x0, r.x2, FAR + 16, "#1d4ed8", `dayanma yolu ${fmt(r.x2 - r.x0, 1)} m`, true);
            }
        }
        if (st.ghost.on) {
            toScreen(st.ghost.x - 2.1, LANE2 - 62);
            draw.tag(g, "Rəqib", clamp(pt.x, 40, W - 40), pt.y, {size: 11, bg: "#7c3aed", color: "#ffffff"});
        }
        if (st.note) {
            toScreen(st.x - vh.len / 2, -({city: 62, sport: 50, truck: 134, bike: 80}[vh.id]) - (st.show.vectors ? 96 : 20) - (st.show.forces ? 90 : 0));
            const y = Math.max(96, pt.y - 8), x = clamp(pt.x, 150, W - 150);
            const box = draw.tag(g, st.note.text, x, y, {size: 14, bg: st.note.bg || "#0f172a", color: "#ffffff", border: "rgba(255,255,255,.4)"});
            if (st.note.frac != null) {
                g.fillStyle = "rgba(15,23,42,.55)"; draw.roundRect(g, box.x, box.y + box.h + 4, box.w, 7, 3.5); g.fill();
                g.fillStyle = "#fbbf24"; draw.roundRect(g, box.x, box.y + box.h + 4, Math.max(7, box.w * clamp(st.note.frac, 0, 1)), 7, 3.5); g.fill();
            }
        }
    }
    stage.on("background", g => {
        art.backdrop(g, W, st.surf, cam.x, stage.time);
        world(g);
        weather(g);
        if ((st.show.vectors || st.show.forces) && st.result?.x2 == null) vectors(g);
        overlays(g);
    });

    // ── maneə və toqquşma ─────────────────────────────────────────────────
    function setHazard(x) {
        debris.length = 0; hz.hit = false; hz.state = "green";
        hz.on = x != null;
        if (!hz.on) return;
        hz.x = x;
        const add = (kind, dx, d, h = 0, s = 1) => debris.push({kind, x: x + dx, d, h, s, vx: 0, vy: 0, vd: 0, rot: 0, vr: 0, fly: false, enter: 0});
        add("cone", 1.1, -22); add("cone", 1.5, 10); add("cone", 2.3, -6);
        add("box", 3.1, -9); add("box", 3.85, 5); add("box", 3.45, -2, 24, 0.9); add("box", 4.7, -14, 0, 0.8); add("box", 4.5, 8, 0, 0.7);
    }
    function trigger() {
        hz.state = "red";
        debris.push({kind: "ball", x: hz.x + 0.55, d: -86, h: 0, s: 1, vx: 0, vy: 0, vd: 0, rot: 0, vr: 0, fly: false, enter: 1});
    }
    function crash(v) {
        hz.hit = true;
        for (const d of debris) {
            d.enter = 0; d.fly = true;
            d.vx = v * fx.rand(0.75, 1.3) + fx.rand(0.5, 2.5); d.vy = fx.rand(170, 430) * Math.min(1.25, 0.45 + v / 14);
            d.vr = fx.rand(-10, 10); d.vd = fx.rand(-40, 40);
        }
        toScreen(st.x + 0.6, -20);
        const power = clamp(v / 14, 0.3, 1.6);
        particles.emit({x: pt.x, y: pt.y, kind: "ring", size: 8, grow: 420 * power, life: 0.4, color: "rgba(255,255,255,.85)"});
        particles.emit({x: pt.x, y: pt.y, count: Math.round(14 * power), kind: "shard", angle: -0.9, spread: 1.6, speed: 380 * power, life: 1.2, size: 5, color: "#d9b27a", gravity: 1100, floor: pt.y + 22});
        for (let i = 0; i < 14; i++) puff(st.x + 0.4 + Math.random() * 2, -6 - Math.random() * 20, v * 0.5 + Math.random() * 3, -30 - Math.random() * 60, 1.1, 8, 34, "214,196,160", 0.5);
        stage.shake(4 + 8 * power, 0.45);
    }
    function confetti() {
        const colors = ["#f59e0b", "#ef4444", "#22c55e", "#3b82f6", "#a855f7"];
        for (const c of colors) particles.emit({x: W / 2, y: 150, count: 16, kind: "shard", angle: -Math.PI / 2, spread: 3.4, speed: 420, life: 2.2, size: 6, color: c, gravity: 520, drag: 0.6, jitter: 260});
    }
    function clear() { marks.length = 0; openMark = null; for (const p of puffs) p.on = false; particles.clear(); body.pitch = body.pv = 0; }

    return {cam, hz, toScreen, snap, setHazard, trigger, crash, confetti, clear, particles};
}
