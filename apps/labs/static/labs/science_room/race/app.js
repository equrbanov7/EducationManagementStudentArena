// Tələbə yarışı (2026-12-25): dəhlizdəki zolaq, pəncərə, xal bildirişi və təcrübə səhifəsindəki «ilk tapanlar» sətri.
// Qabıqdan (room.js) asılı deyil: o, yalnız iki hadisə göndərir — «lab:race» (yeni xal) və «lab:open» (açıq təcrübə).
// Bütün qaydalar serverdədir; söndürmə açarı bağlıdırsa şablon zolağı yazmır və bu fayl ümumiyyətlə yüklənmir.
import {el} from "../shared/dom.js";
import {boardTab, finders, firstsTab} from "./board.js";
import {button, createContext, fill, medal} from "./common.js";
import {quizTab} from "./quiz.js";
import {seasonTab} from "./season.js";
import {staffTab, statsTab} from "./stats.js";

const mounted = new WeakSet();

export function setupRace(root) {
    const strip = root?.querySelector("[data-race]");
    if (!strip || mounted.has(strip)) return;
    mounted.add(strip);
    const ctx = createContext(root, strip), {t} = ctx;
    const cells = [...strip.querySelectorAll(".rc-cell")];
    const toasts = el("div.rc-toasts", {"aria-live": "polite"});
    const routeBox = el("section.rc-route", {hidden: true, "aria-label": t.routeTitle});
    strip.after(routeBox);
    root.querySelector(".sr-room").append(toasts);
    let dialog = null, tabs = null, active = "", late = 0, cell = null;

    function toast(title, text = "") {
        const box = el("div.rc-toast", {}, el("b", {}, title), text ? el("span", {}, text) : "");
        const host = document.fullscreenElement || (dialog?.open ? dialog : root.querySelector(".sr-room"));
        if (toasts.parentElement !== host) host.append(toasts);
        toasts.append(box);
        while (toasts.children.length > 2) toasts.firstElementChild.remove();
        window.setTimeout(() => box.classList.add("is-out"), text ? 5200 : 3200);
        window.setTimeout(() => box.remove(), text ? 5600 : 3600);
    }

    const hub = {
        data: {student: false, top: [], me: null, quiz: null, staff: false},
        toast,
        update(data) { const staff = hub.data.staff; hub.data = {staff, ...data}; draw(); },
        async reload() {
            try { hub.update(await ctx.api()); }
            catch (err) {
                if (err.code === "off") { strip.hidden = true; dialog?.close(); }
                else if (strip.getAttribute("aria-busy")) { cells[0].replaceChildren(el("p.rc-note", {}, err.message), button(t.retry, hub.reload, "ghost")); }
            }
        },
    };

    // ── zolaq ─────────────────────────────────────────────────────────────
    function draw() {
        const {me, quiz, top, student} = hub.data;
        strip.removeAttribute("aria-busy");
        strip.classList.toggle("is-staff", !student);
        const leaders = el("div.rc-leaders", {}, el("span.rc-label", {}, t.leaders),
            top.length ? el("ol", {}, top.map(row => el(row.me ? "li.is-me" : "li", {}, medal(row.rank), el("span", {}, row.name), el("b", {}, ctx.number(row.points))))) : el("p", {}, t.noLeaders));
        cells[2].replaceChildren(leaders, el("div.rc-cell-end", {}, button(t.tabBoard, () => open("board"), "ghost"), button(t.tabSeason, () => open("season"), "ghost"), me && !me.joined && !ctx.readOnly ? button(t.join, () => open("board", true), "text") : "", hub.data.staff ? button(t.tabStaff, () => open("staff"), "ghost") : ""));
        drawRoute(student ? hub.data.route : null);
        if (!student) {
            cells[0].replaceChildren(el("div", {}, el("span.rc-label", {}, t.title), el("p", {}, t.staffNote), el("p.rc-game", {}, t.game)));
            cells[1].hidden = true;
            return;
        }
        const line = me.points ? [fill(t.weekLine, {n: ctx.number(me.week)}), me.joined && me.rank ? fill(t.placeLine, {n: me.rank}) : ""].filter(Boolean).join(" · ") : t.startHint;
        cells[0].replaceChildren(el("div", {}, el("span.rc-label", {}, t.myPoints), el("b.rc-big", {}, ctx.number(me.points)), el("p", {}, line)), el("div.rc-cell-end", {}, button(t.tabStats, () => open("stats"), "ghost")));
        const status = {ready: t.quizReady, active: fill(t.quizActive, {done: quiz.answered, total: quiz.total}), done: fill(t.quizDone, {correct: quiz.correct, total: quiz.total, points: quiz.points})}[quiz.state];
        const ring = el("span.rc-ring", {"aria-hidden": "true"}, `${quiz.answered}/${quiz.total}`);
        ring.style.setProperty("--p", String(quiz.answered / quiz.total));
        cells[1].replaceChildren(ring, el("div", {}, el("strong", {}, t.quizTitle), el("p", {}, status)), el("div.rc-cell-end", {}, button({ready: t.start, active: t.continue, done: t.review}[quiz.state], () => open("quiz"), quiz.state === "done" ? "ghost" : "")));
    }

    /** «Həftənin marşrutu»: üç otaqdan üç təcrübə; düymə həmin təcrübənin kartını açır. */
    function drawRoute(route) {
        routeBox.hidden = !route || !route.items.length;
        if (routeBox.hidden) return;
        const steps = route.items.map(item => {
            const card = root.querySelector(`.sr-card[data-experiment="${item.experiment}"] [data-open]`);
            return el(`li${item.done ? ".is-done" : ""}`, {}, el("button.rc-route-step", {type: "button", disabled: !card, onclick: () => card?.click()},
                el("small", {}, ctx.room(item.room)), el("strong", {}, ctx.lab(item.experiment)), item.done ? el("em", {}, t.routeStep) : ""));
        });
        const full = route.total && route.done >= route.total;
        routeBox.replaceChildren(el("div.rc-route-copy", {}, el("span.rc-label", {}, `${t.routeTitle} · ${route.done}/${route.total}`), el("p", {}, fill(full ? t.routeDone : t.routeText, {n: route.points}))), el("ol", {}, steps));
    }

    // ── pəncərə ───────────────────────────────────────────────────────────
    function build() {
        const list = [["board", t.tabBoard, boardTab(ctx, hub)], ...(hub.data.student ? [["quiz", t.tabQuiz, quizTab(ctx, hub)], ["stats", t.tabStats, statsTab(ctx)]] : []), ["season", t.tabSeason, seasonTab(ctx)], ["firsts", t.tabFirsts, firstsTab(ctx)], ...(hub.data.staff ? [["staff", t.tabStaff, staffTab(ctx)]] : [])];
        tabs = new Map(list.map(([id, label, view]) => {
            const tab = el("button.rc-tabbtn", {type: "button", role: "tab", id: `rc-tab-${id}`, "aria-controls": `rc-panel-${id}`, onclick: () => select(id)}, label);
            const box = el("div.rc-panel", {role: "tabpanel", id: `rc-panel-${id}`, "aria-labelledby": `rc-tab-${id}`, hidden: true}, view.node);
            return [id, {tab, box, view}];
        }));
        const bar = el("div.rc-tabs", {role: "tablist", "aria-label": t.title}, [...tabs.values()].map(x => x.tab));
        bar.addEventListener("keydown", e => {
            const step = {ArrowRight: 1, ArrowLeft: -1}[e.key], ids = [...tabs.keys()];
            if (!step) return;
            e.preventDefault();
            const id = ids[(ids.indexOf(active) + step + ids.length) % ids.length];
            select(id); tabs.get(id).tab.focus();
        });
        dialog = el("dialog.sr-dialog.rc-dialog", {"aria-labelledby": "rc-title"},
            el("header.rc-head", {}, el("div", {}, el("h3", {id: "rc-title"}, t.title), el("p", {}, t.game)), button(t.close, () => dialog.close(), "ghost")),
            bar, el("div.rc-body", {}, [...tabs.values()].map(x => x.box)));
        dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
        dialog.addEventListener("close", async () => {
            tabs.get(active)?.view.hide?.();
            await hub.reload();                                        // zolağın düymələri yenidən qurulur — fokus itməsin
            if (cell && document.activeElement === document.body) cell.querySelector(".rc-btn")?.focus();
        });
        root.querySelector(".sr-room").append(dialog);
    }
    function select(id) {
        tabs.get(active)?.view.hide?.();
        active = tabs.has(id) ? id : "board";
        tabs.forEach((x, key) => { const on = key === active; x.box.hidden = !on; x.tab.setAttribute("aria-selected", String(on)); x.tab.tabIndex = on ? 0 : -1; });
        dialog.querySelector(".rc-body").scrollTop = 0;
        tabs.get(active).tab.scrollIntoView?.({block: "nearest", inline: "nearest"});
        return tabs.get(active).view.show();
    }
    async function open(id, join = false) {
        cell = document.activeElement?.closest?.(".rc-cell") || null;
        if (!dialog) build();
        if (!dialog.open) dialog.showModal();
        await select(id);
        if (join) tabs.get("board").view.join();
    }

    // ── hadisələr ─────────────────────────────────────────────────────────
    document.addEventListener("lab:race", e => {
        const r = e.detail;
        if (!root.isConnected || !r) return;
        toast(fill(t.earned, {n: r.earned}), r.route ? t.toastRoute : r.place ? t[`toast${r.place}`] : r.finished ? t.toastDone : "");
        window.clearTimeout(late);
        late = window.setTimeout(hub.reload, 1200);
        if (r.finished) line(r.experiment);
    });
    const work = root.querySelector("[data-work]"), row = el("p.rc-line", {hidden: true});
    work?.querySelector(".sr-topbar")?.after(row);
    async function line(id) {
        row.hidden = true;
        if (!id) return;
        const total = Number(root.querySelector(`.sr-card[data-experiment="${id}"]`)?.dataset.taskTotal) || 0;
        if (!total) return;
        try {
            const item = (await ctx.api(`firsts/?experiment=${encodeURIComponent(id)}`)).firsts[id];
            if (work.dataset.experiment !== id) return;
            row.replaceChildren(el("strong", {}, t.firstsLine), finders(ctx, item));
            row.hidden = false;
        } catch { /* sətir məcburi deyil */ }
    }
    root.addEventListener("lab:open", e => line(e.detail.experiment));
    if (work?.dataset.experiment) line(work.dataset.experiment);
    return hub.reload();
}

document.querySelectorAll("[data-science-room]").forEach(setupRace);
document.addEventListener("profile:section:loaded", event => {
    if (event.detail?.section === "science-room") setupRace(event.detail.panel);
});
