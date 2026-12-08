/* Jurnal: xananın kilid anı CANLI (sahib 2026-12-07).

   «Müəllim yazdığı q/b 15 dəq sonra düzəldə bilməz … bal dərs sonuna kimi … «—» və i/e 24 saat.» Son an serverdə TƏK
   funksiyadan gəlir (`journal_edit_windows.lock_deadline`) və yazıla bilən xananın vidcet qabığında durur:
   `data-jd-lock-at` (ISO) + `data-jd-lock-next` (kod) + `data-jd-w` (yazılış anı, epoch saniyə). Bu fayl:

   * hər ~20 san. vaxtı keçmiş xananı kilidli görünüşə keçirir (select gizlənir, `data-jd-lock` nişanı çıxır —
     klikdə journal_mark_lock.js izah edir). Xanada yadda saxlanmamış dəyər varsa bazadakı dəyərə (`orig__`)
     qaytarılır — ekranda saxlanmamış dəyər qalmasın (sahib: «bir dəqiqə sonra xana yenidən q/b olmuşdu»);
   * keçmiş tarixə əlavə olunmuş dərsdə (sahib 2026-12-08) kod `backdated`, son an — dərsin açılışı + sərbəst müddət;
   * kilid mətnini CANLI qurur (`text`): «Bu xana kilidlənib: <səbəb>. Siz bunu <gg.aa.iiii ss:dd>-də yazmısınız,
     <N dəqiqə> keçib. Düzəliş üçün RİM-ə müraciət edin.» Şablon formanın `data-jd-lock-tpl-<kod>` atributundadır
     (server — `journal_cell_locks.message_templates`), keçən vaxt göstəriləndə hesablanır; saat qurşağı
     `data-jd-tz`, server saatı ilə fərq `data-jd-now`-dan. Dərsin bitmə / açılış anı sütun başlığındadır
     (`th[data-jd-end]`, `th[data-jd-open]`);
   * avtomatik yadda saxlamanın rədd etdiyi xananı geri qaytarır (`refuse`, journal_grid_autosave.js çağırır);
   * 2026-12-08: vaxtı çatan xana yerində kilidlənməzdən ƏVVƏL səhifə təzə məlumatla açılır (journal_tab_sync.js) —
     başqa vərəqdə yazılmış dəyər köhnə dəyərin üstündə kilidlənmir; mümkün olmayanda (oflayn) yerində kilid.

   CSP/AJAX-safe: inline yoxdur; mətn `textContent`/`title` ilə; hadisələr `EMSDelegate.on`, taymer `EMSReady.once`
   ilə BİR dəfə qurulur, hər tikdə DOM yenidən oxunur (grid yerində yenilənsə də işləyir). */
