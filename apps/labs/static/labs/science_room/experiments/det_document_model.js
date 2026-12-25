// Saxta sənəd: işin qurulması (seed), mürəkkəbin nazik təbəqədə ayrılması (Rf), yan işığın kölgəsi, xəttin ölçüləri, rəy. DOM yoxdur.
export function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
function shuffle(r, a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

export const YEAR = 1931;                                                        // vərəqdə yazılan il
const DYE = {blue: ["#2f5fb8", 0.35], violet: ["#7a3fa8", 0.56], rose: ["#d8477e", 0.71], cyan: ["#169ab0", 0.07], green: ["#3f9a5a", 0.46], yellow: ["#d8a92a", 0.84]};
/** Uydurma mürəkkəb kitabxanası: hansı ildən buraxılır, hansı boyalardan ibarətdir. */
export const INKS = [{id: "q29", name: "Qaranquş-29", year: 1929, dyes: ["blue", "violet"]}, {id: "d48", name: "Dəniz-48", year: 1948, dyes: ["blue", "rose"]}, {id: "z57", name: "Zirvə-57", year: 1957, dyes: ["cyan", "violet", "rose"]}, {id: "s65", name: "Şəfəq-65", year: 1965, dyes: ["cyan", "green", "yellow"]}];
export const ink = id => INKS.find(i => i.id === id);
const NAMES = ["Kamil", "Murad", "Tahir", "Nadir", "Rəhim", "Səlim"], PRIZES = ["qızıl saat", "gümüş kompas", "köhnə kitab", "dəri çanta"], PEOPLE = ["Aydın T.", "Mələk S.", "Zaur N.", "Pərvin K.", "Emin H.", "Solmaz R."], JOBS = ["xəritəçi", "anbardar", "bələdçi"];
export function makeCase(seed) {
    const r = rng(seed * 5 + 11), kind = pick(r, [1, 3, 4]), [n1, n2, n3] = shuffle(r, NAMES), [p1, p2] = shuffle(r, PRIZES), was = kind === 3 ? p1 : n1, now = kind === 3 ? p2 : n2;
    const lines = [["Tarix: ", "14 may 1931"], ["Mağaranı tapan: ", kind === 1 ? now : kind === 4 ? n3 : n1], ["Dərinlik: ", "38 metr, üç zal"], ["Mükafat: ", kind === 3 ? now : p1], ["Şahid: ", kind === 4 ? now : n3]];
    const slant = 8 + Math.round(r() * 14), asc = 1.55 + 0.05 * Math.round(r() * 3), up = r() < 0.5, writer = Math.floor(r() * 3), forms = [{slant, asc}, {slant: slant + (r() < 0.5 ? 1 : -1), asc: asc + 0.65}, {slant: slant > 14 ? slant - 12 : slant + 12, asc: asc + (up ? 0.05 : -0.05)}], rest = shuffle(r, [1, 2]), order = [0, 1, 2].map(i => (i === writer ? 0 : rest.pop()));
    const hand = {slant: slant + (r() < 0.5 ? 1.5 : -1.5), asc: Math.round((asc + (up ? -0.04 : 0.04)) * 100) / 100, w: 1};      // şübhəli söz: eyni əl, amma bir az fərqli
    const names = shuffle(r, PEOPLE), locker = 12 + Math.floor(r() * 80), pal = (writer + 1 + Math.floor(r() * 2)) % 3, third = locker > 50 ? locker - 17 : locker + 17;
    return {seed, kind, was, now, lines, inkOld: "q29", inkNew: pick(r, ["d48", "z57", "s65"]), writer, locker, hand, shift: Math.round((r() - 0.5) * 4) / 100, clerk: {slant: slant > 14 ? 3 : 26, asc: 1.9, w: 1},
        people: order.map((f, i) => ({name: names[i], job: JOBS[i], slant: forms[f].slant, asc: Math.round(forms[f].asc * 100) / 100, w: [1, 0.92, 1.08][f], locker: i === writer || i === pal ? locker : third}))};
}
/** Sıra sayı şəkilçisi: 1-ci, 3-cü, 1929-cu. */
export const ord = n => `${n}-${n % 10 ? ["", "ci", "ci", "cü", "cü", "ci", "cı", "ci", "ci", "cu"][n % 10] : "cu"}`;
const FOLD = {ə: "e", ı: "i", ö: "o", ü: "u", ç: "c", ş: "s", ğ: "g"};            // klaviaturada olmayan hərflər oxunuşa mane olmasın
export const norm = s => String(s ?? "").toLocaleLowerCase("az").replace(/[.,;:!«»"]/g, "").replace(/\s+/g, " ").trim().replace(/[əıöüçşğ]/g, h => FOLD[h]);
export const readOk = (c, s) => norm(s) === norm(c.was);

// ── yan işıq: çökəyin kölgəsi L = h / tan α ─────────────────────────
export const shadow = (h, deg) => h / Math.tan(deg * Math.PI / 180);
/** Çökük yazının görünməsi 0…1: 12°-dən alçaqda tam, dik işıqda itir (kölgə uzunluğuna mütənasib). */
export const visible = deg => Math.max(0, Math.min(1, (shadow(1, deg) - shadow(1, 32)) / (shadow(1, 12) - shadow(1, 32))));

// ── nazik təbəqə xromatoqrafiyası ──────────────────────────────────
export const PLATE = {len: 100, K: 420, lo: 55, hi: 92, tol: 0.02};              // lövhə mm; h² = K·t (kapilyar qalxma); etibarlı cəbhə
export const front = t => Math.min(PLATE.len, Math.sqrt(PLATE.K * Math.max(0, t)));
export const spots = (c, id) => ink(id).dyes.map(d => ({id: d, color: DYE[d][0], rf: Math.round((DYE[d][1] + c.shift) * 1000) / 1000}));
export const lineInk = (c, line) => (line === c.kind ? c.inkNew : c.inkOld);
/** Xətkeşin yerinə (mm) ən yaxın ləkə, Rf fərqi ±0,02-dən çox deyilsə. */
export function readSpot(c, id, mm, h) { if (!(h >= PLATE.lo && h <= PLATE.hi)) return null; const v = mm / h; return spots(c, id).filter(s => Math.abs(s.rf - v) <= PLATE.tol + 1e-9).sort((a, b) => Math.abs(a.rf - v) - Math.abs(b.rf - v))[0] || null; }
/** Eyni lövhədə ölçülmüş Rf-lərə tam uyğun gələn kitabxana mürəkkəbləri. */
export const matchInk = (c, rfs) => INKS.filter(k => { const s = spots(c, k.id); return s.length === rfs.length && s.every(q => rfs.some(v => Math.abs(v - q.rf) <= 0.03)); }).map(k => k.id);

// ── xətt ──────────────────────────────────────────────────────────────
export const HAND = {slant: 2, asc: 0.12};
export const handOk = (h, slant, asc) => Math.abs(h.slant - slant) <= HAND.slant && Math.abs(h.asc - asc) <= HAND.asc + 1e-9;
export const handOf = (c, id) => (id === "q" ? c.hand : c.people[+id[1]]);
/** Ölçülmüş iki yazı eyni əldən çıxa bilərmi? */
export const sameHand = (a, b) => Math.abs(a.slant - b.slant) <= 6 && Math.abs(a.asc - b.asc) <= 0.32;

// ── rəy ───────────────────────────────────────────────────────────────
export const PAPERS = [{id: "all", name: "Bütün vərəq saxtadır"}, {id: "word", name: "Vərəq əsldir, bir söz dəyişdirilib"}, {id: "none", name: "Heç nə dəyişməyib"}];
/** have: {zone, trans, rf, hands, indent}. Cavab dəlilə söykənməlidir; səhvin izahı yalnız ölçülənlərdən gəlir. */
export function report(c, a, have) {
    if (!have.zone || !have.rf || !have.hands || !have.trans) return {ok: false, why: !have.zone ? "Dəyişdirilmiş sətir hələ göstərilməyib." : !have.trans ? "Vərəqin özü yoxlanmayıb: ona alt işıqla baxın." : !have.rf ? "Mürəkkəblərin Rf qiymətləri ölçülməyib." : "Yazı nümunələri ölçülməyib."};
    if (a.paper === "none") return {ok: false, why: "Ziddiyyət: UB-də bir sətrin altında silinmiş yazı var."};
    if (a.paper === "all") return {ok: false, why: "Ziddiyyət: su nişanındakı il 1930-dur, qalan sətirlər də köhnə mürəkkəblədir."};
    if (a.ink !== c.inkNew) return {ok: false, why: "Ziddiyyət: seçdiyiniz mürəkkəbin ləkələri şübhəli zolaqla üst-üstə düşmür."};
    if (a.year !== ink(c.inkNew).year) return {ok: false, why: "İl uyğun deyil: söz mürəkkəbin buraxıldığı ildən əvvəl yazıla bilməz."};
    if (a.who !== c.writer) return {ok: false, why: "Ziddiyyət: bu şəxsin maillik bucağı və ya hündürlük nisbəti şübhəli sözdən fərqlidir."};
    return {ok: true, why: `Vərəq ${ord(YEAR)} ilindir, amma bir söz ən tezi ${ord(a.year)} ildə yazılıb. Yazı ${c.people[a.who].name} nümunəsinə uyğundur.`};
}
