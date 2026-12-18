/**
 * «Fənn təhvili» — təsdiq pəncərəsinin və «Ətraflı» çekmecəsinin SAAT + YÜK bloku (sahib 2026-12-18).
 *
 * Sahib: «fənnin neçə saat olduğu yazılsın (mühazirə, seminar / praktiki məşğələ, lab); fənn özü 60 saatdır,
 * qruplar bölünəndə 90; müəllimin yükü nədir, nə qədər artacaq; yükdə səhv varsa yük bölgüsünə keçid olsun».
 *
 * Rəqəmlər SERVERDƏ hesablanır (`accounts:handover_preview` → `apps.workload` yük qaydaları); bu fayl yalnız:
 *   1. pəncərə / çekmecə açılanda, hədəf və ya növ dəyişəndə sorğu göndərir (köhnə cavab yenisini əzmir);
 *   2. cavabı DOM-a yazır (`textContent` — HTML yox), mətnlər də cavabdadır (`text`, cari dil);
 *   3. «Seminar» qutusunun adını fənnə görə «Praktiki məşğələ» edir.
 *
 * AJAX-safe: `EMSDelegate` + sənəd səviyyəsində `ems:overlay:open` dinləyicisi (bir dəfə qoşulur), null-safe.
 * Əsas modul (`teaching_handover.js`) seçimi və gizli `offering_ids` sahələrini yazır — biz onları oxuyuruq.
 */
