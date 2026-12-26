/* İnternet kəsiləndə jurnal BAĞLANIR (sahib 2026-12-24: «internet gedəndə heç yaza bilməsin, səhifədə internet kəsilib
   yazılsın, internet gələndə səhifə yenilənib bir də yoxlanılsın»). Markup + mətnlər: partials/_jd_offline_lock.html.

   AXIN
   1) KƏSİLMƏ — brauzerin `offline` hadisəsi dərhal; «Wi-Fi var, internet yox» halını yoxlama sorğusu tapır: görünən vərəqdə
      15 san.-dən bir kiçik statik fayl (bazaya / Django-ya düşmür) istənilir, iki dəfə ardıcıl alınmasa — kəsilib.
      Avtomatik yazı cavabsız qalanda (`jd:autosave-network`) növbə gözlənilmir.
   2) BAĞLI — pəncərə, siçan və klaviatura işləmir. Kəsilməzdən əvvəl seçilən qeydlər brauzerin seyfindədir, sayı yazılır.
   3) QAYIDIŞ — qeydlər göndərilir, serverin təsdiqi gözlənilir, sonra səhifə TƏZƏ məlumatla açılır və nəticə yazılır.
      Səbəb gözləyən / rədd olunan xana və ya göndərilməmiş forma varsa səhifə YENİLƏNMİR (forma itərdi) — sadəcə açılır.
   Serverin 5xx cavabı internet kəsilməsi sayılmır (journal_grid_autosave.js özü təkrar göndərir).
   Hərəkətsizlikdən bağlanan / başqa vərəqə verilən jurnal bununla açılmır. CSP/AJAX-safe: inline yoxdur. */
