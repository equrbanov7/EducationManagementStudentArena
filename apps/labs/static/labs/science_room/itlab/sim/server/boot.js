// SERVER — qida və yüklənmə avtomatı: off → post → (setup | pxe | loader) → installer | booting → running | no-boot.
// Vaxt `advance(lab, dev, dt)` ilə irəliləyir (lab.tick və ya fastForward). Hər şey sinxron və determinikdir.
import {deviceUp} from "../world.js";
import {ensure, mediaOf, ISOS, sel} from "./hw.js";
import * as R from "./raid.js";
import {isVm, nics, withLive} from "./util.js";

/** Mərhələ müddətləri (sim saniyə). Dərs üçün qısaldılıb, amma ekranlar oxunacaq qədər qalır. */
export const T = {post: 5, pxe: 4, loader: 2, kernel: 5};

/** index.js tərəfindən doldurulur (dövri importdan qaçmaq üçün): launchIso, bootOs, halt, volumeLost, installerTick, hostOf */
export const hooks = {};

export const ENTRY_LABEL = {disk: "Hard Disk (RAID Virtual Disk)", cd: "Virtual CD/DVD (BMC Virtual Media)", pxe: "Network (PXE IPv4)", none: "Disabled"};

/** VM üçün «qida»: hipervizor hostu işləyirsə və VM işə salınıbsa. */
export function machineUp(lab, dev) {
    if (!isVm(dev)) return deviceUp(dev);
    const host = lab.dev(dev.place?.host);
    return !!host && dev.power.on && deviceUp(host) && host.os?.state === "running" && host.os?.distro === "vhost";
}

export function startPost(lab, dev) {
    const os = dev.os;
    os.state = "post";
    os.boot = {phase: "post", t: 0, key: null, idx: 0, once: null, log: [], target: null};
    const once = dev.hw.bmc?.bootOnce;                 // BMC-dən verilmiş birdəfəlik yüklənmə qurğusu
    if (once) { if (once === "bios") os.boot.key = "f2"; else os.boot.once = once; dev.hw.bmc.bootOnce = null; }
    os.ui = null;
    os.installer = null;
}

export function halt(lab, dev) {
    const os = dev.os;
    const was = os.state;
    os.state = "off";
    os.boot = null; os.ui = null; os.installer = null;
    os.bootId = (os.bootId || 0) + 1;
    hooks.halt?.(lab, dev, was);
}

export function power(lab, devId, action) {
    const dev = ensure(lab, lab.dev(devId));
    if (!dev || !dev.os) return {ok: false, error: "no-device"};
    if (action === "on") {
        if (dev.os.state !== "off" && dev.power.on) return {ok: true, already: true};
        dev.power.on = true;
        if (!machineUp(lab, dev)) { lab.changed("server", {dev: dev.id}); return {ok: false, error: "no-power", detail: "Serverə qida gəlmir — PSU kabellərini və PDU-nu yoxlayın."}; }
        sel(lab, dev, "Power: system powered on (power button / BMC)");
        startPost(lab, dev);
    } else if (action === "off") {
        if (dev.os.state !== "off") { halt(lab, dev); sel(lab, dev, "Power: system powered off"); }
        dev.power.on = false;
    } else if (action === "reset" || action === "cycle") {
        if (!machineUp(lab, dev)) return {ok: false, error: "power-off", detail: "Server sönülüdür."};
        halt(lab, dev);
        sel(lab, dev, "Power: system reset (warm reboot)");
        startPost(lab, dev);
    } else return {ok: false, error: "bad-action"};
    lab.changed("server", {dev: dev.id});
    return {ok: true};
}

/** Disk­dən yüklənmək mümkündürmü. */
export function bootVolume(dev) {
    const arrays = dev.hw.raid.arrays;
    if (!arrays.length) return {ok: false, text: "No virtual disk configured (RAID controller reports 0 logical drives)"};
    const inst = dev.os.installed;
    if (!inst) return {ok: false, text: `No operating system found on ${arrays[0].name}`};
    const arr = arrays.find(a => a.id === inst.vol);
    if (!arr || arr.state === "failed") return {ok: false, text: "Boot volume is offline or missing"};
    return {ok: true, array: arr};
}

function pxeProbe(lab, dev) {
    const nic = nics(dev)[0];
    const out = {mac: (nic?.mac || "02:00:00:00:00:00").replace(/:/g, "-"), nic: nic?.id || "NIC1", offer: false, link: !!nic?.link};
    const eng = lab.engine;
    if (!nic || !nic.link || !eng?.dhcpRenew) return out;
    try {
        const saved = {...nic.l3};
        const res = withLive(dev, () => eng.dhcpRenew(dev.id, nic.id, {quiet: true}));
        if (res?.ok) { out.offer = true; out.ip = res.lease?.ip || ""; }
        try { eng.dhcpRelease?.(dev.id, nic.id); } catch (err) { /* ignore */ }
        Object.assign(nic.l3, saved);
    } catch (err) { /* mühərrik hazır deyil — təklif yoxdur */ }
    return out;
}

