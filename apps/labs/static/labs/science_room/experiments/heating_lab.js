// Fizika · İstilik və hal dəyişməsi — LABORATORİYANIN VƏZİYYƏTİ: nə haradadır, zaman addımı, ölçmə
// tarixçəsi (zondun göstərişi), platoların aşkarlanması, jurnal sətirlərinin hesabı, hazır tapşırıqlar.
// Fizikanın özü heating_model.js-dədir; burada yalnız «kim nəyi hara qoydu» və ölçmələr saxlanılır.
import * as M from "./heating_model.js";

export const RUN_COLORS = {water: "#2563eb", ethanol: "#9333ea", paraffin: "#ca8a04", tin: "#64748b", lead: "#334155", block: "#c2410c", cup: "#0d9488"};
export const BAND = {1: ["ərimə", "#0ea5e9"], 2: ["qaynama", "#ef4444"], 3: ["donma", "#6366f1"], 4: ["kondensasiya", "#14b8a6"]};
export const MISSIONS = [
    {value: "curve", label: "Qızma əyrisi", hint: "−20 °C buz → su → buxar: qrafikdə iki platonu izləyin."},
    {value: "c", label: "Xüsusi istilik tutumu", hint: "Su ≈20 °C qızanda «Jurnala yaz»; sonra spirtlə eyni güclə təkrarlayın."},
    {value: "lambda", label: "Ərimə istiliyi", hint: "Buz əriyib qurtaranda «Jurnala yaz»: λ = P·t / m."},
    {value: "cal", label: "Kalorimetr", hint: "Bloku kalorimetrə sürükləyin, tarazlıqda «Jurnala yaz»."},
    {value: "mountain", label: "Dağda qaynama", hint: "Everest zirvəsi, 31 kPa: su ≈70 °C-də qaynayır."},
];
const r2 = v => Math.round(v * 100) / 100;

function defaults() {
    return {
        heater: "none", pw: {burner: 0, plate: 0}, mass: 100, iceT: -20, kPa: 101, loss: false, lid: false, stir: null, fast: false, mol: true,
        probe: null, A: {...M.emptySample(), vessel: "beaker", n: 0, m0: 0, cracked: false, dry: false}, B: {...M.emptySample(), m0: 0},
        blocks: {iron: {kind: "iron", c: M.METALS.fe.c, m: 0.2, T: M.ROOM, at: "shelf"}, unknown: {kind: "unknown", c: 0, m: 0.2, T: M.ROOM, at: "shelf"}},
        unknown: M.UNKNOWN_POOL[Math.floor(Math.random() * M.UNKNOWN_POOL.length)], guess: null, calOk: false,
        book: {sup: 0, heat: 0, melt: 0, vap: 0, blk: 0}, bookB: {heat: 0, melt: 0, vap: 0},
        t: 0, clock: 0, hdt: 0.5, watch: {t: 0, on: false}, hist: [], prev: [], run: null, markA: null, markB: null, cal: null, mission: null,
    };
}

