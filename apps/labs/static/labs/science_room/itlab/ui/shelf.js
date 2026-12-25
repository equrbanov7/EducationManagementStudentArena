// İT laboratoriyası — sol rəf: avadanlıq (kateqoriyalar, qalan say, axtarış, sürüklə və ya kliklə əlavə et),
// kabel seçici (rəng legendası ilə), SFP modulları və «Sil» aləti.
// Sürükləmə protokolu: `ui.drag = {model}` (dragstart) + dataTransfer "text/plain" = "itlab-model:<açar>".
// Kliklə əlavə: «Topologiya»da cihaz iş sahəsinə düşür; «Server otağı»nda `ui.room.beginPlace({model})` (PHYS) çağırılır.
import {h, clear, put, disposer} from "./dom.js";
import {icon, glyph} from "./icons.js";
import {inventory} from "./scenario_runner.js";

const CATEGORIES = [
    {id: "net", title: "Şəbəkə", kinds: ["router", "switch", "l3switch", "firewall", "ap"]},
    {id: "srv", title: "Serverlər və saxlama", kinds: ["server", "nas", "kvm"]},
    {id: "voice", title: "Telefoniya", kinds: ["pbx", "phone", "pstn"]},
    {id: "end", title: "Son cihazlar", kinds: ["pc", "laptop", "printer"]},
    {id: "rack", title: "Rəf və enerji", kinds: ["patchpanel", "pdu", "ups", "wallport"]},
    {id: "ext", title: "Xarici şəbəkələr", kinds: ["isp"]},
];
const CABLE_SHORT = {"cat6": "Cat6", "cat6x": "Cat6 çarpaz", "fiber-mm": "Optika MM", "fiber-sm": "Optika SM", "dac": "DAC", "console": "Konsol", "power-c13": "Qida C13", "phone-rj11": "RJ11"};
const MEDIA_SHORT = {rj45: "RJ45", sfp: "SFP", "sfp+": "SFP+", fxo: "FXO", fxs: "FXS", wifi: "Wi-Fi"};

/** «24×RJ45 · 4×SFP · 1U» */
export function portSummary(spec) {
    const count = {};
    for (const p of spec.ports || []) if (MEDIA_SHORT[p.media] && p.role !== "bmc" && p.role !== "mgmt") count[p.media] = (count[p.media] || 0) + 1;
    const parts = Object.entries(count).map(([m, n]) => `${n}×${MEDIA_SHORT[m]}`);
    if (spec.kind === "patchpanel") parts.splice(0, parts.length, `${(spec.ports || []).length / 2} port`);
    if (spec.bays) parts.push(`${spec.bays} disk`);
    parts.push(spec.rack ? `${spec.rack.u}U` : "masaüstü");
    return parts.join(" · ");
}

