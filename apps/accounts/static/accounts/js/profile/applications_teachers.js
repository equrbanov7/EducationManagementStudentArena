/* «Müəllimə müraciət» (sahib 2026-12-26): müəllim siyahısı kataloqa qoyulmur (yüzlərlə ad) — növ və ya şöbə
   seçiləndə `recipients_url`-dən bir dəfə gətirilir və axtarışlı seçiciyə yazılır. */
(function () {
    "use strict";
    var NS = window.EMSApplications = window.EMSApplications || {};
    var base = NS.recipientPicker;
    if (!base || base.__teachers) { return; }
    var pending = {};

    function people(url) {
        if (!pending[url]) {
            pending[url] = window.EMSCore.fetchJSON(url).then(function (payload) { return payload.results || []; });
            // Uğursuz cavab saxlanmır — növ yenidən seçiləndə siyahı təkrar istənilir.
            pending[url].catch(function () { delete pending[url]; });
        }
        return pending[url];
    }

    NS.recipientPicker = function (box, item) {
        base(box, item);
        var select = item && item.recipients_url ? box.querySelector("[data-apx-recipient]") : null;
        if (!select) { return; }
        people(item.recipients_url)
            .then(function (rows) {
                if (!box.contains(select)) { return; } // bu arada başqa növ/şöbə seçilib
                rows.forEach(function (person) {
                    var option = new Option(person.name, person.id);
                    if (person.title) { option.setAttribute("data-subtext", person.title); }
                    option.setAttribute("data-search", person.name + " " + (person.title || ""));
                    select.add(option);
                });
            })
            .catch(function () {
                if (box.contains(select) && NS.toast) { NS.toast(NS.t("teachersFailed")); }
            });
    };
    NS.recipientPicker.__teachers = true;
    NS.recipientPicker.__personal = base.__personal;
})();
