/* Jurnal: bir neçə vərəqdə (tab) açıq jurnal köhnə dəyərdə KİLİDLƏNMƏSİN (sahib 2026-12-08).

   Sahib: «bir tabda q/b kilid göstərir, digərində 15 dəq ərzində i/e etmişəm — refresh edəndən sonra iki tərəfdə də
   i/e olur. Kilidə düşüb bağlanmazdan əvvəl yoxlasın nə var və səhifə reload getsin; başqa tabda açıq ola bilər deyə
   orada da dəyişsin.»

   1) KİLİDDƏN ƏVVƏL (journal_cell_lock_timer.js `tick` çağırır — `beforeLock`): vaxtı çatan xana yerində kilidlənmir,
      səhifə TƏZƏ məlumatla yenidən açılır — server bazadakı dəyəri və kilidi özü göstərir. Təhlükəsizlik:
      * yazılmamış xana varsa əvvəl göndərilir (`EMSJournalAutosave.flush`), reload növbəti tikdə;
      * pəncərə (modal) açıqdırsa, mətn sahəsinə yazılırsa, siyahı açıqdırsa, jurnal hərəkətsizlikdən bağlanıbsa —
        reload GÖZLƏYİR (xana bu arada serverdə onsuz da kilidlidir: yazı rədd olunsa bazadakı dəyər qayıdır);
      * internet yoxdursa / göndəriş alınmırsa / server rədd edibsə — köhnə yol: yerində kilid (səhifə açılmazdı);
      * təkrar reload dövrəsi yoxdur: bu vərəq son 30 san.-də kilid üçün yenilənibsə — yerində kilid.
   2) VƏRƏQLƏR ARASI: avtomatik yadda saxlama uğurla yazanda (`jd:autosave-saved`) və ya «Yadda saxla» göndəriləndə
      eyni jurnalın digər vərəqlərinə xəbər gedir (`BroadcastChannel`, yoxdursa `localStorage` `storage` hadisəsi).
      Xəbəri alan vərəq (1)-dəki eyni şərtlərlə təzə məlumatla yenidən açılır; şərt ödənmirsə hər 5 san. yoxlayır və
      vərəq görünən olanda dərhal cəhd edir.
   Qaralama (journal_grid.js) və «origsent» qorunur: reload yalnız yazılmamış xana olmayanda edilir.
   CSP/AJAX-safe: inline yoxdur; dinləyicilər `EMSReady.once` ilə BİR dəfə. */
