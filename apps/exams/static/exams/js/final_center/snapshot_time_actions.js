/**
 * Zal monitoru — tələbə modalında «Əlavə vaxt» bloku (sahib 2026-11-17).
 *
 * Nəzarətçi / imtahan mərkəzi BU tələbəyə N dəqiqə əlavə edir (məs. kompüter dondu, vaxt itdi): dəqiqə + səbəb →
 * təsdiq pəncərəsi (EMSConfirm) → POST. Yalnız həmin cəhdin vaxtı uzanır; tələbənin ekranı yeni vaxtı WS /
 * status sorğusu ilə yenidən yükləmədən alır. Blokun görünməsi snapshot JSON-unun `time_actions`-ındandır;
 * modal həyat dövrü snapshot_modal.js-in `fxc:snapshot-open|render|close` hadisələri ilə gəlir.
 * AJAX-safe: hadisələr bir dəfə (EMSReady.once) document-ə bağlanır, elementlər hər dəfə yenidən oxunur.
 *
 * Sahib 2026-12-05: «Kimə» seçimi — «Yalnız bu tələbə» (standart) / «Bütün zal (aktiv imtahanda olanlar)». Zal
 * seçiləndə əvvəl serverdən aktiv say alınır (GET data-hall-url), təsdiq mətni sayı açıq deyir, sonra POST eyni
 * ünvana (oturum monitorunda oturum, zal monitorunda zal) gedir.
 */
