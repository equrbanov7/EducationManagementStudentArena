// «Detalı tap» — tapşırığı oxuyub tablonun üstündə detalı axtarmaq oyunu. Tapşırıqlar find_data.js-dədir, hansı zalda varsa, düymə orada görünür.
// Hər şey brauzerdə qalır: serverə bal göndərilmir, ən yaxşı nəticə otağın adi vəziyyəti ilə saxlanılır (host.saved.find).
import {el} from "../shared/dom.js";
import {findsOf} from "./find_data.js";

export const ROUND = 6, MISSES = 2, MAX_ZOOM = 8;
const STARS = 3, TAP = 12, MOVED = 8;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

// ── qaydalar (DOM-suz) ────────────────────────────────────────────────────────
/** Nöqtə hədəfdən nə qədər uzaqdır: 1-dən kiçik və ya bərabər → üstündədir. ratio = şəklin hündürlüyü / eni, slack = barmaq üçün əlavə (enin hissəsi). */
export function reach(task, x, y, ratio, slack = 0) {
    return Math.hypot((x - task.x) / (task.r + slack), ((y - task.y) * ratio) / (task.r * (task.tall || 1) + slack));
}
/** Toxunuşun nəticəsi: "hit", "near" (yaxındır) və ya "miss". */
export function judge(task, x, y, ratio, slack = 0) {
    if (reach(task, x, y, ratio, slack) <= 1) return "hit";
    return Math.hypot(x - task.x, (y - task.y) * ratio) <= task.r * Math.max(1, task.tall || 1) + 0.09 ? "near" : "miss";
}
/** Kiçik ekranda barmaq üçün dözüm: ekranda ən azı TAP piksel, amma şəklin eninin 2 %-indən çox yox. */
export const slackOf = (task, width) => clamp(TAP / Math.max(1, width) - task.r, 0, 0.02);
/** 3 ulduz — ilk cəhddən, 2 — bir səhvlə, 1 — çox cəhd və ya ipucu ilə, 0 — yeri göstərilib. */
export const starsOf = ({misses = 0, hints = 0, shown = false}) => (shown ? 0 : hints || misses >= MISSES ? 1 : misses ? 2 : STARS);
/** İpucu dairəsi: hədəf içindədir, amma mərkəzdə deyil; hər addımda daralır. rnd — 0…1. */
export function hintArea(task, step, ratio, rnd = Math.random) {
    const size = task.r * Math.max(1, task.tall || 1), r = Math.max(size * (step > 1 ? 1.5 : 2.4), step > 1 ? 0.11 : 0.22);
    const turn = rnd() * Math.PI * 2, off = (r - size) * 0.75 * rnd();
    return {x: task.x + Math.cos(turn) * off, y: task.y + (Math.sin(turn) * off) / ratio, r};
}
/** Bir oyunun tapşırıqları: əvvəl tapılmayanlar, eyni tablo yalnız başqası qalmayanda təkrarlanır. */
export function planRound(tasks, found = [], rnd = Math.random, size = ROUND) {
    const known = new Set(found), mixed = tasks.map(task => ({task, order: (known.has(task.key) ? 1 : 0) + rnd()})).sort((a, b) => a.order - b.order).map(x => x.task);
    const out = [], used = new Set();
    for (const task of mixed) if (out.length < size && !used.has(task.work)) { out.push(task); used.add(task.work); }
    for (const task of mixed) if (out.length < size && !out.includes(task)) out.push(task);
    return out;
}
/** Saxlanan vəziyyət: {best: {zal: ulduz}, found: {zal: [tapşırıq açarları]}} — pozuq dəyərlər atılır. */
export function cleanSaved(saved) {
    const plain = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {}), src = plain(saved), best = {}, found = {};
    for (const [id, n] of Object.entries(plain(src.best)).slice(0, 40)) if (id.length < 64 && Number.isInteger(n) && n > 0 && n <= ROUND * STARS) best[id] = n;
    for (const [id, keys] of Object.entries(plain(src.found)).slice(0, 40)) if (id.length < 64 && Array.isArray(keys)) { const real = new Set(findsOf(id).map(t => t.key)), list = [...new Set(keys)].filter(k => real.has(k)); if (list.length) found[id] = list; }
    return {best, found};
}
const starText = n => "★".repeat(n) + "☆".repeat(STARS - n);
const stars = n => el("span.gx-find-stars", {}, el("span", {"aria-hidden": "true"}, starText(n)), el("span.sr-visually-hidden", {}, `${STARS} ulduzdan ${n}`));

