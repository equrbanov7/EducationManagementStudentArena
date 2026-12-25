// Kimya · Qalvanik element: metal lövhələri stəkanlara salın, duz körpüsünü qoyun, gərginliyi ölçün.
// Nernst xəttini qurun, ventilyatoru işlədib Faradey qanununu yoxlayın, naməlum qatılığı gərginlikdən tapın.
import {CLIM, IDS, METALS, NEED, SECRET, TLIM, cell, deltaG, discharge, faraday, nernstLine, nernstSlope} from "./galvanic_model.js";
import {BK, BX, FAN, PM, RACK, REST, SL, ST, SW, createDraw} from "./galvanic_draw.js";

const SPEED = 200, NAMES = {L: "Sol", R: "Sağ"};

export default {
    id: "galvanic",
    title: "Qalvanik element",
    goal: "İki metal, iki məhlul və duz körpüsü elektrik cərəyanı verir. Gərginliyi ölçün və Nernst tənliyini yoxlayın.",
    tasks: [
        {id: "daniell", text: "Sinki sola, misi sağa salın (hər ikisi 1 mol/L), duz körpüsünü qoyun və +1,10 V alın"},
        {id: "series", text: "Ən azı 3 metalı mislə cütləyib gərginlikləri jurnala yazın (1 mol/L, 25 °C): hansı metal daha fəaldır?"},
        {id: "load", text: "Ventilyatora 1,5 V lazımdır: uyğun cütü tapın, anoddan ən azı 50 mq həll olana qədər işlədib kütlələri yazın"},
        {id: "nernst", text: "Bir cütdə qatılığı 100 dəfə dəyişib ən azı 4 nöqtə yazın və xəttin meylini Nernst tənliyi ilə müqayisə edin"},
        {id: "conc", text: "Hər iki stəkana eyni metalı salıb yalnız qatılıqları (ən azı 100 dəfə) fərqləndirin və gərginliyi yazın"},
        {id: "unknown", text: "Qatılığı naməlum olan mis məhlulunun qatılığını gərginlikdən hesablayın (10 % dəqiqliklə)"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fx} = kit, D = createDraw(kit, stage), fmt = D.fmt, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, arr = v => (Array.isArray(v) ? v : []), side = v => (v && IDS.includes(v.id) ? {id: v.id, c: Number.isFinite(v.c) ? fx.clamp(v.c, CLIM[0], 2) : 1} : null);
        const st = {L: side(sv.L), R: side(sv.R), bridge: sv.bridge === true, on: false, T: Number.isFinite(sv.T) ? fx.clamp(sv.T, ...TLIM) : 25, mode: sv.mode === "secret" ? "secret" : "free"}; let si = Number.isInteger(sv.si) ? Math.abs(sv.si) % SECRET.length : Math.floor(Math.random() * SECRET.length);
        const run = {q: 0, ma: 0, mc: 0, I: 0, fan: true, spin: 0, w: 0}, okRow = r => r && typeof r === "object" && typeof r.key === "string" && [r.lgQ, r.E, r.T].every(Number.isFinite); let held = null, over = "", told = false, log = arr(sv.log).filter(okRow).slice(-60), series = new Set(arr(sv.series).filter(x => IDS.includes(x)));
        const E = s => (s === "R" && st.mode === "secret" ? {id: "cu", c: SECRET[si]} : st[s]), kc = () => (E("L") && E("R") ? cell(E("L"), E("R"), st.T) : null), live = () => st.bridge && !!kc();
        function zero() { Object.assign(run, {q: 0, ma: 0, mc: 0, I: 0, fan: true}); if (st.on) toggle(false); chM.clear(); }
        function put(s, id) { if (s === "R" && st.mode === "secret") return ctx.toast("Sağ stəkanda naməlum məhlul var, onu dəyişmək olmaz.", {kind: "warn"}); st[s] = id ? {id, c: 1} : null; c["m" + s].set(id || ""); c["c" + s].set(0); sound?.play(id ? "drop" : "tick"); zero(); after(); }
        function setC(s, lg) { if (!st[s]) return; st[s].c = Math.round(10 ** fx.clamp(lg, -4, 0) * 1e6) / 1e6; c["c" + s].set(Math.log10(st[s].c)); zero(); after(); }
        function setBridge(v) { if (v !== st.bridge) sound?.play(v ? "clink" : "tick"); st.bridge = v; c.br.set(v); if (!v && st.on) toggle(false); after(); }
        function toggle(v) { st.on = v; c.on.set(v); sound?.play("click"); if (v && !live()) { ctx.toast(kc() ? "Duz körpüsü yoxdur: dövrə qapalı deyil, cərəyan axmır." : "Hər iki stəkana lövhə salın.", {kind: "warn"}); st.on = false; c.on.set(false); } else if (v && kc().E < NEED) ctx.toast(`Ventilyator dönmür: ${fmt(kc().E, 2)} V var, ${fmt(NEED, 1)} V lazımdır.`, {kind: "warn"}); }
        function after() {
            const k = kc(); if (!st.L && !st.R) { if (!ctx.saved) ctx.hint("Rəfdən sink lövhəsini (Zn) sol stəkana çəkin."); } else if (!k) ctx.hint("İndi o biri stəkana da lövhə salın."); else if (!st.bridge) ctx.hint("Voltmetr 0 göstərir: duz körpüsünü stəkanların üstünə çəkin."); else ctx.hint("");
            if (live() && st.mode === "free" && st.L.id === "zn" && st.R.id === "cu" && Math.abs(st.L.c - 1) < 0.02 && Math.abs(st.R.c - 1) < 0.02 && Math.abs(k.V - 1.104) < 0.006) ctx.complete?.("daniell"); ctx.changed();
        }
        // ── jurnal ──────────────────────────────────────────────────────────
        const no = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1), show = s => { const e = E(s); return s === "R" && st.mode === "secret" ? "Cu, c = ?" : `${METALS[e.id].sym}, ${D.conc(e.c)}`; }, need = () => { if (live()) return true; ctx.toast(kc() ? "Voltmetr 0 göstərir. Əvvəl duz körpüsünü qoyun." : "Əvvəl hər iki stəkana lövhə salın.", {kind: "warn"}); return false; };
        function logV() {
            if (!need()) return; const k = kc(), sec = st.mode === "secret", same = k.an.id === k.ca.id; let note = "—"; sound?.play("ding", {volume: 0.5});
            if (!sec) { log.push({key: `${k.an.id}/${k.ca.id}/${st.T}`, lgQ: +k.lgQ.toFixed(4), E: +k.E.toFixed(4), T: st.T, n: k.n}); log = log.slice(-60); }
            if (!sec && same) { const r = k.ca.c / k.an.c; if (r >= 99) { ctx.complete?.("conc"); ctx.toast("Metallar eynidir, gərginliyi yalnız qatılıq fərqi yaradır. Duru məhluldakı lövhə anoddur.", {kind: "ok"}); note = "qatılıq elementi"; } else ctx.toast("Qatılıqların nisbəti hələ 100-dən azdır.", {kind: "warn"}); }
            if (!sec && !same && [st.L.id, st.R.id].includes("cu") && Math.abs(st.T - 25) < 0.6 && Math.abs(st.L.c - 1) < 0.02 && Math.abs(st.R.c - 1) < 0.02) { const m = st.L.id === "cu" ? st.R.id : st.L.id; series.add(m); note = METALS[m].E < METALS.cu.E ? `${METALS[m].sym} misdən fəaldır` : `${METALS[m].sym} misdən passivdir`; if (series.size >= 3) ctx.complete?.("series"); }
            table.add([no(), show("L"), show("R"), fmt(st.T, 0), `${k.V > 0 ? "+" : ""}${fmt(k.V, 3)}`, sec ? "?" : fmt(k.lgQ, 2), note]); plot(true); ctx.changed();
        }
        function plot(done) {
            const l = log.at(-1); if (!l) { chN.clear(); return null; } const p = log.filter(r => r.key === l.key), ys = p.map(r => r.E); chN.set("p", p.map(r => [r.lgQ, r.E])); chN.axes({}, {min: Math.min(...ys) - 0.04, max: Math.max(...ys) + 0.04}); const f = nernstLine(log, l.key); chN.set("l", f ? [[-4, f.b - 4 * f.m], [4, f.b + 4 * f.m]].map(q => [q[0], q[1]]) : []); if (!f || !done) return f;
            const th = nernstSlope(l.n || 2, l.T); if (Math.abs(f.m / th - 1) < 0.05) { ctx.complete?.("nernst"); if (!told) ctx.toast(`Meyl ${fmt(f.m * 1000, 1)} mV, nəzəri ${fmt(th * 1000, 1)} mV: Nernst tənliyi doğrudur.`, {kind: "ok"}); told = true; } return f;
        }
        function logM() {
            if (run.q < 1) return ctx.toast("Hələ yük keçməyib. Açarı qoşun və bir az gözləyin.", {kind: "warn"}); const k = kc(), a = faraday(run.q, k.an.id), b = faraday(run.q, k.ca.id); table.add([no(), show("L"), show("R"), fmt(st.T, 0), `${k.V > 0 ? "+" : ""}${fmt(k.V, 3)}`, fmt(k.lgQ, 2), `${fmt(run.q, 0)} Kl: ${METALS[k.an.id].sym} −${fmt(run.ma, 1)} mq, ${METALS[k.ca.id].sym} +${fmt(run.mc, 1)} mq (Faradey: ${fmt(a, 1)}; ${fmt(b, 1)})`]); sound?.play("ding", {volume: 0.5});
            if (run.ma >= 50 && run.fan) ctx.complete?.("load"); else ctx.toast(run.fan ? `Anoddan ${fmt(run.ma, 0)} mq həll olub, 50 mq lazımdır.` : "Ventilyator bu cütlə dönmür: gərginliyi 1,5 V-dan böyük cüt tapın.", {kind: "warn"}); ctx.changed();
        }
        function guess(v) {
            if (st.mode !== "secret") return c.in.message("Əvvəl «Naməlum məhlul» rejiminə keçin.", "error"); if (!live()) return c.in.message("Əvvəl gərginliyi ölçün: sol lövhə və duz körpüsü lazımdır.", "error"); const x = parseFloat(String(v).trim().replace(",", ".")); if (!(x > 0)) return c.in.message("Müsbət ədəd yazın, məsələn 0,01.", "error");
            if (Math.abs(x / SECRET[si] - 1) <= 0.1) { c.in.message(`Doğrudur: c = ${D.conc(SECRET[si])} mol/L.`, "ok"); ctx.complete?.("unknown"); sound?.play("ding"); } else { c.in.message(x > SECRET[si] ? "Bu, çoxdur. n və işarəni yoxlayın." : "Bu, azdır. n və işarəni yoxlayın.", "error"); sound?.play("error", {volume: 0.4}); } ctx.changed();
        }

        // ── səhnə ──────────────────────────────────────────────────────────
        stage.on("update", dt => {
            const on = st.on && live(), k = on ? kc() : null, spin = on && k.E >= NEED; run.w += ((spin ? 15 : 0) - run.w) * Math.min(1, dt * 2); run.spin += run.w * dt; run.I = 0; if (!dt || !on || k.dead) return;
            const a = {...E("L")}, b = {...E("R")}; const d = discharge(a, b, dt * SPEED, st.T); if (st.mode === "free") { st.L.c = a.c; st.R.c = b.c; } run.I = d.I; run.q += d.q; run.ma += d.dma; run.mc += d.dmc; if (!spin) run.fan = false;
        });
        const flow = () => st.on && live() && !kc().dead, bs = s => st.mode === "secret" && s === "R";
        stage.on("background", g => {
            const t = stage.time, k = kc(); D.room(g, stage.W, stage.H); for (const id of IDS) { D.hook(g, RACK[id][0], RACK[id][1]); D.strip(g, id, RACK[id][0], RACK[id][1], ST.h, {label: true, hot: held?.id === id && !held.from}); }
            for (const s of ["L", "R"]) { const e = E(s), an = k && k.anode === s; D.beaker(g, s, e, {hot: over === s, secret: bs(s), inside() { if (!e || held?.from === s) return; D.strip(g, e.id, SL[s], 298, 262, {corr: an ? Math.min(0.9, run.ma / 160) : 0, grow: !an && run.mc > 0.5 ? Math.min(1, run.mc / 120) : 0}); if (flow()) D.ions(g, s, e, an, t); }}); }
            if (st.bridge && held !== "bridge") D.bridge(g, "on", {flow: flow(), anode: k?.anode, t}); else if (held !== "bridge") D.bridge(g, REST);
            D.wires(g, {on: st.on, spin: run.spin, flow: flow(), anode: k?.anode, t}); D.meter(g, k?.V ?? 0, live(), st.T);
            D.board(g, k ? {title: k.anode === "L" ? "Elektronlar: sol → sağ" : "Elektronlar: sağ → sol", k, anode: k.anode, I: run.I, ma: run.ma, mc: run.mc, q: run.q} : {title: "Element yığılmayıb", lines: ["1. İki lövhə salın", "2. Duz körpüsünü qoyun", "3. Voltmetrə baxın", "4. Açarı qoşun"]});
        });
        let pos = {x: 0, y: 0}; stage.on("overlay", g => { if (held === "bridge") D.bridge(g, pos, {held: true}); else if (held) D.strip(g, held.id, pos.x, pos.y - 40, ST.h, {label: true}); });
        const near = p => (p.y > 230 && p.y < 640 ? (Math.abs(p.x - BX.L) < 130 ? "L" : Math.abs(p.x - BX.R) < 130 ? "R" : "") : ""), carry = (id, from) => p => { held = {id, from}; pos = p; sound?.play("click", {volume: 0.4}); return {move(q) { pos = q; over = near(q); }, up(q) { const s = near(q ?? pos), h = held; held = null; over = ""; if (s && s !== h.from) { put(s, h.id); if (h.from) put(h.from, null); } else if (!s && h.from) put(h.from, null); }}; };
        for (const id of IDS) stage.add({z: 10, cursor: "grab", hit: p => Math.abs(p.x - RACK[id][0]) < 34 && p.y > RACK[id][1] - 14 && p.y < RACK[id][1] + ST.h + 8, onPointerDown: carry(id, "")});
        for (const s of ["L", "R"]) { stage.add({z: 9, cursor: "grab", hit: p => !!st[s] && !bs(s) && Math.abs(p.x - SL[s]) < 26 && p.y > 296 && p.y < 562, onPointerDown: p => carry(st[s].id, s)(p)}); for (const d of [-1, 1]) stage.add({z: 12, hit: p => !!st[s] && !bs(s) && Math.hypot(p.x - BX[s] - d * (PM.dx + (D.small() ? 14 : 0)), p.y - PM.y) < PM.r + 5, onClick() { sound?.play("drop", {volume: 0.6}); setC(s, Math.round((Math.log10(st[s].c) + d * 0.5) * 2) / 2); }}); }
        stage.add({z: 11, cursor: "grab", hit: p => (st.bridge ? p.x > 380 && p.x < 680 && p.y > 292 && p.y < 330 || (Math.abs(p.x - 398) < 18 || Math.abs(p.x - 662) < 18) && p.y > 292 && p.y < BK.y1 - 70 : Math.abs(p.x - REST.x) < 150 && p.y > 560 && p.y < 700), onPointerDown(p) { held = "bridge"; pos = p; return {move(q) { pos = q; }, up() { held = null; setBridge(Math.abs(pos.x - 530) < 190 && pos.y > 200 && pos.y < 620); }}; }});
        stage.add({z: 11, hit: p => Math.abs(p.x - SW.x) < 42 && Math.abs(p.y - SW.y) < 27 || Math.hypot(p.x - FAN.x, p.y - FAN.y) < FAN.r, onClick: () => toggle(!st.on)});

        // ── panel ──────────────────────────────────────────────────────────
        const c = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "v", label: "Gərginlik", unit: "V", color: "#b77b08"}, {id: "q", label: "lg Q", color: "#1d6fd8"}, {id: "g", label: "ΔG", unit: "kC/mol", color: "#1f9d57"}, {id: "m", label: "Ölçülən meyl", unit: "mV", color: "#b8431f"}]);
        const ms = ctx.side.section("Təcrübə"); c.mode = ms.chips({options: [{value: "free", label: "Sərbəst yığım"}, {value: "secret", label: "Naməlum məhlul"}], value: st.mode, onChange: v => { st.mode = v; zero(); mode(); after(); }}); const br = ms.row(); br.button({label: "Gərginliyi yaz", kind: "primary", onClick: logV}); br.button({label: "Kütlələri yaz", onClick: logM}); c.br = ms.toggle({label: "Duz körpüsü", value: st.bridge, onChange: setBridge}); c.on = ms.toggle({label: "Ventilyatorun açarı", value: false, onChange: toggle});
        const opts = [...IDS.map(i => ({value: i, label: METALS[i].sym})), {value: "", label: "boş"}], sec = {}; for (const s of ["L", "R"]) { const p = (sec[s] = ctx.side.section(`${NAMES[s]} stəkan`)); c["m" + s] = p.chips({label: "Metal lövhə və onun duzunun məhlulu", options: opts, value: st[s]?.id ?? "", onChange: v => put(s, v || null)}); c["c" + s] = p.slider({label: `${NAMES[s]} qatılıq`, min: -4, max: 0, step: 0.05, value: st[s] ? Math.min(0, Math.log10(st[s].c)) : 0, format: v => `${D.conc(10 ** v)} mol/L`, onInput: v => setC(s, v), onChange: () => ctx.changed()}); }
        const ts = ctx.side.section("Şərait"); c.T = ts.slider({label: "Temperatur", min: TLIM[0], max: TLIM[1], step: 1, value: st.T, unit: "°C", digits: 0, onInput: v => { st.T = v; }, onChange: () => ctx.changed()});
        const us = ctx.side.section("Naməlum qatılıq"); c.in = us.input({label: "Mis ionlarının qatılığı, mol/L", placeholder: "məsələn 0,01", submitLabel: "Yoxla", maxLength: 10, onSubmit: guess}); us.button({label: "Başqa məhlul", onClick: () => { si = (si + 1) % SECRET.length; c.in.message(""); zero(); after(); }});
        ctx.side.section("Necə işləyir").note("Fəal metal (anod) ionlaşıb məhlula keçir və elektronlarını naqilə verir, katodda isə ionlar metala çevrilir. Duz körpüsü məhlulların yükünü tarazlayır, onsuz cərəyan dərhal dayanar. Nernst tənliyi: E = E° − (RT/nF)·ln Q; 25 °C-də n = 2 olanda Q 10 dəfə artanda gərginlik 29,6 mV azalır. Voltmetrdən demək olar cərəyan axmır, ona görə metal yalnız açar qoşulanda sərf olunur (vaxt 200 dəfə sürətlidir). Sadələşdirmə: aktivlik əvəzinə qatılıq götürülüb, hər lövhə öz duzunun məhlulundadır.");
        const chN = ctx.bottom.chart({title: "Nernst xətti: gərginlik və lg Q", x: {label: "lg Q", min: -4, max: 4}, y: {label: "E, V"}, series: [{id: "l", color: "#94a3b8"}, {id: "p", color: "#1d6fd8", type: "dots"}]}), chM = ctx.bottom.chart({title: "Kütlə dəyişməsi: anod (qırmızı) və katod (mavi)", x: {label: "yük, Kl", min: 0}, y: {label: "mq"}, series: [{id: "a", color: "#b8431f"}, {id: "c", color: "#1f5fae"}]});
        const table = ctx.bottom.table({columns: ["#", "Sol, mol/L", "Sağ, mol/L", "T, °C", "V", "lg Q", "Qeyd"]}); table.load(arr(sv.rows).filter(r => Array.isArray(r) && r.length === 7));
        function mode() { const s = st.mode === "secret"; sec.R.host.hidden = s; us.host.hidden = !s; if (s) ctx.toast("Sağda naməlum CuSO₄ məhlulu və mis lövhə var. Sol stəkana qatılığı məlum element yığın."); }
        let tk = 0, lastQ = 0; stage.on("overlay", () => { if (++tk % 8) return; const k = kc(); read.set("v", `${live() ? fmt(k.V, 3) : "0,000"} V`); read.set("q", k && st.mode === "free" ? fmt(k.lgQ, 2) : "—"); read.set("g", live() ? `${fmt(deltaG(k.n, k.E), 1)} kC/mol` : "—"); const l = log.at(-1), f = l && nernstLine(log, l.key); read.set("m", f ? `${fmt(f.m * 1000, 1)} mV` : "—"); if (st.on && st.mode === "free") for (const s of ["L", "R"]) if (st[s]) c["c" + s].set(Math.min(0, Math.log10(st[s].c))); if (run.q - lastQ > 3 || run.q < lastQ) { lastQ = run.q; if (run.q) { chM.add("a", run.q, -run.ma); chM.add("c", run.q, run.mc); } } });
        us.host.hidden = st.mode !== "secret"; sec.R.host.hidden = st.mode === "secret"; plot(false); after();
        return {
            save: () => ({L: st.L, R: st.R, bridge: st.bridge, T: st.T, mode: st.mode, si, log, series: [...series], rows: table.rows().slice(-50)}),
            reset() { Object.assign(st, {L: null, R: null, bridge: false, T: 25, mode: "free"}); log = []; series = new Set(); table.clear(); chN.clear(); zero(); for (const s of ["L", "R"]) { c["m" + s].set(""); c["c" + s].set(0); } c.T.set(25); c.br.set(false); c.mode.set("free"); us.host.hidden = true; sec.R.host.hidden = false; ctx.hint("Rəfdən sink lövhəsini (Zn) sol stəkana çəkin."); },
            destroy() { held = null; },
        };
    },
};
