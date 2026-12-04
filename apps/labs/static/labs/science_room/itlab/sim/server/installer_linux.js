// SERVER — «Linux Server 24 LTS» quraşdırıcısı: dil → klaviatura → şəbəkə → güzgü → disk → profil → SSH → paketlər →
// xülasə → quraşdırma gedişi → «mediumu çıxar və yenidən başlat». Mətn-UI (tui.js), vəziyyət os.installer.st-də.
import {openDialog, newState} from "./tui.js";
import {LEVELS} from "./raid.js";
import {DISTRO, PACKAGE_SETS} from "./osdata.js";
import {planLayout, installLinux, wipeOs, reach} from "./runtime.js";
import {dhcp} from "./netcfg.js";
import {startPost, halt} from "./boot.js";
import {mediaOf, ISOS} from "./hw.js";
import {nics, parseCidr, hostIpError, ipValid, sameSubnet, gb, withLive, MIRROR_HOST, URL_HTTP} from "./util.js";

export const INSTALL_SECONDS = 28;
const NEXT = [{t: "sep"}, {t: "button", id: "next", label: "Done"}, {t: "button", id: "back", label: "Back"}];
const RESERVED = new Set(["root", "daemon", "bin", "sys", "sync", "games", "man", "mail", "www-data", "nobody", "sshd", "systemd"]);

export function openLinuxInstaller(lab, dev) {
    const st = newState(LINUX_INSTALLER, "lang");
    const nic = nics(dev)[0];
    st.values = {
        lang: "en", kb: "us", iface: nic?.id || "", mode: "dhcp", addr: "", gw: "", dns: "", search: "", mirror: `${URL_HTTP}${MIRROR_HOST}/linuxserver`,
        disk: dev.hw.raid.arrays.find(a => a.state !== "failed")?.id || "", scheme: "guided", pBoot: "2", pRoot: "", pSwap: "4", pVar: "0",
        fullName: "", hostname: "", user: "", pass: "", pass2: "", ssh: true, online: null, t: 0, showLog: false,
    };
    dev.os.state = "installer";
    dev.os.installer = {iso: "linux-server-24", st, running: false, done: false};
}

const linkText = (ctx, port) => {
    const st = ctx.lab.engine?.portState ? (() => { try { return ctx.lab.engine.portState(ctx.dev.id, port.id); } catch (err) { return null; } })() : null;
    const up = st ? st.up : !!port.link;
    return `${port.id}  ${port.mac}  ${up ? "connected" : port.link ? "no carrier" : "not connected"}`;
};

function netSpec(v) {
    if (v.mode === "none") return {iface: v.iface, mode: "none"};
    if (v.mode === "dhcp") return {iface: v.iface, mode: "dhcp"};
    const c = parseCidr(v.addr);
    return {iface: v.iface, mode: "static", ip: c.ip, prefix: c.prefix, gateway: v.gw.trim(), dns: v.dns.split(/[,\s]+/).filter(Boolean), search: v.search.trim()};
}
function layoutOf(ctx, v) {
    const arr = ctx.dev.hw.raid.arrays.find(a => a.id === v.disk);
    if (!arr) return {error: "No installation target selected. Create a RAID virtual disk first (press F10 during POST)."};
    if (arr.state === "failed") return {error: `${arr.name} is in FAILED state and cannot be used.`};
    return {...planLayout(v.scheme, arr.sizeGB, {boot: v.pBoot, root: v.pRoot.trim(), swap: v.pSwap, var: v.pVar}), arr};
}
function layoutLines(plan) {
    if (plan.error) return [plan.error];
    const rows = plan.layout.map(m => `  ${m.dev.padEnd(22)} ${m.mount.padEnd(10)} ${m.fs.padEnd(5)} ${gb(m.sizeGB).padStart(9)}`);
    if (plan.vgFree) rows.push(`  (volume group vg0: ${gb(plan.vgFree)} left unallocated — extend later with lvextend)`);
    else if (plan.freeGB > 0) rows.push(`  (free space: ${gb(plan.freeGB)})`);
    return rows;
}

