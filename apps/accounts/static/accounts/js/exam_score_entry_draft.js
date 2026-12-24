/*
 * exam_score_entry_draft.js — «İmtahan balının daxil edilməsi»: QARALAMA, «Yadda saxlamamısınız» və 15 dəqiqə
 * GERİ SAYIMI (sahib 2026-10-25). `exam_score_entry.js`-in QARDAŞIDIR; ortaq API `window.EMSExamScoreEntry`
 * və `window.EMSExamScoreEntryColumns`.
 *
 *   · Qaralama: daxil edilən ballar (dəyişmiş sətirlər), sütunlar və rejim 1.2 s sonra SERVERƏ
 *     (`data-draft-url`, keş — istifadəçi × açılış × imtahan) və `localStorage`-a yazılır; səhifə yenilənəndə
 *     (və ya başqa cihazdan girəndə) bərpa olunur, zolaqda «Qaralamanı sil». Qaralama rəsmi bal DEYİL —
 *     sistemə yalnız təsdiq dialoqu yazır; uğurlu yazıdan sonra server onu silir.
 *   · Saxlamadan çıxış: `exam_score_entry_draft_guard.js` (bu faylın API-si ilə — `dirty` / `save` / `bypass`).
 *   · Geri sayım: daxil edənin pəncərəsi (`data-edit-until`) «mm:ss qalıb»; bitəndə (server saatı, 3 s ƏVVƏL —
 *     `_clock.js`, QA 2026-12-18) sətir «Yekun» olur, yazılmamış S-xanaları bazadakı dəyərə qayıdır, zolaq çıxır.
 *   · İnternet kəsiləndə (sahib 2026-12-08 «internet gedə, save olmaya bilər — önünü al»): server qaralaması
 *     yazılmırsa zolaqda «bu cihazda saxlanıldı» yazılır; bərpada server və brauzer qaralamasından YENİSİ seçilir
 *     (oflayn yazılan brauzer qaralaması serverdəkindən təzədir). Hər sətir qaralamada `init` (o anda bazadakı
 *     dəyərlər) daşıyır — sonradan bazada dəyişmiş sətir (uğurlu yazı, başqasının düzəlişi) bərpa OLUNMUR, heç nə
 *     bərpa olunmadısa köhnə brauzer qaralaması silinir. `EMSExamScoreEntryDraft.persist` — təsdiq modulu üçün.
 *
 * CSP: inline yoxdur; i18n `#eseI18n`. AJAX-safe: `EMSDelegate` (açarlar `change|[data-ese-form]`,
 * `input|[data-ese-form]`, `input|[data-ese-columns]`, `click|[data-ese-columns]`, `click|[data-ese-draft-discard]`
 * — yalnız burada), sənəd dinləyiciləri `EMSReady.once` ilə BİR dəfə.
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    var SAVE_DELAY = 1200;
    var FOREIGN_TTL_MS = 14 * 24 * 3600 * 1000; // server qaralamasının ömrü (`exam_score_draft.TTL_SECONDS`)
    var SLOW_MS = 10000; // L5: qaralama sorğusu bu müddətdə cavab almadısa — «server cavab vermir» (QA 2026-12-19)
    var state = { timer: null, lastSent: "", bypass: false, lost: {}, hidden: {}, seq: 0, pending: 0, localOk: true };

    function api() {
        return window.EMSExamScoreEntry || null;
    }

    function columns() {
        return window.EMSExamScoreEntryColumns || null;
    }

    /* 2026-12-09: «Təkrar imtahan (25%)» + apellyasiyası da qaralamaya düşür (`exam_score_entry_retake.js`, `rt`). */
    function retake() {
        return window.EMSExamScoreEntryRetake || null;
    }

    /* Yalnız 25 % xanası olan sətirdə (final) — köhnə / midterm qaralamasının forması dəyişmir. */
    function hasRetake(row) {
        return !!retake() && !!row.querySelector("[data-ese-rt]");
    }

    function root() {
        var host = document.querySelector("[data-ese-root]");
        return host && host.getAttribute("data-offering") && host.getAttribute("data-assessment") ? host : null;
    }

    function t(key) {
        var el = document.getElementById("eseI18n");
        return el ? el.getAttribute("data-" + key) || "" : "";
    }

    function storageKey(host) {
        return ["ese-draft", host.getAttribute("data-user"), host.getAttribute("data-offering"), host.getAttribute("data-assessment")].join(":");
    }

    // localStorage + tab/cihaz id-si `exam_score_entry_draft_store.js`-dədir (QA 2026-12-19, J/B1–B2).
    function storage(action, key, value) {
        return window.EMSExamScoreDraftStore.storage(action, key, value);
    }

    /* Sətrin bazadakı (render olunmuş) dəyərləri — qaralamanın köhnəlib-köhnəlmədiyini yoxlamaq üçün. */
    function initials(row) {
        var score = api().scoreInput(row);
        var appeal = row.querySelector("[data-ese-appeal]");
        var out = {
            q: Array.prototype.map.call(row.querySelectorAll("[data-ese-q]"), function (select) {
                return select.getAttribute("data-initial") || "";
            }),
            score: score ? score.getAttribute("data-initial") || "" : "",
            appeal: appeal ? appeal.getAttribute("data-initial") || "" : "",
        };
        if (hasRetake(row)) {
            out.rt = retake().initials(row);
        }
        return out;
    }

    function stale(row, item) {
        if (!item.init) {
            return false; // köhnə qaralama (init-siz) — əvvəlki kimi bərpa olunur
        }
        var now = initials(row);
        return JSON.stringify(now) !== JSON.stringify({
            q: item.init.q || [],
            score: item.init.score || "",
            appeal: item.init.appeal || "",
            rt: item.init.rt !== undefined ? item.init.rt : now.rt, // köhnə (rt-siz) qaralama köhnəlmiş sayılmır
        });
    }

    function appealMeta(select, values) {
        var appeal = window.EMSExamScoreEntryAppeal;
        return appeal && select ? appeal.meta(select, values) : undefined;
    }

    /* Yalnız DƏYİŞMİŞ sətirlər (server dəyərindən fərqli). */
    function collect(host) {
        var values = {};
        api().rows(host).forEach(function (row) {
            var selects = Array.prototype.slice.call(row.querySelectorAll("[data-ese-q]"));
            var q = selects.map(function (select) {
                return select.value || "";
            });
            var qDirty = selects.some(function (select) {
                return !select.disabled && (select.value || "") !== (select.getAttribute("data-initial") || "");
            });
            var score = api().scoreInput(row);
            var sDirty = !!score && !score.disabled && (score.value || "") !== (score.getAttribute("data-initial") || "");
            // Sahib 2026-11-18: apellyasiya xanası da qaralamaya düşür (yenilənəndə itirdi).
            var appeal = row.querySelector("[data-ese-appeal]");
            var aDirty = !!appeal && !appeal.disabled && (appeal.value || "") !== (appeal.getAttribute("data-initial") || "");
            var rDirty = hasRetake(row) && retake().dirty(row);
            if (qDirty || sDirty || aDirty || rDirty) {
                var item = {
                    q: q,
                    score: score ? score.value || "" : "",
                    appeal: appeal ? appeal.value || "" : "",
                    am: appealMeta(appeal), // finalın modalı: müəllim + səbəb (2026-12-15)
                    init: initials(row),
                };
                if (hasRetake(row)) {
                    item.rt = retake().values(row);
                }
                values[row.getAttribute("data-enrollment")] = item;
            }
        });
        var cols = host.querySelector("[data-ese-question-maxes]");
        var payload = {
            values: values,
            columns: cols ? cols.value : "",
            mode: columns() ? columns().mode(host) : "",
        };
        var lost = Object.keys(state.lost).map(function (id) {
            return state.lost[id];
        });
        if (lost.length) {
            payload.lost = lost; // pəncərəsi bağlanmış, yazılmamış dəyişikliklər — xəbərdarlıq yenidən açılışda da qalsın
        }
        return payload;
    }

    function isDirty(host) {
        return !!host && !!api() && Object.keys(collect(host).values).length > 0;
    }

    /* 2026-12-24: süzgəclə səhifədən çıxmış sətirlərin yazılmamış balları (`state.hidden`) qaralamada qalır. */
    function keepHidden(host, payload) {
        state.hidden = window.EMSExamScoreDraftStore.hiddenRows(host, payload, state.lost);
        return Object.keys(state.hidden).length;
    }

    function fullPayload(host) {
        var payload = collect(host);
        payload.values = Object.assign({}, state.hidden, payload.values);
        return payload;
    }

    function hiddenNote() {
        var n = Object.keys(state.hidden).length;
        return n ? t("draft-hidden").replace("%(n)s", String(n)) : "";
    }

    function draftUrl(host, withQuery) {
        var url = host.getAttribute("data-draft-url") || "";
        if (!url || !withQuery) {
            return url;
        }
        return url + "?offering=" + encodeURIComponent(host.getAttribute("data-offering")) +
            "&assessment=" + encodeURIComponent(host.getAttribute("data-assessment")) +
            "&org=" + encodeURIComponent(host.getAttribute("data-org") || "") +
            "&device=" + encodeURIComponent(window.EMSExamScoreDraftStore.device());
    }

    function setStatus(host, text) {
        var bar = host.querySelector("[data-ese-draft-status]");
        if (bar) {
            bar.textContent = [text, hiddenNote()].filter(Boolean).join(" · ");
        }
    }

    function persist(host) {
        if (!host || !api()) {
            return;
        }
        var payload = fullPayload(host);
        var empty = !Object.keys(payload.values).length && !payload.lost;
        var text = JSON.stringify(payload);
        if (text === state.lastSent) {
            return state.localOk;
        }
        state.lastSent = text;
        var key = storageKey(host);
        // `synced: false` — serverə hələ çatmayıb; bərpada saatdan asılı olmadan qalib gəlir (2026-12-09).
        var localOk = storage(empty ? "remove" : "set", key, { payload: payload, saved_at: new Date().toISOString(), synced: false });
        state.localOk = localOk;
        var core = window.EMSCore;
        if (!core || typeof core.fetchJSON !== "function" || !draftUrl(host)) {
            return localOk;
        }
        var sent = Date.now();
        var seq = ++state.seq; // yalnız SON sorğunun nəticəsi zolağa yazılır
        var current = function () {
            return seq === state.seq;
        };
        if (!empty) { // L5: asılı qalan sorğuda zolaq boş qalmırdı — «saxlanılır…», gecikəndə «cavab yoxdur»
            setStatus(host, t("draft-saving"));
            window.setTimeout(function () {
                if (current() && state.pending === seq) {
                    setStatus(host, (localOk ? t("draft-slow") : t("draft-none")) + " · " + window.EMSExamScoreDraftStore.timeLabel(new Date()));
                }
            }, SLOW_MS);
        }
        state.pending = seq;
        var request = empty
            ? core.fetchJSON(draftUrl(host, true), { method: "DELETE" })
            : core.fetchJSON(draftUrl(host, true), {
                method: "POST",
                data: {
                    offering: host.getAttribute("data-offering"),
                    assessment: host.getAttribute("data-assessment"),
                    org: host.getAttribute("data-org") || "",
                    payload: payload,
                },
            });
        request.then(function (data) {
            syncClock(host, data, sent);
            var stored = storage("get", key);
            if (!empty && stored && JSON.stringify(stored.payload) === text) {
                stored.synced = true; // eyni məzmun serverdədir — artıq «yalnız bu cihazda» deyil
                storage("set", key, stored);
            }
            if (current()) {
                state.pending = 0;
                setStatus(host, empty ? "" : t("draft-saved") + " · " + window.EMSExamScoreDraftStore.timeLabel(new Date()));
            }
        }).catch(function (err) {
            if (current()) {
                state.pending = 0;
                state.lastSent = ""; // növbəti dəyişiklikdə yenidən cəhd
            }
            if (!empty && current()) { // J/B2: brauzerə də yazılmayıbsa «bu cihazda saxlanıldı» demirik
                setStatus(host, failText(err, localOk) + " · " + window.EMSExamScoreDraftStore.timeLabel(new Date()));
            }
        });
        return localOk;
    }

    /* J/B3 (c): girişə yönləndirilən sorğu (401) şəbəkə xətası DEYİL — zolaq «sessiya başa çatıb» deyir. */
    function failText(err, localOk) {
        var session = window.EMSSession;
        var ended = !!(err && err.status === 401) || !!(session && typeof session.isExpired === "function" && session.isExpired());
        if (ended) {
            return localOk ? t("draft-session") : t("draft-session-none");
        }
        return localOk ? t("draft-local") || t("draft-saved") : t("draft-none");
    }

    function schedule() {
        window.clearTimeout(state.timer);
        state.timer = window.setTimeout(function () {
            persist(root());
        }, SAVE_DELAY);
    }

    DELEGATE.on("change", "[data-ese-form]", schedule);
    DELEGATE.on("input", "[data-ese-form]", schedule);
    DELEGATE.on("input", "[data-ese-columns]", schedule);
    DELEGATE.on("click", "[data-ese-columns]", schedule);

    /* ---- Bərpa ---------------------------------------------------------------- */

    function applyValue(select, value) {
        if (value === "" || select.querySelector('option[value="' + value + '"]')) {
            select.value = value;
            api().syncPlaceholderToggle(select);
            if (window.EMSBootstrapSelect && select.dataset.bootstrapSelectReady === "true") {
                window.EMSBootstrapSelect.sync(select);
            }
        }
    }

    function differs(row, item) {
        var score = api().scoreInput(row);
        var appeal = row.querySelector("[data-ese-appeal]");
        var q = Array.prototype.map.call(row.querySelectorAll("[data-ese-q]"), function (select) {
            return select.value || "";
        });
        return (item.q || []).some(function (value, index) {
            return index < q.length && String(value || "") !== q[index];
        }) || (!!score && item.score !== undefined && String(item.score || "") !== (score.value || "")) ||
            (!!appeal && item.appeal !== undefined && String(item.appeal || "") !== (appeal.value || "")) ||
            (hasRetake(row) && !!item.rt && retake().differs(row, item.rt));
    }

    /* Qaytarır: bərpa olunan sətir sayı (0 — heç nə; köhnəlmiş sətirlər sayılmır). */
    function restore(host, payload, savedAt) {
        if (!payload || !payload.values || (!Object.keys(payload.values).length && !payload.lost)) {
            return 0;
        }
        var applied = 0;
        var hidden = keepHidden(host, payload);
        var lost = [];
        (payload.lost || []).forEach(function (item) {
            var row = host.querySelector('[data-ese-row][data-enrollment="' + (item.row || item.id) + '"]');
            if (row && win() && !stale(row, item)) {
                lost.push(lostItem(row, item)); // bazada hələ köhnə dəyərdir — xəbərdarlıq qalır
            }
        });
        // Variantlar (0..maks) qurulmamışsa seçim bərpa olunmurdu (S1 «—», yekun köhnə) — əvvəl şəbəkə.
        api().applyQuestionGrid(host);
        var cols = host.querySelector("[data-ese-question-maxes]");
        if (payload.columns && cols && payload.columns !== cols.value && columns()) {
            columns().setColumns(host, payload.columns.split(",").map(Number));
        }
        if (payload.mode && columns() && host.querySelector('[data-ese-mode="' + payload.mode + '"]')) {
            columns().setMode(host, payload.mode);
        }
        api().rows(host).forEach(function (row) {
            var item = payload.values[row.getAttribute("data-enrollment")];
            if (!item || stale(row, item)) {
                return;
            }
            if (differs(row, item)) {
                applied += 1;
            }
            var appeal = row.querySelector("[data-ese-appeal]");
            if (appeal && !appeal.disabled && item.appeal !== undefined) {
                appealMeta(appeal, item.am);
                applyValue(appeal, String(item.appeal || "")); // «Yekun» sətirdə də apellyasiya açıqdır
            }
            if (hasRetake(row) && item.rt) {
                retake().restore(row, item.rt); // 25 % xanaları öz kilidinə tabedir (bağlı xana bərpa olunmur)
            }
            if (api().rowLocked(row, host)) {
                // Qaralamadakı bal bu sətrin pəncərəsi bağlanandan sonra bərpa olunmur — səssiz itməsin (QA 2026-12-09).
                var w = win();
                if (w && row.getAttribute("data-final") === "1" && w.rowScore(row, true) !== w.rowScore(row, false, item)) {
                    lost.push(lostItem(row, item));
                }
                return;
            }
            row.querySelectorAll("[data-ese-q]").forEach(function (select, index) {
                if (!select.disabled && item.q && index < item.q.length) {
                    applyValue(select, String(item.q[index] || ""));
                }
            });
            var score = api().scoreInput(row);
            if (score && !score.readOnly && item.score !== undefined) {
                score.value = item.score;
            }
        });
        api().syncAll(host);
        if (applied) {
            showBanner(host, savedAt);
        }
        warnWindowClosed(host, lost);
        state.lastSent = JSON.stringify(fullPayload(host));
        if (hidden) {
            setStatus(host, "");
        }
        return applied + lost.length + hidden;
    }

    function showBanner(host, savedAt) {
        var form = host.querySelector("[data-ese-form]");
        if (!form || host.querySelector("[data-ese-draftbar]")) {
            return;
        }
        var bar = document.createElement("div");
        bar.className = "ems-msg ems-msg--info ese-draftbar";
        bar.setAttribute("data-ese-draftbar", "");
        bar.setAttribute("role", "status");
        var text = document.createElement("span");
        text.textContent = t("draft-restored") + (savedAt ? " · " + window.EMSExamScoreDraftStore.timeLabel(savedAt) : "");
        var discard = document.createElement("button");
        discard.type = "button";
        discard.className = "ems-btn ems-btn--sm ems-btn--ghost";
        discard.setAttribute("data-ese-draft-discard", "");
        discard.textContent = t("draft-discard");
        bar.appendChild(text);
        bar.appendChild(discard);
        form.parentNode.insertBefore(bar, form);
    }

    DELEGATE.on("click", "[data-ese-draft-discard]", function (event, btn) {
        event.preventDefault();
        var host = root();
        var reset = host ? host.querySelector("[data-ese-reset]") : null;
        if (reset) {
            reset.click();
        }
        if (host && columns()) {
            columns().setMode(host, "");
        }
        var bar = btn.closest("[data-ese-draftbar]");
        if (bar) {
            bar.remove();
        }
        state.lost = {};
        state.hidden = {};
        var warning = host ? host.querySelector("[data-ese-window-lost]") : null;
        if (warning) {
            warning.remove();
        }
        persist(host);
    });

    /* Cavab gələnə qədər yazılan bal: bərpa onu «göndərilib» sayır və ya köhnə nüsxə ilə silirdi (2026-12-24). */
    function keepTyped(host) {
        if (state.timer) {
            state.lastSent = "";
            persist(host);
        }
    }

    /* Brauzer qaralaması heç nə bərpa etmədisə (köhnəlib / artıq yazılıb) — silinir. */
    function restoreLocal(host, local) {
        var applied = restore(host, local && local.payload, local && local.saved_at);
        if (local && !applied) {
            storage("remove", storageKey(host));
        }
        keepTyped(host);
        return applied;
    }

    function load(host) {
        var local = storage("get", storageKey(host));
        var core = window.EMSCore;
        if (!core || typeof core.fetchJSON !== "function" || !draftUrl(host)) {
            restoreLocal(host, local);
            return;
        }
        var sent = Date.now();
        core.fetchJSON(draftUrl(host, true)).then(function (data) {
            syncClock(host, data, sent);
            if (root() !== host) {
                return; // panel artıq dəyişib
            }
            // Oflayn yazılan brauzer qaralaması serverdəkindən təzə ola bilər. Serverə ÇATMAMIŞ (`synced: false`)
            // brauzer qaralaması həmişə qalib gəlir — kompüter saatı geri olanda vaxt müqayisəsi onu atırdı (QA 2026-12-09);
            // köhnə (bayraqsız) qaralamada əvvəlki kimi YENİSİ seçilir.
            var unsynced = !!(local && local.payload && local.synced === false);
            var localNewer = !!(local && local.payload && window.EMSExamScoreDraftStore.stamp(local.saved_at) > window.EMSExamScoreDraftStore.stamp(data && data.saved_at));
            if (data && data.draft && !unsynced && !localNewer) {
                restore(host, data.draft, data.saved_at);
                keepTyped(host);
            } else if (restoreLocal(host, local) && unsynced) {
                // L1: serverə çatmamış brauzer qaralaması bərpa olundu və server cavab verir — dərhal göndərilir
                // (başqa cihaz onu növbəti klaviş vuruşunu gözləmədən görür).
                state.lastSent = "";
                persist(host);
            }
        }).catch(function () {
            restoreLocal(host, local);
        });
    }

    /* ---- Geri sayım (daxil edənin 15 dəqiqəlik pəncərəsi) ---------------------- */

    function clock() { // server saatı + erkən kilid (QA 2026-12-09 / 2026-12-18) — `exam_score_entry_clock.js`
        return window.EMSExamScoreEntryClock || null;
    }

    function syncClock(host, data, sent) { // `server_now_ms` cavabda — saat dəqiqləşir
        return clock() ? clock().sync(host, data, sent) : undefined;
    }

    /* QA 2026-12-09: pəncərə yazılmamış dəyişiklik varkən bağlandı — səssiz itmə əvəzinə qalıcı xəbərdarlıq
       (göstərilməsi `exam_score_entry_window.js`-dədir; siyahı `state.lost`-da, qaralamaya da düşür). */
    function win() {
        return window.EMSExamScoreEntryWindow || null;
    }

    function warnWindowClosed(host, items) {
        if (!items.length || !win()) {
            return;
        }
        items.forEach(function (item) {
            state.lost[item.id] = item;
        });
        win().warn(host, state.lost, t("window-closed"), t("window-closed-hint"));
    }

    function lostItem(row, item) {
        return {
            id: (item && item.id) || row.getAttribute("data-enrollment"),
            row: item && item.row ? item.row : undefined, // 25 % xanası: id «e1:rt:score», sətir «e1»
            name: (item && item.name) || row.getAttribute("data-student") || "",
            old: item && item.old !== undefined ? item.old : win().rowScore(row, true),
            value: item && item.value !== undefined ? item.value : win().rowScore(row, false, item),
            init: item && item.init ? item.init : initials(row),
        };
    }

    function tick() {
        var host = root();
        var c = clock();
        if (!host || !api() || !c) {
            return;
        }
        var expired = false;
        var lost = [];
        host.querySelectorAll("[data-ese-row][data-edit-until]").forEach(function (row) {
            var until = Date.parse(row.getAttribute("data-edit-until") || "");
            if (isNaN(until)) {
                return;
            }
            var left = c.left(host, until);
            var label = row.querySelector("[data-ese-window]");
            if (c.due(host, until)) {
                if (win() && win().rowDirty(row) && !host.getAttribute("data-change-mode")) {
                    lost.push(lostItem(row));
                    win().revert(row); // S-xanaları / bal bazadakı dəyərə — cəm və «Yekun» nişanı ilə uyğun (QA 2026-12-18)
                }
                row.setAttribute("data-edit-until", "");
                row.setAttribute("data-final", "1");
                row.classList.add("is-final");
                if (label) {
                    label.hidden = true;
                }
                expired = true;
                return;
            }
            if (label) {
                label.textContent = Math.floor(left / 60) + ":" + ("0" + (left % 60)).slice(-2) + " · " + t("window-left");
            }
        });
        if (expired) {
            api().applyQuestionGrid(host);
            api().syncAll(host);
            warnWindowClosed(host, lost);
            if (lost.length) {
                persist(host); // xəbərdarlıq siyahısı qaralamaya düşsün (tab bağlansa da qalsın)
            }
        }
    }

    window.EMSExamScoreEntryDraft = {
        persist: function () {
            state.lastSent = ""; // məcburi yazı (təsdiq bağlantı yoxlamasından keçmədi)
            return persist(root());
        },
        save: function () { // adi yazı (dəyişiklik yoxdursa sorğu yoxdur); brauzerə yazıldısa true
            return persist(root());
        },
        dirty: function () {
            return isDirty(root());
        },
        pending: function () { return state.pending > 0; }, // server cavabı gözlənilir (`_offline_lock.js`)
        bypass: function (value) { // «çıxışı soruşma» bayrağı — `_draft_guard.js`
            if (value !== undefined) {
                state.bypass = !!value;
            }
            return state.bypass;
        },
        tick: tick, // geri sayım addımı (interval, dəqiq taymer və klik qoruyucusu bunu çağırır)
        lose: function (row, item) { // 25 % xanası yazılmamış dəyişikliklə bağlandı — zolaq + qaralama (QA 2026-12-18)
            var host = root();
            if (host && row && win()) {
                warnWindowClosed(host, [lostItem(row, item)]);
                persist(host);
            }
        },
    };

    window.EMSReady(function () {
        var host = root();
        if (!host || !api() || host.getAttribute("data-ese-draft-ready") === "1") {
            return;
        }
        host.setAttribute("data-ese-draft-ready", "1");
        window.EMSExamScoreDraftStore.purgeForeign(host.getAttribute("data-user"), FOREIGN_TTL_MS); // L6
        window.clearTimeout(state.timer);
        state.timer = null;
        state.bypass = false;
        state.lost = {};
        var kept = storage("get", storageKey(host));
        keepHidden(host, kept && kept.payload); // server cavabını gözləmədən — ilk klaviş artıq tam qaralamanı yazır
        state.lastSent = JSON.stringify(fullPayload(host));
        load(host);
        window.clearInterval(window.__eseCountdown);
        window.__eseCountdown = window.setInterval(tick, 1000);
        tick();
    });
})(window, document);
