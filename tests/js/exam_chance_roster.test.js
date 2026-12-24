/* ═══════════════════════════════════════════════════════════════════════════
   «Yenidən imtahan cəhdi» — jurnalın tələbə siyahısı və «Şansı ver» pəncərəsi (sahib 2026-12-23).

   Yoxlanır: sətir / «hamısı» seçimi, seçimin bölmə təzələnəndə qalması və itməsi, pəncərədə adlar, 25% səbəbində
   verilə bilməyənlər (səbəbi ilə, göndərilmir), «imtahan sonra yaradılacaq» (yalnız icazə), kağız imtahan, məcburi sahələr, göndərilən yük, ikiqat göndəriş,
   server xətası, uğurdan sonra təzələnmə və ön-doldurma (`chance_student` + `chance_focus=grant`).

   Fayllar OLDUĞU KİMİ icra olunur: ems_ajax_init + core/csrf + core/http + overlay + filter_bar + section_loader +
   exam_chance. Markup əsl Django şablonlarındandır (`_exam_chance_content.html` və daxil etdikləri) — aşağıdakı kiçik
   `render()` yalnız onların istifadə etdiyi teqləri tanıyır. `window.fetch` yerinə `page.server` cavab verir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const CHANCE = read("apps/accounts/static/accounts/js/exam_chance.js");
const SCRIPTS = [
    "static/js/ems_ajax_init.js",
    "static/js/core/csrf.js",
    "static/js/core/http.js",
    "static/js/ems_ui/overlay.js",
    "static/js/ems_ui/filter_bar.js",
    "apps/accounts/static/accounts/js/profile/section_loader.js",
].map(read);

/* ── Django şablonunun kiçik alt-çoxluğu ─────────────────────────────────── */

const TEMPLATE_DIRS = ["apps/accounts/templates", "templates"];
const SKIPPED_INCLUDES = /_content_header\.html$|_kpi_row\.html$|_empty\.html$/; // bu testə aid olmayan hissələr
const URLS = { "accounts:exam_chance": "/accounts/exam-chance/" };
const CLOSERS = { if: /^(elif|else|endif)\b/, for: /^endfor\b/, blocktrans: /^endblocktrans\b/ };
const parsed = {};

const escapeHtml = (value) =>
    String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" })[c]);
const words = (source) => source.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) || [];
const truthy = (value) => (Array.isArray(value) ? value.length > 0 : !!value);

function parse(tokens, closer) {
    const nodes = [];
    while (tokens.length) {
        const token = tokens.shift();
        if (token.startsWith("{{")) {
            nodes.push({ out: token.slice(2, -2).trim() });
        } else if (token.startsWith("{%")) {
            const tag = token.slice(2, -2).trim();
            const name = tag.split(/\s/)[0];
            if (closer && closer.test(tag)) {
                return { nodes, end: tag };
            }
            if (name === "if") {
                const branches = [];
                let check = tag.slice(3);
                for (;;) {
                    const part = parse(tokens, CLOSERS.if);
                    branches.push({ check, nodes: part.nodes });
                    if (part.end === "endif") break;
                    check = part.end === "else" ? null : part.end.slice(5);
                }
                nodes.push({ branches });
            } else if (name === "for") {
                const [, names, list] = tag.match(/^for (.+?) in (.+)$/);
                nodes.push({ names: names.split(/,\s*/), list, body: parse(tokens, CLOSERS.for).nodes });
            } else if (name === "blocktrans") {
                nodes.push({ body: parse(tokens, CLOSERS.blocktrans).nodes });
            } else {
                nodes.push({ tag, name });
            }
        } else if (!token.startsWith("{#")) {
            nodes.push({ text: token });
        }
    }
    return { nodes };
}

const FILTERS = {
    default: (value, arg) => (truthy(value) ? value : arg),
    default_if_none: (value, arg) => (value == null ? arg : value),
    length: (value) => (value || []).length,
    floatformat: (value) => (value === "" || value == null ? "" : Math.round(Number(value))),
    stringformat: (value) => String(value),
    slice: (value) => value,
    truncatechars: (value) => value,
    date: (value) => value,
    json_script: (value, id) => ({
        safe: `<script id="${id}" type="application/json">${JSON.stringify(value).replace(/</g, "\\u003C")}</script>`,
    }),
};

