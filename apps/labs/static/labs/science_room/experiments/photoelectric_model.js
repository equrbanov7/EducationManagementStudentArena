// Fotoeffekt təcrübəsinin fizika modeli, məlumat cədvəlləri və elektron hissəcikləri.
//
// Model (Eynşteyn, 1905):
//   E_f = h·f = hc/λ,  hc = 1239,84 eV·nm,  h = 4,1357·10⁻¹⁵ eV·s.
//   Elektron yalnız E_f > φ olduqda çıxır (intensivlikdən asılı deyil).
//   Ek,max = h·f − φ,  U₀ = Ek,max / e,  qırmızı sərhəd λ₀ = hc/φ.
//   Elektronun katod səthinə normal enerjisi Ek = Ek,max·(1 − √u), u ~ U(0,1)
//   (müstəvi katod üçün paylanma): P(Ek > x) = (1 − x/Ek,max)². Buna görə tormozlayıcı
//   gərginlikdə (U < 0) I(U) = I_doy·η₀·(1 − |U|/U₀)² → U = −U₀-da sıfıra toxunaraq düşür.
//   U ≥ 0 olduqda toplama əmsalı η(U) = η₀ + (1 − η₀)(1 − e^(−U/U_s)) → doyma cərəyanı.
//   Doyma cərəyanı fotonların sayına (intensivliyə) mütənasibdir: I_doy = 10 µA·(I%/100)·(şüanın
//   katoda düşən payı)·(filtrin buraxma əmsalı). Ampermetr və hissəciklər eyni qanunu izləyir.
//
// Çıxış işləri (eV): HyperPhysics «Work Functions for Photoelectric Effect» cədvəli
// (Georgia State University; mənbə: CRC Handbook of Chemistry and Physics) — Na 2,28; K 2,30;
// Ca 2,87; Zn 4,33; Cu 4,70; Pt 5,65.
// Filtrlər civə lampasının spektral xətləridir (Millikan təcrübəsi): 577,0; 546,1; 435,8; 404,7; 365,0 nm.

export const HC = 1239.84193;          // eV·nm
export const H_EV = 4.135667696e-15;   // eV·s
export const C_LIGHT = 2.99792458e8;   // m/s
export const I_SAT = 10;               // µA, 100 % intensivlik və tam işıqlanma
export const ETA0 = 0.55;              // U = 0-da anoda çatanların payı
export const U_SAT = 0.7;              // V, doymaya keçid miqyası
export const FILTER_T = 0.8;           // filtrin buraxma əmsalı
export const U_MIN = -5, U_MAX = 5;
export const L_MIN = 100, L_MAX = 850;

export const BENCH = 560;
export const TUBE = {x1: 420, x2: 792, cy: 330, r: 78};
export const CATH = {x: 470, top: 276, bot: 386, w: 14};
export const ANODE = {x: 736, top: 288, bot: 374, w: 10};
export const FACE_X = CATH.x + CATH.w / 2;        // katodun işıqlanan üzü
export const ANODE_X = ANODE.x - ANODE.w / 2;     // anodun üzü
export const GAP = ANODE_X - FACE_X;
export const BEAM_W = 34;
export const LAMP_BOX = {x1: 430, x2: 860, y1: 82, y2: 228};
export const KS = 150;                 // piksel/s · √eV (vizual sürət miqyası)

export const METALS = [
    {id: "Na", name: "Natrium", phi: 2.28, color: "#d8dde4", edge: "#8e99a6"},
    {id: "K", name: "Kalium", phi: 2.30, color: "#d4d2e2", edge: "#8b87a3"},
    {id: "Ca", name: "Kalsium", phi: 2.87, color: "#e4e1d6", edge: "#9b968a"},
    {id: "Zn", name: "Sink", phi: 4.33, color: "#b4c2cf", edge: "#6b7d8f"},
    {id: "Cu", name: "Mis", phi: 4.70, color: "#d98a52", edge: "#8a4a22"},
    {id: "Pt", name: "Platin", phi: 5.65, color: "#ecebe6", edge: "#9a9890"},
];
export const METAL_COLORS = {Na: "#0ea5e9", K: "#8b5cf6", Ca: "#f59e0b", Zn: "#10b981", Cu: "#ea580c", Pt: "#64748b"};

export const FILTERS = [
    {id: "hg577", nm: 577.0, label: "577 nm", name: "sarı"},
    {id: "hg546", nm: 546.1, label: "546 nm", name: "yaşıl"},
    {id: "hg436", nm: 435.8, label: "436 nm", name: "mavi"},
    {id: "hg405", nm: 404.7, label: "405 nm", name: "bənövşəyi"},
    {id: "hg365", nm: 365.0, label: "365 nm", name: "UB"},
];

export const metalById = id => METALS.find(m => m.id === id) || null;
export const filterById = id => FILTERS.find(f => f.id === id) || null;
export const photonEV = nm => HC / nm;
export const freq14 = nm => (C_LIGHT / (nm * 1e-9)) / 1e14;   // ×10¹⁴ Hz
export const H14 = H_EV * 1e14;                               // eV / (10¹⁴ Hz)

/** Anoda çatan elektronların payı (U — anodun katoda nəzərən gərginliyi, K — Ek,max eV). */
export function collected(U, K) {
    if (K <= 0) return 0;
    if (U >= 0) return ETA0 + (1 - ETA0) * (1 - Math.exp(-U / U_SAT));
    const x = -U / K;
    return x >= 1 ? 0 : ETA0 * (1 - x) * (1 - x);
}

