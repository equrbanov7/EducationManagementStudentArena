// Detektiv · «İzlər danışır». Yağışdan sonrakı həyətdə velosiped yoxa çıxıb: izləri lentlə ölçün, sürətləri hesablayın, sıranı kəsişmələrdən qurun.
import * as M from "./det_tracks_model.js";
import {C, PM, createDraw} from "./det_tracks_draw.js";
import {CHECK, GAIT, LOUPE, MARKS, SHOE, SKID, TABS, TYRE, carBox, cardBox, createViews, crossAt, manX, tabBox} from "./det_tracks_views.js";

const TAPES = {
    shoe: {p: [250, 540, 430, 540], u: 15, every: 5, lab: i => String(i), val: px => px / SHOE.s, show: (v, f) => `${f(v, 1)} sm`}, gait: {p: [360, 322, 560, 322], u: 9.5, every: 4, lab: i => String(i * 5), val: px => px / GAIT.s, show: (v, f) => `${f(v, 2)} m`},
    tyre: {p: [470, 300, 660, 300], u: 8.4, every: 5, lab: i => String(i * 2), val: px => px / TYRE.s, show: (v, f) => `${f(v, 2)} m`}, skid: {p: [520, 285, 760, 285], u: 9, every: 10, lab: i => `${i / 10} m`, val: px => px / SKID.s, show: (v, f) => `${f(v, 2)} m`},
};
const LEAD = {
    yard: "Yağışdan sonra həyətdən velosiped yoxa çıxıb. Sarı nişana basıb izə yaxından baxın.", shoe: "Lentin bir ucunu dabana, o biri ucunu buruna qoyun və uzunluğu yazın.", gait: "Tam addım eyni ayağın iki izi arasıdır: lenti dabandan dabana çəkin, sonra yazın.",
    tyre: "Lenti bir izin ortasından o birinin ortasına düz çəkib yazın. Naxışa da baxın.", skid: "Əyləc izini iki hissədə ölçün: çınqılda və asfaltda. Sərhəd qırıq xətdir.", order: "Kəsişmələrə lupa ilə baxın: üstdəki iz sonra qalıb.", who: "Dəlilləri boy və altlıq naxışı ilə tutuşdurun.",
};

