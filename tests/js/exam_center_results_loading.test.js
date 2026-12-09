/* ═══════════════════════════════════════════════════════════════════════════
   «Yekun imtahan nəticələri» — yüklənmə vəziyyətləri (sahib 2026-12-09: «boş ağ qutular, uzun müddət
   "hesablanır", nə baş verdiyi bilinmir»).

   Yoxlanır: açılışda iki PARALEL sorğu (parts=table / parts=stats), skelet sətirlər + kartlar, üst zolaq,
   aria-busy; cavabdan sonra skeletlər gedir; filtr dəyişəndə köhnə məlumat sönük qalır (debounce), köhnə sorğu
   AbortController ilə dayanır və gec gələn köhnə cavab təzəsinin üstünə yazılmır; xətada «Yenidən cəhd et»,
   oflaynda bağlantı mətni; ÜMG əhatəsi yalnız xülasəni istəyir; sətrin vərəqi — tələbənin öz vərəqi
   (`?student=`), qrupun bütöv vərəqi qrup seçiləndə yuxarıda. Fayllar OLDUĞU KİMİ icra olunur.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const JS = "apps/accounts/static/accounts/js/profile/";
const read = (name) => fs.readFileSync(path.join(ROOT, JS, name), "utf8");
const SCRIPTS = ["exam_center_results_cells.js", "exam_center_results_loading.js", "exam_center_results_render.js", "exam_center_results.js"].map(read);

const ZERO = "00000000-0000-0000-0000-000000000000";
const I18N = {
    all: "Hamısı",
    loading: "Nəticələr hesablanır…",
    loading_hint: "bir az çəkə bilər",
    error: "Məlumat yüklənmədi.",
    retry: "Yenidən cəhd et",
    offline: "İnternet bağlantısı yoxdur.",
    stats_error: "Xülasə yüklənmədi.",
    stale: "arxa planda yenilənir",
    none: "Nəticə tapılmadı.",
    rows: "sətir",
    updated: "hesablanıb",
    sheet: "Yekun bal vərəqi",
    sheet_student: "Tələbənin yekun bal vərəqi",
    sheet_group: "Qrupun yekun bal vərəqi",
    top_empty: "ÜMG yoxdur",
    kpi_count: "Tələbə × fənn",
};

const FILTERS = ["year", "period", "faculty", "specialty", "chair", "course", "form", "group", "subject", "kind", "status"];

function html() {
    const selects = FILTERS.map((key) => `<select data-efr-filter="${key}"><option value="">Hamısı</option></select>`).join("");
    const heads = ['<th>#</th>', '<th data-efr-sort="name"><button type="button" class="ems-sort">Tələbə <span class="ems-sort__arrow">↕</span></button></th>']
        .concat(Array.from({ length: 11 }, () => "<th></th>"))
        .join("");
    const skelRows = Array.from({ length: 8 }, () => '<tr class="efr-skel-row"><td></td></tr>').join("");
    return (
        '<!doctype html><html><body><section data-profile-section-panel="exam-center-results">' +
        `<div class="efr" data-efr data-data-url="/data/" data-export-url="/export/" data-sheet-url="/sheet/${ZERO}/xlsx/" data-apply-url="/apply/">` +
        '<div class="efr-progress is-active" data-efr-progress><span></span></div>' +
        selects +
        '<input type="search" data-efr-q>' +
        '<p data-efr-meta></p>' +
        '<div class="ems-kpis efr-kpis" data-efr-kpis aria-busy="true"><div class="ems-kpi ems-kpi--skeleton"></div></div>' +
        '<div class="efr-state ems-state" data-efr-stats-state hidden></div>' +
        '<div data-efr-letters hidden></div>' +
        '<div class="efr-top__body" data-efr-top-body aria-busy="true">' +
        '<button type="button" data-efr-uomg="semester">s</button><button type="button" data-efr-uomg="year">y</button>' +
        '<ol data-efr-top><li class="efr-skel-top"></li></ol></div>' +
        '<div data-efr-group-sheets hidden></div>' +
        '<div class="efr-tablebox" data-efr-box aria-busy="true"><div data-efr-scroll>' +
        `<table class="efr-table"><thead><tr>${heads}</tr></thead><tbody data-efr-rows>${skelRows}</tbody></table>` +
        '<div data-efr-more hidden></div></div>' +
        '<div class="efr-state ems-state" data-efr-state data-kind="loading" role="status"><p>Nəticələr hesablanır…</p></div>' +
        '<div data-efr-pager></div></div>' +
        "</div>" +
        `<script type="application/json" id="efr-i18n">${JSON.stringify(I18N)}</script>` +
        "</section></body></html>"
    );
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function makePage({ online = true } = {}) {
    const dom = new JSDOM(html(), { runScripts: "outside-only", url: "http://localhost/accounts/profile/" });
    const { window } = dom;
    Object.defineProperty(window.navigator, "onLine", { value: online, configurable: true, writable: true });
    const calls = [];
    window.EMSCore = {
        fetchJSON(url, options) {
            const call = { url, params: new URL(url, "http://localhost").searchParams, signal: options && options.signal, ...deferred() };
            if (call.signal) {
                call.signal.addEventListener("abort", () => {
                    const error = new window.Error("aborted");
                    error.name = "AbortError";
                    call.reject(error);
                });
            }
            calls.push(call);
            return call.promise;
        },
    };
    window.EMSSearchInput = { bind() {} };
    window.EMSPager = { render() {} };
    window.EMSBootstrapSelect = { refresh() {} };
    window.EMSReady = (fn) => fn();
    SCRIPTS.forEach((code) => window.eval(code));
    const doc = window.document;
    return { window, doc, calls, root: doc.querySelector("[data-efr]") };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function period() {
    return { year: "2025/2026", period: "p1", label: "2025/2026 — Payız", years: ["2025/2026"], seasons: [{ id: "p1", text: "Payız" }] };
}

function row(n, extra = {}) {
    return {
        id: `e${n}`, offering: `off-${n}`, student_id: String(100 + n), name: `Tələbə ${n}`, username: `u${n}`, fin: "",
        group: "KE-101", subject: "Fənn", kind: "", kind_label: "", entry: 40, exam: 40, appeal: null, total: 80,
        letter: "B", status: "passed", reason: "", status_label: "Keçdi", resit: false, ...extra,
    };
}

function tablePayload(rows, extra = {}) {
    return {
        period: period(), built_at: "10:00", stale: false, lazy: false, total: rows.length, rows,
        page: 1, pages: 1, first: 1, last: rows.length, options: {}, group_sheets: [], ...extra,
    };
}

function statsPayload() {
    const letters = ["A", "B", "C", "D", "E", "F"].map((letter) => ({ letter, count: 0, pct: 0 }));
    return {
        period: period(), built_at: "10:00", stale: false,
        summary: { count: 1, passed: 1, failed: 0, qb: 0, exam25: 0, none: 0, appeal: 0, graded: 1, average: 80, pass_rate: 100, letters },
        top: [{ name: "Tələbə 1", username: "u1", group: "KE-101", uomg: 80, credits: 5, subjects: 1, fails: 0 }],
    };
}

const byPart = (calls, part) => calls.filter((call) => call.params.get("parts") === part);

test("open: two parallel requests, skeleton rows + cards, progress bar, aria-busy and a loading text", async () => {
    const { doc, calls, root } = makePage();
    assert.equal(byPart(calls, "table").length, 1);
    assert.equal(byPart(calls, "stats").length, 1);
    assert.equal(byPart(calls, "table")[0].params.get("rows_only"), null);
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr.efr-skel-row").length, 8);
    assert.equal(doc.querySelectorAll("[data-efr-kpis] .efr-skel-kpi").length, 6);
    assert.equal(doc.querySelectorAll("[data-efr-top] .efr-skel-top").length, 5);
    assert.ok(doc.querySelector("[data-efr-progress]").classList.contains("is-active"));
    assert.equal(doc.querySelector("[data-efr-box]").getAttribute("aria-busy"), "true");
    assert.equal(doc.querySelector("[data-efr-kpis]").getAttribute("aria-busy"), "true");
    const box = doc.querySelector("[data-efr-state]");
    assert.equal(box.hidden, false);
    assert.equal(box.getAttribute("role"), "status");
    assert.match(box.textContent, /Nəticələr hesablanır…/);
    assert.ok(root._efrBound);
});

test("table renders without waiting for the slow stats; skeletons go, progress stops when both are done", async () => {
    const { doc, calls } = makePage();
    byPart(calls, "table")[0].resolve(tablePayload([row(1)]));
    await tick();
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr").length, 1);
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr.efr-skel-row").length, 0);
    assert.equal(doc.querySelector("[data-efr-box]").getAttribute("aria-busy"), "false");
    assert.equal(doc.querySelector("[data-efr-state]").hidden, true);
    assert.ok(doc.querySelector("[data-efr-progress]").classList.contains("is-active"), "stats still loading");
    assert.equal(doc.querySelectorAll("[data-efr-kpis] .efr-skel-kpi").length, 6);
    byPart(calls, "stats")[0].resolve(statsPayload());
    await tick();
    assert.equal(doc.querySelectorAll("[data-efr-kpis] .efr-skel-kpi").length, 0);
    assert.equal(doc.querySelectorAll("[data-efr-kpis] .ems-kpi").length, 6);
    assert.equal(doc.querySelector("[data-efr-top] .efr-top__score").textContent, "80");
    assert.equal(doc.querySelector("[data-efr-kpis]").getAttribute("aria-busy"), "false");
    assert.equal(doc.querySelector("[data-efr-progress]").classList.contains("is-active"), false);
});

test("per-row sheet link is the student's own sheet (?student=<User pk>)", async () => {
    const { doc, calls } = makePage();
    byPart(calls, "table")[0].resolve(tablePayload([row(1), row(2)]));
    await tick();
    const links = [...doc.querySelectorAll("a.efr-sheet")];
    assert.deepEqual(links.map((a) => a.getAttribute("href")), [`/sheet/off-1/xlsx/?student=101`, `/sheet/off-2/xlsx/?student=102`]);
    assert.equal(links[0].title, "Tələbənin yekun bal vərəqi — Fənn");
});

test("group filter: the whole group's sheet stays available above the table", async () => {
    const { doc, calls } = makePage();
    byPart(calls, "table")[0].resolve(tablePayload([row(1)], { group_sheets: [{ offering: "off-9", subject: "Riyaziyyat" }] }));
    await tick();
    const box = doc.querySelector("[data-efr-group-sheets]");
    assert.equal(box.hidden, false);
    const link = box.querySelector("a");
    assert.equal(link.getAttribute("href"), "/sheet/off-9/xlsx/");
    assert.match(link.title, /Qrupun yekun bal vərəqi — Riyaziyyat/);
});

test("filter change: debounced, keeps previous rows dimmed, aborts the stale request and ignores its late answer", async () => {
    const { window, doc, calls } = makePage();
    byPart(calls, "table")[0].resolve(tablePayload([row(1)]));
    byPart(calls, "stats")[0].resolve(statsPayload());
    await tick();
    const status = doc.querySelector('[data-efr-filter="status"]');
    status.appendChild(new window.Option("Keçənlər", "passed"));
    status.appendChild(new window.Option("Kəsilənlər", "failed"));
    status.value = "passed";
    status.dispatchEvent(new window.Event("change"));
    status.value = "failed";
    status.dispatchEvent(new window.Event("change"));
    assert.equal(byPart(calls, "table").length, 1, "debounced — nothing sent yet");
    await sleep(300);
    assert.equal(byPart(calls, "table").length, 2, "two quick changes → one request");
    const box = doc.querySelector("[data-efr-box]");
    assert.ok(box.classList.contains("is-refreshing"));
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr").length, 1, "previous data stays visible");
    assert.equal(byPart(calls, "table")[1].params.get("status"), "failed");
    // Üçüncü dəyişiklik: ikinci sorğu hələ cavab verməyib → dayandırılır.
    status.value = "passed";
    status.dispatchEvent(new window.Event("change"));
    await sleep(300);
    const [, stale, fresh] = byPart(calls, "table");
    assert.equal(stale.signal.aborted, true);
    fresh.resolve(tablePayload([row(7), row(8)]));
    await tick();
    stale.resolve(tablePayload([row(3)])); // gec gələn köhnə cavab (abort-dan sonra) — heç nə dəyişmir
    await tick();
    assert.deepEqual([...doc.querySelectorAll(".efr-who__user")].map((n) => n.textContent), ["u7", "u8"]);
    assert.equal(box.classList.contains("is-refreshing"), false);
});

test("error: «Yenidən cəhd et» re-requests and recovers", async () => {
    const { doc, calls } = makePage();
    const error = new Error("HTTP 500");
    error.status = 500;
    byPart(calls, "table")[0].reject(error);
    await tick();
    const box = doc.querySelector("[data-efr-state]");
    assert.equal(box.getAttribute("role"), "alert");
    assert.match(box.textContent, /Məlumat yüklənmədi\./);
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr").length, 0, "no fake skeleton after failure");
    assert.equal(doc.querySelector("[data-efr-box]").getAttribute("aria-busy"), "false");
    const retry = box.querySelector("[data-efr-retry]");
    assert.match(retry.textContent, /Yenidən cəhd et/);
    retry.click();
    assert.equal(byPart(calls, "table").length, 2);
    byPart(calls, "table")[1].resolve(tablePayload([row(1)]));
    await tick();
    assert.equal(box.hidden, true);
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr").length, 1);
});

test("offline: shows the connection message (table and stats)", async () => {
    const { doc, calls } = makePage({ online: false });
    byPart(calls, "table")[0].reject(new TypeError("Failed to fetch"));
    byPart(calls, "stats")[0].reject(new TypeError("Failed to fetch"));
    await tick();
    assert.match(doc.querySelector("[data-efr-state]").textContent, /İnternet bağlantısı yoxdur/);
    const stats = doc.querySelector("[data-efr-stats-state]");
    assert.equal(stats.hidden, false);
    assert.match(stats.textContent, /İnternet bağlantısı yoxdur/);
    assert.ok(stats.querySelector("[data-efr-retry]"));
});

test("ÜMG scope toggle asks only for the stats part; stale data is labelled", async () => {
    const { doc, calls } = makePage();
    byPart(calls, "table")[0].resolve(tablePayload([row(1)], { stale: true }));
    byPart(calls, "stats")[0].resolve(statsPayload());
    await tick();
    assert.match(doc.querySelector("[data-efr-meta]").textContent, /arxa planda yenilənir/);
    doc.querySelector('[data-efr-uomg="year"]').click();
    assert.equal(byPart(calls, "table").length, 1);
    assert.equal(byPart(calls, "stats").length, 2);
    assert.equal(byPart(calls, "stats")[1].params.get("uomg"), "year");
    assert.ok(doc.querySelector("[data-efr]").classList.contains("is-stats-refreshing"));
});

test("channel: an older answer that ignores abort still never wins over a newer one", async () => {
    const { window } = makePage();
    const L = window.EMSFinalResultsLoading;
    const chan = L.channel();
    const older = deferred();
    const newer = deferred();
    const seen = [];
    const errors = [];
    chan.run(() => older.promise).then((v) => seen.push(v), (e) => errors.push(L.classify(e)));
    chan.run(() => newer.promise).then((v) => seen.push(v), (e) => errors.push(L.classify(e)));
    newer.resolve("new");
    await tick();
    older.resolve("old");
    await tick();
    assert.deepEqual(seen, ["new"]);
    assert.deepEqual(errors, ["abort"]);
    assert.equal(chan.pending(), false);
});

test("semester not built yet (pending): skeletons stay, loading text shown, both parts asked again after a delay", async () => {
    const { window, doc, calls } = makePage();
    const timers = [];
    window.setTimeout = (fn, ms) => {
        timers.push({ fn, ms });
        return timers.length;
    };
    byPart(calls, "table")[0].resolve({ pending: true, period: period() });
    byPart(calls, "stats")[0].resolve({ pending: true, period: period() });
    await tick();
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr.efr-skel-row").length, 8);
    assert.equal(doc.querySelector("[data-efr-state]").hidden, false);
    assert.equal(doc.querySelectorAll("[data-efr-kpis] .efr-skel-kpi").length, 6);
    const polls = timers.filter((timer) => timer.ms === 2000);
    assert.equal(polls.length, 1, "one retry scheduled");
    polls[0].fn();
    assert.equal(byPart(calls, "table").length, 2);
    assert.equal(byPart(calls, "stats").length, 2);
    byPart(calls, "table")[1].resolve(tablePayload([row(1)]));
    await tick();
    assert.equal(doc.querySelectorAll("[data-efr-rows] tr.efr-skel-row").length, 0);
    assert.equal(timers.filter((timer) => timer.ms === 2000).length, 1, "no further retry once the data is there");
});

test("year ÜMG with a semester still building (top_pending): summary shown, ranking stays «hazırlanır», only stats re-asked", async () => {
    const { window, doc, calls } = makePage();
    const timers = [];
    window.setTimeout = (fn, ms) => {
        timers.push({ fn, ms });
        return timers.length;
    };
    byPart(calls, "table")[0].resolve(tablePayload([row(1)]));
    byPart(calls, "stats")[0].resolve({ ...statsPayload(), top: [], top_pending: true });
    await tick();
    assert.equal(doc.querySelectorAll("[data-efr-kpis] .efr-skel-kpi").length, 0, "summary rendered");
    assert.equal(doc.querySelectorAll("[data-efr-top] .efr-skel-top").length, 5, "ranking keeps the skeleton");
    assert.equal(doc.querySelector("[data-efr-top]").textContent.includes("ÜMG yoxdur"), false, "no misleading empty ranking");
    const statsBox = doc.querySelector("[data-efr-stats-state]");
    assert.equal(statsBox.hidden, false);
    assert.equal(statsBox.getAttribute("data-kind"), "loading");
    const polls = timers.filter((timer) => timer.ms === 2000);
    assert.equal(polls.length, 1, "one stats retry scheduled");
    polls[0].fn();
    assert.equal(byPart(calls, "stats").length, 2, "stats asked again");
    assert.equal(byPart(calls, "table").length, 1, "table is not reloaded");
    byPart(calls, "stats")[1].resolve(statsPayload());
    await tick();
    assert.equal(doc.querySelectorAll("[data-efr-top] .efr-skel-top").length, 0);
    assert.equal(statsBox.hidden, true);
    assert.equal(timers.filter((timer) => timer.ms === 2000).length, 1, "no further retry once the full ranking is there");
});

test("row that is not on the official sheet (suspended / completed) has no per-row sheet link", async () => {
    const { doc, calls } = makePage();
    byPart(calls, "table")[0].resolve(tablePayload([row(1), row(2, { student_id: "" })]));
    await tick();
    const links = [...doc.querySelectorAll("a.efr-sheet")];
    assert.deepEqual(links.map((a) => a.getAttribute("href")), ["/sheet/off-1/xlsx/?student=101"]);
});
