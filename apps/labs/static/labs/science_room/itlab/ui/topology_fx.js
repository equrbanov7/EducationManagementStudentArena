// İT laboratoriyası — topologiya effektləri: paket zərfinin hop-hop hərəkəti, düyün nəbzi, addım-addım vurğu.
// `prefers-reduced-motion` açıqdırsa hərəkət yoxdur — yalnız yol vurğulanır.
import {s, clear} from "./dom.js";

const MAX_ACTIVE = 4;

function reduced() {
    try { return !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

function envelope(cls) {
    return s("g", {class: `itl-pkt ${cls || ""}`.trim()},
        s("rect", {x: -11, y: -8, width: 22, height: 16, rx: 2.5}),
        s("path", {d: "M-11 -7 0 2 11 -7"}));
}

export function createFx(layer, posOf) {
    const active = new Set();
    let stepMark = null, trail = null;

    function pulse(devId, cls = "") {
        const p = posOf(devId);
        if (!p) return;
        const ring = s("circle", {class: `itl-pulse ${cls}`.trim(), cx: p.x, cy: p.y, r: 30});
        layer.append(ring);
        setTimeout(() => ring.remove(), 900);
    }

    function drawTrail(path, cls = "") {
        const points = path.map(posOf).filter(Boolean);
        if (points.length < 2) return null;
        const line = s("polyline", {class: `itl-trail ${cls}`.trim(), points: points.map(p => `${p.x},${p.y}`).join(" ")});
        layer.prepend(line);
        return line;
    }

    /**
     * Zərfi cihazların ardıcıllığı üzrə aparır. opts: {ok, speed (px/s), cls}
     * Promise: animasiya bitəndə (və ya ləğv ediləndə) həll olunur.
     */
    function animate(path, {ok = true, speed = 520, cls = "", onArrive} = {}) {
        const ids = path.filter(id => posOf(id));
        if (ids.length < 2) { if (ids.length) pulse(ids[0], ok ? "is-ok" : "is-err"); return Promise.resolve(); }
        if (active.size >= MAX_ACTIVE) return Promise.resolve();
        const line = drawTrail(ids, ok ? "is-ok" : "is-err");
        if (reduced() || typeof requestAnimationFrame !== "function") {
            ids.forEach((id, i) => setTimeout(() => { pulse(id, i === ids.length - 1 && !ok ? "is-err" : "is-ok"); onArrive?.(i); }, i * 60));
            setTimeout(() => line?.remove(), 2600);
            return Promise.resolve();
        }
        return new Promise(resolve => {
            const pkt = envelope(`${cls} ${ok ? "" : "is-err"}`);
            layer.append(pkt);
            const job = {cancel: false};
            active.add(job);
            let seg = 0, t0 = performance.now();
            const finish = () => {
                active.delete(job);
                pkt.classList.add("is-done");
                setTimeout(() => { pkt.remove(); line?.remove(); }, ok ? 500 : 1400);
                resolve();
            };
            pulse(ids[0], "is-ok");
            const frame = now => {
                if (job.cancel || !pkt.isConnected) { active.delete(job); pkt.remove(); line?.remove(); resolve(); return; }
                const a = posOf(ids[seg]), b = posOf(ids[seg + 1]);
                if (!a || !b) { finish(); return; }
                const dur = Math.max(260, (Math.hypot(b.x - a.x, b.y - a.y) / speed) * 1000);
                const t = Math.min(1, (now - t0) / dur);
                const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
                pkt.setAttribute("transform", `translate(${(a.x + (b.x - a.x) * e).toFixed(1)} ${(a.y + (b.y - a.y) * e).toFixed(1)})`);
                if (t >= 1) {
                    seg++;
                    t0 = now;
                    const last = seg >= ids.length - 1;
                    pulse(ids[seg], last && !ok ? "is-err" : "is-ok");
                    onArrive?.(seg);
                    if (last) { finish(); return; }
                }
                requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
            job.stop = () => { job.cancel = true; };
        });
    }

    /** Simulyasiya rejimi: i-ci hop vurğulanır, zərf həmin cihazın üstündə dayanır. */
    function showStep(path, i, {ok = true} = {}) {
        clearStep();
        const ids = path.filter(id => posOf(id));
        if (!ids.length) return;
        const idx = Math.max(0, Math.min(ids.length - 1, i));
        const p = posOf(ids[idx]);
        trail = drawTrail(ids, "is-step");
        const done = ids.slice(0, idx + 1).map(posOf);
        const doneLine = done.length > 1 ? s("polyline", {class: "itl-trail is-done", points: done.map(q => `${q.x},${q.y}`).join(" ")}) : null;
        const pkt = envelope(ok ? "is-hold" : "is-hold is-err");
        pkt.setAttribute("transform", `translate(${p.x} ${p.y - 46})`);
        stepMark = s("g", {class: "itl-step"}, doneLine, s("circle", {class: `itl-step-ring ${ok ? "" : "is-err"}`.trim(), cx: p.x, cy: p.y, r: 40}), pkt);
        layer.append(stepMark);
    }

    function clearStep() {
        stepMark?.remove(); trail?.remove();
        stepMark = trail = null;
    }

    return {
        pulse, animate, showStep, clearStep,
        busy: () => active.size > 0,
        clear() { for (const job of active) job.cancel = true; active.clear(); clearStep(); clear(layer); },
    };
}