/** Fotocərəyan, µA. o: {phi|null, nm, pct, hit, filter(bool), U}. */
export function photocurrent(o) {
    if (o.phi == null || !(o.hit > 0) || !(o.pct > 0)) return 0;
    const K = photonEV(o.nm) - o.phi;
    if (K <= 0) return 0;
    return I_SAT * (o.pct / 100) * o.hit * (o.filter ? FILTER_T : 1) * collected(o.U, K);
}

/** Lampanın burnu və istiqaməti. */
export function lampNose(l) {
    const c = Math.cos(l.ang), s = Math.sin(l.ang);
    return {x: l.x + c * 62, y: l.y + s * 62, c, s};
}
export const aimAngle = l => Math.atan2((CATH.top + CATH.bot) / 2 - l.y, FACE_X - l.x);

/** Şüa katodun üzünə düşürmü: {frac, y0, y1 (işıqlanan hissə), end {x,y}}. */
export function beamOnCathode(l) {
    const n = lampNose(l);
    const reach = n.s > 0.01 ? Math.min(1500, (BENCH - n.y) / n.s) : 1500;   // şüa masada bitir
    const far = {x: n.x + n.c * reach, y: n.y + n.s * reach};
    if (n.c > -0.05) return {frac: 0, end: far, n};
    const t = (FACE_X - n.x) / n.c;
    if (t <= 0) return {frac: 0, end: far, n};
    const yHit = n.y + n.s * t;
    const fp = BEAM_W / Math.abs(n.c);
    const y0 = Math.max(yHit - fp / 2, CATH.top), y1 = Math.min(yHit + fp / 2, CATH.bot);
    const frac = Math.max(0, y1 - y0) / fp;
    const onPlate = yHit > CATH.top - fp / 2 && yHit < CATH.bot + fp / 2;
    return {frac, y0, y1, n, end: onPlate ? {x: FACE_X, y: yHit, onPlate: frac > 0} : far};
}

// ── elektronlar ─────────────────────────────────────────────────────────
const MAX_E = 180;
export function createElectrons() {
    const list = [];
    let acc = 0, flash = 0;
    const top = TUBE.cy - TUBE.r + 8, bot = TUBE.cy + TUBE.r - 8;
    const sys = {
        z: 18, list,
        get flash() { return flash; },
        clear() { list.length = 0; acc = 0; },
        /** dt — simulyasiya addımı, rate — saniyədə elektron, K — Ek,max, U — gərginlik; onSpawn/onHit — hadisələr. */
        step(dt, {rate, K, U, y0, y1, onSpawn, onHit}) {
            flash = Math.max(0, flash - dt * 4);
            if (!dt) return;
            if (rate > 0 && K > 0) {
                acc += rate * dt;
                while (acc >= 1) {
                    acc -= 1;
                    if (list.length < MAX_E) { const p = spawn(K, U, y0, y1); list.push(p); onSpawn?.(p); }
                }
            } else acc = 0;
            const A = (KS * KS * U) / (2 * GAP);
            for (let i = list.length - 1; i >= 0; i--) {
                const p = list[i];
                p.age += dt;
                p.vx += A * dt;
                p.x += p.vx * dt; p.y += p.vy * dt;
                let dead = p.age > 9 || p.x < FACE_X - 1;
                if (p.x >= ANODE_X && p.y > ANODE.top - 6 && p.y < ANODE.bot + 6) { dead = true; flash = Math.min(1, flash + 0.25); onHit?.(p); }
                if (p.y < top || p.y > bot || p.x > TUBE.x2 - 10) dead = true;
                if (dead) list.splice(i, 1);
            }
        },
        draw(g) {
            if (!list.length) return;
            g.save();
            g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineWidth = 2.4;
            for (const p of list) {
                const v = Math.min(1, Math.abs(p.vx) / 420);
                g.strokeStyle = `rgba(56,189,248,${0.16 + 0.34 * v})`;      // qısa iz: sürət vektorunun əksinə
                g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(Math.max(FACE_X, p.x - p.vx * 0.05), p.y - p.vy * 0.05); g.stroke();
                g.fillStyle = `rgba(14,165,233,${0.22 + 0.2 * v})`;
                g.beginPath(); g.arc(p.x, p.y, 4.2, 0, 6.283); g.fill();
                g.fillStyle = "#0369a1";
                g.beginPath(); g.arc(p.x, p.y, 1.9, 0, 6.283); g.fill();
            }
            g.restore();
        },
    };
    function spawn(K, U, y0, y1) {
        const KE = K * (1 - Math.sqrt(Math.random())) + 0.012;
        let vx = KS * Math.sqrt(KE);
        let vy = (Math.random() - 0.5) * 30;
        let wall = false;
        if (U >= 0) wall = Math.random() > collected(U, K);
        else if (KE > -U) wall = Math.random() > ETA0;
        if (wall) { vy = (Math.random() < 0.5 ? -1 : 1) * (80 + Math.random() * 90); vx *= 0.55; }
        return {x: FACE_X + 1, y: y0 + Math.random() * Math.max(1, y1 - y0), vx, vy, age: 0};
    }
    return sys;
}
