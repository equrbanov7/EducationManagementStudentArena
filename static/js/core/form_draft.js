/**
 * EMSFormDraft — uzun formalarda yazılanın brauzerdə qaralama kimi saxlanması (sahib 2026-12-09: «internet gedəndə
 * yazdığı itməsin»). Jurnal (`jdDraft`) və imtahan balı ekranının (`ese-draft`) öz qaralamaları var; bu, qalan
 * formalar üçün ÜMUMİ qatdır. Mətnlər: templates/partials/_form_draft.html (`[data-ems-draft-i18n]`).
 *
 * MÜQAVİLƏ (şablon)
 * * `data-ems-draft="<açar>"` — forma və ya istənilən konteyner (dialoq). Açara obyekt id-si daxil edilir
 *   (`appeal-review-{{ appeal.id }}`). Yaddaş açarı: istifadəçi + səhifə yolu + açar (+ `data-ems-draft-item`).
 * * `data-ems-draft-fields="title body tr-*"` — yalnız bu sahələr (ad və ya id; `*` — prefiks). Yoxdursa — hamısı.
 * * `data-ems-draft-item` — JS ilə hər açılışda yenidən doldurulan modal (bir forma, çox obyekt): JS açanda
 *   obyektin id-sini yazır və `EMSFormDraft.restore(el)` çağırır.
 * * `data-ems-draft-manual` — səhifə yüklənəndə avtomatik bərpa olunmur (yalnız `restore()` ilə).
 * * `data-ems-draft-cells` — cədvəl forması (sahə adı `<nə>__<xana>`): yalnız DƏYİŞƏN xanalar saxlanır; bərpada
 *   serverdəki dəyəri arada dəyişmiş xanaya toxunulmur (köhnə qaralama yeni balı silməsin, sahib 2026-12-23).
 * * `[data-ems-draft-banner]` — konteyner içində zolağın yeri (yoxdursa konteynerin başına).
 * * `data-ems-draft-skip` (sahədə) — saxlanılmır. Fayl, parol, gizli sahələr və CSRF heç vaxt saxlanılmır.
 *
 * AXIN
 * * Yazdıqca (input/change, delegasiya) 600 ms sonra `localStorage`-a yazılır; server dəyəri ilə eynidirsə silinir.
 * * Konteyner görünəndə (EMSReady, Bootstrap `shown.bs.modal`, ilk fokus, `EMSFormDraft.scan(root)`) qaralama
 *   serverin göstərdiyindən fərqlidirsə bərpa olunur və zolaq çıxır: «Saxlanılmamış qaralama bərpa olundu» +
 *   «Ləğv et» (serverin dəyərləri qayıdır, qaralama silinir).
 * * Uğurlu göndəriş: tam səhifə POST-dan sonrakı açılışda (forma yoxdur / uğur bildirişi / xətasız yönləndirmə)
 *   və ya AJAX uğurunda `ems:draft-clear` hadisəsi (konteynerdən, bubbles) — qaralama silinir.
 * * 7 gündən köhnə qaralamalar silinir. `ems:offline-blocked` (session_keepalive.js) — dərhal yazılır.
 * CSP: inline yoxdur. Bir dəfə yüklənir (base.html); sənəd dinləyiciləri bir dəfə, skan EMSReady ilə.
 */
