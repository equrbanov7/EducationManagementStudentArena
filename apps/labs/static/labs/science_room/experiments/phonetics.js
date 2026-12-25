// Dilçilik · Saitlərin səsi. Danışan başın kəsiyində dili və dodaqları sürüşdürün: ağız boşluğunun
// rezonansları (formantlar) dəyişir və sait dərhal eşidilir, xəritədə və spektrdə görünür.
// Rejimlər: danışıq, saiti tapmaq, dinləmə sınağı, ahəng qanunu. Səssiz də tam işləyir.
import * as M from "./phonetics_model.js";
import {createHead, fromTongue, lipHandle, tongueHandle} from "./phonetics_head.js";
import {CARD, GUESS, KEYS, MAP, TABS, X, createView, fromMap, toMap} from "./phonetics_view.js";
import {buildVoice} from "./phonetics_voice.js";

const MODES = [["speak", "Danışıq"], ["find", "Saiti tap"], ["listen", "Dinlə"], ["word", "Ahəng"]];
const WORDS = ["qardaş", "kitab", "gözəllik", "telefon", "ayrılıq", "insan"], BTN = {x: 22, y: 542, w: 124, h: 42};
const DEF = {mode: "speak", h: 0.45, b: 0.5, r: 0, voice: "male", f0: 120, talk: false};
const fresh = () => ({corners: [], finds: 0, target: "ü", streak: 0, yes: [], no: [], tried: [], word: "qardaş", log: []});
const HELLO = {speak: "«Səsləndir» basın və dili tutub sürüşdürün.", find: "Hədəf saiti dillə və dodaqlarla qurun, sonra səsləndirin.", listen: "Səsi dinləyin və ya spektri oxuyun: hansı saitdir?", word: "Söz ahəng qanununa uyurmu? Hökmü siz verin."};

