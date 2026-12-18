/* Jurnal grid: sağdakı «N q/b» sayğacı davamiyyət dəyişəndə CANLI yenilənir (UX2 2026-10-05).

   Əvvəl sayğac yalnız «Yadda saxla»-dan sonra (server render) dəyişirdi: müəllim q/b seçir,
   sağdakı rəqəm yerində qalırdı. Server sayı (`row.absence_count`) görünən pəncərədən kənar
   dərsləri və birləşmədən gələn əvvəlki jurnalı da daxil edir — ona görə rəqəm sıfırdan
   yenidən sayılmır: «server sayı + (indi q/b olan xanalar − render olunanda q/b olan xanalar)».
   Render vəziyyəti `option.defaultSelected`-dir (server `selected` atributu; `.value` təyini onu
   dəyişmir — gizli input üçün isə `.value` atributun özünü dəyişir, ona görə select-ə baxılır), yəni
   qaralama bərpası və ya toplu düymə də düzgün hesablanır. Limit/xəbərdarlıq rəngi (is-warning /
   is-barred) saat və fərdi hədd üzrədir — onu yalnız server hesablayır, saxlayandan sonra yenilənir.

   Yalnız UX-dir; server qaydaları dəyişmir. AJAX-safe: sənəd səviyyəli delegasiya + EMSReady. */
(function () {
    "use strict";

    // q/b olan xana: select hazırda «qb»-dir (toplu düymə də select-ə dəyər verir).
    function renderedAbsent(select) {
        var opt = select.querySelector('option[value="qb"]');
        return !!(opt && opt.defaultSelected);
    }

    // Bir q/b xanasının çəkisi: səviyyə jurnalında SAY (1), qalanlarında dərs saatı ÷ 2 (1 saatlıq dərs = 0,5 q/b) —
    // server sayğacı ilə eyni vahid (sahib 2026-12-18, MR-001941).
    function cellWeight(select, mode) {
        if (mode === "count") return 1;
        var hours = parseFloat(String(select.dataset.hours || "").replace(",", "."));
        return isNaN(hours) || hours <= 0 ? 1 : hours / 2;
    }

    function rowDelta(row, mode) {
        var delta = 0;
        row.querySelectorAll("select[data-jd-semselect]").forEach(function (select) {
            var weight = cellWeight(select, mode);
            if (select.value === "qb") delta += weight;
            if (renderedAbsent(select)) delta -= weight;
        });
        return delta;
    }

    function parseCount(text) {
        return parseFloat(String(text || "").replace(",", "."));
    }

    function formatCount(value) {
        return String(Math.round(value * 100) / 100).replace(".", ",");
    }

    function recount(root) {
        (root || document).querySelectorAll("tr.jd2-row").forEach(function (row) {
            var chip = row.querySelector(".jd2-qchip");
            if (!chip) return;
            if (chip.dataset.qbBase === undefined) {
                var base = parseCount(chip.textContent);
                if (isNaN(base)) return;
                chip.dataset.qbBase = String(base);
            }
            var baseValue = parseFloat(chip.dataset.qbBase);
            var total = Math.max(0, baseValue + rowDelta(row, chip.dataset.qbMode));
            var text = formatCount(total) + " q/b";
            if (chip.textContent !== text) chip.textContent = text;
            chip.classList.toggle("is-live", Math.abs(total - baseValue) > 1e-9);
        });
    }

    // Başqa dinləyicilər (journal_grid.js) gizli att sahəsini həmin hadisədə yazır —
    // sayğac onlardan SONRA oxusun deyə növbəti tikdə yenilənir.
    var pending = null;
    function schedule() {
        if (pending) return;
        pending = setTimeout(function () {
            pending = null;
            recount();
        }, 0);
    }

    function wire() {
        // Seçim, toplu düymə (setSelectValue) və qaralama bərpası hamısı select-də «change» yaradır.
        window.EMSDelegate.on("change", "[data-jd-semselect]", schedule);
    }

    window.EMSJournalAbsence = { recount: recount };
    if (window.EMSReady) {
        window.EMSReady(function () {
            if (window.EMSReady.once) window.EMSReady.once("journal-absence-wire", wire);
            else wire();
            schedule(); // qaralama bərpasından sonrakı ilkin vəziyyət
        });
    }
})();
