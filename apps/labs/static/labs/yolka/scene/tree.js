// Yolkanın özü: iynəli budaqlar (öz çəkdiyimiz toxuma), gövdə, lampalar və muncuq girlyandı.
// Lampaların işığı yaxın budaqlara əvvəlcədən hesablanıb yazılır — yüzlərlə real işıq mənbəyi lazım olmur.
const TAU = Math.PI * 2;

/** Eyni toxumdan həmişə eyni yolka alınsın deyə sadə təsadüfi ədəd axını. */
export function randomFrom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Bir küknar budağı: əsas zoğ, yan zoğlar və minlərlə iynə. Zoğun dibi solda, ucu sağdadır. */
function sprigCanvas(size, rnd) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d"), k = size / 512;
    ctx.lineCap = "round";
    const needle = (x, y, a, len, light) => {
        const hue = 112 + rnd() * 44, sat = 24 + rnd() * 24, lum = 7 + light * 17 + rnd() * rnd() * 24;
        ctx.strokeStyle = `hsl(${hue} ${sat}% ${lum}%)`;
        ctx.lineWidth = (1.7 + rnd() * 1.1) * k;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.6, y + Math.sin(a) * len * 0.6, x + Math.cos(a + 0.14) * len, y + Math.sin(a + 0.14) * len);
        ctx.stroke();
    };
    const twig = (x, y, angle, length, bend, thick) => {
        const steps = Math.max(8, Math.round(length / (5.2 * k)));
        const at = s => {
            const a = angle + bend * s;
            return [x + Math.cos(a) * length * s, y + Math.sin(a) * length * s, a];
        };
        ctx.strokeStyle = "#3b2a1a";
        ctx.lineWidth = thick * k;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let i = 1; i <= 8; i++) { const p = at(i / 8); ctx.lineTo(p[0], p[1]); }
        ctx.stroke();
        for (let i = 0; i < steps; i++) {
            const s = i / steps, [px, py, a] = at(s), len = (29 - 10 * s) * k * (0.8 + rnd() * 0.4), spread = 0.95 - 0.45 * s;
            for (const side of [-1, 1]) needle(px, py, a + side * (spread + (rnd() - 0.5) * 0.4), len, 0.25 + 0.75 * s);
            if (i % 2) needle(px, py, a + (rnd() - 0.5) * 0.9, len * 0.75, 0.5 + 0.5 * s);
        }
        const tip = at(1);
        for (let i = 0; i < 7; i++) needle(tip[0], tip[1], tip[2] + (rnd() - 0.5) * 1.3, 17 * k, 1);
    };
    for (let i = 0; i < 7; i++) {
        const s = 0.1 + i * 0.122, x = (18 + 450 * s) * k, reach = (205 - 165 * s) * k * (0.85 + rnd() * 0.25);
        for (const side of [-1, 1]) twig(x + rnd() * 14 * k, 256 * k, side * (0.86 - 0.2 * s + rnd() * 0.12), reach, -side * 0.3, 3.4);
    }
    twig(6 * k, 256 * k, 0, 474 * k, 0.02, 6);
    return canvas;
}

/** Budağın əyilmiş iki lövhəsi (üfüqi və şaquli): hansı tərəfdən baxılsa da sıx görünür. Budaq +Z boyunca uzanır. */
function sprigGeometry(THREE) {
    const pos = [], uv = [], normal = [], index = [], cols = 5, rows = 2;
    for (const turn of [0, Math.PI / 2]) {
        const base = pos.length / 3, c = Math.cos(turn), s = Math.sin(turn);
        for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
            const u = i / cols, v = j / rows, w = (v - 0.5), sag = -0.2 * u * u + 0.1 * u, cup = -Math.abs(w) * 0.22 * u;
            pos.push(w * c - cup * s, w * s * 0.8 + cup * c + sag, u);
            uv.push(u, v);
            const n = new THREE.Vector3(w * 0.9 * c, 0.72 + w * s * 0.5, 0.35 + 0.6 * u).normalize();
            normal.push(n.x, n.y, n.z);
        }
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
            const a = base + i * (rows + 1) + j, b = a + rows + 1;
            index.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
}

