/*
 * exam_score_entry_appeal.js — «İmtahan balının daxil edilməsi»: «Apellyasiya balı» xanası (sahib 2026-11-17).
 *
 * Sahib: «balın yanında appel xanası da olsun, yəni 2 xana. Appelyasiya xanasından gələn bal əsas götürülür.»
 * Server qaydası `apps/registrar/exam_score_appeal.py`-dadır; bu fayl yalnız UX-dir:
 *   · xananın yoxlanması (0..maks tam ədəd, boş = toxunma) və dəyişiklik işarəsi (`is-dirty` / `is-invalid`);
 *   · `window.EMSExamScoreEntryAppeal` — təsdiq dialoqu (`exam_score_entry_confirm.js`) dəyişən apellyasiya
 *     xanalarını oxuyur: sayı xülasəyə düşür və apellyasiya SƏNƏDİ tələb olunur.
 *
 * Sahib 2026-11-18: xana S-xanaları kimi SEÇİMDİR (0..maks — `exam_score_entry.js` `applyQuestionGrid` qurur);
 * seçim dəyişəndə sətir sinxronlaşır — yekun xana apellyasiya balını göstərir, hərf/cəm ondan hesablanır.
 *
 * Sahib 2026-12-15: MİDTERMDƏ modal yoxdur — xana sadə seçimdir, yalnız apellyasiya xanaları dəyişibsə «Yadda saxla»
 * birbaşa yazır (`simple` / `justify`); FİNALDA xanaya klik modal açır (`opensModal` → `_retake_appeal.js`: müəllim +
 * bal, istəyə bağlı səbəb gizli sahələrə düşür). Finalda müəllim adı MƏCBURİDİR, səbəb yox (sahib 2026-12-15, ardı).
 *
 * CSP: inline yoxdur. AJAX-safe: `EMSDelegate` (açar `change|[data-ese-appeal]` — yalnız burada).
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    function inputs(host) {
        return host ? Array.prototype.slice.call(host.querySelectorAll("[data-ese-appeal]")) : [];
    }

    function state(input) {
        var raw = (input.value || "").trim();
        var initial = input.getAttribute("data-initial") || "";
        if (input.disabled || raw === "" || raw === initial) {
            return { dirty: false, invalid: false };
        }
        var max = Number(input.getAttribute("data-appeal-max") || input.getAttribute("max") || "0");
        var value = Number(raw);
        var ok = /^\d+$/.test(raw) && value >= 0 && value <= max;
        return { dirty: true, invalid: !ok };
    }

    function toggleOf(input) {
        var wrap = input.closest("[data-ese-qwrap]");
        return wrap ? wrap.querySelector(".bootstrap-single-select__toggle") : null;
    }

    function paint(input) {
        var s = state(input);
        var toggle = toggleOf(input);
        [input, toggle].forEach(function (el) {
            if (el) {
                el.classList.toggle("is-dirty", s.dirty && !s.invalid);
                el.classList.toggle("is-invalid", s.invalid);
            }
        });
        if (s.invalid) {
            input.setAttribute("aria-invalid", "true");
        } else {
            input.removeAttribute("aria-invalid");
        }
        return s;
    }

    function entry() {
        return window.EMSExamScoreEntry || null;
    }

    function valueOf(cell, selector) {
        var el = cell ? cell.querySelector(selector) : null;
        return el ? (el.value || "").trim() : "";
    }

    /* Modal müəllimi (siyahıdan və ya «Digər» ilə yazılmış ad) bu xanaya yazıbmı. */
    function documented(cell) {
        return !!(valueOf(cell, "[data-ese-rt-appeal-teacher]") || valueOf(cell, "[data-ese-rt-appeal-teacher-name]"));
    }

    function clearModal(cell) {
        if (cell) {
            cell.querySelectorAll("[data-ese-rt-appeal-teacher], [data-ese-rt-appeal-teacher-name], [data-ese-rt-appeal-note]").forEach(function (el) {
                el.value = "";
            });
        }
    }

    function cellOf(input) {
        return input.closest('[data-ese-appeal-cell], [data-ese-rt-cell="appeal"]'); // yalnız finalda (server `s.appeal_modal`)
    }

    function setValue(input, value) {
        var text = String(value === null || value === undefined ? "" : value);
        if (text !== "" && !input.querySelector('option[value="' + text + '"]')) {
            var option = document.createElement("option");
            option.value = text;
            option.textContent = text;
            input.appendChild(option);
        }
        input.value = text;
        input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function simple(host) {
        return host.getAttribute("data-assessment") === "midterm";
    }

    DELEGATE.on("change", "[data-ese-appeal]", function (event, input) {
        paint(input);
        if (entry()) {
            entry().syncPlaceholderToggle(input);
            entry().onRowInput(input);
        }
    });

    window.EMSExamScoreEntryAppeal = {
        documented: documented,
        simple: simple,
        set: setValue,
        /* Xana finaldadırsa dropdown yerinə modal açılır; açıldısa `true`. */
        opensModal: function (input, typed) {
            var modal = window.EMSExamScoreEntryRetakeAppeal;
            if (!input || input.disabled || !cellOf(input) || !modal) {
                return false;
            }
            modal.open(input, typed);
            return true;
        },
        /* Seçimdən imtina (Backspace): bazadakı bala qayıdır, modalın yazdığı müəllim + səbəb silinir. */
        undo: function (input) {
            clearModal(cellOf(input));
            setValue(input, input.getAttribute("data-initial") || "");
        },
        /* Qaralama (`_draft.js`): modalın gizli sahələri — [müəllim id, ad, səbəb]; midtermdə `undefined`. */
        meta: function (input, values) {
            var cell = input ? cellOf(input) : null;
            if (!cell) {
                return undefined;
            }
            return ["teacher", "teacher-name", "note"].map(function (key, index) {
                var el = cell.querySelector("[data-ese-rt-appeal-" + key + "]");
                if (el && values) {
                    el.value = String(values[index] || "");
                }
                return el ? el.value || "" : "";
            });
        },
        /* Təsdiq dialoqunda hansı təqdimat bloku açılır və «Qeyd» məcburidirmi: {kind, note}.
           `ctx`: 25% xanaları (`retakes`), dəyişiklik rejimi (`mode`), bitmiş dövr (`period`), sənəd açarı (`file`). */
        need: function (host, summary, ctx) {
            var items = this.changes(host).concat(ctx.retakes.filter(function (item) { return item.appeal; }));
            var edited = !!summary.changes || ctx.retakes.some(function (item) { return !item.appeal && item.old !== ""; });
            if (ctx.period && (summary.writes || items.length || ctx.retakes.length)) {
                return { kind: "period", note: true };
            }
            if (ctx.mode && ctx.mode !== "appeal" && edited) {
                return { kind: ctx.mode, note: true };
            }
            var byMode = ctx.mode === "appeal" && edited;
            var note = !simple(host) && byMode; // xanada səbəb istəyə bağlıdır, müəllim adını modal tələb edir
            var file = ctx.file && (byMode || items.length > 0);
            return { kind: note || file ? "appeal" : "", note: note };
        },
        /* Dəyişən (yazılacaq) xanalar: [{name, old, value}] — etibarsız xana daxil deyil. */
        changes: function (host) {
            var list = [];
            inputs(host).forEach(function (input) {
                var s = paint(input);
                if (s.dirty && !s.invalid) {
                    // QA 2026-12-19 (E/L4): əvvəlki apellyasiya yoxdursa «köhnə» = imtahan balı («— → 28» yox, «25 → 28»).
                    var row = input.closest("[data-ese-row]");
                    var exam = row ? row.querySelector("[data-ese-score]") : null;
                    list.push({
                        name: input.getAttribute("data-student") || "",
                        old: input.getAttribute("data-initial") || (exam ? exam.getAttribute("data-initial") || "" : ""),
                        value: (input.value || "").trim()
                    });
                }
            });
            return list;
        },
        /* İlk etibarsız və ya (finalda) müəllimi yazılmamış xana (yoxdursa null). */
        invalid: function (host) {
            var bad = null;
            inputs(host).forEach(function (input) {
                var s = paint(input);
                if (!bad && (s.invalid || (s.dirty && cellOf(input) && !documented(cellOf(input))))) {
                    bad = input;
                }
            });
            return bad;
        },
        reset: function (host) {
            inputs(host).forEach(function (input) {
                input.value = input.getAttribute("data-initial") || "";
                clearModal(cellOf(input));
                if (entry()) {
                    entry().syncPlaceholderToggle(input);
                }
                if (window.EMSBootstrapSelect && input.dataset.bootstrapSelectReady === "true") {
                    window.EMSBootstrapSelect.sync(input);
                }
                paint(input);
            });
        }
    };
})(window, document);
