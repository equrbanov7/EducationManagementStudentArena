// Rəqəmsal sxemlər — saf model: elementlər, naqillər, hadisəli simulyasiya (hər elementin gecikməsi bir
// vahid = 10 ns, inersiyalı; dövrəli sxemlər donmur), həqiqət cədvəli, funksiyanın tanınması və
// tapşırıqların bütün giriş kombinasiyaları üzrə yoxlanması.

export const NS = 10;                     // bir elementin gecikməsi, ns (74HC seriyası üçün tipik)
export const MAX_PARTS = 40;
const inv = v => 1 - v;

// in/out — çıxışların sayı; f(girişlər) → çıxış. gate: məntiq elementi (say və tapşırıq üçün).
export const TYPES = {
    and: {label: "VƏ", en: "AND", in: 2, out: 1, gate: true, f: ([a, b]) => a & b},
    or: {label: "VƏ YA", en: "OR", in: 2, out: 1, gate: true, f: ([a, b]) => a | b},
    not: {label: "YOX", en: "NOT", in: 1, out: 1, gate: true, f: ([a]) => inv(a)},
    xor: {label: "XOR", en: "XOR", in: 2, out: 1, gate: true, f: ([a, b]) => a ^ b},
    nand: {label: "NAND", en: "VƏ-YOX", in: 2, out: 1, gate: true, f: ([a, b]) => inv(a & b)},
    nor: {label: "NOR", en: "VƏ YA-YOX", in: 2, out: 1, gate: true, f: ([a, b]) => inv(a | b)},
    dff: {label: "D-trigger", en: "D", in: 2, out: 2, gate: true, pins: ["D", "C"]},
    switch: {label: "Açar", in: 0, out: 1},
    clock: {label: "Takt", in: 0, out: 1},
    led: {label: "LED", in: 1, out: 0},
    seg7: {label: "Rəqəm", in: 4, out: 0, pins: ["8", "4", "2", "1"]},
};
const LETTERS = "ABCDEFGHKLMNPRST";

/** Boş sxem və redaktə əməliyyatları. parts: [{id, type, x, y, on}], wires: [{a, ap, b, bp}] (çıxış → giriş). */
export const emptyCircuit = () => ({parts: [], wires: [], next: 1});

export function addPart(c, type, x, y) {
    if (!TYPES[type] || c.parts.length >= MAX_PARTS) return null;
    const p = {id: c.next++, type, x, y, on: 0};
    c.parts.push(p);
    return p;
}
export function removePart(c, id) {
    c.parts = c.parts.filter(p => p.id !== id);
    c.wires = c.wires.filter(w => w.a !== id && w.b !== id);
}
/** Çıxışı girişə bağlayır (girişdə bir naqil olur, köhnəsi əvəzlənir). */
export function connect(c, a, ap, b, bp) {
    const p = c.parts.find(q => q.id === a), q = c.parts.find(k => k.id === b);
    if (!p || !q || !(ap >= 0 && ap < TYPES[p.type].out) || !(bp >= 0 && bp < TYPES[q.type].in)) return null;
    c.wires = c.wires.filter(w => !(w.b === b && w.bp === bp));
    const w = {a, ap, b, bp};
    c.wires.push(w);
    return w;
}
/** Adlar: açarlar A, B, C…; taktlar CLK; LED-lər L1…; göstərici S1…; məntiq elementləri U1… */
export function names(c) {
    const out = new Map();
    let sw = 0, ck = 0, led = 0, seg = 0, u = 0;
    for (const p of c.parts) {
        out.set(p.id, p.type === "switch" ? LETTERS[sw++] || "Z" + sw : p.type === "clock" ? "CLK" + (ck++ ? ck : "")
            : p.type === "led" ? "L" + ++led : p.type === "seg7" ? "S" + ++seg : "U" + ++u);
    }
    return out;
}

