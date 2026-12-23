/* JURNAL SEYFİ — müəllimin yazdığı heç bir qeyd itmir (sahib 2026-12-23: «müəllimlərin yazdığı heç nə itməməlidir»).

   Hər dəyişən xana YAZILDIĞI ANDA brauzerdə ayrıca saxlanır: `jdV:<istifadəçi>:<jurnal>:<mark|midterm>:<xana>`.
   Qaralamadan (`jdDraft:`) fərqi: qaralama vərəqin bütöv şəklidir və başqa bölmə / süzgəc açılanda silinə bilirdi;
   seyfdəki xana YALNIZ iki halda silinir:
     * server `safe: true` cavabı verib (dəyər ya jurnaldadır, ya da «Yazılmamış qeydlər» siyahısındadır —
       apps/registrar/journal_unwritten.py) və seyfdəki dəyər göndərilənlə eynidir;
     * müəllim özü xananı əvvəlki dəyərinə qaytarıb.

   YETİM XANALAR: vərəqdə olmayan (jurnal bağlanıb, başqa bölmə açılıb, brauzer çöküb, xana kilidlənib) xanaları seyf
   İSTƏNİLƏN səhifədən özü göndərir — eyni ünvana, eyni qaydalarla, `page_user` ilə. Yalnız cari istifadəçinin
   xanaları gedir: ortaq kompüterdə başqasının qalığı onun öz növbəti girişini gözləyir.
   Markup + mətnlər: templates/partials/_journal_vault.html (view-as rejimində render olunmur). CSP: inline yoxdur. */
