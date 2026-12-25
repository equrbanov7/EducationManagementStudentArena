// Aerodinamik boru · «Uçuş» səhnəsi: eyni profilli kiçik təyyarə uçuş zolağında. L > m·g olanda qalxır.
export function createFlight(kit, W, H, floor) {
    const {draw, fx} = kit, GY = floor - 84, tile = document.createElement("canvas"); tile.width = 1600; tile.height = GY; paint(tile.getContext("2d"));
    let far = 0, near = 0, prop = 0;
    function paint(g) {                                             // təkrarlanan mənzərə: dağlar, angarlar (1600 px)
        const hill = (base, amp, c, k) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, GY); for (let x = 0; x <= 1600; x += 10) { const a = x / 1600 * 6.283; g.lineTo(x, base - amp * (0.5 + 0.3 * Math.sin(a * 2 + k) + 0.2 * Math.sin(a * 5 + k * 2) + 0.12 * Math.sin(a * 11 + k))); } g.lineTo(1600, GY); g.fill(); };
        hill(GY - 34, 110, "#8fa9bd", 1); hill(GY - 14, 74, "#6f8d86", 2.4); hill(GY, 34, "#7d9a55", 4);
        for (const [x, w, h, c] of [[180, 150, 46, "#c9563c"], [360, 110, 36, "#d8dde1"], [1010, 170, 50, "#4e7a95"]]) {
            g.fillStyle = c; g.beginPath(); g.moveTo(x, GY); g.lineTo(x, GY - h * 0.6); g.quadraticCurveTo(x + w / 2, GY - h * 1.4, x + w, GY - h * 0.6); g.lineTo(x + w, GY); g.fill(); g.fillStyle = "rgba(20,30,40,.55)"; g.fillRect(x + w * 0.2, GY - h * 0.55, w * 0.6, h * 0.55);
        }
        g.fillStyle = "#e9edf0"; g.fillRect(760, GY - 86, 18, 86); g.fillStyle = "#35505f"; g.beginPath(); g.moveTo(744, GY - 108); g.lineTo(794, GY - 108); g.lineTo(786, GY - 84); g.lineTo(752, GY - 84); g.fill(); g.fillStyle = "#c9563c"; g.fillRect(742, GY - 113, 54, 6);
    }
    function backdrop(g, h, dt, v) {
        const s = g.createLinearGradient(0, 0, 0, GY); s.addColorStop(0, "#4f97cf"); s.addColorStop(1, "#dcecf2"); g.fillStyle = s; g.fillRect(0, 0, W, floor);
        const sun = g.createRadialGradient(1010, 120, 14, 1010, 120, 130); sun.addColorStop(0, "rgba(255,250,220,.95)"); sun.addColorStop(0.18, "rgba(255,244,200,.5)"); sun.addColorStop(1, "rgba(255,244,200,0)"); g.fillStyle = sun; g.fillRect(870, 0, 290, 260);
        far = (far + dt * v * 2.4) % 1600; near = (near + dt * v * 14) % 160;
        const dy = Math.min(150, h * 3.2);
        g.fillStyle = "rgba(255,255,255,.8)"; for (let i = 0; i < 5; i++) { const x = ((i * 330 - far * 0.5) % 1500 + 1500) % 1500 - 120, y = 110 + (i * 67) % 130 + dy * 0.3; g.beginPath(); g.ellipse(x, y, 62, 15, 0, 0, 6.283); g.ellipse(x + 26, y - 11, 34, 15, 0, 0, 6.283); g.ellipse(x - 20, y - 7, 26, 12, 0, 0, 6.283); g.fill(); }
        g.drawImage(tile, -far, dy); g.drawImage(tile, 1600 - far, dy);
        const y0 = GY + dy; if (y0 > floor) return;
        g.fillStyle = "#6e8c48"; g.fillRect(0, y0, W, floor - y0); g.fillStyle = "#4b535a"; g.fillRect(0, y0 + 22, W, 62);
        g.fillStyle = "#f3f5f6"; g.fillRect(0, y0 + 25, W, 3); for (let x = -near; x < W; x += 160) g.fillRect(x, y0 + 52, 84, 5);
        g.fillStyle = "#e8a33b"; for (let x = -near; x < W; x += 160) { g.beginPath(); g.arc(x + 120, y0 + 18, 4, 0, 6.283); g.fill(); }
    }
    /** Təyyarə: (x, y) — təkərin torpağa dəydiyi yer. */
    function plane(g, x, y, pitch, dt, v, wing) {
        prop += dt * (14 + v); g.save(); g.translate(x, y - 58); g.rotate(-pitch * Math.PI / 180);
        g.strokeStyle = "#51606b"; g.lineWidth = 5; g.beginPath(); g.moveTo(-14, 18); g.lineTo(-24, 46); g.moveTo(96, 14); g.lineTo(100, 44); g.stroke();
        for (const [wx, r] of [[-24, 13], [100, 10]]) { g.fillStyle = "#1d2328"; g.beginPath(); g.arc(wx, 58 - r, r, 0, 6.283); g.fill(); g.fillStyle = "#b9c4cc"; g.beginPath(); g.arc(wx, 58 - r, r * 0.45, 0, 6.283); g.fill(); }
        const b = g.createLinearGradient(0, -46, 0, 26); b.addColorStop(0, "#ffffff"); b.addColorStop(0.6, "#e4e9ed"); b.addColorStop(1, "#9aa8b3");
        g.fillStyle = b; g.beginPath(); g.moveTo(128, -8); g.quadraticCurveTo(122, -22, 84, -24); g.lineTo(52, -50); g.lineTo(-22, -52); g.quadraticCurveTo(-70, -26, -196, -20); g.lineTo(-198, -8); g.quadraticCurveTo(-80, 24, 10, 24); g.lineTo(104, 20); g.quadraticCurveTo(128, 12, 128, -8); g.fill();
        g.strokeStyle = "rgba(40,55,65,.5)"; g.lineWidth = 1.2; g.stroke();
        g.fillStyle = "#c9422f"; g.beginPath(); g.moveTo(126, 0); g.lineTo(-192, -13); g.lineTo(-196, -8); g.lineTo(124, 9); g.fill();
        g.beginPath(); g.moveTo(-150, -22); g.lineTo(-190, -78); g.lineTo(-214, -78); g.lineTo(-196, -16); g.fill();
        g.fillStyle = "#35566a"; g.beginPath(); g.moveTo(76, -25); g.lineTo(48, -46); g.lineTo(26, -47); g.lineTo(26, -25); g.fill(); g.beginPath(); g.moveTo(18, -47); g.lineTo(-20, -48); g.lineTo(-36, -34); g.lineTo(-32, -25); g.lineTo(18, -25); g.fill();
        wing(g, 14, -56, 116); g.strokeStyle = "#7d8b96"; g.lineWidth = 4; g.beginPath(); g.moveTo(24, -48); g.lineTo(16, 14); g.stroke();
        g.fillStyle = "#b7402f"; g.beginPath(); g.ellipse(131, -4, 8, 9, 0, 0, 6.283); g.fill(); g.fillStyle = "rgba(60,70,78,.16)"; g.beginPath(); g.ellipse(137, -4, 6, 56, 0, 0, 6.283); g.fill(); g.strokeStyle = "#3a444c"; g.lineWidth = 4; const q = 54 * Math.cos(prop); g.beginPath(); g.moveTo(137, -4 - q); g.lineTo(137, -4 + q); g.stroke();
        g.restore();
    }
    return {GY, backdrop, plane};
}
