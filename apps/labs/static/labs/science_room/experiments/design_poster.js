// Dizayn · Plakat və tipoqrafika: A2 plakatın iş masası. Bloklar sürüşdürülür və ölçülür, tor, şrift şkalası, sətir,
// kontrast, boşluq və «gözü qıyanda» ilk görünən yer dərhal hesablanır, sonda sifarişçi plakatı qəbul edir.
import * as M from "./design_poster_model.js";
import {createDraw, createType, paintPoster} from "./design_poster_draw.js";
import {createUi, fitStage, inside, isNarrow, offscreen, savePng, show} from "./design_ui.js";

const VIEWS = [{value: "type", label: "Şrift"}, {value: "grid", label: "Tor"}, {value: "squint", label: "Gözü qıy"}, {value: "space", label: "Boşluq"}], ALIGN = {left: "Sola", center: "Ortaya", right: "Sağa"};
const TIPS = {
    margin: "«Tor» görünüşünü açın: kənar boşluğu 20 mm və ya daha çox edin, mətnləri göy çərçivənin içinə çəkin.", align: "Blokları sütunların başına yapışdırın və eninə uzadıb sütunun sonunda saxlayın. Hamısı eyni kənardan başlasa, göz bir xətt görür.",
    scale: "Bloku seçin, sonra «Şrift» görünüşündə şkalanın bir pilləsinə toxunun. Ən azı 4 müxtəlif pillə lazımdır.", line: "Oxu mətninin sağ tutacağını çəkin: sətir çox uzundursa daraldın. Sətir aralığını 120–150 % edin.",
    contrast: "Solğun mətni seçib başqa rəng verin. Şəklin üstünə düşən mətndə altdakı rəng də hesaba girir.", order: "«Gözü qıy» görünüşünə baxın: birinci və ikinci görünməli olan mətnləri böyüdün, qalanlarını kiçildin.",
    space: "Blokların arasını açın və ya kiçildin: boş yer plakatın nəfəsidir.", far: "Baş hərf nə qədər hündürdürsə, o qədər uzaqdan oxunur. Başlığı daha yuxarı pilləyə qoyun.", focus: "Şəklin mərkəzini üçdə bir və ya qızıl bölgü xətlərinin kəsişməsinə gətirin («Tor» görünüşü).",
};

