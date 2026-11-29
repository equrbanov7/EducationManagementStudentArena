// Planet orbitləri · fizika nüvəsi.
// Vahidlər: məsafə — astronomik vahid (a.v.), vaxt — il, kütlə — Günəş kütləsi (M☉).
// Bu vahidlərdə G = 4π² a.v.³/(il²·M☉), ona görə Günəş ətrafında T² = a³/(M + m) dəqiq ödənir.
// Model: tam N-cisim Nyuton cazibəsi (ulduz da hərəkət edir, ümumi impuls sıfırdır),
// sürət-Verle (kick-drift-kick, simplektik) inteqrasiyası, kadr daxilində sabit kiçik addım
// h = 0,002·min τ (τ = √(r³/GM) — ən sürətli cismin dinamik vaxtı). Toqquşma — tam qeyri-elastik
// birləşmə (impuls saxlanır). Oskulyasiya elementləri iki cisim məsələsindən: μ = G(M_host + m),
// ε = v²/2 − μ/r, e⃗ = ((v² − μ/r)·r⃗ − (r⃗·v⃗)·v⃗)/μ, a = −μ/(2ε), p = h²/μ.
export const G = 4 * Math.PI * Math.PI;
export const KMS = 4.740470;              // 1 a.v./il = 4,74047 km/s
export const MASS = {earth: 3.0e-6, jupiter: 9.55e-4, giant: 9.55e-3, moon: 3.7e-8};
export const MAX_BODIES = 6;              // ulduz daxil
export const ESCAPE_R = 40;               // bu məsafədən o tərəfə çıxan cisim sistemi tərk edir

/** Ulduzun «toqquşma» radiusu (a.v.) — real Günəşdən (0,0047 a.v.) böyük, görünmək üçün. */
export const starRadius = M => 0.065 * Math.pow(Math.max(0.1, M), 0.55);
export function bodyRadius(b) {
    if (b.kind === "star") return starRadius(b.m);
    if (b.kind === "moon") return 0.006;
    return 0.010 + 0.006 * Math.log10(b.m / MASS.earth + 1);
}
/** Hill radiusu: planetin cazibəsinin ulduzdan üstün olduğu zona. */
export const hillRadius = (m, M, a) => a * Math.cbrt(m / (3 * M));

