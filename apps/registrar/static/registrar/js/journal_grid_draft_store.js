/* Jurnal qaralamasının açar/tətbiq köməkçiləri — journal_grid.js-dən ƏVVƏL yüklənir (QA 2026-12-19, D/B2).
   Hər tabın öz açarı var (`jdDraft:<istifadəçi>:<açılış>:t:<tab>`); burada yalnız saf köməkçilər:
     otherKeys({own, base, legacy, user}) — bu istifadəçi+jurnal üzrə başqa açarlar;
     read(key)                            — açarın JSON-u (pozuqdursa null);
     stamp(at)                            — qaralamanın vaxtları (redaktə anı + server saatı ilə saxlanma anı);
     foreign(forms, data, key)            — qaralama hələ qalmalıdır (başqa bölmə / kilidlənmiş sərbəst iş xanası);
     announce(forms)                      — bərpa olunan sərbəst iş balları hələ yazılmayıb: bildiriş;
     apply(forms, data, taken)            — qaralamanı formalara tətbiq edir, dəyişən sahə sayını qaytarır. */
(function () {
    "use strict";

    // Bu istifadəçinin bu jurnal üzrə başqa qaralama açarları (öz açarı xaric). İstifadəçisiz köhnə açar yalnız
    // istifadəçi məlum olanda götürülür (əvvəlki davranış: bir dəfə köçürülür).
    function otherKeys(k) {
        var keys = [];
        try {
            for (var i = 0; i < window.localStorage.length; i += 1) {
                var key = window.localStorage.key(i);
                if (!key || key === k.own) continue;
                if (key === k.base || key.indexOf(k.base + ":t:") === 0 || (k.user && key === k.legacy)) {
                    keys.push(key);
                }
            }
        } catch (err) { /* ignore */ }
        return keys;
    }

    function read(key) {
        try {
            var data = JSON.parse(window.localStorage.getItem(key) || "null");
            return data && typeof data === "object" ? data : null;
        } catch (err) {
            return null;
        }
    }

    function cellOf(name) {
        var parts = name.split("__");
        return parts.length === 3 ? parts[1] + "__" + parts[2] : "";
    }

    // Bir qaralamanı formaya tətbiq edir; `taken` — daha yeni qaralamanın artıq tətbiq etdiyi xanalar (toxunulmur).
    // Qaytarır: dəyişən sahə sayı.
    function apply(forms, data, taken) {
        var changed = 0;
        // QA 2026-12-19 (I/B1): «daha yeni qaralama qalib gəlir» XANA üzrədir, amma xananın bir neçə sahəsi var
        // (att__ + score__). Əvvəl att__ yazılan kimi xana «tutulmuş» sayılır, eyni qaralamanın score__ sahəsi atlanırdı —
        // bal itir, xana i/e kimi yazılırdı. İndi bu qaralamanın xanaları yalnız SONDA `taken`-ə əlavə olunur.
        var mine = {};
        // 2026-12-02: qaralama yazılandan sonra serverdə dəyişmiş xana (başqa vərəq / cihaz yazıb) BƏRPA OLUNMUR —
        // qaralamadakı `orig__` (o anda gördüyüm dəyər) təzə render olunandan fərqlidirsə xana atlanır.
        var stale = {};
        // 2026-12-08: qaralamadakı `origsent__` (cavabı itən öz göndərişim) bazadakı dəyərlə eynidirsə xana köhnəlməyib —
        // server həmin yazını almışdı; bərpa olunur və təzə `orig__` ilə göndərilir.
        // Midterm xanası (2026-12-09): `korig__`/`korigsent__`; açar forma üzrədir (dərs və komponent id-si eyni ola bilər).
        forms.forEach(function (form, index) {
            form.querySelectorAll("input[data-jd-orig]").forEach(function (field) {
                if (!(field.name in data) || data[field.name] === field.value) return;
                var key = field.name.slice(field.name.indexOf("__") + 2);
                var sent = String(data[field.name.replace("orig__", "origsent__")] || "").split(";");
                if (field.value ? sent.indexOf(field.value) < 0 : sent.indexOf("-") < 0) stale[index + ":" + key] = true;
            });
        });
        // 2026-12-23: bu qaralamada TOXUNULMAMIŞ xana (dəyər = o anda görünən `orig__`) daha köhnə qaralamadakı əsl qeydi
        // örtmürdü — indi «tutulmuş» sayılmır.
        var untouched = {};
        Object.keys(data).forEach(function (name) {
            var mark = name.indexOf("orig__") === 0;
            var self = name.indexOf("sworig__") === 0; // 2026-12-26: ikinci vərəqin toxunmadığı xana birincinin balını silirdi
            if (!mark && !self && name.indexOf("korig__") !== 0) return;
            var key = name.slice(name.indexOf("__") + 2);
            if (self) {
                if (selfworkValue(data, key) === data[name]) untouched[key] = true;
                return;
            }
            var att = data["att__" + key];
            var now = mark ? (att ? att + "|" + (data["score__" + key] || "") : "") : data["kscore__" + key] || "";
            if (now === data[name]) untouched[key] = true;
        });
        forms.forEach(function (form, index) {
            form.querySelectorAll("input[name], select[name]").forEach(function (field) {
                if (!(field.name in data)) return;
                if (field.type === "hidden" && field.name === "csrfmiddlewaretoken") return;
                // «Data bərpası» səbəbi bərpa olunmur: sabah başqa dərslərin qeydləri dünənki səbəblə, soruşulmadan yazılardı.
                if (field.name === "action" || field.hasAttribute("data-jd-autosave-extra")) return;
                if (field.hasAttribute("data-jd-orig")) return; // «gördüyüm dəyər» həmişə təzə render olunandır
                var cell = index + ":" + (cellOf(field.name) || field.name);
                if (stale[index + ":" + cellOf(field.name)]) return;
                if (taken[cell] || untouched[cellOf(field.name)]) return;
                mine[cell] = true; // dəyişməsə də: daha köhnə qaralama bu xanaya toxunmasın
                if (field.value !== data[field.name]) {
                    field.value = data[field.name];
                    changed += 1;
                    if (form.getAttribute("data-jd-draft") === "selfwork") form.setAttribute("data-jd-restored", "");
                }
            });
        });
        Object.keys(mine).forEach(function (cell) {
            taken[cell] = true;
        });
        return changed;
    }

    function selfworkValue(data, key) {
        return "swp__" + key in data ? data["swp__" + key] : data["sw__" + key];
    }

    // Server saatı (journal_unsent.js); bilinmirsə 0 — kompüterin saatına görə qaralama silinmir (2026-12-26).
    function serverNow() {
        var vault = window.EMSJournalUnsent;
        return vault && vault.known && vault.known() ? vault.now() : 0;
    }

    function stamp(at) {
        return { __at: at, __seen: serverNow() || undefined };
    }

    // Sərbəst iş yalnız öz bölməsində yazılır: qaralama həmin bölmə açılanadək qalır. Bölmə açıqdırsa yalnız burada yeri
    // olmayan (kilidlənmiş) DƏYİŞMİŞ xanalar qalır — əvvəl bir kilidli xanaya görə bütün qaralama qalırdı və geri
    // götürülmüş bal hər açılışda qayıdırdı. Müddət: server saatı ilə 7 gün.
    function foreign(forms, data, key) {
        var now = serverNow();
        if (now && data.__seen && now - data.__seen > 7 * 86400000) return false;
        var board = forms.some(function (form) {
            return form.getAttribute("data-jd-draft") === "selfwork";
        });
        var rest = Object.assign({}, data);
        var found = false;
        Object.keys(data).forEach(function (name) {
            if (name.indexOf("__") === 0) return;
            var cell = name.slice(name.indexOf("__") + 2);
            var waits = /^sw(p|orig)?__/.test(name) && selfworkValue(data, cell) !== data["sworig__" + cell] && !(board && forms.some(function (form) {
                return form.elements.namedItem("swp__" + cell) || form.elements.namedItem("sw__" + cell);
            }));
            if (waits) found = true;
            else delete rest[name];
        });
        if (!found) return false;
        if (now && !rest.__seen) rest.__seen = now;
        if (key) window.localStorage.setItem(key, JSON.stringify(rest));
        return true;
    }

    // Sərbəst iş avtomatik yazılmır: ekrana qayıdan bal yazılmış kimi görünməsin (journal_form_guard.js çıxışda soruşur).
    function announce(forms) {
        var texts = document.querySelector("[data-ems-draft-i18n]");
        var text = texts ? texts.getAttribute("data-msg-unwritten") || "" : "";
        forms.forEach(function (form) {
            if (!form.hasAttribute("data-jd-restored")) return;
            if (window.EMSJournalFormGuard) window.EMSJournalFormGuard.mark(form);
            if (!text || form.querySelector("[data-jd-restored-bar]")) return;
            var bar = document.createElement("div");
            bar.className = "ems-draft-bar";
            bar.setAttribute("data-jd-restored-bar", "");
            bar.setAttribute("role", "status");
            bar.textContent = text;
            form.insertBefore(bar, form.firstChild);
        });
    }

    // Seyf (journal_unsent.js) işləyir — avtomatik yazılan xanaların nüsxəsi oradadır.
    function vaultWorks() {
        var vault = window.EMSJournalUnsent;
        return !!vault && vault.enabled() && !vault.failed();
    }

    window.EMSJournalDraftStore = { otherKeys: otherKeys, read: read, apply: apply, foreign: foreign, stamp: stamp, announce: announce, vaultWorks: vaultWorks };
})();
