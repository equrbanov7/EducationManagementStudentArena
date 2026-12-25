// İT laboratoriyası — son istifadəçi hostları: kompüter / noutbuk («Workstation OS»), printer, AP-nin host tərəfi.
//   install(lab) → lab.pc (şəbəkə parametrləri API-si), sessiya növü "pc", yoxlamalar `wifi`, `http`.
// Ssenari müəllifləri üçün (build()/solve() içində):
//   lab.pc.setStatic("pc1", {ip:"192.168.10.25", mask:24, gateway:"192.168.10.1", dns:["192.168.10.5"]})
//   lab.pc.setDhcp("pc1")            lab.pc.wifiConnect("nb1", "Ofis-WiFi", "parol1234")
//   lab.run("pc1", ["ipconfig /renew", "ping 192.168.10.1"])      lab.pc.http("pc1", "intranet.lab")
import {
    PC_KINDS, adapters, adapterInfo, primaryPort, validateStatic, dhcpAcquire, dhcpDrop, mediaState, hostRunning,
    ensureL3, eng, isIp, isApipa, portOf,
} from "./pc_net.js";
import {createPcSession, consoleLinks} from "./pc_shell.js";
import {leaseIncomplete} from "./services.js";
import {fetchPage, httpCheck} from "./pc_http.js";
import * as Wifi from "./pc_wifi.js";

const DHCP_DEFAULT_KINDS = new Set(["pc", "laptop", "printer", "phone", "ap"]);
const APIPA_KINDS = new Set(["pc", "laptop", "printer"]);
const RETRY_SEC = 5;

function pickPort(dev, portId) {
    if (portId) return dev.ports.find(p => p.id === portId) || null;
    return primaryPort(dev);
}

/** Yeni host real cihaz kimi «DHCP ilə al» rejimində gəlir (ünvanı boş, statik deyil). */
function normalize(lab) {
    for (const dev of Object.values(lab.world.devices)) {
        if (!DHCP_DEFAULT_KINDS.has(dev.kind)) continue;
        for (const a of adapters(dev)) {
            if (a.port.l3 && !a.port.l3.ip && !a.port.l3.dhcp) a.port.l3.dhcp = true;
        }
        if (PC_KINDS.has(dev.kind) && dev.os && !dev.os.distro) { dev.os.distro = "Workstation OS"; dev.os.user = dev.os.user || "student"; }
    }
}

/**
 * DHCP gözləyən hostlar üçün cəhd (real cihaz bunu özü dövri edir): ünvanı olmayan / APIPA-da qalan və ya
 * kabeli yenicə taxılmış adapterlər. `force` — ünvanı olanları da yeniləyir.
 */
export function refreshHosts(lab, {force = false, only = null, retry = true} = {}) {
    let done = 0;
    for (const dev of Object.values(lab.world.devices)) {
        if (!DHCP_DEFAULT_KINDS.has(dev.kind) || (only && dev.id !== only) || !hostRunning(dev)) continue;
        const seen = (dev._ep ??= {});
        for (const a of adapters(dev)) {
            const l3 = a.port.l3;
            if (!l3?.dhcp) continue;
            const up = mediaState(lab, dev, a.port).up;
            const cameUp = up && seen[a.port.id] === false;
            seen[a.port.id] = up;
            if (!up) continue;
            if (force || cameUp || (retry && (!l3.ip || isApipa(l3.ip) || leaseIncomplete(lab, dev, a.port)))) {
                dhcpAcquire(lab, dev, a.port, {apipa: APIPA_KINDS.has(dev.kind)});
                done++;
            }
        }
    }
    return done;
}

const netCache = new WeakMap();

