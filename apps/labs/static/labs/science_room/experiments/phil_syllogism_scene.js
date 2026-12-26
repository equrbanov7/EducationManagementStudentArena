// «Sillogizm və Venn dairələri» səhnəsi: solda üç dairə (S, M, P) — ştrix və x işarələri, yuxarıda müqəddimələr və nəticə lampası,
// sağda 256 formanın xəritəsi (16 müqəddimə cütü × 4 fiqur × 4 nəticə): yoxlanan forma yaşıl (keçərli) və ya qırmızı yanır.
import * as M from "./phil_syllogism_model.js";

const TAU = Math.PI * 2;
export const R = 140;
export const CIRC = [[M.S, {x: 290, y: 474, name: "S", color: "#2f7fb5"}], [M.M, {x: 370, y: 326, name: "M", color: "#8a5a9a"}], [M.P, {x: 450, y: 474, name: "P", color: "#c0622d"}]];
export const GRID = {x: 784, y: 168, cell: 23};
/** Nöqtənin düşdüyü sahə (bit maskası); 0 — dairələrdən kənar. */
export function regionAt(p) { let r = 0; for (const [bit, c] of CIRC) if (Math.hypot(p.x - c.x, p.y - c.y) <= R) r |= bit; return r; }
/** Hər sahənin ağırlıq mərkəzi (işarə və x üçün) — torla seçmə. */
export const CENTER = (() => {
    const acc = {};
    for (let x = 140; x <= 600; x += 5) for (let y = 180; y <= 620; y += 5) { const r = regionAt({x, y}); if (!r) continue; const a = (acc[r] ??= [0, 0, 0]); a[0] += x; a[1] += y; a[2]++; }
    return Object.fromEntries(Object.entries(acc).map(([r, a]) => [r, {x: a[0] / a[2], y: a[1] / a[2]}]));
})();
/** Xəritədə formanın xanası: sətir — müqəddimə cütü, sütun — fiqur və nəticə. */
export function gridCell(f) {
    const t = M.TYPES, row = t.indexOf(f.major.type) * 4 + t.indexOf(f.minor.type), col = (f.fig - 1) * 4 + t.indexOf(f.concl.type);
    return {row, col, x: GRID.x + col * GRID.cell + Math.floor(col / 4) * 6, y: GRID.y + row * GRID.cell};
}

