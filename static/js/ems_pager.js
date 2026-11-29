/* ═══════════════════════════════════════════════════════════════════════════
   EMSPager — VAHİD səhifələmə komponentinin JS əkizi (sahib 2026-11-29)

   Server tərəfi: templates/partials/_pagination.html · üslub: static/css/pagination.css.
   Klientdə qurulan cədvəllər (statistika, sual bankı, monitorinq…) eyni markup-ı
   buradan alır ki, saytda BİR görünüş olsun.

   API
     EMSPager.items(page, pages)  → [{number, current, gap, edge}] (Django-nun
                                     get_elided_page_range(on_each_side=1, on_ends=1) ilə eyni)
     EMSPager.render(container, {
         page, pages,              — cari səhifə (1-dən), cəmi səhifə
         total, first, last,       — (opsional) «134 nəticədən 1–10» sətri
         hideSummary,              — sətri göstərmə
         onPage: function (n) {}   — klik; container-in öz düymələri delegasiya ilə tutulur
     })
     Bir səhifə varsa container boşaldılır. Təkrar çağırış təhlükəsizdir (AJAX-safe):
     dinləyici container-ə BİR dəfə bağlanır, son `onPage` istifadə olunur.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    "use strict";
    if (root.EMSPager) return;

    var handlers = new WeakMap();

    /* Mətnlər djangojs kataloqundandır (context «partials.pagination»); jsi18n yoxdursa — az. */
    function labels() {
        var p = typeof root.pgettext === "function" ? root.pgettext : null;
        function pick(value, key, fallback) { return p && value && value !== key ? value : fallback; }
        return {
            prev: pick(p && p("partials.pagination", "action_prev"), "action_prev", "Əvvəlki"),
            next: pick(p && p("partials.pagination", "action_next"), "action_next", "Növbəti"),
            nav: p ? p("partials.pagination", "Səhifələmə") : "Səhifələmə",
            prevPage: p ? p("partials.pagination", "Əvvəlki səhifə") : "Əvvəlki səhifə",
            nextPage: p ? p("partials.pagination", "Növbəti səhifə") : "Növbəti səhifə",
            page: p ? p("partials.pagination", "Səhifə %(number)s") : "Səhifə %(number)s",
            summary: p ? p("partials.pagination", "%(total)s nəticədən %(first)s–%(last)s") : "%(total)s nəticədən %(first)s–%(last)s",
        };
    }

    function fmt(template, values) {
        if (typeof root.interpolate === "function") return root.interpolate(template, values, true);
        return template.replace(/%\((\w+)\)s/g, function (_, key) { return values[key]; });
    }

    function items(page, pages) {
        page = Math.max(1, Math.min(Number(page) || 1, Number(pages) || 1));
        pages = Math.max(1, Number(pages) || 1);
        var each = 1;
        var ends = 1;
        var numbers = [];
        var i;
        if (pages <= (each + ends) * 2) {
            for (i = 1; i <= pages; i += 1) numbers.push(i);
        } else {
            if (page > 1 + each + ends + 1) {
                for (i = 1; i <= ends; i += 1) numbers.push(i);
                numbers.push(null);
                for (i = page - each; i <= page; i += 1) numbers.push(i);
            } else {
                for (i = 1; i <= page; i += 1) numbers.push(i);
            }
            if (page < pages - each - ends - 1) {
                for (i = page + 1; i <= page + each; i += 1) numbers.push(i);
                numbers.push(null);
                for (i = pages - ends + 1; i <= pages; i += 1) numbers.push(i);
            } else {
                for (i = page + 1; i <= pages; i += 1) numbers.push(i);
            }
        }
        return numbers.map(function (n) {
            if (n === null) return { number: null, current: false, gap: true, edge: false };
            return { number: n, current: n === page, gap: false, edge: n === 1 || n === pages || n === page };
        });
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function icon(name) {
        var i = el("i", "fas " + name);
        i.setAttribute("aria-hidden", "true");
        return i;
    }

    function stepButton(kind, target, enabled, L) {
        var prev = kind === "prev";
        var button = el("button", "ems-pager__btn");
        button.type = "button";
        var label = el("span", "ems-pager__label", prev ? L.prev : L.next);
        if (prev) button.append(icon("fa-chevron-left"), label);
        else button.append(label, icon("fa-chevron-right"));
        button.setAttribute("aria-label", prev ? L.prevPage : L.nextPage);
        if (enabled) button.dataset.emsPage = String(target);
        else button.disabled = true;
        return button;
    }

    function render(container, opts) {
        if (!container) return;
        opts = opts || {};
        var pages = Math.max(1, Number(opts.pages) || 1);
        var page = Math.max(1, Math.min(Number(opts.page) || 1, pages));
        handlers.set(container, opts.onPage);
        if (!container.__emsPagerBound) {
            container.__emsPagerBound = true;
            container.addEventListener("click", function (event) {
                var target = event.target.closest ? event.target.closest("[data-ems-page]") : null;
                if (!target || !container.contains(target)) return;
                event.preventDefault();
                var fn = handlers.get(container);
                if (typeof fn === "function") fn(Number(target.dataset.emsPage));
            });
        }
        container.textContent = "";
        if (pages <= 1) {
            container.hidden = true;
            return;
        }
        container.hidden = false;
        var L = labels();

        var nav = el("nav", "ems-pager" + (opts.hideSummary || opts.total == null ? " ems-pager--bare" : ""));
        nav.setAttribute("data-ems-pager", "");
        nav.setAttribute("aria-label", L.nav);
        if (!opts.hideSummary && opts.total != null) {
            nav.append(el("p", "ems-pager__summary", fmt(L.summary, {
                total: opts.total,
                first: opts.first,
                last: opts.last,
            })));
        }
        var list = el("ul", "ems-pager__list");
        var li = el("li", "ems-pager__step");
        li.append(stepButton("prev", page - 1, page > 1, L));
        list.append(li);
        items(page, pages).forEach(function (item) {
            if (item.gap) {
                var gap = el("li", "ems-pager__gap", "…");
                gap.setAttribute("aria-hidden", "true");
                list.append(gap);
                return;
            }
            var cell = el("li", "ems-pager__item" + (item.edge ? " is-edge" : ""));
            if (item.current) {
                var current = el("span", "ems-pager__page is-current", String(item.number));
                current.setAttribute("aria-current", "page");
                cell.append(current);
            } else {
                var button = el("button", "ems-pager__page", String(item.number));
                button.type = "button";
                button.dataset.emsPage = String(item.number);
                button.setAttribute("aria-label", fmt(L.page, { number: item.number }));
                cell.append(button);
            }
            list.append(cell);
        });
        li = el("li", "ems-pager__step");
        li.append(stepButton("next", page + 1, page < pages, L));
        list.append(li);
        nav.append(list);
        container.append(nav);
    }

    root.EMSPager = { items: items, render: render };
})(window);
