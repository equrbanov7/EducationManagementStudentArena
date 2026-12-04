// SERVER — «vHost» quraşdırıcısı (qısa sehrbaz) və hostun birbaşa konsolu (DCUI): idarəetmə ünvanı ekranı,
// F2 ilə idarəetmə şəbəkəsinin tənzimlənməsi. Qalan idarəetmə veb-interfeysdən (UI: «vHost» tabı) aparılır.
import {openDialog, newState} from "./tui.js";
import {LEVELS} from "./raid.js";
import {HV, compatErrors, installVhost, setMgmt, applyMgmt, stats, vmsOf} from "./vhost.js";
import {wipeOs} from "./runtime.js";
import {syncServices} from "./services.js";
import {startPost, halt} from "./boot.js";
import {mediaOf, ISOS, sysName, cpuName, logicalCpus} from "./hw.js";
import {nics, gb, prefixToMask, maskToPrefix, URL_HTTPS, withLive} from "./util.js";

export const VHOST_INSTALL_SECONDS = 16;

export function openVhostInstaller(lab, dev) {
    const st = newState(VHOST_INSTALLER, "welcome");
    st.values = {disk: dev.hw.raid.arrays.find(a => a.state !== "failed")?.id || "", kb: "us", pass: "", pass2: "", t: 0};
    dev.os.state = "installer";
    dev.os.installer = {iso: "vhost-8", st, running: false, done: false};
}

export function vhostInstallerTick(lab, dev, dt) {
    const inst = dev.os.installer;
    if (!inst || !inst.running) return false;
    const st = inst.st;
    st.values.t += dt;
    if (st.values.t >= VHOST_INSTALL_SECONDS) {
        installVhost(lab, dev, {vol: st.values.disk, pass: st.values.pass}, wipeOs);
        dev.os.state = "installer";
        inst.running = false; inst.done = true;
        st.page = "done"; st.focus = null;
    }
    return true;
}

const NAV = [{t: "sep"}, {t: "button", id: "next", label: "Continue"}, {t: "button", id: "back", label: "Back"}];

