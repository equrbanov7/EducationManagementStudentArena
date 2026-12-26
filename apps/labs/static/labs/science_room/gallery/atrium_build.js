// İkimərtəbəli muzeyin görünüşü: divar, döşəmə, pilləkən, sütun, şüşə tavan, qapılar. İşıq əvvəlcədən təpə rənglərinə yazılır:
// səhnədə lampa və kölgə hesablanmır, təkrarlanan hissələr bir çağırışla çəkilir (InstancedMesh).
import {SIZE, STAIR, WING} from "./atrium_walk.js";
import {canvasOf, floorTexture, poolTexture, themeOf, wallTexture, wrapText} from "./themes.js";

const TAU = Math.PI * 2, SERIF = 'Georgia, "Times New Roman", serif', SANS = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif';
const DOOR = {w: 1.9, h: 2.75, room: 1.7}, CEIL = SIZE.rise - 0.45, ROOF = SIZE.top + 0.9, RIDGE = SIZE.top + 3, ARCH = 1.3;
const COLOR = {stone: "#fffaf0", trim: "#efe5d2", damask: "#a35a45", gold: "#c79a45", wood: "#5a3a24", rail: "#4b3524", carpet: "#8f2f22", ceiling: "#fdf9f0", granite: "#b9bbc2"};
/** Qapı üslubları lobby.css-dəki ilə eynidir: [forma, qanad, haşiyə]. */
const STYLES = {
    heritage: ["pointed", "#7a3f1d", "#c0924a"], museum: ["round", "#17352c", "#c79a45"], marble: ["round", "#d9d0c0", "#a8874a"], tech: ["rect", "#1f3460", "#2f83a5"], night: ["rect", "#1a2636", "#c8a25a"],
    brick: ["round", "#35312e", "#8d4c36"], wood: ["rect", "#8a5c36", "#5e3b1f"], plaster: ["rect", "#f3eee4", "#6a6052"], memorial: ["rect", "#26282d", "#8a6d40"], free: ["round", "#f3b23a", "#1f7a8c"], more: ["rect", "#6d4526", "#b08a4a"],
};
export const styleOf = door => STYLES[door.kind === "hall" ? door.hall.theme : door.kind] || STYLES.plaster;
/** Boş aralıqlardakı rəsmlər (hamısı ictimai mülkiyyət, mənbələri photos_museum.js-dədir): [fayl, hündürlük/en]. */
const PAINTINGS = [["p_starry", 0.792], ["p_wave", 0.672], ["p_impression", 0.775], ["p_hunters", 0.712], ["p_ninth", 0.672], ["p_nightwatch", 0.814], ["p_venus", 0.628], ["p_jatte", 0.666], ["p_volga", 0.468], ["p_supper", 0.521]];
const museumUrl = name => new URL(`./museum/${name}.webp`, import.meta.url).href;
const smooth = t => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

/** Bişmiş işıq: şüşə tavandan gələn gün işığı eyvanın altında zəifləyir və istiləşir, döşəmə ilə divarın küncü tündləşir. */
function lightOf(plan) {
    const {inner} = plan;
    return (x, y, z, nx, ny, nz) => {
        const under = smooth(Math.max(Math.abs(x) - inner.x, Math.abs(z) - inner.z, 0) / SIZE.deck), low = y < CEIL + 0.1;
        const side = ny > 0.5 ? 1 : ny < -0.5 ? 0.88 : 0.94 + nz * 0.025 - Math.abs(nx) * 0.02;
        const level = y - (y >= SIZE.rise - 0.01 ? SIZE.rise : 0), corner = Math.abs(ny) > 0.5 ? 0 : 0.17 * Math.exp(-level / 0.22) + 0.07 * Math.exp(-Math.abs((low ? CEIL : SIZE.top) - y) / 0.3);
        const v = side * (1 - under * (low ? 0.08 : 0.05)) * (1 - corner), warm = under * 0.035;
        return [v, v * (1 - warm * 0.45), v * (1 - warm * 1.3)];
    };
}

/** Bir materialın bütün səthləri tək həndəsədə toplanır. */
function createBatch(THREE, light) {
    const position = [], uv = [], color = [], index = [], tint = new THREE.Color(), base = new THREE.Color();
    /** o: künc, u və v: tərəflər (vektor). Üz tərəfi u × v istiqamətindədir. */
    function panel(o, u, v, {hue = "#ffffff", tile = 1, uvs = null, step = 1.2, lit = 1} = {}) {
        const lu = Math.hypot(...u), lv = Math.hypot(...v), nu = Math.max(1, Math.ceil(lu / step)), nv = Math.max(1, Math.ceil(lv / step)), first = position.length / 3;
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map(k => k / (lu * lv));
        base.set(hue);
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
            const a = i / nu, b = j / nv, p = [0, 1, 2].map(k => o[k] + u[k] * a + v[k] * b);
            position.push(...p);
            uv.push(...(uvs ? [uvs[0] + (uvs[2] - uvs[0]) * a, uvs[1] + (uvs[3] - uvs[1]) * b] : Math.abs(n[1]) > 0.5 ? [p[0] / tile, -p[2] / tile] : [(Math.abs(n[0]) > 0.5 ? p[2] : p[0]) / tile, p[1] / tile]));
            const l = lit === 1 ? light(...p, ...n) : typeof lit === "function" ? lit(a, b) : [lit, lit, lit];
            tint.setRGB(...l.map(k => Math.min(1.6, k)), THREE.SRGBColorSpace);
            color.push(tint.r * base.r, tint.g * base.g, tint.b * base.b);
        }
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = first + j * (nu + 1) + i, c = a + nu + 1; index.push(a, a + 1, c + 1, a, c + 1, c); }
    }
    /** Düz qutu; `skip` — görünməyən üzlər ("bottom" və s. yox, sadəcə alt üz). */
    function box(x, y, z, w, h, d, options = {}) {
        const a = x - w / 2, b = x + w / 2, c = y, e = y + h, f = z - d / 2, g = z + d / 2;
        panel([a, c, g], [w, 0, 0], [0, h, 0], options); panel([b, c, f], [-w, 0, 0], [0, h, 0], options);
        panel([b, c, g], [0, 0, -d], [0, h, 0], options); panel([a, c, f], [0, 0, d], [0, h, 0], options);
        panel([a, e, g], [w, 0, 0], [0, 0, -d], options); if (c > 0.01) panel([a, c, f], [w, 0, 0], [0, 0, d], options);
    }
    return {panel, box, build() {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3)); g.setIndex(index);
        return g;
    }};
}

/** Hazır formanı normala görə rəngləyir (instansların işığı). */
function shadeGeometry(THREE, g, front = [0.35, 0.5, 0.8]) {
    const n = g.attributes.normal, c = new Float32Array(n.count * 3), t = new THREE.Color(), len = Math.hypot(...front);
    for (let i = 0; i < n.count; i++) { const v = 0.84 + (0.17 * (n.getX(i) * front[0] + n.getY(i) * front[1] + n.getZ(i) * front[2])) / len; t.setRGB(v, v, v, THREE.SRGBColorSpace); c.set([t.r, t.g, t.b], i * 3); }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return g;
}