const WARM = [1, 0.74, 0.4];
const TINTS = [[0.28, 0.5, 1], [0.25, 1, 0.55], [1, 0.3, 0.22], [1, 0.62, 0.12], [0.85, 0.35, 1]];

/** Lampaların yerləri: yolkanın ətrafına dolanan burulğan, budaqların arasına girib-çıxır. */
function bulbs(shape, count, rnd) {
    const list = [];
    for (let i = 0; i < count; i++) {
        const h = Math.pow((i + 0.5) / count, 0.58), angle = i * 0.36 + rnd() * 0.5;
        const r = shape.radius(h) * (0.8 + rnd() * 0.24), y = shape.height(h) + (rnd() - 0.5) * 0.14;
        const color = rnd() < 0.66 ? WARM : TINTS[Math.floor(rnd() * TINTS.length)];
        list.push({x: Math.sin(angle) * r, y, z: Math.cos(angle) * r, color, phase: rnd() * TAU, pace: 0.5 + rnd() * 1.6});
    }
    return list;
}

function bulbPoints(THREE, list, keep) {
    const pos = [], color = [], beat = [];
    for (const b of list) { pos.push(b.x, b.y, b.z); color.push(...b.color); beat.push(b.phase, b.pace); }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute("beat", new THREE.Float32BufferAttribute(beat, 2));
    const material = keep(new THREE.ShaderMaterial({
        uniforms: {time: {value: 0}, scale: {value: 600}},
        vertexShader: `
            attribute vec3 color; attribute vec2 beat; uniform float time; uniform float scale; varying vec3 vColor; varying float vLit;
            void main() {
                vColor = color;
                vLit = 0.62 + 0.38 * sin(time * beat.y + beat.x);
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                mv.xyz *= 0.985;                       // iynələrin arasından bir az qabağa çıxsın
                gl_PointSize = clamp(0.42 * scale / -mv.z, 4.0, 120.0);
                gl_Position = projectionMatrix * mv;
            }`,
        fragmentShader: `
            varying vec3 vColor; varying float vLit;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                if (d > 1.0) discard;
                float halo = pow(1.0 - d, 3.2) * 0.5, core = smoothstep(0.2, 0.05, d);
                gl_FragColor = vec4((vColor * halo + mix(vColor, vec3(1.0), 0.75) * core * 1.5) * vLit, 1.0);
            }`,
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    const points = new THREE.Points(g, material);
    points.renderOrder = 3;
    return points;
}

function trunk(THREE, shape, keep) {
    const height = shape.height(0.05), material = keep(new THREE.MeshLambertMaterial({color: "#3a2617"}));
    const mesh = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.2, height, 12)), material);
    mesh.position.y = height / 2;
    return mesh;
}

/** İçəri: tünd nüvə — budaqların arasından o biri tərəf görünməsin. */
function core(THREE, shape, keep) {
    const points = [];
    for (let i = 0; i <= 14; i++) points.push(new THREE.Vector2(Math.max(0.01, shape.radius(i / 14) * 0.62), shape.height(i / 14)));
    points.push(new THREE.Vector2(0.01, shape.height(1) + 0.05));
    return new THREE.Mesh(keep(new THREE.LatheGeometry(points, 28)), keep(new THREE.MeshBasicMaterial({color: "#040c07", side: THREE.DoubleSide})));
}

/** Qızılı muncuq girlyandı — budaqdan-budağa sallanır. */
function beads(THREE, shape, keep, low) {
    const spots = [], turns = 7;
    for (let i = 0; i < (low ? 520 : 900); i++) {
        const s = i / (low ? 520 : 900), h = 0.07 + 0.88 * Math.pow(s, 0.62), a = Math.pow(s, 0.62) * turns * TAU;
        spots.push([a, h, shape.height(h) - 0.09 * Math.abs(Math.sin(a * 4)) + 0.05, shape.radius(h) * 1.0]);
    }
    const mesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.021, 8, 6)), keep(new THREE.MeshStandardMaterial({color: "#e2b45a", metalness: 1, roughness: 0.22})), spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([a, , y, r], i) => mesh.setMatrixAt(i, m.makeTranslation(Math.sin(a) * r, y, Math.cos(a) * r)));
    return mesh;
}

