// Robototexnika · RLC dövrə və ossiloqraf: hissələri lövhəyə qoyun, zondu elementə taxın, tezliyi fırladın;
// rezonans, faza, keyfiyyət əmsalı, sönmə və süzgəc. Model: rob_rlc_model.js.
import * as M from "./rob_rlc_model.js";
import {BOARD, DIAL, PY, SLOT, TRAY, TY, WAVES, aToF, aToR, createScene, waveBox} from "./rob_rlc_scene.js";

const START = {R: 100, li: 1, ci: 1, f: 1000, wave: "sine", probe: "R"}, NAMES = {L: "Sarğac", C: "Kondensator", R: "Rezistor"};

export default {
    id: "rob_rlc",
    title: "RLC dövrə və ossiloqraf",
    goal: "Sarğac, kondensator və rezistordan dövrə yığın, rezonans tezliyini, keyfiyyət əmsalını və sönməni ossiloqrafla ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "build", text: "Sarğacı, kondensatoru və rezistoru lövhəyə qoyub dövrəni bağlayın, ossiloqrafda iki siqnal alın"},
        {id: "resonance", text: "Zond rezistorda: faza fərqi 3°-dən az olan rezonans tezliyini tapın və jurnala yazın"},
        {id: "quality", text: "Eyni dövrədə pikdə və onun 0,71-inə düşən iki tezlikdə ölçün: Q = f₀/(f₂ − f₁)"},
        {id: "magnify", text: "Kondensatorda və ya sarğacda generatordan azı 5 dəfə böyük gərginlik alıb yazın"},
        {id: "damping", text: "Düzbucaqlı siqnal, tezlik f₀/10-dan az, zond C-də: rezistoru böhran sönməsinə gətirin (ζ = 0,9…1,1) və yazın"},
        {id: "filter", text: "«Siqnal + küy»: 1 kHz-lik siqnal qalsın (0,9…1,15), 20 kHz-lik küy 2 %-dən az keçsin, nəticəni yazın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, num = (v, lo, hi, d) => (Number.isFinite(v) ? fx.clamp(v, lo, hi) : d), sound = (n, o) => ctx.sound?.play(n, o);
        const idx = (v, d) => (Number.isInteger(v) && v >= 0 && v < 3 ? v : d), st = {R: num(sv.R, M.RMIN, M.RMAX, START.R), li: idx(sv.li, 1), ci: idx(sv.ci, 1), f: num(sv.f, M.FMIN, M.FMAX, START.f), wave: WAVES.some(w => w.id === sv.wave) ? sv.wave : "sine", probe: M.PROBES.includes(sv.probe) ? sv.probe : "R"};
        const placed = {L: sv.placed?.L === true, C: sv.placed?.C === true, R: sv.placed?.R === true};
        let log = (Array.isArray(sv.log) ? sv.log : []).filter(r => r && ["f", "U", "ph", "R", "li", "ci"].every(k => Number.isFinite(r[k])) && M.PROBES.includes(r.probe) && WAVES.some(w => w.id === r.wave) && M.LS[r.li] && M.CS[r.ci]).slice(-60);
        const scene = createScene(kit, stage.W, stage.H), P = stage.add(fx.createParticles({z: 60})), K = () => (stage.canvas.clientWidth < 620 ? 1.6 : 1);
        let c = M.circuit(st), view = null, hot = "", theory = sv.theory === true, probeX = SLOT[st.probe], hum = null;
        const live = () => placed.L && placed.C && placed.R, fText = f => (f >= 1000 ? `${kit.fmt(f / 1000, f >= 10000 ? 2 : 3)} kHz` : `${kit.fmt(f, 1)} Hz`), rText = r => (r >= 1000 ? `${kit.fmt(r / 1000, 2)} kΩ` : `${kit.fmt(r, r < 100 ? 1 : 0)} Ω`);
        const reading = () => { const f = st.wave === "mix" ? M.MIX.signal : st.f, h = M.transfer(c, st.probe, f); return {U: M.mag(h), ph: M.phase(h)}; };

        function refresh() {
            c = M.circuit(st); const on = live(), r = reading(), tr0 = M.traces(on ? c : null, st.probe, st.wave, st.f, st.wave === "mix" ? 0.0025 : 2.6 / st.f, 200), max = tr0.b.reduce((a, b) => Math.max(a, Math.abs(b)), 0), sc = scene.scales(st.wave, st.f, max);
            view = {live: on, sc, tr: M.traces(on ? c : null, st.probe, st.wave, st.f, sc.tdiv * 10, 560), max, note: st.wave === "sine" ? `U₂ = ${kit.fmt(r.U, r.U < 0.1 ? 3 : 2)} V · φ = ${kit.fmt(Math.abs(r.ph) < 0.05 ? 0 : r.ph, 1)}°` : `U₂ ən çox ${kit.fmt(max, 2)} V`};
            read.set("U", on ? (st.wave === "sine" ? r.U : max) : "—"); read.set("ph", on && st.wave === "sine" ? r.ph : "—"); read.set("I", on && st.wave === "sine" ? 1000 / M.impedance(c, st.f) : "—"); read.set("z", on ? c.zeta : "—"); plot();
        }
        const setF = f => { st.f = fx.clamp(f, M.FMIN, M.FMAX); if (st.f !== st.oldF) { ui.f.set(Math.log10(st.f)); refresh(); } }, setR = r => { st.R = Number(fx.clamp(r, M.RMIN, M.RMAX).toPrecision(3)); ui.R.set(Math.log10(st.R)); refresh(); };
        function place(k, quiet) {
            if (placed[k]) return; placed[k] = true; sound("click"); P.emit({x: SLOT[k], y: PY, count: 9, kind: "spark", speed: 150, spread: 6.28, life: 0.35, size: 3, color: "#ffd86a"}); refresh();
            if (live()) { sound("ding"); ctx.complete?.("build"); ctx.hint("İndi tezlik dəstəyini fırladın: mavi siqnalın (K2) necə böyüdüyünə baxın."); } else if (!quiet) ctx.hint(""); ctx.changed();
        }
        function remove(k) { placed[k] = false; sound("pop"); refresh(); ctx.changed(); }
        function setProbe(p) { st.probe = p; ui.probe.set(p); stage.tween(probeAt, {x: SLOT[p]}, 0.2); sound("clink", {volume: 0.4}); refresh(); ctx.changed(); }
        const probeAt = {x: probeX};
        function setWave(w) { st.wave = w; ui.wave.set(w); sound("click"); refresh(); ctx.changed(); if (w === "mix") ctx.hint("Siqnal 1 kHz, küy 20 kHz. Elə süzgəc qurun ki, K2-də yalnız hamar dalğa qalsın."); else if (w === "square") ctx.hint("Hər pillədən sonra K2-də titrəmə görünür. Rezistor onu söndürür."); else ctx.hint(""); }

        // ── jurnal və tapşırıqlar ─────────────────────────────────────────
        function write() {
            if (!live()) return ctx.toast("Əvvəl dövrəni bağlayın: üç hissə də lövhədə olmalıdır.", {kind: "warn"});
            const r = {f: st.wave === "mix" ? M.MIX.signal : st.f, U: st.wave === "sine" ? reading().U : view.max, ph: reading().ph, R: st.R, li: st.li, ci: st.ci, probe: st.probe, wave: st.wave};
            log.push(r); if (log.length > 60) log.shift(); rows(); plot(); sound("tick"); ctx.changed();
            if (st.wave === "sine") {
                if (st.probe === "R" && Math.abs(r.ph) <= 3) { ctx.complete?.("resonance"); ctx.toast(`Rezonans: f₀ = ${fText(st.f)}`, {kind: "ok"}); }
                const q = M.qFromLog(log.filter(x => x.wave === "sine" && x.probe === "R" && x.R === st.R && x.li === st.li && x.ci === st.ci)); if (st.probe === "R" && q && Math.abs(q.Q / c.Q - 1) < 0.12) { ctx.complete?.("quality"); ctx.toast(`Q = ${kit.fmt(q.f0, 0)} / (${kit.fmt(q.f2, 0)} − ${kit.fmt(q.f1, 0)}) = ${kit.fmt(q.Q, 1)}`, {kind: "ok"}); }
                if (st.probe !== "R" && r.U >= 5) { ctx.complete?.("magnify"); P.emit({x: SLOT[st.probe], y: PY - 20, count: 18, kind: "spark", speed: 260, spread: 6.28, life: 0.5, size: 3.5, color: "#9be9ff"}); sound("zap", {volume: 0.5}); }
            }
            if (st.wave === "square") { if (st.probe !== "C") ctx.toast("Sönməni kondensatorda ölçün: zondu C-yə taxın.", {kind: "warn"}); else if (st.f > c.f0 / 10) ctx.toast("Tezlik çox yüksəkdir: hər pillə sakitləşməyə macal tapmır.", {kind: "warn"}); else if (c.zeta >= 0.9 && c.zeta <= 1.1) ctx.complete?.("damping"); else ctx.toast(c.zeta < 0.9 ? `Titrəmə qalır: aşma ${kit.fmt(M.overshoot(c) * 100, 0)} %. Müqaviməti artırın.` : "Cavab çox yavaşdır: müqaviməti azaldın.", {kind: "warn"}); }
            if (st.wave === "mix") { const q = M.cleaned(c, st.probe), pc = v => kit.fmt(v * 100, v < 0.1 ? 1 : 0); if (q.ok) { ctx.complete?.("filter"); sound("ding"); } ctx.toast(`Siqnalın ${pc(q.s)} %-i, küyün ${pc(q.n)} %-i keçir`, {kind: q.ok ? "ok" : "warn"}); }
        }

        // ── səhnə ─────────────────────────────────────────────────────────
        stage.on("background", g => scene.background(g));
        stage.add({z: 1, draw(g) {
            const k = K(), t = stage.time, on = live(); scene.wires(g, placed, t, on ? Math.min(1, reading().U && 1 / M.impedance(c, st.f) * c.Rt) : 0, st.f); scene.generator(g, {f: st.f, wave: st.wave, fText: fText(st.f)}, k, hot === "f"); scene.scope(g, view, k, t);
            if (on) { g.fillStyle = "#f4f1e4"; draw.roundRect(g, 34, 350, 408, 138, 8); g.fill(); g.fillStyle = "#1d3a44"; g.textAlign = "left"; ["f₀ = 1 / (2π·√(L·C))", "Q = f₀ / (f₂ − f₁) = √(L/C) / R", "ζ = 1 / (2Q); böhran: ζ = 1"].forEach((q, i) => { g.font = draw.font(k > 1 ? 25 : 20, 700); g.fillText(q, 50, 386 + i * 42); }); }
            const vals = {L: M.LS[st.li].label, C: M.CS[st.ci].label, R: rText(st.R)}; for (const p of ["L", "C", "R"]) if (placed[p]) draw.tag(g, k > 1 ? vals[p] : `${NAMES[p]} ${vals[p]}`, SLOT[p], PY + 60, {size: 16 * (k > 1 ? 1.55 : 1), bg: "#1d3a44", color: "#fff"}); else draw.tag(g, k > 1 ? vals[p] : `${NAMES[p]} ${vals[p]}`, TRAY[p] + 2, TY + 58, {size: 14 * (k > 1 ? 1.5 : 1), bg: "#eef3f1", color: "#1d3a44"});
        }});
        const dial = (o) => stage.add({cursor: "grab", z: o.z, hit: o.hit, onPointerDown(p) { const c0 = o.center(); let last = Math.atan2(p.y - c0.y, p.x - c0.x), a = o.get(); hot = o.name; sound("tick", {volume: 0.4}); ctx.hint(""); return {move(q) { const n = Math.atan2(q.y - c0.y, q.x - c0.x); let d = n - last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; last = n; const fine = Math.hypot(q.x - c0.x, q.y - c0.y) > o.fine ? 0.2 : 1; a = fx.clamp(a + d * fine, -2.4, 2.4); o.set(a); }, up() { hot = ""; ctx.changed(); }}; }, draw: o.draw});
        dial({name: "f", z: 10, fine: 105, center: () => DIAL, hit: p => Math.hypot(p.x - DIAL.x, p.y - DIAL.y) < 76, get: () => -2.4 + Math.log(st.f / M.FMIN) / Math.log(1000) * 4.8, set: a => { if (st.wave === "mix") setWave("sine"); setF(Number(aToF(a).toPrecision(4))); }, draw(g) { if (!live() || log.length || hot === "f") return; const q = (stage.time * 0.8) % 1; g.strokeStyle = `rgba(255,190,60,${1 - q})`; g.lineWidth = 4; g.beginPath(); g.arc(DIAL.x, DIAL.y, 62 + 24 * q, 0, 6.283); g.stroke(); }});
        dial({name: "R", z: 16, fine: 90, center: () => ({x: SLOT.R, y: PY}), hit: p => placed.R && Math.hypot(p.x - SLOT.R, p.y - PY) < (K() > 1 ? 50 : 34), get: () => -2.4 + Math.log(st.R / M.RMIN) / Math.log(M.RMAX / M.RMIN) * 4.8, set: a => setR(aToR(a))});
        WAVES.forEach((w, i) => { const b = waveBox(i); stage.add({z: 9, hit: p => p.x > b.x - 2 && p.x < b.x + b.w + 2 && p.y > b.y - 12 && p.y < b.y + b.h + 12, onClick: () => setWave(w.id)}); });
        for (const p of ["L", "C", "R"]) {
            const o = stage.add({x: TRAY[p], y: TY, z: 14, draggable: true, cursor: "grab", kind: p, hit: q => !placed[p] && Math.abs(q.x - o.x) < 70 && Math.abs(q.y - o.y) < 66, onDrop(q) { if (q.y > BOARD.y - 20) { Object.assign(o, o.home); place(p); return true; } return false; }, onClick() { stage.tween(o, {x: SLOT[p], y: PY}, 0.35).then(() => { Object.assign(o, o.home); place(p); }); }, draw(g, _, {hovered}) { if (placed[p]) return; scene.part(g, p, o.x, o.y, {...st, s: o.lifted ? 1.1 : 0.94}, false); if (hovered || p === "L" && !Object.values(placed).some(Boolean)) { const k = (stage.time * 0.8) % 1; g.strokeStyle = `rgba(255,220,110,${1 - k})`; g.lineWidth = 3; g.beginPath(); g.arc(o.x, o.y, 44 + 18 * k, 0, 6.283); g.stroke(); } }});
            stage.add({z: 12, hit: q => p !== "R" && placed[p] && Math.abs(q.x - SLOT[p]) < 62 && Math.abs(q.y - PY - 8) < 42, onClick() { if (p === "L") { st.li = (st.li + 1) % 3; ui.li.set(st.li); } else { st.ci = (st.ci + 1) % 3; ui.ci.set(st.ci); } sound("click"); refresh(); ctx.changed(); }, draw(g) { if (placed[p]) scene.part(g, p, SLOT[p], PY, st, hot === "R"); }});
        }
        stage.add({z: 20, cursor: "grab", hit: p => Math.abs(p.x - probeAt.x) < (K() > 1 ? 66 : 44) && p.y > 520 && p.y < PY - 34, onPointerDown(p) { const d = p.x - probeAt.x; hot = "probe"; sound("tick"); return {move(q) { probeAt.x = fx.clamp(q.x - d, 250, 950); }, up() { hot = ""; const near = M.PROBES.reduce((a, b) => (Math.abs(SLOT[b] - probeAt.x) < Math.abs(SLOT[a] - probeAt.x) ? b : a)); setProbe(near); }}; }, draw(g, _, {hovered}) { scene.probe(g, probeAt.x, hovered || hot === "probe", K()); }});

        // ── yan panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "U", label: "K2 gərginliyi (amplitud)", unit: "V", digits: 3, color: "#2c9fc4"}, {id: "ph", label: "Faza fərqi φ", unit: "°", digits: 1, color: "#a77400"}, {id: "I", label: "Cərəyan (amplitud)", unit: "mA", digits: 2, color: "#3f9a6b"}, {id: "z", label: "Sönmə ζ", digits: 2, color: "#c8452f"}]);
        const ui = {}, p1 = ctx.side.section("Generator"); ui.wave = p1.chips({label: "Siqnal", value: st.wave, options: WAVES.map(w => ({value: w.id, label: w.label})), onChange: setWave});
        ui.f = p1.slider({label: "Tezlik", min: 2, max: 5, step: 0.001, value: Math.log10(st.f), format: v => fText(10 ** v), onInput: v => { st.f = 10 ** v; refresh(); }, onChange: () => ctx.changed()});
        const r1 = p1.row(); r1.button({label: "− 1 %", onClick: () => { setF(st.f / 1.01); ctx.changed(); }}); r1.button({label: "+ 1 %", onClick: () => { setF(st.f * 1.01); ctx.changed(); }}); r1.button({label: "Jurnala yaz", kind: "primary", onClick: write});
        const p2 = ctx.side.section("Dövrə"); ui.probe = p2.chips({label: "Zond (K2)", value: st.probe, options: [{value: "R", label: "Rezistor"}, {value: "L", label: "Sarğac"}, {value: "C", label: "Kondensator"}], onChange: setProbe});
        ui.li = p2.chips({label: "Sarğac", value: st.li, options: M.LS.map((q, i) => ({value: i, label: q.label})), onChange(v) { st.li = v; refresh(); ctx.changed(); }}); ui.ci = p2.chips({label: "Kondensator", value: st.ci, options: M.CS.map((q, i) => ({value: i, label: q.label})), onChange(v) { st.ci = v; refresh(); ctx.changed(); }});
        ui.R = p2.slider({label: "Rezistor", min: 1, max: Math.log10(M.RMAX), step: 0.002, value: Math.log10(st.R), format: v => rText(10 ** v), onInput: v => { st.R = Number((10 ** v).toPrecision(3)); refresh(); }, onChange: () => ctx.changed()});
        const r2 = p2.row(); r2.button({label: "Hissələri lövhəyə qoy", onClick: () => { for (const p of ["L", "C", "R"]) place(p, true); }}); r2.button({label: "Dövrəni sök", onClick: () => { for (const p of ["L", "C", "R"]) if (placed[p]) remove(p); }});
        ui.theory = p2.toggle({label: "Hesablanmış əyrini göstər", value: theory, onChange(v) { theory = v; plot(); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Rezonans f₀ = 1/(2π√(LC)): bu tezlikdə sarğacın və kondensatorun gərginlikləri bir-birini yox edir, cərəyan ən böyük olur. Keyfiyyət Q = √(L/C)/R, sönmə ζ = 1/(2Q). R üzərində dövrə zolaq süzgəci, C üzərində aşağı, L üzərində yuxarı tezlik süzgəcidir. Sarğacın öz müqaviməti (1, 6, 18 Ω) hesaba alınır, generatorun daxili müqaviməti alınmır. Dəstəyi uzaqdan fırlatsanız, daha dəqiq dönür.");
        const chart = ctx.bottom.chart({title: "Gərginlik tezlikdən asılı (nöqtələr: jurnal)", x: {label: "log₁₀ f (Hz)", min: 2, max: 5}, y: {label: "U₂, V", min: 0}, series: [{id: "th", color: "#9fc9d8"}, {id: "p", color: "#c8452f", type: "dots"}]}), ph = ctx.bottom.chart({title: "Faza fərqi tezlikdən asılı", x: {label: "log₁₀ f (Hz)", min: 2, max: 5}, y: {label: "φ, °", min: -180, max: 180}, series: [{id: "th", color: "#e0c98a"}, {id: "p", color: "#a77400", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Siqnal", "Tezlik", "L", "C", "R", "Zond", "U₂, V", "φ, °"], max: 60});
        function rows() { table.load(log.map((r, i) => [i + 1, WAVES.find(w => w.id === r.wave).label, fText(r.f), M.LS[r.li].label, M.CS[r.ci].label, rText(r.R), r.probe, kit.fmt(r.U, 3), r.wave === "sine" ? kit.fmt(r.ph, 1) : "—"])); }
        function plot() {
            if (!chart) return; const same = log.filter(r => r.wave === "sine" && r.probe === st.probe && r.R === st.R && r.li === st.li && r.ci === st.ci); chart.set("p", same.map(r => [Math.log10(r.f), r.U])); ph.set("p", same.map(r => [Math.log10(r.f), r.ph]));
            const a = [], b = []; if (theory) for (let i = 0; i <= 300; i++) { const x = 2 + i / 100, h = M.transfer(c, st.probe, 10 ** x); a.push([x, M.mag(h)]); b.push([x, M.phase(h)]); } chart.set("th", a); ph.set("th", b);
        }
        rows(); refresh();
        stage.on("update", () => { if (!hum && live()) hum = ctx.sound?.loop("hum", {volume: 0.02}) ?? null; hum?.set({volume: live() && st.wave === "sine" ? 0.015 + 0.07 * c.Rt / M.impedance(c, st.f) : 0.01, pitch: 1.2}); });
        ctx.hint(ctx.saved ? "" : "Sarğacı qutudan götürüb montaj lövhəsinə qoyun, sonra kondensatoru və rezistoru.");
        return {
            save: () => ({R: st.R, li: st.li, ci: st.ci, f: st.f, wave: st.wave, probe: st.probe, placed, theory, log}),
            reset() { Object.assign(st, START); Object.assign(placed, {L: false, C: false, R: false}); log = []; theory = false; probeAt.x = SLOT.R; ui.wave.set(st.wave); ui.f.set(3); ui.probe.set("R"); ui.li.set(1); ui.ci.set(1); ui.R.set(2); ui.theory.set(false); rows(); refresh(); ctx.hint("Sarğacı qutudan götürüb montaj lövhəsinə qoyun."); },
            destroy() { hum?.stop(); },
        };
    },
};
