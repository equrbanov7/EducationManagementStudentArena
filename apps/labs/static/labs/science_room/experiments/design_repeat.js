// Dizayn · Parça və divar kağızı: bir plitədən fasiləsiz naxış. Kənardan keçən motiv o biri tərəfdə davam edir, təkrar
// növü zolaqlanmanı dəyişir, ikinci rəng yolu qurulur, rulon kəsilir və nəticə pərdədə, divarda, yastıqda görünür.
import * as M from "./design_repeat_model.js";
import {createPattern} from "./design_repeat_draw.js";
import {BLUE, GREEN, RED, createScene} from "./design_repeat_scene.js";
import {INK, MUTED, createUi, fitStage, inside, isNarrow, offscreen, savePng} from "./design_ui.js";

const VIEWS = [{value: "tile", label: "Plitə"}, {value: "bands", label: "Zolaq"}, {value: "ways", label: "Rəng yolu"}, {value: "roll", label: "Rulon"}, {value: "room", label: "Otaq"}];
const TYPE_LIST = Object.entries(M.TYPES).map(([value, label]) => ({value, label}));
const TIPS = {
    seam: "«Plitə» görünüşündə qırmızı xətt qalan yerdəki motivi seçib «Davam etdir» düyməsinə basın. Ən azı 3 motiv kənardan keçsin.",
    cover: "Motivləri böyüdün, kiçildin və ya sayını dəyişin: örtüm 25–45 % olsun.",
    bands: "«Zolaq» görünüşünə baxın: motivləri dolu zolaqdan boş zolağa çəkin. Ən azı 7 motiv lazımdır.",
    kinds: "Ən azı 3 müxtəlif motiv işlədin.", way: "«Rəng yolu» görünüşündə B rənglərini tamamlayın.",
    match: "Plitənin eni rulonun eninə tam sayda yerləşməlidir. «Rulon» görünüşündə eni dəyişin.",
    waste: "Plitənin hündürlüyünü elə seçin ki, 4 zolaq bir rulona sığsın.",
};

