// Laboratoriya səsləri — fayl YOXDUR, hamısı WebAudio ilə sintez olunur (CSP: xarici mənbə lazım deyil).
//   sound.play("boom", {volume, pitch})  — birdəfəlik effekt
//   const h = sound.loop("boil", {volume}); h.set({volume, pitch}); h.stop();  — davamlı səs
//   sound.enabled / sound.setEnabled(bool) — seçim localStorage-də qalır; sound.stopAll().
// Effektlər: click tick pop drop pour fizz sizzle hiss whoosh hit thud clink ding error zap boom bang crack
//            engine-rev brake. Dövrlər: boil flame fizz hum engine wind.
// AudioContext yalnız istifadəçi jestindən sonra yaranır (brauzer qaydası); səhifə gizlənəndə dayanır.

const KEY = "ems-lab-sound";

export function createSound() {
    let ac = null, master = null, noiseBuf = null;
    let enabled = true;
    try { enabled = localStorage.getItem(KEY) !== "0"; } catch { /* gizli rejim */ }
    const loops = new Set();
    const listeners = new Set();
    let recent = 0, windowStart = 0, paused = false;
    const level = () => (enabled && !paused ? 0.55 : 0);

    function context() {
        if (ac) return ac;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC(); } catch { return null; }
        master = ac.createGain();
        master.gain.value = enabled ? 0.55 : 0;
        const limiter = ac.createDynamicsCompressor();
        limiter.threshold.value = -14; limiter.ratio.value = 8; limiter.attack.value = 0.003;
        master.connect(limiter).connect(ac.destination);
        const len = ac.sampleRate * 2;
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        return ac;
    }
    function ready() {
        if (!enabled || paused || document.hidden) return null;
        const ctx = context();
        if (!ctx) return null;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        return ctx.state === "closed" ? null : ctx;
    }
    const env = (param, t, peak, attack, decay) => {
        param.cancelScheduledValues(t);
        param.setValueAtTime(0.0001, t);
        param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
        param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    };
    function tone(ctx, t, {type = "sine", from, to = from, dur = 0.2, peak = 0.3, attack = 0.005, out = master}) {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, t);
        if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
        env(g.gain, t, peak, attack, dur);
        osc.connect(g).connect(out);
        osc.start(t); osc.stop(t + attack + dur + 0.05);
    }
    function noise(ctx, t, {filter = "bandpass", from = 1000, to = from, q = 1, dur = 0.3, peak = 0.3, attack = 0.005, out = master}) {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noiseBuf; src.loop = true;
        f.type = filter; f.Q.value = q;
        f.frequency.setValueAtTime(from, t);
        if (to !== from) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
        env(g.gain, t, peak, attack, dur);
        src.connect(f).connect(g).connect(out);
        src.start(t, Math.random()); src.stop(t + attack + dur + 0.05);
    }

    const ONE = {
        click: (c, t, v, p) => tone(c, t, {type: "square", from: 1800 * p, to: 900 * p, dur: 0.03, peak: 0.12 * v}),
        tick: (c, t, v, p) => tone(c, t, {type: "triangle", from: 1200 * p, dur: 0.04, peak: 0.16 * v}),
        pop: (c, t, v, p) => tone(c, t, {from: 520 * p, to: 1500 * p, dur: 0.07, peak: 0.25 * v}),
        drop: (c, t, v, p) => tone(c, t, {from: 900 * p, to: 380 * p, dur: 0.11, peak: 0.25 * v}),
        pour: (c, t, v, p) => noise(c, t, {from: 1400 * p, to: 700 * p, q: 0.8, dur: 0.6, peak: 0.16 * v, attack: 0.05}),
        fizz: (c, t, v, p) => noise(c, t, {filter: "highpass", from: 3800 * p, dur: 0.7, peak: 0.14 * v, attack: 0.02}),
        sizzle: (c, t, v, p) => noise(c, t, {filter: "highpass", from: 5200 * p, dur: 1.1, peak: 0.12 * v, attack: 0.03}),
        hiss: (c, t, v, p) => noise(c, t, {filter: "bandpass", from: 6000 * p, q: 0.6, dur: 0.9, peak: 0.12 * v, attack: 0.08}),
        whoosh: (c, t, v, p) => noise(c, t, {from: 300 * p, to: 2400 * p, q: 1.4, dur: 0.35, peak: 0.25 * v, attack: 0.06}),
        hit: (c, t, v, p) => { tone(c, t, {from: 190 * p, to: 70 * p, dur: 0.14, peak: 0.5 * v}); noise(c, t, {from: 1800, q: 0.7, dur: 0.05, peak: 0.25 * v}); },
        thud: (c, t, v, p) => tone(c, t, {from: 110 * p, to: 45 * p, dur: 0.22, peak: 0.55 * v}),
        clink: (c, t, v, p) => { tone(c, t, {from: 2300 * p, dur: 0.25, peak: 0.14 * v}); tone(c, t, {from: 3470 * p, dur: 0.18, peak: 0.08 * v}); },
        ding: (c, t, v, p) => { tone(c, t, {from: 880 * p, dur: 0.5, peak: 0.2 * v}); tone(c, t + 0.09, {from: 1318.5 * p, dur: 0.6, peak: 0.18 * v}); },
        error: (c, t, v, p) => { tone(c, t, {type: "sawtooth", from: 220 * p, dur: 0.12, peak: 0.1 * v}); tone(c, t + 0.13, {type: "sawtooth", from: 165 * p, dur: 0.18, peak: 0.1 * v}); },
        zap: (c, t, v, p) => { tone(c, t, {type: "sawtooth", from: 1900 * p, to: 160 * p, dur: 0.16, peak: 0.16 * v}); noise(c, t, {filter: "highpass", from: 4000, dur: 0.1, peak: 0.14 * v}); },
        crack: (c, t, v, p) => noise(c, t, {filter: "highpass", from: 2500 * p, dur: 0.06, peak: 0.5 * v, attack: 0.001}),
        bang: (c, t, v, p) => { noise(c, t, {filter: "lowpass", from: 5000 * p, to: 300, dur: 0.3, peak: 0.7 * v, attack: 0.001}); tone(c, t, {from: 160 * p, to: 40, dur: 0.3, peak: 0.6 * v}); },
        boom: (c, t, v, p) => {
            noise(c, t, {filter: "lowpass", from: 2600 * p, to: 80, dur: 1.3, peak: 0.9 * v, attack: 0.002});
            tone(c, t, {from: 95 * p, to: 28, dur: 1.0, peak: 0.9 * v});
            noise(c, t + 0.05, {filter: "bandpass", from: 500, to: 120, q: 0.5, dur: 1.6, peak: 0.25 * v, attack: 0.2});
        },
        "engine-rev": (c, t, v, p) => tone(c, t, {type: "sawtooth", from: 70 * p, to: 210 * p, dur: 0.7, peak: 0.16 * v, attack: 0.05}),
        brake: (c, t, v, p) => { tone(c, t, {type: "sawtooth", from: 1500 * p, to: 1150 * p, dur: 0.6, peak: 0.07 * v, attack: 0.03}); noise(c, t, {from: 2600, q: 3, dur: 0.6, peak: 0.12 * v, attack: 0.03}); },
    };

    // Davamlı səslər: {source qurucusu} → gain/pitch idarəsi.
    const LOOP = {
        boil: c => ({noise: {filter: "lowpass", freq: 520, q: 1.2}, lfo: {rate: 13, depth: 0.7}}),
        flame: c => ({noise: {filter: "lowpass", freq: 380, q: 0.4}, lfo: {rate: 6, depth: 0.25}}),
        fizz: c => ({noise: {filter: "highpass", freq: 4200, q: 0.5}, lfo: {rate: 21, depth: 0.35}}),
        wind: c => ({noise: {filter: "bandpass", freq: 700, q: 0.7}, lfo: {rate: 0.6, depth: 0.4}}),
        hum: c => ({osc: {type: "sawtooth", freq: 100}, filter: 420}),
        engine: c => ({osc: {type: "sawtooth", freq: 62}, filter: 900, lfo: {rate: 24, depth: 0.35}}),
    };

    function play(name, {volume = 1, pitch = 1, delay = 0} = {}) {
        const make = ONE[name];
        const ctx = make && ready();
        if (!ctx) return;
        // Səs seli olmasın: 100 ms pəncərədə ən çox 6 effekt.
        const now = performance.now();
        if (now - windowStart > 100) { windowStart = now; recent = 0; }
        if (++recent > 6) return;
        try { make(ctx, ctx.currentTime + 0.005 + delay, Math.max(0, Math.min(1.5, volume)), Math.max(0.25, Math.min(4, pitch))); } catch { /* səs kritik deyil */ }
    }

    function loop(name, {volume = 0.5, pitch = 1} = {}) {
        const spec = LOOP[name]?.();
        const dead = {set() {}, stop() {}, active: false};
        const ctx = spec && context();
        if (!ctx) return dead;
        if (enabled && !document.hidden && ctx.state === "suspended") ctx.resume().catch(() => {});
        const g = ctx.createGain();
        g.gain.value = 0.0001;
        g.connect(master);
        const nodes = [];
        let tune = null, base = 1;
        if (spec.noise) {
            const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
            src.buffer = noiseBuf; src.loop = true;
            f.type = spec.noise.filter; f.frequency.value = spec.noise.freq; f.Q.value = spec.noise.q;
            src.connect(f).connect(g); src.start(0, Math.random());
            nodes.push(src); tune = f.frequency; base = spec.noise.freq;
        } else {
            const osc = ctx.createOscillator(), f = ctx.createBiquadFilter();
            osc.type = spec.osc.type; osc.frequency.value = spec.osc.freq;
            f.type = "lowpass"; f.frequency.value = spec.filter;
            osc.connect(f).connect(g); osc.start();
            nodes.push(osc); tune = osc.frequency; base = spec.osc.freq;
        }
        if (spec.lfo) {
            const lfo = ctx.createOscillator(), depth = ctx.createGain(), am = ctx.createGain();
            lfo.frequency.value = spec.lfo.rate; depth.gain.value = spec.lfo.depth;
            am.gain.value = 1;
            g.disconnect(); g.connect(am).connect(master);
            lfo.connect(depth).connect(am.gain); lfo.start();
            nodes.push(lfo);
        }
        const handle = {
            active: true,
            set({volume: v, pitch: p} = {}) {
                if (!handle.active) return;
                const t = ctx.currentTime;
                if (v != null) g.gain.setTargetAtTime(Math.max(0.0001, Math.min(1, v) * 0.5), t, 0.08);
                if (p != null) tune.setTargetAtTime(base * Math.max(0.2, Math.min(6, p)), t, 0.08);
            },
            stop() {
                if (!handle.active) return;
                handle.active = false;
                loops.delete(handle);
                const t = ctx.currentTime;
                g.gain.setTargetAtTime(0.0001, t, 0.06);
                for (const n of nodes) { try { n.stop(t + 0.4); } catch { /* artıq dayanıb */ } }
            },
        };
        loops.add(handle);
        handle.set({volume, pitch});
        return handle;
    }

    /** Öz sintezin (saitlər, harmoniklər): build(audioContext, çıxış) → {nodes: [mənbələr], …}. Qaytarır {ctx, parts, stop, active}. */
    function custom(build, {volume = 0.5} = {}) {
        const dead = {ctx: null, parts: null, active: false, volume() {}, stop() {}};
        const ctx = ready();
        if (!ctx) return dead;
        const g = ctx.createGain();
        g.gain.value = 0.0001; g.connect(master);
        const parts = build(ctx, g) || {};
        const handle = {
            ctx, parts, active: true,
            volume(v) { if (handle.active) g.gain.setTargetAtTime(Math.max(0.0001, Math.min(1, v)), ctx.currentTime, 0.03); },
            stop() {
                if (!handle.active) return;
                handle.active = false;
                loops.delete(handle);
                g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
                for (const n of parts.nodes || []) { try { n.stop(ctx.currentTime + 0.3); } catch { /* artıq dayanıb */ } }
            },
        };
        loops.add(handle);
        handle.volume(volume);
        return handle;
    }

    function setEnabled(value) {
        enabled = !!value;
        try { localStorage.setItem(KEY, enabled ? "1" : "0"); } catch { /* gizli rejim */ }
        if (master && ac) master.gain.setTargetAtTime(level(), ac.currentTime, 0.03);
        if (enabled) { const ctx = context(); if (ctx?.state === "suspended") ctx.resume().catch(() => {}); }
        listeners.forEach(fn => fn(enabled));
    }
    const onVisibility = () => { if (ac && document.hidden && ac.state === "running") ac.suspend().catch(() => {}); else if (ac && !document.hidden && enabled && loops.size) ac.resume().catch(() => {}); };
    document.addEventListener("visibilitychange", onVisibility);

    return {
        play, loop, custom, setEnabled,
        get enabled() { return enabled; },
        onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        stopAll() { [...loops].forEach(h => h.stop()); },
        /** Fasilədə dövrləri susdur, davamda qaytar. */
        setPaused(value) { paused = !!value; if (ac && master) master.gain.setTargetAtTime(level(), ac.currentTime, 0.05); },
        names: Object.keys(ONE), loopNames: Object.keys(LOOP),
    };
}