(function () {
    "use strict";

    var FORM = "form[data-jd-autosave]";
    var EVERY_MS = 15000;
    var RECHECK_MS = 2000;
    var DOWN_EVERY_MS = 3000;
    var PING_TIMEOUT_MS = 5000;
    var SETTLE_MS = 25000;
    var FRESH_MS = 120000;
    var state = { phase: "open", timer: 0, misses: 0, turn: 0, deadline: 0, denied: 0 };

    function box() {
        return document.querySelector("[data-jd-offline]");
    }

    function page() {
        return document.querySelector(".jd-page");
    }

    function root() {
        return document.documentElement;
    }

    // Jurnal başqa səbəbdən də bağlıdır (hərəkətsizlik / başqa vərəq) — onun pəncərəsi yerində qalır.
    function closedElsewhere() {
        return root().classList.contains("jd-idle-locked") || root().classList.contains("jd-tab-locked");
    }

    function forms() {
        return Array.prototype.slice.call(document.querySelectorAll(FORM));
    }

    function waiting() {
        var link = window.EMSJournalVaultLink;
        var auto = window.EMSJournalAutosave;
        var here = 0;
        if (auto) forms().forEach(function (form) {
            here += auto.changed(form, auto.state(form)).length;
        });
        return here + (link ? link.waiting().length : 0); // ikincisi — yalnız seyfdə olan xanalar
    }

    function busy() {
        var vault = window.EMSJournalUnsent;
        var auto = window.EMSJournalAutosave;
        return !!(vault && vault.busy()) || !!auto && forms().some(function (form) {
            return auto.busy(form);
        });
    }

    // Serverin yazmadığı (kilid, toqquşma, vaxtı keçib) xanaların ümumi sayı — kəsilmədən sonra artıbsa bu gizlədilmir.
    function denied() {
        var auto = window.EMSJournalAutosave;
        return !auto ? 0 : forms().reduce(function (sum, form) {
            return sum + (auto.state(form).denied || 0);
        }, 0);
    }

    // Yenilənsə itəcək və ya müəllimin görməli olduğu bir şey var.
    function mustStay() {
        var guard = window.EMSJournalFormGuard;
        var auto = window.EMSJournalAutosave;
        if ((guard && guard.dirty()) || denied() > state.denied) return true;
        return !!auto && forms().some(function (form) {
            return auto.parkedCells(form).length > 0 || auto.heldCells(form).length > 0;
        });
    }

    function say(key, n) {
        var el = box();
        var text = (el.getAttribute("data-msg-" + key) || "").replace("{n}", String(n || 0));
        el.querySelector("[data-jd-offline-status]").textContent = text;
    }

    function draw() {
        var el = box();
        if (!el) return;
        var on = state.phase !== "open";
        el.hidden = !on;
        el.classList.toggle("is-checking", state.phase === "checking");
        el.querySelector("[data-jd-offline-down]").hidden = state.phase === "checking";
        el.querySelector("[data-jd-offline-back]").hidden = state.phase !== "checking";
        root().classList.toggle("jd-offline-locked", on);
        if (page()) page().inert = on || root().classList.contains("jd-tab-locked");
        if (!on) return;
        var n = waiting();
        if (state.phase === "checking") say("checking");
        else say(n ? "kept" : "nothing", n);
    }

    function again(ms, fn) {
        window.clearTimeout(state.timer);
        state.timer = window.setTimeout(fn, ms);
    }

    // İstənilən HTTP cavabı — internet var. Keşdən cavab gəlməsin deyə ünvan hər dəfə fərqlidir.
    function ping(done) {
        var turn = (state.turn += 1);
        var over = false;
        var finish = function (ok) {
            if (over || turn !== state.turn) return;
            over = true;
            window.clearTimeout(limit);
            done(ok);
        };
        var limit = window.setTimeout(function () {
            finish(false);
        }, PING_TIMEOUT_MS);
        if (window.navigator.onLine === false) return finish(false);
        return window.fetch(box().getAttribute("data-ping-url") + "?t=" + Date.now(), { method: "HEAD", cache: "no-store", credentials: "omit" }).then(
            function () { finish(true); },
            function () { finish(false); }
        );
    }

    function watch() {
        if (state.phase !== "open") return;
        if (document.visibilityState === "hidden") {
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
        if (!box() || !forms().length) return;
        if (state.phase === "open") state.denied = denied();
        state.phase = "down";
        state.misses = 0;
        state.turn += 1;
        var active = document.activeElement;
        if (active && active.blur && !box().contains(active)) active.blur(); // açıq siyahı bağlansın
        draw();
        again(DOWN_EVERY_MS, retry);
    }

    function retry() {
        if (state.phase !== "down") return;
        ping(function (ok) {
            if (ok) back();
            else {
                draw(); // yazılmamış qeydlərin sayı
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
        if (window.EMSJournalAutosave) window.EMSJournalAutosave.reconnect();
        if (window.EMSJournalUnsent) window.EMSJournalUnsent.flush(true);
        if (closedElsewhere()) {
            open();
            return;
        }
        again(700, settle);
    }

    function settle() {
        if (state.phase !== "checking") return;
        var left = waiting();
        if ((left || busy()) && !mustStay() && Date.now() < state.deadline) {
            again(500, settle);
            return;
        }
        // Yenilənmədən əvvəl bir də yoxla: internet yenə gedibsə brauzerin xəta səhifəsi açılardı.
        ping(function (ok) {
            if (!ok) {
                down();
                return;
            }
            if (left || busy() || mustStay()) {
                toast("partial");
                open();
                return;
            }
            try {
                window.sessionStorage.setItem(flag(), String(Date.now()));
            } catch (err) { /* yaddaş bağlıdır — yalnız nəticə yazısı göstərilmir */ }
            api.reload();
        });
    }

    function flag() {
        return "jdNetBack:" + (page() ? page().getAttribute("data-offering-id") : "");
    }

    function toast(key) {
        var text = box().getAttribute("data-msg-" + key);
        if (text && window.EMSToast && window.EMSToast.show) window.EMSToast.show(text, key === "done" ? "success" : "warning");
    }

    function greet() {
        try {
            var at = Number(window.sessionStorage.getItem(flag()) || 0);
            if (at && !window.EMSToast && document.readyState !== "complete") {
                window.addEventListener("load", greet, { once: true }); // toast.js bu fayldan SONRA yüklənir (base.html)
                return;
            }
            window.sessionStorage.removeItem(flag());
            var listed = document.getElementById("jd-unwritten-cells"); // serverin yazmayıb siyahıda saxladığı xanalar
            var none = !listed || /^\s*(\[\s*\]|\{\s*\}|null|"")?\s*$/.test(listed.textContent);
            if (at && Date.now() - at < FRESH_MS) toast(none ? "done" : "partial");
        } catch (err) { /* ignore */ }
    }

    // Pəncərə jurnaldan kənardakı dialoqların da üstündədir — klaviatura arxaya keçməsin (brauzer qısayolları işləyir).
    function keys(event) {
        if (state.phase === "open" || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    function start() {
        if (!box() || !forms().length) return;
        greet();
        window.addEventListener("offline", down);
        window.addEventListener("online", function () {
            if (state.phase === "down") retry();
        });
        document.addEventListener("jd:autosave-network", function () {
            if (state.phase !== "open") return;
            state.misses = Math.max(state.misses, 1); // göndəriş onsuz da cavabsız qalıb — bir yoxlama bəsdir
            watch();
        });
        document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "visible") (state.phase === "down" ? retry : watch)();
        });
        window.addEventListener("keydown", keys, true);
        if (window.navigator.onLine === false) down();
        else again(EVERY_MS, watch);
    }

    var api = {
        state: state,
        reload: function () {
            window.location.reload();
        },
    };
    window.EMSJournalOfflineLock = api;

    if (!window.EMSReady || typeof window.fetch !== "function") return;
    if (window.EMSReady.once) window.EMSReady.once("journal-offline-lock", start);
    else window.EMSReady(start);
})();
