/* Jurnal xanasının DOM vəziyyəti — saf köməkçilər (journal_grid_autosave.js-dən ƏVVƏL yüklənir, 2026-12-23 bölgüsü).

   «GÖRDÜYÜM DƏYƏR» (2026-12-02, apps/registrar/journal_mark_version.py): xananın gizli `orig__` sahəsi serverin son
   bildiyi dəyəri (`status|bal`) saxlayır; Midterm (2026-12-09) — `korig__<komponent>__<qeydiyyat>` = bal.
   CAVABI GƏLMƏYƏN GÖNDƏRİŞ (2026-12-08): `origsent__` / `korigsent__` — öz yazımız toqquşma sayılmasın. */
(function () {
    "use strict";

    var SENT_MAX = 5; // bir xanada yadda saxlanan cavabsız göndəriş sayı

    function cellOf(select) {
        return select.closest("td") || select.parentElement;
    }

    function origOf(select) {
        var cell = cellOf(select);
        return cell ? cell.querySelector("input[data-jd-orig]") : null;
    }

    function serverValue(select) {
        for (var i = 0; i < select.options.length; i += 1) {
            if (select.options[i].defaultSelected) return select.options[i].value;
        }
        return select.options.length ? select.options[0].value : "";
    }

    function key(select) {
        var orig = origOf(select);
        return orig ? orig.name.slice(orig.name.indexOf("__") + 2) : "";
    }

    // Seçim → gizli sahələr. Adətən journal_grid.js edir; o yüklənməyibsə xana BOŞ gedirdi («yadda saxlanıldı» yazılsa da).
    function sync(select) {
        if (!select.matches("select[data-jd-semselect]")) return;
        var cell = cellOf(select);
        var att = cell && cell.querySelector("input[data-jd-sem-att]");
        var score = cell && cell.querySelector("input[data-jd-sem-score]");
        if (!att || (att.value === "clear" && !select.value)) return;
        var plain = select.value === "" || select.value === "qb" || select.value === "ie";
        att.value = select.value === "" ? "" : select.value === "qb" ? "absent" : "present";
        if (score) score.value = plain ? "" : select.value;
    }

    // Xananın HAZIRKI dəyəri (`status|bal`; Midterm xanasında sadəcə bal).
    function value(select) {
        var cell = cellOf(select);
        if (!cell) return "";
        if (select.matches("select[data-jd-kscore]")) return select.value;
        var att = cell.querySelector("input[data-jd-sem-att]");
        var score = cell.querySelector("input[data-jd-sem-score]");
        var status = att ? att.value : "";
        return status ? status + "|" + (score ? score.value : "") : "";
    }

    // `status|bal` → seçimin dəyəri (Midterm: olduğu kimi).
    function selectValue(select, raw) {
        if (select.matches("select[data-jd-kscore]")) return String(raw || "");
        var bits = String(raw || "").split("|");
        return bits[0] === "absent" ? "qb" : bits[1] || (bits[0] === "present" ? "ie" : "");
    }

    function fields(select) {
        var out = {};
        var cell = cellOf(select);
        if (cell) {
            cell.querySelectorAll("input[name], select[name]").forEach(function (field) {
                out[field.name] = field.value;
            });
        }
        return out;
    }

    // MR-1169: `orig` serverə GÖNDƏRİLƏN dəyərə çəkilir, ekrandakına yox. «clear|» → bazada BOŞDUR (QA I/B2).
    function refreshOrig(select, sentValue) {
        var orig = origOf(select);
        if (!orig) return;
        var now = sentValue === undefined ? value(select) : sentValue;
        orig.value = String(now).indexOf("clear") === 0 ? "" : now;
    }

    function sentField(select, create) {
        var orig = origOf(select);
        if (!orig) return null;
        var cell = cellOf(select);
        var field = cell.querySelector("input[data-jd-origsent]");
        if (!field && create) {
            field = document.createElement("input");
            field.type = "hidden";
            field.name = orig.name.replace("orig__", "origsent__"); // orig__ → origsent__, korig__ → korigsent__
            field.setAttribute("data-jd-origsent", "");
            cell.appendChild(field);
        }
        return field;
    }

    function rememberSent(select, sentValue) {
        if (!sentValue) return;
        var field = sentField(select, true);
        if (!field) return;
        var list = field.value ? field.value.split(";") : [];
        if (list.indexOf(sentValue) < 0) list.push(sentValue);
        field.value = list.slice(-SENT_MAX).join(";");
    }

    function forgetSent(select) {
        var field = sentField(select, false);
        if (field) field.parentNode.removeChild(field);
    }

    // ── Vəziyyət mətni (`[data-jd-autosave-status]`) ──────────────────────
    // Vəziyyət zolağı (journal_savebar.js) sayları bu hadisədən yeniləyir.
    function notify(form) {
        form.dispatchEvent(new CustomEvent("jd:autosave-state", { bubbles: true }));
    }

    function message(form, name) {
        var el = form.querySelector("[data-jd-autosave-status]");
        return (el && el.getAttribute("data-msg-" + name)) || "";
    }

    function status(form, kind, text) {
        var el = form.querySelector("[data-jd-autosave-status]");
        var retry = form.querySelector("[data-jd-autosave-retry]");
        if (retry) retry.hidden = kind !== "error";
        if (!el) return;
        var msg = text || message(form, kind);
        if (kind === "saved") {
            var now = new Date();
            msg += " · " + ("0" + now.getHours()).slice(-2) + ":" + ("0" + now.getMinutes()).slice(-2);
        }
        el.textContent = msg;
        el.classList.toggle("is-saving", kind === "saving");
        el.classList.toggle("is-saved", kind === "saved");
        el.classList.toggle("is-warning", kind === "partial");
        el.classList.toggle("is-error", kind === "error" || kind === "retrying" || kind === "offline");
        notify(form);
    }

    window.EMSJournalCell = {
        status: status,
        message: message,
        notify: notify,
        cell: cellOf,
        orig: origOf,
        serverValue: serverValue,
        key: key,
        sync: sync,
        value: value,
        selectValue: selectValue,
        fields: fields,
        refreshOrig: refreshOrig,
        rememberSent: rememberSent,
        forgetSent: forgetSent,
    };
})();
