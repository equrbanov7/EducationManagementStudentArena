// Tarix · Qazıntı və yaş. Uydurma «Çinarlı yamac» yaşayış yeri: təbəqələr əl ilə açılır, tapıntı yerində ölçülür,
// tipi, sikkəsi və karbon-14 yaşı təyin olunur, axırda hadisələr ardıcıllığa düzülür.
import * as M from "./hist_dig_model.js";
import {createDraw} from "./hist_dig_draw.js";
import {createField} from "./hist_dig_field.js";
import {createCabinet} from "./hist_dig_lab.js";

const MODES = [["dig", "Xəndək"], ["types", "Tip şkafı"], ["carbon", "Karbon-14"], ["order", "Ardıcıllıq"]];
const HINT = {dig: "Fırça ilə torpağın üstündə sağa-sola sürtün: qat açılır.", types: "Tapdığınız qabı ona oxşayan tipin rəfinə çəkin.", carbon: "Nümunə seçin, «Ölç» basın, sonra nöqtəni əyri boyunca narıncı xəttə çəkin.", order: "Kartları köhnədən cavana düzün: ən qədim hadisə altda olmalıdır."};

export default {
    id: "hist_dig",
    title: "Qazıntı və yaş",
    goal: "Təbəqələri ehtiyatla açın, tapıntıların yerini yazın və tip, sikkə, karbon-14 ilə yaşını tapıb hadisələri ardıcıllığa düzün.",
    width: 1200, height: 720,
    tasks: [
        {id: "dig", text: "Ən azı 5 tapıntını qırmadan üzə çıxarın: əşya yaxındadırsa, fırçaya keçin və əli yavaşladın"},
        {id: "map", text: "Ən azı 7 tapıntını xəritəyə yazın və hər birinin qatını düzgün göstərin (biri quyunun dolğusundan olsun)"},
        {id: "typology", text: "Tapdığınız ən azı 3 qabı formasına və naxışına görə tip şkafındakı rəfinə qoyun"},
        {id: "carbon", text: "İki müxtəlif qatdan götürülmüş nümunənin F payını ölçün və hər birinin yaşını t = −8033 · ln F ilə tapın"},
        {id: "roots", text: "Kökcüklü buğdanı təmizləmədən əvvəl və sonra ölçün: çirklənmənin yaşı ən azı 100 il cavanlaşdırdığını jurnalda göstərin"},
        {id: "sequence", text: "Yeddi hadisəni qədimdən cavana düzün və quyunun ən tez neçənci ildə dola biləcəyini dəlillə təyin edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt} = kit, D = createDraw(kit), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const num = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(v, a, b) : d);
        const state = {mode: MODES.some(m => m[0] === sv.mode) ? sv.mode : "dig", tool: sv.tool === "trowel" ? "trowel" : "brush", selected: null, touched: !!ctx.saved,
            typed: [], sample: null, clean: false, minutes: num(sv.minutes, 5, 60, 20), age: num(sv.age, 0, 5000, 600), current: null, measuring: null, progress: 0, slots: Array(7).fill(null), tpq: num(sv.tpq, 900, 1500, 950), square: "A"};
        let seed = Math.round(num(sv.seed, 1, 9999, 3)), site = M.createSite(seed), trench = M.createTrench(site, sv.trench), meas = [];
        const known = k => !!trench.get(k)?.context;
        if (Array.isArray(sv.meas)) meas = sv.meas.filter(m => m && M.SAMPLES.includes(m.kind) && known(m.kind) && Number.isFinite(m.F) && m.F > 0.4 && m.F < 1.1 && Number.isFinite(m.sF) && m.sF > 0 && m.sF < 0.1).slice(-30)
            .map(m => ({kind: m.kind, clean: !!m.clean, minutes: num(m.minutes, 5, 60, 20), F: m.F, sF: m.sF, t: Number.isFinite(m.t) && M.ageRight(m, m.t) ? Math.round(m.t) : null}));
        if (Array.isArray(sv.typed)) state.typed = M.VESSELS.filter(k => sv.typed.includes(k) && known(k));
        if (Array.isArray(sv.slots)) sv.slots.slice(0, 7).forEach((s, i) => { if (M.EVENTS[s] && !state.slots.includes(s)) state.slots[i] = s; });
        state.current = meas[meas.length - 1] || null; state.sample = state.current?.kind || M.SAMPLES.find(known) || null; state.clean = !!state.current?.clean;
        let wasOpen = new Set();

        const changed = () => { refresh(); ctx.changed(); };
        const hooks = {
            touched() { if (!state.touched) { state.touched = true; ctx.hint(""); } },
            changed, select: it => select(it), tool: t => { state.tool = t; toolChips.set(t); ctx.sound?.play("click"); },
            broke(it) { ctx.toast(`${M.KINDS[it.kind].name} sındı. Parçası da qat haqqında məlumat verir, amma bütöv əşya kimi sayılmır.`, {kind: "warn"}); },
            assign, dates, type, slot, age: a => { state.age = a; ageSlider.set(a); }, tpq: y => { state.tpq = y; tpqSlider.set(y); },
            sample(k) { if (!known(k)) { ctx.toast("Bu nümunə hələ torpaqdadır: əvvəlcə xəndəkdə tapın.", {}); return; } state.sample = k; state.clean = false; state.current = null; sampleChips.set(k); cleanToggle.set(false); ctx.sound?.play("clink", {volume: 0.4}); },
            clean: () => setClean(!state.clean), measure, accept: () => accept(state.age), check,
        };
        const field = createField({kit, D, stage, sound: ctx.sound, trench: () => trench, state, hooks});
        let wallFor = null, wallImg = null;
        const cab = createCabinet({kit, D, stage, state, trench: () => trench, hooks, wallImage: () => { if (wallFor !== site) { wallFor = site; wallImg = D.wall(site, 756, 513); } return wallImg; }});

        // ── xəndək ──
        function select(it) { state.selected = it; hooks.touched(); findNote.set(`${M.KINDS[it.kind].name}: kvadrat ${M.squareOf(it.x)}, ${it.d} sm. Qatını seçin.`); ctx.sound?.play("tick"); ctx.hint("Tapıntı hansı qatın içindədir? Dəftərdə seçin."); }
        function assign(u) {
            const it = state.selected; if (!it) { ctx.toast("Əvvəlcə açılmış tapıntının üstünə basın.", {}); return; }
            const right = M.KINDS[it.kind].unit;
            if (u !== right) { ctx.sound?.play("error"); ctx.toast(right === "P" ? "Diqqət: bu yerdə torpaq tünd və yumşaqdır, qatları kəsir. Bu, qatın özü deyil." : u === "P" ? "Quyunun kənarı buraya çatmır: divardakı izə baxın." : "Uyğun gəlmir. Tapıntının sağında və solunda divarın rənginə baxın.", {kind: "warn"}); return; }
            it.context = u; state.selected = null; field.lifted(it); ctx.sound?.play("ding"); ctx.hint(""); findNote.set("Açılmış tapıntının üstünə basın.");
            ctx.announce(`${M.KINDS[it.kind].name} xəritəyə yazıldı`);
            if (M.KINDS[it.kind].sample && !state.sample) { state.sample = it.kind; sampleChips.set(it.kind); }
            if (!site.said && it.kind === "coin") ctx.toast(`Sikkənin ili ${site.coin}: quyu bu ildən tez dola bilməzdi.`, {kind: "ok"});
            changed();
        }
        function progress() {
            for (const it of trench.items) if (!wasOpen.has(it.kind) && (it.context || trench.isOpen(it))) { wasOpen.add(it.kind); if (state.touched) ctx.sound?.play("pop", {volume: 0.6}); if (trench.safeOpen() >= 5) ctx.complete?.("dig"); }
        }
        function lower() {
            hooks.touched(); const n = trench.lower(state.square, state.tool === "trowel" ? 10 : 4); ctx.sound?.play("hiss", {volume: 0.4});
            if (n.length && !state.selected) select(n[0]); changed();
        }

        // ── tip, karbon, ardıcıllıq ──
        const WHY = {black: "Bu rəfdə qara, parlaq səth və ağ ziqzaq olmalıdır.", grey: "Bu tipin uzun novu və dar boğazı var.", red: "Bu tip alçaq, enli və qırmızıdır.", sgraffito: "Bu tip şirlidir: yaşıl-qəhvəyi ləkə və cızma naxış.", blue: "Bu tipin ağ üstündə mavi naxışı var.", pithos: "Bu tip qalın divarlı, naxışsız iri küpdür."};
        function type(k, t) {
            if (M.KINDS[k].vessel !== t) { ctx.sound?.play("error"); ctx.toast(WHY[t], {kind: "warn"}); return; }
            if (!state.typed.includes(k)) state.typed.push(k); cab.burstAt(t); ctx.sound?.play("ding"); ctx.toast(`Tip tapıldı: ${M.spanText(M.TYPES[t].from, M.TYPES[t].to)}.`, {kind: "ok"});
            if (state.typed.length >= 3) ctx.complete?.("typology"); changed();
        }
        function setClean(v) { state.clean = v; state.current = null; cleanToggle.set(v); ctx.sound?.play(v ? "fizz" : "click"); }
        function measure() {
            if (state.measuring) return; if (!state.sample || !known(state.sample)) { ctx.toast("Karbon nümunəsi yoxdur: xəndəkdə kömür, sümük və ya buğda tapın.", {kind: "warn"}); return; }
            state.measuring = true; state.progress = 0; state.current = null; ctx.sound?.play("engine-rev", {volume: 0.5}); ctx.hint("");
        }
        function measured() {
            state.measuring = null; const m = {...M.measure(site, state.sample, {clean: state.clean, minutes: state.minutes}, M.seeded(seed * 1000 + meas.length * 7 + state.minutes)), t: null};
            meas.push(m); if (meas.length > 30) meas.shift(); state.current = m; ctx.sound?.play("ding", {volume: 0.6}); ctx.hint("Nöqtəni narıncı xəttə çəkin və ya düsturla hesablayıb yazın."); changed();
        }
        function accept(t) {
            const m = state.current; if (!m) { ctx.toast("Əvvəlcə nümunəni ölçün.", {kind: "warn"}); return; } if (m.t != null) return;
            if (!M.ageRight(m, t)) { ctx.sound?.play("error"); ctx.toast(`Bu yaşda F = ${fmt(M.fractionOf(t), 4)} olardı, ölçülən isə ${fmt(m.F, 4)}-dür.`, {kind: "warn"}); return; }
            m.t = Math.round(t); hooks.age(m.t); ctx.sound?.play("ding"); ctx.hint(""); cab.spark(900, 300, "#a8e6a3");
            const ok = meas.filter(q => q.t != null); if (new Set(ok.map(q => M.KINDS[q.kind].unit)).size >= 2) ctx.complete?.("carbon");
            const A = ok.filter(q => q.kind === "seeds"), d = Math.max(-1, ...A.filter(q => q.clean).flatMap(c => A.filter(q => !q.clean).map(q => c.t - q.t)));
            if (d >= 100) { ctx.complete?.("roots"); if (m.kind === "seeds") ctx.toast(`Təzə kökcüklər yaşı ${d} il cavanlaşdırmışdı.`, {kind: "ok"}); } changed();
        }
        function slot(id, i) { const from = state.slots.indexOf(id), old = i >= 0 ? state.slots[i] : null; if (from >= 0) state.slots[from] = null; if (i >= 0) { state.slots[i] = id; if (old && old !== id && from >= 0) state.slots[from] = old; } ctx.sound?.play("tick"); syncSlots(); ctx.changed(); }
        function check() {
            const why = M.violated(state.slots.slice().reverse().filter(Boolean));
            if (why) { ctx.sound?.play("error"); ctx.toast(why, {kind: "warn"}); return; }
            if (!known("coin")) { ctx.sound?.play("error"); ctx.toast("Ardıcıllıq düzdür, amma quyunun ilini deməyə dəlil yoxdur: dolğudan sikkəni tapın.", {kind: "warn"}); return; }
            if (Math.abs(state.tpq - site.coin) > 2) { ctx.sound?.play("error"); ctx.toast(state.tpq < site.coin ? "Bu ildə sikkə hələ kəsilməmişdi, deməli, quyu sonra dolub. Kömür köhnə ağacdan ola bilər." : "Quyu bu ildə də dola bilərdi, amma sual ən tez ildir: ən cavan əşyanın ili.", {kind: "warn"}); return; }
            ctx.complete?.("sequence"); ctx.sound?.play("ding"); for (let i = 0; i < 7; i++) cab.spark(205, 120 + i * 68); ctx.toast("Sübut olundu: dərindəki sikkə üst qatlardakı əşyalardan cavandır, çünki onu quyu aşağı salıb.", {kind: "ok"}); ctx.changed();
        }
        /** Zaman oxundakı bütün tarixlər. */
        function dates() {
            const out = state.typed.map(k => { const T = M.TYPES[M.KINDS[k].vessel]; return {from: T.from, to: T.to, label: M.KINDS[k].name.toLocaleLowerCase("az"), color: M.UNITS[M.KINDS[k].unit].color}; }), last = {};
            for (const m of meas) if (m.t != null && (!last[m.kind] || m.clean >= last[m.kind].clean)) last[m.kind] = m;
            for (const m of Object.values(last)) { const c = M.calibrate(m.t, M.sigmaAge(m.F, m.sF)); out.push({...c, label: `¹⁴C ${M.KINDS[m.kind].name.toLocaleLowerCase("az")}`, color: M.UNITS[M.KINDS[m.kind].unit].color}); }
            if (known("coin")) out.push({from: site.coin, to: site.coin + 3, label: `sikkə ${site.coin}`, color: "#c0301c"});
            return out;
        }

        // ── səhnə ──
        stage.on("update", (dt, real) => {
            if (state.mode === "dig") { field.update(dt, real); progress(); } else cab.update(dt);
            if (state.measuring && dt) { state.progress += dt / (1.2 + state.minutes / 30); if (state.progress >= 1) measured(); }
        });
        stage.on("background", g => (state.mode === "dig" ? field : cab).draw(g, stage.time));
        const root = {z: 1, get cursor() { return state.mode === "dig" ? (field.buttonAt(stage.pointer) >= 0 || field.openAt(stage.pointer) ? "pointer" : "none") : "pointer"; },
            hit: p => (state.mode === "dig" ? field.buttonAt(p) >= 0 || field.hitTrench(p) : !!cab.targetAt(p)),
            onPointerDown(p) { if (state.mode !== "dig") return cab.down(p); if (field.buttonAt(p) >= 0) return {up: q => field.press(q)}; return field.begin(p) || {up() {}}; }};
        stage.add(root);
        function setMode(m) { state.mode = m; ctx.hint(m === "dig" && state.touched ? "" : HINT[m]); for (const [k] of MODES) secs[k].host.hidden = k !== m; ctx.changed(); }

        // ── panel ──
        const read = ctx.side.section("Ölçmələr").readouts([{id: "open", label: "Bütöv açılıb", digits: 0, color: "#b3701f"}, {id: "map", label: "Xəritədə", digits: 0, color: "#7a3f1d"}, {id: "deep", label: "Ən dərin yer", unit: "sm", digits: 0, color: "#64748b"}, {id: "f", label: "Son F", digits: 4, color: "#d97706"}, {id: "age", label: "Radiokarbon yaşı", color: "#0e7490"}, {id: "cal", label: "Təqvim ili (95 %)", color: "#15803d"}]);
        const modeChips = ctx.side.section("İş yeri").chips({value: state.mode, options: MODES.map(([value, label]) => ({value, label})), onChange: setMode}), secs = {};
        const s1 = secs.dig = ctx.side.section("Qazıntı");
        const toolChips = s1.chips({label: "Alət", value: state.tool, options: [{value: "brush", label: "Fırça"}, {value: "trowel", label: "Mala"}], onChange: v => { state.tool = v; }});
        const sqChips = s1.chips({label: "Kvadrat", value: state.square, options: M.SQUARES.map(q => ({value: q, label: q})), onChange: v => { state.square = v; }});
        s1.button({label: "Kvadratdan bir qat götür", kind: "primary", onClick: lower}); const findNote = s1.note("Açılmış tapıntının üstünə basın.");
        const ctxChips = s1.chips({label: "Tapıntının qatı", value: null, options: M.CONTEXTS.map(u => ({value: u, label: u === "P" ? "Quyu" : M.UNITS[u].name, color: M.UNITS[u].color})), onChange: u => { assign(u); ctxChips.set(null); }});
        s1.button({label: "Yeni xəndək qaz", onClick: () => { seed = seed % 9999 + 1; restart(); ctx.toast("Yeni sahə: qatların sırası eynidir, yerlər dəyişib.", {}); ctx.changed(); }});
        const s2 = secs.types = ctx.side.section("Tip şkafı"); let vesselPick = "bowl";
        s2.chips({label: "Qab", value: vesselPick, options: M.VESSELS.map(k => ({value: k, label: M.KINDS[k].name})), onChange: v => { vesselPick = v; }});
        s2.chips({label: "Rəfə qoy", value: null, options: Object.entries(M.TYPES).map(([value, t]) => ({value, label: t.name})), onChange: t => (known(vesselPick) ? type(vesselPick, t) : ctx.toast("Bu qab hələ torpaqdadır.", {}))});
        const s3 = secs.carbon = ctx.side.section("Karbon-14");
        const sampleChips = s3.chips({label: "Nümunə", value: state.sample, options: M.SAMPLES.map(k => ({value: k, label: M.KINDS[k].name})), onChange: k => { hooks.sample(k); sampleChips.set(state.sample); }});
        const cleanToggle = s3.toggle({label: "Turşu–qələvi ilə təmizlə", value: state.clean, onChange: setClean});
        const minSlider = s3.slider({label: "Ölçmə vaxtı", min: 5, max: 60, step: 5, value: state.minutes, unit: "dəq", digits: 0, onInput: v => { state.minutes = v; }, onChange: () => ctx.changed()});
        s3.button({label: "Ölç", kind: "primary", onClick: measure});
        const ageSlider = s3.slider({label: "Əyridəki nöqtə", min: 0, max: 5000, step: 5, value: state.age, unit: "il BP", digits: 0, onInput: v => { state.age = v; }});
        const ageInput = s3.input({label: "Yaşı özünüz hesablayın", placeholder: "məsələn, 1800", submitLabel: "Yoxla", maxLength: 6, onSubmit: v => { const t = Number(v.replace(",", ".")); if (!v || !Number.isFinite(t)) { ageInput.message("Rəqəm yazın.", "error"); return; } ageInput.message(""); accept(t); }});
        const s4 = secs.order = ctx.side.section("Ardıcıllıq"); let ev = "l5";
        const evChips = s4.chips({label: "Hadisə", value: ev, options: M.shuffled.map(k => ({value: k, label: M.EVENTS[k]})), onChange: v => { ev = v; syncSlots(); }});
        const posChips = s4.chips({label: "Yeri (1 ən qədim)", value: null, options: [1, 2, 3, 4, 5, 6, 7].map(n => ({value: n, label: String(n)})), onChange: n => slot(ev, 7 - n)});
        const tpqSlider = s4.slider({label: "Quyu ən tez dolub", min: 900, max: 1500, step: 1, value: state.tpq, format: v => `${v}-ci il`.replace(/(\d+)-ci/, "$1"), onInput: v => { state.tpq = v; }, onChange: () => ctx.changed()});
        s4.button({label: "Ardıcıllığı yoxla", kind: "primary", onClick: check});
        ctx.side.section("Necə işləyir").note("Üstdəki qat altdakından cavandır, kəsən quyu isə kəsdiyi qatlardan cavandır. Şərti radiokarbon yaşı t = −8033 · ln F (Libbi, 1950-ci ildən geriyə). Fiziki yarımparçalanma 5730 ildir: düsturda 8267 götürsək, yaş 2,9 % artar. Xəta σ = 8033 · σF / F sayılan ionların kvadrat kökü ilə azalır. Təqvimə keçid IntCal əyrisinin kobud, hamarlanmış təxminidir, elmi iş üçün yaramır. Qalıq 1950-dən əvvəl ölüb, ona görə bomba karbonu nəzərə alınmır. Yer, əşyalar və sikkənin ili uydurmadır, kiçik əşyalar böyüdülüb. Sikkə yalnız «bundan tez deyil» deyir.", "key");
        const chart = ctx.bottom.chart({title: "Dərinlik həmişə yaş demək deyil", x: {label: "təqvim ili (mənfi: e.ə.)", min: -1600, max: 2000}, y: {label: "dərinlik, sm", min: -212, max: 0}, series: [{id: "layer", color: "#8d6b3a", type: "dots"}, {id: "pit", color: "#c0301c", type: "dots"}]});
        const chartS = ctx.bottom.chart({title: "Ölçmə vaxtı və yaşın xətası", x: {label: "vaxt, dəq", min: 0, max: 60}, y: {label: "σ, il", min: 0, max: 130}, series: [{id: "s", color: "#0e7490", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Tapıntı", "Kvadrat", "Dərinlik, sm", "Qat", "Ölçmə", "Nəticə"], empty: "Sahə jurnalı boşdur: tapıntını açıb qatını göstərin."});
        function syncSlots() { evChips.set(ev); const i = state.slots.indexOf(ev); posChips.set(i >= 0 ? 7 - i : null); }
        function refresh() {
            const rec = trench.items.filter(i => i.context); progress();
            if (rec.length >= 7 && rec.some(i => i.context === "P")) ctx.complete?.("map");
            table.clear(); const put = (it, a, b) => table.add([M.KINDS[it.kind].name + (it.health <= 0 ? " (parça)" : ""), M.squareOf(it.x), it.d, it.context === "P" ? "quyu" : M.UNITS[it.context].name, a, b]);
            for (const it of rec) { const v = M.KINDS[it.kind].vessel; put(it, it.kind === "coin" ? "yazı" : v && state.typed.includes(it.kind) ? "tip" : "—", it.kind === "coin" ? `${site.coin}: bundan tez deyil` : v && state.typed.includes(it.kind) ? M.spanText(M.TYPES[v].from, M.TYPES[v].to) : "—"); }
            for (const m of meas) { const s = M.sigmaAge(m.F, m.sF), c = m.t != null ? M.calibrate(m.t, s) : null; put(trench.get(m.kind), `F = ${fmt(m.F, 4)} ± ${fmt(m.sF, 4)}${M.KINDS[m.kind].roots ? (m.clean ? ", təmiz" : ", kökcüklü") : ""}`, c ? `${m.t} ± ${Math.round(s)} BP, ${M.spanText(c.from, c.to)}` : "yaş hesablanmayıb"); }
            const pts = {layer: [], pit: []}, add = (k, y) => pts[M.KINDS[k].unit === "P" ? "pit" : "layer"].push([y, -trench.get(k).d]);
            state.typed.forEach(k => { const T = M.TYPES[M.KINDS[k].vessel]; add(k, (T.from + T.to) / 2); }); meas.forEach(m => { if (m.t != null && (m.clean || !M.KINDS[m.kind].roots)) add(m.kind, M.calibrate(m.t, 1).mid); }); if (known("coin")) add("coin", site.coin); if (known("glass")) add("glass", 1950);
            chart.set("layer", pts.layer); chart.set("pit", pts.pit); chartS.set("s", meas.map(m => [m.minutes, M.sigmaAge(m.F, m.sF)]));
        }
        let rt = 1;
        stage.on("update", (dt, real) => {
            if ((rt += real) < 0.2) return; rt = 0; const m = state.current, s = m && M.sigmaAge(m.F, m.sF), c = m?.t != null && M.calibrate(m.t, s);
            read.set("open", `${trench.safeOpen()} / 12`); read.set("map", `${trench.items.filter(i => i.context).length} / 12`); read.set("deep", Math.max(...trench.surf)); read.set("f", m ? m.F : "—"); read.set("age", m?.t != null ? `${m.t} ± ${Math.round(s)} BP` : "—"); read.set("cal", c ? M.spanText(c.from, c.to) : "—");
        });
        function restart() { site = M.createSite(seed); trench = M.createTrench(site); meas = []; wasOpen = new Set(); Object.assign(state, {selected: null, typed: [], sample: null, clean: false, current: null, measuring: null, slots: Array(7).fill(null), tpq: 950, age: 600}); sampleChips.set(null); cleanToggle.set(false); ageSlider.set(600); tpqSlider.set(950); syncSlots(); findNote.set("Açılmış tapıntının üstünə basın."); refresh(); }
        for (const it of trench.items) if (it.context || trench.isOpen(it)) wasOpen.add(it.kind);
        syncSlots(); refresh(); setMode(state.mode); if (!ctx.saved) ctx.hint(HINT.dig);
        return {
            save: () => ({seed, mode: state.mode, tool: state.tool, trench: trench.save(), typed: state.typed, meas, minutes: state.minutes, age: state.age, slots: state.slots, tpq: state.tpq}),
            reset() { seed = 3; state.touched = false; state.tool = "brush"; toolChips.set("brush"); state.minutes = 20; minSlider.set(20); state.square = "A"; sqChips.set("A"); restart(); modeChips.set("dig"); setMode("dig"); },
            destroy() { field.dust.clear(); },
        };
    },
};
