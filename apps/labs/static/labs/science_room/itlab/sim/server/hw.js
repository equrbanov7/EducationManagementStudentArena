// SERVER — «dəmir»: CPU/RAM, disk yuvaları, BMC və BIOS ilkin dəyərləri, ISO kataloqu.
// dev.hw / dev.os strukturu CONTRACT §6.3-dədir; əlavə açarlar burada sənədləşdirilir:
//   hw.raid.spares:[slot]            — isti ehtiyat (hot spare) disklər
//   hw.raid.arrays[i].members        — {[slot]: diskId} (disk dəyişdirilməsini tanımaq üçün), .lost:[slot], .name
//   hw.bios:{vt, ht, rtcOffset, quiet}— virtualizasiya genişlənmələri, RTC sürüşməsi (saniyə)
//   hw.bmc:{dhcp, pass, sel:[{t,sev,text}], pwChanged}
//   hw.virtual:true, hw.media        — VM üçün (BMC yoxdur; ISO hw.media-da)
//   os.installed:{distro, vol, version}|null — OS hansı massivdədir (massiv itərsə OS də itir)
//   os.boot:{phase,t,key,idx,once,log}, os.ui:{…mətn-UI vəziyyəti}, os.bootId — hər yükləmədə artır
import {nextId} from "../world.js";
import {isVm, bmcPort} from "./util.js";

export const ISOS = {
    "linux-server-24": {key: "linux-server-24", title: "Linux Server 24 LTS", file: "linux-server-24.04-live-amd64.iso", sizeMB: 2610, boots: "linux"},
    "vhost-8": {key: "vhost-8", title: "vHost 8.0 Hypervisor", file: "vhost-8.0-installer-x86_64.iso", sizeMB: 612, boots: "vhost"},
    "rescue": {key: "rescue", title: "Rescue Live 24", file: "rescue-live-24.iso", sizeMB: 780, boots: "rescue"},
};

export const VM_MODEL = {
    key: "vm", kind: "vm", title: "Virtual maşın", line: "vHost VM", summary: "vHost hipervizorunda işləyən virtual maşın.",
    rack: null, watts: {idle: 0, max: 0},
    ports: [{id: "ens3", media: "rj45", speed: 10000, face: "rear", role: "vnic"}],
    caps: ["vm"],
};

const DISK_MODELS = {ssd: "NVX SSD", hdd: "HDX SAS 10K"};

export function makeDisk(world, sizeGB, type = "ssd") {
    const id = nextId(world, "dsk");
    return {id, sizeGB, type: type === "hdd" ? "hdd" : "ssd", ok: true, model: DISK_MODELS[type] || DISK_MODELS.ssd, serial: `S${String(1000 + world.seq).slice(-4)}${id.replace(/\D/g, "").padStart(3, "0")}`};
}

function freshOs() {
    return {
        state: "off", distro: "", version: "", hostname: "", users: [], packages: [], units: {}, files: {}, mounts: [], installer: null,
        installed: null, boot: null, ui: null, bootId: 0,
    };
}

const ensured = new WeakSet();

/** Cihaza hw/os alanlarını (yoxdursa) əlavə edir. Kataloq `defaults.hw` versə belə çatışmayan açarlar doldurulur. */
export function ensure(lab, dev) {
    if (!dev || (dev.kind !== "server" && dev.kind !== "vm")) return dev;
    if (dev.hw && dev.os && ensured.has(dev.hw)) return dev;
    const model = lab.model(dev) || {};
    const hw = (dev.hw = dev.hw || {});
    hw.cpu = hw.cpu || {sockets: model.cpu?.sockets || 1, cores: model.cpu?.cores || 8};
    hw.ramGB = hw.ramGB || model.ramGB || 32;
    if (!Array.isArray(hw.bays)) {
        const n = model.bays || (dev.kind === "vm" ? 0 : 4);
        const big = n > 4;
        hw.bays = Array.from({length: n}, (_, slot) => ({slot, disk: makeDisk(lab.world, big ? 1200 : 960, big ? "hdd" : "ssd")}));
    }
    hw.raid = hw.raid || {arrays: []};
    hw.raid.arrays = hw.raid.arrays || [];
    hw.raid.spares = hw.raid.spares || [];
    hw.boot = hw.boot || {order: ["cd", "disk", "pxe"], mode: "uefi"};
    if (!Array.isArray(hw.boot.order)) hw.boot.order = ["cd", "disk", "pxe"];
    hw.bios = hw.bios || {};
    hw.bios.vt = hw.bios.vt ?? false;
    hw.bios.ht = hw.bios.ht ?? true;
    hw.bios.rtcOffset = hw.bios.rtcOffset || 0;
    if (isVm(dev)) {
        hw.virtual = true;
        hw.media = hw.media ?? null;
        hw.bmc = null;
    } else {
        hw.bmc = hw.bmc || {};
        const b = hw.bmc;
        b.ip = b.ip || ""; b.mask = b.mask || 0; b.gateway = b.gateway || "";
        b.user = b.user || "admin"; b.pass = b.pass || "admin";
        b.dhcp = b.dhcp ?? false; b.media = b.media ?? null; b.sel = b.sel || []; b.pwChanged = !!b.pwChanged;
    }
    dev.os = {...freshOs(), ...(dev.os || {})};
    dev.services = dev.services || [];
    ensured.add(hw);
    return dev;
}

