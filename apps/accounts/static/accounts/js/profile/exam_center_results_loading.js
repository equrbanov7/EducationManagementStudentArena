/* =========================================================================
   «Yekun imtahan nəticələri» — yüklənmə qatı (sahib 2026-12-09: «açılanda boş ağ qutular, nə baş verdiyi
   bilinmir»). Əsas skriptdən (exam_center_results.js) ƏVVƏL yüklənir: `window.EMSFinalResultsLoading`.

   * `channel()` — bir kanal = bir növ sorğu (cədvəl / xülasə / tənbəl davam). Yeni sorğu köhnəsini
     AbortController ilə dayandırır; gec gələn köhnə cavab heç vaxt təzəsinin üstünə yazılmır.
   * `classify(err)` — "abort" (köhnə sorğu, səssiz) / "offline" (bağlantı yoxdur) / "error".
   * Skeletlər (shimmer — qlobal `skeleton.css`): KPI kartları, ÜMG siyahısı, cədvəl sətirləri.
   * `progress(node)` — nazik üst zolaq; açıq sorğu sayına görə görünür.
   * `state(box, opts)` — yüklənir / xəta / oflayn / boş mətni, xətada «Yenidən cəhd et» düyməsi.
   * `busy(node, on)` — `aria-busy`; `debounce(fn, ms)`; `poller(ms, limit)` — «hazırlanır» halında təkrar soruşma.
   Yalnız DOM qurur — sənəd səviyyəli hadisə bağlamır (AJAX-safe; idempotentlik əsas skriptdədir).
   ========================================================================= */
