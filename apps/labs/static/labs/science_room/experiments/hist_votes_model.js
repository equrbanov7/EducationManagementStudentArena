// «Seçki sistemləri» modeli (DOM-suz): sıralı bülletenlər və altı sayma qaydası, qoşa müqayisələr,
// D'Hondt / Sent-Laqü yer bölgüsü, Qallaher indeksi, bərabər seçki dairələri və səmərəlilik fərqi.

export const NAMES = ["A", "B", "C", "D", "E"];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// 55 seçici, 6 qrup (seçki nəzəriyyəsində məşhur tədris nümunəsi): eyni səslər, beş qayda, beş qalib.
export const GROUPS = [[18, "ADECB"], [12, "BEDCA"], [10, "CBEDA"], [9, "DCEBA"], [4, "EBDCA"], [2, "ECDBA"]].map(([n, r]) => ({n, rank: r.split("")}));
export const RULES = {
    plurality: {name: "Bir səs", note: "Hər seçici yalnız birinci seçimini yazır. Ən çox səs alan qalibdir."},
    runoff: {name: "İki tur", note: "Heç kim yarıdan çox almasa, ilk iki namizəd ikinci turda yarışır."},
    irv: {name: "Təkrar sayma", note: "Hər turda sonuncu çıxır, onun seçiciləri növbəti seçiminə keçir."},
    borda: {name: "Borda xalı", note: "5 namizəddə 1-ci yer 4 xal, 2-ci 3 xal, sonuncu 0 xal gətirir."},
    approval: {name: "Bəyənmə", note: "Hər seçici sıradakı ilk iki namizədi bəyənir. Ən çox bəyənilən qalibdir."},
    condorcet: {name: "Kondorse", note: "Hər cütlük ayrıca yarışır. Hamıya üstün gələn qalibdir."},
};
export const cleanGroups = raw => GROUPS.map((g, i) => { const r = raw?.[i]; return {n: g.n, rank: Array.isArray(r) && r.length === 5 && NAMES.every(c => r.includes(c)) ? r.slice() : g.rank.slice()}; });
const zero = active => Object.fromEntries(active.map(c => [c, 0]));
export const first = (g, active) => g.rank.find(c => active.includes(c));
export function firstVotes(groups, active) { const t = zero(active); for (const g of groups) t[first(g, active)] += g.n; return t; }
/** Bərabərlikdə əlifba sırası (sadələşdirmə). */
export const order = t => Object.keys(t).sort((a, b) => t[b] - t[a] || (a < b ? -1 : 1));
export const total = groups => groups.reduce((a, g) => a + g.n, 0);
export function duel(groups, a, b) { let x = 0; for (const g of groups) if (g.rank.indexOf(a) < g.rank.indexOf(b)) x += g.n; return [x, total(groups) - x]; }
export function condorcet(groups, active) { return active.find(a => active.every(b => a === b || duel(groups, a, b)[0] * 2 > total(groups))) ?? null; }
/** Sayma mərhələləri: [{active, tally, out}], winner. */
export function count(rule, groups, active) {
    const N = total(groups), stages = []; let winner = null;
    if (rule === "plurality") { const t = firstVotes(groups, active); stages.push({active, tally: t}); winner = order(t)[0]; }
    else if (rule === "runoff") {
        const t = firstVotes(groups, active), o = order(t); stages.push({active, tally: t}); winner = o[0];
        if (t[o[0]] * 2 <= N && o.length > 2) { const two = active.filter(c => c === o[0] || c === o[1]), u = firstVotes(groups, two); stages.push({active: two, tally: u}); winner = order(u)[0]; }
    } else if (rule === "irv") { let a = active.slice(); for (;;) { const t = firstVotes(groups, a), o = order(t); stages.push({active: a, tally: t}); winner = o[0]; if (t[o[0]] * 2 > N || a.length <= 2) break; a = a.filter(c => c !== o[o.length - 1]); } }
    else if (rule === "borda") { const t = zero(active), k = active.length; for (const g of groups) g.rank.filter(c => active.includes(c)).forEach((c, i) => { t[c] += g.n * (k - 1 - i); }); stages.push({active, tally: t, points: true}); winner = order(t)[0]; }
    else if (rule === "approval") { const t = zero(active); for (const g of groups) g.rank.filter(c => active.includes(c)).slice(0, 2).forEach(c => { t[c] += g.n; }); stages.push({active, tally: t, points: true}); winner = order(t)[0]; }
    else { const t = zero(active); for (const a of active) for (const b of active) if (a !== b && duel(groups, a, b)[0] * 2 > N) t[a]++; stages.push({active, tally: t, points: true}); winner = condorcet(groups, active); }
    return {rule, stages, winner};
}
export const sign = groups => groups.map(g => g.rank.join("")).join("|");
/** Jurnalda eyni bülletenlərdən neçə fərqli qalib çıxıb (hamı iştirak edəndə). */
export function distinctWinners(rows) { let m = 0; for (const r of rows) m = Math.max(m, new Set(rows.filter(q => q.sig === r.sig && q.active === "ABCDE" && q.winner).map(q => q.winner)).size); return m; }
/** «Pozucu»: uduzan bir namizəd çıxanda eyni qayda başqa qalib verir. */
export const spoiler = rows => rows.some(a => rows.some(b => a.rule === b.rule && a.sig === b.sig && a.active.length === b.active.length + 1 && [...b.active].every(c => a.active.includes(c)) && a.winner && b.winner && b.active.includes(a.winner) && a.winner !== b.winner));