export function createSystem() {
    const sys = {bodies: [], t: 0, events: [], onStep: null, nextId: 1};
    sys.star = () => sys.bodies.find(b => b.kind === "star");
    sys.byId = id => sys.bodies.find(b => b.id === id) || null;
    sys.host = b => (b.kind === "star" ? null : sys.byId(b.hostId) || sys.star());
    sys.add = o => {
        const b = {id: o.id ?? sys.nextId++, kind: "planet", name: "", color: "#60a5fa", m: MASS.earth,
            x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, hostId: null, ...o};
        sys.nextId = Math.max(sys.nextId, b.id + 1);
        sys.bodies.push(b);
        return b;
    };
    sys.remove = b => { const i = sys.bodies.indexOf(b); if (i >= 0) sys.bodies.splice(i, 1); for (const o of sys.bodies) if (o.hostId === b.id) o.hostId = sys.star()?.id ?? null; };
    sys.count = () => sys.bodies.length;

    function accel() {
        const B = sys.bodies, n = B.length;
        for (const b of B) { b.ax = 0; b.ay = 0; }
        for (let i = 0; i < n; i++) {
            const a = B[i];
            for (let j = i + 1; j < n; j++) {
                const c = B[j];
                const dx = c.x - a.x, dy = c.y - a.y;
                const r2 = dx * dx + dy * dy, r = Math.sqrt(r2), k = G / (r2 * r);
                a.ax += k * c.m * dx; a.ay += k * c.m * dy;
                c.ax -= k * a.m * dx; c.ay -= k * a.m * dy;
            }
        }
    }
    sys.accel = accel;

    /** Kadr üçün addım ölçüsü: ən sürətli nisbi hərəkətin dinamik vaxtının kiçik hissəsi. */
    function stepSize() {
        let tau = 1;
        for (const b of sys.bodies) {
            const h = sys.host(b);
            if (!h) continue;
            const r = Math.hypot(b.x - h.x, b.y - h.y);
            tau = Math.min(tau, Math.sqrt(r * r * r / (G * (h.m + b.m))));
        }
        return Math.max(2e-6, Math.min(1.5e-3, 0.006 * tau));   // ≈1000 addım / dövr
    }

    function collide() {
        const B = sys.bodies;
        for (let i = 0; i < B.length; i++) {
            for (let j = i + 1; j < B.length; j++) {
                const a = B[i], c = B[j];
                if (Math.hypot(c.x - a.x, c.y - a.y) > bodyRadius(a) + bodyRadius(c)) continue;
                const big = a.kind === "star" || (c.kind !== "star" && a.m >= c.m) ? a : c, small = big === a ? c : a;
                const m = big.m + small.m;
                big.vx = (big.vx * big.m + small.vx * small.m) / m;
                big.vy = (big.vy * big.m + small.vy * small.m) / m;
                big.x = (big.x * big.m + small.x * small.m) / m;
                big.y = (big.y * big.m + small.y * small.m) / m;
                big.m = m;
                sys.events.push({type: "crash", body: small, into: big, x: small.x, y: small.y});
                sys.remove(small);
                return true;
            }
        }
        return false;
    }

    /** Sim vaxtını T il irəli aparır (sürət-Verle, KDK). */
    sys.advance = T => {
        if (T <= 0 || sys.bodies.length < 2) { sys.t += Math.max(0, T); return 0; }
        let h = stepSize();
        let steps = Math.ceil(T / h);
        if (steps > 4000) steps = 4000;
        h = T / steps;
        accel();
        const B = sys.bodies;
        for (let s = 0; s < steps; s++) {
            for (const b of B) { b.vx += b.ax * h / 2; b.vy += b.ay * h / 2; b.x += b.vx * h; b.y += b.vy * h; }
            accel();
            for (const b of B) { b.vx += b.ax * h / 2; b.vy += b.ay * h / 2; }
            sys.t += h;
            if (collide()) accel();
            sys.onStep?.(h);
        }
        // sistemi tərk edənlər, planetindən qopan peyklər
        const star = sys.star();
        for (const b of B.slice()) {
            if (b.kind === "star") continue;
            if (Math.hypot(b.x, b.y) > ESCAPE_R) { sys.events.push({type: "escape", body: b}); sys.remove(b); continue; }
            if (b.kind === "moon" && star) {
                const p = sys.byId(b.hostId);
                if (p && p.kind !== "star") {
                    const rH = hillRadius(p.m, star.m, Math.hypot(p.x - star.x, p.y - star.y));
                    if (Math.hypot(b.x - p.x, b.y - p.y) > 1.15 * rH) { b.hostId = star.id; sys.events.push({type: "detach", body: b, from: p}); }
                }
            }
        }
        return steps;
    };

    /** Ümumi impulsu sıfırla (ulduzun sürəti planetlərin impulsunu kompensasiya edir). */
    sys.zeroMomentum = () => {
        const star = sys.star();
        if (!star) return;
        let px = 0, py = 0;
        for (const b of sys.bodies) if (b !== star) { px += b.m * b.vx; py += b.m * b.vy; }
        star.vx = -px / star.m; star.vy = -py / star.m;
    };

    /** Sistemin tam mexaniki enerjisi (M☉·a.v.²/il²). */
    sys.energy = () => {
        const B = sys.bodies;
        let e = 0;
        for (let i = 0; i < B.length; i++) {
            const a = B[i];
            e += 0.5 * a.m * (a.vx * a.vx + a.vy * a.vy);
            for (let j = i + 1; j < B.length; j++) { const c = B[j]; e -= G * a.m * c.m / Math.hypot(c.x - a.x, c.y - a.y); }
        }
        return e;
    };

    /** Cismin ev sahibinə (ulduz və ya planet) nisbətən vəziyyəti və oskulyasiya elementləri. */
    sys.rel = b => {
        const h = sys.host(b);
        if (!h) return null;
        return {host: h, rx: b.x - h.x, ry: b.y - h.y, vx: b.vx - h.vx, vy: b.vy - h.vy, mu: G * (h.m + b.m)};
    };
    sys.elements = b => {
        const r = sys.rel(b);
        return r ? {...elements(r.rx, r.ry, r.vx, r.vy, r.mu), host: r.host, rx: r.rx, ry: r.ry} : null;
    };
    return sys;
}

