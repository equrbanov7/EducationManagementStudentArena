// Kimya · Titrləmə — səhnə: ştativ + büret, kolba, rəflər və əl jestləri (pipetka ilə analit
// köçürmə, büreti doldurma, indikator damızdırma, kranı fırlatma, kolbanı çalxalama/daşıma,
// pH-metr zondu, yuyucu şüşə, maqnit qarışdırıcı). Axın və qarışma burada; kimya titration_chem.js-də.
import * as C from "./titration_chem.js";
import * as D from "./titration_draw.js";
import {createFeel} from "./titration_feel.js";

export const BENCH = 560, BX = 650, ROD = 572;
const STIR = {x: BX, y: 530}, PREP = {x: 470, y: BENCH};
const WASTE = {x: 812, w: 80, h: 92}, METER = {x: 975, y: BENCH}, KCL = {x: 1132, w: 46, h: 62};
const SHELF = 176, TIT_X = [64, 136], IND_X = [228, 292, 356];
const AN_X = [50, 112, 174, 236], AN = {w: 50, h: 100};
const PIP_HOME = {x: 314, y: 552}, WASH_HOME = {x: 384, y: BENCH};
export const INSET = {x: 694, y: 78, w: 130, h: 214};
export const BOARD = {x: 862, y: 282, w: 226, h: 178};
const POSE = {x: BX + 96, y: 29, tilt: -1.65};
const PROBE_LEN = 134, PROBE_TILT = 0.17, PROBE_DX = -12;
const QMAX = 1.0;                    // mL/s — tam açıq kran