/** Tepsi ikonu üçün ümumi şəbəkə vəziyyəti: {state:"off"|"unplugged"|"limited"|"no-internet"|"connected", via, …} */
function netStatus(lab, devId) {
    const dev = lab.dev(devId);
    if (!dev) return {state: "off", adapters: []};
    let cache = netCache.get(lab.world);
    if (!cache || cache.rev !== lab.world.rev) netCache.set(lab.world, cache = {rev: lab.world.rev, map: new Map()});
    if (cache.map.has(devId)) return cache.map.get(devId);
    const list = adapters(dev).map(a => adapterInfo(lab, dev, a));
    const out = {state: "off", adapters: list, via: null, text: "Kompüter sönülüdür"};
    if (hostRunning(dev)) {
        const live = list.filter(i => i.up);
        const good = live.find(i => i.ip && !i.apipa);
        out.via = (good || live[0] || null)?.kind || null;
        out.active = good || live[0] || null;
        if (!live.length) Object.assign(out, {state: "unplugged", text: "Qoşulmayıb — şəbəkə kabeli taxılmayıb və ya Wi‑Fi yoxdur"});
        else if (!good) Object.assign(out, {state: "limited", text: "Şəbəkə müəyyən edilmədi — IP ünvan yoxdur"});
        else {
            const isp = Object.values(lab.world.devices).find(d => d.kind === "isp");
            const probeIp = isp ? Object.values(isp.cfg?.loopbacks || {})[0]?.ip || isp.ports.find(p => p.l3?.ip)?.l3.ip : "";
            const target = probeIp || good.gateway;
            const res = target ? eng(lab, "ping", devId, target, {count: 1, quiet: true}) : null;
            const ok = target ? !!res?.ok : true;
            if (ok) Object.assign(out, {state: "connected", internet: !!probeIp, text: probeIp ? "İnternetə çıxış var" : "Şəbəkəyə qoşulub"});
            else Object.assign(out, {state: "no-internet", text: probeIp ? "İnternet yoxdur" : "Şlüz cavab vermir", detail: res?.detail || ""});
        }
    }
    cache.map.set(devId, out);
    return out;
}

