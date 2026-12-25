// Fizika · Yüklü zərrəcik maqnit sahəsində. Üç stansiya: duman kamerası (r = mv/qB, sürət selektoru),
// kütlə-spektrometr (izotoplar) və siklotron (rezonans, relyativistik hədd).
import {ELEMENTS, PARTICLES, chargeToMass, clampTo, cycFreq, gamma, massFromD, radius, speed, spotD, trueQm} from "./cyclotron_model.js";
import {CH, createChamber} from "./cyclotron_chamber.js";
import {SP, createSpectro} from "./cyclotron_spectro.js";
import {createRing} from "./cyclotron_ring.js";

const START = {tab: "chamber", p: "e", U: 1000, Bw: 1.5, Bs: 50, E: 0, ang: 0, tx: 0.16, ty: 0.06, el: "ne", Us: 1000, B2: 0.1, D: 0.2, rate: 25, ion: "p", V: 0.6, f: 13.5, B3: 1, speed: 3, auto: true};
const RANGE = {U: [200, 5000], Bw: [-3, 3], Bs: [-300, 300], E: [-60, 60], ang: [-40, 40], tx: [0, CH.W], ty: [-0.2, 0.2], Us: [500, 5000], B2: [0.03, 0.5], D: [0.05, SP.MAX], V: [0.2, 1], f: [4, 32], B3: [0.6, 1.8]};

