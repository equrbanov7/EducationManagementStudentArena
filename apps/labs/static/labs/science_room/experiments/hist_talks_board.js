// «Danışıqlar masası» · vasitəçinin sağ tərəfi: fayda xəritəsi (paketlər, Pareto sərhədi, hədlər) və sual dəftəri.
import {COUNTRY, ISSUES, SIDES, known, nashProduct} from "./hist_talks_model.js";

const MAP = {x: 836, y: 92, w: 324, h: 290};
export const U0 = 10;                                           // oxların başlanğıcı, xal
const X = z => MAP.x + (z - U0) / (100 - U0) * MAP.w, Y = l => MAP.y + MAP.h - (l - U0) / (100 - U0) * MAP.h;
const NOTE = {x: 790, y: 424, w: 390, h: 284};
export const cellRect = (s, n) => ({x: s === "Z" ? 902 : 1040, y: 466 + n * 40, w: 132, h: 36});
export const starRect = (s, n) => { const c = cellRect(s, n); return {x: c.x + 97, y: c.y, w: 35, h: 36}; };
export const batnaRect = s => ({x: s === "Z" ? 902 : 1040, y: 630, w: 132, h: 40});
const inside = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export function createBoard({kit, S}) {
    const {draw, fx} = kit, {text, button} = S;
    let cloud = null, cloudFor = null;
    function cloudImage(an) {
        if (cloudFor === an) return cloud;
        cloudFor = an; cloud = document.createElement("canvas"); cloud.width = MAP.w * 2; cloud.height = MAP.h * 2; const g = cloud.getContext("2d"); g.scale(2, 2); g.translate(-MAP.x, -MAP.y);
        for (const q of an.all) { g.fillStyle = q.p.post === 24 ? "rgba(214,178,98,.5)" : "rgba(150,160,150,.26)"; g.beginPath(); g.arc(X(q.z), Y(q.l), 1.7, 0, 6.283); g.fill(); }
        return cloud;
    }
    function star(g, x, y, r, on) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); if (on) { g.fillStyle = "#e0a11b"; g.fill(); } g.strokeStyle = on ? "#7a5204" : "rgba(90,66,30,.6)"; g.lineWidth = 1.6; g.stroke(); }

    function payoff(g, {an, open, est, rows, told, cs, t, progress}) {
        g.fillStyle = "rgba(0,0,0,.3)"; draw.roundRect(g, 794, 30, 390, 384, 12); g.fill(); g.fillStyle = "#14262b"; draw.roundRect(g, 790, 24, 390, 388, 12); g.fill(); g.strokeStyle = "#8c6227"; g.lineWidth = 4; g.stroke();
        text(g, "Fayda xəritəsi", 1160, 52, {size: 17, weight: 800, color: "#fff2d2", align: "right"}); text(g, `↑ ${COUNTRY.L.name}, xal`, 808, 76, {size: 14, color: "#9ad4e6"});
        g.fillStyle = "#0d1b1f"; g.fillRect(MAP.x, MAP.y, MAP.w, MAP.h); g.lineWidth = 1;
        for (let v = 20; v <= 100; v += 20) { g.strokeStyle = "rgba(180,210,210,.13)"; g.beginPath(); g.moveTo(X(v), MAP.y); g.lineTo(X(v), MAP.y + MAP.h); g.moveTo(MAP.x, Y(v)); g.lineTo(MAP.x + MAP.w, Y(v)); g.stroke(); text(g, String(v), X(v), MAP.y + MAP.h + 17, {size: 13, color: "#b8c9c6", align: v === 100 ? "right" : "center"}); text(g, String(v), MAP.x - 6, Y(v) + (v === 100 ? 11 : 5), {size: 13, color: "#b8c9c6", align: "right"}); }
        text(g, `${COUNTRY.Z.name}, xal →`, 1160, 76, {size: 14, color: "#ffb79a", align: "right"});
        g.save(); g.beginPath(); g.rect(MAP.x, MAP.y, MAP.w, MAP.h); g.clip();
        const rz = told.Z?.value, rl = told.L?.value;
        if (rz != null && rl != null) { g.fillStyle = "rgba(108,190,120,.14)"; g.fillRect(X(rz), MAP.y, MAP.x + MAP.w - X(rz), Y(rl) - MAP.y); }
        if (open) {
            g.drawImage(cloudImage(an), MAP.x, MAP.y, MAP.w, MAP.h); g.strokeStyle = "#ffd46b"; g.lineWidth = 2.6; g.lineJoin = "round"; g.beginPath(); for (const f of an.front) g.lineTo(X(f.z), Y(f.l)); g.stroke();
            if (told.Z?.honest && told.L?.honest) { const P = nashProduct(est.Z.mid, est.L.mid, cs.r); if (P > 1) { g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1.6; g.setLineDash([5, 5]); g.beginPath(); for (let z = cs.r.Z + 2; z <= 100; z += 1.5) g.lineTo(X(z), Y(cs.r.L + P / (z - cs.r.Z))); g.stroke(); g.setLineDash([]); } }
        }
        g.lineWidth = 2; if (rz != null) { g.strokeStyle = COUNTRY.Z.color; g.setLineDash(told.Z.honest ? [] : [5, 5]); g.beginPath(); g.moveTo(X(rz), MAP.y); g.lineTo(X(rz), MAP.y + MAP.h); g.stroke(); } if (rl != null) { g.strokeStyle = "#4fb0cf"; g.setLineDash(told.L.honest ? [] : [5, 5]); g.beginPath(); g.moveTo(MAP.x, Y(rl)); g.lineTo(MAP.x + MAP.w, Y(rl)); g.stroke(); } g.setLineDash([]);
        rows.slice(-8).forEach((r, i, a) => { g.globalAlpha = 0.45 + 0.55 * (i + 1) / a.length; g.fillStyle = r.ok ? "#74d081" : "#ef7b5d"; g.beginPath(); g.arc(X(r.z), Y(r.l), 6, 0, 6.283); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.stroke(); }); g.globalAlpha = 1;
        // masadakı paket: çəkilər bilinmədikcə bulanıq ləkə
        const cx = X(est.Z.mid), cy = Y(est.L.mid), rx = Math.max(9, (X(est.Z.hi) - X(est.Z.lo)) / 2), ry = Math.max(9, (Y(est.L.lo) - Y(est.L.hi)) / 2), exact = est.Z.exact && est.L.exact;
        g.fillStyle = "rgba(255,246,214,.13)"; g.strokeStyle = "rgba(255,246,214,.75)"; g.lineWidth = 1.6; g.setLineDash(exact ? [] : [6, 5]); g.beginPath(); g.ellipse(cx, cy, rx + Math.sin(t * 2.4) * 1.5, ry + Math.sin(t * 2.4) * 1.5, 0, 0, 6.283); g.fill(); g.stroke(); g.setLineDash([]); g.fillStyle = "#fff6d6"; g.beginPath(); g.arc(cx, cy, 4, 0, 6.283); g.fill(); g.restore();
        if (!open) { draw.tag(g, `Bütün paketlər üçün: səbəb ${progress.why}/8, təklif ${progress.offers}/2`, 998, MAP.y + 18, {size: 13, bg: "rgba(255,246,214,.93)", color: "#38290f"}); }
        else text(g, "Pareto sərhədi", MAP.x + 10, MAP.y + MAP.h - 12, {size: 14, color: "#ffd46b"});
    }
    function notebook(g, {cs, asked, stars, told, hover}) {
        g.fillStyle = "rgba(0,0,0,.3)"; draw.roundRect(g, NOTE.x + 4, NOTE.y + 5, NOTE.w, NOTE.h, 10); g.fill(); g.fillStyle = "#fbf4e2"; draw.roundRect(g, NOTE.x, NOTE.y, NOTE.w, NOTE.h, 10); g.fill();
        text(g, "Sual ver:", NOTE.x + 14, NOTE.y + 28, {size: 15, weight: 800}); for (const s of SIDES) text(g, COUNTRY[s].name, cellRect(s, 0).x + 48, NOTE.y + 28, {size: 15, weight: 800, color: COUNTRY[s].color, align: "center"});
        ISSUES.forEach((i, n) => {
            text(g, i.name, NOTE.x + 14, cellRect("Z", n).y + 23, {size: 13.5});
            for (const s of SIDES) {
                const c = cellRect(s, n), a = asked[s][i.id], k = `ask:${s}:${i.id}`, col = COUNTRY[s].color; g.fillStyle = hover === k ? "#fff" : "#f1e5c8"; draw.roundRect(g, c.x, c.y, 93, 36, 7); g.fill(); g.strokeStyle = hover === k ? col : "rgba(110,80,36,.4)"; g.lineWidth = 1.4; g.stroke();
                const [lo, hi] = known(cs, s, i.id, a), px = v => c.x + 7 + v / 60 * 79; if (a) { g.fillStyle = "rgba(90,66,30,.16)"; draw.roundRect(g, c.x + 7, c.y + 22, 79, 8, 4); g.fill(); g.fillStyle = fx.rgba(col, a === 2 ? 1 : 0.55); draw.roundRect(g, a === 2 ? c.x + 7 : px(lo), c.y + 22, Math.max(6, a === 2 ? px(hi) - c.x - 7 : px(hi) - px(lo)), 8, 4); g.fill(); }
                text(g, a === 0 ? "vacibdir?" : a === 1 ? `${Math.round(lo)}–${Math.round(hi)}, niyə?` : `${hi} xal`, c.x + 46, a ? c.y + 16 : c.y + 23, {size: 13, weight: a === 2 ? 800 : 600, color: a === 2 ? col : "#4b3a26", align: "center"});
                star(g, c.x + 114, c.y + 18, 11 + (hover === `star:${s}:${i.id}` ? 2 : 0), stars[s] === i.id);
            }
        });
        text(g, "Alınmasa?", NOTE.x + 14, batnaRect("Z").y + 25, {size: 13.5});
        for (const s of SIDES) { const b = told[s]; button(g, batnaRect(s), b ? (b.honest ? `həddi ${b.value} xal` : `«${b.value} xal»?`) : "nə edəcək?", {hover: hover === `batna:${s}`, on: !!b?.honest, size: 14}); }
        text(g, "ulduz: sizcə, ən vacib məsələ", NOTE.x + NOTE.w / 2, NOTE.y + NOTE.h - 12, {size: 13, weight: 600, color: "#6b5433", align: "center"});
    }
    return {
        draw(g, o) { payoff(g, o); notebook(g, o); },
        targetAt(p) {
            for (const s of SIDES) { for (let n = 0; n < 4; n++) { if (inside(starRect(s, n), p)) return `star:${s}:${ISSUES[n].id}`; if (inside(cellRect(s, n), p)) return `ask:${s}:${ISSUES[n].id}`; } if (inside(batnaRect(s), p)) return `batna:${s}`; }
            return null;
        },
        point: (z, l) => ({x: X(z), y: Y(l)}),
    };
}
