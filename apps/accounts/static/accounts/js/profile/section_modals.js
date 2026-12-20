/* Kabinet bölməsi dəyişəndə açıq pəncərələrin bağlanması — `window.EMSSectionModals.closeWithin(host)`.
 *
 * 2026-12-20 (sahib: «bildirişdə keçidə klikləyəndə səhifə donur, refresh lazımdır»): açıq Bootstrap
 * pəncərəsinin içindəki link bölməni dəyişəndə pəncərə `hide` görmədən DOM-dan silinirdi, `body`-dəki
 * `.modal-backdrop` isə qalıb bütün klikləri tuturdu. `section_loader.js` paneli silməzdən ƏVVƏL bunu
 * çağırır; açılış animasiyası yarımçıq kəsilibsə (Bootstrap `hide`-ı rədd edir) sahibsiz pərdə sonra
 * süpürülür.
 */
(function (window, document) {
    "use strict";

    var SWEEP_DELAY_MS = 400;

    function sweepOrphans() {
        if (document.querySelector(".modal.show")) { return; } // yeni bölmə öz pəncərəsini açıb
        document.querySelectorAll(".modal-backdrop").forEach(function (el) { el.remove(); });
        document.body.classList.remove("modal-open");
        document.body.style.removeProperty("overflow");
        document.body.style.removeProperty("padding-right");
    }

    function closeWithin(host) {
        var Modal = window.bootstrap && window.bootstrap.Modal;
        var open = host ? host.querySelectorAll("[data-profile-section-panel] .modal.show") : [];
        if (!open.length) { return; }
        open.forEach(function (el) {
            var instance = Modal && Modal.getInstance ? Modal.getInstance(el) : null;
            el.classList.remove("fade"); // element silinir — animasiya gözlənilmir
            if (instance) {
                try { instance.hide(); } catch (e) { /* aşağıdakı süpürgə təmizləyir */ }
            }
        });
        window.setTimeout(sweepOrphans, SWEEP_DELAY_MS);
    }

    window.EMSSectionModals = { closeWithin: closeWithin };
})(window, document);
