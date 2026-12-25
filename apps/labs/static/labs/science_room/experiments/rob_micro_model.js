// Mikrokontroller · model: blok siyahısından ibarət proqram, onun icraçısı (hər blok 10 µs), pinlər, düymənin
// sıçrayışı, «üzən» giriş, PWM, işıq sensoru və ölçmələr. Mətn proqramı icra olunmur, DOM və təsadüf yoxdur.
export const VCC = 5, COST = 0.01, PWM_T = 1000 / 490, PINS = [2, 3, 4, 5, 6, 7, 8, 9], PWM_PINS = [3, 5, 6, 9], MAX_BLOCKS = 30;
export const PARTS = ["btn", "ldr", "led", "R", "Y", "G", "P", "buz"];
export function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── bloklar ─────────────────────────────────────────────────────────────────
/** Parametr növləri: seçim siyahısı və ya aralıq. */
export const ARG = {
    pin: {list: PINS}, ppin: {list: PWM_PINS}, v: {list: [1, 0]}, ms: {min: 5, max: 10000, quick: [10, 20, 50, 100, 200, 500, 1000, 1500, 2000, 3000, 4000, 5000]},
    duty: {list: ["x", 0, 10, 25, 50, 75, 90, 100]}, name: {list: ["x", "n"]}, op: {list: [">", "<"]}, num: {min: 0, max: 1023, quick: [1, 3, 5, 10, 100, 300, 500, 700]}, times: {min: 2, max: 50, quick: [2, 3, 4, 5, 8, 10, 20]}, hz: {list: [0, 440, 880, 1760]},
};
/** type → {name, args: {ad: [növ, başlanğıc]}, open?} */
export const BLOCK = {
    set: {name: "Pinə yaz", args: {pin: ["pin", 9], v: ["v", 1]}}, toggle: {name: "Pini dəyiş", args: {pin: ["pin", 9]}},
    wait: {name: "Gözlə, ms", args: {ms: ["ms", 500]}}, until: {name: "Pini gözlə", args: {pin: ["pin", 2], v: ["v", 0]}},
    ifpin: {name: "Əgər pin", args: {pin: ["pin", 2], v: ["v", 0]}, open: true}, ifnum: {name: "Əgər x, n", args: {name: ["name", "x"], op: ["op", ">"], num: ["num", 500]}, open: true},
    rep: {name: "Təkrarla", args: {times: ["times", 3]}, open: true}, read: {name: "x = sensor", args: {}}, pwm: {name: "PWM", args: {pin: ["ppin", 9], duty: ["duty", 50]}},
    add: {name: "n + 1", args: {}}, zero: {name: "n = 0", args: {}}, tone: {name: "Zummer", args: {pin: ["pin", 8], hz: ["hz", 880]}}, pull: {name: "Çəkici qoş", args: {pin: ["pin", 2]}},
    else: {name: "əks halda", args: {}, hidden: true}, end: {name: "sonu", args: {}, hidden: true},
};
export const ORDER = Object.keys(BLOCK).filter(k => !BLOCK[k].hidden);
export const make = (type, over = {}) => ({type, ...Object.fromEntries(Object.entries(BLOCK[type].args).map(([k, [, d]]) => [k, d])), ...over});
/** Yeni blokun sətirləri: şərt əks halda və sonu ilə, təkrar sonu ilə gəlir. */
export const group = type => (type === "rep" ? [make(type), make("end")] : BLOCK[type].open ? [make(type), make("else"), make("end")] : [make(type)]);
export function validArg(kind, v) { const a = ARG[kind]; return a.list ? a.list.includes(v) : Number.isInteger(v) && v >= a.min && v <= a.max; }
/** Cütlər cədvəli: açan → {else, end}, else/end → açan; səhv quruluş üçün null. depth — sətirlərin girintisi. */
export function match(list) {
    const stack = [], pair = list.map(() => null), depth = [];
    for (let i = 0; i < list.length; i++) {
        const t = list[i].type;
        if (t === "else") { const o = stack.at(-1); if (o == null || list[o].type === "rep" || pair[o].else != null) return null; pair[o].else = i; pair[i] = o; depth.push(stack.length - 1); continue; }
        if (t === "end") { const o = stack.pop(); if (o == null) return null; pair[o].end = i; pair[i] = o; depth.push(stack.length); continue; }
        depth.push(stack.length); if (BLOCK[t].open) { pair[i] = {else: null, end: null}; stack.push(i); }
    }
    return stack.length ? null : {pair, depth};
}
/** Yaddaşdan oxunan proqramı yoxlayır; səhvdirsə null. */
export function cleanProgram(raw) {
    if (!Array.isArray(raw) || raw.length > MAX_BLOCKS) return null;
    const out = [];
    for (const b of raw) {
        if (!b || !Object.hasOwn(BLOCK, b.type)) return null;
        const c = {type: b.type}; for (const [k, [kind, d]] of Object.entries(BLOCK[b.type].args)) c[k] = validArg(kind, b[k]) ? b[k] : d; out.push(c);
    }
    return match(out) ? out : null;
}
export function insertAt(list, i, rows) { const out = [...list.slice(0, i), ...rows, ...list.slice(i)]; return out.length <= MAX_BLOCKS && match(out) ? out : null; }
/** Sətri silir; şərt və ya təkrar silinəndə onun else və end sətirləri də gedir, içindəkilər qalır. */
export function removeAt(list, i) {
    const m = match(list), t = list[i]?.type; if (!m || !t) return list;
    const o = t === "end" ? m.pair[i] : i, gone = t === "else" || !BLOCK[list[o].type].open ? [i] : [o, m.pair[o].else, m.pair[o].end];
    return list.filter((_, k) => !gone.includes(k));
}
export function moveTo(list, i, j) { const out = list.slice(), [b] = out.splice(i, 1); out.splice(j, 0, b); return match(out) ? out : null; }

