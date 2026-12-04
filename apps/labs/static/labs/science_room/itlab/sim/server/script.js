// SERVER — başsız (headless) köməkçilər: ssenarilərin build()/solve() funksiyaları və testlər üçün.
//
//   fastForward(lab, devId)             — POST / quraşdırma / yüklənmə / rebuild bitənə qədər sim vaxtını irəli çəkir
//   provision(lab, devId, spec)         — build(): ekranlardan keçmədən hazır server (RAID + OS + şəbəkə + paketlər)
//   install(lab, devId, answers)        — solve(): quraşdırıcı sehrbazını ÖZ addımları ilə (yoxlamalarla) keçir
//
// solve() nümunəsi (çılpaq dəmirdən işləyən veb-serverə):
//   const S = lab.server;
//   S.bios.set("srv1", {order: ["cd", "disk", "pxe"]});
//   S.raid.create("srv1", {level: 1, disks: [0, 1]});
//   S.bmc.mount("srv1", "linux-server-24");
//   S.power("srv1", "on");  S.fastForward("srv1");                    // → quraşdırıcı
//   S.install("srv1", {hostname: "web1", user: "admin", pass: "Parol12345", addr: "192.168.10.10/24", gw: "192.168.10.1", dns: "192.168.10.1"});
//   S.bmc.eject("srv1");    S.power("srv1", "reset");  S.fastForward("srv1");   // → login
//   S.sh("srv1", ["apt update", "apt install -y nginx", "ufw allow 80/tcp"]);  // root kimi
import {ensure, mediaOf, setDisks} from "./hw.js";
import * as R from "./raid.js";
import {advance, busy, machineUp} from "./boot.js";
import {input as tuiInput, fill} from "./tui.js";
import {LINUX_INSTALLER, openLinuxInstaller} from "./installer_linux.js";
import {VHOST_INSTALLER, openVhostInstaller} from "./vhost_setup.js";
import {installLinux, bootLinux, planLayout, addPackage, wipeOs} from "./runtime.js";
import {installVhost, bootVhost, setMgmt, compatErrors} from "./vhost.js";
import {applyBios, biosDraft} from "./setup_bios.js";
import {syncServices} from "./services.js";
import {PACKAGE_SETS} from "./osdata.js";
import {nics, parseCidr} from "./util.js";

const fail = (error, detail) => ({ok: false, error, detail});

export function fastForward(lab, devId, maxSeconds = 900) {
    const dev = ensure(lab, lab.dev(devId));
    if (!dev || !dev.os) return fail("no-device");
    advance(lab, dev, 0);
    let t = 0;
    while (busy(dev) && t < maxSeconds) { advance(lab, dev, 0.5); t += 0.5; }
    lab.changed("server", {dev: dev.id});
    return {ok: true, state: dev.os.state, seconds: t};
}

/** BIOS-u başsız dəyişir: {vt, ht, order:[..], mode, date:"MM/DD/YYYY", bmc:{dhcp, ip, mask, gateway}} → {ok} | {ok:false, error} */
export function biosSet(lab, devId, opts = {}) {
    const dev = ensure(lab, lab.dev(devId));
    if (!dev) return fail("no-device");
    const v = biosDraft(lab, dev);
    if (opts.vt !== undefined) v.vt = !!opts.vt;
    if (opts.ht !== undefined) v.ht = !!opts.ht;
    if (opts.mode) v.mode = opts.mode;
    if (opts.date) v.date = opts.date;
    if (opts.order) { v.boot0 = opts.order[0] || "none"; v.boot1 = opts.order[1] || "none"; v.boot2 = opts.order[2] || "none"; }
    if (opts.bmc) { v.bmcDhcp = !!opts.bmc.dhcp; if (!opts.bmc.dhcp) { v.bmcIp = opts.bmc.ip || ""; v.bmcMask = String(opts.bmc.mask ?? "255.255.255.0"); v.bmcGw = opts.bmc.gateway || ""; } }
    const err = applyBios(lab, dev, v);
    if (err) return fail("invalid", err);
    syncServices(lab, dev);
    lab.changed("server", {dev: dev.id});
    return {ok: true};
}

/**
 * Hazır server (ssenari build() üçün). spec:
 *   {disks?: [{sizeGB,type}|null…], raid?: {level, disks:[slot]} (susmaya görə RAID 1, yuva 0-1), spare?: slot,
 *    os?: "linux"|"vhost"|null, hostname, user="admin", pass="Admin12345", ip?: "a.b.c.d/len" | "dhcp", iface?, gateway?, dns?: [..],
 *    packages?: [..], ssh?: true, scheme?: "guided"|"lvm"|"manual", parts?: {boot,root,swap,var}, vt?, order?, bmc?: {ip, mask, gateway},
 *    power?: true (işə sal və yüklənənə qədər gözlə), iso?: isoKey (virtual media-da qalsın)}
 */
