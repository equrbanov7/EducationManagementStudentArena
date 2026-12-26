// «Sərbəst otaq» divarının rəsmi: kərpic, rəng sıçrayışı, yazı. Yalnız 2D canvas; ölçülər 2400×1200 şərti vahiddədir.
// Sıçrayışın forması hərəkətin id-sindən alınır: hamı eyni divarı görür, server forma saxlamır.
export const W = 2400, H = 1200;
/** Server açarı → [ad, rəng]. Siyahı apps/labs/exhibition/free_wall.py ilə eynidir. */
export const COLORS = {
    red: ["Qırmızı", "#d3262b"], orange: ["Narıncı", "#ef7a17"], yellow: ["Sarı", "#f6c619"], green: ["Yaşıl", "#2f9e44"], teal: ["Firuzəyi", "#12959b"],
    blue: ["Mavi", "#1f62d0"], purple: ["Bənövşəyi", "#7a3fc4"], pink: ["Çəhrayı", "#e84d8f"], white: ["Ağ", "#ffffff"], black: ["Qara", "#1d1b19"],
};
export const SIZES = {small: ["Kiçik", 42, 58], medium: ["Orta", 62, 92], large: ["Böyük", 92, 132]};      // ad, yazı, sıçrayış
export const LOOKS = {marker: "Marker", spray: "Sprey", chalk: "Təbaşir"};
const FONTS = {marker: "italic 700", spray: "900", chalk: "600"}, FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';
const MARGIN = 34, WRAP = 1150;

