// «Yer və kosmos» təcrübələri (moonphase, seasons) üçün prosedur teksturalar — internetdən şəkil YOXDUR.
// Hamısı <canvas>-da çəkilir: Yer (materiklərin sadələşdirilmiş konturları + fraktal sahil xətti, iqlim
// qurşaqlarına görə rəng), gecə şəhər işıqları + okean maskası, buludlar, Ay (dənizlər + kraterlər),
// Günəş parıltısı, Süd Yolu zolağı olan səma. Kətanlar modul səviyyəsində keşlənir (ikinci açılış ani olur).

// ── periodik (üfüqi tikişsiz) dəyər küyü ─────────────────────────────────
function makeNoise(seed) {
    let s = seed >>> 0 || 1;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const perm = new Uint8Array(512), p = Array.from({length: 256}, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const val = new Float32Array(256);
    for (let i = 0; i < 256; i++) val[i] = rnd();
    const h = (x, y) => val[perm[(x & 255) + perm[y & 255]]];
    function n2(x, y, P) {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
        const x0 = ((xi % P) + P) % P, x1 = (x0 + 1) % P;
        const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
        const a = h(x0, yi), b = h(x1, yi), c = h(x0, yi + 1), d = h(x1, yi + 1);
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    // x ∈ [0,1) bir dövr; P0 — əsas tezlik (tam ədəd), oct — oktavalar
    function fbm(x, y, P0, oct) {
        let f = P0, amp = 0.5, sum = 0, norm = 0;
        for (let i = 0; i < oct; i++) { sum += amp * n2(x * f, y * f, f); norm += amp; f *= 2; amp *= 0.5; }
        return sum / norm;
    }
    return {rnd, fbm};
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ── materiklər: [uzunluq, enlik] konturları (çox sadələşdirilmiş) ─────────
const LAND = [
    [[-168, 66], [-162, 70], [-156, 71], [-140, 70], [-128, 70], [-115, 68], [-95, 72], [-82, 70], [-78, 62], [-94, 59], [-90, 56], [-80, 52], [-78, 58], [-70, 61], [-64, 60], [-56, 52], [-60, 47], [-66, 45], [-70, 42], [-74, 40], [-76, 35], [-81, 31], [-80, 26], [-82, 27], [-84, 30], [-90, 30], [-97, 27], [-98, 22], [-96, 19], [-91, 19], [-88, 21], [-87, 16], [-83, 15], [-83, 10], [-80, 8], [-78, 9], [-83, 8], [-86, 11], [-92, 14], [-96, 16], [-105, 20], [-106, 23], [-110, 24], [-112, 29], [-115, 31], [-117, 33], [-121, 35], [-124, 40], [-124, 46], [-123, 49], [-130, 54], [-134, 58], [-140, 60], [-146, 61], [-152, 59], [-158, 57], [-162, 55], [-158, 58], [-162, 60], [-165, 62], [-166, 64]],
    [[-73, 78], [-60, 82], [-35, 83], [-20, 82], [-18, 76], [-22, 70], [-30, 68], [-40, 65], [-44, 60], [-50, 62], [-53, 67], [-56, 72], [-66, 76]],
    [[-80, 9], [-75, 11], [-72, 12], [-63, 10], [-60, 8], [-52, 4], [-50, 0], [-44, -2], [-35, -5], [-35, -9], [-39, -15], [-40, -22], [-48, -26], [-53, -34], [-58, -38], [-62, -40], [-65, -45], [-68, -50], [-69, -55], [-74, -52], [-73, -45], [-73, -37], [-71, -30], [-70, -18], [-76, -14], [-81, -6], [-80, -2], [-78, 2], [-77, 7]],
    [[-10, 36], [-9, 43], [-2, 44], [-1, 46], [-5, 48], [2, 51], [5, 53], [8, 54], [9, 57], [12, 56], [11, 59], [5, 59], [5, 62], [12, 66], [18, 70], [26, 71], [30, 70], [40, 67], [44, 68], [54, 69], [60, 70], [68, 73], [73, 72], [80, 73], [88, 76], [100, 78], [113, 74], [130, 71], [140, 72], [160, 70], [170, 70], [180, 68], [180, 65], [175, 62], [163, 60], [160, 55], [156, 51], [156, 57], [163, 62], [155, 60], [142, 59], [136, 54], [141, 52], [140, 47], [133, 43], [129, 41], [129, 35], [126, 35], [125, 39], [122, 40], [121, 37], [119, 35], [122, 31], [120, 26], [116, 23], [110, 21], [108, 21], [106, 18], [109, 13], [109, 11], [105, 9], [103, 10], [100, 13], [100, 8], [104, 1], [101, 3], [98, 8], [98, 16], [94, 17], [92, 22], [88, 22], [86, 20], [80, 15], [80, 10], [77, 8], [73, 16], [73, 21], [69, 22], [67, 25], [62, 25], [57, 26], [56, 27], [52, 28], [49, 30], [48, 30], [50, 26], [52, 24], [56, 26], [57, 23], [59, 22], [55, 17], [52, 16], [45, 13], [43, 13], [39, 21], [35, 28], [33, 30], [35, 32], [36, 36], [30, 36], [27, 37], [26, 40], [23, 40], [23, 37], [21, 39], [19, 42], [15, 45], [13, 45], [16, 41], [18, 40], [16, 38], [15, 40], [12, 42], [9, 44], [4, 43], [3, 42], [0, 39], [-2, 37], [-5, 36]],
    [[-17, 21], [-17, 15], [-12, 8], [-8, 4], [-2, 5], [6, 4], [9, 4], [10, 2], [9, -1], [12, -5], [13, -12], [12, -17], [15, -27], [18, -34], [20, -35], [26, -34], [32, -29], [35, -24], [35, -20], [40, -15], [40, -10], [39, -5], [42, 0], [48, 5], [51, 11], [44, 11], [43, 12], [38, 18], [35, 24], [33, 28], [32, 31], [29, 31], [25, 32], [20, 31], [20, 33], [11, 33], [10, 37], [3, 37], [-2, 35], [-6, 36], [-10, 30], [-13, 27]],
    [[44, -25], [47, -25], [50, -15], [49, -12], [44, -17]],
    [[114, -22], [114, -26], [115, -34], [118, -35], [124, -34], [129, -32], [132, -32], [135, -35], [138, -35], [140, -38], [144, -38], [147, -39], [150, -37], [153, -32], [153, -25], [150, -22], [146, -19], [145, -15], [142, -11], [141, -17], [136, -15], [137, -12], [132, -11], [130, -13], [127, -14], [122, -18]],
    [[-180, -90], [180, -90], [180, -78], [160, -70], [140, -66], [110, -66], [80, -67], [50, -67], [20, -70], [0, -70], [-20, -73], [-45, -77], [-60, -73], [-58, -64], [-65, -66], [-75, -72], [-100, -73], [-130, -74], [-160, -78], [-180, -78]],
    [[-5, 50], [1, 51], [2, 53], [-1, 55], [-2, 58], [-5, 58.5], [-6, 57], [-5, 55], [-3, 54], [-4, 52]],
    [[-10, 52], [-6, 52], [-6, 55], [-8, 55]],
    [[130, 31], [131, 34], [135, 34], [140, 35], [141, 38], [142, 41], [140, 41], [139, 38], [136, 36], [133, 35]],
    [[109, 2], [111, -3], [116, -4], [119, 1], [117, 7]],
    [[95, 5], [98, 4], [104, -3], [106, -6], [101, -2]],
    [[131, -1], [141, -3], [150, -10], [143, -9], [138, -8]],
    [[172, -35], [178, -38], [175, -41], [172, -41], [170, -46], [167, -46]],
    [[-24, 65], [-14, 66], [-14, 64.5], [-22, 63.5]],
    [[-85, 22], [-74, 20], [-77, 20], [-82, 22.7]],
];
const SEAS = [   // Xəzər (Bakı Abşeronda!) və Qara dəniz — qurunun içindən kəsilir
    [[46.8, 44.5], [48, 46.6], [50, 46.6], [53, 47], [53.5, 45], [51, 44.5], [52.5, 42], [53, 41.5], [54, 40], [53, 38.5], [54, 37.3], [51, 36.8], [49.5, 37.5], [49, 38.5], [49.4, 39.5], [50.4, 40.3], [49.6, 40.7], [49, 41.5], [48, 42.5], [47.5, 43], [47, 44]],
    [[28, 41.2], [29, 41], [33, 42], [36, 41.5], [41.5, 41.5], [41.5, 43], [39, 44.5], [37, 45], [35, 45], [33.5, 44.5], [33, 46], [31, 46.6], [30, 45.5], [28.6, 44], [28, 42.5]],
];

function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function polys(g, list, W, H) {
    for (const poly of list) {
        g.beginPath();
        poly.forEach(([lon, lat], i) => { const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H; i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.closePath(); g.fill();
    }
}

const cache = {};

/** Yer: {day, aux} kətanları. aux: R = şəhər işıqları, G = okean maskası (xətti verilənlər). */
export function earthCanvases() {
    if (cache.earth) return cache.earth;
    const W = 1024, H = 512, N = makeNoise(7);
    const mask = canvas(W, H), mg = mask.getContext("2d");
    mg.fillStyle = "#000"; mg.fillRect(0, 0, W, H);
    mg.fillStyle = "#fff"; polys(mg, LAND, W, H);
    mg.fillStyle = "#000"; polys(mg, SEAS, W, H);
    const soft = canvas(W, H), sg = soft.getContext("2d");
    sg.filter = "blur(3px)"; sg.drawImage(mask, 0, 0);
    const wide = canvas(W, H), wg = wide.getContext("2d");
    wg.filter = "blur(14px)"; wg.drawImage(mask, 0, 0);
    const S = sg.getImageData(0, 0, W, H).data, Wd = wg.getImageData(0, 0, W, H).data;
    const day = canvas(W, H), aux = canvas(W, H);
    const dg = day.getContext("2d"), ag = aux.getContext("2d");
    const D = dg.createImageData(W, H), A = ag.createImageData(W, H);
    const deep = [10, 34, 78], midO = [18, 62, 120], shallow = [36, 112, 150];
    const trop = [40, 98, 42], temp = [78, 120, 56], boreal = [44, 80, 52], tundra = [122, 118, 88], desert = [205, 172, 112], steppe = [160, 150, 92], ice = [238, 243, 247];
    for (let y = 0; y < H; y++) {
        const lat = 90 - (y + 0.5) / H * 180, a = Math.abs(lat), v = y / H;
        for (let x = 0; x < W; x++) {
            const u = x / W;
            const wx = (N.fbm(u, v * 0.5, 6, 3) - 0.5) * 26, wy = (N.fbm(u + 0.37, v * 0.5 + 0.21, 6, 3) - 0.5) * 18;
            const sx = ((Math.round(x + wx) % W) + W) % W, sy = Math.max(0, Math.min(H - 1, Math.round(y + wy)));
            const k = (sy * W + sx) * 4;
            const fine = N.fbm(u, v * 0.5, 48, 4);
            const landV = S[k] / 255 + (fine - 0.5) * 0.55;
            const land = landV > 0.5;
            const detail = N.fbm(u + 0.11, v * 0.5 + 0.5, 96, 3);
            const lon = u * 360 - 180;
            let c, city = 0;
            if (land) {
                const moist = N.fbm(u + 0.5, v * 0.5, 8, 4);
                if ((lat > 59 && lon > -75 && lon < -12) || lat < -62 || a > 74) c = ice;
                else {
                    if (a < 12) c = mixc(trop, temp, smooth(0.6, 0.8, 1 - moist) * 0.6);
                    else if (a < 35) c = mixc(temp, desert, smooth(0.42, 0.6, 1 - moist + 0.25 * Math.exp(-(((a - 24) / 8) ** 2))));
                    else if (a < 50) c = mixc(temp, steppe, smooth(0.45, 0.65, 1 - moist + (lon > 45 && lon < 115 && lat > 0 ? 0.18 : 0)));
                    else if (a < 63) c = mixc(boreal, temp, smooth(0.5, 0.7, moist) * 0.4);
                    else c = mixc(boreal, tundra, smooth(62, 68, a));
                    const hills = 0.82 + 0.36 * detail;
                    c = [c[0] * hills, c[1] * hills, c[2] * hills];
                    if (a < 62 && a > 0) {
                        const cn = N.fbm(u + 0.73, v * 0.5 + 0.3, 64, 3);
                        const dens = a > 20 && a < 58 ? 1 : 0.55;
                        city = Math.max(0, (cn - 0.64) * 3.2) * dens * (1 - smooth(0.35, 0.6, 1 - moist) * 0.7);
                    }
                }
            } else {
                const near = Wd[k] / 255, nearFine = S[k] / 255;
                c = mixc(mixc(deep, midO, 0.35 + 0.4 * detail), shallow, Math.min(1, near * 1.1 + nearFine * 0.6) * 0.75);
                if (a > 76) c = mixc(c, ice, smooth(76, 82, a) * (0.6 + 0.4 * detail));
            }
            const i = (y * W + x) * 4;
            D.data[i] = c[0]; D.data[i + 1] = c[1]; D.data[i + 2] = c[2]; D.data[i + 3] = 255;
            A.data[i] = Math.min(255, city * 255); A.data[i + 1] = land ? 0 : 255; A.data[i + 2] = 0; A.data[i + 3] = 255;
        }
    }
    dg.putImageData(D, 0, 0); ag.putImageData(A, 0, 0);
    return (cache.earth = {day, aux});
}

export function cloudCanvas() {
    if (cache.clouds) return cache.clouds;
    const W = 1024, H = 512, N = makeNoise(31), c = canvas(W, H), g = c.getContext("2d"), img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
        const lat = 90 - (y + 0.5) / H * 180, a = Math.abs(lat), v = y / H;
        const band = 0.45 + 0.25 * Math.exp(-(((a - 55) / 12) ** 2)) + 0.2 * Math.exp(-(((lat - 5) / 7) ** 2)) - 0.18 * Math.exp(-(((a - 25) / 8) ** 2));
        for (let x = 0; x < W; x++) {
            const u = x / W;
            const sw = N.fbm(u, v * 0.5, 4, 2) * 0.06;
            const n = N.fbm(u + sw, v * 0.5 + sw, 10, 6);
            const al = smooth(0.62 - band * 0.25, 0.78 - band * 0.2, n);
            const i = (y * W + x) * 4;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = al * 235;
        }
    }
    g.putImageData(img, 0, 0);
    return (cache.clouds = c);
}

/** Ay albedosu. u = 0,5 yaxın tərəfin mərkəzidir (Yerə baxan üz). */
export function moonCanvas() {
    if (cache.moon) return cache.moon;
    const W = 1024, H = 512, N = makeNoise(99), c = canvas(W, H), g = c.getContext("2d");
    const P = (lon, lat) => [(lon + 180) / 360 * W, (90 - lat) / 180 * H];
    g.fillStyle = "#9a9792"; g.fillRect(0, 0, W, H);
    const maria = [[-16, 33, 17, 13], [17, 28, 10, 9], [30, 8, 12, 9], [59, 17, 7, 6], [51, -8, 9, 7], [-17, -21, 10, 8], [-55, 15, 22, 28], [-38, -10, 10, 9], [5, 56, 30, 4], [38, -18, 6, 5], [-27, 10, 7, 6], [3, 14, 6, 5]];
    for (const [lon, lat, rx, ry] of maria) {
        const [x, y] = P(lon, lat), sx = rx / 360 * W / Math.cos(lat * Math.PI / 180), sy = ry / 180 * H;
        const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(sx, sy));
        gr.addColorStop(0, "rgba(52,52,56,.85)"); gr.addColorStop(0.7, "rgba(60,60,64,.7)"); gr.addColorStop(1, "rgba(70,70,72,0)");
        g.save(); g.translate(x, y); g.scale(sx / Math.max(sx, sy), sy / Math.max(sx, sy)); g.translate(-x, -y);
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, Math.max(sx, sy), 0, 6.283); g.fill(); g.restore();
    }
    for (let i = 0; i < 520; i++) {
        const lat = Math.asin(N.rnd() * 2 - 1) * 180 / Math.PI, lon = N.rnd() * 360 - 180;
        const r = 0.6 + Math.pow(N.rnd(), 3.2) * 9;
        const [x, y] = P(lon, lat), sx = r / Math.max(0.2, Math.cos(lat * Math.PI / 180));
        g.strokeStyle = `rgba(215,212,205,${0.18 + N.rnd() * 0.25})`; g.lineWidth = Math.max(0.6, r * 0.28);
        g.beginPath(); g.ellipse(x, y, sx, r, 0, 0, 6.283); g.stroke();
        g.fillStyle = `rgba(60,58,56,${0.12 + N.rnd() * 0.15})`; g.beginPath(); g.ellipse(x, y, sx * 0.7, r * 0.7, 0, 0, 6.283); g.fill();
    }
    for (const [lon, lat, n, len] of [[-11, -43, 16, 70], [-20, 10, 12, 45], [-38, 8, 8, 28]]) {
        const [x, y] = P(lon, lat);
        for (let i = 0; i < n; i++) {
            const ang = N.rnd() * 6.283, l = len * (0.5 + N.rnd() * 0.6);
            g.strokeStyle = "rgba(235,232,225,.22)"; g.lineWidth = 1.6;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * l * 1.3, y + Math.sin(ang) * l * 0.7); g.stroke();
        }
        g.fillStyle = "rgba(245,242,236,.8)"; g.beginPath(); g.arc(x, y, 3, 0, 6.283); g.fill();
    }
    const img = g.getImageData(0, 0, W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const n = 0.8 + 0.4 * N.fbm(x / W, y / H * 0.5, 32, 4), i = (y * W + x) * 4;
        d[i] *= n; d[i + 1] *= n; d[i + 2] *= n * 0.98;
    }
    g.putImageData(img, 0, 0);
    return (cache.moon = c);
}

export function glowCanvas() {
    if (cache.glow) return cache.glow;
    const c = canvas(256, 256), g = c.getContext("2d"), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.12, "rgba(255,250,230,.85)"); gr.addColorStop(0.3, "rgba(255,220,150,.32)");
    gr.addColorStop(0.6, "rgba(255,170,80,.08)"); gr.addColorStop(1, "rgba(255,150,60,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    return (cache.glow = c);
}

export function dotCanvas() {
    if (cache.dot) return cache.dot;
    const c = canvas(32, 32), g = c.getContext("2d"), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.75)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    return (cache.dot = c);
}

