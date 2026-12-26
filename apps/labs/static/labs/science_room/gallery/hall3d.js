// Virtual sərgi zalının üçölçülü səhnəsi. Yalnız dəyişiklik olanda çəkir (boş duranda prosessoru yormur).
// Şəkillər yaxınlaşdıqca kiçik ölçüdə yüklənir, uzaqda qalanlar yaddaşdan silinir.
import {arrange, createPath, formOf, leadFor, stand} from "./layout.js";
import {createDecor} from "./decor.js";
import {createWalker, turn} from "./motion.js";
import {buildShell} from "./shell.js";
import {butaTexture, introTexture, labelTexture, poolTexture, shadowTexture, themeOf} from "./themes.js";

const FOV = 52, PORTRAIT_FOV = 66, NEAR_LOAD = 24, FAR_DROP = 40, PARALLEL = 4, BAR = 64;   // BAR — aşağıdakı düymə zolağı, px
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** createHall(THREE, box, {hall, works, picture(work) → url | canvas, detail(work) → tam ölçülü url, onFocus, onMove, calm}) */
export function createHall(THREE, box, {hall, works, picture, detail, onFocus, onMove, onHover, calm = false}) {
    const theme = themeOf(hall.theme), dark = Boolean(theme.dark), formId = theme.form || "wave", form = {...formOf(formId), id: formId};
    const plan = arrange(works, formId, leadFor((box.clientWidth || 1) / (box.clientHeight || 1), PORTRAIT_FOV, form.half)), {spots, length, ribs, intro: introAt} = plan, path = createPath(length, formId, plan.features), HALF = form.half;
    const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: "low-power"});
    const canvas = renderer.domElement;
    canvas.className = "gx-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", `${hall.title}: virtual sərgi zalı. Yuxarı və aşağı ox — gəzmək, sol və sağ ox — dönmək. Bütün əsərlər «Siyahı» görünüşündə də var.`);
    box.append(canvas);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 90);
    scene.background = new THREE.Color(theme.fog);
    scene.fog = new THREE.Fog(theme.fog, 16, 52);
    scene.add(new THREE.HemisphereLight("#ffffff", "#8d8577", 2.4));
    const sun = new THREE.DirectionalLight("#fff4e0", 1.3); sun.position.set(2, 6, 3); scene.add(sun);
    const trash = [], keep = x => { trash.push(x); return x; };
    const tex = (source, repeat) => {
        const t = keep(new THREE.CanvasTexture(source));
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
    };
    const basic = options => keep(new THREE.MeshBasicMaterial(options));
    const lambert = options => keep(new THREE.MeshLambertMaterial(options));
    const room = new THREE.Group(), art = new THREE.Group();
    scene.add(room, art);

    const {solids, floor} = buildShell(THREE, {hall, theme, form, path, length, ribs, room, tex, basic, keep});
    const decor = createDecor(THREE, {hall, theme, form, path, plan, scene, room, solids, floor, tex, basic, keep, calm});
    const plane = (w, h, material, parent = room) => { const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), material); parent.add(m); return m; };
    /** Divara as: mərkəz s, hündürlük y; `out` — divardan aralıq. */
    function hang(object, s, side, y, out) {
        const p = path.onWall(s, side, out);
        object.position.set(p.x, y, p.z);
        object.rotation.y = p.ry;
    }
    const intro = plane(2.4, 2.4, basic({map: tex(introTexture(hall, theme, dark)), transparent: true}));
    hang(intro, introAt, -1, 1.95, 0.03);

    // ── əsərlər ───────────────────────────────────────────────────────────
    const poolMat = basic({map: tex(poolTexture()), color: theme.glow, transparent: true, opacity: theme.pool, depthWrite: false, side: THREE.DoubleSide, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending});
    const shadowMat = basic({map: tex(shadowTexture()), color: "#000000", transparent: true, opacity: 0.55, depthWrite: false});
    const band = theme.band || 0.045, giltMat = lambert({color: theme.gilt || theme.frame}), linerMat = lambert({color: "#4a2f12"}), frameMat = lambert({color: theme.frame}), lampMat = lambert({color: dark ? "#d8c08a" : "#3b3732"});
    const unit = keep(new THREE.BoxGeometry(1, 1, 1)), can = keep(new THREE.CylinderGeometry(0.045, 0.06, 0.2, 16));
    /** İşıq ləkəsi divarın əyrisini təkrarlayır (düz lövhə qonşu etiketin üstünə çıxardı). */
    function glow(s, side, w, h, y) {
        const g = keep(new THREE.PlaneGeometry(1, 1, 14, 1)), pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const p = path.onWall(s, side, 0.012, -pos.getX(i) * w);
            pos.setXYZ(i, p.x, y + pos.getY(i) * h, p.z);
        }
        g.computeBoundingSphere();
        art.add(new THREE.Mesh(g, poolMat));
    }
    const items = spots.map(spot => {
        const work = works[spot.index], {w, h, s, side, y, round, out = 0} = spot, sag = out || (w * w) / (round ? 8 * round.r : 140);
        const holder = new THREE.Group();
        hang(holder, s, side, y, 0.02 + sag);
        const shadow = plane((w + 0.12) * 1.36, (h + 0.12) * 1.36, shadowMat, holder); shadow.position.set(0.015, -0.06, 0.004);
        const frame = new THREE.Mesh(unit, frameMat); frame.scale.set(w + 2 * band, h + 2 * band, 0.055); frame.position.z = 0.03; holder.add(frame);
        if (theme.band) for (const [edge, front, material] of [[theme.band * 1.3, 0.0585, giltMat], [0.045, 0.0595, linerMat]]) { const m = new THREE.Mesh(unit, material); m.scale.set(w + edge, h + edge, 0.02); m.position.z = front - 0.01; holder.add(m); }
        const face = basic({color: dark ? "#8b8f96" : "#d9d3c8", transparent: work.status === "pending", opacity: work.status === "pending" ? 0.72 : 1});
        const pic = plane(w, h, face, holder); pic.position.z = 0.0605; pic.userData.index = spot.index;
        const label = plane(0.5, 0.281, basic({map: tex(labelTexture(work, theme)), transparent: true}), holder);
        label.renderOrder = 1;                                   // işıq ləkəsindən sonra çəkilir
        label.position.set(w / 2 + 0.38, Math.max(-h / 2 + 0.16, 1.05 - y), 0.012); label.userData.index = spot.index;
        if (round && !out) {                                     // salonun divarı əyridir: etiket divara yatır
            const t = label.position.x / round.r; label.position.set(round.r * Math.sin(t), label.position.y, round.r * (1 - Math.cos(t)) - sag + 0.004); label.rotation.y = -t;
        }
        const mirror = new THREE.Mesh(pic.geometry, face); mirror.scale.y = -1; hang(mirror, s, side, -y, 0.08 + sag);
        art.add(holder, mirror);
        glow(s, side, w + 2.6, h + 2.6, Math.min(y + 0.2, form.wall - (h + 2.6) / 2));
        if (formId !== "hex") {                                  // lampa: tavandan, tağlı zalda karnizdən
            const lamp = new THREE.Mesh(can, lampMat), lp = path.onWall(s, side, formId === "wave" ? 1.25 : 0.34);
            lamp.position.set(lp.x, form.wall - 0.1, lp.z); lamp.rotation.set(0, lp.ry + (side * Math.PI) / 2, side * 0.45); art.add(lamp);
        }
        return {spot, work, pic, face, state: "empty", texture: null, holder};
    });

    // ── gizli buta (axtarış oyunu): çərçivənin bir küncündə, bir hissəsi arxada qalır ──
    let charmPic = null;
    function charm(index, corner = 0) {
        charmPic?.removeFromParent();
        const item = items[index];
        if (item) {
            charmPic ??= plane(0.17, 0.2125, basic({map: tex(butaTexture()), transparent: true, alphaTest: 0.2}), item.holder);
            const {w, h} = item.spot, right = corner % 2 ? 1 : -1, up = corner > 1 ? 1 : -1;
            charmPic.position.set(right * (w / 2 + band + 0.045), up * (h / 2 - 0.13), 0.02); charmPic.rotation.z = right * -0.35;
            charmPic.renderOrder = 2; charmPic.userData.charm = index; item.holder.add(charmPic);
        }
        wake();
    }

    // ── şəkillərin yüklənməsi ─────────────────────────────────────────────
    let dead = false, loading = 0;
    const loader = new THREE.ImageLoader();
    function give(item, source) {
        const t = new THREE.Texture(source);
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
        item.texture?.dispose(); item.texture = t; item.face.map = t; item.face.color.set("#ffffff"); item.face.needsUpdate = true; item.state = "ready";
        wake();
    }
    /** Yaxından baxılan əsərin tam ölçülü şəkli (uzaqdan kiçik ölçü bəs edir). */
    function sharpen(item) {
        const source = item.sharp ? "" : detail?.(item.work);
        if (!source) return;
        item.sharp = true;
        loader.load(source, image => { if (!dead) give(item, image); }, undefined, () => { item.sharp = false; });
    }
    function stream() {
        for (const item of items) {
            const d = Math.abs(item.spot.s - now.s);
            if (item.state === "ready" && d > FAR_DROP && !(item.texture.image instanceof HTMLCanvasElement)) {
                item.texture.dispose(); item.texture = item.face.map = null; item.face.color.set(dark ? "#8b8f96" : "#d9d3c8"); item.face.needsUpdate = true; item.state = "empty"; item.sharp = false;
            }
        }
        const queue = items.filter(i => i.state === "empty" && Math.abs(i.spot.s - now.s) < NEAR_LOAD).sort((a, b) => Math.abs(a.spot.s - now.s) - Math.abs(b.spot.s - now.s));
        for (const item of queue) {
            if (loading >= PARALLEL) break;
            const source = picture(item.work);
            if (source instanceof HTMLCanvasElement) { give(item, source); continue; }
            loading += 1; item.state = "loading";
            loader.load(source, image => { loading -= 1; if (!dead) { give(item, image); stream(); } }, undefined, () => { loading -= 1; item.state = "failed"; if (!dead) stream(); });
        }
    }

    // ── hərəkət ───────────────────────────────────────────────────────────
    const walker = createWalker(path, {min: 0.9, max: length - 4.2, calm}), {now} = walker;
    const IDLE = 45000;                                          // toxunulmayan zalda bəzək bundan sonra donur, ms
    let focus = -1, inset = 0, frame = 0, last = 0, lastStream = -99, dirty = true, seen = true, rest = 0, skip = false;
    function wake() { dirty = true; rest = performance.now() + IDLE; if (!frame && !dead) { last = 0; again(); } }
    /** Növbəti kadr: kadrın içində wake() çağırılsa da, dövrə tək qalır. */
    function again() { frame ||= requestAnimationFrame(tick); }
    function tick(t) {
        frame = 0;
        if (dead) return;
        const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t;
        const moving = walker.update(dt), idle = !moving && seen && t < rest && decor.live(now.s);
        skip = !dirty && !moving && !skip;                       // duranda bəzək hər ikinci kadrda çəkilir
        if (skip) { if (idle) again(); return; }
        const v = walker.view(), fresh = dirty || moving;
        dirty = false;
        decor.update(t / 1000);
        camera.position.set(v.x, v.y, v.z);
        camera.rotation.set(v.pitch, -v.yaw, v.roll, "YXZ");
        renderer.render(scene, camera);
        if (Math.abs(now.s - lastStream) > 1.5) { lastStream = now.s; stream(); }
        if (fresh) onMove?.(now.s / length);
        if (moving || idle) again();
    }
    function size() {
        const w = Math.max(2, box.clientWidth), h = Math.max(2, box.clientHeight);
        renderer.setSize(w, h, false);
        camera.aspect = w / h; camera.fov = w < h ? PORTRAIT_FOV : FOV;
        const shiftX = w > 760 ? inset / 2 : 0, shiftY = w > 760 ? (inset ? BAR / 2 : 0) : inset / 2;
        if (inset) camera.setViewOffset(w, h, shiftX, shiftY, w, h); else camera.clearViewOffset();
        camera.updateProjectionMatrix();
        if (focus >= 0) aim(focus);
        wake();
    }
    function aim(index) {
        const item = items[index], w = box.clientWidth, h = box.clientHeight, side = w > 760;
        const usableH = side ? h - BAR : h - inset, usableW = side ? w - inset : w;
        const fov = (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * (usableH / h)) * 180) / Math.PI;
        const to = stand(item.spot, fov, usableW / usableH, HALF);
        walker.visit({s: to.s, lat: to.lat, yaw: to.yaw, y: item.spot.y});
    }
    /** Əsərin qarşısına get; `cover` — məlumat kartının örtdüyü piksel. */
    function focusOn(index, cover = 0) {
        focus = items[index] ? index : -1; inset = focus >= 0 ? cover : 0;
        size();
        if (focus >= 0) sharpen(items[focus]);
        onFocus?.(focus);
        wake();
    }
    function release() {
        if (focus < 0) return;
        focus = -1; inset = 0; walker.leave();
        size(); onFocus?.(-1);
    }
    function walk(d) { release(); walker.walk(d); wake(); }
    function look(dx, dy = 0) { release(); walker.look(dx, dy); wake(); }
    function goTo(share) { release(); walker.goTo(share * length); wake(); }

    // ── siçan / barmaq / klaviatura ───────────────────────────────────────
    const ray = new THREE.Raycaster(), at = new THREE.Vector2(), targets = items.flatMap(i => i.holder.children.filter(c => c.userData.index !== undefined));
    function pick(e) {
        const r = canvas.getBoundingClientRect();
        at.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
        ray.setFromCamera(at, camera);
        const hit = ray.intersectObjects([...(charmPic?.parent ? [charmPic] : []), ...targets, ...solids], false)[0];
        return hit ? {index: hit.object.userData.index ?? -1, charm: hit.object.userData.charm ?? -1, floor: hit.object === floor ? hit.point : null} : {index: -1, charm: -1, floor: null};
    }
    let drag = null;
    canvas.addEventListener("pointerdown", e => { if (e.button) return; drag = {x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, touch: e.pointerType === "touch", axis: "", moved: 0, t: e.timeStamp, vs: 0, vy: 0}; canvas.setPointerCapture(e.pointerId); canvas.focus({preventScroll: true}); });
    canvas.addEventListener("pointermove", e => {
        if (!drag) {
            const under = pick(e), over = under.index;
            canvas.classList.toggle("is-over", over >= 0 && over !== focus); canvas.classList.toggle("is-charm", under.charm >= 0);
            onHover?.(over !== focus ? over : -1, e);
            return;
        }
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(0.004, (e.timeStamp - drag.t) / 1000);
        drag.x = e.clientX; drag.y = e.clientY; drag.t = e.timeStamp; drag.moved += Math.abs(dx) + Math.abs(dy);
        if (drag.moved < 7) return;
        onHover?.(-1, e); canvas.classList.add("is-dragging"); walker.grab(true);
        // Barmaqla ya gedilir, ya baxılır: istiqamət hərəkətin əvvəlində seçilir, yeriyəndə baxış yana sürüşmür.
        if (drag.touch && !drag.axis) drag.axis = Math.abs(e.clientX - drag.x0) > Math.abs(e.clientY - drag.y0) ? "look" : "walk";
        const yaw = drag.axis === "walk" ? 0 : -dx * (drag.touch ? 0.0055 : 0.0038), step = drag.axis === "look" ? 0 : dy * 0.024;
        drag.vy += (yaw / dt - drag.vy) * 0.35; drag.vs += (step / dt - drag.vs) * 0.35;      // buraxanda qalan sürət
        look(yaw); walk(step);
    });
    const drop = e => {
        if (!drag) return;
        const {moved, vs, vy, t} = drag, click = moved < 7 && e.type === "pointerup", still = e.timeStamp - t > 90;
        drag = null; canvas.classList.remove("is-dragging");
        if (moved >= 7) { walker.grab(false, still ? 0 : vs, still ? 0 : vy); wake(); }
        if (!click) return;
        const hit = pick(e);
        if (hit.charm >= 0) api.onCharm(hit.charm);
        else if (hit.index >= 0) api.onPick(hit.index);
        else if (hit.floor) { release(); walker.goal.s = clamp(path.nearest(hit.floor.x, hit.floor.z), 0.9, length - 4.2); wake(); }
    };
    canvas.addEventListener("pointerup", drop);
    canvas.addEventListener("pointercancel", drop);
    canvas.addEventListener("pointerleave", e => onHover?.(-1, e));
    canvas.addEventListener("wheel", e => {
        const d = clamp(-e.deltaY, -120, 120) * 0.012, at = walker.goal.s, edge = d > 0 ? at >= length - 4.21 : at <= 0.91;
        if (edge && focus < 0) return;                           // zalın ucunda səhifə öz qaydasında sürüşür
        e.preventDefault(); walk(d);
    }, {passive: false});
    // Ox və WASD basılı saxlanır: addım yumşaq sürətlənir, buraxanda yumşaq dayanır; Shift — iti addım.
    const HOLD = {ArrowUp: ["move", 1], w: ["move", 1], ArrowDown: ["move", -1], s: ["move", -1], ArrowLeft: ["turn", -1], a: ["turn", -1], ArrowRight: ["turn", 1], d: ["turn", 1]};
    canvas.addEventListener("keydown", e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, hold = HOLD[key];
        const act = {PageUp: () => walk(5), PageDown: () => walk(-5), Home: () => goTo(0), End: () => goTo(1), Enter: () => api.onPick(ahead()), Escape: focus >= 0 ? () => api.onPick(-1) : null}[key];
        if (!act && !hold) return;
        e.preventDefault(); e.stopPropagation();
        if (act) act();
        else if (hold[0] === "turn" && focus >= 0) { if (!e.repeat) api.onStep(hold[1]); }
        else { release(); walker.held[hold[0]] = hold[1]; walker.held.run = e.shiftKey; wake(); }
    });
    canvas.addEventListener("keyup", e => { const hold = HOLD[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (hold && walker.held[hold[0]] === hold[1]) walker.held[hold[0]] = 0; if (e.key === "Shift") walker.held.run = false; });
    canvas.addEventListener("blur", () => walker.stop());
    /** Baxış istiqamətində ən yaxın əsər (Enter üçün). */
    function ahead() {
        let best = -1, score = Infinity;
        items.forEach((item, i) => { const d = item.spot.s - now.s, side = Math.abs(turn(now.yaw)) > 0.3 ? Math.sign(turn(now.yaw)) : 0; if (d < -1) return; const v = Math.abs(d) + (side && side !== item.spot.side ? 4 : 0); if (v < score) { score = v; best = i; } });
        return best;
    }
    const watcher = new ResizeObserver(size); watcher.observe(box);
    const eye = new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) wake(); }); eye.observe(box);
    size();

    const api = {
        /** Basılı saxlanan «İrəli» / «Geri» düyməsi: 1, −1, buraxanda 0. */
        stride(way) { if (way) release(); walker.held.move = way; wake(); },
        focusOn, release, walk, look, goTo, ahead, canvas, charm, sideOf: i => (items[i]?.spot.side < 0 ? "sol" : "sağ"),
        onPick() {}, onStep() {}, onCharm() {},
        get focus() { return focus; }, get place() { return now.s / length; },
        set place(v) { walker.jump((Number(v) || 0) * length); wake(); },
        shot() { renderer.render(scene, camera); return canvas; },
        destroy() {
            dead = true; cancelAnimationFrame(frame); watcher.disconnect(); eye.disconnect();
            items.forEach(i => i.texture?.dispose()); trash.forEach(x => x.dispose());
            renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
        },
    };
    return api;
}
