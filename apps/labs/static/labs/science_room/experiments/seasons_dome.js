// Fəsillər — yerli üfüq günbəzi (ikinci three.js səhnəsi, sağ pəncərə). Oxlar: x = Şərq, y = Zenit, z = Cənub.
// Bu günün Günəş yolu (üfüqdən yuxarı — parlaq, aşağı — solğun), bərabərlik/gündönümü yolları, Günəş (yol boyu
// sürüklənir → saat), qnomon (ucu sürüklənir → hündürlük H) və onun kölgəsi L = H / tan h, kölgə ucunun gündəlik izi.
import {makeLine, text, rrect} from "./astro_scene.js";
import {glowCanvas} from "./astro_textures.js";
import {sunHorizon, DEG, clock} from "./seasons_sun.js";

const R = 5, SEG = 144;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function groundCanvas() {
    const c = document.createElement("canvas"); c.width = c.height = 512;
    const g = c.getContext("2d"), m = 256, ppm = 256 / 6;
    const gr = g.createRadialGradient(m, m, 10, m, m, 256);
    gr.addColorStop(0, "#6f9a57"); gr.addColorStop(0.8, "#4d7a40"); gr.addColorStop(1, "#3c6533");
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    let s = 9;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? "30,60,25" : "160,190,120"},${0.08 + rnd() * 0.12})`; g.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
    g.strokeStyle = "rgba(255,255,255,.38)"; g.lineWidth = 1.5;
    for (let k = 1; k <= 5; k++) { g.beginPath(); g.arc(m, m, k * ppm, 0, 6.283); g.stroke(); }
    g.strokeStyle = "rgba(255,255,255,.3)"; g.setLineDash([6, 6]);
    g.beginPath(); g.moveTo(m, 6); g.lineTo(m, 506); g.moveTo(6, m); g.lineTo(506, m); g.stroke();
    return c;
}

export function createDome(THREE, space) {
    const scene = space.newScene();
    const cam = new THREE.PerspectiveCamera(55, 1, 0.1, 300);
    const view = {theta: Math.PI + 0.45, phi: 1.16, radius: 19, goal: {theta: Math.PI + 0.45, phi: 1.16, radius: 19}};
    const target = new THREE.Vector3(0, 1.7, 0);
    const groundTex = new THREE.CanvasTexture(groundCanvas());
    groundTex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(6, 96), new THREE.MeshBasicMaterial({map: groundTex}));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    // günbəz xətləri
    const ring = (alt, op) => makeLine(THREE, Array.from({length: 97}, (_, i) => { const a = i / 96 * 2 * Math.PI; return new THREE.Vector3(Math.cos(a) * R * Math.cos(alt * DEG), R * Math.sin(alt * DEG), Math.sin(a) * R * Math.cos(alt * DEG)); }), {color: 0xffffff, opacity: op});
    scene.add(ring(0, 0.55), ring(30, 0.16), ring(60, 0.16));
    for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 4;
        scene.add(makeLine(THREE, Array.from({length: 49}, (_, i) => { const t = i / 48 * Math.PI; return new THREE.Vector3(Math.cos(a) * R * Math.cos(t), R * Math.sin(t), Math.sin(a) * R * Math.cos(t)); }), {color: 0xffffff, opacity: 0.1}));
    }
    // yollar: bu gün (yuxarı/aşağı), bərabərlik, yay və qış gündönümü
    const segs = (color, op, depthTest = true) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SEG * 6), 3));
        const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({color, transparent: true, opacity: op, depthTest, depthWrite: false}));
        l.frustumCulled = false;
        scene.add(l);
        return l;
    };
    const today = segs(0xfcd34d, 1), todayLow = segs(0xfcd34d, 0.2, false);
    const refs = [segs(0xffffff, 0.4), segs(0xfb923c, 0.4), segs(0x60a5fa, 0.4)];
    const tipTrace = segs(0x1f2937, 0.55);
    // Günəş
    const sun = new THREE.Group();
    sun.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 12), new THREE.MeshBasicMaterial({color: 0xfff3c4})));
    const glowTex = new THREE.CanvasTexture(glowCanvas());
    glowTex.colorSpace = THREE.SRGBColorSpace;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex, color: 0xffd27a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
    glow.scale.setScalar(2.6);
    sun.add(glow);
    const sunHit = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshBasicMaterial({visible: false}));
    sun.add(sunHit);
    scene.add(sun);
    // qnomon və kölgə
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1, 16).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({color: 0xe5e7eb}));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 10), new THREE.MeshBasicMaterial({color: 0xf97316}));
    const knobHit = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshBasicMaterial({visible: false}));
    knob.add(knobHit);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 24), new THREE.MeshBasicMaterial({color: 0x374151}));
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1).translate(0.5, 0, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false}));
    shadow.position.y = 0.012;
    const noonTip = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.13, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0xef4444}));
    noonTip.position.y = 0.015;
    scene.add(stick, knob, base, shadow, noonTip);

    const tmp = new THREE.Vector3();
    const toV = (h, out = new THREE.Vector3(), r = R) => out.set(h.E * r, h.U * r, h.N * -r);
    function fillPath(lineHi, lineLo, lat, dec, opts = {}) {
        const hi = lineHi.geometry.attributes.position.array, lo = lineLo ? lineLo.geometry.attributes.position.array : null;
        hi.fill(0); if (lo) lo.fill(0);
        let prev = toV(sunHorizon(lat, dec, -180), new THREE.Vector3(), opts.r ?? R);
        const cur = new THREE.Vector3();
        for (let i = 0; i < SEG; i++) {
            toV(sunHorizon(lat, dec, -180 + (i + 1) / SEG * 360), cur, opts.r ?? R);
            const up = prev.y >= 0 && cur.y >= 0;
            const arr = up ? hi : lo;
            if (arr) arr.set([prev.x, prev.y, prev.z, cur.x, cur.y, cur.z], i * 6);
            prev.copy(cur);
        }
        lineHi.geometry.attributes.position.needsUpdate = true;
        if (lineLo) lineLo.geometry.attributes.position.needsUpdate = true;
    }
    function fillTips(lat, dec, H) {
        const a = tipTrace.geometry.attributes.position.array;
        a.fill(0);
        const tip = h => { if (h.alt < 3) return null; const L = Math.min(5.9, H / Math.tan(h.alt * DEG)), n = Math.hypot(h.E, h.N) || 1; return [-h.E / n * L, 0.02, h.N / n * L]; };
        let prev = tip(sunHorizon(lat, dec, -180));
        for (let i = 0; i < SEG; i++) {
            const c = tip(sunHorizon(lat, dec, -180 + (i + 1) / SEG * 360));
            if (prev && c) a.set([...prev, ...c], i * 6);
            prev = c;
        }
        tipTrace.geometry.attributes.position.needsUpdate = true;
    }

    let key = "";
    const data = {};
    const skyCol = new THREE.Color(), night = new THREE.Color(0x0b1430), dusk = new THREE.Color(0xd08a66), day = new THREE.Color(0x8cc4ec);
    function update({lat, dec, hour, stickH, tilt, refs: showRefs}) {
        const k = `${lat.toFixed(3)}|${dec.toFixed(3)}|${tilt}|${stickH.toFixed(3)}|${showRefs}`;
        if (k !== key) {
            key = k;
            fillPath(today, todayLow, lat, dec);
            [0, tilt, -tilt].forEach((d, i) => { fillPath(refs[i], null, lat, d); refs[i].visible = showRefs; });
            fillTips(lat, dec, stickH);
        }
        const H = (hour - 12) * 15;
        const h = sunHorizon(lat, dec, H);
        toV(h, sun.position);
        sun.visible = h.alt > -2;      // üfüqün altındakı Günəş göstərilmir (yolu solğun görünür)
        const noon = sunHorizon(lat, dec, 0);
        stick.scale.y = stickH; knob.position.y = stickH;
        const shadowOn = h.alt > 0.3;
        const L = shadowOn ? stickH / Math.tan(h.alt * DEG) : Infinity;
        shadow.visible = shadowOn;
        if (shadowOn) { shadow.scale.x = Math.min(5.9, L); shadow.rotation.y = Math.atan2(-h.N, -h.E); }   // kölgə Günəşin əks tərəfinə
        const Ln = noon.alt > 0.3 ? stickH / Math.tan(noon.alt * DEG) : Infinity;
        noonTip.visible = noon.alt > 3 && Ln < 5.9;
        if (noonTip.visible) { const n = Math.hypot(noon.E, noon.N) || 1; noonTip.position.set(-noon.E / n * Ln, 0.015, noon.N / n * Ln); }
        const a = h.alt;
        skyCol.copy(night).lerp(dusk, smooth(-14, -2, a)).lerp(day, smooth(-1, 12, a));
        Object.assign(data, {alt: a, L, Ln, noonAlt: noon.alt, sky: skyCol.getHex(), az: Math.atan2(h.E, h.N) / DEG});
        return data;
    }

    function render(rect) {
        const f = 1 - Math.exp(-0.016 * 9);
        view.theta += (view.goal.theta - view.theta) * f;
        view.phi += (view.goal.phi - view.phi) * f;
        view.radius += (view.goal.radius - view.radius) * f;
        const sp = Math.sin(view.phi);
        cam.position.set(target.x + view.radius * sp * Math.sin(view.theta), target.y + view.radius * Math.cos(view.phi), target.z + view.radius * sp * Math.cos(view.theta));
        cam.lookAt(target);
        cam.aspect = rect.w / rect.h; cam.updateProjectionMatrix();
        space.renderView(scene, cam, rect, data.sky);
    }

    function nearestHour(point, lat, dec) {
        let best = 0, bd = Infinity;
        for (let i = 0; i < 480; i++) {
            const H = -180 + i * 0.75, d = toV(sunHorizon(lat, dec, H), tmp).distanceToSquared(point);
            if (d < bd) { bd = d; best = H; }
        }
        return 12 + best / 15;
    }
    const sphere = new THREE.Sphere(new THREE.Vector3(), R), hitP = new THREE.Vector3(), plane = new THREE.Plane();
    /** Göstərici zənciri üçün handler. get() → {lat, dec}; on: {hour(h), stick(H), end()}. */
    function handler(rect, get, on) {
        const inside = p => { const r = rect(); return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; };
        const ray = p => space.rayFrom(p, cam, rect());
        const hit = (p, o) => ray(p).intersectObject(o, false).length > 0;
        return {
            hover: p => (inside(p) ? (hit(p, sunHit) || hit(p, knobHit) ? "grab" : "move") : null),
            wheel(p, dy) { if (!inside(p)) return false; view.goal.radius = Math.min(30, Math.max(7, view.goal.radius * Math.exp(dy * 0.0012))); return true; },
            down(p) {
                if (!inside(p)) return null;
                if (hit(p, sunHit)) {
                    return {
                        move(pp) {
                            const r = ray(pp).ray;
                            if (!r.intersectSphere(sphere, hitP)) r.closestPointToPoint(sphere.center, hitP).setLength(R);
                            const {lat, dec} = get();
                            on.hour(nearestHour(hitP, lat, dec));
                        },
                        up: () => on.end(),
                    };
                }
                if (hit(p, knobHit)) {
                    tmp.copy(cam.position).sub(target).setY(0).normalize();
                    plane.setFromNormalAndCoplanarPoint(tmp, new THREE.Vector3(0, 0, 0));
                    return {
                        move(pp) { if (ray(pp).ray.intersectPlane(plane, hitP)) on.stick(Math.round(Math.min(3, Math.max(0.3, hitP.y)) * 20) / 20); },
                        up: () => on.end(),
                    };
                }
                let last = p;
                return {
                    move(pp) {
                        view.goal.theta -= (pp.x - last.x) * 0.008;
                        view.goal.phi = Math.min(1.52, Math.max(0.25, view.goal.phi - (pp.y - last.y) * 0.006));
                        last = pp;
                    },
                };
            },
        };
    }

    function overlay(g, rect, info, fmt) {
        const P0 = v => space.project(v, cam, rect);
        const inR = p => p.front && p.x > rect.x + 12 && p.x < rect.x + rect.w - 12 && p.y > rect.y && p.y < rect.y + rect.h;
        const P = v => { const p = P0(v); if (!inR(p)) p.front = false; return p; };
        const names = [["Şimal", 0, 0, -1], ["Cənub", 0, 0, 1], ["Şərq", 1, 0, 0], ["Qərb", -1, 0, 0]];
        for (const [n, x, y, z] of names) {
            const p = P(tmp.set(x * 6.4, y, z * 6.4));
            if (p.front) text(g, n, p.x, p.y, {size: 13, color: "#f8fafc", align: "center"});
        }
        for (let k = 1; k <= 5; k++) {
            const p = P(tmp.set(k * 0.71, 0, k * 0.71 * (view.theta > Math.PI / 2 && view.theta < 1.5 * Math.PI ? -1 : 1)));
            if (p.front) text(g, `${k} m`, p.x, p.y, {size: 10, weight: 600, color: "rgba(255,255,255,.8)", align: "center", shadow: false});
        }
        if (info.alt > -2) {
            const p = P(sun.position);
            if (p.front) text(g, `h = ${fmt(info.alt, 1)}°`, p.x, p.y - 22, {size: 12, color: "#fef3c7", align: "center"});
        }
        const k = P(knob.getWorldPosition(tmp));
        if (k.front) text(g, `H = ${fmt(info.stickH, 2)} m`, k.x + 12, k.y - 4, {size: 11, color: "#fdba74"});
        if (shadow.visible) {
            const tip = new THREE.Vector3(1, 0, 0).applyEuler(shadow.rotation).multiplyScalar(shadow.scale.x);
            const p = P(tip);
            if (p.front) text(g, Number.isFinite(info.L) && info.L < 5.9 ? `L = ${fmt(info.L, 2)} m` : "L > 6 m", p.x, p.y + 14, {size: 12, color: "#f1f5f9", align: "center"});
        }
        // başlıq və alt zolaq
        g.fillStyle = "rgba(8,12,24,.62)"; rrect(g, rect.x + 10, rect.y + 10, rect.w - 20, 50, 10); g.fill();
        text(g, `Üfüq · ${info.place}`, rect.x + 22, rect.y + 26, {size: 13, color: "#f8fafc"});
        text(g, `${info.date} · yerli günəş vaxtı ${clock(info.hour)}`, rect.x + 22, rect.y + 45, {size: 12, weight: 600, color: "#cbd5e1"});
        const by = rect.y + rect.h - 84;
        g.fillStyle = "rgba(8,12,24,.66)"; rrect(g, rect.x + 10, by, rect.w - 20, 74, 10); g.fill();
        text(g, `Günorta: h = 90° − |φ − δ| = ${fmt(info.noonAlt, 1)}°`, rect.x + 22, by + 17, {size: 12, color: "#fde68a"});
        const Ltxt = Number.isFinite(info.Ln) && info.noonAlt > 0 ? `${fmt(info.Ln, 2)} m` : "kölgə yoxdur (Günəş üfüqün altında)";
        text(g, `Günorta kölgəsi: L = H / tan h = ${Ltxt}`, rect.x + 22, by + 37, {size: 12, color: "#e2e8f0"});
        text(g, `Gün uzunluğu: ${info.dayText}`, rect.x + 22, by + 57, {size: 12, color: "#bae6fd"});
    }

    return {
        scene, cam, view, update, render, handler, overlay,
        face(south) { view.goal.theta = south ? Math.PI + 0.45 : 0.45; },
    };
}
