/* Məcburi kabinet videosu (sahib 2026-12-21) — accounts/cabinet_film.html.
 * Baxışı SERVER sayır: oynayarkən hər 15 saniyədən bir mövqe göndərilir, cavab təsdiqlənmiş mövqedir.
 * İrəli çəkmək baxılmış yerə qaytarılır; səhifə gizlənəndə video dayanır. */
(function () {
    "use strict";

    var root = document.querySelector("[data-cabinet-film]");
    var video = root && root.querySelector("[data-cfilm-video]");
    if (!video) { return; }

    var BEAT_MS = 15000;
    var SEEK_SLACK = 1.5;
    var MAX_RATE = 1.5;
    var duration = Number(root.dataset.duration) || 0;
    var watched = Number(root.dataset.position) || 0;
    var confirmed = watched;
    var done = false;
    var timer = null;
    var retry = null;
    var note = root.querySelector("[data-cfilm-note]");
    var meter = root.querySelector("[data-cfilm-meter]");
    var percent = root.querySelector("[data-cfilm-percent]");

    function say(key, warning) {
        note.textContent = note.getAttribute("data-text-" + key) || "";
        note.classList.toggle("is-warning", Boolean(warning));
    }

    function draw() {
        var value = done ? 100 : Math.min(99, Math.floor(100 * watched / (duration || 1)));
        meter.value = value;
        percent.textContent = value;
    }

    function finish() {
        if (done) { return; }
        done = true;
        window.clearInterval(timer);
        draw();
        note.hidden = true;
        var later = root.querySelector("[data-cfilm-later]");
        if (later) { later.hidden = true; }
        var panel = root.querySelector("[data-cfilm-done]");
        panel.hidden = false;
        if (document.fullscreenElement && document.exitFullscreen) { document.exitFullscreen().catch(function () {}); }
        panel.querySelector("a").focus();
        panel.scrollIntoView({ block: "center" });
    }

    function beat(options) {
        if (done) { return Promise.resolve(); }
        var body = new URLSearchParams({ position: String(watched) });
        if (options && options.start) { body.set("start", "1"); }
        return fetch(root.dataset.beatUrl, {
            method: "POST",
            credentials: "same-origin",
            keepalive: true,
            headers: { "X-CSRFToken": window.EMSCore.getCsrfToken() || "", "X-Requested-With": "XMLHttpRequest" },
            body: body
        }).then(function (response) {
            if (!response.ok) { throw new Error("http_" + response.status); }
            return response.json();
        }).then(function (data) {
            confirmed = data.position;
            if (data.done) { finish(); }
        });
    }

    function quietBeat(options) { return beat(options).catch(function () { /* növbəti siqnal fərqi bağlayır */ }); }

    video.addEventListener("loadedmetadata", function () {
        if (Number.isFinite(video.duration)) { duration = Math.min(duration || video.duration, video.duration); }
        if (watched > 0 && video.currentTime < 1) { video.currentTime = Math.min(watched, Math.max(0, duration - 6)); }
        draw();
    });

    video.addEventListener("timeupdate", function () {
        if (video.seeking || done) { return; }
        // Fon tabında hadisə saniyədə bir gəlir; daha böyük sıçrayış oynatma deyil.
        if (video.currentTime > watched && video.currentTime - watched <= 3) {
            watched = video.currentTime;
            draw();
        }
    });

    video.addEventListener("seeking", function () {
        if (!done && video.currentTime > watched + SEEK_SLACK) {
            video.currentTime = watched;
            say("seek", true);
        }
    });

    video.addEventListener("ratechange", function () {
        if (video.playbackRate > MAX_RATE) { video.playbackRate = MAX_RATE; }
    });

    video.addEventListener("playing", function () {
        if (done) { return; }
        window.clearTimeout(retry);
        say("seek", false);
        if (timer) { return; }
        quietBeat({ start: true });
        timer = window.setInterval(quietBeat, BEAT_MS);
    });

    video.addEventListener("pause", function () {
        window.clearInterval(timer);
        timer = null;
        if (!video.ended) { quietBeat(); }
    });

    video.addEventListener("ended", function () {
        if (done) { return; }
        watched = Math.max(watched, duration);
        beat().then(function () {
            if (done) { return; }
            // Server hamısını saymayıb (məs. siqnallar çatmayıb) — təsdiqlənmiş yerdən davam.
            watched = confirmed;
            video.currentTime = confirmed;
            draw();
            say("resync", true);
        }).catch(function () {
            say("error", true);
            retry = window.setTimeout(function () { video.dispatchEvent(new Event("ended")); }, 5000);
        });
    });

    // Yeniləmə və ya şəbəkə fasiləsi zamanı axın qırıla bilər — həmin yerdən yenidən yüklənir.
    video.addEventListener("error", function () {
        say("error", true);
        window.clearTimeout(retry);
        retry = window.setTimeout(function () { video.load(); }, 5000);
    });

    document.addEventListener("visibilitychange", function () {
        if (document.hidden && !video.paused && !done) {
            video.pause();
            say("hidden", true);
        }
    });

    draw();
})();
