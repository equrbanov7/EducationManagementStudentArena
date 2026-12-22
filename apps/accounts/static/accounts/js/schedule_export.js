/* «Cədvəl idarəetməsi» — cədvəlin Excel faylının yüklənməsi (2026-12-23).
 *
 *   · başlıqdakı link (açıq müəllim / qrup) və «Filtrlə yüklə» pəncərəsinin forması faylı arxa planda yükləyir:
 *     düymə «Fayl hazırlanır…» olur, ikinci klik sayılmır, xəta həmin yerdə yazılır (boş səhifə açılmır);
 *   · fakültə / kafedra seçiləndə qrup və müəllim siyahısı daralır (`data-faculties` / `data-chairs`);
 *   · Ctrl/Cmd/Shift ilə klik və `fetch`-siz brauzer — adi link və GET forması.
 *
 * AJAX-safe: yalnız `EMSDelegate` (document səviyyəsi); mətnlər `[data-sedit-export]` atributlarındadır.
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE || window.EMSScheduleExport) {
        return;
    }

    var DIALOG = "seditExport";
    var XLSX = "spreadsheetml";

    function supported() {
        return Boolean(window.fetch && window.URL && window.URL.createObjectURL && window.URLSearchParams);
    }

    function message(kind) {
        var root = document.querySelector("[data-sedit-export]");
        return root ? root.getAttribute("data-msg-" + kind) || "" : "";
    }

    function showError(node, text) {
        if (node) {
            node.textContent = text || "";
            node.hidden = !text;
        }
    }

    function setBusy(button, busy) {
        var label = button.querySelector("[data-sedit-export-label]");
        button.classList.toggle("is-export-busy", busy);
        if (busy) {
            button.setAttribute("aria-busy", "true");
        } else {
            button.removeAttribute("aria-busy");
        }
        if (!label) {
            return;
        }
        if (busy) {
            label.setAttribute("data-idle-text", label.textContent);
            label.textContent = message("busy") || label.textContent;
        } else {
            label.textContent = label.getAttribute("data-idle-text") || label.textContent;
        }
    }

    function filenameFrom(response) {
        var header = response.headers.get("Content-Disposition") || "";
        var utf = /filename\*=UTF-8''([^;]+)/i.exec(header);
        if (utf) {
            try {
                return decodeURIComponent(utf[1]);
            } catch (error) {
                /* pozulmuş ad — aşağıdakı sadə ad götürülür */
            }
        }
        var plain = /filename="([^"]+)"/i.exec(header);
        return plain ? plain[1] : "ders-cedveli.xlsx";
    }

    function save(blob, filename) {
        var url = window.URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.hidden = true;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () {
            window.URL.revokeObjectURL(url);
        }, 10000);
    }

    function failure(response) {
        // Giriş səhifəsinə yönləndirmə 200 qaytarır — fayl deyil, vaxtı bitmiş girişdir.
        if (response.status === 401 || response.redirected) {
            return "session";
        }
        if (response.status === 403) {
            return "denied";
        }
        return response.status === 400 || response.status === 404 ? "invalid" : "error";
    }

    function download(url, button, errorNode, done) {
        if (button.getAttribute("aria-busy") === "true") {
            return;
        }
        showError(errorNode, "");
        setBusy(button, true);
        window
            .fetch(url, { credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" } })
            .then(function (response) {
                var type = response.headers.get("Content-Type") || "";
                if (!response.ok || type.indexOf(XLSX) === -1) {
                    showError(errorNode, message(failure(response)) || message("error"));
                    return null;
                }
                return response.blob().then(function (blob) {
                    save(blob, filenameFrom(response));
                    if (done) {
                        done();
                    }
                });
            })
            .catch(function () {
                var core = window.EMSCore;
                var offline = window.navigator.onLine === false && core && core.offlineMessage ? core.offlineMessage() : "";
                showError(errorNode, offline || message("error"));
            })
            .then(function () {
                setBusy(button, false);
            });
    }

    DELEGATE.on("click", "[data-sedit-export-link]", function (event, link) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !supported()) {
            return;
        }
        event.preventDefault();
        var root = link.closest("[data-sedit-export]");
        download(link.href, link, root ? root.querySelector("[data-sedit-export-error]") : null);
    });

    /* ── «Filtrlə yüklə» pəncərəsi ───────────────────────────────────────── */

    function form() {
        return document.querySelector("[data-sedit-export-form]");
    }

    function refresh(select) {
        var api = window.EMSBootstrapSelect;
        if (api && typeof api.refresh === "function") {
            api.refresh(select);
        }
    }

    /* Seçilmiş fakültə / kafedraya aid olmayan qrup və müəllimlər gizlənir; seçilmiş dəyər gizlənibsə «Hamısı». */
    function narrow(box) {
        var chosen = {};
        box.querySelectorAll("[data-sedit-export-parent]").forEach(function (select) {
            var option = select.options[select.selectedIndex];
            chosen[select.getAttribute("data-sedit-export-parent")] = (option && option.getAttribute("data-key")) || "";
        });
        box.querySelectorAll("[data-sedit-export-child]").forEach(function (select) {
            Array.prototype.forEach.call(select.options, function (option) {
                option.hidden = Boolean(option.value) && Object.keys(chosen).some(function (name) {
                    var own = (option.getAttribute("data-" + name) || "").split(" ");
                    return chosen[name] !== "" && own.indexOf(chosen[name]) === -1;
                });
            });
            var current = select.options[select.selectedIndex];
            if (current && current.hidden) {
                select.value = "";
            }
            refresh(select);
        });
    }

    DELEGATE.on("change", "[data-sedit-export-parent]", function (event, select) {
        narrow(select.form);
    });

    DELEGATE.on("click", "[data-sedit-export-reset]", function () {
        var box = form();
        if (!box) {
            return;
        }
        box.querySelectorAll("select").forEach(function (select) {
            select.value = "";
            refresh(select);
        });
        narrow(box);
        showError(box.querySelector("[data-sedit-export-error]"), "");
    });

    DELEGATE.on("submit", "[data-sedit-export-form]", function (event, box) {
        var overlay = box.closest(".ems-overlay");
        var button = overlay ? overlay.querySelector("[data-sedit-export-submit]") : null;
        if (!button || !supported()) {
            return;
        }
        event.preventDefault();
        var params = new URLSearchParams();
        new FormData(box).forEach(function (value, name) {
            if (value) {
                params.append(name, value);
            }
        });
        download(box.getAttribute("action") + "?" + params, button, box.querySelector("[data-sedit-export-error]"), function () {
            if (window.EMSOverlay) {
                window.EMSOverlay.close(box);
            }
        });
    });

    DELEGATE.on("ems:overlay:open", "#" + DIALOG, function (event, overlay) {
        showError(overlay.querySelector("[data-sedit-export-error]"), "");
    });

    /* Bağlı seçicinin düyməsində Esc: Bootstrap hadisəni «işlənmiş» sayır və pəncərə açıq qalırdı.
       Siyahı AÇIQ olanda Bootstrap hadisəni buraxmır — əvvəl siyahı bağlanır. */
    DELEGATE.on("keydown", "#" + DIALOG + " .bootstrap-single-select__toggle:not(.show)", function (event, toggle) {
        if (event.key === "Escape" && window.EMSOverlay) {
            window.EMSOverlay.close(toggle);
        }
    });

    window.EMSScheduleExport = { narrow: narrow };
})(window, document);
