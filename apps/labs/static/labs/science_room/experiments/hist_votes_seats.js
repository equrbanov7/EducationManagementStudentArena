// «Seçki sistemləri» · parlament zalı: səs sütunları əl ilə çəkilir, hər yer ən böyük nisbəti olan partiyaya keçir.
import {METHODS, PARTIES, allocate, gallagher} from "./hist_votes_model.js";
import {FACE, PARTY_FACE, inside} from "./hist_votes_draw.js";

const BASE = 640, TOP = 474, MAXV = 50000, colX = i => 66 + i * 92;
export const voteY = v => BASE - v / MAXV * (BASE - TOP);
export const yVote = y => Math.max(1000, Math.min(MAXV, Math.round((BASE - y) / (BASE - TOP) * MAXV / 100) * 100));
export const handle = (i, v) => ({x: colX(i), y: voteY(v)});
export const SEAT_BTN = {dhondt: {x: 856, y: 34, w: 150, h: 40}, sainte: {x: 1016, y: 34, w: 150, h: 40}, one: {x: 604, y: 650, w: 190, h: 44}, all: {x: 804, y: 650, w: 240, h: 44}};
const lane = i => 122 + i * 49;

export function createSeats({kit, D, stage, sound, state, hooks}) {
    const {draw, fx} = kit, dust = fx.createParticles({z: 20}); let given = 0, auto = false, clock = 0, hover = null, drag = -1, pulse = 0, result = null, done = false, layoutN = 0, layout = [];
    const res = () => result ??= allocate(state.votes, state.total, state.method, state.threshold);
    function invalidate() { result = null; given = 0; auto = false; done = false; }
    /** Yarımdairə: n kürsü, soldan sağa düzülmüş. */
    function seatsAt(n) {
        if (layoutN === n) return layout; layoutN = n; const rows = n <= 24 ? 3 : n <= 48 ? 4 : n <= 75 ? 5 : 6, r0 = 116, dr = 156 / rows, radii = Array.from({length: rows}, (_, i) => r0 + (i + 0.5) * dr), sum = radii.reduce((a, b) => a + b), counts = radii.map(r => Math.max(2, Math.round(n * r / sum)));
        let diff = n - counts.reduce((a, b) => a + b); for (let i = rows - 1; diff; i = (i + rows - 1) % rows) { const s = Math.sign(diff); if (counts[i] + s >= 2) { counts[i] += s; diff -= s; } }
        layout = radii.flatMap((r, i) => Array.from({length: counts[i]}, (_, k) => { const a = Math.PI * (1 - k / (counts[i] - 1)); return {a, x: 295 + Math.cos(a) * r, y: 370 - Math.sin(a) * r}; })).sort((p, q) => q.a - p.a || p.y - q.y); return layout;
    }
    function step() { const R = res(); if (given >= R.steps.length) return false; const p = R.steps[given].party; given++; pulse = 0.4; sound?.play("tick", {volume: 0.4, pitch: 0.7 + p * 0.12}); if (given === R.steps.length) finish(); return true; }
    function finish() { if (done) return; done = true; auto = false; sound?.play("ding"); hooks.seatsDone(res()); }
    const press = {one() { if (!step()) { given = 0; done = false; } }, all() { if (given >= res().steps.length) { given = 0; done = false; } auto = true; clock = 0; }};
    function current() { const R = res(), s = state.votes.map(() => 0); for (let i = 0; i < given; i++) s[R.steps[i].party]++; return s; }
    function update(dt) { dust.update(dt); pulse -= dt; hover = stage.pointer.inside && drag < 0 ? targetAt(stage.pointer) : null; if (auto && dt) { clock += dt; const gap = Math.min(0.12, 3 / state.total); while (clock > gap && auto) { clock -= gap; if (!step()) auto = false; } } }
    function targetAt(p) { for (const k of Object.keys(SEAT_BTN)) if (inside(SEAT_BTN[k], p)) return k; const i = state.votes.findIndex((v, n) => Math.abs(p.x - colX(n)) < 38 && p.y > voteY(v) - 26 && p.y < BASE + 4); return i >= 0 ? "bar:" + i : null; }
    function down(p) {
        const k = targetAt(p); if (!k) return null; if (k.startsWith("bar:")) { const i = Number(k.slice(4)), off = Math.abs(p.y - voteY(state.votes[i])) < 26 ? p.y - voteY(state.votes[i]) : 0; drag = i; return {move(q) { const v = yVote(q.y - off); if (v !== state.votes[i]) hooks.votes(i, v); }, up() { drag = -1; hooks.changed(); }}; }
        return {up(q) { if (targetAt(q) !== k) return; if (press[k]) press[k](); else hooks.method(k); }};
    }
    function draw1(g, t) {
        g.drawImage(D.hall, 0, 0, stage.W, stage.H); const R = res(), got = current(), pos = seatsAt(state.total), V = state.votes.reduce((a, b) => a + b, 0), sorted = got.flatMap((n, i) => Array(n).fill(i)), rad = state.total > 75 ? 8.5 : state.total > 48 ? 10 : state.total > 24 ? 12 : 16, half = Math.floor(state.total / 2) + 1;
        // tribuna
        g.fillStyle = "#5b3d24"; g.beginPath(); g.ellipse(295, 384, 92, 20, 0, Math.PI, 0); g.fill(); g.fillStyle = "#7a5433"; draw.roundRect(g, 240, 352, 110, 40, 6); g.fill();
        pos.forEach((q, i) => { const p = sorted[i], f = p != null ? FACE[PARTY_FACE[PARTIES[p].id]] : null; g.fillStyle = f ? f.color : "rgba(255,255,255,.13)"; g.beginPath(); g.arc(q.x, q.y, rad, 0, 6.283); g.fill(); if (f) { g.fillStyle = "rgba(255,255,255,.3)"; g.beginPath(); g.arc(q.x - rad * 0.3, q.y - rad * 0.3, rad * 0.35, 0, 6.283); g.fill(); } });
        D.text(g, `${given} / ${state.total} yer`, 295, 344, {size: 24, weight: 800, color: "#ffeecb", align: "center"}); D.text(g, `çoxluq: ${half}`, 295, 378, {size: 14, color: "#ffe1b0", align: "center"}); const big = got.indexOf(Math.max(...got)); if (given === state.total) draw.tag(g, got[big] >= half ? `${PARTIES[big].name} təkbaşına çoxluqdadır` : "Heç kimdə çoxluq yoxdur: koalisiya lazımdır", 295, 408, {size: 14, bg: "#ffeecb", color: "#3a2a10"});
        // səs sütunları
        D.text(g, "Səslər: sütunun başını çəkin", 34, 450, {size: 15, weight: 800, color: "#e9eefb"}); D.text(g, `cəmi ${kit.fmt(V / 1000, 1)} min`, 560, 450, {size: 14, color: "#b9c6e2", align: "right"});
        const thY = voteY(state.threshold / 100 * V);
        PARTIES.forEach((p, i) => { const f = FACE[PARTY_FACE[p.id]], x = colX(i), y = voteY(state.votes[i]), off = !R.ok[i]; g.fillStyle = off ? "#59616e" : f.color; draw.roundRect(g, x - 27, y, 54, BASE - y, [7, 7, 0, 0]); g.fill(); g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x - 21, y + 4, 8, Math.max(0, BASE - y - 6)); const hot = drag === i || hover === "bar:" + i; g.fillStyle = hot ? "#fff" : "#f2ead8"; draw.roundRect(g, x - 30, y - 7, 60, 14, 7); g.fill(); g.strokeStyle = f.dark; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.stroke(); D.text(g, `${kit.fmt(R.shares[i], 1)} %`, x, y - 13, {size: 14, weight: 800, color: off ? "#ff9d8a" : "#fff", align: "center"}); D.emblem(g, PARTY_FACE[p.id], x - 27, 662, 11, {dim: off}); D.text(g, p.name, x - 11, 667, {size: 14, color: off ? "#9aa3b2" : "#e9eefb"}); D.text(g, off ? "keçmir" : `${got[i]} yer`, x, 690, {size: 14, weight: 800, color: off ? "#ff9d8a" : "#ffe1a6", align: "center"}); });
        if (state.threshold > 0) { g.strokeStyle = "#ff7a62"; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(26, thY); g.lineTo(566, thY); g.stroke(); g.setLineDash([]); }
        lanes(g, R, got, V);
    }
    function lanes(g, R, got, V) {
        for (const k of ["dhondt", "sainte"]) D.button(g, SEAT_BTN[k], METHODS[k].name, {on: state.method === k, hover: hover === k, size: 16});
        D.text(g, `Səs ÷ bölən (${METHODS[state.method].row}). Növbəti yer ən uzun zolağındır.`, 606, 101, {size: 15, color: "#ffe1a6"}); const div = METHODS[state.method].div, q = state.votes.map((v, i) => (R.ok[i] ? v / div(got[i]) : 0)), max = Math.max(1, ...q), lead = q.indexOf(Math.max(...q)), last = given ? R.steps[given - 1].party : -1;
        PARTIES.forEach((p, i) => { const y = lane(i), f = FACE[PARTY_FACE[p.id]], w = 330 * q[i] / max; D.emblem(g, PARTY_FACE[p.id], 622, y + 15, 14, {dim: !R.ok[i], ring: i === last && pulse > 0}); g.fillStyle = "rgba(255,255,255,.07)"; draw.roundRect(g, 648, y, 334, 30, 6); g.fill(); if (w > 2) { g.fillStyle = f.color; draw.roundRect(g, 650, y + 2, Math.max(8, w), 26, 5); g.fill(); if (i === lead && given < state.total) { g.strokeStyle = "#fff3cf"; g.lineWidth = 2.5; g.stroke(); } } D.text(g, R.ok[i] ? `${state.votes[i]} ÷ ${div(got[i])} = ${kit.fmt(q[i], 0)}` : "baryerdən aşağı", 1168, y + 21, {size: 15, weight: 700, color: R.ok[i] ? "#eef2fb" : "#ff9d8a", align: "right"}); });
        // səs payı və yer payı
        g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = 1; g.beginPath(); g.moveTo(604, 424); g.lineTo(1168, 424); g.stroke(); D.text(g, "Səs payı (açıq) və yer payı (tünd), %", 606, 448, {size: 14, color: "#c3cde2"}); const S = got.reduce((a, b) => a + b, 0), scale = 130 / 50;
        PARTIES.forEach((p, i) => { const x = 630 + i * 62, f = FACE[PARTY_FACE[p.id]], a = R.shares[i], b = S ? got[i] / S * 100 : 0, h1 = Math.min(150, a * scale), h2 = Math.min(150, b * scale); g.fillStyle = D.mix(f.color, "#ffffff", 0.5); g.fillRect(x - 20, 616 - h1, 18, h1); g.fillStyle = f.color; g.fillRect(x, 616 - h2, 18, h2); const d = b - a; D.text(g, S ? `${d >= 0 ? "+" : "−"}${kit.fmt(Math.abs(d), 1)}` : "", x, 634, {size: 13, color: Math.abs(d) < 0.05 ? "#c3cde2" : d > 0 ? "#9fe0a4" : "#ffab99", align: "center"}); });
        const lsq = S ? gallagher(state.votes, got) : null; g.fillStyle = "rgba(255,225,166,.1)"; draw.roundRect(g, 1004, 462, 164, 156, 12); g.fill(); D.text(g, "Qallaher indeksi", 1086, 488, {size: 14, color: "#ffe1a6", align: "center"}); D.text(g, lsq == null ? "—" : kit.fmt(lsq, 2), 1086, 530, {size: 34, weight: 800, color: "#fff", align: "center"}); D.text(g, "0: tam mütənasib", 1086, 556, {size: 13, color: "#c3cde2", align: "center"}); D.text(g, `itən səs ${kit.fmt(R.wasted, 1)} %`, 1086, 594, {size: 15, color: R.wasted > 0 ? "#ffab99" : "#c3cde2", align: "center"});
        D.button(g, SEAT_BTN.one, given >= state.total ? "Yenidən" : "Bir yer ver", {hover: hover === "one", size: 16}); D.button(g, SEAT_BTN.all, "Hamısını böl", {hover: hover === "all", main: true, size: 17});
    }
    return {update, down, targetAt, invalidate, draw: draw1, press, got: current, given: () => given, result: res, destroy() { dust.clear(); }};
}
