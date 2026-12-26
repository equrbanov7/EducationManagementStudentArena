// İkimərtəbəli muzeyin planı və gəzinti: qapıların yeri, divar, pilləkən, yol tapma. DOM və three.js yoxdur (Node testi: tests/js/science_room_v18_atrium.test.js).
// Oxlar: x sağa, z cənuba (giriş +z tərəfdədir), y yuxarı. Dönmə: irəli = (sin yaw, −cos yaw).
import {EYE} from "./layout.js";
import {damp, turn} from "./motion.js";

/** half: yarım en, deck: eyvanın dərinliyi, rise: ikinci mərtəbənin hündürlüyü, pitch: qapıdan qapıya məsafə, body: gəzənin radiusu. */
export const SIZE = {half: 10, deck: 3.4, rise: 4.8, top: 9.4, pitch: 4.6, corner: 1.5, body: 0.36, door: 2.8};
/** Pilləkən: iki qol və aralarında meydança. */
export const STAIR = {half: 2.3, steps: 14, tread: 0.32, landing: 1.5};
const RUN = STAIR.steps * STAIR.tread * 2 + STAIR.landing;
export const WING = {half: 3.1, depth: 6, high: 3.3, inside: 4.1};
const MIN_BAYS = 5, MAX_BAYS = 7, CELL = 0.5;
/** Xatirə qanadına bitişik qapılarda bu zallar durmur: orada sakitlik lazımdır. */
const PLAYFUL = new Set(["illusions", "demo"]);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Bir mərtəbənin divar yerləri, dolma ardıcıllığı ilə: əvvəl üzbəüz divar, sonra yanlar şimaldan cənuba. */
function slotsOf(floor, bays, depth, wing) {
    const {half, pitch, corner, rise} = SIZE, y = floor * rise, out = [];
    for (const side of [-1, 1]) out.push({floor, wall: "north", x: side * 6.25, y, z: -depth, nx: 0, nz: 1, quiet: !floor && wing && side < 0});
    for (let i = 0; i < bays; i++) for (const side of [-1, 1]) {
        if (!floor && wing && side < 0 && i < 2) continue;       // bu iki yer xatirə qanadının girişidir
        out.push({floor, wall: side < 0 ? "west" : "east", bay: i, x: side * half, y, z: -depth + corner + pitch * (i + 0.5), nx: -side, nz: 0, quiet: !floor && wing && side < 0 && i === 2});
    }
    return out;
}

/**
 * Binanın planı. builtin: hazır zallar (solemn olanı ayrıca qanada düşür), halls: yaradılmış zallar, free: «Sərbəst otaq» qapısı lazımdırmı.
 * Zallar mərtəbələrə yarıbayarı bölünür; bina 7 aralığa qədər uzanır, sığmayan yaradılmış zallar «Digər zallar» qapısındadır.
 */