// ── kətanda çəkilənlər ────────────────────────────────────────────────────
const EMBLEMS = {
    history: "M-8 9H8M-7 6H7M-5 6V-4M0 6V-4M5 6V-4M-8 -4H8L0 -10Z", sculpture: "M-7 10H7M-4 10V6C-9 5 -8 1 -4 0C-7 -9 7 -9 4 0C8 1 9 5 4 6V10", painting: "M-9 -7H9V8H-9ZM-9 5L-3 -1L1 4L4 1L9 6M4 -4H5",
    it: "M-4 -6L-10 0L-4 6M4 -6L10 0L4 6M2 -9L-2 9", ai: "M-8 -6L0 0L-8 6M8 -6L0 0L8 6M-8 -6V6M8 -6V6M-1 0H1", architecture: "M-9 10V-1A9 9 0 0 1 9 -1V10M-4 10V1A4 4 0 0 1 4 1V10M-11 10H11", illusions: "M-10 0A10 10 0 0 1 10 0A8 8 0 0 1 -6 0A6 6 0 0 1 6 0A4 4 0 0 1 -2 0A2 2 0 0 1 2 0",
    carpet: "M0 -10L8 0L0 10L-8 0ZM0 -5L4 0L0 5L-4 0Z", instruments: "M-3 7V-8L7 -10V5M-3 7A3 2.4 0 1 1 -9 7A3 2.4 0 1 1 -3 7M7 5A3 2.4 0 1 1 1 5A3 2.4 0 1 1 7 5", nature: "M-8 8C-9 -5 0 -9 9 -9C9 2 4 9 -5 6M-9 10L3 -3", space: "M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0M-10 4C-6 9 12 -3 9 -6",
    ancient: "M-10 8L0 -9L10 8ZM0 -9L4 8", inventions: "M-3 10H3M-3 7H3M-3 4C-9 -1 -6 -10 0 -10C6 -10 9 -1 3 4ZM0 4V-3", cultures: "M-9 0A9 9 0 1 0 9 0A9 9 0 1 0 -9 0M-9 0H9M0 -9C-6 -4 -6 4 0 9C6 4 6 -4 0 -9", wonders: "M0 -10L2.6 -3.4L9.5 -3.1L4.1 1.2L6 8L0 4.2L-6 8L-4.1 1.2L-9.5 -3.1L-2.6 -3.4Z",
    demo: "M-9 9L-2 -3L5 9ZM0 -5A5 5 0 1 1 6 0", free: "M-9 9C-9 3 -5 2 -3 4C-1 6 -4 9 -9 9M-2 3L8 -9L10 -7L0 5", more: "M-9 9V-6H-3V9M-1 9V-6H5V9M-10 9H10M7 9V-6H10",
};
function emblem(g, id, title, x, y, r, ink) {
    g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = ink; g.lineWidth = r * 0.07; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
    if (EMBLEMS[id]) { const k = r / 17; g.scale(k, k); g.lineWidth = 1.7; g.lineJoin = g.lineCap = "round"; g.stroke(new Path2D(EMBLEMS[id])); }
    else { g.font = `700 ${r * 1.05}px ${SERIF}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText((title || "?").trim().charAt(0).toLocaleUpperCase("az"), 0, r * 0.06); }
    g.restore();
}
export const titleOf = door => (door.kind === "free" ? "Sərbəst otaq" : door.kind === "more" ? "Digər zallar" : door.hall.title);
const SIGN = {w: 640, h: 160, cols: 3}, ROOM = {w: 256, h: 256, cols: 8};

function drawSign(g, door, x, y) {
    const {w, h} = SIGN, dark = door.kind === "memorial", [, , trim] = styleOf(door), ink = dark ? "#f1e2b8" : "#2a2119", title = titleOf(door);
    g.save(); g.translate(x, y); g.fillStyle = dark ? "#17181b" : "#fffdf6"; g.fillRect(0, 0, w, h);
    g.strokeStyle = trim; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12); g.lineWidth = 2; g.strokeRect(20, 20, w - 40, h - 40);
    const icon = !dark; if (icon) emblem(g, door.id, title, 88, h / 2, 46, ink);
    let size = 56, lines;
    const left = icon ? 154 : 40, width = w - left - 34;
    do { size -= 3; g.font = `700 ${size}px ${SERIF}`; lines = wrapText(g, title, width, 9); } while ((lines.length > 2 || lines.some(l => g.measureText(l).width > width)) && size > 33);
    lines = wrapText(g, title, width, 2);
    g.fillStyle = ink; g.textBaseline = "middle"; g.textAlign = icon ? "left" : "center";
    lines.forEach((l, i) => g.fillText(l, icon ? left : w / 2, h / 2 + 3 + (i - (lines.length - 1) / 2) * size * 1.12));
    g.restore();
}
/** Qapının içi: zalın divarı, döşəməsi və bir əsəri. */
function drawRoom(g, door, x, y, image) {
    const {w, h} = ROOM, free = door.kind === "free", t = themeOf(door.hall?.theme || "plaster"), wall = free ? "#fff8e8" : door.kind === "more" ? "#d9c4a0" : t.wall;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = wall; g.fillRect(0, 0, w, h);
    const lamp = g.createRadialGradient(w / 2, h * 0.36, 8, w / 2, h * 0.42, w * 0.7); lamp.addColorStop(0, "rgba(255,244,214,.62)"); lamp.addColorStop(1, "rgba(255,244,214,0)"); g.fillStyle = lamp; g.fillRect(0, 0, w, h);
    if (free) splashes(g, w, h, 9);
    else if (door.kind === "more") { const hues = ["#7a3f1d", "#17352c", "#1f3460", "#8d4c36"]; hues.forEach((c, i) => { const dx = 34 + i * 50; g.fillStyle = "#f8f4ec"; g.fillRect(dx - 4, 66, 46, 134); g.fillStyle = c; g.fillRect(dx, 72, 38, 128); g.fillStyle = "#e3b04b"; g.fillRect(dx + 30, 136, 4, 8); }); }
    else if (image) {
        const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height, k = Math.min(150 / iw, 158 / ih), pw = iw * k, ph = (ih * k * 0.92), px = (w - pw) / 2, py = 112 - ph / 2;
        g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 12; g.shadowOffsetY = 5; g.fillStyle = t.frame; g.fillRect(px - 6, py - 6, pw + 12, ph + 12); g.shadowColor = "transparent"; g.drawImage(image, px, py, pw, ph);
    } else { g.fillStyle = t.frame; g.fillRect(66, 50, 124, 116); g.fillStyle = "#f7f1e4"; g.fillRect(72, 56, 112, 104); emblem(g, door.id, titleOf(door), w / 2, 108, 36, "#6b5a40"); }
    g.restore();
}
const PAINT = ["#e2412f", "#f3b23a", "#1f7a8c", "#2f8f5b", "#7b4aa8", "#ee7ba6", "#2b57b8"];
function splashes(g, w, h, seed) {
    let a = seed; const rand = () => { a = (a * 16807) % 2147483647; return (a & 0xfffff) / 0x100000; };
    for (let i = 0; i < 15; i++) {
        const x = w * (0.08 + rand() * 0.84), y = h * (0.06 + rand() * 0.8), r = w * (0.03 + rand() * 0.07), arms = 9 + Math.floor(rand() * 6);
        g.fillStyle = PAINT[i % PAINT.length]; g.beginPath();
        for (let k = 0; k <= arms * 2; k++) { const an = (k / (arms * 2)) * TAU, rr = r * (k % 2 ? 0.72 : 1 + rand() * 0.75); g[k ? "lineTo" : "moveTo"](x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
        g.closePath(); g.lineJoin = "round"; g.lineWidth = r * 0.36; g.strokeStyle = g.fillStyle; g.stroke(); g.fill();
        for (let k = 0; k < 5; k++) { const an = rand() * TAU, d = r * (1.7 + rand() * 1.6); g.beginPath(); g.arc(x + Math.cos(an) * d, y + Math.sin(an) * d, r * (0.08 + rand() * 0.17), 0, TAU); g.fill(); }
        if (i % 3 === 0) { g.fillRect(x - r * 0.12, y, r * 0.24, r * (1.6 + rand() * 1.4)); }
    }
}
const skyCanvas = () => canvasOf(512, 512, (g, w, h) => {
    const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, "#a9cfea"); f.addColorStop(1, "#eef6f8"); g.fillStyle = f; g.fillRect(0, 0, w, h);
    let a = 77; const rand = () => { a = (a * 16807) % 2147483647; return (a & 0xfffff) / 0x100000; };
    for (let i = 0; i < 60; i++) { const x = rand() * w, y = rand() * h, r = 30 + rand() * 70; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const c = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); c.addColorStop(0, "rgba(255,255,255,.3)"); c.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = c; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r); } }
});
/** Pəncərədən görünən park: göy, uzaq təpələr, ağaclar. */
const parkCanvas = () => canvasOf(512, 512, (g, w, h) => {
    const f = g.createLinearGradient(0, 0, 0, h * 0.7); f.addColorStop(0, "#9ccbe8"); f.addColorStop(1, "#f3f7ee"); g.fillStyle = f; g.fillRect(0, 0, w, h);
    let a = 19; const rand = () => { a = (a * 16807) % 2147483647; return (a & 0xfffff) / 0x100000; };
    [["#b9d2cf", 0.62, 26], ["#93b89f", 0.68, 18]].forEach(([c, y, k]) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, h * y - Math.sin((x / w) * TAU * 2 + k) * k); g.lineTo(w, h); g.fill(); });
    g.filter = "blur(1.5px)";
    for (let i = 0; i < 46; i++) { const x = rand() * w, y = h * (0.7 + rand() * 0.08), r = 16 + rand() * 26; g.fillStyle = ["#5f8f5c", "#4c7d52", "#78a566"][i % 3]; for (const dx of [-w, 0, w]) { g.beginPath(); g.ellipse(x + dx, y, r * 0.8, r, 0, 0, TAU); g.fill(); } }
    const lawn = g.createLinearGradient(0, h * 0.78, 0, h); lawn.addColorStop(0, "#8fb96e"); lawn.addColorStop(1, "#b9d292"); g.fillStyle = lawn; g.fillRect(0, h * 0.78, w, h);
});
const leafCanvas = () => canvasOf(128, 384, (g, w, h) => {
    g.fillStyle = "#e4e4e4"; g.fillRect(0, 0, w, h); g.strokeStyle = "#9a9a9a"; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
    for (const [y, k] of [[22, 96], [136, 96], [250, 112]]) { g.fillStyle = "#c9c9c9"; g.fillRect(20, y, w - 40, k); g.strokeStyle = "#8d8d8d"; g.lineWidth = 3; g.strokeRect(20, y, w - 40, k); g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.strokeRect(25, y + 5, w - 50, k - 10); }
});
const starCanvas = () => canvasOf(1024, 1024, (g, w) => {
    g.translate(w / 2, w / 2); const disc = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); };
    disc(506, "#6e5a3c"); disc(494, "#f1e9d8"); disc(430, "#8f3a28"); disc(418, "#efe4cd");
    const star = (r, k, n, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, q = i % 2 ? r * k : r; g.lineTo(Math.sin(a) * q, -Math.cos(a) * q); } g.fill(); };
    star(414, 0.62, 16, "#c9a866"); star(372, 0.7, 8, "#3f5f5a"); star(330, 0.72, 8, "#f1e6cf"); star(250, 0.62, 8, "#8f3a28"); star(170, 0.7, 8, "#f1e6cf"); disc(74, "#c9a866"); disc(50, "#3f5f5a");
    for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU; g.fillStyle = i % 2 ? "#3f5f5a" : "#8f3a28"; g.beginPath(); g.arc(Math.sin(a) * 462, Math.cos(a) * 462, 13, 0, TAU); g.fill(); }
});
/** Tavanın çərçivəsindən keçən gün işığı: döşəmədə maili kvadratlar. */
const sunCanvas = () => canvasOf(512, 512, (g, w) => {
    g.filter = "blur(5px)"; g.fillStyle = "rgba(255,240,200,.95)"; g.setTransform(1, 0, -0.42, 1, w * 0.36, 0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) g.fillRect(40 + c * 150, 34 + r * 114, 130, 96);
});

/** createMuseum(THREE, {plan, scene, keep, anisotropy, picture(hall) → Promise<şəkil>, wake}) → {doors, solids, …} */
export function createMuseum(THREE, {plan, scene, keep, anisotropy, picture, wake}) {
    const light = lightOf(plan), {inner, depth} = plan, H = SIZE.half, UP = SIZE.rise, half = DOOR.w / 2;
    const tex = (source, repeat) => { const t = keep(new THREE.CanvasTexture(source)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    const mat = options => keep(new THREE.MeshBasicMaterial({vertexColors: true, ...options}));
    const batch = {}, use = name => (batch[name] ??= createBatch(THREE, light));
    const stone = use("stone"), plaster = use("plaster"), plain = use("plain"), floor = use("floor"), parquet = use("parquet"), granite = use("granite"), slab = use("slab"), rooms = use("rooms"), sky = use("sky"), park = use("park");
    const dummy = new THREE.Object3D(), tone = new THREE.Color();
    /** rows: [x, y, z, sx, sy, sz, {ry, rx, rz, hue}] */
    function many(geometry, material, rows) {
        const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, rows.length)); keep(mesh); mesh.count = rows.length;
        rows.forEach(([x, y, z, sx = 1, sy = 1, sz = 1, {ry = 0, rx = 0, rz = 0, hue = "#ffffff"} = {}], i) => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, "YXZ"); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, tone.set(hue)); });
        mesh.frustumCulled = false; scene.add(mesh);
        return mesh;
    }

    // ── divarlar: qapı yerləri açıq qalır ─────────────────────────────────
    const walls = [["north", 0, 1, H, depth], ["south", 0, -1, H, depth], ["west", 1, 0, depth, H], ["east", -1, 0, depth, H]];
    for (const fl of [0, 1]) for (const [name, nx, nz, reach, far] of walls) {
        const y = fl * UP, high = fl ? SIZE.top - UP : CEIL, out = fl ? plaster : stone, options = fl ? {hue: COLOR.damask, tile: 3} : {hue: COLOR.stone, tile: 3.4};
        const u = [nz, 0, -nx], at = (s, h) => [-nx * far + u[0] * s, y + h, -nz * far + u[2] * s];
        const holes = plan.doors.filter(d => d.floor === fl && d.wall === name).map(d => ({s: d.x * u[0] + d.z * u[2], w: half, h: DOOR.h}));
        if (!fl && name === "west" && plan.wing) holes.push({s: -plan.wing.z, w: WING.half, h: WING.high});
        holes.sort((a, b) => a.s - b.s);
        let from = -reach;
        for (const hole of [...holes, null]) {
            const to = hole ? hole.s - hole.w : reach;
            out.panel(at(from, 0), u.map(k => k * (to - from)), [0, high, 0], {...options, step: 0.75});
            if (hole) { out.panel(at(to, hole.h), u.map(k => k * hole.w * 2), [0, high - hole.h, 0], {...options, step: 0.75}); from = hole.s + hole.w; }
        }
        // Haşiyə: aşağıda süpürgəlik, yuxarıda karniz. Qapı yerlərində süpürgəlik kəsilir.
        const strip = (a, b, h0, h1, t, hue) => { const o = at(a, h0).map((k, i) => k + [nx, 0, nz][i] * t), w = u.map(k => k * (b - a)); plain.panel(o, w, [0, h1 - h0, 0], {hue}); plain.panel(o.map((k, i) => k + (i === 1 ? h1 - h0 : 0)), w, [-nx * t, 0, -nz * t], {hue}); plain.panel(at(a, h0), w, [nx * t, 0, nz * t], {hue}); };
        from = -reach;
        for (const hole of [...holes, null]) { const to = hole ? hole.s - hole.w - 0.4 : reach; if (to > from) strip(from, to, 0, 0.2, 0.05, fl ? COLOR.wood : "#d9cbb0"); if (hole) from = hole.s + hole.w + 0.4; }
        strip(-reach, reach, high - 0.24, high, 0.1, COLOR.trim); strip(-reach, reach, high - 0.29, high - 0.25, 0.12, COLOR.gold);
    }

    // ── döşəmə, eyvan, tavan ──────────────────────────────────────────────
    floor.panel([-H, 0, depth], [2 * H, 0, 0], [0, 0, -2 * depth], {tile: 4.6, step: 0.9, hue: "#f3ede2"});
    const ring = [[-H, depth, 2 * H, SIZE.deck], [-H, -inner.z, 2 * H, SIZE.deck], [-H, inner.z, SIZE.deck, 2 * inner.z], [inner.x, inner.z, SIZE.deck, 2 * inner.z]];
    for (const [x, z, w, d] of ring) {
        parquet.panel([x, UP, z], [w, 0, 0], [0, 0, -d], {tile: 3.2, step: 0.9, hue: "#fff3e2"});
        plain.panel([x, CEIL, z - d], [w, 0, 0], [0, 0, d], {hue: COLOR.ceiling, step: 0.9}); plain.panel([x, SIZE.top, z - d], [w, 0, 0], [0, 0, d], {hue: COLOR.ceiling, step: 0.9});
    }
    const edges = [[-1, 0, inner.z, inner.x], [1, 0, inner.z, inner.x], [0, -1, inner.x, inner.z], [0, 1, inner.x, inner.z]];   // eyvanın kənarları: içəri baxan üzlər
    for (const [ex, ez, reach, far] of edges) {
        const u = [-ez, 0, ex], face = (y0, y1, t, hue) => plain.panel([ex * (far - t) - u[0] * reach, y0, ez * (far - t) - u[2] * reach], u.map(k => k * 2 * reach), [0, y1 - y0, 0], {hue, step: 0.9});
        const lip = (y, t, hue, up) => plain.panel([ex * (far - (up ? t : 0)) - u[0] * reach, y, ez * (far - (up ? t : 0)) - u[2] * reach], u.map(k => k * 2 * reach), [(up ? ex : -ex) * t, 0, (up ? ez : -ez) * t], {hue});
        face(CEIL, UP - 0.02, 0.16, COLOR.trim); face(CEIL + 0.12, CEIL + 0.17, 0.175, COLOR.gold);
        const curb = ez === -1 ? [[-reach, -STAIR.half], [STAIR.half, reach]] : [[-reach, reach]];      // pilləkənin çıxışında astana yoxdur
        for (const [a, b] of curb) { const m = (a + b) / 2, k = far - 0.08, across = ex ? 0.18 : b - a, along = ex ? b - a : 0.18; plain.box(ex ? ex * k : m, UP - 0.02, ex ? m : ez * k, across, 0.08, along, {hue: COLOR.trim}); } lip(CEIL, 0.16, COLOR.trim, false);
        face(SIZE.top, ROOF, 0.16, COLOR.trim); face(SIZE.top + 0.62, SIZE.top + 0.68, 0.2, COLOR.gold); lip(SIZE.top, 0.16, COLOR.trim, false);
    }
    const slope = [inner.x - 0.1, RIDGE - ROOF];
    sky.panel([-slope[0], ROOF, -inner.z], [slope[0], slope[1], 0], [0, 0, 2 * inner.z], {uvs: [0, 0, 1, 3], step: 3, lit: 1.02}); sky.panel([slope[0], ROOF, inner.z], [-slope[0], slope[1], 0], [0, 0, -2 * inner.z], {uvs: [0, 0, 1, 3], step: 3, lit: 1.08});
    for (const s of [-1, 1]) sky.panel([-s * -slope[0], ROOF, s * inner.z], [s * -2 * slope[0], 0, 0], [0, slope[1] + 0.1, 0], {uvs: [0, 0.3, 1, 0.8], lit: 1.04});

    // ── cənub divarı: giriş qapısı və hündür pəncərələr ───────────────────
    const glass = (x, y, w, h) => {
        const z = depth - 0.07; park.panel([x + w / 2, y, z], [-w, 0, 0], [0, h, 0], {uvs: [x / 9, y > UP ? 0.3 : 0.04, x / 9 + w / 6, y > UP ? 0.95 : 0.7], lit: 1.03});
        for (const dx of [-w / 2, w / 2]) plain.box(x + dx, y, z, 0.16, h, 0.16, {hue: COLOR.wood}); for (let i = 1; i < Math.round(w / 0.75); i++) plain.box(x - w / 2 + (i * w) / Math.round(w / 0.75), y, z, 0.05, h, 0.06, {hue: COLOR.wood});
        for (const dy of [0, h * 0.7, h]) plain.box(x, y + dy - 0.05, z, w + 0.16, 0.12, 0.13, {hue: COLOR.wood});
    };
    glass(0, 0.05, 3, 3); for (const x of [-6.2, 6.2]) glass(x, 0.7, 2.6, 2.7); for (const x of [-6.2, 0, 6.2]) glass(x, UP + 0.7, x ? 2.6 : 3.4, 3);

    // ── pilləkən ──────────────────────────────────────────────────────────
    const {foot, top} = plan.stair, sw = STAIR.half, dy = UP / 2 / STAIR.steps, cw = 1.35, treads = [];
    for (let i = 1; i <= STAIR.steps * 2; i++) treads.push({y: i * dy, z: foot - (i - 1) * STAIR.tread - (i > STAIR.steps ? STAIR.landing : 0), d: STAIR.tread + (i === STAIR.steps ? STAIR.landing : 0)});
    for (const {y, z, d} of treads) {
        stone.panel([-sw, y - dy, z], [2 * sw, 0, 0], [0, dy, 0], {tile: 3.4, hue: "#e9dfcc", step: 5, lit: 0.86}); stone.panel([-sw, y, z], [2 * sw, 0, 0], [0, 0, -d], {tile: 3.4, step: 5, lit: 1});
        plain.panel([-cw, y - dy, z + 0.006], [2 * cw, 0, 0], [0, dy + 0.006, 0], {hue: COLOR.carpet, step: 5, lit: 0.84}); plain.panel([-cw, y + 0.006, z + 0.006], [2 * cw, 0, 0], [0, 0, -d], {hue: COLOR.carpet, step: 5, lit: 1.06});
        for (const s of [-1, 1]) {
            stone.panel([s * sw, 0, s > 0 ? z : z - d], [0, 0, -s * d], [0, y, 0], {tile: 3.4, step: 2, hue: "#f3eadb"});
            plain.panel([s * (cw - 0.05) - 0.03, y + 0.009, z + 0.006], [0.06, 0, 0], [0, 0, -d], {hue: COLOR.gold, step: 5, lit: 1}); plain.panel([s * (cw - 0.05) - 0.03, y - dy, z + 0.009], [0.06, 0, 0], [0, dy, 0], {hue: COLOR.gold, step: 5, lit: 0.85});
        }
    }
    stone.panel([sw, 0, top], [-2 * sw, 0, 0], [0, CEIL, 0], {tile: 3.4});

    // ── sütunlar, tağlar, sürahi ──────────────────────────────────────────
    const lathe = (points, n = 20) => shadeGeometry(THREE, keep(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), n)));
    const column = lathe([[0.3, 0], [0.3, 0.12], [0.25, 0.16], [0.27, 0.24], [0.2, 0.3], [0.17, 2.72], [0.21, 2.78], [0.18, 2.84], [0.29, 3.02], [0.29, 3.12]]), white = mat({}), shaded = mat({});
    many(column, white, [0, 1].flatMap(f => plan.columns.filter(c => f || !c.upper).map(c => [c.x, f * UP, c.z, 1, (f ? SIZE.top - UP - ARCH : CEIL - ARCH) / 3.12, 1, {hue: f ? COLOR.trim : COLOR.stone}])));
    const arch = new THREE.Shape(); arch.moveTo(-0.5, 1); arch.lineTo(-0.5, 0); for (let i = 1; i <= 24; i++) { const a = Math.PI - (i / 24) * Math.PI; arch.lineTo(Math.cos(a) * 0.5, Math.sin(a) * 0.82); } arch.lineTo(0.5, 1);
    const archGeo = shadeGeometry(THREE, keep(new THREE.ExtrudeGeometry(arch, {depth: 0.34, bevelEnabled: false, curveSegments: 1}).translate(0, 0, -0.17))), spans = [];
    for (const f of [0, 1]) for (const [ex, ez, , far] of edges) {
        const row = plan.columns.filter(c => (f || !c.upper) &&  (ex ? c.x === ex * far : c.z === ez * far)).map(c => (ex ? c.z : c.x)).sort((a, b) => a - b);
        for (let i = 1; i < row.length; i++) spans.push({f, a: row[i - 1], b: row[i], ex, ez, far});
    }
    const spanRows = (f, list) => list.map(({a, b, ex, ez, far}) => { const m = (a + b) / 2; return [ex ? ex * far : m, (f ? SIZE.top : CEIL) - ARCH, ex ? m : ez * far, b - a - 0.02, ARCH, 1, {ry: ex ? Math.PI / 2 : 0, hue: f ? COLOR.trim : COLOR.stone}]; });
    const stairSpan = s => s.ez === -1 && s.a < 0 && s.b > 0;
    many(archGeo, shaded, [...spanRows(0, spans.filter(s => !s.f && !stairSpan(s))), ...spanRows(1, spans.filter(s => s.f))]);

    const unit = shadeGeometry(THREE, keep(new THREE.BoxGeometry(1, 1, 1))), bars = [], posts = [], HAND = 1.02;
    for (const s of spans.filter(s => s.f)) {
        const parts = stairSpan(s) ? [[s.a, -sw], [sw, s.b]] : [[s.a, s.b]];
        for (const [a, b] of parts) {
            const m = (a + b) / 2, len = b - a, p = (v, y) => (s.ex ? [s.ex * s.far, y, v] : [v, y, s.ez * s.far]), size = (w, h, t) => (s.ex ? [t, h, w] : [w, h, t]);
            bars.push([...p(m, UP + HAND), ...size(len, 0.07, 0.12), {hue: COLOR.rail}], [...p(m, UP + 0.16), ...size(len, 0.04, 0.05), {hue: COLOR.gold}], [...p(m, UP + HAND - 0.13), ...size(len, 0.03, 0.04), {hue: COLOR.gold}]);
            for (let i = 1, n = Math.round(len / 0.17); i < n; i++) posts.push([...p(a + (i * len) / n, UP + 0.03 + HAND / 2), 1, HAND - 0.06, 1, {hue: "#6b5138"}]);
        }
    }
    const flight = STAIR.steps * STAIR.tread, pitch = Math.atan2(UP / 2, flight), sloped = Math.hypot(flight, UP / 2);
    for (const s of [-1, 1]) {
        const x = s * (sw - 0.08);
        for (const [z0, y0] of [[foot, 0], [foot - flight - STAIR.landing, UP / 2]]) bars.push([x, y0 + UP / 4 + HAND, z0 - flight / 2, 0.12, 0.07, sloped + 0.05, {rx: pitch, hue: COLOR.rail}], [x, y0 + UP / 4 + HAND - 0.13, z0 - flight / 2, 0.04, 0.03, sloped, {rx: pitch, hue: COLOR.gold}]);
        bars.push([x, UP / 2 + HAND, foot - flight - STAIR.landing / 2, 0.12, 0.07, STAIR.landing + 0.05, {hue: COLOR.rail}], [x, UP / 2 + HAND - 0.13, foot - flight - STAIR.landing / 2, 0.04, 0.03, STAIR.landing, {hue: COLOR.gold}]);
        for (const {y, z, d} of treads) for (let k = 0, n = d > 1 ? 9 : 2; k < n; k++) { const at = z - (d * (k + 0.5)) / n, h = d > 1 ? HAND - 0.03 : HAND - dy * (0.5 - (k + 0.5) / n) - dy / 2 - 0.03; posts.push([x, y + h / 2, at, 1, h, 1, {hue: "#6b5138"}]); }
        plain.box(x, 0, foot + 0.12, 0.3, 1.3, 0.3, {hue: COLOR.trim}); plain.box(x, 1.3, foot + 0.12, 0.38, 0.08, 0.38, {hue: COLOR.gold});
    }
    many(shadeGeometry(THREE, keep(new THREE.CylinderGeometry(0.016, 0.016, 1, 6))), shaded, posts);
    const rafters = Math.round(inner.z / 0.9), tilt = Math.atan2(slope[1], slope[0]), beam = Math.hypot(...slope);
    for (let i = 0; i <= rafters; i++) for (const s of [-1, 1]) bars.push([(s * slope[0]) / 2, (ROOF + RIDGE) / 2 - 0.05, -inner.z + (2 * inner.z * i) / rafters, beam, i % 2 ? 0.07 : 0.16, i % 2 ? 0.05 : 0.11, {rz: -s * tilt, hue: "#f4efe4"}]);
    for (const k of [0.33, 0.66]) for (const s of [-1, 1]) bars.push([s * slope[0] * k, RIDGE - slope[1] * k - 0.03, 0, 0.06, 0.07, 2 * inner.z, {hue: "#f4efe4"}]);
    bars.push([0, RIDGE - 0.06, 0, 0.2, 0.2, 2 * inner.z, {hue: "#f4efe4"}]);

    // ── kürsü, oturacaq, boş aralıqlar ────────────────────────────────────
    for (const s of plan.statues) { stone.box(s.x, 0, s.z, 1.24, 0.14, 1.24, {tile: 3}); stone.box(s.x, 0.14, s.z, 1.02, 0.72, 1.02, {tile: 3, hue: "#efe6d6"}); stone.box(s.x, 0.86, s.z, 1.14, 0.1, 1.14, {tile: 3}); }
    for (const b of plan.benches) { plain.box(b.x, 0.36, b.z, b.hw * 2, 0.1, b.hd * 2, {hue: "#8a5c36"}); for (const s of [-1, 1]) plain.box(b.x + s * 0.7, 0, b.z, 0.14, 0.36, 0.42, {hue: COLOR.rail}); }
    const urns = [], pictures = [];
    plan.blanks.forEach((b, i) => {
        const u = [b.nz, 0, -b.nx], at = (s, h, t) => [b.x + u[0] * s + b.nx * t, b.y + h, b.z + u[2] * s + b.nz * t], art = PAINTINGS[pictures.length];
        if (i % 2 || !art) {
            const dir = Math.abs(b.nx), hw = 0.75, back = b.floor ? "#7f4131" : "#dfd2ba"; plain.panel(at(-hw, 0.2, 0.02), u.map(k => k * hw * 2), [0, 2.75, 0], {hue: back});
            for (const s of [-1, 1]) plain.box(...at(s * hw, 0.2, 0.05), dir ? 0.12 : 0.14, 2.75, dir ? 0.14 : 0.12, {hue: COLOR.trim}); plain.box(...at(0, 2.95, 0.07), dir ? 0.2 : 1.8, 0.16, dir ? 1.8 : 0.2, {hue: COLOR.trim});
            plain.box(...at(0, 0, 0.42), 0.6, 0.85, 0.6, {hue: COLOR.trim}); urns.push([...at(0, 0.85, 0.42), 1, 1, 1, {hue: ["#3f6f69", "#b8682f", "#35507a"][urns.length % 3]}]); return;
        }
        const w = Math.min(2.5, 1.62 / art[1]), h = w * art[1], y = 1.72 - h / 2; pictures.push({name: art[0]});
        const dir = Math.abs(b.nx); plain.box(...at(0, y - 0.11, 0.04), dir ? 0.09 : w + 0.22, h + 0.22, dir ? w + 0.22 : 0.09, {hue: COLOR.gold});
        pictures.at(-1).quad = [at(-w / 2, y, 0.092), u.map(k => k * w), [0, h, 0]];
    });
    const urn = lathe([[0.001, 0], [0.16, 0], [0.17, 0.05], [0.08, 0.12], [0.1, 0.18], [0.29, 0.5], [0.3, 0.66], [0.2, 0.84], [0.1, 0.92], [0.1, 1.02], [0.17, 1.1], [0.15, 1.11], [0.001, 1.0]], 28);
    many(urn, shaded, urns);

    // ── xatirə qanadı: tünd qranit, qapı axırda ───────────────────────────
    if (plan.wing) {
        const {z} = plan.wing, w = WING.half, x0 = -H, x1 = -H - WING.depth, h = WING.inside, dim = (a, b) => { const v = 0.86 + 0.42 * (1 - b) * (1 - b); return [v, v * 0.96, v * 0.88]; }, o = {tile: 3, step: 0.8, lit: dim}, gate = [z - half, z + half];
        slab.panel([x1, 0.004, z + w], [WING.depth, 0, 0], [0, 0, -2 * w], {tile: 3, lit: 1.5}); granite.panel([x1, h, z - w], [WING.depth, 0, 0], [0, 0, 2 * w], {tile: 3, lit: 0.55});
        granite.panel([x1, 0, z - w], [WING.depth, 0, 0], [0, h, 0], o); granite.panel([x0, 0, z + w], [-WING.depth, 0, 0], [0, h, 0], o);
        granite.panel([x1, 0, z + w], [0, 0, gate[1] - z - w], [0, h, 0], o); granite.panel([x1, 0, gate[0]], [0, 0, z - w - gate[0]], [0, h, 0], o); granite.panel([x1, DOOR.h, gate[1]], [0, 0, -DOOR.w], [0, h - DOOR.h, 0], o);
        for (const s of [-1, 1]) granite.box(x0 + 0.06, 0, z + s * (w + 0.25), 0.36, CEIL - 0.3, 0.6, {tile: 3, lit: 1});                // giriş dirəkləri və üst daş
        granite.box(x0 + 0.06, WING.high, z, 0.36, CEIL - 0.3 - WING.high, 2 * w, {tile: 3, lit: 1});
        for (const s of [-1, 1]) {
            plain.panel([s > 0 ? x0 : x1, 0.05, z + s * (w - 0.01)], [-s * WING.depth, 0, 0], [0, 0.05, 0], {hue: "#ffdf9f", lit: 1.1}); granite.box(x1 + 0.5, 0, z + s * 1.95, 0.6, 0.55, 1.1, {tile: 3, lit: 1.15});
        }
        const stems = [], heads = []; let seed = 5; const rand = () => { seed = (seed * 16807) % 2147483647; return (seed & 0xfffff) / 0x100000; };
        for (const s of [-1, 1]) for (let i = 0; i < 13; i++) { const a = z + s * 1.95 + (rand() - 0.5) * 0.8, b = x1 + 0.5 + (rand() - 0.5) * 0.24, len = 0.2 + rand() * 0.14; stems.push([b, 0.55 + len / 2, a, 0.6, len, 0.6, {hue: "#3f6b3c"}]); heads.push([b, 0.57 + len, a, 1, 0.75, 1, {hue: i % 3 ? "#c4212b" : "#e04a4a"}]); }
        many(shadeGeometry(THREE, keep(new THREE.CylinderGeometry(0.016, 0.016, 1, 5))), shaded, stems); many(shadeGeometry(THREE, keep(new THREE.IcosahedronGeometry(0.062, 1))), shaded, heads);
        const text = tex(canvasOf(1024, 160, (g, cw, ch) => { g.fillStyle = "#e6c67c"; g.font = `700 104px ${SERIF}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Xatirə zalı", cw / 2, ch / 2 + 4); }));
        const name = new THREE.Mesh(keep(new THREE.PlaneGeometry(4, 0.625)), keep(new THREE.MeshBasicMaterial({map: text, transparent: true}))); name.position.set(x0 + 0.26, (WING.high + CEIL - 0.3) / 2, z); name.rotation.y = Math.PI / 2; scene.add(name);
    }

    // ── qapılar ───────────────────────────────────────────────────────────
    const count = plan.doors.length, cells = count + pictures.length, rowsOf = (n, cols) => Math.ceil(n / cols);
    const roomSheet = canvasOf(ROOM.w * ROOM.cols, ROOM.h * rowsOf(cells, ROOM.cols), () => {}), signSheet = canvasOf(SIGN.w * SIGN.cols, SIGN.h * rowsOf(count, SIGN.cols), () => {}), rg = roomSheet.getContext("2d"), sg = signSheet.getContext("2d");
    const cell = (i, s, sheet) => { const x = (i % s.cols) * s.w, y = Math.floor(i / s.cols) * s.h; return {x, y, uv: [(x + 1) / sheet.width, 1 - (y + s.h - 1) / sheet.height, (x + s.w - 1) / sheet.width, 1 - (y + 1) / sheet.height]}; };
    const roomTex = tex(roomSheet), signTex = tex(signSheet), frames = {rect: [], round: [], pointed: []}, leafRows = [], caps = [], pools = [];
    const signMat = keep(new THREE.MeshBasicMaterial({map: signTex})), hitMat = keep(new THREE.MeshBasicMaterial({colorWrite: false, depthWrite: false})), hitGeo = keep(new THREE.PlaneGeometry(2.7, 4));
    pictures.forEach((p, i) => { rg.fillStyle = "#b9ab93"; const c = cell(count + i, ROOM, roomSheet); rg.fillRect(c.x, c.y, ROOM.w, ROOM.h); rooms.panel(...p.quad, {uvs: c.uv, lit: 0.98}); });
    const doors = plan.doors.map((door, i) => {
        const [shape, leaf, trim] = styleOf(door), t = themeOf(door.hall?.theme || "plaster"), ry = Math.atan2(door.nx, door.nz), u = [door.nz, 0, -door.nx], n = [door.nx, 0, door.nz], c = cell(i, ROOM, roomSheet), sc = cell(i, SIGN, signSheet);
        const at = (s, h, out) => [door.x + u[0] * s + n[0] * out, door.y + h, door.z + u[2] * s + n[2] * out], rw = 1.35, rh = 3, D = DOOR.room, wide = u.map(k => k * rw * 2), wall = door.kind === "free" ? "#fff8e8" : door.kind === "more" ? "#d9c4a0" : t.wall, near = (a, b) => { const v = 0.94 - 0.2 * Math.abs(b - 0.5); return [v, v, v]; };
        drawRoom(rg, door, c.x, c.y, null); drawSign(sg, door, sc.x, sc.y);
        rooms.panel(at(-rw, 0, -D), wide, [0, rh, 0], {uvs: c.uv, lit: 1.06, step: 9});
        plain.panel(at(-rw, 0.003, 0), wide, n.map(k => -k * D), {hue: t.floor, lit: near}); plain.panel(at(-rw, rh, -D), wide, n.map(k => k * D), {hue: t.ceiling, lit: near});
        plain.panel(at(-rw, 0, 0), n.map(k => -k * D), [0, rh, 0], {hue: wall, lit: 0.84}); plain.panel(at(rw, 0, -D), n.map(k => k * D), [0, rh, 0], {hue: wall, lit: 0.9});
        const calm = door.kind === "memorial", edge = calm ? "#3a3c42" : "#f8f1e2";
        frames[shape].push([...at(0, 0, 0), 1, 1, 1, {ry, hue: calm ? "#26282d" : trim, dark: calm}]);
        for (const s of [-1, 1]) caps.push([...at(s * 1.19, 1.68, 0.12), 0.2, 2.86, 0.1, {ry, hue: calm ? "#33353b" : trim}], [...at(s * 1.19, 0.13, 0.13), 0.3, 0.26, 0.16, {ry, hue: edge}], [...at(s * 1.19, 3.08, 0.13), 0.28, 0.1, 0.15, {ry, hue: edge}], [...at(s * 1.375, 1.6, 0.05), 0.05, 3.2, 0.12, {ry, hue: edge}]); caps.push([...at(0, 3.21, 0.1), 3, 0.1, 0.34, {ry, hue: trim}], [...at(0, 3.29, 0.12), 3.14, 0.07, 0.42, {ry, hue: edge}]);
        if (door.kind !== "memorial") pools.push([...at(0, 0.012, 1.25), 3.6, 1, 3.4, {ry, hue: "#fff0c8"}]);
        const geometry = keep(new THREE.PlaneGeometry(2.6, 0.65)), uv = geometry.attributes.uv; [[0, 3], [2, 3], [0, 1], [2, 1]].forEach(([a, b], k) => uv.setXY(k, sc.uv[a], sc.uv[b]));
        const sign = new THREE.Mesh(geometry, signMat); sign.position.set(...at(0, 3.74, 0.2)); sign.rotation.y = ry; scene.add(sign);
        const hit = new THREE.Mesh(hitGeo, hitMat); hit.position.set(...at(0, 2, 0.3)); hit.rotation.y = ry; hit.userData.door = i; scene.add(hit);
        leafRows.push([0, 0, 0, 1, 1, 1, {hue: leaf}], [0, 0, 0, 1, 1, 1, {hue: leaf}]);
        return {door, sign, hit, ry, at, n, open: -1, near: 0};
    });
    const outline = (shape, w, h) => { const hole = new THREE.Path(); hole.moveTo(-w, 0); hole.lineTo(w, 0); if (shape === "rect") { hole.lineTo(w, h); hole.lineTo(-w, h); } else if (shape === "round") { hole.lineTo(w, h - w); hole.absarc(0, h - w, w, 0, Math.PI, false); } else { hole.lineTo(w, h - 1.15); hole.quadraticCurveTo(w * 0.96, h - 0.42, 0, h); hole.quadraticCurveTo(-w * 0.96, h - 0.42, -w, h - 1.15); } hole.closePath(); return hole; };
    for (const [shape, rows] of Object.entries(frames)) {
        const solid = (o, i, y, d0, d1) => { const s = new THREE.Shape([[-o, 0], [o, 0], [o, y], [-o, y]].map(p => new THREE.Vector2(...p))); s.holes.push(outline(shape, half - i, DOOR.h - i)); return new THREE.ExtrudeGeometry(s, {depth: d1 - d0, bevelEnabled: false, curveSegments: 14}).translate(0, 0, d0); };
        many(shadeGeometry(THREE, keep(solid(1.35, 0.1, 3.18, -0.16, 0.12))), shaded, rows); many(shadeGeometry(THREE, keep(solid(half + 0.04, 0.12, DOOR.h + 0.04, 0.1, 0.17))), shaded, rows.map(r => [...r.slice(0, 6), {...r[6], hue: r[6].dark ? "#8a6d40" : "#f8f1e2"}]));
    }
    const leafGeo = keep(new THREE.BoxGeometry(0.93, 2.72, 0.05)), leaves = many(shadeGeometry(THREE, leafGeo), mat({map: tex(leafCanvas())}), leafRows);
    /** Qapının qanadları: 0 — aralı, 1 — tam açıq. */
    function setOpen(i, k) {
        const d = doors[i]; if (Math.abs(d.open - k) < 0.002) return; d.open = k;
        [-1, 1].forEach((s, q) => {
            const a = 1.12 + k * 0.36, hinge = d.at(s * (half - 0.02), 1.365, -0.2), swing = d.ry - s * a;            // qanad içəriyə açılır
            dummy.position.set(hinge[0] - s * Math.cos(swing) * 0.465, hinge[1], hinge[2] + s * Math.sin(swing) * 0.465); dummy.rotation.set(0, swing, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); leaves.setMatrixAt(i * 2 + q, dummy.matrix);
        });
        leaves.instanceMatrix.needsUpdate = true;
    }
    /** Yaxınlaşanda adı böyüyür, qabağa və göz səviyyəsinə yaxın enir (yaxından başın üstündə qalıb görünməzdi). */
    function setNear(i, k, size = 1.15) { const d = doors[i]; d.near = k; const p = d.at(0, 3.74 - k * 0.74, 0.2 + k * 0.16); d.sign.position.set(...p); d.sign.scale.setScalar(1 + k * (size - 1)); }
    doors.forEach((d, i) => setOpen(i, 0));
    many(unit, shaded, [...bars, ...caps]);

    // ── yumşaq kölgə və işıq ləkələri ─────────────────────────────────────
    const flat = (() => { const g = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)); return g; })(), decal = (map, options) => keep(new THREE.MeshBasicMaterial({map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...options}));
    const blob = tex(poolTexture()), lay = (map, x, y, z, w, d, options) => { const m = new THREE.Mesh(flat, decal(map, options)); m.position.set(x, y, z); m.scale.set(w, 1, d); scene.add(m); return m; };
    many(flat, decal(blob, {color: "#3a2c1c", opacity: 0.42}), [...[0, UP].flatMap(y => plan.columns.filter(c => y || !c.upper).map(c => [c.x, y + 0.008, c.z, 1.25, 1, 1.25])), ...plan.statues.map(s => [s.x, 0.008, s.z, 2.5, 1, 2.5]), ...plan.benches.map(b => [b.x, 0.008, b.z, 2.7, 1, 1.3]), ...urns.map(r => [r[0], (r[1] > UP ? UP : 0) + 0.008, r[2], 1.3, 1, 1.3]), [0, 0.008, foot + 0.2, 6.4, 1, 1.6]]);
    many(flat, decal(blob, {blending: THREE.AdditiveBlending, opacity: 0.16}), pools);
    lay(tex(starCanvas()), 0, 0.01, foot + 3.3, 4.3, 4.3, {});
    lay(tex(sunCanvas()), 0.6, 0.014, (foot + inner.z) / 2 + 0.6, 11, 11, {blending: THREE.AdditiveBlending, opacity: 0.12});
    const disc = keep(new THREE.CircleGeometry(0.17, 20).rotateX(Math.PI / 2)), lamps = [CEIL, SIZE.top].flatMap(y => plan.columns.filter(c => Math.abs(c.z) < inner.z - 0.1).map(c => [Math.sign(c.x) * (inner.x + SIZE.deck / 2), y - 0.012, c.z]));
    many(disc, keep(new THREE.MeshBasicMaterial({color: "#fffbe9"})), lamps);
    if (plan.wing) for (const [w, h, y, opacity] of [[7, 5.4, 2.1, 0.2], [3.2, 2.4, 3.6, 0.22]]) { const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(Math.min(w, 2 * WING.half - 0.05), h)), decal(blob, {color: "#ffd9a0", opacity, blending: THREE.AdditiveBlending})); m.position.set(-H - WING.depth + 0.02, Math.min(y, WING.inside - h / 2), plan.wing.z); m.rotation.y = Math.PI / 2; scene.add(m); }
    const free = doors.find(d => d.door.kind === "free");
    if (free) {
        const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.5, 4)), decal(tex(canvasOf(1024, 910, (g, w, h) => splashes(g, w, h, 31))), {})); m.position.set(...free.at(0, 2.05, 0.02)); m.rotation.y = free.ry; scene.add(m);
    }

    // ── toplanmış səthlər ─────────────────────────────────────────────────
    const maps = {stone: tex(wallTexture("marble"), true), plaster: tex(wallTexture("plaster"), true), floor: tex(floorTexture("marble"), true), parquet: tex(floorTexture("museum"), true), rooms: roomTex, sky: tex(skyCanvas(), true), park: tex(parkCanvas(), true), ...(plan.wing ? {granite: tex(wallTexture("memorial"), true), slab: tex(floorTexture("memorial"), true)} : {})};
    const solids = Object.entries(batch).filter(([name]) => plan.wing || !["granite", "slab"].includes(name)).map(([name, b]) => { const m = new THREE.Mesh(keep(b.build()), mat(maps[name] ? {map: maps[name], ...(name === "stone" ? {color: new THREE.Color(1.14, 1.13, 1.12)} : {})} : {side: THREE.DoubleSide})); m.name = name; m.frustumCulled = false; scene.add(m); return m; });

    // ── şəkillər: əvvəl qapıların içi, sonra boş aralıqlar və baş divar ───
    let dead = false;
    const load = src => new Promise((ok, no) => { const image = new Image(); image.decoding = "async"; image.onload = () => ok(image); image.onerror = no; image.src = src; });
    const jobs = [
        ...plan.doors.map((door, i) => async () => { if (!door.hall) return; const image = await picture(door.hall); if (!dead && image) { const c = cell(i, ROOM, roomSheet); drawRoom(rg, door, c.x, c.y, typeof image === "string" ? await load(image) : image); } }),
        async () => { const image = await load(museumUrl("p_athens")); if (dead) return; const t = keep(new THREE.Texture(image)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; t.needsUpdate = true; hero.material.map = t; hero.material.color.set("#ffffff"); hero.material.needsUpdate = true; },
        ...pictures.map((p, i) => async () => { const image = await load(museumUrl(p.name)); if (!dead) { const c = cell(count + i, ROOM, roomSheet); rg.drawImage(image, c.x, c.y, ROOM.w, ROOM.h); } }),
    ];
    const hero = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.1, 3.18)), keep(new THREE.MeshBasicMaterial({color: "#b9ab93"}))); hero.position.set(0, UP + 2.2, -depth + 0.13); scene.add(hero);
    many(unit, shaded, [[0, UP + 2.2, -depth + 0.06, 4.46, 3.54, 0.1, {hue: COLOR.gold}], [0, UP + 2.2, -depth + 0.075, 4.2, 3.28, 0.1, {hue: "#4a2f12"}]]);
    async function fill() { while (jobs.length && !dead) { try { await jobs.shift()(); if (!dead) { roomTex.needsUpdate = true; wake(); } } catch { /* şəkil yüklənmədi: sadə görünüş qalır */ } } }
    for (let i = 0; i < 3; i++) fill();

    return {doors, solids, setOpen, setNear, stop() { dead = true; }};
}