export default {
    id: "design_poster", title: "Plakat və tipoqrafika",
    goal: "Tor, şrift şkalası, kontrast və boşluqla plakat yığın: gözün əvvəl nəyi gördüyünü ölçüb sifarişi təhvil verin.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1040 : 720; }, pausable: false,
    tasks: [
        {id: "grid", text: "Tor: kənar boşluğu ən azı 20 mm edin, 5 mətnin hamısını onun içində sütunlara düzün, ən çoxu 2 düzülmə xətti qalsın"},
        {id: "scale", text: "Şrift şkalası: 5 mətnin hamısını şkalanın pillələrinə qoyun, ən azı 4 müxtəlif pillə işlənsin"},
        {id: "reading", text: "Oxu mətni: bir sətirdə 45–75 işarə olsun, sətir aralığı isə 120–150 %"},
        {id: "contrast", text: "Kontrast: hər mətn altındakı rəngdən ən azı 4,5 : 1, oxu mətni 7 : 1 seçilsin, 2 və ya daha çox mürəkkəb rəngi işlənsin"},
        {id: "squint", text: "«Gözü qıy» görünüşündə sifarişin istədiyi iki mətni 1-ci və 2-ci yerə çıxarın, birinci ən azı 1,2 dəfə güclü olsun"},
        {id: "brief", text: "Sifarişi təhvil verin: 9 şərtin hamısını ödəyən plakatı sifarişçiyə göstərib «Qəbul edildi» möhürünü alın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, W = stage.W, H = stage.H, unfit = fitStage(stage), type = createType();
        const L = small ? {P: {x: 16, y: 156, k: 1}, mat: {x: 6, y: 148, w: 440, h: 610}, mid: {x: 10, y: 766, w: 580, h: 264}, brief: {x: 12, y: 146, w: 576, h: 884}} : {P: {x: 54, y: 98, k: 1}, mat: {x: 16, y: 66, w: 480, h: 642}, mid: {x: 510, y: 66, w: 290, h: 642}, brief: {x: 814, y: 66, w: 370, h: 642}};
        L.row = i => (small ? {x: 38, y: 262 + i * 74, w: 524, h: 74} : {x: 838, y: 152 + i * 53, w: 322, h: 53}); const X = L.mid.x + 14, IW = L.mid.w - 28, D = createDraw(ctx, ui, L);
        const st = {...M.restore(ctx.saved), view: "type", sel: "title", snap: true, guide: "third"}, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const views = small ? [...VIEWS, {value: "brief", label: "Sifariş"}] : VIEWS; if (views.some(v => v.value === sv.view)) st.view = sv.view; if (M.ALL.includes(sv.sel)) st.sel = sv.sel; if (sv.snap === false) st.snap = false; if (["none", "third", "gold"].includes(sv.guide)) st.guide = sv.guide;
        const fx = {squint: 0, stamp: 0}, parts = kit.fx.createParticles({z: 950}); stage.add(parts); let lay = {}, res = null, m = {contrast: {}, weights: {}, free: 0, cap: {}}, drag = null, dirty = true, user = false, wait = 0, hover = null, undo = [], passed = 0;
        const br = () => M.BRIEFS[st.brief], B = () => st.blocks[st.sel], isText = () => st.sel !== "art", bigView = () => small && st.view === "brief", is = v => () => st.view === v;

        // ── ölçmə: 1 piksel = 1 mm rastr; hər blok növbə ilə götürülüb fərq hesablanır ──
        const ras = offscreen(M.A2.w, M.A2.h).getContext("2d", {willReadFrequently: true}), shoot = o => { paintPoster(ras, st, lay, kit.fx.mix, o); return ras.getImageData(0, 0, M.A2.w, M.A2.h).data; };
        function relay() { for (const k of M.KEYS) { m.cap[k] = type.cap(st.blocks[k]); lay[k] = M.layout(st.blocks[k], br().text[k], type.em, m.cap[k]); } m.lay = lay; }
        function measure(full) {
            const bare = shoot({texts: false}), blurred = M.blur(shoot({}), M.A2.w, M.A2.h, 3, 3); for (const k of M.KEYS) m.contrast[k] = M.textContrast(br().inks[st.blocks[k].color], lay[k].rows, bare, M.A2.w, M.A2.h);
            if (full) for (const k of M.ALL) m.weights[k] = M.energy(blurred, M.blur(shoot({skip: k}), M.A2.w, M.A2.h, 3, 3)); D.setSquint(blurred);
            const a = st.blocks.art, ws = M.whiteSpace([{x: a.x, y: a.y, w: a.w, h: a.w, round: true}, ...M.KEYS.flatMap(k => lay[k].rows)]); m.free = ws.free; D.setSpace(ws); res = M.inspect(st, m, br()); passed = M.CHECKS.filter(k => res.ok[k]).length;
        }
        function tasks() {
            const o = res.ok; if (o.margin && o.align) ctx.complete?.("grid"); if (o.scale) ctx.complete?.("scale"); if (o.line) ctx.complete?.("reading");
            if (o.contrast && new Set(M.KEYS.map(k => st.blocks[k].color)).size > 1) ctx.complete?.("contrast"); if (o.order && st.view === "squint") ctx.complete?.("squint");
        }
        /** Hər dəyişiklikdən sonra: yerləşmə dərhal, ağır ölçmə növbəti kadrda. */
        function touch(byUser = true) { relay(); dirty = true; fx.stamp = 0; if (byUser) { user = true; ctx.changed(); } }
        const pack = () => JSON.stringify({brief: st.brief, paper: st.paper, grid: st.grid, base: st.base, ratio: st.ratio, blocks: st.blocks});
        function mark() { const p = pack(); if (undo.at(-1) !== p) undo.push(p); if (undo.length > 60) undo.shift(); }
        function back() { let p = undo.pop(); if (p === pack()) p = undo.pop(); if (!p) return ctx.toast("Geri alınacaq dəyişiklik yoxdur."); Object.assign(st, M.restore(JSON.parse(p))); syncAll(); touch(); }
        const act = fn => { mark(); fn(); syncAll(); touch(); };

        // ── əməllər ──
        const setSize = (b, v) => { b.size = M.clamp(v, ...M.LIMIT.size); };
        function toStep(n) { if (!isText()) return ctx.toast("Əvvəl plakatda bir mətnə toxunun.", {kind: "warn"}); act(() => setSize(B(), M.stepSize(st.base, st.ratio, n))); sound?.play("tick", {pitch: 0.7 + n * 0.09}); }
        /** Şkala dəyişəndə pillədə oturan mətnlər öz pilləsində qalır, ölçüləri yenilənir. */
        function rescale(base, ratio) { const keep = M.KEYS.map(k => [k, M.stepOf(st.blocks[k].size, st.base, st.ratio), M.onScale(st.blocks[k].size, st.base, st.ratio)]); st.base = base; st.ratio = ratio; for (const [k, s, on] of keep) if (on) setSize(st.blocks[k], M.stepSize(base, ratio, s.n)); }
        /** Tor dəyişəndə sütunlara oturmuş mətnlər də onunla köçür. */
        function regrid(ch) { const old = M.columns(st.grid), on = M.KEYS.filter(k => M.onGrid(st.blocks[k], st.grid)).map(k => { const b = st.blocks[k], n = old.length; return [b, old.findIndex(c => Math.abs(c.x - b.x) <= 0.6) / n, (old.findIndex(c => Math.abs(c.r - b.x - b.w) <= 0.6) + 1) / n]; }); Object.assign(st.grid, ch); const c = M.columns(st.grid), n = c.length; for (const [b, p, q] of on) { const i = Math.min(n - 1, Math.round(p * n)), j = Math.max(i, Math.round(q * n) - 1); b.x = c[i].x; b.w = c[j].r - c[i].x; } }
        function select(k) { st.sel = k; syncAll(); }
        function setView(v) { if (v !== st.view) fresh = false; st.view = v; c.view.set(v); for (const k in secs) show(secs[k], k === v); stage.tween(fx, {squint: v === "squint" ? 1 : 0}, 0.55); if (v === "squint") sound?.play("whoosh", {volume: 0.25, pitch: 0.7}); dirty = user = true; ctx.changed(); }
        function setBrief(i) { act(() => { st.brief = i; }); ctx.toast(`Yeni sifariş: ${br().name}. Plakatın düzülüşü qaldı, mətnlər və rənglər dəyişdi.`); }
        function submit() {
            measure(true); tasks(); if (passed === M.CHECKS.length) { fx.stamp = 0.001; stage.tween(fx, {stamp: 1}, 0.4); sound?.play("thud"); setTimeout(() => sound?.play("ding"), 260); stage.shake(3, 0.2); const {x, y, w, h} = L.brief; [["#c33b22", -1], ["#e2a42b", 1], ["#3f8a6b", 0]].forEach(([color, s]) => parts.emit({x: x + w / 2 + s * 70, y: y + h / 2, count: 26, kind: "shard", speed: 330, spread: 5.5, life: 1.7, size: 6, color, gravity: 520, drag: 0.8})); ctx.complete?.("brief"); log(); ctx.toast("Sifarişçi plakatı qəbul etdi. Onu şəkil kimi saxlaya bilərsiniz.", {kind: "ok"}); }
            else { sound?.play("error", {volume: 0.6}); const bad = M.CHECKS.find(k => !res.ok[k]); ctx.toast(`Hələ ${M.CHECKS.length - passed} şərt ödənmir. ${TIPS[bad]}`, {kind: "warn"}); }
        }
        function picture() { const s = 4, c2 = offscreen(M.A2.w * s, M.A2.h * s), g = c2.getContext("2d"); g.scale(s, s); paintPoster(g, st, lay, kit.fx.mix); return c2; }
        const exportPng = () => savePng(picture(), "plakat.png", ctx);
        function log() { measure(true); table.add([table.rows().length + 1, `${fmt(st.blocks.title.size, 0)} / ${fmt(st.blocks.body.size, 0)} pt`, fmt(st.ratio, 3), `${fmt(res.chars, 0)}; ${fmt(st.blocks.body.lead * 100, 0)} %`, `${fmt(Math.min(...Object.values(m.contrast)), 1)} : 1`, res.order.slice(0, 2).map(k => M.NAMES[k].toLowerCase()).join(", "), `${fmt(m.free * 100, 0)} %`, `${passed} / 9`]); ctx.changed(); }

        // ── səhnə ──
        function checkRows() {
            const o = res.ok, b = br(), W1 = Math.min(...M.KEYS.filter(k => k !== "body").map(k => m.contrast[k])); return [
                ["margin", "Kənar boşluq ən azı 20 mm", `${fmt(st.grid.margin, 0)} mm${res.out.length ? `, çıxır: ${res.out.map(k => M.NAMES[k].toLowerCase()).slice(0, 2).join(", ")}${res.out.length > 2 ? "…" : ""}` : ", hamısı içəridədir"}`],
                ["align", "Sütunlara düzülüb, 2 xəttdən çox yox", `${res.axes.length} xətt, tordan kənar: ${res.offGrid.length}`], ["scale", "Ölçülər şkaladandır, 4 pillə", `şkalada ${5 - res.offScale.length} / 5 mətn, ${res.steps} pillə`],
                ["line", "Sətirdə 45–75 işarə, aralıq 120–150 %", `${fmt(res.chars, 0)} işarə, ${fmt(st.blocks.body.lead * 100, 0)} %`], ["contrast", "Kontrast 4,5 : 1, oxu mətni 7 : 1", `ən zəifi ${fmt(W1, 1)}, oxu mətni ${fmt(m.contrast.body, 1)}`],
                ["order", `Göz: ${b.order.map(k => M.NAMES[k].toLowerCase()).join(", sonra ")}`, `indi: ${res.order.slice(0, 2).map(k => M.NAMES[k].toLowerCase()).join(", sonra ")} (${fmt(res.lead, 1)} dəfə)`], ["space", `Boş sahə ən azı ${Math.round(b.free * 100)} %, ara 5 mm`, `${fmt(m.free * 100, 0)} %, ən dar ara ${fmt(res.gap.d, 0)} mm`],
                ["far", `Başlıq ${b.title} m-dən, mətn ${b.body} m-dən oxunur`, `${fmt(res.dT, 1)} m və ${fmt(res.dB, 1)} m`], ["focus", "Şəkil güc nöqtəsindədir (15 mm)", `ən yaxın nöqtəyə ${fmt(res.focus, 0)} mm`],
            ].map(([k, text, value]) => ({k, text, value, ok: o[k]}));
        }
        stage.on("update", (_dt, real) => { wait -= real; if (dirty && wait <= 0) { const live = !drag || st.view === "squint"; measure(live); wait = drag ? 0.12 : 0; if (!drag || live) dirty = false; if (!drag && user) { user = false; tasks(); } if (!drag) panel(); rows = checkRows(); } });
        let rows = [];
        stage.on("background", g => {
            D.background(g); if (bigView()) { D.clipboard(g, st, res, rows, fx.stamp); return; }
            D.poster(g, st, lay); if (fx.squint > 0.01) D.squint(g, st, lay, res, fx.squint, stage.time); else { if (st.view === "grid") D.grid(g, st, res, st.guide); if (st.view === "space") D.space(g, lay, res); }
            const p = stage.pointer; hover = p.inside && !drag ? pick(p) : null; D.selection(g, st, lay, hover); if (fresh) invite(g); D.sheet(g, L.mid); if (small) D.sheet(g, {x: 452, y: 148, w: 140, h: 610}); else D.clipboard(g, st, res, rows, fx.stamp);
            const y0 = L.mid.y + (small ? 32 : 30), title = {type: "Şrift şkalası", grid: "Tor və güc nöqtələri", squint: "Göz nəyi əvvəl görür", space: "Boşluq və oxunma məsafəsi"}[st.view]; if (!small) ui.label(g, title, X, y0, {size: 18, weight: 800}); ({type: drawType, grid: drawGrid, squint: drawSquint, space: drawSpace})[st.view]?.(g, y0);
        });
        const topStep = () => M.STEPS.findLast(usable) ?? 0, stepRect = n => { const i = n - M.STEPS[0]; return small ? {x: X + (i % 5) * 111, y: 778 + Math.floor(i / 5) * 56, w: 106, h: 50} : {x: X, y: 104 + (topStep() - n) * 34, w: IW, h: 34}; }, sizeAt = n => M.stepSize(st.base, st.ratio, n), usable = n => sizeAt(n) <= M.LIMIT.size[1];
        function drawType(g) {
            const at = {}; for (const k of M.KEYS) { const s = M.stepOf(st.blocks[k].size, st.base, st.ratio), n = M.clamp(s.n, -1, 8); (at[n] ??= []).push({k, on: M.onScale(st.blocks[k].size, st.base, st.ratio)}); }
            for (const n of M.STEPS) { const r = stepRect(n), pt = sizeAt(n), cur = isText() && M.onScale(B().size, st.base, st.ratio) && M.stepOf(B().size, st.base, st.ratio).n === n, hot = inside(r, stage.pointer) && stage.pointer.inside && usable(n); if (!usable(n)) continue;
                g.fillStyle = cur ? "#1f2a37" : hot ? "#efe6d3" : small ? "#f3ecdd" : n % 2 ? "rgba(120,90,40,.05)" : "rgba(0,0,0,0)"; kit.draw.roundRect(g, r.x, r.y, r.w, r.h, 7); g.fill(); const col = cur ? "#fff" : "#1f2a37";
                if (small) { ui.label(g, `${fmt(pt, 0)} pt`, r.x + r.w / 2, r.y + 33, {align: "center", size: 21, color: col}); if (at[n]) { g.fillStyle = at[n].some(a => a.on) ? D.GREEN : D.RED; g.beginPath(); g.arc(r.x + r.w - 10, r.y + 10, 5, 0, 6.3); g.fill(); } continue; }
                const cy = r.y + 17; ui.label(g, fmt(pt, 0), r.x + 34, cy + 5, {size: 14.5, align: "right", color: col}); g.save(); g.beginPath(); g.rect(r.x + 42, r.y + 1, 66, 32); g.clip(); g.fillStyle = col; g.font = ui.font(Math.min(34, 7 + pt * 0.16), 800); g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("Aə", r.x + 46, cy + 1); g.restore();
                const list = at[n]; if (list) { const good = list.filter(a => a.on).map(a => M.NAMES[a.k]), off = list.filter(a => !a.on).map(a => `${M.NAMES[a.k]} ${fmt(st.blocks[a.k].size, 0)}`); g.font = ui.font(13, 700); const s = [...good, ...off].join(", "); let t = s; while (g.measureText(t).width > 146 && t.length > 4) t = t.slice(0, -2); ui.label(g, t === s ? s : t + "…", r.x + r.w - 6, cy + 5, {size: 13, align: "right", color: cur ? "#d9f2e4" : off.length ? "#a3341e" : D.GREEN}); }
            }
            if (small) return ui.label(g, `Sətir aralığı ${isText() ? fmt(B().lead * 100, 0) + " %" : "—"}`, X, 1016, {size: 20});
            ui.label(g, `Seçilib: ${M.NAMES[st.sel]}${isText() ? `, ${fmt(B().size, 0)} pt` : `, ${fmt(B().w, 0)} mm`}`, X, 520, {size: 16, weight: 800}); if (isText()) ui.label(g, `Sətir aralığı ${fmt(B().lead * 100, 0)} %`, X, 664, {size: 14.5});
        }
        function drawGrid(g, y0) { const s = small ? 21 : 15.5, gr = st.grid; if (small) { [["Kənar", gr.margin, 806], ["Ara", gr.gut, 856]].forEach(([n, v, y]) => ui.label(g, `${n} ${fmt(v, 0)} mm`, X, y, {size: s})); ui.label(g, `Sütun: ${gr.cols}. Düzülmə xətti: ${res.axes.length}`, X, 906, {size: s}); return; }
            ui.label(g, `Kənar boşluq ${fmt(gr.margin, 0)} mm`, X, y0 + 38, {size: s}); ui.label(g, `Sütunların arası ${fmt(gr.gut, 0)} mm`, X, y0 + 104, {size: s}); ui.label(g, `Sütun: ${gr.cols}`, X, y0 + 188, {size: s}); ui.label(g, "Köməkçi bölgü", X, y0 + 236, {size: s});
            const y = ui.para(g, `Qırmızı xətlər gözün gördüyü düzülmədir: indi ${res.axes.length} xətt var. Nə qədər az olsa, plakat o qədər sakit görünür.`, X, y0 + 374, IW, {size: 15}); ui.para(g, `Şəklin mərkəzi ən yaxın güc nöqtəsindən ${fmt(res.focus, 0)} mm uzaqdır. Güc nöqtəsi üçdə bir və ya qızıl bölgü (0,618) xətlərinin kəsişməsidir.`, X, y + 14, IW, {size: 15}); }
        function drawSquint(g, y0) {
            const max = Math.max(...M.KEYS.map(k => m.weights[k]), 1e-6), list = [...res.order, "art"].map((k, i) => ({name: small || i > 4 ? (i > 4 ? "Şəkil" : `${i + 1}. ${M.NAMES[k]}`) : `${i + 1}. ${M.NAMES[k] === "Alt başlıq" ? "Alt başl." : M.NAMES[k] === "Oxu mətni" ? "Oxu m." : M.NAMES[k]}`, v: m.weights[k] / max, text: k === "art" ? `${fmt(m.weights[k] / max, 1)} ×` : `${fmt(m.weights[k] / max * 100, 0)} %`, on: br().order.includes(k)}));
            if (small) return D.bars(g, {x: X, y: 776, w: IW, h: 246}, list, D.RED); D.bars(g, {x: X, y: y0 + 18, w: IW, h: 252}, list, D.RED);
            let y = ui.para(g, `Sifarişə görə göz əvvəl ${br().order.map(k => M.NAMES[k].toLowerCase()).join(", sonra ")} görməlidir. Qırmızı zolaqlar həmin mətnlərdir.`, X, y0 + 306, IW, {size: 15}); y = ui.para(g, "Zolaq nəyi göstərir: plakat bulanıqlaşdırılır, blok götürülür və şəklin nə qədər dəyişdiyi ölçülür. İri və tünd blok ağır, kiçik və solğun blok yüngüldür.", X, y + 14, IW, {size: 15}); ui.para(g, "Bloku elə bu görünüşdə çəkib böyütmək olar.", X, y + 14, IW, {size: 15});
        }
        function drawSpace(g, y0) {
            const list = M.KEYS.map(k => { const d = M.readFrom(st.blocks[k].size, m.cap[k]); return {name: small ? M.NAMES[k] : {sub: "Alt başl.", body: "Oxu m."}[k] || M.NAMES[k], v: d / 8, text: `${fmt(d, 1)} m`, on: k === "title" || k === "body"}; });
            if (small) { ui.label(g, `Boş sahə ${fmt(m.free * 100, 0)} %, ən dar ara ${fmt(res.gap.d, 0)} mm`, X, 800, {size: 22, weight: 800}); return D.bars(g, {x: X, y: 812, w: IW, h: 210}, list, "#1f78a4"); }
            ui.label(g, `${fmt(m.free * 100, 0)} %`, X, y0 + 62, {size: 44, weight: 800, color: m.free >= br().free ? D.GREEN : "#a3341e"}); ui.label(g, "sahə boşdur", X + 112, y0 + 42, {size: 15}); ui.label(g, `ən dar ara ${fmt(res.gap.d, 0)} mm`, X + 112, y0 + 62, {size: 15, color: res.gap.d >= 5 ? D.GREEN : "#a3341e"});
            ui.label(g, "Neçə metrdən rahat oxunur", X, y0 + 106, {size: 16, weight: 800}); D.bars(g, {x: X, y: y0 + 116, w: IW, h: 180}, list, "#1f78a4"); const y = ui.para(g, "Qırmızı ləkə tutulmuş, mavi boş yerdir. Boş yer itki deyil: mətni qruplara ayırır və başlığı gücləndirir.", X, y0 + 330, IW, {size: 15}); const y2 = ui.para(g, "Məsafə baş hərfin hündürlüyündən hesablanır: rahat oxumaq üçün hərf gözə 20 bucaq dəqiqəsi böyüklükdə görünməlidir.", X, y + 12, IW, {size: 15}); D.walk(g, {x: X, y: Math.max(y2 + 8, 596), w: IW, h: 96}, M.readFrom(st.blocks.title.size, m.cap.title), M.readFrom(st.blocks.body.size, m.cap.body), br());
        }

        // ── bloklarla iş ──
        let fresh = !ctx.saved;
        function invite(g) { const s = Math.sin(stage.time * 3) * 5, p = D.px(74, 128); g.fillStyle = "rgba(31,42,55,.9)"; kit.draw.roundRect(g, p.x, p.y, small ? 300 : 236, small ? 44 : 34, 9); g.fill(); ui.label(g, "Başlığı tutub çəkin", p.x + (small ? 150 : 118), p.y + (small ? 30 : 23), {align: "center", color: "#fff", size: small ? 23 : 16}); kit.draw.arrow(g, p.x + 60, p.y - 4, p.x + 60 + s, p.y - 36 - s, "#c2452d", 3.5); }
        const local = p => ({x: (p.x - L.P.x) / L.P.k, y: (p.y - L.P.y) / L.P.k}), hOf = k => (k === "art" ? st.blocks.art.w : lay[k].h);
        function pick(p) { if (bigView() || p.x < L.mat.x || p.x > L.mat.x + L.mat.w || p.y < L.mat.y || p.y > L.mat.y + L.mat.h) return null; const q = local(p); const hit = k => { const l = lay[k], pad = Math.max(3, (34 - (l.y1 - l.y0)) / 2); return q.x > l.x0 - 6 && q.x < l.x1 + 6 && q.y > l.y0 - pad && q.y < l.y1 + pad; }; if (isText() && hit(st.sel)) return st.sel; const t = M.KEYS.filter(hit).sort((a, b) => lay[a].h - lay[b].h)[0]; if (t) return t; const a = st.blocks.art; return Math.hypot(q.x - a.x - a.w / 2, q.y - a.y - a.w / 2) < a.w / 2 ? "art" : null; }
        function begin() { mark(); drag = {}; fresh = false; } const end = () => { drag = null; syncAll(); touch(); };
        stage.add({z: 100, cursor: "grab", hit: p => !!pick(p), onPointerDown(p0) {
            select(pick(p0)); begin(); const b = B(), o = {x: b.x, y: b.y}; let last = b.x; return {move(p) {
                let x = o.x + (p.x - p0.x) / L.P.k, y = o.y + (p.y - p0.y) / L.P.k; if (st.snap && isText()) { const s = M.snapX(x, st.grid, 6); x = s === x ? M.snapRight(x + b.w, st.grid, 6) - b.w : s; y = Math.round(y); } if (st.snap && !isText()) for (const q of [...M.powerPoints("third"), ...M.powerPoints("gold")]) if (Math.hypot(q.x - x - b.w / 2, q.y - y - b.w / 2) < 6) { x = q.x - b.w / 2; y = q.y - b.w / 2; }
                b.x = M.clamp(x, -b.w * 0.6, M.A2.w - 30); b.y = M.clamp(y, -20, M.A2.h - 12); if (b.x !== last && M.columns(st.grid).some(c => c.x === b.x)) sound?.play("tick", {volume: 0.35}); last = b.x; touch(false);
            }, up: end};
        }});
        const editable = () => !bigView() && fx.squint < 2;
        const hv = {z: 520, r: small ? 15 : 8, color: "#1769a0", done: () => {}};
        const grip = (visible, pos, move, cursor) => { const h = ui.handle({...hv, cursor, visible: () => editable() && visible(), pos, set() {}}); h.onPointerDown = p0 => { begin(); const b = {...B()}, q = pos(), dx = q.x - p0.x, dy = q.y - p0.y; return {move(p) { move(local({x: p.x + dx, y: p.y + dy}), b); touch(false); }, up: end}; }; return h; };
        const cl = (x, y) => { const p = D.px(x, y); return {x: M.clamp(p.x, L.mat.x + 14, L.mat.x + L.mat.w - 14), y: M.clamp(p.y, L.mat.y + 14, L.mat.y + L.mat.h - 14)}; };
        grip(isText, () => cl(B().x + B().w, B().y + hOf(st.sel) / 2 - (lay[st.sel]?.lines.length < 2 ? 6 : 0)), p => { const b = B(); let r = p.x; if (st.snap) r = M.snapRight(r, st.grid, 7); b.w = M.clamp(r - b.x, ...M.LIMIT.w); }, "ew-resize");
        grip(() => true, () => (isText() ? cl(B().x + B().w - 30, B().y + lay[st.sel].h + 9) : cl(B().x + B().w * 0.9, B().y + B().w * 0.9)), (p, b0) => { const b = B(); if (!isText()) { b.w = M.clamp(Math.max(p.x - b0.x, p.y - b0.y) / 0.9, ...M.LIMIT.art); return; } const h0 = M.layout(b0, br().text[st.sel], type.em, m.cap[st.sel]).lines.length, want = Math.max(6, p.y - 9 - b0.y) / (h0 * b0.lead * M.PT), s = M.stepOf(want, st.base, st.ratio); setSize(b, s.off < 0.05 ? M.stepSize(st.base, st.ratio, s.n) : want); }, "nwse-resize");
        ui.tabs(views, () => st.view, setView);

        // ── kətan düymələri ──
        M.STEPS.forEach(n => stage.add({z: 700, hit: p => st.view === "type" && usable(n) && inside(stepRect(n), p), onClick: () => toStep(n)}));
        const T = is("type"), G = is("grid"); M.RATIOS.forEach((r, i) => ui.button(small ? {x: X + i * 139, y: 892, w: 133, h: 50} : {x: X + i * 66.5, y: 450, w: 62, h: 38}, small ? `${fmt(r.v, 3)}` : fmt(r.v, 3), () => act(() => rescale(st.base, r.v)), {visible: T, active: () => st.ratio === r.v}));
        const leadY = small ? 1008 : 684; ui.slider({visible: () => T() && isText(), x: small ? 270 : X + 10, y: leadY, w: small ? 296 : IW - 20, get: () => (B().lead - 0.9) / 1.1, set: v => { B().lead = Math.round((0.9 + 1.1 * v) * 20) / 20; syncBlock(); touch(false); }, done: () => { touch(); }});
        const strip = () => !bigView(), inkR = i => (small ? {x: 462 + (i % 2) * 62, y: 160 + Math.floor(i / 2) * 60, w: 56, h: 52} : {x: X + i * 44.4, y: 532, w: 40, h: 38}), papR = i => (small ? {x: 462 + i * 41, y: 350, w: 37, h: 48} : {x: X + i * 44.4, y: 580, w: 40, h: 38}), vis = small ? strip : T;
        const swatch = (rect, color, on, click) => stage.add({z: 700, hit: p => vis() && inside(rect, p), onClick() { sound?.play("tick"); click(); }, draw(g, _s, {hovered}) { if (!vis()) return; const r = rect; g.fillStyle = color(); kit.draw.roundRect(g, r.x, r.y, r.w, r.h, 8); g.fill(); g.lineWidth = on() ? 3.5 : 1.5; g.strokeStyle = on() ? "#1769a0" : hovered ? "#1f2a37" : "rgba(31,42,55,.4)"; g.stroke(); }});
        for (let i = 0; i < 6; i++) swatch(inkR(i), () => br().inks[i], () => B().color === i, () => act(() => { B().color = i; })); for (let i = 0; i < 3; i++) swatch(papR(i), () => br().papers[i], () => st.paper === i, () => act(() => { st.paper = i; }));
        const cyc = () => act(() => { const a = Object.keys(ALIGN); B().align = a[(a.indexOf(B().align) + 1) % 3]; }), textOnly = fn => () => (isText() ? fn() : ctx.toast("Əvvəl plakatda bir mətnə toxunun.", {kind: "warn"}));
        const sb = small ? [{x: 462, y: 412, w: 118, h: 50}, {x: 462, y: 470, w: 118, h: 50}, {x: 462, y: 528, w: 118, h: 50}] : [{x: X + 136, y: 580, w: 62, h: 38}, {x: X + 202, y: 580, w: 60, h: 38}, null];
        ui.button(sb[0], () => ALIGN[B().align] || "—", textOnly(cyc), {visible: vis}); ui.button(sb[1], () => (B().font === "serif" ? "Serif" : "Sans"), textOnly(() => act(() => { B().font = B().font === "serif" ? "sans" : "serif"; })), {visible: vis}); if (small) ui.button(sb[2], "Qalın", textOnly(() => act(() => { B().bold = !B().bold; })), {visible: vis, active: () => B().bold === true});
        if (small) { ui.button({x: 462, y: 640, w: 118, h: 50}, "Geri al", back, {visible: strip}); ui.button({x: 462, y: 698, w: 118, h: 50}, "Şəkil", exportPng, {visible: strip}); }
        const gx = small ? [250, 800, 850] : [X + 10, 154, 220], gw = small ? 320 : IW - 20, setG = (k, v) => { regrid({[k]: v}); syncGrid(); touch(false); };
        [["margin", gx[1]], ["gut", gx[2]]].forEach(([k, y]) => { const [a, b] = M.LIMIT[k]; const s = ui.slider({visible: G, x: gx[0], y, w: gw, color: "#1f78a4", get: () => (st.grid[k] - a) / (b - a), set: v => setG(k, Math.round(a + v * (b - a))), done: () => touch()}); const d = s.onPointerDown; s.onPointerDown = p => { mark(); return d(p); }; });
        const cb = small ? [{x: 410, y: 874, w: 76, h: 48}, {x: 494, y: 874, w: 76, h: 48}] : [{x: X + 136, y: 262, w: 58, h: 38}, {x: X + 202, y: 262, w: 58, h: 38}]; ["−", "+"].forEach((t, i) => ui.button(cb[i], t, () => act(() => regrid({cols: M.clamp(st.grid.cols + (i ? 1 : -1), ...M.LIMIT.cols)})), {visible: G}));
        [["third", "Üçdə bir"], ["gold", "Qızıl"], ["none", "Heç biri"]].forEach(([k, t], i) => ui.button(small ? {x: X + i * 186, y: 932, w: 178, h: 44} : {x: X + i * 88.5, y: 344, w: 84, h: 38}, t, () => { st.guide = k; touch(); }, {visible: G, active: () => st.guide === k}));
        ui.button(small ? {x: X, y: 982, w: IW, h: 42} : {x: X, y: 396, w: IW, h: 40}, () => (st.snap ? "Tora yapışma açıqdır" : "Tora yapışma bağlıdır"), () => { st.snap = !st.snap; c.snap.set(st.snap); touch(); }, {visible: G, active: () => st.snap});
        const bv = () => !small || st.view === "brief", by = L.brief.y + L.brief.h - (small ? 82 : 66), bh = small ? 58 : 44; M.CHECKS.forEach((k, i) => stage.add({z: 690, hit: p => bv() && inside(L.row(i), p), onClick: () => ctx.toast(res.ok[k] ? "Bu şərt ödənib." : TIPS[k], {kind: res.ok[k] ? "ok" : ""})}));
        ui.button({x: L.brief.x + 26, y: by, w: small ? 330 : 196, h: bh}, () => `Sifarişçiyə göstər (${passed}/9)`, submit, {kind: "primary", visible: bv}); ui.button({x: L.brief.x + (small ? 366 : 230), y: by, w: small ? 184 : 114, h: bh}, "Başqa sifariş", () => setBrief((st.brief + 1) % M.BRIEFS.length), {visible: bv});

        // ── yan panel ──
        const c = {}, secs = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "size", label: "Seçilmiş blok", wide: true}, {id: "far", label: "Rahat oxunur", unit: "m", digits: 1}, {id: "con", label: "Kontrast"}, {id: "chars", label: "Oxu mətni, sətirdə"}, {id: "free", label: "Boş sahə", unit: "%", digits: 0, color: "#1f78a4"}, {id: "order", label: "Göz görür", wide: true, color: "#c2452d"}]);
        const top = ctx.side.section("Görünüş"); c.view = top.chips({options: views, value: st.view, onChange: setView}); const tr = top.row(); tr.button({label: "Geri al", onClick: back}); tr.button({label: "Jurnala yaz", onClick: log}); top.button({label: "Sifarişçiyə göstər", kind: "primary", onClick: submit}); top.button({label: "Plakatı şəkil kimi saxla", onClick: exportPng}); c.brief = top.chips({label: "Sifariş", options: M.BRIEFS.map((b, i) => ({value: i, label: b.name})), value: st.brief, onChange: setBrief});
        const blk = ctx.side.section("Seçilmiş blok"), live = fn => ({onInput: v => { if (!editing) { mark(); editing = true; } fn(v); touch(false); }, onChange: () => { editing = false; touch(); }}); let editing = false;
        c.sel = blk.chips({options: M.ALL.map(k => ({value: k, label: M.NAMES[k]})), value: st.sel, onChange: select}); c.x = blk.slider({label: "Soldan", min: -60, max: 390, step: 1, digits: 0, unit: "mm", ...live(v => { B().x = st.snap && isText() ? M.snapX(v, st.grid, 3) : v; })}); c.y = blk.slider({label: "Yuxarıdan", min: -20, max: 580, step: 1, digits: 0, unit: "mm", ...live(v => { B().y = v; })});
        c.w = blk.slider({label: "En", min: 40, max: 420, step: 1, digits: 0, unit: "mm", ...live(v => { const b = B(); b.w = isText() ? (st.snap ? M.snapRight(b.x + v, st.grid, 3) - b.x : v) : Math.max(60, v); })}); c.size = blk.slider({label: "Şrift ölçüsü", min: 10, max: 260, step: 1, digits: 0, unit: "pt", ...live(v => { const s = M.stepOf(v, st.base, st.ratio); if (isText()) B().size = s.off < 0.03 ? M.stepSize(st.base, st.ratio, s.n) : v; })});
        c.lead = blk.slider({label: "Sətir aralığı", min: 90, max: 200, step: 5, digits: 0, unit: "%", ...live(v => { if (isText()) B().lead = v / 100; })}); c.align = blk.chips({label: "Düzülmə", options: Object.entries(ALIGN).map(([value, label]) => ({value, label})), value: "left", onChange: v => act(() => { if (isText()) B().align = v; })}); c.bold = blk.toggle({label: "Qalın", onChange: v => act(() => { if (isText()) B().bold = v; })}); c.serif = blk.toggle({label: "Serif şrift", onChange: v => act(() => { if (isText()) B().font = v ? "serif" : "sans"; })});
        const colors = blk.row(); for (let i = 0; i < 6; i++) colors.button({label: `Rəng ${i + 1}`, onClick: () => act(() => { B().color = i; })});
        secs.type = ctx.side.section("Şkala"); c.base = secs.type.slider({label: "Əsas ölçü", min: 14, max: 36, step: 1, digits: 0, unit: "pt", value: st.base, ...live(v => rescale(v, st.ratio))}); c.ratio = secs.type.chips({label: "Nisbət", options: M.RATIOS.map(r => ({value: r.v, label: `${fmt(r.v, 3)} ${r.name}`})), value: st.ratio, onChange: v => act(() => rescale(st.base, v))});
        const gs = secs.grid = ctx.side.section("Tor"); c.margin = gs.slider({label: "Kənar boşluq", min: 5, max: 60, step: 1, digits: 0, unit: "mm", ...live(v => regrid({margin: v}))}); c.cols = gs.slider({label: "Sütun sayı", min: 2, max: 12, step: 1, digits: 0, ...live(v => regrid({cols: v}))}); c.gut = gs.slider({label: "Sütunların arası", min: 2, max: 14, step: 1, digits: 0, unit: "mm", ...live(v => regrid({gut: v}))}); c.snap = gs.toggle({label: "Tora yapışma", value: st.snap, onChange: v => { st.snap = v; touch(); }});
        ctx.side.section("Necə işləyir").note("Plakat A2 formatındadır (420 × 594 mm), 1 pt = 0,353 mm. Şkala: ölçü = əsas × nisbətⁿ. Kontrast WCAG düsturu ilə, mətnin altındakı real piksellərdən, ən zəif yerə görə hesablanır. «Gözü qıy»: şəkil təxminən 10 mm bulanıqlaşdırılır, hər blok növbə ilə götürülür və fərq ΔE-nin 4-cü dərəcədən cəmi ilə ölçülür. Bu, böyüklük və kontrastın təsirini verir, amma üzlərin və mənanın diqqəti çəkməsini nəzərə almır. Rahat oxuma: baş hərf 20 bucaq dəqiqəsi görünür. 45–75 işarə və 120–150 % oxu mətni üçün qəbul olunmuş tövsiyədir.");
        const chart = ctx.bottom.chart({title: "Şkala: pillə artdıqca ölçü (nöqtələr sizin mətnlərdir)", x: {label: "pillə n", min: -1, max: 8}, y: {label: "pt", min: 0}, series: [{id: "s", color: "#94a3b8"}, {id: "t", color: "#c2452d", type: "dots"}]}), table = ctx.bottom.table({columns: ["№", "Başlıq / mətn", "Nisbət", "Sətir", "Ən zəif kontrast", "Göz görür", "Boş sahə", "Şərtlər"], max: 30}); table.load(sv.rows);
        function syncBlock() { const b = B(), t = isText(); c.sel.set(st.sel); c.x.set(b.x); c.y.set(b.y); c.w.set(b.w); c.size.disable(!t); c.lead.disable(!t); if (t) { c.size.set(b.size); c.lead.set(b.lead * 100); c.align.set(b.align); c.bold.set(b.bold); c.serif.set(b.font === "serif"); } }
        function syncGrid() { c.margin.set(st.grid.margin); c.cols.set(st.grid.cols); c.gut.set(st.grid.gut); } function syncAll() { syncBlock(); syncGrid(); c.base.set(st.base); c.ratio.set(st.ratio); c.brief.set(st.brief); }
        function panel() {
            const b = B(), t = isText(); read.set("size", t ? `${M.NAMES[st.sel]}: ${fmt(b.size, 1)} pt = ${fmt(M.mm(b.size), 1)} mm` : `Şəkil: ${fmt(b.w, 0)} mm`); read.set("far", t ? M.readFrom(b.size, m.cap[st.sel]) : "—"); read.set("con", t ? `${fmt(m.contrast[st.sel], 1)} : 1` : "—"); read.set("chars", `${fmt(res.chars, 0)} işarə`); read.set("free", m.free * 100); read.set("order", res.order.map(k => M.NAMES[k].toLowerCase()).join(", "));
            chart.set("s", M.STEPS.filter(usable).map(n => [n, sizeAt(n)])); chart.set("t", M.KEYS.map(k => [Math.log(st.blocks[k].size / st.base) / Math.log(st.ratio), st.blocks[k].size]));
        }
        for (const k in secs) show(secs[k], k === st.view); fx.squint = st.view === "squint" ? 1 : 0; relay(); measure(true); rows = checkRows(); syncAll(); panel(); dirty = false;
        return {
            save: () => ({...JSON.parse(pack()), view: st.view, sel: st.sel, snap: st.snap, guide: st.guide, rows: table.rows()}),
            reset() { Object.assign(st, M.START(), {sel: "title", snap: true, guide: "third"}); undo = []; table.clear(); c.snap.set(true); syncAll(); setView("type"); relay(); fresh = true; user = false; }, picture, destroy() { unfit(); },
        };
    },
};
