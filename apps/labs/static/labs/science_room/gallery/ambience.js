// Zalın fon musiqisi — fayl YOXDUR: hər zalın ab-havası WebAudio ilə yerində yaradılır (müəllif hüququ sualı yoxdur, CSP-yə toxunulmur).
// Qaydalar: musiqi heç vaxt özü başlamır (əvvəlcə «Musiqi» düyməsi basılmalıdır); seçim localStorage-də qalır və növbəti dəfə
// yalnız zaldakı ilk toxunuşdan sonra davam edir; zal dəyişəndə biri sönür, o biri yüksəlir; fasilədə, gizli vərəqdə və
// bağlananda susur. Səs effektlərdən (kit/sound.js) xeyli alçaqdır: MUSIC_CAP-dan yuxarı qalxa bilmir.
// Faylın yuxarı yarısı təmiz funksiyalardır (DOM və AudioContext yoxdur) — Node testi: tests/js/science_room_v15_ambience.test.js.

export const MUSIC_KEY = "ems-gallery-music";
/** Musiqinin ən yüksək ümumi səviyyəsi (effektlərinki 0.55-dir). 0.14 noutbuk dinamikində eşidilmirdi (ölçü: −27…−40 dB). */
export const MUSIC_CAP = 0.26;
export const FADE = 1.5;
/** Səsli bələdçi danışanda musiqinin payı. */
export const DUCK = 0.22;

// Pərdələr tonikadan sentlə yazılır (1200 sent = bir oktava). Bunlar muğamın özü deyil, yalnız onun rəngidir.
const SHUR = [0, 200, 300, 500, 700, 800, 1000];      // «Şur» rəngi: minor, kədərli
const RAST = [0, 200, 400, 500, 700, 900, 1000];      // «Rast» rəngi: işıqlı, təmkinli
const PENTA = [0, 200, 400, 700, 900];                // pentatonika: yüngül, neytral

/**
 * Hər zalın ab-havası. level — ümumi səviyyə (≤ MUSIC_CAP); drone — dayanmadan səslənən dəm; note — tək-tək səslər;
 * gap — iki səs arasındakı fasilə (san) və ya grid+rests — bərabər addım və ən çox neçə addım susmaq; fall — aşağı addımın payı.
 */
