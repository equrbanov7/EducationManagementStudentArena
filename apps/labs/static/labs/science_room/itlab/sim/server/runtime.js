// SERVER — quraşdırılmış Linux sisteminin həyat dövrü: quraşdırmanı diskə yazmaq (commit), yüklənmə (netplan + enabled
// xidmətlər), söndürmə; paket deposuna (mirror) çatımlılıq yoxlaması (apt və quraşdırıcı üçün ortaq).
import {DISTRO, BASE_PACKAGES, PACKAGES, baseFiles, netplanText, packageFiles, RESCUE_FILES} from "./osdata.js";
import {registerUnits, bootUnits, syncServices, syslog, unitName, UNITS} from "./services.js";
import {applyNetplan, clearNet} from "./netcfg.js";
import {recalc} from "./fs.js";
import {nics, ipValid, withLive, MIRROR_HOST, PROBE_HOST, URL_HTTP} from "./util.js";

const safe = fn => { try { return fn(); } catch (err) { return null; } };

/** sources.list-dəki ilk deponun host adı. */
export function mirrorHost(os) {
    const m = /^deb\s+\S+?\/\/([^/\s]+)/m.exec(os.files?.["/etc/apt/sources.list"] || "");
    return m ? m[1] : MIRROR_HOST;
}

/**
 * Paket deposuna çatmaq olurmu: (1) DNS adı həll edir, (2) TCP/80 qoşulur. Rəsmi güzgü «Provayder» buludundadır.
 * → {ok, stage:"dns"|"connect"|"ok", ip?, reason?}
 */
export function reach(lab, dev, host = MIRROR_HOST) {
    const eng = lab.engine;
    if (!eng) return {ok: false, stage: "dns", reason: "no-engine"};
    return withLive(dev, () => {
        let ip = ipValid(host) ? host : null;
        if (!ip) {
            const dns = dev.cfg.dns || [];
            if (!dns.length) return {ok: false, stage: "dns", reason: "no-dns"};
            const r = safe(() => eng.resolve?.(dev.id, host));
            if (r?.ok && r.ip) ip = r.ip;
            else if (host === MIRROR_HOST) {
                // rəsmi güzgünün adı provayder zonasında olmaya bilər: DNS işləyirsə (tanınmış ad həll olunur), güzgü oradadır
                const probe = safe(() => eng.resolve?.(dev.id, PROBE_HOST));
                if (probe?.ok && probe.ip) ip = probe.ip;
            }
            if (!ip) return {ok: false, stage: "dns", reason: r?.cause || r?.reason || "dns-fail"};
        }
        const t = safe(() => eng.tcp?.(dev.id, ip, 80, {quiet: true}));
        if (t?.ok) return {ok: true, stage: "ok", ip};
        if (safe(() => eng.ping?.(dev.id, ip, {count: 1, quiet: true}))?.ok && Object.values(lab.world.devices).some(d => d.kind === "isp")) return {ok: true, stage: "ok", ip};
        return {ok: false, stage: "connect", ip, reason: t?.reason || "no-route"};
    });
}

/** Saat sürüşməsi (saniyə): BIOS RTC + OS düzəlişi. */
export const clockSkew = dev => (dev.hw.bios.rtcOffset || 0) + (dev.os.clockAdj || 0);

/** Paketi sistemə əlavə edir (fayllar + vahidlər). Şəbəkə yoxlaması çağıranın işidir. */
export function addPackage(lab, dev, name, {start = true} = {}) {
    const os = dev.os;
    if (!PACKAGES[name] || os.packages.includes(name)) return [];
    os.packages.push(name);
    for (const [path, text] of Object.entries(packageFiles(name, dev))) if (os.files[path] === undefined) os.files[path] = text;
    return registerUnits(lab, dev, name, {start});
}

