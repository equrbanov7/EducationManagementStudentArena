/*
 * exam_score_entry_offline_lock.js — «İmtahan balının daxil edilməsi»: internet kəsiləndə səhifə BAĞLANIR
 * (sahib 2026-12-24, jurnaldakı `journal_offline_lock.js` ilə eyni davranış). Markup: `_offline_lock.html`.
 *
 *   1) KƏSİLMƏ — `offline` hadisəsi dərhal; «Wi-Fi var, internet yox» — görünən vərəqdə 15 san.-dən bir kiçik statik
 *      fayl istənilir, iki dəfə ardıcıl alınmasa kəsilib sayılır. Yazılan ballar dərhal qaralamaya düşür (`_draft.js`).
 *   2) BAĞLI — pəncərə; siçan və klaviatura işləmir.
 *   3) QAYIDIŞ — qaralama serverə göndərilir, səhifə TƏZƏ siyahı ilə açılır, qaralama bərpa olunur, nəticə yazılır.
 *      Qaralamaya düşməyən bir şey varsa (vərəq məlumatları, seçilmiş fayl, açıq dialoq, göndərilən forma, bağlı brauzer
 *      yaddaşı) səhifə YENİLƏNMİR — olduğu kimi açılır.
 * Bal bununla sistemə YAZILMIR: yazı yalnız təsdiq dialoqundadır. CSP: inline yoxdur. AJAX-safe: dinləyicilər
 * sənəddə BİR dəfə, bölmə SPA ilə dəyişəndə elementlər hər dəfə yenidən tapılır.
 */
