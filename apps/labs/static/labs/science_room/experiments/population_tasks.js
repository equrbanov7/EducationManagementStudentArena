// Yırtıcı və şikar — tapşırıqlar və məlumatın təhlili (gündəlik tarix: [gün, R, F, ot %]).
//   detectCycle: 7 günlük sürüşkən ortalama ilə dovşan piki → ondan sonra tülkü piki → dovşanların ≥ 50 % çöküşü.
//   lagEstimate: R(t) və F(t+L) arasında çarpaz korrelyasiya; ən böyük korrelyasiya verən L — tülkünün gecikməsi.
import {nth} from "../shared/nth.js";

export const TASKS = [
    {id: "place", text: "Rəfdən çəmənə ən azı 10 dovşan və 2 tülkü sürükləyin və 10 gün izləyin"},
    {id: "cycle", text: "Bir tam bum–çöküş dövrünü görün: dovşan piki, ardınca tülkü piki və dovşanların yarıdan çox azalması"},
    {id: "event", text: "Hadisə tətbiq edin (quraqlıq, xəstəlik, ov mövsümü və ya yeni yırtıcılar) və nəticəni 30 gün izləyin"},
    {id: "extinct", text: "Bir növün tükənməsinə səbəb olun və səbəbini «Nəticə» bölməsində oxuyun"},
    {id: "stable", text: "Parametrləri (və ya hasar-sığınacağı) elə seçin ki, iki növ 200 gün birgə yaşasın (≥ 10 dovşan, ≥ 3 tülkü)"},
    {id: "census", text: "100 gündən uzun dövrü əhatə edən ən azı 8 siyahıyaalma qeyd edin və tülkü gecikməsi haqda nəticə çıxarın"},
];

function smooth(arr, win = 7) {
    const out = new Array(arr.length);
    let s = 0;
    for (let i = 0; i < arr.length; i++) {
        s += arr[i];
        if (i >= win) s -= arr[i - win];
        out[i] = s / Math.min(i + 1, win);
    }
    return out;
}

export function detectCycle(hist, d0) {
    const H = hist.filter(h => h[0] >= d0);
    if (H.length < 30) return null;
    const R = smooth(H.map(h => h[1])), F = smooth(H.map(h => h[2]));
    let low = R[0];
    for (let i = 1; i < R.length - 1; i++) {
        low = Math.min(low, R[i]);
        if (R[i] < 25 || low > 0.75 * R[i]) continue;
        let isMax = true;
        for (let k = Math.max(0, i - 12); k <= Math.min(R.length - 1, i + 12); k++) if (R[k] > R[i]) { isMax = false; break; }
        if (!isMax) continue;
        let kc = -1;
        for (let k = i + 1; k < R.length; k++) if (R[k] <= 0.5 * R[i]) { kc = k; break; }
        if (kc < 0) return null;
        let jF = -1;
        for (let j = i + 3; j <= Math.min(R.length - 1, kc + 40); j++) if (jF < 0 || F[j] > F[jF]) jF = j;
        if (jF >= 0 && F[jF] >= 1.2 * F[i] && F[jF] >= 3) {
            return {rDay: H[i][0], rPeak: Math.round(R[i]), fDay: H[jF][0], fPeak: Math.round(F[jF]), lag: Math.round(H[jF][0] - H[i][0])};
        }
        low = R[kc];
    }
    return null;
}

export function lagEstimate(hist, d0) {
    const H = hist.filter(h => h[0] >= d0 && (h[1] > 0 || h[2] > 0));
    const n = H.length;
    if (n < 100) return null;
    const R = H.map(h => h[1]), F = H.map(h => h[2]);
    let best = null;
    for (let L = 0; L <= Math.min(90, Math.floor(n / 2)); L++) {
        const m = n - L;
        let mr = 0, mf = 0;
        for (let i = 0; i < m; i++) { mr += R[i]; mf += F[i + L]; }
        mr /= m; mf /= m;
        let c = 0, vr = 0, vf = 0;
        for (let i = 0; i < m; i++) { const a = R[i] - mr, b = F[i + L] - mf; c += a * b; vr += a * a; vf += b * b; }
        const r = vr > 0 && vf > 0 ? c / Math.sqrt(vr * vf) : 0;
        if (!best || r > best.r) best = {lag: L, r};
    }
    return best && best.r > 0.3 ? best : null;
}

const top = obj => Object.entries(obj || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || "";

export function extinctionText(kind, causes) {
    const c = top(causes[kind]);
    if (kind === "F") {
        if (c === "ov") return "Tülkülər tükəndi: ov mövsümü yırtıcıları məhv etdi. İndi dovşanların sayını yalnız ot (qida ehtiyatı) məhdudlaşdırır — «yuxarıdan aşağı» nəzarət itdi.";
        if (c === "qocalıq") return "Tülkülər tükəndi: yeni nəsil doğulmadı, yaşlılar qocalıqdan öldü — doğum sürəti ölümü kompensasiya etmədi.";
        return "Tülkülər acından tükəndi: dovşanlar azalanda ov tapılmadı. Yırtıcının sayı şikarın sayından asılıdır və onun ardınca gecikmə ilə düşür.";
    }
    if (c === "tülkü") return "Dovşanlar tükəndi: tülkülər həddən artıq ovladı (yüksək ov effektivliyi / çox yırtıcı). Qidasız qalan tülkülər də tezliklə acından öləcək.";
    if (c === "xəstəlik") return "Dovşanlar epidemiyadan tükəndi: sıx populyasiyada xəstəlik təmasla sürətlə yayıldı.";
    if (c === "aclıq") return "Dovşanlar acından tükəndi: ot bərpa olunmadı (quraqlıq və ya həddən artıq otarma) — qida zəncirinin alt halqası qırıldı.";
    return "Dovşanlar tükəndi: doğulanlardan çox öldü.";
}

export function conclusion(lag, cyc) {
    const parts = [];
    if (lag) parts.push(`Çarpaz korrelyasiyaya görə tülkü sayı dovşan sayından ≈ ${lag.lag} gün geri qalır (r = ${lag.r.toFixed(2).replace(".", ",")}).`);
    if (cyc) parts.push(`Ölçülmüş dövr: dovşan piki ${nth(Math.round(cyc.rDay))} gün (${cyc.rPeak}), tülkü piki ${nth(Math.round(cyc.fDay))} gün (${cyc.fPeak}).`);
    parts.push("Nəticə: şikar çoxalanda yırtıcılar artır, onlar şikarı azaldır, sonra özləri acından azalır — sayların dalğaları eyni dövrlü, lakin faza sürüşməsi ilə gedir (Lotka–Volterra).");
    return parts.join(" ");
}
