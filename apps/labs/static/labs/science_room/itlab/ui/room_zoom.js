// İT laboratoriyası — «Server otağı» səhnəsinin böyütmə / sürüşdürməsi (təkər, sürükləmə, düymələr, klaviatura).
// Səhnə bir <g> qrupudur; yalnız onun transform atributu dəyişir (60 fps üçün yenidən çəkmə yoxdur).
// --itl-rack-inv (1/miqyas) və data-lod (far | mid | near) CSS-ə ötürülür: uzaqdan xırda yazılar gizlənir.

const K_MIN = 0.08, K_MAX = 6;

export function createZoom(svg, world, getSize, onScale) {
    const st = {k: 1, tx: 0, ty: 0, fitted: true};
    let raf = 0;
    const rect = () => svg.getBoundingClientRect();

    function apply() {
        raf = 0;
        world.setAttribute("transform", `translate(${st.tx.toFixed(2)} ${st.ty.toFixed(2)}) scale(${st.k.toFixed(4)})`);
        svg.style.setProperty("--itl-rack-inv", (1 / st.k).toFixed(4));
        const lod = st.k < 0.42 ? "far" : st.k < 1.05 ? "mid" : "near";
        if (svg.dataset.lod !== lod) svg.dataset.lod = lod;
        onScale?.(st.k);
    }
    const schedule = () => { if (!raf) raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(apply) : setTimeout(apply, 16); };

    /** left / right — kənarlarda boş saxlanan piksel: solda rəf adları (ölçüsü miqyasdan asılı deyil), sağda açıq HUD paneli. */
    function box(x, y, w, h, pad = 0.04, left = 0, right = 0) {
        const r = rect();
        if (!r.width || !r.height || !w || !h) return;
        const width = Math.max(120, r.width - left - right);
        st.k = Math.max(K_MIN, Math.min(K_MAX, Math.min(width / w, r.height / h) * (1 - pad)));
        st.tx = left + (width - w * st.k) / 2 - x * st.k;
        st.ty = (r.height - h * st.k) / 2 - y * st.k;
        schedule();
    }
    function fit() {
        const size = getSize();
        st.fitted = true;
        const small = rect().width < 760;
        box(size.x || 0, size.y || 0, size.w, size.h, 0.04, size.labelPx || 0, small ? 0 : size.right?.() || 0);
    }
    function zoomAt(cx, cy, factor) {
        const k = Math.max(K_MIN, Math.min(K_MAX, st.k * factor));
        const f = k / st.k;
        st.tx = cx - (cx - st.tx) * f;
        st.ty = cy - (cy - st.ty) * f;
        st.k = k;
        st.fitted = false;
        schedule();
    }
    function zoomBy(factor) {
        const r = rect();
        zoomAt(r.width / 2, r.height / 2, factor);
    }
    function panBy(dx, dy) { st.tx += dx; st.ty += dy; st.fitted = false; schedule(); }
    function focus(x, y, w, h, pad = 0.3) { st.fitted = false; box(x - w * pad / 2, y - h * pad / 2, w * (1 + pad), h * (1 + pad), 0.02); }
    /** Ekran koordinatı → səhnə koordinatı. */
    function toScene(clientX, clientY) {
        const r = rect();
        return {x: (clientX - r.left - st.tx) / st.k, y: (clientY - r.top - st.ty) / st.k};
    }

    const onWheel = ev => {
        ev.preventDefault();
        const r = rect();
        const unit = ev.deltaMode === 1 ? 32 : 1;
        if (ev.shiftKey) return panBy(-ev.deltaY * unit, 0);
        zoomAt(ev.clientX - r.left, ev.clientY - r.top, Math.exp(-ev.deltaY * unit * (ev.ctrlKey ? 0.01 : 0.0016)));
    };
    let pan = null;
    const onDown = ev => {
        const bg = !ev.target.closest?.(".itl-rack-dev, .itl-rack-port, .itl-rack-cable, .itl-rack-slot, [data-act]");
        if (!(ev.button === 1 || (ev.button === 0 && bg))) return;
        pan = {x: ev.clientX, y: ev.clientY, id: ev.pointerId, moved: false};
    };
    const onMove = ev => {
        if (!pan || ev.pointerId !== pan.id) return;
        const dx = ev.clientX - pan.x, dy = ev.clientY - pan.y;
        if (!pan.moved && Math.hypot(dx, dy) < 4) return;
        if (!pan.moved) { pan.moved = true; try { svg.setPointerCapture(pan.id); } catch (err) { /* jsdom */ } svg.classList.add("is-panning"); }
        pan.x = ev.clientX; pan.y = ev.clientY;
        panBy(dx, dy);
    };
    const onUp = ev => {
        if (!pan || ev.pointerId !== pan.id) return;
        if (pan.moved) { try { svg.releasePointerCapture(pan.id); } catch (err) { /* jsdom */ } svg.classList.remove("is-panning"); }
        pan = null;
    };
    const onKey = ev => {
        if (ev.target !== svg) return;
        const step = 80;
        if (ev.key === "+" || ev.key === "=") zoomBy(1.25);
        else if (ev.key === "-" || ev.key === "_") zoomBy(0.8);
        else if (ev.key === "0") fit();
        else if (ev.key === "ArrowLeft") panBy(step, 0);
        else if (ev.key === "ArrowRight") panBy(-step, 0);
        else if (ev.key === "ArrowUp") panBy(0, step);
        else if (ev.key === "ArrowDown") panBy(0, -step);
        else return;
        ev.preventDefault();
    };
    svg.addEventListener("wheel", onWheel, {passive: false});
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("keydown", onKey);
    let ro = null;
    if (typeof ResizeObserver === "function") {
        ro = new ResizeObserver(() => { if (st.fitted) fit(); });
        ro.observe(svg);
    }
    return {
        state: st, fit, zoomBy, zoomAt, panBy, focus, toScene, apply: schedule,
        wasPan: () => !!pan?.moved,
        dispose() {
            svg.removeEventListener("wheel", onWheel);
            svg.removeEventListener("pointerdown", onDown);
            svg.removeEventListener("pointermove", onMove);
            svg.removeEventListener("pointerup", onUp);
            svg.removeEventListener("pointercancel", onUp);
            svg.removeEventListener("keydown", onKey);
            ro?.disconnect();
        },
    };
}
