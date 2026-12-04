// SERVER — BMC (Baseboard Management Controller): zolaqdankənar (out-of-band) idarəetmə. BMC növbətçi qida ilə işləyir —
// server sönülü olsa belə ayrıca BMC portundan əlçatandır: sensorlar, qida idarəsi, virtual media (ISO), hadisə
// jurnalı (SEL), şəbəkə tənzimləmələri, standart parol xəbərdarlığı.
import {ensure, ISOS, sel, syncBmcPort, setMedia, mediaOf, sysName, cpuName, logicalCpus} from "./hw.js";
import {power as powerAction} from "./boot.js";
import {diskRole, LEVELS} from "./raid.js";
import {syncServices} from "./services.js";
import {bmcPort, hasStandby, ipValid, sameSubnet, hostIpError, maskToPrefix, withLive} from "./util.js";

const fail = (error, detail) => ({ok: false, error, detail});
const srv = (lab, devId) => { const dev = lab.dev(devId); return dev && dev.kind === "server" ? ensure(lab, dev) : null; };

function linkUp(lab, dev, port) {
    if (!port) return false;
    if (lab.engine?.linkState && port.link) { try { return !!lab.engine.linkState(port.link)?.up; } catch (err) { return !!port.link; } }
    return !!port.link;
}

/** BMC veb-interfeysinə çatmaq olurmu. */
export function reach(lab, dev) {
    const b = dev.hw.bmc, port = bmcPort(dev);
    if (!hasStandby(dev)) return fail("no-power", "Serverə qida gəlmir — BMC də sönülüdür. PSU kabellərini və PDU-nu yoxlayın.");
    if (!port) return fail("no-port", "Bu modeldə BMC portu yoxdur.");
    if (!linkUp(lab, dev, port)) return fail("no-link", "BMC portuna kabel qoşulmayıb (və ya link qalxmır). BMC ayrıca idarəetmə portundan işləyir.");
    if (!b.ip) return fail("no-ip", b.dhcp ? "BMC DHCP ilə ünvan gözləyir, amma idarəetmə şəbəkəsində DHCP server cavab vermir. BIOS → BMC bölməsində statik IP verin." : "BMC-yə IP ünvanı verilməyib. BIOS → BMC bölməsində tənzimləyin.");
    return {ok: true, ip: b.ip};
}

/** DHCP rejimində BMC vaxtaşırı ünvan almağa çalışır. → dəyişdimi */
export function tick(lab, dev, dt) {
    const b = dev.hw?.bmc, port = bmcPort(dev);
    if (!b || !port || !b.dhcp || b.ip || !hasStandby(dev) || !port.link) return false;
    b._wait = (b._wait || 0) + dt;
    if (b._wait < 4) return false;
    b._wait = 0;
    const eng = lab.engine;
    if (!eng?.dhcpRenew) return false;
    const saved = {gateway: dev.cfg.gateway, dns: dev.cfg.dns};
    let res = null;
    try { res = withLive(dev, () => eng.dhcpRenew(dev.id, port.id, {quiet: true})); } catch (err) { res = null; }
    dev.cfg.gateway = saved.gateway; dev.cfg.dns = saved.dns;
    if (!res?.ok || !res.lease?.ip) return false;
    b.ip = res.lease.ip; b.mask = maskToPrefix(res.lease.mask) ?? 24; b.gateway = res.lease.gateway || "";
    syncBmcPort(dev);
    sel(lab, dev, `BMC: DHCP lease acquired ${b.ip}/${b.mask}`);
    return true;
}

function inletC(lab, dev) {
    try { const t = lab.physical?.thermal?.(dev.place?.rack); if (t && typeof t.inletC === "number") return t.inletC; } catch (err) { /* PHYS yoxdur */ }
    return 22;
}

