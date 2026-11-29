// Planet orbitləri · yan panel (ölçmələr, ulduz, seçilmiş cisim, hazır orbitlər, avadanlıq, görünüş)
// və aşağı jurnal (T²–a³ qrafiki uyğunlaşdırılmış xətt ilə, enerji qrafiki, ölçmə cədvəli).
// Hər sürükləmə əməliyyatının klaviatura ilə əvəzi var (düymələr).
import {MASS, PRESETS, TYPE_LABEL} from "./kepler_physics.js";
import {fitThroughOrigin} from "./kepler_tools.js";

const MASS_OPTS = [
    {value: "earth", label: "Yer kimi", m: MASS.earth},
    {value: "jupiter", label: "Yupiter kimi", m: MASS.jupiter},
    {value: "giant", label: "10 Yupiter", m: MASS.giant},
];

export function createPanels(K) {
    const {ctx, kit, st, sys, trackers, KMS} = K;
    const fmt = kit.fmt;
    const side = ctx.side, bottom = ctx.bottom;
    const scaleOf = K.scaleOf;

    const read = side.section("Ölçmələr").readouts([
        {id: "type", label: "Orbitin növü", wide: true, color: "#2563eb"},
        {id: "e", label: "Ekssentrisitet e", digits: 3},
        {id: "a", label: "Böyük yarımox a", unit: "a.v.", digits: 3},
        {id: "T", label: "Period (nəzəri)", unit: "il", digits: 3},
        {id: "Tm", label: "Period (saniyəölçən)", unit: "il", digits: 3, color: "#7c3aed"},
        {id: "r", label: "Məsafə r", unit: "a.v.", digits: 3},
        {id: "v", label: "Sürət v", unit: "km/s", digits: 1},
        {id: "k", label: "T²/a³ (uyğunlaşdırma)", wide: true, color: "#7c3aed"},
        {id: "dE", label: "Enerjinin dəyişməsi ΔE/E", wide: true},
    ]);

    const starSec = side.section("Ulduz");
    const massSlider = starSec.slider({label: "Ulduzun kütləsi", min: 0.2, max: 3, step: 0.05, value: st.M, unit: "M☉", digits: 2,
        onInput: v => K.setStarMass(v), onChange: () => ctx.changed()});

    const bodySec = side.section("Seçilmiş cisim", {note: "Planetə toxunub seçin. Yaşıl oxun ucu — başlanğıc sürət."});
    const massChips = bodySec.chips({label: "Planetin kütləsi", options: MASS_OPTS.map(o => ({value: o.value, label: o.label})), value: "earth",
        onChange: v => {
            const b = K.selected();
            if (!b || b.kind !== "planet") { ctx.toast("Kütlə yalnız planet üçün dəyişir.", {kind: "warn"}); syncUI(); return; }
            b.m = MASS_OPTS.find(o => o.value === v).m;
            K.finishEdit([b]);
            ctx.announce(`${b.name}: kütlə ${MASS_OPTS.find(o => o.value === v).label}`);
        }});
    const r1 = bodySec.row();
    r1.button({label: "Növbəti cisim", onClick: () => K.cycle()});
    r1.button({label: "Dairəvi sürət", onClick: () => { K.makeCircular(K.selected()); ctx.announce("Sürət dairəvi orbitə uyğunlaşdırıldı"); }});
    const r2 = bodySec.row();
    r2.button({label: "Sürət −5%", onClick: () => K.scaleSpeed(K.selected(), 0.95)});
    r2.button({label: "Sürət +5%", onClick: () => K.scaleSpeed(K.selected(), 1.05)});
    r2.button({label: "Sil", kind: "danger", onClick: () => K.removeBody(K.selected())});

    const presetSec = side.section("Hazır orbitlər", {note: "Real a və e (NASA); hərəkət perihelidən başlayır."});
    const pr = presetSec.row();
    PRESETS.forEach(p => pr.button({label: p.name, onClick: () => K.preset(p.id)}));
    presetSec.button({label: "Dördü birlikdə", kind: "primary", onClick: () => K.presetAll()});

    const tools = side.section("Avadanlıq", {note: "Rəfdən sürükləməyin klaviatura ilə əvəzi."});
    const t1 = tools.row();
    t1.button({label: "Planet əlavə et", onClick: () => {
        const star = sys.star();
        const used = sys.bodies.filter(b => b.kind === "planet").map(b => Math.hypot(b.x - star.x, b.y - star.y));
        let r = 0.6;
        while (used.some(u => Math.abs(u - r) < 0.25) && r < 3) r += 0.3;
        const ang = sys.count() * 2.1;
        K.addPlanet(star.x + r * Math.cos(ang), star.y + r * Math.sin(ang));
    }});
    t1.button({label: "Ay əlavə et", onClick: () => {
        const sel = K.selected();
        const pl = sel?.kind === "planet" ? sel : sel?.kind === "moon" ? sys.host(sel) : sys.bodies.find(b => b.kind === "planet");
        K.addMoon(pl?.kind === "planet" ? pl : null, null);
    }});
    const t2 = tools.row();
    t2.button({label: "Saniyəölçəni qoş", onClick: () => { const b = K.selected(); if (b) K.attachWatch(b); else ctx.toast("Əvvəlcə cisim seçin.", {kind: "warn"}); }});
    t2.button({label: "Jurnala yaz", kind: "primary", onClick: () => K.logManual()});

    const viewSec = side.section("Görünüş");
    const tg = {};
    const toggles = [
        ["trail", "Orbit izi"], ["foci", "Fokuslar və yarımoxlar"], ["vel", "Sürət vektorları"], ["force", "Qüvvə vektorları (√F miqyası)"],
        ["areas", "Bərabər sahələr (Keplerin II qanunu)"], ["apsides", "Periheli və afeli"], ["follow", "Kamera seçilmiş cismi izləsin (Ay — planetini)"],
    ];
    for (const [key, label] of toggles) {
        tg[key] = viewSec.toggle({label, value: st[key], onChange: v => {
            st[key] = v;
            if (key === "areas") { if (v) K.restartSweeps(); else K.sweeps.stop(); }
            if (key === "trail" && !v) K.trails.clear();
            ctx.changed();
        }});
    }
    const zoomSlider = viewSec.slider({label: "Miqyas", min: 0, max: 100, step: 1, value: st.zoom,
        format: z => `1 a.v. = ${Math.round(scaleOf(z))} px`, onInput: v => { st.zoom = v; }, onChange: () => ctx.changed()});
    const rateSlider = viewSec.slider({label: "Zamanın axını", min: 0.05, max: 1, step: 0.05, value: st.rate, unit: "il/s", digits: 2,
        onInput: v => { st.rate = v; }, onChange: () => ctx.changed()});
    viewSec.button({label: "Hamısını göstər", onClick: () => K.fit()});

    side.section("Necə işləyir").note("Planeti tutub ulduzun ətrafında istənilən yerə aparın, yaşıl oxun ucunu çəkib sürəti verin və buraxın. " +
        "Yaşıl halqa — dairəvi, qırmızı — qaçış sürəti (ox ona yaxınlaşanda «yapışır»). Rəfdən planet, Ay və saniyəölçən gətirin: " +
        "saniyəölçən planetin bir tam dövrünü ölçüb jurnala a, e, T, T²/a³ yazır. Ölçülər miqyassızdır — planet diskləri böyüdülüb. " +
        "Ulduzun kütləsini dəyişəndə planetin sürəti dəyişmir — orbit dərhal başqalaşır.");

    // ── jurnal ──────────────────────────────────────────────────────────
    const kChart = bottom.chart({title: "Keplerin III qanunu: T² — a³ (nöqtə — ölçmə, bənövşəyi — uyğunlaşdırma, boz — T² = a³/M)", x: {label: "a³, a.v.³", min: 0}, y: {label: "T², il²", min: 0},
        series: [{id: "theory", color: "#94a3b8"}, {id: "fit", color: "#7c3aed"}, {id: "other", color: "#cbd5e1", type: "dots"}, {id: "meas", color: "#7c3aed", type: "dots"}]});
    const energyChart = bottom.chart({title: "Enerji vahid kütləyə: K = v²/2 (göy), U = −GM/r (yaşıl), E = K + U (bənövşəyi, sabit)", x: {label: "t, il"}, y: {label: "a.v.²/il²"},
        series: [{id: "K", color: "#2563eb"}, {id: "U", color: "#16a34a"}, {id: "E", color: "#7c3aed"}]});
    const table = bottom.table({columns: ["#", "Cisim", "Mərkəz", "M, M☉", "a, a.v.", "e", "T, il", "T²/a³", "v_p, km/s", "v_a, km/s"]});

    let fitK = null, fitN = 0;
    function updateKepler() {
        const rows = st.measures.filter(m => m.star);
        const cur = rows.filter(m => Math.abs(m.M - st.M) / st.M < 0.01), other = rows.filter(m => !cur.includes(m));
        const pts = cur.map(m => [m.a ** 3, m.T * m.T]);
        fitK = pts.length ? fitThroughOrigin(pts) : null; fitN = pts.length;
        const xmax = Math.max(1, ...rows.map(m => m.a ** 3)) * 1.15;
        kChart.set("theory", [[0, 0], [xmax, xmax / st.M]]);
        kChart.set("fit", fitK ? [[0, 0], [xmax, fitK * xmax]] : []);
        kChart.set("meas", pts);
        kChart.set("other", other.map(m => [m.a ** 3, m.T * m.T]));
    }
    function plotEnergy(list) {
        if (list.length < 2) return;
        energyChart.axes({min: list[0][0], max: Math.max(list.at(-1)[0], list[0][0] + 0.1)});
        energyChart.set("K", list.map(p => [p[0], p[1]]));
        energyChart.set("U", list.map(p => [p[0], p[2]]));
        energyChart.set("E", list.map(p => [p[0], p[3]]));
    }
    function syncUI() {
        massSlider.set(st.M);
        zoomSlider.set(st.zoom);
        rateSlider.set(st.rate);
        for (const [key] of toggles) tg[key].set(st[key]);
        const b = K.selected();
        const opt = b && MASS_OPTS.find(o => Math.abs(o.m - b.m) / o.m < 0.02);
        massChips.set(opt ? opt.value : "");
    }
    K.syncUI = syncUI;

    let tick = 0;
    ctx.stage.on("overlay", () => {
        tick++;
        if (tick % 6) return;
        const b = K.selected();
        const el = b && sys.elements(b);
        if (el) {
            read.set("type", `${b.name}: ${TYPE_LABEL[el.type]}`);
            read.set("e", el.e);
            read.set("a", el.bound ? el.a : "∞");
            read.set("T", el.bound ? el.T : "—");
            read.set("r", el.r);
            read.set("v", el.v * KMS);
        } else {
            for (const id of ["type", "e", "a", "T", "r", "v"]) read.set(id, "—");
        }
        const w = st.watchId != null && sys.byId(st.watchId), last = w && trackers.get(w.id)?.last;
        read.set("Tm", last ? last.T : w ? "ölçülür…" : "—");
        read.set("k", fitK ? `${fmt(fitK, 3)} il²/a.v.³ (${fitN} ölçmə; 1/M = ${fmt(1 / st.M, 3)})` : "—");
        const E = sys.energy();
        read.set("dE", st.E0 ? `${fmt(Math.abs((E - st.E0) / st.E0) * 100, 4)} %` : "—");
    });

    return {table, energyChart, kChart, updateKepler, plotEnergy};
}
