/* Jurnal vərəqi ↔ brauzer seyfi (journal_unsent.js) — sahib 2026-12-23. journal_grid_autosave.js-dən ƏVVƏL yüklənir.
     remember(form, select, confirmed) — dəyişən xananı dərhal seyfə yazır (əvvəlki dəyərə qayıdıbsa silir);
     settled(form, sent, data)         — serverin `safe: true` cavabından sonra göndərilən xanaları seyfdən silir;
     waiting(form)                     — YALNIZ seyfdə olan xanalar (kilidlənib, başqa bölmədədir, bazada dəyər dəyişib):
                                         vəziyyət zolağı onları da «yazılmayıb» sayır;
     undone(form, select, st, value)   — müəllim yazılmayan qeydindən imtina edib → server siyahısındakı sətri bağlanır;
     owns(entry)                       — seyfdəki xananı bu vərəqin öz avtomatik yazısı aparır;
     restore()                         — açılışda seyfdə qalan xanaları ekrana qaytarır. */
(function () {
    "use strict";

    var FORM = "form[data-jd-autosave]";
    var CONTROL = "select[data-jd-semselect], select[data-jd-kscore]";
    var C = window.EMSJournalCell;

    function safe() {
        return window.EMSJournalUnsent || null;
    }

    function kindOf(form) {
        return form.getAttribute("data-jd-draft") === "kollokvium" ? "midterm" : "mark";
    }

    function offering() {
        var page = document.querySelector(".jd-page[data-offering-id]");
        return page ? page.getAttribute("data-offering-id") : "";
    }

    function remember(form, select, confirmed) {
        var store = safe();
        var locks = window.EMSJournalCellLock;
        // Kilid / toqquşma xananı bazadakı dəyərə QAYTARIR — bu, müəllimin qərarı deyil, seyfdəki qeyd qalır.
        if (!store || showing || select.disabled || (locks && locks.reverting && locks.reverting())) return;
        var value = C.value(select);
        var orig = C.orig(select);
        var was = orig && store.peek(offering(), kindOf(form), C.key(select));
        // Eyni qeyd ekrana qaytarılıb — xananı nə vaxt gördüyü də onunla qayıdır (2026-12-24).
        if (was && was.v === C.stamp(select) && was.f && was.f[orig.name] === orig.value) C.sawAs(select, was.f);
        var same = select.value === confirmed || (orig && orig.value === value);
        // Cavabı itmiş göndəriş varsa «geri qaytarma» da, boşaldılmış xana da (`-`) saxlanır (2026-12-23).
        var freeze = window.EMSJournalCellFreeze; // 15 dəqiqə internetsiz də seçilən andan sayılır (2026-12-24)
        if (same && !C.unanswered(select)) {
            store.drop(offering(), kindOf(form), C.key(select));
            if (freeze) freeze.dropped(select);
            return;
        }
        store.keep(offering(), kindOf(form), C.key(select), C.stamp(select), C.fields(select));
        var entry = freeze && store.peek(offering(), kindOf(form), C.key(select));
        if (entry) freeze.chosen(select, entry.s || entry.at);
    }

    function settled(form, sentValues, data) {
        noteMissed(sentValues, data);
        var store = safe();
        if (store && data) store.sync(data.server_now_ms);
        if (!store || !data || data.safe !== true) return;
        var unkept = data.unkept_cells || [];
        sentValues.forEach(function (pair) {
            if (unkept.indexOf(C.key(pair[0])) < 0) store.drop(offering(), kindOf(form), C.key(pair[0]), pair[2] || "-");
        });
    }

    function selectOf(entry) {
        var found = null;
        if (entry.off !== offering()) return found;
        Array.prototype.forEach.call(document.querySelectorAll(FORM), function (form) {
            if (found || kindOf(form) !== entry.kind) return;
            var orig = form.querySelector('input[data-jd-orig][name$="__' + entry.cell + '"]');
            var select = orig ? C.cell(orig).querySelector(CONTROL) : null;
            if (select && !select.disabled) found = select;
        });
        return found;
    }

    // Jurnal başqa vərəqdə açılıb (journal_tab_lock.js): bu vərəqin köhnə dəyərləri nə göndərilir, nə seyfə yazılır.
    function elsewhere() {
        return document.documentElement.classList.contains("jd-tab-locked");
    }

    var listedAt = new WeakMap(); // xana → server onu siyahıya saldığını deyən an

    // «Niyə yazılmayıb, nə etməli» — vəziyyət zolağında göstərilir (journal_savebar.js, sahib 2026-12-25).
    function why(select, text) {
        if (text) C.cell(select).setAttribute("data-jd-why", text);
        else C.cell(select).removeAttribute("data-jd-why");
    }

    // Müəllim bu səhifədə ÖZ əli ilə i/e seçib, xanada isə başqasının yazdığı bal var: bal qalır (sahib 2026-12-25), amma
    // «Yadda saxlanıldı» deyilmir — nə yazılmadığı deyilir. Seyfdən / qaralamadan qayıdan köhnə nüsxə susur (QA 2026-12-26).
    var hand = new WeakMap(); // xana → bu səhifədə əl ilə seçilmiş dəyər
    var missed = new WeakMap(); // serverin cavabı → yazılmayan belə seçimlər

    function noteMissed(sentValues, data) {
        var old = (data && data.outdated_cells) || [];
        if (!old.length) return;
        missed.set(data, sentValues.filter(function (pair) {
            return pair[1] === "ie" && hand.get(pair[0]) === "ie" && old.indexOf(C.key(pair[0])) >= 0;
        }));
    }

    function label(value) {
        return value === "ie" ? "i/e" : value === "qb" ? "q/b" : value || "—";
    }

    // «Soyad Ad: …» — şablon və ya ad yoxdursa "".
    function sentence(form, attr, select, current, rejected) {
        var box = form.querySelector("[data-jd-save-why]");
        var row = select.closest("tr");
        var name = row && row.querySelector("[data-jd-hint-name], .jd2-stu-name");
        var student = name ? name.textContent.replace(/\s+/g, " ").trim() : "";
        var tpl = (box && box.getAttribute(attr)) || "";
        if (!tpl || !student) return "";
        var values = { "{student}": student, "{current}": label(current), "{rejected}": label(rejected) };
        return tpl.replace(/\{(student|current|rejected)\}/g, function (token) { return values[token]; });
    }

    function missedText(form, data) {
        var own = missed.get(data) || [];
        var box = form.querySelector("[data-jd-save-why]");
        var one = own.length === 1 && sentence(form, "data-ie-tpl", own[0][0], C.selectValue(own[0][0], (data.conflict_values || {})[C.key(own[0][0])]), "ie");
        return own.length ? one || ((box && box.getAttribute("data-ie-many")) || "").replace("{n}", String(own.length)) : "";
    }

    // Başqa yerdə dəyişdirilmiş xanaların sayı — müəllimin öz köhnə nüsxəsi sayılmır.
    function conflicts(data) {
        var old = data.outdated_cells || [];
        return (data.conflict_cells || []).filter(function (key) {
            return old.indexOf(key) < 0;
        }).length + (missed.get(data) || []).length;
    }

    // Bir xana toqquşubsa, müəllim həm yazmaq istədiyini, həm bazada qalanı görsün.
    function conflictText(form, sentValues, data) {
        var box = form.querySelector("[data-jd-save-why]");
        var count = conflicts(data);
        if (count && count === (missed.get(data) || []).length) return missedText(form, data) || C.message(form, "partial").replace("{n}", String(count));
        var fallback = C.message(form, "conflict").replace("{n}", String(count));
        if (count !== 1 || !box || !box.dataset.current || !box.dataset.rejected) return fallback;
        var key = (data.conflict_cells || []).find(function (id) {
            return (data.outdated_cells || []).indexOf(id) < 0;
        });
        var sent = sentValues.find(function (pair) { return C.key(pair[0]) === key; });
        if (!sent || !data.unwritten_notes || !data.unwritten_notes[key] ||
            !Object.prototype.hasOwnProperty.call(data.conflict_values || {}, key)) return fallback;
        var current = C.selectValue(sent[0], data.conflict_values[key]);
        return sentence(form, "data-one-tpl", sent[0], current, sent[1]) || box.dataset.current + " · " + label(current) + "  /  " + box.dataset.rejected + " · " + label(sent[1]);
    }

    // Server yazmayıb, siyahıya salıb və xana bazadakı dəyərə qayıdıb — zolaq «hamısı yazılıb» deməsin.
    function refused(st, sentValues, data) {
        var kept = (data && data.unwritten_cells) || [];
        var notes = (data && data.unwritten_notes) || {};
        var old = (data && data.outdated_cells) || [];
        sentValues.forEach(function (pair) {
            why(pair[0], notes[C.key(pair[0])]);
            // Müəllim bu xanaya sonra başqa qeyd yazıb: gələn köhnə nüsxədir, jurnaldakı düzgündür — xəbərdarlıq yoxdur.
            if (old.indexOf(C.key(pair[0])) >= 0) C.cell(pair[0]).classList.remove("jd-cell--conflict");
            if (kept.indexOf(C.key(pair[0])) >= 0) {
                st.refused.add(pair[0]);
                listedAt.set(pair[0], Date.now());
            }
            else st.refused.delete(pair[0]);
        });
        var form = sentValues.length && sentValues[0][0].closest(FORM);
        var text = form && data ? missedText(form, data) : "";
        if (text && window.EMSToast && typeof window.EMSToast.show === "function") window.EMSToast.show(text, "warning", 9000);
    }

    function owns(entry) {
        if (elsewhere()) return false;
        var select = selectOf(entry);
        var auto = window.EMSJournalAutosave;
        if (!select || !auto) return false;
        if (C.orig(select).value === entry.v && !C.unanswered(select)) {
            safe().drop(entry.off, entry.kind, entry.cell, entry.v); // artıq jurnaldadır
            return true;
        }
        return C.stamp(select) === entry.v && !auto.state(select.closest(FORM)).stopped;
    }

    var placing = false;
    var showing = false;

    // Qeydi ekrandakı xanaya qoyur (`true` — xana artıq bu dəyərdədir). Bazada dəyər arada dəyişibsə toxunulmur.
    function place(entry) {
        var select = selectOf(entry);
        if (!select) return false;
        if (C.stamp(select) === entry.v) return true;
        var orig = C.orig(select);
        var seen = String(entry.f[orig.name] || "");
        var sent = String(entry.f[orig.name.replace("orig__", "origsent__")] || "").split(";");
        if (orig.value !== seen && (orig.value ? sent.indexOf(orig.value) < 0 : sent.indexOf("-") < 0)) return false; // «-» = cavabı itən öz silməyim (Midterm)
        var target = C.selectValue(select, entry.v);
        var known = Array.prototype.some.call(select.options, function (option) {
            return option.value === target;
        });
        if (!known) return false;
        select.value = target;
        C.sawAs(select, entry.f);
        C.pickedAs(select, entry.f); // müəllimin seçdiyi an qeydlə birlikdə qayıdır
        // Səhifə arada ilk göndərişin dəyərini alıb. İkinci seçimin vaxtı
        // və cavabsız göndəriş birlikdə getməlidir (eyni dəyər başqa cihazdan da gələ bilər).
        if (orig.value !== seen) C.rememberSent(select, orig.value);
        var att = entry.v.indexOf("clear") === 0 && C.cell(select).querySelector("[data-jd-sem-att]");
        if (att) att.value = "clear";
        placing = true; // müəllimin yeni seçimi deyil (journal_reason_gate.js)
        try {
            select.dispatchEvent(new Event("change", { bubbles: true }));
        } finally {
            placing = false;
        }
        return true;
    }

    // Qoyula bilməyəni seyf özü göndərir — server toqquşmanı görüb siyahıda saxlayır.
    function restore() {
        var store = safe();
        if (store) store.list(offering()).forEach(place);
    }

    function waiting(form) {
        var store = safe();
        if (!store) return [];
        var forms = Array.prototype.slice.call(document.querySelectorAll(FORM));
        return store.list(offering()).filter(function (entry) {
            var home = forms.filter(function (item) {
                return kindOf(item) === entry.kind;
            })[0];
            if (form && form !== (home || forms[0])) return false;
            var select = selectOf(entry);
            return !select || (C.stamp(select) !== entry.v && C.orig(select).value !== entry.v);
        });
    }

    // «İmtina et» / xananı əvvəlki dəyərinə qaytarmaq: RİM siyahıdan ləğv edilmiş qeydi jurnala yazmasın.
    // Yalnız bu vərəqin bildiyi sətir bağlanır: sonradan başqa cihazda yazılan qeyd siyahıda qalır (`at`).
    var gone = {};

    function undone(form, select, st, confirmed) {
        var locks = window.EMSJournalCellLock;
        if (!locks || !locks.reverting || !locks.reverting()) {
            st.refused.delete(select); // müəllim xananı yenidən yazır — köhnə işarə qalmasın
            C.cell(select).classList.remove("jd-cell--conflict");
        }
        if (select.value !== confirmed || (locks && locks.reverting && locks.reverting())) return;
        if (!st.held.has(select) && !st.parked.has(select)) return;
        st.held.delete(select);
        st.parked.delete(select);
        var kind = kindOf(form);
        var at = listedAt.get(select);
        var group = kind + ":" + (at || "");
        if (!gone[group]) {
            gone[group] = [];
            window.setTimeout(function () {
                var cells = gone[group];
                delete gone[group];
                if (safe()) safe().withdraw(offering(), kind, cells, 0, at);
            }, 0);
        }
        gone[group].push(C.key(select));
    }

    // Göndərilən dəyər jurnaldadır, amma sorğu yolda ikən müəllim xananı yenidən dəyişib.
    function touch(form, select) {
        if (safe()) safe().touch(offering(), kindOf(form), C.key(select));
    }

    // Vərəqin öz yazısı dayanıb, qeydi seyf çatdırıb: vərəq «gördüyüm dəyər»i yeniləyir — sonrakı düzəliş müəllimin öz
    // yazısı ilə toqquşma sayılmasın (2026-12-24).
    document.addEventListener("jd:vault-changed", function (event) {
        var auto = window.EMSJournalAutosave;
        ((event.detail && event.detail.delivered) || []).forEach(function (entry) {
            var select = entry.v === "-" ? null : selectOf(entry);
            if (!select || !auto) return;
            if (C.value(select) === entry.v) {
                C.refreshOrig(select, entry.v, entry.seen);
                C.forgetSent(select);
                auto.state(select.closest(FORM)).saved.set(select, select.value);
            } else if (C.value(select) === C.orig(select).value) {
                // Xana bu səhifədə toxunulmayıb: çatdırılan qeyd ekrana gəlir. Seçimdə belə dəyər yoxdursa xana olduğu
                // kimi qalır — «cavabsız göndəriş» izi qoyulmur ki, köhnə ekran dəyəri yeni seçim kimi getməsin.
                shown(select, entry, auto);
            } else C.rememberSent(select, entry.v);
        });
    });

    // Seyf qeydi jurnala çatdırıb, ekranda isə hələ bazanın əvvəlki dəyəri durur (qeyd xanaya qoyula bilməmişdi).
    // Ekran çatdırılan dəyərə çəkilir: köhnə dəyər «müəllimin yeni seçimi» kimi geri göndərilməsin (QA 2026-12-25).
    function shown(select, entry, auto) {
        var target = C.selectValue(select, entry.v);
        var known = Array.prototype.some.call(select.options, function (option) {
            return option.value === target;
        });
        if (!known) return false;
        var st = auto.state(select.closest(FORM));
        select.value = target;
        st.saved.set(select, target);
        placing = showing = true; // ekranın düzəlişidir: seyfə toxunulmur (orada daha yeni qeyd ola bilər)
        try {
            select.dispatchEvent(new Event("change", { bubbles: true }));
        } finally {
            placing = showing = false;
        }
        C.refreshOrig(select, entry.v, entry.seen);
        C.forgetSent(select);
        st.saved.set(select, select.value);
        st.refused.delete(select);
        C.cell(select).classList.remove("jd-cell--conflict", "jd-cell--unwritten"); // qeyd jurnaldadır — qırmızı çərçivə qalmasın
        return true;
    }

    function age(form, select) {
        var store = safe();
        return store ? store.age(offering(), kindOf(form), C.key(select)) : 0;
    }

    function kept(form, select) {
        var store = safe();
        return !!(store && store.peek(offering(), kindOf(form), C.key(select)));
    }

    // Gec gedən və ya kilidinə az qalan qeyd: yaşı və SEÇİLMƏ anı (server saatı) — server yolda keçən vaxtı müəllimin
    // gecikməsi saymır (2026-12-24).
    function stampAge(body, form, select) {
        var store = safe();
        var lock = window.EMSJournalCellLock;
        var entry = store && store.peek(offering(), kindOf(form), C.key(select));
        var late = age(form, select);
        if (!entry || !(C.unanswered(select) || late > 60 || (lock && typeof lock.soon === "function" && lock.soon(select)))) return;
        body.append("age__" + C.key(select), String(late));
        if (entry.s) body.append("chosen__" + C.key(select), String(Math.round(entry.s)));
    }

    function now() {
        var store = safe();
        return store ? store.now() : Date.now();
    }

    // SEÇİLMƏ ANI (sahib 2026-12-25): dəyişiklik müəllimin öz hərəkətindən (toxunuş / klaviatura) dərhal sonra gəlibsə
    // xanaya server saatı ilə yazılır. Toplu doldurma (`jdBulkFill`), seyfin / qaralamanın bərpası və kilidin
    // qaytardığı dəyər seçim sayılmır — onlar köhnə vərəqdən gəlib mövcud qeydi əvəz edə bilməz.
    var GESTURE_MS = 1500;
    var gestureAt = -GESTURE_MS;
    var gestureBulk = false;

    function ticks() {
        return window.performance && typeof window.performance.now === "function" ? window.performance.now() : Date.now();
    }

    ["pointerdown", "mousedown", "touchstart", "keydown"].forEach(function (name) {
        document.addEventListener(name, function (event) {
            gestureAt = ticks();
            gestureBulk = !!(event.target && event.target.closest && event.target.closest("[data-jd-bulk]"));
        }, true);
    });

    document.addEventListener("change", function (event) {
        var select = event.target;
        if (!select || !select.matches || !select.matches(CONTROL) || placing) return;
        var locks = window.EMSJournalCellLock;
        var bulk = gestureBulk || document.documentElement.hasAttribute("data-jd-bulk-fill");
        var own = !bulk && !(locks && locks.reverting && locks.reverting()) && (event.isTrusted || ticks() - gestureAt <= GESTURE_MS);
        C.picked(select, own ? Math.round(now()) : "");
        if (own) hand.set(select, select.value);
        else hand.delete(select);
    }, true);

    window.EMSJournalVaultLink = { placing: function () { return placing; }, now: now, offering: offering, selectOf: selectOf, place: place, elsewhere: elsewhere, conflicts: conflicts, conflictText: conflictText, refused: refused, age: age, kept: kept, stampAge: stampAge, touch: touch, waiting: waiting, undone: undone, remember: remember, settled: settled, owns: owns, restore: restore };
})();