export function createScene(kit) {
    const {draw, fx} = kit;
    function clipRegion(g, r) {
        for (const [bit, c] of CIRC) if (r & bit) { g.beginPath(); g.arc(c.x, c.y, R, 0, TAU); g.clip(); }
        for (const [bit, c] of CIRC) if (!(r & bit)) { g.beginPath(); g.rect(0, 0, 1200, 720); g.arc(c.x, c.y, R, 0, TAU); g.clip("evenodd"); }
    }
    function backdrop(g, t) {
        const wall = g.createLinearGradient(0, 0, 0, 720); wall.addColorStop(0, "#f3efe4"); wall.addColorStop(1, "#ddd5c2"); g.fillStyle = wall; g.fillRect(0, 0, 1200, 720);
        // lövhə (dairələr üçün) və sağdakı xəritə lövhəsi
        g.fillStyle = "#fbfaf5"; draw.roundRect(g, 28, 164, 684, 532, 18); g.fill(); g.strokeStyle = "#b9ac8f"; g.lineWidth = 3; g.stroke();
        g.fillStyle = "#22313d"; draw.roundRect(g, 736, 24, 440, 672, 18); g.fill();
        g.strokeStyle = "rgba(120,100,60,.12)"; g.lineWidth = 1;
        for (let x = 60; x < 700; x += 32) { g.beginPath(); g.moveTo(x, 172); g.lineTo(x, 688); g.stroke(); }
        for (let y = 196; y < 690; y += 32) { g.beginPath(); g.moveTo(36, y); g.lineTo(704, y); g.stroke(); }
        g.fillStyle = `rgba(255,255,255,${0.05 + 0.03 * Math.sin(t * 0.8)})`; g.beginPath(); g.arc(1120, 60, 120, 0, TAU); g.fill();
    }
    /** Müqəddimələr və nəticə (yuxarı lövhəcik). lamp: nəticə diaqramdan oxunurmu. */
    function premises(g, f, lamp, t) {
        g.fillStyle = "#22313d"; draw.roundRect(g, 28, 24, 684, 128, 16); g.fill();
        const rows = [["Böyük müqəddimə", f.major, "#f1c27d"], ["Kiçik müqəddimə", f.minor, "#9fd0f0"], ["Nəticə", f.concl, "#ffffff"]];
        g.textBaseline = "middle";
        rows.forEach(([label, prop, color], i) => {
            const y = 48 + i * 38;
            g.textAlign = "left"; g.font = draw.font(15, 600); g.fillStyle = "rgba(255,255,255,.62)"; g.fillText(label, 48, y);
            g.font = draw.font(22, 700); g.fillStyle = color; g.fillText((i === 2 ? "∴ " : "") + M.sentence(prop), 210, y);
            g.font = draw.font(17, 800); g.fillStyle = "rgba(255,255,255,.5)"; g.textAlign = "right"; g.fillText(prop.type, 596, y);
        });
        g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(48, 105); g.lineTo(600, 105); g.stroke();
        // nəticə lampası
        const glow = lamp ? 0.75 + 0.25 * Math.sin(t * 5) : 0.25, col = lamp ? "#57d98a" : "#6b7783";
        g.fillStyle = fx.rgba(col, 0.25 * glow); g.beginPath(); g.arc(658, 88, 34, 0, TAU); g.fill();
        g.fillStyle = col; g.beginPath(); g.arc(658, 88, 20, 0, TAU); g.fill(); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2; g.stroke();
        g.fillStyle = "#fff"; g.font = draw.font(13, 700); g.textAlign = "center"; g.fillText(lamp ? "çıxır" : "çıxmır", 658, 130); g.textBaseline = "alphabetic";
    }
    /** Dairələr, ştrix, x işarələri. hover — göstəricinin altındakı sahə; flash — yoxlamadan sonrakı parıltı (0…1). */
    function venn(g, d, {hover = 0, drag = 0, t = 0, flash = 0, ok = true} = {}) {
        for (const [, c] of CIRC) { g.fillStyle = fx.rgba(c.color, 0.1); g.beginPath(); g.arc(c.x, c.y, R, 0, TAU); g.fill(); }
        for (const r of [hover, drag]) if (r) { g.save(); clipRegion(g, r); g.fillStyle = "rgba(255,214,102,.45)"; g.fillRect(120, 170, 520, 470); g.restore(); }
        for (const r of d.shade) {
            g.save(); clipRegion(g, r); g.fillStyle = "rgba(60,72,84,.2)"; g.fillRect(120, 170, 520, 470);
            g.strokeStyle = "rgba(40,50,62,.82)"; g.lineWidth = 2.2; g.beginPath();
            for (let k = -480; k < 560; k += 13) { g.moveTo(120 + k, 640); g.lineTo(120 + k + 470, 170); }
            g.stroke(); g.restore();
        }
        if (flash > 0) for (const [, c] of CIRC) { g.strokeStyle = fx.rgba(ok ? "#2fae66" : "#d4573e", flash); g.lineWidth = 6 + 14 * (1 - flash); g.beginPath(); g.arc(c.x, c.y, R + 14 * (1 - flash), 0, TAU); g.stroke(); }
        for (const [, c] of CIRC) { g.strokeStyle = c.color; g.lineWidth = 4; g.beginPath(); g.arc(c.x, c.y, R, 0, TAU); g.stroke(); }
        g.textAlign = "center"; g.textBaseline = "middle"; g.font = draw.font(34, 800);
        for (const [, c] of CIRC) { const dx = c.name === "S" ? -122 : c.name === "P" ? 122 : -150, dy = c.name === "M" ? -100 : 110; g.fillStyle = c.color; g.fillText(c.name, c.x + dx, c.y + dy); }
        for (const grp of d.xs) {
            const a = CENTER[grp[0]], b = CENTER[grp[1] ?? grp[0]], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, s = 13 + Math.sin(t * 4) * 1.2;
            g.strokeStyle = "#c62828"; g.lineCap = "round";
            if (grp.length === 2) { g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]); for (const q of [a, b]) { g.beginPath(); g.arc(q.x, q.y, 5, 0, TAU); g.stroke(); } }
            g.lineWidth = 6; g.beginPath(); g.moveTo(x - s, y - s); g.lineTo(x + s, y + s); g.moveTo(x + s, y - s); g.lineTo(x - s, y + s); g.stroke();
        }
        g.textBaseline = "alphabetic";
    }
    /** 256 formanın xəritəsi. checked: {ad: 1}; cur — cari forma. */
    function atlas(g, checked, cur, found, t) {
        const T = M.TYPES, c = GRID.cell;
        g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "middle"; g.font = draw.font(19, 700); g.fillText("256 formanın xəritəsi", 760, 50);
        g.font = draw.font(14, 600); g.fillStyle = "rgba(255,255,255,.7)"; g.fillText("sütun: fiqur və nəticə · sətir: müqəddimələr", 760, 76);
        g.textAlign = "center";
        for (let fig = 0; fig < 4; fig++) {
            const x0 = GRID.x + fig * (4 * c + 6);
            g.font = draw.font(14, 700); g.fillStyle = cur.fig === fig + 1 ? "#ffd97a" : "rgba(255,255,255,.75)"; g.fillText(`${fig + 1}-ci fiqur`, x0 + 2 * c, 112);
            g.font = draw.font(14, 700); for (let k = 0; k < 4; k++) { g.fillStyle = cur.fig === fig + 1 && cur.concl.type === T[k] ? "#ffd97a" : "rgba(255,255,255,.6)"; g.fillText(T[k], x0 + k * c + c / 2, 146); }
        }
        const curRow = T.indexOf(cur.major.type) * 4 + T.indexOf(cur.minor.type);
        for (let row = 0; row < 16; row++) { g.font = draw.font(14, 700); g.fillStyle = row === curRow ? "#ffd97a" : "rgba(255,255,255,.6)"; g.fillText(T[row >> 2] + T[row & 3], 762, GRID.y + row * c + c / 2); }
        for (const f of M.allForms()) {
            const q = gridCell(f), hit = checked[f.name];
            g.fillStyle = !hit ? "rgba(255,255,255,.09)" : M.valid(f) ? "#3fc57a" : "#d4573e"; draw.roundRect(g, q.x + 1.5, q.y + 1.5, c - 3, c - 3, 4); g.fill();
        }
        const q = gridCell(cur); g.strokeStyle = fx.rgba("#ffd97a", 0.6 + 0.4 * Math.sin(t * 5)); g.lineWidth = 3; draw.roundRect(g, q.x - 1, q.y - 1, c + 2, c + 2, 5); g.stroke();
        const y = GRID.y + 16 * c + 30;
        g.textAlign = "left"; g.font = draw.font(17, 700); g.fillStyle = "#3fc57a"; g.fillText(`■ keçərli: ${found} / ${M.VALID_TOTAL}`, 760, y);
        g.fillStyle = "#f08a74"; g.fillText(`■ keçərsiz: ${Object.keys(checked).length - found}`, 960, y);
        g.textBaseline = "alphabetic";
    }
    /** Yoxlamanın hökmü (xəritənin altında, sətirlərə bölünür). */
    function verdict(g, text, ok) {
        if (!text) return;
        g.font = draw.font(16, 600); g.fillStyle = ok ? "#b9f3cf" : "#ffd0c4"; g.textAlign = "left"; g.textBaseline = "middle";
        let line = "", y = 592; const out = [];
        for (const w of text.split(" ")) { const next = line ? line + " " + w : w; if (line && g.measureText(next).width > 400) { out.push(line); line = w; } else line = next; }
        if (line) out.push(line);
        for (const s of out.slice(0, 5)) { g.fillText(s, 760, y); y += 22; }
        g.textBaseline = "alphabetic";
    }
    return {backdrop, premises, venn, atlas, verdict};
}
