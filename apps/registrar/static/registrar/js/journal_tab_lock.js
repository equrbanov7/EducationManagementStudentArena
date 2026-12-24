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
    var RECHECK_MS = 4000; // boşalan jurnal: o biri vərəq yalnız YENİLƏNİR, yoxsa bağlanıb
    var state = { name: "", held: false, release: null, channel: null, waiting: false, taken: false, queued: false, warned: false, steal: 0 };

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
    // `force` — müəllim xəbərdarlığı görüb yenə də davam edib. Göndərilməmiş forma (dərs pəncərəsi, kurs işi) varsa kilid
    // əvvəl verilmir: örtülən pəncərədə yazılan mövzu itirdi (2026-12-24).
    function give(force) {
        if (!state.held) return;
        var guard = window.EMSJournalFormGuard;
        if (!force && guard && guard.dirty()) {
            state.channel.postMessage({ type: "busy", name: state.name });
            return;
        }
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

    // Gözləyən vərəq kilidi alıb. «Burada davam et» basılıbsa — təzə məlumatla açılır. Basılmayıbsa kilid DƏRHAL verilir:
    // o biri vərəq sadəcə yenilənirdisə onu geri alır (əvvəl iki vərəq bir-birini sonsuz yeniləyirdi); bir neçə saniyə
    // boş qalıbsa və bu vərəq görünürsə, özü açılır.
    function recheck() {
        if (state.held || state.queued || state.taken) return;
        if (document.visibilityState === "hidden") return; // görünəndə yenidən (start)
        window.navigator.locks
            .request(state.name, { ifAvailable: true }, function (lock) {
                return !!lock;
            })
            .then(function (free) {
                if (state.held || state.queued || state.taken) return;
                if (free) api.reload();
                else acquire();
            });
    }

    function acquired() {
        state.queued = false;
        if (state.waiting && !state.taken) {
            window.setTimeout(recheck, RECHECK_MS);
            return undefined;
        }
        state.held = true;
        if (state.waiting) {
            state.waiting = false;
            api.reload(); // o biri vərəqin yazdıqları görünsün
            return new Promise(function () {}); // yenilənəndə brauzer kilidi özü buraxır
        }
        show(false);
        return new Promise(function (resolve) {
            state.release = resolve;
        });
    }

    function acquire(options) {
        state.queued = true;
        return window.navigator.locks.request(state.name, options || {}, acquired).catch(function () {
            // `steal`: kilidi başqa vərəq götürüb — burada yazmaq dayanır. Göndərilmir: xanalar seyfdədir, yeni vərəq onları
            // özü aparır; buradakı köhnə dəyər orada sonra yazılanı əvəz edərdi (2026-12-23).
            if (!state.held) return;
            state.held = false;
            state.release = null;
            show(true);
        });
    }

    // O biri vərəqdə göndərilməmiş forma var — kilid zorla alınmır; düymə ikinci dəfə basılanda alınır.
    function warned() {
        if (!state.taken || state.held) return;
        window.clearTimeout(state.steal);
        state.taken = false;
        state.warned = true;
        var el = box();
        var text = el.querySelector("[data-jd-tablock-busy]");
        if (text) text.hidden = false;
        el.querySelector("[data-jd-tablock-take]").disabled = false;
    }

    function take() {
        var el = box();
        var button = el && el.querySelector("[data-jd-tablock-take]");
        if (button) button.disabled = true;
        state.taken = true;
        state.waiting = true;
        if (!state.queued) acquire(); // kilidi özü vermişdi və ya boşalmanı gözləyirdi — yenidən növbəyə dur
        state.steal = window.setTimeout(function () {
            if (!state.held) acquire({ steal: true });
        }, GIVE_MS);
        if (state.channel) state.channel.postMessage({ type: "give", name: state.name, force: state.warned });
    }

    function start() {
        state.name = lockName();
        if (!state.name || !box()) return;
        if (typeof window.BroadcastChannel === "function") {
            state.channel = new window.BroadcastChannel(CHANNEL);
            state.channel.onmessage = function (event) {
                if (!event.data || event.data.name !== state.name) return;
                if (event.data.type === "give") give(event.data.force === true);
                if (event.data.type === "busy") warned();
            };
        }
        window.setTimeout(function () {
            if (state.held) return;
            state.waiting = true;
            show(true);
        }, SHOW_MS);
        acquire();
        document.addEventListener("visibilitychange", function () {
            if (state.waiting) recheck();
        });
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
