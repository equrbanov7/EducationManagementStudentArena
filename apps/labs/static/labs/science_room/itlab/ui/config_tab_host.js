// İT laboratoriyası — «Konfiq» tabı, son cihazlar: IP / maska / şlüz / DNS (DHCP açarı ilə) və Wi-Fi
// (giriş nöqtəsində SSID-lər, müştəridə şəbəkə seçimi). Yazılan açarlar: port.l3, cfg.gateway, cfg.dns, cfg.ssids, cfg.wifi.
import {h} from "./dom.js";
import {chips} from "./windows_dialogs.js";
import {portLed} from "./topology_draw.js";
import {reasonText} from "./trace_hops.js";
import {isIp, parseCidr, cidr, textInput, toggle, field, card, table, delBtn, addBtn} from "./config_tab_kit.js";

const DATA = new Set(["rj45", "sfp", "sfp+"]);

export function secHostIp(api, dev) {
    const {lab, ui} = api;
    const ports = dev.ports.filter(p => p.l3 && (DATA.has(p.media) || p.media === "wifi") && p.role !== "bmc" && p.role !== "pc");
    if (!ports.length) return [card("IP ayarları", "Bu cihaz şəbəkədə körpü kimi işləyir — öz IP ünvanı yoxdur.")];
    const out = ports.map(port => {
        const led = portLed(lab, dev.id, port.id);
        const l3 = port.l3;
        const renew = () => {
            let res = null;
            try { res = (lab.pc?.renew ? lab.pc.renew(dev.id, port.id) : lab.engine?.dhcpRenew?.(dev.id, port.id)) || null; } catch (err) { console.error(err); }
            if (!res) ui.toast("DHCP sorğusu göndərildi.", "");
            else if (res.ok) ui.toast(`DHCP: ${res.lease?.ip || l3.ip} ünvanı alındı.`, "ok");
            else ui.toast(`DHCP cavab vermədi: ${reasonText(res.reason) || "server tapılmadı"}.`, "warn");
            api.rerender();
        };
        return card(`${port.id}${port.media === "wifi" ? " (Wi-Fi)" : ""}`, "",
            h("div", {class: "itl-cfg-status"}, h("span", {class: `itl-led is-${led}`}), led === "off" ? (port.link || port.media === "wifi" ? "link yoxdur" : "kabel taxılmayıb") : "link var",
                port.mac ? h("span", {class: "itl-mono itl-cfg-peer"}, port.mac) : null),
            h("div", {class: "itl-cfg-add"},
                toggle(!!l3.dhcp, on => {
                    if (!on && l3.dhcp) { try { lab.engine?.dhcpRelease?.(dev.id, port.id); } catch (err) { console.error(err); } l3.ip = ""; l3.mask = 0; }
                    l3.dhcp = on;
                    if (on) { l3.ip = ""; l3.mask = 0; }
                    api.commit(on ? ["ipconfig /renew", `# Linux: dhclient ${port.id}`] : ["# statik ünvan: IP və maskanı əl ilə yazın"]);
                    if (on) renew();
                }, `${port.id}: ünvanı avtomatik al (DHCP)`, {onText: "DHCP", offText: "statik"}),
                l3.dhcp ? h("button", {type: "button", class: "itl-btn is-small", onClick: renew}, "Ünvanı yenilə") : null),
            h("div", {class: "itl-cfg-grid"},
                field("IP ünvanı / maska", textInput({value: cidr(l3.ip, l3.mask), placeholder: l3.dhcp ? "DHCP gözlənilir…" : "192.168.10.11/24", label: `${port.id} IP ünvanı`, disabled: !!l3.dhcp,
                    validate: t => (!t || parseCidr(t) ? "" : "Format: 192.168.10.11/24 və ya 192.168.10.11 255.255.255.0"),
                    onCommit: v => { const c = parseCidr(v); l3.ip = c ? c.ip : ""; l3.mask = c ? c.mask : 0; api.commit(c ? [`# Linux: ip addr add ${c.ip}/${c.mask} dev ${port.id}`] : [`# Linux: ip addr flush dev ${port.id}`]); }}),
                l3.dhcp ? "DHCP serverindən alınır" : "məs. 192.168.10.11/24 — eyni şəbəkədəki cihazların maskası eyni olmalıdır")));
    });
    out.push(card("Şlüz və DNS", "Şlüz — başqa şəbəkələrə çıxış üçün marşrutlaşdırıcının ünvanı (cihazla eyni şəbəkədə olmalıdır). DNS — adları IP-yə çevirən server.",
        h("div", {class: "itl-cfg-grid"},
            field("Standart şlüz", textInput({value: dev.cfg.gateway || "", placeholder: "192.168.10.1", label: "Standart şlüz", disabled: ports.every(p => p.l3.dhcp),
                validate: t => (!t || isIp(t) ? "" : "IP ünvanı"), onCommit: v => { api.dev.cfg.gateway = v; api.commit(v ? [`# Linux: ip route add default via ${v}`] : ["# Linux: ip route del default"]); }})),
            field("DNS serverləri", textInput({value: (dev.cfg.dns || []).join(", "), placeholder: "198.51.100.53", label: "DNS serverləri", disabled: ports.every(p => p.l3.dhcp),
                validate: t => (t.split(/[\s,]+/).filter(Boolean).every(isIp) ? "" : "Vergüllə ayrılmış IP ünvanları"),
                onCommit: v => { api.dev.cfg.dns = v.split(/[\s,]+/).filter(Boolean); api.commit(api.dev.cfg.dns.map(d => `# Linux: echo "nameserver ${d}" >> /etc/resolv.conf`)); }})))));
    return out;
}