const cleanInt = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
export function pack(c) { return {p: c.parts.map(p => [p.id, p.type, p.x, p.y, p.on]), w: c.wires.map(w => [w.a, w.ap, w.b, w.bp])}; }
export function unpack(raw) {
    if (!raw || !Array.isArray(raw.p) || !Array.isArray(raw.w)) return null;
    const c = emptyCircuit(), ids = new Set();
    for (const r of raw.p.slice(0, MAX_PARTS)) {
        if (!Array.isArray(r) || !Object.hasOwn(TYPES, r[1])) continue;
        const id = cleanInt(r[0], 1, 1e6), x = cleanInt(r[2], 0, 1200), y = cleanInt(r[3], 0, 720);
        if (id == null || x == null || y == null || ids.has(id)) continue;
        ids.add(id);
        c.parts.push({id, type: r[1], x, y, on: r[4] ? 1 : 0});
        c.next = Math.max(c.next, id + 1);
    }
    for (const r of raw.w.slice(0, 200)) if (Array.isArray(r)) connect(c, ...r.slice(0, 4));
    return c;
}

/**
 * Simulyasiya. Vaxt vahidi — bir elementin gecikməsi. Hər elementin gecikməsi id-yə görə 0–2 % fərqlənir:
 * real elementlərdə olduğu kimi, tam simmetrik yarış (SR trigerdə) bir vəziyyətə oturur.
 */
export function createSim(circuit, {period = 24, frozen = false} = {}) {
    const parts = circuit.parts.map(p => ({p, t: TYPES[p.type], delay: 1 + (p.id * 7 % 5) * 0.005, out: new Uint8Array(TYPES[p.type].out), src: Array(TYPES[p.type].in).fill(null), clk: 0}));
    const byId = new Map(parts.map(q => [q.p.id, q]));
    for (const w of circuit.wires) { const b = byId.get(w.b), a = byId.get(w.a); if (a && b) b.src[w.bp] = {q: a, pin: w.ap}; }
    const users = new Map(parts.map(q => [q, parts.filter(k => k.src.some(s => s?.q === q))]));
    const pending = new Map();                                  // element → {t, val: [...]}
    const sim = {time: 0, period, onChange: null, parts: byId};
    const input = (q, i) => { const s = q.src[i]; return s ? s.q.out[s.pin] : 0; };
    sim.input = (id, i) => { const q = byId.get(id); return q ? input(q, i) : 0; };
    sim.output = (id, i = 0) => byId.get(id)?.out[i] ?? 0;
    function eval_(q) {                                          // yeni hədəf → inersiyalı hadisə
        if (!q.t.gate) return;
        if (q.p.type === "dff") {
            const ck = input(q, 1);
            if (ck && !q.clk) pending.set(q, {t: sim.time + q.delay, val: [input(q, 0), inv(input(q, 0))]});
            q.clk = ck;
            if (q.out[0] === q.out[1] && !pending.has(q)) pending.set(q, {t: sim.time + q.delay, val: [q.out[0], inv(q.out[0])]});
            return;
        }
        const v = q.t.f(q.src.map((_, i) => input(q, i))), old = pending.get(q);
        if (v === q.out[0]) { if (old) pending.delete(q); } else if (!old) pending.set(q, {t: sim.time + q.delay, val: [v]});
    }
    function setOut(q, val) {
        let changed = false;
        val.forEach((v, i) => { if (q.out[i] !== v) { q.out[i] = v; changed = true; sim.onChange?.(q.p, i, v, sim.time); } });
        if (changed) for (const u of users.get(q)) eval_(u);
    }
    sim.set = (id, v) => { const q = byId.get(id); if (q) setOut(q, [v ? 1 : 0]); };
    for (const q of parts) if (q.p.type === "switch") q.out[0] = q.p.on ? 1 : 0;
    for (const q of parts) eval_(q);
    const clocks = parts.filter(q => q.p.type === "clock");
    let edge = period / 2;
    /** Vaxtı `until`-ə qədər aparır; bir çağırışda hadisələrin sayı məhduddur (sonsuz dövrə donma yaratmır). */
    sim.advance = (until, cap = 6000) => {
        for (let n = 0; n < cap; n++) {
            let next = null, t = Infinity;
            for (const [q, e] of pending) if (e.t < t) { t = e.t; next = q; }
            const tick = clocks.length && !frozen ? edge : Infinity;
            if (Math.min(t, tick) > until) break;
            if (tick <= t) { sim.time = tick; edge = tick + sim.period / 2; for (const q of clocks) setOut(q, [inv(q.out[0])]); continue; }
            const e = pending.get(next);
            pending.delete(next); sim.time = t; setOut(next, e.val);
        }
        sim.time = Math.max(sim.time, until);
    };
    /** Sakitləşənə qədər gözləyir → true; rəqs edirsə → false. */
    sim.settle = (limit = 120) => { const end = sim.time + limit; while (pending.size && sim.time < end) sim.advance(sim.time + 2); return !pending.size; };
    Object.defineProperty(sim, "busy", {get: () => pending.size > 0});
    /** Köhnə simulyasiyanın vəziyyətini götürür (sxem redaktə olunanda triggerlər sıfırlanmasın). */
    sim.adopt = old => {
        if (!old) return;
        for (const [id, q] of byId) { const o = old.parts.get(id); if (o && o.p.type === q.p.type && q.p.type !== "switch") { q.out.set(o.out); q.clk = o.clk; } }
        sim.time = old.time; edge = sim.time + sim.period / 2;
        pending.clear();
        for (const q of parts) eval_(q);
    };
    return sim;
}