// ── girişlər ────────────────────────────────────────────────────────────────
/** Heç nəyə bağlanmayan giriş: 50 Hz şəbəkə təsiri və zəif küy, qiymət öz-özünə dəyişir. */
export function floating(t) { const s = Math.floor(t * 2), h = Math.sin(s * 12.9898) * 43758.5453; return Math.sin(2 * Math.PI * 0.05 * t) + 0.5 * Math.sin(2 * Math.PI * 0.0073 * t) + 0.8 * (h - Math.floor(h) - 0.5) > 0 ? 1 : 0; }
/** Kontaktın sıçrayışı: basanda və buraxanda 10 ms-dən az müddətdə bir neçə dəfə açılıb-bağlanır. Dəyişmə anları, ms. */
export function bounce(rng) { const n = 2 * (2 + Math.floor(rng() * 3)); let t = 0; return [0, ...Array.from({length: n}, () => (t += 0.3 + rng() * 0.9))]; }
/** Lampa sensordan d sm aralıda: işıqlanma, lüks (tərs kvadrat qanunu). */
export const lux = d => 20000 / (d * d);
/** Fotorezistor: 100 lüksdə 10 kΩ, işıqda azalır (γ = 0,7). */
export const ldrOhm = E => 1e4 * Math.pow(E / 100, -0.7);
/** 10 kΩ ilə gərginlik bölücüsü və 10 bitlik çevirici: 0…1023. */
export const adc = E => Math.round(1023 * 1e4 / (1e4 + ldrOhm(E)));

