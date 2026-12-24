/* «Yenidən imtahan cəhdi» (2026-12-23, sahib) — tələbə seçimi və «Şansı ver» pəncərəsi.
 *
 *   · süzgəclər `ems_ui/filter_bar.js`-dədir (avto); bu fayl yalnız siyahını və pəncərəni idarə edir;
 *   · seçim yaddaşda jurnal + imtahan növü üzrə saxlanılır — axtarış / «Nəticə» süzgəci dəyişəndə işarələr itmir;
 *   · 25% verilə bilməyən tələbə pəncərədə səbəbi ilə görünür və göndərilmir; server hər qaydanı yenidən yoxlayır;
 *   · ön-doldurma (`chance_student`, `chance_focus=grant`): tələbə işarəli gəlir, pəncərə bir dəfə açılır.
 *
 * CSP: inline yoxdur; mətnlər `[data-exch-dialog]` data-atributlarında, siyahılar `#exch-config` JSON-undadır.
 * Profil SPA-sı bölmə dəyişəndə skripti yenidən icra edir — ikiqat qoşulmanı `__exchInit` önləyir.
 */
(function (window, document) {
    "use strict";

    if (window.__exchInit || !window.EMSDelegate) {
        return;
    }
    window.__exchInit = true;

    var on = window.EMSDelegate.on;
    var picked = { key: "", people: Object.create(null) };
    var awaitingPrefill = true;

    function one(selector, root) {
        return (root || document).querySelector(selector);
    }

    function all(selector, root) {
        return Array.prototype.slice.call((root || document).querySelectorAll(selector));
    }

    function show(el, visible) {
        if (el) {
            el.hidden = !visible;
        }
    }

    function config() {
        var el = document.getElementById("exch-config");
        try {
            return el ? JSON.parse(el.textContent) : {};
        } catch (err) {
            return {};
        }
    }

    function text(key) {
        var el = one("[data-exch-dialog]");
        return el ? el.getAttribute("data-" + key) || "" : "";
    }

    /* ── Seçim ─────────────────────────────────────────────────────────────── */

    function people() {
        return Object.keys(picked.people).map(function (id) {
            return picked.people[id];
        });
    }

    function remember(box) {
        if (!box.checked) {
            delete picked.people[box.value];
            return;
        }
        picked.people[box.value] = {
            id: box.value,
            name: box.getAttribute("data-name") || "",
            username: box.getAttribute("data-username") || "",
            block: box.getAttribute("data-block") || "",
            permitted: box.hasAttribute("data-permitted"),
            exams: (box.getAttribute("data-exams") || "").split(",").filter(Boolean),
        };
    }

    function paint() {
        var boxes = all("[data-exch-student]");
        var checked = 0;
        boxes.forEach(function (box) {
            box.checked = !!picked.people[box.value];
            checked += box.checked ? 1 : 0;
            box.closest("tr").classList.toggle("is-picked", box.checked);
        });
        all("[data-exch-all]").forEach(function (head) {
            head.checked = boxes.length > 0 && checked === boxes.length;
            head.indeterminate = checked > 0 && checked < boxes.length;
        });
        var count = people().length;
        var label = one("[data-exch-count]");
        if (label) {
            label.textContent = String(count);
        }
        show(one("[data-exch-clear]"), count > 0);
        all("[data-exch-open]").forEach(function (open) {
            open.disabled = count === 0;
        });
    }

    on("change", "[data-exch-student]", function (event, box) {
        remember(box);
        paint();
    });

    on("change", "[data-exch-all]", function (event, head) {
        all("[data-exch-student]").forEach(function (box) {
            box.checked = head.checked;
            remember(box);
        });
        paint();
    });

    on("click", "[data-exch-clear]", function () {
        picked.people = Object.create(null);
        paint();
    });

    /* ── Pəncərə ───────────────────────────────────────────────────────────── */

    function form() {
        return one("form[data-exch-grant]");
    }

    function error(message) {
        var el = one("[data-ems-form-error]", form());
        if (el) {
            el.textContent = message || "";
            show(el, !!message);
        }
    }

    function fill(select, items, placeholder, value) {
        select.textContent = "";
        [{ value: "", label: placeholder }].concat(items).forEach(function (item) {
            var option = document.createElement("option");
            option.value = String(item.value);
            option.textContent = item.label;
            select.appendChild(option);
        });
        var wanted = items.some(function (item) { return String(item.value) === String(value); }) ? value : "";
        select.value = wanted === "" && items.length === 1 ? String(items[0].value) : String(wanted);
        if (window.EMSBootstrapSelect) {
            window.EMSBootstrapSelect.refresh(select);
        }
    }

    function reason() {
        var value = one("[data-exch-reason]").value;
        return (config().reasons || []).filter(function (item) { return item.value === value; })[0] || null;
    }

    /* «İmtahan sonra yaradılacaq» — indi yalnız 25% icazəsi verilir (sahib 2026-12-23). */
    function isLater(examId) {
        var later = config().later_exam;
        return !!later && String(later.id) === String(examId);
    }

    function blockOf(person, info, examId) {
        if (!info || !info.is_retake) {
            return "";
        }
        if (isLater(examId)) {
            return person.block || (person.permitted ? text("msg-permitted") : "");
        }
        return person.block || (examId && person.exams.indexOf(examId) !== -1 ? text("msg-already") : "");
    }

    function allowed(info, examId) {
        return people().filter(function (person) { return !blockOf(person, info, examId); });
    }

    function syncExams(info, preferred) {
        var data = config();
        var exams = (data.exams || []).slice();
        if (data.paper_exam && info && info.is_retake) {
            exams.push(data.paper_exam);
        }
        var select = one("[data-exch-exam]");
        var wanted = preferred || select.value;
        if (data.later_exam && info && info.is_retake) {
            exams.unshift(data.later_exam);
            // Konkret imtahandan gəlinibsə (nəticələr səhifəsi) o qalır; yoxsa defolt «yalnız icazə».
            wanted = preferred || (exams.some(function (exam) {
                return String(exam.id) === String(data.exam_id);
            }) ? data.exam_id : data.later_exam.id);
        }
        fill(select, exams.map(function (exam) {
            return { value: exam.id, label: exam.title + (exam.date ? " · " + exam.date : "") };
        }), exams.length ? "—" : text("msg-no-exam"), wanted);
    }

    function syncNames(info) {
        var examId = one("[data-exch-exam]").value;
        var list = one("[data-exch-names]");
        var everyone = people();
        list.textContent = "";
        everyone.forEach(function (person) {
            var why = blockOf(person, info, examId);
            var item = document.createElement("li");
            item.className = "exch-names__item" + (why ? " is-blocked" : "");
            var name = document.createElement("span");
            name.className = "exch-names__name";
            name.textContent = person.name || person.username;
            item.appendChild(name);
            if (why) {
                var note = document.createElement("span");
                note.className = "exch-names__why";
                note.textContent = why;
                item.appendChild(note);
            }
            list.appendChild(item);
        });
        one("[data-exch-total]").textContent = String(everyone.length);
        var ready = allowed(info, examId).length;
        var warning = one("[data-exch-some]");
        warning.textContent = ready === 0 ? text("msg-nobody")
            : text("msg-some").replace("__N__", String(everyone.length)).replace("__K__", String(ready));
        show(warning, ready < everyone.length);
        one("button[type=submit]", form()).disabled = ready === 0;
        var later = !!(info && info.is_retake) && isLater(examId);
        show(one("[data-exch-later]"), later);
        show(one("[data-exch-effect]"), !later);
        // Ödəniş çeki bir nəfərindir — yalnız tək tələbədə.
        show(one("[data-exch-receipt-wrap]"), !!(info && info.is_retake) && everyone.length === 1);
    }

    function sync(preferredExam) {
        var info = reason();
        syncExams(info, preferredExam);
        show(one("[data-exch-ref]"), !!(info && info.needs_reference));
        show(one("[data-exch-note-wrap]"), !!(info && info.needs_note));
        show(one("[data-exch-extra-wrap]"), !!(info && !info.is_retake));
        one("[data-exch-note-label]").textContent = text(info && info.free_text ? "label-free-text" : "label-note");
        syncNames(info);
        error("");
    }

    function openDialog(preset) {
        var target = form();
        if (!target || !people().length) {
            return;
        }
        var data = config();
        target.reset();
        fill(one("[data-exch-reason]"), data.reasons || [], "—", preset || data.reason || "");
        sync(data.exam_id || "");
        window.EMSOverlay.open(document.getElementById("exchDialog"));
    }

    on("click", "[data-exch-open]", function (event, button) {
        openDialog(button.getAttribute("data-exch-open"));
    });
    on("change", "[data-exch-reason]", function () { sync(""); });
    on("change", "[data-exch-exam]", function () {
        syncNames(reason());
        error("");
    });

    /* Erkən yoxlama — boş mətn = keçdi. */
    function validate(target) {
        var info = reason();
        if (!info) {
            return text("msg-reason");
        }
        if (!one("[data-exch-exam]").value) {
            return text("msg-exam");
        }
        var minimum = Number(config().note_min || 10);
        if (info.needs_note && target.elements.note.value.trim().length < minimum) {
            return text(info.free_text ? "msg-free-text" : "msg-note").replace("__N__", String(minimum));
        }
        if (info.needs_reference && text("waived") !== "1") {
            if (!target.elements.reference_number.value.trim() || !target.elements.reference_date.value) {
                return text("msg-reference");
            }
        }
        return allowed(info, one("[data-exch-exam]").value).length ? "" : text("msg-nobody");
    }

    function payload(target) {
        var info = reason();
        var data = new window.FormData(target);
        data.set("offering", one("[data-exch-roster]").getAttribute("data-offering"));
        allowed(info, one("[data-exch-exam]").value).forEach(function (person) {
            data.append("student_ids", person.id);
        });
        // Gizli sahədə qalmış əvvəlki yazı göndərilmir.
        if (!info.needs_note) { data.delete("note"); }
        if (!info.needs_reference) {
            data.delete("reference_number");
            data.delete("reference_date");
        }
        if (info.is_retake) { data.delete("extra_attempts"); }
        if (!info.is_retake || people().length !== 1) { data.delete("payment_receipt"); }
        return data;
    }

    /* Uğurdan sonra bölmə eyni süzgəclə təzələnir; ön-doldurma parametrləri ünvandan çıxır. */
    function reload() {
        var url = new window.URL(window.location.href);
        ["chance_student", "chance_exam", "chance_focus"].forEach(function (name) {
            url.searchParams.delete(name);
        });
        all('form[data-section="exam-chance"] [data-ems-filter]').forEach(function (field) {
            if (field.name) {
                url.searchParams.set(field.name, field.value || "");
            }
        });
        load(url.pathname + url.search);
    }

    function load(url) {
        if (typeof window.EMSProfileLoadSection === "function") {
            window.EMSProfileLoadSection("exam-chance", url);
        } else {
            window.location.assign(url);
        }
    }

    on("submit", "form[data-exch-grant]", function (event, target) {
        event.preventDefault();
        if (target.getAttribute("data-pending") === "1") {
            return;
        }
        var problem = validate(target);
        error(problem);
        if (problem) {
            return;
        }
        var submit = one("button[type=submit]", target);
        target.setAttribute("data-pending", "1");
        submit.disabled = true;
        window.EMSCore.fetchJSON(target.getAttribute("action"), { method: "POST", body: payload(target) }).then(function (result) {
            picked.people = Object.create(null);
            paint();
            window.EMSOverlay.close(document.getElementById("exchDialog"));
            if (window.EMSToast && result && result.message) {
                window.EMSToast.show(result.message, "success");
            }
            reload();
        }).catch(function (err) {
            error((err && err.payload && err.payload.error) || text("msg-load"));
            submit.disabled = false;
        }).then(function () {
            target.removeAttribute("data-pending");
        });
    });

    /* ── Keçidlər ──────────────────────────────────────────────────────────── */

    /* «Son verilən cəhd hüquqları» sətri → həmin tələbə seçilir, pəncərə açılır. Sənəd linki öz işini görür. */
    on("click", "tr[data-exch-prefill]", function (event, row) {
        var link = event.target.closest ? event.target.closest("a") : null;
        if (link && !link.classList.contains("exch-prefill")) {
            return;
        }
        event.preventDefault();
        awaitingPrefill = true;
        load(row.getAttribute("data-exch-prefill"));
    });

    /* Axtarışda başqa qrupda tapılmış tələbə → həmin qrup açılır, tələbə işarəli gəlir. */
    on("click", "a[data-exch-nav]", function (event, link) {
        if (event.ctrlKey || event.metaKey || event.shiftKey) {
            return;
        }
        event.preventDefault();
        awaitingPrefill = true;
        load(link.getAttribute("href"));
    });

    window.EMSReady(function () {
        var roster = one("[data-exch-roster]");
        if (!roster) {
            awaitingPrefill = true;
            return;
        }
        var key = roster.getAttribute("data-offering") + "|" + roster.getAttribute("data-assessment");
        if (picked.key !== key) {
            picked = { key: key, people: Object.create(null) };
        }
        var preset = awaitingPrefill
            ? all("[data-exch-student]").filter(function (box) { return box.defaultChecked; }) : [];
        awaitingPrefill = false;
        if (preset.length) {
            picked.people = Object.create(null);
            preset.forEach(function (box) {
                box.checked = true;
                remember(box);
            });
        }
        paint();
        if (preset.length && roster.hasAttribute("data-exch-focus")) {
            openDialog();
        }
    });
})(window, document);