export function planMuseum({builtin = [], halls = [], free = false}) {
    const solemn = builtin.find(h => h.solemn) || null, own = builtin.filter(h => h !== solemn), extra = free ? 1 : 0, wing = Boolean(solemn);
    const room = bays => 4 * bays + 4 - (wing ? 2 : 0);
    let bays = MIN_BAYS;
    while (room(bays) < own.length + halls.length + extra && bays < MAX_BAYS) bays++;
    while (room(bays) < own.length + extra + (halls.length ? 1 : 0)) bays++;      // hazır zal heç vaxt kənarda qalmır
    const fits = room(bays) >= own.length + halls.length + extra, shown = fits ? halls : halls.slice(0, room(bays) - own.length - extra - 1), rest = halls.slice(shown.length);
    const depth = (bays * SIZE.pitch) / 2 + SIZE.corner, inner = {x: SIZE.half - SIZE.deck, z: depth - SIZE.deck};
    const lower = slotsOf(0, bays, depth, wing), upper = slotsOf(1, bays, depth, wing), doors = [];
    const put = (slot, kind, hall) => { slot.used = true; doors.push({...slot, kind, hall, id: hall?.id ?? kind}); };

    if (free) put(lower.find(s => s.wall === "east" && s.bay === ((bays - 1) >> 1)), "free", null);
    const list = [...own, ...shown], total = list.length + extra + (rest.length ? 1 : 0), onLower = Math.min(lower.length, Math.max(Math.ceil(total / 2), total - upper.length)) - extra;
    const ground = list.slice(0, onLower), above = list.slice(onLower);
    for (const slot of lower.filter(s => !s.used)) {
        const at = slot.quiet ? ground.findIndex(h => h.builtin !== false && own.includes(h) && !PLAYFUL.has(h.id)) : 0;
        if (at >= 0 && ground.length) put(slot, "hall", ground.splice(at, 1)[0]);
    }
    const open = upper.filter(s => !s.used), all = [...ground, ...above];
    open.push(...lower.filter(s => !s.used));                    // yalnız başqa yer qalmayanda: sakit yerə də zal düşür
    all.forEach((hall, i) => put(open[i], "hall", hall));
    if (rest.length) put(open[all.length], "more", null);
    const gate = wing ? {x: -SIZE.half, z: -depth + SIZE.corner + SIZE.pitch} : null;
    if (gate) doors.push({floor: 0, wall: "wing", x: gate.x - WING.depth, y: 0, z: gate.z, nx: 1, nz: 0, kind: "memorial", hall: solemn, id: solemn.id});
    const blanks = [...lower, ...upper].filter(s => !s.used);
    doors.sort((a, b) => a.floor - b.floor || (b.kind === "memorial") - (a.kind === "memorial"));
    doors.forEach((d, i) => { d.no = i + 1; });

    const line = Array.from({length: bays + 1}, (_, i) => -depth + SIZE.corner + SIZE.pitch * i).filter(z => Math.abs(z) < inner.z - 1.2);
    // Xatirə qanadının qabağında sütun yoxdur, orada geniş bir tağ var (upper: sütun yalnız ikinci mərtəbədədir).
    const columns = [...[-1, 1].flatMap(sx => [...line, -inner.z, inner.z].map(z => ({x: sx * inner.x, z, upper: Boolean(gate) && sx < 0 && Math.abs(z - gate.z) < 0.1}))), ...[-1, 1].flatMap(sx => [-1, 1].map(sz => ({x: sx * 2.75, z: sz * inner.z})))];
    const foot = -inner.z + RUN, statues = [-1, 1].map(sx => ({x: sx * 4.5, z: foot - 0.9, half: 0.62}));
    const benches = [-1, 1].map(sx => ({x: sx * 3.4, z: Math.min(inner.z - 1, foot + 6.4), hw: 0.95, hd: 0.27, floor: 0}));
    return {bays, depth, inner, doors, blanks, rest, columns, statues, benches, wing: gate, stair: {top: -inner.z, foot}, start: {x: 0, z: depth - 1.1, yaw: 0, zone: "ground"}, arrive: {x: 0, z: -depth + 1.2, yaw: Math.PI, zone: "upper"}};
}

/** Pilləkənin z nöqtəsindəki hündürlüyü (gəzən üçün maili, meydança düz). */
export function stairHeight(plan, z) {
    const flight = STAIR.steps * STAIR.tread, up = plan.stair.foot - z, mid = SIZE.rise / 2;
    if (up <= flight) return clamp((up / flight) * mid, 0, mid);
    return mid + clamp(((up - flight - STAIR.landing) / flight) * mid, 0, mid);
}
export const heightAt = (plan, zone, z) => (zone === "upper" ? SIZE.rise : zone === "stair" ? stairHeight(plan, z) : 0);
/** Qapının qarşısında durulan yer; yaw qapıya baxır. */
export const frontOf = (door, far = 2.7) => ({x: door.x + door.nx * far, z: door.z + door.nz * far, zone: door.floor ? "upper" : "ground", yaw: Math.atan2(-door.nx, door.nz)});

/** Toqquşma: step(zone, x, z) → keçilən zona və ya null (divar, sürahi, sütun, kürsü). */
export function createGround(plan) {
    const {half, body: r} = SIZE, {depth, inner, stair, wing} = plan, sw = STAIR.half - r;
    const solid = [...plan.columns.filter(c => !c.upper).map(c => ({x: c.x, z: c.z, hw: 0.27, hd: 0.27})), ...plan.statues.map(s => ({x: s.x, z: s.z, hw: s.half, hd: s.half})), ...plan.benches];
    const onGround = (x, z) => {
        const hall = Math.abs(x) <= half - r && Math.abs(z) <= depth - r;
        const side = wing && x <= -half + r + 0.01 && x >= -half - WING.depth + r && Math.abs(z - wing.z) <= WING.half - r;
        if (!hall && !side) return false;
        if (Math.abs(x) < STAIR.half + r && z > stair.top - r && z < stair.foot + r) return false;
        return !solid.some(o => Math.abs(x - o.x) < o.hw + r && Math.abs(z - o.z) < o.hd + r);
    };
    const onUpper = (x, z) => Math.abs(x) <= half - r && Math.abs(z) <= depth - r && !(Math.abs(x) < inner.x + r && Math.abs(z) < inner.z + r);
    const onStair = (x, z) => Math.abs(x) <= sw && z >= stair.top - r && z <= stair.foot + r;
    function step(zone, x, z) {
        if (zone === "ground") return onGround(x, z) ? "ground" : onStair(x, z) && z > stair.foot - 1 ? "stair" : null;
        if (zone === "upper") return onUpper(x, z) ? "upper" : onStair(x, z) && z < stair.top + 1 ? "stair" : null;
        if (onStair(x, z)) return "stair";
        if (z > stair.foot && onGround(x, z)) return "ground";
        return z < stair.top && onUpper(x, z) ? "upper" : null;
    }
    /** İki nöqtə arasında düz yol açıqdırmı. */
    function clear(a, b) {
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15);
        let zone = a.zone;
        for (let i = 1; i <= n && zone; i++) zone = step(zone, a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n);
        return zone === b.zone;
    }
    return {step, clear};
}

