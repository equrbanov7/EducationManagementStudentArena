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
   * 2026-12-08: vaxtı çatan xana kilidləndikdən sonra səhifə təzə məlumatla açılır (journal_tab_sync.js) —
     başqa vərəqdə yazılmış dəyər görünsün;
   * sahib 2026-12-18 («15 dəq. olar-olmaz bloklansın … server rədd edir, amma müəllim deyir dəyişmişik»):
     - avtomatik yadda saxlamadan sonra xananın son anı serverin cavabından YENİLƏNİR (`update`, `cell_locks`) —
       əvvəl «—»-dən q/b edilən xana səhifənin köhnə «—» müddətini (24 saat) saxlayır, 15 dəq. sonra açıq qalırdı;
     - xana son andan `EARLY_MS` əvvəl, dəqiq taymerlə (`arm`) bağlanır; siyahı açıq olsa da, reload gözlənmir —
       yalnız göndərilməmiş dəyəri olan xana əvvəl göndərilir (sonra serverin cavabı ilə kilid);
     - vaxtı çatmış xanaya toxunanda (mousedown / touchstart / focus) siyahı açılmazdan əvvəl kilidlənir.
   * sahib 2026-12-18 («müəllim səbəbini görsün … kiçik modal açılsın, 15 dəq. keçib»): toxunuşla kilidlənən xana
     dərhal izah dialoqunu açır (journal_mark_lock.js `explain`, «… yazmısınız, N dəqiqə keçib»); müəllimin son
     2 dəqiqədə toxunduğu xana taymerlə kilidlənəndə isə səbəb toast kimi görünür (`notify`).

   CSP/AJAX-safe: inline yoxdur; mətn `textContent`/`title` ilə; hadisələr `EMSDelegate.on`, taymer `EMSReady.once`
   ilə BİR dəfə qurulur, hər tikdə DOM yenidən oxunur (grid yerində yenilənsə də işləyir). */