export const VHOST_INSTALLER = {
    theme: "vhost", nav: "wizard",
    title: () => `${HV.name} ${HV.version} Installer`,
    order: ["welcome", "eula", "disk", "kb", "pass", "confirm", "install", "done"],
    pages: {
        welcome: {title: `Welcome to the ${HV.name} ${HV.version} Installation`, widgets: () => [
            {t: "info", lines: [`${HV.name} ${HV.version} installs on most systems, but only systems with`, "hardware virtualization support can run virtual machines.", "", "Select the operation to perform."]},
            {t: "sep"}, {t: "button", id: "next", label: "Continue"}, {t: "button", id: "cancel", label: "Cancel and reboot"},
        ]},
        eula: {title: "End User License Agreement (EULA)", widgets: () => [
            {t: "info", lines: ["vHost EDUCATIONAL LICENSE", "", "This hypervisor is a simulated product inside a virtual laboratory.", "You may install it on any number of virtual rack servers.", "", "Press Accept to continue."]},
            {t: "sep"}, {t: "button", id: "next", label: "Accept and Continue"}, {t: "button", id: "back", label: "Back"},
        ]},
        disk: {title: "Select a Disk to Install or Upgrade", help: "The hypervisor is installed on a RAID virtual disk; the remaining space becomes datastore1.", widgets: (ctx, st) => {
            const arrays = ctx.dev.hw.raid.arrays;
            if (!arrays.length) return [{t: "info", cls: "warn", lines: ["No storage devices found.", "Create a virtual disk in the RAID utility (F10 during POST) and start again."]}, {t: "sep"}, {t: "button", id: "back", label: "Back"}];
            return [
                {t: "choice", id: "disk", label: "Storage Device", options: arrays.map(a => ({v: a.id, label: `StorCore ${a.name}  ${LEVELS[a.level]?.name || ""}  ${gb(a.sizeGB)}  (${a.state})`, disabled: a.state === "failed"})), value: st.values.disk},
                ctx.dev.os.installed && {t: "info", cls: "warn", lines: [`The selected disk contains an existing installation (${ctx.dev.os.installed.distro}). It will be overwritten.`]},
                ...NAV,
            ];
        }},
        kb: {title: "Please select a keyboard layout", widgets: (ctx, st) => [
            {t: "choice", id: "kb", label: "Keyboard layout", options: [{v: "us", label: "US Default"}, {v: "tr", label: "Turkish"}, {v: "ru", label: "Russian"}], value: st.values.kb},
            ...NAV,
        ]},
        pass: {title: "Enter a root password", help: "The root password is required for the direct console (F2) and the web interface.", widgets: (ctx, st) => [
            {t: "text", id: "pass", label: "Root password", value: st.values.pass, secret: true, max: 40, hint: "At least 7 characters."},
            {t: "text", id: "pass2", label: "Confirm password", value: st.values.pass2, secret: true, max: 40},
            ...NAV,
        ]},
        confirm: {title: "Confirm Install", widgets: (ctx, st) => {
            const errs = compatErrors(ctx.dev);
            const arr = ctx.dev.hw.raid.arrays.find(a => a.id === st.values.disk);
            if (errs.length) return [{t: "info", cls: "err", lines: ["<HARDWARE_VIRTUALIZATION ERROR>", ...errs, "", "Fix: reboot, press <F2> during POST → Advanced → Virtualization Extensions (VT) → Enabled."]}, {t: "sep"}, {t: "button", id: "back", label: "Back"}, {t: "button", id: "cancel", label: "Reboot"}];
            return [
                {t: "info", lines: [`The installer is configured to install ${HV.name} ${HV.version} on:`, `  StorCore ${arr?.name} (${gb(arr?.sizeGB || 0)})`, "", "Warning: This disk will be repartitioned."]},
                {t: "sep"}, {t: "button", id: "install", label: "Install (F11)"}, {t: "button", id: "back", label: "Back"},
            ];
        }},
        install: {title: `Installing ${HV.name} ${HV.version}`, widgets: (ctx, st) => [{t: "progress", pct: Math.min(100, (st.values.t / VHOST_INSTALL_SECONDS) * 100), label: "Writing hypervisor image to disk"}]},
        done: {title: "Installation Complete", help: "Eject the installer ISO before rebooting, or the installer starts again.", widgets: ctx => [
            {t: "info", cls: "ok", lines: [`${HV.name} ${HV.version} has been installed successfully.`, "", `${HV.name} will operate in evaluation mode for 60 days.`, `Installation media: ${mediaOf(ctx.dev) ? ISOS[mediaOf(ctx.dev)]?.file : "removed"}`, "Remove the installation media before rebooting."]},
            {t: "sep"}, {t: "button", id: "reboot", label: "Reboot"},
        ]},
    },
    keys: () => [{key: "up", label: "↑"}, {key: "down", label: "↓ Move"}, {key: "enter", label: "Enter Continue"}, {key: "f11", label: "F11 Install"}, {key: "esc", label: "Esc Back"}],
    onAction(ctx, st, id) {
        const order = VHOST_INSTALLER.order, i = order.indexOf(st.page);
        if (id === "back") { if (i > 0) { st.page = order[i - 1]; st.focus = null; } return; }
        if (id === "cancel" || id === "reboot") { halt(ctx.lab, ctx.dev); startPost(ctx.lab, ctx.dev); return; }
        if (id === "install") {
            if (compatErrors(ctx.dev).length) return;
            wipeOs(ctx.dev);
            ctx.dev.os.installer.running = true;
            st.values.t = 0; st.page = "install"; st.focus = null;
            return;
        }
        if (id === "next") {
            if (st.page === "pass") {
                if (st.values.pass.length < 7) { st.error = "Password must be at least 7 characters long"; return; }
                if (st.values.pass !== st.values.pass2) { st.error = "Passwords do not match"; return; }
            }
            if (st.page === "disk" && !ctx.dev.hw.raid.arrays.some(a => a.id === st.values.disk && a.state !== "failed")) { st.error = "Select a healthy storage device"; return; }
            st.page = order[i + 1]; st.focus = null;
        }
    },
    onKey(ctx, st, key) {
        if (key === "f11" && st.page === "confirm") { VHOST_INSTALLER.onAction(ctx, st, "install"); return true; }
        if (key === "f11" && st.page === "eula") { VHOST_INSTALLER.onAction(ctx, st, "next"); return true; }
        if (key === "esc") { VHOST_INSTALLER.onAction(ctx, st, "back"); return true; }
        return false;
    },
};

