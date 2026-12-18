/* Ekran 06 «Qruplar» — TƏLƏBƏ ÇEKMECƏSİ.
 *
 * Qrup sətrindəki «Tələbələr» düyməsi (`[data-tof-students-open]`) sağdan
 * çekmecə açır, siyahı JSON-dan gəlir (`data-url`), axtarış/status süzgəci
 * müştəri tərəfindədir (qrup ≤ bir neçə yüz tələbədir). Hərəkət düymələri
 * («Qrupu dəyiş» / «Qrupdan çıxar» = qrupsuz qalır / «Dondur» / «Uzaqlaşdır») səbəb dialoqlarını
 * `data-tof-open` + `data-tof-prefill` ilə açır — göndərişi `teaching_office.js`
 * edir (əmr № + tarix + təsdiq məcburi, səbəb istəyə bağlı — sahib 2026-10-15),
 * uğurda bölmə yenilənir və çekmecə eyni qrup üçün YENİDƏN açılır ki, istifadəçi
 * nəticəni görsün. Məzuniyyətdə / xaric edilmiş tələbələr (`removed_rows`) qrupun
 * FK-sını saxlayır — siyahıda solğun görünür və «Bərpa et» (reinstatement) ilə qayıdır.
 *
 * AJAX-safe: EMSDelegate (bölmə swap-dan sonra da işləyir), null-safe.
 * CSP: xarici fayl; dinamik mətnlər data-atributdan oxunur. */