export function sensors(lab, dev) {
    const on = dev.power.on && dev.power.fed !== false && dev.os.state !== "off";
    const inlet = inletC(lab, dev);
    const fanFail = (dev.faults || []).some(f => f.type === "fan-fail");
    const busy = dev.os.state === "installer" || dev.hw.raid.arrays.some(a => a.state === "rebuilding") ? 9 : 0;
    const cpu = on ? inlet + 19 + busy + (fanFail ? 21 : 0) : inlet + 2;
    const st = (v, warn, crit) => (v >= crit ? "crit" : v >= warn ? "warn" : "ok");
    const out = [
        {id: "inlet", name: "Inlet Temp", value: Math.round(inlet), unit: "°C", status: st(inlet, 30, 38)},
        {id: "cpu", name: "CPU1 Temp", value: Math.round(cpu), unit: "°C", status: st(cpu, 75, 90)},
        {id: "exhaust", name: "Exhaust Temp", value: Math.round(on ? inlet + 12 + busy / 2 : inlet + 1), unit: "°C", status: st(on ? inlet + 12 : inlet, 55, 70)},
    ];
    for (let i = 1; i <= 4; i++) {
        const dead = fanFail && i === 2;
        out.push({id: `fan${i}`, name: `Fan ${i}`, value: on && !dead ? 5400 + i * 120 + busy * 110 + (fanFail ? 2600 : 0) : 0, unit: "RPM", status: dead && on ? "crit" : "ok"});
    }
    const psuIds = Object.keys(dev.power.psus || {});
    let good = 0;
    psuIds.forEach((id, i) => {
        const psu = dev.power.psus[id], port = dev.ports.find(p => p.id === id);
        const acOk = dev.power.fed !== false && (!!port?.link || !lab.physical);     // PHYS yoxdursa (testlər) kabel tələb olunmur
        const status = !psu.ok ? "crit" : acOk ? "ok" : "warn";
        if (status === "ok") good++;
        out.push({id: `psu${i + 1}`, name: `PSU ${i + 1}`, value: !psu.ok ? "Failed" : acOk ? "Presence detected, AC OK" : "AC lost", unit: "", status, psu: id});
    });
    const model = lab.model(dev);
    const watts = on ? Math.round((model?.watts?.idle || 120) + ((model?.watts?.max || 400) - (model?.watts?.idle || 120)) * (0.2 + busy / 30)) : hasStandby(dev) ? 12 : 0;
    out.push({id: "power", name: "System Power", value: watts, unit: "W", status: "ok"});
    out.push({id: "redundancy", name: "PSU Redundancy", value: psuIds.length < 2 ? "Not redundant (single PSU)" : good >= 2 ? "Fully redundant" : "Redundancy lost", unit: "", status: psuIds.length >= 2 && good < 2 ? "warn" : "ok"});
    return out;
}

export function health(lab, dev) {
    const s = sensors(lab, dev);
    const arrays = dev.hw.raid.arrays;
    const issues = [];
    for (const x of s) if (x.status !== "ok") issues.push({sev: x.status, text: `${x.name}: ${x.value}${x.unit ? " " + x.unit : ""}`});
    for (const a of arrays) if (a.state !== "optimal") issues.push({sev: a.state === "rebuilding" ? "warn" : "crit", text: `${a.name}: ${a.state}${a.state === "rebuilding" ? ` ${Math.floor(a.progress)}%` : ""}`});
    for (const b of dev.hw.bays) if (b.disk && !b.disk.ok) issues.push({sev: "crit", text: `Drive Bay ${b.slot}: failed`});
    const level = issues.some(i => i.sev === "crit") ? "crit" : issues.length ? "warn" : "ok";
    return {level, issues};
}

