// Proqramlaşdırma imtahanında vaxtın serverlə uyğunlaşması (sahib 2026-12-24).
//
// Əvvəl əlavə vaxt yalnız nəzarət kanalından (websocket) gəlirdi: nəzarətsiz imtahanda və ya kanal kəsiləndə tələbə
// səhifəni yeniləyənə qədər köhnə vaxtı görür, 00:00-da kodu vaxtından əvvəl təhvil verilirdi. İndi:
//   · hər yadda saxlama / «İşlət» cavabı qalan vaxtı gətirir (`apply`);
//   · tələbə heç nə yazmasa da hər POLL_MS-də bir yüngül sorğu gedir (`poll`);
//   · taymer 00:00-a çatanda təhvildən ƏVVƏL serverdən soruşulur (`confirmTimeUp`) — cavab gəlməsə gözlənilmir.
export var POLL_MS = 20000;
export var CONFIRM_MS = 4000;

export function createTimeSync(options) {
    var knownExtra = parseInt(options.extraTimeSeconds, 10) || 0;
    var later = options.setTimeout || function (fn, ms) { return window.setTimeout(fn, ms); };
    var asking = null;

    // Əlavə vaxtın CƏMİ gəlir; yalnız artım xəbər verilir (eyni xəbər iki yoldan gələ bilər).
    function noteExtra(total) {
        var value = parseInt(total, 10);
        if (isNaN(value) || value <= knownExtra) {
            return 0;
        }
        var added = value - knownExtra;
        knownExtra = value;
        return added;
    }

    function apply(body) {
        if (!body || options.isClosed()) {
            return;
        }
        var added = noteExtra(body.extra_time_seconds);
        if (body.remaining_seconds !== undefined && body.remaining_seconds !== null) {
            options.countdown.sync(body.remaining_seconds);
        } else if (added) {
            options.countdown.extend(added);
        }
        if (added) {
            options.onAdded(Math.round(added / 60));
        }
    }

    function poll() {
        if (!options.ask || options.isClosed()) {
            return Promise.resolve();
        }
        if (!asking) {
            asking = Promise.resolve(options.ask()).then(apply, function () {}).then(function () { asking = null; });
        }
        return asking;
    }

    return {
        apply: apply,
        poll: poll,
        // `submit` yalnız server də vaxtın bitdiyini deyəndə (və ya CONFIRM_MS ərzində cavab verməyəndə) çağırılır.
        confirmTimeUp: function (submit) {
            var decided = false;
            function decide() {
                if (!decided) {
                    decided = true;
                    if (options.countdown.isDone() && !options.isClosed()) {
                        submit();
                    }
                }
            }
            later(decide, CONFIRM_MS);
            return poll().then(decide);
        }
    };
}
