/* Jurnalın AVTOMATİK yadda saxlanması (sahib 2026-10-14: «yadda saxla click etməyi unudulsa da
   avtomatik yadda saxlanılsın»). Davamiyyət/bal grid-i (`action=save_marks`) və Midterm/kollokvium
   formu — `form[data-jd-autosave]`.

   AXIN
   * `change` → ~800 ms gözləmə (toplu «Hamısına i/e» BİR sorğuya yığılır), sonra YALNIZ dəyişən xanalar gedir; fokus
     itəndə / vərəq gizlənəndə dərhal, səhifə bağlananda `sendBeacon` (yoxdursa `keepalive` fetch).
   * Eyni anda BİR sorğu. Şəbəkə / 5xx — geri çəkilmə ilə təkrar (≤ 30 san.); 4xx təkrar edilmir (mətn + düymə).
   * «Dəyişən xana» — cari dəyəri son TƏSDİQLƏNMİŞ dəyərdən fərqlidir (ilkin: serverin render etdiyi
     `option[selected]`; qaralamadan bərpa olunan xana da sayılır). Xananın adlı sahələri + CSRF + `autosave=1` gedir.

   «GÖRDÜYÜM DƏYƏR» (`orig__`), CAVABI İTƏN GÖNDƏRİŞ (`origsent__`) və xananın DOM köməkçiləri — journal_cell_state.js
   (`EMSJournalCell`, bu fayldan ƏVVƏL yüklənir). Bazada başqa dəyər varsa server xananı yazmır (`conflict_cells`).

   YAZILMAYAN XANA: kilidli / vaxtı keçmiş xana (`locked_cells`) ekranda bazadakı dəyərə DÖNÜR (2026-12-07); səbəb gözləyən
   (`reason_cells`, 2026-12-23, Fizika 236 K) kənara qoyulur (`parked`), qalan xanalar yazılmağa DAVAM edir — «İmtina et»
   onları bazadakı dəyərə qaytarır (journal_full_edit.js); serverin səssiz ötürdüyü (`unwritten_cells`) — `held`.

   İNTERNET KƏSİLƏNDƏ (sahib 2026-12-08): xana ekranda qalır, ≤ 30 san.-dən bir və `online` olanda təkrar göndərilir;
   ilişən sorğu 20 san.-də kəsilir; oflayn çıxışda brauzer soruşur; qaralama səhifə bağlananda silinmir.

   HEÇ NƏ İTMİR (sahib 2026-12-23): hər dəyişiklik dərhal seyfə düşür (journal_unsent.js) və yalnız serverin `safe: true`
   cavabı ilə silinir. 4xx-də yazı həmişəlik dayanmır: sessiya / bağlantı qayıdanda və 5 dəq.-dən bir cəhd edilir.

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
    var RESUME_MS = 300000; // səbəbi bilinməyən 4xx-dən sonra yenidən cəhd
    var BATCH_CELLS = 300;
    var LEAVE_MS = 5000; // beacon getdi, səhifə isə açıq qaldı (yükləmə linki) — adi yazı davam edir
    var C = window.EMSJournalCell;
    var V = window.EMSJournalVaultLink;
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
                leaveTimer: 0,
                gone: new WeakMap(), // çıxışda göndərilən dəyər (cavabsız)
                flying: new WeakMap(), // yolda olan sorğudakı dəyər
                parked: new WeakMap(), // səbəb gözləyən xana → rədd olunmuş dəyər (2026-12-23)
                held: new WeakMap(), // server yazmadı, siyahıda saxladı → həmin dəyər
                refused: new Set(), // siyahıya düşüb, xana bazadakı dəyərə qayıdıb
                denied: 0, // «Yadda saxla»dan sonra serverin yazmadığı xanalar (journal_savebar.js)
                single: false, // 409 hansı xananı demədi — xanalar bir-bir göndərilir
                resumeTimer: 0,
            };
            states.set(form, st);
        }
        return st;
    }

    function confirmed(st, select) {
        return st.saved.has(select) ? st.saved.get(select) : C.serverValue(select);
    }

    function changed(form, st) {
        return Array.prototype.filter.call(form.querySelectorAll(CONTROL), function (select) {
            return !select.disabled && (select.value !== confirmed(st, select) || C.unanswered(select)) && !isHeld(st, select);
        });
    }

    // Server yazmayıb, amma «Yazılmamış qeydlər»də saxlayıb — göndəriş təkrar edilmir, səhifə yenilənə bilər.
    function isHeld(st, select) {
        return st.held.has(select) && st.held.get(select) === select.value;
    }

    function heldCells(form) {
        var st = state(form);
        return Array.prototype.filter.call(form.querySelectorAll(CONTROL), function (select) {
            return !select.disabled && isHeld(st, select);
        });
    }

    function vault(form, select) {
        V.remember(form, select, confirmed(state(form), select));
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
        // Bu andan sonra cavab gözlənilmir: ilişib gec çatan göndəriş yeni dəyişikliyin üstünə yazılmasın (2026-12-24).
        body.append("until_ms", String(V.now() + REQUEST_TIMEOUT_MS));
        controls.forEach(function (select) {
            C.sync(select);
            var fields = C.fields(select);
            Object.keys(fields).forEach(function (name) {
                body.append(name, fields[name]);
            });
            var age = V.age(form, select); // seyfdən qayıdan köhnə qeyd — server yazılma vaxtını bilsin
            if (age > 60) body.append("age__" + C.key(select), String(age));
        });
        return body;
    }

    var status = C.status, message = C.message, notify = C.notify;

    // ── Göndəriş ──────────────────────────────────────────────────────────
    function schedule(form) {
        var st = state(form);
        if (st.stopped) {
            notify(form);
            return;
        }
        window.clearTimeout(st.timer);
        st.timer = window.setTimeout(function () {
            flush(form);
        }, DEBOUNCE_MS);
        if (!st.inflight) status(form, "saving");
    }

    function keepDraft() {
        if (typeof grid().saveDraft === "function") grid().saveDraft();
    }

    function offline() {
        return window.navigator && window.navigator.onLine === false;
    }

    // Server yazmadığı xanalar → bazadakı dəyər (sahib 2026-12-07). Qaytarır: {key: true} + ilk mətn.
    // Sorğu yolda ikən yenidən dəyişən xana («—» rəddi) ekranda qalır və öz növbəsində göndərilir (2026-12-24).
    function applyRefused(form, st, cells, sentValues, at) {
        var api = window.EMSJournalCellLock;
        var byKey = {};
        var first = "";
        (cells || []).forEach(function (info) {
            if (info && info.key) byKey[info.key] = info;
        });
        form.querySelectorAll(CONTROL).forEach(function (select) {
            var info = byKey[C.key(select)];
            if (!info) return;
            first = first || info.message || "";
            var newer = info.code === "clear" && (sentValues || []).some(function (pair) {
                return pair[0] === select && pair[1] !== select.value;
            });
            if (newer) {
                C.forgetSent(select);
                return;
            }
            if (api) api.refuse(select, info);
            C.sawAt(select, at);
            C.forgetSent(select);
            st.saved.set(select, select.value);
        });
        if (api && first) api.toast(first);
        return { keys: byKey, message: first };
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
        var unwritten = {};
        (data.unwritten_cells || []).forEach(function (key) {
            unwritten[key] = true;
        });
        var refused = applyRefused(form, st, data.locked_cells, sentValues, data.server_now_ms);
        var heldNow = 0;
        sentValues.forEach(function (pair) {
            var key = C.key(pair[0]);
            if (unwritten[key] && !waiting[key] && !refused.keys[key] && !conflicts[key]) {
                // Server səssiz ötürüb (tələbə köçürülüb, dərs silinib / passivdir) — yazılmış SAYILMIR (2026-12-23).
                st.held.set(pair[0], pair[1]);
                C.forgetSent(pair[0]);
                heldNow += 1;
                return;
            }
            if (waiting[key]) {
                st.parked.set(pair[0], pair[1]);
                C.forgetSent(pair[0]);
                return;
            }
            if (refused.keys[key]) return; // bazadakı dəyərə qaytarılıb — orig yenilənmir
            // Toqquşan xana da «göndərilmiş» sayılır (təkrar göndəriş eyni rəddi alar) — amma işarələnir.
            st.saved.set(pair[0], pair[1]);
            C.forgetSent(pair[0]); // server cavab verdi — cavabsız göndəriş yoxdur
            if (!conflicts[key]) C.refreshOrig(pair[0], pair[2], data.server_now_ms);
            else C.sawAt(pair[0], data.server_now_ms);
            if (!conflicts[key] && pair[0].value !== pair[1]) V.touch(form, pair[0]);
            if (!conflicts[key]) return;
            if (C.markConflict(pair[0], data.conflict_values, pair[1])) st.saved.set(pair[0], pair[0].value);
            else if (pair[0].value === pair[1]) {
                st.saved.delete(pair[0]); // bazadakı dəyər deyilməyib — ekrandakı «yazılıb» sayılmır
                st.held.set(pair[0], pair[1]);
            } else st.saved.delete(pair[0]); // yolda ikən dəyişib: rədd olunan dəyər «yazılıb» sayılmır
        });
        V.refused(st, sentValues, data);
        C.applyLocks(form, sentValues, refused.keys, conflicts, data.cell_locks, data.server_now_ms);
        var lost = Math.max((data.skipped || 0) + (data.rejected || 0), heldNow);
        st.denied += Math.max(lost, Object.keys(refused.keys).length) + (data.conflict_cells || []).length;
        if (data.ok !== true) status(form, "error", data.message || message(form, "failed"));
        else if (refused.message) status(form, "partial", refused.message);
        else if (data.conflict > 0) status(form, "partial", message(form, "conflict").replace("{n}", String(data.conflict)));
        else if (lost > 0) status(form, "partial", message(form, "partial").replace("{n}", String(lost)));
        else status(form, "saved");
        // Eyni jurnalın digər vərəqləri təzə məlumatla yenilənsin (journal_tab_sync.js, sahib 2026-12-08).
        if (data.ok === true || data.written) {
            form.dispatchEvent(new CustomEvent("jd:autosave-saved", { bubbles: true, detail: { written: data.written || 0 } }));
        }
        if (!sendable(form, st).length) settleClean(form, st);
        else if (document.visibilityState === "hidden") flush(form); // telefon arxa fonda taymeri dondura bilər
        else schedule(form);
    }

    function flush(form) {
        var st = state(form);
        window.clearTimeout(st.timer);
        st.timer = 0;
        if (st.inflight || st.stopped || !document.contains(form) || V.elsewhere()) return;
        var controls = sendable(form, st);
        if (!controls.length) {
            st.single = false;
            settleClean(form, st);
            C.rest(form);
            return;
        }
        controls = controls.slice(0, st.single ? 1 : BATCH_CELLS); // qalanı növbəti göndərişdə
        controls.forEach(C.sync);
        var sentValues = controls.map(function (select) {
            return [select, select.value, C.value(select)];
        });
        var url = form.getAttribute("data-jd-autosave-url") || form.action;
        st.inflight = true;
        st.flying = new WeakMap(sentValues);
        status(form, "saving");
        var options = { method: "POST", body: payload(form, controls) };
        // Cavab gəlməmiş xana yenidən dəyişib vərəq bağlansa, server birinci yazımızı «başqası yazıb» saymasın.
        sentValues.forEach(function (pair) {
            C.rememberSent(pair[0], pair[2]);
            vault(form, pair[0]);
        });
        keepDraft();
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
                // Server nəyisə yazmayıb və harada qaldığını təsdiqləmir (`safe` yoxdur) — heç bir xana «yazılıb»
                // sayılmır, seyfdə qalır və təkrar göndərilir (2026-12-23).
                if (data.safe !== true && (data.skipped || 0) + (data.rejected || 0) > (data.locked_cells || []).length) {
                    throw new Error("autosave: unconfirmed cells");
                }
                st.inflight = false;
                st.attempts = 0;
                V.settled(form, sentValues, data);
                settleSent(form, st, sentValues, data, {});
            })
            .catch(function (err) {
                window.clearTimeout(abortTimer);
                st.inflight = false;
                var code = err && err.status ? err.status : 0;
                V.settled(form, sentValues, err && err.payload);
                // Kilidli deyilir, amma nə xana adlanır, nə də harada qaldığı təsdiqlənir — adi təkrar cəhd (2026-12-23).
                var lone = err && err.payload && err.payload.code === "mark_locked" && err.payload.safe !== true && sentValues.length === 1;
                if (lone && !(err.payload.locked_cells || []).length) code = 500;
                if (code >= 400 && code < 500 && code !== 408 && code !== 429) {
                    var text = err.payload && typeof err.payload === "object" ? err.payload.message : "";
                    if (err.payload && err.payload.code === "mark_locked") {
                        // Kilidli XANA vərəqi dayandırmır (2026-12-02); `locked_cells` bazadakı dəyərə qayıdır (2026-12-07).
                        var back = applyRefused(form, st, err.payload.locked_cells, sentValues, err.payload.server_now_ms);
                        var unnamed = sentValues.filter(function (pair) {
                            return !back.keys[C.key(pair[0])];
                        });
                        // Hansı xananın kilidli olduğu deyilməyibsə hamısı «yazılmış» sayılmır: bir-bir göndərilir,
                        // tək qalanda rədd olunan xana məhz odur (2026-12-23).
                        if (unnamed.length === 1 && sentValues.length === 1) {
                            st.held.set(unnamed[0][0], unnamed[0][1]);
                            C.forgetSent(unnamed[0][0]);
                            C.markConflict(unnamed[0][0]);
                        } else if (unnamed.length) st.single = true;
                        // QA 2026-12-18: dəyişməz təkrar xananın yeni son anı 409-da da gəlir.
                        st.denied += Math.max(1, Object.keys(back.keys).length);
                        V.refused(st, sentValues, err.payload);
                        C.applyLocks(form, sentValues, back.keys, {}, err.payload.cell_locks, err.payload.server_now_ms);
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
                    // Bağlı jurnal / icazə / sessiya — dərhal təkrar kömək etməz; dəyərlər seyfdə və qaralamada qalır.
                    st.stopped = true;
                    st.stopSafe = !!(err.payload && err.payload.safe === true);
                    window.clearTimeout(st.resumeTimer);
                    st.resumeTimer = window.setTimeout(function () {
                        resume(form);
                    }, RESUME_MS);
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
                keepDraft(); // göndərilən dəyər «öz yazım» kimi artıq yadda saxlanıb (`rememberSent`)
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

    // Səhifə bağlanır / gizlənir: cavab gözlənilmir (journal_leave_beacon.js). Göndərilən xana yazılmış SAYILMIR (çatdığı
    // bilinmir); eyni dəyər ikinci hadisədə (beforeunload → pagehide) təkrar getmir, sonra yazılan xana isə gedir.
    // `aside` — vərəq gizlənib, sorğu yoldadır: yalnız həmin sorğuda olmayan xanalar.
    function beacon(form, aside) {
        var st = state(form);
        window.clearTimeout(st.timer);
        st.timer = 0;
        if (V.elsewhere() || offline()) return; // oflayn göndəriş heç yerə çatmır (2026-12-08)
        var controls = sendable(form, st).filter(function (select) {
            return st.gone.get(select) !== select.value && !(aside && st.flying.get(select) === select.value);
        });
        if (!controls.length) return;
        st.leaving = true;
        window.EMSJournalBeacon.send(form.getAttribute("data-jd-autosave-url") || form.action, controls, function (part) {
            return payload(form, part);
        }, function (select) {
            st.gone.set(select, select.value);
            C.rememberSent(select, C.value(select));
            vault(form, select);
        });
        keepDraft();
        window.clearTimeout(st.leaveTimer);
        st.leaveTimer = window.setTimeout(function () {
            st.leaving = false;
            st.gone = new WeakMap();
            window.EMSJournalBeacon.reset();
            if (sendable(form, st).length) schedule(form);
        }, LEAVE_MS);
    }

    function eachForm(fn) {
        Array.prototype.forEach.call(document.querySelectorAll(FORM), fn);
    }

    // Yazılmamış xana var və səhifədən çıxmaq risklidir (oflayn, təkrar cəhd, yazı dayanıb, brauzer yaddaşı bağlıdır).
    function atRisk() {
        var risky = false;
        var safe = window.EMSJournalUnsent;
        if (safe && (offline() || safe.failed()) && V.waiting().length) risky = true;
        eachForm(function (form) {
            var st = state(form);
            if (parkedCells(form).length) risky = true;
            if (!changed(form, st).length) return;
            if (!window.EMSJournalBeacon.fits(sendable(form, st).length)) risky = true; // hamısı çıxışda sığmır
            if (st.stopped && st.stopSafe && !offline()) return; // server qeydləri siyahıda saxlayıb, səbəb göstərilib
            if (offline() || st.attempts > 0 || st.stopped || (safe && safe.enabled() && safe.failed())) risky = true;
        });
        return risky;
    }

    // Dayanmış yazını yenidən işə salır (sessiya / bağlantı qayıtdı, 5 dəq. keçdi).
    function resume(form) {
        var st = state(form);
        if (!document.contains(form)) return;
        window.clearTimeout(st.resumeTimer);
        window.clearTimeout(st.retryTimer);
        st.stopped = false;
        st.stopCode = "";
        st.attempts = 0;
        if (sendable(form, st).length) flush(form);
    }

    // Bağlantı / sessiya qayıtdı — gözləmədən göndər.
    function reconnect() {
        eachForm(resume);
    }

    // «Yadda saxla» / «Yenidən cəhd et»: gözləyən və yazılmayan xanalar da yenidən göndərilir.
    function saveNow(form) {
        var st = state(form);
        st.parked = new WeakMap();
        st.held = new WeakMap();
        st.single = false;
        st.denied = 0;
        resume(form);
        if (window.EMSJournalUnsent) window.EMSJournalUnsent.flush(true); // vərəqdə olmayan / kilidlənən xanalar da
        if (!st.inflight && !sendable(form, st).length) status(form, "idle"); // göndəriləcək heç nə qalmayıb
    }

    if (!window.EMSDelegate || !window.EMSCore || typeof window.EMSCore.fetchJSON !== "function") return;

    window.EMSDelegate.on("change", FORM + " select", function (event, select) {
        if (!select.matches(CONTROL)) return;
        var form = select.closest(FORM);
        if (!form) return;
        C.sync(select);
        vault(form, select); // yazıldığı anda brauzerin seyfinə (2026-12-23)
        V.undone(form, select, state(form), confirmed(state(form), select));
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
        if (form) saveNow(form);
    });

    // «Yadda saxla» (tam POST) — gözləyən avtomatik göndəriş ləğv olunur, forma hər şeyi özü aparır.
    window.EMSDelegate.on("submit", FORM, function (event, form) {
        if (event.defaultPrevented) return;
        var st = state(form);
        window.clearTimeout(st.timer);
        window.clearTimeout(st.retryTimer);
        st.stopped = true;
        window.clearTimeout(st.resumeTimer);
        st.resumeTimer = window.setTimeout(function () {
            resume(form); // POST ləğv olunub, səhifə açıq qalıb — avtomatik yazı söndürülmüş qalmasın
        }, 15000);
    });

    function init() {
        V.restore();
        eachForm(function (form) {
            // Brauzer qaralamasından bərpa olunmuş (əvvəl yadda saxlanılmamış) xanalar da yazılsın.
            if (sendable(form, state(form)).length) schedule(form);
        });
    }

    if (window.EMSReady) {
        window.EMSReady(init);
        var wire = function () {
            document.addEventListener("visibilitychange", function () {
                if (document.visibilityState === "hidden") eachForm(function (form) {
                    if (state(form).inflight) beacon(form, true);
                    else flush(form);
                });
                else eachForm(function (form) {
                    if (state(form).stopped && !state(form).stopCode) resume(form); // 401/403/404 — bəlkə keçib
                });
            });
            document.addEventListener("ems:session-restored", reconnect);
            window.addEventListener("pagehide", function () {
                eachForm(function (form) { beacon(form); });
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
                    // Brauzerin «Səhifəni tərk edirsiniz?» sualı; xanalar seyfdə və qaralamada qalır (sahib 2026-12-08).
                    event.preventDefault();
                    event.returnValue = "";
                    return;
                }
                eachForm(function (form) { beacon(form); });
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
        heldCells: heldCells,
        saveNow: saveNow,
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