export default {
    id: "cyclotron",
    title: "Yüklü zərrəcik maqnit sahəsində",
    goal: "Zərrəciyin izindən e/m nisbətini, izotopların kütləsini və siklotronda sürətlənmə şərtini ölçmə ilə tapın.",
    tasks: [
        {id: "em", text: "Kamerada elektronun yarımçevrəsini lentlə ölçüb e/m nisbətini 5 % dəqiqliklə jurnala yazın"},
        {id: "selector", text: "E və B-ni elə seçin ki, proton düz xətlə uçsun (v = E/B, E ən azı 5 kV/m)"},
        {id: "isotopes", text: "Spektrometrdə xlorun hər iki izotopunun kütləsini və payını jurnala yazın"},
        {id: "uranium", text: "Uran-235 və uran-238 zirvələrini ayırıb hər ikisinin kütləsini tapın"},
        {id: "resonance", text: "Tezliyi rezonansa gətirib protonu siklotrondan ən azı 10 MeV enerji ilə çıxarın"},
        {id: "relativity", text: "B = 1,8 T-də protona ən azı 35 MeV verin: kütlə artdığı üçün f = qB/2πm artıq işləmir"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, fmt = kit.fmt, s = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const st = {...START};
        for (const k of Object.keys(RANGE)) st[k] = clampTo(s[k], ...RANGE[k], START[k]);
        const oneOf = (k, list) => { if (list.includes(s[k])) st[k] = s[k]; };
        oneOf("tab", ["chamber", "spectro", "ring"]); oneOf("p", ["e", "p", "a", "ne"]); oneOf("el", ["ne", "cl", "ue"]); oneOf("ion", ["p", "d", "a"]); oneOf("rate", [25, 150]); oneOf("speed", [3, 10]); oneOf("auto", [true, false]);
        const sp = () => ({el: st.el, U: st.Us, B: st.B2, D: st.D, rate: st.rate});
        const rg = () => ({ion: st.ion, V: st.V, f: st.f, B: st.B3, speed: st.speed, auto: st.auto});
        let last = null, grabbed = null;

        const chamber = createChamber({kit, sound, onStraight(freeDrift) {
            if (st.p === "p" && Math.abs(st.E) >= 5 && Math.abs(freeDrift) > 0.03) { ctx.complete?.("selector"); }
        }});
        const spectro = createSpectro({kit, sound});
        const ring = createRing({kit, sound,
            onOut(r) {
                last = {...r, out: true}; ctx.hint(""); stage.shake(4, 0.25); addRing(last);
                ctx.toast(`Dəstə çıxdı: ${fmt(r.T, 1)} MeV, ${fmt(r.turns, 1)} dövr.`, {kind: "ok"});
                if (r.key === "p" && r.T >= 10) ctx.complete?.("resonance");
                if (r.key === "p" && r.set.B >= 1.795 && r.T >= 35) ctx.complete?.("relativity");
                chartE.set("e", ring.energies()); ctx.changed();
            },
            onLost(r) {
                last = {...r, out: false}; chartE.set("e", ring.energies());
                const off = r.set.f / 1e6 - cycFreq(PARTICLES[r.key].m, PARTICLES[r.key].q, r.set.B) / 1e6;
                ctx.hint(Math.abs(off) > 0.3 ? "Faza sürüşdü və dəstə itdi: f-i rezonans tezliyinə yaxınlaşdırın." : "Enerji artdıqca ion ağırlaşır və gecikir: f-i bir az azaldın və ya gərginliyi artırın.");
            }});

        // ── səhnə ──────────────────────────────────────────────────────────
        stage.on("update", dt => { if (st.tab === "chamber") chamber.update(dt, st); else if (st.tab === "spectro") spectro.update(dt, sp()); else ring.update(dt, rg()); });
        stage.on("background", g => {
            if (st.tab === "chamber") { chamber.background(g, stage.W, stage.H); chamber.render(g, st, stage.time); chamber.meters(g, st); }
            else if (st.tab === "spectro") { spectro.background(g, stage.W, stage.H); spectro.render(g, sp(), stage.time); }
            else { ring.background(g, stage.W, stage.H); ring.render(g, rg()); }
        });
        const item = (tab, name, hit, move, paint, done, cursor = "grab") => stage.add({
            z: 20, cursor, hit: p => st.tab === tab && hit(p),
            onPointerDown() { grabbed = name; ctx.hint(""); sound?.play("tick", {volume: 0.4}); return {move, up() { grabbed = null; done?.(); ctx.changed(); }}; },
            draw(g, _s, {hovered}) { if (st.tab === tab) paint(g, {hovered, active: grabbed === name}); },
        });
        item("chamber", "gun", p => chamber.gunHit(p, st), p => { st.ang = Math.round(chamber.gunAngle(p)); if (Math.abs(st.ang) < 2) st.ang = 0; c.ang.set(st.ang); }, (g, h) => chamber.gun(g, st, h));
        item("chamber", "tape", p => chamber.tapeHit(p, st), p => { Object.assign(st, chamber.tapeAt(p)); if (st.tx < 0.006) st.tx = 0; c.tx.set(st.tx * 100); c.ty.set(st.ty * 100); }, (g, h) => chamber.tape(g, st, h));
        const snap = () => { const d = spectro.snap(st.D); if (d !== st.D) { st.D = d; sound?.play("click", {volume: 0.5}); } c.D.set(st.D * 100); };
        item("spectro", "cursor", p => spectro.cursorHit(p, st), p => { st.D = spectro.cursorAt(p); c.D.set(st.D * 100); }, (g, h) => spectro.cursor(g, st, h), snap, "ew-resize");

        // ── panel ──────────────────────────────────────────────────────────
        const c = {}, top = ctx.side.section("Ölçmələr");
        const read = {
            chamber: top.readouts([{id: "v", label: "Sürət v", color: "#0ea5e9"}, {id: "r", label: "Radius (lentdən)", unit: "sm", digits: 2, color: "#d97706"}, {id: "eb", label: "E / B"}, {id: "qm", label: "q/m ölçülən", color: "#7c3aed"}]),
            spectro: top.readouts([{id: "D", label: "Diametr D", unit: "sm", digits: 2, color: "#d97706"}, {id: "m", label: "Kütlə qB²D²/8U", color: "#7c3aed"}, {id: "share", label: "Zirvənin payı", color: "#16a34a"}, {id: "n", label: "İonlar", digits: 0}]),
            ring: top.readouts([{id: "f0", label: "qB / 2πm", unit: "MHz", digits: 2, color: "#0ea5e9"}, {id: "T", label: "Son nəticə", color: "#d97706"}, {id: "g", label: "Lorens əmsalı γ", digits: 3}, {id: "n", label: "Dövrlər", digits: 1}]),
        };
        c.tab = top.chips({label: "Stansiya", options: [{value: "chamber", label: "Duman kamerası"}, {value: "spectro", label: "Kütlə-spektrometr"}, {value: "ring", label: "Siklotron"}], value: st.tab, onChange: v => { setTab(v); ctx.changed(); }});
        top.button({label: "Jurnala yaz", kind: "primary", onClick: logRow});
        const end = {onChange: () => ctx.changed()};
        const A = ctx.side.section("Duman kamerası"), Bx = ctx.side.section("Kütlə-spektrometr"), Cx = ctx.side.section("Siklotron");
        c.p = A.chips({label: "Zərrəcik", options: ["e", "p", "a", "ne"].map(v => ({value: v, label: PARTICLES[v].name, color: PARTICLES[v].color})), value: st.p, onChange: v => { st.p = v; showB(); chamber.clear(); curve(); ctx.changed(); }});
        c.U = A.slider({label: "Sürətləndirici gərginlik U", min: 0.2, max: 5, step: 0.1, value: st.U / 1000, unit: "kV", digits: 1, onInput: v => { st.U = v * 1000; chamber.clear(); curve(); }, ...end});
        c.Bw = A.slider({label: "B (zəif sarğac)", min: -3, max: 3, step: 0.05, value: st.Bw, unit: "mT", digits: 2, onInput: v => { st.Bw = v; chamber.clear(); }, ...end});
        c.Bs = A.slider({label: "B (güclü maqnit)", min: -300, max: 300, step: 1, value: st.Bs, unit: "mT", digits: 0, onInput: v => { st.Bs = v; chamber.clear(); }, ...end});
        c.E = A.slider({label: "Elektrik sahəsi E", min: -60, max: 60, step: 0.1, value: st.E, unit: "kV/m", digits: 1, onInput: v => { st.E = v; chamber.clear(); }, ...end});
        c.ang = A.slider({label: "Topun bucağı", min: -40, max: 40, step: 1, value: st.ang, unit: "°", digits: 0, onInput: v => { st.ang = v; }, ...end});
        c.tx = A.slider({label: "Lentin ucu: üfüqi", min: 0, max: 60, step: 0.1, value: st.tx * 100, unit: "sm", digits: 1, onInput: v => { st.tx = v / 100; }, ...end});
        c.ty = A.slider({label: "Lentin ucu: şaquli", min: -20, max: 20, step: 0.1, value: st.ty * 100, unit: "sm", digits: 1, onInput: v => { st.ty = v / 100; }, ...end});
        c.el = Bx.chips({label: "Mənbə", options: [{value: "ne", label: "Neon"}, {value: "cl", label: "Xlor"}, {value: "ue", label: "Zəngin uran"}], value: st.el, onChange: v => { st.el = v; spectro.clear(); ctx.changed(); }});
        c.Us = Bx.slider({label: "Gərginlik U", min: 0.5, max: 5, step: 0.05, value: st.Us / 1000, unit: "kV", digits: 2, onInput: v => { st.Us = v * 1000; spectro.clear(); }, ...end});
        c.B2 = Bx.slider({label: "Maqnit sahəsi B", min: 30, max: 500, step: 1, value: st.B2 * 1000, unit: "mT", digits: 0, onInput: v => { st.B2 = v / 1000; spectro.clear(); }, ...end});
        c.D = Bx.slider({label: "Göstərici D", min: 5, max: SP.MAX * 100, step: 0.02, value: st.D * 100, unit: "sm", digits: 2, onInput: v => { st.D = v / 100; }, onChange: () => { snap(); ctx.changed(); }});
        c.rate = Bx.chips({label: "İon seli", options: [{value: 25, label: "25 / s"}, {value: 150, label: "150 / s"}], value: st.rate, onChange: v => { st.rate = v; ctx.changed(); }});
        Bx.button({label: "Detektoru təmizlə", onClick: () => spectro.clear()});
        c.ion = Cx.chips({label: "İon", options: ["p", "d", "a"].map(v => ({value: v, label: PARTICLES[v].name, color: PARTICLES[v].color})), value: st.ion, onChange: v => { st.ion = v; ring.clear(); ctx.changed(); }});
        c.f = Cx.slider({label: "Generatorun tezliyi f", min: 4, max: 32, step: 0.05, value: st.f, unit: "MHz", digits: 2, onInput: v => { st.f = v; ring.clear(); }, ...end});
        c.B3 = Cx.slider({label: "Maqnit sahəsi B₀", min: 0.6, max: 1.8, step: 0.05, value: st.B3, unit: "T", digits: 2, onInput: v => { st.B3 = v; ring.clear(); }, ...end});
        c.V = Cx.slider({label: "Duantlar arasında gərginlik V", min: 200, max: 1000, step: 20, value: st.V * 1000, unit: "kV", digits: 0, onInput: v => { st.V = v / 1000; ring.clear(); }, ...end});
        c.speed = Cx.chips({label: "Göstərmə sürəti", options: [{value: 3, label: "3 dövr/s"}, {value: 10, label: "10 dövr/s"}], value: st.speed, onChange: v => { st.speed = v; }});
        c.auto = Cx.toggle({label: "Dəstələri ardıcıl burax", value: st.auto, onChange: v => { st.auto = v; ctx.changed(); }});
        Cx.button({label: "Dəstə burax", onClick: () => { ring.clear(); ring.start(rg()); }});
        ctx.side.section("Necə işləyir").note("Maqnit sahəsi sürətə perpendikulyar qüvvə ilə təsir edir: r = p/qB, enerji dəyişmir. Sürətləndirici gərginlikdən sonra q/m = 8U/(B²D²), D — yarımçevrənin diametri. E = vB olanda iki qüvvə tarazlaşır. Bütün sürətlər relyativistik hesablanır, hərəkət isə ekranda yavaşıdılıb. Siklotronda V şişirdilib (yüzlərlə kV) ki, dövrlər sayıla bilsin; real cihazda onlarla kV və yüzlərlə dövr olur. Spektrometrdə ləkənin eni σ = 0,8 mm götürülüb. Zəngin uranda U-235-in payı 40 % qəbul edilib.");

        const chartR = ctx.bottom.chart({title: "Radius maqnit sahəsindən asılı olaraq", x: {label: "|B|, mT", min: 0}, y: {label: "r, sm", min: 0, max: 40}, series: [{id: "line", color: "#94a3b8"}, {id: "pts", color: "#7c3aed", type: "dots"}]});
        const chartM = ctx.bottom.chart({title: "Kütlə spektri", x: {label: "m, a.k.v."}, y: {label: "ion sayı", min: 0}, series: [{id: "m", color: "#ea580c"}]});
        const chartE = ctx.bottom.chart({title: "Enerji dövrlər üzrə (son dəstə)", x: {label: "dövr", min: 0}, y: {label: "T, MeV", min: 0}, series: [{id: "e", color: "#0284c7"}]});
        const table = ctx.bottom.table({columns: ["#", "Stansiya", "Zərrəcik", "Gərginlik", "Sahə", "Ölçülən", "Nəticə"]});
        table.load((Array.isArray(s.rows) ? s.rows : []).filter(r => Array.isArray(r) && r.length === 7));
        let pts = (Array.isArray(s.pts) ? s.pts : []).filter(p => Array.isArray(p) && p.length === 3 && typeof p[0] === "string" && Number.isFinite(p[1]) && Number.isFinite(p[2])).slice(-60);
        let found = (Array.isArray(s.found) ? s.found : []).filter(v => typeof v === "string").slice(0, 12);

        function showB() { const weak = PARTICLES[st.p].weak; c.Bw.el.hidden = !weak; c.Bs.el.hidden = !!weak; }
        function curve() {
            const p = PARTICLES[st.p], T = st.U * Math.abs(p.q) * 1e-6, max = p.weak ? 3 : 300, out = [];
            for (let i = 1; i <= 90; i++) { const b = max * i / 90, r = radius(T, p.m, p.q, b * 1e-3) * 100; if (r < 60) out.push([b, r]); }
            chartR.axes({max}, {max: 30}); chartR.set("line", out); chartR.set("pts", pts.filter(v => v[0] === `${st.p}${st.U}`).map(v => [v[1], v[2]]));
        }
        function setTab(v) {
            st.tab = v; for (const k of Object.keys(read)) read[k].el.hidden = k !== v;
            A.host.hidden = v !== "chamber"; Bx.host.hidden = v !== "spectro"; Cx.host.hidden = v !== "ring";
            chartR.el.hidden = v !== "chamber"; chartM.el.hidden = v !== "spectro"; chartE.el.hidden = v !== "ring";
            if (ctx.saved || v !== "chamber") ctx.hint({chamber: "Lentin sarı ucunu zərrəciyin divara dəydiyi yerə çəkin.", spectro: "İonlar yığılır. Sarı göstəricini zirvənin üstünə çəkin.", ring: "Tezliyi dəyişin: dəstə aralığa gərginlik ən böyük olanda çatmalıdır."}[v]);
        }
        const tapeR = () => Math.hypot(st.tx, st.ty) / 2 / Math.cos(st.ang * Math.PI / 180);
        const sci = v => { const e = Math.floor(Math.log10(v)), sup = "⁰¹²³⁴⁵⁶⁷⁸⁹"; return `${fmt(v / 10 ** e, 3)}·10${String(e).replace(/\d/g, d => sup[d])} C/kq`; };
        const rowNo = () => (table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1);
        function addRing(r) { table.add([rowNo(), "Siklotron", PARTICLES[r.key].short, `${fmt(r.set.V * 1000, 0)} kV`, `${fmt(r.set.B, 2)} T; ${fmt(r.set.f / 1e6, 2)} MHz`, `${fmt(r.turns, 1)} dövr`, r.out ? `çıxdı, ${fmt(r.T, 2)} MeV` : `itdi, ən çox ${fmt(r.T, 2)} MeV`]); }
        function logRow() {
            if (st.tab === "chamber") {
                const p = PARTICLES[st.p], B = chamber.field(st);
                if (st.E !== 0) return ctx.toast("q/m ölçmək üçün elektrik sahəsini söndürün (E = 0).", {kind: "warn"});
                if (B === 0 || !chamber.hasHit() || st.tx > 0.02) return ctx.toast("Zərrəcik sol divara qayıtmalıdır, lentin ucu isə dəydiyi yerdə olmalıdır.", {kind: "warn"});
                const r = tapeR(), qm = chargeToMass(st.U, B, 2 * r), err = Math.abs(qm / trueQm(p) - 1);
                table.add([rowNo(), "Kamera", p.short, `${fmt(st.U / 1000, 1)} kV`, `${fmt(B * 1000, 2)} mT`, `r = ${fmt(r * 100, 2)} sm`, `q/m = ${sci(qm)}`]);
                pts.push([`${st.p}${st.U}`, Math.abs(B * 1000), r * 100]); pts = pts.slice(-60); curve();
                if (err <= 0.05) { if (st.p === "e") ctx.complete?.("em"); sound?.play("ding", {volume: 0.5}); ctx.toast(`Cədvəl qiyməti ${sci(trueQm(p))}, fərq ${fmt(err * 100, 1)} %.`, {kind: "ok"}); }
                else ctx.toast(`Cədvəl qiymətindən fərq ${fmt(err * 100, 0)} %. Lentin ucunu daha dəqiq qoyun.`, {kind: "warn"});
            } else if (st.tab === "spectro") {
                const pk = spectro.peak(st.D), total = spectro.hits().length;
                if (total < 200) return ctx.toast(`Hələ ${total} ion var — ən azı 200 yığılsın.`, {kind: "warn"});
                if (pk.n < 8) return ctx.toast("Göstərici zirvənin üstündə deyil.", {kind: "warn"});
                const m = massFromD(st.Us, st.B2, st.D), el = ELEMENTS[st.el], sum = el.iso.reduce((n, i) => n + i[1], 0);
                table.add([rowNo(), "Spektrometr", el.name, `${fmt(st.Us / 1000, 2)} kV`, `${fmt(st.B2 * 1000, 0)} mT`, `D = ${fmt(st.D * 100, 2)} sm`, `m = ${fmt(m, 2)} a.k.v.; pay ${fmt(pk.share * 100, 1)} %`]);
                const near = el.iso.find(i => Math.abs(i[0] - m) < (st.el === "ue" ? 0.8 : 0.35) && Math.abs(i[1] / sum - pk.share) < 0.08);
                if (near) { const key = `${st.el}${Math.round(near[0])}`; if (!found.includes(key)) found.push(key); sound?.play("ding", {volume: 0.5}); ctx.toast(`İzotop tapıldı: ${el.name}-${Math.round(near[0])}.`, {kind: "ok"}); }
                else ctx.toast("Bu kütləyə uyğun izotop yoxdur: zirvələr üst-üstə düşə bilər, çevrəni böyüdün.", {kind: "warn"});
                if (found.includes("cl35") && found.includes("cl37")) ctx.complete?.("isotopes");
                if (found.includes("ue235") && found.includes("ue238")) ctx.complete?.("uranium");
            } else {
                if (!last) return ctx.toast("Əvvəlcə dəstənin uçuşu bitsin.", {kind: "warn"});
                if (last.out) return ctx.toast("Çıxan dəstə jurnala özü yazılır.");
                addRing(last);
            }
            ctx.changed();
        }
        let tick = 0;
        stage.on("overlay", () => {
            if (st.tab === "chamber") {
                const p = PARTICLES[st.p], v = speed(st.U * Math.abs(p.q) * 1e-6, p.m), B = chamber.field(st), eb = B ? Math.abs(st.E * 1e3 / B) : 0;
                read.chamber.set("v", `${fmt(v / 1e6, 3)}·10⁶ m/s`); read.chamber.set("eb", B && st.E ? `${fmt(eb / 1e6, 3)}·10⁶ m/s` : "—");
                read.chamber.set("r", tapeR() * 100); read.chamber.set("qm", B && !st.E && tapeR() > 0.004 ? sci(chargeToMass(st.U, B, 2 * tapeR())) : "—");
            } else if (st.tab === "spectro") {
                const pk = spectro.peak(st.D); read.spectro.set("D", st.D * 100); read.spectro.set("n", spectro.hits().length);
                read.spectro.set("m", `${fmt(massFromD(st.Us, st.B2, st.D), 2)} a.k.v.`); read.spectro.set("share", pk.n ? `${fmt(pk.share * 100, 1)} %` : "—");
                if (++tick % 24 === 0) {
                    const el = ELEMENTS[st.el], lo = el.iso[0][0] - 3, hi = el.iso.at(-1)[0] + 3, d0 = Math.floor(spotD(lo, st.Us, st.B2) / SP.BIN), d1 = Math.ceil(spotD(hi, st.Us, st.B2) / SP.BIN), b = spectro.bins(), out = [];
                    for (let i = Math.max(1, d0); i <= Math.min(b.length - 1, d1); i++) out.push([massFromD(st.Us, st.B2, (i + 0.5) * SP.BIN), b[i]]);
                    chartM.axes({min: Math.round(lo), max: Math.round(hi)}); chartM.set("m", out);
                }
            } else {
                read.ring.set("f0", ring.f0(rg())); read.ring.set("T", last ? `${fmt(last.T, 1)} MeV${last.out ? "" : " (itdi)"}` : "—"); read.ring.set("n", last ? last.turns : "—"); read.ring.set("g", last ? gamma(last.T, PARTICLES[last.key].m) : "—");
                if (++tick % 15 === 0 && ring.busy()) chartE.set("e", ring.energies());
            }
        });
        showB(); curve(); setTab(st.tab);
        if (!ctx.saved) ctx.hint("Sarı ucu tutub lenti elektronların divara dəydiyi yerə çəkin.");
        return {
            save: () => ({...st, rows: table.rows().slice(-50), pts, found}),
            reset() {
                Object.assign(st, START); found = []; pts = []; last = null; table.clear();
                const view = {U: 1, tx: 16, ty: 6, Us: 1, B2: 100, D: 20, V: 600};
                for (const k of Object.keys(c)) c[k].set(view[k] ?? st[k]);
                chamber.clear(); spectro.clear(); ring.clear(); chartE.clear(); chartM.clear(); showB(); curve(); setTab("chamber"); ctx.hint("");
            },
            destroy() { ring.clear(); },
        };
    },
};
