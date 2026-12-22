/*
 * publish_notification_person.js
 * Source: apps/accounts/templates/accounts/profile/sections/_publish_notification.html
 *
 * «Bildiriş göndər» → «Bir nəfərə» rejimi və «Xəbərdarlıq kimi göndər» işarəsi (sahib 2026-12-22:
 * «tək tələbəyə xəbərdarlıq bildirişi göndərə bilmirəm»).
 *
 *   • rejim radio-ları (`notif_mode`: groups / person) uyğun paneli göstərir, digərini gizlədir;
 *   • şəxs seçimi layihənin seçim komponentidir (`data-bootstrap-select` + `data-live-search-url`) —
 *     axtarış serverdədir və yalnız aktorun bildiriş göndərə biləcəyi şəxsləri qaytarır;
 *   • `window.EMSPublishNotifPerson.state(root)` — əsas modul (publish_notification.js) alıcı vəziyyətini
 *     buradan oxuyur; dəyişəndə `window.EMSPublishNotif.sync(root)` çağırılır;
 *   • «Xəbərdarlıq» işarəsi önizləmədəki ikonu xəbərdarlıq ikonuna çevirir.
 *
 * AJAX-safe: hadisələr `EMSDelegate.on` ilə bir dəfə; ilkin vəziyyət `EMSReady` ilə hər bölmə yüklənməsində.
 */
(function (window, document) {
    "use strict";

    var ROOT_SEL = "[data-pn-root]";

    function rootOf(el) {
        return el && typeof el.closest === "function" ? el.closest(ROOT_SEL) : null;
    }

    function mode(root) {
        var checked = root ? root.querySelector('input[name="notif_mode"]:checked') : null;
        return checked ? checked.value : "groups";
    }

    function state(root) {
        if (mode(root) !== "person") {
            return null;
        }
        var select = document.getElementById("pnPerson");
        var option = select && select.value ? select.options[select.selectedIndex] : null;
        return {
            selected: option ? [{ value: select.value, label: option.textContent.trim(), id: "pnPerson" }] : []
        };
    }

    function sync(root) {
        if (root && window.EMSPublishNotif) {
            window.EMSPublishNotif.sync(root);
        }
    }

    function applyMode(root) {
        var current = mode(root);
        root.querySelectorAll("[data-pn-mode-panel]").forEach(function (panel) {
            panel.hidden = panel.getAttribute("data-pn-mode-panel") !== current;
        });
    }

    function applyWarning() {
        var checkbox = document.getElementById("notifWarning");
        var holder = document.getElementById("pnPreviewIcon");
        if (!holder) {
            return;
        }
        var on = !!(checkbox && checkbox.checked);
        holder.classList.toggle("is-warning", on);
        var icon = holder.querySelector("i");
        if (icon) {
            icon.className = "fas " + (on ? "fa-triangle-exclamation" : "fa-gear");
        }
    }

    window.EMSPublishNotifPerson = { state: state, mode: mode };

    if (!window.EMSReady || !window.EMSDelegate) {
        return;
    }

    window.EMSReady.once("ems-pn-person", function () {
        var D = window.EMSDelegate;
        D.on("change", 'input[name="notif_mode"]', function (event, input) {
            var root = rootOf(input);
            if (!root) {
                return;
            }
            applyMode(root);
            sync(root);
        });
        D.on("change", "#pnPerson", function (event, select) {
            sync(rootOf(select));
        });
        D.on("change", "#notifWarning", function () {
            applyWarning();
        });
        D.on("reset", "#pnForm", function (event, form) {
            var root = rootOf(form);
            if (!root) {
                return;
            }
            // Brauzer dəyərləri hadisədən SONRA qaytarır → növbəti tick-də tətbiq et.
            window.setTimeout(function () {
                var select = document.getElementById("pnPerson");
                if (select && window.EMSBootstrapSelect && window.EMSBootstrapSelect.refresh) {
                    window.EMSBootstrapSelect.refresh(select);
                }
                applyMode(root);
                applyWarning();
                sync(root);
            }, 0);
        });
    });

    window.EMSReady(function () {
        var root = document.querySelector(ROOT_SEL);
        if (!root) {
            return;
        }
        applyMode(root);
        applyWarning();
        sync(root);
    });
})(window, document);