const wired = (c, p) => c.wires.some(w => w.a === p.id || w.b === p.id);
export const usedInputs = c => c.parts.filter(p => p.type === "switch" && wired(c, p));
export const usedLeds = c => c.parts.filter(p => p.type === "led" && c.wires.some(w => w.b === p.id));

/** Yaddaşlı sxem: trigger, takt və ya elementlər arasında dövrə. */
export function isSequential(c) {
    if (c.parts.some(p => (p.type === "dff" || p.type === "clock") && wired(c, p))) return true;
    const mark = new Map(), next = id => c.wires.filter(w => w.a === id).map(w => w.b);
    const visit = id => {
        if (mark.get(id) === 1) return true;
        if (mark.get(id) === 2) return false;
        mark.set(id, 1);
        const loop = next(id).some(visit);
        mark.set(id, 2);
        return loop;
    };
    return c.parts.some(p => visit(p.id));
}

/** Həqiqət cədvəli: {inputs, outputs, rows: [{bits, out: [0|1|null]}]} (null — rəqs edir). Ən çoxu 4 giriş. */
export function truthTable(c) {
    const inputs = usedInputs(c), outputs = usedLeds(c);
    if (!inputs.length || inputs.length > 4 || !outputs.length) return null;
    const rows = [];
    for (let k = 0; k < 1 << inputs.length; k++) {
        const bits = inputs.map((_, i) => (k >> (inputs.length - 1 - i)) & 1);
        const sim = createSim(c, {frozen: true});
        inputs.forEach((p, i) => sim.set(p.id, bits[i]));
        for (const p of c.parts) if (p.type === "switch" && !inputs.includes(p)) sim.set(p.id, 0);
        const ok = sim.settle();
        rows.push({bits, out: outputs.map(p => (ok ? sim.input(p.id, 0) : null))});
    }
    return {inputs, outputs, rows};
}

