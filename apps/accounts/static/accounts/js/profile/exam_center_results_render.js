/* =========================================================================
   «Yekun imtahan nəticələri» — göstərmə (2026-12-09-da exam_center_results.js-dən ayrılıb, modul ölçüsü):
   KPI kartları + hərf bölgüsü, ÜMG reytinqi, cədvəl sətri, sıralama başlıqları, qrupun bal vərəqi linkləri (xanalar — exam_center_results_cells.js).
   Əsas skriptdən ƏVVƏL yüklənir: `window.EMSFinalResultsRender`. Yalnız DOM qurur — hadisə bağlamır.
   ========================================================================= */
(function (window, document) {
    "use strict";

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) {
            node.className = cls;
        }
        if (text !== undefined && text !== null) {
            node.textContent = String(text);
        }
        return node;
    }

    function fmt(value) {
        if (value === null || value === undefined || value === "") {
            return "—";
        }
        return String(value).replace(".", ",");
    }

    function kpi(label, value, note, tone) {
        var card = el("div", "ems-kpi" + (tone ? " ems-kpi--accent-" + tone : ""));
        card.appendChild(el("div", "ems-kpi__label", label));
        card.appendChild(el("div", "ems-kpi__value", value));
        if (note) {
            card.appendChild(el("div", "ems-kpi__note", note));
        }
        return card;
    }

    function summary(root, wrap, data, T) {
        if (!wrap || !data) {
            return;
        }
        wrap.textContent = "";
        wrap.appendChild(kpi(T.kpi_count, data.count));
        wrap.appendChild(kpi(T.kpi_passed, data.passed, data.pass_rate !== null ? data.pass_rate + "% " + T.kpi_rate : "", "success"));
        wrap.appendChild(kpi(T.kpi_failed, data.failed, data.qb + " " + T.kpi_qb + " · " + data.exam25 + " " + T.kpi_exam25, "danger"));
        wrap.appendChild(kpi(T.kpi_none, data.none, "", "warning"));
        wrap.appendChild(kpi(T.kpi_appeal, data.appeal, (data.concession || 0) + " " + T.kpi_concession + " · " + (data.resit || 0) + " " + T.kpi_resit + (data.resit_appeal ? " (" + data.resit_appeal + " " + T.kpi_resit_appeal + ")" : "")));
        wrap.appendChild(kpi(T.kpi_avg, fmt(data.average), "", "primary"));
        var letters = root.querySelector("[data-efr-letters]");
        if (letters) {
            letters.textContent = "";
            letters.hidden = !data.graded;
            data.letters.forEach(function (item) {
                var cell = el("div", "efr-letters__item efr-grade--" + item.letter.toLowerCase());
                cell.appendChild(el("b", "", item.letter));
                cell.appendChild(el("span", "", item.count));
                cell.appendChild(el("small", "", item.pct + "%"));
                cell.style.setProperty("--efr-pct", Math.max(item.pct, 2) + "%");
                letters.appendChild(cell);
            });
        }
    }

    function top(list, items, T) {
        if (!list) {
            return;
        }
        list.textContent = "";
        if (!items || !items.length) {
            list.appendChild(el("li", "efr-top__empty", T.top_empty));
            return;
        }
        items.forEach(function (item, index) {
            var li = el("li", "efr-top__item" + (index < 3 ? " is-medal is-medal-" + (index + 1) : ""));
            li.appendChild(el("span", "efr-top__rank", index + 1));
            var who = el("span", "efr-top__who");
            who.appendChild(el("b", "", item.name));
            who.appendChild(el("small", "", item.username + (item.group ? " · " + item.group : "")));
            li.appendChild(who);
            li.appendChild(el("span", "efr-top__facts", item.credits + " " + T.credits + " · " + item.subjects + " " + T.subjects + (item.fails ? " · " + item.fails + " " + T.fails : "")));
            li.appendChild(el("span", "efr-top__score", fmt(item.uomg)));
            list.appendChild(li);
        });
    }

    function row(item, index, T, sheetUrl) {
        var tr = el("tr", item.status === "failed" ? "is-failed" : "");
        tr.appendChild(el("td", "efr-col-n", index));
        var who = el("td", "efr-who");
        who.appendChild(el("span", "efr-who__name", item.name));
        var sub = el("span", "efr-who__user", item.username);
        if (item.fin) {
            sub.appendChild(document.createTextNode(" · "));
            sub.appendChild(el("span", "efr-fin", item.fin));
        }
        who.appendChild(sub);
        tr.appendChild(who);
        tr.appendChild(el("td", "efr-group", item.group || "—"));
        var subject = el("td", "efr-subject");
        subject.appendChild(el("span", "efr-subject__name", item.subject));
        if (item.kind_label) {
            subject.appendChild(el("span", "efr-kind efr-kind--" + item.kind, item.kind_label));
        }
        tr.appendChild(subject);
        // Xana qurucuları exam_center_results_cells.js-dədir (giriş / imtahan / apellyasiya / güzəşt / 25 % / yekun).
        var cells = window.EMSFinalResultsCells;
        ["entry", "exam", "appeal", "concession", "retake", "total"].forEach(function (name) {
            tr.appendChild(cells[name](item, T));
        });
        var letter = el("td", "efr-letter-cell");
        if (item.letter) {
            letter.appendChild(el("span", "efr-grade efr-grade--" + item.letter.toLowerCase(), item.letter));
        } else {
            letter.textContent = "—";
        }
        tr.appendChild(letter);
        var status = el("td", "efr-status-cell");
        var short = T["short_" + item.status] || item.status_label;
        if (item.status === "failed" && T["short_" + item.reason]) {
            short += " · " + T["short_" + item.reason];
        }
        var chip = el("span", "efr-status efr-status--" + item.status + (item.reason ? " efr-status--" + item.reason : ""), short);
        chip.title = item.status_label;
        status.appendChild(chip);
        tr.appendChild(status);
        tr.appendChild(cells.actions(item, T, sheetUrl));
        return tr;
    }

    /* Qrup seçiləndə qrupun BÜTÖV «Yekun bal vərəqi» linkləri (fənn başına bir). */
    function groupSheets(node, items, sheetUrl, label) {
        if (!node) {
            return;
        }
        node.textContent = "";
        node.hidden = !(items && items.length);
        if (node.hidden || !sheetUrl) {
            return;
        }
        node.appendChild(el("span", "efr-group-sheets__label", label));
        items.forEach(function (item) {
            var link = el("a", "efr-group-sheets__link", item.subject);
            link.href = window.EMSFinalResultsCells.sheetHref(sheetUrl, item.offering);
            link.title = label + " — " + item.subject;
            node.appendChild(link);
        });
    }

    /* Sıralanan sütun başlıqları: `aria-sort` + ox (`state.sort` / `state.dir`). */
    function sortHeads(root, state) {
        root.querySelectorAll("th[data-efr-sort]").forEach(function (th) {
            var active = th.getAttribute("data-efr-sort") === state.sort;
            if (active) {
                th.setAttribute("aria-sort", state.dir === "desc" ? "descending" : "ascending");
            } else {
                th.removeAttribute("aria-sort");
            }
            var arrow = th.querySelector(".ems-sort__arrow");
            if (arrow) {
                arrow.textContent = active ? (state.dir === "desc" ? "↓" : "↑") : "↕";
            }
        });
    }

    window.EMSFinalResultsRender = {
        groupSheets: groupSheets,
        row: row,
        sortHeads: sortHeads,
        summary: summary,
        top: top
    };
})(window, document);
