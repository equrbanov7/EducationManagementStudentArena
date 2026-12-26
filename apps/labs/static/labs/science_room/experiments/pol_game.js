// Beynəlxalq münasibətlər · Etimad oyunu. İki uydurma dövlət (Tuncar və Mərcanya) hər raundda əməkdaşlıq və ya xəyanət seçir.
// Üç rejim: duel (özünüz və ya strategiya ilə, gizli rəqibi tanımaq), strategiyalar turniri və populyasiyanın təkamülü.
// Küy (səhv anlaşılma) və gələcəyin kölgəsi (w) nəticəni dəyişir; matrisdə Neş tarazlığı işarələnir.
import * as M from "./pol_game_model.js";
import {SIDE, THEMES, cellAt, createScene} from "./pol_game_scene.js";

const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const IDS = M.STRATS.map(s => s.id), GAME_IDS = Object.keys(M.GAMES);
const BLURBS = {
    allc: "heç vaxt cavab vermir", alld: "heç vaxt güzəştə getmir", tft: "rəqibin son gedişini təkrarlayır", gtft: "xəyanəti üçdə bir ehtimalla bağışlayır",
    grim: "bir xəyanətdən sonra bağışlamır", pavlov: "yaxşı nəticədə qalır, pisdə dəyişir", rnd: "hər raund yarıbayarı seçir",
};
const defaults = () => ({mode: "duel", game: "pd", theme: "arms", eps: 0, w: 0.3, a: "me", b: "tft", marks: [], nash: {}, hseed: 7, guess: "allc", def: 0.2, duels: [], leagues: []});

