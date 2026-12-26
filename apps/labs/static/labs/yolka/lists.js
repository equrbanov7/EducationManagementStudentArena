/* «Yeni il yolkası» — otağın siyahıları və sağ panelin yığılması (page.js çağırır).
   «Oyuncaq asanlar»: adlar onsuz da hamıya açıq səhnədən gəlir, əlavə sorğu yoxdur. «Arzular»: hamıya yalnız
   mətn gəlir, ad və oyuncaq yalnız RİM rəhbərinə (icazəni hər sorğuda server yoxlayır). Bütün mətn `textContent` ilə yazılır. */
(function (window, document) {
    "use strict";
    if (window.EMSYolkaLists) return;
    var CHUNK = 60, KEY = "ems-yolka-panel";

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }
    function toy(api, kind, color) {
        var node = el("canvas", "yk-toy");
        node.width = node.height = 44;
        node.setAttribute("aria-hidden", "true");
        api.icon(node, kind, color);
        return node;
    }
    /* Axtarış üçün sadələşdirmə: «Şəbnəm» — «sebnem» ilə də tapılır. */
    function fold(text) {
        return String(text || "").replace(/[Iİı]/g, "i").toLowerCase().replace(/ə/g, "e").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }
    function when(iso) {
        var d = new Date(iso);
        if (isNaN(d)) return "";
        return [d.getDate(), d.getMonth() + 1].map(function (n) { return String(n).padStart(2, "0"); }).join(".") + "." + d.getFullYear();
    }

    function panel(root, t) {
        var button = root.querySelector("[data-panel-toggle]"), side = root.querySelector("[data-panel]");
        if (!button || !side) return;
        function set(open, keep) {
            side.hidden = !open;
            root.classList.toggle("is-wide", !open);
            button.setAttribute("aria-expanded", String(open));
            button.querySelector("[data-panel-label]").textContent = open ? t.panelHide : t.panelShow;
            if (keep) try { window.localStorage.setItem(KEY, open ? "1" : "0"); } catch (err) { /* yaddaş bağlıdır */ }
        }
        var saved = null;
        try { saved = window.localStorage.getItem(KEY); } catch (err) { /* yaddaş bağlıdır */ }
        if (saved === "0") set(false);
        button.addEventListener("click", function () { set(side.hidden, true); });
    }

    function people(root, api) {
        var t = api.text, box = document.querySelector("[data-people]"), opener = root.querySelector("[data-people-open]");
        if (!box || !opener) return;
        var list = box.querySelector("[data-people-list]"), search = box.querySelector("[data-people-search]");
        var count = box.querySelector("[data-people-count]"), more = box.querySelector("[data-people-more]"), found = [], shown = 0;
        function row(item) {
            var li = el("li", "yk-person"), go = el("button", "ems-btn ems-btn--sm", t.showOnTree);
            go.type = "button";
            go.addEventListener("click", function () { window.EMSOverlay.close(box); api.show(item); });
            li.appendChild(toy(api, item[2], item[3]));
            li.appendChild(el("span", "yk-person-name", item[4] || t.noName));
            li.appendChild(go);
            return li;
        }
        function next() {
            found.slice(shown, shown + CHUNK).forEach(function (item) { list.appendChild(row(item)); });
            shown = Math.min(found.length, shown + CHUNK);
            more.hidden = shown >= found.length;
        }
        function draw() {
            var words = fold(search.value).split(/\s+/).filter(Boolean);
            found = api.items().filter(function (item) {
                var name = fold(item[4]);
                return words.every(function (word) { return name.indexOf(word) >= 0; });
            });
            shown = 0;
            list.textContent = "";
            if (!found.length) list.appendChild(el("li", "yk-empty", words.length ? t.peopleNone : t.peopleEmpty));
            count.textContent = words.length ? api.fill(t.peopleFound, {count: found.length}) : api.fill(t.total, {count: api.total()});
            next();
        }
        search.addEventListener("input", draw);
        more.addEventListener("click", next);
        opener.addEventListener("click", function () { search.value = ""; draw(); window.EMSOverlay.open(box); });
    }

    function wishes(root, api) {
        var t = api.text, box = document.querySelector("[data-wishes]"), opener = root.querySelector("[data-wishes-load]");
        if (!box || !opener) return;
        var list = box.querySelector("[data-wishes-list]"), pager = box.querySelector("[data-wishes-pager]");
        var count = box.querySelector("[data-wishes-count]"), page = 1, pages = 1;
        var prev = box.querySelector("[data-wishes-prev]"), next = box.querySelector("[data-wishes-next]");
        function card(item) {
            var li = el("li", "yk-wish"), body = el("div", "yk-wish-body"), head = el("div", "yk-wish-head");
            if (!item.name) { // adsız siyahı
                body.appendChild(el("p", "yk-wish-text yk-wish-text--plain", item.wish));
                li.appendChild(body);
                return li;
            }
            head.appendChild(el("span", "yk-wish-who", item.name));
            head.appendChild(el("span", "yk-wish-meta", [item.username, when(item.at)].filter(Boolean).join(" · ")));
            body.appendChild(head);
            body.appendChild(el("p", "yk-wish-text", item.wish));
            li.appendChild(toy(api, Math.max(0, api.kinds.indexOf(item.kind)), Math.max(0, api.colors.indexOf(item.color))));
            li.appendChild(body);
            if (item.shared && root.dataset.wishHideUrl) body.appendChild(hider(item, li));
            else body.appendChild(el("p", "yk-wish-state", t.wishPrivate));
            return li;
        }
        /* RİM rəhbəri: arzu ümumi siyahıdan çıxır / qayıdır; siyahı yerində qalır, səhifə yenilənmir. */
        function hider(item, li) {
            var foot = el("div", "yk-wish-foot"), status = el("span", "yk-wish-state"), button = el("button", "ems-btn ems-btn--sm");
            button.type = "button";
            status.setAttribute("role", "status");
            function draw() {
                li.classList.toggle("is-hidden", item.hidden);
                status.textContent = item.hidden ? t.wishHidden : "";
                button.textContent = item.hidden ? t.wishShow : t.wishHide;
            }
            button.addEventListener("click", function () {
                button.disabled = true;
                window.EMSCore.fetchJSON(root.dataset.wishHideUrl, {method: "POST", data: {id: item.id, hidden: !item.hidden}})
                    .then(function (data) { item.hidden = data.hidden; draw(); })
                    .catch(function (err) { status.textContent = (err && err.payload && err.payload.message) || t.failed; })
                    .then(function () { button.disabled = false; });
            });
            draw();
            foot.appendChild(button);
            foot.appendChild(status);
            return foot;
        }
        function load(number) {
            count.textContent = t.loading;
            window.EMSCore.fetchJSON(root.dataset.wishesUrl + "?page=" + number)
                .then(function (data) {
                    page = data.page;
                    pages = data.pages;
                    list.textContent = "";
                    data.items.forEach(function (item) { list.appendChild(card(item)); });
                    list.parentNode.scrollTop = 0;
                    count.textContent = data.total ? api.fill(t.wishesCount, {count: data.total}) + "." : t.wishesEmpty;
                    pager.hidden = pages < 2;
                    box.querySelector("[data-wishes-page]").textContent = api.fill(t.pageOf, {page: page, pages: pages});
                    prev.disabled = page <= 1;
                    next.disabled = page >= pages;
                })
                .catch(function (err) { count.textContent = (err && err.payload && err.payload.message) || t.failed; });
        }
        opener.addEventListener("click", function () { window.EMSOverlay.open(box); load(1); });
        prev.addEventListener("click", function () { if (page > 1) load(page - 1); });
        next.addEventListener("click", function () { if (page < pages) load(page + 1); });
    }

    window.EMSYolkaLists = {
        bind: function (root, api) { panel(root, api.text); people(root, api); wishes(root, api); }
    };
})(window, document);
