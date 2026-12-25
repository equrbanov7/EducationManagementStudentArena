// PID tənzimləyici: dron — saf model. Bərk cisim hərəkəti (kütlə, dartı həddi, mühərrikin gecikməsi, havanın
// müqaviməti, külək), küylü ölçmə, 100 Hz-lik rəqəmsal PID (doyma və inteqral yığılması ilə), pillə
// cavabının ölçülməsi: aşma, yüksəlmə vaxtı, qərarlaşma vaxtı, qalıq xəta. Vahidlər: m, s, kq, N.

export const G = 9.81;
export const DRONE = {m: 1.2, parcel: 0.5, tMax: 30, tau: 0.07, tauTilt: 0.14, cz: 0.12, cx: 0.03, tiltMax: 25, noise: 0.01, zMax: 13.6, xMin: 2, xMax: 13.2};
export const DT = 0.01;                                     // tənzimləyicinin addımı, s
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;

/** PID: ölçmədən törəmə (hədəf atlayanda D zərbə vermir), aşağı tezlik süzgəci, istəyə görə yığılmaya qarşı qoruma. */
export function createPid({kp = 0, ki = 0, kd = 0, lo = -Infinity, hi = Infinity, filter = 0.05} = {}) {
    let I = 0, last = null, d = 0;
    return {
        kp, ki, kd, lo, hi, anti: true, P: 0, I: 0, D: 0, u: 0, sat: false,
        reset() { I = 0; last = null; d = 0; this.P = this.I = this.D = this.u = 0; },
        step(target, y, dt) {
            const e = target - y;
            const raw = last == null ? 0 : (y - last) / dt;
            last = y;
            d += (raw - d) * dt / (filter + dt);
            this.P = this.kp * e; this.D = -this.kd * d;
            const next = I + this.ki * e * dt, free = this.P + next + this.D;
            // Qoruma: çıxış doyub, xəta isə onu daha dərinə itələyirsə, inteqral artmır.
            const stuck = (free > this.hi && e > 0) || (free < this.lo && e < 0);
            if (!(this.anti && stuck)) I = next;
            if (this.ki === 0) I = 0;
            this.I = I;
            const u = this.P + I + this.D;
            this.u = clamp(u, this.lo, this.hi); this.sat = u !== this.u;
            return this.u;
        },
    };
}

/** Külək impulsu: hamar yüksəlib enən sürət (m/s). t — başlanğıcdan keçən vaxt. */
export const gustAt = (t, v, len = 1.6) => (t < 0 || t > len ? 0 : v * Math.sin(Math.PI * t / len) ** 2);

/**
 * Dron. s: {z, vz, x, vx, T (dartı), tilt (°), parcel}. command = {T, tilt}. wind = {x, z} (m/s).
 * Dartı və meyl birinci tərtib gecikmə ilə izləyir, müqavimət havaya nəzərən sürətin kvadratı ilə artır.
 */
export function createDrone({z = 0, x = 8} = {}) {
    return {z, vz: 0, x, vx: 0, T: 0, tilt: 0, parcel: false, crash: 0,
        get mass() { return DRONE.m + (this.parcel ? DRONE.parcel : 0); },
        step(cmd, wind, dt) {
            const n = Math.max(1, Math.round(dt / 0.0025)), h = dt / n;
            this.crash = 0;
            for (let i = 0; i < n; i++) {
                this.T += (clamp(cmd.T, 0, DRONE.tMax) - this.T) * h / DRONE.tau;
                this.tilt += (clamp(cmd.tilt || 0, -DRONE.tiltMax, DRONE.tiltMax) - this.tilt) * h / DRONE.tauTilt;
                const m = this.mass, rz = wind.z - this.vz, rx = wind.x - this.vx;
                const az = this.T * Math.cos(this.tilt * DEG) / m - G + DRONE.cz * rz * Math.abs(rz) / m;
                const ax = this.T * Math.sin(this.tilt * DEG) / m + DRONE.cx * rx * Math.abs(rx) / m;
                this.vz += az * h; this.vx += ax * h;
                this.z += this.vz * h; this.x += this.vx * h;
                if (this.z <= 0) { this.crash = Math.max(this.crash, -this.vz); this.z = 0; this.vz = Math.max(0, this.vz < -2 ? -this.vz * 0.25 : 0); this.vx *= 0.9; }
                if (this.z > DRONE.zMax) { this.z = DRONE.zMax; this.vz = Math.min(0, this.vz); }
                if (this.x < DRONE.xMin) { this.x = DRONE.xMin; this.vx = Math.max(0, this.vx); }
                if (this.x > DRONE.xMax) { this.x = DRONE.xMax; this.vx = Math.min(0, this.vx); }
            }
            return this;
        }};
}

/** Pillə cavabının ölçüləri: samples [[t, y]…] (t = 0 — hədəf dəyişən an). band — hədəf ətrafında pay (5 %). */
export function analyseStep(samples, from, to, band = 0.05) {
    const h = to - from, s = Math.sign(h) || 1, H = Math.abs(h);
    const rel = samples.map(([t, y]) => [t, (y - from) * s / H]);
    let t10 = null, t90 = null, peak = 0, out = 0;
    for (const [t, r] of rel) {
        if (t10 == null && r >= 0.1) t10 = t;
        if (t90 == null && r >= 0.9) t90 = t;
        if (r > peak) peak = r;
        if (Math.abs(r - 1) > band) out = t;
    }
    const end = samples.at(-1)?.[0] ?? 0, tail = samples.filter(([t]) => t >= end - 1).map(([, y]) => y);
    const mean = tail.reduce((a, b) => a + b, 0) / (tail.length || 1);
    const spread = tail.length ? Math.max(...tail) - Math.min(...tail) : Infinity;
    const settled = end - out >= 0.8;
    return {
        height: h, overshoot: Math.max(0, peak - 1) * 100, rise: t10 != null && t90 != null ? t90 - t10 : null,
        settling: settled ? out : null, error: to - mean, steady: end >= 2 && spread < 0.08, spread, time: end,
    };
}

/** P (və D) tənzimləyicisinin nəzəri qalıq xətası: çəkini saxlamaq üçün Kp·e = m·g olmalıdır. */
export const theoryError = (kp, mass) => (kp > 0 ? mass * G / kp : Infinity);

/**
 * Tam simulyasiya (test və müqayisə üçün): gains, ssenari {z0, target, parcelAt, gustAt, gust, anti, time}, rng — küy.
 */
export function simulate({kp, ki, kd, anti = true, z0 = 3, target = 6, time = 10, parcelAt = null, gustT = null, gust = 0, noise = 0, rng = null, settle = 6}) {
    const pid = createPid({kp, ki, kd, lo: 0, hi: DRONE.tMax}), d = createDrone({z: z0});
    pid.anti = anti; d.T = d.mass * G;
    const out = [];
    for (let t = -settle; t < time; t += DT) {
        if (parcelAt != null && t >= parcelAt) d.parcel = true;
        const y = d.z + (rng ? gauss(rng) * noise : 0);
        d.step({T: pid.step(t < 0 ? z0 : target, y, DT)}, {x: 0, z: gustT == null ? 0 : gustAt(t - gustT, gust)}, DT);
        if (t >= 0) out.push([t, d.z]);
    }
    return {samples: out, drone: d, pid};
}
export function gauss(rng) { return Math.sqrt(-2 * Math.log(1 - rng() * 0.999999)) * Math.cos(6.283185 * rng()); }
export function seeded(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
