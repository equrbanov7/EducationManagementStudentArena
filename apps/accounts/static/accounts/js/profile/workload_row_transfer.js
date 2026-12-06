/* Kafedralararası yük köçürməsi. Saat/sətir redaktəsi ayrıca Save yolunda qalır. */
(function (window) {
    "use strict";
    var api = (window.EMSWorkloadTransfer = {});
    var gettext = window.gettext || function (value) { return value; };
    var sequence = 0;

    function refresh(select) {
        if (window.EMSBootstrapSelect) window.EMSBootstrapSelect.refresh(select);
    }

    api.payload = function (rowId, taskId, chairId, note) {
        return { row_id: rowId, task_id: taskId, destination_chair_id: chairId,
            amend_reason: "correction", amend_note: String(note || "").trim() };
    };

    api.fill = function (form, row) {
        var box = form && form.querySelector("[data-wl-transfer]");
        var dist = window.EMSWorkloadDist;
        if (!box || !dist) return;
        var select = box.querySelector("[data-wl-transfer-chair]");
        var button = box.querySelector("[data-wl-transfer-submit]");
        var status = box.querySelector("[data-wl-transfer-status]");
        var note = box.querySelector("[data-wl-transfer-note]");
        var mine = ++sequence;
        box.hidden = !row || !dist.state.task;
        button.disabled = true;
        note.value = "";
        status.textContent = "";
        select.replaceChildren(new Option(gettext("Kafedra seçin"), ""));
        refresh(select);
        if (box.hidden) return;
        box.dataset.rowId = row.id;
        box.dataset.taskId = dist.state.task.id;
        var params = new URLSearchParams({ row_id: row.id, task_id: dist.state.task.id });
        status.textContent = gettext("Kafedralar yüklənir…");
        window.EMSCore.fetchJSON(box.dataset.optionsUrl + "?" + params.toString()).then(function (result) {
            if (mine !== sequence) return;
            (result.results || []).forEach(function (chair) {
                select.appendChild(new Option(chair.name, chair.id));
            });
            button.disabled = !result.results || !result.results.length;
            status.textContent = button.disabled
                ? gettext("Səlahiyyətiniz daxilində uyğun təsdiqlənmiş kafedra tapşırığı yoxdur.") : "";
            refresh(select);
        }).catch(function (err) {
            if (mine === sequence) status.textContent = dist.messageFor(err && err.payload);
        });
    };

    var sourceSequence = 0;
    var sourceOffset = 0;
    var sourceTotal = 0;
    var searchTimer;

    api.updateButton = function (find, task) {
        var button = find("[data-wl-open-transfer]");
        if (!button) return;
        var chair = find("[data-wl-chair] option:checked");
        button.hidden = !task || !chair || !chair.hasAttribute("data-wl-transferable") ||
            ["distributed", "amended"].indexOf(task.status) < 0;
    };

    api.setMode = function (transferOnly) {
        var dist = window.EMSWorkloadDist;
        var panel = dist && dist.q("[data-wl-row-modal]");
        if (!panel) return;
        ++sourceSequence;
        clearTimeout(searchTimer);
        panel.querySelector("[data-wl-transfer-picker]").hidden = !transferOnly;
        panel.querySelector("[data-wl-row-fields]").hidden = transferOnly;
        panel.querySelector("[data-wl-import-curriculum]").hidden = transferOnly;
        panel.querySelector("[data-wl-save-row]").hidden = transferOnly;
        panel.querySelector("[data-wl-row-heading]").textContent = transferOnly
            ? gettext("Başqa kafedraya göndər") : gettext("Tapşırıq sətri");
        var form = panel.querySelector("[data-wl-row-form]");
        if (form) form.classList.toggle("wl-rowform--transfer", !!transferOnly);
        var picked = panel.querySelector("[data-wl-transfer-picked]");
        if (picked) picked.hidden = true;
    };

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    // Sətrin göstərişi: fənn (qalın) · qruplar / semestr · ixtisas / saat + müəllimlər. Hamısı textContent (XSS yox).
    api.rowParts = function (row) {
        var groups = (row.groups || []).map(function (group) { return group.name; }).join(", ") || row.groups_text || "";
        var teachers = [];
        (row.assignments || []).forEach(function (item) {
            if (item.teacher_name && teachers.indexOf(item.teacher_name) < 0) teachers.push(item.teacher_name);
        });
        return {
            subject: row.subject || gettext("Adsız fənn"),
            groups: groups,
            meta: [row.period_label || row.season_label, row.specialty].filter(Boolean).join(" · "),
            extra: [row.total_hours ? row.total_hours + " " + gettext("saat") : "", teachers.join(", ")]
                .filter(Boolean).join(" · "),
        };
    };

    api.rowLabel = function (row) {
        var parts = api.rowParts(row);
        return [parts.subject, parts.groups, parts.meta].filter(Boolean).join(" · ");
    };

    function rowItem(row) {
        var parts = api.rowParts(row);
        var item = el("button", "wl-xfer__item");
        item.type = "button";
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", "false");
        item.dataset.wlTransferRow = row.id;
        item.dataset.label = api.rowLabel(row);
        var head = el("span", "wl-xfer__item-head");
        head.appendChild(el("strong", "", parts.subject));
        if (parts.groups) head.appendChild(el("span", "wl-xfer__groups", parts.groups));
        item.appendChild(head);
        if (parts.meta) item.appendChild(el("span", "wl-xfer__meta", parts.meta));
        if (parts.extra) item.appendChild(el("span", "wl-xfer__meta", parts.extra));
        return item;
    }

    function countText(shown, total, search) {
        if (!shown) {
            return search ? gettext("«%s» üzrə sətir tapılmadı. Fənnin adını və ya qrup nömrəsini başqa cür yazın.")
                .replace("%s", search) : gettext("Bu kafedranın bölgüsündə köçürülə bilən sətir yoxdur.");
        }
        var text = gettext("%(shown)s / %(total)s sətir göstərilir — köçürmək istədiyinizi seçin.");
        return text.replace("%(shown)s", shown).replace("%(total)s", total);
    }

    function sourceRows(append) {
        var dist = window.EMSWorkloadDist;
        var task = dist.state.task;
        var picker = dist.q("[data-wl-transfer-picker]");
        if (!task || !picker || picker.hidden) return;
        var list = picker.querySelector("[data-wl-transfer-source]");
        var more = picker.querySelector("[data-wl-transfer-more]");
        var message = picker.querySelector("[data-wl-source-status]");
        var search = picker.querySelector("[data-wl-transfer-search]").value.trim();
        var mine = ++sourceSequence;
        var params = new URLSearchParams({ task: task.id, q: search, limit: 50, offset: append ? sourceOffset : 0, panel: 0 });
        if (!append) {
            sourceOffset = 0;
            sourceTotal = 0;
            list.replaceChildren();
            api.select(null);
        }
        more.disabled = true;
        list.setAttribute("aria-busy", "true");
        message.textContent = gettext("Sətirlər yüklənir…");
        window.EMSCore.fetchJSON(dist.q("[data-wl-root]").dataset.rowsUrl + "?" + params).then(function (result) {
            if (mine !== sourceSequence || !dist.state.task || dist.state.task.id !== task.id) return;
            var skipped = 0;
            (result.rows || []).forEach(function (row) {
                if (row.intensive) { skipped++; return; } // intensiv kurs sətri köçürülmür
                list.appendChild(rowItem(row));
            });
            sourceTotal = Math.max(0, (result.total || 0) - skipped);
            sourceOffset = result.next_offset;
            more.hidden = !result.has_more;
            more.disabled = false;
            list.removeAttribute("aria-busy");
            var shown = list.querySelectorAll("[data-wl-transfer-row]").length;
            list.hidden = !shown;
            message.textContent = countText(shown, Math.max(sourceTotal, shown), search);
        }).catch(function (err) {
            if (mine !== sourceSequence) return;
            list.removeAttribute("aria-busy");
            more.hidden = !append;
            more.disabled = false;
            message.textContent = dist.messageFor(err && err.payload);
        });
    }

    // Siyahıda sətri seçir (``null`` — seçimi sıfırlayır) və 2-ci addımı (hədəf kafedra) doldurur.
    api.select = function (item) {
        var dist = window.EMSWorkloadDist;
        var picker = dist.q("[data-wl-transfer-picker]");
        if (picker) {
            picker.querySelectorAll("[data-wl-transfer-row]").forEach(function (node) {
                var on = node === item;
                node.setAttribute("aria-selected", on ? "true" : "false");
                node.classList.toggle("is-selected", on);
            });
        }
        var form = dist.q("[data-wl-row-form]");
        var picked = form && form.querySelector("[data-wl-transfer-picked]");
        if (picked) {
            picked.hidden = !item;
            picked.textContent = item ? gettext("Seçilmiş sətir:") + " " + item.dataset.label : "";
        }
        api.fill(form, item ? { id: item.dataset.wlTransferRow } : null);
        var box = form && form.querySelector("[data-wl-transfer]");
        if (item && box && box.scrollIntoView) box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };

    function bind() {
        if (!window.EMSDelegate) return;
        window.EMSDelegate.on("click", "[data-wl-open-transfer]", function () {
            var dist = window.EMSWorkloadDist;
            if (!dist || !dist.state.task) return;
            api.setMode(true);
            dist.q("[data-wl-transfer-search]").value = "";
            sourceRows(false);
            var dialog = dist.modal("[data-wl-row-modal]");
            if (dialog) dialog.show();
        });
        window.EMSDelegate.on("input", "[data-wl-transfer-search]", function () {
            clearTimeout(searchTimer);
            ++sourceSequence;
            searchTimer = setTimeout(function () { sourceRows(false); }, 250);
        });
        window.EMSDelegate.on("keydown", "[data-wl-transfer-search]", function (event) {
            if (event.key === "Enter") event.preventDefault(); // forma submit olunmasın
        });
        window.EMSDelegate.on("click", "[data-wl-transfer-more]", function () { sourceRows(true); });
        window.EMSDelegate.on("click", "[data-wl-transfer-row]", function (event, item) {
            api.select(item);
        });
        window.EMSDelegate.on("click", "[data-wl-transfer-submit]", function (event, button) {
            var box = button.closest("[data-wl-transfer]");
            if (!box || button.disabled) return;
            var status = box.querySelector("[data-wl-transfer-status]");
            var payload = api.payload(box.dataset.rowId, box.dataset.taskId,
                box.querySelector("[data-wl-transfer-chair]").value,
                box.querySelector("[data-wl-transfer-note]").value);
            if (!payload.destination_chair_id || !payload.amend_note) {
                status.textContent = gettext("Hədəf kafedranı və köçürmə səbəbini yazın.");
                return;
            }
            button.disabled = true;
            status.textContent = gettext("Köçürülür…");
            window.EMSCore.fetchJSON(box.dataset.url, { method: "POST", data: payload }).then(function (result) {
                status.textContent = gettext("Yük sətri köçürüldü.");
                window.location.assign(result.edit_url);
            }).catch(function (err) {
                button.disabled = false;
                status.textContent = window.EMSWorkloadDist.messageFor(err && err.payload);
            });
        });
    }
    if (window.EMSReady) window.EMSReady.once("workload-row-transfer", bind);
})(window);
