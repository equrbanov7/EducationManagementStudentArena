/* =========================================================================
   «Yekun imtahan nəticələri» — sətrin xanaları (sahib 2026-12-07 / 2026-12-08).

   * «Apellyasiya» — apellyasiya balı + dəyişiklik (+N / −N);
   * «Güzəşt» (2026-12-08) — «giriş / imtahan» (məs. «0 / 3») + cəmi «+3»;
   * «Təkrar imtahan» (2026-12-08) — 25 % balı; apellyasiyası varsa «12 → 15 +3»;
   * «Yekun» — təkrar imtahan olubsa «təkrardan əvvəl → sonra» (məs. «48 → 62»);
   * əməliyyat xanası: «Tələbənin yekun bal vərəqi» linki (`registrar:final_sheet_xlsx`; URL şablonu kökün
     `data-sheet-url`-undan, sıfır UUID sətrin `offering` id-si ilə əvəz olunur; 2026-12-09-dan sətrin linki
     YALNIZ bu tələbənin vərəqidir — `?student=<User pk>`, sətrin `student_id`-si; qrupun bütöv vərəqi qrup
     seçiləndə cədvəlin üstündədir — `sheetHref` əsas skriptdə də işlənir) və «Səhv var?» bayrağı
     (kliki exam_center_results.js tutur — `data-efr-report`, `_efrRow`).
   Əsas skriptdən ƏVVƏL yüklənir (`window.EMSFinalResultsCells`). Yalnız DOM qurur — hadisə bağlamır.
   ========================================================================= */
