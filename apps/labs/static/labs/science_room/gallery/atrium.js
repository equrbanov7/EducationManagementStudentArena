// «Muzeydə gəz»: içində yeriyilən ikimərtəbəli muzey. Hər zal bir qapıdır, qapıların siyahısı kənardan gəlir.
// Üçölçülü görünüş açılmayan və ya zəif cihazda show() false qaytarır və onList çağırılır: qapılar siyahısı (lobby.js) olduğu kimi qalır.
import {el} from "../shared/dom.js";
import {addStatue, createMuseum, titleOf} from "./atrium_build.js";
import {createGround, createStroll, frontOf, nearestDoor, planMuseum, SIZE, STAIR, WING} from "./atrium_walk.js";
import * as lobby from "./lobby.js";
import {creaseMesh, parseModel} from "./spin.js";

const FOV = 58, PORTRAIT_FOV = 74, STATUES = ["discobolus", "milo"];     // heykəl skanları ictimai mülkiyyətdir (mənbə: spin_data.js)
const FLOORS = ["1-ci mərtəbə", "2-ci mərtəbə"];
const fileUrl = name => (/^(https?:|\/|blob:|data:)/.test(name) ? name : new URL(`./${name}.webp`, import.meta.url).href);

let verdict = null;
/** Cihaz muzeyi rahat çəkə bilirmi: WebGL var, proqramla (prosessorda) çəkilmir, yaddaş kifayətdir. */
export function canWalk() {
    if (verdict !== null) return verdict;
    if ((navigator.deviceMemory || 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2) return (verdict = false);
    try {
        const gl = document.createElement("canvas").getContext("webgl2", {failIfMajorPerformanceCaveat: true});
        verdict = Boolean(gl); gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch { verdict = false; }
    return verdict;
}

/** createAtrium({ctx, calm, picture(work) → img | canvas, onOpen(id), onFreeRoom?, onList(qalan zallar?)}) → {node, show, hide, destroy} */
export function createAtrium({ctx, calm = false, picture, onOpen, onFreeRoom, onList}) {
    let stage = null, plan = null, pose = null, last = "", dead = false, turnNo = 0, busy = false, near = null, floorNow = 0;
    const coarse = window.matchMedia?.("(pointer: coarse)").matches;

    // ── ekrandakı düymələr ────────────────────────────────────────────────
    const view = el("div.gx-atrium-view"), veil = el("div.gx-atrium-veil", {role: "status"}, el("span", {}, "Muzey açılır…"));
    const lifts = FLOORS.map((text, i) => el("button.gx-seg", {"aria-pressed": String(!i), onclick: () => lift(i)}, text));
    const planBtn = el("button.gx-btn", {"aria-expanded": "false", onclick: () => setPlan(panel.hidden)}, "Plan");
    const listBtn = el("button.gx-btn", {onclick: () => onList?.()}, "Qapılar siyahısı");
    const top = el("div.gx-atrium-top", {}, el("div.gx-segs", {role: "group", "aria-label": "Lift"}, ...lifts), el("span.gx-gap"), planBtn, listBtn);
    const doorName = el("strong", {}), doorNote = el("small", {}), doorBtn = el("button.gx-btn.is-primary", {onclick: () => near && enter(near)}, "Daxil ol");
    const prompt = el("div.gx-atrium-door", {hidden: true}, el("span", {}, doorName, doorNote), doorBtn);
    const help = el("p.gx-atrium-help", {}, coarse ? "Getmək istədiyiniz yerə toxunun. Ətrafa baxmaq üçün barmağınızı sürüşdürün." : "Gəzmək üçün W A S D və ya oxlar, baxmaq üçün siçanı basıb sürüşdürün. Döşəməyə basanda ora gedirsiniz.");
    const hold = (label, sign, key, value) => {
        const set = v => { if (stage) { stage.stroll.held[key] = v; stage.wake(); } };
        return el(`button.gx-round.is-${key}${value > 0 ? "-plus" : ""}`, {"aria-label": label, onpointerdown: e => { help.hidden = true; e.currentTarget.setPointerCapture?.(e.pointerId); set(value); }, onpointerup: () => set(0), onpointercancel: () => set(0), onlostpointercapture: () => set(0),
            oncontextmenu: e => e.preventDefault(), onclick: e => { if (!e.detail) { set(value); setTimeout(() => set(0), 450); } }}, el("i", {"aria-hidden": "true"}, sign));
    };
    const pad = el("div.gx-atrium-pad", {role: "group", "aria-label": "Gəzinti"}, hold("İrəli", "↑", "ahead", 1), hold("Sola dön", "←", "turn", -1), hold("Geri", "↓", "ahead", -1), hold("Sağa dön", "→", "turn", 1));
    const maps = el("div.gx-plan-maps"), panel = el("aside.gx-plan", {hidden: true, "aria-label": "Muzeyin planı"}, el("div.gx-plan-head", {}, el("h3", {}, "Muzeyin planı"), el("button.gx-x", {"aria-label": "Planı bağla", onclick: () => { setPlan(false); planBtn.focus(); }}, "×")), maps);
    const node = el("section.gx-atrium", {hidden: true, "aria-label": "Muzey binası", tabIndex: -1}, view, top, help, el("div.gx-atrium-low", {}, pad, prompt), panel, veil);
    let me = null;
    function setPlan(on) { panel.hidden = !on; planBtn.setAttribute("aria-expanded", String(on)); node.classList.toggle("has-plan", on); if (on) { moveMe(); panel.querySelector("button.gx-plan-row")?.focus({preventScroll: true}); } }
    const setVeil = text => { veil.firstChild.textContent = text; veil.classList.toggle("is-on", Boolean(text)); };
    const noteOf = d => (d.hall ? (lobby.noteOf ? lobby.noteOf(d.hall) : "") : d.kind === "free" ? "Rənglə sərbəst oynayın" : `${plan.rest.length} zal daha`);

    // ── plan: iki mərtəbənin xəritəsi, hər qapının adi düyməsi ────────────
    function drawPlan() {
        me = el("i.gx-plan-me", {"aria-hidden": "true"});
        const left = -SIZE.half - WING.depth - 1.6, right = SIZE.half + 1.6, up = -plan.depth - 1.6, down = plan.depth + 1.6;
        const place = (n, x, z, w, d) => { const s = n.style; s.setProperty("--x", `${((x - left) / (right - left)) * 100}%`); s.setProperty("--y", `${((z - up) / (down - up)) * 100}%`); if (w) { s.setProperty("--w", `${(w / (right - left)) * 100}%`); s.setProperty("--h", `${(d / (down - up)) * 100}%`); } return n; };
        maps.replaceChildren(...FLOORS.map((name, f) => {
            const doors = plan.doors.filter(d => d.floor === f), map = el("div.gx-plan-map", {"aria-hidden": "true"}); map.style.setProperty("--ratio", (right - left) / (down - up));
            map.append(place(el("b.is-hall"), 0, 0, SIZE.half * 2, plan.depth * 2));
            if (f) map.append(place(el("b.is-void"), 0, 0, plan.inner.x * 2, plan.inner.z * 2)); else if (plan.wing) map.append(place(el("b.is-wing"), -SIZE.half - WING.depth / 2, plan.wing.z, WING.depth, WING.half * 2));
            map.append(place(el("b.is-stair"), 0, (plan.stair.top + plan.stair.foot) / 2, STAIR.half * 2, plan.stair.foot - plan.stair.top));
            doors.forEach(d => map.append(place(el(`button.gx-plan-dot.is-${d.kind}`, {tabIndex: -1, title: titleOf(d), "data-door": d.id, onclick: () => enter(d)}, String(d.no)), d.x - d.nx * 0.2, d.z - d.nz * 0.2)));
            return el("section", {}, el("h4", {}, name), map, el("ol.gx-plan-list", {}, ...doors.map(d => el("li", {}, el(`button.gx-plan-row.is-${d.kind}`, {onclick: () => enter(d), onfocus: () => mark(d, true), onblur: () => mark(d, false), onpointerenter: () => mark(d, true), onpointerleave: () => mark(d, false)},
                el("b", {"aria-hidden": "true"}, String(d.no)), el("span", {}, titleOf(d), d.id === last ? el("small", {}, "Son dəfə burada idiniz") : ""))))));
        }));
        plan.place = place;
    }
    function mark(d, on) { maps.querySelectorAll(".gx-plan-dot").forEach(b => b.classList.toggle("is-on", on && b.dataset.door === String(d.id))); }
    function moveMe() {
        if (!stage || panel.hidden) return;
        const {x, z, zone, yaw} = stage.stroll.now, map = maps.querySelectorAll(".gx-plan-map")[zone === "upper" ? 1 : 0];
        if (me.parentNode !== map) map.append(me);
        plan.place(me, x, z); me.style.setProperty("--turn", `${yaw}rad`);
    }

    // ── səhnə ─────────────────────────────────────────────────────────────
    async function build() {
        const mine = ++turnNo;
        setVeil("Muzey açılır…");
        const THREE = await ctx.loadThree();
        if (dead || mine !== turnNo || node.hidden) return;
        await new Promise(done => { setTimeout(done, 30); });              // «açılır» yazısı ekrana çıxsın
        if (dead || mine !== turnNo || node.hidden) return;
        stage = createStage(THREE); setVeil("");
    }
    /** Zalın əsəri: lobby.js-dəki seçilmiş şəkil, yoxdursa zalın birinci əsəri. */
    async function sampleOf(hall) {
        const chosen = hall.view || lobby.VIEWS?.[hall.id]?.[0] || (hall.solemn ? "portraits/xiyaban" : "");
        if (chosen) return fileUrl(chosen);
        const work = hall.sample && picture?.(hall.sample);
        return work instanceof HTMLImageElement ? work.src : work || null;
    }

    function createStage(THREE) {
        const trash = [], keep = item => { trash.push(item); return item; }, renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: "high-performance"}), canvas = renderer.domElement;
        canvas.className = "gx-atrium-canvas"; canvas.tabIndex = 0; canvas.setAttribute("role", "application");
        canvas.setAttribute("aria-label", "Muzey binası. W və S, yuxarı və aşağı ox: gəzmək. Sol və sağ ox: dönmək. A və D: yana addım. 1 və 2: mərtəbə. Enter: qarşıdakı qapını açmaq. Bütün qapılar «Plan» düyməsində də var.");
        view.replaceChildren(canvas);
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.08, 80), ground = createGround(plan), stroll = createStroll(plan, ground, {calm});
        scene.background = new THREE.Color("#e8f1f4");
        let ratio = Math.min(coarse ? 1.6 : 2, window.devicePixelRatio || 1), frame = 0, prev = 0, dirty = true, gone = false, slow = 0, frames = 0, seen = true, signSize = 1.15;
        renderer.setPixelRatio(ratio);
        if (pose) stroll.place(pose); else stroll.place(plan.start);
        const wake = () => { dirty = true; if (!frame && !gone && !document.hidden) { prev = 0; frame = requestAnimationFrame(tick); } };
        const museum = createMuseum(THREE, {plan, scene, keep, anisotropy: Math.min(coarse ? 4 : 8, renderer.capabilities.getMaxAnisotropy()), picture: sampleOf, wake});
        const swing = museum.doors.map(() => ({open: 0, near: 0})), opening = new Set(); let push = null;

        function tick(t) {
            frame = 0;
            if (gone || document.hidden || !seen) return;
            const real = prev ? t - prev : 16, dt = Math.min(0.05, real / 1000); prev = t;
            let moving = stroll.update(dt);
            const {now} = stroll, close = nearestDoor(plan, now);
            if (close !== near) setNear(close);
            museum.doors.forEach((d, i) => {
                const s = swing[i], goalNear = d.door === near ? 1 : 0, goalOpen = opening.has(i) ? 1 : goalNear * 0.45, k = calm ? 1 : 1 - Math.exp(-dt * 8);
                for (const [key, goal] of [["near", goalNear], ["open", goalOpen]]) if (s[key] !== goal) { s[key] = Math.abs(goal - s[key]) < 0.004 ? goal : s[key] + (goal - s[key]) * k; moving = true; if (key === "near") museum.setNear(i, s.near, signSize); else museum.setOpen(i, s.open); }
            });
            if (push) { push.k = Math.min(1, push.k + dt / 0.45); moving = true; }
            const e = push ? push.k * push.k * push.gap : 0;
            camera.position.set(now.x + Math.sin(now.yaw) * e, now.y + (now.bob || 0), now.z - Math.cos(now.yaw) * e); camera.rotation.set(now.pitch, -now.yaw, 0, "YXZ");
            if (dirty || moving) { dirty = false; renderer.render(scene, camera); moveMe(); setFloor(now.zone === "upper" ? 1 : now.zone === "ground" ? 0 : floorNow); }
            if (moving) { measure(real); frame = requestAnimationFrame(tick); }
        }
        /** Ağır gedən cihazda görüntünün sıxlığı pillə-pillə azalır. */
        function measure(ms) {
            if (ms > 400) return;
            slow += ms; if (++frames < 45) return;
            const mean = slow / frames; slow = frames = 0;
            if (mean > 30 && ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.75); renderer.setPixelRatio(ratio); size(); }
        }
        function size() {
            const w = Math.max(2, view.clientWidth), h = Math.max(2, view.clientHeight);
            renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? PORTRAIT_FOV : FOV; camera.updateProjectionMatrix();
            signSize = Math.min(1.15, (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * 2 * 2.1) / 2.6);      // dar ekranda ad kənardan kəsilmir
            wake();
        }

        // ── siçan və barmaq ───────────────────────────────────────────────
        const ray = new THREE.Raycaster(), at = new THREE.Vector2(), targets = [...museum.doors.map(d => d.hit), ...museum.solids];
        let drag = null, lastHover = 0;
        function pick(e) {
            const r = canvas.getBoundingClientRect(); at.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); ray.setFromCamera(at, camera);
            const hit = ray.intersectObjects(targets, false)[0]; if (!hit) return {};
            const i = hit.object.userData.door; if (i !== undefined) return {door: plan.doors[i]};
            const p = hit.point, onStair = Math.abs(p.x) < STAIR.half && p.z > plan.stair.top && p.z < plan.stair.foot;
            return hit.face && hit.face.normal.y > 0.5 ? {floor: {x: p.x, z: p.z, zone: onStair && p.y > 0.05 ? "stair" : p.y > SIZE.rise - 0.3 ? "upper" : p.y < 0.3 ? "ground" : ""}} : {};
        }
        /** Göstərilən nöqtə divara yapışıqdırsa, ən yaxın durula bilən yer. */
        function walkTo(to) {
            if (!to.zone) return;
            for (let r = 0; r <= 1.6; r += 0.2) for (let i = 0; i < (r ? 12 : 1); i++) { const p = {x: to.x + Math.cos(i * 0.524) * r, z: to.z + Math.sin(i * 0.524) * r, zone: to.zone}; if (ground.step(to.zone, p.x, p.z) === to.zone) { stroll.go(p); wake(); return; } }
        }
        canvas.addEventListener("pointerdown", e => { if (e.button || busy) return; drag = {x: e.clientX, y: e.clientY, moved: 0}; canvas.setPointerCapture(e.pointerId); canvas.focus({preventScroll: true}); });
        canvas.addEventListener("pointermove", e => {
            if (!drag) { if (e.timeStamp - lastHover > 70 && !stroll.travelling) { lastHover = e.timeStamp; const hit = pick(e); canvas.classList.toggle("is-door", Boolean(hit.door)); canvas.classList.toggle("is-floor", Boolean(hit.floor?.zone)); } return; }
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
            if (drag.moved < 7) return;
            const k = e.pointerType === "touch" ? 0.0052 : 0.0036; help.hidden = true; canvas.classList.add("is-dragging"); stroll.look(-dx * k, dy * k); wake();
        });
        const drop = e => { if (!drag) return; const click = drag.moved < 7 && e.type === "pointerup"; drag = null; canvas.classList.remove("is-dragging"); if (!click) return; help.hidden = true; const hit = pick(e); if (hit.door) enter(hit.door); else if (hit.floor) walkTo(hit.floor); };
        canvas.addEventListener("pointerup", drop); canvas.addEventListener("pointercancel", drop);
        canvas.addEventListener("wheel", e => { e.preventDefault(); const f = stroll.now, d = Math.max(-1.4, Math.min(1.4, -e.deltaY * 0.012)); walkTo({x: f.x + Math.sin(f.yaw) * d, z: f.z - Math.cos(f.yaw) * d, zone: f.zone}); }, {passive: false});

        // ── klaviatura: hərf düzülüşdən asılı olmasın deyə e.code ─────────
        const KEYS = {KeyW: ["ahead", 1], ArrowUp: ["ahead", 1], KeyS: ["ahead", -1], ArrowDown: ["ahead", -1], KeyA: ["side", -1], KeyD: ["side", 1], ArrowLeft: ["turn", -1], ArrowRight: ["turn", 1]};
        canvas.addEventListener("keydown", e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const move = KEYS[e.code] || KEYS[e.key], act = {Enter: () => near && enter(near), " ": () => near && enter(near), 1: () => lift(0), 2: () => lift(1)}[e.key];
            if (e.key === "Escape" && !panel.hidden) { e.preventDefault(); e.stopPropagation(); setPlan(false); return; }
            if (!move && !act) { if (e.key === "Shift") stroll.held.run = true; return; }
            e.preventDefault(); e.stopPropagation(); if (busy) return;
            if (act) { if (!e.repeat) act(); } else { help.hidden = true; stroll.held[move[0]] = move[1]; stroll.held.run = e.shiftKey; wake(); }
        });
        canvas.addEventListener("keyup", e => { const move = KEYS[e.code] || KEYS[e.key]; if (move && stroll.held[move[0]] === move[1]) stroll.held[move[0]] = 0; if (e.key === "Shift") stroll.held.run = false; });
        canvas.addEventListener("blur", () => stroll.stop());
        canvas.addEventListener("webglcontextlost", e => { if (gone) return; e.preventDefault(); fail(new Error("WebGL konteksti itdi")); });
        const visible = () => { if (document.hidden) stroll.stop(); else wake(); };
        document.addEventListener("visibilitychange", visible);
        const watcher = new ResizeObserver(size), eye = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) wake(); }); watcher.observe(view); eye.observe(view);
        size();

        // ── heykəllər: birinci kadrdan sonra, bir-bir ─────────────────────
        const abort = new AbortController();
        (async () => {
            for (const [i, key] of STATUES.entries()) {
                await new Promise(done => { setTimeout(done, 350); }); if (gone) return;
                try {
                    const res = await fetch(new URL(`./models/${key}.bin`, import.meta.url), {signal: abort.signal}); if (!res.ok) throw new Error(`model: ${res.status}`);
                    const model = parseModel(await res.arrayBuffer()); if (gone) return;
                    addStatue(THREE, {scene, keep, mesh: creaseMesh(model.position, model.index), size: model.size, at: plan.statues[i]}); wake();
                } catch (error) { if (!gone) console.warn("Heykəl yüklənmədi, kürsü boş qalır", error); }
            }
        })();
        return {
            stroll, wake, canvas, ground, info: renderer.info, get ratio() { return ratio; },
            /** Qapı açılır, baxış içəri süzülür. */
            approach(door) {
                const i = plan.doors.indexOf(door), {now} = stroll, gap = Math.hypot(door.x - now.x, door.z - now.z); opening.add(i);
                if (nearestDoor(plan, now) === door) { stroll.look(Math.atan2(Math.sin(Math.atan2(door.x - now.x, now.z - door.z) - now.yaw), Math.cos(Math.atan2(door.x - now.x, now.z - door.z) - now.yaw)), -now.pitch); push = {k: 0, gap: Math.max(0, gap - 0.5)}; }
                wake();
            },
            destroy() {
                gone = true; cancelAnimationFrame(frame); abort.abort(); museum.stop(); watcher.disconnect(); eye.disconnect(); document.removeEventListener("visibilitychange", visible);
                trash.forEach(x => x.dispose()); renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
            },
        };
    }
    function drop() { turnNo += 1; stage?.destroy(); stage = null; setNear(null); }
    function fail(error) { console.warn("Muzey 3D açılmadı", error); verdict = false; drop(); if (!node.hidden) onList?.(); }

    // ── hərəkətlər ────────────────────────────────────────────────────────
    function setNear(door) {
        near = door; prompt.hidden = !door; if (!door) return;
        help.hidden = true;
        doorName.textContent = titleOf(door); doorNote.textContent = noteOf(door); doorBtn.textContent = coarse ? "Daxil ol" : "Daxil ol (Enter)"; doorBtn.setAttribute("aria-label", `${titleOf(door)}: daxil ol`);
    }
    function setFloor(f) { if (f === floorNow && lifts[f].getAttribute("aria-pressed") === "true") return; floorNow = f; lifts.forEach((b, i) => b.setAttribute("aria-pressed", String(i === f))); }
    async function lift(f) {
        if (!stage || busy) return;
        busy = true; if (!calm) { node.classList.add("is-lifting"); await new Promise(done => { setTimeout(done, 200); }); }
        busy = false; node.classList.remove("is-lifting"); if (!stage) return;
        stage.stroll.place(f ? plan.arrive : plan.start); setFloor(f); stage.wake(); ctx.announce?.(FLOORS[f]);
    }
    /** Qapı açılır, muzeyin WebGL konteksti boşaldılır və yalnız sonra zal qurulur: iki kontekst eyni anda qalmır. */
    async function enter(door) {
        if (busy || dead || !stage) return;
        if (door.kind === "more") { onList?.(plan.rest); return; }
        busy = true; stage.approach(door); node.classList.add("is-entering");
        if (!calm) await new Promise(done => { setTimeout(done, 460); });
        const front = frontOf(door); pose = {...front, x: door.wall === "north" ? Math.sign(door.x) * 4.6 : front.x, yaw: front.yaw + Math.PI, pitch: 0.04};      // zaldan qayıdanda arxası qapıyadır
        setVeil(door.kind === "free" ? "Sərbəst otaq açılır…" : `${titleOf(door)} açılır…`); drop();
        try { await (door.kind === "free" ? onFreeRoom() : onOpen(door.hall.id)); }
        catch (error) { console.warn(error); ctx.toast?.("Zal açılmadı. Yenidən cəhd edin.", {kind: "warn"}); }
        finally { busy = false; node.classList.remove("is-entering"); if (!node.hidden && !dead && !stage) build().catch(fail); }
    }

    return {
        node,
        get open() { return !node.hidden; },
        get supported() { return !calm && canWalk(); },
        /** builtin / halls: lobby.show() ilə eyni sətirlər. Qaytarır: muzey açıldısa true, siyahıya qayıtmaq lazımdırsa false. */
        show({builtin = [], halls = [], last: from = ""} = {}) {
            if (calm || !canWalk()) { node.hidden = true; onList?.(); return false; }
            drop(); last = String(from || ""); plan = planMuseum({builtin, halls, free: typeof onFreeRoom === "function"});
            if (pose && !createGround(plan).step(pose.zone, pose.x, pose.z)) pose = null;      // zalların sayı dəyişib, köhnə yer divara düşür
            node.hidden = false; setPlan(false); help.hidden = Boolean(pose); drawPlan(); setFloor(pose?.zone === "upper" ? 1 : 0);
            build().then(() => { if (stage && document.activeElement === node) stage.canvas.focus({preventScroll: true}); }).catch(fail);
            return true;
        },
        hide() { node.hidden = true; setPlan(false); drop(); },
        destroy() { dead = true; drop(); node.remove(); },
    };
}