export default {
    id: "det_tracks",
    title: "İzlər danışır",
    goal: "Yağışdan sonra həyətdə qalan izləri lentlə ölçüb boyu, yerişi, avtomobili və sürəti tapın, sonra velosipedi kimin apardığını sübut edin.",
    width: 1200, height: 720,
    tasks: [
        {id: "height", text: "1-ci izin uzunluğunu lentlə ölçün və onu qoyan adamın boyunu hesablayın (±4 sm)"},
        {id: "gait", text: "İki cığırın hər birində tam addımı ölçün və kimin yeridiyini, kimin qaçdığını göstərin"},
        {id: "car", text: "Təkərlərin arasını ölçün və naxışla birlikdə avtomobili tapın"},
        {id: "speed", text: "Çınqıldakı və asfaltdakı əyləc izlərindən avtomobilin ilk sürətini hesablayın (±4 %)"},
        {id: "order", text: "İzlərin kəsişmələrinə lupa ilə baxıb dörd hadisəni baş vermə sırası ilə düzün"},
        {id: "taker", text: "Bütün dəlilləri birləşdirib velosipedi aparan adamı göstərin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt} = kit, D = createDraw(kit), V = createViews(kit, D), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, obj = v => (v && typeof v === "object" ? v : {}), num = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(v, a, b) : d), play = (n, o) => ctx.sound?.play(n, o);
        const dust = stage.add(kit.fx.createParticles({z: 60})), S = {t: 0, view: "yard", hot: "", grab: null, cool: 0, sel: null, pair: 0, replay: null}; let c = {};
        const TASK = {shoe: "height", gait: "gait", tyre: "car", skid: "speed", order: "order", who: "taker"};

        function fresh(src = {}) {
            const d = obj(src.done), st = obj(src.stride), sk = obj(src.skidM), ga = obj(src.gaitAns), tp = obj(src.tapes); S.c = M.makeCase(Math.round(num(src.seed, 1, 99999, 1 + Math.floor(Math.random() * 99998)))); S.cross = M.crossings(S.c.car.track); S.map = D.yard(S.c);
            S.done = {shoe: d.shoe === true, gait: d.gait === true, tyre: d.tyre === true, skid: d.skid === true, order: d.order === true, who: d.who === true && d.order === true && d.shoe === true}; S.soleM = num(src.soleM, 10, 50, null); S.stride = {A: num(st.A, 0.2, 6, null), D: num(st.D, 0.2, 6, null)}; S.gaitAns = {A: ["walk", "run"].includes(ga.A) ? ga.A : null, D: ["walk", "run"].includes(ga.D) ? ga.D : null};
            S.trackM = num(src.trackM, 1, 2, null); S.carAns = S.done.tyre ? S.c.car.id : null; S.skidM = {asphalt: num(sk.asphalt, 0.5, 12, null), gravel: num(sk.gravel, 0.5, 12, null)}; S.heightAns = num(src.heightAns, 100, 240, M.heightFrom(S.c.sole)); S.speedAns = num(src.speedAns, 1, 200, M.speedOf(S.c) * 3.6);
            S.seen = (Array.isArray(src.seen) ? src.seen : []).filter(p => M.PAIRS.includes(p)); const q = Array.isArray(src.seq) ? src.seq : []; S.seq = q.length === 4 && ["A", "B", "C", "D"].every(k => q.includes(k)) ? q.slice() : ["D", "B", "C", "A"]; if (S.done.order) S.seq = S.c.order.slice(); S.whoAns = S.done.who ? M.guiltyOf(S.c) : null;
            S.tapes = {}; for (const k in TAPES) { const a = Array.isArray(tp[k]) ? tp[k] : []; const v = TAPES[k].p.map((p, i) => num(a[i], i % 2 ? 70 : 24, i % 2 ? 634 : 1176, p)); S.tapes[k] = {ax: v[0], ay: v[1], bx: v[2], by: v[3]}; }
            S.fresh = !Object.values(S.done).some(Boolean); S.replay = null; S.cool = 0; S.sel = null;
        }
        const reading = k => { const t = S.tapes[k]; return TAPES[k].val(Math.hypot(t.bx - t.ax, t.by - t.ay)); };
        function go(v) { if (v !== S.view) play("whoosh", {volume: 0.3}); S.view = v; S.sel = null; S.grab = null; S.replay = null; if (v === "order") look(S.pair); ctx.hint(LEAD[v]); c.view.set(v); sync(); ctx.changed(); }
        function win(k, x = 600, y = 300) { S.done[k] = true; S.fresh = false; play("ding"); dust.emit({x, y, count: 34, kind: "spark", speed: 300, spread: 6.28, life: 0.8, size: 3, color: "#ffd84f", gravity: 380}); ctx.complete?.(TASK[k]); if (["shoe", "gait", "tyre", "skid"].every(q => S.done[q]) && !S.done.order) ctx.hint("Ölçmələr tamamdır. İndi 5-ci nişana keçib hadisələrin sırasını qurun."); sync(); ctx.changed(); }
        const no = t => { play("error", {volume: 0.6}); ctx.toast(t, {kind: "warn"}); }, wrong = t => { S.cool = 6; stage.shake(4, 0.25); no(t); }, wait = () => (S.cool > 0 ? (ctx.toast("Tələsməyin: dəlilə bir də baxın, sonra cavab verin.", {kind: "warn"}), true) : false);

        // ── ölçmələrin qeydi ──────────────────────────────────────────────
        const close = (x, y, px, py, r) => Math.hypot(x - px, y - py) <= r;
        function record(part) {
            const k = S.view, t = S.tapes[k], v = reading(k), s = S.c;
            if (k === "shoe") {
                const L = s.sole * SHOE.s / 2, dx = Math.cos(s.tilt) * L, dy = Math.sin(s.tilt) * L, H = [SHOE.x - dx, SHOE.y - dy], T = [SHOE.x + dx, SHOE.y + dy], ok = (a, b) => close(t.ax, t.ay, ...a, 16) && close(t.bx, t.by, ...b, 16);
                if (!ok(H, T) && !ok(T, H)) return no("Lentin ucları izin dabanı və burnu ilə üst-üstə düşmür."); S.soleM = v; row("Ayaqqabı", "izin uzunluğu", `${fmt(v, 1)} sm`, `ayaq ${fmt(v - M.SOLE_EXTRA, 1)} sm`);
            } else if (k === "gait") {
                const hit = (x, y, id) => { const st = (id === "A" ? s.walk : s.run) / 2 * GAIT.s, i = Math.round((x - GAIT.x0) / st), o = (i & 1 ? 1 : -1) * (id === "A" ? 22 : 14); return i >= 0 && Math.abs(x - GAIT.x0 - i * st) <= 14 && Math.abs(y - GAIT[id] - o) <= 26 ? i : null; }, id = t.ay < 330 ? "A" : "D", a = hit(t.ax, t.ay, id), b = hit(t.bx, t.by, id);
                if (a == null || b == null || a === b) return no("Lentin hər iki ucunu eyni cığırdakı izlərin dabanına qoyun."); const n = Math.abs(a - b); if (n % 2) return no(n === 1 ? "Bu, bir addımdır: sol izdən sağ izə. Tam addım eyni ayağın iki izi arasıdır." : "Uclar müxtəlif ayağın izindədir. Eyni ayağın izlərini seçin.");
                S.stride[id] = v / (n / 2); const h = id === "A" ? null : s.runner; row(id === "A" ? "1-ci cığır" : "2-ci cığır", n > 2 ? `${n / 2} tam addımın ortası` : "tam addım", `${fmt(S.stride[id], 2)} m`, h ? `nisbi addım ${fmt(M.relStride(S.stride[id], h), 1)}` : S.soleM ? `nisbi addım ${fmt(M.relStride(S.stride[id], M.heightFrom(S.soleM) / 100), 1)}` : "boy hələ məlum deyil"); syncChart();
            } else if (k === "tyre") { const d = Math.abs(t.bx - t.ax) / TYRE.s; if (Math.abs(t.by - t.ay) > 16) return no("Lenti izlərə perpendikulyar, düz üfüqi tutun."); if (Math.abs(d - s.car.track) > 0.03) return no("Bir izin ortasından o biri izin ortasına ölçün."); S.trackM = d; row("Təkər", "təkərlərin arası", `${fmt(d, 2)} m`, M.TREADS[s.car.tread]);
            } else if (k === "skid") {
                const xb = SKID.x - s.d2 * SKID.s, xe = xb - s.d1 * SKID.s, [l, r] = [Math.min(t.ax, t.bx), Math.max(t.ax, t.bx)], [p, q] = part === "asphalt" ? [xe, xb] : [xb, SKID.x]; if (Math.abs(t.by - t.ay) > 16) return no("Lenti iz boyunca düz tutun."); if (Math.abs(l - p) > 14 || Math.abs(r - q) > 14) return no(part === "asphalt" ? "Asfaltdakı hissə izin sonundan qırıq xəttə qədərdir." : "Çınqıldakı hissə qırıq xətdən tünd izin başlanğıcına qədərdir.");
                S.skidM[part] = v; row("Əyləc izi", part === "asphalt" ? "asfaltda" : "çınqılda", `${fmt(v, 2)} m`, `μ = ${fmt(M.MU[part], 2)}`);
            }
            play("click"); sync(); ctx.changed();
        }
        const parse = v => Number(String(v).replace(",", ".").replace(/[^\d.]/g, ""));
        function answerHeight(txt) { const v = parse(txt); if (!(v > 0)) return c.h.message("Boyu santimetrlə yazın.", "error"); if (S.soleM == null) return no("Əvvəl izin uzunluğunu lentlə ölçüb yazın."); if (S.done.shoe || wait()) return; if (Math.abs(v - M.heightFrom(S.c.sole)) > 4) { c.h.message("Uyğun gəlmir. Ayaqqabıdan 1,5 sm çıxın, sonra 0,15-ə bölün.", "error"); return wrong("Hesab izlə uyğun gəlmir."); } S.heightAns = v; c.h.message("Boy tapıldı.", "ok"); row("Ayaqqabı", "boy", `${fmt(v, 0)} sm`, `± ${M.HEIGHT_ERR} sm`); win("shoe", 1020, 420); }
        function answerSpeed(txt) { const v = parse(txt); if (!(v > 0)) return c.v.message("Sürəti km/saat ilə yazın.", "error"); if (!S.skidM.asphalt || !S.skidM.gravel) return no("Əvvəl hər iki səthdə izi ölçüb yazın."); if (S.done.skid || wait()) return; const w = M.speedOf(S.c) * 3.6; if (Math.abs(v / w - 1) > 0.04) { c.v.message(Math.abs(v * 3.6 / w - 1) < 0.05 ? "Bu, m/s ilə cavabdır. 3,6-ya vurun." : "Uyğun gəlmir. Hər səthin μ·d hasilini toplayın, 2g-yə vurun, kök alın.", "error"); return wrong("Sürət izlərin uzunluğu ilə uyğun gəlmir."); } S.speedAns = v; c.v.message("Sürət tapıldı.", "ok"); row("Əyləc izi", "ilk sürət", `${fmt(v, 0)} km/saat`, "hədd 20 km/saat idi"); win("skid", 1060, 560); syncChart(); }
        function answerGait(id, v) { S.gaitAns[id] = v; if (S.done.gait) return; if (!S.stride.A || !S.stride.D) return ctx.toast("Seçiminiz qeyd olundu. Sübut üçün hər iki cığırda tam addımı ölçün.", {}); if (!S.gaitAns.A || !S.gaitAns.D) return; if (wait()) return; if (S.gaitAns.A !== "walk" || S.gaitAns.D !== "run") return wrong("Nisbi addıma baxın: 2-dən azdırsa yeriş, 2,9-dan çoxdursa qaçışdır."); row("Cığırlar", "sürət (Alexander)", `${fmt(M.gaitSpeed(S.stride.A, S.c.height / 100), 1)} və ${fmt(M.gaitSpeed(S.stride.D, S.c.runner), 1)} m/s`, "1-ci yeriyib, 2-ci qaçıb"); win("gait"); }
        function pickCar(id) { if (S.done.tyre) return; if (!S.trackM) return no("Əvvəl təkərlərin arasını ölçüb yazın."); if (wait()) return; const q = M.CARS.find(x => x.id === id), t = S.c.car; if (id !== t.id) return wrong(q.tread !== t.tread ? "Naxış uyğun gəlmir: izə bir də baxın." : "Təkərlərin arası uyğun gəlmir."); S.carAns = id; row("Təkər", "avtomobil", q.name, `${fmt(S.trackM, 2)} m, ${M.TREADS[q.tread]}`); win("tyre"); }
        function look(i) { S.pair = i; const id = M.PAIRS[i]; if (!S.seen.includes(id)) { S.seen.push(id); play("tick"); } c.pair?.set(i); sync(); }
        function swap(i, j) { if (S.done.order) return; [S.seq[i], S.seq[j]] = [S.seq[j], S.seq[i]]; S.sel = null; play("click"); sync(); ctx.changed(); }
        function checkOrder() { if (S.done.order) return; const bad = S.seen.find(p => { const l = M.later(p, S.c.order); return M.later(p, S.seq) !== l; }); if (bad) return no(`${M.nth(M.PAIRS.indexOf(bad) + 1)} kəsişmə bu sıraya ziddir: orada üstdəki izə bir də baxın.`); if (!M.proven(S.c.order, S.seen)) return no("Baxdığınız kəsişmələr sıranı hələ tam sübut etmir. Qalanlarına da baxın."); row("Kəsişmələr", "ardıcıllıq", S.seq.map(k => ({A: "piyada", B: "velosiped", C: "avtomobil", D: "bağban"})[k]).join(" → "), "sübut olundu"); win("order", 870, 510); ctx.hint("Sıra sübut olundu: piyada velosipeddən əvvəl gəlib. İndi 6-cı bölmədə onu tapın."); }
        function accuse(i) {
            if (S.done.who) return; if (!S.done.shoe) return no("Əvvəl 1-ci izdən boyu tapın."); if (!S.done.order) return no("Əvvəl sıranı sübut edin: velosiped piyada gələndən sonra gedibmi?"); if (wait()) return; const p = S.c.people[i]; if (i !== M.guiltyOf(S.c)) return wrong(p.sole !== S.c.print ? `${p.name}: ayaqqabının altlığı izə uyğun gəlmir.` : `${p.name}: boy izdən hesablanan aralığa düşmür.`);
            S.whoAns = i; row("Nəticə", "velosipedi aparan", p.name, "boy və altlıq uyğundur"); win("who", manX(i), 300); ctx.hint(`${p.name} izləri görüb hər şeyi danışdı: velosipedi icazəsiz götürüb, axşam qaytardı. Heç kimə xətər yetməyib.`); window.clearTimeout(S.timer); S.timer = window.setTimeout(startReplay, 2600);
        }
        function startReplay() { if (!S.done.order) return no("Canlandırma üçün əvvəl sıranı sübut edin."); S.view = "yard"; c.view.set("yard"); S.replay = {t: 0, k: -1}; sync(); }

        // ── göstərici ─────────────────────────────────────────────────────
        const inBox = (p, b, m = 0) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m, tap = fn => () => ({up: fn});
        function target(p) {
            const i = TABS.findIndex((_, j) => inBox(p, tabBox(j), 3)); if (i >= 0) return {id: "t" + TABS[i][0], down: tap(() => go(TABS[i][0]))}; const v = S.view;
            if (v === "yard") { const m = MARKS.find(q => close(p.x, p.y, q[1] * PM, q[2] * PM - 14, 32)); return m && !S.replay ? {id: m[0], down: tap(() => go(m[0]))} : null; }
            if (TAPES[v]) { const t = S.tapes[v]; for (const k of ["b", "a"]) if (close(p.x, p.y, t[k + "x"], t[k + "y"], 28)) return {id: k, cursor: "grab", down: q => { const ox = t[k + "x"] - q.x, oy = t[k + "y"] - q.y; S.grab = k; return {move(r) { setTape(v, k, r.x + ox, r.y + oy); }, up() { S.grab = null; play("tick", {volume: 0.4}); ctx.changed(); }}; }};
                const dx = t.bx - t.ax, dy = t.by - t.ay, L2 = dx * dx + dy * dy || 1, u = M.clamp(((p.x - t.ax) * dx + (p.y - t.ay) * dy) / L2, 0, 1); if (close(p.x, p.y, t.ax + dx * u, t.ay + dy * u, 30)) return {id: "body", cursor: "move", down: q => { const z = {...t}; S.grab = "body"; return {move(r) { const ex = M.clamp(r.x - q.x, 24 - Math.min(z.ax, z.bx), 1176 - Math.max(z.ax, z.bx)), ey = M.clamp(r.y - q.y, 70 - Math.min(z.ay, z.by), 634 - Math.max(z.ay, z.by)); t.ax = z.ax + ex; t.bx = z.bx + ex; t.ay = z.ay + ey; t.by = z.by + ey; syncTape(); }, up() { S.grab = null; ctx.changed(); }}; }}; }
            if (v === "tyre") { const j = M.CARS.findIndex((_, k) => inBox(p, carBox(k))); if (j >= 0) return {id: "car" + j, down: tap(() => pickCar(M.CARS[j].id))}; }
            if (v === "order") { const j = S.cross.findIndex(q => { const o = crossAt(q); return close(p.x, p.y, o.x, o.y, 22); }); if (j >= 0) return {id: "x" + j, down: tap(() => { look(j); ctx.changed(); })}; const k = S.seq.findIndex((_, q) => inBox(p, cardBox(q))); if (k >= 0) return {id: "c" + k, down: tap(() => { if (S.sel == null) { S.sel = k; play("tick"); } else if (S.sel === k) S.sel = null; else swap(S.sel, k); })}; if (inBox(p, CHECK, 3)) return {id: "check", down: tap(checkOrder)}; if (close(p.x, p.y, LOUPE.x, LOUPE.y, LOUPE.r)) return {id: "loupe", down: tap(() => { look((S.pair + 1) % 6); ctx.changed(); })}; }
            if (v === "who") { const j = S.c.people.findIndex((_, k) => Math.abs(p.x - manX(k)) < 98 && p.y > 72 && p.y < 640); if (j >= 0) return {id: "p" + j, down: tap(() => accuse(j))}; }
            return null;
        }
        function setTape(v, k, x, y) { const t = S.tapes[v]; t[k + "x"] = M.clamp(x, 24, 1176); t[k + "y"] = M.clamp(y, 70, 634); syncTape(); }
        const pad = stage.add({x: 0, y: 0, z: 10, cursor: "pointer", hit(p) { const q = target(p); this.cursor = q?.cursor || "pointer"; return !!q; }, onPointerDown(p) { const q = target(p); S.hot = q?.id || ""; return q?.down(p); }});
        stage.on("update", dt => { const p = stage.pointer; if (S.grab == null) S.hot = p.inside ? target(p)?.id || "" : ""; else S.hot = S.grab; if (!dt) return; S.t += dt; S.cool = Math.max(0, S.cool - dt); if (S.replay) { S.replay.t += dt; const k = Math.floor(S.replay.t / 3.2); if (k !== S.replay.k && k < 4) { S.replay.k = k; play({A: "tick", B: "whoosh", C: "engine-rev", D: "tick"}[S.c.order[k]]); if (S.c.order[k] === "C") play("brake", {delay: 0.9}); } if (S.replay.t > 13.4) S.replay = null; } });
        stage.on("background", g => { V[S.view](g, S); const T = TAPES[S.view]; if (T) D.tape(g, S.tapes[S.view], {u: T.u, every: T.every, lab: T.lab, value: T.show(reading(S.view), fmt), hot: S.hot, ok: false}); V.bar(g, S); });

        // ── panel ─────────────────────────────────────────────────────────
        const top = ctx.side.section("Ölçmələr"), read = top.readouts([{id: "tape", label: "Lent göstərir", color: C.yellow}, {id: "n", label: "Dəlillər"}, {id: "saved", label: "Yazılan ölçmə", wide: true, color: "#16a34a"}]); c.view = ctx.side.section("Nəyə baxaq?").chips({options: TABS.map(([value, label]) => ({value, label})), value: "yard", onChange: go});
        const sec = {}, box = (k, t) => (sec[k] = ctx.side.section(t)), rec = (b, label, part) => b.button({label, kind: "primary", onClick: () => record(part)});
        const y0 = box("yard", "Canlandırma"); y0.note("Sıra sübut olunandan sonra hadisəni əvvəldən axıra izləmək olar."); y0.button({label: "Hadisəni canlandır", onClick: startReplay});
        const s1 = box("shoe", "Ayaqqabı izi"); rec(s1, "Uzunluğu yaz"); c.h = s1.input({label: "Hesablanan boy, sm", placeholder: "məsələn, 175", maxLength: 6, submitLabel: "Yoxla", onSubmit: answerHeight, onInput: () => c.h.message("")});
        const s2 = box("gait", "Cığırlar"); rec(s2, "Tam addımı yaz"); const G2 = [{value: "walk", label: "Yeriyib"}, {value: "run", label: "Qaçıb"}]; c.gA = s2.chips({label: "1-ci cığır", options: G2, value: null, onChange: v => answerGait("A", v)}); c.gD = s2.chips({label: "2-ci cığır", options: G2, value: null, onChange: v => answerGait("D", v)}); s2.note("Nisbi addım = tam addım ÷ (0,53 × boy). 2-dən az: yeriş. 2,9-dan çox: qaçış.");
        const s3 = box("tyre", "Təkər izi"); rec(s3, "Təkərlərin arasını yaz"); c.car = s3.chips({label: "Avtomobil", options: M.CARS.map(q => ({value: q.id, label: q.name})), value: null, onChange: v => { pickCar(v); c.car.set(S.carAns); }});
        const s4 = box("skid", "Əyləc izi"); rec(s4, "Çınqıldakı hissəni yaz", "gravel"); rec(s4, "Asfaltdakı hissəni yaz", "asphalt"); c.v = s4.input({label: "İlk sürət, km/saat", placeholder: "məsələn, 40", maxLength: 6, submitLabel: "Yoxla", onSubmit: answerSpeed, onInput: () => c.v.message("")});
        const s5 = box("order", "Ardıcıllıq"); c.pair = s5.chips({label: "Kəsişmə", options: M.PAIRS.map((_, i) => ({value: i, label: String(i + 1)})), value: 0, onChange: i => { look(i); ctx.changed(); }}); [0, 1, 2].forEach(i => s5.button({label: `${M.nth(i + 1)} və ${M.nth(i + 2)} kartı dəyiş`, onClick: () => swap(i, i + 1)})); s5.button({label: "Sıranı yoxla", kind: "primary", onClick: checkOrder});
        const s6 = box("who", "Kim aparıb?"), whoBox = s6.row(); const lens = box("tape", "Lentin ucları"); c.t = ["Başlanğıc: sağa-sola", "Başlanğıc: aşağı-yuxarı", "Son: sağa-sola", "Son: aşağı-yuxarı"].map((label, i) => lens.slider({label, min: i % 2 ? 70 : 24, max: i % 2 ? 634 : 1176, step: 1, value: 100, format: v => fmt(v, 0), onInput: v => { const t = S.tapes[S.view]; if (t) { t[["ax", "ay", "bx", "by"][i]] = v; syncTape(false); } }, onChange: () => ctx.changed()}));
        const vr = ctx.side.section("Variant"), vn = vr.note(""); vr.button({label: "Yeni hadisə", onClick: () => { api.reset(); ctx.changed(); }});
        ctx.side.section("Necə işləyir").note("Boy = (izin uzunluğu − 1,5 sm) ÷ 0,15; insanlar fərqlidir, ona görə xəta ±5 sm-dir. Cığırdan sürət: Aleksander düsturu v = 0,25·√g·SL^1,67·h^−1,17. Əyləcdə sürtünmənin işi kinetik enerjiyə bərabərdir: v = √(2g·Σμd), g = 9,81 m/s². Sadələşdirmə: bütün təkərlər sürüşür, yol üfüqidir. Kəsişmədə üstdəki iz sonra qalıb. Adamlar və hadisə uydurmadır.");
        const table = ctx.bottom.table({columns: ["#", "İz", "Nə ölçüldü", "Göstərici", "Nəticə"], empty: "Lentlə yazdığınız ölçmələr burada görünəcək."}); table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 5).slice(-40)); const row = (...a) => table.add([(parseInt(table.rows().at(-1)?.[0], 10) || 0) + 1, ...a]);
        const ch1 = ctx.bottom.chart({title: "Əyləc izi və ilk sürət (qırmızı: bizim avtomobil)", x: {label: "izin uzunluğu, m", min: 0, max: 20}, y: {label: "km/saat", min: 0, max: 65}, series: [{id: "dry", color: "#94a3b8"}, {id: "wet", color: "#2563eb"}, {id: "grass", color: "#4d7a3a"}, {id: "me", color: "#dc2626", type: "dots"}]}); ch1.el.append(ctx.bottom.legend([{label: "quru asfalt 0,75", color: "#94a3b8"}, {label: "yaş asfalt 0,50", color: "#2563eb"}, {label: "yaş ot 0,25", color: "#4d7a3a"}]).el);
        const ch2 = ctx.bottom.chart({title: "Nisbi tam addım və sürət: solda yeriş, sağda qaçış", x: {label: "SL / h", min: 1, max: 4}, y: {label: "m/s", min: 0, max: 7}, series: [{id: "line", color: "#94a3b8"}, {id: "me", color: "#7a4fa3", type: "dots"}]});
        function syncChart() { for (const [k, mu] of [["dry", 0.75], ["wet", 0.5], ["grass", 0.25]]) ch1.set(k, Array.from({length: 41}, (_, i) => [i / 2, M.skidSpeed([[mu, i / 2]]) * 3.6])); ch1.set("me", S.done.skid ? [[S.c.d1 + S.c.d2, S.speedAns]] : []); ch2.set("line", Array.from({length: 31}, (_, i) => { const r = 1 + i / 10; return [r, M.gaitSpeed(r * M.hipOf(1.72), 1.72)]; })); ch2.guides([{x: 2}, {x: 2.9}]); ch2.set("me", [["A", S.soleM ? M.heightFrom(S.soleM) / 100 : null], ["D", S.c.runner]].filter(([k, h]) => S.stride[k] && h).map(([k, h]) => [M.relStride(S.stride[k], h), M.gaitSpeed(S.stride[k], h)])); }
        function syncTape(sl = true) { const t = S.tapes[S.view]; if (!t) return read.set("tape", "—"); read.set("tape", TAPES[S.view].show(reading(S.view), fmt)); if (sl) ["ax", "ay", "bx", "by"].forEach((k, i) => c.t[i].set(t[k])); }
        function sync() {
            const v = S.view; for (const k in sec) sec[k].host.hidden = k === "tape" ? !TAPES[v] : k !== v; read.set("n", `${Object.values(S.done).filter(Boolean).length} / 6`);
            read.set("saved", {shoe: S.soleM ? `iz ${fmt(S.soleM, 1)} sm` : "—", gait: `1-ci: ${S.stride.A ? fmt(S.stride.A, 2) + " m" : "—"}, 2-ci: ${S.stride.D ? fmt(S.stride.D, 2) + " m" : "—"}`, tyre: S.trackM ? `${fmt(S.trackM, 2)} m` : "—", skid: `asfalt ${S.skidM.asphalt ? fmt(S.skidM.asphalt, 2) + " m" : "—"}, çınqıl ${S.skidM.gravel ? fmt(S.skidM.gravel, 2) + " m" : "—"}`, order: `baxılan kəsişmə: ${S.seen.length} / 6`}[v] || "—");
            c.gA.set(S.gaitAns.A); c.gD.set(S.gaitAns.D); c.car.set(S.carAns); c.pair.set(S.pair); vn.set(`Hadisə № ${S.c.seed}. Yeni hadisədə ölçülər, avtomobil, sıra və adamlar dəyişir.`); syncTape();
        }
        function people() { whoBox.clear(); S.c.people.forEach((p, i) => whoBox.button({label: `${p.name}, ${p.height} sm`, onClick: () => accuse(i)})); }
        fresh(sv); people(); if (TABS.some(t => t[0] === sv.view)) S.view = sv.view; c.view.set(S.view); syncChart(); sync(); ctx.hint(LEAD[S.view]);
        const api = {
            save: () => ({seed: S.c.seed, view: S.view, done: S.done, soleM: S.soleM, stride: S.stride, gaitAns: S.gaitAns, trackM: S.trackM, skidM: S.skidM, heightAns: S.heightAns, speedAns: S.speedAns, seen: S.seen, seq: S.seq, tapes: Object.fromEntries(Object.entries(S.tapes).map(([k, t]) => [k, [t.ax, t.ay, t.bx, t.by].map(Math.round)])), rows: table.rows().slice(-40)}),
            reset() { window.clearTimeout(S.timer); S.view = "yard"; S.pair = 0; S.grab = null; dust.clear(); fresh({}); people(); c.h.set(""); c.v.set(""); c.h.message(""); c.v.message(""); table.clear(); syncChart(); c.view.set("yard"); sync(); ctx.hint(LEAD.yard); },
            destroy() { window.clearTimeout(S.timer); stage.remove(pad); stage.remove(dust); },
        };
        return api;
    },
};