const maj = (a, b, d) => (a + b + d >= 2 ? 1 : 0);
const F2 = {
    "0001": "A · B", "0111": "A + B", "0110": "A ⊕ B", "1110": "¬(A · B)", "1000": "¬(A + B)", "1001": "¬(A ⊕ B)",
    "0010": "A · ¬B", "0100": "¬A · B", "1011": "A + ¬B", "1101": "¬A + B",
};
const F3 = {"00000001": "A · B · C", "01111111": "A + B + C", "01101001": "A ⊕ B ⊕ C", "00010111": "çoxluq(A, B, C)", "10010110": "¬(A ⊕ B ⊕ C)", "11111110": "¬(A · B · C)", "10000000": "¬(A + B + C)", "11101000": "azlıq(A, B, C)"};
/** Çıxış sütununu tanıyır: "A ⊕ B" kimi yazı və ya null. */
export function recognise(table, col, nameOf) {
    const n = table.inputs.length, v = table.rows.map(r => r.out[col]);
    if (v.includes(null)) return "rəqs edir";
    const dep = table.inputs.map((_, i) => v.some((x, k) => x !== v[k ^ (1 << (n - 1 - i))]));
    const vars = table.inputs.filter((_, i) => dep[i]).map(nameOf);
    const idx = dep.flatMap((d, i) => (d ? [n - 1 - i] : []));
    const key = Array.from({length: 1 << vars.length}, (_, k) => v[idx.reduce((s, bit, j) => s | (((k >> (vars.length - 1 - j)) & 1) << bit), 0)]).join("");
    const put = t => t && t.replace(/[ABC]/g, ch => vars["ABC".indexOf(ch)]);
    if (vars.length === 0) return v[0] ? "həmişə 1" : "həmişə 0";
    if (vars.length === 1) return key === "01" ? vars[0] : "¬" + vars[0];
    return put(vars.length === 2 ? F2[key] : F3[key]) || null;
}

// ── tapşırıqların yoxlanması ──────────────────────────────────────────────
const matches = (t, col, f) => t.rows.every(r => r.out[col] === f(...r.bits));
const has = (t, ...fs) => {                                     // hər funksiya ayrı LED-də olmalıdır
    const used = new Set();
    return fs.every(f => { const i = t.outputs.findIndex((_, k) => !used.has(k) && matches(t, k, f)); if (i >= 0) used.add(i); return i >= 0; });
};
const parity = (a, b, d = 0) => a ^ b ^ d;
const gates = c => c.parts.filter(p => TYPES[p.type].gate && wired(c, p));

export function checkLatch(c) {
    const s = usedInputs(c), leds = usedLeds(c);
    if (s.length !== 2 || !leds.length || !isSequential(c) || c.parts.some(p => (p.type === "dff" || p.type === "clock") && wired(c, p))) return false;
    for (const idle of [0, 1]) for (const [x, y] of [[0, 1], [1, 0]]) for (const led of leds) {
        const sim = createSim(c, {frozen: true}), q = () => sim.input(led.id, 0);
        const put = (i, v) => { sim.set(s[i].id, v); return sim.settle(); };
        const pulse = i => put(i, 1 - idle) && put(i, idle);
        if (!put(0, idle) || !put(1, idle)) continue;
        // qoy → saxla, sıfırla → saxla, iki dəfə (fərqli keçmiş — eyni giriş, fərqli çıxış)
        if (pulse(x) && q() === 1 && pulse(y) && q() === 0 && pulse(y) && q() === 0 && pulse(x) && q() === 1 && pulse(x) && q() === 1) return true;
    }
    return false;
}
export function checkCounter(c) {
    const leds = usedLeds(c), clocks = c.parts.filter(p => (p.type === "clock" || p.type === "switch") && wired(c, p));
    if (leds.length < 2 || !clocks.length || !isSequential(c)) return false;
    for (const ck of clocks) for (const lo of leds) for (const hi of leds) {
        if (lo === hi) continue;
        const sim = createSim(c, {frozen: true}), seen = [];
        for (const k of clocks) sim.set(k.id, 0);
        let ok = sim.settle();
        for (let i = 0; i < 10 && ok; i++) {
            ok = (sim.set(ck.id, 1), sim.settle()); seen.push(sim.input(lo.id, 0) + 2 * sim.input(hi.id, 0));
            ok = ok && (sim.set(ck.id, 0), sim.settle());
        }
        // Mənfi cəbhədə sayan sxem üçün də: aşağı səviyyədəki dəyərlər eyni ardıcıllıqdadır.
        if (ok && seen.every((v, i) => !i || v === (seen[i - 1] + 1) % 4)) return true;
    }
    return false;
}
/** Hansı tapşırıqlar indiki sxemlə ödənir → ["xor", …]. */
export function checkTasks(c) {
    const out = [], g = gates(c);
    if (!g.length) return out;
    if (isSequential(c)) {
        if (checkLatch(c)) out.push("latch");
        if (checkCounter(c)) out.push("counter");
        return out;
    }
    const t = truthTable(c);
    if (!t) return out;
    const n = t.inputs.length;
    if (n === 2 && g.every(p => p.type === "nand") && has(t, parity)) out.push("xor");
    if (n === 2 && has(t, parity, (a, b) => a & b)) out.push("half");
    if (n === 3 && has(t, parity, maj)) out.push("full");
    if (n === 3 && t.outputs.length === 1 && matches(t, 0, maj)) out.push("majority");
    return out;
}

