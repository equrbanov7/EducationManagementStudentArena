(function (ns, window, document) {
    "use strict";

    // Sahib 2026-12-18 (apellyasiya «seçmədiyim variant seçilib»): sual şəkli `loading="lazy"` ilə slide
    // göstəriləndən SONRA yüklənir və ölçüsü əvvəlcədən bilinmir — şəkil gələndə variantlar aşağı sürüşür,
    // tələbənin kliki qonşu varianta düşə bilirdi. Həll (bütün şəkilləri əvvəlcədən yükləmədən):
    //   * göstərilən slide-ın şəkilləri yüklənənə qədər variantlar kliklənmir (`is-media-loading`, ən çox 4 s);
    //   * NÖVBƏTİ slide-ın şəkilləri əvvəlcədən (eager) yüklənir — tələbə ora çatanda yer artıq məlumdur.
    var MAX_WAIT_MS = 4000;

    function pendingImages(slide) {
        return Array.prototype.filter.call(slide.querySelectorAll("img"), function (img) {
            return !img.complete;
        });
    }

    function eager(img) {
        if (img.getAttribute("loading") === "lazy") {
            img.setAttribute("loading", "eager");
        }
    }

    ns.mediaGuard = {
        prime: function (slide) {
            if (!slide) return;
            Array.prototype.forEach.call(slide.querySelectorAll("img"), eager);
        },

        guard: function (slide) {
            if (!slide) return;
            ns.mediaGuard.prime(slide);
            var pending = pendingImages(slide);
            if (!pending.length) {
                slide.classList.remove("is-media-loading");
                return;
            }
            var token = String(Date.now()) + ":" + String(Math.random());
            slide.setAttribute("data-media-guard", token);
            slide.classList.add("is-media-loading");
            var left = pending.length;
            var release = function () {
                if (slide.getAttribute("data-media-guard") !== token) return;
                slide.removeAttribute("data-media-guard");
                slide.classList.remove("is-media-loading");
            };
            var settle = function () {
                left -= 1;
                if (left <= 0) release();
            };
            pending.forEach(function (img) {
                img.addEventListener("load", settle, { once: true });
                img.addEventListener("error", settle, { once: true });
            });
            window.setTimeout(release, MAX_WAIT_MS);
        }
    };
})(window.EMSTakeExam = window.EMSTakeExam || {}, window, document);
