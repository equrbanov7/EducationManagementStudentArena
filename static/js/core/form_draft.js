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
 *   Xana artıq yazıla bilmirsə (dərs passiv edilib, kilidlənib, tələbə çıxıb) yazılan silinmir: ayrıca zolaqda tələbə və
 *   dəyər göstərilir, istifadəçi bağlayana qədər qalır; xana yenidən açılsa bərpa olunur (sahib 2026-12-26).
 *   `data-ems-draft-label` — xananın adı; `data-ems-draft-now="<xana>"` + `data-<nə>` — yazıla bilməyən xananın dəyəri.
 * * `[data-ems-draft-banner]` — konteyner içində zolağın yeri (yoxdursa konteynerin başına).
 * * `data-ems-draft-skip` (sahədə) — saxlanılmır. Fayl, parol, gizli sahələr və CSRF heç vaxt saxlanılmır.
 *
 * AXIN
 * * Yazdıqca (input/change, delegasiya) 600 ms sonra `localStorage`-a yazılır; server dəyəri ilə eynidirsə silinir.
 * * Konteyner görünəndə (EMSReady, Bootstrap `shown.bs.modal`, ilk fokus, `EMSFormDraft.scan(root)`) qaralama
 *   serverin göstərdiyindən fərqlidirsə bərpa olunur və zolaq çıxır: «Saxlanılmamış qaralama bərpa olundu» +
 *   «Ləğv et» (serverin dəyərləri qayıdır, qaralama silinir).
 * * Qaralama YALNIZ server «yazıldı» deyəndə silinir (sahib 2026-12-23: giriş səhifəsinə yönləndirmə və xəta səhifəsi
 *   uğur sayılırdı, yazılan itirdi). Tam səhifə göndərişi: forma gizli `ems_draft_id` aparır, view yazandan sonra
 *   `core.form_drafts.mark_saved(request)` çağırır, növbəti səhifə nömrəni `data-saved`-də verir. AJAX uğuru:
 *   `ems:draft-clear` hadisəsi (konteynerdən, bubbles). Yeni qaralamalı formanın view-u bunlardan birini ETMƏLİDİR.
 * * 7 gündən köhnə qaralamalar silinir. `ems:offline-blocked` (session_keepalive.js) — dərhal yazılır.
 * CSP: inline yoxdur. Bir dəfə yüklənir (base.html); sənəd dinləyiciləri bir dəfə, skan EMSReady ilə.
 */
