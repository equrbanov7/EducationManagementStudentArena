// İT laboratoriyası — Wi‑Fi: müştəri tərəfi (şəbəkələrin siyahısı, qoşulma) və giriş nöqtəsinin (AP) SSID idarəsi.
// Assosiasiyanı şəbəkə mühərriki hesablayır (cfg.ssids ↔ cfg.wifi); burada yalnız müqavilə açarları yazılır.
import {deviceUp} from "./world.js";
import {eng, adapters, mediaState, ensureL3, dhcpAcquire, dhcpDrop, hostRunning} from "./pc_net.js";

function hash(text) {
    let x = 2166136261;
    for (const ch of String(text)) x = Math.imul(x ^ ch.codePointAt(0), 16777619) >>> 0;
    return x;
}
/** Siqnal səviyyəsi — determinik (cihaz cütündən asılı): {bars 1–4, dbm}. */
export function signalOf(clientId, apId) {
    const dbm = -42 - (hash(clientId + "~" + apId) % 30);
    return {dbm, bars: dbm > -52 ? 4 : dbm > -61 ? 3 : dbm > -68 ? 2 : 1};
}

export const wifiPort = dev => adapters(dev).find(a => a.kind === "wifi")?.port || null;

/** Görünən şəbəkələr: işləyən AP-lərin (gizli olmayan) SSID-ləri, eyni ad üçün ən güclüsü. */
export function wifiScan(lab, devId) {
    const dev = lab.dev(devId);
    if (!dev || !wifiPort(dev) || !hostRunning(dev) || dev.cfg?.wifiOff) return [];
    const best = new Map();
    for (const ap of Object.values(lab.world.devices)) {
        if (ap.kind !== "ap" || !deviceUp(ap)) continue;
        for (const ssid of ap.cfg?.ssids || []) {
            if (!ssid?.name || ssid.hidden || ssid.enabled === false) continue;
            const sig = signalOf(dev.id, ap.id);
            const row = {ssid: ssid.name, security: ssid.security === "wpa2" ? "wpa2" : "open", band: ssid.band || "5", ap: ap.id, apName: ap.name, ...sig};
            if (!best.has(ssid.name) || best.get(ssid.name).dbm < row.dbm) best.set(ssid.name, row);
        }
    }
    const state = wifiState(lab, devId);
    return [...best.values()]
        .map(row => ({...row, connected: state.associated && state.ssid === row.ssid, saved: dev.cfg?.wifi?.ssid === row.ssid}))
        .sort((a, b) => Number(b.connected) - Number(a.connected) || b.dbm - a.dbm || a.ssid.localeCompare(b.ssid));
}

function whyNot(lab, dev) {
    const want = dev.cfg?.wifi;
    if (!want?.ssid) return {reason: "no-profile", detail: "Heç bir Wi‑Fi şəbəkəsi seçilməyib."};
    let seen = false, off = false;
    for (const ap of Object.values(lab.world.devices)) {
        if (ap.kind !== "ap") continue;
        const ssid = (ap.cfg?.ssids || []).find(s => s.name === want.ssid);
        if (!ssid) continue;
        if (!deviceUp(ap)) { off = true; continue; }
        seen = true;
        if (ssid.security === "wpa2" && ssid.psk !== want.psk) return {reason: "bad-psk", detail: "Şəbəkə açarı (parol) yanlışdır."};
    }
    if (!seen && off) return {reason: "ap-off", detail: "Bu şəbəkəni yayan giriş nöqtəsi sönülüdür (PoE qidasını yoxlayın)."};
    if (!seen) return {reason: "no-ssid", detail: `«${want.ssid}» adlı şəbəkə tapılmadı.`};
    return {reason: "wifi-down", detail: "Giriş nöqtəsi ilə əlaqə qurulmadı."};
}

