/* İmtahan balı qaralaması: brauzer yaddaşı + tab/cihaz id-si (QA 2026-12-19). `exam_score_entry_draft.js`-dən ƏVVƏL.
   storage(action, key, value) — "get" → JSON və ya null; "set"/"remove" → uğurlu olubsa true, yaddaş bağlıdırsa false.
   device() — bu tabın sabit id-si (sessionStorage; yenilənəndə eyni qalır, hər tab/cihaz ayrı). Server qaralaması bu
   id üzrə ayrıca saxlanılır və oxunanda sətir-sətir birləşdirilir — bir cihaz o birinin yazdığını silmir (J/B1). */
(function () {
    "use strict";

    var fallback = "";

    function storage(action, key, value) {
        try {
            if (action === "get") {
                return JSON.parse(window.localStorage.getItem(key) || "null");
            }
            if (action === "set") {
                window.localStorage.setItem(key, JSON.stringify(value));
            } else {
                window.localStorage.removeItem(key);
            }
            return true;
        } catch (err) {
            return action === "get" ? null : false; // gizli pəncərə / dolu kvota / bloklanmış saxlama
        }
    }

    function fresh() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }

    function device() {
        try {
            var id = window.sessionStorage.getItem("ese-device");
            if (!id) {
                id = fresh();
                window.sessionStorage.setItem("ese-device", id);
            }
            return id;
        } catch (err) {
            fallback = fallback || fresh();
            return fallback;
        }
    }

    window.EMSExamScoreDraftStore = { storage: storage, device: device };
})();
