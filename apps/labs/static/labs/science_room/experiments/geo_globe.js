// Turizm · Qlobus və dünya: fırlanan qlobus, koordinat məktubları, ən qısa yol, proyeksiyaların təhrifi,
// gecə-gündüz və saat qurşaqları, «Tap görüm» oyunu.
import {CITIES, PLACES} from "./geo_globe_data.js";
import {LETTERS, LETTER_KM, PROJ, QUIZ, arrival, basis, bearing, capRing, centroid, clamp, clockText, crossesDateLine, dateText, dayLength, finalBearing, geo, greatPath, haversine, inflation, localTime, makeFlight, moveRing, mulberry, nextPlace, num, quizScore, quizStep, rhumb, rhumbPath, slack, slerp, sun, sunAltitude, threadLength, tissot, unproject, vec, wrap} from "./geo_globe_model.js";
import {BLUE, CARD, GLOBE, GREEN, INK, MUTED, RED, createDraw, shapeOf} from "./geo_globe_draw.js";
import {createCards} from "./geo_globe_cards.js";

const MODES = [["letter", "Koordinat"], ["route", "Ən qısa yol"], ["maps", "Yastı xəritələr"], ["time", "Gecə və gündüz"], ["quiz", "Tap görüm"]];
const BODIES = {greenland: "Qrenlandiya", africa: "Afrika", australia: "Avstraliya", madagascar: "Madaqaskar"}, TAU = Math.PI * 2;
const START = {mode: "letter", lat: 28, lon: 20, zoom: 1, names: true, a: "baku", b: "newyork", body: "greenland", tissot: true, day: 80, utc: 9, run: true};
const city = id => CITIES.find(c => c.id === id), isCity = id => CITIES.some(c => c.id === id);

