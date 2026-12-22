/**
 * «Köçürülmüş imtahan nəticələrinin dəqiqləşdirilməsi» bölməsi.
 *
 * AJAX-safe (docs/frontend/AJAX_SAFE_JS_PATTERN.md): `window.EMSReady` sarğısı,
 * null-safe element axtarışları, idempotent init (köke bayraq qoyulur).
 * Bölmə SPA panelidir — swap-dan sonra init təzə kök üzərində yenidən qalxır.
 *
 * Server müqaviləsi: `apps/accounts/views/legacy_review/{api,actions}.py`.
 * Bütün dinamik dəyərlər `data-*` atributlarından oxunur (CSP: inline JS yoxdur).
 *
 * DİZAYN QƏRARI — SÜZGƏC DƏYİŞƏNDƏ SƏHİFƏ 1-ə QAYIDIR, əməldən sonra İSƏ YOX.
 * Operator 7-ci səhifədə bir sətri təsdiqləyəndə siyahının başına atılsa, növbə
 * ilə işləmək mümkünsüz olardı; ona görə əməldən sonra CARİ səhifə yenilənir.
 *
 * Saf render funksiyaları `legacy_grade_review_render.js`-dədir.
 */
(function () {
    "use strict";

    function init() {
        var root = document.querySelector("[data-lgr-root]");
        var R = window.EMSLegacyReviewRender;
        if (!root || root._lgrReady || !R) {
            return;
        }
        root._lgrReady = true;

        var COLUMNS = 7;
        var i18nNode = root.querySelector("[data-lgr-i18n]");
        var D = i18nNode ? i18nNode.dataset : {};
        var labels = {
            empty: D.empty || "",
            error: D.error || "",
            verify: D.verify || "",
            correct: D.correct || "",
            dispute: D.dispute || "",
            prev: D.prev || "",
            next: D.next || "",
            page: D.page || "",
            noLive: D.noLive || "—",
            unlinked: D.unlinked || "",
            entry: D.entry || "",
            exam: D.exam || "",
            resit: D.resit || "",
            final: D.final || "",
            liveExam: D.liveExam || "",
            progress: D.progress || "",
            progressOf: D.progressOf || ""
        };

        var canReview = root.dataset.canReview === "1";
        var rowsBody = root.querySelector("[data-lgr-rows]");
        var pagerHost = root.querySelector("[data-lgr-pager]");
        var catsHost = root.querySelector("[data-lgr-cats]");
        var progressFill = root.querySelector("[data-lgr-progress-fill]");
        var progressText = root.querySelector("[data-lgr-progress-text]");
        var filters = root.querySelector("[data-lgr-filters]");

        var viewTabs = root.querySelectorAll("[data-lgr-view]");
        var viewNotes = root.querySelectorAll("[data-lgr-view-note]");

        var state = { page: 1, categories: [], pickers: {}, pendingFact: "", lastPage: null, view: "main" };

        function fetchJSON(url, options) {
            if (window.EMSCore && window.EMSCore.fetchJSON) {
                return window.EMSCore.fetchJSON(url, options);
            }
            return fetch(url, { headers: { "X-Requested-With": "XMLHttpRequest" } }).then(function (response) {
                return response.json();
            });
        }

        function toast(text, kind) {
            if (window.EMSToast && window.EMSToast.show) {
                window.EMSToast.show(text, kind || "success");
            }
        }

        function pickerValue(name) {
            var picker = state.pickers[name];
            if (!picker || !picker.value) {
                return "";
            }
            var value = picker.value();
            return Array.isArray(value) ? value[0] || "" : value || "";
        }

        function selectValue(name) {
            var node = filters ? filters.querySelector('[name="' + name + '"]') : null;
            return node && node.value ? node.value : "";
        }

        // ── Süzgəclər ───────────────────────────────────────────────────────
        function queryParams() {
            var params = new URLSearchParams();
            ["faculty", "kafedra", "specialty", "group", "subject", "teacher"].forEach(function (name) {
                var value = pickerValue(name);
                if (value) {
                    params.set(name, value);
                }
            });
            ["year", "period", "severity", "status", "q"].forEach(function (name) {
                var value = selectValue(name);
                if (value) {
                    params.set(name, value);
                }
            });
            state.categories.forEach(function (code) {
                params.append("category", code);
            });
            params.set("view", state.view);
            params.set("page", String(state.page));
            params.set("page_size", root.dataset.pageSize || "25");
            return params;
        }

        // ── Cədvəl ──────────────────────────────────────────────────────────
        var loadSeq = 0; // köhnə (yavaş) cavab yeni nəticənin üstünə yazılmır

        function load(opts) {
            if (!rowsBody) {
                return;
            }
            var mine = (loadSeq += 1);
            // Yazdıqca axtarış (2026-10-14): skelet yox — köhnə sətirlər sakitcə solur.
            var quiet = !!(opts && opts.quiet && rowsBody.children.length);
            rowsBody.classList.toggle("ems-search-pending", quiet);
            window.EMSSearchInput.busy(opts && opts.input, quiet);
            if (!quiet) {
                R.skeleton(rowsBody, COLUMNS);
            }
            function current() {
                if (mine !== loadSeq) {
                    return false;
                }
                rowsBody.classList.remove("ems-search-pending");
                window.EMSSearchInput.busy(opts && opts.input, false);
                return true;
            }
            fetchJSON(root.dataset.queueUrl + "?" + queryParams().toString())
                .then(function (data) {
                    if (!current()) {
                        return;
                    }
                    if (!data || !data.has_access) {
                        R.message(rowsBody, COLUMNS, labels.empty);
                        R.pager(pagerHost, null, labels, function () {});
                        return;
                    }
                    state.lastPage = data;
                    R.progress(progressFill, progressText, data.progress, labels);
                    R.categories(catsHost, data.categories, state.categories, toggleCategory);
                    if (!data.results.length) {
                        R.message(rowsBody, COLUMNS, labels.empty);
                    } else {
                        R.rows(rowsBody, data.results, labels, canReview && data.can_review);
                    }
                    R.pager(pagerHost, data, labels, function (page) {
                        state.page = page;
                        load();
                    });
                })
                .catch(function () {
                    if (current()) {
                        R.message(rowsBody, COLUMNS, labels.error);
                    }
                });
        }

        function reload(opts) {
            state.page = 1;
            load(opts && opts.quiet ? opts : null);
        }

        /* Görünüş (sahib 2026-12-22): «Əsas iş siyahısı» — indiki tələbəyə bağlı sətirlər;
           «Arayış üçün» — heç bir indiki qeydiyyata bağlanmayanlar. Kateqoriya seçimi görünüşə
           aiddir, ona görə keçiddə sıfırlanır; digər süzgəclər hər iki görünüşdə işləyir. */
        function showView(view) {
            state.view = view === "reference" ? "reference" : "main";
            Array.prototype.forEach.call(viewTabs, function (tab) {
                if (tab.dataset.lgrView === state.view) {
                    tab.setAttribute("aria-current", "page");
                } else {
                    tab.removeAttribute("aria-current");
                }
            });
            Array.prototype.forEach.call(viewNotes, function (note) {
                note.hidden = note.dataset.lgrViewNote !== state.view;
            });
        }

        Array.prototype.forEach.call(viewTabs, function (tab) {
            tab.addEventListener("click", function () {
                if (tab.dataset.lgrView === state.view) {
                    return;
                }
                showView(tab.dataset.lgrView);
                state.categories = [];
                reload();
            });
        });
        showView("main");

        function toggleCategory(code) {
            var index = state.categories.indexOf(code);
            if (index === -1) {
                state.categories.push(code);
            } else {
                state.categories.splice(index, 1);
            }
            reload();
        }

        // ── Açılışlar + seçicilər ───────────────────────────────────────────
        function loadOptions() {
            fetchJSON(root.dataset.optionsUrl)
                .then(function (data) {
                    if (!data || !data.has_access || !filters) {
                        return;
                    }
                    R.fillSelect(
                        filters.querySelector('[name="year"]'),
                        (data.years || []).map(function (year) {
                            return { id: year, label: year };
                        })
                    );
                    R.fillSelect(filters.querySelector('[name="period"]'), data.periods);
                    R.fillSelect(filters.querySelector('[name="severity"]'), data.severities);
                    R.fillSelect(filters.querySelector('[name="status"]'), data.statuses);
                })
                .catch(function () {
                    /* açılışlar gəlməsə süzgəclər boş qalır — cədvəl işləyir */
                });
        }

        function makePicker(name, url, dependParam, parentName) {
            var host = root.querySelector(".js-lgr-" + name);
            if (!host || !window.EMSSearchableSelect) {
                return null;
            }
            return window.EMSSearchableSelect.create(host, {
                url: url,
                multi: false,
                skeleton: true,
                dependParam: dependParam || undefined,
                getDependValue: parentName
                    ? function () {
                          return pickerValue(parentName);
                      }
                    : undefined,
                onChange: reload
            });
        }

        function buildPickers() {
            var D0 = root.dataset;
            state.pickers.faculty = makePicker("faculty", D0.facultyUrl);
            state.pickers.kafedra = makePicker("kafedra", D0.kafedraUrl, "faculty", "faculty");
            state.pickers.specialty = makePicker("specialty", D0.specialtyUrl, "kafedra", "kafedra");
            state.pickers.group = makePicker("group", D0.groupUrl, "specialty", "specialty");
            state.pickers.subject = makePicker("subject", D0.subjectUrl);
            state.pickers.teacher = makePicker("teacher", D0.teacherUrl);
            // Valideyn dəyişəndə uşaq seçimi ETİBARSIZ olur — sıfırlanmasa
            // «başqa fakültənin kafedrası» süzgəcdə ilişib qalar.
            [
                ["faculty", ["kafedra", "specialty", "group"]],
                ["kafedra", ["specialty", "group"]],
                ["specialty", ["group"]]
            ].forEach(function (pair) {
                var parent = state.pickers[pair[0]];
                if (!parent || !parent.on) {
                    return;
                }
                parent.on("change", function () {
                    pair[1].forEach(function (childName) {
                        var child = state.pickers[childName];
                        if (child && child.reset) {
                            child.reset();
                        }
                    });
                });
            });
        }

        // ── Əməllər ─────────────────────────────────────────────────────────
        var actions = window.EMSLegacyReviewActions;
        if (actions) {
            actions.bind(root, {
                labels: labels,
                i18n: D,
                fetchJSON: fetchJSON,
                toast: toast,
                onDone: load,
                getRow: function (factId) {
                    var page = state.lastPage;
                    if (!page || !page.results) {
                        return null;
                    }
                    for (var i = 0; i < page.results.length; i += 1) {
                        if (page.results[i].id === factId) {
                            return page.results[i];
                        }
                    }
                    return null;
                }
            });
        }

        // ── Hadisələr ───────────────────────────────────────────────────────
        if (filters) {
            var search = filters.querySelector('[name="q"]');
            if (search) {
                // 2026-10-14: vahid EMSSearchInput (1500 ms, ≥ 2 simvol, Enter dərhal, IME).
                window.EMSSearchInput.bind(search, {
                    onSearch: function () {
                        reload({ quiet: true, input: search });
                    }
                });
            }
            ["year", "period", "severity", "status"].forEach(function (name) {
                var node = filters.querySelector('[name="' + name + '"]');
                if (node) {
                    node.addEventListener("change", reload);
                }
            });
        }
        var resetButton = root.querySelector("[data-lgr-reset]");
        if (resetButton) {
            resetButton.addEventListener("click", function () {
                state.categories = [];
                Object.keys(state.pickers).forEach(function (name) {
                    var picker = state.pickers[name];
                    if (picker && picker.reset) {
                        picker.reset();
                    }
                });
                if (filters) {
                    ["year", "period", "severity", "status"].forEach(function (name) {
                        var node = filters.querySelector('[name="' + name + '"]');
                        if (node) {
                            node.value = "";
                        }
                    });
                    var searchNode = filters.querySelector('[name="q"]');
                    if (searchNode) {
                        searchNode.value = "";
                    }
                }
                reload();
            });
        }

        buildPickers();
        loadOptions();
        load();
    }

    if (window.EMSReady) {
        window.EMSReady(init);
    } else {
        document.addEventListener("DOMContentLoaded", init);
    }
})();