(function () {
    "use strict";

    var FORM = "form[data-jd-autosave]";
    var CHANNEL = "ems-journal-sync";
    var LOCK_GAP_MS = 30000;
    var SETTLE_MS = 1500; // başqa vərəqin yazısı commit olunsun
    var RETRY_MS = 5000;
    var PERIOD_MS = 600000;
    var QUIET_MS = 60000;
    var tabId = String(Date.now()) + "-" + String(Math.random()).slice(2, 8);
    var state = { stale: false, timer: 0, channel: null, opened: Date.now(), touched: 0 };

    function offering() {
        var page = document.querySelector(".jd-page");
        return page ? page.getAttribute("data-offering-id") || "" : "";
    }

    function autosave() {
        return window.EMSJournalAutosave || null;
    }

    function forms() {
        return Array.prototype.slice.call(document.querySelectorAll(FORM));
    }

    function online() {
        return !(window.navigator && window.navigator.onLine === false);
    }

    // Yazılmamış xana yoxdur, uçuşda sorğu yoxdur.
    function clean() {
        var guard = window.EMSJournalFormGuard; // avtomatik yazılmayan formada göndərilməmiş dəyişiklik (2026-12-23)
        if (guard && guard.dirty()) return false;
        var api = autosave();
        if (!api) return true;
        return forms().every(function (form) {
            return !api.busy(form) && !api.changed(form, api.state(form)).length;
        });
    }

    // Göndərmək mümkün deyil (oflayn / təkrar cəhd / server rədd edib) — reload məlumat itirə bilər.
    function stuck() {
        var api = autosave();
        if (!api) return false;
        if (typeof api.atRisk === "function" && api.atRisk()) return true;
        return forms().some(function (form) {
            var st = api.state(form);
            return st.stopped && api.changed(form, st).length > 0;
        });
    }

    // İstifadəçi bir şey edir — reload onu kəsməsin.
    function interacting() {
        var root = document.documentElement;
        if (root.classList.contains("jd-idle-locked") || root.classList.contains("jd-tab-locked") || root.classList.contains("ems-modal-open")) return true;
        // Açıq pəncərə: özü və heç bir valideyni `hidden` deyil (kartlar gizli `.jd-modal` içində durur).
        var open = Array.prototype.some.call(document.querySelectorAll(".jd-modal, [aria-modal='true'], dialog[open]"), function (el) {
            return !el.closest("[hidden]");
        });
        if (open) return true;
        // Açıq siyahı — yalnız görünən açılan menyu (QA 2026-12-18: «Mövzular» panelinin düyməsi də aria-expanded="true"
        // daşıyır və defolt açıqdır — bu yoxlama hər zaman «istifadəçi işləyir» deyirdi, kilid / reload heç gəlmirdi).
        var lists = document.querySelectorAll(
            ".jd-page .dropdown-toggle[aria-expanded='true'], .jd-page [data-bs-toggle='dropdown'][aria-expanded='true']"
        );
        if (Array.prototype.some.call(lists, function (toggle) {
            return !toggle.closest("[hidden]") && !toggle.disabled;
        })) return true;
        var el = document.activeElement;
        if (!el || el === document.body) return false;
        if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
        return el.tagName === "INPUT" && !/^(hidden|button|submit|checkbox|radio)$/i.test(el.type || "");
    }

    function storageKey(prefix) {
        return prefix + ":" + offering();
    }

    function recentLockReload() {
        try {
            var at = Number(window.sessionStorage.getItem(storageKey("jdLockReload")) || 0);
            return at && Date.now() - at < LOCK_GAP_MS;
        } catch (err) {
            return false;
        }
    }

    function reload(forLock) {
        if (forLock) {
            try {
                window.sessionStorage.setItem(storageKey("jdLockReload"), String(Date.now()));
            } catch (err) { /* ignore */ }
        }
        api.reload();
    }

    function flushAll() {
        var auto = autosave();
        if (!auto) return;
        forms().forEach(function (form) {
            if (!auto.busy(form)) auto.flush(form);
        });
    }

    /* journal_cell_lock_timer.js: vaxtı çatan xana var. Qaytarır true — kilid yerində QOYULMASIN (reload edildi və ya
       gözlənilir); false — köhnə yol (yerində kilid). */
    function beforeLock() {
        if (!offering() || !online() || stuck() || recentLockReload()) return false;
        if (document.documentElement.classList.contains("jd-idle-locked")) return true;
        if (!clean()) {
            flushAll();
            return true;
        }
        if (interacting()) return true;
        reload(true);
        return true;
    }

    // ── Vərəqlər arası ──────────────────────────────────────────────────────────
    function announce() {
        var off = offering();
        if (!off) return;
        var msg = { offering: off, tab: tabId, at: Date.now() };
        if (state.channel) {
            try {
                state.channel.postMessage(msg);
                return;
            } catch (err) { /* storage ilə davam */ }
        }
        try {
            window.localStorage.setItem("jdSync:" + off, JSON.stringify(msg));
        } catch (err) { /* ignore */ }
    }

    function tryRefresh() {
        window.clearTimeout(state.timer);
        state.timer = 0;
        if (!state.stale) return;
        if (online() && !stuck() && clean() && !interacting()) {
            state.stale = false;
            reload(false);
            return;
        }
        state.timer = window.setTimeout(tryRefresh, RETRY_MS);
    }

    // ── Vaxtaşırı yenilənmə (sahib 2026-12-23: «bir müddətdən sonra səhifə refresh edə bilər») ──────────
    // Səhifə açılandan sonra iş görülübsə və PERIOD_MS keçibsə — sakit anda (QUIET_MS toxunuş yoxdur, yazılmamış xana
    // yoxdur) bazadakı vəziyyət yenidən göstərilir. İş görülməyən vərəq yenilənmir; hərəkətsizlik saatı itmir
    // (`jdIdleLast` — journal_idle_close.js ondan davam edir).
    function periodic() {
        var now = Date.now();
        if (!offering() || !forms().length || !state.touched) return;
        if (now - state.opened < PERIOD_MS || now - state.touched < QUIET_MS) return;
        if (!online() || stuck() || !clean() || interacting()) return;
        try {
            window.sessionStorage.setItem(storageKey("jdIdleLast"), String(state.touched));
        } catch (err) { /* ignore */ }
        reload(false);
    }

    function received(msg) {
        if (!msg || msg.tab === tabId || msg.offering !== offering()) return;
        state.stale = true;
        window.clearTimeout(state.timer);
        state.timer = window.setTimeout(tryRefresh, SETTLE_MS);
    }

    var api = {
        beforeLock: beforeLock,
        announce: announce,
        received: received,
        tryRefresh: tryRefresh,
        periodic: periodic,
        isStale: function () {
            return state.stale;
        },
        reload: function () {
            window.location.reload();
        },
    };
    window.EMSJournalTabSync = api;

    if (!window.EMSReady) return;
    var wire = function () {
        if (typeof window.BroadcastChannel === "function") {
            try {
                state.channel = new window.BroadcastChannel(CHANNEL);
                state.channel.onmessage = function (event) {
                    received(event.data);
                };
            } catch (err) {
                state.channel = null;
            }
        }
        window.addEventListener("storage", function (event) {
            if (!event.key || event.key.indexOf("jdSync:") !== 0 || !event.newValue) return;
            try {
                received(JSON.parse(event.newValue));
            } catch (err) { /* ignore */ }
        });
        ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (type) {
            document.addEventListener(type, function () {
                state.touched = Date.now();
            }, { capture: true, passive: true });
        });
        window.setInterval(periodic, 15000);
        document.addEventListener("jd:autosave-saved", announce);
        // «Yadda saxla» (tam POST) — server yazır, digər vərəqlər SETTLE_MS sonra yenilənir.
        document.addEventListener("submit", function (event) {
            if (event.target && event.target.matches && event.target.matches("form[data-jd-draft]")) announce();
        });
        document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "visible" && state.stale) tryRefresh();
        });
    };
    if (window.EMSReady.once) window.EMSReady.once("journal-tab-sync", wire);
    else wire();
})();
