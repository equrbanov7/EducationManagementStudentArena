/*
 * exam_score_entry_clock.js — «İmtahan balının daxil edilməsi»: SERVER SAATI və pəncərənin DƏQİQ bağlanması
 * (sahib 2026-12-18: «server bağladığı anda ekran artıq bağlı olsun; server rədd edən dəyər ekranda yazılmış /
 * dəyişdirilə bilən kimi görünməsin»). Əvvəl: 15 dəqiqəlik pəncərə 1 s addımla və gecikən saatla (`data-server-now`
 * tam saniyə, yükləmə gecikməsi fərqə düşürdü) bağlanırdı, 25 % xanası isə CİHAZ saatı ilə və 15 s-də bir yoxlanırdı.
 *
 *   · Saat: `data-server-now-ms` (render anı, ms; yoxdursa `data-server-now` san.) — fərq aşağı sərhəddir; qaralama
 *     ünvanının hər cavabındakı `server_now_ms` (GET / POST / bağlantı yoxlaması) ilə dəqiqləşir (ən qısa gediş-gəliş).
 *   · Erkən kilid: sətir / 25 % xanası `until − EARLY_MS ≤ serverNow` olanda bağlanır (journal_cell_lock_timer.js kimi).
 *   · Dəqiq taymer ən yaxın son ana qurulur (1 s addım gözlənilmir); klik / fokus anında da yoxlanır (vaxtı keçibsə
 *     xana açılmır). Bağlanmanın özü (geri qaytarma + «yazılmadı» zolağı) `_draft.js` tick və `_retake.js` apply-dadır.
 *   · Təsdiqdən əvvəl bağlantı yoxlaması (`ping`, əvvəl `_confirm.js`-də idi) + dialoqun sadaladığı sətir yoxlamaya
 *     qədər bağlanıbsa (`closing`) göndəriş dayanır — sətir dialoqdakı xətada adı ilə göstərilir, səssiz düşmür.
 *
 * API: `window.EMSExamScoreEntryClock`. CSP: inline yoxdur. AJAX-safe: sənəd dinləyiciləri `EMSReady.once` ilə BİR
 * dəfə (capture — `EMSDelegate`-dən əvvəl), taymer hər swap-da yenidən qurulur.
 */