// ── icraçı ──────────────────────────────────────────────────────────────────
/** io: {wires: {hissə: pin}, pullup: xarici rezistor, dist: lampanın məsafəsi, sm}. */
export function createMachine(io, rng = seeded(7)) {
    const m = {
        t: 0, pc: 0, wake: 0, x: 0, n: 0, loops: 0, code: [], jump: null, left: {}, out: {}, pulls: {}, events: {}, edges: [[-1e9, 0]], pressed: false, presses: 0, pressAt: [], reads: {},
        load(list) { m.code = list; m.jump = match(list)?.pair || null; m.restart(); },
        restart() { Object.assign(m, {t: 0, pc: 0, wake: 0, x: 0, n: 0, loops: 0, left: {}, out: {}, pulls: {}, events: {}, edges: [[-1e9, m.pressed ? 1 : 0]], presses: 0, pressAt: [], reads: {}}); },
        press(on) {
            if (m.pressed === on) return; m.pressed = on; if (on) { m.presses++; m.pressAt.push(m.t); }
            m.edges = m.edges.filter(e => e[0] <= m.t); let v = on ? 1 : 0; for (const d of bounce(rng)) { m.edges.push([m.t + d, v]); v = 1 - v; }
            if (m.edges.length > 400) m.edges = m.edges.slice(-300);
        },
        contact(t = m.t) { let v = 0; for (let i = m.edges.length - 1; i >= 0; i--) if (m.edges[i][0] <= t) { v = m.edges[i][1]; break; } return v; },
        /** Pinin səviyyəsi t anında. Düymə pini torpağa birləşdirir, çəkici rezistor 5 V-a çəkir. */
        level(pin, t = m.t) {
            if (io.wires.btn === pin) return m.contact(t) ? 0 : io.pullup || m.pulls[pin] ? 1 : floating(t);
            const o = m.out[pin]; if (o) return o.duty == null ? o.v : ((t / PWM_T) % 1) < o.duty ? 1 : 0;
            return m.pulls[pin] ? 1 : floating(t);
        },
        value(pin) { const o = m.out[pin]; return !o ? 0 : o.duty ?? o.v; },
        put(pin, o) { const old = m.out[pin], a = old ? old.duty ?? old.v : 0, b = o.duty ?? o.v; m.out[pin] = o; if (a === b && old && (old.hz || 0) === (o.hz || 0)) return; const e = m.events[pin] ||= []; e.push([m.t, b]); if (e.length > 3000) e.splice(0, 1000); },
        /** Bir blok. */
        exec() {
            const b = m.code[m.pc], j = m.jump?.[m.pc]; if (!b || !m.jump) { m.pc = 0; return; }
            let next = m.pc + 1;
            const cond = ok => { if (!ok) next = (j.else ?? j.end) + 1; };
            if (b.type === "set") m.put(b.pin, {v: b.v}); else if (b.type === "toggle") m.put(b.pin, {v: m.value(b.pin) > 0 ? 0 : 1});
            else if (b.type === "wait") m.wake = m.t + b.ms;
            else if (b.type === "until") { m.reads[b.pin] = m.t; if (m.level(b.pin) !== b.v) next = m.pc; }
            else if (b.type === "ifpin") { m.reads[b.pin] = m.t; cond(m.level(b.pin) === b.v); }
            else if (b.type === "ifnum") cond(b.op === ">" ? m[b.name] > b.num : m[b.name] < b.num);
            else if (b.type === "else") next = m.jump[m.jump[m.pc]].end + 1;
            else if (b.type === "rep") m.left[m.pc] = b.times;
            else if (b.type === "end") { const o = m.jump[m.pc]; if (m.code[o].type === "rep" && --m.left[o] > 0) next = o + 1; }
            else if (b.type === "read") m.x = io.wires.ldr != null ? adc(lux(io.dist)) : Math.round(511 + 300 * Math.sin(2 * Math.PI * 0.05 * m.t));
            else if (b.type === "pwm") m.put(b.pin, {duty: b.duty === "x" ? m.x / 1023 : b.duty / 100});
            else if (b.type === "add") m.n = Math.min(9999, m.n + 1); else if (b.type === "zero") m.n = 0;
            else if (b.type === "tone") m.put(b.pin, {v: b.hz ? 1 : 0, hz: b.hz}); else if (b.type === "pull") m.pulls[b.pin] = true;
            m.t += COST; m.pc = next; if (m.pc >= m.code.length) { m.pc = 0; m.loops++; }
        },
        run(ms) { const end = m.t + ms; while (m.t < end - 1e-9) { if (m.wake > m.t) m.t = Math.min(m.wake, end); else if (!m.code.length) m.t = end; else m.exec(); } },
        /** Addım rejimi: bir blok, gözləmə dərhal keçir. */
        step() { m.exec(); if (m.wake > m.t) m.t = m.wake; },
    };
    return m;
}

