// İT laboratoriyası — Wi-Fi assosiasiyası (virtual link: müştərinin `wifi` portu ↔ giriş nöqtəsinin radiosu).
// AP: cfg.ssids [{name, vlan, security:"open"|"wpa2", psk, band, enabled?}], cfg.nativeVlan (standart 1).
// Müştəri: cfg.wifi {ssid, psk} (cfg.wifiOff → adapter sönülüdür). SSID + açar uyğun gələndə və AP işləyəndə müştəri qoşulur.
// ssid.isolate → eyni SSID-dəki müştərilər bir-birini görmür (client isolation); ssid.hidden qoşulmağa mane olmur.
import {memo, powered, liveness} from "./net_snapshot.js";

export const wifiPortOf = dev => dev?.ports.find(p => p.media === "wifi") || null;

/** SSID-nin AP uplinkində teqi: VLAN göstərilməyibsə və ya AP-nin doğma VLAN-ıdırsa teqsiz (null). */
export function ssidTag(ap, ssid) {
    const vlan = Number(ssid?.vlan) || 0;
    const native = Number(ap.cfg?.nativeVlan) || 1;
    return !vlan || vlan === native ? null : vlan;
}

function ssidReady(ssid) { return !!ssid && !!ssid.name && ssid.enabled !== false; }

function apRadioUp(snap, ap) {
    const radio = wifiPortOf(ap);
    return ap.kind === "ap" && !!radio && radio.admin !== false && powered(snap, ap);
}

/**
 * Bütün assosiasiyalar: {byClient: Map<devId, {ap, ssid, tag}>, byAp: Map<apId, [{dev, ssid}]>, why: Map<devId, kod>}.
 * Kodlar: "wifi-off" (adapter sönülüdür/cihaz işləmir), "wifi-unset" (SSID seçilməyib),
 *         "wifi-no-ssid" (belə şəbəkə görünmür), "wifi-psk" (açar səhvdir).
 */
export function associations(snap) {
    return memo(snap, "wifi", () => {
        const out = {byClient: new Map(), byAp: new Map(), why: new Map()};
        const devices = Object.values(snap.world.devices).sort((a, b) => (a.id < b.id ? -1 : 1));
        const aps = devices.filter(d => apRadioUp(snap, d));
        for (const dev of devices) {
            const radio = wifiPortOf(dev);
            if (!radio || dev.kind === "ap") continue;
            const want = dev.cfg?.wifi;
            if (!liveness(snap, dev).alive || radio.admin === false || dev.cfg?.wifiOff) { out.why.set(dev.id, "wifi-off"); continue; }
            if (!want || !want.ssid) { out.why.set(dev.id, "wifi-unset"); continue; }
            let seen = false, joined = null;
            for (const ap of aps) {
                const ssid = (ap.cfg?.ssids || []).find(s => ssidReady(s) && s.name === want.ssid);
                if (!ssid) continue;
                seen = true;
                const open = !ssid.security || ssid.security === "open";
                if (open || (ssid.psk || "") === (want.psk || "")) { joined = {ap: ap.id, ssid: ssid.name, tag: ssidTag(ap, ssid), isolate: !!ssid.isolate}; break; }
            }
            if (!joined) { out.why.set(dev.id, seen ? "wifi-psk" : "wifi-no-ssid"); continue; }
            out.byClient.set(dev.id, joined);
            if (!out.byAp.has(joined.ap)) out.byAp.set(joined.ap, []);
            out.byAp.get(joined.ap).push({dev: dev.id, ssid: joined.ssid});
        }
        return out;
    });
}

/** Müştərinin Wi-Fi vəziyyəti: {up, ap?, ssid?, reason}. */
export function wifiState(snap, devId) {
    const assoc = associations(snap);
    const hit = assoc.byClient.get(devId);
    if (hit) return {up: true, ap: hit.ap, ssid: hit.ssid, reason: "ok"};
    return {up: false, reason: assoc.why.get(devId) || "wifi-off"};
}

/** AP-yə qoşulmuş müştərilər: [{dev, name, ssid, mac, ip}] */
export function wifiClients(snap, apId) {
    return (associations(snap).byAp.get(apId) || []).map(row => {
        const dev = snap.world.devices[row.dev];
        const radio = wifiPortOf(dev);
        return {dev: row.dev, name: dev.cfg?.hostname || dev.name, ssid: row.ssid, mac: radio?.mac || "", ip: radio?.l3?.ip || ""};
    });
}
