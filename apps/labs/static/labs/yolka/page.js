/* «Yeni il yolkası» — böyük otaq: yer seçimi (toxunuş / klaviatura), oyuncağı asmaq, götürmək, ulduz və RİM rəhbəri
   üçün arzular (siyahılar: lists.js). Vəziyyət serverdən gəlir (#yolka-state); başqalarının arzusu orada yoxdur.
   AJAX-safe: EMSReady + `data-yolka-bound` (idempotent). */
(function (window, document) {
    "use strict";

    function readJSON(id) {
        var node = document.getElementById(id);
        try { return node ? JSON.parse(node.textContent) : null; } catch (err) { return null; }
    }

    function fill(text, values) {
        return String(text || "").replace(/\{(\w+)\}/g, function (all, key) { return key in values ? values[key] : all; });
    }

    function init(root) {
        var Y = window.EMSYolka, state = readJSON("yolka-state"), t = readJSON("yolka-i18n") || {};
        if (!Y || !state) return;
        var geo = state.geometry, GRID = Y.GRID;
        var q = function (sel) { return root.querySelector(sel); };
        var tree = q("[data-tree]"), canvas = q("[data-ornaments]"), form = q("[data-form]");
        var feedback = q("[data-feedback]"), submit = q("[data-submit]"), removeBtn = q("[data-remove]");
        var wish = q("[data-wish]"), spotStatus = q("[data-spot-status]"), starBtn = q("[data-star-button]"), oldWish = q("[data-wish-private]"), hiddenWish = q("[data-wish-hidden]");
        var tip = q("[data-tip]"), readOnly = root.dataset.viewAs === "1";
        // Fırlanan yolka; kətan yoxdursa null — onda düz rəsm qalır və hər şey əvvəlki kimi işləyir.
        var D3 = window.EMSYolka3D, view = D3 ? D3.create(tree, {geo: geo, back: q("[data-night]"), grab: {
            start: function () { return !!state.mine && !readOnly && !busy; },
            move: function (spot) { place(spot.x, spot.y, true); bar.hidden = true; tip.hidden = true; },
            end: function (done) { if (done) moveHere(); else home(); }
        }}) : null;
        var bar = q("[data-move-bar]"), barSave = q("[data-move-save]");
        // Qaralama: formada seçilən, hələ saxlanmamış oyuncaq. Yer seçilməyibsə x/y boşdur.
        var draft = {kind: null, color: null, x: null, y: null}, busy = false;

        function checked(name) { return form.querySelector('input[name="' + name + '"]:checked'); }
        function toast(text, kind) {
            if (window.EMSToast && window.EMSToast.show) window.EMSToast.show(text, kind || "success");
        }
        function fail(text) {
            feedback.textContent = text || "";
            feedback.hidden = !text;
        }

        /* Oyuncağı kimin asdığını hamı görür: siçan üstünə gələndə, toxunanda və ox düymələri ilə üstündən keçəndə. */
        function showName(x, y, exact) {
            var item = exact || Y.find(state, x, y), at = exact && view ? view.where(x, y) : undefined;
            if (at === null) return;
            Y.label(tree, tip, item, item && (item[4] ? fill(t.hungBy, {name: item[4]}) : t.hungByNobody), at);
        }
        /* Göstəricinin altındakı oyuncağın adı (fırlanan yolkada oyuncağın ekrandakı yeri görünüşdən gəlir). */
        function nameUnder(event, wide) {
            if (!view) {
                var flat = spotOf(event);
                return showName(flat[0], flat[1]);
            }
            var hit = view.itemAt(event, wide), item = hit && hit.item;
            Y.label(tree, tip, item, item && (item[4] ? fill(t.hungBy, {name: item[4]}) : t.hungByNobody), hit);
        }
        function spotOf(event) {
            var box = tree.getBoundingClientRect();
            return [((event.clientX - box.left) / box.width) * GRID, ((event.clientY - box.top) / box.height) * GRID];
        }

        function syncDraft() {
            var kind = checked("kind"), color = checked("color");
            draft.kind = kind ? Number(kind.dataset.index) : null;
            draft.color = color ? Number(color.dataset.index) : null;
        }

        function paint() {
            var mine = state.mine, own = null, skip = null;
            if (mine) skip = {x: mine.x, y: mine.y, kind: geo.kinds.indexOf(mine.kind), color: geo.colors.indexOf(mine.color)};
            if (draft.x !== null && draft.kind !== null && draft.color !== null) own = draft;
            else if (skip) { own = skip; }
            if (view) return view.set(state, own, skip);
            Y.paint(canvas, state, own, skip);
        }

        function icons() {
            var color = draft.color === null ? 0 : draft.color;
            root.querySelectorAll("[data-kind-icon]").forEach(function (node) {
                toyIcon(node, Number(node.dataset.kindIcon), color);
            });
        }

        function render() {
            var mine = state.mine;
            q("[data-total]").textContent = fill(t.total, {count: state.total});
            q("[data-mine-status]").textContent = mine ? t.mineYes : t.mineNo;
            submit.textContent = mine ? t.save : t.hang;
            removeBtn.hidden = !mine || readOnly;
            submit.disabled = readOnly;
            var starNode = root.querySelector("[data-yolka-star]"), starText = q("[data-star-status]");
            if (view) view.star(state.star);
            if (state.star) {
                if (starNode) starNode.classList.add("is-lit");
                var who = state.star.name + (state.star.group ? " (" + state.star.group + ")" : "");
                starText.textContent = state.star.mine
                    ? t.starMine
                    : fill(t.starBy, {name: who}) + ", " + fill(t.starAverage, {average: state.star.average});
            }
            if (oldWish) oldWish.hidden = !(state.mine && state.mine.has_wish && !state.mine.wish_shared && !state.mine.wish_hidden);
            if (hiddenWish) hiddenWish.hidden = !(state.mine && state.mine.has_wish && state.mine.wish_hidden);
            offer();
            starBtn.hidden = !(state.me && state.me.can_star) || readOnly;
            paint();
        }

        function loadMine() {
            var mine = state.mine;
            if (!mine) return;
            form.querySelectorAll('input[name="kind"]').forEach(function (input) {
                if (input.value === mine.kind && !input.disabled) input.checked = true;
            });
            form.querySelectorAll('input[name="color"]').forEach(function (input) { input.checked = input.value === mine.color; });
            if (typeof mine.wish === "string") wish.value = mine.wish;
            draft.x = mine.x;
            draft.y = mine.y;
        }

        function place(x, y, quiet) {
            x = Math.round(Math.max(0, Math.min(GRID, x)));
            y = Math.round(Math.max(0, Math.min(GRID, y)));
            if (!Y.onTree(geo, x, y)) {
                if (!quiet && draft.x === null) fail(t.offTree);
                return false;
            }
            draft.x = x;
            draft.y = y;
            fail("");
            spotStatus.textContent = t.spot;
            paint();
            offer();
            return true;
        }

        /* Seçilən yer hələ saxlanmayıbsa yolkanın üstündə düymə görünür — panelə qayıtmaq lazım deyil. */
        function offer() {
            var mine = state.mine;
            bar.hidden = readOnly || draft.x === null || !!(mine && mine.x === draft.x && mine.y === draft.y);
            barSave.textContent = mine ? t.moveHere : t.hang;
        }
        function home() {
            draft.x = state.mine ? state.mine.x : null;
            draft.y = state.mine ? state.mine.y : null;
            spotStatus.textContent = "";
            offer();
            paint();
        }
        /* Asılmış oyuncaq yalnız YERİNİ dəyişir: formada saxlanmamış növ, rəng və arzu göndərilmir. */
        function moveHere() {
            var mine = state.mine;
            if (!mine || (mine.x === draft.x && mine.y === draft.y)) return offer();
            bar.hidden = true;
            send(root.dataset.hangUrl, {kind: mine.kind, color: mine.color, x: draft.x, y: draft.y, wish: mine.wish || ""}, function () {
                spotStatus.textContent = "";
                toast(t.moved);
            }, home);
        }

        function randomSpot() {
            if (view) {
                // Baxılan tərəfdə, orta hissədə — seçilən yer dərhal görünsün.
                var free = D3.spotOf(geo, view.angle() + (Math.random() - 0.5) * 1.8, 260 + Math.random() * 560);
                return place(free.x, free.y, true);
            }
            for (var i = 0; i < 400; i++) {
                if (place(Math.random() * GRID, 120 + Math.random() * 780, true)) return;
            }
        }

        tree.addEventListener("click", function (event) {
            if (view && view.dragged()) return;
            nameUnder(event, 16);
            if (readOnly || (view && view.onOwn(event))) return;
            // Oyuncağım asılıbsa başqasının oyuncağına toxunmaq yalnız adını göstərir.
            if (view && state.mine && view.itemAt(event)) return;
            if (view) {
                var spot = view.pick(event);
                // Yer artıq seçilibsə yolkadan kənara toxunmaq onu pozmur — xəta da göstərilmir.
                return spot ? place(spot.x, spot.y) : draft.x === null && fail(t.offTree);
            }
            var at = spotOf(event);
            place(at[0], at[1]);
        });
        tree.addEventListener("pointermove", function (event) {
            if (event.pointerType === "touch") return;
            if (event.buttons) tip.hidden = true;
            else nameUnder(event);
        });
        tree.addEventListener("pointerleave", function (event) {
            if (event.pointerType !== "touch") tip.hidden = true;
        });
        tree.addEventListener("keydown", function (event) {
            var moves = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
            var move = moves[event.key];
            if (event.key === "Enter" && !bar.hidden) { event.preventDefault(); return barSave.click(); }
            if (readOnly || !move) return;
            event.preventDefault();
            if (draft.x === null) return randomSpot();
            if (view) {
                var next = D3.step(geo, draft, move[0], move[1], event.shiftKey);
                place(next.x, next.y, true);
                return view.focus(next.x, next.y);
            }
            var step = event.shiftKey ? 40 : 10;
            place(draft.x + move[0] * step, draft.y + move[1] * step, true);
            showName(draft.x, draft.y);
        });
        q("[data-random]").addEventListener("click", function () {
            if (readOnly) return;
            randomSpot();
            /* Telefonda yolka formanın üstündədir — seçilən yer görünsün deyə ora qayıdırıq. */
            if (tree.getBoundingClientRect().bottom < 80 && tree.scrollIntoView) tree.scrollIntoView({block: "center"});
        });
        root.querySelectorAll("[data-turn], [data-zoom]").forEach(function (button) {
            if (!view) { button.hidden = true; return; }
            button.addEventListener("click", function () {
                tip.hidden = true;
                if (button.dataset.turn) view.turn(Number(button.dataset.turn));
                else view.zoom(Number(button.dataset.zoom));
            });
        });
        form.addEventListener("change", function () {
            syncDraft();
            icons();
            paint();
        });

        function send(url, data, done, undo) {
            if (busy || readOnly) return undo && undo();
            busy = true;
            submit.disabled = true;
            window.EMSCore.fetchJSON(url, {method: "POST", data: data || {}})
                .then(function (payload) {
                    var keep = state.geometry;
                    state = payload.state;
                    state.geometry = keep;
                    fail("");
                    done();
                    render();
                })
                .catch(function (err) {
                    var text = (err && err.payload && err.payload.message) || t.failed;
                    if (undo) undo();
                    fail(text);
                    // Panel yığılıbsa və ya aşağıdadırsa xəta yenə görünsün.
                    if (undo || root.classList.contains("is-wide")) toast(text, "error");
                })
                .then(function () {
                    busy = false;
                    submit.disabled = readOnly;
                });
        }

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            hang();
        });
        barSave.addEventListener("click", function () { if (state.mine) moveHere(); else hang(); });
        q("[data-move-cancel]").addEventListener("click", home);
        function hang() {
            syncDraft();
            var kind = checked("kind"), color = checked("color");
            if (!kind || !color) return fail(t.pickKind);
            if (draft.x === null) return fail(t.pickSpot);
            var had = !!state.mine;
            send(root.dataset.hangUrl, {kind: kind.value, color: color.value, x: draft.x, y: draft.y, wish: wish.value, shared: true}, function () {
                toast(had ? t.changed : t.hung);
            });
        }

        removeBtn.addEventListener("click", function () {
            window.EMSConfirm.open({body: t.confirmRemove, danger: true}).then(function (ok) {
                if (!ok) return;
                send(root.dataset.removeUrl, {}, function () {
                    draft.x = draft.y = null;
                    wish.value = "";
                    spotStatus.textContent = "";
                    toast(t.removed);
                });
            });
        });

        starBtn.addEventListener("click", function () {
            send(root.dataset.starUrl, {}, function () { toast(t.starPlaced); });
        });

        /* Oyuncağın kiçik şəkli — seçim düymələrində və siyahılarda eynidir. */
        function toyIcon(node, kind, color) {
            var ctx = node.getContext && node.getContext("2d");
            if (!ctx) return;
            ctx.clearRect(0, 0, node.width, node.height);
            if (view) ctx.drawImage(window.EMSYolkaSprites.toy(kind, color, 128), -6, -4, node.width + 12, node.height + 12);
            else Y.draw(ctx, kind, color, node.width / 2, node.height / 2 + 3, node.width * 0.3);
        }
        if (window.EMSYolkaLists) {
            window.EMSYolkaLists.bind(root, {
                text: t, fill: fill, icon: toyIcon, kinds: geo.kinds, colors: geo.colors,
                items: function () { return state.items; },
                total: function () { return state.total; },
                show: function (item) {
                    function name() { showName(item[0], item[1], item); }
                    if (view) view.focus(item[0], item[1], name); else name();
                    if (tree.scrollIntoView) tree.scrollIntoView({block: "nearest"});
                }
            });
        }

        // İlk vəziyyət: öz oyuncağım formaya; yoxdursa birinci açıq oyuncaq və birinci rəng seçilir.
        loadMine();
        if (!checked("kind")) {
            var first = form.querySelector('input[name="kind"]:not(:disabled)');
            if (first) first.checked = true;
        }
        if (!checked("color")) form.querySelector('input[name="color"]').checked = true;
        syncDraft();
        icons();
        render();
        if (view && state.mine) view.focus(state.mine.x, state.mine.y);

        if (!view && window.ResizeObserver) new window.ResizeObserver(paint).observe(tree);
        var small = window.matchMedia && window.matchMedia("(max-width: 900px)").matches;
        Y.snow(q("[data-snow-back]"), {count: small ? 70 : 150, alpha: 0.85, size: 3.2});
        Y.snow(q("[data-snow-front]"), {count: small ? 8 : 16, alpha: 0.4, size: 2});
    }

    function boot() {
        var root = document.querySelector("[data-yolka]");
        if (!root || root.dataset.yolkaBound === "1") return;
        root.dataset.yolkaBound = "1";
        init(root);
    }

    if (window.EMSReady) window.EMSReady(boot);
    else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
})(window, document);