/** Guided / LVM / manual bölmə sxemi → mounts siyahısı. size — massivin tutumu (GB). */
export function planLayout(scheme, size, manual = {}) {
    const efi = {dev: "/dev/sda1", mount: "/boot/efi", fs: "vfat", sizeGB: 1};
    if (scheme === "manual") {
        const boot = Number(manual.boot) || 0, swap = Number(manual.swap) || 0, vr = Number(manual.var) || 0;
        const rootAuto = manual.root === "" || manual.root === undefined || manual.root === null;
        const root = rootAuto ? size - 1 - boot - swap - vr : Number(manual.root);
        if (!(boot >= 0.5)) return {error: "/boot must be at least 0.5 GB"};
        if (Number.isNaN(root) || Number.isNaN(swap) || Number.isNaN(vr) || swap < 0 || vr < 0) return {error: "Partition sizes must be numbers (GB)"};
        if (root < 8) return {error: `Root filesystem (/) must be at least 8 GB (got ${Math.max(0, Math.round(root * 10) / 10)} GB)`};
        if (vr > 0 && vr < 2) return {error: "/var must be at least 2 GB (or 0 to keep it on the root filesystem)"};
        const total = 1 + boot + root + swap + vr;
        if (total > size + 1e-9) return {error: `Partitions exceed the disk: requested ${Math.round(total * 10) / 10} GB, available ${size} GB`};
        const out = [efi, {dev: "/dev/sda2", mount: "/boot", fs: "ext4", sizeGB: boot}, {dev: "/dev/sda3", mount: "/", fs: "ext4", sizeGB: root}];
        let n = 4;
        if (vr > 0) out.push({dev: `/dev/sda${n++}`, mount: "/var", fs: "ext4", sizeGB: vr});
        if (swap > 0) out.push({dev: `/dev/sda${n++}`, mount: "[SWAP]", fs: "swap", sizeGB: swap});
        return {layout: out, freeGB: Math.round((size - total) * 10) / 10};
    }
    if (size < 10) return {error: `Disk is too small: ${size} GB (minimum 10 GB)`};
    if (scheme === "lvm") {
        const vg = size - 3, lv = Math.min(vg, 100);
        return {layout: [efi, {dev: "/dev/sda2", mount: "/boot", fs: "ext4", sizeGB: 2}, {dev: "/dev/mapper/vg0-root", mount: "/", fs: "ext4", sizeGB: lv, lvm: true}], freeGB: Math.round((vg - lv) * 10) / 10, vgFree: vg - lv};
    }
    return {layout: [efi, {dev: "/dev/sda2", mount: "/boot", fs: "ext4", sizeGB: 2}, {dev: "/dev/sda3", mount: "/", fs: "ext4", sizeGB: size - 3}], freeGB: 0};
}

/** Diski təmizləyir (quraşdırma başlayanda / massiv itəndə). */
export function wipeOs(dev) {
    const os = dev.os;
    Object.assign(os, {distro: "", version: "", hostname: "", users: [], packages: [], units: {}, files: {}, dirs: [], mounts: [], installed: null, big: {}, hogs: [], ufw: null, syslog: [], authlog: [], hv: null});
}

/**
 * Quraşdırmanı diskə yazır. spec = {vol, scheme, layout, vgFree?, hostname, user:{name,pass,fullName}, ssh, packages:[..],
 * net:{iface,mode,ip,prefix,gateway,dns,search}}
 */
export function installLinux(lab, dev, spec) {
    const os = dev.os;
    wipeOs(dev);
    Object.assign(os, {
        distro: DISTRO.id, version: DISTRO.version, hostname: spec.hostname,
        users: [{name: spec.user.name, sudo: true, pass: spec.user.pass, uid: 1000, gecos: spec.user.fullName || "", home: `/home/${spec.user.name}`, shell: "/bin/bash"}],
        packages: [...BASE_PACKAGES], units: {}, dirs: ["/var/www", `/home/${spec.user.name}`, "/srv"],
        mounts: spec.layout.map(m => ({...m, usedGB: 0})), big: {}, hogs: [], syslog: [], authlog: [],
        ufw: {enabled: false, rules: []}, vgFree: spec.vgFree || 0,
        installed: {distro: DISTRO.id, version: DISTRO.version, vol: spec.vol, mode: dev.hw.boot.mode},
    });
    os.files = baseFiles({hostname: spec.hostname, user: spec.user.name, fullName: spec.user.fullName, layout: spec.layout});
    os.files["/etc/netplan/01-netcfg.yaml"] = netplanText(spec.net || {mode: "none"}, nics(dev).map(p => p.id));
    for (const pkg of BASE_PACKAGES) registerUnits(lab, dev, pkg, {start: false});
    if (spec.ssh) addPackage(lab, dev, "openssh-server", {start: false});
    for (const pkg of spec.packages || []) addPackage(lab, dev, pkg, {start: false});
    recalc(os);
    dev.cfg.hostname = spec.hostname;
    lab.log(`${dev.name}: «${DISTRO.pretty}» quraşdırıldı (hostname: ${spec.hostname})`, {dev: dev.id});
}

