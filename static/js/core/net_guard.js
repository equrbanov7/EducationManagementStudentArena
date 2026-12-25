/**
 * net_guard.js — «İnternet kəsilib» zolağı bütün səhifələrdə (sahib 2026-12-25: «riskli yerlərin hər birində yazsın»).
 * Markup və hər yerin öz mətni: templates/partials/_net_guard.html.
 *
 * * KƏSİLMƏ — `offline` hadisəsi dərhal. «Wi-Fi var, internet yox»: səhifədə yazılıb və ya dialoq açıqdırsa 20 san.-dən
 *   bir kiçik statik fayl istənilir (bazaya düşmür); `ems:net-fail` (core/http.js) — dərhal yoxlanılır. İki uğursuz
 *   yoxlama = kəsilib.
 * * KƏSİLİBSƏ — POST forması göndərilmir (öz oflayn axını olan `data-ems-offline-own` istisna) və səhifədən çıxaran
 *   keçid açılmır: hər ikisi brauzerin xəta səhifəsini açıb yazılanı itirərdi. Zolaq yanıb-sönür.
 * * QAYIDIŞ — səhifə YENİLƏNMİR, yazılanlar yerindədir; yaşıl zolaq «yenidən basın» deyir.
 * Jurnal, imtahan balı siyahısı və sillabus öz pəncərəsini göstərir (net_guard.css), tələbənin imtahan səhifəsi
 * (`SKIP`) istisnadır.
 */
