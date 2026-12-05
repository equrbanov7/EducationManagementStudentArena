/* =========================================================================
   «Yekun imtahan nəticələri» — imtahan mərkəzi bölməsi (sahib 2026-12-06).

   Şablon: accounts/profile/sections/_exam_center_results.html (`[data-efr]`).
   * Bir JSON ucu (`data-data-url`): filtr seçimləri (kaskad), xülasə, ÜMG reytinqi, cədvəl sətirləri.
   * Filtrlər layihənin Bootstrap seçicisidir — variantları burada doldurub `EMSBootstrapSelect.refresh` edirik.
   * Qrup seçilməyibsə səhifələmə (`EMSPager`); qrup seçiləndə cədvəl çərçivə daxilində, aşağı sürüşdükcə
     növbəti sətirlər gəlir (`offset` + `rows_only=1`).
   * «Səhv var?» → `efr:report` hadisəsi; modalı exam_center_results_apply.js açır (RİM-ə müraciət).
   AJAX-SAFE: EMSReady (idempotent: kök `_efrBound`), hadisələr kökün öz elementlərinə bağlanır, null-safe.
   ========================================================================= */
(function (window, document) {
    "use strict";

    var FILTERS = ["year", "period", "faculty", "specialty", "chair", "course", "form", "group", "subject", "kind", "status"];
    var CHILDREN = { // valideyn dəyişəndə sıfırlanan uşaqlar (kaskad)
        year: ["period"],
        faculty: ["specialty", "group", "subject"],
        specialty: ["group", "subject"],
        course: ["group", "subject"],
        form: ["group", "subject"],
        chair: ["subject"],
        group: ["subject"]
    };

    function readI18n() {
        var node = document.getElementById("efr-i18n");
        try {
            return node ? JSON.parse(node.textContent) : {};
        } catch (error) {
            return {};
        }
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

    function fmt(value) {
        if (value === null || value === undefined || value === "") {
            return "—";
        }
        return String(value).replace(".", ",");
    }

    function setup(root) {
        if (!root || root._efrBound) {
            return;
        }
        root._efrBound = true;
        var T = readI18n();
        var state = { sort: "name", dir: "asc", page: 1, uomg: "semester", q: "", values: {}, refresh: false };
        var loaded = 0;
        var total = 0;
        var hasMore = false;
        var lazy = false;
        var busy = false;
        var seq = 0;
        var lastPeriod = null;

        var rowsBody = root.querySelector("[data-efr-rows]");
        var scroll = root.querySelector("[data-efr-scroll]");
        var box = root.querySelector("[data-efr-box]");
        var pager = root.querySelector("[data-efr-pager]");
        var more = root.querySelector("[data-efr-more]");
        var stateBox = root.querySelector("[data-efr-state]");
        var meta = root.querySelector("[data-efr-meta]");

        function select(key) {
            return root.querySelector('[data-efr-filter="' + key + '"]');
        }

        function params(extra) {
            var search = new URLSearchParams();
            FILTERS.forEach(function (key) {
                if (state.values[key]) {
                    search.set(key, state.values[key]);
                }
            });
            if (state.q) {
                search.set("q", state.q);
            }
            search.set("sort", state.sort);
            search.set("dir", state.dir);
            search.set("uomg", state.uomg);
            Object.keys(extra || {}).forEach(function (key) {
                search.set(key, extra[key]);
            });
            return search;
        }

        // ── Filtr seçimləri ────────────────────────────────────────────────
        function fill(key, items, keepAll) {
            var node = select(key);
            if (!node) {
                return;
            }
            var current = state.values[key] || "";
            node.textContent = "";
            if (keepAll !== false) {
                node.appendChild(new Option(T.all || "", ""));
            }
            var found = false;
            (items || []).forEach(function (item) {
                var option = new Option(item.text, item.id);
                if (String(item.id) === String(current)) {
                    option.selected = true;
                    found = true;
                }
                node.appendChild(option);
            });
            var dropped = !found && current && keepAll !== false;
            if (dropped) {
                // Seçilmiş dəyər daralmış siyahıda yoxdur — filtr düşür, çağıran cədvəli onsuz yenidən yükləyir.
                state.values[key] = "";
            }
            if (window.EMSBootstrapSelect) {
                window.EMSBootstrapSelect.refresh(node);
            }
            return Boolean(dropped);
        }

        function staticOptions() {
            fill("form", [
                { id: "full_time", text: T.form_full_time },
                { id: "part_time", text: T.form_part_time },
                { id: "distance", text: T.form_distance }
            ]);
            fill("kind", [
                { id: "test", text: T.kind_test },
                { id: "written", text: T.kind_written },
                { id: "practical", text: T.kind_practical }
            ]);
            fill("status", ["passed", "failed", "qb", "exam25", "none", "appeal", "resit"].map(function (key) {
                return { id: key, text: T["st_" + key] };
            }));
        }

        function fillPeriod(period) {
            if (!period) {
                return;
            }
            state.values.year = period.year;
            state.values.period = period.period;
            fill("year", period.years.map(function (year) { return { id: year, text: year }; }), false);
            fill("period", period.seasons, false);
            lastPeriod = period;
        }

        function fillOptions(options) {
            return Boolean(options) && ["faculty", "specialty", "chair", "group", "subject", "course"].filter(function (key) {
                return fill(key, options[key]);
            }).length > 0;
        }

        // ── Göstərmə ───────────────────────────────────────────────────────
        function kpi(label, value, note, tone) {
            var card = el("div", "ems-kpi" + (tone ? " ems-kpi--accent-" + tone : ""));
            card.appendChild(el("div", "ems-kpi__label", label));
            card.appendChild(el("div", "ems-kpi__value", value));
            if (note) {
                card.appendChild(el("div", "ems-kpi__note", note));
            }
            return card;
        }

        function renderSummary(summary) {
            var wrap = root.querySelector("[data-efr-kpis]");
            if (!wrap || !summary) {
                return;
            }
            wrap.textContent = "";
            wrap.appendChild(kpi(T.kpi_count, summary.count));
            wrap.appendChild(kpi(T.kpi_passed, summary.passed, summary.pass_rate !== null ? summary.pass_rate + "% " + T.kpi_rate : "", "success"));
            wrap.appendChild(kpi(T.kpi_failed, summary.failed, summary.qb + " " + T.kpi_qb + " · " + summary.exam25 + " " + T.kpi_exam25, "danger"));
            wrap.appendChild(kpi(T.kpi_none, summary.none, "", "warning"));
            wrap.appendChild(kpi(T.kpi_appeal, summary.appeal));
            wrap.appendChild(kpi(T.kpi_avg, fmt(summary.average), "", "primary"));
            var letters = root.querySelector("[data-efr-letters]");
            if (letters) {
                letters.textContent = "";
                letters.hidden = !summary.graded;
                summary.letters.forEach(function (item) {
                    var cell = el("div", "efr-letters__item efr-grade--" + item.letter.toLowerCase());
                    cell.appendChild(el("b", "", item.letter));
                    cell.appendChild(el("span", "", item.count));
                    cell.appendChild(el("small", "", item.pct + "%"));
                    cell.style.setProperty("--efr-pct", Math.max(item.pct, 2) + "%");
                    letters.appendChild(cell);
                });
            }
        }

        function renderTop(top) {
            var list = root.querySelector("[data-efr-top]");
            if (!list) {
                return;
            }
            list.textContent = "";
            if (!top || !top.length) {
                list.appendChild(el("li", "efr-top__empty", T.top_empty));
                return;
            }
            top.forEach(function (item, index) {
                var li = el("li", "efr-top__item" + (index < 3 ? " is-medal is-medal-" + (index + 1) : ""));
                li.appendChild(el("span", "efr-top__rank", index + 1));
                var who = el("span", "efr-top__who");
                who.appendChild(el("b", "", item.name));
                who.appendChild(el("small", "", item.username + (item.group ? " · " + item.group : "")));
                li.appendChild(who);
                li.appendChild(el("span", "efr-top__facts", item.credits + " " + T.credits + " · " + item.subjects + " " + T.subjects + (item.fails ? " · " + item.fails + " " + T.fails : "")));
                li.appendChild(el("span", "efr-top__score", fmt(item.uomg)));
                list.appendChild(li);
            });
        }

        function appealCell(row) {
            var td = el("td", "ems-table__num efr-appeal");
            if (row.appeal === null || row.appeal === undefined) {
                td.textContent = "—";
                return td;
            }
            var delta = row.appeal_delta;
            var tone = delta > 0 ? "up" : (delta < 0 ? "down" : "same");
            td.classList.add("is-" + tone);
            td.title = tone === "up" ? T.appeal_up : (tone === "down" ? T.appeal_down : T.appeal_same);
            td.appendChild(el("b", "", fmt(row.appeal)));
            if (delta !== null && delta !== undefined && delta !== 0) {
                td.appendChild(el("span", "efr-delta", (delta > 0 ? "+" : "") + fmt(delta)));
            }
            return td;
        }

        function rowNode(row, index) {
            var tr = el("tr", row.status === "failed" ? "is-failed" : "");
            tr.appendChild(el("td", "efr-col-n", index));
            var who = el("td", "efr-who");
            who.appendChild(el("span", "efr-who__name", row.name));
            var sub = el("span", "efr-who__user", row.username);
            if (row.fin) {
                sub.appendChild(document.createTextNode(" · "));
                sub.appendChild(el("span", "efr-fin", row.fin));
            }
            who.appendChild(sub);
            tr.appendChild(who);
            tr.appendChild(el("td", "efr-group", row.group || "—"));
            var subject = el("td", "efr-subject");
            subject.appendChild(el("span", "efr-subject__name", row.subject));
            if (row.kind_label) {
                subject.appendChild(el("span", "efr-kind efr-kind--" + row.kind, row.kind_label));
            }
            tr.appendChild(subject);
            tr.appendChild(el("td", "ems-table__num", fmt(row.entry)));
            var exam = el("td", "ems-table__num", fmt(row.exam));
            if (row.resit) {
                exam.title = T.resit;
                exam.classList.add("is-resit");
            }
            tr.appendChild(exam);
            tr.appendChild(appealCell(row));
            tr.appendChild(el("td", "ems-table__num efr-total", fmt(row.total)));
            var letter = el("td", "efr-letter-cell");
            if (row.letter) {
                letter.appendChild(el("span", "efr-grade efr-grade--" + row.letter.toLowerCase(), row.letter));
            } else {
                letter.textContent = "—";
            }
            tr.appendChild(letter);
            var status = el("td", "efr-status-cell");
            var short = T["short_" + row.status] || row.status_label;
            if (row.status === "failed" && T["short_" + row.reason]) {
                short += " · " + T["short_" + row.reason];
            }
            var chip = el("span", "efr-status efr-status--" + row.status + (row.reason ? " efr-status--" + row.reason : ""), short);
            chip.title = row.status_label;
            status.appendChild(chip);
            tr.appendChild(status);
            var act = el("td", "efr-col-act");
            var btn = el("button", "efr-report");
            btn.type = "button";
            btn.title = T.report_title;
            btn.setAttribute("aria-label", T.report);
            var icon = el("i", "fas fa-flag");
            icon.setAttribute("aria-hidden", "true");
            btn.appendChild(icon);
            btn._efrRow = row;
            btn.setAttribute("data-efr-report", "");
            act.appendChild(btn);
            tr.appendChild(act);
            return tr;
        }

        function appendRows(rows, startIndex) {
            var frag = document.createDocumentFragment();
            rows.forEach(function (row, i) {
                frag.appendChild(rowNode(row, startIndex + i));
            });
            rowsBody.appendChild(frag);
        }

        function showState(text, isError) {
            if (!stateBox) {
                return;
            }
            stateBox.hidden = !text;
            stateBox.className = "efr-state ems-state" + (isError ? " ems-state--error" : "");
            stateBox.textContent = text || "";
        }

        function renderSortHeads() {
            root.querySelectorAll("th[data-efr-sort]").forEach(function (th) {
                var active = th.getAttribute("data-efr-sort") === state.sort;
                if (active) {
                    th.setAttribute("aria-sort", state.dir === "desc" ? "descending" : "ascending");
                } else {
                    th.removeAttribute("aria-sort");
                }
                var arrow = th.querySelector(".ems-sort__arrow");
                if (arrow) {
                    arrow.textContent = active ? (state.dir === "desc" ? "↓" : "↑") : "↕";
                }
            });
        }

        function renderTable(data) {
            rowsBody.textContent = "";
            total = data.total || 0;
            lazy = Boolean(data.lazy);
            box.classList.toggle("is-framed", lazy);
            if (scroll) {
                scroll.scrollTop = 0;
            }
            var start = lazy ? 1 : (data.first || 1);
            appendRows(data.rows || [], start);
            loaded = (data.rows || []).length;
            hasMore = lazy && Boolean(data.has_more);
            if (more) {
                more.hidden = !hasMore;
            }
            showState(total ? "" : T.none, false);
            if (pager && window.EMSPager) {
                if (lazy) {
                    window.EMSPager.render(pager, { page: 1, pages: 1 });
                } else {
                    window.EMSPager.render(pager, {
                        page: data.page,
                        pages: data.pages,
                        total: data.total,
                        first: data.first,
                        last: data.last,
                        onPage: function (page) {
                            state.page = page;
                            load({ rowsOnly: true });
                        }
                    });
                }
            }
            renderSortHeads();
        }

        function renderMeta(data) {
            if (!meta) {
                return;
            }
            meta.textContent = data.period
                ? data.period.label + " · " + data.total + " " + T.rows + " · " + T.updated + " " + data.built_at
                : "";
        }

        // ── Yükləmə ────────────────────────────────────────────────────────
        function load(opts) {
            opts = opts || {};
            var my = ++seq;
            var extra = { page: String(state.page) };
            if (opts.rowsOnly) {
                extra.rows_only = "1";
            }
            if (state.refresh) {
                extra.refresh = "1";
                state.refresh = false;
            }
            root.classList.add("is-loading");
            if (!opts.rowsOnly) {
                showState(T.loading, false);
            }
            fetch(root.getAttribute("data-data-url") + "?" + params(extra).toString(), {
                headers: { "X-Requested-With": "XMLHttpRequest" },
                credentials: "same-origin"
            })
                .then(function (response) {
                    if (!response.ok) {
                        throw new Error(String(response.status));
                    }
                    return response.json();
                })
                .then(function (data) {
                    if (my !== seq) {
                        return;
                    }
                    root.classList.remove("is-loading");
                    if (data.empty) {
                        showState(data.message || T.none, false);
                        return;
                    }
                    if (!opts.rowsOnly) {
                        fillPeriod(data.period);
                        if (fillOptions(data.options)) {
                            load(); // görünməyən (atılmış) filtrlə süzülmüş cavabı göstərmə
                            return;
                        }
                        renderSummary(data.summary);
                        renderTop(data.top);
                    }
                    renderTable(data);
                    renderMeta(data);
                })
                .catch(function () {
                    if (my === seq) {
                        root.classList.remove("is-loading");
                        showState(T.error, true);
                    }
                });
        }

        function loadMore() {
            if (!lazy || !hasMore || busy) {
                return;
            }
            busy = true;
            var my = seq;
            fetch(root.getAttribute("data-data-url") + "?" + params({ offset: String(loaded), rows_only: "1" }).toString(), {
                headers: { "X-Requested-With": "XMLHttpRequest" },
                credentials: "same-origin"
            })
                .then(function (response) { return response.json(); })
                .then(function (data) {
                    busy = false;
                    if (my !== seq) {
                        return;
                    }
                    appendRows(data.rows || [], loaded + 1);
                    loaded += (data.rows || []).length;
                    hasMore = Boolean(data.has_more);
                    if (more) {
                        more.hidden = !hasMore;
                    }
                })
                .catch(function () {
                    busy = false;
                });
        }

        function changed(key) {
            (CHILDREN[key] || []).forEach(function (child) {
                state.values[child] = "";
            });
            if (key === "year") {
                state.values.period = "";
            }
            state.page = 1;
            load();
        }

        // ── Hadisələr ──────────────────────────────────────────────────────
        FILTERS.forEach(function (key) {
            var node = select(key);
            if (node) {
                node.addEventListener("change", function () {
                    if ((state.values[key] || "") === node.value) {
                        return;
                    }
                    state.values[key] = node.value;
                    changed(key);
                });
            }
        });

        var search = root.querySelector("[data-efr-q]");
        if (search) {
            var onSearch = function (value) {
                state.q = (value || "").trim();
                state.page = 1;
                load({ rowsOnly: false });
            };
            // base.html qlobal yükləyir: 1500 ms debounce, ≥2 simvol, Enter, təmizləmə.
            window.EMSSearchInput.bind(search, { onSearch: onSearch });
        }

        root.querySelectorAll("th[data-efr-sort] .ems-sort").forEach(function (button) {
            button.addEventListener("click", function () {
                var key = button.closest("th").getAttribute("data-efr-sort");
                if (state.sort === key) {
                    state.dir = state.dir === "asc" ? "desc" : "asc";
                } else {
                    state.sort = key;
                    state.dir = ["entry", "exam", "appeal", "total"].indexOf(key) !== -1 ? "desc" : "asc";
                }
                state.page = 1;
                load({ rowsOnly: true });
            });
        });

        if (scroll) {
            scroll.addEventListener("scroll", function () {
                if (lazy && scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 120) {
                    loadMore();
                }
            });
        }

        root.querySelectorAll("[data-efr-uomg]").forEach(function (button) {
            button.addEventListener("click", function () {
                state.uomg = button.getAttribute("data-efr-uomg");
                root.querySelectorAll("[data-efr-uomg]").forEach(function (other) {
                    var on = other === button;
                    other.classList.toggle("is-active", on);
                    other.setAttribute("aria-pressed", on ? "true" : "false");
                });
                load();
            });
        });

        var reset = root.querySelector("[data-efr-reset]");
        if (reset) {
            reset.addEventListener("click", function () {
                state.values = {};
                state.q = "";
                state.page = 1;
                state.sort = "name";
                state.dir = "asc";
                if (search) {
                    search.value = "";
                }
                FILTERS.forEach(function (key) {
                    var node = select(key);
                    if (node) {
                        node.value = "";
                    }
                });
                load();
            });
        }

        var refresh = root.querySelector("[data-efr-refresh]");
        if (refresh) {
            refresh.addEventListener("click", function () {
                state.refresh = true;
                load();
            });
        }

        var exportBtn = root.querySelector("[data-efr-export]");
        if (exportBtn) {
            exportBtn.addEventListener("click", function () {
                window.location.href = root.getAttribute("data-export-url") + "?" + params({}).toString();
            });
        }

        // ── «Səhv var?» → RİM-ə müraciət modalı (exam_center_results_apply.js dinləyir) ──
        function report(row) {
            var detail = { row: row || null, period: lastPeriod };
            root.dispatchEvent(new CustomEvent("efr:report", { detail: detail }));
        }

        rowsBody.addEventListener("click", function (event) {
            var button = event.target.closest ? event.target.closest("[data-efr-report]") : null;
            if (button && rowsBody.contains(button)) {
                report(button._efrRow);
            }
        });
        var general = root.querySelector("[data-efr-report-general]");
        if (general) {
            general.addEventListener("click", function () {
                report(null);
            });
        }

        staticOptions();
        load();
    }

    function init() {
        document.querySelectorAll("[data-efr]").forEach(setup);
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(init);
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})(window, document);