(function (window, document) {
    "use strict";

    var EVERY_MS = 15000;
    var RECHECK_MS = 2000;
    var DOWN_EVERY_MS = 3000;
    var PING_TIMEOUT_MS = 5000;
    var SETTLE_MS = 12000;
    var RESTORE_MS = 6000;
    var FRESH_MS = 120000;
    var state = { phase: "open", timer: 0, misses: 0, turn: 0, deadline: 0 };
    var initial = new WeakMap(); // qaralamaya düşməyən sahə → səhifə açılandakı dəyəri

    function box() {
        return document.querySelector("[data-ese-offline]");
    }

    // Yalnız siyahı açıqdırsa: seçim səhifəsində itəcək bal yoxdur.
    function host() {
        var el = document.querySelector("[data-ese-root]");
        return el && box() && el.querySelector("[data-ese-form]") ? el : null;
    }

    function draft() {
        return window.EMSExamScoreEntryDraft || null;
    }

    function dirty() {
        return !!draft() && draft().dirty();
    }

    /* ---- Qaralamaya düşməyən sahələr ------------------------------------------ */

    function value(field) {
        if (field.type === "checkbox" || field.type === "radio") return String(field.checked);
        return field.type === "file" ? String(field.files ? field.files.length : 0) : field.value || "";
    }

    function extraFields() {
        var el = host();
        var panel = el ? el.closest("[data-profile-section-panel]") || el.parentNode : null;
        if (!panel) return [];
        return Array.prototype.filter.call(panel.querySelectorAll("input, select, textarea"), function (field) {
            return field.type !== "hidden" && field.type !== "search" &&
                !field.closest("[data-ese-row], [data-ese-columns], [data-ems-filters]");
        });
    }

    function remember() {
        extraFields().forEach(function (field) {
            if (!initial.has(field)) initial.set(field, value(field));
        });
    }

    function mustStay() {
        var el = host();
        if (!el || el.getAttribute("data-submitting") === "1" || state.unsafe) return true;
        if (document.querySelector(".ems-overlay:not([hidden]), [data-ems-overlay]:not([hidden])")) return true;
        return extraFields().some(function (field) {
            return initial.has(field) && initial.get(field) !== value(field);
        });
    }

    /* ---- Görünüş --------------------------------------------------------------- */

    function draw() {
        var el = box();
        var on = state.phase !== "open";
        document.documentElement.classList.toggle("jd-offline-locked", on);
        if (host()) host().inert = on;
        if (!el) return;
        var checking = state.phase === "checking";
        el.hidden = !on;
        el.classList.toggle("is-checking", checking);
        el.querySelector("[data-ese-offline-down]").hidden = checking;
        el.querySelector("[data-ese-offline-back]").hidden = !checking;
        var key = checking ? "checking" : !dirty() ? "nothing" : state.unsafe ? "unsafe" : "kept";
        if (on) el.querySelector("[data-ese-offline-status]").textContent = el.getAttribute("data-msg-" + key) || "";
    }

    function toast(key, kind) {
        var text = box() ? box().getAttribute("data-msg-" + key) : "";
        if (text && window.EMSToast && window.EMSToast.show) window.EMSToast.show(text, kind, 12000);
    }

    /* ---- Yoxlama ---------------------------------------------------------------- */

    function again(ms, fn) {
        window.clearTimeout(state.timer);
        state.timer = window.setTimeout(fn, ms);
    }

    // İstənilən HTTP cavabı — internet var. Keşdən cavab gəlməsin deyə ünvan hər dəfə fərqlidir.
    function ping(done) {
        var turn = (state.turn += 1);
        var over = false;
        var limit = 0;
        var finish = function (ok) {
            if (over || turn !== state.turn) return;
            over = true;
            window.clearTimeout(limit);
            done(ok);
        };
        if (window.navigator.onLine === false || !box()) {
            finish(!box());
            return;
        }
        limit = window.setTimeout(function () {
            finish(false);
        }, PING_TIMEOUT_MS);
        window.fetch(box().getAttribute("data-ping-url") + "?t=" + Date.now(), { method: "HEAD", cache: "no-store", credentials: "omit" }).then(
            function () { finish(true); },
            function () { finish(false); }
        );
    }

    function watch() {
        if (state.phase !== "open") return;
        if (!host() || document.visibilityState === "hidden") {
            state.misses = 0;
            again(EVERY_MS, watch);
            return;
        }
        ping(function (ok) {
            state.misses = ok ? 0 : state.misses + 1;
            if (state.misses >= 2) down();
            else again(ok ? EVERY_MS : RECHECK_MS, watch);
        });
    }

    function down() {
        if (!host()) return;
        state.phase = "down";
        state.misses = 0;
        state.turn += 1;
        var active = document.activeElement;
        if (active && active.blur && !box().contains(active)) active.blur(); // açıq siyahı bağlansın, xana dəyəri otursun
        state.unsafe = dirty() && draft().persist() === false; // brauzer yaddaşı bağlıdır — yenilənsə itərdi
        draw();
        again(DOWN_EVERY_MS, retry);
    }

    function retry() {
        if (state.phase !== "down") return;
        ping(function (ok) {
            if (ok) back();
            else {
                draw();
                again(DOWN_EVERY_MS, retry);
            }
        });
    }

    function open() {
        state.phase = "open";
        draw();
        again(EVERY_MS, watch);
    }

    function back() {
        state.phase = "checking";
        state.deadline = Date.now() + SETTLE_MS;
        draw();
        if (dirty()) state.unsafe = draft().persist() === false;
        again(700, settle);
    }

    function settle() {
        if (state.phase !== "checking") return;
        if (draft() && draft().pending() && Date.now() < state.deadline) {
            again(400, settle);
            return;
        }
        // Yenilənmədən əvvəl bir də yoxla: internet yenə gedibsə brauzerin xəta səhifəsi açılardı.
        ping(function (ok) {
            if (!ok) {
                down();
                return;
            }
            if (!mustStay()) {
                try {
                    window.sessionStorage.setItem(flag(), JSON.stringify({ at: Date.now(), dirty: dirty() }));
                } catch (err) { /* yaddaş bağlıdır — yalnız nəticə yazısı göstərilmir */ }
                if (draft()) draft().bypass(true); // qaralama yazılıb — brauzer «çıxırsınız?» soruşmasın
                api.reload();
                return;
            }
            open();
            toast("stay", "success");
        });
    }

    function flag() {
        var el = host();
        return "eseNetBack:" + el.getAttribute("data-offering") + ":" + el.getAttribute("data-assessment");
    }

    // Yenilənmədən sonra: qaralama bərpa olunana qədər gözlə, sonra nə olduğunu de.
    function greet() {
        var saved = null;
        try {
            saved = JSON.parse(window.sessionStorage.getItem(flag()) || "null");
            window.sessionStorage.removeItem(flag());
        } catch (err) { /* ignore */ }
        if (!saved || Date.now() - saved.at > FRESH_MS) return;
        if (!saved.dirty) {
            toast("done", "success");
            return;
        }
        var until = Date.now() + RESTORE_MS;
        (function wait() {
            if (!host()) return;
            if (dirty()) toast("draft", "warning"); // yerindədir, amma hələ sistemə yazılmayıb
            else if (Date.now() > until) toast("changed", "warning");
            else window.setTimeout(wait, 300);
        })();
    }

    // Pəncərə dialoqların da üstündədir — klaviatura arxaya keçməsin (brauzer qısayolları işləyir).
    function keys(event) {
        if (state.phase === "open" || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    var api = {
        state: state,
        reload: function () {
            window.location.reload();
        },
    };
    window.EMSExamScoreEntryOfflineLock = api;

    if (!window.EMSReady || typeof window.fetch !== "function") return;
    window.EMSReady.once("ese-offline-lock", function () {
        window.addEventListener("offline", down);
        window.addEventListener("online", function () {
            if (state.phase === "down") retry();
        });
        document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "visible") (state.phase === "down" ? retry : watch)();
        });
        window.addEventListener("keydown", keys, true);
        again(EVERY_MS, watch);
    });
    window.EMSReady(function () {
        var el = host();
        if (!el || el.getAttribute("data-ese-offline-ready") === "1") return;
        el.setAttribute("data-ese-offline-ready", "1");
        remember();
        greet();
        if (window.navigator.onLine === false) down();
    });
})(window, document);