export function provision(lab, devId, spec = {}) {
    const dev = ensure(lab, lab.dev(devId));
    if (!dev || !dev.os) return fail("no-device");
    const hw = dev.hw;
    if (spec.disks) setDisks(lab, dev, spec.disks);
    else if (!hw.virtual && hw.bays.length && hw.bays.every(b => !b.disk)) setDisks(lab, dev, hw.bays.map(() => ({sizeGB: hw.bays.length > 4 ? 1200 : 960, type: hw.bays.length > 4 ? "hdd" : "ssd"})));
    if (spec.vt !== undefined) hw.bios.vt = !!spec.vt;
    if (spec.order) hw.boot.order = [...spec.order];
    if (spec.bmc && hw.bmc) biosSet(lab, devId, {bmc: {dhcp: false, ...spec.bmc}});
    if (!hw.virtual && spec.raid !== null && !hw.raid.arrays.length) {
        const r = R.create(lab, dev, {level: spec.raid?.level ?? 1, disks: spec.raid?.disks ?? [0, 1]});
        if (!r.ok) return fail("raid", r.text);
    }
    if (spec.spare !== undefined) R.setSpare(lab, dev, spec.spare, true);
    if (spec.iso !== undefined) { if (hw.virtual) hw.media = spec.iso; else hw.bmc.media = spec.iso; }
    const arr = hw.raid.arrays[0];
    if (spec.os === "linux") {
        const plan = planLayout(spec.scheme || "guided", arr.sizeGB, spec.parts || {boot: 2, swap: 4});
        if (plan.error) return fail("layout", plan.error);
        const nic = nics(dev).find(p => p.id === spec.iface) || nics(dev)[0];
        const cidr = spec.ip && spec.ip !== "dhcp" ? parseCidr(spec.ip) : null;
        if (spec.ip && spec.ip !== "dhcp" && !cidr) return fail("ip", "ip CIDR şəklində olmalıdır: 192.168.10.10/24");
        installLinux(lab, dev, {
            vol: arr.id, scheme: spec.scheme || "guided", layout: plan.layout, vgFree: plan.vgFree, hostname: spec.hostname || dev.name.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
            user: {name: spec.user || "admin", pass: spec.pass || "Admin12345", fullName: spec.fullName || ""}, ssh: spec.ssh !== false, packages: [],
            net: !spec.ip ? {iface: nic?.id, mode: "none"} : spec.ip === "dhcp" ? {iface: nic?.id, mode: "dhcp"} : {iface: nic?.id, mode: "static", ip: cidr.ip, prefix: cidr.prefix, gateway: spec.gateway || "", dns: spec.dns || [], search: spec.search || ""},
        });
        dev.os.aptUpdated = true;
        for (const pkg of spec.packages || []) addPackage(lab, dev, pkg, {start: false});
    } else if (spec.os === "vhost") {
        hw.bios.vt = spec.vt ?? true;
        const errs = compatErrors(dev);
        if (errs.length) return fail("compat", errs[0]);
        installVhost(lab, dev, {vol: arr.id, pass: spec.pass || "Admin12345"}, wipeOs);
        if (spec.hostname) dev.os.hostname = spec.hostname;
        if (spec.ip && spec.ip !== "dhcp") {
            const cidr = parseCidr(spec.ip);
            if (!cidr) return fail("ip", "ip CIDR şəklində olmalıdır.");
            const err = setMgmt(lab, dev, {port: spec.iface, dhcp: false, ip: cidr.ip, mask: cidr.prefix, gateway: spec.gateway || "", dns: spec.dns});
            if (err) return fail("mgmt", err);
        }
    }
    if (spec.power !== false && spec.os) {
        dev.power.on = true;
        if (machineUp(lab, dev)) {
            dev.os.boot = null; dev.os.ui = null; dev.os.installer = null;
            if (spec.os === "linux") bootLinux(lab, dev); else bootVhost(lab, dev);
        }
    } else if (spec.power) dev.power.on = true;
    syncServices(lab, dev);
    lab.changed("server", {dev: dev.id});
    return {ok: true};
}

/**
 * Quraşdırıcını başsız keçir (cihaz «installer» vəziyyətində olmalıdır). Linux üçün answers:
 *   {hostname, user, pass, fullName?, iface?, mode?: "static"|"dhcp"|"none", addr?: "ip/len", gw?, dns?: "a, b", search?,
 *    disk?: arrayId, scheme?: "guided"|"lvm"|"manual", parts?: {boot, root, swap, var}, ssh?: true, sets?: ["web","database","dhcp","dns","files"], mirror?}
 * vHost üçün: {pass, disk?}.  → {ok, state} | {ok:false, error, page, detail}
 */
