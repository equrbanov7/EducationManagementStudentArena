// Ədəbiyyat və tərcümə · Tərcümə emalatxanası. İngiliscə cümlə lövhədədir, azərbaycanca söz kartları masada: kartları xanalara
// düzgün sıra ilə düzün (xəbər sonda), yalançı dostu və hərfi tərcüməni masada saxlayın, şəkilçiləri uzlaşdırın. Hər cümlənin izahı var.
import * as M from "./lit_translate_model.js";
import {CARD_H, cardW, createScene, homes, slotRects} from "./lit_translate_scene.js";

const SEED = 2026;
const FILTERS = [{value: "all", label: "Hamısı"}, ...M.KINDS.map(k => ({value: k.id, label: k.name}))];
const kindOf = id => M.KINDS.find(k => k.id === id);
const WRONG = {
    order: "Sözlər düzgündür, sıra yox. Azərbaycan dilində xəbər cümlənin sonunda durur.",
    friend: "Kartlardan biri «yalançı dost»dur: ingiliscə sözə oxşayır, amma mənası başqadır.",
    idiom: "Sözbəsöz tərcümə alınmır. İfadənin mənasını verən kartları seçin.",
    agree: "Kartlardan birinin şəkilçisi bu cümləyə uyğun gəlmir: şəxsə, saya və hala baxın.",
};

