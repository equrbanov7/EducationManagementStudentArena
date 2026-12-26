// Dizayn · Əvvəl və sonra: dörd zəif iş. Tələbə problemləri tapır, alətlərlə düzəldir, pərdəni çəkib «əvvəl | sonra»
// yanaşı baxır. Beş meyarın qiyməti necə yığıldığı ilə görünür; hədləri keçən hər həll qəbul olunur.
import * as M from "./design_fix_model.js";
import {BLUE, GREEN, RED, createEm, createScene, fontOf} from "./design_fix_scene.js";
import {INK, MUTED, createUi, fitStage, inside, isNarrow, offscreen, savePng, show} from "./design_ui.js";

const IDS = Object.keys(M.WORKS), MODES = [{value: "find", label: "Tap"}, {value: "fix", label: "Düzəlt"}, {value: "view", label: "Müqayisə"}];
const ALIGN = [{value: "left", label: "Sola"}, {value: "center", label: "Ortaya"}, {value: "right", label: "Sağa"}];
const WHY = {
    contrast: "mətn fonundan az seçilir", photo: "şəklin açıq və tünd yerləri mətni udur", crowd: "mətn kənara və ya qonşuya çox yaxındır",
    align: "bu mətn heç kimlə eyni xətdən başlamır", fonts: "işdə ikidən çox şrift ailəsi var", order: "ölçü mətnin vacibliyinə uyğun deyil",
};

