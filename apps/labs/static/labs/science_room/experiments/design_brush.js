// Dizayn · Fırça emalatxanası: əsl fırça kimi davranan alət — izin eni təzyiqdən və sürətdən asılıdır, boya qurtarır,
// rənglər palitradakı qabda qarışdırılır (Kubelka–Munk). Altı vərəq rəng nəzəriyyəsini öyrədir, hər birini kod yoxlayır.
import * as M from "./design_brush_model.js";
import {createDraw} from "./design_brush_draw.js";
import {MUTED, createUi, fitStage, inside, isNarrow} from "./design_ui.js";

const TABS = M.SHEETS.map(s => ({value: s.id, label: s.name}));
const START = () => ({sheet: "line", b: 0, size: 36, dish: [0, 0, 0, 0, 0], hold: {r: null, load: 0, pure: -1}, sheets: Object.fromEntries(M.SHEETS.map(s => [s.id, []]))});

export default {
    id: "design_brush", title: "Fırça emalatxanası",
    goal: "Fırçanı boyaya batırıb çəkin: izin təzyiqdən və sürətdən necə dəyişdiyini görün, əsas rənglərdən törəmə rənglər, isti-soyuq keçid, açıq və tünd çalarlar alın.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1176 : 720; }, pausable: false,
    tasks: [
        {id: "stroke", text: "İz: dəyirmi fırça ilə bir çəkişdə nazikdən qalına keçən uzun iz çəkin (qalın ucu nazik ucundan ən azı 2 dəfə enli olsun)"},
        {id: "wheel", text: "Çarx: əsas rəngləri cüt-cüt qarışdırıb narıncı, bənövşəyi və yaşıl dilimləri boyayın (hər dilimin ən azı 60 %-i)"},
        {id: "fill", text: "Forma: yarpağın ən azı 90 %-ni boyayın, kənara çıxan boya isə 5 %-dən çox olmasın"},
        {id: "gradient", text: "Keçid: beş zolağı soldan sağa isti rəngdən soyuq rəngə düzün (hər zolaq əvvəlkindən soyuq olsun)"},
        {id: "tint", text: "Çalar: bir rəngin ağla iki açıq, qara ilə iki tünd çalarını alıb beş xananı açıqdan tündə boyayın"},
        {id: "dry", text: "Faktura: quru fırça ilə zolağı elə boyayın ki, kağız tüklərin arasından görünsün (örtük 30–75 %)"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, W = stage.W, H = stage.H, unfit = fitStage(stage);
        const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)"), calm = () => !!mq?.matches;

        // ── ölçülər ──
        const L = small ? {
            paper: {x: 16, y: 146, w: 568, h: 418}, board: {x: 8, y: 634, w: 584, h: 290}, info: {x: 8, y: 998, w: 584, h: 170},
            wells: M.PAINTS.map((_, i) => ({x: 56 + i * 88, y: 676, r: 34})), jar: {x: 520, y: 676, r: 34}, dish: {x: 104, y: 834, r: 76}, hold: {x: 200, y: 760, w: 384, h: 152},
            brush: i => ({x: 16 + i * 115, y: 574, w: 108, h: 52}), undo: {x: 362, y: 574, w: 107, h: 52}, clear: {x: 477, y: 574, w: 107, h: 52},
            size: {x: 96, y: 961, w: 270, lx: 16}, wash: {x: 400, y: 936, w: 184, h: 50},
        } : {
            paper: {x: 20, y: 66, w: 760, h: 560}, board: {x: 800, y: 314, w: 384, h: 392}, info: {x: 800, y: 66, w: 384, h: 236},
            wells: M.PAINTS.map((_, i) => ({x: 838 + i * 60, y: 362, r: 26})), jar: {x: 1146, y: 362, r: 26}, dish: {x: 892, y: 528, r: 84}, hold: {x: 992, y: 446, w: 184, h: 160},
            brush: i => ({x: 20 + i * 114, y: 640, w: 108, h: 46}), undo: {x: 604, y: 640, w: 84, h: 46}, clear: {x: 696, y: 640, w: 84, h: 46},
            size: {x: 436, y: 663, w: 144, lx: 376}, wash: {x: 824, y: 640, w: 136, h: 44},
        };
        const P = L.paper, k = P.w / M.UW, D = createDraw(ctx, ui, L);

        // ── vəziyyət ──
        const st = {...START(), swirl: 0, last: -1, murky: null}, history = [], finished = new Set();
        let grid = M.newGrid(), res = {done: false, lines: []}, touchInput = false, warned = 0;
        load(ctx.saved);
        function load(sv) {
            if (!sv || typeof sv !== "object") return;
            if (M.SHEETS.some(s => s.id === sv.sheet)) st.sheet = sv.sheet;
            if ([0, 1, 2].includes(sv.b)) st.b = sv.b;
            st.size = Math.round(M.num(sv.size, M.SIZE_MIN, M.SIZE_MAX, 36));
            if (Array.isArray(sv.dish) && sv.dish.length === 5 && sv.dish.every(v => Number.isInteger(v) && v >= 0) && M.total(sv.dish) <= M.DISH_MAX) st.dish = sv.dish.slice();
            const h = sv.hold && typeof sv.hold === "object" ? sv.hold : {}, r = M.reduce(h.r);
            if (r) st.hold = {r, load: M.num(h.l, 0, 100, 0) / 100, pure: Number.isInteger(h.pure) && h.pure >= 0 && h.pure < 5 && r.join() === M.unit(h.pure).join() ? h.pure : -1};
            const all = sv.sheets && typeof sv.sheets === "object" ? sv.sheets : {};
            for (const s of M.SHEETS) {
                const list = [];
                for (const raw of Array.isArray(all[s.id]) ? all[s.id].slice(0, M.MAX_STROKES) : []) { const q = M.cleanStroke(raw); if (q && M.points(list) + q.p.length / 5 <= M.MAX_SHEET_POINTS) list.push(q); }
                st.sheets[s.id] = list;
            }
        }
        const strokes = () => st.sheets[st.sheet], sheet = () => M.SHEETS.find(s => s.id === st.sheet), held = () => (st.hold.r ? M.mixHex(st.hold.r) : null);
        const warn = text => { const now = Date.now(); if (now - warned > 1500) { warned = now; ctx.toast(text, {kind: "warn"}); sound?.play("error", {volume: 0.4}); } };
        /** Yoxlama: tapşırıq yalnız istifadəçinin öz addımından sonra sayılır (saxlanmış işi açanda təkrar bildiriş çıxmır). */
        function judge(user) {
            res = M.check(st.sheet, grid, strokes());
            const task = sheet().task;
            if (user && task && res.done && !finished.has(task)) { finished.add(task); ctx.complete?.(task); sound?.play("ding"); }
            if (!res.done) finished.delete(task);
        }
        function rebuild() { D.repaint(strokes()); grid = M.rasterize(strokes()); judge(false); }
        function touch() { refresh(); ctx.changed(); }

        // ── əməllər ──
        function setSheet(id) { if (id === st.sheet) return; st.sheet = id; c.sheet.set(id); rebuild(); ctx.announce(sheet().hint); touch(); }
        function setBrush(i) { st.b = i; c.b.set(i); touch(); }
        function dip(i) { st.hold = {r: M.unit(i), load: 1, pure: i}; sound?.play("drop", {pitch: 0.8 + i * 0.08}); touch(); }
        function dab() {
            const h = st.hold;
            if (h.pure >= 0 && h.load > 0) {
                if (M.total(st.dish) >= M.DISH_MAX) return warn(`Qab doludur: ən çoxu ${M.DISH_MAX} hissə. «Qabı yu» düyməsini basın.`);
                st.dish[h.pure]++; st.last = h.pure; st.swirl = calm() ? 0 : 1;
                const hex = M.mixHex(st.dish); table.add([M.recipeText(M.reduce(st.dish)), hex.toUpperCase(), fmt(M.lightness(hex), 0), fmt(M.temperature(hex), 2)]);
            } else if (!M.total(st.dish)) return warn("Əvvəl fırçanı boyaya batırın, sonra qaba toxunun.");
            st.hold = {r: M.reduce(st.dish), load: 1, pure: -1}; sound?.play("pop", {volume: 0.7}); touch();
        }
        function washDish() { if (!M.total(st.dish)) return; st.dish = [0, 0, 0, 0, 0]; sound?.play("pour", {volume: 0.4}); touch(); }
        function washBrush() { st.murky = held() || st.murky; st.hold = {r: null, load: 0, pure: -1}; sound?.play("pour", {volume: 0.3, pitch: 1.3}); touch(); }
        function undo() {
            const a = history.pop();
            if (a) { st.sheet = a.sheet; c.sheet.set(a.sheet); if (a.cleared) st.sheets[a.sheet] = a.cleared; else st.sheets[a.sheet].pop(); }
            else if (strokes().length) strokes().pop();
            else return ctx.toast("Geri alınacaq addım yoxdur.");
            sound?.play("tick"); rebuild(); touch();
        }
        function clear() { if (!strokes().length) return; history.push({sheet: st.sheet, cleared: strokes()}); st.sheets[st.sheet] = []; sound?.play("whoosh", {volume: 0.3}); rebuild(); touch(); }

        // ── çəkiş: siçan, barmaq və qələm ──
        const pen = e => e?.pointerType === "pen" && e.pressure > 0, toUnit = p => ({x: (p.x - P.x) / k, y: (p.y - P.y) / k});
        stage.add({z: 100, cursor: "crosshair", hit: p => inside(P, p), onPointerDown(p0, e) {
            touchInput = e?.pointerType === "touch";
            if (!st.hold.r || st.hold.load <= 0.005) { warn("Fırçada boya yoxdur: palitradan rəng götürün."); return null; }
            const list = strokes(), room = M.MAX_SHEET_POINTS - M.points(list), index = list.length;
            if (index >= M.MAX_STROKES || room < 2) { warn("Bu vərəq doludur: «Geri al» və ya «Təmizlə» ilə yer açın."); return null; }
            const tr = M.createTrace(st.b, st.size, st.hold.r, st.hold.load), u0 = toUnit(p0);
            let last = {...u0, t: e?.timeStamp ?? 0}, press = pen(e) ? M.clamp(e.pressure * 1.3, 0.1, 1) : 0.55, told = false;
            if (!tr.add(u0.x, u0.y, press)) { st.hold.load = 0; refresh(); warn("Boya qurtardı: fırçanı yenidən boyaya batırın."); return null; }
            const stop = () => { if (told) return; told = true; if (tr.ended === "empty") { sound?.play("tick", {pitch: 0.6}); ctx.toast("Boya qurtardı: fırçanı yenidən boyaya batırın."); } };
            return {
                move(p, ev) {
                    if (tr.ended || tr.count >= room) return stop();
                    const u = toUnit(p), t = ev?.timeStamp ?? last.t + 16, dt = Math.max(1, t - last.t) / 1000, want = pen(ev) ? M.clamp(ev.pressure * 1.3, 0.1, 1) : M.pressureFromSpeed(Math.hypot(u.x - last.x, u.y - last.y) / dt);
                    if (t > last.t) { press += (want - press) * 0.35; last = {...u, t}; }
                    if (tr.add(u.x, u.y, press)) { D.paintStroke(tr.stroke(), index, tr.count - 3); st.hold.load = tr.load; }
                    if (tr.ended) { st.hold.load = tr.load; stop(); }
                },
                up() {
                    const s = tr.stroke(); if (tr.count === 1) D.paintStroke(s, index); list.push(s); M.deposit(grid, s, index); history.push({sheet: st.sheet}); if (history.length > 80) history.shift();
                    st.hold.load = tr.load; judge(true); touch();
                },
            };
        }});

        // ── səhnə ──
        stage.on("update", (dt, real) => { st.swirl = Math.max(0, st.swirl - (real || dt) * 1.6); });
        stage.on("background", g => {
            const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#f4efe4"); bg.addColorStop(1, "#e4dccb"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
            D.paper(g, st.sheet); D.palette(g, st, calm() ? 0 : stage.time); D.info(g, sheet(), res, !strokes().length);
            ui.label(g, "Ölçü", L.size.lx, L.size.y + (small ? 8 : 6), {color: MUTED});
        });
        stage.on("overlay", g => { const p = stage.pointer; if (p.inside && !touchInput && inside(P, p)) D.tip(g, p.x, p.y, st, st.hold.load > 0 ? held() : null); });
        ui.tabs(TABS, () => st.sheet, setSheet);
        M.BRUSHES.forEach((b, i) => ui.button(L.brush(i), small && i === 2 ? "Quru" : b.name, () => setBrush(i), {active: () => st.b === i}));
        ui.button(L.undo, "Geri al", undo); ui.button(L.clear, "Təmizlə", clear); ui.button(L.wash, "Qabı yu", washDish);
        ui.slider({x: L.size.x, y: L.size.y, w: L.size.w, get: () => (st.size - M.SIZE_MIN) / (M.SIZE_MAX - M.SIZE_MIN), set: v => { st.size = Math.round(M.SIZE_MIN + v * (M.SIZE_MAX - M.SIZE_MIN)); c.size.set(st.size); }});
        const round = (o, fn) => stage.add({z: 200, hit: p => Math.hypot(p.x - o.x, p.y - o.y) < o.r + 7, onClick: fn});
        L.wells.forEach((w, i) => round(w, () => dip(i))); round(L.jar, washBrush); round(L.dish, dab);

        // ── panel (klaviatura ilə də işləyir) ──
        const c = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "a", label: "Fırçadakı rəng", wide: true}, {id: "b", label: "Boya ehtiyatı"}, {id: "n", label: "Çəkiş sayı"}, {id: "d", label: "Vərəqin vəziyyəti", wide: true, color: "#c2452d"}]);
        c.sheet = ctx.side.section("Vərəq").chips({options: TABS, value: st.sheet, onChange: setSheet});
        const tools = ctx.side.section("Fırça"); c.b = tools.chips({label: "Növ", options: M.BRUSHES.map((b, i) => ({value: i, label: b.name})), value: st.b, onChange: setBrush});
        c.size = tools.slider({label: "Ölçü", min: M.SIZE_MIN, max: M.SIZE_MAX, step: 1, digits: 0, value: st.size, onInput: v => { st.size = v; }, onChange: touch});
        const acts = tools.row(); acts.button({label: "Geri al", onClick: undo}); acts.button({label: "Təmizlə", onClick: clear});
        const pal = ctx.side.section("Palitra", {note: "Fırçanı boyaya batırın. Qarışdırmaq üçün boyanı qaba qatın: fırça qabdakı qarışığı götürür."});
        const pr = pal.row(); M.PAINTS.forEach((p, i) => pr.button({label: p.name, onClick: () => dip(i)}));
        const pr2 = pal.row(); pr2.button({label: "Qaba qat", kind: "primary", onClick: dab}); pr2.button({label: "Qabı yu", onClick: washDish}); pr2.button({label: "Fırçanı yu", onClick: washBrush});
        ctx.side.section("Necə işləyir").note("Dəyirmi fırçanın izi təzyiqlə genişlənir: qələmdə təzyiq ölçülür, siçan və barmaqda yavaş çəkiş bərk basmaq sayılır. Yastı fırçanın kənarı 45° əyilib: kənar boyunca nazik, eninə qalın iz qoyur. Quru fırçada boya azdır, tüklərin arasından kağız görünür. Hər çəkiş boya aparır: ehtiyat dörddə birdən azalanda iz seyrəlir, sonra kəsilir. Qabda boyalar işıq kimi yox, piqment kimi qarışır: hər dalğa üçün udma və səpilmə toplanır (Kubelka–Munk), ona görə sarı ilə göy yaşıl verir. İstilik +1 (narıncı) ilə −1 (göy) arasındadır. Yoxlama vərəqi 8 vahidlik xanalara bölüb hər xanada örtüyü və sonuncu boyanın reseptini sayır.");
        const table = ctx.bottom.table({columns: ["Qarışıq", "Rəng", "Açıqlıq L*", "İstilik"], max: 20, empty: "Hələ qarışıq yoxdur: boyanı qaba qatın."}); table.load(ctx.saved?.rows);
        function refresh() {
            const h = held(), bad = res.lines.find(l => !l.ok);
            read.set("a", h ? `${h.toUpperCase()}  ·  ${M.recipeText(st.hold.r)}` : "boya yoxdur"); read.set("b", `${Math.round(st.hold.load * 100)} %`); read.set("n", `${strokes().length} / ${M.MAX_STROKES}`);
            read.set("d", !sheet().task ? "sərbəst vərəq" : res.done ? "tapşırıq yerinə yetirilib" : bad ? bad.text : "—");
        }
        rebuild(); refresh();
        return {
            save: () => ({sheet: st.sheet, b: st.b, size: st.size, dish: st.dish.slice(), hold: {r: st.hold.r, l: Math.round(st.hold.load * 100), pure: st.hold.pure}, sheets: st.sheets, rows: table.rows().slice(-20)}),
            reset() { Object.assign(st, START(), {swirl: 0, last: -1, murky: null}); history.length = 0; finished.clear(); table.clear(); c.sheet.set(st.sheet); c.b.set(st.b); c.size.set(st.size); rebuild(); touch(); },
            /** Çəkilmiş vərəq kağız fonu ilə; boş vərəqdə null. */
            picture() {
                if (!strokes().length) return null;
                const c2 = document.createElement("canvas"), g = c2.getContext("2d"); c2.width = D.layer.width; c2.height = D.layer.height;
                g.fillStyle = "#fbf8f1"; g.fillRect(0, 0, c2.width, c2.height); g.drawImage(D.layer, 0, 0);
                return c2;
            },
            destroy() { unfit(); },
        };
    },
};
