// Yolkanın ətrafı: qış gecəsi, uzaqda işıqlar və şam ağacları, qar örtüyü, bükülmüş hədiyyələr, yağan qar və ulduz.
import {randomFrom} from "./tree.js";

const TAU = Math.PI * 2;

function paint(width, height, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"), width, height);
    return canvas;
}

/** 360° fon — hər tərəfə fırlananda görünür. */
function nightCanvas(rnd, low) {
    return paint(low ? 2048 : 4096, low ? 1024 : 2048, (ctx, w, h) => {
        const sky = ctx.createLinearGradient(0, 0, 0, h), k = w / 4096, horizon = h * 0.515;
        sky.addColorStop(0, "#050b1c"); sky.addColorStop(0.3, "#0b1a38"); sky.addColorStop(0.47, "#1c3156"); sky.addColorStop(0.515, "#33466a"); sky.addColorStop(1, "#1a2740");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 420; i++) {
            ctx.fillStyle = `rgba(225,235,255,${0.15 + rnd() * 0.6})`;
            ctx.beginPath(); ctx.arc(rnd() * w, rnd() * h * 0.4, (0.7 + rnd() * 1.5) * k, 0, TAU); ctx.fill();
        }
        // Uzaqdakı meşə: üç qat, qabaqdakı daha tünd; fokusdan kənardır.
        ctx.filter = `blur(${5 * k}px)`;
        [["#2b3d5e", 50, 260], ["#1e2f4e", 66, 210], ["#14223c", 84, 150]].forEach(([tone, tall, count], layer) => {
            ctx.fillStyle = tone;
            for (let i = 0; i < count; i++) {
                const x = ((i + rnd() * 0.8) / count) * w, t = tall * (0.6 + rnd() * 0.75) * k, half = t * 0.27, base = horizon + (10 + layer * 9) * k;
                for (const shift of [0, -w]) for (let s = 0; s < 5; s++) {
                    const top = base - t + (s * t) / 6, wide = half * (0.3 + s * 0.18);
                    ctx.beginPath(); ctx.moveTo(x + shift, top); ctx.lineTo(x + shift + wide, top + t / 3.2); ctx.lineTo(x + shift - wide, top + t / 3.2); ctx.fill();
                }
                ctx.fillRect(x - half, base - t * 0.08, half * 2, t * 0.1);
            }
        });
        ctx.filter = "none";
        ctx.fillStyle = "#1a2740";
        ctx.fillRect(0, horizon + 26 * k, w, h);
        // Fokusdan çıxmış şəhər işıqları.
        ctx.globalCompositeOperation = "lighter";
        const tones = ["255,190,96", "255,214,150", "255,150,80", "130,180,255", "255,110,100", "150,235,180"];
        for (let i = 0; i < 420; i++) {
            const x = rnd() * w, y = horizon - (rnd() ** 2) * 95 * k + 16 * k, r = (4 + rnd() * 11) * k, tone = tones[Math.floor(rnd() ** 1.6 * tones.length)], a = 0.07 + rnd() * 0.2;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, `rgba(${tone},${a})`); g.addColorStop(0.82, `rgba(${tone},${a * 1.1})`); g.addColorStop(1, `rgba(${tone},0)`);
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        }
    });
}

/** Qar örtüyü: yolkanın altında kölgə və isti işıq, uzaqda gecənin rənginə qarışır. */
function groundCanvas(rnd) {
    return paint(1024, 1024, (ctx, w) => {
        const c = w / 2, g = ctx.createRadialGradient(c, c, 0, c, c, c);
        for (const [stop, tone] of [[0, "#2b2622"], [0.085, "#5b4d42"], [0.15, "#c9a883"], [0.24, "#c3b8b4"], [0.42, "#8b9ab8"], [0.62, "#4a5d82"], [0.8, "rgba(44,62,96,.6)"], [1, "rgba(34,49,78,0)"]]) g.addColorStop(stop, tone);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, w);
        for (let i = 0; i < 5000; i++) {
            const a = rnd() * TAU, r = Math.sqrt(rnd()) * c * 0.8, bright = rnd() < 0.5;
            ctx.fillStyle = bright ? `rgba(255,250,240,${rnd() * 0.16})` : `rgba(30,45,80,${rnd() * 0.1})`;
            ctx.beginPath(); ctx.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 0.4 + rnd() * 0.9, 0, TAU); ctx.fill();
        }
    });
}

