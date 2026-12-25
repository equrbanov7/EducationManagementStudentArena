// «Alibi və vaxt xətti» — saf model: xəritədə ən qısa yol, kamera saatının səhvi, alibinin mümkünlüyü və yeganə həlli tapan həlledici.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function rngOf(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1)), pick = (r, l) => l[int(r, 0, l.length - 1)];
export function shuffle(r, list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = int(r, 0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** Dəqiqə (gecəyarıdan) → «18:05». */
export const clock = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m) % 60).padStart(2, "0")}`;

// ── yerlər və yollar ───────────────────────────────────────────────────────
export const PLACES = {M: {name: "Muzey", at: "muzeydə"}, L: {name: "Kitabxana", at: "kitabxanada"}, K: {name: "Kafe", at: "kafedə"}, G: {name: "İdman zalı", at: "idman zalında"}, S: {name: "Dayanacaq", at: "dayanacaqda"}};
export const HALLS = ["M", "L", "K", "G"];                                    // bu dörd yerdə giriş sayğacı var
export const EDGES = ["ML", "LK", "MK", "KG", "GS", "KS", "MS", "LG"];
const key = (a, b) => (EDGES.includes(a + b) ? a + b : b + a);
export const roadOf = (c, a, b) => c.roads[key(a, b)] ?? null;
const IDS = Object.keys(PLACES), PAIR = IDS.map(a => IDS.map(b => (a === b ? "" : key(a, b))));
/** Ən qısa vaxtların 5×5 cədvəli (Floyd–Uorşell). */
function matrix(roads) {
    const d = PAIR.map(l => l.map(k => (k ? roads[k] ?? Infinity : 0)));
    for (let k = 0; k < 5; k++) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
    return d;
}
/** Eyni cədvəl açarla: times["LG"] — kitabxanadan idman zalına ən qısa vaxt. */
export function allTimes(roads) { const d = matrix(roads), out = {}; IDS.forEach((a, i) => IDS.forEach((b, j) => { out[a + b] = d[i][j]; })); return out; }
/** Marşrutun müddəti; yol yoxdursa null. */
export function routeTime(c, route) { let s = 0; for (let i = 1; i < route.length; i++) { const w = roadOf(c, route[i - 1], route[i]); if (w == null) return null; s += w; } return s; }

// ── alibi ──────────────────────────────────────────────────────────────────
/** t0 anında p yerində olmaq üçün iki qeydin arasında neçə dəqiqə çatmır (0 — alibi mümkündür). */
export function shortage(c, before, after, p, times = c.times) { return Math.max(0, times[before.place + p] - (c.t0 - before.time), times[p + after.place] - (after.time - c.t0)); }
/** Hər adamın t0 anında ola biləcəyi zallar. raw — kamera saatı düzəldilməmiş vaxtlarla. */
export function options(c, raw = false) { const T = r => ({place: r.place, time: raw && r.src === "cam" ? r.shown : r.time}); return c.people.map((_, i) => { const [b, a] = c.records.filter(r => r.who === i && !r.anchor).sort((x, y) => x.time - y.time).map(T); return HALLS.filter(p => shortage(c, b, a, p) === 0); }); }
/** Həlledici: hər zalda düz bir nəfər olan bütün düzülüşlər. */
export function solve(c, raw = false) { const o = options(c, raw), out = []; (function go(i, used) { if (i === 4) return void out.push(used.slice()); for (const p of o[i]) if (!used.includes(p)) { used.push(p); go(i + 1, used); used.pop(); } })(0, []); return out; }

// ── iş (variant) ───────────────────────────────────────────────────────────
const MEN = ["Orxan", "Cavid", "Samir", "Rauf"], WOMEN = ["Leyla", "Günel", "Aytən", "Fidan"];
const SRC = {L: "door", G: "door", K: "bill", S: "ticket", M: "phone"};
/** Kameranın yeri və yalan ifadədəki zal: altı cütün hamısı eyni tezlikdə seçilir ki, cavab təxmin edilməsin. */
export const PLOTS = ["LK", "LG", "KL", "KG", "GL", "GK"];
function attempt(r, seed, [camPlace, hall]) {
    const w = (a, b) => int(r, a, b), draw = () => ({ML: w(3, 9), LK: w(3, 9), MK: w(3, 10), KG: w(3, 9), GS: w(4, 7), KS: w(7, 12), MS: w(3, 9), LG: w(14, 19)}), t0 = 1080 + w(0, 18); const [h, k] = [hall, camPlace].map(p => IDS.indexOf(p)); let roads, d;
    do { roads = draw(); d = matrix(roads); } while (d[h][k] < d[0][k] + 2 || d[1][3] >= roads.LG);   // yalan zal kameraya muzeydən uzaq olmalıdır
    const times = allTimes(roads);
    const men = shuffle(r, MEN), women = shuffle(r, WOMEN), phones = shuffle(r, [14, 27, 39, 46, 58, 63, 72, 85]), people = [0, 1, 2, 3].map(i => ({name: (i % 2 ? women : men)[i], phone: phones[i], look: i})), at = shuffle(r, HALLS), thief = at.indexOf("M");
    const late = r() < 0.5, shift = (late ? 1 : -1) * w(7, 15), records = [];                     // shift: kamera nə qədər irəlidədir
    const q = pick(r, [0, 1, 2, 3].filter(i => i !== thief)), qLate = r() < 0.5;
    people.forEach((_, i) => { for (const after of [false, true]) {
        const cam = i === thief && after === late, forced = i === q && after === qLate, place = cam || forced ? camPlace : pick(r, Object.keys(PLACES).filter(p => p !== at[i] && !((i === thief || i === q) && p === camPlace))), d = times[at[i] + place] + w(cam ? 0 : 1, cam ? 2 : 5), time = after ? t0 + d : t0 - d;
        let src = cam ? "cam" : SRC[place]; if (!cam && !forced && r() < 0.3) src = "phone"; records.push({who: i, place, time, src, shown: cam ? time + shift : time}); if (forced) records.push({who: i, place, time, src: "cam", shown: time + shift, anchor: true});
    } });
    const c = {seed, roads, times, t0, people, at, thief, camPlace, shift, records: shuffle(r, records).map((x, id) => ({id, ...x}))}, own = c.records.filter(x => x.who === thief).sort((a, b) => a.time - b.time), rawOwn = own.map(x => ({place: x.place, time: x.shown}));
    c.claims = HALLS.filter(p => p !== "M" && shortage(c, own[0], own[1], p) >= 2 && shortage(c, rawOwn[0], rawOwn[1], p) === 0 && shortage(c, late ? own[0] : {place: "M", time: 0}, late ? {place: "M", time: 1e6} : own[1], p) === 0);
    return c;
}
export function makeCase(seed) {
    const r = rngOf(Math.imul(seed, 2654435761) + 91);
    let plot = pick(r, PLOTS);
    for (let n = 1; n < 400000; n++) {                                       // uyğun variant tapılmırsa, hər 6000 cəhddən bir başqa süjet
        if (n % 6000 === 0) plot = pick(r, PLOTS); const c = attempt(r, seed, plot), claim = plot[1]; if (!c.claims.includes(claim)) continue; const o = options(c), s = solve(c);
        if (s.length !== 1 || o.reduce((a, x) => a + x.length, 0) < 7 || o[c.thief].length > 2) continue; if (new Set(c.records.map(x => `${x.who}${x.time}${x.anchor}`)).size !== 9 || c.times.LG >= c.roads.LG) continue;
        const own = c.records.filter(x => x.who === c.thief).sort((a, b) => a.time - b.time); return {...c, says: c.at.map((p, i) => (i === c.thief ? claim : p)), short: shortage(c, own[0], own[1], claim), proof: own.map(x => x.id)};
    }
    return null;
}
