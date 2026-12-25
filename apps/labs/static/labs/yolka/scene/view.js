// «Yeni il yolkası»nın 3D görünüşü: kamera yolkanın ətrafında fırlanır (barmaq / siçan / düymə), yaxınlaşır, toxunulan
// budağın yerini (bucaq və hündürlük) qaytarır. Yolkanın forması EMSYolka.shape-dədir — ana səhifədəki blokla ortaqdır.
import {createTree} from "./tree.js";
import {createOrnaments} from "./ornaments.js";
import {createWorld, reflections} from "./world.js";

const TAU = Math.PI * 2, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const FOV = 30, NEAR = 5.2, IDLE = 5, SPIN = 0.13;

/** Şüa yolkanın səthinə harada dəyir → {x, y} (tor) və ya null. Səth fırlanma cismidir, ona görə addım-addım axtarılır. */
export function hit(shape, from, dir) {
    for (let t = 0; t < 40; t += 0.03) {
        const x = from.x + dir.x * t, y = from.y + dir.y * t, z = from.z + dir.z * t, h = shape.level(y);
        if (h >= 0 && h <= 1 && Math.hypot(x, z) <= shape.radius(h) * 1.04) return shape.spot(Math.atan2(x, z), h);
    }
    return null;
}

/**
 * createView(THREE, box, {shape, onPick(x, y), calm, plain}) →
 *   {setItems, setOwn, setStar, focus(x), turn(step), zoom(step), icons(nodes, color), destroy}
 */
