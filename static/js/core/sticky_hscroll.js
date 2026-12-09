/* ═══════════════════════════════════════════════════════════════════════════
   EMSStickyHScroll — enli cədvəllər üçün «yapışqan üfüqi zolaq» (sahib 2026-12-09)
   ───────────────────────────────────────────────────────────────────────────
   Problem: jurnal grid-i (çoxlu dərs sütunu) və «İmtahan balının daxil edilməsi»
   cədvəli öz qutusunda üfüqi sürüşür, amma qutunun zolağı cədvəlin ƏN ALTINDADIR —
   sağa keçmək üçün əvvəlcə səhifənin aşağısına enmək lazım gəlirdi.

   Həll: `data-ems-hscroll` atributlu sürüşmə qutusu ekrandadırsa, amma öz zolağı
   ekranın altından kənardadırsa, ekranın altında nazik üzən zolaq görünür
   (`position: fixed`, `<body>`-nin sonunda). Zolaq qutunun `scrollLeft`-i ilə iki
   tərəfli sinxrondur; qutunun öz zolağı görünən kimi (cədvəlin sonu) gizlənir.

   • Atributun dəyəri (istəyə görə) — üstündə dayanılmalı alt panellərin CSS
     selektoru: `data-ems-hscroll=".jd-save-bar"`. Qlobal olaraq
     `[data-ems-hscroll-avoid]` elementləri də nəzərə alınır. Panel ekranın altına
     yapışıbsa (sticky / fixed), zolaq onun ÜSTÜNDƏ durur.
   • Daşma yoxdursa, toxunma ekranında (`hover: none` / `pointer: coarse`) — heç nə
     göstərilmir, yerli sürüşmə qalır. Shift+təkər / trackpad qutunun özündə işləyir.
   • ◀ / ▶ düymələri qutunu görünən sürüşən enin ~80 %-i qədər sürüşdürür; kənarda
     `disabled` olur — davamı olduğunu göstərir. `prefers-reduced-motion` → animasiyasız.
   • Kənar oxları (sahib 2026-12-09, ikinci hissə): qutunun SOL və SAĞ kənarında iki dəyirmi
     `<button>` (‹ ›), qutunun ekranda görünən hissəsinin şaquli ortasında (`position: fixed`,
     zolaq kimi `<body>`-nin sonunda — hündür cədvəldə səhifə ilə birgə «üzür»). Sol ox
     yapışqan ad sütununun (`position: sticky; left`) SAĞINDA durur — adları örtmür; sağdakı
     yapışqan sütun da (`right`) nəzərə alınır. Ox yalnız öz kiçik sahəsini tutur, altındakı
     xanalara klik keçir. Başlanğıcda sol, sonda sağ ox, daşma yoxdursa hər ikisi gizlənir.
     Toxunma ekranında da görünür (zolaqdan fərqli olaraq); çapda yox.
   • Ölçü: ResizeObserver (qutu + cədvəl — sütun əlavəsi), IntersectionObserver
     (qutu ekrandadırmı), səhifə scroll / resize — hamısı passiv, bir kadrda bir
     «əvvəl oxu, sonra yaz» dövrü (`requestAnimationFrame`); dəyər dəyişməyibsə yazılmır.
   • AJAX: `EMSReady` (profil bölməsi) + MutationObserver — yeni qutu tapılır, DOM-dan
     çıxmış qutunun zolağı silinir. Təkrar `scan()` idempotentdir.
   • Qutunun `scrollLeft`-inə yalnız istifadəçi zolağı / düyməni işlədəndə yazılır —
     səhifələrin öz sürüşmə məntiqinə toxunulmur.
   CSP: inline kod yoxdur; yalnız CSSOM (`element.style`).
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    "use strict";

    if (root.EMSStickyHScroll) {
        return;
    }

    var doc = root.document;
    var SELECTOR = "[data-ems-hscroll]";
    var AVOID = "[data-ems-hscroll-avoid]";
    var CTX = "core.sticky_hscroll";
    var BAR_H = 20; /* sticky_hscroll.css `.ems-hscroll` hündürlüyü */
    var MIN_VISIBLE = 48; /* zolaq üstündə ən azı bu qədər cədvəl görünməlidir */
    var ARROW = 36; /* sticky_hscroll.css `.ems-hscroll-arrow` ölçüsü */
    var ARROW_GAP = 8; /* ox ilə qutu kənarı / yapışqan sütun arasında */
    var STEP_RATIO = 0.8;
    var HEADER = ".blog-header"; /* yapışqan sayt başlığı — ox onun altında qalmasın */
    var SVG_NS = "http://www.w3.org/2000/svg";
    var instances = [];
    var queued = false;
    var scanQueued = false;
    var bound = false;

    function t(msg) {
        return typeof root.pgettext === "function" ? root.pgettext(CTX, msg) : msg;
    }

    function media(query) {
        return typeof root.matchMedia === "function" ? root.matchMedia(query).matches : null;
    }

    function finePointer() {
        return media("(hover: hover) and (pointer: fine)") !== false;
    }

    function raf(fn) {
        if (typeof root.requestAnimationFrame === "function") {
            root.requestAnimationFrame(fn);
        } else {
            root.setTimeout(fn, 16);
        }
    }

    function button(dir) {
        var btn = doc.createElement("button");
        var label = dir < 0 ? t("Sola sürüşdür") : t("Sağa sürüşdür");
        btn.type = "button";
        btn.tabIndex = -1;
        btn.className = "ems-hscroll__btn ems-hscroll__btn--" + (dir < 0 ? "prev" : "next");
        btn.setAttribute("aria-label", label);
        btn.title = label;
        var icon = doc.createElement("i");
        icon.className = "fas " + (dir < 0 ? "fa-chevron-left" : "fa-chevron-right");
        icon.setAttribute("aria-hidden", "true");
        btn.appendChild(icon);
        return btn;
    }

    function chevron(dir) {
        var svg = doc.createElementNS(SVG_NS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "20");
        svg.setAttribute("height", "20");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        var path = doc.createElementNS(SVG_NS, "path");
        path.setAttribute("d", dir < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "2.5");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
        return svg;
    }

    /* Kənar oxu — klaviatura / ekran oxuyucu üçün əsl düymə (zolaqdan fərqli olaraq). */
    function arrow(dir, container) {
        var btn = doc.createElement("button");
        var label = dir < 0 ? t("Sola sürüşdür") : t("Sağa sürüşdür");
        btn.type = "button";
        btn.hidden = true;
        btn.className = "ems-hscroll-arrow ems-hscroll-arrow--" + (dir < 0 ? "prev" : "next");
        btn.setAttribute("aria-label", label);
        btn.title = label;
        if (container.id) {
            btn.setAttribute("aria-controls", container.id);
        }
        btn.appendChild(chevron(dir));
        return btn;
    }

    function setHidden(el, value) {
        if (el.hidden !== value) {
            el.hidden = value;
        }
    }

    function setDisabled(el, value) {
        if (el.disabled !== value) {
            el.disabled = value;
        }
    }

    function isSticky(cs, side) {
        var v = cs[side];
        return cs.position === "sticky" && !!v && v !== "auto";
    }

    /* ── Bir qutu üçün nüsxə ─────────────────────────────────────────────── */
    function Instance(container) {
        var self = this;
        this.c = container;
        this.inView = typeof root.IntersectionObserver !== "function";
        this.shown = false;
        this.geo = "";
        this.edge = "";
        this.echo = null;

        var bar = doc.createElement("div");
        bar.className = "ems-hscroll";
        bar.hidden = true;
        /* Köməkçi vasitədir: ekran oxuyucu/klaviatura qutunun özünü sürüşdürür. */
        bar.setAttribute("aria-hidden", "true");
        this.prev = button(-1);
        this.next = button(1);
        this.track = doc.createElement("div");
        this.track.className = "ems-hscroll__track";
        this.spacer = doc.createElement("div");
        this.spacer.className = "ems-hscroll__spacer";
        this.track.appendChild(this.spacer);
        bar.appendChild(this.prev);
        bar.appendChild(this.track);
        bar.appendChild(this.next);
        this.bar = bar;
        doc.body.appendChild(bar);

        this.arrowsOn = false;
        this.arrowGeo = "";
        this.insets = null; /* yapışqan sol/sağ sütunların eni — keşdə, ölçü dəyişəndə sıfırlanır */
        this.prevArrow = arrow(-1, container);
        this.nextArrow = arrow(1, container);
        doc.body.appendChild(this.prevArrow);
        doc.body.appendChild(this.nextArrow);

        this.onContainer = function () {
            self.syncTrack();
            self.updateEdges();
        };
        this.onTrack = function () {
            var x = self.track.scrollLeft;
            /* Öz sinxron yazımızın əks-sədası: qutu artıq irəlidədir (hamar sürüşmə
               davam edir) — onu geri çəkmək olmaz. */
            if (self.echo !== null && Math.abs(x - self.echo) < 1) {
                self.echo = null;
                return;
            }
            self.echo = null;
            if (Math.abs(self.c.scrollLeft - x) >= 1) {
                self.c.scrollLeft = x;
            }
        };
        this.prev.addEventListener("click", function () { self.step(-1); });
        this.next.addEventListener("click", function () { self.step(1); });
        this.prevArrow.addEventListener("click", function () { self.step(-1); });
        this.nextArrow.addEventListener("click", function () { self.step(1); });
        container.addEventListener("scroll", this.onContainer, { passive: true });
        this.track.addEventListener("scroll", this.onTrack, { passive: true });

        if (typeof root.ResizeObserver === "function") {
            this.ro = new root.ResizeObserver(function () {
                self.insets = null;
                schedule();
            });
            this.ro.observe(container);
            if (container.firstElementChild) {
                this.ro.observe(container.firstElementChild);
            }
        }
        if (typeof root.IntersectionObserver === "function") {
            this.io = new root.IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    self.inView = !!entry.isIntersecting;
                });
                schedule();
            });
            this.io.observe(container);
        }
        container.__emsHscroll = this;
    }

    Instance.prototype.syncTrack = function () {
        var x = this.c.scrollLeft;
        if (this.shown && Math.abs(this.track.scrollLeft - x) >= 1) {
            this.track.scrollLeft = x;
            this.echo = this.track.scrollLeft; /* kəsilmiş (clamp) dəyər */
        }
    };

    Instance.prototype.updateEdges = function () {
        if (!this.shown && !this.arrowsOn) {
            return;
        }
        var c = this.c;
        var max = c.scrollWidth - c.clientWidth;
        var atStart = c.scrollLeft <= 1;
        var atEnd = c.scrollLeft >= max - 1;
        var key = (atStart ? "s" : "") + (atEnd ? "e" : "") + (this.shown ? "b" : "") + (this.arrowsOn ? "a" : "");
        if (key !== this.edge) {
            this.edge = key;
            setDisabled(this.prev, atStart);
            setDisabled(this.next, atEnd);
            setHidden(this.prevArrow, !this.arrowsOn || atStart);
            setHidden(this.nextArrow, !this.arrowsOn || atEnd);
        }
    };

    /* Yapışqan sütunların eni (px): ilk / son bir neçə xana `position: sticky` + `left` /
       `right`-dırsa. Yalnız `thead`-in və `tbody`-nin ilk sətri yoxlanılır — ucuzdur və
       keşlənir (ResizeObserver / resize / scan sıfırlayır). Oxu fazasında çağırılır. */
    Instance.prototype.stickyInsets = function () {
        if (this.insets) {
            return this.insets;
        }
        var c = this.c;
        var r = c.getBoundingClientRect();
        var innerLeft = r.left + (c.clientLeft || 0);
        var innerRight = innerLeft + c.clientWidth;
        var out = { left: 0, right: 0 };
        var rows = [c.querySelector("thead tr"), c.querySelector("tbody tr") || c.querySelector("tr")];
        var getCS = root.getComputedStyle;
        rows.forEach(function (row) {
            var cells = row && row.cells;
            if (!cells || !cells.length || typeof getCS !== "function") {
                return;
            }
            var n = cells.length;
            var i;
            var cell;
            var cr;
            for (i = 0; i < Math.min(n, 4); i += 1) {
                cell = cells[i];
                if (isSticky(getCS(cell), "left")) {
                    cr = cell.getBoundingClientRect();
                    if (cr.width > 0) {
                        out.left = Math.max(out.left, cr.right - innerLeft);
                    }
                }
            }
            for (i = n - 1; i >= Math.max(4, n - 3); i -= 1) {
                cell = cells[i];
                if (isSticky(getCS(cell), "right")) {
                    cr = cell.getBoundingClientRect();
                    if (cr.width > 0) {
                        out.right = Math.max(out.right, innerRight - cr.left);
                    }
                }
            }
        });
        /* Səhv ölçü (gizli cədvəl və s.) oxları qutudan kənara itələməsin. */
        var cap = c.clientWidth * 0.6;
        out.left = Math.round(Math.max(0, Math.min(out.left, cap)));
        out.right = Math.round(Math.max(0, Math.min(out.right, cap)));
        this.insets = out;
        return out;
    };

    Instance.prototype.step = function (dir) {
        var c = this.c;
        var ins = this.stickyInsets();
        var visible = c.clientWidth - ins.left - ins.right;
        var delta = dir * Math.max(120, Math.round(visible * STEP_RATIO));
        if (typeof c.scrollBy === "function") {
            c.scrollBy({ left: delta, behavior: media("(prefers-reduced-motion: reduce)") ? "auto" : "smooth" });
        } else {
            c.scrollLeft = c.scrollLeft + delta;
        }
        this.onContainer();
    };

    /* Oxu fazası — heç nə yazmır. Nəticə: { bar, arrows } (hər biri null ola bilər). */
    Instance.prototype.measure = function (ctx) {
        var c = this.c;
        var overflow = c.scrollWidth - c.clientWidth;
        if (!this.inView || overflow <= 1) {
            return null;
        }
        var r = c.getBoundingClientRect();
        if (r.width <= 0) {
            return null;
        }
        var innerLeft = r.left + (c.clientLeft || 0);
        var left = Math.max(0, innerLeft);
        var right = Math.min(ctx.vw, innerLeft + c.clientWidth);
        if (right - left < 80) {
            return null;
        }
        var limit = ctx.vh - ctx.offset(this);
        var bar = null;
        /* Öz zolağı ekranın altındadırsa, cədvəl isə ekrandadırsa — alt zolaq. */
        if (ctx.fine && r.bottom > limit + 2 && r.top <= limit - BAR_H - MIN_VISIBLE) {
            bar = { left: Math.round(left), width: Math.round(right - left), bottom: Math.round(ctx.vh - limit), range: overflow };
        }
        return { bar: bar, arrows: this.measureArrows(ctx, r, innerLeft, left, right, limit - (bar ? BAR_H : 0)) };
    };

    /* Oxlar: qutunun ekranda görünən hissəsinin şaquli ortası; sol ox yapışqan sütunun sağında. */
    Instance.prototype.measureArrows = function (ctx, r, innerLeft, left, right, bottomLimit) {
        var c = this.c;
        var innerTop = r.top + (c.clientTop || 0);
        var top = Math.max(innerTop, ctx.top);
        var bottom = Math.min(innerTop + (c.clientHeight || r.height), bottomLimit);
        if (bottom - top < ARROW + 2 * ARROW_GAP) {
            return null;
        }
        var ins = this.stickyInsets();
        var x1 = Math.max(left + ARROW_GAP, innerLeft + ins.left + ARROW_GAP);
        var x2 = Math.min(right - ARROW_GAP - ARROW, innerLeft + c.clientWidth - ins.right - ARROW_GAP - ARROW);
        if (x2 - x1 < ARROW + ARROW_GAP) {
            return null; /* sürüşən hissə oxlar üçün çox dardır */
        }
        return { prev: Math.round(x1), next: Math.round(x2), top: Math.round((top + bottom - ARROW) / 2) };
    };

    /* Yazı fazası. */
    Instance.prototype.apply = function (plan) {
        this.applyArrows(plan && plan.arrows);
        this.applyBar(plan && plan.bar);
        this.updateEdges();
    };

    Instance.prototype.applyArrows = function (a) {
        if (!a) {
            if (this.arrowsOn) {
                this.arrowsOn = false;
                this.arrowGeo = "";
                this.edge = ""; /* yenidən görünəndə kənar vəziyyəti mütləq yazılsın */
                setHidden(this.prevArrow, true);
                setHidden(this.nextArrow, true);
            }
            return;
        }
        this.arrowsOn = true;
        var geo = a.prev + "|" + a.next + "|" + a.top;
        if (geo !== this.arrowGeo) {
            this.arrowGeo = geo;
            this.prevArrow.style.left = a.prev + "px";
            this.prevArrow.style.top = a.top + "px";
            this.nextArrow.style.left = a.next + "px";
            this.nextArrow.style.top = a.top + "px";
        }
    };

    Instance.prototype.applyBar = function (m) {
        var bar = this.bar;
        if (!m) {
            if (this.shown) {
                this.shown = false;
                this.edge = "";
                bar.hidden = true;
            }
            return;
        }
        var geo = m.left + "|" + m.width + "|" + m.bottom + "|" + m.range;
        if (!this.shown) {
            this.shown = true;
            bar.hidden = false;
        }
        if (geo !== this.geo) {
            this.geo = geo;
            bar.style.left = m.left + "px";
            bar.style.width = m.width + "px";
            bar.style.bottom = m.bottom + "px";
            /* Zolağın sürüşmə aralığı qutununku ilə eyni olsun → scrollLeft 1:1. */
            this.spacer.style.width = (this.track.clientWidth + m.range) + "px";
        }
        this.syncTrack();
    };

    Instance.prototype.destroy = function () {
        this.c.removeEventListener("scroll", this.onContainer);
        if (this.ro) {
            this.ro.disconnect();
        }
        if (this.io) {
            this.io.disconnect();
        }
        [this.bar, this.prevArrow, this.nextArrow].forEach(function (el) {
            if (el.parentNode) {
                el.parentNode.removeChild(el);
            }
        });
        if (this.c.__emsHscroll === this) {
            this.c.__emsHscroll = null;
        }
    };

    /* ── Alt panellər (sticky «Yadda saxla» və s.) ───────────────────────── */
    function makeOffset(vh) {
        var cache = Object.create(null);
        function bottomOf(selector) {
            if (selector in cache) {
                return cache[selector];
            }
            var best = 0;
            var nodes;
            try {
                nodes = doc.querySelectorAll(selector);
            } catch (err) {
                nodes = [];
            }
            Array.prototype.forEach.call(nodes, function (el) {
                var r = el.getBoundingClientRect();
                /* Yalnız ekranın altına dirənmiş panel (sticky / fixed) sayılır. */
                if (r.height > 0 && r.top < vh && r.bottom >= vh - 2) {
                    best = Math.max(best, vh - r.top);
                }
            });
            cache[selector] = best;
            return best;
        }
        return function (inst) {
            var own = (inst.c.getAttribute("data-ems-hscroll") || "").trim();
            var value = bottomOf(AVOID);
            if (own) {
                value = Math.max(value, bottomOf(own));
            }
            return Math.min(value, vh / 2);
        };
    }

    function update() {
        queued = false;
        prune();
        if (!instances.length) {
            return;
        }
        var html = doc.documentElement;
        var vh = root.innerHeight || html.clientHeight;
        var header = doc.querySelector(HEADER);
        var ctx = {
            vh: vh,
            vw: html.clientWidth || root.innerWidth,
            fine: finePointer(),
            offset: makeOffset(vh),
            /* Başlıq yapışqandırsa — onun altı; səhifə ilə sürüşübsə (≤ 0) — ekranın yuxarısı. */
            top: header ? Math.max(0, header.getBoundingClientRect().bottom) : 0,
        };
        var plans = instances.map(function (inst) { return inst.measure(ctx); });
        instances.forEach(function (inst, i) { inst.apply(plans[i]); });
    }

    function schedule() {
        if (queued) {
            return;
        }
        queued = true;
        raf(update);
    }

    function prune() {
        instances = instances.filter(function (inst) {
            if (doc.contains(inst.c) && inst.c.hasAttribute("data-ems-hscroll")) {
                return true;
            }
            inst.destroy();
            return false;
        });
    }

    function invalidate() {
        instances.forEach(function (inst) { inst.insets = null; });
        schedule();
    }

    function scan() {
        scanQueued = false;
        prune();
        /* DOM dəyişib (AJAX) — yapışqan sütunların eni yenidən ölçülsün. */
        instances.forEach(function (inst) { inst.insets = null; });
        Array.prototype.forEach.call(doc.querySelectorAll(SELECTOR), function (el) {
            if (!el.__emsHscroll) {
                instances.push(new Instance(el));
            }
        });
        bind();
        schedule();
    }

    function scheduleScan() {
        if (scanQueued) {
            return;
        }
        scanQueued = true;
        raf(scan);
    }

    function onPageScroll(event) {
        var target = event.target;
        /* Öz qutularımızın / zolaqlarımızın scroll-u həndəsəni dəyişmir. */
        if (target && target.nodeType === 1 && (target.__emsHscroll || target.classList.contains("ems-hscroll__track"))) {
            return;
        }
        schedule();
    }

    function hasElement(list) {
        for (var i = 0; i < list.length; i += 1) {
            if (list[i].nodeType === 1) {
                return true;
            }
        }
        return false;
    }

    function bind() {
        if (bound) {
            return;
        }
        bound = true;
        doc.addEventListener("scroll", onPageScroll, { passive: true, capture: true });
        root.addEventListener("resize", invalidate, { passive: true });
        if (typeof root.MutationObserver === "function" && doc.body) {
            new root.MutationObserver(function (records) {
                for (var i = 0; i < records.length; i += 1) {
                    if (hasElement(records[i].addedNodes) || hasElement(records[i].removedNodes)) {
                        scheduleScan();
                        return;
                    }
                }
            }).observe(doc.body, { childList: true, subtree: true });
        }
    }

    root.EMSStickyHScroll = {
        scan: scan,
        refresh: schedule,
        /* Testlər üçün: gözləyən ölçünü dərhal icra et. */
        flush: function () {
            if (scanQueued) {
                scan();
            }
            update();
        },
        instances: function () { return instances.slice(); },
    };

    if (typeof root.EMSReady === "function") {
        root.EMSReady(scan);
    } else if (doc.readyState === "loading") {
        doc.addEventListener("DOMContentLoaded", scan);
    } else {
        scan();
    }
})(window);
