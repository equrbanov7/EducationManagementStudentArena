/* microsoft_clarity.js — Microsoft Clarity session-replay teqi.
 * Mənbə: templates/partials/_microsoft_clarity.html (inline nonce script,
 * 2026-09-21-də xarici fayla çıxarıldı — CSP `script-src` yalnız SELF + NONCE;
 * Clarity mənbələri `config/settings/components/csp.py`-də ayrıca icazəlidir).
 *
 * Layihə id-si dinamikdir → `<script src=… data-clarity-id="…">` atributundan
 * oxunur (`document.currentScript`, klassik/defer-siz skript). Bayraq
 * (`microsoft_clarity_enabled`) şablonda yoxlanır — bu fayl yalnız icazə
 * olanda yüklənir; id boşdursa heç nə etmir.
 *
 * Sahib 2026-12-23 («lazım gələndə kimin nə yazdığını orada tapa bilməliyik»): yazılara istifadəçinin sistem nömrəsi
 * (`data-clarity-user`, ad / e-poçt YOX) və jurnalın id-si (`jurnal` teqi) əlavə olunur. Kompüter Clarity-yə çata
 * bilmirsə (auditoriya şəbəkəsi) bu, öz serverimizin jurnalında bir sətirlə görünür: `microsoft_clarity.js?blocked=1`.
 */
(function () {
    var current = document.currentScript;
    var projectId = current && current.dataset ? current.dataset.clarityId : "";
    if (!projectId) {
        return;
    }
    (function (c, l, a, r, i, t, y) {
        c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
        t = l.createElement(r);
        t.async = 1;
        t.src = "https://www.clarity.ms/tag/" + i;
        y = l.getElementsByTagName(r)[0];
        t.onerror = unreachable;
        y.parentNode.insertBefore(t, y);
    })(window, document, "clarity", "script", projectId);

    var journal = /\/jurnal\/([0-9a-f-]{36})\//.exec(window.location.pathname);
    if (current.dataset.clarityUser) window.clarity("identify", current.dataset.clarityUser);
    if (journal) window.clarity("set", "jurnal", journal[1]);

    function unreachable() {
        try {
            if (window.sessionStorage.getItem("clarityBlocked")) return;
            window.sessionStorage.setItem("clarityBlocked", "1");
            window.fetch(current.src.split("?")[0] + "?blocked=1", { cache: "no-store" }).catch(function () {});
        } catch (err) { /* yaddaş bağlıdır — səhifəyə təsiri yoxdur */ }
    }
})();
