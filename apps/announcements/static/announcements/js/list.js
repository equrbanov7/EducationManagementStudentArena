/* «Elanlar» siyahısı — axtarış (vahid EMSSearchInput: 1500 ms, ≥ 2 simvol), filtr, sıralama, səhifələmə, skeleton.
 *
 * AJAX-safe: bütün hadisələr `EMSDelegate.on` ilə document səviyyəsindədir, ona görə panel
 * AJAX ilə yenidən yüklənəndə heç nə yenidən bağlanmır; skript təkrar icra olunsa da qoruyucu
 * bayraq ikinci qeydiyyatın qarşısını alır. Server cavabı hazır HTML fraqmentidir
 * (`/elanlar/api/list/` → `_list.html`) — klientdə mətn HTML kimi qurulmur.
 *
 * 2026-12-08: kateqoriya seqmenti (gizli `category` sahəsi) və görünüş açarı (şəbəkə / siyahı; defolt şəbəkə,
 * seçim `localStorage`-da saxlanılır, kökdə `data-ann-view-mode`).
 * 2026-12-18: «Mənə ünvanlananlar» ↔ «Bütün elanlar» açarı (gizli `scope` sahəsi; yalnız elan idarə
 * edənlərə render olunur, icazə serverdə yenidən yoxlanır).
 */