/** Hər səhifədən çıxarkən yoxlama. → null | səhv mətni | true (dialoq açıldı, keçid dayandı) */
const LEAVE = {
    net(ctx, st) {
        const v = st.values, {lab, dev} = ctx;
        const port = nics(dev).find(p => p.id === v.iface);
        if (v.mode === "none") return null;
        if (!port) return "No network interface selected";
        if (v.mode === "dhcp") {
            if (!port.link) { openDialog(st, "dhcpfail", "Network", [`${port.id}: no carrier — is the cable plugged in?`, "DHCP is not possible without a link."], [{id: "retry", label: "Retry"}, {id: "manual", label: "Configure manually"}, {id: "skip", label: "Continue without network"}]); return true; }
            dev.cfg.gateway = ""; dev.cfg.dns = [];
            const res = withLive(dev, () => dhcp(lab, dev, port));
            if (!res.ok) { openDialog(st, "dhcpfail", "Network", [`${port.id}: DHCPv4 timed out — no DHCPOFFER received.`, "There is no DHCP server (or relay) reachable in this network."], [{id: "retry", label: "Retry"}, {id: "manual", label: "Configure manually"}, {id: "skip", label: "Continue without network"}]); return true; }
            v.lease = `${res.lease.ip}/${port.l3.mask}`;
            return null;
        }
        const c = parseCidr(v.addr);
        if (!c) return "Address must be in CIDR notation, for example 192.168.10.10/24";
        const herr = hostIpError(c.ip, c.prefix);
        if (herr) return `Address ${c.ip}/${c.prefix} ${herr}`;
        const gw = v.gw.trim();
        if (gw) {
            if (!ipValid(gw)) return `Gateway '${gw}' is not a valid IPv4 address`;
            if (!sameSubnet(gw, c.ip, c.prefix)) return `Gateway ${gw} is not in the subnet of ${c.ip}/${c.prefix}`;
            if (gw === c.ip) return "Gateway cannot be the server's own address";
        }
        const dns = v.dns.split(/[,\s]+/).filter(Boolean);
        const badDns = dns.find(d => !ipValid(d));
        if (badDns) return `Name server '${badDns}' is not a valid IPv4 address`;
        // quraşdırıcı mühiti üçün dərhal tətbiq et (güzgü yoxlaması işləsin)
        port.l3.ip = c.ip; port.l3.mask = c.prefix; port.l3.dhcp = false;
        dev.cfg.gateway = gw; dev.cfg.dns = dns;
        return null;
    },
    mirror(ctx, st) {
        const v = st.values;
        if (v.online !== null && v.mirrorTested === v.mirror) return null;
        const host = (/\/\/([^/\s]+)/.exec(v.mirror) || [])[1] || v.mirror.trim();
        const r = v.mode === "none" ? {ok: false, stage: "dns"} : reach(ctx.lab, ctx.dev, host);
        v.online = r.ok; v.mirrorTested = v.mirror;
        if (r.ok) return null;
        v.mirrorMsg = r.stage === "dns" ? `Temporary failure resolving '${host}'` : `Could not connect to ${host}:80 (${r.ip || "?"}) — connection timed out`;
        openDialog(st, "offline", "Mirror check failed", [v.mirrorMsg, "You can continue offline: packages from the installation medium will be used", "and security updates will be skipped."], [{id: "offline", label: "Continue offline"}, {id: "back", label: "Go back"}]);
        return true;
    },
    storage(ctx, st) {
        const plan = layoutOf(ctx, st.values);
        if (plan.error) return plan.error;
        openDialog(st, "destroy", "Confirm destructive action", [`Selecting Continue will begin the installation and ERASE all data on ${plan.arr.name} (${gb(plan.arr.sizeGB)}).`, "You will not be able to return to this or a previous screen once the installation has started.", "Are you sure you want to continue?"], [{id: "no", label: "No"}, {id: "yes", label: "Continue"}]);
        return true;
    },
    profile(ctx, st) {
        const v = st.values;
        if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(v.hostname)) return "Server name must be lowercase letters, digits and hyphens (max 63, not starting/ending with a hyphen)";
        if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(v.user)) return "Username must start with a lowercase letter and contain only a-z, 0-9, '-' and '_'";
        if (RESERVED.has(v.user)) return `The username "${v.user}" is reserved for use by the system`;
        if (v.pass.length < 8) return "Password must be at least 8 characters long";
        if (!/[A-Za-z]/.test(v.pass) || !/\d/.test(v.pass)) return "Password must contain both letters and digits";
        if (v.pass.toLowerCase().includes(v.user)) return "Password must not contain the username";
        if (v.pass !== v.pass2) return "Passwords do not match";
        return null;
    },
};

function startInstall(ctx, st) {
    const {dev} = ctx;
    wipeOs(dev);                                   // disk bölünür — köhnə sistem artıq yoxdur
    dev.os.installer.running = true;
    st.values.t = 0;
    st.page = "install"; st.focus = null;
}

