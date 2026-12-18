/*
 * exam_center_stats_results.js — «Nəticə analitikası» paneli (2026-12-18, sahib sorğusu).
 * Source: apps/accounts/templates/accounts/profile/sections/_exam_center_stats_results.html
 *
 * Midterm / Final nəticələri REYESTRDƏN (kağız yazılı / praktiki + onlayn test):
 * boot skripti (`exam_center_stats_boot.js`) hər yükləmədə `ecs:filters` hadisəsini
 * göndərir (detail.query = cari filtr sətri; son sətir `.ecs[data-ecs-query]`-də də
 * qalır) → bura `.ecs[data-results-url]?<query>&page=N` ilə gedir. Köhnə (gecikmiş)
 * cavab ardıcıllıq sayğacı ilə atılır. `state=="building"` → «hazırlanır» + 5 s sonra
 * BİR təkrar. `mode=="idle"` → izah kartı. Eyni sorğuda yalnız səhifə dəyişibsə
 * yalnız tələbə siyahısı yenilənir (qrafiklər yenidən çəkilmir).
 *
 * Şkala çiplərini (`.js-ecs-scale`, filtr zolağında) `midterm.scales`-dən bu skript
 * qurur; klik/seçim vəziyyəti boot skriptindədir. Hərf qrafikinə klik filtr
 * zolağındakı A–F düyməsini `.click()` edir — vəziyyət bir yerdədir.
 * CSP: inline yoxdur; bütün server mətnləri `textContent` ilə yazılır.
 * AJAX-safe: `data-ecsr-init` guard + `EMSReady`; panel DOM-dan çıxanda dinləyici özünü silir.
 */