export default {
    id: "phonetics",
    title: "Saitlərin səsi",
    goal: "Dili və dodaqları hərəkət etdirib saitləri özünüz yaradın, formantlarını ölçün və ahəng qanununu yoxlayın.",
    tasks: [
        {id: "corners", text: "Dili özünüz sürüşdürüb üç künc saiti səsləndirin: i, a, u (hər birini bir saniyə saxlayın)"},
        {id: "rounding", text: "Dili tərpətmədən yalnız dodaqları dəyişin: iki ölçmə yazın, F2 ən azı 300 Hs azalsın"},
        {id: "length", text: "Eyni dil və dodaq vəziyyətini kişi və uşaq səsi ilə yazın, formantları müqayisə edin"},
        {id: "find", text: "«Saiti tap» rejimində üç hədəf saiti qurub səsləndirin"},
        {id: "harmony", text: "Ahəng qanununa uyan 2 və pozan 2 söz haqqında düzgün hökm verin"},
        {id: "listen", text: "«Dinlə» rejimində ardıcıl 5 saiti düzgün tanıyın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fx} = kit, fmt = kit.fmt, W = stage.W, H = stage.H, D = createHead(kit), V = createView(kit, D.text);
        const st = {...DEF, ...fresh(), ...restore(ctx.saved)}, done = new Set(), sparks = stage.add(fx.createParticles({z: 60}));
        let to = null, hot = "", snd = null, sndKey = "", retry = 0, hold = 0, holdV = "", manual = false, amp = 0, trail = [], paused = false, quiz = null, say = null, known = false, verdict = "", good = false, mouth = {x: 170, y: 460};

        function restore(s) {
            if (!s || typeof s !== "object") return {};
            const o = {}, n = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d), words = a => (Array.isArray(a) ? a.filter(w => typeof w === "string" && M.harmony(w).ok !== null).slice(0, 20) : []);
            if (MODES.some(m => m[0] === s.mode)) o.mode = s.mode; if (typeof s.voice === "string" && Object.hasOwn(M.VOICES, s.voice)) o.voice = s.voice;
            for (const [k, a, b] of [["h", 0, 1], ["b", 0, 1], ["r", 0, 1], ["f0", 70, 400]]) o[k] = n(s[k], a, b, DEF[k]);
            o.finds = Math.floor(n(s.finds, 0, 99, 0)); if (M.ORDER.includes(s.target)) o.target = s.target;
            if (Array.isArray(s.corners)) o.corners = ["i", "a", "u"].filter(v => s.corners.includes(v));
            o.tried = words(s.tried); o.yes = words(s.yes).filter(w => M.harmony(w).ok === true); o.no = words(s.no).filter(w => M.harmony(w).ok === false); if (typeof s.word === "string" && M.harmony(s.word).ok !== null) o.word = M.harmony(s.word).w;
            if (Array.isArray(s.log)) o.log = s.log.filter(q => q && typeof q === "object" && Object.hasOwn(M.VOICES, String(q.voice)) && [q.h, q.b, q.r, q.F1, q.F2].every(Number.isFinite)).slice(-50).map(q => ({voice: q.voice, h: q.h, b: q.b, r: q.r, F1: q.F1, F2: q.F2}));
            return o;
        }
        const is = m => st.mode === m, pose = () => ({h: st.h, b: st.b, r: st.r});
        /** Hazırda səslənən formantlar (sınaqda — gizli saitinki). */
        const sounding = () => (is("listen") ? M.formants(quiz ? M.pose(quiz.v) : {h: 0.5, b: 0.5, r: 0}, st.voice) : M.formants(pose(), st.voice));
        const voiced = () => !paused && (is("listen") ? !!quiz && quiz.t > 0 : is("word") ? !!say : st.talk);
        function audio(dt) {
            const on = voiced(), F = sounding(), key = [st.f0, ...F].map(v => v.toFixed(0)).join();
            if (!on) { if (snd) { snd.stop(); snd = null; } return; }
            if (snd && !snd.active) snd = null;
            if (!snd && (retry -= dt) <= 0) { retry = 0.4; const h = ctx.sound?.custom?.((ac, out) => buildVoice(ac, out, st.f0, F), {volume: 0.55}); if (h?.active) { snd = h; sndKey = key; } }
            if (snd && key !== sndKey) { sndKey = key; snd.parts?.tune?.(st.f0, F); }
        }
        function hush() { snd?.stop(); snd = null; retry = 0; }
        function win(id, msg) { if (done.has(id)) return false; done.add(id); ctx.sound?.play("ding"); ctx.hint(msg); ctx.complete?.(id); sparks.emit({x: mouth.x, y: mouth.y, count: 26, kind: "spark", spread: 6.283, speed: 260, life: 0.8, size: 4, color: "#ffe08a", drag: 1.5}); return true; }

        // ── hərəkətlər ─────────────────────────────────────────────────
        function set(q, by) { Object.assign(st, q); manual = by; if (by) to = null; hold = 0; syncPose(); }
        function go(v) { to = M.pose(v); manual = false; hold = 0; }
        function talk(v = !st.talk) { st.talk = v; talkB.setLabel(v ? "Səsi dayandır" : "Səsləndir"); hold = 0; if (!v) hush(); if (v && is("speak") && !st.log.length) ctx.hint("Dili və dodaqları sürüşdürün: nöqtə sait xəritəsində gəzir."); }
        function setMode(m) { st.mode = m; hush(); talk(false); quiz = null; say = null; known = false; verdict = ""; hold = 0; trail = []; if (m === "listen") ask(); sync(); ctx.hint(HELLO[m]); ctx.sound?.play("tick", {volume: 0.4}); ctx.changed(); }
        function log() {
            const F = M.formants(pose(), st.voice), n = M.nearest(F, st.voice), e = {voice: st.voice, h: st.h, b: st.b, r: st.r, F1: F[0], F2: F[1]}; st.log.push(e); if (st.log.length > 50) st.log.shift();
            table.add([n.ok ? n.v : "—", M.VOICES[st.voice].name, fmt(st.f0, 0), fmt(F[0], 0), fmt(F[1], 0), fmt(st.h, 2), fmt(st.b, 2), fmt(st.r, 2)]);
            const near = (a, b, k) => k.every(i => Math.abs(a[i] - b[i]) <= 0.021), L = st.log.slice(0, -1);
            const a = L.find(q => q.voice === e.voice && near(q, e, ["h", "b"]) && Math.abs(q.r - e.r) > 0.3 && Math.abs(q.F2 - e.F2) >= 300), b = L.find(q => near(q, e, ["h", "b", "r"]) && q.voice !== e.voice && [q.voice, e.voice].every(v => v !== "female"));
            if (a) win("rounding", `Dodaqlanma F2-ni ${fmt(Math.abs(a.F2 - e.F2), 0)} Hs dəyişdi, F1 demək olar yerindədir.`);
            if (b) win("length", `Formantların nisbəti ${fmt(Math.max(b.F1, e.F1) / Math.min(b.F1, e.F1), 2)} = 17,5 / 12,1: qısa boru daha yuxarı səslənir.`);
            ctx.sound?.play("pop", {volume: 0.4}); ctx.changed();
        }
        // dinləmə
        function ask() { let v; do v = M.ORDER[Math.floor(Math.random() * 9)]; while (v === quiz?.v); quiz = {v, t: 1.5, wait: 0, good: "", bad: ""}; }
        function answer(v) {
            if (!quiz || quiz.wait > 0) return; const ok = v === quiz.v; quiz.good = quiz.v; quiz.bad = ok ? "" : v; quiz.wait = ok ? 1.1 : 2.4; if (!ok) quiz.t = Math.max(quiz.t, 1); st.streak = ok ? st.streak + 1 : 0; ctx.announce(ok ? "Düzdür" : `Səhvdir, «${quiz.v}» idi`); ctx.sound?.play(ok ? "pop" : "error", {volume: 0.4}); if (st.streak >= 5) win("listen", "Ardıcıl beş sait! Qulağınız F1 və F2-ni ayırır."); ctx.changed();
        }
        // ahəng
        function setWord(w) { const r = M.harmony(w); if (r.error) { inp.message(r.error === "short" ? "Ən azı iki saiti olan söz yazın." : "Yalnız Azərbaycan hərfləri ilə bir söz yazın.", "error"); return; } st.word = r.w; known = false; say = null; verdict = "Uyur, yoxsa pozur?"; good = false; inp.set(r.w); inp.message(""); ctx.changed(); }
        function guess(yes) {
            const r = M.harmony(st.word); if (known || r.ok === null) { ctx.hint("Yeni söz yazın və ya seçin."); return; } known = true; const right = yes === r.ok, list = r.ok ? st.yes : st.no, seen = st.tried.includes(r.w); good = right; if (!seen) st.tried.push(r.w); if (right && !seen) list.push(r.w); if (st.tried.length > 20) st.tried.shift();
            verdict = `${right ? "Düzdür" : "Səhvdir"}: ${r.ok ? (r.back ? "bütün saitlər qalındır" : "bütün saitlər incədir") : "qalın və incə saitlər qarışıb"}${seen ? " (bu söz artıq sayılıb)" : ""}`; ctx.announce(verdict); ctx.sound?.play(right ? "pop" : "error", {volume: 0.4});
            say = {i: -1, t: 0, idx: [...r.w].map((c, i) => (M.VOWELS[c] ? i : -1)).filter(i => i >= 0)}; if (st.yes.length >= 2 && st.no.length >= 2) win("harmony", "Uyan sözlərin çoxu öz sözlərimizdir, pozanlar isə əsasən alınma sözlərdir."); ctx.changed();
        }

        // ── səhnə ──────────────────────────────────────────────────────
        const near = () => M.nearest(M.formants(pose(), st.voice), st.voice);
        stage.on("background", g => {
            const F = sounding(), hidden = is("listen") && !(quiz?.wait > 0), q = is("listen") ? (hidden ? {h: 0.5, b: 0.5, r: 0} : M.pose(quiz.v)) : pose(), n = near();
            D.wall(g, W, H); D.mic(g, mouth, voiced(), stage.time, st.f0); ({mouth} = D.head(g, q, {voice: voiced(), time: stage.time})); D.labels(g, q); D.glottis(g, voiced(), stage.time, st.f0);
            if (is("speak") || is("find")) { D.grip(g, tongueHandle(q), hot === "tongue", stage.time, "tongue"); D.grip(g, lipHandle(q), hot === "lip", stage.time + 1, "lip"); }
            V.tabs(g, MODES, st.mode, hot);
            if (is("word")) { V.harmony(g, {res: M.harmony(st.word), known, verdict, good, say: say ? say.idx[say.i] : -1, score: [Math.min(2, st.yes.length), Math.min(2, st.no.length)], hot}); return; }
            V.button(g, BTN, is("listen") ? "Yenidən" : st.talk ? "Dayandır" : "Səsləndir", st.talk, hot === "talk");
            V.map(g, {F: M.formants(q, st.voice), voice: st.voice, letters: is("find") ? "corners" : "all", point: !hidden, near: is("speak") && n.ok ? n.v : "", hold: hold / 1, trail});
            V.spectrum(g, F, st.f0, amp, true);
            if (is("speak")) V.info(g, n.v, n.ok); else if (is("find")) V.find(g, st.target, Math.min(3, st.finds), F);
            else V.quiz(g, {msg: quiz?.wait > 0 ? (quiz.bad ? `Səhv: bu, «${quiz.v}» idi` : "Düzdür!") : "Hansı saiti eşitdiniz?", streak: Math.min(5, st.streak), good: quiz?.good, bad: quiz?.bad, hot});
        });
        const inR = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
        function what(p) {
            if (p.y > TABS.y - 2 && p.y < TABS.y + TABS.h + 4) { const i = Math.floor((p.x - X) / TABS.dx); if (i >= 0 && i < 4 && p.x - X - i * TABS.dx < TABS.w) return "tab:" + MODES[i][0]; }
            if (is("word")) { const r = GUESS.find(q => inR(p, q)); return r ? "guess:" + r.id : ""; }
            if (inR(p, BTN)) return "talk";
            if (is("listen")) { if (inR(p, CARD)) for (let i = 0; i < 9; i++) if (inR(p, KEYS(i))) return "key:" + M.ORDER[i]; return ""; }
            const t = tongueHandle(pose()), l = lipHandle(pose()); if (Math.hypot(p.x - l.x, p.y - l.y) < 24) return "lip"; if (Math.hypot(p.x - t.x, p.y - t.y) < 40) return "tongue";
            return is("speak") && inR(p, MAP) ? "map" : "";
        }
        stage.add({
            z: 30, get cursor() { return hot === "tongue" ? "grab" : hot === "lip" ? "ew-resize" : hot === "map" ? "crosshair" : "pointer"; },
            hit(p) { hot = what(p); return hot !== ""; },
            onPointerDown(p) {
                const k = what(p), t = tongueHandle(pose()), dx = p.x - t.x, dy = p.y - t.y, r0 = st.r, up = () => ctx.changed();
                if (k === "tongue") { trail = []; return {move(q) { hot = k; set(fromTongue({x: q.x - dx, y: q.y - dy}), true); trace(); }, up}; }
                if (k === "lip") { trail = []; return {move(q) { hot = k; set({r: M.clamp(r0 + (p.x - q.x) / 60)}, true); trace(); }, up}; }
                if (k === "map") { const v = M.ORDER.find(c => { const m = toMap(M.target(c, st.voice)); return Math.hypot((p.x - m.x) / 25, (p.y - m.y) / 17) < 1; }); if (v) go(v); const mv = q => { const F = fromMap(q); set(M.inverse(F[0], F[1], st.r, st.voice), false); to = null; trace(); }; if (!v) mv(p); let far = false; return {move(q) { if (far || Math.hypot(q.x - p.x, q.y - p.y) > 6) { far = true; mv(q); } }, up}; }
                return null;
            },
            onClick(p) { const k = what(p); if (k.startsWith("tab:")) setMode(k.slice(4)); else if (k === "talk") { if (is("listen")) { if (quiz) quiz.t = 1.5; } else talk(); } else if (k.startsWith("key:")) answer(k.slice(4)); else if (k.startsWith("guess:")) guess(k === "guess:yes"); },
        });
        function trace() { trail.push(M.formants(pose(), st.voice)); if (trail.length > 160) trail.shift(); }

        // ── panel ──────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([{id: "n", label: "Ən yaxın sait"}, {id: "f0", label: "Səsin tonu f₀", unit: "Hs", digits: 0}, {id: "F1", label: "F1", unit: "Hs", digits: 0, color: "#d9612c"}, {id: "F2", label: "F2", unit: "Hs", digits: 0, color: "#1b8fb0"}, {id: "F3", label: "F3", unit: "Hs", digits: 0}, {id: "L", label: "Səs yolunun uzunluğu", unit: "sm", digits: 1}]);
        const S = ctx.side.section("Rejim"), modeC = S.chips({options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: setMode}), r1 = S.row();
        const talkB = r1.button({label: "Səsləndir", kind: "primary", onClick: () => talk()}), logB = r1.button({label: "Jurnala yaz", onClick: log});
        const A = ctx.side.section("Dil və dodaqlar"), sl = {};
        for (const [k, label] of [["h", "Dilin hündürlüyü"], ["b", "Dilin arxalığı"], ["r", "Dodaqların dəyirmiləşməsi"]]) sl[k] = A.slider({label, min: 0, max: 1, step: 0.01, value: st[k], digits: 2, onInput: v => { set({[k]: v}, true); trace(); }, onChange: () => ctx.changed()});
        const pre = A.chips({label: "Hazır sait", options: M.ORDER.map(v => ({value: v, label: v})), value: "", onChange: v => { go(v); ctx.changed(); }});
        const B = ctx.side.section("Səs"), voC = B.chips({label: "Danışan", options: Object.entries(M.VOICES).map(([value, v]) => ({value, label: v.name})), value: st.voice, onChange: v => { st.voice = v; st.f0 = M.VOICES[v].f0; f0S.set(st.f0); trail = []; hold = 0; curves(); ctx.changed(); }}), f0S = B.slider({label: "Səsin tonu f₀", min: 70, max: 400, step: 1, value: st.f0, unit: "Hs", digits: 0, onInput: v => { st.f0 = v; }, onChange: () => ctx.changed()});
        const Q = ctx.side.section("Cavab"); Q.chips({label: "Hansı saitdir?", options: M.ORDER.map(v => ({value: v, label: v})), value: "", onChange: answer}); Q.button({label: "Yenidən dinlə", onClick: () => { if (quiz) quiz.t = 1.5; }});
        const P = ctx.side.section("Söz"), inp = P.input({label: "Söz yazın", value: st.word, maxLength: 24, mono: false, submitLabel: "Yaz", onSubmit: setWord}); P.chips({label: "Hazır sözlər", options: WORDS.map(w => ({value: w, label: w})), value: "", onChange: setWord}); const r2 = P.row(); r2.button({label: "Ahəngə uyur", onClick: () => guess(true)}); r2.button({label: "Ahəngi pozur", onClick: () => guess(false)});
        ctx.side.section("Necə işləyir").note("Səs telləri f₀ tonu və onun obertonlarını yaradır, ağız-udlaq boşluğu onları F1–F4 formantlarında gücləndirir. Dil qalxanda F1 azalır, dil arxaya gedəndə və ya dodaqlar dəyirmiləşəndə F2 azalır. Formantlar burada artikulyasiyanın sadə funksiyasıdır, saitlərin dəyərləri təxminidir və danışandan danışana dəyişir. Səs yolu qısalanda bütün formantlar eyni nisbətdə artır. Ahəng yoxlaması yalnız saitlərə baxır, sözün lüğətdə olub-olmadığını yoxlamır.");
        const ch = ctx.bottom.chart({title: "Formantlar dilin hündürlüyündən asılı olaraq", x: {label: "hündürlük", min: 0, max: 1}, y: {label: "Hs", min: 0, max: 3500}, series: [{id: "F1", color: "#d9612c", label: "F1"}, {id: "F2", color: "#1b8fb0", label: "F2"}, {id: "n", color: "#1f2937", label: "indi", type: "dots"}]});
        const cr = ctx.bottom.chart({title: "F2 dodaqlardan asılı olaraq", x: {label: "dəyirmiləşmə", min: 0, max: 1}, y: {label: "F2, Hs", min: 0, max: 3500}, series: [{id: "F2", color: "#1b8fb0", label: "F2"}, {id: "n", color: "#1f2937", label: "indi", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["Sait", "Səs", "f₀, Hs", "F1, Hs", "F2, Hs", "Hündürlük", "Arxalıq", "Dodaq"], empty: "Hələ ölçmə yoxdur. Dili qurub «Jurnala yaz» düyməsini basın."}); if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);
        const grid = Array.from({length: 21}, (_, i) => i / 20);
        function curves() { const f = q => M.formants({...pose(), ...q}, st.voice), F = f({}); ch.set("F1", grid.map(h => [h, f({h})[0]])); ch.set("F2", grid.map(h => [h, f({h})[1]])); ch.set("n", [[st.h, F[0]], [st.h, F[1]]]); cr.set("F2", grid.map(r => [r, f({r})[1]])); cr.set("n", [[st.r, F[1]]]); }
        function syncPose() { for (const k in sl) sl[k].set(st[k]); curves(); }
        function sync() { modeC.set(st.mode); voC.set(st.voice); f0S.set(st.f0); inp.set(st.word); A.host.hidden = is("listen") || is("word"); pre.el.hidden = !is("speak"); Q.host.hidden = !is("listen"); P.host.hidden = !is("word"); talkB.el.hidden = is("listen") || is("word"); logB.el.hidden = is("listen") || is("word"); syncPose(); }

        stage.on("update", dt => {
            audio(dt || 0.016); if (!dt) return; amp += ((voiced() ? 1 : 0) - amp) * Math.min(1, dt * 8);
            if (to) { const k = Math.min(1, dt * 9); let d = 0; for (const i of ["h", "b", "r"]) { d = Math.max(d, Math.abs(to[i] - st[i])); st[i] += (to[i] - st[i]) * k; } if (d < 0.004) { Object.assign(st, to); to = null; } syncPose(); }
            if (is("listen") && quiz) { quiz.t = Math.max(0, quiz.t - dt); if (quiz.wait > 0 && (quiz.wait -= dt) <= 0) ask(); }
            if (is("word") && say && (say.t -= dt) <= 0) { say.i++; if (say.i >= say.idx.length) say = null; else { say.t = 0.55; to = M.pose(st.word[say.idx[say.i]]); } }
            if (st.talk && manual && (is("speak") || is("find"))) {
                const F = M.formants(pose(), st.voice), v = is("find") ? st.target : near().v, fits = M.miss(F, v, st.voice) <= 0.1 && (M.VOWELS[v].round ? st.r > 0.6 : st.r < 0.4), want = is("find") || ("iau".includes(v) && !st.corners.includes(v));
                if (fits && want) { if (holdV !== v) hold = 0; holdV = v; hold += dt; } else hold = 0;
                if (hold >= 1) { hold = 0; ctx.sound?.play("pop", {volume: 0.4}); if (is("find")) { st.finds++; const rest = M.ORDER.filter(c => c !== v && !"iau".includes(c)); st.target = rest[Math.floor(Math.random() * rest.length)]; manual = false; if (st.finds >= 3) win("find", "Üç hədəf tapıldı: saiti dilin və dodaqların yeri yaradır."); else ctx.hint(`«${v}» alındı! Növbəti hədəf: «${st.target}».`); } else { st.corners.push(v); if (st.corners.length === 3) win("corners", "i, a, u sait üçbucağının künclərini qurur."); else ctx.hint(`«${v}» alındı. Qalan künclər: ${["i", "a", "u"].filter(c => !st.corners.includes(c)).join(", ")}.`); } ctx.changed(); }
            }
        });
        stage.on("overlay", () => { const hide = is("listen") && !(quiz?.wait > 0), F = sounding(), n = M.nearest(F, st.voice); read.set("n", hide ? "?" : n.ok ? `${n.v} (${M.features(n.v)[0]})` : "—"); read.set("f0", st.f0); F.slice(0, 3).forEach((f, i) => read.set("F" + (i + 1), f)); read.set("L", M.VOICES[st.voice].L); });
        if (is("listen")) ask(); if (is("word")) verdict = "Uyur, yoxsa pozur?"; sync(); ctx.hint(HELLO[st.mode]);

        return {
            save: () => ({...Object.fromEntries(["mode", "voice", "f0", "finds", "target", "corners", "tried", "yes", "no", "word"].map(k => [k, st[k]])), h: +st.h.toFixed(3), b: +st.b.toFixed(3), r: +st.r.toFixed(3), log: st.log.map(q => ({...q, F1: +q.F1.toFixed(1), F2: +q.F2.toFixed(1)})), rows: table.rows()}),
            reset() { hush(); Object.assign(st, DEF, fresh()); talkB.setLabel("Səsləndir"); done.clear(); to = null; quiz = null; say = null; known = false; verdict = ""; trail = []; hold = 0; table.clear(); sync(); ctx.hint(HELLO.speak); },
            onPause(p) { paused = !!p; if (p) hush(); },
            destroy() { hush(); st.talk = false; quiz = null; say = null; },
        };
    },
};
