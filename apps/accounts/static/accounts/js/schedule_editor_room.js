/* Cədvəl redaktoru — «Xanaya dərs qoy» dialoqunun KORPUS → OTAQ seçiciləri (sahib 2026-10-17).
 *
 * «Korpusa uyğun otaqları düz seç»: otaq adları korpuslar arasında təkrarlanır («203» həm 1-ci, həm
 * 2-ci korpusda), ona görə otaq siyahısı YALNIZ seçilmiş korpusun otaqlarıdır. Siyahı SERVER-render-lidir
 * (`schedule/_cell_fields.html`, `registrar/schedule_rooms.py`): hər `<option>`-da `data-building` +
 * `data-text` («33 · 40 nəfər») var; süzgəc `option.hidden` + `EMSBootstrapSelect.refresh` ilə işləyir
 * (stilli menyu gizli variantları göstərmir). «Bütün korpuslar» seçiləndə mətnə korpus əlavə olunur.
 *
 * QAYDALAR
 *   · yeni xana → korpus qrupun ixtisas korpusu (`data-default-building`; müəllim görünüşündə qrup dialoqda
 *     seçildiyi üçün `action=plan` cavabının `campus`-u — `applyDefault`, planlayıcı çağırır);
 *   · redaktə → dərsin SAXLANMIŞ korpusu (kartın `data-room-building`-i). Köhnə dərsin korpusu bilinmirsə və ad bir
 *     neçə korpusdadırsa təxmin edilmir; belə otaq və reyestrdə olmayan mətn ayrıca variant kimi SAXLANILIR;
 *   · variantın `value`-su korpusla birlikdə təkrarsızdır («203|1»), serverə isə `fill` ilə otağın adı (`room`) və
 *     SEÇİLMİŞ variantın korpusu (`room_building`) gedir — «Bütün korpuslar» seçilsə belə korpus düz olur;
 *   · korpus dəyişəndə otaq həmin korpusda deyilsə sıfırlanır və otağa `change` gedir (adi yoxlama);
 *   · planlayıcının / «Bu vaxtda boş otaqlar»ın otağına klik korpus seçicisini də keçirir (`pick`);
 *   · seçilmiş vaxtda TUTULMUŞ otaqlar seçilmir (`setStatus`, server cavabı `rooms.taken`): «tutulub: 233 IT, …»
 *     variantın ikinci sətridir. Bu, yalnız kömək üçündür — yazını server yoxlayır və rədd edir.
 *
 * AJAX-safe: `EMSDelegate` ilə document səviyyəsində; dialoq / seçici yoxdursa heç nə etmir (otaq reyestri
 * boş olanda dialoqda sərbəst mətn sahəsi qalır — bu modul ona toxunmur).
 */
