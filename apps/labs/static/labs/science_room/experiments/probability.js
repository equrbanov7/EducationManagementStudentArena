// Riyaziyyat · Ehtimal təcrübəsi. Rəfdən zər, sikkə, fırfıra və ya kürəli qabı masaya sürükləyin,
// zəri/sikkəni tutub atın (sürətlə buraxın), fırfıranı əllə fırladın, sektor sərhədlərini dartıb ölçüsünü
// dəyişin, kürələri qaba atın/qabdan çıxarın. Hər sınağın nəticəsi crypto.getRandomValues ilə seçilir
// (probability_model.js). Nisbi tezlik m/n böyük ədədlər qanununa görə n artdıqca P(A)-ya yaxınlaşır;
// histoqram təcrübi tezlikləri nəzəri paylanma ilə (kəsik xətlər) müqayisə edir.
import * as M from "./probability_model.js";
import * as S from "./probability_scene.js";
import {createDevices} from "./probability_physics.js";

const KIND_OPTS = [{value: "dice", label: "Zər"}, {value: "coins", label: "Sikkə"}, {value: "spinner", label: "Fırfıra"}, {value: "urn", label: "Qab"}];
const N_OPTS = [1, 10, 100, 1000].map(v => ({value: v, label: `× ${v}`}));
const DISP = [
    {kind: "dice", x: 96, label: "Zər"}, {kind: "coins", x: 222, label: "Sikkə"},
    {kind: "spinner", x: 360, label: "Fırfıra"}, {kind: "urn", x: 500, label: "Kürəli qab"},
];
const BTN = {x: 712, y: 112};
const SEQ_CAP = 200000, SAVE_SEQ = 20000;
const ck = n => n <= 100 || (n <= 1000 && n % 10 === 0) || (n <= 10000 && n % 100 === 0) || n % 1000 === 0;