// ── DCUI: işləyən hostun birbaşa konsolu ──
export function dcuiScreen(lab, dev) {
    const os = dev.os, m = os.hv.mgmt, st = stats(lab, dev);
    return {
        kind: "text", theme: "vhost-console",
        lines: [
            {text: `${HV.name} ${HV.version} (Build ${HV.build})`, cls: "hl"}, "",
            sysName(lab, dev), `${dev.hw.cpu.sockets} x ${cpuName(dev)} (${logicalCpus(dev)} logical CPUs)`, `${dev.hw.ramGB} GB Memory`, "",
            "To manage this host, go to:",
            {text: m.ip ? `${URL_HTTPS}${m.ip}/ (${m.dhcp ? "DHCP" : "STATIC"})` : `${URL_HTTPS}0.0.0.0/ (${m.dhcp ? "DHCP — waiting for an address" : "not configured"})`, cls: m.ip ? "ok" : "warn"},
            m.ip ? "" : {text: "Warning: no management IP address. Press <F2> → Configure Management Network.", cls: "warn"}, "",
            `Hostname: ${os.hostname}    Management NIC: ${m.port}${m.vlan ? `  VLAN ${m.vlan}` : ""}`,
            `Virtual machines: ${st.vms} (${st.running} running)    Datastore: ${gb(st.ds.freeGB)} free of ${gb(st.ds.sizeGB)}`,
        ],
        keys: [{key: "f2", label: "F2 Customize System"}, {key: "f12", label: "F12 Shut Down/Restart"}],
    };
}

export function openDcui(lab, dev, page = "login") {
    const st = newState(DCUI, page);
    const m = dev.os.hv.mgmt;
    st.values = {pw: "", authed: false, port: m.port, dhcp: m.dhcp, ip: m.ip, mask: m.mask ? prefixToMask(m.mask) : "", gw: m.gateway, vlan: String(m.vlan || 0), hostname: dev.os.hostname, want: page};
    st.page = "login";
    dev.os.ui = {app: "dcui", st};
}