function finish(ctx, st) {
    const {lab, dev} = ctx, v = st.values;
    const plan = layoutOf(ctx, v);
    installLinux(lab, dev, {
        vol: v.disk, scheme: v.scheme, layout: plan.layout, vgFree: plan.vgFree, hostname: v.hostname,
        user: {name: v.user, pass: v.pass, fullName: v.fullName}, ssh: !!v.ssh, net: netSpec(v),
        packages: PACKAGE_SETS.filter(s => v[`set_${s.id}`]).flatMap(s => s.pkgs),
    });
    if (v.mirror && v.mirror !== `${URL_HTTP}${MIRROR_HOST}/linuxserver`) {
        dev.os.files["/etc/apt/sources.list"] = dev.os.files["/etc/apt/sources.list"].split(`${URL_HTTP}${MIRROR_HOST}/linuxserver`).join(v.mirror.replace(/\/$/, ""));
    }
    dev.os.aptUpdated = !!v.online;
    dev.os.state = "installer";
    dev.os.installer.running = false;
    dev.os.installer.done = true;
    st.page = "done"; st.focus = null;
}

/** Quraşdırma jurnalı: [faiz həddi, sətir] */
function progressLog(v) {
    const sets = PACKAGE_SETS.filter(s => v[`set_${s.id}`]).flatMap(s => s.pkgs);
    return [
        [0, "installer/early: applying autoinstall defaults"], [2, "installer: block-meta: wiping /dev/sda"], [5, "installer: block-meta: creating GPT partition table"],
        [8, "configuring partition: partition-0 (ESP, fat32)"], [11, "configuring format: /boot (ext4)"], [14, `configuring ${v.scheme === "lvm" ? "lvm_volgroup: vg0, lvm_partition: root" : "format: / (ext4)"}`],
        [18, "configuring mount: /, /boot, /boot/efi"], [22, "installer: extract: acquiring and extracting image from cp:///media/filesystem"],
        [45, "installer: curthooks: configuring apt"], [50, "installing kernel linux-generic"], [58, "setting up swap"], [61, `installer: curthooks: applying networking config (${v.mode})`],
        [65, "writing etc/fstab"], [68, `configuring user account '${v.user}' and hostname '${v.hostname}'`],
        ...(v.ssh ? [[72, "installing openssh-server"]] : []), ...sets.map((p, i) => [75 + i * 3, `installing ${p}`]),
        [90, v.online ? "downloading and installing security updates" : "skipping security updates (mirror not reachable)"],
        [94, "installing grub to target devices (UEFI)"], [97, "final system configuration: restoring apt configuration"], [100, "installer/late: installation finished"],
    ];
}

export function linuxInstallerTick(lab, dev, dt) {
    const inst = dev.os.installer;
    if (!inst || !inst.running) return false;
    const st = inst.st;
    st.values.t += dt;
    if (st.values.t >= INSTALL_SECONDS) finish({lab, dev}, st);
    return true;
}