(function (window, document) {
    "use strict";

    var DELEGATE = window.EMSDelegate;
    if (!DELEGATE) {
        return;
    }

    var DIALOG_ID = "seditCell";
    var EXTRA = "data-sedit-room-extra";
    var state = { applying: false, touched: false, isNew: true, legacy: "" };

    function dialog() {
        return document.getElementById(DIALOG_ID);
    }

    function buildingSelect() {
        var box = dialog();
        return box ? box.querySelector("select[data-sedit-room-building]") : null;
    }

    function roomSelect() {
        var box = dialog();
        return box ? box.querySelector("select[data-sedit-room]") : null;
    }

    function widget(select, rebuild) {
        var api = window.EMSBootstrapSelect;
        if (!select || !api) {
            return;
        }
        var fn = rebuild ? api.refresh : api.sync;
        if (typeof fn === "function") {
            fn(select);
        }
    }

    function notify(select) {
        if (!select) {
            return;
        }
        var prev = state.applying;
        state.applying = true;
        try {
            select.dispatchEvent(new Event("change", { bubbles: true }));
        } finally {
            state.applying = prev;
        }
    }

    function roomOptions(select) {
        return Array.prototype.filter.call(select.options, function (opt) {
            return Boolean(opt.value);
        });
    }

    function hasBuilding(value) {
        var select = buildingSelect();
        return Boolean(select) && Array.prototype.some.call(select.options, function (opt) {
            return opt.value === value;
        });
    }

    function defaultBuilding() {
        var select = buildingSelect();
        var value = select ? select.getAttribute("data-default-building") || "" : "";
        return hasBuilding(value) ? value : "";
    }

    /* Seçilmiş korpusun otaqları görünür; dəyər görünən variantdadırsa saxlanılır, yoxsa sıfırlanır.
       Qaytarır: otağın dəyəri dəyişdimi. Eyni adlı otaq bir neçə korpusdadırsa GÖRÜNƏN variant seçilir. */
    function filter(building) {
        var select = roomSelect();
        if (!select) {
            return false;
        }
        var keep = select.value;
        var match = null;
        roomOptions(select).forEach(function (opt) {
            var own = opt.getAttribute("data-building") || "";
            var text = opt.getAttribute("data-text") || opt.value;
            var place = opt.getAttribute("data-building-label") || own;
            opt.hidden = !opt.hasAttribute(EXTRA) && Boolean(building) && own !== building;
            opt.textContent = building || !own ? text : text + " — " + place;
            if (!match && !opt.hidden && opt.value === keep) {
                match = opt;
            }
        });
        if (match) {
            match.selected = true;
        } else {
            select.value = "";
        }
        widget(select, true);
        return select.value !== keep;
    }

    function setBuilding(value) {
        var select = buildingSelect();
        if (!select) {
            return;
        }
        select.value = hasBuilding(value) ? value : "";
        widget(select, false);
    }

    function roomName(opt) {
        return (opt.getAttribute("data-room") || "").trim();
    }

    /* Otağın reyestr variantları; `building` verilibsə yalnız həmin korpusdakı. */
    function matches(select, room, building) {
        var key = (room || "").trim().toLowerCase();
        return roomOptions(select).filter(function (opt) {
            return !opt.hasAttribute(EXTRA) && roomName(opt).toLowerCase() === key
                && (!building || (opt.getAttribute("data-building") || "") === building);
        });
    }

    function dropLegacy(select) {
        select.querySelectorAll("option[" + EXTRA + "]").forEach(function (opt) {
            opt.remove();
        });
        state.legacy = "";
    }

    /* Siyahıda dəqiq qarşılığı olmayan otaq: reyestrdə yoxdur (`legacy`) və ya korpusu bilinmir (`ambiguous`). */
    function addLegacy(select, room, building, reason) {
        var opt = document.createElement("option");
        opt.value = room + "|" + building + "|";
        opt.textContent = room;
        opt.setAttribute("data-text", room);
        opt.setAttribute("data-room", room);
        opt.setAttribute("data-building", building);
        opt.setAttribute(EXTRA, "1");
        var first = select.options[0];
        select.insertBefore(opt, first ? first.nextSibling : null);
        state.legacy = reason;
        return opt;
    }

    function selectOption(opt) {
        var select = roomSelect();
        if (opt) {
            opt.selected = true;
        } else {
            select.value = "";
        }
        widget(select, false);
    }

    function updateHint() {
        var box = dialog();
        var node = box ? box.querySelector("[data-sedit-room-hint]") : null;
        var korpus = buildingSelect();
        if (!node || !korpus) {
            return;
        }
        var key = "";
        if (state.legacy) {
            key = state.legacy === "ambiguous" ? "tAmbiguous" : "tLegacy";
        } else if (!korpus.value && korpus.options.length > 1) {
            key = "tPick";
        } else if (state.isNew && !state.touched && korpus.value && korpus.value === defaultBuilding()) {
            key = "tDefault";
        }
        node.textContent = key ? node.dataset[key] || "" : "";
        node.hidden = !node.textContent;
    }

    /* Dialoq açılışı: yeni xana → qrupun korpusu; redaktə → saxlanmış korpus + otağın özü. */
    function apply(room, saved) {
        var select = roomSelect();
        if (!select || !buildingSelect()) {
            return;
        }
        dropLegacy(select);
        var building = defaultBuilding();
        var picked = null;
        if (room) {
            var found = matches(select, room, saved);
            if (found.length === 1) {
                picked = found[0];
                building = picked.getAttribute("data-building") || "";
            } else {
                building = saved || (found.length ? "" : building);
                picked = addLegacy(select, room, saved || "", found.length ? "ambiguous" : "legacy");
            }
        }
        setBuilding(building);
        filter(buildingSelect().value);
        selectOption(picked);
        updateHint();
    }

    function slotRoom() {
        var box = dialog();
        var slot = box ? box.querySelector('[data-sedit-field="slot_id"]') : null;
        var id = slot ? slot.value : "";
        var card = id ? document.querySelector('[data-sedit-slot="' + id + '"]') : null;
        return {
            isNew: !id,
            room: card ? (card.getAttribute("data-room") || "").trim() : "",
            building: card ? (card.getAttribute("data-room-building") || "").trim() : "",
        };
    }

    /* POST-un otağı: seçilmiş variantın adı + ÖZ korpusu. Sərbəst mətn sahəsində (reyestr boşdur) toxunmur. */
    function fill(payload) {
        var select = roomSelect();
        if (!select) {
            return payload;
        }
        var opt = select.options[select.selectedIndex];
        var korpus = buildingSelect();
        var chosen = Boolean(opt && opt.value);
        payload.room = chosen ? roomName(opt) : "";
        payload.room_building = chosen ? opt.getAttribute("data-building") || "" : (korpus && korpus.value) || "";
        return payload;
    }

    /* ── Tutulmuş və boş otaqlar ────────────────────────────────────────── */

    /* `rooms` — `action=plan` cavabının otaqları; vaxt seçilməyibsə / sorğu alınmayıbsa null (işarələr silinir). */
    function setStatus(rooms) {
        var select = roomSelect();
        if (!select) {
            return;
        }
        var taken = {};
        ((rooms && rooms.taken) || []).forEach(function (row) {
            taken[row.value] = row.taken_text || "";
        });
        var changed = false;
        roomOptions(select).forEach(function (opt) {
            var busy = Object.prototype.hasOwnProperty.call(taken, opt.value);
            var note = busy ? taken[opt.value] : "";
            if (opt.disabled !== busy || (opt.getAttribute("data-subtext") || "") !== note) {
                changed = true;
                opt.disabled = busy;
                if (note) {
                    opt.setAttribute("data-subtext", note);
                } else {
                    opt.removeAttribute("data-subtext");
                }
            }
        });
        if (changed) {
            widget(select, true);
        }
        renderFree(dialog(), rooms ? { rows: rooms.free || [], elsewhere: rooms.free_elsewhere } : null, null);
    }

    /* «Bu vaxtda boş otaqlar» (`schedule/_free_rooms.html`). `scope` — parçanı saxlayan element; `free` —
       `{rows, elsewhere}` və ya null (gizlədir); `onPick` verilməyibsə otaq dialoqun seçicisində seçilir. */
    function renderFree(scope, free, onPick) {
        var host = scope ? scope.querySelector("[data-sedit-free]") : null;
        if (!host) {
            return;
        }
        var list = host.querySelector("[data-sedit-free-list]");
        var note = host.querySelector("[data-sedit-free-note]");
        list.textContent = "";
        host.hidden = !free;
        if (!free) {
            return;
        }
        var rows = free.rows || [];
        note.textContent = (!rows.length ? host.dataset.tNone : free.elsewhere ? host.dataset.tElsewhere : "") || "";
        note.hidden = !note.textContent;
        rows.forEach(function (row) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "sedit-suggest__btn" + (row.is_current ? " is-current" : "");
            btn.setAttribute("data-sedit-free-pick", "1");
            btn.setAttribute("aria-pressed", row.is_current ? "true" : "false");
            var name = document.createElement("span");
            name.className = "sedit-suggest__when";
            name.textContent = row.text || row.label;
            btn.appendChild(name);
            if (row.building) {
                var place = document.createElement("span");
                place.className = "sedit-suggest__shift";
                place.textContent = row.building_label || row.building;
                btn.appendChild(place);
            }
            btn.addEventListener("click", function () {
                if (onPick) {
                    onPick(row);
                } else {
                    pick(row.label, row.building);
                }
            });
            list.appendChild(btn);
        });
    }

    /* ⚠️ `EMSDelegate.on` açarı «hadisə|selektor»dur — eyni açar əvvəlkini ƏVƏZ edir; digər modullar
       `#seditCell` / `[id='seditCell']` işlədir, ona görə burada fərqli yazılış. */
    DELEGATE.on("ems:overlay:open", "div#" + DIALOG_ID, function () {
        if (!roomSelect()) {
            return;
        }
        var info = slotRoom();
        state.isNew = info.isNew;
        state.touched = false;
        apply(info.room, info.building);
    });

    DELEGATE.on("change", "select[data-sedit-room-building]", function (event, select) {
        if (state.applying) {
            return;
        }
        state.touched = true;
        if (filter(select.value)) {
            notify(roomSelect());
        }
        updateHint();
    });

    DELEGATE.on("change", "select[data-sedit-room]", function () {
        if (!state.applying) {
            state.touched = true;
            updateHint();
        }
    });

    /* Planlayıcının otaq təklifi: başqa korpusdandırsa korpusu da keçir. `true` — işlənib. */
    function pick(room, building) {
        var select = roomSelect();
        var korpus = buildingSelect();
        if (!select || !korpus) {
            return false;
        }
        var target = hasBuilding(building) ? building : "";
        if (korpus.value !== target) {
            setBuilding(target);
            filter(target);
            notify(korpus);
        }
        state.touched = true;
        selectOption(matches(select, room, building)[0] || null);
        notify(select);
        updateHint();
        return true;
    }

    /* `action=plan` cavabının qrup korpusu (müəllim görünüşü: qrup dialoqda seçilir). Yalnız YENİ xanada,
       istifadəçi korpus/otağa toxunmayıbsa və otaq boşdursa. */
    function applyDefault(building) {
        var korpus = buildingSelect();
        var select = roomSelect();
        if (!korpus || !select || !state.isNew || state.touched || select.value) {
            return;
        }
        if (!building || !hasBuilding(building) || korpus.value === building) {
            return;
        }
        korpus.setAttribute("data-default-building", building);
        setBuilding(building);
        filter(building);
        notify(korpus);
        updateHint();
    }

    window.EMSScheduleRoom = {
        apply: apply,
        pick: pick,
        applyDefault: applyDefault,
        filter: filter,
        fill: fill,
        setStatus: setStatus,
        renderFree: renderFree,
    };
})(window, document);
