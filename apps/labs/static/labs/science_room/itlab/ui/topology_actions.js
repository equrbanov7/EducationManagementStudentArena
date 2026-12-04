// İT laboratoriyası — cihaz/kabel əməliyyatları (kontekst menyusu, port seçici). Topologiya və digər görünüşlər
// eyni `ui.actions`-u işlədir: yandır/söndür, ad dəyiş, sil, kabeli çıxar, port seç.
import {h} from "./dom.js";
import {glyph, mediaGlyph} from "./icons.js";
import {portLed} from "./topology_draw.js";

const MEDIA_AZ = {rj45: "RJ45 (mis)", sfp: "SFP yuvası", "sfp+": "SFP+ yuvası", console: "Konsol", usb: "USB", power: "Qida girişi", "power-out": "Qida çıxışı", fxo: "FXO (şəhər xətti)", fxs: "FXS (analoq)", wifi: "Wi-Fi radio"};

/** Kabel bu porta fiziki uyğundurmu (uyğun olmayan da taxıla bilər — sadəcə link qalxmayacaq). */
export function cableFits(lab, cableKey, port) {
    const cable = lab.cables[cableKey];
    if (!cable) return true;
    if (cable.ends.includes(port.media)) return true;
    return (port.media === "sfp" || port.media === "sfp+") && port.sfp === "sfp-t" && cable.ends.includes("rj45");
}