export function buildScene(ctx, lab) {
    const {stage, kit} = ctx, {draw, fx} = kit, st = lab.st, fmt = kit.fmt;
    const drops = [];
    let carry = null, acc = 0, phase = 0, stirAng = 0, surf = BENCH, warned = {}, ripple = 0;
    const flaskObj = {x: st.spot === "stir" ? STIR.x : PREP.x, y: st.spot === "stir" ? STIR.y : PREP.y, ox: 0, oy: 0, z: 14};
    const under = () => st.spot === "stir" && !(carry?.kind === "flask" && carry.mode === "carry") && Math.abs(flaskObj.x + flaskObj.ox - BX) < 14;
    const mouth = () => ({x: flaskObj.x + flaskObj.ox, y: flaskObj.y + flaskObj.oy - D.FL.H});
    const covers = () => D.flaskHeight(st.flask.V + st.fresh.V) > 10;
    const immersed = () => st.probeIn && covers();
    const feel = createFeel(ctx, lab, BX);
    const warnOnce = (key, text) => { if (!warned[key]) { warned[key] = true; ctx.toast(text, {kind: "warn"}); } };

    // ── fon ───────────────────────────────────────────────────────────────
    stage.on("background", g => {
        draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: false, tint: "#e7eef3"});
        draw.shelfBoard(g, 18, SHELF, 400);
        draw.tag(g, "Titrantlar", 100, SHELF + 34, {size: 10});
        draw.tag(g, "İndikatorlar", 292, SHELF + 34, {size: 10});
        D.poster(g, 22, 226, 250, 116);
        D.stand(g, ROD, BX, BENCH);
        D.board(g, BOARD, lab.boardData());
        D.meter(g, METER.x, METER.y, lab.meterText(), immersed());
        D.cable(g, METER.x + 64, METER.y - 51, probeTop().x, probeTop().y, BENCH - 6);
        draw.tag(g, "Analitlər (naməlum qatılıq)", 143, BENCH + 18, {size: 10, bg: "#fff7ed", color: "#9a3412"});
    });
    function probeTop() {
        if (st.probeIn && carry?.kind !== "probe") { const m = mouth(); return {x: m.x + PROBE_DX + PROBE_LEN * Math.sin(PROBE_TILT), y: flaskObj.y + flaskObj.oy - 3 - PROBE_LEN * Math.cos(PROBE_TILT)}; }
        return {x: probe.tip.x, y: probe.tip.y - 150};
    }

    // ── maqnit qarışdırıcı (düymə) ───────────────────────────────────────
    stage.add({
        z: 6, hit: p => Math.hypot(p.x - (STIR.x + 62), p.y - (BENCH - 12)) < 14, cursor: "pointer",
        draw(g, s, {hovered}) { D.stirrer(g, STIR.x, STIR.y + 30, st.stir, stage.time, hovered); },
        onClick() { lab.setStir(!st.stir); },
    });
    // qarışdırıcının gövdəsi masadadır (BENCH), kolba onun üst plitəsində dayanır (STIR.y)

    // ── büret + kran ──────────────────────────────────────────────────────
    const burette = stage.add({
        z: 12, cursor: "grab",
        hit: p => Math.hypot(p.x - BX, p.y - D.BUR.cock) < 32,
        draw(g, s, {hovered}) {
            const b = st.bur;
            D.burette(g, {x: BX, r: b.id ? b.r : null, color: b.id ? "#bcd7ea" : null, open: st.open, drop: acc / C.DROP, t: stage.time, hover: hovered || carry?.kind === "cock"});
            D.inset(g, INSET, b.id ? b.r : null, "#bcd7ea", fmt, b.id ? {x: BX, y: D.burY(b.r)} : null);
            if ((hovered && !carry) || carry?.kind === "cock") draw.tag(g, st.open > 0.01 ? `Kran ${Math.round(st.open * 100)} %` : "Fırladın · klik = 1 damcı", BX - 36, D.BUR.cock, {size: 11, bg: "#1d4ed8", color: "#fff", align: "right"});
        },
        onPointerDown(p) {
            if (carry) return null;
            const cy = D.BUR.cock, a0 = Math.atan2(cy - p.y, p.x - BX), open0 = st.open;
            let moved = 0, last = p;
            carry = {kind: "cock"};
            lab.hint("cock");
            return {
                move(q) {
                    moved += Math.hypot(q.x - last.x, q.y - last.y); last = q;
                    let d = Math.atan2(cy - q.y, q.x - BX) - a0;
                    while (d > Math.PI) d -= 2 * Math.PI;
                    while (d < -Math.PI) d += 2 * Math.PI;
                    lab.setOpen(fx.clamp(open0 + d / (Math.PI / 2), 0, 1));
                },
                up() {
                    carry = null; lab.hint("");
                    if (moved < 4 && st.open < 0.01) singleDrop();
                    ctx.changed();
                },
            };
        },
    });
    void burette;

    // ── kolba (çalxalama / daşıma) ───────────────────────────────────────
    stage.add(Object.assign(flaskObj, {
        hit(p) { const m = mouth(); return Math.abs(p.x - m.x) < D.FL.W / 2 + 4 && p.y > m.y - 4 && p.y < flaskObj.y + flaskObj.oy + 4 && !(Math.abs(p.x - BX) < 32 && Math.abs(p.y - D.BUR.cock) < 32); },
        cursor: "grab",
        draw(g, s, {hovered}) {
            const f = st.flask, x = this.x + this.ox, y = this.y + this.oy;
            const pH = lab.pH(), col = C.liquidColor(f, pH);
            const lp = C.localPH(f, st.fresh);
            let plume = null;
            if (lp != null && col.any) { const lc = C.liquidColor(f, lp); plume = {hex: lc.hex, a: Math.min(0.9, st.fresh.V / 0.12) * Math.min(1, 0.4 + Math.abs(lp - pH) / 2)}; }
            const onStir = st.stir && st.spot === "stir" && !carry?.mode;
            surf = D.flask(g, {x, y, V: f.V + st.fresh.V, color: col.hex, alpha: 0.6 + col.depth * 0.32, plume, t: stage.time, phase,
                tiltSurf: st.swirl * Math.sin(phase) * 0.9, vortex: onStir && f.V > 3 ? 1 : 0, stir: stirAng, hover: hovered && !carry,
                inner: st.probeIn && carry?.kind !== "probe" ? gg => D.probe(gg, x + PROBE_DX, y - 3, PROBE_TILT, PROBE_LEN) : null});
            if (ripple > 0) { g.strokeStyle = `rgba(255,255,255,${ripple})`; g.lineWidth = 1.2; g.beginPath(); g.ellipse(BX, surf + 1, 12 * (1.4 - ripple), 2.5 * (1.4 - ripple), 0, 0, 6.283); g.stroke(); }
            if (carry?.kind === "flask" && carry.mode === "carry") flaskTargets(g);
            if ((hovered && !carry) || carry?.kind === "flask") draw.tag(g, f.V > 0 ? `${fmt(f.V + st.fresh.V, 1)} mL` : "boş kolba", x, y + 16, {size: 10});
        },
        onPointerDown(p) {
            if (carry) return null;
            const start = {x: p.x, y: p.y}, home = {x: this.x, y: this.y};
            let last = p;
            carry = {kind: "flask", mode: null};
            lab.hint("flask");
            return {
                move(q) {
                    const dx = q.x - start.x, dy = q.y - start.y, sp = Math.hypot(q.x - last.x, q.y - last.y);
                    last = q;
                    if (!carry.mode && Math.hypot(dx, dy) > 80) { carry.mode = "carry"; flaskObj.z = 900; st.probeIn && lab.toast("Zond kolba ilə birlikdə aparılır."); }
                    if (carry.mode === "carry") { flaskObj.x = home.x + dx; flaskObj.y = fx.clamp(home.y + dy, 200, BENCH); flaskObj.ox = 0; flaskObj.oy = 0; return; }
                    flaskObj.ox = fx.clamp(dx * 0.25, -9, 9); flaskObj.oy = fx.clamp(dy * 0.12, -4, 2);
                    st.swirl = Math.min(1.4, st.swirl + sp * 0.012);
                },
                up() {
                    const c = carry; carry = null; lab.hint(""); flaskObj.z = 14;
                    if (c.mode === "carry") placeFlask(); else stage.tween(flaskObj, {ox: 0, oy: 0}, 0.25);
                    ctx.changed();
                },
            };
        },
    }));
    function flaskTargets(g) {
        g.save(); g.setLineDash([8, 7]); g.lineWidth = 2; g.strokeStyle = "rgba(37,99,235,.6)"; g.fillStyle = "rgba(59,130,246,.06)";
        for (const [x, y, label] of [[STIR.x, STIR.y, "Büretin altı"], [PREP.x, PREP.y, "Masa"], [WASTE.x, BENCH, "Tullantıya boşalt"]]) {
            const near = Math.abs(flaskObj.x - x) < 60;
            g.strokeStyle = near ? "rgba(37,99,235,.95)" : "rgba(37,99,235,.45)";
            g.beginPath(); g.roundRect(x - 66, y - 140, 132, 146, 14); g.fill(); g.stroke();
            g.setLineDash([]); draw.tag(g, label, x, y - 152, {size: 11}); g.setLineDash([8, 7]);
        }
        g.restore();
    }
    function placeFlask() {
        const x = flaskObj.x;
        if (Math.abs(x - WASTE.x) < 60) {
            lab.emptyFlask();
            st.spot = "prep";
        } else st.spot = Math.abs(x - STIR.x) < Math.abs(x - PREP.x) ? "stir" : "prep";
        const to = st.spot === "stir" ? STIR : PREP;
        stage.tween(flaskObj, {x: to.x, y: to.y}, 0.35, fx.ease.outBack);
        feel.place(0.3);
        if (st.spot === "stir") lab.done("move");
    }
    function moveFlask(spot) {
        st.spot = spot; const to = spot === "stir" ? STIR : PREP;
        stage.tween(flaskObj, {x: to.x, y: to.y}, 0.4, fx.ease.inOutCubic);
        feel.place(0.38);
    }

    // ── şüşələr: titrant, indikator, analit ──────────────────────────────
    const titrants = C.TITRANTS.map((t, i) => stage.add({
        t, x: TIT_X[i], y: SHELF, w: 64, h: 104, tilt: 0, z: 20, home: {x: TIT_X[i], y: SHELF},
        draw(g, s, {hovered}) {
            D.reagent(g, {x: this.x, y: this.y, w: 54, h: 92, tilt: this.tilt, color: "#b9d5e8", formula: t.formula, sub: `${fmt(st.conc, 3)} M`,
                stripe: t.kind === "base" ? "#2563eb" : "#dc2626", cap: t.cap, open: carry?.obj === this, hovered: hovered && !carry, level: 0.7});
        },
        onPointerDown(p) { return grab("titrant", this, p); },
    }));
    const indBottles = C.INDICATORS.map((ind, k) => stage.add({
        ind, x: IND_X[k], y: SHELF, w: 52, h: 104, z: 20,
        draw(g, s, {hovered}) { D.dropperBottle(g, this.x, this.y, ind, carry?.ind !== ind, hovered && !carry); },
        onPointerDown(p) { return grab("dropper", {ind, tip: {x: this.x, y: this.y - 72}}, p, {x: this.x, y: this.y - 72}); },
    }));
    void indBottles;
    const analytes = C.ANALYTES.map((a, k) => stage.add({
        a, x: AN_X[k], y: BENCH, w: AN.w + 8, h: AN.h + 12, z: 16,
        draw(g, s, {hovered}) {
            const open = carry?.kind === "pipette" && carry.fill === a.id;
            D.reagent(g, {x: this.x, y: this.y, w: AN.w, h: AN.h, color: a.liquid, formula: a.formula, sub: "? M", stripe: a.kind === "acid" ? "#dc2626" : "#2563eb", open, hovered: hovered && !carry, level: 0.75});
        },
        onPointerDown(p) { if (carry) return null; lab.toast("Analiti pipetka ilə götürün: pipetkanı şüşəyə salın."); lab.pickAnalyte(a.id); return null; },
    }));

    // ── pipetka, yuyucu şüşə, zond ───────────────────────────────────────
    void analytes;
    const pipette = stage.add({
        tip: {...PIP_HOME}, tilt: 0, z: 18,
        hit(p) { return Math.abs(p.x - this.tip.x) < 16 && p.y > this.tip.y - 290 && p.y < this.tip.y - 60; },
        draw(g, s, {hovered}) {
            const a = st.pip.id && C.ANALYTE[st.pip.id];
            g.save(); g.translate(this.tip.x, this.tip.y); g.rotate(this.tilt);
            D.pipette(g, 0, 0, st.pipVol, st.pip.mL / st.pipVol, a ? fx.mix(a.liquid, "#6b9fc2", 0.45) : "#cfe3f1", hovered && !carry);
            g.restore();
            if (this.tip.x === PIP_HOME.x && this.tip.y === PIP_HOME.y) draw.vessel(g, {type: "cylinder", x: PIP_HOME.x, y: BENCH, w: 30, h: 70, level: 0, t: stage.time});
        },
        onPointerDown(p) { return grab("pipette", this, p, this.tip); },
    });
    const wash = stage.add({
        x: WASH_HOME.x, y: WASH_HOME.y, tilt: 0, sq: 0, z: 18, w: 60, h: 112, home: {...WASH_HOME},
        draw(g, s, {hovered}) { this.nozzle = D.washBottle(g, this.x, this.y, this.tilt, this.sq, hovered && !carry); },
        onPointerDown(p) { return grab("wash", this, p); },
    });
    const probe = stage.add({
        tip: {x: KCL.x, y: BENCH - 8}, z: 17,
        hit(p) { return !st.probeIn && Math.abs(p.x - this.tip.x) < 14 && p.y > this.tip.y - 152 && p.y < this.tip.y - 40; },
        draw(g) {
            if (!st.probeIn || carry?.kind === "probe") D.probe(g, this.tip.x, this.tip.y);
            draw.vessel(g, {type: "beaker", x: KCL.x, y: BENCH, w: KCL.w, h: KCL.h, level: 0.55, color: "#cfe7f5", alpha: 0.45, t: stage.time, wave: 0.4});
            draw.tag(g, "KCl", KCL.x, BENCH + 16, {size: 9});
        },
        onPointerDown(p) { return grab("probe", this, p, this.tip); },
    });
    // flask-dakı zondu tutmaq
    stage.add({
        z: 15.5,
        hit(p) {
            if (!st.probeIn || carry) return false;
            const h = flaskObj.y + flaskObj.oy - 3 - p.y;
            return h > PROBE_LEN - 46 && h < PROBE_LEN + 4 && Math.abs(p.x - (mouth().x + PROBE_DX + h * Math.sin(PROBE_TILT))) < 11;
        },
        cursor: "grab",
        onPointerDown(p) { st.probeIn = false; const t = probeTop(); probe.tip = {x: t.x, y: t.y + 150}; lab.probeChanged(); return grab("probe", probe, p, probe.tip); },
    });
    stage.add({z: 15, draw(g) {
        draw.vessel(g, {type: "beaker", x: WASTE.x, y: BENCH, w: WASTE.w, h: WASTE.h, level: 0.06 + Math.min(0.6, st.waste / 300), color: "#c9b9d6", alpha: 0.45, t: stage.time, wave: 0.5, ticks: 5});
        draw.tag(g, "Tullantı", WASTE.x, BENCH + 16, {size: 10, bg: "#fee2e2", color: "#991b1b"});
    }});

    // ── axınlar, damcılar, əldəki damcıladıcı ────────────────────────────
    stage.add({z: 950, draw(g) {
        const c = carry;
        if (c?.pour) stream(g, c.pour.x1, c.pour.y1, c.pour.x2, c.pour.y2, c.pour.w, c.pour.color);
        const Q = flowRate();
        if (Q >= 0.3 && st.bur.id) stream(g, BX, D.BUR.tip, BX, under() ? surf : BENCH - 30, 1.2 + Q * 1.6, "#cfe3f1");
        for (const d of drops) {
            g.fillStyle = d.ind ? C.rgbaCss(d.ind.id === "phph" ? "#dfe7ee" : d.ind.bottle, 0.9) : "rgba(190,215,235,.95)";
            g.beginPath(); g.ellipse(d.x, d.y, 2.4, 3.4, 0, 0, 6.283); g.fill();
        }
        if (c?.kind === "dropper") {
            g.save(); g.translate(c.obj.tip.x, c.obj.tip.y); g.rotate(c.target ? -0.38 : 0);
            D.dropper(g, 0, 0, c.obj.ind, c.target ? 0.5 + 0.5 * Math.sin(stage.time * 14) : 0); g.restore();
        }
    }});
    function stream(g, x1, y1, x2, y2, w, color) {
        if (y2 <= y1 + 2) return;
        g.save(); g.lineCap = "round";
        const wob = Math.sin(stage.time * 30) * 0.6;
        g.strokeStyle = "rgba(70,110,135,.35)"; g.lineWidth = w + 1.6;
        g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(x1 + (x2 - x1) * 0.15 + wob, y1 + (y2 - y1) * 0.3, x2 + wob, y2); g.stroke();
        g.strokeStyle = C.rgbaCss(color, 0.85); g.lineWidth = w;
        g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(x1 + (x2 - x1) * 0.15 + wob, y1 + (y2 - y1) * 0.3, x2 + wob, y2); g.stroke();
        g.restore();
    }

    // ── tutma jesti ───────────────────────────────────────────────────────
    function grab(kind, obj, p, anchor = obj) {
        if (carry) return null;
        carry = {kind, obj, ind: obj.ind, ox: p.x - anchor.x, oy: p.y - anchor.y, target: null, timer: 0, count: 0, pour: null};
        if (obj.z != null) { obj.z0 = obj.z; obj.z = 900; }
        lab.hint(kind);
        return {
            move(q) {
                const c = carry; if (!c) return;
                const nx = fx.clamp(q.x - c.ox, 10, stage.W - 10), ny = fx.clamp(q.y - c.oy, 10, stage.H);
                if (kind === "pipette" || kind === "probe" || kind === "dropper") { c.free = {x: nx, y: ny}; if (!c.target) Object.assign(obj.tip, c.free); }
                else { c.free = {x: nx, y: ny}; if (!c.target) { obj.x = nx; obj.y = ny; } }
            },
            up() { release(); },
        };
    }
    function release() {
        const c = carry; if (!c) return;
        carry = null; lab.hint("");
        const obj = c.obj;
        if (obj.z0 != null) obj.z = obj.z0;
        if (c.kind === "titrant" || c.kind === "wash") { stage.tween(obj, {x: obj.home.x, y: obj.home.y, tilt: 0}, 0.45, fx.ease.outCubic); obj.sq = 0; }
        else if (c.kind === "pipette") { stage.tween(obj.tip, {x: PIP_HOME.x, y: PIP_HOME.y}, 0.45, fx.ease.outCubic); stage.tween(obj, {tilt: 0}, 0.3); }
        else if (c.kind === "probe") {
            const m = mouth(), t = obj.tip;
            if (Math.abs(t.x - m.x) < 45 && t.y > m.y - 30 && t.y < flaskObj.y + 20) {
                st.probeIn = true; lab.probeChanged();
                if (!covers()) ctx.toast("Zondun şüşə kürəsi mayeyə batmır — yuyucu şüşədən distillə su əlavə edin.", {kind: "warn"});
            } else stage.tween(obj.tip, {x: KCL.x, y: BENCH - 8}, 0.4, fx.ease.outCubic);
        }
        ctx.changed();
    }
    function startAuto(kind, opts = {}) {
        if (carry) return false;
        if (kind === "titrant") {
            const b = titrants.find(t => t.t.id === opts.id); grab("titrant", b, b);
            carry.auto = true; carry.target = "pose"; stage.tween(b, {x: POSE.x, y: POSE.y, tilt: POSE.tilt}, 0.6, fx.ease.inOutCubic);
        } else if (kind === "dropper") {
            const k = C.INDICATORS.findIndex(d => d.id === opts.id), tip = {x: IND_X[k], y: SHELF - 72};
            grab("dropper", {ind: C.INDICATORS[k], tip}, tip, tip); carry.auto = opts.n || 2;
        } else if (kind === "pipette") {
            grab("pipette", pipette, pipette.tip, pipette.tip); carry.auto = opts.id; carry.stage = "fill";
        }
        return true;
    }

    // ── axın / qarışma / jestlərin hədəfi ────────────────────────────────
    function flowRate() {
        const b = st.bur;
        if (!b.id || b.r >= C.BURETTE - 1e-6 || st.open <= 0.005) return 0;
        return QMAX * Math.pow(st.open, 1.6) * Math.sqrt((C.BURETTE + 30 - b.r) / (C.BURETTE + 30));
    }
    function singleDrop() {
        const b = st.bur;
        if (!b.id || b.r > C.BURETTE - C.DROP) { ctx.toast("Büret boşdur — əvvəlcə titrantla doldurun.", {kind: "warn"}); return; }
        releaseDrop(C.DROP);
    }
    function releaseDrop(vol) {
        st.bur.r = Math.min(C.BURETTE, st.bur.r + vol);
        drops.push({x: BX, y: D.BUR.tip + 4, vy: 60, vol});
        lab.burChanged();
    }
    function landing(d, y) {
        feel.drop(d.x, y, d.ind ? "ind" : under() ? "in" : "spill");
        if (d.ind) {
            if (under() || Math.abs(d.x - mouth().x) < 16) lab.addIndicator(d.ind.id);
            ripple = 1; return;
        }
        if (under()) { lab.deliver(d.vol); ripple = 1; }
        else lab.spill(d.vol);
    }
    stage.on("update", (dt, real) => {
        const c = carry;
        // kran axını
        const Q = flowRate();
        if (dt > 0 && Q > 0) {
            const dv = Math.min(Q * dt, C.BURETTE - st.bur.r);
            if (Q < 0.3) { acc += dv; if (acc >= C.DROP) { acc -= C.DROP; releaseDrop(C.DROP); } }
            else { acc = 0; st.bur.r += dv; lab.burChanged(); if (under()) lab.deliver(dv); else lab.spill(dv); }
            if (st.bur.r >= C.BURETTE - 1e-6) { lab.setOpen(0); ctx.toast("Büret boşaldı — yenidən doldurun.", {kind: "warn"}); }
        }
        for (let i = drops.length - 1; i >= 0; i--) {
            const d = drops[i];
            d.vy += 1600 * dt; d.y += d.vy * dt;
            const floor = (d.ind ? Math.abs(d.x - mouth().x) < 18 : under()) ? surf : under() ? surf : BENCH - 30;
            if (d.y >= floor) { drops.splice(i, 1); landing(d, floor); }
        }
        ripple = Math.max(0, ripple - real * 2.5);
        // qarışma
        const onStir = st.stir && st.spot === "stir" && !c?.mode;
        if (onStir) { stirAng += dt * 18; st.swirl = Math.max(st.swirl, 0.08); }
        const k = 0.25 + st.swirl * 6 + (onStir ? 5 : 0);
        if (st.fresh.V > 0 && dt > 0) C.transfer(st.fresh, st.flask, 1 - Math.exp(-k * dt));
        phase += real * (5 + 6 * st.swirl);
        if (c?.kind !== "flask") st.swirl *= Math.exp(-real * 1.6);
        if (st.swirl > 0.6) lab.done("swirl");
        feel.frame(dt, real, {Q, under: under(), pour: c?.pour ? c.kind : null, onStir: onStir && dt > 0, x: flaskObj.x + flaskObj.ox, y: flaskObj.y + flaskObj.oy, surf});
        if (!c || c.kind === "cock" || c.kind === "flask") return;
        updateCarry(c, dt, real);
    });
    function updateCarry(c, dt, real) {
        const m = mouth(), free = c.free;
        if (c.kind === "titrant") {
            const b = c.obj, near = c.auto || (free && Math.abs(free.x - POSE.x) < 90 && free.y < 190);
            if (near && !c.target) { c.target = "pose"; stage.tween(b, {x: POSE.x, y: POSE.y, tilt: POSE.tilt}, 0.3); }
            if (c.target && !c.hid) { c.hid = true; ctx.hint(""); }
            else if (!near && c.target) { c.target = null; stage.tween(b, {tilt: 0}, 0.2); if (free) { b.x = free.x; b.y = free.y; } }
            c.pour = null;
            if (c.target && Math.abs(b.tilt - POSE.tilt) < 0.05) {
                const ok = lab.canFill(b.t.id);
                if (ok) {
                    const mx = b.x + 92 * Math.sin(b.tilt), my = b.y - 92 * Math.cos(b.tilt);
                    c.pour = {x1: mx, y1: my, x2: BX, y2: 64, w: 4, color: "#cfe3f1"};
                    if (dt > 0 && lab.fill(b.t.id, 7 * dt)) { if (c.auto) { release(); } }
                } else if (c.auto) release();
            }
        } else if (c.kind === "dropper") {
            if (c.leave != null) { c.leave -= real; if (c.leave <= 0) release(); return; }
            const tip = c.obj.tip, tx = m.x - 8, ty = m.y - 6;
            const near = c.auto || (free && Math.abs(free.x - m.x) < 34 && free.y > m.y - 80 && free.y < m.y + 30);
            if (c.auto && !c.target) stage.tween(tip, {x: tx, y: ty}, 0.5, fx.ease.inOutCubic);
            c.target = near ? "flask" : null;
            if (!near && free) Object.assign(tip, free);
            if (near && !c.auto) Object.assign(tip, {x: tx, y: ty});
            if (near && Math.hypot(tip.x - tx, tip.y - ty) < 2) {
                c.timer += real;
                if (c.timer > 0.45 && c.count < 12) {
                    c.timer = 0; c.count++;
                    drops.push({x: tip.x, y: tip.y + 3, vy: 40, ind: c.obj.ind});
                    if (c.auto && c.count >= c.auto) c.leave = 0.35;
                }
            }
        } else if (c.kind === "pipette") pipetteStep(c, dt, real, free, m);
        else if (c.kind === "wash") {
            const w = c.obj, near = free && Math.hypot(free.x + 31 - m.x, free.y - 104 - (m.y - 12)) < 64;
            if (near && !c.target) { c.target = "flask"; stage.tween(w, {x: m.x - 66, y: m.y + 70, tilt: 0.42}, 0.25); }
            else if (!near && c.target) { c.target = null; stage.tween(w, {tilt: 0}, 0.2); }
            if (!near && free) { w.x = free.x; w.y = free.y; }
            c.pour = null; w.sq = 0;
            if (c.target && Math.abs(w.tilt - 0.42) < 0.03 && w.nozzle) {
                w.sq = 1;
                c.pour = {x1: w.nozzle.x, y1: w.nozzle.y, x2: m.x - 4, y2: surf, w: 2.4, color: "#d6ecf8"};
                if (dt > 0) lab.addWater(4 * dt);
            }
        } else if (c.kind === "probe" && free) {
            const t = c.obj.tip;
            if (Math.abs(free.x - m.x) < 45 && free.y > m.y - 30 && free.y < flaskObj.y + 20) Object.assign(t, {x: m.x + 10, y: Math.min(free.y, flaskObj.y - 12)});
            else Object.assign(t, free);
        }
    }
    function pipetteStep(c, dt, real, free, m) {
        const tip = pipette.tip;
        if (c.auto) {      // klaviatura: analiti götür → kolbaya köçür
            if (c.stage === "fill") {
                const k = C.ANALYTES.findIndex(a => a.id === c.auto), tx = AN_X[k], ty = BENCH - 16;
                if (!c.moving) { c.moving = true; stage.tween(tip, {x: tx, y: ty}, 0.6, fx.ease.inOutCubic); }
                if (Math.hypot(tip.x - tx, tip.y - ty) < 1 && dt > 0) { c.fill = c.auto; if (lab.pipFill(c.auto, dt)) { c.stage = "drain"; c.moving = false; c.fill = null; } }
            } else {
                const tx = m.x - 7, ty = m.y + 24;
                if (!c.moving) { c.moving = true; stage.tween(tip, {x: tx, y: ty}, 0.7, fx.ease.inOutCubic); stage.tween(pipette, {tilt: under() ? -0.36 : -0.12}, 0.7); }
                if (Math.hypot(tip.x - tx, tip.y - ty) < 1 && dt > 0 && lab.pipDrain(dt)) release();
            }
            return;
        }
        if (!free) return;
        const k = C.ANALYTES.findIndex((a, i) => Math.abs(free.x - AN_X[i]) < 20 && free.y > BENCH - AN.h + 20 && free.y < BENCH + 10);
        c.fill = null;
        if (k !== c.dwellK) { c.dwellK = k; c.dwell = 0; }
        if (k >= 0) {
            Object.assign(tip, {x: AN_X[k], y: BENCH - 16}); pipette.tilt = 0;
            c.dwell += real;
            c.fill = C.ANALYTES[k].id;
            if (dt > 0 && c.dwell > 0.3) lab.pipFill(c.fill, dt);
        } else if (Math.abs(free.x - m.x) < 34 && free.y > m.y - 40 && free.y < flaskObj.y) {
            Object.assign(tip, {x: m.x - 7, y: m.y + 24}); pipette.tilt = under() ? -0.36 : -0.12;
            if (dt > 0) lab.pipDrain(dt);
        } else { Object.assign(tip, free); pipette.tilt = 0; }
    }

    return {
        startAuto, singleDrop, moveFlask, flowRate, immersed, covers,
        busy: () => !!carry,
        swirl() { st.swirl = Math.min(1.4, st.swirl + 1.2); },
        destroy: () => feel.destroy(),
        resetVisual() {
            feel.reset();
            drops.length = 0; acc = 0; warned = {}; carry = null;
            flaskObj.x = st.spot === "stir" ? STIR.x : PREP.x; flaskObj.y = st.spot === "stir" ? STIR.y : PREP.y; flaskObj.ox = flaskObj.oy = 0;
            Object.assign(pipette.tip, PIP_HOME); pipette.tilt = 0;
            Object.assign(probe.tip, {x: KCL.x, y: BENCH - 8});
            titrants.forEach(b => Object.assign(b, {x: b.home.x, y: b.home.y, tilt: 0}));
            Object.assign(wash, {x: WASH_HOME.x, y: WASH_HOME.y, tilt: 0, sq: 0});
        },
        warnOnce,
    };
}
