// İşığın sınması · səhnə obyektləri və jestlər: rəfdən cisim götürmə, cismi masada sürükləmə,
// fırlatma dəstəkləri (cisim və lazer), lazerin güc düyməsi, transportir, işıqlanan cisim (ox).
// Bütün cisimlər masadan rəfə sürüklənərək geri qaytarılır.
import {geom, toLocal, toWorld} from "./optics_trace.js";
import {TABLE_H, TRAY_Y, SLOTS, SLOT_W} from "./optics_draw.js";

const DEG = Math.PI / 180;
const snap = a => Math.round(a / DEG) * DEG;
export const MAX_ELEMENTS = 8;

export function createScene(ctx, st, D, api) {
    const {stage, kit} = ctx;
    const {fx} = kit;
    const W = stage.W, H = stage.H;
    let hoverEl = null;

    const hitEl = (el, p, margin = 8) => {
        const [lx, ly] = toLocal(el, p.x, p.y);
        const b = geom(el).box;
        const m = el.type === "mirror" ? 12 : margin;
        return lx > b[0] - m && lx < b[2] + m && ly > b[1] - m && ly < b[3] + m;
    };
    const elAt = p => { for (let i = st.elements.length - 1; i >= 0; i--) if (hitEl(st.elements[i], p)) return st.elements[i]; return null; };
    const elHandle = el => { const b = geom(el).box; return toWorld(el, (b[0] + b[2]) / 2, b[1] - 34); };
    const laserHandle = () => toWorld(st.laser, -112, 0);

    function moveGesture(target, p, {removable = true, onUp, onStart} = {}) {
        const dx = p.x - target.x, dy = p.y - target.y;
        let moved = false;
        st.dragging = target;
        onStart?.();
        return {
            move(q) {
                moved = true;
                target.x = fx.clamp(q.x - dx, 20, W - 20);
                target.y = fx.clamp(q.y - dy, 24, removable ? H - 20 : TABLE_H - 30);
                st.dragOverTray = removable && q.y > TRAY_Y - 6;
                api.invalidate();
            },
            up(q) {
                const over = st.dragOverTray;
                st.dragging = null; st.dragOverTray = false;
                if (!over && removable) target.y = Math.min(target.y, TABLE_H - 30);
                onUp?.(moved, over, q);
                api.invalidate();
                if (moved || over) api.changed();
            },
        };
    }

    function elementGesture(el, p, fromTray) {
        api.select(el.id);
        return moveGesture(el, p, {
            onUp(moved, over) {
                if (over && (moved || !fromTray)) { api.removeElement(el.id); return; }
                if (fromTray && !moved) api.placeDefault(el);
                if (moved || fromTray) api.sfx("place");
                api.touched();
            },
        });
    }

    // ── rəf ───────────────────────────────────────────────────────────────
    stage.add({
        z: 5,
        hit: p => p.y > TRAY_Y,
        cursor: "grab",
        draw(g) { D.trayIcons(g, st); D.trayLabels(g, st); },
        onPointerDown(p) {
            const kind = SLOTS[Math.floor(p.x / SLOT_W)];
            if (!kind) return null;
            if (kind === "prot") {
                if (st.prot.placed) return null;
                Object.assign(st.prot, {placed: true, x: p.x, y: p.y, att: null});
                return protGesture(p, true);
            }
            if (kind === "obj") {
                if (st.obj.placed) return null;
                Object.assign(st.obj, {placed: true, x: p.x, y: p.y + st.obj.h / 2});
                return objGesture(p, true);
            }
            if (st.elements.length >= MAX_ELEMENTS) { ctx.toast(`Masada ən çoxu ${MAX_ELEMENTS} cisim ola bilər.`, {kind: "warn"}); return null; }
            const el = api.addElement(kind, p.x, p.y);
            return elementGesture(el, p, true);
        },
    });

    // ── optik cisimlər ─────────────────────────────────────────────────────
    stage.add({
        z: 20,
        hit: p => !!elAt(p),
        cursor: "grab",
        draw(g) {
            hoverEl = stage.pointer.inside && !stage.dragging ? elAt(stage.pointer) : null;
            for (const el of st.elements) {
                D.element(g, el, {selected: el.id === st.sel, hovered: el === hoverEl, lifted: st.dragging === el});
            }
        },
        onPointerDown(p) { const el = elAt(p); return el ? elementGesture(el, p, false) : null; },
    });

    // ── şüalar, xəyal, fokuslar ─────────────────────────────────────────
    stage.add({z: 30, draw: g => api.drawRays(g)});

    // ── işıqlanan cisim (ox) ────────────────────────────────────────────
    const obj = st.obj;
    const objTipHit = p => Math.hypot(p.x - obj.x, p.y - (obj.y - obj.h)) < 15;
    const objBodyHit = p => Math.abs(p.x - obj.x) < 18 && p.y < obj.y + 10 && p.y > obj.y - obj.h;
    function objGesture(p, fromTray) {
        return moveGesture(obj, p, {onUp(moved, over) {
            if (fromTray && !moved) { api.placeObject(); api.touched(); return; }
            if (over) { obj.placed = false; ctx.announce("Cisim rəfə qaytarıldı"); } else api.touched();
        }});
    }
    stage.add({
        z: 42,
        get hidden() { return !obj.placed; },
        hit: p => obj.placed && (objTipHit(p) || objBodyHit(p)),
        get cursor() { return objTipHit(stage.pointer) ? "ns-resize" : "grab"; },
        draw(g, s, {hovered}) { D.objectArrow(g, obj, {hovered: hovered || st.dragging === obj}); },
        onPointerDown(p) {
            if (objTipHit(p)) {
                return {
                    move(q) { obj.h = fx.clamp(Math.round(obj.y - q.y), 20, 150); api.invalidate(); },
                    up() { api.invalidate(); api.changed(); api.touched(); },
                };
            }
            return objGesture(p);
        },
    });

    // ── lazer qutusu ────────────────────────────────────────────────────
    const L = st.laser;
    const laserLocal = p => toLocal(L, p.x, p.y);
    const onPower = p => { const [lx, ly] = laserLocal(p); return Math.hypot(lx + 48, ly) < 13; };
    stage.add({
        z: 44,
        hit(p) { const [lx, ly] = laserLocal(p); return lx > -74 && lx < 72 && Math.abs(ly) < 30; },
        get cursor() { return onPower(stage.pointer) ? "pointer" : "grab"; },
        draw(g, s, {hovered}) { D.laser(g, L, {color: api.laserColor(), on: L.on, hovered, white: L.white, bundle: L.bundle}); },
        onPointerDown(p) {
            if (onPower(p)) return {up(q) { if (onPower(q)) api.setPower(!L.on); }};
            return moveGesture(L, p, {removable: false, onUp: moved => { if (moved) api.touched(); }});
        },
    });

    // ── fırlatma dəstəkləri ─────────────────────────────────────────────
    let rotating = null;
    const handles = () => {
        const out = [{kind: "laser", pos: laserHandle()}];
        const el = st.elements.find(e => e.id === st.sel);
        if (el && st.dragging !== el) out.push({kind: "el", el, pos: elHandle(el)});
        return out;
    };
    const handleAt = p => handles().find(h => Math.hypot(p.x - h.pos[0], p.y - h.pos[1]) < 15) || null;
    stage.add({
        z: 46,
        hit: p => !!handleAt(p),
        cursor: "alias",
        draw(g) {
            const hv = stage.pointer.inside ? handleAt(stage.pointer) : null;
            for (const h of handles()) {
                const c = h.kind === "laser" ? L : h.el;
                const active = rotating === c || hv?.pos === h.pos || (hv && hv.kind === h.kind && hv.el === h.el);
                D.handle(g, c.x, c.y, h.pos[0], h.pos[1], active);
                if (rotating === c) {
                    const deg = Math.round(((c.rot / DEG) % 360 + 540) % 360 - 180);
                    kit.draw.tag(g, `${deg}°`, h.pos[0], h.pos[1] - 24, {bg: "#1d4ed8", color: "#fff", size: 12, border: "transparent"});
                }
            }
        },
        onPointerDown(p) {
            const h = handleAt(p);
            if (!h) return null;
            const target = h.kind === "laser" ? L : h.el;
            rotating = target;
            return {
                move(q) {
                    target.rot = h.kind === "laser"
                        ? snap(Math.atan2(target.y - q.y, target.x - q.x))
                        : snap(Math.atan2(q.y - target.y, q.x - target.x) + Math.PI / 2);
                    api.invalidate(); api.rotated(target.rot);
                    api.syncControls();
                },
                up() { rotating = null; api.changed(); api.touched(); },
            };
        },
    });

    // ── transportir ─────────────────────────────────────────────────────
    const P = st.prot;
    const protHit = p => { const d = Math.hypot(p.x - P.x, p.y - P.y); return d < 16 || (d > 68 && d < 100); };
    function protGesture(p, fromTray) {
        return moveGesture(P, p, {
            onStart() { P.att = null; },
            onUp(moved, over) {
                if (fromTray && !moved) { if (!api.attachProtractor(true)) Object.assign(P, {x: 600, y: 300}); return; }
                if (over) { P.placed = false; P.att = null; return; }
                if (!api.attachProtractor(false)) ctx.hint("Transportirin mərkəzini şüanın səthə düşdüyü nöqtəyə qoyun.");
                else api.touched();
            },
        });
    }
    stage.add({
        z: 50,
        get hidden() { return !P.placed; },
        hit: p => P.placed && protHit(p),
        cursor: "move",
        draw(g, s, {hovered}) { D.protractor(g, P, api.protEvent(), {hovered, labels: st.view.labels, fmt: kit.fmt}); },
        onPointerDown(p) { return protGesture(p); },
    });

    return {elAt};
}
