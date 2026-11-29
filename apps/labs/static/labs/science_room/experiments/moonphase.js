// Yer və kosmos · Ayın fazaları (three.js). Ayı orbit boyunca əllə sürükləyin və ya vaxtı oynadın,
// Yerdəki müşahidəçini (Bakı, 40,4° Ş) Yerin ətrafında çəkin — yerli vaxt dəyişir, Ayın üfüqdən
// yuxarı/aşağı olduğu görünür. Faza kartlarını orbitdə düzgün yerə sürükləyin (test).
// Model (Yer mərkəzli, Günəş istiqaməti sabit +x, paralel şüalar):
//   elonqasiya E = 360°·t/29,53 (sinodik ay); işıqlanan hissə k = (1 − cos E)/2 (faza bucağı ≈ 180° − E);
//   Ay Yerə həmişə eyni üzünü çevirir (sinxron fırlanma). Kulminasiya ≈ 12:00 + E/15° saat,
//   çıxma ≈ kulminasiya − 6 saat, batma ≈ + 6 saat (Ayın meyli və Yer oxunun meyli nəzərə alınmır).
//   Müşahidəçinin yerli günəş vaxtı: t = 12 + β/15°, β — müşahidəçinin Günəş istiqamətindən bucağı.
//   Orbitin meyli i = 5,145°: β_Ay = asin(sin i · sin(λ − Ω)). Tutulma həqiqi bucaqlarla yoxlanır:
//   Ay tutulması — Ay anti-Günəş nöqtəsindən < 0,96° (kölgə 0,70° + Ay 0,26°), yarımkölgə < 1,51°;
//   Günəş tutulması — Ay kölgəsinin oxu Yer mərkəzindən < 1,55 R⊕ (60,3 R⊕ məsafədə). Ölçülər miqyassızdır.
import {createSpace, makeEarth, makeMoon, makeSun, makeSky, makeLine, text} from "./astro_scene.js";
import {SYN, PHASES, phaseIndex, hhmm, drawInsetPanel, drawCard} from "./moonphase_view.js";
import {createEarthView} from "./moonphase_earthview.js";

const DEG = Math.PI / 180;
const R_ORB = 9, R_MOON = 0.42, RATE = 0.35, INC = 5.145;
const OBS = {lat: 40.4, lon: 49.9};
const VIEWS = {
    wide: {theta: Math.PI + 0.5, phi: 0.98, radius: 27, t: [-1.6, 0, 0]},
    top: {theta: Math.PI, phi: 0.05, radius: 38, t: [-5, 0, -2.6]},
    side: {theta: Math.PI + 0.04, phi: 1.52, radius: 28, t: [-3.5, 0, 0]},
};
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const QUICK = [["Yeni Ay", 0], ["İlk rüb", SYN / 4], ["Tam Ay", SYN / 2], ["Son rüb", SYN * 0.75]];

