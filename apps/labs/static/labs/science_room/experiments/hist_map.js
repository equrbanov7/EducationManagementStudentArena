// Tarix · Zaman xəritəsi: zaman lentini çəkin, dövlətlərin sərhədi dəyişsin; ərazinin üstünə basıb kartını oxuyun.
// Model: hist_map_model.js (topologiya, keçidlər, sahələr), rəsm: hist_map_draw.js + hist_map_ui.js, mətnlər: hist_map_states_*.js.
import * as M from "./hist_map_model.js";
import {createAtlas, VIEW} from "./hist_map_draw.js";
import {CARD, createUi, TL, tlX, tlYear} from "./hist_map_ui.js";
import {createHelpers, openSource, sourceLink} from "./hist_map_panel.js";
import {createWorldNote} from "./hist_map_world.js";

const HOME = {x: M.proj([46.6, 39.7])[0], y: M.proj([46.6, 39.7])[1], z: 1.55}, ZMAX = 6;
const PICK = ["baki", "gence", "tebriz", "berde", "samaxi", "naxcivan", "susa", "derbend", "erdebil", "tiflis", "irevan", "bagdad"];

export default {
    id: "hist_map",
    title: "Zaman xəritəsi",
    goal: "Azərbaycan və qonşu ölkələrdə dövlətlərin sərhədinin e.ə. 312-ci ildən bu günə necə dəyişdiyini xəritədən oxuyun və ölçün.",
    width: 1200, height: 720,
    tasks: [
        {id: "hold", text: "Tapın: 900-də Bərdə, 1175-də Gəncə, 1480-də Təbriz kimin idi? Hər ildə şəhərin üstünə basıb jurnala yazın"},
        {id: "order", text: "Qaraqoyunlu, Sacilər, Eldənizlər və Şəddadilərin kartlarını açın, sonra onları yaranma sırası ilə düzün"},
        {id: "capital", text: "Səfəvi paytaxtı iki dəfə köçüb: xəritədəki ulduzun yerini dəyişdiyi hər iki ili tapıb jurnala yazın"},
        {id: "grow", text: "Ağqoyunlunun 1430 və 1475-ci illərdə sahəsini ölçün, neçə dəfə böyüdüyünü hesablayın"},
        {id: "trade", text: "Karvanı Trabzondan Təbriz üzərindən Nişapura aparın və yolun cəmi iki dövlətdən keçdiyi ili tapın"},
        {id: "treaty", text: "Nəticə: yeddi yerin hər birinin Rusiyaya Gülüstan, yoxsa Türkmənçay müqaviləsi ilə keçdiyini xəritədən müəyyən edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, clamp = fx.clamp, sound = (n, o) => ctx.sound?.play(n, {volume: 0.4, ...o});
        const num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d), okState = s => typeof s === "string" && Object.hasOwn(M.STATES, s), okCity = c => typeof c === "string" && Object.hasOwn(M.CITIES, c), arr = v => (Array.isArray(v) ? v : []);
        const st = {};
        function load(q) {
            const path = arr(q.path).filter(c => M.STOPS.includes(c)).slice(0, 30), c = q.cam || {};
            Object.assign(st, {
                year: M.whole(num(q.year, M.FIRST, M.LAST, 1760)), yearB: M.whole(num(q.yearB, M.FIRST, M.LAST, 1475)), cmp: q.cmp === true, cut: num(q.cut, 120, 1080, 600),
                sel: okState(q.sel) ? q.sel : null, city: okCity(q.city) ? q.city : null, roads: q.roads === true, playing: false, touched: q.touched === true, card: okState(q.sel) && q.card === true,
                path: path[0] === M.TRADE.from && path.every((p, i) => !i || M.linked(path[i - 1], p)) ? path : [M.TRADE.from],
                log: arr(q.log).filter(r => r && okState(r.s) && Number.isFinite(r.y) && Number.isFinite(r.a) && r.y >= M.FIRST && r.y <= M.LAST).map(r => ({y: r.y, s: r.s, a: r.a, city: okCity(r.city) ? r.city : null})).slice(-40),
                order: [...new Set(arr(q.order).filter(s => M.ORDER.includes(s)))], seen: [...new Set(arr(q.seen).filter(okState))], ans: Object.fromEntries(M.TREATY.map(([id]) => [id, ["1813", "1828", "none"].includes(q.ans?.[id]) ? q.ans[id] : ""])),
            });
            if (st.order.length === 4 && !M.rightOrder(st.order)) st.order = [];
            Object.assign(cam, {x: num(c.x, 0, M.WORLD.w, HOME.x), y: num(c.y, 0, M.WORLD.h, HOME.y), z: num(c.z, 1, ZMAX, HOME.z)});
        }
        const cam = {...HOME}, atlas = createAtlas(kit), ui = createUi(kit), off = document.createElement("canvas"), og = off.getContext("2d");
        let res = 0, dirty = true, stale = true, staleAt = 0, hover = null, tip = null, liftK = 0, cardK = 0, cardH = 0, evKey = "", caravan = null, pan = null, pinch = null, chart, presentKey = "", lastKey = 0;
        load(sv);
        const K = () => (stage.canvas.clientWidth < 620 ? 1.75 : 1), rightEdge = () => (st.card && K() === 1 ? CARD.x - 14 : VIEW.w);
        const toWorld = p => [(p.x - VIEW.cx) / cam.z + cam.x, (p.y - VIEW.cy) / cam.z + cam.y], toView = ([x, y]) => ({x: (x - cam.x) * cam.z + VIEW.cx, y: (y - cam.y) * cam.z + VIEW.cy});
        function bound() { cam.z = clamp(cam.z, 1, ZMAX); cam.x = clamp(cam.x, VIEW.cx / cam.z, M.WORLD.w - VIEW.cx / cam.z); cam.y = clamp(cam.y, VIEW.cy / cam.z, M.WORLD.h - VIEW.cy / cam.z); dirty = true; }
        function zoomAt(k, p = {x: VIEW.cx, y: VIEW.cy}) { const w = toWorld(p); cam.z = clamp(cam.z * k, 1, ZMAX); cam.x = w[0] - (p.x - VIEW.cx) / cam.z; cam.y = w[1] - (p.y - VIEW.cy) / cam.z; bound(); ctl.zoom?.set(cam.z); }
        const yearAt = x => (st.cmp && x > st.cut ? st.yearB : st.year), touch = () => { if (!st.touched) { st.touched = true; ctx.hint(""); } };
        const ctl = {};
        function setYear(y, whole = true) { st.year = whole ? M.whole(y) : clamp(y, M.FIRST, M.LAST); follow(); const k = M.phase(st.year).i; if (k !== lastKey) { lastKey = k; sound("tick", {volume: 0.25, pitch: 0.7}); } dirty = stale = true; }
        function follow() { if (st.city) { const s = M.holder(st.city, st.year); st.sel = s && s !== "-" ? s : null; if (!st.sel) st.card = false; } else if (st.sel && !M.present(st.year).includes(st.sel) && !(st.cmp && M.present(st.yearB).includes(st.sel))) st.card = false; }
        function select(s, city = null, open = true) { st.city = city; st.sel = s; st.card = open && !!s; if (s && !st.seen.includes(s)) st.seen.push(s); if (s) { sound("pop", {volume: 0.3}); ctx.announce?.(`${M.STATES[s].n}, ${M.spanText(M.STATES[s])}`); } dirty = stale = true; ctx.changed(); }

        // ── jurnal ────────────────────────────────────────────────────────
        function write() {
            const y = M.whole(st.year), s = st.sel;
            if (!s || !M.present(y).includes(s)) { ctx.toast("Əvvəl xəritədə bu il mövcud olan dövləti və ya şəhəri seçin.", {kind: "warn"}); return; }
            setYear(y); st.log.push({y, s, city: st.city, a: Math.round(M.area(s, y))}); if (st.log.length > 40) st.log.shift(); rows(); sound("ding"); ctx.changed();
            const h = M.holdDone(st.log), m = M.movesDone(st.log);
            ctx.toast(`Yazıldı: ${M.yearText(y)}, ${M.STATES[s].s}${st.city ? `, ${M.CITIES[st.city][0]}` : ""}`, {kind: "ok"});
            if (h >= M.HOLD.length) ctx.complete?.("hold"); if (m >= M.MOVES.length) ctx.complete?.("capital"); ctx.hint(m === 1 && s === "sefevi" ? "Bir köçmə tapıldı. İkincisini də axtarın." : "");
        }
        // ── karvan ────────────────────────────────────────────────────────
        const wide = () => { cam.z = 1.02; cam.x = 600; cam.y = 340; bound(); ctl.zoom.set(cam.z); }; // bütün yol görünsün
        const act = {
            sound, roads(v) { st.roads = v; dirty = true; if (v) wide(); if (v) ctx.hint("Trabzondan başlayın: qonşu dayanacağın üstünə basın."); ctx.changed(); },
            wayChanged() { stale = true; helpers.way(); ctx.changed(); },
            stop(c) { if (!st.roads) { st.roads = true; helpers.roads(true); wide(); } const last = st.path.at(-1); if (c === last) return; if (st.path.at(-2) === c) st.path.pop(); else if (M.linked(last, c)) st.path.push(c); else { ctx.toast(`${M.CITIES[last][0]} ilə ${M.CITIES[c][0]} arasında birbaşa yol yoxdur.`, {kind: "warn"}); return; } sound("click"); act.wayChanged(); },
            go() {
                if (st.path.length < 2) { ctx.toast("Karvanın yolunu qurun: ən azı bir dayanacaq əlavə edin.", {kind: "warn"}); return; }
                if (!st.roads) { st.roads = true; helpers.roads(true); } setYear(st.year); st.playing = false; caravan = {k: 0}; wide();
            },
        };
        function arrive() {
            const s = M.crossed(st.path, st.year), names = s.map(q => (q === "-" ? "rəngsiz ərazi" : M.STATES[q].s)).join(", ");
            if (M.tradeOk(st.path, st.year)) { ctx.complete?.("trade"); sound("ding"); ctx.toast(`Karvan çatdı (il ${M.yearText(st.year)}): yol yalnız iki dövlətdən keçir (${names}).`, {kind: "ok"}); return; }
            const end = st.path.at(-1) !== M.TRADE.to ? "Karvan hələ Nişapura çatmayıb." : !st.path.includes(M.TRADE.via) ? "Yol Təbrizdən keçməlidir." : `Bu il yol ${s.length} fərqli ərazidən keçir (${names}). Başqa il seçin.`; ctx.toast(end, {kind: "warn"}); sound("thud");
        }

        // ── səhnə ─────────────────────────────────────────────────────────
        const events = year => { const p = M.posOf(year); return M.EVENTS.map(e => ({e, d: Math.abs(M.posOf(e.y) - p)})).filter(q => (st.playing && q.d < 0.0085) || Math.abs(q.e.y - year) <= 1.1).sort((a, b) => a.d - b.d).slice(0, 3).map(q => q.e); };
        function redraw() {
            const a = stage.g.getTransform().a || 1; if (a !== res) { res = a; off.width = Math.max(2, Math.round(VIEW.w * a)); off.height = Math.max(2, Math.round(VIEW.h * a)); }
            const k = K(), ev = events(st.year), base = [[0, 0, 285 * k, 118 * k], [560 - 132 * k, VIEW.h - 32 * k, 560 + 132 * k, VIEW.h], [1140, VIEW.h - 150, 1200, VIEW.h]]; if (k > 1) base.push([1000, VIEW.h - 230, 1200, VIEW.h]);
            for (const e of ev) { const p = toView(M.proj(e.at)); og.font = draw.font(14 * k, 700); const w = og.measureText(`${M.yearText(e.y)}: ${e.n}`).width + 20; base.push([p.x - 14, p.y - 14, p.x + 14, p.y + 14], [p.x - w / 2, p.y + 14, p.x + w / 2, p.y + 14 + 26 * k]); }
            if (st.card && k === 1) base.push([CARD.x, 0, 1200, CARD.y + (cardH || 460)]);
            const o = {hover: hover?.s, lift: liftK, sel: st.sel, city: st.city, K: k, roads: st.roads, block: base}; og.setTransform(a, 0, 0, a, 0, 0); og.clearRect(0, 0, VIEW.w, VIEW.h);
            if (st.cmp) { atlas.layer(og, st.year, cam, {...o, minX: 0, maxX: st.cut}); atlas.layer(og, st.yearB, cam, {...o, minX: st.cut, maxX: VIEW.w, block: [...base, [900, 0, 1200, 118 * k]]}); } else atlas.layer(og, st.year, cam, {...o, minX: 0, maxX: VIEW.w});
            dirty = false;
        }
        stage.on("update", (dt, real) => {
            if (st.playing && dt) { const p = M.posOf(st.year) + dt / 90; if (p >= 1) { st.playing = false; ctl.play?.setLabel("Oxut"); setYear(M.LAST); } else setYear(M.yearOf(p), false); }
            const want = hover && !pan ? 1 : 0; if (Math.abs(liftK - want) > 0.01 && hover) { liftK += clamp(want - liftK, -real * 7, real * 7); dirty = true; }
            const open = st.card && K() === 1 ? 1 : 0; if (cardK !== open) cardK = clamp(cardK + Math.sign(open - cardK) * real * 5, 0, 1);
            if (caravan) { caravan.k += dt * 1.1; if (caravan.k >= st.path.length - 1) { caravan = null; arrive(); } }
            const key = events(st.year).map(e => e.n).join(); if (key !== evKey) { evKey = key; dirty = true; }
            staleAt += real; if (stale && staleAt > 0.1) { stale = false; staleAt = 0; show(); }
            probe();
        });
        function probe() {
            const p = stage.pointer; let s = null, lines = null; tip = null;
            if (p.inside && !pan && !pinch && p.y < VIEW.h && !inCard(p) && K() === 1) {
                const e = events(st.year).find(q => { const v = toView(M.proj(q.at)); return Math.hypot(v.x - p.x, v.y - p.y) < 18; }), y = yearAt(p.x), w = toWorld(p), cell = M.cellAt(M.topo, ...w);
                s = cell && !cell.sea ? M.ownerAt(y, ...w, cell.id) : null; const dis = cell && M.disputedAt(y, cell.id);
                if (e) lines = [`${M.yearText(e.y)}: ${e.n}`, e.d]; else if (s && s !== "-") lines = [M.STATES[s].n, `${M.spanText(M.STATES[s])} · paytaxt ${M.capitalOf(s, y).name}`, ...(dis ? ["Xətli zolaq: aidiyyəti mübahisəlidir"] : ["Ətraflı oxumaq üçün basın"])]; else if (s === "-") lines = ["Rəngsiz ərazi", "Bu ildə xəritədə ayrıca göstərilmir"];
                if (lines && !(st.card && s === st.sel && !e)) tip = {lines, x: p.x, y: p.y};
            }
            if (s === "-") s = null; if ((hover?.s ?? null) !== s) { hover = s ? {s} : null; liftK = 0; dirty = true; }
        }
        const inCard = p => st.card && K() === 1 && p.x > CARD.x && p.y < CARD.y + cardH;
        stage.on("background", (g, s) => {
            if (dirty || res !== (g.getTransform().a || 1)) redraw(); g.drawImage(off, 0, 0, VIEW.w, VIEW.h);
            const k = K(), t = s.time;
            if (st.roads) { const pts = st.path.map(c => toView(M.cityXY(c))); g.save(); g.beginPath(); g.rect(0, 0, VIEW.w, VIEW.h); g.clip(); g.strokeStyle = "#a8361f"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); for (let i = 1; i < pts.length; i++) for (let q = 0; q <= 14; q++) { const v = toView(atlas.roadPoint(st.path[i - 1], st.path[i], q / 14)); if (q) g.lineTo(v.x, v.y); else g.moveTo(v.x, v.y); } g.stroke(); const seg = caravan ? Math.min(Math.floor(caravan.k), pts.length - 2) : 0, at = caravan ? toView(atlas.roadPoint(st.path[seg], st.path[seg + 1], Math.min(1, caravan.k - seg))) : pts.at(-1); camel(g, at.x, at.y - 17, Math.sqrt(k), caravan ? t : 0); if (!caravan) { const q = (t * 0.9) % 1; g.strokeStyle = `rgba(168,54,31,${1 - q})`; g.lineWidth = 2.5; for (const c of M.STOPS) if (M.linked(st.path.at(-1), c) && !st.path.includes(c)) { const v = toView(M.cityXY(c)); g.beginPath(); g.arc(v.x, v.y, 8 + 14 * q, 0, 6.283); g.stroke(); } } g.restore(); }
            for (const e of events(st.year)) { const v = toView(M.proj(e.at)); if (v.x < 10 || v.x > rightEdge() - 10 || v.y < 10 || v.y > VIEW.h - 50 || (st.cmp && v.x > st.cut)) continue; const q = (t * 0.7) % 1; g.strokeStyle = `rgba(168,54,31,${0.8 * (1 - q)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(v.x, v.y, 13 + 16 * q, 0, 6.283); g.stroke(); ui.glyph(g, v.x, v.y, e.k, 8 * Math.sqrt(k)); draw.tag(g, `${M.yearText(e.y)}: ${e.n}`, v.x, v.y + 14 + 13 * k, {size: 14 * k, bg: "rgba(255,250,236,.95)", color: "#5a1f12", border: "rgba(120,70,30,.4)"}); }
            if (st.cmp) ui.curtain(g, st.cut);
            ui.plate(g, st.year, 14, k); if (st.cmp) ui.plate(g, st.yearB, (st.card && k === 1 ? CARD.x : 1200) - 14, k, true);
            draw.tag(g, "Sərhədlər sxematik və təqribidir", 560, VIEW.h - 17 * k, {size: 14 * k, bg: "rgba(255,250,236,.92)", color: "#5a3a1a", border: "rgba(120,90,40,.4)"});
            if (k === 1) for (const [i, b] of ["+", "−", "home"].entries()) ui.button(g, 1172, VIEW.h - 118 + i * 44, b);
            if (cardK > 0.01 && st.sel) cardH = ui.card(g, st.sel, st.cmp && !M.present(st.year).includes(st.sel) ? st.yearB : st.year, fx.ease.outCubic(cardK));
            if (tip) ui.tip(g, tip.lines, tip.x, tip.y, 1, rightEdge() - 6);
            ui.timeline(g, st, k, t);
        });
        function camel(g, x, y, k, t) { g.save(); g.translate(x, y); g.scale(k, k); const s = Math.sin(t * 9) * 2; g.lineCap = g.lineJoin = "round"; for (const [w, c] of [[8, "#fff6dd"], [4, "#4a2f16"]]) { g.strokeStyle = c; g.fillStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(-9, 0); g.lineTo(-9 + s, 11); g.moveTo(-5, 0); g.lineTo(-5 - s, 11); g.moveTo(6, 0); g.lineTo(6 + s, 11); g.moveTo(9, 0); g.lineTo(9 - s, 11); g.moveTo(-11, -2); g.quadraticCurveTo(-7, -13, -2, -5); g.quadraticCurveTo(3, -13, 9, -3); g.quadraticCurveTo(14, -2, 15, -11); g.lineTo(20, -11); g.moveTo(-10, -1); g.lineTo(9, -1); g.stroke(); } g.restore(); }

        // ── göstərici ─────────────────────────────────────────────────────
        const click = p => {
            const year = yearAt(p.x), k = K(); let city = null, bd = 17 * k;
            for (const [id, c] of Object.entries(M.CITIES)) { const v = toView(M.cityXY(id)), d = Math.hypot(v.x - p.x, v.y - p.y), shown = c[3] === 1 || cam.z > 1.7 || (st.roads && M.STOPS.includes(id)); if (d < bd && shown && (year >= c[4] || st.roads)) { bd = d; city = id; } }
            if (st.roads && city && M.STOPS.includes(city)) { act.stop(city); return; }
            const w = city ? M.cityXY(city) : toWorld(p), s = M.ownerAt(year, ...w);
            if (s && s !== "-") { select(s, city); touch(); } else { select(null, city, false); if (s === "-") ctx.toast("Bu il həmin ərazi xəritədə ayrıca göstərilmir.", {}); }
        };
        stage.add({z: 1, cursor: "grab", hit: p => p.y < VIEW.h, draw() {}, onPointerDown(p) {
            const p0 = {...p}, c0 = {...cam}; let moved = false; pan = true;
            return {move(q) { if (pinch) { moved = true; return; } if (!moved && Math.hypot(q.x - p0.x, q.y - p0.y) < 6) return; moved = true; cam.x = c0.x - (q.x - p0.x) / cam.z; cam.y = c0.y - (q.y - p0.y) / cam.z; bound(); }, up(q) { pan = null; if (!moved && !pinch) click(q); else ctx.changed(); }};
        }});
        stage.add({z: 5, cursor: "ew-resize", hit: p => st.cmp && Math.abs(p.x - st.cut) < (Math.abs(p.y - 330) < 40 ? 28 : 10) && p.y < VIEW.h, draw() {}, onPointerDown: () => ({move(q) { st.cut = clamp(q.x, 60, 1140); ctl.cut.set(st.cut / 12); dirty = true; }, up() { ctx.changed(); }})});
        stage.add({z: 6, hit: inCard, cursor: "default", draw() {}, onClick(p) { if (p.x > CARD.x + CARD.w - 52 && p.y < CARD.y + 52) { st.card = false; dirty = true; ctx.changed(); } }});
        stage.add({z: 7, cursor: "pointer", hit: p => inCard(p) && !!st.sel && ui.onLink(p), draw() {}, onClick() { openSource(M.stateSource(st.sel)); }});
        [1.4, 1 / 1.4, 0].forEach((k, i) => stage.add({z: 5, hit: p => K() === 1 && Math.hypot(p.x - 1172, p.y - (VIEW.h - 118 + i * 44)) < 21, draw() {}, onClick() { if (k) zoomAt(k); else { Object.assign(cam, HOME); bound(); ctl.zoom.set(cam.z); } ctx.changed(); }}));
        stage.add({z: 7, cursor: "pointer", hit: p => p.y >= VIEW.h, draw() {}, onPointerDown(p) {
            touch(); if (p.x < 84) return {up() { togglePlay(); }};
            const b = st.cmp && Math.abs(p.x - tlX(st.yearB)) < Math.abs(p.x - tlX(st.year)) && Math.abs(p.x - tlX(st.yearB)) < 60; st.playing = false; ctl.play.setLabel("Oxut");
            const go = q => { if (b) { st.yearB = clamp(tlYear(q.x), M.FIRST, M.LAST); dirty = stale = true; } else setYear(tlYear(q.x), false); }; go(p);
            return {move: go, up() { if (b) { st.yearB = M.whole(st.yearB); dirty = stale = true; } else setYear(st.year); ctx.changed(); }};
        }});
        function togglePlay() { touch(); st.playing = !st.playing; if (st.playing && st.year >= M.LAST) st.year = M.FIRST; if (!st.playing) { setYear(st.year); ctx.changed(); } ctl.play.setLabel(st.playing ? "Dayandır" : "Oxut"); sound("click"); }
        const fingers = new Map(), cv = stage.canvas, near2 = () => { const [a, b] = [...fingers.values()]; return {d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; };
        const fDown = e => { if (e.pointerType !== "touch") return; fingers.set(e.pointerId, stage.toLocal(e)); if (fingers.size === 2) pinch = near2(); }, fMove = e => { if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, stage.toLocal(e)); if (pinch && fingers.size === 2) { const n = near2(); cam.x -= (n.x - pinch.x) / cam.z; cam.y -= (n.y - pinch.y) / cam.z; zoomAt(n.d / Math.max(1, pinch.d), n); pinch = n; } }, fUp = e => { fingers.delete(e.pointerId); if (!fingers.size) setTimeout(() => { pinch = null; }, 0); };
        const wheel = e => { const p = stage.toLocal(e); if (p.y >= VIEW.h || (cam.z <= 1.001 && e.deltaY > 0)) return; e.preventDefault(); zoomAt(Math.exp(-clamp(e.deltaY, -90, 90) * 0.004), p); };
        cv.addEventListener("pointerdown", fDown); cv.addEventListener("pointermove", fMove); for (const n of ["pointerup", "pointercancel"]) cv.addEventListener(n, fUp); cv.addEventListener("wheel", wheel, {passive: false});

        // ── yan panel ─────────────────────────────────────────────────────
        const ms = ctx.side.section("Ölçmələr"), read = ms.readouts([{id: "y", label: "İl", color: "#8a2f1c"}, {id: "s", label: "Seçilmiş dövlət", color: "#5fa39a"}, {id: "a", label: "Sahəsi (xəritədəki hissə)", color: "#c9a45c"}, {id: "b", label: "İkinci ildə sahəsi", color: "#2d5f93"}]);
        ms.button({label: "Jurnala yaz", kind: "primary", onClick: write});
        const tm = ctx.side.section("Zaman");
        ctl.year = tm.slider({label: "İl", min: M.FIRST, max: M.LAST, step: 1, value: st.year, format: M.yearText, onInput: v => { touch(); st.playing = false; setYear(v); }, onChange: () => ctx.changed()});
        ctl.type = tm.input({label: "Dəqiq il yazın", placeholder: "1501 və ya e.ə. 65", submitLabel: "Keç", mono: false, maxLength: 10, onSubmit(v) { const y = M.parseYear(v); if (y == null) { ctl.type.message(`${M.yearText(M.FIRST)} ilə ${M.LAST} arasında il yazın.`, "error"); return; } touch(); st.playing = false; ctl.type.message(""); setYear(y); ctx.changed(); }});
        const step = tm.row(), jump = d => { touch(); st.playing = false; const ys = M.KEYS.map(k => k.y), y = d > 0 ? ys.find(q => q > st.year) ?? M.LAST : ys.findLast(q => q < st.year) ?? M.FIRST; setYear(y); ctx.changed(); };
        step.button({label: "Əvvəlki dəyişiklik", onClick: () => jump(-1)}); ctl.play = step.button({label: "Oxut", onClick: togglePlay}); step.button({label: "Növbəti dəyişiklik", onClick: () => jump(1)});
        const pickS = ctx.side.section("Bu ilin dövlətləri"), info = ctx.side.section("Dövlət kartı"), evS = ctx.side.section(""), worldNow = createWorldNote(ctx.side), cityS = ctx.side.section("Şəhər");
        ctl.city = cityS.chips({label: "Şəhər kimindir?", value: st.city, options: PICK.map(c => ({value: c, label: M.CITIES[c][0]})), onChange(c) { const s = M.holder(c, st.year); select(s === "-" ? null : s, c); if (s === "-") ctx.toast("Bu il həmin yer xəritədə ayrıca göstərilmir.", {}); }});
        const mp = ctx.side.section("Xəritə"); ctl.zoom = mp.slider({label: "Yaxınlaşdırma", min: 1, max: ZMAX, step: 0.05, value: cam.z, digits: 2, unit: "×", onInput: v => { cam.z = v; bound(); }, onChange: () => ctx.changed()});
        const mv = mp.row(); for (const [n, x, y] of [["Qərb", -1, 0], ["Şərq", 1, 0], ["Şimal", 0, -1], ["Cənub", 0, 1]]) mv.button({label: n, onClick() { cam.x += x * 160 / cam.z; cam.y += y * 120 / cam.z; bound(); ctx.changed(); }});
        const cp = ctx.side.section("İki ili müqayisə et"); ctl.cmp = cp.toggle({label: "Müqayisə pərdəsi", value: st.cmp, onChange(v) { st.cmp = v; if (v) st.card = false; dirty = stale = true; if (v) ctx.hint("Pərdənin düyməsini sağa-sola çəkin: solda birinci, sağda ikinci il."); ctx.changed(); }});
        ctl.yearB = cp.slider({label: "İkinci il", min: M.FIRST, max: M.LAST, step: 1, value: st.yearB, format: M.yearText, onInput: v => { st.yearB = M.whole(v); dirty = stale = true; }, onChange: () => ctx.changed()});
        ctl.cut = cp.slider({label: "Pərdənin yeri", min: 5, max: 95, step: 1, value: st.cut / 12, digits: 0, unit: "%", onInput: v => { st.cut = v * 12; dirty = true; }, onChange: () => ctx.changed()});
        const helpers = createHelpers(ctx, st, act);
        ctx.side.section("Necə işləyir").note("Sərhədlər sxematik və təqribidir: tarixi vilayətlər əsasında əllə çəkilib, qədim dövrlər üçün mənbələr fərqlidir, bəzi tarixlər isə mənbədən asılı olaraq bir neçə il dəyişir. Dövlətlərin illəri və paytaxtları Vikipediya ilə tutuşdurulub, məqaləyə keçid hər dövlətin kartındadır. Rənglər açar illərdə dəyişir, qırmızı xətt hərəkət edən sərhəddir. Xətlənmiş zolaq aidiyyəti mübahisəli yerdir, rəngsiz yer isə bu xəritədə ayrıca göstərilmir. Zaman lentinin bölgüsü bərabər deyil: hadisəli dövrlər genişdir. Sahə poliqonun Yer kürəsi üzərindəki sahəsidir (R = 6371 km), xəritədən kənarda qalan torpaqlar daxil deyil.");
        chart = ctx.bottom.chart({title: "Seçilmiş dövlətin xəritədəki sahəsi illər üzrə", x: {label: "il"}, y: {label: "min km²", min: 0}, series: [{id: "a", color: "#a8361f", type: "line"}, {id: "j", color: "#2d5f93", type: "dots"}]});
        const count = ctx.bottom.chart({title: "Xəritədə eyni vaxtda neçə dövlət var", x: {label: "il", min: 0, max: 2000}, y: {label: "say", min: 0}, series: [{id: "n", color: "#2f7a5b", type: "line"}]});
        count.set("n", M.KEYS.flatMap((k, i) => { const n = new Set(Object.values(M.SNAPS[i]).filter(q => q !== "-")).size; return [[Math.max(0, k.y), n], [Math.max(0, M.KEYS[i + 1]?.y ?? M.LAST), n]]; }));
        const table = ctx.bottom.table({columns: ["#", "İl", "Dövlət", "Şəhər", "Paytaxt", "Sahə, min km²"], max: 40});
        function rows() { table.load(st.log.map((r, i) => [i + 1, M.yearText(r.y), M.STATES[r.s].s, r.city ? M.CITIES[r.city][0] : "—", M.capitalOf(r.s, r.y).name, kit.fmt(r.a / 1000, 1)])); }
        let infoKey = "", chartKey = "", evLinks = null;
        function show() {
            worldNow(st.year, st.playing);
            const s = st.sel, km = y => (M.present(y).includes(s) ? `${kit.fmt(M.area(s, y) / 1000, 1)} min km²` : "bu il yoxdur");
            read.set("y", M.yearText(st.year)); read.set("s", s ? M.STATES[s].s : "seçilməyib"); read.set("a", s ? km(st.year) : "—"); read.set("b", s && st.cmp ? `${M.yearText(st.yearB)}: ${km(st.yearB)}` : "—"); ctl.year.set(M.whole(st.year)); ctl.yearB.set(M.whole(st.yearB)); ctl.city.set(st.city); helpers.way();
            const list = M.present(st.year), pk = list.join() + s; if (pk !== presentKey && !st.playing) { presentKey = pk; const focus = pickS.host.contains(document.activeElement); pickS.clear(); pickS.chips({label: "Kartını açmaq üçün seçin", value: s, options: list.map(q => ({value: q, label: M.STATES[q].s, color: M.STATES[q].c})), onChange: q => { touch(); select(q); }}); if (focus) pickS.host.querySelector("[aria-checked=true]")?.focus(); }
            const ik = s ? s + M.capitalOf(s, st.year).name : ""; if (ik !== infoKey) { infoKey = ik; info.clear(); if (!s) info.note("Xəritədə ərazinin üstünə basın və ya yuxarıdan dövlət seçin."); else { info.note(`${M.STATES[s].n}: ${M.spanText(M.STATES[s])}`); for (const [t, v] of ui.facts(s, st.year)) info.note(`${t}: ${Array.isArray(v) ? v.join("; ") : v}`); info.host.append(sourceLink(M.stateSource(s))); } }
            const evs = M.EVENTS.filter(e => Math.abs(e.y - st.year) <= 1.1), ek = evs.map(e => e.y).join(); if (ek !== evLinks && !st.playing) { evLinks = ek; evS.clear(); const box = evS.section("Bu ilin hadisələri"); if (!evs.length) box.note("Bu ildə qeyd olunmuş hadisə yoxdur."); for (const e of evs) { box.note(`${M.yearText(e.y)}: ${e.n}. ${e.d}.`); box.host.append(sourceLink(M.eventSource(e.y), e.n)); } }
            const ck = s + st.log.length; if (ck !== chartKey) { chartKey = ck; const d = s && M.STATES[s], pts = []; if (s) { const ys = M.KEYS.flatMap((k, i) => [Math.max(k.y - k.over, i ? M.KEYS[i - 1].y : k.y), k.y]).concat(M.LAST).filter(y => y >= Math.max(M.FIRST, d.y[0] - 30) && y <= (d.y[1] ?? M.LAST) + 30); for (const y of ys) pts.push([y, M.area(s, y) / 1000]); } const xs = pts.map(p => p[0]); chart.axes({min: xs.length ? Math.min(...xs) : 0, max: xs.length ? Math.max(...xs) : 2000}); chart.set("a", pts); chart.set("j", st.log.filter(r => r.s === s).map(r => [r.y, r.a / 1000])); }
            chart.guides([{x: st.year, color: "#8a2f1c"}]); count.guides([{x: st.year, color: "#8a2f1c"}]);
        }
        bound(); rows(); show(); lastKey = M.phase(st.year).i;
        ctx.hint(st.touched ? "" : "Aşağıdakı zaman lentini sürüşdürün, sonra rəngli ərazinin üstünə basın.");
        return {
            save: () => ({year: M.whole(st.year), yearB: M.whole(st.yearB), cmp: st.cmp, cut: st.cut, sel: st.sel, city: st.city, card: st.card, roads: st.roads, touched: st.touched, path: st.path, log: st.log, order: st.order, seen: st.seen, ans: st.ans, cam: {...cam}}),
            reset() { load({}); caravan = null; bound(); rows(); ctl.play.setLabel("Oxut"); ctl.cmp.set(false); ctl.cut.set(50); ctl.zoom.set(cam.z); ctl.type.set(""); ctl.type.message(""); helpers.sync(); show(); ctx.hint("Aşağıdakı zaman lentini sürüşdürün, sonra rəngli ərazinin üstünə basın."); },
            onPause(p) { if (p) { st.playing = false; ctl.play.setLabel("Oxut"); setYear(st.year); } },
            destroy() { cv.removeEventListener("pointerdown", fDown); cv.removeEventListener("pointermove", fMove); for (const n of ["pointerup", "pointercancel"]) cv.removeEventListener(n, fUp); cv.removeEventListener("wheel", wheel); },
        };
    },
};