export const PROFILES = {
    // Xatirə zalı: çox seyrək, uzun sönən səslər, alçaq dəm; melodiya əsasən aşağı enir və tonikada dayanır.
    heroes: {id: "heroes", label: "kədərli, sakit", level: 0.19, root: 146.83, scale: SHUR, span: [-2, 6], fall: 0.62, phrase: 5, bright: 1100,
        drone: [{cents: -1200, gain: 0.5, type: "sine"}, {cents: 0, gain: 0.34, type: "sine"}, {cents: 700, gain: 0.16, type: "sine"}], swell: 0.05,
        note: {type: "sine", octave: 1, attack: 1.4, hold: 1.2, release: 6.5, peak: 0.42, vibrato: 7, partial: [2, 0.08]},
        gap: [5.5, 10], rest: 6, echo: {time: 0.52, feedback: 0.55, mix: 0.5}},
    // Tarix zalı: isti dəm və tar kimi yumşaq vurulan, tələsməyən səslər.
    history: {id: "history", label: "sakit, isti", level: 0.25, root: 196, scale: RAST, span: [-3, 7], fall: 0.5, phrase: 6, bright: 1900,
        drone: [{cents: -1200, gain: 0.38, type: "sine"}, {cents: 0, gain: 0.3, type: "triangle"}, {cents: 700, gain: 0.18, type: "sine"}], swell: 0.07,
        note: {type: "triangle", octave: 1, attack: 0.02, hold: 0.05, release: 3.2, peak: 0.4, vibrato: 0, partial: [2, 0.14]},
        gap: [2.4, 4.6], rest: 4, echo: {time: 0.38, feedback: 0.36, mix: 0.3}},
    // Heykəl zalı: geniş, daş kimi soyuq əks-səda, uzun təmiz səslər.
    sculpture: {id: "sculpture", label: "aydın, geniş", level: 0.21, root: 207.65, scale: RAST, span: [-2, 7], fall: 0.52, phrase: 5, bright: 1700,
        drone: [{cents: -1200, gain: 0.36, type: "sine"}, {cents: 0, gain: 0.24, type: "sine"}, {cents: 500, gain: 0.12, type: "sine"}], swell: 0.05,
        note: {type: "sine", octave: 1, attack: 0.25, hold: 0.4, release: 5, peak: 0.36, vibrato: 4, partial: [2, 0.1]},
        gap: [3.6, 6.8], rest: 5, echo: {time: 0.56, feedback: 0.5, mix: 0.46}},
    // Tablo zalı: qədim musiqi qutusu kimi isti, yumşaq səslər.
    painting: {id: "painting", label: "isti, nəfis", level: 0.23, root: 233.08, scale: [0, 200, 400, 500, 700, 900, 1100], span: [-3, 7], fall: 0.5, phrase: 7, bright: 2400,
        drone: [{cents: -1200, gain: 0.34, type: "sine"}, {cents: 0, gain: 0.2, type: "triangle"}, {cents: 700, gain: 0.14, type: "sine"}], swell: 0.08,
        note: {type: "triangle", octave: 1, attack: 0.015, hold: 0.05, release: 2.6, peak: 0.36, vibrato: 0, partial: [3, 0.07]},
        gap: [1.8, 3.8], rest: 4, echo: {time: 0.33, feedback: 0.34, mix: 0.28}},
    // İT tuneli: yüngül, bərabər addımlı zəngcik səsləri və nazik dəm.
    it: {id: "it", label: "yüngül, müasir", level: 0.22, root: 261.63, scale: PENTA, span: [-2, 6], fall: 0.48, phrase: 8, bright: 3200,
        drone: [{cents: -1200, gain: 0.3, type: "sine"}, {cents: -500, gain: 0.2, type: "sine"}, {cents: 400, gain: 0.1, type: "triangle"}], swell: 0.11,
        note: {type: "sine", octave: 1, attack: 0.012, hold: 0.03, release: 1.5, peak: 0.34, vibrato: 0, partial: [3, 0.06]},
        grid: 0.75, rests: 3, rest: 2.25, echo: {time: 0.375, feedback: 0.42, mix: 0.36}},
    // Süni intellekt zalı: İT zalından yavaş və dərin; seyrək, uzun əks-sədalı səslər.
    ai: {id: "ai", label: "düşüncəli, kosmik", level: 0.22, root: 174.61, scale: PENTA, span: [-2, 7], fall: 0.46, phrase: 6, bright: 2200,
        drone: [{cents: -1200, gain: 0.36, type: "sine"}, {cents: 0, gain: 0.2, type: "sine"}, {cents: 700, gain: 0.14, type: "triangle"}], swell: 0.05,
        note: {type: "sine", octave: 1, attack: 0.05, hold: 0.1, release: 3.4, peak: 0.34, vibrato: 0, partial: [2, 0.1]},
        gap: [2.2, 5], rest: 5, echo: {time: 0.5, feedback: 0.5, mix: 0.44}},
    // Nümunə və istifadəçi zalları: demək olar yalnız dəm, arada bir yumşaq səs.
    demo: {id: "demo", label: "neytral", level: 0.17, root: 220, scale: PENTA, span: [-2, 5], fall: 0.5, phrase: 4, bright: 1500,
        drone: [{cents: -1200, gain: 0.4, type: "sine"}, {cents: 700, gain: 0.2, type: "sine"}], swell: 0.06,
        note: {type: "sine", octave: 1, attack: 0.7, hold: 0.4, release: 4.5, peak: 0.3, vibrato: 0, partial: null},
        gap: [6.5, 11], rest: 5, echo: {time: 0.45, feedback: 0.4, mix: 0.35}},
};
const BY_THEME = {memorial: "heroes", heritage: "history", marble: "sculpture", museum: "painting", brick: "history", wood: "history", tech: "it", night: "it"};

/** Zalın ab-havası: hazır zal öz adı ilə, başqaları mövzusuna görə; tanınmayan zal neytral qalır. */
export function profileFor(hall) {
    const h = hall && typeof hall === "object" ? hall : {id: hall};
    if (Object.hasOwn(PROFILES, String(h.id))) return PROFILES[h.id];
    if (h.solemn) return PROFILES.heroes;
    return PROFILES[BY_THEME[h.theme] || "demo"];
}

