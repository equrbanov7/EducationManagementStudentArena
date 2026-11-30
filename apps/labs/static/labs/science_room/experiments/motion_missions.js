// Avtomobilin hərəkəti — hazır sınaqlar (hər biri bir kliklə qurulur) və onların jurnal sətirləri:
//   brake  — «Əyləc yolu»: sabit v ilə gedir → svetofor qırmızı yanır, top yola çıxır → reaksiya vaxtı
//            (avtomatik t_r və ya istifadəçinin öz reaksiyası) → tam əyləc. Ölçülür: reaksiya yolu,
//            əyləc yolu, dayanma yolu; nəzəri: v·t_r + v²/(2g(μcosθ + sinθ)). Dayana bilməsə — konuslar uçur.
//   sprint — «0–100 km/h»: yaşıl işıqda tam qaz, hədəf sürətə çatma vaxtı.
//   race   — «Yarış»: sabit təcilli/sürətli rəqib; görüş anı s(t) qrafiklərinin kəsişməsidir.
//   cruise — «Sabit sürətlə 200 m»: s = v·t yoxlanır.
import {G, H, KMH, vehOf, surfOf, stopDist, brakeDecel, meetTime, clamp} from "./motion_model.js";

export function createMissions(ctx, st, env) {
    const fmt = ctx.kit.fmt, {scene} = env;
    let m = null;
    const say = (text, frac, bg) => { st.note = {text, frac, bg}; };
    const kmh = v => fmt(v * KMH, 0);
    const where = () => `${surfOf(st.surf).label}${st.slope ? `, maillik ${fmt(st.slope, 0)}°` : ""}`;

    function start(kind) {
        const veh = vehOf(st.veh);
        m = null;
        if (kind === "brake") {
            const v = Math.min(st.test.kmh, veh.testMax) / KMH;
            env.resetRun(v);
            m = {kind, phase: "approach", v, xT: v * (1.3 + Math.random() * 1.1), steps: 0};
            st.kin = {a: 0};
            st.hazardX = m.xT + st.test.dist; scene.setHazard(st.hazardX);
            st.targetKmh = v * KMH;
            say(`${kmh(v)} km/h — svetofora diqqət!`);
            ctx.hint(st.test.self ? "Svetofor qırmızı yananda dərhal ƏYLƏC pedalını basın (və ya ↓ düyməsi)!" : "Svetofor qırmızı yanacaq — sürücü reaksiya vaxtından sonra tam əyləc basacaq.");
        } else if (kind === "sprint") {
            env.resetRun(0);
            m = {kind, phase: "ready", wait: 2.6, target: veh.sprint / KMH};
            st.startLight = "red"; st.targetKmh = veh.sprint;
            say(`0–${veh.sprint} km/h: yaşıl işığı gözləyin…`);
            ctx.hint("Yaşıl işıq yananda avtomobil tam qazla start götürəcək — saniyəölçənə baxın.");
        } else if (kind === "race") {
            env.resetRun(0);
            const mine = st.mode === "accel" ? [st.v0, st.acc] : st.mode === "cruise" ? [st.cruiseKmh / KMH, 0] : null;
            const tm = mine ? meetTime(mine[0], mine[1], st.rival.v0, st.rival.a) : null;
            const xm = tm ? mine[0] * tm + mine[1] * tm * tm / 2 : 0;
            m = {kind, phase: "ready", wait: 2.6, mine, tm, meets: 0, diff: 0, tp: null, tg: null, after: 0};
            st.finish = clamp(Math.ceil(xm * 1.3 / 100) * 100, 400, 1500);
            st.ghost.on = true; st.ghost.x = 0; st.ghost.v = 0; st.ghost.a = 0;
            st.startLight = "red";
            say("Yarış: yaşıl işığı gözləyin…");
            ctx.hint(mine ? "Rəqib və siz eyni xətdən başlayırsınız. s(t) qrafiklərinin kəsişdiyi an — görüş anıdır." : "Əllə rejim: yaşıl işıqda qazı basın və rəqibi ötün!");
        } else if (kind === "cruise") {
            const v = st.cruiseKmh / KMH;
            env.resetRun(v);
            st.kin = {a: 0}; st.finish = 200; st.targetKmh = st.cruiseKmh;
            m = {kind, phase: "go", v};
            say(`Sabit sürət: ${kmh(v)} km/h = ${fmt(v, 2)} m/s`);
            ctx.hint("Avtomobil sabit sürətlə gedir. 200 m-i neçə saniyəyə keçəcək? s = v·t ilə əvvəlcədən hesablayın.");
        }
        env.arm();
    }
    function cancel() {
        if (m) ctx.hint("");
        m = null; st.startLight = null; st.note = null;
    }

    /** Addımdan əvvəl: idarəni kim edir. drv.kind: 0 — adi, 1 — kinematik (drv.a), 2 — məcburi qaz/əyləc, 3 — gözləmə. */
    function pre(drv) {
        drv.kind = 0;
        if (!m) return;
        if (m.phase === "ready") drv.kind = 3;
        else if (m.kind === "brake") {
            if (m.phase === "braking") { drv.kind = 2; drv.gas = 0; drv.brk = 1; }
            else { drv.kind = 1; drv.a = 0; }
        } else if (m.kind === "sprint" && m.phase === "go") { drv.kind = 2; drv.gas = 1; drv.brk = 0; }
    }
    /** Gözləmə fazası (start işıqları): real saniyələrlə. */
    function wait(h) {
        m.wait -= h;
        const light = m.wait > 1.3 ? "red" : m.wait > 0 ? "amber" : "green";
        if (light !== st.startLight) { st.startLight = light; env.sound(light === "green" ? "ding" : "tick", {pitch: light === "green" ? 1.4 : 0.8}); }
        if (m.wait > 0) return;
        m.phase = "go"; m.t0 = st.t;
        if (m.kind === "race") {
            if (m.mine) { st.v = m.mine[0]; st.kin = {a: m.mine[1]}; }
            st.park = false;
            st.ghost.v = st.rival.v0; st.ghost.a = st.rival.a;
        } else st.park = false;
    }

    function post(h) {
        if (!m || m.phase === "ready") return;
        if (m.kind === "brake") brake();
        else if (m.kind === "sprint") sprint();
        else if (m.kind === "race") race(h);
        else if (m.kind === "cruise" && st.x >= 200) {
            const t = st.t - (st.x - 200) / st.v, veh = vehOf(st.veh);
            env.other(["Sabit sürət", veh.label, `v = ${kmh(m.v)} km/h = ${fmt(m.v, 2)} m/s; s = 200 m`, `t = ${fmt(t, 2)} s`, `v·t = ${fmt(m.v, 2)} · ${fmt(t, 2)} = ${fmt(m.v * t, 1)} m`]);
            st.lcd = {title: "200 m vaxtı", text: `${fmt(t, 2)} s`};
            say(`200 m — ${fmt(t, 2)} s:  s = v·t = ${fmt(m.v * t, 1)} m ✓`, null, "#15803d");
            ctx.hint("");
            ctx.complete?.("cruise-200");
            st.kin = null; st.autoStop = true; m = null;
            env.sound("ding");
        }
    }

    function brake() {
        const veh = vehOf(st.veh), surf = surfOf(st.surf), slope = st.slope * Math.PI / 180;
        if (m.phase === "approach") {
            if (st.x < m.xT) return;
            m.phase = "react"; m.x0 = st.x; m.t0 = st.t; m.steps = Math.round(st.test.tr / H); m.early = false;
            st.hazardX = scene.hz.x; st.result = {x0: st.x, x1: st.x, x2: null};
            scene.trigger(); env.sound("error", {volume: 1.2, pitch: 1.6});
            ctx.hint(st.test.self ? "ƏYLƏC! İndi basın!" : "Təhlükə! Sürücü hələ reaksiya verir — avtomobil eyni sürətlə gedir…");
            return;
        }
        if (!scene.hz.hit && st.x >= scene.hz.x + 0.35 && st.v > 0.4) {
            m.hitV = st.v; scene.crash(st.v);
            env.sound("thud", {volume: 1.2}); env.sound("hit", {volume: 0.9, delay: 0.03});
        }
        if (m.phase === "react") {
            const el = st.t - m.t0;
            st.result.x1 = st.x;
            let go = false;
            if (st.test.self) { say(`Reaksiya: ${fmt(el, 2)} s — əyləci basın!`, null, "#b45309"); go = st.brake > 0.3 || el >= 3; }
            else { m.steps--; say(`Reaksiya vaxtı: ${fmt(el, 2)} / ${fmt(st.test.tr, 1)} s`, el / st.test.tr, "#b45309"); go = m.steps <= 0; }
            if (!go) return;
            m.phase = "braking"; m.x1 = st.x; m.tr = st.test.self ? el : st.test.tr; m.tb = st.t;
            st.kin = null;
            ctx.hint("Tam əyləc! Təkərlər ilişmə həddində — yavaşıma μ·g-dən çox ola bilməz.");
            return;
        }
        say(`Tam əyləc: a = ${fmt(st.a, 2)} m/s²`, null, "#b91c1c");
        if (st.v > 0 && st.t - m.tb < 80 && st.x - m.x1 < 1900) return;
        const stopped = st.v === 0, sr = m.x1 - m.x0, sb = st.x - m.x1, theory = stopDist(m.v, m.tr, surf.mu, slope), left = scene.hz.x - st.x;
        st.result.x2 = st.x;
        st.view = {x0: m.x0, x1: Math.max(st.x, scene.hz.x + 6)};
        const verdict = !stopped ? "dayana bilmədi" : m.hitV ? `maneəyə ${kmh(m.hitV)} km/h sürətlə dəydi` : `vaxtında dayandı (${fmt(left, 1)} m qalmış)`;
        env.brakeRow({veh: veh.id, surf: surf.id, kmh: Math.round(m.v * KMH), tr: m.tr, sr, sb, hit: m.hitV ? m.hitV * KMH : 0, theory: Number.isFinite(theory) ? theory : null, verdict, slope: st.slope});
        st.lcd = {title: "Dayanma yolu", text: `${fmt(sr + sb, 1)} m`};
        say(stopped ? (m.hitV ? `Dayana bilmədi: maneəyə ${kmh(m.hitV)} km/h ilə dəydi` : `Dayandı! Maneəyə ${fmt(left, 1)} m qaldı`) : "Bu şəraitdə avtomobil dayana bilmir!", null, m.hitV || !stopped ? "#b91c1c" : "#15803d");
        ctx.hint(stopped ? `Dayanma yolu = reaksiya yolu ${fmt(sr, 1)} m + əyləc yolu ${fmt(sb, 1)} m = ${fmt(sr + sb, 1)} m` + (Number.isFinite(theory) ? ` (nəzəri ${fmt(theory, 1)} m)` : "")
            : "Enişdə ilişmə çatmır: g·sinθ > μ·g·cosθ — əyləc avtomobili saxlaya bilmir. «Başlanğıca qayıt» basın.");
        env.sound("ding", {pitch: m.hitV ? 0.7 : 1});
        st.park = true; st.targetKmh = null;
        m = null;
    }

    function sprint() {
        const veh = vehOf(st.veh), el = st.t - m.t0;
        say(`0–${veh.sprint} km/h: ${fmt(el, 1)} s`, st.v / m.target, "#1d4ed8");
        if (st.v < m.target && el < 90) return;
        if (st.v >= m.target) {
            env.other([`0–${veh.sprint} km/h`, veh.label, where(), `t = ${fmt(el, 2)} s; s = ${fmt(st.x, 1)} m`, `orta təcil a = Δv/Δt = ${fmt(m.target / el, 2)} m/s² (${fmt(m.target / el / G, 2)} g)`]);
            st.lcd = {title: `0–${veh.sprint} km/h`, text: `${fmt(el, 2)} s`};
            say(`0–${veh.sprint} km/h: ${fmt(el, 2)} s · orta təcil ${fmt(m.target / el, 2)} m/s²`, null, "#15803d");
            env.sound("ding");
        } else say(`Bu şəraitdə ${veh.sprint} km/h-ə çatmaq olmur`, null, "#b91c1c");
        ctx.hint("");
        st.autoStop = true; st.targetKmh = null; st.startLight = null;
        m = null;
    }

    function race(h) {
        const gh = st.ghost, tau = st.t - m.t0, veh = vehOf(st.veh);
        let gv = st.rival.v0 + st.rival.a * tau, gx = st.rival.v0 * tau + st.rival.a * tau * tau / 2;
        if (gv < 0) { const ts = -st.rival.v0 / st.rival.a; gv = 0; gx = st.rival.v0 * ts / 2; }
        gh.x = gx; gh.v = gv; gh.a = gv > 0 ? st.rival.a : 0;
        if (m.tp != null) {                                             // finişdən sonra: rəqibi gözlə
            m.after += h;
            if (m.tg == null && gx >= st.finish) m.tg = tau;
            if (st.v === 0 || m.after > 30) { st.startLight = null; st.rest = 2; gh.v = 0; gh.a = 0; m = null; }
            return;
        }
        const diff = st.x - gx;
        if (tau > 0.4 && m.diff * diff < 0 && m.meets < 3) {
            m.meets++;
            const th = m.tm ? `nəzəri: t = 2(v₂ − v₁)/(a₁ − a₂) = ${fmt(m.tm, 2)} s` : "s(t) qrafiklərinin kəsişmə nöqtəsi";
            env.other(["Yarış — görüş", veh.label, describe(), `t = ${fmt(tau, 2)} s; s = ${fmt(st.x, 1)} m`, th]);
            env.meet(st.t);
            st.lcd = {title: "Görüş anı", text: `${fmt(tau, 2)} s`};
            env.sound("ding", {pitch: 1.2});
            ctx.toast(`Görüş: t = ${fmt(tau, 2)} s, s = ${fmt(st.x, 1)} m — qrafiklər burada kəsişir.`, {kind: "ok"});
        }
        if (Math.abs(diff) > 1e-6) m.diff = diff;
        say(tau < 0.4 ? "Start!" : diff >= 0 ? `Öndəsiniz: +${fmt(diff, 1)} m` : `Rəqib öndədir: ${fmt(-diff, 1)} m`, null, diff >= 0 ? "#15803d" : "#7c3aed");
        if (m.tg == null && gx >= st.finish) m.tg = tau;
        if (st.x >= st.finish) {
            m.tp = tau - (st.v > 0 ? (st.x - st.finish) / st.v : 0);
            const won = m.tg == null;
            env.other(["Yarış — finiş", veh.label, describe(), `siz: ${fmt(m.tp, 2)} s` + (m.tg != null ? `; rəqib: ${fmt(m.tg, 2)} s` : ""), won ? "siz qalib gəldiniz" : "rəqib qalib gəldi"]);
            say(won ? `Qalib gəldiniz! ${st.finish} m — ${fmt(m.tp, 2)} s` : `Rəqib qalib gəldi (${fmt(m.tg, 2)} s). Sizin vaxt: ${fmt(m.tp, 2)} s`, null, won ? "#15803d" : "#7c3aed");
            if (won) { scene.confetti(); env.sound("ding", {pitch: 1.5}); }
            ctx.hint("");
            st.kin = null; st.autoStop = true;
        } else if (tau > 150) { ctx.hint(""); st.kin = null; st.autoStop = true; st.startLight = null; m = null; }
    }
    function describe() {
        const me = m.mine ? `siz: v₀ = ${fmt(m.mine[0], 1)} m/s, a = ${fmt(m.mine[1], 1)} m/s²` : "siz: əllə";
        return `${me}; rəqib: v₀ = ${fmt(st.rival.v0, 1)} m/s, a = ${fmt(st.rival.a, 1)} m/s²`;
    }

    /** İstifadəçi pedala basdı: sınaq zamanı idarə avtomatikdədir (yarışın əllə rejimi istisna). */
    function locksInput() { return !!m && !(m.kind === "race" && !m.mine && m.phase === "go"); }
    return {
        start, cancel, pre, post, wait, locksInput,
        busy: () => !!m,
        kind: () => m?.kind || null,
        /** Öz reaksiyası sınağında svetofordan əvvəl əyləcə basılıb? */
        early: () => !!m && m.kind === "brake" && m.phase === "approach" && st.test.self,
        theoryText: () => { const d = brakeDecel(surfOf(st.surf).mu, st.slope * Math.PI / 180); return d > 0 ? fmt(d, 2) : "—"; },
    };
}
