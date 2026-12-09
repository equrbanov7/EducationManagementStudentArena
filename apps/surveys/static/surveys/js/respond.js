/* =========================================================================
   Ümumi sorğu forması (sorğu qurucusu, 2026-09-30) — irəliləyiş, avtomatik saxlama,
   müştəri tərəfli yoxlama.

   * İrəliləyiş: cavablanmış sual sayı / cəmi (yapışqan zolaq).
   * Avtomatik saxlama:
       - ŞƏXSLİ sorğu (`data-draft-url`): 1.2 s gecikmə ilə server qaralaması (EMSCore.fetchJSON);
       - HƏR İKİ növ (`data-storage-key`): cavabların bu cihazdakı nüsxəsi (localStorage) — sahib
         2026-12-09 «internet gedəndə yazılan itməsin». ANONİM sorğuda serverə heç nə getmir: açar
         server tərəfdə qurulur (sorğu + istifadəçi) və yalnız brauzerdə qalır. Nüsxə 14 gündən köhnə
         olanda, uğurlu göndərişdən sonra isə «Təşəkkür» səhifəsində (`respond_done.js`) silinir.
       - Server qaralaması yazılmırsa: status «İnternet yoxdur …», `online` hadisəsində və 20 san.-dən
         bir təkrar cəhd.
       - Bərpa: nüsxə `base` (o vaxt serverdə olan) dəyərləri daşıyır — yalnız serverdəki dəyəri hələ
         `base`-ə bərabər olan sahələr bərpa olunur (başqa cihazda sonradan dəyişən sahə toxunulmaz).
   * Göndəriş (tam səhifə POST): əvvəl bağlantı yoxlanılır (HEAD); internet yoxdursa göndəriş
     dayanır, mətn çıxır, cavablar səhifədə qalır; bağlantı varsa eyni forma əsl göndərilir.
   * Yoxlama: məcburi sual və çox seçimin min/max həddi; server yenə də yoxlayır (bu yalnız UX).
     `survey_form.js` göndərişi kilidləyir — səhv olanda kilid burada açılır.

   AJAX-SAFE: EMSDelegate + EMSReady. Mətnlər formanın data-* atributlarından gəlir.
   ========================================================================= */
