/* Jurnalın AVTOMATİK yadda saxlanması (sahib 2026-10-14: «yadda saxla click etməyi unudulsa da
   avtomatik yadda saxlanılsın»). Davamiyyət/bal grid-i (`action=save_marks`) və Midterm/kollokvium
   formu — `form[data-jd-autosave]`.

   AXIN
   * `change` → ~800 ms gözləmə (toplu «Hamısına i/e» BİR sorğuya yığılır), sonra YALNIZ dəyişən xanalar gedir; fokus
     itəndə / vərəq gizlənəndə dərhal, səhifə bağlananda `sendBeacon` (yoxdursa `keepalive` fetch).
   * Eyni anda BİR sorğu. Şəbəkə / 5xx — geri çəkilmə ilə təkrar (≤ 30 san.); 4xx təkrar edilmir (mətn + düymə).
   * «Dəyişən xana» — cari dəyəri son TƏSDİQLƏNMİŞ dəyərdən fərqlidir (ilkin: serverin render etdiyi
     `option[selected]`; qaralamadan bərpa olunan xana da sayılır). Xananın adlı sahələri + CSRF + `autosave=1` gedir.

   «GÖRDÜYÜM DƏYƏR» (2026-12-02): xananın gizli `orig__` sahəsi (serverin render etdiyi `status|bal`) də göndərilir;
   bazada başqa dəyər varsa server xananı yazmır (`conflict_cells`) — köhnə vərəq / ikinci cihaz / qaralama daha yeni
   dəyəri silmir. Kilidli xananın 409-u (`mark_locked`) bütün vərəqi dayandırmır.

   YAZILMAYAN XANA (2026-12-07): kilidli / vaxtı keçmiş xana `locked_cells`-də qayıdır, ekranda bazadakı dəyərə DÖNÜR
   (journal_cell_lock_timer.js `refuse`), mətn toast + status sətrindədir.

   SƏBƏB GÖZLƏYƏN XANA (2026-12-23, Fizika 236 K — bugünkü davamiyyət yazılmamışdı): 409 `reason_required` cavabındakı
   `reason_cells` kənara qoyulur (`parked`), qalan xanalar yazılmağa DAVAM edir; «İmtina et» onları bazadakı dəyərə
   qaytarır (journal_full_edit.js) ki, köhnə qaralama hər açılışda jurnalı yenidən dayandırmasın.

   İNTERNET KƏSİLƏNDƏ (sahib 2026-12-08): xana ekranda və brauzer qaralamasında qalır, ≤ 30 san.-dən bir və `online`
   olanda dərhal təkrar göndərilir; ilişən sorğu 20 san.-də kəsilir. Cavabı itən göndəriş `origsent__` sahəsində
   saxlanır (journal_mark_version.matches_any — öz yazımız toqquşma sayılmır). Oflayn çıxışda brauzer soruşur;
   qaralama səhifə bağlananda HEÇ VAXT silinmir (beacon-un çatdığı bilinmir).

   SERVER həlledicidir: ünvan və qaydalar «Yadda saxla» ilə EYNİDİR (apps/registrar/journal_autosave.py); xana (dərs,
   qeydiyyat) üzrə unikaldır. Uğurdan sonra brauzer qaralaması silinir (`EMSJournalGrid.clearDraft`).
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
                parked: new WeakMap(), // səbəb gözləyən xana → rədd olunmuş dəyər (2026-12-23)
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

    // Səbəb gözləyən (`reason_cells`) xana hələ yazılmayıb (`changed`), amma səbəb / yeni dəyər olmadan göndərilmir.
    function isParked(st, select) {
        return st.parked.has(select) && st.parked.get(select) === select.value;
    }

    function sendable(form, st) {
        return changed(form, st).filter(function (select) {
            return !isParked(st, select);
        });
    }

    function parkedCells(form) {
        var st = state(form);
        return changed(form, st).filter(function (select) {
            return isParked(st, select);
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

    // MR-1169 (2026-12-04): `orig` serverə GÖNDƏRİLƏN dəyərə çəkilir, ekrandakına yox — yoxsa sorğu uçuşdaykən edilən
    // düzəliş serverlə toqquşub atılırdı.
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

    // QA 2026-12-19 (I/B3): toqquşan xana bazadakı dəyərə qayıdır (`conflict_values`), narıncı işarə qalır. Sorğu
    // uçuşdaykən xana yenidən dəyişibsə və ya dəyər gəlməyibsə (kollokvium) — yalnız işarələnir.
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

    // Sahib 2026-12-18: yazılmış xananın serverdəki YENİ kilid anı (`cell_locks`) xanaya yazılır (q/b 15 dəq. sonra ekranda
    // da bağlansın); kilidi keçən RİM-in «Data bərpası» rejimində yox.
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

    // Səhifədən çıxılarkən qaralama SİLİNMİR — beacon-un çatdığı bilinmir (canlı test 2026-12-08: 3 xana itmişdi).
    // Heç nə dəyişməyən (təmiz) tab da silmir — o, başqa tabın oflayn xanaları ola bilər (QA 2026-12-19, D/B2).
    function settleClean(form, st) {
        if (st.leaving) return;
        var g = grid();
        if (typeof g.isDirty === "function" && !g.isDirty()) return;
        if (!changed(form, st).length && typeof g.clearDraft === "function") g.clearDraft();
    }

    // Serverin cavabı → xanalar: yazılan təsdiqlənir, kilidli / toqquşan bazadakı dəyərə qayıdır, səbəb gözləyən
    // (`waiting`) kənara qoyulur.
    function settleSent(form, st, sentValues, data, waiting) {
        var conflicts = {};
        (data.conflict_cells || []).forEach(function (key) {
            conflicts[key] = true;
        });
        var refused = applyRefused(form, st, data.locked_cells);
        sentValues.forEach(function (pair) {
            var key = cellKey(pair[0]);
            if (waiting[key]) {
                st.parked.set(pair[0], pair[1]);
                return;
            }
            if (refused.keys[key]) return; // bazadakı dəyərə qaytarılıb — orig yenilənmir
            // Toqquşan xana da «göndərilmiş» sayılır (təkrar göndəriş eyni rəddi alar) — amma işarələnir.
            st.saved.set(pair[0], pair[1]);
            forgetSent(pair[0]); // server cavab verdi — cavabsız göndəriş yoxdur
            if (!conflicts[key]) refreshOrig(pair[0], pair[2]);
            else if (markConflict(pair[0], data.conflict_values, pair[1])) st.saved.set(pair[0], pair[0].value);
        });
        applyLocks(form, sentValues, refused.keys, conflicts, data.cell_locks, data.server_now_ms);
        var lost = (data.skipped || 0) + (data.rejected || 0);
        if (data.ok !== true) status(form, "error", data.message || message(form, "failed"));
        else if (refused.message) status(form, "partial", refused.message);
        else if (data.conflict > 0) status(form, "partial", message(form, "conflict").replace("{n}", String(data.conflict)));
        else if (lost > 0) status(form, "partial", message(form, "partial").replace("{n}", String(lost)));
        else status(form, "saved");
        // Eyni jurnalın digər vərəqləri təzə məlumatla yenilənsin (journal_tab_sync.js, sahib 2026-12-08).
        if (data.ok === true || data.written) {
            form.dispatchEvent(new CustomEvent("jd:autosave-saved", { bubbles: true, detail: { written: data.written || 0 } }));
        }
        if (sendable(form, st).length) schedule(form);
        else settleClean(form, st);
    }

    function flush(form) {
        var st = state(form);
        window.clearTimeout(st.timer);
        st.timer = 0;
        if (st.inflight || st.stopped || !document.contains(form)) return;
        var controls = sendable(form, st);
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
                settleSent(form, st, sentValues, data, {});
            })
            .catch(function (err) {
                window.clearTimeout(abortTimer);
                st.inflight = false;
                var code = err && err.status ? err.status : 0;
                if (code >= 400 && code < 500 && code !== 408 && code !== 429) {
                    var text = err.payload && typeof err.payload === "object" ? err.payload.message : "";
                    if (err.payload && err.payload.code === "mark_locked") {
                        // Kilidli XANA vərəqi dayandırmır (2026-12-02); `locked_cells` bazadakı dəyərə qayıdır (2026-12-07).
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
                    var asked = err.payload && err.payload.code === "reason_required" ? err.payload.reason_cells || [] : [];
                    if (asked.length) {
                        // Yalnız səbəb gözləyən xanalar kənara qoyulur, səhifənin yazısı davam edir (2026-12-23).
                        var waiting = {};
                        asked.forEach(function (key) {
                            waiting[key] = true;
                        });
                        st.attempts = 0;
                        settleSent(form, st, sentValues, err.payload, waiting);
                        form.dispatchEvent(
                            new CustomEvent("jd:autosave-refused", {
                                bubbles: true,
                                detail: { code: "reason_required", status: code, lessons: err.payload.reason_lessons || [] },
                            })
                        );
                        return;
                    }
                    // Bağlı jurnal / icazə / sessiya / səbəb tələbi — təkrar kömək etməz; qaralama brauzerdə qalır.
                    st.stopped = true;
                    // Sessiya bitib (2026-10-27): xam xəta yox — «yenidən daxil olun, qaralama brauzerdə qalır».
                    if (code === 401 && err.payload && err.payload.session_expired) text = message(form, "session");
                    status(form, "error", text || message(form, "failed"));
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

    // Səhifə bağlanır: cavab gözlənilmir — `sendBeacon` (yoxdursa `keepalive` fetch). İkinci hadisə (beforeunload →
    // pagehide) təkrar göndərməsin deyə göndərilənlər təsdiqlənmiş sayılır.
    function beacon(form) {
        var st = state(form);
        window.clearTimeout(st.timer);
        if (st.stopped) return;
        var controls = sendable(form, st);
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
            // 4xx rəddi — səbəb göstərilib, qaralama qalır; səbəb gözləyən xana isə riskdədir (QA 2026-12-19, D/B3).
            if (st.stopped && !offline() && st.stopCode !== "reason_required") return;
            if (parkedCells(form).length || (changed(form, st).length && (offline() || st.attempts > 0))) risky = true;
        });
        return risky;
    }

    // Bağlantı qayıtdı — gözləmədən göndər (geri çəkilmə taymerini gözləmə).
    function reconnect() {
        eachForm(function (form) {
            var st = state(form);
            if (st.stopped || !sendable(form, st).length) return;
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
        // 2026-12-23: yazı dayanıbsa müəllim bunu HƏR qeyddə görür — 36 tələbəni boş yerə işarələməsin.
        var live = form.querySelector("[data-jd-autosave-status].is-error");
        if (state(form).stopped && live && window.EMSJournalCellLock) window.EMSJournalCellLock.toast(live.textContent);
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
        st.parked = new WeakMap(); // səbəb yazılıb / «Yenidən cəhd et» — gözləyən xanalar da gedir
        st.attempts = 0;
        window.clearTimeout(st.retryTimer);
        if (!sendable(form, st).length) status(form, "idle"); // «İmtina et» — göndəriləcək heç nə qalmayıb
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
            if (sendable(form, state(form)).length) schedule(form);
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
        parkedCells: parkedCells,
        savedValue: function (form, select) {
            return confirmed(state(form), select);
        },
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
