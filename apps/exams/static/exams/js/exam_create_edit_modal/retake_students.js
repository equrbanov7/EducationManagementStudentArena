/* «Təkrar imtahan (25%)» (sahib 2026-12-22): fənn seçiləndə o fəndən kəsilən tələbələrin siyahısı.

   Forma `ew-is-retake` sinfi alır (exam_wizard.css): qrup / fərdi tələbə / hamıya açıq / cəhd sayı blokları gizlənir,
   tələbə bloku görünür. Seçim `retake_students` adlı sahələrlə göndərilir; başqa kateqoriyada sahələr söndürülür.
   Seçilə bilməyən tələbə də görünür (səbəbi ilə). Server hər şeyi yenidən yoxlayır (services/retake_exam.py). */
(function (ns, document) {
    "use strict";

    var CATEGORY = "retake_25";
    var FIELD = "retake_students";

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text) {
            node.textContent = text;
        }
        return node;
    }

    function isRetake(form) {
        var category = form.querySelector('[name="exam_type_extended"]');
        return Boolean(category && category.value === CATEGORY);
    }

    function selectedCount(form) {
        return form.querySelectorAll(
            'input[type="hidden"][name="' + FIELD + '"]:not(:disabled), input[type="checkbox"][name="' + FIELD + '"]:checked:not(:disabled)'
        ).length;
    }

    function matcher(query) {
        var q = String(query || "").trim();
        if (window.EMSSearch) {
            return window.EMSSearch.matcher(q);
        }
        var low = q.toLowerCase();
        return function (text) {
            return !low || String(text).toLowerCase().indexOf(low) !== -1;
        };
    }

    function init(form) {
        var block = form.querySelector("[data-ew-retake-block]");
        var category = form.querySelector('[name="exam_type_extended"]');
        var subject = form.querySelector("[data-exam-subject-native]");
        if (!block || !category || block.getAttribute("data-rt-bound") === "1") {
            return;
        }
        block.setAttribute("data-rt-bound", "1");

        var list = block.querySelector("[data-rt-list]");
        var state = block.querySelector("[data-rt-state]");
        var retry = block.querySelector("[data-rt-retry]");
        var search = block.querySelector("[data-rt-search]");
        var all = block.querySelector("[data-rt-all]");
        var allWrap = block.querySelector("[data-rt-all-wrap]");
        var initial = block.querySelector("[data-rt-initial]");
        var selectedEl = block.querySelector("[data-rt-selected]");
        var totalEl = block.querySelector("[data-rt-total]");
        // Server xətasından sonra seçim itməsin: siyahı yüklənəndə bu id-lər işarələnir.
        var keep = Array.prototype.map.call(initial.querySelectorAll("input"), function (input) {
            return input.value;
        });
        var loadedSubject = null;
        var token = 0;

        function text(name) {
            return block.getAttribute("data-text-" + name) || "";
        }

        function setState(message, canRetry) {
            state.textContent = message || "";
            state.hidden = !message;
            retry.hidden = !canRetry;
        }

        function boxes(visibleOnly) {
            return Array.prototype.filter.call(list.querySelectorAll('input[type="checkbox"]'), function (box) {
                return !box.hasAttribute("data-rt-fixed") && !(visibleOnly && box.closest(".ew-rt-row").hidden);
            });
        }

        function syncCount() {
            var visible = boxes(true);
            var on = visible.filter(function (box) { return box.checked; }).length;
            selectedEl.textContent = String(selectedCount(form));
            totalEl.textContent = String(list.querySelectorAll(".ew-rt-row").length);
            allWrap.hidden = !visible.length;
            all.checked = visible.length > 0 && on === visible.length;
            all.indeterminate = on > 0 && on < visible.length;
        }

        function clearError() {
            var transient = block.querySelector(".field-error[data-ew-transient]");
            if (transient && selectedCount(form)) {
                transient.parentNode.removeChild(transient);
                block.classList.remove("is-invalid");
            }
        }

        function score(label, value) {
            return value === "" ? null : el("span", "ew-rt-score", label + ": " + value);
        }

        function buildRow(item) {
            var row = el("label", "ew-rt-row" + (item.block ? " is-blocked" : ""));
            row.setAttribute("data-search", [item.name, item.username, item.group].join(" "));
            var box = el("input", "create-exam-item-checkbox");
            box.type = "checkbox";
            box.value = String(item.id);
            if (item.block || item.locked) {
                box.disabled = true;
                box.setAttribute("data-rt-fixed", "");
            } else {
                box.name = FIELD;
                box.checked = item.selected || keep.indexOf(String(item.id)) !== -1;
            }
            row.appendChild(box);
            if (item.locked) {
                // Söndürülmüş xana göndərilmir — imtahana başlamış tələbə gizli sahə ilə siyahıda qalır.
                box.checked = true;
                var hidden = el("input");
                hidden.type = "hidden";
                hidden.name = FIELD;
                hidden.value = String(item.id);
                row.appendChild(hidden);
            }
            var main = el("span", "ew-rt-main");
            main.appendChild(el("span", "ew-rt-name", item.name));
            var meta = [item.group, item.period, item.subject_code].filter(Boolean).join(" · ");
            if (meta) {
                main.appendChild(el("span", "ew-rt-meta", meta));
            }
            var why = item.block || (item.locked ? text("locked") : "");
            if (why) {
                main.appendChild(el("span", "ew-rt-why", why));
            }
            row.appendChild(main);
            var side = el("span", "ew-rt-side");
            if (item.reason) {
                side.appendChild(el("span", "ew-rt-reason", item.reason));
            }
            [score(text("main"), item.main_score), score(text("retake"), item.retake_score)].forEach(function (node) {
                if (node) {
                    side.appendChild(node);
                }
            });
            row.appendChild(side);
            return row;
        }

        function applySearch() {
            var match = matcher(search.value);
            var shown = 0;
            list.querySelectorAll(".ew-rt-row").forEach(function (row) {
                row.hidden = !match(row.getAttribute("data-search") || "");
                shown += row.hidden ? 0 : 1;
            });
            if (list.children.length) {
                setState(shown ? "" : text("no-match"), false);
            }
            syncCount();
        }

        function render(students) {
            var fragment = document.createDocumentFragment();
            students.forEach(function (item) {
                fragment.appendChild(buildRow(item));
            });
            list.innerHTML = "";
            initial.innerHTML = "";
            list.appendChild(fragment);
            keep = [];
            setState(students.length ? "" : text("empty"), false);
            applySearch();
        }

        function load() {
            var subjectId = subject ? subject.value : "";
            token += 1;
            var current = token;
            list.innerHTML = "";
            if (!subjectId) {
                loadedSubject = null;
                setState(text("no-subject"), false);
                syncCount();
                return;
            }
            loadedSubject = subjectId;
            setState(text("loading"), false);
            syncCount();
            var url = block.getAttribute("data-url") + "?subject=" + encodeURIComponent(subjectId);
            var slug = block.getAttribute("data-exam");
            if (slug) {
                url += "&exam=" + encodeURIComponent(slug);
            }
            fetch(url, { headers: { "X-Requested-With": "XMLHttpRequest" }, credentials: "same-origin" })
                .then(function (response) {
                    if (!response.ok) {
                        throw new Error(String(response.status));
                    }
                    return response.json();
                })
                .then(function (data) {
                    if (current === token) {
                        render(data.students || []);
                    }
                })
                .catch(function () {
                    if (current === token) {
                        loadedSubject = null;
                        setState(text("error"), true);
                    }
                });
        }

        function sync() {
            var on = isRetake(form);
            form.classList.toggle("ew-is-retake", on);
            initial.querySelectorAll("input").forEach(function (input) { input.disabled = !on; });
            list.querySelectorAll("input:not([data-rt-fixed])").forEach(function (input) { input.disabled = !on; });
            if (!on) {
                return;
            }
            var isPublic = form.querySelector('[name="is_public"]');
            if (isPublic && isPublic.checked) {
                isPublic.checked = false;
                isPublic.dispatchEvent(new Event("change", { bubbles: true }));
            }
            if (!subject || !subject.value || subject.value !== loadedSubject) {
                load();
            } else {
                syncCount();
            }
        }

        if (subject) {
            subject.addEventListener("change", function () {
                if (subject.value !== loadedSubject) {
                    // Başqa fənnin tələbələri yeni fənlə göndərilməsin.
                    keep = [];
                    initial.innerHTML = "";
                    list.innerHTML = "";
                    loadedSubject = null;
                }
                sync();
            });
        }
        category.addEventListener("change", sync);
        search.addEventListener("input", applySearch);
        retry.addEventListener("click", load);
        list.addEventListener("change", function () {
            syncCount();
            clearError();
        });
        all.addEventListener("change", function () {
            var on = all.checked;
            boxes(true).forEach(function (box) { box.checked = on; });
            syncCount();
            clearError();
        });
        sync();
    }

    ns.retakeStudents = { init: init, isRetake: isRetake, selectedCount: selectedCount };
})(window.EMSExamCreateEditModal = window.EMSExamCreateEditModal || {}, document);
