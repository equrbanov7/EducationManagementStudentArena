// «Doğruluq cədvəli» səhnəsi: solda p, q, r açarları, ortada düstur blokları və lampalar (naqillərdə «doğru» siqnalı axır),
// sağda sətir-sətir dolan cədvəl, aşağıda hökm lövhəsi.
import {SLOT_SHORT, VARS} from "./phil_truth_model.js";

const TAU = Math.PI * 2;
export const SWITCH = {x: 60, w: 170, h: 112, y: i => 128 + i * 150};
export const TABLE = {x: 690, y: 56, w: 482, head: 46, row: 56};
const BOX = {x: 320, w: 330, h: 96};
const ON = "#ffd35a", GOOD = "#3fc57a", BAD = "#e0604a";
export const switchAt = p => VARS.findIndex((_, i) => p.x >= SWITCH.x && p.x <= SWITCH.x + SWITCH.w && p.y >= SWITCH.y(i) && p.y <= SWITCH.y(i) + SWITCH.h);
/** Cədvəldə toxunulan sətir (yoxdursa −1). */
export const rowAt = (p, n) => { const i = Math.floor((p.y - TABLE.y - TABLE.head) / TABLE.row); return p.x >= TABLE.x && p.x <= TABLE.x + TABLE.w && i >= 0 && i < n ? i : -1; };
const boxY = (i, n) => 338 + (i - (n - 1) / 2) * 140 - BOX.h / 2;

