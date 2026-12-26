// Sərgi zalının həndəsəsi — DOM və three.js yoxdur (Node testi: tests/js/science_room_gallery.test.js).
// Zal əyilən, döngəsi və dairəvi salonu olan dəhlizdir: s — orta xətt boyunca məsafə (m), side −1 sol / +1 sağ divar.

export const EYE = 1.62;
const STEP = 0.25, GAP = 1.25, START = 3.2, TAIL = 5, MIN_LENGTH = 22, TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Zalın formaları. half — yarım en, wall — əsər asılan divarın hündürlüyü, top — tavanın ən uca yeri,
 * heading(s) — orta xəttin istiqaməti (|bucaq| < 90°, ona görə zal öz üstünə qayıtmır), bays — əsərlər tağ aralarında cüt-cüt asılır,
 * rest — neçə aralıqdan bir əsərsiz (vitrin, pəncərə üçün) aralıq gəlir; 0 — heç vaxt; turn — döngənin bucağı və orta xətt üzrə radiusu.
 */
export const FORMS = {
    wave: {half: 3.3, wall: 4.3, top: 4.3, bays: false, turn: [1.3, 7], heading: s => 0.42 * Math.sin((TAU * s) / 46)},
    vault: {half: 3.7, wall: 3.75, top: 6.5, bays: true, rest: 2, turn: [Math.PI / 2, 6.6], heading: () => 0},
    hex: {half: 3.5, wall: 3.45, top: 4.6, bays: true, rest: 2, turn: [Math.PI / 3, 7.2], heading: s => 0.92 * Math.sin((TAU * s) / 74)},
    rotunda: {half: 3.7, wall: 3.95, top: 5.7, bays: true, rest: 2, turn: [Math.PI / 2, 6.8], heading: () => 0},
    museum: {half: 3.7, wall: 4.4, top: 5.9, bays: true, rest: 2, turn: [Math.PI / 2, 6.7], heading: () => 0},
    memorial: {half: 3.6, wall: 4.3, top: 6.2, bays: true, rest: 0, turn: [Math.PI / 2, 6.6], heading: () => 0},
};
export const formOf = id => FORMS[id] || FORMS.wave;

/** Sağ divarın profili (döşəmədən tavanın ortasına): [[yana, hündürlük], …]. Sol tərəf bunun güzgüsüdür. */
export function profile(form) {
    const {half, wall, top} = formOf(form);
    if (form === "hex") return [[half - 0.75, 0], [half, 0.62], [half, 1.4], [half, 2.6], [half, wall], [1.9, top], [0, top]];
    if (form === "memorial") return [[half, 0], [half, 0.4], [half, 1.4], [half, 2.9], [half, wall], [1.7, top], [0, top]];
    if (form === "rotunda" || form === "museum") {              // divardan tavana yumşaq keçid, ortada düz işıqlıq
        const bend = form === "museum" ? 1.2 : 1.8, out = [[half, 0], [half, 0.4], [half, 1.4], [half, 2.7]];
        for (let i = 0; i <= 8; i++) { const a = (i / 16) * Math.PI; out.push([half - bend * (1 - Math.cos(a)), wall + (top - wall) * Math.sin(a)]); }
        return [...out, [0, top]];
    }
    if (form === "vault") {                                     // iki mərkəzli çatma tağ
        const c = 1.1, R = half + c, end = Math.acos(c / R), k = (top - wall) / (R * Math.sin(end)), out = [[half, 0], [half, 0.4], [half, 1.4], [half, 2.7]];
        for (let i = 0; i <= 12; i++) { const a = (i / 12) * end; out.push([R * Math.cos(a) - c, wall + R * Math.sin(a) * k]); }
        return out;
    }
    return [[half, 0], [half, 0.35], [half, 1.3], [half, 2.9], [half, wall]];
}

/**
 * Zalın yolu. features — arrange() verən hissələr: {kind: "turn", from, to, angle} döngə, {kind: "round", from, to, c, r} dairəvi salon.
 * at(s) → {x, z, a} (a — istiqamət bucağı; irəli = (sin a, −cos a)). Salonda yol düz gedir, divar isə həqiqi çevrədir.
 */
