// Planet orbitləri · ölçmə alətləri.
// 1) Dövr sayğacı (hər cisim üçün): ev sahibinə nisbətən bucaq hər inteqrasiya addımında toplanır;
//    |Σθ| = 2π olduqda dövr bitir, kəsişmə vaxtı addım daxilində xətti interpolyasiya olunur.
//    Dövr ərzində r_min, r_max, v_max, v_min yazılır ⇒ a = (r_min + r_max)/2, e = (r_max − r_min)/(r_max + r_min),
//    v_p = v_max, v_a = v_min (hamısı modelin hərəkətindən ölçülür, düsturdan yox).
// 2) Bərabər sahələr: radius-vektorun süpürdüyü sahə dA = ½|r⃗ × dr⃗| hər addımda toplanır;
//    hər Δt = T/12 vaxt aralığı bir sektor kimi saxlanılır (Keplerin II qanunu: dA/dt = h/2 = const).
const TAU = 2 * Math.PI;

export function createTrackers(sys) {
    const map = new Map();
    const events = [];
    function reset(b) {
        const r = sys.rel(b);
        if (!r) { map.delete(b.id); return null; }
        const tr = {hostId: r.host.id, th: Math.atan2(r.ry, r.rx), cum: 0, t0: sys.t,
            rmin: Infinity, rmax: 0, vmin: Infinity, vmax: 0, laps: [], last: null};
        map.set(b.id, tr);
        return tr;
    }
    function step(h) {
        for (const b of sys.bodies) {
            if (b.kind === "star") continue;
            const r = sys.rel(b);
            if (!r) continue;
            let tr = map.get(b.id);
            if (!tr || tr.hostId !== r.host.id) tr = reset(b);
            const ang = Math.atan2(r.ry, r.rx);
            let d = ang - tr.th;
            if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
            tr.th = ang; tr.cum += d;
            const rr = Math.hypot(r.rx, r.ry), vv = Math.hypot(r.vx, r.vy);
            if (rr < tr.rmin) tr.rmin = rr;
            if (rr > tr.rmax) tr.rmax = rr;
            if (vv < tr.vmin) tr.vmin = vv;
            if (vv > tr.vmax) tr.vmax = vv;
            if (Math.abs(tr.cum) >= TAU) {
                const over = Math.abs(tr.cum) - TAU, frac = Math.abs(d) > 1e-12 ? Math.min(1, over / Math.abs(d)) : 0;
                const tc = sys.t - h * frac;
                const lap = {T: tc - tr.t0, a: (tr.rmin + tr.rmax) / 2, e: (tr.rmax - tr.rmin) / (tr.rmax + tr.rmin),
                    vp: tr.vmax, va: tr.vmin, rmin: tr.rmin, rmax: tr.rmax, t: tc, M: r.host.m, m: b.m,
                    hostKind: r.host.kind, n: tr.laps.length + 1};
                tr.laps.push(lap); if (tr.laps.length > 12) tr.laps.shift();
                tr.last = lap; tr.t0 = tc;
                tr.cum -= Math.sign(tr.cum) * TAU;
                tr.rmin = rr; tr.rmax = rr; tr.vmin = vv; tr.vmax = vv;
                events.push({type: "lap", body: b, lap});
            }
        }
    }
    return {
        step, reset, events,
        get: id => map.get(id) || null,
        clear(id) { if (id == null) map.clear(); else map.delete(id); },
        /** Cari dövrün tamamlanma hissəsi 0..1 və keçən vaxt. */
        progress(b) {
            const tr = map.get(b.id);
            return tr ? {frac: Math.min(1, Math.abs(tr.cum) / TAU), elapsed: sys.t - tr.t0, last: tr.last, laps: tr.laps.length} : null;
        },
    };
}

export function createSweeps(sys) {
    const S = {bodyId: null, dt: 0.1, sectors: [], cur: null, last: null, total: 0};
    function point(b) { const r = sys.rel(b); return r ? {x: r.rx, y: r.ry} : null; }
    function start(b, dt) {
        S.bodyId = b ? b.id : null; S.sectors = []; S.total = 0;
        S.dt = Math.max(0.004, dt);
        const p = b && point(b);
        S.last = p; S.cur = p ? {pts: [[p.x, p.y]], area: 0, t0: sys.t} : null;
        S.lastPush = p;
    }
    function step(h) {
        if (S.bodyId == null || !S.cur) return;
        const b = sys.byId(S.bodyId);
        const p = b && point(b);
        if (!p) { S.bodyId = null; S.cur = null; return; }
        const dA = 0.5 * (S.last.x * p.y - S.last.y * p.x);
        S.cur.area += dA;
        S.last = p;
        if (Math.hypot(p.x - S.lastPush.x, p.y - S.lastPush.y) > 0.006) { S.cur.pts.push([p.x, p.y]); S.lastPush = p; }
        const end = S.cur.t0 + S.dt;
        if (sys.t >= end) {
            // sektor sərhədi addımın içindədir: artıq hissəni (vaxta mütənasib) növbəti sektora keçir
            const over = h > 0 ? Math.min(1, (sys.t - end) / h) : 0;
            S.cur.area -= dA * over;
            S.cur.pts.push([p.x, p.y]);
            S.sectors.push({pts: S.cur.pts, area: Math.abs(S.cur.area), t0: S.cur.t0, i: S.total++});
            if (S.sectors.length > 12) S.sectors.shift();
            S.cur = {pts: [[p.x, p.y]], area: dA * over, t0: end};
            S.lastPush = p;
        }
    }
    /** Son n sektorun sahələrinin yayılması: (max − min)/orta. */
    function spread(n = 6) {
        const s = S.sectors.slice(-n);
        if (s.length < n) return null;
        const v = s.map(x => x.area), mean = v.reduce((a, b) => a + b, 0) / v.length;
        return {mean, spread: (Math.max(...v) - Math.min(...v)) / mean, n: s.length};
    }
    return {state: S, start, step, spread, stop() { S.bodyId = null; S.cur = null; S.sectors = []; }};
}

/** Mənşədən keçən xətt üzrə ən kiçik kvadratlar: y = k·x, k = Σxy/Σx². */
export function fitThroughOrigin(points) {
    let sxy = 0, sxx = 0;
    for (const [x, y] of points) { sxy += x * y; sxx += x * x; }
    return sxx > 0 ? sxy / sxx : null;
}
