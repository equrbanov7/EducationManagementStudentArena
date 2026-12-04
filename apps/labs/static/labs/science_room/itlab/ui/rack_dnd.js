// İT laboratoriyası — rəfə quraşdırma qarşılıqlı əlaqəsi:
//   • cihazı siçanla sürüşdür → uyğun vahidlər yaşıl, tutulmuşlar qırmızı (səbəbi ilə); burax → quraşdır / köçür;
//     rəfdən kənara burax → stendə qaytar (rəfdən çıxar);
//   • sol rəfdən (SHELL: ui.drag = {model}, HTML5 sürükləmə) birbaşa boş vahidə atmaq;
//   • «yer seç» rejimi (klaviatura alternativi): beginPlace({dev} | {model}) → boş vahidlər düymə olur.
import {s} from "./dom.js";
import {U, FACE_W} from "./faceplate_parts.js";
import {RACK} from "./rack_draw.js";

export function createDnd(view) {
    const {ui, svg} = view, lab = ui.lab;
    const P = () => lab.physical;
    let drag = null, place = null, justDragged = false;

    const modelOf = src => (src.dev ? lab.model(lab.dev(src.dev)) : lab.models[src.model]) || null;
    const heightOf = src => Math.max(1, modelOf(src)?.rack?.u || 1);
    const kindOf = src => (src.dev ? lab.dev(src.dev)?.kind : modelOf(src)?.kind);
    const rackElevs = () => Object.values(view.scene.elevs).filter(e => e.rack);
    const say = (text, kind) => ui.toast?.(text, kind);

    /** Göstəricinin altındakı hədəf: {elev, u, side} və ya null. */
    function targetAt(pt, src) {
        const h = heightOf(src), short = modelOf(src)?.rack?.depth === "short";
        for (const e of rackElevs()) {
            if (pt.x < e.x || pt.x > e.x + e.w || pt.y < e.top - 20 || pt.y > e.top + e.units * U + 20) continue;
            const inSide = pt.x < e.x + RACK.DEV_X - 6 || pt.x > e.x + RACK.DEV_X + FACE_W + 6;
            if (kindOf(src) === "pdu" && e.face === "rear" && inSide) return {elev: e, u: 0, side: pt.x < e.x + e.w / 2 ? "left" : "right"};
            const u = Math.max(1, Math.min(e.units - h + 1, e.uAt(pt.y + (h - 1) * U / 2)));
            return {elev: e, u, side: short && e.face === "rear" ? "rear" : "front"};
        }
        return null;
    }
    function check(src, t) {
        if (!modelOf(src)?.rack) return {ok: false, error: "not-rackable", detail: "Bu cihaz rəfə quraşdırılmır — masaüstü/divar cihazıdır."};
        if (src.dev) return P().fits(src.dev, t.elev.rack.id, t.u, {side: t.side});
        // hələ yaradılmamış model: boş vahidlərə görə yoxla
        const h = heightOf(src);
        if (t.u === 0) return {ok: !Object.values(lab.world.devices).some(d => d.place?.rack === t.elev.rack.id && d.place.u === 0 && d.place.side === t.side), error: "side-busy", detail: "Bu yan dirəkdə artıq PDU var."};
        const free = P().freeUnits(t.elev.rack.id, {h, side: modelOf(src).rack.depth === "short" ? t.side : "both"});
        return free.includes(t.u) ? {ok: true, warnings: []} : {ok: false, error: "overlap", detail: "Bu vahidlər artıq tutulub."};
    }
    function slotRect(e, t, h, cls, label) {
        const g = s("g", {class: ["itl-rack-slot", cls]});
        if (t.u === 0) {
            const x = t.side === "right" ? RACK.W - 22 - 64 : 36, ph = Math.min(e.units * U - 160, 1500);
            g.append(s("rect", {x, y: RACK.TOP + (e.units * U - ph) / 2, width: RACK.PDU_W, height: ph, rx: 3}));
        } else {
            const y = e.yOf(t.u, h) - e.y;
            g.append(s("rect", {x: RACK.DEV_X, y: y + 0.6, width: FACE_W, height: h * U - 1.2, rx: 2}));
            if (label) g.append(s("text", {class: "itl-rack-txt", x: RACK.DEV_X + FACE_W / 2, y: y + h * U / 2 + 5, "font-size": 14, "text-anchor": "middle"}, label));
        }
        return g;
    }
    function clearSlots() {
        for (const e of Object.values(view.scene.elevs)) e.slots?.replaceChildren();
    }
    function showHover(src, t) {
        clearSlots();
        if (!t) return null;
        const res = check(src, t);
        t.elev.slots.append(slotRect(t.elev, t, heightOf(src), res.ok ? "is-ok" : "is-bad", res.ok ? (t.u ? `U${t.u}` : "0U") : res.detail));
        return res;
    }

    /** Hədəfə quraşdırır (lazım gəlsə əvvəlcə cihazı yaradır). */
    function commit(src, t) {
        let devId = src.dev;
        const res0 = check(src, t);
        if (!res0.ok) { say(res0.detail || "Bura quraşdırmaq olmur.", "err"); return false; }
        if (!devId) {
            const dev = ui.addDevice ? ui.addDevice(src.model) : lab.add(src.model, {});
            if (!dev) return false;
            devId = dev.id;
        }
        const res = P().mount(devId, t.elev.rack.id, t.u, {side: t.side});
        const dev = lab.dev(devId);
        if (!res.ok) { say(res.detail, "err"); return false; }
        say(`${dev.name} → ${t.elev.rack.name}, ${t.u ? `U${t.u}` : "yan dirək (0U)"}`, "ok");
        for (const w of res.warnings || []) say(P().issueText(w), "warn");
        ui.flag?.("mount");
        ui.select?.(devId);
        return true;
    }
    function toBench(devId) {
        const dev = lab.dev(devId);
        if (!dev?.place?.rack) return;
        const res = P().unmount(devId);
        say(`${dev.name} rəfdən çıxarıldı.`, "");
        for (const w of res.warnings || []) say(P().issueText(w), "warn");
    }

    // ── siçanla sürükləmə ──
    const onDown = ev => {
        if (ev.button !== 0 || place || ui.cable?.type || ui.tool === "delete") return;
        const node = ev.target.closest?.(".itl-rack-dev");
        if (!node || ev.target.closest(".itl-rack-port, [data-act], [data-bay], .itl-rack-psu")) return;
        const dev = lab.dev(node.getAttribute("data-dev"));
        if (!dev || !lab.model(dev)?.rack) return;
        drag = {dev: dev.id, node, x: ev.clientX, y: ev.clientY, id: ev.pointerId, on: false, ghost: null, last: null};
    };
    const onMove = ev => {
        if (!drag || ev.pointerId !== drag.id) return;
        if (!drag.on) {
            if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 7) return;
            drag.on = true;
            try { svg.setPointerCapture(drag.id); } catch (err) { /* jsdom */ }
            const pt = view.zoom.toScene(drag.x, drag.y);
            const m = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(drag.node.getAttribute("transform") || "");
            const parent = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(drag.node.closest(".itl-rack-rack, .itl-rack-bench")?.getAttribute("transform") || "");
            const ox = (m ? +m[1] : 0) + (parent ? +parent[1] : 0), oy = (m ? +m[2] : 0) + (parent ? +parent[2] : 0);
            drag.grab = {x: pt.x - ox, y: pt.y - oy};
            drag.ghost = drag.node.cloneNode(true);
            drag.ghost.setAttribute("class", "itl-rack-dev itl-rack-ghost");
            drag.ghost.removeAttribute("tabindex");
            view.overlay.append(drag.ghost);
            drag.node.classList.add("is-dragging");
            svg.classList.add("is-dnd");
        }
        const pt = view.zoom.toScene(ev.clientX, ev.clientY);
        drag.ghost.setAttribute("transform", `translate(${(pt.x - drag.grab.x).toFixed(1)} ${(pt.y - drag.grab.y).toFixed(1)})`);
        drag.last = targetAt(pt, drag);
        showHover(drag, drag.last);
    };
    const onUp = ev => {
        if (!drag || ev.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        if (!d.on) return;
        try { svg.releasePointerCapture(d.id); } catch (err) { /* jsdom */ }
        d.ghost?.remove();
        d.node.classList.remove("is-dragging");
        svg.classList.remove("is-dnd");
        clearSlots();
        justDragged = true;
        setTimeout(() => { justDragged = false; }, 0);
        if (ev.type === "pointercancel") return;
        if (d.last) commit(d, d.last);
        else toBench(d.dev);
        view.rebuildSoon();
    };

    // ── sol rəfdən HTML5 sürükləmə (SHELL) ──
    const extSrc = ev => {
        if (ui.drag?.model) return {model: ui.drag.model};
        const types = ev.dataTransfer?.types ? [...ev.dataTransfer.types] : [];
        return types.includes("text/plain") ? {model: null} : null;
    };
    const onDragOver = ev => {
        const src = extSrc(ev);
        if (!src) return;
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
        if (src.model && lab.models[src.model]?.rack) showHover(src, targetAt(view.zoom.toScene(ev.clientX, ev.clientY), src));
    };
    const onDragLeave = () => clearSlots();
    const onDrop = ev => {
        let model = ui.drag?.model || null;
        if (!model) {
            const text = ev.dataTransfer?.getData("text/plain") || "";
            if (text.startsWith("itlab-model:")) model = text.slice(12);
        }
        clearSlots();
        if (!model || !lab.models[model]) return;
        ev.preventDefault();
        const src = {model};
        const t = lab.models[model].rack ? targetAt(view.zoom.toScene(ev.clientX, ev.clientY), src) : null;
        if (t) commit(src, t);
        else {
            const dev = ui.addDevice ? ui.addDevice(model) : lab.add(model, {});
            if (dev) { say(lab.models[model].rack ? `${dev.name} stendə qoyuldu — rəfə sürüşdürün.` : `${dev.name} iş yerinə qoyuldu.`, "ok"); ui.select?.(dev.id); }
        }
    };

    // ── «yer seç» rejimi ──
    function paintPlace() {
        clearSlots();
        if (!place) return;
        const src = place, h = heightOf(src), m = modelOf(src);
        if (!m?.rack) return;
        for (const e of rackElevs()) {
            const side = m.rack.depth === "short" ? (e.face === "rear" ? "rear" : "front") : "both";
            for (const u of P().freeUnits(e.rack.id, {h, side, ignore: src.dev || null})) {
                const g = slotRect(e, {u}, 1, "is-ok is-pick", `U${u}`);
                g.setAttribute("tabindex", "0");
                g.setAttribute("role", "button");
                g.setAttribute("aria-label", `${e.rack.name}, U${u} — bura quraşdır`);
                g.setAttribute("data-slot", `${e.id}|${u}|${side === "rear" ? "rear" : "front"}`);
                e.slots.append(g);
            }
            if (kindOf(src) === "pdu" && e.face === "rear") {
                for (const sd of ["left", "right"]) {
                    if (!check(src, {elev: e, u: 0, side: sd}).ok) continue;
                    const g = slotRect(e, {u: 0, side: sd}, 1, "is-ok is-pick");
                    g.setAttribute("tabindex", "0");
                    g.setAttribute("role", "button");
                    g.setAttribute("aria-label", `${e.rack.name}, ${sd === "left" ? "sol" : "sağ"} yan dirək (0U)`);
                    g.setAttribute("data-slot", `${e.id}|0|${sd}`);
                    e.slots.append(g);
                }
            }
        }
    }
    function pickSlot(node) {
        const [elevId, u, side] = node.getAttribute("data-slot").split("|");
        const e = view.scene.elevs[elevId], src = place;
        if (!e || !src) return;
        endPlace();
        commit(src, {elev: e, u: Number(u), side});
        view.rebuildSoon();
    }
    function beginPlace(src) {
        if (!modelOf(src)?.rack) { say("Bu cihaz rəfə quraşdırılmır.", "warn"); return false; }
        place = src;
        svg.classList.add("is-placing");
        paintPlace();
        view.onPlace?.(place);
        return true;
    }
    function endPlace() {
        if (!place) return;
        place = null;
        svg.classList.remove("is-placing");
        clearSlots();
        view.onPlace?.(null);
    }
    const onClick = ev => {
        const slot = ev.target.closest?.("[data-slot]");
        if (slot && place) { ev.stopPropagation(); pickSlot(slot); }
    };
    const onKey = ev => {
        const slot = ev.target.closest?.("[data-slot]");
        if (slot && place && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); pickSlot(slot); }
        else if (ev.key === "Escape" && place) { ev.preventDefault(); ev.stopPropagation(); endPlace(); }
    };

    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("dragover", onDragOver);
    svg.addEventListener("dragleave", onDragLeave);
    svg.addEventListener("drop", onDrop);
    svg.addEventListener("click", onClick, true);
    svg.addEventListener("keydown", onKey, true);
    return {
        beginPlace, endPlace, toBench, repaint: paintPlace,
        placing: () => place,
        active: () => !!drag?.on,
        justDragged: () => justDragged,
        dispose() {
            svg.removeEventListener("pointerdown", onDown);
            svg.removeEventListener("pointermove", onMove);
            svg.removeEventListener("pointerup", onUp);
            svg.removeEventListener("pointercancel", onUp);
            svg.removeEventListener("dragover", onDragOver);
            svg.removeEventListener("dragleave", onDragLeave);
            svg.removeEventListener("drop", onDrop);
            svg.removeEventListener("click", onClick, true);
            svg.removeEventListener("keydown", onKey, true);
        },
    };
}
