/* «Yeni il yolkası» — fırlanan 3D yolka. WebGL YOXDUR: hər budaq, oyuncaq və lampa fəzada öz yerindədir, kadrda
   kameraya görə hesablanıb uzaqdan yaxına doğru adi kətana çəkilir — zəif telefonda da işləyir, videokartı yükləmir.
   Yer serverdəki torla eynidir (rules.on_tree): x budağın sol kənarından sağ kənarına yolkanın TAM dövrəsidir.
   Kadr sayı məhduddur; səhifə gizlənəndə və ya yolka ekrandan çıxanda dövr dayanır. */
(function (window, document) {
    "use strict";
    if (window.EMSYolka3D) return;

    var TAU = Math.PI * 2, TOP = 1.06, LOW = 0.13, WIDE = 0.43, MID = 0.54, FAR = 3.3, MIN_Y = 120, SPAN_Y = 760;
    function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

    // ── tor ⇄ yolkanın səthi ────────────────────────────────────────────────
    /* Bu hündürlükdə icazəli ən uzaq x (mərkəzdən); budaq yoxdursa 0. */
    function reach(geo, y) {
        var best = 0;
        geo.layers.forEach(function (l) {
            if (y < l[0] + geo.inset.tip || y > l[1] - geo.inset.hem) return;
            best = Math.max(best, (l[2] * (y - l[0])) / (l[1] - l[0]) - geo.inset.edge);
        });
        return best;
    }
    function angleOf(geo, x, y) { return (clamp((x - 500) / (reach(geo, y) || 1), -1, 1)) * Math.PI; }
    /* Bucaq və hündürlük → torun yeri; kəsr hissə mərkəzə tərəf atılır ki, yer həmişə budaqda qalsın. */
    function spotOf(geo, angle, y) {
        y = Math.round(clamp(y, geo.layers[0][0] + geo.inset.tip, geo.layers[geo.layers.length - 1][1] - geo.inset.hem));
        var turn = Math.atan2(Math.sin(angle), Math.cos(angle)) / Math.PI;
        return {x: 500 + Math.trunc(turn * Math.floor(reach(geo, y))), y: y};
    }
    function radius(h) { return WIDE * (0.035 + 0.965 * Math.pow(clamp(h, 0, 1), 0.92)); }
    function height(h) { return TOP - (TOP - LOW) * h; }
    function level(y) { return (y - MIN_Y) / SPAN_Y; }

    // ── yolkanın hissələri (bir dəfə qurulur) ───────────────────────────────
    function build(S, count, lamps) {
        var rnd = S.randomFrom(77), parts = [], i, h, a, r;
        for (i = 0; i < count; i++) {
            var inner = i % 4 === 0;
            h = Math.pow((i + rnd()) / count, 0.56);
            a = i * 2.399963 + rnd() * 0.5;
            // Budaqlar mərtəbə-mərtəbədir: hər mərtəbənin aşağısı bir az qabağa çıxır.
            var tier = (h * 15) % 1, length = (0.062 + 0.105 * Math.sqrt(h)) * (0.8 + rnd() * 0.45), drop = clamp(-0.55 + h * 1.25, -0.5, 0.62) + (rnd() - 0.5) * 0.4;
            r = radius(h) * (inner ? 0.74 : 0.86 + 0.19 * tier + rnd() * 0.08) + 0.012;
            parts.push({type: 0, sin: Math.sin(a), cos: Math.cos(a), r: Math.max(0, r - length * Math.cos(drop)), y: height(h) + length * Math.sin(drop) * 0.6,
                length: length, out: Math.cos(drop), down: Math.sin(drop), shape: i % 2, flip: rnd() < 0.5 ? -1 : 1, shade: inner ? 0.4 : 0.72 + 0.3 * tier + rnd() * 0.32});
        }
        for (i = 0; i < 6; i++) parts.push({type: 0, sin: Math.sin(i * 1.05), cos: Math.cos(i * 1.05), r: 0, y: TOP - 0.05, length: 0.1, out: 0.32, down: -0.95, shape: i % 2, flip: 1, shade: 1});
        for (i = 0; i < lamps; i++) {
            h = Math.pow((i + 0.5) / lamps, 0.58);
            a = i * 0.42 + rnd() * 0.5;
            parts.push({type: 1, sin: Math.sin(a), cos: Math.cos(a), r: radius(h) * (0.9 + rnd() * 0.14), y: height(h) + (rnd() - 0.5) * 0.02, tone: Math.floor(rnd() * 6), phase: rnd() * TAU, pace: 0.6 + rnd() * 1.7});
        }
        for (i = 0; i < lamps * 1.5; i++) {
            h = 0.08 + 0.88 * Math.pow(i / (lamps * 1.5), 0.62);
            a = Math.pow(i / (lamps * 1.5), 0.62) * 6 * TAU + 1;
            parts.push({type: 2, sin: Math.sin(a), cos: Math.cos(a), r: radius(h) * 1.03, y: height(h) - 0.012 * Math.abs(Math.sin(a * 4))});
        }
        return parts;
    }

    var PAPERS = [["#a81c28", "#f0cf86"], ["#1f6b45", "#f4ead2"], ["#e9e2d2", "#b3202c"], ["#234f8f", "#e7c675"], ["#b88a34", "#7d1a22"], ["#6b3a96", "#f2dcae"]];
    function gifts() {
        var list = [];
        for (var i = 0; i < 16; i++) {
            var a = (i / 16) * TAU + 0.35, r = 0.3 + (i % 3) * 0.06;
            list.push({x: Math.sin(a) * r, z: Math.cos(a) * r, w: 0.03 + (i % 4) * 0.006, d: 0.028 + ((i * 2) % 3) * 0.006, h: 0.036 + ((i * 5) % 4) * 0.012, turn: a + i, paper: PAPERS[i % 6]});
        }
        return list;
    }
    function mixDark(hex, k) {
        var n = parseInt(hex.slice(1), 16);
        return "rgb(" + [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return Math.round(v * k); }).join(",") + ")";
    }

    /**
     * create(box, {geo, still, small, onTurn}) → görünüş və ya null (kətan yoxdursa — düz yolka qalır).
     * `still` — bir kadr (ana səhifədəki blok): fırlanmır, siçana qulaq asmır.
     */
    function create(box, opts) {
        var S = window.EMSYolkaSprites, Y = window.EMSYolka, geo = opts.geo, still = !!opts.still;
        if (!S || !Y || !geo) return null;
        var canvas = document.createElement("canvas"), ctx = null, back = null, backCtx = null;
        try { ctx = canvas.getContext("2d"); } catch (err) { ctx = null; }
        if (!ctx) return null;
        canvas.className = "yk-view";
        canvas.setAttribute("aria-hidden", "true");
        box.insertBefore(canvas, box.firstChild);
        box.classList.add("is-3d");
        if (opts.back) { back = opts.back; backCtx = back.getContext("2d"); }

        var calm = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        var parts = build(S, still ? 330 : 1500, still ? 60 : 280), boxes = still ? [] : gifts(), night = null;
        var art = S.sprigs(still ? 72 : 152), toys = [], own = null, star = false, list = [], shown = [];
        var yaw = 0, pitch = 0.13, zoom = 1, lift = 0, goal = null, speed = 0, spin = 0, time = 0, last = 0, raf = 0, timer = 0;
        var w = 1, h = 1, ratio = 1, scale = 1, cx = 0, cy = 0, seen = true, dead = false, slow = 0, step = 1, drag = null, moved = false;
        var cw = 1, sw = 0, cp = 1, sp = 0, arrived = null;

        function aim() { cw = Math.cos(yaw); sw = Math.sin(yaw); cp = Math.cos(pitch); sp = Math.sin(pitch); }
        /* Fəza nöqtəsi (x, y, z) → [ekran x, ekran y, miqyas, dərinlik]. */
        function project(x, y, z) {
            var X = x * cw - z * sw, Z = z * cw + x * sw, Yc = y - MID, depth = Z * cp + Yc * sp, s = (scale * FAR) / (FAR - depth);
            return [cx + X * s, cy - (Yc * cp - Z * sp) * s, s, depth];
        }
        function resize() {
            var r = box.getBoundingClientRect();
            w = Math.max(1, Math.round(r.width));
            h = Math.max(1, Math.round(r.height));
            canvas.width = Math.round(w * ratio);
            canvas.height = Math.round(h * ratio);
            if (back) { back.width = w; back.height = h; night = night && night.height === Math.min(700, h) ? night : S.night(Math.min(2400, Math.round(Math.max(w, h) * 2.2)), Math.min(700, h)); }
            draw();
        }

        // ── kadr ────────────────────────────────────────────────────────────
        function branch(p) {
            var S1 = p.sin * cw - p.cos * sw, C1 = p.cos * cw + p.sin * sw;
            if (C1 < -0.35) return null;
            var X = p.r * S1, Z = p.r * C1, Yc = p.y - MID, depth = Z * cp + Yc * sp, s = (scale * FAR) / (FAR - depth);
            var dx = p.out * S1 * p.length * s, dy = (p.down * cp + p.out * C1 * sp) * p.length * s;
            return {p: p, key: (p.r + p.length * p.out) * C1 + 0.16 * p.y, x: cx + X * s, y: cy - (Yc * cp - Z * sp) * s, s: s, dx: dx, dy: dy, S1: S1, C1: C1};
        }
        function point(p, extra) {
            var C1 = p.cos * cw + p.sin * sw;
            if (C1 < -0.12) return null;
            var at = project(p.sin * p.r, p.y, p.cos * p.r);
            return {p: p, key: (p.r + extra) * C1 + 0.16 * p.y, x: at[0], y: at[1], s: at[2], C1: C1};
        }
        function drawBranch(o) {
            var p = o.p, len = Math.hypot(o.dx, o.dy) || 1, wide = p.length * o.s * 0.8 * (0.62 + 0.38 * Math.abs(o.C1));
            // Üzümüzə baxan budaq qısalır, amma iynələri dərinə getdiyi üçün tam itmir.
            var long = Math.max(len, p.length * o.s * 0.5), ux = o.dx / len, uy = o.dy / len;
            var light = clamp((0.26 + 0.52 * o.C1 - 0.3 * o.S1 + 0.16 * p.y) * p.shade, 0, 1);
            var img = art[p.shape][Math.round(light * (S.LEVELS - 1))], k = ratio;
            ctx.setTransform((ux * long * k) / img.width, (uy * long * k) / img.width, (-uy * wide * p.flip * k) / img.height, (ux * wide * p.flip * k) / img.height, o.x * k, o.y * k);
            ctx.drawImage(img, 0, -img.height / 2);
        }
        function plain() { ctx.setTransform(ratio, 0, 0, ratio, 0, 0); }
        function stamp(img, x, y, size) { ctx.drawImage(img, x - size / 2, y - size / 2, size, size); }

        function ground() {
            var at = project(0, 0, 0), rx = at[2] * 0.66, ry = rx * Math.max(0.13, sp * 1.05);
            ctx.save();
            ctx.translate(at[0], at[1]);
            ctx.scale(1, ry / rx);
            var g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            g.addColorStop(0, "rgba(60,50,48,.95)"); g.addColorStop(0.25, "rgba(196,168,140,.95)"); g.addColorStop(0.5, "rgba(214,212,222,.85)"); g.addColorStop(0.78, "rgba(150,172,208,.45)"); g.addColorStop(1, "rgba(120,150,200,0)");
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill();
            ctx.restore();
        }
        function core() {
            var i, at, half, left = [], g = ctx.createLinearGradient(0, project(0, TOP, 0)[1], 0, project(0, LOW, 0)[1]);
            at = project(0, 0, 0);
            var top = project(0, 0.3, 0), tw = at[2] * 0.032, bark = ctx.createLinearGradient(at[0] - tw, 0, at[0] + tw, 0);
            bark.addColorStop(0, "#2a190d"); bark.addColorStop(0.4, "#7a5231"); bark.addColorStop(1, "#22140a");
            ctx.fillStyle = bark;
            ctx.fillRect(at[0] - tw, top[1], tw * 2, at[1] - top[1]);
            g.addColorStop(0, "#0a2417"); g.addColorStop(1, "#04100b");
            ctx.fillStyle = g;
            ctx.beginPath();
            for (i = 0; i <= 10; i++) {
                at = project(0, height(i / 10), 0);
                half = radius(i / 10) * 0.8 * at[2];
                ctx.lineTo(at[0] + half, at[1]);
                left.push([at[0] - half, at[1]]);
            }
            left.reverse().forEach(function (p) { ctx.lineTo(p[0], p[1]); });
            ctx.fill();
        }
        function gift(b) {
            var c = Math.cos(b.turn), s = Math.sin(b.turn);
            function at(u, v, y) { var x = u * b.w, z = v * b.d; return project(b.x + x * c + z * s, y * b.h, b.z - x * s + z * c); }
            function quad(points, tone) {
                ctx.fillStyle = tone;
                ctx.beginPath();
                points.forEach(function (p) { ctx.lineTo(p[0], p[1]); });
                ctx.fill();
            }
            [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(function (n) {
                var nx = (n[0] * c + n[1] * s), nz = (-n[0] * s + n[1] * c), face = nz * cw + nx * sw;
                if (face <= 0.02) return;
                var k = 0.5 + 0.5 * face;
                function side(t, y) { return n[0] ? at(n[0], t, y) : at(t, n[1], y); }
                quad([side(-1, 0), side(1, 0), side(1, 1), side(-1, 1)], mixDark(b.paper[0], k));
                quad([side(-0.16, 0), side(0.16, 0), side(0.16, 1), side(-0.16, 1)], mixDark(b.paper[1], k));
            });
            quad([at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)], mixDark(b.paper[0], 1.0));
            quad([at(-0.16, -1, 1), at(0.16, -1, 1), at(0.16, 1, 1), at(-0.16, 1, 1)], mixDark(b.paper[1], 1));
            quad([at(-1, -0.16, 1), at(1, -0.16, 1), at(1, 0.16, 1), at(-1, 0.16, 1)], mixDark(b.paper[1], 1));
            var knot = at(0, 0, 1), r = knot[2] * 0.011;
            ctx.strokeStyle = b.paper[1];
            ctx.lineWidth = Math.max(1.2, r * 0.55);
            ctx.beginPath(); ctx.ellipse(knot[0] - r, knot[1] - r * 0.8, r, r * 0.6, 0.5, 0, TAU); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(knot[0] + r, knot[1] - r * 0.8, r, r * 0.6, -0.5, 0, TAU); ctx.stroke();
        }
        function topStar() {
            var at = project(0, TOP + 0.045, 0), R = at[2] * 0.075, sway = Math.cos(calm || still ? 0.2 : Math.sin(time * 0.5) * 0.6), i;
            function tip(n) { var r = n % 2 ? R * 0.42 : R, a = (n * Math.PI) / 5; return [at[0] + Math.sin(a) * r * sway, at[1] - Math.cos(a) * r]; }
            if (star) {
                ctx.globalCompositeOperation = "lighter";
                stamp(S.glow(), at[0], at[1], R * (5.4 + 0.5 * Math.sin(time * 1.7)));
                ctx.globalCompositeOperation = "source-over";
                for (i = 0; i < 10; i++) {
                    var a = tip(i), b = tip(i + 1);
                    ctx.fillStyle = i % 2 ? (i < 5 ? "#c98a1c" : "#f3c04a") : (i < 5 ? "#ffe28a" : "#fff2bd");
                    ctx.beginPath(); ctx.moveTo(at[0], at[1]); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.closePath(); ctx.fill();
                }
                return;
            }
            ctx.strokeStyle = "rgba(255,233,168,.8)";
            ctx.lineWidth = Math.max(1, R * 0.07);
            ctx.setLineDash([R * 0.2, R * 0.14]);
            ctx.beginPath();
            for (i = 0; i < 10; i++) ctx.lineTo(tip(i)[0], tip(i)[1]);
            ctx.closePath(); ctx.stroke();
            ctx.setLineDash([]);
        }
        function draw() {
            if (dead) return;
            var i, o, p;
            aim();
            scale = Math.min(h / (still ? 1.34 : 1.3), w / 0.98) * zoom;
            cx = w / 2;
            // Yaxınlaşanda `lift` ilə yuxarı-aşağı gedilir; adi halda yolka tam görünür.
            cy = h * (still ? 0.53 : 0.525) + lift * scale;
            if (backCtx && night) {
                var nw = night.width * (h / night.height), shift = (((yaw / TAU) * nw) % nw + nw) % nw;
                for (var x = -shift; x < w; x += nw) backCtx.drawImage(night, x, (pitch - 0.13) * -h * 0.25, nw + 1, h * 1.12);
            }
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            plain();
            ground();
            boxes.forEach(function (b) { b.z1 = b.z * cw + b.x * sw; });
            boxes.sort(function (a, b) { return a.z1 - b.z1; });
            boxes.forEach(function (b) { if (b.z1 < 0) gift(b); });
            core();
            list.length = 0;
            for (i = 0; i < parts.length; i += parts[i].type ? 1 : step) {
                p = parts[i];
                o = p.type ? point(p, p.type === 1 ? 0.03 : 0.02) : branch(p);
                if (o) list.push(o);
            }
            shown.length = 0;
            for (i = 0; i < toys.length; i++) {
                o = point(toys[i], 0.05);
                if (o) { list.push(o); shown.push(o); }
            }
            list.sort(function (a, b) { return a.key - b.key; });
            var size = toySize(), beadSize, mode = 0;
            for (i = 0; i < list.length; i++) {
                o = list[i];
                p = o.p;
                if (p.type === 0) { if (mode === 2) ctx.globalAlpha = 1; mode = 1; drawBranch(o); continue; }
                if (mode === 1) plain();
                mode = 2;
                if (p.type === 1) {
                    ctx.globalCompositeOperation = "lighter";
                    ctx.globalAlpha = clamp(0.35 + o.C1, 0, 1) * (still || calm ? 0.85 : 0.68 + 0.32 * Math.sin(time * p.pace * 2 + p.phase));
                    stamp(S.lamp(p.tone), o.x, o.y, Math.max(7, o.s * 0.078));
                    ctx.globalCompositeOperation = "source-over";
                    ctx.globalAlpha = 1;
                } else if (p.type === 2) {
                    beadSize = o.s * 0.0095;
                    if (beadSize > 1.5) stamp(S.bead(), o.x, o.y, beadSize);
                } else {
                    var r = o.s * size * p.k;
                    stamp(S.toy(p.item[2], p.item[3], r * ratio > 20 ? 128 : 48), o.x, o.y + r * 0.6, r / 0.3);
                }
            }
            plain();
            ctx.globalAlpha = 1;
            boxes.forEach(function (b) { if (b.z1 >= 0) gift(b); });
            topStar();
            mine(size);
        }
        /* Öz oyuncağım həmişə budaqların önündədir və halqa ilə seçilir. */
        function mine(size) {
            var o = own && point(own, 0.1);
            if (!o || o.C1 < 0.02) return;
            var r = Math.max(o.s * size * 1.35, still ? 4.5 : 10), y = o.y + r * 0.5;
            stamp(S.toy(own.kind, own.color, 128), o.x, y, r / 0.3);
            ctx.strokeStyle = "rgba(255,255,255," + (still || calm ? 0.9 : 0.65 + 0.3 * Math.sin(time * 2.4)).toFixed(2) + ")";
            ctx.lineWidth = Math.max(1.3, r * 0.12);
            ctx.setLineDash([r * 0.5, r * 0.35]);
            ctx.beginPath(); ctx.arc(o.x, y, r * 1.7, 0, TAU); ctx.stroke();
            ctx.setLineDash([]);
        }
        /* Oyuncağın radiusu: yolka böyükdür, oyuncaq çoxaldıqca kiçilir ki, minlərləsi yan-yana sığsın. */
        function toySize() {
            var n = toys.length, k = still ? 1.35 : 1;
            return k * (n <= 120 ? 0.021 : n <= 600 ? 0.0175 : n <= 2000 ? 0.0135 : n <= 5000 ? 0.0105 : 0.0082);
        }

        // ── dövr ────────────────────────────────────────────────────────────
        function frame(now) {
            raf = 0;
            if (dead) return;
            if (!canvas.isConnected) return destroy();
            var dt = clamp((now - last) / 1000, 0, 0.12);
            last = now;
            time += dt;
            var there = null;
            if (goal !== null) {
                var turn = Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw));
                yaw += turn * (calm ? 1 : Math.min(1, dt * 5));
                if (Math.abs(turn) < 0.004) { goal = null; there = arrived; arrived = null; }
            } else if (!drag) {
                yaw += speed * dt;
                speed *= Math.exp(-dt * 2.6);
                if (spin > 0) { yaw += 0.16 * dt; spin -= dt; }
            }
            var began = window.performance.now();
            draw();
            if (there) there();
            // Zəif cihaz: kadr ağırdırsa əvvəl dəqiqlik, sonra budaqların sayı azaldılır.
            slow = window.performance.now() - began > 24 ? slow + 1 : Math.max(0, slow - 1);
            if (slow > 8) {
                slow = 0;
                if (ratio > 1) { ratio = Math.max(1, ratio - 0.5); resize(); } else if (step < 2) step = 2;
            }
            wake();
        }
        function busy() { return goal !== null || drag || Math.abs(speed) > 0.02 || (spin > 0 && !calm); }
        function wake() {
            if (raf || timer || dead || still || !seen || document.hidden || (calm && !busy())) return;
            // Hərəkətdə ≈30 kadr; dayanıqda yalnız lampalar sayrışır — ≈8 kadr.
            timer = window.setTimeout(function () { timer = 0; raf = window.requestAnimationFrame(frame); }, busy() ? 16 : 110);
        }
        function poke() {
            if (still) return draw();
            if (timer) { window.clearTimeout(timer); timer = 0; }
            if (!raf && !dead) { last = window.performance.now(); raf = window.requestAnimationFrame(frame); }
        }

        // ── barmaq, siçan ───────────────────────────────────────────────────
        var fingers = {}, pinch = 0, held = null;
        function spread() {
            var k = Object.keys(fingers);
            return k.length < 2 ? 0 : Math.hypot(fingers[k[0]].x - fingers[k[1]].x, fingers[k[0]].y - fingers[k[1]].y);
        }
        function down(e) {
            fingers[e.pointerId] = {x: e.clientX, y: e.clientY};
            if (held) return;
            if (opts.grab && Object.keys(fingers).length === 1 && api.onOwn(e) && opts.grab.start()) {
                held = {id: e.pointerId, x: e.clientX, y: e.clientY};
                moved = false; goal = null; speed = 0; spin = 0;
                if (box.setPointerCapture) { try { box.setPointerCapture(e.pointerId); } catch (err) { /* göstərici artıq buraxılıb */ } }
                return;
            }
            pinch = spread();
            drag = pinch ? null : {x: e.clientX, y: e.clientY, far: 0, at: e.timeStamp};
            moved = !!pinch;
            arrived = null; goal = null; speed = 0; spin = 0;
        }
        function move(e) {
            if (!fingers[e.pointerId]) return;
            fingers[e.pointerId] = {x: e.clientX, y: e.clientY};
            if (held) return held.id === e.pointerId ? carry(e) : undefined;
            if (pinch) { var next = spread(); if (next) { api.zoom(next / pinch); pinch = next; } return; }
            if (!drag) return;
            var dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(8, e.timeStamp - drag.at) / 1000, k = 4.4 / Math.max(320, w);
            drag = {x: e.clientX, y: e.clientY, far: drag.far + Math.abs(dx) + Math.abs(dy), at: e.timeStamp};
            if (drag.far < 7) return;
            if (!moved && box.setPointerCapture) { try { box.setPointerCapture(e.pointerId); } catch (err) { /* göstərici artıq buraxılıb */ } }
            moved = true;
            yaw -= dx * k;
            if (zoom > 1.05) lift = clamp(lift + dy / scale, -liftMax(), liftMax());
            else if (e.pointerType !== "touch") pitch = clamp(pitch + dy * k * 0.4, 0.02, 0.5);
            speed = calm ? 0 : clamp((-dx * k) / dt, -4, 4);
            poke();
        }
        /* Öz oyuncağımı aparıram: budaqdan-budağa gedir, yolkanın kənarına çatanda yolka özü dönür. */
        function carry(e) {
            if (!moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 5) return;
            moved = true;
            var spot = api.pick(e);
            if (!spot) return;
            var side = Math.atan2(Math.sin(angleOf(geo, spot.x, spot.y) - yaw), Math.cos(angleOf(geo, spot.x, spot.y) - yaw));
            if (Math.abs(side) > 1.1) yaw += side > 0 ? 0.045 : -0.045;
            opts.grab.move(spot);
        }
        /* Oyuncağın üstündən başlayan toxunuş səhifəni sürüşdürmür. */
        function touchStart(e) { if (opts.grab && e.touches.length === 1 && api.onOwn(e.touches[0]) && e.cancelable) e.preventDefault(); }
        function liftMax() { return 0.62 * (1 - 1 / zoom); }
        function up(e) {
            delete fingers[e.pointerId];
            if (held) {
                if (held.id !== e.pointerId) return;
                held = null;
                opts.grab.end(moved && e.type !== "pointercancel");
                return poke();
            }
            if (drag && e.timeStamp - drag.at > 90) speed = 0;
            drag = null;
            if (!Object.keys(fingers).length) pinch = 0;
            poke();
        }
        function wheel(e) {
            // Səhifənin sürüşməsinə mane olmur: yalnız Ctrl / çimdikləmə ilə.
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            api.zoom(Math.exp(-e.deltaY * 0.01));
        }
        var events = {pointerdown: down, pointermove: move, pointerup: up, pointercancel: up}, sizes = null, sight = null;

        function destroy() {
            if (dead) return;
            dead = true;
            window.cancelAnimationFrame(raf);
            window.clearTimeout(timer);
            if (sizes) sizes.disconnect();
            if (sight) sight.disconnect();
            Object.keys(events).forEach(function (n) { box.removeEventListener(n, events[n]); });
            box.removeEventListener("wheel", wheel);
            box.removeEventListener("touchstart", touchStart);
            document.removeEventListener("visibilitychange", wake);
        }
        function local(e) { var r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
        function node(x, y, item) {
            var a = angleOf(geo, x, y), g = level(y), v = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
            return {type: 3, sin: Math.sin(a), cos: Math.cos(a), r: radius(g) * 1.05 + 0.006, y: height(g), item: item, k: 0.88 + 0.24 * v};
        }

        function touch(at, wide, over) {
            for (var d = 0.6; d > -0.6; d -= 0.008) {
                var s = (scale * FAR) / (FAR - d), X = (at[0] - cx) / s, Yp = (cy - at[1]) / s, y = Yp * cp + d * sp + MID, Z = d * cp - Yp * sp, g = (TOP - y) / (TOP - LOW);
                if (g >= 0.06 - over && g <= 1 + over && Math.hypot(X, Z) <= radius(g) * wide) return spotOf(geo, Math.atan2(X, Z) + yaw, MIN_Y + g * SPAN_Y);
            }
            return null;
        }

        var api = {
            /* Oyuncaqlar; `skip` — çəkilməyən bir sətir (öz köhnə yerim), `mineSpot` — vurğulanan oyuncaq. */
            set: function (scene, mineSpot, skip) {
                var skipped = false;
                toys = [];
                (scene.items || []).forEach(function (it) {
                    if (skip && !skipped && it[0] === skip.x && it[1] === skip.y && it[2] === skip.kind && it[3] === skip.color) { skipped = true; return; }
                    toys.push(node(it[0], it[1], it));
                });
                own = null;
                if (mineSpot) { own = node(mineSpot.x, mineSpot.y, null); own.kind = mineSpot.kind; own.color = mineSpot.color; }
                poke();
            },
            star: function (on) { star = !!on; poke(); },
            /* Toxunulan budaq → {x, y} (tor) və ya null. */
            pick: function (e) {
                var at = local(e);
                aim();
                // Budaqların ucu yolkanın gövdəsindən kənara çıxır: dəqiq tapılmasa, ən yaxın budaq götürülür.
                return touch(at, 1.06, 0.03) || touch(at, 1.38, 0.06);
            },
            /* Göstərici öz oyuncağımın üstündədirmi. */
            onOwn: function (e) {
                aim();
                var o = own && point(own, 0.1), at = local(e), r = o && Math.max(o.s * toySize() * 1.35, 10);
                return !!o && o.C1 > 0.02 && Math.hypot(o.x - at[0], o.y + r * 0.5 - at[1]) <= Math.max(r * 1.8, 24);
            },
            /* Torun yeri → adın lövhəsi üçün ekrandakı yer (faizlə). */
            where: function (x, y) {
                aim();
                var p = node(x, y, null), o = point(p, 0);
                return o && {left: (o.x / w) * 100, top: (o.y / h) * 100};
            },
            /* Göstəricinin altındakı oyuncaq: {item, left, top} və ya null. */
            itemAt: function (e, wide) {
                var at = local(e), best = null, near = Infinity;
                shown.forEach(function (o) {
                    var r = Math.max(wide || 9, o.s * toySize() * 1.5), d = Math.hypot(o.x - at[0], o.y + o.s * toySize() * 0.6 - at[1]);
                    if (o.C1 > 0.1 && d < r && d < near) { near = d; best = o; }
                });
                return best && {item: best.p.item, left: (best.x / w) * 100, top: (best.y / h) * 100};
            },
            /* Kameranı həmin yerə döndərir; `then` — yolka çatanda (istifadəçi özü fırlatsa, çağırılmır). */
            focus: function (x, y, then) { goal = angleOf(geo, x, y); arrived = then || null; speed = 0; spin = 0; if (still) { yaw = goal; goal = null; } poke(); },
            turn: function (by) { arrived = null; goal = (goal === null ? yaw : goal) + by; spin = 0; poke(); },
            zoom: function (times) {
                zoom = clamp(zoom * times, 1, 5);
                lift = clamp(lift, -liftMax(), liftMax());
                box.classList.toggle("is-zoomed", zoom > 1.05);
                poke();
            },
            /* Son toxunuş sürüşdürmə idimi (o halda yer seçilmir). */
            dragged: function () { return moved; },
            angle: function () { return yaw; },
            destroy: destroy
        };

        ratio = Math.min(window.devicePixelRatio || 1, 2);
        spin = calm || still ? 0 : 45;
        resize();
        if (window.ResizeObserver) { sizes = new window.ResizeObserver(resize); sizes.observe(box); }
        if (still) return api;
        Object.keys(events).forEach(function (n) { box.addEventListener(n, events[n]); });
        box.addEventListener("wheel", wheel, {passive: false});
        box.addEventListener("touchstart", touchStart, {passive: false});
        document.addEventListener("visibilitychange", wake);
        if (window.IntersectionObserver) {
            sight = new window.IntersectionObserver(function (entries) { seen = entries[entries.length - 1].isIntersecting; if (seen) poke(); });
            sight.observe(box);
        }
        poke();
        return api;
    }

    /* Klaviatura: sağ-sol yolkanın ətrafı ilə, yuxarı-aşağı hündürlüklə gedir. */
    function step(geo, spot, dx, dy, big) {
        return spotOf(geo, angleOf(geo, spot.x, spot.y) + dx * (big ? 0.5 : 0.14), spot.y + dy * (big ? 40 : 10));
    }

    window.EMSYolka3D = {create: create, spotOf: spotOf, angleOf: angleOf, step: step};
})(window, document);
