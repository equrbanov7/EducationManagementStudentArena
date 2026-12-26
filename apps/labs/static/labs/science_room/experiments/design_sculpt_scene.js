// Heykəl düzəltmə · three.js səhnəsi: işıq, kölgə, postament və lövhə, fırlanan masa, nümunə silueti, kütlə mərkəzi, fırça halqası.
// Kadr yalnız dəyişiklik olanda çəkilir (dövrü design_sculpt.js idarə edir); buferə yalnız dəyişmiş təpə blokları gedir.
import {createLook, studioEnv} from "./design_sculpt_look.js";
import {topo} from "./design_sculpt_mesh.js";
const FOV = 30, LOW = 0.72;                                  // postamentin hündürlüyü (vahid)

export function createScene(ctx, {phone}) {
    const {THREE} = ctx, host = ctx.viewport, el = (label) => { const c = document.createElement("canvas"); c.className = "sr-canvas"; if (label) { c.tabIndex = 0; c.setAttribute("role", "application"); c.setAttribute("aria-label", label); } else { c.setAttribute("aria-hidden", "true"); c.style.pointerEvents = "none"; } return c; };
    const canvas = el("Heykəl düzəltmə: formanı fırça ilə yonun, oxlarla döndərin, 1–6 alətlər, Enter — mərkəzdə bir toxunuş"), over = el(); host.prepend(canvas); canvas.after(over);
    // Bufer saxlanılır: dövr dayananda da PNG ixracı boş çıxmır.
    const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance"});
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 60), trash = [], keep = x => { trash.push(x); return x; };
    let env = studioEnv(THREE, renderer); scene.environment = env.texture; scene.environmentIntensity = 0.5;
    const texture = (w, h, paint) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"), t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const draw = f => { if (g) f(g, w, h); t.needsUpdate = true; }; draw(paint); return {t, draw}; };
    // fon: divarda yumşaq işıq ləkəsi
    scene.background = texture(256, 256, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, "#d9d0c0"); a.addColorStop(0.72, "#efe7d8"); a.addColorStop(0.76, "#cfc3af"); a.addColorStop(1, "#b9ab95"); g.fillStyle = a; g.fillRect(0, 0, w, h); const b = g.createRadialGradient(w * 0.45, h * 0.38, 4, w * 0.45, h * 0.38, w * 0.6); b.addColorStop(0, "rgba(255,252,244,.85)"); b.addColorStop(1, "rgba(255,252,244,0)"); g.fillStyle = b; g.fillRect(0, 0, w, h); }).t;

    const sun = new THREE.DirectionalLight("#fff1dc", 3.1); sun.castShadow = true; sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, {left: -2.6, right: 2.6, top: 2.9, bottom: -2.4, near: 1, far: 14}); sun.shadow.normalBias = 0.025; sun.shadow.bias = -0.0004; sun.shadow.radius = 5; sun.target.position.set(0, 1, 0); scene.add(sun, sun.target);
    const mesh3 = (geo, mat, x, y, z, {cast = true, receive = true} = {}) => { const m = new THREE.Mesh(keep(geo), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive; scene.add(m); return m; };
    const floor = mesh3(new THREE.CircleGeometry(9, 48), keep(new THREE.ShadowMaterial({opacity: 0.34})), 0, -LOW - 0.12, 0, {cast: false}); floor.rotation.x = -Math.PI / 2;
    const blob = mesh3(new THREE.PlaneGeometry(6.4, 6.4), keep(new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, map: texture(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 10, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(50,38,26,.7)"); r.addColorStop(0.5, "rgba(50,38,26,.42)"); r.addColorStop(1, "rgba(50,38,26,0)"); g.clearRect(0, 0, w, w); g.fillStyle = r; g.fillRect(0, 0, w, w); }).t})), 0, -LOW - 0.115, 0, {cast: false, receive: false}); blob.rotation.x = -Math.PI / 2;
    // postament: tünd daş, üstündə fırlanan masa
    const speck = texture(256, 256, (g, w) => { g.fillStyle = "#5b5f66"; g.fillRect(0, 0, w, w); let s = 7; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; for (let i = 0; i < 5200; i++) { g.fillStyle = ["#4a4e55", "#6d7279", "#80858b", "#3b3f45"][(r() * 4) | 0]; g.globalAlpha = 0.5; g.fillRect(r() * w, r() * w, 1 + r() * 2, 1 + r() * 2); } g.globalAlpha = 1; }).t;
    const stone = keep(new THREE.MeshStandardMaterial({map: speck, roughness: 0.42, metalness: 0}));
    mesh3(new THREE.BoxGeometry(2.66, 0.1, 2.66), stone, 0, -0.11, 0); mesh3(new THREE.BoxGeometry(2.48, 0.46, 2.48), stone, 0, -0.39, 0); mesh3(new THREE.BoxGeometry(2.78, 0.2, 2.78), stone, 0, -LOW - 0.02, 0);
    const discMat = keep(new THREE.MeshStandardMaterial({color: "#46382f", roughness: 0.55, metalness: 0})), disc = mesh3(new THREE.CylinderGeometry(1.24, 1.28, 0.06, 72), discMat, 0, -0.031, 0);
    const mark = new THREE.Mesh(keep(new THREE.BoxGeometry(0.34, 0.012, 0.05)), keep(new THREE.MeshStandardMaterial({color: "#d9b36a", roughness: 0.35, metalness: 0.9}))); mark.position.set(1.02, 0.031, 0); disc.add(mark);
    // lövhə
    const plate = texture(1024, 256, () => {}), plateMat = keep(new THREE.MeshStandardMaterial({map: plate.t, roughness: 0.36, metalness: 0.55}));
    mesh3(new THREE.BoxGeometry(1.52, 0.36, 0.03), [stone, stone, stone, stone, plateMat, stone], 0, -0.385, 1.25);
    function title(name, sub) {
        plate.draw((g, w, h) => {
            const a = g.createLinearGradient(0, 0, w, h); a.addColorStop(0, "#e2c078"); a.addColorStop(0.5, "#f3dca4"); a.addColorStop(1, "#c79d53"); g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = "#7a5a26"; g.lineWidth = 6; g.strokeRect(16, 16, w - 32, h - 32);
            g.fillStyle = "#3a2810"; g.textAlign = "center"; g.textBaseline = "middle"; let s = 104; const f = () => { g.font = `700 ${s}px Georgia, "Times New Roman", serif`; }; f(); while (s > 40 && g.measureText(name).width > w - 90) { s -= 4; f(); }
            g.fillText(name, w / 2, h * 0.42); g.font = `600 46px Georgia, "Times New Roman", serif`; g.fillText(sub, w / 2, h * 0.77);
        });
    }

    const look = createLook(THREE, {phone}), clay = new THREE.Mesh(new THREE.BufferGeometry(), look.material); clay.castShadow = clay.receiveShadow = true; clay.frustumCulled = false; scene.add(clay);
    let attrs = null, S = null;
    function setClay(s) {
        S = s; clay.geometry.dispose(); const g = new THREE.BufferGeometry(), a = (x, n) => { const b = new THREE.BufferAttribute(x, n); b.setUsage(THREE.DynamicDrawUsage); return b; };
        attrs = [a(S.pos, 3), a(S.nor, 3), a(S.cav, 1)]; g.setAttribute("position", attrs[0]); g.setAttribute("normal", attrs[1]); g.setAttribute("aCav", attrs[2]); g.setIndex(new THREE.BufferAttribute(S.T.faces, 1)); clay.geometry = g; S.dirty.fill(0); renderer.shadowMap.needsUpdate = true;
    }
    /** Dəyişmiş 256-lıq bloklar ardıcıl aralıqlara yığılıb yüklənir. */
    function upload() {
        const d = S.dirty; let from = -1, any = false;
        for (let i = 0; i <= d.length; i++) {
            if (i < d.length && d[i]) { if (from < 0) from = i; continue; } if (from < 0) continue;
            const a = from * 256, n = Math.min(S.n, i * 256) - a; for (const b of attrs) b.addUpdateRange(a * b.itemSize, n * b.itemSize); from = -1; any = true;
        }
        if (any) { attrs.forEach(b => { b.needsUpdate = true; }); d.fill(0); renderer.shadowMap.needsUpdate = true; }
    }
    // nümunə silueti
    const ghost = new THREE.Mesh(new THREE.BufferGeometry(), look.ghost); ghost.visible = false; ghost.frustumCulled = false; ghost.renderOrder = 5; scene.add(ghost);
    function setTarget(t) { ghost.geometry.dispose(); ghost.geometry = new THREE.BufferGeometry(); ghost.visible = !!t; if (!t) return; ghost.geometry.setAttribute("position", new THREE.BufferAttribute(t.pos, 3)); ghost.geometry.setAttribute("normal", new THREE.BufferAttribute(t.nor, 3)); ghost.geometry.setIndex(new THREE.BufferAttribute(topo(t.level).faces, 1)); }
    // kütlə mərkəzi, şaqul xətti, dayaq sahəsi
    const help = new THREE.Group(), lineMat = keep(new THREE.LineBasicMaterial({color: "#1d9a6c", depthTest: false, transparent: true})), dotMat = keep(new THREE.MeshBasicMaterial({color: "#1d9a6c", depthTest: false, transparent: true}));
    const dot = new THREE.Mesh(keep(new THREE.SphereGeometry(0.06, 20, 14)), dotMat), foot = new THREE.Mesh(dot.geometry, dotMat), plumb = new THREE.Line(new THREE.BufferGeometry(), lineMat), loop = new THREE.LineLoop(new THREE.BufferGeometry(), lineMat); foot.scale.set(0.8, 0.25, 0.8);
    for (const o of [dot, foot, plumb, loop]) { o.renderOrder = 8; o.frustumCulled = false; help.add(o); } help.visible = false; scene.add(help);
    function guides(on, m) {
        help.visible = on; if (!on || !m) return; const c = m.tip >= 12 ? "#16835a" : m.tip >= 5 ? "#c98a12" : "#d0342c"; lineMat.color.set(c); dotMat.color.set(c);
        const [x, y, z] = m.com; dot.position.set(x, y, z); foot.position.set(x, 0.005, z); plumb.geometry.dispose(); loop.geometry.dispose();
        plumb.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y, z), new THREE.Vector3(x, 0, z)]); loop.geometry = new THREE.BufferGeometry().setFromPoints(m.base.map(p => new THREE.Vector3(p[0], 0.006, p[1])));
    }
    // fırça halqaları (əsl və güzgü)
    const circle = keep(new THREE.BufferGeometry().setFromPoints(Array.from({length: 56}, (_, i) => new THREE.Vector3(Math.cos(i / 56 * 6.2832), Math.sin(i / 56 * 6.2832), 0)))), ringMat = keep(new THREE.LineBasicMaterial({color: "#c2452d", depthTest: false, transparent: true}));
    const rings = [0, 1].map(() => { const r = new THREE.LineLoop(circle, ringMat); r.visible = false; r.renderOrder = 9; r.frustumCulled = false; scene.add(r); return r; }), Z = new THREE.Vector3(0, 0, 1), V = new THREE.Vector3();
    function cursor(hit, R, mirror) { rings.forEach((r, i) => { r.visible = !!hit && (!i || mirror); if (!r.visible) return; const s = i ? -1 : 1; V.set(hit.n[0] * s, hit.n[1], hit.n[2]); r.quaternion.setFromUnitVectors(Z, V); r.position.set(hit.p[0] * s, hit.p[1], hit.p[2]).addScaledVector(V, 0.012); r.scale.setScalar(R); }); }
    /** Çarxda: fırçanın hündürlüyündə üfüqi halqa. */
    function wheelRing(y, r) { rings[1].visible = false; const o = rings[0]; o.visible = true; V.set(0, 1, 0); o.quaternion.setFromUnitVectors(Z, V); o.position.set(0, y, 0); o.scale.setScalar(r); }
    // qırıntılar
    const N = 90, cp = new Float32Array(N * 3).fill(-9), cv = new Float32Array(N * 3), life = new Float32Array(N), cg = keep(new THREE.BufferGeometry()); cg.setAttribute("position", new THREE.BufferAttribute(cp, 3));
    const cm = keep(new THREE.PointsMaterial({size: 0.045, color: "#b9775c"})), crumbs = new THREE.Points(cg, cm); crumbs.frustumCulled = false; crumbs.visible = false; scene.add(crumbs); let ci = 0;
    function chip(p, n, count) { for (let k = 0; k < count; k++) { const i = ci = (ci + 1) % N; life[i] = 0.9; for (let c = 0; c < 3; c++) { cp[i * 3 + c] = p[c] + n[c] * 0.03; cv[i * 3 + c] = n[c] * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.9; } } crumbs.visible = true; }
    function crumbStep(dt) { if (!crumbs.visible) return false; let live = false; for (let i = 0; i < N; i++) { if (life[i] <= 0) continue; life[i] -= dt; live = true; cv[i * 3 + 1] -= 5 * dt; for (let c = 0; c < 3; c++) cp[i * 3 + c] += cv[i * 3 + c] * dt; if (life[i] <= 0) cp[i * 3 + 1] = -9; } cg.attributes.position.needsUpdate = true; if (!live) crumbs.visible = false; return live; }

    // kamera
    const orbit = {theta: 0.5, phi: 1.32, zoom: 1, goal: {theta: 0.5, phi: 1.32, zoom: 1}}, size = {w: 1, h: 1, dpr: 1};
    function place(aspect = size.w / size.h) {
        const t = Math.tan(FOV * Math.PI / 360), fit = Math.max((phone ? 4.5 : 3.6) / 2 / t, (phone ? 2.95 : 3.4) / 2 / t / aspect), r = (fit + 1) * orbit.zoom, s = Math.sin(orbit.phi), y = phone ? 0.94 : 0.98;
        camera.aspect = aspect; camera.updateProjectionMatrix(); camera.position.set(r * s * Math.sin(orbit.theta), y + r * Math.cos(orbit.phi), r * s * Math.cos(orbit.theta)); camera.lookAt(0, y, 0); camera.updateMatrixWorld();
    }
    /** true — kamera hələ hərəkətdədir. */
    function glide(dt) { const g = orbit.goal, k = 1 - Math.exp(-dt * 12); let far = 0; for (const n of ["theta", "phi", "zoom"]) { const d = g[n] - orbit[n]; orbit[n] += d * k; far = Math.max(far, Math.abs(d)); } if (far < 0.0015) { Object.assign(orbit, {theta: g.theta, phi: g.phi, zoom: g.zoom}); return false; } return true; }
    function turn(dx, dy) { orbit.goal.theta -= dx; orbit.goal.phi = Math.max(0.12, Math.min(1.62, orbit.goal.phi - dy)); }
    function zoom(k) { orbit.goal.zoom = Math.max(0.4, Math.min(1.5, orbit.goal.zoom * k)); }
    function resize() { size.w = Math.max(1, host.clientWidth); size.h = Math.max(1, host.clientHeight); size.dpr = Math.min(window.devicePixelRatio || 1, 2); renderer.setPixelRatio(phone ? Math.min(size.dpr, 1.75) : size.dpr); renderer.setSize(size.w, size.h, false); for (const c of [canvas, over]) { c.style.width = size.w + "px"; c.style.height = size.h + "px"; } over.width = Math.round(size.w * size.dpr); over.height = Math.round(size.h * size.dpr); }
    const ro3 = new THREE.Vector3(), rd3 = new THREE.Vector3();
    /** Ekran nöqtəsindən (CSS px) şüa: {o, d}. */
    function ray(x, y) { ro3.setFromMatrixPosition(camera.matrixWorld); rd3.set(x / size.w * 2 - 1, 1 - y / size.h * 2, 0.5).unproject(camera).sub(ro3).normalize(); return {o: ro3.toArray(), d: rd3.toArray()}; }
    function light(az, elv) { const a = az * Math.PI / 180, e = elv * Math.PI / 180; sun.position.set(Math.sin(a) * Math.cos(e) * 7, 1 + Math.sin(e) * 7, Math.cos(a) * Math.cos(e) * 7); renderer.shadowMap.needsUpdate = true; }
    function spin(a) { clay.rotation.y = disc.rotation.y = a; renderer.shadowMap.needsUpdate = true; }
    function render() { upload(); clay.updateMatrixWorld(); look.uniforms.uModel.value.copy(clay.matrixWorld); renderer.render(scene, camera); }
    /** Yalnız heykəlin təmiz kadrı (alət, siluet, köməkçi xətt yoxdur) → 2D kətan, eni ~1600 px. */
    function picture(w = 1600) {
        const aspect = Math.max(0.8, Math.min(1.7, size.w / size.h)), h = Math.round(w / aspect), hide = [ghost, help, ...rings, crumbs], was = hide.map(o => o.visible); hide.forEach(o => { o.visible = false; });
        const out = document.createElement("canvas"); out.width = w; out.height = h;
        try { renderer.setPixelRatio(1); renderer.setSize(w, h, false); place(aspect); render(); out.getContext("2d")?.drawImage(canvas, 0, 0, w, h); } finally { hide.forEach((o, i) => { o.visible = was[i]; }); resize(); place(); render(); }
        return out;
    }
    const lost = e => e.preventDefault(), back = () => { env.dispose(); env = studioEnv(THREE, renderer); scene.environment = env.texture; renderer.shadowMap.needsUpdate = true; api.onRestore?.(); };
    canvas.addEventListener("webglcontextlost", lost); canvas.addEventListener("webglcontextrestored", back);
    function destroy() {
        canvas.removeEventListener("webglcontextlost", lost); canvas.removeEventListener("webglcontextrestored", back);
        for (const o of [clay, ghost, plumb, loop]) o.geometry.dispose(); trash.forEach(x => x.dispose()); look.dispose(); env.dispose(); sun.shadow.map?.dispose(); sun.dispose(); scene.clear(); renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove(); over.remove();
    }
    const api = {canvas, over, size, orbit, camera, setClay, setTarget, guides, cursor, wheelRing, chip, crumbStep, glide, turn, zoom, place, resize, ray, light, spin, title, render, picture, destroy, skin(k) { look.set(k); cm.color.set(look.dust(k)); }};
    return api;
}