/** Ən qısa yol (A*): [{x, z, zone}, …] və ya null. Son nöqtə hədəfin özüdür. */
export function findRoute(ground, from, to) {
    if (ground.clear(from, to)) return [{x: to.x, z: to.z, zone: to.zone}];
    const key = n => `${n.zone[0]}${n.i},${n.j}`, start = {zone: from.zone, i: 0, j: 0, x: from.x, z: from.z, g: 0, f: 0}, heap = [start], best = new Map([[key(start), 0]]);
    const less = (a, b) => heap[a].f < heap[b].f, swap = (a, b) => { [heap[a], heap[b]] = [heap[b], heap[a]]; };
    const push = n => { let k = heap.push(n) - 1; while (k && less(k, (k - 1) >> 1)) { swap(k, (k - 1) >> 1); k = (k - 1) >> 1; } };
    const pop = () => {
        const first = heap[0], end = heap.pop();
        if (heap.length) { heap[0] = end; for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && less(c, m)) m = c; if (m === k) break; swap(k, m); k = m; } }
        return first;
    };
    // Mərtəbə fərqi pilləkənin ətrafından keçir; sadə qiymətləndirmə kifayətdir.
    const guess = n => Math.hypot(n.x - to.x, n.z - to.z);
    for (let guard = 0; heap.length && guard < 40000; guard++) {
        const n = pop();
        if (n.g > best.get(key(n))) continue;
        if (Math.hypot(n.x - to.x, n.z - to.z) < 1.2 && ground.clear(n, to)) {
            const raw = [{x: to.x, z: to.z, zone: to.zone}];
            for (let p = n; p; p = p.from) raw.unshift({x: p.x, z: p.z, zone: p.zone});
            const out = [];
            for (let a = 0; a < raw.length - 1;) { let b = raw.length - 1; while (b > a + 1 && !ground.clear(raw[a], raw[b])) b--; out.push(raw[b]); a = b; }
            return out;
        }
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
            if (!di && !dj) continue;
            const x = from.x + (n.i + di) * CELL, z = from.z + (n.j + dj) * CELL, zone = ground.step(n.zone, x, z);
            if (!zone) continue;
            const next = {zone, i: n.i + di, j: n.j + dj, x, z, g: n.g + CELL * Math.hypot(di, dj), from: n}, id = key(next);
            if (next.g >= (best.get(id) ?? Infinity) || !ground.clear(n, next)) continue;
            best.set(id, next.g); next.f = next.g + guess(next); push(next);
        }
    }
    return null;
}

const WALK = 3.1, RUN_SPEED = 5.6, TURN = 1.7, PITCH = 0.75;

