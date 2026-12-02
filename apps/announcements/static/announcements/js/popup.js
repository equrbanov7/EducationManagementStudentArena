/* Elan popup-u (base.html, yalnız gözləyən elan varsa yüklənir).
 *
 * Bootstrap modalı (role=dialog, aria-modal, fokus tələsi). Stepper: bir neçə elan varsa
 * «‹ ›» ilə gəzilir; YALNIZ göstərilmiş addımlar «görüldü» sayılır.
 *
 * Adi elan: «Bağla» / Esc / «Ətraflı bax» → `popup_seen` POST (keepalive), sonra modal bağlanır
 * və ya detala keçilir.
 *
 * MƏCBURİ elan (`data-mandatory`): təsdiqlənməmiş məcburi elan qaldıqca modal KİLİDLİDİR —
 * × və «Bağla» gizlidir, `hide.bs.modal` ləğv olunur (Esc, fon kliki, istənilən `hide()`), fon
 * statikdir. «Elanı oxudum və tanış oldum» işarələnəndə «Təsdiq edirəm» aktivləşir → `ack` POST
 * (`EMSCore.fetchJSON`, CSRF avtomatik) → elan stepper-dən çıxır, növbətiyə keçilir; heç nə
 * qalmayıbsa modal bağlanır. «Ətraflı bax» məcburi elanda da icazəlidir.
 *
 * ƏSAS DÜYMƏ (2026-12-02, sahib): elanda keçid / müraciət varsa (`data-action`) footer-də hər elan
 * üçün ayrıca `<a data-ann-popup-action data-for=<id>>` var, yalnız cari elanınkı görünür.
 *   * `url` — server-render olunmuş `<a target=_blank>`: brauzer pəncərəni klik anında ÖZÜ açır
 *     (popup bloklayıcısı yoxdur, `window.open` lazım deyil); paralel olaraq `apply` (keçid qəbzi) və
 *     oxu təsdiqi POST olunur.
 *   * `internal` — əvvəl təsdiq, sonra detalın müraciət formasına keçid (eyni pəncərə).
 *   Oxu təsdiqi: məcburi elan → `ack` {confirm: true}; adi elan → `popup_seen` {ids, read: true} — elan
 *   OXUNMUŞ sayılır (`read_at`, sayğac azalır). Elan mətnindəki keçidə / sənədə klik də oxu sayılır. Uğurdan sonra
 *   elan stepper-dən çıxır; heç nə qalmayıbsa modal bağlanır. Təkrar klik eyni elan üçün ikinci
 *   sorğu göndərmir (`data-ann-done` / `busy`), server tərəfi də idempotentdir.
 *
 * AJAX-safe: `EMSReady` ilə işə düşür; init idempotentdir (modal elementində bayraq) — bölmə
 * swap-ından sonra təkrar çağırılsa da dinləyicilər ikiqat bağlanmır.
 */
