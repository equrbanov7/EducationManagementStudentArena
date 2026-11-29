// Yer və kosmos · Fəsillər və Günəş hündürlüyü (three.js). Solda: Günəş mərkəzdə, Yer Kepler orbitində (miqyassız,
// kompakt), oxu 23,44° meylli və fəzada sabit istiqamətdədir. Yeri orbit boyunca sürükləyin (tarix), Yerdəki sancağı
// sürükləyin (enlik/uzunluq → yerli vaxt), ox meylini 0–45° dəyişin. Sağda: seçilmiş enlikdə yerli üfüq günbəzi —
// Günəşin bu günkü yolu, qnomon və kölgəsi (Günəşi yol boyu, qnomonun ucunu yuxarı-aşağı sürükləmək olar).
// Model: seasons_sun.js (Kepler orbiti, sin δ = sin ε·sin λ, h = 90° − |φ − δ|, cos H₀ = (sin(−0,833°) − sinφ sinδ)/(cosφ cosδ),
// Q = (S₀/π)(1/r²)(H₀ sinφ sinδ + cosφ cosδ sinH₀), L = H / tan h). Vaxt — yerli günəş vaxtıdır (zaman tənliyi nəzərə alınmır).
import {createSpace, makeEarth, makeSun, makeSky, makeLine, text} from "./astro_scene.js";
import {createDome} from "./seasons_dome.js";
import {DEG, YEAR, orbitAt, dayFromLongitude, declination, noonAltitude, dayLength, insolation, sunHorizon, dateLabel, seasons, hm, clock} from "./seasons_sun.js";

const A = 15, R_E = 1.6, DATE_RATE = 6, HOUR_RATE = 3, DOME_W = 460;
const PLACES = [
    {value: "baku", label: "Bakı 40,4°", name: "Bakı", lat: 40.4, lon: 49.9},
    {value: "eq", label: "Ekvator", name: "Ekvator", lat: 0, lon: 37},
    {value: "trop", label: "Tropik", name: "Xərçəng tropiki", lat: "tilt", lon: 32.9},
    {value: "arctic", label: "Qütb dairəsi", name: "Şimal qütb dairəsi", lat: "arctic", lon: 25.7},
    {value: "pole", label: "Şimal qütbü", name: "Şimal qütbü", lat: 90, lon: 0},
    {value: "south", label: "Kapştad −33,9°", name: "Kapştad (Cənub yarımkürəsi)", lat: -33.9, lon: 18.4},
];
const VIEWS = {
    wide: {theta: 0.55, phi: 1.02, radius: 44},
    top: {theta: 0, phi: 0.05, radius: 47},
    side: {theta: 0, phi: 1.5, radius: 44},
};
const MARKS = [[0, "Yaz bərabərliyi"], [90, "Yay gündönümü"], [180, "Payız bərabərliyi"], [270, "Qış gündönümü"]];
const QUICK = [["20 mart", 78.6], ["21 iyun", 171.1], ["23 sent.", 264.9], ["21 dek.", 354.4]];
const wrap = (x, m) => ((x % m) + m) % m;

