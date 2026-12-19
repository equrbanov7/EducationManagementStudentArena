/* Dərs modalı: bazar günü / bayram günü dərs YOXDUR + yeni dərsin mövzusu məcburidir, passivdən başqa (sahib 2026-12-19/20).

   Server həlledicidir (apps/registrar/lesson_day_rules.py — create_lesson / update_lesson `day_rule`); bu fayl
   müəllimə əvvəlcədən göstərir:
   * tarix seçicisində (static/js/ems_datetime_picker.js) bazar və bayram / qeyri-iş günləri BAĞLIDIR (`is-disabled`,
     klik / Enter seçmir, üzərində səbəb); «iş günü köçürməsi» elan olunmuş bazar günü açıqdır;
   * yazılmış / seçilmiş tarix belə gündürsə sahənin altında aydın mətn (bayramın adı ilə) və forma göndərilmir;
   * REDAKTƏDƏ dərsin öz (dəyişməmiş) tarixi bağlanmır — köhnə bazar / bayram dərsi redaktə olunur;
   * YENİ dərsdə mövzu (plandan seçim və ya sərbəst mətn) boşdursa forma göndərilmir (server də rədd edir).

   Məlumat: `#jdLessonDayCalendar` JSON adası (lesson_day_rules.modal_context) — {holidays: {iso: ad}, workdays: [iso],
   messages: {sunday, holiday, topic}} ({date} / {name} tokenləri). Ada yoxdursa fayl heç nə etmir.
   CSP/AJAX-safe: inline yoxdur; sənəd dinləyiciləri `EMSReady.once` ilə BİR dəfə, modal müşahidəçisi bir dəfə. */