export default {
    id: "lit_translate",
    title: "Tərcümə emalatxanası",
    goal: "İngiliscə cümlələri azərbaycancaya çevirin: söz sırasını dəyişin, yalançı dostları tanıyın, idiomları mənaca tərcümə edin və şəkilçiləri uzlaşdırın.",
    width: 1200, height: 720,
    tasks: [
        {id: "soz-sirasi", text: `«Söz sırası» növündən ${M.GOALS.order} cümləni düzgün qurun: ingilis sırasını Azərbaycan sırasına çevirin (xəbər sonda)`},
        {id: "yalanci-dost", text: `${M.GOALS.friend} «yalançı dost»u tanıyın: oxşar səslənən kartı yox, mənaca düzgün sözü seçin`},
        {id: "idiom", text: `${M.GOALS.idiom} idiomu sözbəsöz yox, mənaca tərcümə edin`},
        {id: "uzlasma", text: `«Uzlaşma» növündən ${M.GOALS.agree} cümləni qurun: şəxs, say və hal şəkilçiləri düz olsun`},
        {id: "seriya", text: `Ardıcıl ${M.GOALS.streak} cümləni ilk yoxlamada səhvsiz tərcümə edin`},
        {id: "emalatxana", text: `Bir dəstədəki ${M.ITEMS.length} cümlədən ən azı ${M.GOALS.total}-ni düzgün tərcümə edin`},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, V = createScene(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {seed: SEED, kind: "all", pos: 0, log: {}, streak: 0, best: 0};
        const parts = fx.createParticles({z: 60}), won = new Set(); stage.add(parts);
        let ids = [], it = null, cards = [], zones = [], rects = [], placed = [], tried = false, solved = false, badUntil = 0, bad = [], live = false;
        const int = (v, a, b, d) => (Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Math.round(Number(v)))) : d);
        function load(s) {
            st.seed = int(s.seed, 1, 1e6, SEED); st.kind = FILTERS.some(f => f.value === s.kind) ? s.kind : "all"; st.log = M.cleanLog(s.log);
            st.streak = int(s.streak, 0, 999, 0); st.best = Math.max(st.streak, int(s.best, 0, 999, 0)); ids = M.deck(st.seed, st.kind); st.pos = int(s.pos, 0, ids.length - 1, 0);
        }
        load(sv);

        // ── cümlə və kartlar ──────────────────────────────────────────
        function build(keep) {
            for (const c of cards) stage.remove(c); for (const z of zones) stage.removeZone(z);
            it = M.item(ids[st.pos]); solved = !!st.log[it.id]; tried = keep?.tried === true && !solved; bad = []; badUntil = 0;
            const all = M.texts(it), order = M.tray(it, st.seed), ws = order.map(i => cardW(all[i])), hs = homes(ws), color = kindOf(it.kind).color;
            rects = slotRects(it.az.length); placed = Array(it.az.length).fill(null);
            if (solved) M.answers(it)[0].forEach((id, s) => { placed[s] = id; });
            else if (Array.isArray(keep?.placed)) keep.placed.slice(0, placed.length).forEach((id, s) => { if (Number.isInteger(id) && id >= 0 && id < all.length && !placed.includes(id)) placed[s] = id; });
            cards = order.map((id, k) => {
                const c = {id, t: all[id], w: ws[k], h: CARD_H, x: hs[k].x, y: hs[k].y + 90, home: {...hs[k]}, z: 5 + k, rot: (((id * 37 + k * 11) % 9) - 4) * 0.008, draggable: true, cursor: "grab",
                    hit: p => !solved && Math.abs(p.x - c.x) <= c.w / 2 && Math.abs(p.y - c.y) <= CARD_H / 2,
                    draw(g, _s, f) { V.card(g, c, {placed: placed.includes(id), solved: solved && placed.includes(id), bad: stage.time < badUntil && bad.includes(id), lifted: !!c.lifted, hovered: f?.hovered, color}); },
                    onGrab() { ctx.sound?.play("tick", {volume: 0.3}); },
                    onDrop(_q, _zone, moved) { if (moved) { const s = placed.indexOf(id); if (s >= 0) placed[s] = null; arrange(); } return true; },
                    onClick() { const s = placed.indexOf(id); if (s >= 0) placed[s] = null; else { const free = placed.indexOf(null); if (free < 0) { ctx.toast("Xanalar doludur. Əvvəlcə bir kartı geri qaytarın.", {}); return; } placed[free] = id; } arrange(); },
                };
                return stage.add(c);
            });
            zones = rects.map((r, s) => stage.zone({...r, accepts: () => !solved, onDrop(obj) { put(obj.id, s); return true; }}));
            for (const c of cards) stage.tween(c, target(c), 0.45);
            sync();
        }
        const target = c => { const s = placed.indexOf(c.id); return s >= 0 ? {x: rects[s].x + rects[s].w / 2, y: rects[s].y + rects[s].h / 2} : {x: c.home.x, y: c.home.y}; };
        function put(id, s) {
            const prev = placed.indexOf(id), there = placed[s]; if (prev >= 0) placed[prev] = null;
            placed[s] = id; if (there != null && there !== id && prev >= 0) placed[prev] = there;
            arrange();
        }
        function arrange() { for (const c of cards) stage.tween(c, target(c), 0.3); ctx.sound?.play("pop", {volume: 0.35}); ctx.hint(""); sync(); ctx.changed(); }
        function clearSlots() { if (solved) return; placed.fill(null); arrange(); }
        function verify() {
            if (solved) { next(); return; }
            const r = M.check(it, placed);
            if (r.why === "empty") { ctx.toast("Bütün xanaları doldurun: hər xanaya bir kart.", {}); return; }
            if (!r.ok) {
                tried = true; st.streak = 0; bad = r.why === "extra" ? r.cards : placed.slice(); badUntil = stage.time + 0.9; stage.shake(5, 0.3); ctx.sound?.play("error", {volume: 0.6});
                ctx.toast(r.why === "order" ? WRONG.order : WRONG[it.kind === "order" ? "agree" : it.kind], {kind: "warn"}); sync(); ctx.changed(); return;
            }
            solved = true; st.log[it.id] = {first: !tried}; st.streak = tried ? 0 : st.streak + 1; st.best = Math.max(st.best, st.streak);
            ctx.sound?.play("ding"); for (const rc of rects) parts.emit({kind: "spark", x: rc.x + rc.w / 2, y: rc.y + 10, count: 12, speed: 220, spread: 3.2, life: 0.8, size: 3.4, color: "#3fbf7f", gravity: 380});
            table.add([it.en, M.solution(it), kindOf(it.kind).name, tried ? "təkrar cəhdlə" : "ilk cəhddə"]); ctx.announce(`Düzgündür: ${M.solution(it)}`);
            evaluate(); sync(); ctx.changed();
        }
        function next() {
            const j = M.nextOpen(ids, st.log, st.pos);
            if (j < 0) { ctx.toast("Bu dəstədəki cümlələrin hamısı hazırdır. «Yeni dəstə» ilə yenidən məşq edə bilərsiniz.", {kind: "ok"}); return; }
            st.pos = j; ctx.sound?.play("whoosh", {volume: 0.3}); build(); ctx.changed();
        }
        function setKind(k) { st.kind = k; ids = M.deck(st.seed, k); const j = ids.findIndex(id => !st.log[id]); st.pos = Math.max(0, j); build(); ctx.changed(); }
        function newDeck() { st.seed += 1; st.log = {}; ids = M.deck(st.seed, st.kind); st.pos = 0; table.clear(); build(); ctx.changed(); ctx.toast("Yeni dəstə: cümlələrin və kartların sırası dəyişdi, sayğaclar sıfırdan başlayır.", {}); }
        function evaluate() {
            const g = M.goals(st.log, st.best), win = (id, ok) => { if (!ok || won.has(id)) return; won.add(id); ctx.complete?.(id); if (live) parts.emit({kind: "spark", x: 600, y: 60, count: 30, speed: 260, spread: 6.283, life: 1, size: 3.6, color: "#ffd166", gravity: 240}); };
            win("soz-sirasi", g.order); win("yalanci-dost", g.friend); win("idiom", g.idiom); win("uzlasma", g.agree); win("seriya", g.streak); win("emalatxana", g.total);
        }

        // ── səhnə ─────────────────────────────────────────────────────
        stage.on("background", g => {
            const k = kindOf(it.kind);
            g.drawImage(V.base, 0, 0, stage.W, stage.H);
            V.boards(g, {en: it.en, az: M.sentence(it, placed, solved), kind: k.name, color: k.color, solved, pos: st.pos + 1, total: ids.length, t: stage.time});
            rects.forEach((r, s) => V.slot(g, r, {filled: placed[s] != null, solved, bad: stage.time < badUntil, index: s}));
            if (solved) V.note(g, it.note); else V.prompt(g, placed.includes(null) ? "Kartı xanaya sürükləyin və ya üzərinə toxunun · artıq kart masada qalmalıdır" : "Hazırdırsa, «Yoxla» basın");
        });

        // ── panel ─────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "done", label: "Düzgün tərcümə", color: "#3f9a6a"}, {id: "first", label: "İlk cəhddə", color: "#3f9a6a"}, {id: "streak", label: "Səhvsiz seriya", color: "#d0643f"}, {id: "pos", label: "Cümlə", color: "#3f8fd0"},
            {id: "en", label: "İngiliscə", wide: true}, {id: "az", label: "Qurduğunuz cümlə", wide: true},
        ]);
        const run = ctx.side.section("Emalatxana");
        const kindC = run.chips({label: "Cümlələrin növü", value: st.kind, options: FILTERS, onChange: setKind});
        const rr = run.row(), goB = rr.button({label: "Yoxla", kind: "primary", onClick: verify}); rr.button({label: "Növbəti cümlə", onClick: next});
        const r2 = run.row(), clrB = r2.button({label: "Kartları qaytar", onClick: clearSlots}); r2.button({label: "Yeni dəstə", onClick: newDeck});
        const noteN = ctx.side.section("İzah").note("");
        ctx.side.section("Necə işləyir").note("İngilis cümləsində sıra sabitdir: mübtəda, xəbər, tamamlıq. Azərbaycan dilində neytral cümlədə xəbər sonda gəlir, artikl, köməkçi fel və sözönlərinin işini isə şəkilçilər görür. «Yalançı dostlar» iki dildə oxşar səslənən, amma mənası fərqli sözlərdir. İdiom bütöv ifadə kimi tərcümə olunur: sözləri yox, mənanı çevirin. Hər cümlədə bir və ya iki artıq kart var, onlar masada qalmalıdır. Cümlələr məşq üçün yazılıb.", "key");

        const table = ctx.bottom.table({columns: ["İngiliscə", "Azərbaycanca", "Növ", "Cəhd"], max: 30, empty: "Jurnal boşdur. Düzgün qurulan hər cümlə bura yazılır."});
        if (Array.isArray(sv.rows)) table.load(sv.rows.slice(-30));
        const chart = ctx.bottom.chart({title: "Növlər üzrə düzgün tərcümələr", x: {label: "növ", min: 0, max: 5}, y: {label: "cümlə", min: 0, max: 8}, series: M.KINDS.map(k => ({id: k.id, color: k.color, type: "bar"}))});
        chart.el.append(ctx.bottom.legend(M.KINDS.map(k => ({label: k.name, color: k.color}))).el);

        function sync() {
            const t = M.tally(st.log), az = M.sentence(it, placed, solved);
            read.set("done", `${t.total} / ${M.ITEMS.length}`); read.set("first", String(t.first)); read.set("streak", `${st.streak} (ən yaxşı ${st.best})`); read.set("pos", `${st.pos + 1} / ${ids.length}`);
            read.set("en", it.en); read.set("az", az || "—");
            kindC.set(st.kind); goB.setLabel(solved ? "Davam" : "Yoxla"); clrB.disable(solved);
            noteN.set(solved ? it.note : `${kindOf(it.kind).name}. İzah düzgün cavabdan sonra açılır. Cəhdlərin sayı məhdud deyil.`);
            M.KINDS.forEach((k, i) => chart.set(k.id, [[i + 1, t[k.id]]]));
        }
        evaluate(); live = true; build({placed: sv.placed, tried: sv.tried});
        if (!ctx.saved) ctx.hint("Masadakı kartları xanalara düzün: ingilis cümləsinin Azərbaycan dilində qarşılığını qurun.");
        return {
            save: () => ({seed: st.seed, kind: st.kind, pos: st.pos, log: st.log, streak: st.streak, best: st.best, placed: placed.slice(), tried, rows: table.rows()}),
            reset() { won.clear(); parts.clear(); table.clear(); load({}); live = false; evaluate(); live = true; build(); },
            destroy() { parts.clear(); },
        };
    },
};
