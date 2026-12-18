/*
 * exam_center_stats_results_charts.js — «Nəticə analitikası» qrafikləri (2026-12-18).
 * Source: apps/accounts/templates/accounts/profile/sections/_exam_center_stats_results.html
 *
 * `exam_center_stats_results.js` bunu `window.ECSResultsCharts` kimi çağırır:
 *   ready(cb)                         — Chart.js yüklənənə qədər gözlə (profil səhifəsinin sonunda gəlir)
 *   midterm(panel, m, T, store)       — paylanma (forma üzrə yığma), formalar, komponentlər
 *   final(panel, f, T, store, onLetter) — A–F paylanması (klik → hərf filtri), formalar üzrə hərf payı
 *   destroy(store)                    — panel yenidən render olunanda köhnə qrafikləri sil
 * Rənglər `--ems-*` tokenlərindən oxunur (exam_center_stats_charts.js PALETTE yanaşması);
 * token yoxdursa ehtiyat hex. CSP: inline üslub yoxdur — boş vəziyyət `is-hidden` sinfidir.
 */
(function (window, document) {
    "use strict";

    if (window.ECSResultsCharts) {
        return;
    }

    var FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif";
    var LETTERS = ["A", "B", "C", "D", "E", "F"];

    function token(name, fallback) {
        try {
            var v = window.getComputedStyle(document.documentElement).getPropertyValue(name);
            v = (v || "").trim();
            return v || fallback;
        } catch (e) {
            return fallback;
        }
    }

    function palette() {
        return {
            primary: token("--ems-primary-600", "#2563eb"),
            teal: token("--ems-teal-600", "#0d9488"),
            violet: token("--ems-violet-600", "#7c3aed"),
            sky: token("--ems-sky-500", "#0ea5e9"),
            warning: token("--ems-warning-500", "#f59e0b"),
            warningDark: token("--ems-warning-700", "#b45309"),
            success: token("--ems-success-600", "#16a34a"),
            emerald: token("--ems-emerald-600", "#059669"),
            danger: token("--ems-danger-600", "#dc2626"),
            muted: token("--ems-neutral-300", "#cbd5e1"),
            neutral: token("--ems-neutral-500", "#64748b"),
            dark: token("--ems-neutral-700", "#334155"),
            grid: token("--ems-neutral-100", "#f1f5f9")
        };
    }

    /* Forma → rəng (sabit: eyni forma bütün qrafiklərdə eyni rəngdədir). */
    function formColor(form, P) {
        var map = {
            test: P.primary,
            written: P.teal,
            practical: P.violet,
            journal: P.warning,
            exempt: P.sky,
            unknown: P.neutral,
            all: P.dark
        };
        return map[form] || P.neutral;
    }

    function letterColor(letter, P) {
        var map = { A: P.success, B: P.emerald, C: P.sky, D: P.warning, E: P.warningDark, F: P.danger };
        return map[letter] || P.neutral;
    }

    function tooltipStyle() {
        return {
            backgroundColor: token("--ems-neutral-900", "#0f172a"),
            titleFont: { family: FONT, size: 13, weight: "bold" },
            bodyFont: { family: FONT, size: 12 },
            cornerRadius: 8,
            padding: 10
        };
    }

    function legend() {
        return { position: "bottom", labels: { font: { family: FONT, size: 12 }, usePointStyle: true, padding: 12 } };
    }

    function ready(cb, tries) {
        if (typeof window.Chart === "function") {
            cb();
            return;
        }
        if ((tries || 0) > 60) {
            return;
        }
        setTimeout(function () {
            ready(cb, (tries || 0) + 1);
        }, 120);
    }

    function setEmpty(canvas, on, text) {
        var wrap = canvas.parentElement;
        var msg = wrap.querySelector(".ecs-chartbox__empty");
        if (on && !msg) {
            msg = document.createElement("div");
            msg.className = "ecs-chartbox__empty";
            wrap.appendChild(msg);
        }
        if (msg) {
            msg.textContent = text || "—";
            if (!on) {
                msg.remove();
            }
        }
        canvas.classList.toggle("is-hidden", !!on);
    }

    function mk(panel, store, key, cfg, hasData, T) {
        var canvas = panel.querySelector('[data-ecsr-chart="' + key + '"]');
        if (!canvas) {
            return;
        }
        if (store[key]) {
            store[key].destroy();
            delete store[key];
        }
        setEmpty(canvas, !hasData, T.empty);
        if (!hasData) {
            return;
        }
        store[key] = new window.Chart(canvas, cfg);
    }

    function destroy(store) {
        Object.keys(store || {}).forEach(function (key) {
            try {
                store[key].destroy();
            } catch (e) { /* artıq silinib */ }
            delete store[key];
        });
    }

    function hasPositive(arr) {
        return Array.isArray(arr) && arr.some(function (v) { return Number(v) > 0; });
    }

    function num(v) {
        return v == null || v === "" || !isFinite(Number(v)) ? 0 : Number(v);
    }

    /* ── MIDTERM ─────────────────────────────────────────────────────────── */
    function midterm(panel, m, T, store) {
        var P = palette();
        var tip = tooltipStyle();
        var dist = m.distribution || { labels: [], counts: [], by_form: [] };
        var labels = dist.labels || [];
        var byForm = (dist.by_form || []).filter(function (f) { return hasPositive(f.counts); });
        var datasets = byForm.length
            ? byForm.map(function (f) {
                return {
                    label: f.label || f.form,
                    data: f.counts,
                    backgroundColor: formColor(f.form, P),
                    borderRadius: 4,
                    maxBarThickness: 46
                };
            })
            : [{ label: T.count || "", data: dist.counts || [], backgroundColor: P.primary, borderRadius: 4, maxBarThickness: 46 }];
        mk(panel, store, "m-dist", {
            type: "bar",
            data: { labels: labels, datasets: datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: Object.assign(legend(), { display: datasets.length > 1 }), tooltip: tip },
                scales: {
                    x: { stacked: true, grid: { display: false }, ticks: { font: { family: FONT, size: 11 } } },
                    y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: P.grid } }
                }
            }
        }, hasPositive(dist.counts), T);

        var forms = (m.forms || []).filter(function (f) { return num(f.count) > 0; });
        mk(panel, store, "m-forms", {
            type: "bar",
            data: {
                labels: forms.map(function (f) { return f.label || f.form; }),
                datasets: [{
                    label: T.avg_pct || "",
                    data: forms.map(function (f) { return num(f.avg_pct); }),
                    backgroundColor: forms.map(function (f) { return formColor(f.form, P); }),
                    borderRadius: 6,
                    maxBarThickness: 48
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: Object.assign({}, tip, {
                        callbacks: {
                            label: function (item) {
                                var f = forms[item.dataIndex] || {};
                                return (T.avg_pct || "") + ": " + num(f.avg_pct) + "% · " + (T.count || "") + ": " + num(f.count);
                            }
                        }
                    })
                },
                scales: {
                    y: { min: 0, max: 100, grid: { color: P.grid }, ticks: { callback: function (v) { return v + "%"; } } },
                    x: { grid: { display: false } }
                }
            }
        }, forms.length > 0, T);

        var comps = m.components || [];
        var compBox = panel.querySelector("[data-ecsr-components]");
        if (compBox) {
            compBox.classList.toggle("is-hidden", comps.length <= 1);
        }
        if (comps.length > 1) {
            mk(panel, store, "m-components", {
                type: "bar",
                data: {
                    labels: comps.map(function (c) { return c.name; }),
                    datasets: [{
                        label: T.avg_pct || "",
                        data: comps.map(function (c) { return num(c.avg_pct); }),
                        backgroundColor: P.primary,
                        borderRadius: 6,
                        maxBarThickness: 48
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: Object.assign({}, tip, {
                            callbacks: {
                                label: function (item) {
                                    var c = comps[item.dataIndex] || {};
                                    return (T.avg || "") + ": " + num(c.avg) + " (" + num(c.avg_pct) + "%) · " + (T.count || "") + ": " + num(c.count);
                                }
                            }
                        })
                    },
                    scales: {
                        y: { min: 0, max: 100, grid: { color: P.grid }, ticks: { callback: function (v) { return v + "%"; } } },
                        x: { grid: { display: false } }
                    }
                }
            }, true, T);
        } else if (store["m-components"]) {
            store["m-components"].destroy();
            delete store["m-components"];
        }
    }

    /* ── FINAL ───────────────────────────────────────────────────────────── */
    function finalCharts(panel, f, T, store, onLetter) {
        var P = palette();
        var tip = tooltipStyle();
        var lt = f.letters || { labels: LETTERS, counts: [], selected: [] };
        var lLabels = lt.labels && lt.labels.length ? lt.labels : LETTERS;
        var selected = lt.selected || [];
        mk(panel, store, "f-letters", {
            type: "bar",
            data: {
                labels: lLabels,
                datasets: [{
                    label: T.count || "",
                    data: lt.counts || [],
                    backgroundColor: lLabels.map(function (l) {
                        return (!selected.length || selected.indexOf(l) !== -1) ? letterColor(l, P) : P.muted;
                    }),
                    borderRadius: 6,
                    maxBarThickness: 56
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false }, tooltip: tip },
                scales: {
                    y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: P.grid } },
                    x: { grid: { display: false }, ticks: { font: { family: FONT, size: 13, weight: "bold" } } }
                },
                onClick: function (evt, elements) {
                    if (elements && elements.length && typeof onLetter === "function") {
                        onLetter(lLabels[elements[0].index]);
                    }
                },
                onHover: function (evt, elements) {
                    var target = evt && evt.native ? evt.native.target : null;
                    if (target && target.classList) {
                        target.classList.toggle("is-clickable", !!(elements && elements.length));
                    }
                }
            }
        }, hasPositive(lt.counts), T);

        /* Formalar üzrə hərf payı — 100%-lik yığma (formalar ölçücə fərqlidir). */
        var forms = (f.forms || []).filter(function (x) { return num(x.count) > 0; });
        var totals = forms.map(function (x) {
            return LETTERS.reduce(function (acc, l) { return acc + num((x.letters || {})[l]); }, 0);
        });
        var datasets = LETTERS.map(function (l) {
            return {
                label: l,
                data: forms.map(function (x, i) {
                    var n = num((x.letters || {})[l]);
                    return totals[i] ? Math.round((n * 1000) / totals[i]) / 10 : 0;
                }),
                backgroundColor: letterColor(l, P),
                maxBarThickness: 56
            };
        });
        mk(panel, store, "f-forms", {
            type: "bar",
            data: { labels: forms.map(function (x) { return x.label || x.form; }), datasets: datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: legend(),
                    tooltip: Object.assign({}, tip, {
                        callbacks: {
                            label: function (item) {
                                var x = forms[item.dataIndex] || {};
                                var n = num((x.letters || {})[item.dataset.label]);
                                return item.dataset.label + ": " + item.raw + "% (" + n + ")";
                            }
                        }
                    })
                },
                scales: {
                    x: { stacked: true, grid: { display: false } },
                    y: { stacked: true, min: 0, max: 100, grid: { color: P.grid }, ticks: { callback: function (v) { return v + "%"; } } }
                }
            }
        }, totals.some(function (t) { return t > 0; }), T);
    }

    window.ECSResultsCharts = { ready: ready, midterm: midterm, final: finalCharts, destroy: destroy };
})(window, document);
