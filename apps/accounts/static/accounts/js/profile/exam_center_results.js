/* =========================================================================
   «Yekun imtahan nəticələri» — imtahan mərkəzi bölməsi (sahib 2026-12-06).

   Şablon: accounts/profile/sections/_exam_center_results.html (`[data-efr]`).
   * Bir JSON ucu (`data-data-url`), İKİ paralel sorğu (2026-12-09): `parts=table` — cədvəl sətirləri + kaskad
     filtr seçimləri, `parts=stats` — xülasə + ÜMG reytinqi; yavaş ÜMG (bütün tədris ili) cədvəli saxlamır.
   * Yüklənmə (exam_center_results_loading.js): skelet kartlar / sətirlər, nazik üst zolaq, `aria-busy`;
     filtr dəyişəndə əvvəlki məlumat sönük qalır, köhnə sorğu AbortController ilə dayanır, xətada
     «Yenidən cəhd et», bağlantı yoxdursa oflayn mətni. Filtr dəyişikliyi debounce olunur.
   * Filtrlər layihənin Bootstrap seçicisidir — variantları burada doldurub `EMSBootstrapSelect.refresh` edirik.
   * Qrup seçilməyibsə səhifələmə (`EMSPager`); qrup seçiləndə cədvəl çərçivə daxilində, aşağı sürüşdükcə
     növbəti sətirlər gəlir (`offset` + `rows_only=1`).
   * «Səhv var?» → `efr:report` hadisəsi; modalı exam_center_results_apply.js açır (RİM-ə müraciət).
   AJAX-SAFE: EMSReady (idempotent: kök `_efrBound`), hadisələr kökün öz elementlərinə bağlanır, null-safe;
   sorğular EMSCore.fetchJSON ilə.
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

    function setup(root) {
        if (!root || root._efrBound) {
            return;
        }
        root._efrBound = true;
        var T = readI18n();
        var L = window.EMSFinalResultsLoading;
        var R = window.EMSFinalResultsRender;
        var state = { sort: "name", dir: "asc", page: 1, uomg: "semester", q: "", values: {} };
        var loaded = 0;
        var total = 0;
        var hasMore = false;
        var lazy = false;
        var lastPeriod = null;
        var hasTable = false;
        var hasStats = false;
        /* Semestr hələ qurulmayıb (`pending`): server onu arxa planda qurur — 2 san sonra yenidən (≤ 3 dəq). */
        var pendingPoll = L.poller(2000, 90);
        var tableChan = L.channel();
        var statsChan = L.channel();
        var moreChan = L.channel();

        var sheetUrl = root.getAttribute("data-sheet-url") || "";
        var rowsBody = root.querySelector("[data-efr-rows]");
        var scroll = root.querySelector("[data-efr-scroll]");
        var box = root.querySelector("[data-efr-box]");
        var pager = root.querySelector("[data-efr-pager]");
        var more = root.querySelector("[data-efr-more]");
        var stateBox = root.querySelector("[data-efr-state]");
        var meta = root.querySelector("[data-efr-meta]");
        var kpiWrap = root.querySelector("[data-efr-kpis]");
        var topList = root.querySelector("[data-efr-top]");
        var topBody = root.querySelector("[data-efr-top-body]");
        var statsState = root.querySelector("[data-efr-stats-state]");
        var groupSheets = root.querySelector("[data-efr-group-sheets]");
        var bar = L.progress(root.querySelector("[data-efr-progress]"));
        var columns = root.querySelectorAll(".efr-table thead th").length || 13;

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
            var statuses = ["passed", "failed", "qb", "exam25", "none", "appeal", "concession", "resit", "resit_appeal"];
            fill("status", statuses.map(function (key) {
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
        function renderSummary(summary) {
            R.summary(root, kpiWrap, summary, T);
        }

        function renderTop(top) {
            R.top(topList, top, T);
        }

        function rowNode(row, index) {
            return R.row(row, index, T, sheetUrl);
        }

        function appendRows(rows, startIndex) {
            var frag = document.createDocumentFragment();
            rows.forEach(function (row, i) {
                frag.appendChild(rowNode(row, startIndex + i));
            });
            rowsBody.appendChild(frag);
        }

        function showState(text, kind, onRetry) {
            L.state(stateBox, text ? { kind: kind || "empty", text: text, retryLabel: T.retry, onRetry: onRetry } : null);
        }

        function failure(error) {
            var offline = L.classify(error) === "offline";
            return { kind: offline ? "offline" : "error", text: offline ? T.offline : T.error };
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
            showState(total ? "" : T.none, "empty");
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
                            loadTable();
                        }
                    });
                }
            }
            renderSortHeads();
        }

        // ── Yükləmə ────────────────────────────────────────────────────────
        function url(extra) {
            return root.getAttribute("data-data-url") + "?" + params(extra).toString();
        }

        function get(chan, extra) {
            bar.start();
            return chan
                .run(function (signal) {
                    return window.EMSCore.fetchJSON(url(extra), { signal: signal });
                })
                .then(
                    function (data) {
                        bar.done();
                        return data;
                    },
                    function (error) {
                        bar.done();
                        throw error;
                    }
                );
        }

        function tableBusy(on) {
            L.busy(box, on);
            box.classList.toggle("is-refreshing", on && hasTable);
        }

        function renderGroupSheets(items) {
            R.groupSheets(groupSheets, items, sheetUrl, T.sheet_group);
        }

        /* Cədvəl: `full` — filtr / dövr dəyişib (seçimlər də gəlir), əks halda yalnız sətirlər (səhifə, sıra). */
        function loadTable(opts) {
            opts = opts || {};
            moreChan.abort();
            var extra = { page: String(state.page), parts: "table" };
            if (!opts.full) {
                extra.rows_only = "1";
            }
            if (opts.refresh) {
                extra.refresh = "1";
            }
            if (!hasTable) {
                L.skeletonRows(rowsBody, columns, 8);
                L.state(stateBox, { kind: "loading", text: T.loading, hint: T.loading_hint });
            }
            tableBusy(true);
            return get(tableChan, extra).then(
                function (data) {
                    tableBusy(false);
                    if (data.pending) {
                        waitPending(data, opts);
                        return;
                    }
                    pendingPoll.reset();
                    if (data.empty) {
                        rowsBody.textContent = "";
                        showState(data.message || T.none, "empty");
                        return;
                    }
                    if (opts.full) {
                        fillPeriod(data.period);
                        if (fillOptions(data.options)) {
                            loadAll(); // görünməyən (atılmış) filtrlə süzülmüş cavabı göstərmə
                            return;
                        }
                        renderGroupSheets(data.group_sheets);
                    }
                    hasTable = true;
                    renderTable(data);
                    renderMeta(data);
                },
                function (error) {
                    if (L.classify(error) === "abort") {
                        return;
                    }
                    tableBusy(false);
                    if (!hasTable) {
                        rowsBody.textContent = "";
                    }
                    var info = failure(error);
                    showState(info.text, info.kind, function () {
                        loadTable(opts);
                    });
                }
            );
        }

        function waitPending(data, opts) {
            if (opts.full && data.period) {
                fillPeriod(data.period);
            }
            if (!hasTable) {
                L.skeletonRows(rowsBody, columns, 8);
                L.state(stateBox, { kind: "loading", text: T.loading, hint: T.loading_hint });
            }
            pendingPoll.wait(loadAll);
        }

        function statsBusy(on) {
            L.busy(kpiWrap, on);
            L.busy(topBody, on);
            root.classList.toggle("is-stats-refreshing", on && hasStats);
        }

        function loadStats() {
            if (!hasStats) {
                L.skeletonKpis(kpiWrap, 6);
                L.skeletonTop(topList, 5);
            }
            L.state(statsState, null);
            statsBusy(true);
            return get(statsChan, { parts: "stats" }).then(
                function (data) {
                    statsBusy(false);
                    if (data.pending) {
                        return; // cədvəl tərəfi (waitPending) hər ikisini yenidən soruşacaq
                    }
                    if (data.empty) {
                        if (kpiWrap) {
                            kpiWrap.textContent = "";
                        }
                        renderTop([]);
                        return;
                    }
                    hasStats = true;
                    renderSummary(data.summary);
                    renderTop(data.top);
                },
                function (error) {
                    if (L.classify(error) === "abort") {
                        return;
                    }
                    statsBusy(false);
                    if (!hasStats) {
                        if (kpiWrap) {
                            kpiWrap.textContent = "";
                        }
                        if (topList) {
                            topList.textContent = "";
                        }
                    }
                    var info = failure(error);
                    L.state(statsState, {
                        kind: info.kind,
                        text: info.kind === "offline" ? T.offline : T.stats_error,
                        retryLabel: T.retry,
                        onRetry: loadStats
                    });
                }
            );
        }

        /* Filtr / dövr / axtarış dəyişib: cədvəl və xülasə PARALEL. «Yenilə» — əvvəl cədvəl (dəsti yenidən qurur),
           sonra xülasə (iki paralel yenidən qurulma olmasın). */
        function loadAll(opts) {
            opts = opts || {};
            debouncedAll.cancel();
            pendingPoll.cancel();
            if (opts.refresh) {
                statsChan.abort();
                return loadTable({ full: true, refresh: true }).then(loadStats);
            }
            loadStats();
            return loadTable({ full: true });
        }

        var debouncedAll = L.debounce(function () {
            loadAll();
        }, 250);

        function renderMeta(data) {
            if (!meta) {
                return;
            }
            meta.textContent = data.period
                ? data.period.label + " · " + data.total + " " + T.rows + " · " + T.updated + " " + data.built_at +
                  (data.stale ? " · " + T.stale : "")
                : "";
        }

        function loadMore() {
            if (!lazy || !hasMore || moreChan.pending() || tableChan.pending()) {
                return;
            }
            get(moreChan, { offset: String(loaded), rows_only: "1", parts: "table" }).then(
                function (data) {
                    appendRows(data.rows || [], loaded + 1);
                    loaded += (data.rows || []).length;
                    hasMore = Boolean(data.has_more);
                    if (more) {
                        more.hidden = !hasMore;
                    }
                },
                function () {
                    // Səssiz: növbəti sürüşdürmə yenidən cəhd edir.
                }
            );
        }

        function changed(key) {
            (CHILDREN[key] || []).forEach(function (child) {
                state.values[child] = "";
            });
            if (key === "year") {
                state.values.period = "";
            }
            state.page = 1;
            debouncedAll();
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
                loadAll();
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
                loadTable();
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
                loadStats(); // ÜMG əhatəsi yalnız reytinqi dəyişir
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
                loadAll();
            });
        }

        var refresh = root.querySelector("[data-efr-refresh]");
        if (refresh) {
            refresh.addEventListener("click", function () {
                loadAll({ refresh: true });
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
        loadAll();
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