export const mediaOf = dev => (dev.hw.virtual ? dev.hw.media : dev.hw.bmc?.media) || null;
export function setMedia(dev, iso) {
    if (dev.hw.virtual) dev.hw.media = iso || null;
    else dev.hw.bmc.media = iso || null;
}

/** Məntiqi nüvə sayı (HT açıqdırsa ×2). */
export const logicalCpus = dev => dev.hw.cpu.sockets * dev.hw.cpu.cores * (dev.hw.bios?.ht && !dev.hw.virtual ? 2 : 1);
export const cpuName = dev => (dev.hw.virtual ? "vHost Virtual CPU @ 2.60GHz" : `Nimbus Core X${dev.hw.cpu.cores * 100 + 20} @ 2.60GHz`);
export const sysName = (lab, dev) => (dev.hw.virtual ? "vHost Virtual Platform" : `Nimbus ${lab.model(dev)?.line || (dev.model || "srv").toUpperCase()}`);

/** BMC SEL (System Event Log) qeydi. */
export function sel(lab, dev, text, sev = "info") {
    const bmc = dev.hw?.bmc;
    if (!bmc) return;
    bmc.sel.push({t: lab.world.clock, sev, text});
    if (bmc.sel.length > 80) bmc.sel.splice(0, bmc.sel.length - 80);
}

/** BMC ünvanını BMC portunun l3-ünə güzgüləyir (şəbəkə mühərriki portlardan oxuyur). */
export function syncBmcPort(dev) {
    const port = bmcPort(dev), bmc = dev.hw?.bmc;
    if (!port || !bmc) return;
    port.l3 = port.l3 || {ip: "", mask: 0, dhcp: false};
    port.l3.ip = bmc.ip || "";
    port.l3.mask = bmc.ip ? bmc.mask || 0 : 0;
    port.l3.dhcp = !!bmc.dhcp;
    if (bmc.gateway) port.l3.gateway = bmc.gateway; else delete port.l3.gateway;
}

// ── disk yuvaları (PHYS «disk çıxar/tax» UI-si də bu funksiyaları çağıra və ya bays-i birbaşa dəyişə bilər) ──
export function insertDisk(lab, dev, slot, {sizeGB = 960, type = "ssd"} = {}) {
    const bay = dev.hw.bays.find(b => b.slot === slot);
    if (!bay) return {ok: false, error: "no-bay"};
    if (bay.disk) return {ok: false, error: "bay-busy"};
    bay.disk = makeDisk(lab.world, sizeGB, type);
    sel(lab, dev, `Drive Bay ${slot}: drive inserted (${sizeGB} GB ${type.toUpperCase()})`);
    return {ok: true, disk: bay.disk};
}
export function pullDisk(lab, dev, slot) {
    const bay = dev.hw.bays.find(b => b.slot === slot);
    if (!bay || !bay.disk) return {ok: false, error: "no-disk"};
    const disk = bay.disk;
    bay.disk = null;
    sel(lab, dev, `Drive Bay ${slot}: drive removed`, "warn");
    return {ok: true, disk};
}
/** Bütün yuvaları yenidən doldurur: [{sizeGB,type}|null, …] (ssenari build() üçün). Massivlər silinir. */
export function setDisks(lab, dev, list) {
    dev.hw.bays = dev.hw.bays.map((bay, i) => ({slot: bay.slot, disk: list[i] ? makeDisk(lab.world, list[i].sizeGB || 960, list[i].type || "ssd") : null}));
    dev.hw.raid.arrays = [];
    dev.hw.raid.spares = [];
}
