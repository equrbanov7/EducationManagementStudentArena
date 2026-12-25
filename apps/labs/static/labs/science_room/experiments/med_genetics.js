// Tibb · İrsiyyət. Üç yer, bir sual: 1) istixanada noxudu tozlandırıb nəsli sayın; 2) məsləhətçinin masasında
// ailə vərəqindən genotipləri və daşıyıcılıq ehtimalını tapın; 3) adalarda allelin yüz nəsillik taleyini izləyin.
import * as M from "./med_genetics_model.js";
import {createDraw} from "./med_genetics_draw.js";
import {MAX_SEEDS, YIELDS, createGarden} from "./med_genetics_garden.js";
import {blank, createFamily} from "./med_genetics_family.js";
import {SIZES, createIslands} from "./med_genetics_islands.js";

const MODES = [["garden", "İstixana"], ["family", "Ailə"], ["islands", "Adalar"]];
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

function fresh() {
    return {
        mode: "garden",
        garden: {lab: "mono", mom: "Yy", dad: "Yy", secret: M.HIDDEN[1], hypo: "3:1", yield: 40, counts: [0, 0], tests: [], solved: ""},
        family: {file: "blood", seed: 1, guess: blank(), sel: 2, solved: false, sons: 3, case: 0, seen: [false, false, false, false], ans: [50, 25], done: false},
        islands: {N: 20, p0: 0.5, s: 0, m: 0, seed: 11, runs: []},
    };
}
/** Saxlanmış vəziyyət: hər sahə yoxlanır, pozulmuş sahə başlanğıc qiymətini alır. */
function restore(s) {
    const o = fresh(); if (!s || typeof s !== "object") return o;
    if (MODES.some(m => m[0] === s.mode)) o.mode = s.mode;
    const g = s.garden, G = o.garden;
    if (g && typeof g === "object" && M.LABS[g.lab]) {
        const L = M.LABS[g.lab]; G.lab = g.lab; G.mom = g.lab === "mystery" ? "?" : L.genos.includes(g.mom) ? g.mom : L.start[0]; G.dad = L.genos.includes(g.dad) ? g.dad : L.start[1];
        if (M.HIDDEN.includes(g.secret)) G.secret = g.secret;
        G.hypo = M.HYPOS[g.lab].some(h => h[0] === g.hypo) ? g.hypo : M.HYPOS[g.lab][0][0]; if (YIELDS.includes(g.yield)) G.yield = g.yield;
        G.counts = Array.from({length: L.classes}, (_, i) => Math.round(num(g.counts?.[i], 0, MAX_SEEDS, 0))); if (g.solved === G.secret && G.lab === "mystery") G.solved = g.solved;
        if (Array.isArray(g.tests)) G.tests = g.tests.filter(t => t && M.LABS[t.lab] && typeof t.x === "string" && typeof t.h === "string" && Number.isFinite(t.n)).slice(-40).map(t => ({lab: t.lab, x: t.x.slice(0, 8), h: t.h.slice(0, 8), n: t.n, ok: t.ok === true, reject: t.reject === true}));
    }
    const f = s.family, F = o.family;
    if (f && typeof f === "object") {
        if (f.file === "bayes") F.file = "bayes"; F.seed = Math.round(num(f.seed, 1, 1e6, 1));
        if (Array.isArray(f.guess)) F.guess = blank().map((q, i) => ({abo: M.ABO.includes(f.guess[i]?.abo) ? f.guess[i].abo : "", rh: M.RH.includes(f.guess[i]?.rh) ? f.guess[i].rh : ""}));
        F.sel = Math.round(num(f.sel, 0, 6, 2)); F.solved = f.solved === true; F.sons = Math.round(num(f.sons, 1, 4, 3)); F.case = Math.round(num(f.case, 0, 999, 0));
        if (Array.isArray(f.seen)) F.seen = F.seen.map((_, i) => f.seen[i] === true); if (Array.isArray(f.ans)) F.ans = [num(f.ans[0], 0, 100, 50), num(f.ans[1], 0, 50, 25)]; F.done = f.done === true;
    }
    const i = s.islands, I = o.islands;
    if (i && typeof i === "object") {
        if (SIZES.includes(i.N)) I.N = i.N; I.p0 = Math.round(num(i.p0, 0.05, 0.95, 0.5) * 20) / 20; I.s = Math.round(num(i.s, 0, 1, 0) * 20) / 20; I.m = Math.round(num(i.m, 0, 0.05, 0) * 200) / 200; I.seed = Math.round(num(i.seed, 1, 1e6, 11));
        if (Array.isArray(i.runs)) I.runs = i.runs.filter(r => r && [r.N, r.s, r.m, r.p0, r.t].every(Number.isFinite)).slice(-30).map(({N, s: q, m, p0, t}) => ({N, s: q, m, p0, t}));
    }
    return o;
}