/** {has, enabled, ssid, associated, ap, bars, dbm, reason, detail} */
export function wifiState(lab, devId) {
    const dev = lab.dev(devId);
    const port = dev && wifiPort(dev);
    if (!port) return {has: false, associated: false, ssid: "", reason: "no-adapter"};
    const ssid = dev.cfg?.wifi?.ssid || "";
    if (dev.cfg?.wifiOff) return {has: true, enabled: false, associated: false, ssid, reason: "radio-off", detail: "Wi‑Fi söndürülüb."};
    if (!ssid || !hostRunning(dev)) return {has: true, enabled: true, associated: false, ssid, reason: "no-profile"};
    const media = mediaState(lab, dev, port);
    if (!media.up) return {has: true, enabled: true, associated: false, ssid, ...whyNot(lab, dev)};
    let apId = "";
    for (const ap of Object.values(lab.world.devices)) {
        if (ap.kind === "ap" && deviceUp(ap) && (ap.cfg?.ssids || []).some(s => s.name === ssid)) { apId = ap.id; break; }
    }
    return {has: true, enabled: true, associated: true, ssid, ap: apId, ...signalOf(dev.id, apId), reason: "ok"};
}

/** Şəbəkəyə qoşulur: müqavilə açarı `cfg.wifi {ssid, psk}` yazılır, alınırsa DHCP ilə ünvan götürülür. */
export function wifiConnect(lab, devId, ssid, psk = "") {
    const dev = lab.dev(devId);
    const port = dev && wifiPort(dev);
    if (!port) return {ok: false, reason: "no-adapter", detail: "Bu cihazda Wi‑Fi adapteri yoxdur."};
    const name = String(ssid || "").trim();
    if (!name) return {ok: false, reason: "no-ssid", detail: "Şəbəkə adı (SSID) boşdur."};
    dev.cfg.wifi = {ssid: name, psk: String(psk ?? "")};
    delete dev.cfg.wifiOff;
    const l3 = ensureL3(lab, port);
    if (!l3.ip) l3.dhcp = true;
    lab.changed("wifi", {dev: dev.id});
    const state = wifiState(lab, devId);
    if (!state.associated) return {ok: false, reason: state.reason, detail: state.detail || "Qoşulmaq alınmadı."};
    const lease = l3.dhcp ? dhcpAcquire(lab, dev, port) : null;
    lab.log(`${dev.name}: «${name}» Wi‑Fi şəbəkəsinə qoşuldu.`, {dev: dev.id});
    return {ok: true, reason: "ok", ssid: name, ip: port.l3.ip, dhcp: lease ? lease.ok : null,
        detail: lease && !lease.ok ? "Şəbəkəyə qoşuldu, amma DHCP-dən ünvan gəlmədi." : "Qoşuldu."};
}

export function wifiDisconnect(lab, devId, {forget = true} = {}) {
    const dev = lab.dev(devId);
    const port = dev && wifiPort(dev);
    if (!port) return false;
    if (port.l3?.dhcp) dhcpDrop(lab, dev, port);
    if (forget) dev.cfg.wifi = {ssid: "", psk: ""};
    lab.changed("wifi", {dev: dev.id});
    return true;
}

export function wifiRadio(lab, devId, on) {
    const dev = lab.dev(devId);
    if (!dev || !wifiPort(dev)) return false;
    if (on) delete dev.cfg.wifiOff;
    else { dev.cfg.wifiOff = true; wifiDisconnect(lab, devId, {forget: true}); }
    lab.changed("wifi", {dev: dev.id});
    return true;
}

/** `wifi` yoxlaması: {dev, ssid?} */
export function wifiCheck(lab, check) {
    const state = wifiState(lab, check.dev);
    if (!state.has) return {ok: false, detail: "Cihazda Wi‑Fi adapteri yoxdur."};
    if (!state.associated) return {ok: false, detail: state.detail || "Cihaz Wi‑Fi şəbəkəsinə qoşulmayıb."};
    if (check.ssid && state.ssid !== check.ssid) return {ok: false, detail: `Cihaz «${state.ssid}» şəbəkəsindədir, «${check.ssid}» gözlənilir.`};
    return {ok: true, detail: `«${state.ssid}» şəbəkəsinə qoşulub.`};
}

