// «Mərkəzi Bank kreslosu» modeli (saf JS). Uydurma ölkə, rüblük sadələşdirilmiş Yeni Keynsçi model:
//   buraxılış fərqi:  y(t) = 0,72·y(t−1) − 0,22·[i(t−1) − πᵉ(t−1) − r*] + şok_y            (İS əyrisi, 1 rüb gecikmə)
//   inflyasiya:       π(t) = 0,45·π(t−1) + 0,55·πᵉ(t−1) + 0,22·y(t−1) + şok_π              (Fillips əyrisi)
//   gözləntilər:      πᵉ(t) = c·π* + (1 − c)·[0,6·π(t) + 0,4·πᵉ(t−1)],  c — etimad (0…0,9)
//   etimad:           inflyasiya hədəfə yaxındırsa və ya sürətlə azalırsa artır, uzaqda azalır.       Oken: u = 6 − 0,5·y.
// Hamısı illik faizlədir. π* = 4 %, neytral real faiz r* = 3 %, uçot dərəcəsi 0 %-dən aşağı düşmür.

export const PI_STAR = 4, R_STAR = 3, I_MAX = 24, QUARTERS = 16, U_STAR = 6;
const A = 0.72, B = 0.22, W = 0.45, K = 0.22;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const SCENARIOS = {
    calm: {label: "Sakit dövr", start: {pi: 9, y: 2.5, e: 8, c: 0.25, i: 9}, y: {}, pi: {},
        brief: "İnflyasiya hədəfdən yuxarıdır, iqtisadiyyat bir az qızıb."},
    oil: {label: "Neft ucuzlaşdı", start: {pi: 4, y: 0.4, e: 4, c: 0.6, i: 7}, y: {2: -2.4, 3: -1.6, 4: -0.8}, pi: {2: 1.6, 3: 1.4, 4: 0.6},
        news: {2: "Neft kəskin ucuzlaşdı: ixrac gəliri azalır, valyuta ucuzlaşır"}, brief: "Neft ixracından asılı ölkədə gəlir azalır, idxal bahalaşır."},
    imports: {label: "İdxal inflyasiyası", start: {pi: 4, y: 0, e: 4, c: 0.6, i: 7}, y: {3: -0.5}, pi: {2: 2.4, 3: 2, 4: 1.2},
        news: {2: "Dünya bazarında ərzaq və yanacaq bahalaşdı"}, brief: "Qiymətlər xaricdən gələn səbəblə artır."},
    boom: {label: "Tələbat bumu", start: {pi: 4, y: 0.5, e: 4, c: 0.6, i: 7}, y: {2: 1.6, 3: 1.6, 4: 1.2, 5: 0.6}, pi: {},
        news: {2: "Kredit bumu: mağazalarda və tikintidə canlanma"}, brief: "Əhali çox xərcləyir, iqtisadiyyat qızır."},
    high: {label: "Yüksək inflyasiya", start: {pi: 14, y: 1, e: 12, c: 0.12, i: 14}, y: {}, pi: {},
        brief: "İnsanlar qiymət artımına öyrəşib, banka etimad azdır."},
    zero: {label: "Sıfır həddi", start: {pi: 1.2, y: -4.5, e: 1.6, c: 0.3, i: 3}, y: {1: -2, 2: -1.6, 3: -0.8}, pi: {},
        news: {1: "Böhran dərinləşir: müəssisələr sifariş tapmır"}, brief: "Tələb çöküb, dərəcəni sıfırdan aşağı salmaq olmur."},
};

/** Kiçik sabit səs-küy: eyni ssenari həmişə eyni gedir. */
const jitter = (t, k) => 0.16 * Math.sin(t * 12.9898 + k * 78.233);

export function startState(id) {
    const s = SCENARIOS[id].start;
    return {t: 0, pi: s.pi, y: s.y, e: s.e, c: s.c, i: s.i};
}
export function step(state, rate, id) {
    const sc = SCENARIOS[id], t = state.t + 1, i = clamp(rate, 0, I_MAX);
    const y = clamp(A * state.y - B * (i - state.e - R_STAR) + (sc.y[t] || 0) + jitter(t, 1), -15, 12);
    const pi = clamp(W * state.pi + (1 - W) * state.e + K * state.y + (sc.pi[t] || 0) + jitter(t, 2), -8, 40);
    const near = Math.abs(pi - PI_STAR);
    const c = clamp(state.c + (near < 1 ? 0.06 : state.pi - pi > 0.4 ? 0.05 : near > 3 ? -0.04 : 0), 0, 0.9);
    const e = c * PI_STAR + (1 - c) * (0.6 * pi + 0.4 * state.e);
    return {t, pi, y, e, c, i};
}
/** Teylor qaydası: i = r* + π + 0,5(π − π*) + 0,5·y (0 %-dən aşağı deyil). */
export const taylor = s => clamp(R_STAR + s.pi + 0.5 * (s.pi - PI_STAR) + 0.5 * s.y, 0, I_MAX);
export const loss = s => (s.pi - PI_STAR) ** 2 + s.y ** 2;
export const unemployment = s => Math.max(0.5, U_STAR - 0.5 * s.y);

/** Dərəcələr siyahısı ilə bütün yol (0-cı rüb daxil). */
export function simulate(id, rates) {
    const path = [startState(id)];
    for (const r of rates) path.push(step(path[path.length - 1], r, id));
    return path;
}
export function taylorPath(id, n = QUARTERS) {
    const path = [startState(id)];
    for (let k = 0; k < n; k++) path.push(step(path[k], taylor(path[k]), id));
    return path;
}
export const totalLoss = path => path.slice(1).reduce((s, x) => s + loss(x), 0);
export const meanLoss = path => (path.length > 1 ? totalLoss(path) / (path.length - 1) : 0);