(function () {
    "use strict";

    if (window.__emsAnnouncementsPopup) {
        return;
    }
    window.__emsAnnouncementsPopup = true;

    var VARIANTS = ["primary", "secondary", "ghost"];

    function setVariant(button, variant) {
        if (!button) { return; }
        VARIANTS.forEach(function (name) {
            button.classList.toggle("ann-popup__btn--" + name, name === variant);
        });
    }

    function decrementBadge() {
        document.querySelectorAll('.profile-sidebar [data-badge-key="announcements_unread"]').forEach(function (badge) {
            var value = parseInt(badge.textContent, 10);
            badge.textContent = value > 1 ? String(value - 1) : "";
        });
    }

    function init() {
        var modalEl = document.querySelector("[data-ann-popup]");
        if (!modalEl || modalEl.__annPopupInit || !window.bootstrap || !window.bootstrap.Modal) { return; }
        modalEl.__annPopupInit = true;
        var items = Array.prototype.slice.call(modalEl.querySelectorAll("[data-ann-popup-item]"));
        if (!items.length) { return; }
        var index = 0;
        var shown = {};
        var reported = false;
        var counter = modalEl.querySelector("[data-ann-popup-counter]");
        var prev = modalEl.querySelector("[data-ann-popup-prev]");
        var next = modalEl.querySelector("[data-ann-popup-next]");
        var steps = modalEl.querySelector(".ann-popup__steps");
        var more = modalEl.querySelector("[data-ann-popup-more]");
        var ackBox = modalEl.querySelector("[data-ann-popup-ack]");
        var ackCheck = modalEl.querySelector("[data-ann-popup-ack-check]");
        var errorBox = modalEl.querySelector("[data-ann-popup-ack-error]");
        var confirm = modalEl.querySelector("[data-ann-popup-confirm]");
        var closers = Array.prototype.slice.call(modalEl.querySelectorAll("[data-ann-popup-close]"));
        var actions = Array.prototype.slice.call(modalEl.querySelectorAll("[data-ann-popup-action]"));
        var busy = false;

        function needsAck(item) {
            return Boolean(item) && item.getAttribute("data-mandatory") === "1" && !item.hasAttribute("data-acked");
        }

        function isLocked() {
            return items.some(needsAck);
        }

        function actionFor(item) {
            var id = item ? item.getAttribute("data-id") : "";
            return actions.filter(function (link) { return link.getAttribute("data-for") === id; })[0] || null;
        }

        function itemFor(link) {
            var id = link.getAttribute("data-for");
            return items.filter(function (item) { return item.getAttribute("data-id") === id; })[0] || null;
        }

        function clearError() {
            if (errorBox) { errorBox.hidden = true; errorBox.textContent = ""; }
        }

        function showError(error) {
            var payload = error && error.payload;
            var errors = payload && payload.errors && payload.errors.__all__;
            if (errorBox) {
                errorBox.textContent = (errors && errors[0]) || modalEl.getAttribute("data-msg-ack-error") || "Error";
                errorBox.hidden = false;
            }
        }

        function syncLock() {
            var locked = isLocked();
            modalEl.classList.toggle("is-locked", locked);
            closers.forEach(function (button) { button.hidden = locked; });
        }

        /* Bir əsas (dolu) düymə: keçid/müraciət varsa o; yoxdursa «Təsdiq edirəm»; o da yoxdursa «Ətraflı bax». */
        function syncButtons() {
            var current = items[index];
            var pending = needsAck(current);
            var action = actionFor(current);
            actions.forEach(function (link) { link.hidden = link !== action; });
            if (ackBox) { ackBox.hidden = !pending; }
            if (ackCheck) { ackCheck.checked = false; }
            clearError();
            if (confirm) {
                confirm.hidden = !pending;
                confirm.disabled = true;
                setVariant(confirm, action ? "secondary" : "primary");
            }
            setVariant(more, action || pending ? "secondary" : "primary");
        }

        function show(i) {
            index = Math.max(0, Math.min(items.length - 1, i));
            items.forEach(function (item, k) { item.hidden = k !== index; });
            var current = items[index];
            shown[current.getAttribute("data-id")] = true;
            var title = current.querySelector(".ann-popup__title");
            if (title && title.id) { modalEl.setAttribute("aria-labelledby", title.id); }
            if (counter) { counter.textContent = (index + 1) + " / " + items.length; }
            if (steps) { steps.hidden = items.length < 2; }
            if (prev) { prev.disabled = index === 0; }
            if (next) { next.disabled = index === items.length - 1; }
            if (more) { more.setAttribute("href", current.getAttribute("data-detail-url") || "#"); }
            syncButtons();
            syncLock();
        }

        function report() {
            if (reported) { return Promise.resolve(); }
            reported = true;
            var ids = Object.keys(shown);
            if (!ids.length || !window.EMSCore) { return Promise.resolve(); }
            var headers = { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" };
            headers["X-CSRFToken"] = window.EMSCore.getCsrfToken ? window.EMSCore.getCsrfToken() : "";
            return window.fetch(modalEl.getAttribute("data-seen-url"), {
                method: "POST",
                credentials: "same-origin",
                headers: headers,
                body: JSON.stringify({ ids: ids }),
                keepalive: true
            }).catch(function () { /* növbəti açılışda yenidən göstərilər — itki yoxdur */ });
        }

        /* Təsdiqdən sonra fokus gizlənən düymədə qalmasın (body-yə düşsə Esc modala çatmır, ekran
         * oxuyucusu da yerini itirir): növbəti elanın əsas düyməsi / checkbox-u, yoxdursa «Bağla». */
        function focusCurrent() {
            var target = actionFor(items[index]);
            if (!target && ackBox && !ackBox.hidden) { target = ackCheck; }
            if (!target) {
                target = closers.filter(function (button) { return !button.hidden; }).pop() || more;
            }
            if (target && typeof target.focus === "function") {
                try { target.focus(); } catch (e) { /* ignore */ }
            }
        }

        var modal = window.bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: "static", keyboard: true });

        /* Elan bağlandı (təsdiq / keçid): stepper-dən çıxır; heç nə qalmayıbsa modal bağlanır. */
        function retire(item) {
            var at = items.indexOf(item);
            if (at < 0) { return; }
            item.setAttribute("data-acked", "1");
            item.hidden = true;
            items.splice(at, 1);
            var link = actionFor(item);
            if (link) {
                link.hidden = true;
                actions.splice(actions.indexOf(link), 1);
            }
            if (!items.length) {
                syncLock();
                modal.hide();
                return;
            }
            show(at < index ? index - 1 : Math.min(index, items.length - 1));
            focusCurrent();
        }

        /* Oxu təsdiqi: məcburi → `ack` {confirm}; adi → `popup_seen` [id]. Hər ikisi serverdə idempotentdir.
         * `keepalive`: keçid eyni pəncərədə açılsa belə (bəzi mobil/daxili brauzerlər `_blank`-ı nəzərə
         * almır) sorğu səhifə tərk edilərkən kəsilmir. */
        function acknowledge(item) {
            if (needsAck(item)) {
                return window.EMSCore.fetchJSON(item.getAttribute("data-ack-url"), {
                    method: "POST",
                    data: { confirm: true },
                    keepalive: true
                })
                    .then(function (payload) {
                        if (payload && payload.newly_read) { decrementBadge(); }
                        return payload;
                    });
            }
            return markRead(item);
        }

        /* Adi elan: keçid kliki = OXUNDU (`popup_seen` + `read: true` → serverdə `read_at`), sayğac azalır. */
        function markRead(item) {
            return window.EMSCore.fetchJSON(modalEl.getAttribute("data-seen-url"), {
                method: "POST",
                data: { ids: [item.getAttribute("data-id")], read: true },
                keepalive: true
            })
                .then(function (payload) {
                    if (payload && payload.newly_read) { decrementBadge(); }
                    return payload;
                });
        }

        /* Elan mətnindəki keçid / sənəd linki (sahib 2026-12-02): klik elanı oxunmuş sayır. Məcburi elanın
         * təsdiqini əvəz etmir (təsdiq yalnız əsas düymə və ya «Təsdiq edirəm» ilə). Hər elan üçün bir dəfə. */
        modalEl.addEventListener("click", function (event) {
            var link = event.target && event.target.closest ? event.target.closest("a[href]") : null;
            if (!link || !window.EMSCore) { return; }
            var item = link.closest("[data-ann-popup-item]");
            if (!item || item.hasAttribute("data-ann-read")) { return; }
            item.setAttribute("data-ann-read", "1");
            markRead(item).catch(function () { item.removeAttribute("data-ann-read"); });
        });

        modalEl.addEventListener("hide.bs.modal", function (event) {
            if (isLocked()) {
                event.preventDefault();  // Esc / proqram `hide()` — təsdiqsiz bağlanmır
                return;
            }
            report();
        });
        closers.forEach(function (button) {
            button.addEventListener("click", function () { modal.hide(); });
        });
        if (prev) { prev.addEventListener("click", function () { show(index - 1); }); }
        if (next) { next.addEventListener("click", function () { show(index + 1); }); }
        if (more) {
            more.addEventListener("click", function (event) {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button > 0) { return; }
                event.preventDefault();
                var href = more.getAttribute("href");
                report().then(function () { window.location.href = href; });
            });
        }

        actions.forEach(function (link) {
            link.addEventListener("click", function (event) {
                var item = itemFor(link);
                var mode = item ? item.getAttribute("data-action") : "";
                if (!item || busy || item.hasAttribute("data-ann-done") || !window.EMSCore) {
                    // Gedən sorğu varkən ikinci klik heç nə etmir (ikinci pəncərə də açılmır).
                    event.preventDefault();
                    return;
                }
                if (mode !== "url") { event.preventDefault(); }  // internal: əvvəl təsdiq, sonra keçid
                busy = true;
                link.setAttribute("aria-busy", "true");
                clearError();
                var href = link.getAttribute("href");
                if (mode === "url") {
                    // Keçid qəbzi (statistikada «keçid açılıb») — kritik deyil, təsdiqdən asılı deyil.
                    window.EMSCore.fetchJSON(item.getAttribute("data-apply-url"), { method: "POST", data: {}, keepalive: true })
                        .catch(function () { /* ignore */ });
                }
                acknowledge(item)
                    .then(function () {
                        item.setAttribute("data-ann-done", "1");
                        item.setAttribute("data-acked", "1");
                        if (mode === "url") {
                            retire(item);
                        } else {
                            syncLock();
                            window.location.href = href;
                        }
                    })
                    .catch(function (error) {
                        if (mode !== "url") {
                            // Detalda eyni təsdiq bloku var — istifadəçi müraciət formasına yenə çatır.
                            window.location.href = href;
                            return;
                        }
                        showError(error);
                    })
                    .then(function () {
                        busy = false;
                        link.removeAttribute("aria-busy");
                    });
            });
        });

        if (ackCheck && confirm) {
            ackCheck.addEventListener("change", function () { confirm.disabled = busy || !ackCheck.checked; });
        }
        if (confirm) {
            confirm.addEventListener("click", function () {
                var item = items[index];
                if (busy || !needsAck(item) || !ackCheck || !ackCheck.checked || !window.EMSCore) { return; }
                busy = true;
                confirm.disabled = true;
                confirm.setAttribute("aria-busy", "true");
                clearError();
                acknowledge(item)
                    .then(function () {
                        item.setAttribute("data-ann-done", "1");
                        retire(item);
                    })
                    .catch(function (error) {
                        showError(error);
                        confirm.disabled = !ackCheck.checked;
                    })
                    .then(function () {
                        busy = false;
                        confirm.removeAttribute("aria-busy");
                    });
            });
        }
        modalEl.addEventListener("keydown", function (event) {
            if (items.length < 2) { return; }
            if (event.key === "ArrowRight" && event.target === modalEl) { show(index + 1); }
            if (event.key === "ArrowLeft" && event.target === modalEl) { show(index - 1); }
        });
        show(0);
        modal.show();
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(init);
    }
})();
