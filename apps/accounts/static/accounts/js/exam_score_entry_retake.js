/*
 * exam_score_entry_retake.js — «İmtahan balının daxil edilməsi»: «Təkrar imtahan (25%)» və «Təkrar imtahan
 * apellyasiyası» xanaları (sahib 2026-12-09). Server qaydası `apps/registrar/exam_score_retake*.py`-dadır; bu fayl UX-dir:
 *
 *   · xana normalda BAĞLIDIR (`data-on="0"`, tooltip = `data-why`); `data-rt-mode="correction"` olan xana yalnız
 *     «RİM təqdimatı» rejimində açılır (test balı / pəncərə bitib) — rejim kökün `data-change-mode`-undan
 *     (MutationObserver ilə izlənir, `exam_score_entry_columns.js`-ə toxunulmur); `data-edit-until` keçəndə xana bağlanır —
 *     SERVER saatı ilə, 3 s əvvəl, dəqiq taymer + klik/fokus yoxlaması (`exam_score_entry_clock.js`, QA 2026-12-18; əvvəl
 *     cihaz saatı və 15 s-lik yoxlama idi); yazılmamış dəyişiklik geri qaytarılır və «yazılmadı» zolağına düşür;
 *   · tənbəl seçim (0..maks) — apellyasiya xanası ilə eyni komponent (`EMSBootstrapSelect.enhance`);
 *   · dəyişən xana sətrin «Yekun» / «Hərf» önbaxışını 25 % balından hesablayır (tamamlanmış 25 % əsas imtahan balını
 *     ƏVƏZ edir — `finals.effective_exam_score`; server hamısını yenidən hesablayır);
 *   · `window.EMSExamScoreEntryRetake` — təsdiq dialoqu (`_confirm.js`) və qaralama (`_draft.js`) üçün API.
 *
 * CSP: inline yoxdur; mesajlar `[data-ese-rt-head]` data-atributlarından. AJAX-safe: `EMSDelegate` (açarlar
 * `mousedown|[data-ese-rt-toggle]`, `focusin|[data-ese-rt-toggle]`, `change|[data-ese-rt]`,
 * `click|button[data-ese-reset]` — yalnız burada), `EMSReady` idempotentdir (müşahidəçi kökdə bir dəfə).
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    function root() {
        return document.querySelector("[data-ese-root]");
    }

    function entry() {
        return window.EMSExamScoreEntry || null;
    }

    function head(host) {
        return (host || document).querySelector("[data-ese-rt-head]");
    }

    function message(key, host) {
        var el = head(host);
        return el ? el.getAttribute("data-" + key) || "" : "";
    }

    function selects(host, which) {
        var selector = which ? '[data-ese-rt="' + which + '"]' : "[data-ese-rt]";
        return host ? Array.prototype.slice.call(host.querySelectorAll(selector)) : [];
    }

    function toggleOf(select) {
        var wrap = select.closest("[data-ese-rt-wrap]");
        return wrap ? wrap.querySelector(".bootstrap-single-select__toggle") : null;
    }

    function maxOf(select) {
        return Number(select.getAttribute("data-rt-max") || "0");
    }

    /* Apellyasiya xanası modaldan həm müəllim, həm səbəb daşıyırmı (gizli sahələr xananın `td`-sindədir). */
    function appealDocumented(select) {
        var appeal = window.EMSExamScoreEntryAppeal;
        return !!appeal && appeal.documented(select.closest('[data-ese-rt-cell="appeal"]'));
    }

    function expired(select) {
        var until = Date.parse(select.getAttribute("data-edit-until") || "");
        var clock = window.EMSExamScoreEntryClock;
        if (isNaN(until)) {
            return false;
        }
        return clock ? clock.due(root(), until) : until <= Date.now();
    }

    /* Xana bağlıdırmı (server bayrağı + rejim + pəncərə). */
    function locked(select, host) {
        if (expired(select)) {
            select.setAttribute("data-edit-until", "");
            select.setAttribute("data-rt-mode", "correction");
        }
        if (select.getAttribute("data-on") !== "1") {
            return true;
        }
        var mode = select.getAttribute("data-rt-mode") || "";
        return !!mode && (host ? host.getAttribute("data-change-mode") || "" : "") !== mode;
    }

    function syncLabel(select) {
        var toggle = toggleOf(select);
        var label = toggle ? toggle.querySelector(".bootstrap-single-select__label-text") : null;
        if (label) {
            label.textContent = select.value === "" ? "—" : select.value;
        }
        if (toggle) {
            toggle.classList.toggle("is-placeholder", select.value === "");
        }
        if (window.EMSBootstrapSelect && select.dataset.bootstrapSelectReady === "true") {
            window.EMSBootstrapSelect.sync(select);
        }
    }

    function restoreInitial(select) {
        if ((select.value || "") !== (select.getAttribute("data-initial") || "")) {
            select.value = select.getAttribute("data-initial") || "";
            syncLabel(select);
        }
    }

    /* Pəncərə bitdi, xananın yazılmamış dəyişikliyi var — səssiz itmə yox: «yazılmadı» zolağı (`_draft.js` `lose`). */
    function reportLost(select, host, value) {
        var row = select.closest("[data-ese-row]");
        var draft = window.EMSExamScoreEntryDraft;
        if (!row || !draft || typeof draft.lose !== "function") {
            return;
        }
        draft.lose(row, {
            id: row.getAttribute("data-enrollment") + ":rt:" + select.getAttribute("data-ese-rt"),
            row: row.getAttribute("data-enrollment"),
            name: label(select, host) + " — " + (select.getAttribute("data-student") || ""),
            old: select.getAttribute("data-initial") || "",
            value: value,
        });
    }

    /* Bütün xanaların açıq/bağlı vəziyyəti + tooltip. Bağlanan xananın dəyişikliyi geri qaytarılır. */
    function apply(host) {
        selects(host).forEach(function (select) {
            var closing = !select.disabled && expired(select); // indi bağlanır (`locked` son anı silir)
            var off = locked(select, host);
            var lost = off && closing && (select.value || "") !== (select.getAttribute("data-initial") || "") ? select.value : null;
            if (off) {
                restoreInitial(select);
            }
            if (lost !== null) {
                reportLost(select, host, lost);
            }
            select.disabled = off;
            var toggle = toggleOf(select);
            if (toggle) {
                toggle.disabled = off;
                var why = select.getAttribute("data-why") || "";
                if (off && why) {
                    toggle.setAttribute("title", why);
                } else {
                    toggle.removeAttribute("title");
                }
            }
            paint(select);
        });
    }

    function state(select) {
        var raw = (select.value || "").trim();
        var initial = select.getAttribute("data-initial") || "";
        if (select.disabled || raw === "" || raw === initial) {
            return { dirty: false, invalid: false, value: raw };
        }
        var ok = /^\d+$/.test(raw) && Number(raw) >= 0 && Number(raw) <= maxOf(select);
        return { dirty: true, invalid: !ok, value: raw };
    }

    function paint(select) {
        var s = state(select);
        [select, toggleOf(select)].forEach(function (el) {
            if (el) {
                el.classList.toggle("is-dirty", s.dirty && !s.invalid);
                el.classList.toggle("is-invalid", s.invalid);
            }
        });
        if (s.invalid) {
            select.setAttribute("aria-invalid", "true");
        } else {
            select.removeAttribute("aria-invalid");
        }
        return s;
    }

    /* ---- Yekun / hərf önbaxışı (25 % balı əsas imtahan balını əvəz edir) ------------------------------------ */

    function preview(row, value) {
        var api = entry();
        var cfg = api ? api.config() : null;
        var entryCell = row.querySelector("[data-ese-entry]");
        var base = Number(entryCell ? entryCell.getAttribute("data-ese-entry") : 0) || 0;
        var bonus = Number(row.getAttribute("data-bonus") || 0) || 0;
        var total = Math.floor(Math.max(0, Math.min(100, base + value + bonus)) + 0.5);
        var bands = (cfg && cfg.letter_bands) || [];
        var letter = "";
        for (var i = 0; i < bands.length; i += 1) {
            if (total >= Number(bands[i][0])) {
                letter = bands[i][1];
                break;
            }
        }
        var failLetter = bands.length ? bands[bands.length - 1][1] : "F";
        var passed = value >= Number(cfg ? cfg.min_final_exam_score : 0) && total >= Number(cfg ? cfg.pass_threshold : 0);
        return { total: total, letter: passed ? letter || failLetter : failLetter, failed: !passed };
    }

    function rowValue(row) {
        var appeal = row.querySelector('[data-ese-rt="appeal"]');
        var score = row.querySelector('[data-ese-rt="score"]');
        var dirty = false;
        var value = null;
        [appeal, score].some(function (select) {
            if (!select) {
                return false;
            }
            var s = state(select);
            dirty = dirty || (s.dirty && !s.invalid);
            var raw = s.dirty && !s.invalid ? s.value : select.getAttribute("data-initial") || "";
            if (raw !== "" && value === null) {
                value = Number(raw);
            }
            return false;
        });
        return { dirty: dirty, value: value };
    }

    function syncRow(row) {
        var current = rowValue(row);
        if (!current.dirty || current.value === null) {
            return;
        }
        var result = preview(row, current.value);
        var total = row.querySelector("[data-ese-total]");
        var badge = row.querySelector("[data-ese-letter]");
        if (total) {
            total.textContent = String(result.total);
        }
        if (badge) {
            badge.textContent = result.letter;
            badge.className = "ems-badge ese-letter-badge " + (result.failed ? "ems-badge--danger" : "ems-badge--success");
        }
    }

    /* ---- Tənbəl seçim -------------------------------------------------------------------------------------- */

    function buildOptions(select) {
        var max = maxOf(select);
        if (String(select.getAttribute("data-max") || "") === String(max)) {
            return;
        }
        var current = select.value;
        select.textContent = "";
        var blank = document.createElement("option");
        blank.value = "";
        blank.textContent = "—";
        select.appendChild(blank);
        for (var i = 0; i <= max; i += 1) {
            var option = document.createElement("option");
            option.value = String(i);
            option.textContent = String(i);
            select.appendChild(option);
        }
        select.value = current !== "" && Number(current) <= max ? current : "";
        select.setAttribute("data-max", String(max));
    }

    function enhance(toggle, open) {
        var wrap = toggle.closest("[data-ese-rt-wrap]");
        var select = wrap ? wrap.querySelector("[data-ese-rt]") : null;
        if (!select || select.disabled) {
            return;
        }
        buildOptions(select);
        var hadFocus = document.activeElement === toggle;
        var component = window.EMSBootstrapSelect ? window.EMSBootstrapSelect.enhance(select) : null;
        var real = wrap.querySelector(".bootstrap-single-select__dropdown .bootstrap-single-select__toggle");
        if (!component || !real) {
            return;
        }
        toggle.remove();
        real.setAttribute("aria-label", select.getAttribute("aria-label") || "");
        if (open || hadFocus) {
            real.focus();
            if (open && window.bootstrap && window.bootstrap.Dropdown) {
                window.bootstrap.Dropdown.getOrCreateInstance(real).show();
            }
        }
    }

    /* Apellyasiya xanasının seçimi (açıqdırsa) — modal bu xananı idarə edir (sahib 2026-12-13: müəllim + bal + səbəb). */
    function appealSelectOf(toggle) {
        var wrap = toggle.closest("[data-ese-rt-wrap]");
        var select = wrap ? wrap.querySelector('[data-ese-rt="appeal"]') : null;
        return select && !select.disabled ? select : null;
    }

    function openAppealModal(toggle) {
        var select = appealSelectOf(toggle);
        var api = window.EMSExamScoreEntryRetakeAppeal;
        if (select && api) {
            api.open(select);
            return true;
        }
        return false;
    }

    DELEGATE.on("mousedown", "[data-ese-rt-toggle]", function (event, toggle) {
        if (event.button !== 0 || toggle.disabled) {
            return;
        }
        event.preventDefault();
        if (openAppealModal(toggle)) {
            return; // apellyasiya xanası dropdown yerinə modal açır
        }
        enhance(toggle, true);
    });

    DELEGATE.on("focusin", "[data-ese-rt-toggle]", function (event, toggle) {
        if (appealSelectOf(toggle)) {
            return; // apellyasiya modalı yalnız klik / Enter ilə açılır, fokusda yox
        }
        enhance(toggle, false);
    });

    DELEGATE.on("keydown", "[data-ese-rt-toggle]", function (event, toggle) {
        if ((event.key === "Enter" || event.key === " ") && !toggle.disabled && appealSelectOf(toggle)) {
            event.preventDefault();
            openAppealModal(toggle);
        }
    });

    DELEGATE.on("change", "[data-ese-rt]", function (event, select) {
        syncLabel(select);
        paint(select);
        var api = entry();
        if (api) {
            api.onRowInput(select); // xülasə + sətrin öz (imtahan) vəziyyəti
        }
        var row = select.closest("[data-ese-row]");
        if (row) {
            syncRow(row);
        }
    });

    function reset(host) {
        selects(host).forEach(function (select) {
            restoreInitial(select);
            paint(select);
        });
    }

    // Açar `click|[data-ese-reset]` `_nav.js`-indir — burada fərqli seçici (hər ikisi işləyir).
    DELEGATE.on("click", "button[data-ese-reset]", function () {
        reset(root());
    });

    /* ---- Qardaş modullar üçün API -------------------------------------------------------------------------- */

    function label(select, host) {
        return message(select.getAttribute("data-ese-rt") === "appeal" ? "label-appeal" : "label-score", host);
    }

    window.EMSExamScoreEntryRetake = {
        apply: apply,
        preview: preview,
        message: message,
        /* Yazılacaq xanalar: [{name, old, value, appeal, label}] — etibarsız xana daxil deyil. */
        changes: function (host) {
            var list = [];
            selects(host).forEach(function (select) {
                var s = paint(select);
                if (s.dirty && !s.invalid) {
                    var isAppeal = select.getAttribute("data-ese-rt") === "appeal";
                    list.push({
                        name: select.getAttribute("data-student") || "",
                        old: select.getAttribute("data-initial") || "",
                        value: s.value,
                        appeal: isAppeal,
                        label: label(select, host),
                    });
                }
            });
            return list;
        },
        /* Modal apellyasiya xanasını yazır: variantı təmin et, dəyəri qoy, `change` yay (önbaxış + xülasə yenilənir). */
        setAppeal: function (select, value) {
            if (!select) {
                return;
            }
            var text = value === null || value === undefined ? "" : String(value);
            if (text !== "" && !select.querySelector('option[value="' + text + '"]')) {
                var option = document.createElement("option");
                option.value = text;
                option.textContent = text;
                select.appendChild(option);
            }
            select.value = text;
            select.dispatchEvent(new Event("change", { bubbles: true }));
        },
        invalid: function (host) {
            var bad = null;
            selects(host).forEach(function (select) {
                var s = paint(select);
                var unnamed = s.dirty && select.getAttribute("data-ese-rt") === "appeal" && !appealDocumented(select);
                if (!bad && (s.invalid || unnamed)) { // apellyasiyada müəllim adı məcburidir (2026-12-15)
                    bad = select;
                }
            });
            return bad;
        },
        reset: reset,
        /* Qaralama: sətrin bazadakı dəyərləri / cari dəyərlər / bərpa. */
        initials: function (row) {
            var score = row.querySelector('[data-ese-rt="score"]');
            var appeal = row.querySelector('[data-ese-rt="appeal"]');
            return {
                s: score ? score.getAttribute("data-initial") || "" : "",
                a: appeal ? appeal.getAttribute("data-initial") || "" : "",
            };
        },
        values: function (row) {
            var score = row.querySelector('[data-ese-rt="score"]');
            var appeal = row.querySelector('[data-ese-rt="appeal"]');
            var api = window.EMSExamScoreEntryAppeal;
            return {
                s: score ? score.value || "" : "",
                a: appeal ? appeal.value || "" : "",
                m: api && appeal ? api.meta(appeal) : undefined, // modalın müəllimi + səbəbi qaralamada qalır
            };
        },
        dirty: function (row) {
            return Array.prototype.some.call(row.querySelectorAll("[data-ese-rt]"), function (select) {
                return !select.disabled && (select.value || "") !== (select.getAttribute("data-initial") || "");
            });
        },
        differs: function (row, item) {
            var now = this.values(row);
            return !!item && (String(item.s || "") !== now.s || String(item.a || "") !== now.a);
        },
        restore: function (row, item) {
            if (!item) {
                return;
            }
            [["score", item.s], ["appeal", item.a]].forEach(function (pair) {
                var select = row.querySelector('[data-ese-rt="' + pair[0] + '"]');
                var value = String(pair[1] || "");
                if (!select) {
                    return;
                }
                select.disabled = locked(select, row.closest("[data-ese-root]")); // rejim indicə bərpa oluna bilər
                if (select.disabled) {
                    return;
                }
                buildOptions(select);
                if (pair[0] === "appeal" && item.m && window.EMSExamScoreEntryAppeal) {
                    window.EMSExamScoreEntryAppeal.meta(select, item.m);
                }
                if (value === "" || select.querySelector('option[value="' + value + '"]')) {
                    select.value = value;
                    syncLabel(select);
                    paint(select);
                }
            });
            syncRow(row);
        },
    };

    window.EMSReady(function () {
        var host = root();
        if (!host || !head(host)) {
            return;
        }
        apply(host); // pəncərənin bitməsi: `exam_score_entry_clock.js` dəqiq taymeri `apply`-ı çağırır
        if (host.__eseRtObserver || typeof window.MutationObserver !== "function") {
            return;
        }
        host.__eseRtObserver = new window.MutationObserver(function () {
            apply(host);
        });
        host.__eseRtObserver.observe(host, { attributes: true, attributeFilter: ["data-change-mode"] });
    });
})(window, document);
