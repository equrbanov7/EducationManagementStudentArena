/* Tələbənin nəticələri səhifəsi — «Düzəlt» dialoqu və #fenn-… keçidi (sahib 2026-12-25). */
(function () {
    "use strict";

    function form() {
        return document.getElementById("srpCorrectForm");
    }

    function showError(root, text) {
        var box = root.querySelector(".js-srp-error");
        box.textContent = text || "";
        box.hidden = !text;
    }

    function pickedCell(root) {
        var picked = root.querySelector('input[name="cell"]:checked');
        return picked ? picked.value : "";
    }

    /* Bal siyahıdan seçilir: 0-dan həmin balın yuxarı həddinə qədər (giriş 0–50, çıxış 0–50). */
    function fillScores(root, max, orig) {
        var select = root.elements.score;
        select.textContent = "";
        select.add(new Option(select.dataset.placeholder, ""));
        for (var n = 0; n <= max; n += 1) {
            select.add(new Option(String(n), String(n)));
        }
        // Köçürülmüş kəsr balı («22.5») dəyişmədən təsdiqləmək üçün siyahıda qalır.
        if (orig && !/^\d+$/.test(orig)) {
            select.add(new Option(orig, orig));
        }
        select.value = "";
        if (select._refreshBootstrapSelect) {
            select._refreshBootstrapSelect();
        }
    }

    function syncCell(root) {
        var cell = pickedCell(root);
        var value = root.dataset[cell] || "";
        root.elements.orig.value = value;
        root.querySelector(".js-srp-old").textContent = value || "—";
        fillScores(root, Number(cell === "entry" ? root.dataset.entryMax : root.dataset.max), value);
        showSum(root);
        showError(root, "");
    }

    /* Giriş + çıxış; yeni bal seçilməyibsə hazırkı ballarla. */
    function total(root) {
        var cell = pickedCell(root);
        var score = root.elements.score.value;
        var entry = root.dataset.entry;
        var exit = cell === "exam" ? root.dataset.exam : root.dataset.retake || root.dataset.exam;
        if (score !== "") {
            if (cell === "entry") {
                entry = score;
            } else {
                exit = score;
            }
        }
        return { entry: Number(entry || 0), exit: Number(exit || 0) };
    }

    function showSum(root) {
        var part = total(root);
        root.querySelector(".js-srp-sum").textContent = root
            .querySelector(".js-srp-msg")
            .dataset.total.replace("{a}", String(part.entry))
            .replace("{b}", String(part.exit))
            .replace("{c}", String(part.entry + part.exit));
    }

    window.EMSDelegate.on("click", ".js-srp-correct", function (event, btn) {
        var root = form();
        if (!root) {
            return;
        }
        var data = btn.dataset;
        root.reset();
        root.dataset.exam = data.exam || "";
        root.dataset.retake = data.retake || "";
        root.dataset.entry = data.entry || "";
        root.dataset.max = data.max || "50";
        root.dataset.entryMax = data.entryMax || "50";
        root.elements.enrollment.value = data.enrollment;
        root.querySelector(".js-srp-subject").textContent = data.subject;
        var open = { entry: data.entryOpen === "1", exam: data.examOpen === "1", retake: data.retakeOpen === "1" };
        ["entry", "exam", "retake"].forEach(function (cell) {
            root.querySelector(".js-srp-cell-" + cell).hidden = !open[cell];
        });
        root.querySelector(".js-srp-entry-note").hidden = open.entry;
        // 25 % varsa yekunu o müəyyən edir — standart seçim odur.
        root.querySelector('input[name="cell"][value="' + (open.retake ? "retake" : open.exam ? "exam" : "entry") + '"]').checked = true;
        syncCell(root);
        window.EMSOverlay.open("srpCorrect");
    });

    window.EMSDelegate.on("change", '#srpCorrectForm input[name="cell"]', function () {
        syncCell(form());
    });

    window.EMSDelegate.on("change", "#srpScore", function () {
        showSum(form());
        showError(form(), "");
    });

    function problem(root, messages) {
        var picker = root.querySelector(".srp-change .bootstrap-single-select__toggle") || root.elements.score;
        if (root.elements.score.value === "") {
            return [messages.score, picker];
        }
        var part = total(root);
        if (part.entry + part.exit > 100) {
            return [messages.over, picker];
        }
        if (root.elements.reason.value.trim().length < Number(root.elements.reason.minLength || 1)) {
            return [messages.reason, root.elements.reason];
        }
        return null;
    }

    window.EMSDelegate.on("submit", "#srpCorrectForm", function (event, root) {
        event.preventDefault();
        var messages = root.querySelector(".js-srp-msg").dataset;
        var button = root.querySelector(".js-srp-save");
        var bad = problem(root, messages);
        if (bad) {
            showError(root, bad[0]);
            bad[1].focus();
            return;
        }
        if (button.disabled) {
            return;
        }
        button.disabled = true;
        showError(root, "");
        window
            .fetch(root.action, {
                method: "POST",
                body: new FormData(root),
                credentials: "same-origin",
                headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
            })
            .then(function (response) {
                return response.json();
            })
            .then(function (data) {
                if (!data.ok) {
                    throw { shown: data.error };
                }
                if (window.EMSToast) {
                    window.EMSToast.show(data.message, "success");
                }
                window.location.hash = "fenn-" + root.elements.enrollment.value;
                window.setTimeout(function () {
                    window.location.reload();
                }, 900);
            })
            .catch(function (error) {
                button.disabled = false;
                showError(root, (error && error.shown) || messages.network);
            });
    });

    /* İmtahan cəhdləri: qiymətlər göründükdən sonra gətirilir (serverdə hesablanması 1–3 saniyə çəkir). */
    window.EMSReady(function () {
        var box = document.querySelector(".js-srp-history");
        if (!box || box.dataset.loading) {
            return;
        }
        box.dataset.loading = "1";
        window
            .fetch(box.dataset.url, { credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" } })
            .then(function (response) {
                if (!response.ok || response.redirected) {
                    throw new Error("history");
                }
                return response.text();
            })
            .then(function (html) {
                box.innerHTML = html;
            })
            .catch(function () {
                box.textContent = box.dataset.error;
            });
    });

    /* Bildirişdən / düzəlişdən sonra: hədəf fənnin ili və semestri açılır. */
    window.EMSReady(function () {
        var id = window.location.hash.slice(1);
        var row = id.indexOf("fenn-") === 0 ? document.getElementById(id) : null;
        if (!row) {
            return;
        }
        for (var box = row.closest("details"); box; box = box.parentElement.closest("details")) {
            box.open = true;
        }
        row.classList.add("srp-row--target");
        // Yenilənmədən sonra brauzer əvvəlki sürüşmə yerini qaytarır — hədəf ondan sonra göstərilir.
        var show = function () {
            window.setTimeout(function () {
                row.scrollIntoView({ block: "center" });
            }, 60);
        };
        if (document.readyState === "complete") {
            show();
        } else {
            window.addEventListener("load", show, { once: true });
        }
    });
})();
