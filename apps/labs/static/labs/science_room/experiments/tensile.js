// Mühəndislik · Dartılma sınağı. Dəstəklə nümunə dartılır, axır, boyunlanır və qırılır; monitorda σ–ε əyrisi
// çəkilir. Kursor, 0,2 % xətti və ştangenpərgarla materialın xassələri oxunur (ISO 6892-yə bənzər ardıcıllıq).
import * as M from "./tensile_model.js";
import {T, createDraw, diameterAt, geometry} from "./tensile_draw.js";

const IDS = Object.keys(M.MATS), VIEW = {steel: 0.01, alu: 0.012, iron: 0.008, poly: 0.2};

export default {
    id: "tensile",
    title: "Dartılma sınağı",
    goal: "Nümunəni qırılana qədər dartıb gərginlik əyrisindən elastiklik modulunu, axma həddini, möhkəmliyi və plastikliyi oxuyun.",
    width: 1200, height: 720,
    tasks: [
        {id: "modulus", text: "Poladın elastiklik modulunu ölçün: kursoru xətti hissəyə qoyub E-ni yazın"},
        {id: "unload", text: "Polad nümunəni axma həddindən sonra tam boşaldın və ən azı 1 % qalıq uzanma alın"},
        {id: "proof", text: "Alüminiumun şərti axma həddini 0,2 % xətti ilə tapıb yazın"},
        {id: "strength", text: "Poladı qırılana qədər dartın və möhkəmlik həddi Rm-i kursorla oxuyub yazın"},
        {id: "ductility", text: "Dörd materialın hamısını qırıb qırılma uzanmasını müqayisə edin"},
        {id: "truth", text: "Qırılmış polad və çuqunda ən nazik yerin diametrini ölçüb həqiqi gərginliyi yazın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx, draw, fmt} = kit, D = createDraw(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {id: IDS.includes(sv.id) ? sv.id : "steel", zoom: sv.zoom === true, offset: sv.offset === true, truth: sv.truth === true, cur: M.num(sv.cur, 0, 1, 0.5), u: M.num(sv.u, 0.02, 0.98, 0.15)};
        let t = M.newTest(st.id), lever = 0, path = [], hum = null, gap = 0, book = {}, warned = "";
        const done = new Set(), P = stage.add(fx.createParticles({z: 60}));
        if (sv.test && typeof sv.test === "object") { t.emax = M.num(sv.test.emax, 0, M.MATS[st.id].A, 0); t.broken = t.emax >= M.MATS[st.id].A; t.e = t.broken ? t.emax : M.num(sv.test.e, M.permanent(t), t.emax, t.emax); gap = t.broken ? 22 : 0; }
        if (sv.book && typeof sv.book === "object") for (const id of IDS) { const b = sv.book[id]; if (b && typeof b === "object") { book[id] = {}; for (const k of ["E", "Re", "Rm", "A", "d", "tr"]) if (Number.isFinite(b[k])) book[id][k] = b[k]; } }

        const mat = () => M.MATS[st.id], xmax = () => (st.zoom ? VIEW[st.id] : mat().A * 1.08), ymax = () => (st.truth && !st.zoom && !["iron"].includes(st.id) ? M.trueStress(st.id, mat().A, mat().Sf) : mat().upper && st.zoom ? 300 : mat().Rm) * 1.12;
        const curE = () => Math.min(st.cur * xmax(), Math.max(t.emax, 1e-9)), note = (k, v) => { (book[st.id] ??= {})[k] = v; fill(); ctx.changed(); };
        const win = (id, msg) => { if (done.has(id)) return; done.add(id); ctx.complete?.(id); ctx.sound?.play("ding"); ctx.hint(msg); P.emit({x: 906, y: 110, count: 26, kind: "spark", spread: 6, speed: 300, life: 0.8, size: 4, color: "#ffd45e", drag: 1.4}); };

        function setLever(v) {
            if (v && t.broken) { ctx.toast("Nümunə qırılıb. Yeni nümunə taxın.", {kind: "warn"}); v = 0; }
            if (v < 0 && t.emax === 0) v = 0; lever = v; c.lever.set(v); if (v) { ctx.hint(""); hum ??= ctx.sound?.loop("hum", {volume: 0.12}); } else { hum?.stop(); hum = null; }
        }
        function fresh(id = st.id) { st.id = id; t = M.newTest(id); path = []; gap = 0; warned = ""; setLever(0); c.mat.set(id); refresh(); }
        stage.on("update", dt => {
            if (gap > 0 && gap < 22) gap = Math.min(22, gap + dt * 160); if (!dt || !lever) return;
            const de = M.rate(t) * dt * lever, was = t.emax;
            if (lever < 0 && M.stress(t) <= 0) { setLever(0); const p = M.permanent(t) * 100; ctx.hint(`Yük boşaldı: ε = ${fmt(p, 2)} % qaldı.`); if (st.id === "steel" && p >= 1) win("unload", `Qalıq uzanma ${fmt(p, 2)} %. Elastik hissə geri qayıtdı (meyil E-yə bərabərdir), plastik hissə qaldı.`); ctx.changed(); return; }
            if (t.e < t.emax || de < 0) { path.push([t.e, M.stress(t)]); if (path.length > 900) path = path.slice(-700); }
            const snapped = M.pull(t, de); if (t.emax > was && path.length && path.at(-1)) path.push(null);
            if (snapped) return snap();
            const m = mat(), say = (k, msg) => { if (warned !== k && !warned.includes(k)) { warned += k; ctx.hint(msg); } };
            if (st.id === "steel" && was < 0.004 && t.emax >= 0.004) say("a", "Axma meydançası: polad uzanır, gərginlik isə artmır."); if (st.id !== "iron" && was < m.Ag && t.emax >= m.Ag) say("b", st.id === "poly" ? "Boyun yarandı və indi nümunə boyu yayılır: zəncirlər düzülür." : "Ən böyük yük keçildi: uzanma bir yerə toplanır, boyun yaranır.");
        });
        function snap() {
            setLever(0); gap = 1; const G = geometry(st.id, t.e), y = G.y1 - T.CENTER * G.len; ctx.sound?.play(st.id === "poly" ? "pop" : "bang", {pitch: st.id === "iron" ? 1.6 : 1}); stage.shake(st.id === "poly" ? 3 : 10, 0.4);
            P.emit({x: T.CX, y, count: st.id === "iron" ? 26 : 14, kind: st.id === "poly" ? "dot" : "spark", spread: 6, speed: 360, life: 0.6, size: 3, color: "#ffcf7a", gravity: 500}); if (st.id === "iron") P.emit({x: T.CX, y, count: 14, kind: "shard", spread: 6, speed: 220, life: 1.5, size: 3, color: "#555b61", gravity: 900, floor: 556});
            note("A", t.e); ctx.hint(`${mat().name} qırıldı: uzanma A = ${fmt(t.e * 100, 1)} %. ${st.id === "iron" ? "Boyun yoxdur: kövrək qırılma." : "Ştangenpərgarı ən nazik yerə çəkin."}`);
            if (IDS.every(k => book[k]?.A)) win("ductility", "Çuqun 0,6 %, alüminium 14 %, polad 32 %, polietilen 460 %: plastik material qırılmazdan əvvəl xəbərdarlıq edir."); checkRm(); refresh();
        }
        const checkRm = () => { if (book.steel?.A && book.steel?.Rm) win("strength", `Rm = ${fmt(book.steel.Rm, 0)} MPa. Əyri bundan sonra düşür, çünki qüvvə başlanğıc sahəyə bölünür, boyun isə nazilir.`); };
        function take(kind) {
            const e = curE(); if (t.emax < 1e-6) return ctx.toast("Əvvəlcə nümunəni dartın.", {kind: "warn"});
            if (kind === "Rm" && t.emax < mat().Ag * 0.999) return ctx.toast("Yük hələ artır: dartmağa davam edin.", {kind: "warn"});
            const r = M.readPoint(st.id, kind, e); if (r.bad) { ctx.sound?.play("error"); return ctx.toast(r.bad, {kind: "warn"}); }
            if (kind === "Re" && st.id !== "steel" && st.id !== "poly" && !st.offset) return ctx.toast("0,2 % xəttini açın: bu materialda axma meydançası yoxdur.", {kind: "warn"});
            note(kind, r.v); ctx.sound?.play("tick"); if (kind === "E" && st.id === "steel") win("modulus", `E = σ/ε = ${fmt(r.v / 1000, 0)} GPa. Polad üçün cədvəl qiyməti 210 GPa-dır.`);
            if (kind === "Re" && st.id === "alu") win("proof", `Rp0,2 = ${fmt(r.v, 0)} MPa: bu gərginlikdən sonra boşaldılsa, 0,2 % uzanma qalar.`); if (kind === "Rm") checkRm();
        }
        const calD = () => diameterAt(st.id, t.e, st.u);
        function takeD() {
            if (!t.broken) return ctx.toast("Əvvəlcə nümunəni qırın.", {kind: "warn"}); const d = calD(), dn = M.neckD(st.id, t.e); if (Math.abs(d - dn) > 0.12) { ctx.sound?.play("error"); return ctx.toast("Bu, ən nazik yer deyil. Ştangenpərgarı qırılma yerinə çəkin.", {kind: "warn"}); }
            const tr = mat().Sf * M.D0 ** 2 / d ** 2; note("d", d); note("tr", tr); ctx.sound?.play("tick"); if (book.steel?.tr && book.iron?.tr) win("truth", `Poladda həqiqi gərginlik ${fmt(book.steel.tr, 0)} MPa, mühəndis gərginliyi 300 MPa. Çuqunda boyun yoxdur, iki qiymət eynidir.`); else ctx.hint(`Həqiqi gərginlik F/A = ${fmt(tr, 0)} MPa, mühəndis gərginliyi ${fmt(mat().Sf, 0)} MPa.`);
        }

        // ── səhnə ──────────────────────────────────────────────────────
        let view = null, map = null;
        stage.on("background", g => {
            D.base(g, stage.W, stage.H); const s = M.stress(t), G = geometry(st.id, t.e, gap); D.crosshead(g, G.grip - 24, s);
            view = D.specimen(g, st.id, t.e, t.broken, gap, s / mat().Rm); D.jaws(g, T.CX, G.grip, true); g.save(); g.translate(0, 2 * (T.BOT - 18)); g.scale(1, -1); D.jaws(g, T.CX, T.BOT - 36, false); g.restore();
            map = D.plot(g, {id: st.id, emax: t.emax, xmax: xmax(), ymax: ymax(), ghosts: st.zoom ? [] : IDS.filter(k => k !== st.id && book[k]?.A && M.MATS[k].A <= mat().A * 1.05), offset: st.offset, path, now: {e: t.e, s}, broken: t.broken, truth: st.truth ? e => M.trueStress(st.id, e, M.curve(st.id, e)) : null});
            D.lcds(g, [["Qüvvə F, kN", fmt(M.force(t), 2), "#fdba74"], ["Uzanma ΔL, mm", fmt(t.e * M.L0, st.id === "poly" ? 1 : 3), "#a5f3fc"], ["σ, MPa", fmt(s, 1), "#fde047"], ["ε, %", fmt(t.e * 100, st.id === "poly" ? 1 : 3), "#bbf7d0"]]);
            D.text(g, mat().name, 286, 600, 20, "#f8fafc", "center", 800); D.text(g, `d₀ = 10 mm, L₀ = 50 mm${st.id === "poly" ? " (kiçik miqyasda)" : ""}`, 286, 628, 15, "#cbd5e1", "center"); D.text(g, t.broken ? "QIRILDI" : lever > 0 ? "dartılır" : lever < 0 ? "boşaldılır" : "dayanıb", 286, 658, 16, t.broken ? "#fca5a5" : lever ? "#fdba74" : "#94a3b8", "center", 800);
        });
        stage.add({z: 20, cursor: "ns-resize", hit: p => view && Math.abs(p.x - (T.CX + 80)) < 88 && Math.abs(p.y - view.yOf(st.u) - 24) < 34, onPointerDown(p) { const d0 = p.y - view.yOf(st.u); return {move(q) { const G = view.G; let y = q.y - d0; if (t.broken && y < G.y1 - T.CENTER * G.len) y = Math.min(y + gap, G.y1 - T.CENTER * G.len); st.u = fx.clamp((G.y1 - y) / G.len, 0.02, 0.98); c.u.set(st.u * 100); refresh(); }, up() { ctx.changed(); }}; }, draw(g, _s, o) { if (view) D.caliper(g, view.yOf(st.u), calD(), st.id, o.hovered); }});
        stage.add({z: 25, cursor: "ns-resize", hit: p => Math.abs(p.x - T.LEVER.x) < 38 && p.y > T.LEVER.y0 - 28 && p.y < T.LEVER.y1 + 34, onPointerDown(p) { const mid = (T.LEVER.y0 + T.LEVER.y1) / 2, y0 = p.y, was = lever; let moved = false; const pick = y => (y < mid - 20 ? 1 : y > mid + 20 ? -1 : 0); return {move(q) { if (Math.abs(q.y - y0) > 6) moved = true; if (moved && pick(q.y) !== lever) setLever(pick(q.y)); }, up(q) { if (!moved) setLever(pick(q.y) === was ? 0 : pick(q.y)); ctx.changed(); }}; }, draw(g, _s, o) { D.lever(g, lever, o.hovered); }});
        const cx = () => map.X(curE());
        stage.add({z: 30, cursor: "ew-resize", hit: p => map && t.emax > 0 && ((Math.abs(p.x - cx()) < 40 && p.y > T.PLOT.y1 + 14 && p.y < T.PLOT.y1 + 62) || (p.x > T.PLOT.x0 && p.x < T.PLOT.x1 && p.y > T.PLOT.y0 && p.y < T.PLOT.y1)), onPointerDown(p) { const off = p.y > T.PLOT.y1 ? p.x - cx() : 0, put = q => { st.cur = fx.clamp((q.x - off - T.PLOT.x0) / (T.PLOT.x1 - T.PLOT.x0), 0.002, 1); st.cur = curE() / xmax(); c.cur.set(st.cur * 100); refresh(); }; put(p); return {move: put, up() { ctx.changed(); }}; },
            draw(g, _s, o) { if (!map || t.emax <= 0) return; const e = curE(), s = M.curve(st.id, e); D.cursor(g, map.X(e), map.Y(s), `σ = ${fmt(s, 1)} MPa, ε = ${fmt(e * 100, st.zoom && st.id !== "poly" ? 3 : 2)} %`, o.hovered); }});

        // ── panel ──────────────────────────────────────────────────────
        const c = {}, S = ctx.side, read = S.section("Ölçmələr").readouts([{id: "F", label: "Qüvvə F", unit: "kN", digits: 2, color: "#ea580c"}, {id: "s", label: "Gərginlik σ", unit: "MPa", digits: 1, color: "#ca8a04"}, {id: "e", label: "Uzanma ε", unit: "%", digits: 3, color: "#16a34a"}, {id: "p", label: "Qalıq uzanma", unit: "%", digits: 2}, {id: "cs", label: "Kursorda σ", unit: "MPa", digits: 1, color: "#0891b2"}, {id: "ce", label: "Kursorda ε", unit: "%", digits: 3, color: "#0891b2"}, {id: "E", label: "Kursorda σ/ε", unit: "GPa", digits: 1}, {id: "d", label: "Diametr", unit: "mm", digits: 2, color: "#7c3aed"}]);
        const s1 = S.section("Maşın"); c.mat = s1.chips({label: "Material", options: IDS.map(k => ({value: k, label: M.MATS[k].name, color: M.MATS[k].color})), value: st.id, onChange: v => { fresh(v); ctx.changed(); }});
        c.lever = s1.chips({label: "Dəstək", options: [{value: 1, label: "Dart"}, {value: 0, label: "Dayandır"}, {value: -1, label: "Boşalt"}], value: 0, onChange: v => { setLever(v); ctx.changed(); }}); s1.button({label: "Yeni nümunə tax", onClick: () => { fresh(); ctx.changed(); }});
        const s2 = S.section("Əyrini oxu"); c.zoom = s2.toggle({label: "Elastik hissəni böyüt", value: st.zoom, onChange: v => { const e = curE(); st.zoom = v; st.cur = fx.clamp(e / xmax(), 0.002, 1); c.cur.set(st.cur * 100); refresh(); ctx.changed(); }}); c.offset = s2.toggle({label: "0,2 % xətti", value: st.offset, onChange: v => { st.offset = v; ctx.changed(); }}); c.truth = s2.toggle({label: "Həqiqi gərginlik əyrisi", value: st.truth, onChange: v => { st.truth = v; ctx.changed(); }});
        c.cur = s2.slider({label: "Kursor", min: 0, max: 100, step: 0.1, value: st.cur * 100, unit: "%", digits: 1, onInput: v => { st.cur = Math.max(0.002, v / 100); refresh(); }, onChange: () => ctx.changed()});
        s2.button({label: "Elastiklik modulu E-ni yaz", onClick: () => take("E")}); s2.button({label: "Axma həddini yaz", onClick: () => take("Re")}); s2.button({label: "Möhkəmlik Rm-i yaz", onClick: () => take("Rm")});
        const s3 = S.section("Ştangenpərgar"); c.u = s3.slider({label: "Nümunə üzrə yeri", min: 2, max: 98, step: 1, value: st.u * 100, unit: "%", digits: 0, onInput: v => { st.u = v / 100; refresh(); }, onChange: () => ctx.changed()}); s3.button({label: "Boynun diametrini yaz", onClick: takeD});
        S.section("Necə işləyir").note("σ = F/A₀, ε = ΔL/L₀. Elastik hissədə maşın çox yavaş, sonra daha sürətli dartır. Boşaltma xətti E meyli ilə enir, plastik uzanma qalır. Həqiqi gərginlik F/A-dır: A ən nazik yerin sahəsidir. Əyrilər hər materialın tipik cədvəl qiymətlərindən qurulub; real nümunələrdə bir neçə faiz fərq olur. 0,2 % xətti elastik hissəyə paralel çəkilir.");
        const bars = ctx.bottom.chart({title: "Möhkəmlik Rm: polad, alüminium, çuqun, polietilen", x: {label: "", min: 0, max: 4}, y: {label: "MPa", min: 0, max: 450}, series: [{id: "Rm", color: "#d97706", type: "bar"}]}), barsA = ctx.bottom.chart({title: "Qırılma uzanması A, eyni sıra (40 %-də kəsilib)", x: {label: "", min: 0, max: 4}, y: {label: "%", min: 0, max: 40}, series: [{id: "A", color: "#0891b2", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["Material", "E, GPa", "Axma həddi, MPa", "Rm, MPa", "A, %", "Boyun d, mm", "Həqiqi σ, MPa"]});
        function fill() { table.clear(); const f = (v, d, k = 1) => (v == null ? "—" : fmt(v * k, d)); for (const id of [...IDS].reverse()) { const b = book[id]; if (b && Object.keys(b).length) table.add([M.MATS[id].name, f(b.E, id === "poly" ? 2 : 0, 1e-3), f(b.Re, 0), f(b.Rm, 0), f(b.A, 1, 100), f(b.d, 2), f(b.tr, 0)]); } bars.set("Rm", IDS.map((k, i) => [i + 0.5, book[k]?.Rm || 0]).filter(p => p[1])); barsA.set("A", IDS.map((k, i) => [i + 0.5, Math.min(40, (book[k]?.A || 0) * 100)]).filter(p => p[1])); }
        function refresh() { const e = curE(), s = t.emax > 0 ? M.curve(st.id, e) : 0; read.set("F", M.force(t)); read.set("s", M.stress(t)); read.set("e", t.e * 100); read.set("p", M.permanent(t) * 100); read.set("cs", t.emax > 0 ? s : "—"); read.set("ce", t.emax > 0 ? e * 100 : "—"); read.set("E", t.emax > 0 ? s / e / 1000 : "—"); read.set("d", calD()); }
        let tick = 0; stage.on("overlay", () => { if (lever && ++tick % 6 === 0) refresh(); });
        fill(); refresh(); if (!ctx.saved) ctx.hint("Qırmızı dəstəyi yuxarı çəkin: maşın nümunəni dartmağa başlayır.");
        return {
            save: () => ({...st, test: {e: t.e, emax: t.emax}, book}),
            reset() { Object.assign(st, {id: "steel", zoom: false, offset: false, truth: false, cur: 0.5, u: 0.15}); for (const k of ["zoom", "offset", "truth"]) c[k].set(false); c.cur.set(50); c.u.set(15); book = {}; fill(); fresh("steel"); ctx.hint(""); },
            destroy() { hum?.stop(); P.clear(); },
            onPause(p) { hum?.set({volume: p ? 0 : 0.12}); },
        };
    },
};
