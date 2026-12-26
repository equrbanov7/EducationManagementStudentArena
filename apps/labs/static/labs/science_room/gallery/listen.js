// Əsərin öz səsi: kartda «▶ Səsini dinlə» düyməsi. Eyni vaxtda bir yazı səslənir, bu müddətdə zalın musiqisi zəifləyir.
// Səs `work.sound`-dan gəlir: {src, credit, license, licenseUrl, url, label, note}. Yoxdursa düymə də yoxdur (null).
// Kart bağlananda, başqa əsərə keçəndə və səhifə gizlənəndə yazı özü dayanır.

export const LISTEN_LEVEL = 0.85;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function createListen(host, makeAudio = url => new Audio(url)) {
    const {el} = host;
    let now = null, dead = false;               // now = {id, audio, node, off, ducked}

    /** Kart yenidən çəkiləndə düymə dəyişir, səs isə davam edir: vəziyyət həmişə cari düyməyə yazılır. */
    function paint(state, view = now?.view) {
        if (!view) return;
        const on = state === "loading" || state === "playing";
        view.play.setAttribute("aria-pressed", String(on));
        view.play.textContent = state === "loading" ? "Açılır…" : on ? "■ Dayandır" : "▶ Səsini dinlə";
        view.bar.hidden = view.time.hidden = state !== "playing";
        view.status.textContent = state === "failed" ? "Səs açılmadı. İnterneti yoxlayıb yenidən basın." : "";
        if (state === "playing") tick();
    }
    function tick() {
        if (!now?.view) return;
        const {audio, view} = now, total = Number.isFinite(audio.duration) ? audio.duration : 0;
        view.bar.max = total || 1; view.bar.value = Math.min(audio.currentTime, total || 1);
        view.time.textContent = total ? `${clock(audio.currentTime)} / ${clock(total)}` : clock(audio.currentTime);
    }
    function finish(state = "idle") {
        if (!now) return;
        const {audio, view, off} = now;
        now = null; off();
        audio.pause(); audio.removeAttribute("src"); audio.load();      // yükləmə də dayansın
        paint(state, view);
        host.duck?.(false);
    }
    const lost = () => { const node = now?.view.node; if (node && (!node.isConnected || node.closest("[hidden]"))) finish(); };
    function start(work, view) {
        finish(); host.stopTour?.();
        const audio = makeAudio(work.sound.src), mine = {id: work.id, audio, view}, live = fn => () => { if (now === mine) fn(); };
        const events = {playing: live(() => paint("playing")), waiting: live(() => paint("loading")), timeupdate: live(tick), ended: live(() => finish()), error: live(() => finish("failed"))};
        const onHidden = () => { if (document.hidden) finish(); };
        const watcher = new MutationObserver(lost);
        mine.off = () => { watcher.disconnect(); document.removeEventListener("visibilitychange", onHidden); Object.entries(events).forEach(([name, fn]) => audio.removeEventListener(name, fn)); };
        Object.entries(events).forEach(([name, fn]) => audio.addEventListener(name, fn));
        document.addEventListener("visibilitychange", onHidden);
        watcher.observe(host.main, {childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"]});
        audio.volume = LISTEN_LEVEL;
        now = mine; paint("loading"); host.duck?.(true);
        Promise.resolve(audio.play()).catch(live(() => finish("failed")));
    }

    return {
        /** Kart üçün blok: düymə, gedişat və yazının mənbəyi. Səsi olmayan əsərdə null. */
        button(work) {
            const s = work?.sound;
            if (!s?.src || dead) return null;
            const link = (href, text) => el("a", {href, target: "_blank", rel: "noopener noreferrer"}, text);
            const play = el("button.gx-btn.is-primary.gx-listen-play", {"aria-pressed": "false", onclick: () => { if (now?.id === work.id) finish(); else start(work, view); }}, "▶ Səsini dinlə");
            const bar = el("progress.gx-listen-bar", {max: 1, value: 0, hidden: true, "aria-hidden": "true"}), time = el("span.gx-listen-time", {hidden: true, "aria-hidden": "true"}), status = el("span.gx-listen-status", {role: "status"});
            const node = el("div.gx-listen", {role: "group", "aria-label": `${work.title}: səsi`}, play, bar, time, status,
                el("p.gx-credit", {}, s.note ? `${s.note}. ` : "", `Yazı: ${s.credit} (kəsilib). Lisenziya: `, s.licenseUrl ? link(s.licenseUrl, s.license) : s.license, ". ", link(s.url, s.label)));
            const view = {node, play, bar, time, status};
            if (now?.id === work.id) { now.view = view; paint(now.audio.currentTime > 0 ? "playing" : "loading"); }
            return node;
        },
        get playing() { return now?.id ?? null; },
        stop: () => finish(),
        hallChanged: () => finish(),
        destroy() { finish(); dead = true; },
    };
}