(function (window, document) {
    "use strict";

    var EVERY_MS = 20000;
    var RECHECK_MS = 2000;
    var DOWN_EVERY_MS = 3000;
    var TIMEOUT_MS = 5000;
    var BACK_MS = 9000;
    var SKIP = /^\/exams\/[^/]+\/attempt\/\d+\/$/; // tələbənin imtahanı — cavabları saxlayan öz axını var
    // [mətn, ünvan (RegExp) | «#dialoq» | profil bölmələri] — ilk uyğun gələn göstərilir.
    var PLACES = [
        ["correction", "#srpCorrect"],
        ["grading", /^\/exams\/.+\/attempt\/\d+\/check\//],
        ["grading", /^\/(assignments|projects)\/submission\//],
        ["grading", /\/rubrik\//],
        ["grading", "pending-review pending-answers"],
        ["questions", /^\/exams\/(question|create\/|.+\/(edit|add-question|create-bank|process-bank|test-bank|questions-bank)\/)/],
        ["questions", "question-bank question-submissions question-chair-review"],
        ["appeal", /^\/appeals\//],
        ["appeal", "my-appeals manage-appeals teaching-appeals"],
        ["application", "applications applications-oversight"],
        ["workload", "workload-distribution workload-approval workload-visa workload-center teaching-handover"],
        ["timetable", /^\/cedvel-generatoru\//],
        ["timetable", "schedule-manage"],
        ["retake", /^\/tekrar-imtahan\//],
        ["retake", "exam-chance retake-desk retake-windows my-retakes"],
        ["hall", /^\/exams\/(center\/(rooms|sessions)\/|.*supervis)/],
        ["assignment", /^\/(assignments|projects)\//],
        ["text", /^\/elanlar\/idare\//],
        ["text", "publish-notification announcements create-post"],
        ["students", "groups-registry student-registry student-intake student-admission subgroup-placement people-students people-teachers credit-recognition"],
        ["settings", "system-settings"],
        ["survey", /^\/sorgu\//],
        ["files", /^\/fenn-qovlugu\//],
        ["files", "subject-folders my-subject-folders hr-contracts my-contracts"],
    ];
    var state = { down: false, misses: 0, turn: 0, timer: 0, touched: false, hide: 0 };
    var bar = document.querySelector("[data-ems-net]");

    if (!bar || typeof window.fetch !== "function") return;
    if (SKIP.test(window.location.pathname)) return;

    /* ---- Mətn: ilk uyğun gələn yer; açıq dialoq səhifədən əvvəl gəlir (sıra `PLACES`-dədir) ---- */

    function shown(selector) {
        return Array.prototype.some.call(document.querySelectorAll(selector), function (el) {
            return !el.closest("[hidden]") && el.getClientRects().length > 0;
        });
    }

    function here(where) {
        if (where instanceof RegExp) return where.test(window.location.pathname);
        if (where.charAt(0) === "#") return shown(where);
        return where.split(" ").some(function (section) {
            return shown('[data-profile-section-panel="' + section + '"]');
        });
    }

    function placeText() {
        for (var i = 0; i < PLACES.length; i += 1) {
            if (here(PLACES[i][1])) {
                return bar.querySelector('[data-net-place="' + PLACES[i][0] + '"]').getAttribute("data-text");
            }
        }
        return bar.getAttribute("data-msg-any") || "";
    }

    function draw(back) {
        window.clearTimeout(state.hide);
        bar.hidden = !state.down && !back;
        bar.classList.toggle("is-back", !!back);
        if (bar.hidden) return;
        bar.querySelector("[data-net-title]").textContent = bar.getAttribute(back ? "data-title-back" : "data-title-down");
        bar.querySelector("[data-net-text]").textContent = back
            ? bar.getAttribute(state.touched ? "data-msg-back-typed" : "data-msg-back")
            : placeText();
        if (back) {
            state.hide = window.setTimeout(function () {
                draw(false);
            }, BACK_MS);
        }
    }

    function flash() {
        draw(false);
        bar.classList.remove("is-flash");
        void bar.offsetWidth; // animasiya yenidən başlasın
        bar.classList.add("is-flash");
    }

    /* ---- Yoxlama ---- */

    function again(ms) {
        window.clearTimeout(state.timer);
        state.timer = window.setTimeout(check, ms);
    }

    function ping(done) {
        var turn = (state.turn += 1);
        var over = false;
        var limit = 0;
        function finish(ok) {
            if (over || turn !== state.turn) return;
            over = true;
            window.clearTimeout(limit);
            done(ok);
        }
        if (window.navigator.onLine === false) {
            finish(false);
            return;
        }
        limit = window.setTimeout(function () {
            finish(false);
        }, TIMEOUT_MS);
        // İstənilən HTTP cavabı — internet var; ünvan hər dəfə fərqlidir ki, keşdən gəlməsin.
        window
            .fetch(bar.getAttribute("data-ping-url") + "?t=" + Date.now(), { method: "HEAD", cache: "no-store", credentials: "omit" })
            .then(
                function () { finish(true); },
                function () { finish(false); }
            );
    }

    function atRisk() {
        return state.touched || shown(".ems-overlay, .modal.show, dialog[open]");
    }

    function check() {
        if (!state.down && !state.misses && (document.visibilityState === "hidden" || !atRisk())) {
            again(EVERY_MS);
            return;
        }
        ping(function (ok) {
            if (ok) {
                state.misses = 0;
                if (state.down) up();
                else again(EVERY_MS);
                return;
            }
            state.misses += 1;
            if (!state.down && (state.misses >= 2 || window.navigator.onLine === false)) down();
            else {
                if (state.down) draw(false); // dialoq açılıb-bağlanıbsa mətn yeniləsin
                again(state.down ? DOWN_EVERY_MS : RECHECK_MS);
            }
        });
    }

    function down() {
        state.down = true;
        state.misses = 0;
        state.turn += 1;
        draw(false);
        again(DOWN_EVERY_MS);
    }

    function up() {
        state.down = false;
        state.misses = 0;
        draw(true);
        again(EVERY_MS);
    }

    /* ---- Kəsilibsə məlumat itirən hərəkətlər dayanır ---- */

    function stop(event) {
        event.preventDefault();
        event.stopImmediatePropagation();
        flash();
    }

    window.addEventListener("submit", function (event) {
        var form = event.target;
        if (!state.down || !form || form.hasAttribute("data-ems-offline-own")) return;
        if ((form.getAttribute("method") || "").toLowerCase() !== "post") return;
        form.dispatchEvent(new window.CustomEvent("ems:offline-blocked", { bubbles: true })); // qaralama dərhal yazılsın
        stop(event);
    }, true);

    window.addEventListener("click", function (event) {
        if (!state.down || !event.target.closest) return;
        var link = event.target.closest("a[href]");
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (/^(#|javascript:|mailto:|tel:)/i.test(link.getAttribute("href")) || link.target === "_blank") return;
        stop(event);
    }, true);

    window.addEventListener("beforeunload", function (event) {
        if (!state.down || !state.touched) return;
        event.preventDefault();
        event.returnValue = "";
    });

    document.addEventListener("input", function (event) {
        if (event.target.type !== "search" && !event.target.closest("[data-ems-filters]")) state.touched = true;
    }, true);

    window.addEventListener("offline", function () {
        if (!state.down) down();
    });
    window.addEventListener("online", check);
    document.addEventListener("ems:net-fail", function () {
        if (state.down) return;
        state.misses = 1; // sorğu artıq bir dəfə alınmayıb
        check();
    });
    document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") check();
    });

    window.EMSNetGuard = { isDown: function () { return state.down; }, check: check };
    if (window.navigator.onLine === false) down();
    else again(EVERY_MS);
})(window, document);
