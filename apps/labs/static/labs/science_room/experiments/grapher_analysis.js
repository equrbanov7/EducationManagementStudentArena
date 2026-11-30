// Riyaziyyat · Funksiya qrafikləri — təhlil: sıfırlar, ekstremumlar, Oy ilə kəsişmə, təyin
// oblastındakı boşluqlar və asimptotlar, monotonluq aralıqları (törəmənin işarəsi), kvadratik
// funksiyanın tanınması. Hamısı ədədi üsulladır və yalnız görünən pəncərəyə [xmin; xmax] aiddir.
// M — ctx.kit.mathexpr (zeros / extrema / intersections / derivative).

const finite = Number.isFinite;

/** Sonlu və qeyri-sonlu nöqtə arasında təyin oblastının sərhədi (ikiyə bölmə). */
function edge(f, xFinite, xBad) {
    let a = xFinite, b = xBad;
    for (let i = 0; i < 44; i++) { const m = (a + b) / 2; if (finite(f(m))) a = m; else b = m; }
    return a;
}

/**
 * @returns {{zeros:number[], extrema:{x:number,y:number,kind:string}[], yint:number|null,
 *            gaps:{a:number,b:number,openA:boolean,openB:boolean}[], poles:number[], mono:{a:number,b:number,dir:string}[], empty:boolean}}
 */
export function analyze(M, fn, scope, xmin, xmax, yspan, n = 600) {
    const f = x => fn(x, scope), step = (xmax - xmin) / n;
    const xs = new Array(n + 1), ys = new Array(n + 1);
    for (let i = 0; i <= n; i++) { xs[i] = xmin + step * i; ys[i] = f(xs[i]); }
    const gaps = [], poles = [];
    // təyin olunmayan aralıqlar
    for (let i = 0; i <= n; i++) {
        if (finite(ys[i])) continue;
        let j = i;
        while (j < n && !finite(ys[j + 1])) j++;
        const a = i === 0 ? xmin : edge(f, xs[i - 1], xs[i]), b = j === n ? xmax : edge(f, xs[j + 1], xs[j]);
        if (i > 0 && j < n && b - a < step * 1e-3) poles.push((a + b) / 2);       // tək nöqtə (1/x-də x = 0)
        else gaps.push({a, b, openA: i === 0, openB: j === n, inA: !finite(f(+a.toFixed(9))), inB: !finite(f(+b.toFixed(9)))});   // inA/inB: sərhəd özü də təyin olunmayıb (ln x-də x = 0)
        i = j;
    }
    const empty = gaps.length === 1 && gaps[0].openA && gaps[0].openB;
    // asimptotlar: işarə dəyişir, amma «kök» sonsuzluğa gedir; və ya |f| nöqtədə partlayır (1/x²)
    for (let i = 1; i <= n && !empty; i++) {
        const y0 = ys[i - 1], y1 = ys[i];
        if (!finite(y0) || !finite(y1)) continue;
        if (y0 * y1 < 0) {
            let a = xs[i - 1], b = xs[i], fa = y0, bad = false;
            for (let k = 0; k < 50; k++) {
                const m = (a + b) / 2, fm = f(m);
                if (!finite(fm)) { a = b = m; bad = true; break; }
                if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else b = m;
            }
            const r = (a + b) / 2, fr = f(r);
            if (bad || !finite(fr) || Math.abs(fr) > 1e4 * (1 + Math.min(Math.abs(y0), Math.abs(y1)))) poles.push(r);
        } else if (i < n && finite(ys[i + 1]) && Math.abs(y1) > 20 * yspan && Math.abs(y1) > Math.abs(y0) && Math.abs(y1) >= Math.abs(ys[i + 1])) {
            let a = xs[i - 1], b = xs[i + 1];
            for (let k = 0; k < 60; k++) {
                const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3, f1 = Math.abs(f(m1)), f2 = Math.abs(f(m2));
                if (!finite(f1)) { a = b = m1; break; }
                if (!finite(f2)) { a = b = m2; break; }
                if (f1 < f2) a = m1; else b = m2;
            }
            const r = (a + b) / 2, fr = Math.abs(f(r));
            if (!finite(fr) || fr > 1e7 * Math.max(1, yspan)) poles.push(r);
        }
    }
    poles.sort((p, q) => p - q);
    const uniq = poles.filter((p, i) => i === 0 || p - poles[i - 1] > step).slice(0, 40);
    const awayFromPole = x => !uniq.some(p => Math.abs(p - x) < step * 0.5);
    const zeros = empty ? [] : M.zeros(fn, xmin, xmax, scope, n).filter(awayFromPole)
        .filter((z, i, all) => !(i > 0 && i < all.length - 1 && all[i + 1] - all[i - 1] < step * 2.2));      // sıfır «yaylası»nın (floor x) içini at
    const extrema = empty ? [] : M.extrema(fn, xmin, xmax, scope, n).filter(e => awayFromPole(e.x) && Math.abs(e.y) < 1e9);
    const y0 = xmin <= 0 && xmax >= 0 ? f(0) : NaN;
    // monotonluq: kritik nöqtələr arasında törəmənin işarəsi
    const cuts = [xmin, ...extrema.map(e => e.x), ...uniq, ...gaps.flatMap(gp => [gp.a, gp.b]), xmax].sort((p, q) => p - q);
    const mono = [];
    for (let i = 1; i < cuts.length && !empty; i++) {
        const a = cuts[i - 1], b = cuts[i];
        if (b - a < step * 0.5 || !finite(f((a + b) / 2))) continue;
        let up = 0, down = 0, flat = 0;
        for (const t of [0.13, 0.31, 0.5, 0.69, 0.87]) { const d = M.derivative(fn, a + (b - a) * t, scope); if (d > 1e-9) up++; else if (d < -1e-9) down++; else flat++; }
        const dir = up > Math.max(down, flat) ? "up" : down > Math.max(up, flat) ? "down" : "flat";
        const last = mono.at(-1);
        if (last && last.dir === dir && Math.abs(last.b - a) < step * 0.01 && awayFromPole(a)) last.b = b; else mono.push({a, b, dir});
    }
    return {zeros, extrema, yint: finite(y0) ? y0 : null, gaps, poles: uniq, mono, empty, xmin, xmax};
}

