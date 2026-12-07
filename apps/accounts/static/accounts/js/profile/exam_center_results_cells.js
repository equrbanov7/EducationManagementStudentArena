/* =========================================================================
   «Yekun imtahan nəticələri» — sətrin əməliyyat xanası (sahib 2026-12-07).

   * «Yekun bal vərəqi» linki — sətrin fənninin (jurnalın) yığcam xlsx-i (`registrar:final_sheet_xlsx`;
     URL şablonu kökün `data-sheet-url`-undan, sıfır UUID sətrin `offering` id-si ilə əvəz olunur);
   * «Səhv var?» bayrağı — kliki exam_center_results.js tutur (`data-efr-report`, `_efrRow`).
   Əsas skriptdən ƏVVƏL yüklənir (`window.EMSFinalResultsCells.actions`). Yalnız DOM qurur — hadisə bağlamır.
   ========================================================================= */
(function (window, document) {
    "use strict";

    var ZERO_UUID = "00000000-0000-0000-0000-000000000000";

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

    function actions(row, T, sheetUrl) {
        var cell = document.createElement("td");
        cell.className = "efr-col-act";
        if (sheetUrl && row.offering) {
            var sheet = iconLink("a", "efr-sheet", "fas fa-file-lines", T.sheet + " — " + row.subject, T.sheet);
            sheet.href = sheetUrl.replace(ZERO_UUID, row.offering);
            cell.appendChild(sheet);
        }
        var btn = iconLink("button", "efr-report", "fas fa-flag", T.report_title, T.report);
        btn.type = "button";
        btn._efrRow = row;
        btn.setAttribute("data-efr-report", "");
        cell.appendChild(btn);
        return cell;
    }

    window.EMSFinalResultsCells = { actions: actions };
})(window, document);
