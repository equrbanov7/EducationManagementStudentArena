// Kimya · Spektrofotometr: küvetdə məhlul hazırlayın, cihazı sıfırlayın, spektri çəkin, A = εlc xəttini qurun
// və naməlum məhlulun qatılığını tapın. Göy qurşağını sürüşdürəndə yarığa başqa dalğa düşür.
import {CAP, IDS, LAM, MINV, SUBS, absorb, clampTo, colorOf, concOf, display, emptyCuvette, goodLine, knownConc, lamMax, pour, regression, rng, secrets} from "./spectro_model.js";
import {BOT, BY, DV, PIP, RACK, WASTE, createDraw} from "./spectro_draw.js";

const START = {sub: "kmno4", lam: 560, vol: 0.5, sel: 0, slot: -1}, LINE = 1.6;

export default {
    id: "spectro",
    title: "Spektrofotometr",
    goal: "Məhlulun udduğu işıqdan qatılığını tapın: Buger–Lambert–Ber qanunu, kalibrləmə xətti və onun həddi.",
    tasks: [
        {id: "blank", text: "Küvetə su töküb yuvaya qoyun və cihazı sıfırlayın"},
        {id: "lmax", text: "Məhlulun udma spektrini çəkin və ən güclü udulan dalğanı (λmax) seçib təsdiqləyin"},
        {id: "calib", text: "Bir maddənin ən azı 4 fərqli qatılığını eyni dalğada ölçün: kalibrləmə xəttində R² 0,995-dən böyük olsun"},
        {id: "unknown", text: "Kalibrləmə xətti ilə naməlum məhlulun qatılığını 5 % dəqiqliklə tapın"},
        {id: "stray", text: "Qanunun həddini göstərin: çox tünd məhlulu (hesabla A ≥ 2,3) ölçün, sonra onu duruldub A ≤ 1,5 alın"},
        {id: "mix", text: "Yaşıl qarışıqdakı göy və sarı boyanın hər ikisinin qatılığını iki dalğada ölçüb 8 % dəqiqliklə tapın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fx} = kit, fmt = kit.fmt, D = createDraw(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const arr = v => (Array.isArray(v) ? v : []), obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {}), noise = rng(Math.floor(Math.random() * 1e9)), gauss = () => Math.sqrt(-2 * Math.log(1 - noise())) * Math.cos(6.2832 * noise());
        const mol = o => { const r = {}; for (const id of IDS) if (Number.isFinite(obj(o)[id]) && o[id] > 0 && o[id] < 1) r[id] = o[id]; return r; };
        const st = {sub: SUBS[sv.sub] && typeof sv.sub === "string" ? sv.sub : START.sub, lam: Math.round(clampTo(sv.lam, ...LAM, START.lam)), vol: clampTo(sv.vol, 0.1, CAP, START.vol), sel: Math.round(clampTo(sv.sel, 0, 4, 0)), slot: Math.round(clampTo(sv.slot, -1, 4, -1))};
        const cuv = Array.from({length: RACK.n}, (_, i) => { const o = obj(arr(sv.cuv)[i]), v = clampTo(o.v, 0, CAP, 0); return {v, n: v ? mol(o.n) : {}, tag: v && typeof o.tag === "string" ? o.tag.slice(0, 12) : ""}; });
        let blank = sv.blank && typeof sv.blank === "object" ? mol(sv.blank) : null, pts = arr(sv.pts).filter(p => p && SUBS[p.id] && [p.lam, p.c, p.A].every(Number.isFinite)).slice(-80), tests = arr(sv.tests).filter(p => p && typeof p.k === "string" && Number.isFinite(p.lam)).map(p => ({k: p.k.slice(0, 12), lam: p.lam})).slice(-40), scans = {};
        for (const k of [...IDS, "mix"]) { const s = arr(obj(sv.scans)[k]).filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)); if (s.length > 20) scans[k] = s.slice(0, 200); }
        const good = s => s && IDS.every(id => Number.isFinite(s[id]) && s[id] > 0) && s.mix && s.mix.e133 > 0 && s.mix.e102 > 0; let sec = good(sv.sec) ? sv.sec : secrets(noise);
        let load = null, scan = null, shown = null, tick = 0, dwell = null, flash = 0; const pip = {x: PIP.x, y: PIP.y, drag: false}, home = i => (st.slot === i ? [DV.cuv, DV.base] : [RACK.x + i * RACK.dx, RACK.y]), body = cuv.map((_, i) => ({x: home(i)[0], y: home(i)[1], drag: false, hot: false}));
        const S = () => SUBS[st.sub], show = (id, c) => fmt(c * SUBS[id].k, SUBS[id].digits), colors = new Map();
        const colour = conc => { const k = IDS.map(id => (conc[id] || 0).toPrecision(3)).join(); if (!colors.has(k)) { if (colors.size > 200) colors.clear(); colors.set(k, colorOf(conc)); } return colors.get(k); };
        const liquids = () => ({stock: {[st.sub]: S().stock}, water: {}, unknown: {[st.sub]: sec[st.sub]}, mixture: sec.mix});

        // ── məhlul hazırlığı ────────────────────────────────────────────────
        function add(kind, i, v = st.vol) {
            const c = cuv[i], conc = kind.conc || liquids()[kind.k], put = pour(c, conc, v * (1 + 0.003 * gauss()), kind.k === "water" ? "" : kind.k === "stock" ? kind.sub || st.sub : kind.k);
            if (!put) { ctx.toast("Küvet doludur (3 mL). Boşaldıb yenidən hazırlayın.", {kind: "warn"}); return false; }
            if (put < v * 0.97) ctx.toast(`Küvetə yalnız ${fmt(put, 1)} mL sığdı.`, {kind: "warn"}); sound?.play("drop"); select(i); shown = null; ctx.changed(); return true;
        }
        function select(i) { st.sel = i; c.sel.set(String(i)); }
        function empty(i) { cuv[i] = emptyCuvette(); shown = null; sound?.play("pour", {volume: 0.5}); ctx.changed(); }
        function fly(i) { const [x, y] = home(i); stage.tween(body[i], {x, y}, 0.35); }
        function place(i) { const old = st.slot; if (scan) return ctx.toast("Spektr çəkilir, bir az gözləyin.", {kind: "warn"}); st.slot = i; if (old >= 0 && old !== i) fly(old); if (i >= 0) { fly(i); select(i); sound?.play("clink", {volume: 0.6}); } shown = null; if (i >= 0 && !blank) ctx.hint(cuv[i].v < MINV ? `Şüa məhlulun üstündən keçir: küvetdə ən azı ${fmt(MINV, 1)} mL olmalıdır.` : "Küvet yuvadadır. İçində su varsa, «Sıfırla» düyməsini basın."); ctx.changed(); }
        function takeOut() { const i = st.slot; if (i < 0 || scan) return; st.slot = -1; fly(i); shown = null; ctx.changed(); }

        // ── ölçmə ───────────────────────────────────────────────────────────
        const inSlot = () => (st.slot >= 0 && !body[st.slot].drag ? cuv[st.slot] : null), ready = () => { const q = inSlot(); return q && q.v >= MINV ? q : null; };
        const value = (lam, k = 1) => { const q = ready(), A = display(q ? concOf(q) : {}, blank, lam), T = 10 ** -A; return -Math.log10(Math.max(1e-4, T + k * 0.0006 * gauss())); };
        function need() { if (scan) { ctx.toast("Spektr çəkilir, bir az gözləyin.", {kind: "warn"}); return null; } const q = ready(); if (!q) ctx.toast(inSlot() ? `Küvetdə ən azı ${fmt(MINV, 1)} mL məhlul olmalıdır.` : "Əvvəl küveti cihazın yuvasına qoyun.", {kind: "warn"}); return q; }
        function zero() {
            const q = need(); if (!q) return; blank = concOf(q); shown = null; sound?.play("ding", {volume: 0.6}); flash = 1; const pure = !Object.keys(blank).length; if (pure) { ctx.complete?.("blank"); ctx.hint("Cihaz sıfırlandı. İndi başqa küvetdə məhlul hazırlayın: pipeti rəngli şüşəyə, sonra küvetə aparın."); }
            else ctx.toast("Diqqət: cihazı rəngli məhlulla sıfırladınız, bütün nəticələr olduğundan kiçik çıxacaq. Su ilə təkrarlayın.", {kind: "warn"}); ctx.changed();
        }
        const pure = () => blank && !Object.keys(blank).length;
        function logRow() {
            const q = need(); if (!q) return; if (!pure()) return ctx.toast("Əvvəl cihazı su ilə sıfırlayın: indi lampanın və küvetin öz payı da göstərilir.", {kind: "warn"});
            const conc = concOf(q), id = Object.keys(conc).length === 1 ? Object.keys(conc)[0] : null, A = value(st.lam, 0.25), kn = id ? knownConc(q, id) : Object.keys(conc).length ? null : 0;
            const label = !Object.keys(conc).length ? "su" : q.tag === "mixture" ? "yaşıl qarışıq" : id ? SUBS[id].name + (kn == null ? ", naməlum" : "") : "qarışıq məhlul";
            table.add([no(), label, st.lam, kn == null ? "?" : id ? `${show(id, kn)} ${SUBS[id].unit}` : "0", fmt(A, 3), fmt(100 * 10 ** -A, 1), id && kn && A < LINE ? fmt(A / kn, 0) : "—"]); sound?.play("tick"); flash = 1;
            if (id && kn) {
                pts.push({id, lam: st.lam, c: kn, A}); if (pts.length > 80) pts.shift(); if (goodLine(line().map(p => [p.c, p.A]))) ctx.complete?.("calib");
                const near = pts.filter(p => p.id === id && Math.abs(p.lam - st.lam) <= 3); if (A <= 1.5 && A > 0.15 && near.some(p => absorb({[id]: p.c}, p.lam) >= 2.3 && p.c > kn)) ctx.complete?.("stray");
                if (absorb({[id]: kn}, st.lam) >= 2.3) ctx.toast(`Qanuna görə A = ${fmt(absorb({[id]: kn}, st.lam), 2)} olmalı idi, cihaz ${fmt(A, 2)} göstərir: detektora səpilən işıq düşür. Məhlulu duruldun.`, {kind: "warn"});
            } else if (kn == null) { tests.push({k: q.tag === "mixture" ? "mix" : id && q.tag === "unknown" ? id : "x", lam: st.lam}); if (tests.length > 40) tests.shift(); }
            charts(); ctx.changed();
        }
        const line = () => pts.filter(p => p.id === st.sub && Math.abs(p.lam - st.lam) <= 1 && p.A <= LINE), over = () => pts.filter(p => p.id === st.sub && Math.abs(p.lam - st.lam) <= 1 && p.A > LINE);
        function startScan() { const q = need(); if (!q) return; if (!pure()) return ctx.toast("Spektrdən əvvəl cihazı su ilə sıfırlayın.", {kind: "warn"}); const ids = Object.keys(concOf(q)); if (!ids.length) return ctx.toast("Yuvada su var: su görünən işığı udmur. Rəngli məhlul qoyun.", {kind: "warn"}); scan = {l: LAM[0], back: st.lam, key: ids.length === 1 ? ids[0] : "mix", pts: []}; sound?.play("whoosh", {volume: 0.4}); ctx.hint(""); }
        function endScan() { scans[scan.key] = scan.pts; st.lam = scan.back; if (scan.key !== "mix" && scan.key !== st.sub) setSub(scan.key); scan = null; shown = null; sound?.play("ding"); charts(); ctx.hint("Spektr hazırdır. Göy qurşağını sürüşdürüb ən hündür nöqtənin dalğasını yarığa gətirin."); ctx.changed(); }
        function confirmMax() { const s = scans[st.sub]; if (!s) return ctx.toast("Əvvəl bu maddənin spektrini çəkin.", {kind: "warn"}); const top = Math.max(...s.map(p => p[1])); if (top > 1.95) return ctx.toast("Məhlul çox tünddür: spektrin zirvəsi yastılanıb. Duruldub yenidən çəkin.", {kind: "warn"}); if (top < 0.08) return ctx.toast("Məhlul çox durudur: zirvə küydə itir.", {kind: "warn"}); if (Math.abs(st.lam - lamMax(st.sub)) > 5) return ctx.toast(`${st.lam} nm zirvə deyil: spektrdə A daha böyük olan dalğa var.`, {kind: "warn"}); ctx.hint(""); ctx.complete?.("lmax"); sound?.play("ding"); ctx.toast(`Doğrudur: ${S().name} üçün λmax ≈ ${fmt(lamMax(st.sub), 0)} nm. Kalibrləməni bu dalğada aparın.`, {kind: "ok"}); }
        const num = t => { const v = parseFloat(String(t).replace(/\s/g, "").replace(",", ".")); return Number.isFinite(v) && v > 0 ? v : null; };
        function answer(t) {
            const v = num(t); if (v == null) return c.unk.message("Müsbət ədəd yazın.", "error"); if (!tests.some(p => p.k === st.sub)) return c.unk.message("Əvvəl naməlum məhlulu ölçüb jurnala yazın.", "error"); if (!goodLine(pts.filter(p => p.id === st.sub && p.A <= LINE && Math.abs(p.lam - (tests.findLast(q => q.k === st.sub)).lam) <= 1).map(p => [p.c, p.A]))) return c.unk.message("Naməlumu ölçdüyünüz dalğada 4 nöqtəli kalibrləmə xətti lazımdır.", "error");
            const e = v / S().k / sec[st.sub] - 1; if (Math.abs(e) > 0.05) return c.unk.message(`Fərq 5 %-dən çoxdur. Şüşədəki qatılığı soruşuruq: durultmusunuzsa, nisbətə vurun.`, "error"); c.unk.message(`Doğrudur, xəta ${fmt(Math.abs(e) * 100, 1)} %.`, "ok"); ctx.complete?.("unknown"); sound?.play("ding"); ctx.changed();
        }
        function answerMix() {
            const a = num(c.mb.get()), b = num(c.my.get()); if (a == null || b == null) return c.my.message("Hər iki qatılığı yazın.", "error"); const l = tests.filter(p => p.k === "mix").map(p => p.lam); if (!l.length || Math.max(...l) - Math.min(...l) < 80) return c.my.message("Qarışığı bir-birindən uzaq iki dalğada ölçüb jurnala yazın.", "error");
            const ok1 = Math.abs(a * 1e-6 / sec.mix.e133 - 1) <= 0.08, ok2 = Math.abs(b * 1e-6 / sec.mix.e102 - 1) <= 0.08; if (!ok1 || !ok2) return c.my.message(ok1 ? "Göy düzgündür. Sarının dalğasında göyün də bir az udduğunu çıxın." : ok2 ? "Sarı düzgündür, göyü yenidən hesablayın." : "Hər iki qiymət fərqlidir. ε = A/(l·c) qiymətlərini təmiz boyalarla ölçün.", "error"); c.my.message("Hər iki boya düzgün tapıldı.", "ok"); ctx.complete?.("mix"); sound?.play("ding"); flash = 1; ctx.changed();
        }

        stage.on("update", (dt, real) => {
            const r = real || dt || 0; flash = Math.max(0, flash - r * 1.5);
            if (dwell) { dwell.t += r; if (dwell.t > 0.18 && !dwell.done) { dwell.done = true; dwell.act(); } }
            if (scan && dt) { const l0 = scan.l; scan.l = Math.min(LAM[1], scan.l + 130 * dt); for (let l = Math.ceil(l0 / 5) * 5; l < scan.l || (scan.l >= LAM[1] && l <= LAM[1]); l += 5) if (!scan.pts.length || scan.pts.at(-1)[0] < l) scan.pts.push([l, +value(l, 0.4).toFixed(4)]); if (scan.pts.length % 4 === 0) charts(); if (scan.l >= LAM[1]) endScan(); }
            tick += r; if (tick > 0.22 || shown == null) { tick = 0; shown = inSlot() || !blank ? value(scan ? scan.l : st.lam) : value(st.lam); }
        });

        // ── səhnə ───────────────────────────────────────────────────────────
        const lamNow = () => (scan ? scan.l : st.lam), BOTS = Object.keys(BOT);
        stage.on("background", g => {
            const q = inSlot(), r = ready(), T = r ? 10 ** -absorb(concOf(r), lamNow()) : 1; D.room(g, stage.W, stage.H); D.optics(g, {t: stage.time, lam: lamNow(), cuvette: !!q, T});
            D.screen(g, {A: shown, lam: lamNow(), blank: !!blank, msg: scan ? "spektr çəkilir…" : !q ? "yuva boşdur" : !r ? "məhlul azdır" : shown > 2 ? "çox tünd: etibarsız" : "ölçməyə hazır"});
            const L = liquids(); for (const k of BOTS) D.bottle(g, BOT[k], colour(L[k]), k === "stock" ? S().name.replace("Göy boya ", "").replace("Sarı boya ", "") : {water: "Su", unknown: "Naməlum", mixture: "Qarışıq"}[k], k === "stock" ? `${show(st.sub, S().stock).replace(/(,\d*?)0+$/, "$1").replace(/,$/, "")} ${S().unit}` : {water: "distillə", unknown: S().name.replace("Göy boya ", "").replace("Sarı boya ", ""), mixture: "göy + sarı"}[k], dwell?.k === k); D.waste(g, dwell?.k === "waste");
        });
        cuv.forEach((_, i) => stage.add({
            z: 20 + i, cursor: "grab", hit: p => Math.abs(p.x - body[i].x) < 26 && p.y > body[i].y - 136 && p.y < body[i].y + 6,
            onPointerDown(p0) { if (scan) return {move() {}, up() {}}; const b = body[i], dx = b.x - p0.x, dy = b.y - p0.y; let moved = false; stage.tween(b, {x: b.x, y: b.y}, 0.01); select(i); return {
                move(p) { if (Math.hypot(p.x - p0.x, p.y - p0.y) > 6) { moved = true; b.drag = true; } if (moved) { b.x = p.x + dx; b.y = p.y + dy; b.hot = Math.abs(b.x - DV.cuv) < 80 && b.y < 360; } },
                up() { b.drag = false; b.hot = false; if (!moved) return; if (Math.abs(b.x - DV.cuv) < 80 && b.y < 370) return place(i); if (Math.hypot(b.x - WASTE.x, b.y - WASTE.y) < 90) empty(i); if (st.slot === i) takeOut(); else fly(i); shown = null; }}; },
            draw(g, _s, {hovered}) { const b = body[i], on = st.slot === i && !b.drag && cuv[i].v >= MINV, q = concOf(cuv[i]); D.cuvette(g, b.x, b.y, cuv[i], colour(q), i + 1, {sel: st.sel === i, hot: hovered || b.hot || dwell?.k === "c" + i, lit: on ? {c: D.ray(lamNow()), T: 10 ** -absorb(q, lamNow())} : null}); },
        }));
        stage.add({z: 30, draw(g) { D.rackFront(g, cuv.map((q, i) => { const o = concOf(q), k = Object.keys(o); return st.slot === i ? ["yuvada", ""] : !q.v ? ["boş", ""] : [`${fmt(q.v, 1)} mL`, !k.length ? "su" : k.length === 1 && knownConc(q, k[0]) != null ? show(k[0], o[k[0]]) : "?"]; })); }});
        const target = p => { for (const k of BOTS) if (Math.abs(p.x - BOT[k]) < 46 && p.y > BY - 150 && p.y < BY + 10) return k; for (let i = 0; i < RACK.n; i++) if (st.slot !== i && Math.abs(p.x - body[i].x) < 30 && p.y > 530 && p.y < 690) return "c" + i; return Math.abs(p.x - WASTE.x) < 44 && p.y > 590 ? "waste" : null; };
        function touch(k) {
            if (!k) { dwell = null; return; } if (dwell?.k === k) return;
            dwell = {k, t: 0, done: false, act() {
                if (k === "waste") { load = null; return; }
                if (k[0] === "c" && k.length === 2) { if (!load) return ctx.toast("Pipet boşdur: əvvəl şüşələrdən birinə toxundurun.", {kind: "warn"}); if (add(load, +k[1], load.v)) { load = null; if (!blank) ctx.hint(cuv[+k[1]].v < MINV ? "Pipetlə bir az da əlavə edin: küvetdə ən azı 1,2 mL olmalıdır." : "İndi küveti tutub cihazın yuvasına aparın."); } return; }
                load = {k, sub: st.sub, conc: {...liquids()[k]}, v: st.vol, col: colour(liquids()[k]), water: k === "water"}; sound?.play("drop", {pitch: 1.4, volume: 0.6});
            }};
        }
        stage.add({z: 40, cursor: "grab", hit: p => Math.abs(p.x - pip.x) < 28 && p.y > pip.y - 196 && p.y < pip.y + 8, onPointerDown(p0) { const dx = pip.x - p0.x, dy = pip.y - p0.y; stage.tween(pip, {x: pip.x, y: pip.y}, 0.01); pip.drag = true; return {move(p) { pip.x = p.x + dx; pip.y = p.y + dy; touch(target(pip)); }, up() { if (dwell && !dwell.done) { dwell.done = true; dwell.act(); } dwell = null; pip.drag = false; stage.tween(pip, {x: PIP.x, y: PIP.y}, 0.4); }}; }, draw(g, _s, {hovered}) { D.pipette(g, pip.x, pip.y, load, load?.v ?? st.vol, hovered || pip.drag); }});
        stage.add({z: 5, cursor: "ns-resize", hit: p => p.x > DV.prism + 30 && p.x < DV.wall + 14 && p.y > 112 && p.y < 322, onPointerDown(p0) { let y = p0.y, l = st.lam; return {move(p) { if (scan) return; l = fx.clamp(l - (p.y - y) / DV.nm, ...LAM); y = p.y; setLam(Math.round(l)); }, up() { charts(); ctx.changed(); }}; }, draw(g, _s, {hovered}) { if (!hovered) return; g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2.5; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(436, 236 + d * 58); g.lineTo(445, 236 + d * 70); g.lineTo(454, 236 + d * 58); g.stroke(); } }});
        stage.on("overlay", g => { if (flash > 0) { g.strokeStyle = `rgba(15,125,120,${flash})`; g.lineWidth = 5; kit.draw.roundRect(g, 878, 104, 268, 194, 9); g.stroke(); } const q = ready(), o = q ? concOf(q) : {}, id = Object.keys(o).length === 1 ? Object.keys(o)[0] : null, kn = id ? knownConc(q, id) : null, r = regression(line().map(p => [p.c, p.A])); read.set("A", shown ?? 0); read.set("T", 100 * 10 ** -(shown ?? 0)); read.set("c", kn ? `${show(id, kn)} ${SUBS[id].unit}` : q && Object.keys(o).length ? "naməlum" : "—"); read.set("e", kn && pure() && shown < LINE && shown > 0.03 ? fmt(Math.round(shown / kn / 10 ** Math.max(0, Math.floor(Math.log10(shown / kn)) - 2)) * 10 ** Math.max(0, Math.floor(Math.log10(shown / kn)) - 2), shown / kn < 100 ? 1 : 0) : "—"); read.set("R", r ? fmt(r.R2, 4) : "—"); read.set("k", r ? `A = ${fmt(r.k / S().k, 4)}·c ${r.b < 0 ? "−" : "+"} ${fmt(Math.abs(r.b), 3)}` : "—"); });

        // ── panel ───────────────────────────────────────────────────────────
        const c = {}, end = {onChange: () => { charts(); ctx.changed(); }};
        const read = ctx.side.section("Ölçmələr").readouts([{id: "A", label: "Udma A", digits: 3, color: "#0f766e"}, {id: "T", label: "Buraxma T", unit: "%", digits: 1}, {id: "c", label: "Qatılıq c", color: "#7c3aed"}, {id: "e", label: "ε = A/(l·c), L/(mol·sm)", color: "#d97706"}, {id: "R", label: "Xəttin R²", color: "#dc2626"}, {id: "k", label: "Kalibrləmə xətti"}]);
        const pr = ctx.side.section("Məhlul hazırlığı");
        c.sub = pr.chips({label: "Maddə", options: IDS.map(id => ({value: id, label: SUBS[id].name})), value: st.sub, onChange: v => { setSub(v); ctx.changed(); }});
        c.sel = pr.chips({label: "Küvet", options: cuv.map((_, i) => ({value: String(i), label: String(i + 1)})), value: String(st.sel), onChange: v => { st.sel = +v; }});
        c.vol = pr.slider({label: "Pipetin həcmi", min: 0.1, max: CAP, step: 0.1, value: st.vol, unit: "mL", digits: 1, onInput: v => { st.vol = v; }, onChange: () => ctx.changed()});
        for (const [k, t] of [["stock", "Əsas məhluldan tök"], ["water", "Su tök"], ["unknown", "Naməlumdan tök"], ["mixture", "Yaşıl qarışıqdan tök"]]) pr.button({label: t, onClick: () => add({k}, st.sel)});
        pr.button({label: "Küveti boşalt", onClick: () => { if (!scan) empty(st.sel); }});
        const dv = ctx.side.section("Cihaz");
        c.lam = dv.slider({label: "Dalğa uzunluğu λ", min: LAM[0], max: LAM[1], step: 1, value: st.lam, unit: "nm", digits: 0, onInput: v => { if (!scan) { st.lam = v; shown = null; } }, ...end});
        dv.button({label: "Küveti yuvaya qoy", onClick: () => place(st.sel)}); dv.button({label: "Sıfırla (su ilə)", onClick: zero}); dv.button({label: "Spektri çək", onClick: startScan}); dv.button({label: "Jurnala yaz", kind: "primary", onClick: logRow});
        const an = ctx.side.section("Təhlil");
        an.button({label: "Bu dalğa λmax-dır", onClick: confirmMax}); an.button({label: "Kalibrləmə nöqtələrini sil", onClick: () => { pts = pts.filter(p => !(p.id === st.sub && Math.abs(p.lam - st.lam) <= 1)); charts(); ctx.changed(); }});
        c.unk = an.input({label: "Naməlum məhlulun qatılığı", placeholder: "məsələn, 0,45", prefix: S().unit, submitLabel: "Yoxla", maxLength: 9, hint: "Seçilmiş maddənin naməlum şüşəsi üçün", onSubmit: answer});
        c.mb = an.input({label: "Qarışıqda göy boya E133", placeholder: "c", prefix: "µmol/L", maxLength: 9}); c.my = an.input({label: "Qarışıqda sarı boya E102", placeholder: "c", prefix: "µmol/L", submitLabel: "Yoxla", maxLength: 9, hint: "630 nm-də yalnız göy, 427 nm-də ikisi də udur", onSubmit: answerMix});
        ctx.side.section("Necə işləyir").note("A = −lg(I/I₀) = ε·l·c, burada l = 1 sm. Prizma ağ işığı spektrə ayırır, yarıqdan yalnız seçilmiş dalğa keçir. Su ilə sıfırlama lampanın, küvetin və detektorun payını bütün dalğalarda çıxır. Detektora 0,3 % səpilən işıq düşür, ona görə A ≈ 2-dən sonra cihaz az göstərir. Xəttə yalnız A ≤ 1,6 nöqtələri daxil edilir, qalanları qırmızıdır. Qarışıqda udmalar toplanır: A = ε₁c₁ + ε₂c₂. Spektrlər həqiqi maddələrə yaxın Qauss zolaqları ilə verilib; pipet hər dəfə yuyulmuş sayılır.");
        const chS = ctx.bottom.chart({title: "Udma spektri", x: {label: "λ, nm", min: 350, max: 900}, y: {label: "A", min: 0}, series: [{id: "s", color: "#0f766e"}, {id: "m", color: "#dc2626"}]}), chC = ctx.bottom.chart({title: "Kalibrləmə xətti (seçilmiş dalğada)", x: {label: "c", min: 0}, y: {label: "A", min: 0, max: 2.8}, series: [{id: "l", color: "#94a3b8"}, {id: "p", color: "#7c3aed", type: "dots"}, {id: "o", color: "#dc2626", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Nümunə", "λ, nm", "c", "A", "T, %", "ε, L/(mol·sm)"]}); table.load(arr(sv.rows).filter(r => Array.isArray(r) && r.length === 7));
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1);
        function charts() {
            const s = scan ? scan.pts : scans[last()] || [], top = Math.max(0.5, ...s.map(p => p[1])) * 1.1; chS.axes(null, {max: top}); chS.set("s", s); chS.set("m", [[lamNow(), 0], [lamNow(), top]]);
            const L = line(), k = S().k, r = regression(L.map(p => [p.c, p.A])), mx = Math.max(S().stock * 0.5, ...L.map(p => p.c), ...over().map(p => p.c)) * k * 1.08; chC.axes({max: mx, label: `c, ${S().unit}`}); chC.set("p", L.map(p => [p.c * k, p.A])); chC.set("o", over().map(p => [p.c * k, p.A])); chC.set("l", r ? [[0, r.b], [mx, r.b + r.k * mx / k]].map(([x, y]) => [x, Math.max(0, Math.min(2.8, y))]) : []);
        }
        const last = () => { const q = inSlot(), n = q ? Object.keys(concOf(q)).length : 0; return n > 1 && scans.mix ? "mix" : st.sub; };
        function setLam(l) { st.lam = l; c.lam.set(l); shown = null; }
        function setSub(v) { st.sub = v; c.sub.set(v); c.unk.el.querySelector(".lab-input-prefix").textContent = S().unit; c.unk.message(""); c.unk.set(""); charts(); }
        setSub(st.sub); if (!ctx.saved) ctx.hint("Əvvəl su: pipeti tutub «Su» şüşəsinə, sonra 1-ci küvetə aparın. Həcmi paneldə seçə bilərsiniz.");
        return {
            save: () => ({...st, cuv, blank, pts, tests, scans, sec, rows: table.rows().slice(-50)}),
            reset() { Object.assign(st, START); scan = null; load = null; blank = null; pts = []; tests = []; scans = {}; sec = secrets(noise); shown = null; cuv.forEach((_, i) => { cuv[i] = emptyCuvette(); [body[i].x, body[i].y] = home(i); }); for (const [k, v] of [["sel", "0"], ["vol", START.vol], ["lam", START.lam]]) c[k].set(v); for (const k of ["mb", "my"]) { c[k].set(""); c[k].message(""); } table.clear(); setSub(START.sub); ctx.hint(""); },
            destroy() { scan = null; dwell = null; },
        };
    },
};