// ── Yer bölgüsü ─────────────────────────────────────────────────
export const PARTIES = [{id: "nar", name: "Nar", votes: 38600}, {id: "cinar", name: "Çinar", votes: 26900}, {id: "dalga", name: "Dalğa", votes: 14800}, {id: "gunes", name: "Günəş", votes: 9400}, {id: "durna", name: "Durna", votes: 6100}, {id: "ulduz", name: "Ulduz", votes: 4200}];
export const METHODS = {dhondt: {name: "D'Hondt", div: n => n + 1, row: "1, 2, 3, 4…"}, sainte: {name: "Sent-Laqü", div: n => 2 * n + 1, row: "1, 3, 5, 7…"}};
/** Bölənlər üsulu. Qaytarır: {seats, steps: [{party, q}], shares, lsq, wasted}. */
export function allocate(votes, seatsTotal, method, threshold = 0) {
    const sum = votes.reduce((a, b) => a + b, 0) || 1, ok = votes.map(v => v > 0 && v / sum * 100 >= threshold), seats = votes.map(() => 0), steps = [], D = METHODS[method].div;
    if (ok.some(Boolean)) for (let s = 0; s < seatsTotal; s++) { let b = -1, m = -1; votes.forEach((v, i) => { if (!ok[i]) return; const q = v / D(seats[i]); if (q > m + 1e-9) { m = q; b = i; } }); seats[b]++; steps.push({party: b, q: m}); }
    return {seats, steps, ok, shares: votes.map(v => v / sum * 100), lsq: gallagher(votes, seats), wasted: votes.reduce((a, v, i) => a + (ok[i] ? 0 : v), 0) / sum * 100};
}
/** Qallaher indeksi: √(½ Σ(Vᵢ − Sᵢ)²), faizlərlə. */
export function gallagher(votes, seats) { const V = votes.reduce((a, b) => a + b, 0) || 1, S = seats.reduce((a, b) => a + b, 0) || 1; return Math.sqrt(votes.reduce((a, v, i) => a + (v / V * 100 - seats[i] / S * 100) ** 2, 0) / 2); }
const sameVotes = (a, b) => a.votes.join() === b.votes.join() && a.total === b.total;
export const methodsDiffer = rows => rows.some(a => rows.some(b => a.method === "dhondt" && b.method === "sainte" && sameVotes(a, b) && a.threshold === b.threshold && a.lsq - b.lsq >= 0.3));
export const thresholdBites = rows => rows.some(a => rows.some(b => a.method === b.method && sameVotes(a, b) && b.threshold > a.threshold && b.wasted > a.wasted && b.lsq - a.lsq >= 1.5));

// ── Seçki dairələri ─────────────────────────────────────────────
export const GW = 9, GH = 5, DISTRICTS = 5, SIZE = 9;
// N — Nar üstün məntəqə (65 % Nar), . — Çinar üstün (65 % Çinar)
export const LAND = ["N..NN....", "NN.N..N..", ".N....NN.", "..NN...N.", ".NN..N.NN"].join("");
export const narVotes = i => (LAND[i] === "N" ? 65 : 35);
export const startMap = () => Array.from({length: GW * GH}, (_, i) => Math.floor(i / GW));
export const neighbours = i => { const x = i % GW, y = Math.floor(i / GW), o = []; if (x) o.push(i - 1); if (x < GW - 1) o.push(i + 1); if (y) o.push(i - GW); if (y < GH - 1) o.push(i + GW); return o; };
export function cleanMap(m) { return Array.isArray(m) && m.length === GW * GH && m.every(v => Number.isInteger(v) && v >= 0 && v < DISTRICTS) ? m.slice() : startMap(); }
export function judge(map) {
    const list = Array.from({length: DISTRICTS}, () => ({cells: 0, nar: 0, joined: true}));
    map.forEach((d, i) => { list[d].cells++; list[d].nar += narVotes(i); });
    list.forEach((q, d) => { const s = map.indexOf(d); if (s < 0) { q.joined = false; return; } const seen = new Set([s]), st = [s]; while (st.length) for (const n of neighbours(st.pop())) if (map[n] === d && !seen.has(n)) { seen.add(n); st.push(n); } q.joined = seen.size === q.cells; q.all = q.cells * 100; q.win = q.nar * 2 > q.all; });
    const nar = list.filter(q => q.win).length, sum = map.reduce((a, _, i) => a + narVotes(i), 0);
    // itən səslər: uduzanın hamısı, qalibin yarıdan artığı
    let wn = 0, wc = 0; for (const q of list) if (q.cells) { const c = q.all - q.nar, h = q.all / 2; if (q.win) { wn += q.nar - h; wc += c; } else { wc += c - h; wn += q.nar; } }
    let cut = 0; map.forEach((d, i) => { if (i % GW < GW - 1 && map[i + 1] !== d) cut++; if (i + GW < map.length && map[i + GW] !== d) cut++; });
    return {list, nar, cinar: DISTRICTS - nar, share: sum / (map.length), valid: list.every(q => q.cells === SIZE && q.joined), gap: (wc - wn) / (map.length * 100) * 100, cut};
}
export const twoMaps = rows => rows.some(r => r.nar >= 3) && rows.some(r => r.nar === 0);
