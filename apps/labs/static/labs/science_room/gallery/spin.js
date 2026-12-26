// «3D bax»: heykəlin real skanını hər tərəfdən fırlatmaq. Model yalnız düymə basılanda yüklənir, pəncərə bağlananda GPU yaddaşı boşaldılır.
import {el, segmented} from "../shared/dom.js";
import {modelOf} from "./spin_data.js";

const TAU = Math.PI * 2, FOV = 30, PITCH = [-0.35, 1.1], ZOOM = [1, 6], PAN_FROM = 1.15;
const TONES = {marble: {color: "#e9e3d8", roughness: 0.52, metalness: 0}, bronze: {color: "#9c6b42", roughness: 0.46, metalness: 0.8}};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** «GXM1» faylını oxuyur: başlıq (sayğaclar, ölçü), uint16 mövqelər, uint16 indekslər. Model mərkəzə gətirilir, hündürlüyü 1-dir. Səhv faylda istisna atır. */
export function parseModel(buffer) {
    const head = new DataView(buffer);
    if (buffer.byteLength < 24 || head.getUint32(0) !== 0x47584d31) throw new Error("model: format");
    const nv = head.getUint32(4, true), nt = head.getUint32(8, true), size = [12, 16, 20].map(at => head.getFloat32(at, true));
    if (!nv || !nt || nv > 65536 || buffer.byteLength !== 24 + nv * 6 + nt * 6) throw new Error("model: ölçü");
    const raw = new Uint16Array(buffer, 24, nv * 3), index = new Uint16Array(buffer, 24 + nv * 6, nt * 3), position = new Float32Array(nv * 3);
    for (let i = 0; i < raw.length; i++) position[i] = (raw[i] / 65535 - 0.5) * size[i % 3];
    for (const i of index) if (i >= nv) throw new Error("model: indeks");
    return {position, index, size};
}

/** Hər üçbucağın öz üç təpəsi və normalı: hamar səth hamar qalır, iti kənar (kürsünün tini) iti qalır. */
export function creaseMesh(position, index, degrees = 50) {
    const nt = index.length / 3, nv = position.length / 3, limit = Math.cos((degrees * Math.PI) / 180);
    const face = new Float32Array(nt * 3), unit = new Float32Array(nt * 3), start = new Uint32Array(nv + 1), around = new Uint32Array(nt * 3);
    for (let t = 0; t < nt; t++) {
        const [a, b, c] = [index[t * 3] * 3, index[t * 3 + 1] * 3, index[t * 3 + 2] * 3];
        const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
        const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], len = Math.hypot(...n) || 1;
        for (let k = 0; k < 3; k++) { face[t * 3 + k] = n[k]; unit[t * 3 + k] = n[k] / len; start[index[t * 3 + k] + 1]++; }
    }
    for (let v = 0; v < nv; v++) start[v + 1] += start[v];
    const at = start.slice(0, nv);
    for (let i = 0; i < index.length; i++) around[at[index[i]]++] = (i / 3) | 0;
    const points = new Float32Array(nt * 9), normals = new Float32Array(nt * 9);
    for (let i = 0; i < index.length; i++) {
        const v = index[i], t = ((i / 3) | 0) * 3;
        let x = 0, y = 0, z = 0;
        for (let j = start[v]; j < start[v + 1]; j++) {
            const f = around[j] * 3;
            if (unit[t] * unit[f] + unit[t + 1] * unit[f + 1] + unit[t + 2] * unit[f + 2] < limit) continue;
            x += face[f]; y += face[f + 1]; z += face[f + 2];
        }
        const len = Math.hypot(x, y, z) || 1;
        points.set(position.subarray(v * 3, v * 3 + 3), i * 3);
        normals[i * 3] = x / len; normals[i * 3 + 1] = y / len; normals[i * 3 + 2] = z / len;
    }
    return {points, normals};
}

/** Model pəncərəyə tam sığan məsafə (fırlananda da kənara çıxmır). */
export function fitDistance(size, aspect, fov = FOV) {
    const half = Math.tan((fov * Math.PI) / 360), radius = Math.hypot(size[0], size[2]) / 2;
    return radius + Math.max(size[1] / 2 / half, radius / (half * aspect)) * 1.04;
}

