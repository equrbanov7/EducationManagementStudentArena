/* RİM mərkəzi — tələbə kartının «Akademik vəziyyət» bloku (sahib 2026-12-19).
 *
 * «Məzun olub, bunu geri qaytarmaq istəyirəm, qəbul ilini dəyişmək istəyirəm … RİM mərkəzi yerində etmək olsun»;
 * «burdakı digər infoları da dəyişmək olsun, təhsil haqqı ödənişli və s. — edit düyməsi olsun, dəyişmək səbəb
 * yazandan mümkün olsun».
 *
 *  • Hər akademik qeydin sahələri (qəbul ili, təhsil haqqı, forma, qəbul statusu/kanalı/turu, tədris dili) +
 *    «Redaktə et» → qeydin altında forma; SƏBƏB yazılmadan «Yadda saxla» işləmir (server də məcburi yoxlayır).
 *  • «Bərpa et» dialoqu — qeyd + bərpa olunacağı qrup + əmr № / tarix (superadmin üçün istəyə bağlı).
 *
 * AJAX-safe: dinləyicilər `EMSDelegate` ilə BİR dəfə (`EMSReady.once`); kart hər əməldən sonra yenidən render
 * olunur. Qapı serverdədir (`services/rim/student_record.py`); burada yalnız UX.
 */