(function () {
    "use strict";

    if (window.__emsAnnouncementsList) {
        return;
    }
    window.__emsAnnouncementsList = true;

    var FIELDS = ["q", "category", "state", "sort", "unread", "deadline", "pending", "scope"];

    function rootOf(node) {
        return node && node.closest ? node.closest("[data-ann-root]") : null;
    }

    function params(root, page) {
        var form = root.querySelector("[data-ann-filters]");
        var data = new URLSearchParams();
        if (form) {
            FIELDS.forEach(function (name) {
                var field = form.elements.namedItem(name);
                if (!field) { return; }
                if (field.type === "checkbox") {
                    if (field.checked) { data.set(name, field.value || "1"); }
                } else if ((field.value || "").trim()) {
                    data.set(name, field.value.trim());
                }
            });
        }
        if (page && page > 1) { data.set("page", String(page)); }
        return data;
    }

    function syncUrl(root, data) {
        if (!window.history || typeof window.history.replaceState !== "function") { return; }
        try {
            var url = new URL(window.location.href);
            FIELDS.concat(["page", "elan"]).forEach(function (name) { url.searchParams.delete(name); });
            if (root.hasAttribute("data-ann-cabinet")) { url.searchParams.set("section", "announcements"); }
            data.forEach(function (value, key) { url.searchParams.set(key, value); });
            window.history.replaceState(window.history.state, "", url.pathname + "?" + url.searchParams.toString());
        } catch (e) { /* köhnə brauzer — URL sinxronu vacib deyil */ }
    }

    function showSkeleton(root, results) {
        var tpl = root.querySelector("template[data-ann-skeleton]");
        if (tpl && tpl.content) {
            results.replaceChildren(tpl.content.cloneNode(true));
        }
    }

    function load(root, page, input) {
        var results = root.querySelector("[data-ann-results]");
        var url = root.getAttribute("data-list-url");
        if (!results || !url || !window.EMSCore || typeof window.EMSCore.fetchJSON !== "function") { return; }
        if (root.__annController) {
            try { root.__annController.abort(); } catch (e) { /* ignore */ }
        }
        var controller = typeof AbortController === "function" ? new AbortController() : null;
        root.__annController = controller;
        var data = params(root, page);
        results.setAttribute("aria-busy", "true");
        // Yazdıqca axtarış (2026-10-14): skelet yox — köhnə kartlar sakitcə solur.
        var quiet = !!input && results.children.length > 0;
        results.classList.toggle("ems-search-pending", quiet);
        window.EMSSearchInput.busy(input, quiet);
        if (!quiet) { showSkeleton(root, results); }
        window.EMSCore.fetchJSON(url + "?" + data.toString(), { signal: controller ? controller.signal : undefined })
            .then(function (payload) {
                if (root.__annController !== controller) { return; }
                results.innerHTML = payload && payload.html ? payload.html : "";
                syncUrl(root, data);
                if (page && page > 1) {
                    try { root.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { /* ignore */ }
                }
            })
            .catch(function (error) {
                if (error && error.name === "AbortError") { return; }
                var text = root.querySelector("[data-ann-error-text]");
                var message = document.createElement("p");
                message.className = "ann-error";
                message.setAttribute("role", "alert");
                message.textContent = text ? text.textContent : "Error";
                results.replaceChildren(message);
            })
            .then(function () {
                if (root.__annController === controller) {
                    results.setAttribute("aria-busy", "false");
                    results.classList.remove("ems-search-pending");
                    window.EMSSearchInput.busy(input, false);
                    root.__annController = null;
                }
            });
    }

    // 2026-10-14: vahid EMSSearchInput (1500 ms, ≥ 2 simvol, Enter dərhal, IME).
    window.EMSSearchInput.delegate("[data-ann-root] [data-ann-search]", {
        onSearch: function (value, meta) {
            var root = rootOf(meta.input);
            if (root) { load(root, 1, meta.input); }
        },
    });

    window.EMSDelegate.on("change", "[data-ann-root] [data-ann-filters] select, [data-ann-root] [data-ann-filters] input[type=checkbox]", function (event, field) {
        var root = rootOf(field);
        if (root) { load(root, 1); }
    });

    window.EMSDelegate.on("submit", "[data-ann-root] [data-ann-filters]", function (event, form) {
        event.preventDefault();
        var root = rootOf(form);
        if (root) {
            var search = form.querySelector("[data-ann-search]");
            if (search) { window.EMSSearchInput.sync(search); }
            load(root, 1);
        }
    });

    var VIEW_KEY = "ems.announcements.view";

    function storedView() {
        try {
            var value = window.localStorage.getItem(VIEW_KEY);
            return value === "list" ? "list" : "grid";
        } catch (e) { return "grid"; }
    }

    function applyView(root, mode) {
        root.setAttribute("data-ann-view-mode", mode);
        root.querySelectorAll("[data-ann-view]").forEach(function (button) {
            var on = button.getAttribute("data-ann-view") === mode;
            button.classList.toggle("is-on", on);
            button.setAttribute("aria-pressed", on ? "true" : "false");
        });
    }

    window.EMSDelegate.on("click", "[data-ann-root] [data-ann-view]", function (event, button) {
        event.preventDefault();
        var root = rootOf(button);
        if (!root) { return; }
        var mode = button.getAttribute("data-ann-view") === "list" ? "list" : "grid";
        applyView(root, mode);
        try { window.localStorage.setItem(VIEW_KEY, mode); } catch (e) { /* gizli rejim — vacib deyil */ }
    });

    window.EMSDelegate.on("click", "[data-ann-root] [data-ann-cat]", function (event, button) {
        event.preventDefault();
        var root = rootOf(button);
        var field = root ? root.querySelector("[data-ann-category]") : null;
        if (!field) { return; }
        field.value = button.getAttribute("data-ann-cat") || "";
        root.querySelectorAll("[data-ann-cat]").forEach(function (other) {
            var on = other === button;
            other.classList.toggle("is-on", on);
            other.setAttribute("aria-pressed", on ? "true" : "false");
        });
        load(root, 1);
    });

    window.EMSDelegate.on("click", "[data-ann-root] [data-ann-scope]", function (event, button) {
        event.preventDefault();
        var root = rootOf(button);
        var field = root ? root.querySelector("[data-ann-scope-field]") : null;
        if (!field) { return; }
        field.value = button.getAttribute("data-ann-scope") || "";
        root.querySelectorAll("[data-ann-scope]").forEach(function (other) {
            var on = other === button;
            other.classList.toggle("is-on", on);
            other.setAttribute("aria-pressed", on ? "true" : "false");
        });
        load(root, 1);
    });

    window.EMSReady(function () {
        document.querySelectorAll("[data-ann-root][data-ann-cabinet]").forEach(function (root) {
            applyView(root, storedView());
        });
    });

    window.EMSDelegate.on("click", "[data-ann-root] [data-ann-page]", function (event, button) {
        event.preventDefault();
        var root = rootOf(button);
        var page = parseInt(button.getAttribute("data-ann-page"), 10);
        if (root && page > 0 && !button.disabled) { load(root, page); }
    });
})();