(function (window, document) {
    "use strict";

    if (window.EMSFormDraft) return;

    var PREFIX = "ems-draft:";
    var ID_FIELD = "ems_draft_id";
    var TTL_MS = 7 * 24 * 3600 * 1000;
    var SAVE_DELAY_MS = 600;
    var SKIP_TYPES = /^(file|password|hidden|submit|button|reset|image)$/i;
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

    function baseKey(el) {
        return PREFIX + (i18n("user") || "anon") + ":" + window.location.pathname + ":" + el.getAttribute("data-ems-draft");
    }

    function storageKey(el) {
        var item = el.getAttribute("data-ems-draft-item");
        return baseKey(el) + (item ? ":" + item : "");
    }

    /* Vaxtı bitmiş və serverin «yazıldı» dediyi (`data-saved`) qaralamalar. */
    function purge() {
        try {
            var now = Date.now();
            var saved = i18n("saved").split(/\s+/).filter(Boolean);
            var stale = [];
            for (var i = 0; i < window.localStorage.length; i += 1) {
                var key = window.localStorage.key(i);
                if (!key || key.indexOf(PREFIX) !== 0) continue;
                var item = store("get", key);
                if (!item || !item.at || now - item.at > TTL_MS || (item.sent && saved.indexOf(item.sent) !== -1)) stale.push(key);
            }
            stale.forEach(function (key) {
                var item = store("get", key);
                if (item && item.at && now - item.at <= TTL_MS) settle(key);
                else window.localStorage.removeItem(key);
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

    /* Göndəriş yazılıb və ya ləğv edilib: qaralama silinir, yeri olmayan xanalar (`lost`) isə qalır. */
    function settle(key) {
        var draft = store("get", key);
        var keep = {};
        ((draft && draft.lost) || []).forEach(function (group) {
            keep[group] = true;
        });
        if (Object.keys(keep).length) store("set", key, keepOnly(draft, keep));
        else store("remove", key);
    }

    function keepOnly(draft, keep) {
        var notes = {};
        Object.keys(draft.notes || {}).forEach(function (group) {
            if (keep[group]) notes[group] = draft.notes[group];
        });
        return { values: pick(draft.values, keep), base: pick(draft.base || {}, keep), notes: notes, lost: Object.keys(keep), at: draft.at };
    }

    /* Xananın istifadəçiyə göstərilən adı və yazılan dəyəri — xana sonra səhifədən yox olanda lazımdır. */
    function describe(el, groups) {
        var notes = {};
        fields(el).forEach(function (entry) {
            var group = groupOf(entry.key);
            var field = entry.field;
            if (!groups[group] || field.disabled) return;
            var holder = field.closest("[data-ems-draft-label]");
            var note = notes[group] || { label: holder ? holder.getAttribute("data-ems-draft-label") : field.getAttribute("aria-label") || "", text: "" };
            var picked = field.tagName === "SELECT" ? field.options[field.selectedIndex] : null;
            var text = field.value ? (picked ? picked.textContent.trim() : String(field.value)) : "";
            note.text = [note.text, text].filter(Boolean).join(" · ");
            notes[group] = note;
        });
        return notes;
    }

    /* Qaralamada olan, amma səhifədə yazıla bilməyən xanalar; jurnalda artıq həmin dəyər varsa sayılmır. */
    function lostGroups(el, draft) {
        var open = {};
        var shut = {};
        fields(el).forEach(function (entry) {
            var closed = entry.field.disabled || entry.field.readOnly;
            (closed ? shut : open)[entry.key] = readDefault(entry.field);
        });
        var now = {};
        Array.prototype.forEach.call(el.querySelectorAll("[data-ems-draft-now]"), function (node) {
            now[node.getAttribute("data-ems-draft-now")] = node;
        });
        var lost = {};
        Object.keys(draft.values).forEach(function (key) {
            if (key in open || same(draft.values[key], draft.base[key])) return;
            var node = now[groupOf(key)];
            var shown = key in shut ? shut[key] : node ? node.getAttribute("data-" + key.split("__")[0]) : null;
            if (!same(shown, draft.values[key])) lost[groupOf(key)] = true;
        });
        return lost;
    }

    function button(hook, label) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ems-draft-bar__discard";
        btn.setAttribute(hook, "");
        btn.textContent = i18n(label);
        return btn;
    }

    function removeLost(el) {
        Array.prototype.forEach.call(el.querySelectorAll("[data-ems-draft-lost]"), function (bar) {
            bar.parentNode.removeChild(bar);
        });
    }

    function place(el, bar) {
        var slot = el.querySelector("[data-ems-draft-banner]");
        if (slot) slot.appendChild(bar);
        else el.insertBefore(bar, el.firstChild);
    }

    function showLost(el, draft) {
        removeLost(el);
        var bar = document.createElement("div");
        bar.className = "ems-draft-bar ems-draft-bar--lost";
        bar.setAttribute("data-ems-draft-lost", "");
        bar.setAttribute("role", "status");
        var text = document.createElement("span");
        text.className = "ems-draft-bar__text";
        text.textContent = i18n("msg-lost");
        var list = document.createElement("ul");
        list.className = "ems-draft-bar__list";
        draft.lost.forEach(function (group) {
            var note = (draft.notes || {})[group] || {};
            var item = document.createElement("li");
            item.textContent = [note.label, note.text || "—"].filter(Boolean).join(": ");
            list.appendChild(item);
        });
        bar.appendChild(text);
        bar.appendChild(button("data-ems-draft-lost-close", "msg-lost-close"));
        bar.appendChild(list);
        place(el, bar);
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
        bar.appendChild(icon);
        bar.appendChild(text);
        bar.appendChild(button("data-ems-draft-discard", "msg-discard"));
        place(el, bar);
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
        var lost = {};
        if (draft.base && el.hasAttribute("data-ems-draft-cells")) {
            if (Date.now() - (draft.at || 0) <= TTL_MS) lost = lostGroups(el, draft);
            draft.lost = Object.keys(lost);
            store("set", key, draft);
            if (draft.lost.length) showLost(el, draft);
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
        // Köhnəlib və ya artıq yazılıb (server eyni dəyəri göstərir). Göndərilib, amma təsdiqlənməyibsə server YAZILMAMIŞ
        // mətni xəta ilə geri göstərə bilər — qalır, təsdiq gələndə `purge` silir (cədvəl formasında belə hal yoxdur).
        else if (!draft.sent || draft.base || Date.now() - (draft.at || 0) > TTL_MS) settle(key);
        return changed;
    }

    /* `withRestore` — yalnız istifadəçi hələ yazmayıbsa (skan, fokus); yazı hadisəsində bərpa edilmir. */
    function ensure(el, withRestore) {
        if (!el.__emsDraft || el.__emsDraft.key !== storageKey(el)) {
            attach(el, !!withRestore && !el.hasAttribute("data-ems-draft-manual"));
        }
        return el.__emsDraft;
    }

    /* `sending` — forma göndərilir: serverin geri qaytardığı (xətalı, YAZILMAMIŞ) mətn dəyişmədən yenidən göndəriləndə də
       saxlanır, POST itsə mətn qalsın. JS ilə doldurulan və cədvəl formalarında dəyişməyən dəyər istifadəçinin deyil. */
    function save(el, sending) {
        if (!el || !el.__emsDraft) return;
        var key = el.__emsDraft.key;
        window.clearTimeout(timers[key]);
        delete timers[key];
        var values = snapshot(el);
        var cells = el.hasAttribute("data-ems-draft-cells");
        var keep = sending && !cells && !el.hasAttribute("data-ems-draft-manual");
        var previous = store("get", key);
        if (!keep && sameValues(values, el.__emsDraft.base)) {
            settle(key);
            return;
        }
        var draft = { values: values, at: Date.now() };
        if (cells) {
            var edited = differing(values, el.__emsDraft.base);
            draft.values = pick(values, edited);
            draft.base = pick(el.__emsDraft.base, edited);
            draft.notes = describe(el, edited);
            draft.lost = (previous && previous.lost) || [];
            draft.lost.forEach(function (group) {
                var only = Object.fromEntries([[group, true]]); // yeri olmayan xananın yazısı da keçir
                Object.assign(draft.values, pick(previous.values, only));
                Object.assign(draft.base, pick(previous.base || {}, only));
                if ((previous.notes || {})[group]) draft.notes[group] = previous.notes[group];
            });
        }
        // Məzmun dəyişməyibsə göndərişin nömrəsi qalır (iki klik, `pagehide`); dəyişibsə köhnə təsdiq onu silmir.
        if (previous && previous.sent && previous.values && sameValues(previous.values, draft.values)) draft.sent = previous.sent;
        store("set", key, draft);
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
        settle(key);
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

    // ── Tam səhifə göndərişi ──────────────────────────────────────────────────
    /* Qaralamanı göndərişin nömrəsi ilə işarələyir və nömrəni formaya qoyur (server: `core/form_drafts.py`). */
    function stamp(form) {
        var draft = store("get", form.__emsDraft.key);
        var field = form.querySelector('input[name="' + ID_FIELD + '"]');
        if (!field) {
            field = document.createElement("input");
            field.type = "hidden";
            field.name = ID_FIELD;
            form.appendChild(field);
        }
        if (draft && !draft.sent) {
            draft.sent = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12) + "x";
            store("set", form.__emsDraft.key, draft);
        }
        field.value = draft ? draft.sent : "";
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
        settle(key);
        removeBanner(el);
    });
    document.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-ems-draft-lost-close]") : null;
        var el = btn ? containerOf(btn) : null;
        if (!el) return;
        event.preventDefault();
        var key = el.__emsDraft ? el.__emsDraft.key : storageKey(el);
        var draft = store("get", key);
        if (draft && draft.lost) {
            var keep = {};
            Object.keys(draft.values).forEach(function (name) {
                if (draft.lost.indexOf(groupOf(name)) === -1) keep[groupOf(name)] = true;
            });
            var rest = Object.assign(keepOnly(draft, keep), { lost: [] });
            if (draft.sent) rest.sent = draft.sent;
            store(Object.keys(rest.values).length ? "set" : "remove", key, rest);
        }
        removeLost(el);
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
        save(form, true); // POST alınmasa qaralama ən son vəziyyətdədir
        stamp(form);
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
            purge();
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
