// SERVER — BIOS/UEFI quraşdırma ekranı (F2) və birdəfəlik yüklənmə menyusu (F11). Mətn-UI: tui.js.
// Dəyişikliklər qaralamada (st.values) saxlanır və yalnız «Save Changes and Exit» ilə tətbiq olunur — real BIOS kimi.
import {openDialog, newState} from "./tui.js";
import {sel, syncBmcPort, logicalCpus, cpuName, sysName, mediaOf, ISOS} from "./hw.js";
import {nowMs, fmtDate, EPOCH0, ipValid, maskToPrefix, prefixToMask, sameSubnet, hostIpError} from "./util.js";
import {startPost, tryNext, ENTRY_LABEL} from "./boot.js";

const ONOFF = [{v: true, label: "Enabled"}, {v: false, label: "Disabled"}];
const BOOT_OPTS = ["disk", "cd", "pxe", "none"].map(v => ({v, label: ENTRY_LABEL[v]}));

export function biosDraft(lab, dev) {
    const hw = dev.hw, bmc = hw.bmc;
    const order = [...hw.boot.order];
    while (order.length < 3) order.push("none");
    return {
        vt: !!hw.bios.vt, ht: !!hw.bios.ht, mode: hw.boot.mode || "uefi", boot0: order[0], boot1: order[1], boot2: order[2],
        date: fmtDate(nowMs(lab, dev), "bios"),
        bmcDhcp: bmc ? !!bmc.dhcp : true, bmcIp: bmc?.ip || "", bmcMask: bmc?.mask ? prefixToMask(bmc.mask) : "", bmcGw: bmc?.gateway || "",
    };
}

export function openBios(lab, dev) {
    const st = newState(BIOS, "main");
    st.values = biosDraft(lab, dev);
    dev.os.ui = {app: "bios", st};
}

/** Qaralamanı yoxlayıb tətbiq edir. → null | səhv mətni. (Başsız `bios.set` də bunu işlədir.) */
export function applyBios(lab, dev, v) {
    const hw = dev.hw;
    const order = [v.boot0, v.boot1, v.boot2].filter(Boolean);
    const bmcSet = !!(v.bmcIp || v.bmcMask || v.bmcGw);          // statik, amma boş = «tənzimlənməyib» (0.0.0.0)
    if (hw.bmc && !v.bmcDhcp && bmcSet) {
        const prefix = maskToPrefix(v.bmcMask);
        if (!ipValid(v.bmcIp)) return "BMC IP Address is not a valid IPv4 address";
        if (prefix === null || prefix < 1 || prefix > 30) return "BMC Subnet Mask is invalid";
        const err = hostIpError(v.bmcIp, prefix);
        if (err) return `BMC IP Address ${err}`;
        if (v.bmcGw && (!ipValid(v.bmcGw) || !sameSubnet(v.bmcGw, v.bmcIp, prefix))) return "BMC Gateway must be an address in the BMC subnet";
    }
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v.date || "").trim());
    if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31 || +m[3] < 2000 || +m[3] > 2099) return "System Date must be MM/DD/YYYY";
    hw.bios.vt = !!v.vt;
    hw.bios.ht = !!v.ht;
    hw.boot.mode = v.mode === "legacy" ? "legacy" : "uefi";
    hw.boot.order = order;
    // tarix: günün vaxtı saxlanır, yalnız gün dəyişir
    const cur = nowMs(lab, dev);
    if (fmtDate(cur, "bios") !== `${String(+m[1]).padStart(2, "0")}/${String(+m[2]).padStart(2, "0")}/${m[3]}`) {
        const dayMs = cur - Date.UTC(new Date(cur).getUTCFullYear(), new Date(cur).getUTCMonth(), new Date(cur).getUTCDate());
        const want = Date.UTC(+m[3], +m[1] - 1, +m[2]) + dayMs;
        hw.bios.rtcOffset = Math.round((want - EPOCH0) / 1000 - lab.world.clock);
        if (dev.os) dev.os.clockAdj = 0;
    }
    if (hw.bmc) {
        const b = hw.bmc;
        const was = `${b.dhcp}|${b.ip}|${b.mask}|${b.gateway}`;
        b.dhcp = !!v.bmcDhcp;
        if (!b.dhcp) { b.ip = bmcSet ? v.bmcIp : ""; b.mask = bmcSet ? maskToPrefix(v.bmcMask) : 0; b.gateway = bmcSet ? v.bmcGw || "" : ""; }
        else if (!was.startsWith("true")) { b.ip = ""; b.mask = 0; b.gateway = ""; }
        if (was !== `${b.dhcp}|${b.ip}|${b.mask}|${b.gateway}`) sel(lab, dev, `BMC: LAN configuration changed from BIOS setup (${b.dhcp ? "DHCP" : `static ${b.ip}/${b.mask}`})`);
        syncBmcPort(dev);
    }
    return null;
}