export function createView(THREE, box, {shape, onPick, calm = false, plain = false}) {
    const low = Math.min(window.innerWidth, window.innerHeight) < 620 || (navigator.hardwareConcurrency || 8) <= 4;
    const renderer = new THREE.WebGLRenderer({antialias: true, alpha: plain, preserveDrawingBuffer: plain, powerPreference: "high-performance"});
    const canvas = renderer.domElement, trash = [], keep = x => { trash.push(x); return x; };
    canvas.className = "yk-canvas";
    canvas.setAttribute("aria-hidden", "true");
    box.prepend(canvas);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    let ratio = Math.min(low ? 1.75 : 2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(ratio);

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 90), env = keep(reflections(THREE, renderer));
    scene.environment = env.texture;
    scene.environmentIntensity = 0.85;
    scene.add(new THREE.HemisphereLight("#b9cdf5", "#4a3320", 1.5));
    // Əsas işıq kamera ilə birgə dönür: yolkanın hansı tərəfinə keçsən, o tərəf işıqlıdır.
    const key = new THREE.DirectionalLight("#ffe6c4", 2.1), rim = new THREE.DirectionalLight("#7ea6ff", 1.1);
    scene.add(key, rim);
    const tree = createTree(THREE, shape, {keep, low}), toys = createOrnaments(THREE, shape, {keep, low}), world = createWorld(THREE, shape, {keep, low, plain});
    scene.add(tree.group, toys.group, toys.own, world.group);
    world.star.set(false);

    let yaw = 0, pitch = 0.07, zoom = 1, far = 15, goal = null, speed = 0, idle = calm ? -1e9 : IDLE, time = 0, last = 0, raf = 0, seen = true, dead = false, slow = 0;

    function resize() {
        const w = box.clientWidth || 1, h = box.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        const half = Math.tan((FOV * Math.PI) / 360);
        // Yolka (ulduzla birgə) həm hündürlüyə, həm enə sığsın.
        far = Math.max(4.15 / half, 2.95 / (half * camera.aspect));
        camera.updateProjectionMatrix();
        const px = (h * ratio) / (2 * half);
        tree.resize(px);
        world.resize(px);
        wake();
    }
    function aim() {
        const distance = Math.max(NEAR, far / zoom), mid = 3.42 - 0.2 * (1 - 1 / zoom), flat = Math.cos(pitch) * distance;
        camera.position.set(Math.sin(yaw) * flat, Math.max(0.35, mid + Math.sin(pitch) * distance), Math.cos(yaw) * flat);
        camera.lookAt(0, mid, 0);
        key.position.set(Math.sin(yaw + 0.55) * 6, 8, Math.cos(yaw + 0.55) * 6);
        rim.position.set(Math.sin(yaw + 3.6) * 6, 5, Math.cos(yaw + 3.6) * 6);
    }
    function draw() {
        aim();
        tree.tick(time);
        world.tick(time, yaw);
        toys.tick(time, camera);
        renderer.render(scene, camera);
    }
    function frame(now) {
        raf = 0;
        if (dead) return;
        if (!canvas.isConnected) return destroy();
        const gap = (now - last) / 1000, dt = clamp(gap, 0, 0.05);
        last = now;
        if (!calm) time += dt;
        idle += dt;
        if (goal !== null) {
            const turn = Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw));
            yaw += turn * (calm ? 1 : Math.min(1, dt * 5));
            if (Math.abs(turn) < 0.004) goal = null;
        } else if (!drag) {
            yaw += speed * dt;
            speed *= Math.exp(-dt * 2.6);
            if (idle > IDLE) yaw += SPIN * dt * Math.min(1, (idle - IDLE) / 1.5);
        }
        // Zəif cihaz: kadrlar ləngiyirsə dəqiqlik bir pillə azaldılır.
        slow = gap > 0.045 && gap < 0.5 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 40 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); renderer.setPixelRatio(ratio); slow = 0; resize(); }
        draw();
        if (!calm || goal !== null || Math.abs(speed) > 0.01) wake();
    }
    function wake() {
        if (raf || dead || !seen || document.hidden) return;
        last = window.performance.now();
        raf = window.requestAnimationFrame(frame);
    }

    // ── barmaq və siçan ─────────────────────────────────────────────────────
    const fingers = new Map(), ray = new THREE.Raycaster();
    let drag = null, pinch = 0;
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    function down(event) {
        fingers.set(event.pointerId, {x: event.clientX, y: event.clientY});
        box.setPointerCapture && box.setPointerCapture(event.pointerId);
        if (fingers.size === 2) { pinch = spread(); drag = null; return; }
        drag = {x: event.clientX, y: event.clientY, moved: 0, at: event.timeStamp};
        goal = null; speed = 0; idle = 0;
    }
    function move(event) {
        if (!fingers.has(event.pointerId)) return;
        fingers.set(event.pointerId, {x: event.clientX, y: event.clientY});
        if (fingers.size === 2) { const next = spread(); api.zoom(next / (pinch || next)); pinch = next; return; }
        if (!drag) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y, dt = Math.max(8, event.timeStamp - drag.at) / 1000, k = 4.6 / Math.max(320, box.clientWidth);
        drag = {x: event.clientX, y: event.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy), at: event.timeStamp};
        if (drag.moved < 6) return;
        yaw -= dx * k;
        pitch = clamp(pitch + dy * k * 0.5, -0.05, 0.6);
        speed = calm ? 0 : clamp((-dx * k) / dt, -5, 5);
        idle = 0;
        wake();
    }
    function up(event) {
        fingers.delete(event.pointerId);
        const done = drag;
        drag = null; pinch = 0; idle = calm ? -1e9 : 0;
        if (!done || event.type !== "pointerup" || done.moved >= 6) return;
        speed = 0;
        const r = canvas.getBoundingClientRect();
        aim();
        camera.updateMatrixWorld();
        ray.setFromCamera(new THREE.Vector2(((event.clientX - r.left) / r.width) * 2 - 1, 1 - ((event.clientY - r.top) / r.height) * 2), camera);
        if (onPick) onPick(hit(shape, ray.ray.origin, ray.ray.direction));
    }
    function wheel(event) {
        // Səhifəni sürüşdürməyə mane olmur: yalnız Ctrl / çimdikləmə ilə və ya artıq yaxınlaşdırılıbsa.
        if (!event.ctrlKey && !event.metaKey && zoom <= 1.001 && event.deltaY > 0) return;
        event.preventDefault();
        api.zoom(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016)));
    }
    const events = {pointerdown: down, pointermove: move, pointerup: up, pointercancel: up};
    for (const name of Object.keys(events)) box.addEventListener(name, events[name]);
    box.addEventListener("wheel", wheel, {passive: false});
    document.addEventListener("visibilitychange", wake);
    const sizes = new ResizeObserver(resize), sight = new IntersectionObserver(entries => { seen = entries[entries.length - 1].isIntersecting; wake(); });
    sizes.observe(box);
    sight.observe(box);

    /** Seçim düymələrindəki şəkillər: əsl 3D oyuncaq kiçik kətana köçürülür. */
    function icons(nodes, color) {
        const size = 128, target = new THREE.WebGLRenderTarget(size, size, {samples: 4, colorSpace: THREE.SRGBColorSpace}), studio = new THREE.Scene(), eye = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
        studio.environment = env.texture;
        studio.add(new THREE.HemisphereLight("#ffffff", "#8a7a6a", 1.6));
        const lamp = new THREE.DirectionalLight("#fff0d8", 2.4);
        lamp.position.set(2, 3, 4);
        studio.add(lamp);
        eye.position.set(0.6, -0.75, 6.4);
        eye.lookAt(0, -1.2, 0);
        const pixels = new Uint8Array(size * size * 4), sheet = document.createElement("canvas");
        sheet.width = sheet.height = size;
        for (const node of nodes) {
            const toy = toys.kindMesh(Number(node.dataset.kindIcon), color), ctx = node.getContext("2d"), paper = sheet.getContext("2d"), image = paper.createImageData(size, size);
            toy.rotation.y = 0.35;
            studio.add(toy);
            renderer.setRenderTarget(target);
            renderer.setClearColor(0x000000, 0);
            renderer.clear();
            renderer.render(studio, eye);
            renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
            for (let row = 0; row < size; row++) image.data.set(pixels.subarray((size - 1 - row) * size * 4, (size - row) * size * 4), row * size * 4);
            // Hədəfə tonlama tətbiq olunmur — burada sadə sRGB çevrilməsi edilir.
            for (let i = 0; i < image.data.length; i++) if (i % 4 !== 3) image.data[i] = Math.round(255 * Math.pow(image.data[i] / 255, 1 / 2.2));
            paper.putImageData(image, 0, 0);
            node.width = node.height = size;
            ctx.clearRect(0, 0, size, size);
            ctx.drawImage(sheet, 0, 0);
            toys.drop(toy);
        }
        renderer.setRenderTarget(null);
        target.dispose();
        wake();
    }
    function destroy() {
        if (dead) return;
        dead = true;
        window.cancelAnimationFrame(raf);
        sizes.disconnect();
        sight.disconnect();
        for (const name of Object.keys(events)) box.removeEventListener(name, events[name]);
        box.removeEventListener("wheel", wheel);
        document.removeEventListener("visibilitychange", wake);
        toys.setItems([], null);
        toys.setOwn(null);
        trash.forEach(x => x.dispose && x.dispose());
        renderer.dispose();
        canvas.remove();
    }
    const api = {
        setItems(items, skip) { toys.setItems(items, skip); wake(); },
        setOwn(spot) { toys.setOwn(spot); wake(); },
        setStar(on) { world.star.set(on); wake(); },
        /** Kameranı yolkanın həmin tərəfinə döndərir. */
        focus(x) { goal = shape.angle(x); speed = 0; idle = calm ? -1e9 : -4; wake(); },
        turn(step) { goal = (goal === null ? yaw : goal) + step; idle = calm ? -1e9 : 0; wake(); },
        zoom(times) { zoom = clamp(zoom * times, 1, 2.6); idle = calm ? -1e9 : 0; wake(); },
        icons, destroy, canvas,
    };
    resize();
    draw();
    return api;
}