/** Yüklənmə sırasında növbəti qurğunu sınayır. */
export function tryNext(lab, dev) {
    const os = dev.os, b = os.boot;
    const order = b.once ? [b.once] : dev.hw.boot.order.filter(e => e !== "none");
    while (b.idx < order.length) {
        const entry = order[b.idx++];
        if (entry === "cd") {
            const iso = mediaOf(dev);
            if (!iso || !ISOS[iso]) { b.log.push("Boot Failed: Virtual CD/DVD — No media present"); continue; }
            b.phase = "loader"; b.t = 0; b.target = {type: "cd", iso};
            return;
        }
        if (entry === "disk") {
            const vol = bootVolume(dev);
            if (!vol.ok) { b.log.push(`Boot Failed: Hard Disk — ${vol.text}`); continue; }
            b.phase = "loader"; b.t = 0; b.target = {type: "disk", array: vol.array.id};
            return;
        }
        if (entry === "pxe") {
            b.phase = "pxe"; b.t = 0; b.pxe = pxeProbe(lab, dev);
            return;
        }
    }
    os.state = "no-boot";
    b.phase = "none";
    lab.log(`${dev.name}: yüklənə bilən qurğu tapılmadı (No bootable device)`, {level: "warn", dev: dev.id});
}

/** POST zamanı düymə (F2/F10/F11/F12) — POST bitəndə icra olunur. */
export function postKey(dev, key) {
    const b = dev.os.boot;
    if (!b || b.phase !== "post") return false;
    if (!["f2", "f10", "f11", "f12", "del"].includes(key)) return false;
    if (key === "f10" && dev.hw.virtual) return false;
    b.key = key === "del" ? "f2" : key;
    return true;
}

function volumeLoss(lab, dev, failed) {
    const os = dev.os;
    hooks.volumeLost?.(lab, dev, failed);
    if (os.installed && failed.includes(os.installed.vol)) {
        os.installed = null;
        if (os.state === "running" || os.state === "booting") {
            os.state = "panic";
            os.bootId = (os.bootId || 0) + 1;
            hooks.halt?.(lab, dev, "running");
            os.state = "panic";
            lab.log(`${dev.name}: sistem diski itdi — kernel panic`, {level: "err", dev: dev.id});
        }
    }
}
export {volumeLoss};

/** Bir cihazı dt saniyə irəli aparır. → görünən dəyişiklik oldumu */
export function advance(lab, dev, dt) {
    ensure(lab, dev);
    const os = dev.os;
    let changed = false;
    const up = machineUp(lab, dev);
    if (!up && os.state !== "off") { halt(lab, dev); changed = true; }
    else if (up && os.state === "off") { startPost(lab, dev); changed = true; }

    const rec = R.reconcile(lab, dev);
    if (rec.changed) changed = true;
    if (rec.failed.length) volumeLoss(lab, dev, rec.failed);
    if (dev.power.fed !== false || isVm(dev)) { if (R.advance(lab, dev, dt)) changed = true; }

    const b = os.boot;
    if (os.state === "post" && b) {
        b.t += dt; changed = true;
        if (b.phase === "post" && b.t >= T.post) {
            if (b.key === "f2") { os.state = "setup"; hooks.openSetup?.(lab, dev, "bios"); }
            else if (b.key === "f10") { os.state = "setup"; hooks.openSetup?.(lab, dev, "raid"); }
            else if (b.key === "f11") { os.state = "setup"; hooks.openSetup?.(lab, dev, "bootmenu"); }
            else { if (b.key === "f12") b.once = "pxe"; tryNext(lab, dev); }
        } else if (b.phase === "pxe" && b.t >= T.pxe) {
            b.log.push(`>>Start PXE over IPv4 (${b.pxe.nic}, MAC ${b.pxe.mac})`);
            b.log.push(!b.pxe.link ? "  PXE-E61: Media test failure, check cable" : b.pxe.offer ? `  Station IP ${b.pxe.ip} — PXE-E53: No boot filename received` : "  PXE-E18: Server response timeout (no DHCP offers received)");
            tryNext(lab, dev);
        } else if (b.phase === "loader" && b.t >= T.loader) {
            if (b.target.type === "cd") hooks.launchIso?.(lab, dev, b.target.iso);
            else { os.state = "booting"; b.phase = "kernel"; b.t = 0; }
        }
    } else if (os.state === "booting" && b) {
        b.t += dt; changed = true;
        if (b.t >= T.kernel) {
            if (!bootVolume(dev).ok) { os.state = "no-boot"; b.phase = "none"; }
            else hooks.bootOs?.(lab, dev);
        }
    } else if (os.state === "installer") {
        if (hooks.installerTick?.(lab, dev, dt)) changed = true;
    }
    return changed;
}

/** Sabit vəziyyətə çatana qədər gözləməli proses varmı (fastForward üçün). */
export function busy(dev) {
    const os = dev.os;
    if (!os) return false;
    if (os.state === "post" || os.state === "booting") return true;
    if (os.state === "installer" && os.installer?.running) return true;
    return dev.hw.raid.arrays.some(a => a.state === "rebuilding");
}
