// «Yer və kosmos» üçün kiçik three.js mühərriki (moonphase, seasons): WebGL kətanı + 2D örtük kətanı,
// öz rAF dövrü (ctx.time.paused/scale), orbit kamerası (sürüklə, təkər, iki barmaq, klaviatura oxları),
// ray-cast sürükləmə üçün "handler" zənciri, Yer/Ay/atmosfer şeyderləri, ulduzlu səma, tam dispose.
// Kit-də three.js üçün belə köməkçi yoxdur — ona görə burada lokal yazılıb (kontrakt: addon yoxdur).
import {earthCanvases, cloudCanvas, moonCanvas, glowCanvas, dotCanvas, skyCanvas} from "./astro_textures.js";

const TAU = Math.PI * 2;

export function createSpace(ctx, {label, fov = 40, theta = 0.6, phi = 1.0, radius = 30, minR = 4, maxR = 120, onFrame}) {
    const {THREE} = ctx;
    const host = ctx.viewport;
    const canvas = document.createElement("canvas");
    canvas.className = "sr-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", label);
    canvas._labW = 1200; canvas._labH = 720;          // test qurğusu məntiqi koordinatlar üçün oxuyur
    const over = document.createElement("canvas");
    over.className = "sr-canvas";
    over.setAttribute("aria-hidden", "true");
    over.style.pointerEvents = "none";
    host.prepend(canvas);
    canvas.after(over);
    const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: "high-performance"});
    renderer.autoClear = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const g2 = over.getContext("2d");
    const size = {w: 1, h: 1, k: 1, LW: 1200, LH: 720, dpr: 1};
    const camera = new THREE.PerspectiveCamera(fov, 5 / 3, 0.05, 3000);
    const orbit = {
        theta, phi, radius, target: new THREE.Vector3(), enabled: true, minR, maxR,
        goal: {theta, phi, radius, target: new THREE.Vector3()},
    };
    const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    function resize() {
        const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        over.width = Math.round(w * dpr); over.height = Math.round(h * dpr);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        const k = Math.min(w / 1200, h / 720);
        Object.assign(size, {w, h, dpr, k, LW: w / k, LH: h / k});
    }
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    // ── göstərici (pointer) ─────────────────────────────────────────────
    const handlers = [];
    const pointers = new Map();
    let gesture = null, pinch = null;
    const toP = e => { const r = canvas.getBoundingClientRect(); return {x: (e.clientX - r.left) / size.k, y: (e.clientY - r.top) / size.k}; };
    function orbitGesture(p0) {
        let last = p0;
        return {
            move(p) {
                const dx = p.x - last.x, dy = p.y - last.y; last = p;
                orbit.goal.theta -= dx * 0.007;
                orbit.goal.phi = Math.min(Math.PI - 0.04, Math.max(0.04, orbit.goal.phi - dy * 0.006));
                api.onOrbit?.();
            },
        };
    }
    function onDown(e) {
        canvas.focus({preventScroll: true});
        pointers.set(e.pointerId, toP(e));
        canvas.setPointerCapture(e.pointerId);
        if (pointers.size === 2) {
            gesture?.cancel?.(); gesture = null;
            const [a, b] = [...pointers.values()];
            pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), r: orbit.goal.radius};
            return;
        }
        const p = toP(e);
        gesture = null;
        for (const h of handlers) { const gs = h.down?.(p, e); if (gs) { gesture = gs; break; } }
        if (!gesture) gesture = orbitGesture(p);
        canvas.dataset.grabbing = "";
        e.preventDefault();
    }
    function onMove(e) {
        const p = toP(e);
        if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
        if (pinch && pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            orbit.goal.radius = Math.min(orbit.maxR, Math.max(orbit.minR, pinch.r * pinch.d / Math.max(10, d)));
            return;
        }
        if (gesture) { gesture.move?.(p); return; }
        let cur = null;
        for (const h of handlers) { cur = h.hover?.(p) || null; if (cur) break; }
        canvas.style.cursor = cur || "grab";
    }
    function onUp(e) {
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinch = null;
        if (gesture && pointers.size === 0) { const gs = gesture; gesture = null; gs.up?.(toP(e)); }
        if (!pointers.size) delete canvas.dataset.grabbing;
    }
    function onWheel(e) {
        e.preventDefault();
        const p = toP(e);
        for (const h of handlers) if (h.wheel?.(p, e.deltaY)) return;
        orbit.goal.radius = Math.min(orbit.maxR, Math.max(orbit.minR, orbit.goal.radius * Math.exp(e.deltaY * 0.0012)));
        api.onOrbit?.();
    }
    function onKey(e) {
        if (api.onKey?.(e)) { e.preventDefault(); return; }
        const k = e.key;
        if (k === "ArrowLeft") orbit.goal.theta += 0.12;
        else if (k === "ArrowRight") orbit.goal.theta -= 0.12;
        else if (k === "ArrowUp") orbit.goal.phi = Math.max(0.04, orbit.goal.phi - 0.1);
        else if (k === "ArrowDown") orbit.goal.phi = Math.min(Math.PI - 0.04, orbit.goal.phi + 0.1);
        else if (k === "+" || k === "=") orbit.goal.radius = Math.max(orbit.minR, orbit.goal.radius * 0.88);
        else if (k === "-" || k === "_") orbit.goal.radius = Math.min(orbit.maxR, orbit.goal.radius * 1.13);
        else return;
        e.preventDefault();
        api.onOrbit?.();
    }
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, {passive: false});
    canvas.addEventListener("keydown", onKey);
    canvas.addEventListener("contextmenu", e => e.preventDefault());

    // ── kamera ──────────────────────────────────────────────────────────
    function updateOrbit(realDt, instant = false) {
        if (!orbit.enabled) return;
        const f = instant ? 1 : 1 - Math.exp(-realDt * 9);
        let dth = orbit.goal.theta - orbit.theta;
        orbit.theta += dth * f;
        orbit.phi += (orbit.goal.phi - orbit.phi) * f;
        orbit.radius += (orbit.goal.radius - orbit.radius) * f;
        orbit.target.lerp(orbit.goal.target, f);
        const sp = Math.sin(orbit.phi);
        camera.position.set(
            orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta),
            orbit.target.y + orbit.radius * Math.cos(orbit.phi),
            orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta));
        camera.up.set(0, 1, 0);
        camera.lookAt(orbit.target);
    }
    function setView({theta: t, phi: p, radius: r, target}, instant = false) {
        if (t != null) {
            // ən qısa yolla dön
            let d = ((t - orbit.goal.theta) % TAU + TAU * 1.5) % TAU - TAU / 2;
            orbit.goal.theta += d;
        }
        if (p != null) orbit.goal.phi = p;
        if (r != null) orbit.goal.radius = r;
        if (target) orbit.goal.target.copy(target);
        if (instant) updateOrbit(0, true);
    }

    // ── dövr ────────────────────────────────────────────────────────────
    let raf = 0, last = performance.now(), alive = true;
    function frame(now) {
        if (!alive) return;
        raf = requestAnimationFrame(frame);
        const realDt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (!canvas.isConnected || document.hidden) return;
        const dt = ctx.time.paused ? 0 : realDt * ctx.time.scale;
        updateOrbit(realDt);
        onFrame(dt, realDt);
    }
    raf = requestAnimationFrame(frame);

    // rect — məntiqi koordinatlarda {x,y,w,h} (null → bütün səhnə)
    function rayFrom(p, cam = camera, rect = null) {
        const r = rect || {x: 0, y: 0, w: size.LW, h: size.LH};
        ndc.set(((p.x - r.x) / r.w) * 2 - 1, -(((p.y - r.y) / r.h) * 2 - 1));
        raycaster.setFromCamera(ndc, cam);
        return raycaster;
    }
    function project(v, cam = camera, rect = null) {
        const r = rect || {x: 0, y: 0, w: size.LW, h: size.LH};
        tmpV.copy(v).project(cam);
        tmpV2.copy(v).applyMatrix4(cam.matrixWorldInverse);
        return {x: r.x + (tmpV.x + 1) / 2 * r.w, y: r.y + (1 - tmpV.y) / 2 * r.h, front: tmpV2.z < 0};
    }
    function renderView(scene, cam, rect, clear) {
        const {w, h, k} = size;
        if (!rect) {
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, w, h);
            renderer.setClearColor(clear ?? 0x000000, 1);
            renderer.clear();
            renderer.render(scene, cam);
            return;
        }
        const x = rect.x * k, y = h - (rect.y + rect.h) * k, rw = rect.w * k, rh = rect.h * k;
        renderer.setViewport(x, y, rw, rh);
        renderer.setScissor(x, y, rw, rh);
        renderer.setScissorTest(true);
        renderer.setClearColor(clear ?? 0x000000, 1);
        renderer.clear();
        renderer.render(scene, cam);
        renderer.setScissorTest(false);
    }
    function beginOverlay() {
        const {dpr, k} = size;
        g2.setTransform(1, 0, 0, 1, 0, 0);
        g2.clearRect(0, 0, over.width, over.height);
        g2.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
        return g2;
    }
    const scenes = [];
    function destroy() {
        alive = false;
        cancelAnimationFrame(raf);
        ro.disconnect();
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointercancel", onUp);
        canvas.removeEventListener("wheel", onWheel);
        canvas.removeEventListener("keydown", onKey);
        const seen = new Set();
        const kill = m => {
            if (!m || seen.has(m)) return; seen.add(m);
            for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
            if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value?.isTexture) u.value.dispose();
            m.dispose();
        };
        for (const s of scenes) s.traverse(o => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(kill); });
        renderer.dispose();
        canvas.remove(); over.remove();
    }
    const api = {
        THREE, renderer, camera, orbit, size, canvas, handlers, rayFrom, project, renderView, beginOverlay, setView, destroy,
        newScene() { const s = new THREE.Scene(); scenes.push(s); return s; },
        onOrbit: null, onKey: null,
    };
    return api;
}

