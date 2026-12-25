// Laboratoriya otağının kətan səhnəsi: məntiqi koordinatlar (W×H), HiDPI, kadr dövrü,
// göstərici (siçan/toxunma) jestləri, sürüklə-burax zonaları və animasiya (tween).
// Təcrübə modulları bu səhnəyə obyekt əlavə edir; obyekt sadə JS obyektidir:
//   {x, y, z, w, h, hit(p), draw(g, stage), update(dt, stage), cursor,
//    draggable, onGrab(p), onDrag(p), onDrop(p, zone) → false (yerinə qayıt),
//    onPointerDown(p, event) → {move(p), up(p)} (öz jesti: dəstək, düymə, fırlatma)}
import {ease} from "./fx.js";

export function createStage(canvas, {width = 1200, height = 720, onChange} = {}) {
    const g = canvas.getContext("2d");
    const W = width, H = height;
    canvas._labW = W; canvas._labH = H;  // test/a11y alətləri üçün məntiqi ölçü
    const objects = [];
    const zones = [];
    const tweens = [];
    const hooks = {update: [], background: [], overlay: []};
    let scale = 1, ox = 0, oy = 0, dpr = 1;
    let gesture = null, hovered = null, activeZone = null;
    let raf = 0, last = 0, alive = true;
    let shakeTime = 0, shakeAmp = 0;
    const stage = {
        W, H, canvas, g, time: 0, paused: false, timeScale: 1, pointer: {x: -1, y: -1, inside: false},
        objects, zones,
        add(obj) {
            if (!objects.includes(obj)) objects.push(obj);
            obj.home ??= {x: obj.x, y: obj.y};
            return obj;
        },
        remove(obj) {
            const i = objects.indexOf(obj);
            if (i >= 0) objects.splice(i, 1);
            if (gesture?.obj === obj) gesture = null;
        },
        clear() { objects.length = 0; zones.length = 0; tweens.length = 0; gesture = null; },
        zone(z) { zones.push(z); return z; },
        removeZone(z) { const i = zones.indexOf(z); if (i >= 0) zones.splice(i, 1); },
        on(kind, fn) { hooks[kind].push(fn); return () => hooks[kind].splice(hooks[kind].indexOf(fn), 1); },
        tween(target, to, duration = 0.4, easing = ease.outCubic) {
            const from = {};
            for (const k of Object.keys(to)) from[k] = target[k];
            for (const t of tweens) if (t.target === target) for (const k of Object.keys(to)) delete t.to[k];
            return new Promise(resolve => tweens.push({target, from, to: {...to}, t: 0, duration, easing, resolve}));
        },
        shake(amp = 8, duration = 0.45) { shakeAmp = amp; shakeTime = duration; },
        toLocal(e) {
            const r = canvas.getBoundingClientRect();
            return {x: ((e.clientX - r.left) - ox) / scale, y: ((e.clientY - r.top) - oy) / scale};
        },
        objectAt(p, filter) {
            for (const obj of sorted().reverse()) {
                if (obj.hidden || obj.inert) continue;
                if (filter && !filter(obj)) continue;
                if (hitTest(obj, p)) return obj;
            }
            return null;
        },
        zoneAt(p, obj) {
            let best = null;
            for (const z of zones) {
                if (z.disabled || (z.accepts && !z.accepts(obj))) continue;
                if (inRect(z, p) && (!best || (z.priority ?? 0) >= (best.priority ?? 0))) best = z;
            }
            return best;
        },
        returnHome(obj, duration = 0.35) { return stage.tween(obj, {x: obj.home.x, y: obj.home.y}, duration, ease.outBack); },
        get dragging() { return gesture?.obj || null; },
        changed() { onChange?.(); },
        resize: fit,
        destroy() {
            alive = false;
            cancelAnimationFrame(raf);
            observer.disconnect();
            canvas.removeEventListener("pointerdown", down);
            canvas.removeEventListener("pointermove", move);
            canvas.removeEventListener("pointerleave", leave);
            ["pointerup", "pointercancel"].forEach(t => canvas.removeEventListener(t, up));
        },
    };

    function inRect(r, p) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
    function hitTest(obj, p) {
        if (obj.hit) return obj.hit(p);
        if (obj.w == null) return false;
        const ax = obj.anchorX ?? 0.5, ay = obj.anchorY ?? 1;
        return inRect({x: obj.x - obj.w * ax, y: obj.y - obj.h * ay, w: obj.w, h: obj.h}, p);
    }
    function interactive(o) { return !!(o.draggable || o.onPointerDown || o.onClick); }
    function sorted() { return objects.slice().sort((a, b) => (a.z ?? 0) - (b.z ?? 0)); }

    function fit() {
        const box = canvas.parentElement.getBoundingClientRect();
        const cw = Math.max(1, box.width), ch = Math.max(1, box.height || box.width * H / W);
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        scale = Math.min(cw / W, ch / H);
        ox = (cw - W * scale) / 2;
        oy = (ch - H * scale) / 2;
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
        canvas.style.width = cw + "px";
        canvas.style.height = ch + "px";
    }
    const observer = new ResizeObserver(fit);
    observer.observe(canvas.parentElement);
    fit();

    function visible() {
        return !document.hidden && canvas.isConnected && canvas.offsetParent !== null;
    }

    function frame(now) {
        if (!alive) return;
        raf = requestAnimationFrame(frame);
        const real = Math.min(0.05, last ? (now - last) / 1000 : 0);
        last = now;
        if (!visible()) return;
        const dt = stage.paused ? 0 : real * stage.timeScale;
        stage.time += dt;
        for (let i = tweens.length - 1; i >= 0; i--) {
            const tw = tweens[i];
            tw.t = Math.min(1, tw.t + real / tw.duration);
            const k = tw.easing(tw.t);
            for (const key of Object.keys(tw.to)) tw.target[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k;
            if (tw.t >= 1) { tweens.splice(i, 1); tw.resolve(); }
        }
        for (const fn of hooks.update) fn(dt, real);
        for (const obj of objects) obj.update?.(dt, stage, real);
        draw(real);
    }

    function draw(real) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, canvas.width, canvas.height);
        let sx = 0, sy = 0;
        if (shakeTime > 0) {
            shakeTime -= real;
            const a = shakeAmp * Math.max(0, shakeTime) * 2;
            sx = (Math.random() - 0.5) * a; sy = (Math.random() - 0.5) * a;
        }
        g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (ox + sx * scale), dpr * (oy + sy * scale));
        g.save();
        g.beginPath(); g.rect(0, 0, W, H); g.clip();
        for (const fn of hooks.background) fn(g, stage);
        const dragging = gesture?.drag ? gesture.obj : null;
        if (dragging) {
            for (const z of zones) {
                if (z.disabled || (z.accepts && !z.accepts(dragging))) continue;
                drawZone(z, z === activeZone);
            }
        }
        for (const obj of sorted()) {
            if (obj.hidden) continue;
            g.save();
            obj.draw?.(g, stage, {hovered: obj === hovered, dragging: obj === dragging});
            g.restore();
        }
        for (const fn of hooks.overlay) fn(g, stage);
        g.restore();
    }

    function drawZone(z, active) {
        g.save();
        g.setLineDash([8, 7]);
        g.lineWidth = active ? 3 : 2;
        g.strokeStyle = active ? "rgba(37,99,235,.95)" : "rgba(37,99,235,.45)";
        g.fillStyle = active ? "rgba(59,130,246,.14)" : "rgba(59,130,246,.05)";
        const r = 14;
        g.beginPath();
        g.roundRect(z.x, z.y, z.w, z.h, r);
        g.fill(); g.stroke();
        if (z.label) {
            g.setLineDash([]);
            g.font = "600 15px system-ui, sans-serif";
            g.textAlign = "center";
            g.fillStyle = active ? "#1d4ed8" : "rgba(30,64,175,.75)";
            g.fillText(z.label, z.x + z.w / 2, z.y - 8);
        }
        g.restore();
    }

    /** Barmaq dəqiq deyil, telefonda səhnə də kiçikdir: yanından toxunanda ən yaxın əşya tutulur (≤ 20 px). */
    function near(p) {
        for (const reach of [5, 10, 15, 20]) for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4, dx = (Math.cos(a) * reach) / scale, dy = (Math.sin(a) * reach) / scale;
            const obj = stage.objectAt({x: p.x + dx, y: p.y + dy}, interactive);
            if (obj) return {obj, dx, dy};
        }
        return null;
    }

    function down(e) {
        if (e.button > 0 || gesture) return;
        let p = stage.toLocal(e), obj = stage.objectAt(p, interactive), off = null;
        if (!obj && e.pointerType === "touch" && (off = near(p))) { obj = off.obj; p = {x: p.x + off.dx, y: p.y + off.dy}; }
        if (!obj) return;
        let handler = obj.onPointerDown?.(p, e);
        if (!handler && obj.draggable) handler = dragGesture(obj, p);
        if (!handler && obj.onClick) handler = {up(q) { if (hitTest(obj, q)) obj.onClick(q); }};
        if (!handler) return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        gesture = {id: e.pointerId, obj, handler, drag: handler.isDrag, dx: off?.dx || 0, dy: off?.dy || 0};
        canvas.dataset.grabbing = "";
    }
    function dragGesture(obj, p) {
        const dx = p.x - obj.x, dy = p.y - obj.y;
        let moved = false;
        obj.lifted = true;
        obj.z0 ??= obj.z ?? 0;
        obj.z = 1000;
        obj.onGrab?.(p);
        return {
            isDrag: true,
            move(q) {
                moved = true;
                obj.x = Math.max(0, Math.min(W, q.x - dx));
                obj.y = Math.max(0, Math.min(H + 40, q.y - dy));
                obj.onDrag?.(q);
                activeZone = stage.zoneAt(q, obj);
            },
            up(q) {
                obj.lifted = false;
                obj.z = obj.z0;
                const zone = moved ? stage.zoneAt(q, obj) : null;
                activeZone = null;
                let keep = true;
                if (zone) keep = zone.onDrop?.(obj, q) !== false;
                else if (obj.onDrop) keep = obj.onDrop(q, null, moved) !== false;
                else if (moved && obj.returnHome !== false) keep = false;
                if (!keep) stage.returnHome(obj);
                if (moved) stage.changed();
                if (!moved) obj.onClick?.(q);
            },
        };
    }
    function move(e) {
        const p = stage.toLocal(e);
        stage.pointer = {x: p.x, y: p.y, inside: true};
        if (gesture && gesture.id === e.pointerId) {
            gesture.handler.move?.({x: p.x + gesture.dx, y: p.y + gesture.dy}, e);
            return;
        }
        const obj = stage.objectAt(p, interactive);
        hovered = obj;
        canvas.style.cursor = obj ? (obj.cursor || (obj.draggable ? "grab" : "pointer")) : "default";
    }
    function up(e) {
        if (!gesture || gesture.id !== e.pointerId) return;
        const g0 = gesture;
        gesture = null;
        delete canvas.dataset.grabbing;
        const p = stage.toLocal(e);
        g0.handler.up?.({x: p.x + g0.dx, y: p.y + g0.dy}, e);
    }
    function leave() { stage.pointer = {...stage.pointer, inside: false}; hovered = null; }
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    ["pointerup", "pointercancel"].forEach(t => canvas.addEventListener(t, up));
    canvas.style.touchAction = "none";
    raf = requestAnimationFrame(frame);
    return stage;
}
