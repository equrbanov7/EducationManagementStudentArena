// «Seçki sistemləri» · meydan: 55 seçici sütun-sütun düzülüb səs verir, qayda dəyişəndə başqa namizədin yanına keçir.
import {GROUPS, NAMES, RULES, count, duel, first, total} from "./hist_votes_model.js";
import {FACE, inside} from "./hist_votes_draw.js";

export const candX = i => 84 + i * 156;
export const cardRect = i => ({x: 812 + (i % 3) * 126, y: 50 + Math.floor(i / 3) * 212, w: 118, h: 204});
export const chipY = (i, r) => cardRect(i).y + 28 + r * 34;
export const ruleRect = i => ({x: 14 + i * 131, y: 654, w: 125, h: 48});
export const dropRect = i => ({x: candX(i) - 40, y: 212, w: 80, h: 34});
export const duelCell = (a, b) => ({x: 858 + b * 64, y: 524 + a * 36, w: 62, h: 34});

export function createSquare({kit, D, stage, sound, state, hooks}) {
    const {draw, fx} = kit, dust = fx.createParticles({z: 20});
    const voters = []; GROUPS.forEach((g, gi) => { for (let k = 0; k < g.n; k++) { const cols = g.n > 8 ? 6 : 3, x = 60 + gi * 131 + (k % cols - (cols - 1) / 2) * 17, y = 562 + Math.floor(k / cols) * 27; voters.push({g: gi, hx: x, hy: y, x, y, tx: x, ty: y, c: null, delay: 0, walk: 0}); } });
    let run = null, drag = null, hover = null, step = 0;
    const idx = c => NAMES.indexOf(c);
    function home() { voters.forEach((v, i) => { v.tx = v.hx; v.ty = v.hy; v.c = null; v.delay = (i % 12) * 0.015; }); }
    function lineUp(active) {
        const n = {}; voters.forEach((v, i) => { const c = first(state.groups[v.g], active), k = (n[c] = (n[c] ?? -1) + 1); if (v.c !== c || v.ty === v.hy) v.delay = (i % 18) * 0.03; v.c = c; v.tx = candX(idx(c)) + (k % 7 - 3) * 19; v.ty = 286 + Math.floor(k / 7) * 28; });
    }
    /** Saymanı başlat; bitəndə hooks.done(result). */
    function start(rule) { if (run && !run.done) return; const r = count(rule, state.groups, state.active); run = {...r, k: 0, t: 0, done: false}; enter(); }
    function startDuel(a, b) { if (run && !run.done) return; const [x, y] = duel(state.groups, a, b); run = {rule: "duel", pair: [a, b], stages: [{active: [a, b], tally: {[a]: x, [b]: y}}], winner: x > y ? a : b, k: 0, t: 0, done: false}; enter(); }
    function enter() { const s = run.stages[run.k]; run.t = 0; if (s.points) home(); else lineUp(s.active); sound?.play("whoosh", {volume: 0.3}); }
    function clear() { run = null; home(); }
    function caption() {
        if (!run) return state.active.length < 5 ? `${state.active.length} namizəd yarışır` : "55 seçici, 6 fikir: qaydanı seçin"; const s = run.stages[run.k], N = total(state.groups), last = run.k === run.stages.length - 1;
        if (run.rule === "duel") { const [a, b] = run.pair; return `${FACE[a].name} ${s.tally[a]} : ${s.tally[b]} ${FACE[b].name}`; }
        if (s.points) return run.rule === "borda" ? `Xallar toplanır: 1-ci yer ${state.active.length - 1} xal` : "Hər seçici iki namizədi bəyənir";
        if (run.rule === "plurality") return "Yalnız birinci seçimlər sayılır"; const need = Math.floor(N / 2) + 1;
        return last ? `${run.k + 1}-${["ci", "ci", "cü", "cü"][run.k]} tur: ən azı ${need} səs lazımdır` : `${run.k + 1}-${["ci", "ci", "cü", "cü"][run.k]} tur: heç kimdə ${need} səs yoxdur`;
    }
    function update(dt) {
        dust.update(dt); hover = stage.pointer.inside && !drag ? targetAt(stage.pointer) : null; let moving = 0;
        for (const v of voters) { if (v.delay > 0) { v.delay -= dt; moving++; continue; } const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy); if (d < 1) { v.x = v.tx; v.y = v.ty; v.walk = 0; continue; } moving++; const m = Math.min(d, Math.max(90, d * 3.4) * dt); v.x += dx / d * m; v.y += dy / d * m; v.walk += dt * 14; }
        if (moving && run && (step += dt) > 0.16) { step = 0; sound?.play("tick", {volume: 0.12, pitch: 0.5 + Math.random() * 0.3}); }
        if (!run || run.done || !dt) return; run.t += dt;
        const s = run.stages[run.k]; if (s.points && run.t < 1.7 && Math.random() < dt * 40) { const v = voters[Math.floor(Math.random() * 55)], top = state.groups[v.g].rank.filter(c => state.active.includes(c)), c = top[Math.floor(Math.random() * Math.min(3, top.length))], tx = candX(idx(c)); dust.emit({x: v.x, y: v.y - 26, count: 1, kind: "dot", angle: Math.atan2(300 - v.y, tx - v.x), spread: 0.05, speed: 420, life: 0.55, size: 4, color: FACE[c].color}); }
        if (run.t > (s.points ? 2.1 : 1.1) && !moving && run.t > 1.4 || run.t > 4) {
            if (run.k < run.stages.length - 1) { if (run.t > 2.2) { run.k++; enter(); } }
            else { run.done = true; if (run.winner) { const x = candX(idx(run.winner)); sound?.play("ding"); dust.emit({x, y: 118, count: 26, kind: "dot", spread: 6.283, speed: 190, life: 0.9, size: 3.6, color: "#ffd46b", gravity: 180}); } hooks.done(run); }
        }
    }
    function drawCandidates(g, t) {
        const s = run?.stages[run.k], shown = s ? Math.min(1, run.t / (s.points ? 1.9 : 1.2)) : 0, max = s ? Math.max(1, ...Object.values(s.tally)) : 1;
        NAMES.forEach((c, i) => {
            const x = candX(i), inRace = state.active.includes(c), here = s ? s.active.includes(c) : inRace, win = run?.done && run.winner === c && (run.rule !== "duel"), f = FACE[c];
            if (here && s) { g.fillStyle = D.rgba(f.color, 0.17); draw.roundRect(g, x - 70, 254, 140, 216, 12); g.fill(); }
            g.fillStyle = "rgba(60,40,20,.25)"; g.beginPath(); g.ellipse(x, 206, 52, 8, 0, 0, 6.283); g.fill(); g.fillStyle = inRace ? "#6d4a2c" : "#8f8577"; g.beginPath(); g.moveTo(x - 38, 158); g.lineTo(x + 38, 158); g.lineTo(x + 31, 206); g.lineTo(x - 31, 206); g.fill(); g.fillStyle = "rgba(255,230,180,.25)"; g.fillRect(x - 38, 158, 76, 4);
            if (win) D.laurel(g, x, 112, 46, t); D.emblem(g, c, x, 112, hover === "cand:" + c ? 38 : 35, {dim: !here, ring: true}); D.text(g, f.name, x, 180, {size: 15, weight: 800, color: "#fff4dc", align: "center"}); D.text(g, c, x, 198, {size: 13, weight: 700, color: "#ecd2a6", align: "center"});
            const r = dropRect(i); D.button(g, r, inRace ? "çıxar" : "qaytar", {size: 14, hover: hover === "drop:" + c, off: false});
            if (!here || !s) return; const v = Math.round(s.tally[c] * shown);
            if (s.points) { const h = 168 * s.tally[c] / max * shown; for (let y = 0; y < h; y += 7) { g.fillStyle = y % 14 ? f.color : D.mix(f.color, "#ffffff", 0.22); g.beginPath(); g.ellipse(x, 464 - y, 30, 6, 0, 0, 6.283); g.fill(); g.strokeStyle = D.rgba(f.dark, 0.5); g.lineWidth = 1; g.stroke(); } draw.tag(g, String(v), x, 446 - h, {size: 17, bg: "rgba(255,252,242,.95)", color: f.dark}); }
            else draw.tag(g, `${v} səs`, x, 456, {size: 16, bg: "rgba(255,252,242,.96)", color: f.dark});
        });
    }
    function drawCards(g) {
        state.groups.forEach((q, i) => {
            const r = cardRect(i); D.panel(g, r.x, r.y, r.w, r.h); D.text(g, `${q.n} seçici`, r.x + r.w / 2, r.y + 20, {size: 15, weight: 800, align: "center"});
            q.rank.forEach((c, k) => { if (drag?.i === i && drag.c === c) return; chip(g, r.x + 6, chipY(i, k), c, k + 1, hover === `chip:${i}:${k}`); });
        });
        if (drag) chip(g, drag.x - 53, drag.y - 16, drag.c, null, true);
    }
    function chip(g, x, y, c, n, hot) { const f = FACE[c], off = !state.active.includes(c); g.globalAlpha = off ? 0.35 : 1; g.fillStyle = hot ? "#fff" : D.mix(f.color, "#fffaf0", 0.72); draw.roundRect(g, x, y, 106, 31, 7); g.fill(); g.strokeStyle = f.color; g.lineWidth = hot ? 2.4 : 1.3; g.stroke(); D.emblem(g, c, x + 18, y + 15.5, 11); D.text(g, f.name, x + 35, y + 21, {size: 14, weight: 700, color: f.dark}); if (n) D.text(g, String(n), x + 99, y + 21, {size: 13, weight: 600, color: "#6d6250", align: "right"}); g.globalAlpha = 1; }
    function drawMatrix(g) {
        D.panel(g, 808, 474, 380, 236); D.text(g, "Kim kimi üstələyir? (sətirdəki namizədin səsi)", 822, 494, {size: 14, weight: 800});
        NAMES.forEach((a, i) => {
            const off = !state.active.includes(a); D.emblem(g, a, 838, duelCell(i, 0).y + 17, 13, {dim: off}); D.emblem(g, a, duelCell(0, i).x + 31, 511, 10, {dim: off});
            NAMES.forEach((b, j) => {
                const r = duelCell(i, j), v = state.duels[a + b], dead = i === j || off || !state.active.includes(b); g.fillStyle = dead ? "#e4dccb" : v == null ? (hover === `duel:${a}:${b}` ? "#fff" : "#f3ead6") : v > 27 ? "#a9d6a4" : "#efb7a8"; draw.roundRect(g, r.x, r.y, r.w, r.h, 5); g.fill(); g.strokeStyle = "rgba(80,60,30,.25)"; g.lineWidth = 1; g.stroke();
                if (i === j) return; D.text(g, v == null ? (dead ? "" : "?") : String(v), r.x + r.w / 2, r.y + 23, {size: 16, weight: 800, color: v == null ? "#8a7a5a" : v > 27 ? "#1d5a24" : "#8a2a17", align: "center"});
            });
        });
    }
    function targetAt(p) {
        for (let i = 0; i < 6; i++) { const r = cardRect(i); if (inside(r, p) && p.y > chipY(i, 0)) return `chip:${i}:${Math.min(4, Math.floor((p.y - chipY(i, 0)) / 34))}`; if (inside(ruleRect(i), p)) return "rule:" + Object.keys(RULES)[i]; }
        for (let i = 0; i < 5; i++) { if (inside(dropRect(i), p)) return "drop:" + NAMES[i]; if (Math.hypot(p.x - candX(i), p.y - 112) < 42) return "cand:" + NAMES[i]; for (let j = 0; j < 5; j++) if (i !== j && inside(duelCell(i, j), p)) return `duel:${NAMES[i]}:${NAMES[j]}`; } return null;
    }
    function down(p) {
        const k = targetAt(p); if (!k) return null; const [a, b, c] = k.split(":");
        if (a === "chip") {
            if (run && !run.done) return null; const i = Number(b); drag = {i, c: state.groups[i].rank[Number(c)], x: p.x, y: p.y}; const was = state.groups[i].rank.join("");
            return {move(q) { drag.x = q.x; drag.y = q.y; const to = Math.max(0, Math.min(4, Math.floor((q.y - chipY(i, 0)) / 34))), R = state.groups[i].rank, from = R.indexOf(drag.c); if (to !== from) { R.splice(from, 1); R.splice(to, 0, drag.c); sound?.play("tick"); } }, up() { drag = null; if (state.groups[i].rank.join("") !== was) hooks.ballots(); }};
        }
        return {up(q) { if (targetAt(q) !== k) return; if (a === "rule") hooks.rule(b); else if (a === "drop") hooks.drop(b); else if (a === "cand") hooks.nominate(b); else hooks.duel(b, c); }};
    }
    return {
        start, startDuel, clear, update, targetAt, down, busy: () => !!run && !run.done,
        draw(g, t) {
            g.drawImage(D.plaza, 0, 0, stage.W, stage.H); drawCandidates(g, t);
            const s = run?.stages[run.k]; voters.slice().sort((a, b) => a.y - b.y).forEach(v => { const i = voters.indexOf(v), c = first(state.groups[v.g], s && !s.points ? s.active : state.active); D.voter(g, v.x, v.y, i * 7 + v.g, FACE[c].color, {walk: v.walk, s: 1.12}); });
            if (voters.every(v => v.ty === v.hy)) GROUPS.forEach((q, i) => D.text(g, `${q.n} nəfər`, 60 + i * 131, 640, {size: 13, weight: 700, color: "#4b3a22", align: "center"}));
            draw.tag(g, caption(), 396, 496, {size: 17, bg: "rgba(35,44,64,.94)", color: "#fff5de"});
            Object.entries(RULES).forEach(([k, r], i) => { const q = ruleRect(i), w = state.winners[k]; D.button(g, q, "", {on: state.rule === k, hover: hover === "rule:" + k}); D.text(g, r.name, q.x + (w ? 10 : q.w / 2), q.y + 29, {size: 14, weight: 800, color: state.rule === k ? "#fff" : "#2f2410", align: w ? "left" : "center"}); if (w) D.emblem(g, w, q.x + q.w - 13, q.y + 10, 11, {ring: true}); });
            drawCards(g); drawMatrix(g); dust.draw(g);
        },
        destroy() { dust.clear(); },
    };
}