export default {
    id: "pol_game",
    title: "Etimad oyunu",
    goal: "İki dövlətin təkrarlanan oyununda etimadın necə yarandığını və dağıldığını araşdırın: Neş tarazlığını tapın, rəqibin strategiyasını tanıyın, küyün və gələcəyin kölgəsinin təsirini ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "nash", text: "Üç oyunun hər birində (məhbus dilemması, maral ovu, toyuq oyunu) matrisdə bütün Neş tarazlıqlarını işarələyib yoxlayın"},
        {id: "detect", text: "Gizli rəqiblə özünüz ən azı 8 raund oynayın və onun strategiyasını düzgün tanıyın"},
        {id: "shadow", text: "Məhbus dilemmasında (küysüz) w-nin elə ən kiçik qiymətini tapın ki, «gözə göz»ə qarşı xəyanət artıq sərfəli olmasın (+0,02 dəqiqliklə)"},
        {id: "noise", text: "Ən azı 5 % küy və w ≥ 0,9 şəraitində iki dueli jurnala yazın: «gözə göz» cütü ən azı 0,3 xal itirsin, «bağışlayan gözə göz» cütü 2,75-dən aşağı düşməsin"},
        {id: "tournament", text: "Eyni oyunda iki turnir keçirin: birini «həmişə xəyanət», o birini qarşılıq verən strategiya (gözə göz, bağışlayan, kinli, uddun — qal) udsun"},
        {id: "evolution", text: "Xəyanətkarların başlanğıc payı ən azı 50 % olan populyasiyada 60 nəsildən sonra əməkdaşlığın payını 90 %-ə çatdırın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults();
        if (saved) {
            st.mode = pick(saved.mode, ["duel", "league", "evo"], "duel"); st.game = pick(saved.game, GAME_IDS, "pd"); st.theme = pick(saved.theme, Object.keys(THEMES), "arms");
            st.eps = num(saved.eps, 0, M.EPS_MAX, 0); st.w = num(saved.w, 0, M.W_MAX, 0.3); st.a = pick(saved.a, ["me", ...IDS], "me"); st.b = pick(saved.b, ["hidden", ...IDS], "tft");
            st.marks = (Array.isArray(saved.marks) ? saved.marks : []).filter(s => [0, 1, 2, 3].includes(s)); for (const g of GAME_IDS) if (saved.nash?.[g] === true) st.nash[g] = true;
            st.hseed = Math.round(num(saved.hseed, 1, 1e6, 7)); st.guess = pick(saved.guess, M.HIDDEN, "allc"); st.def = num(saved.def, 0.1, 0.9, 0.2);
            const rows = (a, keys) => (Array.isArray(a) ? a.filter(r => r && GAME_IDS.includes(r.game) && keys.every(k => Number.isFinite(r[k]))).slice(-30) : []);
            st.duels = rows(saved.duels, ["eps", "w", "ua", "ub"]).filter(r => IDS.includes(r.a) && IDS.includes(r.b)); st.leagues = rows(saved.leagues, ["eps", "w"]).filter(r => IDS.includes(r.winner));
        }
        const game = () => M.GAMES[st.game], opts = () => ({game: game(), eps: st.eps, w: st.w}), name = id => (id === "me" ? "Siz" : id === "hidden" ? "Gizli rəqib" : M.strat(id).name);
        const hiddenId = () => M.hiddenOf(st.hseed);
        let match, matchN = 0;
        const view = {anim: null, league: null, heat: null, grow: 0, trail: null, play: 0, trust: 0.5, moodA: 0.5, moodB: 0.5};
        const parts = fx.createParticles({z: 40}); stage.add(parts);
        function newMatch(quiet) {
            match = M.createMatch({a: st.a === "me" ? "tft" : st.a, b: st.b === "hidden" ? hiddenId() : st.b, game: game(), eps: st.b === "hidden" ? 0 : st.eps, seed: 100 + 17 * (++matchN) + st.hseed});
            view.anim = null; if (!quiet) { sync(); ctx.changed(); }
        }
        newMatch(true);

        // ── duel ──────────────────────────────────────────────────
        function round(manual, count = 1) {
            if (st.mode !== "duel") setMode("duel");
            if (st.a === "me" && typeof manual !== "boolean") { ctx.toast("Siz özünüz oynayırsınız: «Əməkdaşlıq» və ya «Xəyanət» seçin.", {}); return; }
            if (st.a !== "me" && typeof manual === "boolean") { ctx.toast("Əl ilə oynamaq üçün «Tuncar» sətrində «Siz» seçin.", {}); return; }
            ctx.hint(""); let row;
            for (let i = 0; i < count; i++) row = M.step(match, st.a === "me" ? manual : undefined);
            view.anim = {t: 0, row, done: false}; ctx.sound?.play("whoosh", {volume: 0.3}); sync(); ctx.changed();
        }
        function landed(row) {
            const good = row.ca && row.cb; ctx.sound?.play(good ? "clink" : row.ca || row.cb ? "thud" : "hit", {volume: 0.45});
            parts.emit({x: 400, y: 150, count: good ? 16 : 22, speed: good ? 110 : 190, spread: 6.28, life: 0.9, size: good ? 4 : 5, color: good ? "#8fe3ae" : "#ff8f6b", kind: good ? "dot" : "spark"});
            if (!good) stage.shake(row.ca || row.cb ? 3 : 6, 0.3);
            ctx.announce(`Raund ${row.n}: ${SIDE.a.name} ${row.ca ? "əməkdaşlıq etdi" : "xəyanət etdi"}, ${SIDE.b.name} ${row.cb ? "əməkdaşlıq etdi" : "xəyanət etdi"}. Xal ${row.ua} : ${row.ub}`);
        }
        function logDuel() {
            if (st.a === "me" || st.b === "hidden") { ctx.toast("Jurnala iki strategiyanın dueli yazılır: hər iki tərəf üçün strategiya seçin.", {kind: "warn"}); return; }
            const r = M.exact(M.strat(st.a), M.strat(st.b), opts()), row = {game: st.game, eps: st.eps, w: st.w, a: st.a, b: st.b, ua: r.a, ub: r.b, coop: (r.coopA + r.coopB) / 2};
            st.duels.push(row); if (st.duels.length > 30) st.duels.shift(); addDuel(row); ctx.sound?.play("click");
            if (M.noiseShown(st.duels)) ctx.complete?.("noise");
            ctx.changed();
        }
        function guess() {
            if (st.b !== "hidden" || st.a !== "me") { ctx.toast("Əvvəlcə «Tuncar: Siz» və «Mərcanya: Gizli rəqib» seçin.", {kind: "warn"}); return; }
            if (match.hist.length < 8) { ctx.toast(`Ən azı 8 raund oynayın (hələ ${match.hist.length}). Bir dəfə xəyanət edib cavabına baxmaq faydalıdır.`, {kind: "warn"}); return; }
            if (st.guess === hiddenId()) { ctx.complete?.("detect"); ctx.sound?.play("ding"); ctx.toast(`Düzdür: rəqib «${M.strat(st.guess).name}» oynayırdı.`, {kind: "ok"}); }
            else { ctx.sound?.play("error", {volume: 0.5}); ctx.toast("Səhv təxmin. Rəqib dəyişdi — yenidən sınayın.", {kind: "warn"}); }
            st.hseed += 1; newMatch();
        }
        function checkShadow() {
            const tt = M.exact(M.strat("tft"), M.strat("tft"), opts()).a, dt = M.exact(M.strat("alld"), M.strat("tft"), opts()).a;
            if (M.shadowFound(st.game, st.eps, st.w)) { ctx.complete?.("shadow"); ctx.sound?.play("ding"); ctx.toast(`Hədd tapıldı: w = ${fmt(st.w, 2)}. Düstur: (T − R) / (T − P).`, {kind: "ok"}); return; }
            if (st.game !== "pd" || st.eps > 0) { ctx.toast("Hədd məhbus dilemmasında və küysüz (0 %) yoxlanılır.", {kind: "warn"}); return; }
            ctx.toast(dt > tt + 1e-9 ? `«Gözə göz»ə qarşı xəyanət ${fmt(dt, 2)}, əməkdaşlıq ${fmt(tt, 2)} verir: xəyanət hələ sərfəlidir, w-ni artırın.` : `Xəyanət (${fmt(dt, 2)}) artıq sərfəli deyil, amma hədd daha kiçikdir: w-ni azaldın.`, {});
        }
        // ── Neş ───────────────────────────────────────────────────
        stage.add({z: 5, cursor: "pointer", hit: p => cellAt(p) >= 0, onClick(p) { const s = cellAt(p); st.marks = st.marks.includes(s) ? st.marks.filter(x => x !== s) : [...st.marks, s]; ctx.sound?.play("tick"); ctx.hint(""); sync(); ctx.changed(); }});
        function checkNash() {
            if (!st.marks.length) { ctx.toast("Matrisdə tarazlıq saydığınız xanalara basın.", {kind: "warn"}); return; }
            if (!M.nashRight(game(), st.marks)) { ctx.sound?.play("error", {volume: 0.5}); ctx.toast("Hələ düz deyil. Tarazlıqda heç bir tərəf təkbaşına gedişini dəyişməklə daha çox qazana bilmir.", {kind: "warn"}); return; }
            st.nash[st.game] = true; ctx.sound?.play("pop"); const left = GAME_IDS.filter(g => !st.nash[g]).map(g => M.GAMES[g].name);
            if (!left.length) { ctx.complete?.("nash"); ctx.sound?.play("ding"); }
            ctx.toast(left.length ? `Düzdür. Qaldı: ${left.join(", ")}.` : "Üç oyunun hamısında tarazlıqlar tapıldı.", {kind: "ok"}); sync(); ctx.changed();
        }
        // ── turnir və təkamül ─────────────────────────────────────
        function runLeague() {
            if (st.mode !== "league") setMode("league");
            view.league = M.tournament(opts()); view.heat = M.payoffMatrix(opts()).A; view.grow = 0; stage.tween(view, {grow: 1}, 0.9);
            const win = view.league[0], row = {game: st.game, eps: st.eps, w: st.w, winner: win.id, score: win.score};
            st.leagues.push(row); if (st.leagues.length > 30) st.leagues.shift(); addLeague(row); ctx.sound?.play("whoosh", {volume: 0.4});
            if (M.bothWinners(st.leagues)) { ctx.complete?.("tournament"); ctx.sound?.play("ding"); }
            ctx.announce(`Turnirin qalibi: ${M.strat(win.id).name}`); sync(); ctx.changed();
        }
        function runEvo() {
            if (st.mode !== "evo") setMode("evo");
            view.trail = M.evolve(M.startShares(st.def), opts()); view.play = 0; ctx.sound?.play("whoosh", {volume: 0.4});
            stage.tween(view, {play: M.GENS}, 3.2, fx.ease.inOutQuad || fx.ease.outCubic).then(() => {
                if (!view.trail) return;
                const end = view.trail[view.trail.length - 1], won = M.evolutionWon(st.def, view.trail);
                if (won) { ctx.complete?.("evolution"); ctx.sound?.play("ding"); } else ctx.sound?.play("pop");
                table.add(["Təkamül", game().name, fmt(st.w, 2), fmt(100 * st.eps, 0), `Xəyanətkar ${fmt(100 * st.def, 0)} % → əməkdaşlıq ${fmt(100 * end.coop, 0)} %`]);
                ctx.announce(`60 nəsildən sonra əməkdaşlıq ${Math.round(100 * end.coop)} faiz`);
            });
            M.STRATS.forEach((s, k) => c2.set(s.id, view.trail.map(r => [r.gen, 100 * r.shares[k]]))); ctx.changed();
        }
        function setMode(m) { st.mode = m; modeC.set(m); sync(); ctx.changed(); }
        function setGame(g) { st.game = g; st.marks = []; view.league = null; view.heat = null; view.trail = null; newMatch(); }

        stage.on("update", dt => {
            const a = view.anim;
            if (a) { a.t += dt * 2.4; if (a.t >= 1 && !a.done) { a.done = true; landed(a.row); } if (a.t > 2.6) view.anim = null; }
            const h = match.hist.slice(-8), k = Math.min(1, dt * 4), share = f => (h.length ? h.filter(f).length / h.length : 0.5);
            view.moodA += (share(r => r.ca) - view.moodA) * k; view.moodB += (share(r => r.cb) - view.moodB) * k; view.trust += ((share(r => r.ca) + share(r => r.cb)) / 2 - view.trust) * k;
        });
        stage.on("background", g => {
            const shown = view.anim && !view.anim.done ? match.hist.slice(0, -1) : match.hist, score = shown.reduce((s, r) => [s[0] + r.ua, s[1] + r.ub], [0, 0]);
            const exp = st.a !== "me" && st.b !== "hidden" ? M.exact(M.strat(st.a), M.strat(st.b), opts()) : null;
            V.draw(g, {...view, mode: st.mode, game: game(), theme: st.theme, marks: st.marks, lastState: shown.length ? shown[shown.length - 1].s : -1, hist: shown, score, avg: shown.length ? [score[0] / shown.length, score[1] / shown.length] : [0, 0], exp,
                nameA: `${SIDE.a.name}: ${name(st.a)}`, nameB: `${SIDE.b.name}: ${name(st.b)}`, blurbs: BLURBS, hidden: st.b === "hidden"}, stage.time);
        });

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "n", label: "Raund", color: "#1f4f7a"}, {id: "score", label: "Xal", color: "#1f4f7a"}, {id: "ua", label: `${SIDE.a.name}: orta qazanc`, digits: 2, color: SIDE.a.color}, {id: "ub", label: `${SIDE.b.name}: orta qazanc`, digits: 2, color: SIDE.b.color},
            {id: "coop", label: "Əməkdaşlıq payı", color: "#4fae7a"}, {id: "len", label: "Gözlənilən raund sayı", digits: 1, color: "#8d7bc9"}, {id: "nash", label: "Neş: tapılan oyunlar", color: "#e0a23a"}, {id: "last", label: "Son raund", color: "#1f4f7a"},
        ]);
        const world = ctx.side.section("Oyun");
        const modeC = world.chips({label: "Rejim", value: st.mode, options: [{value: "duel", label: "Duel"}, {value: "league", label: "Turnir"}, {value: "evo", label: "Təkamül"}], onChange: setMode});
        const gameC = world.chips({label: "Qazanc matrisi", value: st.game, options: GAME_IDS.map(g => ({value: g, label: M.GAMES[g].name})), onChange: setGame});
        const themeC = world.chips({label: "Mövzu", value: st.theme, options: Object.entries(THEMES).map(([value, t]) => ({value, label: t.name})), onChange: v => { st.theme = v; sync(); ctx.changed(); }});
        const wS = world.slider({label: "Gələcəyin kölgəsi, w", min: 0, max: M.W_MAX, step: 0.01, value: st.w, digits: 2, onInput: v => { st.w = v; sync(); }, onChange: () => ctx.changed()});
        const epsS = world.slider({label: "Küy (səhv anlaşılma)", min: 0, max: M.EPS_MAX, step: 0.01, value: st.eps, format: v => `${fmt(100 * v, 0)} %`, onInput: v => { st.eps = v; match.eps = st.b === "hidden" ? 0 : v; sync(); }, onChange: () => ctx.changed()});
        world.button({label: "Tarazlığı yoxla", onClick: checkNash});
        const duel = ctx.side.section("Duel"), sOpts = M.STRATS.map(s => ({value: s.id, label: s.short, color: s.color, title: s.name}));
        const aC = duel.chips({label: SIDE.a.name, value: st.a, options: [{value: "me", label: "Siz"}, ...sOpts], onChange: v => { st.a = v; newMatch(); }});
        const bC = duel.chips({label: SIDE.b.name, value: st.b, options: [...sOpts, {value: "hidden", label: "Gizli rəqib"}], onChange: v => { st.b = v; newMatch(); }});
        const r1 = duel.row(), coopB = r1.button({label: "Əməkdaşlıq", kind: "primary", onClick: () => round(true)}), defB = r1.button({label: "Xəyanət", onClick: () => round(false)});
        const r2 = duel.row(), oneB = r2.button({label: "Raund", onClick: () => round()}), tenB = r2.button({label: "10 raund", onClick: () => round(undefined, 10)});
        const r3 = duel.row(); r3.button({label: "Yeni oyun", onClick: () => newMatch()}); r3.button({label: "Jurnala yaz", onClick: logDuel});
        duel.button({label: "Həddi yoxla (w)", onClick: checkShadow});
        const guessC = duel.chips({label: "Gizli rəqib kimdir?", value: st.guess, options: M.HIDDEN.map(id => ({value: id, label: M.strat(id).short})), onChange: v => { st.guess = v; ctx.changed(); }});
        duel.button({label: "Təxmini yoxla", onClick: guess});
        const pop = ctx.side.section("Turnir və təkamül");
        pop.button({label: "Turniri keçir", kind: "primary", onClick: runLeague});
        const defS = pop.slider({label: "Xəyanətkarların başlanğıc payı", min: 0.1, max: 0.9, step: 0.05, value: st.def, format: v => `${fmt(100 * v, 0)} %`, onInput: v => { st.def = v; }, onChange: () => ctx.changed()});
        pop.button({label: "Təkamülü başlat", onClick: runEvo});
        ctx.side.section("Necə işləyir").note("Hər raundda tərəflər eyni vaxtda seçir; xanadakı birinci rəqəm Tuncarın, ikincisi Mərcanyanın qazancıdır. Oyun hər raunddan sonra w ehtimalı ilə davam edir, yəni orta hesabla 1 / (1 − w) raund çəkir. Küy niyyəti əksinə çevirir: əməkdaşlıq xəyanət kimi görünə bilər. Turnirdə hər strategiya hamı ilə (özünün əkizi ilə də) oynayır; təkamüldə orta qazancı yüksək olan strategiyanın payı böyüyür. Gözlənilən qazanc dəqiq hesablanır, addım-addım oyun isə təsadüfidir. Ölkələr və rəqəmlər şərtidir.");

        const c1 = ctx.bottom.chart({title: "Duel: toplanan xal", x: {label: "raund", min: 0}, y: {label: "xal", min: 0}, series: [{id: "a", color: SIDE.a.color}, {id: "b", color: SIDE.b.color}]});
        const c2 = ctx.bottom.chart({title: "Təkamül: strategiyaların payı, %", x: {label: "nəsil", min: 0, max: M.GENS}, y: {label: "%", min: 0, max: 100}, series: M.STRATS.map(s => ({id: s.id, color: s.color}))});
        const table = ctx.bottom.table({columns: ["Sınaq", "Oyun", "w", "Küy, %", "Nəticə"], empty: "Jurnal boşdur: dueli jurnala yazın, turnir keçirin və ya təkamülü başladın."});
        const addDuel = r => table.add(["Duel", M.GAMES[r.game].name, fmt(r.w, 2), fmt(100 * r.eps, 0), `${M.strat(r.a).short} ${fmt(r.ua, 2)} : ${fmt(r.ub, 2)} ${M.strat(r.b).short}`]);
        const addLeague = r => table.add(["Turnir", M.GAMES[r.game].name, fmt(r.w, 2), fmt(100 * r.eps, 0), `Qalib: ${M.strat(r.winner).name}${Number.isFinite(r.score) ? ` (${fmt(r.score, 2)})` : ""}`]);
        function sync() {
            const h = match.hist, av = M.average(match), last = h[h.length - 1], th = THEMES[st.theme];
            read.set("n", String(h.length)); read.set("score", `${match.score[0]} : ${match.score[1]}`); read.set("ua", h.length ? av[0] : "—"); read.set("ub", h.length ? av[1] : "—");
            read.set("coop", h.length ? `${fmt((100 * h.reduce((s, r) => s + (r.ca ? 1 : 0) + (r.cb ? 1 : 0), 0)) / (2 * h.length), 0)} %` : "—"); read.set("len", 1 / (1 - st.w));
            read.set("nash", `${GAME_IDS.filter(g => st.nash[g]).length} / ${GAME_IDS.length}`); read.set("last", last ? `${last.ca ? th.c : th.d} · ${last.cb ? th.c : th.d}` : "—");
            modeC.set(st.mode); gameC.set(st.game); themeC.set(st.theme); aC.set(st.a); bC.set(st.b); guessC.set(st.guess); wS.set(st.w); epsS.set(st.eps); defS.set(st.def);
            coopB.setLabel(th.c); defB.setLabel(th.d); coopB.disable(st.a !== "me"); defB.disable(st.a !== "me"); oneB.disable(st.a === "me"); tenB.disable(st.a === "me");
            let sa = 0, sb = 0; c1.set("a", [[0, 0], ...h.map(r => [r.n, (sa += r.ua)])]); c1.set("b", [[0, 0], ...h.map(r => [r.n, (sb += r.ub)])]);
        }
        st.duels.forEach(addDuel); st.leagues.forEach(addLeague); sync();
        if (!saved) ctx.hint("Yan paneldə gediş seçin: «Tərksilah» (əməkdaşlıq) və ya «Silahlan» (xəyanət). Rəqib «gözə göz» oynayır.");
        return {
            save: () => ({mode: st.mode, game: st.game, theme: st.theme, eps: st.eps, w: st.w, a: st.a, b: st.b, marks: st.marks, nash: st.nash, hseed: st.hseed, guess: st.guess, def: st.def, duels: st.duels, leagues: st.leagues}),
            reset() { Object.assign(st, defaults()); Object.assign(view, {anim: null, league: null, heat: null, grow: 0, trail: null, play: 0}); matchN = 0; parts.clear(); table.clear(); c2.clear(); newMatch(true); sync(); },
            destroy() { parts.clear(); },
        };
    },
};