function saveAndExit(ctx, st) {
    const err = applyBios(ctx.lab, ctx.dev, st.values);
    if (err) { openDialog(st, "err", "Invalid Configuration", [err, "Correct the value before saving."]); return; }
    sel(ctx.lab, ctx.dev, "BIOS: configuration saved, system restarting");
    ctx.lab.log(`${ctx.dev.name}: BIOS tənzimləmələri yadda saxlandı, server yenidən başlayır`, {dev: ctx.dev.id});
    startPost(ctx.lab, ctx.dev);
}

export const BIOS = {
    theme: "bios", nav: "tabs",
    title: ctx => `${ctx.dev.hw.virtual ? "vHost Virtual" : "Nimbus"} Setup Utility — System BIOS v2.4.1`,
    order: ["main", "advanced", "boot", "bmc", "exit"],
    pages: {
        main: {
            title: "Main", help: "System overview. Use ←/→ to switch menus.",
            widgets: (ctx, st) => {
                const {lab, dev} = ctx, hw = dev.hw;
                return [
                    {t: "table", rows: [
                        ["System Model", sysName(lab, dev)],
                        ["BIOS Version", "2.4.1 (UEFI 2.8)"],
                        ["Serial Number", `NX${String(dev.id).replace(/\W/g, "").toUpperCase().padStart(6, "0")}`],
                        ["Processor", `${hw.cpu.sockets} x ${cpuName(dev)}`],
                        ["Cores / Threads", `${hw.cpu.sockets * hw.cpu.cores} / ${logicalCpus({hw: {...hw, bios: {ht: st.values.ht}}})}`],
                        ["Total Memory", `${hw.ramGB * 1024} MB (${hw.ramGB} GB ECC)`],
                        ["System Time", fmtDate(nowMs(lab, dev), "time")],
                    ]},
                    {t: "sep"},
                    {t: "text", id: "date", label: "System Date (MM/DD/YYYY)", value: st.values.date, max: 10, hint: "Real-time clock date. A wrong date breaks package signatures and TLS certificates."},
                ];
            },
        },
        advanced: {
            title: "Advanced", help: "Processor features.",
            widgets: (ctx, st) => [
                {t: "choice", id: "vt", label: "Virtualization Extensions (VT)", options: ONOFF, value: st.values.vt, hint: "Hardware-assisted virtualization. REQUIRED to run a hypervisor (vHost) and 64-bit virtual machines."},
                !ctx.dev.hw.virtual && {t: "choice", id: "ht", label: "Simultaneous Multithreading (SMT)", options: ONOFF, value: st.values.ht, hint: "Two logical processors per physical core."},
                {t: "sep"},
                {t: "info", lines: ["I/O Virtualization (SR-IOV)        [Enabled]", "Execute Disable Bit                [Enabled]", "Power Profile                      [Balanced Performance]"], cls: "dim"},
            ],
        },
        boot: {
            title: "Boot", help: "The system tries boot options from #1 to #3 until one succeeds.",
            widgets: (ctx, st) => [
                {t: "choice", id: "mode", label: "Boot Mode", options: [{v: "uefi", label: "UEFI"}, {v: "legacy", label: "Legacy BIOS"}], value: st.values.mode, hint: "An OS installed in UEFI mode will not boot in Legacy mode (and vice versa)."},
                {t: "sep"},
                {t: "choice", id: "boot0", label: "Boot Option #1", options: BOOT_OPTS, value: st.values.boot0, hint: "Press Enter or +/- to change. Selecting a device already in the list swaps the two."},
                {t: "choice", id: "boot1", label: "Boot Option #2", options: BOOT_OPTS, value: st.values.boot1},
                {t: "choice", id: "boot2", label: "Boot Option #3", options: BOOT_OPTS, value: st.values.boot2},
                {t: "sep"},
                {t: "info", lines: [`Virtual Media: ${mediaOf(ctx.dev) ? ISOS[mediaOf(ctx.dev)]?.file : "no image mounted"}`], cls: "dim"},
            ],
        },
        bmc: {
            title: "BMC", help: "Baseboard Management Controller — out-of-band management on the dedicated BMC port.",
            widgets: (ctx, st) => {
                if (!ctx.dev.hw.bmc) return [{t: "info", lines: ["This platform has no management controller."]}];
                const dhcp = st.values.bmcDhcp, b = ctx.dev.hw.bmc;
                return [
                    {t: "info", lines: ["BMC Firmware Version               1.18.04", `Current IPv4 Address               ${b.ip ? `${b.ip}/${b.mask}` : "0.0.0.0 (not assigned)"}`], cls: "dim"},
                    {t: "sep"},
                    {t: "choice", id: "bmcDhcp", label: "IPv4 Address Source", options: [{v: true, label: "DHCP"}, {v: false, label: "Static"}], value: dhcp, hint: "With DHCP the BMC needs a DHCP server in the management network."},
                    {t: "text", id: "bmcIp", label: "IPv4 Address", value: st.values.bmcIp, max: 15, disabled: dhcp, hint: "Example: 10.10.99.21"},
                    {t: "text", id: "bmcMask", label: "Subnet Mask", value: st.values.bmcMask, max: 15, disabled: dhcp, hint: "Example: 255.255.255.0"},
                    {t: "text", id: "bmcGw", label: "Default Gateway", value: st.values.bmcGw, max: 15, disabled: dhcp, hint: "Optional. Must be inside the BMC subnet."},
                ];
            },
        },
        exit: {
            title: "Exit", help: "Changes take effect only after saving. The system restarts on exit.",
            widgets: () => [
                {t: "action", id: "save", label: "Save Changes and Exit", right: "F10"},
                {t: "action", id: "discard", label: "Discard Changes and Exit"},
                {t: "action", id: "defaults", label: "Load Optimized Defaults"},
            ],
        },
    },
    keys: () => [{key: "left", label: "←"}, {key: "right", label: "→ Menu"}, {key: "up", label: "↑"}, {key: "down", label: "↓ Item"}, {key: "enter", label: "Enter Change"}, {key: "f10", label: "F10 Save & Exit"}, {key: "esc", label: "Esc Exit"}],
    onChange(ctx, st, id, value) {
        if (/^boot\d$/.test(id) && value !== "none") {
            const other = ["boot0", "boot1", "boot2"].find(k => k !== id && st.values[k] === value);
            if (other) st.values[other] = st.values[id];
        }
        return false;
    },
    onAction(ctx, st, id) {
        if (id === "save") openDialog(st, "save", "Save & Exit", ["Save configuration changes and restart the system?"], [{id: "yes", label: "Yes"}, {id: "no", label: "No"}]);
        else if (id === "discard") openDialog(st, "discard", "Exit Without Saving", ["Discard all changes and restart the system?"], [{id: "yes", label: "Yes"}, {id: "no", label: "No"}]);
        else if (id === "defaults") openDialog(st, "defaults", "Load Optimized Defaults", ["Load factory defaults? (Virtualization: Disabled, boot order: CD/DVD, Hard Disk, PXE)"], [{id: "yes", label: "Yes"}, {id: "no", label: "No"}]);
    },
    onDialog(ctx, st, dlg, button) {
        if (button !== "yes") return;
        if (dlg === "save") saveAndExit(ctx, st);
        else if (dlg === "discard") startPost(ctx.lab, ctx.dev);
        else if (dlg === "defaults") Object.assign(st.values, {vt: false, ht: true, mode: "uefi", boot0: "cd", boot1: "disk", boot2: "pxe"});
    },
    onKey(ctx, st, key) {
        if (key === "f10") { BIOS.onAction(ctx, st, "save"); return true; }
        if (key === "esc") { BIOS.onAction(ctx, st, "discard"); return true; }
        return false;
    },
};