// ── hazır nümunələr ───────────────────────────────────────────────────────
function build(parts, wires) {
    const c = emptyCircuit();
    parts.forEach(([type, x, y, on]) => { addPart(c, type, x, y).on = on || 0; });
    wires.forEach(w => connect(c, ...w));
    return c;
}
export const starter = () => build([["switch", 150, 200, 1], ["switch", 150, 320, 0], ["and", 390, 260], ["led", 610, 260]], [[1, 0, 3, 0], [2, 0, 3, 1], [3, 0, 4, 0]]);
export const EXAMPLES = {
    half: {label: "Yarımcəmləyici", make: () => build([["switch", 130, 200, 1], ["switch", 130, 340, 0], ["xor", 410, 200], ["and", 410, 340], ["led", 670, 200], ["led", 670, 340]],
        [[1, 0, 3, 0], [2, 0, 3, 1], [1, 0, 4, 0], [2, 0, 4, 1], [3, 0, 5, 0], [4, 0, 6, 0]])},
    full: {label: "Tam cəmləyici", make: () => build([["switch", 110, 150, 1], ["switch", 110, 270, 1], ["switch", 110, 400, 0], ["xor", 310, 180], ["xor", 530, 180], ["and", 530, 310], ["and", 530, 430], ["or", 730, 370], ["led", 910, 180], ["led", 910, 370]],
        [[1, 0, 4, 0], [2, 0, 4, 1], [4, 0, 5, 0], [3, 0, 5, 1], [4, 0, 6, 0], [3, 0, 6, 1], [1, 0, 7, 0], [2, 0, 7, 1], [6, 0, 8, 0], [7, 0, 8, 1], [5, 0, 9, 0], [8, 0, 10, 0]])},
    latch: {label: "SR trigger", make: () => build([["switch", 150, 190, 0], ["switch", 150, 390, 0], ["nor", 430, 210], ["nor", 430, 370], ["led", 690, 210], ["led", 690, 370]],
        [[1, 0, 3, 0], [4, 0, 3, 1], [3, 0, 4, 0], [2, 0, 4, 1], [3, 0, 5, 0], [4, 0, 6, 0]])},
    counter: {label: "2 bitlik sayğac", make: () => build([["clock", 120, 340], ["dff", 350, 300], ["dff", 590, 300], ["seg7", 910, 280], ["led", 510, 150], ["led", 750, 150]],
        [[1, 0, 2, 1], [2, 1, 2, 0], [2, 1, 3, 1], [3, 1, 3, 0], [2, 0, 4, 3], [3, 0, 4, 2], [2, 0, 5, 0], [3, 0, 6, 0]])},
};