export function install(lab, devId, answers = {}) {
    const dev = ensure(lab, lab.dev(devId));
    if (!dev || dev.os.state !== "installer" || !dev.os.installer) return fail("not-installer", "Cihaz quraşdırıcı ekranında deyil (ISO qoş, yandır, fastForward et).");
    const iso = dev.os.installer.iso;
    if (dev.os.installer.running || dev.os.installer.done) return fail("busy", "Quraşdırma artıq gedir və ya bitib.");
    if (iso === "vhost-8") openVhostInstaller(lab, dev); else openLinuxInstaller(lab, dev);      // sehrbazı əvvəldən başla
    const inst = dev.os.installer, st = inst.st, ctx = {lab, dev};
    const def = iso === "vhost-8" ? VHOST_INSTALLER : LINUX_INSTALLER;
    const act = id => tuiInput(def, st, ctx, {action: id});
    const stuck = page => fail("stuck", st.error || (st.dialog ? st.dialog.lines.join(" ") : `«${page}» addımı keçilmədi`));
    const step = (page, values) => {
        if (st.page !== page) return null;
        const missed = fill(def, st, ctx, values || {});
        if (missed.length) return fail("bad-answer", `«${page}» addımında dəyər qəbul olunmadı: ${missed.join(", ")}`);
        act("next");
        return null;
    };
    if (iso === "vhost-8") {
        for (const p of ["welcome", "eula"]) step(p);
        step("disk", answers.disk ? {disk: answers.disk} : {});
        if (st.page === "disk") return {...stuck("disk"), page: "disk"};
        step("kb");
        step("pass", {pass: answers.pass || "", pass2: answers.pass || ""});
        if (st.page !== "confirm") return {...stuck(st.page), page: st.page};
        if (!act("install") || st.page !== "install") return {...fail("compat", compatErrors(dev).join(" ")), page: "confirm"};
    } else {
        const a = answers;
        const mode = a.mode || (a.addr ? "static" : "dhcp");
        step("lang"); step("kb");
        const bad = (page, missed) => (missed.length ? {...fail("bad-answer", `«${page}» addımında dəyər qəbul olunmadı: ${missed.join(", ")}`), page} : null);
        let e = bad("net", fill(def, st, ctx, a.iface ? {iface: a.iface, mode} : {mode}));
        if (!e && mode === "static") e = bad("net", fill(def, st, ctx, {addr: a.addr || "", gw: a.gw || "", dns: Array.isArray(a.dns) ? a.dns.join(", ") : a.dns || "", search: a.search || ""}));
        if (e) return e;
        act("next");
        if (st.dialog?.id === "dhcpfail") tuiInput(def, st, ctx, {action: "skip"});
        if (st.page === "net") return {...stuck("net"), page: "net"};
        step("mirror", a.mirror ? {mirror: a.mirror} : {});
        if (st.dialog?.id === "offline") tuiInput(def, st, ctx, {action: "offline"});
        if (st.page !== "storage") return {...stuck("mirror"), page: "mirror"};
        const scheme = a.scheme || "guided", p = a.parts || {};
        e = bad("storage", fill(def, st, ctx, a.disk ? {disk: a.disk, scheme} : {scheme}));
        if (!e && scheme === "manual") e = bad("storage", fill(def, st, ctx, {pBoot: String(p.boot ?? 2), pRoot: p.root === undefined ? "" : String(p.root), pSwap: String(p.swap ?? 4), pVar: String(p.var ?? 0)}));
        if (e) return e;
        act("next");
        if (st.dialog?.id === "destroy") tuiInput(def, st, ctx, {action: "yes"});
        if (st.page !== "profile") return {...stuck("storage"), page: "storage"};
        step("profile", {fullName: a.fullName || "", hostname: a.hostname || "", user: a.user || "", pass: a.pass || "", pass2: a.pass2 ?? a.pass ?? ""});
        if (st.page !== "ssh") return {...stuck("profile"), page: "profile"};
        step("ssh", {ssh: a.ssh !== false});
        const sets = {};
        for (const s of PACKAGE_SETS) sets[`set_${s.id}`] = (a.sets || []).includes(s.id);
        step("pkgs", sets);
        if (st.page !== "summary") return {...stuck(st.page), page: st.page};
        act("install");
    }
    const ff = fastForward(lab, devId);
    if (!dev.os.installer?.done) return fail("install-failed", "Quraşdırma tamamlanmadı.");
    return {ok: true, state: ff.state, media: mediaOf(dev)};
}
