/* Modal form binding and AJAX load/submit orchestration. */
(function (ns, window) {
    "use strict";

    function bindModalForm(ctx) {
        var closeInlineBtn = ctx.modalBody.querySelector(".js-close-create-exam");
        if (closeInlineBtn) {
            closeInlineBtn.addEventListener("click", function () {
                ctx.bsModal.hide();
            });
        }

        var form = ctx.modalBody.querySelector("#createExamModalForm");
        if (!form) {
            return;
        }

        ns.toggles.initExamTypePicker(form);
        ns.toggles.initAccessToggle(form);
        ns.toggles.initSupervisionToggle(form);
        ns.toggles.initCategoryVisibility(form);

        if (ns.subjectSelect && typeof ns.subjectSelect.init === "function") {
            ns.subjectSelect.init(form);
        }

        if (ns.retakeStudents) {
            ns.retakeStudents.init(form); // «Təkrar imtahan (25%)» — fəndən kəsilənlər (2026-12-22)
        }

        // Initialize Bootstrap selects for dynamically loaded form content
        if (window.EMSBootstrapSelect && typeof window.EMSBootstrapSelect.init === "function") {
            window.EMSBootstrapSelect.init(form);
        }

        // 2026-09-14 (W4 `w4wizard`, R2): əsas seçici qrup REYESTRİDİR (OrgUnit
        // GROUP → `allowed_units`); köhnə kohortlar (`allowed_groups`) yalnız
        // şablon onları render edəndə (təşkilatda kohort varsa) mövcuddur → null-safe.
        var unitSelector = ns.searchableSelect.initSearchableSelect(form, {
            selectName: "allowed_units",
            listSelector: "#createExamUnitsList",
            searchSelector: "#createExamUnitsSearch",
            counterSelector: "#createExamUnitsCount"
        });

        var groupSelector = ns.searchableSelect.initSearchableSelect(form, {
            selectName: "allowed_groups",
            listSelector: "#createExamGroupsList",
            searchSelector: "#createExamGroupsSearch",
            counterSelector: "#createExamGroupsCount"
        });

        var userSelector = ns.searchableSelect.initSearchableSelect(form, {
            selectName: "allowed_users",
            listSelector: "#createExamUsersList",
            searchSelector: "#createExamUsersSearch",
            counterSelector: "#createExamUsersCount"
        });

        if (userSelector && (groupSelector || unitSelector)) {
            ns.searchableSelect.initGroupUserSync(form, groupSelector, userSelector, unitSelector);
        }

        // Sahib 2026-10-27: seçilən qrupun tələbələri imtahanın fənninin jurnalında deyilsə — modal
        // («Qrupu çıxar» / səbəb yazaraq «Yenə də əlavə et»); server saxlamada yenə yoxlayır.
        if (unitSelector && ns.unitCoverage && typeof ns.unitCoverage.init === "function") {
            ns.unitCoverage.init(form, unitSelector);
        }

        // 4-addımlı sehrbaz: naviqasiya + addım validasiyası + (server 400-dan
        // sonra) aydın xəta xülasəsi və ilk xətalı addıma keçid.
        if (window.EMSExamWizard && typeof window.EMSExamWizard.init === "function") {
            window.EMSExamWizard.init(form);
        }

        // ── Yaratma təsdiqi modalı ("İmtahan yarat"a basanda) ──
        // Seçilmiş qrupların adları + ümumi tələbə sayı göstərilir; Təsdiqlə →
        // imtahan yaradılır, Geri → redaktəyə qayıdır. Yalnız yaratma rejimində.
        var createConfirmed = false;

        // Mətnlər `EXAM_CREATE_EDIT_MODAL_I18N` (profile.html json_script)
        // lüğətindən gəlir; `gettext` yalnız ehtiyat (djangojs kataloqunda yoxdur).
        function t(key, fallback) {
            return ctx.i18n[key] || fallback;
        }

        // Tarix-saat icmalda HƏMİŞƏ "DD.MM.YYYY HH:MM" (EMSDateTime; ISO da qəbul olunur).
        function formatDateTimeLocal(value) {
            var api = window.EMSDateTime;
            if (api && typeof api.parse === "function") {
                var res = api.parse(value || "");
                if (res.ok) {
                    return api.format(res.parts);
                }
            }
            var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || "");
            return m ? m[3] + "." + m[2] + "." + m[1] + " " + m[4] + ":" + m[5] : (value || "");
        }

        function confirmFieldText(selector) {
            var el = form.querySelector(selector);
            if (!el) {
                return "";
            }
            /* Kilidli kateqoriya (yalnız «Sınaq»): gizli input xam dəyəri («quiz») daşıyır,
               xülasədə isə oxunan etiket görünməlidir (2026-10-14). */
            if (el.dataset && el.dataset.ewDisplay) {
                return el.dataset.ewDisplay.trim();
            }
            if (el.tagName === "SELECT") {
                var opt = el.options[el.selectedIndex];
                return opt ? (opt.textContent || "").trim() : "";
            }
            if (el.type === "datetime-local" || el.hasAttribute("data-ems-dt-input")) {
                return formatDateTimeLocal((el.value || "").trim());
            }
            return (el.value || "").trim();
        }

        /* «Test + Yazılı»: təsdiqdə ümumi say YOX, bölgü görünsün — «4 (2 test + 2 yazılı sual)». */
        function questionCountText() {
            var total = confirmFieldText('[name="random_question_count"]');
            var group = form.querySelector("[data-mixed-count-group]");
            var split = group && !group.hidden ? group.querySelector("[data-mixed-split]") : null;
            return total && split && !split.hidden ? total + " (" + split.textContent.trim() + ")" : total;
        }

        function buildConfirmRows(totalText) {
            var dash = "—";
            var rows = [];
            rows.push([t("rowTitle", gettext("İmtahan adı")), confirmFieldText('[name="title"]') || dash]);

            var typeOption = form.querySelector(".js-create-exam-type-option:checked");
            var typeLabel = typeOption ? form.querySelector('label[for="' + typeOption.id + '"] .ew-tc-name') : null;
            rows.push([t("rowType", gettext("Tip")), (typeLabel ? typeLabel.textContent.trim() : "") || dash]);
            rows.push([t("rowCategory", gettext("Kateqoriya")), confirmFieldText('[name="exam_type_extended"]') || dash]);

            var subjectSel = form.querySelector("[data-exam-subject-native]");
            var subjectOpt = subjectSel ? subjectSel.querySelector("option[value]") : null;
            rows.push([t("rowSubject", gettext("Fənn")), (subjectOpt ? (subjectOpt.textContent || "").trim() : "") || dash]);

            rows.push([t("rowStart", gettext("Başlama")), confirmFieldText('[name="start_datetime"]') || dash]);
            rows.push([t("rowEnd", gettext("Bitmə")), confirmFieldText('[name="end_datetime"]') || dash]);
            rows.push([t("rowDuration", gettext("Müddət (dəq)")), confirmFieldText('[name="total_duration_minutes"]') || dash]);
            rows.push([t("rowQuestions", gettext("Sual sayı")), questionCountText() || dash]);

            var supervision = form.querySelector('[name="supervision_enabled"]');
            rows.push([t("rowSupervision", gettext("Nəzarət")), (supervision && supervision.checked) ? t("on", gettext("Aktiv")) : t("off", gettext("Deaktiv"))]);

            if (ns.retakeStudents && ns.retakeStudents.isRetake(form)) {
                rows.push([t("rowTotal", gettext("Tələbə sayı (ümumi)")), String(ns.retakeStudents.selectedCount(form))]);
                return rows;
            }
            var isPublic = form.querySelector('[name="is_public"]');
            if (isPublic && isPublic.checked) {
                rows.push([t("rowRecipients", gettext("Alıcılar")), t("publicAll", gettext("Hamıya açıq"))]);
                return rows;
            }
            var unitItems = unitSelector ? unitSelector.getSelectedItems() : [];
            var groupItems = groupSelector ? groupSelector.getSelectedItems() : [];
            var userCount = userSelector ? userSelector.getSelectedValues().length : 0;
            if (unitItems.length) {
                rows.push([t("rowGroups", gettext("Qruplar")), unitItems.map(function (i) { return i.text; }).join(", ")]);
            }
            if (groupItems.length) {
                rows.push([t("rowLegacyGroups", gettext("Köhnə kohortlar")), groupItems.map(function (i) { return i.text; }).join(", ")]);
            }
            if (userCount) {
                rows.push([t("rowStudents", gettext("Fərdi tələbələr")), String(userCount)]);
            }
            if (!unitItems.length && !groupItems.length && !userCount) {
                rows.push([t("rowRecipients", gettext("Alıcılar")), t("notSelected", gettext("Seçilməyib"))]);
            }
            rows.push([t("rowTotal", gettext("Tələbə sayı (ümumi)")), totalText]);
            return rows;
        }

        // Sahib 2026-10-26: «nəticə jurnala düşəcəkmi?» — server tərcümə olunmuş, BLOKLAMAYAN
        // xəbərdarlıqları qaytarır (jurnalsız / iki jurnallı tələbələr, qrup üçün jurnal tapılmadı).
        function renderConfirmWarnings(overlay, warnings) {
            var box = overlay.querySelector("[data-cc-warnings]");
            if (!box) {
                return;
            }
            box.innerHTML = "";
            (warnings || []).forEach(function (text) {
                var p = document.createElement("p");
                p.className = "ew-confirm-warn__item";
                p.textContent = String(text || "");
                box.appendChild(p);
            });
            box.hidden = !box.childNodes.length;
        }

        function renderConfirmSummary(overlay, totalText) {
            var summary = overlay.querySelector("[data-cc-summary]");
            if (!summary) {
                return;
            }
            summary.innerHTML = "";
            buildConfirmRows(totalText).forEach(function (row) {
                var dt = document.createElement("dt");
                dt.textContent = row[0];
                var dd = document.createElement("dd");
                dd.textContent = row[1];
                summary.appendChild(dt);
                summary.appendChild(dd);
            });
        }

        function fetchConfirmTotal(overlay) {
            if (ns.retakeStudents && ns.retakeStudents.isRetake(form)) {
                return; // say siyahının özündəndir; qrup / jurnal xəbərdarlıqları 25%-ə aid deyil
            }
            var isPublic = form.querySelector('[name="is_public"]');
            if (isPublic && isPublic.checked) {
                return;
            }
            var url = form.getAttribute("data-assigned-count-url");
            var units = unitSelector ? unitSelector.getSelectedValues() : [];
            var groups = groupSelector ? groupSelector.getSelectedValues() : [];
            var users = userSelector ? userSelector.getSelectedValues() : [];
            var excluded = userSelector && typeof userSelector.getExcludedValues === "function" ?
                userSelector.getExcludedValues() : [];
            if (!url || (!units.length && !groups.length && !users.length)) {
                renderConfirmSummary(overlay, "0");
                return;
            }
            var subjectEl = form.querySelector("[data-exam-subject-native]");
            var categoryEl = form.querySelector('[name="exam_type_extended"]');
            var q = url + (url.indexOf("?") === -1 ? "?" : "&") +
                "groups=" + encodeURIComponent(groups.join(",")) +
                "&units=" + encodeURIComponent(units.join(",")) +
                "&users=" + encodeURIComponent(users.join(",")) +
                "&excluded=" + encodeURIComponent(excluded.join(",")) +
                "&subject=" + encodeURIComponent(subjectEl ? (subjectEl.value || "") : "") +
                "&category=" + encodeURIComponent(categoryEl ? (categoryEl.value || "") : "");
            fetch(q, { headers: { "X-Requested-With": "XMLHttpRequest" } })
                .then(function (r) { return r.ok ? r.json() : { total: 0 }; })
                .then(function (d) {
                    renderConfirmSummary(overlay, String((d && d.total) || 0));
                    renderConfirmWarnings(overlay, d && d.warnings);
                })
                .catch(function () { renderConfirmSummary(overlay, "—"); });
        }

        function showCreateConfirmOverlay() {
            var content = ctx.modalElement.querySelector(".modal-content");
            if (!content) {
                createConfirmed = true;
                if (form.requestSubmit) form.requestSubmit();
                return;
            }
            var existing = content.querySelector("[data-ew-create-confirm]");
            if (existing) {
                existing.parentNode.removeChild(existing);
            }
            var overlay = document.createElement("div");
            overlay.className = "ew-confirm";
            overlay.setAttribute("data-ew-create-confirm", "");
            overlay.innerHTML =
                '<div class="ew-confirm-box ew-confirm-box--review" role="alertdialog" aria-modal="true">' +
                '<span class="ew-confirm-ic ew-confirm-ic--ok"><i class="fas fa-clipboard-check" aria-hidden="true"></i></span>' +
                '<h4>' + t("confirmTitle", gettext("İmtahanı təsdiqlə")) + "</h4>" +
                "<p>" + t("confirmBody", gettext("İmtahan aşağıdakı məlumatlarla yaradılıb təyin olunacaq.")) + "</p>" +
                '<dl class="ew-confirm-summary" data-cc-summary></dl>' +
                '<div class="ew-confirm-warn" data-cc-warnings role="status" hidden></div>' +
                '<div class="ew-confirm-actions">' +
                '<button type="button" class="ew-btn ew-btn--ghost" data-cc-back>' + t("confirmBack", gettext("Geri")) + "</button>" +
                '<button type="button" class="ew-btn ew-btn--primary" data-cc-ok>' + t("confirmOk", gettext("Təsdiqlə və yarat")) + "</button>" +
                "</div></div>";
            content.appendChild(overlay);

            renderConfirmSummary(overlay, t("calculating", gettext("hesablanır…")));
            fetchConfirmTotal(overlay);

            function close() {
                if (overlay.parentNode) {
                    overlay.parentNode.removeChild(overlay);
                }
            }
            var backBtn = overlay.querySelector("[data-cc-back]");
            var okBtn = overlay.querySelector("[data-cc-ok]");
            if (backBtn) {
                backBtn.addEventListener("click", close);
            }
            if (okBtn) {
                okBtn.addEventListener("click", function () {
                    close();
                    createConfirmed = true;
                    if (form.requestSubmit) {
                        form.requestSubmit();
                    } else {
                        var sb = form.querySelector('button[type="submit"]');
                        if (sb) sb.click();
                    }
                });
            }
        }

        form.addEventListener("submit", async function (event) {
            event.preventDefault();

            if (ctx.submitInFlight) {
                return;
            }

            // Yaratma rejimində əvvəlcə təsdiq modalını göstər (redaktədə birbaşa saxla).
            if (form.getAttribute("data-editing") !== "1" && !createConfirmed) {
                showCreateConfirmOverlay();
                return;
            }
            createConfirmed = false;

            ctx.submitInFlight = true;
            var submitToken = ctx.modalLoadToken;
            var succeeded = false;

            var submitBtn = form.querySelector('button[type="submit"]');
            var submitOriginalHtml = submitBtn ? submitBtn.innerHTML : "";
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerHTML = ns.markup.getSavingMarkup(ctx);
            }

            try {
                var response = await fetch(form.getAttribute("action"), {
                    method: "POST",
                    body: new FormData(form),
                    headers: {
                        "X-Requested-With": "XMLHttpRequest"
                    }
                });

                var contentType = response.headers.get("content-type") || "";

                if (response.ok && contentType.indexOf("application/json") !== -1) {
                    var payload = await response.json();
                    if (payload.success) {
                        succeeded = true;
                        form.dataset.ewDirty = ""; // saxlanıldı — çıxışda soruşma
                        if (submitBtn) {
                            submitBtn.innerHTML = ns.markup.getSavedMarkup(ctx);
                        }
                        setTimeout(function () {
                            ctx.bsModal.hide();
                            window.location.reload();
                        }, 550);
                        return;
                    }
                }

                if (submitToken !== ctx.modalLoadToken) {
                    return;
                }

                if (contentType.indexOf("application/json") !== -1) {
                    var jsonPayload = await response.json();
                    if (jsonPayload.html) {
                        ctx.modalBody.innerHTML = jsonPayload.html;
                        bindModalForm(ctx);
                        var reform = ctx.modalBody.querySelector("#createExamModalForm");
                        if (reform) {
                            reform.dataset.ewDirty = "1"; // istifadəçi dəyişikliyi var
                        }
                        return;
                    }
                }

                var html = await response.text();
                if (submitToken !== ctx.modalLoadToken) {
                    return;
                }
                ctx.modalBody.innerHTML = html || ns.markup.getErrorMarkup(ctx);
                bindModalForm(ctx);
            } catch (error) {
                if (submitToken !== ctx.modalLoadToken) {
                    return;
                }
                ctx.modalBody.innerHTML = ns.markup.getErrorMarkup(ctx);
            } finally {
                ctx.submitInFlight = false;
                if (submitBtn && !succeeded) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = submitOriginalHtml;
                }
            }
        });

        // Dirty tracking — çıxışda yadda saxlanmamış dəyişiklik xəbərdarlığı.
        // Sintetik init hadisələri artıq keçib (bu listener ən sonda bağlanır).
        var markDirty = function () {
            form.dataset.ewDirty = "1";
        };
        form.addEventListener("input", markDirty);
        form.addEventListener("change", markDirty);
    }

    async function openExamModal(ctx, rawUrl, mode) {
        if (!rawUrl) {
            return;
        }

        ns.markup.applyModalMode(ctx, mode);
        ctx.modalBody.innerHTML = ns.markup.getLoadingMarkup(ctx);
        ctx.modalLoadToken += 1;
        var loadToken = ctx.modalLoadToken;
        ctx.modalElement.dataset.examModalLoading = "1";
        ctx.bsModal.show();

        var modalUrl = ns.markup.buildModalUrl(rawUrl);

        try {
            var response = await fetch(modalUrl, {
                headers: {
                    "X-Requested-With": "XMLHttpRequest"
                }
            });

            if (!response.ok) {
                throw new Error("request_failed");
            }

            var html = await response.text();
            if (loadToken !== ctx.modalLoadToken) {
                return;
            }
            ctx.modalBody.innerHTML = html;
            bindModalForm(ctx);
        } catch (error) {
            if (loadToken !== ctx.modalLoadToken) {
                return;
            }
            ctx.modalBody.innerHTML = ns.markup.getErrorMarkup(ctx);
        } finally {
            if (loadToken === ctx.modalLoadToken) {
                ctx.modalElement.dataset.examModalLoading = "0";
            }
        }
    }

    ns.form = {
        bindModalForm: bindModalForm,
        openExamModal: openExamModal
    };
})(window.EMSExamCreateEditModal = window.EMSExamCreateEditModal || {}, window);
