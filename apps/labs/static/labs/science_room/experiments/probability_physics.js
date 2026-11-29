// Riyaziyyat · Ehtimal təcrübəsi — aparatların hərəkəti (vizual fizika). Nəticə ƏVVƏLCƏDƏN modeldən
// (crypto RNG) seçilir; animasiya yalnız onu göstərir: zərlər masada sıçrayır (g = 1500 px/s², zərbədə
// bərpa əmsalı 0,42, sürtünmə e^(−3,2t)), fırlanır və dayananda seçilmiş üzü göstərir; sikkə havada
// çevrilir (ω ≈ 20–30 rad/s) və seçilmiş üzü ilə düşür; fırfıra seçilmiş sektordakı bərabər paylanmış
// bucaqda kub yumşalma ilə dayanır; qabdan kürə çıxır və geri qayıdır (qaytarmaqla çəkiliş).
import {FELT, SPIN, JAR, drawDie, drawCoin, drawSpinner, drawJar, drawBall, jarLayout} from "./probability_scene.js";
import {BALLS, rng} from "./probability_model.js";

const TAU = Math.PI * 2;
const DIE = 54, COIN_R = 34;
const vis = {int: n => Math.floor(Math.random() * n)};   // yalnız vizual titrəmə üçün

export function createDevices({onReveal}) {
    const dev = {
        kind: "dice", dice: [], coins: [],
        spin: {angle: 0, anim: null, sectors: [90, 90, 180]},
        urn: {list: [], shake: 0, anim: null, t: 0},
        anim: null,       // {kind, outcome, revealed, speed}
        get busy() { return !!dev.anim; },
    };

    dev.sync = function (setup, space, last) {
        dev.kind = setup.kind;
        if (setup.kind === "dice" || setup.kind === "coins") {
            const key = setup.kind, arr = dev[key];
            while (arr.length < setup.n) arr.push(body(arr.length, setup.n, key));
            arr.length = setup.n;
            const faces = last != null && last < space.size ? space.faces(last) : null;
            arr.forEach((b, j) => {
                if (key === "dice") b.face = faces ? faces[j] : b.face || 1 + j;
                else { b.final = faces ? faces[j] : 1; b.phi = b.final ? 0 : Math.PI; }
            });
        }
        if (setup.kind === "spinner") dev.spin.sectors = setup.sectors.slice();
        if (setup.kind === "urn") dev.urn.list = mixList(setup.urn);
    };
    function body(j, n, key) {
        const cx = FELT.x + FELT.w / 2, cy = FELT.y + FELT.h / 2 + 10;
        return {x: cx + (j - (n - 1) / 2) * 110, y: cy + (j % 2 ? 30 : -20), z: 0, vx: 0, vy: 0, vz: 0,
            a: (j - 1) * 0.3, va: 0, face: 1 + j, final: 1, phi: 0, vphi: 0, rolling: false, ft: 0, t: 0, key};
    }
    /** Qabdakı kürələrin sırasını deterministik qarışdır (yerləşmə sabit qalsın). */
    function mixList(counts) {
        const list = [];
        counts.forEach((c, i) => { for (let k = 0; k < c; k++) list.push(i); });
        let seed = counts.reduce((a, c, i) => a * 31 + c * (i + 7), 17);
        for (let i = list.length - 1; i > 0; i--) {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            const j = seed % (i + 1);
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    }

    // ── atış (bir sınaq) ─────────────────────────────────────────────────
    dev.start = function (setup, space, outcome, {flick = null, speed = 1} = {}) {
        dev.anim = {kind: setup.kind, outcome, revealed: false, speed, t: 0};
        if (setup.kind === "dice" || setup.kind === "coins") {
            const faces = space.faces(outcome);
            dev[setup.kind].forEach((b, j) => {
                b.final = faces[j];
                const cx = FELT.x + FELT.w / 2, cy = FELT.y + FELT.h / 2;
                let vx, vy;
                if (flick && flick.body === b) ({vx, vy} = flick);
                else {
                    const ang = Math.atan2(cy - b.y, cx - b.x) + (Math.random() - 0.5) * 1.6;
                    const sp = (setup.kind === "dice" ? 520 : 160) + Math.random() * 260;
                    vx = Math.cos(ang) * sp; vy = Math.sin(ang) * sp;
                }
                const lim = setup.kind === "dice" ? 1500 : 420, m = Math.hypot(vx, vy);
                if (m > lim) { vx *= lim / m; vy *= lim / m; }
                Object.assign(b, {vx, vy, rolling: true, t: 0, ft: 0, land: null});
                if (setup.kind === "dice") Object.assign(b, {vz: 300 + Math.random() * 200, va: (Math.random() - 0.5) * 22});
                else Object.assign(b, {vz: 560 + Math.random() * 140, vphi: (20 + Math.random() * 10) * (Math.random() < 0.5 ? -1 : 1)});
            });
        } else if (setup.kind === "spinner") {
            const s = dev.spin, sec = setup.sectors;
            let c0 = 0;
            for (let i = 0; i < outcome; i++) c0 += sec[i];
            const u = c0 + sec[outcome] * (0.06 + 0.88 * rng.float());          // sektor daxilində bərabər
            const cur = ((s.angle * 180 / Math.PI) % 360 + 360) % 360;
            const dir = flick && flick.omega < 0 ? -1 : 1;
            const turns = speed > 1 ? 1 : 3 + Math.min(4, Math.floor(Math.abs(flick?.omega || 9) / 6));
            let rot = ((-u - cur) % 360 + 720) % 360;                            // saat əqrəbi istiqamətində
            if (dir < 0) rot -= 360;
            rot += dir * 360 * turns;
            s.anim = {a0: s.angle, rot: rot * Math.PI / 180, T: (speed > 1 ? 1.1 : 2.6 + turns * 0.25), t: 0};
        } else {
            dev.urn.anim = {ci: outcome, t: 0, T: speed > 1 ? 0.9 : 1.6};
        }
    };
    /** Sürətli seriya: animasiyasız nəticəni göstər (yüngül titrəmə ilə). */
    dev.showFast = function (setup, space, outcome) {
        if (setup.kind === "dice" || setup.kind === "coins") {
            const faces = space.faces(outcome);
            dev[setup.kind].forEach((b, j) => {
                if (setup.kind === "dice") { b.face = faces[j]; b.z = 4 + vis.int(10); b.a += (Math.random() - 0.5) * 0.5; }
                else { b.final = faces[j]; b.phi = faces[j] ? 0 : Math.PI; b.z = 4 + vis.int(12); }
            });
        } else if (setup.kind === "spinner") {
            const sec = setup.sectors;
            let c0 = 0;
            for (let i = 0; i < outcome; i++) c0 += sec[i];
            dev.spin.angle = -(c0 + sec[outcome] * (0.1 + 0.8 * Math.random())) * Math.PI / 180;
        } else {
            dev.urn.shake = 0.6;
            dev.urn.flash = {ci: outcome, t: 0.12};
        }
    };
    dev.settleFast = function () {
        for (const b of [...dev.dice, ...dev.coins]) { b.z = 0; b.a = Math.round(b.a / (Math.PI / 2)) * (Math.PI / 2); }
        dev.urn.shake = 0;
    };

    // ── yeniləmə ─────────────────────────────────────────────────────────
    dev.update = function (dt0, real) {
        dev.urn.t += real;
        if (dev.urn.flash) { dev.urn.flash.t -= real; if (dev.urn.flash.t <= 0) dev.urn.flash = null; }
        if (!dev.anim) { dev.urn.shake = Math.max(0, dev.urn.shake - real * 3); idleSettle(real); return; }
        const dt = dt0 * dev.anim.speed;
        if (dt === 0) return;
        dev.anim.t += dt;
        const k = dev.anim.kind;
        if (k === "dice") stepDice(dt);
        else if (k === "coins") stepCoins(dt);
        else if (k === "spinner") stepSpin(dt);
        else stepUrn(dt);
    };
    function idleSettle(real) {
        for (const b of dev.dice) {
            const target = Math.round(b.a / (Math.PI / 2)) * (Math.PI / 2);
            b.a += (target - b.a) * Math.min(1, real * 8);
        }
    }
    function walls(b, r) {
        if (b.x < FELT.x + r) { b.x = FELT.x + r; b.vx = Math.abs(b.vx) * 0.6; b.va = (b.va || 0) + b.vy * 0.004; }
        if (b.x > FELT.x + FELT.w - r) { b.x = FELT.x + FELT.w - r; b.vx = -Math.abs(b.vx) * 0.6; b.va = (b.va || 0) - b.vy * 0.004; }
        if (b.y < FELT.y + r) { b.y = FELT.y + r; b.vy = Math.abs(b.vy) * 0.6; }
        if (b.y > FELT.y + FELT.h - r) { b.y = FELT.y + FELT.h - r; b.vy = -Math.abs(b.vy) * 0.6; }
    }
    function collide(arr, minD) {
        for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
            const a = arr[i], b = arr[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
            if (d >= minD || d < 1e-6) continue;
            const nx = dx / d, ny = dy / d, push = (minD - d) / 2;
            a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
            const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rel < 0) { const imp = -rel * 0.9; a.vx -= nx * imp; a.vy -= ny * imp; b.vx += nx * imp; b.vy += ny * imp; }
        }
    }
    function stepDice(dt) {
        let moving = false;
        for (const b of dev.dice) {
            if (!b.rolling) continue;
            b.t += dt;
            b.vz -= 1500 * dt; b.z += b.vz * dt;
            if (b.z <= 0) {
                b.z = 0;
                if (b.vz < -90) { b.vz = -b.vz * 0.42; b.va *= 0.75; b.face = 1 + vis.int(6); } else b.vz = 0;
            }
            if (b.z === 0) { const f = Math.exp(-3.2 * dt); b.vx *= f; b.vy *= f; b.va *= Math.exp(-3.5 * dt); }
            b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
            walls(b, DIE / 2);
            b.ft -= dt;
            const speed = Math.hypot(b.vx, b.vy);
            if (b.ft <= 0 && (b.z > 3 || speed > 90)) { b.face = 1 + (b.face + vis.int(5)) % 6; b.ft = 0.045 + Math.random() * 0.05; }
            if ((b.z === 0 && b.vz === 0 && speed < 28 && Math.abs(b.va) < 1.2) || b.t > 3.4) {
                Object.assign(b, {rolling: false, z: 0, vx: 0, vy: 0, va: 0, face: b.final});
            } else moving = true;
        }
        collide(dev.dice, DIE + 2);
        if (!moving) finish();
    }
    function stepCoins(dt) {
        let moving = false;
        for (const b of dev.coins) {
            if (!b.rolling) continue;
            b.t += dt;
            if (!b.land) {
                b.vz -= 1500 * dt; b.z += b.vz * dt; b.phi += b.vphi * dt;
                b.x += b.vx * dt; b.y += b.vy * dt;
                walls(b, COIN_R);
                if (b.z <= 0 && b.vz < 0) {
                    // seçilmiş üzə ən yaxın bucaq: gerb → 2πk, rəqəm → π + 2πk
                    const base = b.final ? 0 : Math.PI, k = Math.round((b.phi - base) / TAU);
                    b.land = {phi0: b.phi, phiT: base + k * TAU, t: 0};
                    b.z = 0;
                }
                moving = true;
            } else {
                b.land.t += dt;
                const tau = Math.min(1, b.land.t / 0.45);
                const e = 1 - Math.pow(1 - tau, 3);
                b.phi = b.land.phi0 + (b.land.phiT - b.land.phi0) * e + Math.sin(tau * 14) * (1 - tau) * 0.5;
                b.z = Math.abs(Math.sin(tau * 9)) * (1 - tau) * 14;
                const f = Math.exp(-6 * dt); b.vx *= f; b.vy *= f; b.x += b.vx * dt; b.y += b.vy * dt; walls(b, COIN_R);
                if (tau >= 1) Object.assign(b, {rolling: false, z: 0, phi: b.land.phiT, land: null});
                else moving = true;
            }
        }
        collide(dev.coins, COIN_R * 2 + 4);
        if (!moving) finish();
    }
    function stepSpin(dt) {
        const s = dev.spin, a = s.anim;
        if (!a) return finish();
        a.t += dt;
        const tau = Math.min(1, a.t / a.T);
        s.angle = a.a0 + a.rot * (1 - Math.pow(1 - tau, 3));
        if (tau >= 1) { s.angle = a.a0 + a.rot; s.anim = null; finish(); }
    }
    function stepUrn(dt) {
        const u = dev.urn, a = u.anim;
        if (!a) return finish();
        a.t += dt;
        const f = a.t / a.T;
        u.shake = f < 0.3 ? 1 - f / 0.3 * 0.3 : 0;
        if (f >= 0.5 && !dev.anim.revealed) reveal();
        if (f >= 1) { u.anim = null; finish(); }
    }
    function reveal() { if (!dev.anim.revealed) { dev.anim.revealed = true; onReveal(dev.anim.outcome); } }
    function finish() { const a = dev.anim; if (!a) return; dev.anim = null; if (!a.revealed) onReveal(a.outcome); }

    // ── çəkiliş ──────────────────────────────────────────────────────────
    dev.draw = function (g, {hover, drag, jarActive, sectorHL}) {
        if (dev.kind === "dice") {
            dev.dice.slice().sort((a, b) => a.z - b.z).forEach(b =>
                drawDie(g, b.x, b.y, {size: DIE, angle: b.a, face: b.face, z: b === drag ? 26 : b.z, glow: hover === b}));
        } else if (dev.kind === "coins") {
            dev.coins.slice().sort((a, b) => a.z - b.z).forEach(b =>
                drawCoin(g, b.x, b.y, {r: COIN_R, phi: b.phi, z: b === drag ? 30 : b.z, glow: hover === b}));
        } else if (dev.kind === "spinner") {
            drawSpinner(g, {angle: dev.spin.angle, sectors: dev.spin.sectors, hoverHandle: hover?.handle ?? -1, editing: hover?.handle != null, highlight: sectorHL});
        } else {
            const u = dev.urn, a = u.anim;
            const list = u.list.map(ci => ci);
            let hidden = -1;
            if (a && a.t / a.T > 0.3 && a.t / a.T < 0.95) hidden = list.lastIndexOf(a.ci);
            const balls = jarLayout(list, u.shake, u.t).map((b, i) => ({...b, glow: hover?.ball === i}));
            drawJar(g, balls.filter((_, i) => i !== hidden && i !== drag?.from), {shake: u.shake, active: jarActive, t: u.t});
            if (a && hidden >= 0) {
                const f = a.t / a.T, top = JAR.bottom - JAR.h;
                const up = f < 0.55 ? (f - 0.3) / 0.25 : f < 0.8 ? 1 : 1 - (f - 0.8) / 0.15;
                const src = balls[hidden];
                const y = src.y + (top - 70 - src.y) * Math.max(0, Math.min(1, up));
                drawBall(g, JAR.x, y, 14 + 12 * Math.max(0, Math.min(1, up)), BALLS[a.ci].color, {glow: up >= 1});
            }
            if (u.flash) drawBall(g, JAR.x, JAR.bottom - JAR.h - 70, 22, BALLS[u.flash.ci].color);
        }
    };
    /** Səhnə nöqtəsində nə var: zər/sikkə gövdəsi, fırfıra dəstəyi/diski, qabdakı kürə. */
    dev.pick = function (p) {
        if (dev.kind === "dice" || dev.kind === "coins") {
            const arr = dev[dev.kind].slice().sort((a, b) => b.z - a.z);
            return arr.find(b => Math.hypot(p.x - b.x, p.y - b.y) < (dev.kind === "dice" ? DIE * 0.62 : COIN_R + 6)) || null;
        }
        if (dev.kind === "spinner") {
            let c = 0;
            const sec = dev.spin.sectors;
            for (let i = 0; i < sec.length - 1; i++) {
                c += sec[i];
                const a = -Math.PI / 2 + dev.spin.angle + c * Math.PI / 180;
                if (Math.hypot(p.x - (SPIN.x + Math.cos(a) * (SPIN.r + 2)), p.y - (SPIN.y + Math.sin(a) * (SPIN.r + 2))) < 15) return {handle: i};
            }
            return Math.hypot(p.x - SPIN.x, p.y - SPIN.y) < SPIN.r + 8 ? {disc: true} : null;
        }
        const balls = jarLayout(dev.urn.list);
        const i = balls.findIndex(b => Math.hypot(p.x - b.x, p.y - b.y) < b.r + 2);
        if (i >= 0) return {ball: i, ci: balls[i].ci};
        const top = JAR.bottom - JAR.h;
        return p.x > JAR.x - JAR.w / 2 && p.x < JAR.x + JAR.w / 2 && p.y > top && p.y < JAR.bottom ? {jar: true} : null;
    };
    return dev;
}