// ── oyun ──────────────────────────────────────────────────────────────────────
export function createFind(host) {
    const saved = cleanSaved(host.saved?.find);
    const button = el("button.gx-btn", {onclick: open, hidden: true, title: "Tapşırığı oxuyun, tablonu böyüdün və detalı tapın"}, "Detalı tap");
    let game = null;

    /** Bu zalda oynana bilən tapşırıqlar: əsər divardadır və şəkli dəyişdirilməyib (dəyişibsə, koordinat düz gəlməz). */
    function tasks() {
        const hall = host.hall();
        if (!hall || hall.solemn) return [];
        const byKey = new Map(host.works().filter(w => w.key).map(w => [w.key, w]));
        return findsOf(hall.id).filter(t => { const work = byKey.get(t.work); return work && work.ratio > 0 && host.imageUrl(work); }).map(t => ({...t, art: byKey.get(t.work)}));
    }
    function hallChanged() { game?.close(); button.hidden = tasks().length < ROUND; }
    function open() {
        if (game || tasks().length < ROUND) return;
        host.stopTour?.(); host.hide?.();
        game = play({tasks: tasks(), hallId: host.hall().id, saved, host, onClose: () => { game = null; if (button.isConnected && !button.hidden) button.focus(); }});
    }
    hallChanged();
    return {button, hallChanged, save: () => saved, destroy() { game?.close(); button.remove(); }};
}

