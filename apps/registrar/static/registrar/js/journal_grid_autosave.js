/* Jurnalın AVTOMATİK yadda saxlanması (sahib 2026-10-14: «yadda saxla click etməyi unudulsa da
   avtomatik yadda saxlanılsın»). Davamiyyət/bal grid-i (`action=save_marks`) və Midterm/kollokvium
   formu — `form[data-jd-autosave]`.

   AXIN
   * Xananın seçimi dəyişəndə (`change`) ~800 ms gözlənilir (toplu «Hamısına i/e» onlarla `change`
     göndərir — hamısı BİR sorğuya yığılır), sonra YALNIZ dəyişən xanalar göndərilir.
   * Dərhal göndərmə: forma fokusu itirəndə, vərəq gizlənəndə (`visibilitychange`), səhifə
     bağlananda (`pagehide` / `beforeunload` → `navigator.sendBeacon`, yoxdursa `keepalive` fetch).
   * Eyni anda YALNIZ BİR sorğu; uçuşda gələn dəyişiklik cavabdan sonra ayrıca gedir. Şəbəkə / 5xx
     xətasında geri çəkilmə ilə təkrar (2 → 4 → … ≤ 30 san.); 4xx (kilid, pəncərə, icazə, sessiya)
     təkrar edilmir — mətn göstərilir, «Yenidən cəhd et» düyməsi qalır.
   * «Dəyişən xana» — `select`-in cari dəyəri son TƏSDİQLƏNMİŞ dəyərdən fərqlidir (ilkin dəyər =
     serverin render etdiyi `option[selected]`; brauzer qaralamasından bərpa olunan xana da dəyişmiş
     sayılır və yadda saxlanılır). Göndərilən — həmin xananın adlı sahələri (`att__/score__` gizli
     sahələri və ya `kscore__` select-i), üstəlik CSRF + `action` + `autosave=1`.

   «GÖRDÜYÜM DƏYƏR» (2026-12-02): xananın gizli `orig__` sahəsi (serverin render etdiyi `status|bal`) də göndərilir;
   bazada başqa dəyər varsa server xananı yazmır (`conflict_cells`) — köhnə vərəq / ikinci cihaz / qaralama daha yeni
   dəyəri silmir. Kilidli xananın 409-u (`mark_locked`) bütün vərəqi dayandırmır.

   YAZILMAYAN XANA (sahib 2026-12-07: «müəllim dəyişibsə itir … bir dəqiqə sonra xana yenidən q/b olmuşdu»): server
   kilidli / vaxtı keçmiş / «—» ilə silinən xananı yazmır və `locked_cells`-də qaytarır (kod, bazadakı dəyər, mətn).
   Belə xana ekranda bazadakı dəyərə QAYIDIR (journal_cell_lock_timer.js `refuse`), `orig__` «gördüyüm dəyər» kimi
   saxlanmamış dəyərə yenilənmir və mətn toast + status sətrində görünür — 200 və 409 cavabında eyni.
   `pageshow` (bfcache) — «Geri» ilə qayıdanda köhnə grid yox, təzə səhifə (server də `Cache-Control: no-store`).

   İNTERNET KƏSİLƏNDƏ (sahib 2026-12-08: «internet olmasa yazılsa nə olacaq»):
   * Xana ekranda və brauzer qaralamasında (localStorage) qalır; vəziyyət sətrində «İnternet yoxdur …» yazılır.
   * Təkrar cəhd ≤ 30 san.-dən bir; brauzer `online` deyən kimi DƏRHAL göndərilir. İlişən sorğu 20 san.-də kəsilir.
   * Cavabı itən sorğu serverə çatıb yazılmış ola bilər: göndərilən dəyər xananın gizli `origsent__` sahəsində
     saxlanır və növbəti göndərişə qoşulur — server onu bu vərəqin ÖZ yazısı kimi tanıyır, düzəliş «toqquşma» sayılmır
     (apps/registrar/journal_mark_version.matches_any). Qaralama da bu sahəni saxlayır (yenilənmədən sonra bərpa).
   * Yazılmamış xana varkən və internet yoxdursa səhifədən çıxmaq brauzerin «Səhifəni tərk edirsiniz?» sualını verir;
     oflayn `sendBeacon` göndərilmiş sayılmır (qaralama silinməsin).
   * Çıxışda göndərilən beacon-un çatdığı bilinmir — qaralama səhifə bağlananda HEÇ VAXT silinmir (canlı test
     2026-12-08: «yenilə»dən sonra 3 xana itmişdi). Şəbəkə xətası (kod 0) «Xəta» yox, «İnternet yoxdur …» göstərir.

   SERVER həlledicidir: ünvan və qaydalar «Yadda saxla» ilə EYNİDİR (apps/registrar/journal_autosave.py);
   cavab JSON-dur. Dublikat yoxdur — xana (dərs, qeydiyyat) üzrə unikaldır, təkrar göndəriş eyni dəyəri
   yazır. «Yadda saxla» düyməsi ehtiyat yol kimi işləyir. Uğurdan sonra brauzer qaralaması silinir
   (`EMSJournalGrid.clearDraft`, journal_grid.js).
   CSP/AJAX-safe: inline yoxdur; mətnlər `[data-jd-autosave-status]` data-atributlarındadır;
   hadisələr `EMSDelegate.on` / `EMSReady.once` ilə BİR dəfə qoşulur. */
