// Dizayn · Kompozisiya və tor: elementlər kadrda sürüşdürülür, vizual çəki (sahə × tündlük) və məsafə tərəzidə moment verir;
// üçdə bir, qızıl və diaqonal xətlər, hizalanma xətlərinin sayı, boşluqla qruplaşdırma və yekun vərəq.
import * as M from "./design_layout_model.js";
import {createScene} from "./design_layout_scene.js";
import {createUi, fitStage, inside, isNarrow, show} from "./design_ui.js";

const TASK = {sym: "simmetrik", asym: "asimmetrik", focus: "diqqet", align: "xett", group: "qrup", page: "vereq"};
const ASK = {
    sym: "Eyni ölçülü cütləri qırmızı oxun iki tərəfinə, eyni hündürlüyə qoyun, başlığı isə oxun üstünə gətirin.",
    asym: "Böyük dairə oxdan aralı qalsın. Kiçik formaları o biri tərəfdə uzağa qoyub və ya tündləşdirib tərəzini düzəldin.",
    focus: "Şəkli kadrın altında sürüşdürün: yelkənli xətlərin kəsişməsinə düşsün, qabağında isə yer qalsın.",
    align: "Altı elementin altı fərqli sol kənarı var. Onları elə düzün ki, göz ən çoxu iki şaquli xətt görsün.",
    group: "Bir mövzuya aid sözləri yaxınlaşdırın, mövzuların arasını açın: dərs, vaxt və yer, qiymət.",
    page: "Hamısını birləşdirin: güc nöqtəsi, tarazlıq, bir hizalanma xətti və boşluq.",
};
const THEORY = {
    sym: "Simmetrik tarazlıqda sol və sağ bir-birinin güzgüsüdür, ona görə momentlər öz-özünə bərabərləşir. Rəsmi və sakit görünür.",
    focus: "Hərəkət edən və ya baxan fiqurun qabağına yer saxlamaq fotoqrafiyada geniş yayılmış üsuldur. Üçdə bir xətləri isə kadrı 3 × 3 bölür. Bunlar bələdçidir, məcburi qayda deyil.",
    align: "Sol kənar başqa kənara yaxınlaşanda özü yapışır. Hər yeni xətt gözə əlavə iş verir, ona görə az xətt sakit görünür.",
    group: "Göz yaxın duranları bir qrup sayır (yaxınlıq prinsipi). Yaşıl bağ eyni mövzunu, qırmızı bağ yad qonşunu göstərir.",
};

