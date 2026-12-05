/* =========================================================================
   Sorğu qurucusu — «Nəticələri görə bilənlər» seçicisi (sahib 2026-12-05, ikinci versiya).

   İmtahan yaradarkən «Giriş» seçicisinin EYNİ məntiqi
   (exams/js/exam_create_edit_modal/searchable_select.js):
   * Solda şöbələr: axtarış (builder.js `data-svb-filter`), checkbox; seçilənlər YUXARIYA keçir,
     götürüləndə öz yerinə (`data-order`) qayıdır; «Seçilib: N».
   * Sağda nəticəni görəcək şəxslər (`data-url`, 10-luq səhifə + aşağı sürüşdürdükcə növbəti 10):
     - fərdi seçilənlər yuxarıda (işarəli);
     - seçilmiş şöbələrin üzvləri (`member`) yaşıl və işarəli — işarəni götürmək = istisna (qırmızı, üstündən xətt);
     - qısa / boş axtarışda yalnız üzvlər, ≥ 2 hərfdə bütün əməkdaş / müəllimlər.
   * Gizli `viewer_users` / `viewer_excluded` sahələri hər dəyişiklikdə yenidən yazılır; «Görəcək: N» serverdən
     (`?count=1`) hesablanır. Qapı serverdədir (survey_access) — burada yalnız UI.

   AJAX-SAFE: EMSReady (idempotent — `_svbvBound`), null-safe. Mətnlər data-atributlardadır.
   ========================================================================= */
