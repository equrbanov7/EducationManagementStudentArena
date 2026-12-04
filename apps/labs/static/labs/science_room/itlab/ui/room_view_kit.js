// İT laboratoriyası — «Server otağı» görünüşünün HTML hissələri: alətlər zolağı, üzən pəncərə (popover),
// port pəncərəsi, seçilmiş cihazın əməliyyat zolağı. SVG səhnə room_view.js-dədir.
import {h, clear} from "./dom.js";
import {cableStyle} from "./faceplate_parts.js";
import {describePort} from "./faceplate_state.js";

export const CABLE_SHORT = {"cat6": "Cat6", "cat6x": "Cat6 çarpaz", "fiber-mm": "Optika MM", "fiber-sm": "Optika SM", "dac": "DAC", "console": "Konsol",
    "power-c13": "Qida C13", "phone-rj11": "RJ11"};
export const SFP_SHORT = {"sfp-sx": "SX · MM 1G", "sfp-lx": "LX · SM 1G", "sfp-t": "T · mis 1G", "sfpp-sr": "SR · MM 10G", "sfpp-lr": "LR · SM 10G"};
const swatch = (lab, key) => {
    const c = cableStyle(lab, key).color;
    return h("span", {class: "itl-rack-swatch", vars: {"--c": c === "#101215" || c === "#1a1d21" ? "#59626e" : c}});
};

export function chip(label, on, fn, opts = {}) {
    return h("button", {type: "button", class: ["itl-rack-chip", on && "is-on", opts.cls], "aria-pressed": opts.plain ? null : String(!!on), title: opts.title || null,
        "aria-label": opts.aria || null, disabled: opts.disabled ? true : null, onClick: fn}, opts.icon || null, label);
}

/** Üzən pəncərə: konteynerin içində, (x, y) nöqtəsinin yanında; kənara klik / Esc bağlayır. */
export function createPopover(host) {
    let el = null, off = null;
    function close() {
        if (!el) return;
        el.remove();
        el = null;
        off?.();
        off = null;
    }
    function open(x, y, content, label) {
        close();
        if (!content) return;
        el = h("div", {class: "itl-rack-pop", role: "dialog", "aria-label": label || "Əməliyyatlar"},
            h("button", {type: "button", class: "itl-rack-pop__x", "aria-label": "Bağla", onClick: close}, "×"), content);
        host.append(el);
        const hr = host.getBoundingClientRect(), r = el.getBoundingClientRect();
        el.style.left = `${Math.max(6, Math.min(x - hr.left + 12, hr.width - r.width - 6))}px`;
        el.style.top = `${Math.max(6, Math.min(y - hr.top + 12, hr.height - r.height - 6))}px`;
        const onDown = ev => { if (el && !el.contains(ev.target)) close(); };
        const onKey = ev => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } };
        setTimeout(() => document.addEventListener("pointerdown", onDown, true), 0);
        el.addEventListener("keydown", onKey);
        off = () => document.removeEventListener("pointerdown", onDown, true);
        (el.querySelector("input, .itl-rack-btn, .itl-rack-chip") || el).focus?.();
    }
    return {open, close, isOpen: () => !!el};
}

/** Kabel və SFP seçimi (yığcam palitra). */
export function cablePalette(ui) {
    const lab = ui.lab, c = ui.cable;
    const cables = h("div", {class: "itl-rack-chips", role: "group", "aria-label": "Kabel növü"});
    for (const [key, spec] of Object.entries(lab.cables)) {
        cables.append(chip(CABLE_SHORT[key] || spec.title, c.type === key, () => c.pick(c.type === key ? null : key),
            {icon: swatch(lab, key), title: `${spec.title}${spec.note ? ` — ${spec.note}` : ""} · maks. ${spec.maxLen} m`}));
    }
    const sfps = h("div", {class: "itl-rack-chips", role: "group", "aria-label": "SFP modulu"});
    for (const [key, spec] of Object.entries(lab.sfps)) {
        sfps.append(chip(SFP_SHORT[key] || spec.title, c.sfp === key, () => (c.pickSfp ? c.pickSfp(c.sfp === key ? null : key) : (c.sfp = c.sfp === key ? null : key, ui.emit?.("cable", c))), {title: spec.title}));
    }
    return h("div", {class: "itl-rack-palette"},
        h("h5", null, "Kabel"), cables,
        h("h5", null, "SFP modulu"), sfps,
        h("p", {class: "itl-rack-note"}, "Kabel seçin, sonra iki porta klikləyin. Modul seçilibsə, boş SFP yuvasına klik onu taxır. Esc — ləğv."));
}

