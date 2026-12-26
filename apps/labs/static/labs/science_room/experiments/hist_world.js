// Tarix · Dünya tarixi: e.ə. 3500-dən bu günə səkkiz dövr. Lenti çəkin — xəritənin rəngi, dövlətlər və hadisələr dövrə görə dəyişir;
// Azərbaycan ayrıca böyüdülmüş pəncərədə və qızılı rənglə göstərilir.
// Məlumat: hist_world_data.json (hist_world_load.js yükləyir), model: hist_world_model.js, rəsm: hist_world_draw.js, yan panel: hist_world_panel.js.
import {createScene, PALETTES, TL} from "./hist_world_draw.js";
import {loadWorld} from "./hist_world_load.js";
import {createModel, smooth, yearText} from "./hist_world_model.js";
import {createPanelUi} from "./hist_world_panel.js";

const START = 1501, LAP = 44, FADE = 0.7, BANNER = 1.9, STEP = 1.5;

function start(ctx, M) {
    const {stage, kit} = ctx, {fx} = kit, scene = createScene(kit, M), mq = window.matchMedia?.("(prefers-reduced-motion: reduce)"), calm = () => !!mq?.matches;
    const sound = (n, o) => ctx.sound?.play(n, {volume: 0.3, ...o}), arr = v => (Array.isArray(v) ? v : []), powerById = new Map(M.powers.map(p => [p.id, p]));
    const st = {};
    function load(q) {
        const s = q.sel, sel = s && ((s.kind === "event" && M.eventById.has(s.id)) || (s.kind === "power" && powerById.has(s.id))) ? {kind: s.kind, id: s.id} : null;
        Object.assign(st, {
            year: Number.isFinite(q.year) ? fx.clamp(q.year, M.FIRST, M.LAST) : START, sel, playing: false, touched: q.touched === true,
            filter: M.regions.some(r => r.id === q.filter && r.id !== M.home) ? q.filter : "",
            eras: [...new Set(arr(q.eras).filter(id => M.eras.some(e => e.id === id)))], regs: [...new Set(arr(q.regs).filter(id => M.regions.some(r => r.id === id)))],
            viewed: [...new Set(arr(q.viewed).filter(id => M.eventById.has(id)))].slice(-40),
            answers: M.quiz.map((x, i) => (arr(q.answers)[i] === x.right ? x.right : "")), order: arr(q.order).filter(id => M.order.includes(id)),
        });
        if (!M.rightOrder(st.order)) st.order = [];
    }
    load(ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {});

    let eraNow = M.eraOf(st.year), pal = PALETTES[eraNow.id], from = pal, to = pal, mixK = 1, bannerK = 0, t = 0, stepT = 0, panelT = 0, stale = true, hit = {pins: [], blobs: []}, hover = null;
    const K = () => (stage.canvas.clientWidth < 620 ? 1.75 : 1);
    const touch = () => { if (!st.touched) { st.touched = true; ctx.hint(""); } visit(eraNow); };
    function visit(era) { if (st.touched && !st.eras.includes(era.id)) { st.eras.push(era.id); if (M.erasDone(st.eras) >= M.eras.length) ctx.complete?.("eras"); } }
    /** Dövr dəyişdi: rənglər köhnə palitradan yenisinə qarışaraq keçir, ortada dövrün adı görünür. Az hərəkət rejimində dərhal dəyişir. */
    function eraChanged(era) {
        eraNow = era; from = pal; to = PALETTES[era.id];
        if (calm()) { mixK = 1; pal = to; bannerK = 0; } else { mixK = 0; bannerK = 0.001; }
        sound("tick", {pitch: 0.8}); ctx.announce?.(`${era.name}, ${era.years}`); visit(era);
    }
    function setYear(y) { st.year = fx.clamp(y, M.FIRST, M.LAST); const era = M.eraOf(st.year); if (era !== eraNow) eraChanged(era); stale = true; }
    function stop() { if (st.playing) { st.playing = false; setYear(M.whole(st.year)); } }
    function togglePlay() {
        touch();
        if (st.playing) { stop(); ctx.changed(); return; }
        if (st.year >= M.LAST) setYear(M.FIRST);
        st.playing = true; stepT = 0; stale = true;
    }
    /** Ən yaxın sonrakı/əvvəlki hadisənin ilinə keçir; tapılmasa false. */
    function stepEvent(d) {
        const y = M.whole(st.year), e = d > 0 ? M.events.find(q => q.year > y) : M.events.findLast(q => q.year < y);
        if (!e) return false;
        setYear(e.year); return true;
    }
    function select(sel, quiet) {
        st.sel = sel; stale = true;
        if (sel?.kind === "event") {
            const e = M.eventById.get(sel.id);
            st.viewed = [...st.viewed.filter(id => id !== e.id), e.id].slice(-40);
            if (!st.regs.includes(e.region)) { st.regs.push(e.region); if (M.regionsDone(st.regs) >= M.regions.length) ctx.complete?.("regions"); }
            if (!quiet) { sound("pop"); ctx.announce?.(`${yearText(e.year)}: ${e.name}. ${e.text}.`); }
        } else if (sel) { const p = powerById.get(sel.id); sound("pop"); ctx.announce?.(`${p.name}, ${M.spanText(p)}`); }
        ctx.changed();
    }
    const act = {
        toEra(i) { touch(); stop(); const e = M.eras[fx.clamp(i, 0, M.eras.length - 1)]; setYear(e.from); ctx.changed(); },
        stepEra(d) { act.toEra(M.eraIndex(st.year) + d); },
        stepEvent(d) { touch(); stop(); if (!stepEvent(d)) ctx.toast(d > 0 ? "Bu, lentdəki son hadisədir." : "Bu, lentdəki ilk hadisədir.", {}); ctx.changed(); },
        togglePlay, drag(y) { touch(); stop(); setYear(M.whole(y)); },
        jump(y) { touch(); stop(); setYear(y); ctx.changed(); },
        pick(id) { touch(); stop(); setYear(M.eventById.get(id).year); select({kind: "event", id}); },
        answer(i, id) {
            const q = M.quiz[i], e = M.eventById.get(id), about = M.eventById.get(q.about);
            if (id !== q.right) { sound("error"); ctx.toast(`Yox: «${e.name}» ${yearText(e.year)}-ci ilə aiddir, «${about.name}» isə ${yearText(about.year)}. Lentdə yoxlayın.`, {kind: "warn"}); return; }
            st.answers[i] = id; sound("ding"); ctx.toast(`Düzdür: ${yearText(about.year)} və ${yearText(e.year)} — arada cəmi ${Math.abs(about.year - e.year)} il var.`, {kind: "ok"});
            if (M.quizRight(st.answers) >= M.quiz.length) ctx.complete?.("sync");
            stale = true; ctx.changed();
        },
        orderTap(id) {
            st.order.push(id); stale = true;
            if (st.order.length < M.order.length) { ctx.changed(); return; }
            if (M.rightOrder(st.order)) { sound("ding"); ctx.complete?.("order"); } else { sound("error"); st.order = []; ctx.toast("Sıra düz deyil. Hadisələrin ilinə lentdən baxıb yenidən cəhd edin.", {kind: "warn"}); }
            ctx.changed();
        },
        orderReset() { st.order = []; stale = true; ctx.changed(); },
    };
    const ui = createPanelUi(ctx, M, st, act);

    // ── səhnə ─────────────────────────────────────────────────────────────
    const selView = () => (!st.sel ? null : st.sel.kind === "event" ? {kind: "event", e: M.eventById.get(st.sel.id)} : {kind: "power", id: st.sel.id, p: powerById.get(st.sel.id)});
    /** Nöqtənin altındakı nişan (öndə) və ya dövlət dairəsi (ən kiçiyi). */
    function target(p) {
        const r = 15 * K(), pin = hit.pins.map(q => ({q, d: Math.hypot(q.x - p.x, q.y - p.y)})).filter(a => a.d <= r).sort((a, b) => a.d - b.d)[0];
        if (pin) return {kind: "event", id: pin.q.e.id};
        const blob = hit.blobs.filter(b => ((p.x - b.x) / b.rx) ** 2 + ((p.y - b.y) / b.ry) ** 2 <= 1).sort((a, b) => !!b.inset - !!a.inset || a.rx * a.ry - b.rx * b.ry)[0];
        return blob ? {kind: "power", id: blob.p.id} : null;
    }
    const offUpdate = stage.on("update", (dt, real) => {
        t += real; panelT += real;
        if (mixK < 1) { mixK = Math.min(1, mixK + real / FADE); pal = mixK >= 1 ? to : scene.mixPal(from, to, smooth(mixK)); }
        if (bannerK > 0) { bannerK += real / BANNER; if (bannerK >= 1) bannerK = 0; }
        if (st.playing && dt > 0) {
            if (calm()) { stepT += dt; if (stepT >= STEP) { stepT = 0; if (!stepEvent(1)) { setYear(M.LAST); st.playing = false; ctx.changed(); } } }
            else { const pos = M.posOf(st.year) + dt / LAP; setYear(M.yearOf(pos)); if (pos >= 1) { st.playing = false; ctx.changed(); } }
        }
        const p = stage.pointer, h = p.inside && p.y < TL.top ? target(p) : null;
        hover = h?.kind === "event" ? M.eventById.get(h.id) : null;
        if (stale && panelT >= (st.playing ? 0.2 : 0)) { stale = false; panelT = 0; ui.show(); }
    });
    const offDraw = stage.on("background", g => {
        const k = K(), sel = selView();
        hit = scene.world(g, {pal, year: st.year, K: k, sel, hover, t, calm: calm(), playing: st.playing});
        scene.plate(g, st.year, eraNow, pal, k); scene.sign(g, eraNow, pal, k, 0.3 + 0.7 * mixK); scene.caption(g, sel, k);
        if (bannerK > 0) scene.banner(g, eraNow, pal, bannerK);
        scene.band(g, {year: st.year, pal, K: k, playing: st.playing});
    });
    const band = stage.add({z: 5, cursor: "pointer", hit: p => p.y >= TL.top, onPointerDown(p) {
        touch();
        if (Math.hypot(p.x - 46, p.y - 660) <= 34) { togglePlay(); return {up() {}}; }
        stop(); const go = q => setYear(M.yearOf((q.x - TL.x0) / (TL.x1 - TL.x0))); go(p);
        return {move: go, up() { setYear(M.whole(st.year)); ctx.changed(); }};
    }});
    const map = stage.add({z: 1, cursor: "pointer", hit: p => p.y < TL.top && (!!target(p) || !!st.sel), onClick(p) {
        touch(); const next = target(p);
        if (!next) { st.sel = null; stale = true; ctx.changed(); return; }
        select(st.sel && st.sel.kind === next.kind && st.sel.id === next.id ? null : next);
    }});
    ui.show();
    ctx.hint(st.touched ? "" : "Aşağıdakı lenti çəkin və ya «Oxut» düyməsinə basın; xəritədəki nişanlara basıb hadisəni oxuyun.");
    return {
        save: () => ({year: M.whole(st.year), sel: st.sel, touched: st.touched, filter: st.filter, eras: st.eras, regs: st.regs, viewed: st.viewed, answers: st.answers, order: st.order}),
        reset() { load({}); eraNow = M.eraOf(st.year); pal = from = to = PALETTES[eraNow.id]; mixK = 1; bannerK = 0; ui.reset(); ctx.hint("Aşağıdakı lenti çəkin və ya «Oxut» düyməsinə basın; xəritədəki nişanlara basıb hadisəni oxuyun."); },
        onPause(p) { if (p && st.playing) { stop(); stale = true; } },
        destroy() { offUpdate(); offDraw(); stage.remove(band); stage.remove(map); },
    };
}