(function () {
    "use strict";

    if (!window.EMSReady) return;

    var MODAL = "[data-jd-lesson-modal]";
    var SUNDAY = 0; // Date#getDay

    function config() {
        var node = document.getElementById("jdLessonDayCalendar");
        if (!node) return null;
        if (node.__jdCfg === undefined) {
            try {
                node.__jdCfg = JSON.parse(node.textContent || "null");
            } catch (err) {
                node.__jdCfg = null;
            }
        }
        return node.__jdCfg && typeof node.__jdCfg === "object" ? node.__jdCfg : null;
    }

    function pad(n) {
        return (n < 10 ? "0" : "") + n;
    }

    function display(iso) {
        var p = iso.split("-");
        return p[2] + "." + p[1] + "." + p[0];
    }

    /** ISO tarixə dərs açmaq olmursa mətn (bayram adı ilə), olursa "". */
    function dayError(iso) {
        var cfg = config();
        if (!cfg || !/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
        var msgs = cfg.messages || {};
        var name = (cfg.holidays || {})[iso];
        if (name) return String(msgs.holiday || "").replace("{date}", display(iso)).replace("{name}", name);
        var p = iso.split("-");
        var day = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
        if (day.getDay() === SUNDAY) { // sahib 2026-12-20: iş günü elan olunmuş bazar da bağlıdır
            return String(msgs.sunday || "").replace("{date}", display(iso));
        }
        return "";
    }

    function editing(modal) {
        var action = modal.querySelector("[data-jd-lesson-action]");
        return !!action && action.value === "update_lesson";
    }

    // Redaktədə dərsin öz tarixi (dəyişmirsə) bağlanmır — mövcud dərslərə toxunulmur.
    function blocked(modal, iso) {
        if (editing(modal) && iso && iso === (modal.__jdOrigDate || "")) return "";
        return dayError(iso);
    }

    function isoField(modal) {
        return modal.querySelector("[data-jd-lesson-date]");
    }

    function visibleInput(modal) {
        var iso = isoField(modal);
        var wrapper = iso && iso.closest ? iso.closest("[data-ems-dt]") : null;
        return wrapper ? wrapper.querySelector("[data-ems-dt-input]") : null;
    }

    function setBox(modal, selector, text) {
        var box = modal.querySelector(selector);
        if (!box) return;
        box.textContent = text;
        box.hidden = !text;
    }

    function showDay(modal) {
        var iso = isoField(modal);
        var text = iso ? blocked(modal, iso.value) : "";
        setBox(modal, "[data-jd-lesson-day-error]", text);
        var input = visibleInput(modal);
        if (input && typeof input.setCustomValidity === "function") {
            if (text) {
                input.setCustomValidity(text);
            } else if (window.EMSDateTime && typeof window.EMSDateTime.validate === "function") {
                // Sahənin öz (aralıq) xətası qalsın — yalnız bizim mətni götür.
                var res = window.EMSDateTime.validate(input);
                input.setCustomValidity(res.ok || res.empty ? "" : res.message);
            } else {
                input.setCustomValidity("");
            }
        }
        return text;
    }

    function topicText(modal) {
        var custom = modal.querySelector("[data-jd-lesson-topic-custom]");
        var topic = modal.querySelector("[data-jd-lesson-topic]");
        return String((custom && custom.value) || (topic && topic.value) || "").trim();
    }

    // Sahib 2026-12-20: passiv dərsin («p…» saat seçimi) mövzusu məcburi DEYİL — digər növlərdə məcburidir.
    function passive(modal) {
        var hours = modal.querySelector("[data-jd-lesson-hours]");
        return !!hours && String(hours.value || "").toLowerCase().indexOf("p") === 0;
    }

    function topicError(modal) {
        var cfg = config();
        if (!cfg || editing(modal) || passive(modal) || topicText(modal)) return "";
        return String((cfg.messages || {}).topic || "");
    }

    // Sərbəst mətn sahəsi (sillabus yoxdur) — yeni dərsdə brauzerin öz «required» işarəsi də.
    function syncRequired(modal) {
        var topic = modal.querySelector("input[data-jd-lesson-topic]");
        if (topic && config()) topic.required = !editing(modal) && !passive(modal);
    }

    // ── Tarix seçicisi: bağlı günlər ──────────────────────────────────────
    function monthIndex(wrapper, name) {
        var api = window.EMSDateTime && window.EMSDateTime._internal;
        var months = api && typeof api.texts === "function" ? api.texts(wrapper).months || [] : [];
        return months.indexOf(name);
    }

    /** Gün düyməsinin ISO tarixi: `aria-label` = «13 Dekabr 2026, Bazar». */
    function buttonIso(wrapper, btn) {
        var head = String(btn.getAttribute("aria-label") || "").split(",")[0].trim().split(/\s+/);
        if (head.length < 3) return "";
        var month = monthIndex(wrapper, head.slice(1, -1).join(" "));
        if (month < 0) return "";
        return head[head.length - 1] + "-" + pad(month + 1) + "-" + pad(Number(head[0]));
    }

    function decorate(modal) {
        var iso = isoField(modal);
        var wrapper = iso && iso.closest ? iso.closest("[data-ems-dt]") : null;
        if (!wrapper || !config()) return;
        Array.prototype.forEach.call(wrapper.querySelectorAll("[data-ems-dt-day]"), function (btn) {
            if (btn.hasAttribute("data-jd-day-checked")) return;
            btn.setAttribute("data-jd-day-checked", "1");
            var text = blocked(modal, buttonIso(wrapper, btn));
            if (!text) return;
            btn.classList.add("is-disabled");
            btn.setAttribute("aria-disabled", "true");
            btn.setAttribute("data-jd-day-blocked", "1");
            btn.title = text;
        });
    }

    function watch(modal) {
        if (modal.__jdDayWatch || typeof window.MutationObserver !== "function") return;
        modal.__jdDayWatch = new window.MutationObserver(function () {
            decorate(modal);
        });
        modal.__jdDayWatch.observe(modal, { childList: true, subtree: true });
    }

    // Bağlı günün klik / Enter / boşluq ilə seçilməsi kəsilir (səbəb mətni sahənin altında).
    function stopBlocked(event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-jd-day-blocked]") : null;
        if (!btn) return;
        if (event.type === "keydown" && event.key !== "Enter" && event.key !== " ") return;
        var modal = btn.closest(MODAL);
        event.preventDefault();
        event.stopImmediatePropagation();
        if (modal) setBox(modal, "[data-jd-lesson-day-error]", btn.title || "");
    }

    window.EMSReady(function () {
        Array.prototype.forEach.call(document.querySelectorAll(MODAL), watch);
    });

    var wire = function () {
        // `window` capture — seçicinin sənəd səviyyəli (capture) klaviatura dinləyicisindən də əvvəl işləyir.
        window.addEventListener("click", stopBlocked, true);
        window.addEventListener("keydown", stopBlocked, true);

        document.addEventListener("jd:lesson-modal-open", function (event) {
            var modal = event.target && event.target.closest ? event.target.closest(MODAL) : null;
            if (!modal) return;
            watch(modal);
            var data = event.detail;
            modal.__jdOrigDate = data && data.date ? String(data.date) : "";
            setBox(modal, "[data-jd-lesson-topic-error]", "");
            syncRequired(modal);
            showDay(modal); // «Yeni dərs» bu günlə dolur — bu gün bazar / bayramdırsa dərhal deyilir
        });

        document.addEventListener("change", function (event) {
            var target = event.target;
            var modal = target && target.closest ? target.closest(MODAL) : null;
            if (!modal) return;
            if (target.matches("[data-jd-lesson-date]")) showDay(modal);
            if (target.matches("[data-jd-lesson-hours]")) {
                syncRequired(modal);
                if (passive(modal)) setBox(modal, "[data-jd-lesson-topic-error]", "");
            }
            if (target.matches("[data-jd-lesson-topic]") && topicText(modal)) {
                setBox(modal, "[data-jd-lesson-topic-error]", "");
            }
        });

        document.addEventListener("input", function (event) {
            var target = event.target;
            var modal = target && target.closest ? target.closest(MODAL) : null;
            if (modal && target.matches("[data-jd-lesson-topic], [data-jd-lesson-topic-custom]") && topicText(modal)) {
                setBox(modal, "[data-jd-lesson-topic-error]", "");
            }
        });

        // Göndərişdə son yoxlama (proqramla yazılmış tarix customValidity-ni sıfırlaya bilər). «Dərsi sil» yox.
        document.addEventListener(
            "submit",
            function (event) {
                var form = event.target;
                if (!form || !form.matches || !form.matches("[data-jd-lesson-form]")) return;
                var modal = form.closest(MODAL);
                if (!modal || !config()) return;
                var submitter = event.submitter;
                if (submitter && submitter.name === "do_delete") return;
                var day = showDay(modal);
                var topic = topicError(modal);
                setBox(modal, "[data-jd-lesson-topic-error]", topic);
                if (!day && !topic) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                var focus = day ? visibleInput(modal) : modal.querySelector("[data-jd-lesson-topic-custom], [data-jd-lesson-topic]");
                if (focus && typeof focus.focus === "function") focus.focus();
            },
            true
        );
    };
    if (window.EMSReady.once) window.EMSReady.once("jd-lesson-day-rules", wire);
    else wire();

    window.EMSJournalLessonDay = { dayError: dayError, blocked: blocked, topicError: topicError, buttonIso: buttonIso };
})();