/** Səma: tünd fon + Süd Yolu zolağı (ekliptikaya ~60° meylli). */
export function skyCanvas() {
    if (cache.sky) return cache.sky;
    const W = 1024, H = 512, N = makeNoise(5), c = canvas(W, H), g = c.getContext("2d"), img = g.createImageData(W, H);
    const inc = 60 * Math.PI / 180, nx = 0, ny = Math.cos(inc), nz = Math.sin(inc);
    for (let y = 0; y < H; y++) {
        const th = (y + 0.5) / H * Math.PI;
        for (let x = 0; x < W; x++) {
            const ph = x / W * 2 * Math.PI;
            const dx = -Math.cos(ph) * Math.sin(th), dy = Math.cos(th), dz = Math.sin(ph) * Math.sin(th);
            const b = Math.asin(Math.max(-1, Math.min(1, dx * nx + dy * ny + dz * nz)));
            const n = N.fbm(x / W, y / H * 0.5, 12, 5);
            const core = Math.exp(-((b / 0.2) ** 2)) * (0.35 + 0.9 * n) * (0.65 + 0.35 * Math.cos(ph - 1.1));
            const dust = Math.exp(-((b / 0.035) ** 2)) * smooth(0.45, 0.7, n) * 0.5;
            const v = Math.max(0, core - dust) * 1, i = (y * W + x) * 4;
            img.data[i] = 4 + v * 52; img.data[i + 1] = 6 + v * 50; img.data[i + 2] = 14 + v * 62; img.data[i + 3] = 255;
        }
    }
    g.putImageData(img, 0, 0);
    return (cache.sky = c);
}