export const bmc = {
    isos: () => Object.values(ISOS).map(i => ({...i})),
    reach: (lab, devId) => { const dev = srv(lab, devId); return dev ? reach(lab, dev) : fail("no-device", "Server tapılmadı."); },
    /** BMC veb-interfeysinin göstərdiyi hər şey (panel modeli). */
    info(lab, devId) {
        const dev = srv(lab, devId);
        if (!dev) return null;
        const b = dev.hw.bmc, port = bmcPort(dev), hw = dev.hw;
        return {
            reach: reach(lab, dev), ip: b.ip, mask: b.mask, gateway: b.gateway, dhcp: b.dhcp, mac: port?.mac || "", user: b.user, defaultCreds: !b.pwChanged,
            firmware: "1.18.04", model: sysName(lab, dev), serial: `NX${String(dev.id).replace(/\W/g, "").toUpperCase().padStart(6, "0")}`, hostname: dev.os.hostname || "",
            power: {on: dev.power.on && dev.os.state !== "off", state: dev.os.state, button: dev.power.on},
            os: dev.os.state === "running" ? (dev.os.live ? "Rescue Live" : dev.os.distro === "vhost" ? `vHost ${dev.os.version}` : `Linux Server ${dev.os.version}`) : "",
            cpu: `${hw.cpu.sockets} x ${cpuName(dev)} (${logicalCpus(dev)} threads)`, ramGB: hw.ramGB, vt: hw.bios.vt,
            health: health(lab, dev), sensors: sensors(lab, dev), media: mediaOf(dev), bootOnce: b.bootOnce || null, bootOrder: [...hw.boot.order],
            disks: hw.bays.map(bay => ({slot: bay.slot, disk: bay.disk ? {...bay.disk} : null, role: diskRole(dev, bay.slot)})),
            arrays: hw.raid.arrays.map(a => ({id: a.id, name: a.name, level: LEVELS[a.level]?.name || String(a.level), sizeGB: a.sizeGB, state: a.state, progress: a.progress, disks: [...a.disks]})),
            sel: [...b.sel].reverse(),
        };
    },
    login(lab, devId, user, pass) { const dev = srv(lab, devId); return !!dev && user === dev.hw.bmc.user && pass === dev.hw.bmc.pass; },
    power(lab, devId, action) {
        const dev = srv(lab, devId);
        if (!dev) return fail("no-device", "Server tapılmadı.");
        if (!hasStandby(dev)) return fail("no-power", "Növbətçi qida yoxdur.");
        return powerAction(lab, devId, action);
    },
    mount(lab, devId, iso) {
        const dev = srv(lab, devId) || (lab.dev(devId)?.kind === "vm" ? ensure(lab, lab.dev(devId)) : null);
        if (!dev) return fail("no-device", "Server tapılmadı.");
        if (!ISOS[iso]) return fail("bad-iso", "Belə ISO obrazı yoxdur.");
        setMedia(dev, iso);
        sel(lab, dev, `Virtual Media: image ${ISOS[iso].file} mounted (CD/DVD)`);
        lab.log(`${dev.name}: virtual media qoşuldu — ${ISOS[iso].title}`, {dev: dev.id});
        lab.changed("server", {dev: dev.id});
        return {ok: true};
    },
    eject(lab, devId) {
        const dev = srv(lab, devId) || (lab.dev(devId)?.kind === "vm" ? ensure(lab, lab.dev(devId)) : null);
        if (!dev) return fail("no-device", "Server tapılmadı.");
        if (mediaOf(dev)) { sel(lab, dev, "Virtual Media: image ejected"); lab.log(`${dev.name}: virtual media çıxarıldı`, {dev: dev.id}); }
        setMedia(dev, null);
        lab.changed("server", {dev: dev.id});
        return {ok: true};
    },
    /** Növbəti yüklənmə üçün birdəfəlik qurğu: "cd" | "disk" | "pxe" | "bios" | null */
    bootOnce(lab, devId, target) {
        const dev = srv(lab, devId);
        if (!dev) return fail("no-device", "Server tapılmadı.");
        if (target && !["cd", "disk", "pxe", "bios"].includes(target)) return fail("bad-target", "Naməlum yüklənmə qurğusu.");
        dev.hw.bmc.bootOnce = target || null;
        sel(lab, dev, `Boot: one-time boot override set to ${target || "none"}`);
        lab.changed("server", {dev: dev.id});
        return {ok: true};
    },
    setNetwork(lab, devId, {dhcp, ip, mask, gateway} = {}) {
        const dev = srv(lab, devId);
        if (!dev) return fail("no-device", "Server tapılmadı.");
        const b = dev.hw.bmc;
        if (dhcp) { b.dhcp = true; b.ip = ""; b.mask = 0; b.gateway = ""; b._wait = 4; }
        else {
            const prefix = maskToPrefix(mask);
            if (!ipValid(ip)) return fail("bad-ip", "IP ünvanı düzgün deyil.");
            if (prefix === null || prefix < 1 || prefix > 30) return fail("bad-mask", "Alt şəbəkə maskası düzgün deyil.");
            if (hostIpError(ip, prefix)) return fail("bad-ip", "Bu ünvan host üçün yararsızdır (şəbəkə və ya broadcast ünvanı).");
            if (gateway && (!ipValid(gateway) || !sameSubnet(gateway, ip, prefix))) return fail("bad-gateway", "Şlüz BMC ilə eyni alt şəbəkədə olmalıdır.");
            b.dhcp = false; b.ip = ip; b.mask = prefix; b.gateway = gateway || "";
        }
        syncBmcPort(dev);
        syncServices(lab, dev);
        sel(lab, dev, `BMC: LAN configuration changed (${b.dhcp ? "DHCP" : `static ${b.ip}/${b.mask}`})`);
        lab.changed("server", {dev: dev.id});
        return {ok: true};
    },
    setPassword(lab, devId, pass) {
        const dev = srv(lab, devId);
        if (!dev) return fail("no-device", "Server tapılmadı.");
        if (String(pass || "").length < 8) return fail("weak", "Parol ən azı 8 simvol olmalıdır.");
        if (pass === "admin" || pass === dev.hw.bmc.user) return fail("weak", "Parol standart dəyərlə eyni ola bilməz.");
        dev.hw.bmc.pass = pass; dev.hw.bmc.pwChanged = true;
        sel(lab, dev, `BMC: password changed for user '${dev.hw.bmc.user}'`);
        lab.changed("server", {dev: dev.id});
        return {ok: true};
    },
    clearSel(lab, devId) {
        const dev = srv(lab, devId);
        if (!dev) return fail("no-device", "Server tapılmadı.");
        dev.hw.bmc.sel = [];
        sel(lab, dev, "SEL: event log cleared");
        lab.changed("server", {dev: dev.id});
        return {ok: true};
    },
};
