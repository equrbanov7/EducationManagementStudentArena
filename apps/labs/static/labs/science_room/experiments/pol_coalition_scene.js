// «Koalisiya hökuməti» səhnəsi: 101 yerlik yarımdairəvi zal (partiyalar ideoloji sıra ilə), aşağıda ideoloji ox və
// partiya nişanları (basıb koalisiyaya salmaq olur), yerlərin sayğacı, sağda nazirlər kabineti və Banzaf güc cədvəli.
import {PARTIES, PORTFOLIOS, QUOTA, SEATS} from "./pol_coalition_model.js";

const C = {x: 400, y: 392}, ROWS = [[140, 14], [176, 17], [212, 20], [248, 23], [284, 27]];
const AXIS = {x0: 60, step: 70, y: 474, badge: 520};
const INK = "#16202c", GOOD = "#57c98a", BAD = "#e2674f";
export const badgeX = pos => AXIS.x0 + pos * AXIS.step;

/** Zalın yerləri soldan sağa; partiyalar ideoloji sıra ilə ardıcıl oturur. */
export function layout(par) {
    const pts = [];
    for (const [R, n] of ROWS) for (let i = 0; i < n; i++) { const a = Math.PI - ((i + 0.5) / n) * Math.PI; pts.push({x: C.x + R * Math.cos(a), y: C.y - R * Math.sin(a), a}); }
    pts.sort((p, q) => q.a - p.a);
    let i = 0;
    par.seats.forEach((n, party) => { for (let k = 0; k < n; k++, i++) Object.assign(pts[i], {party, k, i}); });
    return pts;
}
/** Basılan yer: nişan və ya zaldakı kreslo → partiyanın id-si. */
export function partyAt(p, seats) {
    for (const party of PARTIES) if (Math.hypot(p.x - badgeX(party.pos), p.y - AXIS.badge) <= 34) return party.id;
    for (const s of seats) if (Math.hypot(p.x - s.x, p.y - s.y) <= 11) return PARTIES[s.party].id;
    return null;
}