(function (window, document) {
    "use strict";

    if (window.__emsThxLoadBound) {
        return;
    }
    window.__emsThxLoadBound = true;

    var KINDS = ["lecture", "seminar", "lab"];
    var seq = 0;
    var timer = null;

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined && text !== null) {
            node.textContent = String(text);
        }
        return node;
    }

    function query(params) {
        var parts = [];
        Object.keys(params).forEach(function (key) {
            var value = params[key];
            (Array.isArray(value) ? value : [value]).forEach(function (item) {
                if (item !== undefined && item !== null && item !== "") {
                    parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(item));
                }
            });
        });
        return parts.join("&");
    }

    function fetchPreview(url, params) {
        if (!url || !window.EMSCore || typeof window.EMSCore.fetchJSON !== "function") {
            return Promise.reject(new Error("no-fetch"));
        }
        return window.EMSCore.fetchJSON(url + (url.indexOf("?") === -1 ? "?" : "&") + query(params));
    }

    /* ---- Render ----------------------------------------------------------- */

    function arrow(before, after) {
        return before === after ? String(after) : before + " → " + after;
    }

    function holderText(list, text) {
        var parts = (list || []).map(function (item) {
            var name = item.name || (item.unassigned ? (text.vacant || "") + " (" + (text.unassigned || "") + ")" : text.vacant || "");
            return name + " " + item.hours + (item.shared ? " (" + (text.shared || "") + ")" : "");
        });
        return parts.join(", ") || "—";
    }

    function lineFor(item, kind) {
        var lines = item.lines || [];
        for (var i = 0; i < lines.length; i += 1) {
            if (lines[i].kind === kind) {
                return lines[i];
            }
        }
        return null;
    }

    function renderTable(item, text, withTarget) {
        var table = el("table", "thx-load__table");
        var head = el("tr");
        var cols = ["", text.subject_hours, text.effective_hours, text.who];
        if (withTarget) {
            cols.push(text.target_kind);
        }
        cols.forEach(function (label) {
            head.appendChild(el("th", "", label));
        });
        var thead = el("thead");
        thead.appendChild(head);
        table.appendChild(thead);
        var body = el("tbody");
        KINDS.forEach(function (kind) {
            var line = lineFor(item, kind);
            var hours = (item.hours || {})[kind] || 0;
            var effective = (item.effective || {})[kind] || 0;
            if (!hours && !effective && !(line && (line.moved || line.target_before))) {
                return;
            }
            var tr = el("tr");
            tr.appendChild(el("th", "thx-load__kind", (item.kind_labels || {})[kind] || kind));
            var official = (item.official || {})[kind] || 0;
            tr.appendChild(el("td", "thx-load__num", official && official !== hours ? official + " (" + hours + ")" : hours));
            var sections = (item.split || {})[kind] || 1;
            tr.appendChild(el("td", "thx-load__num", sections > 1 ? effective + " (" + hours + " × " + sections + ")" : effective));
            tr.appendChild(el("td", "thx-load__who", holderText((item.holders || {})[kind], text)));
            if (withTarget) {
                var cell = el("td", "thx-load__num");
                if (line) {
                    cell.textContent = arrow(line.target_before, line.target_after);
                    if (line.moved) {
                        cell.classList.add("is-up");
                    }
                } else {
                    cell.textContent = "—";
                }
                tr.appendChild(cell);
            }
            body.appendChild(tr);
        });
        table.appendChild(body);
        var foot = el("tfoot");
        var total = el("tr");
        total.appendChild(el("th", "", text.total));
        var officialTotal = item.official_total || 0;
        total.appendChild(el("td", "thx-load__num", officialTotal && officialTotal !== item.hours_total ? officialTotal + " (" + item.hours_total + ")" : item.hours_total));
        total.appendChild(el("td", "thx-load__num", item.effective_total));
        total.appendChild(el("td", "", ""));
        if (withTarget) {
            var moved = (item.lines || []).reduce(function (sum, line) { return sum + (line.moved || 0); }, 0);
            total.appendChild(el("td", "thx-load__num" + (moved ? " is-up" : ""), moved ? "+" + moved : "0"));
        }
        foot.appendChild(total);
        table.appendChild(foot);
        return table;
    }

    function renderLinks(item, text) {
        var box = el("div", "thx-load__links");
        (item.rows || []).forEach(function (row) {
            var label = row.label || "—";
            if (row.url) {
                var link = el("a", "ems-btn ems-btn--sm thx-load__link");
                link.href = row.url;
                link.target = "_blank";
                link.rel = "noopener";
                var icon = el("i", "fas fa-up-right-from-square");
                icon.setAttribute("aria-hidden", "true");
                link.appendChild(icon);
                link.appendChild(document.createTextNode(" " + text.load_row + ": " + label));
                box.appendChild(link);
            } else {
                box.appendChild(el("span", "thx-load__muted", text.load_row_readonly + ": " + label));
            }
        });
        return box;
    }

    function renderNotes(item) {
        var list = el("ul", "thx-load__notes");
        (item.notes || []).forEach(function (note) {
            list.appendChild(el("li", "thx-load__note thx-load__note--" + (note.tone || "info"), note.text));
        });
        return list;
    }

    function renderCard(item, text, withTarget) {
        var card = el("article", "thx-load__card");
        var title = el("div", "thx-load__title");
        title.appendChild(el("b", "", item.subject));
        title.appendChild(document.createTextNode(item.group ? " · " + item.group : ""));
        card.appendChild(title);
        if (item.has_load) {
            card.appendChild(renderTable(item, text, withTarget));
        } else {
            card.appendChild(el("p", "thx-load__muted", text.no_load));
        }
        card.appendChild(renderLinks(item, text));
        card.appendChild(renderNotes(item));
        return card;
    }

    function yearLine(label, line, text) {
        var row = el("li", "thx-load__sum-row" + (line.over_after ? " is-over" : ""));
        row.appendChild(el("span", "thx-load__sum-label", label + (line.year ? " (" + line.year + ")" : "")));
        var value = line.before + " → " + line.after + " " + text.hours;
        if (line.delta) {
            value += " (" + (line.delta > 0 ? "+" : "") + line.delta + ")";
        }
        row.appendChild(el("b", "thx-load__sum-value", value));
        if (line.norm) {
            var norm = text.norm + " " + line.norm + ": " + line.fill_before + "% → " + line.fill_after + "%";
            if (line.over_after) {
                norm += " · " + text.over_norm;
            }
            row.appendChild(el("span", "thx-load__muted", norm));
        }
        return row;
    }

    function renderSummary(data, text) {
        var box = el("div", "thx-load__summary");
        if (!data.target) {
            box.appendChild(el("p", "thx-load__muted", text.pick_target));
            return box;
        }
        var list = el("ul", "thx-load__sum");
        (data.target.years || []).forEach(function (line) {
            list.appendChild(yearLine(text.target_load + ": " + (data.target.name || ""), line, text));
        });
        (data.sources || []).forEach(function (line) {
            list.appendChild(yearLine(text.source_load + ": " + (line.name || ""), line, text));
        });
        Object.keys(data.vacant || {}).forEach(function (year) {
            var row = el("li", "thx-load__sum-row");
            row.appendChild(el("span", "thx-load__sum-label", text.vacant_load + (year ? " (" + year + ")" : "")));
            row.appendChild(el("b", "thx-load__sum-value", "−" + data.vacant[year] + " " + text.hours));
            list.appendChild(row);
        });
        box.appendChild(list);
        box.appendChild(el("p", "thx-load__muted", text.projection_note));
        return box;
    }

    function render(host, data, withTarget) {
        var text = data.text || {};
        host.textContent = "";
        if (withTarget) {
            host.appendChild(renderSummary(data, text));
        }
        (data.offerings || []).forEach(function (item) {
            host.appendChild(renderCard(item, text, withTarget && !!data.target));
        });
    }

    function status(host, message, kind) {
        host.textContent = "";
        host.appendChild(el("p", "thx-load__muted" + (kind ? " thx-load__muted--" + kind : ""), message));
    }

    /* «Seminar» qutusu — seçilmiş fənlərin hamısı praktikidirsə «Praktiki məşğələ», qarışıqdırsa ikisi də. */
    function relabelSeminar(form, data) {
        var box = form ? form.querySelector('[data-thx-kind][value="seminar"]') : null;
        var label = box ? box.parentNode.querySelector(".thx-kind__label") : null;
        if (!label) {
            return;
        }
        if (!label.getAttribute("data-thx-default-label")) {
            label.setAttribute("data-thx-default-label", label.textContent.trim());
        }
        var names = [];
        (data.offerings || []).forEach(function (item) {
            var name = (item.kind_labels || {}).seminar;
            if (name && names.indexOf(name) === -1) {
                names.push(name);
            }
        });
        label.textContent = names.length ? names.join(" / ") : label.getAttribute("data-thx-default-label");
    }

    /* ---- Təsdiq pəncərəsi ------------------------------------------------- */

    function dialogParams(form) {
        var ids = Array.prototype.map.call(form.querySelectorAll('input[name="offering_ids"]'), function (input) {
            return input.value;
        });
        var kinds = Array.prototype.filter.call(form.querySelectorAll("[data-thx-kind]"), function (box) {
            return box.checked;
        }).map(function (box) {
            return box.value;
        });
        var target = form.querySelector("[data-thx-target]");
        var source = form.querySelector('[name="from_teacher_id"]');
        return {
            offering_ids: ids,
            kinds: kinds,
            target: target ? target.value : "",
            from_teacher_id: source ? source.value : "",
        };
    }

    function refreshDialog() {
        var dialog = document.getElementById("thxConfirmDialog");
        var form = dialog ? dialog.querySelector("form") : null;
        var block = form ? form.querySelector("[data-thx-load]") : null;
        var host = block ? block.querySelector("[data-thx-load-body]") : null;
        if (!host) {
            return;
        }
        var params = dialogParams(form);
        if (!params.offering_ids.length) {
            host.textContent = "";
            return;
        }
        var mine = (seq += 1);
        status(host, block.getAttribute("data-loading") || "");
        fetchPreview(block.getAttribute("data-preview-url"), params)
            .then(function (data) {
                if (mine !== seq || !data || !data.has_access) {
                    return;
                }
                relabelSeminar(form, data);
                render(host, data, true);
            })
            .catch(function () {
                if (mine === seq) {
                    status(host, block.getAttribute("data-failed") || "", "error");
                }
            });
    }

    function scheduleDialog() {
        window.clearTimeout(timer);
        timer = window.setTimeout(refreshDialog, 150);
    }

    /* ---- «Ətraflı» çekmecəsi --------------------------------------------- */

    function refreshDrawer(drawer) {
        var host = drawer.querySelector("[data-thx-d-load]");
        var button = drawer.querySelector("[data-thx-drawer-transfer]");
        var id = button ? button.value : "";
        if (!host || !id) {
            return;
        }
        status(host, host.getAttribute("data-loading") || "");
        fetchPreview(host.getAttribute("data-preview-url"), { offering_ids: [id] })
            .then(function (data) {
                if (data && data.has_access && button.value === id) {
                    render(host, data, false);
                }
            })
            .catch(function () {
                status(host, host.getAttribute("data-failed") || "", "error");
            });
    }

    document.addEventListener("ems:overlay:open", function (event) {
        var target = event && event.target;
        if (!target || !target.id) {
            return;
        }
        if (target.id === "thxConfirmDialog") {
            scheduleDialog();
        } else if (target.id === "thxRowDrawer") {
            refreshDrawer(target);
        }
    });

    // EMSDelegate açarı ("change|#thxConfirmDialog [data-thx-kind]") teaching_handover.js-də artıq var;
    // ikinci qeyd əvvəlkini ƏVƏZ edərdi (test_static_js_delegate_keys). Ona görə ayrıca, bir dəfə
    // bağlanan (yuxarıdakı __emsThxLoadBound qoruyucusu) sənəd dinləyicisi — o, əsas işləyicidən sonra işləyir.
    document.addEventListener("change", function (event) {
        var origin = event.target;
        if (origin && typeof origin.closest === "function" &&
            origin.closest("#thxConfirmDialog [data-thx-kind], #thxConfirmDialog [data-thx-target]")) {
            scheduleDialog();
        }
    });
})(window, document);