/** Gəzən: basılı saxlanan düymələr, baxış və hazır yol. update(dt) → hərəkət davam edirmi. */
export function createStroll(plan, ground, {calm = false} = {}) {
    const now = {...plan.start, y: EYE, pitch: 0.06}, held = {ahead: 0, side: 0, turn: 0, run: false}, look = {yaw: now.yaw, pitch: now.pitch};
    let vx = 0, vz = 0, vy = 0, spin = 0, vYaw = 0, vPitch = 0, path = null, face = null, steps = 0, done = null;

    /** Divara dəyəndə dayanmır, divar boyu sürüşür. */
    function shift(dx, dz) {
        for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]]) {
            const zone = (mx || mz) && ground.step(now.zone, now.x + mx, now.z + mz);
            if (zone) { now.x += mx; now.z += mz; now.zone = zone; return Math.hypot(mx, mz); }
        }
        return 0;
    }
    function finish(ok) { const fn = done; path = null; done = null; fn?.(ok); }
    function update(dt) {
        let wantX = 0, wantZ = 0;
        const manual = held.ahead || held.side;
        if (manual && path) { face = null; finish(false); }
        if (manual) {
            const speed = (held.run ? RUN_SPEED : WALK) / Math.hypot(held.ahead, held.side), s = Math.sin(now.yaw), c = Math.cos(now.yaw);
            wantX = (s * held.ahead + c * held.side) * speed; wantZ = (-c * held.ahead + s * held.side) * speed;
        } else if (path) {
            const to = path[0], dx = to.x - now.x, dz = to.z - now.z, gap = Math.hypot(dx, dz), last = path.length === 1;
            if (gap < (last ? 0.08 : 0.3)) { path.shift(); if (!path.length) finish(true); }
            else {
                const speed = last ? Math.min(4.4, 0.35 + gap * 2.2) : 4.4;
                wantX = (dx / gap) * speed; wantZ = (dz / gap) * speed;
                if (gap > 0.7 || !last) look.yaw = now.yaw + turn(Math.atan2(dx, -dz) - now.yaw);
                if (gap > 0.7) look.pitch *= 1 - Math.min(1, dt * 2);
            }
        }
        if (!path && face !== null) { look.yaw = now.yaw + turn(face - now.yaw); look.pitch = 0.12; face = null; }
        const k = calm ? 1 : 1 - Math.exp(-dt * (path ? 9 : 7));
        vx += (wantX - vx) * k; vz += (wantZ - vz) * k;
        if (!wantX && !wantZ && Math.hypot(vx, vz) < 0.02) vx = vz = 0;
        const went = vx || vz ? shift(vx * dt, vz * dt) : 0;
        if ((vx || vz) && !went) { vx = vz = 0; if (path) finish(false); }
        steps += went;
        spin += (held.turn * TURN - spin) * (1 - Math.exp(-dt * 9)); if (!held.turn && Math.abs(spin) < 0.01) spin = 0;
        look.yaw += spin * dt;
        const ease = path ? 0.42 : 0.09, bob = calm ? 0 : 0.014 * clamp(Math.hypot(vx, vz) / 3, 0, 1) * Math.sin(steps * 4.6), level = heightAt(plan, now.zone, now.z) + EYE;
        if (calm) { now.yaw = look.yaw; now.pitch = look.pitch; now.y = level; } else {
            [now.yaw, vYaw] = damp(now.yaw, look.yaw, vYaw, ease, dt); [now.pitch, vPitch] = damp(now.pitch, look.pitch, vPitch, ease, dt); [now.y, vy] = damp(now.y, level, vy, 0.12, dt);
        }
        now.bob = bob;
        const busy = Boolean(vx || vz || spin || path || manual || held.turn || Math.abs(now.yaw - look.yaw) > 0.0008 || Math.abs(now.pitch - look.pitch) > 0.0008 || Math.abs(now.y - level) > 0.001);
        if (!busy) { now.yaw = look.yaw = turn(now.yaw); now.pitch = look.pitch; now.y = level; now.bob = 0; vYaw = vPitch = vy = 0; }
        return busy;
    }
    return {
        now, held, update,
        get travelling() { return Boolean(path); },
        look(dYaw, dPitch = 0) { if (path) finish(false); face = null; look.yaw += dYaw; look.pitch = clamp(look.pitch + dPitch, -PITCH, PITCH); },
        /** Hədəfə yeriyir; Promise: çatdısa true. */
        go(to) {
            if (path) finish(false);
            const route = findRoute(ground, now, to);
            if (!route) return Promise.resolve(false);
            face = to.yaw ?? null; path = route;
            return new Promise(resolve => { done = resolve; });
        },
        place(to) { if (path) finish(false); vx = vz = spin = vYaw = vPitch = vy = 0; face = null; Object.assign(now, {x: to.x, z: to.z, zone: to.zone, yaw: to.yaw || 0, pitch: to.pitch ?? 0.04, y: heightAt(plan, to.zone, to.z) + EYE}); look.yaw = now.yaw; look.pitch = now.pitch; },
        stop() { held.ahead = held.side = held.turn = 0; held.run = false; },
    };
}

/** Gəzənin yaxınlığındakı qapı: eyni mərtəbədə, `reach` metrdən yaxın və baxış tərəfində. */
export function nearestDoor(plan, now, reach = 4.8) {
    let best = null, score = reach;
    const floor = now.zone === "upper" ? 1 : 0;
    if (now.zone === "stair") return null;
    for (const d of plan.doors) {
        const dx = d.x - now.x, dz = d.z - now.z, gap = Math.hypot(dx, dz);
        if (d.floor !== floor || gap > reach) continue;
        const facing = (dx * Math.sin(now.yaw) - dz * Math.cos(now.yaw)) / (gap || 1), v = gap + (1 - facing) * 1.6;
        if (facing > 0.25 && v < score) { score = v; best = d; }
    }
    return best;
}
