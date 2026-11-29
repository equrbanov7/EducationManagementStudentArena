// Planet orbitləri · səhnə obyektləri: kosmos (orbitlər, cisimlər, vektorlar, qatlar) və onun jestləri
// (planeti sürükləmək, sürət oxunu çəkmək), rəfdəki əşyalar (planet, Ay, saniyəölçən), HUD.
import {TYPE_COLOR} from "./kepler_draw.js";
import {starRadius, hillRadius} from "./kepler_physics.js";

export const HUD = {x: 944, y: 16, w: 240, h: 182};
export const TRAY = {x: 944, y: 560, w: 240, h: 146};
const inRect = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const TAU = Math.PI * 2;

export function createScene(K) {
    const {ctx, st, sys, view, P, trackers, sweeps, trails, KMS} = K;
    const {stage, kit} = ctx;
    const {draw, fx} = kit;
    const fmt = kit.fmt;
    const particles = stage.add(fx.createParticles({z: 60}));
    const screen = b => view.toS(b.x, b.y);
    const lightDir = b => { const s = sys.star(); const [x, y] = screen(b), [sx, sy] = screen(s); return [sx - x, sy - y]; };

    /** İki cisim proqnozu: periheli ulduzun içindədirsə (və ona doğru gedirsə) — düşəcək; ε ≥ 0 — gedəcək. */
    function fate(b, el) {
        const inward = el.rx * (b.vx - el.host.vx) + el.ry * (b.vy - el.host.vy) < 0;
        if (el.host.kind === "star" && el.rp < starRadius(el.host.m) && (el.bound || inward)) return "crash";
        return el.bound ? "" : "escape";
    }
    function bodyAt(p, filter = () => true) {
        let best = null, bd = Infinity;
        for (const b of sys.bodies) {
            if (!filter(b)) continue;
            const [x, y] = screen(b), d = Math.hypot(p.x - x, p.y - y);
            if (d < K.pxR(b) + 9 && d < bd) { best = b; bd = d; }
        }
        return best;
    }
    function handlePos(b) {
        const r = sys.rel(b);
        const [x, y] = screen(b), k = K.vpx();
        return [x + r.vx * k, y - r.vy * k];
    }
    function onHandle(p) {
        const b = K.selected();
        if (!b) return null;
        const [hx, hy] = handlePos(b), [x, y] = screen(b);
        return Math.hypot(p.x - hx, p.y - hy) < 13 && Math.hypot(hx - x, hy - y) > K.pxR(b) + 3 ? b : null;
    }

    // ── sürət oxunun çəkilməsi: dairəvi və qaçış sürətinə «maqnit» ─────────
    function velocityGesture(b) {
        K.beginEdit("vel");
        let snap = "";
        ctx.hint("Oxun ucunu çəkin: yaşıl halqa — dairəvi, qırmızı — qaçış sürəti. Buraxanda planet uçacaq.");
        return {
            move(p) {
                const [x, y] = screen(b), k = K.vpx(), r = sys.rel(b);
                let vx = (p.x - x) / k, vy = -(p.y - y) / k;
                const rr = Math.hypot(r.rx, r.ry), vc = Math.sqrt(r.mu / rr), ve = Math.SQRT2 * vc;
                const ux = -r.ry / rr, uy = r.rx / rr, sgn = vx * ux + vy * uy >= 0 ? 1 : -1;
                const cx = sgn * ux * vc, cy = sgn * uy * vc, sp = Math.hypot(vx, vy);
                snap = "";
                if (Math.hypot(vx - cx, vy - cy) < 0.05 * vc) { vx = cx; vy = cy; snap = "dairəvi"; }
                else if (sp > 0 && Math.abs(sp - ve) < 0.012 * ve) { vx *= ve / sp; vy *= ve / sp; snap = "parabolik"; }
                K.setVelocityRel(b, vx, vy);
                K.dragTag = {b, snap};
            },
            up() { K.dragTag = null; ctx.hint(""); K.finishEdit([b]); if (snap) ctx.announce(`Sürət: ${snap}`); },
        };
    }
    function positionGesture(b, p0) {
        K.beginEdit("pos");
        const [bx, by] = screen(b), offX = p0.x - bx, offY = p0.y - by;
        const moons = sys.bodies.filter(o => o.hostId === b.id && o.kind === "moon");
        let moved = false;
        return {
            move(p) {
                moved = true;
                const host = sys.host(b);
                let [wx, wy] = view.toW(p.x - offX, p.y - offY);
                const rx = wx - host.x, ry = wy - host.y, r = Math.hypot(rx, ry) || 1e-6;
                const rmin = host.kind === "star" ? starRadius(host.m) * 2.5 : Math.max(0.01, 3.2 * K.pxR(host) / view.s);
                if (r < rmin) { wx = host.x + rx / r * rmin; wy = host.y + ry / r * rmin; }
                if (b.kind === "moon" && host.kind === "planet") {
                    const rH = hillRadius(host.m, sys.star().m, Math.hypot(host.x - sys.star().x, host.y - sys.star().y));
                    if (r > 0.5 * rH) { wx = host.x + rx / r * 0.5 * rH; wy = host.y + ry / r * 0.5 * rH; }
                }
                const dx = wx - b.x, dy = wy - b.y;
                b.x = wx; b.y = wy;
                for (const m of moons) { m.x += dx; m.y += dy; }
                K.dragTag = {b, snap: ""};
            },
            up() { K.dragTag = null; ctx.hint(""); if (moved) K.finishEdit([b]); else { st.editing = null; } },
        };
    }

    // ── kosmos obyekti ─────────────────────────────────────────────────
    stage.add({
        z: 10,
        hit(p) { return !!(onHandle(p) || bodyAt(p, b => b.kind !== "star")); },
        cursor: "grab",
        onPointerDown(p) {
            const hb = onHandle(p);
            if (hb) return velocityGesture(hb);
            const b = bodyAt(p, o => o.kind !== "star");
            if (!b) return null;
            K.select(b);
            ctx.hint("Sürükləyin — planetin yeri dəyişir, sürət oxu eyni qalır.");
            return positionGesture(b, p);
        },
        draw(g) {
            const sel = K.selected(), star = sys.star();
            const hov = stage.dragging ? null : bodyAt(stage.pointer, b => b.kind !== "star");
            if (st.areas && sweeps.state.bodyId != null) {
                const b = sys.byId(sweeps.state.bodyId), h = b && sys.host(b);
                if (h) P.sweeps(g, view, h.x, h.y, sweeps);
            }
            if (st.trail) {
                for (const b of sys.bodies) {
                    const tr = trails.get(b.id), h = tr && sys.byId(tr.hostId);
                    if (h) P.trail(g, view, tr.pts, b.color, h.x, h.y);
                }
            }
            // proqnoz (redaktə zamanı) və seçilmiş cismin oskulyasiya orbiti
            for (const b of sys.bodies) {
                if (b.kind === "star") continue;
                const editingThis = (st.editing && K.dragTag?.b === b) || (stage.paused && b === sel);
                const showSel = b === sel && (st.foci || st.apsides || !st.trail);
                if (!editingThis && !showSel) continue;
                const el = sys.elements(b);
                P.conic(g, view, el.host.x, el.host.y, el, editingThis ? TYPE_COLOR[el.type] : b.color,
                    {dashed: editingThis, alpha: editingThis ? 0.95 : 0.45, width: editingThis ? 2 : 1.2, maxR: 30});
            }
            if (sel) {
                const el = sys.elements(sel);
                if (st.foci) P.foci(g, view, el.host.x, el.host.y, el);
                if (st.apsides) P.apsides(g, view, el.host.x, el.host.y, el, KMS, sel.kind === "moon" ? ["Perigey", "Apogey"] : ["Periheli", "Afeli"]);
            }
            const [sx, sy] = screen(star);
            P.star(g, sx, sy, star.m, K.pxR(star), stage.time, st.flash);
            if (Math.hypot(star.vx, star.vy) > 0.004) {
                const [cx, cy] = view.toS(0, 0);
                g.strokeStyle = "rgba(226,232,240,.6)"; g.lineWidth = 1.2;
                g.beginPath(); g.moveTo(cx - 5, cy); g.lineTo(cx + 5, cy); g.moveTo(cx, cy - 5); g.lineTo(cx, cy + 5); g.stroke();
            }
            for (const b of sys.bodies) {
                if (b.kind === "star") continue;
                const [x, y] = screen(b), [lx, ly] = lightDir(b), r = K.pxR(b);
                P.planet(g, x, y, r, b.color, lx, ly, {kind: b.kind, selected: b === sel, hovered: b === hov});
                if (st.vel && b !== sel) {
                    const rr = sys.rel(b), k = K.vpx();
                    P.vector(g, x, y, rr.vx * k, -rr.vy * k, "rgba(74,222,128,.8)");
                }
                if (st.force) {
                    const k = 26, a = Math.hypot(b.ax, b.ay), f = Math.min(150, k * Math.sqrt(a / 39.48));
                    if (a > 0) P.vector(g, x, y, b.ax / a * f, -b.ay / a * f, "#fb923c", b === sel ? "F" : "");
                }
                const nameY = y + r + 13;
                g.font = draw.font(11, 700); g.textAlign = "center"; g.fillStyle = b === sel ? "#f8fafc" : "rgba(226,232,240,.7)";
                g.fillText(b.name, x, nameY);
            }
            offscreen(g, sel);
            if (sel) {
                const el = sys.elements(sel), [x, y] = screen(sel), [hx, hy] = handlePos(sel), k = K.vpx();
                P.velocityHandle(g, x, y, hx, hy, el.vc * k, el.vesc * k, st.editing === "vel");
                if (st.vel) { g.font = draw.font(11, 800); g.fillStyle = "#86efac"; g.textAlign = "left"; g.fillText("v", hx + 9, hy - 7); }
            }
            if (K.dragTag) {
                const b = K.dragTag.b, el = sys.elements(b), [x, y] = screen(b);
                const snap = K.dragTag.snap ? ` · ${K.dragTag.snap}` : "";
                draw.tag(g, `r = ${fmt(el.r, 3)} a.v.   v = ${fmt(el.v * KMS, 1)} km/s${snap}`, x, y - K.pxR(b) - 30, {bg: "rgba(29,78,216,.92)", color: "#fff", size: 12, border: "rgba(255,255,255,.2)"});
                const f = fate(b, el), warn = f === "crash" ? "ulduza düşəcək!" : f === "escape" ? "orbit açıqdır — sistemi tərk edəcək" : "";
                if (warn) draw.tag(g, warn, x, y - K.pxR(b) - 54, {bg: "rgba(185,28,28,.92)", color: "#fff", size: 11, border: "rgba(255,255,255,.2)"});
            }
        },
    });

    /** Kadrdan kənardakı cisimlər üçün kənarda ox + ad + məsafə. */
    function offscreen(g, sel) {
        const star = sys.star(), m = 22;
        for (const b of sys.bodies) {
            if (b.kind === "star") continue;
            const [x, y] = screen(b);
            if (x > -4 && x < stage.W + 4 && y > -4 && y < stage.H + 4) continue;
            const dx = x - view.cx, dy = y - view.cy;
            const k = Math.min((dx > 0 ? stage.W - m - view.cx : view.cx - m) / Math.abs(dx || 1e-9), (dy > 0 ? stage.H - m - view.cy : view.cy - m) / Math.abs(dy || 1e-9));
            const ex = view.cx + dx * k, ey = view.cy + dy * k, a = Math.atan2(dy, dx);
            g.save(); g.translate(ex, ey); g.rotate(a);
            g.fillStyle = b.color; g.globalAlpha = b === sel ? 1 : 0.75;
            g.beginPath(); g.moveTo(10, 0); g.lineTo(-6, -7); g.lineTo(-6, 7); g.closePath(); g.fill();
            g.restore();
            const r = Math.hypot(b.x - star.x, b.y - star.y);
            P.label(g, `${b.name} · ${fmt(r, 1)} a.v.`, ex - Math.cos(a) * 52, ey - Math.sin(a) * 18, b === sel ? "#f8fafc" : "#cbd5e1", 10);
        }
    }

    // ── rəfdəki əşyalar ────────────────────────────────────────────────
    const freeSpace = p => !inRect(HUD, p) && !inRect(TRAY, p) && p.x > 4 && p.x < stage.W - 4 && p.y > 4 && p.y < stage.H - 4;
    const planetToken = stage.add({
        x: 992, y: 668, w: 56, h: 60, z: 40, draggable: true, token: "planet",
        draw(g, s, {hovered, dragging}) {
            const r = dragging ? 11 : 12, cy = this.y - 34;
            P.planet(g, this.x, cy, r, "#60a5fa", -1, -0.6);
            if (hovered && !dragging) draw.grabHalo(g, this.x, cy, r + 8, false);
            if (!dragging) { g.font = draw.font(11, 700); g.fillStyle = "#cbd5e1"; g.textAlign = "center"; g.fillText("Planet", this.x, this.y + 8); }
        },
        onDrop() {
            const q = {x: this.x, y: this.y - 34};
            if (freeSpace(q)) { const [wx, wy] = view.toW(q.x, q.y); K.addPlanet(wx, wy); }
            return false;
        },
    });
    const moonToken = stage.add({
        x: 1064, y: 668, w: 50, h: 60, z: 40, draggable: true, token: "moon",
        draw(g, s, {hovered, dragging}) {
            const cy = this.y - 34;
            P.planet(g, this.x, cy, 7, "#cbd5e1", -1, -0.6, {kind: "moon"});
            if (hovered && !dragging) draw.grabHalo(g, this.x, cy, 14, false);
            if (!dragging) { g.font = draw.font(11, 700); g.fillStyle = "#cbd5e1"; g.textAlign = "center"; g.fillText("Ay (peyk)", this.x, this.y + 8); }
        },
        onDrop() {
            const q = {x: this.x, y: this.y - 34};
            const pl = bodyAt(q, b => b.kind === "planet") || nearestPlanet(q, 60);
            if (pl) K.addMoon(pl, q); else ctx.toast("Ayı planetin üzərinə (yaxınlığına) buraxın.", {kind: "warn"});
            return false;
        },
    });
    function nearestPlanet(p, maxPx) {
        let best = null, bd = maxPx;
        for (const b of sys.bodies) { if (b.kind !== "planet") continue; const [x, y] = screen(b), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = b; } }
        return best;
    }
    const WATCH_HOME = {x: 1136, y: 668};
    const watch = stage.add({
        x: WATCH_HOME.x, y: WATCH_HOME.y, w: 46, h: 62, z: 45, draggable: true, token: "watch", home: {...WATCH_HOME},
        hit(p) { const r = this.attached ? 12 : 16; return Math.hypot(p.x - this.x, p.y - (this.y - 34)) < r + 9; },
        update() {
            const b = st.watchId != null && sys.byId(st.watchId);
            this.attached = !!b && stage.dragging !== this;
            if (this.attached) { const [x, y] = screen(b), r = K.pxR(b); this.x = x + r + 20; this.y = y + 34 - r - 16; }
        },
        draw(g, s, {hovered, dragging}) {
            const b = st.watchId != null && sys.byId(st.watchId);
            const pr = b && trackers.progress(b);
            const r = this.attached ? 11 : 15, cy = this.y - 34;
            if (this.attached) {
                const [x, y] = screen(b);
                g.strokeStyle = "rgba(167,139,250,.6)"; g.lineWidth = 1; g.setLineDash([2, 3]);
                g.beginPath(); g.moveTo(x, y); g.lineTo(this.x, cy); g.stroke(); g.setLineDash([]);
            }
            P.watch(g, this.x, cy, r, pr ? pr.frac : 0, !!pr);
            if (hovered && !dragging) draw.grabHalo(g, this.x, cy, r + 8, false);
            if (this.attached && pr) {
                draw.tag(g, `${fmt(pr.elapsed, 3)} il`, this.x + 2, cy + r + 13, {bg: "rgba(76,29,149,.9)", color: "#ede9fe", size: 10, border: "rgba(255,255,255,.15)"});
            } else if (!dragging && !this.attached) {
                g.font = draw.font(11, 700); g.fillStyle = "#cbd5e1"; g.textAlign = "center"; g.fillText("Saniyəölçən", this.x, this.y + 8);
            }
        },
        onDrop() {
            const q = {x: this.x, y: this.y - 34};
            const b = bodyAt(q, o => o.kind !== "star") || nearestBody(q, 50);
            if (b) { K.attachWatch(b); return true; }
            if (st.watchId != null) K.detachWatch();
            return false;
        },
    });
    function nearestBody(p, maxPx) {
        let best = null, bd = maxPx;
        for (const b of sys.bodies) { if (b.kind === "star") continue; const [x, y] = screen(b), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = b; } }
        return best;
    }

    // ── fon və üst qat: kosmos, şəbəkə, rəf, HUD, sürükləmə ipucları ─────
    stage.on("background", g => {
        P.space(g, stage.W, stage.H, stage.time);
        P.grid(g, view, sys.star());
        P.scaleBar(g, view, 24, 676, sys.t);
        P.tray(g, TRAY.x, TRAY.y, TRAY.w, TRAY.h);
        const b = st.watchId != null && sys.byId(st.watchId), last = b && trackers.get(b.id)?.last;
        draw.lcd(g, TRAY.x + 16, TRAY.y + 30, TRAY.w - 32, 22, last ? `T = ${fmt(last.T, 3)} il` : b ? "ölçülür…" : "--,--- il",
            {title: "", color: "#c4b5fd", bg: "#140d2b"});
    });
    stage.on("overlay", g => {
        const sel = K.selected();
        let info = sys.count() > 1 ? null : false;
        if (sel) {
            const el = sys.elements(sel);
            const f = fate(sel, el), warn = f === "crash" ? "Diqqət: ulduza düşəcək" : f === "escape" ? "Açıq orbit: qayıtmayacaq" : "";
            info = {name: sel.name, color: sel.color, type: el.type, e: el.e, a: el.a, T: el.T, r: el.r, v: el.v * KMS, bound: el.bound, warn};
        }
        P.hud(g, HUD.x, HUD.y, HUD.w, info);
        if (st.areas && sweeps.state.bodyId != null) {
            draw.tag(g, `Bərabər sahələr: hər sektor Δt = ${fmt(sweeps.state.dt, 3)} il`, 20, 640, {align: "left", bg: "rgba(8,13,28,.8)", color: "#a5f3fc", size: 11, border: "rgba(34,211,238,.35)"});
        }
        const d = stage.dragging;
        if (!d) return;
        if (d === planetToken) {
            const star = sys.star(), [sx, sy] = screen(star), q = {x: d.x, y: d.y - 34};
            if (!freeSpace(q)) return;
            const R = Math.hypot(q.x - sx, q.y - sy);
            g.strokeStyle = "rgba(96,165,250,.6)"; g.setLineDash([5, 6]); g.lineWidth = 1.4;
            g.beginPath(); g.arc(sx, sy, R, 0, TAU); g.stroke(); g.setLineDash([]);
            const r = R / view.s, v = Math.sqrt(39.478 * star.m / r) * KMS;
            P.label(g, `r = ${fmt(r, 2)} a.v. · dairəvi v = ${fmt(v, 1)} km/s`, q.x, q.y - 26, "#bfdbfe");
        } else if (d === moonToken || d === watch) {
            for (const b of sys.bodies) {
                if (b.kind === "star" || (d === moonToken && b.kind !== "planet")) continue;
                const [x, y] = screen(b);
                draw.grabHalo(g, x, y, K.pxR(b) + 12 + 2 * Math.sin(stage.time * 6), Math.hypot(d.x - x, d.y - 34 - y) < 40);
            }
        }
    });

    return {
        burst(wx, wy) {
            const [x, y] = view.toS(wx, wy);
            particles.emit({x, y, count: 46, kind: "spark", speed: 160, spread: TAU, life: 0.9, size: 2.6, color: P.starColor(sys.star().m), drag: 2});
        },
        watchHome() { watch.attached = false; stage.returnHome(watch); },
    };
}
