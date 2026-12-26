// Zaman xəritəsi · «Dünyada bu vaxt»: seçilmiş ildə dünya tarixinin hansı dövrüdür və yaxın illərdə başqa ölkələrdə nə baş verib.
// Məlumat «Dünya tarixi» təcrübəsi ilə ortaqdır (hist_world_data.json).
import {el} from "../shared/dom.js";
import {sourceLink} from "./hist_map_panel.js";
import {link} from "./hist_map_sources.js";
import {loadWorld} from "./hist_world_load.js";
import {createModel, yearText} from "./hist_world_model.js";

export function createWorldNote(side) {
    const box = side.section("Dünyada bu vaxt"), body = el("div", {}); box.host.append(body);
    let M = null, key = "", year = 0, failed = false;
    function show() {
        if (!M) { body.replaceChildren(el("p.lab-note", {}, failed ? "Dünya tarixinin məlumatı yüklənmədi." : "Yüklənir…")); return; }
        const era = M.eraOf(year), list = M.eventsNear(year, 12).filter(e => e.region !== M.home).slice(0, 3), next = era.id + list.map(e => e.id).join();
        if (next === key) return;
        key = next;
        body.replaceChildren(el("p.lab-note", {}, el("strong", {}, era.name), ` (${era.years})`),
            ...(list.length ? list.flatMap(e => [el("p.lab-note", {}, `${yearText(e.year)}: ${e.name} (${M.regionName[e.region]}). ${e.text}.`), sourceLink(link(e.wiki), e.name)]) : [el("p.lab-note", {}, "Bu illərin yaxınlığında dünya hadisəsi qeyd olunmayıb.")]));
    }
    show();
    loadWorld().then(data => { M = createModel(data); show(); }).catch(() => { failed = true; show(); });
    /** quiet: lent oxudularkən siyahı hər kadrda yenidən qurulmasın. */
    return (y, quiet) => { year = y; if (!quiet) show(); };
}
