// DNT ekspertizası — 2-ci və 3-cü mərhələ: pipetlə yükləmə, cərəyan, UB işığı, kalibrləmə,
// ölçünün oxunması, dəlilin şəxslərlə tutuşdurulması.
import * as M from "./gel_model.js";
import {CARD, COLORS, FLASK, G, NAMES, PAPER, PSU, RACK, UV, laneAt, lanes, paperBp, paperX, yOf} from "./gel_bench.js";

const HOURS = 0.05;                     // 1 saniyədə keçən laboratoriya vaxtı, saat (3 dəq)
const inBox = (p, b, m = 0) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m;

export function createRun(ctx, st, B, D, {is, win, table, gelChart, Gp, Vp, newGel, newCase, kase, result}) {
    const {stage, kit} = ctx, {fx, draw} = kit;
    let on = false, uvK = st.uv ? 1 : 0, list = [], hot = "", pour = 0, hum = null, strip = 0, warned = false;
    const gel = () => st.gel;
    const refresh = () => { list = lanes(gel(), kase()); };
    const laneOf = s => gel().wells.indexOf(s);
    const calib = () => { const i = laneOf("marker"); return i < 0 ? [] : list[i].bands.filter(b => st.calib.includes(b.bp) && b.d < M.GEL.len && b.d > 0.05); };
    const all = () => list.filter(Boolean).flatMap(l => l.bands.map(b => ({...b, s: l.s})));
    const gone = () => all().filter(b => b.d >= M.GEL.len).length;
    const blue = () => M.distance(M.DYE.blue, gel().pct, gel().charge);

    // ── əməliyyatlar ─────────────────────────────────────────────────
    function load(s, i) {
        const g = gel();
        if (g.charge > 0) { ctx.toast("Bu gel artıq işləyib. «Yeni gel tök» ilə təzəsini hazırlayın.", {kind: "warn"}); return; }
        if (g.wells[i] && g.wells[i] !== s) { ctx.toast("Bu quyu doludur, başqa quyu seçin.", {kind: "warn"}); return; }
        if (s === "evidence" && !result()) ctx.toast("Dəlil hələ PZR-dən keçməyib: DNT çox azdır, zolaq görünməyəcək.", {kind: "warn"});
        const old = laneOf(s); if (old >= 0) g.wells[old] = null;
        g.wells[i] = s; if (s === "evidence") g.pcr = result();
        ctx.sound?.play("drop"); refresh();
        if (M.SAMPLES.every(x => laneOf(x) >= 0)) { ctx.complete?.("load"); ctx.hint("Bütün nümunələr yükləndi. Gərginliyi seçib cərəyanı verin."); }
        ctx.changed();
    }
    function power() {
        if (on) { stop(); check(); ctx.changed(); return; }
        if (!gel().wells.some(Boolean)) { ctx.toast("Əvvəlcə quyulara nümunə yükləyin.", {kind: "warn"}); return; }
        on = true; warned = gone() > 0; ctx.sound?.play("click"); hum = ctx.sound?.loop?.("hum", {volume: 0.12, pitch: 0.7}) || null; runBtn.setLabel("Cərəyanı dayandır"); ctx.hint("");
    }
    function stop() { on = false; quiet(); runBtn.setLabel("Cərəyanı ver"); }
    function quiet() { hum?.stop(); hum = null; }
    function light(v) {
        st.uv = v; uvT.set(v); ctx.sound?.play("click"); if (v && gel().charge > 1) gel().shot = true;
        if (v && !gel().charge) ctx.toast("Nümunələr hələ quyudadır. Əvvəlcə cərəyan verin.");
        check(); ctx.changed();
    }
    /** «run» şərti: boya ≥ 4,5 sm, bütün zolaqlar geldə, cərəyan dayanıb, UB yanır, dəlil görünür. */
    function check() {
        if (on || !st.uv || !gel().shot) return;
        if (laneOf("marker") < 0 || !gel().wells.some(w => w && w !== "marker")) return;
        if (gone()) { ctx.toast("Kiçik fraqmentlər geldən çıxıb. Vaxtı və ya gərginliyi azaldıb yenidən işlədin.", {kind: "warn"}); return; }
        if (blue() >= 4.5) win("run", "Zolaqlar ayrıldı. İndi marker zolaqlarına klikləyib kalibrləmə əyrisini qurun.");
        else ctx.toast(`Göy boya ${kit.fmt(blue(), 1)} sm gedib. Ayrılma üçün 4,5 sm lazımdır.`);
    }
    function pourGel() {
        if (on) stop();
        st.gel = newGel(st.pct); st.calib = []; st.uv = false; uvT.set(false); pour = 1; refresh(); chart();
        ctx.sound?.play("pour"); ctx.hint(`${kit.fmt(st.pct, 1)} %-li yeni gel hazırdır. Nümunələri yükləyin.`); ctx.changed();
    }
    function mark(bp) {
        if (!st.calib.includes(bp)) st.calib.push(bp); ctx.sound?.play("tick", {pitch: 1.3}); chart();
        if (st.calib.length === 4) ctx.hint("Sarı xətkeşi dəlil zolağına, qırmızı göstəricini kəsişməyə gətirin.");
        ctx.changed();
    }
    function chart() { gelChart.set("d", calib().map(b => [Math.log10(b.bp), b.d])); }
    function writeSize() {
        const i = laneOf("evidence"), pts = calib();
        if (!st.uv || i < 0 || !gel().shot) { ctx.toast("Dəlilin zolağı UB işığında görünməlidir.", {kind: "warn"}); return; }
        if (pts.length < 4) { ctx.toast("Əvvəlcə ən azı 4 marker zolağını qeyd edin.", {kind: "warn"}); return; }
        const near = list[i].bands.filter(b => b.d < M.GEL.len).sort((a, b) => Math.abs(a.d - st.cur) - Math.abs(b.d - st.cur))[0];
        if (!near || Math.abs(near.d - st.cur) > 0.09) { ctx.toast("Sarı xətkeşi dəlil zolağının tam ortasına gətirin.", {kind: "warn"}); return; }
        const read = Math.round(st.mark), ok = Math.abs(read / near.bp - 1) <= 0.05 && kase().evidence.includes(near.bp);
        table.add(["Ölçü", `d = ${kit.fmt(st.cur, 2)} sm`, `${read} bp`, ok ? "xəta 5 %-dən az" : "yenidən yoxlayın"]);
        if (!ok) { ctx.sound?.play("error"); ctx.toast("Qırmızı göstərici əyrinin xətkeşlə kəsişdiyi yerdə deyil.", {kind: "warn"}); return; }
        if (!st.sized.includes(near.bp)) st.sized.push(near.bp);
        if (st.sized.length >= 2) win("size", `Dəlildə ${read} bp fraqment var. Qalan zolaqları da ölçə və ya nəticəyə keçə bilərsiniz.`);
        else ctx.toast(`${read} bp — düzgün oxudunuz. İkinci zolağı da ölçün.`, {kind: "ok"});
        ctx.changed();
    }
    function logGel() {
        const i = laneOf("marker"), g = gel();
        if (i < 0 || !g.shot || on) { ctx.toast("Marker yüklənmiş geli işlədib UB işığında baxın, sonra yazın.", {kind: "warn"}); return; }
        const a = list[i].bands.find(b => b.bp === 100), c = list[i].bands.find(b => b.bp === 1000);
        if (a.d >= M.GEL.len || blue() < 3) { ctx.toast(a.d >= M.GEL.len ? "100 bp zolağı geldən çıxıb, ölçmək olmur." : "Boya ən azı 3 sm getməlidir.", {kind: "warn"}); return; }
        table.add([`Gel ${kit.fmt(g.pct, 1)} %`, `${st.V} V, ${Math.round(g.hours * 60)} dəq`, `100 bp: ${kit.fmt(a.d, 2)} sm; 1000 bp: ${kit.fmt(c.d, 2)} sm`, `nisbət ${kit.fmt(a.d / c.d, 2)}`]);
        if (!st.pctLog.includes(g.pct)) st.pctLog.push(g.pct);
        const span = Math.max(...st.pctLog) - Math.min(...st.pctLog);
        if (span >= 0.795) win("agarose", "Nisbət qatı geldə böyükdür: o, kiçik fraqmentləri daha yaxşı ayırır.");
        else ctx.toast("Yazıldı. İndi aqarozası ən azı 0,8 % fərqlənən başqa gel işlədin.", {kind: "ok"});
        ctx.changed();
    }
    const seen = () => gel().shot && ["evidence", "A", "B", "C"].every(s => laneOf(s) >= 0) && list[laneOf("evidence")].bands.length >= 4;
    function count(id, d) { st.counts[id] = fx.clamp(st.counts[id] + d, 0, 4); cSl[id].set(st.counts[id]); ctx.sound?.play("tick"); ctx.changed(); }
    function verdict(id) {
        if (st.solved) return;
        if (!seen()) { ctx.toast("Dəlilin və hər üç şəxsin zolaqları bir geldə görünməlidir.", {kind: "warn"}); return; }
        const k = kase(), bad = ["A", "B", "C"].filter(x => st.counts[x] !== M.shared(k[x], k.evidence));
        if (bad.length) { ctx.sound?.play("error"); ctx.toast(`Uyğun zolaqların sayı düz deyil: ${bad.length} şəxs üçün yenidən tutuşdurun.`, {kind: "warn"}); return; }
        if (id !== k.who) { ctx.sound?.play("error"); ctx.toast(`${NAMES[id]} istisna olunur: bir zolağın uyğun gəlməməsi kifayətdir.`, {kind: "warn"}); return; }
        st.solved = id; table.add(["Nəticə", "4/4 zolaq uyğundur", NAMES[id], "digər ikisi istisna olunur"]);
        win("identify", `${NAMES[id]}: 4 zolaqdan 4-ü uyğundur, digər ikisi istisna olunur.`); ctx.changed();
    }

    // ── gel səhnəsi ─────────────────────────────────────────────────
    stage.add({z: 3, inert: true, draw(g) {
        if (!is("gel")) return;
        B.tank(g, uvK, on, stage.time); B.gel(g, gel(), list, uvK, {hot: stage.dragging?.sample ? wellAt(stage.pointer) : -1});
        if (pour > 0) { g.fillStyle = `rgba(232,246,248,${pour * 0.85})`; const h = (yOf(8) - G.top + 60) * (1 - pour * 0.2); draw.roundRect(g, G.x - 8, G.top - 44, G.w + 16, h, 8); g.fill(); }
        const hit = M.sizeAt(calib(), st.cur);
        B.paper(g, calib(), st.cur, st.mark, hot === "mark", gel().pct);
        B.ruler(g, st.cur, uvK, hot === "cur", calib().length >= 2 && hit && hit >= 85 && hit <= 1750 ? hit : 0);
        B.psu(g, {V: st.V, min: Math.round(gel().hours * 60), on, hot}); B.uvBox(g, st.uv, hot === "uv", stage.time); B.flask(g, st.pct, hot === "pour", pour);
        D.rack(g, RACK.x, RACK.y + 4, 292); D.text(g, "Nümunələr", RACK.x - 140, RACK.y - 92, 15, "#e8f3f7", "left", 800);
        const im = laneOf("marker"); if (st.uv && im >= 0) { let last = 1e9; for (const b of calib().sort((p, q) => q.d - p.d)) if (last - yOf(b.d) > 14) { last = yOf(b.d); D.text(g, String(b.bp), laneAt(im) - 26, last + 5, 13, "#ffd166", "right", 700); } }
    }});
    const wellAt = p => { for (let i = 0; i < 6; i++) if (Math.abs(p.x - laneAt(i)) < 33 && p.y > 74 && p.y < 230) return i; return -1; };
    const tubes = M.SAMPLES.map((s, i) => stage.add({
        x: RACK.x - 112 + i * RACK.dx, y: RACK.y - 10, w: 50, h: 84, z: 40, draggable: true, sample: s,
        update() { this.inert = this.hidden = !is("gel"); },
        onDrop() { return false; },
        onClick() { const g = gel(), f = g.wells.indexOf(null); if (laneOf(s) < 0 && f >= 0) load(s, f); },
        draw(g, q, o) {
            const loaded = laneOf(s) >= 0;
            if (o.dragging) { D.tube(g, this.home.x, this.home.y, 0.9, COLORS[s]); B.pipette(g, this.x, this.y, COLORS[s]); return; }
            D.tube(g, this.x, this.y, o.hovered ? 1 : 0.9, COLORS[s], {level: loaded ? 0.24 : 0.42}); D.text(g, NAMES[s], this.x, RACK.y + 24, 13, loaded ? "#8dffcb" : "#e8f3f7", "center", 750);
        },
    }));
    for (let i = 0; i < 6; i++) stage.zone({x: laneAt(i) - 30, y: 82, w: 60, h: 96, label: "", accepts: o => !!o.sample && is("gel"), onDrop(o) { load(o.sample, i); return false; }});

    const target = p => {
        if (is("gel")) {
            if (Math.abs(p.y - yOf(st.cur)) < 19 && p.x > 552 && p.x < 598) return "cur";
            if (Math.abs(p.x - paperX(st.mark)) < 20 && p.y > yOf(8) - 22 && p.y < yOf(8) + 44) return "mark";
            if (inBox(p, {x: PSU.track.x, y: PSU.track.y - 18, w: PSU.track.w, h: 36}, 6)) return "v";
            if (inBox(p, {x: PSU.x + 18, y: PSU.y + 154, w: PSU.w - 36, h: 34})) return "run";
            if (inBox(p, UV)) return "uv";
            if (inBox(p, {x: FLASK.x - 50, y: FLASK.y - 112, w: 220, h: 112})) return "pour";
            const im = laneOf("marker");
            if (st.uv && im >= 0 && Math.abs(p.x - laneAt(im)) < 32) { const b = list[im].bands.filter(q => q.d < M.GEL.len && Math.abs(yOf(q.d) - p.y) < 17).sort((a, c) => Math.abs(yOf(a.d) - p.y) - Math.abs(yOf(c.d) - p.y))[0]; if (b) return "b" + b.bp; }
            return "";
        }
        if (is("verdict")) {
            for (const [i, id] of ["A", "B", "C"].entries()) { const x = CARD.x + i * CARD.dx, y = CARD.y; if (inBox(p, {x: x + 14, y: y + 240, w: 36, h: 40}, 2)) return id + "minus"; if (inBox(p, {x: x + CARD.w - 50, y: y + 240, w: 36, h: 40}, 2)) return id + "plus"; if (inBox(p, {x: x + 14, y: y + 304, w: CARD.w - 28, h: 44})) return id + "pick"; }
            const e = laneOf("evidence"); if (e >= 0 && gel().shot && Math.abs(p.x - laneAt(e) - strip) < 32 && p.y > G.top - 20 && p.y < yOf(8)) return "strip";
        }
        return "";
    };
    stage.add({
        z: 30, get cursor() { return hot === "cur" ? "ns-resize" : ["mark", "v", "strip"].includes(hot) ? "ew-resize" : "pointer"; },
        hit(p) { hot = target(p); return !!hot; },
        onPointerDown(p) {
            const h = hot, dx = p.x - laneAt(Math.max(0, laneOf("evidence"))) - strip;
            if (h === "cur") return {move(q) { hot = h; st.cur = fx.clamp((q.y - G.top) / G.k, 0, 8); curS.set(st.cur); }, up: () => ctx.changed()};
            if (h === "mark") return {move(q) { hot = h; st.mark = fx.clamp(paperBp(q.x), 100, 1500); markS.set(st.mark); }, up: () => ctx.changed()};
            if (h === "v") { const f = q => { hot = h; st.V = Math.round(fx.clamp(40 + ((q.x - PSU.track.x) / PSU.track.w) * 160, 40, 200) / 5) * 5; vS.set(st.V); }; f(p); return {move: f, up: () => ctx.changed()}; }
            if (h === "strip") return {move(q) { hot = h; strip = fx.clamp(q.x - dx - laneAt(laneOf("evidence")), laneAt(0) - laneAt(laneOf("evidence")), laneAt(5) - laneAt(laneOf("evidence"))); }, up() { const e = laneOf("evidence"); const i = Math.round((laneAt(e) + strip - laneAt(0)) / G.lane); stage.tween({get v() { return strip; }, set v(x) { strip = x; }}, {v: laneAt(i) - laneAt(e)}, 0.2); }};
            return {up(q) { if (target(q) === h) act(h); }};
        },
        draw(g) {
            if (!is("verdict")) return;
            const k = kase(); B.photo(g, gel(), list, strip, gel().shot);
            ["A", "B", "C"].forEach((id, i) => B.card(g, id, i, {hot, count: st.counts[id], solved: st.solved}));
            B.note(g, st.solved ? [`İş bağlandı: dəlil ${NAMES[k.who]} ilə uyğundur`, "Hər zolağa əhalinin 10 %-də rast gəlinsəydi, təsadüfi uyğunluq", "ehtimalı 0,1⁴ = 1/10 000 olardı. Real ekspertizada 20-dən çox lokusa", "baxılır və ehtimal milyardda birdən də az olur."]
                : ["Qayda", "Uyğunluq üçün bütün zolaqlar üst-üstə düşməlidir.", "Bircə zolağın fərqi şəxsi istisna edir.", "Hər kartda dəlillə uyğun zolaqların sayını qeyd edin."]);
        },
    });
    function act(h) {
        if (h === "run") power(); else if (h === "uv") light(!st.uv); else if (h === "pour") pourGel(); else if (h[0] === "b") mark(Number(h.slice(1)));
        else if (h.endsWith("minus")) count(h[0], -1); else if (h.endsWith("plus")) count(h[0], 1); else if (h.endsWith("pick")) verdict(h[0]);
    }

    // ── panel ───────────────────────────────────────────────────────
    const pctS = Gp.slider({label: "Aqaroza (yeni gel üçün)", min: 0.7, max: 3, step: 0.1, value: st.pct, unit: "%", digits: 1, onInput: v => { st.pct = Math.round(v * 10) / 10; }, onChange: () => ctx.changed()});
    Gp.button({label: "Yeni gel tök", onClick: pourGel});
    const lr = Gp.section("Quyuya yüklə").row(); for (const s of M.SAMPLES) lr.button({label: NAMES[s], onClick: () => { const f = gel().wells.indexOf(null); if (laneOf(s) >= 0) ctx.toast(`${NAMES[s]} artıq yüklənib.`); else if (f >= 0) load(s, f); }});
    const vS = Gp.slider({label: "Gərginlik", min: 40, max: 200, step: 5, value: st.V, unit: "V", digits: 0, onInput: v => { st.V = v; }, onChange: () => ctx.changed()});
    const runBtn = Gp.button({label: "Cərəyanı ver", kind: "primary", onClick: power});
    const uvT = Gp.toggle({label: "UB işığı", value: st.uv, onChange: v => light(v)});
    const cal = Gp.section("Kalibrləmə və ölçmə");
    cal.button({label: "Növbəti marker zolağını qeyd et", onClick: () => { const i = laneOf("marker"), b = i >= 0 && st.uv && list[i].bands.find(q => q.d > 0.05 && q.d < M.GEL.len && !st.calib.includes(q.bp)); if (b) mark(b.bp); else ctx.toast("Marker zolağı UB işığında görünməlidir.", {kind: "warn"}); }});
    const curS = cal.slider({label: "Xətkeşin yeri d", min: 0, max: 8, step: 0.01, value: st.cur, unit: "sm", digits: 2, onInput: v => { st.cur = v; }, onChange: () => ctx.changed()});
    const markS = cal.slider({label: "Oxuduğunuz ölçü", min: 100, max: 1500, step: 1, value: st.mark, unit: "bp", digits: 0, onInput: v => { st.mark = v; }, onChange: () => ctx.changed()});
    const cr = cal.row(); cr.button({label: "Ölçünü yaz", kind: "primary", onClick: writeSize}); cr.button({label: "Gelin nəticəsini yaz", onClick: logGel});
    const cSl = {}; for (const id of ["A", "B", "C"]) cSl[id] = Vp.slider({label: `${NAMES[id]}: uyğun zolaqlar`, min: 0, max: 4, step: 1, value: st.counts[id], digits: 0, onInput: v => { st.counts[id] = v; }, onChange: () => ctx.changed()});
    const vr = Vp.row(); for (const id of ["A", "B", "C"]) vr.button({label: `Dəlil ${id}-nındır`, onClick: () => verdict(id)});
    Vp.button({label: "Yeni iş aç", onClick: () => { newCase(); strip = 0; ctx.toast("Yeni iş açıldı: nümunələr dəyişib, geli yenidən işlədin."); ctx.changed(); }});

    return {
        stop, quiet,
        sync() { stop(); refresh(); chart(); strip = 0; uvT.set(st.uv); pctS.set(st.pct); vS.set(st.V); curS.set(st.cur); markS.set(st.mark); for (const id in cSl) cSl[id].set(st.counts[id]); },
        update(dt) {
            uvK += ((st.uv ? 1 : 0) - uvK) * Math.min(1, dt * 6); if (pour > 0) pour = Math.max(0, pour - dt * 0.9);
            if (!on || !dt) return;
            const g = gel(), h = dt * HOURS, E = st.V / M.GEL.gap; g.hours += h; g.charge = Math.min(400, g.charge + E * h); g.heat += E * h * M.heatOf(st.V); refresh(); if (st.uv && g.charge > 1) g.shot = true;
            if (!warned && gone()) { warned = true; ctx.toast("Ən kiçik fraqment geldən çıxdı!", {kind: "warn"}); ctx.sound?.play("error"); }
            if (all().length && all().every(b => b.d >= M.GEL.len)) { stop(); ctx.toast("Bütün DNT geldən çıxıb getdi. Yeni gel tökün.", {kind: "warn"}); }
        },
        read(r) { r.set("f", Math.min(blue(), 99)); r.set("h", gel().hours * 60); r.set("c", st.cur); r.set("o", gone()); },
    };
}
