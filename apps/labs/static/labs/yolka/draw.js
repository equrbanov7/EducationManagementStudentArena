/* «Yeni il yolkası» — oyuncaqların çəkilməsi, yolkanın forması və qar (böyük otaq və ana səhifədəki blok üçün ortaq).
   Rəsmlər öz əlimizlədir (canvas). Forma `shape`-dədir; yerin hədləri serverdən gəlir (apps/labs/yolka/rules.py).
   AJAX-safe: idempotent IIFE, `window.EMSYolka` bir dəfə yaradılır. */
(function (window) {
    "use strict";
    if (window.EMSYolka) return;

    var GRID = 1000;
    // Sıra serverdəki COLORS ilə eynidir: [əsas, işıqlı, tünd].
    var PALETTE = [
        ["#d8343f", "#ff8d93", "#8f1420"],
        ["#e8a91c", "#ffe08a", "#9a6a05"],
        ["#2f7fe0", "#9ccbff", "#154a94"],
        ["#27a35d", "#93e6b4", "#12633a"],
        ["#8a55d6", "#cdb0ff", "#4e2a8e"],
        ["#b9c4d0", "#f4f8fc", "#6d7a88"]
    ];
    var TAU = Math.PI * 2;

    function cap(ctx, x, y, r) {
        ctx.fillStyle = "#d9c27a";
        ctx.fillRect(x - r * 0.22, y - r * 1.22, r * 0.44, r * 0.3);
        ctx.strokeStyle = "#d9c27a";
        ctx.lineWidth = Math.max(1, r * 0.1);
        ctx.beginPath();
        ctx.arc(x, y - r * 1.34, r * 0.16, 0, TAU);
        ctx.stroke();
    }

    function shine(ctx, x, y, r) {
        ctx.fillStyle = "rgba(255,255,255,.55)";
        ctx.beginPath();
        ctx.ellipse(x - r * 0.35, y - r * 0.38, r * 0.22, r * 0.32, -0.6, 0, TAU);
        ctx.fill();
    }

    var KINDS = [
        function ball(ctx, x, y, r, c) {
            cap(ctx, x, y, r);
            ctx.fillStyle = c[0];
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
            ctx.fillStyle = c[2];
            ctx.beginPath();
            ctx.arc(x, y, r, 0.15 * Math.PI, 0.85 * Math.PI);
            ctx.fill();
            shine(ctx, x, y, r);
        },
        function bell(ctx, x, y, r, c) {
            cap(ctx, x, y, r);
            ctx.fillStyle = c[0];
            ctx.beginPath();
            ctx.moveTo(x - r * 0.95, y + r * 0.62);
            ctx.quadraticCurveTo(x - r * 0.6, y + r * 0.2, x - r * 0.55, y - r * 0.35);
            ctx.quadraticCurveTo(x - r * 0.5, y - r, x, y - r);
            ctx.quadraticCurveTo(x + r * 0.5, y - r, x + r * 0.55, y - r * 0.35);
            ctx.quadraticCurveTo(x + r * 0.6, y + r * 0.2, x + r * 0.95, y + r * 0.62);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = c[2];
            ctx.fillRect(x - r * 0.95, y + r * 0.5, r * 1.9, r * 0.2);
            ctx.beginPath();
            ctx.arc(x, y + r * 0.86, r * 0.22, 0, TAU);
            ctx.fill();
            shine(ctx, x, y - r * 0.1, r * 0.8);
        },
        function cane(ctx, x, y, r, c) {
            ctx.lineCap = "round";
            ctx.lineWidth = r * 0.5;
            function shape() {
                ctx.beginPath();
                ctx.moveTo(x - r * 0.25, y + r);
                ctx.lineTo(x - r * 0.25, y - r * 0.45);
                ctx.arc(x + r * 0.2, y - r * 0.45, r * 0.45, Math.PI, 0);
                ctx.lineTo(x + r * 0.65, y - r * 0.2);
            }
            ctx.strokeStyle = "#fbfbfb";
            shape();
            ctx.stroke();
            ctx.strokeStyle = c[0];
            ctx.setLineDash([r * 0.34, r * 0.4]);
            ctx.lineCap = "butt";
            shape();
            ctx.stroke();
            ctx.setLineDash([]);
        },
        function snowflake(ctx, x, y, r, c) {
            ctx.fillStyle = c[0];
            ctx.globalAlpha = 0.9;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = Math.max(1, r * 0.13);
            ctx.lineCap = "round";
            for (var i = 0; i < 6; i++) {
                var a = (i * Math.PI) / 3, dx = Math.cos(a), dy = Math.sin(a);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x + dx * r * 0.78, y + dy * r * 0.78);
                ctx.moveTo(x + dx * r * 0.5, y + dy * r * 0.5);
                ctx.lineTo(x + Math.cos(a + 0.6) * r * 0.72, y + Math.sin(a + 0.6) * r * 0.72);
                ctx.moveTo(x + dx * r * 0.5, y + dy * r * 0.5);
                ctx.lineTo(x + Math.cos(a - 0.6) * r * 0.72, y + Math.sin(a - 0.6) * r * 0.72);
                ctx.stroke();
            }
        },
        function gift(ctx, x, y, r, c) {
            ctx.fillStyle = c[0];
            ctx.fillRect(x - r * 0.85, y - r * 0.45, r * 1.7, r * 1.4);
            ctx.fillStyle = c[2];
            ctx.fillRect(x - r, y - r * 0.7, r * 2, r * 0.42);
            ctx.fillStyle = c[1];
            ctx.fillRect(x - r * 0.16, y - r * 0.7, r * 0.32, r * 1.65);
            ctx.beginPath();
            ctx.ellipse(x - r * 0.34, y - r * 0.92, r * 0.34, r * 0.2, -0.5, 0, TAU);
            ctx.ellipse(x + r * 0.34, y - r * 0.92, r * 0.34, r * 0.2, 0.5, 0, TAU);
            ctx.fill();
        },
        function lantern(ctx, x, y, r, c) {
            cap(ctx, x, y, r);
            ctx.fillStyle = "rgba(255,214,110,.35)";
            ctx.beginPath();
            ctx.arc(x, y, r * 1.25, 0, TAU);
            ctx.fill();
            ctx.fillStyle = "#ffe9a8";
            ctx.fillRect(x - r * 0.6, y - r * 0.7, r * 1.2, r * 1.4);
            ctx.fillStyle = "#ffb52e";
            ctx.beginPath();
            ctx.ellipse(x, y + r * 0.1, r * 0.2, r * 0.42, 0, 0, TAU);
            ctx.fill();
            ctx.fillStyle = c[0];
            ctx.fillRect(x - r * 0.78, y - r, r * 1.56, r * 0.32);
            ctx.fillRect(x - r * 0.78, y + r * 0.68, r * 1.56, r * 0.32);
            ctx.fillStyle = c[2];
            ctx.fillRect(x - r * 0.66, y - r * 0.7, r * 0.14, r * 1.4);
            ctx.fillRect(x + r * 0.52, y - r * 0.7, r * 0.14, r * 1.4);
        },
        function pomegranate(ctx, x, y, r, c) {
            ctx.fillStyle = c[2];
            ctx.beginPath();
            ctx.moveTo(x - r * 0.38, y - r * 0.8);
            ctx.lineTo(x - r * 0.42, y - r * 1.3);
            ctx.lineTo(x - r * 0.12, y - r * 1.02);
            ctx.lineTo(x, y - r * 1.36);
            ctx.lineTo(x + r * 0.12, y - r * 1.02);
            ctx.lineTo(x + r * 0.42, y - r * 1.3);
            ctx.lineTo(x + r * 0.38, y - r * 0.8);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = c[0];
            ctx.beginPath();
            ctx.ellipse(x, y + r * 0.05, r, r * 0.95, 0, 0, TAU);
            ctx.fill();
            ctx.fillStyle = c[1];
            for (var i = 0; i < 5; i++) {
                ctx.beginPath();
                ctx.arc(x + Math.cos(i * 1.26 + 0.4) * r * 0.42, y + r * 0.1 + Math.sin(i * 1.26 + 0.4) * r * 0.42, r * 0.13, 0, TAU);
                ctx.fill();
            }
            shine(ctx, x, y, r);
        },
        function crystal(ctx, x, y, r, c) {
            ctx.fillStyle = "rgba(255,255,255,.28)";
            ctx.beginPath();
            ctx.arc(x, y, r * 1.3, 0, TAU);
            ctx.fill();
            for (var pass = 0; pass < 2; pass++) {
                var outer = pass ? r * 0.8 : r * 1.15, inner = pass ? r * 0.34 : r * 0.42, turn = pass ? Math.PI / 4 : 0;
                ctx.fillStyle = pass ? c[1] : c[0];
                ctx.beginPath();
                for (var i = 0; i < 8; i++) {
                    var rad = i % 2 ? inner : outer, a = turn + (i * Math.PI) / 4 - Math.PI / 2;
                    ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * rad, y + Math.sin(a) * rad);
                }
                ctx.closePath();
                ctx.fill();
            }
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(x, y, r * 0.18, 0, TAU);
            ctx.fill();
        }
    ];

    /* Bir oyuncaq: (x, y) — mərkəz, r — radius, hamısı piksellə. Çox kiçikdirsə sadə nöqtə (minlərlə oyuncaq üçün). */
    function draw(ctx, kind, color, x, y, r) {
        var c = PALETTE[color] || PALETTE[0];
        if (r < 3.2) {
            ctx.fillStyle = c[0];
            ctx.beginPath();
            ctx.arc(x, y, Math.max(1.4, r), 0, TAU);
            ctx.fill();
            return;
        }
        ctx.save();
        (KINDS[kind] || KINDS[0])(ctx, x, y, r, c);
        ctx.restore();
    }

    /* Öz oyuncağımın ətrafındakı işıq halqası. */
    function halo(ctx, x, y, r) {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,.95)";
        ctx.lineWidth = Math.max(1.5, r * 0.14);
        ctx.setLineDash([r * 0.5, r * 0.35]);
        ctx.beginPath();
        ctx.arc(x, y, r * 1.75, 0, TAU);
        ctx.stroke();
        ctx.restore();
    }

    /* Yolkanın forması — 3D səhnə (scene/*.js) və ana səhifədəki kiçik yolka üçün ORTAQ. Oyuncağın yeri torda belədir:
       x — yolkanın ətrafındakı bucaq (0…1000 = tam dövrə), y — yuxarıdan aşağı hündürlük. Ölçülər metrdir. */
    var TAU = Math.PI * 2, TOP = 6.35, LOW = 0.72, WIDE = 2.3, FRAME = {w: 6, h: 7.5, base: -0.15};
    var shape = {
        frame: FRAME,
        height: function (h) { return TOP - (TOP - LOW) * h; },
        level: function (y) { return (TOP - y) / (TOP - LOW); },
        radius: function (h) { return WIDE * (0.03 + 0.97 * Math.pow(Math.max(0, h), 0.88)); },
        angle: function (x) { return (x / GRID) * TAU; },
        /* Torun yeri → fəza nöqtəsi; `out` — səthdən nə qədər kənar. */
        point: function (x, y, out) {
            var h = y / GRID, a = shape.angle(x), r = shape.radius(h) * (out || 1);
            return {x: Math.sin(a) * r, y: shape.height(h), z: Math.cos(a) * r, angle: a};
        },
        spot: function (angle, h) {
            return {x: Math.round((((angle / TAU) % 1) + 1) % 1 * GRID) % GRID, y: Math.round(h * GRID)};
        },
        /* Düz şəkildəki yer: u, v — kadrın hissəsi (0…1), depth — 1 öndə, −1 arxada. */
        flat: function (x, y, yaw) {
            var a = shape.angle(x) - (yaw || 0), h = y / GRID;
            return {u: 0.5 + (Math.sin(a) * shape.radius(h)) / FRAME.w, v: 1 - (shape.height(h) - FRAME.base) / FRAME.h, depth: Math.cos(a)};
        }
    };

    /* Oyuncaq bu yerdən asıla bilərmi — serverdəki `rules.on_tree` ilə eyni hədlər (geo.top, geo.bottom). */
    function onTree(geo, x, y) {
        return x >= 0 && x <= GRID && y >= geo.top && y <= geo.bottom;
    }

    /* Kiçik (düz) yolkada oyuncağın radiusu, kadrın eninin hissəsi: yolka doldukca kiçilir. */
    function sizeFor(total) {
        if (total <= 60) return 0.026;
        if (total <= 300) return 0.021;
        return 0.017;
    }

    /* Kətanı qabın ölçüsünə və ekranın sıxlığına uyğunlaşdırır; kontekst yoxdursa (köhnə brauzer / test) null. */
    function fit(canvas) {
        if (!canvas || !canvas.getContext) return null;
        var box = canvas.getBoundingClientRect();
        var ratio = Math.min(window.devicePixelRatio || 1, 2);
        var w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
        var ctx = null;
        try { ctx = canvas.getContext("2d"); } catch (err) { ctx = null; }
        if (!ctx) return null;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        return {ctx: ctx, w: w, h: h};
    }

    /* Düz yolkanın (hazır şəklin) üstündəki oyuncaqlar: yalnız `yaw` tərəfdən görünənlər, uzaqdakı əvvəl çəkilir.
       `skip` — çəkilməyən bir sətir (öz köhnə yerim), `own` — vurğulanan oyuncaq. */
    function paint(canvas, scene, own, skip, yaw, fitted) {
        fitted = fitted || fit(canvas);
        if (!fitted) return;
        var ctx = fitted.ctx, items = scene.items || [], skipped = false, seen = [];
        var r = Math.max(1.6, sizeFor(scene.total || items.length) * fitted.w);
        ctx.clearRect(0, 0, fitted.w, fitted.h);
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (skip && !skipped && it[0] === skip.x && it[1] === skip.y && it[2] === skip.kind && it[3] === skip.color) {
                skipped = true;
                continue;
            }
            var at = shape.flat(it[0], it[1], yaw);
            if (at.depth > 0.02) seen.push([at, it]);
        }
        seen.sort(function (a, b) { return a[0].depth - b[0].depth; });
        seen.forEach(function (row) {
            ctx.globalAlpha = Math.min(1, 0.35 + row[0].depth * 1.6);
            draw(ctx, row[1][2], row[1][3], row[0].u * fitted.w, row[0].v * fitted.h, r * (0.75 + 0.25 * row[0].depth));
        });
        ctx.globalAlpha = 1;
        if (!own) return;
        var mine = shape.flat(own.x, own.y, yaw), big = Math.max(r * 1.35, 5.5);
        if (mine.depth <= -0.05) return;
        halo(ctx, mine.u * fitted.w, mine.v * fitted.h, big);
        draw(ctx, own.kind, own.color, mine.u * fitted.w, mine.v * fitted.h, big);
    }

    var reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : {matches: false};

    /* Qar. `opts.count` — dənəciklərin sayı, `opts.alpha` — şəffaflıq, `opts.size` — ən böyük radius.
       Hərəkəti azaltmaq seçilibsə dənəciklər bir dəfə çəkilir və tərpənmir. Kətan səhifədən çıxanda (AJAX swap),
       tab gizlənəndə və ya blok ekrandan kənarda olanda dövr dayanır. Qaytarır: dayandıran funksiya. */
    function snow(canvas, opts) {
        opts = opts || {};
        var fitted = fit(canvas);
        if (!fitted) return function () {};
        var flakes = [], count = opts.count || 60, raf = 0, visible = true, stopped = false, last = 0;
        var io = null, ro = null;
        function seed(flake, top) {
            flake.x = Math.random() * fitted.w;
            flake.y = top ? -6 : Math.random() * fitted.h;
            flake.r = 0.8 + Math.random() * ((opts.size || 3) - 0.8);
            flake.v = 12 + Math.random() * 26 + flake.r * 5;
            flake.sway = Math.random() * TAU;
            return flake;
        }
        for (var i = 0; i < count; i++) flakes.push(seed({}, false));
        /* dt = 0 — dənələr yerində qalır, yalnız yenidən çəkilir (kətanın ölçüsü dəyişəndə). */
        function render(dt) {
            var ctx = fitted.ctx;
            ctx.clearRect(0, 0, fitted.w, fitted.h);
            ctx.fillStyle = "rgba(255,255,255," + (opts.alpha || 0.85) + ")";
            ctx.beginPath();
            for (var j = 0; j < flakes.length; j++) {
                var f = flakes[j];
                if (dt) {
                    f.y += f.v * dt;
                    f.sway += dt;
                    f.x += Math.sin(f.sway) * 10 * dt;
                    if (f.y > fitted.h + 6) seed(f, true);
                }
                ctx.moveTo(f.x + f.r, f.y);
                ctx.arc(f.x, f.y, f.r, 0, TAU);
            }
            ctx.fill();
        }
        function frame(now) {
            raf = 0;
            if (stopped || !canvas.isConnected) return;
            render(Math.max(0, Math.min(0.05, (now - last) / 1000)));
            last = now;
            if (!reduced.matches && visible && !document.hidden) raf = window.requestAnimationFrame(frame);
        }
        function wake() {
            if (!canvas.isConnected) return stop();
            if (!raf && !stopped && !reduced.matches && visible && !document.hidden) {
                last = window.performance.now();
                raf = window.requestAnimationFrame(frame);
            }
        }
        function resize() {
            fitted = fit(canvas) || fitted;
            /* fit() kətanı silir: növbəti kadrı gözləməyib dərhal çəkirik, yoxsa qar bir anlıq yox olur. */
            render(0);
        }
        render(0);
        wake();
        if (window.IntersectionObserver) {
            io = new window.IntersectionObserver(function (entries) {
                visible = entries[0].isIntersecting;
                wake();
            });
            io.observe(canvas);
        }
        if (window.ResizeObserver) {
            ro = new window.ResizeObserver(resize);
            ro.observe(canvas);
        }
        document.addEventListener("visibilitychange", wake);
        function stop() {
            stopped = true;
            if (raf) window.cancelAnimationFrame(raf);
            if (io) io.disconnect();
            if (ro) ro.disconnect();
            document.removeEventListener("visibilitychange", wake);
        }
        return stop;
    }

    window.EMSYolka = {GRID: GRID, draw: draw, paint: paint, fit: fit, onTree: onTree, sizeFor: sizeFor, shape: shape, snow: snow};
})(window);