export default {
    id: "seasons",
    title: "Fəsillər və Günəş hündürlüyü",
    goal: "Yeri orbitdə hərəkət etdirin, enliyi və ox meylini dəyişin; Günəşin günorta hündürlüyünü, gün uzunluğunu və kölgəni ölçün.",
    tasks: [
        {id: "drag-earth", text: "Yeri orbit boyunca sürükləyib tarixi dəyişin"},
        {id: "shadow", text: "Üfüqdə Günəşi və ya qnomonun ucunu sürükləyib kölgənin dəyişməsini izləyin"},
        {id: "solstices", text: "Eyni enlikdə yay və qış gündönümündə günorta hündürlüyünü jurnala yazın"},
        {id: "polar", text: "Qütb günü və ya qütb gecəsi olan ölçməni jurnala yazın"},
        {id: "tilt", text: "Ox meylini 0°-yə endirib ölçün — fəsillər yox olurmu?"},
        {id: "conclude", text: "3 fərqli enlikdə ən azı 8 ölçmə yazıb Günəş hündürlüyünü müqayisə edin"},
    ],
    renderer: "three",
    mount(ctx) {
        const {THREE, kit} = ctx;
        const fmt = kit.fmt;
        const saved = ctx.saved || {};
        const st = {day: 171.1, hour: 12, lat: 40.4, lon: 49.9, place: "baku", tilt: 23.44, stickH: 1, flow: "date", view: "wide",
            term: true, rings: true, refs: true};
        for (const k of Object.keys(st)) if (saved[k] !== undefined) st[k] = saved[k];
        st.day = wrap(Number(st.day) || 0, YEAR);
        let dragging = null, firstTouch = !ctx.saved, nearTs = null, cloudT = 0;

        const sunDir = {value: new THREE.Vector3(1, 0, 0)};
        const space = createSpace(ctx, {label: "Fəsillər — üçölçülü səhnə", ...VIEWS.wide, minR: 5, maxR: 110, onFrame: frame});
        const {camera} = space;
        const scene = space.newScene();
        const sky = makeSky(THREE, {count: 2200, seed: 11});
        const sun = makeSun(THREE, {radius: 2.6});
        scene.add(sky, sun.group);
        // orbit + ay cizgiləri + fəsil nöqtələri
        const orbitPos = (d, out = new THREE.Vector3()) => { const o = orbitAt(d); return out.set(-Math.cos(o.lam), 0, Math.sin(o.lam)).multiplyScalar(A * o.r); };
        const lamPos = lam => orbitPos(dayFromLongitude(lam));
        scene.add(makeLine(THREE, Array.from({length: 360}, (_, i) => orbitPos(i / 360 * YEAR)), {color: 0x93c5fd, opacity: 0.6, loop: true}));
        const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
        MONTH_START.forEach(d => { const p = orbitPos(d), n = p.clone().normalize(); scene.add(makeLine(THREE, [p.clone().addScaledVector(n, -0.35), p.clone().addScaledVector(n, 0.35)], {color: 0x93c5fd, opacity: 0.7})); });
        const markColors = [0x4ade80, 0xfbbf24, 0xfb923c, 0x60a5fa];
        const marks = MARKS.map(([deg], i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 10), new THREE.MeshBasicMaterial({color: markColors[i]})); m.position.copy(lamPos(deg * DEG)); scene.add(m); return m; });
        // Yer: meyl qrupu → fırlanma qrupu
        const earth = makeEarth(THREE, {radius: R_E, sunDir});
        const tiltG = new THREE.Group(), spin = new THREE.Group();
        tiltG.add(spin); spin.add(earth.mesh, earth.clouds);
        const axisLine = makeLine(THREE, [new THREE.Vector3(0, -R_E * 1.75, 0), new THREE.Vector3(0, R_E * 1.75, 0)], {color: 0xffffff, opacity: 0.85});
        const axisTip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 12), new THREE.MeshBasicMaterial({color: 0xffffff}));
        axisTip.position.y = R_E * 1.75;
        const unitRing = (color, opacity, dashed = false) => makeLine(THREE, Array.from({length: 97}, (_, i) => new THREE.Vector3(Math.cos(i / 96 * 6.283), 0, Math.sin(i / 96 * 6.283))), {color, opacity, dashed});
        const equator = unitRing(0x38bdf8, 0.7);
        equator.scale.setScalar(R_E * 1.006);
        const latRing = unitRing(0xf97316, 1);
        const circles = [0, 1, 2, 3].map(i => unitRing(i < 2 ? 0xfde047 : 0xe0f2fe, 0.55));
        tiltG.add(axisLine, axisTip, equator, latRing, ...circles);
        const pin = new THREE.Group();
        const pinMat = new THREE.MeshBasicMaterial({color: 0xef4444});
        const pinStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 8).translate(0, 0.18, 0), new THREE.MeshBasicMaterial({color: 0xf8fafc}));
        const pinHead = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 10), pinMat);
        pinHead.position.y = 0.38;
        const pinHit = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({visible: false}));
        pinHit.position.y = 0.3;
        pin.add(pinStem, pinHead, pinHit);
        spin.add(pin);
        const earthHit = new THREE.Mesh(new THREE.SphereGeometry(R_E * 1.5, 16, 10), new THREE.MeshBasicMaterial({visible: false}));
        const subsolar = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({color: 0xfde047}));
        const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const ray = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({color: 0xfde68a, transparent: true, opacity: 0.35}));
        scene.add(tiltG, earth.atmo, earthHit, subsolar, ray);
        const dome = createDome(THREE, space);

        // ── hesablamalar ────────────────────────────────────────────────
        const v = {pos: new THREE.Vector3(), sunW: new THREE.Vector3(), sunL: new THREE.Vector3(), q: new THREE.Quaternion(), qi: new THREE.Quaternion()};
        const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
        const info = {};
        function compute() {
            const o = orbitAt(st.day);
            const dec = declination(o.lam, st.tilt);
            const dl = dayLength(st.lat, dec);
            const H = (st.hour - 12) * 15;
            const [sN, sS] = seasons(o.lam, st.tilt);
            Object.assign(info, {
                lam: o.lam, r: o.r, dec, noonAlt: noonAltitude(st.lat, dec), dl, Q: insolation(st.lat, dec, o.r),
                alt: sunHorizon(st.lat, dec, H).alt, seasonN: sN, seasonS: sS, date: dateLabel(st.day),
                dayText: dl.polar === "day" ? "24 saat — qütb günü" : dl.polar === "night" ? "0 saat — qütb gecəsi" : hm(dl.hours),
            });
            info.Ln = info.noonAlt > 0 ? st.stickH / Math.tan(info.noonAlt * DEG) : Infinity;
            orbitPos(st.day, v.pos);
        }
        function updateScene() {
            tiltG.position.copy(v.pos);
            earth.atmo.position.copy(v.pos);
            earthHit.position.copy(v.pos);
            v.q.setFromAxisAngle(X, -st.tilt * DEG);
            tiltG.quaternion.copy(v.q);
            v.sunW.copy(v.pos).multiplyScalar(-1).normalize();
            sunDir.value.copy(v.sunW);
            v.qi.copy(v.q).invert();
            v.sunL.copy(v.sunW).applyQuaternion(v.qi);
            const aSun = Math.atan2(-v.sunL.z, v.sunL.x);
            spin.rotation.y = aSun + (st.hour - 12) * 15 * DEG - st.lon * DEG;
            earth.clouds.rotation.y = cloudT;
            const la = st.lat * DEG, lo = st.lon * DEG;
            const dir = new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
            pin.position.copy(dir).multiplyScalar(R_E);
            pin.quaternion.setFromUnitVectors(Y, dir);
            latRing.scale.setScalar(Math.max(0.001, R_E * 1.008 * Math.cos(la)));
            latRing.position.y = R_E * 1.008 * Math.sin(la);
            const e = st.tilt * DEG;
            [e, -e, Math.PI / 2 - e, -(Math.PI / 2 - e)].forEach((a, i) => { circles[i].scale.setScalar(R_E * 1.005 * Math.cos(a)); circles[i].position.y = R_E * 1.005 * Math.sin(a); circles[i].visible = st.rings && st.tilt > 0.5; });
            subsolar.position.copy(v.pos).addScaledVector(v.sunW, R_E * 1.01);
            const rp = rayGeo.attributes.position;
            rp.setXYZ(0, -v.sunW.x * 2.8, 0, -v.sunW.z * 2.8);
            rp.setXYZ(1, subsolar.position.x, subsolar.position.y, subsolar.position.z);
            rp.needsUpdate = true; rayGeo.computeBoundingSphere();
            earth.uniforms.terminator.value = st.term ? 0.9 : 0;
            if (st.view === "near") {
                // kamera Yerlə birlikdə orbit boyunca dönür (istifadəçinin seçdiyi bucaq saxlanır)
                const ts = Math.atan2(-v.pos.x, -v.pos.z);
                if (nearTs != null) space.orbit.goal.theta += wrap(ts - nearTs + Math.PI, 2 * Math.PI) - Math.PI;
                nearTs = ts;
                space.orbit.goal.target.copy(v.pos);
            } else nearTs = null;
        }

        // ── kadr ────────────────────────────────────────────────────────
        const mainRect = () => ({x: 0, y: 0, w: space.size.LW - DOME_W, h: space.size.LH});
        const domeRect = () => ({x: space.size.LW - DOME_W, y: 0, w: DOME_W, h: space.size.LH});
        let uiT = 0, domeData = {};
        function frame(dt, realDt) {
            if (!dragging && dt > 0) {
                if (st.flow === "date") st.day = wrap(st.day + DATE_RATE * dt, YEAR);
                else st.hour = wrap(st.hour + HOUR_RATE * dt, 24);
            }
            cloudT += dt * 0.005;
            compute();
            updateScene();
            domeData = dome.update({lat: st.lat, dec: info.dec, hour: st.hour, stickH: st.stickH, tilt: st.tilt, refs: st.refs});
            const r = mainRect();
            camera.aspect = r.w / r.h; camera.updateProjectionMatrix();
            space.renderView(scene, camera, r, 0x02040a);
            dome.render(domeRect());
            drawOverlay();
            uiT += realDt;
            if (uiT > 0.1) { uiT = 0; updateUI(); }
        }

        // ── 2D örtük ────────────────────────────────────────────────────
        function drawOverlay() {
            const g = space.beginOverlay();
            const r = mainRect();
            const P = p => space.project(p, camera, r);
            const upW = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
            const lab = (pos, s, rad, opt) => {
                const p = P(pos), q = P(upW.clone().multiplyScalar(Math.abs(rad)).add(pos));
                const off = Math.hypot(q.x - p.x, q.y - p.y) + 11;
                const align = p.x > r.w * 0.78 ? "right" : p.x < r.w * 0.16 ? "left" : "center";
                if (p.front && p.x > 30 && p.x < r.w - 30) text(g, s, p.x + (align === "right" ? 12 : align === "left" ? -12 : 0), p.y + Math.sign(rad) * off, {align, size: 12, ...opt});
            };
            lab(new THREE.Vector3(), "Günəş", 2.7, {color: "#fde68a"});
            MARKS.forEach(([deg, name], i) => {
                const p = marks[i].position;
                if (p.distanceTo(v.pos) < 3.2) return;
                lab(p, `${name} · ${dateLabel(dayFromLongitude(deg * DEG))}`, -0.3, {size: 11, color: ["#bbf7d0", "#fde68a", "#fed7aa", "#bfdbfe"][i]});
            });
            const ax = new THREE.Vector3(0, R_E * 2.05, 0).applyQuaternion(v.q).add(v.pos);
            lab(ax, "Şimal qütbü → Qütb ulduzu", -0.05, {size: 11, color: "#e2e8f0"});
            lab(v.pos, info.date, R_E * 1.25, {size: 13, color: "#f8fafc"});
            lab(pin.getWorldPosition(new THREE.Vector3()), placeName(), -0.5, {size: 11, color: "#fca5a5"});
            g.strokeStyle = "rgba(148,163,184,.45)"; g.lineWidth = 1;
            g.beginPath(); g.moveTo(r.w + 0.5, 0); g.lineTo(r.w + 0.5, r.h); g.stroke();
            text(g, `Ox meyli ε = ${fmt(st.tilt, 2)}° · məsafə ${fmt(info.r, 3)} a.v.`, 16, r.h - 20, {size: 12, color: "#cbd5e1"});
            dome.overlay(g, domeRect(), {...domeData, stickH: st.stickH, place: `${placeName()} (${fmt(st.lat, 1)}°)`, date: info.date, hour: st.hour, noonAlt: info.noonAlt, Ln: info.Ln, dayText: info.dayText}, fmt);
        }
        function placeName() {
            const p = PLACES.find(x => x.value === st.place);
            return p ? p.name : st.lat >= 0 ? "Seçilmiş yer" : "Seçilmiş yer (C)";
        }

        // ── sürükləmələr ────────────────────────────────────────────────
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
        const touched = () => { if (firstTouch) { firstTouch = false; ctx.hint(""); } };
        space.handlers.push(dome.handler(domeRect, () => ({lat: st.lat, dec: info.dec}), {
            hour: h => { touched(); dragging = "sun"; st.hour = wrap(h, 24); },
            stick: H => { touched(); dragging = "stick"; st.stickH = H; stickSlider.set(H); },
            end: () => { dragging = null; syncControls(); ctx.changed(); ctx.complete?.("shadow"); ctx.announce(`Saat ${clock(st.hour)}, hündürlük ${Math.round(domeData.alt)} dərəcə`); },
        }));
        const inMain = p => p.x < mainRect().w;
        const rayM = p => space.rayFrom(p, camera, mainRect());
        space.handlers.push({
            hover: p => (inMain(p) && (rayM(p).intersectObject(pinHit, false).length || rayM(p).intersectObject(earthHit, false).length) ? "grab" : null),
            down(p) {
                if (!inMain(p)) return null;
                if (rayM(p).intersectObject(pinHit, false).length) {
                    touched(); dragging = "pin";
                    ctx.hint("Sancağı Yer kürəsi üzərində aparın — enlik və yerli vaxt dəyişir.");
                    return {
                        move(pp) {
                            const hit = rayM(pp).intersectObject(earth.mesh, false)[0];
                            if (!hit) return;
                            const l = spin.worldToLocal(hit.point.clone()).normalize();
                            const spinY = spin.rotation.y;
                            st.lat = Math.round(Math.asin(l.y) / DEG * 10) / 10;
                            const lon = Math.atan2(-l.z, l.x) / DEG;
                            const aSun = spin.rotation.y - (st.hour - 12) * 15 * DEG + st.lon * DEG;
                            st.lon = lon;
                            st.hour = wrap(12 + (lon * DEG + spinY - aSun) / DEG / 15, 24);
                            st.place = "custom"; placeChips.set("custom");
                        },
                        up() { dragging = null; ctx.hint(""); syncControls(); dome.face(st.lat >= 0); ctx.changed(); ctx.announce(`Enlik ${fmt(st.lat, 1)} dərəcə`); },
                    };
                }
                if (rayM(p).intersectObject(earthHit, false).length) {
                    touched(); dragging = "earth";
                    ctx.hint("Yeri orbit boyunca aparın — tarix dəyişir, ox istiqaməti isə sabit qalır.");
                    return {
                        move(pp) {
                            if (!rayM(pp).ray.intersectPlane(plane, hitP)) return;
                            const lam = Math.atan2(hitP.z, -hitP.x);
                            st.day = dayFromLongitude(wrap(lam, 2 * Math.PI));
                        },
                        up() { dragging = null; ctx.hint(""); syncControls(); ctx.changed(); ctx.complete?.("drag-earth"); ctx.announce(`${info.date}: ${info.seasonN} Şimalda`); },
                    };
                }
                return null;
            },
        });
        space.onOrbit = touched;
        space.onKey = e => {
            const k = e.key;
            if (k === "]" || k === "[") st.day = wrap(st.day + (k === "]" ? 5 : -5), YEAR);
            else if (k === "." || k === ",") st.hour = wrap(st.hour + (k === "." ? 1 : -1), 24);
            else if (k === "j" || k === "J") record();
            else return false;
            syncControls(); ctx.changed();
            return true;
        };

        // ── panel ───────────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "date", label: "Tarix"},
            {id: "dec", label: "Günəşin meyli δ", unit: "°", digits: 2, color: "#ca8a04"},
            {id: "sN", label: "Fəsil — Şimal"},
            {id: "sS", label: "Fəsil — Cənub"},
            {id: "noon", label: "Günorta hündürlüyü h", unit: "°", digits: 1, color: "#ea580c"},
            {id: "now", label: "İndiki hündürlük", unit: "°", digits: 1},
            {id: "len", label: "Gün uzunluğu", wide: true, color: "#0284c7"},
            {id: "rise", label: "Çıxır / batır (günəş vaxtı)", wide: true},
            {id: "shadow", label: "Günorta kölgəsi L", unit: "m", digits: 2},
            {id: "dist", label: "Günəşə məsafə", unit: "a.v.", digits: 3},
            {id: "ins", label: "Gündəlik insolyasiya (atmosferin üstü)", unit: "W/m²", digits: 0, wide: true, color: "#7c3aed"},
        ]);
        const tsec = ctx.side.section("Tarix və vaxt");
        const daySlider = tsec.slider({label: "Tarix", min: 0, max: 365, step: 0.5, value: st.day, format: x => dateLabel(x),
            onInput: x => { st.day = x; touched(); }, onChange: () => ctx.changed()});
        const hourSlider = tsec.slider({label: "Yerli günəş vaxtı", min: 0, max: 24, step: 0.25, value: st.hour, format: clock,
            onInput: x => { st.hour = wrap(x, 24); touched(); }, onChange: () => ctx.changed()});
        const flowChips = tsec.chips({label: "Vaxt axını", options: [{value: "date", label: "Tarix axır (il)"}, {value: "hour", label: "Saat axır (gün)"}], value: st.flow,
            onChange: x => { st.flow = x; ctx.changed(); }});
        const qrow = tsec.row();
        QUICK.forEach(([label, d]) => qrow.button({label, onClick: () => { st.day = d; syncControls(); ctx.changed(); }}));
        const psec = ctx.side.section("Yer və müşahidəçi");
        const placeChips = psec.chips({label: "Enlik (sancaq)", options: [...PLACES.map(p => ({value: p.value, label: p.label})), {value: "custom", label: "Öz seçimim"}], value: st.place,
            onChange: x => setPlace(x)});
        const latSlider = psec.slider({label: "Enlik φ", min: -90, max: 90, step: 0.1, value: st.lat, unit: "°", digits: 1,
            onInput: x => { st.lat = x; st.place = "custom"; placeChips.set("custom"); }, onChange: () => { dome.face(st.lat >= 0); ctx.changed(); }});
        const tiltSlider = psec.slider({label: "Ox meyli ε («bəs əgər…?»)", min: 0, max: 45, step: 0.01, value: st.tilt, unit: "°", digits: 2,
            onInput: x => { st.tilt = x; if (st.place === "trop" || st.place === "arctic") setPlace(st.place, true); }, onChange: () => ctx.changed()});
        const stickSlider = psec.slider({label: "Qnomonun hündürlüyü H", min: 0.3, max: 3, step: 0.05, value: st.stickH, unit: "m", digits: 2,
            onInput: x => { st.stickH = x; }, onChange: () => ctx.changed()});
        psec.button({label: "Real meyl: 23,44°", onClick: () => { st.tilt = 23.44; tiltSlider.set(23.44); ctx.changed(); }});
        const vsec = ctx.side.section("Görünüş");
        const viewChips = vsec.chips({label: "Kamera", options: [{value: "wide", label: "Ümumi"}, {value: "top", label: "Yuxarıdan"}, {value: "side", label: "Yanından"}, {value: "near", label: "Yerə yaxın"}],
            value: st.view, onChange: x => setView(x)});
        const togs = [
            vsec.toggle({label: "Terminator xətti (gecə–gündüz sərhədi)", value: st.term, onChange: x => { st.term = x; ctx.changed(); }}),
            vsec.toggle({label: "Tropiklər və qütb dairələri", value: st.rings, onChange: x => { st.rings = x; ctx.changed(); }}),
            vsec.toggle({label: "Bərabərlik və gündönümü yolları (üfüqdə)", value: st.refs, onChange: x => { st.refs = x; ctx.changed(); }}),
        ];
        ctx.side.section("Jurnal").row().button({label: "Ölçməni yaz", kind: "primary", onClick: () => record()});
        ctx.side.section("Necə işləyir").note("Solda Yeri orbit boyunca sürükləyin, Yerdəki qırmızı sancağı istədiyiniz enliyə aparın; boş yerdə sürükləmək kameranı fırladır. Sağdakı üfüqdə Günəşi öz yolu boyunca, qnomonun narıncı ucunu yuxarı-aşağı çəkin — kölgə L = H / tan h. Klaviatura: [ ] — 5 gün, , . — saat, oxlar — kamera, J — jurnal. Sarı nöqtə Günəşin zenitdə olduğu yerdir (enliyi = δ).");

        const chartH = ctx.bottom.chart({title: "Günorta hündürlüyü il boyu (seçilmiş enlik)", x: {label: "gün (0 = 1 yanvar)", min: 0, max: 365}, y: {label: "h, °", min: -30, max: 90},
            series: [{id: "theory", color: "#94a3b8"}, {id: "measured", color: "#ea580c", type: "dots"}]});
        const chartD = ctx.bottom.chart({title: "Gün uzunluğu il boyu", x: {label: "gün", min: 0, max: 365}, y: {label: "saat", min: 0, max: 24},
            series: [{id: "theory", color: "#94a3b8"}, {id: "measured", color: "#0284c7", type: "dots"}]});
        const table = ctx.bottom.table({columns: ["#", "Tarix", "φ, °", "ε, °", "δ, °", "h günorta, °", "Gün uzunluğu", "Kölgə L, m", "Fəsil (Ş / C)"]});
        if (saved.rows) table.load(saved.rows);
        if (saved.ptsH) chartH.set("measured", saved.ptsH);
        if (saved.ptsD) chartD.set("measured", saved.ptsD);
        checkTasks();

        // Jurnal sətirləri [#, tarix, φ, ε, δ, h, gün uzunluğu, L, fəsil] üzrə tapşırıqlar.
        function checkTasks() {
            const rows = table.rows(), num = x => parseFloat(String(x).replace("−", "-").replace(",", "."));
            if (!rows.length) return;
            const by = new Map();
            for (const r of rows) {
                const eps = num(r[3]), dec = num(r[4]);
                if (eps > 1) {
                    const k = `${r[2]}|${r[3]}`, o = by.get(k) || {};
                    if (dec >= 0.95 * eps) o.summer = true;
                    if (dec <= -0.95 * eps) o.winter = true;
                    by.set(k, o);
                }
                if (eps <= 1) ctx.complete?.("tilt");
            }
            if ([...by.values()].some(o => o.summer && o.winter)) ctx.complete?.("solstices");
            if (rows.some(r => String(r[6]).includes("qütb"))) ctx.complete?.("polar");
            if (rows.length >= 8 && new Set(rows.map(r => r[2])).size >= 3) ctx.complete?.("conclude");
        }
        let curveKey = "";
        function updateCurves() {
            const k = `${st.lat.toFixed(1)}|${st.tilt.toFixed(2)}`;
            if (k === curveKey) return;
            curveKey = k;
            const ph = [], pd = [];
            for (let d = 0; d <= 365; d += 2) {
                const dec = declination(orbitAt(d).lam, st.tilt);
                ph.push([d, Math.max(-30, noonAltitude(st.lat, dec))]);
                pd.push([d, dayLength(st.lat, dec).hours]);
            }
            chartH.set("theory", ph); chartD.set("theory", pd);
        }

        function record() {
            compute();
            const n = table.rows().length + 1;
            const L = Number.isFinite(info.Ln) ? fmt(info.Ln, 2) : "—";
            table.add([n, info.date, fmt(st.lat, 1), fmt(st.tilt, 2), fmt(info.dec, 2), fmt(info.noonAlt, 1), info.dayText, L, `${info.seasonN} / ${info.seasonS}`]);
            chartH.add("measured", st.day, Math.max(-30, info.noonAlt));
            chartD.add("measured", st.day, info.dl.hours);
            ctx.toast(`Yazıldı: ${info.date}, h = ${fmt(info.noonAlt, 1)}°`, {kind: "ok"});
            checkTasks();
            ctx.announce(`Jurnala yazıldı: ${info.date}, günorta hündürlüyü ${Math.round(info.noonAlt)} dərəcə`);
            ctx.changed();
        }
        function setPlace(value, quiet = false) {
            st.place = value;
            placeChips.set(value);
            const p = PLACES.find(x => x.value === value);
            if (p) {
                st.lat = p.lat === "tilt" ? st.tilt : p.lat === "arctic" ? 90 - st.tilt : p.lat;
                st.lon = p.lon;
                latSlider.set(st.lat);
            }
            if (!quiet) { dome.face(st.lat >= 0); ctx.changed(); }
        }
        function setView(name, instant = false) {
            st.view = name;
            viewChips.set(name);
            if (name === "near") space.setView({radius: 9, phi: 1.2, theta: Math.atan2(-v.pos.x, -v.pos.z) + 0.9, target: v.pos.clone()}, instant);
            else space.setView({...VIEWS[name], target: new THREE.Vector3()}, instant);
            ctx.changed();
        }
        function syncControls() {
            daySlider.set(Math.round(st.day * 2) / 2);
            hourSlider.set(Math.round(st.hour * 4) / 4);
            latSlider.set(st.lat);
        }
        function updateUI() {
            const d = info.dl;
            read.set("date", info.date);
            read.set("dec", info.dec);
            read.set("sN", info.seasonN);
            read.set("sS", info.seasonS);
            read.set("noon", info.noonAlt);
            read.set("now", domeData.alt ?? info.alt);
            read.set("len", info.dayText);
            read.set("rise", d.polar ? (d.polar === "day" ? "Günəş batmır" : "Günəş çıxmır") : `${clock(12 - d.H0 / 15)} / ${clock(12 + d.H0 / 15)}`);
            read.set("shadow", Number.isFinite(info.Ln) ? info.Ln : "—");
            read.set("dist", info.r);
            read.set("ins", info.Q);
            if (!dragging) syncControls();
            updateCurves();
            chartH.guides([{x: st.day, color: "#ca8a04"}]);
            chartD.guides([{x: st.day, color: "#ca8a04"}, {y: 12, color: "#cbd5e1"}]);
        }

        compute();
        if (!VIEWS[st.view] && st.view !== "near") st.view = "wide";
        setView(st.view, true);
        if (saved.cam) space.setView({...saved.cam, target: st.view === "near" ? v.pos.clone() : new THREE.Vector3()}, true);
        dome.face(st.lat >= 0);
        if (saved.dome) Object.assign(dome.view.goal, saved.dome);
        updateUI();
        if (!ctx.saved) ctx.hint("Yeri orbit boyunca sürükləyin · qırmızı sancağı enliyə aparın · sağda Günəşi və qnomonu çəkin");

        return {
            save: () => ({
                day: st.day, hour: st.hour, lat: st.lat, lon: st.lon, place: st.place, tilt: st.tilt, stickH: st.stickH, flow: st.flow,
                view: st.view, term: st.term, rings: st.rings, refs: st.refs,
                cam: {theta: space.orbit.goal.theta, phi: space.orbit.goal.phi, radius: space.orbit.goal.radius},
                dome: {...dome.view.goal},
                rows: table.rows(), ptsH: chartH.data().measured, ptsD: chartD.data().measured,
            }),
            reset() {
                Object.assign(st, {day: 171.1, hour: 12, tilt: 23.44, stickH: 1, flow: "date", term: true, rings: true, refs: true});
                setPlace("baku", true);
                tiltSlider.set(23.44); stickSlider.set(1); flowChips.set("date");
                togs.forEach(t => t.set(true));
                setView("wide");
                dome.face(true);
                table.clear(); chartH.clear("measured"); chartD.clear("measured");
                syncControls();
            },
            destroy() { space.destroy(); },
        };
    },
};