export const DCUI = {
    theme: "vhost", nav: "menu",
    title: () => `${HV.name} — System Customization`,
    order: ["login", "menu", "net", "power"],
    pages: {
        login: {title: "Authentication Required", help: "Enter an authorized login name and password for localhost.", widgets: (ctx, st) => [
            {t: "info", lines: ["Login Name:  root"]},
            {t: "text", id: "pw", label: "Password", value: st.values.pw, secret: true, max: 40},
            {t: "sep"}, {t: "button", id: "auth", label: "OK"}, {t: "button", id: "close", label: "Cancel"},
        ]},
        menu: {title: "System Customization", widgets: (ctx, st) => {
            const hv = ctx.dev.os.hv;
            return [
                {t: "action", id: "go-net", label: "Configure Management Network", right: hv.mgmt.ip || "no address"},
                {t: "action", id: "restart-net", label: "Restart Management Network"},
                {t: "action", id: "test-net", label: "Test Management Network"},
                {t: "action", id: "ssh", label: `${hv.ssh ? "Disable" : "Enable"} SSH`, right: hv.ssh ? "SSH is Enabled" : "SSH is Disabled"},
                {t: "sep"},
                {t: "info", lines: [`Hostname: ${ctx.dev.os.hostname}`, `Virtual machines: ${vmsOf(ctx.lab, ctx.dev.id).length}`], cls: "dim"},
                st.values.msg && {t: "info", lines: [].concat(st.values.msg), cls: st.values.msgCls || ""},
                {t: "sep"}, {t: "action", id: "close", label: "Log Out"},
            ];
        }},
        net: {title: "Configure Management Network", help: "The management interface is how the web client reaches this host.", widgets: (ctx, st) => {
            const v = st.values;
            return [
                {t: "choice", id: "port", label: "Network Adapter", options: nics(ctx.dev).map(p => ({v: p.id, label: `${p.id}  ${p.mac}  ${p.link ? "Connected" : "Disconnected"}`})), value: v.port},
                {t: "text", id: "vlan", label: "VLAN ID (0 = none)", value: v.vlan, max: 4},
                {t: "choice", id: "dhcp", label: "IPv4 Configuration", options: [{v: true, label: "Use dynamic IPv4 address (DHCP)"}, {v: false, label: "Set static IPv4 address"}], value: v.dhcp},
                {t: "text", id: "ip", label: "IPv4 Address", value: v.ip, max: 15, disabled: v.dhcp},
                {t: "text", id: "mask", label: "Subnet Mask", value: v.mask, max: 15, disabled: v.dhcp},
                {t: "text", id: "gw", label: "Default Gateway", value: v.gw, max: 15, disabled: v.dhcp},
                {t: "text", id: "hostname", label: "Hostname", value: v.hostname, max: 40},
                {t: "sep"}, {t: "button", id: "apply-net", label: "Apply"}, {t: "button", id: "go-menu", label: "Cancel"},
            ];
        }},
        power: {title: "Shut Down/Restart", widgets: () => [
            {t: "action", id: "do-restart", label: "Restart"},
            {t: "action", id: "do-shutdown", label: "Shut Down"},
            {t: "sep"}, {t: "action", id: "close", label: "Cancel"},
        ]},
    },
    keys: () => [{key: "up", label: "↑"}, {key: "down", label: "↓ Select"}, {key: "enter", label: "Enter OK"}, {key: "esc", label: "Esc Log Out"}],
    onAction(ctx, st, id) {
        const {lab, dev} = ctx, v = st.values, hv = dev.os.hv;
        v.msg = "";
        if (id === "close") { dev.os.ui = null; return; }
        if (id === "auth") {
            if (v.pw !== dev.os.users[0]?.pass) { st.error = "Authentication failed: incorrect password"; v.pw = ""; return; }
            v.authed = true; v.pw = ""; st.page = v.want === "power" ? "power" : "menu"; st.focus = null;
            return;
        }
        if (!v.authed) return;
        if (id.startsWith("go-")) { st.page = id.slice(3); st.focus = null; return; }
        if (id === "restart-net") { applyMgmt(lab, dev); syncServices(lab, dev); v.msg = hv.mgmt.ip ? `Management network restarted: ${hv.mgmt.ip}/${hv.mgmt.mask}` : "Management network restarted: no IPv4 address (DHCP server not found)"; v.msgCls = hv.mgmt.ip ? "ok" : "warn"; return; }
        if (id === "test-net") {
            const gw = dev.cfg.gateway;
            let ok = false;
            if (gw && lab.engine?.ping) { try { ok = !!withLive(dev, () => lab.engine.ping(dev.id, gw, {count: 1}))?.ok; } catch (err) { ok = false; } }
            v.msg = !hv.mgmt.ip ? "No management IP address configured." : !gw ? "No default gateway configured." : `Pinging address #1 ${gw}  ${ok ? "OK." : "Failed."}`;
            v.msgCls = ok ? "ok" : "warn";
            return;
        }
        if (id === "ssh") { hv.ssh = !hv.ssh; syncServices(lab, dev); return; }
        if (id === "apply-net") {
            if (!/^[a-z0-9]([a-z0-9.-]{0,38}[a-z0-9])?$/i.test(v.hostname)) { st.error = "Invalid hostname"; return; }
            const prefix = v.dhcp ? 0 : maskToPrefix(v.mask);
            if (!v.dhcp && prefix === null) { st.error = "Subnet Mask is invalid"; return; }
            const err = setMgmt(lab, dev, {port: v.port, dhcp: v.dhcp, ip: v.ip, mask: prefix, gateway: v.gw, vlan: v.vlan});
            if (err) { st.error = err; return; }
            dev.os.hostname = v.hostname; dev.cfg.hostname = v.hostname;
            v.msg = `Management network applied: ${hv.mgmt.ip ? `${hv.mgmt.ip}/${hv.mgmt.mask}` : "no address (DHCP)"}`; v.msgCls = hv.mgmt.ip ? "ok" : "warn";
            st.page = "menu"; st.focus = null;
            return;
        }
        if (id === "do-restart") { openDialog(st, "restart", "Confirm", ["Restart this host? All running virtual machines will be powered off."], [{id: "yes", label: "Restart"}, {id: "no", label: "Cancel"}], {focus: 1}); return; }
        if (id === "do-shutdown") openDialog(st, "shutdown", "Confirm", ["Shut down this host? All running virtual machines will be powered off."], [{id: "yes", label: "Shut Down"}, {id: "no", label: "Cancel"}], {focus: 1});
    },
    onDialog(ctx, st, dlg, button) {
        if (button !== "yes") return;
        const {lab, dev} = ctx;
        halt(lab, dev);
        if (dlg === "restart") startPost(lab, dev);
        else dev.power.on = false;
    },
    onKey(ctx, st, key) {
        if (key !== "esc") return false;
        if (st.page === "net") { st.page = "menu"; st.focus = null; }
        else ctx.dev.os.ui = null;
        return true;
    },
};