export default {
    id: "design_layout", title: "Kompozisiya və tor",
    goal: "Şəkli, başlığı, formanı və düyməni kadrda sürüşdürün: tərəzi vizual çəkini göstərir, xətlər isə diqqətin yerini tapmağa kömək edir.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1040 : 720; }, pausable: false,
    tasks: [
        {id: "simmetrik", text: "Simmetriya: iki cütü və başlığı şaquli oxa görə güzgü kimi düzün"},
        {id: "asimmetrik", text: "Asimmetriya: böyük dairəni oxdan aralı saxlayıb kiçik formalarla tərəzini düzəldin, sürüşmə ən çoxu 3 % olsun"},
        {id: "diqqet", text: "Diqqət nöqtəsi: yelkənlini üçdə bir kəsişməsinə gətirin və qabağında daha çox yer saxlayın"},
        {id: "xett", text: "Hizalanma: altı fərqli sol kənarı ən çoxu 2 xəttə salın, heç nə üst-üstə düşməsin"},
        {id: "qrup", text: "Qruplar: doqquz sözü mövzuya görə boşluqla 3 qrupa ayırın, qruplararası ara ən azı 2 dəfə geniş olsun"},
        {id: "vereq", text: "Yekun vərəq: güc nöqtəsi, tarazlıq, bir hizalanma xətti və 50–75 % boşluq şərtlərini birlikdə ödəyin"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), {small} = ui, unfit = fitStage(stage);
        const L = small ? {F: {x: 20, y: 150, w: 560, h: 560 / 1.5}, P: {x: 12, y: 648, w: 576, h: 382}, beam: 588} : {F: {x: 20, y: 68, w: 780, h: 520}, P: {x: 818, y: 68, w: 366, h: 636}, beam: 652}, {F, P} = L;
        const D = createScene(ctx, ui, L), st = M.restore(ctx.saved), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, X = P.x + 16, IW = P.w - 32, fx = kit.fx.createParticles({z: 950}); stage.add(fx);
        const live = {sel: 0, tilt: 0, rows: [], bal: null}, won = new Set(), items = () => st.items[st.scene], scene = () => M.sceneOf(st.scene), sel = () => items()[live.sel] || null, base = () => scene().items()[live.sel];
        const canTone = () => !!scene().tone && !!sel() && !sel().lock, canSize = () => !!scene().size && !!sel();

        function calc() { live.bal = M.balance(items()); live.rows = M.check(st.scene, items(), st.pan, fmt); panel(); }
        /** Tapşırıq yalnız element buraxılandan sonra yoxlanır. */
        function commit() {
            calc(); ctx.changed(); if (!M.done(live.rows)) return; ctx.complete?.(TASK[st.scene]); if (won.has(st.scene)) return; won.add(st.scene); log(); sound?.play("success");
            ["#c33b22", "#e2a42b", "#2b6ca3"].forEach((color, i) => fx.emit({x: F.x + F.w * (0.25 + i * 0.25), y: F.y + F.h * 0.4, count: 16, kind: "shard", speed: 300, spread: 5.5, life: 1.4, size: 6, color, gravity: 520, drag: 0.8}));
        }
        function log() { const b = live.bal, f = st.scene === "focus"; table.add([table.rows().length + 1, scene().title, f ? "—" : `${fmt(Math.abs(b.offset) * 100, 1)} %`, f ? "—" : M.lines(items()).length, f ? "—" : `${fmt(M.blank(items()) * 100, 0)} %`, `${live.rows.filter(r => r[0]).length} / ${live.rows.length}`]); ctx.changed(); }
        function setScene(k) { st.scene = k; live.sel = 0; c.scene.set(k); show(secEl, k !== "focus"); calc(); ctx.changed(); }
        function setGuide(k) { st.guide = k; c.guide.set(k); sound?.play("tick"); ctx.changed(); }
        function again() { if (st.scene === "focus") st.pan = {...M.PAN0}; else st.items[st.scene] = scene().items(); won.delete(st.scene); live.sel = 0; sound?.play("whoosh", {volume: 0.3}); calc(); ctx.changed(); }
        /** Elementi yerinə qoyur: kadrdan çıxmır, yaxın kənara və ya güzgü yerinə yapışır. */
        function place(e, x, y, snap = true) {
            const k = st.scene, was = e.x; let hit = false;
            if (snap && (k === "align" || k === "group" || k === "page")) { const q = M.snapLeft(items(), e, x); if (q != null) { x = q; hit = true; } }
            if (snap && k === "sym") { const m = items().find(o => o !== e && o.pair && o.pair === e.pair), q = m ? M.W - M.cx(m) - e.w / 2 : M.W / 2 - e.w / 2; if (Math.abs(x - q) < 1.2) { x = q; hit = true; } if (m && Math.abs(y - m.y) < 1.2) y = m.y; }
            e.x = M.clamp(x, 0, M.W - e.w); e.y = M.clamp(y, 0, M.H - e.h); if (hit && Math.abs(was - e.x) > 0.3) sound?.play("tick", {volume: 0.35}); calc();
        }
        const setTone = v => { if (canTone()) { sel().tone = v; calc(); } }, setSize = v => { const e = sel(), b = base(); if (!canSize()) return; const px = M.cx(e), py = M.cy(e); e.w = b.w * v; e.h = b.h * v; place(e, px - e.w / 2, py - e.h / 2, false); };
        const move = (dx, dy) => { if (st.scene === "focus") st.pan = M.clampPan({x: st.pan.x + dx, y: st.pan.y + dy}); else if (sel()) { place(sel(), sel().x + dx, sel().y + dy, false); } commit(); };

        // ── kətan: sürükləmə ──
        const unit = p => ({x: (p.x - F.x) / D.U, y: (p.y - F.y) / D.U});
        function pick(p) { const q = unit(p), list = items(); for (const pad of [0, small ? 3 : 1]) for (let i = list.length - 1; i >= 0; i--) { const e = list[i]; if (q.x >= e.x - pad && q.x <= e.x + e.w + pad && q.y >= e.y - pad && q.y <= e.y + e.h + pad) return i; } return -1; }
        stage.add({z: 100, cursor: "grab", hit: p => inside(F, p) && (st.scene === "focus" || pick(p) >= 0), onPointerDown(p0) {
            if (st.scene === "focus") { const o = {...st.pan}; return {move(p) { st.pan = M.clampPan({x: o.x + (p.x - p0.x) / D.U, y: o.y + (p.y - p0.y) / D.U}); calc(); }, up: commit}; }
            live.sel = pick(p0); const e = sel(), o = {x: e.x, y: e.y}; sound?.play("tick", {volume: 0.4}); calc(); return {move(p) { place(e, o.x + (p.x - p0.x) / D.U, o.y + (p.y - p0.y) / D.U); }, up: commit};
        }});

        // ── kətan: düymələr və sürgülər ──
        ui.tabs(M.SCENES.map(s => ({value: s.k, label: s.label})), () => st.scene, setScene);
        M.GUIDES.forEach((q, i) => ui.button(small ? {x: 26 + i * 139, y: 660, w: 131, h: 48} : {x: X + (i % 2) * 169, y: 604 + Math.floor(i / 2) * 47, w: 165, h: 41}, q.label, () => setGuide(q.value), {active: () => st.guide === q.value}));
        const sy = i => (small ? 956 + i * 48 : 500 + i * 62), sx = small ? 330 : X + 12, sw = small ? 230 : IW - 24, [ta, tb] = M.LIMIT.tone, [za, zb] = M.LIMIT.size;
        ui.slider({visible: canTone, x: sx, y: sy(0), w: sw, get: () => (sel().tone - ta) / (tb - ta), set: v => setTone(Math.round((ta + v * (tb - ta)) * 20) / 20), done: commit});
        ui.slider({visible: canSize, x: sx, y: sy(1), w: sw, get: () => (sel().w / base().w - za) / (zb - za), set: v => setSize(Math.round((za + v * (zb - za)) * 20) / 20), done: commit});
        stage.on("update", (_dt, real) => { const want = st.scene === "focus" ? 0 : Math.max(-0.055, Math.min(0.055, live.bal.offset * 0.35)); live.tilt += (want - live.tilt) * Math.min(1, real * 7); });
        stage.on("background", g => {
            D.background(g); D.canvas(g, st, stage.time); D.guides(g, st.guide); D.layers(g, st, sel(), live.bal, live.rows); if (st.scene === "focus") D.lead(g, st); else D.scale(g, st, live.bal, live.tilt);
            const names = [`Tündlük ${sel() ? fmt(sel().tone * 100, 0) : 0} %`, `Ölçü ${canSize() ? fmt(sel().w / base().w * 100, 0) : 100} %`];
            if (small) {
                D.checks(g, live.rows, X, 722, IW, 38); const y = 722 + live.rows.length * 38 + 24; if (st.scene !== "page") { const q = ui.para(g, ASK[st.scene], X, y, IW, {size: 22, lh: 1.2, color: "#1f2a37"}); if (THEORY[st.scene]) ui.para(g, THEORY[st.scene], X, q + 8, IW, {size: 22, lh: 1.2}); }
                if (st.scene === "asym" && !canTone()) ui.label(g, "Kiçik formaya toxunsanız, tündlüyü açılar.", X, 964, {size: 22}); [canTone(), canSize()].forEach((on, i) => { if (on) ui.label(g, names[i], X, sy(i) + 8, {size: 22}); }); return;
            }
            ui.label(g, scene().title, X, 100, {size: 19, weight: 800}); const y = ui.para(g, ASK[st.scene], X, 128, IW, {size: 16}); D.checks(g, live.rows, X, y + 4, IW, 42);
            if (THEORY[st.scene]) ui.para(g, THEORY[st.scene], X, y + live.rows.length * 42 + 34, IW, {size: 15.5});
            if (st.scene === "asym") { ui.para(g, "Moment = çəki × oxdan məsafə. Çəki isə sahə × tündlükdür: kiçik tünd forma uzaqda böyük açıq formanı saxlaya bilir.", X, y + 160, IW, {size: 15.5}); if (!canTone()) ui.para(g, "Kiçik formaya toxunsanız, burada onun tündlüyünü dəyişə bilərsiniz.", X, 492, IW, {size: 15.5}); }
            [canTone(), canSize()].forEach((on, i) => { if (on) ui.label(g, names[i], X, sy(i) - 20, {size: 16}); });
        });

        // ── yan panel ──
        const c = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "sel", label: "Seçilmiş element", wide: true}, {id: "off", label: "Tarazlıqdan sürüşmə", color: "#c2452d"}, {id: "mom", label: "Moment: sol / sağ"}, {id: "lines", label: "Sol kənar xətləri"}, {id: "blank", label: "Boşluq", color: "#2b6ca3"}, {id: "ok", label: "Şərtlər", wide: true, color: "#2f7d5b"}]);
        const top = ctx.side.section("Səhnə"); c.scene = top.chips({options: M.SCENES.map(s => ({value: s.k, label: s.label})), value: st.scene, onChange: setScene}); c.guide = top.chips({label: "Köməkçi xətlər", options: M.GUIDES, value: st.guide, onChange: setGuide}); const tr = top.row(); tr.button({label: "Səhnəni yenidən başla", onClick: again}); tr.button({label: "Jurnala yaz", onClick: log});
        const secEl = ctx.side.section("Seçilmiş element"), er = secEl.row(); er.button({label: "Əvvəlki", onClick: () => { live.sel = (live.sel + items().length - 1) % items().length; calc(); }}); er.button({label: "Növbəti", onClick: () => { live.sel = (live.sel + 1) % items().length; calc(); }});
        c.x = secEl.slider({label: "Soldan", min: 0, max: 120, step: 0.5, digits: 1, unit: "vahid", onInput: v => { if (sel()) place(sel(), v, sel().y, false); }, onChange: commit}); c.y = secEl.slider({label: "Yuxarıdan", min: 0, max: 80, step: 0.5, digits: 1, unit: "vahid", onInput: v => { if (sel()) place(sel(), sel().x, v, false); }, onChange: commit});
        c.tone = secEl.slider({label: "Tündlük", min: ta, max: tb, step: 0.05, format: v => `${fmt(v * 100, 0)} %`, onInput: setTone, onChange: commit}); c.size = secEl.slider({label: "Ölçü", min: za, max: zb, step: 0.05, value: 1, format: v => `${fmt(v * 100, 0)} %`, onInput: setSize, onChange: commit});
        ctx.side.section("Necə işləyir").note("Kadr 120 × 80 vahiddir. Vizual çəki = sahə × tündlük, moment = çəki × mərkəzin oxdan məsafəsi. Sürüşmə ağırlıq mərkəzinin oxdan uzaqlığının kadrın yarı eninə nisbətidir. Qızıl bölgü 0,618 : 0,382, üçdə bir isə 0,667 : 0,333 nisbətindədir. Rəng, üz və məna da diqqəti çəkir, amma bu sadə model onları saymır. Hədlər tapşırığın şərtidir, zövq qanunu deyil. Klaviaturada oxlar seçilmiş elementi 1 vahid sürüşdürür.");
        const chart = ctx.bottom.chart({title: "Çəki və məsafə: hər nöqtə bir elementdir", x: {label: "oxdan məsafə", min: -60, max: 60}, y: {label: "çəki", min: 0}, series: [{id: "all", color: "#64748b", type: "dots"}, {id: "sel", color: "#c2452d", type: "dots"}]}), table = ctx.bottom.table({columns: ["№", "Səhnə", "Sürüşmə", "Xətt", "Boşluq", "Şərtlər"], max: 30}); table.load(sv.rows);
        function panel() {
            const e = sel(), b = live.bal, f = st.scene === "focus", q = M.boat(st.pan), ok = live.rows.filter(r => r[0]).length;
            read.set("sel", f ? `Yelkənli: ${fmt(q.x, 1)}; ${fmt(q.y, 1)}` : e ? `${M.nameOf(items(), e)}: çəki ${fmt(M.mass(e), 1)}` : "—"); read.set("off", f ? "—" : `${fmt(Math.abs(b.offset) * 100, 1)} % ${b.offset > 0.002 ? "sağa" : b.offset < -0.002 ? "sola" : ""}`); read.set("mom", f ? "—" : `${fmt(b.left, 0)} / ${fmt(b.right, 0)}`); read.set("lines", f ? "—" : String(M.lines(items()).length)); read.set("blank", f ? "—" : `${fmt(M.blank(items()) * 100, 0)} %`);
            read.set("ok", `${ok} / ${live.rows.length}. ${live.rows.find(r => !r[0])?.[1] || "Səhnə hazırdır"}`); if (e) { c.x.set(e.x); c.y.set(e.y); c.tone.set(e.tone); c.size.set(e.w / base().w); } c.tone.disable(!canTone()); c.size.disable(!canSize());
            chart.set("all", items().map(o => [M.cx(o) - M.W / 2, M.mass(o)])); chart.set("sel", e ? [[M.cx(e) - M.W / 2, M.mass(e)]] : []);
        }
        const onKey = e => { const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key]; if (d) { e.preventDefault(); move(...d); } }; stage.canvas.addEventListener("keydown", onKey);
        show(secEl, st.scene !== "focus"); calc(); live.tilt = 0;
        return {
            picture: () => D.picture(st),
            save: () => ({scene: st.scene, guide: st.guide, pan: {...st.pan}, items: JSON.parse(JSON.stringify(st.items)), rows: table.rows()}),
            reset() { Object.assign(st, M.START()); won.clear(); table.clear(); c.guide.set("none"); setScene("sym"); },
            destroy() { unfit(); stage.canvas.removeEventListener("keydown", onKey); },
        };
    },
};
