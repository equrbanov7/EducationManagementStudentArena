// Səsli bələdçi: əsərin izahı Azərbaycan dilində səslənir. Hazır yazı varsa mp3, yoxdursa cihazın öz az-* səsi; heç biri yoxdursa düymə görünmür.
import {VOICES} from "./voice/index.js";

// ── mətn: qısaltmalar tələffüz üçün açılır ────────────────────────────────
const NTH = ["", "birinci", "ikinci", "üçüncü", "dördüncü", "beşinci", "altıncı", "yeddinci", "səkkizinci", "doqquzuncu"];
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const UNITS = {mm: "millimetr", sm: "santimetr", m: "metr", km: "kilometr", kq: "kiloqram", q: "qram", t: "ton"};

/** 1911 → «ci», 1906 → «cı»: sıra sayının yazılış şəkilçisi. */
export function ending(n) {
    const last = n % 10, tens = Math.floor(n / 10) % 10;
    if (last) return ["", "ci", "ci", "cü", "cü", "ci", "cı", "ci", "ci", "cu"][last];
    if (tens) return ["", "cu", "ci", "cu", "cı", "ci", "cı", "ci", "ci", "cı"][tens];
    return n % 1000 ? "cü" : "ci";
}
/** Rum rəqəmi sıra sayı sözü ilə: XIX → «on doqquzuncu» (39-a qədər; düzgün yazılmayan olduğu kimi qalır). */
export function romanNth(text) {
    const m = /^(X{0,3})(IX|IV|V?I{0,3})$/.exec(text);
    if (!text || !m) return text;
    const tens = m[1].length, ones = {IX: 9, IV: 4}[m[2]] ?? (m[2].startsWith("V") ? 4 : 0) + m[2].length;
    if (!ones) return ["", "onuncu", "iyirminci", "otuzuncu"][tens];
    return [["", "on", "iyirmi", "otuz"][tens], NTH[ones]].filter(Boolean).join(" ");
}
const word = (source, flags = "gu") => new RegExp(`(?<![\\p{L}\\p{N}])${source}`, flags);
const RULES = [
    [/https?:\/\/\S+/g, " "],
    [word("(\\d{1,2})\\.(\\d{2})\\.(\\d{4})(?!\\d)"), (all, d, m, y) => (MONTHS[m - 1] ? `${Number(d)} ${MONTHS[m - 1]} ${y}-${ending(Number(y))} il` : all)],
    [word("e\\.\\s?ə\\."), "eramızdan əvvəl"], [word("b\\.\\s?e\\."), "bizim eranın"],
    [word("təx\\.", "giu"), "təxminən"], [word("ö\\.(?=\\s*\\d)"), "ölümü"], [word("məs\\."), "məsələn"], [word("və s\\."), "və sairə"],
    [word("AXC(?:-(\\p{Ll}+))?"), (_, end = "") => `Azərbaycan Xalq Cümhuriyyəti${/^d/.test(end) ? "n" : ""}${end}`],
    [/(\d)½/g, "$1 yarım"], [/½/g, "yarım"], [/(\d|yarım)\s+:\s+(?=\d)/g, "$1, "],
    [/(\d)\s?%/g, "$1 faiz"], [/№\s?/g, "nömrə "], [/(\d)\s?×\s?(?=\d)/g, "$1 vur "],
    [/(\d)\s?(mm|sm|km|kq|m|q|t)(?![\p{L}\p{N}])-?/gu, (_, n, unit) => `${n} ${UNITS[unit]}`],
    [word("([IVX]+)(?=\\s?[–-]\\s?[IVX]+\\s\\p{L}|\\s\\p{L})"), (_, r) => romanNth(r)],
    [/(\d)\s?–\s?(?=\d)/g, "$1-"], [/([\p{L}])–(?=\p{L})/gu, "$1-"], [/\s*[–—]\s*/g, ", "],
    [/\s*\(([^()]*)\)/g, ", $1"], [/[«»„“”"]/g, ""], [/·/g, " "], [/&/g, " və "],
];
export function spoken(text) {
    let out = String(text ?? "");
    for (const [find, put] of RULES) out = out.replace(find, put);
    return out.replace(/\s*\n+\s*/g, (gap, at, all) => (/[.!?:;,]/.test(all[at - 1] || ".") ? " " : ". ")).replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
}
/** Tək duran il və il aralığı: «1503–1519» → «1503-1519-cu illər». */
const dated = text => spoken(text).replace(/(?<![\d.-])(\d{2,4})(?:-(\d{2,4}))?(?=[;,]|$)/g, (_, from, to) => `${from}${to ? `-${to}` : ""}-${ending(Number(to || from))} il${to ? "lər" : ""}`);
const NOBODY = "Nümunə əsər";
const whoOf = work => work.role || (work.material || work.author === NOBODY ? "" : work.author) || "";
const whenOf = work => String(work.years || work.year || "");

/** Səsləndirilən mətn: ad, müəllif (və ya vəzifə), dövr, izah. */
export function scriptOf(work) {
    const who = dated(whoOf(work)), role = work.role || work.plaque;
    return [spoken(work.title), who && (role ? who : `Müəllif: ${who}`), dated(whenOf(work)), spoken(work.description)]
        .filter(Boolean).map(part => (/[.!?]$/.test(part) ? part : `${part}.`)).join(" ");
}
/** Mətnin qısa açarı: hazır yazı məhz bu mətnə aiddirmi. Tələffüz qaydası dəyişəndə açar dəyişmir. */
export function textKey(work) {
    let h = 0x811c9dc5;
    for (const c of [work.title, whoOf(work), whenOf(work), work.description || ""].join("\n")) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
    return h.toString(36);
}
/** Cihaz səsi uzun mətni yarımçıq kəsir: cümlə-cümlə oxunur. */
export function pieces(text, limit = 180) {
    const out = [];
    for (const part of text.split(/(?<=[.!?;:])\s+/)) {
        const last = out.length - 1;
        if (last >= 0 && out[last].length + part.length < limit) out[last] += ` ${part}`; else out.push(part);
    }
    return out.filter(Boolean);
}

// ── səsləndirmə ───────────────────────────────────────────────────────────
const quiet = fn => { try { return fn(); } catch { return undefined; } };
const STALL = 15000, RETURN = 700;    // səs irəliləmirsə gözləmə həddi; musiqinin qayıtma fasiləsi (turda əsərlər arasında titrəməsin)

/**
 * createGuide(host) → {cardButton(work), speak(work), stop(), has(work), speaking, hallChanged(), destroy()}
 * speak həmişə həll olunur: "ended" (axıra çatdı), "stopped" (dayandırıldı), "failed" (səs açılmadı).
 */
export function createGuide(host, {voices = VOICES, makeAudio = () => new Audio(), synth = globalThis.speechSynthesis, stall = STALL} = {}) {
    const broken = new Set();
    let audio = null, now = null, shown = null, ducked = false, back = 0, dead = false;

    const fileOf = work => {
        const hall = host.hall();
        if (!hall?.builtin || broken.has(work.id) || !Object.hasOwn(voices, work.id) || voices[work.id] !== textKey(work)) return "";
        return new URL(`./voice/${hall.id}/${work.id}.mp3?v=${voices[work.id]}`, import.meta.url).href;
    };
    /** Cihazın öz səsi; internet səsi yalnız hazır zallarda (istifadəçi əsərinin mətni kənar xidmətə getməsin). */
    const deviceVoice = () => {
        const list = (quiet(() => synth?.getVoices()) || []).filter(v => /^az([-_]|$)/i.test(v.lang));
        return list.find(v => v.localService) || (host.hall()?.builtin && list[0]) || null;
    };
    const has = work => Boolean(!dead && work && !host.hall()?.solemn && (fileOf(work) || deviceVoice()));

    function duck(on) {
        clearTimeout(back);
        if (on) { if (!ducked) { ducked = true; host.duck?.(true); } return; }
        if (ducked) back = setTimeout(release, RETURN);
    }
    function release() { clearTimeout(back); if (ducked) { ducked = false; host.duck?.(false); } }

    function paint() {
        if (!shown) return;
        const {node, work} = shown, on = now?.work.id === work.id;
        node.hidden = !on && !has(work);
        node.textContent = on ? "■ Dayan" : "▶ Dinlə";
        node.classList.toggle("is-speaking", on);
        node.setAttribute("aria-label", on ? "Dayan: səsli izah" : `Dinlə: ${work.title}`);
    }
    function finish(turn, how) {
        if (now !== turn) return;
        now = null; clearTimeout(turn.guard);
        if (turn.kind === "file") quiet(() => audio.pause()); else quiet(() => synth.cancel());
        duck(false); paint(); turn.done(how);
    }
    /** Səs donubsa (şəbəkə, brauzer hadisə göndərmir) söz verilmiş nəticə yenə gəlir. */
    function watch(turn, ms = stall) { clearTimeout(turn.guard); turn.guard = setTimeout(() => miss(turn), ms); }
    function miss(turn) {
        if (now !== turn) return;
        if (turn.kind === "file") {
            quiet(() => audio.pause());
            const voice = deviceVoice();                 // fayl açılmadı: cihaz səsi varsa izah onunla başlayır, yoxdursa düymə qalır (təkrar cəhd)
            if (voice) { broken.add(turn.work.id); read(turn, voice); return; }
        }
        finish(turn, "failed");
    }
    function player() {
        if (audio) return audio;                         // tək pleyer: telefonda ilk toxunuşdan sonra turun qalan səsləri də açılır
        audio = makeAudio(); audio.preload = "auto";
        const on = (name, run) => audio.addEventListener(name, () => { if (now?.kind === "file") run(now); });
        on("ended", turn => finish(turn, "ended"));
        on("error", turn => { if (audio.error) miss(turn); });
        on("timeupdate", turn => watch(turn));
        return audio;
    }
    function play(turn, url) {
        turn.kind = "file";
        const a = player();
        watch(turn); a.src = url;
        Promise.resolve(quiet(() => a.play()) ?? undefined).catch(() => miss(turn));
    }
    function read(turn, voice) {
        turn.kind = "device";
        const parts = pieces(scriptOf(turn.work));
        const next = () => {
            if (now !== turn) return;
            const text = parts.shift();
            if (!text) { finish(turn, "ended"); return; }
            const say = turn.say = new globalThis.SpeechSynthesisUtterance(text);   // istinad saxlanır, yoxsa bəzi brauzerlər «end» göndərmir
            say.voice = voice; say.lang = voice.lang; say.rate = 0.95;
            say.onend = () => { if (turn.say === say) next(); };
            say.onerror = () => { if (turn.say === say) miss(turn); };
            watch(turn, stall + text.length * 150);
            synth.speak(say);
        };
        quiet(() => synth.cancel());
        try { next(); } catch { miss(turn); }
    }
    function speak(work) {
        stop();
        if (!has(work)) return Promise.resolve("failed");
        return new Promise(done => {
            const turn = now = {work, done, guard: 0, kind: "", say: null}, url = fileOf(work);
            duck(true); paint();
            if (url) play(turn, url); else read(turn, deviceVoice());
        });
    }
    function stop() { if (now) finish(now, "stopped"); }

    /** Kartın düyməsi. Başqa əsərin kartı açılanda əvvəlki izah dayanır; eyni kart yenidən çəkiləndə davam edir. */
    function cardButton(work) {
        if (now && now.work.id !== work.id) stop();
        const node = host.el("button.gx-btn.gx-listen", {onclick: async () => {
            if (now?.work.id === work.id) { stop(); return; }
            if (await speak(work) === "failed" && !dead) host.ctx?.toast?.("Səs açılmadı. İnterneti yoxlayıb yenidən cəhd edin.", {kind: "warn"});
        }});
        shown = {node, work}; paint();
        return node;
    }
    quiet(() => synth?.addEventListener?.("voiceschanged", paint));      // səslərin siyahısı gec gəlir: düymə onda görünür

    return {
        cardButton, speak, stop, has,
        get speaking() { return now?.work.id ?? null; },
        hallChanged() { stop(); shown = null; },
        destroy() {
            stop(); dead = true; release(); shown = null;
            quiet(() => synth?.removeEventListener?.("voiceschanged", paint));
            if (audio) { quiet(() => audio.removeAttribute("src")); quiet(() => audio.load()); audio = null; }
        },
    };
}
