// Kimya · pH indikatoru — səhnə: rəflər, ştativ, alətlər və əl jestləri (tökmə, damızdırma,
// pipetka, qarışdırma, pH-metr zondu, pH kağızı, şüşəni boşaltma). Kimya indicator_chem.js-dədir.
import * as C from "./indicator_chem.js";
import * as D from "./indicator_draw.js";
import {createFeel} from "./indicator_feel.js";

export const BENCH = 560, TW = 34, TH = 172, TB = BENCH - 12, TTOP = TB - TH;
export const TX = i => 336 + i * 64;
export const BOT = i => ({x: 52 + i * 67, y: 180, w: 50, h: 84});
const SHELF2 = 372, IND_X = [830, 904, 978, 1052];
const PAPER = {x: 1138, y: SHELF2};
const WASTE = {x: 762, y: BENCH, w: 86, h: 96};
const METER = {x: 930, y: BENCH};
const STORE = {x: 1086, y: BENCH, w: 50, h: 64};
const ROD = {x: 62, y: BENCH - 8}, PIP = {x: 146, y: BENCH - 10};
export const CARD = {x: 24, y: 330, w: 262};
const POUR_BOTTLE = 1.6, POUR_TUBE = 2.2;     // mL/s

export function buildScene(ctx, lab) {
    const {stage, kit} = ctx, {fx, draw} = kit, st = lab.st, fmt = kit.fmt;
    const vis = st.tubes.map(() => ({from: null, mix: 1, sy: TB, hover: false}));
    const drops = [];
    const bubbles = stage.add(fx.createParticles({z: 10.5}));
    let carry = null, cardX = () => 0;

    // ── fon ───────────────────────────────────────────────────────────────
    stage.on("background", g => {
        draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: false, window: false, tint: "#e8eff3"});
        draw.shelfBoard(g, 16, 180, 748);
        draw.shelfBoard(g, 796, SHELF2, 384);
        D.poster(g, 800, 18, 384, 184);
        cardX = D.scaleCard(g, CARD.x, CARD.y, CARD.w).cellX;
        for (const [k, pH] of Object.entries(st.strips)) {
            const i = Number(k), x = cardX(pH) + (i - 2.5) * 2.2;
            D.strip(g, x, CARD.y + 6, C.universalHex(pH), 0, 40);
            draw.tag(g, `№${i + 1}`, x, CARD.y + 58, {size: 9});
        }
        D.rackBack(g, 300, 692, BENCH);
        D.meterBody(g, METER.x, METER.y, lab.meterText(), lab.meterLive());
        if (carry?.obj !== probeObj) D.cable(g, METER.x + 68, METER.y - 70, probeObj.tip.x, probeObj.tip.y - 140, BENCH - 4);
    });

    // ── sınaq şüşələri ───────────────────────────────────────────────────
    const tubes = st.tubes.map((_, i) => stage.add({
        i, x: TX(i), y: TB, tilt: 0, z: 10, w: 48, h: TH + 8, home: {x: TX(i), y: TB},
        draw(g, s, {hovered}) {
            const t = st.tubes[i], v = vis[i];
            const target = C.tubeColor(t);
            const inner = g2 => { for (const it of tools) if (it.inside === i) it.drawAt(g2); };
            const sy = D.tube(g, {x: this.x, y: this.y, w: TW, h: TH, tilt: this.tilt, frac: (t.vol / C.CAP) * 0.88,
                top: target, bottom: v.from, mix: v.mix, t: stage.time, swirl: true, inner});
            v.sy = sy ?? TB;
            v.hover = hovered;
            if (this.tilt) return;
            if (t.heat > 0.15) heatWaves(g, this.x, TTOP - 6, Math.min(1, t.heat / 1.5));
            if ((hovered || lab.sel === i) && !carry) {
                draw.tag(g, `№${i + 1} · ${fmt(t.vol, 1)} mL`, this.x, TTOP - 18, {size: 11, bg: lab.sel === i ? "#1d4ed8" : "rgba(255,255,255,.95)", color: lab.sel === i ? "#fff" : "#0f172a"});
            }
        },
        onPointerDown(p) { return grab("tube", this, p); },
    }));
    const feel = createFeel(ctx, lab, {TX, TB, TW, TH, vis, particles: bubbles, tilted: i => !!tubes[i].tilt});
    stage.add({z: 11, draw(g) { D.rackFront(g, 300, 692, BENCH, st.tubes.map((_, i) => TX(i)), lab.sel); }});

    function heatWaves(g, x, y, k) {
        g.strokeStyle = `rgba(234,88,12,${0.35 * k})`; g.lineWidth = 1.6;
        for (let j = -1; j <= 1; j++) {
            g.beginPath();
            for (let s = 0; s <= 10; s++) { const yy = y - s * 3.2, xx = x + j * 7 + Math.sin(stage.time * 6 + s * 0.8 + j) * 2.2; s ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }
            g.stroke();
        }
    }

    // ── reaktiv şüşələri ─────────────────────────────────────────────────
    const bottles = C.REAGENTS.map((r, i) => {
        const b = BOT(i);
        return stage.add({
            r, x: b.x, y: b.y, w: b.w + 8, h: b.h + 10, bw: b.w, bh: b.h, tilt: 0, z: 20, home: {x: b.x, y: b.y},
            draw(g, s, {hovered}) {
                D.bottle(g, {x: this.x, y: this.y, w: this.bw, h: this.bh, tilt: this.tilt, r, open: carry?.obj === this, hovered: hovered && !carry});
            },
            onPointerDown(p) { return grab("bottle", this, p); },
        });
    });

    // ── indikator şüşələri, kağız qutusu ─────────────────────────────────
    const indBottles = C.INDICATORS.map((ind, k) => stage.add({
        ind, x: IND_X[k], y: SHELF2, w: 58, h: 160, z: 20,
        draw(g, s, {hovered}) { D.dropperBottle(g, {x: this.x, y: this.y, ind, hasDropper: carry?.ind !== ind, hovered: hovered && !carry}); },
        onPointerDown(p) {
            const d = {kind: "dropper", ind, x: this.x, y: this.y - 10, tip: {x: this.x, y: this.y - 10}};
            return grab("dropper", d, p, {x: this.x, y: this.y - 10});
        },
    }));
    stage.add({
        x: PAPER.x, y: PAPER.y, w: 70, h: 70, z: 20,
        draw(g, s, {hovered}) { D.paperBox(g, this.x, this.y, hovered && !carry); },
        onPointerDown(p) { return grab("strip", {kind: "strip", wet: null}, p, {x: p.x, y: p.y + 44}); },
    });

    // ── alətlər: pipetka, çubuq, zond (səhnə obyektləri) ─────────────────
    const pipette = stage.add({
        kind: "pipette", z: 13, tip: {...PIP}, tilt: -0.08, x: PIP.x, y: PIP.y,
        hit(p) { return Math.abs(p.x - (this.tip.x + Math.sin(this.tilt) * 90)) < 14 && p.y > this.tip.y - 142 && p.y < this.tip.y - 30; },
        draw(g) {
            if (this.inside != null) return;
            g.save(); g.translate(this.tip.x, this.tip.y); g.rotate(this.tilt);
            const r = st.pipette.id && C.REAGENT[st.pipette.id];
            D.pipette(g, 0, 0, r ? {...D.hexRgb(r.color), a: Math.max(0.5, r.alpha)} : null, st.pipette.mL / C.PIPETTE_CAP * 0.8, carry?.obj === this && carry.target?.type === "tube" ? 0.6 : 0);
            g.restore();
        },
        onPointerDown(p) { return grab("pipette", this, p, this.tip); },
    });
    const rod = stage.add({
        kind: "rod", z: 13, tip: {...ROD}, tilt: 0.14, inside: null,
        hit(p) { const top = this.tip.y - 150; return Math.abs(p.x - (this.tip.x + Math.sin(this.tilt) * 100)) < 14 && p.y > top - 6 && p.y < this.tip.y - 40; },
        drawAt(g) { D.glassRod(g, this.tip.x, this.tip.y, 150, this.tilt); },
        draw(g) { if (this.inside == null) this.drawAt(g); },
        onPointerDown(p) { this.inside = null; return grab("rod", this, p, this.tip); },
    });
    const probeObj = stage.add({
        kind: "probe", z: 14, tip: {x: STORE.x, y: BENCH - 10}, inside: null,
        hit(p) { return Math.abs(p.x - this.tip.x) < 14 && p.y > this.tip.y - 142 && p.y < this.tip.y - 60; },
        drawAt(g) { D.probe(g, this.tip.x, this.tip.y); },
        draw(g) {
            if (carry?.obj === this) D.cable(g, METER.x + 68, METER.y - 70, this.tip.x, this.tip.y - 140, BENCH - 4);
            if (this.inside == null) this.drawAt(g);
        },
        onPointerDown(p) { this.inside = null; st.probeIn = null; return grab("probe", this, p, this.tip); },
    });
    const strip = {kind: "strip", inside: null, tip: {x: 0, y: 0}, wet: null, visible: false,
        drawAt(g) { D.strip(g, this.tip.x, this.tip.y - 54, this.wet != null ? C.universalHex(this.wet) : null, 0, 54); }};
    stage.add({z: 905, draw(g) {
        if (strip.visible && strip.inside == null) strip.drawAt(g);
        if (carry?.kind === "dropper") {
            const ind = carry.ind, tip = carry.obj.tip;
            D.dropper(g, tip.x, tip.y, {...D.hexRgb(ind.color), a: Math.max(0.5, ind.alpha)}, 0.5, {len: 72, squeeze: carry.target ? 0.6 : 0});
        }
    }});
    const tools = [rod, probeObj, strip];
    // stəkanlar (alətlərin önündə)
    stage.add({z: 15, draw(g) {
        draw.vessel(g, {type: "beaker", x: ROD.x + 8, y: BENCH, w: 46, h: 70, level: 0.45, color: "#d6ecf8", alpha: 0.35, t: stage.time, wave: 0.4});
        draw.vessel(g, {type: "beaker", x: PIP.x, y: BENCH, w: 46, h: 70, level: 0.0, t: stage.time});
        draw.vessel(g, {type: "beaker", x: STORE.x, y: BENCH, w: STORE.w, h: STORE.h, level: 0.55, color: "#cfe7f5", alpha: 0.4, t: stage.time, wave: 0.4});
        draw.tag(g, "Yuma suyu", ROD.x + 8, BENCH + 16, {size: 9});
        draw.tag(g, "KCl", STORE.x, BENCH + 16, {size: 9});
        draw.vessel(g, {type: "beaker", x: WASTE.x, y: WASTE.y, w: WASTE.w, h: WASTE.h, level: 0.08 + st.waste * 0.6, color: "#a8a29e", alpha: 0.45, t: stage.time, wave: 0.6, ticks: 5});
        draw.tag(g, "Tullantı", WASTE.x, BENCH + 16, {size: 10, bg: "#fee2e2", color: "#991b1b"});
    }});
    if (st.probeIn != null) { probeObj.inside = st.probeIn; probeObj.tip = probeTip(st.probeIn); }

    // ── axın, damcılar ────────────────────────────────────────────────────
    stage.add({z: 950, draw(g) {
        if (carry?.pour) { const p = carry.pour; D.stream(g, p.x1, p.y1, p.x2, p.y2, p.color, stage.time, p.w); }
        for (const d of drops) {
            g.fillStyle = C.css({...d.color, a: Math.max(0.6, d.color.a)});
            g.beginPath(); g.ellipse(d.x, d.y, 2.6, 3.6, 0, 0, 6.283); g.fill();
        }
    }});

    // ── tutma jesti ───────────────────────────────────────────────────────
    function grab(kind, obj, p, anchor = obj) {
        if (carry) return null;
        carry = {kind, obj, ox: p.x - anchor.x, oy: p.y - anchor.y, fx: anchor.x, fy: anchor.y, prog: 0, hold: 0, acc: 0, target: null, moved: false, ind: obj.ind};
        if (kind === "bottle" || kind === "tube") obj.z = 900; else if (obj.z != null) obj.z = 900;
        if (kind === "strip") { strip.visible = true; strip.wet = null; strip.tip = {x: anchor.x, y: anchor.y}; carry.obj = strip; }
        if (kind === "dropper") carry.obj = obj;
        lab.hint(kind);
        return {
            move(q) {
                const c = carry; if (!c) return;
                const nx = q.x - c.ox, ny = q.y - c.oy;
                if (c.kind === "rod" && c.target?.type === "tube" && c.prog > 0.6) lab.stir(c.target.i, Math.hypot(nx - c.fx, ny - c.fy) * 0.006);
                c.fx = fx.clamp(nx, 10, stage.W - 10); c.fy = fx.clamp(ny, 10, stage.H + 30); c.moved = true;
            },
            up() { release(); },
        };
    }
    function startAuto(kind, i, quota) {
        if (carry) return false;
        let obj, anchor;
        if (kind === "bottle") { obj = bottles.find(b => b.r.id === quota.id); anchor = obj; }
        else if (kind === "dropper") { const k = C.INDICATORS.findIndex(d => d.id === quota.id); obj = {kind: "dropper", ind: C.INDICATORS[k], x: IND_X[k], y: SHELF2 - 10}; anchor = obj; }
        else if (kind === "pipette") { obj = pipette; anchor = pipette.tip; }
        else if (kind === "tube") { obj = tubes[i]; anchor = obj; }
        if (!obj) return false;
        grab(kind, obj, {x: anchor.x, y: anchor.y}, anchor);
        const tx = kind === "tube" ? WASTE.x : TX(i);
        const dest = kind === "bottle" ? {x: tx + 24, y: TTOP - 40 + obj.bh} : kind === "tube" ? {x: tx + 30, y: WASTE.y - WASTE.h - 40 + TH}
            : kind === "pipette" && quota.fill ? {x: BOT(C.REAGENTS.findIndex(r => r.id === quota.fill)).x, y: 150} : {x: tx, y: TTOP + 6};
        carry.auto = {quota, phase: 0, dest};
        stage.tween(carry, {fx: dest.x, fy: dest.y}, 0.55, fx.ease.inOutCubic);
        return true;
    }

    function release() {
        const c = carry; if (!c) return;
        carry = null;
        lab.hint("");
        feel.released(c);
        const t = c.target;
        if (c.kind === "bottle" || c.kind === "tube") {
            c.obj.z = c.kind === "tube" ? 10 : 20;
            stage.tween(c.obj, {x: c.obj.home.x, y: c.obj.home.y, tilt: 0}, 0.45, fx.ease.outCubic);
            if (c.kind === "tube" && !c.moved && !c.auto) lab.select(c.obj.i);
        } else if (c.kind === "probe") {
            c.obj.z = 14;
            if (t?.type === "tube" && c.prog > 0.5) { c.obj.inside = t.i; st.probeIn = t.i; c.obj.tip = probeTip(t.i); lab.probeIn(t.i); }
            else stage.tween(c.obj.tip, {x: STORE.x, y: BENCH - 10}, 0.4, fx.ease.outCubic);
        } else if (c.kind === "rod") {
            c.obj.z = 13; c.obj.inside = null;
            if (t?.type === "tube" && c.prog > 0.5) lab.stir(t.i, 0.5);
            stage.tween(c.obj.tip, {x: ROD.x, y: ROD.y}, 0.45, fx.ease.outCubic);
            stage.tween(c.obj, {tilt: 0.14}, 0.45);
        } else if (c.kind === "pipette") {
            c.obj.z = 13; c.obj.inside = null;
            stage.tween(c.obj.tip, {x: PIP.x, y: PIP.y}, 0.45, fx.ease.outCubic); stage.tween(c.obj, {tilt: -0.08}, 0.45);
        } else if (c.kind === "strip") {
            strip.inside = null;
            if (strip.wet != null) { lab.paper(t?.i ?? strip.wetTube, strip.wet); }
            strip.visible = false;
        }
        stage.changed();
    }

    function probeTip(i) { return {x: TX(i) + 4, y: TB - 10}; }

    function findTarget(c) {
        const mouth = c.kind === "bottle" ? {x: c.fx, y: c.fy - c.obj.bh} : c.kind === "tube" ? {x: c.fx, y: c.fy - TH} : {x: c.fx, y: c.fy};
        if (c.kind === "tube" || c.kind === "pipette") {
            if (Math.abs(mouth.x - WASTE.x) < 60 && mouth.y > WASTE.y - WASTE.h - 120 && mouth.y < WASTE.y - 10) return {type: "waste"};
        }
        if (c.kind === "pipette") {
            for (let k = 0; k < bottles.length; k++) {
                const b = BOT(k);
                if (Math.abs(mouth.x - b.x) < 28 && mouth.y > b.y - b.h - 50 && mouth.y < b.y - 20) return {type: "bottle", k};
            }
        }
        const tipTool = !(c.kind === "bottle" || c.kind === "tube");
        for (let i = 0; i < tubes.length; i++) {
            if (c.kind === "tube" && i === c.obj.i) continue;
            const dx = Math.abs(mouth.x - TX(i));
            if (tipTool ? dx < 26 && mouth.y > TTOP - 50 && mouth.y < TB : dx < 44 && mouth.y > TTOP - 130 && mouth.y < TTOP + 40) return {type: "tube", i};
        }
        return null;
    }

    // ── kadr yeniləməsi ───────────────────────────────────────────────────
    stage.on("update", (dt, real) => {
        for (let i = 0; i < st.tubes.length; i++) {
            const t = st.tubes[i], v = vis[i];
            v.mix = Math.min(1, v.mix + dt * 0.16);
            if (v.mix >= 1) v.from = null;
            t.heat *= Math.exp(-dt / 45);
            t.fizz *= Math.exp(-dt / 7);
            const soda = (t.parts.soda || 0) / Math.max(t.vol, 0.01);
            const rate = soda * 3 + t.fizz * 10;
            if (rate > 0.05 && t.vol > 0.3 && !tubes[i].tilt && Math.random() < rate * dt) {
                bubbles.emit({x: TX(i) + fx.rand(-8, 8), y: TB - 6, kind: "bubble", size: 1.7, vy: -38, life: 5, ceil: v.sy + 2, wobble: 7, count: 1, onPop: feel.pop});
            }
        }
        for (let k = drops.length - 1; k >= 0; k--) {
            const d = drops[k];
            d.vy += 900 * dt; d.y += d.vy * dt;
            if (d.y >= vis[d.i].sy - 1) {
                drops.splice(k, 1);
                feel.drop(d.i, d.kind);
                if (d.kind === "ind") lab.addIndicator(d.i, d.id); else lab.addPortion(d.i, C.reagentPortion(d.id, C.DROP), "drop");
                bubbles.emit({x: d.x, y: vis[d.i].sy - 1, kind: "drop", count: 2, speed: 40, spread: 1.6, life: 0.25, size: 1.4, gravity: 600, color: C.css({...d.color, a: 0.8})});
            }
        }
        feel.frame(dt, real, carry);
        if (!carry) return;
        const c = carry;
        const tgt = findTarget(c);
        if (JSON.stringify(tgt) !== JSON.stringify(c.target)) { c.target = tgt; c.hold = 0; c.warned = false; c.acc = 0; }
        c.prog += ((tgt ? 1 : 0) - c.prog) * Math.min(1, real * 7);
        c.pour = null;
        pose(c);
        if (tgt && c.prog > 0.85) { c.hold += dt; act(c, tgt, dt); }
        if (c.auto) autoStep(c);
    });

    function pose(c) {
        const k = fx.ease.inOutCubic(fx.clamp(c.prog, 0, 1)), t = c.target;
        if (c.kind === "bottle" || c.kind === "tube") {
            const h = c.kind === "bottle" ? c.obj.bh : TH, lipX = c.kind === "bottle" ? -c.obj.bw * 0.17 : -TW / 2;
            const a = (c.kind === "bottle" ? -1.92 : -1.78) * k;
            let mx = c.fx, my = c.fy - h;
            if (t) { mx = t.type === "waste" ? WASTE.x + 8 : TX(t.i) + 6; my = t.type === "waste" ? WASTE.y - WASTE.h - 18 : TTOP - 10; }
            const [lx, ly] = D.rot(lipX, -h, 0, 0, a);
            c.obj.tilt = a;
            c.obj.x = fx.lerp(c.fx, mx - lx, k); c.obj.y = fx.lerp(c.fy, my - ly, k);
            c.lip = {x: c.obj.x + lx, y: c.obj.y + ly};
            return;
        }
        let tx = c.fx, ty = c.fy;
        if (t?.type === "tube") {
            const i = t.i;
            if (c.kind === "probe") { tx = TX(i) + 4; ty = TB - 10; }
            else if (c.kind === "rod") { tx = fx.clamp(c.fx, TX(i) - 6, TX(i) + 6); ty = fx.clamp(c.fy, TTOP + 20, TB - 6); }
            else if (c.kind === "strip") { tx = TX(i); ty = TB - 6; }
            else { tx = TX(i); ty = TTOP + 6; }
        } else if (t?.type === "bottle") { const b = BOT(t.k); tx = b.x; ty = b.y - b.h * 0.42; }
        else if (t?.type === "waste") { tx = WASTE.x; ty = WASTE.y - WASTE.h + 6; }
        const tip = {x: fx.lerp(c.fx, tx, k), y: fx.lerp(c.fy, ty, k)};
        if (c.kind === "dropper") { c.obj.tip = tip; return; }
        c.obj.tip = tip;
        if (c.kind === "rod" || c.kind === "pipette") c.obj.tilt = fx.lerp(c.obj.tilt, 0, 0.2);
        const inside = t?.type === "tube" && c.prog > 0.5 && (c.kind === "probe" || c.kind === "rod" || c.kind === "strip") ? t.i : null;
        c.obj.inside = inside;
    }

    function act(c, t, dt) {
        if (c.kind === "bottle" && t.type === "tube") {
            const tube = st.tubes[t.i], room = C.CAP - tube.vol;
            if (room <= 0.01) return full(c, t.i);
            const dV = Math.min(room, POUR_BOTTLE * dt * fx.clamp((c.hold - 0.1) * 3, 0, 1));
            if (dV > 0) { lab.addPortion(t.i, C.reagentPortion(c.obj.r.id, dV), "pour"); quota(c, dV); }
            const r = c.obj.r;
            c.pour = {x1: c.lip.x, y1: c.lip.y + 2, x2: TX(t.i) + 1, y2: vis[t.i].sy, color: {...D.hexRgb(r.color), a: r.alpha}, w: 3.6};
        } else if (c.kind === "tube") {
            const src = st.tubes[c.obj.i];
            if (src.vol <= 0.0005) { if (c.auto) c.auto.quota.done = true; return; }
            const color = C.tubeColor(src);
            if (t.type === "waste") {
                const p = C.takePortion(src, POUR_TUBE * 1.5 * dt);
                st.waste = Math.min(1, st.waste + p.vol / 120);
                lab.removed(c.obj.i);
                c.pour = {x1: c.lip.x, y1: c.lip.y + 2, x2: WASTE.x + 4, y2: WASTE.y - 10 - (0.08 + st.waste * 0.6) * WASTE.h, color, w: 3};
            } else {
                const dst = st.tubes[t.i], room = C.CAP - dst.vol;
                if (room <= 0.01) return full(c, t.i);
                lab.addPortion(t.i, C.takePortion(src, Math.min(room, POUR_TUBE * dt)), "pour");
                lab.removed(c.obj.i);
                c.pour = {x1: c.lip.x, y1: c.lip.y + 2, x2: TX(t.i) + 1, y2: vis[t.i].sy, color, w: 3};
            }
        } else if (c.kind === "pipette") {
            const pip = st.pipette;
            if (t.type === "bottle") {
                const r = C.REAGENTS[t.k];
                if (pip.mL > 0.01 && pip.id !== r.id) { if (!c.warned) { c.warned = true; ctx.toast("Pipetkada başqa məhlul var — əvvəlcə tullantı stəkanına boşaldın (reaktivi çirkləndirməyin).", {kind: "warn"}); } return; }
                pip.id = r.id; pip.mL = Math.min(C.PIPETTE_CAP, pip.mL + 2.5 * dt);
                if (pip.mL >= C.PIPETTE_CAP && c.auto) c.auto.quota.filled = true;
            } else if (t.type === "waste") { pip.mL = Math.max(0, pip.mL - 3 * dt); if (!pip.mL) pip.id = null; }
            else if (t.type === "tube") {
                if (pip.mL < C.DROP * 0.99) { if (!c.warned) { c.warned = true; ctx.toast("Pipetka boşdur — onu reaktiv şüşəsinin ağzına aparın.", {kind: "warn"}); } if (c.auto) c.auto.quota.done = true; return; }
                if (C.CAP - st.tubes[t.i].vol < C.DROP) return full(c, t.i);
                c.acc += dt * 5;
                if (c.acc >= 1) { c.acc -= 1; pip.mL -= C.DROP; emitDrop(t.i, c.obj.tip.x, c.obj.tip.y + 2, "reagent", pip.id); quota(c, 1); }
            }
        } else if (c.kind === "dropper" && t.type === "tube") {
            if (C.CAP - st.tubes[t.i].vol < C.DROP) return full(c, t.i);
            c.acc += dt * 3;
            if (c.acc >= 1) { c.acc -= 1; emitDrop(t.i, c.obj.tip.x, c.obj.tip.y + 2, "ind", c.ind.id); quota(c, 1); }
        } else if (c.kind === "rod" && t.type === "tube") {
            lab.stir(t.i, dt * 0.25);
        } else if (c.kind === "strip" && t.type === "tube" && strip.wet == null && c.hold > 0.45) {
            const pH = C.tubePH(st.tubes[t.i]);
            if (st.tubes[t.i].vol < 0.6) { if (!c.warned) { c.warned = true; ctx.toast("Kağız mayeyə çatmır — şüşədə ən azı 0,6 mL olmalıdır.", {kind: "warn"}); } return; }
            strip.wet = pH; strip.wetTube = t.i;
            if (c.auto) c.auto.quota.done = true;
        }
    }
    function full(c, i) {
        if (!c.warned) { c.warned = true; ctx.toast(`№${i + 1} şüşə dolub (${fmt(C.CAP, 0)} mL).`, {kind: "warn"}); }
        if (c.auto) c.auto.quota.done = true;
    }
    function quota(c, n) { if (c.auto) { c.auto.quota.left -= n; if (c.auto.quota.left <= 1e-6) c.auto.quota.done = true; } }
    function autoStep(c) {
        const a = c.auto, q = a.quota;
        if (c.kind === "pipette" && q.fill && q.filled && !a.moved) {
            a.moved = true; q.fill = null;
            stage.tween(c, {fx: TX(q.tube), fy: TTOP + 6}, 0.6, fx.ease.inOutCubic);
        }
        if (q.done && !a.ending) { a.ending = true; window.setTimeout(() => { if (carry === c) release(); }, 250); }
    }
    function emitDrop(i, x, y, kind, id) {
        const color = kind === "ind" ? {...D.hexRgb(C.INDICATOR[id].color), a: 0.9} : {...D.hexRgb(C.REAGENT[id].color), a: 0.7};
        drops.push({i, x, y, vy: 40, kind, id, color});
    }

    return {
        vis, tubes, startAuto, feel,
        busy: () => !!carry,
        stripAuto(i) {
            if (carry) return false;
            grab("strip", {kind: "strip"}, {x: PAPER.x, y: PAPER.y - 40}, {x: PAPER.x, y: PAPER.y});
            carry.auto = {quota: {left: 1}, dest: {x: TX(i), y: TTOP + 20}};
            stage.tween(carry, {fx: TX(i), fy: TTOP + 30}, 0.6, fx.ease.inOutCubic);
            return true;
        },
        probeTo(i) {
            if (carry) return;
            if (i == null) { probeObj.inside = null; st.probeIn = null; stage.tween(probeObj.tip, {x: STORE.x, y: BENCH - 10}, 0.4); return; }
            probeObj.inside = null;
            stage.tween(probeObj.tip, probeTip(i), 0.5, fx.ease.inOutCubic).then(() => { probeObj.inside = i; st.probeIn = i; lab.probeIn(i); });
        },
        reset() {
            carry = null; drops.length = 0; bubbles.clear(); strip.visible = false; feel.reset();
            probeObj.inside = null; probeObj.tip = {x: STORE.x, y: BENCH - 10};
            vis.forEach(v => { v.from = null; v.mix = 1; });
        },
    };
}
