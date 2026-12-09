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
   • ◀ / ▶ düymələri qutunu ~¾ en qədər sürüşdürür; kənarda `disabled` olur —
     davamı olduğunu göstərir. `prefers-reduced-motion` → animasiyasız.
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
        container.addEventListener("scroll", this.onContainer, { passive: true });
        this.track.addEventListener("scroll", this.onTrack, { passive: true });

        if (typeof root.ResizeObserver === "function") {
            this.ro = new root.ResizeObserver(schedule);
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
        if (!this.shown) {
            return;
        }
        var c = this.c;
        var max = c.scrollWidth - c.clientWidth;
        var atStart = c.scrollLeft <= 1;
        var atEnd = c.scrollLeft >= max - 1;
        var key = (atStart ? "s" : "") + (atEnd ? "e" : "");
        if (key !== this.edge) {
            this.edge = key;
            this.prev.disabled = atStart;
            this.next.disabled = atEnd;
        }
    };

    Instance.prototype.step = function (dir) {
        var c = this.c;
        var delta = dir * Math.max(120, Math.round(c.clientWidth * 0.75));
        if (typeof c.scrollBy === "function") {
            c.scrollBy({ left: delta, behavior: media("(prefers-reduced-motion: reduce)") ? "auto" : "smooth" });
        } else {
            c.scrollLeft = c.scrollLeft + delta;
        }
        this.onContainer();
    };

    /* Oxu fazası — heç nə yazmır. */
    Instance.prototype.measure = function (ctx) {
        var c = this.c;
        var overflow = c.scrollWidth - c.clientWidth;
        if (!ctx.fine || !this.inView || overflow <= 1) {
            return null;
        }
        var r = c.getBoundingClientRect();
        var limit = ctx.vh - ctx.offset(this);
        if (r.width <= 0 || r.bottom <= limit + 2 || r.top > limit - BAR_H - MIN_VISIBLE) {
            return null; /* öz zolağı görünür və ya cədvəl ekranda deyil */
        }
        var left = Math.max(0, r.left + (c.clientLeft || 0));
        var right = Math.min(ctx.vw, r.left + (c.clientLeft || 0) + c.clientWidth);
        if (right - left < 80) {
            return null;
        }
        return { left: Math.round(left), width: Math.round(right - left), bottom: Math.round(ctx.vh - limit), range: overflow };
    };

    /* Yazı fazası. */
    Instance.prototype.apply = function (m) {
        var bar = this.bar;
        if (!m) {
            if (this.shown) {
                this.shown = false;
                bar.hidden = true;
            }
            return;
        }
        var geo = m.left + "|" + m.width + "|" + m.bottom + "|" + m.range;
        if (!this.shown) {
            this.shown = true;
            bar.hidden = false;
            this.edge = "";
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
        this.updateEdges();
    };

    Instance.prototype.destroy = function () {
        this.c.removeEventListener("scroll", this.onContainer);
        if (this.ro) {
            this.ro.disconnect();
        }
        if (this.io) {
            this.io.disconnect();
        }
        if (this.bar.parentNode) {
            this.bar.parentNode.removeChild(this.bar);
        }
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
        var ctx = {
            vh: vh,
            vw: html.clientWidth || root.innerWidth,
            fine: finePointer(),
            offset: makeOffset(vh),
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

    function scan() {
        scanQueued = false;
        prune();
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
        root.addEventListener("resize", schedule, { passive: true });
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