(function (window, document) {
    "use strict";

    function abortError() {
        var error = new Error("aborted");
        error.name = "AbortError";
        return error;
    }

    function classify(error) {
        if (error && error.name === "AbortError") {
            return "abort";
        }
        if (window.navigator && window.navigator.onLine === false) {
            return "offline";
        }
        // fetch şəbəkə xətası (TypeError, HTTP statusu yoxdur) — bağlantı kəsilib və ya server çatmır.
        if (error && !error.status && error.name === "TypeError") {
            return "offline";
        }
        return "error";
    }

    function channel() {
        var controller = null;
        var seq = 0;
        return {
            run: function (start) {
                if (controller) {
                    controller.abort();
                }
                var mine = ++seq;
                var own = typeof window.AbortController === "function" ? new window.AbortController() : null;
                controller = own;
                function settle() {
                    if (mine !== seq) {
                        throw abortError();
                    }
                    controller = null;
                }
                return start(own ? own.signal : undefined).then(
                    function (data) {
                        settle();
                        return data;
                    },
                    function (error) {
                        settle();
                        throw error;
                    }
                );
            },
            abort: function () {
                seq++;
                if (controller) {
                    controller.abort();
                    controller = null;
                }
            },
            pending: function () {
                return controller !== null;
            }
        };
    }

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) {
            node.className = cls;
        }
        if (text !== undefined && text !== null) {
            node.textContent = String(text);
        }
        return node;
    }

    function line(extra) {
        return el("span", "skeleton skeleton-line" + (extra ? " " + extra : ""));
    }

    function skeletonKpis(wrap, count) {
        if (!wrap) {
            return;
        }
        wrap.textContent = "";
        for (var i = 0; i < count; i++) {
            var card = el("div", "ems-kpi ems-kpi--skeleton efr-skel-kpi");
            card.setAttribute("aria-hidden", "true");
            card.appendChild(line("skeleton-line--w55"));
            card.appendChild(line("skeleton-line--lg efr-skel-kpi__value"));
            card.appendChild(line("skeleton-line--w40"));
            wrap.appendChild(card);
        }
    }

    function skeletonTop(list, count) {
        if (!list) {
            return;
        }
        list.textContent = "";
        for (var i = 0; i < count; i++) {
            var item = el("li", "efr-top__item efr-skel-top");
            item.setAttribute("aria-hidden", "true");
            item.appendChild(el("span", "skeleton skeleton-circle efr-skel-top__rank"));
            var who = el("span", "efr-top__who skeleton-stack");
            who.appendChild(line("skeleton-line--w70"));
            who.appendChild(line("skeleton-line--w40"));
            item.appendChild(who);
            item.appendChild(line("efr-skel-top__score"));
            list.appendChild(item);
        }
    }

    var ROW_WIDTHS = ["skeleton-line--w80", "skeleton-line--w65", "skeleton-line--w70", "skeleton-line--w55"];

    function skeletonRows(body, columns, count) {
        if (!body) {
            return;
        }
        body.textContent = "";
        for (var r = 0; r < count; r++) {
            var tr = el("tr", "efr-skel-row");
            tr.setAttribute("aria-hidden", "true");
            for (var c = 0; c < columns; c++) {
                var td = el("td");
                td.appendChild(line(ROW_WIDTHS[(r + c) % ROW_WIDTHS.length]));
                tr.appendChild(td);
            }
            body.appendChild(tr);
        }
    }

    function busy(node, on) {
        if (node) {
            node.setAttribute("aria-busy", on ? "true" : "false");
        }
    }

    /* Nazik üst zolaq: `start()` / `done()` cütləri sayılır — son sorğu bitəndə gizlənir. */
    function progress(node) {
        var open = 0;
        function paint() {
            if (node) {
                node.classList.toggle("is-active", open > 0);
            }
        }
        return {
            start: function () {
                open += 1;
                paint();
            },
            done: function () {
                open = Math.max(0, open - 1);
                paint();
            },
            active: function () {
                return open > 0;
            }
        };
    }

    var ICONS = {
        loading: "efr-spinner",
        error: "fas fa-triangle-exclamation",
        offline: "fas fa-wifi",
        empty: "fas fa-inbox"
    };

    /* opts: {kind: loading|error|offline|empty, text, hint, retryLabel, onRetry}; opts yoxdursa — gizlət. */
    function state(box, opts) {
        if (!box) {
            return;
        }
        box.textContent = "";
        if (!opts || !opts.text) {
            box.hidden = true;
            box.removeAttribute("data-kind");
            return;
        }
        var failed = opts.kind === "error" || opts.kind === "offline";
        box.hidden = false;
        box.setAttribute("data-kind", opts.kind || "");
        box.setAttribute("role", failed ? "alert" : "status");
        box.className = box.className.replace(/\s*ems-state--error/g, "") + (failed ? " ems-state--error" : "");
        var icon = el(opts.kind === "loading" ? "span" : "i", "ems-state__icon " + (ICONS[opts.kind] || ""));
        icon.setAttribute("aria-hidden", "true");
        box.appendChild(icon);
        box.appendChild(el("p", "ems-state__title efr-state__text", opts.text));
        if (opts.hint) {
            box.appendChild(el("p", "ems-state__body efr-state__hint", opts.hint));
        }
        if (failed && typeof opts.onRetry === "function") {
            var retry = el("button", "ems-btn ems-btn--sm efr-retry");
            retry.type = "button";
            retry.setAttribute("data-efr-retry", "");
            var glyph = el("i", "fas fa-rotate-right");
            glyph.setAttribute("aria-hidden", "true");
            retry.appendChild(glyph);
            retry.appendChild(document.createTextNode(" " + (opts.retryLabel || "")));
            retry.addEventListener("click", opts.onRetry);
            box.appendChild(retry);
        }
    }

    function debounce(fn, wait) {
        var timer = null;
        function run() {
            var args = arguments;
            if (timer) {
                window.clearTimeout(timer);
            }
            timer = window.setTimeout(function () {
                timer = null;
                fn.apply(null, args);
            }, wait);
        }
        run.cancel = function () {
            if (timer) {
                window.clearTimeout(timer);
                timer = null;
            }
        };
        return run;
    }

    /* Gecikmə ilə təkrar soruşma (semestr arxa planda qurulur): `wait(fn)` — `limit` dəfəyə qədər, eyni anda bir. */
    function poller(delay, limit) {
        var timer = null;
        var tries = 0;
        return {
            wait: function (fn) {
                if (timer || tries >= limit) {
                    return false;
                }
                tries += 1;
                timer = window.setTimeout(function () {
                    timer = null;
                    fn();
                }, delay);
                return true;
            },
            reset: function () {
                tries = 0;
            },
            cancel: function () {
                if (timer) {
                    window.clearTimeout(timer);
                    timer = null;
                }
            }
        };
    }

    window.EMSFinalResultsLoading = {
        poller: poller,
        busy: busy,
        channel: channel,
        classify: classify,
        debounce: debounce,
        progress: progress,
        skeletonKpis: skeletonKpis,
        skeletonRows: skeletonRows,
        skeletonTop: skeletonTop,
        state: state
    };
})(window, document);