export function createPath(length, form = "wave", features = []) {
    const {heading: base, half, wall} = formOf(form), count = Math.ceil(length / STEP) + 1, xs = new Float64Array(count), zs = new Float64Array(count);
    /** Zalın öz əyriliyi hissənin içində dayanır, döngə isə bucağı artırır. */
    function heading(s) {
        let u = s, extra = 0;
        for (const f of features) {
            if (s <= f.from) break;
            const share = Math.min(1, (s - f.from) / (f.to - f.from));
            u -= (f.to - f.from) * share; extra += (f.angle || 0) * share;
        }
        return base(u) + extra;
    }
    for (let i = 1; i < count; i++) {
        const a = heading((i - 0.5) * STEP);
        xs[i] = xs[i - 1] + Math.sin(a) * STEP;
        zs[i] = zs[i - 1] - Math.cos(a) * STEP;
    }
    function at(s) {
        const f = clamp(s, 0, length) / STEP, i = Math.min(count - 2, Math.floor(f)), k = f - i;
        return {x: xs[i] + (xs[i + 1] - xs[i]) * k, z: zs[i] + (zs[i + 1] - zs[i]) * k, a: heading(clamp(s, 0, length))};
    }
    /** Orta xəttdən yana lat metr (sağa müsbət). */
    function point(s, lat = 0) {
        const p = at(s);
        return {x: p.x + Math.cos(p.a) * lat, z: p.z + Math.sin(p.a) * lat, a: p.a};
    }
    const roundAt = s => features.find(f => f.kind === "round" && s > f.from + 0.01 && s < f.to - 0.01);
    /** Bu yerdə salon dəhlizdən neçə dəfə enlidir (dəhlizdə 1). */
    const spread = s => { const f = roundAt(s); return f ? Math.max(half, Math.sqrt(Math.max(0, f.r ** 2 - (s - f.c) ** 2))) / half : 1; };
    /** Dəhliz ölçüsü ilə verilən lat salonda divarla birlikdə genişlənir; tavan da eyni nisbətdə qalxıb günbəz olur. */
    const wide = (s, lat) => point(s, lat * spread(s)), high = (s, y) => (y <= wall ? y : wall + (y - wall) * spread(s));
    /** Divardan `out` metr aralı xətt (rels, karniz): dəhlizdə düz, salonda çevrə. */
    const inset = (s, out) => { const f = roundAt(s); return f ? Math.max(half - out, Math.sqrt(Math.max(0, (f.r - out) ** 2 - (s - f.c) ** 2))) : half - out; };
    /** Divardakı nöqtə: out — divardan aralıq, x — divar boyu, baxana görə sağa; ry — üzü zala baxan lövhənin bucağı. */
    function onWall(s, side, out = 0, x = 0) {
        const f = roundAt(s);
        if (!f) { const p = point(s - side * x, side * (half - out)); return {...p, ry: -p.a - (side * Math.PI) / 2}; }
        const t = Math.asin(clamp((s - f.c) / f.r, -1, 1)) - (side * x) / f.r, p = point(f.c + (f.r - out) * Math.sin(t), side * (f.r - out) * Math.cos(t));
        return {...p, ry: -p.a - side * (Math.PI / 2 - t)};
    }
    /** Səthləri qurmaq üçün kəsiklər: dəhlizdə `step` metrdən bir, döngədə sıx, salonda çevrə boyu bərabər. */
    function samples(step) {
        const out = [0], line = (to, d) => { const from = out.at(-1), n = Math.max(1, Math.ceil((to - from) / d)); for (let i = 1; i <= n; i++) out.push(from + ((to - from) * i) / n); };
        for (const f of features) {
            if (f.from > out.at(-1)) line(f.from, step);
            if (f.kind === "turn") { line(f.to, Math.min(step, 0.5)); continue; }
            const end = Math.asin((f.to - f.c) / f.r);
            for (let i = 1; i < 30; i++) out.push(f.c + f.r * Math.sin(end * (i / 15 - 1)));
            out.push(f.to);
        }
        if (length > out.at(-1)) line(length, step);
        return out;
    }
    function nearest(x, z) {
        let best = 0, bestD = Infinity;
        for (let i = 0; i < count; i++) {
            const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2;
            if (d < bestD) { bestD = d; best = i; }
        }
        return clamp(best * STEP, 0, length);
    }
    return {length, features, at, point, nearest, spread, wide, high, inset, onWall, samples, roundAt};
}

/** Divardakı ölçü (m): həqiqi ölçü oxunaqlı hədlərə salınır, nisbət dəyişmir. */
export function wallSize(widthCm, ratio) {
    const r = clamp(Number(ratio) || 1, 0.2, 5);
    let w = clamp((Number(widthCm) || 90) / 100, 0.3, 4);
    const small = 1.05 / Math.max(w, w * r);
    if (small > 1) w *= small;                                  // çox kiçik iş görünsün
    const big = Math.min(3.4 / w, 2.3 / (w * r));
    if (big < 1) w *= big;                                      // çox böyük iş divara sığsın
    return {w, h: w * r};
}

