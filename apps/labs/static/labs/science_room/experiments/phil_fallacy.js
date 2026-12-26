// Fəlsəfə və məntiq · Arqument xəritəsi. Qısa mübahisənin dörd cümləsini lövhədə yerinə düzün (tezis, dəlil, etiraz, cavab),
// sonra zəif həlqəni — məntiqi səhvin olduğu cümləni — tapıb səhvin növünü adlandırın. Hər cavabdan sonra qısa izah açılır.
import {CASES} from "./phil_fallacy_cases.js";
import * as M from "./phil_fallacy_model.js";
import {CARD, ROLE_COLOR, SLOT, TRAY, createScene} from "./phil_fallacy_scene.js";

const N = CASES.length;
const PAD = 18;

export default {
    id: "phil_fallacy",
    title: "Arqument xəritəsi",
    goal: "Mübahisənin cümlələrini xəritədə düzün: tezis, onu dəstəkləyən dəlil, etiraz və etiraza cavab. Sonra zəif həlqəni tapın və məntiqi səhvin növünü adlandırın.",
    width: 1200, height: 720,
    tasks: [
        {id: "first-map", text: "Bir mübahisənin xəritəsini düzgün qurun: dörd cümlənin hamısı öz xanasında olsun"},
        {id: "clean-maps", text: "Üç mübahisənin xəritəsini ilk cəhddə səhvsiz qurun"},
        {id: "weak-link", text: "Beş mübahisədə zəif həlqəni (məntiqi səhvin olduğu cümləni) düzgün göstərin"},
        {id: "name-five", text: "Beş müxtəlif növ məntiqi səhvi düzgün adlandırın"},
        {id: "streak-four", text: "Ardıcıl dörd mübahisəni tam düzgün həll edin: xəritə ilk cəhddə, zəif həlqə və səhvin növü"},
        {id: "all-eight", text: "Səkkiz növ səhvin hamısını ən azı bir dəfə düzgün tanıyın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, V = createScene(kit);
        let st = M.restore(ctx.saved, N), rows = Array.isArray(ctx.saved?.rows) ? ctx.saved.rows.filter(Array.isArray).slice(-40).map(r => r.slice(0, 6).map(String)) : [];
        const parts = fx.createParticles({z: 60}); stage.add(parts);
        const item = () => CASES[M.caseIndex(st, N)];
        const award = () => { for (const id of M.earned(st.stats)) ctx.complete?.(id); };
        const inRect = (p, r, pad = 0) => p.x >= r.x - pad && p.x <= r.x + CARD.w + pad && p.y >= r.y - pad && p.y <= r.y + CARD.h + pad;

        // ── kartlar və xanalar ────────────────────────────────────
        const cards = TRAY.map((home, i) => ({
            card: true, i, role: "thesis", x: home.x, y: home.y, w: CARD.w, h: CARD.h, z: 10, wobble: 0, draggable: true, home: {...home},
            hit(p) { return inRect(p, this); },
            draw(g, _s, state) {
                const r = st.result, me = this.role;
                V.card(g, this.x, this.y, {text: item()[me], role: st.mapped ? me : st.place[me], lifted: this.lifted, hovered: state?.hovered, picked: !r && st.weak === me, wobble: this.wobble, stamp: r ? (me === item().weak ? "weak" : me === st.weak ? "miss" : null) : null});
            },
            onDrop(_q, _zone, moved) { if (!moved) return true; M.put(st, this.role, null); ctx.sound?.play("tick"); sync(); ctx.changed(); return false; },
            onClick() { pick(this.role); },
        }));
        cards.forEach(c => stage.add(c));
        const byRole = role => cards.find(c => c.role === role);
        const zones = M.ROLE_IDS.map(role => stage.zone({x: SLOT[role].x - PAD, y: SLOT[role].y - PAD, w: CARD.w + 2 * PAD, h: CARD.h + 2 * PAD, accepts: o => !!o.card, onDrop(obj) {
            const prev = M.ROLE_IDS.find(c => st.place[c] === role && c !== obj.role);
            if (!M.put(st, obj.role, role)) return false;
            if (prev) stage.returnHome(byRole(prev)); stage.tween(obj, {x: SLOT[role].x, y: SLOT[role].y}, 0.18);
            ctx.sound?.play("pop", {volume: 0.6}); ctx.hint(""); sync(); ctx.changed(); return true;
        }}));
        function pick(role) { if (!st.mapped || st.result) { sync(); return; } st.weak = role; ctx.sound?.play("click"); ctx.hint(""); sync(); ctx.changed(); }
        /** Yan paneldən yerləşdirmə (sürükləmədən, telefon üçün): i-ci kartı xanaya qoyur. */
        function place(i, slot) { if (M.put(st, cards[i].role, slot)) { ctx.sound?.play("pop", {volume: 0.6}); settle(); ctx.hint(""); ctx.changed(); } sync(); }
        /** Kartları cari vəziyyətə görə yerləşdirir (rol sırası masada toxumla qarışdırılır). */
        function deal(animate) {
            const order = M.tray(st);
            cards.forEach((c, i) => {
                c.role = order[i]; const slot = st.place[c.role], to = slot ? SLOT[slot] : c.home;
                if (animate) { c.x = c.home.x; c.y = 760; stage.tween(c, {x: to.x, y: to.y}, 0.35 + i * 0.07); } else { c.x = to.x; c.y = to.y; }
            });
        }
        function settle() { for (const c of cards) { const slot = st.place[c.role], to = slot ? SLOT[slot] : c.home; if (Math.abs(c.x - to.x) + Math.abs(c.y - to.y) > 1) stage.tween(c, {x: to.x, y: to.y}, 0.3); } }

        // ── addımlar ──────────────────────────────────────────────
        function checkMap() {
            if (st.mapped) { ctx.toast("Xəritə artıq düzdür. İndi zəif həlqəni tapın.", {}); return; }
            const r = M.checkMap(st);
            if (r.missing) { ctx.toast(`Hələ ${r.missing} cümlə masadadır: hamısını xanalara düzün.`, {kind: "warn"}); return; }
            if (!r.ok) {
                for (const role of r.wrong) { const c = byRole(role); c.wobble = 0.08; stage.tween(c, {wobble: 0}, 0.5); }
                settle(); stage.shake(5, 0.3); ctx.sound?.play("error", {volume: 0.5});
                ctx.toast(`${r.wrong.length} cümlə yerində deyil və masaya qayıtdı. Tezis əsas iddiadır, dəlil onu dəstəkləyir, etiraz ona qarşı çıxır, cavab etiraza yönəlir.`, {kind: "warn"});
            } else {
                ctx.sound?.play("ding"); for (const role of M.ROLE_IDS) parts.emit({x: SLOT[role].x + CARD.w / 2, y: SLOT[role].y + CARD.h / 2, count: 10, speed: 160, spread: 6.28, life: 0.8, size: 4, color: ROLE_COLOR[role], gravity: 180});
                ctx.toast("Xəritə düzdür. İndi səhv olan cümləyə toxunun və səhvin növünü seçin.", {kind: "ok"}); award();
            }
            sync(); ctx.changed();
        }
        function answer() {
            if (!st.mapped) { ctx.toast("Əvvəlcə xəritəni qurub yoxlayın.", {kind: "warn"}); return; }
            if (st.result) { ctx.toast("Bu mübahisə həll olunub. «Növbəti mübahisə» basın.", {}); return; }
            if (!st.weak) { ctx.toast("Səhnədə zəif həlqəyə — səhv olan cümləyə toxunun.", {kind: "warn"}); return; }
            if (!st.kind) { ctx.toast("Səhvin növünü seçin.", {kind: "warn"}); return; }
            const it = item(), r = M.answer(st, it); if (!r) return;
            rows.push([it.topic, r.clean ? "ilk cəhddə" : `${st.tries} cəhd`, r.weakOk ? "düz" : `səhv (${M.ROLE_NAME[it.weak].toLowerCase()} idi)`, M.KIND_NAME[it.kind], M.KIND_NAME[st.kind], r.perfect ? "tam düzgün" : r.weakOk && r.kindOk ? "düzgün" : "yarımçıq"]); if (rows.length > 40) rows.shift(); log.load(rows);
            const w = byRole(it.weak); parts.emit({x: w.x + CARD.w / 2, y: w.y + CARD.h / 2, count: r.weakOk && r.kindOk ? 44 : 10, speed: 240, spread: 6.28, life: 1, size: 5, color: r.weakOk && r.kindOk ? "#7df0aa" : "#ff9f8c", gravity: 220});
            ctx.sound?.play(r.weakOk && r.kindOk ? "ding" : "thud"); if (!(r.weakOk && r.kindOk)) stage.shake(4, 0.25);
            ctx.announce(`${M.KIND_NAME[it.kind]}. ${it.why}`); award(); sync(); ctx.changed();
        }
        function nextCase() {
            if (!st.result) { ctx.toast("Əvvəlcə bu mübahisəni həll edin: xəritə, zəif həlqə və səhvin növü.", {kind: "warn"}); return; }
            M.next(st, N); deal(true); ctx.sound?.play("whoosh", {volume: 0.35}); sync(); ctx.changed();
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("background", g => {
            const t = stage.time, it = item(), r = st.result;
            V.board(g, t, {topic: it.topic, count: st.stats.solved + (r ? 0 : 1), mapped: st.mapped});
            if (r) V.note(g, {title: M.KIND_NAME[it.kind], text: it.why, color: r.weakOk && r.kindOk ? "#7df0aa" : "#ffb37a", marks: [["xəritə ilk cəhddə", r.clean], ["zəif həlqə", r.weakOk], ["səhvin növü", r.kindOk]]}, t);
            else if (st.mapped) V.note(g, {title: "Zəif həlqə haradadır?", text: "Cümlələrdən birində məntiqi səhv var. Həmin karta toxunun, sonra yan paneldə səhvin növünü seçib «Cavabla» basın.", color: "#ffd97a"}, t);
        });

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "topic", label: "Mövzu", color: "#7a5aa6", wide: true}, {id: "maps", label: "Düz xəritə (ilk cəhddə)", color: "#2f8a55"}, {id: "weak", label: "Zəif həlqə tapılıb", color: "#c0492f"},
            {id: "streak", label: "Ardıcıl tam düzgün", color: "#b57a1e"}, {id: "kinds", label: "Tanınan növlər", color: "#1f4f7a"},
        ]);
        const ms = ctx.side.section("1. Xəritə");
        const mapN = ms.note(""), roleOpts = M.ROLES.map(r => ({value: r.id, label: r.name, title: r.hint}));
        const lines = cards.map((c, i) => ({text: ms.note(""), chips: ms.chips({label: `${i + 1}-ci cümlənin yeri`, value: null, options: roleOpts, onChange: v => place(i, v)})}));
        const mapB = ms.button({label: "Xəritəni yoxla", kind: "primary", onClick: checkMap});
        const ws = ctx.side.section("2. Zəif həlqə və səhvin növü");
        const pickN = ws.note(""), weakC = ws.chips({label: "Zəif həlqə (səhv olan cümlə)", value: st.weak, options: roleOpts, onChange: pick});
        const kindC = ws.chips({label: "Səhvin növü", value: st.kind, options: M.KINDS.map(k => ({value: k.id, label: k.name, title: k.hint})), onChange: v => { if (st.result) { kindC.set(st.kind); return; } st.kind = v; ctx.sound?.play("tick"); ctx.changed(); }});
        const wr = ws.row(), ansB = wr.button({label: "Cavabla", kind: "primary", onClick: answer}), nextB = wr.button({label: "Növbəti mübahisə", onClick: nextCase});
        const whyN = ws.note("");
        const help = ctx.side.section("Səhv növləri"); for (const k of M.KINDS) help.note(`${k.name}: ${k.hint}.`);
        help.note("Mətnlər uydurmadır. Səhv həmişə bir cümlədədir: dəlildə, etirazda və ya cavabda.");
        const chart = ctx.bottom.chart({title: "Düzgün tanınan səhvlər (1 şəxsə hücum · 2 saman müqəvva · 3 dilemma · 4 yamac · 5 dairə · 6 kütlə · 7 ümumiləşdirmə · 8 post hoc)", x: {label: "növ", min: 0, max: 9}, y: {label: "dəfə", min: 0}, series: [{id: "k", color: "#7a5aa6", type: "bar"}]});
        const log = ctx.bottom.table({columns: ["Mövzu", "Xəritə", "Zəif həlqə", "Səhvin növü", "Sizin cavab", "Nəticə"], empty: "Jurnal boşdur: ilk mübahisəni həll edin."});
        function sync() {
            const it = item(), s = st.stats, r = st.result, left = M.ROLE_IDS.filter(c => !st.place[c]).length;
            read.set("topic", it.topic); read.set("maps", `${s.maps} (${s.clean})`); read.set("weak", String(s.weak)); read.set("streak", `${s.streak} (ən yaxşı ${s.best})`); read.set("kinds", `${M.namedCount(s)} / ${M.KIND_IDS.length}`);
            mapN.set(st.mapped ? `Xəritə düzdür${st.tries > 1 ? ` (${st.tries} cəhd)` : ", ilk cəhddə"}.` : left ? `Masada ${left} cümlə qalıb. Kartları səhnədə xanalara sürükləyin və ya aşağıda hər cümlənin yerini seçin.` : "Bütün cümlələr düzülüb. «Xəritəni yoxla» basın.");
            pickN.set(!st.mapped ? "Bu addım xəritə düz qurulandan sonra açılır." : st.weak ? `Seçdiyiniz cümlə (${M.ROLE_NAME[st.weak].toLowerCase()}): ${it[st.weak]}` : "Səhnədə səhv olan cümlənin kartına toxunun və ya onu aşağıda seçin.");
            whyN.set(r ? `${r.weakOk ? "Zəif həlqə düz tapıldı." : `Zəif həlqə ${M.ROLE_NAME[it.weak].toLowerCase()} idi.`} ${r.kindOk ? "Növ düzdür" : "Düzgün növ"}: ${M.KIND_NAME[it.kind].toLowerCase()}. ${it.why}` : "");
            cards.forEach((c, i) => { lines[i].text.set(`${i + 1}. ${it[c.role]}`); lines[i].chips.set(st.mapped ? c.role : st.place[c.role]); }); weakC.set(st.weak);
            kindC.set(st.kind); mapB.disable(st.mapped); ansB.disable(!st.mapped || !!r); nextB.disable(!r);
            for (const c of cards) c.draggable = !st.mapped; for (const z of zones) z.disabled = st.mapped;
            chart.set("k", M.KIND_IDS.map((k, i) => [i + 1, s.named[k] || 0]));
        }
        deal(false); log.load(rows); sync();
        if (!ctx.saved) ctx.hint("Cümlə kartlarını lövhədəki xanalara sürükləyin, sonra «Xəritəni yoxla» basın.");
        return {
            save: () => ({...st, place: {...st.place}, stats: {...st.stats, named: {...st.stats.named}}, rows}),
            reset() { st = M.fresh(); rows = []; parts.clear(); log.load([]); deal(false); sync(); },
            destroy() { parts.clear(); },
        };
    },
};