export default {
    id: "moonphase",
    title: "Ayın fazaları",
    goal: "Ayı orbitdə hərəkət etdirin, Yerdən necə göründüyünü, işıqlanan hissəni və çıxma vaxtını ölçün; fazaları yerinə qoyun.",
    tasks: [
        {id: "drag-moon", text: "Ayı orbit boyunca sürükləyib fazanın dəyişməsini izləyin"},
        {id: "observer", text: "Müşahidəçini Yerin ətrafında çəkib yerli vaxtı dəyişin"},
        {id: "main-phases", text: "4 əsas fazanı (Yeni Ay, İlk rüb, Tam Ay, Son rüb) jurnala yazın"},
        {id: "quiz", text: "Testdə 8 faza kartının hamısını orbitdə düzgün yerləşdirin"},
        {id: "eclipse", text: "Orbitin 5,1° meylini açıb Ay və ya Günəş tutulması yaradın"},
        {id: "conclude", text: "Ən azı 6 fərqli fazada 8 ölçmə yazıb işıqlanmanın dövri dəyişdiyini göstərin"},
    ],
    renderer: "three",
    mount(ctx) {
        const {THREE, kit} = ctx;
        const fmt = kit.fmt;
        const saved = ctx.saved || {};
        const st = {age: 4.2, hour: 20.5, incl: false, node: 30, rays: true, term: true, sight: true, view: "wide",
            quiz: false, placed: {}, order: [3, 6, 0, 5, 2, 7, 1, 4], checked: false};
        for (const k of Object.keys(st)) if (saved[k] !== undefined) st[k] = saved[k];
        st.age = ((Number(st.age) || 0) % SYN + SYN) % SYN;
        st.hour = ((Number(st.hour) || 0) % 24 + 24) % 24;
        let dragging = null, firstTouch = !ctx.saved, earthYawBase = 0;

        const sunDir = {value: new THREE.Vector3(1, 0, 0)};
        const space = createSpace(ctx, {label: "Ayın fazaları — üçölçülü səhnə", ...VIEWS.wide, minR: 6, maxR: 90, onFrame: frame});
        const {camera} = space;
        const scene = space.newScene();
        const sky = makeSky(THREE);
        sky.traverse(o => o.layers.enable(1));
        const sun = makeSun(THREE, {radius: 2.2});
        sun.group.position.set(24, 0, 0);
        // pəncərə (inset) və «Yerdən baxış» üçün Günəş: real istiqamətdə, Ay diski ilə müqayisəli ölçüdə
        const trueSun = makeSun(THREE, {radius: 400 * Math.tan(Math.atan(R_MOON / R_ORB) * 0.98)});
        trueSun.group.traverse(o => o.layers.set(1));
        trueSun.big.scale.multiplyScalar(0.55);
        const earth = makeEarth(THREE, {radius: 1, sunDir});
        const earthSpin = new THREE.Group();
        earthSpin.add(earth.mesh, earth.clouds);
        const moon = makeMoon(THREE, {radius: R_MOON, sunDir});
        moon.mesh.layers.enable(1);
        const moonGroup = new THREE.Group();
        const moonHit = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 8), new THREE.MeshBasicMaterial({visible: false}));
        moonGroup.add(moon.mesh, moonHit);
        scene.add(sky, sun.group, trueSun.group, earthSpin, earth.atmo, moonGroup);
        sky.traverse(o => { o.renderOrder = -2; });
        const earthView = createEarthView(THREE, scene);

        // orbit, ekliptika, düyünlər, kölgə, şüalar, test yuvaları
        const orbitLine = makeLine(THREE, Array.from({length: 256}, () => new THREE.Vector3()), {color: 0x93c5fd, opacity: 0.55, loop: true});
        const eclRing = makeLine(THREE, Array.from({length: 128}, (_, i) => new THREE.Vector3(Math.cos(i / 128 * 6.283) * R_ORB, 0, -Math.sin(i / 128 * 6.283) * R_ORB)), {color: 0xfbbf24, opacity: 0.45, loop: true, dashed: true});
        const eclDisc = new THREE.Mesh(new THREE.RingGeometry(1.3, 12.5, 96, 1), new THREE.MeshBasicMaterial({color: 0x60a5fa, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false}));
        eclDisc.rotation.x = -Math.PI / 2;
        const nodeMat = new THREE.MeshBasicMaterial({color: 0xfbbf24});
        const nodes = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), nodeMat));
        // Yerin kölgəsi: Yerin yanında şəffaflaşan boru (miqyassız sxem; real hesab bucaqlarladır)
        const shadow = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 15, 48, 1, true), new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, side: THREE.DoubleSide,
            vertexShader: "varying float vx; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vx = w.x; gl_Position = projectionMatrix * viewMatrix * w; }",
            fragmentShader: "varying float vx; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, 0.3 * smoothstep(-0.3, -2.2, vx) * smoothstep(-15.0, -11.0, vx)); }",
        }));
        shadow.rotation.z = Math.PI / 2; shadow.position.x = -7.5;
        const rays = new THREE.Group();
        for (let z = -12; z <= 12; z += 3) {
            rays.add(makeLine(THREE, [new THREE.Vector3(21, 0, z), new THREE.Vector3(-15, 0, z)], {color: 0xfde68a, opacity: z === 0 ? 0.05 : 0.16}));
            const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 10), new THREE.MeshBasicMaterial({color: 0xfde68a, transparent: true, opacity: 0.4}));
            tip.rotation.z = Math.PI / 2; tip.position.set(14, 0, z);
            if (z) rays.add(tip);
        }
        const slotMat = new THREE.MeshBasicMaterial({color: 0x93c5fd, transparent: true, opacity: 0.8, side: THREE.DoubleSide});
        const slots = Array.from({length: 8}, (_, i) => {
            const m = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 40), slotMat);
            m.rotation.x = -Math.PI / 2;
            m.position.set(Math.cos(i * 45 * DEG) * R_ORB, 0, -Math.sin(i * 45 * DEG) * R_ORB);
            return m;
        });
        scene.add(orbitLine, eclRing, eclDisc, ...nodes, shadow, rays, ...slots);

        // müşahidəçi (Bakı): fiqur + üfüq diski + görmə xətti
        const obs = new THREE.Group();
        const obsMat = new THREE.MeshBasicMaterial({color: 0xfb923c});
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 12), obsMat);
        body.position.y = 0.08;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), obsMat);
        head.position.y = 0.2;
        const horizon = new THREE.Mesh(new THREE.CircleGeometry(0.26, 40), new THREE.MeshBasicMaterial({color: 0x4ade80, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false}));
        horizon.rotation.x = -Math.PI / 2; horizon.position.y = 0.01;
        const obsHit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshBasicMaterial({visible: false}));
        obsHit.position.y = 0.12;
        obs.add(body, head, horizon, obsHit);
        const sightGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const sightMat = new THREE.LineBasicMaterial({color: 0x4ade80, transparent: true, opacity: 0.8});
        const sight = new THREE.Line(sightGeo, sightMat);
        scene.add(obs, sight);

        const insetCam = new THREE.PerspectiveCamera(2 * Math.atan(R_MOON / R_ORB) / DEG / 0.6, 236 / 196, 0.5, 3000);
        insetCam.layers.set(1);

        // ── hesablamalar ────────────────────────────────────────────────
        const v = {moonDir: new THREE.Vector3(), moonPos: new THREE.Vector3(), obsN: new THREE.Vector3(), east: new THREE.Vector3(), north: new THREE.Vector3()};
        const Y = new THREE.Vector3(0, 1, 0);
        const info = {};
        function orbitPoint(lam, out) {
            const i = st.incl ? INC * DEG : 0, om = st.node * DEG, u = lam - om;
            const nx = Math.cos(om), nz = -Math.sin(om), px = Math.cos(om + Math.PI / 2), pz = -Math.sin(om + Math.PI / 2);
            const c = Math.cos(u), s = Math.sin(u);
            return out.set(nx * c + px * Math.cos(i) * s, Math.sin(i) * s, nz * c + pz * Math.cos(i) * s);
        }
        function rebuildOrbit() {
            const pos = orbitLine.geometry.attributes.position;
            const t = new THREE.Vector3();
            for (let k = 0; k < 256; k++) { orbitPoint(k / 256 * 2 * Math.PI, t).multiplyScalar(R_ORB); pos.setXYZ(k, t.x, t.y, t.z); }
            pos.needsUpdate = true;
            orbitLine.geometry.computeBoundingSphere();
            const om = st.node * DEG;
            nodes[0].position.set(Math.cos(om) * R_ORB, 0, -Math.sin(om) * R_ORB);
            nodes[1].position.copy(nodes[0].position).multiplyScalar(-1);
            [eclRing, eclDisc, ...nodes].forEach(o => { o.visible = st.incl; });
        }
        function compute() {
            const lam = st.age / SYN * 2 * Math.PI;
            orbitPoint(lam, v.moonDir);
            v.moonPos.copy(v.moonDir).multiplyScalar(R_ORB);
            const d = v.moonDir;
            const E = Math.acos(Math.max(-1, Math.min(1, d.x))) / DEG;
            const Es = ((Math.atan2(-d.z, d.x) / DEG) + 360) % 360;      // şərqə elonqasiya (ekliptika üzrə)
            const bo = (st.hour - 12) * 15 * DEG, phi = OBS.lat * DEG;
            v.obsN.set(Math.cos(phi) * Math.cos(bo), Math.sin(phi), -Math.cos(phi) * Math.sin(bo));
            v.east.crossVectors(Y, v.obsN).normalize();
            v.north.crossVectors(v.obsN, v.east);
            const alt = dir => Math.asin(Math.max(-1, Math.min(1, dir.dot(v.obsN)))) / DEG;
            const az = dir => Math.atan2(-dir.dot(v.east), -dir.dot(v.north));
            const sunV = sunDir.value;
            const transit = 12 + Es / 15;
            // tutulmalar (həqiqi bucaqlarla)
            const sepAnti = 180 - E;
            const perp = Math.sqrt(Math.max(0, 1 - d.x * d.x)) * 60.3;
            let eclipse = "";
            if (d.x > 0 && perp < 1.55) eclipse = perp < 1.0 ? "Günəş tutulması (tam/həlqəvi)" : "Qismən Günəş tutulması";
            else if (sepAnti < 0.44) eclipse = "Tam Ay tutulması";
            else if (sepAnti < 0.96) eclipse = "Qismən Ay tutulması";
            else if (sepAnti < 1.51) eclipse = "Yarımkölgə Ay tutulması";
            Object.assign(info, {
                E: Es, Eabs: E, illum: (1 - Math.cos(E * DEG)) / 2, age: st.age, hour: st.hour,
                phase: phaseIndex(Es), phaseName: PHASES[phaseIndex(Es)].name,
                transit, rise: transit - 6, set: transit + 6, beta: Math.asin(d.y) / DEG,
                moonAlt: alt(d), sunAlt: alt(sunV), moonAz: az(d), sunAz: az(sunV), eclipse, sepAnti, perp,
            });
        }
        const tintCol = new THREE.Color(), BLOOD = new THREE.Color(0.55, 0.17, 0.08);
        let cloudT = 0;
        function updateScene() {
            moonGroup.position.copy(v.moonPos);
            moon.mesh.rotation.y = info.E * DEG + Math.PI;
            const bo = (st.hour - 12) * 15 * DEG;
            earthSpin.rotation.y = bo - OBS.lon * DEG;
            earth.clouds.rotation.y = cloudT;
            obs.position.copy(v.obsN);
            obs.quaternion.setFromUnitVectors(Y, v.obsN);
            const up = info.moonAlt > 0;
            sightMat.color.set(up ? 0x4ade80 : 0xf87171);
            sightMat.opacity = up ? 0.85 : 0.35;
            const sp = sightGeo.attributes.position;
            sp.setXYZ(0, v.obsN.x * 1.2, v.obsN.y * 1.2, v.obsN.z * 1.2);
            sp.setXYZ(1, v.moonPos.x, v.moonPos.y, v.moonPos.z);
            sp.needsUpdate = true; sightGeo.computeBoundingSphere();
            sight.visible = st.sight && st.view !== "earth";
            // Ay tutulmasında qırmızı Ay
            const ku = smooth(0.96, 0.44, info.sepAnti), pen = smooth(1.51, 0.7, info.sepAnti);
            tintCol.setRGB(1 - 0.4 * pen, 1 - 0.4 * pen, 1 - 0.4 * pen).lerp(BLOOD, ku);
            moon.tint.value.copy(tintCol);
            const ms = earth.uniforms.moonShadow.value;
            if (v.moonDir.x > 0 && info.perp < 1.55) {
                // kölgə oxu Ayın içindən Günəş şüalarına paralel keçir → Yerdə nöqtə (R⊕ vahidində)
                const o = Math.min(1, info.perp), pl = Math.hypot(v.moonDir.y, v.moonDir.z) || 1;
                ms.set(Math.sqrt(1 - o * o), v.moonDir.y / pl * o, v.moonDir.z / pl * o, info.perp < 1 ? 0.1 : 0.1 * (1.55 - info.perp) / 0.55);
            } else ms.w = 0;
            earth.uniforms.terminator.value = st.term ? 0.9 : 0;
            const ev = st.view === "earth";
            rays.visible = st.rays && !ev; shadow.visible = st.rays && !ev;
            slots.forEach(s => { s.visible = st.quiz && !ev; });
            [orbitLine, eclRing, eclDisc, ...nodes].forEach(o => { o.visible = !ev && (o === orbitLine || st.incl); });
            earth.atmo.visible = !ev;
            obs.visible = !ev;
            sun.group.visible = !ev;
            earthView.setActive(ev);
            moon.material.uniforms.alphaDark.value = ev && info.sunAlt > -4 ? 1 : 0;
            moon.material.transparent = ev && info.sunAlt > -4;
        }
        // ── kadr ────────────────────────────────────────────────────────
        let uiT = 0;
        function frame(dt, realDt) {
            if (!dragging && dt > 0) {
                st.age = (st.age + RATE * dt) % SYN;
                st.hour = (st.hour + 24 * RATE * dt) % 24;
            }
            cloudT += dt * 0.004;
            compute();
            updateScene();
            let clear = 0x02040a;
            if (st.view === "earth") {
                clear = earthView.update(camera, v, info, space.orbit.goal.theta - earthYawBase);
                trueSun.group.position.set(400, 0, 0);
                trueSun.group.traverse(o => o.layers.enable(0));
            } else trueSun.group.traverse(o => o.layers.disable(0));
            insetCam.position.set(0, 0, 0);
            insetCam.up.set(0, 1, 0);
            insetCam.lookAt(v.moonPos);
            space.renderView(scene, camera, null, clear);
            // pəncərədə Ay ~10 dəfə böyüdülüb → Günəşin Aydan bucaq məsafəsi də eyni əmsalla böyüdülür
            const psi = Math.acos(Math.max(-1, Math.min(1, v.moonDir.x)));
            const axis = new THREE.Vector3(1, 0, 0).cross(v.moonDir);
            if (axis.lengthSq() < 1e-12) axis.set(0, 1, 0);
            const k = Math.atan(R_MOON / R_ORB) / (0.259 * DEG);
            trueSun.group.position.copy(v.moonDir).applyAxisAngle(axis.normalize(), -Math.min(psi * k, Math.PI * 0.95)).multiplyScalar(400);
            const r = insetRect();
            insetCam.aspect = r.w / r.h; insetCam.updateProjectionMatrix();
            space.renderView(scene, insetCam, r, 0x02040a);
            drawOverlay();
            uiT += realDt;
            if (uiT > 0.1) { uiT = 0; updateUI(); }
        }
        const insetRect = () => ({x: space.size.LW - 16 - 236, y: 24, w: 236, h: 196});

        // ── 2D örtük ────────────────────────────────────────────────────
        const cards = Array.from({length: 8}, (_, i) => ({i, drag: null}));
        function trayPos(i) {
            const j = st.order.indexOf(i);
            return {x: 16 + 45 + j * 90, y: space.size.LH - 16 - 54};
        }
        function slotScreen(s) { return space.project(slots[s].position); }
        function cardPos(c) {
            if (c.drag) return c.drag;
            const s = st.placed[c.i];
            if (s != null) { const p = slotScreen(s); return {x: p.x, y: p.y, s: 0.7}; }
            return {...trayPos(c.i), s: 0.9};
        }
        function drawOverlay() {
            const g = space.beginOverlay();
            const upW = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
            // nişan cismin ekrandakı radiusu qədər aşağıda (r < 0 → yuxarıda)
            const lab = (pos, s, r, opt) => {
                const p = space.project(pos), q = space.project(upW.clone().multiplyScalar(Math.abs(r)).add(pos));
                const rr = Math.hypot(q.x - p.x, q.y - p.y);
                if (p.front && p.x > 20 && p.x < space.size.LW - 20) text(g, s, p.x, p.y + Math.sign(r) * (rr + 11), {align: "center", size: 12, ...opt});
            };
            if (st.view !== "earth") {
                lab(new THREE.Vector3(), "Yer", 1.1, {color: "#bfdbfe"});
                lab(v.moonPos, "Ay", -R_MOON, {color: "#fef3c7"});
                lab(sun.group.position, "Günəş", 2.4, {color: "#fde68a"});
                lab(obs.position.clone().multiplyScalar(1.3), "Müşahidəçi", -0.15, {color: "#fdba74", size: 11});
                if (st.rays && !st.quiz) {
                    const a = space.project(new THREE.Vector3(13, 0, -12.6)), b = space.project(new THREE.Vector3(9, 0, -12.6));
                    if (a.front && b.front && a.x > 40) text(g, "Günəş işığı", (a.x + b.x) / 2, (a.y + b.y) / 2 - 12, {align: "center", size: 11, color: "#fde68a"});
                }
                if (st.incl) nodes.forEach((n, i) => lab(n.position, i ? "Düyün ☋" : "Düyün ☊", -0.2, {size: 11, color: "#fcd34d"}));
            } else {
                text(g, "Yerdən baxış — müşahidəçinin gözü ilə", 18, space.size.LH - 24, {size: 13, color: "#f8fafc"});
                for (const c of earthView.cardinals(v)) { const p = space.project(c.pos); if (p.front) text(g, c.label, p.x, p.y + 14, {align: "center", size: 13, color: "#d9f99d"}); }
                if (info.moonAlt > 0) lab(v.moonPos, "Ay", -R_MOON, {color: "#fef3c7"});
            }
            if (st.quiz) {
                for (let s = 0; s < 8; s++) { const p = slotScreen(s); if (p.front && st.view !== "earth") text(g, String(s + 1), p.x + 16, p.y - 16, {size: 12, color: "#93c5fd"}); }
                text(g, "Faza kartlarını orbitdəki uyğun yerə sürükləyin, sonra «Yoxla»", 16, space.size.LH - 128, {size: 12, color: "#e2e8f0"});
                const order = cards.slice().sort((a, b) => (a.drag ? 1 : 0) - (b.drag ? 1 : 0));
                for (const c of order) {
                    if (st.view === "earth" && st.placed[c.i] != null && !c.drag) continue;
                    const p = cardPos(c);
                    const state = st.checked && st.placed[c.i] != null ? (st.placed[c.i] === c.i ? "ok" : "bad") : null;
                    drawCard(g, c.i, p.x, p.y, c.drag ? 0.95 : p.s, {state, lifted: !!c.drag});
                }
            }
            drawInsetPanel(g, insetRect(), info, fmt);
        }

        // ── sürükləmələr ────────────────────────────────────────────────
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        const hitP = new THREE.Vector3();
        const touched = () => { if (firstTouch) { firstTouch = false; ctx.hint(""); } };
        function cardAt(p) {
            if (!st.quiz) return null;
            for (const c of cards.slice().reverse()) {
                if (st.view === "earth" && st.placed[c.i] != null) continue;
                const q = cardPos(c), w = 82 * q.s, h = 100 * q.s;
                if (Math.abs(p.x - q.x) < w / 2 && Math.abs(p.y - q.y) < h / 2) return c;
            }
            return null;
        }
        const hitMoon = p => st.view !== "earth" && space.rayFrom(p).intersectObject(moonHit, false).length > 0;
        const hitObs = p => st.view !== "earth" && space.rayFrom(p).intersectObject(obsHit, false).length > 0;
        space.handlers.push({
            hover: p => (cardAt(p) || hitMoon(p) || hitObs(p) ? "grab" : null),
            down(p) {
                const c = cardAt(p);
                if (c) {
                    touched();
                    const q = cardPos(c), off = {x: q.x - p.x, y: q.y - p.y};
                    c.drag = {x: q.x, y: q.y, s: 0.95};
                    return {
                        move(pp) { c.drag = {x: pp.x + off.x, y: pp.y + off.y, s: 0.95}; },
                        up() {
                            const d = c.drag; c.drag = null;
                            let best = -1, bd = 75;
                            if (st.view !== "earth") for (let s = 0; s < 8; s++) { const sp = slotScreen(s), dd = Math.hypot(sp.x - d.x, sp.y - d.y); if (sp.front && dd < bd) { bd = dd; best = s; } }
                            placeCard(c.i, best >= 0 ? best : null);
                        },
                    };
                }
                if (hitMoon(p)) {
                    touched();
                    dragging = "moon";
                    ctx.hint("Ayı orbit boyunca aparın — fazanın necə dəyişdiyinə baxın.");
                    return {
                        move(pp) {
                            if (!space.rayFrom(pp).ray.intersectPlane(plane, hitP)) return;
                            const lam = ((Math.atan2(-hitP.z, hitP.x) / DEG) + 360) % 360;
                            st.age = lam / 360 * SYN;
                        },
                        up() { dragging = null; ctx.hint(""); syncControls(); ctx.changed(); ctx.complete?.("drag-moon"); ctx.announce(`${info.phaseName}, ${Math.round(info.illum * 100)} faiz`); },
                    };
                }
                if (hitObs(p)) {
                    touched();
                    dragging = "obs";
                    ctx.hint("Müşahidəçini Yerin ətrafında çəkin — yerli vaxt dəyişir (Yer fırlanır).");
                    return {
                        move(pp) {
                            const hit = space.rayFrom(pp).intersectObject(earth.mesh, false)[0];
                            if (!hit) return;
                            const b = Math.atan2(-hit.point.z, hit.point.x) / DEG;
                            st.hour = ((12 + b / 15) % 24 + 24) % 24;
                        },
                        up() { dragging = null; ctx.hint(""); syncControls(); ctx.changed(); ctx.complete?.("observer"); ctx.announce(`Yerli vaxt ${hhmm(st.hour)}`); },
                    };
                }
                return null;
            },
        });
        space.onKey = e => {
            const k = e.key;
            if (k === "]" || k === "[") { st.age = ((st.age + (k === "]" ? 1 : -1)) % SYN + SYN) % SYN; }
            else if (k === "." || k === ",") { st.hour = ((st.hour + (k === "." ? 1 : -1)) % 24 + 24) % 24; }
            else if (k === "j" || k === "J") { record(); }
            else return false;
            syncControls(); ctx.changed();
            return true;
        };
        space.onOrbit = () => { touched(); };

        function placeCard(i, slot) {
            const prev = Object.keys(st.placed).find(k => st.placed[k] === slot && Number(k) !== i);
            if (slot != null && prev != null) {
                if (st.placed[i] != null) st.placed[prev] = st.placed[i]; else delete st.placed[prev];
            }
            if (slot == null) delete st.placed[i]; else st.placed[i] = slot;
            st.checked = false;
            quizNote.set(`${Object.keys(st.placed).length} / 8 kart yerləşdirilib.`);
            ctx.changed();
        }

        // ── panel ───────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "phase", label: "Faza", wide: true, color: "#ca8a04"},
            {id: "illum", label: "İşıqlanan hissə", unit: "%", digits: 1, color: "#7c3aed"},
            {id: "age", label: "Ayın yaşı", unit: "gün", digits: 1},
            {id: "elong", label: "Elonqasiya", unit: "°", digits: 0},
            {id: "obsT", label: "Müşahidəçinin vaxtı"},
            {id: "rise", label: "Ay çıxır"},
            {id: "set", label: "Ay batır"},
            {id: "vis", label: "Ay görünür?", wide: true},
            {id: "beta", label: "Ekliptik enlik β", unit: "°", digits: 2},
        ]);
        const tsec = ctx.side.section("Zaman");
        const ageSlider = tsec.slider({label: "Ayın yaşı", min: 0, max: 29.5, step: 0.1, value: st.age, unit: "gün", digits: 1,
            onInput: x => { st.age = x; touched(); }, onChange: () => ctx.changed()});
        const hourSlider = tsec.slider({label: "Müşahidəçinin yerli vaxtı", min: 0, max: 24, step: 0.25, value: st.hour, format: hhmm,
            onInput: x => { st.hour = x % 24; touched(); }, onChange: () => ctx.changed()});
        const quick = tsec.row();
        QUICK.forEach(([label, a]) => quick.button({label, onClick: () => { st.age = a; syncControls(); ctx.changed(); }}));
        const vsec = ctx.side.section("Görünüş");
        const viewChips = vsec.chips({label: "Kamera", options: [{value: "wide", label: "Ümumi"}, {value: "top", label: "Yuxarıdan"}, {value: "side", label: "Yanından"}, {value: "earth", label: "Yerdən baxış"}],
            value: st.view, onChange: x => setView(x)});
        const togs = [
            vsec.toggle({label: "Günəş şüaları və Yerin kölgəsi", value: st.rays, onChange: x => { st.rays = x; ctx.changed(); }}),
            vsec.toggle({label: "Terminator xətti (gecə–gündüz sərhədi)", value: st.term, onChange: x => { st.term = x; ctx.changed(); }}),
            vsec.toggle({label: "Müşahidəçinin görmə xətti", value: st.sight, onChange: x => { st.sight = x; ctx.changed(); }}),
        ];
        const isec = ctx.side.section("Orbitin meyli və tutulmalar");
        const inclToggle = isec.toggle({label: "Ay orbitinin 5,1° meyli", value: st.incl, onChange: x => { st.incl = x; rebuildOrbit(); ctx.changed(); }});
        const nodeSlider = isec.slider({label: "Düyünlər xəttinin istiqaməti", min: 0, max: 180, step: 1, value: st.node, unit: "°", digits: 0,
            onInput: x => { st.node = x; rebuildOrbit(); }, onChange: () => ctx.changed()});
        const eclNote = isec.note("", "key");
        const actions = ctx.side.section("Jurnal").row();
        actions.button({label: "Müşahidəni yaz", kind: "primary", onClick: () => record()});
        const qsec = ctx.side.section("Fazalar testi");
        const quizBtn = qsec.button({label: st.quiz ? "Testi bağla" : "Testi başlat", onClick: () => setQuiz(!st.quiz)});
        const cardChips = qsec.chips({label: "Kart", options: PHASES.map((ph, i) => ({value: i, label: ph.short})), value: 0});
        const slotChips = qsec.chips({label: "Orbitdəki yer (1 — Günəşə tərəf, saat əqrəbinin əksinə)", options: Array.from({length: 8}, (_, i) => ({value: i, label: String(i + 1)})), value: 0});
        const qrow = qsec.row();
        qrow.button({label: "Yerləşdir", onClick: () => { if (!st.quiz) setQuiz(true); placeCard(cardChips.get(), slotChips.get()); }});
        qrow.button({label: "Yoxla", kind: "primary", onClick: () => checkQuiz()});
        qrow.button({label: "Kartları qaytar", onClick: () => { st.placed = {}; st.checked = false; quizNote.set("Kartlar qaytarıldı."); ctx.changed(); }});
        const quizNote = qsec.note(st.quiz ? `${Object.keys(st.placed).length} / 8 kart yerləşdirilib.` : "Səkkiz faza kartını orbitdə uyğun yerə sürükləyin.");
        ctx.side.section("Necə işləyir").note("Ayı siçanla orbit boyunca sürükləyin, narıncı müşahidəçini Yerin üzərində çəkin, boş yerdə sürükləmək kameranı fırladır, təkər — yaxınlaşdırır. Klaviatura: [ ] — gün, , . — saat, oxlar — kamera, J — jurnala yaz. Sağ yuxarıda Ay Yerdən (Şimal yarımkürəsi, cənuba baxış) necə görünürsə elədir.");

        const chartK = ctx.bottom.chart({title: "İşıqlanan hissə Ayın yaşından asılı olaraq", x: {label: "gün", min: 0, max: SYN}, y: {label: "%", min: 0, max: 100},
            series: [{id: "theory", color: "#94a3b8"}, {id: "measured", color: "#7c3aed", type: "dots"}]});
        const chartR = ctx.bottom.chart({title: "Ayın çıxma vaxtı Ayın yaşından asılı olaraq", x: {label: "gün", min: 0, max: SYN}, y: {label: "saat", min: 0, max: 24},
            series: [{id: "theory", color: "#94a3b8", type: "dots"}, {id: "measured", color: "#ea580c", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Gün", "Faza", "İşıqlanma, %", "Elonqasiya, °", "Çıxır", "Batır"]});
        const theoryK = [], theoryR = [];
        for (let a = 0; a <= SYN + 0.01; a += SYN / 120) {
            theoryK.push([a, (1 - Math.cos(a / SYN * 2 * Math.PI)) / 2 * 100]);
            theoryR.push([a, ((6 + a / SYN * 24) % 24 + 24) % 24]);
        }
        chartK.set("theory", theoryK); chartR.set("theory", theoryR);
        if (saved.rows) table.load(saved.rows);
        if (saved.ptsK) chartK.set("measured", saved.ptsK);
        if (saved.ptsR) chartR.set("measured", saved.ptsR);
        checkTasks();

        let eclNoted = false;
        // Jurnal sətirləri [#, gün, faza adı, …] üzrə tapşırıqlar.
        function checkTasks() {
            const rows = table.rows(), names = new Set(rows.map(r => r[2]));
            if ([0, 2, 4, 6].every(i => names.has(PHASES[i].name))) ctx.complete?.("main-phases");
            if (rows.length >= 8 && names.size >= 6) ctx.complete?.("conclude");
        }

        function record() {
            compute();
            const n = table.rows().length + 1;
            table.add([n, fmt(info.age, 1), info.phaseName, fmt(info.illum * 100, 1), Math.round(info.E), hhmm(info.rise), hhmm(info.set)]);
            chartK.add("measured", info.age, info.illum * 100);
            chartR.add("measured", info.age, ((info.rise % 24) + 24) % 24);
            ctx.toast(`Yazıldı: ${info.phaseName}, ${fmt(info.illum * 100, 0)} %`, {kind: "ok"});
            checkTasks();
            ctx.announce(`Jurnala yazıldı: ${info.phaseName}`);
            ctx.changed();
        }
        function checkQuiz() {
            if (!st.quiz) setQuiz(true);
            const placed = Object.keys(st.placed).length;
            if (!placed) { ctx.toast("Əvvəlcə kartları orbitdəki yerlərə sürükləyin.", {kind: "warn"}); return; }
            const ok = Object.entries(st.placed).filter(([c, s]) => Number(c) === s).length;
            st.checked = true;
            const msg = ok === 8 ? "Əla! Bütün 8 faza düzgün yerləşdirildi." : `${ok} / 8 düzgün${placed < 8 ? ` (${placed} kart qoyulub)` : ""}. Qırmızı kartlara yenidən baxın.`;
            quizNote.set(msg);
            ctx.toast(msg, {kind: ok === 8 ? "ok" : "warn"});
            if (ok === 8) ctx.complete?.("quiz");
            ctx.announce(msg);
            ctx.changed();
        }
        function setQuiz(on) {
            st.quiz = on; st.checked = false;
            quizBtn.setLabel(on ? "Testi bağla" : "Testi başlat");
            if (on && st.view !== "top") setView("top");
            quizNote.set(on ? `${Object.keys(st.placed).length} / 8 kart yerləşdirilib.` : "Səkkiz faza kartını orbitdə uyğun yerə sürükləyin.");
            ctx.changed();
        }
        function setView(name, instant = false) {
            st.view = name;
            viewChips.set(name);
            if (name === "earth") {
                space.orbit.enabled = false;
                earthYawBase = space.orbit.goal.theta;
                camera.fov = 70; camera.near = 0.002;
                ctx.hint("Yerdən baxış: müşahidəçinin gözü ilə. Sürükləmək — başı çevirmək.");
            } else {
                space.orbit.enabled = true;
                camera.fov = 40; camera.near = 0.05;
                space.setView({...VIEWS[name], target: new THREE.Vector3(...VIEWS[name].t)}, instant);
                if (!firstTouch) ctx.hint("");
            }
            camera.updateProjectionMatrix();
            ctx.changed();
        }
        function syncControls() {
            ageSlider.set(Math.round(st.age * 10) / 10);
            hourSlider.set(Math.round(st.hour * 4) / 4);
        }
        let lastEcl = "";
        function updateUI() {
            read.set("phase", info.phaseName);
            read.set("illum", info.illum * 100);
            read.set("age", info.age);
            read.set("elong", info.E);
            read.set("obsT", hhmm(info.hour));
            read.set("rise", hhmm(info.rise));
            read.set("set", hhmm(info.set));
            read.set("vis", info.moonAlt > 0 ? `Bəli — hündürlük ${fmt(info.moonAlt, 0)}°` : `Xeyr — üfüqdən ${fmt(-info.moonAlt, 0)}° aşağı`);
            read.set("beta", info.beta);
            if (!dragging) syncControls();
            chartK.guides([{x: info.age, color: "#ca8a04"}]);
            chartR.guides([{x: info.age, color: "#ca8a04"}]);
            nodeSlider.disable(!st.incl);
            const near = Math.min(info.Eabs, 180 - info.Eabs) < 10;
            const msg = info.eclipse ? `${info.eclipse}! Ay düyünə yaxındır (β = ${fmt(info.beta, 2)}°).`
                : !st.incl ? "Meyl söndürülüb: Ay ekliptika müstəvisindədir — hər Yeni Ayda Günəş, hər Tam Ayda Ay tutulması olardı. Meyli açın."
                : near ? `Yeni/Tam Aya yaxındır, amma Ay ekliptikadan ${fmt(Math.abs(info.beta), 2)}° ${info.beta > 0 ? "yuxarıda" : "aşağıda"} keçir — tutulma yoxdur.`
                : "Tutulma yalnız Yeni və ya Tam Ay düyün xəttinə yaxın olanda baş verir (ildə 2 «tutulma mövsümü»).";
            if (msg !== lastEcl) { eclNote.set(msg); lastEcl = msg; if (info.eclipse) ctx.announce(info.eclipse); }
            if (info.eclipse && st.incl && !eclNoted) { eclNoted = true; ctx.complete?.("eclipse"); }
        }

        rebuildOrbit();
        if (!VIEWS[st.view] && st.view !== "earth") st.view = "wide";
        setView(st.view, true);
        if (saved.cam) space.setView({...saved.cam, target: new THREE.Vector3(...(saved.cam.t || [0, 0, 0]))}, true);
        inclToggle.set(st.incl);
        compute(); updateUI();
        if (!ctx.saved) ctx.hint("Ayı siçanla orbit boyunca sürükləyin · narıncı müşahidəçini Yerdə çəkin · boş yerdə sürükləmək — kamera");

        return {
            save: () => ({
                age: st.age, hour: st.hour, incl: st.incl, node: st.node, rays: st.rays, term: st.term, sight: st.sight, view: st.view,
                quiz: st.quiz, placed: {...st.placed}, order: st.order.slice(), checked: st.checked,
                cam: {theta: space.orbit.goal.theta, phi: space.orbit.goal.phi, radius: space.orbit.goal.radius, t: space.orbit.goal.target.toArray()},
                rows: table.rows(), ptsK: chartK.data().measured, ptsR: chartR.data().measured,
            }),
            reset() {
                Object.assign(st, {age: 4.2, hour: 20.5, incl: false, node: 30, rays: true, term: true, sight: true, placed: {}, checked: false});
                const sh = [0, 1, 2, 3, 4, 5, 6, 7];
                for (let i = 7; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
                st.order = sh;
                setQuiz(false);
                inclToggle.set(false); nodeSlider.set(30); rebuildOrbit();
                togs.forEach(t => t.set(true));
                setView("wide");
                table.clear(); chartK.clear("measured"); chartR.clear("measured");
                syncControls();
            },
            destroy() { space.destroy(); },
        };
    },
};
