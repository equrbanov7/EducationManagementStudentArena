// Dizayn · İnfoqrafika: quru cədvəldən düzgün qrafikə. Növ seçimi, yanıldıcı qrafikin yalan əmsalı, mürəkkəb payı,
// oxucunun gözü ilə təxmin və redaktora buraxılış. Bütün rəqəmlər şərtidir.
import * as M from "./design_chart_model.js";
import {BLUE, GRAY, SERIES, createCharts} from "./design_chart_scene.js";
import {ACCENT, INK, MUTED, PAPER, createUi, fitStage, inside, isNarrow, offscreen, show} from "./design_ui.js";

const VIEWS = [{value: "type", label: "Növ"}, {value: "fix", label: "Düzəliş"}, {value: "ink", label: "Mürəkkəb"}, {value: "eye", label: "Oxucu"}, {value: "story", label: "Buraxılış"}], OK = "#2f7d57";
const HINTS = {type: "Suala baxın, növləri sınayın və ən uyğun olanı təsdiqləyin.", fix: "Qrafiki düzəldin: yalan əmsalı 1-ə yaxın olmalıdır.", ink: "Data demək üçün lazım olmayan hər şeyi söndürün, vurğulanacaq sütuna toxunun.", eye: "A böyük B-nin neçə faizidir? Gözlə təxmin edin və cavab verin.", story: "Redaktorun istədiyi qrafiki yığın. Vurğu üçün qrafikin öz hissəsinə toxunun."};
const FIX_TEXT = {
    axis: "Sütunun uzunluğu oxunur. Ox sıfırdan başlamayanda kiçik fərq nəhəng görünür.", order: "Aylar öz sırasında deyil: oxucu ilk və son sütuna baxıb artım görür. Sütunları sürüşdürüb sıraya düzün.",
    pie: "Əyilmiş dairədə ön dilimə yan divar da əlavə olunur, ona görə 22 % 33 %-dən böyük görünür.", icon: "İkonun hündürlüyü 2 dəfə artanda sahəsi 4 dəfə artır, göz isə sahəni görür.",
};
const STORY_NAMES = {type: "Qrafikin növü", zero: "Ox sıfırdan", sort: "Sıra", hero: "Vurğu", head: "Başlıq", labels: "Birbaşa rəqəm", note: "Mənbə qeydi"};
const STORY_TIPS = {type: "Suala uyğun növ deyil: müqayisə, zaman, yoxsa pay soruşulur?", zero: "Sütunun oxu sıfırdan başlamalıdır, uzunluq aldatmasın.", sort: "Adların öz sırası varsa (aylar), onu saxlayın, yoxdursa böyükdən kiçiyə düzün.", hero: "Redaktorun dediyi hissəni bir rənglə ayırın: qrafikdə ona toxunun.", head: "Başlıq nəticəni desin, amma datadan artığını iddia etməsin.", labels: "Rəqəmi qrafikin üstündə yazın, oxucu oxda axtarmasın.", note: "Mənbə və «rəqəmlər şərtidir» qeydi olmalıdır."};

