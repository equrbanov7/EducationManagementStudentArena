/* RİM mərkəzi — sorğular və əməliyyat axınları (axtarış, detal, təsdiq, parol). */
(function (window, document) {
    "use strict";

    var ns = (window.EMSRimCenter = window.EMSRimCenter || {});
    var actions = (ns.actions = {});

    /** Səbəb MƏCBURİ olan (dağıdıcı) əməliyyatlar. */
    // QA 2026-09-05 (P2-15): parol sıfırlaması da audit izinə səbəb yazır.
    var REASON_REQUIRED = { block: true, soft_delete: true, set_password: true, reset_two_step: true };

    function http() {
        return window.EMSCore && window.EMSCore.fetchJSON;
    }

    /* ── Axtarış ────────────────────────────────────────────────────────── */

    actions.search = function search(opts) {
        var cfg = ns.config();
        var fetchJSON = http();
        if (!cfg || !fetchJSON) {
            return;
        }
        var query = ns.state.query;
        // Yazdıqca axtarış (2026-10-14): köhnə nəticə yerində sakitcə solur + «Axtarılır…»
        // — siyahı spinner-ə çevrilmir (yanıb-sönmə yoxdur).
        var quiet = opts && opts.quiet;
        var results = document.querySelector("[data-rim-results]");
        var SI = window.EMSSearchInput;
        function settle() {
            if (quiet && token === ns.state.requestToken) {
                if (results) { results.classList.remove("ems-search-pending"); }
                if (SI) { SI.busy(opts.input, false); }
            }
        }
        // Sahib 2026-10-11: «ilk daxil olanda boş görünməsin» — boş sorğu da çəkilir (server
        // səhifələyir, defolt «ən yeni hesablar»). Tab sayları yalnız 1-ci səhifədə istənir.
        if (quiet && results && results.children.length) {
            results.classList.add("ems-search-pending");
            if (SI) { SI.busy(opts.input, true); }
        } else {
            quiet = false;
            ns.render.state("loading", "fa-spinner fa-spin");
        }
        var token = (ns.state.requestToken = (ns.state.requestToken || 0) + 1);
        var params = [
            "q=" + encodeURIComponent(query),
            "status=" + encodeURIComponent(ns.state.status),
            "page=" + encodeURIComponent(ns.state.page),
            "kind=" + encodeURIComponent(ns.state.kind || ""),
            "flag=" + encodeURIComponent(ns.state.flag || ""),
            "sort=" + encodeURIComponent(ns.state.sort || "")
        ];
        if (ns.state.page === 1) {
            params.push("counts=1");
        }
        var url = cfg.searchUrl + "?" + params.join("&");

        fetchJSON(url)
            .then(function (payload) {
                // Gec gələn köhnə cavab (sürətli yazı) yenisini əvəz etməsin.
                if (token !== ns.state.requestToken) {
                    return;
                }
                settle();
                ns.render.list(payload);
                ns.render.pager(payload);
                if (payload && payload.counts) {
                    ns.render.counts(payload.counts);
                }
            })
            .catch(function (err) {
                if (token !== ns.state.requestToken) {
                    return; // köhnə sorğunun xətası yeni nəticəni silməsin
                }
                settle();
                var container = document.querySelector("[data-rim-results]");
                if (container) {
                    container.innerHTML =
                        '<div class="rim-state"><i class="fas fa-circle-exclamation"></i> ' +
                        ns.escape(ns.errorMessage(err)) +
                        "</div>";
                }
                ns.render.pager(null);
            });
    };

    /* ── Detal ──────────────────────────────────────────────────────────── */

    actions.openDetail = function openDetail(userId) {
        var fetchJSON = http();
        var url = ns.detailUrl(userId);
        if (!fetchJSON || !url) {
            return;
        }
        fetchJSON(url)
            .then(function (payload) {
                ns.state.selectedUser = payload.user;
                ns.render.detail(payload.user);
                ns.modals.open("[data-rim-detail-modal]");
            })
            .catch(function (err) {
                window.alert(ns.errorMessage(err));
            });
    };

    /* ── Təsdiq tələb edən əməliyyatlar ─────────────────────────────────── */

    var CONFIRM_TEXT_KEYS = {
        set_password: "confirm_set_password",
        block: "confirm_block",
        unblock: "confirm_unblock",
        soft_delete: "confirm_soft_delete",
        restore: "confirm_restore",
        // Sahib 2026-11-04: müəllim / əməkdaş arxivi (səbəb istəyə bağlı — «keep it light»).
        archive_staff: "confirm_archive_staff",
        unarchive_staff: "confirm_unarchive_staff",
        reset_two_step: "confirm_reset_two_step"
    };

    var CONFIRM_TITLE_KEYS = {
        set_password: "set_password",
        block: "block",
        unblock: "unblock",
        soft_delete: "soft_delete",
        restore: "restore",
        archive_staff: "archive_staff",
        unarchive_staff: "unarchive_staff",
        reset_two_step: "reset_two_step"
    };

    /** Təsdiq pəncərəsində «nə dəyişəcək» siyahısı (arxivdə deaktiv / bərpa olunacaq rollar). */
    function confirmList(action, user) {
        var archive = user.staff_archive || {};
        if ((action === "archive_staff" || action === "unarchive_staff") && archive.roles && archive.roles.length) {
            return { title: ns.t(action === "archive_staff" ? "roles_to_archive" : "roles_to_restore"), items: archive.roles };
        }
        return null;
    }

    function toast(message, level) {
        if (message && window.EMSToast && window.EMSToast.show) {
            window.EMSToast.show(message, level || "success");
        }
    }
    actions.toast = toast;

    actions.requestConfirm = function requestConfirm(action) {
        if (!ns.state.selectedUser) {
            return;
        }
        ns.state.pendingAction = action;

        var titleEl = document.querySelector("[data-rim-confirm-title]");
        var textEl = document.querySelector("[data-rim-confirm-text]");
        var reasonEl = document.querySelector("[data-rim-confirm-reason]");
        var errorEl = document.querySelector("[data-rim-confirm-error]");

        if (titleEl) {
            titleEl.textContent = ns.t(CONFIRM_TITLE_KEYS[action] || action);
        }
        if (textEl) {
            textEl.textContent = ns.t(CONFIRM_TEXT_KEYS[action] || "");
        }
        if (reasonEl) {
            reasonEl.value = "";
        }
        var reasonLabel = document.querySelector("[data-rim-confirm-reason-label]");
        if (reasonLabel) {
            reasonLabel.textContent = ns.t(REASON_REQUIRED[action] ? "reason" : "reason_optional");
        }
        var listEl = document.querySelector("[data-rim-confirm-list]");
        if (listEl) {
            var list = confirmList(action, ns.state.selectedUser);
            listEl.textContent = "";
            listEl.hidden = !list;
            if (list) {
                var head = document.createElement("p");
                head.className = "rim-confirm-list__title";
                head.textContent = list.title;
                var ul = document.createElement("ul");
                list.items.forEach(function (text) {
                    var li = document.createElement("li");
                    li.textContent = text;
                    ul.appendChild(li);
                });
                listEl.appendChild(head);
                listEl.appendChild(ul);
            }
        }
        var submit = document.querySelector("[data-rim-confirm-submit]");
        if (submit) {
            var calm = action === "unblock" || action === "restore" || action === "unarchive_staff";
            submit.classList.toggle("rim-btn--danger", !calm);
            submit.classList.toggle("rim-btn--primary", calm);
        }
        if (errorEl) {
            errorEl.hidden = true;
            errorEl.textContent = "";
        }
        ns.modals.open("[data-rim-confirm-modal]");
    };

    actions.submitConfirm = function submitConfirm() {
        var cfg = ns.config();
        var fetchJSON = http();
        var action = ns.state.pendingAction;
        var user = ns.state.selectedUser;
        if (!cfg || !fetchJSON || !action || !user) {
            return;
        }

        var reasonEl = document.querySelector("[data-rim-confirm-reason]");
        var errorEl = document.querySelector("[data-rim-confirm-error]");
        var reason = reasonEl ? reasonEl.value.trim() : "";

        // Klient-tərəf yoxlama YALNIZ UX üçündür — serverdə eyni qayda tətbiq olunur.
        if (REASON_REQUIRED[action] && reason.length < cfg.minReasonLength) {
            if (errorEl) {
                errorEl.textContent = ns.t("reason_required");
                errorEl.hidden = false;
            }
            return;
        }

        var submitBtn = document.querySelector("[data-rim-confirm-submit]");
        if (submitBtn) {
            submitBtn.disabled = true;
        }

        fetchJSON(cfg.actionUrl, {
            method: "POST",
            data: { action: action, user_id: user.id, reason: reason }
        })
            .then(function (payload) {
                ns.modals.close("[data-rim-confirm-modal]");
                ns.state.selectedUser = payload.user;
                ns.render.detail(payload.user);

                if (action === "set_password" && payload.password) {
                    // Parol YALNIZ BURADA görünür — heç yerdə saxlanılmır.
                    ns.modals.showPassword(payload.password);
                }
                if (payload.restore_notices && payload.restore_notices.length) {
                    // Bərpa natamam ola bilər — «sakit uğur» qadağandır.
                    ns.modals.showNotices(payload.restore_notices);
                }
                if (action !== "set_password") {
                    toast(payload.message);
                }
                actions.search();
            })
            .catch(function (err) {
                if (errorEl) {
                    errorEl.textContent = ns.errorMessage(err);
                    errorEl.hidden = false;
                }
            })
            .then(function () {
                if (submitBtn) {
                    submitBtn.disabled = false;
                }
            });
    };

    /* ── Şəxsi məlumat redaktəsi ────────────────────────────────────────── */

    /** Server xəta kodu → sahə (inline xəta həmin sahənin altında görünür). */
    var ERROR_FIELDS = {
        invalid_email: "email",
        email_taken: "email",
        invalid_fin: "fin",
        fin_taken: "fin",
        invalid_username: "username",
        username_taken: "username",
        invalid_phone: "phone",
        name_inappropriate: "first_name"
    };

    function fieldError(name, message) {
        var box = document.querySelector('[data-rim-field-error="' + name + '"]');
        var input = document.querySelector('[data-rim-edit-field="' + name + '"]');
        if (box) {
            box.textContent = message || "";
            box.hidden = !message;
        }
        if (input) {
            if (message) {
                input.setAttribute("aria-invalid", "true");
            } else {
                input.removeAttribute("aria-invalid");
            }
        }
    }

    /** Klient yoxlaması (UX) — server eyni qaydaları təkrar yoxlayır. */
    actions.validateField = function validateField(input) {
        var name = input.dataset.rimEditField;
        var value = (input.value || "").trim();
        var message = "";
        if (value === (input.getAttribute("data-initial") || "").trim()) {
            fieldError(name, ""); // dəyişməyən (köhnə) dəyər yoxlanmır — server onu onsuz da toxunmur
            return true;
        }
        if (name === "username") {
            if (value.length < 3 || /\s/.test(value)) {
                message = ns.t("err_username");
            }
        } else if (name === "email") {
            if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                message = ns.t("err_email");
            }
        } else if (name === "fin") {
            if (value && !/^[A-Za-z0-9]{7}$/.test(value)) {
                message = ns.t("err_fin");
            }
        }
        fieldError(name, message);
        return !message;
    };

    /** Forma dəyişibmi — «Yadda saxla» yalnız dəyişiklik olanda aktivdir. */
    actions.syncEditState = function syncEditState() {
        var inputs = document.querySelectorAll("[data-rim-edit-form] [data-rim-edit-field]");
        var dirty = false;
        Array.prototype.forEach.call(inputs, function (input) {
            if ((input.value || "") !== (input.getAttribute("data-initial") || "")) {
                dirty = true;
            }
        });
        var saveBtn = document.querySelector("[data-rim-edit-save]");
        var hint = document.querySelector("[data-rim-edit-dirty]");
        if (saveBtn) {
            saveBtn.disabled = !dirty;
        }
        if (hint) {
            hint.hidden = !dirty;
        }
    };

    actions.saveEdit = function saveEdit() {
        var cfg = ns.config();
        var fetchJSON = http();
        var user = ns.state.selectedUser;
        if (!cfg || !fetchJSON || !user) {
            return;
        }

        var payload = { action: "edit", user_id: user.id, reason: "" };
        var valid = true;
        var inputs = document.querySelectorAll("[data-rim-edit-form] [data-rim-edit-field]");
        Array.prototype.forEach.call(inputs, function (input) {
            payload[input.dataset.rimEditField] = input.value;
            if (!actions.validateField(input)) {
                valid = false;
            }
        });
        var errorEl = document.querySelector("[data-rim-edit-error]");
        if (errorEl) {
            errorEl.hidden = true;
        }
        if (!valid) {
            return;
        }
        var saveBtn = document.querySelector("[data-rim-edit-save]");
        if (saveBtn) {
            saveBtn.disabled = true;
        }

        fetchJSON(cfg.actionUrl, { method: "POST", data: payload })
            .then(function (response) {
                ns.state.selectedUser = response.user;
                ns.render.detail(response.user);
                toast(response.message, response.changed_fields && response.changed_fields.length ? "success" : "info");
                actions.search();
            })
            .catch(function (err) {
                var code = err && err.payload && err.payload.error;
                var field = ERROR_FIELDS[code];
                // Sahib 2026-12-02: FİN başqa hesabdadır → sahibin kartı + «FİN-i bu hesaba köçür» (`fin_move.js`).
                if (code === "fin_taken" && err.payload.holder && ns.finMove) {
                    ns.finMove.showHolder(err.payload.holder, payload.fin);
                }
                if (field && document.querySelector('[data-rim-field-error="' + field + '"]')) {
                    fieldError(field, ns.errorMessage(err));
                } else {
                    var freshError = document.querySelector("[data-rim-edit-error]");
                    if (freshError) {
                        freshError.textContent = ns.errorMessage(err);
                        freshError.hidden = false;
                    }
                }
                actions.syncEditState();
            });
    };

    /** Bir sahəlik / bir bloklu əməl (vəzifə, bölmə, məzun) — ortaq POST + kartın yenilənməsi + toast. */
    actions.post = function post(data, opts) {
        var cfg = ns.config();
        var fetchJSON = http();
        var user = ns.state.selectedUser;
        if (!cfg || !fetchJSON || !user) {
            return Promise.reject(new Error("rim_not_ready"));
        }
        data.user_id = user.id;
        return fetchJSON(cfg.actionUrl, { method: "POST", data: data }).then(function (response) {
            ns.state.selectedUser = response.user;
            if (!(opts && opts.keepClosed)) {
                ns.render.detail(response.user);
            }
            toast(response.message);
            if (response.restore_notices && response.restore_notices.length) {
                ns.modals.showNotices(response.restore_notices);
            }
            actions.search();
            return response;
        });
    };
})(window, document);