(function (window, document) {
    "use strict";

    if (window.EMSFormDraft) return;

    var PREFIX = "ems-draft:";
    var PENDING = "ems-draft:pending";
    var TTL_MS = 7 * 24 * 3600 * 1000;
    var PENDING_TTL_MS = 10 * 60 * 1000;
    var SAVE_DELAY_MS = 600;
    var SKIP_TYPES = /^(file|password|hidden|submit|button|reset|image)$/i;
    var ERROR_MARKERS = ".is-invalid, [aria-invalid='true'], .errorlist, .invalid-feedback, .qf-error";
    var timers = {};
    var restoring = false;

    function i18n(key) {
        var el = document.querySelector("[data-ems-draft-i18n]");
        return el ? el.getAttribute("data-" + key) || "" : "";
    }

    // ── Yaddaş ────────────────────────────────────────────────────────────────
    function store(action, key, value) {
        try {
            if (action === "get") return JSON.parse(window.localStorage.getItem(key) || "null");
            if (action === "set") window.localStorage.setItem(key, JSON.stringify(value));
            else window.localStorage.removeItem(key);
        } catch (err) {
            return null; // gizli pəncərə / dolu yaddaş — forma yenə işləyir
        }
        return null;
    }

    function session(action, value) {
        try {
            if (action === "get") return JSON.parse(window.sessionStorage.getItem(PENDING) || "null");
            if (action === "set") window.sessionStorage.setItem(PENDING, JSON.stringify(value));
            else window.sessionStorage.removeItem(PENDING);
        } catch (err) {
            return null;
        }
        return null;
    }

    function baseKey(el) {
        return PREFIX + (i18n("user") || "anon") + ":" + window.location.pathname + ":" + el.getAttribute("data-ems-draft");
    }

    function storageKey(el) {
        var item = el.getAttribute("data-ems-draft-item");
        return baseKey(el) + (item ? ":" + item : "");
    }

    function purgeExpired() {
        try {
            var now = Date.now();
            var stale = [];
            for (var i = 0; i < window.localStorage.length; i += 1) {
                var key = window.localStorage.key(i);
                if (!key || key.indexOf(PREFIX) !== 0 || key === PENDING) continue;
                var item = store("get", key);
                if (!item || !item.at || now - item.at > TTL_MS) stale.push(key);
            }
            stale.forEach(function (key) {
                window.localStorage.removeItem(key);
            });
        } catch (err) {
            /* yaddaş bağlıdır */
        }
    }

    // ── Sahələr ───────────────────────────────────────────────────────────────
    function patterns(el) {
        var raw = el.getAttribute("data-ems-draft-fields") || "";
        return raw.split(/[\s,]+/).filter(Boolean);
    }

    function allowed(ident, list) {
        if (!list.length) return true;
        return list.some(function (p) {
            return p.charAt(p.length - 1) === "*" ? ident.indexOf(p.slice(0, -1)) === 0 : ident === p;
        });
    }

    /* [{field, key}] — sahə + qaralamadakı açarı (ad#sıra; checkbox/radio üçün ad=dəyər). */
    function fields(el) {
        var list = patterns(el);
        var seen = {};
        var out = [];
        Array.prototype.forEach.call(el.querySelectorAll("input, textarea, select"), function (field) {
            var ident = field.name || field.id;
            if (!ident || ident === "csrfmiddlewaretoken" || field.hasAttribute("data-ems-draft-skip")) return;
            if (field.tagName === "INPUT" && SKIP_TYPES.test(field.type || "")) return;
            if (!allowed(ident, list)) return;
            var key;
            if (field.type === "checkbox" || field.type === "radio") {
                key = ident + "=" + field.value;
            } else {
                seen[ident] = (seen[ident] || 0) + 1;
                key = ident + "#" + (seen[ident] - 1);
            }
            out.push({ field: field, key: key });
        });
        return out;
    }

    function readField(field) {
        if (field.type === "checkbox" || field.type === "radio") return !!field.checked;
        if (field.tagName === "SELECT" && field.multiple) {
            return Array.prototype.filter.call(field.options, function (o) {
                return o.selected;
            }).map(function (o) {
                return o.value;
            });
        }
        return field.value;
    }

    /* Serverin render etdiyi dəyər (HTML atributları) — istifadəçi bağlanmadan əvvəl yazmağa başlasa da düzgün baza. */
    function readDefault(field) {
        if (field.type === "checkbox" || field.type === "radio") return !!field.defaultChecked;
        if (field.tagName === "SELECT") {
            var picked = Array.prototype.filter.call(field.options, function (o) {
                return o.defaultSelected;
            }).map(function (o) {
                return o.value;
            });
            if (field.multiple) return picked;
            return picked.length ? picked[picked.length - 1] : field.options.length ? field.options[0].value : "";
        }
        return field.defaultValue;
    }

    function snapshot(el, defaults) {
        var values = {};
        fields(el).forEach(function (entry) {
            if (!entry.field.disabled) values[entry.key] = defaults ? readDefault(entry.field) : readField(entry.field);
        });
        return values;
    }

    function same(a, b) {
        return JSON.stringify(a) === JSON.stringify(b);
    }

    /* Ortaq sahələrin hamısı eynidirsə — fərq yoxdur (sonradan əlavə/silinmiş sahə nəzərə alınmır). */
    function sameValues(a, b) {
        return Object.keys(a).every(function (key) {
            return !(key in b) || same(a[key], b[key]);
        });
    }

    function fire(field, type) {
        var event;
        try {
            event = new window.Event(type, { bubbles: true });
        } catch (err) {
            event = document.createEvent("Event");
            event.initEvent(type, true, false);
        }
        field.dispatchEvent(event);
    }

    /* Qaytarır: dəyişən sahə sayı. */
    function apply(el, values) {
        var changed = 0;
        restoring = true;
        try {
            fields(el).forEach(function (entry) {
                var field = entry.field;
                if (!(entry.key in values) || field.disabled || field.readOnly) return;
                var value = values[entry.key];
                if (same(readField(field), value)) return;
                if (field.type === "checkbox" || field.type === "radio") {
                    field.checked = !!value;
                } else if (field.tagName === "SELECT" && field.multiple && Array.isArray(value)) {
                    Array.prototype.forEach.call(field.options, function (o) {
                        o.selected = value.indexOf(o.value) !== -1;
                    });
                } else if (field.tagName === "SELECT") {
                    var has = Array.prototype.some.call(field.options, function (o) {
                        return o.value === value;
                    });
                    if (!has) return; // variant artıq yoxdur
                    field.value = value;
                } else {
                    field.value = value == null ? "" : String(value);
                }
                changed += 1;
                var picker = window.EMSBootstrapSelect;
                if (field.tagName === "SELECT" && picker && typeof picker.sync === "function" && field.dataset.bootstrapSelectReady === "true") {
                    picker.sync(field);
                }
                fire(field, "input");
                fire(field, "change");
            });
        } finally {
            restoring = false;
        }
        return changed;
    }

    // ── Zolaq ─────────────────────────────────────────────────────────────────
    function removeBanner(el) {
        Array.prototype.forEach.call(el.querySelectorAll("[data-ems-draft-bar]"), function (bar) {
            bar.parentNode.removeChild(bar);
        });
    }

    // ── Cədvəl forması (`data-ems-draft-cells`) ───────────────────────────────
    function groupOf(key) {
        var name = key.replace(/#\d+$/, "");
        var at = name.indexOf("__");
        return at < 0 ? name : name.slice(at + 2);
    }

    function pick(values, keep) {
        var out = {};
        Object.keys(values).forEach(function (key) {
            if (keep[groupOf(key)]) out[key] = values[key];
        });
        return out;
    }

    function differing(a, b) {
        var out = {};
        Object.keys(a).forEach(function (key) {
            if (key in b && !same(a[key], b[key])) out[groupOf(key)] = true;
        });
        return out;
    }

    function showBanner(el, changed, skipped) {
        removeBanner(el);
        var bar = document.createElement("div");
        bar.className = "ems-draft-bar";
        bar.setAttribute("data-ems-draft-bar", "");
        bar.setAttribute("role", "status");
        var icon = document.createElement("i");
        icon.className = "fas fa-clock-rotate-left ems-draft-bar__icon";
        icon.setAttribute("aria-hidden", "true");
        var text = document.createElement("span");
        text.className = "ems-draft-bar__text";
        var note = skipped ? i18n("msg-skipped").replace("{n}", String(skipped)) : "";
        text.textContent = [changed ? i18n("msg-restored") : "", note].filter(Boolean).join(". ");
        var discard = document.createElement("button");
        discard.type = "button";
        discard.className = "ems-draft-bar__discard";
        discard.setAttribute("data-ems-draft-discard", "");
        discard.textContent = i18n("msg-discard");
        bar.appendChild(icon);
        bar.appendChild(text);
        bar.appendChild(discard);
        var slot = el.querySelector("[data-ems-draft-banner]");
        if (slot) slot.appendChild(bar);
        else el.insertBefore(bar, el.firstChild);
    }

    // ── Bağlama / bərpa ───────────────────────────────────────────────────────
    function attach(el, withRestore) {
        var key = storageKey(el);
        // JS ilə doldurulan (manual) konteynerdə baza — açılışdakı cari dəyərlər; qalanlarında server HTML-i.
        el.__emsDraft = { key: key, base: snapshot(el, !el.hasAttribute("data-ems-draft-manual")) };
        if (!withRestore) return 0;
        var draft = store("get", key);
        if (!draft || !draft.values) return 0;
        var values = draft.values;
        var skipped = 0;
        if (draft.base && el.hasAttribute("data-ems-draft-cells")) {
            var stale = differing(draft.base, el.__emsDraft.base);
            var fresh = {};
            Object.keys(values).forEach(function (name) {
                if (!stale[groupOf(name)]) fresh[groupOf(name)] = true;
            });
            // Serverdəki yeni dəyər onsuz da müəllimin yazdığıdırsa «bərpa olunmadı» deyilmir.
            skipped = Object.keys(differing(pick(values, stale), el.__emsDraft.base)).length;
            values = pick(values, fresh);
        }
        var changed = Date.now() - (draft.at || 0) > TTL_MS ? 0 : apply(el, values);
        if (changed || skipped) showBanner(el, changed, skipped);
        else store("remove", key); // köhnəlib və ya artıq yazılıb (server eyni dəyəri göstərir)
        return changed;
    }

    /* `withRestore` — yalnız istifadəçi hələ yazmayıbsa (skan, fokus); yazı hadisəsində bərpa edilmir. */
    function ensure(el, withRestore) {
        if (!el.__emsDraft || el.__emsDraft.key !== storageKey(el)) {
            attach(el, !!withRestore && !el.hasAttribute("data-ems-draft-manual"));
        }
        return el.__emsDraft;
    }

    function save(el) {
        if (!el || !el.__emsDraft) return;
        window.clearTimeout(timers[el.__emsDraft.key]);
        var values = snapshot(el);
        if (sameValues(values, el.__emsDraft.base)) store("remove", el.__emsDraft.key);
        else if (el.hasAttribute("data-ems-draft-cells")) {
            var edited = differing(values, el.__emsDraft.base);
            store("set", el.__emsDraft.key, { values: pick(values, edited), base: pick(el.__emsDraft.base, edited), at: Date.now() });
        } else store("set", el.__emsDraft.key, { values: values, at: Date.now() });
    }

    function schedule(el) {
        var state = ensure(el, false);
        window.clearTimeout(timers[state.key]);
        timers[state.key] = window.setTimeout(function () {
            save(el);
        }, SAVE_DELAY_MS);
    }

    function clear(el) {
        if (!el) return;
        var key = el.__emsDraft ? el.__emsDraft.key : storageKey(el);
        window.clearTimeout(timers[key]);
        store("remove", key);
        removeBanner(el);
        el.__emsDraft = { key: storageKey(el), base: snapshot(el) };
    }

    function containerOf(node) {
        return node && node.closest ? node.closest("[data-ems-draft]") : null;
    }

    function scan(root) {
        var scope = root && root.querySelectorAll ? root : document;
        var list = Array.prototype.slice.call(scope.querySelectorAll("[data-ems-draft]"));
        if (scope.matches && scope.matches("[data-ems-draft]")) list.unshift(scope);
        list.forEach(function (el) {
            if (!el.hasAttribute("data-ems-draft-manual")) ensure(el, true);
        });
    }

    // ── Tam səhifə göndərişindən sonra ────────────────────────────────────────
    function redirected() {
        try {
            var nav = window.performance && window.performance.getEntriesByType && window.performance.getEntriesByType("navigation")[0];
            return !!(nav && nav.redirectCount > 0);
        } catch (err) {
            return false;
        }
    }

    function settlePending() {
        var pending = session("get");
        session("remove");
        if (!pending || !pending.key || Date.now() - (pending.at || 0) > PENDING_TTL_MS) return;
        var host = null;
        Array.prototype.some.call(document.querySelectorAll("[data-ems-draft]"), function (el) {
            if (baseKey(el) === pending.base) host = el;
            return !!host;
        });
        var success = document.querySelector(".app-toast--success, .alert-success");
        var failure = document.querySelector(".app-toast--error, .app-toast--danger, .alert-danger, .alert-error");
        var invalid = host && host.querySelector(ERROR_MARKERS);
        if (!host || success || (redirected() && !failure && !invalid)) store("remove", pending.key);
    }

    // ── Hadisələr (bir dəfə) ──────────────────────────────────────────────────
    function onEdit(event) {
        if (restoring) return;
        var el = containerOf(event.target);
        if (el) schedule(el);
    }
    document.addEventListener("input", onEdit, true);
    document.addEventListener("change", onEdit, true);
    document.addEventListener("focusin", function (event) {
        var el = containerOf(event.target);
        if (el) ensure(el, true);
    });
    document.addEventListener("shown.bs.modal", function (event) {
        scan(event.target);
    });
    document.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-ems-draft-discard]") : null;
        var el = btn ? containerOf(btn) : null;
        if (!el) return;
        event.preventDefault();
        var key = el.__emsDraft ? el.__emsDraft.key : storageKey(el);
        if (el.__emsDraft) apply(el, el.__emsDraft.base);
        window.clearTimeout(timers[key]);
        store("remove", key);
        removeBanner(el);
    });
    document.addEventListener("ems:draft-clear", function (event) {
        clear(containerOf(event.target));
    });
    document.addEventListener("ems:offline-blocked", function (event) {
        var el = containerOf(event.target);
        if (el) {
            ensure(el, false);
            save(el);
        }
    });
    // Bubble fazasının sonu: başqa dinləyici `preventDefault()` etmədisə forma həqiqətən göndərilir.
    window.addEventListener("submit", function (event) {
        var form = event.target;
        if (!form || event.defaultPrevented || !form.hasAttribute || !form.hasAttribute("data-ems-draft")) return;
        if ((form.getAttribute("target") || "_self") !== "_self") return;
        ensure(form, false);
        save(form); // POST alınmasa qaralama ən son vəziyyətdədir
        session("set", { key: form.__emsDraft.key, base: baseKey(form), at: Date.now() });
    });
    window.addEventListener("pagehide", function () {
        Array.prototype.forEach.call(document.querySelectorAll("[data-ems-draft]"), function (el) {
            if (el.__emsDraft && timers[el.__emsDraft.key]) save(el);
        });
    });

    var booted = false;
    function boot() {
        if (!booted) {
            booted = true;
            purgeExpired();
            settlePending();
        }
        // Səhifə skriptləri (seçici vidcetləri, toggle-lar) özlərini qursun — sonra bərpa + change hadisələri.
        window.setTimeout(function () {
            scan(document);
        }, 0);
    }

    window.EMSFormDraft = {
        scan: scan,
        /* JS ilə doldurulan modal: cari dəyərlər yeni «server» dəyəridir; qaralama varsa bərpa olunur. */
        restore: function (el) {
            if (!el) return 0;
            removeBanner(el);
            return attach(el, true);
        },
        clear: clear,
        save: function (el) {
            if (el) {
                ensure(el, false);
                save(el);
            }
        },
    };

    if (window.EMSReady) window.EMSReady(boot);
    else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
})(window, document);