/** Baxış vəziyyəti: fırlanma, əyilmə, böyütmə və böyüdəndə yuxarı-aşağı gəzmə. DOM-suzdur. */
export function createOrbit(height = 1) {
    const s = {yaw: 0, pitch: 0.08, zoom: 1, y: 0};
    const reach = () => (height / 2) * (1 - 1 / s.zoom);
    return {
        state: s,
        turn(d) { s.yaw = (s.yaw + d) % TAU; },
        /** d > 0: yuxarı. Böyüdülməyibsə kamera qalxır, böyüdülübsə heykəl boyu gəzilir. */
        lift(d) { if (s.zoom > PAN_FROM) s.y = clamp(s.y + (d * height) / s.zoom, -reach(), reach()); else s.pitch = clamp(s.pitch + d * 1.6, ...PITCH); },
        /** at: kursorun hündürlüyü (−1 aşağı … 1 yuxarı); böyüyəndə baxış ora yaxınlaşır. */
        scale(k, at = 0) { const was = s.zoom; s.zoom = clamp(was * k, ...ZOOM); s.y = clamp(s.y + (at * height * (1 / was - 1 / s.zoom)) / 2, -reach(), reach()); },
        reset() { Object.assign(s, {yaw: 0, pitch: 0.08, zoom: 1, y: 0}); },
    };
}

/** Səhnə: bir heykəl, bir istiqamətli işıq, yumşaq mühit. Yalnız dəyişiklik olanda çəkilir. */
function createStage(THREE, canvas, model, tone) {
    const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 40), trash = [];
    const keep = item => { trash.push(item); return item; };

    // Tuncun parıltısı üçün sadə mühit: tünd otaq və iki işıqlı lövhə.
    const room = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer), ball = keep(new THREE.SphereGeometry(1, 16, 10));
    [[0, 0, 0, 10, "#4a4640", THREE.BackSide], [-5, 5, 4, 2.4, "#ffffff"], [6, 1, 3, 1.5, "#ffe3bd"], [0, 3, -7, 2, "#b9c8dd"]].forEach(([x, y, z, r, color, side]) => {
        const material = keep(new THREE.MeshBasicMaterial({color, ...(side ? {side} : {})}));
        if (!side) material.color.multiplyScalar(2.6);
        const node = new THREE.Mesh(ball, material);
        node.position.set(x, y, z); node.scale.setScalar(r); room.add(node);
    });
    const env = keep(pmrem.fromScene(room, 0.04));
    pmrem.dispose();
    scene.environment = env.texture;

    const geometry = keep(new THREE.BufferGeometry()), material = keep(new THREE.MeshStandardMaterial());
    const {points, normals} = creaseMesh(model.position, model.index);
    geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    const statue = new THREE.Mesh(geometry, material), radius = Math.hypot(...model.size) / 2;
    statue.castShadow = statue.receiveShadow = true;
    scene.add(statue);

    const lamp = new THREE.DirectionalLight("#fff4e2", 3.6), cam = lamp.shadow.camera;
    lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.normalBias = 0.006; lamp.shadow.bias = -0.0006; lamp.shadow.radius = 3;
    cam.left = cam.bottom = -radius; cam.right = cam.top = radius; cam.near = 0.1; cam.far = radius * 6;
    scene.add(lamp, lamp.target);

    function setTone(id) {
        const t = TONES[id] || TONES.marble;
        material.color.set(t.color); material.roughness = t.roughness; material.metalness = t.metalness;
        scene.environmentIntensity = id === "bronze" ? 1.25 : 0.5;
    }
    function setLight(degrees) {
        const a = (degrees * Math.PI) / 180, far = radius * 3;
        lamp.position.set(Math.sin(a) * far * 0.8, far * 0.6, Math.cos(a) * far * 0.8);
    }
    setTone(tone);
    return {
        setTone, setLight,
        resize(w, h) { renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
        draw({yaw, pitch, zoom, y}) {
            const far = fitDistance(model.size, camera.aspect), radiusXZ = Math.hypot(model.size[0], model.size[2]) / 2, d = radiusXZ + (far - radiusXZ) / zoom;
            statue.rotation.y = yaw;
            camera.position.set(0, y + Math.sin(pitch) * d, Math.cos(pitch) * d);
            camera.lookAt(0, y, 0);
            renderer.render(scene, camera);
        },
        dispose() { trash.forEach(item => item.dispose()); lamp.shadow.dispose?.(); lamp.dispose(); renderer.dispose(); renderer.forceContextLoss(); },
    };
}

