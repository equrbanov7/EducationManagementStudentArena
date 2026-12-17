// 2026-12-18 (QA #23): praktiki imtahan taymeri `remaining -= 1` ilə (interval tiki sayaraq) işləyirdi —
// gizli/yatmış tabda tiklər gecikir və taymer real vaxtdan geri qalırdı (server deadline-ı keçəndən sonra da
// «vaxt var» göstərirdi). İndi qalan vaxt hər tikdə və tab görünən olanda DEADLINE-dan hesablanır
// (take_exam/timers.js kimi).
export function createCountdown(options) {
    var now = options.now || function () { return Date.now(); };
    var deadlineMs = now() + (Math.max(0, parseInt(options.seconds, 10) || 0) * 1000);
    var done = false;
    var timerId = null;

    function remaining() {
        return Math.max(0, Math.ceil((deadlineMs - now()) / 1000));
    }

    function tick() {
        if (done) {
            return;
        }
        var left = remaining();
        options.onTick(left);
        if (left <= 0) {
            done = true;
            if (timerId !== null) {
                (options.clearInterval || window.clearInterval)(timerId);
            }
            options.onTimeUp();
        }
    }

    return {
        start: function () {
            timerId = (options.setInterval || window.setInterval)(tick, 1000);
            tick();
        },
        tick: tick,
        remaining: remaining,
        isDone: function () { return done; },
        // Nəzarətçinin əlavə vaxtı: yalnız artım (saniyə) deadline-a əlavə olunur.
        extend: function (seconds) {
            if (!done) {
                deadlineMs += seconds * 1000;
                tick();
            }
        }
    };
}