/** Disk­dən yüklənmənin son addımı: şəbəkə, xidmətlər. */
export function bootLinux(lab, dev) {
    const os = dev.os;
    os.state = "running";
    os.live = null;
    os.boot = null;
    os.bootId = (os.bootId || 0) + 1;
    os.upSince = lab.world.clock;
    os.clockAdj = 0;
    os.ntpSynced = false;
    os.hogs = (os.hogs || []).filter(h => h.persist);
    const hn = (os.files["/etc/hostname"] || "").trim().split("\n")[0];
    if (hn) os.hostname = hn;
    dev.cfg.hostname = os.hostname;
    for (const port of nics(dev)) port.admin = true;
    syslog(lab, dev, "kernel", `Linux version ${DISTRO.kernel} (${DISTRO.pretty})`);
    const res = applyNetplan(lab, dev);
    if (!res.ok) {
        clearNet(lab, dev);
        syslog(lab, dev, "systemd-networkd", `netplan: ${res.errors[0]}`);
        syslog(lab, dev, "systemd-networkd", "Failed to start network configuration — interfaces left unconfigured.");
        lab.log(`${dev.name}: şəbəkə konfiqurasiyası tətbiq olunmadı (netplan səhvi)`, {level: "warn", dev: dev.id});
    } else for (const line of res.lines) syslog(lab, dev, "systemd-networkd", line);
    bootUnits(lab, dev);
    syslog(lab, dev, "systemd[1]", "Reached target multi-user.target - Multi-User System.");
    lab.log(`${dev.name}: ${DISTRO.pretty} yükləndi — giriş gözlənilir`, {dev: dev.id});
}

/** Rescue ISO: RAM-da işləyən kiçik mühit, root parolsuz. */
export function bootRescue(lab, dev) {
    const os = dev.os;
    os.state = "running";
    os.boot = null;
    os.bootId = (os.bootId || 0) + 1;
    os.upSince = lab.world.clock;
    os.live = {distro: "rescue", files: {...RESCUE_FILES}, dirs: [], mounted: false};
    clearNet(lab, dev);
    syncServices(lab, dev);
    lab.log(`${dev.name}: Rescue mühiti yükləndi (RAM-dan işləyir)`, {dev: dev.id});
}

/** Söndürmə/sıfırlama: xidmətlər dayanır, DHCP/DNS serverləri susur. */
export function haltOs(lab, dev) {
    const os = dev.os;
    for (const [name, u] of Object.entries(os.units || {})) {
        if (u.active) UNITS[unitName(name)]?.onStop?.(lab, dev);
        u.active = false;
    }
    os.live = null;
    syncServices(lab, dev);
}

/** Yüklənmə ekranı üçün «[  OK  ] Started …» sətirləri. */
export function bootLines(dev) {
    const os = dev.os;
    const out = [`Loading Linux ${DISTRO.kernel} ...`, "Loading initial ramdisk ...", "", `[    0.000000] Linux version ${DISTRO.kernel}`, "[    0.412881] ACPI: Core revision 20230628",
        "[    1.102344] scsi host0: StorCore RAID", `[    1.530112] sd 0:2:0:0: [sda] Attached SCSI disk`, "[    2.004410] EXT4-fs (sda3): mounted filesystem with ordered data mode", "",
        `Welcome to ${DISTRO.pretty}!`, "", "[  OK  ] Reached target local-fs.target - Local File Systems.", "[  OK  ] Started systemd-journald.service - Journal Service.",
        "[  OK  ] Started systemd-networkd.service - Network Configuration.", "[  OK  ] Reached target network.target - Network."];
    for (const [name, u] of Object.entries(os.units || {})) if (u.enabled && UNITS[name]) out.push(`[  OK  ] Started ${name}.service - ${UNITS[name].desc}.`);
    out.push("[  OK  ] Reached target multi-user.target - Multi-User System.");
    return out;
}

export {URL_HTTP};