export function createShelf(ui, container) {
    const lab = ui.lab, d = disposer();
    let query = "", sfpOpen = false;
    const listEl = h("div", {class: "itl-shelf-list"});
    const extraEl = h("div", {class: "itl-shelf-extra"});
    const cablesEl = h("div", {class: "itl-shelf-cables"});
    const search = h("input", {class: "itl-input", type: "search", placeholder: "Avadanlıq axtar…", "aria-label": "Avadanlıq axtar", autocomplete: "off",
        onInput: ev => { query = ev.target.value.trim().toLocaleLowerCase("az"); renderList(); }});
    container.append(
        h("header", {class: "itl-pane-head"}, glyph("grid"), h("h4", {}, "Avadanlıq anbarı"),
            h("button", {type: "button", class: "itl-iconbtn", "aria-label": "Rəfi gizlət", title: "Rəfi gizlət", onClick: () => ui.togglePanel("shelf")}, glyph("prev"))),
        h("div", {class: "itl-shelf-search"}, glyph("search", {size: 14}), search),
        h("div", {class: "itl-shelf-scroll"}, listEl, extraEl),
        cablesEl);

    function item(row) {
        const {spec, left, model} = row;
        const out = left === 0;
        const badge = left === Infinity ? null : h("span", {class: ["itl-shelf-count", out && "is-out"], title: "Anbarda qalan say"}, `×${left}`);
        const el = h("button", {type: "button", class: ["itl-shelf-item", out && "is-out"], draggable: out ? null : "true", disabled: out ? true : null,
            title: `${spec.title}\n${spec.summary || ""}\n${portSummary(spec)}`, dataset: {model},
            "aria-label": `${spec.title}${left === Infinity ? "" : `, qalıb ${left}`}. Əlavə etmək üçün klikləyin və ya sürükləyin.`,
            onClick: () => add(model),
            onDragstart: ev => {
                ui.drag = {model};
                try { ev.dataTransfer.setData("text/plain", `itlab-model:${model}`); ev.dataTransfer.effectAllowed = "copy"; } catch { /* köhnə brauzer */ }
                ui.emit("drag", ui.drag);
            },
            onDragend: () => { setTimeout(() => { ui.drag = null; ui.emit("drag", null); }, 0); }},
        h("span", {class: "itl-shelf-ico"}, icon(spec.kind, {size: 40})),
        h("span", {class: "itl-shelf-text"}, h("strong", {}, spec.line || spec.title), h("small", {}, portSummary(spec))), badge);
        return el;
    }

    function add(model) {
        ui.closeDrawers?.();
        // «Server otağı» açıqdırsa yerləşdirməni fiziki görünüş aparır (rəfdə vahid / stend / iş yeri seçilir)
        if (ui.currentView() === "room" && ui.room?.beginPlace) { ui.room.beginPlace({model}); return; }
        const dev = ui.addDevice(model);
        if (!dev) return;
        const spec = lab.models[model];
        ui.select(dev.id);
        if (ui.currentView() !== "topology" && !spec.rack) ui.toast(`${dev.name} əlavə olundu — «Topologiya» görünüşündə görünür.`, "ok");
        else if (ui.currentView() === "topology" && spec.rack) ui.toast(`${dev.name} əlavə olundu. Onu «Server otağı»nda rəfə quraşdırmağı unutmayın.`, "");
    }

    function renderList() {
        clear(listEl);
        const rows = inventory(lab, ui.scenario, ui.state.baseline);
        let shown = 0;
        for (const cat of CATEGORIES) {
            const items = rows.filter(r => cat.kinds.includes(r.spec.kind) && (!query || `${r.spec.title} ${r.spec.line} ${r.spec.summary} ${r.model}`.toLocaleLowerCase("az").includes(query)));
            if (!items.length) continue;
            shown += items.length;
            listEl.append(h("section", {class: "itl-shelf-cat"}, h("h5", {}, cat.title, h("span", {}, String(items.length))), h("div", {class: "itl-shelf-grid"}, items.map(item))));
        }
        const other = rows.filter(r => !CATEGORIES.some(c => c.kinds.includes(r.spec.kind)) && (!query || r.spec.title.toLocaleLowerCase("az").includes(query)));
        if (other.length) { shown += other.length; listEl.append(h("section", {class: "itl-shelf-cat"}, h("h5", {}, "Digər"), h("div", {class: "itl-shelf-grid"}, other.map(item)))); }
        if (!shown) listEl.append(h("p", {class: "itl-empty"}, rows.length ? "Axtarışa uyğun avadanlıq yoxdur." : "Bu tapşırıqda anbar boşdur — bütün avadanlıq artıq otaqdadır."));
    }

    function renderExtra() {
        clear(extraEl);
        for (const sec of [...ui.shelfSections].sort((a, b) => (a.order ?? 50) - (b.order ?? 50))) {
            const box = h("div", {class: "itl-shelf-sec"});
            extraEl.append(h("section", {class: "itl-shelf-cat"}, h("h5", {}, sec.title), box));
            try { sec.render(box); } catch (err) { console.error(err); }
        }
    }

    function renderCables() {
        clear(cablesEl);
        const c = ui.cable;
        const fiber = !!c.type && (lab.cables[c.type]?.ends || []).some(m => m === "sfp" || m === "sfp+") && c.type !== "dac";
        if (fiber) sfpOpen = true;
        const showSfp = sfpOpen || !!c.sfp;
        const chip = (key, cable) => h("button", {type: "button", class: ["itl-chip", c.type === key && "is-on"], "aria-pressed": String(c.type === key), title: `${cable.title}${cable.note ? "\n" + cable.note : ""}\nMaks. uzunluq: ${cable.maxLen} m`,
            onClick: () => { ui.setTool("select"); c.pick(c.type === key ? null : key); if (c.type) ui.closeDrawers?.(); }},
        h("span", {class: "itl-chip-dot", vars: {"--dot": cable.color === "#111827" ? "#6b7280" : cable.color}}), CABLE_SHORT[key] || cable.title);
        const sfp = (key, m) => h("button", {type: "button", class: ["itl-chip", c.sfp === key && "is-on"], "aria-pressed": String(c.sfp === key), title: `${m.title}\nOptik kabel taxanda boş SFP yuvasına bu modul qoyulacaq.`,
            onClick: () => { const next = c.sfp === key ? null : key; if (c.pickSfp) c.pickSfp(next); else { c.sfp = next; ui.emit("cable", c); } }}, key.toUpperCase().replace("SFPP", "SFP+"));
        put(cablesEl,
            h("header", {class: "itl-pane-head is-sub"}, glyph("cable"), h("h4", {}, "Kabellər"),
                h("button", {type: "button", class: ["itl-chip is-tool", ui.tool === "delete" && "is-on is-danger"], "aria-pressed": String(ui.tool === "delete"), title: "Silmə aləti: cihaza və ya kabelə klikləyin",
                    onClick: () => ui.setTool(ui.tool === "delete" ? "select" : "delete")}, glyph("trash", {size: 13}), "Sil")),
            h("div", {class: "itl-chips is-wrap", role: "group", "aria-label": "Kabel növü"}, Object.entries(lab.cables).map(([k, v]) => chip(k, v))),
            Object.keys(lab.sfps).length ? h("div", {class: "itl-shelf-sfp"},
                h("button", {type: "button", class: "itl-shelf-sfptoggle", "aria-expanded": String(showSfp), title: "Optik kabel üçün SFP modulları", onClick: () => { sfpOpen = !showSfp; if (!sfpOpen && c.sfp) { if (c.pickSfp) c.pickSfp(null); else c.sfp = null; } renderCables(); }},
                    glyph(showSfp ? "chevron" : "next", {size: 12}), "SFP modulları", c.sfp ? h("span", {class: "itl-tag is-open"}, c.sfp) : null),
                showSfp ? h("div", {class: "itl-chips is-wrap", role: "group", "aria-label": "SFP modulu"}, Object.entries(lab.sfps).map(([k, v]) => sfp(k, v))) : null) : null,
            c.type ? h("p", {class: "itl-shelf-tip"}, c.from ? `${lab.dev(c.from.dev)?.name}:${c.from.port} → ikinci portu seçin.` : "Cihazın portuna klikləyin (Esc — ləğv).") : null);
    }

    d.add(ui.on("cable", renderCables));
    d.add(ui.on("mode", renderCables));
    renderList(); renderExtra(); renderCables();

    return {
        refresh() { renderList(); },
        refreshSections: renderExtra,
        focusSearch() { search.focus(); },
        dispose() { d.dispose(); clear(container); },
    };
}
