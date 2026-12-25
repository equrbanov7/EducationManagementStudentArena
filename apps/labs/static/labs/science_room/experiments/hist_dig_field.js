// «Qazıntı və yaş» · xəndək səhnəsi: açılan səth, arxa divarda qatlar, alət, sahə dəftəri (tapıntı kartı və xəritə).
import {COLS, CONTEXTS, KINDS, MAX_DEPTH, SQUARES, STEP, TOOLS, UNITS, WIDTH, squareOf} from "./hist_dig_model.js";

export const X0 = 44, KX = 1.26, GROUND = 172, KY = 2.42, FLOOR = 20;
export const X = x => X0 + x * KX, Y = d => GROUND + d * KY;
const TW = WIDTH * KX, TH = MAX_DEPTH * KY, BOOK = {x: 826, y: 172, w: 354, h: 530};
const MAP = {x: 858, y: 484, w: 306, h: 182};
const mapX = x => MAP.x + x / WIDTH * MAP.w, mapY = d => MAP.y + d / MAX_DEPTH * MAP.h;
export const contextRect = i => ({x: BOOK.x + 16 + (i % 2) * 164, y: 338 + Math.floor(i / 2) * 41, w: 158, h: 36});
export const toolRect = i => ({x: 842 + i * 168, y: 82, w: 158, h: 74});