(function (window, document) {
    "use strict";

    // Tolerant axtarış (EMSSearch: az↔en hərfləri, «234king» → «234 K ing»).
    // «İ».toLowerCase() = «i» + U+0307 (birləşən nöqtə) — mətndən atılır.
    function searchMatcher(query) {
        var q = String(query || "").trim();
        var m = window.EMSSearch ? window.EMSSearch.matcher(q) : null;
        var low = q.toLowerCase();
        return function (text) {
            var t = String(text || "").replace(/\u0307/g, "");
            return m ? m(t) : !low || t.toLowerCase().indexOf(low) !== -1;
        };
    }

    var DRAWER_ID = "tofGroupStudentsDrawer";
    var ADD_DIALOG_ID = "tofGroupAddStudentsDialog";
    var MOVE_DIALOG_ID = "tofGroupMoveDialog";
    // «Qrupdan çıxar» (sahib 2026-11-25): öz tələbəsi qrupsuz qalır / əlavə üzv qrupun jurnallarından çıxır.
    var REMOVE_DIALOG_ID = "tofGroupRemoveDialog";
    var REMOVE_EXTRA_DIALOG_ID = "tofGroupRemoveExtraDialog";
    // 2026-10-13 (gecə): «Starosta təyin et / dəyiş / götür» dialoqları — göndərişdən sonra çekmecə qayıdır.
    var LEAD_DIALOG_ID = "tofGroupLeadDialog";
    var LEAD_REMOVE_DIALOG_ID = "tofGroupLeadRemoveDialog";
    var REINSTATE_DIALOG_ID = "tofStudentReinstateDialog";
    var DIALOG_IDS = ["tofStudentTransferDialog", "tofStudentFreezeDialog", "tofStudentExpelDialog", REINSTATE_DIALOG_ID, ADD_DIALOG_ID, MOVE_DIALOG_ID, LEAD_DIALOG_ID, LEAD_REMOVE_DIALOG_ID, REMOVE_DIALOG_ID, REMOVE_EXTRA_DIALOG_ID];
    var state = {
        url: "", name: "", planUrl: "", candidatesUrl: "", groupActive: true,
        rowManage: false, rowLead: false,
        rows: [], removed: [], extra: [], canManage: false, canMove: false, status: "", reopen: "",
        lead: { name: "", username: "", warning: "" }
    };

    function drawer() { return document.getElementById(DRAWER_ID); }
    function root() { var d = drawer(); return d ? d.querySelector("[data-tof-students]") : null; }
    function t(key) { var r = root(); return r ? (r.getAttribute("data-t-" + key) || "") : ""; }
    function esc(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
        });
    }
    function initials(name) {
        return String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join("") || "?";
    }
    function statusLabel(key) { return t("status-" + key) || key; }
    function withStudent(url, recordId) { return url + (url.indexOf("?") === -1 ? "?" : "&") + "student=" + encodeURIComponent(recordId); }

    function prefill(obj) { return JSON.stringify(obj); }

    // «Tarixçə» (sahib 2026-11-25): bütün jurnal statistikası, dondurulmuşlar daxil — `teaching_office_group_history.js`.
    function historyButton(row) {
        if (!row.history_url) { return ""; }
        return '<button type="button" class="ems-btn ems-btn--sm" data-tof-history-url="' + esc(row.history_url) + '" data-tof-history-name="' + esc(row.name) + '"><i class="fas fa-chart-column" aria-hidden="true"></i> ' + esc(t("history")) + "</button>";
    }

    // «Qrupdan çıxar» — status dəyişmir; prefill açıq qrupu (`id`) və tələbə qeydini daşıyır (server əhatəni yoxlayır).
    function removeButton(row, dialogId, action) {
        return '<button type="button" class="ems-btn ems-btn--sm ems-btn--warning" data-tof-open="' + dialogId + '" data-tof-student-name="' + esc(row.name) + '" data-tof-prefill=\'' + esc(prefill({ action: action, id: state.groupId || "", record_id: row.id })) + '\'><i class="fas fa-user-minus" aria-hidden="true"></i> ' + esc(t("detach")) + "</button>";
    }

    function actionButtons(row) {
        var out = [historyButton(row)];
        // Əlavə üzv (sahib 2026-11-18): öz qrupu başqadır — hərəkətlər öz qrupunun çekmecəsindədir;
        // burada yalnız bu qrupun jurnallarından çıxarmaq olar (sahib 2026-11-25).
        if (row.extra) {
            // Fərdi plan (sahib 2026-11-25): əlavə üzvün DOCX-i bu qrupun jurnalları ilə birlikdə qurulur.
            if (state.planUrl) {
                out.push('<a class="ems-btn ems-btn--sm" href="' + esc(withStudent(state.planUrl, row.id)) + '" download title="' + esc(t("plan")) + '"><i class="fas fa-file-word" aria-hidden="true"></i><span class="tof-students__btn-label">DOCX</span></a>');
            }
            if (state.canManage) { out.push(removeButton(row, REMOVE_EXTRA_DIALOG_ID, "remove_extra")); }
            return out.join("");
        }
        if (state.planUrl) {
            out.push('<a class="ems-btn ems-btn--sm" href="' + esc(withStudent(state.planUrl, row.id)) + '" download title="' + esc(t("plan")) + '"><i class="fas fa-file-word" aria-hidden="true"></i><span class="tof-students__btn-label">DOCX</span></a>');
        }
        // «Qrupu dəyiş» (sahib, 2026-09-08): səbəbli sadə köçürmə — qrup əməli
        // (`move_student`, `unit.group_manage`). Əmrli rəsmi hərəkət «Tələbə
        // reyestri»ndə qalır; dondur/uzaqlaşdır isə `student.movement` açarı ilə.
        if (state.canManage && row.status === "enrolled") {
            out.push('<button type="button" class="ems-btn ems-btn--sm ems-btn--primary" data-tof-open="' + MOVE_DIALOG_ID + '" data-tof-student-name="' + esc(row.name) + '" data-tof-prefill=\'' + esc(prefill({ action: "move_student", record_id: row.id, id: "", reason: "" })) + '\'><i class="fas fa-people-arrows" aria-hidden="true"></i> ' + esc(t("move")) + "</button>");
            out.push(removeButton(row, REMOVE_DIALOG_ID, "remove_student"));
        }
        if (state.canMove && row.status === "enrolled") {
            out.push('<button type="button" class="ems-btn ems-btn--sm ems-btn--warning" data-tof-open="tofStudentFreezeDialog" data-tof-student-name="' + esc(row.name) + '" data-tof-prefill=\'' + esc(prefill({ record_id: row.id, kind: "academic_leave" })) + '\'>' + esc(t("freeze")) + "</button>");
            out.push(expelButton(row));
            // «Məzun et» (sahib 2026-11-25) — tək tələbə; bütöv qrup çekmecənin başındakı «Qrupu məzun et»-dədir.
            out.push('<button type="button" class="ems-btn ems-btn--sm" data-tof-open="tofStudentGraduateDialog" data-tof-student-name="' + esc(row.name) + '" data-tof-prefill=\'' + esc(prefill({ record_id: row.id, kind: "graduation" })) + '\'><i class="fas fa-graduation-cap" aria-hidden="true"></i> ' + esc(t("graduate")) + "</button>");
        }
        // «Bərpa et»: hədəf qrup dialoqda SEÇİLİR (sahib 2026-11-27) — defolt bu qrup (aktivdirsə); arxiv qrupun
        // tələbəsi üçün seçici boş açılır. Server hədəfi hərəkət əhatəsində yenidən yoxlayır.
        if (state.canMove && (row.status === "academic_leave" || row.status === "expelled" || row.status === "graduated")) {
            out.push('<button type="button" class="ems-btn ems-btn--sm ems-btn--primary" data-tof-open="' + REINSTATE_DIALOG_ID + '" data-tof-reinstate data-move-path-from-label="' + esc(state.name || "") + '" data-tof-student-name="' + esc(row.name) + '" data-tof-prefill=\'' + esc(prefill({ record_id: row.id, kind: "reinstatement", target_group: state.groupActive ? (state.groupId || "") : "" })) + '\'><i class="fas fa-rotate-left" aria-hidden="true"></i> ' + esc(t("reinstate")) + "</button>");
            if (row.status === "academic_leave") { out.push(expelButton(row)); }
        }
        return out.join("");
    }

    function expelButton(row) {
        return '<button type="button" class="ems-btn ems-btn--sm ems-btn--danger" data-tof-open="tofStudentExpelDialog" data-tof-student-name="' + esc(row.name) + '" data-tof-prefill=\'' + esc(prefill({ record_id: row.id, kind: "expulsion" })) + '\'>' + esc(t("expel")) + "</button>";
    }

    function isLead(row) { return !!state.lead.username && row.username === state.lead.username; }

    function rowHtml(row) {
        // Sahib (2026-09-07): «qeydiyyat qrupu» yox — ixtisas ŞİFRİ + qısa adı vacibdir.
        var meta = ["@" + row.username];
        var program = [row.program_code, row.program_name || row.program].filter(Boolean).join(" · ");
        if (program) { meta.push(program); }
        if (row.education_form_label) { meta.push(row.education_form_label); }
        if (row.admission_year) { meta.push(t("admission") + " " + row.admission_year); }
        // Qrupdan çıxmış tələbə: onu çıxaran əmr (+ məzuniyyətin bitmə tarixi).
        if (row.order_number) { meta.push(t("order") + " " + row.order_number + (row.order_date ? " (" + row.order_date + ")" : "")); }
        if (row.leave_reason_label) { meta.push(row.leave_reason_label); }
        if (row.until) { meta.push(t("until") + ": " + row.until); }
        if (row.extra) {
            meta.push(t("extra-home") + ": " + (row.group_name || "—"));
            if (row.extra_subjects && row.extra_subjects.length) { meta.push(row.extra_subjects.join(", ")); }
        }
        var status = row.extra ? "extra" : row.status;
        return (
            '<li class="tof-students__row tof-students__row--' + esc(status) + '" data-tof-student-row data-status="' + esc(status) + '" data-search="' + esc((row.name + " " + row.username).toLowerCase()) + '">' +
            '<span class="tof-students__avatar" aria-hidden="true">' + esc(initials(row.name)) + "</span>" +
            '<div class="tof-students__main">' +
            '<div class="tof-students__name">' +
            (row.profile_url
                ? '<a class="tof-students__link" href="' + esc(row.profile_url) + '" target="_blank" rel="noopener" title="' + esc(t("profile")) + '">' + esc(row.name) + "</a>"
                : esc(row.name)) +
            (row.extra
                ? ' <span class="ems-badge ems-badge--primary">' + esc(t("extra-badge")) + "</span>"
                : ' <span class="ems-badge ems-badge--' + esc(row.status) + '">' + esc(statusLabel(row.status)) + "</span>") +
            (isLead(row) ? ' <span class="ems-badge ems-badge--primary tof-lead-badge"><i class="fas fa-user-tie" aria-hidden="true"></i> ' + esc(leadText("badge")) + "</span>" : "") +
            "</div>" +
            '<div class="tof-students__sub">' + esc(meta.join(" · ")) + "</div>" +
            "</div>" +
            '<div class="tof-students__actions">' + actionButtons(row) + "</div>" +
            "</li>"
        );
    }

    function applyFilter() {
        var r = root();
        if (!r) { return; }
        var search = r.querySelector("[data-tof-students-search]");
        var needle = search ? String(search.value || "").trim() : "";
        var match = searchMatcher(needle);
        var visible = 0;
        Array.prototype.forEach.call(r.querySelectorAll("[data-tof-student-row]"), function (li) {
            var ok = (!needle || match(li.getAttribute("data-search") || "")) &&
                (!state.status || li.getAttribute("data-status") === state.status);
            li.hidden = !ok;
            if (ok) { visible += 1; }
        });
        var empty = r.querySelector("[data-tof-students-empty]");
        var emptyText = r.querySelector("[data-tof-students-empty-text]");
        if (empty) {
            empty.hidden = !((state.rows.length + state.removed.length) && !visible);
            if (emptyText) { emptyText.textContent = t("no-match"); }
        }
    }

    /* ---- Starosta paneli (2026-10-13 (gecə)) -------------------------------
       Ad / xəbərdarlıq sətrin data-atributlarından gəlir (reyestr səhifəsi 2 sorğu ilə hesablayır);
       «Starosta təyin et» dialoqunun variantları çekmecənin YÜKLƏNMİŞ siyahısından — yalnız qeydiyyatlı
       tələbələr (server də yalnız onları qəbul edir). Düymələr JSON gələnə qədər gizlidir. */
    function leadRoot() { var d = drawer(); return d ? d.querySelector("[data-tof-lead]") : null; }
    function leadText(key) { var l = leadRoot(); return l ? (l.getAttribute("data-t-" + key) || "") : ""; }

    function renderLead(ready) {
        var box = leadRoot();
        if (!box) { return; }
        var lead = state.lead;
        var nameEl = box.querySelector("[data-tof-lead-name]");
        if (nameEl) {
            nameEl.textContent = lead.name || leadText("none");
            nameEl.classList.toggle("is-empty", !lead.name);
        }
        var warn = box.querySelector("[data-tof-lead-warn]");
        if (warn) {
            var warnText = lead.warning === "not_in_group" ? leadText("not-in-group") : (lead.warning === "multiple" ? leadText("multiple") : "");
            warn.textContent = warnText;
            warn.hidden = !warnText;
        }
        box.classList.toggle("has-warning", !!lead.warning);
        var actions = box.querySelector("[data-tof-lead-actions]");
        // Düymə bloku yalnız `can_assign_lead` olanda render olunur; 2026-10-14: üstəlik SƏTRİN `can_lead`-i
        // (qrup starosta açarının ÖZ əhatəsindədir) — oxu əhatəsi fakültəyə genişlənib, server kənar qrupa 404.
        var canLead = ready && state.groupActive && state.rowLead;
        if (actions) { actions.hidden = !canLead; }
        var assign = box.querySelector("[data-tof-lead-assign]");
        if (assign) {
            var label = lead.name ? leadText("change") : leadText("assign");
            var labelEl = assign.querySelector("[data-tof-lead-assign-label]");
            if (labelEl) { labelEl.textContent = label; }
            assign.setAttribute("data-tof-title", label);
            assign.setAttribute("data-tof-prefill", prefill({ group_id: state.groupId || "" }));
        }
        var remove = box.querySelector("[data-tof-lead-remove]");
        if (remove) {
            remove.hidden = !lead.name;
            remove.setAttribute("data-tof-prefill", prefill({ group_id: state.groupId || "" }));
        }
    }

    function fillLeadDialog(dialogId) {
        var dialog = document.getElementById(dialogId);
        if (!dialog) { return; }
        Array.prototype.forEach.call(dialog.querySelectorAll("[data-tof-lead-group-name]"), function (el) { el.textContent = state.name || ""; });
        Array.prototype.forEach.call(dialog.querySelectorAll("[data-tof-lead-current-name]"), function (el) { el.textContent = state.lead.name || ""; });
        var current = dialog.querySelector("[data-tof-lead-current]");
        if (current) { current.hidden = !state.lead.name; }
        var select = dialog.querySelector("[data-tof-lead-select]");
        if (!select) { return; }
        var placeholder = select.getAttribute("data-t-placeholder") || "";
        var options = ['<option value="">' + esc(placeholder) + "</option>"];
        state.rows.forEach(function (row) {
            if (row.status !== "enrolled" || isLead(row)) { return; }
            options.push('<option value="' + esc(row.id) + '">' + esc(row.name + " · @" + row.username) + "</option>");
        });
        select.innerHTML = options.join("");
        select.value = "";
        if (window.EMSBootstrapSelect && typeof window.EMSBootstrapSelect.refresh === "function") {
            window.EMSBootstrapSelect.refresh(select);
        }
    }

    function render() {
        var r = root();
        if (!r) { return; }
        var list = r.querySelector("[data-tof-students-list]");
        var meta = r.querySelector("[data-tof-students-meta]");
        var empty = r.querySelector("[data-tof-students-empty]");
        var emptyText = r.querySelector("[data-tof-students-empty-text]");
        list.setAttribute("aria-busy", "false");
        list.innerHTML = state.rows.concat(state.extra, state.removed).map(rowHtml).join("");
        if (meta) {
            var text = t("count").replace("%d", String(state.rows.length));
            if (state.extra.length) { text += " · " + t("extra").replace("%d", String(state.extra.length)); }
            if (state.removed.length) { text += " · " + t("removed").replace("%d", String(state.removed.length)); }
            meta.textContent = text;
        }
        var note = r.querySelector("[data-tof-students-removed-note]");
        if (note) { note.hidden = !state.removed.length; }
        if (empty) {
            empty.hidden = state.rows.length + state.extra.length + state.removed.length > 0;
            if (emptyText) { emptyText.textContent = t("empty"); }
        }
        var graduate = drawer() ? drawer().querySelector("[data-tof-group-graduate]") : null;
        if (graduate) {
            graduate.hidden = !(state.canMove && state.groupActive && state.rows.some(function (row) { return row.status === "enrolled"; }));
            graduate.setAttribute("data-tof-prefill", prefill({ id: state.groupId || "" }));
        }
        renderLead(true);
        applyFilter();
    }

    function showError(message) {
        var r = root();
        if (!r) { return; }
        var box = r.querySelector("[data-tof-students-error]");
        var list = r.querySelector("[data-tof-students-list]");
        if (list) { list.innerHTML = ""; list.setAttribute("aria-busy", "false"); }
        if (box) { box.textContent = message; box.hidden = false; }
    }

    function resetDrawer(name) {
        var d = drawer();
        var r = root();
        if (!d || !r) { return; }
        var title = d.querySelector(".ems-drawer__title");
        if (title) { title.textContent = name; }
        var box = r.querySelector("[data-tof-students-error]");
        if (box) { box.hidden = true; }
        var note = r.querySelector("[data-tof-students-removed-note]");
        if (note) { note.hidden = true; }
        var search = r.querySelector("[data-tof-students-search]");
        if (search) { search.value = ""; }
        state.status = "";
        Array.prototype.forEach.call(r.querySelectorAll("[data-tof-students-status]"), function (chip) {
            chip.classList.toggle("is-active", chip.getAttribute("data-tof-students-status") === "");
        });
        var meta = r.querySelector("[data-tof-students-meta]");
        if (meta) { meta.textContent = t("loading"); }
        var list = r.querySelector("[data-tof-students-list]");
        if (list) {
            list.setAttribute("aria-busy", "true");
            list.innerHTML = '<li class="tof-students__skeleton" aria-hidden="true"><span class="skeleton skeleton-line skeleton-line--lg"></span><span class="skeleton skeleton-line skeleton-line--sm"></span></li>'.repeat(3);
        }
        var plan = d.querySelector("[data-tof-students-plan]");
        if (plan) {
            plan.hidden = !state.planUrl;
            plan.setAttribute("href", state.planUrl || "#");
        }
        // «Tələbə əlavə et» — açıq qrupa görə prefill/namizəd URL-i qoyulur;
        // arxiv qrupa əlavə yoxdur (server də rədd edir).
        var add = d.querySelector("[data-tof-students-add]");
        if (add) {
            add.hidden = !(state.rowManage && state.groupActive && state.candidatesUrl);
            add.setAttribute("data-candidates-url", state.candidatesUrl || "");
            add.setAttribute("data-group-name", state.name || "");
            add.setAttribute("data-tof-prefill", prefill({ action: "add_students", id: state.groupId || "" }));
        }
    }

    /* ---- «Tələbə əlavə et» seçicisi ---------------------------------------
       Namizəd URL-i QRUPA görə dəyişir, `EMSSearchableSelect` isə URL-i
       yaradılanda bağlayır — ona görə hər açılışda seçici sıfırdan qurulur
       (təmiz markup klonu). Seçilmiş id-lər gizli `record_ids` sahəsinə
       vergüllə yazılır; `teaching_office.js` formanı olduğu kimi göndərir. */
    var pickerTemplate = null;

    function addDialog() { return document.getElementById(ADD_DIALOG_ID); }

    function pickerHost(dialog) { return dialog ? dialog.querySelector("[data-tof-add-picker]") : null; }

    function freshPickerRoot(host) {
        if (!pickerTemplate) {
            var seed = host.querySelector(".js-tof-add-students");
            pickerTemplate = seed ? seed.cloneNode(true) : null;
        }
        if (!pickerTemplate) { return null; }
        host.innerHTML = "";
        var node = pickerTemplate.cloneNode(true);
        node.classList.remove("ems-ss--multi", "ems-ss--single", "has-value", "is-open");
        host.appendChild(node);
        return node;
    }

    function syncAddSummary(dialog, count) {
        var summary = dialog.querySelector("[data-tof-add-summary]");
        if (!summary) { return; }
        summary.textContent = count
            ? (summary.getAttribute("data-t-count") || "%d").replace("%d", String(count))
            : (summary.getAttribute("data-t-none") || "");
        summary.classList.toggle("has-selection", count > 0);
    }

    /* Başqa qrupdakı tələbə (id «x:» önəkli, sahib 2026-11-18) seçiləndə «Əlavə olaraq / Məcburi köçür» bloku. */
    function syncOther(dialog, ids) {
        var box = dialog.querySelector("[data-tof-add-other]");
        if (box) { box.hidden = !ids.some(function (id) { return String(id).indexOf("x:") === 0; }); }
    }

    function setOtherMode(dialog, mode) {
        var input = dialog.querySelector("[data-tof-other-mode-input]");
        if (input) { input.value = mode; }
        Array.prototype.forEach.call(dialog.querySelectorAll("[data-tof-other-mode]"), function (btn) {
            var on = btn.getAttribute("data-tof-other-mode") === mode;
            btn.classList.toggle("is-active", on);
            btn.setAttribute("aria-checked", on ? "true" : "false");
        });
    }

    function buildAddPicker(button) {
        var dialog = addDialog();
        var host = pickerHost(dialog);
        if (!dialog || !host || !window.EMSSearchableSelect) { return; }
        var url = button.getAttribute("data-candidates-url") || "";
        var groupName = button.getAttribute("data-group-name") || "";
        var nameEl = dialog.querySelector("[data-tof-add-group-name]");
        if (nameEl) { nameEl.textContent = groupName; }
        var hidden = dialog.querySelector('input[name="record_ids"]');
        if (hidden) { hidden.value = ""; }
        syncAddSummary(dialog, 0);
        setOtherMode(dialog, "extra");
        syncOther(dialog, []);
        var rootEl = freshPickerRoot(host);
        if (!rootEl || !url) { return; }
        var picker = window.EMSSearchableSelect.create(rootEl, {
            url: url,
            multi: true,
            skeleton: true,
            pageSize: 20,
            emptyText: host.getAttribute("data-empty") || "",
            removeLabel: host.getAttribute("data-remove-label") || "",
            onChange: function () {
                var ids = picker && typeof picker.ids === "function" ? picker.ids() : [];
                if (hidden) { hidden.value = ids.join(","); }
                syncAddSummary(dialog, ids.length);
                syncOther(dialog, ids);
            }
        });
        host._tofPicker = picker;
        // Dialoq görünəndən sonra fokus axtarış sahəsinə — dərhal yazmağa hazır.
        window.setTimeout(function () {
            var input = rootEl.querySelector("input");
            if (input && !dialog.hidden) { input.focus(); }
        }, 30);
    }

    function open(button) {
        var d = drawer();
        if (!d || !window.EMSOverlay) { return; }
        state.url = button.getAttribute("data-url") || "";
        state.name = button.getAttribute("data-name") || "";
        state.planUrl = button.getAttribute("data-plan-url") || "";
        state.candidatesUrl = button.getAttribute("data-candidates-url") || "";
        state.groupActive = button.getAttribute("data-group-active") !== "0";
        // Sətir səviyyəli yazı bayraqları (server şablonda yazır; atribut yoxdursa — bağlı, fail-closed).
        state.rowManage = button.getAttribute("data-can-manage") === "1";
        state.rowLead = button.getAttribute("data-can-lead") === "1";
        state.groupId = button.getAttribute("data-group-id") || "";
        state.lead = {
            name: button.getAttribute("data-lead-name") || "",
            username: button.getAttribute("data-lead-username") || "",
            warning: button.getAttribute("data-lead-warning") || ""
        };
        state.rows = [];
        state.removed = [];
        state.extra = [];
        state.canManage = false;
        resetDrawer(state.name);
        renderLead(false);
        window.EMSOverlay.open(d, button);
        if (!state.url) { return; }
        var requestUrl = state.url;
        window.EMSCore.fetchJSON(requestUrl)
            .then(function (payload) {
                if (state.url !== requestUrl) { return; }
                state.rows = payload.rows || [];
                state.removed = payload.removed_rows || [];
                state.extra = payload.extra_rows || [];
                if (payload.group && payload.group.id) { state.groupId = String(payload.group.id); }
                state.canManage = !!payload.can_manage;
                state.canMove = !!payload.can_move_students;
                render();
            })
            .catch(function () {
                if (state.url !== requestUrl) { return; }
                showError(t("error"));
            });
    }

    function reopenAfterReload() {
        if (!state.reopen) { return; }
        var url = state.reopen;
        state.reopen = "";
        var button = document.querySelector('[data-tof-students-open][data-url="' + url.replace(/"/g, '\\"') + '"]');
        if (button) { open(button); }
    }

    window.EMSReady(function () {
        if (window.__tofGroupStudentsBound) { return; }
        window.__tofGroupStudentsBound = true;

        window.EMSDelegate.on("click", "[data-tof-students-open]", function (event, button) {
            event.preventDefault();
            open(button);
        });
        window.EMSDelegate.on("input", "[data-tof-students-search]", function () { applyFilter(); });
        window.EMSDelegate.on("click", "[data-tof-students-status]", function (event, chip) {
            state.status = chip.getAttribute("data-tof-students-status") || "";
            Array.prototype.forEach.call(chip.parentNode.querySelectorAll("[data-tof-students-status]"), function (c) {
                c.classList.toggle("is-active", c === chip);
            });
            applyFilter();
        });
        // Dialoq açılanda hədəf tələbənin adı görünsün (prefill yalnız [name] sahələri doldurur).
        window.EMSDelegate.on("click", "[data-tof-open][data-tof-student-name]", function (event, button) {
            var dialog = document.getElementById(button.getAttribute("data-tof-open"));
            var target = dialog ? dialog.querySelector("[data-tof-movement-name]") : null;
            if (target) { target.textContent = button.getAttribute("data-tof-student-name") || ""; }
        });
        // Starosta dialoqları — ortaq prefill-dən SONRA variantlar/adlar yazılır (2026-10-13 (gecə)).
        window.EMSDelegate.on("click", "[data-tof-lead-assign]", function () { fillLeadDialog(LEAD_DIALOG_ID); });
        window.EMSDelegate.on("click", "[data-tof-lead-remove]", function () { fillLeadDialog(LEAD_REMOVE_DIALOG_ID); });
        // Starosta seçilməyibsə göndərmə (server də `record_id` tələb edir) — ortaq handler-dən ƏVVƏL.
        document.addEventListener("submit", function (event) {
            var form = event.target;
            if (!form || !form.closest || !form.closest("#" + LEAD_DIALOG_ID)) { return; }
            var select = form.querySelector("[data-tof-lead-select]");
            if (!select || select.value) { return; }
            event.preventDefault();
            event.stopImmediatePropagation();
            var box = form.querySelector("[data-ems-form-error]");
            if (box) {
                box.textContent = select.getAttribute("data-t-placeholder") || "";
                box.hidden = false;
            }
            select.focus();
        }, true);
        // «Tələbə əlavə et» — ortaq prefill-dən SONRA (bubble sırası) seçici qurulur.
        window.EMSDelegate.on("click", "[data-tof-add-students]", function (event, button) {
            buildAddPicker(button);
        });
        window.EMSDelegate.on("click", "[data-tof-other-mode]", function (event, button) {
            var dialog = button.closest("#" + ADD_DIALOG_ID);
            if (dialog) { setOtherMode(dialog, button.getAttribute("data-tof-other-mode") || "extra"); }
        });
        // Tələbə seçilməyibsə göndərmə — ortaq handler-dən ƏVVƏL (capture) kəsilir.
        document.addEventListener("submit", function (event) {
            var form = event.target;
            if (!form || !form.closest) { return; }
            var overlay = form.closest("#" + ADD_DIALOG_ID);
            if (!overlay) { return; }
            var hidden = form.querySelector('input[name="record_ids"]');
            if (hidden && hidden.value) { return; }
            event.preventDefault();
            event.stopImmediatePropagation();
            var box = form.querySelector("[data-ems-form-error]");
            var host = pickerHost(overlay);
            if (box) {
                box.textContent = host ? (host.getAttribute("data-empty") || "") : "";
                box.hidden = false;
            }
            var input = host ? host.querySelector("input") : null;
            if (input) { input.focus(); }
        }, true);
        // Çekmecədən açılan dialoq göndəriləndə bölmə yenilənəcək — sonra çekmecəni eyni qrup üçün qaytar.
        // ⚠️ SEÇİCİ QƏSDƏN FƏRQLİDİR: `EMSDelegate.on` eyni «hadisə|seçici» açarını
        // ƏVƏZ EDİR — çılpaq `form[data-tof-form]` yazılsa `teaching_office.js`-in
        // JSON göndəriş dinləyicisi silinir və dialoqlar adi (tam səhifə) POST edir
        // (2026-09-08 reqressiyası). Bu, yalnız «yenidən aç» qeydidir.
        window.EMSDelegate.on("submit", ".ems-overlay form[data-tof-form]", function (event, form) {
            var overlay = form.closest(".ems-overlay");
            if (!overlay || DIALOG_IDS.indexOf(overlay.id) === -1 || !state.url) { return; }
            // Sətirdən («+») açılan əlavə dialoqu çekmecəsizdir — köhnə qrupun çekmecəsini qaytarma.
            if (overlay.id === ADD_DIALOG_ID) {
                var d = drawer();
                if (!d || d.hidden) { return; }
            }
            state.reopen = state.url;
        });
        document.addEventListener("profile:section:loaded", function (event) {
            var section = event && event.detail ? event.detail.section : "";
            if (section && section !== "groups-registry") { return; }
            reopenAfterReload();
        });
    });
})(window, document);