(function () {
    "use strict";

    var TICK_MS = 20000;
    var FORM = "form[data-jd-lock-url]";
    var BACK = "aıou";
    var WORDS = { 0: "sıfır", 1: "bir", 2: "iki", 3: "üç", 4: "dörd", 5: "beş", 6: "altı", 7: "yeddi", 8: "səkkiz",
        9: "doqquz", 10: "on", 20: "iyirmi", 30: "otuz", 40: "qırx", 50: "əlli" };

    function form(el) {
        return (el && el.closest && el.closest(FORM)) || document.querySelector(FORM);
    }

    function serverNow(f) {
        var base = f ? Number(f.getAttribute("data-jd-now")) : 0;
        if (!f || !base) return Date.now();
        if (f._jdClockOffset === undefined) f._jdClockOffset = base * 1000 - Date.now();
        return Date.now() + f._jdClockOffset;
    }

    function parts(ms, tz) {
        var out = {};
        try {
            new Intl.DateTimeFormat("en-GB", {
                timeZone: tz || "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit",
                hour: "2-digit", minute: "2-digit", hourCycle: "h23",
            }).formatToParts(new Date(ms)).forEach(function (p) { out[p.type] = p.value; });
        } catch (e) {
            var d = new Date(ms);
            out = { day: ("0" + d.getDate()).slice(-2), month: ("0" + (d.getMonth() + 1)).slice(-2),
                year: String(d.getFullYear()), hour: ("0" + d.getHours()).slice(-2), minute: ("0" + d.getMinutes()).slice(-2) };
        }
        return out;
    }

    function stamp(ms, tz) {
        var p = parts(ms, tz);
        return p.day + "." + p.month + "." + p.year + " " + p.hour + ":" + p.minute;
    }

    // Azərbaycan yerlik şəkilçisi (10:14-də, 10:00-da) — journal_cell_locks.az_locative ilə eyni qayda.
    function suffix(ms, tz) {
        var p = parts(ms, tz);
        var n = Number(p.minute) || Number(p.hour);
        var word = n % 10 ? WORDS[n % 10] : WORDS[n ? Math.floor(n / 10) * 10 : 0];
        var vowels = word.match(/[aıoueəiöü]/g) || ["a"];
        return BACK.indexOf(vowels[vowels.length - 1]) >= 0 ? "da" : "də";
    }

    // Keçən vaxt: < 60 dəq. — dəqiqə, < 48 saat — saat (aşağı yuvarlaq), sonra gün (JS kataloqu — djangojs).
    function elapsed(ms) {
        var minutes = Math.max(0, Math.floor(ms / 60000));
        var hours = Math.floor(minutes / 60);
        var days = Math.floor(hours / 24);
        var n = minutes < 60 ? minutes : hours < 48 ? hours : days;
        var text = "%(n)s dəqiqə";
        if (typeof window.npgettext === "function") {
            if (minutes < 60) text = window.npgettext("registrar.journal_lock", "%(n)s dəqiqə", "%(n)s dəqiqə", n);
            else if (hours < 48) text = window.npgettext("registrar.journal_lock", "%(n)s saat", "%(n)s saat", n);
            else text = window.npgettext("registrar.journal_lock", "%(n)s gün", "%(n)s gün", n);
        } else if (minutes >= 60) {
            text = hours < 48 ? "%(n)s saat" : "%(n)s gün";
        }
        return text.replace("%(n)s", String(n));
    }

    function header(cell) {
        var td = cell.closest("td");
        var table = td && td.closest("table");
        var row = table && table.tHead && table.tHead.rows[0];
        return row ? row.cells[td.cellIndex] : null;
    }

    function fill(tpl, values) {
        return tpl.replace(/\{(\w+)\}/g, function (all, key) {
            return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : all;
        });
    }

    // Kilidli / kilidlənəcək xananın canlı mətni; məlumat çatmırsa «» (çağıran köhnə mətni göstərir).
    function text(cell) {
        var f = form(cell);
        if (!f) return "";
        var code = cell.getAttribute("data-jd-lock") || cell.getAttribute("data-jd-lock-next") || "";
        var tz = f.getAttribute("data-jd-tz") || "Asia/Baku";
        var now = serverNow(f);
        var th = header(cell);
        var end = th && Number(th.getAttribute("data-jd-end"));
        var opened = th && Number(th.getAttribute("data-jd-open"));
        var written = Number(cell.getAttribute("data-jd-w"));
        var tplCode = code;
        var when = written * 1000;
        if (code === "backdated") {
            // Keçmiş tarixə əlavə olunmuş dərs (sahib 2026-12-08): an — dərsin açılışı (sütun başlığı).
            if (!opened) return "";
            when = opened * 1000;
        } else if (code === "empty") {
            if (!end) return "";
            when = (opened || end) * 1000;
            if (opened) tplCode = "empty_open";
        } else if (!written || (code === "score" && !end)) {
            return "";
        }
        var tpl = f.getAttribute("data-jd-lock-tpl-" + tplCode);
        if (!tpl) return "";
        return fill(tpl, {
            when: stamp(when, tz),
            when_sfx: suffix(when, tz),
            end: end ? stamp(end * 1000, tz) : "",
            end_sfx: end ? suffix(end * 1000, tz) : "",
            elapsed: elapsed(now - when),
        });
    }

    // «status|bal» (server) → select dəyəri (q/b · i/e · bal · —).
    function selectValue(value) {
        if (!value) return "";
        var bits = String(value).split("|");
        if (bits[0] === "absent") return "qb";
        if (bits[1]) return bits[1];
        return bits[0] === "present" ? "ie" : "";
    }

    function setSelect(select, value) {
        var grid = window.EMSJournalGrid || {};
        if (typeof grid.setSelectValue === "function") grid.setSelectValue(select, value);
        else {
            select.value = value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
        }
    }

    // Xananı bazadakı dəyərə qaytarır; «gördüyüm dəyər» (orig) da bazadakıdır.
    function revert(select, value) {
        var td = select.closest("td");
        var orig = td && td.querySelector("input[data-jd-orig]");
        if (orig && value !== undefined) orig.value = value;
        var target = selectValue(value === undefined ? (orig ? orig.value : "") : value);
        if (select.value !== target) setSelect(select, target);
        return target;
    }

    // Yazıla bilən xananı kilidli görünüşə keçirir (select gizlənir, yerində kilid nişanı).
    function lock(wrapper, code, writtenTs) {
        if (!wrapper || wrapper.hidden) return;
        var select = wrapper.querySelector("select");
        if (!select) return;
        var value = revert(select);
        var label = value === "" ? "—" : value === "qb" ? "q/b" : value === "ie" ? "i/e" : value;
        var span = document.createElement("span");
        span.className = "jd2-ro jd2-ro--locked " + (value === "" ? "jd2-ro--empty" : value === "qb" ? "jd2-ro--qb" : "jd2-ro--ie");
        span.setAttribute("data-jd-lock", code || wrapper.getAttribute("data-jd-lock-next") || "time");
        var written = writtenTs || wrapper.getAttribute("data-jd-w");
        if (written) span.setAttribute("data-jd-w", String(written));
        span.textContent = label;
        select.disabled = true;
        wrapper.hidden = true;
        wrapper.removeAttribute("data-jd-lock-at");
        wrapper.parentNode.insertBefore(span, wrapper.nextSibling);
    }

    function busy(f) {
        var auto = window.EMSJournalAutosave;
        return !!(auto && typeof auto.busy === "function" && f && f.matches("[data-jd-autosave]") && auto.busy(f));
    }

    function due(f) {
        var now = serverNow(f);
        return Array.prototype.filter.call(f.querySelectorAll("[data-jd-lock-at]"), function (wrapper) {
            var at = Date.parse(wrapper.getAttribute("data-jd-lock-at"));
            return at && at <= now;
        });
    }

    // Sahib 2026-12-08: kilidə düşməzdən əvvəl bazadakı dəyəri yoxla — başqa vərəqdə / cihazda dəyişmiş ola bilər.
    // Vaxtı çatan xana varsa səhifə təzə məlumatla açılır (journal_tab_sync.js `beforeLock`); mümkün deyilsə yerində.
    function tick() {
        var pending = [];
        Array.prototype.forEach.call(document.querySelectorAll(FORM), function (f) {
            if (busy(f)) return; // uçuşdakı yazı öz cavabını alsın — növbəti tikdə
            pending = pending.concat(due(f));
        });
        if (!pending.length) return;
        var sync = window.EMSJournalTabSync;
        if (sync && typeof sync.beforeLock === "function" && sync.beforeLock()) return;
        pending.forEach(function (wrapper) {
            lock(wrapper);
        });
    }

    function toast(message) {
        if (!message) return;
        if (window.EMSToast && typeof window.EMSToast.show === "function") window.EMSToast.show(message, "warning", 9000);
    }

    // Server yazmadığı xana (`locked_cells`): bazadakı dəyərə qayıdır; kilid kodudursa kilidli görünüş.
    function refuse(select, info) {
        var wrapper = select.closest(".jd2-semselect") || select.parentElement;
        var timed = ["time", "presence", "score", "empty", "backdated", "legacy", "corrected", "entry", "unsupported_score"];
        if (timed.indexOf(info.code) >= 0) {
            var td = select.closest("td");
            var orig = td && td.querySelector("input[data-jd-orig]");
            if (orig) orig.value = info.value || "";
            var ts = info.written_at ? Math.floor(Date.parse(info.written_at) / 1000) : "";
            lock(wrapper, info.code, ts);
        } else {
            revert(select, info.value || "");
        }
    }

    var api = { text: text, tick: tick, lock: lock, revert: revert, refuse: refuse, selectValue: selectValue,
        toast: toast, suffix: suffix, elapsed: elapsed, stamp: stamp };
    window.EMSJournalCellLock = api;

    if (window.EMSReady && window.EMSDelegate) {
        window.EMSReady(function () {
            var wire = function () {
                // Toxunanda canlı mətn (keçən vaxt indi hesablanır).
                window.EMSDelegate.on("mouseover", "[data-jd-lock]", function (event, cell) {
                    var live = text(cell);
                    if (live) cell.title = live;
                });
                window.setInterval(tick, TICK_MS);
            };
            if (window.EMSReady.once) window.EMSReady.once("journal-cell-lock-timer", wire);
            else wire();
            tick();
        });
    }
})();
