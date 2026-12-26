// Zalın bəzəyi: vitrin, pəncərə, xalça, çıraq, bitki, skamya, xatirə məşəli və döşəmənin parıltısı.
// Hər şey kodda qurulur və materiala görə birləşdirilir (24 m-lik hissələrlə), ona görə çəkiliş sayı az qalır.
// Yer yalnız layout.js-in verdiyi boş yerlərdən (plan.niches), tağlardan və zalın sonundan götürülür; təsadüfilik yoxdur.
import {archPath, captionTexture, carpetTexture, circuitTexture, friezeTexture, shebekeTexture, spillTexture, stoneTexture} from "./decor_art.js";
import {HERITAGE, TECH, bench, lantern, plant, rack, vitrine} from "./decor_objects.js";
import {MARBLES, museumDecor, muralTexture} from "./decor_museum.js";
import {profile} from "./layout.js";
import {poolTexture, shadowTexture} from "./themes.js";

const CHUNK = 24, FLAT = {pool: 3, spill: 4, blob: 3}, UNLIT = new Set(["glass", "rug", "rail", ...Object.keys(FLAT)]);   // döşəmədə əksi olmayanlar

/** Yığıcı: cisimləri rəngli təpələrlə material vedrələrinə yazır, sonda hər vedrə bir şəbəkə olur. */
function createKit(THREE) {
    const buckets = new Map(), cache = new Map(), color = new THREE.Color(), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), nm = new THREE.Matrix3();
    const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
    function bucket(mat, chunk) {
        const key = `${mat}|${chunk}`;
        if (!buckets.has(key)) buckets.set(key, {mat, pos: [], nor: [], uv: [], col: [], idx: []});
        return buckets.get(key);
    }
    /** paint — rəng və ya (x, y, z) → işıq əmsalı; rect — teksturda düzbucaq [u0, v0, u1, v1]. */
    function add(geometry, matrix, mat, chunk, tint, {paint = null, rect = null} = {}) {
        const b = bucket(mat, chunk), g = geometry.attributes, base = b.pos.length / 3;
        color.set(tint); nm.getNormalMatrix(matrix);
        for (let i = 0; i < g.position.count; i++) {
            v.fromBufferAttribute(g.position, i); const k = paint ? paint(v.x, v.y, v.z) : 1;
            v.applyMatrix4(matrix); b.pos.push(v.x, v.y, v.z); b.col.push(color.r * k, color.g * k, color.b * k);
            v.fromBufferAttribute(g.normal, i).applyMatrix3(nm).normalize(); b.nor.push(v.x, v.y, v.z);
            const s = g.uv.getX(i), t = g.uv.getY(i); b.uv.push(rect ? rect[0] + (rect[2] - rect[0]) * s : s, rect ? rect[1] + (rect[3] - rect[1]) * t : t);
        }
        if (geometry.index) for (const i of geometry.index.array) b.idx.push(base + i); else for (let i = 0; i < g.position.count; i++) b.idx.push(base + i);
    }
    /** Yerli koordinat sistemi: bütün cisimlər ona nisbətən qoyulur. */
    function frame(base, chunk) {
        const put = (g, sx, sy, sz, x, y, z, tint, o, mat) => { e.set(o.rx || 0, o.ry || 0, o.rz || 0, "YXZ"); add(g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), new THREE.Vector3(sx, sy, sz)).premultiply(base), o.mat || mat, chunk, tint, o); };
        return {
            box: (w, h, d, x, y, z, tint, o = {}) => put(cached("box", () => new THREE.BoxGeometry(1, 1, 1)), w, h, d, x, y, z, tint, o, "matte"),
            cyl(top, low, h, x, y, z, tint, o = {}) { const r = Math.max(top, low), seg = o.seg || 18; put(cached(`c${(top / r).toFixed(3)}|${(low / r).toFixed(3)}|${seg}`, () => new THREE.CylinderGeometry(top / r, low / r, 1, seg)), r, h, r, x, y, z, tint, o, "metal"); },
            ball(r, x, y, z, tint, o = {}) { const seg = o.seg || 16; put(cached(`b${seg}`, () => new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.65))), r * (o.sx || 1), r * (o.sy || 1), r * (o.sz || 1), x, y, z, tint, o, o.sx && !o.mat && r === 0.5 ? "matte" : "metal"); },
            lathe(points, x, y, z, tint, o = {}) { const k = o.scale || 1; put(cached(`l${o.seg || 28}|${points.join()}`, () => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), o.seg || 28)), k, k, k, x, y, z, tint, o, "metal"); },
            ring(r, tube, x, y, z, tint, o = {}) { put(cached(`r${r}|${tube}|${o.arc || 0}|${o.seg || 28}`, () => new THREE.TorusGeometry(r, tube, 8, o.seg || 28, o.arc || Math.PI * 2)), 1, 1, 1, x, y, z, tint, o, "metal"); },
            quad: (w, h, x, y, z, tint, o = {}) => put(cached("quad", () => new THREE.PlaneGeometry(1, 1)), w, h, 1, x, y, z, tint, o, "matte"),
            /** Çatma tağ lövhəsi (dolu). */
            leaf: (w, spring, top, x, y, z, tint, o = {}) => put(cached(`a${w}|${spring}|${top}`, () => { const s = new THREE.Shape(); archPath(s, w / 2, spring, top); return new THREE.ShapeGeometry(s, 10); }), 1, 1, 1, x, y, z, tint, o, "flat"),
            /** Çatma tağ çərçivəsi: içi boş, qalınlığı var. */
            arch: (w, spring, top, band, deep, x, y, z, tint, o = {}) => put(cached(`f${w}|${spring}|${top}|${band}|${deep}`, () => {
                const s = new THREE.Shape(), hole = new THREE.Path(); archPath(s, w / 2 + band, spring, top + band * 1.3); archPath(hole, w / 2, spring, top, 0.0001); s.holes.push(hole);
                return new THREE.ExtrudeGeometry(s, {depth: deep, bevelEnabled: false, curveSegments: 10});
            }), 1, 1, 1, x, y, z, tint, o, "matte"),
            shift: (x, y, z, ry = 0, rx = 0) => frame(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, "YXZ")).setPosition(x, y, z).premultiply(base), chunk),
        };
    }
    function build(materials, keep, parent, mirror) {
        for (const b of buckets.values()) {
            const g = keep(new THREE.BufferGeometry());
            for (const [name, list, n] of [["position", b.pos, 3], ["normal", b.nor, 3], ["uv", b.uv, 2], ["color", b.col, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
            g.setIndex(b.idx);
            const m = new THREE.Mesh(g, materials[b.mat]()); m.renderOrder = FLAT[b.mat] || (b.mat === "glass" ? 5 : 0); parent.add(m);
            if (!UNLIT.has(b.mat)) mirror.add(new THREE.Mesh(g, m.material));
        }
        cache.forEach(g => g.dispose()); cache.clear(); buckets.clear();
    }
    return {frame, bucket, build};
}

/** Cilalı döşəmə: baxış nə qədər yatıqdırsa, alt qatdakı əks bir o qədər güclü görünür. */
function polish(material, gloss) {
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec4 vGloss;")
            .replace("#include <fog_vertex>", "#include <fog_vertex>\nvGloss = vec4(mvPosition.xyz, dot((viewMatrix * vec4(0., 1., 0., 0.)).xyz, -mvPosition.xyz));");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vGloss;")
            .replace("#include <opaque_fragment>", `float graze = 1. - clamp(vGloss.w / length(vGloss.xyz), 0., 1.);\ndiffuseColor.a *= 1. - ${gloss.toFixed(2)} * graze * graze;\n#include <opaque_fragment>`);
    };
}

const FLAME = `varying vec2 vUv; uniform float time;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
void main() {
    vec2 p = vec2((vUv.x - .5) * 2., vUv.y);
    float n = noise(vec2(p.x * 2.2, p.y * 2.6 - time * 1.1)) * .65 + noise(vec2(p.x * 5., p.y * 5. - time * 1.9)) * .35;
    p.x += (n - .5) * .75 * p.y;
    float w = .52 * pow(1. - p.y, .75) * smoothstep(-.12, .22, p.y) + .001, d = abs(p.x) / w, body = smoothstep(1., .25, d) * smoothstep(1., .72, p.y + n * .12);
    vec3 c = mix(vec3(.95, .3, .05), vec3(1., .72, .25), smoothstep(.05, .6, body)); c = mix(c, vec3(1., .95, .75), smoothstep(.62, 1., body) * (1. - p.y));
    gl_FragColor = vec4(c, body * .95);
}`;

/** createDecor(THREE, {…}) → {update(saniyə), live(s)} — live: s nöqtəsindən hərəkət edən bəzək görünürmü. */
export function createDecor(THREE, {hall, theme, form, path, plan, scene, room, solids, floor, tex, basic, keep, calm}) {
    const {half, wall, top} = form, {ribs, niches, spots, length} = plan, dark = Boolean(theme.dark), look = hall.theme, id = form.id;
    const kit = createKit(THREE), group = new THREE.Group(), mirror = new THREE.Group(), movers = [], double = {side: THREE.DoubleSide};
    mirror.scale.y = -1; scene.add(group, mirror);
    // Tağlar, karniz və işıq xətləri də cilalı döşəmədə əks olunur (həndəsə paylaşılır). Əyri sadə zalda tavanın əksi qarışıq görünür, orada yoxdur.
    if (id !== "wave") for (const m of [...room.children]) {
        m.geometry.computeBoundingBox();
        if (m !== floor && !solids.includes(m) && m.geometry.boundingBox.min.y > -0.01) mirror.add(new THREE.Mesh(m.geometry, m.material));
    }
    polish(floor.material, {heritage: 0.5, tech: 0.55, memorial: 0.6, night: 0.55, marble: 0.5, museum: 0.5}[look] || 0.45);

    const turned = (s, lat, ry) => { const p = path.point(s, lat); return kit.frame(new THREE.Matrix4().makeRotationY(ry - p.a).setPosition(p.x, 0, p.z), Math.floor(s / CHUNK)); };
    /** Divar qarşısı: x — divar boyu (baxana görə sağa), z — zalın içinə. */
    const atWall = (s, side, x = 0) => { const p = path.onWall(s, side, 0, x); return kit.frame(new THREE.Matrix4().makeRotationY(p.ry).setPosition(p.x, 0, p.z), Math.floor(s / CHUNK)); };
    const atEnd = () => turned(length, 0, 0);
    const straight = !["wave", "hex"].includes(id);
    /** Zal boyu xətt (rels, karniz, işıq xətti): əyri yerdə qısa parçalarla. lat — ədəd (salonda divarla genişlənir) və ya s → yana məsafə. */
    function run(lat, y, w, h, tint, mat, from = 0.05, to = length - 0.05) {
        const spot = s => (typeof lat === "function" ? path.point(s, lat(s)) : path.wide(s, lat)), cuts = [from, ...path.samples(straight ? 6 : 0.9).filter(s => s > from + 0.05 && s < to - 0.05), to];
        for (let i = 1; i < cuts.length; i++) {
            const a = spot(cuts[i - 1]), b = spot(cuts[i]), mid = (cuts[i - 1] + cuts[i]) / 2;
            kit.frame(new THREE.Matrix4().makeRotationY(-Math.atan2(b.x - a.x, a.z - b.z)).setPosition((a.x + b.x) / 2, 0, (a.z + b.z) / 2), Math.floor(mid / CHUNK)).box(w, h, Math.hypot(a.x - b.x, a.z - b.z) + 0.012, 0, path.high(mid, y), 0, tint, {mat});
        }
    }
    /** Divardan `out` metr aralı xətt. */
    const along = (side, out) => s => side * path.inset(s, out);
    const shadow = (o, w, d, z = 0) => o.quad(w * 1.45, d * 1.45, 0, 0.018, z, "#000000", {rx: -Math.PI / 2, mat: "blob"});
    /** Üz-üzə iki boş yerdən biri vitrindir, o biri pəncərə (şkaf); növbəti aralıqda tərəflər dəyişir. Tək boş yer həmişə vitrindir. */
    const rows = [...new Set(niches.map(n => n.s))], showy = n => niches.filter(m => m.s === n.s).length < 2 || (rows.indexOf(n.s) + (n.side > 0 ? 1 : 0)) % 2 === 0;
    const items = {hex: TECH, rotunda: MARBLES}[id] || HERITAGE;
    let shown = 0;
    /** Vitrin və onun ad lövhəsi. */
    function showcase(o) {
        const i = shown++ % items.length, u = (i % 2) / 2, t = 1 - (Math.floor(i / 2) + 1) / 8;
        vitrine(o, items[i], id === "hex"); shadow(o, 0.8, 0.6);
        o.quad(0.34, 0.085, 0, 0.72, 0.246, "#ffffff", {mat: "caption", rect: [u, t, u + 0.5, t + 0.125]});
    }
    /** Uzununa döşənən xalça. */
    function runner(width, from, to) {
        const n = Math.ceil((to - from) / 0.6), b = kit.bucket("rug", 0);
        for (let i = 0; i <= n; i++) {
            const s = from + ((to - from) * i) / n;
            for (const k of [-0.5, 0.5]) { const p = path.point(s, k * width); b.pos.push(p.x, 0.014, p.z); b.nor.push(0, 1, 0); b.uv.push(k + 0.5, (s - from) / (width * 2)); b.col.push(1, 1, 1); }
            if (i < n) { const a = i * 2; b.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        }
        for (const s of [from - 0.04, to + 0.04]) { const o = turned(s, 0, 0); for (let i = 0; i < 48; i++) o.quad(0.012, 0.1, (i / 47 - 0.5) * (width - 0.03), 0.013, 0, "#e6d6ae", {rx: -Math.PI / 2, mat: "matte"}); }
    }
    function halo(s, lat, y, size, opacity = 0.42) {
        const p = path.point(s, lat), m = new THREE.Sprite(sprite(opacity)); m.position.set(p.x, y, p.z); m.scale.setScalar(size); m.renderOrder = 6; group.add(m);
    }
    const sprites = {}, sprite = opacity => (sprites[opacity] ??= keep(new THREE.SpriteMaterial({map: glowMap(), color: "#ffcf80", fog: false, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending})));
    const once = make => { let value; return () => (value ??= make()); };
    const glowMap = once(() => tex(poolTexture()));

    // ── dairəvi salon: döşəmədə medalyon, ortada yol açıq qalır, skamyalar yanlarda ──
    const salon = {
        vault(o, f) {
            for (const r of [3.35, 3.6, 5.2]) o.ring(r, 0.014, 0, 0.006, 0, "#b98a3c", {rx: Math.PI / 2, seg: 72});
            for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; o.box(0.3, 0.008, 0.3, 4.4 * Math.sin(a), 0.006, 4.4 * Math.cos(a), i % 2 ? "#7c1d20" : "#1f6f86", {ry: a + Math.PI / 4}); }
            const y = path.high(f.c, top) - 4.1, c = o.shift(0, y, 0);              // çilçıraq
            c.cyl(0.01, 0.01, 4.1, 0, 2.05, 0, "#7c5a1a", {seg: 6}); c.lathe([[0, -0.3], [0.1, -0.26], [0.2, -0.1], [0.1, 0.08], [0.05, 0.3], [0, 0.32]], 0, 0, 0, "#b98a3c", {mat: "metal"});
            for (const [r, h, n] of [[1.5, 0, 16], [0.85, 0.5, 8]]) {
                c.ring(r, 0.035, 0, h, 0, "#b98a3c", {rx: Math.PI / 2, seg: 56});
                for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = r * Math.sin(a), z = r * Math.cos(a); c.cyl(0.022, 0.022, 0.16, x, h + 0.1, z, "#f4ead2", {seg: 8}); c.ball(0.034, x, h + 0.21, z, "#ffdf9c", {mat: "glow", sy: 1.6, seg: 8}); if (i % 4 === 0) c.box(r, 0.018, 0.018, x / 2, h, z / 2, "#8b6322", {ry: a - Math.PI / 2, mat: "metal"}); }
            }
            halo(f.c, 0, y + 0.2, 4.6, 0.3);
        },
        memorial(o, f) {
            for (const r of [2.6, 4.6]) o.ring(r, 0.016, 0, 0.005, 0, "#a8834a", {rx: Math.PI / 2, seg: 72});
            for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; o.box(0.03, 0.008, 1.7, 3.6 * Math.sin(a), 0.006, 3.6 * Math.cos(a), "#a8834a", {ry: a, mat: "metal"}); }
            const y = path.high(f.c, top) - 2.3; o.ring(2.2, 0.05, 0, y, 0, "#ffd9a0", {rx: Math.PI / 2, seg: 72, mat: "glow"}); o.ring(2.28, 0.07, 0, y + 0.07, 0, "#2c2e33", {rx: Math.PI / 2, seg: 72});
            for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; o.cyl(0.008, 0.008, 2.2, 2.2 * Math.sin(a), y + 1.1, 2.2 * Math.cos(a), "#2c2e33", {seg: 6}); }
        },
        hex(o, f) {
            for (const [r, c] of [[2.9, "#5fe6ff"], [3.05, "#a78bff"], [4.7, "#2f7fb4"]]) o.ring(r, 0.012, 0, 0.008, 0, c, {rx: Math.PI / 2, seg: 72, mat: "glow"});
            for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; o.box(0.02, 0.006, i % 2 ? 0.5 : 1.1, 3.9 * Math.sin(a), 0.01, 3.9 * Math.cos(a), i % 3 ? "#2f7fb4" : "#5fe6ff", {ry: a, mat: "glow"}); }
            const y = path.high(f.c, top) - 1.3; for (const [r, h, c] of [[2.4, 0, "#5fe6ff"], [1.7, 0.35, "#a78bff"], [1, 0.7, "#5fe6ff"]]) o.ring(r, 0.03, 0, y + h, 0, c, {rx: Math.PI / 2, seg: 72, mat: "glow"});
        },
        wave(o, f) {
            for (const r of [2.9, 3.02]) o.ring(r, 0.012, 0, 0.005, 0, dark ? "#c8a25a" : "#8a7a62", {rx: Math.PI / 2, seg: 72});
            const t = Math.asin((f.to - f.c) / f.r) - 0.9 / f.r;
            for (const side of [-1, 1]) for (const way of [-1, 1]) { const p = atWall(f.c + way * f.r * Math.sin(t), side).shift(0, 0, 0.5); plant(p, 40 + way + side * 3, {plaster: "#f3efe6", wood: "#f6f1e8", brick: "#3b3732", night: "#b08d4f"}[look]); shadow(p, 0.55, 0.55); }
        },
    };
    const museum = museumDecor({id, form, path, niches, length, showy, atWall, atEnd, turned, shadow, halo});
    Object.assign(salon, museum.salon);
    for (const f of path.features) if (f.kind === "round") {
        const o = turned(f.c, 0, 0); salon[id](o, f);
        if (id !== "memorial") for (const x of [-2.15, 2.15]) { const b = o.shift(x, 0, 0, Math.PI / 2); bench(b, look); shadow(b, 1.75, 0.55); }
    }

    // ── hər əsərin önündə döşəməyə düşən işıq ─────────────────────────────
    for (const p of spots) atWall(p.s, p.side).quad(p.w + 1.7, 2.1, 0, 0.02, id === "hex" ? 1.75 : 1.15, "#ffffff", {rx: -Math.PI / 2, mat: "pool"});

    const windows = once(() => { const small = shebekeTexture(384, 704, 3), big = shebekeTexture(640, 1024, 5); return {small, big}; });
    const decorate = {
        vault() {
            niches.forEach(n => {
                const o = atWall(n.s, n.side).shift(0, 0, n.out || 0);
                if (showy(n)) {                                  // tağlı taxça və vitrin
                    o.arch(1.5, 2.05, 2.95, 0.13, 0.09, 0, 0, 0.002, "#f6e0b4"); o.arch(1.42, 2.05, 2.9, 0.03, 0.105, 0, 0, 0.002, "#b98a3c", {mat: "metal"});
                    o.leaf(1.5, 2.05, 2.95, 0, 0, 0.056, "#b98d58", {paint: (x, y) => 1.05 - 0.5 * Math.min(1, y / 2.9) - 0.35 * Math.abs(x)});
                    showcase(o.shift(0, 0, 0.42));
                } else {                                         // şəbəkə pəncərə və ondan düşən rəngli işıq
                    o.arch(1.5, 1.98, 3.02, 0.12, 0.1, 0, 0.5, 0.002, "#f6e0b4"); o.quad(1.5, 3.02, 0, 2.01, 0.03, "#ffffff", {mat: "glassSmall"});
                    o.box(1.86, 0.09, 0.2, 0, 0.47, 0.1, "#f6e0b4"); o.quad(1.9, 2.9, 0, 0.026, 1.75, "#ffffff", {rx: -Math.PI / 2, mat: "spill"});
                }
            });
            for (let i = 0; i + 1 < ribs.length; i += 2) { const s = (ribs[i] + ribs[i + 1]) / 2; if (path.roundAt(s)) continue; lantern(turned(s, 0, 0).shift(0, top - 0.02, 0), 1.25); halo(s, 0, top - 1.52, 1.5); }
            runner(1.9, 0.8, length - 3.3);
            const band = profile("vault").filter(p => p[1] >= wall).slice(0, 3), b = kit.bucket("frieze", 0);     // karnizin üstündə naxış zolağı
            const cuts = path.samples(6), d = 0.015;
            for (const side of [-1, 1]) for (let i = 0; i < 2; i++) for (let j = 1, u = 0; j < cuts.length; j++) {
                const at = b.pos.length / 3, ends = [cuts[j - 1], cuts[j]], [m, n] = ends.map(s => path.wide(s, side * half)), next = u + Math.hypot(m.x - n.x, m.z - n.z) / 1.1;
                for (const [k, q, v] of [[0, band[i], i / 2], [1, band[i], i / 2], [1, band[i + 1], (i + 1) / 2], [0, band[i + 1], (i + 1) / 2]]) { const p = path.wide(ends[k], side * (q[0] - d)); b.pos.push(p.x, path.high(ends[k], q[1]) - d, p.z); b.nor.push(-side, 0, 0); b.uv.push(k ? next : u, v); b.col.push(1, 1, 1); }
                b.idx.push(...(side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map(k => at + k)); u = next;
            }
            const o = atEnd();
            o.box(4.5, 0.18, 1.1, 0, 0.09, 0.55, "#cbb080"); o.box(3.9, 0.18, 0.75, 0, 0.27, 0.375, "#dcc496");
            o.arch(3.1, 3.05, 4.95, 0.34, 0.3, 0, 0.36, 0.01, "#f6e0b4"); o.arch(3.02, 3.05, 4.9, 0.07, 0.34, 0, 0.36, 0.01, "#b98a3c", {mat: "metal"});
            o.quad(3.1, 4.95, 0, 2.835, 0.1, "#ffffff", {mat: "glassBig"}); o.quad(3.4, 3.6, 0, 0.024, 2.95, "#ffffff", {rx: -Math.PI / 2, mat: "spill"});
            for (const x of [-2.75, 2.75]) {                     // iki böyük saxsı küp
                o.box(0.62, 0.5, 0.62, x, 0.25, 0.75, "#cbb080"); o.box(0.7, 0.07, 0.7, x, 0.53, 0.75, "#e3c793");
                const jar = o.shift(x, 0.565, 0.75); jar.lathe([[0, 0], [0.13, 0], [0.15, 0.04], [0.27, 0.32], [0.28, 0.48], [0.2, 0.7], [0.11, 0.82], [0.11, 0.92], [0.17, 0.98], [0.14, 0.98], [0, 0.9]], 0, 0, 0, "#1f6f86");
                for (const [r, y, c] of [[0.272, 0.32, "#f0deb0"], [0.281, 0.46, "#d9a93f"], [0.203, 0.7, "#f0deb0"], [0.115, 0.84, "#d9a93f"]]) jar.ring(r, 0.011, 0, y, 0, c, {rx: Math.PI / 2, seg: 32}); shadow(o.shift(x, 0, 0.75), 0.7, 0.7);
            }
        },
        hex() {
            niches.forEach((n, i) => {
                const o = atWall(n.s, n.side).shift(0, 0, n.out || 0);
                if (showy(n)) {
                    o.box(1.7, 1.9, 0.03, 0, 2.05, 0.02, "#0d1730"); for (const x of [-0.85, 0.85]) o.box(0.025, 1.9, 0.02, x, 2.05, 0.04, "#a78bff", {mat: "glow"}); for (const y of [1.1, 3]) o.box(1.725, 0.025, 0.02, 0, y, 0.04, "#a78bff", {mat: "glow"});
                    for (let k = 0; k < 15; k++) { const h = 0.18 + ((k * 7) % 11) * 0.085; o.box(0.045, h, 0.012, (k - 7) * 0.1, 2.05, 0.042, k % 3 ? "#1f5f86" : "#5b4fa8", {mat: "glow"}); }
                    showcase(o.shift(0, 0, 1.08));
                } else { rack(o.shift(-0.62, 0, 0.55), i + 3); rack(o.shift(0.62, 0, 0.55), i + 17); shadow(o, 2.4, 0.7, 0.75); }
            });
            for (const lat of [-0.95, 0.95]) run(lat, 0.012, 0.022, 0.006, "#2f7fb4", "glow", 0.6, length - 3);
            const o = atEnd(), z = 0.95;
            o.quad(2 * half, top, 0, top / 2, 0.075, "#ffffff", {mat: "circuit"});
            o.cyl(0.62, 0.7, 0.12, 0, 0.06, z, "#1a2740", {seg: 36}); o.cyl(0.42, 0.5, 0.3, 0, 0.27, z, "#24324f", {seg: 36}); for (const [r, y] of [[0.625, 0.12], [0.425, 0.42], [0.3, 0.425]]) o.ring(r, 0.012, 0, y, z, "#5fe6ff", {rx: Math.PI / 2, seg: 44, mat: "glow"});
            shadow(o, 1.7, 1.7, z); hologram(z); pulses();
        },
        memorial() {
            const stone = "#b3aa99", granite = "#3a3c41", bronze = "#a8834a";
            for (const p of spots) {                             // hər lövhənin arxasında açıq daş, altında qərənfil yatağı
                const o = atWall(p.s, p.side).shift(0, 0, p.out || 0), w = p.w + 1.56, low = 0.5, high = wall - 0.32, y = (low + high) / 2, h = high - low;
                o.quad(w, h, 0, y, 0.006, stone, {mat: "stone", rect: [0, 0, w / 3, h / 3]});
                for (const x of [-w / 2, w / 2]) o.box(0.022, h, 0.03, x, y, 0.012, bronze, {mat: "metal"}); for (const e of [low, high]) o.box(w + 0.022, 0.022, 0.03, 0, e, 0.012, bronze, {mat: "metal"});
                flowerbed(o, Math.min(p.w + 0.5, 2.3), p.y - p.h / 2, p.index);
            }
            for (const n of niches) if (n.turn) {                 // döngənin çöl divarı: işıqlı qranit lövhə və qərənfillər
                const o = atWall(n.s, n.side).shift(0, 0, n.out); o.box(2.2, wall - 1, 0.1, 0, wall / 2 + 0.15, 0.02, granite, {mat: "metal"}); for (const x of [-0.85, 0, 0.85]) o.box(0.03, wall - 1.5, 0.02, x, wall / 2 + 0.2, 0.08, "#ffd9a0", {mat: "glow"}); flowerbed(o.shift(0, 0, 0.08), 2, 2, 5);
            }
            for (const s of ribs) {                              // qranit yarımsütunlar və tavan tirləri
                const line = profile("memorial").slice(-3);
                for (const side of [-1, 1]) {
                    const o = atWall(s, side); o.box(0.4, wall, 0.16, 0, wall / 2, 0.08, granite, {mat: "metal"}); o.box(0.46, 0.34, 0.22, 0, 0.17, 0.11, "#26282c", {mat: "metal"}); o.box(0.46, 0.1, 0.22, 0, wall - 0.05, 0.11, bronze, {mat: "metal"});
                    o.box(0.03, wall - 0.75, 0.01, 0, wall / 2 + 0.12, 0.164, "#ffd9a0", {mat: "glow"});
                    for (let i = 0; i < 2; i++) { const [[a, b], [c, d]] = [line[i], line[i + 1]], m = turned(s, (side * (a + c)) / 2, 0); m.box(Math.hypot(a - c, b - d) + 0.05, 0.2, 0.34, 0, (b + d) / 2 - 0.09, 0, "#303238", {rz: -side * Math.atan2(d - b, a - c)}); }
                }
            }
            for (const side of [-1, 1]) { run(along(side, 0.07), wall - 0.02, 0.14, 0.12, "#2c2e33", "matte"); run(side * 1.25, 0.012, 0.025, 0.006, bronze, "metal", 0.5, length - 3.2); }
            run(0, top - 0.02, 0.5, 0.02, "#e8c793", "glow", 0.1, length - 0.1);
            const o = atEnd(), z = 1.55;
            o.arch(1.9, 3.5, 5.1, 0.42, 0.42, 0, 0.3, 0.02, stone, {paint: (x, y) => 0.72 + 0.28 * Math.min(1, y / 3)}); o.arch(1.86, 3.5, 5.06, 0.04, 0.46, 0, 0.3, 0.02, bronze, {mat: "metal"});
            o.leaf(1.9, 3.5, 5.1, 0, 0.3, 0.09, "#c2713a", {paint: (x, y) => 0.06 + 0.75 * Math.exp(-y * 0.62) * (1 - 0.45 * Math.abs(x))});
            for (const x of [-2.55, 2.55]) { o.box(1.25, 4.4, 0.06, x, 2.2, 0.06, "#3a3c41", {mat: "metal"}); o.box(0.03, 3.7, 0.02, x, 2.35, 0.1, "#ffd9a0", {mat: "glow"}); }
            o.box(3.6, 0.15, 2.6, 0, 0.075, 1.3, "#2b2d32", {mat: "metal"}); o.box(3, 0.15, 2.1, 0, 0.225, 1.05, "#34363b", {mat: "metal"});
            for (const t of [0, Math.PI / 4]) { o.box(0.86, 0.1, 0.86, 0, 0.35, z, "#1f2024", {ry: t, mat: "metal"}); o.box(0.7, 0.05, 0.7, 0, 0.415, z, bronze, {ry: t, mat: "metal"}); } o.cyl(0.2, 0.26, 0.07, 0, 0.47, z, "#5e4726", {seg: 24, mat: "matte"});
            for (const x of [-1.12, 1.12]) { const b = o.shift(x, 0.3, 1.45, Math.PI / 2); flowerbed(b.shift(0, 0, -0.17), 1.05, 2, x > 0 ? 3 : 4); }
            flame(0.48, z);
        },
        wave() {
            const pots = {plaster: "#f3efe6", wood: "#f6f1e8", brick: "#3b3732", night: "#b08d4f"};
            niches.forEach((n, i) => {
                const o = atWall(n.s, n.side).shift(0, 0, n.out || 0);
                if (i % 2) { bench(o.shift(0, 0, 0.42), look); shadow(o, 1.75, 0.6, 0.42); } else for (const [x, z, k] of [[-0.35, 0.42, 0], [0.42, 0.36, 1]]) { plant(o.shift(x, 0, z), i * 9 + k + 2, pots[look]); shadow(o.shift(x, 0, z), 0.5, 0.5); }
            });
            const o = atEnd(); for (const x of [-2.6, 2.6]) { plant(o.shift(x, 0, 0.62), x > 0 ? 71 : 72, pots[look]); shadow(o.shift(x, 0, 0.62), 0.55, 0.55); }
            for (const side of [-1, 1]) { run(along(side, 1.25), wall - 0.02, 0.045, 0.04, dark ? "#c8a25a" : "#3b3732", "rail"); run(along(side, 0.05), wall - 0.05, 0.1, 0.1, {brick: "#241f1c", night: "#c8a25a", wood: "#8a5f3a"}[look] || "#fbf9f4", "rail"); }
            if (look === "wood") runner(1.7, 1, length - 3.4);
            if (look === "brick") for (let s = 4; s < length - 3; s += 5.2) {       // sənaye üslubunda asma lampalar
                const p = turned(s, 0, 0); p.cyl(0.006, 0.006, 0.85, 0, wall - 0.42, 0, "#15120f", {seg: 6}); p.lathe([[0.26, 0], [0.24, 0.05], [0.1, 0.17], [0.045, 0.2], [0.04, 0.26], [0, 0.27]], 0, wall - 1.08, 0, "#1d1a18", {mat: "rim"}); p.ball(0.07, 0, wall - 1.04, 0, "#ffd58a", {mat: "glow"}); halo(s, 0, wall - 1.06, 1.3);
            }
            if (look === "night") for (let s = 1, i = 0; s < length; s += 0.55, i++) for (const side of [-1, 1]) { const k = (i * 7 + (side > 0 ? 3 : 0)) % 11, r = 0.008 + (k % 4) * 0.004; turned(s, side * (0.8 + k * 0.21) * path.spread(s), 0).ball(r, 0, wall - 0.012, 0, k % 3 ? "#cfe0ff" : "#ffe2a8", {seg: 6, mat: "glow"}); }
        },
    };

    /** Alçaq qranit yataqda bir cərgə qırmızı qərənfil; `limit` — üstdəki lövhənin alt kənarı. */
    function flowerbed(o, w, limit, seed) {
        o.box(w, 0.2, 0.3, 0, 0.1, 0.17, "#34363b", {mat: "metal"}); o.box(w - 0.06, 0.01, 0.24, 0, 0.202, 0.17, "#14110f"); o.box(w + 0.02, 0.018, 0.32, 0, 0.012, 0.17, "#a8834a", {mat: "metal"}); shadow(o, w, 0.4, 0.17);
        const n = Math.max(3, Math.round(w / 0.13)), high = Math.min(0.3, limit - 0.29);
        for (let i = 0; i < n; i++) {
            const k = ((i * 5 + seed * 3) % 7) / 7, x = ((i + 0.5) / n - 0.5) * (w - 0.16), z = 0.17 + (i % 2 ? 0.045 : -0.045), h = high * (0.82 + 0.18 * k), lean = (k - 0.5) * 0.16;
            const f = o.shift(x, 0.2, z, k * 6); f.cyl(0.0035, 0.004, h, 0, h / 2, 0, "#3f6b3c", {seg: 5, rz: lean, mat: "matte"});
            const hx = -Math.sin(lean) * (h / 2), hy = h / 2 + (Math.cos(lean) * h) / 2; f.box(0.05, 0.005, 0.012, 0.02, h * 0.45, 0, "#4c7a47", {rz: 0.7});
            f.cyl(0.011, 0.006, 0.03, hx, hy, 0, "#4c7a47", {seg: 6, mat: "matte"}); f.lathe([[0.008, 0.004], [0.022, 0.014], [0.042, 0.026], [0.049, 0.04], [0.04, 0.043], [0.045, 0.056], [0.032, 0.058], [0.033, 0.07], [0.016, 0.07], [0, 0.076]], hx, hy, 0, k > 0.5 ? "#c4161f" : "#a90f19", {seg: 9, mat: "rim"});
        }
    }
    function flame(y, z) {
        const time = {value: 1.7}, material = keep(new THREE.ShaderMaterial({uniforms: {time}, transparent: true, depthWrite: false, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: FLAME, side: THREE.DoubleSide}));
        const g = keep(new THREE.PlaneGeometry(0.86, 1.15)), p = path.point(length - z, 0), glow = [];
        for (const [parent, order] of [[group, 7], [mirror, 0]]) { const m = new THREE.Mesh(g, material); m.position.set(p.x, y + 0.54, p.z); m.renderOrder = order; parent.add(m); }
        halo(length - z, 0, y + 0.45, 3, 0.4); glow.push(sprites[0.4]);
        const pool = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.5, 5)), keep(new THREE.MeshBasicMaterial({map: glowMap(), color: "#ff9a45", transparent: true, opacity: 0.26, fog: false, depthWrite: false, blending: THREE.AdditiveBlending})));
        const q = path.point(length - z - 2.4, 0); pool.rotation.x = -Math.PI / 2; pool.position.set(q.x, 0.022, q.z); pool.renderOrder = 4; group.add(pool); glow.push(pool.material);
        movers.push({s: length, far: 48, step(t) { time.value = t % 600; const k = 1 + 0.07 * Math.sin(t * 1.3) + 0.04 * Math.sin(t * 2.9); glow[0].opacity = 0.4 * k; glow[1].opacity = 0.26 * k; }});
    }
    function hologram(z) {
        const p = path.at(length - z), body = new THREE.Group(), line = (color, opacity) => keep(new THREE.LineBasicMaterial({color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending}));
        const wire = (geometry, material) => { const m = new THREE.LineSegments(keep(new THREE.WireframeGeometry(geometry)), material); geometry.dispose(); m.renderOrder = 7; body.add(m); return m; };
        const outer = wire(new THREE.IcosahedronGeometry(0.62, 2), line("#5fe6ff", 0.5)), inner = wire(new THREE.IcosahedronGeometry(0.3, 0), line("#c3a9ff", 0.95));
        const dots = new THREE.Points(keep(new THREE.IcosahedronGeometry(0.62, 2)), keep(new THREE.PointsMaterial({color: "#dff8ff", size: 0.03, transparent: true, opacity: 0.9, depthWrite: false}))); dots.renderOrder = 7; outer.add(dots);
        const beam = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.66, 0.3, 1.45, 36, 1, true)), basic({color: "#3aa8e0", fog: false, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending})); beam.position.y = -0.82; beam.renderOrder = 6; body.add(beam);
        body.position.set(p.x, 1.98, p.z); group.add(body);
        movers.push({s: length, far: 45, step(t) { outer.rotation.y = t * 0.22; outer.rotation.x = 0.35; inner.rotation.y = -t * 0.4; inner.rotation.z = t * 0.17; }});
    }
    /** Döşəmə və tavan xətləri boyu yavaş gedən işıqlar. */
    function pulses() {
        const lanes = [[-0.95, 0.017, 1], [0.95, 0.017, -1], [-2.79, 0.075, 1], [2.79, 0.075, -1]], each = Math.max(2, Math.round(length / 16)), n = lanes.length * each;
        const m = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.035, 0.012, 0.8)), basic({color: "#e9fcff"}), n), pose = new THREE.Object3D(); m.frustumCulled = false; group.add(m); keep(m);
        const step = t => {
            for (let i = 0; i < n; i++) { const [lat, y, dir] = lanes[i % 4], track = length - 4, u = ((((Math.floor(i / 4) / each) * track + dir * t * 1.5 + i * 1.7) % track) + track) % track, p = path.wide(0.8 + u, lat); pose.position.set(p.x, y, p.z); pose.rotation.y = -p.a; pose.updateMatrix(); m.setMatrixAt(i, pose.matrix); }
            m.instanceMatrix.needsUpdate = true;
        };
        step(0); movers.push({s: length / 2, far: Infinity, step});
    }

    // ── orta skamyalar: tağlı zalda iki əsərin arasında, sadə zalda hər 13 metrdən bir ─
    if (id !== "memorial") {
        const seats = id === "wave" ? [] : ribs.filter((s, i) => i % 3 === 2 && s < length - 4.6);
        if (id === "wave") for (let s = 9; s < length - 4; s += 13) if (!path.features.some(f => s > f.from - 1 && s < f.to + 1)) seats.push(s);
        seats.forEach((s, k) => { const o = turned(s, k % 2 ? 1.4 : -1.4, Math.PI / 2); bench(o, look); shadow(o, 1.75, 0.55); });
    }
    Object.assign(decorate, museum.decorate); decorate[id]();

    // ── materiallar yalnız lazım olanda yaranır ───────────────────────────
    const additive = {fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}, painted = o => basic({vertexColors: true, ...o});
    kit.build({
        matte: once(() => keep(new THREE.MeshLambertMaterial({vertexColors: true}))),
        rail: once(() => keep(new THREE.MeshLambertMaterial({vertexColors: true}))),
        frieze: once(() => painted({map: tex(friezeTexture(), true)})),
        rim: once(() => keep(new THREE.MeshLambertMaterial({vertexColors: true, ...double}))),
        marble: once(() => keep(new THREE.MeshLambertMaterial({vertexColors: true, emissive: "#4a463d", ...double}))),
        metal: once(() => keep(new THREE.MeshPhongMaterial({vertexColors: true, specular: dark ? "#8fa6c8" : "#ffe2a8", shininess: 60}))),
        glow: once(() => painted({})), flat: once(() => painted({})),
        glass: once(() => keep(new THREE.MeshPhongMaterial({vertexColors: true, transparent: true, opacity: 0.13, depthWrite: false, specular: "#ffffff", shininess: 120}))),
        rug: once(() => painted({map: tex(carpetTexture(look), true), ...double})),
        caption: once(() => painted({map: tex(captionTexture(items.map(i => i.name), id === "hex"))})),
        glassSmall: once(() => painted({map: tex(windows().small), transparent: true, alphaTest: 0.4})),
        glassBig: once(() => painted({map: tex(windows().big), transparent: true, alphaTest: 0.4, fog: false})),
        circuit: once(() => painted({map: tex(circuitTexture()), fog: false})),
        mural: once(() => painted({map: tex(muralTexture())})),
        stone: once(() => painted({map: tex(stoneTexture(), true)})),
        spill: once(() => painted({map: tex(spillTexture(windows().small)), opacity: 0.42, ...additive})),
        pool: once(() => painted({map: glowMap(), color: theme.glow, opacity: dark ? 0.17 : 0.24, ...additive})),
        blob: once(() => painted({map: tex(shadowTexture()), transparent: true, opacity: 0.55, depthWrite: false})),
    }, keep, group, mirror);
    movers.forEach(m => m.step(1.7));

    return {
        update(t) { if (!calm) for (const m of movers) m.step(t); },
        live: s => !calm && movers.some(m => Math.abs(m.s - s) < m.far),
    };
}
