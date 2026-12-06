/*
 * «Yük bölgüsü» bölməsinin idarəçisi (AJAX-safe).
 *
 * Dinamik dəyərlərin hamısı DOM-dan gəlir: endpoint URL-ləri `[data-wl-root]`
 * data-atributlarından, kataloqlar (fəaliyyət/fəsil/forma/səviyyə/səbəb)
 * `#wl-catalog` JSON blokundan (xarici JS Django template engine-dən keçmir —
 * bax CLAUDE.md).
 *
 * Naxış: `EMSDelegate.on` (document-ə bir dəfə delegated listener → AJAX swap-dan
 * sonra gələn düymələr də işləyir) + `EMSReady` (bölmə hər açılanda data yüklə).
 * Yazma əməlləri `EMSCore.fetchJSON` ilə (CSRF avtomatik).
 */
(function (window, document) {
    "use strict";

    var STATE = { catalog: null, rows: [], cards: [], task: null, readiness: null, teachers: [] };

    function root() {
        return document.querySelector("[data-wl-root]");
    }

    function panel() {
        return document.querySelector('[data-profile-section-panel="workload-distribution"]');
    }

    function q(selector) {
        var host = panel();
        return host ? host.querySelector(selector) : null;
    }

    function catalog() {
        if (STATE.catalog) return STATE.catalog;
        var node = q("#wl-catalog");
        if (!node) return {};
        try {
            STATE.catalog = JSON.parse(node.textContent || "{}");
        } catch (err) {
            STATE.catalog = {};
        }
        return STATE.catalog;
    }

    function activityLabels() {
        var map = {};
        (catalog().activities || []).forEach(function (item) {
            map[item.key] = item.label;
        });
        return map;
    }

    function filters() {
        return {
            chair: (q("[data-wl-chair]") || {}).value || "",
            year: (q("[data-wl-year]") || {}).value || "",
            season: (q("[data-wl-season]") || {}).value || "",
            q: (q("[data-wl-search]") || {}).value || "",
        };
    }

    var ALL_CHAIRS = "all"; // «Bütün kafedralar» (2026-11-04) — rejim `EMSWorkloadList.applyChairMode`-dadır

    function setBusy(busy, quiet) {
        STATE.loading = busy; // tənbəl yükləmə (`workload_distribution_list.js`) yüklənmə zamanı ikinci dilim istəmir
        var skeleton = q("[data-wl-skeleton]");
        // 2026-11-19: yazıdan sonrakı yenidən yükləmədə (`quiet`) skelet göstərilmir — siyahını aşağı itələyib yeri pozurdu.
        if (skeleton) skeleton.hidden = !busy || !!quiet;
        var rowsHost = q("[data-wl-rows]");
        if (rowsHost) rowsHost.setAttribute("aria-busy", busy ? "true" : "false");
    }

    function showError(node, message) {
        if (!node) return;
        node.textContent = message || "";
        node.hidden = !message;
    }

    /* 2026-09-13 frontend auditi F7: bu faylın AZ literalları i18n-siz idi —
       EN/RU/TR-də dərs yükü paneli qarışıq dilli görünürdü. `gettext` /
       `interpolate` `JavaScriptCatalog`-dan (`base.html`, `/jsi18n/`) gəlir;
       msgid-lər `djangojs` kataloqundadır (`scripts/i18n_source_scan.py` hərfi
       `gettext(` çağırışlarını sayır — ona görə ad dəyişdirilmir). Kataloq
       yüklənməyibsə lokal fallback msgid-in özünü (AZ) qaytarır. */
    var gettext = window.gettext || function (value) { return value; };

    function fmt(template, params) {
        if (typeof window.interpolate === "function") {
            return window.interpolate(template, params, true);
        }
        return template.replace(/%\((\w+)\)s/g, function (_, key) {
            return params[key] == null ? "" : String(params[key]);
        });
    }

    function messageFor(payload) {
        if (!payload) return gettext("Əməliyyat alınmadı.");
        return payload.message || payload.error || gettext("Əməliyyat alınmadı.");
    }

    function renderStatus() {
        /* QA-2 F-17: tapşırıq artıq varsa «Tapşırıq yarat» gizlənir (idempotent idi, amma çaşdırırdı). */
        var create = q("[data-wl-create-task]");
        if (create) create.hidden = !!STATE.task;
        if (window.EMSWorkloadTransfer) window.EMSWorkloadTransfer.updateButton(q, STATE.task);
        var chip = q("[data-wl-status-chip]");
        if (!chip) return;
        if (!STATE.task) {
            chip.hidden = true;
            return;
        }
        chip.hidden = false;
        chip.textContent = STATE.task.status_label || STATE.task.status;
        chip.setAttribute("data-state", STATE.task.status);
    }

    /**
     * Sətirləri serverdən yenidən yüklə (tənbəl yükləmə, 2026-10-25: ilk dilim 30 sətir, qalanı aşağı
     * sürüşdükcə — `workload_distribution_list.js`). `{fresh: true}` — süzgəc/axtarış dəyişib, siyahı SIFIRDAN;
     * əks halda (yazıdan sonrakı yenidən yükləmə) artıq açılmış sətir sayı qədəri qaytarılır, sürüşmə yeri qalır;
     * `{panel: false}` — müəllim paneli yenilənmir (yalnız süzgəc dəyişib).
     */
    function loadRows(arg) {
        var host = root();
        var List = window.EMSWorkloadList;
        if (!host || !List) return;
        var fresh = !!(arg && arg.fresh === true);
        var params = filters();
        var allChairs = List.applyChairMode(params.chair === ALL_CHAIRS);
        if (!params.chair || !params.year) {
            STATE.rows = [];
            STATE.task = null;
            renderStatus();
            var empty0 = q("[data-wl-empty]");
            if (empty0) empty0.hidden = false;
            var rowsHost0 = q("[data-wl-rows]");
            if (rowsHost0) rowsHost0.innerHTML = "";
            return;
        }
        var url = List.url(host.dataset.rowsUrl, params, {
            keep: fresh ? 0 : (STATE.cards ? STATE.cards.length : STATE.rows.length),
            panel: !(arg && arg.panel === false),
        });
        setBusy(true, !fresh && (STATE.cards || STATE.rows || []).length > 0);
        var mine = (STATE.rowsSeq = (STATE.rowsSeq || 0) + 1); // köhnə cavab atılır
        window.EMSCore.fetchJSON(url)
            .then(function (payload) {
                if (mine !== STATE.rowsSeq) return;
                // 2026-11-19: yer saxlanması — işlənən kart, açıq «Tapşırıq sətirləri», sağ panelin sürüşməsi.
                var Anchor = window.EMSWorkloadAnchor;
                var snap = Anchor ? Anchor.capture(fresh) : null;
                STATE.rows = payload.rows || [];
                STATE.cards = payload.cards || null; // «bir fənn = bir kart» (yalnız kafedra rejimi)
                STATE.task = payload.task || null;
                STATE.allChairs = allChairs && !!payload.all_chairs;
                if (STATE.allChairs) STATE.teachers = []; // kafedrasız rejimdə müəllim paneli yoxdur
                if (payload.teachers) STATE.teachers = payload.teachers; // yalnız ilk dilimdə gəlir
                var Render = window.EMSWorkloadRender;
                if (Render) {
                    if (STATE.cards && Render.cards) {
                        Render.cards(q("[data-wl-rows]"), STATE.cards, activityLabels(), { teacher: List.teacher(), fresh: fresh });
                    } else {
                        Render.rows(q("[data-wl-rows]"), STATE.rows, activityLabels(), { teacher: List.teacher() });
                    }
                    if (payload.teachers) {
                        Render.teachers(q("[data-wl-teacher-panel]"), STATE.teachers, { active: List.teacher() });
                    }
                }
                List.afterLoad(payload);
                renderStatus();
                if (window.EMSWorkloadAmend) window.EMSWorkloadAmend.afterRows();
                if (snap) Anchor.restore(snap);
            })
            .catch(function () {
                var empty = q("[data-wl-empty]");
                if (empty && mine === STATE.rowsSeq) empty.hidden = false;
            })
            .then(function () {
                if (mine === STATE.rowsSeq) setBusy(false);
            });
    }

    /** Sətir modalının açılış siyahılarını (fənn/semestr/ixtisas/qrup) yüklə. */
    var optionsRequest = 0;
    function loadOptions() {
        var request = ++optionsRequest;
        var host = root();
        if (!host) return Promise.resolve();
        var params = filters();
        if (!params.chair || params.chair === ALL_CHAIRS) return Promise.resolve();
        return window.EMSCore.fetchJSON(
            host.dataset.optionsUrl + "?chair=" + encodeURIComponent(params.chair)
        )
            .then(function (payload) {
                var Render = window.EMSWorkloadRender;
                if (!Render || request !== optionsRequest || host !== root()) return;
                Render.options(q('[data-wl-option="subjects"]'), payload.subjects, {
                    placeholder: gettext("Seçilməyib"),
                });
                Render.options(q('[data-wl-option="periods"]'), payload.periods, {
                    placeholder: gettext("Seçilməyib"),
                });
                Render.options(q('[data-wl-option="specialties"]'), payload.specialties, {
                    placeholder: gettext("Seçilməyib"),
                });
                Render.options(q('[data-wl-option="groups"]'), payload.groups, {});
                if (window.EMSWorkloadRowModal) window.EMSWorkloadRowModal.setOptions(payload); // qeydlər (2026-12-01)
            })
            .catch(function () {
                /* səssiz — modal boş siyahı ilə açılır */
            });
    }

    /** Kataloq açılışlarını (fəaliyyət, fəsil, forma, səviyyə, səbəb) doldur. */
    function fillCatalogSelects() {
        var Render = window.EMSWorkloadRender;
        if (!Render) return;
        var data = catalog();
        [
            ["seasons", "seasons"],
            ["row_kinds", "row_kinds"],
            ["education_forms", "education_forms"],
            ["degree_levels", "degree_levels"],
            ["amendment_reasons", "amendment_reasons"],
        ].forEach(function (pair) {
            var host = panel();
            if (!host) return;
            host.querySelectorAll('[data-wl-catalog="' + pair[0] + '"]').forEach(function (select) {
                Render.options(select, data[pair[1]], {});
            });
        });
    }

    function rowById(id) {
        for (var i = 0; i < STATE.rows.length; i += 1) {
            if (STATE.rows[i].id === id) return STATE.rows[i];
        }
        return null;
    }

    function modal(selector) {
        var node = q(selector);
        if (!node || !window.bootstrap || !window.bootstrap.Modal) return null;
        return window.bootstrap.Modal.getOrCreateInstance(node);
    }

    /** `workload_distribution_forms.js` — null-safe (fayl sırası pozulsa bölmə sadəcə yazmır). */
    function forms() {
        return window.EMSWorkloadForms || { values: function () { return {}; }, fillRow: function () {} };
    }

    /** Təsdiqlənmiş sənəddə yazı düzəliş dialoqundan keçir (`workload_distribution_amend.js`). */
    function write(opts) {
        if (window.EMSWorkloadAmend) return window.EMSWorkloadAmend.write(opts);
        return window.EMSCore.fetchJSON(opts.url, { method: "POST", data: opts.data })
            .then(opts.done)
            .catch(function (err) {
                showError(q(opts.error), messageFor(err && err.payload));
            });
    }

    function hideModal(selector) {
        var instance = modal(selector);
        if (instance) instance.hide();
    }

    // ── Delegated listener-lər (bir dəfə qoşulur) ───────────────────────────
    function bind() {
        var EMSDelegate = window.EMSDelegate;
        if (!EMSDelegate) return;

        // Kafedra/il dəyişəndə müəllim süzgəci təmizlənir (başqa kafedranın müəllimi burada heç nə göstərməz).
        EMSDelegate.on("change", "[data-wl-chair], [data-wl-season], [data-wl-year]", function (event, field) {
            if (!field.matches("[data-wl-season]") && window.EMSWorkloadList) window.EMSWorkloadList.setTeacher("");
            loadRows({ fresh: true });
            if (!field.matches("[data-wl-year]")) loadOptions();
        });
        // 2026-10-14: 1500 ms, ≥2, Enter, IME
        window.EMSSearchInput.delegate("[data-wl-search]", { onSearch: function () { loadRows({ fresh: true }); } });

        EMSDelegate.on("click", "[data-wl-create-task]", function () {
            var host = root();
            if (!host) return;
            var params = filters();
            window.EMSCore.fetchJSON(host.dataset.taskUrl, {
                method: "POST",
                data: { chair: params.chair, year: params.year },
            })
                .then(loadRows)
                .catch(function (err) {
                    window.alert(messageFor(err && err.payload));
                });
        });

        // 2026-10-15: açılışlar YÜKLƏNƏNDƏN sonra doldurulur — əvvəl gec gələn siyahı fənn/semestri silirdi.
        var rowModalRequest = 0;
        function openRowModal(row, template) {
            var request = ++rowModalRequest;
            if (window.EMSWorkloadTransfer) window.EMSWorkloadTransfer.setMode(false);
            var form = q("[data-wl-row-form]");
            var title = q("[data-wl-row-title]");
            var fields = q("[data-wl-row-fields]");
            var save = q("[data-wl-save-row]");
            if (!form || !fields || !save || !title) return;
            title.textContent = row ? title.dataset.edit : title.dataset.create;
            q("[data-wl-plan-picker]").hidden = true;
            var planStatusNode = q("[data-wl-plan-status]");
            if (planStatusNode) planStatusNode.hidden = true;
            var planButton = q("[data-wl-import-curriculum]");
            planButton.setAttribute("aria-expanded", "false");
            planButton.disabled = false;
            var transfer = form.querySelector("[data-wl-transfer]");
            if (transfer) transfer.hidden = true;
            fillCatalogSelects();
            form.reset();
            form.setAttribute("aria-busy", "true");
            fields.disabled = save.disabled = true;
            showError(q("[data-wl-row-error]"), "");
            loadOptions().then(function () {
                var picker = q("[data-wl-transfer-picker]");
                if ((picker && !picker.hidden) || request !== rowModalRequest || form !== q("[data-wl-row-form]")) return;
                if (template && forms().fillTemplate) forms().fillTemplate(form, template); else forms().fillRow(form, row);
                fields.disabled = save.disabled = false;
                form.removeAttribute("aria-busy");
            });
            var instance = modal("[data-wl-row-modal]");
            if (instance) instance.show();
        }

        EMSDelegate.on("click", "[data-wl-open-row-modal]", function (event, btn) {
            openRowModal(null, btn.dataset.templateRow ? rowById(btn.dataset.templateRow) : null); // kartdan: fənn hazır
        });

        EMSDelegate.on("click", "[data-wl-row-edit]", function (event, btn) {
            openRowModal(rowById(btn.dataset.rowId));
        });

        EMSDelegate.on("click", "[data-wl-save-row]", function () {
            var host = root();
            if (!host || !STATE.task) {
                showError(q("[data-wl-row-error]"), gettext("Əvvəlcə tapşırıq yaradılmalıdır."));
                return;
            }
            // Sahib 2026-12-06: boş məcburi sahələr (kredit, rəsmi saat, fənn) sorğudan ƏVVƏL göstərilir.
            if (window.EMSWorkloadRowCheck && !window.EMSWorkloadRowCheck.ok(q("[data-wl-row-form]"))) return;
            var payload = forms().values(q("[data-wl-row-form]"));
            payload.task_id = STATE.task.id;
            payload.group_ids = payload.group_ids || [];
            write({
                url: host.dataset.saveRowUrl,
                data: payload,
                modal: "[data-wl-row-modal]",
                error: "[data-wl-row-error]",
                done: function () {
                    hideModal("[data-wl-row-modal]");
                    loadRows();
                },
            });
        });

        EMSDelegate.on("click", "[data-wl-row-remove]", function (event, btn) {
            var host = root();
            if (!host || !STATE.task) return;
            // 2026-09-14 (audit FE-F19): native confirm() → EMSConfirm (vahid dialoq); ləğv = sorğu yoxdur.
            window.EMSConfirm.open({ body: gettext("Sətir silinsin?"), danger: true }).then(function (ok) {
                if (!ok) return;
                write({
                    url: host.dataset.deleteRowUrl,
                    data: { task_id: STATE.task.id, row_id: btn.dataset.rowId },
                    done: loadRows,
                });
            });
        });

        // ── Bölgü modalı ───────────────────────────────────────────────────
        EMSDelegate.on("click", "[data-wl-assign-open]", function (event, btn) {
            var row = rowById(btn.dataset.rowId); // tam bölünübsə — mövcud müəllimin redaktəsi (2026-11-28)
            openAssignModal(row, btn.dataset.activity, forms().fullAssignment ? forms().fullAssignment(row, btn.dataset.activity) : null);
        });

        EMSDelegate.on("change", "[data-wl-assign-activity]", renderRemaining);

        EMSDelegate.on("click", "[data-wl-save-assign]", function () {
            var host = root();
            if (!host) return;
            write({
                url: host.dataset.assignUrl,
                data: forms().values(q("[data-wl-assign-form]")),
                modal: "[data-wl-assign-modal]",
                error: "[data-wl-assign-error]",
                done: function (result) {
                    hideModal("[data-wl-assign-modal]");
                    // W4 (2026-09-28): cədvəl toqquşması / jurnal köçmədisə xəbərdarlıq.
                    if (result && (result.warning || result.message) && window.EMSToast) {
                        window.EMSToast.show(result.warning || result.message, result.warning ? "warning" : "success");
                    }
                    loadRows();
                },
            });
        });

        EMSDelegate.on("click", "[data-wl-assign-remove]", function (event, btn) {
            var host = root();
            if (!host) return;
            window.EMSConfirm.open({ body: gettext("Bölgü silinsin?"), danger: true }).then(function (ok) {
                if (!ok) return;
                write({
                    url: host.dataset.unassignUrl,
                    data: { assignment_id: btn.dataset.assignmentId },
                    done: loadRows,
                });
            });
        });

        // ── Təsdiq: dialoq, natamam sətirlər və «Vakant saxla» `workload_distribution_confirm.js`-dədir ──

        // ── Düzəliş (amendment): dialoq və təkrar sorğu `workload_distribution_amend.js`-dədir ──

        // ── Tədris planından idxal ─────────────────────────────────────────
        EMSDelegate.on("click", "[data-wl-import-curriculum]", function (event, button) {
            var host = root();
            var box = q("[data-wl-plan-picker]");
            if (!host || !box) return;
            if (!box.hidden) {
                box.hidden = true;
                button.setAttribute("aria-expanded", "false");
                return;
            }
            var request = rowModalRequest;
            var chair = filters().chair;
            var status = q("[data-wl-plan-status]");
            function planStatus(text, isError) {
                if (!status) return;
                status.textContent = text || "";
                status.hidden = !text;
                status.classList.toggle("is-error", !!isError);
            }
            button.disabled = true;
            planStatus(gettext("Tədris planı yüklənir…"));
            window.EMSCore.fetchJSON(host.dataset.curriculumUrl + "?chair=" + encodeURIComponent(chair))
                .then(function (payload) {
                    if (request !== rowModalRequest || host !== root() || chair !== filters().chair) return;
                    var rows = payload.results || [];
                    if (!rows.length) {
                        planStatus(gettext("Bu kafedranın məktəbindəki ixtisaslar üçün aktiv tədris planı tapılmadı. Fənni aşağıdakı «Fənn (kataloq)» sahəsindən seçin."), true);
                        return;
                    }
                    planStatus("");
                    var select = q("[data-wl-plan-choice]");
                    forms().planChoices(select, rows, function (row) {
                        var label = fmt(gettext("%(subject)s · %(program)s · Semestr %(semester)s · %(credits)s kredit"), {
                            subject: row.subject_name + (row.subject_code ? " (" + row.subject_code + ")" : ""),
                            program: row.specialty_name, semester: row.semester_number, credits: row.credits || "—",
                        });
                        if (!row.has_variants) return label;
                        var detail = fmt(gettext("Qəbul ili %(years)s · mühazirə %(lecture)s s · seminar %(seminar)s s · laboratoriya %(lab)s s"), {
                            years: row.admission_years.join(", "), lecture: row.lecture_hours,
                            seminar: row.seminar_hours, lab: row.lab_hours,
                        });
                        if (row.is_elective) {
                            detail += " · " + (row.elective_group
                                ? fmt(gettext("Seçmə blok %(group)s"), { group: row.elective_group })
                                : gettext("Seçmə fənn"));
                        }
                        return label + " · " + detail;
                    });
                    box.hidden = false;
                    button.setAttribute("aria-expanded", "true");
                    var toggle = box.querySelector(".bootstrap-single-select__toggle");
                    (toggle || select).focus();
                })
                .catch(function (err) {
                    if (request === rowModalRequest && host === root()) planStatus(messageFor(err && err.payload), true);
                })
                .finally(function () { if (request === rowModalRequest) button.disabled = false; });
        });
        EMSDelegate.on("change", "[data-wl-plan-choice]", function (event, select) {
            forms().applyPlanChoice(q("[data-wl-row-form]"), select);
        });
    }

    function assignmentById(row, id) {
        if (!row || !id) return null;
        return (row.assignments || []).filter(function (item) {
            return item.id === id;
        })[0] || null;
    }

    /** Bölgü modalı: yeni təyinat (`assignment=null`) və ya mövcudun redaktəsi (2026-10-15). */
    function openAssignModal(row, activity, assignment) {
        if (!row) return;
        var Render = window.EMSWorkloadRender;
        var form = q("[data-wl-assign-form]");
        var label = q("[data-wl-assign-row-label]");
        if (label) label.textContent = row.subject + " · " + row.season_label;
        if (form) {
            form.elements.row_id.value = row.id;
            form.elements.assignment_id.value = assignment ? assignment.id : "";
            form.elements.hours.value = assignment ? assignment.hours : 1;
            form.elements.groups_note.value = assignment ? assignment.groups_note || "" : "";
            form.elements.is_hourly_paid.checked = !!(assignment && assignment.is_hourly_paid);
            if (form.elements.group_id) form.elements.group_id.value = assignment ? assignment.group_id || "" : ""; // qrup bağı
            if (form.elements.sub_number) form.elements.sub_number.value = assignment ? assignment.sub_number || "" : "";
            // Struktur bölmə (qrup / alt qrup) varsa onu göstər; sərbəst «Qrup qeydi» onda heç nəyi dəyişmir — gizlənir.
            var place = assignment && Render && Render.placeLabel ? Render.placeLabel(assignment) : "";
            var placeBox = form.querySelector("[data-wl-assign-place]");
            var placeText = form.querySelector("[data-wl-assign-place-text]");
            if (placeBox && placeText) {
                placeText.textContent = place;
                placeBox.hidden = !place;
            }
            var note = form.querySelector("[data-wl-assign-note]");
            if (note) note.hidden = !!(assignment && assignment.group_id);
        }
        var activitySelect = q("[data-wl-assign-activity]");
        if (activitySelect && Render) {
            Render.options(
                activitySelect,
                Object.keys(row.activities || {}).map(function (key) {
                    return { key: key, label: activityLabels()[key] || key };
                }),
                {}
            );
            if (activity) activitySelect.value = activity;
            if (window.EMSBootstrapSelect) window.EMSBootstrapSelect.refresh(activitySelect);
        }
        if (!assignment && forms().defaultHours) forms().defaultHours(form, row, activitySelect); // qalıq (2026-11-11)
        var save = q("[data-wl-save-assign]");
        if (save) save.textContent = assignment ? gettext("Yadda saxla") : gettext("Əlavə et");
        showError(q("[data-wl-assign-error]"), "");
        renderRemaining();
        loadTeacherPicker().then(function () {
            var select = q("[data-wl-assign-teacher]");
            if (!select || !assignment || !assignment.teacher_id) return;
            if (forms().ensureOption) forms().ensureOption(select, assignment.teacher_id, assignment.teacher_name);
            select.value = assignment.teacher_id;
            if (window.EMSBootstrapSelect) window.EMSBootstrapSelect.refresh(select);
        });
        var instance = modal("[data-wl-assign-modal]");
        if (instance) instance.show();
    }

    // Kiçik körpü: düzəliş / fəaliyyət / fokus əlavələri (`workload_distribution_amend.js`) əsas
    // vəziyyəti buradan oxuyur — ikinci fetch/STATE yoxdur.
    window.EMSWorkloadDist = {
        state: STATE,
        q: q,
        root: root,
        modal: modal,
        rowById: rowById,
        cardById: function (id) { return (STATE.cards || []).filter(function (c) { return c.id === id; })[0] || null; },
        loadRows: loadRows,
        filters: filters,
        labels: activityLabels,
        showError: showError,
        messageFor: messageFor,
        openAssign: function (rowId, assignmentId) {
            var row = rowById(rowId);
            var assignment = assignmentById(row, assignmentId);
            if (assignment) openAssignModal(row, assignment.activity, assignment);
        },
    };

    function renderRemaining() {
        var node = q("[data-wl-assign-remaining]");
        if (!node) return;
        var rowId = (q("[data-wl-assign-row-id]") || {}).value;
        var activity = (q("[data-wl-assign-activity]") || {}).value;
        var row = rowById(rowId);
        var info = row && row.activities ? row.activities[activity] : null;
        var editing = assignmentById(row, (q("[data-wl-assign-id]") || {}).value);
        if (info && editing && editing.activity === activity) {
            info = { remaining: info.remaining + editing.hours, total: info.total };
        }
        if (!info) {
            node.textContent = "";
            node.classList.remove("is-empty");
            return;
        }
        node.textContent = fmt(gettext("Qalıq: %(remaining)s / %(total)s saat"), {
            remaining: info.remaining,
            total: info.total,
        });
        node.classList.toggle("is-empty", info.remaining <= 0);
    }

    function loadTeacherPicker() {
        var host = root();
        if (!host) return Promise.resolve();
        var params = filters();
        return window.EMSCore.fetchJSON(
            host.dataset.teachersUrl +
                "?chair=" +
                encodeURIComponent(params.chair) +
                "&year=" +
                encodeURIComponent(params.year) +
                "&outside=1"
        )
            .then(function (payload) {
                if (window.EMSWorkloadRender) {
                    window.EMSWorkloadRender.teacherPicker(q("[data-wl-assign-teacher]"), payload.results);
                }
            })
            .catch(function () {
                /* səssiz — Vakant seçimi hər halda qalır */
            });
    }

    if (window.EMSReady) {
        window.EMSReady.once("workload-distribution-bind", bind);
        window.EMSReady(function () {
            if (!root()) return; // bölmə swap olunmayıb — null-safe
            STATE.catalog = null;
            STATE.rows = [];
            STATE.cards = []; // 2026-11-09: fənn kartları
            STATE.focusedRow = "";
            if (window.EMSWorkloadList) window.EMSWorkloadList.restore(); // müəllim süzgəci URL-dən qayıdır
            fillCatalogSelects();
            loadRows({ fresh: true });
            loadOptions();
        });
    }
})(window, document);
