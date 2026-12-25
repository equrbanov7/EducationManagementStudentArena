// İT laboratoriyası — paket izinin cədvəli (hop-hop, OSI qat nişanları ilə) və nəticə zolağı.
// Həm aşağı paneldəki «Paket izi», həm də tapşırıq diaqnostikası («Niyə alınmır?») bunu işlədir.
import {h} from "./dom.js";
import {glyph} from "./icons.js";
import {nth} from "../sim/nth.js";

export const LAYER_AZ = {1: "Fiziki", 2: "Kanal", 3: "Şəbəkə", 4: "Nəqliyyat", 7: "Tətbiq"};
export const ACTION_AZ = {
    forward: "ötürdü", switch: "kommutasiya etdi", route: "marşrutlaşdırdı", nat: "ünvanı çevirdi (NAT)", deny: "qadağan etdi", drop: "atdı",
    deliver: "qəbul etdi", arp: "ARP sorğusu", relay: "relay etdi", encap: "bükdü", decap: "açdı", bridge: "körpülədi",
};
export const REASON_AZ = {
    "ok": "uğurlu", "power-off": "cihaz sönülüdür", "not-booted": "əməliyyat sistemi işləmir", "link-down": "link düşüb", "port-shutdown": "port söndürülüb (shutdown)",
    "no-ip": "IP ünvanı yoxdur", "no-gateway": "standart şlüz yoxdur", "no-route": "marşrut yoxdur", "arp-fail": "ARP cavabı yoxdur", "vlan-mismatch": "VLAN uyğun gəlmir",
    "acl-deny": "ACL qadağan edir", "fw-deny": "firewall siyasəti qadağan edir", "host-fw": "host firewall-u bağlıdır", "nat-missing": "NAT qaydası yoxdur",
    "service-down": "xidmət işləmir", "dns-fail": "DNS ad çevrilmədi", "dup-ip": "təkrarlanan IP ünvanı", "ttl": "TTL bitdi (dövrə)", "loop": "L2 dövrəsi", "wifi-down": "Wi-Fi bağlantısı yoxdur", "mtu": "MTU aşılıb",
    "wifi-isolated": "qonaq şəbəkəsində müştəri izolyasiyası", "cage-occupied": "DAC üçün SFP yuvası boş olmalıdır",
};
const BAD = new Set(["deny", "drop"]);

export function reasonText(reason) { return REASON_AZ[reason] || reason || ""; }

/** Nəticə zolağı: uğurlu/uğursuz + mühərrikin AZ izahı. */
export function resultBanner(result, {title} = {}) {
    const ok = !!result?.ok;
    const stats = typeof result?.sent === "number" ? `göndərildi ${result.sent}, qayıtdı ${result.recv ?? 0}` : "";
    const rtt = Array.isArray(result?.rtt) && result.rtt.length ? ` · ${Math.round(result.rtt.reduce((a, b) => a + b, 0) / result.rtt.length)} ms` : "";
    return h("div", {class: ["itl-result", ok ? "is-ok" : "is-err"], role: "status"},
        glyph(ok ? "check" : "cross", {size: 18}),
        h("div", {}, h("strong", {}, title || (ok ? "Paket çatdı" : `Paket çatmadı${result?.reason && result.reason !== "ok" ? " — " + reasonText(result.reason) : ""}`)),
            h("span", {}, [result?.detail, stats ? `${stats}${rtt}` : ""].filter(Boolean).join(" · "))));
}

/**
 * Hop cədvəli. opts: {active (vurğulanan sətir), onPick(i)}
 */
export function hopsTable(ui, hops, {active = -1, onPick} = {}) {
    const list = Array.isArray(hops) ? hops : [];
    if (!list.length) return h("p", {class: "itl-empty"}, "İz boşdur — paket mənbədən çıxa bilməyib.");
    const name = hop => hop.name || ui.lab.dev(hop.dev)?.name || hop.dev || "—";
    const rows = list.map((hop, i) => {
        const bad = BAD.has(hop.action);
        const tr = h("tr", {class: [i === active && "is-active", bad && "is-bad", hop.action === "deliver" && "is-good"], dataset: {hop: String(i)}, tabindex: onPick ? "0" : null,
            onClick: onPick ? () => onPick(i) : null, onKeydown: onPick ? ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onPick(i); } } : null},
        h("td", {class: "itl-hop-n"}, String(i + 1)),
        h("td", {}, h("strong", {}, name(hop))),
        h("td", {}, h("span", {class: `itl-osi is-l${hop.layer || 3}`, title: `OSI ${nth(hop.layer || 3)} qat: ${LAYER_AZ[hop.layer] || ""}`}, `L${hop.layer || 3}`)),
        h("td", {class: "itl-mono"}, [hop.inIf, hop.outIf].filter(Boolean).join(" → ") || "—"),
        h("td", {}, ACTION_AZ[hop.action] || hop.action || ""),
        h("td", {class: "itl-hop-note"}, hop.note || "", hop.vlan ? h("span", {class: "itl-tag"}, `VLAN ${hop.vlan}`) : null,
            hop.srcIp && hop.dstIp ? h("span", {class: "itl-mono itl-hop-ip"}, `${hop.srcIp} → ${hop.dstIp}`) : null));
        return tr;
    });
    return h("div", {class: "itl-tablewrap"}, h("table", {class: "itl-table itl-hops"},
        h("thead", {}, h("tr", {}, ["#", "Cihaz", "Qat", "Giriş → çıxış", "Nə etdi", "İzah"].map(t => h("th", {scope: "col"}, t)))),
        h("tbody", {}, rows)));
}