export default {
    id: "geo_globe",
    title: "Qlobus və dünya",
    goal: "Qlobusda koordinatla yer tapın, ən qısa yolu çəkin, yastı xəritənin təhrifini ölçün və saat qurşaqlarını hesablayın.",
    tasks: [
        {id: "letter", text: "Koordinat məktublarındakı üç yeri qlobusda tapın (xəta 400 km-dən az)"},
        {id: "thread", text: "Loksodromun ən qısa yoldan ən azı 1000 km uzun olduğu iki şəhər seçin, sapı tarım çəkib nəticəni jurnala yazın"},
        {id: "mercator", text: "Qrenlandiyanın Merkator xəritəsində neçə dəfə böyüdüyünü həm öz yerində, həm də ekvatorda ölçüb jurnala yazın"},
        {id: "polar", text: "Murmanskda günəşin heç çıxmadığı tarixi tapın və həmin gün Bakıda günün uzunluğunu jurnala yazın"},
        {id: "dateline", text: "Tarixin dəyişmə xəttini keçən uçuşun təyinatda yerli tarixini və saatını düzgün hesablayın"},
        {id: "streak", text: "«Tap görüm» oyununda ardıcıl 5 yeri 750 km-dən az xəta ilə tapın"},
    ],
    mount(ctx) {
        const {stage, kit, sound} = ctx, {draw, fx} = kit, fmt = kit.fmt, D = createDraw(kit), hot = [], C = createCards(kit, D, hot), sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {};
        const obj = v => (v && typeof v === "object" ? v : {}), pt = (v, d) => (v && Number.isFinite(v.lat) && Number.isFinite(v.lon) ? {lat: clamp(v.lat, -89, 89), lon: wrap(v.lon)} : d), int = (v, a, b, d) => Math.round(num(v, a, b, d));
        const st = {...START, mode: MODES.some(m => m[0] === sv.mode) ? sv.mode : START.mode, lat: num(sv.lat, -85, 85, START.lat), lon: wrap(num(sv.lon, -720, 720, START.lon)), zoom: num(sv.zoom, 1, 4, 1), names: sv.names !== false, tissot: sv.tissot !== false, run: sv.run !== false, day: int(sv.day, 1, 365, START.day), utc: num(sv.utc, 0, 23.99, START.utc), body: BODIES[sv.body] ? sv.body : START.body};
        if (isCity(sv.a) && isCity(sv.b) && sv.a !== sv.b) { st.a = sv.a; st.b = sv.b; }
        const seed0 = () => (Date.now() ^ (Math.random() * 1e9)) >>> 0; let rng = mulberry(seed0());
        const L = {i: int(obj(sv.L).i, 0, PLACES.length - 1, nextPlace(PLACES.length, [], rng)), found: int(obj(sv.L).found, 0, 99, 0), pin: null, msg: "", good: false};
        const Q = {i: int(obj(sv.Q).i, 0, PLACES.length - 1, nextPlace(PLACES.length, [], rng)), pin: null, result: null, recent: [], s: {streak: int(obj(sv.Q).streak, 0, 999, 0), best: int(obj(sv.Q).best, 0, 999, 0), total: int(obj(sv.Q).total, 0, 1e7, 0), n: int(obj(sv.Q).n, 0, 1e5, 0)}};
        const T = {bead: pt(sv.bead, null), solved: false, plane: 0}, body = {lat: 0, lon: 0}, logged = {high: !!sv.high, eq: !!sv.eq};
        const F = {seed: int(sv.fseed, 1, 4294967295, seed0() || 1), f: null, ans: 0, hour: 12, done: false};
        let spin = ctx.saved ? 0 : 7, vlon = 0, vlat = 0, grabbing = false, drag = null, geoCache = null, flash = 0, blink = 0, tip = "";
        const parts = fx.createParticles({z: 60}); stage.add(parts);
        const party = (x, y, color) => { parts.emit({x, y, count: 34, kind: "spark", speed: 260, spread: TAU, life: 1, size: 3.5, color, gravity: 300}); parts.emit({x, y, kind: "ring", size: 8, grow: 260, life: 0.6, color: "rgba(255,240,190,.9)"}); sound?.play("ding"); };

        // ── yol ──────────────────────────────────────────────────────────
        const A = () => city(st.a), B = () => city(st.b);
        const mid = (p, q) => geo(slerp(vec(p.lat, p.lon), vec(q.lat, q.lon), 0.5));
        function routeData() { const k = st.a + st.b; if (geoCache?.k !== k) geoCache = {k, great: greatPath(A(), B(), 90), rhumb: rhumbPath(A(), B(), 90), dg: haversine(A(), B()), dr: rhumb(A(), B()).d, course: rhumb(A(), B()).course}; return geoCache; }
        function setBead(p, quiet) { T.bead = {lat: clamp(p.lat, -85, 85), lon: wrap(p.lon)}; const s = slack(A(), T.bead, B()); if (!T.solved && s < 0.002) { T.solved = true; T.plane = 0; if (!quiet) { const q = D.place(T.bead.lat, T.bead.lon); party(q.x, q.y, "#ffd27a"); ctx.toast(`Sap tarımdır: ${C.km(routeData().dg)}. Qırmızı xətt böyük çevrədir.`, {kind: "ok"}); tip = "Yolu jurnala yazın, sonra başqa şəhər cütünü yoxlayın."; } } c.blat.set(T.bead.lat); c.blon.set(T.bead.lon); }
        function setRoute(a, b, turn = true) { st.a = a; st.b = b; T.solved = false; geoCache = null; const r = routeData(); T.bead = {...r.rhumb[45], lon: wrap(r.rhumb[45].lon)}; c.city.set(c.end.get() === "a" ? a : b); c.blat.set(T.bead.lat); c.blon.set(T.bead.lon); if (turn) look(mid(A(), B())); }
        function look(p, zoom) { spin = 0; vlon = vlat = 0; const to = {lat: clamp(p.lat, -85, 85), lon: st.lon + wrap(p.lon - st.lon)}; if (zoom) to.zoom = zoom; stage.tween(st, to, 0.8).then(syncView); }
        function logRoute() {
            const r = routeData(); if (!T.solved) return ctx.toast("Əvvəl muncuğu sürüşdürüb sapı tarım çəkin.", {kind: "warn"});
            row("Yol", `${A().name} – ${B().name}`, `böyük çevrə ${C.km(r.dg)}, loksodrom ${C.km(r.dr)}`, `fərq ${C.km(r.dr - r.dg)}`); sound?.play("clink");
            if (r.dr - r.dg >= 1000) { ctx.complete?.("thread"); ctx.toast("Fərq 1000 km-dən çoxdur: təyyarələr buna görə böyük çevrəyə yaxın uçur.", {kind: "ok"}); } else ctx.toast("Yazıldı. Fərq kiçikdir: hər ikisi şimalda olan, bir-birindən uzaq şəhərləri seçin.", {kind: "warn"});
        }

        // ── yastı xəritələr ──────────────────────────────────────────────
        const PANEL = [[16, 62], [608, 62], [16, 388], [608, 388]].map(([x, y]) => ({x, y, w: 576, h: 318})), FM = {merc: D.map("merc", 640, 104, 292), equi: D.map("equi", 52, 432, 472), moll: D.map("moll", 644, 432, 480)}, SG = {x: 200, y: 224, r: 138};
        const home = {}, bodyRing = id => (home[id] ??= (() => { const ring = shapeOf(id), at = centroid(ring), far = Math.max(...ring.map(v => Math.abs(geo(v).lat - at.lat))); return {ring, at, lim: 88 - far}; })());
        let ringKey = "", ringNow = null, infl = {};
        function shape() { const k = `${st.body}|${body.lat.toFixed(2)}|${body.lon.toFixed(2)}`; if (k !== ringKey) { const h = bodyRing(st.body); ringKey = k; ringNow = moveRing(h.ring, h.at, body); infl = Object.fromEntries(Object.keys(PROJ).map(id => [id, inflation(id, ringNow)])); } return ringNow; }
        function setBody(lat, lon) { const l = bodyRing(st.body).lim; body.lat = clamp(lat, -l, l); body.lon = wrap(lon); c.slat.set(body.lat); c.slon.set(body.lon); }
        function pickBody(id) { st.body = id; const h = bodyRing(id).at; setBody(h.lat, h.lon); look({lat: clamp(h.lat, -50, 50), lon: h.lon}); }
        function logBody() {
            shape(); row("Xəritə", `${BODIES[st.body]}, enlik ${fmt(body.lat, 0)}°`, `Merkator ×${fmt(infl.merc, 2)}, düzbucaqlı ×${fmt(infl.equi, 2)}`, `Molveyde ×${fmt(infl.moll, 2)}`); chM.add("pts", Math.abs(body.lat), infl.merc, 40); sound?.play("clink");
            if (st.body === "greenland") { if (Math.abs(body.lat - bodyRing("greenland").at.lat) < 3) logged.high = true; if (Math.abs(body.lat) < 4) logged.eq = true; }
            if (logged.high && logged.eq) { ctx.complete?.("mercator"); ctx.toast("Qrenlandiya öz yerində təxminən 16 dəfə şişir, ekvatorda isə həqiqi ölçüsünə qayıdır.", {kind: "ok"}); } else if (st.body === "greenland") ctx.toast(logged.high ? "İndi onu ekvatora sürüşdürüb yenidən yazın." : "İndi onu öz yerinə, 73° şimal enliyinə qaytarıb yazın.", {kind: "ok"});
        }
        let tis = null; const tisRings = () => (tis ??= [-60, -30, 0, 30, 60].flatMap(lat => Array.from({length: 12}, (_, i) => capRing({lat, lon: -165 + i * 30}, 6 * Math.PI / 180, 28))));

        // ── vaxt ─────────────────────────────────────────────────────────
        const sunNow = () => sun(st.day, st.utc), light = id => dayLength(city(id).lat, sunNow().lat);
        function newFlight(prev) { F.f = makeFlight(CITIES, mulberry(F.seed), prev); F.ans = 0; F.hour = Math.floor(F.f.dep); F.done = false; }
        function logDay() { const b = light("baku"), m = light("murmansk"), hm = h => (h >= 24 ? "24 saat" : `${Math.floor(h)} saat ${String(Math.floor(h % 1 * 60)).padStart(2, "0")} dəq`); row("Gün", dateText(st.day), `Bakı ${hm(b)}`, m === 0 ? "Murmansk: qütb gecəsi" : m === 24 ? "Murmansk: qütb günü" : `Murmansk ${hm(m)}`); sound?.play("clink"); if (m === 0) { ctx.complete?.("polar"); ctx.toast(`${dateText(st.day)}: Murmanskda günəş çıxmır, Bakıda gün ${hm(b)} çəkir.`, {kind: "ok"}); } else ctx.toast("Murmanskda günəş hələ çıxır. Şimalın qışına, dekabra yaxınlaşın.", {kind: "warn"}); }
        function checkFlight() {
            if (F.done) { F.seed = Math.floor(rng() * 4e9) + 1; newFlight(F.f); sound?.play("tick"); return ctx.changed(); }
            const f = F.f, a = city(f.a), b = city(f.b), r = arrival(f, a, b), ok = r.shift === F.ans && Math.abs(r.h - F.hour) < 0.26;
            if (!ok) { sound?.play("error"); ctx.toast(r.shift !== F.ans && Math.abs(r.h - F.hour) < 0.26 ? "Saat düzgündür, tarix isə yox. Tarixi UTC ilə yoxlayın." : `Addımlar: gediş vaxtını UTC-yə çevirin (${a.tz >= 0 ? "−" : "+"}${Math.abs(a.tz)} saat), ${f.dur} saat əlavə edin, sonra təyinatın fərqini (${b.tz >= 0 ? "+" : "−"}${Math.abs(b.tz)} saat) tətbiq edin.`, {kind: "warn"}); return; }
            F.done = true; party(CARD.x + CARD.w / 2, 620, "#8fd6a8"); row("Uçuş", `${a.name} → ${b.name}`, `gediş ${dateText(f.day)}, ${clockText(f.dep)}`, `eniş ${dateText(f.day + r.shift)}, ${clockText(r.h)}`); if (crossesDateLine(a, b)) ctx.complete?.("dateline");
            const gain = r.shift < 0 || (r.shift === 0 && r.h < f.dep); ctx.toast(gain ? "Doğrudur! Təqvimə görə yola çıxdığınız andan əvvəl endiniz." : "Doğrudur! Tarix xəttini qərbə keçəndə bir təqvim günü irəli gedirsiniz.", {kind: "ok"}); look(mid(a, b));
        }

        // ── klik: məktub və tapmaca ──────────────────────────────────────
        function drop(p) {
            if (st.mode === "letter") { if (L.good) return; L.pin = p; sound?.play("drop"); const t = PLACES[L.i], d = haversine(p, t); if (d <= LETTER_KM) { L.good = true; L.found++; L.msg = `Tapdınız: ${t.name}. ${t.fact}.`; const q = D.place(p.lat, p.lon); party(q.x, q.y, "#ffd27a"); row("Koordinat", t.name, `xəta ${C.km(d)}`, "tapıldı"); if (L.found >= LETTERS) ctx.complete?.("letter"); } else { const dl = t.lat - p.lat, dn = wrap(t.lon - p.lon), h = [Math.abs(dl) > 2 ? (dl > 0 ? "şimalda" : "cənubda") : "", Math.abs(dn) > 2 ? (dn > 0 ? "şərqdə" : "qərbdə") : ""].filter(Boolean); L.msg = `Xəta ${C.km(d)}. Yer daha ${h.join(" və daha ")}dir.`; } ctx.changed(); }
            if (st.mode === "quiz" && !Q.result) { Q.pin = p; sound?.play("drop"); }
        }
        function submit() {
            if (!Q.pin || Q.result) return ctx.toast("Əvvəl qlobusda nöqtə seçin.", {kind: "warn"}); const t = PLACES[Q.i], d = haversine(Q.pin, t), r = quizStep(Q.s, d); Q.s = {streak: r.streak, best: r.best, total: r.total, n: r.n}; Q.result = {d, ok: r.ok, pts: quizScore(d)}; row("Tap görüm", t.name, `xəta ${C.km(d)}`, `+${quizScore(d)} xal`);
            if (r.ok) party(CARD.x + 52 + (Math.min(r.streak, QUIZ.need) - 1) * 78, 296, "#ffb45a"); else sound?.play("thud"); look(mid(Q.pin, t)); if (r.streak >= QUIZ.need) { ctx.complete?.("streak"); ctx.toast(`Ardıcıl ${r.streak} dəqiq cavab! Dünyanı yaxşı tanıyırsınız.`, {kind: "ok"}); } c.ask.el.textContent = `${t.name}: xəta ${C.km(d)}.`; ctx.changed();
        }
        function nextQuiz() { if (!Q.result) return ctx.toast("Əvvəl qlobusda nöqtə seçib cavabı təsdiqləyin.", {kind: "warn"}); Q.recent.push(Q.i); if (Q.recent.length > 20) Q.recent.shift(); Q.i = nextPlace(PLACES.length, Q.recent, rng); Q.pin = Q.result = null; if (st.zoom > 1) stage.tween(st, {zoom: 1}, 0.5).then(syncView); ask(); sound?.play("tick"); ctx.changed(); }
        const ask = () => { c.ask.el.textContent = `Bu yer haradadır: ${PLACES[Q.i].name}?`; };
        function nextLetter() { L.i = nextPlace(PLACES.length, [L.i], rng); L.pin = null; L.good = false; L.msg = ""; sound?.play("tick"); ctx.changed(); }

        // ── səhnə ────────────────────────────────────────────────────────
        const zoomTo = k => { st.zoom = clamp(st.zoom * k, 1, 4); syncView(); };
        const syncView = () => { st.lon = wrap(st.lon); c.vlat.set(st.lat); c.vlon.set(st.lon); c.zoom.set(st.zoom); };
        stage.on("update", (dt, real) => {
            flash += real; if (st.mode === "time" && st.run && dt) { st.utc += dt * 0.6; if (st.utc >= 24) { st.utc -= 24; st.day = st.day % 365 + 1; } blink += real; if (blink > 0.25) { blink = 0; c.utc.set(st.utc); c.day.set(st.day); } }
            if (dt && !grabbing && !drag) { st.lon = wrap(st.lon + (vlon + (st.mode === "letter" && !L.pin ? spin : 0)) * dt); st.lat = clamp(st.lat + vlat * dt, -85, 85); const k = Math.exp(-3 * dt); vlon *= k; vlat *= k; }
            if (T.solved && dt) T.plane = (T.plane + dt * 0.16) % 1.25;
        });
        function plane(g, path, k, color) { if (k >= 1) k = 1; const i = Math.min(path.length - 2, Math.floor(k * (path.length - 1))), f = k * (path.length - 1) - i, p = path[i], q = path[i + 1], m = geo(slerp(vec(p.lat, p.lon), vec(q.lat, q.lon), f)), a = D.place(m.lat, m.lon), b = D.place(q.lat, q.lon), a0 = D.place(p.lat, p.lon); if (!a.on) return; g.save(); g.translate(a.x, a.y); g.rotate(Math.atan2(b.y - a0.y, b.x - a0.x)); g.fillStyle = color; g.strokeStyle = "#fff"; g.lineWidth = 1.6; g.beginPath(); for (const [x, y] of [[15, 0], [9, -3], [3, -3], [-5, -14], [-9, -14], [-5, -3], [-11, -3], [-15, -7], [-17, -7], [-15, 0], [-17, 7], [-15, 7], [-11, 3], [-5, 3], [-9, 14], [-5, 14], [3, 3], [9, 3]]) g.lineTo(x, y); g.closePath(); g.stroke(); g.fill(); g.restore(); }
        const pinHit = (p, q) => q.on && (Math.hypot(p.x - q.x - 4, p.y - q.y + 24) < 22 || Math.hypot(p.x - q.x, p.y - q.y) < 18);
        function insideRoute(g) {
            const r = routeData(); D.track(g, r.rhumb, BLUE, 2.6, [9, 6]); if (T.solved) D.track(g, r.great, RED, 3.6);
            if (!T.solved) D.track(g, [...greatPath(A(), T.bead, 40), ...greatPath(T.bead, B(), 40)], "#d9822b", 3); if (T.solved) { plane(g, r.rhumb, T.plane * r.dg / r.dr, BLUE); plane(g, r.great, T.plane, RED); }
        }
        function overRoute(g) {
            for (const [k, q] of [["a", A()], ["b", B()]]) { const s = drag?.k === k ? drag.p : q, n = drag?.k === k ? nearest(drag.p).name : q.name; D.pin(g, D.place(s.lat, s.lon), k === "a" ? "#2f6f8f" : "#7a4a9a", n); }
            if (T.solved) return; const b = D.place(T.bead.lat, T.bead.lon); if (!b.on) return; g.strokeStyle = `rgba(255,248,220,${0.5 + 0.4 * Math.sin(flash * 4)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(b.x, b.y, 20, 0, TAU); g.stroke(); const q = g.createRadialGradient(b.x - 4, b.y - 5, 1, b.x, b.y, 13); q.addColorStop(0, "#fff3d0"); q.addColorStop(0.4, "#e8912d"); q.addColorStop(1, "#8f4508"); g.fillStyle = q; g.beginPath(); g.arc(b.x, b.y, 12, 0, TAU); g.fill();
        }
        const nearest = p => CITIES.reduce((m, q) => (haversine(p, q) < haversine(p, m) ? q : m)), nameTag = (g, s, x, y) => draw.tag(g, s, x, y, {bg: "rgba(247,240,224,.94)", color: INK, size: 13});
        function tabs(g) { MODES.forEach(([id, name], i) => { const x = 16 + i * 234.5, on = st.mode === id; g.fillStyle = on ? "#f5ead2" : "rgba(255,255,255,.09)"; draw.roundRect(g, x, 12, 230, 40, 10); g.fill(); g.strokeStyle = on ? "#c99a4a" : "rgba(255,255,255,.18)"; g.lineWidth = on ? 2 : 1; g.stroke(); D.T(g, name, x + 115, 38, 16, on ? INK : "#e9e2cf", "center", 700); hot.push({x, y: 12, w: 230, h: 40, fn: () => setMode(id)}); }); }
        function mapsView(g) {
            const ring = shape(), h = bodyRing(st.body), t = Object.fromEntries(Object.keys(PROJ).map(id => [id, tissot(id, body.lat, 0)]));
            PANEL.forEach(p => D.paper(g, p.x, p.y, p.w, p.h)); D.T(g, "Qlobus: həqiqət", 364, 100, 18, INK, "left", 750); D.wrapText(g, `${BODIES[st.body]} fiqurunu tutub istənilən xəritədə sürüşdürün. Kürədə ölçüsü heç vaxt dəyişmir.`, 364, 126, 212, 14, MUTED, 20);
            D.T(g, "Mərkəzin enliyi", 364, 246, 14, MUTED); D.T(g, Math.abs(body.lat) < 0.5 ? "ekvator" : `${fmt(Math.abs(body.lat), 0)}° ${body.lat >= 0 ? "şimal" : "cənub"}`, 364, 276, 24, INK, "left", 750); C.button(g, "Yerinə qaytar", 364, 296, 102, 38, () => { setBody(h.at.lat, h.at.lon); ctx.changed(); }, {size: 13}); C.button(g, "Jurnala yaz", 474, 296, 104, 38, logBody, {primary: true, size: 14});
            D.globe(g, {...SG, lat: st.lat, lon: st.lon, inside: q => { if (st.tissot) for (const k of tisRings()) D.area(q, k, "rgba(194,59,43,.2)", "rgba(170,40,30,.75)", 1); D.area(q, h.ring, null, "rgba(30,30,40,.8)", 1.2); D.area(q, ring, "rgba(255,190,40,.72)", "#7a3d00", 2); }});
            for (const [id, m] of Object.entries(FM)) {
                D.drawMap(g, m); if (st.tissot) g.drawImage(tisLayer(m), m.x, m.y, m.w, m.h); D.mapArea(g, m, h.ring, null, "rgba(30,30,40,.8)", 1.1); D.mapArea(g, m, ring, "rgba(255,190,40,.72)", "#7a3d00", 1.8);
                const p = PROJ[id], good = infl[id] < 1.05, col = good ? GREEN : infl[id] > 3 ? RED : "#a4550c";
                if (id === "merc") { D.T(g, p.name, 960, 100, 18, INK, "left", 750); D.T(g, p.keeps, 960, 124, 14, MUTED); D.T(g, "Fiqurun sahəsi", 960, 166, 14, MUTED); D.T(g, `×${fmt(infl[id], 2)}`, 960, 204, 34, col, "left", 780); D.T(g, "Bucaq təhrifi", 960, 246, 14, MUTED); D.T(g, `${fmt(t[id].omega, 0)}°`, 960, 276, 24, t[id].omega < 1 ? GREEN : RED, "left", 750); D.T(g, "Xəritə ±82°-də kəsilib", 960, 330, 13, MUTED); }
                else { const x = id === "equi" ? 40 : 632; D.T(g, p.name, x, 418, 17, INK, "left", 750); D.T(g, p.keeps, x + 528, 418, 14, MUTED, "right"); D.T(g, `Fiqurun sahəsi ×${fmt(infl[id], 2)}`, x, 695, 17, col, "left", 750); D.T(g, `bucaq təhrifi ${fmt(t[id].omega, 0)}°`, x + 528, 695, 15, t[id].omega < 1 ? GREEN : MUTED, "right", 700); }
            }
        }
        const layers = {}; function tisLayer(m) { if (layers[m.id]) return layers[m.id]; const l = layers[m.id] = document.createElement("canvas"); l.width = m.w * 2; l.height = m.h * 2; const q = l.getContext("2d"); q.scale(2, 2); q.translate(-m.x, -m.y); for (const k of tisRings()) D.mapArea(q, m, k, "rgba(194,59,43,.2)", "rgba(170,40,30,.75)", 1); return l; }
        const mapR = D.map("merc", CARD.x + 20, 136, 376), mapT = D.map("equi", CARD.x + 20, 112, 376);
        stage.on("background", g => {
            hot.length = 0; const m = st.mode; g.drawImage(D.room(stage.W, stage.H, m !== "maps"), 0, 0, stage.W, stage.H); tabs(g); if (m === "maps") return mapsView(g);
            const s = m === "time" ? sunNow() : null;
            D.globe(g, {...GLOBE, lat: st.lat, lon: st.lon, zoom: st.zoom, sun: s, inside: m === "route" ? insideRoute : m === "quiz" && Q.result ? q => D.track(q, greatPath(Q.pin, PLACES[Q.i], 40), Q.result.ok ? GREEN : RED, 3, [8, 5]) : m === "time" ? q => { for (const k of CITIES) { const p = D.place(k.lat, k.lon); if (!p.on) continue; const dark = sunAltitude(k, s) < -3; q.fillStyle = dark ? "#ffd766" : "#4a3420"; q.beginPath(); q.arc(p.x, p.y, dark ? 3.6 : 3, 0, TAU); q.fill(); if (dark) { q.fillStyle = "rgba(255,205,90,.28)"; q.beginPath(); q.arc(p.x, p.y, 9, 0, TAU); q.fill(); } } const z = D.place(s.lat, s.lon); if (z.on) { q.fillStyle = "#ffcf3f"; q.strokeStyle = "#9a6a00"; q.lineWidth = 1.5; q.beginPath(); q.arc(z.x, z.y, 9, 0, TAU); q.fill(); q.stroke(); } } : null});
            const avoid = []; if (m === "route") for (const k of [A(), B()]) { const p = D.place(k.lat, k.lon); if (p.on) avoid.push({x: p.x - 60, y: p.y - 62, w: 124, h: 66}); }
            D.labels(g, {names: st.names && m !== "quiz" && m !== "time", lat: st.lat, lon: st.lon, avoid});
            if (m === "letter" || m === "quiz") { const {x, y} = GLOBE; g.strokeStyle = "rgba(30,24,20,.55)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - 10, y); g.lineTo(x + 10, y); g.moveTo(x, y - 10); g.lineTo(x, y + 10); g.stroke(); }
            if (m === "route") overRoute(g);
            if (m === "time") for (const id of new Set(["baku", "murmansk", F.f.a, F.f.b])) { const k = city(id), p = D.place(k.lat, k.lon); if (p.on && p.z > 0.2) nameTag(g, `${k.name} ${clockText(localTime(st.day, st.utc, k.tz).h)}`, p.x, p.y - 20); }
            if (m === "letter" && L.pin) D.pin(g, D.place(L.pin.lat, L.pin.lon), L.good ? GREEN : RED, L.good ? PLACES[L.i].name : "");
            if (m === "quiz" && Q.pin) { D.pin(g, D.place(Q.pin.lat, Q.pin.lon), RED, ""); if (Q.result) D.pin(g, D.place(PLACES[Q.i].lat, PLACES[Q.i].lon), GREEN, PLACES[Q.i].name); }
            if (tip) draw.tag(g, tip, GLOBE.x, 80, {bg: "rgba(250,243,224,.94)", color: INK, size: 15}); C.button(g, "+", 24, 588, 42, 42, () => zoomTo(1.35), {size: 24}); C.button(g, "−", 74, 588, 42, 42, () => zoomTo(1 / 1.35), {size: 24});
            if (m === "letter") C.letter(g, {target: PLACES[L.i], pin: L.pin, found: Math.min(L.found, LETTERS), msg: L.msg, good: L.good, next: nextLetter});
            if (m === "route") { const r = routeData(); C.route(g, {a: A(), b: B(), map: mapR, ...r, solved: T.solved, len: T.solved ? r.dg : threadLength(A(), T.bead, B()), slack: slack(A(), T.bead, B()), thread: T.solved ? r.great : [...greatPath(A(), T.bead, 30), ...greatPath(T.bead, B(), 30)], log: logRoute}); }
            if (m === "time") { const a = city(F.f.a), b = city(F.f.b); C.time(g, {day: st.day, utc: st.utc, sun: s, map: mapT, clocks: [city("baku"), city("london"), a, b], alt: k => sunAltitude(k, s), flight: {...F.f, from: a, to: b, ans: F.ans, hour: F.hour, done: F.done}, shift: d => setAns(clamp(F.ans + d, -2, 2), F.hour), hour: d => setAns(F.ans, (F.hour + d + 24) % 24), check: checkFlight}); }
            if (m === "quiz") C.quiz(g, {place: PLACES[Q.i], q: Q.s, pin: Q.pin, result: Q.result, submit, next: nextQuiz});
        });
        function setAns(d, h) { if (F.done) return; F.ans = d; F.hour = h; c.adate.set(d); c.ahour.set(h); sound?.play("tick"); }

        // ── jestlər ──────────────────────────────────────────────────────
        const add = q => stage.add({draw() {}, ...q}), inHot = p => hot.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h), ball = () => (st.mode === "maps" ? SG : GLOBE), scale = () => (st.mode === "maps" ? SG.r : GLOBE.r * st.zoom);
        const under = p => unproject(basis(st.lat, st.lon), (p.x - ball().x) / scale(), (ball().y - p.y) / scale()), onBall = p => Math.hypot(p.x - ball().x, p.y - ball().y) < ball().r;
        add({z: 40, cursor: "pointer", hit: p => !!inHot(p), onPointerDown(p) { const b = inHot(p); return {move() {}, up(q) { if (inHot(q)?.fn && Math.hypot(q.x - p.x, q.y - p.y) < 40) b.fn(); }}; }});
        add({z: 30, cursor: "grab", hit: p => st.mode === "route" && !T.solved && T.bead && (q => q.on && Math.hypot(p.x - q.x, p.y - q.y) < 24)(D.place(T.bead.lat, T.bead.lon)), onPointerDown() { spin = 0; drag = {k: "bead"}; tip = "Göstərici dolana qədər muncuğu sürüşdürün."; return {move(p) { const q = under(p); if (q && !T.solved) setBead(q); }, up() { drag = null; ctx.changed(); }}; }});
        for (const k of ["a", "b"]) add({z: 25, cursor: "grab", hit: p => st.mode === "route" && pinHit(p, D.place(city(st[k]).lat, city(st[k]).lon)), onPointerDown(p0) { drag = {k, p: city(st[k])}; let moved = false; return {move(p) { if (Math.hypot(p.x - p0.x, p.y - p0.y) > 6) moved = true; const q = under(p); if (q && moved) drag.p = q; }, up() { const n = nearest(drag.p), other = k === "a" ? st.b : st.a; drag = null; if (moved && n.id !== other && n.id !== st[k]) { sound?.play("drop"); setRoute(k === "a" ? n.id : st.a, k === "b" ? n.id : st.b); ctx.changed(); } }}; }});
        add({z: 22, cursor: "ew-resize", hit: p => st.mode === "time" && p.x > mapT.x && p.x < mapT.x + mapT.w && p.y > mapT.y && p.y < mapT.y + mapT.h, onPointerDown(p0) { const set = p => { st.utc = clamp(12 - mapT.geo(p.x, p.y).lon / 15, 0, 23.98); c.utc.set(st.utc); }; st.run = false; c.run.set(false); set(p0); return {move: set, up() { ctx.changed(); }}; }});
        const mapAt = p => Object.values(FM).find(m => p.x > m.x && p.x < m.x + m.w && p.y > m.y && p.y < m.y + m.h), onShape = p => { if (st.mode !== "maps") return null; const m = mapAt(p), q = m ? m.geo(p.x, p.y) : onBall(p) ? under(p) : null; return q && haversine(q, body) < Math.max(st.body === "madagascar" ? 1500 : 900, (88 - bodyRing(st.body).lim) * 100) ? {m, q} : null; };
        add({z: 21, cursor: "grab", hit: p => !!onShape(p), onPointerDown(p0) { const {m, q} = onShape(p0), dl = body.lat - q.lat, dn = wrap(body.lon - q.lon); spin = 0; return {move(p) { const r = m ? m.geo(p.x, p.y) : under(p); if (r) setBody(r.lat + dl, r.lon + dn); }, up() { sound?.play("drop"); ctx.changed(); }}; }});
        add({z: 10, cursor: "grab", hit: onBall, onPointerDown(p0) {
            let last = p0, moved = false; grabbing = true; vlon = vlat = 0; let t0 = performance.now();
            return {move(p) { if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) < 6) return; moved = true; spin = 0; if (st.mode === "letter") tip = ""; const k = 57.3 / scale(), now = performance.now(), dt = Math.max(0.008, (now - t0) / 1000), dx = -(p.x - last.x) * k / Math.max(0.35, Math.cos(st.lat / 57.3)), dy = (p.y - last.y) * k; st.lon = wrap(st.lon + dx); st.lat = clamp(st.lat + dy, -85, 85); vlon = clamp(vlon * 0.6 + dx / dt * 0.4, -160, 160); vlat = clamp(vlat * 0.6 + dy / dt * 0.4, -90, 90); last = p; t0 = now; }, up(p) { grabbing = false; if (performance.now() - t0 > 90) vlon = vlat = 0; if (!moved) { const q = under(p); if (q) drop(q); } syncView(); ctx.changed(); }};
        }});

        // ── panel ────────────────────────────────────────────────────────
        const c = {}, end = {onChange: () => ctx.changed()}, deg = v => `${fmt(v, 1)}°`, secs = {}, sec = (id, title, modes) => { const s = ctx.side.section(title); secs[id] = {host: s.host, modes}; return s; };
        const read = ctx.side.section("Ölçmələr").readouts([{id: "k1", label: "Enlik", color: RED}, {id: "k2", label: "Uzunluq", color: BLUE}, {id: "k3", label: "Əsas nəticə", wide: true, color: GREEN}, {id: "k4", label: "Əlavə", wide: true}]);
        ctx.side.section("Bölmə").chips({options: MODES.map(([value, label]) => ({value, label})), value: st.mode, onChange: v => setMode(v)}); const modeChips = ctx.side.host.querySelectorAll?.(".lab-chips") || [], modeGroup = modeChips[modeChips.length - 1];
        const v = sec("view", "Baxış", ["letter", "route", "maps", "time", "quiz"]);
        c.vlat = v.slider({label: "Mərkəzin enliyi", min: -85, max: 85, step: 0.5, value: st.lat, format: deg, onInput: x => { spin = 0; st.lat = x; }, ...end}); c.vlon = v.slider({label: "Mərkəzin uzunluğu", min: -180, max: 180, step: 0.5, value: st.lon, format: deg, onInput: x => { spin = 0; st.lon = x; }, ...end}); c.zoom = v.slider({label: "Böyütmə", min: 1, max: 4, step: 0.05, value: st.zoom, format: x => `×${fmt(x, 1)}`, onInput: x => { st.zoom = x; }, ...end});
        c.names = v.toggle({label: "Qitə və okean adları", value: st.names, onChange: x => { st.names = x; ctx.changed(); }});
        const pi = sec("pin", "Sancaq", ["letter", "quiz"]); c.ask = pi.note(""); pi.button({label: "Mərkəzə sancaq qoy", onClick: () => { spin = 0; drop({lat: st.lat, lon: st.lon}); }}); c.sub = pi.button({label: "Cavabı təsdiqlə", kind: "primary", onClick: submit}); c.next = pi.button({label: "Növbəti", onClick: () => (st.mode === "quiz" ? nextQuiz() : nextLetter())});
        const ro = sec("route", "Yol", ["route"]); c.end = ro.chips({label: "Dəyişilən nöqtə", options: [{value: "a", label: "Başlanğıc"}, {value: "b", label: "Son"}], value: "b", onChange: x => c.city.set(x === "a" ? st.a : st.b)});
        c.city = ro.chips({label: "Şəhər", options: CITIES.map(k => ({value: k.id, label: k.name})), value: st.b, onChange: id => { const e = c.end.get(); if (id === (e === "a" ? st.b : st.a)) { c.city.set(st[e]); return ctx.toast("Bu şəhər artıq yolun o biri ucundadır.", {kind: "warn"}); } setRoute(e === "a" ? id : st.a, e === "b" ? id : st.b); ctx.changed(); }});
        c.blat = ro.slider({label: "Muncuğun enliyi", min: -85, max: 85, step: 0.2, value: 0, format: deg, onInput: x => { if (!T.solved) setBead({...T.bead, lat: x}); }, ...end}); c.blon = ro.slider({label: "Muncuğun uzunluğu", min: -180, max: 180, step: 0.2, value: 0, format: deg, onInput: x => { if (!T.solved) setBead({...T.bead, lon: x}); }, ...end}); ro.button({label: "Yolu jurnala yaz", kind: "primary", onClick: logRoute});
        const ma = sec("maps", "Fiqur", ["maps"]); c.body = ma.chips({label: "Hansını sürüşdürək?", options: Object.entries(BODIES).map(([value, label]) => ({value, label})), value: st.body, onChange: id => { pickBody(id); ctx.changed(); }}); c.slat = ma.slider({label: "Fiqurun enliyi", min: -74, max: 74, step: 0.5, value: 0, format: deg, onInput: x => setBody(x, body.lon), ...end}); c.slon = ma.slider({label: "Fiqurun uzunluğu", min: -180, max: 180, step: 0.5, value: 0, format: deg, onInput: x => setBody(body.lat, x), ...end}); c.tis = ma.toggle({label: "Tisso dairələri", value: st.tissot, onChange: x => { st.tissot = x; ctx.changed(); }}); ma.button({label: "Ölçməni jurnala yaz", kind: "primary", onClick: logBody});
        const ti = sec("time", "Tarix və saat", ["time"]); c.day = ti.slider({label: "Tarix", min: 1, max: 365, step: 1, value: st.day, format: dateText, onInput: x => { st.day = x; }, ...end}); c.utc = ti.slider({label: "Saat (UTC)", min: 0, max: 23.95, step: 0.05, value: st.utc, format: clockText, onInput: x => { st.utc = x; st.run = false; c.run.set(false); }, ...end}); c.run = ti.toggle({label: "Yer fırlansın", value: st.run, onChange: x => { st.run = x; ctx.changed(); }}); ti.button({label: "Gün uzunluğunu yaz", kind: "primary", onClick: logDay});
        const fl = sec("flight", "Uçuşun cavabı", ["time"]); c.adate = fl.chips({label: "Eniş tarixi", options: [[-1, "bir gün əvvəl"], [0, "həmin gün"], [1, "bir gün sonra"], [2, "iki gün sonra"]].map(([value, label]) => ({value, label})), value: 0, onChange: x => setAns(x, F.hour)}); c.ahour = fl.slider({label: "Eniş saatı", min: 0, max: 23, step: 1, value: 12, format: clockText, onInput: x => setAns(F.ans, x)}); fl.button({label: "Uçuşu yoxla", onClick: checkFlight});
        ctx.side.section("Necə işləyir").note("Yer radiusu 6371 km olan kürə sayılır. Ən qısa yol haversinus düsturu ilə, loksodrom isə sabit azimutla hesablanır. Qırmızı Tisso dairələri kürədə eyni ölçüdədir: xəritədəki forması təhrifi göstərir. Gün uzunluğuna işığın atmosferdə sınması daxildir (−0,833°). Quru konturları əllə çəkilib və sadələşdirilib, dövlət sərhədləri göstərilmir, tarix xətti də sadədir. Saatlar standart qurşaq vaxtıdır, yay vaxtı nəzərə alınmayıb.");
        const chD = ctx.bottom.chart({title: "İl boyu günün uzunluğu: Bakı (narıncı), Murmansk (göy)", x: {label: "ilin günü", min: 1, max: 365}, y: {label: "saat", min: 0, max: 24}, series: [{id: "b", color: "#d9822b"}, {id: "m", color: BLUE}]}); for (const [k, id] of [["b", "baku"], ["m", "murmansk"]]) chD.set(k, Array.from({length: 122}, (_, i) => [1 + i * 3, dayLength(city(id).lat, sun(1 + i * 3, 12).lat)]));
        const chM = ctx.bottom.chart({title: "Merkator xəritəsində sahənin böyüməsi: xətt 1/cos²φ, nöqtələr ölçmələriniz", x: {label: "enlik φ, °", min: 0, max: 80}, y: {label: "dəfə", min: 0, max: 20}, series: [{id: "line", color: "#94a3b8"}, {id: "pts", color: RED, type: "dots"}]}); chM.set("line", Array.from({length: 78}, (_, i) => [i, 1 / Math.cos(i / 57.2958) ** 2])); chM.set("pts", (Array.isArray(sv.pts) ? sv.pts : []).filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).slice(-40));
        const table = ctx.bottom.table({columns: ["#", "Bölmə", "Nə", "Ölçmə", "Nəticə"]}); table.load((Array.isArray(sv.rows) ? sv.rows : []).filter(r => Array.isArray(r) && r.length === 5)); function row(...cells) { const n = table.rows().length ? (parseInt(table.rows().at(-1)[0], 10) || 0) + 1 : 1; table.add([n, ...cells]); ctx.changed(); }
        const HINT = {letter: "Qlobusu tutub fırladın və axtarılan nöqtəyə klikləyin", route: "Narıncı muncuğu sürüşdürüb sapı tarım çəkin", maps: "", time: "Tarixi dəyişin: kölgə Murmanskı necə örtür?", quiz: ""};
        function setMode(id, quiet) { if (st.mode !== id && !quiet) sound?.play("whoosh", {volume: 0.4}); st.mode = id; modeGroup?.querySelectorAll("button").forEach((b, i) => { b.setAttribute("aria-checked", String(MODES[i][0] === id)); b.tabIndex = MODES[i][0] === id ? 0 : -1; }); for (const s of Object.values(secs)) s.host.hidden = !s.modes.includes(id); c.sub.el.hidden = id !== "quiz"; c.ask.el.hidden = id !== "quiz"; c.zoom.el.hidden = c.names.el.hidden = id === "maps"; tip = HINT[id]; if (!quiet) { if (id === "route") look(mid(A(), B()), 1); if (id === "maps") look({lat: 35, lon: body.lon}); if (id === "time") look({lat: 40, lon: 45}, 1); ctx.changed(); } }
        let guide = 0; stage.on("overlay", () => {
            const m = st.mode, r = m === "route" ? routeData() : null, p = m === "route" ? T.bead : m === "maps" ? body : m === "quiz" ? Q.pin : m === "time" ? sunNow() : L.pin; read.set("k1", p ? deg(p.lat) : "—"); read.set("k2", p ? deg(wrap(p.lon)) : "—");
            read.set("k3", m === "route" ? `Sap ${C.km(T.solved ? r.dg : threadLength(A(), T.bead, B()))}` : m === "maps" ? (shape(), `Merkatorda sahə ×${fmt(infl.merc, 2)}`) : m === "time" ? `Bakıda gün ${fmt(light("baku"), 1)} saat` : m === "quiz" ? `${Q.s.total} xal, seriya ${Q.s.streak}` : `Tapılıb: ${Math.min(L.found, LETTERS)} / ${LETTERS}`);
            read.set("k4", m === "route" ? `Azimut: loksodrom ${fmt(r.course, 0)}°, böyük çevrə ${T.solved ? `${fmt(bearing(A(), B()), 0)}° → ${fmt(finalBearing(A(), B()), 0)}°` : "?"}` : m === "maps" ? `Molveydedə ×${fmt(infl.moll, 2)}` : m === "time" ? `Murmanskda gün ${fmt(light("murmansk"), 1)} saat` : m === "quiz" ? `Cavab: ${Q.s.n}` : L.pin ? C.zone(L.pin.lon) + " qurşağı" : "Sancaq qoyulmayıb"); if (guide !== st.day) { guide = st.day; chD.guides([{x: guide, color: RED}]); }
        });
        // ── başlanğıc ────────────────────────────────────────────────────
        newFlight(); c.ahour.set(F.hour); { const b = pt(sv.bead, null), s = obj(sv.body2); const h = bodyRing(st.body).at; setBody(num(s.lat, -84, 84, h.lat), num(s.lon, -180, 180, h.lon)); setRoute(st.a, st.b, false); if (b) setBead(b, true); }
        ask(); setMode(st.mode, true);
        return {
            save: () => ({mode: st.mode, lat: st.lat, lon: st.lon, zoom: st.zoom, names: st.names, tissot: st.tissot, run: st.run, day: st.day, utc: st.utc, a: st.a, b: st.b, body: st.body, body2: {...body}, bead: T.bead, high: logged.high, eq: logged.eq, L: {i: L.i, found: L.found}, Q: {i: Q.i, ...Q.s}, fseed: F.seed, pts: chM.data().pts, rows: table.rows().slice(-50)}),
            reset() { Object.assign(st, START); Object.assign(L, {i: nextPlace(PLACES.length, [], rng), found: 0, pin: null, msg: "", good: false}); Object.assign(Q, {i: nextPlace(PLACES.length, [], rng), pin: null, result: null, recent: [], s: {streak: 0, best: 0, total: 0, n: 0}}); logged.high = logged.eq = false; spin = 7; vlon = vlat = 0; F.seed = seed0() || 1; newFlight(); c.adate.set(0); c.ahour.set(F.hour); c.end.set("b"); setRoute(st.a, st.b, false); const h = bodyRing(st.body).at; setBody(h.lat, h.lon); c.body.set(st.body); c.names.set(true); c.tis.set(true); c.run.set(true); c.day.set(st.day); c.utc.set(st.utc); syncView(); table.clear(); chM.clear("pts"); ask(); setMode("letter", true); },
            destroy() { D.clear(); for (const k of Object.keys(layers)) delete layers[k]; },
        };
    },
};