export default {
    id: "design_repeat", title: "Parça və divar kağızı",
    goal: "Bir plitədən fasiləsiz naxış qurun: tikişi itirin, zolaqlanmanı azaldın, rəng yolu yaradın və rulonu az itki ilə kəsin.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1040 : 720; },
    tasks: [
        {id: "seam", text: "Tikiş: kəsilmiş motivləri tapıb davam etdirin. Tikiş görünməsin və ən azı 3 motiv plitənin kənarından keçsin"},
        {id: "even", text: "Bərabər naxış: ən azı 7 motiv, örtüm 25–45 %, üfüqi və şaquli zolaqlanma 15 bənddən çox olmasın, tikiş görünməsin"},
        {id: "half-drop", text: "Yarım addım: elə plitə qurun ki, düz təkrarda üfüqi zolaq ən azı 20 bənd olsun, yarım addım isə onu 1,6 dəfə zəiflətsin (ən azı 4 motiv)"},
        {id: "colorway", text: "Rəng yolu B: fonun açıqlığı A-dan ən azı 40 fərqlənsin, hər motiv fondan ən azı 25 seçilsin, seçilmə sırası A-dakı kimi qalsın (ən azı 3 rəng)"},
        {id: "roll", text: "Rulon: divar kağızında qonşu zolaqların naxışı birləşsin, itki isə 10 %-dən çox olmasın"},
        {id: "order", text: "Sifariş: 7 şərtin hamısını bir naxışda ödəyib «Otaq» görünüşündə istehsala təhvil verin"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, unfit = fitStage(stage);
        const A = small ? {x: 10, y: 148, w: 580, h: 500} : {x: 16, y: 68, w: 780, h: 638}, C = small ? {x: 10, y: 658, w: 580, h: 374} : {x: 810, y: 68, w: 374, h: 638}, X = C.x + 16, IW = C.w - 32;
        const st = M.restore(ctx.saved), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, pat = createPattern(st), S = createScene(ctx, ui, pat, st, A);
        const own = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
        const v = {view: VIEWS.some(o => o.value === sv.view) ? sv.view : "tile", tool: "flower", ink: 1, sel: -1, slot: 0, job: own(M.JOBS, sv.job) ? sv.job : "paper"};
        const fx = {eye: 1, cut: 1, stamp: 0}, parts = kit.fx.createParticles({z: 950}); stage.add(parts);
        let r = M.inspect(st), all = {}, gap = {d: 0}, dirty = true, user = false, live = null, undo = [], fresh = !ctx.saved, drag = false;
        const is = (...m) => () => m.includes(v.view), cur = () => st.els[v.sel] || null, job = () => M.JOBS[v.job], cutNow = () => (v.job === "paper" ? r.job : M.cut(st, job()));

        // ── vəziyyət ──
        const pack = () => JSON.stringify({type: st.type, w: st.w, h: st.h, wayB: st.wayB, els: st.els});
        function mark() { const p = pack(); if (undo.at(-1) !== p) undo.push(p); if (undo.length > 60) undo.shift(); }
        function touch(byUser = true) { pat.touch(); dirty = true; fx.stamp = 0; if (byUser) { user = true; ctx.changed(); } }
        const act = fn => { mark(); fn(); fresh = false; touch(); sync(); };
        function back() { let p = undo.pop(); if (p === pack()) p = undo.pop(); if (!p) return ctx.toast("Geri alınacaq addım yoxdur."); Object.assign(st, M.restore(JSON.parse(p))); v.sel = -1; touch(); sync(); }
        function measure() {
            r = M.inspect(st); gap = M.widestGap(st, r.ras);
            for (const t of Object.keys(M.TYPES)) all[t] = t === st.type ? r.bands : M.bands(M.raster({...st, type: t}), t);
        }
        function evaluate() { for (const id of M.solved(st, r)) ctx.complete?.(id); }
        function setView(k) { v.view = k; if (k === "roll") { fx.cut = 0; stage.tween(fx, {cut: 1}, 1.1, kit.ease.linear); } c.view.set(k); ctx.changed(); }
        function setType(t) { if (t !== st.type) act(() => { st.type = t; }); }
        function join() {
            const m = cur(); if (!m) return ctx.toast("Əvvəl plitədə bir motivə toxunun.", {kind: "warn"});
            if (!m.cut) return ctx.toast("Bu motiv kəsik deyil: kənardan keçsə, o biri tərəfdə özü davam edir.");
            act(() => { delete m.cut; }); sound?.play("ding", {volume: 0.6}); const T = S.tileRect(); parts.emit({x: T.x + m.x * T.w, y: T.y + m.y * T.h, count: 16, speed: 130, spread: 6.3, life: 0.8, size: 4, color: "#4f8f6b"});
        }
        function wipe() { if (!cur()) return ctx.toast("Əvvəl plitədə bir motivə toxunun.", {kind: "warn"}); act(() => { st.els.splice(v.sel, 1); v.sel = -1; }); sound?.play("whoosh", {volume: 0.3}); }
        function setInk(i) { v.ink = i; if (cur()) act(() => { cur().c = i; }); }
        function setDye(i) { act(() => { st.wayB[v.slot] = i; }); }
        function submit() {
            measure(); evaluate(); const bad = M.CHECKS.find(k => !r.ok[k]);
            if (bad) { sound?.play("error", {volume: 0.6}); return ctx.toast(`Hələ ${M.CHECKS.filter(k => !r.ok[k]).length} şərt ödənmir. ${TIPS[bad]}`, {kind: "warn"}); }
            fx.stamp = 0.001; stage.tween(fx, {stamp: 1}, 0.45); sound?.play("thud"); setTimeout(() => sound?.play("ding"), 260); stage.shake(3, 0.2);
            for (const d of [1, 2, 3]) parts.emit({x: A.x + A.w * 0.62, y: A.y + A.h * 0.24, count: 24, kind: "shard", speed: 330, spread: 5.8, life: 1.6, size: 6, color: M.DYES[st.wayB[d]], gravity: 520, drag: 0.8});
            ctx.complete?.("order"); log(); ctx.toast("Naxış istehsala qəbul olundu. Otağın şəklini saxlaya bilərsiniz.", {kind: "ok"});
        }
        function log() { measure(); table.add([table.rows().length + 1, M.TYPES[st.type], `${fmt(st.w, 1)} × ${fmt(st.h, 1)}`, `${fmt(r.seam.pct, 0)} %`, `${fmt(r.cover, 0)} %`, `${fmt(r.bands.rows, 0)} / ${fmt(r.bands.cols, 0)}`, `${fmt(r.job.waste, 1)} %`, `${M.CHECKS.filter(k => r.ok[k]).length} / 7`]); ctx.changed(); }
        function exportPng() {
            const k = 2, w = 1000, h = 640, c2 = offscreen(w * k, h * k), g = c2.getContext("2d"); g.scale(k, k);
            if (v.view === "room") S.room(g, r, r.job, 0.8, 0, {x: 0, y: 0, w, h}); else { const half = w / 2, q = half / (st.w * 3); pat.fill(g, "a", {x: 0, y: 0, w: half, h}, 0, 0, q); pat.fill(g, "b", {x: half, y: 0, w: half, h}, half, 0, q); }
            savePng(c2, v.view === "room" ? "otaq.png" : "naxis.png", ctx);
        }

        /** Yalnız naxışın özü (düyməsiz, panelsiz) — «Sərgiyə göndər» üçün. */
        function picture() { const w = 1600, h = 1200, c2 = offscreen(w, h), k = Math.max(w / (st.w * 4), h / (st.h * 2.5)); pat.fill(c2.getContext("2d"), "a", {x: 0, y: 0, w, h}, 0, 0, k); return c2; }

        // ── səhnə ──
        stage.on("update", () => { if (!dirty) return; dirty = false; measure(); if (!drag) { if (user) evaluate(); user = false; panel(); } });
        stage.on("background", g => {
            const t = stage.time; S.background(g); S.sheet(g, C);
            if (v.view === "tile") { S.tile(g, r, {sel: v.sel, way: "a", seamShow: true, t}); drawLive(g); if (fresh) invite(g, t); cardTile(g); }
            else if (v.view === "bands") { S.field(g, r, "a", fx.eye); cardBands(g); }
            else if (v.view === "ways") { S.ways(g); cardWays(g); }
            else if (v.view === "roll") { const q = cutNow(); S.rolls(g, job(), q, "a", fx.cut); cardRoll(g, q); }
            else { S.room(g, r, r.job, t, fx.stamp); cardRoom(g); }
        });
        function invite(g, t) { const T = S.tileRect(), s = Math.sin(t * 3) * 4; S.note(g, "Qırmızı yerdəki motivə toxunun", T.x + T.w / 2, A.y + 28 + s, {bg: "#fdf3d8"}); }
        function drawLive(g) { if (!live) return; const T = S.tileRect(); g.strokeStyle = M.DYES[M.WAY_A[v.ink]]; g.lineWidth = Math.max(4, T.u * 0.03); g.lineCap = g.lineJoin = "round"; g.beginPath(); live.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); }
        const big = (g, text, x, y, ok) => ui.label(g, text, x, y, {size: small ? 34 : 36, weight: 850, color: ok ? GREEN : RED});
        const cap = (g, text, y) => ui.label(g, text, X, y, {size: small ? 22 : 16, weight: 800});

        const toolR = i => (small ? {x: X + i * 92, y: 670, w: 86, h: 64} : {x: X + (i % 3) * 116, y: 110 + Math.floor(i / 3) * 68, w: 110, h: 62});
        const inkR = i => (small ? {x: X + i * 66, y: 742, w: 60, h: 52} : {x: X + i * 87, y: 250, w: 81, h: 42});
        function cardTile(g) {
            const m = cur(), sm = r.seam.pct <= M.GOAL.seam;
            if (!small) {
                cap(g, "Motiv: seçin, sonra boş yerə toxunun", 98); cap(g, "Təkrar növü", 412);
                ui.label(g, m ? `${M.kindName(m.k)}, ${fmt(m.s * M.unit(st), 0)} sm${m.cut ? ", kəsikdir" : ""}` : "Motiv seçilməyib", X, 326, {size: 15.5, color: m?.cut ? RED : MUTED});
                big(g, `${fmt(r.seam.pct, 0)} %`, X, 520, sm); ui.label(g, sm ? "tikiş görünmür" : "kənarın bu qədəri", X + 112, 504, {size: 15.5}); ui.label(g, sm ? "naxış fasiləsizdir" : "uyğun gəlmir", X + 112, 524, {size: 15.5});
                ui.label(g, `Kənardan keçən motiv: ${r.cross}`, X, 556, {size: 15.5, color: r.cross >= 3 ? GREEN : INK});
                ui.para(g, sm ? "Motiv sağ kənardan çıxanda sol kənardan girir. Yarım addımda isə yarım plitə aşağıdan və ya yuxarıdan girir. Motivi kənara çəkib baxın." : "Qırmızı xətt: motiv kənarda kəsilib, qonşu plitədə davamı yoxdur. Motivi seçib «Davam etdir» düyməsinə basın.", X, 586, IW, {size: 15.5});
                return;
            }
            ui.label(g, `Tikiş ${fmt(r.seam.pct, 0)} %`, X, 902, {size: 32, weight: 850, color: sm ? GREEN : RED}); ui.label(g, `Kənardan keçən: ${r.cross}`, X + IW, 900, {size: 22, align: "right"});
            ui.para(g, m?.cut ? "Bu motiv kəsikdir. «Davam etdir» düyməsinə basın." : m ? `${M.kindName(m.k)}: çəkin, mavi nöqtə ilə böyüdüb döndərin.` : "Motivə toxunub seçin. Yenisi üçün yuxarıdan motiv seçib boş yerə toxunun.", X, 940, IW, {size: 22});
        }
        function cardBands(g) {
            const y0 = small ? 742 : 210, h = small ? 52 : 74; cap(g, small ? "" : "Zolaqlanma, faiz bəndi", y0 - 42);
            TYPE_LIST.forEach((t, i) => {
                const b = all[t.value] || r.bands, y = y0 + i * h, on = st.type === t.value, bx = small ? X + 172 : X + 74, bw = small ? IW - 222 : IW - 112;
                if (on) { g.fillStyle = "#efe6d3"; kit.draw.roundRect(g, X - 8, y - (small ? 6 : 24), IW + 16, small ? 50 : 70, 8); g.fill(); }
                ui.label(g, t.label, X, small ? y + 27 : y - 5, {size: small ? 21 : 15.5, weight: 800});
                [["üfüqi", b.rows], ["şaquli", b.cols]].forEach(([n, q], j) => {
                    const yy = small ? y + j * 20 : y + 4 + j * 19; if (!small) ui.label(g, n, X, yy + 12, {size: 15, color: MUTED, weight: 600});
                    g.fillStyle = "#e3dbc9"; g.fillRect(bx, yy, bw, 14); g.fillStyle = q > M.GOAL.band ? "#c2452d" : "#3f8a6b"; g.fillRect(bx, yy, (bw * Math.min(q, 60)) / 60, 14); ui.label(g, fmt(q, 0), X + IW, yy + (small ? 16 : 13), {size: small ? 20 : 15, align: "right"});
                });
                const lx = bx + (bw * M.GOAL.band) / 60; g.strokeStyle = INK; g.lineWidth = 1.5; S.line(g, lx, y - 1, lx, y + 38);
            });
            if (small) { ui.label(g, `Örtüm ${fmt(r.cover, 0)} %, ən böyük boş dairə ${fmt(gap.d, 0)} sm`, X, 928, {size: 22}); ui.para(g, "Hər sətirdə yuxarıdakı zolaq üfüqi, aşağıdakı şaquli zolaqlanmadır. Xətt 15 bənddir.", X, 960, IW, {size: 21}); return; }
            ui.label(g, `Örtüm ${fmt(r.cover, 0)} %`, X, 456, {size: 26, weight: 850, color: r.ok.cover ? GREEN : RED}); ui.label(g, `Ən böyük boş dairə ${fmt(gap.d, 0)} sm`, X, 484, {size: 15.5});
            const y = ui.para(g, "Ən dolu zolaqla ən boş zolağın örtüm fərqi böyük olanda göz motivləri yox, zolaqları görür. Kənardakı əyrilər hər zolağın dolğunluğudur.", X, 516, IW, {size: 15.5});
            ui.para(g, "Yarım addım üfüqi zolağı, kərpic təkrarı isə şaquli zolağı zəiflədir.", X, y + 10, IW, {size: 15.5});
        }
        const slotR = i => (small ? {x: X + i * 111, y: 670, w: 105, h: 52} : {x: X + i * 69, y: 112, w: 64, h: 52}), dyeR = i => (small ? {x: X + (i % 7) * 79, y: 730 + Math.floor(i / 7) * 56, w: 74, h: 50} : {x: X + (i % 7) * 49, y: 206 + Math.floor(i / 7) * 48, w: 45, h: 43});
        function cardWays(g) {
            const q = r.way, x2 = X + IW / 2 + 8;
            if (!small) { cap(g, "B yolunun rəngləri: yeri seçin", 98); cap(g, `Boya: ${M.DYE_NAMES[st.wayB[v.slot]]}`, 194); ui.label(g, "Fondan seçilmə, A", X, 332, {size: 15.5, weight: 800}); ui.label(g, "B", x2, 332, {size: 15.5, weight: 800}); }
            S.tones(g, small ? {x: X, y: 850, w: IW, h: 104} : {x: X, y: 342, w: IW, h: 116}, q);
            const rows = [[q.ground >= M.GOAL.ground, `Fon fərqi ${fmt(q.ground, 0)}`], [!q.weak.length, q.weak.length ? "Zəif seçilən rəng var" : "Hamısı seçilir"], [q.order, q.order ? "Seçilmə sırası qalıb" : "Seçilmə sırası pozulub"]];
            if (small) { rows.forEach(([ok, s], i) => ui.label(g, `${ok ? "✓" : "✗"} ${s}`, i % 2 ? X + 290 : X, 984 + Math.floor(i / 2) * 32, {size: 21, color: ok ? GREEN : RED})); return; }
            rows.forEach(([ok, s], i) => ui.label(g, `${ok ? "✓" : "✗"} ${s}`, X, 490 + i * 25, {size: 16, color: ok ? GREEN : RED}));
            ui.para(g, "Zolaq rəngin fondan açıqlıq (L*) fərqidir, qırıq xətt 25-dir. Sıra qalanda naxış yeni rənglərdə də eyni cür oxunur. Hədlər bu sifarişin şərtidir.", X, 578, IW, {size: 15.5});
        }
        function cardRoll(g, q) {
            const need = job(), good = q.ok && q.waste <= M.GOAL.waste, s = small ? 22 : 16;
            ui.label(g, `Plitənin eni ${fmt(st.w, 1)} sm`, X, small ? 754 : 178, {size: s, weight: 800}); ui.label(g, `Hündürlüyü ${fmt(st.h, 1)} sm`, X, small ? 804 : 248, {size: s, weight: 800});
            const y = small ? 918 : 408; ui.label(g, `İtki ${fmt(q.waste, 1)} %`, X, y, {size: small ? 30 : 34, weight: 850, color: good ? GREEN : RED});
            const w1 = `Rulonun eninə ${fmt(q.n, 2)} plitə düşür: ${q.ok ? "naxış birləşir" : "naxış birləşmir"}`; ui.para(g, w1, small ? X : X, y + (small ? 34 : 30), IW, {size: small ? 21 : 15.5, color: q.ok ? GREEN : RED, weight: 700});
            const w2 = q.ok && q.shift ? `Hər növbəti ${need.piece} ${fmt(q.shift, 1)} sm sürüşür.` : q.ok ? "Zolaqlar eyni yerdən başlayır." : "Eni elə seçin ki, tam say alınsın.";
            if (small) { ui.para(g, w2, X, y + 66, IW, {size: 21}); return; }
            const y2 = ui.para(g, w2, X, y + 74, IW, {size: 15.5}); ui.para(g, `Bir ${need.piece} ${fmt(q.need, 0)} sm-dir (${fmt(need.trim, 0)} sm ehtiyatla), naxış isə ${fmt(q.period, 1)} sm-dən bir təkrarlanır. Növbəti ${need.piece} naxışın eyni yerindən başlamalıdır, ona görə arada kəsik qalır. Rulon bitəndə sonda qalan hissə də itkidir.`, X, y2 + 10, IW, {size: 15.5});
        }
        function cardRoom(g) {
            const h = small ? 38 : 58, y0 = small ? 694 : 104, w = r.way;
            const rows = [["seam", "Tikiş görünmür, 3 motiv keçir", `${fmt(r.seam.pct, 0)} %, ${r.cross} motiv`], ["cover", "Örtüm 25–45 %", `${fmt(r.cover, 0)} %`], ["bands", "Zolaqlanma ≤ 15, 7 motiv", `${fmt(r.bands.max, 0)} bənd, ${st.els.length} motiv`], ["kinds", "Ən azı 3 növ motiv", `${r.kinds} növ`], ["way", "Rəng yolu B hazırdır", w.ok ? "hazırdır" : "tamamlanmayıb"], ["match", "Divarda naxış birləşir", `${fmt(r.job.n, 2)} plitə`], ["waste", "Divar kağızında itki ≤ 10 %", `${fmt(r.job.waste, 1)} %`]];
            rows.forEach(([k, text, val], i) => { const y = y0 + i * h, ok = r.ok[k]; ui.label(g, ok ? "✓" : "✗", X, y, {size: small ? 24 : 20, weight: 850, color: ok ? GREEN : RED}); ui.label(g, text, X + 28, y, {size: small ? 21 : 16}); if (small) ui.label(g, k === "way" ? (ok ? "hə" : "yox") : val.split(", ")[0], X + IW, y, {size: 21, align: "right", color: ok ? GREEN : RED}); else ui.label(g, val, X + 28, y + 21, {size: 15, color: ok ? GREEN : RED, weight: 600}); });
            if (!small) ui.para(g, "Divar və sağ yastıq A, pərdə və sol yastıq B rəngindədir.", X, 532, IW, {size: 15.5});
        }

        // ── motivlərlə iş ──
        const toTile = p => { const T = S.tileRect(); return {x: (p.x - T.x) / T.w, y: (p.y - T.y) / T.h}; };
        stage.add({z: 100, cursor: "grab", hit: p => v.view === "tile" && inside(A, p), onPointerDown(p0) {
            const q = toTile(p0), T = S.tileRect();
            if (v.tool === "pen") {
                live = [p0]; return {move(p) { const l = live.at(-1); if (Math.hypot(p.x - l.x, p.y - l.y) > 5 && inside(A, p)) live.push(p); }, up() {
                    const line = live; live = null; const e = line.length > 2 && M.normalizePen(line.map(p => { const a = toTile(p); return [a.x * T.w / T.u, a.y * T.h / T.u]; })); if (!e) return pick(q);
                    const [x, y] = M.home(st.type, e.x * T.u / T.w, e.y * T.u / T.h); add({k: "pen", p: e.p, x, y, s: e.s, r: 0, c: v.ink});
                }};
            }
            let made = false; if (!pick(q)) { if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) return null; if (!add({k: v.tool, x: q.x, y: q.y, s: v.tool === "dot" ? 0.16 : 0.28, r: 0, c: v.ink})) return null; made = true; }
            const m = cur(), o = {x: m.x, y: m.y}; if (!made) mark(); drag = true; let moved = false;
            return {move(p) {
                if (Math.hypot(p.x - p0.x, p.y - p0.y) < 4 && !moved) return; moved = true; const x = o.x + (p.x - p0.x) / T.w, y = o.y + (p.y - p0.y) / T.h;
                if (m.cut) { m.x = M.clamp(x, 0, 1); m.y = M.clamp(y, 0, 1); } else { const was = [m.x, m.y]; [m.x, m.y] = M.home(st.type, x, y); if (Math.abs(was[0] - m.x) > 0.5 || Math.abs(was[1] - m.y) > 0.5) sound?.play("tick", {volume: 0.4}); }
                fresh = false; touch();
            }, up() { drag = false; if (moved || made) touch(); else dirty = true; sync(); }};
        }});
        function pick(q) { const T = S.tileRect(), hit = M.hitAt(st, q.x, q.y) || M.hitAt(st, q.x, q.y, (small ? 22 : 8) / T.u); v.sel = hit ? hit.i : -1; if (hit) { v.ink = cur().c; sound?.play("tick", {volume: 0.5}); } sync(); return !!hit; }
        function add(e) { if (st.els.length >= M.MAX) { ctx.toast(`Ən çoxu ${M.MAX} motiv qoymaq olar.`, {kind: "warn"}); return false; } act(() => { st.els.push(e); v.sel = st.els.length - 1; }); sound?.play("pop", {volume: 0.5}); return true; }
        const grip = ui.handle({z: 520, r: small ? 17 : 11, color: BLUE, cursor: "nwse-resize", visible: () => v.view === "tile" && !!cur(), pos() { const T = S.tileRect(), m = cur(), d = m.s * T.u * 0.56, a = m.r - Math.PI / 4; return {x: M.clamp(T.x + m.x * T.w + Math.cos(a) * d, A.x + 14, A.x + A.w - 14), y: M.clamp(T.y + m.y * T.h + Math.sin(a) * d, A.y + 14, A.y + A.h - 14)}; }, set() {}});
        grip.onPointerDown = p0 => { const m = cur(), T = S.tileRect(), cx = T.x + m.x * T.w, cy = T.y + m.y * T.h, o = {s: m.s, r: m.r, d: Math.max(12, Math.hypot(p0.x - cx, p0.y - cy)), a: Math.atan2(p0.y - cy, p0.x - cx)}; mark(); drag = true; return {move(p) { m.s = M.clamp((o.s * Math.hypot(p.x - cx, p.y - cy)) / o.d, ...M.LIMIT.s); m.r = Math.round((o.r + Math.atan2(p.y - cy, p.x - cx) - o.a) / 0.0873) * 0.0873; fresh = false; touch(); }, up() { drag = false; touch(); sync(); }}; };

        // ── kətan düymələri ──
        ui.tabs(VIEWS, () => v.view, setView);
        const cell = (rect, on, paint, click, visible) => stage.add({z: 700, hit: p => visible() && inside(rect, p), onClick() { sound?.play("tick"); click(); }, draw(g, _s, {hovered}) { if (!visible()) return; paint(g, rect, hovered); g.lineWidth = on() ? 3.5 : 1.5; g.strokeStyle = on() ? BLUE : hovered ? INK : "rgba(31,42,55,.35)"; kit.draw.roundRect(g, rect.x, rect.y, rect.w, rect.h, 9); g.stroke(); }});
        const flat = color => (g, q) => { g.fillStyle = color(); kit.draw.roundRect(g, q.x, q.y, q.w, q.h, 9); g.fill(); };
        M.KINDS.forEach((k, i) => cell(toolR(i), () => v.tool === k, (g, q, hot) => { g.fillStyle = v.tool === k ? "#e3eef5" : hot ? "#fff" : "#f3ecdd"; kit.draw.roundRect(g, q.x, q.y, q.w, q.h, 9); g.fill(); S.motifIcon(g, k, q.x + q.w / 2, q.y + q.h / 2, q.h * 0.76, pat.inks("a"), v.ink); }, () => { v.tool = k; c.tool.set(k); }, is("tile")));
        for (let i = 1; i <= 4; i++) cell(inkR(i - 1), () => v.ink === i, flat(() => M.DYES[M.WAY_A[i]]), () => setInk(i), is("tile"));
        ui.button(small ? {x: X + 274, y: 742, w: 176, h: 52} : {x: X, y: 340, w: 220, h: 42}, "Davam etdir", join, {visible: is("tile"), active: () => !!cur()?.cut}); ui.button(small ? {x: X + 458, y: 742, w: 94, h: 52} : {x: X + 228, y: 340, w: 114, h: 42}, "Sil", wipe, {visible: is("tile")});
        TYPE_LIST.forEach((t, i) => {
            const at = y => (small ? {x: X + i * 185, y, w: 178, h: 52} : {x: X + i * 116, y, w: 110, h: 42});
            for (const [view, y] of [["tile", small ? 804 : 424], ["bands", small ? 670 : 92], ["roll", small ? 828 : 318]]) ui.button(at(y), t.label, () => setType(t.value), {visible: is(view), active: () => st.type === t.value});
        });
        ui.button(small ? {x: A.x + 14, y: A.y + 14, w: 210, h: 50} : {x: A.x + 14, y: A.y + 14, w: 170, h: 38}, () => (fx.eye > 0.5 ? "Naxışı göstər" : "Gözü qıy"), () => { stage.tween(fx, {eye: fx.eye > 0.5 ? 0 : 1}, 0.4); }, {visible: is("bands")});
        for (let i = 0; i < 5; i++) { const q = slotR(i); cell(q, () => v.slot === i, (g, b, hot) => { flat(() => M.DYES[st.wayB[i]])(g, b, hot); ui.label(g, i ? String(i) : "fon", b.x + b.w / 2, b.y + b.h / 2 + 7, {align: "center", size: small ? 22 : 16, color: M.L(st.wayB[i]) > 55 ? "#14202c" : "#ffffff"}); }, () => { v.slot = i; }, is("ways")); }
        M.DYES.forEach((d, i) => cell(dyeR(i), () => st.wayB[v.slot] === i, flat(() => d), () => setDye(i), is("ways")));
        Object.entries(M.JOBS).forEach(([k, j], i) => ui.button(small ? {x: X + i * 280, y: 670, w: 272, h: 50} : {x: X + i * 174, y: 92, w: 168, h: 42}, j.name, () => { v.job = k; fx.cut = 0; stage.tween(fx, {cut: 1}, 1.1, kit.ease.linear); ctx.changed(); }, {visible: is("roll"), active: () => v.job === k}));
        const lim = (k, q) => M.LIMIT[k][0] + q * (M.LIMIT[k][1] - M.LIMIT[k][0]), part = k => (st[k] - M.LIMIT[k][0]) / (M.LIMIT[k][1] - M.LIMIT[k][0]);
        function setW(x) { const s = M.snapW(Math.round(x * 10) / 10, st.type, job().roll); if (s !== st.w && M.joint({...st, w: s}, job().roll).ok) sound?.play("tick", {volume: 0.5}); st.w = s; fresh = false; touch(); }
        const setH = x => { st.h = Math.round(x * 2) / 2; fresh = false; touch(); };
        const sl = small ? {x: X + 290, w: 244} : {x: X + 12, w: IW - 24}; ui.slider({...sl, y: small ? 747 : 200, visible: is("roll"), get: () => part("w"), set: q => setW(lim("w", q)), done: sync}); ui.slider({...sl, y: small ? 797 : 270, visible: is("roll"), get: () => part("h"), set: q => setH(lim("h", q)), done: sync});
        ui.button(small ? {x: X, y: 968, w: 272, h: 54} : {x: X, y: 580, w: IW, h: 50}, "Təhvil ver", submit, {kind: "primary", visible: is("room")}); ui.button(small ? {x: X + 280, y: 968, w: 272, h: 54} : {x: X, y: 640, w: IW, h: 46}, "Şəkil kimi saxla", exportPng, {visible: is("room")});

        // ── yan panel ──
        const c = {}, side = ctx.side, m1 = side.section("Ölçmələr"), out = m1.readouts([{id: "seam", label: "Tikiş", unit: "%", digits: 0}, {id: "cross", label: "Kənardan keçən", digits: 0}, {id: "cover", label: "Örtüm", unit: "%", digits: 0}, {id: "gap", label: "Boş dairə", unit: "sm", digits: 0}, {id: "rows", label: "Üfüqi zolaq", unit: "bənd", digits: 0}, {id: "cols", label: "Şaquli zolaq", unit: "bənd", digits: 0}, {id: "gain", label: "Düz təkrara görə üfüqi zolaq", wide: true}, {id: "match", label: "Rulona düşən plitə", digits: 2}, {id: "waste", label: "Divar kağızında itki", unit: "%", digits: 1}]);
        const p1 = side.section("Naxış"); c.view = p1.chips({label: "Görünüş", options: VIEWS, value: v.view, onChange: setView}); c.type = p1.chips({label: "Təkrar növü", options: TYPE_LIST, value: st.type, onChange: setType}); c.tool = p1.chips({label: "Yeni motiv", options: M.KINDS.map(k => ({value: k, label: M.kindName(k)})), value: v.tool, onChange: k => { v.tool = k; }});
        c.size = p1.slider({label: "Seçilmiş motivin ölçüsü", min: 8, max: 70, step: 1, value: 28, format: x => (cur() ? `${fmt((x / 100) * M.unit(st), 0)} sm` : "motiv seçilməyib"), onInput: x => { if (cur()) { cur().s = x / 100; touch(); } }, onChange: sync});
        c.rot = p1.slider({label: "Dönməsi", min: -180, max: 180, step: 5, value: 0, unit: "°", digits: 0, onInput: x => { if (cur()) { cur().r = (x * Math.PI) / 180; touch(); } }, onChange: sync});
        c.w = p1.slider({label: "Plitənin eni", min: M.LIMIT.w[0], max: M.LIMIT.w[1], step: 0.1, value: st.w, unit: "sm", digits: 1, onInput: setW, onChange: sync}); c.h = p1.slider({label: "Plitənin hündürlüyü", min: M.LIMIT.h[0], max: M.LIMIT.h[1], step: 0.5, value: st.h, unit: "sm", digits: 1, onInput: setH, onChange: sync});
        const row = p1.row(); row.button({label: "Geri al", onClick: back}); row.button({label: "Davam etdir", onClick: join}); row.button({label: "Sil", onClick: wipe}); const row2 = p1.row(); row2.button({label: "Təhvil ver", kind: "primary", onClick: submit}); row2.button({label: "Şəkil kimi saxla", onClick: exportPng});
        p1.note("Rulonun və divarın ölçüləri şərtidir. Hədlər bu sifariş üçün seçilib, ümumi qayda deyil.");
        const chart = ctx.bottom.chart({title: "Plitənin hündürlüyü boyunca örtüm, %", x: {label: "yuxarıdan aşağı, sm", min: 0}, y: {label: "%", min: 0}, series: [{id: "flat", label: "düz", color: "#c2452d"}, {id: "own", label: "seçilmiş təkrar", color: "#1769a0"}], height: 180}); ctx.bottom.legend([{label: "Düz təkrar", color: "#c2452d"}, {label: "Seçilmiş təkrar", color: "#1769a0"}]);
        ctx.bottom.button({label: "Ölçməni cədvələ yaz", onClick: log}); const table = ctx.bottom.table({columns: ["№", "Təkrar", "Plitə, sm", "Tikiş", "Örtüm", "Üfüqi / şaquli zolaq", "İtki", "Şərt"], max: 30}); if (sv.rows) table.load(sv.rows);
        function sync() { c.type.set(st.type); c.tool.set(v.tool); c.w.set(st.w); c.h.set(st.h); const m = cur(); c.size.set(m ? Math.round(m.s * 100) : 28); c.rot.set(m ? Math.round((((m.r * 180) / Math.PI + 540) % 360 + 360) % 360 - 180) : 0); c.size.disable(!m); c.rot.disable(!m); }
        function panel() {
            out.set("seam", r.seam.pct); out.set("cross", r.cross); out.set("cover", r.cover); out.set("gap", gap.d); out.set("rows", r.bands.rows); out.set("cols", r.bands.cols); out.set("gain", st.type === "half" ? `${fmt(r.gain, 1)} dəfə zəif (düzdə ${fmt(r.flat.rows, 0)} bənd)` : "yarım addımda ölçülür"); out.set("match", r.job.n); out.set("waste", r.job.waste);
            const pts = a => Array.from(a, (y, i) => [((i + 0.5) / a.length) * st.h, y]); chart.set("flat", pts(r.flat.row)); chart.set("own", pts(r.bands.row));
        }
        sync(); measure(); panel(); ctx.hint(small ? "" : "Motivi çəkin, mavi nöqtə ilə böyüdüb döndərin. Boş yerə toxunanda seçilmiş motiv əlavə olunur.");
        return {
            picture,
            save: () => ({...JSON.parse(pack()), view: v.view, job: v.job, rows: table.rows()}),
            reset() { Object.assign(st, M.start()); v.sel = -1; undo = []; fresh = true; table.clear(); setView("tile"); touch(false); sync(); },
            destroy() { unfit(); parts.clear(); },
        };
    },
};