const REST = 3.4, SPARE = 4.6, NOOK = 1.9;                      // əsərsiz aralıqların eni, m
/**
 * Dar (şaquli) ekranda girişin uzunluğu: divarlar yalnız uzaqdan kadra düşür, ona görə ilk əsərlər irəlidə asılır və
 * zal açılan kimi görünür (sahib 2026-12-25: girişdə həmişə Heydər Əliyev və İlham Əliyev görünsün).
 */
export const leadFor = (aspect, fovDeg, half) => (aspect >= 1 ? 0 : clamp(half / (Math.tan((fovDeg * Math.PI) / 360) * Math.max(0.3, aspect)) - 2.2, 0, 14));
/** Növbəti hissə: salon və döngə növbələşir, döngələr bir sağa, bir sola — zal öz üstünə qayıtmır. */
function router(form) {
    const {half, turn: [angle, radius]} = formOf(form), gap = form === "memorial" ? 2 : 1.4;
    let step = 0, sign = 1;
    function turn(from) {
        const f = {kind: "turn", from, to: from + angle * radius, angle: angle * sign}; sign = -sign;
        return {feature: f, take: 0, spots: [], niche: {s: (f.from + f.to) / 2, side: -Math.sign(f.angle), w: NOOK, turn: true, out: 0.06}};
    }
    /** Salonun divarında tərəf başına üç əsərə qədər asılır; radius əsərlərin eninə görə seçilir. */
    function round(from, sizes, next) {
        const mine = {"-1": [], 1: []};
        for (let i = 0; i < 6 && next + i < sizes.length; i++) mine[i % 2 ? 1 : -1].push(next + i);
        const need = side => mine[side].reduce((sum, i) => sum + sizes[i].w + gap, gap), arc = r => 2 * r * Math.acos(half / r);
        let r = 6.8;
        while (r < 12 && arc(r) < Math.max(need(-1), need(1))) r += 0.2;
        const c = from + Math.sqrt(r * r - half * half), spots = [];
        for (const side of [-1, 1]) {
            const free = (arc(r) - mine[side].reduce((sum, i) => sum + sizes[i].w, 0)) / (mine[side].length + 1);
            let along = -arc(r) / 2;
            for (const i of mine[side]) {
                const t = (along + free + sizes[i].w / 2) / r, slab = (sizes[i].w + 1.56) / 2;
                along += free + sizes[i].w;
                spots.push({index: i, side, s: c + r * Math.sin(t), round: {c, r, t}, out: form === "memorial" ? (slab * slab) / (2 * r) : 0});
            }
        }
        return {feature: {kind: "round", from, to: 2 * c - from, c, r}, take: spots.length, spots: spots.sort((a, b) => a.index - b.index), niche: null};
    }
    return (from, sizes, next) => (step++ % 2 === 0 && sizes.length - next >= 4 ? round(from, sizes, next) : turn(from));
}
/**
 * Əsərləri iki divara düzür: {spots: [{index, s, side, w, h, y}], length, ribs: [s…], niches: [{s, side, w}], features}. Solda əvvəl sərginin giriş lövhəsi durur.
 * Tağlı formalarda hər aralıqda sol və sağ divarda bir əsər olur, tağ heç vaxt əsərin üstünə düşmür.
 * niches — divarın əsər, etiket və tağ olmayan boş yerləri (bəzək yalnız ora qoyulur).
 */