// ── giriş nöqtəsi (AP) ──
export function validateSsid(input = {}, others = []) {
    const name = String(input.name ?? "").trim();
    const security = input.security === "wpa2" ? "wpa2" : "open";
    const psk = String(input.psk ?? "");
    const vlan = Number(input.vlan ?? 1);
    if (!name) return {ok: false, field: "name", error: "Şəbəkə adı (SSID) boş ola bilməz."};
    if (name.length > 32) return {ok: false, field: "name", error: "SSID ən çox 32 simvol ola bilər."};
    if (others.includes(name)) return {ok: false, field: "name", error: "Bu adda SSID artıq var."};
    if (security === "wpa2" && (psk.length < 8 || psk.length > 63)) return {ok: false, field: "psk", error: "WPA2 açarı 8–63 simvol olmalıdır."};
    if (!Number.isInteger(vlan) || vlan < 1 || vlan > 4094) return {ok: false, field: "vlan", error: "VLAN nömrəsi 1–4094 aralığında olmalıdır."};
    const band = ["2.4", "5", "dual"].includes(String(input.band)) ? String(input.band) : "dual";
    return {ok: true, value: {name, vlan, security, psk: security === "wpa2" ? psk : "", band, isolate: !!input.isolate, hidden: !!input.hidden}};
}

/** SSID əlavə edir və ya (index verilibsə) dəyişir. → {ok, error?, field?} */
export function apSetSsid(lab, apId, input, index = null) {
    const ap = lab.dev(apId);
    if (!ap || ap.kind !== "ap") return {ok: false, error: "Giriş nöqtəsi tapılmadı."};
    if (!Array.isArray(ap.cfg.ssids)) ap.cfg.ssids = [];
    const others = ap.cfg.ssids.filter((_, i) => i !== index).map(s => s.name);
    const res = validateSsid(input, others);
    if (!res.ok) return res;
    if (index === null && ap.cfg.ssids.length >= 8) return {ok: false, error: "Bir giriş nöqtəsində ən çox 8 SSID ola bilər."};
    if (index === null || !ap.cfg.ssids[index]) ap.cfg.ssids.push(res.value);
    else ap.cfg.ssids[index] = {...ap.cfg.ssids[index], ...res.value};
    lab.changed("wifi", {dev: ap.id});
    lab.log(`${ap.name}: SSID «${res.value.name}» ${res.value.security === "wpa2" ? "(WPA2)" : "(açıq)"} — VLAN ${res.value.vlan}.`, {dev: ap.id});
    return {ok: true, ssid: res.value};
}

export function apRemoveSsid(lab, apId, nameOrIndex) {
    const ap = lab.dev(apId);
    const list = ap?.cfg?.ssids;
    if (!Array.isArray(list)) return false;
    const i = typeof nameOrIndex === "number" ? nameOrIndex : list.findIndex(s => s.name === nameOrIndex);
    if (i < 0 || i >= list.length) return false;
    list.splice(i, 1);
    lab.changed("wifi", {dev: ap.id});
    return true;
}

export function apSetRadio(lab, apId, patch = {}) {
    const ap = lab.dev(apId);
    if (!ap || ap.kind !== "ap") return false;
    ap.cfg.radio = {ch24: "auto", ch5: "auto", power: "auto", width: "80", ...(ap.cfg.radio || {}), ...patch};
    lab.changed("wifi", {dev: ap.id});
    return true;
}

/** AP-yə qoşulmuş müştərilər: [{dev, name, mac, ip, ssid, vlan, bars, dbm}] */
export function apClients(lab, apId) {
    const ap = lab.dev(apId);
    if (!ap || !deviceUp(ap)) return [];
    const fromEngine = eng(lab, "wifiClients", apId);
    const rows = [];
    const push = (dev, ssidName) => {
        const port = wifiPort(dev);
        const ssid = (ap.cfg?.ssids || []).find(s => s.name === ssidName);
        rows.push({dev: dev.id, name: dev.cfg?.hostname || dev.name, mac: port?.mac || "", ip: port?.l3?.ip || "", ssid: ssidName, vlan: ssid?.vlan ?? 1, ...signalOf(dev.id, ap.id)});
    };
    if (Array.isArray(fromEngine)) {
        for (const item of fromEngine) {
            const dev = lab.dev(typeof item === "string" ? item : item?.dev || item?.id);
            if (dev) push(dev, (typeof item === "object" && item.ssid) || dev.cfg?.wifi?.ssid || "");
        }
        return rows;
    }
    for (const dev of Object.values(lab.world.devices)) {
        const want = dev.cfg?.wifi;
        if (!want?.ssid || !wifiPort(dev) || !hostRunning(dev) || dev.cfg?.wifiOff) continue;
        const ssid = (ap.cfg?.ssids || []).find(s => s.name === want.ssid);
        if (ssid && (ssid.security !== "wpa2" || ssid.psk === want.psk)) push(dev, ssid.name);
    }
    return rows;
}
