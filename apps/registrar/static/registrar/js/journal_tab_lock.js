/* Bir jurnal — bir vərəq (sahib 2026-12-23: «tək tabda açılsın, yenisində açılmasına kimi»).

   Yazıla bilən jurnal (`form[data-jd-autosave]`) Web Locks kilidi götürür: `jd-tab:<istifadəçi>:<jurnal>`. Kilid başqa
   vərəqdədirsə bu vərəqdə pəncərə çıxır: «Burada davam et» → o biri vərəq yazılmamış xanalarını göndərir, bağlanır və
   kilidi verir; bu vərəq TƏZƏ məlumatla açılır. O biri vərəq bağlananda da bu vərəq özü açılır.
   Kilidi brauzer idarə edir: vərəq çökəndə / kompüter sönəndə «ilişib qalmır» (localStorage işarəsi qalardı). Başqa
   kompüterdə açıq jurnal bununla bağlanmır — orada `orig__` toqquşma yoxlaması işləyir. API yoxdursa davranış əvvəlkidir.
   Markup + mətnlər: registrar/partials/_jd_tab_lock.html. CSP: inline yoxdur. */
(function () {
    "use strict";

    var FORM = "form[data-jd-autosave]";
    var CHANNEL = "ems-journal-tab";
    var SHOW_MS = 1500; // eyni vərəqin yenilənməsi kilidi bir an saxlayır — pəncərə yanıb-sönməsin
    var GIVE_MS = 6000; // o biri vərəq cavab vermir (donub) → kilid zorla götürülür
    var FLUSH_MS = 5000;
    var state = { name: "", held: false, release: null, channel: null, waiting: false };

    function box() {
        return document.querySelector("[data-jd-tablock]");
    }

    function lockName() {
        var page = document.querySelector(".jd-page[data-offering-id][data-user-id]");
        if (!page || !document.querySelector(FORM)) return "";
        return "jd-tab:" + page.getAttribute("data-user-id") + ":" + page.getAttribute("data-offering-id");
    }

    function show(on) {
        var el = box();
        if (!el) return;
        el.hidden = !on;
        document.documentElement.classList.toggle("jd-tab-locked", on);
        var page = document.querySelector(".jd-page");
        if (page) page.inert = on; // klaviatura ilə də yazılmasın
        var button = el.querySelector("[data-jd-tablock-take]");
        if (on && button) {
            button.disabled = false;
            button.focus({ preventScroll: true });
        }
    }

    function clean() {
        var api = window.EMSJournalAutosave;
        return !api || Array.prototype.every.call(document.querySelectorAll(FORM), function (form) {
            return !api.busy(form) && !api.changed(form, api.state(form)).length;
        });
    }

    // Kilidi verməzdən əvvəl bu vərəqin yazılmamış xanaları gedir (alınmasa seyfdə qalır — journal_unsent.js).
    function give() {
        if (!state.held) return;
        var api = window.EMSJournalAutosave;
        var until = Date.now() + FLUSH_MS;
        if (api) Array.prototype.forEach.call(document.querySelectorAll(FORM), api.flush);
        (function wait() {
            if (!clean() && Date.now() < until) {
                window.setTimeout(wait, 200);
                return;
            }
            var release = state.release;
            state.held = false;
            state.release = null;
            show(true);
            if (release) release();
        })();
    }

    function acquired() {
        var reload = state.waiting; // gözləyirdik — o biri vərəqin yazdıqları görünsün
        state.held = true;
        state.waiting = false;
        if (reload) {
            api.reload();
            return new Promise(function () {}); // yenilənəndə brauzer kilidi özü buraxır
        }
        show(false);
        return new Promise(function (resolve) {
            state.release = resolve;
        });
    }

    function acquire(options) {
        return window.navigator.locks.request(state.name, options || {}, acquired).catch(function () {
            // `steal`: kilidi başqa vərəq götürüb — burada yazmaq dayanır, yazılmamış xanalar göndərilir.
            if (!state.held) return;
            state.held = false;
            state.release = null;
            var auto = window.EMSJournalAutosave;
            if (auto) Array.prototype.forEach.call(document.querySelectorAll(FORM), auto.flush);
            show(true);
        });
    }

    function take() {
        var el = box();
        var button = el && el.querySelector("[data-jd-tablock-take]");
        if (button) button.disabled = true;
        if (!state.waiting) {
            // Bu vərəq kilidi özü vermişdi — yenidən növbəyə dur.
            state.waiting = true;
            acquire();
        }
        if (state.channel) state.channel.postMessage({ type: "give", name: state.name });
        window.setTimeout(function () {
            if (!state.held) acquire({ steal: true });
        }, GIVE_MS);
    }

    function start() {
        state.name = lockName();
        if (!state.name || !box()) return;
        if (typeof window.BroadcastChannel === "function") {
            state.channel = new window.BroadcastChannel(CHANNEL);
            state.channel.onmessage = function (event) {
                if (event.data && event.data.type === "give" && event.data.name === state.name) give();
            };
        }
        window.setTimeout(function () {
            if (state.held) return;
            state.waiting = true;
            show(true);
        }, SHOW_MS);
        acquire();
        window.EMSDelegate.on("click", "[data-jd-tablock-take]", take);
    }

    var api = {
        state: state,
        reload: function () {
            window.location.reload();
        },
    };
    window.EMSJournalTabLock = api;

    if (!window.EMSReady || !window.EMSDelegate || !window.navigator.locks || typeof window.navigator.locks.request !== "function") return;
    if (window.EMSReady.once) window.EMSReady.once("journal-tab-lock", start);
    else window.EMSReady(start);
})();
