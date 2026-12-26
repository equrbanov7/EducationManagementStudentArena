/* Jurnal xanasının DOM vəziyyəti — saf köməkçilər (journal_grid_autosave.js-dən ƏVVƏL yüklənir, 2026-12-23 bölgüsü).

   «GÖRDÜYÜM DƏYƏR» (2026-12-02, apps/registrar/journal_mark_version.py): xananın gizli `orig__` sahəsi serverin son
   bildiyi dəyəri (`status|bal`) saxlayır; Midterm (2026-12-09) — `korig__<komponent>__<qeydiyyat>` = bal.
   GÖRDÜYÜM AN (2026-12-24): `seen__` — bu dəyərin serverdən alındığı an, SERVER saatı ilə (səhifədə `data-jd-seen`, yazıdan
   sonra cavabın `server_now_ms`-i). Xana ondan sonra başqa cihazda yazılıbsa server toqquşma sayır; kompüterin saatı rol oynamır.
   CAVABI GƏLMƏYƏN GÖNDƏRİŞ (2026-12-08): `origsent__` / `korigsent__` — öz yazımız toqquşma sayılmasın. */
(function () {
    "use strict";

    var EMPTY = "-";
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

    // Seyfdəki dəyər: boşaldılmış xana da qeyddir (`-`; «Data bərpası»nda `clear|`).
    function stamp(select) {
        return value(select) || EMPTY;
    }

    // `status|bal` → seçimin dəyəri (Midterm: olduğu kimi).
    function selectValue(select, raw) {
        if (raw === EMPTY) return "";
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
        var orig = origOf(select);
        var at = orig && seen(orig);
        if (at) out[seenName(orig)] = at;
        var hand = orig && orig.getAttribute("data-picked");
        if (hand) out[pickedName(orig)] = hand;
        return out;
    }

    // SEÇİLMƏ ANI (sahib 2026-12-25): xananı müəllim ÖZ əli ilə (klik / klaviatura) seçib — server saatı ilə. Toplu
    // doldurma, qaralama bərpası və proqramın qaytardığı dəyər seçim deyil. Server bu anla müəllimin ÖZ əvvəlki
    // qeydindən sonra yazdığını toqquşma saymır (journal_mark_version.later_pick).
    function pickedName(orig) {
        return orig.name.replace("orig__", "picked__");
    }

    function picked(select, at) {
        var orig = origOf(select);
        if (!orig) return;
        if (at) orig.setAttribute("data-picked", String(at));
        else orig.removeAttribute("data-picked");
    }

    function pickedAs(select, saved) {
        var orig = origOf(select);
        if (orig) picked(select, (saved || {})[pickedName(orig)]);
    }

    function seenName(orig) {
        return orig.name.replace("orig__", "seen__"); // orig__ → seen__, korig__ → kseen__
    }

    function seen(orig) {
        if (orig.hasAttribute("data-seen")) return orig.getAttribute("data-seen"); // boş — an məlum deyil (köhnə qeyd)
        var form = orig.closest("form");
        return (form && form.getAttribute("data-jd-seen")) || "";
    }

    // Xananın dəyəri serverdən bu anda alınıb; `at` boşdursa an məlum deyil (server yaş qaydasını işlədir).
    function sawAt(select, at) {
        var orig = origOf(select);
        if (orig) orig.setAttribute("data-seen", at ? String(at) : "");
    }

    // Seyfdəki qeyd xananı NƏ VAXT görüb: ekrana qaytarılanda yeni səhifənin anı ilə əvəz olunmasın.
    function sawAs(select, saved) {
        var orig = origOf(select);
        if (orig) sawAt(select, (saved || {})[seenName(orig)]);
    }

    // MR-1169: `orig` serverə GÖNDƏRİLƏN dəyərə çəkilir, ekrandakına yox. «clear|» → bazada BOŞDUR (QA I/B2).
    function refreshOrig(select, sentValue, at) {
        var orig = origOf(select);
        if (!orig) return;
        var now = sentValue === undefined ? value(select) : sentValue;
        orig.value = String(now).indexOf("clear") === 0 ? "" : now;
        if (value(select) === now) picked(select, ""); // yazıldı — seçim anı artıq lazım deyil
        sawAt(select, at);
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

    // Midterm xanasında BOŞ göndəriş də yazıdır (server balı SİLİR) — `-` kimi yadda qalır (2026-12-25): cavabı itəndən
    // sonra yazılan bal toqquşma sayılırdı, əvvəlki bala qayıdış isə heç getmirdi. Dərs xanasında boş dəyər yazılmır.
    function rememberSent(select, sentValue) {
        if (!sentValue && select.matches("select[data-jd-kscore]")) sentValue = EMPTY;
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

    // Cavabı itən göndəriş indiki dəyərdən fərqlidir: bazada O ola bilər — «əvvəlki dəyərə qaytardım» da GÖNDƏRİLİR.
    function unanswered(select) {
        var field = sentField(select, false);
        var now = value(select);
        return !!field && field.value.split(";").some(function (item) {
            return item && (item === EMPTY ? "" : item) !== now;
        });
    }

    // QA 2026-12-19 (I/B3): toqquşan xana bazadakı dəyərə qayıdır (`conflict_values`), narıncı işarə qalır. Sorğu
    // uçuşdaykən xana yenidən dəyişibsə və ya dəyər gəlməyibsə (kollokvium) — yalnız işarələnir.
    function markConflict(select, values, sentValue) {
        var cell = cellOf(select);
        if (cell) cell.classList.add("jd-cell--conflict");
        var id = key(select);
        if (!values || !Object.prototype.hasOwnProperty.call(values, id) || select.value !== sentValue) return false;
        var api = window.EMSJournalCellLock;
        if (api && typeof api.revert === "function") api.revert(select, String(values[id] || ""));
        return true;
    }

    // Sahib 2026-12-18: yazılmış xananın serverdəki YENİ kilid anı (`cell_locks`) xanaya yazılır (q/b 15 dəq. sonra ekranda
    // da bağlansın); kilidi keçən RİM-in «Data bərpası» rejimində yox.
    function applyLocks(form, sentValues, refusedKeys, conflicts, locks, serverNowMs) {
        var api = window.EMSJournalCellLock;
        if (!api) return;
        if (serverNowMs && typeof api.syncClock === "function") api.syncClock(form, serverNowMs);
        if (!locks || typeof locks !== "object" || typeof api.update !== "function") return;
        if (form.hasAttribute("data-jd-full-edit-override")) return;
        sentValues.forEach(function (pair) {
            var id = key(pair[0]);
            if (refusedKeys[id] || conflicts[id] || !Object.prototype.hasOwnProperty.call(locks, id)) return;
            api.update(pair[0], locks[id]);
        });
        if (typeof api.arm === "function") api.arm();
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

    // Göndəriləcək heç nə qalmayıb (dəyişib dərhal geri qaytarılıb) — «Yadda saxlanılır…» yazısı ilişib qalmasın.
    function rest(form) {
        var el = form.querySelector("[data-jd-autosave-status]");
        if (el && el.classList.contains("is-saving")) status(form, "idle");
        else notify(form);
    }

    window.EMSJournalCell = {
        rest: rest,
        stamp: stamp,
        unanswered: unanswered,
        markConflict: markConflict,
        applyLocks: applyLocks,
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
        sawAt: sawAt,
        sawAs: sawAs,
        picked: picked,
        pickedAs: pickedAs,
        rememberSent: rememberSent,
        forgetSent: forgetSent,
    };
})();
