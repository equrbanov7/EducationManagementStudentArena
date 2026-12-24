// Kod otağı — redaktor, giriş (stdin), «İşlət», nəticə və hazır tapşırıqlar.
// Kod brauzerdə və web prosesində İCRA OLUNMUR: server onu ayrıca aşağı limitlə imtahanın sandbox-una verir.
import {copyText, el, levelDots, segmented} from "../shared/dom.js";
import {createDrafts} from "./drafts.js";
import {createEditor} from "./editor.js";
import {LANGUAGES, starterFor} from "./languages.js";

const FAILS = {
    timeout: "Vaxt bitdi: proqram dayanmadı. Sonsuz dövr ola bilər.",
    runtime_error: "Proqram xəta ilə dayandı.",
    compile_error: "Kod yığılmadı: sintaksis xətasına baxın.",
    wrong_answer: "Cavab gözləniləndən fərqlidir.",
};
const FREE = {id: "free", title: "Sərbəst kod"};

export function mountCodeLab(ctx, setId) {
    const saved = ctx.saved || {};
    const free = setId === "free";
    let storage = null;
    try { storage = window.localStorage; } catch { storage = null; }
    const drafts = createDrafts(saved.drafts, {storage});
    const inputs = {...(saved.inputs || {})};
    let lang = LANGUAGES[saved.lang] ? saved.lang : "python", taskId = free ? "free" : saved.task || "";
    let tasks = [], paused = "", busy = false, dead = false, wait = 0, waitTimer = 0, opened = {};

    const root = el(`div.cl-app${free ? ".is-free" : ""}`);
    const list = el("div.cl-tasks", {role: "list", "aria-label": "Tapşırıqlar"});
    const statement = el("div.cl-statement");
    const side = el("aside.cl-side", {"aria-label": "Tapşırıq"}, list, statement);
    const fileName = el("span.cl-file");
    const picker = segmented("cl", "Proqramlaşdırma dili", Object.entries(LANGUAGES).map(([id, l]) => [id, l.name]), lang, id => { lang = id; ctx.changed(); show(); });
    const runBtn = el("button.cl-btn", {onclick: run, title: "Ctrl + Enter"}, "▶ İşlət");
    const checkBtn = el("button.cl-btn.is-primary", {onclick: check, hidden: free}, "✓ Yoxla");
    const notice = el("p.cl-notice", {role: "status", hidden: true});
    const editorBox = el("div.cl-editor");
    const stdin = el("textarea.cl-stdin", {rows: 4, spellcheck: false, placeholder: "Proqramın oxuyacağı mətn", oninput: () => { inputs[taskId] = stdin.value; ctx.changed(); }});
    const output = el("div.cl-output", {role: "status", "aria-live": "polite"});
    root.append(...(free ? [] : [side]), el("div.cl-main", {},
        el("div.cl-bar", {}, picker.node, fileName, el("span.cl-gap"), runBtn, checkBtn),
        notice, editorBox,
        el("div.cl-io", {},
            el("label.cl-pane", {}, el("span.cl-pane-head", {}, "Giriş (stdin)"), stdin),
            el("section.cl-pane", {"aria-label": "Nəticə"}, el("span.cl-pane-head", {}, "Nəticə"), output))));
    ctx.viewport.append(root);
    const editor = createEditor(editorBox, {
        assets: ctx.assets?.codemirror, label: "Kod redaktoru", onRun: () => run(),
        onInput: code => { drafts.set(taskId || "free", lang, code); ctx.changed(); },
    });
    idle();

    const task = () => (free ? FREE : tasks.find(t => t.id === taskId));
    function idle(text = "Kodu yazın və «İşlət» düyməsinə basın.") { output.replaceChildren(el("p.cl-hint", {}, text)); }
    function setNotice(text) { notice.textContent = text || ""; notice.hidden = !text; }

    function show() {
        fileName.textContent = LANGUAGES[lang].file;
        const code = drafts.get(taskId || "free", lang);
        editor.set(code || starterFor(taskId || "free", lang), lang);
        stdin.value = inputs[taskId] ?? (free ? "Aysel" : task()?.samples?.[0]?.input ?? "");
        renderTasks();
    }
    function openTask(id) {
        taskId = id;
        ctx.changed();
        idle();
        show();
        statement.scrollTop = 0;
    }

    function renderTasks() {
        if (free) return;
        list.replaceChildren(...tasks.map((t, n) => el(`button.cl-task${t.solved ? ".is-done" : ""}`, {
            role: "listitem", "aria-current": t.id === taskId ? "true" : null, onclick: () => openTask(t.id),
        }, el("b.cl-task-no", {"aria-hidden": "true"}, t.solved ? "✓" : String(n + 1)), el("span.cl-task-name", {}, t.title), levelDots("cl", t.level),
        t.solved ? el("span.sr-visually-hidden", {}, " — həll olunub") : null)));
        const t = task();
        if (!t) { statement.replaceChildren(); return; }
        const hints = el("ol.cl-hints", {}, t.hints.slice(0, opened[t.id] || 0).map(h => el("li", {}, h)));
        const more = el("button.cl-link", {hidden: (opened[t.id] || 0) >= t.hints.length, onclick: () => { opened = {...opened, [t.id]: (opened[t.id] || 0) + 1}; renderTasks(); }},
            `İpucu göstər (${opened[t.id] || 0}/${t.hints.length})`);
        statement.replaceChildren(
            el("h3", {}, t.title), el("p", {}, t.text),
            el("dl", {}, el("dt", {}, "Giriş"), el("dd", {}, t.input), el("dt", {}, "Çıxış"), el("dd", {}, t.output)),
            ...t.samples.map((s, n) => el("div.cl-sample", {},
                el("div", {}, el("span", {}, `Nümunə ${n + 1} — giriş`), el("pre", {}, s.input), el("button.cl-link", {onclick: () => { stdin.value = inputs[taskId] = s.input; ctx.changed(); }}, "Girişə qoy")),
                el("div", {}, el("span", {}, "çıxış"), el("pre", {}, s.output)))),
            hints, more);
    }

    // ── icra ──────────────────────────────────────────────────────────────
    function lock() {
        const off = busy || wait > 0 || !!paused || ctx.readOnly;
        runBtn.disabled = checkBtn.disabled = off;
        runBtn.textContent = wait > 0 ? `${wait} s gözləyin` : "▶ İşlət";
        root.classList.toggle("is-busy", busy);
    }
    function holdOff(seconds) {
        window.clearInterval(waitTimer);
        wait = Math.min(Math.max(Math.ceil(seconds), 0), 60);
        waitTimer = window.setInterval(() => { wait--; if (wait <= 0) window.clearInterval(waitTimer); lock(); }, 1000);
        lock();
    }
    async function send(path, data) {
        if (busy || wait > 0 || paused || ctx.readOnly) return null;
        busy = true; lock();
        idle("İşləyir…");
        try {
            await editor.settle();
            if (dead) return null;
            const res = await ctx.api(ctx.urls.code + path, {method: "POST", data: {language: lang, code: editor.get(), ...data}});
            return dead ? null : res;
        } catch (err) {
            if (dead) return null;
            const p = err.payload || {};
            output.replaceChildren(el("p.cl-status.is-bad", {}, p.message || "Serverlə əlaqə alınmadı. Kodunuz saxlanılıb, bir azdan yenidən yoxlayın."));
            if (p.error === "paused") { paused = p.message; setNotice(paused); }
            if (p.retry_after) holdOff(p.retry_after);
            return null;
        } finally { busy = false; if (!dead) lock(); }
    }
    const pre = (text, cls = "") => el(`pre${cls}`, {tabIndex: 0}, text);
    async function run() {
        const res = await send("run/", {stdin: stdin.value});
        if (!res) return;
        const r = res.result;
        output.replaceChildren(
            el(`p.cl-status${r.ok ? ".is-ok" : ".is-bad"}`, {}, r.ok ? "Proqram işlədi" : FAILS[r.status] || FAILS.runtime_error, r.time_ms ? el("small", {}, ` ${r.time_ms} ms`) : null),
            ...(r.output ? [pre(r.output), el("button.cl-link", {onclick: async () => ctx.toast((await copyText(r.output)) ? "Köçürüldü" : "Köçürmək alınmadı")}, "Nəticəni köçür")] : r.ok ? [el("p.cl-hint", {}, "Proqram heç nə çap etmədi.")] : []),
            ...(r.error ? [pre(r.error, ".is-err")] : []),
            ...(r.truncated ? [el("p.cl-hint", {}, "Çıxış çox uzundur, yalnız əvvəli göstərilir.")] : []));
    }
    async function check() {
        const t = task();
        if (!t) return;
        const res = await send("check/", {task: t.id});
        if (!res) return;
        tasks = tasks.map(x => (x.id === t.id ? res.task : x));
        if (res.solved) { ctx.sound?.play?.("ding"); ctx.complete(t.id); }
        const next = tasks.find(x => !x.solved);
        output.replaceChildren(
            el(`p.cl-status${res.solved ? ".is-ok" : ".is-bad"}`, {}, res.solved ? `Həll olundu! ${res.total} testin hamısı keçdi.` : `${FAILS[res.status] || FAILS.runtime_error} Keçən test: ${res.passed}/${res.total}`),
            ...(res.error ? [pre(res.error, ".is-err")] : []),
            res.solved ? (next ? el("button.cl-btn", {onclick: () => openTask(next.id)}, `Növbəti: ${next.title}`) : el("p.cl-hint", {}, "Bu otağın bütün tapşırıqlarını həll etdiniz."))
                : el("p.cl-hint", {}, "Əvvəlcə nümunə ilə «İşlət», sonra sərhəd halları düşünün: 0, mənfi, ən böyük qiymət."));
        renderTasks();
    }

    async function load() {
        try {
            const res = await ctx.api(ctx.urls.code);
            if (dead) return;
            drafts.attach(`ems-lab-code:${res.draft_key}:${setId}`);
            tasks = res.tasks.filter(t => t.set === setId);
            paused = res.paused || "";
            setNotice(ctx.readOnly ? "Baxış rejimidir: kod işlədilmir." : paused);
            tasks.filter(t => t.solved).forEach(t => ctx.complete(t.id, {quiet: true}));
            if (!free && !task()) taskId = (tasks.find(t => !t.solved) || tasks[0])?.id || "";
            show();
        } catch (err) {
            if (!dead) setNotice(err.payload?.message || "Tapşırıqlar yüklənmədi. Səhifəni yeniləyin.");
        } finally { if (!dead) lock(); }
    }
    show();
    lock();
    load();

    return {
        save: () => ({v: 1, lang, task: taskId, inputs, drafts: drafts.toJSON()}),
        /** Yalnız açıq qaralama sıfırlanır; geri almaq olur. */
        reset() {
            const had = drafts.clear(taskId || "free", lang);
            show();
            idle();
            if (had) ctx.toast("Kod ilkin vəziyyətə qaytarıldı.", {duration: 9000, action: {label: "Kodumu qaytar", onClick: () => { if (drafts.restore()) { show(); ctx.changed(); } }}});
        },
        destroy() { dead = true; window.clearInterval(waitTimer); editor.destroy(); root.remove(); },
    };
}

/** experiments/code_*.js üçün: kartın təsviri + bu otağın `mount`-u. */
export const codeExperiment = ({id, set, title, goal, tasks = []}) => ({
    id, title, goal, tasks, renderer: "dom", layout: "wide", exports: false, pausable: false, restoreToast: false, mount: ctx => mountCodeLab(ctx, set),
});
