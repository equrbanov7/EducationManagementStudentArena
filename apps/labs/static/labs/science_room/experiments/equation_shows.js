// Kimya · Reaksiya konstruktoru — xüsusi nümayişlər (hər biri öz qurğusu ilə):
//   alkali    — qələvi metal suda: kürəcik fışıltı ilə qaçır, fenolftalein moruğu olur, sonda «pop»/partlayış
//   balloon   — «guruldayan qaz»: 2 həcm H₂ + 1 həcm O₂ ilə dolu şar şamdan partlayır
//   thermite  — termit: qığılcım fəvvarəsi, ərimiş dəmir qum üstünə axır və soyuduqca rəngi dəyişir
//   mgburn    — maqnezium lenti gözqamaşdıran ağ alovla yanır, ağ MgO tozu qalır
//   elephant  — «fil diş pastası»: köpük sütunu silindrdən püskürür
//   volcano   — ammonium dixromat «vulkanı»: qığılcım, böyüyən yaşıl Cr₂O₃ konusu
//   snake     — şəkər + qatı H₂SO₄: qara kömür «ilanı» qabdan qalxır
//   bubbles   — metan köpükləri qalxır və şam alovunda od kürəsi kimi yanır
//   flametest — alov sınağı: məftil ilgəkdəki duz alovu metalın rənginə boyayır
export function createShows(A) {
    const {S, G, P, kit, stage, BENCH, VX, CLEAR} = A, {draw, fx} = kit;
    const rnd = fx.rand, E = fx.ease.inOutCubic;
    const liquid = t => t.look.st === "aq" || t.look.st === "l";
    const sphere = (g, x, y, r, color) => {
        const grad = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.4, color); grad.addColorStop(1, fx.mix(color, "#000000", 0.4));
        g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    };
    const tray = (g, w, color = "#d9c9a3") => {
        draw.shadow(g, VX, BENCH + 2, w * 1.2, 0.22);
        g.fillStyle = "#56616e"; draw.roundRect(g, VX - w / 2, BENCH - 16, w, 16, 4); g.fill();
        g.fillStyle = color; g.fillRect(VX - w / 2 + 5, BENCH - 20, w - 10, 7);
    };

    // ── qələvi metal + su ───────────────────────────────────────────────────
    const TW = 300, TH = 116;
    const alkali = {
        init() { S.d = {level: 0, pink: 0, ball: null, spots: [], popped: false, clock: 0}; },
        surface() { return BENCH - 2 - TH * 0.6 * S.d.level; },
        inlet() { return {x: VX - 70, y: BENCH - TH - 60, to: () => this.surface()}; },
        hot() { const b = S.d.ball; return b ? {x: b.x, y: b.y} : {x: VX, y: this.surface()}; },
        order(tiles) { return tiles.slice().sort((a, b) => liquid(b) - liquid(a)); },
        add(tile) {
            if (liquid(tile)) return A.pour(tile, this.inlet(), dk => { S.d.level = Math.min(1, S.d.level + dk); });
            return A.drop(tile, {x: VX + 50, y: BENCH - TH - 70}, () => ({x: VX + 50, y: this.surface() - 3, sink: false}), {count: 1});
        },
        landed(pc) {
            const el = pc.tile.f.source;
            S.d.ball = {x: pc.x, y: pc.y, r: 11, a: -0.4, color: pc.color, speed: {Li: 46, Na: 170, K: 230}[el] || 120, el};
            A.play("drop"); P.emit({x: pc.x, y: pc.y, count: 6, kind: "drop", color: "rgba(220,238,250,.9)", angle: -Math.PI / 2, spread: 1.8, speed: 130, gravity: 700, life: 0.5, size: 2.6});
        },
        update(dt) {
            const d = S.d, b = d.ball, v = S.vis, sy = this.surface();
            d.pink = E(Math.min(1, S.p * 1.25));
            if (!b) return;
            b.a += rnd(-1, 1) * dt * (b.el === "Li" ? 2 : 9);
            b.x += Math.cos(b.a) * b.speed * dt * (0.5 + S.rate); b.y = sy - b.r * 0.45 + Math.sin(stage.time * 30) * 0.8;
            const lim = TW / 2 - 16 - b.r;
            if (b.x < VX - lim) { b.x = VX - lim; b.a = rnd(-0.6, 0.6); } else if (b.x > VX + lim) { b.x = VX + lim; b.a = Math.PI + rnd(-0.6, 0.6); }
            b.r = 2 + 9 * Math.pow(1 - S.p, 0.5);
            d.clock += dt;
            if (d.clock > 0.06) { d.clock = 0; d.spots.push({x: b.x, t: 0}); if (d.spots.length > 40) d.spots.shift(); }
            for (const s of d.spots) s.t += dt;
            if (Math.random() < dt * 40) P.emit({x: b.x + rnd(-b.r, b.r), y: sy, kind: "bubble", size: rnd(1.2, 2.6), vy: -rnd(20, 60), life: 0.35});
            if (Math.random() < dt * 8) P.emit({x: b.x, y: sy - 8, kind: "smoke", color: "rgba(244,247,250,.45)", vy: -rnd(30, 60), size: 5, grow: 12, life: 1.2});
            const burning = v.flame && (b.el === "K" || S.p > 0.5);
            if (burning && Math.random() < dt * 30) P.emit({x: b.x, y: sy - b.r, kind: "spark", color: v.flame, angle: -Math.PI / 2, spread: 2.4, speed: 190, gravity: 520, life: 0.45, size: 2.6});
            b.burning = burning;
            A.loop("fizz", 0.5 + 0.4 * S.rate, b.el === "Li" ? 0.7 : 1.1);
            if (Math.random() < dt * 3) A.play("sizzle", {volume: 0.25, pitch: rnd(0.8, 1.4)});
            A.gasTag(dt, b.x, sy - 50);
            if (S.p > 0.95 && !d.popped) {
                d.popped = true;
                if (v.boom) { A.boom(b.x, sy - 6, v.boom, v.flame || "#ffd27a", {smoke: "rgba(240,240,240,.5)"}); P.emit({x: b.x, y: sy, count: 22, kind: "drop", color: "rgba(232,64,143,.75)", angle: -Math.PI / 2, spread: 2.2, speed: 330, gravity: 800, life: 1, size: 3, floor: BENCH}); }
                d.ball = null;
            }
        },
        draw(g) {
            const d = S.d, sy = this.surface();
            draw.vessel(g, {type: "beaker", x: VX, y: BENCH - 2, w: TW, h: TH, level: 0.6 * d.level, color: fx.mix(CLEAR, "#e8408f", d.pink * 0.8), alpha: 0.42 + d.pink * 0.3, t: stage.time, agitation: 1 + S.rate * 2});
            g.save(); draw.vesselShape("beaker", VX, BENCH - 2, TW, TH).path(g); g.closePath(); g.clip();
            for (const s of d.spots) { const k = Math.min(1, s.t / 2.6); g.fillStyle = `rgba(232,64,143,${0.3 * (1 - k)})`; g.beginPath(); g.ellipse(s.x, sy + 8 + k * 26, 10 + k * 26, 6 + k * 22, 0, 0, 6.283); g.fill(); }
            g.restore();
            if (d.level > 0.5 && (S.state === "idle" || S.state === "adding")) draw.tag(g, "su + fenolftalein", VX, BENCH - TH - 16, {size: 12});
        },
        front(g) {
            const b = S.d.ball;
            if (!b) return;
            sphere(g, b.x, b.y, b.r, b.color);
            if (b.burning) { G.glow(g, b.x, b.y - 8, 44, S.vis.flame, 0.6); G.flame(g, b.x, b.y - b.r * 0.6, 22, 46, S.vis.flame, stage.time, 2); }
        },
    };

    // ── hidrogen + oksigen şarı ─────────────────────────────────────────────
    const balloon = {
        init() { S.d = {r: 0, y: 290, candle: {x: 120, y: 250}, popped: false, lit: 0}; },
        inlet() { return {x: VX, y: BENCH - 40}; },
        hot() { return {x: VX, y: S.d.y}; },
        add(tile) { const big = tile.f.source === "H2"; return A.gas(tile, {x: VX, y: S.d.y + S.d.r + 16}, dk => { S.d.r += dk * (big ? 46 : 23); }, {dur: big ? 1.6 : 0.9}); },
        begin() {
            const d = S.d;
            A.unhose(); d.lit = 1; A.play("zap", {volume: 0.3});
            A.move(d.candle, {x: VX - d.r - 34, y: d.y - 6}, 1.3, fx.ease.inOutCubic).then(() => {
                d.popped = true;
                A.boom(VX, d.y, S.vis.boom, "#ffb347", {shards: 18, shardColor: "#e23b4f", smoke: "rgba(238,243,248,.5)"});
                P.emit({x: VX, y: d.y, count: 26, kind: "smoke", color: "rgba(240,246,250,.55)", angle: 0, spread: 6.283, speed: 170, drag: 1.4, size: 16, grow: 24, life: 1.9, jitter: 30});
                P.emit({x: VX, y: d.y, count: 30, kind: "drop", color: "rgba(170,210,240,.85)", angle: -Math.PI / 2, spread: 6.283, speed: 260, gravity: 500, drag: 1, size: 2.4, life: 1.4, floor: BENCH});
                A.tag("H₂O (su buxarı)", VX, d.y - 30, 2.6);
            }).catch(() => {});
        },
        update() { const d = S.d; if (!d.popped) d.y = 290 + Math.sin(stage.time * 1.8) * 4; },
        idle() { this.update(); },
        draw(g) {
            const d = S.d, bob = Math.sin(stage.time * 1.8) * 4;
            draw.shadow(g, VX, BENCH + 2, 80, 0.22);
            g.fillStyle = "#475569"; draw.roundRect(g, VX - 22, BENCH - 18, 44, 18, 5); g.fill();
            if (!d.popped && d.r > 2) {
                const y = 290 + bob, r = d.r;
                g.strokeStyle = "#e2e8f0"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(VX, BENCH - 18); g.quadraticCurveTo(VX + 10, (BENCH + y) / 2, VX, y + r * 1.12 + 6); g.stroke();
                const grad = g.createRadialGradient(VX - r * 0.35, y - r * 0.4, r * 0.1, VX, y, r * 1.15);
                grad.addColorStop(0, "#ff9aa8"); grad.addColorStop(0.5, "#e23b4f"); grad.addColorStop(1, "#9c1f33");
                g.fillStyle = grad; g.beginPath(); g.ellipse(VX, y, r, r * 1.12, 0, 0, 6.283); g.fill();
                g.beginPath(); g.moveTo(VX - 5, y + r * 1.12 - 1); g.lineTo(VX + 5, y + r * 1.12 - 1); g.lineTo(VX, y + r * 1.12 + 8); g.closePath(); g.fill();
                g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.ellipse(VX - r * 0.38, y - r * 0.45, r * 0.16, r * 0.26, -0.5, 0, 6.283); g.fill();
                if (r > 40) draw.tag(g, "2 həcm H₂ : 1 həcm O₂", VX, y + r * 1.12 + 26, {size: 11});
            } else if (!d.popped) { g.strokeStyle = "#e2e8f0"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(VX, BENCH - 18); g.lineTo(VX, 310); g.stroke(); g.fillStyle = "#e23b4f"; g.beginPath(); g.ellipse(VX, 302, 6, 9, 0, 0, 6.283); g.fill(); }
            // uzun çubuqda şam
            const c = d.candle;
            g.strokeStyle = "#9a7b52"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(c.x - 150, c.y + 90); g.lineTo(c.x, c.y + 16); g.stroke();
            g.fillStyle = "#f5efdc"; draw.roundRect(g, c.x - 5, c.y - 2, 10, 20, 2); g.fill();
        },
        front(g) { const c = S.d.candle; G.flame(g, c.x, c.y - 2, 12, 24, "#ffb347", stage.time, 6); },
    };

    // ── termit ──────────────────────────────────────────────────────────────
    const PY = BENCH - 190;
    const thermite = {
        init() { S.d = {h: 0, color: "#8c3a22", lit: false, pool: 0, poolT: 20, fuse: 0}; },
        inlet() { return {x: VX, y: PY - 150, to: () => PY - 20}; },
        hot() { return {x: VX, y: PY - 70}; },
        add(tile) { const d = S.d; return A.drop(tile, this.inlet(), () => ({x: VX + rnd(-16, 16), y: PY - 14 - d.h, vanish: true}), {count: 7}); },
        landed(pc) { const d = S.d; d.color = d.h < 1 ? pc.color : fx.mix(d.color, pc.color, 0.3); d.h = Math.min(44, d.h + 3.2); },
        begin() { S.d.fuse = 1; A.play("sizzle", {volume: 0.7}); A.wait(0.9).then(() => { S.d.lit = true; A.boom(VX, PY - 76, 0.6, "#fff1b8", {smoke: null}); }).catch(() => {}); },
        update(dt) {
            const d = S.d, r = S.rate;
            if (d.fuse && !d.lit && Math.random() < dt * 40) P.emit({x: VX, y: PY - 78, kind: "spark", color: "#ffffff", angle: -Math.PI / 2, spread: 5, speed: 120, gravity: 300, life: 0.3, size: 2.4});
            if (!d.lit) return;
            const n = Math.round(6 * r + Math.random());
            if (n) P.emit({x: VX, y: PY - 74, count: n, kind: "spark", color: Math.random() < 0.5 ? "#fff6cf" : "#ffc24a", angle: -Math.PI / 2, spread: 1.9, speed: 620, gravity: 760, drag: 0.5, life: 1.3, size: 4.2, floor: BENCH, jitter: 16});
            if (Math.random() < dt * 22 * r) P.emit({x: VX + rnd(-20, 20), y: PY - 90, kind: "smoke", color: "rgba(230,225,215,.5)", vy: -rnd(60, 110), size: 14, grow: 30, life: 2.6, drag: 0.3});
            if (Math.random() < dt * 30 * r) P.emit({x: VX + rnd(-12, 12), y: PY - 80, kind: "flame", color: "rgba(255,214,120,.85)", vy: -rnd(80, 190), size: rnd(30, 56), life: 0.5});
            S.flash = Math.max(S.flash, 0.3 * r);
            d.h = 44 * (1 - S.p * 0.7);
            if (S.p > 0.28) { d.pool = Math.min(1, d.pool + dt * 0.35); d.poolT = 2500; if (Math.random() < dt * 26) P.emit({x: VX + rnd(-3, 3), y: PY + 6, kind: "drop", color: "#ffd27a", vy: 160, gravity: 900, size: 3.6, life: 0.6, floor: BENCH - 20}); }
            A.loop("flame", 0.5 + r * 0.5, 0.75);
            if (Math.random() < dt * 9 * r) A.play("crack", {volume: 0.22, pitch: rnd(0.8, 1.6)});
        },
        idle(dt) { const d = S.d; if (d.poolT > 21) d.poolT += (20 - d.poolT) * dt * 0.22; },
        done() { S.d.lit = false; S.d.fuse = 0; },
        draw(g) {
            const d = S.d, hotPot = S.state === "reacting" && d.lit;
            tray(g, 230);
            if (d.pool > 0.01) {
                const col = fx.heatColor(d.poolT, "#8b9199"), w = 34 + d.pool * 62;
                if (d.poolT > 480) G.glow(g, VX, BENCH - 22, w * 1.3, col, 0.5);
                g.fillStyle = col; g.beginPath(); g.ellipse(VX, BENCH - 20, w / 2, 5 + d.pool * 5, 0, 0, 6.283); g.fill();
                if (S.state === "done") draw.tag(g, d.poolT > 480 ? "ərimiş dəmir (Fe)" : "dəmir külçəsi (Fe)", VX, BENCH - 46, {size: 11});
            }
            G.stand(g, VX + 130, VX, PY - 30, PY - 150);
            if (hotPot && S.p > 0.28) { g.strokeStyle = "#ffe9a8"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(VX, PY + 2); g.lineTo(VX + Math.sin(stage.time * 20) * 1.5, BENCH - 22); g.stroke(); G.glow(g, VX, (PY + BENCH) / 2, 40, "#ffb347", 0.4); }
            g.beginPath(); g.moveTo(VX - 50, PY - 78); g.lineTo(VX + 50, PY - 78); g.lineTo(VX + 30, PY); g.lineTo(VX - 30, PY); g.closePath();
            g.fillStyle = hotPot ? fx.mix("#b4613c", "#ff8a3c", 0.5 * S.rate) : "#b4613c"; g.fill(); g.strokeStyle = "#7c3f25"; g.lineWidth = 2; g.stroke();
            g.fillStyle = "#c97a52"; draw.roundRect(g, VX - 56, PY - 86, 112, 12, 4); g.fill();
            if (d.h > 1) G.mound(g, VX, PY - 78, 84, d.h * 0.5, hotPot ? "#ffd27a" : d.color);
            if (d.fuse && S.state !== "done") { g.strokeStyle = "#cfd4da"; g.lineWidth = 3; g.beginPath(); g.moveTo(VX, PY - 80 - d.h * 0.4); g.lineTo(VX + 4, PY - 100 - d.h * 0.4); g.stroke(); }
        },
        front(g) { if (S.d.lit && S.state === "reacting") G.glow(g, VX, PY - 90, 150 + 110 * S.rate, "#fff3c4", 0.7 * S.rate); },
    };

    // ── maqneziumun yanması ─────────────────────────────────────────────────
    const mgburn = {
        init() { S.d = {has: 0, lit: false, ash: 0}; },
        inlet() { return {x: VX - 30, y: BENCH - 24}; },
        hot() { return {x: VX + 4, y: BENCH - 170}; },
        add(tile) {
            if (tile.look.st === "g") return A.gas(tile, this.inlet(), null, {dur: 0.7}).then(() => { A.unhose(tile); });
            return A.move(tile, {x: VX + 60, y: BENCH - 130}, 0.5).then(() => { tile.empty = true; S.d.has = 1; A.play("clink", {volume: 0.4}); return A.move(tile, {x: tile.home.x, y: tile.home.y}, 0.45); });
        },
        begin() { A.loop("flame", 0.4); A.wait(0.7).then(() => { S.d.lit = true; A.play("whoosh", {volume: 0.9}); S.flash = 0.8; }).catch(() => {}); },
        update(dt) {
            const d = S.d, r = S.rate, h = this.tip();
            if (!d.lit) return;
            S.flash = Math.max(S.flash, 0.1 + 0.22 * r * (0.7 + 0.3 * Math.sin(stage.time * 40)));
            if (Math.random() < dt * 60 * r) P.emit({x: h.x, y: h.y, kind: "spark", color: "#ffffff", angle: -Math.PI / 2, spread: 6.283, speed: 260, gravity: 300, life: 0.5, size: 3});
            if (Math.random() < dt * 22) P.emit({x: h.x, y: h.y - 10, kind: "smoke", color: "rgba(255,255,255,.7)", vy: -rnd(50, 90), vx: rnd(-14, 14), size: 10, grow: 26, life: 2.6});
            if (Math.random() < dt * 14) P.emit({x: h.x + rnd(-6, 6), y: h.y, kind: "dot", color: "#f6f6f2", vy: 30, gravity: 300, size: 2.4, life: 1.4, floor: BENCH - 6});
            d.ash = S.p;
            A.loop("flame", 0.5 + 0.4 * r, 1.6);
        },
        tip() { const k = 1 - S.p * 0.85; return {x: VX + 130 - 126 * k, y: BENCH - 210 + 40 * k}; },
        done() { S.d.lit = false; },
        draw(g) {
            const d = S.d;
            draw.burner(g, VX, BENCH, S.state === "reacting" ? 0.7 : 0.25, stage.time);
            g.fillStyle = "#f3f1ea"; g.beginPath(); g.ellipse(VX + 70, BENCH - 4, 46, 7, 0, 0, 6.283); g.fill(); g.strokeStyle = "#a9a59a"; g.lineWidth = 1.5; g.stroke();
            if (d.ash > 0.02) G.mound(g, VX + 70, BENCH - 5, 50 * d.ash + 10, 12 * d.ash, "#f6f6f2");
            if (d.has) {
                const t = this.tip();
                g.strokeStyle = "#4b5563"; g.lineWidth = 4; g.lineCap = "round";                        // maşa
                g.beginPath(); g.moveTo(VX + 250, BENCH - 300); g.lineTo(VX + 132, BENCH - 212); g.moveTo(VX + 256, BENCH - 290); g.lineTo(VX + 132, BENCH - 208); g.stroke();
                if (S.p < 0.99) { g.strokeStyle = "#cdd3da"; g.lineWidth = 6; g.beginPath(); g.moveTo(VX + 132, BENCH - 210); g.lineTo(t.x, t.y); g.stroke(); g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.5; g.stroke(); }
                else draw.tag(g, "MgO — ağ toz", VX + 70, BENCH - 36, {size: 11});
            }
        },
        front(g) { if (!S.d.lit || S.state !== "reacting") return; const t = this.tip(); G.glow(g, t.x, t.y, 120 + 90 * S.rate, "#ffffff", 0.95); G.flame(g, t.x, t.y + 4, 30, 54 * S.rate + 16, "#ffffff", stage.time, 5); },
    };

    // ── fil diş pastası ─────────────────────────────────────────────────────
    const CW = 96, CH = 250;
    const elephant = {
        init() { S.d = {level: 0, foam: 0, pile: 0}; },
        surface() { return BENCH - 18 - CH * 0.34 * S.d.level; },
        inlet() { return {x: VX, y: BENCH - CH - 54, to: () => this.surface()}; },
        hot() { return {x: VX, y: BENCH - CH}; },
        add(tile) { const cat = tile.cat; return A.pour(tile, this.inlet(), dk => { if (!cat) S.d.level = Math.min(1, S.d.level + dk); }, {dur: cat ? 0.6 : 1}); },
        begin() { A.play("whoosh", {volume: 1}); },
        update(dt) {
            const d = S.d, r = S.rate, top = BENCH - CH - 16;
            d.foam = fx.ease.outCubic(Math.min(1, S.p * 2.4));
            d.pile = Math.min(1, d.pile + dt * r * 0.9);
            if (Math.random() < dt * 90 * r) P.emit({x: VX + rnd(-40, 40), y: top - d.foam * 190 * rnd(0.2, 1), kind: "foam", color: ["rgba(255,255,255,.95)", "rgba(255,214,231,.95)", "rgba(206,232,255,.95)"][(Math.random() * 3) | 0], size: rnd(5, 11), vx: rnd(-90, 90), vy: rnd(-60, 20), gravity: 260, drag: 0.8, life: 2.4, floor: BENCH - 20});
            A.steam(dt, VX, top - d.foam * 200, 80, 1.2 * r + 0.2);
            A.loop("fizz", 0.4 + 0.6 * r, 0.7);
            A.gasTag(dt, VX + 90, top - 60);
        },
        draw(g) {
            const d = S.d;
            tray(g, 300, "#cbd5e1");
            if (d.pile > 0.02) { g.fillStyle = "rgba(252,252,255,.96)"; g.beginPath(); for (let i = 0; i < 16; i++) g.arc(VX - 124 + i * 16.5, BENCH - 22 - Math.abs(Math.sin(i * 2.1)) * 16 * d.pile, 9 + 9 * d.pile, 0, 6.283); g.fill(); }
            draw.vessel(g, {type: "cylinder", x: VX, y: BENCH - 18, w: CW, h: CH, level: 0.34 * d.level + d.foam * 0.62, color: d.foam > 0.05 ? "#f6f1f8" : "#f3c9de", alpha: d.foam > 0.05 ? 0.95 : 0.6, t: stage.time, ticks: 8, noShadow: true});
            if (d.level > 0.5 && d.foam < 0.05) draw.tag(g, "H₂O₂ + sabun + boya", VX, BENCH - CH - 36, {size: 11});
        },
        front(g) {
            const d = S.d;
            if (d.foam < 0.03) return;
            const top = BENCH - CH - 18, H = d.foam * 205, t = stage.time;
            // qabdan çıxan köpük sütunu (rəngli zolaqlarla) və kənarlardan axan köpük
            for (let i = 0; i <= 16; i++) {
                const u = i / 16, y = top + 12 - H * u, x = VX + Math.sin(u * 4 + t * 1.2) * 14 * u, r = 40 + 16 * Math.sin(u * 3.1) + 6 * Math.sin(t * 3 + i);
                g.fillStyle = i % 4 === 1 ? "#ffd6e7" : i % 4 === 3 ? "#cee8ff" : "#fdfdff";
                g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
            }
            g.fillStyle = "#fdfdff";
            for (const side of [-1, 1]) for (let i = 0; i < 9; i++) { const u = i / 8; if (u > d.foam * 1.2) break; g.beginPath(); g.arc(VX + side * (CW / 2 + 12 + 10 * Math.sin(i * 1.7)), top + 14 + u * (CH - 10), 15 - u * 4, 0, 6.283); g.fill(); }
        },
    };

    // ── ammonium dixromat vulkanı ───────────────────────────────────────────
    const volcano = {
        init() { S.d = {h: 0, cone: 0}; },
        inlet() { return {x: VX, y: BENCH - 150, to: () => BENCH - 20}; },
        hot() { return {x: VX, y: BENCH - 26 - S.d.cone * 104}; },
        add(tile) { const d = S.d; return A.drop(tile, this.inlet(), () => ({x: VX + rnd(-22, 22), y: BENCH - 16 - d.h * 0.5, vanish: true}), {count: 8}); },
        landed() { S.d.h = Math.min(34, S.d.h + 4.4); },
        begin() { A.play("whoosh", {volume: 0.8}); },
        update(dt) {
            const d = S.d, r = S.rate, h = this.hot();
            d.cone = E(S.p);
            if (Math.random() < dt * 70 * r) P.emit({x: h.x + rnd(-8, 8), y: h.y, count: 2, kind: "spark", color: Math.random() < 0.5 ? "#ff9a2e" : "#ffd27a", angle: -Math.PI / 2, spread: 1.5, speed: 300, gravity: 620, life: 0.9, size: 3.2, floor: BENCH - 10});
            if (Math.random() < dt * 34 * r) P.emit({x: h.x + rnd(-10, 10), y: h.y, kind: "shard", color: "#3f7d3a", angle: -Math.PI / 2, spread: 2.2, speed: 200, gravity: 380, drag: 1.1, life: 2, size: 3.4, floor: BENCH - 12});
            if (Math.random() < dt * 12 * r) P.emit({x: h.x, y: h.y - 10, kind: "smoke", color: "rgba(235,238,240,.45)", vy: -rnd(40, 80), size: 10, grow: 24, life: 2.2});
            A.loop("flame", 0.3 + 0.5 * r, 1.3);
            if (Math.random() < dt * 10 * r) A.play("crack", {volume: 0.16, pitch: rnd(1, 2)});
        },
        draw(g) {
            const d = S.d;
            draw.shadow(g, VX, BENCH + 2, 300, 0.22);
            g.fillStyle = "#9aa3ad"; draw.roundRect(g, VX - 130, BENCH - 12, 260, 12, 3); g.fill();
            if (d.cone > 0.01) G.mound(g, VX, BENCH - 10, 90 + 150 * d.cone, 22 + 104 * d.cone, "#3f7d3a", 2.5);
            const left = d.h * (1 - d.cone);
            if (left > 0.6) G.mound(g, VX, BENCH - 10 - (d.cone > 0.01 ? 16 + 100 * d.cone : 0), 70 * (1 - d.cone * 0.6), left, "#f07f1c");
        },
        front(g) { if (S.state !== "reacting") return; const h = this.hot(); G.glow(g, h.x, h.y, 36 + 30 * S.rate, "#ff7a2e", 0.8 * S.rate); G.flame(g, h.x, h.y + 4, 30, 50 * S.rate, "#ff9a2e", stage.time, 7); },
    };

    // ── şəkər + qatı sulfat turşusu ─────────────────────────────────────────
    const snake = {
        init() { S.d = {h: 0, acid: 0, k: 0}; },
        inlet() { return {x: VX, y: BENCH - 210, to: () => BENCH - 10 - S.d.h}; },
        hot() { return {x: VX, y: BENCH - 60}; },
        order(tiles) { return tiles.slice().sort((a, b) => liquid(a) - liquid(b)); },
        add(tile) {
            const d = S.d;
            if (liquid(tile)) return A.pour(tile, this.inlet(), dk => { d.acid = Math.min(1, d.acid + dk); });
            return A.drop(tile, this.inlet(), () => ({x: VX + rnd(-30, 30), y: BENCH - 12 - d.h * 0.6, vanish: true}), {count: 8});
        },
        landed() { S.d.h = Math.min(54, S.d.h + 7); },
        update(dt) {
            const d = S.d, r = S.rate;
            d.k = E(Math.max(0, (S.p - 0.25) / 0.75));
            A.steam(dt, VX + Math.sin(d.k * 3) * 20, BENCH - 180 - d.k * 190, 60, 0.6 + 2 * r);
            A.loop("fizz", 0.3 + 0.4 * r, 0.6);
            if (Math.random() < dt * 2) A.play("hiss", {volume: 0.3});
        },
        color() { const p = Math.min(1, S.p / 0.3); return S.state === "idle" || S.state === "adding" ? "#fbfbf6" : p < 0.4 ? fx.mix("#fbfbf6", "#e3b94f", p / 0.4) : p < 0.75 ? fx.mix("#e3b94f", "#5e3517", (p - 0.4) / 0.35) : fx.mix("#5e3517", "#131314", (p - 0.75) / 0.25); },
        draw(g) {
            const d = S.d;
            draw.vessel(g, {type: "beaker", x: VX, y: BENCH - 2, w: 150, h: 164, level: 0});
            g.save(); draw.vesselShape("beaker", VX, BENCH - 2, 150, 164).path(g); g.closePath(); g.clip();
            if (d.h > 0.5) G.mound(g, VX, BENCH - 2, 190, d.h + 10 + d.k * 60, this.color(), 2);
            g.restore();
        },
        front(g) {
            const d = S.d;
            if (d.k < 0.01) return;
            const H = d.k * 270, n = 22;                                     // qara məsaməli sütun
            for (let i = 0; i <= n; i++) {
                const u = i / n, y = BENCH - 150 - H * u, x = VX + Math.sin(u * 3.4) * 34 * u * d.k, r = 46 - 14 * u + 5 * Math.sin(i * 2.3);
                g.fillStyle = i % 2 ? "#151516" : "#1f1f21"; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
                g.fillStyle = "rgba(120,120,125,.35)"; g.beginPath(); g.arc(x + Math.sin(i * 5.1) * r * 0.5, y + Math.cos(i * 3.3) * r * 0.4, 3, 0, 6.283); g.fill();
            }
            if (S.state === "done") draw.tag(g, "karbon (kömür) — C", VX + 110, BENCH - 300, {size: 11});
        },
    };

    // ── metan köpükləri ─────────────────────────────────────────────────────
    const CX = VX + 96, CY = 250;                                          // şamın alovu
    const bubbles = {
        init() { S.d = {list: [], clock: 0.6, foam: 0}; },
        inlet() { return {x: VX - 80, y: BENCH - 20}; },
        hot() { return {x: CX, y: CY}; },
        add(tile) { const fuel = tile.f.source !== "O2"; return A.gas(tile, fuel ? this.inlet() : {x: VX - 150, y: BENCH - 130}, dk => { if (fuel) S.d.foam = Math.min(1, S.d.foam + dk); }, {dur: 0.9}).then(() => { if (!fuel) { A.unhose(tile); A.tag("oksigen — havadan", VX - 150, BENCH - 150, 2); } }); },
        update(dt) {
            const d = S.d;
            d.clock += dt;
            if (d.clock > 1.25 && S.p < 0.86) { d.clock = 0; d.list.push({x: VX - 80 + rnd(-10, 10), y: BENCH - 34, r: 4, R: rnd(20, 30), wob: rnd(0, 6)}); A.play("pop", {volume: 0.25, pitch: 0.5}); }
            for (const b of d.list) {
                b.r = Math.min(b.R, b.r + dt * 40);
                if (b.r >= b.R) { b.y -= 74 * dt; b.x += ((CX - 4 - b.x) * 0.9 + Math.sin(stage.time * 4 + b.wob) * 30) * dt; }
                if (b.y < CY + 24) {
                    b.dead = true;
                    A.boom(b.x, b.y, 0.75, "#ff9a3c", {smoke: null, sparks: false});
                    P.emit({x: b.x, y: b.y, count: 18, kind: "flame", color: "rgba(255,150,60,.85)", angle: -Math.PI / 2, spread: 5, speed: 120, vy: -60, size: 44, life: 0.95, jitter: 16});
                    P.emit({x: b.x, y: b.y, count: 8, kind: "flame", color: "rgba(91,140,255,.8)", angle: -Math.PI / 2, spread: 6.283, speed: 60, size: 30, life: 0.6});
                    A.play("whoosh", {volume: 0.9, pitch: 0.7});
                    A.tag("CO₂ + H₂O", b.x, b.y - 40, 1.6);
                }
            }
            d.list = d.list.filter(b => !b.dead);
        },
        draw(g) {
            const d = S.d;
            G.stand(g, VX + 190, CX + 6, CY + 60, CY - 20);
            g.fillStyle = "#f5efdc"; draw.roundRect(g, CX - 6, CY + 2, 12, 44, 2); g.fill();
            draw.shadow(g, VX - 80, BENCH + 2, 150, 0.22);
            g.beginPath(); g.moveTo(VX - 136, BENCH - 30); g.quadraticCurveTo(VX - 126, BENCH, VX - 80, BENCH); g.quadraticCurveTo(VX - 34, BENCH, VX - 24, BENCH - 30); g.closePath();
            g.fillStyle = "rgba(214,236,250,.8)"; g.fill(); g.strokeStyle = "rgba(70,100,115,.8)"; g.lineWidth = 2; g.stroke();
            g.fillStyle = "rgba(255,255,255,.9)"; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(VX - 118 + i * 9.5, BENCH - 30 - Math.abs(Math.sin(i * 1.7)) * 6 * d.foam, 5 + 3 * d.foam, 0, 6.283); g.fill(); }
            draw.tag(g, "sabunlu su", VX - 80, BENCH - 60, {size: 11});
        },
        front(g) {
            G.flame(g, CX, CY + 2, 14, 30, "#ffb347", stage.time, 9);
            for (const b of S.d.list) {
                const grad = g.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.3, 1, b.x, b.y, b.r);
                grad.addColorStop(0, "rgba(255,255,255,.5)"); grad.addColorStop(0.7, "rgba(190,225,255,.12)"); grad.addColorStop(1, "rgba(255,190,240,.4)");
                g.fillStyle = grad; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 6.283); g.fill();
                g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.3; g.stroke();
                if (b.r >= b.R) { g.font = draw.font(10, 700); g.fillStyle = "rgba(30,41,59,.75)"; g.textAlign = "center"; g.fillText("CH₄", b.x, b.y + 3); }
            }
        },
    };

    // ── alov sınağı ─────────────────────────────────────────────────────────
    const flametest = {
        init() { S.d = {loop: {x: VX + 170, y: BENCH - 150}, on: 0, has: 0}; S.vis.noMeter = true; },
        inlet() { return {x: VX, y: BENCH - 110}; },
        hot() { return {x: VX, y: BENCH - 130}; },
        async add(tile) {
            const L = S.d.loop;
            await A.move(L, {x: tile.x + 4, y: BENCH - 22}, 0.7);
            S.d.has = 1; A.play("tick");
            await A.move(L, {x: VX + 6, y: BENCH - 112}, 0.9);
        },
        begin() { A.play("whoosh", {volume: 0.7}); },
        update(dt) {
            const d = S.d, c = S.plan.flameTest;
            d.on = Math.min(1, d.on + dt * 3);
            if (Math.random() < dt * 16) P.emit({x: VX + rnd(-8, 8), y: BENCH - 150, kind: "spark", color: c.color, angle: -Math.PI / 2, spread: 1, speed: 120, gravity: -40, life: 0.6, size: 2.2});
            A.loop("flame", 0.5, 1.2);
            S.d.tagClock = (S.d.tagClock || 0) + dt;
            if (S.d.tagClock > 2.2) { S.d.tagClock = 0; A.tag(`${c.el}: ${c.name}`, VX, BENCH - 290, 2, fx.rgba(c.color, 0.92)); }
        },
        done() { S.d.fade = 1; },
        idle(dt) { if (S.d.fade) S.d.on = Math.max(0.35, S.d.on - dt * 0.2); },
        draw(g) {
            const d = S.d, L = d.loop;
            draw.burner(g, VX, BENCH, 0.55, stage.time);
            g.strokeStyle = "#94a3b8"; g.lineWidth = 2; g.beginPath(); g.moveTo(L.x + 110, L.y - 36); g.lineTo(L.x + 6, L.y); g.stroke();
            g.beginPath(); g.arc(L.x, L.y, 6, 0, 6.283); g.stroke();
            g.strokeStyle = "#cbd5e1"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(L.x + 110, L.y - 36); g.lineTo(L.x + 170, L.y - 56); g.stroke();
            if (d.has) { g.fillStyle = "#ffffff"; g.beginPath(); g.arc(L.x, L.y, 3.5, 0, 6.283); g.fill(); }
        },
        front(g) { const d = S.d, c = S.plan.flameTest; if (d.on > 0.02) { G.glow(g, VX, BENCH - 150, 110 * d.on, c.color, 0.45 * d.on); G.flame(g, VX, BENCH - 72, 46, 150 * d.on, c.color, stage.time, 8); } },
    };

    return {alkali, balloon, thermite, mgburn, elephant, volcano, snake, bubbles, flametest};
}
