// «Gecə muzeyi»: zal qaralır, əsərlərə fənər işığı ilə baxılır. Səhnənin üstündə bir örtük var: ortasında işıq dairəsi olan hazır qradiyent.
// İşıq yalnız `transform` ilə yer dəyişir, ona görə 3D kadr ağırlaşmır. Xatirə zalında və «Siyahı»da yoxdur; hərəkəti az istəyəndə sadə qaralmadır.
import {el} from "../shared/dom.js";

const BAR = 64, NARROW = 760, HINT_MS = 7000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const TURN = {ArrowLeft: 0.3, a: 0.3, ArrowRight: 0.7, d: 0.7, ArrowUp: 0.5, w: 0.5, ArrowDown: 0.5, s: 0.5, PageUp: 0.5, PageDown: 0.5, Home: 0.5, End: 0.5};

/** İşıq dairəsinin radiusu, piksel. */
export const radiusOf = (w, h) => Math.round(clamp(Math.min(w, h) * 0.26, 110, 260));
/** Kart açıq olanda əsərin durduğu yer (0…1) və işığın böyüməsi. hall3d.js əsəri kartın örtmədiyi sahənin ortasına gətirir. */
export function aimOf(w, h, cardW, cardH) {
    const side = w > NARROW, freeW = side ? w - cardW : w, freeH = side ? h - BAR : h - cardH;
    return {x: freeW / 2 / w, y: freeH / 2 / h, k: clamp((Math.min(freeW, freeH) * 0.62) / radiusOf(w, h), 1, 2.4)};
}

export function createNight(host) {
    const {root, main} = host, stage = main.querySelector(".gx-stage"), coarse = window.matchMedia?.("(pointer: coarse)").matches;
    const button = el("button.gx-btn", {onclick: toggle, "aria-pressed": "false", title: "Zalı qaranlıqda, fənər işığı ilə gəzin"}, "Gecə muzeyi");
    const layer = el(`div.gx-night${host.calm ? ".is-calm" : ""}`, {"aria-hidden": "true", hidden: true}, el("i"));
    const hint = el("p", {}, host.calm ? "Zalın işığı azaldılıb." : coarse ? "Fənər barmağınızın ardınca gedir." : "Fənər siçanın və oxların ardınca gedir.");
    const panel = el("div.gx-night-bar", {hidden: true}, hint, el("button.gx-btn", {onclick: () => finish(true)}, "İşıqları yandır"));
    const beam = layer.firstElementChild;
    let on = false, frame = 0, spot = {x: 0.5, y: 0.5, k: 1, glide: false}, timer = 0;
    stage.after(layer, panel);

    const allowed = () => !host.hall()?.solemn && root.dataset.view !== "list";
    /** Kadrda ən çox bir dəfə yazılır; hesablamanı brauzerin qrafik qatı görür. */
    function put(next) {
        spot = {...spot, glide: false, ...next};
        if (host.calm || !on) return;
        frame ||= requestAnimationFrame(() => {
            frame = 0; beam.classList.toggle("is-gliding", spot.glide);
            for (const key of ["x", "y", "k"]) beam.style.setProperty(`--gx-${key}`, spot[key].toFixed(4));
        });
    }
    const centre = () => put({x: 0.5, y: 0.46, k: 1, glide: true});
    function follow(e) {
        const r = main.getBoundingClientRect();
        if (r.width && r.height) put({x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1)});
    }
    function size() { const r = radiusOf(main.clientWidth || 1, main.clientHeight || 1); beam.style.setProperty("--gx-r", `${r}px`); if (root.classList.contains("has-card")) settle(); }
    /** Kart açılanda işıq əsərin üstünə gəlir və genişlənir, bağlananda yenidən daralır. */
    function settle() {
        const card = main.querySelector(".gx-card");
        if (!card || card.hidden) { put({k: 1, glide: true}); return; }
        put({...aimOf(main.clientWidth || 1, main.clientHeight || 1, card.offsetWidth, card.offsetHeight), glide: true});
    }
    const key = e => {
        if (e.ctrlKey || e.metaKey || e.altKey || !stage.contains(e.target) || root.classList.contains("has-card")) return;
        const x = TURN[e.key.length === 1 ? e.key.toLowerCase() : e.key];
        if (x === undefined || (e.type === "keydown" && e.repeat)) return;
        if (e.type === "keyup") centre(); else put({x, y: 0.46, k: 1, glide: true});
    };
    const press = e => { if (e.target.closest?.(".gx-controls")) centre(); };       // «İrəli» / «Geri» və sürgü: işıq yolun ortasına düşür
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
    let carded = false;
    const eye = new MutationObserver(() => {
        sync();
        const now = root.classList.contains("has-card");
        if (on && (now || carded)) settle();
        carded = now;
    });
    eye.observe(root, {attributes: true, attributeFilter: ["class", "data-view"]});

    function sync() { const ok = allowed(); if (button.hidden === ok) button.hidden = !ok; if (!ok && on) finish(); }
    function toggle() { if (on) finish(true); else begin(); }
    function begin() {
        if (on || !allowed()) return;
        on = true; layer.hidden = panel.hidden = hint.hidden = false; root.classList.add("is-night"); button.setAttribute("aria-pressed", "true");
        carded = root.classList.contains("has-card"); size(); if (!carded) centre();
        if (!host.calm) { stage.addEventListener("pointermove", follow, {passive: true}); stage.addEventListener("pointerdown", follow, {passive: true}); main.addEventListener("keydown", key, true); main.addEventListener("keyup", key, true); main.addEventListener("pointerdown", press, true); watcher?.observe(main); }
        timer = setTimeout(() => { hint.hidden = true; }, HINT_MS);
        host.scene?.()?.canvas?.focus({preventScroll: true});
        host.ctx?.announce?.(`Gecə muzeyi açıldı. ${hint.textContent}`);
    }
    /** back: istifadəçi özü bağladı, fokus zala qayıdır. */
    function finish(back = false) {
        if (!on) return;
        on = false; clearTimeout(timer); cancelAnimationFrame(frame); frame = 0; watcher?.disconnect();
        layer.hidden = panel.hidden = true; root.classList.remove("is-night"); button.setAttribute("aria-pressed", "false");
        stage.removeEventListener("pointermove", follow); stage.removeEventListener("pointerdown", follow); main.removeEventListener("keydown", key, true); main.removeEventListener("keyup", key, true); main.removeEventListener("pointerdown", press, true);
        if (back) { host.scene?.()?.canvas?.focus({preventScroll: true}); host.ctx?.announce?.("Zalın işıqları yandı."); }
    }
    /** Gecə bir zaldan o birinə keçəndə davam edir; xatirə zalında özü sönür. */
    function hallChanged() { sync(); if (on) centre(); }
    sync();
    return {button, hallChanged, get on() { return on; }, destroy() { finish(); eye.disconnect(); layer.remove(); panel.remove(); button.remove(); }};
}
