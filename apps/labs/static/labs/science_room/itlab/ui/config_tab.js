// İT laboratoriyası — cihaz pəncərəsinin «Konfiq» tabı: CLI-yə alternativ qrafik formalar (hostname, interfeyslər, VLAN,
// marşrutlar, DHCP, NAT, firewall; son cihazlarda IP/şlüz/DNS). Hər dəyişiklik CONTRACT-dakı cfg açarlarını yazır,
// `lab.changed("cfg")` çağırır və aşağıda «Ekvivalent CLI əmri»ni göstərir — forma CLI-ni öyrədir.
import {h, clear, put, disposer} from "./dom.js";
import {glyph} from "./icons.js";
import {copyText} from "./tasks_help.js";
import {powerState} from "./windows.js";
import {secGeneral, secInterfaces, secVlans, secRoutes} from "./config_tab_net.js";
import {secDhcp, secNat, secFirewall} from "./config_tab_svc.js";
import {secHostIp, secWifi} from "./config_tab_host.js";

const NET_KINDS = new Set(["router", "switch", "l3switch", "firewall"]);
const HOST_KINDS = new Set(["pc", "laptop", "printer", "nas", "phone", "pbx", "ap", "ups"]);
const lastSection = new Map();

function sectionsFor(lab, dev) {
    const caps = new Set(lab.model(dev)?.caps || []);
    const out = [{id: "general", title: "Ümumi", icon: "gear", render: secGeneral}];
    if (NET_KINDS.has(dev.kind)) {
        out.push({id: "ifaces", title: "İnterfeyslər", icon: "rj45", render: secInterfaces});
        if (dev.kind === "switch" || dev.kind === "l3switch") out.push({id: "vlans", title: "VLAN-lar", icon: "area", render: secVlans});
        if (dev.cfg?.ipRouting || dev.kind === "l3switch") out.push({id: "routes", title: "Marşrutlar", icon: "layout", render: secRoutes});
        if (caps.has("dhcp")) out.push({id: "dhcp", title: "DHCP", icon: "list", render: secDhcp});
        if (caps.has("nat")) out.push({id: "nat", title: "NAT", icon: "undo", render: secNat});
        if (caps.has("fw")) out.push({id: "fw", title: "Firewall", icon: "warn", render: secFirewall});
    } else {
        out.push({id: "ip", title: "IP ayarları", icon: "rj45", render: secHostIp});
        if (dev.kind === "ap" || dev.ports.some(p => p.media === "wifi")) out.push({id: "wifi", title: "Wi-Fi", icon: "wifi", render: secWifi});
    }
    return out;
}