(function (window, document) {
    "use strict";

    var timers = {};
    var TTL_MS = 14 * 24 * 3600 * 1000;
    var RETRY_MS = 20000;
    var PING_TIMEOUT_MS = 8000;
    var state = { base: null, pending: false, restoring: false, reach: false, busy: false };

    function fields(form) {
        return form.querySelectorAll("[name^='q_']");
    }

    function serialize(form) {
        var data = {};
        var items = fields(form);
        for (var i = 0; i < items.length; i += 1) {
            var el = items[i];
            if ((el.type === "radio" || el.type === "checkbox") && !el.checked) {
                if (el.type === "checkbox" && !data[el.name]) {
                    data[el.name] = [];
                }
                continue;
            }
            if (el.type === "checkbox") {
                data[el.name] = (data[el.name] || []).concat([el.value]);
            } else if (el.type === "radio" || (el.value || "").trim()) {
                data[el.name] = el.value;
            }
        }
        return data;
    }

    // Sahib 2026-12-03: cədvəl sualı — hər meyar sətri (`[data-svr-row]`) ayrıca radio qrupudur;
    // sual yalnız BÜTÜN sətirlər seçiləndə «cavablanıb» sayılır.
    function missingRows(fieldset) {
        var rows = fieldset.querySelectorAll("[data-svr-row]");
        var missing = [];
        for (var i = 0; i < rows.length; i += 1) {
            if (!rows[i].querySelector("input:checked")) {
                missing.push(rows[i]);
            }
        }
        return missing;
    }

    function answered(fieldset) {
        if (fieldset.getAttribute("data-kind") === "matrix") {
            return missingRows(fieldset).length === 0;
        }
        var inputs = fieldset.querySelectorAll("input, textarea");
        for (var i = 0; i < inputs.length; i += 1) {
            var el = inputs[i];
            if (el.type === "radio" || el.type === "checkbox") {
                if (el.checked) {
                    return true;
                }
            } else if ((el.value || "").trim()) {
                return true;
            }
        }
        return false;
    }

    function updateProgress(form) {
        var sets = form.querySelectorAll("[data-svr-q]");
        var done = 0;
        for (var i = 0; i < sets.length; i += 1) {
            var isDone = answered(sets[i]);
            // 2026-12-02: cavablanmış sualın nömrə nişanı yaşıl «✓» olur (yalnız görünüş).
            sets[i].classList.toggle("is-answered", isDone);
            if (isDone) {
                done += 1;
            }
        }
        var box = document.querySelector("[data-svr-progress]");
        if (box) {
            box.classList.toggle("is-complete", sets.length > 0 && done === sets.length);
        }
        var bar = document.querySelector("[data-svr-progress-bar]");
        var label = document.querySelector("[data-svr-progress-label]");
        if (bar) {
            bar.value = done;
        }
        if (label) {
            label.textContent = (form.getAttribute("data-label-progress") || "__N__ / __T__")
                .replace("__N__", String(done))
                .replace("__T__", String(sets.length));
        }
    }

    function status(text, offline) {
        var node = document.querySelector("[data-svr-status]");
        if (node) {
            node.textContent = text || "";
            node.classList.toggle("is-offline", Boolean(offline));
        }
    }

    function isOffline() {
        return Boolean(window.navigator) && window.navigator.onLine === false;
    }

    function storage() {
        try {
            return window.localStorage;
        } catch (error) {
            return null;
        }
    }

    function readLocal(key) {
        var store = storage();
        try {
            return store ? JSON.parse(store.getItem(key) || "null") : null;
        } catch (error) {
            return null;
        }
    }

    function writeLocal(key, value) {
        var store = storage();
        if (!store) {
            return;
        }
        try {
            if (value === null) {
                store.removeItem(key);
            } else {
                store.setItem(key, JSON.stringify(value));
            }
        } catch (error) {
            /* kvota / məxfi rejim — sadəcə saxlanmır */
        }
    }

    // Köhnə (2026-12-09-dan əvvəlki) anonim qaralama sessionStorage-da idi — bir dəfə götürülüb silinir.
    function takeLegacy(key) {
        try {
            var raw = window.sessionStorage.getItem(key);
            window.sessionStorage.removeItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (error) {
            return null;
        }
    }

    function norm(value) {
        if (Array.isArray(value)) {
            return value.slice().sort().join("\u0001");
        }
        return value === undefined || value === null ? "" : String(value);
    }

    function saveLocal(form) {
        var key = form.getAttribute("data-storage-key");
        if (!key) {
            return;
        }
        var entry = readLocal(key) || {};
        writeLocal(key, { data: serialize(form), base: entry.base || state.base || {}, at: Date.now() });
        if (!form.getAttribute("data-draft-url")) {
            status(isOffline() ? form.getAttribute("data-label-offline") : form.getAttribute("data-label-local"), isOffline());
        }
    }

    function apply(form, name, value) {
        var items = fields(form);
        for (var i = 0; i < items.length; i += 1) {
            var el = items[i];
            if (el.name !== name) {
                continue;
            }
            if (el.type === "checkbox") {
                el.checked = Array.isArray(value) && value.indexOf(el.value) !== -1;
            } else if (el.type === "radio") {
                el.checked = el.value === value;
            } else {
                el.value = value === undefined || value === null ? "" : String(value);
                el.dispatchEvent(new Event("input", { bubbles: true }));  // simvol sayğacı
            }
        }
    }

    // Qaytarır: bərpa olunan sahə sayı.
    function restoreLocal(form) {
        var key = form.getAttribute("data-storage-key");
        var server = serialize(form);
        state.base = server;
        if (!key) {
            return 0;
        }
        var entry = readLocal(key);
        var legacy = takeLegacy(key);
        if (!entry && legacy && typeof legacy === "object") {
            entry = { data: legacy, base: {}, at: Date.now() };
        }
        if (!entry || typeof entry !== "object" || !entry.data || Date.now() - (entry.at || 0) > TTL_MS) {
            writeLocal(key, null);
            return 0;
        }
        var base = entry.base || {};
        var names = Object.keys(entry.data).concat(Object.keys(base));
        var applied = 0;
        state.restoring = true;
        names.forEach(function (name, index) {
            if (names.indexOf(name) !== index) {
                return;
            }
            var now = norm(server[name]);
            // Serverdəki dəyər nüsxənin başladığı dəyərdən fərqlidirsə — sonradan dəyişib, üstünə yazılmır.
            if (now === norm(base[name]) && now !== norm(entry.data[name])) {
                apply(form, name, entry.data[name]);
                applied += 1;
            }
        });
        state.restoring = false;
        writeLocal(key, { data: serialize(form), base: server, at: entry.at || Date.now() });
        return applied;
    }

    function sendDraft(form) {
        var url = form.getAttribute("data-draft-url");
        if (!url || !window.EMSCore || !window.EMSCore.fetchJSON) {
            return;
        }
        if (isOffline()) {
            state.pending = true;
            status(form.getAttribute("data-label-offline"), true);
            return;
        }
        var sent = serialize(form);
        window.EMSCore.fetchJSON(url, { method: "POST", data: { data: sent } })
            .then(function (payload) {
                state.pending = false;
                var key = form.getAttribute("data-storage-key");
                var entry = key ? readLocal(key) : null;
                if (entry) {
                    entry.base = sent;  // serverdə artıq budur
                    writeLocal(key, entry);
                }
                state.base = sent;
                var label = form.getAttribute("data-label-saved") || "";
                status(payload && payload.saved_at ? label + " · " + payload.saved_at : label);
            })
            .catch(function (error) {
                var code = error && error.status;
                // Şəbəkə / şlüz xətası — növbədə qalır və təkrar cəhd olunur; 4xx (sorğu bağlanıb və s.) — yox.
                if (!code || code >= 500 || isOffline()) {
                    state.pending = true;
                    status(form.getAttribute("data-label-offline"), true);
                } else {
                    status("");
                }
            });
    }

    function saveServer(form) {
        var url = form.getAttribute("data-draft-url");
        if (!url) {
            return;
        }
        window.clearTimeout(timers[url]);
        timers[url] = window.setTimeout(function () {
            sendDraft(form);
        }, 1200);
    }

    function retry() {
        var form = document.querySelector("form[data-svr-form]");
        if (form && state.pending && !isOffline()) {
            sendDraft(form);
        }
    }

    function onChange(form) {
        updateProgress(form);
        if (form.hasAttribute("data-svr-preview") || state.restoring) {
            return;  // önbaxış — nə server, nə cihaz qaralaması; bərpa zamanı — sonda bir dəfə yazılır
        }
        saveLocal(form);
        saveServer(form);
    }

    function showError(fieldset, text) {
        var node = fieldset.querySelector("[data-svr-error]");
        fieldset.classList.toggle("is-invalid", Boolean(text));
        if (node) {
            // Mətn ayrıca <span>-dadır ki, xəta ikonu silinməsin.
            var target = node.querySelector("[data-svr-error-text]") || node;
            target.textContent = text || "";
            node.hidden = !text;
        }
    }

    function setError(form, set) {
        var text = "";
        var chosen = set.querySelectorAll("input[type='checkbox']:checked").length;
        var min = parseInt(set.getAttribute("data-min"), 10) || 0;
        var max = parseInt(set.getAttribute("data-max"), 10) || 0;
        if (set.getAttribute("data-kind") === "matrix") {
            var missing = missingRows(set);
            var rows = set.querySelectorAll("[data-svr-row]");
            var strict = set.getAttribute("data-required") === "1" || set.classList.contains("is-invalid");
            for (var r = 0; r < rows.length; r += 1) {
                rows[r].classList.toggle("is-missing", strict && missing.indexOf(rows[r]) !== -1);
            }
            if (set.getAttribute("data-required") === "1" && missing.length) {
                text = form.getAttribute("data-label-matrix") || form.getAttribute("data-label-required") || "";
            }
            return text;
        }
        if (set.getAttribute("data-required") === "1" && !answered(set)) {
            text = form.getAttribute("data-label-required") || "";
        } else if (set.getAttribute("data-kind") === "multi" && chosen) {
            if (min && chosen < min) {
                text = (form.getAttribute("data-label-min") || "").replace("__N__", String(min));
            } else if (max && chosen > max) {
                text = (form.getAttribute("data-label-max") || "").replace("__N__", String(max));
            }
        }
        return text;
    }

    function validate(form) {
        var sets = form.querySelectorAll("[data-svr-q]");
        var first = null;
        for (var i = 0; i < sets.length; i += 1) {
            var text = setError(form, sets[i]);
            showError(sets[i], text);
            if (text && !first) {
                first = sets[i];
            }
        }
        return first;
    }

    // QA 2026-09-30: səhv göstərilmiş sual cavablananda qırmızı işarə dərhal yox olur
    // (əvvəl növbəti göndərişə qədər qalırdı). Yalnız artıq səhvli sual yenidən yoxlanılır —
    // hələ toxunulmamış suallar yazarkən qırmızı olmur.
    function recheck(field) {
        var set = field.closest ? field.closest("[data-svr-q]") : null;
        if (set && set.classList.contains("is-invalid")) {
            showError(set, setError(field.form, set));
        }
    }

    function unlock(form) {
        form.removeAttribute("data-svy-sending");
        form.removeAttribute("aria-busy");
        var button = form.querySelector("[data-svy-submit]");
        if (button) {
            button.removeAttribute("disabled");
        }
    }

    function showOffline(form, on) {
        var node = form.querySelector("[data-svr-offline]");
        if (node) {
            node.hidden = !on;
        }
    }

    // Bağlantı yoxlaması: formanın öz ünvanına HEAD (yan təsirsiz; 405 da «server əlçatandır» deməkdir).
    function reachable(form) {
        if (isOffline()) {
            return Promise.resolve(false);
        }
        if (typeof window.fetch !== "function") {
            return Promise.resolve(true);
        }
        var options = { method: "HEAD", credentials: "same-origin", cache: "no-store" };
        var timer = 0;
        if (typeof window.AbortController === "function") {
            var controller = new window.AbortController();
            options.signal = controller.signal;
            timer = window.setTimeout(function () {
                controller.abort();
            }, PING_TIMEOUT_MS);
        }
        return window.fetch(form.getAttribute("action") || window.location.href, options).then(function (response) {
            window.clearTimeout(timer);
            return response.status < 500;
        }, function () {
            window.clearTimeout(timer);
            return false;
        });
    }

    function holdSubmit(event, form) {
        event.preventDefault();
        if (state.busy) {
            return;
        }
        state.busy = true;
        saveLocal(form);
        reachable(form).then(function (ok) {
            state.busy = false;
            unlock(form);
            showOffline(form, !ok);
            if (!ok) {
                status(form.getAttribute("data-label-offline"), true);
                return;
            }
            state.reach = true;
            if (typeof form.requestSubmit === "function") {
                form.requestSubmit();
            } else {
                form.submit();
            }
        });
    }

    function bindDelegates() {
        if (!window.EMSDelegate || window.__emsSurveyRespondBound) {
            return;
        }
        window.__emsSurveyRespondBound = true;
        window.EMSDelegate.on("change", "form[data-svr-form] [name^='q_']", function (event, field) {
            onChange(field.form);
            recheck(field);
        });
        window.EMSDelegate.on("input", "form[data-svr-form] [name^='q_']", function (event, field) {
            onChange(field.form);
            recheck(field);
        });
        window.EMSDelegate.on("submit", "form[data-svr-form]", function (event, form) {
            if (event.defaultPrevented) {
                return;  // `survey_form.js` ikiqat göndərişi saxladı
            }
            if (form.hasAttribute("data-svr-preview")) {
                event.preventDefault();  // sahib 2026-12-04: önbaxışda heç nə göndərilmir
                validate(form);
                unlock(form);
                return;
            }
            var invalid = validate(form);
            if (invalid) {
                event.preventDefault();
                unlock(form);
                var gap = invalid.querySelector("[data-svr-row].is-missing input");
                var focusable = gap || invalid.querySelector("input, textarea");
                invalid.scrollIntoView({ behavior: "smooth", block: "center" });
                if (focusable) {
                    focusable.focus({ preventScroll: true });
                }
                return;
            }
            if (state.reach) {
                state.reach = false;  // bağlantı yoxlanılıb — əsl göndəriş (nüsxə «Təşəkkür» səhifəsində silinir)
                return;
            }
            holdSubmit(event, form);
        });
    }

    function init() {
        bindDelegates();
        var form = document.querySelector("form[data-svr-form]");
        if (!form) {
            return;
        }
        if (!form.hasAttribute("data-svr-preview")) {
            state.pending = false;
            if (restoreLocal(form)) {
                status(form.getAttribute("data-label-restored"));
                saveServer(form);
            }
        }
        updateProgress(form);
    }

    if (typeof window.EMSReady === "function" && typeof window.EMSReady.once === "function") {
        window.EMSReady.once("svr-offline", function () {
            window.addEventListener("online", function () {
                var form = document.querySelector("form[data-svr-form]");
                if (form) {
                    showOffline(form, false);
                    status("");
                }
                retry();
            });
            window.addEventListener("offline", function () {
                var form = document.querySelector("form[data-svr-form]");
                if (form && !form.hasAttribute("data-svr-preview")) {
                    status(form.getAttribute("data-label-offline"), true);
                }
            });
            window.setInterval(retry, RETRY_MS);
        });
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(init);
    } else {
        document.addEventListener("DOMContentLoaded", init);
    }
})(window, document);