// ── F11: birdəfəlik yüklənmə menyusu ──
export function openBootMenu(lab, dev) {
    dev.os.ui = {app: "bootmenu", st: newState(BOOTMENU, "menu")};
}

export const BOOTMENU = {
    theme: "bios", nav: "menu",
    title: () => "Boot Manager — select a one-time boot device",
    order: ["menu"],
    pages: {
        menu: {
            title: "One-Time Boot Menu", help: "The selected device is used for this boot only; the configured boot order is not changed.",
            widgets: ctx => [
                {t: "action", id: "disk", label: ENTRY_LABEL.disk, right: ctx.dev.hw.raid.arrays.map(a => a.name).join(", ") || "no virtual disk"},
                {t: "action", id: "cd", label: ENTRY_LABEL.cd, right: mediaOf(ctx.dev) ? ISOS[mediaOf(ctx.dev)]?.file : "no media"},
                {t: "action", id: "pxe", label: ENTRY_LABEL.pxe},
                {t: "sep"},
                {t: "action", id: "setup", label: "Enter System Setup"},
                {t: "action", id: "normal", label: "Continue normal boot"},
            ],
        },
    },
    keys: () => [{key: "up", label: "↑"}, {key: "down", label: "↓ Select"}, {key: "enter", label: "Enter Boot"}, {key: "esc", label: "Esc Continue"}],
    onAction(ctx, st, id) {
        const {lab, dev} = ctx, os = dev.os;
        if (id === "setup") { openBios(lab, dev); return; }
        os.state = "post";
        os.ui = null;
        os.boot.phase = "select"; os.boot.idx = 0;
        os.boot.once = id === "normal" ? null : id;
        tryNext(lab, dev);
    },
    onKey(ctx, st, key) {
        if (key === "esc") { BOOTMENU.onAction(ctx, st, "normal"); return true; }
        return false;
    },
};