export function secWifi(api, dev) {
    const {lab} = api;
    if (dev.kind === "ap") {
        const ssids = Array.isArray(dev.cfg.ssids) ? dev.cfg.ssids : [];
        const rows = ssids.map((sid, i) => h("tr", {}, h("td", {}, h("strong", {}, sid.name)), h("td", {}, h("span", {class: ["itl-tag", sid.security === "wpa2" ? "is-ok" : "is-warn"]}, sid.security === "wpa2" ? "WPA2" : "açıq")),
            h("td", {class: "itl-mono"}, sid.security === "wpa2" ? "•".repeat(Math.min(10, String(sid.psk || "").length)) : "—"), h("td", {class: "itl-mono"}, String(sid.vlan ?? 1)), h("td", {}, sid.band || "5 GHz"),
            h("td", {}, delBtn(`${sid.name} şəbəkəsini sil`, () => { api.dev.cfg.ssids.splice(i, 1); api.commit([]); api.rerender(); }))));
        const draft = {security: "wpa2", band: "5"};
        const nameIn = textInput({placeholder: "SSID (şəbəkə adı)", width: "12rem", mono: false, label: "SSID", onCommit: () => {}}), pskIn = textInput({placeholder: "Parol (ən azı 8 simvol)", width: "12rem", label: "Wi-Fi parolu", onCommit: () => {}}),
            vlanIn = textInput({placeholder: "VLAN", value: "1", width: "4.5rem", label: "VLAN", onCommit: () => {}});
        let clients = [];
        try { clients = lab.engine?.wifiClients?.(dev.id) || []; } catch { clients = []; }
        return [
            card("Simsiz şəbəkələr (SSID)", "Hər SSID bir VLAN-a körpülənir. Açıq şəbəkə şifrələnmir — yalnız qonaqlar üçün, ayrıca VLAN-da.",
                table(["SSID", "Qoruma", "Parol", "VLAN", "Zolaq", ""], rows, {empty: "Hələ SSID yoxdur — giriş nöqtəsi yayım etmir."}),
                h("div", {class: "itl-cfg-add"}, nameIn,
                    chips([{value: "wpa2", label: "WPA2"}, {value: "open", label: "açıq"}], draft.security, v => { draft.security = v; pskIn.disabled = v === "open"; }, {label: "Qoruma", cls: "is-small"}).el, pskIn, vlanIn,
                    chips([{value: "2.4", label: "2,4 GHz"}, {value: "5", label: "5 GHz"}], draft.band, v => { draft.band = v; }, {label: "Zolaq", cls: "is-small"}).el,
                    addBtn("SSID əlavə et", () => {
                        const name = nameIn.value.trim(), psk = pskIn.value;
                        if (!name || name.length > 32) { nameIn.setAttribute("aria-invalid", "true"); nameIn.focus(); return; }
                        if (draft.security === "wpa2" && psk.length < 8) { pskIn.setAttribute("aria-invalid", "true"); pskIn.title = "WPA2 parolu ən azı 8 simvol olmalıdır"; pskIn.focus(); return; }
                        (api.dev.cfg.ssids ||= []).push({name, vlan: Number(vlanIn.value) || 1, security: draft.security, psk: draft.security === "wpa2" ? psk : "", band: draft.band === "5" ? "5 GHz" : "2,4 GHz"});
                        api.commit([]); api.rerender();
                    }))),
            card("Qoşulmuş müştərilər", "", table(["Cihaz", "SSID", "IP"], clients.map(c => h("tr", {}, h("td", {}, lab.dev(c.dev)?.name || c.name || c.dev || ""), h("td", {}, c.ssid || ""), h("td", {class: "itl-mono"}, c.ip || "—"))), {empty: "Qoşulmuş cihaz yoxdur."})),
        ];
    }
    const wifi = dev.cfg.wifi || {ssid: "", psk: ""};
    const ensure = () => (api.dev.cfg.wifi ||= {ssid: "", psk: ""});
    const seen = [];
    for (const ap of Object.values(lab.world.devices)) {
        if (ap.kind !== "ap" || !ap.power.on || ap.power.fed === false) continue;
        for (const sid of ap.cfg?.ssids || []) seen.push({ap: ap.name, ...sid});
    }
    const led = portLed(lab, dev.id, "wifi");
    return [
        card("Wi-Fi bağlantısı", "Şəbəkə adı (SSID) və parol giriş nöqtəsindəki ilə tam eyni olmalıdır.",
            h("div", {class: "itl-cfg-status"}, h("span", {class: `itl-led is-${led}`}), led === "ok" ? `«${wifi.ssid}» şəbəkəsinə qoşulub` : wifi.ssid ? "qoşulmayıb — SSID/parolu və giriş nöqtəsini yoxlayın" : "şəbəkə seçilməyib"),
            h("div", {class: "itl-cfg-grid"},
                field("SSID", textInput({value: wifi.ssid || "", mono: false, placeholder: "Şəbəkə adı", label: "SSID", onCommit: v => { ensure().ssid = v; api.commit([]); }})),
                field("Parol", textInput({value: wifi.psk || "", placeholder: "WPA2 parolu", label: "Wi-Fi parolu", onCommit: v => { ensure().psk = v; api.commit([]); }})))),
        card("Efirdə görünən şəbəkələr", "", table(["SSID", "Qoruma", "Giriş nöqtəsi", ""], seen.map(sid => h("tr", {}, h("td", {}, h("strong", {}, sid.name)), h("td", {}, sid.security === "wpa2" ? "WPA2" : "açıq"), h("td", {}, sid.ap),
            h("td", {}, h("button", {type: "button", class: "itl-btn is-small", onClick: () => { ensure().ssid = sid.name; if (sid.security !== "wpa2") ensure().psk = ""; api.commit([]); api.rerender(); }}, "Seç")))), {empty: "Yaxınlıqda işləyən giriş nöqtəsi yoxdur."})),
    ];
}