(function () {
    "use strict";

    var current = { sessionId: null, ticketId: null, maxMinutes: 60 };
    var busy = false;

    function tools() {
        return document.getElementById("fxc-time-tools");
    }

    function part(root, selector) {
        return root ? root.querySelector(selector) : null;
    }

    function fillUrl(tpl, sid, tid) {
        return String(tpl || "")
            .replace("sessions/0/", "sessions/" + sid + "/")
            .replace("tickets/0/", "tickets/" + tid + "/");
    }

    function setText(root, selector, text) {
        var el = part(root, selector);
        if (!el) return;
        el.textContent = text || "";
        el.hidden = !text;
    }

    // QA 2026-12-19 (G/B6): səbəb yazılanda «Əlavə vaxtın səbəbini yazın» xəbərdarlığı qalmasın.
    document.addEventListener("input", function (event) {
        var box = event.target && event.target.closest ? event.target.closest("[data-i18n-reason-required]") : null;
        var warn = box ? box.querySelector("[data-time-warning]") : null;
        if (warn && warn.textContent === box.dataset.i18nReasonRequired) {
            setText(box, "[data-time-warning]", "");
        }
    });

    function setGiven(root, minutes) {
        var text = minutes > 0 ? String(root.dataset.i18nGiven || "").replace("%(minutes)s", String(minutes)) : "";
        setText(root, "[data-time-given]", text);
    }

    function fmt(template, values) {
        var out = String(template || "");
        Object.keys(values).forEach(function (key) {
            out = out.split("%(" + key + ")s").join(String(values[key]));
        });
        return out;
    }

    function scope(root) {
        var checked = part(root, "[data-time-scope]:checked");
        return checked && checked.value === "hall" && root.dataset.hallUrl ? "hall" : "student";
    }

    function reset() {
        var root = tools();
        if (!root) return;
        root.hidden = true;
        var student = part(root, "[data-time-scope][value='student']");
        if (student) student.checked = true;
        setText(root, "[data-time-note]", "");
        setText(root, "[data-time-warning]", "");
        var reason = part(root, "[data-time-reason]");
        if (reason) reason.value = "";
        var minutes = part(root, "[data-time-minutes]");
        if (minutes) minutes.value = "5";
    }

    function render(detail) {
        var root = tools();
        if (!root || !detail || !detail.data) return;
        var changed = current.ticketId !== detail.ticketId;
        current.sessionId = detail.sessionId;
        current.ticketId = detail.ticketId;
        var actions = detail.data.time_actions || {};
        root.hidden = !actions.extend;
        setGiven(root, parseInt(actions.extra_minutes, 10) || 0);
        current.maxMinutes = parseInt(actions.max_minutes, 10) || 0;
        var minutes = part(root, "[data-time-minutes]");
        if (minutes && current.maxMinutes > 0) {
            minutes.max = String(current.maxMinutes);
            if (changed && parseInt(minutes.value, 10) > current.maxMinutes) minutes.value = String(current.maxMinutes);
        }
    }

    function readMinutes(root) {
        var input = part(root, "[data-time-minutes]");
        var value = parseInt(input ? input.value : "", 10);
        if (isNaN(value) || value < 1) return 0;
        // Bütün zal: hər tələbənin öz həddi server tərəfində yoxlanır (keçənlər ötürülür) — burada yalnız addım həddi.
        if (scope(root) === "hall") return Math.min(value, 60);
        return Math.min(value, current.maxMinutes || value);
    }

    function failure(root, err) {
        var payload = err && err.payload;
        setText(root, "[data-time-note]", "");
        setText(root, "[data-time-warning]", (payload && payload.error) || root.dataset.i18nFailed || "");
    }

    function submit(root, minutes, reason, hall) {
        if (busy || current.ticketId == null) return;
        busy = true;
        var url = hall ? root.dataset.hallUrl : fillUrl(root.dataset.urlTemplate, current.sessionId, current.ticketId);
        // Forma kimi (request.POST) — URLSearchParams brauzerdə Content-Type-ı özü qoyur.
        var body = new URLSearchParams({ minutes: String(minutes), reason: reason });
        window.EMSCore.fetchJSON(url, { method: "POST", body: body })
            .then(function (payload) {
                busy = false;
                if (!payload || !payload.success) {
                    failure(root, { payload: payload });
                    return;
                }
                setText(root, "[data-time-warning]", "");
                setText(root, "[data-time-note]", payload.message || "");
                if (!hall) setGiven(root, parseInt(payload.extra_minutes, 10) || 0);
                var reasonEl = part(root, "[data-time-reason]");
                if (reasonEl) reasonEl.value = "";
                if (window.FXCSnapshot && typeof window.FXCSnapshot.reload === "function") {
                    window.FXCSnapshot.reload();
                }
            })
            .catch(function (err) {
                busy = false;
                failure(root, err);
            });
    }

    function onExtend(root) {
        var minutes = readMinutes(root);
        var reasonEl = part(root, "[data-time-reason]");
        var reason = reasonEl ? reasonEl.value.trim() : "";
        if (!minutes) {
            var input = part(root, "[data-time-minutes]");
            if (input) input.focus();
            return;
        }
        if (!reason) {
            setText(root, "[data-time-warning]", root.dataset.i18nReasonRequired || "");
            if (reasonEl) reasonEl.focus();
            return;
        }
        if (scope(root) === "hall") {
            confirmHall(root, minutes, reason);
            return;
        }
        var message = String(root.dataset.i18nConfirm || "").replace("%(minutes)s", String(minutes));
        ask(message, function () { submit(root, minutes, reason, false); });
    }

    function ask(message, onOk) {
        if (window.EMSConfirm && typeof window.EMSConfirm.open === "function") {
            window.EMSConfirm.open({ body: message }).then(function (ok) { if (ok) onOk(); });
            return;
        }
        onOk();
    }

    // Bütün zal: aktiv sayı serverdən (təsdiq mətni dəqiq olsun); alınmasa ümumi mətn.
    function confirmHall(root, minutes, reason) {
        if (busy) return;
        busy = true;
        var proceed = function (count) {
            busy = false;
            var message = count > 0
                ? fmt(root.dataset.i18nConfirmHall, { count: count, minutes: minutes })
                : fmt(root.dataset.i18nConfirmHallAny, { minutes: minutes });
            ask(message, function () { submit(root, minutes, reason, true); });
        };
        window.EMSCore.fetchJSON(root.dataset.hallUrl)
            .then(function (payload) {
                var count = parseInt(payload && payload.active, 10);
                proceed(isNaN(count) ? -1 : count);
            })
            .catch(function () { proceed(-1); });
    }

    window.EMSReady.once("fxc-snapshot-time-actions", function () {
        document.addEventListener("fxc:snapshot-open", function () { reset(); });
        document.addEventListener("fxc:snapshot-close", function () { reset(); current.ticketId = null; });
        document.addEventListener("fxc:snapshot-render", function (evt) { render(evt.detail); });
        window.EMSDelegate.on("click", "#fxc-time-tools [data-time-quick]", function (evt, btn) {
            var input = part(tools(), "[data-time-minutes]");
            if (input) input.value = btn.dataset.timeQuick;
        });
        window.EMSDelegate.on("click", "#fxc-time-tools [data-time-action='extend']", function () {
            var root = tools();
            if (root) onExtend(root);
        });
    });
})();