(function (window, document) {
    "use strict";

    var ns = (window.EMSRimCenter = window.EMSRimCenter || {});
    var mod = (ns.studentRecord = {});

    function t(key) {
        return ns.t(key);
    }

    function esc(value) {
        return ns.escape(value);
    }

    function showError(el, message) {
        if (el) {
            el.textContent = message || "";
            el.hidden = !message;
        }
    }

    var FIELDS = ["admission_year", "funding_type", "education_form", "admission_status", "admission_channel",
        "admission_tour", "instruction_language"];

    function shown(record, name) {
        if (name === "admission_year") {
            var year = record.values ? record.values.admission_year : record.admission_year;
            return year && year >= 1990 ? String(year) : t("year_unknown");
        }
        return (record.labels && record.labels[name]) || "—";
    }

    function editForm(record, card) {
        var labels = card.field_labels || {};
        var options = card.field_options || {};
        var values = record.values || {};
        var shell = ns.detailView.selectShell;
        var fields = FIELDS.map(function (name) {
            var id = "rim-rec-" + esc(record.id) + "-" + name;
            var control;
            if (name === "admission_year") {
                var year = values.admission_year && values.admission_year >= 2000 ? values.admission_year : "";
                control = '<input type="number" class="rim-input" id="' + id + '" min="2000" max="2100" step="1"' +
                    ' data-rim-rec-field="admission_year" value="' + esc(year) + '">';
            } else {
                var current = values[name] || "";
                var opts = '<option value="">—</option>' + (options[name] || []).map(function (opt) {
                    return '<option value="' + esc(opt.value) + '"' + (opt.value === current ? " selected" : "") + ">" +
                        esc(opt.label) + "</option>";
                }).join("");
                control = shell(opts, ' id="' + id + '" data-rim-rec-field="' + name + '"');
            }
            return '<div><label class="rim-field-label" for="' + id + '">' + esc(labels[name] || name) + "</label>" +
                control + "</div>";
        }).join("");
        return '<div class="rim-rec-form" data-rim-rec-form="' + esc(record.id) + '" hidden>' +
            '<div class="rim-form-grid">' + fields + "</div>" +
            '<label class="rim-field-label rim-field-label--spaced" for="rim-rec-reason-' + esc(record.id) + '">' +
            esc(t("reason_required")) + "</label>" +
            '<textarea id="rim-rec-reason-' + esc(record.id) + '" class="rim-textarea" rows="2" maxlength="500"' +
            ' data-rim-rec-reason placeholder="' + esc(t("record_reason_placeholder")) + '"></textarea>' +
            '<p class="rim-error" data-rim-rec-error role="alert" hidden></p>' +
            '<div class="rim-sec__foot"><button type="button" class="rim-btn rim-btn--ghost rim-btn--sm" data-rim-rec-cancel>' +
            esc(t("rec_cancel")) + '</button><button type="button" class="rim-btn rim-btn--primary rim-btn--sm" data-rim-rec-save>' +
            '<i class="fas fa-floppy-disk" aria-hidden="true"></i> ' + esc(t("save")) + "</button></div></div>";
    }

    mod.block = function block(card) {
        var records = card.records || [];
        if (!records.length) {
            return '<p class="rim-note">' + esc(card.disabled_reason || t("no_academic_record")) + "</p>";
        }
        var labels = card.field_labels || {};
        return records.map(function (record) {
            var head = '<div class="rim-rec__head"><span class="rim-detail-value">' +
                esc([record.group, record.program].filter(Boolean).join(" · ") || "—") + '</span><span class="rim-pill rim-pill--' +
                esc(record.status) + '">' + esc(record.status_label) + "</span>" +
                (card.can_edit_records ? '<button type="button" class="rim-btn rim-btn--ghost rim-btn--sm" data-rim-rec-edit="' +
                    esc(record.id) + '"><i class="fas fa-pen" aria-hidden="true"></i> ' + esc(t("rec_edit")) + "</button>" : "") +
                "</div>";
            var grid = '<div class="rim-detail-grid">' + FIELDS.map(function (name) {
                return '<div class="rim-detail-item"><span class="rim-detail-key">' + esc(labels[name] || name) +
                    '</span><span class="rim-detail-value">' + esc(shown(record, name)) + "</span></div>";
            }).join("") + "</div>";
            return '<div class="rim-rec" data-rim-rec="' + esc(record.id) + '">' + head + grid +
                (card.can_edit_records ? editForm(record, card) : "") + "</div>";
        }).join("");
    };

    function saveRecord(button) {
        var form = button.closest("[data-rim-rec-form]");
        if (!form) {
            return;
        }
        var reason = form.querySelector("[data-rim-rec-reason]");
        var errorEl = form.querySelector("[data-rim-rec-error]");
        if (!reason || !reason.value.trim()) {
            showError(errorEl, t("err_reason_required"));
            if (reason) {
                reason.focus();
            }
            return;
        }
        var data = { action: "edit_record", record_id: form.getAttribute("data-rim-rec-form"), reason: reason.value.trim() };
        Array.prototype.forEach.call(form.querySelectorAll("[data-rim-rec-field]"), function (input) {
            var name = input.getAttribute("data-rim-rec-field");
            if (name === "admission_year" && !input.value) {
                return; // boş qəbul ili = toxunma (yer-tutucu qalır)
            }
            data[name] = input.value;
        });
        button.disabled = true;
        showError(errorEl, "");
        ns.actions.post(data).catch(function (err) {
            showError(errorEl, ns.errorMessage(err));
        }).then(function () {
            button.disabled = false;
        });
    }

    /* ── «Bərpa et» dialoqu ─────────────────────────────────────────────── */

    function modal() {
        return document.querySelector("[data-rim-reinstate-modal]");
    }

    function todayIso() {
        var now = new Date();
        var pad = function (n) { return (n < 10 ? "0" : "") + n; };
        return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
    }

    function openReinstate() {
        var user = ns.state.selectedUser;
        var box = modal();
        var card = user && user.graduation;
        if (!box || !card || !(card.reinstatable || []).length) {
            return;
        }
        var nameEl = box.querySelector("[data-rim-reinstate-name]");
        if (nameEl) {
            nameEl.textContent = user.full_name || user.username;
        }
        var recordBox = box.querySelector("[data-rim-reinstate-records]");
        if (recordBox) {
            recordBox.innerHTML = card.reinstatable.map(function (record, index) {
                var label = [record.group, record.program, record.status_label].filter(Boolean).join(" · ");
                return '<label class="rim-choice"><input type="radio" name="rim-reinstate-record" value="' + esc(record.id) + '"' +
                    (index === 0 ? " checked" : "") + "> <span>" + esc(label || record.id) + "</span></label>";
            }).join("");
        }
        // 2026-12-19: «Əvvəlki qrup → Yeni qrup»; köhnə qrup aktivdirsə defolt odur (reyestrlə eyni qayda).
        var fromGroup = card.reinstatable[0].group || "";
        var groupSlot = box.querySelector("[data-rim-reinstate-group-slot]");
        if (groupSlot) {
            var options = '<option value="">' + esc(t("pick_group")) + "</option>" + (card.group_options || []).map(function (group) {
                return '<option value="' + esc(group.id) + '"' + (group.name === fromGroup ? " selected" : "") + ">" + esc(group.name) + "</option>";
            }).join("");
            groupSlot.innerHTML = ns.detailView.selectShell(options,
                ' id="rim-reinstate-group" data-rim-reinstate-group data-move-path-target aria-label="' + esc(t("target_group")) + '"');
            if (window.EMSBootstrapSelect) {
                window.EMSBootstrapSelect.init(groupSlot);
            }
        }
        var number = box.querySelector("[data-rim-reinstate-number]");
        var date = box.querySelector("[data-rim-reinstate-date]");
        var reason = box.querySelector("[data-rim-reinstate-reason]");
        if (number) {
            number.value = "";
        }
        if (date) {
            date.value = todayIso();
        }
        if (reason) {
            reason.value = "";
        }
        var waiver = box.querySelector("[data-rim-reinstate-waiver]");
        if (waiver) {
            waiver.hidden = !card.order_optional;
        }
        if (window.EMSMovePath) {
            window.EMSMovePath.set(box, fromGroup);
        }
        showError(box.querySelector("[data-rim-reinstate-error]"), "");
        ns.modals.close("[data-rim-detail-modal]");
        box.hidden = false;
    }

    function closeReinstate(reopenDetail) {
        var box = modal();
        if (box) {
            box.hidden = true;
        }
        if (reopenDetail && ns.state.selectedUser && ns.root()) {
            ns.modals.open("[data-rim-detail-modal]");
        }
    }

    function submitReinstate(button) {
        var box = modal();
        var user = ns.state.selectedUser;
        if (!box || !user) {
            return;
        }
        var card = user.graduation || {};
        var number = box.querySelector("[data-rim-reinstate-number]");
        var date = box.querySelector("[data-rim-reinstate-date]");
        var reason = box.querySelector("[data-rim-reinstate-reason]");
        var group = box.querySelector("select[data-rim-reinstate-group]");
        var picked = box.querySelector('input[name="rim-reinstate-record"]:checked');
        var errorEl = box.querySelector("[data-rim-reinstate-error]");
        if (!group || !group.value) {
            showError(errorEl, t("err_group_required"));
            return;
        }
        if (!card.order_optional && (!number.value.trim() || !date.value)) {
            showError(errorEl, t("err_order_required"));
            (number.value.trim() ? date : number).focus();
            return;
        }
        button.disabled = true;
        showError(errorEl, "");
        ns.actions.post({
            action: "reinstate",
            record_id: picked ? picked.value : "",
            target_group: group.value,
            order_number: number.value.trim(),
            order_date: date.value,
            reason: reason ? reason.value.trim() : ""
        }).then(function () {
            closeReinstate(true);
        }).catch(function (err) {
            showError(errorEl, ns.errorMessage(err));
        }).then(function () {
            button.disabled = false;
        });
    }

    if (!window.EMSReady || !window.EMSDelegate) {
        return;
    }

    window.EMSReady.once("rim-student-record", function () {
        var D = window.EMSDelegate;
        D.on("click", "[data-rim-rec-edit]", function (event, button) {
            event.preventDefault();
            var form = document.querySelector('[data-rim-rec-form="' + button.getAttribute("data-rim-rec-edit") + '"]');
            if (form) {
                form.hidden = !form.hidden;
            }
        });
        D.on("click", "[data-rim-rec-cancel]", function (event, button) {
            event.preventDefault();
            var form = button.closest("[data-rim-rec-form]");
            if (form) {
                form.hidden = true;
            }
        });
        D.on("click", "[data-rim-rec-save]", function (event, button) {
            event.preventDefault();
            saveRecord(button);
        });
        // Bir neçə qeyd varsa, seçilən qeydin qrupu «əvvəlki» olur.
        D.on("change", 'input[name="rim-reinstate-record"]', function (event, input) {
            var card = (ns.state.selectedUser || {}).graduation || {};
            var record = (card.reinstatable || []).filter(function (row) { return row.id === input.value; })[0];
            if (record && window.EMSMovePath) {
                window.EMSMovePath.set(modal(), record.group || "");
            }
        });
        D.on("click", "[data-rim-reinstate-open]", function (event) {
            event.preventDefault();
            openReinstate();
        });
        D.on("click", "[data-rim-reinstate-close]", function (event) {
            event.preventDefault();
            closeReinstate(true);
        });
        D.on("click", "[data-rim-reinstate-submit]", function (event, button) {
            event.preventDefault();
            submitReinstate(button);
        });
    });
})(window, document);