/** İki cisim məsələsinin oskulyasiya elementləri. */
export function elements(rx, ry, vx, vy, mu) {
    const r = Math.hypot(rx, ry), v2 = vx * vx + vy * vy;
    const rv = rx * vx + ry * vy;
    const h = rx * vy - ry * vx;
    const k = v2 - mu / r;
    const ex = (k * rx - rv * vx) / mu, ey = (k * ry - rv * vy) / mu;
    const e = Math.hypot(ex, ey);
    const energy = v2 / 2 - mu / r;
    const p = h * h / mu;
    const bound = energy < 0;
    const a = bound ? -mu / (2 * energy) : (Math.abs(energy) < 1e-12 ? Infinity : -mu / (2 * energy));
    const rp = p / (1 + e);
    const ra = bound && e < 1 ? p / (1 - e) : Infinity;
    const T = bound ? 2 * Math.PI * Math.sqrt(a * a * a / mu) : Infinity;
    const w = e > 1e-9 ? Math.atan2(ey, ex) : Math.atan2(ry, rx);
    return {r, v: Math.sqrt(v2), h, e, ex, ey, w, energy, p, a, rp, ra, T, bound,
        b: bound ? a * Math.sqrt(Math.max(0, 1 - e * e)) : NaN,
        vp: Math.abs(h) / rp, va: Number.isFinite(ra) ? Math.abs(h) / ra : NaN,
        vc: Math.sqrt(mu / r), vesc: Math.sqrt(2 * mu / r), type: orbitType(e, energy)};
}

export function orbitType(e, energy) {
    if (e < 0.02) return "circle";
    if (Math.abs(e - 1) < 0.015) return "parabola";
    if (energy < 0 && e < 1) return "ellipse";
    return "hyperbola";
}
export const TYPE_LABEL = {circle: "Dairəvi", ellipse: "Elliptik", parabola: "Parabolik", hyperbola: "Hiperbolik"};

/** Konik kəsiyin nöqtələri (fokusa nisbətən, a.v.). maxR — açıq orbitlər üçün kəsmə məsafəsi. */
export function conicPoints(el, maxR = 12, n = 180) {
    const pts = [];
    const {e, p, w} = el;
    if (!(p > 0)) return pts;
    let lim = Math.PI;
    if (e >= 1) {
        // r = p/(1 + e cos ν) ≤ maxR  ⇒  cos ν ≥ (p/maxR − 1)/e
        const c = Math.max(-1, Math.min(1, (p / maxR - 1) / e));
        lim = Math.min(Math.acos(c), Math.acos(-1 / e) - 1e-3);
    }
    for (let i = 0; i <= n; i++) {
        const nu = -lim + (2 * lim * i) / n;
        const r = p / (1 + e * Math.cos(nu));
        if (!(r > 0) || r > maxR * 1.01) continue;
        pts.push([r * Math.cos(nu + w), r * Math.sin(nu + w)]);
    }
    return pts;
}

/** Hazır orbitlər (NASA orta elementləri, perihelidən başlayır). */
export const PRESETS = [
    {id: "mercury", name: "Merkuri", a: 0.387, e: 0.2056, color: "#b8b2aa", m: 1.66e-7, w: 77},
    {id: "venus", name: "Venera", a: 0.723, e: 0.0068, color: "#e9c37b", m: 2.45e-6, w: 131},
    {id: "earth", name: "Yer", a: 1.0, e: 0.0167, color: "#3b82f6", m: 3.0e-6, w: 103},
    {id: "mars", name: "Mars", a: 1.524, e: 0.0934, color: "#dc6a3a", m: 3.23e-7, w: 336},
];

/** Perihelidə vəziyyət: r = a(1−e), v = √(μ(1+e)/(a(1−e))), saat əqrəbinin əksinə. */
export function perihelionState(a, e, mu, wDeg = 0) {
    const w = wDeg * Math.PI / 180, r = a * (1 - e), v = Math.sqrt(mu * (1 + e) / r);
    return {x: r * Math.cos(w), y: r * Math.sin(w), vx: -v * Math.sin(w), vy: v * Math.cos(w)};
}