function renderConfig(ui, container, dev) {
    const lab = ui.lab, d = disposer();
    let stale = false, cliLines = [], unsaved = false;
    const nav = h("nav", {class: "itl-cfg-nav", "aria-label": "Konfiqurasiya bölmələri"});
    const body = h("div", {class: "itl-cfg-body"});
    const banner = h("div", {class: "itl-cfg-banner", hidden: true, role: "status"});
    const cliBox = h("div", {class: "itl-cfg-cli", hidden: true});
    const root = h("div", {class: "itl-cfg"}, nav, h("div", {class: "itl-cfg-main"}, banner, body, cliBox));
    container.append(root);
    let current = lastSection.get(dev.kind) || "general";

    const api = {
        ui, lab,
        get dev() { return lab.dev(dev.id); },
        /** Dəyişiklik yazıldıqdan sonra: dünya yenilənir, ekvivalent CLI göstərilir. */
        commit(lines, {note} = {}) {
            cliLines = [].concat(lines || []).filter(Boolean);
            try { lab.nos?.sync?.(dev.id); } catch (err) { console.error(err); }
            unsaved = true;
            lab.changed("cfg", {dev: dev.id});
            ui.flag("config");
            paintCli(note);
        },
        rerender: () => render(true),
        up: () => { const dv = lab.dev(dev.id); return !!dv && dv.power.on && dv.power.fed !== false; },
    };

    function paintCliRaw() {
        clear(cliBox);
        put(cliBox, h("div", {class: "itl-cfg-cli-head"}, glyph("terminal", {size: 14}), h("strong", {}, "Ekvivalent CLI əmri"), h("span", {})), h("pre", {tabindex: "0"}, cliLines.join("\n")));
    }
    function paintCli(note) {
        clear(cliBox);
        cliBox.hidden = !cliLines.length;
        if (!cliLines.length) return;
        const isNet = NET_KINDS.has(dev.kind);
        const text = (isNet ? ["configure terminal", ...cliLines, "end"] : cliLines).join("\n");
        put(cliBox, h("div", {class: "itl-cfg-cli-head"}, glyph("terminal", {size: 14}), h("strong", {}, isNet ? "Ekvivalent CLI əmri" : "Əmr sətri ilə ekvivalenti"),
            h("span", {}, note || (isNet && unsaved ? "Yadda saxlanmayıb: qida kəsilsə bu dəyişiklik itəcək." : "")),
            isNet && lab.nos?.save ? h("button", {type: "button", class: ["itl-btn is-small", unsaved && "is-primary"], title: "running-config → startup-config (CLI: write memory)",
                onClick: () => { lab.nos.save(dev.id); unsaved = false; cliLines = ["write memory"]; lab.log(`${lab.dev(dev.id)?.name}: konfiqurasiya yaddaşa yazıldı (write memory).`, {dev: dev.id}); ui.toast("Konfiqurasiya yadda saxlandı (startup-config).", "ok"); paintCliRaw(); }}, "Yadda saxla (write memory)") : null,
            h("button", {type: "button", class: "itl-btn is-small is-ghost", onClick: () => copyText(ui, text)}, glyph("copy", {size: 13}), "Kopyala")), h("pre", {tabindex: "0"}, text));
    }

    function render(force = false) {
        const dv = lab.dev(dev.id);
        if (!dv) return;
        const active = document.activeElement;
        if (!force && active && body.contains(active) && active.matches("input, textarea")) { stale = true; return; }
        stale = false;
        const sections = sectionsFor(lab, dv);
        if (!sections.some(sec => sec.id === current)) current = sections[0].id;
        clear(nav);
        for (const sec of sections) {
            nav.append(h("button", {type: "button", class: ["itl-cfg-navbtn", sec.id === current && "is-on"], "aria-current": sec.id === current ? "page" : null,
                onClick: () => { current = sec.id; lastSection.set(dev.kind, current); render(true); }}, glyph(sec.icon, {size: 15}), sec.title));
        }
        const st = powerState(lab, dv);
        const off = !api.up();
        banner.hidden = !off;
        clear(banner);
        if (off) banner.append(glyph("power", {size: 15}), h("span", {}, `Cihaz işləmir (${st.text}) — konfiqurasiya etmək üçün əvvəl yandırın. Formalar yalnız baxış üçündür.`),
            h("button", {type: "button", class: "itl-btn is-small", onClick: () => ui.actions.togglePower(dev.id)}, dv.power.on ? "Söndür" : "Yandır"));
        const scroll = body.scrollTop;
        clear(body);
        body.classList.toggle("is-readonly", off);
        try { put(body, sections.find(sec => sec.id === current).render(api, dv)); }
        catch (err) { console.error(err); body.append(h("p", {class: "itl-empty is-err"}, "Bölmə açılmadı: " + String(err?.message || err))); }
        if (off) for (const el of body.querySelectorAll("input, button, textarea")) el.disabled = true;
        body.scrollTop = scroll;
    }

    d.on(body, "focusout", () => { if (stale) setTimeout(() => { if (stale) render(); }, 0); });
    render(true);
    return {
        refresh: () => render(false),
        focus() { (nav.querySelector(".is-on") || nav.querySelector("button"))?.focus({preventScroll: true}); },
        dispose() { d.dispose(); root.remove(); },
    };
}

export function installUi(ui) {
    ui.registerDeviceTab({
        id: "config", title: "Konfiq", order: 20,
        match: dev => NET_KINDS.has(dev.kind) || HOST_KINDS.has(dev.kind),
        render: (container, dev) => renderConfig(ui, container, dev),
    });
}