/** Zalın ümumi səviyyəsi: heç vaxt MUSIC_CAP-dan yuxarı deyil. */
export const levelOf = profile => Math.min(MUSIC_CAP, Math.max(0, Number(profile?.level) || 0));
/** Yüksəlmə / sönmə müddəti: «az hərəkət» seçilibsə dərhal, amma şıqqıltısız. */
export const fadeTime = calm => (calm ? 0.05 : FADE);
/** Pillə nömrəsi → tonikadan sent (mənfi pillə aşağı oktavadır). */
export function centsOf(scale, degree) {
    const n = scale.length, octave = Math.floor(degree / n);
    return scale[degree - octave * n] + 1200 * octave;
}
export const freqOf = (root, cents) => root * 2 ** (cents / 1200);

/** Saxlanmış seçim: yalnız açıq-aşkar «1» açıqdır — ilk dəfə və hər xətada musiqi bağlıdır. */
export function readChoice(storage) {
    try { return storage.getItem(MUSIC_KEY) === "1"; } catch { return false; }
}
export function writeChoice(storage, on) {
    try { storage.setItem(MUSIC_KEY, on ? "1" : "0"); return true; } catch { return false; }
}

function mulberry(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Melodiya: pillə-pillə gəzən, hər `phrase` səsdən bir tonikaya qayıdıb nəfəs alan ardıcıllıq. Eyni toxum eyni musiqini verir.
 * next() → {gap, degree, cents, freq, peak, attack, hold, release}; gap — bu səsdən sonrakı fasilə (san).
 */
export function createScore(profile, seed = 1) {
    const rnd = mulberry(seed), [low, high] = profile.span, note = profile.note;
    let degree = 0, count = 0;
    return function next() {
        count += 1;
        const cadence = count % profile.phrase === 0;
        if (cadence) degree = 0;
        else {
            const r = rnd(), size = rnd() < 0.82 ? 1 : 2;
            let move = r < profile.fall ? -size : size;
            if (degree + move > high) move = -size;
            if (degree + move < low) move = size;
            degree += move;
        }
        let gap = profile.grid ? profile.grid * (1 + Math.floor(rnd() * profile.rests)) : profile.gap[0] + rnd() * (profile.gap[1] - profile.gap[0]);
        if (cadence) gap += profile.rest;
        const cents = centsOf(profile.scale, degree) + 1200 * note.octave;
        return {gap, degree, cents, freq: freqOf(profile.root, cents), peak: note.peak * (cadence ? 1 : 0.7 + 0.3 * rnd()), attack: note.attack, hold: note.hold, release: note.release};
    };
}
/** İlk `count` səs vaxtı ilə: [{at, …}] — test və baxış üçün. */
export function planNotes(profile, seed = 1, count = 16) {
    const next = createScore(profile, seed), out = [];
    let at = 0;
    for (let i = 0; i < count; i++) { const ev = next(); out.push({at, ...ev}); at += ev.gap; }
    return out;
}
/** Musiqi indi səslənməlidirmi: yalnız seçim açıqdırsa VƏ istifadəçi zalda artıq nəyəsə toxunubsa. */
export function shouldPlay({on, armed, paused = false, hidden = false, muted = false, dead = false}) {
    return !!(on && armed && !paused && !hidden && !muted && !dead);
}
export const labelOf = on => (on ? "Musiqi: açıq" : "Musiqi: bağlı");

// ── səs mühərriki (yalnız brauzer) ──────────────────────────────────────────
const quiet = fn => { try { fn(); } catch { /* düyün artıq dayanıb və ya ayrılıb */ } };

/** Bir zalın səsi: dəm + seyrək səslər + əks-səda. stop(fade) sönüb özünü təmizləyir, kill() dərhal. */
function createVoice(ac, out, profile, seed, onGone) {
    const g = ac.createGain(), bus = ac.createBiquadFilter(), send = ac.createGain(), delay = ac.createDelay(1.5), damp = ac.createBiquadFilter(), back = ac.createGain(), wet = ac.createGain();
    const sources = new Set(), live = new Set(), nodes = [g, bus, send, delay, damp, back, wet];
    let stopped = false, gone = false, ticker = 0, cleaner = 0;
    g.gain.value = 0; g.connect(out);
    bus.type = "lowpass"; bus.frequency.value = profile.bright; bus.Q.value = 0.3;
    damp.type = "lowpass"; damp.frequency.value = Math.min(1800, profile.bright);
    delay.delayTime.value = profile.echo.time; back.gain.value = Math.min(0.6, profile.echo.feedback); wet.gain.value = profile.echo.mix;
    // Əks-sədaya yalnız tək səslər gedir: dayanmayan dəm orada yığılıb ucalmasın.
    bus.connect(g); send.connect(bus); send.connect(delay); delay.connect(damp); damp.connect(back); back.connect(delay); damp.connect(wet); wet.connect(g);
    const source = (type, freq, detune = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune; sources.add(o); return o; };

    // Dəm: hər pərdə bir az kökdən düşmüş iki səsdir (yumşaq «xor»), səviyyəsi yavaş-yavaş nəfəs alır.
    const t0 = ac.currentTime, breath = source("sine", profile.swell);
    for (const d of profile.drone) {
        const dg = ac.createGain(), depth = ac.createGain();
        dg.gain.value = d.gain * 0.5; depth.gain.value = d.gain * 0.14;
        breath.connect(depth); depth.connect(dg.gain); dg.connect(bus); nodes.push(dg, depth);
        for (const off of [-4, 4]) { const o = source(d.type, freqOf(profile.root, d.cents), off); o.connect(dg); }
    }
    let wobble = null;
    if (profile.note.vibrato) { const lfo = source("sine", 4.8); wobble = ac.createGain(); wobble.gain.value = profile.note.vibrato; lfo.connect(wobble); nodes.push(wobble); }
    sources.forEach(o => o.start(t0));

    function play(ev, at) {
        const ng = ac.createGain(), end = at + ev.attack + ev.hold + ev.release, parts = [[1, 1], ...(profile.note.partial ? [profile.note.partial] : [])];
        ng.gain.setValueAtTime(0, at);
        ng.gain.linearRampToValueAtTime(Math.min(1, ev.peak), at + ev.attack);
        ng.gain.setValueAtTime(Math.min(1, ev.peak), at + ev.attack + ev.hold);
        ng.gain.setTargetAtTime(0, at + ev.attack + ev.hold, ev.release / 4.5);
        ng.connect(send);
        const oscs = parts.map(([ratio, gain]) => {
            const o = ac.createOscillator(), pg = ac.createGain();
            o.type = ratio === 1 ? profile.note.type : "sine"; o.frequency.value = ev.freq * ratio; pg.gain.value = gain;
            if (wobble) wobble.connect(o.detune);
            o.connect(pg); pg.connect(ng); o.start(at); o.stop(end);
            live.add(o);
            o.onended = () => { live.delete(o); quiet(() => o.disconnect()); quiet(() => pg.disconnect()); if (oscs.every(x => !live.has(x))) quiet(() => ng.disconnect()); };
            return o;
        });
    }
    const next = createScore(profile, seed);
    let due = t0 + 1.2;
    function tick() {
        if (stopped) return;
        const now = ac.currentTime;
        if (due < now) due = now + 0.05;                    // vərəq yatıb oyananda yığılmış səslər birdən tökülməsin
        while (due < now + 1) { const ev = next(); play(ev, due); due += ev.gap; }
    }
    function clean() {
        if (gone) return;
        gone = true; stopped = true;
        clearInterval(ticker); clearTimeout(cleaner);
        [...sources, ...live].forEach(o => { o.onended = null; quiet(() => o.stop()); quiet(() => o.disconnect()); });
        sources.clear(); live.clear();
        nodes.forEach(n => quiet(() => n.disconnect()));
        onGone?.();
    }
    return {
        profile,
        start(fade) {
            const t = ac.currentTime;
            g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(levelOf(profile), t + fade);
            tick(); ticker = setInterval(tick, 400);
        },
        stop(fade) {
            if (stopped) return;
            stopped = true; clearInterval(ticker);
            const t = ac.currentTime;
            quiet(() => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); });
            [...sources, ...live].forEach(o => quiet(() => o.stop(t + fade + 0.05)));
            cleaner = setTimeout(clean, (fade + 0.25) * 1000);
        },
        kill: clean,
    };
}