export default {
    id: "med_genetics",
    title: "İrsiyyət: Mendeldən populyasiyaya",
    goal: "Əlamətlərin nəsildən-nəslə hansı ehtimalla keçdiyini sayın, fərziyyəni xi-kvadratla yoxlayın və allelin populyasiyada taleyini izləyin.",
    tasks: [
        {id: "mono", text: "Yy × Yy bitkilərini tozlandırın, ən azı 200 toxum yığın və 3:1 nisbətini xi-kvadratla yoxlayıb jurnala yazın"},
        {id: "dihybrid", text: "YyRr × YyRr: ən azı 320 toxumla 9:3:3:1 və 1:1:1:1 fərziyyələrinin hər ikisini yoxlayıb jurnala yazın"},
        {id: "testcross", text: "Naməlum sarı, hamar bitki üçün uyğun ata seçin və nəslinə görə onun genotipini tapın"},
        {id: "blood", text: "Qan qrupları ailəsində 7 nəfərin hamısının AB0 və rezus genotipini bir-birinə uyğun təyin edin"},
        {id: "carrier", text: "X-ə ilişik əlamətdə sağlam oğulları nəzərə alıb daşıyıcılıq ehtimalını və növbəti oğul üçün riski 1 % dəqiqliklə tapın"},
        {id: "fate", text: "Eyni p₀ ilə üç müşahidəni jurnala yazın (köçsüz, ən azı 50 nəsil): N ≤ 20, N ≥ 500 və N ≥ 500 ilə s ≥ 0,2. Allelin taleyini nə həll edir?"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, D = createDraw(kit), st = restore(ctx.saved);
        const sparks = stage.add(kit.fx.createParticles({z: 90}));
        const api = {
            log(cells) { table.add(cells); ctx.sound?.play("click"); },
            win(id, text) { ctx.sound?.play("ding"); ctx.hint(text); ctx.complete?.(id); sparks.emit({x: 600, y: 90, count: 34, kind: "spark", angle: 1.57, spread: 5, speed: 360, life: 0.9, size: 4, color: "#ffd45e", gravity: 380, drag: 1.3}); },
        };
        const meas = ctx.side.section("Ölçmələr"), reads = {
            garden: meas.readouts([{id: "n", label: "Sayılan toxum", digits: 0, color: "#2c6f47"}, {id: "big", label: "Sarı toxumlar", color: "#d9a21b"}, {id: "x", label: "χ²", color: "#c2571f"}, {id: "p", label: "p qiyməti"}]),
            family: meas.readouts([{id: "ok", label: "Uyğun genotip", color: "#2f8a4c"}, {id: "sons", label: "Nəzərə alınan oğul"}, {id: "left", label: "Qalan daşıyıcı", color: "#d66a32"}, {id: "all", label: "Qalan bütün qadınlar", color: "#5aa377"}]),
            islands: meas.readouts([{id: "t", label: "Nəsil", digits: 0}, {id: "H", label: "Heteroziqotluq", digits: 3, color: "#7b4fa8"}, {id: "lost", label: "Allel itən ada", digits: 0, color: "#c2571f"}, {id: "fixed", label: "Sabitləşən ada", digits: 0, color: "#7b4fa8"}]),
        };
        const modeC = ctx.side.section("Yer").chips({options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: setMode});
        const rooms = {garden: createGarden(ctx, st, D, api), family: createFamily(ctx, st, D, api), islands: createIslands(ctx, st, D, api)};
        const NOTES = {
            garden: "Y sarı, y yaşıl, R hamar, r qırışıq toxum deməkdir. Hər valideyn hər gendən bir alleli təsadüfən ötürür, genlər ayrı xromosomlardadır. χ² = Σ(sayılan − gözlənən)² / gözlənən. χ² kritik qiymətdən (α = 0,05) böyükdürsə, fərziyyə rədd olunur. Sadələşdirmə: bütün toxumlar cücərir, mutasiya yoxdur.",
            family: "Qan qrupunda A və B kodominant, O resessivdir; rezusda D dominantdır. Daşıyıcı ananın hər oğlu əlaməti 1/2 ehtimalla alır, ona görə k sağlam oğuldan sonra P = 0,5ᵏ⁺¹ / (0,5ᵏ⁺¹ + 0,5). Yeni mutasiya nəzərə alınmır. Ailələr uydurmadır, bu hesab tibbi məsləhət deyil.",
            islands: "Rayt–Fişer modeli: hər nəsildə 2N allel əvvəlki nəsildən təsadüfən seçilir. Neytral allelin sabitləşmə ehtimalı p₀-a bərabərdir, heteroziqotluq hər nəsildə (1 − 1/2N) dəfə azalır. s: ağ (aa) bitkilərin nəsil vermə itkisi. N sabitdir, cütləşmə təsadüfidir.",
        };
        const how = ctx.side.section("Necə işləyir").note("");
        const table = ctx.bottom.table({columns: ["İş", "Nəticə", "Hesab", "Qərar"], empty: "Hələ yazı yoxdur. Sayımlar, ailə cavabları və populyasiya müşahidələri bura yazılacaq."});
        if (Array.isArray(ctx.saved?.rows)) table.load(ctx.saved.rows);

        let tabHot = -1; const tab = i => ({x: 8 + i * 73, y: 12, w: 71, h: 38});
        stage.add({z: 80, cursor: "pointer", hit(p) { tabHot = MODES.findIndex((_, i) => { const t = tab(i); return p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h; }); return tabHot >= 0; }, onClick() { if (tabHot >= 0) setMode(MODES[tabHot][0]); }, draw(g) { MODES.forEach(([id, s], i) => D.button(g, tab(i), s, {on: st.mode === id, hot: tabHot === i, size: 14})); }});

        function setMode(m) { if (m !== st.mode) rooms[st.mode].leave?.(); st.mode = m; show(); ctx.changed(); }
        function show() {
            modeC.set(st.mode); how.set(NOTES[st.mode]);
            for (const id in rooms) { const off = id !== st.mode; reads[id].el.hidden = off; rooms[id].sections.forEach(s => { s.hidden = off; }); if (rooms[id].chart) rooms[id].chart.hidden = off; }
            rooms[st.mode].hint();
        }
        stage.on("overlay", () => rooms[st.mode].read(reads[st.mode]));
        for (const id in rooms) rooms[id].sync();
        show();
        return {
            save: () => ({mode: st.mode, garden: st.garden, family: st.family, islands: st.islands, rows: table.rows()}),
            reset() { const f = fresh(); st.mode = f.mode; for (const k of ["garden", "family", "islands"]) Object.assign(st[k], f[k]); table.clear(); for (const id in rooms) rooms[id].reset(); show(); },
            destroy() { for (const id in rooms) rooms[id].leave?.(); },
        };
    },
};
