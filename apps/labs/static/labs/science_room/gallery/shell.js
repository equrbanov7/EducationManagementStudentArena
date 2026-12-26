// Zalın gövdəsi: divar, tavan, döşəmə, tağ və işıq xətləri. Forma layout.js-dən, rəng themes.js-dən gəlir.
import {profile} from "./layout.js";
import {endTexture, floorTexture, wallTexture} from "./themes.js";

/** buildShell(THREE, {hall, theme, form, path, length, ribs, room, tex, basic, lambert, keep}) → {solids, floor} */
export function buildShell(THREE, {hall, theme, form, path, length, ribs, room, tex, basic, keep}) {
    const cuts = path.samples(0.6), N = cuts.length - 1, side2 = THREE.DoubleSide, id = form.id, dark = theme.dark, solids = [];
    const mesh = (pos, uv, col, idx, material) => {
        const g = keep(new THREE.BufferGeometry());
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        const m = new THREE.Mesh(g, material); room.add(m);
        return m;
    };
    /** Zal boyu dartılmış zolaq; rows: [[yana, hündürlük, v, işıq]]. Naxış divarın öz uzunluğu ilə gedir; `level` — döşəmə: naxış döngədə dartılmır. */
    function strip(rows, material, uPerMetre, level = false) {
        const pos = [], uv = [], col = [], idx = [], m = rows.length;
        let run = 0, last = null;
        for (let i = 0; i <= N; i++) {
            const s = cuts[i], lead = path.wide(s, rows[0][0]);
            if (last) run += Math.hypot(lead.x - last.x, lead.z - last.z);
            last = lead;
            for (const [lat, y, v, light] of rows) { const p = path.wide(s, lat); pos.push(p.x, path.high(s, y), p.z); if (level) uv.push(-p.z * uPerMetre, (p.x + rows.at(-1)[0]) * uPerMetre); else uv.push(run * uPerMetre, v); col.push(light, light, light); }
            if (i < N) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; idx.push(a, b, a + 1, b, b + 1, a + 1); }
        }
        return mesh(pos, uv, col, idx, material);
    }
    const cove = id === "rotunda" || id === "museum";      // yumşaq keçidli tavan, ortada işıqlıq
    const {half, wall, top} = form, line = profile(id), low = dark ? 0.62 : 0.84, mid = dark ? 0.88 : 1;
    const lightAt = y => (y < 0.05 ? low * 0.86 : y < 0.7 ? low : y <= 3 ? mid : mid - (mid - (dark ? 0.5 : 0.9)) * Math.min(1, (y - 3) / Math.max(0.5, wall - 3 || 1)));
    const wallMap = tex(wallTexture(hall.theme), true), wallMat = basic({map: wallMap, vertexColors: true, side: side2});
    const walls = line.filter(p => p[1] <= wall + 0.001), roof = line.slice(walls.length - 1);
    for (const side of [-1, 1]) {
        solids.push(strip(walls.map(([lat, y]) => [side * lat, y, y / 4, lightAt(y)]), wallMat, 0.25));
        strip([...walls].reverse().map(([lat, y]) => [side * lat, -y, y / 4, lightAt(y) * 0.86]), wallMat, 0.25);   // cilalı döşəmədə əks
    }
    const fw = line[0][0], floor = strip([[-fw, 0, 0, 0.7], [-fw + 0.7, 0, (0.7 * 0.25), 0.96], [0, 0, fw * 0.25, 1], [fw - 0.7, 0, (2 * fw - 0.7) * 0.25, 0.96], [fw, 0, fw * 0.5, 0.7]],
        basic({map: tex(floorTexture(hall.theme), true), vertexColors: true, side: side2, transparent: true, opacity: theme.shine}), 0.25, true);
    floor.renderOrder = 2; solids.push(floor);

    // ── tavan ─────────────────────────────────────────────────────────────
    const ceil = basic({color: theme.ceiling, vertexColors: true, side: side2}), glow = basic({color: theme.glow, vertexColors: true, side: side2, fog: false});
    if (id === "wave") {
        const slot = dark ? 0.09 : 0.95;
        for (const side of [-1, 1]) strip([[side * half, top, 0, 0.82], [side * (slot + 0.5), top, 0, 0.95], [side * slot, top, 0, 1], [side * slot, top + 0.35, 0, 1]], ceil, 1);
        strip([[-slot, top + 0.35, 0, 1], [slot, top + 0.35, 0, 1]], glow, 1);
        const skirting = basic({color: dark ? "#0d1117" : "#f4f0e8", vertexColors: true, side: side2});
        for (const side of [-1, 1]) strip([[side * (half - 0.025), 0, 0, 0.75], [side * (half - 0.025), 0.12, 0, 1], [side * half, 0.12, 0, 0.9]], skirting, 1);
    } else {
        const n = roof.length - 1;
        for (const side of [-1, 1]) strip(roof.map(([lat, y], i) => [side * lat, y, 0, cove ? 0.86 + 0.14 * (i / n) : id === "vault" ? 1 - 0.34 * Math.sin((i / n) * Math.PI * 0.5) : 0.9 - 0.35 * (i / n)]), ceil, 1);
    }

    // ── tağlar ────────────────────────────────────────────────────────────
    const whole = [...line.map(p => [-p[0], p[1]]), ...[...line].reverse().slice(1)];
    /** Profil boyu qövs: eni `wide` m, divardan `deep` m çıxır. */
    function rib(s, wide, deep, material, dim = 1) {
        const pos = [], uv = [], col = [], idx = [], cy = 1.9;
        whole.forEach(([lat, y], i) => {
            const r = Math.hypot(lat, y - cy) || 1, k = 1 - deep / r, inner = [lat * k, Math.max(0, cy + (y - cy) * k)], up = 0.78 + 0.22 * Math.min(1, y / 3);
            for (const [q, [a, b], light] of [[-1, [lat, y], 0.66], [-1, inner, 0.8], [-1, inner, 1], [1, inner, 1], [1, inner, 0.8], [1, [lat, y], 0.66]]) {
                const p = path.point(s + (q * wide) / 2, a); pos.push(p.x, b, p.z); uv.push(i * 0.4, q * 0.1); const c = light * dim * up; col.push(c, c, c);
            }
            if (i) for (const j of [0, 2, 4]) { const a = (i - 1) * 6 + j, b = i * 6 + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
        });
        return mesh(pos, uv, col, idx, material);
    }
    if (id === "vault") {
        const stone = basic({color: "#e6cfa2", vertexColors: true, side: side2}), gold = basic({color: "#b98a3c", vertexColors: true, side: side2});
        for (const s of ribs) { rib(s, 0.46, 0.2, stone); rib(s, 0.16, 0.235, gold); }
        for (const side of [-1, 1]) {
            strip([[side * half, 0.02, 0, 0.7], [side * (half - 0.05), 0.02, 0, 0.8], [side * (half - 0.05), 0.34, 0, 1], [side * half, 0.34, 0, 0.9]], stone, 1);
            strip([[side * half, wall - 0.14, 0, 0.8], [side * (half - 0.1), wall - 0.06, 0, 1], [side * (half - 0.1), wall + 0.05, 0, 1], [side * half, wall + 0.1, 0, 0.9]], gold, 1);
        }
    }
    if (cove) {
        const green = id === "museum", stone = basic({color: green ? "#5b341a" : "#f6f1e7", vertexColors: true, side: side2}), gold = basic({color: "#c79a45", vertexColors: true, side: side2}), open = green ? 1.55 : 1.25;
        for (const s of ribs) { rib(s, 0.42, 0.12, stone); rib(s, 0.09, 0.14, gold); }
        for (const side of [-1, 1]) {
            const edge = (y0, y1, out, material) => strip([[side * half, y0, 0, 0.72], [side * (half - out), y0, 0, 0.84], [side * (half - out), y1, 0, 1], [side * half, y1, 0, 0.92]], material, 1);
            if (green) { strip([[side * (half - 0.03), 0.02, 0, 0.7], [side * (half - 0.03), 0.62, 0, 1]], basic({color: "#4b2a15", vertexColors: true, side: side2}), 1); edge(0.62, 0.68, 0.06, gold); edge(0.02, 0.16, 0.07, stone); } else edge(0.02, 0.26, 0.06, stone);
            edge(wall - 0.2, wall - 0.02, 0.09, stone); edge(wall - 0.02, wall + 0.04, 0.13, gold);
            strip([[side * open, top - 0.03, 0, 1], [side * (open + 0.12), top - 0.03, 0, 0.85]], gold, 1);
        }
        strip([[-open, top - 0.02, 0, 1], [open, top - 0.02, 0, 1]], basic({color: green ? "#fff1cf" : "#f3fbff", vertexColors: true, side: side2, fog: false}), 1);
    }
    if (id === "hex") {
        const cyan = basic({color: "#5fe6ff", vertexColors: true, side: side2}), violet = basic({color: "#a78bff", vertexColors: true, side: side2}), metal = basic({color: "#1b2740", vertexColors: true, side: side2});
        ribs.forEach((s, i) => { rib(s, 0.3, 0.1, metal); rib(s, 0.045, 0.115, i % 2 ? violet : cyan, 1.1); });
        for (const side of [-1, 1]) {
            strip([[side * (fw + 0.02), 0.03, 0, 1], [side * (fw + 0.06), 0.075, 0, 1]], cyan, 1);
            strip([[side * (half - 0.012), 0.64, 0, 0.7], [side * (half - 0.012), 0.66, 0, 0.7]], violet, 1);
            strip([[side * 1.9, top - 0.012, 0, 1], [side * 1.82, top - 0.012, 0, 1]], cyan, 1);
        }
        strip([[-0.32, top - 0.012, 0, 1], [0.32, top - 0.012, 0, 1]], glow, 1);
    }

    // ── iki uc ────────────────────────────────────────────────────────────
    const flat = (w, h, material) => { const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), material); room.add(m); return m; };
    for (const [s, flip] of [[0, 0], [length, Math.PI]]) {
        const p = path.at(s), end = flat(2 * half, 2 * top, basic({map: wallMap, color: dark ? "#c9c9c9" : "#ffffff", side: side2}));
        end.position.set(p.x, 0, p.z); end.rotation.y = -p.a + Math.PI + flip;
    }
    {
        const p = path.at(length - 0.05), sign = flat(3.4, 3.4, basic({map: tex(endTexture(id, theme.dark ? "#f6f1e6" : theme.ink)), transparent: true, fog: false}));
        sign.position.set(p.x, 2.25, p.z); sign.rotation.y = -p.a;
    }
    return {solids, floor};
}
