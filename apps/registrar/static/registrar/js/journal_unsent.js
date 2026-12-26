/* JURNAL SEYFİ — müəllimin yazdığı heç bir qeyd itmir (sahib 2026-12-23: «müəllimlərin yazdığı heç nə itməməlidir»).

   Hər dəyişən xana YAZILDIĞI ANDA brauzerdə ayrıca saxlanır: `jdV:<istifadəçi>:<jurnal>:<mark|midterm>:<xana>`.
   Qaralamadan (`jdDraft:`) fərqi: qaralama vərəqin bütöv şəklidir və başqa bölmə / süzgəc açılanda silinə bilirdi;
   seyfdəki xana YALNIZ iki halda silinir:
     * server `safe: true` cavabı verib (dəyər ya jurnaldadır, ya da «Yazılmamış qeydlər» siyahısındadır —
       apps/registrar/journal_unwritten.py) və seyfdəki dəyər göndərilənlə eynidir;
     * müəllim özü xananı əvvəlki dəyərinə qaytarıb.
   Brauzer yaddaşı doludursa xana bu səhifənin yaddaşında (`memory`) qalır və oradan göndərilir; köhnə vərəqin
   qaralaması (`entry.d`) yalnız bütün xanaları təsdiqlənəndən sonra silinir (2026-12-23).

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
    var TIMEOUT_MS = 45000;
    var STUCK_TRIES = 5; // bundan sonra müəllimə deyilir (gündə bir dəfə); qeyd heç vaxt özü silinmir
    var state = { failed: false, busy: false, paused: false };
    var delivered = []; // seyfin jurnala çatdırdığı xanalar (növbəti `jd:vault-changed`ə qədər)
    var memory = {}; // yaddaşa yazılmayan xanalar (açar → qeyd); yazılan kimi silinir
    var told = []; // serverin yazmayıb siyahıda saxladığı xanalar və izahı (növbəti `jd:vault-changed`ə qədər)
    var atLoad = {}; // açar → dəyər: səhifə açılanda seyfdə OLAN qeydlər (əvvəlki səhifədən qalıb)
    var hurried = {}; // bu səhifədən artıq bir dəfə növbəsiz göndərilən qeydlər
    var flying = {}; // sorğusu yolda olan qeydlər

    // SERVER SAATI (2026-12-24): kompüterin saatı səhv ola və iş vaxtı düzələ bilər. Fərq səhifə açılanda ölçülür, serverin
    // hər cavabı ilə dəqiqləşir; qeydin yazıldığı an (`s`) və yaşı bu saatla hesablanır.
    // Kompüterin saatı geri çəkilsə də vaxt geri getmir (brauzerin öz sayğacı, sahib 2026-12-24).
    var clock = 0;
    var known = false; // server saatı heç olmasa bir dəfə ölçülüb
    var steady = null; // server anı − performance.now()

    function ticks() {
        return window.performance && typeof window.performance.now === "function" ? window.performance.now() : null;
    }

    function setClock(offset) {
        known = true;
        clock = offset;
        steady = ticks() === null ? null : Date.now() + clock - ticks();
    }

    function serverNow() {
        return Math.round(Math.max(Date.now() + clock, steady === null ? 0 : steady + ticks()));
    }

    function syncClock(ms) {
        if (Number(ms) > 0) setClock(Number(ms) - Date.now());
    }

    function startClock() {
        var el = root();
        var base = el ? Number(el.getAttribute("data-now")) : 0;
        if (!base) return;
        var anchor = Date.now();
        try {
            var nav = window.performance.getEntriesByType("navigation")[0];
            if (nav && nav.type === "back_forward") return; // köhnə nüsxə ola bilər — ilk cavab dəqiqləşdirər
            if (nav && nav.responseStart > 0) anchor = Math.min(anchor, window.performance.timeOrigin + nav.responseStart);
        } catch (err) { /* köhnə brauzer */ }
        setClock(base * 1000 + 500 - anchor);
    }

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
        if (memory[key]) return memory[key]; // yaddaşdakı köhnə dəyərdən yenidir
        try {
            var entry = JSON.parse(window.localStorage.getItem(key) || "null");
            return entry && typeof entry === "object" && entry.v ? entry : null;
        } catch (err) {
            return null;
        }
    }

    // `d` (silinməyən qaralamanın açarı) yalnız səhifə yaddaşında qalan qeyddə olur: seyfə düşən qeyd qaralamadan asılı
    // deyil. Əvvəl seyfdəki tək qeyd təsdiqlənəndə qaralama silinirdi — sığmayan qeydlərin yeganə nüsxəsi o idi.
    function write(key, entry) {
        try {
            window.localStorage.setItem(key, JSON.stringify(Object.assign({}, entry, { d: undefined })));
            var was = memory[key];
            state.failed = false;
            delete memory[key];
            if (was) release(was.d);
            return true;
        } catch (err) {
            memory[key] = entry;
            state.failed = true; // yaddaş dolu / bağlı — vəziyyət zolağı xəbərdarlıq edir, çıxışda soruşulur
            return false;
        }
    }

    // Bu qaralamadan yaddaşda qalan qeyd yoxdur (hamısı seyfdədir / təsdiqlənib) — onu saxlamağa ehtiyac yoxdur.
    function release(draft) {
        if (draft && !list().some(function (item) { return item.d === draft; })) removeKey(draft);
    }

    function removeKey(key) {
        delete memory[key];
        try {
            window.localStorage.removeItem(key);
        } catch (err) { /* ignore */ }
    }

    function sameBase(was, now, cell) {
        var name = "orig__" + cell in now ? "orig__" : "korig__";
        var seen = String(now[name + cell] || "");
        if (seen === String(was[name + cell] || "")) return true;
        var sent = String(was[name.replace("orig__", "origsent__") + cell] || "").split(";");
        return !!seen && sent.indexOf(seen) >= 0; // öz əvvəlki göndərişimiz çatıb
    }

    function keep(off, kind, cell, value, fields, at, draft) {
        if (!user() || !off || !cell) return false;
        var key = keyOf(off, kind, cell);
        var old = read(key);
        // Eyni dəyər (səhifə açılanda ekrana qaytarılan) — YAZILDIĞI an dəyişmir. Jurnaldakı dəyər arada dəyişibsə
        // müəllim onu görüb YENİDƏN yazıb — bu, yeni qeyddir (2026-12-23).
        var from = draft || (old && old.d); // silinməyən qaralamanın açarı
        if (old && old.v === value && sameBase(old.f || {}, fields || {}, cell)) return write(key, { v: value, f: fields, at: old.at, s: old.s, n: old.n, next: old.next, d: from });
        var picked = at ? Math.round(at + clock) : serverNow();
        return write(key, { v: value, f: fields, at: at || Date.now(), s: picked, d: from });
    }

    // Qeydin yaşı (saniyə): gec çatan köhnə qeyd müəllimin başqa kompüterdə SONRA yazdığını siyahıda əvəz etməsin.
    function ageOf(entry) {
        return Math.max(0, Math.floor((serverNow() - (entry.s || (entry.at || Date.now()) + clock)) / 1000));
    }

    function age(off, kind, cell) {
        var entry = user() ? read(keyOf(off, kind, cell)) : null;
        return entry ? ageOf(entry) : 0;
    }

    function peek(off, kind, cell) {
        return user() ? read(keyOf(off, kind, cell)) : null;
    }

    // Əvvəlki dəyər indicə jurnala düşüb, xana isə sorğu yolda ikən yenidən dəyişib: öz yazımızdan «köhnə» sayılmasın.
    function touch(off, kind, cell) {
        var key = keyOf(off, kind, cell);
        var entry = user() ? read(key) : null;
        if (entry) write(key, Object.assign(entry, { at: Date.now(), s: serverNow() }));
    }

    // `value` verilibsə yalnız eyni dəyər silinir — arada yazılmış yeni qeydə toxunulmur.
    function drop(off, kind, cell, value) {
        if (!user()) return;
        var key = keyOf(off, kind, cell);
        var entry = read(key);
        if (value !== undefined && entry && entry.v !== value) return;
        removeKey(key);
        release(entry && entry.d);
    }

    function list(offering) {
        var out = [];
        var me = user();
        if (!me) return out;
        var keys = [];
        try {
            for (var i = 0; i < window.localStorage.length; i += 1) keys.push(window.localStorage.key(i));
        } catch (err) { /* yaddaş bağlıdır — yalnız `memory` */ }
        Object.keys(memory).forEach(function (key) {
            if (keys.indexOf(key) < 0) keys.push(key);
        });
        keys.forEach(function (key) {
            if (!key || key.indexOf(PREFIX) !== 0) return;
            var bits = key.split(":");
            if (bits.length !== 5) return;
            var entry = read(key);
            if (!entry) {
                if (bits[1] === me) removeKey(key); // oxunmayan qalıq
                return;
            }
            if (bits[1] !== me || (offering && bits[2] !== offering)) return;
            out.push({ key: key, off: bits[2], kind: bits[3], cell: bits[4], v: entry.v, f: entry.f || {}, at: entry.at || 0, s: entry.s, n: entry.n || 0, next: entry.next || 0, d: entry.d });
        });
        return out;
    }

    // ── Köhnə qaralama → seyf ─────────────────────────────────────────────
    // Silinməzdən əvvəl qaralamanın DƏYİŞMİŞ xanaları (dəyər ≠ o anda görünən `orig__`) seyfə köçürülür.
    // `false` — ən azı bir xana yaddaşa yazılmadı: çağıran qaralamanı SİLMİR (`source` — onun açarı, `drop` siləcək).
    function adoptDraft(off, data, source) {
        var safe = true;
        Object.keys(data).forEach(function (name) {
            var mark = name.indexOf("orig__") === 0;
            if (!mark && name.indexOf("korig__") !== 0) return;
            var cell = name.slice(name.indexOf("__") + 2);
            var score = String(data[(mark ? "score__" : "kscore__") + cell] || "");
            var status = mark ? String(data["att__" + cell] || "") : "";
            var seen = String(data[name] || "");
            var value = mark ? (status ? status + "|" + score : "") : score;
            var sent = data[(mark ? "origsent__" : "korigsent__") + cell];
            if (value === seen && !sent) return;
            value = value || "-"; // boşaldılmış xana (journal_cell_state.js `stamp`)
            var kind = mark ? "mark" : "midterm";
            var old = read(keyOf(off, kind, cell));
            if (old && old.at >= (data.__at || 0)) return;
            var fields = {};
            (mark ? ["att__", "score__", "orig__", "origsent__"] : ["kscore__", "korig__", "korigsent__"]).forEach(function (prefix) {
                if (prefix + cell in data) fields[prefix + cell] = data[prefix + cell];
            });
            if (!keep(off, kind, cell, value, fields, data.__at || Date.now() - AGE_MS, source)) safe = false;
        });
        return safe;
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

    // ƏVVƏLKİ SƏHİFƏDƏN QALAN, bu səhifənin xanaya qoya bilmədiyi qeydlər (QA 2026-12-25). «Jurnal başqa yerdə açılıb»dan
    // sonra yenilənən səhifədə belə qeyd 60 san. (hər avtomatik yenilənmədə yenidən 60 san.) gözləyir, xana isə köhnə
    // dəyəri göstərirdi. Yaş həddi vərəqin öz avtomatik yazısı ilə yarışmamaq üçündür; bu qeydləri isə vərəq aparmır
    // (xanada deyil), yazan səhifə də artıq yoxdur — ilk göndərişdə gedir. Bir dəfə: alınmasa adi fasilə qaydası işləyir.
    function strays() {
        var out = {};
        var link = window.EMSJournalVaultLink;
        if (!link || typeof link.waiting !== "function" || link.elsewhere()) return out;
        link.waiting().forEach(function (entry) {
            if (!hurried[entry.key] && atLoad[entry.key] === entry.v) out[entry.key] = true;
        });
        return out;
    }

    // Növbəti göndərişdə gedəcək və ya artıq yolda olan qeydlər — vəziyyət zolağı onlara «yazılır» deyir.
    function soon() {
        var out = {};
        if (state.paused || (window.navigator && window.navigator.onLine === false)) return out;
        Object.keys(strays()).concat(Object.keys(flying)).forEach(function (key) {
            out[key] = true;
        });
        return out;
    }

    function due(now) {
        var early = strays();
        return list().filter(function (entry) {
            if (state.force || early[entry.key]) return !live(entry);
            // Kompüterin saatı irəlidə olub, sonra düzəlibsə «gələcəkdəki» qeyd gözləmir.
            var ripe = entry.at > now || now - entry.at >= AGE_MS;
            return ripe && (now >= entry.next || entry.next > now + MAX_WAIT_MS) && !live(entry);
        });
    }

    function later(entry) {
        var now = read(entry.key);
        if (!now || now.v !== entry.v) return;
        now.n = entry.n + 1;
        now.next = Date.now() + Math.min(MAX_WAIT_MS, EVERY_MS * Math.pow(2, Math.min(10, entry.n)));
        write(entry.key, now);
    }

    // Bu səhifədə AÇIQ olan jurnalın vərəqi və brauzer nişanı (journal_sheet.py: jurnal bir yerdən yazılır). Başqa
    // jurnalın yetim xanaları vərəqsiz gedir — bu səhifə həmin jurnalın səhifəsi deyil, orada `orig__` yoxlaması işləyir.
    function sheet(off, name) {
        var page = document.querySelector(".jd-page[data-offering-id]");
        var field = page && page.getAttribute("data-offering-id") === off ? page.querySelector("input[name='" + name + "']") : null;
        return field ? field.value : "";
    }

    // `extra` — bütün sorğuya qoşulan sahələr (journal_unwritten_banner.js: yazılan səbəb).
    function send(entries, done, extra) {
        var body = new FormData();
        body.append("csrfmiddlewaretoken", (window.EMSCore.getCsrfToken && window.EMSCore.getCsrfToken()) || "");
        if (entries[0].kind === "mark") body.append("action", "save_marks");
        body.append("autosave", "1");
        body.append("page_user", user());
        body.append("until_ms", String(serverNow() + TIMEOUT_MS)); // gec çatan göndəriş yazılmasın (journal_autosave.py)
        ["sheet_ms", "sheet_place"].forEach(function (name) {
            if (sheet(entries[0].off, name)) body.append(name, sheet(entries[0].off, name));
        });
        Object.keys(extra || {}).forEach(function (name) {
            body.append(name, extra[name]);
        });
        entries.forEach(function (entry) {
            hurried[entry.key] = flying[entry.key] = true;
            Object.keys(entry.f).forEach(function (name) {
                body.append(name, entry.f[name]);
            });
            body.append("age__" + entry.cell, String(ageOf(entry)));
            if (entry.s) body.append("chosen__" + entry.cell, String(Math.round(entry.s)));
        });
        var settle = function (data) {
            entries.forEach(function (entry) {
                delete flying[entry.key];
            });
            if (data) syncClock(data.server_now_ms);
            if (!data || typeof data !== "object" || data.safe !== true) {
                entries.forEach(later);
                return done(0, 0, 0, null);
            }
            var unkept = data.unkept_cells || []; // heç yerdə saxlanmayıb — brauzerdə qalır
            // Köhnəlmiş nüsxə (`outdated_cells`) YAZILMAYIB — jurnaldakı daha yeni qeyd düzgündür, ekrana çatdırılmış kimi gəlmir.
            var open = (data.unwritten_cells || []).concat(unkept, data.uncleared_cells || [], data.outdated_cells || []);
            var notes = data.unwritten_notes || {};
            entries.forEach(function (entry) {
                entry.seen = data.server_now_ms; // xananın dəyəri bu anda serverdədir
                if (open.indexOf(entry.cell) < 0) delivered.push(entry);
                else if (notes[entry.cell]) told.push({ kind: entry.kind, cell: entry.cell, note: notes[entry.cell] });
                if (unkept.indexOf(entry.cell) < 0) drop(entry.off, entry.kind, entry.cell, entry.v);
                else later(entry);
            });
            var missed = (data.unwritten_cells || []).length;
            var stayed = (data.uncleared_cells || []).length;
            return done(entries.length - missed - stayed, missed - unkept.length, stayed, data);
        };
        var options = { method: "POST", body: body };
        if (typeof window.AbortController === "function") {
            var control = new window.AbortController(); // ilişən sorğu bütün vərəqlərin növbəsini saxlamasın
            options.signal = control.signal;
            window.setTimeout(function () {
                control.abort();
            }, TIMEOUT_MS);
        }
        window.EMSCore.fetchJSON(url(entries[0]), options).then(settle, function (err) {
            if (err && err.status === 401) state.paused = true; // sessiya bitib — `ems:session-restored` davam etdirir
            // Jurnal başqa yerdə yazılıb: qeydlər seyfdə qalır, səhifə örtülüb yenilənir (journal_sheet_moved.js).
            if (err && err.status === 409 && err.payload && err.payload.code === "moved") {
                document.dispatchEvent(new CustomEvent("jd:autosave-refused", { detail: { code: "moved", status: 409 } }));
            }
            settle(err && err.payload);
        });
    }

    function toast(written, kept, stayed) {
        var el = root();
        if (!el || !window.EMSToast || typeof window.EMSToast.show !== "function") return;
        if (written) window.EMSToast.show((el.getAttribute("data-msg-written") || "").replace("{n}", String(written)), "success", 9000);
        if (kept) window.EMSToast.show((el.getAttribute("data-msg-kept") || "").replace("{n}", String(kept)), "warning", 12000);
        if (stayed) window.EMSToast.show((el.getAttribute("data-msg-uncleared") || "").replace("{n}", String(stayed)), "warning", 12000);
    }

    // Server dəfələrlə təsdiqləməyib (müəllim fənndən çıxarılıb, jurnal ləğv olunub) — səssiz qalmır, gündə bir dəfə deyilir.
    function warnStuck() {
        var el = root();
        var count = list().filter(function (entry) {
            return entry.n >= STUCK_TRIES;
        }).length;
        var text = (el && el.getAttribute("data-msg-stuck")) || "";
        if (!count || !text || !window.EMSToast || typeof window.EMSToast.show !== "function") return;
        var key = "jdVN:" + user();
        var today = new Date(Date.now()).toDateString();
        try {
            if (window.localStorage.getItem(key) === today) return;
            window.localStorage.setItem(key, today);
        } catch (err) { /* yaddaş bağlıdır — yenə də deyilir */ }
        window.EMSToast.show(text.replace("{n}", String(count)), "warning", 30000);
    }

    // «Yazılmamış qeydlər»dəki öz sətirləri eyni ünvana, eyni qaydalarla yenidən göndərilir. `done(yazılan açarlar,
    // serverin cavab vermədiyi xana sayı)`; yazılan sətri server özü bağlayır (journal_unwritten.py `watch`).
    function deliver(entries, extra, done) {
        var queue = [];
        for (var i = 0; i < entries.length; i += CHUNK) queue.push(entries.slice(i, i + CHUNK));
        var written = [];
        var silent = 0;
        var kept = 0;
        (function next() {
            if (!queue.length) {
                toast(written.length, kept);
                return done(written, silent);
            }
            var part = queue.shift();
            return send(
                part,
                function (a, b, c, data) {
                    if (!data) silent += part.length;
                    else {
                        var missed = (data.unwritten_cells || []).concat(data.unkept_cells || [], data.uncleared_cells || []);
                        part.forEach(function (entry) {
                            if (missed.indexOf(entry.cell) < 0) written.push(entry.cell);
                            else kept += 1;
                        });
                    }
                    next();
                },
                extra
            );
        })();
    }

    // Müəllim yazılmayan qeydindən imtina edib — serverdəki öz sətri bağlanır (bağlantı yoxdursa bir neçə dəfə cəhd).
    // `age` — imtinanın yaşı: gec çatanda ondan SONRA yazılan qeydi bağlamır.
    function withdraw(off, kind, cells, tries, at) {
        var el = root();
        var target = el && el.getAttribute("data-withdraw-url");
        if (!target || !cells.length) return;
        at = at || Date.now();
        var pending = "jdW:" + user() + ":" + off + ":" + kind + ":" + at;
        if (!tries) try {
            window.localStorage.setItem(pending, JSON.stringify(cells)); // səhifə bağlansa da imtina çatsın
        } catch (err) { /* yaddaş bağlıdır */ }
        if (!tries) document.dispatchEvent(new CustomEvent("jd:unwritten-closed", { detail: { kind: kind, cells: cells } }));
        var body = new FormData();
        body.append("csrfmiddlewaretoken", (window.EMSCore.getCsrfToken && window.EMSCore.getCsrfToken()) || "");
        body.append("page_user", user()); // hesab dəyişibsə server bağlamır, imtina öz hesabı ilə gedir
        body.append("offering", off);
        body.append("kind", kind);
        body.append("age", String(Math.max(0, Math.floor((Date.now() - at) / 1000))));
        cells.forEach(function (cell) {
            body.append("cell", cell);
        });
        window.EMSCore.fetchJSON(target, { method: "POST", body: body }).then(function (data) {
            if (!data || data.ok !== true) throw new Error("withdraw");
            removeKey(pending);
        }).catch(function () {
            if ((tries || 0) < 5) {
                window.setTimeout(function () {
                    withdraw(off, kind, cells, (tries || 0) + 1, at);
                }, 20000);
            }
        });
    }

    // Əvvəlki səhifədə çatmayan imtinalar (öz təkrar cəhdləri bitəndən sonra); 7 gündən köhnəsi atılır.
    function withdrawPending() {
        var keys = [];
        try {
            for (var i = 0; i < window.localStorage.length; i += 1) keys.push(window.localStorage.key(i));
        } catch (err) { /* yaddaş bağlıdır */ }
        keys.forEach(function (key) {
            var bits = String(key).split(":");
            if (bits[0] !== "jdW" || bits[1] !== user() || bits.length !== 5) return;
            var age = Date.now() - Number(bits[4]);
            if (age < 130000) return;
            var cells = null;
            try {
                cells = JSON.parse(window.localStorage.getItem(key));
            } catch (err) { /* pozuq qeyd */ }
            if (!Array.isArray(cells) || age > 7 * 86400000) removeKey(key);
            else withdraw(bits[2], bits[3], cells, 5, Number(bits[4]));
        });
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
        var stayed = 0;
        (function next() {
            if (!queue.length || state.paused) {
                toast(written, kept, stayed);
                return finish();
            }
            return send(queue.shift(), function (a, b, c) {
                written += a;
                kept += b;
                stayed += c || 0;
                next();
            });
        })();
    }

    // Eyni anda BİR vərəq göndərir (Web Locks; yoxdursa hər vərəq — server eyni dəyəri iki dəfə yazmır).
    // `force` — «Yadda saxla» basılıb: gözləmə müddəti nəzərə alınmır.
    function flush(force) {
        state.force = force === true;
        if (state.busy || state.paused || !user() || !window.EMSCore || !window.EMSCore.fetchJSON) return;
        if (window.navigator && window.navigator.onLine === false) return;
        withdrawPending();
        if (!due(Date.now()).length) return;
        state.busy = true;
        var finish = function () {
            state.busy = false;
            warnStuck();
            // journal_vault_link.js çatan dəyərləri xanaya deyir, journal_savebar.js sayları yeniləyir
            document.dispatchEvent(new CustomEvent("jd:vault-changed", { detail: { delivered: delivered.splice(0), told: told.splice(0) } }));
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
        window.setTimeout(function () {
            flush(true);
        }, 1500); // bağlantı / sessiya qayıdıb — uzun fasilə gözlənilmir
    }

    startClock();
    list().forEach(function (entry) {
        atLoad[entry.key] = entry.v;
    });

    window.EMSJournalUnsent = {
        now: serverNow,
        known: function () {
            return known;
        },
        sync: syncClock,
        peek: peek,
        keep: keep,
        age: age,
        touch: touch,
        drop: drop,
        list: list,
        adoptDraft: adoptDraft,
        flush: flush,
        withdraw: withdraw,
        deliver: deliver,
        soon: soon,
        busy: function () {
            return state.busy;
        },
        failed: function () {
            return state.failed || Object.keys(memory).length > 0;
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