export function createScene(kit) {
    const {draw, fx, fmt} = kit, {clamp, mix, rgba} = fx;
    const rr = (g, x, y, w, h, r) => draw.roundRect(g, x, y, w, h, r);
    const text = (g, s, x, y, size = 14, color = INK, align = "center", weight = 700) => { g.font = draw.font(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };

    function hall(g, v, t) {
        const bg = g.createLinearGradient(0, 0, 0, 720); bg.addColorStop(0, "#1b2a3d"); bg.addColorStop(1, "#0f1826"); g.fillStyle = bg; g.fillRect(0, 0, 1200, 720);
        g.fillStyle = "rgba(255,255,255,.04)"; g.beginPath(); g.arc(C.x, C.y, 312, Math.PI, 0); g.closePath(); g.fill();
        g.fillStyle = "#5a4630"; rr(g, C.x - 56, C.y - 40, 112, 44, 8); g.fill(); g.fillStyle = "#7a6144"; rr(g, C.x - 44, C.y - 62, 88, 26, 6); g.fill(); text(g, "Sədr", C.x, C.y - 44, 13, "#f4e9d6");
        const vt = v.vote;
        for (const s of v.seats) {
            const p = PARTIES[s.party], inC = v.sel.includes(p.id), pulse = inC ? 1 + 0.06 * Math.sin(t * 3 + s.i * 0.3) : 1;
            g.fillStyle = inC ? p.color : mix(p.color, "#1b2a3d", 0.62); g.beginPath(); g.arc(s.x, s.y, 9 * pulse, 0, 6.283); g.fill();
            if (inC) { g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.500; g.stroke(); }
            if (vt && s.i / SEATS < vt.t) {
                const yes = inC && s.k < v.par.seats[s.party] - (vt.res.rebels[p.id] || 0);
                g.strokeStyle = yes ? GOOD : BAD; g.lineWidth = 3.500; g.beginPath(); g.arc(s.x, s.y, 11.500, 0, 6.283); g.stroke();
            }
        }
        if (vt) {
            const shown = v.seats.filter(s => s.i / SEATS < vt.t), yes = shown.filter(s => v.sel.includes(PARTIES[s.party].id) && s.k < v.par.seats[s.party] - (vt.res.rebels[PARTIES[s.party].id] || 0)).length;
            const done = vt.t >= 1, label = done ? (vt.res.pass ? "Hökumət etimad qazandı" : "Etimad alınmadı") : "Səsvermə gedir…";
            draw.tag(g, `${label}: lehinə ${yes} · əleyhinə ${shown.length - yes}`, C.x, 40, {size: 17, bg: done ? (vt.res.pass ? "rgba(30,110,70,.95)" : "rgba(140,45,35,.95)") : "rgba(22,34,48,.92)", color: "#fff", border: "rgba(255,255,255,.25)"});
        } else draw.tag(g, `Parlament: ${SEATS} yer · çoxluq ${QUOTA}`, C.x, 40, {size: 16, bg: "rgba(255,255,255,.1)", color: "#e8eef5", border: "rgba(255,255,255,.18)"});
    }
    function axis(g, v, t) {
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 3; g.beginPath(); g.moveTo(AXIS.x0 - 20, AXIS.y); g.lineTo(badgeX(10) + 20, AXIS.y); g.stroke();
        for (let k = 0; k <= 10; k++) { g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(badgeX(k) - 1, AXIS.y - 5, 2, 10); }
        text(g, "İdeoloji ox: 0", AXIS.x0 - 20, AXIS.y - 14, 13, "#9fb0c3", "left", 600); text(g, "10", badgeX(10) + 20, AXIS.y - 14, 13, "#9fb0c3", "right", 600);
        const members = PARTIES.filter(p => v.sel.includes(p.id));
        if (members.length) {                                   // koalisiyanın ideoloji diapazonu və mərkəzi
            const a = badgeX(Math.min(...members.map(p => p.pos))), b = badgeX(Math.max(...members.map(p => p.pos)));
            g.strokeStyle = v.info.connected ? GOOD : "#f0c14b"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.moveTo(a, AXIS.y); g.lineTo(Math.max(b, a + 0.01), AXIS.y); g.stroke(); g.lineCap = "butt";
            const cx = badgeX(v.info.centre); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(cx, AXIS.y - 6); g.lineTo(cx - 7, AXIS.y - 18); g.lineTo(cx + 7, AXIS.y - 18); g.fill();
        }
        PARTIES.forEach((p, i) => {
            const x = badgeX(p.pos), on = v.sel.includes(p.id), y = AXIS.badge - (on ? 4 + 2 * Math.sin(t * 3 + i) : 0);
            g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(x, AXIS.badge + 30, 22, 5, 0, 0, 6.283); g.fill();
            g.fillStyle = on ? p.color : mix(p.color, "#1b2a3d", 0.45); g.beginPath(); g.arc(x, y, 28, 0, 6.283); g.fill();
            g.strokeStyle = on ? "#fff" : "rgba(255,255,255,.3)"; g.lineWidth = on ? 4 : 2; g.stroke();
            text(g, String(v.par.seats[i]), x, y + 8, 22, on ? INK : "#e8eef5", "center", 800); text(g, p.name, x, AXIS.badge + 54, 14, on ? "#fff" : "#b8c5d4");
        });
    }
    function counter(g, v) {
        const b = {x: 20, y: 594, w: 750, h: 108}, n = v.info.seats, x0 = b.x + 20, w = b.w - 40; g.fillStyle = "rgba(255,255,255,.07)"; rr(g, b.x, b.y, b.w, b.h, 14); g.fill();
        text(g, "Koalisiya", x0, b.y + 30, 15, "#9fb0c3", "left"); text(g, `${n} / ${SEATS} yer`, x0 + 84, b.y + 31, 20, n >= QUOTA ? GOOD : "#fff", "left", 800);
        g.fillStyle = "rgba(255,255,255,.1)"; rr(g, x0, b.y + 44, w, 22, 6); g.fill();
        let x = x0; for (const p of PARTIES) if (v.sel.includes(p.id)) { const pw = (v.par.seats[PARTIES.indexOf(p)] / SEATS) * w; g.fillStyle = p.color; g.fillRect(x, b.y + 44, pw, 22); x += pw; }
        const qx = x0 + (QUOTA / SEATS) * w; g.strokeStyle = "#fff"; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(qx, b.y + 38); g.lineTo(qx, b.y + 72); g.stroke(); g.setLineDash([]); text(g, `çoxluq ${QUOTA}`, qx + 6, b.y + 34, 13, "#e8eef5", "left", 600);
        const flag = (label, ok, fx0) => draw.tag(g, `${ok ? "✓" : "✗"} ${label}`, fx0, b.y + 90, {size: 14, align: "left", bg: ok ? "rgba(60,150,100,.9)" : "rgba(255,255,255,.1)", color: ok ? "#fff" : "#b8c5d4", border: "rgba(255,255,255,.15)"});
        let fx0 = x0; for (const [label, ok] of [["qalib", v.info.win], ["minimal", v.info.minimal], ["bağlı", v.info.connected]]) fx0 += flag(label, ok, fx0).w + 8;
        text(g, `diapazon ${v.sel.length ? fmt(v.info.range, 1) : "—"}`, b.x + b.w - 20, b.y + 95, 15, "#e8eef5", "right");
    }
    function cabinet(g, v, t) {
        const b = {x: 790, y: 20, w: 390, h: 226}; g.fillStyle = "rgba(255,255,255,.07)"; rr(g, b.x, b.y, b.w, b.h, 14); g.fill();
        text(g, "Nazirlər kabineti", b.x + 18, b.y + 30, 17, "#fff", "left"); text(g, `bölünüb ${v.given} / ${PORTFOLIOS}`, b.x + b.w - 18, b.y + 30, 14, v.given === PORTFOLIOS ? GOOD : "#f0c14b", "right");
        const chairs = []; for (const p of PARTIES) for (let k = 0; k < (v.sel.includes(p.id) ? v.alloc[p.id] || 0 : 0) && chairs.length < PORTFOLIOS; k++) chairs.push(p);
        for (let i = 0; i < PORTFOLIOS; i++) {
            const x = b.x + 30 + (i % 6) * 58, y = b.y + 56 + Math.floor(i / 6) * 80, p = chairs[i];
            g.fillStyle = p ? p.color : "rgba(255,255,255,.12)"; rr(g, x, y, 44, 34, 8); g.fill(); rr(g, x + 4, y + 30, 36, 22, 5); g.fill();
            if (p) { g.fillStyle = "#f5d6b4"; g.beginPath(); g.arc(x + 22, y + 12 + Math.sin(t * 2 + i), 9, 0, 6.283); g.fill(); text(g, p.name.slice(0, 3), x + 22, y + 46, 12, INK); }
        }
        text(g, v.given ? v.fair ? "Bölgü Qemson qaydasına uyğundur" : "Bölgünü yan paneldəki düymə ilə yoxlayın" : "Portfelləri yan paneldən bölün", b.x + b.w / 2, b.y + b.h - 10, 13, v.given && v.fair ? GOOD : "#b8c5d4", "center", 600);
    }
    function power(g, v) {
        const b = {x: 790, y: 258, w: 390, h: 444}; g.fillStyle = "rgba(255,255,255,.07)"; rr(g, b.x, b.y, b.w, b.h, 14); g.fill();
        text(g, "Yer payı və Banzaf gücü, %", b.x + 18, b.y + 30, 17, "#fff", "left");
        const max = Math.max(0.3, ...v.table.map(r => Math.max(r.seatShare, r.power))), x0 = b.x + 96, w = 218;
        v.table.forEach((r, i) => {
            const p = PARTIES[i], y = b.y + 52 + i * 52, on = v.sel.includes(p.id);
            text(g, p.name, b.x + 18, y + 24, 15, on ? "#fff" : "#b8c5d4", "left");
            g.fillStyle = rgba(p.color, 0.45); rr(g, x0, y + 4, Math.max(4, w * r.seatShare / max), 15, 4); g.fill(); g.fillStyle = p.color; rr(g, x0, y + 22, Math.max(4, w * clamp(r.power * v.reveal, 0, 1) / max), 15, 4); g.fill();
            text(g, fmt(100 * r.seatShare, 1), b.x + b.w - 14, y + 16, 13, "#b8c5d4", "right", 600); text(g, fmt(100 * r.power, 1), b.x + b.w - 14, y + 35, 14, "#fff", "right");
        });
        text(g, "solğun zolaq — yer payı, tünd zolaq — güc payı", b.x + b.w / 2, b.y + b.h - 12, 13, "#9fb0c3", "center", 600);
    }
    return {draw(g, v, t) { hall(g, v, t); axis(g, v, t); counter(g, v); cabinet(g, v, t); power(g, v); }};
}