/** Sətirdən alınan təsadüfi ədədlər: eyni id həmişə eyni ardıcıllıqdır. */
export function rng(seed) {
    let a = 2166136261;
    for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function drawWall(c) {
    const r = rng("divar");
    c.fillStyle = "#d8d0c3"; c.fillRect(0, 0, W, H);
    const bw = 120, bh = 48;
    for (let row = 0, y = 0; y < H; row++, y += bh) for (let x = row % 2 ? -bw / 2 : 0; x < W; x += bw) {
        const light = 88 + r() * 5;
        c.fillStyle = `hsl(${32 + r() * 8} ${14 + r() * 8}% ${light}%)`; c.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        c.fillStyle = "rgba(255,255,255,.5)"; c.fillRect(x + 2, y + 2, bw - 4, 2);
        c.fillStyle = "rgba(90,70,45,.13)"; c.fillRect(x + 2, y + bh - 5, bw - 4, 3);
    }
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(80,62,40,${0.03 + r() * 0.07})`; c.fillRect(r() * W, r() * H, 1 + r() * 4, 1 + r() * 3); }
    const shade = c.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, "rgba(60,45,25,.10)"); shade.addColorStop(0.2, "rgba(60,45,25,0)"); shade.addColorStop(1, "rgba(60,45,25,.13)");
    c.fillStyle = shade; c.fillRect(0, 0, W, H);
}

const disc = (c, x, y, r) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); };
/** Rəng ləkəsi: gövdə, şüalar, damcılar və aşağı axan izlər. `t` 0…1: axmanın gedişi. */
export function drawSplash(c, mark, t = 1) {
    const r = rng(mark.id), base = SIZES[mark.size]?.[2] || 92, x = mark.x * W, y = mark.y * H, grow = 0.55 + 0.45 * Math.min(1, t * 5);
    c.save(); c.translate(x, y); c.fillStyle = COLORS[mark.color]?.[1] || "#1d1b19"; c.beginPath();
    const points = 26, rim = Array.from({length: points}, (_, i) => base * grow * (0.72 + r() * 0.3 + (i % 3 ? 0 : r() * 0.35)));
    for (let i = 0; i <= points; i++) {
        const at = k => { const a = ((k % points) / points) * Math.PI * 2; return [Math.cos(a) * rim[k % points], Math.sin(a) * rim[k % points]]; };
        const [ax, ay] = at(i), [bx, by] = at(i + 1);
        if (i) c.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2); else c.moveTo((ax + bx) / 2, (ay + by) / 2);
    }
    for (let i = 0; i < 30; i++) {
        const a = r() * Math.PI * 2, far = base * grow * (1.05 + r() * r() * 1.5), size = base * (0.025 + r() * 0.09) * (2.6 - far / base) * 0.7;
        disc(c, Math.cos(a) * far, Math.sin(a) * far, Math.max(1.5, size));
    }
    c.fill();
    const run = 1 - (1 - t) ** 3;
    for (let i = 0; i < 4; i++) {
        const dx = (r() - 0.5) * base * 1.25, w = base * (0.05 + r() * 0.07), len = base * (0.7 + r() * 1.7) * run;
        c.beginPath(); c.roundRect(dx - w / 2, 0, w, base * 0.5 + len, w / 2); disc(c, dx, base * 0.5 + len - w * 0.2, w * 0.72); c.fill();
    }
    c.globalAlpha = 0.22; c.fillStyle = mark.color === "white" ? "#b9ae9c" : "#fff";
    c.beginPath(); c.ellipse(-base * 0.25, -base * 0.3, base * 0.26, base * 0.11, -0.6, 0, 7); c.fill();
    if (mark.color === "white") { c.globalAlpha = 0.35; c.beginPath(); c.arc(0, 0, base * 0.66, 0.2, 2.6); c.strokeStyle = "#b9ae9c"; c.lineWidth = 4; c.stroke(); }
    c.restore();
}

/** Uçan rəng topu: aşağıdan (baxanın əlindən) nişana. */
export function drawBall(c, mark, t) {
    const x = W / 2 + (mark.x * W - W / 2) * t, y = H + 60 + (mark.y * H - H - 60) * t - Math.sin(t * Math.PI) * 170, r = 62 - 34 * t;
    c.fillStyle = COLORS[mark.color][1]; c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 3;
    c.beginPath(); disc(c, x, y, r); c.fill(); c.stroke();
    c.beginPath(); for (let i = 1; i < 5; i++) disc(c, x + (W / 2 - x) * 0.03 * i, y + 26 * i, r * (0.42 - i * 0.07)); c.fill();
}

const fontOf = mark => `${FONTS[mark.look] || FONTS.marker} ${SIZES[mark.size]?.[1] || 62}px ${mark.look === "chalk" ? 'Georgia, "Times New Roman", serif' : FAMILY}`;
/** Uzun yazı sətirlərə bölünür, boşluqsuz uzun söz hərflə kəsilir. */
export function wrap(text, fits) {
    const lines = [];
    let line = "";
    for (let word of text.split(" ")) {
        if (line && fits(`${line} ${word}`)) { line += ` ${word}`; continue; }
        if (line) { lines.push(line); line = ""; }
        while (!fits(word) && word.length > 1) { let n = word.length - 1; while (n > 1 && !fits(word.slice(0, n))) n--; lines.push(word.slice(0, n)); word = word.slice(n); }
        line = word;
    }
    return line ? [...lines, line] : lines;
}
/** Yazının divardakı yeri: çərçivə həmişə divarın içində qalır. */
export function layoutText(c, mark) {
    const px = SIZES[mark.size]?.[1] || 62;
    c.font = fontOf(mark);
    const lines = wrap(mark.text, s => c.measureText(s).width <= WRAP), w = Math.max(...lines.map(s => c.measureText(s).width)) + px * 0.3, h = lines.length * px * 1.18;
    return {id: mark.id, lines, px, w, h, x: clamp(mark.x * W - w / 2, MARGIN, W - MARGIN - w), y: clamp(mark.y * H - h / 2, MARGIN, H - MARGIN - h)};
}
export function drawText(c, mark, box = layoutText(c, mark)) {
    const color = COLORS[mark.color]?.[1] || "#1d1b19", pale = ["white", "yellow"].includes(mark.color), r = rng(mark.id || mark.text);
    c.save(); c.font = fontOf(mark); c.textBaseline = "middle"; c.textAlign = "center"; c.lineJoin = "round";
    const each = fn => box.lines.forEach((line, i) => fn(line, box.x + box.w / 2, box.y + (i + 0.5) * box.px * 1.18));
    // Haşiyə: yazı istənilən rəngin üstündə oxunur.
    c.strokeStyle = pale ? "rgba(29,27,25,.92)" : "rgba(255,253,248,.94)"; c.lineWidth = box.px * (mark.look === "spray" ? 0.2 : 0.15);
    each((s, x, y) => c.strokeText(s, x, y));
    c.fillStyle = color;
    if (mark.look === "spray") {
        c.shadowColor = color; c.shadowBlur = box.px * 0.16; each((s, x, y) => c.fillText(s, x, y)); c.shadowBlur = 0;
        c.globalAlpha = 0.5; c.beginPath();
        for (let i = 0; i < 46; i++) disc(c, box.x + r() * box.w, box.y + r() * box.h, 1 + r() * 2.6);
        c.fill(); c.globalAlpha = 1;
    }
    each((s, x, y) => c.fillText(s, x, y));
    if (mark.look === "chalk") {
        c.globalCompositeOperation = "source-atop"; c.globalAlpha = 0.32; c.strokeStyle = pale ? "#8c8272" : "#fff"; c.lineWidth = 1.6; c.beginPath();
        c.rect(box.x, box.y, box.w, box.h); c.clip(); c.beginPath();
        each((s, x, y) => { for (let dx = -box.w / 2; dx < box.w / 2; dx += 9) { const k = r() * 6; c.moveTo(x + dx + k, y - box.px * 0.42); c.lineTo(x + dx + k - 12, y + box.px * 0.42); } });
        c.globalAlpha = 0.14; c.stroke();
    }
    c.restore();
}
export const hit = (boxes, x, y, pad = 14) => boxes.findLast(b => x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad);
/** Yeni yazı başqa yazını örtürmü (bir az toxunmaq olar). */
export const covers = (boxes, box) => boxes.some(b => Math.min(b.x + b.w, box.x + box.w) - Math.max(b.x, box.x) > 24 && Math.min(b.y + b.h, box.y + box.h) - Math.max(b.y, box.y) > box.px * 0.35);
