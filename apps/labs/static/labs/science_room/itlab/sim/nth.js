// Sıra sayının şəkilçisi son oxunan rəqəmə uyğun gəlir: 1-ci, 3-cü, 6-cı, 10-cu, 40-cı, 100-cü.
const ONES = ["", "ci", "ci", "cü", "cü", "ci", "cı", "ci", "ci", "cu"], TENS = ["", "cu", "ci", "cu", "cı", "ci", "cı", "ci", "ci", "cı"];

/** Rəqəm və ya formatlanmış mətn («2,5», «1 000») → şəkilçi ilə birlikdə mətn. */
export function nth(value) {
    const text = String(value), m = text.match(/(\d)(\d)?$/), frac = /[.,]\d+$/.test(text), last = Number(text.slice(-1));
    if (!m || Number(text.replace(/[^\d]/g, "")) === 0) return `${text}-cı`;
    if (last) return `${text}-${ONES[last]}`;
    const tens = Number(text.replace(/[^\d]/g, "").slice(-2, -1) || 0);
    if (tens && !frac) return `${text}-${TENS[tens]}`;
    return `${text}-${frac ? "cı" : text.replace(/[^\d]/g, "").length > 3 ? "ci" : "cü"}`;
}
