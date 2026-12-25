// «Günün viktorinası»: başlanğıc → sual (vaxtı server ölçür) → izah → nəticə. Düzgün cavab yalnız cavabdan sonra gəlir.
import {el} from "../shared/dom.js";
import {button, fill, panel} from "./common.js";

const SPEED = [[10, 4], [18, 3], [28, 2], [40, 1]], LETTERS = "ABCD";

export function quizTab(ctx, hub) {
    const {t} = ctx, box = el("div.rc-quiz"), node = el("div.rc-tab", {}, box);
    let timer = 0, busy = false, quiz = null;
    const stop = () => { window.clearInterval(timer); timer = 0; };

    const pips = (marks, total, now = true) => el("ol.rc-pips", {"aria-hidden": "true"}, Array.from({length: total}, (_, i) => el(`li${marks[i] === undefined ? now && i === marks.length ? ".is-now" : "" : marks[i] ? ".is-right" : ".is-wrong"}`)));
    const focus = sel => window.setTimeout(() => box.querySelector(sel)?.focus({preventScroll: true}), 0);

    async function send(path, data = {}) {
        if (busy) return null;
        busy = true;
        try { return await ctx.api(`quiz/${path}/`, data); }
        catch (err) {
            if (err.status === 409) { await show(); return null; }     // başqa tabda cavab verilib
            hub.toast(err.message); return null;
        } finally { busy = false; }
    }
    async function go(path) { const res = await send(path); if (res) { box.replaceChildren(...[draw(res)].flat()); hub.reload(); } }

    function draw(res) {
        stop();
        quiz = res.quiz;
        if (quiz.state === "ready") return el("div.rc-intro", {}, el("h4", {}, t.quizTitle), el("p", {}, t.quizReady), el("p", {}, t.quizRules), ctx.readOnly || !hub.data.student ? el("p.rc-note", {}, t.staffNote) : button(t.start, () => go("start"), "big"));
        if (quiz.state === "done") return result();
        return quiz.question ? ask(quiz.question) : el("div.rc-intro", {}, pips(quiz.marks, quiz.total), el("p", {}, fill(t.quizActive, {done: quiz.answered, total: quiz.total})), button(t.next, () => go("next"), "big"));
    }
    const head = (number, now) => el("div.rc-quiz-head", {}, el("span", {}, fill(t.questionNo, {n: number, total: quiz.total})), pips(quiz.marks, quiz.total, now), el("b", {}, fill(t.points, {n: quiz.points})));

    function ask(q) {
        const began = Date.now() - q.elapsed * 1000, bonus = el("span.rc-bonus"), bar = el("i");
        const tick = () => {
            const s = (Date.now() - began) / 1000, plus = SPEED.find(([limit]) => s <= limit)?.[1] || 0;
            bonus.textContent = plus ? fill(t.bonus, {n: plus}) : t.noBonus;
            bar.style.setProperty("--left", String(Math.max(0, 1 - s / 40)));
            if (!plus) stop();
        };
        timer = window.setInterval(tick, 1000); tick();
        const options = q.options.map((text, i) => el("button.rc-option", {type: "button", "data-pick": i, onclick: () => pick(i)}, el("kbd", {"aria-hidden": "true"}, LETTERS[i]), el("span", {}, text)));
        focus(".rc-question");
        return el("div.rc-ask", {"data-ask": "1"}, head(quiz.answered + 1, true), el("div.rc-timer", {}, el("span.rc-timebar", {"aria-hidden": "true"}, bar), bonus),
            el("p.rc-chip", {}, ctx.room(q.room)), el("h4.rc-question", {tabIndex: -1, lang: "az"}, q.text), el("div.rc-options", {lang: "az"}, options), el("p.rc-keys", {}, t.keys));
    }
    async function pick(i) {
        const number = quiz.answered;
        box.querySelectorAll(".rc-option").forEach(b => { b.disabled = true; b.classList.toggle("is-picked", Number(b.dataset.pick) === i); });
        const res = await send("answer", {number, pick: i});
        if (!res) { box.querySelectorAll(".rc-option").forEach(b => { b.disabled = false; }); return; }
        stop();
        quiz = res.quiz;
        const last = quiz.state === "done", r = res.result;
        box.replaceChildren(el("div.rc-ask", {}, head(number + 1, false), el("p.rc-chip", {}, ctx.room(r.room)), el("h4.rc-question", {lang: "az"}, r.text), marked(r), verdict(r),
            button(last ? t.result : t.next, () => last ? box.replaceChildren(result()) : go("next"), "big")));
        focus(".rc-btn.is-big");
        hub.reload();
    }
    const marked = r => el("div.rc-options", {lang: "az"}, r.options.map((text, i) => el(`div.rc-option${i === r.right ? ".is-right" : i === r.picked ? ".is-wrong" : ".is-dim"}`, {}, el("kbd", {"aria-hidden": "true"}, LETTERS[i]), el("span", {}, text), i === r.right ? el("small", {}, t.rightAnswer) : i === r.picked ? el("small", {}, t.yourAnswer) : "")));
    const verdict = r => el(`div.rc-verdict${r.ok ? ".is-right" : ".is-wrong"}`, {role: "status"}, el("strong", {}, r.ok ? `${t.right} · ${fill(t.earned, {n: r.points})}` : t.wrong), el("p", {lang: "az"}, r.why));

    function result() {
        return el("div.rc-result", {}, el("div.rc-score", {}, el("b", {}, String(quiz.points)), el("span", {}, fill(t.quizDone, {correct: quiz.correct, total: quiz.total, points: quiz.points}))), pips(quiz.marks, quiz.total), el("p.rc-note", {}, t.tomorrow),
            el("div.rc-review", {}, (quiz.review || []).map((r, i) => el("details", {}, el(`summary${r.ok ? ".is-right" : ".is-wrong"}`, {}, el("span", {}, `${i + 1}. `, el("span", {lang: "az"}, r.text)), el("b", {}, r.ok ? fill(t.earned, {n: r.points}) : t.wrong)), marked(r), el("p", {lang: "az"}, r.why)))));
    }
    node.addEventListener("keydown", e => {
        if (!box.querySelector("[data-ask]") || e.ctrlKey || e.metaKey || e.altKey) return;
        const at = "1234".indexOf(e.key);
        if (at < 0) return;
        e.preventDefault();
        box.querySelectorAll(".rc-option")[at]?.click();
    });
    const show = () => panel(box, ctx, () => ctx.api("quiz/"), draw);
    return {node, show, hide: stop};
}
