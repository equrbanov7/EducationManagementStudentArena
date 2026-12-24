// CTF otağı — bir kateqoriyanın tapşırıqları: şərt, material, cavab, ipucu, izah və alətlər.
// Düzgün cavab brauzerdə YOXDUR: yazılan cavab serverdə yoxlanılır, izah yalnız həlldən sonra gəlir.
import {LEVELS, el, levelDots} from "../shared/dom.js";
import {web} from "./browser.js";
import {PARTS} from "./parts.js";
import {createTools} from "./tools.js";

export function mountCtf(ctx, category) {
    const answers = {...(ctx.saved?.answers || {})};
    let openId = ctx.saved?.open || "", items = [], meta = {}, dead = false, cleanups = [], request = 0, lockTimer = 0;
    const url = (id, tail = "") => `${ctx.urls.ctf}${id}/${tail}`;

    const score = el("p.cf-score", {role: "status"});
    const list = el("div.cf-list", {role: "list", "aria-label": "Tapşırıqlar"});
    const main = el("div.cf-main", {tabIndex: -1});
    const tools = createTools({toast: ctx.toast});
    const root = el("div.cf-app", {}, el("aside.cf-side", {}, score, list), main, tools.node);
    ctx.viewport.append(root);

    const item = () => items.find(i => i.id === openId);
    function clean() { cleanups.forEach(fn => fn()); cleanups = []; window.clearInterval(lockTimer); }

    function drawList() {
        score.replaceChildren(el("b", {}, `${meta.score} xal`), ` / ${meta.max_score}`, el("span", {}, `${meta.solved} / ${meta.total} tapşırıq həll olunub`));
        list.replaceChildren(...items.map(i => el(`button.cf-item${i.solved ? ".is-done" : ""}`, {role: "listitem", "aria-current": i.id === openId ? "true" : null, onclick: () => open(i.id)},
            el("span.cf-item-name", {}, i.title), el("span.cf-item-meta", {}, levelDots("cf", i.level), el("b", {}, i.solved ? `✓ ${i.worth}` : `${i.worth} xal`)),
            i.solved ? el("span.sr-visually-hidden", {}, " — həll olunub") : null)));
    }
    async function refresh() {
        const res = await ctx.api(`${ctx.urls.ctf}?category=${category}`);
        items = res.challenges;
        meta = res;
    }
    function update(id, state) {
        items = items.map(i => (i.id === id ? {...i, ...state} : i));
    }

    function open(id) {
        clean();
        openId = id;
        ctx.changed();
        drawList();
        const it = item(), mine = ++request;
        const material = el("div.cf-material", {"aria-busy": "true"}, el("p.cf-muted", {}, "Material yüklənir…"));
        const reply = el("div.cf-reply");
        main.replaceChildren(
            el("header.cf-head", {}, el("h3", {}, it.title), el("span.cf-chip", {}, levelDots("cf", it.level), ` ${LEVELS[it.level]}`), el("span.cf-chip", {}, `${it.points} xal`)),
            el("p.cf-story", {}, it.story), material, reply);
        main.scrollTop = 0;
        drawReply(reply);
        let file = null;
        const partCtx = {
            toast: ctx.toast, tools, onDestroy: fn => cleanups.push(fn),
            sim: data => ctx.api(url(id, "sim/"), {method: "POST", data}),
            file: () => (file ??= fetch(url(id, "file/"), {credentials: "same-origin"}).then(async res => {
                if (!res.ok) throw new Error(String(res.status));
                return {bytes: new Uint8Array(await res.arrayBuffer()), name: /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || "fayl"};
            })),
        };
        ctx.api(url(id)).then(res => {
            if (dead || mine !== request) return;
            material.removeAttribute("aria-busy");
            material.replaceChildren(...res.parts.map(p => (p.kind === "web" ? web : PARTS[p.kind])(p, partCtx)));
        }).catch(err => {
            if (dead || mine !== request) return;
            material.replaceChildren(el("p.is-err", {}, err.payload?.message || "Material yüklənmədi."), el("button.cf-btn", {onclick: () => open(id)}, "Yenidən yüklə"));
        });
    }

    function drawReply(box, message = "", bad = false) {
        window.clearInterval(lockTimer);
        const it = item(), id = it.id;
        const hints = it.hints.length ? el("ol.cf-hints", {}, it.hints.map(h => el("li", {}, h))) : null;
        if (it.solved) {
            const next = items.find(i => !i.solved);
            box.replaceChildren(
                el("div.cf-solved", {role: "status"}, el("strong", {}, `Həll olundu: +${it.worth} xal`), el("h4", {}, "Niyə belə oldu"), el("p", {}, it.why), el("h4", {}, "Necə qorunmaq olar"), el("p", {}, it.protect)),
                next ? el("button.cf-btn.is-primary", {onclick: () => open(next.id)}, `Növbəti: ${next.title}`) : el("p.cf-muted", {}, "Bu bölmənin bütün tapşırıqlarını həll etdiniz."),
                hints ? el("details", {}, el("summary", {}, "İpucular"), hints) : "");
            return;
        }
        const locked = it.locked_for > 0;
        const status = el(`p.cf-status${bad ? ".is-err" : ""}`, {role: "status"}, message);
        const input = el("input.cf-input", {value: answers[id] || "", placeholder: it.format, autocomplete: "off", spellcheck: false, maxLength: 120, "aria-label": "Cavab", oninput: () => { answers[id] = input.value; ctx.changed(); }});
        const send = el("button.cf-btn.is-primary", {type: "submit", disabled: locked || ctx.readOnly}, "Yoxla");
        const form = el("form.cf-answer", {onsubmit: async e => {
            e.preventDefault();
            if (send.disabled || !input.value.trim()) { input.focus(); return; }
            send.disabled = true;
            try {
                const res = await ctx.api(url(id, "answer/"), {method: "POST", data: {answer: input.value}});
                if (dead) return;
                update(id, res.state);
                if (res.state.solved) {
                    ctx.sound?.play?.("ding");
                    ctx.complete(id);
                    await refresh().catch(() => {});
                }
                if (dead) return;
                drawList();
                if (openId !== id) return;
                const left = meta.wrong_limit;
                drawReply(box, res.result === "locked" || res.state.locked_for ? "" : `Cavab düz deyil. Ardıcıl ${left} səhvdən sonra tapşırıq 10 dəqiqə bağlanır.`, true);
                if (!res.state.solved) box.querySelector("input")?.focus();
            } catch (err) {
                if (!dead) { status.textContent = err.payload?.message || "Cavab göndərilmədi. İnterneti yoxlayın."; status.classList.add("is-err"); send.disabled = false; }
            }
        }}, input, send);
        const more = it.hints.length < it.hints_total ? el("button.cf-btn", {disabled: ctx.readOnly, onclick: async () => {
            more.disabled = true;
            try {
                const res = await ctx.api(url(id, "hint/"), {method: "POST", data: {}});
                if (dead) return;
                update(id, res.state);
                drawList();
                if (openId === id) drawReply(box);
            } catch (err) { status.textContent = err.payload?.message || "İpucu açılmadı."; more.disabled = false; }
        }}, `İpucu aç (−${Math.round(it.points * meta.hint_cost / 100)} xal)`) : null;
        box.replaceChildren(el("h4", {}, "Cavab"), el("p.cf-muted", {}, `Format: ${it.format}`), form, status, ...(hints ? [el("h4", {}, "İpucular"), hints] : []), ...(more ? [more] : []));
        if (locked) {
            let left = it.locked_for;
            const tick = () => {
                if (left <= 0) { window.clearInterval(lockTimer); update(id, {locked_for: 0}); if (openId === id) drawReply(box); return; }
                status.className = "cf-status is-err";
                status.textContent = `Çox səhv cavab oldu. Yenidən yoxlamaq üçün ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} gözləyin.`;
                left--;
            };
            tick();
            lockTimer = window.setInterval(tick, 1000);
        }
    }

    async function load() {
        main.replaceChildren(el("p.cf-muted", {}, "Yüklənir…"));
        try {
            await refresh();
            if (dead) return;
            items.filter(i => i.solved).forEach(i => ctx.complete(i.id, {quiet: true}));
            open((item() || items.find(i => !i.solved) || items[0]).id);
        } catch (err) {
            if (!dead) main.replaceChildren(el("p.is-err", {}, err.payload?.message || "Tapşırıqlar yüklənmədi."), el("button.cf-btn", {onclick: load}, "Yenidən yüklə"));
        }
    }
    load();
    return {
        save: () => ({v: 1, open: openId, answers}),
        /** Yazılan cavablar təmizlənir; həll olunmuşlar və xallar serverdədir, onlara toxunulmur. */
        reset() {
            Object.keys(answers).forEach(k => delete answers[k]);
            if (item()) open(openId);
        },
        destroy() { dead = true; clean(); root.remove(); },
    };
}

export const ctfExperiment = ({id, category, title, goal, tasks}) => ({
    id, title, goal, tasks, renderer: "dom", layout: "wide", exports: false, pausable: false, restoreToast: false, mount: ctx => mountCtf(ctx, category),
});