const PAPERS = [
    ["#9c1620", "#f3e3c3", "stripe"], ["#f0ece2", "#20242b", "check"], ["#1d5a3a", "#e4bf6a", "dots"],
    ["#b68a3c", "#7d1a22", "plain"], ["#8d1520", "#1c4a33", "tartan"], ["#23406f", "#dfe7f2", "dots"],
];
function paperCanvas([base, ink, kind]) {
    return paint(256, 256, (ctx, w) => {
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, w);
        ctx.fillStyle = ink;
        if (kind === "stripe") for (let i = 0; i < 8; i++) ctx.fillRect(i * 32, 0, 10, w);
        if (kind === "check") for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { ctx.globalAlpha = i % 2 && j % 2 ? 0.95 : i % 2 || j % 2 ? 0.45 : 0; ctx.fillRect(i * 32, j * 32, 32, 32); }
        if (kind === "dots") for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { ctx.beginPath(); ctx.arc(i * 43 + (j % 2) * 21 + 10, j * 43 + 18, 5, 0, TAU); ctx.fill(); }
        if (kind === "tartan") for (let i = 0; i < 4; i++) { ctx.globalAlpha = 0.6; ctx.fillRect(i * 64 + 10, 0, 26, w); ctx.fillRect(0, i * 64 + 10, w, 26); ctx.globalAlpha = 0.8; ctx.fillStyle = "#e8d9a6"; ctx.fillRect(i * 64 + 48, 0, 3, w); ctx.fillRect(0, i * 64 + 48, w, 3); ctx.fillStyle = ink; }
        ctx.globalAlpha = 1;
    });
}

function presents(THREE, keep, rnd) {
    const group = new THREE.Group(), box = keep(new THREE.BoxGeometry(1, 1, 1)), loop = keep(new THREE.TorusGeometry(0.1, 0.028, 8, 20)), knot = keep(new THREE.SphereGeometry(0.04, 10, 8));
    const papers = PAPERS.map(p => {
        const map = keep(new THREE.CanvasTexture(paperCanvas(p)));
        map.colorSpace = THREE.SRGBColorSpace;
        return keep(new THREE.MeshStandardMaterial({map, roughness: 0.42, metalness: 0.08}));
    });
    const ribbons = ["#e6bf67", "#c01c28", "#f4efe4"].map(color => keep(new THREE.MeshStandardMaterial({color, roughness: 0.25, metalness: 0.35})));
    const add = (angle, r, w, h, d, y, n) => {
        const one = new THREE.Group(), tape = ribbons[n % 3];
        const part = (sx, sy, sz, py, material) => { const x = new THREE.Mesh(box, material); x.scale.set(sx, sy, sz); x.position.y = py; one.add(x); };
        part(w, h, d, h / 2, papers[n % papers.length]);
        part(w * 1.012, h * 1.012, 0.07, h / 2, tape);
        part(0.07, h * 1.012, d * 1.012, h / 2, tape);
        for (const side of [-1, 1]) {
            const x = new THREE.Mesh(loop, tape);
            x.position.set(side * 0.09, h + 0.055, 0); x.rotation.set(0.5, 0.4 * side, side * 0.35); x.scale.set(1, 0.75, 1);
            one.add(x);
        }
        const k = new THREE.Mesh(knot, tape); k.position.y = h + 0.035; one.add(k);
        one.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
        one.rotation.y = angle + (rnd() - 0.5) * 1.1;
        group.add(one);
    };
    for (let i = 0; i < 15; i++) add((i / 15) * TAU + rnd() * 0.2, 1.35 + (i % 3) * 0.42 + rnd() * 0.12, 0.42 + rnd() * 0.4, 0.24 + rnd() * 0.34, 0.4 + rnd() * 0.3, 0, i);
    return group;
}