/** Heykəl: skanın işığı təpələrə yazılır, sonra adi material kimi çəkilir. */
export function addStatue(THREE, {scene, keep, mesh, size, at, tone = "#f4eee2", height = 2.35}) {
    const {points, normals} = mesh, count = points.length / 3, color = new Uint8Array(count * 3), c = new THREE.Color(), base = new THREE.Color(tone), dir = [0.42, 0.62, 0.66];
    for (let i = 0; i < count; i++) {
        const x = normals[i * 3], y = normals[i * 3 + 1], z = normals[i * 3 + 2], key = Math.max(0, x * dir[0] + y * dir[1] + z * dir[2]), v = 0.5 + 0.14 * y + 0.46 * key;
        c.setRGB(v, v * 0.985, v * 0.95, THREE.SRGBColorSpace); color.set([c.r * base.r * 255, c.g * base.g * 255, c.b * base.b * 255].map(k => Math.min(255, k)), i * 3);
    }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.BufferAttribute(points, 3)); g.setAttribute("color", new THREE.BufferAttribute(color, 3, true));
    const m = new THREE.Mesh(g, keep(new THREE.MeshBasicMaterial({vertexColors: true}))); m.scale.setScalar(height); m.position.set(at.x, 0.96 + (size[1] * height) / 2, at.z); scene.add(m);
    return m;
}
