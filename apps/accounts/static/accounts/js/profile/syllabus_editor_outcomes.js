/* Sillabus redaktoru — təlim nəticələrinin ƏLAVƏ / SİLİNMƏSİ və sərbəst iş strukturunun seçimi (syllabus_editor.js-dən ayrılıb, QA 2026-12-19:
 * modul ölçüsü limiti). Saxlama, toast və sahə API-si redaktordan `hooks` ilə gəlir — burada vəziyyət saxlanılmır.
 * AJAX-safe: hadisə dinləyicisi yoxdur; redaktorun öz deleqasiyası çağırır.
 */
(function (window) {
    "use strict";

    if (window.EMSSyllabusOutcomes) {
        return;
    }

    /* ── Təlim nəticələri ─────────────────────────────────────────────── */
    /* ⚠️ Klon mənbəyi OLMAYA BİLƏR: `outcomes == []` olan 2,157 köçürülmüş
       sillabusda (və hər YENİ qaralamada) 0 sətir render olunur.  Əvvəllər
       funksiya məhz burada səssizcə qayıdırdı — düymə ölü idi. */
    function addOutcome(el, hooks) {
        var api = hooks.fields;
        var box = el ? el.querySelector("[data-syl-outcomes]") : null;
        var sample = box ? box.querySelector("[data-syl-outcome]") : null;
        if (!api || !box) {
            return;
        }
        var row = sample ? sample.cloneNode(true) : api.makeOutcomeRow(box);
        var input = row.querySelector("[data-outcome]");
        if (input) {
            input.value = "";
            input.disabled = false;
        }
        var remove = row.querySelector("[data-syl-outcome-remove]");
        if (remove) {
            remove.disabled = false;
        }
        box.appendChild(row);
        api.retagOutcomes(el);
        if (input) {
            input.focus();
        }
        hooks.saved();
    }

    /* Dizayn §3.2: minimumdan aşağı düşən silmə BLOKLANIR — istifadəçiyə
       səbəb izah olunur, sətir silinmir. */
    function removeOutcome(el, button, hooks) {
        var api = hooks.fields;
        var box = el ? el.querySelector("[data-syl-outcomes]") : null;
        var row = button.closest("[data-syl-outcome]");
        if (!api || !box || !row) {
            return;
        }
        var min = parseInt(box.getAttribute("data-min"), 10) || 0;
        if (box.querySelectorAll("[data-syl-outcome]").length <= min) {
            hooks.refuse("min-outcomes");
            return;
        }
        row.parentNode.removeChild(row);
        api.retagOutcomes(el);
        hooks.saved();
    }


    /* ── Sərbəst iş strukturu ─────────────────────────────────────────── */
    function pickSelfwork(el, button, hooks) {
        var key = button.getAttribute("data-syl-selfwork");
        var current = el.querySelector("[data-syl-selfwork].is-on");
        if (button.disabled || (current && current === button)) {
            return;
        }
        /* Yeni struktur mövcud QİYMƏTLƏNMİŞ tapşırıqdan az yuva verirsə,
           dəyişikliyə icazə verilmir — əvvəlcə həmin tapşırıq arxivlənməlidir. */
        var slots = el.querySelectorAll("[data-syl-slot]");
        var count = parseInt(button.getAttribute("data-count"), 10);
        if (!isNaN(count)) {
            for (var index = count; index < slots.length; index += 1) {
                if (slots[index].getAttribute("data-graded") === "1") {
                    hooks.refuse("graded-lock");
                    return;
                }
            }
        }
        el.querySelectorAll("[data-syl-selfwork]").forEach(function (node) {
            var on = node === button;
            node.classList.toggle("is-on", on);
            node.setAttribute("aria-pressed", on ? "true" : "false");
        });
        el.setAttribute("data-selfwork", key);
        hooks.saved();
    }

    window.EMSSyllabusOutcomes = { add: addOutcome, remove: removeOutcome, pickSelfwork: pickSelfwork };
})(window);
