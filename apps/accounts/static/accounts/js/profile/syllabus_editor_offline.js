/* ═══════════════════════════════════════════════════════════════════════════
   Sillabus redaktoru — İNTERNET KƏSİLƏNDƏ yazılanlar itməsin (sahib 2026-12-09).
   ───────────────────────────────────────────────────────────────────────────
   `syllabus_editor.js`-in QARDAŞIDIR (ortaq API: `window.EMSSyllabusEditor`).

   * Hər dəyişən bölmə (göndərilməmiş) `localStorage`-a yazılır:
       açar  `syl-draft:<istifadəçi>:<versiya>:<bölmə>`
       dəyər `{data, revision, at}` — `revision` nüsxənin BAŞLADIĞI server revizyasıdır.
     Server təsdiq edəndə nüsxə silinir; sorğu uçarkən bölmə yenə dəyişibsə nüsxə qalır,
     revizyası yenilənir və bölmə yenidən göndərilir ("again").
   * Səhifə yenidən açılanda: panelin revizyası nüsxəninki ilə EYNİDİRSƏ (serverdə o vaxtdan
     dəyişiklik yoxdur) nüsxə serverə göndərilir, sonra bölmə yenidən yüklənir ki, ekranda görünsün.
     Revizya fərqlidirsə — serverdəki DAHA YENİDİR, nüsxə üstünə yazılmır, silinir (istifadəçiyə
     bildiriş). Server cavabında eyni məzmun artıq varsa (cavab itmişdi) — səssiz silinir.
     Optimistik kilid serverdə də var (409) — bu yoxlama yalnız əvvəlcədən süzgəcdir.
   * `online` → növbə dərhal göndərilir; oflayn vəziyyətdə hər 30 san.-dən bir təkrar cəhd.
   * Göndərilməmiş dəyişiklik varkən səhifə bağlananda brauzer xəbərdarlığı (`beforeunload`).

   CSP: inline yoxdur; mətnlər `[data-syl-i18n]`-dən (`data-t-draft-*`). AJAX-safe: sənəd/pəncərə
   dinləyiciləri `EMSReady.once` ilə BİR dəfə, per-swap bərpa `EMSReady` ilə (null-safe).
   ═══════════════════════════════════════════════════════════════════════════ */
