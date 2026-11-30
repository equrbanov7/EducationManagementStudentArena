// Fizika · İstilik və hal dəyişməsi — SƏHNƏ: masa, rəf, ştativ; sürüklənən qızdırıcılar (ocaq, plitə,
// buz hamamı) və fırlanan güc dəstəkləri; rəfdəki maddələr; metal bloklar (maşa ilə); zond, qarışdırıcı
// çubuq, damcıladıcı, qapaq, saniyəölçən; «Molekullar» pəncərəsi və canlı etiketlər.
import * as D from "./heating_draw.js";
import * as M from "./heating_model.js";
import {createMolecules} from "./heating_molecules.js";

const G = D.GEO, TAU = Math.PI * 2;
const BY = G.GAUZE - 2, TOP = BY - G.BH;
const ITEMS = [["ice", "Buz", 60], ["water", "Su", 132], ["ethanol", "Spirt", 198], ["paraffin", "Parafin", 264], ["tin", "Qalay", 330], ["lead", "Qurğuşun", 394]];
const BLOCK_X = {iron: 466, unknown: 546};
const PHASE = {solid: "bərk", melt: "əriyir", liquid: "maye", boil: "qaynayır", gas: "buxar"};
const STEPS = [
    "Rəfdən buzu (və ya başqa maddəni) stəkana sürükləyin.",
    "Qaz ocağını və ya elektrik plitəsini ştativin altına sürükləyin.",
    "Gücü artırmaq üçün qızdırıcının dəstəyini fırladın.",
    "Zondu nümunəyə salın — qızma əyrisi çəkilməyə başlayacaq.",
];