(function (window, document) {
    "use strict";

    var EARLY_MS = 3000; // server bağlamazdan əvvəl kilid (şəbəkə + saat xətası üçün ehtiyat)
    var SUBMIT_MS = 2000; // göndərişin serverə çatma ehtiyatı (təsdiq anında)
    var MAX_WAIT_MS = 60000;
    var PING_TIMEOUT_MS = 8000;
    var timer = 0;

    function root() {
        return document.querySelector("[data-ese-root]");
    }

    function parse(value) {
        var at = Date.parse(value || "");
        return isNaN(at) ? null : at;
    }

    /* Render anının server vaxtı (ms) — aşağı sərhəd: server onu cavabdan ƏVVƏL yazıb. */
    function base(host) {
        if (host._eseClockBase === undefined) {
            var ms = parseInt(host.getAttribute("data-server-now-ms") || "", 10);
            var sec = parseInt(host.getAttribute("data-server-now") || "", 10);
            var server = !isNaN(ms) ? ms : !isNaN(sec) ? sec * 1000 : NaN;
            host._eseClockBase = isNaN(server) ? 0 : server - Date.now();
            host._eseClockOffset = host._eseClockBase;
        }
        return host._eseClockBase;
    }

    function now(host) {
        if (!host) {
            return Date.now();
        }
        base(host);
        return Date.now() + host._eseClockOffset;
    }

    /* Son an keçibmi (erkən ehtiyatla). `extra` — əlavə ehtiyat (təsdiq anında göndərişin gedişi). */
    function due(host, until, extra) {
        return until !== null && until !== undefined && until - EARLY_MS - (extra || 0) <= now(host);
    }

    /* Bağlanmağa qalan tam saniyələr (geri sayım etiketi — 0:00 kilid anıdır). */
    function left(host, until) {
        return Math.floor((until - EARLY_MS - now(host)) / 1000);
    }

    /* Serverin JSON cavabı (`server_now_ms`) ilə dəqiqləşmə: ən qısa gediş-gəlişli nümunə saxlanılır. */
    function sync(host, data, sentAt) {
        var server = data ? Number(data.server_now_ms) : NaN;
        if (!host || !server || isNaN(server) || !sentAt) {
            return;
        }
        var received = Date.now();
        var rtt = Math.max(0, received - sentAt);
        base(host);
        if (host._eseClockRtt !== undefined && rtt > host._eseClockRtt) {
            return;
        }
        host._eseClockRtt = rtt;
        host._eseClockOffset = Math.max(host._eseClockBase, server - (sentAt + received) / 2);
        arm(host);
    }

    function windowed(host) {
        return Array.prototype.slice.call(
            host.querySelectorAll('[data-ese-row][data-edit-until]:not([data-edit-until=""]), [data-ese-rt][data-edit-until]:not([data-edit-until=""])')
        );
    }

    function dueAny(host) {
        return windowed(host).some(function (el) {
            return due(host, parse(el.getAttribute("data-edit-until")));
        });
    }

    /* Vaxtı keçmiş sətirləri / 25 % xanalarını bağla (geri qaytarma + xəbərdarlıq qardaş modullardadır). */
    function expire(host) {
        if (!host) {
            return;
        }
        var draft = window.EMSExamScoreEntryDraft;
        var retake = window.EMSExamScoreEntryRetake;
        var rtDue = host.querySelector('[data-ese-rt][data-edit-until]:not([data-edit-until=""])') && dueAny(host);
        if (draft && typeof draft.tick === "function") {
            draft.tick();
        }
        if (retake && rtDue) {
            retake.apply(host);
        }
    }

    /* Ən yaxın (gələcək) son ana dəqiq taymer; ≤ 60 s sonra yenidən qurulur (yuxu / saat dəyişikliyi). */
    function arm(host) {
        window.clearTimeout(timer);
        timer = 0;
        if (!host || root() !== host) {
            return;
        }
        var wait = MAX_WAIT_MS;
        windowed(host).forEach(function (el) {
            var until = parse(el.getAttribute("data-edit-until"));
            if (until !== null && !due(host, until)) {
                wait = Math.min(wait, until - EARLY_MS - now(host));
            }
        });
        timer = window.setTimeout(function () {
            var current = root();
            expire(current);
            arm(current);
        }, Math.max(0, wait));
    }

    /* Klik / fokus anında: son an keçibsə əvvəl bağla, xana artıq bağlıdırsa hadisə ötürülmür. */
    function guard(event) {
        var target = event.target;
        if (!target || typeof target.closest !== "function") {
            return;
        }
        var cell = target.closest("[data-ese-row] [data-ese-qwrap], [data-ese-row] [data-ese-score], [data-ese-rt-wrap]");
        var host = cell ? root() : null;
        if (!host || !host.contains(cell) || !dueAny(host)) {
            return;
        }
        expire(host);
        var control = cell.hasAttribute("data-ese-score") ? cell : cell.querySelector("[data-ese-q], [data-ese-rt], [data-ese-appeal]");
        if (control && control.disabled) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    /* Bağlantı + sessiya yoxlaması (qaralama ünvanına GET, yan təsirsiz) + saat dəqiqləşməsi.
       Qaytarır: "" | "offline" | "session". */
    function ping(host) {
        if (window.navigator && window.navigator.onLine === false) {
            return Promise.resolve("offline");
        }
        var url = host.getAttribute("data-draft-url") || "";
        if (!url || typeof window.fetch !== "function") {
            return Promise.resolve("");
        }
        url += "?offering=" + encodeURIComponent(host.getAttribute("data-offering") || "") +
            "&assessment=" + encodeURIComponent(host.getAttribute("data-assessment") || "") +
            "&org=" + encodeURIComponent(host.getAttribute("data-org") || "");
        var options = { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } };
        var abort = 0;
        if (typeof window.AbortController === "function") {
            var controller = new window.AbortController();
            options.signal = controller.signal;
            abort = window.setTimeout(function () {
                controller.abort();
            }, PING_TIMEOUT_MS);
        }
        var sent = Date.now();
        return window.fetch(url, options).then(function (response) {
            window.clearTimeout(abort);
            if (response.redirected || response.status === 401) {
                return "session";
            }
            if (response.status >= 500) {
                return "offline";
            }
            if (typeof response.json !== "function") {
                return "";
            }
            return response.json().then(function (data) {
                sync(host, data, sent);
                return "";
            }, function () {
                return "";
            });
        }, function () {
            window.clearTimeout(abort);
            return "offline";
        });
    }

    function rowName(el) {
        var row = el.closest("[data-ese-row]");
        return (row ? row.getAttribute("data-student") : "") || el.getAttribute("data-student") || "";
    }

    /* Təsdiq dialoqunun yazacağı pəncərəli xanalar (sətir və ya 25 % xanası) — göndərişdən ƏVVƏL. */
    function listed(host) {
        var entry = window.EMSExamScoreEntry;
        var win = window.EMSExamScoreEntryWindow;
        return windowed(host).filter(function (el) {
            if (el.hasAttribute("data-ese-rt")) {
                return !el.disabled && (el.value || "") !== (el.getAttribute("data-initial") || "");
            }
            return !!entry && !!win && !entry.rowLocked(el, host) && win.rowDirty(el);
        });
    }

    /* Yoxlamadan sonra: `listed` xanalarından göndəriş serverə çatana qədər bağlanacaq olanı indi bağla; bağlananların
       adları qaytarılır (boş — göndərmək olar). Bağlanan sətir geri qaytarılır və «yazılmadı» zolağına düşür. */
    function closing(host, items) {
        (items || []).forEach(function (el) {
            if (due(host, parse(el.getAttribute("data-edit-until")), SUBMIT_MS)) {
                el.setAttribute("data-edit-until", new Date(0).toISOString());
            }
        });
        expire(host);
        var entry = window.EMSExamScoreEntry;
        return (items || []).filter(function (el) {
            return el.hasAttribute("data-ese-rt") ? el.disabled : !!entry && entry.rowLocked(el, host);
        }).map(rowName);
    }

    window.EMSExamScoreEntryClock = {
        EARLY_MS: EARLY_MS,
        now: now,
        due: due,
        left: left,
        sync: sync,
        expire: expire,
        arm: arm,
        ping: ping,
        listed: listed,
        closing: closing,
    };

    window.EMSReady.once("ese-clock-guards", function () {
        document.addEventListener("mousedown", guard, true);
        document.addEventListener("focusin", guard, true);
        document.addEventListener("click", guard, true);
    });

    window.EMSReady(function () {
        var host = root();
        if (host) {
            base(host);
            arm(host);
        }
    });
})(window, document);