export function install(lab) {
    normalize(lab);
    lab.on("change", evt => { if (evt?.kind === "device-add" || evt?.kind === "load") normalize(lab); });

    let acc = 0;
    lab.onTick(dt => {
        acc += dt;
        // kabel yenicə taxılıbsa dərhal, qalan hallarda RETRY_SEC-dən bir
        const due = acc >= RETRY_SEC;
        if (due) acc = 0;
        refreshHosts(lab, {retry: due});
    });

    lab.sessions.register("pc", {match: dev => PC_KINDS.has(dev.kind), create: (l, dev) => createPcSession(l, dev)});

    lab.pc = {
        /** Adapterlərin vəziyyəti: [{id, kind, label, mac, up, dhcp, ip, mask, prefix, gateway, dns, ssid…}] */
        adapters(devId) {
            const dev = lab.dev(devId);
            return dev ? adapters(dev).map(a => adapterInfo(lab, dev, a)) : [];
        },
        status: devId => netStatus(lab, devId),
        validate: validateStatic,
        /** Statik ünvan. opts: {ip, mask (24 və ya "255.255.255.0"), gateway?, dns?: [ip] | "ip, ip", port?} → {ok, error?, field?} */
        setStatic(devId, opts = {}) {
            const dev = lab.dev(devId);
            const port = dev && pickPort(dev, opts.port);
            if (!port) return {ok: false, error: "Şəbəkə adapteri tapılmadı."};
            const res = validateStatic(opts);
            if (!res.ok) return res;
            const l3 = ensureL3(lab, port);
            if (l3.dhcp) eng(lab, "dhcpRelease", dev.id, port.id);
            Object.assign(l3, {ip: res.value.ip, mask: res.value.mask, dhcp: false});
            dev.cfg.gateway = res.value.gateway;
            dev.cfg.dns = res.value.dns;
            delete dev.cfg.dhcpInfo;
            lab.changed("host-ip", {dev: dev.id, port: port.id});
            lab.log(`${dev.name}: statik ünvan ${res.value.ip}/${res.value.mask}${res.value.gateway ? ", şlüz " + res.value.gateway : ""}.`, {dev: dev.id});
            return {ok: true, ...res.value};
        },
        /** DHCP rejiminə keçir və dərhal ünvan istəyir. → {ok, lease?, reason, apipa?} */
        setDhcp(devId, opts = {}) {
            const dev = lab.dev(devId);
            const port = dev && pickPort(dev, opts.port);
            if (!port) return {ok: false, reason: "no-port"};
            const l3 = ensureL3(lab, port);
            if (!l3.dhcp) { l3.ip = ""; l3.mask = 0; dev.cfg.gateway = ""; dev.cfg.dns = []; }
            l3.dhcp = true;
            if (!hostRunning(dev) || !mediaState(lab, dev, port).up) { lab.changed("host-ip", {dev: dev.id, port: port.id}); return {ok: false, reason: "link-down"}; }
            const res = dhcpAcquire(lab, dev, port, {apipa: APIPA_KINDS.has(dev.kind)});
            lab.log(res.ok ? `${dev.name}: DHCP-dən ünvan aldı — ${res.lease.ip}.` : `${dev.name}: DHCP server cavab vermədi${res.apipa ? " — avtomatik ünvan " + res.apipa : ""}.`,
                {dev: dev.id, level: res.ok ? "info" : "warn"});
            return res;
        },
        renew(devId, portId) { return lab.pc.setDhcp(devId, {port: portId}); },
        release(devId, portId) {
            const dev = lab.dev(devId);
            const port = dev && pickPort(dev, portId);
            if (!port?.l3?.dhcp) return false;
            dhcpDrop(lab, dev, port);
            return true;
        },
        /** DHCP gözləyən bütün hostlar üçün dərhal cəhd (solve() sonunda çağırmaq rahatdır). */
        refresh: opts => refreshHosts(lab, opts),

        wifiScan: devId => Wifi.wifiScan(lab, devId),
        wifiState: devId => Wifi.wifiState(lab, devId),
        wifiConnect: (devId, ssid, psk) => Wifi.wifiConnect(lab, devId, ssid, psk),
        wifiDisconnect: (devId, opts) => Wifi.wifiDisconnect(lab, devId, opts),
        wifiRadio: (devId, on) => Wifi.wifiRadio(lab, devId, on),

        /** Brauzer sorğusu (bax pc_http.js fetchPage). */
        http: (devId, url) => fetchPage(lab, devId, url),
        consoleLinks(devId) { const dev = lab.dev(devId); return dev ? consoleLinks(lab, dev) : []; },
        session: devId => lab.cli(devId),

        /** Giriş nöqtəsi: lab.pc.ap.setSsid("ap1", {name:"Ofis-WiFi", security:"wpa2", psk:"parol1234", vlan:20}) */
        ap: {
            ssids: apId => [...(lab.dev(apId)?.cfg?.ssids || [])],
            setSsid: (apId, input, index = null) => Wifi.apSetSsid(lab, apId, input, index),
            removeSsid: (apId, nameOrIndex) => Wifi.apRemoveSsid(lab, apId, nameOrIndex),
            setRadio: (apId, patch) => Wifi.apSetRadio(lab, apId, patch),
            clients: apId => Wifi.apClients(lab, apId),
        },
        /** Printer: sınaq səhifəsi çapı (şəbəkədən asılı deyil — paneldəki düymə). */
        printTest(devId, from = "panel") {
            const dev = lab.dev(devId);
            if (!dev || dev.kind !== "printer" || !hostRunning(dev)) return {ok: false, detail: "Printer sönülüdür."};
            const jobs = (dev.cfg.jobs ??= []);
            jobs.push({t: lab.world.clock, from, pages: 1, name: "Sınaq səhifəsi"});
            if (jobs.length > 20) jobs.splice(0, jobs.length - 20);
            dev.cfg.pageCount = (dev.cfg.pageCount || 1240) + 1;
            lab.changed("print", {dev: dev.id});
            lab.log(`${dev.name}: sınaq səhifəsi çap olundu.`, {dev: dev.id});
            return {ok: true};
        },
        /** Kompüterdən printerə çap (TCP 9100 / 631 çatmalıdır). → {ok, detail} */
        print(devId, target, name = "Sənəd") {
            const res = eng(lab, "tcp", devId, target, 9100);
            if (!res?.ok) return {ok: false, reason: res?.reason || "no-engine", detail: res?.detail || "Printerə qoşulmaq alınmadı."};
            const printer = Object.values(lab.world.devices).find(d => d.kind === "printer" && d.ports.some(p => p.l3?.ip === target));
            if (!printer) return {ok: false, reason: "service-down", detail: "Bu ünvanda printer yoxdur."};
            (printer.cfg.jobs ??= []).push({t: lab.world.clock, from: lab.dev(devId)?.name || devId, pages: 1, name});
            printer.cfg.pageCount = (printer.cfg.pageCount || 1240) + 1;
            lab.changed("print", {dev: printer.id});
            return {ok: true, detail: "Çap növbəsinə göndərildi."};
        },
    };

    const lastRefresh = {rev: -1};
    const settle = () => {
        if (lastRefresh.rev === lab.world.rev) return;
        refreshHosts(lab);
        lastRefresh.rev = lab.world.rev;
    };
    lab.pc.settle = settle;
    lab.checks.register("wifi", (l, check) => { settle(); return Wifi.wifiCheck(l, check); });
    lab.checks.register("http", (l, check) => { settle(); return httpCheck(l, check); });
    return lab.pc;
}

export {isIp, portOf};