(function () {
    "use strict";

    var TICK_MS = 5000;
    var EARLY_MS = 3000; // göndəriş yolda ikən son an keçməsin — xana serverdən bir az əvvəl bağlanır
    var armTimer = 0;
    var reverting = false;
    var refreshWanted = false; // xana yerində kilidlənib, təzə məlumatla reload hələ gözləyir
    var TOUCH_MS = 120000; // müəllimin son toxunuşu bu qədər təzədirsə, taymer kilidi səbəbi toast ilə deyir
    var lastTouch = { el: null, at: 0 };
    // Midterm/kollokvium forması (`data-jd-lock-timer`, QA 2026-12-18) da: müəllim xanası yazılandan 15 dəq. sonra donur.
    var FORM = "form[data-jd-lock-url], form[data-jd-lock-timer]";
    var BACK = "aıou";
    var WORDS = { 0: "sıfır", 1: "bir", 2: "iki", 3: "üç", 4: "dörd", 5: "beş", 6: "altı", 7: "yeddi", 8: "səkkiz",
        9: "doqquz", 10: "on", 20: "iyirmi", 30: "otuz", 40: "qırx", 50: "əlli" };

    function form(el) {
        return (el && el.closest && el.closest(FORM)) || document.querySelector(FORM);
    }

    // Server saatı. `data-jd-now` (saniyə) forma render olunanda yazılır; anı ilk JS çağırışına yox, cavabın gəldiyi ana
    // bağlanır (navigation timing) və saniyə kəsri yuxarı yuvarlaqlanır — təxmin gec yox, bir az ERKƏN tərəfdə qalır.
    // Hər avtomatik yazı cavabı (`server_now_ms`) saatı dəqiqləşdirir (`syncClock`, QA 2026-12-18).
    function serverNow(f) {
        var base = f ? Number(f.getAttribute("data-jd-now")) : 0;
        if (!f || !base) return Date.now();
        if (f._jdClockOffset === undefined) {
            var anchor = Date.now();
            try {
                var nav = window.performance && window.performance.getEntriesByType
                    ? window.performance.getEntriesByType("navigation")[0] : null;
                if (nav && nav.responseStart > 0 && window.performance.timeOrigin) {
                    anchor = Math.min(anchor, window.performance.timeOrigin + nav.responseStart);
                }
            } catch (err) { /* köhnə brauzer — ilk çağırış anı */ }
            f._jdClockOffset = base * 1000 + 999 - anchor;
            steady(f, Date.now() + f._jdClockOffset);
        }
        // Kompüterin saatı geri çəkilsə də vaxt geri getmir: brauzerin öz sayğacı ilə müqayisə (sahib 2026-12-24).
        return Math.max(Date.now() + f._jdClockOffset, f._jdSteady ? f._jdSteady + window.performance.now() : 0);
    }

    function steady(f, serverMs) {
        if (window.performance && typeof window.performance.now === "function") f._jdSteady = serverMs - window.performance.now();
    }

    function syncClock(f, serverMs) {
        if (!f || !serverMs) return;
        var offset = Number(serverMs) - Date.now();
        if (f._jdClockOffset === undefined || offset > f._jdClockOffset) {
            f._jdClockOffset = offset;
            steady(f, Number(serverMs));
        }
        arm();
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
        // Xana serverdən EARLY_MS tez bağlanır: 14:57-də «14 dəqiqə», 23:59:57-də «23 saat» yazmasın (QA 2026-12-18).
        var minutes = Math.max(0, Math.floor((ms + EARLY_MS + 2000) / 60000));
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
        thaw(select.closest(".jd2-semselect"));
        var td = select.closest("td");
        var orig = td && td.querySelector("input[data-jd-orig]");
        if (orig && value !== undefined) orig.value = value;
        var raw = value === undefined ? (orig ? orig.value : "") : value;
        var target = select.matches("[data-jd-kscore]") ? String(raw || "") : selectValue(raw); // Midterm: sadəcə bal
        putBack(select, target);
        return target;
    }

    function putBack(select, target) {
        if (select.value === target) return;
        reverting = true; // seyf (journal_unsent.js) bunu müəllimin qərarı saymasın
        try {
            setSelect(select, target);
        } finally {
            reverting = false;
        }
    }

    // journal_cell_freeze.js: göndərilməmiş dəyəri olan xana seçilmiş dəyərlə bağlı saxlanır.
    function freeze() {
        return window.EMSJournalCellFreeze || null;
    }

    function thaw(wrapper) {
        if (wrapper && freeze()) freeze().thaw(wrapper);
    }

    // Yazıla bilən xananı kilidli görünüşə keçirir (select gizlənir, yerində kilid nişanı).
    // Açıq siyahını bağla (kilidlənən xananın menyusu ekranda qalmasın; Bootstrap disabled düyməni özü bağlamır).
    function closeMenu(wrapper) {
        Array.prototype.forEach.call(wrapper.querySelectorAll("[aria-expanded='true']"), function (toggle) {
            var dd = window.bootstrap && window.bootstrap.Dropdown;
            var inst = dd && typeof dd.getInstance === "function" ? dd.getInstance(toggle) : null;
            if (inst && typeof inst.hide === "function") inst.hide();
            toggle.setAttribute("aria-expanded", "false");
        });
        Array.prototype.forEach.call(wrapper.querySelectorAll(".dropdown-menu.show"), function (menu) {
            menu.classList.remove("show");
        });
    }

    // Kilid nişanı: vidcetin yerində görünən dəyər.
    function badge(wrapper, value, code, writtenTs) {
        closeMenu(wrapper);
        var label = value === "" ? "—" : value === "qb" ? "q/b" : value === "ie" ? "i/e" : value;
        var span = document.createElement("span");
        span.className = "jd2-ro jd2-ro--locked " + (value === "" ? "jd2-ro--empty" : value === "qb" ? "jd2-ro--qb" : "jd2-ro--ie");
        span.setAttribute("data-jd-lock", code || wrapper.getAttribute("data-jd-lock-next") || "time");
        var written = writtenTs || wrapper.getAttribute("data-jd-w");
        if (written) span.setAttribute("data-jd-w", String(written));
        span.textContent = label;
        wrapper.parentNode.insertBefore(span, wrapper.nextSibling);
        return span;
    }

    function lock(wrapper, code, writtenTs) {
        thaw(wrapper);
        if (!wrapper || wrapper.hidden) return;
        var select = wrapper.querySelector("select");
        if (!select) return;
        var span = badge(wrapper, revert(select), code, writtenTs);
        select.disabled = true;
        wrapper.hidden = true;
        wrapper.removeAttribute("data-jd-lock-at");
        return span;
    }

    // Vaxtı bitmiş xananı bağlayır: göndərilməmiş dəyər varsa o ekranda qalır, yoxdursa bazadakı dəyər görünür.
    function shut(wrapper) {
        var hold = freeze();
        if (hold && hold.pending(wrapper)) return hold.hold(wrapper);
        return lock(wrapper);
    }

    // Kilidlənən xananın SƏBƏBİ müəllimə (sahib 2026-12-18): `modal` — izah dialoqu (RİM-ə müraciət düyməsi ilə),
    // yoxsa toast. Midterm forması (müraciət keçidi yoxdur) həmişə toast.
    function notify(span, modal) {
        if (!span) return;
        var mark = window.EMSJournalMarkLock;
        if (modal && mark && typeof mark.explain === "function" && span.closest("form[data-jd-lock-url]")) {
            mark.explain(span);
            return;
        }
        toast(message(span));
    }

    // Taymer kilidindən sonra səhifə adətən təzə məlumatla yenidən açılır (journal_tab_sync.js) — toast itir. Ona görə
    // səbəb sessionStorage-də saxlanır və yenidən açılan səhifədə həmin xananın izah dialoqu açılır (QA 2026-12-18).
    var NOTICE_KEY = "jdLockNotice";
    var NOTICE_MS = 300000;

    function cellKey(span) {
        var td = span.closest("td");
        var row = span.closest("tr[data-jd-enrollment]");
        var table = span.closest("table");
        var head = table && table.tHead && table.tHead.rows[0];
        var th = td && head ? head.cells[td.cellIndex] : null;
        var page = document.querySelector(".jd-page");
        return {
            off: page ? page.getAttribute("data-offering-id") || "" : "",
            lesson: th && th.id ? th.id : "",
            enr: row ? row.getAttribute("data-jd-enrollment") || "" : "",
        };
    }

    function keep(span, message) {
        try {
            var key = cellKey(span);
            key.msg = message;
            key.at = Date.now();
            window.sessionStorage.setItem(NOTICE_KEY, JSON.stringify(key));
        } catch (err) { /* storage yoxdursa toast kifayətdir */ }
    }

    function replay() {
        var saved = null;
        try {
            saved = JSON.parse(window.sessionStorage.getItem(NOTICE_KEY) || "null");
            window.sessionStorage.removeItem(NOTICE_KEY);
        } catch (err) { return; }
        var page = document.querySelector(".jd-page");
        if (!saved || !page || saved.off !== page.getAttribute("data-offering-id") || !(Date.now() - saved.at < NOTICE_MS)) return;
        var th = saved.lesson ? document.getElementById(saved.lesson) : null;
        var row = null;
        Array.prototype.forEach.call(document.querySelectorAll("tr[data-jd-enrollment]"), function (tr) {
            if (!row && tr.getAttribute("data-jd-enrollment") === saved.enr) row = tr;
        });
        var td = th && row ? row.cells[th.cellIndex] : null;
        var span = td ? td.querySelector("[data-jd-lock]") : null;
        var mark = window.EMSJournalMarkLock;
        if (span && mark && typeof mark.explain === "function" && span.closest("form[data-jd-lock-url]")) mark.explain(span);
        else if (saved.msg) toast(saved.msg);
    }

    function message(span) {
        var f = form(span);
        var code = span.getAttribute("data-jd-lock") || "time";
        var why = text(span) || (f && (f.getAttribute("data-jd-lock-msg-" + code) || f.getAttribute("data-jd-lock-msg-time"))) || "";
        var note = span.getAttribute("data-jd-pending");
        return note ? why + " " + note : why;
    }

    function touched(wrapper) {
        return lastTouch.el === wrapper && Date.now() - lastTouch.at < TOUCH_MS;
    }

    function remember(event, wrapper) {
        lastTouch = { el: wrapper, at: Date.now() };
    }

    function isDue(wrapper, now) {
        var at = Date.parse(wrapper.getAttribute("data-jd-lock-at") || "");
        return !!at && at - EARLY_MS <= now;
    }

    // RİM «Data bərpası» (kilidi keçir): taymer bu formaya toxunmur (QA 2026-12-18).
    function override(f) {
        return !!(f && f.hasAttribute("data-jd-full-edit-override"));
    }

    // Yazısı yolda olan forma — cavab gəlsin (`update` / `locked_cells`), xana zorla bağlanmasın (QA 2026-12-18).
    function inflight(wrapper) {
        var auto = window.EMSJournalAutosave;
        var f = wrapper.closest("form[data-jd-autosave]");
        if (!auto || !f || typeof auto.state !== "function") return false;
        return !!auto.state(f).inflight;
    }

    function due(f) {
        if (override(f)) return [];
        var now = serverNow(f);
        return Array.prototype.filter.call(f.querySelectorAll("[data-jd-lock-at]"), function (wrapper) {
            return isDue(wrapper, now);
        });
    }

    // Xanada hələ göndərilməmiş dəyər var (avtomatik yazı işləyir) — əvvəl getsin, kilidi serverin cavabı verir.
    function dirty(wrapper) {
        var auto = window.EMSJournalAutosave;
        var f = wrapper.closest("form[data-jd-autosave]");
        var select = wrapper.querySelector("select");
        if (!auto || !f || !select || typeof auto.changed !== "function" || typeof auto.state !== "function") return false;
        var st = auto.state(f);
        return !st.stopped && auto.changed(f, st).indexOf(select) >= 0;
    }

    // Növbəti son ana dəqiq taymer (5 san.-lik tik yalnız ehtiyatdır).
    function arm() {
        window.clearTimeout(armTimer);
        var next = Infinity;
        Array.prototype.forEach.call(document.querySelectorAll(FORM), function (f) {
            if (override(f)) return;
            var now = serverNow(f);
            Array.prototype.forEach.call(f.querySelectorAll("[data-jd-lock-at]"), function (wrapper) {
                if (freeze() && freeze().held(wrapper)) return; // artıq bağlıdır — 5 san.-lik tik bəsdir
                var at = Date.parse(wrapper.getAttribute("data-jd-lock-at") || "");
                if (at) next = Math.min(next, at - EARLY_MS - now);
            });
        });
        if (next < TICK_MS) armTimer = window.setTimeout(tick, Math.max(250, next + 50));
    }

    // Sahib 2026-12-18: vaxtı çatan xana DƏRHAL yerində kilidlənir (siyahı açıq olsa da); sonra səhifə təzə məlumatla
    // açılır (journal_tab_sync.js `beforeLock` — başqa vərəqin dəyəri görünsün). Göndərilməmiş dəyəri olan xana
    // əvvəl göndərilir (`beforeLock` → flush); reload / göndəriş mümkün deyilsə (oflayn) o da yerində kilidlənir.
    function tick() {
        var pending = [];
        Array.prototype.forEach.call(document.querySelectorAll(FORM), function (f) {
            // Yazı yolda olsa da vaxtı çatan TOXUNULMAMIŞ xana bağlanır; göndərilən / göndərilməmiş xana (`dirty`) öz
            // cavabını gözləyir — cavab `update` ilə yeni son anı və ya `locked_cells` ilə kilidi gətirir.
            pending = pending.concat(due(f));
        });
        var sync = window.EMSJournalTabSync;
        var canSync = !!(sync && typeof sync.beforeLock === "function");
        if (pending.length) {
            // Bağlı saxlanan xananın taleyi bilinib (yazılıb / siyahıya düşüb) — adi kilid; hələ gözləyirsə toxunulmur.
            var waiting = freeze() ? freeze().sift(pending) : pending.filter(dirty);
            var told = null;
            var close = function (wrapper) {
                var recent = touched(wrapper);
                var span = freeze() && waiting.indexOf(wrapper) >= 0 ? freeze().hold(wrapper) : lock(wrapper);
                if (recent && !told && span) {
                    told = span;
                    notify(span, false);
                }
            };
            pending.forEach(function (wrapper) {
                if (freeze() || waiting.indexOf(wrapper) < 0) close(wrapper);
            });
            var deferred = canSync && sync.beforeLock();
            if (deferred && told) keep(told, message(told)); // reload gəlir — izah yeni səhifədə
            if (!deferred && !freeze()) waiting.forEach(function (wrapper) {
                if (!inflight(wrapper)) close(wrapper);
            });
            refreshWanted = deferred; // reload gözləyir (pəncərə açıq, yazı gedir) — növbəti tiklərdə yenə cəhd
        } else if (refreshWanted && canSync) {
            refreshWanted = sync.beforeLock();
        }
        arm();
    }

    // Avtomatik yadda saxlamanın cavabı (`cell_locks`): yazılmış xananın serverdəki YENİ son anı.
    function update(select, info) {
        var wrapper = select && (select.closest(".jd2-semselect") || select.parentElement);
        thaw(wrapper);
        if (!wrapper || wrapper.hidden || !info) return;
        if (freeze()) freeze().settled(wrapper);
        if (info.lock_at) {
            wrapper.setAttribute("data-jd-lock-at", info.lock_at);
            wrapper.setAttribute("data-jd-lock-next", info.lock_next || "time");
        } else {
            wrapper.removeAttribute("data-jd-lock-at");
            wrapper.removeAttribute("data-jd-lock-next");
        }
        if (info.written_ts) wrapper.setAttribute("data-jd-w", String(info.written_ts));
    }

    var SOON_MS = 60000;

    // Xananın son anına 1 dəqiqədən az qalıb (avtomatik yazı onu debounce-suz göndərir).
    function soon(select) {
        var wrapper = select && select.closest(".jd2-semselect[data-jd-lock-at]");
        if (!wrapper) return false;
        var at = Date.parse(wrapper.getAttribute("data-jd-lock-at") || "");
        return !!at && at - serverNow(form(wrapper)) < SOON_MS;
    }

    // Vaxtı çatmış xanaya toxunuş — siyahı açılmazdan əvvəl kilid.
    function guard(event, wrapper) {
        // EMSDelegate eyni hadisə+seçici üçün yalnız BİR işləyici saxlayır — toxunuş burada yadda saxlanır.
        if (wrapper) remember(event, wrapper);
        if (!wrapper || wrapper.hidden || override(form(wrapper)) || !isDue(wrapper, serverNow(form(wrapper)))) return;
        if (!freeze() && dirty(wrapper)) return;
        var span = shut(wrapper);
        if (event && typeof event.preventDefault === "function" && event.type !== "focusin") event.preventDefault();
        if (event && typeof event.stopPropagation === "function") event.stopPropagation();
        notify(span, event && event.type !== "focusin");
    }

    function toast(message) {
        if (!message) return;
        if (window.EMSToast && typeof window.EMSToast.show === "function") window.EMSToast.show(message, "warning", 9000);
    }

    // Server yazmadığı xana (`locked_cells`): bazadakı dəyərə qayıdır; kilid kodudursa kilidli görünüş.
    function refuse(select, info) {
        var wrapper = select.closest(".jd2-semselect") || select.parentElement;
        thaw(wrapper);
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

    var api = { reverting: function () { return reverting; }, text: text, tick: tick, lock: lock, revert: revert, refuse: refuse, selectValue: selectValue,
        toast: toast, notify: notify, remember: remember, replay: replay, suffix: suffix, elapsed: elapsed, stamp: stamp, update: update, arm: arm, guard: guard, soon: soon, syncClock: syncClock, serverNow: serverNow,
        badge: badge, header: header, override: override, putBack: putBack,
        due: function (wrapper) { return isDue(wrapper, serverNow(form(wrapper))); },
        close: function (wrapper, modal) { notify(shut(wrapper), modal); } };
    window.EMSJournalCellLock = api;

    if (window.EMSReady && window.EMSDelegate) {
        window.EMSReady(function () {
            var wire = function () {
                // Toxunanda canlı mətn (keçən vaxt indi hesablanır).
                window.EMSDelegate.on("mouseover", "[data-jd-lock]", function (event, cell) {
                    var live = text(cell);
                    if (live) cell.title = live;
                });
                ["mousedown", "touchstart", "focusin"].forEach(function (type) {
                    window.EMSDelegate.on(type, ".jd2-semselect[data-jd-lock-at]", guard);
                });
                window.setInterval(tick, TICK_MS);
                window.setTimeout(replay, 400); // kilidə görə yenidən açılıbsa səbəbi göstər
            };
            if (window.EMSReady.once) window.EMSReady.once("journal-cell-lock-timer", wire);
            else wire();
            tick();
        });
    }
})();