(function (window, document) {
    "use strict";

    var RANK_KIND = {
        subjects_best: "avg",
        subjects_worst: "avg",
        teachers_best: "avg",
        teachers_worst: "avg",
        groups_best: "avg",
        groups_worst: "avg",
        subjects_in_range: "in_range",
        teachers_in_range: "in_range",
        subjects_most_a: "share",
        subjects_most_f: "share",
        teachers_most_a: "share",
        teachers_most_f: "share",
        subjects_most_qb: "share",
        teachers_most_qb: "share",
        subjects_best_avg: "avg_total",
        subjects_worst_avg: "avg_total",
        forms_by_avg: "avg_total"
    };

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) {
            node.className = cls;
        }
        if (text != null) {
            node.textContent = String(text);
        }
        return node;
    }

    /* Rəqəm: boş → «—»; tam → minliklər ayrılır; kəsr → ən çox 2 rəqəm. */
    function nf(v) {
        if (v == null || v === "" || !isFinite(Number(v))) {
            return "—";
        }
        var n = Number(v);
        if (Math.round(n) === n) {
            return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        }
        return String(Math.round(n * 100) / 100);
    }

    function pct(v) {
        return v == null || v === "" ? "—" : nf(v) + "%";
    }

    function parseJSON(node) {
        if (!node) {
            return {};
        }
        try {
            return JSON.parse(node.textContent) || {};
        } catch (e) {
            return {};
        }
    }

    function cleanQuery(raw) {
        var p = new URLSearchParams(raw || "");
        p.delete("page");
        p.delete("sort");
        if (typeof p.sort === "function") {
            p.sort();
        }
        return p.toString();
    }

    function kpi(label, value, opts) {
        opts = opts || {};
        var box = el("div", "ems-kpi" + (opts.tone ? " ems-kpi--" + opts.tone : ""));
        box.appendChild(el("div", "ems-kpi__label", label));
        var val = el("div", "ems-kpi__value", value);
        if (opts.unit) {
            val.appendChild(el("span", "ems-kpi__unit", opts.unit));
        }
        box.appendChild(val);
        if (opts.note) {
            box.appendChild(el("div", "ems-kpi__note", opts.note));
        }
        return box;
    }

    function td(text, cls) {
        return el("td", cls || "", text == null || text === "" ? "—" : text);
    }

    function studentCell(row) {
        var cell = el("td", "ecsr-student");
        cell.appendChild(el("b", "", row.student || "—"));
        if (row.username) {
            cell.appendChild(document.createElement("br"));
            cell.appendChild(el("span", "ecs-uname", "@" + row.username));
        }
        return cell;
    }

    function clipCell(text) {
        var cell = td(text, "ecs-clip");
        if (text) {
            cell.title = String(text);
        }
        return cell;
    }

    function initPanel(panel) {
        var ecs = panel.closest(".ecs");
        var url = ecs ? ecs.getAttribute("data-results-url") : "";
        if (!url) {
            return;
        }
        var T = parseJSON(panel.querySelector(".js-ecsr-i18n"));
        var Charts = window.ECSResultsCharts;
        var stateEl = panel.querySelector("[data-ecsr-state]");
        var periodsEl = panel.querySelector("[data-ecsr-periods]");
        var views = {
            midterm: panel.querySelector('[data-ecsr-view="midterm"]'),
            final: panel.querySelector('[data-ecsr-view="final"]')
        };
        var charts = {};
        var query = null;
        var renderedQuery = null;
        var page = 1;
        var seq = 0;
        var retryTimer = null;

        /* ── Vəziyyət sətri ─────────────────────────────────────────────── */
        function setState(kind, text) {
            if (!stateEl) {
                return;
            }
            stateEl.textContent = "";
            stateEl.className = "ecsr__state" + (kind ? " ecsr__state--" + kind : "");
            if (!kind) {
                return;
            }
            if (kind === "skeleton") {
                var row = el("div", "ecsr-skel-row");
                for (var i = 0; i < 6; i += 1) {
                    row.appendChild(el("div", "ecsr-skel-tile"));
                }
                stateEl.appendChild(row);
                stateEl.appendChild(el("div", "ecsr-skel-chart"));
                return;
            }
            var icon = { building: "fa-spinner fa-spin", idle: "fa-circle-info", error: "fa-triangle-exclamation", notice: "fa-hourglass-half" }[kind];
            if (icon) {
                var i2 = el("i", "fas " + icon);
                i2.setAttribute("aria-hidden", "true");
                stateEl.appendChild(i2);
            }
            stateEl.appendChild(el("span", "", text || ""));
        }

        function showView(mode) {
            Object.keys(views).forEach(function (key) {
                if (views[key]) {
                    views[key].classList.toggle("is-hidden", key !== mode);
                }
            });
        }

        function setPeriods(list) {
            if (!periodsEl) {
                return;
            }
            list = list || [];
            periodsEl.textContent = list.length ? (T.periods || "") + ": " + list.join(", ") : "";
            periodsEl.classList.toggle("is-hidden", !list.length);
        }

        /* ── Şkala çipləri (filtr zolağında; seçim vəziyyəti boot-dadır) ── */
        function renderScales(m) {
            var field = ecs.querySelector(".js-ecs-scale-field");
            var box = ecs.querySelector(".js-ecs-scale");
            if (!field || !box) {
                return;
            }
            var scales = (m && m.scales) || [];
            box.textContent = "";
            scales.forEach(function (s) {
                var btn = el("button", "ems-chip", s.label || ("0–" + s.max));
                btn.type = "button";
                btn.setAttribute("data-ecs-scale", String(s.max));
                btn.setAttribute("aria-pressed", String(s.max) === String(m.scale) ? "true" : "false");
                if (s.count != null) {
                    btn.title = nf(s.count) + " · " + nf(s.students) + " " + (T.students_lc || "");
                }
                box.appendChild(btn);
            });
            field.classList.toggle("is-hidden", scales.length <= 1);
        }

        /* ── Reytinq siyahıları ─────────────────────────────────────────── */
        function rankItem(item, kind) {
            var li = el("li");
            var name = el("span", "ecsr-rank__name", item.name || item.label || item.form || "—");
            name.title = item.name || item.label || "";
            li.appendChild(name);
            var main;
            var sub;
            if (kind === "in_range") {
                main = nf(item.in_range);
                sub = "/ " + nf(item.count);
            } else if (kind === "share") {
                main = pct(item.share);
                sub = nf(item.count) + " / " + nf(item.total);
            } else if (kind === "avg_total") {
                main = nf(item.avg_total);
                sub = "n=" + nf(item.total);
            } else {
                main = nf(item.avg) + (item.avg_pct != null ? " (" + pct(item.avg_pct) + ")" : "");
                sub = "n=" + nf(item.count);
            }
            li.appendChild(el("span", "ecsr-rank__val", main));
            li.appendChild(el("span", "ecsr-rank__n", sub));
            return li;
        }

        function renderRankings(view, rankings) {
            rankings = rankings || {};
            view.querySelectorAll("[data-ecsr-rank]").forEach(function (ol) {
                var key = ol.getAttribute("data-ecsr-rank");
                var items = rankings[key] || [];
                ol.textContent = "";
                if (!items.length) {
                    ol.appendChild(el("li", "ecsr-rank__empty", T.empty || "—"));
                    return;
                }
                items.forEach(function (item) {
                    ol.appendChild(rankItem(item, RANK_KIND[key] || "avg"));
                });
            });
        }

        /* ── Tələbə siyahısı + pager ────────────────────────────────────── */
        function renderRows(view, mode, data) {
            var body = view.querySelector("[data-ecsr-rows]");
            var pagerEl = view.querySelector("[data-ecsr-pager]");
            if (!body) {
                return;
            }
            var rows = data.rows || [];
            var cols = mode === "final" ? 9 : 7;
            body.textContent = "";
            if (!rows.length) {
                var tr0 = el("tr");
                var cell = el("td");
                cell.colSpan = cols;
                cell.appendChild(el("div", "ecs-state", T.no_rows || T.empty || "—"));
                tr0.appendChild(cell);
                body.appendChild(tr0);
            }
            rows.forEach(function (r) {
                var tr = el("tr");
                tr.appendChild(studentCell(r));
                tr.appendChild(clipCell(r.group));
                tr.appendChild(clipCell(r.subject));
                tr.appendChild(clipCell(r.teacher));
                tr.appendChild(td(r.form_label || r.form));
                if (mode === "final") {
                    tr.appendChild(td(nf(r.entry), "is-num"));
                    tr.appendChild(td(nf(r.exam), "is-num"));
                    tr.appendChild(td(nf(r.total), "is-num ecsr-strong"));
                    var lc = el("td");
                    if (r.letter) {
                        lc.appendChild(el("span", "ecsr-letter ecsr-letter--" + String(r.letter).toLowerCase(), r.letter));
                    } else {
                        lc.textContent = "—";
                    }
                    tr.appendChild(lc);
                } else {
                    tr.appendChild(clipCell(r.component));
                    tr.appendChild(td(nf(r.score) + (r.max != null ? " / " + nf(r.max) : ""), "is-num ecsr-strong"));
                }
                body.appendChild(tr);
            });
            var pg = data.pagination;
            if (pagerEl && window.EMSPager && pg) {
                window.EMSPager.render(pagerEl, {
                    page: pg.page,
                    pages: pg.num_pages,
                    total: pg.count,
                    first: pg.start,
                    last: pg.end,
                    onPage: function (n) {
                        page = n;
                        fetchData(false);
                    }
                });
            } else if (pagerEl) {
                pagerEl.textContent = "";
            }
        }

        /* ── MIDTERM ────────────────────────────────────────────────────── */
        function renderMidterm(view, m) {
            var s = m.summary || {};
            var max = m.scale;
            var unit = max != null ? "/ " + nf(max) : "";
            var kpis = view.querySelector("[data-ecsr-kpis]");
            kpis.textContent = "";
            kpis.appendChild(kpi(T.results, nf(s.count), {
                note: nf(s.subjects) + " " + (T.subjects_lc || "") + " · " + nf(s.groups) + " " + (T.groups_lc || "")
            }));
            kpis.appendChild(kpi(T.students, nf(s.students)));
            kpis.appendChild(kpi(T.avg, nf(s.avg), { unit: unit, note: pct(s.avg_pct), tone: "accent-primary" }));
            kpis.appendChild(kpi(T.median, nf(s.median), { unit: unit }));
            kpis.appendChild(kpi(T.half, pct(s.half_or_more_pct), { note: nf(s.half_or_more) + " / " + nf(s.count), tone: "accent-success" }));
            kpis.appendChild(kpi(T.zero, nf(s.zero), { tone: Number(s.zero) > 0 ? "accent-danger" : "" }));
            kpis.appendChild(kpi(T.full, nf(s.full), { tone: "accent-success" }));
            var rg = m.range;
            if (rg) {
                var lo = rg.min == null ? 0 : rg.min;
                var hi = rg.max == null ? max : rg.max;
                kpis.appendChild(kpi(nf(lo) + "–" + nf(hi) + " " + (T.in_range || ""), nf(rg.students), {
                    unit: T.students_lc || "",
                    note: nf(rg.count) + " " + (T.results_lc || "") + " · " + pct(rg.share),
                    tone: "primary"
                }));
            }

            var formsBody = view.querySelector("[data-ecsr-forms-rows]");
            formsBody.textContent = "";
            (m.forms || []).forEach(function (f) {
                var tr = el("tr");
                tr.appendChild(td(f.label || f.form));
                tr.appendChild(td(nf(f.count), "is-num"));
                tr.appendChild(td(nf(f.students), "is-num"));
                tr.appendChild(td(nf(f.avg) + (f.avg_pct != null ? " (" + pct(f.avg_pct) + ")" : ""), "is-num"));
                tr.appendChild(td(nf(f.median), "is-num"));
                tr.appendChild(td(pct(f.half_or_more_pct), "is-num"));
                tr.appendChild(td(rg ? nf(f.in_range) : "—", "is-num"));
                formsBody.appendChild(tr);
            });
            if (!(m.forms || []).length) {
                formsBody.appendChild(emptyRow(7));
            }

            view.querySelectorAll("[data-ecsr-range-only]").forEach(function (box) {
                box.classList.toggle("is-hidden", !rg);
            });
            renderRankings(view, m.rankings);
            if (Charts) {
                Charts.ready(function () {
                    if (panel.isConnected) {
                        Charts.midterm(view, m, T, charts);
                    }
                });
            }
        }

        /* ── FINAL ──────────────────────────────────────────────────────── */
        function renderFinal(view, f) {
            var s = f.summary || {};
            var kpis = view.querySelector("[data-ecsr-kpis]");
            kpis.textContent = "";
            kpis.appendChild(kpi(T.results, nf(s.count)));
            kpis.appendChild(kpi(T.students, nf(s.students)));
            kpis.appendChild(kpi(T.avg_exam, nf(s.avg_exam), { unit: "/ 50" }));
            kpis.appendChild(kpi(T.avg_total, nf(s.avg_total), { unit: "/ 100", tone: "accent-primary" }));
            kpis.appendChild(kpi(T.pass, pct(s.pass_pct), {
                note: nf(s.pass) + " " + (T.pass_lc || "") + " · " + nf(s.fail) + " " + (T.fail_lc || ""),
                tone: "accent-success"
            }));
            /* Sahib 2026-12-18: q/b-dən kəsilən = imtahana buraxılmayıb — F deyil, ayrıca kart. */
            kpis.appendChild(kpi(T.not_admitted, nf(s.not_admitted), {
                note: (s.not_admitted_pct != null ? pct(s.not_admitted_pct) + " · " : "") + (T.not_admitted_note || ""),
                tone: Number(s.not_admitted) > 0 ? "accent-danger" : ""
            }));
            kpis.appendChild(kpi(T.no_result, nf(s.no_result), {
                note: T.no_result_note || "",
                tone: Number(s.no_result) > 0 ? "accent-warning" : ""
            }));

            var formsBody = view.querySelector("[data-ecsr-forms-rows]");
            formsBody.textContent = "";
            (f.forms || []).forEach(function (x) {
                var tr = el("tr", x.form === "all" ? "is-total" : "");
                tr.appendChild(td(x.label || x.form));
                tr.appendChild(td(nf(x.count), "is-num"));
                tr.appendChild(td(nf(x.avg_exam), "is-num"));
                tr.appendChild(td(nf(x.avg_total), "is-num"));
                tr.appendChild(td(pct(x.pass_pct), "is-num"));
                tr.appendChild(td(pct(x.a_pct), "is-num"));
                tr.appendChild(td(pct(x.f_pct), "is-num"));
                formsBody.appendChild(tr);
            });
            if (!(f.forms || []).length) {
                formsBody.appendChild(emptyRow(7));
            }
            renderRankings(view, f.rankings);
            if (Charts) {
                Charts.ready(function () {
                    if (panel.isConnected) {
                        Charts.final(view, f, T, charts, toggleLetter);
                    }
                });
            }
        }

        function destroyCharts() {
            if (Charts) {
                Charts.destroy(charts);
            }
        }

        function emptyRow(cols) {
            var tr = el("tr");
            var cell = el("td", "ecsr-muted", T.empty || "—");
            cell.colSpan = cols;
            tr.appendChild(cell);
            return tr;
        }

        /* Qrafikdə hərfə klik → filtr zolağındakı A–F düyməsi (boot reload edir). */
        function toggleLetter(letter) {
            var btn = ecs.querySelector('.js-ecs-letters [data-ecs-letter="' + String(letter).replace(/[^A-F]/g, "") + '"]');
            if (btn) {
                btn.click();
            }
        }

        /* ── Cavabın emalı ──────────────────────────────────────────────── */
        function handle(d, pageOnly, isRetry, mine) {
            panel.classList.remove("is-pending");
            setPeriods(d.periods);
            var mode = d.mode;
            var data = mode === "midterm" ? d.midterm : (mode === "final" ? d.final : null);
            if (mode !== "midterm") {
                renderScales(null);
            }
            if (mode !== "midterm" && mode !== "final") {
                destroyCharts();
                showView(null);
                renderedQuery = null;
                setState("idle", T.idle);
                return;
            }
            if (d.state === "building") {
                if (!isRetry) {
                    retryTimer = setTimeout(function () {
                        if (mine === seq && panel.isConnected) {
                            fetchData(true);
                        }
                    }, 5000);
                }
                if (!data) {
                    destroyCharts();
                    showView(null);
                    renderedQuery = null;
                    setState("building", T.building);
                    return;
                }
                setState("notice", T.building_partial);
            } else if (!data) {
                showView(null);
                renderedQuery = null;
                setState("idle", T.empty);
                return;
            } else {
                setState("");
            }
            var view = views[mode];
            if (!view) {
                return;
            }
            if (!pageOnly || view.classList.contains("is-hidden")) {
                destroyCharts();
                showView(mode);
                if (mode === "midterm") {
                    renderScales(data);
                    renderMidterm(view, data);
                } else {
                    renderFinal(view, data);
                }
            }
            renderRows(view, mode, data);
            renderedQuery = query;
        }

        function fetchData(isRetry) {
            clearTimeout(retryTimer);
            var mine = (seq += 1);
            var pageOnly = renderedQuery !== null && renderedQuery === query;
            var nothingShown = !Object.keys(views).some(function (k) {
                return views[k] && !views[k].classList.contains("is-hidden");
            });
            if (nothingShown && !isRetry) {
                setState("skeleton");
            }
            panel.classList.add("is-pending");
            var p = new URLSearchParams(query || "");
            p.set("page", String(page));
            fetch(url + "?" + p.toString(), { headers: { "X-Requested-With": "XMLHttpRequest" }, credentials: "same-origin" })
                .then(function (r) {
                    return r.ok ? r.json() : Promise.reject(new Error(String(r.status)));
                })
                .then(function (d) {
                    if (mine !== seq || !panel.isConnected || !d) {
                        return;
                    }
                    handle(d, pageOnly, isRetry, mine);
                })
                .catch(function () {
                    if (mine !== seq || !panel.isConnected) {
                        return;
                    }
                    panel.classList.remove("is-pending");
                    setState("error", T.error);
                });
        }

        function refresh(raw) {
            var q = cleanQuery(raw);
            if (q === query) {
                return;
            }
            query = q;
            page = 1;
            fetchData(false);
        }

        var onFilters = function (e) {
            if (!panel.isConnected) {
                document.removeEventListener("ecs:filters", onFilters);
                clearTimeout(retryTimer);
                return;
            }
            refresh(e && e.detail ? e.detail.query : "");
        };
        document.addEventListener("ecs:filters", onFilters);

        // Boot skripti artıq yükləyibsə (hadisə bu skriptdən əvvəl getdi) — son sorğu ilə başla;
        // yoxsa ilk `ecs:filters`-i gözlə (cari il/semestr defoltu orada qoyulur).
        if (ecs.dataset.ecsQuery !== undefined) {
            refresh(ecs.dataset.ecsQuery);
        } else {
            setState("skeleton");
        }
    }

    function boot() {
        document.querySelectorAll("[data-ecsr]").forEach(function (panel) {
            if (panel.getAttribute("data-ecsr-init") === "1") {
                return;
            }
            panel.setAttribute("data-ecsr-init", "1");
            initPanel(panel);
        });
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(boot);
    } else {
        boot();
    }
})(window, document);
