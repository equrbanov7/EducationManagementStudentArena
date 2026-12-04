// SERVER — monitorun göstərdiyi ekran modeli (saf JSON): POST, PXE, yükləyici, kernel jurnalı, «No bootable device»,
// kernel panic; setup/quraşdırıcı üçün tui görünüşləri; işləyən OS üçün {kind:"console"} (UI terminalı yerləşdirir).
//   {kind:"off", standby}                      — siqnal yoxdur
//   {kind:"text", theme, lines:[str|{text,cls}], keys:[{key,label}], progress?}
//   {kind:"tui", …}                            — bax tui.js view()
//   {kind:"console", distro, hostname}         — Linux/rescue qabığı (lab.server.shell / lab.cli)
import {view} from "./tui.js";
import {T, ENTRY_LABEL, bootVolume, machineUp} from "./boot.js";
import {BIOS, BOOTMENU} from "./setup_bios.js";
import {RAIDUTIL} from "./setup_raid.js";
import {LINUX_INSTALLER} from "./installer_linux.js";
import {VHOST_INSTALLER, DCUI, dcuiScreen} from "./vhost_setup.js";
import {LEVELS, diskRole} from "./raid.js";
import {bootLines} from "./runtime.js";
import {HV} from "./vhost.js";
import {ISOS, cpuName, sysName, logicalCpus, mediaOf} from "./hw.js";
import {gb, hasStandby, isVm} from "./util.js";

const POST_KEYS = dev => [{key: "f2", label: "F2 Setup"}, !dev.hw.virtual && {key: "f10", label: "F10 RAID Utility"}, {key: "f11", label: "F11 Boot Menu"}, {key: "f12", label: "F12 Network Boot"}].filter(Boolean);
const KEY_MSG = {f2: "Entering System Setup ...", f10: "Entering RAID Configuration Utility ...", f11: "Entering Boot Manager ...", f12: "Network boot (PXE) requested ..."};

function postLines(lab, dev) {
    const hw = dev.hw, b = dev.os.boot;
    const t = b.phase === "post" ? b.t : T.post;
    const totalMb = hw.ramGB * 1024;
    const mem = Math.min(totalMb, Math.floor((t / 2.4) * totalMb / 256) * 256);
    const out = [];
    if (hw.virtual) {
        out.push({text: "vHost Virtual BIOS v8.0", cls: "hl"}, `${hw.cpu.cores} vCPU, ${totalMb} MB RAM`, "");
        if (t > 0.6) out.push(`Memory Test: ${mem} MB ${mem >= totalMb ? "OK" : ""}`);
        if (t > 2.6) out.push(`Virtual disk: ${gb(hw.raid.arrays[0]?.sizeGB || 0)}`, `Virtual CD/DVD: ${mediaOf(dev) ? ISOS[mediaOf(dev)]?.file : "no media"}`);
    } else {
        out.push({text: "Nimbus Systems", cls: "hl"}, `${sysName(lab, dev)}    System BIOS v2.4.1 (UEFI ${hw.boot.mode === "legacy" ? "CSM/Legacy" : "2.8"})    BMC Firmware v1.18.04`, "");
        if (t > 0.4) out.push(`CPU: ${hw.cpu.sockets} x ${cpuName(dev)} (${hw.cpu.sockets * hw.cpu.cores} cores, ${logicalCpus(dev)} threads)`);
        if (t > 0.8) out.push(`Memory Test: ${mem} MB / ${totalMb} MB ${mem >= totalMb ? "— OK (ECC enabled)" : ""}`);
        if (t > 2.6) out.push(`Virtualization Extensions: ${hw.bios.vt ? "Enabled" : "Disabled"}`, "");
        if (t > 3.0) {
            out.push({text: "StorCore H740 RAID Controller  BIOS v4.20", cls: "hl"});
            for (const bay of hw.bays) out.push(`  Bay ${bay.slot}: ${bay.disk ? `${gb(bay.disk.sizeGB).padEnd(8)} ${bay.disk.type.toUpperCase()}  ${diskRole(dev, bay.slot).label}` : "— empty —"}`);
        }
        if (t > 3.6) {
            const arrays = hw.raid.arrays;
            if (!arrays.length) out.push({text: "  0 Virtual Disk(s) found — no logical drives configured", cls: "warn"});
            else for (const a of arrays) out.push({text: `  ${a.name}: ${LEVELS[a.level]?.name}  ${gb(a.sizeGB)}  ${a.state.toUpperCase()}${a.state === "rebuilding" ? ` ${Math.floor(a.progress)}%` : ""}`, cls: a.state === "optimal" ? "ok" : a.state === "failed" ? "err" : "warn"});
            out.push("  Press <F10> to run the RAID Configuration Utility", "");
        }
        if (t > 4.0 && hw.bmc) out.push(`BMC IPv4: ${hw.bmc.ip ? `${hw.bmc.ip}/${hw.bmc.mask}` : "0.0.0.0"} (${hw.bmc.dhcp ? "DHCP" : "Static"})${hw.bmc.ip ? "" : " — no address"}`);
    }
    return out;
}

function bootTrail(dev) {
    const b = dev.os.boot;
    return (b?.log || []).map(text => ({text, cls: /Failed|PXE-E/.test(text) ? "warn" : ""}));
}

