/*
 * exam_score_entry_verify.js — «İmtahan balının daxil edilməsi»: YADDA SAXLAMADAN SONRA YOXLAMA (sahib 2026-12-12:
 * «100 % əmin olaq ki, ballar bazaya yazılıb, heç bir bal itməyib; yazılmayan varsa — bu tələbələrin balı yadda
 * saxlanmadı, yenidən daxil edin»). `exam_score_entry.js`-in QARDAŞIDIR (ortaq API `window.EMSExamScoreEntry`);
 * təsdiq (`_confirm.js`) və qaralama (`_draft.js`) modullarından SONRA yüklənir.
 *
 *   · Göndəriş: «Təsdiq et» formanı həqiqətən göndərəndə (heç bir modul `preventDefault` etməyibsə) dəyişmiş,
 *     BOŞ OLMAYAN xanalar (`score__` / `appeal__` / `retake__` / `retake_appeal__`; boş xana serverdə «toxunma»dır)
 *     `sessionStorage`-a yazılır: ad → {göndərilən dəyər, tələbə}; açar — istifadəçi × açılış × imtahan.
 *   · Növbəti açılış (redirect-dən sonrakı render, əl ilə yeniləmə, sessiya bitib yenidən giriş): hər xananın
 *     SERVERİN render etdiyi dəyəri (`data-initial` — qaralama bərpası onu dəyişmir) göndərilənlə müqayisə olunur.
 *     Fərqli olanlar siyahının üstündəki zolağa (`[data-ese-verify]`, `_verify_banner.html`) ad-ad düşür, sətir
 *     qırmızı seçilir, dəyər xanaya qaytarılır (qaralama artıq qaytarmayıbsa). Hamısı eynidirsə qeyd silinir.
 *     Serverin öz mesajı ilə rədd etdiyi sətirlər (`data-refused`) ikinci dəfə sayılmır; serverin öz yoxlaması
 *     (`registrar/exam_score_verify.py`) tapdıqları zolaqda artıq render olunub — siyahı birləşir (təkrarsız).
 *   · Göndəriş alınmayıb «Geri» ilə (bfcache) qayıdanda — səhifə köhnədir, deməli heç biri yazılmayıb: zolaq dərhal.
 *
 * CSP: inline yoxdur; mətnlər şablondadır (`_verify_banner.html`). AJAX-safe: `EMSReady` (render başına bir dəfə,
 * `data-ese-verify-ready`), `EMSDelegate` (açarlar `submit|[data-ese-root] form[data-ese-form]`,
 * `click|[data-ese-verify-close]` — yalnız burada).
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    var PREFIXES = ["score__", "appeal__", "retake__", "retake_appeal__"];
    var MAX_AGE_MS = 12 * 60 * 60 * 1000;

    function api() {
        return window.EMSExamScoreEntry || null;
    }

    function root() {
        var host = document.querySelector("[data-ese-root]");
        return host && host.getAttribute("data-offering") ? host : null;
    }

    function storageKey(host) {
        return ["ese-verify", host.getAttribute("data-user") || "", host.getAttribute("data-offering") || "",
            host.getAttribute("data-assessment") || ""].join(":");
    }

    function storage(action, key, value) {
        try {
            if (action === "get") {
                return JSON.parse(window.sessionStorage.getItem(key) || "null");
            }
            if (action === "set") {
                window.sessionStorage.setItem(key, JSON.stringify(value));
            } else {
                window.sessionStorage.removeItem(key);
            }
        } catch (err) {
            return null; // bloklanmış saxlama — server yoxlaması qalır
        }
        return null;
    }

    /* Göstərişlə eyni müqayisə (server `floatformat:0`): boş / «—» → "", rəqəm → tam ədəd mətni. */
    function norm(value) {
        var text = String(value === undefined || value === null ? "" : value).trim();
        if (text === "" || text === "—") {
            return "";
        }
        var number = Number(text);
        return isNaN(number) ? text : String(Math.round(number));
    }

    function isTracked(name) {
        return PREFIXES.some(function (prefix) {
            return name.indexOf(prefix) === 0;
        });
    }

    function controls(form) {
        return Array.prototype.filter.call(form.querySelectorAll("input[name], select[name]"), function (el) {
            return isTracked(el.name) && el.hasAttribute("data-initial");
        });
    }

    function rowOf(el) {
        return el.closest("[data-ese-row]");
    }

    function studentOf(el) {
        var row = rowOf(el);
        return el.getAttribute("data-student") || (row ? row.getAttribute("data-student") || "" : "");
    }

    /* Göndərilən (dəyişmiş, boş olmayan) xanalar. */
    function snapshot(form) {
        var items = [];
        controls(form).forEach(function (el) {
            var value = norm(el.value);
            if (el.disabled || value === "" || value === norm(el.getAttribute("data-initial"))) {
                return;
            }
            var row = rowOf(el);
            items.push({
                name: el.name,
                enrollment: row ? row.getAttribute("data-enrollment") || "" : "",
                student: studentOf(el),
                value: value,
            });
        });
        return items;
    }

    DELEGATE.on("submit", "[data-ese-root] form[data-ese-form]", function (event, form) {
        if (event.defaultPrevented) {
            return; // göndəriş dayandırılıb (dialoq, yoxlama, bağlantı) — heç nə getmir
        }
        var host = root();
        if (!host) {
            return;
        }
        var items = snapshot(form);
        storage(items.length ? "set" : "remove", storageKey(host), { at: Date.now(), items: items });
    });

    /* ---- Müqayisə və zolaq ------------------------------------------------------ */

    function refusedSet(banner) {
        var out = {};
        String(banner.getAttribute("data-refused") || "").split(",").forEach(function (id) {
            if (id.trim()) {
                out[id.trim()] = true;
            }
        });
        return out;
    }

    /* Qaytarır: bazada OLMAYAN göndərişlər (serverin render etdiyi dəyər göndərilənə bərabər deyil). */
    function mismatches(host, items, refused) {
        var form = host.querySelector("[data-ese-form]");
        if (!form) {
            return [];
        }
        return items.filter(function (item) {
            if (!item || !item.name || refused[item.enrollment]) {
                return false;
            }
            var el = form.querySelector('[name="' + item.name.replace(/"/g, "") + '"]');
            if (!el || !el.hasAttribute("data-initial")) {
                return false; // sətir bu siyahıda yoxdur (süzgəc / köçürmə) — mühakimə olunmur
            }
            var initial = el.getAttribute("data-initial");
            if (!norm(initial) && el.hasAttribute("data-ese-appeal")) {
                // QA 2026-12-19 (J/B6): imtahan balına BƏRABƏR apellyasiya ayrıca sətir kimi saxlanmır (server də belə
                // müqayisə edir) — boş apellyasiya xanası imtahan balı ilə yoxlanır, yalançı «yadda saxlanmadı» yoxdur.
                var row = el.closest("[data-ese-row]");
                var score = row && api() ? api().scoreInput(row) : null;
                initial = score ? score.getAttribute("data-initial") : initial;
            }
            return norm(initial) !== norm(item.value);
        });
    }

    function restoreValue(el, value) {
        if (el.disabled || el.readOnly || norm(el.value) !== norm(el.getAttribute("data-initial"))) {
            return; // bağlı xana və ya qaralama artıq qaytarıb
        }
        if (el.tagName === "SELECT") {
            if (!el.querySelector('option[value="' + value + '"]')) {
                return; // variantlar hələ qurulmayıb — qaralama bərpası qaytaracaq
            }
            el.value = value;
            if (api()) {
                api().syncPlaceholderToggle(el);
            }
            if (window.EMSBootstrapSelect && el.dataset.bootstrapSelectReady === "true") {
                window.EMSBootstrapSelect.sync(el);
            }
            return;
        }
        el.value = value;
    }

    function addListItem(list, id, student, value) {
        if (list.querySelector('[data-enrollment="' + id + '"]')) {
            return;
        }
        var li = document.createElement("li");
        li.setAttribute("data-enrollment", id);
        var name = document.createElement("b");
        name.textContent = student || id;
        var shown = document.createElement("span");
        shown.className = "ese-verify__value";
        shown.textContent = value || "";
        li.appendChild(name);
        li.appendChild(shown);
        list.appendChild(li);
    }

    function show(host, items) {
        var banner = host.querySelector("[data-ese-verify]");
        var list = banner ? banner.querySelector("[data-ese-verify-list]") : null;
        if (!banner || !list) {
            return;
        }
        var form = host.querySelector("[data-ese-form]");
        items.forEach(function (item) {
            addListItem(list, item.enrollment, item.student, item.value);
            var el = form ? form.querySelector('[name="' + item.name.replace(/"/g, "") + '"]') : null;
            if (el) {
                restoreValue(el, item.value);
            }
        });
        // Serverin tapdıqları da daxil — siyahıdakı hər sətir qırmızı seçilir.
        list.querySelectorAll("[data-enrollment]").forEach(function (li) {
            var row = host.querySelector('[data-ese-row][data-enrollment="' + li.getAttribute("data-enrollment") + '"]');
            if (row) {
                row.classList.add("is-unsaved");
            }
        });
        if (list.children.length) {
            banner.hidden = false;
        }
        if (items.length && api()) {
            api().syncAll(host);
        }
    }

    function check(host) {
        var key = storageKey(host);
        var stored = storage("get", key);
        var items = stored && Array.isArray(stored.items) ? stored.items : [];
        if (stored && (!stored.at || Date.now() - stored.at > MAX_AGE_MS)) {
            items = [];
        }
        var banner = host.querySelector("[data-ese-verify]");
        var lost = banner ? mismatches(host, items, refusedSet(banner)) : [];
        if (lost.length) {
            storage("set", key, { at: stored.at, items: lost }); // yenidən yadda saxlanana qədər xəbərdarlıq qalır
        } else if (stored) {
            storage("remove", key); // göndərilənlərin hamısı bazadadır
        }
        show(host, lost);
        return lost;
    }

    DELEGATE.on("click", "[data-ese-verify-close]", function (event, btn) {
        event.preventDefault();
        var host = root();
        var banner = btn.closest("[data-ese-verify]");
        if (banner) {
            banner.hidden = true;
        }
        if (host) {
            storage("remove", storageKey(host));
        }
    });

    // «Geri» ilə (bfcache) qayıdanda göndəriş alınmayıb — səhifə köhnə vəziyyətdədir, xəbərdarlıq dərhal çıxsın.
    window.EMSReady.once("ese-verify-pageshow", function () {
        window.addEventListener("pageshow", function (event) {
            var host = event.persisted ? root() : null;
            if (host) {
                check(host);
            }
        });
    });

    window.EMSExamScoreEntryVerify = { check: check, snapshot: snapshot };

    window.EMSReady(function () {
        var host = root();
        if (!host || host.getAttribute("data-ese-verify-ready") === "1") {
            return;
        }
        host.setAttribute("data-ese-verify-ready", "1");
        check(host);
    });
})(window, document);