(function (window, document) {
    "use strict";

    var ZERO_UUID = "00000000-0000-0000-0000-000000000000";

    function empty(value) {
        return value === null || value === undefined || value === "";
    }

    function fmt(value) {
        return empty(value) ? "—" : String(value).replace(".", ",");
    }

    function signed(delta) {
        return (delta > 0 ? "+" : "") + fmt(delta);
    }

    function tone(delta) {
        return delta > 0 ? "up" : (delta < 0 ? "down" : "same");
    }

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

    function deltaChip(delta) {
        return el("span", "efr-delta", signed(delta));
    }

    function iconLink(tag, cls, icon, title, label) {
        var node = document.createElement(tag);
        node.className = cls;
        node.title = title || "";
        node.setAttribute("aria-label", label || title || "");
        var glyph = document.createElement("i");
        glyph.className = icon;
        glyph.setAttribute("aria-hidden", "true");
        node.appendChild(glyph);
        return node;
    }

    /* Vərəq linki: açılışın bütöv vərəqi; `studentId` verilibsə — yalnız o tələbənin vərəqi (`?student=`). */
    function sheetHref(sheetUrl, offering, studentId) {
        var url = sheetUrl.replace(ZERO_UUID, offering);
        if (!empty(studentId)) {
            url += (url.indexOf("?") === -1 ? "?" : "&") + "student=" + encodeURIComponent(studentId);
        }
        return url;
    }

    function actions(row, T, sheetUrl) {
        var cell = document.createElement("td");
        cell.className = "efr-col-act";
        if (sheetUrl && row.offering && !empty(row.student_id)) {
            var title = (T.sheet_student || T.sheet) + " — " + row.subject;
            var sheet = iconLink("a", "efr-sheet", "fas fa-file-lines", title, title);
            sheet.href = sheetHref(sheetUrl, row.offering, row.student_id);
            cell.appendChild(sheet);
        }
        var btn = iconLink("button", "efr-report", "fas fa-flag", T.report_title, T.report);
        btn.type = "button";
        btn._efrRow = row;
        btn.setAttribute("data-efr-report", "");
        cell.appendChild(btn);
        return cell;
    }

    /* Giriş balı — güzəştdən ƏVVƏL (xanalar toplansın); güzəşt varsa başlıqda yekun giriş balı. */
    function entry(row, T) {
        var base = empty(row.entry_base) ? row.entry : row.entry_base;
        var td = el("td", "ems-table__num", fmt(base));
        if (!empty(row.con_entry)) {
            td.title = (T.entry_with_concession || "") + ": " + fmt(row.entry);
        }
        return td;
    }

    /* İmtahan balı — əsas imtahan, apellyasiya / güzəşt / təkrar imtahandan ƏVVƏL. */
    function exam(row) {
        return el("td", "ems-table__num", fmt(empty(row.main_exam) ? row.exam : row.main_exam));
    }

    function appeal(row, T) {
        var td = el("td", "ems-table__num efr-appeal");
        if (empty(row.appeal)) {
            td.textContent = "—";
            return td;
        }
        var delta = row.appeal_delta;
        var kind = tone(delta);
        td.classList.add("is-" + kind);
        td.title = kind === "up" ? T.appeal_up : (kind === "down" ? T.appeal_down : T.appeal_same);
        td.appendChild(el("b", "", fmt(row.appeal)));
        if (!empty(delta) && delta !== 0) {
            td.appendChild(deltaChip(delta));
        }
        return td;
    }

    /* Güzəşt — «giriş / imtahan» + cəmi. Yoxdursa «—». */
    function concession(row, T) {
        var td = el("td", "ems-table__num efr-concession");
        var onEntry = Number(row.con_entry || 0);
        var onExam = Number(row.con_exam || 0);
        if (!onEntry && !onExam) {
            td.textContent = "—";
            return td;
        }
        var sum = Math.round((onEntry + onExam) * 100) / 100;
        td.classList.add("is-" + tone(sum));
        td.title = (T.concession_title || "") + " — " + (T.concession_entry || "") + ": " + signed(onEntry) +
            " · " + (T.concession_exam || "") + ": " + signed(onExam);
        td.appendChild(el("b", "", fmt(onEntry) + " / " + fmt(onExam)));
        td.appendChild(deltaChip(sum));
        return td;
    }

    /* 25 % təkrar imtahan: bal; apellyasiyası varsa «bal → apellyasiya +N». */
    function retake(row, T) {
        var td = el("td", "ems-table__num efr-retake");
        if (!row.resit || empty(row.resit_score)) {
            td.textContent = "—";
            return td;
        }
        td.title = T.resit || "";
        td.appendChild(el("b", "", fmt(row.resit_score)));
        if (!empty(row.resit_appeal)) {
            var delta = row.resit_appeal_delta;
            td.classList.add("has-appeal", "is-" + tone(delta));
            td.title = (T.resit_appeal || "") + ": " + fmt(row.resit_score) + " → " + fmt(row.resit_appeal);
            td.appendChild(el("span", "efr-arrow", "→"));
            td.appendChild(el("b", "", fmt(row.resit_appeal)));
            if (!empty(delta) && delta !== 0) {
                td.appendChild(deltaChip(delta));
            }
        }
        if (!empty(row.con_resit)) { // 25% balına güzəşt (2026-12-24)
            td.title += " · " + (T.concession_title || "") + ": " + signed(row.con_resit);
            td.appendChild(deltaChip(row.con_resit));
        }
        return td;
    }

    /* Yekun; təkrar imtahan olubsa «əvvəl → sonra». */
    function total(row, T) {
        var td = el("td", "ems-table__num efr-total");
        if (row.resit && !empty(row.total_before) && !empty(row.total)) {
            td.classList.add("has-before");
            td.title = (T.total_before || "") + ": " + fmt(row.total_before) + " · " + (T.total_after || "") + ": " + fmt(row.total);
            td.appendChild(el("span", "efr-total__before", fmt(row.total_before)));
            td.appendChild(el("span", "efr-arrow", "→"));
            td.appendChild(el("b", "", fmt(row.total)));
            return td;
        }
        td.textContent = fmt(row.total);
        return td;
    }

    window.EMSFinalResultsCells = {
        actions: actions,
        appeal: appeal,
        concession: concession,
        entry: entry,
        exam: exam,
        fmt: fmt,
        retake: retake,
        sheetHref: sheetHref,
        total: total
    };
})(window, document);