/**
 * createAmbience({el, calm, sound}) → {button, watch(root), setHall(hall), setPaused(bool), destroy(), on, playing}
 * el — shared/dom.js qurucusu; sound — laboratoriyanın səs dəsti (ümumi səs bağlıdırsa musiqi də susur; «Musiqi» düyməsi onu da açır).
 * track — zalın öz yazısını səsləndirən qurucu (track.js); zalda `music.url` varsa ab-hava əvəzinə o səslənir.
 */
export function createAmbience({el, calm = false, sound = null, track = null} = {}) {
    const fade = fadeTime(calm), voices = new Set(), broken = new Set();
    let on = readChoice(globalThis.localStorage), armed = false, paused = false, dead = false;
    let profile = PROFILES.demo, place = null, ac = null, exit = null, hush = null, ducked = false, voice = null, watched = null, seed = (Date.now() % 9973) + 1;
    const muted = () => !!sound && sound.enabled === false;
    const button = el("button.gx-btn.gx-music", {onclick: toggle, "aria-pressed": "false"});

    function context() {
        if (ac) return ac;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC(); } catch { return null; }
        exit = ac.createDynamicsCompressor();
        exit.threshold.value = -20; exit.ratio.value = 6; exit.attack.value = 0.01;
        hush = ac.createGain(); hush.gain.value = ducked ? DUCK : 1;
        exit.connect(hush); hush.connect(ac.destination);
        return ac;
    }
    function paint() {
        const heard = on && !muted();                       // ümumi səs bağlıdırsa «açıq» yazmırıq: musiqi eşidilmir
        button.textContent = labelOf(heard);
        button.setAttribute("aria-pressed", String(heard));
        button.title = heard ? `Zalın fon musiqisi: ${profile.label}. Bağlamaq üçün basın.` : "Zalın musiqisini açır.";
    }
    function choose(hall) {
        place = hall;
        const own = hall?.music;
        if (!track || !own?.url || broken.has(own.url)) profile = profileFor(hall);
        else if (profile.url !== own.url) profile = {id: hall.id, label: [own.title, own.source].filter(Boolean).join(", "), level: MUSIC_CAP, url: own.url};
    }
    function drop() {
        if (!voice) return;
        const leaving = voice;
        voice = null; leaving.stop(fade);
    }
    function rest() { if (!voices.size && ac && ac.state === "running") ac.suspend().catch(() => {}); }
    function sync() {
        paint();
        if (!shouldPlay({on, armed, paused, hidden: document.hidden, muted: muted(), dead}) || !levelOf(profile)) { drop(); return; }
        const ctx = context();
        if (!ctx || ctx.state === "closed") return;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        if (voice?.profile === profile) return;
        drop();                                             // köhnə zal sönür, yenisi eyni anda yüksəlir
        const gone = () => { voices.delete(fresh); rest(); };
        // Yazı açılmadı (format, şəbəkə): bu zal açıq olduqca öz ab-havası səslənir — sükut yox.
        const failed = () => { broken.add(fresh.profile.url); if (voice !== fresh) return; voice = null; if (!dead) { choose(place); sync(); } };
        const fresh = profile.url ? track(ctx, exit, profile, gone, failed) : createVoice(ctx, exit, profile, seed++, gone);
        voices.add(fresh); voice = fresh; fresh.start(fade);
    }
    function toggle() {
        on = !on || muted(); armed = true;                  // düymənin basılması özü istifadəçi jestidir
        writeChoice(globalThis.localStorage, on);
        if (on && muted()) sound.setEnabled?.(true);        // musiqini açan adam səsi də istəyir
        sync();
    }
    // Seçim əvvəldən «açıq» idisə: zaldakı ilk toxunuşa qədər gözləyirik (brauzer də jestsiz səsə icazə vermir).
    const EVENTS = ["pointerup", "keydown", "click"];
    function gesture(e) {
        if (button.contains(e.target)) return;              // düymənin öz basılışını toggle() həll edir
        armed = true;
        if (!on || ac?.state === "running") { unwatch(); return; }
        sync();
    }
    function unwatch() { if (watched) EVENTS.forEach(name => watched.removeEventListener(name, gesture, true)); watched = null; }
    const onVisible = () => sync();
    document.addEventListener("visibilitychange", onVisible);
    const offSound = sound?.onChange?.(() => sync());
    paint();

    return {
        button,
        get on() { return on; },
        get playing() { return !!voice; },
        watch(root) { unwatch(); if (!on || dead) return; watched = root; EVENTS.forEach(name => root.addEventListener(name, gesture, true)); },
        setHall(hall) { choose(hall); sync(); },
        duck(value) { ducked = !!value; if (hush) hush.gain.setTargetAtTime(ducked ? DUCK : 1, ac.currentTime, 0.25); },
        setPaused(value) { paused = !!value; sync(); },
        destroy() {
            dead = true; unwatch();
            document.removeEventListener("visibilitychange", onVisible);
            offSound?.();
            voice = null; [...voices].forEach(v => v.kill()); voices.clear();
            if (ac && ac.state !== "closed") ac.close().catch(() => {});
            ac = null;
        },
    };
}
