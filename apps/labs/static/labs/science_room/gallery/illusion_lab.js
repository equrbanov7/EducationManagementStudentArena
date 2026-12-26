// «İllüziyalar otağı»nın yoxlama pəncərəsi: öz cavabını ver → sürgü və ya ölçü aləti ilə yoxla → səbəbini oxu.
// Heç nə özbaşına hərəkət etmir: şəkil yalnız ziyarətçinin əli ilə dəyişir. Bal yoxdur, cavab heç yerə göndərilmir və saxlanmır.
import {el} from "../shared/dom.js";
import {GEO, onBoard} from "./exhibit_illusions_art.js";

export const HALL = "illusions";
const SNAP = 14, PROBE = 26;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** Dama xanasının hərf düşməyən nöqtəsi. */
const beside = ([i, j]) => onBoard(i + 0.2, j + 0.72);
const middle = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
/** Alətin iki dayanacağı: müqayisə olunan hissələrin mərkəzi. */
export function stopsOf(tool) {
    if (tool.type === "span") return [middle(tool.a), middle(tool.b)];
    if (tool.type === "ring") return [tool.a, tool.b];
    return tool.points || [beside(GEO.checker.a), beside(GEO.checker.b)];
}
/** Alətin açıqlığı birinci hissəyə görə qurulur və sonra dəyişmir. */
export const openingOf = tool => (tool.type === "ring" ? tool.r * 2 : Math.hypot(tool.a[1][0] - tool.a[0][0], tool.a[1][1] - tool.a[0][1]));
/** Kətanın görünən (object-fit: contain) hissəsinə görə ekran nöqtəsi → şəklin nöqtəsi. */
export function pointIn(rect, [w, h], x, y) {
    const k = Math.min(rect.width / w, rect.height / h) || 1;
    return [(x - rect.left - (rect.width - w * k) / 2) / k, (y - rect.top - (rect.height - h * k) / 2) / k, k];
}
const hex = c => `#${c.map(v => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export function createIllusionLab(host) {
    let game = null;
    const button = work => (host.hall?.()?.id === HALL && work?.lab ? el("button.gx-btn.is-primary", {onclick: e => open(work, e.currentTarget), "aria-haspopup": "dialog"}, "Yoxla") : null);
    function open(work, from) {
        if (game) return;
        host.stopTour?.();
        game = inspect(work, host, () => { game = null; if (from?.isConnected) from.focus({preventScroll: true}); });
    }
    return {button, hallChanged() { game?.close(); }, destroy() { game?.close(); }};
}

function inspect(work, host, onClose) {
    const {lab} = work, tool = lab.tool, stops = tool ? stopsOf(tool) : [], [w, h] = work.size, seen = [null, null];
    const state = {k: 0, t: 0, phase: "look"};
    let at = stops[0] ? [...stops[0]] : null, answered = false, shown = false, closed = false, glide = 0, clock = 0, left = 0;

    // ── quruluş ───────────────────────────────────────────────────────────
    const canvas = el("canvas.gx-ill-canvas", {width: w, height: h, role: "img", "aria-label": work.title}), g = canvas.getContext("2d", {willReadFrequently: Boolean(tool)});
    const verdict = el("p.gx-ill-mine", {role: "status"}), reading = el("p.gx-ill-reading", {role: "status"});
    const options = lab.options.map(text => el("button.gx-btn", {"aria-pressed": "false", onclick: () => answer(text)}, text));
    const inputs = (lab.sliders || []).map(slider => {
        const input = el("input", {type: "range", min: slider.min, max: slider.max, step: slider.step, value: 0, "aria-label": slider.label, oninput: () => slide(slider, Number(input.value))});
        const node = el("div.gx-ill-slider", {}, el("span", {"aria-hidden": "true"}, slider.label), input, el("div.gx-ill-ends", {"aria-hidden": "true"}, slider.ends.map(text => el("small", {}, text))));
        return {slider, input, node};
    });
    const pair = tool?.type === "probe" ? el("canvas.gx-ill-pair", {width: 320, height: 72, role: "img", hidden: true, "aria-label": "Ölçülən iki rəng yan-yana, aralarında sərhəd çəkilməyib"}) : null;
    const jumps = tool ? tool.names.map((name, i) => el("button.gx-btn", {onclick: () => travel(i)}, `${name[0].toLocaleUpperCase("az")}${name.slice(1)}`)) : [];
    const measure = tool ? el("div.gx-ill-tool", {}, el("strong", {}, tool.what), el("p.gx-note", {}, tool.type === "probe" ? "Halqanı şəklin üstündə gəzdirin və ya düyməni basın." : "Aləti şəklin üstündə sürüşdürün və ya düymə ilə aparın. Açıqlığı dəyişmir."), el("div.gx-ill-row", {role: "group", "aria-label": `${tool.what}: hara aparılsın`}, jumps), pair, reading) : null;
    const timerBtn = lab.timer ? el("button.gx-btn.is-primary", {onclick: () => (clock ? stop() : begin())}, "Başla") : null, seconds = el("strong.gx-ill-clock", {hidden: true, "aria-hidden": "true"});
    const timer = lab.timer ? el("div.gx-ill-tool", {}, el("p", {}, `«Başla» düyməsini basın və ${lab.timer} saniyə narın ortasındakı nöqtəyə baxın. Sonra şəkil boş vərəqlə əvəz olunacaq: gözünüzü nöqtədən çəkməyin.`), el("div.gx-ill-row", {}, timerBtn, seconds), reading) : null;
    const truthBtn = el("button.gx-btn", {onclick: () => { inputs.forEach(({slider, input}) => { if (slider.reveal !== undefined) { input.value = slider.reveal; slide(slider, slider.reveal); } }); reveal(); }}, "Cavabı göstər");
    const resetBtn = el("button.gx-btn", {onclick: reset}, "Əvvəlki vəziyyət");
    const check = el("section.gx-ill-step", {hidden: true, "aria-label": "Yoxlama"}, el("h4", {tabIndex: -1}, lab.timer ? "İndi baxın" : tool ? "İndi ölçün" : "İndi yoxlayın"), measure, inputs.map(i => i.node), timer, el("div.gx-ill-row", {}, truthBtn, lab.timer ? null : resetBtn));
    const truth = el("section.gx-ill-step.gx-ill-truth", {hidden: true, "aria-label": "Nəticə və izah"}, el("h4", {}, "Həqiqət"), el("p.gx-ill-found", {}, lab.found), el("h4", {}, "Göz niyə aldanır?"), el("p", {}, lab.why));
    const stage = el("div.gx-ill-stage", {}, canvas);
    const panel = el("div.gx-ill-panel", {}, lab.warn ? el("p.gx-ill-warn", {}, "Naxış güclüdür. Baş gicəllənirsə və ya göz yorulursa, baxmayın, pəncərəni bağlayın.") : null,
        el("section.gx-ill-step", {"aria-label": "Sual"}, el("h4", {id: "gx-ill-ask"}, lab.ask), el("div.gx-ill-row", {role: "group", "aria-labelledby": "gx-ill-ask"}, options), verdict), check, truth);
    const box = el("dialog.gx-ill", {"aria-label": `${work.title}: yoxlama`}, el("header.gx-ill-head", {}, el("h3", {}, work.title), el("button.gx-x", {"aria-label": "Yoxlamanı bağla", onclick: () => close()}, "×")), stage, panel);

    // ── çəkmə ─────────────────────────────────────────────────────────────
    function draw() {
        g.save(); work.draw(g, w, h, state); g.restore();
        if (!answered || !tool) return;
        if (tool.type === "probe") sample();
        overlay();
    }
    const stroke = (run, wide) => { for (const [c, lw] of [["#ffffff", wide + 6], ["#111111", wide]]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); run(); g.stroke(); } };
    function overlay() {
        const [x, y] = at; g.save(); g.lineCap = "round"; g.lineJoin = "round";
        if (tool.type === "span") {
            const [p, q] = tool.a, [mx, my] = stops[0], long = openingOf(tool), ux = (q[0] - p[0]) / long, uy = (q[1] - p[1]) / long, a = [p[0] - mx + x, p[1] - my + y], b = [q[0] - mx + x, q[1] - my + y], jaw = 38;
            stroke(() => { for (const e of [a, b]) { g.moveTo(e[0] - uy * jaw, e[1] + ux * jaw); g.lineTo(e[0] + uy * jaw, e[1] - ux * jaw); } g.moveTo(a[0] - uy * jaw, a[1] + ux * jaw); g.lineTo(b[0] - uy * jaw, b[1] + ux * jaw); }, 5);
        } else stroke(() => { const r = tool.type === "ring" ? tool.r : PROBE; g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }, tool.type === "ring" ? 5 : 6);
        g.restore();
    }
    const near = i => Math.hypot(at[0] - stops[i][0], at[1] - stops[i][1]) < 0.5;
    /** Rəng ölçən: rəqəm kətanın öz pikselindən oxunur, mətnə əvvəlcədən yazılmır. */
    function sample() {
        const read = ([x, y]) => [...g.getImageData(clamp(Math.round(x), 0, w - 1), clamp(Math.round(y), 0, h - 1), 1, 1).data].slice(0, 3), colour = read(at), here = stops.findIndex((_, i) => near(i));
        if (here >= 0) seen[here] = colour;
        reading.textContent = `${here >= 0 ? `${cap(tool.names[here])}: ` : "Bu nöqtə: "}${hex(colour)}`;
        if (seen[0] && seen[1]) {
            const same = hex(seen[0]) === hex(seen[1]), c = pair.getContext("2d"); c.fillStyle = hex(seen[0]); c.fillRect(0, 0, 160, 72); c.fillStyle = hex(seen[1]); c.fillRect(160, 0, 160, 72); pair.hidden = false;
            if (here >= 0) reading.textContent = `${cap(tool.names[0])} ${hex(seen[0])}, ${tool.names[1]} ${hex(seen[1])}: ${same ? "rəng eynidir." : "rənglər fərqlidir."}`;
        }
    }
    const cap = s => `${s[0].toLocaleUpperCase("az")}${s.slice(1)}`;
    function report() {
        if (!tool || tool.type === "probe") return;
        const size = Math.round(openingOf(tool)), here = stops.findIndex((_, i) => near(i));
        reading.textContent = here < 0 ? `Açıqlıq: ${size} vahid.` : here ? `${cap(tool.names[1])}: alət tam düz gəlir, ${size} vahid.` : `${cap(tool.names[0])}: ${size} vahid.`;
    }
    /** Ziyarətçi ikinci hissəni də ölçübsə, izah açılır. */
    function settle() { draw(); report(); if (tool.type === "probe" ? seen[0] && seen[1] : near(1)) reveal(); }

    // ── gediş ─────────────────────────────────────────────────────────────
    function answer(text) {
        options.forEach(b => b.setAttribute("aria-pressed", String(b.textContent === text)));
        verdict.textContent = `Cavabınız: «${text}».`;
        if (answered) return;
        answered = true; check.hidden = false;
        if (tool) { canvas.tabIndex = 0; canvas.setAttribute("role", "application"); canvas.setAttribute("aria-label", `${work.title}. ${tool.what}: oxlarla aparın, Shift ilə iri addım.`); canvas.classList.add("has-tool"); draw(); report(); }
        const title = check.querySelector("h4"); title.focus({preventScroll: true}); check.scrollIntoView?.({block: "nearest", behavior: host.calm ? "auto" : "smooth"});
    }
    function slide(slider, value) {
        state[slider.key] = value; draw();
        const input = inputs.find(i => i.slider === slider).input, full = slider.reveal !== undefined && value >= slider.reveal - 0.001;
        if (slider.max > 1) input.setAttribute("aria-valuetext", `${value} addım`); else input.setAttribute("aria-valuetext", value <= slider.min ? slider.ends[0] : value >= slider.max ? slider.ends[1] : `${Math.round(((value - slider.min) / (slider.max - slider.min)) * 100)} faiz`);
        if (full || (slider.reveal === undefined && (value === slider.min || value === slider.max) && value !== 0)) reveal();
    }
    function reveal() {
        if (shown || !answered) return;
        shown = true; truth.hidden = false; truthBtn.hidden = true; host.announce?.(lab.found);
        truth.scrollIntoView?.({block: "nearest", behavior: host.calm ? "auto" : "smooth"});
    }
    function reset() {
        cancelAnimationFrame(glide); inputs.forEach(({slider, input}) => { input.value = 0; state[slider.key] = 0; input.removeAttribute("aria-valuetext"); });
        if (tool) at = [...stops[0]];
        draw(); report();
    }
    /** Düymə basılanda alət hissəyə sürüşür; hərəkət azaldılıbsa, dərhal keçir. */
    function travel(i) {
        cancelAnimationFrame(glide);
        const from = [...at], to = stops[i], start = performance.now(), time = host.calm ? 0 : 650;
        const frame = now => {
            const u = time ? clamp((now - start) / time, 0, 1) : 1, e = u * u * (3 - 2 * u);
            at = u < 1 ? [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e] : [...to];
            if (closed) return;
            if (u < 1) { draw(); glide = requestAnimationFrame(frame); } else settle();
        };
        frame(start);
    }
    function move(x, y) {
        at = [clamp(x, 0, w), clamp(y, 0, h)];
        const stop = stops.find(s => Math.hypot(s[0] - at[0], s[1] - at[1]) < SNAP);
        if (stop && tool.type !== "probe") at = [...stop];
        settle();
    }

    // ── sonrakı təsvir: vaxtı ziyarətçi başladır və dayandırır ────────────────
    function begin() {
        state.phase = "look"; left = lab.timer; seconds.hidden = false; timerBtn.textContent = "Dayandır"; reading.textContent = "Nöqtəyə baxın."; draw(); tickText();
        clock = setInterval(() => { left -= 1; tickText(); if (left > 0) return; clearInterval(clock); clock = 0; seconds.hidden = true; state.phase = "blank"; draw(); timerBtn.textContent = "Yenidən bax"; reading.textContent = "Nöqtəyə baxmağa davam edin. Bir neçə saniyədən sonra «Cavabı göstər» düyməsini basa bilərsiniz."; }, 1000);
    }
    const tickText = () => { seconds.textContent = `${left} saniyə`; };
    function stop() { clearInterval(clock); clock = 0; seconds.hidden = true; state.phase = "look"; draw(); timerBtn.textContent = "Başla"; reading.textContent = "Dayandırıldı."; }

    // ── siçan, barmaq, klaviatura ─────────────────────────────────────────
    if (tool) {
        let grip = null;
        const place = e => pointIn(canvas.getBoundingClientRect(), [w, h], e.clientX, e.clientY);
        canvas.addEventListener("pointerdown", e => {
            if (!answered || e.button) return;
            cancelAnimationFrame(glide); canvas.setPointerCapture?.(e.pointerId); canvas.focus({preventScroll: true});
            const [x, y] = place(e); grip = tool.type === "probe" ? [0, 0] : [at[0] - x, at[1] - y];      // xətkeş toxunulan yerə tullanmır
            if (tool.type === "probe") move(x, y);
        });
        canvas.addEventListener("pointermove", e => { if (grip) { const [x, y] = place(e); move(x + grip[0], y + grip[1]); } });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(name => canvas.addEventListener(name, () => { grip = null; }));
        canvas.addEventListener("keydown", e => {
            const way = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
            if (!way || !answered) return;
            const pace = e.shiftKey ? 60 : 20; e.preventDefault(); cancelAnimationFrame(glide); move(at[0] + way[0] * pace, at[1] + way[1] * pace);
        });
    }
    box.addEventListener("keydown", e => e.stopPropagation());           // 3D zalın düymələri işləməsin
    function close() {
        if (closed) return;
        closed = true; clearInterval(clock); cancelAnimationFrame(glide); if (box.open) box.close(); box.remove(); onClose();
    }
    box.addEventListener("close", close);
    host.root.append(box); draw(); box.showModal(); options[0].focus({preventScroll: true});
    return {close};
}
