// Oyuncaqlar: hər növ öz həndəsəsi ilə, metal və şüşə kimi parıldayır. Bir növün hamısı bir dəfəyə çəkilir
// (InstancedMesh) — minlərlə oyuncaq olanda da yolka axıcı fırlanır. Asılma nöqtəsi (0, 0, 0), oyuncaq aşağı sallanır.
const TAU = Math.PI * 2;
const GOLD = "#e8bd62", WHITE = "#f7f4ee", LEAF = "#2f7a44";
export const TONES = ["#c4141f", "#e0a126", "#1650c0", "#0f8a48", "#7a2cc0", "#c9d2dc"];

/** Hissələri bir həndəsədə birləşdirir: [[həndəsə, rəng], …] → təpə nöqtəsi rəngli həndəsə. */
function merge(THREE, parts) {
    const pos = [], normal = [], color = [], c = new THREE.Color();
    for (const [source, tone] of parts) {
        const g = source.index ? source.toNonIndexed() : source;
        c.set(tone);
        pos.push(...g.attributes.position.array);
        normal.push(...g.attributes.normal.array);
        for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r, c.g, c.b);
        source.dispose();
        if (g !== source) g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
    return out;
}

/** Üçbucaqları seçimə görə ikiyə bölür (şirniyyat çubuğunun zolaqları üçün). */
function split(THREE, geometry, test) {
    const g = geometry.toNonIndexed(), p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv.array;
    const make = want => {
        const pos = [], normal = [];
        for (let i = 0; i < p.length / 9; i++) {
            const u = (uv[i * 6] + uv[i * 6 + 2] + uv[i * 6 + 4]) / 3, v = (uv[i * 6 + 1] + uv[i * 6 + 3] + uv[i * 6 + 5]) / 3;
            if (test(u, v) !== want) continue;
            for (let k = 0; k < 9; k++) { pos.push(p[i * 9 + k]); normal.push(n[i * 9 + k]); }
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        out.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
        return out;
    };
    return [make(true), make(false)];
}

/** Hər növ: body — seçilən rəngdə, trim — sabit rəngli hissələr, glow — özü işıq saçan hissə. */
function recipes(THREE, low) {
    const seg = low ? 14 : 24, W = WHITE;
    const move = (g, x, y, z) => g.translate(x, y, z);
    const ring = (y = -0.12) => [move(new THREE.TorusGeometry(0.12, 0.025, 5, 12), 0, y, 0), GOLD];
    const cap = y => [move(new THREE.CylinderGeometry(0.2, 0.24, 0.2, 12), 0, y, 0), GOLD];
    const lathe = (profile, n = seg) => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), n);
    const star = (points, outer, inner, depth) => {
        const pos = [], tip = (i, z) => {
            const r = i % 2 ? inner : outer, a = (i * Math.PI) / points;
            return [Math.sin(a) * r, Math.cos(a) * r, z];
        };
        for (let i = 0; i < points * 2; i++) {
            const a = tip(i, 0), b = tip(i + 1, 0);
            pos.push(0, 0, depth, ...b, ...a, 0, 0, -depth, ...a, ...b);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        return g;
    };
    const bar = (w, h, d, x, y, turn, cy) => {
        const g = new THREE.BoxGeometry(w, h, d);
        g.translate(x, y, 0).rotateZ(turn);
        return g.translate(0, cy, 0);
    };
    const ball = () => {
        const bands = [];
        for (const y of [-1.02, -1.5]) {
            const r = Math.sqrt(Math.max(0, 1 - (y + 1.26) ** 2)) * 1.004;
            bands.push([new THREE.TorusGeometry(r, 0.035, 6, seg + 8).rotateX(Math.PI / 2).translate(0, y, 0), GOLD]);
        }
        return {body: [move(new THREE.SphereGeometry(1, seg + 6, seg - 2), 0, -1.26, 0)], trim: [ring(), cap(-0.3), ...bands]};
    };
    const bell = () => ({
        body: [lathe([[0.02, -0.28], [0.3, -0.32], [0.46, -0.55], [0.55, -1], [0.68, -1.45], [0.98, -1.8], [1.02, -1.92], [0.92, -1.92], [0.6, -1.4], [0.02, -1.3]])],
        trim: [ring(), [move(new THREE.SphereGeometry(0.22, 12, 8), 0, -1.98, 0), GOLD],
            [new THREE.TorusGeometry(0.72, 0.045, 6, seg).rotateX(Math.PI / 2).translate(0, -1.52, 0), GOLD]],
    });
    const cane = () => {
        const points = [new THREE.Vector3(-0.2, -2.7, 0), new THREE.Vector3(-0.2, -1.6, 0), new THREE.Vector3(-0.2, -0.75, 0), new THREE.Vector3(0.08, -0.22, 0), new THREE.Vector3(0.6, -0.22, 0), new THREE.Vector3(0.84, -0.8, 0)];
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), low ? 40 : 72, 0.19, low ? 8 : 12);
        const [stripe, base] = split(THREE, tube, (u, v) => ((u * 9 + v) % 1) < 0.5);
        const ends = [[-0.2, -2.7], [0.84, -0.8]].map(([x, y]) => [move(new THREE.SphereGeometry(0.19, 10, 8), x, y, 0), W]);
        return {body: [stripe], trim: [[base, W], ...ends, ring(-0.1)]};
    };
    const snowflake = () => {
        const body = [], trim = [ring(-0.06)];
        for (let i = 0; i < 6; i++) {
            const turn = (i * Math.PI) / 3;
            body.push(bar(0.13, 1.12, 0.13, 0, 0.56, turn, -1.3));
            for (const [r, len] of [[0.55, 0.42], [0.85, 0.3]]) for (const side of [-1, 1]) {
                const g = new THREE.BoxGeometry(0.09, len, 0.09);
                g.translate(0, len / 2, 0).rotateZ(side * 0.95).translate(0, r - 0.05, 0).rotateZ(turn).translate(0, -1.3, 0);
                trim.push([g, W]);
            }
            const gem = new THREE.OctahedronGeometry(0.13).translate(0, 1.14, 0).rotateZ(turn).translate(0, -1.3, 0);
            trim.push([gem, W]);
        }
        body.push(new THREE.OctahedronGeometry(0.3).translate(0, -1.3, 0));
        return {body, trim};
    };
    const gift = () => {
        const s = 1.45, y = -1.3, knot = side => new THREE.TorusGeometry(0.26, 0.075, 6, 14).scale(1, 0.7, 1).rotateY(0.5 * side).translate(side * 0.27, y + s / 2 + 0.17, 0);
        return {
            body: [move(new THREE.BoxGeometry(s, s, s), 0, y, 0)],
            trim: [ring(-0.08), [move(new THREE.BoxGeometry(0.3, s * 1.025, s * 1.025), 0, y, 0), GOLD], [move(new THREE.BoxGeometry(s * 1.025, s * 1.025, 0.3), 0, y, 0), GOLD], [knot(-1), GOLD], [knot(1), GOLD]],
        };
    };
    const lantern = () => {
        const body = [lathe([[0.02, -0.2], [0.2, -0.28], [0.72, -0.62], [0.72, -0.72], [0.02, -0.72]], 6), lathe([[0.02, -1.95], [0.72, -1.95], [0.78, -2.15], [0.02, -2.15]], 6)];
        for (let i = 0; i < 6; i++) body.push(new THREE.CylinderGeometry(0.05, 0.05, 1.26, 5).translate(0, -1.33, 0.64).rotateY((i * TAU) / 6 + TAU / 12));
        return {body, trim: [ring(-0.08), [new THREE.CylinderGeometry(0.2, 0.2, 0.55, 10).translate(0, -1.66, 0), W]],
            glow: [[new THREE.SphereGeometry(0.17, 10, 8).scale(1, 1.9, 1).translate(0, -1.2, 0), "#ffd27a"], [new THREE.CylinderGeometry(0.5, 0.5, 1.2, 6).translate(0, -1.33, 0), "#7a3c08"]]};
    };
    const pomegranate = () => {
        const body = [new THREE.SphereGeometry(1, seg + 4, seg - 4).scale(1, 0.94, 1).translate(0, -1.55, 0)], trim = [ring(-0.06)];
        for (let i = 0; i < 6; i++) body.push(new THREE.ConeGeometry(0.16, 0.5, 5).rotateX(0.38).translate(0, -0.46, 0.2).rotateY((i * TAU) / 6));
        for (const side of [-1, 1]) trim.push([new THREE.SphereGeometry(0.34, 10, 6).scale(1, 0.16, 0.45).rotateZ(side * 0.35).translate(side * 0.44, -0.42, 0), LEAF]);
        return {body, trim};
    };
    const crystal = () => ({
        body: [star(8, 1.18, 0.5, 0.42).translate(0, -1.4, 0)],
        trim: [ring(-0.08), [star(8, 0.62, 0.3, 0.52).rotateZ(Math.PI / 8).translate(0, -1.4, 0), W]],
        glow: [[new THREE.OctahedronGeometry(0.13).translate(0, -1.4, 0.5), "#ffffff"], [new THREE.OctahedronGeometry(0.13).translate(0, -1.4, -0.5), "#ffffff"]],
    });
    return [ball, bell, cane, snowflake, gift, lantern, pomegranate, crystal];
}