(function (window, document) {
    "use strict";

    var PAGE_SIZE = 10;

    function esc(value) {
        return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    }

    function readInputs(box) {
        var map = Object.create(null);
        if (!box) {
            return map;
        }
        Array.prototype.forEach.call(box.querySelectorAll("input[type='hidden']"), function (input) {
            map[String(input.value)] = input.getAttribute("data-text") || String(input.value);
        });
        return map;
    }

    function writeInputs(box, name, map) {
        if (!box) {
            return;
        }
        while (box.firstChild) {
            box.removeChild(box.firstChild);
        }
        Object.keys(map).forEach(function (id) {
            var input = document.createElement("input");
            input.type = "hidden";
            input.name = name;
            input.value = id;
            input.setAttribute("data-text", map[id]);
            box.appendChild(input);
        });
    }

    function setup(root) {
        if (!root || root._svbvBound) {
            return;
        }
        var unitsSelected = root.querySelector("[data-svbv-units-selected]");
        var unitsRest = root.querySelector("[data-svbv-units-rest]");
        var unitsCount = root.querySelector("[data-svbv-units-count]");
        var peopleList = root.querySelector("[data-svbv-people]");
        var selectedWrap = root.querySelector("[data-svbv-people-selected]");
        var resultsWrap = root.querySelector("[data-svbv-people-rest]");
        var searchInput = root.querySelector("[data-svbv-people-q]");
        var willSee = root.querySelector("[data-svbv-will-see]");
        var usersBox = root.querySelector("[data-svbv-users]");
        var excludedBox = root.querySelector("[data-svbv-excluded]");
        var url = root.getAttribute("data-url") || "";
        if (!unitsSelected || !unitsRest || !peopleList || !selectedWrap || !resultsWrap || !url) {
            return;
        }
        root._svbvBound = true;

        var selected = readInputs(usersBox);
        var excluded = readInputs(excludedBox);
        var offset = 0;
        var hasMore = true;
        var loading = false;
        var query = "";
        var minQuery = 0;
        var requestSeq = 0;
        var countSeq = 0;
        var countTimer = null;

        // ── Sol: şöbələr ────────────────────────────────────────────────
        function unitIds() {
            return Array.prototype.map.call(
                root.querySelectorAll("input[name='viewer_units']:checked"),
                function (input) { return input.value; }
            );
        }

        function placeUnit(row) {
            var input = row.querySelector("input[name='viewer_units']");
            if (!input) {
                return;
            }
            row.classList.toggle("is-active", input.checked);
            if (input.checked) {
                unitsSelected.appendChild(row);
                return;
            }
            var order = Number(row.getAttribute("data-order") || 0);
            var rows = unitsRest.querySelectorAll(".svbv-item[data-order]");
            for (var i = 0; i < rows.length; i += 1) {
                if (Number(rows[i].getAttribute("data-order") || 0) > order) {
                    unitsRest.insertBefore(row, rows[i]);
                    return;
                }
            }
            unitsRest.appendChild(row);
        }

        function updateUnitsCount() {
            if (unitsCount) {
                unitsCount.textContent = String(unitIds().length);
            }
        }

        Array.prototype.forEach.call(unitsRest.querySelectorAll(".svbv-item[data-order]"), function (row) {
            var input = row.querySelector("input[name='viewer_units']");
            if (input && input.checked) {
                placeUnit(row);
            }
        });
        updateUnitsCount();

        root.addEventListener("change", function (event) {
            var input = event.target;
            if (!input || input.name !== "viewer_units") {
                return;
            }
            var row = input.closest(".svbv-item");
            if (row) {
                placeUnit(row);
            }
            updateUnitsCount();
            if (!unitIds().length) {
                excluded = Object.create(null); // şöbə qalmayıbsa istisnaların mənası yoxdur
                writeInputs(excludedBox, "viewer_excluded", excluded);
            }
            loadPage(true);
            scheduleCount();
        });

        // ── Sağ: şəxslər ────────────────────────────────────────────────
        function sync() {
            writeInputs(usersBox, "viewer_users", selected);
            writeInputs(excludedBox, "viewer_excluded", excluded);
            scheduleCount();
        }

        function scheduleCount() {
            if (countTimer) {
                window.clearTimeout(countTimer);
            }
            countTimer = window.setTimeout(fetchCount, 250);
        }

        function fetchCount() {
            if (!willSee) {
                return;
            }
            var seq = ++countSeq;
            var target = url + (url.indexOf("?") === -1 ? "?" : "&") + "count=1" +
                "&units=" + encodeURIComponent(unitIds().join(",")) +
                "&users=" + encodeURIComponent(Object.keys(selected).join(",")) +
                "&excluded=" + encodeURIComponent(Object.keys(excluded).join(","));
            fetch(target, { headers: { "X-Requested-With": "XMLHttpRequest" }, credentials: "same-origin" })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (data) {
                    if (data && seq === countSeq && typeof data.will_see === "number") {
                        willSee.textContent = String(data.will_see);
                    }
                })
                .catch(function () { /* say köhnə qalır */ });
        }

        function makeRow(item, mode) {
            var id = String(item.id);
            var row = document.createElement("label");
            row.className = "svbv-item";
            row.setAttribute("data-value", id);
            var checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.className = "svbv-item__check";
            var text = document.createElement("span");
            text.className = "svbv-item__text";
            var name = document.createElement("span");
            name.className = "svbv-item__name";
            name.textContent = item.text;
            text.appendChild(name);
            if (item.unit) {
                var unit = document.createElement("small");
                unit.className = "svbv-item__unit";
                unit.textContent = item.unit;
                text.appendChild(unit);
            }
            row.appendChild(checkbox);
            row.appendChild(text);

            if (mode === "member") {
                checkbox.checked = !excluded[id];
                row.classList.add("is-member");
                row.classList.toggle("is-excluded", Boolean(excluded[id]));
                row.title = root.getAttribute("data-member-title") || "";
                checkbox.addEventListener("change", function () {
                    if (checkbox.checked) {
                        delete excluded[id];
                    } else {
                        excluded[id] = item.text;
                    }
                    row.classList.toggle("is-excluded", !checkbox.checked);
                    sync();
                });
                return row;
            }

            checkbox.checked = mode === "selected";
            if (mode === "selected") {
                row.classList.add("is-active");
            }
            checkbox.addEventListener("change", function () {
                if (checkbox.checked) {
                    selected[id] = item.text;
                    delete excluded[id];
                    row.parentNode.removeChild(row);
                    selectedWrap.appendChild(makeRow(item, "selected"));
                } else {
                    delete selected[id];
                    row.parentNode.removeChild(row);
                    if (!resultsWrap.querySelector('[data-value="' + esc(id) + '"]')) {
                        resultsWrap.insertBefore(makeRow(item, "result"), resultsWrap.firstChild);
                    }
                    clearEmpty();
                }
                sync();
            });
            return row;
        }

        function clearEmpty() {
            Array.prototype.forEach.call(resultsWrap.querySelectorAll(".svbv-empty"), function (node) {
                node.parentNode.removeChild(node);
            });
        }

        function renderSelected() {
            selectedWrap.innerHTML = "";
            Object.keys(selected).forEach(function (id) {
                selectedWrap.appendChild(makeRow({ id: id, text: selected[id] }, "selected"));
            });
        }

        function appendResults(items) {
            items.forEach(function (item) {
                var id = String(item.id);
                if (selected[id]) {
                    // Fərdi seçilib — yuxarıda; şöbə bilgisini etiketə qatırıq.
                    return;
                }
                if (resultsWrap.querySelector('[data-value="' + esc(id) + '"]')) {
                    return;
                }
                resultsWrap.appendChild(makeRow(item, item.member ? "member" : "result"));
            });
        }

        function showEmpty() {
            if (selectedWrap.children.length || resultsWrap.children.length) {
                return;
            }
            var empty = document.createElement("p");
            empty.className = "svbv-empty";
            if (minQuery && query.length < minQuery) {
                empty.textContent = (root.getAttribute("data-min-query") || "").replace("{n}", String(minQuery));
            } else {
                empty.textContent = root.getAttribute("data-nothing") || "";
            }
            resultsWrap.appendChild(empty);
        }

        function loadPage(reset, quiet) {
            if (loading && !reset) {
                return;
            }
            quiet = Boolean(quiet && reset && resultsWrap.children.length);
            if (reset) {
                offset = 0;
                hasMore = true;
                if (!quiet) {
                    resultsWrap.innerHTML = "";
                }
            }
            resultsWrap.classList.toggle("ems-search-pending", quiet);
            if (!hasMore) {
                return;
            }
            loading = true;
            var seq = ++requestSeq;
            var units = unitIds();
            var target = url + (url.indexOf("?") === -1 ? "?" : "&") +
                "q=" + encodeURIComponent(query) + "&offset=" + offset + "&limit=" + PAGE_SIZE +
                (units.length ? "&units=" + encodeURIComponent(units.join(",")) : "");
            fetch(target, { headers: { "X-Requested-With": "XMLHttpRequest" }, credentials: "same-origin" })
                .then(function (r) { return r.ok ? r.json() : { results: [], has_more: false }; })
                .then(function (data) {
                    if (seq !== requestSeq) {
                        return;
                    }
                    if (quiet || reset) {
                        resultsWrap.innerHTML = "";
                        resultsWrap.classList.remove("ems-search-pending");
                    }
                    var results = (data && data.results) || [];
                    minQuery = Number((data && data.min_query) || 0);
                    appendResults(results);
                    offset += results.length;
                    hasMore = Boolean(data && data.has_more);
                    showEmpty();
                    loading = false;
                    if (window.EMSSearchInput && searchInput) {
                        window.EMSSearchInput.busy(searchInput, false);
                    }
                })
                .catch(function () {
                    if (seq === requestSeq) {
                        loading = false;
                        resultsWrap.classList.remove("ems-search-pending");
                    }
                });
        }

        if (searchInput) {
            if (window.EMSSearchInput && typeof window.EMSSearchInput.bind === "function") {
                window.EMSSearchInput.bind(searchInput, {
                    onSearch: function (value) {
                        query = String(value || "").trim();
                        loadPage(true, true);
                    }
                });
            } else {
                var timer = null;
                searchInput.addEventListener("input", function () {
                    if (timer) {
                        window.clearTimeout(timer);
                    }
                    timer = window.setTimeout(function () {
                        query = searchInput.value.trim();
                        loadPage(true, true);
                    }, 500);
                });
            }
            // Enter formu göndərməsin (ayarlar formasının içindədir).
            searchInput.addEventListener("keydown", function (event) {
                if (event.key === "Enter") {
                    event.preventDefault();
                }
            });
        }

        peopleList.addEventListener("scroll", function () {
            if (loading || !hasMore) {
                return;
            }
            if (peopleList.scrollTop + peopleList.clientHeight >= peopleList.scrollHeight - 40) {
                loadPage(false);
            }
        });

        renderSelected();
        loadPage(true);
    }

    function init() {
        Array.prototype.forEach.call(document.querySelectorAll("[data-svbv]"), setup);
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(init);
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})(window, document);
