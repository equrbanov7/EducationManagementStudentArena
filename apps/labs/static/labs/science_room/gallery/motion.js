// Zalda gəzinti: insan addımına oxşar hərəkət — DOM və three.js yoxdur (Node testi eyni fayldadır).
// Hər istiqamət kritik sönən yayla gedir: yumşaq başlayır, yumşaq dayanır, hədəfi ötmür. Yol əyiləndə baxış döngəyə əvvəlcədən dönür.
import {EYE} from "./layout.js";

const KEYS = ["s", "lat", "yaw", "pitch", "y"], WALK = 2.5, RUN = 5.2, TURN = 1.35, AHEAD = 3.4, REST = 0.0006;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = t => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
export const turn = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Kritik sönən yay: [yeni yer, yeni sürət]. Kadr tezliyindən asılı deyil. */
export function damp(now, goal, speed, time, dt, max = Infinity) {
    const w = 2 / Math.max(0.0001, time), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const gap = clamp(now - goal, -max * time, max * time), aim = now - gap, t = (speed + w * gap) * dt;
    let at = aim + (gap + t) * e, v = (speed - w * t) * e;
    if ((goal - now > 0) === (at > goal)) { at = goal; v = 0; }
    return [at, v];
}

/** createWalker(path, {min, max, calm}) — vəziyyət + update(dt) → hərəkət davam edirmi. */
export function createWalker(path, {min, max, calm = false}) {
    const now = {s: min, lat: 0, yaw: 0, pitch: 0, y: EYE}, goal = {...now}, v = {s: 0, lat: 0, yaw: 0, pitch: 0, y: 0};
    const held = {move: 0, turn: 0, run: false}, drive = {move: 0, turn: 0, dm: 0, dt: 0}, fling = {s: 0, yaw: 0};
    let visit = null, follow = 1, followV = 0, steps = 0, bob = 0, dragging = false;
    const facing = () => (Math.cos(goal.yaw) < -0.2 ? -1 : 1);

    function update(dt) {
        const wantMove = held.move * (held.run ? RUN : WALK), wantTurn = held.turn * TURN;
        [drive.move, drive.dm] = damp(drive.move, wantMove, drive.dm, 0.24, dt);
        [drive.turn, drive.dt] = damp(drive.turn, wantTurn, drive.dt, 0.16, dt);
        if (!wantMove && Math.abs(drive.move) < 0.004) drive.move = drive.dm = 0;
        if (!wantTurn && Math.abs(drive.turn) < 0.002) drive.turn = drive.dt = 0;
        const fade = Math.exp(-dt * 3.2);
        fling.s = Math.abs(fling.s) < 0.03 ? 0 : fling.s * fade; fling.yaw = Math.abs(fling.yaw) < 0.01 ? 0 : fling.yaw * fade;
        if (!visit) {
            goal.s = clamp(goal.s + (drive.move * facing() + fling.s) * dt, min, max);
            goal.yaw += (drive.turn + fling.yaw) * dt;
        } else {
            // Uzaqdakı əsərə gedəndə əvvəl yola baxılır, divara yalnız çatanda dönülür (yana sürüşən baxış başgicəlləndirir).
            const left = visit.s - now.s, near = 1 - smooth((Math.abs(left) - 1.6) / 3.2), along = left < -6 ? Math.PI * Math.sign(visit.yaw || 1) : 0;
            goal.yaw = now.yaw + turn(along + turn(visit.yaw - along) * near - now.yaw);
            goal.lat = visit.lat * near; goal.y = EYE + (visit.y - EYE) * near;
        }
        let rest = 0;
        const far = Math.abs(goal.s - now.s), time = {s: dragging ? 0.09 : visit ? clamp(0.42 + far * 0.03, 0.42, 0.95) : 0.26, lat: 0.42, yaw: dragging ? 0.07 : visit ? 0.4 : 0.17, pitch: dragging ? 0.07 : 0.26, y: 0.42};
        for (const key of KEYS) {
            if (calm) { now[key] = goal[key]; v[key] = 0; continue; }
            [now[key], v[key]] = damp(now[key], goal[key], v[key], time[key], dt, key === "s" ? 9 : Infinity);
            rest = Math.max(rest, Math.abs(goal[key] - now[key]), Math.abs(v[key]) * 0.05);
        }
        const target = visit ? 0 : 1;
        if (calm) follow = target; else [follow, followV] = damp(follow, target, followV, 0.5, dt);
        steps += Math.abs(v.s) * dt;
        bob = calm || dragging ? 0 : 0.011 * smooth(Math.abs(v.s) / 1.6) * (1 - smooth((Math.abs(v.s) - 3) / 3));
        const busy = rest > REST || drive.move || drive.turn || fling.s || fling.yaw || wantMove || wantTurn || Math.abs(target - follow) > 0.002;
        if (!busy) { Object.assign(now, goal); follow = target; followV = 0; for (const key of KEYS) v[key] = 0; }
        return Boolean(busy);
    }
    /** Kameranın yeri: {x, y, z, yaw, pitch, roll}. */
    function view() {
        const p = path.point(now.s, now.lat), c = Math.cos(now.yaw), lead = c > 0 ? path.at(now.s + AHEAD).a - p.a : path.at(now.s - AHEAD).a - p.a;
        return {x: p.x, z: p.z, y: now.y + bob * Math.sin(steps * 8.4), yaw: p.a + now.yaw + lead * Math.abs(c) * 0.75 * follow, pitch: now.pitch, roll: bob * 0.16 * Math.sin(steps * 4.2)};
    }
    function leave() {
        if (!visit) return;
        visit = null; now.yaw = turn(now.yaw); goal.s = now.s + clamp(v.s * 0.2, -0.6, 0.6);
        Object.assign(goal, {lat: 0, pitch: 0, y: EYE, yaw: Math.sign(now.yaw) * Math.min(0.5, Math.abs(now.yaw))});
        goal.s = clamp(goal.s, min, max);
    }
    return {
        now, goal, held, update, view, leave,
        get visiting() { return Boolean(visit); }, get speed() { return v.s; },
        visit(to) { visit = {...to}; goal.s = clamp(to.s, min, max); goal.pitch = 0; fling.s = fling.yaw = 0; },
        walk(d) { leave(); goal.s = clamp(goal.s + d * facing(), min, max); },
        look(dx, dy = 0) { leave(); goal.yaw += dx; goal.pitch = clamp(goal.pitch + dy, -0.5, 0.5); },
        goTo(s) { leave(); goal.yaw = 0; goal.s = clamp(s, min, max); },
        jump(s) { now.s = goal.s = clamp(s, min, max); v.s = 0; },
        grab(on, speedS = 0, speedYaw = 0) { dragging = on; if (on) { fling.s = fling.yaw = 0; } else if (!calm) { fling.s = clamp(speedS, -4, 4) * facing(); fling.yaw = clamp(speedYaw, -1.6, 1.6); } },
        stop() { held.move = held.turn = 0; held.run = false; },
    };
}