(function () {
    "use strict";

    var FORM = "form[data-jd-autosave]";
    var CONTROL = "select[data-jd-semselect], select[data-jd-kscore]";
    var DEBOUNCE_MS = 800;
    var MAX_BACKOFF_MS = 30000;
    var REQUEST_TIMEOUT_MS = 20000; // ilişən sorğu (Wi-Fi var, internet yox) növbəni saxlamasın
    var SENT_MAX = 5; // bir xanada yadda saxlanan cavabsız göndəriş sayı
    var states = new WeakMap();

    function grid() {
        return window.EMSJournalGrid || {};
    }

    function state(form) {
        var st = states.get(form);
        if (!st) {
            st = {
                saved: new WeakMap(),
                timer: 0,
                retryTimer: 0,
                inflight: false,
                attempts: 0,
                stopped: false,
                stopCode: "",
                leaving: false,
            };
            states.set(form, st);
        }
        return st;
    }

    function serverValue(select) {
        for (var i = 0; i < select.options.length; i += 1) {
            if (select.options[i].defaultSelected) return select.options[i].value;
        }
        return select.options.length ? select.options[0].value : "";
    }

    function confirmed(st, select) {
        return st.saved.has(select) ? st.saved.get(select) : serverValue(select);
    }

    function changed(form, st) {
        return Array.prototype.filter.call(form.querySelectorAll(CONTROL), function (select) {
            return !select.disabled && select.value !== confirmed(st, select);
        });
    }

    function payload(form, controls) {
        var body = new FormData();
        var token = form.querySelector("input[name='csrfmiddlewaretoken']");
        var action = form.querySelector("input[name='action']");
        if (token) body.append("csrfmiddlewaretoken", token.value);
        if (action) body.append("action", action.value);
        body.append("autosave", "1");
        var page = document.querySelector(".jd-page[data-user-id]"); // I/B5: hesab dəyişibsə server yazmır
        if (page) body.append("page_user", page.getAttribute("data-user-id"));
        // Formanın əlavə sahələri (məs. «Data bərpası» səbəbi — journal_full_edit.js) hər göndərişə qoşulur.
        form.querySelectorAll("input[data-jd-autosave-extra]").forEach(function (field) {
            if (field.name && field.value) body.append(field.name, field.value);
        });
        controls.forEach(function (select) {
            var cell = select.closest("td") || select.parentElement;
            cell.querySelectorAll("input[name], select[name]").forEach(function (field) {
                body.append(field.name, field.value);
            });
        });
        return body;
    }

    // ── Vəziyyət mətni ────────────────────────────────────────────────────
    function status(form, kind, text) {
        var el = form.querySelector("[data-jd-autosave-status]");
        var retry = form.querySelector("[data-jd-autosave-retry]");
        if (retry) retry.hidden = kind !== "error";
        if (!el) return;
        var msg = text || el.getAttribute("data-msg-" + kind) || "";
        if (kind === "saved") {
            var now = new Date();
            msg += " · " + ("0" + now.getHours()).slice(-2) + ":" + ("0" + now.getMinutes()).slice(-2);
        }
        el.textContent = msg;
        el.classList.toggle("is-saving", kind === "saving");
        el.classList.toggle("is-saved", kind === "saved");
        el.classList.toggle("is-warning", kind === "partial");
        el.classList.toggle("is-error", kind === "error" || kind === "retrying" || kind === "offline");
    }

    function message(form, key) {
        var el = form.querySelector("[data-jd-autosave-status]");
        return (el && el.getAttribute("data-msg-" + key)) || "";
    }

    // ── Göndəriş ──────────────────────────────────────────────────────────
    function schedule(form) {
        var st = state(form);
        if (st.stopped) return;
        window.clearTimeout(st.timer);
        st.timer = window.setTimeout(function () {
            flush(form);
        }, DEBOUNCE_MS);
        if (!st.inflight) status(form, "saving");
    }

    // ── «Gördüyüm dəyər» (2026-12-02, apps/registrar/journal_mark_version.py) ─────────────────
    // Hər xananın gizli `orig__` sahəsi serverin son bildiyi dəyəri (`status|bal`) saxlayır; göndəriş onu aparır.
    // Yazı təsdiqlənəndə yenilənir — növbəti dəyişiklik təzə dəyərlə müqayisə olunsun.
    // Midterm/kollokvium (2026-12-09): `korig__<komponent>__<qeydiyyat>` = bal (apps/registrar/kollokvium_version.py).
    function cellKey(select) {
        var cell = select.closest("td") || select.parentElement;
        var orig = cell && cell.querySelector("input[data-jd-orig]");
        return orig ? orig.name.slice(orig.name.indexOf("__") + 2) : "";
    }

    // Xananın HAZIRKI dəyəri (`status|bal`; Midterm xanasında sadəcə bal) — göndəriş anında götürülür.
    function cellValue(select) {
        var cell = select.closest("td") || select.parentElement;
        if (!cell) return "";
        if (select.matches("select[data-jd-kscore]")) return select.value;
        var att = cell.querySelector("input[data-jd-sem-att]");
        var score = cell.querySelector("input[data-jd-sem-score]");
        var status = att ? att.value : "";
        return status ? status + "|" + (score ? score.value : "") : "";
    }

    // MR-1169 (2026-12-04): `orig` serverə GÖNDƏRİLƏN dəyərə çəkilir, cavab gələndə ekranda olan dəyərə yox.
    // Əks halda sorğu uçuşdaykən edilən düzəliş (məs. səhvən q/b → dərhal 8) «gördüyüm dəyər» kimi yazılır,
    // növbəti göndəriş serverlə toqquşur və düzəliş atılırdı — ilk toxunulan variant qalırdı.
    function refreshOrig(select, sentValue) {
        var cell = select.closest("td") || select.parentElement;
        var orig = cell && cell.querySelector("input[data-jd-orig]");
        if (!orig) return;
        var value = sentValue === undefined ? cellValue(select) : sentValue;
        // QA 2026-12-19 (I/B2): «—» ilə təmizlənmiş xana bazada BOŞDUR — «clear|» gördüyüm dəyər deyil (yoxsa növbəti
        // yazı yalançı «başqa vərəqdə dəyişib» toqquşması alırdı).
        orig.value = String(value).indexOf("clear") === 0 ? "" : value;
    }

    // ── Cavabı gəlməyən göndəriş (2026-12-08) ─────────────────────────────────────────────────────────
    function sentField(select, create) {
        var cell = select.closest("td") || select.parentElement;
        var orig = cell && cell.querySelector("input[data-jd-orig]");
        if (!orig) return null;
        var field = cell.querySelector("input[data-jd-origsent]");
        if (!field && create) {
            field = document.createElement("input");
            field.type = "hidden";
            field.name = orig.name.replace("orig__", "origsent__"); // orig__ → origsent__, korig__ → korigsent__
            field.setAttribute("data-jd-origsent", "");
            cell.appendChild(field);
        }
        return field;
    }

    function rememberSent(select, value) {
        if (!value) return;
        var field = sentField(select, true);
        if (!field) return;
        var list = field.value ? field.value.split(";") : [];
        if (list.indexOf(value) < 0) list.push(value);
        field.value = list.slice(-SENT_MAX).join(";");
    }

    function forgetSent(select) {
        var field = sentField(select, false);
        if (field) field.parentNode.removeChild(field);
    }

    function keepDraft() {
        if (typeof grid().saveDraft === "function") grid().saveDraft();
    }

    function offline() {
        return window.navigator && window.navigator.onLine === false;
    }

    // QA 2026-12-19 (I/B3): toqquşan xana bazadakı dəyərə qayıdır (`conflict_values`) — ekranda rədd olunmuş dəyər
    // qalmır, «gördüyüm dəyər» (orig) da bazadakıdır; narıncı işarə qalır. Sorğu uçuşdaykən xana yenidən dəyişibsə
    // (yeni yazı) toxunulmur — yalnız işarələnir. Dəyər gəlməyibsə (kollokvium) köhnə davranış: yalnız işarə.
    function markConflict(select, values, sentValue) {
        var cell = select.closest("td") || select.parentElement;
        if (cell) cell.classList.add("jd-cell--conflict");
        var key = cellKey(select);
        if (!values || !Object.prototype.hasOwnProperty.call(values, key) || select.value !== sentValue) return false;
        var api = window.EMSJournalCellLock;
        if (api && typeof api.revert === "function") api.revert(select, String(values[key] || ""));
        return true;
    }

    // Server yazmadığı xanalar → bazadakı dəyər (sahib 2026-12-07). Qaytarır: {key: true} + ilk mətn.
    function applyRefused(form, st, cells) {
        var api = window.EMSJournalCellLock;
        var byKey = {};
        var first = "";
        (cells || []).forEach(function (info) {
            if (info && info.key) byKey[info.key] = info;
        });
        form.querySelectorAll(CONTROL).forEach(function (select) {
            var info = byKey[cellKey(select)];
            if (!info) return;
            first = first || info.message || "";
            if (api) api.refuse(select, info);
            st.saved.set(select, select.value);
        });
        if (api && first) api.toast(first);
        return { keys: byKey, message: first };
    }

    // Sahib 2026-12-18: yazılmış xananın serverdəki YENİ kilid anı (`cell_locks`) xanaya yazılır — «—»-dən q/b edilən
    // xana 15 dəq. sonra ekranda da bağlansın (əvvəl səhifənin köhnə «—» müddəti qalırdı). Yalnız kilidi keçən RİM-in
    // «Data bərpası» rejimində yox (müəllimin data bərpasında da q/b 15 dəq. sonra donur — QA 2026-12-18).
    function applyLocks(form, sentValues, refusedKeys, conflicts, locks, serverNowMs) {
        var api = window.EMSJournalCellLock;
        if (!api) return;
        if (serverNowMs && typeof api.syncClock === "function") api.syncClock(form, serverNowMs);
        if (!locks || typeof locks !== "object" || typeof api.update !== "function") return;
        if (form.hasAttribute("data-jd-full-edit-override")) return;
        sentValues.forEach(function (pair) {
            var key = cellKey(pair[0]);
            if (refusedKeys[key] || conflicts[key] || !Object.prototype.hasOwnProperty.call(locks, key)) return;
            api.update(pair[0], locks[key]);
        });
        if (typeof api.arm === "function") api.arm();
    }

    // Səhifədən çıxılarkən (beacon göndərilib) qaralama SİLİNMİR: beacon-un çatdığı bilinmir (2026-12-08 canlı test —
    // «yenilə»dən sonra 3 xana itdi: beacon xanaları «göndərilmiş» saydı, `visibilitychange → flush` qaralamanı sildi).
    // Növbəti açılışda qaralama bərpa olunur; çatmışsa xanalar bazadakı ilə eynidir və ya `orig__` ilə köhnəlmiş sayılır.
    // QA 2026-12-19 (D/B2): heç nə dəyişməyən (təmiz) tab qaralamanı silmir — o, başqa tabın oflayn xanaları ola bilər.
    function settleClean(form, st) {
        if (st.leaving) return;
        var g = grid();
        if (typeof g.isDirty === "function" && !g.isDirty()) return;
        if (!changed(form, st).length && typeof g.clearDraft === "function") g.clearDraft();
    }

    function flush(form) {
        var st = state(form);
        window.clearTimeout(st.timer);
        st.timer = 0;
        if (st.inflight || st.stopped || !document.contains(form)) return;
        var controls = changed(form, st);
        if (!controls.length) {
            settleClean(form, st);
            return;
        }
        var sentValues = controls.map(function (select) {
            return [select, select.value, cellValue(select)];
        });
        var url = form.getAttribute("data-jd-autosave-url") || form.action;
        st.inflight = true;
        status(form, "saving");
        var options = { method: "POST", body: payload(form, controls) };
        var abortTimer = 0;
        if (typeof window.AbortController === "function") {
            var controller = new window.AbortController();
            options.signal = controller.signal;
            abortTimer = window.setTimeout(function () {
                controller.abort();
            }, REQUEST_TIMEOUT_MS);
        }
        window.EMSCore.fetchJSON(url, options)
            .then(function (data) {
                window.clearTimeout(abortTimer);
                if (!data || typeof data !== "object" || data.ok !== true) {
                    var bad = new Error("autosave: unexpected response");
                    bad.status = 400;
                    throw bad;
                }
                st.inflight = false;
                st.attempts = 0;
                var conflicts = {};
                (data.conflict_cells || []).forEach(function (key) {
                    conflicts[key] = true;
                });
                var refused = applyRefused(form, st, data.locked_cells);
                sentValues.forEach(function (pair) {
                    if (refused.keys[cellKey(pair[0])]) return; // bazadakı dəyərə qaytarılıb — orig yenilənmir
                    // Toqquşan xana da «göndərilmiş» sayılır (təkrar göndəriş eyni rəddi alar) — amma işarələnir.
                    st.saved.set(pair[0], pair[1]);
                    forgetSent(pair[0]); // server cavab verdi — cavabsız göndəriş yoxdur
                    if (!conflicts[cellKey(pair[0])]) refreshOrig(pair[0], pair[2]);
                    else if (markConflict(pair[0], data.conflict_values, pair[1])) st.saved.set(pair[0], pair[0].value);
                });
                applyLocks(form, sentValues, refused.keys, conflicts, data.cell_locks, data.server_now_ms);
                var lost = (data.skipped || 0) + (data.rejected || 0);
                if (refused.message) status(form, "partial", refused.message);
                else if (data.conflict > 0) status(form, "partial", message(form, "conflict").replace("{n}", String(data.conflict)));
                else if (lost > 0) status(form, "partial", message(form, "partial").replace("{n}", String(lost)));
                else status(form, "saved");
                // Eyni jurnalın digər vərəqləri təzə məlumatla yenilənsin (journal_tab_sync.js, sahib 2026-12-08).
                form.dispatchEvent(new CustomEvent("jd:autosave-saved", { bubbles: true, detail: { written: data.written || 0 } }));
                if (changed(form, st).length) schedule(form);
                else settleClean(form, st);
            })
            .catch(function (err) {
                window.clearTimeout(abortTimer);
                st.inflight = false;
                var code = err && err.status ? err.status : 0;
                if (code >= 400 && code < 500 && code !== 408 && code !== 429) {
                    var text = err.payload && typeof err.payload === "object" ? err.payload.message : "";
                    if (err.payload && err.payload.code === "mark_locked") {
                        // 2026-12-02: kilidli XANA bütün vərəqin avtomatik yazısını dayandırmır — yalnız həmin
                        // xanalar göndərilmiş sayılır (təkrar rədd olunar), sonrakı dəyişikliklər yazılmağa davam edir.
                        // 2026-12-07: `locked_cells` gəlibsə xanalar bazadakı dəyərə qayıdır (ekranda saxlanmamış dəyər qalmır).
                        var back = applyRefused(form, st, err.payload.locked_cells);
                        sentValues.forEach(function (pair) {
                            if (back.keys[cellKey(pair[0])]) return;
                            st.saved.set(pair[0], pair[1]);
                            markConflict(pair[0]);
                        });
                        // QA 2026-12-18: dəyişməz təkrar xananın yeni son anı 409-da da gəlir.
                        applyLocks(form, sentValues, back.keys, {}, err.payload.cell_locks, err.payload.server_now_ms);
                        if (!back.message && window.EMSJournalCellLock) window.EMSJournalCellLock.toast(text);
                        status(form, "error", back.message || text || message(form, "failed"));
                        if (changed(form, st).length) schedule(form);
                        else settleClean(form, st);
                        return;
                    }
                    // Bağlı jurnal / icazə / sessiya / səbəb tələbi — təkrar kömək etməz; qaralama brauzerdə qalır.
                    st.stopped = true;
                    // Sessiya bitib (2026-10-27): xam xəta yox — «yenidən daxil olun, qaralama brauzerdə qalır».
                    if (code === 401 && err.payload && err.payload.session_expired) text = message(form, "session");
                    status(form, "error", text || message(form, "failed"));
                    // Başqa modullar (məs. «Data bərpası» səbəb dialoqu) rədd koduna reaksiya verə bilsin.
                    var refusedCode = err.payload && typeof err.payload === "object" ? err.payload.code : "";
                    st.stopCode = refusedCode || "";
                    form.dispatchEvent(
                        new CustomEvent("jd:autosave-refused", { bubbles: true, detail: { code: refusedCode || "", status: code } })
                    );
                    return;
                }
                // Sorğu serverə çatıb yazılmış ola bilər (cavab itdi) — göndərilən dəyər «öz yazım» kimi saxlanır.
                sentValues.forEach(function (pair) {
                    rememberSent(pair[0], pair[2]);
                });
                keepDraft();
                st.attempts += 1;
                var delay = Math.min(MAX_BACKOFF_MS, 1000 * Math.pow(2, st.attempts));
                window.clearTimeout(st.retryTimer);
                st.retryTimer = window.setTimeout(function () {
                    flush(form);
                }, delay);
                // Şəbəkə xətası / ilişən sorğu (kod 0) — «Xəta» yox, «bağlantı yoxdur, cihazda saxlanılır» (2026-12-08).
                status(form, offline() || !code ? "offline" : "retrying");
                var retry = form.querySelector("[data-jd-autosave-retry]");
                if (retry) retry.hidden = false;
            });
    }

    // Səhifə bağlanır: cavab gözlənilmir — `sendBeacon` (yoxdursa `keepalive` fetch). Uçuşdakı xanalar da
    // daxildir (təkrar yazı eyni dəyəridir). İkinci hadisə (beforeunload → pagehide) təkrar göndərməsin
    // deyə göndərilənlər təsdiqlənmiş sayılır.
    function beacon(form) {
        var st = state(form);
        window.clearTimeout(st.timer);
        if (st.stopped) return;
        var controls = changed(form, st);
        if (!controls.length) return;
        // Oflayn göndəriş heç yerə çatmır — «göndərilmiş» sayılsa qaralama sonra silinə bilərdi (2026-12-08).
        if (offline()) return;
        var url = form.getAttribute("data-jd-autosave-url") || form.action;
        var body = payload(form, controls);
        var sent = false;
        try {
            sent = !!(navigator.sendBeacon && navigator.sendBeacon(url, body));
        } catch (e) {
            sent = false;
        }
        if (!sent && window.fetch) {
            try {
                window.fetch(url, { method: "POST", body: body, credentials: "same-origin", keepalive: true });
                sent = true;
            } catch (e) {
                sent = false;
            }
        }
        if (sent) {
            st.leaving = true;
            controls.forEach(function (select) {
                st.saved.set(select, select.value);
            });
        }
    }

    function eachForm(fn) {
        Array.prototype.forEach.call(document.querySelectorAll(FORM), fn);
    }

    // Yazılmamış xana var və çatdırmaq mümkün deyil (oflayn və ya təkrar cəhd gedir).
    function atRisk() {
        var risky = false;
        eachForm(function (form) {
            var st = state(form);
            // 4xx rəddi — səbəb artıq göstərilib, qaralama qalır. QA 2026-12-19 (D/B3): səbəb gözləyən (reason_required)
            // forma isə riskdədir — xanalar yazılmayıb, səhifədən çıxarkən brauzer soruşsun.
            if (st.stopped && !offline() && st.stopCode !== "reason_required") return;
            if (changed(form, st).length && (offline() || st.attempts > 0)) risky = true;
        });
        return risky;
    }

    // Bağlantı qayıtdı — gözləmədən göndər (geri çəkilmə taymerini gözləmə).
    function reconnect() {
        eachForm(function (form) {
            var st = state(form);
            if (st.stopped || !changed(form, st).length) return;
            st.attempts = 0;
            window.clearTimeout(st.retryTimer);
            flush(form);
        });
    }

    if (!window.EMSDelegate || !window.EMSCore || typeof window.EMSCore.fetchJSON !== "function") return;

    window.EMSDelegate.on("change", FORM + " select", function (event, select) {
        if (!select.matches(CONTROL)) return;
        var form = select.closest(FORM);
        if (!form) return;
        // Sahib 2026-12-18: son anı yaxın olan xana gözləmədən göndərilir — debounce onu son andan sonraya keçirməsin.
        var locks = window.EMSJournalCellLock;
        if (locks && typeof locks.soon === "function" && locks.soon(select) && !state(form).stopped) {
            window.clearTimeout(state(form).timer);
            state(form).timer = 0;
            flush(form);
            if (state(form).inflight) return;
        }
        schedule(form);
    });

    window.EMSDelegate.on("focusout", FORM, function (event, form) {
        var next = event.relatedTarget;
        if (next && form.contains(next)) return;
        if (state(form).timer) flush(form);
    });

    window.EMSDelegate.on("click", "[data-jd-autosave-retry]", function (event, button) {
        var form = button.closest(FORM);
        if (!form) return;
        var st = state(form);
        st.stopped = false;
        st.stopCode = "";
        st.attempts = 0;
        window.clearTimeout(st.retryTimer);
        flush(form);
    });

    // «Yadda saxla» (tam POST) — gözləyən avtomatik göndəriş ləğv olunur, forma hər şeyi özü aparır.
    window.EMSDelegate.on("submit", FORM, function (event, form) {
        if (event.defaultPrevented) return;
        var st = state(form);
        window.clearTimeout(st.timer);
        window.clearTimeout(st.retryTimer);
        st.stopped = true;
    });

    function init() {
        eachForm(function (form) {
            // Brauzer qaralamasından bərpa olunmuş (əvvəl yadda saxlanılmamış) xanalar da yazılsın.
            if (changed(form, state(form)).length) schedule(form);
        });
    }

    if (window.EMSReady) {
        window.EMSReady(init);
        var wire = function () {
            document.addEventListener("visibilitychange", function () {
                if (document.visibilityState === "hidden") eachForm(flush);
            });
            window.addEventListener("pagehide", function () {
                eachForm(beacon);
            });
            // «Geri» ilə bfcache-dən qayıdanda köhnə grid göstərilməsin (sahib 2026-12-07) — təzə səhifə.
            window.addEventListener("pageshow", function (event) {
                eachForm(function (form) {
                    state(form).leaving = false;
                });
                if (event.persisted && document.querySelector(FORM)) api.reload();
            });
            window.addEventListener("beforeunload", function (event) {
                if (atRisk()) {
                    // Brauzerin «Səhifəni tərk edirsiniz?» sualı; xanalar qaralamada qalır (sahib 2026-12-08).
                    event.preventDefault();
                    event.returnValue = "";
                    return;
                }
                eachForm(beacon);
            });
            window.addEventListener("online", reconnect);
            window.addEventListener("offline", function () {
                eachForm(function (form) {
                    if (changed(form, state(form)).length || state(form).inflight) status(form, "offline");
                });
            });
        };
        if (window.EMSReady.once) window.EMSReady.once("journal-grid-autosave", wire);
        else wire();
    }

    // Jurnalın hərəkətsizlikdə bağlanması (journal_idle_close.js) üçün: uçuşda sorğu varmı.
    function busy(form) {
        var st = state(form);
        return !!(st.inflight || st.timer);
    }

    var api = {
        flush: flush,
        changed: changed,
        state: state,
        busy: busy,
        atRisk: atRisk,
        reconnect: reconnect,
        reload: function () {
            window.location.reload();
        },
    };
    window.EMSJournalAutosave = api;
})();
