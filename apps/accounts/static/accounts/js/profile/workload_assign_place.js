/* «Yük bölgüsü» — bölgünün yeri (sahib 2026-12-06): «Plan sətirləri» çipi və «Müəllimə bölgü» modalı hansı qrupun
 * hansı seminar / lab bölməsi olduğunu göstərsin (əvvəl hamısı «Müəllim · Laboratoriya · 15s» idi).
 *
 * * `remember(card, sectionLabel)` — kartın seminar/lab xətləri bölmə adını jurnaldan bilir: bölgü id → «634 İ · Lab-1».
 * * `label(item)` — yadda saxlanmış ad, yoxdursa qrup adı (+ №) və ya «Qrup qeydi».
 * * `fillAssign(form, assignment)` — redaktə modalında «Bölmə» sətri; struktur qrup bağı varsa «Qrup qeydi» gizlənir
 *   (bağ qeyddən üstündür — sahib 2026-11-09).
 * * `status(node, text, isError)` — «Tədris planından fənn seç» altındakı vəziyyət mətni.
 * Saf köməkçidir: listener / fetch yoxdur (AJAX-safe). */
(function (window) {
    "use strict";
    var gettext = window.gettext || function (value) { return value; };
    var places = {};
    var api = (window.EMSWorkloadPlaces = window.EMSWorkloadPlaces || {});

    api.remember = function (card, sectionLabel) {
        ["seminar", "lab"].forEach(function (kind) {
            ((card && card[kind] && card[kind].lines) || []).forEach(function (line) {
                (line.entries || []).forEach(function (entry) {
                    var place = sectionLabel(entry, line.sections) || (line.group_id || line.joint ? line.label : "");
                    if (place) places[entry.id] = place;
                });
            });
        });
    };

    api.label = function (item) {
        if (!item) return "";
        if (places[item.id]) return places[item.id];
        if (item.activity === "lecture") return "";
        var group = item.group_name || "";
        if (group && item.sub_number) {
            return group + " · " + (item.activity === "lab" ? "Lab-" : gettext("Seminar") + "-") + item.sub_number;
        }
        return group || item.groups_note || "";
    };

    api.fillAssign = function (form, assignment) {
        if (!form) return;
        var place = assignment ? api.label(assignment) : "";
        var box = form.querySelector("[data-wl-assign-place]");
        var text = form.querySelector("[data-wl-assign-place-text]");
        if (box && text) {
            text.textContent = place;
            box.hidden = !place;
        }
        var note = form.querySelector("[data-wl-assign-note]");
        if (note) note.hidden = !!(assignment && assignment.group_id);
    };

    api.status = function (node, text, isError) {
        if (!node) return;
        node.textContent = text || "";
        node.hidden = !text;
        node.classList.toggle("is-error", !!isError);
    };
})(window);
