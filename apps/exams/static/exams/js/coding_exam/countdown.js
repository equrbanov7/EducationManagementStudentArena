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

    function begin() {
        timerId = (options.setInterval || window.setInterval)(tick, 1000);
        tick();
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
        start: begin,
        tick: tick,
        remaining: remaining,
        isDone: function () { return done; },
        // Nəzarətçinin əlavə vaxtı: yalnız artım (saniyə) deadline-a əlavə olunur.
        extend: function (seconds) {
            if (!done) {
                deadlineMs += seconds * 1000;
                tick();
            }
        },
        // 2026-12-24: serverin dediyi QALAN vaxt (hər iki istiqamətdə). 00:00-a çatmış taymer də yenidən işləyir —
        // əlavə vaxt son saniyədə verilə bilər. 2 saniyəyədək fərq şəbəkə gecikməsidir, taymer titrəmir.
        sync: function (seconds) {
            var left = parseInt(seconds, 10);
            if (isNaN(left) || (done ? left <= 0 : Math.abs(left - remaining()) <= 2)) {
                return false;
            }
            deadlineMs = now() + Math.max(0, left) * 1000;
            if (done) {
                done = false;
                begin();
            } else {
                tick();
            }
            return true;
        }
    };
}