/** Son böyük (≥ 2 bənd) dərəcə dəyişikliyi və onun təsiri: faktiki yol − «dəyişməsəydik» yolu. */
export function impulse(id, rates, horizon = 10) {
    const start = SCENARIOS[id].start.i;
    let k = -1;
    for (let j = 0; j < rates.length; j++) if (Math.abs(rates[j] - (j ? rates[j - 1] : start)) >= 2 - 1e-9) k = j;
    if (k < 0) return null;
    const before = k ? rates[k - 1] : start, d = rates[k] - before;
    const ext = [...rates.slice(0, k + 1), ...Array(horizon).fill(rates[k])], alt = [...rates.slice(0, k), ...Array(horizon + 1).fill(before)];
    const a = simulate(id, ext), b = simulate(id, alt), y = [], pi = [];
    for (let q = 0; q <= horizon; q++) { y.push((a[k + q].y - b[k + q].y) / d); pi.push((a[k + q].pi - b[k + q].pi) / d); }
    return {k, d, seen: rates.length - k, y, pi};
}
/** İmpuls əyrisindən: buraxılışa ilk təsir neçə rüb sonra, inflyasiyaya ilk hiss olunan təsir neçə rüb sonra. */
export function lags(im) {
    const first = list => list.findIndex(v => Math.abs(v) >= 0.02);
    return {y: first(im.y), pi: first(im.pi)};
}
/** Qurban nisbəti: itirilən illik buraxılış (faiz-bənd) / inflyasiyanın azalması. */
export function sacrifice(path) {
    const lost = path.slice(1).reduce((s, x) => s + Math.max(0, -x.y), 0) / 4, drop = path[0].pi - path[path.length - 1].pi;
    return drop > 0.5 ? lost / drop : null;
}
export const tail = (path, n, ok) => path.length > n && path.slice(-n).every(ok);

export const checks = {
    soft: (id, path) => id === "calm" && path.length <= 15 && tail(path, 4, s => Math.abs(s.pi - PI_STAR) <= 1 && Math.abs(s.y) <= 1),
    boom: (id, path) => id === "boom" && path.length > 10 && path.slice(1, 11).every(s => s.pi <= 4.7) && Math.abs(path[10].y) <= 1,
    disinflation: (id, path) => id === "high" && path.length <= 10 && tail(path, 2, s => s.pi <= 5) && sacrifice(path) <= 0.5,
    zero: (id, path) => id === "zero" && path.length > 1 && path.length - 1 <= 9 && path.at(-1).pi >= 3 && path.at(-1).y >= -0.5,
    better: (id, path) => id === "oil" && path.length > QUARTERS && totalLoss(path) <= 0.8 * totalLoss(taylorPath(id)),
};

/** Qəzet başlığı: hadisə, yoxsa ən nəzərəçarpan dəyişiklik. */
export function headline(id, path) {
    const s = path[path.length - 1], p = path[path.length - 2];
    const sc = SCENARIOS[id];
    if (!p) return {title: `${sc.label}: yeni sədr işə başladı`, sub: sc.brief};
    if (sc.news?.[s.t]) return {title: sc.news[s.t], sub: "Mərkəzi Bankın cavabı gözlənilir."};
    const di = s.i - p.i, dpi = s.pi - p.pi;
    const sub = Math.abs(di) < 0.01 ? "Uçot dərəcəsi dəyişmədi." : di > 0 ? "Uçot dərəcəsi qalxdı: kredit bahalaşır." : "Uçot dərəcəsi endirildi: kredit ucuzlaşır.";
    if (s.y < -4) return {title: "Zavodlar növbələri ixtisar edir, işsizlik artır", sub};
    if (s.pi < 0) return {title: "Qiymətlər düşür, alıcılar gözləyir: deflyasiya təhlükəsi", sub};
    if (s.i === 0 && s.y < -1) return {title: "Dərəcə sıfırdadır: bankın əlində nə qaldı?", sub};
    if (s.pi > 10) return {title: dpi < -0.3 ? "Qiymət artımı yavaşıyır, amma hələ ikirəqəmlidir" : "Bazarda qiymətlər hər həftə dəyişir", sub};
    if (dpi > 0.8) return {title: "Qiymətlər sürətlə bahalaşır", sub};
    if (s.y > 2.5) return {title: "Tikinti bumu: ustalar növbə ilə işləyir", sub};
    if (s.y < -1.5) return {title: "Mağazalar boşalır, sahibkarlar narahatdır", sub};
    if (Math.abs(s.pi - PI_STAR) < 1 && Math.abs(s.y) < 1) return {title: "İnflyasiya hədəfdə, iş yerləri sabitdir", sub};
    if (dpi < -0.4) return {title: "Qiymət artımı yavaşıyır", sub};
    return {title: s.pi > PI_STAR ? "İnflyasiya hədəfdən yuxarı qalır" : "İnflyasiya hədəfdən aşağıdır", sub};
}

/** Qiymət səbəti (indeks, 0-cı rüb = 100): illik inflyasiyanın dörddə biri hər rüb toplanır. */
export const basket = path => path.slice(1).reduce((p, s) => p * (1 + s.pi / 400), 100);
