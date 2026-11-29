// Elektrik dövrəsi — montaj lövhəsinin əl ilə idarəsi (səhnə obyektləri və jestlər).
//   • rəfdən element sürüklə → lövhədə ən yaxın boş yerə oturur (ızgaraya bağlanır);
//   • düyün nöqtəsindən (vint) sürüklə → yeni məftil çəkilir;
//   • elementin gövdəsini sürüklə → yerini dəyiş; rəfə at → sil;
//   • elementin ucunu (ayağını) sürüklə → digər uc ətrafında 90°-lik addımlarla fırlat;
//   • məftilin ucunu sürüklə → uzat/qısalt; klik → seç, açara klik → aç/qapa, cüt klik → fırlat;
//   • voltmetri (multimetr) lövhəyə qoy, qırmızı/qara zondları düyünlərə sürüklə.
import {BOARD, GRID, TRAY, NAMES, fits, inGrid, key, px, same, snap} from "./circuit_model.js";

const SLOT = 90;
export const TRAY_KINDS = [
    {kind: "battery", label: "Batareya", sample: {type: "battery", emf: 4.5, r: 0.5}},
    {kind: "resistor", label: "Rezistor", sample: {type: "resistor", R: 10}},
    {kind: "bulb", label: "Lampa", sample: {type: "bulb", spec: "b6"}},
    {kind: "switch", label: "Açar", sample: {type: "switch", closed: false}},
    {kind: "ammeter", label: "Ampermetr", sample: {type: "ammeter"}},
    {kind: "voltmeter", label: "Voltmetr"},
    {kind: "wire", label: "Məftil", sample: {type: "wire"}},
];

