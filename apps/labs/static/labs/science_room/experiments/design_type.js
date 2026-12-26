// Dizayn · Şrift emalatxanası: hərf araları sürüşdürülür və optik sahə ilə ölçülür, mətn blokunun oxunaqlılığı izah olunur,
// qarışıq elan vərəqi iyerarxiyaya salınır, ə, ğ, ı, İ hərfləri qurğuşun hərflərdən düzgün yığılır.
import * as M from "./design_type_model.js";
import {createScene, createType} from "./design_type_scene.js";
import {createUi, fitStage, inside, isNarrow, show} from "./design_ui.js";

const TABS = [{value: "kern", label: "Hərfarası"}, {value: "block", label: "Mətn bloku"}, {value: "sheet", label: "İyerarxiya"}, {value: "letters", label: "ə, ğ, ı, İ"}];
const STATE = {loose: "Söz dağılıb: aralar bütövlükdə çox genişdir.", tight: "Aralar bütövlükdə çox dardır."};

export default {
    id: "design_type", title: "Şrift emalatxanası",
    goal: "Hərf aralarını gözlə bərabərləşdirin, mətn blokunu oxunaqlı edin, elan vərəqini səliqəyə salın və Azərbaycan hərflərini düzgün yığın.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1040 : 720; }, pausable: false,
    tasks: [
        {id: "avto", text: "Hərfarası: «AVTO» sözündə hərfləri çəkib optik araları bərabərləşdirin, ən azı 92 bal toplayın"},
        {id: "gozle", text: "Gözlə düz: ölçünü gizlədin, «FAYTON» sözünü yalnız gözünüzlə düzüb yoxlayın, ən azı 80 bal toplayın"},
        {id: "kitab", text: "Kitab səhifəsi: mətn iki kənara düz, sətirdə 55–75 işarə olsun, göstərici ən azı 85, söz araları isə deşiksiz qalsın"},
        {id: "sutun", text: "Dar sütun: eni 60 mm və ya daha az olan sütunda oxunaqlılıq göstəricisini ən azı 85-ə çatdırın"},
        {id: "elan", text: "Elan vərəqi: hər sətrin rolunu tapın, şrift cütünü, miqyası və araları seçib 5 şərtin hamısını ödəyin"},
        {id: "herf", text: "Azərbaycan hərfləri: beş sətrin hamısında yad oxşarları tapıb ə, ğ, ı, İ hərflərini düzgün yığın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), {small} = ui, W = stage.W, unfit = fitStage(stage), type = createType();
        const L = small ? {S: {x: 12, y: 148, w: 576, h: 470}, P: {x: 12, y: 628, w: 576, h: 400}, base: 400, stick: 232} : {S: {x: 16, y: 68, w: 790, h: 636}, P: {x: 822, y: 68, w: 362, h: 636}, base: 400, stick: 150}, {S, P} = L;
        const D = createScene(ctx, ui, L), st = M.restore(ctx.saved), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, X = P.x + 16, IW = P.w - 32;
        const live = {sel: 0, open: !st.eye, flip: false, row: 0, slot: M.firstSlot(st.line), off: 0, shine: 0, kern: null, block: null, sheet: null}, fx = kit.fx.createParticles({z: 950}); stage.add(fx);
        const is = m => () => st.mode === m, chars = () => [...M.WORDS[st.word]], glyphs = () => chars().map(c => type.glyph(c, st.fam)), kerns = () => M.kernsOf(st), pairNames = () => chars().slice(1).map((c, i) => chars()[i] + c);

        const trouble = k => (k.state === "touch" ? `${pairNames()[k.hit]} cütündə hərflər toqquşur: aralayın.` : STATE[k.state]);

        // ── hesab ──
        function calc() {
            live.glyphs = glyphs(); live.kern = M.rate(live.glyphs, kerns()); live.set = M.setBlock(st.block, t => type.em(t, "serif")); live.block = M.readability(st.block, live.set);
            live.sheet = M.setSheet(st.doc, type.em); live.check = M.checkSheet(st.doc, live.sheet); live.passed = M.SHEET_KEYS.filter(k => live.check[k]).length; panel();
        }
        /** Tapşırıqlar yalnız istifadəçinin hərəkətindən sonra yoxlanır. */
        function commit() {
            calc(); ctx.changed();
            if (st.mode === "kern" && !st.eye && st.word === 0 && live.kern.score >= M.AVTO_GOAL) win("avto");
            if (st.mode === "block") { if (M.bookOk(st.block, live.set, live.block)) win("kitab"); if (M.columnOk(st.block, live.set, live.block)) win("sutun"); }
            if (st.mode === "sheet" && live.passed === M.SHEET_KEYS.length) win("elan");
        }
        const won = new Set();
        function win(id) { ctx.complete?.(id); if (won.has(id)) return; won.add(id); sound?.play("success"); ["#c33b22", "#e2a42b", "#3f8a6b"].forEach((color, i) => fx.emit({x: S.x + S.w * (0.3 + i * 0.2), y: S.y + S.h * 0.4, count: 16, kind: "shard", speed: 300, spread: 5.5, life: 1.4, size: 6, color, gravity: 520, drag: 0.8})); }

        // ── əməllər ──
        function setMode(m) { st.mode = m; for (const k in secs) show(secs[k], k === m); c.mode.set(m); calc(); ctx.changed(); }
        function setWord(i) { st.word = i; live.sel = 0; live.open = !st.eye; c.word.set(i); calc(); ctx.changed(); }
        function setFam(f) { st.fam = f; live.open = !st.eye; c.fam.set(f); calc(); ctx.changed(); }
        function setEye(on) { st.eye = on; if (on) delete st.kerns[M.kernKey(st)]; live.open = !on; c.eye.set(on); calc(); ctx.changed(); if (on) ctx.toast("Söz yenidən qarışdırıldı, ölçü gizləndi. Gözünüzə güvənin."); }
        function kernTo(i, v) { kerns()[i] = M.clamp(Math.round(v / M.KERN.step) * M.KERN.step, M.KERN.min, M.KERN.max); if (st.eye) live.open = false; calc(); }
        function nudge(d) { kernTo(live.sel, kerns()[live.sel] + d * M.KERN.step); sound?.play("tick", {volume: 0.4, pitch: d > 0 ? 1.1 : 0.9}); commit(); }
        function judge() {
            live.open = true; calc(); const k = live.kern, bad = k.gaps.map((v, i) => [Math.abs(v - k.mean), i]).sort((a, b) => b[0] - a[0])[0][1]; log();
            const good = st.eye ? k.score >= M.EYE_GOAL : k.score >= M.AVTO_GOAL; sound?.play(good ? "ding" : "error", {volume: 0.6});
            ctx.toast(k.state !== "ok" ? trouble(k) : `${k.score} bal. ${k.score > 97 ? "Aralar bərabərdir." : `Ən çox fərqlənən cüt: ${pairNames()[bad]}, ara ${k.gaps[bad] > k.mean ? "genişdir" : "dardır"}.`}`, {kind: good ? "ok" : ""});
            if (st.eye && st.word === M.EYE_WORD && k.score >= M.EYE_GOAL) win("gozle"); if (!st.eye) commit(); ctx.changed();
        }
        function log() { const k = live.kern; table.add([table.rows().length + 1, M.WORDS[st.word], st.fam === "sans" ? "Sans" : "Serif", st.eye ? "gözlə" : "ölçü ilə", fmt(k.mean * 1000, 0), fmt(k.rms * 1000, 1), k.score]); }
        const setB = (k, v, end) => { st.block[k] = v; syncBlock(); if (end) commit(); else calc(); }, setD = (k, v) => { st.doc[k] = v; syncDoc(); commit(); };
        function setRole(r) { st.doc.roles[live.row] = r; sound?.play("tick"); syncDoc(); commit(); }
        function setLine(i) { st.line = i; live.slot = M.firstSlot(i); live.shine = 0; calc(); ctx.changed(); }
        function put(ch) { st.lines[st.line] = M.putLetter(st.lines[st.line], live.slot, ch); st.solved[st.line] = false; sound?.play("click"); calc(); ctx.changed(); }
        function proof() {
            const n = M.wrongCount(st.line, st.lines[st.line]); if (n) { sound?.play("error", {volume: 0.6}); ctx.toast(`Bu sətirdə hələ ${n} hərf səhvdir. Hərfin altındakı koda baxın.`, {kind: "warn"}); return; }
            st.solved[st.line] = true; live.shine = 1; stage.tween(live, {shine: 0}, 0.9); sound?.play("ding"); calc(); ctx.changed();
            const next = st.solved.indexOf(false); if (next < 0) win("herf"); else ctx.toast("Sətir düzgün yığılıb. Növbəti sətrə keçin.", {kind: "ok"});
        }

        // ── kətan: çəkilən hissələr ──
        const spot = p => { const A = D.place(live.glyphs, kerns(), live.off); return live.flip ? {x: 2 * A.cx - p.x, y: 2 * A.mid - p.y, A} : {...p, A}; };
        stage.add({z: 100, cursor: "ew-resize", hit(p) { if (st.mode !== "kern") return false; const q = spot(p), {A} = q; return q.y > A.base - A.px * 0.95 && q.y < A.base + A.px * 0.3 && q.x > A.x[0] && q.x < A.x.at(-1) + live.glyphs.at(-1).adv * A.px; }, onPointerDown(p0) {
            const q0 = spot(p0), {A} = q0; let i = A.x.findLastIndex(x => q0.x >= x); if (i === 0) { live.sel = 0; if (!small) ctx.toast("Birinci hərf yerində qalır, ikincini çəkin."); return {}; }
            live.sel = i - 1; const k0 = kerns()[i - 1], dir = live.flip ? -1 : 1; let last = k0;
            // Çəkərkən söz mərkəzə qaçmasın: sol hissə yerində qalır, buraxanda söz yavaşca ortaya qayıdır.
            return {move(p) { kernTo(i - 1, k0 + dir * (p.x - p0.x) / A.px); const k = kerns()[i - 1]; live.off = (k - k0) * A.px / 2; if (Math.abs(k - last) >= 0.02) { last = k; sound?.play("tick", {volume: 0.2}); } }, up() { stage.tween(live, {off: 0}, 0.3); commit(); }};
        }});
        ui.handle({visible: is("block"), color: "#2b6ca3", cursor: "ew-resize", pos: () => ({x: D.K.x0 + st.block.width * D.K.mm, y: S.y + (small ? 34 : 34)}), set: x => setB("width", Math.round(M.clamp((x - D.K.x0) / D.K.mm, ...M.LIMIT.width))), done: commit});
        stage.add({z: 100, hit: p => st.mode === "sheet" && inside(D.page, p), onClick(p) { const y = (p.y - D.page.y) / D.page.k, r = live.sheet.rows.findLast(q => y >= q.y - 3); live.row = r ? r.i : 0; sound?.play("tick", {volume: 0.5}); panel(); }});
        const slotAt = p => D.cells(st.lines[st.line]).findIndex(q => q && inside(q, p));
        stage.add({z: 100, hit: p => st.mode === "letters" && slotAt(p) >= 0, onClick(p) { const i = slotAt(p); if (i >= 0) { live.slot = i; sound?.play("tick", {volume: 0.5}); panel(); } }});
        const caseRect = (i, n) => { const w = small ? 150 : 140, h = small ? 126 : 140, gap = 18; return {x: S.x + S.w / 2 - (n * w + (n - 1) * gap) / 2 + i * (w + gap), y: small ? 488 : 450, w, h}; }, vars = () => M.variants(st.line, live.slot) || [];
        const caseAt = p => vars().findIndex((_, i, a) => inside(caseRect(i, a.length), p));
        stage.add({z: 100, hit: p => st.mode === "letters" && caseAt(p) >= 0, onClick(p) { const i = caseAt(p); if (i >= 0) put(vars()[i]); }});

        // ── kətan: düymələr ──
        const row = (y, h, ws, gap = 8, x0 = small ? S.x + 14 : S.x + 16) => { let x = x0; return ws.map(w => { const r = {x, y, w, h}; x += w + gap; return r; }); };
        ui.tabs(TABS, () => st.mode, setMode);
        const K1 = small ? row(778, 50, [131, 131, 131, 131]) : row(596, 42, [118, 118, 118, 118]); M.WORDS.forEach((w, i) => ui.button(K1[i], w, () => setWord(i), {visible: is("kern"), active: () => st.word === i}));
        const K2 = small ? row(836, 50, [66, 66, 212, 180]) : [...row(648, 42, [70, 70, 196, 196, 194]).slice(0, 4), {x: S.x + 536, y: 596, w: 238, h: 42}];
        ui.button(K2[0], "−", () => nudge(-1), {visible: is("kern")}); ui.button(K2[1], "+", () => nudge(1), {visible: is("kern")}); ui.button(K2[2], "Tərsinə çevir", () => { live.flip = !live.flip; sound?.play("whoosh", {volume: 0.3}); }, {visible: is("kern"), active: () => live.flip});
        const famR = small ? K2[3] : K2[4]; ui.button(famR, () => (st.fam === "sans" ? "Şrift: Sans" : "Şrift: Serif"), () => setFam(st.fam === "sans" ? "serif" : "sans"), {visible: is("kern")});
        const K3 = small ? row(894, 50, [270, 270]) : [K2[3], {x: S.x + 580, y: 648, w: 194, h: 42}]; ui.button(K3[0], "Gözlə düz", () => setEye(!st.eye), {visible: is("kern"), active: () => st.eye}); ui.button(K3[1], "Yoxla", judge, {visible: is("kern"), kind: "primary"});
        const B1 = small ? row(904, 50, [131, 131, 131, 131]) : row(648, 42, [120, 120, 120, 120]); M.ALIGNS.forEach((a, i) => ui.button(B1[i], a.label, () => setB("align", a.value, true), {visible: is("block"), active: () => st.block.align === a.value}));
        ui.button(small ? {x: S.x + 14, y: 962, w: 548, h: 50} : {x: S.x + 528, y: 648, w: 246, h: 42}, "Sözü sətirdən sətrə keçir", () => setB("hyphen", !st.block.hyphen, true), {visible: is("block"), active: () => st.block.hyphen});
        const BS = [["size", "Ölçü", v => `${fmt(v, 1)} pt`, 0.5], ["lead", "Sətirarası", v => `${fmt(v * 100, 0)} %`, 0.05], ["width", "Sətrin eni", v => `${fmt(v, 0)} mm`, 1]], bsY = i => (small ? 768 + i * 50 : 396 + i * 62);
        const slide = (mode, x, y, w, [a, b], step, get, set) => ui.slider({visible: is(mode), x, y, w, get: () => (get() - a) / (b - a), set: v => set(Math.round((a + v * (b - a)) / step) * step), done: commit});
        BS.forEach(([k, , , step], i) => slide("block", small ? 330 : X + 12, bsY(i), small ? 230 : IW - 24, M.LIMIT[k], step, () => st.block[k], v => setB(k, v)));
        const R1 = small ? row(638, 48, [131, 131, 131, 131]) : row(650, 42, [183, 183, 183, 183]); M.ROLES.forEach((r, i) => ui.button(R1[i], r.label, () => setRole(r.k), {visible: is("sheet"), active: () => st.doc.roles[live.row] === r.k}));
        [["head", small ? 694 : 138], ["text", small ? 750 : 206]].forEach(([k, y]) => M.FAMS.forEach((f, i) => ui.button(small ? {x: 164 + i * 137, y, w: 129, h: 48} : {x: X + i * 111, y, w: 107, h: 36}, f.label, () => setD(k, f.value), {visible: is("sheet"), active: () => st.doc[k] === f.value})));
        const DS = [["ratio", small ? 826 : 288], ["before", small ? 876 : 350], ["after", small ? 926 : 412]], dx = small ? 380 : X + 12, dw = small ? 180 : IW - 24, last = M.RATIOS.length - 1;
        ui.slider({visible: is("sheet"), x: dx, y: DS[0][1], w: dw, get: () => M.RATIOS.indexOf(st.doc.ratio) / last, set: v => { st.doc.ratio = M.RATIOS[Math.round(v * last)]; syncDoc(); calc(); }, done: commit});
        DS.slice(1).forEach(([k, y]) => slide("sheet", dx, y, dw, [0, 2], 0.1, () => st.doc[k], v => { st.doc[k] = v; syncDoc(); calc(); }));
        const N1 = small ? row(640, 52, Array(5).fill(103)) : row(648, 42, Array(5).fill(104)); M.LINES.forEach((_, i) => ui.button(N1[i], () => `${i + 1}${st.solved[i] ? " ✓" : ""}`, () => setLine(i), {visible: is("letters"), active: () => st.line === i}));
        ui.button(small ? {x: S.x + 14, y: 702, w: 548, h: 54} : {x: S.x + 580, y: 648, w: 194, h: 42}, "Sətri yoxla", proof, {kind: "primary", visible: is("letters")});

        // ── kətan: rəsm ──
        const head = (g, t) => { if (!small) ui.label(g, t, X, P.y + 32, {size: 19, weight: 800}); };
        const checkRows = () => { const q = live.check; return [[q.roles, `Rollar: ${q.right} / ${M.SHEET.length} sətir yerindədir`], [q.contrast, `Başlıq mətndən ${fmt(q.times, 2)} dəfə böyükdür (ən azı 1,7)`], [q.pair, "İki fərqli ailə, mətn mono deyil"], [q.near, "Alt başlıqdan əvvəlki ara sonrakından 1,5 dəfə böyükdür"], [q.fits, "Hamısı vərəqə sığır"]]; };
        const paint = {
            kern(g) {
                const k = live.kern, big = small ? 34 : 46, y = S.y + (small ? 44 : 58);
                D.chalk(g, live.open ? `${k.score} bal` : "? bal", S.x + 22, y, big, live.open ? (k.score >= 92 ? "#2f7d5b" : k.score >= 70 ? "#a8700d" : "#b8391f") : "#55606e", "left", 800);
                ui.para(g, !live.open ? "Ölçü gizlidir. Hərfləri gözlə düzün, sonra «Yoxla» düyməsini basın." : k.state !== "ok" ? trouble(k) : "Hərfi tutub sağa-sola çəkin. Rəngli sahələr eyni böyüklükdə olmalıdır.", S.x + (small ? 176 : 230), S.y + (small ? 32 : 38), S.w - (small ? 196 : 260), {size: small ? 22 : 17, lh: 1.25});
                D.word(g, st, chars(), live.glyphs, kerns(), k, {sel: live.sel, open: live.open, flip: live.flip, off: live.off}); head(g, "Cütlərin optik arası");
                D.pairs(g, small ? {x: X, y: 632, w: IW, h: 142} : {x: X, y: 112, w: IW, h: 230}, pairNames(), k, live.open, live.sel);
                if (small) return ui.para(g, "Mavi — geniş, qırmızı — dar, yaşıl — ortaya yaxın. Qırıq xətt ortalamadır.", X, 976, IW);
                let q = ui.para(g, "Mavi — geniş, qırmızı — dar, yaşıl — ortaya yaxın. Qırıq xətt ortalamadır, rəqəmlər hərf ölçüsünün mində bir payıdır.", X, 376, IW, {size: 15.5});
                q = ui.para(g, "Şablon aralar niyə bəs etmir: A və V maili, T isə altdan boşdur. Xətkeşlə bərabər qoyulan hərflər gözə bərabər görünmür, çünki göz hərflərin arasındakı sahəni görür.", X, q + 14, IW, {size: 15.5});
                ui.para(g, "«Tərsinə çevir» köhnə üsuldur: söz oxunmayanda yalnız formalar və boşluqlar görünür. Klaviaturada sol və sağ ox da işləyir.", X, q + 14, IW, {size: 15.5});
            },
            block(g) {
                D.block(g, st.block, live.set, stage.time); const b = live.block, col = b.total >= 85 ? "#2f7d5b" : b.total >= 60 ? "#a8700d" : "#b8391f", s = live.set; head(g, "Oxunaqlılıq göstəricisi");
                if (small) { D.chalk(g, `${b.total}`, X + 36, 692, 46, col, "center", 800); D.parts(g, {x: X + 96, y: 634, w: IW - 96, h: 90}, b, 48); }
                else { D.chalk(g, `${b.total}`, X, 160, 52, col, "left", 800); ui.para(g, `sətirdə ${fmt(s.chars, 0)} işarə, ən geniş söz arası adi aranın ${fmt(s.worst, 1)} misli`, X + 114, 134, IW - 114, {size: 15.5}); D.parts(g, {x: X, y: 178, w: IW}, b, 44); }
                BS.forEach(([k, name, f], i) => { const y = bsY(i); if (small) D.chalk(g, `${name} ${f(st.block[k])}`, X, y + 8, 22, "#1f2a37"); else { D.chalk(g, name, X, y - 20, 16, "#1f2a37"); D.chalk(g, f(st.block[k]), X + IW, y - 20, 16, "#c2452d", "right"); } });
                if (!small) ui.para(g, advice(), X, 566, IW, {size: 15.5});
            },
            sheet(g) {
                D.leaf(g, live.sheet, live.row, stage.time); head(g, "Şrift cütü və miqyas"); const f = {ratio: `Miqyas nisbəti ${fmt(st.doc.ratio, 3)}`, before: `Əvvəlki ara ${fmt(st.doc.before, 1)} sətir`, after: `Sonrakı ara ${fmt(st.doc.after, 1)} sətir`};
                DS.forEach(([k, y]) => D.chalk(g, f[k], X, small ? y + 8 : y - 18, small ? 22 : 16, "#1f2a37"));
                if (small) { D.chalk(g, "Başlıqlar", X, 726, 22, "#1f2a37"); D.chalk(g, "Mətn", X, 782, 22, "#1f2a37"); const rows = checkRows(), bad = rows.find(r => !r[0]); ui.para(g, `Şərtlər ${live.passed} / 5. ${bad ? "Qalıb: " + bad[1] + "." : "Vərəq hazırdır."}`, X, 974, IW, {size: 22, lh: 1.15, color: bad ? "#1f2a37" : "#2f7d5b", weight: 700}); return; }
                D.chalk(g, "Başlıq və alt başlıqlar", X, 130, 16, "#1f2a37"); D.chalk(g, "Mətn və qeyd", X, 198, 16, "#1f2a37"); D.chalk(g, `Şərtlər: ${live.passed} / 5`, X, 460, 17, "#1f2a37", "left", 800); D.checks(g, checkRows(), X, 476, IW, 44);
            },
            letters(g) {
                const text = st.lines[st.line], ch = [...text][live.slot], v = vars(), ok = st.solved[st.line], hot = stage.pointer.inside ? slotAt(stage.pointer) : -1;
                ui.para(g, `${st.line + 1}. ${M.LINES[st.line].ask}.`, S.x + 22, S.y + (small ? 38 : 44), S.w - 44, {size: small ? 24 : 21, color: "#1f2a37", weight: 700}); D.stick(g, text, live.slot, hot, live.shine);
                D.chalk(g, v.length ? "Kassadan hərf seçin:" : `«${ch}» hərfinin kassada oxşarı yoxdur, qalsın.`, S.x + S.w / 2, small ? 474 : 432, small ? 22 : 17, "#55606e", "center"); v.forEach((q, i) => D.sort(g, caseRect(i, v.length), q, {code: true, on: q === ch}));
                head(g, `Yığılan sətirlər: ${st.solved.filter(Boolean).length} / 5`); let y = small ? 792 : 134; const o = {size: small ? 22 : 16, lh: small ? 1.2 : 1.3};
                const facts = small ? ["ı böyüdükdə I, i böyüdükdə İ olur.", "ə (U+0259) və ǝ (U+01DD) eyni görünür, amma axtarış onları ayrı hərf sayır.", "ğ hərfinin üstündə qövs, yad ǧ hərfində isə bucaq var. ş hərfinin quyruğu hərfə bitişikdir, ș hərfində vergül ayrıdır."]
                    : ["ı böyüdükdə I, i böyüdükdə İ olur. Azərbaycan dili seçilməyən proqram «i» hərfini «I» edir və söz dəyişir: «İLDIRIM» əvəzinə «ILDIRIM».", "ə (U+0259) və ǝ (U+01DD) gözə eyni görünür. Kodları başqa olduğu üçün axtarış onları ayrı hərf sayır, bəzi şriftlərdə isə biri boş qutu çıxır.", "ğ hərfinin üstündəki işarə qövsdür, yad ǧ hərfində isə bucaqdır.", "ş hərfinin quyruğu hərfə bitişikdir (sedil), rumın ș hərfində isə vergül ayrı durur.", "Şrift seçəndə əvvəlcə «Əə Ğğ Iı İi Şş» yazıb baxın: hamısı eyni ailədən çıxmalıdır."];
                facts.forEach(t => { y = ui.para(g, t, X, y, IW, o) + (small ? 8 : 14); }); if (ok && !small) D.chalk(g, "Bu sətir düzgün yığılıb.", X, 680, 17, "#2f7d5b", "left", 800);
            },
        };
        function advice() {
            const b = live.block, s = live.set, a = st.block; if (b.chars < 30) return s.chars > 75 ? `Sətirdə ${fmt(s.chars, 0)} işarə var: göz növbəti sətrin başını itirir. Sətri daraldın və ya hərfi böyüdün.` : `Sətirdə ${fmt(s.chars, 0)} işarə var: göz tez-tez geri qayıdır. Sətri uzadın və ya hərfi kiçildin.`;
            if (b.lead < 20) return `Bu enə təxminən ${fmt(b.ideal * 100, 0)} % sətirarası uyğundur: sətir uzandıqca ara da artır.`; if (b.size < 16) return "Çap mətni üçün adətən 9–12 pt götürülür.";
            if (b.even < 15) return a.align === "justify" ? "Qırmızı ləkələr söz arasındakı deşiklərdir. Sözü sətirdən sətrə keçirin və ya eni bir az dəyişin." : "Hər sətir başqa yerdən başlayanda və ya sol kənar dəyişəndə göz sətrin başını axtarır. Uzun mətni sola düzləndirin."; return "Mətn rahat oxunur. İndi eni dəyişib göstəricinin necə düşdüyünə baxın.";
        }
        stage.on("background", g => { D.background(g); paint[st.mode](g); });

        // ── yan panel ──
        const c = {}, secs = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "a", label: "Nəticə", wide: true, color: "#c2452d"}, {id: "b", label: "Birinci ölçü"}, {id: "c", label: "İkinci ölçü"}, {id: "d", label: "Məsləhət", wide: true, color: "#2b6ca3"}]);
        c.mode = ctx.side.section("İş yeri").chips({options: TABS, value: st.mode, onChange: setMode});
        const k = secs.kern = ctx.side.section("Hərfarası"); c.word = k.chips({label: "Söz", options: M.WORDS.map((label, value) => ({value, label})), value: st.word, onChange: setWord}); c.fam = k.chips({label: "Şrift", options: M.FAMS.slice(0, 2).reverse(), value: st.fam, onChange: setFam}); c.eye = k.toggle({label: "Ölçünü gizlət, gözlə düz", value: st.eye, onChange: setEye}); const kr = k.row(); kr.button({label: "Əvvəlki cüt", onClick: () => { live.sel = Math.max(0, live.sel - 1); panel(); }}); kr.button({label: "Növbəti cüt", onClick: () => { live.sel = Math.min(kerns().length - 1, live.sel + 1); panel(); }}); const kn = k.row(); kn.button({label: "− dar", onClick: () => nudge(-1)}); kn.button({label: "+ geniş", onClick: () => nudge(1)}); k.button({label: "Yoxla", kind: "primary", onClick: judge});
        const bl = secs.block = ctx.side.section("Mətn bloku"); BS.forEach(([key, label, format, step]) => { c[key] = bl.slider({label, min: M.LIMIT[key][0], max: M.LIMIT[key][1], step, value: st.block[key], format, onInput: v => setB(key, v), onChange: commit}); }); c.align = bl.chips({label: "Düzləndirmə", options: M.ALIGNS, value: st.block.align, onChange: v => setB("align", v, true)}); c.hyphen = bl.toggle({label: "Sözü sətirdən sətrə keçir", value: st.block.hyphen, onChange: v => setB("hyphen", v, true)});
        const sh = secs.sheet = ctx.side.section("Elan vərəqi"); c.row = sh.chips({label: "Sətir", options: M.SHEET.map((_, value) => ({value, label: String(value + 1)})), value: 0, onChange: v => { live.row = v; panel(); }}); c.role = sh.chips({label: "Rolu", options: M.ROLES.map(r => ({value: r.k, label: r.label})), value: st.doc.roles[0], onChange: setRole}); c.head = sh.chips({label: "Başlıqların ailəsi", options: M.FAMS, value: st.doc.head, onChange: v => setD("head", v)}); c.text = sh.chips({label: "Mətnin ailəsi", options: M.FAMS, value: st.doc.text, onChange: v => setD("text", v)});
        c.ratio = sh.chips({label: "Miqyas nisbəti", options: M.RATIOS.map(r => ({value: r, label: fmt(r, 3)})), value: st.doc.ratio, onChange: v => setD("ratio", v)}); [["before", "Alt başlıqdan əvvəlki ara"], ["after", "Başlıqdan sonrakı ara"]].forEach(([key, label]) => { c[key] = sh.slider({label, min: 0, max: 2, step: 0.1, digits: 1, unit: "sətir", value: st.doc[key], onInput: v => { st.doc[key] = v; calc(); }, onChange: commit}); });
        const lt = secs.letters = ctx.side.section("Azərbaycan hərfləri"); lt.note("Səhnədə hərfə toxunun, sonra kassadan oxşarını seçin. Hər hərfin altında onun Unicode kodu yazılıb."); lt.button({label: "Sətri yoxla", kind: "primary", onClick: proof});
        ctx.side.section("Necə işləyir").note("Optik ara: iki hərfin bir-birinə baxan kənarları real şriftdən götürülür, dar girintilər yumşaldılır, sonra aradakı sahənin orta eni ilə ən yaxın nöqtədəki məsafənin ortası alınır. Bu, gözün gördüyünün təxmini modelidir, son sözü yenə göz deyir. Oxunaqlılıq göstəricisi qəbul olunmuş tövsiyələrin cəmidir: sətirdə 45–75 işarə, 120–140 % sətirarası, çapda 9–12 pt, deşiksiz söz araları. Miqyas: ölçü = 10 pt × nisbətⁿ, alt başlıq n = 1, başlıq n = 3, qeyd n = −1. Elan vərəqindəki şərtlər bu tapşırığın sifarişidir, dəyişməz qanun deyil.");
        const chart = ctx.bottom.chart({title: "Sətirdəki işarə sayı oxunaqlılığa necə təsir edir", x: {label: "işarə", min: 20, max: 115}, y: {label: "göstərici", min: 0, max: 100}, series: [{id: "curve", color: "#94a3b8"}, {id: "now", color: "#c2452d", type: "dots"}]}), table = ctx.bottom.table({columns: ["№", "Söz", "Şrift", "Üsul", "Orta ara", "Fərq", "Bal"], max: 30}); table.load(sv.rows);
        function syncBlock() { const b = st.block; c.size.set(b.size); c.lead.set(b.lead); c.width.set(b.width); c.align.set(b.align); c.hyphen.set(b.hyphen); }
        function syncDoc() { const d = st.doc; c.role.set(d.roles[live.row]); c.head.set(d.head); c.text.set(d.text); c.ratio.set(d.ratio); c.before.set(d.before); c.after.set(d.after); }
        function panel() {
            const q = live.kern, b = live.block, put4 = (...v) => ["a", "b", "c", "d"].forEach((id, i) => read.set(id, v[i])); c.row.set(live.row); c.role.set(st.doc.roles[live.row]);
            if (st.mode === "kern") put4(live.open ? `${M.WORDS[st.word]}: ${q.score} bal` : `${M.WORDS[st.word]}: ölçü gizlidir`, live.open ? `${pairNames()[live.sel]}: ${fmt(q.gaps[live.sel] * 1000, 0)}` : `${pairNames()[live.sel]}: ?`, live.open ? `Orta: ${fmt(q.mean * 1000, 0)}` : "Orta: ?", q.state !== "ok" && live.open ? trouble(q) : "Cütlərin araları ortalamaya yaxınlaşmalıdır");
            else if (st.mode === "block") put4(`Göstərici: ${b.total} / 100`, `${fmt(live.set.chars, 0)} işarə sətirdə`, `Söz arası × ${fmt(live.set.worst, 1)}`, advice());
            else if (st.mode === "sheet") put4(`Şərtlər: ${live.passed} / 5`, `Başlıq ${fmt(M.roleSize("title", st.doc.ratio), 1)} pt`, "Mətn 10 pt", checkRows().find(r => !r[0])?.[1] || "Vərəq hazırdır");
            else { const ch = [...st.lines[st.line]][live.slot]; put4(`Düzgün sətirlər: ${st.solved.filter(Boolean).length} / 5`, `Hərf: ${ch}`, M.codeOf(ch), M.LINES[st.line].ask); }
            chart.set("curve", Array.from({length: 39}, (_, i) => { const n = 20 + i * 2.5; return [n, M.readability(st.block, {...live.set, chars: n}).total]; })); chart.set("now", [[live.set.chars, b.total]]);
        }
        const onKey = e => { const d = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (d && st.mode === "kern") { e.preventDefault(); nudge(d); } }; stage.canvas.addEventListener("keydown", onKey);
        for (const m in secs) show(secs[m], m === st.mode); calc();
        return {
            picture: () => D.picture(st, live, chars(), kerns()),
            save: () => ({...JSON.parse(JSON.stringify(st)), rows: table.rows()}),
            reset() { Object.assign(st, M.START()); Object.assign(live, {sel: 0, open: true, flip: false, row: 0, slot: M.firstSlot(0), shine: 0}); won.clear(); table.clear(); c.word.set(0); c.fam.set("sans"); c.eye.set(false); syncBlock(); syncDoc(); setMode("kern"); },
            destroy() { unfit(); stage.canvas.removeEventListener("keydown", onKey); },
        };
    },
};