export default {
    id: "hist_world",
    title: "Dünya tarixi",
    goal: "Dünya tarixinin səkkiz dövrünü zaman lenti ilə gəzin: hər dövrdə hansı dövlətlər olub, dünyada və Azərbaycanda eyni vaxtda nə baş verib?",
    width: 1200, height: 720,
    tasks: [
        {id: "eras", text: "Səkkiz dövrün hamısını gəzin və hər birində xəritənin, dövlətlərin necə dəyişdiyinə baxın"},
        {id: "regions", text: "Altı bölgənin hər birindən (Azərbaycan da daxil) ən azı bir hadisəni açıb oxuyun"},
        {id: "sync", text: "«Zamandaş hadisə»: dörd Azərbaycan hadisəsi ilə eyni vaxtda dünyada nə baş verdiyini tapın"},
        {id: "order", text: "Beş dünya hadisəsini ən qədimdən ən yenisinə doğru düzgün sıralayın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx;
        let app = null, dead = false, failed = false;
        const offWait = stage.on("background", g => {
            if (app) return;
            g.fillStyle = "#e9dcbb"; g.fillRect(0, 0, 1200, 720); g.fillStyle = "#4a3a22"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = kit.draw.font(26, 700);
            g.fillText(failed ? "Məlumat yüklənmədi. Səhifəni yeniləyib yenidən cəhd edin." : "Xəritə yüklənir…", 600, 360); g.textBaseline = "alphabetic";
        });
        loadWorld().then(data => { if (!dead) app = start(ctx, createModel(data)); }).catch(() => { failed = true; if (!dead) ctx.toast("Dünya tarixinin məlumatı yüklənmədi.", {kind: "warn"}); });
        return {
            save: () => (app ? app.save() : ctx.saved),
            reset() { app?.reset(); },
            onPause(p) { app?.onPause(p); },
            destroy() { dead = true; offWait(); app?.destroy(); },
        };
    },
};
