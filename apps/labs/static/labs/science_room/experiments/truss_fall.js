// Körpünün dağılması — sadə Verle fizikası (saf model, metr və saniyə): düyünlər maddi nöqtə, çubuqlar
// uzunluğu saxlayan bağ. Sınan çubuq ortadan ikiyə bölünür; su sürtünmə və Arximed qüvvəsi verir
// (taxta üzür, polad batır); maşın dörd nöqtəli bərk cisimdir və yolun üstünə düşür.
import {CELL, MATS, SPAN, lengthOf} from "./truss_model.js";

export const WATER = -8.05, BED = -9.35;
const H = 1 / 120, GRAV = 9.81;

/**
 * o: {members, nodes ([{c, r, sup}] — hesablayıcıdan), u (yerdəyişmələr, m), broken (indekslər), truck: {x, mass} | null}
 */
export function createFall({members, nodes, u, broken = [], truck = null}) {
    const pts = [], links = [], events = [];
    const at = new Map();
    const point = (x, y, rho, fixed = false) => { pts.push({x, y, px: x, py: y, w: fixed ? 0 : 1, rho, fixed, wet: y < WATER}); return pts.length - 1; };
    nodes.forEach((nd, i) => at.set(`${nd.c},${nd.r}`, point(nd.c * CELL + (u?.[i]?.x || 0), nd.r * CELL + (u?.[i]?.y || 0), 0, !!nd.sup && nd.sup.kind !== "roller")));
    const mass = pts.map(() => 0), vol = pts.map(() => 0);
    const link = (a, b, m, idx, half) => links.push({a, b, L: Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y), mat: m.mat, member: idx, half, deck: m.a.r === 0 && m.b.r === 0 && m.mat !== "cable"});
    members.forEach((m, i) => {
        const a = at.get(`${m.a.c},${m.a.r}`), b = at.get(`${m.b.c},${m.b.r}`), k = MATS[m.mat], w = k.A * lengthOf(m) / 2;
        if (broken.includes(i)) splitAt(a, b, m, i); else link(a, b, m, i, false);
        for (const q of [a, b]) { mass[q] += w * k.rho; vol[q] += w; }
    });
    // orta sıxlıq: yol örtüyü (taxta döşəmə) də nəzərə alınır
    pts.forEach((p, i) => { p.rho = mass[i] ? mass[i] / vol[i] : 7000; });

    function splitAt(a, b, m, idx) {
        const mx = (pts[a].x + pts[b].x) / 2, my = (pts[a].y + pts[b].y) / 2, rho = MATS[m.mat].rho;
        const p = point(mx, my, rho), q = point(mx, my, rho);
        pts[p].py += 0.012; pts[q].py += 0.02;                     // sınan uclar aralanır
        mass.push(5, 5); vol.push(5 / rho, 5 / rho);
        link(a, p, m, idx, true); link(q, b, m, idx, true);
        events.push({kind: "break", x: mx, y: my, mat: m.mat, member: idx});
    }

    let car = null;
    if (truck) {
        const add = (dx, dy) => { const i = point(truck.x + dx, dy, 1300); pts[i].w = 0.12; return i; };
        car = {rear: add(-4.1, 0.5), front: add(0, 0.5), top: add(-4.1, 2.4), nose: add(0, 2.4), speed: truck.speed || 0};
        car.links = [[car.rear, car.front], [car.front, car.nose], [car.nose, car.top], [car.top, car.rear], [car.rear, car.nose], [car.front, car.top]]
            .map(([a, b]) => ({a, b, L: Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y)}));
        for (const i of [car.rear, car.front, car.top, car.nose]) pts[i].px = pts[i].x - car.speed * H;
    }

    function relax(l, stiff = 1) {
        const a = pts[l.a], b = pts[l.b], sum = a.w + b.w;
        if (!sum) return 0;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, e = (d - l.L) / d;
        if (l.mat === "cable" && e < 0) return 0;
        const k = stiff * e / sum;
        a.x += dx * k * a.w; a.y += dy * k * a.w; b.x -= dx * k * b.w; b.y -= dy * k * b.w;
        return Math.abs(d - l.L) / l.L;
    }
    function wheel(i) {
        const p = pts[i], R = 0.5;
        if ((p.x < 0 || p.x > SPAN) && p.y < R && p.y > -1.2) { p.y = R; p.px = p.x - (p.x - p.px) * 0.96; return; }
        for (const l of links) {
            if (!l.deck) continue;
            const a = pts[l.a], b = pts[l.b];
            const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
            if (p.x < lo || p.x > hi || hi - lo < 0.2) continue;
            const t = (p.x - a.x) / (b.x - a.x), y = a.y + (b.y - a.y) * t, pen = y + R - p.y;
            if (pen <= 0 || pen > 1.1) continue;
            const wa = a.w * (1 - t), wb = b.w * t, s = p.w + wa * (1 - t) + wb * t || 1;
            p.y += pen * p.w / s; a.y -= pen * wa / s; b.y -= pen * wb / s;
        }
    }
    function step() {
        for (const p of pts) {
            if (p.fixed) continue;
            const vx = p.x - p.px, vy = p.y - p.py;
            const under = Math.max(0, Math.min(1, (WATER - p.y) / 0.5 + 0.5));
            if (under > 0.5 && !p.wet) { p.wet = true; events.push({kind: "splash", x: p.x, y: WATER, speed: Math.hypot(vx, vy) / H, car: !!car && p.w < 1}); }
            const drag = 1 - 0.001 - under * 0.022;
            const lift = under * Math.min(1.7, 1000 / p.rho) * GRAV;
            p.px = p.x; p.py = p.y;
            p.x += vx * drag; p.y += vy * drag + (lift - GRAV) * H * H;
        }
        for (let it = 0; it < 14; it++) {
            for (const l of links) {
                const e = relax(l);
                if (it === 13 && e > (l.mat === "timber" ? 0.05 : 0.09) && !l.half) l.fail = true;
            }
            if (car) { for (const l of car.links) relax(l); wheel(car.rear); wheel(car.front); }
            for (const p of pts) {
                if (p.fixed) continue;
                if (p.y < BED) { p.y = BED; p.px = p.x - (p.x - p.px) * 0.6; }
                if (p.y < -0.6 && !(car && p.w < 1 && p.y > -0.4)) {          // qaya divarları
                    if (p.x < 0.05) p.x = 0.05; else if (p.x > SPAN - 0.05) p.x = SPAN - 0.05;
                }
            }
        }
        for (let i = links.length - 1; i >= 0; i--) {
            const l = links[i];
            if (!l.fail) continue;
            links.splice(i, 1);
            splitAt(l.a, l.b, members[l.member], l.member);
        }
    }
    let acc = 0;
    return {
        pts, links, car, time: 0,
        /** dt saniyə irəlilədir, baş verən hadisələri (sınma, su sıçrayışı) qaytarır. */
        advance(dt) {
            this.time += dt;
            acc = Math.min(acc + dt, 0.1);
            while (acc >= H) { step(); acc -= H; }
            return events.splice(0);
        },
    };
}
