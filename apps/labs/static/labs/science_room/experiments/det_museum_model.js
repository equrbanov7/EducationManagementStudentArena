// Muzeydə oğurluq: işin qurulması (seed), dəlillərin uyğunluğu, şüşənin sındırma əmsalı, lampanın soyuması, hökm.
// DOM yoxdur, təsadüfi ədədlər yalnız seed-dən gəlir — Node testləri eyni işi təkrar qura bilir.

export function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
function shuffle(r, a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
const f1 = v => v.toFixed(1).replace(".", ",");
export const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;

// ── sabitlər ──────────────────────────────────────────────────────────
export const OIL = {n25: 1.5350, slope: -0.00041, min: 25, max: 90};          // silikon yağı: n temperaturla xətti azalır
export const oilN = T => OIL.n25 + OIL.slope * (T - 25);
export const matchT = n => 25 + (n - OIL.n25) / OIL.slope;
export const N_TOL = 0.0004, SAME = 0.0009, T_TOL = 4;                        // ölçmə dəqiqliyi; «eyni şüşə» həddi; vaxtın dəqiqliyi, dəq
export const TOOLS = [{id: "torch", name: "Fənər"}, {id: "uv", name: "UB lampa"}, {id: "rake", name: "Yan işıq"}, {id: "lens", name: "Böyüdücü"}];
/** step: hadisənin addımı; tool: izi yalnız bu alət göstərir; old: köhnə iz (oğurluğa aid deyil). */
export const TRACES = {
    shoe: {name: "Ayaq izi", tool: "rake", step: "in"}, lock: {name: "Cızıqlar", tool: "rake", step: "open"},
    fibre: {name: "Lif", tool: "lens", step: "take"}, box: {name: "Toz boşluğu", tool: "rake", step: "take"},
    ink: {name: "Boya izi", tool: "uv", step: "out"}, glass: {name: "Şüşə qırığı", tool: "lens", step: "out"},
    varnish: {name: "Lak ləkəsi", tool: "uv", old: true}, hair: {name: "Boz tük", tool: "lens", old: true}, crack: {name: "Çatlar", tool: "rake", old: true},
};
export const FRESH = Object.keys(TRACES).filter(k => !TRACES[k].old);
export const STEPS = [{id: "in", name: "1. Zala giriş"}, {id: "open", name: "2. Kilidin açılması"}, {id: "take", name: "3. Əsərin götürülməsi"}, {id: "out", name: "4. Çıxış"}];
export const PROOFS = [...FRESH, "time"];                                       // şəxsi göstərən 7 dəlil
const SPOTS = {
    shoe: [[232, 566], [150, 610], [300, 616]], lock: [[600, 408], [560, 408], [640, 408]], fibre: [[507, 330], [693, 300], [650, 214]], box: [[868, 432], [830, 432], [900, 432]],
    ink: [[1056, 330], [1090, 352], [1046, 300]], glass: [[966, 604], [905, 622], [1080, 580]], varnish: [[330, 170], [860, 150], [385, 215]], hair: [[338, 330], [470, 600], [770, 610]], crack: [[880, 215], [290, 205], [845, 240]],
};
const COATS = [{id: "red", name: "qırmızı yun", color: "#d8463c"}, {id: "blue", name: "göy pambıq", color: "#5b93e0"}, {id: "green", name: "yaşıl sintetik", color: "#4fae6c"}];
const INKS = [{id: "g", name: "yaşıl", color: "#7dff9a"}, {id: "b", name: "mavi", color: "#7cc8ff"}, {id: "o", name: "narıncı", color: "#ffb258"}];
const SHOES = [26.2, 27.8, 29.6], BLADES = [2.5, 4.0, 6.0], BOXES = [[32, 18], [24, 24], [40, 14]];
const ROLES = ["mühafizəçi", "bərpaçı", "fotoqraf", "bələdçi"], NAMES = ["Orxan M.", "Nigar S.", "Kənan R.", "Lalə Ə.", "Vüqar T.", "Aytən H.", "Rüfət Q.", "Sevda N."];
export const ITEMS = [{id: "bowl", name: "Gümüş kasa"}, {id: "coin", name: "Qızıl sikkə"}, {id: "ring", name: "Firuzə qaşlı üzük"}];

/** Kim hansı dəlilə uyğundur: günahkar hamısına; hər başqası 3–5-nə; hər dəlilə ən azı bir günahsız da uyğundur. */
function fitTable(r, thief) {
    for (;;) {
        const t = [0, 1, 2, 3].map(i => Object.fromEntries(PROOFS.map(p => [p, i === thief || r() < 0.55])));
        const others = [0, 1, 2, 3].filter(i => i !== thief);
        if (others.every(i => { const n = PROOFS.filter(p => t[i][p]).length; return n >= 3 && n <= 5; }) && PROOFS.every(p => others.some(i => t[i][p])) && PROOFS.every(p => others.some(i => !t[i][p]))) return t;
    }
}
export function makeCase(seed) {
    const r = rng(seed), thief = Math.floor(r() * 4), fit = fitTable(r, thief), names = shuffle(r, NAMES), other = (list, v) => pick(r, list.filter(x => x !== v));
    const truth = {shoe: pick(r, SHOES), lock: pick(r, BLADES), fibre: pick(r, COATS), box: pick(r, BOXES), ink: pick(r, INKS), glass: 1.5160 + 0.0001 * Math.round(r() * 40), time: Math.round(20 * 60 + 40 + r() * 45)};
    const wrongN = [truth.glass - 0.0031, truth.glass + 0.0026, truth.glass + 0.0052];
    const people = fit.map((ok, i) => {
        const t0 = truth.time, late = r() < 0.5, from = ok.time ? t0 - 7 - Math.floor(r() * 6) : late ? t0 + 9 + Math.floor(r() * 5) : t0 - 30 - Math.floor(r() * 5);
        const to = ok.time ? t0 + 7 + Math.floor(r() * 6) : late ? from + 14 : t0 - 9 - Math.floor(r() * 5);
        return {name: names[i], role: ROLES[i], look: Math.floor(r() * 1000), fit: ok, shoe: (ok.shoe ? truth.shoe : other(SHOES, truth.shoe)), lock: ok.lock ? truth.lock : other(BLADES, truth.lock), fibre: ok.fibre ? truth.fibre : other(COATS, truth.fibre),
            box: ok.box ? truth.box : other(BOXES, truth.box), ink: ok.ink ? truth.ink : other(INKS, truth.ink), glass: ok.glass ? truth.glass + (r() - 0.5) * 0.0002 : pick(r, wrongN), from, to};
    });
    const spots = Object.fromEntries(Object.keys(TRACES).map(k => { const [x, y] = pick(r, SPOTS[k]); return [k, {x: x + Math.round((r() - 0.5) * 12), y}]; }));
    // köhnə izlər bir-birinin və təzə izlərin üstünə düşməsin
    for (const k of ["crack", "varnish", "hair"]) for (const [x, y] of SPOTS[k]) { if (Object.keys(spots).some(o => o !== k && Math.hypot(spots[o].x - spots[k].x, spots[o].y - spots[k].y) < 60)) spots[k] = {x, y}; }
    return {seed, thief, item: pick(r, ITEMS), people, truth, spots, lamp: {T0: 62, Ta: 19 + Math.round(r() * 4) / 2, k: 0.018 + 0.001 * Math.round(r() * 9), start: truth.time + 30 + Math.round(r() * 8)}, wall: 1.5230};
}

// ── şüşə: Bekke xətti ───────────────────────────────────────────────
export const SAMPLES = ["ref", "glass", "p0", "p1", "p2", "p3"];
export const glassN = (c, id) => (id === "ref" || id === "glass" ? c.truth.glass : c.people[+id[1]].glass);
/** Qırığın yağda görünməsi (0 = itib): əmsalların fərqi ilə mütənasib. İşarə Bekke xəttinin hansı tərəfdə olduğunu göstərir. */
export const relief = (c, id, T) => Math.max(-1, Math.min(1, (glassN(c, id) - oilN(T)) / 0.0045));
export const measuredOk = (c, id, T) => Number.isFinite(T) && Math.abs(oilN(T) - glassN(c, id)) <= N_TOL + 1e-9;
export const sameGlass = (a, b) => Math.abs(a - b) <= SAME;

// ── lampa: Nyutonun soyuma qanunu ──────────────────────────────────
export const cool = (t, t0, k, T0, Ta) => (t <= t0 ? T0 : Ta + (T0 - Ta) * Math.exp(-k * (t - t0)));
export const READS = 8, READ_STEP = 4;
export function reading(c, i) { const t = c.lamp.start + i * READ_STEP, r = rng(c.seed * 31 + i * 977 + 5); r(); return {t, T: Math.round(10 * (cool(t, c.truth.time, c.lamp.k, c.lamp.T0, c.lamp.Ta) + (r() - 0.5) * 0.4)) / 10}; }
export const rms = (c, pts, t0, k) => (pts.length ? Math.sqrt(pts.reduce((s, p) => s + (p.T - cool(p.t, t0, k, c.lamp.T0, c.lamp.Ta)) ** 2, 0) / pts.length) : NaN);
/** Düz xətt: ln((T−Ta)/(T0−Ta)) = −k(t − t0). Yoxlama üçün. */
export function fitCooling(c, pts) {
    const n = pts.length, y = pts.map(p => Math.log((p.T - c.lamp.Ta) / (c.lamp.T0 - c.lamp.Ta))), mx = pts.reduce((s, p) => s + p.t, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
    const b = pts.reduce((s, p, i) => s + (p.t - mx) * (y[i] - my), 0) / pts.reduce((s, p) => s + (p.t - mx) ** 2, 0); return {k: -b, t0: mx - my / b};
}
export const timeOk = (c, pts, t0, k) => pts.length >= 4 && rms(c, pts, t0, k) <= 0.5 && Math.abs(t0 - c.truth.time) <= T_TOL;

// ── dəlil və şəxs ─────────────────────────────────────────────────────
/** Dəlilin kartdakı ölçüsü (rəqəm və ya təsvir). m: {T: {nümunə: temperatur}, t0} — tələbənin ölçdükləri. */
export function value(c, id, m = {}) {
    const t = c.truth;
    if (id === "shoe") return `${f1(t.shoe)} sm`; if (id === "lock") return `eni ${f1(t.lock)} mm`; if (id === "fibre") return t.fibre.name;
    if (id === "box") return `${t.box[0]} × ${t.box[1]} sm`; if (id === "ink") return `UB-də ${t.ink.name}`;
    if (id === "glass") return m.T?.glass != null ? `n = ${oilN(m.T.glass).toFixed(4).replace(".", ",")}` : "n ölçülməyib";
    if (id === "time") return m.t0 != null ? `≈ ${clock(m.t0)}` : "ölçülməyib";
    return "toz altında";
}
export function trait(c, i, id, m = {}) {
    const p = c.people[i];
    if (id === "shoe") return `Altlıq: ${f1(p.shoe)} sm`; if (id === "lock") return `Alət: ${f1(p.lock)} mm`; if (id === "fibre") return `Geyim: ${p.fibre.name}`;
    if (id === "box") return `Çanta: ${p.box[0]} × ${p.box[1]} sm`; if (id === "ink") return `Marker: UB-də ${p.ink.name}`;
    if (id === "glass") return `Paltarda şüşə: ${m.T?.["p" + i] != null ? "n = " + oilN(m.T["p" + i]).toFixed(4).replace(".", ",") : "ölçün"}`;
    return `Zalda: ${clock(p.from)}–${clock(p.to)}`;
}
export function compatible(c, i, id, m = {}) {
    if (TRACES[id]?.old) return false;
    if (id === "glass") return m.T?.glass != null && m.T?.["p" + i] != null && sameGlass(oilN(m.T.glass), oilN(m.T["p" + i]));
    if (id === "time") return m.t0 != null && m.t0 >= c.people[i].from && m.t0 <= c.people[i].to;
    return c.people[i].fit[id];
}
/** Zəncir: hər addımda ən azı bir iz, hamısı öz addımında, köhnə iz yoxdur. slots: {izId: addımId}. */
export function chain(slots) {
    for (const [id, s] of Object.entries(slots)) {
        if (!s) continue;
        if (TRACES[id].old) return {ok: false, why: `«${TRACES[id].name}» toz altındadır, deməli, oğurluqdan əvvəl qalıb. Zəncirə aid deyil.`};
        if (TRACES[id].step !== s) return {ok: false, why: `«${TRACES[id].name}» bu addıma uyğun gəlmir. İzin zalda harada olduğunu xatırlayın.`};
    }
    const empty = STEPS.filter(s => !Object.values(slots).includes(s.id)); return empty.length ? {ok: false, wait: true, why: `Boş addım: ${empty.map(s => s.name.slice(3).toLowerCase()).join(", ")}.`} : {ok: true};
}
export const NEED = 6;
/** İttiham: yalnız çəkilmiş iplərə baxır, cavabı yox, dəlilin çatışmazlığını və ya ziddiyyətini izah edir. */
export function judge(c, i, links, slots, m) {
    const mine = PROOFS.concat(Object.keys(TRACES).filter(k => TRACES[k].old)).filter(id => links.includes(id + i)), name = c.people[i].name;
    const label = id => (id === "time" ? "Vaxt" : TRACES[id].name);
    if (!chain(slots).ok) return {ok: false, kind: "chain", why: "Əvvəlcə dörd addımlıq zənciri qurun: hadisənin gedişi aydın olmadan ittiham qəbul edilmir."};
    const old = mine.find(id => TRACES[id]?.old); if (old) return {ok: false, kind: "wrong", bad: old, why: `«${label(old)}» köhnə izdir, onunla heç kimi ittiham etmək olmaz.`};
    if (mine.includes("glass") && m.T?.["p" + i] == null) return {ok: false, kind: "few", bad: "glass", why: `${name} üçün şüşə ipi var, amma onun paltarındakı şüşə ölçülməyib.`};
    const bad = mine.find(id => !compatible(c, i, id, m));
    if (bad) return {ok: false, kind: "wrong", bad, why: `Ziddiyyət. Dəlil: ${label(bad).toLowerCase()}, ${value(c, bad, m)}. ${name}: ${trait(c, i, bad, m).replace(/^İ/, "i").replace(/^./, s => s.toLowerCase())}.`};
    if (mine.length < NEED) {
        const miss = PROOFS.filter(id => !mine.includes(id) && !compatible(c, i, id, m) && (id === "glass" ? m.T?.glass != null && m.T?.["p" + i] != null : id === "time" ? m.t0 != null : true));
        return {ok: false, kind: "few", bad: null, why: `Dəlil çatmır: ${name} üçün ${mine.length} uyğun ip var, ${NEED} lazımdır.${miss.length && mine.length >= 3 ? " Qalan dəlillərdən bəziləri ona uyğun gəlmir, başqalarını da yoxlayın." : ""}`};
    }
    if (!mine.includes("time") || !mine.includes("glass")) return {ok: false, kind: "few", why: "Ölçülmüş dəlillər (şüşə və vaxt) də bağlanmalıdır: onları ən çətin saxtalaşdırmaq olur."};
    return {ok: true, kind: "ok", why: `Sübut olundu: ${mine.length} müstəqil dəlil ${name} ilə uyğundur, qalan üç nəfərin hər birində ən azı iki ziddiyyət var.`};
}