export function createField({kit, D, stage, sound, trench, state, hooks}) {
    const {draw, fx} = kit, dust = fx.createParticles({z: 30}); dust.max = 260;
    const back = D.landscape(stage.W, GROUND), block = D.block(stage.W, stage.H - GROUND);
    let wall = null, wallSite = null;
    const hand = {x: 420, y: GROUND, vx: 0, speed: 0, tilt: 0.25, active: false, near: 0, contact: 0, t: 0, idle: 0};
    let soundT = 0, hover = -1;
    const T = () => trench();
    const texture = () => { if (wallSite !== T().site) { wallSite = T().site; wall = D.wall(wallSite, TW, TH); } return wall; };
    const surfY = x => Y(T().depthAt(x));
    const openAt = p => T().items.find(it => !it.context && T().isOpen(it) && Math.hypot(p.x - X(it.x), p.y - (Y(it.d) + 8)) < Math.max(20, it.r * KY + 3));

    function begin(p) {
        const it = openAt(p);
        if (it) { hooks.select(it); return null; }
        hand.active = true; hand.x = p.x; hand.y = p.y; hand.t = performance.now(); hand.speed = 0; hooks.touched();
        return {
            move(q) {
                const now = performance.now(), dt = Math.max(4, now - hand.t) / 1000, dx = q.x - hand.x, dy = q.y - hand.y, dist = Math.hypot(dx, dy);
                hand.speed += (dist / dt - hand.speed) * Math.min(1, dt / 0.07); hand.vx = dx; hand.t = now;
                const n = Math.max(1, Math.ceil(dist / 9));
                for (let i = 1; i <= n; i++) {
                    const px = hand.x + dx * i / n, py = hand.y + dy * i / n, x = (px - X0) / KX;
                    if (x < 0 || x > WIDTH || Math.abs(py - surfY(x) - 6) > 64) continue;
                    apply(T().stroke(state.tool, x, dist / n / KX, hand.speed), px);
                }
                hand.x = q.x; hand.y = q.y;
            },
            up() { hand.active = false; hand.speed = 0; hooks.changed(); },
        };
    }
    function apply(r, px) {
        const x = fx.clamp((px - X0) / KX, 1, WIDTH - 1), y = surfY(x);
        if (r.removed > 0.4 && dust.count < 200) { const u = T().site.unitAt(x, T().depthAt(x) + 1); dust.emit({x: px, y: y + 4, kind: "dot", count: state.tool === "trowel" ? 2 : 1, angle: -1.57 + Math.sign(hand.vx) * 0.7, spread: 1.4, speed: 90, life: 0.7, size: 2.6, color: UNITS[u].color, gravity: 320, floor: y + 14}); }
        const now = performance.now();
        if (r.removed > 0.2 && now - soundT > 130) { soundT = now; sound?.play(state.tool === "brush" ? "fizz" : "hiss", {volume: 0.28, pitch: (r.near ? 1.5 : 0.8) + Math.random() * 0.15}); }
        if (r.near) hand.near = 0.5;
        if (r.contact) { if (hand.contact <= 0 && r.over > 0) sound?.play("clink", {volume: 0.5}); hand.contact = 0.35; hand.over = r.over; }
        if (r.broke) { stage.shake(6, 0.3); sound?.play("crack"); dust.emit({x: X(r.broke.x), y: Y(r.broke.d), kind: "shard", count: 14, spread: 3, speed: 200, life: 1.1, size: 5, color: "#b98a5c", gravity: 700, floor: surfY(r.broke.x) + 12}); hooks.broke(r.broke); }
    }
    const buttonAt = p => {
        for (let i = 0; i < 2; i++) { const r = toolRect(i); if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) return 100 + i; }
        if (state.selected) for (let i = 0; i < 6; i++) { const r = contextRect(i); if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) return i; }
        return -1;
    };
    const press = p => { const b = buttonAt(p); if (b >= 100) hooks.tool(b === 100 ? "trowel" : "brush"); else if (b >= 0) hooks.assign(CONTEXTS[b]); };

    function update(dt, real) {
        dust.update(dt); hand.near -= dt; hand.contact -= dt; hand.idle += dt;
        if (hand.active && performance.now() - hand.t > 90) hand.speed *= 0.8;
        hover = stage.pointer.inside ? buttonAt(stage.pointer) : -1;
    }

    function drawTrench(g, t) {
        const tr = T(), s = tr.surf;
        g.drawImage(back, 0, 0, stage.W, GROUND + 40);
        g.fillStyle = "#2a1f14"; g.fillRect(0, GROUND + 12, stage.W, stage.H); g.fillStyle = "#6f5a3c"; g.fillRect(0, GROUND, stage.W, 24); g.drawImage(block, 0, 36, stage.W * 2, (stage.H - GROUND - 18) * 2, 0, GROUND + 18, stage.W, stage.H - GROUND - 18);
        // arxa divar
        g.drawImage(texture(), X0, GROUND, TW, TH);
        const line = off => { g.lineTo(X0, Y(s[0]) + off); for (let i = 0; i < COLS; i++) g.lineTo(X((i + 0.5) * STEP), Y(s[i]) + off); g.lineTo(X0 + TW, Y(s[COLS - 1]) + off); };
        // ipin kölgəsi, kəsik nişanları
        labels(g, tr);
        // döşəmə zolağı: indi üstündə durulan torpağın rəngi
        const at = i => Y(s[Math.max(0, Math.min(COLS - 1, i))]);
        for (let i = 0; i < COLS; i++) {
            const x = (i + 0.5) * STEP, a = X(i * STEP), b = X((i + 1) * STEP) + 0.6, l = (at(i - 1) + at(i)) / 2, q = (at(i) + at(i + 1)) / 2; g.fillStyle = UNITS[tr.site.unitAt(x, Math.min(MAX_DEPTH - 1, s[i] + 0.8))].color;
            g.beginPath(); g.moveTo(a, l); g.lineTo(X(x), at(i)); g.lineTo(b, q); g.lineTo(b, q + FLOOR + 2); g.lineTo(a, l + FLOOR + 2); g.fill();
        }
        g.lineJoin = "round"; g.strokeStyle = "rgba(255,240,205,.2)"; g.lineWidth = 7; g.beginPath(); line(6); g.stroke(); g.strokeStyle = "rgba(20,12,6,.35)"; g.lineWidth = 3; g.beginPath(); line(0); g.stroke();
        // tapıntılar döşəmədən çıxır
        for (const it of tr.items) {
            if (it.context) continue;
            const e = tr.exposure(it); if (e <= 0.02) continue;
            const px = X(it.x), py = Y(it.d) + 6, r = it.r * KY;
            g.save(); g.beginPath(); g.rect(px - r * 1.7, py - r * 2.2, r * 3.4, surfY(it.x) + 16 - (py - r * 2.2)); g.clip();
            g.fillStyle = "rgba(20,10,4,.3)"; g.beginPath(); g.ellipse(px, py + r + 2, r * 1.2, 5, 0, 0, 6.283); g.fill();
            D.find(g, it.kind, px, py, r, {broken: it.health <= 0, dirt: 0.55 * (1 - e)});
            g.restore();
            if (it.health < 1 && it.health > 0) { g.strokeStyle = "#fff4dc"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px - 4, py - r * 0.7); g.lineTo(px + 2, py - r * 0.2); g.lineTo(px - 3, py + r * 0.3); g.stroke(); }
            if (e >= 0.8) {
                const sel = state.selected === it, k = (Math.sin(t * 3 + it.x) + 1) / 2;
                g.strokeStyle = sel ? "#fff" : `rgba(255,232,170,${0.45 + 0.5 * k})`; g.lineWidth = sel ? 3 : 2; g.setLineDash(sel ? [] : [5, 5]); g.beginPath(); g.arc(px, py, r + 9 + k * 2, 0, 6.283); g.stroke(); g.setLineDash([]);
            }
        }
        // açılmamış torpaq
        g.save(); g.beginPath(); line(FLOOR); g.lineTo(X0 + TW, stage.H); g.lineTo(X0, stage.H); g.closePath(); g.clip();
        g.drawImage(block, 0, GROUND, stage.W, stage.H - GROUND); g.restore();
        g.strokeStyle = "rgba(255,226,176,.25)"; g.lineWidth = 1.5; g.beginPath(); line(FLOOR); g.stroke();
        grid(g);
        if (Math.max(...s) < 14) D.text(g, "hələ açılmayıb", X(300), 470, {size: 20, weight: 700, color: "rgba(255,236,205,.8)", align: "center"});
        dust.draw(g);
        if (state.selected) tape(g, state.selected);
    }
    function grid(g) {
        g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(X0 - 12, GROUND - 8); g.lineTo(X0 + TW + 12, GROUND - 8); g.stroke();
        for (let i = 0; i <= 6; i++) { const x = X(i * 100); g.fillStyle = "#c9a26a"; g.fillRect(x - 3, GROUND - 20, 6, 24); g.fillStyle = "#b23a2a"; g.fillRect(x - 3, GROUND - 20, 6, 6); if (i < 6) draw.tag(g, SQUARES[i], x + 63, GROUND - 24, {size: 14, bg: "rgba(255,250,235,.95)", color: "#5a3415"}); }
        for (let d = 0; d <= 200; d += 20) { const y = Y(d); g.fillStyle = (d / 20) % 2 ? "#f6f1e6" : "#b23a2a"; if (d < 200) g.fillRect(X0 - 12, y, 8, 20 * KY); if (d % 40 === 0) D.text(g, String(d), X0 - 16, y + 5, {size: 13, weight: 700, color: "#f7ead0", align: "right"}); }
    }
    function labels(g, tr) {
        const {site} = tr, tags = [["L1", 8], ["L2", 8], ["L3", 8], ["L4", 8], ["L5", 8], ["P", site.pit.x]];
        for (const [u, x0] of tags) {
            const i = u === "P" ? 0 : Number(u[1]) - 1;
            for (const x of u === "P" ? [x0] : [x0 + 6, 130, 292, 470, 588]) {
                const a = u === "P" ? 92 : i ? site.boundary(i - 1, x) : 0, b = u === "P" ? 110 : site.boundary(i, x), d = (a + b) / 2;
                if (tr.depthAt(x) < d + 6 || (u !== "P" && site.unitAt(x, d) !== u)) continue;
                const w = u === "P" ? 58 : 22; g.fillStyle = "#fffaf0"; draw.roundRect(g, X(x) - w / 2, Y(d) - 10, w, 20, 4); g.fill(); g.strokeStyle = "rgba(60,36,14,.6)"; g.lineWidth = 1; g.stroke();
                D.text(g, u === "P" ? "quyu" : u[1], X(x), Y(d) + 5, {size: 14, weight: 800, color: "#5a3415", align: "center"}); break;
            }
        }
    }
    function tape(g, it) {
        const px = X(it.x), py = Y(it.d) + 6, edge = X(Math.floor(it.x / 100) * 100);
        g.strokeStyle = "#ffd34d"; g.lineWidth = 3; g.beginPath(); g.moveTo(px, GROUND - 8); g.lineTo(px, py - it.r * KY - 8); g.moveTo(edge, py); g.lineTo(px - it.r * KY - 10, py); g.stroke();
        draw.tag(g, `${it.d} sm`, px, (GROUND + py) / 2 - 8, {size: 14, bg: "#ffd34d", color: "#3a2606"});
    }
    function drawHand(g, t) {
        const over = hand.active; let x = hand.x, y = hand.y;
        const tx = (x - X0) / KX;
        if (over) { if (tx > 0 && tx < WIDTH && Math.abs(y - surfY(tx) - 6) < 64) y = surfY(tx) + 12; hand.tilt += (fx.clamp(hand.vx * 0.05, -0.5, 0.5) + 0.12 - hand.tilt) * 0.2; }
        else if (stage.pointer.inside && stage.pointer.x > X0 && stage.pointer.x < X0 + TW && stage.pointer.y > GROUND - 40) { hand.x = x = stage.pointer.x; hand.y = y = stage.pointer.y; if (openAt(stage.pointer)) return; const q = surfY((x - X0) / KX); if (Math.abs(y - q - 6) < 64) y = q + 12; hand.tilt = 0.22; }
        else if (!state.touched) { x = X(300) + Math.sin(t * 1.7) * 150; y = GROUND + 12; hand.tilt = Math.cos(t * 1.7) * 0.35; if (Math.random() < 0.25 && !stage.paused) dust.emit({x, y, count: 1, speed: 50, spread: 2, life: 0.6, size: 2, color: "#8a744f", gravity: 260}); }
        else return;
        D.tool(g, state.tool, x, y, {tilt: hand.tilt});
        if (!over) return;
        // əl sürəti: yaşıl zona — təhlükəsiz
        const k = Math.min(1.5, hand.speed / TOOLS[state.tool].limit), bx = fx.clamp(x + 26, 50, 700), by = Math.max(64, y - 62), danger = k > 1;
        g.fillStyle = "rgba(30,20,10,.85)"; draw.roundRect(g, bx, by, 92, 16, 8); g.fill(); g.fillStyle = danger ? "#ff6a4d" : "#8fd07a"; draw.roundRect(g, bx + 3, by + 3, Math.max(6, 86 * k / 1.5), 10, 5); g.fill(); g.fillStyle = "#fff"; g.fillRect(bx + 3 + 86 / 1.5, by, 2, 16);
        const msg = hand.contact > 0 && danger ? "Yavaş! Əşyaya toxunursunuz" : hand.near > 0 ? "yaxında nəsə var" : "";
        if (msg) draw.tag(g, msg, fx.clamp(x, 160, 690), by - 18, {size: 14, bg: danger && hand.contact > 0 ? "#a82a1c" : "rgba(40,26,12,.92)", color: "#fff6e4"});
    }
    function drawBook(g, t) {
        ["trowel", "brush"].forEach((n, i) => {
            const r = toolRect(i), on = state.tool === n; g.fillStyle = on ? "#7a3f1d" : hover === 100 + i ? "rgba(255,252,242,.98)" : "rgba(251,243,226,.92)"; draw.roundRect(g, r.x, r.y, r.w, r.h, 12); g.fill(); g.strokeStyle = on ? "#ffd9a0" : "rgba(110,76,36,.6)"; g.lineWidth = 2; g.stroke();
            g.save(); draw.roundRect(g, r.x, r.y, r.w, r.h, 12); g.clip(); D.tool(g, n, r.x + 30, r.y + 66, {tilt: 0.35, s: 0.66}); g.restore();
            D.text(g, TOOLS[n].name, r.x + 74, r.y + 32, {size: 17, weight: 800, color: on ? "#fff3dc" : "#40280f"}); D.text(g, n === "trowel" ? "tez, qaba" : "yavaş, zərif", r.x + 74, r.y + 53, {size: 13, color: on ? "#f8dfb8" : "#6b5233"});
        });
        D.paper(g, BOOK.x, BOOK.y, BOOK.w, BOOK.h, {lines: false});
        g.fillStyle = "rgba(178,58,42,.35)"; g.fillRect(BOOK.x + 10, BOOK.y + 8, 1.5, 274);
        const it = state.selected, done = T().items.filter(i => i.context).length;
        D.text(g, "Sahə dəftəri", BOOK.x + 20, BOOK.y + 28, {size: 18, weight: 800}); D.text(g, `xəritədə ${done} / ${T().items.length}`, BOOK.x + BOOK.w - 16, BOOK.y + 28, {size: 14, color: "#7a5a34", align: "right"});
        if (it) {
            const K = KINDS[it.kind];
            g.fillStyle = "#efe3c8"; draw.roundRect(g, BOOK.x + 18, BOOK.y + 42, 104, 100, 8); g.fill(); D.find(g, it.kind, BOOK.x + 70, BOOK.y + 92, 32, {broken: it.health <= 0, year: String(T().site.coin)});
            D.text(g, K.name, BOOK.x + 134, BOOK.y + 62, {size: 17, weight: 800}); D.text(g, `kvadrat ${squareOf(it.x)}, dərinlik ${it.d} sm`, BOOK.x + 134, BOOK.y + 84, {size: 14, weight: 700, color: "#8a3b12"});
            D.para(g, it.health <= 0 ? "Sınıb: yalnız parçaları qalıb." : K.sample ? "Üzvi maddə: karbon-14 üçün nümunə." : K.vessel ? "Bütöv qab: tipinə görə yaşı deyə bilər." : it.kind === "coin" ? `Üstündəki il: ${T().site.coin}.` : K.about, BOOK.x + 134, BOOK.y + 106, 208, {size: 13.5});
            D.text(g, "Hansı qatdandır? Divardakı izə baxın:", BOOK.x + 18, BOOK.y + 160, {size: 14, weight: 700});
            CONTEXTS.forEach((u, i) => D.button(g, contextRect(i), u === "P" ? "Quyu dolğusu" : UNITS[u].name, {swatch: UNITS[u].color, hover: hover === i}));
        } else {
            const hints = ["Torpağı yuxarıdan aşağı, qat-qat açın.", "Mala tez aparır, amma əşyaya dəyəndə sındırır.", "«Yaxında nəsə var» görünəndə fırçaya keçin və əli yavaşladın.", "Tapıntı açılanda üstünə basın: ölçü lenti yerini göstərəcək."];
            let y = BOOK.y + 62; hints.forEach((h, i) => { g.fillStyle = "#b23a2a"; g.beginPath(); g.arc(BOOK.x + 26, y - 5, 3.5, 0, 6.283); g.fill(); y = D.para(g, h, BOOK.x + 40, y, 296, {size: 15}) + 31; });
        }
        // kəsik xəritəsi
        D.text(g, "Kəsik üzrə xəritə", MAP.x - 22, MAP.y - 9, {size: 14, weight: 800});
        g.fillStyle = "#fffdf6"; g.fillRect(MAP.x, MAP.y, MAP.w, MAP.h); g.strokeStyle = "rgba(90,66,36,.28)"; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 6; i++) { g.moveTo(mapX(i * 100), MAP.y); g.lineTo(mapX(i * 100), MAP.y + MAP.h); } for (let d = 0; d <= 200; d += 50) { g.moveTo(MAP.x, mapY(d)); g.lineTo(MAP.x + MAP.w, mapY(d)); } g.stroke();
        for (let d = 0; d <= 200; d += 50) D.text(g, String(d), MAP.x - 4, mapY(d) + 5, {size: 13, color: "#7a5a34", align: "right"});
        SQUARES.forEach((q, i) => D.text(g, q, mapX(i * 100 + 50), MAP.y + MAP.h + 16, {size: 13, weight: 700, color: "#7a5a34", align: "center"}));
        g.strokeStyle = "#8a744f"; g.setLineDash([4, 3]); g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i < COLS; i += 2) g.lineTo(mapX(i * STEP), mapY(T().surf[i])); g.stroke(); g.setLineDash([]);
        for (const f of T().items) if (f.context) { g.fillStyle = UNITS[f.context].color; g.strokeStyle = "#2b1a0a"; g.lineWidth = 1.5; g.beginPath(); g.arc(mapX(f.x), mapY(f.d), 6.5, 0, 6.283); g.fill(); g.stroke(); }
        if (it) { g.strokeStyle = "#d4573e"; g.lineWidth = 2.5; g.beginPath(); g.arc(mapX(it.x), mapY(it.d), 9 + Math.sin(t * 5) * 1.5, 0, 6.283); g.stroke(); }
    }
    return {
        update, begin, press, buttonAt, openAt, dust,
        hitTrench: p => p.x > X0 - 6 && p.x < X0 + TW + 6 && p.y > GROUND - 30 && p.y < stage.H,
        draw(g, t) { drawTrench(g, t); drawBook(g, t); drawHand(g, t); },
        lifted(it) { dust.emit({x: X(it.x), y: Y(it.d), count: 16, kind: "dot", spread: 6.283, speed: 110, life: 0.7, size: 3, color: "#ffe1a0"}); },
    };
}