function value(source, context) {
    const [head, ...filters] = source.match(/(?:"[^"]*"|'[^']*'|[^|"'])+/g);
    let result;
    if (/^["']/.test(head)) result = head.slice(1, -1);
    else if (/^\d+$/.test(head)) result = Number(head);
    else if (head === "True" || head === "False") result = head === "True";
    else if (head === "None") result = null;
    else result = head.split(".").reduce((o, key) => (o == null ? undefined : key === "items" ? Object.entries(o) : o[key]), context);
    return filters.reduce((current, filter) => {
        const [, name, arg] = filter.match(/^(\w+)(?::(.+))?$/);
        assert.ok(FILTERS[name], `naməlum şablon süzgəci: ${name}`);
        return FILTERS[name](current, arg === undefined ? undefined : value(arg, context));
    }, result);
}

function condition(source, context) {
    const any = ` ${source} `.split(" or ");
    if (any.length > 1) return any.some((part) => condition(part.trim(), context));
    const every = source.split(" and ");
    if (every.length > 1) return every.every((part) => condition(part.trim(), context));
    if (source.startsWith("not ")) return !condition(source.slice(4), context);
    const compare = source.match(/^(.+?) (==|!=|>|is not|is) (.+)$/);
    if (!compare) return truthy(value(source.trim(), context));
    const [left, right] = [value(compare[1], context), value(compare[3], context)];
    if (compare[2] === ">") return left > right;
    const same = left === right || (left == null && right == null);
    return compare[2] === "==" || compare[2] === "is" ? same : !same;
}

function renderNodes(nodes, context) {
    return nodes.map((node) => {
        if (node.text !== undefined) return node.text;
        if (node.out !== undefined) {
            const result = value(node.out, context);
            return result && result.safe !== undefined ? result.safe : escapeHtml(result == null ? "" : result);
        }
        if (node.branches) {
            const hit = node.branches.find((branch) => branch.check === null || condition(branch.check, context));
            return hit ? renderNodes(hit.nodes, context) : "";
        }
        if (node.list) {
            return (value(node.list, context) || [])
                .map((item) => {
                    const values = node.names.length > 1 ? item : [item];
                    return renderNodes(node.body, { ...context, ...Object.fromEntries(node.names.map((name, i) => [name, values[i]])) });
                }).join("");
        }
        if (node.body) return renderNodes(node.body, context);
        const parts = words(node.tag);
        const as = parts.indexOf("as");
        let result = "";
        if (node.name === "trans") result = value(parts[1], context);
        else if (node.name === "url") result = URLS[value(parts[1], context)];
        else if (node.name === "static") return `/static/${value(parts[1], context)}`;
        else if (node.name === "csrf_token") return '<input type="hidden" name="csrfmiddlewaretoken" value="tok">';
        else if (node.name === "include") {
            const scope = { ...context };
            parts.slice(3).forEach((pair) => {
                const split = pair.indexOf("=");
                scope[pair.slice(0, split)] = value(pair.slice(split + 1), context);
            });
            return render(value(parts[1], context), scope);
        } else if (node.name !== "load") assert.fail(`naməlum şablon teqi: ${node.tag}`);
        if (as !== -1) {
            context[parts[as + 1]] = result;
            return "";
        }
        return escapeHtml(result);
    }).join("");
}

function render(name, context) {
    if (SKIPPED_INCLUDES.test(name)) return "";
    if (!parsed[name]) {
        const file = TEMPLATE_DIRS.map((dir) => `${dir}/${name}`).find((rel) => fs.existsSync(path.join(ROOT, rel)));
        const source = read(file).replace(/\{% comment %\}[\s\S]*?\{% endcomment %\}/g, "");
        parsed[name] = parse(source.split(/(\{%.*?%\}|\{\{.*?\}\}|\{#.*?#\})/).filter(Boolean)).nodes;
    }
    return renderNodes(parsed[name], context);
}

/* ── «Server»: `build_exam_chance_section`-in ünvandan asılı hissəsi ─────── */

const O1 = "11111111-1111-1111-1111-111111111111";
const O2 = "22222222-2222-2222-2222-222222222222";
const EXAM = { id: 5, title: "CS201 yekun", type: "test", date: "20.12.2026" };
const EXAM_2 = { id: 6, title: "CS201 ikinci", type: "test", date: "" };
const PAPER = { id: 0, title: "Kağız üzərində təkrar imtahan", date: "" };
const LATER = { id: "later", title: "İmtahan sonra yaradılacaq — indi yalnız icazə", date: "" };
const REASONS = [
    { value: "retake_25", label: "25% müraciəti", needs_reference: false, needs_note: true, is_retake: true, free_text: true },
    { value: "university", label: "Universitet güzəşti", needs_reference: true, needs_note: true, is_retake: false, free_text: false },
    { value: "technical", label: "Texniki problem", needs_reference: false, needs_note: true, is_retake: false, free_text: false },
    { value: "appeal", label: "Apellyasiya qərarı", needs_reference: false, needs_note: true, is_retake: false, free_text: false },
    { value: "other", label: "Digər", needs_reference: false, needs_note: true, is_retake: false, free_text: true },
];
const ALI = { pk: 1, name: "Əliyev Əli", username: "ali", block: "", exams: "" };
const VELI = { pk: 2, name: "Vəliyev \"Vəli\" <V>", username: "veli", block: "", exams: "" };
const NIGAR = { pk: 3, name: "Nigar Quliyeva", username: "nigar", block: "Fəndən kəsilməyib", exams: "" };
const SONA = { pk: 4, name: "Sona Həsənli", username: "sona", block: "", exams: "5" }; // 5 üzrə 25% artıq verilib
const TURAL = { pk: 5, name: "Tural İsmayılov", username: "tural", block: "", exams: "", permitted: true }; // 25% icazəsi var
const RECENT_URL = "/accounts/profile/?section=exam-chance&chance_exam=5&chance_student=2&chance_focus=grant";

function sectionHtml(search, server) {
    const params = new URLSearchParams(search);
    const get = (name, fallback = "") => params.get(`chance_${name}`) || fallback;
    const offering = get("offering", O1);
    const assessment = get("assessment", "final");
    const isFinal = assessment === "final";
    const query = get("student_q");
    const status = get("status");
    const selected = get("student").split(",");
    const select = (name, label, current, options) => ({
        name, label, kind: "select", value: current, options: options.map((item) => ({ value: item, label: item || "Hamısı" })),
    });
    const rows = server.students
        .filter((person) => !query || person.name.includes(query))
        .filter((person) => status !== "retake" || !person.block)
        .map((person) => ({
            student: { pk: person.pk, username: person.username }, name: person.name, selected: selected.includes(String(person.pk)),
            retake_block: isFinal ? person.block : "25% yalnız finala aiddir", retake_exams: isFinal ? person.exams : "",
            retake_permitted: isFinal && !!person.permitted,
            entry_score: 30, has_score: true, exam_shown: 10, graded: true, total: 40, letter: "F", rt: {}, chances: [],
            result_label: "Kəsilib", result_tone: "danger",
        }));
    const s = {
        selected_org: { id: 1 }, can_decide: true, is_final: isFinal, assessment, period: { id: 1 }, rows, roster_total: server.students.length,
        offering: { id: offering, subject_label: "Proqramlaşdırma" }, focus_grant: get("focus") === "grant", kpi_tiles: [],
        filter_fields: [
            select("chance_offering", "Fənn", offering, [O1, O2]),
            select("chance_assessment", "İmtahan növü", assessment, ["final", "midterm"]),
            select("chance_status", "Nəticə", status, ["", "retake"]),
            { name: "chance_student_q", label: "Tələbə axtarışı", kind: "search", value: query, placeholder: "" },
        ],
        dialog_config: {
            exams: server.exams, paper_exam: isFinal ? server.paper : null, later_exam: isFinal ? LATER : null, note_min: 10, exam_id: get("exam"), reason: get("reason"),
            reasons: REASONS.filter((reason) => isFinal || !reason.is_retake),
        },
        dialog_attrs: { "data-exch-grant": "1", enctype: "multipart/form-data" },
        recent_grants: [{
            prefill_url: RECENT_URL, student: { get_full_name: VELI.name, username: "veli" }, exam_title: EXAM.title,
            exam_category: "final", get_reason_display: "25% müraciəti", extra_attempts: 1, created_at: "20.12.2026 10:00",
        }],
        elsewhere: [{ user: { get_full_name: SONA.name, username: "sona" }, url: `/accounts/profile/?section=exam-chance&chance_offering=${O2}&chance_student=4` }],
    };
    const body = render("accounts/partials/_exam_chance_content.html", { s, superadmin_doc_waiver: server.waived });
    return `<section class="is-active" data-profile-section-panel="exam-chance">${body}</section>`;
}

/* ── Səhifə ──────────────────────────────────────────────────────────────── */

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function settle() {
    for (let i = 0; i < 5; i += 1) await tick();
}

function response(status, payload, url) {
    const text = JSON.stringify(payload);
    return { ok: status < 400, status, url, redirected: false, text: async () => text, json: async () => JSON.parse(text) };
}

async function open({ search = "", students = [ALI, VELI, NIGAR, SONA], exams = [EXAM], paper = null, waived = false } = {}) {
    const server = {
        students, exams, paper, waived, posts: [], loads: [],
        reply: () => [200, { ok: true, message: "2 tələbəyə +1 cəhd verildi." }],
    };
    const start = `?section=exam-chance${search}`;
    const dom = new JSDOM(
        `<!doctype html><html><body><main id="page"><div id="host">${sectionHtml(start, server)}</div></main></body></html>`,
        { runScripts: "outside-only", url: `http://localhost/accounts/profile/${start}` },
    );
    const { window } = dom;
    const { document } = window;
    window.fetch = async (url, options) => {
        if ((options.method || "GET") === "POST") {
            server.posts.push({ url, body: options.body, headers: options.headers });
            return response(...(await server.reply()), url);
        }
        server.loads.push(new URL(url, "http://localhost").searchParams);
        return response(200, { ok: true, html: sectionHtml(url.slice(url.indexOf("?")), server) }, url);
    };
    let opened = 0;
    document.addEventListener("ems:overlay:open", () => { opened += 1; });
    const toasts = [];
    window.EMSToast = { show: (message, level) => toasts.push([message, level]) };
    window.EMSProfile = {
        register(install) {
            install({
                profilePage: document.getElementById("page"), sectionsHost: document.getElementById("host"),
                ajaxSafeSections: ["exam-chance"], sectionFragmentUrlTemplate: "/accounts/profile/section/__SECTION__/",
                profileBaseUrl: "/accounts/profile/", defaultSection: "exam-chance",
                updateSidebarActiveState() {}, isMobileViewport: () => false, setSidebarCollapsed() {},
            });
        },
    };
    if (document.readyState === "loading") {
        await new Promise((resolve) => document.addEventListener("DOMContentLoaded", resolve));
    }
    SCRIPTS.forEach((source) => window.eval(source));
    window.eval(CHANCE);

    const $ = (selector) => document.querySelector(selector);
    const $$ = (selector) => [...document.querySelectorAll(selector)];
    const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true, cancelable: true }));
    const page = {
        window, server, toasts, $, $$, fire,
        get opened() { return opened; },
        box: (person) => $(`#exch-s-${person.pk}`),
        pick(...people) {
            people.forEach((person) => page.box(person).click());
        },
        picked: () => $$("[data-exch-student]").filter((box) => box.checked).map((box) => Number(box.value)),
        count: () => $("[data-exch-count]").textContent,
        dialogOpen: () => !$("#exchDialog").hidden,
        dialog(...people) {
            page.pick(...people);
            $("[data-exch-open]").click();
        },
        choose(selector, next) {
            const select = $(selector);
            select.value = next;
            assert.equal(select.value, next, `seçim yoxdur: ${next}`);
            fire(select, "change");
        },
        reason: (next) => page.choose("[data-exch-reason]", next),
        exam: (next) => page.choose("[data-exch-exam]", next),
        retake(exam) {
            page.reason("retake_25");
            page.exam(exam);
        },
        fields: () => $("form[data-exch-grant]").elements,
        submitButton: () => $("form[data-exch-grant] button[type=submit]"),
        /* 25% üçün səbəb məcburidir (sahib 2026-12-24) — testin mövzusu səbəb deyilsə, boş qeyd doldurulur. */
        fillNote() {
            const note = page.fields().note;
            if (page.$("[data-exch-reason]").value === "retake_25" && !note.value) note.value = "Dekanlığın qərarı";
        },
        async submit({ note = true } = {}) {
            if (note) page.fillNote();
            page.submitButton().click();
            await settle();
        },
        error: () => ($("[data-ems-form-error]").hidden ? "" : $("[data-ems-form-error]").textContent),
        message: (key) => $("[data-exch-dialog]").getAttribute(`data-msg-${key}`),
        names: () => $$("[data-exch-names] li").map((item) => {
            const why = item.querySelector(".exch-names__why");
            return [item.querySelector(".exch-names__name").textContent, why ? why.textContent : ""];
        }),
        exams: () => [...$("[data-exch-exam]").options].map((option) => option.value).filter(Boolean),
        /* Süzgəc dəyişir → əsl filter_bar + section_loader bölməni təzələyir; bölmənin skripti yenidən icra olunur. */
        async filter(name, next) {
            const field = $(`[data-ems-filter][name="${name}"]`);
            field.value = next;
            if (field.tagName === "SELECT") fire(field, "change");
            else window.EMSFilterBar.apply(field.form);
            await settle();
            window.eval(CHANCE);
        },
    };
    await settle();
    return page;
}

/* ── Seçim ───────────────────────────────────────────────────────────────── */

test("ticking rows updates the count, the button and the header checkbox", async () => {
    const page = await open();
    const head = page.$("[data-exch-all]");
    const button = page.$("[data-exch-open]");
    assert.deepEqual([page.count(), button.disabled, page.$("[data-exch-clear]").hidden], ["0", true, true]);
    page.pick(ALI);
    assert.deepEqual([page.count(), button.disabled, page.$("[data-exch-clear]").hidden], ["1", false, false]);
    assert.deepEqual([head.checked, head.indeterminate], [false, true]);
    assert.ok(page.box(ALI).closest("tr").classList.contains("is-picked"));
    page.pick(VELI, NIGAR, SONA);
    assert.deepEqual([page.count(), head.checked, head.indeterminate], ["4", true, false]);
    page.pick(ALI, VELI, NIGAR, SONA);
    assert.deepEqual([page.count(), head.checked, head.indeterminate, button.disabled], ["0", false, false, true]);
    assert.ok(!page.box(ALI).closest("tr").classList.contains("is-picked"));
});

test("select-all ticks and unticks every listed row; «Seçimi təmizlə» clears", async () => {
    const page = await open();
    page.$("[data-exch-all]").click();
    assert.deepEqual([page.picked(), page.count()], [[1, 2, 3, 4], "4"]);
    page.$("[data-exch-all]").click();
    assert.deepEqual([page.picked(), page.count(), page.$("[data-exch-open]").disabled], [[], "0", true]);
    page.pick(ALI, VELI);
    page.$("[data-exch-clear]").click();
    assert.deepEqual([page.picked(), page.count(), page.$("[data-exch-clear]").hidden], [[], "0", true]);
});

test("selection survives a search in the same journal, including rows that are not listed", async () => {
    const page = await open();
    page.pick(ALI, VELI);
    await page.filter("chance_student_q", "Əliyev");
    assert.deepEqual(page.$$("[data-exch-student]").map((box) => box.value), ["1"]);
    assert.deepEqual([page.picked(), page.count(), page.$("[data-exch-open]").disabled], [[1], "2", false]);
    assert.equal(page.$("[data-exch-all]").checked, true);
    page.$("[data-exch-open]").click();
    assert.deepEqual(page.names().map(([name]) => name), [ALI.name, VELI.name]);
    page.$("#exchDialog [data-ems-overlay-close]").click();
    await page.filter("chance_student_q", "");
    assert.deepEqual([page.picked(), page.count()], [[1, 2], "2"]);
});

test("selection is dropped when the journal or the exam type changes", async () => {
    for (const [name, next] of [["chance_offering", O2], ["chance_assessment", "midterm"]]) {
        const page = await open();
        page.pick(ALI, VELI);
        await page.filter(name, next);
        assert.equal(page.server.loads.at(-1).get(name), next);
        assert.deepEqual([page.picked(), page.count(), page.$("[data-exch-open]").disabled], [[], "0", true], name);
    }
});

/* ── Pəncərə ─────────────────────────────────────────────────────────────── */

test("dialog lists the chosen names as text and offers the server's reasons", async () => {
    const page = await open();
    page.dialog(ALI, VELI);
    assert.equal(page.dialogOpen(), true);
    assert.deepEqual(page.names(), [[ALI.name, ""], [VELI.name, ""]]);
    assert.equal(page.$("[data-exch-total]").textContent, "2");
    assert.deepEqual([...page.$("[data-exch-reason]").options].map((o) => o.value), ["", ...REASONS.map((r) => r.value)]);
    assert.equal(page.$("[data-exch-exam]").value, "5", "tək imtahan özü seçilir");
    await page.submit();
    assert.equal(page.error(), page.message("reason"));
    assert.equal(page.server.posts.length, 0);
});

test("midterm dialog has no 25% reason and no `later` or paper exam", async () => {
    const page = await open({ search: "&chance_assessment=midterm", paper: PAPER });
    page.dialog(ALI);
    assert.ok(![...page.$("[data-exch-reason]").options].some((option) => option.value === "retake_25"));
    page.reason("technical");
    assert.deepEqual([page.exams(), page.$("[data-exch-later]").hidden], [["5"], true]);
});

test("25% reason: blocked students are shown with the reason and are not sent", async () => {
    const page = await open();
    page.dialog(ALI, VELI, NIGAR);
    page.reason("technical");
    assert.deepEqual(page.names().map(([, why]) => why), ["", "", ""], "blok yalnız 25%-ə aiddir");
    assert.equal(page.$("[data-exch-some]").hidden, true);
    page.retake("5");
    assert.deepEqual(page.names(), [[ALI.name, ""], [VELI.name, ""], [NIGAR.name, NIGAR.block]]);
    const some = page.$("[data-exch-some]");
    assert.equal(some.hidden, false);
    assert.equal(some.textContent, page.message("some").replace("__N__", "3").replace("__K__", "2"));
    await page.submit();
    const { body } = page.server.posts[0];
    assert.deepEqual(body.getAll("student_ids"), ["1", "2"]);
    assert.deepEqual([body.get("reason"), body.get("exam_id")], ["retake_25", "5"]);
});

test("student with a 25% grant for the chosen exam is left out, for another exam is sent", async () => {
    const page = await open({ exams: [EXAM, EXAM_2] });
    page.dialog(ALI, SONA);
    page.retake("");
    await page.submit();
    assert.equal(page.error(), page.message("exam"));
    page.exam("5");
    assert.equal(page.error(), "", "seçim xətanı silir");
    assert.deepEqual(page.names(), [[ALI.name, ""], [SONA.name, page.message("already")]]);
    page.exam("6");
    assert.deepEqual(page.names(), [[ALI.name, ""], [SONA.name, ""]]);
    page.exam("5");
    await page.submit();
    assert.deepEqual(page.server.posts[0].body.getAll("student_ids"), ["1"]);
});

test("everyone blocked: submit is disabled and nothing is sent; another reason enables it", async () => {
    const page = await open();
    page.dialog(NIGAR, SONA);
    page.retake("5");
    assert.equal(page.submitButton().disabled, true);
    assert.equal(page.$("[data-exch-some]").textContent, page.message("nobody"));
    page.fillNote();
    page.fire(page.$("form[data-exch-grant]"), "submit"); // Enter
    await settle();
    assert.equal(page.server.posts.length, 0);
    assert.equal(page.error(), page.message("nobody"));
    page.reason("technical");
    assert.equal(page.submitButton().disabled, false);
});

test("paper exam is offered only with the 25% reason", async () => {
    const page = await open({ paper: PAPER });
    page.dialog(ALI);
    assert.deepEqual(page.exams(), ["5"]);
    page.reason("retake_25");
    assert.deepEqual(page.exams(), ["later", "5", "0"]);
    page.exam("0");
    page.reason("technical");
    assert.deepEqual(page.exams(), ["5"]);
    page.reason("retake_25");
    page.exam("0");
    await page.submit();
    assert.equal(page.server.posts[0].body.get("exam_id"), "0");
});

test("finished semester: only «later» and the paper exam exist and they need the 25% reason", async () => {
    const page = await open({ exams: [], paper: PAPER });
    page.dialog(ALI);
    page.reason("technical");
    assert.equal(page.$("[data-exch-exam]").options[0].textContent, page.message("no-exam"));
    await page.submit();
    assert.equal(page.error(), page.message("exam"));
    page.reason("retake_25");
    assert.deepEqual(page.exams(), ["later", "0"]);
});

test("«exam created later» is first and preselected for 25%, with its own note, and is sent as `later`", async () => {
    const page = await open({ exams: [EXAM, EXAM_2] });
    const notes = () => [page.$("[data-exch-later]").hidden, page.$("[data-exch-effect]").hidden];
    page.dialog(ALI, SONA);
    assert.deepEqual([page.exams(), notes()], [["5", "6"], [true, false]]);
    page.exam("6");
    page.reason("retake_25");
    assert.deepEqual(page.exams(), ["later", "5", "6"]);
    assert.deepEqual([page.$("[data-exch-exam]").value, notes()], ["later", [false, true]]);
    assert.deepEqual(page.names().map(([, why]) => why), ["", ""], "başqa imtahanın 25%-i icazəyə mane deyil");
    page.exam("6");
    assert.deepEqual(notes(), [true, false]);
    page.exam("later");
    page.reason("technical");
    assert.deepEqual([page.exams(), page.$("[data-exch-exam]").value, notes()], [["5", "6"], "", [true, false]]);
    page.reason("retake_25");
    assert.equal(page.$("[data-exch-exam]").value, "later", "səbəb hər seçiləndə yenidən ön-seçilir");
    await page.submit();
    const { body } = page.server.posts[0];
    assert.deepEqual([body.get("reason"), body.get("exam_id"), body.getAll("student_ids")], ["retake_25", "later", ["1", "4"]]);
});

test("student who already has the 25% permission is blocked for `later` only", async () => {
    const page = await open({ students: [ALI, TURAL, { ...NIGAR, permitted: true }] });
    page.dialog(ALI, TURAL, NIGAR);
    page.reason("retake_25");
    assert.deepEqual(page.names(), [[ALI.name, ""], [NIGAR.name, NIGAR.block], [TURAL.name, page.message("permitted")]]);
    page.exam("5");
    assert.deepEqual(page.names(), [[ALI.name, ""], [NIGAR.name, NIGAR.block], [TURAL.name, ""]]);
    page.reason("technical");
    assert.deepEqual(page.names().map(([, why]) => why), ["", "", ""]);
    page.reason("retake_25");
    await page.submit();
    assert.deepEqual(page.server.posts[0].body.getAll("student_ids"), ["1"]);
});

test("only permitted students chosen: `later` cannot be submitted, a real exam can", async () => {
    const page = await open({ students: [ALI, TURAL] });
    page.dialog(TURAL);
    page.reason("retake_25");
    assert.deepEqual([page.submitButton().disabled, page.$("[data-exch-some]").textContent], [true, page.message("nobody")]);
    page.exam("5");
    assert.deepEqual([page.submitButton().disabled, page.$("[data-exch-some]").hidden], [false, true]);
    await page.submit();
    assert.deepEqual(page.server.posts[0].body.getAll("student_ids"), ["5"]);
});

test("«Digər» needs a text of at least note_min characters", async () => {
    const page = await open();
    page.dialog(ALI);
    page.reason("other");
    assert.equal(page.$("[data-exch-note-wrap]").hidden, false);
    assert.equal(page.$("[data-exch-note-label]").textContent, page.$("[data-exch-dialog]").getAttribute("data-label-free-text"));
    page.fields().note.value = "  123456789  ";
    await page.submit();
    assert.equal(page.error(), page.message("free-text").replace("__N__", "10"));
    assert.equal(page.server.posts.length, 0);
    page.fields().note.value = "1234567890";
    await page.submit();
    assert.equal(page.server.posts[0].body.get("note"), "1234567890");
});

test("university reason needs the order number and the date", async () => {
    const page = await open();
    page.dialog(ALI);
    page.reason("university");
    assert.equal(page.$("[data-exch-ref]").hidden, false);
    page.fields().note.value = "Rektorun qərarı ilə";
    for (const [number, date] of [["", ""], ["12/A", ""], ["  ", "2026-12-20"]]) {
        page.fields().reference_number.value = number;
        page.fields().reference_date.value = date;
        await page.submit();
        assert.equal(page.error(), page.message("reference"));
    }
    assert.equal(page.server.posts.length, 0);
    page.fields().reference_number.value = "12/A";
    await page.submit();
    const { body } = page.server.posts[0];
    assert.deepEqual([body.get("reference_number"), body.get("reference_date")], ["12/A", "2026-12-20"]);
});

test("data-waived=1 lets the university reason through without the order", async () => {
    const page = await open({ waived: true });
    assert.equal(page.$("[data-exch-dialog]").getAttribute("data-waived"), "1");
    page.dialog(ALI);
    page.reason("university");
    page.fields().note.value = "Rektorun qərarı ilə";
    await page.submit();
    assert.equal(page.server.posts.length, 1);
});

/* ── Göndəriş ────────────────────────────────────────────────────────────── */

test("payload: offering, CSRF, receipt for one student only; stale hidden fields are not sent", async () => {
    const page = await open();
    page.dialog(ALI);
    page.reason("university");
    page.fields().note.value = "Köhnə qeyd burada qalıb";
    page.fields().reference_number.value = "12/A";
    page.fields().reference_date.value = "2026-12-20";
    page.fields().extra_attempts.value = "3";
    page.reason("retake_25");
    assert.deepEqual(
        ["ref", "note-wrap", "extra-wrap", "receipt-wrap"].map((name) => page.$(`[data-exch-${name}]`).hidden),
        [true, false, true, false],
    );
    await page.submit();
    const [{ url, body, headers }] = page.server.posts;
    assert.equal(url, "/accounts/exam-chance/");
    assert.equal(headers["X-CSRFToken"], "tok");
    assert.equal(body.get("offering"), O1);
    assert.equal(body.get("note"), "Köhnə qeyd burada qalıb", "səbəb mətni səbəb dəyişəndə itmir");
    ["reference_number", "reference_date", "extra_attempts"].forEach((name) => assert.equal(body.has(name), false, name));
    assert.deepEqual([body.has("payment_receipt"), body.has("document")], [true, true]);
});

test("payload: non-25% reason keeps note and attempts, drops the order and the receipt", async () => {
    const page = await open();
    page.dialog(ALI, VELI);
    page.reason("retake_25");
    assert.equal(page.$("[data-exch-receipt-wrap]").hidden, true, "çek bir nəfərindir");
    page.reason("university");
    page.fields().reference_number.value = "12/A";
    page.reason("technical");
    page.fields().note.value = "Server dayandı, imtahan kəsildi";
    page.fields().extra_attempts.value = "2";
    await page.submit();
    const { body } = page.server.posts[0];
    assert.deepEqual([body.get("extra_attempts"), body.get("note")], ["2", "Server dayandı, imtahan kəsildi"]);
    ["reference_number", "reference_date", "payment_receipt"].forEach((name) => assert.equal(body.has(name), false, name));
});

test("double submit sends one request", async () => {
    const page = await open();
    let answer;
    page.server.reply = () => new Promise((resolve) => { answer = resolve; });
    page.dialog(ALI);
    page.reason("retake_25");
    await page.submit();
    assert.equal(page.submitButton().disabled, true);
    page.fire(page.$("form[data-exch-grant]"), "submit");
    page.exam("5"); // siyahı yenidən çəkilir, düymə açılsa da ikinci sorğu getmir
    await page.submit();
    assert.equal(page.server.posts.length, 1);
    answer([200, { ok: true, message: "OK" }]);
    await settle();
    assert.equal(page.server.posts.length, 1);
    assert.equal(page.toasts.length, 1);
});

test("server error is shown, the dialog stays and the button works again", async () => {
    const page = await open();
    const replies = [[400, { ok: false, error: "Bu imtahan seçilmiş fənnə aid deyil." }], [500, "x"], [200, { ok: true, message: "OK" }]];
    page.server.reply = () => replies.shift();
    page.dialog(ALI, VELI);
    page.reason("retake_25");
    await page.submit();
    assert.equal(page.error(), "Bu imtahan seçilmiş fənnə aid deyil.");
    assert.deepEqual([page.dialogOpen(), page.submitButton().disabled, page.count()], [true, false, "2"]);
    await page.submit();
    assert.equal(page.error(), page.message("load"));
    assert.equal(page.server.loads.length, 0);
    await page.submit();
    assert.equal(page.server.posts.length, 3);
    assert.deepEqual(page.server.posts[2].body.getAll("student_ids"), ["1", "2"]);
    assert.equal(page.dialogOpen(), false);
});

test("success clears the selection, shows the toast and reloads with the current filters", async () => {
    const page = await open({ search: "&chance_status=retake&chance_exam=5&chance_student=1&chance_focus=grant" });
    page.$('[name="chance_student_q"]').value = "Əli";
    page.reason("retake_25");
    await page.submit();
    assert.deepEqual(page.toasts, [["2 tələbəyə +1 cəhd verildi.", "success"]]);
    assert.equal(page.server.loads.length, 1);
    const sent = page.server.loads[0];
    const expected = { section: "exam-chance", chance_offering: O1, chance_assessment: "final", chance_status: "retake", chance_student_q: "Əli" };
    Object.entries(expected).forEach(([name, next]) => assert.equal(sent.get(name), next, name));
    const shown = new URLSearchParams(page.window.location.search);
    ["chance_student", "chance_exam", "chance_focus"].forEach((name) => {
        assert.equal(sent.has(name), false, name);
        assert.equal(shown.has(name), false, name);
    });
    assert.deepEqual([page.picked(), page.count(), page.dialogOpen(), page.opened], [[], "0", false, 1]);
});

/* ── Ön-doldurma ─────────────────────────────────────────────────────────── */

test("prefill in the address ticks the student and opens the dialog once, not after a filter reload", async () => {
    const page = await open({ search: "&chance_exam=6&chance_student=2&chance_focus=grant", exams: [EXAM, EXAM_2] });
    assert.deepEqual([page.picked(), page.count(), page.dialogOpen(), page.opened], [[2], "1", true, 1]);
    assert.equal(page.$("[data-exch-exam]").value, "6");
    assert.deepEqual(page.names(), [[VELI.name, ""]]);
    page.$("#exchDialog [data-ems-overlay-close]").click();
    page.pick(VELI, ALI);
    await page.filter("chance_status", "retake");
    assert.equal(page.server.loads.at(-1).get("chance_student"), "2", "parametr ünvanda qalır");
    assert.deepEqual([page.picked(), page.dialogOpen(), page.opened], [[1], false, 1], "istifadəçinin seçimi üstündür");
});

test("prefill without chance_focus only ticks the student", async () => {
    const page = await open({ search: "&chance_student=1,4" });
    assert.deepEqual([page.picked(), page.count(), page.opened], [[1, 4], "2", 0]);
});

test("click on a recent grant ticks that student and opens the dialog; again after closing", async () => {
    const page = await open();
    page.pick(ALI);
    for (const turn of [1, 2]) {
        page.$("tr[data-exch-prefill] td").click();
        await settle();
        assert.equal(page.server.loads.at(-1).get("chance_student"), "2");
        assert.deepEqual([page.picked(), page.dialogOpen(), page.opened], [[2], true, turn]);
        page.$("#exchDialog [data-ems-overlay-close]").click();
    }
    await page.filter("chance_status", "retake");
    assert.deepEqual([page.picked(), page.dialogOpen(), page.opened], [[2], false, 2]);
});

test("recent grant clicked on a prefilled page does not reopen the dialog after a filter reload", async () => {
    const page = await open({ search: "&chance_exam=5&chance_student=1&chance_focus=grant" });
    page.$("#exchDialog [data-ems-overlay-close]").click();
    page.$("tr[data-exch-prefill] a.exch-prefill").click();
    await settle();
    assert.deepEqual([page.picked(), page.dialogOpen(), page.opened], [[2], true, 2]);
    page.$("#exchDialog [data-ems-overlay-close]").click();
    await page.filter("chance_status", "retake");
    assert.deepEqual([page.dialogOpen(), page.opened], [false, 2]);
});

test("student found in another group: the link opens that journal with the student ticked", async () => {
    const page = await open();
    page.pick(ALI);
    page.$("a[data-exch-nav]").click();
    await settle();
    assert.equal(page.$("[data-exch-roster]").getAttribute("data-offering"), O2);
    assert.deepEqual([page.picked(), page.count(), page.opened], [[4], "1", 0]);
});

test("link from the exam wizard: 25% reason and «later» are preselected", async () => {
    const page = await open({ search: "&chance_student=1&chance_focus=grant&chance_reason=retake_25" });
    assert.equal(page.dialogOpen(), true);
    assert.deepEqual([page.$("[data-exch-reason]").value, page.$("[data-exch-exam]").value], ["retake_25", "later"]);
});

/* ── Toplu 25% (sahib 2026-12-24) ── */

test("«Bütün qrupu seç» + «Seçilənlərə 25% şansı ver»: reason preset, text required, document optional", async () => {
    const page = await open();
    const heads = page.$$("[data-exch-all]");
    assert.equal(heads.length, 2);
    heads[1].click();
    assert.deepEqual([page.count(), heads[0].checked], ["4", true]);
    page.$('[data-exch-open="retake_25"]').click();
    assert.equal(page.$("[data-exch-reason]").value, "retake_25");
    assert.equal(page.$("[data-exch-exam]").value, "later");
    assert.equal(page.$("[data-exch-note-wrap]").hidden, false);
    await page.submit({ note: false });
    assert.equal(page.error(), page.message("free-text").replace("__N__", "10"));
    assert.equal(page.server.posts.length, 0);
    page.fields().note.value = "Rektorluğun qərarı";
    await page.submit();
    assert.equal(page.server.posts[0].body.get("note"), "Rektorluğun qərarı");
});
