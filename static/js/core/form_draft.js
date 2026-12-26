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
 * * 7 gün SERVER saatı ilə sayılır (`seen`; mənbə — jurnal seyfi). Saat bilinmirsə heç nə silinmir (sahib 2026-12-26).
 * * Cədvəl formasında iki vərəq bir açarı paylaşır: hər vərəq yalnız ÖZ xanalarını yazır / silir (`mine`), server təsdiqi
 *   də xana üzrədir (`marks`). `data-ems-draft-version="<seçim> <prefiks>"` — tək qeydli forma: `<prefiks><seçim>` gizli
 *   sahəsi qaralamadakından fərqlidirsə qeyd başqa yerdə dəyişib, bərpa olunmur (kurs işi).
 * * `ems:offline-blocked` (session_keepalive.js) — dərhal yazılır; «İmtina et» (`type="reset"`) qaralamanı da silir.
 * CSP: inline yoxdur. Bir dəfə yüklənir (base.html); sənəd dinləyiciləri bir dəfə, skan EMSReady ilə.
 */
(function (window, document) {
    "use strict";

    if (window.EMSFormDraft) return;

    var PREFIX = "ems-draft:";
    var ID_FIELD = "ems_draft_id";
    var BAR = "data-ems-draft-bar";
    var LOST = "data-ems-draft-lost";
    var TTL_MS = 7 * 24 * 3600 * 1000;
    var SAVE_DELAY_MS = 600;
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

    function storageKey(el) {
        var item = el.getAttribute("data-ems-draft-item");
        var base = PREFIX + (i18n("user") || "anon") + ":" + window.location.pathname + ":" + el.getAttribute("data-ems-draft");
        return base + (item ? ":" + item : "");
    }

    /* Server saatı (registrar/js/journal_unsent.js) və ya 0 — kompüterin saatına görə heç nə silinmir. */
    function serverNow() {
        var vault = window.EMSJournalUnsent;
        return vault && typeof vault.known === "function" && vault.known() ? vault.now() : 0;
    }

    function expired(draft) {
        var now = serverNow();
        return !!now && !!draft.seen && now - draft.seen > TTL_MS;
    }

    /* Vaxtı bitmiş və serverin «yazıldı» dediyi (`data-saved`) qaralamalar. */
    function purge() {
        try {
            var saved = i18n("saved").split(/\s+/).filter(Boolean);
            Object.keys(window.localStorage).forEach(function (key) {
                if (key.indexOf(PREFIX) !== 0) return;
                var item = store("get", key);
                if (!item || !item.values || expired(item)) return void store("remove", key);
                var marks = item.marks || {};
                if (item.sent && saved.indexOf(item.sent) !== -1) settle(key);
                else if (Object.keys(marks).length)
                    drop(key, function (name) {
                        return saved.indexOf(marks[groupOf(name)]) !== -1;
                    });
                item = store("get", key);
                if (!item || item.seen || !serverNow()) return;
                item.seen = serverNow(); // yazılanda saat bilinmirdi — müddət indidən sayılır
                store("set", key, item);
            });
        } catch (err) {
            /* yaddaş bağlıdır */
        }
    }

    // Sahələrin oxunması: core/form_draft_fields.js (ölçü büdcəsi, 2026-12-26) — bu fayldan ƏVVƏL yüklənir.
    var Fields = window.EMSFormDraftFields;
    var fields = Fields.fields;
    var readField = Fields.readField;
    var readDefault = Fields.readDefault;
    var snapshot = Fields.snapshot;
    var same = Fields.same;

    /* Ortaq sahələrin hamısı eynidirsə — fərq yoxdur (sonradan əlavə/silinmiş sahə nəzərə alınmır). */
    function sameValues(a, b) {
        return Object.keys(a).every(function (key) {
            return !(key in b) || same(a[key], b[key]);
        });
    }

    function fire(field, type) {
        field.dispatchEvent(new window.Event(type, { bubbles: true }));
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

    /* `gone(ad, itənmi)` deyən xanalar silinir; heç nə qalmırsa açar da. */
    function drop(key, gone) {
        var draft = store("get", key);
        if (!draft) return;
        var lost = draft.lost || [];
        var keep = {};
        Object.keys(draft.values || {}).forEach(function (name) {
            if (!gone(name, lost.indexOf(groupOf(name)) !== -1)) keep[groupOf(name)] = true;
        });
        if (!Object.keys(keep).length) return void store("remove", key);
        draft.values = pick(draft.values, keep);
        draft.base = pick(draft.base || {}, keep);
        draft.notes = only(draft.notes, keep);
        draft.marks = only(draft.marks, keep);
        draft.lost = lost.filter(function (group) {
            return keep[group];
        });
        store("set", key, draft);
    }

    function only(map, keep) {
        var out = {};
        Object.keys(map || {}).forEach(function (group) {
            if (keep[group]) out[group] = map[group];
        });
        return out;
    }

    /* Göndəriş yazılıb: qaralama silinir, yeri olmayan xanalar (`lost`) isə qalır. */
    function settle(key) {
        drop(key, function (name, lost) {
            return !lost;
        });
    }

    /* Başqa açıq vərəqin yazdığı xana: bu vərəq onu nə göstərib, nə dəyişib — toxunmur. */
    function foreign(el, name) {
        return el.hasAttribute("data-ems-draft-cells") && name.indexOf("__") > 0 && !el.__emsDraft.mine[groupOf(name)];
    }

    function dropOwn(el) {
        drop(el.__emsDraft.key, function (name, lost) {
            return !lost && !foreign(el, name);
        });
    }

    /* Tək qeydli formada (`data-ems-draft-version`) seçilmiş qeydin bu səhifədəki versiyası; bilinmirsə null. */
    function versionOf(el, values) {
        var rule = (el.getAttribute("data-ems-draft-version") || "").split(" ");
        var id = values[rule[0] + "#0"];
        var field = id && el.elements ? el.elements.namedItem(rule[1] + id) : null;
        return field ? field.value : null;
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
        var alive = {}; // xananın heç olmasa bir sahəsi açıqdır (q/b-də bal sahəsi müvəqqəti bağlı olur)
        fields(el).forEach(function (entry) {
            var closed = entry.field.disabled || entry.field.readOnly;
            (closed ? shut : open)[entry.key] = readDefault(entry.field);
            if (!closed) alive[groupOf(entry.key)] = true;
        });
        var now = {};
        Array.prototype.forEach.call(el.querySelectorAll("[data-ems-draft-now]"), function (node) {
            now[node.getAttribute("data-ems-draft-now")] = node;
        });
        var lost = {};
        Object.keys(draft.values).forEach(function (key) {
            if (key in open || (key in shut && alive[groupOf(key)]) || same(draft.values[key], draft.base[key])) return;
            var node = now[groupOf(key)];
            var shown = key in shut ? shut[key] : node ? node.getAttribute("data-" + key.split("__")[0]) : null;
            if (!same(shown, draft.values[key])) lost[groupOf(key)] = true;
        });
        return lost;
    }

    // ── Zolaq ─────────────────────────────────────────────────────────────────
    function make(tag, name, text, hook) {
        var node = document.createElement(tag);
        node.className = "ems-draft-bar" + name;
        if (text) node.textContent = text;
        if (hook) node.setAttribute(hook, "");
        return node;
    }

    function removeBar(el, hook) {
        Array.prototype.forEach.call(el.querySelectorAll("[" + hook + "]"), function (bar) {
            bar.parentNode.removeChild(bar);
        });
    }

    function showBar(el, hook, text, action, label) {
        removeBar(el, hook);
        var bar = make("div", hook === LOST ? " ems-draft-bar--lost" : "", "", hook);
        bar.setAttribute("role", "status");
        if (hook === BAR) {
            var icon = make("i", "__icon fas fa-clock-rotate-left");
            icon.setAttribute("aria-hidden", "true");
            bar.appendChild(icon);
        }
        bar.appendChild(make("span", "__text", text));
        var btn = make("button", "__discard", i18n(label), action);
        btn.type = "button";
        bar.appendChild(btn);
        var slot = el.querySelector("[data-ems-draft-banner]");
        if (slot) slot.appendChild(bar);
        else el.insertBefore(bar, el.firstChild);
        return bar;
    }

    function showLost(el, draft) {
        var list = make("ul", "__list");
        draft.lost.forEach(function (group) {
            var note = (draft.notes || {})[group] || {};
            var item = document.createElement("li");
            item.textContent = [note.label, note.text || "—"].filter(Boolean).join(": ");
            list.appendChild(item);
        });
        showBar(el, LOST, i18n("msg-lost"), "data-ems-draft-lost-close", "msg-lost-close").appendChild(list);
    }

    function showBanner(el, changed, skipped) {
        var note = skipped ? i18n("msg-skipped").replace("{n}", String(skipped)) : "";
        showBar(el, BAR, [changed ? i18n("msg-restored") : "", note].filter(Boolean).join(". "), "data-ems-draft-discard", "msg-discard");
    }

    /* Qeyd arada başqa yerdə dəyişib: yazılan bərpa olunmur, amma mətni göstərilir. */
    function showChanged(el, draft) {
        var typed = Object.keys(draft.notes || {}).map(function (group) {
            return draft.notes[group].text;
        });
        var text = i18n("msg-changed").replace("{text}", function () {
            return typed.filter(Boolean).join(" · ");
        });
        showBar(el, BAR, text, "data-ems-draft-discard", "msg-lost-close");
    }

    // ── Bağlama / bərpa ───────────────────────────────────────────────────────
    function attach(el, withRestore) {
        var key = storageKey(el);
        // JS ilə doldurulan (manual) konteynerdə baza — açılışdakı cari dəyərlər; qalanlarında server HTML-i.
        el.__emsDraft = { key: key, base: snapshot(el, !el.hasAttribute("data-ems-draft-manual")), mine: {} };
        if (!withRestore) return 0;
        var draft = store("get", key);
        if (!draft || !draft.values || expired(draft)) return 0;
        var values = draft.values;
        Object.keys(values).forEach(function (name) {
            el.__emsDraft.mine[groupOf(name)] = true; // bərpa olunan xana bundan sonra bu vərəqindir
        });
        var version = versionOf(el, values);
        if (version !== null && typeof draft.version === "string" && version !== draft.version) {
            showChanged(el, draft);
            return 0;
        }
        var skipped = 0;
        var lost;
        if (draft.base && el.hasAttribute("data-ems-draft-cells")) {
            lost = lostGroups(el, draft);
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
        var changed = apply(el, values);
        if (changed || skipped) showBanner(el, changed, skipped);
        // Artıq yazılıb (server eyni dəyəri göstərir). Göndərilib, amma təsdiqlənməyibsə server YAZILMAMIŞ
        // mətni xəta ilə geri göstərə bilər — qalır, təsdiq gələndə `purge` silir (cədvəl formasında belə hal yoxdur).
        else if (!draft.sent || draft.base) settle(key);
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
            dropOwn(el);
            return;
        }
        var draft = { values: values, at: Date.now(), seen: serverNow() || undefined };
        if (cells) mergeCells(el, draft, previous || { values: {} });
        // Məzmun dəyişməyibsə göndərişin nömrəsi qalır (iki klik, `pagehide`); dəyişibsə köhnə təsdiq onu silmir.
        else if (previous && previous.sent && previous.values && sameValues(previous.values, values)) draft.sent = previous.sent;
        store("set", key, draft);
    }

    /* Yalnız bu vərəqdə dəyişən xanalar + yaddaşdakı yeri olmayan və başqa vərəqin xanaları (2026-12-26: silinirdi). */
    function mergeCells(el, draft, previous) {
        var values = draft.values;
        var edited = differing(values, el.__emsDraft.base);
        var carried = {};
        draft.lost = previous.lost || [];
        Object.keys(previous.values || {}).forEach(function (name) {
            var group = groupOf(name);
            if (!edited[group] && (draft.lost.indexOf(group) !== -1 || foreign(el, name))) carried[group] = true;
        });
        Object.assign(el.__emsDraft.mine, edited);
        draft.version = versionOf(el, values);
        draft.values = Object.assign(pick(values, edited), pick(previous.values || {}, carried));
        draft.base = Object.assign(pick(el.__emsDraft.base, edited), pick(previous.base || {}, carried));
        draft.notes = Object.assign(describe(el, edited), only(previous.notes, carried));
        // Göndərişin nömrəsi yalnız dəyəri dəyişməyən xanada qalır — köhnə təsdiq yeni yazını silməsin.
        var changed = differing(draft.values, previous.values || {});
        draft.marks = {};
        Object.keys(previous.marks || {}).forEach(function (group) {
            if ((edited[group] || carried[group]) && !changed[group]) draft.marks[group] = previous.marks[group];
        });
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
        if (!el.__emsDraft) el.__emsDraft = { key: storageKey(el), mine: {} };
        window.clearTimeout(timers[el.__emsDraft.key]);
        dropOwn(el);
        removeBar(el, BAR);
        el.__emsDraft = { key: storageKey(el), base: snapshot(el), mine: {} };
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
        var id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12) + "x";
        if (!draft) id = "";
        else if (form.hasAttribute("data-ems-draft-cells")) {
            var own = Object.keys(draft.values).filter(function (name) {
                return draft.lost.indexOf(groupOf(name)) === -1 && !foreign(form, name);
            }).map(groupOf);
            var known = own.length ? draft.marks[own[0]] : "";
            if (known !== undefined && own.every(function (group) { return draft.marks[group] === known; })) id = known;
            own.forEach(function (group) {
                draft.marks[group] = id;
            });
        } else id = draft.sent = draft.sent || id;
        if (id) store("set", form.__emsDraft.key, draft);
        field.value = id;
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
        if (!el.__emsDraft) return;
        apply(el, el.__emsDraft.base);
        window.clearTimeout(timers[el.__emsDraft.key]);
        dropOwn(el);
        removeBar(el, BAR);
    });
    // Yalnız istifadəçinin basdığı «İmtina et»: skriptlər də pəncərəni açanda `form.reset()` çağırır.
    document.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest('button[type="reset"], input[type="reset"]') : null;
        var el = btn ? containerOf(btn) : null;
        if (el) window.setTimeout(function () {
            if (!event.defaultPrevented) clear(el);
        }, 0);
    });
    document.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-ems-draft-lost-close]") : null;
        var el = btn ? containerOf(btn) : null;
        if (!el) return;
        event.preventDefault();
        drop(el.__emsDraft ? el.__emsDraft.key : storageKey(el), function (name, lost) {
            return lost;
        });
        removeBar(el, LOST);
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
            removeBar(el, BAR);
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
