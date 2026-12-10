/*
 * «Yük bölgüsü» — «İntensiv kurs» dialoqu (sahib 2026-10-25).
 *
 * Bir addımda: tapşırıq sətri + müəllim bölgüsü + qrupsuz jurnal + tələbə qeydiyyatı (server:
 * `apps/workload/services/intensive.py`). Seçicilər server-backed `EMSSearchableSelect`-dir; fənn və ya
 * tələbə dəyişəndə `intensive_preview` hər tələbənin vəziyyətini göstərir (yazılacaq / adi jurnalda
 * aktivdir / yazıla bilməz). Kafedra «Yük bölgüsü»nün süzgəcindən oxunur (`[data-wl-chair]`).
 *
 * Sahib 2026-12-06: fənn seçiləndə onun ADİ (rəsmi) saatı göstərilir və «Fənnin adi saatı» sütununa yazılır
 * (`intensive_norm`); saat cədvəli canlı hesablanır: passiv = adi − intensivdə (mühazirə/seminar ayrıca). Müəllim
 * intensivi jurnalda bitirəndə qalan saat «Passiv» kimi avtomatik dolur (server: `registrar.passive_autofill`).
 *
 * Sahib 2026-12-10: ayrıca «Laboratoriya» sətri (`lab_hours` / `official_lab_hours`; cəmlər üç sətrin cəmidir) və
 * «Seminarın növü» (Seminar / Praktiki məşğələ, radio `seminar_is_practical`) — seçim YALNIZ adı dəyişir: cədvəlin
 * «Seminar» sətri «Praktiki məşğələ» oxunur; fənnin cari sətri/jurnalı artıq praktikidirsə `intensive_norm` onu
 * əvvəlcədən seçir (`hours.practical`).
 *
 * AJAX-safe: `EMSDelegate.on` (bir dəfə) + DOM hər çağırışda yenidən axtarılır; əsas modul
 * (`window.EMSWorkloadDist`) null-safe oxunur.
 */