(function () {
    "use strict";

    if (window.EMSJournalUnsent) return;

    var PREFIX = "jdV:";
    var ZERO = "00000000-0000-0000-0000-000000000000";
    var AGE_MS = 60000; // vərəqin öz avtomatik yazısı işini görsün
    var EVERY_MS = 60000;
    var CHUNK = 60;
    var MAX_WAIT_MS = 6 * 3600 * 1000;
    var KEEP_MS = 120 * 86400 * 1000;
    var state = { failed: false, busy: false, paused: false };

    function root() {
        return document.querySelector("[data-jd-vault]");
    }

    function user() {
        var el = root();
        return el ? el.getAttribute("data-user-id") || "" : "";
    }

    function keyOf(off, kind, cell) {
        return PREFIX + user() + ":" + off + ":" + kind + ":" + cell;
    }

    function read(key) {
        try {
            var entry = JSON.parse(window.localStorage.getItem(key) || "null");
            return entry && typeof entry === "object" && entry.v ? entry : null;
        } catch (err) {
            return null;
        }
    }

    function write(key, entry) {
        try {
            window.localStorage.setItem(key, JSON.stringify(entry));
            state.failed = false;
            return true;
        } catch (err) {
            state.failed = true; // yaddaş dolu / bağlı — vəziyyət zolağı xəbərdarlıq edir, çıxışda soruşulur
            return false;
        }
    }

    function removeKey(key) {
        try {
            window.localStorage.removeItem(key);
        } catch (err) { /* ignore */ }
    }

    function keep(off, kind, cell, value, fields, at) {
        if (!user() || !off || !cell) return false;
        return write(keyOf(off, kind, cell), { v: value, f: fields, at: at || Date.now() });
    }

    // `value` verilibsə yalnız eyni dəyər silinir — arada yazılmış yeni qeydə toxunulmur.
    function drop(off, kind, cell, value) {
        if (!user()) return;
        var key = keyOf(off, kind, cell);
        if (value !== undefined) {
            var entry = read(key);
            if (entry && entry.v !== value) return;
        }
        removeKey(key);
    }

    function list(offering) {
        var out = [];
        var me = user();
        if (!me) return out;
        var keys = [];
        try {
            for (var i = 0; i < window.localStorage.length; i += 1) keys.push(window.localStorage.key(i));
        } catch (err) {
            return out;
        }
        keys.forEach(function (key) {
            if (!key || key.indexOf(PREFIX) !== 0) return;
            var bits = key.split(":");
            if (bits.length !== 5) return;
            var entry = read(key);
            if (!entry || Date.now() - (entry.at || 0) > KEEP_MS) {
                if (bits[1] === me || entry) removeKey(key);
                return;
            }
            if (bits[1] !== me || (offering && bits[2] !== offering)) return;
            out.push({ key: key, off: bits[2], kind: bits[3], cell: bits[4], v: entry.v, f: entry.f || {}, at: entry.at || 0, n: entry.n || 0, next: entry.next || 0 });
        });
        return out;
    }

    // ── Köhnə qaralama → seyf ─────────────────────────────────────────────
    // Silinməzdən əvvəl qaralamanın DƏYİŞMİŞ xanaları (dəyər ≠ o anda görünən `orig__`) seyfə köçürülür.
    function adoptDraft(off, data) {
        if (!user() || !off || !data) return 0;
        var count = 0;
        Object.keys(data).forEach(function (name) {
            var mark = name.indexOf("orig__") === 0;
            if (!mark && name.indexOf("korig__") !== 0) return;
            var cell = name.slice(name.indexOf("__") + 2);
            var score = String(data[(mark ? "score__" : "kscore__") + cell] || "");
            var status = mark ? String(data["att__" + cell] || "") : "";
            var value = mark ? (status ? status + "|" + score : "") : score;
            if (!value || status === "clear" || value === String(data[name] || "")) return;
            var kind = mark ? "mark" : "midterm";
            var old = read(keyOf(off, kind, cell));
            if (old && old.at >= (data.__at || 0)) return;
            var fields = {};
            (mark ? ["att__", "score__", "orig__", "origsent__"] : ["kscore__", "korig__", "korigsent__"]).forEach(function (prefix) {
                if (prefix + cell in data) fields[prefix + cell] = data[prefix + cell];
            });
            if (keep(off, kind, cell, value, fields, data.__at || Date.now() - AGE_MS)) count += 1;
        });
        return count;
    }

    // ── Yetim xanaların göndərilməsi ──────────────────────────────────────
    function url(entry) {
        var el = root();
        var tpl = el.getAttribute(entry.kind === "mark" ? "data-mark-url" : "data-midterm-url") || "";
        return tpl.replace(ZERO, entry.off);
    }

    // Bu vərəqdə açıq və yazıla bilən xanadır — onu vərəqin öz avtomatik yazısı aparır.
    function live(entry) {
        var link = window.EMSJournalVaultLink;
        return !!(link && link.owns(entry));
    }

    function due(now) {
        return list().filter(function (entry) {
            return now - entry.at >= AGE_MS && now >= entry.next && !live(entry);
        });
    }

    function later(entry) {
        var now = read(entry.key);
        if (!now || now.v !== entry.v) return;
        now.n = entry.n + 1;
        now.next = Date.now() + Math.min(MAX_WAIT_MS, EVERY_MS * Math.pow(2, Math.min(10, entry.n)));
        write(entry.key, now);
    }

    function send(entries, done) {
        var body = new FormData();
        body.append("csrfmiddlewaretoken", (window.EMSCore.getCsrfToken && window.EMSCore.getCsrfToken()) || "");
        if (entries[0].kind === "mark") body.append("action", "save_marks");
        body.append("autosave", "1");
        body.append("page_user", user());
        entries.forEach(function (entry) {
            Object.keys(entry.f).forEach(function (name) {
                body.append(name, entry.f[name]);
            });
        });
        var settle = function (data) {
            if (!data || typeof data !== "object" || data.safe !== true) {
                entries.forEach(later);
                return done(0, 0);
            }
            entries.forEach(function (entry) {
                drop(entry.off, entry.kind, entry.cell, entry.v);
            });
            var kept = (data.unwritten_cells || []).length;
            return done(entries.length - kept, kept);
        };
        window.EMSCore.fetchJSON(url(entries[0]), { method: "POST", body: body }).then(settle, function (err) {
            if (err && err.status === 401) state.paused = true; // sessiya bitib — `ems:session-restored` davam etdirir
            settle(err && err.payload);
        });
    }

    function toast(written, kept) {
        var el = root();
        if (!el || !window.EMSToast || typeof window.EMSToast.show !== "function") return;
        if (written) window.EMSToast.show((el.getAttribute("data-msg-written") || "").replace("{n}", String(written)), "success", 9000);
        if (kept) window.EMSToast.show((el.getAttribute("data-msg-kept") || "").replace("{n}", String(kept)), "warning", 12000);
    }

    function run(finish) {
        var groups = {};
        due(Date.now()).forEach(function (entry) {
            var id = entry.off + ":" + entry.kind;
            (groups[id] = groups[id] || []).push(entry);
        });
        var queue = [];
        Object.keys(groups).forEach(function (id) {
            for (var i = 0; i < groups[id].length; i += CHUNK) queue.push(groups[id].slice(i, i + CHUNK));
        });
        var written = 0;
        var kept = 0;
        (function next() {
            if (!queue.length || state.paused) {
                toast(written, kept);
                return finish();
            }
            return send(queue.shift(), function (a, b) {
                written += a;
                kept += b;
                next();
            });
        })();
    }

    // Eyni anda BİR vərəq göndərir (Web Locks; yoxdursa hər vərəq — server eyni dəyəri iki dəfə yazmır).
    function flush() {
        if (state.busy || state.paused || !user() || !window.EMSCore || !window.EMSCore.fetchJSON) return;
        if (window.navigator && window.navigator.onLine === false) return;
        if (!due(Date.now()).length) return;
        state.busy = true;
        var finish = function () {
            state.busy = false;
        };
        var locks = window.navigator && window.navigator.locks;
        if (!locks || typeof locks.request !== "function") {
            run(finish);
            return;
        }
        locks
            .request("jd-vault:" + user(), { ifAvailable: true }, function (lock) {
                return lock ? new Promise(run) : null;
            })
            .then(finish, finish);
    }

    function resume() {
        state.paused = false;
        window.setTimeout(flush, 1500);
    }

    window.EMSJournalUnsent = {
        keep: keep,
        drop: drop,
        list: list,
        adoptDraft: adoptDraft,
        flush: flush,
        failed: function () {
            return state.failed;
        },
        enabled: function () {
            return !!user();
        },
    };

    window.addEventListener("online", resume);
    document.addEventListener("ems:session-restored", resume);
    document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") flush();
    });
    window.setTimeout(flush, 4000);
    window.setInterval(flush, EVERY_MS);
})();