// ── materiallar və obyektlər ──────────────────────────────────────────────
const VERT = `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
gl_Position = projectionMatrix * viewMatrix * w; }`;

function tex(THREE, cnv, srgb = true) {
    const t = new THREE.CanvasTexture(cnv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
}

/** Yer: gündüz xəritəsi, gecə işıqları, okean parıltısı, alaqaranlıq, terminator xətti, Ay kölgəsi (tutulma). */
export function makeEarth(THREE, {radius = 1, sunDir, segments = 96}) {
    const {day, aux} = earthCanvases();
    const uniforms = {
        dayMap: {value: tex(THREE, day)}, auxMap: {value: tex(THREE, aux, false)}, sunDir,
        terminator: {value: 0}, moonShadow: {value: new THREE.Vector4(1, 0, 0, 0)},
    };
    const mat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT,
        fragmentShader: `uniform sampler2D dayMap; uniform sampler2D auxMap; uniform vec3 sunDir; uniform float terminator; uniform vec4 moonShadow;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vec3 n = normalize(vN); vec3 day = texture2D(dayMap, vUv).rgb; vec3 aux = texture2D(auxMap, vUv).rgb;
  float ndl = dot(n, sunDir); vec3 v = normalize(cameraPosition - vW);
  float dayK = smoothstep(-0.12, 0.16, ndl);
  vec3 hv = normalize(sunDir + v);
  float spec = pow(max(dot(n, hv), 0.0), 70.0) * aux.g * 0.55 * smoothstep(0.0, 0.1, ndl);
  vec3 lit = day * (0.05 + 1.1 * max(ndl, 0.0)) + spec * vec3(1.0, 0.94, 0.82);
  float tw = smoothstep(-0.06, 0.06, ndl) * (1.0 - smoothstep(0.06, 0.28, ndl));
  lit = mix(lit, lit * vec3(1.25, 0.82, 0.62), tw * 0.6);
  vec3 night = vec3(1.0, 0.76, 0.42) * aux.r * 1.15 + day * 0.035;
  vec3 col = mix(night, lit, dayK);
  float fr = pow(1.0 - max(dot(n, v), 0.0), 2.6);
  col += vec3(0.32, 0.58, 1.0) * fr * 0.7 * smoothstep(-0.25, 0.45, ndl);
  if (moonShadow.w > 0.0) {
    float ang = acos(clamp(dot(n, moonShadow.xyz), -1.0, 1.0));
    col *= 1.0 - 0.88 * smoothstep(moonShadow.w * 2.2, moonShadow.w * 0.5, ang);
  }
  if (terminator > 0.0) { float w = fwidth(ndl) * 1.6; col = mix(col, vec3(1.0, 0.62, 0.2), terminator * (1.0 - smoothstep(0.0, w, abs(ndl)))); }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, segments, segments / 2), mat);
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.012, 64, 32), litMaterial(THREE, {map: tex(THREE, cloudCanvas()), sunDir, transparent: true, ambient: 0.003}));
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.075, 64, 32), new THREE.ShaderMaterial({
        uniforms: {sunDir}, vertexShader: VERT, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        fragmentShader: `uniform vec3 sunDir; varying vec3 vN; varying vec3 vW;
void main(){ vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vW);
  float d = clamp(-dot(n, v) / 0.37, 0.0, 1.0);
  float i = pow(d, 2.2) * 1.35;
  float lit = smoothstep(-0.35, 0.55, dot(n, sunDir));
  gl_FragColor = vec4(vec3(0.3, 0.6, 1.0) * i * (0.06 + lit), 1.0);
  #include <colorspace_fragment>
}`,
    }));
    return {mesh, clouds, atmo, uniforms};
}

/** Sadə Lambert işıqlanması (işıq istiqaməti ümumi uniform-dan) — Ay, buludlar üçün. */
export function litMaterial(THREE, {map, sunDir, transparent = false, ambient = 0.025, tint}) {
    return new THREE.ShaderMaterial({
        uniforms: {map: {value: map}, sunDir, ambient: {value: ambient}, tint: tint || {value: new THREE.Color(1, 1, 1)}, alphaDark: {value: 0}},
        vertexShader: VERT, transparent, depthWrite: !transparent,
        fragmentShader: `uniform sampler2D map; uniform vec3 sunDir; uniform float ambient; uniform vec3 tint; uniform float alphaDark; varying vec2 vUv; varying vec3 vN;
void main(){ vec4 t = texture2D(map, vUv); float ndl = dot(normalize(vN), sunDir);
  float l = max(ndl, 0.0); l = l * (1.15 - 0.15 * l);
  float a = mix(t.a, t.a * clamp(l * 4.0, 0.0, 1.0), alphaDark);
  gl_FragColor = vec4(t.rgb * (l * tint + ambient), a);
  #include <colorspace_fragment>
}`,
    });
}

export function makeMoon(THREE, {radius, sunDir}) {
    const tint = {value: new THREE.Color(1, 1, 1)}, ambient = 0.028;
    const mat = litMaterial(THREE, {map: tex(THREE, moonCanvas()), sunDir, ambient, tint});
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 32), mat);
    return {mesh, tint, material: mat};
}

export function makeSun(THREE, {radius, color = 0xfff1c9}) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), new THREE.MeshBasicMaterial({color}));
    const glowTex = tex(THREE, glowCanvas());
    const big = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex, color: 0xffd27a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9}));
    big.scale.setScalar(radius * 9);
    const small = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
    small.scale.setScalar(radius * 3.4);
    group.add(core, big, small);
    return {group, core, big, small};
}

/** Ulduzlar (iki təbəqə nöqtə) + Süd Yolu fonu. */
export function makeSky(THREE, {radius = 900, count = 2600, seed = 3} = {}) {
    const group = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.05, 48, 24), new THREE.MeshBasicMaterial({map: tex(THREE, skyCanvas()), side: THREE.BackSide, depthWrite: false}));
    group.add(bg);
    let s = seed;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const dot = tex(THREE, dotCanvas());
    const palette = [[0.75, 0.82, 1], [1, 1, 1], [1, 0.95, 0.85], [1, 0.85, 0.65], [1, 0.75, 0.6]];
    [[count, 1.6, 0.85], [Math.round(count / 7), 3.0, 1]].forEach(([n, sz, op]) => {
        const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
            pos.set([radius * r * Math.cos(a), radius * u, radius * r * Math.sin(a)], i * 3);
            const c = palette[Math.floor(rnd() * palette.length)], b = 0.45 + rnd() * 0.55;
            col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
        group.add(new THREE.Points(geo, new THREE.PointsMaterial({size: sz, sizeAttenuation: false, vertexColors: true, map: dot, transparent: true, opacity: op, depthWrite: false})));
    });
    return group;
}

/** Ümumi xətt köməkçisi: nöqtələr massivindən (Vector3) Line / LineLoop. */
export function makeLine(THREE, points, {color = 0xffffff, opacity = 1, loop = false, dashed = false, depthTest = true} = {}) {
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = dashed
        ? new THREE.LineDashedMaterial({color, transparent: true, opacity, dashSize: 0.5, gapSize: 0.35, depthTest, depthWrite: false})
        : new THREE.LineBasicMaterial({color, transparent: opacity < 1, opacity, depthTest, depthWrite: false});
    const line = new (loop ? THREE.LineLoop : THREE.Line)(geo, mat);
    if (dashed) line.computeLineDistances();
    return line;
}

/** 2D köməkçilər: dəyirmi düzbucaqlı və mətn. */
export function rrect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
export function text(g, s, x, y, {size = 13, weight = 700, color = "#e2e8f0", align = "left", shadow = true} = {}) {
    g.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    g.textAlign = align; g.textBaseline = "middle";
    if (shadow) { g.fillStyle = "rgba(0,0,0,.65)"; g.fillText(s, x + 1, y + 1); }
    g.fillStyle = color; g.fillText(s, x, y);
}