export const LINUX_INSTALLER = {
    theme: "installer", nav: "wizard",
    title: () => `${DISTRO.pretty} — Installer`,
    order: ["lang", "kb", "net", "mirror", "storage", "profile", "ssh", "pkgs", "summary", "install", "done"],
    pages: {
        lang: {title: "Welcome! — Language", help: "Use UP, DOWN and ENTER keys to select your language.", widgets: (ctx, st) => [
            {t: "info", lines: ["Please choose your preferred language. (The console itself stays in English.)"]},
            {t: "choice", id: "lang", label: "Language", options: [{v: "en", label: "English"}, {v: "az", label: "Azərbaycanca"}, {v: "tr", label: "Türkçe"}, {v: "ru", label: "Русский"}], value: st.values.lang},
            {t: "sep"}, {t: "button", id: "next", label: "Done"},
        ]},
        kb: {title: "Keyboard configuration", help: "Please select your keyboard layout.", widgets: (ctx, st) => [
            {t: "choice", id: "kb", label: "Layout", options: [{v: "us", label: "English (US)"}, {v: "az", label: "Azerbaijani"}, {v: "tr", label: "Turkish"}, {v: "ru", label: "Russian"}], value: st.values.kb},
            ...NEXT,
        ]},
        net: {title: "Network configuration", help: "Configure at least one interface this server can use to talk to other machines, and preferably to reach package updates.", widgets: (ctx, st) => {
            const v = st.values, ifs = nics(ctx.dev), manual = v.mode === "static";
            return [
                {t: "choice", id: "iface", label: "Interface", options: ifs.map(p => ({v: p.id, label: linkText(ctx, p)})), value: v.iface, hint: "The BMC port is not visible to the operating system."},
                {t: "choice", id: "mode", label: "IPv4 Method", options: [{v: "dhcp", label: "Automatic (DHCP)"}, {v: "static", label: "Manual"}, {v: "none", label: "Disabled"}], value: v.mode},
                manual && {t: "text", id: "addr", label: "Address (CIDR)", value: v.addr, max: 18, hint: "Example: 192.168.10.10/24"},
                manual && {t: "text", id: "gw", label: "Gateway", value: v.gw, max: 15, hint: "Router address in the same subnet (needed to reach other networks)."},
                manual && {t: "text", id: "dns", label: "Name servers", value: v.dns, max: 47, hint: "IP addresses, comma separated. Without DNS, package names cannot be resolved."},
                manual && {t: "text", id: "search", label: "Search domains", value: v.search, max: 40},
                v.lease && v.mode === "dhcp" && {t: "info", lines: [`DHCPv4 lease: ${v.lease}`], cls: "ok"},
                ...NEXT,
            ];
        }},
        mirror: {title: "Configure archive mirror", help: "If you use an alternative mirror, enter its details here.", widgets: (ctx, st) => [
            {t: "text", id: "mirror", label: "Mirror address", value: st.values.mirror, max: 64},
            st.values.online === true && {t: "info", lines: ["This mirror location passed tests."], cls: "ok"},
            st.values.online === false && {t: "info", lines: [`Mirror test failed: ${st.values.mirrorMsg || "no network"}`, "The installation will continue offline."], cls: "warn"},
            ...NEXT,
        ]},
        storage: {title: "Guided storage configuration", help: "The installer sees RAID virtual disks, not the physical drives behind the controller.", widgets: (ctx, st) => {
            const v = st.values, arrays = ctx.dev.hw.raid.arrays, manual = v.scheme === "manual";
            if (!arrays.length) return [{t: "info", cls: "warn", lines: ["No disks were detected.", "", "The RAID controller reports 0 virtual disks. Reboot, press <F10> during POST", "and create a virtual disk in the RAID Configuration Utility."]}, {t: "sep"}, {t: "button", id: "back", label: "Back"}];
            return [
                {t: "choice", id: "disk", label: "Install to", options: arrays.map(a => ({v: a.id, label: `/dev/sda  ${a.name}  ${LEVELS[a.level]?.name || "Virtual disk"}  ${gb(a.sizeGB)}  (${a.state})`, disabled: a.state === "failed"})), value: v.disk},
                {t: "choice", id: "scheme", label: "Layout", options: [{v: "guided", label: "Use an entire disk"}, {v: "lvm", label: "Use an entire disk and set up LVM"}, {v: "manual", label: "Custom storage layout"}], value: v.scheme},
                manual && {t: "text", id: "pBoot", label: "/boot size (GB)", value: v.pBoot, max: 6},
                manual && {t: "text", id: "pRoot", label: "/ size (GB, empty = rest)", value: v.pRoot, max: 6},
                manual && {t: "text", id: "pSwap", label: "swap size (GB)", value: v.pSwap, max: 6},
                manual && {t: "text", id: "pVar", label: "/var size (GB, 0 = none)", value: v.pVar, max: 6, hint: "A separate /var keeps runaway logs from filling the root filesystem."},
                {t: "sep"}, {t: "info", lines: ["FILE SYSTEM SUMMARY", ...layoutLines(layoutOf(ctx, v))]},
                ...NEXT,
            ];
        }},
        profile: {title: "Profile configuration", help: "Enter the username and password you will use to log in to the system. You can configure SSH access on a later screen, but a password is still needed for sudo.", widgets: (ctx, st) => [
            {t: "text", id: "fullName", label: "Your name", value: st.values.fullName, max: 40},
            {t: "text", id: "hostname", label: "Your server's name", value: st.values.hostname, max: 63, hint: "The name it uses when it talks to other computers."},
            {t: "text", id: "user", label: "Pick a username", value: st.values.user, max: 32},
            {t: "text", id: "pass", label: "Choose a password", value: st.values.pass, secret: true, max: 64, hint: "At least 8 characters, letters and digits."},
            {t: "text", id: "pass2", label: "Confirm your password", value: st.values.pass2, secret: true, max: 64},
            ...NEXT,
        ]},
        ssh: {title: "SSH configuration", help: "You can choose to install the OpenSSH server package to enable secure remote access to your server.", widgets: (ctx, st) => [
            {t: "check", id: "ssh", label: "Install OpenSSH server", value: !!st.values.ssh},
            {t: "info", lines: ["Without SSH the server can only be managed from the local console or the BMC remote console."], cls: "dim"},
            ...NEXT,
        ]},
        pkgs: {title: "Featured server packages", help: "These are popular packages in server environments. Select or deselect with SPACE.", widgets: (ctx, st) => [
            ...PACKAGE_SETS.map(s => ({t: "check", id: `set_${s.id}`, label: s.label, value: !!st.values[`set_${s.id}`]})),
            ...NEXT,
        ]},
        summary: {title: "Ready to install", help: "Review your choices. Nothing has been written to the disk yet.", widgets: (ctx, st) => {
            const v = st.values, plan = layoutOf(ctx, v);
            return [
                {t: "table", rows: [
                    ["Hostname", v.hostname], ["User", `${v.user} (sudo)`],
                    ["Network", v.mode === "dhcp" ? `${v.iface}: DHCP${v.lease ? ` (${v.lease})` : ""}` : v.mode === "static" ? `${v.iface}: ${v.addr} gw ${v.gw || "—"} dns ${v.dns || "—"}` : "disabled"],
                    ["Mirror", v.online ? "reachable" : "offline installation"], ["Target", plan.arr ? `${plan.arr.name} ${gb(plan.arr.sizeGB)}` : "—"],
                    ["SSH server", v.ssh ? "yes" : "no"], ["Packages", PACKAGE_SETS.filter(s => v[`set_${s.id}`]).flatMap(s => s.pkgs).join(", ") || "none"],
                ]},
                {t: "info", lines: layoutLines(plan)},
                {t: "sep"}, {t: "button", id: "install", label: "Install"}, {t: "button", id: "back", label: "Back"},
            ];
        }},
        install: {title: "Installing system", help: "Please wait — do not power off the server.", widgets: (ctx, st) => {
            const pct = Math.min(100, (st.values.t / INSTALL_SECONDS) * 100);
            const log = progressLog(st.values).filter(([at]) => at <= pct).map(([, line]) => line);
            return [{t: "progress", pct, label: log[log.length - 1] || ""}, {t: "log", lines: log.slice(-12)}];
        }},
        done: {title: "Installation complete!", help: "Remove the installation medium (BMC → Virtual Media → Eject), otherwise the server boots the installer again if CD/DVD is first in the boot order.", widgets: (ctx, st) => [
            {t: "info", cls: "ok", lines: ["Install complete!", "", `Media still attached: ${mediaOf(ctx.dev) ? ISOS[mediaOf(ctx.dev)]?.file : "none"}`, "Please remove the installation medium, then reboot."]},
            st.values.showLog && {t: "log", lines: progressLog(st.values).map(([, line]) => line)},
            {t: "sep"}, {t: "button", id: "reboot", label: "Reboot Now"}, {t: "button", id: "log", label: st.values.showLog ? "Hide log" : "View full log"},
        ]},
    },
    keys: () => [{key: "up", label: "↑"}, {key: "down", label: "↓ Move"}, {key: "left", label: "←"}, {key: "right", label: "→ Change"}, {key: "space", label: "Space Toggle"}, {key: "enter", label: "Enter OK"}, {key: "tab", label: "Tab Next"}],
    onChange(ctx, st, id) {
        if (id === "mirror" || id === "mode" || id === "addr" || id === "gw" || id === "dns") st.values.online = null;
        if (id === "mode" || id === "iface") delete st.values.lease;
        return false;
    },
    onAction(ctx, st, id) {
        const order = LINUX_INSTALLER.order;
        const i = order.indexOf(st.page);
        if (id === "back") { if (i > 0) { st.page = order[i - 1]; st.focus = null; } return; }
        if (id === "log") { st.values.showLog = !st.values.showLog; return; }
        if (id === "reboot") { halt(ctx.lab, ctx.dev); startPost(ctx.lab, ctx.dev); return; }
        if (id === "install") { startInstall(ctx, st); return; }
        if (id === "next") {
            const res = LEAVE[st.page]?.(ctx, st);
            if (res === true) return;
            if (res) { st.error = res; return; }
            st.page = order[i + 1]; st.focus = null;
        }
    },
    onDialog(ctx, st, dlg, button) {
        const go = page => { st.page = page; st.focus = null; };
        if (dlg === "dhcpfail") {
            if (button === "retry") LINUX_INSTALLER.onAction(ctx, st, "next");
            else if (button === "manual") { st.values.mode = "static"; st.focus = "addr"; }
            else if (button === "skip") { st.values.mode = "none"; go("mirror"); }
        } else if (dlg === "offline") { if (button === "offline") go("storage"); }
        else if (dlg === "destroy") { if (button === "yes") go("profile"); }
    },
    onKey: () => false,
};