function play({tasks, hallId, saved, host, onClose}) {
    let plan = [], at = 0, results = [], turn = null, area = null, ready = false, closed = false;
    let k = 1, x = 0, y = 0, aim = {x: 0.5, y: 0.5}, fit = {w: 1, h: 1, W: 1, H: 1};

    const count = el("strong"), ask = el("h3", {id: "gx-find-ask", tabIndex: -1}), art = el("p.gx-find-art"), sum = el("span.gx-find-sum");
    const pic = el("div.gx-find-pic"), marks = el("div.gx-find-marks", {"aria-hidden": "true"}), aimer = el("i.gx-find-aim", {hidden: true, "aria-hidden": "true"});
    const view = el("div.gx-find-view", {tabIndex: 0, role: "application", "aria-labelledby": "gx-find-ask", "aria-describedby": "gx-find-keys"}, pic);
    const say = el("p.gx-find-say", {role: "status"}), extra = el("div.gx-find-extra");
    const percent = el("span.gx-find-zoom", {}, "100%");
    const zoomOut = el("button.gx-round", {"aria-label": "Kiçilt", onclick: () => scale(k / 1.5)}, "−"), zoomIn = el("button.gx-round", {"aria-label": "Böyüt", onclick: () => scale(k * 1.5)}, "+");
    const hintBtn = el("button.gx-btn", {onclick: hint, hidden: true}), nextBtn = el("button.gx-btn.is-primary", {onclick: next, hidden: true});
    const keys = el("p.gx-find-keys", {id: "gx-find-keys"}, "Klaviatura: oxlar nişanı aparır, Enter seçir, + və − böyüdür, 0 bütöv göstərir.");
    const stage = el("div.gx-find-stage", {}, view, el("div.gx-find-tools", {}, zoomOut, percent, zoomIn));
    const foot = el("div.gx-find-foot", {}, el("div.gx-find-text", {}, say, extra), el("div.gx-find-acts", {}, hintBtn, nextBtn), keys);
    const box = el("dialog.gx-find", {"aria-label": "Detalı tap"},
        el("header.gx-find-head", {}, el("div.gx-find-top", {}, count, sum, el("button.gx-x", {"aria-label": "Oyunu bağla", onclick: () => close()}, "×")), ask, art), stage, foot);

    // ── şəklin yeri və ölçüsü ─────────────────────────────────────────────
    const px = (node, name, v) => node.style.setProperty(name, `${Math.round(v * 100) / 100}px`);
    function put() {
        const w = fit.w * k, h = fit.h * k, mx = Math.max(0, (w - fit.W) / 2), my = Math.max(0, (h - fit.H) / 2);
        x = clamp(x, -mx, mx); y = clamp(y, -my, my);
        px(pic, "--w", w); px(pic, "--h", h); px(pic, "--x", (fit.W - w) / 2 + x); px(pic, "--y", (fit.H - h) / 2 + y);
        percent.textContent = `${Math.round(k * 100)}%`; zoomOut.disabled = k <= 1; zoomIn.disabled = k >= MAX_ZOOM;
    }
    /** cx, cy — ekranın mərkəzindən məsafə: həmin nöqtə yerində qalır. */
    function scale(to, cx = 0, cy = 0) { const n = clamp(to, 1, MAX_ZOOM); x = cx - ((cx - x) * n) / k; y = cy - ((cy - y) * n) / k; k = n; put(); }
    function measure() {
        const r = view.getBoundingClientRect(), ratio = turn?.task.art.ratio || 1, W = r.width || 1, H = r.height || 1, w = Math.min(W, H / ratio);
        fit = {W, H, w, h: w * ratio}; put();
    }
    /** Şəklin nöqtəsini ekranın ortasına gətirir. */
    function look(point, to = k) { k = clamp(to, 1, MAX_ZOOM); x = (0.5 - point.x) * fit.w * k; y = (0.5 - point.y) * fit.h * k; put(); }
    /** Radiusu r olan dairə görünən yerin `part` hissəsini tutsun deyə lazım olan böyütmə. */
    const closeUp = (r, part, most) => clamp((Math.min(fit.W, fit.H) * part) / (2 * r * fit.w), 1, most);
    const glide = on => pic.classList.toggle("is-gliding", on && !host.calm);
    function pointOf(e) { const r = view.getBoundingClientRect(), w = fit.w * k, h = fit.h * k; return {x: (e.clientX - r.left - (fit.W - w) / 2 - x) / w, y: (e.clientY - r.top - (fit.H - h) / 2 - y) / h}; }
    const centreOf = (a, b = a) => { const r = view.getBoundingClientRect(); return [(a.clientX + b.clientX) / 2 - r.left - r.width / 2, (a.clientY + b.clientY) / 2 - r.top - r.height / 2]; };

    function mark(cls, spot, text = "") {
        const node = el(`span.gx-find-mark.${cls}`, {}, text ? el("b", {}, text) : null), ratio = turn.task.art.ratio, set = (name, v) => node.style.setProperty(name, `${v * 100}%`);
        set("--cx", spot.x); set("--cy", spot.y);
        if (spot.r) { set("--rw", spot.r * 2); set("--rh", (spot.r * 2 * (spot.tall || 1)) / ratio); }
        marks.append(node);
        return node;
    }

    // ── gediş ─────────────────────────────────────────────────────────────
    function begin() { plan = planRound(tasks, saved.found[hallId]); results = []; at = 0; box.classList.remove("is-over"); start(); }
    function start() {
        const task = plan[at];
        turn = {task, misses: 0, hints: 0, shown: false, done: false}; area = null; ready = false; k = 1; x = y = 0; aim = {x: 0.5, y: 0.5};
        count.textContent = `Tapşırıq ${at + 1} / ${plan.length}`; sum.textContent = `Ulduz: ${results.reduce((n, r) => n + r.stars, 0)}`;
        ask.textContent = task.ask; art.textContent = [task.art.title, task.art.author].filter(Boolean).join(" · ");
        extra.replaceChildren(); hintBtn.hidden = true; nextBtn.hidden = true; aimer.hidden = true; glide(false);
        marks.replaceChildren(); load(); measure();
        view.focus({preventScroll: true});
    }
    function load() {
        const mine = turn, img = el("img", {alt: "", decoding: "async"});
        say.textContent = "Şəkil yüklənir…"; nextBtn.hidden = true;
        img.onload = () => { if (closed || turn !== mine) return; ready = true; say.textContent = "Böyüdün, sürüşdürün və detala toxunun."; };
        img.onerror = () => { if (closed || turn !== mine) return; say.textContent = "Şəkil yüklənmədi. İnterneti yoxlayın."; nextBtn.textContent = "Yenidən yüklə"; nextBtn.hidden = false; };
        img.src = host.imageUrl(mine.task.art);
        pic.replaceChildren(img, marks, aimer);
    }
    function choose(point) {
        if (!ready || !turn || turn.done || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return;
        const {task} = turn, verdict = judge(task, point.x, point.y, task.art.ratio, slackOf(task, fit.w * k));
        if (verdict === "hit") { finish(); return; }
        turn.misses += 1;
        marks.querySelectorAll(".is-miss").forEach(n => n.remove()); mark("is-miss", point, "×");
        const soft = verdict === "near" ? "Çox yaxındır, ətrafına diqqətlə baxın." : "Burada deyil, axtarmağa davam edin.";
        const offer = turn.misses >= MISSES && !turn.hints;
        if (offer) { hintBtn.hidden = false; hintBtn.textContent = "İpucu"; }
        say.textContent = `${soft}${offer ? " İstəsəniz, ipucu axtarış yerini daraldar." : ""} Cəhd: ${turn.misses}.`;
    }
    /** 1-ci ipucu böyük dairə, 2-ci kiçik dairə, 3-cü cavabın özü. */
    function hint() {
        if (!turn || turn.done) return;
        if (turn.hints >= 2) { turn.shown = true; finish(); return; }
        turn.hints += 1; area?.remove();
        const spot = hintArea(turn.task, turn.hints, turn.task.art.ratio);
        area = mark("is-area", spot); glide(true); look(spot, closeUp(spot.r, 0.94, 3));
        say.textContent = turn.hints === 1 ? "Detal qırıq xətli dairənin içindədir, tutqun hissədə axtarmayın." : "Dairə daraldı, detal lap yaxındadır.";
        hintBtn.textContent = turn.hints === 1 ? "Daha dar göstər" : "Yerini göstər";
        view.focus({preventScroll: true});
    }
    function finish() {
        const {task} = turn, got = starsOf(turn);
        turn.done = true; results.push({task, stars: got});
        marks.replaceChildren(); aimer.hidden = true; mark("is-found", task, turn.shown ? "Buradadır" : "✓ Tapıldı");
        if (!turn.shown && !(saved.found[hallId] || []).includes(task.key)) { saved.found[hallId] = [...(saved.found[hallId] || []), task.key]; host.changed?.(); }
        sum.textContent = `Ulduz: ${results.reduce((n, r) => n + r.stars, 0)}`;
        say.textContent = turn.shown ? "Detal burada idi." : "Tapdınız!";
        extra.replaceChildren(stars(got), el("p", {}, task.tell));
        hintBtn.hidden = true; nextBtn.hidden = false; nextBtn.textContent = at + 1 < plan.length ? "Növbəti tapşırıq" : "Nəticəyə bax";
        measure(); glide(true); look(task, closeUp(task.r * Math.max(1, task.tall), 0.4, 3.5)); nextBtn.focus({preventScroll: true});
        host.announce?.(`${say.textContent} ${task.tell}`);
    }
    function next() {
        if (box.classList.contains("is-over")) { begin(); return; }
        if (!turn.done) { load(); return; }
        at += 1;
        if (at < plan.length) start(); else over();
    }
    function over() {
        const total = results.reduce((n, r) => n + r.stars, 0), old = saved.best[hallId] || 0, all = tasks.length, known = tasks.filter(t => (saved.found[hallId] || []).includes(t.key)).length;
        if (total > old) { saved.best[hallId] = total; host.changed?.(); }
        turn = null; box.classList.add("is-over"); pic.replaceChildren();
        count.textContent = "Oyun bitdi"; sum.textContent = ""; art.textContent = "";
        ask.textContent = `${plan.length * STARS} ulduzdan ${total}`;
        say.textContent = [total > old && old ? "Yeni ən yaxşı nəticə!" : `Ən yaxşı nəticəniz: ${Math.max(total, old)}.`, `Bu zalda tapılan detallar: ${known}\u00a0/\u00a0${all}.`].join(" ");
        extra.replaceChildren(el("ol.gx-find-list", {}, results.map(r => el("li", {}, stars(r.stars), el("span", {}, el("strong", {}, r.task.art.title), r.task.ask),
            host.show ? el("button.gx-link", {"aria-label": `${r.task.art.title}: əsərə get`, onclick: () => { const index = host.works().findIndex(w => w.id === r.task.art.id); close(); if (index >= 0) host.show(index); }}, "Əsərə get") : null))));
        hintBtn.hidden = true; nextBtn.hidden = false; nextBtn.textContent = "Yenidən oyna";
        ask.focus({preventScroll: true}); host.announce?.(`${ask.textContent}. ${say.textContent}`);
    }

    // ── siçan, barmaq, klaviatura ─────────────────────────────────────────
    const fingers = new Map();
    let gesture = null;
    view.addEventListener("pointerdown", e => {
        if (!turn || (e.pointerType === "mouse" && e.button)) return;
        fingers.set(e.pointerId, e); view.setPointerCapture?.(e.pointerId); glide(false);
        gesture = fingers.size > 1 ? {tap: false} : {tap: true, x0: e.clientX, y0: e.clientY};
    });
    view.addEventListener("pointermove", e => {
        const was = fingers.get(e.pointerId);
        if (!was || !gesture) return;
        const other = [...fingers.values()].find(f => f.pointerId !== e.pointerId);
        if (other) {
            const [ox, oy] = centreOf(was, other), [cx, cy] = centreOf(e, other), gap = f => Math.hypot(f.clientX - other.clientX, f.clientY - other.clientY);
            x += cx - ox; y += cy - oy; scale(k * (gap(e) / Math.max(1, gap(was))), cx, cy);
        } else {
            if (gesture.tap && Math.hypot(e.clientX - gesture.x0, e.clientY - gesture.y0) <= MOVED) return;      // barmağın titrəməsi sürüşdürmə sayılmır
            if (gesture.tap) { gesture.tap = false; view.classList.add("is-dragging"); }
            x += e.clientX - was.clientX; y += e.clientY - was.clientY; put();
        }
        fingers.set(e.pointerId, e);
    });
    const lift = e => {
        if (!fingers.delete(e.pointerId)) return;
        if (e.type === "pointerup" && gesture?.tap && !fingers.size) { aimer.hidden = true; choose(pointOf(e)); }
        if (!fingers.size) { gesture = null; view.classList.remove("is-dragging"); }
    };
    view.addEventListener("pointerup", lift); view.addEventListener("pointercancel", lift);
    view.addEventListener("wheel", e => { if (!turn) return; e.preventDefault(); glide(false); scale(k * Math.exp(-e.deltaY * 0.0022), ...centreOf(e)); }, {passive: false});

    function drawAim() {
        aimer.hidden = false; aimer.style.setProperty("--cx", `${aim.x * 100}%`); aimer.style.setProperty("--cy", `${aim.y * 100}%`);
        // Nişan görünən hissədən çıxanda şəkil arxasınca gəlir.
        const w = fit.w * k, h = fit.h * k, ax = (aim.x - 0.5) * w + x, ay = (aim.y - 0.5) * h + y, ex = Math.max(0, fit.W / 2 - 40), ey = Math.max(0, fit.H / 2 - 40);
        x += clamp(ax, -ex, ex) - ax; y += clamp(ay, -ey, ey) - ay; put();
    }
    view.addEventListener("keydown", e => {
        if (!turn || turn.done || e.ctrlKey || e.metaKey || e.altKey) return;
        const pace = e.shiftKey ? 60 : 16, move = (dx, dy) => { aim = {x: clamp(aim.x + (dx * pace) / (fit.w * k), 0, 1), y: clamp(aim.y + (dy * pace) / (fit.h * k), 0, 1)}; drawAim(); };
        const zoom = by => { scale(k * by, (aim.x - 0.5) * fit.w * k + x, (aim.y - 0.5) * fit.h * k + y); drawAim(); };
        const run = {ArrowLeft: () => move(-1, 0), ArrowRight: () => move(1, 0), ArrowUp: () => move(0, -1), ArrowDown: () => move(0, 1), "+": () => zoom(1.5), "=": () => zoom(1.5), "-": () => zoom(1 / 1.5), 0: () => scale(1),
            Enter: () => { if (e.repeat) return; if (aimer.hidden) drawAim(); else choose(aim); }}[e.key === " " ? "Enter" : e.key];
        if (!run) return;
        e.preventDefault(); glide(false); run();
    });
    // Oyunun düymələri zalın öz klaviaturasını tərpətmir.
    box.addEventListener("keydown", e => e.stopPropagation());
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (turn) { measure(); if (turn.done) look(turn.task); } }) : null;

    function close() {
        if (closed) return;
        closed = true; watcher?.disconnect(); if (box.open) box.close(); box.remove(); onClose();
    }
    box.addEventListener("close", close);
    host.root.append(box); box.showModal(); watcher?.observe(view);
    begin();
    return {close};
}