export function createScene(kit) {
    const {draw, fx} = kit;
    function backdrop(g, t) {
        const bg = g.createLinearGradient(0, 0, 0, 720); bg.addColorStop(0, "#1b2733"); bg.addColorStop(1, "#111a23"); g.fillStyle = bg; g.fillRect(0, 0, 1200, 720);
        g.fillStyle = "rgba(255,255,255,.035)"; for (let x = 20; x < 1200; x += 40) for (let y = 20; y < 720; y += 40) g.fillRect(x, y, 2, 2);
        g.fillStyle = `rgba(255,211,90,${0.04 + 0.02 * Math.sin(t)})`; g.beginPath(); g.arc(150, 80, 150, 0, TAU); g.fill();
    }
    function fit(g, text, x, y, max, size, color, align = "left") {
        g.font = draw.font(size, 700); const w = +g.measureText(text).width || 0, k = w > max ? max / w : 1;
        if (k < 1) g.font = draw.font(Math.max(11, Math.floor(size * k)), 700);
        g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(text, x, y); g.textBaseline = "alphabetic";
    }
    function lamp(g, x, y, r, state, t) {   // state: true / false / null (hələ bilinmir)
        const col = state == null ? "#55636f" : state ? GOOD : BAD;
        if (state != null) { g.fillStyle = fx.rgba(col, 0.22 + 0.08 * Math.sin(t * 5)); g.beginPath(); g.arc(x, y, r * 1.7, 0, TAU); g.fill(); }
        g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2; g.stroke();
        g.fillStyle = "#fff"; g.font = draw.font(r, 800); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(state == null ? "?" : state ? "D" : "Y", x, y + 1); g.textBaseline = "alphabetic";
    }
    /** v: {env, names, slots: [{id, text, ok, out, uses: [ad]}], active, t, lever: {p,q,r} (0…1 animasiya)} */
    function machine(g, v) {
        const n = v.slots.length, t = v.t;
        // naqillər
        v.slots.forEach((s, i) => {
            const by = boxY(i, n) + BOX.h / 2;
            VARS.forEach((name, k) => {
                if (!s.uses.includes(name)) return;
                const sy = SWITCH.y(k) + SWITCH.h / 2, x0 = SWITCH.x + SWITCH.w, x1 = BOX.x, on = !!v.env[name];
                g.strokeStyle = on ? ON : "#4a5865"; g.lineWidth = on ? 4 : 3; g.beginPath(); g.moveTo(x0, sy); g.bezierCurveTo(x0 + 50, sy, x1 - 50, by, x1, by); g.stroke();
                if (on) for (let d = 0; d < 3; d++) { const u = (t * 0.7 + d / 3 + k * 0.13) % 1, a = 1 - u, bx = a * a * a * x0 + 3 * a * a * u * (x0 + 50) + 3 * a * u * u * (x1 - 50) + u * u * u * x1, by2 = a * a * a * sy + 3 * a * a * u * sy + 3 * a * u * u * by + u * u * u * by; g.fillStyle = "#fff6cf"; g.beginPath(); g.arc(bx, by2, 4.5, 0, TAU); g.fill(); }
            });
        });
        // açarlar
        VARS.forEach((name, k) => {
            const y = SWITCH.y(k), used = v.names.includes(name), on = !!v.env[name], lv = v.lever[name] ?? (on ? 1 : 0);
            g.globalAlpha = used ? 1 : 0.35;
            g.fillStyle = "#2b3a48"; draw.roundRect(g, SWITCH.x, y, SWITCH.w, SWITCH.h, 16); g.fill(); g.strokeStyle = on && used ? ON : "#52616f"; g.lineWidth = 3; g.stroke();
            g.fillStyle = "#fff"; g.font = "italic 700 46px Georgia, 'Times New Roman', serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, SWITCH.x + 42, y + SWITCH.h / 2);
            const tx = SWITCH.x + 86, tw = 64, ty = y + SWITCH.h / 2 - 17;
            g.fillStyle = fx.mix("#5c2f2a", "#2f6b4a", lv); draw.roundRect(g, tx, ty, tw, 34, 17); g.fill();
            g.fillStyle = "#f4f6f8"; g.beginPath(); g.arc(tx + 17 + lv * (tw - 34), ty + 17, 14, 0, TAU); g.fill();
            g.font = draw.font(15, 800); g.fillStyle = on ? "#9be7b9" : "#f3a797"; g.fillText(on ? "doğru" : "yalan", tx + tw / 2, y + SWITCH.h - 16);
            g.globalAlpha = 1; g.textBaseline = "alphabetic";
        });
        // düstur blokları
        v.slots.forEach((s, i) => {
            const y = boxY(i, n), act = s.id === v.active;
            g.fillStyle = act ? "#33475a" : "#263442"; draw.roundRect(g, BOX.x, y, BOX.w, BOX.h, 14); g.fill();
            g.strokeStyle = act ? fx.rgba("#7cc4ff", 0.7 + 0.3 * Math.sin(t * 4)) : "#4a5865"; g.lineWidth = act ? 3 : 2; g.stroke();
            g.font = draw.font(14, 700); g.fillStyle = "rgba(255,255,255,.6)"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(s.label, BOX.x + 16, y + 20); g.textBaseline = "alphabetic";
            fit(g, s.text || "…", BOX.x + 16, y + 58, BOX.w - 100, 30, s.ok ? "#fff" : "#ffb4a6");
            lamp(g, BOX.x + BOX.w - 44, y + BOX.h / 2, 24, s.ok ? s.out : null, t);
        });
    }
    /** v: {names, slots, rows: [{env, out}], seen (bit maskası), cur (cari sətir), marks: {i: "crit" | "bad"}, ready} */
    function table(g, v) {
        const T = TABLE, n = v.ready ? v.rows.length : 0, h = T.head + Math.max(1, n) * T.row + 12;
        g.fillStyle = "#f7f5ee"; draw.roundRect(g, T.x, T.y, T.w, h, 14); g.fill();
        if (!v.ready) { g.fillStyle = "#6b7280"; g.font = draw.font(18, 600); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Düstur hazır olanda cədvəl burada açılır", T.x + T.w / 2, T.y + h / 2); g.textBaseline = "alphabetic"; return; }
        const vw = 52, fw = (T.w - 24 - v.names.length * vw) / v.slots.length, x0 = T.x + 12, colX = j => (j < v.names.length ? x0 + j * vw + vw / 2 : x0 + v.names.length * vw + (j - v.names.length) * fw + fw / 2);
        g.textAlign = "center"; g.textBaseline = "middle";
        v.names.forEach((name, j) => { g.font = "italic 700 26px Georgia, 'Times New Roman', serif"; g.fillStyle = "#22313d"; g.fillText(name, colX(j), T.y + T.head / 2 + 2); });
        v.slots.forEach((s, j) => fit(g, v.slots.length === 1 ? s.text : SLOT_SHORT[s.id], colX(v.names.length + j), T.y + T.head / 2 + 2, fw - 10, 20, "#22313d", "center"));
        g.strokeStyle = "#22313d"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, T.y + T.head); g.lineTo(T.x + T.w - 12, T.y + T.head); g.moveTo(x0 + v.names.length * vw, T.y + 8); g.lineTo(x0 + v.names.length * vw, T.y + h - 8); g.stroke();
        v.rows.forEach((r, i) => {
            const y = T.y + T.head + i * T.row, open = (v.seen >> i) & 1, mark = open ? v.marks[i] : null;
            if (i === v.cur) { g.fillStyle = "rgba(124,196,255,.3)"; draw.roundRect(g, x0 - 6, y + 3, T.w - 12, T.row - 6, 8); g.fill(); }
            if (mark) { g.strokeStyle = mark === "bad" ? BAD : "#c79a2a"; g.lineWidth = 3; draw.roundRect(g, x0 - 6, y + 3, T.w - 12, T.row - 6, 8); g.stroke(); }
            g.textAlign = "center"; g.textBaseline = "middle";
            v.names.forEach((name, j) => { g.font = draw.font(20, 700); g.fillStyle = r.env[name] ? "#1d7a48" : "#b0402c"; g.fillText(r.env[name] ? "D" : "Y", colX(j), y + T.row / 2); });
            r.out.forEach((val, j) => {
                const x = colX(v.names.length + j), cy = y + T.row / 2;
                if (!open) { g.fillStyle = "#c9c4b5"; g.beginPath(); g.arc(x, cy, 6, 0, TAU); g.fill(); return; }
                g.fillStyle = val ? GOOD : BAD; g.beginPath(); g.arc(x, cy, 18, 0, TAU); g.fill();
                g.fillStyle = "#fff"; g.font = draw.font(19, 800); g.fillText(val ? "D" : "Y", x, cy + 1);
            });
        });
        g.textBaseline = "alphabetic";
    }
    function banner(g, text, kind, t) {
        const col = kind === "good" ? "#1f5f3d" : kind === "bad" ? "#6a2a22" : kind === "error" ? "#5c4a1c" : "#263442";
        g.fillStyle = col; draw.roundRect(g, 40, 628, 1120, 68, 16); g.fill();
        if (kind === "good") { g.strokeStyle = fx.rgba("#7df0aa", 0.5 + 0.5 * Math.sin(t * 4)); g.lineWidth = 3; g.stroke(); }
        fit(g, text, 600, 662, 1080, 21, "#fff", "center");
    }
    function title(g, text) { g.font = draw.font(20, 700); g.fillStyle = "rgba(255,255,255,.85)"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(text, 60, 76); g.font = draw.font(14, 600); g.fillStyle = "rgba(255,255,255,.55)"; g.fillText("D — doğru, Y — yalan", 60, 102); g.textBaseline = "alphabetic"; }
    return {backdrop, machine, table, banner, title};
}