export default {
    id: "design_chart", title: "İnfoqrafika",
    goal: "Quru cədvəli düzgün qrafikə çevirin, yanıldıcı qrafikləri düzəldin və oxucunun gözü ilə həqiqi nisbəti tutuşdurun. Rəqəmlər şərtidir.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1040 : 720; }, pausable: false,
    tasks: [
        {id: "choose", text: "Növ: 5 sualın hər biri üçün uyğun qrafik növünü seçin, ən çoxu 2 səhvlə"},
        {id: "axis", text: "Düzəliş: kəsilmiş oxu düzəldib yalan əmsalını 0,95–1,05 arasına gətirin və qarışıq ayları sıraya düzün"},
        {id: "area", text: "Düzəliş: 3D dairəni və böyüyən ikonu elə çəkin ki, hər ikisinin yalan əmsalı 0,95–1,05 olsun"},
        {id: "ink", text: "Mürəkkəb: artıq hissələri silib data payını ən azı 90 % edin, adlar və rəqəmlər qalsın, qəhvə vurğulansın"},
        {id: "reader", text: "Oxucu: 5 göstərmə üsulunun hamısında nisbəti gözlə təxmin edin, ümumi xətdə səhviniz 5 bənddən çox olmasın"},
        {id: "report", text: "Buraxılış: redaktorun sifarişini 7 şərtin hamısı ilə təhvil verin"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt, draw} = kit, ui = createUi(ctx), small = ui.small, F = ui.F, unfit = fitStage(stage), D = createCharts(draw, ui, fmt);
        const L = small ? {x: 12, y: 146, w: 576, h: 884} : {x: 16, y: 66, w: 786, h: 642}, R = {x: 814, y: 66, w: 370, h: 642}, X = R.x + 18, RW = R.w - 36;
        const st = M.restore(ctx.saved), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}; st.view = VIEWS.some(v => v.value === sv.view) ? sv.view : "type";
        const parts = kit.fx.createParticles({z: 950}); stage.add(parts); const fx = {stamp: 0, at: 0, reveal: 1}, anim = {base: st.base, tilt: st.tilt};
        let user = false, dirty = true, zones = [], drag = null, last = null, said = "", truths = M.readerRound(st.round);
        const is = v => () => st.view === v, fixIs = k => () => st.view === "fix" && st.fix === k, q = () => M.QUESTIONS[st.q], code = () => M.CODE_KEYS[st.code], truth = () => truths[st.code], story = () => M.STORIES[st.story], pct = v => `${fmt(v * 100, 0)} %`, signed = v => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v) * 100, 0)} %`, num = v => (v < 0 ? "−" : "") + fmt(Math.abs(v), 2);

        // ── hesab və tapşırıqlar ──
        function touch(byUser = true) { dirty = true; if (byUser) { user = true; ctx.changed(); } }
        function refresh() {
            dirty = false; const [shown, real] = M.fixEffects(st.fix, st);
            read.set("pick", `${st.pick.right.length}/5, səhv ${st.pick.slips}`); read.set("lie", num(M.fixLie(st.fix, st))); read.set("shown", signed(shown)); read.set("real", signed(real)); read.set("ink", pct(M.inkShare(st.ink))); read.set("eye", M.CODE_KEYS.map((k, i) => (st.guess[k] == null ? null : `${M.CODES[k].name.toLowerCase()} ${fmt(Math.abs(st.guess[k] - truths[i].truth), 0)}`)).filter(Boolean).join(", ") || "hələ cavab yoxdur"); read.set("story", last ? `${last.passed}/7` : "göstərilməyib");
            sync(); if (!user) return;
            if (M.chooseDone(st.pick)) ctx.complete?.("choose"); if (M.fixOk("axis", st) && M.fixOk("order", st)) ctx.complete?.("axis"); if (M.fixOk("pie", st) && M.fixOk("icon", st)) ctx.complete?.("area"); if (M.inkDone(st.ink)) ctx.complete?.("ink"); if (M.eyeDone(st.guess, truths)) ctx.complete?.("reader");
        }
        const burst = (x, y) => parts.emit({x, y, count: 22, speed: 200, spread: 6.2, size: 4, life: 1, color: "#e8b04b"});
        function setView(v) { st.view = v; for (const k in secs) show(secs[k], k === v); ctx.hint(HINTS[v]); touch(false); ctx.changed(); }
        function choose() {
            const i = st.q, t = st.type, r = M.answer(st.pick, i, t); if (r == null) return ctx.toast("Bu suala artıq düzgün cavab vermisiniz. Başqa suala keçin.");
            if (r) { said = `${M.TYPES[t]} düzdür.`; sound?.play("ding", {volume: 0.6}); burst(L.x + L.w / 2, L.y + 260); const next = M.QUESTIONS.findIndex((_, k) => !st.pick.right.includes(k)); ctx.toast(next < 0 ? "Beş sualın hamısı tapıldı." : `${M.TYPES[t]} düzdür. Növbəti sual açıldı.`, {kind: "ok"}); if (next >= 0) st.q = next; said = ""; }
            else { said = q().why[t]; sound?.play("error", {volume: 0.4}); ctx.toast(said, {kind: "warn", duration: 6000}); }
            table.add([q().goal === M.QUESTIONS[i].goal ? q().goal : M.QUESTIONS[i].goal, M.TYPES[t], r ? "düz" : "səhv"]); touch();
        }
        function again() { st.pick = {right: [], slips: 0}; st.q = 0; said = ""; touch(); }
        function guess() {
            const k = code(), t = truth(); if (st.guess[k] != null) return next(); st.guess[k] = Math.round(st.bar); fx.reveal = 0; stage.tween(fx, {reveal: 1}, 0.9); const e = Math.abs(st.guess[k] - t.truth); sound?.play(e <= M.EYE_OK ? "ding" : "pop", {volume: 0.6});
            ctx.toast(`Həqiqət ${t.truth} %, sizin təxmin ${st.guess[k]} %, fərq ${fmt(e, 0)} bənd.`, {kind: e <= M.EYE_OK ? "ok" : ""}); table.add([M.CODES[k].name, `${st.guess[k]} %`, `həqiqət ${t.truth} %`]); touch();
        }
        function next() { const i = M.CODE_KEYS.findIndex(k => st.guess[k] == null); if (i < 0) return newRound(); st.code = i; st.bar = 50; touch(); }
        function newRound() { st.round += 1; truths = M.readerRound(st.round); st.guess = {}; st.code = 0; st.bar = 50; touch(); }
        function setStory(i) { st.story = i; st.draft = M.draftOf(i); last = null; fx.stamp = 0; touch(); }
        function edit(k, v) { st.draft[k] = v; last = null; touch(); }
        function submit() {
            last = M.review(st.story, st.draft); user = true; const bad = M.CHECKS.find(k => !last.ok[k]); table.add([story().name, M.TYPES[st.draft.type], `${last.passed}/7 şərt`]); touch();
            if (bad) { sound?.play("error", {volume: 0.5}); return ctx.toast(`${STORY_NAMES[bad]}: ${STORY_TIPS[bad]}`, {kind: "warn", duration: 6500}); }
            ctx.complete?.("report"); fx.stamp = 0.001; fx.at = stage.time; stage.tween(fx, {stamp: 1}, 0.5, kit.ease.outBack); sound?.play("ding"); burst(L.x + L.w / 2, L.y + 240); ctx.toast("Redaktor qrafiki çapa buraxdı.", {kind: "ok"});
        }
        const setInk = (k, v = !st.ink[k]) => { st.ink[k] = v; sound?.play(v ? "tick" : "whoosh", {volume: 0.4}); touch(); };

        // ── rəsm hissələri ──
        const panel = (g, r, color = "#fff") => { g.fillStyle = color; draw.roundRect(g, r.x, r.y, r.w, r.h, 14); g.fill(); g.strokeStyle = "rgba(31,42,55,.16)"; g.lineWidth = 1.5; g.stroke(); };
        function tick(g, x, y, ok) { g.beginPath(); g.arc(x, y, small ? 12 : 10, 0, 6.283); g.fillStyle = ok ? OK : "#fff"; g.fill(); g.lineWidth = 2; g.strokeStyle = ok ? OK : "#b9ad98"; g.stroke(); if (ok) { g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 5, y); g.lineTo(x - 1, y + 4); g.lineTo(x + 5, y - 4); g.stroke(); } }
        function checks(g, x, y, w, items, lh = small ? 36 : 31) { for (const [t, ok, val] of items) { tick(g, x + 12, y - F * 0.35, ok); D.fitText(g, t, x + 32, y, w - 34 - (val ? 90 : 0)); if (val) ui.label(g, val, x + w, y, {align: "right", color: ok ? OK : ACCENT}); y += lh; } return y; }
        const P = small ? {
            ask: {x: 24, y: 232, w: 552}, typeR: {x: 16, y: 284, w: 568, h: 336}, typeB: i => ({x: 14 + (i % 3) * 192, y: 632 + Math.floor(i / 3) * 60, w: 186, h: 52}), qB: i => ({x: 14 + i * 115, y: 148, w: 109, h: 50}), tab: {x: 24, y: 784, w: 552, rows: 5, lh: 32}, go: {x: 14, y: 972, w: 380, h: 56}, again: {x: 404, y: 972, w: 182, h: 56},
            fixB: i => ({x: 14 + (i % 2) * 289, y: 146 + Math.floor(i / 2) * 58, w: 283, h: 50}), fixR: {x: 16, y: 306, w: 568, h: 340}, fixT: 294, ctl: 716, ctlX: 40, ctlW: 520, lieY: 752,
            inkR: {x: 14, y: 194, w: 572, h: 330}, inkT: 178, inkB: i => ({x: 14 + (i % 3) * 192, y: 540 + Math.floor(i / 3) * 58, w: 186, h: 50}), inkS: 724,
            eyeR: {x: 14, y: 218, w: 572, h: 330}, eyeB: i => ({x: 14 + (i % 3) * 192, y: 560 + Math.floor(i / 3) * 58, w: 186, h: 50}), bar: {x: 40, y: 742, w: 520}, dots: {x: 40, y: 868, w: 520}, eyeGo: {x: 14, y: 972, w: 380, h: 56}, eyeNew: {x: 404, y: 972, w: 182, h: 56},
            sR: {x: 14, y: 232, w: 572, h: 322}, sT: i => ({x: 14 + i * 192, y: 566, w: 186, h: 50}), sX: i => ({x: 14 + (i % 2) * 289, y: 624 + Math.floor(i / 2) * 58, w: 283, h: 50}), sH: i => ({x: 14, y: 744 + i * 58, w: 572, h: 50}), sGo: {x: 14, y: 972, w: 380, h: 56}, sNew: {x: 404, y: 972, w: 182, h: 56},
        } : {
            ask: {x: 34, y: 100, w: 750}, typeR: {x: 34, y: 124, w: 750, h: 496}, typeB: i => ({x: 32 + i * 151, y: 646, w: 145, h: 46}), qB: i => ({x: X + i * 67.6, y: 82, w: 62, h: 42}), tab: {x: X, y: 190, w: RW, rows: 12, lh: 24}, go: {x: X, y: 540, w: RW, h: 48}, again: {x: X, y: 600, w: RW, h: 42},
            fixB: i => ({x: 32 + i * 189, y: 80, w: 183, h: 42}), fixR: {x: 40, y: 170, w: 738, h: 430}, fixT: 154, ctl: 668, ctlX: 230, ctlW: 520,
            inkR: {x: 34, y: 120, w: 750, h: 430}, inkT: 98, inkB: i => ({x: 32 + (i % 5) * 151, y: 574 + Math.floor(i / 5) * 58, w: 145, h: 48}), inkS: 0,
            eyeR: {x: 40, y: 150, w: 738, h: 330}, eyeB: i => ({x: 32 + i * 151, y: 80, w: 145, h: 42}), bar: {x: 60, y: 548, w: 690}, dots: {x: 60, y: 640, w: 690}, eyeGo: {x: X, y: 590, w: 210, h: 46}, eyeNew: {x: X + 218, y: 590, w: RW - 218, h: 46},
            sR: {x: 32, y: 84, w: 754, h: 376}, sT: i => ({x: 32 + i * 127, y: 474, w: 121, h: 42}), sX: i => ({x: 414 + i * 94, y: 474, w: 90, h: 42}), sH: i => ({x: 32, y: 526 + i * 57, w: 754, h: 50}), sGo: {x: X, y: 590, w: 206, h: 46}, sNew: {x: X + 214, y: 590, w: RW - 214, h: 46},
        };
        const plot = r => ({x: r.x + (small ? 66 : 58), y: r.y + 34, w: r.w - (small ? 76 : 76), h: r.h - 34 - F * 2});
        /** Hazır infoqrafika: həm səhnədə, həm sərgi şəklində eyni rəsm. */
        function paintStory(g, r) {
            const s = story(), d = st.draft; panel(g, r); D.fitText(g, s.heads[d.head], r.x + 18, r.y + 34, r.w - 36, {weight: 800, size: small ? 25 : 24});
            const ord = M.storyOrder(st.story, d), a = {x: r.x + (d.labels && d.zero ? 24 : small ? 66 : 62), y: r.y + (small ? 82 : 90), w: 0, h: r.h - (small ? 158 : 160)}; a.w = r.x + r.w - 20 - a.x; const base = d.zero ? 0 : s.base, o = {base, order: ord, labels: d.labels, ticks: !(d.labels && d.zero)};
            const out = d.type === "pie" ? D.pie(g, {x: r.x + 20, y: r.y + 56, w: r.w - 40, h: r.h - (small ? 96 : 100)}, s.names, s.values, {hero: d.hero < 0 ? null : d.hero, labels: d.labels, order: ord, unit: s.unit === "%" ? " %" : ""}) : d.type === "line" ? D.lines(g, a, s.names, s.values, {...o, hero: d.hero}) : D.bars(g, a, s.names, s.values, {...o, color: i => (d.hero < 0 ? BLUE : i === d.hero ? ACCENT : GRAY)});
            if (d.type !== "pie") D.text(g, s.unit, r.x + 18, r.y + (small ? 62 : 62), {color: MUTED, weight: 550}); if (d.note) D.text(g, "Mənbə: məşq cədvəli, rəqəmlər şərtidir", r.x + 18, r.y + r.h - 10, {color: MUTED, weight: 550, size: small ? 20 : 15}); return out;
        }
        function picture() { const c = offscreen(1600, 1000), g = c.getContext("2d"); g.scale(2, 2); g.fillStyle = PAPER; g.fillRect(0, 0, 800, 500); paintStory(g, {x: 16, y: 16, w: 768, h: 468}); return c; }
        const V = {
            type(g) {
                const Q = q(), r = P.typeR, done = st.pick.right.includes(st.q); if (small) panel(g, r); D.fitText(g, `${Q.goal}: ${Q.ask}`, P.ask.x, P.ask.y, P.ask.w, {size: small ? 24 : 22, weight: 700}); if (small) D.text(g, done ? "Cavab tapılıb" : said ? "Bu növ uyğun deyil" : `Hansı növ cavab verir? Cədvəldə ${Q.values.length} sətir var`, P.ask.x, 270, {color: done ? OK : said ? ACCENT : MUTED}); D.question(g, {x: r.x + 6, y: r.y + 8, w: r.w - 12, h: r.h - 12}, Q, st.type);
                const T = P.tab, n = Q.values.length, cols = small ? 2 : 1, rows = small ? 5 : Math.min(n, 12), w = T.w / cols; for (let c = 0; c < cols && c * rows < n; c++) { const x = T.x + c * w + (c ? 14 : 0), cw = w - (cols > 1 ? 14 : 0); D.text(g, Q.cols[0], x, T.y, {color: MUTED}); D.text(g, Q.cols[1], x + cw, T.y, {color: MUTED, align: "right"}); D.line(g, x, T.y + 8, x + cw, T.y + 8, "rgba(31,42,55,.3)"); for (let i = 0; i < rows && c * rows + i < n; i++) { const j = c * rows + i, y = T.y + (i + 1) * T.lh + (small ? 0 : 4); D.text(g, Q.names[j], x, y); D.text(g, fmt(Q.values[j]), x + cw, y, {align: "right", weight: 700}); } }
                const rest = n - rows * cols; if (small) return; ui.label(g, `Cədvəl${rest > 0 ? `, daha ${rest} sətir var` : ""}`, X, 160); ui.para(g, done ? "Bu suala cavab tapılıb." : said || "Hər növü sınayın: qrafik suala bir baxışda cavab verməlidir.", X, 508, RW, {size: 16, color: done ? OK : said ? ACCENT : MUTED, lh: 1.15}); ui.label(g, `Tapıldı ${st.pick.right.length}/5`, X, 676); ui.label(g, `səhv ${st.pick.slips}, ən çoxu ${M.SLIPS}`, X + RW, 676, {align: "right", color: st.pick.slips > M.SLIPS ? ACCENT : INK});
            },
            fix(g) {
                const r = P.fixR, k = st.fix, title = {axis: M.AXIS, order: M.ORDER, pie: M.PIE, icon: M.ICON}[k].title; if (small) panel(g, {x: 12, y: 262, w: 576, h: 392}); D.text(g, title, r.x + 6, P.fixT, {weight: 700, size: small ? 23 : 20}); const a = plot(r);
                if (k === "axis") { D.bars(g, a, M.AXIS.names, M.AXIS.values, {base: anim.base, top: M.AXIS.top, labels: true}); if (anim.base > 0) { g.strokeStyle = ACCENT; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 5; i++) g.lineTo(a.x + (i % 2 ? 9 : -9), a.y + a.h - 6 - i * 7); g.stroke(); } }
                else if (k === "order") { D.bars(g, a, M.ORDER.names, M.ORDER.values, {order: st.seq, labels: true, skip: drag ? drag.k : -1, color: i => (st.seq.indexOf(i) === i ? BLUE : "#d98a2b")}); zones = []; }
                else if (k === "pie") D.pie3d(g, r, anim.tilt); else D.icons(g, r, st.icon);
                if (k === "axis") ctl(g, "Oxun başı", fmt(st.base, 0)); if (k === "pie") ctl(g, "Əyilmə", `${fmt(st.tilt, 0)}°`); if (k === "order") D.text(g, "Sütunu tutub yerinə sürüşdürün", L.x + L.w / 2, P.ctl - 6, {align: "center", color: MUTED});
                const y = small ? P.lieY : R.y, x = small ? 24 : X, w = small ? 552 : RW, e = M.fixEffects(k, st), v = M.fixLie(k, st), ok = M.fixOk(k, st), mx = Math.max(...e.map(Math.abs)); if (small) panel(g, {x: 12, y, w: 576, h: 278});
                D.text(g, "Yalan əmsalı", x, y + 36, {weight: 700}); D.text(g, num(v), x + w, y + (small ? 46 : 46), {align: "right", weight: 800, size: small ? 44 : 40, color: ok ? OK : ACCENT}); D.text(g, "dürüst: 0,95–1,05", x, y + (small ? 66 : 60), {color: MUTED});
                [["Qrafikdə", e[0], ok ? OK : ACCENT], ["Datada", e[1], BLUE]].forEach(([t, val, c], i) => { const yy = y + (small ? 84 : 86) + i * (small ? 40 : 40); D.text(g, t, x, yy + F); const bx = x + (small ? 112 : 84), bw = w - (small ? 218 : 160); g.fillStyle = "rgba(31,42,55,.07)"; g.fillRect(bx, yy + 1, bw, F + 6); g.fillStyle = c; g.fillRect(bx, yy + 1, Math.max(3, (bw * Math.abs(val)) / mx), F + 6); D.text(g, signed(val), x + w, yy + F, {align: "right", weight: 700}); });
                if (small) { ui.para(g, ok ? "Qrafikin dediyi ilə datanın dediyi eynidir." : FIX_TEXT[k], x, y + 192, w, {lh: 1.18}); return; }
                let yy = ui.para(g, FIX_TEXT[k], X, R.y + 200, RW, {size: 16}); if (v < 0) yy = ui.para(g, "Mənfi əmsal: qrafik istiqaməti tərsinə göstərir.", X, yy + 6, RW, {size: 16, color: ACCENT}); ui.label(g, "Dörd qrafik", X, 440); checks(g, X, 472, RW, Object.entries(M.FIXES).map(([id, t]) => [t, M.fixOk(id, st), num(M.fixLie(id, st))])); ui.para(g, "Əmsal = qrafikdəki effekt / datadakı effekt. Effekt ilk qiymətdən son qiymətə nisbi dəyişmədir (Edvard Tafti).", X, 620, RW, {size: 16});
            },
            ink(g) {
                const o = st.ink, r = P.inkR, c = M.inkChecks(o); D.fitText(g, `${M.INK.title}. Xəbər: ${M.INK.message.toLowerCase()}`, r.x + 4, P.inkT, r.w - 8, {weight: 700, size: small ? 22 : 19});
                g.fillStyle = o.back ? "#dfe6c9" : "#fff"; g.fillRect(r.x, r.y, r.w, r.h); if (o.frame) { g.strokeStyle = "#5b6470"; g.lineWidth = 8; g.strokeRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8); }
                const lg = o.legend ? (small ? 134 : 150) : 0, a = {x: r.x + (small ? 70 : 66), y: r.y + 40, w: r.w - 90 - lg, h: r.h - 40 - F * 2.4}, col = i => (o.rainbow ? SERIES[i] : i === o.hero ? ACCENT : o.hero < 0 ? BLUE : GRAY);
                if (o.grid && !o.axis) { const s = 100; for (let v = s; v <= 380; v += s) D.line(g, a.x, a.y + a.h - (v / 380) * a.h, a.x + a.w, a.y + a.h - (v / 380) * a.h, "#7d8792", 3); } zones = D.bars(g, a, M.INK.names, M.INK.values, {top: 380, ticks: o.axis, heavy: o.grid, shade: o.shade, labels: o.labels, showNames: o.names, color: col});
                if (o.legend) M.INK.names.forEach((n, i) => { const x = r.x + r.w - lg - 4, y = a.y + 16 + i * F * 1.7; g.fillStyle = col(i); g.fillRect(x, y - F * 0.75, F * 0.8, F * 0.8); D.fitText(g, n, x + F * 1.1, y, lg - F * 1.1 - 10); });
                const s = M.inkShare(o), cx = small ? 104 : R.x + R.w / 2, cy = small ? P.inkS + 100 : R.y + 116, q0 = small ? 74 : 78; for (const [f, cc] of [[1, "#e4e0d5"], [s, s >= M.INK_GOAL ? OK : ACCENT]]) { g.beginPath(); g.arc(cx, cy, q0, -Math.PI / 2, -Math.PI / 2 + f * 6.2832); g.lineWidth = 18; g.strokeStyle = cc; g.stroke(); } D.text(g, pct(s), cx, cy + 10, {align: "center", weight: 800, size: 32}); if (small) D.text(g, "data payı", cx, cy + 112, {align: "center"}); else D.text(g, "datanı göstərən mürəkkəb", cx, cy + 116, {align: "center"});
                const list = [["Data payı ən azı 90 %", c.share], ["Rəqəm sütunun üstündədir", o.labels], ["Hər sütunun adı var", o.names], ["Yalnız qəhvə vurğulanıb", c.hero]]; if (small) { checks(g, 200, P.inkS + 52, 386, list, 44); D.text(g, "Vurğu üçün sütuna toxunun", 200, P.inkS + 236, {color: MUTED}); if (!c.value || !c.who) D.text(g, "Diqqət: indi qrafiki oxumaq olmur", 24, P.inkS + 290, {color: ACCENT}); return; }
                const y = checks(g, X, R.y + 282, RW, list); ui.para(g, !c.value || !c.who ? "Diqqət: indi qrafiki oxumaq olmur, ya ad, ya rəqəm çatmır." : "Hər cizgi üçün soruşun: onu silsəm, oxucu nə itirir? Heç nə itirmirsə, silin.", X, y + 16, RW, {size: 16, color: !c.value || !c.who ? ACCENT : MUTED}); ui.para(g, "Data payı = datanı göstərən mürəkkəb / bütün mürəkkəb. Tam 100 % məqsəd deyil: ad və ox bəzən lazımdır. 90 % bu tapşırığın şərtidir.", X, y + 110, RW, {size: 16});
            },
            eye(g) {
                const r = P.eyeR, k = code(), t = truth(), shown = st.guess[k] != null; if (small) { panel(g, r); D.fitText(g, "A böyük B-nin neçə faizidir?", 22, 190, 556, {weight: 700, size: 25}); } else D.text(g, "A böyük B-nin neçə faizidir?", r.x, 146, {weight: 700, size: 19}); D.pair(g, {x: r.x + 8, y: r.y + 12, w: r.w - 16, h: r.h - 20}, k, t.truth, t.swap);
                const b = P.bar; D.text(g, shown ? "Sizin cavab" : "Təxmininiz", b.x - 12, b.y - 28, {weight: 700}); D.text(g, `${fmt(shown ? st.guess[k] : st.bar, 0)} %`, b.x + b.w + 14, b.y - 28, {align: "right", weight: 800, color: ACCENT});
                const d = P.dots, px = v => d.x + (v / 100) * d.w; D.line(g, d.x, d.y, d.x + d.w, d.y, "rgba(31,42,55,.45)", 1.5); for (let v = 0; v <= 100; v += 25) { D.line(g, px(v), d.y, px(v), d.y + 7, "rgba(31,42,55,.45)"); D.text(g, v, px(v), d.y + 8 + F, {align: "center", color: MUTED}); }
                if (shown) { const sim = M.simulate(k, t.truth, st.round + 1), stack = {}; g.fillStyle = "rgba(45,106,159,.55)"; for (const v of sim) { const c = Math.round(v / 2); stack[c] = (stack[c] || 0) + 1; g.beginPath(); g.arc(px(c * 2), d.y - 7 - (stack[c] - 1) * (small ? 8 : 9) * fx.reveal, 4.5, 0, 6.283); g.fill(); } D.line(g, px(t.truth), d.y - 66, px(t.truth), d.y + 7, OK, 4); D.line(g, px(st.guess[k]), d.y - 66, px(st.guess[k]), d.y + 7, ACCENT, 4); } else D.text(g, "Cavabdan sonra 40 oxucunun təxmini görünəcək", d.x + d.w / 2, d.y - 22, {align: "center", color: MUTED, size: small ? 22 : 16});
                if (shown) { const y = d.y + (small ? 66 : 54), s = small ? 21 : 16; D.text(g, `həqiqət ${t.truth} %`, d.x - 12, y, {color: OK, weight: 700, size: s}); D.text(g, `siz ${st.guess[k]} %`, d.x + d.w * 0.5, y, {color: ACCENT, weight: 700, size: s, align: "center"}); D.text(g, "40 oxucu", d.x + d.w + 12, y, {color: BLUE, weight: 700, size: s, align: "right"}); }
                if (small) return; ui.label(g, "Orta səhv, bənd", X, R.y + 34); ui.label(g, "siz", X + RW - 90, R.y + 34, {align: "right", color: ACCENT}); ui.label(g, "40 oxucu", X + RW, R.y + 34, {align: "right", color: BLUE});
                M.CODE_KEYS.forEach((c, i) => { const y = R.y + 70 + i * 34, has = st.guess[c] != null; tick(g, X + 10, y - 6, has); D.text(g, M.CODES[c].name, X + 32, y); D.text(g, has ? fmt(Math.abs(st.guess[c] - truths[i].truth), 0) : "—", X + RW - 90, y, {align: "right", weight: 700}); D.text(g, has ? fmt(M.spreadOf(M.simulate(c, truths[i].truth, st.round + 1), truths[i].truth), 1) : "—", X + RW, y, {align: "right", weight: 700}); });
                ui.para(g, "Ümumi xətt üstündəki uzunluq ən dəqiq oxunur, bucaq və sahə daha pis, tündlük ən pis. Bu sıra Klivlend və Makgillin 1984-cü il təcrübələrinə uyğundur.", X, R.y + 266, RW, {size: 16}); ui.para(g, "Oxucular simulyasiyadır: səhvin ölçüsü şərtidir, sahənin kiçik duyulması Stivensin üstlü qanunu ilə verilib.", X, R.y + 390, RW, {size: 16});
            },
            story(g) {
                const s = story(), r = P.sR; if (small) { ui.para(g, s.ask, 22, 172, 556, {size: 22, lh: 1.18, color: INK}); } zones = paintStory(g, r);
                if (small) { D.text(g, last ? `Ödənən şərt: ${last.passed}/7` : "Vurğu üçün qrafikin hissəsinə toxunun", 22, 946, {color: last ? ACCENT : MUTED, weight: 700}); return; }
                ui.label(g, `Sifariş: ${s.name}`, X, R.y + 34, {size: 18}); let y = ui.para(g, s.ask, X, R.y + 64, RW, {size: 16, color: INK}); ui.label(g, last ? `Redaktorun rəyi: ${last.passed}/7` : "Redaktorun yoxladığı 7 şey", X, R.y + 176); y = checks(g, X, R.y + 210, RW, M.CHECKS.map(k => [STORY_NAMES[k], !!last?.ok[k]])); ui.para(g, "Vurğu üçün qrafikin hissəsinə toxunun.", X, y + 12, RW, {size: 16});
            },
        };
        function ctl(g, name, val) { D.text(g, name, small ? 28 : 40, small ? P.ctl - 28 : P.ctl + 6, {weight: 700}); D.text(g, val, small ? 574 : 222, small ? P.ctl - 28 : P.ctl + 6, {align: "right", weight: 800, color: ACCENT}); }
        stage.on("update", dt => { const k = Math.min(1, dt * 12); anim.base += (st.base - anim.base) * k; anim.tilt += (st.tilt - anim.tilt) * k; if (Math.abs(anim.base - st.base) < 0.3) anim.base = st.base; if (Math.abs(anim.tilt - st.tilt) < 0.1) anim.tilt = st.tilt; });
        stage.on("background", g => { g.fillStyle = PAPER; g.fillRect(0, 0, stage.W, stage.H); if (dirty) refresh(); if (!small) { panel(g, L); panel(g, R); } V[st.view](g); });
        stage.on("overlay", g => { if (st.view !== "story" || fx.stamp <= 0) return; const left = 4 - (stage.time - fx.at); if (left <= 0) { fx.stamp = 0; return; } g.save(); g.translate(P.sR.x + P.sR.w / 2, P.sR.y + P.sR.h / 2); g.rotate(-0.14); g.scale(2 - fx.stamp, 2 - fx.stamp); g.globalAlpha = Math.min(1, fx.stamp, left); g.fillStyle = "rgba(251,248,241,.94)"; draw.roundRect(g, -170, -44, 340, 88, 14); g.fill(); g.strokeStyle = OK; g.lineWidth = 6; g.stroke(); g.textBaseline = "middle"; g.font = ui.font(38, 800); g.fillStyle = OK; g.textAlign = "center"; g.fillText("Çapa getdi", 0, 2); g.restore(); });

        // ── idarələr (kətan) ──
        ui.tabs(VIEWS, () => st.view, setView);
        M.QUESTIONS.forEach((_, i) => ui.button(P.qB(i), () => `${i + 1}${st.pick.right.includes(i) ? " ✓" : ""}`, () => { st.q = i; said = ""; touch(); }, {visible: is("type"), active: () => st.q === i}));
        Object.entries(M.TYPES).forEach(([k, t], i) => ui.button(P.typeB(i), t, () => { st.type = k; said = ""; touch(); }, {visible: is("type"), active: () => st.type === k}));
        ui.button(P.go, () => `${M.TYPES[st.type]}: təsdiqlə`, choose, {kind: "primary", visible: is("type")}); ui.button(P.again, "Yenidən", again, {visible: is("type")});
        Object.entries(M.FIXES).forEach(([k, t], i) => ui.button(P.fixB(i), () => t + (M.fixOk(k, st) ? " ✓" : ""), () => { st.fix = k; touch(); }, {visible: is("fix"), active: () => st.fix === k}));
        ui.slider({visible: fixIs("axis"), x: small ? P.ctlX : 250, y: P.ctl, w: P.ctlW, get: () => st.base / M.AXIS.max, set: v => { st.base = Math.round((v * M.AXIS.max) / 10) * 10; touch(); }}); ui.slider({visible: fixIs("pie"), x: small ? P.ctlX : 250, y: P.ctl, w: P.ctlW, get: () => st.tilt / 70, set: v => { st.tilt = Math.round(v * 70); touch(); }});
        Object.entries(M.ICON_MODES).forEach(([k, o], i) => ui.button(small ? {x: 14 + i * 192, y: P.ctl - 48, w: 186, h: 52} : {x: 40 + i * 248, y: P.ctl - 24, w: 240, h: 46}, o.name, () => { st.icon = k; touch(); }, {visible: fixIs("icon"), active: () => st.icon === k}));
        const slot = p => { const a = plot(P.fixR); return M.clamp(Math.floor(((p.x - a.x) / a.w) * 6), 0, 5); };
        stage.add({z: 600, cursor: "grab", hit: p => fixIs("order")() && inside(plot(P.fixR), p, 10), onPointerDown(p0) { drag = {k: slot(p0)}; sound?.play("tick"); return {move(p) { const k = slot(p); if (k === drag.k) return; const [v] = st.seq.splice(drag.k, 1); st.seq.splice(k, 0, v); drag.k = k; sound?.play("tick", {volume: 0.4}); touch(); }, up() { drag = null; touch(); if (M.orderOk(st.seq)) sound?.play("ding", {volume: 0.6}); }}; }});
        Object.entries(M.PARTS).forEach(([k, o], i) => ui.button(P.inkB(i), o.name, () => setInk(k), {visible: is("ink"), active: () => st.ink[k]}));
        const zoneAt = p => zones.find(z => (z.hit ? z.hit(p) : inside(z, p))); stage.add({z: 400, hit: p => (st.view === "ink" || st.view === "story") && !!zoneAt(p), onClick(p) { const z = zoneAt(p); if (!z) return; sound?.play("tick"); if (st.view === "ink") { st.ink.hero = st.ink.hero === z.i ? -1 : z.i; touch(); if (st.ink.rainbow) ctx.toast("Alabəzək rənglər açıqdır, ona görə vurğu görünmür."); } else edit("hero", st.draft.hero === z.i ? -1 : z.i); }});
        M.CODE_KEYS.forEach((k, i) => ui.button(P.eyeB(i), () => M.CODES[k].name + (st.guess[k] != null ? " ✓" : ""), () => { st.code = i; st.bar = 50; touch(); }, {visible: is("eye"), active: () => st.code === i}));
        ui.slider({visible: () => st.view === "eye" && st.guess[code()] == null, ...P.bar, get: () => st.bar / 100, set: v => { st.bar = Math.max(1, Math.round(v * 100)); touch(); }}); ui.button(P.eyeGo, () => (st.guess[code()] == null ? "Cavab ver" : M.CODE_KEYS.every(k => st.guess[k] != null) ? "Yeni rəqəmlər" : "Növbəti üsul"), guess, {kind: "primary", visible: is("eye")}); ui.button(P.eyeNew, "Yeni tur", newRound, {visible: is("eye")});
        const storyFlags = [["zero", "Sıfırdan"], ["sorted", "Sırala"], ["labels", "Rəqəm"], ["note", "Mənbə"]];
        M.STORY_TYPES.forEach((k, i) => ui.button(P.sT(i), M.TYPES[k], () => edit("type", k), {visible: is("story"), active: () => st.draft.type === k})); storyFlags.forEach(([k, t], i) => ui.button(P.sX(i), t, () => edit(k, !st.draft[k]), {visible: is("story"), active: () => st.draft[k]})); [0, 1, 2].forEach(i => ui.button(P.sH(i), () => story().heads[i], () => edit("head", i), {visible: is("story"), active: () => st.draft.head === i}));
        ui.button(P.sGo, "Redaktora göstər", submit, {kind: "primary", visible: is("story")}); ui.button(P.sNew, "Başqa sifariş", () => setStory((st.story + 1) % M.STORIES.length), {visible: is("story")});

        // ── yan panel ──
        const c = {}, secs = {}, side = ctx.side, opts = o => Object.entries(o).map(([value, x]) => ({value, label: x.name || x}));
        const read = side.section("Ölçmələr").readouts([{id: "pick", label: "Növ seçimi"}, {id: "lie", label: "Yalan əmsalı", color: ACCENT}, {id: "shown", label: "Qrafikdə effekt"}, {id: "real", label: "Datada effekt"}, {id: "ink", label: "Data payı", color: OK}, {id: "story", label: "Buraxılış şərtləri"}, {id: "eye", label: "Gözün səhvi, bənd", wide: true}]);
        c.view = side.section("Görünüş").chips({options: VIEWS, value: st.view, onChange: setView});
        secs.type = side.section("Qrafikin növü"); c.q = secs.type.chips({label: "Sual", options: M.QUESTIONS.map((x, i) => ({value: i, label: `${i + 1}. ${x.goal}`, title: x.ask})), value: st.q, onChange: v => { st.q = v; said = ""; touch(); }}); const ask = secs.type.note(""); c.type = secs.type.chips({label: "Növ", options: opts(M.TYPES), value: st.type, onChange: v => { st.type = v; said = ""; touch(); }}); secs.type.button({label: "Bu növü təsdiqlə", kind: "primary", onClick: choose}); secs.type.button({label: "Yenidən", onClick: again});
        secs.fix = side.section("Yanıldıcı qrafik"); c.fix = secs.fix.chips({label: "Qrafik", options: opts(M.FIXES), value: st.fix, onChange: v => { st.fix = v; touch(); }}); c.base = secs.fix.slider({label: "Oxun başlanğıcı", min: 0, max: M.AXIS.max, step: 10, digits: 0, value: st.base, onInput: v => { st.fix = "axis"; st.base = v; touch(); }}); c.tilt = secs.fix.slider({label: "Dairənin əyilməsi", min: 0, max: 70, step: 1, digits: 0, unit: "°", value: st.tilt, onInput: v => { st.fix = "pie"; st.tilt = v; touch(); }}); c.icon = secs.fix.chips({label: "İkon necə böyüyür", options: opts(M.ICON_MODES), value: st.icon, onChange: v => { st.fix = "icon"; st.icon = v; touch(); }});
        const seqText = secs.fix.note(""), sr = secs.fix.row(); M.ORDER.names.forEach((n, i) => sr.button({label: `← ${n}`, title: `${n} ayını bir yer sola çək`, onClick: () => { const k = st.seq.indexOf(i); st.fix = "order"; if (k > 0) [st.seq[k - 1], st.seq[k]] = [st.seq[k], st.seq[k - 1]]; touch(); }}));
        secs.ink = side.section("Qrafikdə nə qalsın"); for (const [k, o] of Object.entries(M.PARTS)) c["i" + k] = secs.ink.toggle({label: o.name, value: st.ink[k], onChange: v => setInk(k, v)}); c.hero = secs.ink.chips({label: "Vurğu", options: [{value: -1, label: "Yoxdur"}, ...M.INK.names.map((n, i) => ({value: i, label: n}))], value: st.ink.hero, onChange: v => { st.ink.hero = v; touch(); }});
        secs.eye = side.section("Oxucunun gözü"); c.code = secs.eye.chips({label: "Göstərmə üsulu", options: M.CODE_KEYS.map((k, i) => ({value: i, label: M.CODES[k].name})), value: st.code, onChange: v => { st.code = v; st.bar = 50; touch(); }}); c.bar = secs.eye.slider({label: "Təxmininiz", min: 1, max: 100, step: 1, digits: 0, unit: "%", value: st.bar, onInput: v => { st.bar = v; touch(); }}); secs.eye.button({label: "Cavab ver", kind: "primary", onClick: () => (st.guess[code()] == null ? guess() : ctx.toast("Bu üsula cavab vermisiniz. Başqasını seçin."))}); secs.eye.button({label: "Yeni tur", onClick: newRound});
        secs.story = side.section("Buraxılış"); c.story = secs.story.chips({label: "Sifariş", options: M.STORIES.map((s, i) => ({value: i, label: s.name})), value: st.story, onChange: setStory}); c.stype = secs.story.chips({label: "Növ", options: M.STORY_TYPES.map(k => ({value: k, label: M.TYPES[k]})), value: st.draft.type, onChange: v => edit("type", v)}); for (const [k, t] of [["zero", "Ox sıfırdan başlasın"], ["sorted", "Böyükdən kiçiyə sırala"], ["labels", "Birbaşa rəqəm yaz"], ["note", "Mənbə qeydi"]]) c["d" + k] = secs.story.toggle({label: t, value: st.draft[k], onChange: v => edit(k, v)}); secs.story.button({label: "Redaktora göstər", kind: "primary", onClick: submit});
        side.section("Necə hesablanır").note("Yalan əmsalı = qrafikdəki effekt / datadakı effekt, effekt = (son − ilk) / ilk. Sütunda uzunluq, ikonda və dairədə görünən sahə, 3D dairədə yan divar da sayılır. Edvard Tafti 0,95–1,05 aralığını dürüst sayır. Data payında hissələrin sahəsi təxmini götürülüb. Bütün cədvəllər uydurmadır, rəqəmlər şərtidir.");
        const table = ctx.bottom.table({columns: ["Nə", "Seçim", "Nəticə"], max: 30, empty: "Hələ cavab yoxdur."}); table.load(sv.rows); const chart = ctx.bottom.chart({title: "Oxun başlanğıcı yalan əmsalını necə dəyişir", x: {label: "oxun başlanğıcı", min: 0, max: M.AXIS.max}, y: {label: "əmsal", min: 0, max: 12}, series: [{id: "l", color: ACCENT}]}); chart.set("l", Array.from({length: 48}, (_, i) => [i * 10, M.axisLie(i * 10)]));
        function sync() {
            c.view.set(st.view); c.q.set(st.q); ask.set(q().ask); c.type.set(st.type); c.fix.set(st.fix); c.base.set(st.base); c.tilt.set(st.tilt); c.icon.set(st.icon); seqText.set(`Ayların sırası: ${st.seq.map(i => M.ORDER.names[i]).join(", ")}`); for (const k of Object.keys(M.PARTS)) c["i" + k].set(st.ink[k]); c.hero.set(st.ink.hero); c.code.set(st.code); c.bar.set(st.bar); c.story.set(st.story); c.stype.set(st.draft.type); for (const k of ["zero", "sorted", "labels", "note"]) c["d" + k].set(st.draft[k]); chart.guides([{x: st.base}, {y: 1, color: OK}]);
        }
        refresh(); setView(st.view);
        return {
            save: () => ({...JSON.parse(JSON.stringify(st)), rows: table.rows()}), picture,
            reset() { Object.assign(st, M.START(), {view: "type"}); truths = M.readerRound(0); last = null; said = ""; user = false; fx.stamp = 0; table.clear(); setView("type"); },
            destroy() { unfit(); ctx.hint(""); },
        };
    },
};
