/* RİM mərkəzi — «FİN başqa hesabdadır» (sahib 2026-12-02: «FİN üzrə search edirəm, çıxmır — həll et»).
 *
 * 1) Axtarış: dəqiq FİN sorğusunda sahib üzvlükdən / statusdan asılı olmayaraq gəlir — sətirdə
 *    «FİN üzrə tapıldı · üzvlüyü yoxdur / silinib / arxiv» nişanı (`badge`).
 * 2) Redaktə: FİN yadda saxlananda 409 `fin_taken` cavabı sahibin qısa kartını gətirir (`showHolder`) —
 *    səbəb (≥ min simvol) + EMSConfirm təsdiqi ilə «FİN-i bu hesaba köçür» (`action=move_fin`).
 * 3) FİN üzrə açılan (üzvlüksüz) hesabın kartında izah qeydi (`cardNote`).
 *
 * Bütün server datası `ns.escape`-dən keçir. Qapı serverdədir (services/rim/fin_move.py); burada yalnız UX.
 * AJAX-safe: hadisələr `EMSDelegate` ilə bir dəfə bağlanır (`EMSReady.once`).
 */
(function (window, document) {
    "use strict";

    var ns = (window.EMSRimCenter = window.EMSRimCenter || {});
    var finMove = (ns.finMove = {});

    var FLAG_KEYS = {
        no_membership: "fin_flag_no_membership",
        deleted: "fin_flag_deleted",
        archived: "fin_flag_archived",
        blocked: "fin_flag_blocked"
    };
    var STATUS_KEYS = {
        active: "status_active",
        blocked: "status_blocked",
        deleted: "status_deleted",
        archived: "status_archived"
    };

    function esc(value) {
        return ns.escape(value);
    }

    function fmt(text, values) {
        return String(text || "").replace(/%\((\w+)\)s/g, function (match, key) {
            return Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match;
        });
    }

    /** Axtarış sətrinin nişanı (yalnız `fin_match` olan sətir). */
    finMove.badge = function badge(row) {
        if (!row || !row.fin_match) {
            return "";
        }
        var parts = [ns.t("fin_found")];
        (row.fin_match.flags || []).forEach(function (flag) {
            parts.push(ns.t(FLAG_KEYS[flag] || flag));
        });
        return '<span class="rim-fin-badge"><i class="fas fa-fingerprint" aria-hidden="true"></i> ' +
            esc(parts.join(" · ")) + "</span>";
    };

    /** FİN üzrə açılmış (idarə sahəsindən kənar) kartın izah qeydi. */
    finMove.cardNote = function cardNote(user) {
        if (!user || !user.fin_lookup) {
            return "";
        }
        return '<p class="rim-warning" data-rim-fin-lookup-note><i class="fas fa-fingerprint" aria-hidden="true"></i> ' +
            esc(ns.t("fin_lookup_note")) + "</p>";
    };

    function item(labelKey, value) {
        return '<div class="rim-detail-item"><span class="rim-detail-key">' + esc(ns.t(labelKey)) +
            '</span><span class="rim-detail-value">' + esc(value || "—") + "</span></div>";
    }

    function holderHtml(holder) {
        var head = '<p class="rim-fin-holder__title"><i class="fas fa-id-card-clip" aria-hidden="true"></i> ' +
            esc(ns.t("fin_holder_title")) + "</p>";
        if (!holder.visible) {
            return head + '<p class="rim-note">' + esc(holder.message) + "</p>";
        }
        var flags = (holder.flags || []).map(function (flag) {
            return ns.t(FLAG_KEYS[flag] || flag);
        });
        var html = head + '<div class="rim-detail-grid">' +
            item("full_name", holder.full_name) +
            item("username", holder.username) +
            item("fin_holder_id", "#" + holder.user_id) +
            item("fin_holder_status", ns.t(STATUS_KEYS[holder.status] || holder.status) +
                (flags.length ? " · " + flags.join(" · ") : "")) +
            item("roles", (holder.roles || []).join(", ") || ns.t("no_roles")) +
            item("fin_holder_org", holder.organization) +
            "</div>";
        if (!holder.can_move) {
            return html + '<p class="rim-warning"><i class="fas fa-link" aria-hidden="true"></i> ' + esc(holder.message) + "</p>";
        }
        var min = holder.min_reason || 10;
        return html +
            '<label class="rim-field-label rim-field-label--spaced" for="rim-fin-move-reason">' +
            esc(fmt(ns.t("fin_move_reason"), { min: min })) + "</label>" +
            '<textarea id="rim-fin-move-reason" class="rim-textarea" rows="2" maxlength="500" data-rim-fin-move-reason' +
            ' data-min="' + esc(min) + '" placeholder="' + esc(ns.t("fin_move_reason_placeholder")) + '"></textarea>' +
            '<p class="rim-error" data-rim-fin-move-error role="alert" hidden></p>' +
            '<div class="rim-sec__foot"><button type="button" class="rim-btn rim-btn--danger" data-rim-fin-move>' +
            '<i class="fas fa-right-left" aria-hidden="true"></i> ' + esc(ns.t("fin_move")) + "</button></div>";
    }

    /** 409 `fin_taken` → sahibin kartı redaktə formasının ALTINDA (FİN xanası dar qrid hücrəsindədir). */
    finMove.showHolder = function showHolder(holder, finValue) {
        var form = document.querySelector("[data-rim-edit-form]");
        if (!form || !holder) {
            return;
        }
        finMove.clear();
        var box = document.createElement("div");
        box.className = "rim-fin-holder";
        box.setAttribute("data-rim-fin-holder", "");
        box.setAttribute("data-fin", String(finValue || "").toUpperCase());
        box.setAttribute("data-holder-name", holder.full_name || holder.username || "");
        box.innerHTML = holderHtml(holder);
        form.parentNode.insertBefore(box, form.nextSibling);
    };

    finMove.clear = function clear() {
        var box = document.querySelector("[data-rim-fin-holder]");
        if (box && box.parentNode) {
            box.parentNode.removeChild(box);
        }
    };

    function showError(el, message) {
        if (el) {
            el.textContent = message || "";
            el.hidden = !message;
        }
    }

    function submit(button) {
        var box = button.closest("[data-rim-fin-holder]");
        var user = ns.state.selectedUser;
        if (!box || !user) {
            return;
        }
        var reasonEl = box.querySelector("[data-rim-fin-move-reason]");
        var errorEl = box.querySelector("[data-rim-fin-move-error]");
        var reason = reasonEl ? reasonEl.value.trim() : "";
        var min = parseInt(reasonEl && reasonEl.getAttribute("data-min"), 10) || 10;
        if (reason.length < min) {
            showError(errorEl, fmt(ns.t("fin_reason_short"), { min: min }));
            return;
        }
        if (!window.EMSConfirm || typeof window.EMSConfirm.open !== "function") {
            showError(errorEl, ns.t("error"));
            return;
        }
        showError(errorEl, "");
        var fin = box.getAttribute("data-fin") || "";
        // RİM modalı (z-index 1080) Bootstrap dialoqunun üstündədir — təsdiq onun ÜSTÜNDƏ açılsın (CSS: _part5_fin.css).
        document.body.classList.add("rim-fin-confirming");
        window.EMSConfirm.open({
            title: ns.t("fin_move_title"),
            body: fmt(ns.t("fin_move_confirm"), {
                fin: fin,
                from: box.getAttribute("data-holder-name") || "",
                to: user.full_name || user.username
            }),
            confirmLabel: ns.t("fin_move"),
            danger: true
        }).then(function (ok) {
            document.body.classList.remove("rim-fin-confirming");
            if (!ok) {
                return;
            }
            button.disabled = true;
            ns.actions.post({ action: "move_fin", fin: fin, reason: reason }).catch(function (err) {
                showError(errorEl, ns.errorMessage(err));
                button.disabled = false;
            });
        });
    }

    if (!window.EMSReady || !window.EMSDelegate) {
        return;
    }

    window.EMSReady.once("rim-center-fin-move", function () {
        var D = window.EMSDelegate;
        D.on("click", "[data-rim-fin-move]", function (event, button) {
            event.preventDefault();
            submit(button);
        });
        // FİN xanası dəyişəndə köhnə sahib kartı artıq aid deyil.
        D.on("input", '[data-rim-edit-field="fin"]', function () {
            finMove.clear();
        });
    });
})(window, document);