export function buildScene(ctx, lab) {
    const {stage, kit} = ctx, {draw, fx} = kit, {st, sim} = lab, fmt = kit.fmt;
    const mol = createMolecules(fx, draw);
    const follow = (o, tx, ty, real, k = 14) => { if (stage.dragging === o) return; const f = Math.min(1, real * k); o.x += (tx - o.x) * f; o.y += (ty - o.y) * f; };
    const slotPower = () => (st.heater in st.pw ? st.pw[st.heater] / 1500 : 0);
    let step = -1;

    stage.on("background", g => {
        draw.room(g, stage.W, stage.H, {benchY: G.BENCH, shelf: {x: 24, y: G.SHELF, w: 584}, window: false, tint: "#cfdbe5"});
        D.poster(g, draw);
        for (const [, label, x] of ITEMS) draw.tag(g, label, x, G.SHELF + 32, {size: 10});
        draw.tag(g, "Dəmir blok", BLOCK_X.iron, G.SHELF + 32, {size: 10});
        draw.tag(g, "Naməlum metal", BLOCK_X.unknown + 4, G.SHELF + 32, {size: 10, bg: "#fff7ed", color: "#9a3412"});
        if (st.heater === "bath") D.bath(g, draw, heaters.bath.x, G.BENCH, true, "back", stage.time);
        D.tripod(g, fx, G.AX, G.BENCH, G.GAUZE, st.heater === "burner" ? slotPower() : st.heater === "plate" ? slotPower() * 0.5 : 0);
        D.rack(g, draw, G.RACK, G.BENCH);
        D.meter(g, draw, G.METER.x, G.METER.y, fmt(sim.reading, 1), !!lab.body());
    });

    // ── qızdırıcılar ─────────────────────────────────────────────────────
    const heaters = {};
    for (const id of ["burner", "plate", "bath"]) {
        heaters[id] = stage.add({
            id, heaterDev: true, x: st.heater === id ? G.AX : G.HOME[id], y: G.BENCH, z: 8, draggable: true,
            hit(p) {
                const dx = Math.abs(p.x - this.x), up = this.y - p.y;
                if (id === "burner") return dx < 46 && up > -4 && up < 76;
                if (id === "plate") return dx < 88 && up > -4 && up < 116;
                return st.heater === "bath" ? dx < 158 && up > -4 && up < 176 && (dx > 104 || up < 36) : dx < 78 && up > -4 && up < 76;
            },
            onGrab() { if (st.heater === id) lab.setHeater("none"); },
            onDrop() { return true; },
            update(dt, s, real) {
                follow(this, st.heater === id ? G.AX : G.HOME[id], G.BENCH, real);
                if (stage.dragging !== this) this.z = id === "bath" && st.heater === "bath" ? 30 : 8;
            },
            draw(g, s, {hovered, dragging}) {
                const {x, y} = this, t = stage.time, inSlot = st.heater === id && Math.abs(x - G.AX) < 6;
                if (id === "burner") {
                    D.burner(g, draw, x, y);
                    g.fillStyle = "#475569"; g.fillRect(x + 40, y - 15, 14, 7);
                    D.flame(g, fx, x, y - 72, st.pw.burner / 1500, t, inSlot ? G.GAUZE + 7 : null);
                    if (st.pw.burner > 0) draw.tag(g, `${st.pw.burner} Vt`, x - 4, y + 16, {size: 11, bg: "#fff7ed", color: "#9a3412"});
                } else if (id === "plate") {
                    D.plate(g, draw, fx, x, y, fx.clamp((sim.Tplate - 80) / 500, 0, 1), `${st.pw.plate} Vt`);
                    if (sim.Tplate > 45) draw.tag(g, `səth ${fmt(sim.Tplate, 0)} °C`, x - 20, y + 16, {size: 10, bg: "#fef2f2", color: "#991b1b"});
                } else {
                    if (st.heater !== "bath") D.bath(g, draw, x, y, false, "back", t);
                    D.bath(g, draw, x, y, st.heater === "bath", "front", t);
                    sim.bathX = x;
                }
                if (hovered && !dragging && st.heater !== id) draw.grabHalo(g, x, y - 40, 62, false);
            },
        });
    }
    stage.zone({x: G.AX - 118, y: G.BENCH - 128, w: 236, h: 150, label: "Qızdırıcını bura qoyun", accepts: o => !!o.heaterDev,
        onDrop(o) { lab.setHeater(o.id); ctx.sound?.play("thud", {volume: 0.5}); return true; }});

    function knob(dev, dx, dy, r) {
        const host = heaters[dev];
        return stage.add({
            z: 9, cursor: "pointer", dev,
            hit: p => Math.hypot(p.x - (host.x + dx), p.y - (host.y + dy)) < r + 9,
            update() { this.z = host.z + 1; },
            onPointerDown() {
                let moved = false;
                const kx = host.x + dx, ky = host.y + dy;
                return {
                    move(q) {
                        if (Math.hypot(q.x - kx, q.y - ky) < 5) return;
                        moved = true;
                        const a = (((Math.atan2(q.y - ky, q.x - kx) - Math.PI * 0.75) % TAU) + TAU) % TAU;
                        lab.setPower(dev, (a > Math.PI * 1.5 ? (a > Math.PI * 1.75 ? 0 : 1) : a / (Math.PI * 1.5)) * 1500);
                    },
                    up() { if (!moved) lab.setPower(dev, st.pw[dev] > 0 ? 0 : 500); ctx.changed(); },
                };
            },
            draw(g, s, {hovered}) { D.knob(g, host.x + dx, host.y + dy, r, st.pw[dev] / 1500, hovered); },
        });
    }
    const knobs = {burner: knob("burner", 64, -12, 11), plate: knob("plate", 48, -58, 17)};

    // ── A qabı (ştativdə) və B kalorimetri ───────────────────────────────
    stage.add({z: 14, draw(g) {
        const a = st.A, t = stage.time, Tb = sim.out.TbA;
        if (a.vessel === "beaker") {
            const liquid = a.sub && a.ml > 1e-6;
            const fog = liquid && Number.isFinite(Tb) ? fx.clamp((a.T - (Tb - 55)) / 50, 0, 1) * (st.lid ? 1 : 0.75) : 0;
            const r = D.beaker(g, draw, fx, {x: G.AX, by: BY, s: a, Tb, t, boil: sim.boil, heat: sim.heat, stir: st.stir === "A", lid: st.lid, n: a.n, fog, cracked: a.cracked});
            sim.surfA = r.surf;
        } else if (a.vessel === "crucible") { D.crucible(g, draw, fx, G.AX, G.GAUZE, a, t, a.n); sim.surfA = G.GAUZE - 30; }
        if (a.sub) {
            const ph = lab.phase(), sub = M.SUBS[a.sub], x = G.AX - (a.vessel === "crucible" ? 70 : 96), y = a.vessel === "crucible" ? G.GAUZE - 76 : TOP + 34;
            const cooling = sim.out.intoA < -1e-6;
            const word = cooling && ph === "melt" ? "bərkiyir" : cooling && ph === "boil" ? "kondensasiya" : PHASE[ph] || "";
            draw.tag(g, `${fmt((a.ms + a.ml + a.mv) * 1000, 0)} q · ${word}`, x, y, {size: 12, align: "right"});
            const m0 = a.ms + a.ml + a.mv + a.lost;
            if (ph === "melt") draw.tag(g, cooling ? `bərkiyib: ${fmt(100 * a.ms / m0, 0)} %` : `əriyib: ${fmt(100 * (1 - a.ms / m0), 0)} %`, x, y + 26, {size: 11, align: "right", bg: "#e0f2fe", color: "#075985"});
            else if (a.lost > 5e-4) draw.tag(g, `buxarlanıb: ${fmt(a.lost * 1000, 0)} q`, x, y + 26, {size: 11, align: "right", bg: "#fef2f2", color: "#991b1b"});
            else if (a.mv > 5e-4) draw.tag(g, `buxar: ${fmt(a.mv * 1000, 0)} q`, x, y + 26, {size: 11, align: "right", bg: "#fef2f2", color: "#991b1b"});
            if (ph === "boil" && Math.abs(st.kPa - 101) > 3) draw.tag(g, `${sub.name} ${fmt(Tb, 1)} °C-də qaynayır`, x, y + 52, {size: 11, align: "right", bg: "#fef9c3", color: "#854d0e"});
        }
    }});
    stage.add({z: 14, draw(g) { sim.surfB = D.cup(g, draw, fx, G.BX, G.BENCH, st.B, stage.time, st.stir === "B"); }});

    // ── rəfdəki maddələr ─────────────────────────────────────────────────
    for (const [id, , x] of ITEMS) stage.add({
        subItem: id, x, y: G.SHELF, w: 62, h: 86, z: 30, draggable: true,
        onDrop() { return false; },
        draw(g, s, {hovered, dragging}) {
            D.shelfItem(g, draw, fx, id, this.x, this.y, dragging, stage.time);
            if (hovered && !dragging) draw.grabHalo(g, this.x, this.y - 36, 40, false);
            if (dragging) draw.tag(g, `${st.mass} q`, this.x, this.y - 98, {bg: "#1d4ed8", color: "#fff", size: 12});
        },
    });
    const zA = {x: G.AX - 100, y: TOP - 44, w: 200, h: G.BH + 64}, zB = {x: G.BX - 74, y: G.BENCH - 206, w: 148, h: 220};
    stage.zone({...zA, label: "Qaba əlavə et", accepts: o => !!o.subItem, onDrop(o) { lab.addSample(o.subItem, "A"); return false; }});
    stage.zone({...zB, label: "Kalorimetrə tök", accepts: o => o.subItem === "water", onDrop(o) { lab.addSample(o.subItem, "B"); return false; }});
    stage.zone({...zA, label: "Mayeyə sal / torun üstünə qoy", accepts: o => !!o.blockObj, onDrop(o) { lab.placeBlock(o.kind, "A"); return true; }});
    stage.zone({...zB, label: "Kalorimetrə sal", accepts: o => !!o.blockObj, onDrop(o) { lab.placeBlock(o.kind, "B"); return true; }});
    for (const [z, where] of [[zA, "A"], [zB, "B"]]) {
        stage.zone({...z, label: "Zondu sal", accepts: o => o.tool === "probe", onDrop() { lab.setProbe(where); ctx.sound?.play("click"); return true; }});
        stage.zone({...z, label: "Qarışdır", accepts: o => o.tool === "rod", onDrop() { lab.setStir(where); ctx.sound?.play("clink", {volume: 0.35, pitch: 1.6}); return true; }});
    }
    stage.zone({...zA, y: TOP - 60, h: 110, label: "Qapağı bağla", accepts: o => o.tool === "lid", onDrop() { return lab.setLid(true); }});

    // ── metal bloklar ────────────────────────────────────────────────────
    for (const kind of ["iron", "unknown"]) stage.add({
        kind, blockObj: true, z: 16, draggable: true, x: BLOCK_X[kind], y: G.SHELF,
        pos() { const at = st.blocks[kind].at; return at === "gauze" ? [G.AX, G.GAUZE] : at === "A" ? [G.AX - 8, BY - 5] : at === "B" ? [G.BX, G.BENCH - 15] : [BLOCK_X[kind], G.SHELF]; },
        hit(p) { const k = Math.cbrt(st.blocks[kind].m / 0.2); return Math.abs(p.x - this.x) < 38 * k && p.y < this.y + 6 && p.y > this.y - 54 * k; },
        onGrab() { lab.grabBlock(kind); },
        onDrop() { if (st.blocks[kind].at === "hand") lab.placeBlock(kind, "shelf"); return true; },
        update(dt, s, real) { if (st.blocks[kind].at !== "hand") { const [x, y] = this.pos(); follow(this, x, y, real); } },
        draw(g, s, {hovered, dragging}) {
            const b = st.blocks[kind];
            if (dragging && b.T > 45) D.tongs(g, this.x, this.y - 22, 62);
            D.block(g, draw, fx, this.x, this.y, b, hovered && !dragging);
            if (dragging || (b.at === "shelf" && b.T > 30)) draw.tag(g, `${fmt(b.T, 0)} °C`, this.x, this.y - 66 - (dragging && b.T > 45 ? 60 : 0), {size: 12, bg: b.T > 60 ? "#b91c1c" : "#1d4ed8", color: "#fff"});
        },
    });

    // ── alətlər: zond, çubuq, damcıladıcı, qapaq, saniyəölçən ─────────────
    const probe = stage.add({
        tool: "probe", z: 20, draggable: true, x: G.RACK, y: G.BENCH - 8, tilt: 0,
        hit(p) { return Math.abs(p.x - this.x - Math.sin(this.tilt) * (this.y - p.y)) < 13 && p.y < this.y + 6 && p.y > this.y - 200; },
        onGrab() { if (st.probe) lab.setProbe(null); },
        onDrop() { return true; },
        update(dt, s, real) {
            let x = G.RACK, y = G.BENCH - 8, tilt = 0;
            if (st.probe === "A") { [x, y, tilt] = st.A.vessel === "crucible" ? [G.AX + 10, G.GAUZE - 16, -0.22] : st.A.vessel === "none" ? [G.AX - 12, G.GAUZE - 42, 0.16] : [G.AX + 48, BY - 12, -0.1]; }
            else if (st.probe === "B") [x, y, tilt] = [G.BX - 28, G.BENCH - 24, 0.08];
            follow(this, x, y, real);
            this.tilt += ((stage.dragging === this ? 0 : tilt) - this.tilt) * Math.min(1, real * 10);
        },
        draw(g, s, {hovered, dragging}) {
            const hx = this.x + Math.sin(this.tilt) * 196, hy = this.y - Math.cos(this.tilt) * 196;
            D.cable(g, G.METER.x + 34, G.METER.y - 78, hx, hy, 0);
            D.probe(g, this.x, this.y, this.tilt, hovered && !dragging, draw);
            if (st.probe || dragging) draw.tag(g, `${fmt(sim.reading, 1)} °C`, hx + (this.tilt < 0 ? 40 : -38), hy + 8, {size: 12, bg: "#0f1f1a", color: "#86efac"});
        },
    });
    stage.add({
        tool: "rod", z: 19, draggable: true, x: G.RACK + 28, y: G.BENCH - 6, tilt: 0.1,
        hit(p) { return Math.abs(p.x - this.x - Math.sin(this.tilt) * (this.y - p.y)) < 15 && p.y < this.y + 6 && p.y > this.y - 194; },
        onGrab() { if (st.stir) lab.setStir(null); },
        onDrop() { return true; },
        update(dt, s, real) {
            const c = Math.cos(stage.time * 6), sn = Math.sin(stage.time * 6);
            let x = G.RACK + 28, y = G.BENCH - 6, tilt = 0.1;
            if (st.stir === "A") [x, y, tilt] = [G.AX - 30 + c * 16, BY - 10 + sn * 2, -0.12 + c * 0.07];
            else if (st.stir === "B") [x, y, tilt] = [G.BX + 20 + c * 10, G.BENCH - 22 + sn * 2, 0.1 + c * 0.06];
            follow(this, x, y, real, st.stir ? 30 : 14);
            this.tilt += ((stage.dragging === this ? 0 : tilt) - this.tilt) * Math.min(1, real * 12);
        },
        draw(g, s, {hovered, dragging}) { D.rod(g, this.x, this.y, this.tilt, hovered && !dragging, draw); },
    });
    /** Damcının düşəcəyi isti səth: plitə (ştativin altında deyilsə) və ya torun üstündəki blok. */
    function dripTarget(x) {
        const b = lab.blockAt("gauze"), pl = heaters.plate;
        if (b && Math.abs(x - G.AX) < 30) { const h = 40 * Math.cbrt(b.m / 0.2); return {surf: G.GAUZE - h - 6, T: b.T, left: G.AX - 30, right: G.AX + 34}; }
        if (Math.abs(x - pl.x) < 74 && st.heater !== "plate") return {surf: pl.y - 114, T: sim.Tplate, left: pl.x - 72, right: pl.x + 72};
        return {surf: G.BENCH, T: M.ROOM, left: x - 20, right: x + 20};
    }
    lab.drip = x => {
        const pl = heaters.plate, b = lab.blockAt("gauze");
        x ??= b && b.T > sim.Tplate ? G.AX : pl.x + (Math.random() - 0.5) * 60;
        if (x === pl.x && st.heater === "plate" && !b) { ctx.toast("Plitə ştativin altındadır — damcı üçün onu kənara çəkin və ya blok qızdırın.", {kind: "warn"}); return; }
        const tg = dripTarget(x);
        lab.fx.drip(x, tg.surf - 150, tg.surf, tg.T, tg.left, tg.right);
    };
    stage.add({
        tool: "dropper", z: 19, draggable: true, x: G.RACK + 56, y: G.BENCH - 8,
        hit(p) { return Math.abs(p.x - this.x) < 13 && p.y < this.y + 4 && p.y > this.y - 112; },
        onDrop(p, zone, moved) { if (moved) { const tg = dripTarget(this.x); lab.fx.drip(this.x, this.y, tg.surf, tg.T, tg.left, tg.right); } return false; },
        draw(g, s, {hovered, dragging}) { D.dropper(g, this.x, this.y, hovered && !dragging, draw, true); if (dragging) draw.tag(g, "İsti səthin üstündə buraxın", this.x, this.y - 126, {size: 11}); },
    });
    stage.add({
        tool: "lid", z: 18, draggable: true, x: st.lid ? G.AX : G.LID.x, y: st.lid ? TOP : G.LID.y,
        hit(p) { return Math.abs(p.x - this.x) < 80 && p.y < this.y + 6 && p.y > this.y - 28; },
        onGrab() { if (st.lid) lab.setLid(false); },
        onDrop() { return true; },
        update(dt, s, real) { follow(this, st.lid ? G.AX : G.LID.x, st.lid ? TOP + 1 : G.LID.y, real); },
        draw(g, s, {hovered, dragging}) {
            const k = st.lid ? sim.lidKick || 0 : 0;
            if (!st.lid && !dragging) draw.shadow(g, this.x, G.BENCH + 2, 150, 0.2);
            D.lid(g, this.x, this.y - k * 3, st.lid || dragging ? 168 : 118, Math.sin(stage.time * 43) * 0.035 * k);
            if (hovered && !dragging) draw.grabHalo(g, this.x, this.y - 12, 30, false);
            if (!st.lid && !dragging) draw.tag(g, "Qapaq", this.x, G.BENCH + 18, {size: 10});
        },
    });
    stage.add({
        z: 6, x: G.WATCH.x, y: G.WATCH.y, cursor: "pointer",
        hit(p) { return Math.hypot(p.x - this.x, p.y - this.y) < 44; },
        onClick() { lab.toggleWatch(); },
        draw(g, s, {hovered}) { D.stopwatch(g, draw, this.x, this.y, st.watch.t, st.watch.on, hovered); },
    });

    // ── molekullar, titrəyən hava, ipucu ─────────────────────────────────
    function molView() {
        const a = st.A, sub = M.SUBS[a.sub];
        if (sub) {
            const m0 = a.ms + a.ml + a.mv + a.lost || 1, ph = lab.phase(), Tb = sim.out.TbA, Tk = a.T + 273.15;
            const Tref = Number.isFinite(Tb) ? (M.SUBS[a.sub].Tb0 + 273.15) * 1.35 : (sub.Tm + 273.15) * 1.7;
            const pot = ((a.ml + a.mv + a.lost) * sub.lam + (a.mv + a.lost) * sub.L) / (m0 * (sub.lam + sub.L));
            const text = {
                solid: [`${sub.solid}: bərk hal`, "Hissəciklər qəfəsdə yerində rəqs edir"],
                melt: ["Ərimə — temperatur dəyişmir", "Enerji rabitələri qırır: potensial ↑"],
                liquid: ["Maye hal", "Hissəciklər toxunur, amma sürüşür"],
                boil: ["Qaynama — temperatur dəyişmir", "Enerji molekulları mayedən qoparır"],
                gas: ["Qaz (buxar)", "Molekullar sərbəst və sürətlə uçur"],
            }[ph] || ["", ""];
            if (sim.out.intoA < -1e-6 && ph === "melt") text.splice(0, 2, "Bərkimə — temperatur dəyişmir", "Rabitələr yaranır: enerji ayrılır");
            if (sim.out.intoA < -1e-6 && ph === "boil") text.splice(0, 2, "Kondensasiya — temperatur dəyişmir", "Buxar mayeyə çevrilir: enerji ayrılır");
            return {id: a.sub, color: a.sub === "paraffin" ? "#e8d48a" : sub.color, solid: a.ms / m0, liquid: a.ml / m0, gas: a.mv / m0, lost: a.lost / m0, Tk,
                kin: Tk / Tref, pot, caption: text[0], detail: text[1], plateau: ph === "melt" || ph === "boil", title: `${sub.name} · ${fmt(a.T, 1)} °C`};
        }
        const b = lab.blockAt("gauze");
        if (b) return {id: "blk" + b.kind, color: fx.heatColor(b.T, "#aab4c0"), solid: 1, liquid: 0, gas: 0, lost: 0, Tk: b.T + 273.15, kin: (b.T + 273.15) / 1650, pot: 0,
            caption: "Metal: bərk qəfəs", detail: b.T > 480 ? "Güclü rəqs — metal közərir" : "Qızdıqca rəqs güclənir", title: `${lab.blockName(b)} · ${fmt(b.T, 0)} °C`};
        return null;
    }
    stage.on("update", (dt, real) => { if (st.mol) mol.update(dt > 0 ? real : 0, molView()); });
    function nextStep() {
        if (!st.A.sub && !lab.blockAt("gauze") && !st.B.sub) return 0;
        if (st.mission === "cal") return 4;
        if (st.heater === "none") return 1;
        if (st.heater !== "bath" && lab.power() === 0) return 2;
        if (!st.probe) return 3;
        return 4;
    }
    stage.on("overlay", g => {
        const t = stage.time, k = st.heater === "bath" ? 0 : slotPower();
        D.shimmer(g, G.AX - 112, G.GAUZE - 10, 44, 210, t, k);
        D.shimmer(g, G.AX + 112, G.GAUZE - 10, 44, 210, t + 3, k);
        if (st.heater !== "plate") D.shimmer(g, heaters.plate.x, heaters.plate.y - 116, 150, 150, t, fx.clamp((sim.Tplate - 60) / 400, 0, 1));
        if (st.heater !== "burner" && stage.dragging !== heaters.burner) D.shimmer(g, heaters.burner.x, heaters.burner.y - 150, 60, 150, t, st.pw.burner / 1500);
        if (st.mol) mol.render(g, G.INSET.x, G.INSET.y, G.INSET.w, G.INSET.h);
        if (Math.abs(st.kPa - 101) > 3) draw.tag(g, `Təzyiq: ${st.kPa} kPa`, G.AX, TOP - 62, {size: 12, bg: "#fef9c3", color: "#854d0e"});
        if (st.fast) draw.tag(g, "⏩ ×10", 1150, 310, {size: 12, bg: "#1d4ed8", color: "#fff"});
        const s = nextStep();
        if (s !== step) { step = s; ctx.hint(STEPS[s] || lab.missionHint?.() || ""); }
        if (s < 4 && !stage.dragging) {                                           // növbəti addımın pulsasiyası
            const hs = st.heater in knobs ? knobs[st.heater] : null, hd = heaters[st.heater];
            const [x, y, r] = s === 0 ? [60, G.SHELF - 26, 40] : s === 1 ? [G.HOME.burner, G.BENCH - 40, 58] : s === 2 && hs ? [hd.x + (st.heater === "burner" ? 64 : 48), hd.y + (st.heater === "burner" ? -12 : -58), 24] : [probe.x, probe.y - 170, 28];
            const p = 0.5 + 0.5 * Math.sin(t * 4.5);
            g.strokeStyle = `rgba(37,99,235,${0.35 + 0.5 * p})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r + 5 * p, 0, TAU); g.stroke();
        }
    });
    return {heaters, refreshHint() { step = -1; }};
}
