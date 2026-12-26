/* «Yeni il yolkası» — 3D yolkanın hazır şəkilləri: iynəli budaq, parlaq oyuncaqlar, lampa işığı, uzaq gecə.
   Hamısı öz çəkdiyimizdir və bir dəfə kətanda hazırlanır; sonra səhnə (view3d.js) onları yalnız yerinə qoyur.
   AJAX-safe: `window.EMSYolkaSprites` bir dəfə yaradılır. */
(function (window, document) {
    "use strict";
    if (window.EMSYolkaSprites) return;

    var TAU = Math.PI * 2, LEVELS = 9, cache = {};

    /* Eyni toxumdan həmişə eyni yolka alınsın deyə sadə təsadüfi ədəd axını. */
    function randomFrom(seed) {
        var a = seed >>> 0;
        return function () {
            a = (a + 0x6d2b79f5) >>> 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function sheet(w, h, paint) {
        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        paint(canvas.getContext("2d"), w, h);
        return canvas;
    }

    /* Küknar budağı: əsas zoğ, yan zoğlar və minlərlə iynə. Dibi solda, ucu sağdadır; hündürlük enin 0.8-i. */
    function sprig(size, rnd) {
        return sheet(size, Math.round(size * 0.8), function (ctx, w, h) {
            var k = size / 512, mid = h / 2;
            ctx.lineCap = "round";
            function needle(x, y, a, len, light) {
                var hue = 104 + rnd() * 44, sat = 26 + rnd() * 24, lum = 13 + light * 22 + rnd() * rnd() * 26;
                ctx.strokeStyle = "hsl(" + hue + "," + sat + "%," + lum + "%)";
                ctx.lineWidth = (2 + rnd() * 1.4) * k;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.6, y + Math.sin(a) * len * 0.6, x + Math.cos(a + 0.14) * len, y + Math.sin(a + 0.14) * len);
                ctx.stroke();
            }
            function twig(x, y, angle, length, bend, thick) {
                var steps = Math.max(8, Math.round(length / (6 * k))), i, s, p, len, spread;
                function at(share) {
                    var a = angle + bend * share;
                    return [x + Math.cos(a) * length * share, y + Math.sin(a) * length * share, a];
                }
                ctx.strokeStyle = "#4a3521";
                ctx.lineWidth = thick * k;
                ctx.beginPath();
                ctx.moveTo(x, y);
                for (i = 1; i <= 8; i++) { p = at(i / 8); ctx.lineTo(p[0], p[1]); }
                ctx.stroke();
                for (i = 0; i < steps; i++) {
                    s = i / steps;
                    p = at(s);
                    len = (31 - 10 * s) * k * (0.8 + rnd() * 0.4);
                    spread = 0.95 - 0.45 * s;
                    needle(p[0], p[1], p[2] - spread - (rnd() - 0.5) * 0.4, len, 0.2 + 0.8 * s);
                    needle(p[0], p[1], p[2] + spread + (rnd() - 0.5) * 0.4, len, 0.2 + 0.8 * s);
                    if (i % 2) needle(p[0], p[1], p[2] + (rnd() - 0.5) * 0.9, len * 0.75, 0.5 + 0.5 * s);
                }
                p = at(1);
                for (i = 0; i < 7; i++) needle(p[0], p[1], p[2] + (rnd() - 0.5) * 1.3, 18 * k, 1);
            }
            for (var i = 0; i < 7; i++) {
                var s = 0.08 + i * 0.125, x = (14 + 450 * s) * k, reach = (195 - 150 * s) * k * (0.85 + rnd() * 0.25);
                twig(x, mid, -(0.86 - 0.2 * s + rnd() * 0.12), reach, 0.3, 3.4);
                twig(x + 10 * k, mid, 0.86 - 0.2 * s + rnd() * 0.12, reach, -0.3, 3.4);
            }
            twig(4 * k, mid, 0, 474 * k, 0.02, 6);
        });
    }

    /* Budağın işıqlanma pillələri: 0 — kölgədə, sonuncu — tam işıqda. [forma][pillə] */
    function sprigs(size) {
        var key = "sprig" + size;
        if (cache[key]) return cache[key];
        var rnd = randomFrom(2027), out = [];
        for (var shape = 0; shape < 2; shape++) {
            var master = sprig(size * 2, rnd), row = [];
            for (var level = 0; level < LEVELS; level++) row.push(lit(master, size, level / (LEVELS - 1)));
            out.push(row);
        }
        return (cache[key] = out);
    }
    function lit(master, size, share) {
        return sheet(size, Math.round(size * 0.8), function (ctx, w, h) {
            ctx.drawImage(master, 0, 0, w, h);
            ctx.globalCompositeOperation = "source-atop";
            ctx.fillStyle = "rgba(3,14,14," + (0.84 * Math.pow(1 - share, 1.25)).toFixed(3) + ")";
            ctx.fillRect(0, 0, w, h);
            // Dibi yolkanın içindədir — kölgədə; ucları isti işıq tutur.
            var deep = ctx.createLinearGradient(0, 0, w, 0);
            deep.addColorStop(0, "rgba(2,10,10,.82)");
            deep.addColorStop(0.62, "rgba(2,10,10,0)");
            ctx.fillStyle = deep;
            ctx.fillRect(0, 0, w, h);
            var warm = ctx.createLinearGradient(0, 0, w, 0);
            warm.addColorStop(0.35, "rgba(255,206,120,0)");
            warm.addColorStop(1, "rgba(255,206,120," + (0.26 * share).toFixed(3) + ")");
            ctx.fillStyle = warm;
            ctx.fillRect(0, 0, w, h);
        });
    }

    var BALLS = [
        ["#ffb3a8", "#d31f2b", "#6d0610"], ["#fff3c4", "#e3a322", "#6f4300"], ["#bfe0ff", "#1f66cf", "#0a2560"],
        ["#c4f7d4", "#17904f", "#053d22"], ["#ecd9ff", "#7f3fcb", "#321063"], ["#ffffff", "#b4c0cc", "#4a5866"]
    ];

    /* Bir oyuncağın həcmli şəkli (kvadrat; mərkəzi ortada, radiusu tərəfin 0.3-ü). */
    function toy(kind, color, size) {
        var key = "toy" + kind + "/" + color + "/" + size;
        if (cache[key]) return cache[key];
        var c = BALLS[color] || BALLS[0], flat = window.EMSYolka;
        return (cache[key] = sheet(size, size, function (ctx) {
            var m = size / 2, r = size * 0.3, g;
            if (flat) flat.draw(ctx, kind, color, m, m, r, true);
            ctx.globalCompositeOperation = "source-atop";
            if (kind === 0 || kind === 6) {
                // Şüşə kürə: işıqlı nöqtə, əsas rəng, tünd kənar və aşağıdan qayıdan isti işıq.
                g = ctx.createRadialGradient(m - r * 0.38, m - r * 0.42, r * 0.04, m, m, r * 1.02);
                g.addColorStop(0, c[0]); g.addColorStop(0.32, c[1]); g.addColorStop(1, c[2]);
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(m, m, r, 0, TAU); ctx.fill();
                g = ctx.createRadialGradient(m + r * 0.3, m + r * 0.62, 0, m + r * 0.3, m + r * 0.62, r * 0.55);
                g.addColorStop(0, "rgba(255,196,110,.5)"); g.addColorStop(1, "rgba(255,196,110,0)");
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(m, m, r * 0.96, 0, TAU); ctx.fill();
            } else {
                g = ctx.createLinearGradient(m - r * 1.1, m - r, m + r * 1.1, m + r);
                g.addColorStop(0, "rgba(255,255,255,.34)"); g.addColorStop(0.42, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(6,8,30,.52)");
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, size, size);
            }
            if (kind === 0 || kind === 1 || kind === 6) {
                ctx.globalCompositeOperation = "source-over";
                g = ctx.createRadialGradient(m - r * 0.36, m - r * 0.4, 0, m - r * 0.36, m - r * 0.4, r * 0.3);
                g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(0.4, "rgba(255,255,255,.5)"); g.addColorStop(1, "rgba(255,255,255,0)");
                ctx.fillStyle = g;
                ctx.fillRect(m - r, m - r, r, r);
            }
        }));
    }

    function halo(key, size, stops) {
        return cache[key] || (cache[key] = sheet(size, size, function (ctx) {
            var m = size / 2, g = ctx.createRadialGradient(m, m, 0, m, m, m);
            stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, size, size);
        }));
    }
    var LAMPS = ["255,196,104", "255,196,104", "255,206,130", "255,92,76", "96,160,255", "120,235,150"];
    /* Yanan lampa: ağ nüvə və budaqlara yayılan rəngli işıq. */
    function lamp(n) {
        var tone = LAMPS[n % LAMPS.length];
        return halo("lamp" + (n % LAMPS.length), 64, [[0, "rgba(255,255,255,1)"], [0.07, "rgba(255,252,235,1)"], [0.13, "rgba(" + tone + ",.75)"], [0.35, "rgba(" + tone + ",.2)"], [1, "rgba(" + tone + ",0)"]]);
    }
    function glow() { return halo("glow", 256, [[0, "rgba(255,226,150,.75)"], [0.25, "rgba(255,196,100,.28)"], [1, "rgba(255,180,80,0)"]]); }
    function bead() { return halo("bead", 16, [[0, "#fff4cf"], [0.35, "#e2b250"], [0.8, "#7c5412"], [1, "rgba(80,50,10,0)"]]); }

    /* Uzaq gecə: ulduzlar, dumanlı meşə və fokusdan çıxmış şəhər işıqları. Sağ kənar sol kənara bitişir. */
    function night(w, h) {
        return sheet(w, h, function (ctx) {
            var rnd = randomFrom(31), horizon = h * 0.7, i, n, g;
            g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, "#050c20"); g.addColorStop(0.45, "#0f2348"); g.addColorStop(0.7, "#30497a"); g.addColorStop(0.72, "#5f769c"); g.addColorStop(1, "#1c2d4e");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            for (i = 0; i < 160; i++) {
                ctx.fillStyle = "rgba(225,235,255," + (0.15 + rnd() * 0.55).toFixed(2) + ")";
                ctx.fillRect(rnd() * w, rnd() * h * 0.5, 1 + rnd(), 1 + rnd());
            }
            [["#2a4068", 0.08, 90], ["#1b2e50", 0.105, 70], ["#101f3a", 0.135, 50]].forEach(function (layer, row) {
                ctx.fillStyle = layer[0];
                for (i = 0; i < layer[2]; i++) {
                    var x = ((i + rnd() * 0.8) / layer[2]) * w, tall = h * layer[1] * (0.55 + rnd() * 0.75), base = horizon + h * 0.012 * (row + 1);
                    [0, w, -w].forEach(function (shift) {
                        for (n = 0; n < 5; n++) {
                            var top = base - tall + (n * tall) / 6, wide = tall * 0.26 * (0.3 + n * 0.18);
                            ctx.beginPath(); ctx.moveTo(x + shift, top); ctx.lineTo(x + shift + wide, top + tall / 3.2); ctx.lineTo(x + shift - wide, top + tall / 3.2); ctx.fill();
                        }
                    });
                }
            });
            ctx.globalCompositeOperation = "lighter";
            var tones = ["255,190,96", "255,214,150", "255,150,80", "130,180,255", "255,110,100", "150,235,180"];
            for (i = 0; i < 90; i++) {
                var bx = rnd() * w, by = horizon - rnd() * rnd() * h * 0.13, br = h * (0.006 + rnd() * 0.018), tone = tones[Math.floor(Math.pow(rnd(), 1.6) * 6)], a = 0.1 + rnd() * 0.22;
                ctx.fillStyle = "rgba(" + tone + "," + a.toFixed(2) + ")";
                [0, w, -w].forEach(function (shift) { ctx.beginPath(); ctx.arc(bx + shift, by, br, 0, TAU); ctx.fill(); });
            }
        });
    }

    window.EMSYolkaSprites = {LEVELS: LEVELS, randomFrom: randomFrom, sprigs: sprigs, toy: toy, lamp: lamp, glow: glow, bead: bead, night: night};
})(window, document);
