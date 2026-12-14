/* live_avatar_species.js — əlavə avatar növləri (sahib 2026-12-15: «Yeni ikonlar əlavə et live exam-ə.
 * Dinozavr olsun, tısbağa və s., bu əjdaha və s. — userlərin seçdiyi ikon üçün»).
 *
 * KLASSİK skript, live_avatar_renderer.js-dən SONRA yüklənir. `window.LiveAvatarSpeciesMore[növ]` =
 * `(palette, helpers) => art` — renderer bunu öz SPECIES cədvəlində tapmayanda çağırır və ortaq
 * köməkçiləri (`sw`, `pair`, `limb`, `eyes`, `cheeks`, `mouthW`, `headEllipse`, `bodyParts`) ötürür.
 * Rəsm orijinaldır (140×140 ortaq skelet: baş 70/57, gövdə 86…131, qollar 53/87·97); id / xarici
 * resurs yoxdur. Növə xas hissələr: .lva-spikes .lva-roar (dinozavr), .lva-wing .lva-flame (əjdaha),
 * .lva-shell (tısbağa), .lva-tuft (bayquş), .lva-fin (köpək balığı) — hərəkətləri live_avatar_species.css-də. */
(function () {
    "use strict";

    const ROAR = '<g class="lva-roar"><path d="M90 73 q6 4 0 9 M96 69 q9 8 0 17 M102 65 q12 12 0 25" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/></g>';
    const FLAME =
        '<g class="lva-flame"><path d="M80 78 C92 72 104 74 117 67 C111 75 119 79 130 80 C119 84 111 86 117 95 C104 88 92 90 80 84 Z" fill="#ff9f1c" stroke="#c2410c" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M83 80 C93 77 101 78 109 76 C105 80 109 82 116 82 C107 84 99 86 83 83 Z" fill="#ffe066"/></g>';

    const species = {
        dinosaur(p, h) {
            return {
                back: `<g class="lva-spikes"><path d="M46 34 L43 19 L57 28 Z M59 27 L61 11 L71 24 Z M74 24 L83 10 L85 28 Z M88 29 L99 19 L96 35 Z" fill="${p.extra}" ${h.sw(p.line, 2.6)}/></g>`,
                head:
                    `<path d="M33 58 C33 37 49 25 70 25 C91 25 107 37 107 58 C107 70 104 79 97 85 C89 91 80 92.5 70 92.5 C60 92.5 51 91 43 85 C36 79 33 70 33 58 Z" fill="${p.main}" ${h.sw(p.line)}/>` +
                    `<ellipse cx="70" cy="76" rx="22" ry="13" fill="${p.light}"/>` +
                    `<circle cx="47" cy="44" r="3" fill="${p.dark}" opacity=".55"/><circle cx="93" cy="42" r="3.6" fill="${p.dark}" opacity=".55"/><circle cx="86" cy="34" r="2.2" fill="${p.dark}" opacity=".55"/>`,
                face: (a) =>
                    h.eyes(a) +
                    h.cheeks("#ff8fab", 70, 28) +
                    `<circle cx="64" cy="70" r="1.7" fill="${p.line}"/><circle cx="76" cy="70" r="1.7" fill="${p.line}"/>` +
                    `<path class="lva-mouth" d="M57 77.5 Q70 90 83 77.5 Q70 82 57 77.5 Z" fill="#7f1d1d" ${h.sw(p.line, 2.4)}/>` +
                    `<path d="M61 79.2 l2.5 3.4 l2.5 -2.8 Z M74 79.8 l2.5 2.8 l2.5 -3.4 Z" fill="#fff"/>` +
                    ROAR,
                tail:
                    `<path d="M86 120 C100 126 116 122 126 106 C127 103 124 101 121 103 C112 110 101 111 90 107 Z" fill="${p.main}" ${h.sw(p.line)}/>` +
                    `<path d="M103 112 L107 102 L112 110 Z M115 107 L121 98 L123 107 Z" fill="${p.extra}" ${h.sw(p.line, 2)}/>`,
                body: { belly: p.light, foot: p.dark, paw: p.main },
            };
        },
        dragon(p, h) {
            const b = h.bodyParts(p, { belly: p.light, foot: p.dark, paw: p.main });
            const wing =
                `<path d="M55 97 C45 84 31 75 15 75 C20 81 21 88 19 94 C25 92 31 94 34 99 C37 96 42 96 46 100 C49 99 52 99 55 100 Z" fill="${p.dark}" ${h.sw(p.line, 2.8)}/>` +
                `<path d="M50 96 C42 89 32 84 22 81 M46 98 C41 95 36 94 31 94" fill="none" stroke="${p.main}" stroke-width="2" stroke-linecap="round"/>`;
            return {
                back: `<path d="M63 27 L70 15 L77 27 Z" fill="${p.extra}" ${h.sw(p.line, 2.4)}/>`,
                ears: h.pair("lva-ear", `<path d="M47 37 C42 27 41 18 44 9 C49 15 54 22 57 31 Z" fill="${p.inner}" ${h.sw(p.line, 2.6)}/>`),
                head:
                    h.headEllipse(p, 36, 32, 57) +
                    `<ellipse cx="70" cy="75" rx="20" ry="12" fill="#ffffff" opacity=".28"/>` +
                    `<path d="M35 60 L24 55 L34 67 Z M105 60 L116 55 L106 67 Z" fill="${p.extra}" ${h.sw(p.line, 2.2)}/>`,
                face: (a) =>
                    h.eyes(a) +
                    h.cheeks(p.extra, 70, 27) +
                    `<circle cx="64" cy="69" r="1.7" fill="${p.line}"/><circle cx="76" cy="69" r="1.7" fill="${p.line}"/>` +
                    h.mouthW(p.line, 76) +
                    `<path d="M73.5 78.5 l2 4 l2 -4 Z" fill="#fff" ${h.sw(p.line, 1.2)}/>` +
                    FLAME,
                tail:
                    h.limb("M86 121 C104 128 120 124 124 110 C126 103 121 98 115 99", p.main, p.line, 7) +
                    `<path d="M112 101 L104 89 L121 93 Z" fill="${p.extra}" ${h.sw(p.line, 2.4)}/>`,
                torso: `<g class="lva-wings">${h.pair("lva-wing", wing)}</g>${b.feet}${b.torso}`,
                arms: b.arms,
            };
        },
        turtle(p, h) {
            const b = h.bodyParts(p, { foot: p.main, paw: p.main });
            const shell =
                `<g class="lva-body lva-shell"><path d="M39 113 C39 92 53 83 70 83 C87 83 101 92 101 113 C101 125 89 131 70 131 C51 131 39 125 39 113 Z" fill="${p.dark}" ${h.sw(p.line)}/>` +
                `<path d="M70 93 L81 99.5 L81 112.5 L70 119 L59 112.5 L59 99.5 Z" fill="${p.extra}" ${h.sw(p.line, 2)}/>` +
                `<path d="M59 99.5 L47 96 M81 99.5 L93 96 M59 112.5 L46 118 M81 112.5 L94 118 M70 119 L70 130 M70 93 L70 84" fill="none" ${h.sw(p.line, 2)}/>` +
                `<path d="M41 116 Q70 128 99 116" fill="none" stroke="${p.inner}" stroke-width="3" stroke-linecap="round"/></g>`;
            return {
                head:
                    h.headEllipse(p, 31, 28, 59) +
                    `<ellipse cx="70" cy="76" rx="15" ry="8" fill="${p.light}"/><circle cx="50" cy="46" r="3" fill="${p.dark}" opacity=".5"/><circle cx="91" cy="48" r="3.6" fill="${p.dark}" opacity=".5"/>`,
                face: (a) => h.eyes(a) + h.cheeks("#ff9db5", 71, 22) + h.mouthW(p.line, 74),
                anchor: { eyeL: [58, 58], eyeR: [82, 58], top: 31, eyeScale: 0.95 },
                tail: `<path d="M97 121 L110 125 L99 128 Z" fill="${p.main}" ${h.sw(p.line, 2.4)}/>`,
                torso: `${b.feet}${shell}`,
                arms: b.arms,
            };
        },
        owl(p, h) {
            return {
                ears: h.pair("lva-ear", `<g class="lva-tuft"><path d="M40 41 C35 31 35 22 39 13 C46 19 52 27 56 35 Z" fill="${p.dark}" ${h.sw(p.line, 2.6)}/></g>`),
                head:
                    h.headEllipse(p, 37, 33, 57) +
                    `<circle cx="55" cy="58" r="15.5" fill="${p.light}"/><circle cx="85" cy="58" r="15.5" fill="${p.light}"/>` +
                    `<path d="M44 42 Q55 36 66 41 M74 41 Q85 36 96 42" fill="none" stroke="${p.dark}" stroke-width="3.2" stroke-linecap="round"/>` +
                    `<path d="M48 80 Q52 84 56 80 M62 84 Q66 88 70 84 Q74 88 78 84 M84 80 Q88 84 92 80" fill="none" stroke="${p.extra}" stroke-width="2.2" stroke-linecap="round"/>`,
                face: (a) => h.eyes(a) + `<path class="lva-mouth" d="M64.5 66 L75.5 66 L70 77 Z" fill="${p.nose}" ${h.sw(p.line, 2.2)}/>`,
                anchor: { eyeL: [55, 58], eyeR: [85, 58], eyeScale: 1.15 },
                tail: `<path d="M84 123 L100 134 L97 122 L107 125 L98 114 Z" fill="${p.dark}" ${h.sw(p.line, 2.4)}/>`,
                body: { belly: p.light, foot: p.nose, paw: p.dark, limb: p.dark, stripes: p.extra },
            };
        },
        penguin(p, h) {
            return {
                head:
                    h.headEllipse(p, 36, 32.5, 57) +
                    `<path d="M70 50 C62 40 46 42 42 56 C39 70 50 87 70 87 C90 87 101 70 98 56 C94 42 78 40 70 50 Z" fill="${p.light}"/>`,
                face: (a) =>
                    h.eyes(a) +
                    h.cheeks("#ff9db5", 70, 22) +
                    `<path class="lva-mouth" d="M62.5 68 Q70 63.5 77.5 68 Q70 77 62.5 68 Z" fill="${p.nose}" ${h.sw(p.line, 2)}/>`,
                anchor: { eyeL: [57, 59], eyeR: [83, 59] },
                body: { torso: p.main, belly: p.light, foot: p.extra, paw: p.main, limb: p.main },
            };
        },
        shark(p, h) {
            return {
                back: `<g class="lva-fin"><path d="M63 30 C67 16 76 8 87 6 C82 14 82 22 84 31 Z" fill="${p.dark}" ${h.sw(p.line)}/></g>`,
                head:
                    h.headEllipse(p, 37, 32, 57) +
                    `<path d="M35 63 C43 82 56 90 70 90 C84 90 97 82 105 63 C93 72 82 75 70 75 C58 75 47 72 35 63 Z" fill="${p.light}"/>` +
                    `<path d="M38 50 q-3 5 0 10 M43 48 q-3 6 0 12 M102 50 q3 5 0 10 M97 48 q3 6 0 12" fill="none" stroke="${p.dark}" stroke-width="2.2" stroke-linecap="round"/>`,
                face: (a) =>
                    h.eyes(a) +
                    h.cheeks(p.extra, 68, 26) +
                    `<path class="lva-mouth" d="M52 71 Q70 87 88 71 Q70 78 52 71 Z" fill="#7f1d1d" ${h.sw(p.line, 2.2)}/>` +
                    `<path d="M57 73.6 l3 4 l3 -3 Z M64 75.4 l3 4 l3 -3.6 Z M71 75.6 l3 4 l3 -3.8 Z M78 74.2 l3 3.6 l3 -4 Z" fill="#fff"/>`,
                anchor: { eyeL: [56, 56], eyeR: [84, 56] },
                tail: `<path d="M88 116 C100 116 108 110 114 100 C118 108 120 116 127 120 C120 124 116 128 114 136 C108 128 100 124 88 124 Z" fill="${p.main}" ${h.sw(p.line)}/>`,
                body: { belly: p.light, foot: p.dark, paw: p.main },
            };
        },
    };

    window.LiveAvatarSpeciesMore = Object.freeze(species);
})();