// ── ölçmələr ────────────────────────────────────────────────────────────────
/** Son n dövrün tezliyi (Hz) və dolma əmsalı; kifayət qədər cəbhə yoxdursa null. */
export function period(events = [], n = 3) {
    const e = events.map(([t, v]) => [t, v > 0 ? 1 : 0]).filter((p, i, a) => !i || p[1] !== a[i - 1][1]), up = e.map((p, i) => (p[1] ? i : -1)).filter(i => i >= 0).slice(-n - 1);
    if (up.length < n + 1) return null;
    let on = 0; for (let k = 0; k < n; k++) on += e[up[k] + 1][0] - e[up[k]][0];
    const T = e[up[n]][0] - e[up[0]][0], each = up.slice(1).map((u, k) => e[u][0] - e[up[k]][0]);
    return {f: 1000 * n / T, duty: on / T, steady: Math.max(...each) - Math.min(...each) < 0.02 * T / n};
}
/** İşıqfor vəziyyətləri: hadisələrdən {s: "R" | "RY" | "G" …, from, to}; 50 ms-dən qısa keçidlər atılır. */
export function phases(m, wires) {
    const keys = ["R", "Y", "G", "P"].filter(k => wires[k] != null), ev = keys.flatMap(k => (m.events[wires[k]] || []).map(([t, v]) => [t, k, v > 0])).sort((a, b) => a[0] - b[0]), on = {}, out = [];
    const add = (s, from, to) => { if (to - from < 50) return; const l = out.at(-1); if (l?.s === s) l.to = to; else out.push({s, from, to}); };
    let last = null; for (const [t, k, v] of ev) { if (last != null) add(keys.filter(q => on[q]).join(""), last, t); on[k] = v; last = t; }
    if (last != null) add(keys.filter(q => on[q]).join(""), last, m.t);
    return out;
}
/** Tam dövr: qırmızı (≥ 2 s) → qırmızı və sarı → yaşıl (≥ 3 s) → sarı (≥ 1 s) → qırmızı. */
export function trafficOk(ph) {
    const len = p => p.to - p.from;
    for (let i = 0; i + 4 < ph.length; i++) { const w = ph.slice(i, i + 5); if (w.map(p => p.s).join(" ") === "R RY G Y R" && len(w[0]) >= 1990 && len(w[1]) >= 490 && len(w[2]) >= 2990 && len(w[3]) >= 990) return true; }
    return false;
}
/** Piyada yaşılı avtomobil qırmızı olmadan yanıbsa, təhlükə. */
export const conflict = ph => ph.find(p => p.s.includes("P") && (p.s.includes("G") || p.s.includes("Y") || !p.s.includes("R"))) || null;
/** Piyada düyməsi: yaşıl ən azı 5 s basış gözləyir, basışdan sonra sarı, qırmızı, piyada yaşılı (≥ 3 s), 1 s fasilə, yenə yaşıl. */
export function crossOk(ph, presses) {
    if (conflict(ph)) return false; const len = p => p.to - p.from;
    for (let i = 0; i < ph.length; i++) {
        if (ph[i].s !== "G") continue; const rest = ph.slice(i + 1), end = rest.findIndex(p => p.s === "G"); if (end < 0) continue;
        const w = rest.slice(0, end), s = w.map(p => p.s).join(" "), hit = presses.find(t => t >= ph[i].from && t <= ph[i].to);
        if (/^Y( R)? RP R( RY| Y)?$/.test(s) && hit != null && hit - ph[i].from >= 5000 && ph[i].to - hit <= 5000 && len(w[0]) >= 990 && len(w.find(p => p.s === "RP")) >= 2990 && len(w[w.findIndex(p => p.s === "RP") + 1]) >= 990) return true;
    }
    return false;
}
/** Başlanğıc proqram: D9 2,5 Hz ilə dəyişir, LED hələ qoşulmayıb. */
export const starter = () => [make("set", {pin: 9, v: 1}), make("wait", {ms: 200}), make("set", {pin: 9, v: 0}), make("wait", {ms: 200})];