/** Yağan qar: yolkanın ətrafında sıx; yolkanın ÖNÜNDƏ olan dənələr şəffaflaşır ki, yolkanı örtməsin. */
function snowfall(THREE, keep, rnd, count) {
    const pos = [], own = [];
    for (let i = 0; i < count; i++) {
        const a = rnd() * TAU, r = 2.9 + Math.sqrt(rnd()) * 7.5;
        pos.push(Math.sin(a) * r, rnd() * 9, Math.cos(a) * r);
        own.push(0.25 + rnd() * 0.5, rnd() * TAU, 0.6 + rnd() * 0.9);
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("own", new THREE.Float32BufferAttribute(own, 3));
    const material = keep(new THREE.ShaderMaterial({
        uniforms: {time: {value: 0}, scale: {value: 600}},
        vertexShader: `
            attribute vec3 own; uniform float time; uniform float scale; varying float vAlpha;
            void main() {
                vec3 p = position;
                p.y = mod(p.y - time * own.x, 9.0);
                p.x += sin(time * 0.6 + own.y) * 0.25; p.z += cos(time * 0.5 + own.y) * 0.25;
                vec4 mv = modelViewMatrix * vec4(p, 1.0), mid = modelViewMatrix * vec4(0.0, 3.4, 0.0, 1.0);
                float ahead = step(mid.z, mv.z) * (1.0 - smoothstep(1.4, 2.6, abs(mv.x / mv.z * mid.z)));
                vAlpha = mix(0.9, 0.16, ahead) * smoothstep(1.0, 2.6, -mv.z) * smoothstep(0.0, 0.5, p.y);
                gl_PointSize = clamp(0.055 * own.z * scale / -mv.z, 1.5, 16.0);
                gl_Position = projectionMatrix * mv;
            }`,
        fragmentShader: `
            varying float vAlpha;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                gl_FragColor = vec4(0.95, 0.97, 1.0, vAlpha * smoothstep(1.0, 0.25, d));
            }`,
        transparent: true, depthWrite: false,
    }));
    const points = new THREE.Points(g, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return points;
}

function glowSprite(THREE, keep, inner, size) {
    const map = keep(new THREE.CanvasTexture(paint(128, 128, ctx => {
        const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, inner); g.addColorStop(0.35, "rgba(255,190,90,.22)"); g.addColorStop(1, "rgba(255,170,70,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
    })));
    const sprite = new THREE.Sprite(keep(new THREE.SpriteMaterial({map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false})));
    sprite.scale.setScalar(size);
    return sprite;
}

/** Beşguşəli qızılı ulduz: iki tərəfi qabarıq, üzündə işıqlı deşiklər. Taxılmayıbsa yalnız konturu görünür. */
function topStar(THREE, shape, keep) {
    const group = new THREE.Group(), rim = [], outer = 0.52, inner = 0.215, depth = 0.13;
    for (let i = 0; i < 10; i++) {
        const r = i % 2 ? inner : outer, a = (i * Math.PI) / 5;
        rim.push(new THREE.Vector3(Math.sin(a) * r, Math.cos(a) * r, 0));
    }
    const pos = [], dots = [], front = new THREE.Vector3(0, 0, depth), back = new THREE.Vector3(0, 0, -depth), v = new THREE.Vector3();
    for (let i = 0; i < 10; i++) {
        const a = rim[i], b = rim[(i + 1) % 10];
        pos.push(...front.toArray(), ...b.toArray(), ...a.toArray(), ...back.toArray(), ...a.toArray(), ...b.toArray());
        for (const apex of [front, back]) for (const [p, q] of [[0.3, 0.3], [0.62, 0.14], [0.5, 0.34], [0.2, 0.62], [0.78, 0.1], [0.12, 0.2]]) {
            const [s, t] = i % 2 ? [q, p] : [p, q];
            v.copy(apex).multiplyScalar(1 - s - t).addScaledVector(a, s).addScaledVector(b, t);
            dots.push(v.x, v.y, v.z + Math.sign(apex.z) * 0.012);
        }
    }
    const body = keep(new THREE.BufferGeometry());
    body.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    body.computeVertexNormals();
    const lit = new THREE.Group();
    lit.add(new THREE.Mesh(body, keep(new THREE.MeshStandardMaterial({color: "#f0bf52", metalness: 0.9, roughness: 0.27, emissive: "#8a5206", emissiveIntensity: 0.55, flatShading: true}))));
    const holes = keep(new THREE.BufferGeometry());
    holes.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3));
    lit.add(new THREE.Points(holes, keep(new THREE.PointsMaterial({color: "#fff6d0", size: 0.055}))));
    const glow = glowSprite(THREE, keep, "rgba(255,235,170,.8)", 2.3);
    lit.add(glow);
    const wire = new THREE.LineLoop(keep(new THREE.BufferGeometry().setFromPoints(rim)), keep(new THREE.LineDashedMaterial({color: "#ffe9a8", transparent: true, opacity: 0.75, dashSize: 0.06, gapSize: 0.045})));
    wire.computeLineDistances();
    group.add(lit, wire);
    group.position.y = shape.height(0) + 0.42;
    return {
        group,
        set(on) { lit.visible = on; wire.visible = !on; },
        tick(time, yaw) { group.rotation.y = yaw + Math.sin(time * 0.5) * 0.35; glow.material.opacity = 0.75 + 0.2 * Math.sin(time * 1.7); },
    };
}

