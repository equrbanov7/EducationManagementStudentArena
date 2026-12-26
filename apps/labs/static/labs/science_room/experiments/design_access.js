// Dizayn · Rəng əlçatanlığı: bütöv səhnəyə rəngi fərqli görən insanın gözü ilə baxmaq. Pərdə adi görünüşü simulyasiyadan
// ayırır; itən cütlər tapılır, sonra rəng, naxış, forma və ya yazı ilə düzəldilir. Kontrast WCAG düsturu ilə ölçülür.
import * as M from "./design_access_model.js";
import {createScene} from "./design_access_scene.js";
import {INK, MUTED, createUi, fitStage, inside, isNarrow, offscreen} from "./design_ui.js";

const GREEN = "#1d6b45", RED = "#b3361f", TABS = M.SCENE_KEYS.map(value => ({value, label: M.SCENES[value].name}));

export default {
    id: "design_access", title: "Rəng əlçatanlığı",
    goal: "Xəritəyə, qrafikə, formaya və düymələrə rəngi fərqli görən insanın gözü ilə baxın, itən fərqləri tapın və hər kəs üçün düzəldin.",
    get width() { return isNarrow() ? 600 : 1200; }, get height() { return isNarrow() ? 1080 : 720; }, pausable: false,
    tasks: [
        {id: "find", text: "Tapın: ən azı 2 görmə növündə cəmi 3 itən cüt göstərin (adi görünüşdə fərqli, pərdənin sağında eyni görünən iki element)"},
        {id: "metro", text: "Metro xəritəsi: 5 xətt deyteranopiya, protanopiya və tritanopiyada da ayrılsın, hər xəttin fonla kontrastı ən azı 3 : 1 olsun"},
        {id: "chart", text: "Qrafik: heç bir əlavə nişan olmadan, yalnız rəng seçməklə 4 sıranı üç görmə növündə də ayırın (kontrast ən azı 3 : 1)"},
        {id: "form", text: "Forma: səhv sahə rəngsiz də tanınsın (forma və ya yazı), izah mətni və düymə 4,5 : 1 kontrasta çatsın"},
        {id: "alert", text: "Düymələr: 4 vəziyyət monoxrom görünüşdə də ayrılsın, ağ yazı hər düymədə ən azı 4,5 : 1 oxunsun"},
        {id: "few", text: "Qənaətli düzəliş: metro xəritəsini ən çoxu 5 dəyişikliklə hər görünüşdə, o cümlədən monoxromda, ayırd edilən edin (kontrast 3 : 1)"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {fmt} = kit, ui = createUi(ctx), small = ui.small, unfit = fitStage(stage), D = createScene(ctx, ui), {L} = D, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const START = () => ({scene: "metro", kind: "deutan", curtain: 0.5, state: M.START(), pick: ["a"], found: [], asked: ""}), st = START();
        const foundOk = f => { if (typeof f !== "string") return false; const [s, k, a, b] = f.split("|"); return Object.hasOwn(M.SCENES, s) && M.KINDS.includes(k) && M.hasPair(s, a, b); };
        if (ctx.saved) { st.state = M.restore(sv.state); if (M.SCENE_KEYS.includes(sv.scene)) st.scene = sv.scene; if (M.KINDS.includes(sv.kind)) st.kind = sv.kind; st.curtain = M.num(sv.curtain, 0, 1, 0.5); if (Array.isArray(sv.found)) st.found = [...new Set(sv.found.filter(foundOk))]; st.pick = [M.SCENES[st.scene].els[0].id]; }
        const parts = kit.fx.createParticles({z: 950}), won = new Set(); stage.add(parts); let swing = ctx.saved ? 0 : 2.4, rep = M.inspect(st.scene, st.state[st.scene]), note = "";
        const S = () => M.SCENES[st.scene], cur = () => st.state[st.scene], el = id => S().els.find(e => e.id === id), one = () => el(st.pick[0]), hex = id => M.COLORS[cur()[id].color], ratio = e => M.contrast(hex(e.id), e.against);
        function win(id) { ctx.complete?.(id); if (won.has(id)) return; won.add(id); sound?.play("ding"); ["#c2452d", "#1769a0", "#e2a42b"].forEach((color, i) => parts.emit({x: L.frame.x + L.frame.w * (0.3 + 0.2 * i), y: L.frame.y + 90, count: 16, kind: "shard", speed: 260, spread: 5.5, life: 1.4, size: 6, color, gravity: 460, drag: 0.9})); }

        // ── əməllər ──
        function check() { for (const id of ["metro", "chart", "form", "alert"]) if (id === st.scene && M.PASS[id](rep, cur())) win(id); if (st.scene === "metro" && M.few(rep)) win("few"); }
        function touch() { rep = M.inspect(st.scene, cur()); st.asked = ""; note = ""; check(); refresh(); ctx.changed(); }
        function setScene(s) { st.scene = s; st.pick = [S().els[0].id]; st.asked = ""; note = ""; rep = M.inspect(s, cur()); c.scene.set(s); rebuild(); refresh(); ctx.changed(); }
        function setKind(k) { st.kind = k; st.asked = ""; note = ""; c.kind.set(k); sound?.play("tick"); ctx.announce(M.ABOUT[k]); refresh(); ctx.changed(); }
        /** Son iki seçim yadda qalır: 1 — düzəldilən element, 2 — müqayisə olunan. */
        function choose(id) { if (st.pick[0] === id) return; st.pick = [id, st.pick[0]]; st.asked = ""; note = ""; sound?.play("tick"); refresh(); }
        function setColor(i) { cur()[st.pick[0]].color = i; sound?.play("drop", {pitch: 0.8 + i * 0.04}); touch(); }
        function setCue(q) { if (!one().cue) return ctx.toast("Bu hissə mətndir, ona nişan lazım deyil: rəngini dəyişib kontrastı düzəldin."); cur()[st.pick[0]].cue = q; sound?.play("pop"); touch(); }
        function claim() {
            const [a, b] = st.pick; if (!b) return ctx.toast("Səhnədə iki elementə növbə ilə toxunun.", {kind: "warn"}); if (!M.hasPair(st.scene, a, b)) return ctx.toast("Formada bir-birindən seçilməli olan cüt düzgün və səhv sahədir.", {kind: "warn"});
            const p = M.pairInfo(cur(), a, b, st.kind), key = [st.scene, st.kind, ...[a, b].sort()].join("|"), names = `${el(a).name} və ${el(b).name}`; st.asked = key;
            note = p.lost ? "Düzdür, fərq itir." : p.cue ? "Rəngdən başqa nişan var, cüt ayrılır." : p.normal < M.SEEN ? "Bu iki rəng adi görünüşdə də yaxındır." : "Fərq qalır, bu cüt ayrılır."; table.add([S().name, M.NAMES[st.kind], names, fmt(p.normal, 0), fmt(p.d, 0), p.lost ? "itir" : "qalır"]);
            if (p.lost) { sound?.play("pop", {pitch: 1.3}); if (st.found.includes(key)) note = "Bu cütü artıq tapmısınız."; else st.found.push(key); if (st.found.length >= M.FIND && new Set(st.found.map(f => f.split("|")[1])).size >= M.FIND_KINDS) win("find"); } else sound?.play("error", {volume: 0.4}); refresh(); ctx.changed();
        }
        function restoreScene() { st.state[st.scene] = M.START()[st.scene]; touch(); ctx.toast("Səhnə əvvəlki halına qaytarıldı."); }
        const lostText = k => { const n = rep.kinds[k].bad.length; return n ? `${n} itir` : "✓"; };
        function pairText() { const [a, b] = st.pick; if (!b) return "Müqayisə üçün ikinci elementə toxunun."; if (!st.asked) return "Pərdəni çəkib baxın: sağda bu iki element hələ də seçilir?"; const p = M.pairInfo(cur(), a, b, st.kind); return `${note} Fərq ΔE: adi ${fmt(p.normal, 0)}, simulyasiyada ${fmt(p.d, 0)} (hədd ${M.SEEN}).`; }

        // ── səhnə ──
        stage.on("update", (_d, real) => { if (swing > 0) { swing = Math.max(0, swing - real); st.curtain = 0.5 + 0.22 * Math.sin((2.4 - swing) / 2.4 * Math.PI * 2) * (swing > 0 ? 1 : 0); } });
        const pair = () => (st.pick[1] ? `1: ${el(st.pick[0]).name}, 2: ${el(st.pick[1]).name}` : `1: ${el(st.pick[0]).name}`);
        stage.on("background", g => {
            D.paper(g); const f = L.frame, y = f.y - (small ? 14 : 12); ui.label(g, "Adi görünüş", f.x + 4, y, {size: small ? 22 : 17, weight: 800}); ui.label(g, M.NAMES[st.kind], f.x + f.w - 4, y, {size: small ? 22 : 17, weight: 800, align: "right", color: "#1769a0"});
            D.split(g, st.scene, cur(), st.kind, st.curtain, stage.time); if (st.pick[1]) D.badge(g, st.scene, st.pick[1], 2); D.badge(g, st.scene, st.pick[0], 1);
            D.sheet(g, L.card); const e = one(), r = ratio(e), ok = r >= e.need, x = L.card.x + (small ? 16 : 20), value = `${fmt(r, 1)} : 1 ${ok ? "✓" : "✗"}`;
            const chip = (cx, cy, s, color) => { g.fillStyle = color; kit.draw.roundRect(g, cx, cy, s, s, 6); g.fill(); g.strokeStyle = "rgba(31,42,55,.4)"; g.lineWidth = 1.5; g.stroke(); };
            if (small) { chip(x, 708, 30, hex(e.id)); chip(x + 36, 708, 30, M.see(hex(e.id), st.kind)); ui.label(g, `${e.name}: ${M.COLOR_NAMES[cur()[e.id].color].toLowerCase()}`, x + 76, 730, {size: 22, weight: 800}); ui.label(g, value, 574, 731, {size: 24, weight: 800, align: "right", color: ok ? GREEN : RED}); ui.para(g, pairText(), x, 994, 548, {size: 22, lh: 1.25}); return; }
            ui.label(g, e.name, x, 104, {size: 20, weight: 800}); chip(x + 236, 86, 28, hex(e.id)); chip(x + 270, 86, 28, M.see(hex(e.id), st.kind)); ui.label(g, `Kontrast ${value}`, x, 136, {size: 17, color: ok ? GREEN : RED}); ui.label(g, `ən azı ${fmt(e.need, e.need % 1 ? 1 : 0)}`, x + 300, 136, {size: 16, align: "right", color: MUTED}); D.meter(g, x, 152, 300, r, e.need);
            ui.label(g, `Rəngi: ${M.COLOR_NAMES[cur()[e.id].color].toLowerCase()}`, x, 222, {}); ui.label(g, "Rəngdən başqa nişan", x, 340, {}); ui.label(g, pair(), x, 474, {size: st.scene === "form" ? 14.5 : 15.5}); const y2 = ui.para(g, pairText(), x, 562, 300, {size: 15.5, color: INK}); ui.para(g, M.ABOUT[st.kind], x, y2 + 10, 300, {size: 15});
        });
        ui.tabs(TABS, () => st.scene, setScene);
        M.KINDS.forEach((k, i) => ui.button(small ? {x: 16 + (i % 2) * 288, y: 142 + Math.floor(i / 2) * 56, w: 280, h: 50} : {x: 16 + i * 204, y: 640, w: 200, h: 62}, () => `${M.NAMES[k]}: ${lostText(k)}`, () => setKind(k), {active: () => st.kind === k}));
        stage.add({z: 100, hit: p => !!D.hit(st.scene, p), onClick: p => { const id = D.hit(st.scene, p); if (id) choose(id); }});
        const knob = ui.handle({z: 520, r: small ? 24 : 18, color: "#1f2a37", cursor: "ew-resize", pos: () => ({x: L.frame.x + L.frame.w * st.curtain, y: L.frame.y + L.frame.h * 0.5}), set(x) { swing = 0; st.curtain = M.clamp((x - L.frame.x) / L.frame.w); c.curtain.set(st.curtain * 100); }, icon(g, x, y) { g.strokeStyle = "#fff"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(x + s * 4, y - 6); g.lineTo(x + s * 10, y); g.lineTo(x + s * 4, y + 6); } g.stroke(); }}), near = knob.hit;
        knob.hit = p => near(p) || (Math.abs(p.x - L.frame.x - L.frame.w * st.curtain) < 9 && inside(L.frame, p));
        const X = L.card.x + (small ? 14 : 20), sw = i => (small ? {x: X + (i % 8) * 69.4, y: 748 + Math.floor(i / 8) * 52, w: 64, h: 46} : {x: X + (i % 8) * 38, y: 232 + Math.floor(i / 8) * 40, w: 34, h: 34});
        M.COLORS.forEach((color, i) => { const r = sw(i); stage.add({z: 700, hit: p => inside(r, p, 2), onClick: () => setColor(i), draw(g, _s, {hovered}) { const on = cur()[st.pick[0]].color === i; g.fillStyle = color; kit.draw.roundRect(g, r.x, r.y, r.w, r.h, 8); g.fill(); g.lineWidth = on ? 4 : 1.5; g.strokeStyle = on ? "#1769a0" : hovered ? INK : "rgba(31,42,55,.35)"; g.stroke(); if (on) { g.lineWidth = 2; g.strokeStyle = "#fff"; kit.draw.roundRect(g, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 6); g.stroke(); } }}); });
        Object.entries(M.CUES).forEach(([k, t], i) => ui.button(small ? {x: X + i * 139, y: 856, w: 133, h: 50} : {x: X + (i % 2) * 152, y: 350 + Math.floor(i / 2) * 48, w: 146, h: 42}, small && k === "none" ? "Rəng" : t, () => setCue(k), {visible: () => one().cue, active: () => cur()[st.pick[0]].cue === k}));
        ui.button(small ? {x: X, y: 914, w: 272, h: 52} : {x: X, y: 488, w: 300, h: 44}, "Bu cüt itir", claim, {kind: "primary"}); if (small) ui.button({x: X + 280, y: 914, w: 272, h: 52}, () => `Tapılıb: ${st.found.length} / ${M.FIND}`, () => ctx.toast("İki elementə toxunun, pərdəyə baxın və itən cütü göstərin."));

        // ── yan panel ──
        const c = {}, read = ctx.side.section("Ölçmələr").readouts([{id: "el", label: "Seçilmiş element", wide: true}, {id: "con", label: "Kontrast"}, {id: "moves", label: "Dəyişiklik"}, {id: "lost", label: "Bu görünüşdə itən cüt", color: "#c2452d"}, {id: "found", label: "Tapılmış cüt"}, {id: "pair", label: "Müqayisə", wide: true}, {id: "all", label: "Hər kəs ayırd edir?", wide: true, color: "#1d6b45"}]);
        c.scene = ctx.side.section("Səhnə").chips({options: TABS, value: st.scene, onChange: setScene}); const vs = ctx.side.section("Görmə növü"); c.kind = vs.chips({options: M.KINDS.map(value => ({value, label: M.NAMES[value]})), value: st.kind, onChange: setKind}); c.curtain = vs.slider({label: "Pərdənin yeri", min: 0, max: 100, step: 1, digits: 0, unit: "%", value: st.curtain * 100, onInput: v => { swing = 0; st.curtain = v / 100; }, onChange: () => ctx.changed()});
        const fix = ctx.side.section("Düzəliş"), host = fix.row(); c.color = null; c.cue = null; let first = null, second = null;
        function rebuild() { host.clear(); const opts = S().els.map(e => ({value: e.id, label: e.name})); first = host.chips({label: "Birinci element (düzəldilir)", options: opts, value: st.pick[0], onChange: id => { if (id === st.pick[1]) st.pick.reverse(); else st.pick[0] = id; st.asked = ""; refresh(); }}); second = host.chips({label: "İkinci element", options: opts, value: st.pick[1] ?? null, onChange: id => { if (id === st.pick[0]) { refresh(); return; } st.pick[1] = id; st.asked = ""; refresh(); }}); }
        rebuild(); fix.button({label: "Bu cüt itir", kind: "primary", onClick: claim}); c.color = fix.chips({label: "Rəng", options: M.COLORS.map((color, value) => ({value, color, label: M.COLOR_NAMES[value]})), value: 0, onChange: setColor}); c.cue = fix.chips({label: "Nişan", options: Object.entries(M.CUES).map(([value, label]) => ({value, label})), value: "none", onChange: v => { setCue(v); refresh(); }}); fix.button({label: "Səhnəni əvvəlki halına qaytar", onClick: restoreScene});
        ctx.side.section("Necə işləyir").note("Şimali Avropa mənşəli kişilərin təxminən 8 %-i, qadınların isə təxminən 0,5 %-i rəngləri başqa cür görür. Ən çox rast gələn fərq qırmızı ilə yaşıl arasındadır və çox vaxt qismən olur. Burada ən güclü dərəcə göstərilir: Machado, Oliveira və Fernandes modeli (2009), xətti RGB-də 3 × 3 matris. Bu, ekrandakı yaxınlaşmadır, insanın gördüyünün dəqiq surəti deyil. Kontrast WCAG düsturu ilədir: (L₁ + 0,05) / (L₂ + 0,05), adi mətnə ən azı 4,5 : 1, qrafik elementə 3 : 1. WCAG-nin başqa tələbi: məlumat yalnız rənglə verilməsin. ΔE rənglərin görünən fərqidir (CIEDE2000), 15 həddi bu məşqin şərtidir.");
        const chart = ctx.bottom.chart({title: "Ən yaxın cütün fərqi ΔE: 1 adi, 2 deyteranopiya, 3 protanopiya, 4 tritanopiya, 5 monoxrom", x: {label: "görünüş", min: 0, max: 6}, y: {label: "ΔE", min: 0, max: 60}, series: [{id: "d", color: "#1769a0", type: "bar"}]}), table = ctx.bottom.table({columns: ["Səhnə", "Görünüş", "Cüt", "ΔE adi", "ΔE simulyasiya", "Nəticə"], max: 30}); table.load(sv.rows); chart.guides([{y: M.SEEN, color: "#c2452d"}]);
        function refresh() {
            const e = one(), [a, b] = st.pick, bad = M.ALL.filter(k => rep.kinds[k].bad.length); read.set("el", `${e.name}: ${M.COLOR_NAMES[cur()[a].color].toLowerCase()}${cur()[a].cue !== "none" ? `, ${M.CUES[cur()[a].cue].toLowerCase()}` : ""}`); read.set("con", `${fmt(ratio(e), 1)} : 1`); read.set("moves", String(rep.moves)); read.set("lost", String(rep.kinds[st.kind].bad.length)); read.set("found", `${st.found.length} / ${M.FIND}`);
            read.set("pair", b ? (st.asked ? pairText() : `${el(a).name} və ${el(b).name}`) : "ikinci elementi seçin"); read.set("all", bad.length ? `ayrılmır: ${bad.map(k => M.NAMES[k].toLowerCase()).join(", ")}` : rep.weak.length ? `rənglər ayrılır, kontrastı zəif: ${rep.weak.map(q => el(q.id).name).join(", ")}` : "bəli, bütün görünüşlərdə");
            c.color.set(cur()[a].color); c.cue.set(cur()[a].cue); first.set(a); second.set(b ?? null); chart.set("d", M.ALL.map((k, i) => [i + 1, rep.kinds[k].min]));
        }
        refresh();
        return {
            save: () => ({scene: st.scene, kind: st.kind, curtain: st.curtain, state: st.state, found: st.found, rows: table.rows()}),
            /** «Sərgiyə göndər»: açıq səhnənin düzəldilmiş halı, idarəetmə hissələri olmadan. */
            picture() { const wide = {stage: {W: 1200, H: 720, time: 0}, kit}, P = createScene(wide, createUi(wide)), {w, h} = P.L.frame, k = 1600 / w, cv = offscreen(1600, h * k), g = cv.getContext("2d"); g.scale(k, k); P.art(g, st.scene, cur()); return cv; },
            reset() { Object.assign(st, START()); won.clear(); swing = 0; table.clear(); c.kind.set(st.kind); c.curtain.set(50); setScene("metro"); },
            destroy() { unfit(); },
        };
    },
};
