/* İmtahan balı qaralaması: brauzer yaddaşı + tab/cihaz id-si (QA 2026-12-19). `exam_score_entry_draft.js`-dən ƏVVƏL.
   storage(action, key, value) — "get" → JSON və ya null; "set"/"remove" → uğurlu olubsa true, yaddaş bağlıdırsa false.
   device() — bu tabın sabit id-si (sessionStorage; yenilənəndə eyni qalır, hər tab/cihaz ayrı). Server qaralaması bu
   id üzrə ayrıca saxlanılır və oxunanda sətir-sətir birləşdirilir — bir cihaz o birinin yazdığını silmir (J/B1).
   purgeForeign(user, ttlMs) — başqa istifadəçinin köhnəlmiş qaralamalarını silir (L6). */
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

    /* L6 (QA 2026-12-19): ortaq kompüterdə BAŞQA istifadəçinin `ese-draft:<user>:…` qaralamaları əbədi qalırdı. Server
       qaralamasının ömründən (`ttlMs`, 14 gün) köhnə olanlar oxunmadan / tətbiq edilmədən silinir; təzələrinə toxunulmur
       (həmin müəllim geri qayıdıb bərpa edə bilsin). Silinən açar sayı qaytarılır. */
    function purgeForeign(user, ttlMs, now) {
        var removed = 0;
        var limit = (now || Date.now()) - ttlMs;
        try {
            var keys = [];
            for (var i = 0; i < window.localStorage.length; i += 1) {
                keys.push(window.localStorage.key(i));
            }
            keys.forEach(function (key) {
                var parts = String(key || "").split(":");
                if (parts[0] !== "ese-draft" || parts.length < 4 || parts[1] === String(user || "")) {
                    return;
                }
                var item = storage("get", key);
                var at = Date.parse((item && item.saved_at) || "");
                if (isNaN(at) || at < limit) {
                    window.localStorage.removeItem(key);
                    removed += 1;
                }
            });
        } catch (err) {
            return removed; // yaddaş bağlıdır — təmizlənəcək bir şey yoxdur
        }
        return removed;
    }

    /* 2026-12-24: axtarış / status süzgəci sətirləri səhifədən çıxarır — onların yazılmamış balları qaralamada qalmalıdır
       (əvvəl süzülmüş siyahıda bir bal yazmaq qalan bütün qaralamanı silirdi). Görünməyən sətirlərin `values`-u qaytarılır,
       pəncərəsi bağlanmış dəyişiklikləri isə `lost`-a əlavə olunur. */
    function hiddenRows(host, payload, lost) {
        var hidden = {};
        var values = (payload && payload.values) || {};
        var absent = function (id) {
            return !host.querySelector('[data-ese-row][data-enrollment="' + id + '"]');
        };
        Object.keys(values).filter(absent).forEach(function (id) {
            hidden[id] = values[id];
        });
        ((payload && payload.lost) || []).forEach(function (item) {
            if (absent(item.row || item.id)) {
                lost[item.id] = item;
            }
        });
        return hidden;
    }

    function timeLabel(date) {
        var d = date instanceof Date ? date : new Date(date);
        return isNaN(d.getTime()) ? "" : ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    }

    function stamp(value) {
        var at = Date.parse(value || "");
        return isNaN(at) ? 0 : at;
    }

    window.EMSExamScoreDraftStore = {
        timeLabel: timeLabel,
        stamp: stamp,
        storage: storage,
        device: device,
        purgeForeign: purgeForeign,
        hiddenRows: hiddenRows,
    };
})();
