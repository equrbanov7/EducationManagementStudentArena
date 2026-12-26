// Fəlsəfə və məntiq · Sillogizm və Venn dairələri. Fiqur və hökmlərin növünü seçin, müqəddimələri üç dairədə ştrix və x ilə
// göstərin — nəticənin çıxıb-çıxmadığını diaqram özü deyir. 256 formanın xəritəsi yoxladıqca dolur; keçərsiz formada pozulan qayda yazılır.
import * as M from "./phil_syllogism_model.js";
import {createScene, gridCell, regionAt} from "./phil_syllogism_scene.js";

const TOOLS = [{value: "shade", label: "Ştrix"}, {value: "x", label: "x işarəsi"}, {value: "erase", label: "Pozan"}];
const typeOpts = M.TYPES.map(t => ({value: t, label: M.TYPE_NAME[t]}));
const defaults = () => ({fig: 1, major: "A", minor: "A", concl: "A", tool: "shade", d: {shade: [], xs: []}, checked: {}, rows: [], last: null});

export default {
    id: "phil_syllogism",
    title: "Sillogizm və Venn dairələri",
    goal: "Sillogizmin müqəddimələrini üç dairəli Venn diaqramında ştrix və x işarəsi ilə göstərin, nəticənin çıxıb-çıxmadığını diaqramdan oxuyun və 256 formanın içindən keçərli olanları tapın.",
    width: 1200, height: 720,
    tasks: [
        {id: "barbara", text: "Birinci fiqurda AAA formasını seçin, hər iki müqəddiməni düzgün ştrixləyin və «Yoxla» basın: nəticə diaqramdan oxunmalıdır"},
        {id: "particular", text: "Müqəddimələrindən biri «bəzi» olan keçərli forma tapın: x işarəsini düzgün sahəyə qoyub yoxlayın"},
        {id: "bar-x", text: "Elə forma qurun ki, x iki sahənin arasındakı xətdə qalsın (bir sahədən qonşu sahəyə sürüşdürün) və diaqramı düzgün yoxlayın"},
        {id: "undistributed", text: "Orta termini bölünməmiş keçərsiz forma tapın və diaqramla göstərin ki, nəticə çıxmır"},
        {id: "existential", text: "Yeganə qüsuru ekzistensial səhv olan forma tapın: iki ümumi müqəddimə, «bəzi» nəticə"},
        {id: "eight-valid", text: `${M.VALID_TOTAL} keçərli formadan ən azı 8-ni tapın: hər birini düzgün diaqramla yoxlayın`},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, V = createScene(kit), st = defaults(), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        if (saved) load(saved);
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        const view = {flash: 0, ok: true, drag: 0};
        function load(s) {
            const f = M.form(s.fig, s.major, s.minor, s.concl); Object.assign(st, {fig: f.fig, major: f.major.type, minor: f.minor.type, concl: f.concl.type});
            if (TOOLS.some(o => o.value === s.tool)) st.tool = s.tool; st.d = M.clean(s.d);
            for (const n of Object.keys(s.checked && typeof s.checked === "object" ? s.checked : {}).slice(0, 256)) if (M.parseName(n)) st.checked[n] = 1;
            st.rows = Array.isArray(s.rows) ? s.rows.filter(Array.isArray).slice(-50).map(r => r.slice(0, 6).map(String)) : [];
            if (s.last && typeof s.last.text === "string") st.last = {text: s.last.text.slice(0, 400), ok: !!s.last.ok};
        }
        const cur = () => M.form(st.fig, st.major, st.minor, st.concl);
        const found = () => Object.keys(st.checked).filter(n => M.valid(M.parseName(n))).length;

        function setForm(patch) {
            const before = cur(); Object.assign(st, patch); const f = cur();
            // Müqəddimələr dəyişdisə, diaqram yenidən qurulur; yalnız nəticə dəyişibsə, diaqram qalır (eyni şəkildən dörd nəticə oxunur).
            if (before.fig !== f.fig || before.major.type !== f.major.type || before.minor.type !== f.minor.type) st.d = {shade: [], xs: []};
            st.last = null; ctx.sound?.play("tick"); ctx.hint(""); sync(); ctx.changed();
        }
        function touch(r0, r1) {
            if (!r0) return;
            if (st.tool === "shade") { st.d = M.toggleShade(st.d, r0); ctx.sound?.play("pop", {volume: 0.5, pitch: 0.8}); }
            else if (st.tool === "x") { st.d = M.toggleX(st.d, r0, r1 && M.adjacent(r0, r1) ? r1 : r0); ctx.sound?.play("click"); }
            else { st.d = M.erase(st.d, r0); ctx.sound?.play("whoosh", {volume: 0.3}); }
            st.last = null; ctx.hint(""); sync(); ctx.changed();
        }
        function check() {
            const f = cur(), diff = M.diagnose(st.d, f);
            if (diff) { st.last = {text: M.DIAG_TEXT[diff], ok: false}; view.flash = 1; view.ok = false; stage.tween(view, {flash: 0}, 0.7); ctx.sound?.play("error", {volume: 0.5}); ctx.toast(M.DIAG_TEXT[diff], {kind: "warn"}); sync(); return; }
            const ok = M.reads(st.d, f.concl), fl = M.faults(f), fresh = !st.checked[f.name];
            st.checked[f.name] = 1;
            const why = ok ? "Keçərlidir: müqəddimələr çəkiləndə nəticə diaqramda öz-özünə göründü." : `Keçərsizdir: müqəddimələr çəkilib, amma nəticə diaqramdan oxunmur. ${fl.map(k => M.FAULT_TEXT[k]).join(" ")}`;
            st.last = {text: `${f.name}. ${why}`, ok};
            if (fresh) { st.rows.push([f.name, M.sentence(f.major), M.sentence(f.minor), M.sentence(f.concl), ok ? "keçərli" : "keçərsiz", ok ? "—" : fl.map(k => M.FAULT_SHORT[k]).join(", ")]); if (st.rows.length > 50) st.rows.shift(); table.load(st.rows); }
            view.flash = 1; view.ok = ok; stage.tween(view, {flash: 0}, 0.9);
            const q = gridCell(f); parts.emit({x: q.x + 11, y: q.y + 11, count: ok ? 26 : 8, speed: 150, spread: 6.28, life: 0.9, size: 4, color: ok ? "#57d98a" : "#f08a74", gravity: 160});
            if (ok) { parts.emit({x: 370, y: 420, count: 30, speed: 220, spread: 6.28, life: 1.1, size: 5, color: "#ffd97a", gravity: 120}); ctx.sound?.play("ding"); } else ctx.sound?.play("thud", {volume: 0.6});
            for (const id of M.earned(f, st.checked)) ctx.complete?.(id);
            ctx.announce(st.last.text); ctx.toast(ok ? `${f.name}: keçərli forma.` : `${f.name}: keçərsiz. ${fl.map(k => M.FAULT_SHORT[k]).join(", ")}.`, {kind: ok ? "ok" : ""});
            sync(); ctx.changed();
        }
        function wipe() { st.d = {shade: [], xs: []}; st.last = null; ctx.sound?.play("whoosh", {volume: 0.3}); sync(); ctx.changed(); }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("background", g => {
            const t = stage.time, f = cur(), p = stage.pointer;
            V.backdrop(g, t); V.premises(g, f, M.reads(st.d, f.concl), t);
            V.venn(g, st.d, {hover: p.inside ? regionAt(p) : 0, drag: view.drag, t, flash: view.flash, ok: view.ok});
            V.atlas(g, st.checked, f, found(), t); V.verdict(g, st.last?.text, st.last?.ok);
        });
        stage.add({z: 5, cursor: "pointer", hit: p => regionAt(p) > 0, onPointerDown(p) {
            const r0 = regionAt(p); let r1 = r0;
            return {move(q) { r1 = regionAt(q); view.drag = st.tool === "x" && r1 !== r0 && M.adjacent(r0, r1) ? r1 : 0; }, up(q) { r1 = regionAt(q) || r1; view.drag = 0; touch(r0, r1); }};
        }});

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "name", label: "Forma", color: "#8a5a9a"}, {id: "lamp", label: "Nəticə diaqramdan", color: "#2fae66"},
            {id: "found", label: "Keçərli tapılıb", color: "#2fae66"}, {id: "seen", label: "Yoxlanıb", color: "#1f4f7a"},
            {id: "open", label: "Ştrixli sahə / x işarəsi", color: "#c0622d", wide: true},
        ]);
        const fs = ctx.side.section("Sillogizm");
        const figC = fs.chips({label: "Fiqur (orta terminin yeri)", value: st.fig, options: [1, 2, 3, 4].map(v => ({value: v, label: `${v}-ci`})), onChange: v => setForm({fig: v})});
        const majC = fs.chips({label: "Böyük müqəddimə", value: st.major, options: typeOpts, onChange: v => setForm({major: v})});
        const minC = fs.chips({label: "Kiçik müqəddimə", value: st.minor, options: typeOpts, onChange: v => setForm({minor: v})});
        const conC = fs.chips({label: "Nəticə (S və P haqqında)", value: st.concl, options: typeOpts, onChange: v => setForm({concl: v})});
        const text = fs.note("");
        const ds = ctx.side.section("Diaqram");
        const toolC = ds.chips({label: "Alət", value: st.tool, options: TOOLS, onChange: v => { st.tool = v; ctx.changed(); }});
        const row = ds.row(); row.button({label: "Yoxla", kind: "primary", onClick: check}); row.button({label: "Diaqramı təmizlə", onClick: wipe});
        const said = ds.note("");
        ctx.side.section("Necə işləyir").note("Sillogizm nəzəriyyəsini Aristotel yaratmışdır. İki müqəddimədə üç termin var: S (nəticənin subyekti), P (nəticənin predikatı) və ikisini bağlayan orta termin M. «Bütün X-lər Y-dir» X-in Y-dən kənarda qalan hissəsini ştrixləyir (orada heç nə yoxdur), «Heç bir X Y deyil» ortaq hissəni ştrixləyir. «Bəzi …» hökmü x qoyur: orada ən azı bir əşya var. Əvvəl ümumi müqəddiməni çəkin. Burada müasir (Bul) şərhi işlənir: «Bütün X-lər Y-dir» X-in boş olmadığını demir.");
        const chart = ctx.bottom.chart({title: "Fiqurlar üzrə tapılmış keçərli formalar", x: {label: "fiqur", min: 0, max: 5}, y: {label: "forma", min: 0, max: 4}, series: [{id: "v", color: "#2fae66", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["Forma", "Böyük müqəddimə", "Kiçik müqəddimə", "Nəticə", "Hökm", "Pozulan qayda"], empty: "Hələ forma yoxlanmayıb: diaqramı qurub «Yoxla» basın."});
        function sync() {
            const f = cur(), lamp = M.reads(st.d, f.concl), n = Object.keys(st.checked).length;
            read.set("name", f.name); read.set("lamp", lamp ? "oxunur" : "oxunmur"); read.set("found", `${found()} / ${M.VALID_TOTAL}`); read.set("seen", `${n} / 256`);
            read.set("open", `${st.d.shade.length} / ${st.d.xs.length}`);
            figC.set(st.fig); majC.set(st.major); minC.set(st.minor); conC.set(st.concl); toolC.set(st.tool);
            text.set(`${M.sentence(f.major)}. ${M.sentence(f.minor)}. Deməli, ${M.sentence(f.concl).replace(/^B/, "b").replace(/^H/, "h")}.`);
            said.set(st.last?.text || "Dairələrdə sahəyə toxunun: «Ştrix» sahəni boş elan edir, «x işarəsi» orada əşya olduğunu göstərir. x-i xəttə qoymaq üçün bir sahədən qonşusuna sürüşdürün.");
            chart.set("v", [1, 2, 3, 4].map(k => [k, Object.keys(st.checked).filter(name => name.endsWith("-" + k) && M.valid(M.parseName(name))).length]));
        }
        table.load(st.rows); sync();
        if (!ctx.saved) ctx.hint("Böyük müqəddiməni dairələrdə ştrixləyin, sonra kiçik müqəddiməni — və «Yoxla» basın.");
        return {
            save: () => ({fig: st.fig, major: st.major, minor: st.minor, concl: st.concl, tool: st.tool, d: st.d, checked: st.checked, rows: st.rows, last: st.last}),
            reset() { Object.assign(st, defaults()); parts.clear(); view.flash = 0; table.load([]); sync(); },
            destroy() { parts.clear(); },
        };
    },
};
