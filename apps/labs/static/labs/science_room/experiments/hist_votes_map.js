// «Seçki sistemləri» · dairələr xəritəsi: 45 bərabər məntəqə, 5 dairə; sərhədi istifadəçi özü rəngləyir.
import {DISTRICTS, GH, GW, SIZE, judge, narVotes} from "./hist_votes_model.js";
import {FACE, inside} from "./hist_votes_draw.js";

export const DCOL = ["#d98a2b", "#3b7fb0", "#8a5fa8", "#3f9a86", "#b5506e"], CELL = 82, MX = 30, MY = 66;
export const cellAt = p => { const x = Math.floor((p.x - MX) / CELL), y = Math.floor((p.y - MY) / CELL); return x >= 0 && x < GW && y >= 0 && y < GH ? y * GW + x : -1; };
export const cellPoint = i => ({x: MX + (i % GW + 0.5) * CELL, y: MY + (Math.floor(i / GW) + 0.5) * CELL});
export const cardRect = d => ({x: 30 + d * 149, y: 494, w: 142, h: 132});
export const MAP_BTN = {save: {x: 30, y: 648, w: 330, h: 50}, rows: {x: 372, y: 648, w: 190, h: 50}, undo: {x: 574, y: 648, w: 194, h: 50}};

export function createMap({kit, D, stage, sound, state, hooks}) {
    const {draw, fx} = kit, dust = fx.createParticles({z: 20}); let hover = null, verdict = null, glow = 0;
    const J = () => verdict ??= judge(state.map);
    const land = D.sheet(GW * CELL, GH * CELL, g => {
        const rnd = D.seeded(41);
        for (let i = 0; i < GW * GH; i++) {
            const x = (i % GW) * CELL, y = Math.floor(i / GW) * CELL, nar = narVotes(i) > 50; g.fillStyle = ["#cfd9a6", "#c7d39b", "#d7dcae"][Math.floor(rnd() * 3)]; g.fillRect(x, y, CELL + 0.5, CELL + 0.5);
            if (rnd() < 0.6) { g.fillStyle = "rgba(196,176,92,.55)"; draw.roundRect(g, x + 8 + rnd() * 30, y + 6 + rnd() * 12, 26, 15, 3); g.fill(); g.strokeStyle = "rgba(120,100,40,.35)"; g.lineWidth = 1; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + 12 + k * 6, y + 8); g.lineTo(x + 12 + k * 6, y + 20); g.stroke(); } }
            for (let k = 0; k < 3; k++) { g.fillStyle = "#6f9450"; g.beginPath(); g.arc(x + 6 + rnd() * (CELL - 12), y + 8 + rnd() * 16, 4 + rnd() * 3, 0, 6.283); g.fill(); }
            // üç ev: dam rəngi səsin bölgüsünü göstərir (2 : 1)
            [[20, 62], [42, 52], [63, 64]].forEach(([a, b], k) => { const col = k === 0 ? FACE[nar ? "B" : "D"] : FACE[nar ? "D" : "B"]; const s = k === 0 ? 0.8 : 1.12; g.save(); g.translate(x + a, y + b); g.scale(s, s); g.fillStyle = "rgba(60,60,20,.25)"; g.beginPath(); g.ellipse(2, 10, 14, 3.5, 0, 0, 6.283); g.fill(); g.fillStyle = "#f7efdd"; g.fillRect(-9, -4, 18, 14); g.fillStyle = "#7d6a50"; g.fillRect(-2.5, 2, 5, 8); g.fillStyle = col.color; g.beginPath(); g.moveTo(-12, -3); g.lineTo(0, -14); g.lineTo(12, -3); g.fill(); g.fillStyle = "rgba(255,255,255,.22)"; g.beginPath(); g.moveTo(-12, -3); g.lineTo(0, -14); g.lineTo(-3, -3); g.fill(); g.restore(); });
        }
        g.strokeStyle = "rgba(90,100,50,.28)"; g.lineWidth = 1; for (let x = 1; x < GW; x++) { g.beginPath(); g.moveTo(x * CELL, 0); g.lineTo(x * CELL, GH * CELL); g.stroke(); } for (let y = 1; y < GH; y++) { g.beginPath(); g.moveTo(0, y * CELL); g.lineTo(GW * CELL, y * CELL); g.stroke(); }
    });
    const desk = D.sheet(stage.W, stage.H, g => { const gr = g.createLinearGradient(0, 0, 0, stage.H); gr.addColorStop(0, "#3c5560"); gr.addColorStop(1, "#263942"); g.fillStyle = gr; g.fillRect(0, 0, stage.W, stage.H); const l = g.createRadialGradient(400, 200, 40, 400, 200, 700); l.addColorStop(0, "rgba(255,240,205,.25)"); l.addColorStop(1, "rgba(255,240,205,0)"); g.fillStyle = l; g.fillRect(0, 0, stage.W, stage.H); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(MX - 8, MY - 4, GW * CELL + 22, GH * CELL + 20); g.fillStyle = "#f7efdd"; g.fillRect(MX - 10, MY - 10, GW * CELL + 20, GH * CELL + 20); });
    function paint(i) { if (i < 0 || state.map[i] === state.brush) return; state.map[i] = state.brush; verdict = null; sound?.play("tick", {volume: 0.4, pitch: 0.7 + state.brush * 0.12}); const p = cellPoint(i); dust.emit({x: p.x, y: p.y, count: 5, kind: "dot", spread: 6.283, speed: 70, life: 0.4, size: 3, color: DCOL[state.brush]}); }
    function targetAt(p) { const i = cellAt(p); if (i >= 0) return "cell:" + i; for (let d = 0; d < DISTRICTS; d++) if (inside(cardRect(d), p)) return "card:" + d; for (const k of Object.keys(MAP_BTN)) if (inside(MAP_BTN[k], p)) return k; return null; }
    function down(p) {
        const k = targetAt(p); if (!k) return null; if (k.startsWith("cell:")) { hooks.stroke(); const i0 = cellAt(p); paint(i0); let last = p; return {move(q) { const n = Math.max(1, Math.ceil(Math.hypot(q.x - last.x, q.y - last.y) / 20)); for (let i = 1; i <= n; i++) paint(cellAt({x: last.x + (q.x - last.x) * i / n, y: last.y + (q.y - last.y) * i / n})); last = q; }, up() { hooks.changed(); }}; }
        return {up(q) { if (targetAt(q) !== k) return; if (k.startsWith("card:")) hooks.brush(Number(k.slice(5))); else hooks[k](); }};
    }
    function draw1(g, t) {
        const j = J(); g.drawImage(desk, 0, 0, stage.W, stage.H); g.drawImage(land, MX, MY, GW * CELL, GH * CELL);
        for (let i = 0; i < state.map.length; i++) { const x = MX + (i % GW) * CELL, y = MY + Math.floor(i / GW) * CELL, d = state.map[i]; g.fillStyle = D.rgba(DCOL[d], d === state.brush ? 0.36 : 0.24); g.fillRect(x, y, CELL, CELL); }
        g.lineCap = "round"; for (const [w, c] of [[9, "rgba(255,255,255,.85)"], [4.5, "#2b2f3a"]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i < state.map.length; i++) { const x = i % GW, y = Math.floor(i / GW), X = MX + x * CELL, Y = MY + y * CELL; if (x < GW - 1 && state.map[i + 1] !== state.map[i]) { g.moveTo(X + CELL, Y); g.lineTo(X + CELL, Y + CELL); } if (y < GH - 1 && state.map[i + GW] !== state.map[i]) { g.moveTo(X, Y + CELL); g.lineTo(X + CELL, Y + CELL); } } g.stroke(); }
        for (let d = 0; d < DISTRICTS; d++) { const i = state.map.indexOf(d); if (i < 0) continue; const x = MX + (i % GW) * CELL + 17, y = MY + Math.floor(i / GW) * CELL + 17; g.fillStyle = DCOL[d]; g.beginPath(); g.arc(x, y, 13, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); D.text(g, String(d + 1), x, y + 5, {size: 15, weight: 800, color: "#fff", align: "center"}); }
        if (hover?.startsWith("cell:")) { const i = Number(hover.slice(5)); g.strokeStyle = DCOL[state.brush]; g.lineWidth = 4; g.strokeRect(MX + (i % GW) * CELL + 5, MY + Math.floor(i / GW) * CELL + 5, CELL - 10, CELL - 10); }
        j.list.forEach((q, d) => {
            const r = cardRect(d), on = state.brush === d, ok = q.cells === SIZE && q.joined; D.panel(g, r.x, r.y, r.w, r.h, on ? "#fffdf6" : "#ece5d4"); if (on) { g.strokeStyle = DCOL[d]; g.lineWidth = 4; draw.roundRect(g, r.x, r.y, r.w, r.h, 10); g.stroke(); } g.fillStyle = DCOL[d]; g.beginPath(); g.arc(r.x + 22, r.y + 23, 13, 0, 6.283); g.fill(); D.text(g, String(d + 1), r.x + 22, r.y + 28, {size: 15, weight: 800, color: "#fff", align: "center"});
            D.text(g, `${q.cells} / ${SIZE}`, r.x + 44, r.y + 28, {size: 16, weight: 800, color: q.cells === SIZE ? "#24652c" : "#a5311d"}); if (ok) { g.strokeStyle = "#24652c"; g.lineWidth = 3; g.beginPath(); g.moveTo(r.x + 112, r.y + 22); g.lineTo(r.x + 118, r.y + 28); g.lineTo(r.x + 129, r.y + 15); g.stroke(); }
            const share = q.cells ? q.nar / q.all : 0; g.fillStyle = FACE.B.color; draw.roundRect(g, r.x + 12, r.y + 46, r.w - 24, 16, 4); g.fill(); g.fillStyle = FACE.D.color; g.fillRect(r.x + 12, r.y + 46, (r.w - 24) * share, 16); g.fillStyle = "#fff"; g.fillRect(r.x + r.w / 2 - 1, r.y + 42, 2, 24);
            D.text(g, q.cells ? `Nar ${kit.fmt(share * 100, 1)} %` : "boşdur", r.x + 12, r.y + 84, {size: 14, color: "#5a4a36"}); if (!q.joined && q.cells) D.text(g, "bölünüb!", r.x + 12, r.y + 112, {size: 15, weight: 800, color: "#a5311d"}); else if (q.cells) { D.emblem(g, q.win ? "D" : "B", r.x + 24, r.y + 107, 12); D.text(g, q.win ? "Nar udur" : "Çinar udur", r.x + 42, r.y + 112, {size: 15, weight: 800, color: FACE[q.win ? "D" : "B"].dark}); }
        });
        D.button(g, MAP_BTN.save, j.valid ? "Xəritəni jurnala yaz" : "Hər dairədə 9 bitişik məntəqə olsun", {main: j.valid, off: !j.valid, hover: hover === "save", size: 16}); D.button(g, MAP_BTN.rows, "Sətirlərlə böl", {hover: hover === "rows"}); D.button(g, MAP_BTN.undo, "Geri al", {hover: hover === "undo", off: !state.undo.length});
        side(g, j, t); dust.draw(g);
    }
    function side(g, j, t) {
        D.panel(g, 800, 56, 384, 642); D.text(g, "Eyni səslər, başqa sərhəd", 820, 88, {size: 19, weight: 800}); D.wrap(g, "Hər məntəqədə 100 seçici var. İki Nar evi: 65 səs Nara, 35 səs Çinara, iki Çinar evi: əksinə.", 820, 114, 344, {size: 14});
        const bar = (y, title, a, b, la, lb) => { D.text(g, title, 820, y, {size: 15, weight: 800}); const w = 344; g.fillStyle = FACE.B.color; draw.roundRect(g, 820, y + 10, w, 34, 6); g.fill(); g.fillStyle = FACE.D.color; if (a > 0) { draw.roundRect(g, 820, y + 10, Math.max(12, w * a / (a + b)), 34, [6, 0, 0, 6]); g.fill(); } if (a > 0) D.text(g, la, 830, y + 33, {size: 16, weight: 800, color: "#fff"}); if (b > 0) D.text(g, lb, 1154, y + 33, {size: 16, weight: 800, color: "#fff", align: "right"}); g.strokeStyle = "#fff"; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(992, y + 8); g.lineTo(992, y + 46); g.stroke(); g.setLineDash([]); };
        bar(184, "Ölkə üzrə səslər", j.share, 100 - j.share, `Nar ${kit.fmt(j.share, 0)} %`, `Çinar ${kit.fmt(100 - j.share, 0)} %`); bar(266, "Dairələrin nəticəsi", j.nar, j.cinar, `${j.nar} yer`, `${j.cinar} yer`);
        for (let i = 0; i < 5; i++) { const x = 868 + i * 62, k = i < j.nar ? "D" : "B"; g.fillStyle = "rgba(60,40,20,.2)"; g.beginPath(); g.ellipse(x, 386, 22, 5, 0, 0, 6.283); g.fill(); D.emblem(g, k, x, 356 + (glow > 0 ? -Math.abs(Math.sin(t * 8 + i)) * 8 : 0), 23, {ring: true}); }
        const gap = Math.abs(j.gap); D.text(g, "Səmərəlilik fərqi", 820, 424, {size: 15, weight: 800}); D.text(g, `${kit.fmt(gap, 0)} %`, 1164, 426, {size: 22, weight: 800, color: gap > 8 ? "#a5311d" : "#24652c", align: "right"}); g.fillStyle = "#ddd2ba"; draw.roundRect(g, 820, 438, 344, 14, 7); g.fill(); const mid = 992, w = Math.min(168, gap * 3.4); g.fillStyle = j.gap > 0 ? FACE.D.color : FACE.B.color; g.fillRect(j.gap > 0 ? mid - w : mid, 440, w, 10); g.fillStyle = "#4a4236"; g.fillRect(mid - 1, 434, 2, 22);
        const y = D.wrap(g, gap < 1 ? "İtən səslər iki partiya arasında bərabərdir." : `Sərhəd ${j.gap > 0 ? "Narın" : "Çinarın"} xeyrinədir: o biri partiyanın səsi daha çox boşa gedir. ABŞ-də tədqiqatçıların təklif etdiyi hədd 8 %-dir.`, 820, 480, 344, {size: 14});
        D.text(g, "İki üsul", 820, y + 34, {size: 15, weight: 800}); D.wrap(g, "Yığmaq: rəqibin seçicilərini bir dairəyə topla, artıq səsləri itsin. Səpmək: onları hər dairəyə azlıq kimi payla.", 820, y + 56, 344, {size: 14});
    }
    return {update(dt) { dust.update(dt); glow -= dt; hover = stage.pointer.inside ? targetAt(stage.pointer) : null; }, targetAt, down, draw: draw1, judge: J, dirty() { verdict = null; }, cheer() { glow = 1.6; }, destroy() { dust.clear(); }};
}