(function (window, document) {
    "use strict";

    var gettext = window.gettext || function (value) { return value; };
    var PICKERS = null;

    function modalEl() {
        return document.querySelector("[data-wli-modal]");
    }

    function chairId() {
        var select = document.querySelector("[data-wl-chair]");
        return select ? select.value : "";
    }

    function esc(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function fmt(template, params) {
        return String(template || "").replace(/%\((\w+)\)s/g, function (match, key) {
            return params && params[key] != null ? String(params[key]) : match;
        });
    }

    function num(input) {
        var value = parseInt(input && input.value, 10);
        return isNaN(value) || value < 0 ? 0 : value;
    }

    function isPractical(el) {
        var choice = el && el.querySelector("[data-wli-practical]:checked");
        return !!choice && choice.value === "1";
    }

    /** «Seminar» ↔ «Praktiki məşğələ» — yalnız cədvəldəki ad (sahə adı `seminar_hours` dəyişmir). */
    function seminarLabel(el, data) {
        var label = isPractical(el) ? data.practical : data.seminar;
        el.querySelectorAll("[data-wli-seminar-label]").forEach(function (node) {
            if (label) node.textContent = label;
        });
        return label;
    }

    function setPractical(el, on) {
        var choice = el && el.querySelector('[data-wli-practical][value="' + (on ? "1" : "0") + '"]');
        if (choice) choice.checked = true;
    }

    /* ── Saat cədvəli: adi − intensivdə = passiv (növ üzrə) ─────────────────── */
    function recalc() {
        var el = modalEl();
        if (!el) return;
        var summary = el.querySelector("[data-wli-summary]");
        var seminarName = seminarLabel(el, summary ? summary.dataset : {});
        var sums = { official: 0, plan: 0, passive: 0 };
        var over = [];
        el.querySelectorAll("[data-wli-kind]").forEach(function (row) {
            var official = num(row.querySelector("[data-wli-official]"));
            var plan = num(row.querySelector("[data-wli-plan]"));
            var passive = Math.max(0, official - plan);
            var isOver = official > 0 && plan > official;
            row.classList.toggle("is-over", isOver);
            if (isOver) over.push(row.dataset.wliKind);
            var cell = row.querySelector("[data-wli-passive]");
            if (cell) cell.textContent = String(passive);
            sums.official += official;
            sums.plan += plan;
            sums.passive += passive;
        });
        Object.keys(sums).forEach(function (key) {
            var node = el.querySelector('[data-wli-sum="' + key + '"]');
            if (node) node.textContent = String(sums[key]);
        });
        if (!summary) return;
        var data = summary.dataset;
        var text;
        if (over.length) {
            text = over.map(function (kind) {
                return fmt(data.over, { kind: (kind === "seminar" ? seminarName : data[kind]) || kind });
            }).join(" ");
        } else if (!sums.official) {
            text = data.empty;
        } else if (!sums.passive) {
            text = data.none;
        } else {
            text = fmt(data.template, { teacher: sums.plan, passive: sums.passive });
        }
        summary.textContent = text || "";
        summary.classList.toggle("is-over", over.length > 0);
    }

    /* ── Fənnin adi saatı (intensive_norm) ───────────────────────────────── */
    var normSeq = 0;

    function setNorm(state, hours) {
        var node = document.querySelector("[data-wli-norm]");
        if (!node) return;
        var data = node.dataset;
        var text = data.empty;
        if (state === "loading") text = data.loading;
        else if (state === "missing") text = data.missing;
        else if (state === "found") {
            text = fmt(data.template, hours);
            if (hours.lab) text += " " + fmt(data.lab, hours);
        }
        node.textContent = text || "";
        node.classList.toggle("is-found", state === "found");
        node.classList.toggle("is-missing", state === "missing");
    }

    function fillOfficial(hours) {
        var el = modalEl();
        if (!el) return;
        ["lecture", "seminar", "lab"].forEach(function (kind) {
            var input = el.querySelector('[data-wli-kind="' + kind + '"] [data-wli-official]');
            if (input) input.value = String(hours[kind] || 0);
        });
        recalc();
    }

    function loadNorm() {
        var p = pickers();
        var seq = ++normSeq;
        if (!p || !p.subject.value()) {
            setNorm("empty");
            return;
        }
        setNorm("loading");
        post("intensive_norm")
            .then(function (payload) {
                if (seq !== normSeq) return;
                var hours = (payload && payload.hours) || {};
                setPractical(modalEl(), !!hours.practical);
                recalc();
                if (hours.total) {
                    setNorm("found", hours);
                    fillOfficial(hours);
                } else {
                    setNorm("missing");
                }
            })
            .catch(function () { if (seq === normSeq) setNorm("missing"); });
    }

    function showError(text) {
        var node = document.querySelector("[data-wli-error]");
        if (!node) return;
        node.textContent = text || "";
        node.hidden = !text;
    }

    function messageFor(err) {
        var el = modalEl();
        var payload = err && err.payload;
        return (payload && (payload.message || payload.error)) || (el && el.dataset.textError) || gettext("Əməliyyat alınmadı.");
    }

    function lookupUrl(kind) {
        var el = modalEl();
        return (el ? el.dataset.lookupUrl : "") + "?kind=" + encodeURIComponent(kind);
    }

    function buildPickers() {
        var el = modalEl();
        if (!el || !window.EMSSearchableSelect) return null;
        var SS = window.EMSSearchableSelect;
        var common = { dependParam: "chair", getDependValue: chairId, skeleton: true };
        var pickers = {
            subject: SS.create(el.querySelector(".js-wli-subject"), Object.assign({ url: lookupUrl("subjects") }, common)),
            teacher: SS.create(el.querySelector(".js-wli-teacher"), Object.assign({ url: lookupUrl("teachers") }, common)),
            students: SS.create(
                el.querySelector(".js-wli-students"),
                Object.assign({ url: lookupUrl("students"), multi: true }, common)
            ),
        };
        if (!pickers.subject || !pickers.teacher || !pickers.students) return null;
        pickers.subject.on("change", preview);
        pickers.subject.on("change", loadNorm);
        pickers.students.on("change", preview);
        return pickers;
    }

    function pickers() {
        var el = modalEl();
        if (!PICKERS || !el || !el.contains(PICKERS.subject.el)) PICKERS = buildPickers();
        return PICKERS;
    }

    function formData(action) {
        var form = document.querySelector("[data-wli-form]");
        var data = new FormData(form || undefined);
        var p = pickers();
        data.append("action", action);
        data.append("chair", chairId());
        if (p) {
            data.append("subject", p.subject.value());
            data.append("teacher", p.teacher.value());
            p.students.values().forEach(function (id) { data.append("students", id); });
        }
        return data;
    }

    function post(action) {
        var el = modalEl();
        return window.EMSCore.fetchJSON(el.dataset.actionUrl, { method: "POST", body: formData(action) });
    }

    function renderStudents(items) {
        var host = document.querySelector("[data-wli-students]");
        var el = modalEl();
        if (!host || !el) return;
        host.innerHTML = (items || [])
            .map(function (item) {
                var text = item.status === "ok"
                    ? el.dataset.textOk + (item.retake ? " — " + el.dataset.textRetake : "")
                    : item.message;
                return '<li class="wli__student wli__student--' + esc(item.status) + '"><b>' + esc(item.name) + "</b>" +
                    (item.group ? " · " + esc(item.group) : "") + '<span class="wli__student-note">' + esc(text) + "</span></li>";
            })
            .join("");
    }

    function preview() {
        var p = pickers();
        showError("");
        if (!p || !p.subject.value() || !p.students.values().length) {
            renderStudents([]);
            return;
        }
        post("intensive_preview")
            .then(function (payload) { renderStudents(payload.students); })
            .catch(function (err) { showError(messageFor(err)); });
    }

    function reset() {
        var form = document.querySelector("[data-wli-form]");
        if (form) form.reset();
        var p = pickers();
        if (p) {
            p.subject.reset();
            p.teacher.reset();
            p.students.reset();
        }
        renderStudents([]);
        showError("");
        normSeq += 1;
        setNorm("empty");
        recalc();
    }

    function open() {
        var el = modalEl();
        if (!el || !window.bootstrap || !window.bootstrap.Modal) return;
        if (!chairId()) {
            window.alert(gettext("Əvvəlcə kafedranı seçin."));
            return;
        }
        reset();
        window.bootstrap.Modal.getOrCreateInstance(el).show();
    }

    function submit(button) {
        var el = modalEl();
        showError("");
        button.disabled = true;
        post("intensive_create")
            .then(function () {
                window.bootstrap.Modal.getOrCreateInstance(el).hide();
                if (window.EMSToast && typeof window.EMSToast.show === "function") {
                    window.EMSToast.show(el.dataset.textDone, "success");
                }
                if (window.EMSWorkloadDist) window.EMSWorkloadDist.loadRows();
            })
            .catch(function (err) { showError(messageFor(err)); })
            .then(function () { button.disabled = false; });
    }

    function cancel(button) {
        var el = modalEl();
        if (!el) return;
        var question = gettext("İntensiv kurs ləğv edilsin? (yalnız jurnalda dərs yoxdursa mümkündür)");
        if (window.EMSConfirm && typeof window.EMSConfirm.open === "function") {
            window.EMSConfirm.open({ body: question, danger: true }).then(function (ok) {
                if (ok) sendCancel(el, button);
            });
        }
    }

    function sendCancel(el, button) {
        var data = new FormData();
        data.append("action", "intensive_cancel");
        data.append("row", button.dataset.rowId || "");
        window.EMSCore.fetchJSON(el.dataset.actionUrl, { method: "POST", body: data })
            .then(function () { if (window.EMSWorkloadDist) window.EMSWorkloadDist.loadRows(); })
            .catch(function (err) { window.alert(messageFor(err)); });
    }

    function bind() {
        var EMSDelegate = window.EMSDelegate;
        if (!EMSDelegate || bind.done) return;
        bind.done = true;
        EMSDelegate.on("click", "[data-wl-open-intensive]", function () { open(); });
        EMSDelegate.on("click", "[data-wli-submit]", function (event, button) { submit(button); });
        EMSDelegate.on("click", "[data-wl-intensive-cancel]", function (event, button) { cancel(button); });
        EMSDelegate.on("input", "[data-wli-official], [data-wli-plan]", function () { recalc(); });
        EMSDelegate.on("change", "[data-wli-practical]", function () { recalc(); });
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    } else {
        document.addEventListener("DOMContentLoaded", bind);
    }
})(window, document);
