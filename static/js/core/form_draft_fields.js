/* EMSFormDraft-ın sahə oxuyucusu — core/form_draft.js-dən ƏVVƏL yüklənir (templates/partials/_form_draft.html).
   Yalnız saf köməkçilər: hansı sahələr qaralamaya düşür, cari və serverin render etdiyi dəyər. */
(function (window) {
    "use strict";

    if (window.EMSFormDraftFields) return;

    var SKIP_TYPES = /^(file|password|hidden|submit|button|reset|image)$/i;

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

    window.EMSFormDraftFields = { fields: fields, readField: readField, readDefault: readDefault, snapshot: snapshot, same: same };
})(window);
