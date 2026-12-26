// Zalın öz musiqisi: serverdəki yazı fasiləsiz dövrədə səslənir. Yaradılan ab-hava ilə (ambience.js) eyni quruluşdur:
// start(fade) / stop(fade) / kill(). Fayl açılmasa onFail çağırılır və zal öz ab-havasına qayıdır.

/** Hazır yazının səviyyəsi: ab-havadan ucadır (yazılar sakit yerlərə malikdir), amma effektlərdən (0.55) alçaq qalır. */
export const TRACK_LEVEL = 0.4;

const quiet = fn => { try { fn(); } catch { /* düyün artıq dayanıb */ } };

/** Səs qurucusu: hər yazının qaldığı yer yadda saxlanır (zala qayıdanda əvvəldən başlamır). */
export function createTracks(makeAudio = url => { const a = new Audio(); a.loop = true; a.preload = "auto"; a.src = url; return a; }) {
    const places = new Map();
    return function track(ac, out, profile, onGone, onFail) {
        const audio = makeAudio(profile.url), source = ac.createMediaElementSource(audio), g = ac.createGain();
        let gone = false, stopped = false, cleaner = 0;
        g.gain.value = 0; source.connect(g); g.connect(out);
        const fail = () => { if (stopped || gone) return; clean(); onFail?.(); };
        const place = () => { const at = places.get(profile.url); if (at) quiet(() => { audio.currentTime = at; }); };
        audio.addEventListener("error", fail);
        audio.addEventListener("loadedmetadata", place, {once: true});
        function clean() {
            if (gone) return;
            gone = true; stopped = true; clearTimeout(cleaner);
            places.set(profile.url, audio.currentTime || places.get(profile.url) || 0);
            audio.removeEventListener("error", fail);
            quiet(() => audio.pause());
            quiet(() => { audio.removeAttribute("src"); audio.load(); });   // yükləmə də dayansın
            quiet(() => source.disconnect()); quiet(() => g.disconnect());
            onGone?.();
        }
        return {
            profile,
            start(fade) {
                const t = ac.currentTime;
                g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(TRACK_LEVEL, t + fade);
                Promise.resolve(audio.play()).catch(fail);
            },
            stop(fade) {
                if (stopped) return;
                stopped = true;
                const t = ac.currentTime;
                quiet(() => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); });
                cleaner = setTimeout(clean, (fade + 0.1) * 1000);
            },
            kill: clean,
        };
    };
}
