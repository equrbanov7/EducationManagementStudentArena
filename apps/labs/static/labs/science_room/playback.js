// One local clock per open workbench. Time spent paused is excluded.
export function createPlayback({ onFrame, onState, onComplete }) {
    let state = "idle";
    let duration = 1;
    let elapsed = 0;
    let startedAt = 0;
    let timer = null;
    const preference = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

    function setState(next) {
        state = next;
        onState?.(next);
    }
    function clearTimer() {
        if (timer !== null) clearTimeout(timer);
        timer = null;
    }
    function draw() {
        onFrame?.({ elapsed, progress: elapsed / duration, reducedMotion: Boolean(preference?.matches) });
    }
    function tick() {
        if (state !== "running") return;
        elapsed = Math.min(duration, (performance.now() - startedAt) / 1000);
        draw();
        if (state !== "running") return;
        if (elapsed >= duration) {
            timer = null;
            setState("completed");
            onComplete?.();
        } else {
            // Discrete observations when the user requests less motion.
            const interval = preference?.matches ? 250 : 1000 / 24;
            timer = setTimeout(tick, Math.min(interval, (duration - elapsed) * 1000));
        }
    }
    function begin() {
        startedAt = performance.now() - elapsed * 1000;
        setState("running");
        tick();
    }
    return {
        get state() { return state; },
        start(seconds = 6) {
            clearTimer();
            duration = Number.isFinite(seconds) && seconds > 0 ? seconds : 6;
            elapsed = 0;
            begin();
        },
        pause() {
            if (state !== "running") return;
            clearTimer();
            setState("paused");
        },
        resume() {
            if (state === "paused") begin();
        },
        reset() {
            clearTimer();
            elapsed = 0;
            setState("idle");
        }
    };
}