export function createLab(ctx, saved) {
    const fmt = ctx.kit.fmt;
    const st = defaults();
    if (saved?.st) {
        const s = saved.st;
        for (const k of Object.keys(st)) if (s[k] !== undefined && s[k] !== null && typeof s[k] === typeof st[k]) st[k] = (typeof st[k] === "object" && !Array.isArray(st[k])) ? {...st[k], ...s[k]} : s[k];
        for (const k of ["probe", "stir", "guess", "run", "markA", "markB", "cal", "mission"]) if (s[k] !== undefined) st[k] = s[k];
        if (!M.METALS[st.unknown]) st.unknown = "cu";
        st.hist = Array.isArray(s.hist) ? s.hist.filter(Array.isArray).slice(-620) : [];
        st.prev = Array.isArray(s.prev) ? s.prev.slice(-2) : [];
        for (const b of Object.values(st.blocks)) if (b.at === "hand") b.at = "shelf";
    }
    st.blocks.unknown.c = M.METALS[st.unknown].c;
    const sim = {reading: M.ROOM, boil: 0, heat: 0, Tplate: M.ROOM, out: {TbA: 100, TbB: 100, boilRate: 0, intoA: 0}, boilTime: 0, dryTime: 0, acc: 0, last: null, hadIce: false, phase: null, tick: 0};
    const lab = {st, sim, fx: null, ui: null, onRun: null};
    const A = () => st.A, B = () => st.B;
    const blocks = () => Object.values(st.blocks);
    const blockAt = at => blocks().find(b => b.at === at) || null;
    const say = (text, kind = "warn") => ctx.toast(text, {kind});
    const blockName = b => (b.kind === "iron" ? "Dəmir blok" : "Naməlum metal");

    lab.kPa = () => (st.kPa === 101 ? 101.325 : st.kPa);      // sürgüdə 101 kPa = normal atmosfer təzyiqi
    lab.power = () => (st.heater in st.pw ? st.pw[st.heater] : 0);
    lab.blockAt = blockAt;
    lab.blockName = blockName;
    lab.Tb = () => M.boilPoint(st.A.sub, lab.kPa());
    lab.phase = () => M.phaseOf(st.A, lab.Tb());

    /** Zondun toxunduğu cisim (yoxdursa — hava). */
    lab.body = () => {
        if (st.probe === "A") {
            if (st.A.sub) return {key: "A:" + st.A.sub, kind: "A", T: st.A.T, sub: st.A.sub, label: M.SUBS[st.A.sub].name, color: RUN_COLORS[st.A.sub]};
            const b = blockAt("gauze");
            if (b) return {key: "blk:" + b.kind, kind: "block", T: b.T, block: b.kind, label: blockName(b), color: RUN_COLORS.block};
        } else if (st.probe === "B" && st.B.sub) return {key: "B", kind: "B", T: st.B.T, sub: "water", label: "Kalorimetrdəki su", color: RUN_COLORS.cup};
        return null;
    };

    { const b0 = lab.body(); if (b0) sim.reading = b0.T; sim.Tplate = M.ROOM + (st.pw.plate / 1500) * 580; }   // bərpadan sonra zond artıq nümunədədir

    function newRun(body) {
        if (st.hist.length >= 4 && st.run) {
            const step = Math.ceil(st.hist.length / 140);
            const pick = st.hist.filter((_, i) => i % step === 0 || i === st.hist.length - 1);
            st.prev.push({label: st.run.label, color: st.run.color, pts: pick.map(p => [p[0], p[1]]), ptsQ: pick.map(p => [p[2], p[1]])});
            if (st.prev.length > 2) st.prev.shift();
        }
        st.hist = []; st.t = 0; st.hdt = 0.5; st.markA = st.markB = null;
        Object.assign(st.book, {sup: 0, heat: 0, melt: 0, vap: 0, blk: 0});
        sim.acc = 0; sim.last = null;
        st.run = body ? {key: body.key, kind: body.kind, sub: body.sub || null, block: body.block || null, label: body.label, color: body.color} : null;
        lab.onRun?.();
    }
    lab.clearRuns = () => { st.prev = []; st.run = null; newRun(lab.body()); if (lab.body()) sample(lab.body(), true); };

    function sample(body, force) {
        const a = st.A, isA = body.kind === "A";
        const ms = isA ? a.ms * 1000 : 0, vap = isA ? (a.mv + a.lost) * 1000 : 0, T = r2(sim.reading);
        let flag = 0;
        if (sim.last && isA) {                                             // hal dəyişməsi kütlələrin dəyişməsindən (tərəzi) aşkarlanır
            const dms = ms - sim.last.ms, dv = vap - sim.last.vap;
            flag = dms < -1e-4 ? 1 : dms > 1e-4 ? 3 : dv > 1e-4 ? 2 : dv < -1e-4 ? 4 : 0;
        }
        if (!force && sim.last && st.t - sim.last.t < 0.02) return;
        st.hist.push([r2(st.t), T, Math.round(st.book.sup) / 1000, Math.round(ms * 100) / 100, Math.round(vap * 100) / 100, flag, Math.round((isA ? a.ms + a.ml + a.mv : 0) * 1e5) / 100]);
        sim.last = {t: st.t, T, ms, vap};
        if (st.hist.length > 600) { st.hist = st.hist.filter((p, i) => i % 2 === 0 || p[5] !== st.hist[i - 1]?.[5]); st.hdt *= 2; }
    }

    function stepOnce(h) {
        const model = {heater: st.heater, power: lab.power(), loss: st.loss, lid: st.lid, stir: st.stir, kPa: lab.kPa(), A: st.A, B: st.B, blocks: blocks(), book: st.book, bookB: st.bookB};
        const before = lab.phase();
        const out = M.step(model, h);
        sim.out = out;
        st.t += h; st.clock += h;
        if (st.watch.on) st.watch.t += h;
        const a = st.A;
        const plateGoal = M.ROOM + (st.pw.plate / 1500) * 580;
        sim.Tplate += (plateGoal - sim.Tplate) * (1 - Math.exp(-h / 6));
        // zond: istilik ətaləti τ
        const body = lab.body();
        const tau = body && st.stir === st.probe ? 0.25 : 0.5;
        sim.reading += ((body ? body.T : M.ROOM) - sim.reading) * (1 - Math.exp(-h / tau));
        if (body && st.run?.key !== body.key) { newRun(body); sample(body, true); }
        const after = lab.phase();
        if (body) {
            sim.acc += h;
            if (after !== before && body.kind === "A") { sample(body, true); sim.acc = 0; }
            else if (sim.acc >= st.hdt) { sim.acc = 0; sample(body); }
        }
        // hadisələr
        if (a.sub === "water" && a.ms > 1e-6) sim.hadIce = true;
        if (before === "solid" && after === "melt" && a.sub === "water") lab.fx?.iceCrack();
        if (sim.hadIce && a.sub === "water" && a.ms === 0 && st.book.melt > 1 && st.book.sup > 1) { sim.hadIce = false; ctx.complete?.("melt"); }
        sim.boilTime = after === "boil" && st.probe === "A" && Math.abs(sim.reading - out.TbA) < 0.6 ? sim.boilTime + h : 0;
        if (sim.boilTime > 8) ctx.complete?.("boil");
        if (a.sub && M.massOf(a) < 1e-6) dry();
        if (out.overheat && lab.power() > 0) {
            st.pw[st.heater] = 0; lab.ui?.sync();
            say("Parafin 200 °C-dən yuxarıda alışa bilər — qızdırıcı söndürüldü.");
        }
        if (!a.sub && a.dry && !a.cracked && a.vessel === "beaker" && lab.power() > 0 && !blockAt("gauze")) {
            sim.dryTime += h;
            if (sim.dryTime > 10) { a.cracked = true; st.pw[st.heater] = 0; lab.ui?.sync(); lab.fx?.glassCrack(); say("Boş stəkan həddən artıq qızıb çatladı! Yeni maddə qoyanda stəkan dəyişdiriləcək."); }
        }
    }
    function dry() {
        const a = st.A, keep = {vessel: a.vessel};
        Object.assign(a, M.emptySample(), keep, {n: 0, m0: 0, dry: true, cracked: false});
        sim.dryTime = 0;
        for (const b of blocks()) if (b.at === "A") { b.at = "shelf"; st.cal = null; }
        lab.fx?.crackle();
        say("Qab qurudu — maye tamamilə buxarlandı! Qızdırıcını söndürün.");
        if (st.lid) { st.lid = false; lab.ui?.sync(); }
    }

    lab.tick = dt => {
        let left = dt * (st.fast ? 10 : 1);
        while (left > 1e-9) { const h = Math.min(0.05, left); left -= h; stepOnce(h); }
        if (dt > 0) {
            const k = Math.min(1, dt * 4);
            sim.boil += (Math.min(1, sim.out.boilRate / 3.5e-4) - sim.boil) * k;
            const rising = st.A.sub && st.A.ml > 1e-6 && sim.out.intoA > 0 ? Math.min(1, sim.out.intoA / 700) : 0;
            sim.heat += (rising - sim.heat) * k;
        }
    };

    // ── hərəkətlər ───────────────────────────────────────────────────────
    lab.setHeater = id => { st.heater = id; lab.ui?.sync(); ctx.changed(); };
    lab.setPower = (dev, v) => {
        if (!(dev in st.pw)) return;
        v = Math.max(0, Math.min(1500, Math.round(v / 50) * 50));
        if (v === st.pw[dev]) return;
        st.pw[dev] = v;
        const now = performance.now();
        if (now - sim.tick > 55) { sim.tick = now; ctx.sound?.play("tick", {volume: 0.6, pitch: 0.8 + v / 2500}); }
        lab.ui?.sync();
    };
    lab.addSample = (id, where = "A") => {
        const sub = M.SUBS[id === "ice" ? "water" : id], subId = id === "ice" ? "water" : id, m = st.mass / 1000;
        if (where === "B") {
            if (subId !== "water" || id === "ice") { say("Kalorimetrə yalnız su tökün."); return false; }
            if (st.B.ml + m > 0.3 + 1e-9) { say("Kalorimetr dolub."); return false; }
            M.mixIn(st.B, "water", m, M.ROOM, false); st.B.m0 = st.B.ml;
            lab.fx?.pour("B", sub.color); ctx.changed(); return true;
        }
        const a = st.A;
        if (blockAt("gauze")) { say("Torun üstündə blok var — əvvəlcə onu götürün."); return false; }
        if (a.sub && a.sub !== subId) { say("Qabda başqa maddə var — əvvəlcə «Qabı boşalt»."); return false; }
        if (a.sub && a.ms + a.ml < 1e-6) { say("Qab buxarla doludur — əvvəlcə qapağı açın və ya qabı boşaldın."); return false; }
        const limit = sub.vessel === "crucible" ? 0.3 : 0.46 * sub.rhoL / 1000;
        if (a.ms + a.ml + m > limit + 1e-9) { say(sub.vessel === "crucible" ? "Tigelə ən çox 300 q sığır." : "Qab dolub."); return false; }
        const fresh = !a.sub;
        if (fresh) { Object.assign(a, M.emptySample(), {vessel: sub.vessel, n: 0, m0: 0, cracked: false, dry: false}); if (sub.vessel === "crucible") st.lid = false; st.run = null; sim.hadIce = false; }
        const solid = id === "ice" || id === "paraffin" || sub.metal;
        const hot = a.T;
        M.mixIn(a, subId, m, id === "ice" ? st.iceT : M.ROOM, solid);
        if (solid) a.n = Math.min(sub.metal ? 16 : 14, a.n + Math.max(1, Math.round(st.mass / (id === "ice" ? 14 : sub.metal ? 12 : 25))));
        a.m0 = a.ms + a.ml;
        lab.fx?.[solid ? "dropSolid" : "pour"]("A", sub.color, id, hot);
        lab.ui?.sync(); ctx.changed();
        return true;
    };
    lab.emptyVessel = (where = "A") => {
        if (where === "B") { Object.assign(st.B, M.emptySample(), {m0: 0}); for (const b of blocks()) if (b.at === "B") b.at = "shelf"; }
        else {
            Object.assign(st.A, M.emptySample(), {vessel: "beaker", n: 0, m0: 0, cracked: false, dry: false});
            for (const b of blocks()) if (b.at === "A" || b.at === "gauze") b.at = "shelf";
            st.lid = false;
        }
        st.cal = null; lab.ui?.sync(); ctx.changed();
    };
    lab.setLid = on => {
        const a = st.A;
        if (on && a.vessel !== "beaker") { say("Qapaq yalnız stəkana uyğundur."); return false; }
        if (!on && a.mv > 1e-7) { a.lost += a.mv; a.mv = 0; lab.fx?.puff(); }
        st.lid = on; ctx.sound?.play("clink", {volume: 0.5, pitch: 0.7});
        lab.ui?.sync(); ctx.changed(); return true;
    };
    lab.setStir = where => { st.stir = where; lab.ui?.sync(); ctx.changed(); };
    lab.setProbe = where => { st.probe = where; lab.ui?.sync(); ctx.changed(); };
    lab.grabBlock = kind => {
        const b = st.blocks[kind];
        if (st.cal?.kind === kind) st.cal = null;
        const was = b.at; b.at = "hand";
        if (was === "gauze" && !blockAt("gauze")) st.A.vessel = "beaker";
    };
    lab.placeBlock = (kind, at) => {
        const b = st.blocks[kind];
        if (b.at === "gauze" && at !== "gauze") { b.at = "hand"; if (!blockAt("gauze")) st.A.vessel = "beaker"; }
        if (st.cal?.kind === kind) st.cal = null;
        b.at = "shelf";
        if (at === "A" || at === "B") {
            const s = at === "A" ? st.A : st.B, liquid = s.sub && s.ml > 1e-6 && (at === "B" || s.vessel === "beaker");
            if (liquid && !blockAt(at)) {
                const Tb = M.boilPoint(s.sub, lab.kPa());
                st.cal = {kind, where: at, Tb0: Math.round(b.T * 10) / 10, Tw0: Math.round((st.probe === at ? sim.reading : s.T) * 10) / 10, t0: st.clock, mw: s.ml};
                b.at = at;
                lab.fx?.plunge(at, b.T, Tb);
            } else if (at === "A" && !s.sub && !blockAt("gauze")) {
                st.A.vessel = "none"; st.A.dry = false; st.A.cracked = false; st.lid = false; b.at = "gauze";
                ctx.sound?.play("clink", {volume: 0.7, pitch: 0.5});
            } else say(at === "B" ? "Əvvəlcə kalorimetrə su tökün (blok yalnız mayeyə salınır)." : "Bloku mayeyə və ya boş torun üstünə qoyun.");
        }
        lab.ui?.sync(); ctx.changed();
        return b.at;
    };
    lab.toggleWatch = () => {
        const w = st.watch;
        if (w.on) w.on = false; else if (w.t > 0) w.t = 0; else w.on = true;
        ctx.sound?.play("click"); ctx.changed();
    };

    // ── platolar və jurnal ───────────────────────────────────────────────
    function segments() {
        const h = st.hist, segs = [];
        for (let i = 1, s = 1; i <= h.length; i++) if (i === h.length || h[i][5] !== h[s]?.[5]) { if (i > s) segs.push({i: s - 1, j: i - 1, flag: h[s][5]}); s = i; }
        return segs;
    }
    lab.bands = () => {
        const h = st.hist, out = [];
        for (const s of segments()) {
            if (!s.flag) continue;
            let i = s.i;                                                      // zondun ətalətinə görə platonun əvvəlindəki «çatma» hissəsini at
            while (i < s.j - 1 && Math.abs(h[i][1] - h[s.j][1]) > 0.5) i++;
            if (h[s.j][0] - h[i][0] < 1.5) continue;
            out.push({i, j: s.j, flag: s.flag, t1: h[i][0], t2: h[s.j][0], q1: h[i][2], q2: h[s.j][2], label: BAND[s.flag][0], color: BAND[s.flag][1]});
        }
        return out;
    };
    const indexAt = t => { let best = 0; st.hist.forEach((p, i) => { if (Math.abs(p[0] - t) < Math.abs(st.hist[best][0] - t)) best = i; }); return best; };
    /** Qrafikə klik: platonun içindədirsə A və B onun uclarına, yoxsa növbə ilə A, B. */
    lab.pick = t => {
        if (!st.hist.length) return;
        const band = lab.bands().find(b => t >= b.t1 && t <= b.t2);
        if (band) { st.markA = band.t1; st.markB = band.t2; }
        else if (st.markA == null || st.markB != null) { st.markA = st.hist[indexAt(t)][0]; st.markB = null; }
        else { st.markB = st.hist[indexAt(t)][0]; if (st.markB < st.markA) [st.markA, st.markB] = [st.markB, st.markA]; }
        ctx.sound?.play("click"); lab.onRun?.(); ctx.changed();
    };
    lab.markNow = which => { if (!st.hist.length) { say("Əvvəlcə zondu nümunəyə salın."); return; } st[which] = st.hist.at(-1)[0]; if (st.markA != null && st.markB != null && st.markB < st.markA) [st.markA, st.markB] = [st.markB, st.markA]; lab.onRun?.(); ctx.changed(); };

    /** Jurnal sətri: {cells, sub, kind:"c"|"λ"|"L", value} və ya {error}. */
    lab.row = n => {
        const h = st.hist, P = lab.power();
        if (st.cal) {
            const c = st.cal, b = st.blocks[c.kind], s = c.where === "A" ? st.A : st.B;
            if (st.probe !== c.where) return {error: "Zondu blokun salındığı mayeyə qoyun."};
            if (Math.abs(b.T - s.T) > 0.25 || Math.abs(sim.reading - s.T) > 0.15) return {error: "Hələ istilik tarazlığı yaranmayıb — qarışdırın və temperaturun dəyişməsi dayananadək gözləyin."};
            const Tf = Math.round(sim.reading * 10) / 10;
            if (Math.abs(c.Tb0 - Tf) < 1 || Math.abs(Tf - c.Tw0) < 0.3) return {error: "Temperatur fərqi çox kiçikdir — bloku əvvəlcə qızdırın (məsələn, qaynar suda)."};
            const val = M.calc.calorimeter(c.mw, c.Tw0, Tf, b.m, c.Tb0), Q = M.SUBS.water.cl * c.mw * (Tf - c.Tw0) / 1000;
            if (c.kind === "unknown" && Math.abs(val - b.c) / b.c <= 0.1) st.calOk = true;
            return {sub: blockName(b), kind: "c", value: val, cal: true,
                cells: [n, `${blockName(b)} (${fmt(c.Tb0, 1)} °C)`, Math.round(b.m * 1000), "—", fmt(c.Tw0, 1), fmt(Tf, 1), fmt(st.clock - c.t0, 0), fmt(Q, 2), `c = ${fmt(Math.round(val))} C/(kq·°C)`]};
        }
        if (h.length < 3 || !st.run) return {error: "Ölçmə yoxdur: zondu nümunəyə salın və qızdırın."};
        let i, j;
        if (st.markA != null && st.markB != null) { i = indexAt(st.markA); j = indexAt(st.markB); }
        else {
            const segs = segments(), bands = lab.bands();
            const heat = segs.filter(s => !s.flag && Math.abs(h[s.j][1] - h[s.i][1]) >= 2).at(-1);
            const band = st.mission === "lambda" ? bands.filter(b => b.flag === 1).at(-1) || bands.at(-1) : null;
            const pickSeg = band || heat || bands.at(-1);
            if (!pickSeg) return {error: "Hələ kifayət qədər dəyişmə yoxdur — bir az da qızdırın və ya qrafikdə A və B nişanlarını qoyun."};
            i = pickSeg.i; j = pickSeg.j;
            if (!pickSeg.flag) {                                              // maili hissənin uclarındakı düz parçaları at (məs. qızdırıcının həddi)
                while (j - i > 2 && Math.abs(h[j][1] - h[j - 1][1]) < 0.03) j--;
                while (j - i > 2 && Math.abs(h[i + 1][1] - h[i][1]) < 0.03) i++;
                const t0 = h[i][0];                                           // zondun ilk ətalət keçidini at: sonra gecikmə hər iki ucda eynidir
                while (j - i > 6 && h[i][0] < t0 + 2.5) i++;
            }
        }
        if (j - i < 1) return {error: "A və B nişanları arasında ölçmə yoxdur."};
        const a = h[i], b = h[j], dT = b[1] - a[1], dt = b[0] - a[0], Q = b[2] - a[2];
        const sub = st.run.sub && M.SUBS[st.run.sub], blk = st.run.block && st.blocks[st.run.block];
        if (Q <= 0.01) return {error: "Bu aralıqda qızdırıcı enerji verməyib — c və λ hesablana bilmir."};
        const Pavg = Math.round(Q * 1000 / dt);
        const dms = (a[3] - b[3]) / 1000, dv = (b[4] - a[4]) / 1000;
        const base = [fmt(a[1], 1), fmt(b[1], 1), fmt(dt, 1), fmt(Q, 2)];
        if (sub && Math.abs(dT) < 1.5 && (dms > 1e-4 || dv > 1e-4)) {
            const melt = dms > dv, dm = melt ? dms : dv, val = M.calc.lambda(Q * 1000, dm) / 1000;
            return {sub: sub.name, kind: melt ? "λ" : "L", value: val,
                cells: [n, melt ? `${sub.solid} (ərimə)` : `${sub.name} (qaynama)`, fmt(dm * 1000, 1), Pavg, ...base, `${melt ? "λ" : "L"} = ${fmt(Math.round(val))} kC/kq`]};
        }
        if (Math.abs(dT) < 1.5) return {error: "ΔT çox kiçikdir — nişanları daha geniş aralığa qoyun."};
        if (dms > 1e-3 || dv > 1e-3) return {error: "Bu aralıqda hal dəyişməsi də var — c üçün yalnız əyrinin maili hissəsini, λ üçün yalnız platonu seçin."};
        const m = blk ? blk.m : st.run.kind === "B" ? st.B.ml : (a[6] || 0) / 1000;
        if (m <= 0) return {error: "Nümunənin kütləsi məlum deyil."};
        const val = M.calc.c(Q * 1000, m, dT);
        const name = blk ? blockName(blk) : a[3] > 0 ? sub.solid : (st.run.kind === "A" && a[4] >= a[6] - 0.01 && a[6] > 0) ? sub.gas || sub.name : sub.name;
        return {sub: name, kind: "c", value: val, cells: [n, name, fmt(m * 1000, 1), Pavg, ...base, `c = ${fmt(Math.round(val))} C/(kq·°C)`]};
    };

    lab.mission = id => {
        const keep = {unknown: st.unknown, guess: st.guess, calOk: st.calOk, mol: st.mol};
        Object.assign(st, defaults(), keep, {mission: id});
        st.blocks.unknown.c = M.METALS[st.unknown].c;
        Object.assign(sim, {reading: M.ROOM, boil: 0, heat: 0, boilTime: 0, dryTime: 0, acc: 0, last: null, hadIce: false});
        const a = st.A;
        const put = (sub, m, T, solid, n = 0) => { M.mixIn(a, sub, m, T, solid); a.n = n; a.m0 = m; };
        if (id === "curve") { put("water", 0.1, -20, true, 7); Object.assign(st, {heater: "burner", lid: true, probe: "A", stir: "A", fast: true, mass: 100}); st.pw.burner = 1000; sim.reading = -20; }
        else if (id === "c") { put("water", 0.2, 20, false); Object.assign(st, {heater: "plate", probe: "A", mass: 200}); st.pw.plate = 500; }
        else if (id === "lambda") { put("water", 0.1, 0, true, 7); Object.assign(st, {heater: "plate", probe: "A", stir: "A", mass: 100, iceT: 0}); st.pw.plate = 500; sim.reading = 0; }
        else if (id === "cal") {
            put("water", 0.3, 100, false); Object.assign(st, {heater: "plate", probe: "B", stir: "B", mass: 100}); st.pw.plate = 400;
            M.mixIn(st.B, "water", 0.1, M.ROOM, false); st.B.m0 = 0.1;
            Object.assign(st.blocks.unknown, {T: 100, at: "A"});
        } else if (id === "mountain") { put("water", 0.2, 20, false); Object.assign(st, {heater: "plate", probe: "A", kPa: 31, fast: true, mass: 200}); st.pw.plate = 800; }
        lab.fx?.clear(); lab.ui?.sync(); lab.onRun?.(); ctx.changed();
    };
    lab.reset = () => { const mol = st.mol; Object.assign(st, defaults(), {mol}); st.blocks.unknown.c = M.METALS[st.unknown].c; Object.assign(sim, {reading: M.ROOM, boil: 0, heat: 0, Tplate: M.ROOM, boilTime: 0, dryTime: 0, acc: 0, last: null, hadIce: false}); lab.fx?.clear(); lab.ui?.sync(); lab.onRun?.(); };
    lab.save = () => ({...st, hist: st.hist.slice(-600)});
    return lab;
}