export default {
    id: "probability",
    title: "Ehtimal təcrübəsi",
    goal: "Zər, sikkə, fırfıra və kürəli qabla təcrübə aparın: nisbi tezliyin atış sayı artdıqca nəzəri ehtimala necə yaxınlaşdığını görün.",
    tasks: [
        {id: "throw", text: "Aparatı əllə atın: zəri/sikkəni tutub sürətlə buraxın və ya fırfıranı fırladın"},
        {id: "hundred", text: "Bir seriyada ən azı 100 atış edin"},
        {id: "modify", text: "Fırfıranın sektorunu dəyişin və ya qaba kürə əlavə edib ehtimalı dəyişin"},
        {id: "devices", text: "3 fərqli aparatla (zər, sikkə, fırfıra, qab) seriya aparıb jurnala yazın"},
        {id: "precision", text: "1000-dən çox atışda nisbi tezliyi nəzəri ehtimala 0,02-dən yaxın edin"},
        {id: "conclude", text: "Jurnalda ən azı 5 seriya toplayın (biri 1000+ atışlı) — böyük ədədlər qanununu təsdiqləyin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        const sv = ctx.saved || {};
        const setup = {kind: "dice", n: 2, sectors: [90, 90, 120, 60], urn: [3, 2, 1, 0]};
        if (sv.setup) {
            const q = sv.setup;
            if (M.KINDS[q.kind]) setup.kind = q.kind;
            setup.n = Math.min(3, Math.max(1, q.n | 0 || 1));
            if (Array.isArray(q.sectors) && q.sectors.length >= 2 && q.sectors.reduce((a, b) => a + b, 0) === 360) setup.sectors = q.sectors.slice(0, 6);
            if (Array.isArray(q.urn) && q.urn.length === 4 && q.urn.some(c => c > 0)) setup.urn = q.urn.map(c => Math.max(0, c | 0));
        }
        let ev = M.fixEvent(setup, sv.ev || {id: "sumEq", s: 7});
        let N = [1, 10, 100, 1000].includes(sv.N) ? sv.N : 1;
        let sp, pred, th, catT, tallies, seq = [], n = 0, m = 0, conv = [], last = null, flashCat = -1, flashT = 0;
        let run = null, hover = null, dragBody = null, floatBall = null, jarActive = false, chartT = 0, chartDirty = true;
        let urnColor = 0, loggedN = -1, secSel = 0, precNoted = false;
        const dev = createDevices({onReveal: outcome => { record(outcome); if (run) run.left--; }});

        function rebuild() {
            sp = M.space(setup); ev = M.fixEvent(setup, ev);
            pred = M.predicate(setup, ev, sp); th = M.theory(setup, ev); catT = M.catTheory(setup, ev);
            th.text = M.fracText(th.num, th.den);
        }
        function resetCounts() {
            tallies = new Array(sp.size).fill(0); seq = []; n = 0; m = 0; conv = []; last = null; chartDirty = true; loggedN = -1;
        }
        rebuild(); resetCounts();
        if (Array.isArray(sv.tallies) && sv.tallies.length === sp.size) {
            tallies = sv.tallies.map(v => Math.max(0, v | 0));
            n = tallies.reduce((a, b) => a + b, 0);
            seq = M.decode(sv.seq).filter(i => i >= 0 && i < sp.size);
            if (seq.length !== n) seq = [];
            last = Number.isInteger(sv.last) && sv.last < sp.size ? sv.last : null;
            recountEvent(Array.isArray(sv.conv) ? sv.conv : []);
        }
        dev.sync(setup, sp, last);

        function recountEvent(fallbackConv) {
            m = 0;
            for (let i = 0; i < sp.size; i++) if (pred(i)) m += tallies[i];
            if (seq.length === n) {
                conv = []; let c = 0;
                seq.forEach((o, k) => { if (pred(o)) c++; if (ck(k + 1)) conv.push([k + 1, c / (k + 1)]); });
            } else conv = fallbackConv || [];
            chartDirty = true;
        }
        function record(i) {
            tallies[i]++; n++;
            if (seq.length < SEQ_CAP) seq.push(i);
            if (pred(i)) m++;
            if (ck(n)) conv.push([n, m / n]);
            if (n === 100) ctx.complete?.("hundred");
            if (n >= 1000 && !precNoted && Math.abs(m / n - th.p) < 0.02) { precNoted = true; ctx.complete?.("precision"); }
            last = i; flashCat = sp.cat(i); flashT = 0.35; chartDirty = true;
            if (!run || run.count <= 10) ctx.announce(`Nəticə: ${sp.text(i)}`);
        }

        // ── atış seriyası ─────────────────────────────────────────────────
        function startRun(count, flick = null) {
            if (run || dev.busy) return;
            ctx.hint("");
            if (count <= 10) { run = {count, left: count, fast: false, speed: count === 1 ? 1 : 2.4, gap: 0}; dev.start(setup, sp, M.sample(setup), {flick, speed: run.speed}); }
            else run = {count, left: count, fast: true, per: Math.ceil(count / (count >= 1000 ? 150 : 60))};
            btnLabel();
        }
        function endRun() {
            const r = run; run = null; btnLabel();
            if (r.count >= 100) logRow(true);
            ctx.changed();
        }
        stage.on("update", (dt, real) => {
            dev.update(dt, real);
            if (run) {
                if (run.fast && dt > 0) {
                    const k = Math.min(run.per, run.left);
                    let o = 0;
                    for (let j = 0; j < k; j++) { o = M.sample(setup); record(o); }
                    run.left -= k;
                    dev.showFast(setup, sp, o);
                    if (run.left <= 0) { dev.settleFast(); endRun(); }
                } else if (!run.fast && !dev.busy) {
                    if (run.left <= 0) endRun();
                    else if ((run.gap += real) > 0.12 && dt > 0) { run.gap = 0; dev.start(setup, sp, M.sample(setup), {speed: run.speed}); }
                }
            }
            if (flashT > 0) { flashT -= real; if (flashT <= 0) flashCat = -1; }
            chartT += real;
            if (chartDirty && chartT > 0.12) { chartT = 0; chartDirty = false; updateChart(); }
            if (!stage.dragging) hover = stage.pointer.inside ? pickAt(stage.pointer) : null;
        });

        // ── rəf: aparat dispenserləri ─────────────────────────────────────
        DISP.forEach(d => stage.add({
            x: d.x, y: S.SHELF_Y, w: 104, h: 112, z: 40, draggable: true, disp: d.kind,
            onGrab() { ctx.hint(""); },
            draw(g, s, {hovered, dragging}) { drawDispenser(g, d, this.x, this.y, hovered, dragging); },
        }));
        stage.zone({x: S.FELT.x, y: S.FELT.y, w: S.FELT.w, h: S.FELT.h, label: "Masaya qoy", accepts: o => !!o.disp,
            onDrop(o) { addDevice(o.disp); return false; }});
        function drawDispenser(g, d, x, y, hovered, dragging) {
            const onTable = setup.kind === d.kind;
            const left = d.kind === "dice" || d.kind === "coins" ? (onTable ? 3 - setup.n : 3) : (onTable ? 0 : 1);
            if (hovered && !dragging) { g.fillStyle = "rgba(255,255,255,.45)"; S.rr(g, x - 50, y - 108, 100, 106, 12); g.fill(); }
            g.globalAlpha = left > 0 || dragging ? 1 : 0.35;
            if (d.kind === "dice") {
                const show = dragging ? 1 : Math.max(1, left);
                [[-22, -24], [22, -24], [0, -62]].slice(0, show).forEach(([dx, dy], i) => S.drawDie(g, x + dx, y + dy, {size: 40, angle: (i - 1) * 0.2, face: [5, 3, 6][i]}));
            } else if (d.kind === "coins") {
                const show = dragging ? 1 : Math.max(1, left);
                for (let i = 0; i < show; i++) S.drawCoin(g, x - 18 + i * 18, y - 22 - i * 22, {r: 24, phi: i % 2 ? Math.PI : 0});
            } else if (d.kind === "spinner") {
                g.fillStyle = "#475569"; g.fillRect(x - 4, y - 40, 8, 40);
                M.SECTOR_COLORS.slice(0, 4).forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, y - 62); g.arc(x, y - 62, 36, i * Math.PI / 2, (i + 1) * Math.PI / 2); g.closePath(); g.fill(); });
                g.fillStyle = "#0f172a"; g.beginPath(); g.moveTo(x, y - 86); g.lineTo(x - 7, y - 104); g.lineTo(x + 7, y - 104); g.closePath(); g.fill();
            } else {
                g.fillStyle = "rgba(219,234,254,.5)"; S.rr(g, x - 34, y - 86, 68, 84, 14); g.fill();
                g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 2; g.stroke();
                [[-14, -16, 0], [6, -16, 1], [-4, -34, 2], [16, -34, 3], [-18, -34, 0]].forEach(([dx, dy, ci]) => S.drawBall(g, x + dx, y + dy, 9, M.BALLS[ci].color));
                g.fillStyle = "#cbd5e1"; S.rr(g, x - 26, y - 96, 52, 10, 4); g.fill();
            }
            g.globalAlpha = 1;
            if (!dragging) {
                g.font = S.font(10, 800); g.textAlign = "center"; g.fillStyle = "#fff7ed";
                g.fillText(d.kind === "dice" || d.kind === "coins" ? `${d.label} · ${left}` : onTable ? `${d.label} · masada` : d.label, x, S.SHELF_Y + 11);
            }
        }

        // ── masadakı aparat (bütün jestlər) ──────────────────────────────
        function binAt(p) {
            if (setup.kind !== "urn") return null;
            const b = S.BINS.find(b => Math.abs(p.x - b.x) < 28 && p.y > b.y - 50 && p.y < b.y + 6);
            return b ? {bin: b.i} : null;
        }
        const inJar = p => Math.abs(p.x - S.JAR.x) < S.JAR.w / 2 && p.y > S.JAR.bottom - S.JAR.h && p.y < S.JAR.bottom;
        const pickAt = p => (p.x > S.FELT.x && p.x < S.FELT.x + S.FELT.w && p.y > S.FELT.y && p.y < S.FELT.y + S.FELT.h ? (binAt(p) || dev.pick(p)) : null);
        stage.add({
            z: 20, x: 0, y: 0,
            hit: p => !!pickAt(p),
            get cursor() { return hover?.handle != null ? "ew-resize" : "grab"; },
            onPointerDown(p) {
                const t = pickAt(p);
                if (!t) return null;
                ctx.hint("");
                if (run || dev.busy) { ctx.toast("Atış bitənə qədər gözləyin.", {kind: "warn"}); return {up() {}}; }
                const trail = [{x: p.x, y: p.y, t: performance.now()}];
                const vel = () => {
                    const now = performance.now(), old = trail.find(s => now - s.t < 90) || trail[trail.length - 1], lastS = trail[trail.length - 1];
                    const dtt = Math.max(0.016, (lastS.t - old.t) / 1000);
                    return {vx: (lastS.x - old.x) / dtt, vy: (lastS.y - old.y) / dtt};
                };
                const track = q => { trail.push({x: q.x, y: q.y, t: performance.now()}); if (trail.length > 12) trail.shift(); };
                if (t.key) {        // zər və ya sikkə
                    const b = t; dragBody = b;
                    const ox = p.x - b.x, oy = p.y - b.y;
                    return {
                        move(q) { track(q); b.x = q.x - ox; b.y = q.y - oy; },
                        up(q) {
                            dragBody = null;
                            const v = vel(), sp0 = Math.hypot(v.vx, v.vy);
                            if (q.y < S.TRAY.y) { b.x = kit.fx.clamp(b.x, S.FELT.x + 40, S.FELT.x + S.FELT.w - 40); b.y = S.FELT.y + 60; removeOne(); return; }
                            b.x = kit.fx.clamp(b.x, S.FELT.x + 30, S.FELT.x + S.FELT.w - 30); b.y = kit.fx.clamp(b.y, S.FELT.y + 30, S.FELT.y + S.FELT.h - 30);
                            if (sp0 > 320) { startRun(N, {body: b, vx: v.vx * 0.9, vy: v.vy * 0.9}); ctx.complete?.("throw"); }
                        },
                    };
                }
                if (t.handle != null) return sectorDrag(t.handle);
                if (t.disc) {
                    const ang = q => Math.atan2(q.y - S.SPIN.y, q.x - S.SPIN.x);
                    let prev = ang(p), total = 0;
                    const samples = [{a: 0, t: performance.now()}];
                    return {
                        move(q) {
                            let d = ang(q) - prev; prev = ang(q);
                            if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
                            total += d; dev.spin.angle += d;
                            samples.push({a: total, t: performance.now()}); if (samples.length > 12) samples.shift();
                        },
                        up() {
                            const now = performance.now(), old = samples.find(s => now - s.t < 110) || samples[0], lst = samples[samples.length - 1];
                            const omega = (lst.a - old.a) / Math.max(0.016, (lst.t - old.t) / 1000);
                            if (Math.abs(omega) > 2.5) { startRun(N, {omega}); ctx.complete?.("throw"); }
                            else if (Math.abs(total) < 0.05) ctx.toast("Fırfıranı tutub sürətlə fırladın və buraxın (və ya «AT» basın).");
                        },
                    };
                }
                if (t.ball != null || t.bin != null) {
                    floatBall = {ci: t.ball != null ? t.ci : t.bin, x: p.x, y: p.y, from: t.ball ?? null};
                    return {
                        move(q) { floatBall.x = q.x; floatBall.y = q.y; jarActive = floatBall.from == null && inJar(q); },
                        up(q) {
                            const fb = floatBall; floatBall = null; jarActive = false;
                            const inside = inJar(q), u = setup.urn.slice(), total = u.reduce((a, b) => a + b, 0);
                            if (fb.from == null && inside) {
                                if (u[fb.ci] >= 12 || total >= 32) { ctx.toast("Qab doludur (hər rəngdən ən çoxu 12, cəmi 32 kürə).", {kind: "warn"}); return; }
                                u[fb.ci]++; changeSetup({urn: u});
                            } else if (fb.from != null && !inside) {
                                if (total <= 1) { ctx.toast("Qabda ən azı bir kürə qalmalıdır.", {kind: "warn"}); return; }
                                u[fb.ci]--; changeSetup({urn: u});
                            }
                        },
                    };
                }
                if (t.jar) {
                    let moved = 0;
                    return {move(q) { track(q); moved++; dev.urn.shake = 0.8; }, up() { startRun(N); void moved; }};
                }
                return null;
            },
            draw(g) {
                dev.draw(g, {hover, drag: dragBody || (floatBall?.from != null ? {from: floatBall.from} : null), jarActive,
                    sectorHL: setup.kind === "spinner" && ev.id[0] === "c" ? Number(ev.id.slice(1)) : -1});
                if (setup.kind === "urn") S.drawBins(g, setup.urn, hover?.bin ?? -1);
                if (setup.kind === "spinner") S.drawSectorLegend(g, dev.spin.sectors);
            },
        });
        function sectorDrag(j) {
            const sec = setup.sectors.slice();
            return {
                move(q) {
                    const a = Math.atan2(q.y - S.SPIN.y, q.x - S.SPIN.x) + Math.PI / 2 - dev.spin.angle;
                    const L = ((a * 180 / Math.PI) % 360 + 360) % 360;
                    let c0 = 0; for (let i = 0; i < j; i++) c0 += sec[i];
                    const lo = c0 + 10, hi = c0 + sec[j] + sec[j + 1] - 10;
                    const c = kit.fx.clamp(Math.round(L / 5) * 5, lo, hi);
                    const pair = sec[j] + sec[j + 1];
                    dev.spin.sectors[j] = c - c0; dev.spin.sectors[j + 1] = pair - (c - c0);
                },
                up() {
                    if (dev.spin.sectors.some((d, i) => d !== setup.sectors[i])) changeSetup({sectors: dev.spin.sectors.slice()});
                },
            };
        }

        // «AT» düyməsi
        stage.add({
            x: BTN.x, y: BTN.y + 44, w: 90, h: 92, z: 30,
            onClick() { startRun(N); },
            draw(g, s, {hovered}) {
                S.drawThrowButton(g, BTN.x, BTN.y, `× ${N}`, {hover: hovered, busy: !!run || dev.busy});
                g.font = S.font(11, 700); g.fillStyle = "#475569"; g.textAlign = "center";
                g.fillText(run ? `qalıb: ${Math.max(0, run.left)}` : "və ya aparatı tutub atın", BTN.x, BTN.y + 66);
            },
        });

        // ── histoqram, tablo, üzən kürə ───────────────────────────────────
        stage.on("background", g => S.background(g, stage.W, stage.H));
        stage.on("overlay", g => {
            if (floatBall) S.drawBall(g, floatBall.x, floatBall.y, 15, M.BALLS[floatBall.ci].color, {glow: true});
            const cf = sp.cats.map(() => 0);
            for (let i = 0; i < sp.size; i++) cf[sp.cat(i)] += tallies[i];
            S.drawHistogram(g, {sp, freq: cf.map(c => (n ? c / n : 0)), theo: catT.p, fav: catT.fav, n, flash: flashCat});
            S.drawScore(g, {ev: M.eventLabel(setup, ev), n, m, th, last: last == null ? null : sp.text(last), err: n ? Math.abs(m / n - th.p) : null});
            read.set("n", String(n)); read.set("m", String(m));
            read.set("f", n ? kit.fmt(m / n, 4) : "—");
            read.set("p", `${th.text} ≈ ${kit.fmt(th.p, 4)}`);
            read.set("e", n ? kit.fmt(Math.abs(m / n - th.p), 4) : "—");
            read.set("last", last == null ? "—" : sp.text(last));
        });

        // ── aparatın dəyişməsi ───────────────────────────────────────────
        function changeSetup(patch, quiet) {
            if (n >= 10) { logRow(true); if (!quiet) ctx.toast("Aparat dəyişdi — əvvəlki seriya jurnala yazıldı, yeni seriya başladı.", {kind: "ok"}); }
            Object.assign(setup, patch);
            if (patch.sectors || patch.urn) ctx.complete?.("modify");
            if (patch.n != null || patch.kind) ev = {id: ev.id};      // parametri ən ehtimallı qiymətə qaytar
            rebuild(); resetCounts(); dev.sync(setup, sp, null);
            renderSetupPanel(); renderEventPanel();
            ctx.changed();
        }
        function addDevice(kind) {
            if (run || dev.busy) { ctx.toast("Atış bitənə qədər gözləyin.", {kind: "warn"}); return; }
            if (kind === setup.kind) {
                if (kind === "dice" || kind === "coins") {
                    if (setup.n >= 3) ctx.toast(`Masada artıq 3 ${M.KINDS[kind]} var.`, {kind: "warn"});
                    else changeSetup({n: setup.n + 1});
                } else ctx.toast("Bu aparat artıq masadadır.");
                return;
            }
            changeSetup({kind, n: 1});
            kindChips.set(kind);
        }
        function removeOne() {
            if (setup.n <= 1) { ctx.toast(`Masada ən azı bir ${M.KINDS[setup.kind]} qalmalıdır.`, {kind: "warn"}); return; }
            changeSetup({n: setup.n - 1});
        }

        // ── panel ─────────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "n", label: "Atış sayı n", color: "#0f172a"}, {id: "m", label: "Əlverişli m", color: "#16a34a"},
            {id: "f", label: "Nisbi tezlik m/n", color: "#2563eb"}, {id: "e", label: "Xəta |m/n − P|", color: "#dc2626"},
            {id: "p", label: "Nəzəri ehtimal P", color: "#0f172a", wide: true}, {id: "last", label: "Son nəticə", wide: true},
        ]);
        const runSec = ctx.side.section("Atış");
        const nChips = runSec.chips({label: "Atış sayı", options: N_OPTS, value: N, onChange: v => { N = v; btnLabel(); ctx.changed(); }});
        const runRow = runSec.row();
        const runBtn = runRow.button({label: "At", kind: "primary", onClick: () => startRun(N)});
        runRow.button({label: "Yeni seriya", onClick: () => { if (run) return; if (n >= 10) logRow(true); resetCounts(); dev.sync(setup, sp, null); ctx.changed(); }});
        runRow.button({label: "Jurnala yaz", onClick: () => logRow(false)});
        function btnLabel() { runBtn.setLabel(run ? "Atılır…" : `At × ${N}`); runBtn.disable(!!run); }
        const evSec = ctx.side.section("Hadisə");
        const setSec = ctx.side.section("Aparat");
        const kindChips = setSec.chips({options: KIND_OPTS, value: setup.kind, onChange: v => { if (v !== setup.kind) addDevice(v); }});
        const setBox = setSec.row();
        ctx.side.section("Necə işləyir").note("Rəfdən aparatı masaya sürükləyin (zər və sikkədən 3-ə qədər). Zəri/sikkəni tutub sürətlə buraxın — atılır; rəfə qaytarsanız götürülür. Fırfıranı əllə fırladın, ağ dəstəkləri dartıb sektorları dəyişin. Rəngli qutulardan kürəni qaba atın, qabdakı kürəni çölə çıxarın; qabı silkələyib buraxın — kürə çəkilir (geri qaytarılır).");
        function renderSetupPanel() {
            setBox.host.replaceChildren();
            kindChips.set(setup.kind);
            const k = setup.kind;
            if (k === "dice" || k === "coins") {
                setBox.button({label: `+ ${M.KINDS[k]}`, onClick: () => addDevice(k)});
                setBox.button({label: `− ${M.KINDS[k]}`, onClick: () => removeOne()});
            } else if (k === "spinner") {
                setBox.button({label: "+ sektor", onClick: () => editSectors(1)});
                setBox.button({label: "− sektor", onClick: () => editSectors(-1)});
                setBox.button({label: "Bərabər böl", onClick: () => editSectors(0)});
                const sel = Math.min(secSel, setup.sectors.length - 1);
                setBox.chips({label: "Sektor", options: setup.sectors.map((d, i) => ({value: i, label: M.SECTOR_NAMES[i], color: M.SECTOR_COLORS[i]})), value: sel,
                    onChange: v => { secSel = v; renderSetupPanel(); }});
                setBox.slider({label: `${M.SECTOR_NAMES[sel]} sektorun bucağı`, min: 10, max: 350, step: 5, value: setup.sectors[sel], unit: "°", digits: 0,
                    onChange: v => resizeSector(sel, v)});
            } else {
                setBox.chips({label: "Rəng", options: M.BALLS.map((b, i) => ({value: i, label: `${b.name} · ${setup.urn[i]}`, color: b.color})), value: urnColor, onChange: v => { urnColor = v; }});
                setBox.button({label: "+ kürə", onClick: () => editUrn(1)});
                setBox.button({label: "− kürə", onClick: () => editUrn(-1)});
            }
        }
        function resizeSector(i, deg) {
            if (run || dev.busy) return;
            const s = setup.sectors.slice(), j = i < s.length - 1 ? i + 1 : i - 1;
            const v = Math.max(10, Math.min(s[i] + s[j] - 10, deg));
            s[j] -= v - s[i]; s[i] = v;
            changeSetup({sectors: s});
        }
        function editSectors(d) {
            if (run || dev.busy) return;
            const s = setup.sectors.slice();
            if (d > 0) {
                if (s.length >= 6) { ctx.toast("Ən çoxu 6 sektor.", {kind: "warn"}); return; }
                const i = s.indexOf(Math.max(...s)), half = Math.round(s[i] / 10) * 5;
                s.splice(i, 1, half, s[i] - half);
            } else if (d < 0) {
                if (s.length <= 2) { ctx.toast("Ən azı 2 sektor olmalıdır.", {kind: "warn"}); return; }
                const lastS = s.pop(); s[s.length - 1] += lastS;
            } else {
                const each = Math.floor(360 / s.length / 5) * 5;
                s.fill(each); s[s.length - 1] += 360 - each * s.length;
            }
            changeSetup({sectors: s});
        }
        function editUrn(d) {
            if (run || dev.busy) return;
            const u = setup.urn.slice(), total = u.reduce((a, b) => a + b, 0);
            if (d > 0 && (u[urnColor] >= 12 || total >= 32)) { ctx.toast("Qab doludur.", {kind: "warn"}); return; }
            if (d < 0 && (u[urnColor] <= 0 || total <= 1)) { ctx.toast("Bu rəngdən kürə yoxdur və ya qabda yalnız bir kürə qalıb.", {kind: "warn"}); return; }
            u[urnColor] += d; changeSetup({urn: u});
        }
        function renderEventPanel() {
            evSec.host.replaceChildren();
            evSec.chips({label: "Hadisə A", options: M.eventOptions(setup), value: ev.id, onChange: v => setEvent({id: v, s: ev.s})});
            const prm = M.eventParam(setup, ev.id);
            if (prm) evSec.slider({label: setup.kind === "coins" ? "Gerb sayı s" : setup.n === 1 ? "Xal s" : "Cəm s", min: prm.min, max: prm.max, step: 1, value: ev.s, digits: 0,
                onInput: v => setEvent({id: ev.id, s: v}, true), onChange: () => ctx.changed()});
            evSec.note(`P(A) = ${th.num}/${th.den}${th.text !== `${th.num}/${th.den}` ? ` = ${th.text}` : ""} — əlverişli halların ehtimallarının cəmi.`, "key");
        }
        function setEvent(e, keepPanel) {
            ev = M.fixEvent(setup, e);
            pred = M.predicate(setup, ev, sp); th = M.theory(setup, ev); catT = M.catTheory(setup, ev); th.text = M.fracText(th.num, th.den);
            recountEvent(seq.length === n ? null : []);
            if (seq.length !== n && n) { resetCounts(); ctx.toast("Yeni hadisə üçün seriya sıfırlandı.", {kind: "warn"}); }
            if (keepPanel) { const note = evSec.host.querySelector(".lab-note.is-key"); if (note) note.textContent = `P(A) = ${th.num}/${th.den}${th.text !== `${th.num}/${th.den}` ? ` = ${th.text}` : ""} — əlverişli halların ehtimallarının cəmi.`; }
            else renderEventPanel();
            ctx.changed();
        }

        // ── qrafik və jurnal ──────────────────────────────────────────────
        const chart = ctx.bottom.chart({title: "Böyük ədədlər qanunu: m/n atış sayından asılı olaraq", x: {label: "n", min: 0, max: 10}, y: {label: "m/n", min: 0, max: 1},
            series: [{id: "freq", color: "#2563eb"}]});
        const table = ctx.bottom.table({columns: ["#", "Aparat", "Hadisə", "n", "m", "m/n", "P", "Xəta"], empty: "Seriyalar burada görünəcək (100+ atışdan sonra avtomatik)."});
        if (sv.rows) table.load(sv.rows);
        function updateChart() {
            const ymax = Math.min(1, Math.max(0.1, Math.ceil(th.p * 2.2 * 20) / 20));
            chart.axes({min: 0, max: Math.max(10, n)}, {min: 0, max: ymax});
            chart.set("freq", conv.map(([x, y]) => [x, Math.min(y, ymax)]));
            chart.guides([{y: th.p, color: "#0f172a"}]);
        }
        function logRow(auto) {
            if (!n) { if (!auto) ctx.toast("Əvvəlcə bir neçə atış edin.", {kind: "warn"}); return; }
            if (auto && loggedN === n) return;
            loggedN = n;
            table.add([table.rows().length + 1, M.setupLabel(setup), M.eventLabel(setup, ev), String(n), String(m), kit.fmt(m / n, 4), `${th.text} ≈ ${kit.fmt(th.p, 4)}`, kit.fmt(Math.abs(m / n - th.p), 4)]);
            checkTasks();
            ctx.changed();
        }
        // Jurnal sətirləri [#, aparat (M.setupLabel), hadisə, n, …].
        function checkTasks() {
            const rows = table.rows();
            const kinds = new Set(rows.map(r => { const l = String(r[1]); return l.includes("zər") ? "d" : l.includes("sikkə") ? "c" : l.startsWith("Fırfıra") ? "s" : "u"; }));
            if (kinds.size >= 3) ctx.complete?.("devices");
            if (rows.length >= 5 && rows.some(r => Number(r[3]) >= 1000)) ctx.complete?.("conclude");
        }

        renderSetupPanel(); renderEventPanel(); btnLabel(); updateChart(); checkTasks();
        if (!ctx.saved) ctx.hint("Zərlərdən birini tutub masaya doğru sürətlə atın — və ya «AT» düyməsini basın.");
        return {
            save: () => ({
                setup: {kind: setup.kind, n: setup.n, sectors: setup.sectors.slice(), urn: setup.urn.slice()},
                ev: {...ev}, N, tallies: tallies.slice(), last,
                seq: n <= SAVE_SEQ && seq.length === n ? M.encode(seq) : "",
                conv: conv.length > 400 ? conv.filter((_, i) => i % Math.ceil(conv.length / 400) === 0) : conv,
                rows: table.rows(),
            }),
            reset() {
                run = null; dev.anim = null; dev.spin.anim = null; dev.urn.anim = null;
                Object.assign(setup, {kind: "dice", n: 2, sectors: [90, 90, 120, 60], urn: [3, 2, 1, 0]});
                ev = {id: "sumEq", s: 7}; N = 1; nChips.set(1);
                rebuild(); resetCounts(); dev.sync(setup, sp, null);
                table.clear(); renderSetupPanel(); renderEventPanel(); btnLabel(); updateChart();
                ctx.changed();
            },
            destroy() { run = null; },
        };
    },
};