export function arrange(works, form = "wave", lead = 0) {
    const from = START + lead;
    const {wall, bays, rest} = formOf(form), sizes = works.map(w => wallSize(w.width_cm, w.ratio)), niches = [], features = [], route = router(form);
    const spot = (index, side, s) => ({index, s, side, ...sizes[index], y: clamp(1.62, sizes[index].h / 2 + 0.45, wall - sizes[index].h / 2 - 0.3)});
    if (bays) {
        const spots = [], ribs = [from - 0.6], every = works.length > 24 ? rest * 2 : rest;
        let s = ribs[0], next = 0, since = 0;
        const empty = size => { for (const side of [-1, 1]) niches.push({s: s + size / 2, side, w: size - 0.9}); s += size; ribs.push(s); };
        for (let bay = 0; bay === 0 || next < works.length; bay++) {
            const pair = bay ? [[next, -1], [next + 1, 1]] : [[next, 1]], here = pair.filter(p => p[0] < works.length);
            const size = Math.max(bay ? 0 : 2.4, ...here.map(p => sizes[p[0]].w)) + 2.1;
            here.forEach(([index, side]) => spots.push(spot(index, side, s + size / 2)));
            if (here.length < pair.length) niches.push({s: s + size / 2, side: 1, w: size - 0.9});
            next += here.length; s += size; ribs.push(s);
            if (bay && ++since === (features.length ? 3 : 2) && next < works.length) {      // düz hissə uzun getmir: salon və ya döngə
                const part = route(s, sizes, next);
                features.push(part.feature); if (part.niche) niches.push(part.niche);
                part.spots.forEach(p => spots.push({...spot(p.index, p.side, p.s), round: p.round, out: p.out}));
                next += part.take; s = part.feature.to; ribs.push(s); since = 0;
            } else if (every && bay && bay % every === 0 && next < works.length) empty(REST);
        }
        while (s + TAIL < MIN_LENGTH) empty(SPARE);
        return {spots, ribs, niches, features, length: s + TAIL, intro: (ribs[0] + ribs[1]) / 2};
    }
    const cursor = {"-1": from + 4, 1: from}, hung = {"-1": 0, 1: 0};
    // Etiket baxana görə sağdadır: sol divarda əsərdən sonra, sağ divarda növbəti əsərdən əvvəl yer tutur.
    const nook = side => { niches.push({s: cursor[side] - GAP + (side < 0 ? 0.75 : 0.1) + NOOK / 2, side, w: NOOK}); cursor[side] += NOOK - 0.3; };
    const spots = [];
    for (let index = 0, since = 0; index < works.length;) {
        const {w} = sizes[index], side = cursor[-1] <= cursor[1] ? -1 : 1, s = cursor[side] + w / 2;
        cursor[side] = s + w / 2 + GAP;
        if (++hung[side] % 4 === 0) nook(side);
        spots.push(spot(index++, side, s));
        if (++since < (features.length ? 8 : 5) || index >= works.length) continue;
        const part = route(Math.max(cursor[-1], cursor[1]) + 0.3, sizes, index);
        features.push(part.feature); if (part.niche) niches.push(part.niche);
        part.spots.forEach(p => spots.push({...spot(p.index, p.side, p.s), round: p.round, out: p.out}));
        index += part.take; since = 0; cursor[-1] = cursor[1] = part.feature.to + 0.9;
    }
    const length = Math.max(MIN_LENGTH, cursor[-1] + TAIL, cursor[1] + TAIL);
    for (const side of [-1, 1]) for (let s = cursor[side] + 0.9; s < length - 4.5; s += 4.4) niches.push({s, side, w: NOOK});
    // Hündür əsərə baxanda kamera əks divara yaxınlaşır: orada bəzək qoyulmur.
    const back = n => !n.turn && spots.some(p => !p.round && p.side !== n.side && Math.abs(p.s - n.s) < 2.6 && 2 * FORMS.wave.half - Math.max(p.h * 2.4, p.w * 1.3) < 1.1);
    return {spots, ribs: [], features, niches: niches.filter(n => !back(n)), length, intro: 5.2 + lead};
}

/** Əsərin qarşısında durmaq: {s, lat, yaw} — yaw orta xəttin istiqamətinə nisbətən. */
export function stand(spot, fovDeg, aspect, half = FORMS.wave.half) {
    const t = Math.tan((fovDeg * Math.PI) / 360);
    const need = Math.max(spot.h / (2 * t * 0.66), spot.w / (2 * t * aspect * 0.8));
    if (spot.round) {                                           // salonda baxan mərkəz tərəfdə durur, üzü çevrənin divarına dikdir
        const {c, r, t: turn} = spot.round, distance = clamp(need, 1.3, r - 2.4), reach = r - distance;
        return {s: c + reach * Math.sin(turn), lat: spot.side * reach * Math.cos(turn), yaw: spot.side * (Math.PI / 2 - turn), distance};
    }
    const distance = clamp(need, 1.3, 2 * half - 0.5);
    return {s: spot.s, lat: spot.side * (half - distance), yaw: (spot.side * Math.PI) / 2, distance};
}

/** Tapılan sıra: boş olmayan siyahıda dövrə vurur. */
export const step = (index, delta, count) => (count ? (((index + delta) % count) + count) % count : -1);