export function createBoard(ctx, S, D, on) {
    const {stage, kit} = ctx;
    const {fx} = kit;
    const step = GRID.step;
    const inRect = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    const sparks = stage.add(fx.createParticles({z: 60}));
    let preview = null, trash = false, lastClick = {e: null, t: 0}, hoverItem = null;

    const ends = e => {
        const v = e.vis || {x: 0, y: 0}, pa = px(e.a), pb = px(e.b);
        return [{x: pa.x + v.x, y: pa.y + v.y}, {x: pb.x + v.x, y: pb.y + v.y}];
    };

    // ── nəyin üstündəyik? ────────────────────────────────────────────────
    function pick(p) {
        if (!inRect(BOARD, p)) return null;
        const gp = snap(p.x, p.y), gq = px(gp);
        const nearNode = Math.hypot(p.x - gq.x, p.y - gq.y) < 11;
        if (nearNode && S.els.some(e => same(e.a, gp) || same(e.b, gp))) return {kind: "node", at: gp};
        const order = S.els.slice().reverse();
        for (const wireFirst of [false, true]) {
            for (const e of order) {
                if ((e.type === "wire") !== wireFirst) continue;
                const [pa, pb] = ends(e), f = D.frame(pa, pb);
                const dx = p.x - pa.x, dy = p.y - pa.y;
                const t = dx * f.c + dy * f.s, n = Math.abs(-dx * f.s + dy * f.c);
                const tol = e.type === "wire" ? 9 : e.type === "ammeter" && Math.abs(t - f.L / 2) < 36 ? 36 : 24;
                if (t < -2 || t > f.L + 2 || n > tol) continue;
                const near = t < 28 ? "a" : t > f.L - 28 ? "b" : null;
                return {kind: e.type === "wire" ? (near ? "wend" : "wbody") : near ? "lead" : "body", e, end: near};
            }
        }
        if (nearNode) return {kind: "node", at: gp};
        return {kind: "empty"};
    }

    // ── jestlər ──────────────────────────────────────────────────────────
    function gestureAt(p) {
        const hit = pick(p);
        if (!hit) return null;
        if (hit.kind === "node") return wireGesture(hit.at);
        if (hit.kind === "empty") {
            return {up() { on.select(null); }};
        }
        if (hit.kind === "body" || hit.kind === "wbody") return moveGesture(hit.e, p);
        if (hit.kind === "lead") return pivotGesture(hit.e, hit.end, p);
        if (hit.kind === "wend") return stretchGesture(hit.e, hit.end);
        return null;
    }

    function wireGesture(start) {
        preview = {a: start, b: start};
        ctx.hint("Məftili başqa düyünə qədər çəkib buraxın.");
        return {
            move(q) { preview.b = snap(q.x, q.y); },
            up() {
                const w = {type: "wire", a: preview.a, b: preview.b};
                preview = null; ctx.hint("");
                if (same(w.a, w.b)) return;
                if (!fits(S.els, w)) { ctx.toast("Bu xətt üzərində artıq element var — məftili başqa yoldan çəkin.", {kind: "warn"}); return; }
                const e = on.add(w);
                on.select(e);
            },
        };
    }

    function clampShift(e, d) {
        const xs = [e.a[0], e.b[0]], ys = [e.a[1], e.b[1]];
        const dx = fx.clamp(d[0], -Math.min(...xs), GRID.cols - 1 - Math.max(...xs));
        const dy = fx.clamp(d[1], -Math.min(...ys), GRID.rows - 1 - Math.max(...ys));
        return [dx, dy];
    }

    function moveGesture(e, p0) {
        const a0 = e.a.slice(), b0 = e.b.slice();
        let moved = false;
        e.vis = {x: 0, y: 0};
        return {
            move(q) {
                if (!moved && Math.hypot(q.x - p0.x, q.y - p0.y) < 5) return;
                moved = true;
                const base = {a: a0, b: b0};
                const d = clampShift(base, [Math.round((q.x - p0.x) / step), Math.round((q.y - p0.y) / step)]);
                const na = [a0[0] + d[0], a0[1] + d[1]], nb = [b0[0] + d[0], b0[1] + d[1]];
                if (!same(na, e.a) || !same(nb, e.b)) { e.a = na; e.b = nb; on.moved(e); }
                e.vis = {x: q.x - p0.x - d[0] * step, y: q.y - p0.y - d[1] * step};
                trash = inRect(TRAY, q);
            },
            up(q) {
                const wasTrash = trash; trash = false;
                if (!moved) { e.vis = null; click(e); return; }
                if (wasTrash || inRect(TRAY, q)) { e.vis = null; on.remove(e); return; }
                if (!fits(S.els, e)) {
                    e.a = a0; e.b = b0; on.moved(e);
                    ctx.toast("Bu yer artıq tutulub — element əvvəlki yerinə qaytarıldı.", {kind: "warn"});
                }
                stage.tween(e.vis, {x: 0, y: 0}, 0.16).then(() => { e.vis = null; });
                on.select(e); on.changed();
            },
        };
    }

    function pivotGesture(e, end, p0) {
        const fixedKey = end === "a" ? "b" : "a", moveKey = end;
        const orig = {a: e.a.slice(), b: e.b.slice()};
        const len = Math.max(Math.abs(e.a[0] - e.b[0]), Math.abs(e.a[1] - e.b[1]));
        let moved = false;
        return {
            move(q) {
                if (!moved && Math.hypot(q.x - p0.x, q.y - p0.y) < 6) return;
                moved = true;
                const f = px(e[fixedKey]), ang = Math.atan2(q.y - f.y, q.x - f.x);
                const k = ((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4;
                const dir = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
                const m = [e[fixedKey][0] + dir[0] * len, e[fixedKey][1] + dir[1] * len];
                if (inGrid(m) && !same(m, e[moveKey])) { e[moveKey] = m; on.moved(e); }
            },
            up() {
                if (!moved) { click(e); return; }
                if (!fits(S.els, e)) {
                    e.a = orig.a; e.b = orig.b; on.moved(e);
                    ctx.toast("Fırlatmaq üçün yer yoxdur — başqa istiqamət seçin.", {kind: "warn"});
                }
                on.select(e); on.changed();
            },
        };
    }

    function stretchGesture(e, end) {
        const other = end === "a" ? "b" : "a", orig = e[end].slice();
        let moved = false;
        return {
            move(q) {
                const m = snap(q.x, q.y);
                if (!same(m, e[other]) && !same(m, e[end])) { e[end] = m; moved = true; on.moved(e); }
            },
            up() {
                if (!moved) { click(e); return; }
                if (!fits(S.els, e)) { e[end] = orig; on.moved(e); ctx.toast("Məftil başqa elementin üstündən keçə bilməz.", {kind: "warn"}); }
                on.select(e); on.changed();
            },
        };
    }

    function click(e) {
        const now = performance.now();
        const dbl = lastClick.e === e && now - lastClick.t < 380;
        lastClick = {e, t: now};
        if (dbl && e.type !== "wire" && e.type !== "switch") { on.rotate(e); lastClick = {e: null, t: 0}; return; }
        if (e.type === "switch") on.toggle(e);
        on.select(e);
    }

    // ── lövhə obyekti: bütün elementləri çəkir və jestləri qəbul edir ─────
    stage.add({
        z: 10,
        hit: p => inRect(BOARD, p),
        get cursor() {
            const h = pick(stage.pointer);
            if (!h || h.kind === "empty") return "default";
            return h.kind === "node" ? "crosshair" : "grab";
        },
        onPointerDown: p => gestureAt(p),
        draw(g) {
            const hov = !stage.dragging && stage.pointer.inside ? pick(stage.pointer) : null;
            const hovered = hov?.e || null;
            const wires = S.els.filter(e => e.type === "wire"), comps = S.els.filter(e => e.type !== "wire");
            for (const e of wires) {
                const [pa, pb] = ends(e);
                const hot = e.burnt ? 0 : Math.max(0, Math.min(1, (Math.abs(e.I || 0) - 4) / 8));
                D.wire(g, pa, pb, {burnt: e.burnt, selected: S.sel === e || hovered === e, hot});
            }
            for (const e of comps) {
                const [pa, pb] = ends(e);
                D.component(g, e, pa, pb, {selected: S.sel === e, hovered: hovered === e, t: stage.time, ghost: !!e.vis && trash});
            }
            D.nodes(g, nodeList());
            if (S.showCarriers || S.conventional) {
                for (const e of S.els) {
                    if (e.burnt || (e.type === "switch" && !e.closed)) continue;
                    const [pa, pb] = ends(e);
                    if (S.conventional) { if (Math.abs(e.I || 0) > 1e-4) D.arrowHeads(g, pa, pb, e.phase || 0, Math.sign(e.I), e.type); }
                    else D.carriers(g, pa, pb, -(e.phase || 0), e.type);
                }
            }
            if (S.showPotentials && S.V) potentials(g);
            if (preview) {
                const pa = px(preview.a), pb = px(preview.b);
                D.wire(g, pa, pb, {preview: true});
                g.fillStyle = "rgba(251,191,36,.9)"; g.beginPath(); g.arc(pb.x, pb.y, 8, 0, 6.283); g.fill();
            }
            if (hov?.kind === "node" && !preview) {
                const q = px(hov.at);
                g.strokeStyle = "rgba(251,191,36,.95)"; g.lineWidth = 2.5; g.beginPath(); g.arc(q.x, q.y, 11, 0, 6.283); g.stroke();
            }
        },
    });

    function nodeList() {
        const m = new Map();
        for (const e of S.els) for (const p of ends(e)) {
            const k = Math.round(p.x) + ":" + Math.round(p.y);
            const n = m.get(k) || {p, count: 0};
            n.count++; m.set(k, n);
        }
        return [...m.values()];
    }

    function potentials(g) {
        const gnd = S.ground != null ? S.V.get(S.ground) ?? 0 : 0;
        const seen = new Set();
        for (const e of S.els) for (const p of [e.a, e.b]) {
            const k = key(p);
            if (seen.has(k) || !S.V.has(k)) continue;
            seen.add(k);
            const q = px(p), v = S.V.get(k) - gnd;
            kit.draw.tag(g, `${kit.fmt(Math.abs(v) < 5e-4 ? 0 : v, 2)} V`, q.x + 22, q.y - 16, {size: 10, bg: "rgba(124,58,237,.92)", color: "#fff", border: "rgba(255,255,255,.2)"});
        }
    }

    // ── rəfdəki avadanlıq ────────────────────────────────────────────────
    const items = TRAY_KINDS.map((k, i) => {
        const home = {x: TRAY.x + TRAY.w / 2, y: TRAY.y + 56 + i * SLOT + 86};
        const it = stage.add({
            ...k, trayItem: true, x: home.x, y: home.y, home: {...home}, w: TRAY.w - 20, h: 82, z: 40, draggable: true,
            sample: k.sample ? {...k.sample, a: [0, 0], b: [2, 0]} : null,
            get hidden() { return k.kind === "voltmeter" && S.vm.placed; },
            onGrab() { on.select(null); },
            update() { if (stage.pointer.inside && !stage.dragging) hoverItem = items.find(o => !o.hidden && Math.abs(stage.pointer.x - o.home.x) < o.w / 2 && stage.pointer.y > o.home.y - 86 && stage.pointer.y < o.home.y); },
            draw(g, s, {dragging}) {
                if (dragging) {
                    const c = {x: this.x, y: this.y - 46};
                    if (k.kind === "voltmeter") D.voltmeter(g, {x: c.x, y: c.y, red: {x: c.x + 60, y: c.y + 90}, black: {x: c.x - 60, y: c.y + 90}}, "0,00", {});
                    else if (k.kind === "wire") D.wire(g, {x: c.x - 60, y: c.y}, {x: c.x + 60, y: c.y}, {});
                    else D.component(g, this.sample, {x: c.x - 60, y: c.y}, {x: c.x + 60, y: c.y}, {t: stage.time});
                    return;
                }
                D.icon(g, this, this.x, this.y - 50, stage.time);
            },
        });
        return it;
    });
    stage.on("background", g => {
        D.background(g, stage.W, stage.H);
        D.tray(g, items, {hover: hoverItem, trash});
        if (S.vm.placed) {
            const vi = items.find(i => i.kind === "voltmeter");
            kit.draw.tag(g, "lövhədədir", vi.home.x, vi.home.y - 50, {size: 11, bg: "#eef2f7", color: "#64748b"});
        }
    });
    stage.zone({
        x: BOARD.x, y: BOARD.y, w: BOARD.w, h: BOARD.h, label: "Lövhəyə qoyun",
        accepts: o => !!o.trayItem,
        onDrop(o) {
            const c = {x: o.x, y: o.y - 46};
            o.x = o.home.x; o.y = o.home.y;
            if (o.kind === "voltmeter") { on.placeVoltmeter(c.x, c.y); return true; }
            const placed = on.place(o.kind, c.x, c.y);
            if (!placed) ctx.toast("Lövhədə yaxında boş yer tapılmadı.", {kind: "warn"});
            return true;
        },
    });

    // ── voltmetr (multimetr) ─────────────────────────────────────────────
    const probeAt = (pr, p) => Math.hypot(p.x - pr.x, p.y - (pr.y + 12)) < 18;
    const vmBody = p => Math.abs(p.x - S.vm.x) < 66 && Math.abs(p.y - S.vm.y) < 48;
    let vmHover = null;
    stage.add({
        z: 30,
        get hidden() { return !S.vm.placed; },
        hit(p) { return probeAt(S.vm.red, p) || probeAt(S.vm.black, p) || vmBody(p); },
        cursor: "grab",
        update() {
            const p = stage.pointer;
            vmHover = !S.vm.placed || !p.inside || stage.dragging ? null : probeAt(S.vm.red, p) ? "red" : probeAt(S.vm.black, p) ? "black" : vmBody(p) ? "body" : null;
        },
        onPointerDown(p) {
            const which = probeAt(S.vm.red, p) ? "red" : probeAt(S.vm.black, p) ? "black" : "body";
            if (which !== "body") {
                const pr = S.vm[which];
                return {
                    move(q) { attachProbe(pr, q.x, q.y - 12); },
                    up() { on.changed(); on.probed(); },
                };
            }
            const dx = p.x - S.vm.x, dy = p.y - S.vm.y;
            return {
                move(q) {
                    const nx = fx.clamp(q.x - dx, 0, stage.W), ny = fx.clamp(q.y - dy, 0, stage.H);
                    for (const pr of [S.vm.red, S.vm.black]) if (!pr.node) { pr.x += nx - S.vm.x; pr.y += ny - S.vm.y; }
                    S.vm.x = nx; S.vm.y = ny; trash = inRect(TRAY, q);
                },
                up(q) {
                    trash = false;
                    if (inRect(TRAY, q)) { S.vm.placed = false; S.vm.red.node = S.vm.black.node = null; on.changed(); return; }
                    S.vm.x = fx.clamp(S.vm.x, BOARD.x + 66, BOARD.x + BOARD.w - 66);
                    S.vm.y = fx.clamp(S.vm.y, BOARD.y + 48, BOARD.y + BOARD.h - 48);
                    on.changed();
                },
            };
        },
        draw(g) { D.voltmeter(g, S.vm, on.voltText(), {hovered: vmHover}); },
    });
    function attachProbe(pr, x, y) {
        const gp = snap(x, y), q = px(gp);
        const has = S.els.some(e => same(e.a, gp) || same(e.b, gp));
        if (has && Math.hypot(x - q.x, y - q.y) < 22) { pr.x = q.x; pr.y = q.y; pr.node = key(gp); }
        else { pr.x = fx.clamp(x, 0, stage.W); pr.y = fx.clamp(y, 0, stage.H - 30); pr.node = null; }
    }

    // ── elektron fazaları, açar animasiyası ───────────────────────────────
    stage.on("update", dt => {
        for (const e of S.els) {
            const I = e.I || 0;
            const v = Math.sign(I) * Math.min(420, Math.abs(I) * 110);
            e.phase = ((e.phase || 0) + v * dt) % 4000;
            if (e.type === "switch") {
                const target = e.closed ? 0 : 1;
                e.anim = e.anim == null ? target : e.anim + (target - e.anim) * Math.min(1, dt * 14 || 0.3);
            }
            if (e.type === "battery") e.Ihot = Math.max(0, Math.min(1, (Math.abs(I) - 3) / 6));
        }
    });

    function burst(e) {
        const [pa, pb] = ends(e), c = {x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2};
        sparks.emit({x: c.x, y: c.y, count: 26, kind: "spark", speed: 260, spread: 6.28, life: 0.5, size: 3, color: "#fde047", drag: 2});
        sparks.emit({x: c.x, y: c.y, count: 10, kind: "smoke", speed: 30, angle: -1.57, spread: 1, life: 2.2, size: 14, grow: 18, color: "rgba(80,80,80,.45)"});
        if (e.type === "bulb") sparks.emit({x: c.x, y: c.y, count: 8, kind: "shard", speed: 120, spread: 6.28, life: 0.9, size: 5, color: "rgba(220,235,245,.8)", drag: 3});
        stage.shake(5, 0.3);
    }

    return {items, burst, attachProbe, ends, clearSparks: () => sparks.clear()};
}