/** Portun pəncərəsi: görünən vəziyyət + əməliyyatlar (modul tax/çıxar, kabelə bax, kabeli çıxar). */
export function portPanel(ui, devId, portId, api) {
    const lab = ui.lab, dev = lab.dev(devId), port = dev?.ports.find(p => p.id === portId);
    if (!port) return null;
    const info = describePort(lab, dev, port);
    const P = lab.physical;
    const acts = h("div", {class: "itl-rack-pop__row"});
    const isCage = port.media === "sfp" || port.media === "sfp+";
    const body = h("div", {class: "itl-rack-pop__body"},
        h("div", {class: "itl-rack-pop__head"}, h("strong", null, info.title)),
        h("ul", {class: "itl-rack-pop__lines"}, info.lines.map(l => h("li", null, l))));
    if (isCage && P) {
        if (port.sfp) {
            acts.append(h("button", {type: "button", class: "itl-rack-btn", onClick: () => {
                const res = P.removeSfp(devId, portId);
                ui.toast?.(res.ok ? "Modul çıxarıldı." : res.detail, res.ok ? "" : "warn");
                api.close();
            }}, "Modulu çıxar"));
        } else if (!port.link) {
            const chips = h("div", {class: "itl-rack-chips", role: "group", "aria-label": "Taxılacaq modul"});
            for (const [key, spec] of Object.entries(lab.sfps)) {
                chips.append(chip(SFP_SHORT[key] || spec.title, false, () => {
                    const res = P.insertSfp(devId, portId, key);
                    ui.toast?.(res.ok ? `${spec.title} taxıldı.` : res.detail, res.ok ? "ok" : "warn");
                    api.close();
                }, {plain: true, title: spec.title}));
            }
            body.append(h("h5", null, "Modul tax"), chips);
        }
    }
    if (port.link) {
        acts.append(h("button", {type: "button", class: "itl-rack-btn", onClick: () => api.openCable(port.link)}, "Kabelə bax"),
            h("button", {type: "button", class: "itl-rack-btn is-danger", onClick: () => { api.close(); api.pull(port.link); }}, "Kabeli çıxar"));
    } else if (port.media !== "wifi") {
        body.append(h("p", {class: "itl-rack-note"}, "Kabel taxmaq üçün kabel növünü seçin, sonra bu porta və o biri uca klikləyin."));
    }
    if (acts.childNodes.length) body.append(acts);
    return body;
}

/** Seçilmiş cihazın əməliyyat zolağı. */
export function actionBar(ui, host, api) {
    const lab = ui.lab;
    const el = h("div", {class: "itl-rack-actions", role: "toolbar", "aria-label": "Seçilmiş cihaz", hidden: true});
    host.append(el);
    let sig = "";
    function refresh() {
        const id = ui.selected?.() || null, dev = id ? lab.dev(id) : null;
        const placing = api.placing();
        const next = placing ? `place:${placing.dev || placing.model}` : dev ? `${dev.id}|${dev.name}|${dev.place?.rack}|${dev.place?.u}|${dev.power.on}|${dev.power.fed}|${dev.power.tripped}` : "";
        if (next === sig) return;
        sig = next;
        clear(el);
        el.hidden = !next;
        if (placing) {
            const name = placing.dev ? lab.dev(placing.dev)?.name : lab.models[placing.model]?.line;
            el.append(h("span", {class: "itl-rack-actions__name"}, `${name}: yer seçin`),
                h("span", {class: "itl-rack-note"}, "yaşıl vahidə klikləyin (Tab + Enter)"),
                chip("Ləğv et", false, () => api.endPlace(), {plain: true}));
            return;
        }
        if (!dev) return;
        const model = lab.model(dev) || {};
        const where = dev.place?.rack ? `${lab.world.racks[dev.place.rack]?.name || dev.place.rack} · ${dev.place.u ? `U${dev.place.u}` : "0U"}` : model.rack ? "stenddə" : "iş yerində";
        el.append(h("span", {class: "itl-rack-actions__name"}, dev.name), h("span", {class: "itl-rack-note"}, `${model.line || dev.model} · ${where}`),
            chip("Aç", false, () => ui.openDevice?.(dev.id, "physical"), {plain: true, title: "Cihazın pəncərəsini aç (Fiziki)"}),
            chip("Yaxınlaşdır", false, () => api.focus(dev.id), {plain: true}));
        if (dev.kind === "pdu") { if (dev.power.tripped) el.append(chip("Avtomatı qoş", false, () => lab.physical.press(dev.id), {plain: true, cls: "is-warn"})); }
        else if (((model.watts?.max || 0) > 0 || dev.kind === "ups") && (dev.ports.some(p => p.media === "power") || !dev.ports.some(p => p.poe))) {
            el.append(chip(dev.power.tripped ? "Yükü sıfırla" : dev.power.on ? "Söndür" : "Yandır", dev.power.on, () => lab.physical.press(dev.id), {title: "Güc düyməsi"}));
        }
        if (model.rack) {
            el.append(chip(dev.place?.rack ? "Köçür" : "Rəfə quraşdır", false, () => api.beginPlace({dev: dev.id}), {plain: true, title: "Boş vahid seçin"}));
            if (dev.place?.rack) el.append(chip("Rəfdən çıxar", false, () => api.toBench(dev.id), {plain: true}));
        }
    }
    return {refresh, el};
}
