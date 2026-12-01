/* Kabinet başında «doldurulmalı sorğu var» lenti (2026-12-02).
 * «Sonra» — göstərilən sorğu id-lərini kukiyə yazır (server 24 saat həmin sorğular üçün lenti
 * göstərmir) və lenti gizlədir. «Sorğunu doldur» yeni tabda açılır; lent bu səhifədə gizlənir
 * (növbəti yükləmədə server vəziyyəti yenidən yoxlayır). AJAX-safe: yalnız EMSDelegate.
 */
(function () {
    "use strict";

    if (!window.EMSDelegate || window.__emsSurveyNoticeBound) {
        return;
    }
    window.__emsSurveyNoticeBound = true;

    var MAX_IDS = 40;

    function readCookie(name) {
        var parts = document.cookie ? document.cookie.split(";") : [];
        for (var i = 0; i < parts.length; i++) {
            var pair = parts[i].trim();
            if (pair.indexOf(name + "=") === 0) {
                return decodeURIComponent(pair.slice(name.length + 1));
            }
        }
        return "";
    }

    function remember(banner) {
        var name = banner.getAttribute("data-svn-cookie");
        if (!name) {
            return;
        }
        var maxAge = parseInt(banner.getAttribute("data-svn-max-age"), 10) || 86400;
        var ids = (banner.getAttribute("data-svn-ids") || "").split(".");
        var known = readCookie(name).split(".");
        var merged = [];
        ids.concat(known).forEach(function (id) {
            if (/^[0-9a-f-]{32,36}$/i.test(id) && merged.indexOf(id) === -1) {
                merged.push(id);
            }
        });
        var secure = window.location.protocol === "https:" ? "; Secure" : "";
        document.cookie =
            name + "=" + merged.slice(0, MAX_IDS).join(".") + "; Max-Age=" + maxAge + "; Path=/; SameSite=Lax" + secure;
    }

    function hide(banner) {
        banner.hidden = true;
        banner.setAttribute("aria-hidden", "true");
    }

    window.EMSDelegate.on("click", "[data-svn-later]", function (event, button) {
        var banner = button.closest("[data-svn]");
        if (!banner) {
            return;
        }
        event.preventDefault();
        remember(banner);
        hide(banner);
    });

    window.EMSDelegate.on("click", "[data-svn] .svn__go", function (event, link) {
        var banner = link.closest("[data-svn]");
        if (banner) {
            window.setTimeout(function () {
                hide(banner);
            }, 0);
        }
    });
})();