/** Yolka doldukca oyuncaqlar bir az kiçilir (metr, yarım en). */
export function ornamentSize(total) {
    return Math.max(0.055, Math.min(0.165, 0.29 - 0.062 * Math.log10(Math.max(1, total))));
}

/** createOrnaments(THREE, shape, {keep, low}) → {group, setItems(items, skip), setOwn(own), tick(time), kindMesh(kind, color)} */
export function createOrnaments(THREE, shape, {keep, low}) {
    const group = new THREE.Group(), own = new THREE.Group(), makers = recipes(THREE, low), cache = [];
    const shine = keep(new THREE.MeshStandardMaterial({metalness: 0.72, roughness: 0.17, envMapIntensity: 1.5}));
    const glass = keep(new THREE.MeshStandardMaterial({metalness: 0.45, roughness: 0.1, envMapIntensity: 1.8, flatShading: true}));
    const candy = keep(new THREE.MeshStandardMaterial({metalness: 0.05, roughness: 0.25, envMapIntensity: 0.9}));
    const trim = keep(new THREE.MeshStandardMaterial({vertexColors: true, metalness: 0.7, roughness: 0.28, envMapIntensity: 1.3}));
    const matte = keep(new THREE.MeshStandardMaterial({vertexColors: true, metalness: 0.1, roughness: 0.4, envMapIntensity: 0.9}));
    const light = keep(new THREE.MeshBasicMaterial({vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false}));
    const skins = [shine, shine, candy, glass, shine, shine, shine, glass];
    /** Növün hazır həndəsələri: [[həndəsə, material, rənglənirmi], …] — ilk lazım olanda qurulur. */
    function parts(kind) {
        if (!cache[kind]) {
            const made = makers[kind]();
            cache[kind] = [[keep(merge(THREE, made.body.map(g => [g, "#ffffff"]))), skins[kind], true], [keep(merge(THREE, made.trim)), kind === 2 || kind === 3 ? matte : trim, false]];
            if (made.glow) cache[kind].push([keep(merge(THREE, made.glow)), light, false]);
        }
        return cache[kind];
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), at = new THREE.Vector3(), size = new THREE.Vector3(), tone = new THREE.Color();
    /** Yerin toxumu — eyni oyuncaq hər dəfə eyni azacıq əyilmə ilə dursun. */
    const wobble = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
    function pose(x, y, scale, out) {
        const p = shape.point(x, y, out), k = wobble(x, y);
        at.set(p.x, p.y, p.z);
        q.setFromEuler(e.set((k - 0.5) * 0.2, p.angle + (k - 0.5) * 0.9, (wobble(y, x) - 0.5) * 0.22));
        return m.compose(at, q, size.setScalar(scale));
    }
    let base = 0.1, meshes = [];
    function setItems(items, skip) {
        for (const mesh of meshes) { group.remove(mesh); mesh.dispose(); }
        meshes = [];
        base = ornamentSize(items.length);
        const byKind = makers.map(() => []);
        let skipped = false;
        for (const item of items) {
            if (!skipped && skip && item[0] === skip.x && item[1] === skip.y && item[2] === skip.kind && item[3] === skip.color) { skipped = true; continue; }
            if (byKind[item[2]]) byKind[item[2]].push(item);
        }
        byKind.forEach((list, kind) => {
            if (!list.length) return;
            for (const [geometry, material, tinted] of parts(kind)) {
                const mesh = new THREE.InstancedMesh(geometry, material, list.length);
                list.forEach(([x, y, , color], i) => {
                    mesh.setMatrixAt(i, pose(x, y, base * (0.86 + 0.28 * wobble(y, x)), 1.02 + 0.05 * wobble(x + 3, y)));
                    if (tinted) mesh.setColorAt(i, tone.set(TONES[color] || TONES[0]));
                });
                mesh.frustumCulled = false;
                if (material === light) mesh.renderOrder = 2;
                group.add(mesh);
                meshes.push(mesh);
            }
        });
    }
    /** Tək oyuncaq (öz oyuncağım və seçim şəkilləri üçün) — materialın öz rəngli surəti ilə. */
    function kindMesh(kind, color) {
        const node = new THREE.Group();
        for (const [geometry, material, tinted] of parts(kind)) {
            const skin = tinted ? material.clone() : material;
            if (tinted) skin.color.set(TONES[color] || TONES[0]);
            const mesh = new THREE.Mesh(geometry, skin);
            mesh.userData.own = tinted;
            node.add(mesh);
        }
        return node;
    }
    function drop(node) { node.traverse(x => { if (x.userData.own) x.material.dispose(); }); node.removeFromParent(); }
    const halo = keep(new THREE.Mesh(keep(new THREE.RingGeometry(1.5, 1.66, 48)), keep(new THREE.MeshBasicMaterial({color: "#ffe9a8", transparent: true, depthTest: false, depthWrite: false}))));
    halo.renderOrder = 6;
    let ownNode = null, ownKey = "";
    function setOwn(spot) {
        const key = spot ? `${spot.kind}/${spot.color}` : "";
        if (key !== ownKey) {
            if (ownNode) drop(ownNode);
            ownNode = spot ? kindMesh(spot.kind, spot.color) : null;
            if (ownNode) own.add(ownNode);
            ownKey = key;
        }
        own.visible = Boolean(spot);
        if (!spot) return;
        const p = shape.point(spot.x, spot.y, 1.12), s = Math.max(0.13, base * 1.2);
        own.position.set(p.x, p.y, p.z);
        own.rotation.set(0, p.angle, 0);
        own.scale.setScalar(s);
    }
    own.add(halo);
    halo.position.y = -1.3;
    own.visible = false;
    return {
        group, own, setItems, setOwn, kindMesh, drop,
        tick(time, camera) {
            if (!own.visible) return;
            if (ownNode) ownNode.rotation.set(0, Math.sin(time * 0.7) * 0.5, Math.sin(time * 1.4) * 0.07);
            halo.quaternion.copy(own.quaternion).invert().multiply(camera.quaternion);
            halo.material.opacity = 0.5 + 0.35 * Math.sin(time * 2.4);
        },
    };
}