(function (window, document) {
    "use strict";

    var PREFIX = "syl-draft:";
    var RETRY_MS = 30000;
    var TTL_MS = 30 * 24 * 3600 * 1000;

    var restored = {}; // bölmə → cihazdan bərpa olunan, hələ göndərilməmiş məlumat
    var reloadAfter = false; // bərpa olunanlar yazılandan sonra bölmə yenidən yüklənsin
    var restoredText = ""; // «bərpa olunub yazıldı» mətni (bərpa anında oxunur)
    var notice = ""; // yenidən yükləmədən SONRA göstəriləcək bildiriş

    function root() {
        return document.querySelector("[data-syllabus-editor]");
    }

    function editor() {
        return window.EMSSyllabusEditor || null;
    }

    function offline() {
        return !!window.navigator && window.navigator.onLine === false;
    }

    function prefix(el) {
        return PREFIX + (el.getAttribute("data-user") || "") + ":" + (el.getAttribute("data-version") || "") + ":";
    }

    function store() {
        try {
            return window.localStorage || null;
        } catch (err) {
            return null; // bloklanmış saxlama — yaddaş növbəsi yenə işləyir
        }
    }

    function read(key) {
        var box = store();
        try {
            return box ? JSON.parse(box.getItem(key) || "null") : null;
        } catch (err) {
            return null;
        }
    }

    function write(key, value) {
        var box = store();
        if (!box) {
            return;
        }
        try {
            if (value === null) {
                box.removeItem(key);
            } else {
                box.setItem(key, JSON.stringify(value));
            }
        } catch (err) {
            /* kvota dolub / gizli rejim — nüsxəsiz davam */
        }
    }

    function same(a, b) {
        return JSON.stringify(a) === JSON.stringify(b);
    }

    function i18n(el, key) {
        var api = window.EMSSyllabusFields;
        return api ? api.i18n(el, key) : "";
    }

    function revisionOf(box) {
        var parsed = parseInt(box.getAttribute("data-revision"), 10);
        return isNaN(parsed) ? 0 : parsed;
    }

    /* Göndərilməmiş bölmənin cihazdakı nüsxəsi (hər dəyişiklikdə). */
    function remember(el, sectionId, data, revision) {
        if (!el || !sectionId || !data) {
            return;
        }
        delete restored[sectionId]; // ekranda yeni düzəliş — o, bərpa olunandan təzədir
        write(prefix(el) + sectionId, { data: data, revision: revision, at: Date.now() });
    }

    function peek(sectionId) {
        return restored[sectionId] || null;
    }

    /* Server yazdı. Qaytarır: "again" | "reload" | "". */
    function confirm(el, sectionId, sent, revision) {
        var key = prefix(el) + sectionId;
        var entry = read(key);
        delete restored[sectionId];
        if (entry && entry.data && !same(entry.data, sent)) {
            entry.revision = revision; // yeni düzəliş öz yazımızın üstündədir
            write(key, entry);
            return "again";
        }
        write(key, null);
        if (reloadAfter && !Object.keys(restored).length) {
            notice = restoredText;
            return "reload";
        }
        return "";
    }

    function keys(el) {
        var box = store();
        var start = prefix(el);
        var found = [];
        if (!box) {
            return found;
        }
        for (var index = 0; index < box.length; index += 1) {
            var key = box.key(index);
            if (key && key.indexOf(start) === 0) {
                found.push(key);
            }
        }
        return found;
    }

    function restore(el) {
        var api = editor();
        var fields = window.EMSSyllabusFields;
        if (!el || !api || !fields) {
            return;
        }
        var start = prefix(el);
        var readonly = el.getAttribute("data-readonly") === "1";
        var ids = [];
        var dropped = 0;
        keys(el).forEach(function (key) {
            var id = key.slice(start.length);
            var entry = read(key);
            var box = el.querySelector("[data-syl-panel='" + id + "']");
            if (!entry || !entry.data || !box || Date.now() - (entry.at || 0) > TTL_MS) {
                write(key, null);
                return;
            }
            if (same(fields.collect(el, id), entry.data)) {
                write(key, null); // artıq serverdədir (cavab yolda itmişdi)
                return;
            }
            if (readonly || revisionOf(box) !== entry.revision) {
                write(key, null); // serverdəki daha yenidir / versiya kilidlənib — üstünə yazılmır
                dropped += 1;
                return;
            }
            restored[id] = entry.data;
            ids.push(id);
        });
        if (notice) {
            api.toast(notice);
            notice = "";
        } else if (dropped) {
            api.toast(i18n(el, "draft-dropped"));
        }
        if (ids.length) {
            reloadAfter = true;
            restoredText = i18n(el, "draft-restored");
            api.restore(ids);
        }
    }

    window.EMSSyllabusDraft = { remember: remember, peek: peek, confirm: confirm };

    window.EMSReady.once("syl-draft-net", function () {
        window.addEventListener("online", function () {
            var api = editor();
            if (root() && api && api.pending()) {
                api.flush();
            }
        });
        window.addEventListener("offline", function () {
            var el = root();
            if (el && window.EMSSyllabusFields) {
                window.EMSSyllabusFields.paintSaveState(el, "offline");
            }
        });
        /* `online` hadisəsi hər şəbəkədə gəlmir (Wi-Fi var, internet yox) — vaxtaşırı yoxla. */
        window.setInterval(function () {
            var el = root();
            var api = editor();
            if (el && api && api.pending() && !offline() && el.getAttribute("data-save-state") === "offline") {
                api.flush();
            }
        }, RETRY_MS);
        window.addEventListener("beforeunload", function (event) {
            var api = editor();
            if (!root() || !api || !api.pending()) {
                return;
            }
            event.preventDefault();
            event.returnValue = "";
        });
    });

    /* Per-swap: redaktorun öz init-indən SONRA (o, növbəni sıfırlayır) — cihazdakı nüsxələri bərpa et. */
    window.EMSReady(function () {
        restored = {};
        reloadAfter = false;
        restore(root());
    });
})(window, document);
