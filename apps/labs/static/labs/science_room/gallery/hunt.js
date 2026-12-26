// «Gizli buta» — zalda axtarış oyunu. İpucu bir əsərin təsvirindən götürülür (adı gizlədilir), buta həmin əsərin yanındadır.
// Yol zala və günə görə qurulur: eyni gün hamıda eynidir, sabah dəyişir. Serverə heç nə göndərilmir.
import {el} from "../shared/dom.js";

export const STEPS = 5, MIN_WORKS = 4;
const fold = s => String(s || "").toLocaleLowerCase("az");
const words = s => String(s || "").match(/\p{L}[\p{L}'’-]*/gu) || [];

/** Mətndən təsadüfi, amma təkrarlanan ardıcıllıq (toxum eynidirsə, nəticə eynidir). */
export function seeded(text) {
    let h = 2166136261;
    for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    return () => {
        h = (h + 0x6d2b79f5) >>> 0;
        let t = Math.imul(h ^ (h >>> 15), 1 | h);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** İpucu: təsvirin əvvəli, əsərin və müəllifin adı «…» ilə örtülür. Uyğun mətn yoxdursa boş sətir. */
export function clueOf(work) {
    const stems = [...words(work.title.replaceAll("-", " ")), ...words(work.role ? "" : work.author)].filter(w => w.length > 3).map(w => fold(w).slice(0, Math.max(4, w.length - 2)));
    const text = String(work.description || "").replace(/\s+/g, " ").trim();
    let out = "";
    for (const part of text.match(/[^.!?]+[.!?]*\s*/g) || []) { if (out && (out + part).length > 190) break; out += part; }
    out = out.trim().replace(/\p{L}[\p{L}'’-]*/gu, w => (stems.some(s => fold(w).startsWith(s)) ? "…" : w)).replace(/…(\s+…)+/g, "…");
    if (out.length > 230) out = `${out.slice(0, 225).replace(/\s+\S*$/, "")}…`;
    return words(out).length >= 5 ? out : "";
}

/** [{index, clue, spot}] — hansı əsərlərin yanında buta gizlənir; `spot` 0…3: çərçivənin hansı küncü. */
export function planHunt(works, seed, steps = STEPS) {
    const rnd = seeded(seed), pool = works.map((w, index) => ({index, clue: w.status && w.status !== "approved" ? "" : clueOf(w)})).filter(x => x.clue);
    if (pool.length < MIN_WORKS) return [];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, steps).map(x => ({...x, spot: Math.floor(rnd() * 4)}));
}
/** İpucu bəs etməyəndə: zalın hansı hissəsinə baxmaq lazımdır. */
export function areaOf(index, count) {
    const third = Math.min(2, Math.floor((index / Math.max(1, count)) * 3)), side = index % 2 ? "sağ" : "sol";
    return {third: ["əvvəlində", "ortasında", "sonunda"][third], side};
}
export const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** Oyunun paneli və gedişi. `host`: {works(), scene(), hall(), sideOf(index), toast, sound, announce, changed, onState} */
export function createHunt(host, saved) {
    const best = saved && typeof saved === "object" && !Array.isArray(saved) ? Object.fromEntries(Object.entries(saved).filter(([k, v]) => k.length < 64 && Number.isFinite(v) && v > 0).slice(0, 60)) : {};
    const count = el("strong"), text = el("p", {role: "status"}), dots = el("span.gx-hunt-dots", {"aria-hidden": "true"});
    const help = el("button.gx-btn", {onclick: more}, "Kömək"), stop = el("button.gx-btn", {onclick: () => end()}, "Bitir");
    const panel = el("section.gx-hunt", {hidden: true, "aria-label": "Gizli buta axtarışı"}, el("div.gx-hunt-top", {}, count, dots), text, el("div.gx-hunt-tools", {}, help, stop));
    let plan = [], at = -1, asked = 0, started = 0, misses = 0;
    const active = () => at >= 0 && at < plan.length;
    const ready = () => planHunt(host.works(), "yoxla").length > 0;

    function begin() {
        const day = new Date().toLocaleDateString("sv-SE");
        plan = planHunt(host.works(), `${host.hall().id}|${day}`);
        if (!plan.length) return;
        at = 0; misses = 0; started = Date.now(); panel.hidden = false; panel.classList.remove("is-won"); help.hidden = false; stop.textContent = "Bitir";
        draw(); host.onState(true);
    }
    function draw() {
        const step = plan[at];
        asked = 0; help.textContent = "Kömək"; help.disabled = false;
        count.textContent = `Gizli buta: ${at + 1} / ${plan.length}`;
        dots.replaceChildren(...plan.map((_, i) => el(`i${i < at ? ".is-found" : ""}`)));
        text.textContent = `«${step.clue}» Hansı əsərdən danışılır? Buta onun yanında gizlənib.`;
        host.scene()?.charm(step.index, step.spot);
        host.announce(text.textContent);
    }
    function more() {
        const step = plan[at], {third, side} = areaOf(step.index, host.works().length);
        asked += 1;
        if (asked === 1) { text.textContent = `«${step.clue}» Zalın ${third} axtarın${host.scene() ? `, ${host.sideOf(step.index) || side} divarda` : ""}.`; help.textContent = "Yenə kömək"; }
        else { text.textContent = `Bu, «${host.works()[step.index].title}» əsəridir. Yanına gedin və butanı götürün.`; help.disabled = true; }
        host.announce(text.textContent);
    }
    /** Butaya və ya kartdakı «Burada axtar» düyməsinə basılanda. */
    function search(index) {
        if (!active()) return false;
        if (index !== plan[at].index) { misses += 1; host.sound?.("drop"); host.toast("Burada buta yoxdur. İpucunu yenidən oxuyun.", {kind: "warn"}); return false; }
        host.sound?.("ding", {pitch: 1 + at * 0.12});
        at += 1;
        if (at < plan.length) { host.toast(`Buta tapıldı: ${at} / ${plan.length}`, {kind: "ok"}); draw(); }
        else win();
        host.onFound?.();
        return true;
    }
    function win() {
        const spent = Date.now() - started, id = host.hall().id, old = best[id];
        if (!old || spent < old) best[id] = spent;
        host.scene()?.charm(-1);
        dots.replaceChildren(...plan.map(() => el("i.is-found")));
        count.textContent = "Bütün butalar tapıldı"; panel.classList.add("is-won"); help.hidden = true; stop.textContent = "Bağla";
        text.textContent = `${plan.length} buta, vaxt ${clock(spent)}, səhv cəhd: ${misses}.${old ? ` Ən yaxşı vaxtınız: ${clock(Math.min(old, spent))}.` : ""} Sabah butalar başqa yerdə olacaq.`;
        host.sound?.("ding", {pitch: 1.8}); host.announce(text.textContent); host.changed();
    }
    function end() { if (at < 0) return; at = -1; plan = []; panel.hidden = true; host.scene()?.charm(-1); host.onState(false); }
    return {panel, ready, begin, end, search, active, get on() { return at >= 0; }, save: () => best,
        /** 3D səhnə yenidən qurulanda buta yerinə qoyulur. */
        place() { if (active()) host.scene()?.charm(plan[at].index, plan[at].spot); }};
}
