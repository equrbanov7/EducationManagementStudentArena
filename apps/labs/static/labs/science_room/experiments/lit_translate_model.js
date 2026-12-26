// «Tərcümə emalatxanası» modeli (saf JS): toxumlu dəstə və kart qarışdırma, qurulan cümlənin yoxlanması, tapşırıq sayğacları.
import {ITEMS, KINDS} from "./lit_translate_data.js";

export {ITEMS, KINDS};
export const GOALS = {order: 4, friend: 5, idiom: 4, agree: 4, streak: 6, total: 20};
export const item = id => ITEMS.find(x => x.id === id) || null;

/** Toxumlu təsadüfi ədəd generatoru (mulberry32): eyni toxum — eyni ardıcıllıq. */
export function seeded(seed) {
    let a = (Math.round(Number(seed) || 0) >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(list, rng) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** Dəstə: cümlələrin toxumlu sırası. kind = "all" — bütün növlər qarışıq. */
export function deck(seed, kind = "all") {
    const ids = ITEMS.filter(x => kind === "all" || x.kind === kind).map(x => x.id);
    return shuffle(ids, seeded(seed * 7919 + kind.length * 31 + 5));
}
/** Cümlənin bütün kartları: 0…az.length−1 düzgün sözlər, qalanı artıq kartlar. */
export const texts = it => [...it.az, ...(it.extra || [])];
/** Masadakı kartların toxumlu sırası (kart nömrələri). Hazır cavab kimi düzülmüş sıra çıxmır. */
export function tray(it, seed) {
    const n = texts(it).length, base = Array.from({length: n}, (_, i) => i), h = Array.from(it.id).reduce((s, c) => s * 31 + c.charCodeAt(0), 7);
    const out = shuffle(base, seeded(seed * 104729 + h));
    if (out.slice(0, it.az.length).every((v, i) => v === i)) [out[0], out[1]] = [out[1], out[0]];
    return out;
}
/** Qəbul olunan sıralar (kart nömrələri ilə). */
export const answers = it => [it.az.map((_, i) => i), ...(it.alt || [])];
/**
 * Xanalara düzülmüş kartların yoxlanması. placed — hər xanadakı kartın nömrəsi (boş xana: null).
 * Nəticə: {ok} və ya səbəb: "empty" (boş xana var), "extra" (artıq kart işlənib), "order" (sözlər düzdür, sıra yox).
 */
export function check(it, placed) {
    const p = Array.isArray(placed) ? placed.slice(0, it.az.length) : [];
    if (p.length < it.az.length || p.some(v => !Number.isInteger(v))) return {ok: false, why: "empty"};
    if (p.some(v => v < 0 || v >= it.az.length) || new Set(p).size !== p.length) return {ok: false, why: "extra", cards: p.filter(v => v >= it.az.length)};
    return answers(it).some(a => a.every((v, i) => v === p[i])) ? {ok: true} : {ok: false, why: "order"};
}
/** Baş hərfi böyüdür (Azərbaycan əlifbası: i → İ, ı → I). */
export const cap = s => (s ? (s[0] === "i" ? "İ" : s[0] === "ı" ? "I" : s[0].toUpperCase()) + s.slice(1) : s);
/** Kart nömrələrindən cümlə mətni. */
export function sentence(it, ids, final = true) {
    const all = texts(it), words = (ids || []).filter(Number.isInteger).map(i => all[i]).filter(Boolean);
    return words.length ? cap(words.join(" ")) + (final ? it.end || "." : "") : "";
}
export const solution = it => sentence(it, answers(it)[0]);

/** Jurnal: {id: {first: bool}} — düzgün qurulmuş cümlələr və ilk cəhddə alınıb-alınmadığı. */
export function cleanLog(log) {
    const out = {}; if (!log || typeof log !== "object") return out;
    for (const it of ITEMS) if (log[it.id] && typeof log[it.id] === "object") out[it.id] = {first: log[it.id].first === true};
    return out;
}
export function tally(log) {
    const t = {order: 0, friend: 0, idiom: 0, agree: 0, total: 0, first: 0};
    for (const it of ITEMS) if (log[it.id]) { t[it.kind]++; t.total++; if (log[it.id].first) t.first++; }
    return t;
}
/** Tapşırıqların vəziyyəti. best — ardıcıl ilk cəhddə düzgün cavabların ən uzun seriyası. */
export function goals(log, best) {
    const t = tally(log);
    return {order: t.order >= GOALS.order, friend: t.friend >= GOALS.friend, idiom: t.idiom >= GOALS.idiom, agree: t.agree >= GOALS.agree, streak: best >= GOALS.streak, total: t.total >= GOALS.total};
}
/** Dəstədə pos-dan sonrakı ilk həll olunmamış cümlənin yeri (yoxdursa −1). */
export function nextOpen(ids, log, pos) {
    for (let k = 1; k <= ids.length; k++) { const j = (pos + k) % ids.length; if (!log[ids[j]]) return j; }
    return -1;
}