function textScreen(lab, dev) {
    const os = dev.os, b = os.boot || {};
    if (os.state === "post") {
        if (b.phase === "post") {
            const lines = postLines(lab, dev);
            if (b.key) lines.push("", {text: KEY_MSG[b.key], cls: "hl"});
            return {kind: "text", theme: "post", lines, keys: POST_KEYS(dev), progress: Math.min(1, b.t / T.post)};
        }
        const lines = [...postLines(lab, dev), "", ...bootTrail(dev)];
        if (b.phase === "pxe") {
            lines.push(`>>Start PXE over IPv4 (${b.pxe.nic}, MAC ${b.pxe.mac})`, `  Station IP address: DHCP${".".repeat(Math.min(24, Math.floor(b.t * 6)))}`);
        } else if (b.phase === "loader") {
            if (b.target.type === "cd") lines.push({text: `Booting from ${ENTRY_LABEL.cd}: ${ISOS[b.target.iso]?.file}`, cls: "hl"}, "ISOLINUX/GRUB: loading /casper/vmlinuz ...");
            else lines.push({text: `Booting from ${ENTRY_LABEL.disk}: ${dev.hw.raid.arrays.find(a => a.id === b.target.array)?.name || ""}`, cls: "hl"}, "GRUB loading. Welcome to GRUB!");
        }
        return {kind: "text", theme: "post", lines, keys: []};
    }
    if (os.state === "booting") {
        const all = os.installed?.distro === "vhost"
            ? [`Loading ${HV.name} ${HV.version}`, "", "Loading /vhost/kernel.b00", "Loading /vhost/sys.v00", "Loading /vhost/net.v00", "", "Initializing memory ...", "Initializing storage stack ...", "Starting management agents ...", "Initializing network stack ..."]
            : bootLines(dev);
        const n = Math.max(2, Math.ceil((b.t / T.kernel) * all.length));
        return {kind: "text", theme: "kernel", lines: all.slice(0, n).map(text => (text.startsWith("[  OK  ]") ? {text, cls: "ok-tag"} : text)), keys: []};
    }
    if (os.state === "no-boot") {
        const vol = bootVolume(dev);
        return {kind: "text", theme: "post", lines: [
            ...bootTrail(dev), "",
            {text: "No bootable device — insert boot media and press any key", cls: "err"}, "",
            {text: `Boot order: ${dev.hw.boot.order.filter(e => e !== "none").map(e => ENTRY_LABEL[e]).join(" → ") || "(all boot options disabled)"}`, cls: "dim"},
            {text: `Hard disk: ${vol.ok ? "OS present" : vol.text}    Virtual media: ${mediaOf(dev) ? ISOS[mediaOf(dev)]?.file : "not mounted"}`, cls: "dim"},
        ], keys: [{key: "enter", label: "Enter Retry boot"}]};
    }
    if (os.state === "panic") {
        return {kind: "text", theme: "panic", lines: [
            "[ 8451.220391] sd 0:2:0:0: [sda] tag#12 FAILED Result: hostbyte=DID_BAD_TARGET driverbyte=DRIVER_OK",
            "[ 8451.220398] blk_update_request: I/O error, dev sda, sector 9765432 op 0x1:(WRITE)",
            "[ 8451.220611] EXT4-fs error (device sda3): ext4_journal_check_start:83: Detected aborted journal",
            "[ 8451.220820] EXT4-fs (sda3): Remounting filesystem read-only",
            "[ 8451.223145] Kernel panic - not syncing: Attempted to kill init! exitcode=0x00000007",
            "[ 8451.223150] CPU: 3 PID: 1 Comm: systemd Not tainted 6.8.0-45-generic",
            "[ 8451.223161] ---[ end Kernel panic - not syncing: Attempted to kill init! ]---",
            "", {text: "The boot volume disappeared (RAID virtual disk failed or was deleted). Power-cycle the server.", cls: "err"},
        ], keys: []};
    }
    return {kind: "text", theme: "post", lines: [], keys: []};
}

const SETUP_DEFS = {bios: BIOS, raid: RAIDUTIL, bootmenu: BOOTMENU, dcui: DCUI};
const INSTALLER_DEFS = {"linux-server-24": LINUX_INSTALLER, "vhost-8": VHOST_INSTALLER};

/** Aktiv mətn-UI tətbiqi (setup / quraşdırıcı / DCUI): {def, st} | null */
export function activeTui(dev) {
    const os = dev.os;
    if (os.state === "setup" && os.ui) return {def: SETUP_DEFS[os.ui.app], st: os.ui.st};
    if (os.state === "installer" && os.installer) return {def: INSTALLER_DEFS[os.installer.iso], st: os.installer.st};
    if (os.state === "running" && os.distro === "vhost" && os.ui?.app === "dcui") return {def: DCUI, st: os.ui.st};
    return null;
}

export function screen(lab, dev) {
    const os = dev.os;
    if (os.state === "off" || !machineUp(lab, dev)) return {kind: "off", standby: !isVm(dev) && hasStandby(dev), on: false};
    const tui = activeTui(dev);
    if (tui && tui.def) return view(tui.def, tui.st, {lab, dev});
    if (os.state === "running") {
        if (os.distro === "vhost" && !os.live) return dcuiScreen(lab, dev);
        return {kind: "console", distro: os.live ? "rescue" : os.distro, hostname: os.live ? "rescue" : os.hostname};
    }
    return textScreen(lab, dev);
}