/** createTree(THREE, shape, {keep, low}) → {group, tick(time), resize(px)} */
export function createTree(THREE, shape, {keep, low}) {
    const rnd = randomFrom(2027), group = new THREE.Group();
    const lamps = bulbs(shape, low ? 560 : 900, rnd);
    const map = keep(new THREE.CanvasTexture(sprigCanvas(low ? 384 : 640, rnd)));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const count = low ? 3000 : 5600, geometry = keep(sprigGeometry(THREE)), glow = new Float32Array(count * 3);
    const material = keep(new THREE.MeshLambertMaterial({map, alphaTest: 0.42, side: THREE.DoubleSide}));
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nattribute vec3 glow; varying vec3 vGlow;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = glow * (0.35 + 0.65 * position.z);");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vGlow;")
            // Lövhənin arxa üzü də eyni işıqlansın (iynələr düz səth deyil).
            .replace("#include <normal_fragment_begin>", "float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
            .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * vGlow;");
    };
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color();
    for (let i = 0; i < count; i++) {
        const inner = i % 5 === 0, h = Math.pow((i + rnd()) / count, 0.56), a = i * 2.399963 + rnd() * 0.5;
        // Budaqlar mərtəbə-mərtəbə bitir: hündürlük yaxın «mərtəbəyə» bir az çəkilir.
        const tiers = 15, tier = Math.round(h * tiers) / tiers, y = shape.height(Math.min(1, Math.max(0, h + (tier - h) * 0.45)));
        const length = (0.34 + 0.52 * Math.pow(h, 0.5)) * (0.8 + rnd() * 0.45);
        const tip = shape.radius(h) * (inner ? 0.78 : 0.93 + rnd() * 0.2) + 0.05, start = Math.max(0, tip - length);
        const lift = 0.95 * Math.pow(1 - h, 2.2) + 0.1 - 0.3 * h + (rnd() - 0.5) * 0.4;
        at.set(Math.sin(a) * start, y - 0.02, Math.cos(a) * start);
        q.setFromEuler(e.set(-lift, a + (rnd() - 0.5) * 0.55, (rnd() - 0.5) * 0.9));
        size.set(length * 0.86, length * 0.86, length);
        mesh.setMatrixAt(i, m.compose(at, q, size));
        const shade = (inner ? 0.22 : 0.42 + rnd() * 0.3);
        mesh.setColorAt(i, tint.setRGB(shade * (0.94 + rnd() * 0.12), shade, shade * (0.92 + rnd() * 0.16)));
        const cx = Math.sin(a) * (start + length * 0.6), cz = Math.cos(a) * (start + length * 0.6);
        for (const b of lamps) {
            const dx = b.x - cx, dy = b.y - y, dz = b.z - cz, d = dx * dx + dy * dy + dz * dz;
            if (d > 0.3) continue;
            const power = 0.62 / (1 + d * 34) * (1 - d / 0.3);
            for (let c = 0; c < 3; c++) glow[i * 3 + c] += b.color[c] * power;
        }
    }
    for (let i = 0; i < glow.length; i++) glow[i] = Math.min(1.9, glow[i] * 1.5);
    geometry.setAttribute("glow", new THREE.InstancedBufferAttribute(glow, 3));
    mesh.frustumCulled = false;
    const points = bulbPoints(THREE, lamps, keep);
    group.add(core(THREE, shape, keep), trunk(THREE, shape, keep), mesh, beads(THREE, shape, keep, low), points);
    return {
        group,
        tick(time) { points.material.uniforms.time.value = time; },
        resize(px) { points.material.uniforms.scale.value = px; },
    };
}