export function createActions(ui) {
    const lab = ui.lab;
    const locked = id => ui.scenario.mode !== "sandbox" && (ui.state.locked || []).includes(id);

    function togglePower(devId) {
        const dev = lab.dev(devId);
        if (!dev) return;
        if (["isp", "pstn", "patchpanel", "wallport"].includes(dev.kind)) { ui.toast("Bu cihazın qida düyməsi yoxdur.", "warn"); return; }
        if (lab.physical?.press) lab.physical.press(devId);
        else { dev.power.on = !dev.power.on; lab.log(`${dev.name}: güc düyməsi — ${dev.power.on ? "yandırıldı" : "söndürüldü"}.`, {dev: devId}); lab.changed("power", {dev: devId}); }
        const now = lab.dev(devId);
        if (now.power.on && now.power.fed === false) ui.toast(`${now.name} yandırıldı, amma qida gəlmir — güc kabelini yoxlayın.`, "warn");
    }

    async function rename(devId) {
        const dev = lab.dev(devId);
        if (!dev) return;
        const name = await ui.prompt("Topologiyada görünən ad (cihazın hostname-i ayrıca konfiqurasiyadır).", {title: "Ad dəyiş", value: dev.name, maxLength: 24});
        if (!name || name === dev.name) return;
        if (!/^[\p{L}\p{N}_.-]{1,24}$/u.test(name)) { ui.toast("Ad yalnız hərf, rəqəm, «-», «_», «.» ola bilər.", "warn"); return; }
        if (dev.cfg && dev.cfg.hostname === dev.name) dev.cfg.hostname = name;
        dev.name = name;
        lab.changed("rename", {dev: devId});
    }

    async function remove(devIds) {
        const ids = [].concat(devIds).filter(id => lab.dev(id));
        if (!ids.length) return false;
        const fixed = ids.filter(locked);
        if (fixed.length) { ui.toast(`${fixed.map(id => lab.dev(id).name).join(", ")} tapşırığın bir hissəsidir — silmək olmaz.`, "warn"); return false; }
        const names = ids.map(id => lab.dev(id).name).join(", ");
        const cabled = ids.some(id => lab.dev(id).ports.some(p => p.link));
        if (!(await ui.confirm([`${names} silinsin?`, cabled ? "Cihaza taxılmış bütün kabellər də çıxarılacaq." : "Cihaz rəfə qayıdacaq."], {title: "Cihazı sil", ok: "Sil", danger: true}))) return false;
        for (const id of ids) {
            try { lab.physical?.unmount?.(id); } catch (err) { console.error(err); }
            lab.remove(id);
        }
        if (ids.includes(ui.selected())) ui.select(null);
        return true;
    }

    function removeLink(linkId) {
        const link = lab.world.links[linkId];
        if (!link) return;
        const a = lab.dev(link.a.dev), b = lab.dev(link.b.dev);
        lab.disconnect(linkId);
        lab.log(`Kabel çıxarıldı: ${a?.name}:${link.a.port} ↔ ${b?.name}:${link.b.port}`);
    }

    function deviceMenu(devId, x, y, extra = []) {
        const dev = lab.dev(devId);
        if (!dev) return;
        const tabs = ui.deviceTabs.filter(t => { try { return !t.match || t.match(dev); } catch { return false; } }).sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
        const items = [
            {label: "Aç", icon: "expand", hint: "iki klik", onClick: () => ui.openDevice(devId)},
            ...tabs.slice(0, 5).map(t => ({label: `${t.title}`, onClick: () => ui.openDevice(devId, t.id)})),
            "-",
            {label: dev.power.on ? "Söndür" : "Yandır", icon: "power", onClick: () => togglePower(devId)},
            {label: "Kabel çək…", icon: "cable", onClick: () => { if (!ui.cable.type) ui.cable.pick("cat6"); ui.emit("cable-from", {dev: devId, x, y}); }},
            {label: "Ping mənbəyi et", icon: "pulse", onClick: () => ui.emit("trace-source", {dev: devId})},
            {label: "Ad dəyiş", icon: "edit", onClick: () => rename(devId)},
            ...extra,
            "-",
            {label: "Sil", icon: "trash", danger: true, disabled: locked(devId), hint: locked(devId) ? "tapşırıq cihazı" : "Del", onClick: () => remove(devId)},
        ];
        ui.menu(x, y, items, {title: `${dev.name} · ${lab.model(dev)?.line || dev.model}`});
    }

    function linkMenu(linkId, x, y) {
        const link = lab.world.links[linkId];
        if (!link) return;
        const cable = lab.cables[link.cable];
        const a = lab.dev(link.a.dev), b = lab.dev(link.b.dev);
        let state = null;
        try { state = lab.engine?.linkState?.(linkId) || null; } catch { state = null; }
        ui.menu(x, y, [
            {label: state ? (state.up ? "Link qalxıb" : `Link düşüb${state.reason ? ": " + state.reason : ""}`) : cable?.title || link.cable, icon: "info", disabled: true},
            {label: "Etiket yaz…", icon: "edit", onClick: async () => {
                const text = await ui.prompt("Kabelin etiketi (məs. «SW1-Gi0/1 ↔ PP-07»).", {title: "Kabel etiketi", value: link.label || "", maxLength: 32});
                if (text === null) return;
                link.label = text;
                lab.changed("link-label", {link: linkId});
            }},
            {label: "Paket izini göstər", icon: "pulse", onClick: () => ui.emit("trace-pair", {from: a?.id, to: b?.id})},
            "-",
            {label: "Kabeli çıxar", icon: "trash", danger: true, hint: "Del", onClick: () => removeLink(linkId)},
        ], {title: `${a?.name}:${link.a.port} ↔ ${b?.name}:${link.b.port}`});
    }

    /**
     * Port seçici: cihazın portları (uyğunlar yuxarıda). Promise<portId|null>.
     * Məşğul port seçilə bilməz; uyğun olmayan port seçilə bilər (real həyatdakı kimi — link qalxmayacaq).
     */
    function choosePort(devId, x, y, {cable = ui.cable.type, title} = {}) {
        const dev = lab.dev(devId);
        if (!dev) return Promise.resolve(null);
        return new Promise(resolve => {
            let done = false;
            const finish = v => { if (!done) { done = true; resolve(v); } };
            const cab = lab.cables[cable];
            const sfpOnly = !cab && !!ui.cable.sfp;
            const fitsPort = p => (sfpOnly ? p.media === "sfp" || p.media === "sfp+" : ui.cable.problem && cab ? !ui.cable.problem(devId, p.id, cable) : cableFits(lab, cable, p));
            const rows = dev.ports.filter(p => p.role !== "vnic").map(p => ({p, fits: fitsPort(p)}));
            rows.sort((m, n) => Number(n.fits) - Number(m.fits));
            const list = h("div", {class: "itl-ports", role: "listbox", "aria-label": "Portlar"});
            let split = false;
            for (const {p, fits} of rows) {
                if (!fits && !split) { split = true; list.append(h("div", {class: "itl-ports-sep"}, sfpOnly ? "SFP yuvası olmayan portlar" : "Bu kabelə uyğun olmayan portlar")); }
                const peer = p.link ? lab.peer({dev: devId, port: p.id}) : null;
                const led = p.link ? portLed(lab, devId, p.id) : "off";
                const needSfp = (p.media === "sfp" || p.media === "sfp+") && !p.sfp && cab?.key !== "dac";
                const note = peer ? `→ ${peer.dev.name}:${peer.port.id}` : needSfp ? (ui.cable.sfp ? `+ ${ui.cable.sfp}` : "modul yoxdur") : p.sfp ? p.sfp : p.poe ? "PoE" : "boş";
                list.append(h("button", {type: "button", role: "option", class: ["itl-port", !fits && "is-misfit", p.link && "is-busy"], disabled: p.link || (sfpOnly && (!fits || p.sfp)) ? true : null,
                    title: `${MEDIA_AZ[p.media] || p.media}${p.desc ? " — " + p.desc : ""}`,
                    onClick: () => { finish(p.id); ui.closeFloating(); }},
                h("span", {class: `itl-led is-${led}`}), glyph(mediaGlyph(p.media), {size: 15}),
                h("strong", {}, p.id), h("small", {}, p.role && !["", "psu", "outlet", "pass"].includes(p.role) ? `${p.role} · ${note}` : note)));
            }
            ui.popover(x, y, [
                h("header", {class: "itl-ports-head"}, h("strong", {}, title || `${dev.name} — port seçin`), cab && h("span", {class: "itl-chip is-static"}, h("span", {class: "itl-chip-dot", vars: {"--dot": cab.color}}), cab.title)),
                list,
            ], {label: "Port seçimi", cls: "is-ports", onClose: () => finish(null)});
        });
    }

    return {togglePower, rename, remove, removeLink, deviceMenu, linkMenu, choosePort, locked};
}
