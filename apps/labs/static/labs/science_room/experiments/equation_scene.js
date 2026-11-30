// Kimya · Reaksiya konstruktoru — laboratoriya səhnəsi (makro görünüş). Reaksiyanın növünə görə qurğu
// seçilir: stəkan/kolba (sulu məhlul), ştativdə sınaq şüşəsi + ocaq (termiki parçalanma), ştativ
// halqasında kasa (bərk maddələr, mayenin yanması), qaz bankası + yandırma qaşığı (qazda yanma, qaz + qaz),
// ocaq borusu (qazın yanması). Reagentlər şüşədən tökülür / saat şüşəsindən atılır / balondan verilir;
// sonra planın (equation_plan.js) əlamətləri oynanır: qabarcıq, çöküntü, rəng, alov, qığılcım, tüstü,
// közərmə, köpük, partlayış, temperatur (kalorimetr modeli). Xüsusi nümayişlər — equation_shows.js.
import {createGear, BENCH, VX} from "./equation_gear.js";
import {createShows} from "./equation_shows.js";

const CANCEL = Symbol("cancel");
const CLEAR = "#bcdcf0";

export function createScene({ctx, stage, particles: P, hooks}) {
    const {kit} = ctx, {draw, fx} = kit, G = createGear(kit), fmt = kit.fmt;
    const S = {plan: null, vis: null, state: "idle", run: 0, t: 0, p: 0, rate: 0, T: 20, tiles: [], timers: [], loops: {}, falling: [], tags: [], pour: null, hoses: [], flash: 0, busy: false, setup: null, inert: false, d: {}};
    const A = {
        S, G, P, kit, stage, BENCH, VX, CLEAR,
        live(tok) { if (tok !== S.run) throw CANCEL; },
        wait(sec) { const tok = S.run; return new Promise((res, rej) => S.timers.push({t: sec, res, rej, tok})); },
        async move(o, to, dur = 0.45, easing) { const tok = S.run; await stage.tween(o, to, dur, easing); A.live(tok); },
        play(name, o) { ctx.sound?.play(name, o); },
        loop(name, volume, pitch = 1) {
            if (volume <= 0.01) { S.loops[name]?.stop(); delete S.loops[name]; return; }
            if (!S.loops[name]) S.loops[name] = ctx.sound?.loop(name, {volume, pitch});
            else S.loops[name]?.set({volume, pitch});
        },
        silence() { for (const k of Object.keys(S.loops)) { S.loops[k]?.stop(); delete S.loops[k]; } },
        boom(x, y, power, color = "#ffb347", o = {}) {
            fx.explode(P, {x, y, power, color, floor: BENCH, ...o});
            stage.shake(6 * power, 0.5);
            S.flash = Math.max(S.flash, Math.min(0.9, 0.3 * power));
            A.play(power >= 1.6 ? "boom" : power >= 0.9 ? "bang" : "pop", {volume: Math.min(1.4, 0.7 + power * 0.3), pitch: power < 0.9 ? 0.6 : 1});
        },
        tag(text, x, y, life = 1.8, color) { S.tags.push({text, x, y, t: 0, life, color}); },
        unhose(tile) { S.hoses = tile ? S.hoses.filter(h => h.tile !== tile) : []; },
        /** Şüşəni qabın üstünə aparıb əyir, axın müddətində onFlow(dk) çağırılır. */
        async pour(tile, inlet, onFlow, {dur = 1.0, color} = {}) {
            const tok = S.run, th = 1.95, h = 98;
            await A.move(tile, {x: inlet.x - Math.sin(th) * h, y: inlet.y + Math.cos(th) * h - 4}, 0.5);
            await A.move(tile, {tilt: th}, 0.3);
            A.play("pour");
            S.pour = {x: inlet.x, y: inlet.y, color: color || tile.look.color || CLEAR, to: inlet.to};
            let k = 0;
            while (k < 1) { await A.wait(0.03); A.live(tok); const dk = Math.min(1 - k, 0.03 / dur); k += dk; tile.level = Math.max(0.12, (tile.level ?? 0.74) - dk * 0.45); onFlow?.(dk, k); }
            S.pour = null;
            await A.move(tile, {tilt: 0}, 0.25);
            await A.move(tile, {x: tile.home.x, y: tile.home.y}, 0.45);
        },
        /** Saat şüşəsini əyib bərk parçaları atır; hər parça üçün land(piece) → hədəf {x, y}. */
        async drop(tile, inlet, land, {count = 5} = {}) {
            const tok = S.run;
            await A.move(tile, {x: inlet.x - 46, y: inlet.y - 6}, 0.5);
            await A.move(tile, {tilt: 0.85}, 0.25);
            const col = tile.look.color || "#eeeeea";
            for (let i = 0; i < count; i++) {
                const piece = {x: inlet.x + fx.rand(-8, 8), y: inlet.y + 4, vy: 60, r: tile.look.form === "metal" ? fx.rand(6, 8.5) : fx.rand(3.5, 5.5), color: col, shape: i, metal: tile.look.form === "metal", tile};
                piece.to = land(piece, i, count);
                S.falling.push(piece);
                await A.wait(0.09); A.live(tok);
            }
            tile.empty = true;
            await A.wait(0.35);
            await A.move(tile, {tilt: 0}, 0.2);
            await A.move(tile, {x: tile.home.x, y: tile.home.y}, 0.45);
        },
        /** Balondan şlanqla qaz verilir. */
        async gas(tile, inlet, onFlow, {dur = 1.1} = {}) {
            const tok = S.run;
            S.hoses.push({tile, x: inlet.x, y: inlet.y});
            A.play("hiss");
            let k = 0;
            while (k < 1) { await A.wait(0.03); A.live(tok); const dk = Math.min(1 - k, 0.03 / dur); k += dk; onFlow?.(dk, k); }
            tile.open = true;
        },
        /** İsti nöqtədə ümumi effektlər: qığılcım, tüstü, parlaq işıq. */
        hotFx(dt, h, o = {}) {
            const v = S.vis, r = S.rate;
            if (v.sparks && Math.random() < dt * 30 * r * v.sparks) P.emit({x: h.x, y: h.y, count: 2, kind: "spark", color: o.spark || "#ffd27a", angle: -Math.PI / 2, spread: o.spread ?? 3.2, speed: 240 * (o.power || 1), gravity: 560, drag: 0.6, life: 0.75, size: 3.2, floor: o.floor ?? BENCH, left: o.left, right: o.right});
            if (v.smoke && Math.random() < dt * 14 * r) P.emit({x: h.x, y: h.y - 8, kind: "smoke", color: fx.rgba(v.smoke, 0.5), vy: -fx.rand(30, 60), vx: fx.rand(-10, 10), size: 9, grow: 20, life: 2.4, jitter: 8, drag: 0.4});
            if (v.light) S.flash = Math.max(S.flash, 0.16 * v.light * r);
        },
        steam(dt, x, y, w, k = 1) { if (Math.random() < dt * 9 * k) P.emit({x: x + fx.rand(-w / 2, w / 2), y, kind: "smoke", color: "rgba(244,247,250,.5)", vy: -fx.rand(28, 55), vx: fx.rand(-8, 8), size: 7, grow: 15, life: 1.7}); },
        gasTag(dt, x, y) {
            const gas = S.vis.gas;
            if (!gas) return;
            S.d.tagClock = (S.d.tagClock || 0) + dt * (0.4 + S.rate);
            if (S.d.tagClock > 1.1) { S.d.tagClock = 0; A.tag(gas.f.text + "↑", x + fx.rand(-24, 24), y, 1.9); }
        },
    };

    // ── ümumi qurğular ──────────────────────────────────────────────────────
    const mixLiq = (L, color, share) => {
        const c = color || CLEAR, a = color ? 0.8 : 0.5, f = share / (L.vol + share);
        L.color = L.vol < 0.001 ? c : fx.mix(L.color, c, color ? Math.min(1, f * 1.6) : f * 0.5);
        L.alpha = L.vol < 0.001 ? a : fx.lerp(L.alpha, a, f);
        L.vol += share;
    };
    const beaker = {
        type: "beaker", w: 172, h: 186,
        init() {
            const v = S.vis, nLiq = S.tiles.filter(t => t.look.st === "aq" || t.look.st === "l").length;
            S.d = {L: {vol: 0, color: CLEAR, alpha: 0.5}, share: 0.52 / Math.max(1, nLiq), solids: [], ppt: 0, turb: 0, foam: 0, wire: null};
            if (!nLiq) mixLiq(S.d.L, null, 0.46);
            this.type = v.setup === "flask" ? "flask" : "beaker"; this.w = this.type === "flask" ? 204 : 172; this.h = this.type === "flask" ? 214 : 186;
        },
        level() { return this.type === "flask" ? Math.min(0.5, S.d.L.vol * 0.72) : S.d.L.vol; },
        surface() { return BENCH - 2 - this.h * Math.min(0.97, this.level()); },
        half(y) { return draw.vesselShape(this.type, VX, BENCH - 2, this.w, this.h).widthAt(y) / 2 - 8; },
        inlet() { return {x: VX, y: BENCH - this.h - 30, to: () => this.surface()}; },
        hot() { return {x: VX, y: this.surface()}; },
        probe() { return {x: VX + 12, y0: BENCH - this.h - 36, y1: Math.min(BENCH - 26, this.surface() + 36)}; },
        add(tile) {
            const v = S.vis, d = S.d, st = tile.look.st, self = this;
            if (st === "aq" || st === "l") {
                const isBase = v.ind && tile.kind === "base";
                return A.pour(tile, this.inlet(), dk => mixLiq(d.L, isBase ? "#e8408f" : tile.look.color, d.share * dk), {color: isBase ? "#f3a3c8" : undefined});
            }
            if (st === "g") return A.gas(tile, {x: VX - 26, y: BENCH - this.h + 6}, () => { if (Math.random() < 0.6) P.emit({x: VX - 26 + fx.rand(-4, 4), y: BENCH - 20, kind: "bubble", size: 3.2, vy: -fx.rand(70, 120), wobble: 14, life: 3, ceil: () => self.surface()}); if (Math.random() < 0.08) A.play("pop", {volume: 0.2, pitch: 1.6}); }, {dur: 1.3});
            if (v.tree && tile.look.form === "metal") { d.wire = {y: BENCH - this.h - 120, color: tile.look.color, tile}; tile.empty = true; return A.move(d.wire, {y: BENCH - this.h - 14}, 0.9).then(() => A.play("drop", {volume: 0.5})); }
            return A.drop(tile, this.inlet(), (piece, i, n) => ({x: VX + (i - (n - 1) / 2) * 15 + fx.rand(-3, 3), y: BENCH - 8 - piece.r * 0.8 - (i % 2) * 3, sink: true}));
        },
        landed(piece) { S.d.solids.push(piece); piece.r0 = piece.r; },
        begin() { const d = S.d, v = S.vis; d.from = d.L.color; d.a0 = d.L.alpha; d.to = v.liq ? (v.liq[1] || CLEAR) : null; },
        update(dt) {
            const v = S.vis, d = S.d, r = S.rate, sy = this.surface(), bot = BENCH - 8, e = fx.ease.inOutCubic(S.p), self = this;
            if (S.plan.none) return;
            if (d.to) { d.L.color = fx.mix(d.from, d.to, e); d.L.alpha = fx.lerp(d.a0, d.to === CLEAR ? 0.5 : 0.8, e); }
            if (v.gas) {
                const n = dt * 60 * r;
                for (let i = 0; i < n || Math.random() < n - Math.floor(n); i++) {
                    const src = d.solids.length ? d.solids[(Math.random() * d.solids.length) | 0] : d.wire ? {x: VX, y: fx.rand(sy + 14, bot)} : {x: VX + fx.rand(-1, 1) * this.half(bot - 6), y: bot};
                    P.emit({x: src.x + fx.rand(-6, 6), y: src.y - 4, kind: "bubble", size: fx.rand(1.6, 3.6), vy: -fx.rand(60, 130), wobble: 12, life: 4, ceil: () => self.surface() + 2});
                    if (i > 6) break;
                }
                A.loop("fizz", Math.min(0.9, 0.15 + r * 0.9), 0.9 + r * 0.4);
                A.gasTag(dt, VX, BENCH - this.h - 18);
                if (v.gas.color && Math.random() < dt * 16 * r) P.emit({x: VX + fx.rand(-20, 20), y: sy - 6, kind: "smoke", color: fx.rgba(v.gas.color, 0.42), vy: -fx.rand(26, 50), vx: fx.rand(-8, 8), size: 12, grow: 18, life: 3.2, drag: 0.3});
            }
            if (v.ppt && !v.tree) {
                d.ppt = e;
                const light = fx.hexToRgb(v.ppt.color).reduce((a, b) => a + b, 0) > 600;
                d.turb = Math.sin(Math.min(1, S.p * 1.4) * Math.PI) * 0.75 + (light ? 0.12 * e : 0);
                if (Math.random() < dt * 46 * r) P.emit({x: VX + fx.rand(-1, 1) * this.half(sy + 30), y: fx.rand(sy + 6, sy + 50), kind: v.glitter ? "shard" : "dot", color: v.glitter || v.ppt.color, size: v.glitter ? 3.4 : fx.rand(1.6, 3), vy: 16, gravity: v.glitter ? 26 : 34, drag: 1.6, life: 4.2, floor: bot - 4, left: VX - this.half(bot) + 4, right: VX + this.half(bot) - 4, wobble: v.glitter ? 16 : 6, alpha: 0.9});
            }
            if (v.foam) { d.foam = Math.min(1, d.foam + dt * r * 1.2); if (Math.random() < dt * 26 * r * v.foam) P.emit({x: VX + fx.rand(-1, 1) * (this.w / 2 + 6), y: BENCH - this.h + fx.rand(-4, 10), kind: "foam", color: "rgba(250,252,255,.92)", size: fx.rand(4, 9), vy: fx.rand(10, 40), vx: fx.rand(-30, 30), gravity: 160, life: 2.6, floor: BENCH - 2}); }
            if (v.steam || S.T > 58) A.steam(dt, VX, BENCH - this.h - 4, this.w * 0.6, v.steam ? 1.5 * r + 0.3 : (S.T - 50) / 40);
            if (v.steam && r > 0.2) A.loop("boil", r * 0.6);
            for (const s of d.solids) if (!s.keep) s.r = s.r0 * Math.pow(1 - S.p, 0.55);
            if (d.wire && v.tree) d.wire.grow = e;
        },
        draw(g) {
            const d = S.d, L = d.L, turbCol = S.vis.ppt ? S.vis.ppt.color : "#ffffff";
            const color = d.turb > 0.01 ? fx.mix(L.color, turbCol, Math.min(0.85, d.turb)) : L.color;
            G.vessel(g, {type: this.type, x: VX, y: BENCH - 2, w: this.w, h: this.h, level: this.level(), color, alpha: Math.min(0.95, L.alpha + d.turb * 0.4), t: stage.time, agitation: 1 + S.rate * 3.5, ticks: this.type === "beaker" ? 6 : 0,
                precipitate: S.vis.ppt && !S.vis.tree ? {amount: d.ppt * 0.8, color: S.vis.ppt.color} : null});
            for (const s of d.solids) if (s.r > 0.6) (s.metal ? G.nugget(g, s.x, s.y, s.r, s.color, s.shape) : G.mound(g, s.x, s.y + s.r, s.r * 2.6, s.r * 1.5, s.color));
            if (d.wire) drawWire(g, d.wire, this.surface());
            if (d.foam > 0.02) {
                g.fillStyle = "rgba(250,252,255,.94)"; const top = BENCH - this.h - 6 - d.foam * 34 * S.vis.foam, hw = (this.type === "flask" ? 40 : this.w / 2) + 4;
                g.beginPath(); for (let i = 0; i <= 10; i++) g.arc(VX - hw + (2 * hw * i) / 10, top + 14 + Math.sin(i * 1.9 + stage.time * 2) * 4, 13 + (i % 3) * 3, 0, 6.283); g.fill();
            }
        },
    };
    function drawWire(g, w, sy) {
        // mis məftil / mismar + üstündə böyüyən kristal «ağac» (dendritlər)
        const bot = BENCH - 26;
        g.strokeStyle = w.color; g.lineWidth = 5; g.lineCap = "round";
        g.beginPath(); g.moveTo(VX, w.y); g.lineTo(VX, bot); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(VX - 1.5, w.y + 4); g.lineTo(VX - 1.5, bot - 4); g.stroke();
        g.strokeStyle = "#6b7785"; g.lineWidth = 3; g.beginPath(); g.moveTo(VX - 60, w.y); g.lineTo(VX + 60, w.y); g.stroke();
        const k = w.grow || 0, tree = S.vis.tree;
        if (k < 0.02 || !tree) return;
        g.strokeStyle = tree; g.lineCap = "round";
        for (let i = 0; i < 26; i++) {
            const y0 = Math.max(sy + 8, w.y + 20) + ((bot - Math.max(sy + 8, w.y + 20)) * i) / 25, side = i % 2 ? 1 : -1, len = (10 + 26 * Math.abs(Math.sin(i * 7.31))) * k, a = side * (0.5 + 0.5 * Math.sin(i * 3.7));
            if (y0 > bot) continue;
            g.lineWidth = 2.2; g.beginPath(); g.moveTo(VX, y0); g.lineTo(VX + Math.sin(a) * len, y0 - Math.cos(a) * len * 0.5 + len * 0.2); g.stroke();
            g.lineWidth = 1.3;
            for (let j = 1; j <= 3; j++) {
                const u = j / 4, bx = VX + Math.sin(a) * len * u, by = y0 + (-Math.cos(a) * len * 0.5 + len * 0.2) * u, bl = len * 0.42 * (1 - u * 0.5);
                g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + side * bl * 0.7, by - bl * 0.7); g.moveTo(bx, by); g.lineTo(bx + side * bl * 0.6, by + bl * 0.6); g.stroke();
            }
        }
        if (Math.sin(stage.time * 7) > 0.6) G.glow(g, VX + Math.sin(stage.time * 3) * 20, sy + 40 + Math.cos(stage.time * 2.3) * 30, 9, "#ffffff", 0.5 * k);
    }

    const TB = 392;                     // sınaq şüşəsinin dibi
    const tube = {
        init() { S.d = {h: 0, color: "#eeeeea", burn: 0, splint: 0, wet: 0}; },
        inlet() { return {x: VX, y: TB - 186, to: () => TB - 12}; },
        hot() { return {x: VX, y: TB - 16}; },
        add(tile) {
            const d = S.d;
            if (tile.look.st === "g") return A.gas(tile, {x: VX - 8, y: TB - 172}, null);
            if (tile.look.st !== "s") return A.pour(tile, this.inlet(), dk => { d.h += dk * 14; d.color = fx.mix(d.color, tile.look.color || CLEAR, 0.5); });
            return A.drop(tile, this.inlet(), () => ({x: VX + fx.rand(-6, 6), y: TB - 10 - d.h, vanish: true}), {count: 6});
        },
        landed(piece) { const d = S.d; d.color = d.h < 1 ? piece.color : fx.mix(d.color, piece.color, 0.25); d.h = Math.min(40, d.h + 5.5); },
        begin() {
            const d = S.d, solid = S.plan.species.find(s => s.side === "R" && s.look.st === "s");
            d.from = d.color; d.to = solid ? solid.look.color : d.color; d.burn = 1;
            A.play("whoosh", {volume: 0.5}); A.loop("flame", 0.5);
        },
        update(dt) {
            const v = S.vis, d = S.d, r = S.rate;
            if (S.plan.none) return;
            d.color = fx.mix(d.from, d.to, fx.ease.inOutCubic(S.p));
            if (v.gas || v.smoke) {
                if (Math.random() < dt * 14 * r) P.emit({x: VX + fx.rand(-10, 10), y: TB - 176, kind: "smoke", color: fx.rgba(v.smoke || v.gas?.color || "#ffffff", v.smoke || v.gas?.color ? 0.5 : 0.22), vy: -fx.rand(34, 60), vx: fx.rand(-8, 8), size: 8, grow: 16, life: 2.2});
                A.gasTag(dt, VX + 40, TB - 196);
            }
            if (S.plan.right.some(f => f.source === "O2")) d.splint = Math.min(1, d.splint + dt * r * 2);
            if (S.plan.right.some(f => f.source === "H2O")) d.wet = Math.min(1, d.wet + dt * r * 0.5);
            if (Math.random() < dt * 2.2 * r) A.play("crack", {volume: 0.12, pitch: 1.6});
            A.hotFx(dt, {x: VX, y: TB - 30}, {floor: TB - 6, left: VX - 18, right: VX + 18, spread: 1});
        },
        done() { S.d.burn = 0; },
        draw(g) {
            const d = S.d;
            G.stand(g, VX + 118, VX, TB - 132, TB - 230);
            draw.burner(g, VX, BENCH, d.burn * (0.75 + 0.25 * S.rate), stage.time);
            if (d.burn) G.glow(g, VX, TB - 4, 46, "#ff9a3c", 0.25);
            draw.vessel(g, {type: "tube", x: VX, y: TB, w: 50, h: 176, level: 0, noShadow: true});
            if (d.h > 0.5) {
                g.save(); draw.vesselShape("tube", VX, TB, 50, 176).path(g); g.clip();
                G.mound(g, VX, TB, 60, d.h + 14, S.T > 500 ? fx.mix(d.color, fx.heatColor(S.T, d.color), 0.5) : d.color);
                g.restore();
            }
            if (d.wet > 0.02) G.droplets(g, VX - 20, TB - 160, 40, 60, d.wet, 3);
            if (d.splint > 0.02 || S.state !== "idle") {
                g.strokeStyle = "#b08a5a"; g.lineWidth = 4; g.lineCap = "round";
                g.beginPath(); g.moveTo(VX - 96, TB - 236); g.lineTo(VX - 10, TB - 184); g.stroke();
                G.glow(g, VX - 10, TB - 184, 10 + d.splint * 16, "#ff7a2e", 0.5 + d.splint * 0.4);
                G.flame(g, VX - 10, TB - 184, 16, d.splint * 44, "#ffb347", stage.time, 3);
            }
        },
    };

    const DY = BENCH - 128;             // kasanın dibi (ştativ halqasının üstü)
    const dish = {
        init() { S.d = {h: 0, color: "#eeeeea", pool: 0, poolColor: CLEAR, burn: 0, lit: 0, plate: null}; },
        inlet() { return {x: VX, y: DY - 96, to: () => DY - 8}; },
        hot() { return {x: VX, y: DY - 10 - S.d.h * 0.6}; },
        add(tile) {
            const d = S.d;
            if (tile.look.st === "g") return A.gas(tile, {x: VX - 50, y: DY - 30}, null);
            if (tile.look.st !== "s") return A.pour(tile, this.inlet(), dk => { d.pool = Math.min(1, d.pool + dk); d.poolColor = tile.look.color || CLEAR; });
            return A.drop(tile, this.inlet(), () => ({x: VX + fx.rand(-22, 22), y: DY - 8 - d.h * 0.5, vanish: true}), {count: 7});
        },
        landed(piece) { const d = S.d; d.color = d.h < 1 ? piece.color : fx.mix(d.color, piece.color, 0.3); d.h = Math.min(30, d.h + 3.2); },
        begin() {
            const d = S.d, solid = S.plan.species.find(s => s.side === "R" && s.look.st === "s");
            d.from = d.color; d.to = solid ? solid.look.color : d.color; d.burn = S.vis.heated ? 1 : 0;
            if (d.burn) A.loop("flame", 0.45);
            if (S.vis.flame) { A.play("whoosh", {volume: 0.7}); d.lit = 1; }
            if (S.vis.boom) A.wait(0.5).then(() => A.boom(VX, DY - 20, S.vis.boom, S.vis.flame || "#ffb347", {floor: DY})).catch(() => {});
        },
        update(dt) {
            const v = S.vis, d = S.d;
            if (S.plan.none) return;
            d.color = fx.mix(d.from, d.to, fx.ease.inOutCubic(Math.min(1, S.p * 1.3)));
            if (d.pool > 0 && v.flame) d.pool = Math.max(0.08, d.pool - dt / v.dur);
            if (v.flame) A.loop("flame", 0.3 + S.rate * 0.6, 1.2);
            A.hotFx(dt, this.hot(), {floor: BENCH});
            if (v.gas && !v.smoke) A.gasTag(dt, VX + 50, DY - 70);
        },
        done() { S.d.lit = 0; },
        draw(g) {
            const d = S.d, v = S.vis, hot = S.state === "reacting" || S.T > 300;
            draw.tripod(g, VX, BENCH, 136, 122);
            if (v.heated) draw.burner(g, VX, BENCH, d.burn * 0.8, stage.time);
            g.beginPath(); g.moveTo(VX - 66, DY - 30); g.quadraticCurveTo(VX - 56, DY + 4, VX, DY + 4); g.quadraticCurveTo(VX + 56, DY + 4, VX + 66, DY - 30);
            g.quadraticCurveTo(VX, DY - 18, VX - 66, DY - 30); g.closePath();
            g.fillStyle = "#f3f1ea"; g.fill(); g.strokeStyle = "#a9a59a"; g.lineWidth = 2; g.stroke();
            if (d.pool > 0.01) { g.fillStyle = fx.rgba(d.poolColor, 0.75); g.beginPath(); g.ellipse(VX, DY - 16, 50 * Math.min(1, d.pool + 0.3), 7, 0, 0, 6.283); g.fill(); }
            if (d.h > 0.5) G.mound(g, VX, DY - 10, 84, d.h, hot && v.glow ? fx.heatColor(Math.min(S.T, 1250), d.color) : d.color);
            if (v.glow && S.state === "reacting") {
                const gx = VX - 34 + 68 * Math.min(1, S.p * 1.4);          // közərmə dalğası
                G.glow(g, gx, DY - 14 - d.h * 0.4, 34, "#ff7a2e", 0.75 * S.rate + 0.2);
            }
        },
        front(g) { if (S.vis.flame && S.d.lit) G.flame(g, VX, DY - 12 - S.d.h * 0.4, 62, (40 + 120 * S.rate) * (S.state === "reacting" ? 1 : 0), S.vis.flame, stage.time, 1); },
    };

    const JW = 156, JH = 244;
    const jar = {
        init() { S.d = {gas: 0, gasColor: "#dfeaf3", fog: 0, fogColor: "#ffffff", spoon: null, lid: {x: 0, y: 0, vy: 0, rot: 0}, pool: 0, res: "#eeeeea"}; },
        inlet() { return {x: VX, y: BENCH - JH - 64, to: () => BENCH - 12}; },
        hot() { const s = S.d.spoon; return s ? {x: VX, y: s.y - 12} : {x: VX, y: BENCH - JH * 0.5}; },
        add(tile) {
            const d = S.d, st = tile.look.st;
            if (st === "g") return A.gas(tile, {x: VX - 40, y: BENCH - JH + 4}, dk => { d.gas = Math.min(1, d.gas + dk * 0.6); if (tile.look.color) d.gasColor = tile.look.color; });
            if (st !== "s") return A.pour(tile, this.inlet(), dk => { d.pool = Math.min(1, d.pool + dk); });
            d.spoon = {y: BENCH - JH - 40, fill: 0, color: tile.look.color || "#ccc", metal: tile.look.form === "metal"};
            return A.drop(tile, {x: VX, y: BENCH - JH - 100}, () => ({x: VX + fx.rand(-5, 5), y: d.spoon.y - 8, vanish: true}), {count: 4});
        },
        landed() { const s = S.d.spoon; if (s) s.fill = Math.min(1, s.fill + 0.3); },
        begin() {
            const d = S.d, v = S.vis, prod = S.plan.species.find(s => s.side === "R" && s.look.st === "s"), pg = S.plan.species.find(s => s.side === "R" && s.look.st === "g" && s.look.color);
            d.fogColor = v.smoke || pg?.look.color || "#ffffff"; d.fogMax = v.smoke || pg ? 0.6 : 0; d.res = prod?.look.color || d.spoon?.color; d.gas0 = d.gas; d.gc0 = d.gasColor;
            stage.tween(d.lid, {x: 150, y: 40, rot: 0.5}, 0.5);
            if (d.spoon) { d.spoon.c0 = d.spoon.color; stage.tween(d.spoon, {y: BENCH - JH * 0.42}, 0.7); A.play("clink", {volume: 0.4}); }
            if (v.flame || v.glow) A.wait(0.6).then(() => { A.play("whoosh", {volume: 0.6}); S.d.lit = 1; }).catch(() => {});
            if (v.boom) A.wait(0.7).then(() => { A.boom(VX, BENCH - JH * 0.5, v.boom, v.flame || "#ffe9a8"); S.d.lid.vy = -700; }).catch(() => {});
        },
        update(dt) {
            const v = S.vis, d = S.d, h = this.hot();
            d.lid.y += d.lid.vy * dt; if (d.lid.vy) { d.lid.vy += 900 * dt; d.lid.rot += dt * 5; }
            if (S.plan.none) return;
            d.fog = Math.min(d.fogMax || 0, d.fog + dt * S.rate * 0.5);
            if (d.gc0 && d.gc0 !== "#dfeaf3" && !S.plan.species.some(s => s.side === "R" && s.look.color === d.gc0)) d.gas = d.gas0 * (1 - S.p * 0.9);
            if (d.spoon) { d.spoon.color = fx.mix(d.spoon.c0, d.res, fx.ease.inOutCubic(S.p)); if (v.sparks > 1 && Math.random() < dt * 5 * S.rate) P.emit({x: VX, y: h.y, kind: "drop", color: "#ff9a3c", size: 3, vy: 40, gravity: 600, life: 1.2, floor: BENCH - 8}); }
            if (v.flame || v.glow) A.loop("flame", 0.25 + S.rate * 0.55, 1.4);
            if (v.sparks && Math.random() < dt * 5 * S.rate) A.play("crack", {volume: 0.14, pitch: 2});
            A.hotFx(dt, h, {floor: BENCH - 8, left: VX - JW / 2 + 8, right: VX + JW / 2 - 8, power: 0.8});
        },
        draw(g) {
            const d = S.d, shape = draw.vesselShape("cylinder", VX, BENCH - 2, JW, JH);
            g.save(); shape.path(g); g.closePath(); g.clip();
            if (d.gas > 0.01) { g.fillStyle = fx.rgba(d.gasColor, 0.34 * d.gas); g.fillRect(VX - JW, BENCH - JH - 4, JW * 2, JH + 8); }
            if (d.fog > 0.01) {
                const grad = g.createLinearGradient(0, BENCH - JH, 0, BENCH);
                grad.addColorStop(0, fx.rgba(d.fogColor, d.fog * 0.95)); grad.addColorStop(1, fx.rgba(d.fogColor, d.fog * 0.55));
                g.fillStyle = grad; g.fillRect(VX - JW, BENCH - JH - 4, JW * 2, JH + 8);
            }
            g.fillStyle = "#d9c9a3"; g.fillRect(VX - JW, BENCH - 14, JW * 2, 14);            // dibdə qum
            if (d.pool > 0.01) { g.fillStyle = "rgba(190,225,245,.6)"; g.fillRect(VX - JW, BENCH - 14 - d.pool * 26, JW * 2, d.pool * 26); }
            g.restore();
            if (d.spoon) {
                const s = d.spoon, glow = S.state === "reacting" && (S.vis.glow || S.vis.flame);
                G.spoon(g, VX, s.y, BENCH - JH - 150, glow && S.vis.glow ? fx.heatColor(Math.min(1250, S.T), s.color) : s.color, s.fill);
                if (glow) G.glow(g, VX, s.y - 10, 30 + 40 * S.rate, S.vis.flame || "#ff8a3c", 0.35 + 0.5 * S.rate);
                if (S.vis.flame && S.d.lit && S.state === "reacting") G.flame(g, VX, s.y - 8, 34, 30 + 70 * S.rate, S.vis.flame, stage.time, 2);
            } else if (S.state === "reacting" && S.vis.flame && !S.vis.boom) G.glow(g, VX, BENCH - JH * 0.5, 70, S.vis.flame, 0.5 * S.rate);
            draw.vessel(g, {type: "cylinder", x: VX, y: BENCH - 2, w: JW, h: JH, level: 0});
            g.save(); g.translate(VX + d.lid.x, BENCH - JH - 6 + d.lid.y); g.rotate(d.lid.rot);
            g.fillStyle = "rgba(200,225,238,.75)"; draw.roundRect(g, -JW / 2 - 12, -5, JW + 24, 7, 3); g.fill(); g.strokeStyle = "rgba(70,100,115,.8)"; g.lineWidth = 1.5; g.stroke();
            g.restore();
        },
    };

    const jet = {
        init() { S.d = {lit: 0, wet: 0, soot: 0, feed: 0}; },
        inlet(tile) { return {x: VX - 30, y: BENCH - 24 - (tile?.i || 0) * 8}; },
        hot() { return {x: VX, y: BENCH - 92}; },
        add(tile) { return A.gas(tile, this.inlet(tile), dk => { S.d.feed += dk; }, {dur: 0.8}); },
        begin() { S.d.lit = 1; A.play("zap", {volume: 0.4}); A.play("whoosh", {volume: 0.8, delay: 0.1}); },
        update(dt) {
            const d = S.d, v = S.vis;
            if (S.plan.none) { d.lit = 0; return; }
            A.loop("flame", 0.35 + S.rate * 0.6, 1.1);
            if (S.plan.right.some(f => f.source === "H2O")) d.wet = Math.min(1, d.wet + dt * S.rate * 0.4);
            if (v.smoke) d.soot = Math.min(1, d.soot + dt * S.rate * 0.4);
            A.hotFx(dt, {x: VX, y: BENCH - 150});
        },
        done() { S.d.lit = 0; },
        draw(g) {
            const d = S.d;
            G.stand(g, VX + 126, VX + 44, BENCH - 240, BENCH - 330);
            // tərsinə tutulmuş soyuq stəkan: su buxarı damcı kimi yığılır
            g.save(); g.translate(VX, BENCH - 258); g.rotate(Math.PI);
            draw.vessel(g, {type: "beaker", x: 0, y: 0, w: 120, h: 96, level: 0, noShadow: true});
            g.restore();
            if (d.soot > 0.02) { g.fillStyle = `rgba(30,30,30,${d.soot * 0.55})`; g.beginPath(); g.ellipse(VX, BENCH - 248, 46, 9, 0, 0, 6.283); g.fill(); }
            if (d.wet > 0.02) { g.fillStyle = `rgba(255,255,255,${d.wet * 0.25})`; g.fillRect(VX - 58, BENCH - 254, 116, 88); G.droplets(g, VX - 54, BENCH - 250, 108, 78, d.wet, 5); if (S.state === "done") draw.tag(g, "su damcıları (H₂O)", VX + 4, BENCH - 276, {size: 12}); }
            G.jet(g, VX, BENCH);
        },
        front(g) { if (S.d.lit && S.state === "reacting") G.flame(g, VX, BENCH - 88, 40, 50 + 110 * S.rate, S.vis.flame || "#5b8cff", stage.time, 4); },
    };
    const SETUPS = {beaker, flask: beaker, tube, dish, jar, jet};
    const SHOWS = createShows(A, SETUPS);

    // ── reagent plitələri ───────────────────────────────────────────────────
    function makeTiles(plan) {
        for (const t of S.tiles) stage.remove(t);
        const list = [...plan.species.filter(s => s.side === "L").map(s => ({f: s.f, name: s.name, look: s.look})), ...plan.cats.map(c => ({...c, cat: true}))];
        const xs = {1: [150], 2: [95, 215], 3: [70, 170, 270], 4: [52, 132, 212, 292], 5: [44, 108, 172, 236, 300]}[list.length] || [];
        S.tiles = list.map((it, i) => stage.add({
            ...it, i, x: xs[i], y: BENCH, z: 30, w: 70, h: 124, tilt: 0, draggable: true, added: false, home: {x: xs[i], y: BENCH},
            kind: hooks.kindOf(it.f), inert: S.inert,
            draw(g, st, o) { G.tile(g, this, stage.time, {hovered: o.hovered && S.state === "idle", dragging: o.dragging}); },
            onDrop() { return false; },
        }));
    }
    const zone = stage.zone({x: VX - 130, y: 190, w: 260, h: 380, label: "Qaba əlavə et", accepts: o => S.tiles.includes(o) && !o.added && !S.busy && (S.state === "idle" || S.state === "adding"),
        onDrop(o) { addTile(o); return true; }});

    async function addTile(tile) {
        if (tile.added || S.busy || (S.state !== "idle" && S.state !== "adding")) return;
        const tok = S.run;
        S.busy = true; S.state = "adding"; tile.inert = true; hooks.onState?.("adding");
        try { await S.setup.add(tile); } catch (e) { if (e !== CANCEL) throw e; return; }
        if (tok !== S.run) return;
        tile.added = true; S.busy = false;
        if (S.tiles.every(t => t.added)) react();
    }
    function react() {
        S.state = "reacting"; S.t = 0; S.p = 0;
        try { S.setup.begin?.(); } catch (e) { if (e !== CANCEL) throw e; }
        hooks.onReact?.();
    }
    function finish() {
        S.state = "done"; S.rate = 0;
        A.silence();
        S.setup.done?.();
        if (S.plan.none) A.play("thud", {volume: 0.4});
        hooks.onDone?.();
    }
    const order = t => (S.vis.ind && t.kind === "base" ? 0 : t.cat ? 4 : t.look.st === "aq" || t.look.st === "l" ? 1 : t.look.st === "s" ? 2 : 3);

    const scene = {
        S,
        setInert(v) { S.inert = v; for (const t of S.tiles) t.inert = v || t.added || t.inert && S.state !== "idle"; },
        setPlan(plan) {
            S.run++; A.silence(); P.clear();
            for (const tm of S.timers) tm.rej(CANCEL);
            Object.assign(S, {plan, vis: plan.vis, state: "idle", t: 0, p: 0, rate: 0, T: 20, timers: [], falling: [], tags: [], pour: null, hoses: [], flash: 0, busy: false, d: {}});
            makeTiles(plan);
            S.setup = (plan.vis.show && SHOWS[plan.vis.show]) || SETUPS[plan.vis.setup] || beaker;
            S.setup.init();
        },
        async start() {
            if (!S.plan || S.busy) return;
            if (S.state === "done" || S.state === "reacting") scene.setPlan(S.plan);
            const tok = S.run, list = (S.setup.order?.(S.tiles) || S.tiles.slice().sort((a, b) => order(a) - order(b)));
            for (const tile of list) { if (tok !== S.run) return; if (!tile.added) await addTile(tile); }
        },
        update(dt, real) {
            if (!S.plan) return;
            for (let i = S.timers.length - 1; i >= 0; i--) { const tm = S.timers[i]; tm.t -= dt; if (tm.t <= 0) { S.timers.splice(i, 1); tm.tok === S.run ? tm.res() : tm.rej(CANCEL); } }
            for (let i = S.falling.length - 1; i >= 0; i--) {
                const pc = S.falling[i];
                pc.vy += 900 * dt; pc.y += pc.vy * dt; pc.x += (pc.to.x - pc.x) * Math.min(1, dt * 6);
                const sy = pc.to.sink ? S.setup.surface?.() : null;
                if (sy != null && pc.y > sy && !pc.wet) { pc.wet = true; pc.vy *= 0.25; A.play("drop", {volume: 0.5, pitch: 0.8 + Math.random() * 0.5}); P.emit({x: pc.x, y: sy, count: 4, kind: "drop", color: "rgba(220,238,250,.9)", angle: -Math.PI / 2, spread: 1.6, speed: 110, gravity: 700, life: 0.5, size: 2.4}); }
                if (pc.wet) pc.vy = Math.min(pc.vy, 150);
                if (pc.y >= pc.to.y) { pc.y = pc.to.y; S.falling.splice(i, 1); if (!pc.wet) A.play("tick", {volume: 0.35, pitch: 0.7}); S.setup.landed?.(pc); }
            }
            for (const tg of S.tags) { tg.t += real; tg.y -= real * 22; }
            S.tags = S.tags.filter(tg => tg.t < tg.life);
            S.flash = Math.max(0, S.flash - real * 1.8);
            S.t += dt;
            const v = S.vis;
            if (S.state === "reacting") {
                S.p = Math.min(1, S.p + dt / v.dur);
                S.rate = Math.min(1, S.p / 0.06) * Math.pow(1 - S.p, 0.7);
                const tgt = v.aq ? 20 + v.dT * (1 - Math.exp(-5 * S.p)) / (1 - Math.exp(-5)) : S.p < 0.2 ? fx.lerp(20, v.Tmax, S.p / 0.2) : S.p < 0.8 ? v.Tmax : fx.lerp(v.Tmax, 20 + (v.Tmax - 20) * 0.45, (S.p - 0.8) / 0.2);
                S.T += (tgt - S.T) * Math.min(1, dt * 6);
                S.setup.update?.(dt);
                if (S.p >= 1) finish();
            } else {
                if (S.state === "done") S.T += (20 - S.T) * dt * (v.aq ? 0.015 : 0.1);
                S.setup.idle?.(dt);
            }
        },
        draw(g) {
            if (!S.plan) return;
            S.setup.draw(g);
            for (const hs of S.hoses) G.hose(g, hs.tile.x, hs.tile.y - 118, hs.x, hs.y);
            if (S.pour) {
                const y1 = typeof S.pour.to === "function" ? S.pour.to() : BENCH - 20, w = 7 + Math.sin(stage.time * 30) * 1.2;
                g.fillStyle = fx.rgba(S.pour.color, 0.78); g.beginPath(); g.moveTo(S.pour.x - w / 2, S.pour.y); g.lineTo(S.pour.x + w / 2, S.pour.y); g.lineTo(S.pour.x + w * 0.32, y1); g.lineTo(S.pour.x - w * 0.32, y1); g.closePath(); g.fill();
                g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(S.pour.x - 1, S.pour.y, 1.5, y1 - S.pour.y);
            }
            for (const pc of S.falling) (pc.metal ? G.nugget(g, pc.x, pc.y, pc.r, pc.color, pc.shape) : G.mound(g, pc.x, pc.y + pc.r, pc.r * 2.4, pc.r * 1.6, pc.color));
        },
        /** Hissəciklərdən sonra çəkilən qat: alov, cihazlar, etiketlər, parıltı. */
        front(g) {
            if (!S.plan) return;
            S.setup.front?.(g);
            for (const t of S.tiles) {
                const txt = t.f.text + (t.cat ? " (kat.)" : "");
                draw.tag(g, txt, t.home.x, BENCH + 44, {size: txt.length > 9 ? 12 : 14});
                g.font = draw.font(12, 600); g.fillStyle = "rgba(226,232,240,.85)"; g.textAlign = "center";
                const nm = t.name.length > 18 && S.tiles.length > 2 ? t.name.slice(0, 16) + "…" : t.name.length > 24 ? t.name.slice(0, 22) + "…" : t.name;
                g.fillText(nm, t.home.x, BENCH + 70 + (S.tiles.length > 2 && t.i % 2 ? 14 : 0));
            }
            if (!S.vis.noMeter) {
                const pr = S.setup.probe?.();
                if (pr) {
                    g.strokeStyle = "#475569"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(650, BENCH - 68); g.bezierCurveTo(650, pr.y0 - 90, pr.x + 20, pr.y0 - 70, pr.x, pr.y0); g.stroke();
                    g.strokeStyle = "#cbd5e1"; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(pr.x, pr.y0); g.lineTo(pr.x, pr.y1); g.stroke();
                    g.strokeStyle = "#ef4444"; g.lineWidth = 4; g.beginPath(); g.moveTo(pr.x, pr.y1 - 8); g.lineTo(pr.x, pr.y1); g.stroke();
                }
                G.meter(g, 614, BENCH - 62, S.T, 20, !S.vis.aq, fmt);
            }
            for (const tg of S.tags) { g.globalAlpha = Math.min(1, (1 - tg.t / tg.life) * 2); draw.tag(g, tg.text, tg.x, tg.y, {size: 13, bg: tg.color || "rgba(15,23,42,.82)", color: "#f8fafc", border: "rgba(255,255,255,.15)"}); }
            g.globalAlpha = 1;
            if (S.flash > 0.01) { g.fillStyle = `rgba(255,255,248,${Math.min(0.85, S.flash)})`; g.fillRect(0, 0, stage.W, stage.H); }
        },
        destroy() { S.run++; A.silence(); for (const tm of S.timers) tm.rej(CANCEL); S.timers = []; for (const t of S.tiles) stage.remove(t); stage.removeZone(zone); },
    };
    return scene;
}