/** Oyuncaqlarda əks olunan mühit: qaranlıq otaq, bir neçə isti və soyuq işıq. */
export function reflections(THREE, renderer) {
    const room = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), used = [box], rnd = randomFrom(5);
    room.background = new THREE.Color("#0c1424");
    const lamp = (color, power, x, y, z, sx, sy, sz) => {
        const material = new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(power)});
        used.push(material);
        const mesh = new THREE.Mesh(box, material);
        mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.lookAt(0, 0, 0);
        room.add(mesh);
    };
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.6; lamp("#ffe2b4", 9, Math.sin(a) * 9, 4.6, Math.cos(a) * 9, 3.4, 2.2, 0.2); }
    for (let i = 0; i < 46; i++) { const a = rnd() * TAU, s = 0.25 + rnd() * 0.4; lamp(["#ffb65c", "#ffd9a0", "#6fa8ff", "#ff6b52", "#7be6a0"][i % 5], 12, Math.sin(a) * 9, -2.5 + rnd() * 6, Math.cos(a) * 9, s, s, s); }
    lamp("#b9cdf2", 0.5, 0, -7, 0, 22, 22, 0.2);
    lamp("#38507f", 1.6, 0, 9, 0, 16, 16, 0.2);
    const maker = new THREE.PMREMGenerator(renderer), target = maker.fromScene(room, 0.012);
    maker.dispose();
    used.forEach(x => x.dispose());
    return target;
}

/** createWorld(THREE, shape, {keep, low, plain}) → {group, star, tick(time, yaw), resize(px)}; plain — yalnız yolka (şəkil üçün). */
export function createWorld(THREE, shape, {keep, low, plain}) {
    const rnd = randomFrom(31), group = new THREE.Group(), star = topStar(THREE, shape, keep);
    group.add(star.group, presents(THREE, keep, rnd));
    let snow = null;
    if (!plain) {
        const night = keep(new THREE.CanvasTexture(nightCanvas(rnd, low)));
        night.colorSpace = THREE.SRGBColorSpace;
        const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(40, 48, 24)), keep(new THREE.MeshBasicMaterial({map: night, side: THREE.BackSide, fog: false, toneMapped: false})));
        dome.position.y = 1.6;
        const earth = keep(new THREE.CanvasTexture(groundCanvas(rnd)));
        earth.colorSpace = THREE.SRGBColorSpace;
        earth.anisotropy = 8;
        const flat = keep(new THREE.CircleGeometry(16, 72)), ground = new THREE.Mesh(flat, keep(new THREE.MeshBasicMaterial({map: earth, toneMapped: false, transparent: true, depthWrite: false})));
        ground.rotation.x = -Math.PI / 2;
        ground.renderOrder = -2;
        const haze = glowSprite(THREE, keep, "rgba(255,190,110,.34)", 11);
        haze.position.y = 3;
        haze.renderOrder = -1;
        snow = snowfall(THREE, keep, rnd, low ? 700 : 1500);
        group.add(dome, ground, haze, snow);
    }
    return {
        group, star,
        tick(time, yaw) { star.tick(time, yaw); if (snow) snow.material.uniforms.time.value = time; },
        resize(px) { if (snow) snow.material.uniforms.scale.value = px; },
    };
}
