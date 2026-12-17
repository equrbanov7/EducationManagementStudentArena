/* ═══════════════════════════════════════════════════════════════════════════
   İmtahan balı — düzəliş pəncərəsi bağlananda YAZILMAMIŞ dəyişiklik (QA 2026-12-09).
   ───────────────────────────────────────────────────────────────────────────
   Oflayn ikən (və ya «Təsdiq et» gec basılanda) sətrin pəncərəsi bağlanırdı: sətir «Yekun» olurdu, dəyişiklik
   SƏSSİZ itirdi («Dəyişdirilmiş bal yoxdur»). İndi formanın üstündə qalıcı xəbərdarlıq çıxır — kim, köhnə → yeni
   bal və yol (apellyasiya / RİM təqdimatı rejimi, sənədlə). Siyahını `exam_score_entry_draft.js` saxlayır
   (qaralamaya da yazılır — tab bağlanıb açılanda da görünür); bu modul yalnız hesablayır və göstərir.
   QA 2026-12-18: bağlanan sətrin S-xanaları / balı bazadakı dəyərə qaytarılır (`revert`) — əvvəl «Yekun» sətirdə
   S1=25 qalırdı, cəm isə köhnə 10 idi (bazada olmayan dəyər bağlı xanada «yazılmış» kimi görünürdü).
   API: `window.EMSExamScoreEntryWindow = { rowScore, rowDirty, revert, warn }`. CSP: inline yoxdur.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (window, document) {
    "use strict";

    function api() {
        return window.EMSExamScoreEntry || null;
    }

    /* Sətrin balı (sual cəmi və ya bal xanası) — `initial` true: bazadakı (render olunmuş) dəyər. */
    function rowScore(row, initial, item) {
        var selects = Array.prototype.slice.call(row.querySelectorAll("[data-ese-q]"));
        var values = item ? item.q || [] : selects.map(function (select) {
            return initial ? select.getAttribute("data-initial") || "" : select.value || "";
        });
        var filled = values.filter(function (value) {
            return String(value) !== "";
        });
        if (filled.length) {
            return String(filled.reduce(function (sum, value) {
                return sum + Number(value);
            }, 0));
        }
        var score = api() ? api().scoreInput(row) : null;
        if (item) {
            return String(item.score || "");
        }
        return score ? (initial ? score.getAttribute("data-initial") || "" : score.value || "") : "";
    }

    function rowDirty(row) {
        var changed = Array.prototype.some.call(row.querySelectorAll("[data-ese-q]"), function (select) {
            return !select.disabled && (select.value || "") !== (select.getAttribute("data-initial") || "");
        });
        var score = api() ? api().scoreInput(row) : null;
        return changed || (!!score && !score.disabled && !score.readOnly && (score.value || "") !== (score.getAttribute("data-initial") || ""));
    }

    /* Sətrin S-xanaları + bal sahəsi bazadakı (render olunmuş) dəyərə; toggle etiketi də (komponent varsa sync). */
    function revert(row) {
        row.querySelectorAll("[data-ese-q]").forEach(function (select) {
            var initial = select.getAttribute("data-initial") || "";
            if ((select.value || "") === initial) {
                return;
            }
            select.value = initial;
            if (api()) {
                api().syncPlaceholderToggle(select);
            }
            if (window.EMSBootstrapSelect && select.dataset.bootstrapSelectReady === "true") {
                window.EMSBootstrapSelect.sync(select);
            }
        });
        var score = api() ? api().scoreInput(row) : null;
        if (score) {
            score.value = score.getAttribute("data-initial") || "";
        }
    }

    /* `known` — {enrollment: {name, old, value}}; mətnlər `#eseI18n`-dən (çağıran verir). */
    function warn(host, known, title, hint) {
        var form = host.querySelector("[data-ese-form]");
        var bar = host.querySelector("[data-ese-window-lost]");
        if (!bar) {
            bar = document.createElement("div");
            bar.className = "ems-msg ems-msg--warning ese-draftbar";
            bar.setAttribute("data-ese-window-lost", "");
            bar.setAttribute("role", "alert");
            if (form && form.parentNode) {
                form.parentNode.insertBefore(bar, form);
            } else {
                host.appendChild(bar);
            }
        }
        var list = Object.keys(known).map(function (id) {
            var item = known[id];
            return item.name + ": " + (item.old || "—") + " → " + (item.value || "—");
        });
        bar.textContent = title + " " + list.join("; ") + ". " + hint;
    }

    window.EMSExamScoreEntryWindow = { rowScore: rowScore, rowDirty: rowDirty, revert: revert, warn: warn };
})(window, document);