/** Görünən funksiya cütlərinin kəsişmələri: [{x, y, f, g}]. Eyni funksiyalar (f ≡ g) atılır. */
export function intersectAll(M, fns, scope, xmin, xmax, n = 600) {
    const out = [];
    for (let i = 0; i < fns.length; i++) for (let j = i + 1; j < fns.length; j++) {
        const f = fns[i], g = fns[j];
        const same = [0.137, 0.41, 0.733, 0.94].every(t => { const x = xmin + (xmax - xmin) * t; const d = f.c.fn(x, scope) - g.c.fn(x, scope); return !finite(d) || Math.abs(d) < 1e-12; });
        if (same) continue;
        for (const p of M.intersections(f.c.fn, g.c.fn, xmin, xmax, scope, n).slice(0, 16)) if (finite(p.y)) out.push({x: p.x, y: p.y, f, g});
    }
    return out;
}

/** f = Ax² + Bx + C-dirsə {a, b, c, D}, deyilsə null. */
export function asQuadratic(fn, scope) {
    const c = fn(0, scope), p = fn(1, scope), m = fn(-1, scope);
    const a = (p + m - 2 * c) / 2, b = (p - m) / 2;
    if (![a, b, c].every(finite) || Math.abs(a) < 1e-9) return null;
    for (const x of [-7.3, -2.11, 0.37, 3.9, 13.7]) {
        const y = fn(x, scope);
        if (!finite(y) || Math.abs(y - (a * x * x + b * x + c)) > 1e-7 * (1 + Math.abs(y))) return null;
    }
    return {a, b, c, D: b * b - 4 * a * c};
}

// ── oxunaqlı mətnlər (yan paneldəki «Təhlil») ────────────────────────────
const list = (items, max, total) => items.slice(0, max).join("; ") + (items.length > max ? ` … (cəmi ${total ?? items.length})` : "");

export function describe(A, N) {
    if (!A) return {domain: "—", zeros: "—", extrema: "—", yint: "—", mono: "—"};
    if (A.empty) return {domain: "pəncərədə təyin olunmayıb", zeros: "—", extrema: "—", yint: "—", mono: "—"};
    const parts = [];
    for (const gp of A.gaps) {
        const lt = gp.inB ? "≤" : "<", gt = gp.inA ? "≥" : ">", l2 = gp.inA ? "≤" : "<";
        parts.push(gp.openA ? `x ${lt} ${N(gp.b)}` : gp.openB ? `x ${gt} ${N(gp.a)}` : `${N(gp.a)} ${l2} x ${lt} ${N(gp.b)}`);
    }
    const domain = (parts.length ? `təyin olunmur: ${list(parts, 4)}` : "") + (parts.length && A.poles.length ? "; " : "")
        + (A.poles.length ? `asimptot: x = ${list(A.poles.map(p => N(p)), 4)}` : "");
    const edgeA = a => Math.abs(a - A.xmin) < 1e-9, edgeB = b => Math.abs(b - A.xmax) < 1e-9;
    const span = m => (edgeA(m.a) && edgeB(m.b) ? "bütün pəncərədə" : edgeA(m.a) ? `x < ${N(m.b)}` : edgeB(m.b) ? `x > ${N(m.a)}` : `(${N(m.a)}; ${N(m.b)})`);
    const arrow = {up: "↗ artır", down: "↘ azalır", flat: "→ sabit"};
    return {
        domain: domain || "pəncərədəki bütün x-lər",
        zeros: A.zeros.length ? list(A.zeros.map(x => `x = ${N(x)}`), 5) : "yoxdur",
        extrema: A.extrema.length ? list(A.extrema.map(e => `${e.kind} (${N(e.x)}; ${N(e.y)})`), 4) : "yoxdur",
        yint: A.yint == null ? "yoxdur" : `(0; ${N(A.yint)})`,
        mono: A.mono.length ? list(A.mono.map(m => `${arrow[m.dir]}: ${span(m)}`), 5) : "—",
    };
}
