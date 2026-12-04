/* =========================================================================
   Sorğu qurucusu — yadda saxlanmamış dəyişiklik qoruyucusu (sahib 2026-12-04).

   «Nəyisə dəyişəndə “Dərc et”-ə vuranda xəbərdarlıq gəlsin: yadda saxlanmayıbsa, əvvəl saxlanılsın.»

   * İzlənən formalar: ayarlar (`form[data-svb-settings]`) və görünən sahəsi olan hər redaktor forması
     (`form[data-svb-op]` — sual / bölmə redaktəsi, yeni sual). Yalnız gizli sahəli (sıra / sil) formalar
     izlənmir.
   * Formaya ilk toxunuşda (fokus / klik) vəziyyəti yadda saxlanır; cari vəziyyət ondan fərqlidirsə forma
     «çirkli»dir (dəyişib geri qaytarılan sahə çirk sayılmır). Göndərişdə (adi POST və ya XHR) təmizlənir;
     redaktor XHR ilə yenidən render olunanda DOM-dan çıxan formalar siyahıdan düşür.
   * Qorunan əməllər (`[data-svb-guard]` — «Dərc et», «Bağla», «Arxivlə», «Formaya bax» və s.):
     çirkli forma varsa klik DAYANDIRILIR (EMSConfirm-dən əvvəl, capture fazasında) və pəncərə çıxır;
     «Yadda saxlamağa keç» — ilk çirkli formanın «Yadda saxla» düyməsinə fokus.
   * Tab-lar arası keçid / səhifədən çıxış — brauzerin standart `beforeunload` xəbərdarlığı.

   AJAX-SAFE: sənəd səviyyəli dinləyicilər bir dəfə bağlanır (bayraq), EMSReady ilə.
   Mətnlər `[data-svb-unsaved]` kökünün data-* atributlarındadır.
   ========================================================================= */
(function (window, document) {
    "use strict";

    // forma → ilk fokus anındakı vəziyyət (serializasiya). Çirkli = cari vəziyyət ondan fərqlidir.
    var snapshots = new WeakMap();
    var seen = [];

    function isTracked(form) {
        if (!form || !form.matches) {
            return false;
        }
        if (form.matches("form[data-svb-settings]")) {
            return true;
        }
        return form.matches("form[data-svb-op]") && Boolean(form.querySelector(
            "input:not([type='hidden']), textarea, select"
        ));
    }

    function serialize(form) {
        var parts = [];
        var items = form.elements;
        for (var i = 0; i < items.length; i += 1) {
            var el = items[i];
            if (!el.name || el.type === "hidden" || el.type === "submit" || el.type === "button") {
                continue;
            }
            if (el.type === "checkbox" || el.type === "radio") {
                parts.push(el.name + "=" + (el.checked ? el.value : ""));
            } else if (el.tagName === "SELECT" && el.multiple) {
                var picked = [];
                for (var j = 0; j < el.options.length; j += 1) {
                    if (el.options[j].selected) {
                        picked.push(el.options[j].value);
                    }
                }
                parts.push(el.name + "=" + picked.join(","));
            } else {
                parts.push(el.name + "=" + (el.value || ""));
            }
        }
        return parts.join("\u0001");
    }

    function remember(form) {
        if (isTracked(form) && !snapshots.has(form)) {
            snapshots.set(form, serialize(form));
            seen.push(form);
        }
    }

    function prune() {
        seen = seen.filter(function (form) {
            return document.contains(form);
        });
        return seen.filter(function (form) {
            return snapshots.get(form) !== serialize(form);
        });
    }

    function markClean(form) {
        if (snapshots.has(form)) {
            snapshots.set(form, serialize(form));
        }
    }

    function root() {
        return document.querySelector("[data-svb-unsaved]");
    }

    function saveButton(form) {
        return form.querySelector("button[type='submit'], input[type='submit']");
    }

    function revealForm(form) {
        var details = form.closest("details");
        if (details && !details.open) {
            details.open = true;
        }
        var button = saveButton(form) || form.querySelector("input, textarea, select");
        if (button) {
            button.scrollIntoView({ behavior: "smooth", block: "center" });
            window.setTimeout(function () {
                button.focus({ preventScroll: true });
            }, 250);
        }
    }

    function warn() {
        var box = root();
        var body = box ? box.getAttribute("data-svb-unsaved") : "";
        var first = prune()[0];
        if (!window.EMSConfirm || !window.EMSConfirm.open) {
            window.alert(body);
            if (first) {
                revealForm(first);
            }
            return;
        }
        window.EMSConfirm.open({
            title: box ? box.getAttribute("data-svb-unsaved-title") : "",
            body: body,
            confirmLabel: box ? box.getAttribute("data-svb-unsaved-go") : "",
            danger: false,
        }).then(function (ok) {
            if (ok && first) {
                revealForm(first);
            }
        });
    }

    function onGuardClick(event) {
        var target = event.target && event.target.closest ? event.target : null;
        if (!target || !prune().length) {
            return;
        }
        var guard = target.closest("a[data-svb-guard]");
        if (!guard) {
            var button = target.closest("button[type='submit'], input[type='submit']");
            guard = button && button.form && button.form.matches("form[data-svb-guard]") ? button : null;
        }
        if (!guard) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        warn();
    }

    function bind() {
        if (window.__emsSvbUnsavedBound) {
            return;
        }
        window.__emsSvbUnsavedBound = true;
        // İlk fokus (və ya klik) — istifadəçi dəyişməzdən ƏVVƏL vəziyyət götürülür; komponentlərin
        // yüklənmə zamanı proqramla göndərdiyi `change` hadisələri belə çirk sayılmır.
        document.addEventListener("focusin", function (event) {
            var form = event.target && event.target.closest ? event.target.closest("form") : null;
            remember(form);
        }, true);
        ["pointerdown", "keydown", "beforeinput"].forEach(function (type) {
            document.addEventListener(type, function (event) {
                var form = event.target && event.target.closest ? event.target.closest("form") : null;
                remember(form);
            }, true);
        });
        document.addEventListener("submit", function (event) {
            markClean(event.target);
        }, true);
        document.addEventListener("click", onGuardClick, true);
        window.addEventListener("beforeunload", function (event) {
            if (root() && prune().length) {
                event.preventDefault();
                event.returnValue = "";
            }
        });
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    } else {
        document.addEventListener("DOMContentLoaded", bind);
    }
})(window, document);
