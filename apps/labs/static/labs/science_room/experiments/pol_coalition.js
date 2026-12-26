// Politologiya · Koalisiya hökuməti. Uydurma 101 yerlik parlamentdə 7 partiya ideoloji oxda düzülüb. Partiyaları seçib
// çoxluq koalisiyası yığın, minimal və ideoloji bağlı koalisiyaları tapın, 12 nazir portfelini Qemson qaydası ilə bölün,
// Banzaf güc indeksinə baxın və etimad səsverməsini keçirin.
import * as M from "./pol_coalition_model.js";
import {createScene, layout, partyAt} from "./pol_coalition_scene.js";

const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const pname = id => M.PARTIES.find(p => p.id === id).name;
const yn = ok => (ok ? "bəli" : "xeyr");

export default {
    id: "pol_coalition",
    title: "Koalisiya hökuməti",
    goal: "Heç bir partiyanın çoxluğu olmayan parlamentdə hökumət qurun: koalisiya yığın, onun minimal və ideoloji bağlı olub-olmadığını yoxlayın, portfelləri ədalətli bölün və etimad səsverməsini qazanın.",
    width: 1200, height: 720,
    tasks: [
        {id: "majority", text: "Ən böyük partiya olmadan çoxluq koalisiyası (ən azı 51 yer) yığın və jurnala yazın"},
        {id: "minimum", text: "Mümkün olan ən az yerli qalib koalisiyanı tapın və jurnala yazın"},
        {id: "connected", text: "Minimal bağlı qalib koalisiyalardan ideoloji diapazonu ən kiçik olanını yığın və jurnala yazın (bağlı: üzvlər oxda qonşudur; kənar üzv çıxsa, çoxluq itir)"},
        {id: "gamson", text: "Ən azı 3 partiyalı çoxluq koalisiyasında 12 portfeli Qemson qaydası ilə (yer payına mütənasib, ən böyük qalıq üsulu) bölün və yoxlayın"},
        {id: "banzhaf", text: "Banzaf gücünü hesablayın, sonra yer sayı fərqli, gücü isə bərabər olan iki partiyanı seçib tutuşdurun"},
        {id: "confidence", text: "Minimal qalib koalisiya ilə (12 portfelin hamısı bölünmüş) etimad səsverməsini qazanın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = {election: 0, sel: [], alloc: {}, shown: false, fairKey: ""};
        if (saved) {
            st.election = Math.round(num(saved.election, 0, 1e5, 0)); st.sel = M.IDS.filter(id => Array.isArray(saved.sel) && saved.sel.includes(id));
            for (const id of M.IDS) st.alloc[id] = Math.round(num(saved.alloc?.[id], 0, M.PORTFOLIOS, 0)); st.shown = saved.shown === true;
        }
        let par = M.parliament(st.election), seats = layout(par), table0 = M.banzhaf(par);
        const view = {vote: null, reveal: st.shown ? 1 : 0, ticks: 0};
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        const alloc = () => Object.fromEntries(st.sel.map(id => [id, st.alloc[id] || 0])), given = () => M.allocated(st.alloc, st.sel), key = () => `${st.election}|${st.sel.map(id => `${id}:${st.alloc[id] || 0}`).join(",")}`;
        const label = () => (st.sel.length ? st.sel.map(pname).join(" + ") : "—");

        function toggle(id) {
            if (view.vote && view.vote.t < 1) { sync(); return; }
            st.sel = M.IDS.filter(x => (x === id ? !st.sel.includes(id) : st.sel.includes(x))); if (!st.sel.includes(id)) st.alloc[id] = 0;
            view.vote = null; ctx.hint(""); ctx.sound?.play(st.sel.includes(id) ? "pop" : "tick", {volume: 0.5});
            if (M.winning(par, st.sel) && st.sel.includes(id) && M.seatsOf(par, st.sel) - M.seatOf(par, id) < M.QUOTA) ctx.sound?.play("clink", {volume: 0.4});
            sync(); ctx.changed(); ctx.announce(`${pname(id)} ${st.sel.includes(id) ? "koalisiyaya daxil oldu" : "koalisiyadan çıxdı"}. Cəmi ${M.seatsOf(par, st.sel)} yer`);
        }
        stage.add({z: 5, cursor: "pointer", hit: p => !!partyAt(p, seats), onClick(p) { const id = partyAt(p, seats); if (id) toggle(id); }});

        function row(voteText = "—") { table.add([label(), String(M.seatsOf(par, st.sel)), yn(M.minimal(par, st.sel)), yn(M.connected(st.sel)), st.sel.length ? fmt(M.range(st.sel), 1) : "—", st.sel.map(id => st.alloc[id] || 0).join(" · ") || "—", voteText]); }
        function record() {
            if (!st.sel.length) { ctx.toast("Əvvəlcə partiyaların nişanına basıb koalisiya yığın.", {kind: "warn"}); return; }
            row(); ctx.sound?.play("click"); ctx.changed();
            if (!M.winning(par, st.sel)) { ctx.toast(`Bu koalisiyanın ${M.seatsOf(par, st.sel)} yeri var: çoxluğa ${M.QUOTA - M.seatsOf(par, st.sel)} yer çatmır.`, {kind: "warn"}); return; }
            let hit = false;
            if (M.withoutLargest(par, st.sel)) { ctx.complete?.("majority"); hit = true; }
            if (M.isMinimum(par, st.sel)) { ctx.complete?.("minimum"); hit = true; }
            if (M.isBestConnected(par, st.sel)) { ctx.complete?.("connected"); hit = true; }
            else if (M.minimalConnected(par, st.sel)) ctx.toast(`Minimal bağlı koalisiyadır, diapazonu ${fmt(M.range(st.sel), 1)}. Daha dar diapazonlusu da var.`, {});
            if (hit) ctx.sound?.play("ding");
        }
        function setShare(id, v) {
            if (view.vote && view.vote.t < 1) { sync(); return; }
            const others = given() - (st.sel.includes(id) ? st.alloc[id] || 0 : 0); st.alloc[id] = st.sel.includes(id) ? Math.max(0, Math.min(v, M.PORTFOLIOS - others)) : 0;
            view.vote = null; sync();
        }
        function checkGamson() {
            if (st.sel.length < 3 || !M.winning(par, st.sel)) { ctx.toast("Ən azı 3 partiyadan ibarət çoxluq koalisiyası yığın.", {kind: "warn"}); return; }
            if (given() !== M.PORTFOLIOS) { ctx.toast(`12 portfelin hamısını bölün (hələ ${given()}).`, {kind: "warn"}); return; }
            if (M.gamsonDone(par, st.sel, alloc())) { st.fairKey = key(); ctx.complete?.("gamson"); ctx.sound?.play("ding"); ctx.toast("Bölgü Qemson qaydasına uyğundur: hər partiyanın portfel payı koalisiyadakı yer payına ən yaxın tam ədəddir.", {kind: "ok"}); sync(); }
            else { ctx.sound?.play("error", {volume: 0.5}); ctx.toast("Hələ mütənasib deyil. Hər partiya üçün yer ÷ koalisiyanın yerləri × 12 hesablayın, tam hissələri verin, qalan portfelləri ən böyük qalıqlara paylayın.", {kind: "warn"}); }
        }
        function showPower() { st.shown = true; view.reveal = 0; stage.tween(view, {reveal: 1}, 0.9); ctx.sound?.play("whoosh", {volume: 0.4}); sync(); ctx.changed(); }
        function compare() {
            if (!st.shown) { ctx.toast("Əvvəlcə «Banzaf gücünü hesabla» basın.", {kind: "warn"}); return; }
            if (st.sel.length !== 2) { ctx.toast("Tutuşdurmaq üçün düz iki partiya seçin.", {kind: "warn"}); return; }
            const [a, b] = st.sel.map(id => table0.find(r => r.id === id));
            if (M.equalPower(par, a.id, b.id)) { ctx.complete?.("banzhaf"); ctx.sound?.play("ding"); ctx.toast(`${pname(a.id)} (${a.seats} yer) və ${pname(b.id)} (${b.seats} yer) eyni sayda koalisiyada həlledicidir: gücləri bərabərdir.`, {kind: "ok"}); }
            else ctx.toast(`${pname(a.id)}: ${a.seats} yer, güc ${fmt(100 * a.power, 1)} %. ${pname(b.id)}: ${b.seats} yer, güc ${fmt(100 * b.power, 1)} %. ${a.seats === b.seats ? "Yerləri eynidir — fərqli yerli cüt axtarın." : "Gücləri fərqlidir."}`, {});
        }
        function confidence() {
            if (view.vote && view.vote.t < 1) return;
            if (!st.sel.length) { ctx.toast("Əvvəlcə koalisiya yığın.", {kind: "warn"}); return; }
            if (given() !== M.PORTFOLIOS) { ctx.toast(`Səsvermədən əvvəl 12 portfelin hamısını bölün (hələ ${given()}).`, {kind: "warn"}); return; }
            const res = M.vote(par, st.sel, alloc()), won = M.confidenceWon(par, st.sel, alloc()); view.vote = {t: 0, res}; view.ticks = 0; ctx.hint("");
            stage.tween(view.vote, {t: 1}, 2.6, fx.ease.linear || (x => x)).then(() => {
                row(`${res.yes} : ${res.no}`); ctx.changed();
                if (res.pass) { parts.emit({x: 400, y: 120, count: 60, speed: 260, spread: 6.28, life: 1.6, size: 5, gravity: 300, color: "#f6cf5b", kind: "shard"}); ctx.sound?.play("ding"); }
                else { ctx.sound?.play("error", {volume: 0.6}); stage.shake(5, 0.4); }
                const lost = Object.entries(res.rebels).filter(([, n]) => n > 0).map(([id, n]) => `${pname(id)} ${n}`).join(", ");
                if (won) { ctx.complete?.("confidence"); ctx.toast(`Hökumət ${res.yes} səslə təsdiqləndi.`, {kind: "ok"}); }
                else if (res.pass) ctx.toast(`Etimad alındı (${res.yes} səs), amma koalisiya minimal deyil: artıq üzv var.`, {});
                else ctx.toast(`Etimad alınmadı: lehinə ${res.yes}.${lost ? ` Əleyhinə keçən koalisiya deputatları: ${lost}.` : ""} İdeoloji yaxın və ədalətli bölgülü koalisiya daha dayanıqlıdır.`, {kind: "warn"});
                ctx.announce(`Səsvermə: lehinə ${res.yes}, əleyhinə ${res.no}`); sync();
            });
        }
        function election() { st.election += 1; rebuild(); ctx.toast("Yeni seçki: partiyaların mövqeyi eynidir, yerləri dəyişdi.", {}); ctx.changed(); }
        function rebuild() { par = M.parliament(st.election); seats = layout(par); table0 = M.banzhaf(par); st.sel = []; st.alloc = {}; st.shown = false; st.fairKey = ""; view.vote = null; view.reveal = 0; sync(); }

        stage.on("update", () => { const vt = view.vote; if (vt && vt.t < 1) { const k = Math.floor(vt.t * 24); if (k > view.ticks) { view.ticks = k; ctx.sound?.play("tick", {volume: 0.3, pitch: 0.9 + 0.02 * k}); } } });
        stage.on("background", g => {
            const res = M.vote(par, st.sel, alloc());
            V.draw(g, {par, seats, sel: st.sel, alloc: st.alloc, given: given(), fair: st.fairKey === key(), table: table0, reveal: view.reveal, vote: view.vote,
                info: {seats: M.seatsOf(par, st.sel), win: M.winning(par, st.sel), minimal: M.minimal(par, st.sel), connected: M.connected(st.sel), range: M.range(st.sel), centre: res.centre}}, stage.time);
        });

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "seats", label: "Koalisiyanın yerləri", color: "#4fae7a"}, {id: "gap", label: "Çoxluğa görə", color: "#1f4f7a"}, {id: "min", label: "Minimal qalib", color: "#e0a23a"}, {id: "con", label: "İdeoloji bağlı", color: "#49b8c4"},
            {id: "range", label: "Diapazon", color: "#8d7bc9"}, {id: "port", label: "Bölünən portfel", color: "#d9605a"}, {id: "who", label: "Tərkib", wide: true, color: "#1f4f7a"}, {id: "vote", label: "Son səsvermə", wide: true, color: "#4fae7a"},
        ]);
        const co = ctx.side.section("Koalisiya");
        const partyC = co.chips({label: "Partiyalar (basıb əlavə edin və ya çıxarın)", value: null, options: M.PARTIES.map(p => ({value: p.id, label: p.name, color: p.color})), onChange: toggle});
        const r1 = co.row(); r1.button({label: "Jurnala yaz", kind: "primary", onClick: record}); r1.button({label: "Boşalt", onClick: () => { st.sel = []; st.alloc = {}; view.vote = null; sync(); ctx.changed(); }});
        const r2 = co.row(); r2.button({label: "Etimad səsverməsi", onClick: confidence}); r2.button({label: "Yeni seçki", onClick: election});
        const pf = ctx.side.section("Portfellər (cəmi 12)"), sl = {};
        for (const p of M.PARTIES) sl[p.id] = pf.slider({label: p.name, min: 0, max: M.PORTFOLIOS, step: 1, value: st.alloc[p.id] || 0, digits: 0, onInput: v => setShare(p.id, v), onChange: () => { sync(); ctx.changed(); }});
        pf.button({label: "Qemson qaydasını yoxla", onClick: checkGamson});
        const pw = ctx.side.section("Güc"), r3 = pw.row(); r3.button({label: "Banzaf gücünü hesabla", onClick: showPower}); r3.button({label: "Gücləri tutuşdur", onClick: compare});
        ctx.side.section("Necə işləyir").note("Qalib koalisiyanın ən azı 51 yeri var. Minimal qalib koalisiyada artıq üzv yoxdur: hər hansı partiya çıxsa, çoxluq itir. Bağlı koalisiyanın üzvləri ideoloji oxda qonşudur. Qemson qaydası: portfel payı koalisiya daxilindəki yer payına bərabər olmalıdır. Banzaf gücü partiyanın neçə qalib koalisiyada həlledici olduğunu sayır — güc payı yer payı ilə üst-üstə düşməyə bilər. Səsvermədə müxalifət əleyhinədir; hökumətin mərkəzindən uzaq və payından az portfel alan partiyanın bəzi deputatları da əleyhinə keçir. Partiyalar və rəqəmlər uydurmadır.");

        const chart = ctx.bottom.chart({title: "Yer payı və Banzaf gücü (partiyalar ideoloji sıra ilə), %", x: {label: "partiya", min: 0, max: 8}, y: {label: "%", min: 0}, series: [{id: "s", color: "#8fb5dc", type: "bar"}, {id: "p", color: "#d9605a", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["Koalisiya", "Yer", "Minimal", "Bağlı", "Diapazon", "Portfellər", "Lehinə : əleyhinə"], empty: "Jurnal boşdur: koalisiya yığıb «Jurnala yaz» basın."});
        if (saved) table.load(saved.rows);
        function sync() {
            const n = M.seatsOf(par, st.sel), res = view.vote?.res;
            read.set("seats", `${n} / ${M.SEATS}`); read.set("gap", n >= M.QUOTA ? `çoxluq var, ehtiyat ${n - M.QUOTA}` : `${M.QUOTA - n} yer çatmır`); read.set("min", st.sel.length ? yn(M.minimal(par, st.sel)) : "—"); read.set("con", st.sel.length ? yn(M.connected(st.sel)) : "—");
            read.set("range", st.sel.length ? fmt(M.range(st.sel), 1) : "—"); read.set("port", `${given()} / ${M.PORTFOLIOS}`); read.set("who", label()); read.set("vote", res && view.vote.t >= 1 ? `lehinə ${res.yes}, əleyhinə ${res.no}` : "—");
            for (const p of M.PARTIES) { const on = st.sel.includes(p.id); sl[p.id].set(on ? st.alloc[p.id] || 0 : 0); sl[p.id].disable(!on); }
            partyC.el.querySelectorAll(".lab-chip").forEach((b, i) => b.setAttribute("aria-checked", String(st.sel.includes(M.IDS[i]))));
            chart.set("s", table0.map((r, i) => [i + 1, 100 * r.seatShare])); chart.set("p", st.shown ? table0.map((r, i) => [i + 1, 100 * r.power]) : []);
        }
        sync();
        if (!saved) ctx.hint("Partiyaların nişanına (və ya zaldakı kreslolara) basıb koalisiya yığın. Çoxluq üçün 51 yer lazımdır.");
        return {
            save: () => ({election: st.election, sel: st.sel, alloc: alloc(), shown: st.shown, rows: table.rows()}),
            reset() { st.election = 0; parts.clear(); table.clear(); rebuild(); },
            destroy() { parts.clear(); },
        };
    },
};