export default {
    id: "design_fix", title: "Əvvəl və sonra",
    goal: "Zəif hazırlanmış işin problemlərini tapın, düzəldin və pərdəni çəkərək əvvəlki halı ilə müqayisə edin.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1040 : 720; }, pausable: false,
    tasks: [
        {id: "find", text: "Problem ovu: bir işdə ən azı 5 problemi düzgün adlandırın, ən azı 4 müxtəlif növ olsun, səhv 2-dən çox olmasın"},
        {id: "photo", text: "Paylaşım: şəkil üstündəki bütün mətnlər kontrast həddini keçsin (rəng, yer, ölçü və ya örtük ilə)"},
        {id: "card", text: "Vizit kartı: hizalanma, boşluq və şrift sayı 100 olsun"},
        {id: "menu", text: "Menyu: bölmələr bir-birindən ayrılsın, vacib mətn iri görünsün: boşluq və iyerarxiya 100 olsun"},
        {id: "poster", text: "Tədbir elanı: ümumi qiymət ən azı 90, hər meyar ən azı 80 olsun"},
        {id: "two-ways", text: "İki yol: eyni iş üçün ən azı 90 ballıq iki həll yazın, onlar ən azı 3 mətndə (və ya fonda) fərqlənsin"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, unfit = fitStage(stage), em = createEm();
        const A = small ? {x: 10, y: 146, w: 580, h: 536} : {x: 16, y: 68, w: 700, h: 638}, C = small ? {x: 10, y: 690, w: 580, h: 342} : {x: 730, y: 68, w: 454, h: 638}, X = C.x + 16, IW = C.w - 32, S = createScene(ctx, ui, A);
        const sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, each = fn => Object.fromEntries(IDS.map(id => [id, fn(id)]));
        const slot = (id, q) => (q && typeof q === "object" ? M.revive(id, q) : null);
        const st = {
            work: IDS.includes(sv.work) ? sv.work : "poster", mode: MODES.some(m => m.value === sv.mode) ? sv.mode : "find", now: each(id => M.revive(id, sv.now?.[id])),
            found: each(id => (Array.isArray(sv.found?.[id]) ? [...new Set(sv.found[id])].filter(q => typeof q === "string" && M.WORKS[id].els.some(e => e.id === q.split(":")[0]) && Object.hasOwn(M.KINDS, q.split(":")[1])) : [])),
            miss: each(id => Math.round(M.num(sv.miss?.[id], 0, 99, 0))), slots: each(id => [0, 1].map(i => slot(id, sv.slots?.[id]?.[i]))),
        };
        const first = each(id => M.measure(id, M.original(id), em)), fx = {split: 0.5, auto: false}, parts = kit.fx.createParticles({z: 950}); stage.add(parts);
        let sel = null, r = M.measure(st.work, st.now[st.work], em), dirty = true, user = false, drag = false, undo = each(() => []), last = "";
        const W = () => M.WORKS[st.work], D = () => st.now[st.work], cur = () => D().els.find(e => e.id === sel) || null, is = (...m) => () => m.includes(st.mode), textSel = () => st.mode === "fix" && !!cur(), bgSel = () => st.mode === "fix" && !cur();

        // ── vəziyyət ──
        function touch(byUser = true) { dirty = true; if (byUser) { user = true; ctx.changed(); } }
        const pack = () => JSON.stringify(M.slim(D())); function mark() { const u = undo[st.work], p = pack(); if (u.at(-1) !== p) u.push(p); if (u.length > 60) u.shift(); }
        function back() { const u = undo[st.work]; let p = u.pop(); if (p === pack()) p = u.pop(); if (!p) return ctx.toast("Geri alınacaq addım yoxdur."); st.now[st.work] = M.revive(st.work, JSON.parse(p)); touch(); sync(); }
        const act = fn => { mark(); fn(); touch(); sync(); }, needText = fn => (cur() ? act(fn) : ctx.toast("Əvvəl işdə bir mətnə toxunun.", {kind: "warn"}));
        function setWork(id) { st.work = id; sel = null; last = ""; touch(); if (st.mode === "view") sweep(); sync(); }
        function setMode(m) { st.mode = m; if (m === "view") sweep(); if (m === "find") last = ""; ctx.changed(); sync(); }
        function sweep() { fx.split = 0.96; fx.auto = true; sound?.play("whoosh", {volume: 0.25}); }
        function fresh() { act(() => { st.now[st.work] = M.original(st.work); }); ctx.toast("İş ilkin halına qaytarıldı. Yazılmış həllər qalır."); }
        function evaluate() { for (const id of M.solved(st.work, r, st, em)) ctx.complete?.(id); }
        function guess(kind) {
            if (!cur()) return ctx.toast("Əvvəl işdə problemli mətnə toxunun.", {kind: "warn"});
            const key = `${sel}:${kind}`, list = st.found[st.work], q = first[st.work]; if (list.includes(key)) return ctx.toast("Bu problemi artıq tapmısınız.");
            const name = cur().name;
            if (q.issue[sel].has(kind)) {
                list.push(key); last = `Düzdür. ${name}: ${WHY[kind]}.`; sound?.play("ding", {volume: 0.6}); const F = S.frame(st.work), b = S.rect(F, q.boxes[sel]); parts.emit({x: b.x + b.w / 2, y: b.y + b.h / 2, count: 16, speed: 150, spread: 6.3, life: 0.8, size: 4, color: "#4f8f6b"});
            } else { st.miss[st.work]++; last = `Yox. ${name}: burada bu problem ölçülmür.`; sound?.play("error", {volume: 0.5}); }
            touch(); panel();
        }
        function again() { st.found[st.work] = []; st.miss[st.work] = 0; last = ""; sound?.play("whoosh", {volume: 0.25}); touch(); }
        function keep(i) {
            r = M.measure(st.work, D(), em); if (!M.ready(r)) { sound?.play("error", {volume: 0.5}); return ctx.toast(`Həll yazılması üçün cəmi ən azı ${M.GOAL.total}, hər meyar ən azı ${M.GOAL.each} olmalıdır.`, {kind: "warn"}); }
            st.slots[st.work][i] = M.revive(st.work, M.slim(D())); sound?.play("ding"); table.add([W().name, `Həll ${i + 1}`, ...M.CRITERIA.map(k => fmt(r.score[k], 0)), fmt(r.total, 0)]);
            const [a, b] = st.slots[st.work], n = a && b ? M.difference(st.work, a, b) : null; ctx.toast(n == null ? "Həll yazıldı. İndi başqa yolla da düzəldin." : n >= M.GOAL.diff ? `İki həll ${n} yerdə fərqlənir. Hər ikisi qəbul olunur.` : `Həll yazıldı, amma ikisi yalnız ${n} yerdə fərqlənir. Ən azı ${M.GOAL.diff} lazımdır.`, {kind: n == null || n >= M.GOAL.diff ? "ok" : "warn"});
            touch(); sync();
        }
        function load(i) { const s = st.slots[st.work][i]; if (!s) return ctx.toast("Bu yer hələ boşdur."); act(() => { st.now[st.work] = M.revive(st.work, M.slim(s)); }); }
        /** Yalnız düzəldilmiş iş («sonra»), uzun tərəfi 1600 px — saxlamaq və «Sərgiyə göndər» üçün. */
        function picture() { const w = W(), k = 1600 / Math.max(w.w, w.h), c2 = offscreen(w.w * k, w.h * k), g = c2.getContext("2d"); g.scale(k, k); S.work(g, st.work, D()); return c2; }
        function exportPng() { savePng(picture(), `${{poster: "elan", menu: "menyu", card: "vizit-karti", post: "paylasim"}[st.work]}.png`, ctx); }

        // ── səhnə ──
        stage.on("update", (_dt, real) => { if (fx.auto) { fx.split += (0.5 - fx.split) * Math.min(1, real * 5); if (Math.abs(fx.split - 0.5) < 0.003) fx.auto = false; } if (!dirty) return; dirty = false; r = M.measure(st.work, D(), em); if (!drag) { if (user) evaluate(); user = false; panel(); } });
        stage.on("background", g => {
            S.background(g); S.sheet(g, C); const q = first[st.work];
            if (st.mode === "find") {
                const F = S.board(g, st.work, M.original(st.work)), list = st.found[st.work]; for (const e of W().els) { const n = list.filter(k => k.startsWith(e.id + ":")).length; for (let i = 0; i < n; i++) S.badge(g, F, q.boxes[e.id], true, i); }
                if (sel && cur()) S.outline(g, F, q.boxes[sel], BLUE); cardFind(g);
            } else if (st.mode === "fix") {
                const F = S.board(g, st.work, D()); S.guides(g, F, st.work, r, sel); if (cur()) S.outline(g, F, r.boxes[sel], BLUE); for (const k of r.tight) if (k !== sel) S.outline(g, F, r.boxes[k], "#e0301e", {dash: [6, 5], width: 2, pad: 1}); cardFix(g);
            } else { S.board(g, st.work, D(), M.original(st.work), fx.split); cardView(g); }
        });
        const list3 = () => new Set(st.found[st.work].map(q => q.split(":")[1])).size;
        function cardFind(g) {
            const n = st.found[st.work].length, m = st.miss[st.work], y = small ? 936 : 368;
            if (!small) ui.label(g, cur() ? `Seçilib: ${cur().name}. Problem nədir?` : "Əvvəl işdə bir mətnə toxunun", X, 158, {size: 17, weight: 800});
            ui.label(g, `Tapılan ${n} / ${M.GOAL.find}`, X, y, {size: small ? 24 : 22, weight: 850, color: n >= M.GOAL.find ? GREEN : INK}); ui.label(g, small ? `növ ${list3()}, səhv ${m}` : `növ ${list3()} / ${M.GOAL.kinds}, səhv ${m} (ən çoxu ${M.GOAL.miss})`, small ? X + 194 : X + 170, y, {size: small ? 22 : 16, color: m > M.GOAL.miss ? RED : MUTED});
            const y2 = ui.para(g, last || (small ? (cur() ? `Seçilib: ${cur().name}. Problemin növünü seçin.` : "Mətnə toxunun, sonra problemin növünü seçin.") : "Bir mətndə bir neçə problem ola bilər. Hər düzgün cavab işin üstündə işarə qoyur."), X, y + (small ? 36 : 34), IW, {size: small ? 22 : 16, color: last.startsWith("Yox") ? RED : last ? GREEN : MUTED});
            if (small) return;
            let yy = Math.max(y2 + 16, 452); ui.label(g, "Tapılanlar", X, yy, {size: 16, weight: 800}); yy += 24; const rows = st.found[st.work].slice(-7); if (!rows.length) ui.para(g, "Siyahı boşdur.", X, yy, IW, {size: 15.5});
            rows.forEach((q, i) => { const [e, k] = q.split(":"); ui.label(g, `✓ ${W().els.find(o => o.id === e).name}: ${M.KINDS[k].toLowerCase()}`, X, yy + i * 23, {size: 15.5, color: GREEN, weight: 600}); });
        }
        function cardFix(g) {
            const e = cur(), y = small ? 903 : 293;
            if (e) { const c = r.contrast[e.id]; ui.label(g, `Ölçü ${fmt(e.size, 0)}`, X, y, {size: small ? 22 : 16}); if (!small) { ui.label(g, `${e.name} (${e.lvl}-ci dərəcəli)`, X, 158, {size: 17, weight: 800}); ui.label(g, `${fmt(c.v, 1)} : 1, lazım ${fmt(c.need, 1)}`, X + IW, 158, {size: 15.5, align: "right", color: c.ok ? GREEN : RED}); } }
            else {
                if (!small) ui.label(g, "Fon seçilib. Mətni dəyişmək üçün ona toxunun", X, 158, {size: 16, weight: 800});
                if (W().image) ui.label(g, small ? `Örtük ${fmt(Math.abs(D().veil) * 100, 0)} %` : `Şəklin üstündə örtük: ${D().veil > 0.005 ? "tünd" : D().veil < -0.005 ? "açıq" : "yoxdur"} ${fmt(Math.abs(D().veil) * 100, 0)} %`, X, y, {size: small ? 22 : 16});
                if (small) ui.label(g, "Mətni dəyişmək üçün ona toxunun", X, 786, {size: 21, color: MUTED}); else if (W().papers) ui.label(g, "Kağızın rəngi", X, 192, {size: 15.5});
            }
            if (small) return S.columns(g, r, X, 988, IW);
            S.scores(g, r, null, st.work, X, 412, IW, 49); total(g, 686);
        }
        function total(g, y) { ui.label(g, "Ümumi qiymət: beş meyarın ortası", X, y, {size: 15.5, weight: 700}); ui.label(g, fmt(r.total, 0), X + IW, y + 5, {size: 32, weight: 850, align: "right", color: S.tint(r.total)}); }
        function cardView(g) {
            const q = first[st.work]; if (small) { ui.label(g, `Əvvəl ${fmt(q.total, 0)}, indi ${fmt(r.total, 0)}`, X, 784, {size: 26, weight: 850, color: S.tint(r.total)}); S.columns(g, r, X, 988, IW); return; }
            ui.label(g, `Əvvəl ${fmt(q.total, 0)}, indi ${fmt(r.total, 0)}`, X, 164, {size: 26, weight: 850, color: S.tint(r.total)}); S.scores(g, r, q, st.work, X, 200, IW, 49); ui.label(g, "Boz zolaq ilkin haldır.", X, 450, {size: 15, color: MUTED});
            const [a, b] = st.slots[st.work], n = a && b ? M.difference(st.work, a, b) : null; ui.para(g, n == null ? "İki fərqli həll yazın: düzgün cavab bir dənə deyil." : `İki həll ${n} yerdə fərqlənir.`, X, 478, IW, {size: 15.5});
        }

        // ── işlə davranış ──
        function pick(p) { const F = S.frame(st.work), B = st.mode === "find" ? first[st.work].boxes : r.boxes, near = small ? 14 : 5, hits = W().els.filter(e => inside(S.rect(F, B[e.id]), p, near)); return hits.sort((a, b) => { const d = e => { const q = S.rect(F, B[e.id]); return Math.max(0, q.y - p.y, p.y - q.y - q.h) * 100 + (e.id === sel ? -1 : 0) + q.h * 0.01; }; return d(a) - d(b); })[0]?.id ?? null; }
        function snap(e, x) {
            const w = W(), b = M.box({...e, x}, em), tol = (small ? 12 : 8) / S.frame(st.work).k, near = (v, list) => list.filter(q => Math.abs(q - v) <= tol).sort((p, q) => Math.abs(p - v) - Math.abs(q - v))[0];
            const mine = D().els.filter(q => q !== e && q.align === e.align).map(q => q.x), own = {left: [w.margin], center: [w.w / 2], right: [w.w - w.margin]}[e.align], hit = near(x, mine) ?? near(x, own); if (hit != null) return hit;
            if (e.align !== "left" && Math.abs(b.x - w.margin) <= tol) return x + w.margin - b.x; return x;
        }
        stage.add({z: 100, cursor: "grab", hit: p => st.mode !== "view" && inside(A, p), onPointerDown(p0) {
            const id = pick(p0); sel = id; sound?.play("tick", {volume: 0.4}); if (st.mode === "find") last = ""; sync(); if (st.mode !== "fix" || !id) return {};
            const e = cur(), o = {x: e.x, y: e.y}, F = S.frame(st.work); let moved = false, was = e.x; mark(); drag = true;
            return {move(p) {
                if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) < 4) return; moved = true; const q = {x: o.x + (p.x - p0.x) / F.k, y: o.y + (p.y - p0.y) / F.k}, raw = M.clamp(q.x, 0, W().w); e.x = snap(e, raw); e.y = M.clamp(Math.round(q.y), -20, W().h - 20);
                if (e.x !== raw && e.x !== was) sound?.play("tick", {volume: 0.35}); was = e.x; touch();
            }, up() { drag = false; if (moved) touch(); else dirty = true; sync(); }};
        }});
        stage.add({z: 100, cursor: "ew-resize", hit: p => st.mode === "view" && inside(A, p), onPointerDown(p0) { const go = p => { const F = S.frame(st.work); fx.split = M.clamp((p.x - F.x) / F.w, 0, 1); }; fx.auto = false; go(p0); return {move: go}; }});

        // ── kətan alətləri ──
        ui.tabs(IDS.map(id => ({value: id, label: M.WORKS[id].name})), () => st.work, setWork);
        const cw = n => (IW - (n - 1) * 8) / n, cell = (i, n, y, h) => ({x: X + i * (cw(n) + 8), y, w: cw(n), h});
        MODES.forEach((m, i) => ui.button(cell(i, 3, small ? 698 : 84, small ? 54 : 44), m.label, () => setMode(m.value), {active: () => st.mode === m.value}));
        Object.entries(M.KINDS).forEach(([k, label], i) => ui.button({...cell(i % 2, 2, small ? 760 + Math.floor(i / 2) * 50 : 176 + Math.floor(i / 2) * 52, small ? 46 : 46)}, label, () => guess(k), {visible: is("find"), active: () => st.found[st.work].includes(`${sel}:${k}`)}));
        if (!small) ui.button({x: X, y: 650, w: IW, h: 42}, "Bu işdə axtarışa yenidən başla", again, {visible: is("find")});
        const swatch = (rect, visible, color, on, click) => stage.add({z: 700, hit: p => visible() && inside(rect, p), onClick() { sound?.play("tick"); click(); }, draw(g, _s, {hovered}) { if (!visible()) return; g.fillStyle = color(); kit.draw.roundRect(g, rect.x, rect.y, rect.w, rect.h, 9); g.fill(); g.lineWidth = on() ? 4 : 1.5; g.strokeStyle = on() ? BLUE : hovered ? INK : "rgba(31,42,55,.4)"; g.stroke(); }});
        M.FONTS.forEach((f, i) => { const q = cell(i, 5, small ? 760 : 174, small ? 50 : 42); stage.add({z: 700, hit: p => textSel() && inside(q, p), onClick() { sound?.play("tick"); act(() => { cur().font = f; }); }, draw(g, _s, {hovered}) { if (!textSel()) return; const on = cur().font === f; g.fillStyle = on ? "#1f2a37" : hovered ? "#fff" : "#f3ecdd"; kit.draw.roundRect(g, q.x, q.y, q.w, q.h, 9); g.fill(); g.strokeStyle = "rgba(31,42,55,.3)"; g.lineWidth = 1.5; g.stroke(); g.font = fontOf(f, false, small ? 24 : 18); g.fillStyle = on ? "#fff" : INK; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText({sans: "Sans", serif: "Serif", mono: "Mono", hand: "Əl", wide: "İri"}[f], q.x + q.w / 2, q.y + q.h / 2 + 1); }}); });
        const row2 = small ? [818, 50] : [224, 42]; for (let i = 0; i < 6; i++) swatch({...cell(i, 8, ...row2)}, textSel, () => W().inks[i], () => cur()?.color === i, () => act(() => { cur().color = i; }));
        ui.button({...cell(6, 8, ...row2), w: cw(8) * 2 + 8}, "Qalın", () => act(() => { cur().bold = !cur().bold; }), {visible: textSel, active: () => !!cur()?.bold});
        for (let i = 0; i < 3; i++) swatch(cell(i, 3, small ? 806 : 204, small ? 54 : 48), () => bgSel() && !!W().papers, () => W().papers?.[i] ?? "#fff", () => D().bg === i, () => act(() => { D().bg = i; }));
        const slX = small ? X + 130 : X + 100, slW = IW - (small ? 150 : 116), lim = () => W().size;
        ui.slider({x: slX, y: small ? 895 : 288, w: slW, visible: textSel, get: () => (cur() ? (cur().size - lim()[0]) / (lim()[1] - lim()[0]) : 0), set: q => { drag = true; cur().size = Math.round(lim()[0] + q * (lim()[1] - lim()[0])); touch(); }, done: () => { drag = false; touch(); sync(); }});
        ui.slider({x: small ? X + 180 : X + 12, y: small ? 895 : 322, w: small ? IW - 200 : IW - 24, color: "#1f2a37", visible: () => bgSel() && !!W().image, get: () => (D().veil + M.VEIL) / (2 * M.VEIL), set: q => { drag = true; const v = (q * 2 - 1) * M.VEIL; D().veil = Math.abs(v) < 0.03 ? 0 : Math.round(v * 50) / 50; touch(); }, done: () => { drag = false; touch(); sync(); }});
        const setAlign = a => needText(() => M.realign(cur(), a, em)); ALIGN.forEach((a, i) => ui.button(cell(i, 3, small ? 920 : 322, small ? 44 : 42), a.label, () => setAlign(a.value), {visible: textSel, active: () => cur()?.align === a.value}));
        const vy = small ? [798, 852, 906] : [506, 560, 634], vh = small ? 48 : 46;
        for (const i of [0, 1]) { ui.button(cell(i, 2, vy[0], vh), () => `Həll ${i + 1} kimi yaz`, () => keep(i), {visible: is("view")}); ui.button(cell(i, 2, vy[1], vh), () => (st.slots[st.work][i] ? `Həll ${i + 1}-i aç` : `Həll ${i + 1}: boş`), () => load(i), {visible: is("view"), active: () => !!st.slots[st.work][i] && JSON.stringify(M.slim(st.slots[st.work][i])) === pack()}); }
        ui.button({x: X, y: vy[2], w: IW, h: small ? 50 : 54}, "Şəkil kimi saxla", exportPng, {kind: "primary", visible: is("view")});

        // ── yan panel ──
        const c = {}, side = ctx.side, m1 = side.section("Qiymət"), out = m1.readouts([...M.CRITERIA.map(k => ({id: k, label: M.NAMES[k], digits: 0})), {id: "total", label: "Ümumi", digits: 0}, {id: "why", label: "Ən zəif meyar", wide: true}]);
        const p1 = side.section("İş"); c.work = p1.chips({label: "Hansı iş", options: IDS.map(id => ({value: id, label: M.WORKS[id].name})), value: st.work, onChange: setWork}); c.mode = p1.chips({label: "Rejim", options: MODES, value: st.mode, onChange: setMode});
        const p2 = side.section("Seçilmiş mətn"); c.name = p2.note(""); c.font = p2.chips({label: "Şrift", options: M.FONTS.map(f => ({value: f, label: M.FONT_NAMES[f]})), value: "sans", onChange: f => needText(() => { cur().font = f; })}); c.align = p2.chips({label: "Düzülmə", options: ALIGN, value: "left", onChange: setAlign});
        c.x = p2.slider({label: "Soldan", min: 0, max: 900, step: 1, value: 0, digits: 0, onInput: v => { if (cur()) { cur().x = Math.min(v, W().w); touch(); } }}); c.y = p2.slider({label: "Yuxarıdan", min: -20, max: 840, step: 1, value: 0, digits: 0, onInput: v => { if (cur()) { cur().y = Math.min(v, W().h - 20); touch(); } }}); c.size = p2.slider({label: "Ölçü", min: 15, max: 130, step: 1, value: 20, digits: 0, onInput: v => { if (cur()) { cur().size = M.clamp(v, ...lim()); touch(); } }, onChange: sync});
        const b1 = p1.row(); b1.button({label: "Geri al", onClick: back}); b1.button({label: "İlkin hal", onClick: fresh}); b1.button({label: "Axtarışı təzələ", onClick: again}); p1.row().button({label: "Şəkil kimi saxla", kind: "primary", onClick: exportPng});
        const p3 = side.section("Qiymət necə yığılır"); [`Kontrast: WCAG 2 düsturu. Adi mətnə 4,5 : 1, iri mətnə 3 : 1 lazımdır. Qiymət həddi keçən mətnlərin faizidir.`, "Hizalanma: 2 düzülmə xəttinə qədər 100, hər artıq xətt 25 bal aparır.", "Boşluq: kənar boşluq, mətnlər arasındakı ara və qrupların ayrılması, üçünün ortası.", "İyerarxiya: vacib mətn özündən aşağı dərəcəlidən ən azı 1,25 dəfə iri olan cütlərin faizi.", "Şrift: 2 ailəyə qədər 100, 3 ailə 60, 4 ailə 30, 5 ailə 0.", "Kontrast həddi beynəlxalq tövsiyədir. Qalan hədlər bu məşq üçün seçilib və zövqü əvəz etmir. Adlar və qiymətlər şərtidir."].forEach(t => p3.note(t));
        const table = ctx.bottom.table({columns: ["İş", "Həll", ...M.CRITERIA.map(k => M.NAMES[k]), "Cəmi"], max: 30, empty: "Hələ həll yazılmayıb."}); if (sv.rows) table.load(sv.rows);
        function sync() { c.work.set(st.work); c.mode.set(st.mode); const e = st.mode === "fix" ? cur() : null; c.name.set(e ? `${e.name}: ${e.text.join(" ")}` : "«Düzəlt» rejimində işdə bir mətnə toxunun."); for (const k of ["font", "align", "x", "y", "size"]) { show({host: c[k].el}, !!e); if (e) c[k].set(e[k]); } }
        function panel() { for (const k of M.CRITERIA) out.set(k, r.score[k]); out.set("total", r.total); const low = M.CRITERIA.reduce((a, k) => (r.score[k] < r.score[a] ? k : a)); out.set("why", r.score[low] > 99.9 ? "hamısı 100-dür" : `${M.NAMES[low]}: ${S.detail(low, r, st.work)}`); }
        sync(); panel();
        return {
            picture,
            save: () => ({work: st.work, mode: st.mode, now: each(id => M.slim(st.now[id])), found: st.found, miss: st.miss, slots: each(id => st.slots[id].map(s => (s ? M.slim(s) : null))), rows: table.rows()}),
            reset() { for (const id of IDS) { st.now[id] = M.original(id); st.found[id] = []; st.miss[id] = 0; st.slots[id] = [null, null]; undo[id] = []; } table.clear(); st.work = "poster"; st.mode = "find"; sel = null; last = ""; touch(false); sync(); },
            destroy() { unfit(); parts.clear(); },
        };
    },
};