export function createSpin(host) {
    let open = null;

    function show(work, model) {
        open?.close();
        const abort = new AbortController(), orbit = createOrbit();
        let stage = null, frame = 0, last = 0, dirty = true, auto = !host.calm, gone = false, watch = null;

        const canvas = el("canvas.gx-spin-canvas", {tabIndex: 0, role: "img", "aria-label": `${work.title}: üçölçülü model. Sol və sağ oxlar fırladır, yuxarı və aşağı oxlar baxışı qaldırıb endirir, + və − böyüdüb kiçildir, Home əvvəlki vəziyyətə qaytarır.`});
        const state = el("p.gx-spin-state", {role: "status"}, "Model yüklənir…");
        const percent = el("span.gx-spin-zoom", {"aria-live": "polite"}, "100%");
        const turning = el("button.gx-btn", {onclick: () => setAuto(!auto)}, "Fırlanma");
        const light = el("input", {type: "range", min: -180, max: 180, step: 5, value: -40, oninput: () => setLight()});
        const tones = segmented("gx", "Material", [["marble", "Mərmər"], ["bronze", "Tunc"]], model.tone, id => { stage?.setTone(id); wake(); });
        const link = (href, text) => el("a", {href, target: "_blank", rel: "noopener noreferrer"}, text);
        const stageBox = el("div.gx-spin-stage", {}, canvas, state);
        const tools = el("div.gx-spin-tools", {},
            el("div.gx-spin-group", {}, el("button.gx-round", {"aria-label": "Kiçilt", onclick: () => scale(1 / 1.35)}, "−"), percent, el("button.gx-round", {"aria-label": "Böyüt", onclick: () => scale(1.35)}, "+")),
            turning, tones.node,
            el("label.gx-spin-light", {}, el("span", {}, "İşığın istiqaməti"), light),
            el("button.gx-btn", {onclick: () => { orbit.reset(); wake(); }}, "Əvvəlki görünüş"));
        const box = el("dialog.gx-spin", {"aria-label": `${work.title}: 3D baxış`},
            el("div.gx-spin-head", {}, el("div", {}, el("h3", {}, work.title), el("p", {}, "Fırlatmaq üçün sürüşdürün, yaxınlaşdırmaq üçün təkəri çevirin və ya iki barmaqla açın.")), el("button.gx-x", {"aria-label": "Bağla", onclick: () => box.close()}, "×")),
            stageBox, tools,
            el("p.gx-spin-credit", {}, model.note ? `${model.note} ` : "", "Skan: ", link(model.page, `${model.author}, Wikimedia Commons`), ". Lisenziya: ", link(model.licenseUrl, model.license), ". Model sadələşdirilib, rəngi şərtidir."));

        function setAuto(on) { auto = on; turning.setAttribute("aria-pressed", String(on)); wake(); }
        function setLight() {
            const v = Number(light.value), side = Math.abs(v) < 20 ? "qabaqdan" : Math.abs(v) > 160 ? "arxadan" : v < 0 ? "soldan" : "sağdan";
            light.setAttribute("aria-valuetext", `${side}, ${Math.abs(v)} dərəcə`);
            stage?.setLight(v); wake();
        }
        function scale(k, at) { orbit.scale(k, at); wake(); }
        function wake() { percent.textContent = `${Math.round(orbit.state.zoom * 100)}%`; dirty = true; if (!frame && stage && !gone) { last = 0; frame = requestAnimationFrame(tick); } }
        function tick(now) {
            frame = 0;
            if (gone) return;
            if (auto && !fingers.size) { orbit.turn(Math.min(0.05, last ? (now - last) / 1000 : 0) * 0.35); dirty = true; }
            last = now;
            if (dirty) { dirty = false; stage.draw(orbit.state); }
            if (auto) frame = requestAnimationFrame(tick);
        }
        function resize() {
            const w = stageBox.clientWidth, h = stageBox.clientHeight;
            if (!stage || !w || !h) return;
            stage.resize(w, h); wake();
        }

        // ── barmaq və siçan: biri fırladır, ikisi böyüdür
        const fingers = new Map();
        const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
        const height = y => { const r = canvas.getBoundingClientRect(); return 1 - (2 * (y - r.top)) / r.height; };
        const drop = e => { fingers.delete(e.pointerId); if (!fingers.size) canvas.classList.remove("is-dragging"); };
        canvas.addEventListener("pointerdown", e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); canvas.classList.add("is-dragging"); if (auto) setAuto(false); });
        canvas.addEventListener("pointermove", e => {
            const was = fingers.get(e.pointerId);
            if (!was) return;
            const before = fingers.size === 2 ? gap() : 0;
            fingers.set(e.pointerId, [e.clientX, e.clientY]);
            if (before) { const [a, b] = [...fingers.values()]; scale(gap() / before, height((a[1] + b[1]) / 2)); return; }
            if (fingers.size > 1) return;
            orbit.turn(((e.clientX - was[0]) / canvas.clientWidth) * (4 / Math.sqrt(orbit.state.zoom)));
            orbit.lift((e.clientY - was[1]) / canvas.clientHeight); wake();
        });
        canvas.addEventListener("pointerup", drop);
        canvas.addEventListener("pointercancel", drop);
        canvas.addEventListener("wheel", e => { e.preventDefault(); scale(Math.exp(-e.deltaY * 0.0018), height(e.clientY)); }, {passive: false});
        canvas.addEventListener("webglcontextlost", e => { if (gone) return; e.preventDefault(); fail(); });
        box.addEventListener("keydown", e => {
            e.stopPropagation();   // zalın öz düymələri işə düşməsin
            const zoom = {"+": 1.25, "=": 1.25, "-": 0.8}[e.key];
            if (zoom) { e.preventDefault(); scale(zoom); return; }
            if (e.target !== canvas) return;
            const act = {ArrowLeft: () => orbit.turn(-0.17), ArrowRight: () => orbit.turn(0.17), ArrowUp: () => orbit.lift(0.08), ArrowDown: () => orbit.lift(-0.08), Home: () => orbit.reset()}[e.key];
            if (!act) return;
            e.preventDefault(); if (auto) setAuto(false); act(); wake();
        });
        box.addEventListener("close", () => {
            gone = true; abort.abort(); cancelAnimationFrame(frame); watch?.disconnect();
            stage?.dispose(); stage = null; box.remove();
            if (open === box) open = null;
        });

        function fail() {
            cancelAnimationFrame(frame); frame = 0; stage?.dispose(); stage = null; tools.inert = true;
            state.hidden = false;
            state.replaceChildren("Model açılmadı. Bağlantını yoxlayıb yenidən cəhd edin.", el("button.gx-btn", {onclick: () => { box.close(); show(work, model); }}, "Yenidən"));
        }
        async function start() {
            try {
                const [THREE, file] = await Promise.all([host.ctx.loadThree(), fetch(model.src, {signal: abort.signal}).then(r => { if (!r.ok) throw new Error(`model: ${r.status}`); return r.arrayBuffer(); })]);
                if (gone) return;
                stage = createStage(THREE, canvas, parseModel(file), model.tone);
                state.hidden = true; tools.inert = false;
                watch = new ResizeObserver(resize); watch.observe(stageBox);
                setLight(); resize();
            } catch (error) { if (!gone) { console.warn(error); fail(); } }
        }

        open = box; tools.inert = true;
        setAuto(auto);
        host.root.append(box); box.showModal(); canvas.focus({preventScroll: true});
        start();
    }

    return {
        /** Kartdakı düymə; əsərin 3D modeli yoxdursa null. */
        button(work) {
            const model = host.hall?.()?.solemn ? null : modelOf(work);
            return model && el("button.gx-btn.gx-spin-open", {"aria-label": `${work.title}: 3D bax`, onclick: () => { host.stopTour?.(); show(work, model); }}, "3D bax");
        },
        hallChanged() { open?.close(); },
        destroy() { open?.close(); },
    };
}
