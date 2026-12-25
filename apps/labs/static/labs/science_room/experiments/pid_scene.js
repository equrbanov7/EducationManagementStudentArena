// PID · gecə şəhəri üzərində dron: fon (dəniz, Alov qüllələri, bina və hündürlük şkalası), dron, bağlama,
// hədəf halqası və külək zolaqları. Fon bir dəfə çəkilib saxlanılır.
import {DRONE, seeded} from "./pid_model.js";

export const S = 43, GY = 664, VIEW = 792;
export const X = m => 215 + (m - DRONE.xMin) * S;
export const Y = z => GY - z * S;
export const toZ = y => (GY - y) / S;
export const toX = x => (x - 215) / S + DRONE.xMin;

export function createScene(kit, W, H) {
    const {draw, fx} = kit, back = document.createElement("canvas");
    back.width = W * 2; back.height = H * 2;
    paint(back.getContext("2d"));

    function paint(g) {
        const rnd = seeded(12);
        g.scale(2, 2);
        const sky = g.createLinearGradient(0, 0, 0, 560);
        sky.addColorStop(0, "#0a1430"); sky.addColorStop(0.5, "#1c3a63"); sky.addColorStop(0.85, "#5b7f98"); sky.addColorStop(1, "#d9a878");
        g.fillStyle = sky; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.6})`; g.beginPath(); g.arc(rnd() * VIEW, rnd() * rnd() * 330, 0.5 + rnd() * 0.9, 0, 6.283); g.fill(); }
        const moon = g.createRadialGradient(690, 128, 12, 690, 128, 120);
        moon.addColorStop(0, "rgba(255,248,226,.35)"); moon.addColorStop(1, "rgba(255,248,226,0)");
        g.fillStyle = moon; g.fillRect(560, 0, 260, 260);
        g.fillStyle = "#fdf4dc"; g.beginPath(); g.arc(690, 128, 17, 0, 6.283); g.fill();
        g.fillStyle = "rgba(200,190,168,.35)"; g.beginPath(); g.arc(685, 124, 4.5, 0, 6.283); g.arc(696, 133, 3, 0, 6.283); g.fill();
        // dəniz və işıq zolağı
        const sea = g.createLinearGradient(0, 540, 0, 612);
        sea.addColorStop(0, "#7b8a93"); sea.addColorStop(1, "#1d3347");
        g.fillStyle = sea; g.fillRect(0, 540, W, 80);
        for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,216,164,${rnd() * 0.3})`; g.fillRect(150 + rnd() * 650, 543 + rnd() * 52, 6 + rnd() * 26, 1.2); }
        const tower = (x, w, top, lean, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, 548); g.bezierCurveTo(x - w * 0.12, 470, x + w * 0.05 + lean, top + 60, x + w * 0.55 + lean, top); g.bezierCurveTo(x + w * 0.95, top + 60, x + w * 1.1, 470, x + w, 548); g.closePath(); g.fill(); };
        // uzaq şəhər
        for (let i = 0; i < 46; i++) {
            const x = 150 + rnd() * 650, h = 18 + rnd() * 62, w = 12 + rnd() * 20;
            g.fillStyle = fx.mix("#22364e", "#304a62", rnd()); g.fillRect(x, 548 - h, w, h);
            for (let k = 0; k < h / 9; k++) for (let q = 2; q < w - 3; q += 5) if (rnd() > 0.55) { g.fillStyle = `rgba(255,214,140,${0.25 + rnd() * 0.5})`; g.fillRect(x + q, 551 - h + k * 9, 2, 3); }
        }
        const flames = [[588, 46, 372, 8], [634, 40, 396, -2], [560, 36, 408, -6]];
        for (const [x, w, top, lean] of flames) {
            tower(x, w, top, lean, "#1b2d45");
            g.save(); g.clip();
            const lit = g.createLinearGradient(0, top, 0, 548); lit.addColorStop(0, "rgba(255,150,70,.85)"); lit.addColorStop(0.45, "rgba(255,190,110,.4)"); lit.addColorStop(1, "rgba(255,190,110,.12)");
            g.fillStyle = lit;
            for (let y = top; y < 548; y += 7) g.fillRect(x - 12, y, w + 30, 3.4);
            g.restore();
        }
        g.strokeStyle = "#263b52"; g.lineWidth = 4; g.beginPath(); g.moveTo(300, 548); g.lineTo(300, 380); g.stroke(); g.lineWidth = 1.6; g.beginPath(); g.moveTo(300, 380); g.lineTo(300, 338); g.stroke();
        g.fillStyle = "#33506c"; g.beginPath(); g.ellipse(300, 412, 14, 6, 0, 0, 6.283); g.fill(); g.fillStyle = "#ff5a48"; g.beginPath(); g.arc(300, 338, 2.6, 0, 6.283); g.fill();
        // meydança
        const ground = g.createLinearGradient(0, 596, 0, H);
        ground.addColorStop(0, "#33424f"); ground.addColorStop(0.2, "#27333e"); ground.addColorStop(1, "#141b22");
        g.fillStyle = ground; g.fillRect(0, 596, W, H - 596);
        g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1.5;
        for (let x = -300; x < 1200; x += 90) { g.beginPath(); g.moveTo(450 + (x - 450) * 0.55, 596); g.lineTo(x, H); g.stroke(); }
        g.fillStyle = "#1c252e"; g.beginPath(); g.ellipse(X(7.5), GY + 9, 128, 22, 0, 0, 6.283); g.fill();
        g.strokeStyle = "#ffd34d"; g.lineWidth = 3; g.beginPath(); g.ellipse(X(7.5), GY + 9, 116, 18, 0, 0, 6.283); g.stroke();
        g.save(); g.translate(X(7.5), GY + 16); g.scale(1, 0.34); g.font = draw.font(48, 800); g.textAlign = "center"; g.fillStyle = "#ffffff"; g.fillText("H", 0, 0); g.restore();
        building(g, rnd);
    }
    function building(g, rnd) {
        const w = 150, body = g.createLinearGradient(0, 0, w, 0);
        body.addColorStop(0, "#131d2b"); body.addColorStop(0.8, "#22324a"); body.addColorStop(1, "#3a5272");
        g.fillStyle = body; g.fillRect(0, 0, w, GY + 6);
        for (let z = 0; z < 16; z += 1.5) for (let k = 0; k < 4; k++) {
            const x = 9 + k * 27, y = Y(z + 1.3), on = rnd();
            const c = on > 0.62 ? "#ffd28a" : on > 0.45 ? "#9fc4de" : "#1d2c42";
            const lit = g.createLinearGradient(0, y, 0, y + 42); lit.addColorStop(0, fx.rgba(c, on > 0.45 ? 0.95 : 1)); lit.addColorStop(1, fx.rgba(fx.mix(c, "#1d2c42", 0.4), 1));
            g.fillStyle = lit; g.fillRect(x, y, 22, 44);
            g.strokeStyle = "rgba(8,14,22,.7)"; g.lineWidth = 1.6; g.strokeRect(x, y, 22, 44);
            if (on > 0.62 && rnd() > 0.5) { g.fillStyle = "rgba(60,40,24,.45)"; g.fillRect(x + 3, y + 26, 7, 18); }
        }
        g.fillStyle = "#4b6484"; g.fillRect(w - 5, 0, 5, GY + 6);
        // eniş meydançaları = hündürlük şkalası (hər 3 m)
        for (let z = 0; z <= 13; z++) {
            const y = Y(z), big = z % 3 === 0;
            g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(w, y - 0.8, big ? 14 : 8, 1.6);
            if (!big || !z) continue;
            const p = g.createLinearGradient(0, y, 0, y + 11); p.addColorStop(0, "#8fa3b7"); p.addColorStop(1, "#46586c");
            g.fillStyle = p; g.beginPath(); g.moveTo(w - 2, y); g.lineTo(w + 40, y); g.lineTo(w + 34, y + 6); g.lineTo(w - 2, y + 13); g.closePath(); g.fill();
            g.fillStyle = "#ffd34d"; g.fillRect(w + 30, y, 10, 2.6);
            g.font = draw.font(14, 800); g.textAlign = "left"; g.fillStyle = "#ffffff"; g.fillText(`${z} m`, w + 5, y - 8);
        }
        g.fillStyle = "#0d1622"; g.fillRect(0, GY + 2, w, 5);
    }

    const streaks = Array.from({length: 34}, (_, i) => ({x: (i * 97) % 600, y: (i * 61) % 560, k: 0.6 + (i % 7) / 9, leaf: i % 6 === 0}));
    function wind(g, dt, w, t) {
        const v = Math.hypot(w.x, w.z);
        if (v < 0.4) return;
        g.lineCap = "round";
        const ux = w.x / v, uy = -w.z / v;
        for (const s of streaks) {
            s.x += w.x * s.k * 46 * dt; s.y -= w.z * s.k * 46 * dt;
            s.x = ((s.x % 600) + 600) % 600; s.y = ((s.y % 570) + 570) % 570;
            const x = 180 + s.x, y = 60 + s.y, L = Math.min(56, 6 + v * 4 * s.k);
            if (s.leaf) { g.save(); g.translate(x, y); g.rotate(t * 5 + s.x * 0.05); g.fillStyle = "#c98f4a"; g.beginPath(); g.ellipse(0, 0, 6, 2.8, 0, 0, 6.283); g.fill(); g.restore(); continue; }
            g.strokeStyle = `rgba(214,236,250,${Math.min(0.5, 0.05 + v * 0.04) * s.k})`; g.lineWidth = 1.7;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x - ux * L, y - uy * L); g.stroke();
        }
    }

    function parcel(g, x, y, k = 1) {                                // (x, y) — alt mərkəz
        g.save(); g.translate(x, y); g.scale(k, k);
        const b = g.createLinearGradient(0, -32, 0, 0); b.addColorStop(0, "#d9a566"); b.addColorStop(1, "#a87338");
        g.fillStyle = b; draw.roundRect(g, -23, -32, 46, 32, 3); g.fill(); g.strokeStyle = "#6e4517"; g.lineWidth = 1.3; g.stroke();
        g.fillStyle = "rgba(255,240,214,.75)"; g.fillRect(-5, -32, 10, 32);
        g.font = draw.font(13, 800); g.textAlign = "center"; g.fillStyle = "#4a2c08"; g.fillText("0,5 kq", 0, -11);
        g.restore();
    }
    /** Dron: (x, y) — şassinin altı. o: {tilt (rad), power 0…1, spin, parcel, ghost, thrust} */
    function drone(g, x, y, o = {}) {
        g.save(); g.translate(x, y - 24); g.rotate(o.tilt || 0);
        if (o.ghost) {
            g.strokeStyle = "rgba(255,211,77,.9)"; g.lineWidth = 2; g.setLineDash([6, 6]);
            draw.roundRect(g, -25, -11, 50, 22, 10); g.stroke(); g.beginPath(); g.moveTo(-25, 0); g.lineTo(-62, -6); g.moveTo(25, 0); g.lineTo(62, -6); g.stroke(); g.setLineDash([]); g.restore(); return;
        }
        if (o.power > 0.05) for (const s of [-1, 1]) {                 // vintlərdən aşağı axın
            const a = g.createLinearGradient(0, -14, 0, 74); a.addColorStop(0, `rgba(190,230,255,${0.26 * o.power})`); a.addColorStop(1, "rgba(190,230,255,0)");
            g.fillStyle = a; g.beginPath(); g.moveTo(s * 62 - 30, -14); g.lineTo(s * 62 + 30, -14); g.lineTo(s * 62 + 17, 74); g.lineTo(s * 62 - 17, 74); g.closePath(); g.fill();
        }
        g.strokeStyle = "#79889a"; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); g.moveTo(-14, 8); g.lineTo(-24, 23); g.moveTo(-34, 23); g.lineTo(-14, 23); g.moveTo(14, 8); g.lineTo(24, 23); g.moveTo(14, 23); g.lineTo(34, 23); g.stroke();
        for (const s of [-1, 1]) {
            g.strokeStyle = "#2c3846"; g.lineWidth = 8; g.beginPath(); g.moveTo(s * 18, 0); g.lineTo(s * 62, -6); g.stroke();
            g.strokeStyle = "#8a9bad"; g.lineWidth = 2; g.beginPath(); g.moveTo(s * 20, -2.5); g.lineTo(s * 60, -8.5); g.stroke();
            g.fillStyle = "#1b242e"; draw.roundRect(g, s * 62 - 7, -16, 14, 17, 4); g.fill(); g.fillStyle = "#c4cfda"; g.fillRect(s * 62 - 5, -18, 10, 3);
            const bl = 34 * Math.abs(Math.cos(o.spin * (s > 0 ? 1 : 1.13)));
            g.fillStyle = "rgba(206,226,242,.22)"; g.beginPath(); g.ellipse(s * 62, -19, 35, 4.6, 0, 0, 6.283); g.fill();
            g.strokeStyle = "rgba(236,244,250,.85)"; g.lineWidth = 2.6; g.beginPath(); g.moveTo(s * 62 - bl, -19); g.lineTo(s * 62 + bl, -19); g.stroke();
            g.fillStyle = s < 0 ? "#ff4f43" : "#53f08e"; g.beginPath(); g.arc(s * 62, 4, 3.4, 0, 6.283); g.fill();
        }
        const b = g.createLinearGradient(0, -14, 0, 13); b.addColorStop(0, "#f4f7fa"); b.addColorStop(0.55, "#b9c5d1"); b.addColorStop(1, "#6a7a8b");
        g.fillStyle = b; g.beginPath(); g.moveTo(-28, 1); g.quadraticCurveTo(-24, -14, 0, -15); g.quadraticCurveTo(24, -14, 28, 1); g.quadraticCurveTo(20, 13, 0, 13); g.quadraticCurveTo(-20, 13, -28, 1); g.closePath(); g.fill();
        g.strokeStyle = "rgba(20,30,40,.6)"; g.lineWidth = 1; g.stroke();
        g.fillStyle = "#13202c"; g.beginPath(); g.arc(0, 2, 7, 0, 6.283); g.fill(); g.fillStyle = "#4fb4e8"; g.beginPath(); g.arc(1.5, 0.5, 2.6, 0, 6.283); g.fill();
        g.restore();
        if (o.parcel) { g.strokeStyle = "#cfd9e2"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 8, y - 12); g.lineTo(x - 18, y + 14); g.moveTo(x + 8, y - 12); g.lineTo(x + 18, y + 14); g.stroke(); parcel(g, x, y + 45); }
    }
    return {background: g => g.drawImage(back, 0, 0, W, H), wind, drone, parcel};
}
