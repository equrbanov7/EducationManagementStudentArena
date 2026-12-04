// SERVER — rack serverləri: çılpaq dəmirdən işləyən xidmətlərə qədər. `install(lab)` → `lab.server`.
//
// lab.server API (hamısı sinxron; dünya dəyişəndə lab.changed çağırılır):
//   power(devId, "on"|"off"|"reset")            screen(devId) → ScreenModel        text(devId) → ekranın düz mətni
//   input(devId, action)                        — klaviatura: {key:"f2"|"up"|"enter"|…} | {text} | {set,id} | {action:id}
//   shell(devId, {user?, fresh?}) → Session     sh(devId, lines, {user?}) → [çıxışlar]   (parolsuz, root kimi — skriptlər üçün)
//   writeFile(devId, path, text) / readFile(devId, path)
//   fastForward(devId)                          — POST/quraşdırma/boot/rebuild bitənə qədər
//   provision(devId, spec) / install(devId, answers) / bios.get|set    — bax script.js
//   raid.create|remove|spare|fail|replace|list|capacity|validate       disk.insert|pull|set
//   bmc.info|reach|login|power|mount|eject|bootOnce|setNetwork|setPassword|clearSel|isos
//   vm.create|start|stop|reset|delete|set|mount|snapshot|revert|removeSnapshot|list|snapshots
//   vswitch.list|create|setUplinks|remove|addGroup|removeGroup         hv.stats|setMgmt|compat
//   fault(devId, type, opts)                    — bax faults.js (nasazlıq cədvəli)
// Sessiya növü "linux" (lab.cli(devId) → konsol; giriş tələb edir). Yoxlamalar: os, raid, service, vm, user, disk, bmc.
import {ensure, ISOS, VM_MODEL, insertDisk, pullDisk, setDisks, mediaOf} from "./hw.js";
import * as R from "./raid.js";
import * as B from "./boot.js";
import {input as tuiInput, toText} from "./tui.js";
import {openBios, openBootMenu, biosDraft} from "./setup_bios.js";
import {openRaid} from "./setup_raid.js";
import {openLinuxInstaller, linuxInstallerTick} from "./installer_linux.js";
import {openVhostInstaller, vhostInstallerTick, openDcui} from "./vhost_setup.js";
import {bootLinux, bootRescue, haltOs} from "./runtime.js";
import {vm, vswitch, bootVhost, haltVms, destroyVms, stats, setMgmt, compatErrors, isHv, HV} from "./vhost.js";
import {screen, activeTui} from "./screens.js";
import {createShell} from "./shell.js";
import {bmc, tick as bmcTick} from "./bmc.js";
import {syncServices, refreshPages} from "./services.js";
import {registerChecks} from "./checks.js";
import {fault} from "./faults.js";
import {fastForward, provision, install as scriptInstall, biosSet} from "./script.js";
import {PACKAGES} from "./osdata.js";
import {sshdConf} from "./svcconf.js";
import {isHostDev, nics} from "./util.js";

export {capacity as raidCapacity, validate as raidValidate, LEVELS as RAID_LEVELS} from "./raid.js";
export {toText as screenText} from "./tui.js";
export {parseNetplan, parseYaml} from "./netcfg.js";

export function install(lab) {
    if (lab.server) return lab.server;
    if (!lab.models.vm) lab.registerModels({vm: VM_MODEL});

    Object.assign(B.hooks, {
        openSetup(lab_, dev, app) { if (app === "bios") openBios(lab, dev); else if (app === "raid") openRaid(lab, dev); else openBootMenu(lab, dev); },
        launchIso(lab_, dev, iso) {
            const boots = ISOS[iso]?.boots;
            if (boots === "linux") openLinuxInstaller(lab, dev);
            else if (boots === "vhost") openVhostInstaller(lab, dev);
            else bootRescue(lab, dev);
        },
        bootOs(lab_, dev) { if (dev.os.installed?.distro === "vhost") bootVhost(lab, dev); else bootLinux(lab, dev); },
        halt(lab_, dev) { haltOs(lab, dev); if (dev.kind === "server") haltVms(lab, dev); },
        volumeLost(lab_, dev, failed) { if (isHv(dev) && failed.includes(dev.os.installed?.vol)) destroyVms(lab, dev); },
        installerTick(lab_, dev, dt) { return dev.os.installer?.iso === "vhost-8" ? vhostInstallerTick(lab, dev, dt) : linuxInstallerTick(lab, dev, dt); },
    });

    const get = devId => { const dev = lab.dev(devId); return dev && isHostDev(dev) ? ensure(lab, dev) : null; };
    const hosts = () => { const all = Object.values(lab.world.devices).filter(isHostDev); return [...all.filter(d => d.kind === "server"), ...all.filter(d => d.kind === "vm")]; };
    const touch = (dev, extra = {}) => lab.changed("server", {dev: dev.id, ...extra});
    const raidOp = (devId, fn) => {
        const dev = get(devId);
        if (!dev) return {ok: false, error: "no-device"};
        const res = fn(dev);
        const rec = R.reconcile(lab, dev);
        if (rec.failed.length) B.volumeLoss(lab, dev, rec.failed);
        touch(dev, {raid: true});
        return res;
    };

    /** Uzaqdan (ssh) açılan sessiya: lab.cli(devId, {fresh:true, via:"ssh", user?, password?, from?}). Giriş mümkün deyilsə closed:true. */
    function remoteShell(dev, opts) {
        const refuse = lines => ({kind: "linux", closed: true, banner: () => lines, prompt: () => "", exec: () => ({lines: [], closed: true}), complete: line => ({line, options: []})});
        const ip = nics(dev).find(p => p.l3.ip)?.l3.ip || dev.name;
        const sshUp = dev.os.state === "running" && dev.os.distro === "linux" && !dev.os.live && !!dev.os.units.ssh?.active;
        if (opts.via === "telnet" || !sshUp) return refuse([`${opts.via === "telnet" ? "telnet" : "ssh"}: connect to host ${ip} port ${opts.via === "telnet" ? 23 : 22}: Connection refused`]);
        if (!sshdConf(dev.os.files).passAuth) return refuse([`${opts.user || "user"}@${ip}: Permission denied (publickey).`]);
        if (opts.user === "root") return refuse([`root@${ip}: Permission denied (publickey,password).`]);
        const s = createShell(lab, dev, {remote: opts.from || opts.remote || "remote", user: opts.user, host: ip});
        if (opts.user && opts.password !== undefined) s.exec(String(opts.password));
        return s;
    }

    const tickState = {acc: 0, pending: false};
    const api = {
        isos: ISOS, packages: PACKAGES, hypervisor: HV,
        ensure: devId => get(devId),
        isHost: devOrId => isHostDev(typeof devOrId === "string" ? lab.dev(devOrId) : devOrId),
        power: (devId, action) => (get(devId) ? B.power(lab, devId, action) : {ok: false, error: "no-device"}),
        screen(devId) { const dev = get(devId); return dev ? screen(lab, dev) : {kind: "off", standby: false}; },
        text: devId => toText(api.screen(devId)),
        media: devId => { const dev = get(devId); return dev ? mediaOf(dev) : null; },
        input(devId, action) {
            const dev = get(devId);
            if (!dev || !action) return false;
            const os = dev.os;
            let done = false;
            const tui = activeTui(dev);
            if (os.state === "post") done = B.postKey(dev, action.key);
            else if (os.state === "no-boot") { if (action.key) { B.halt(lab, dev); B.startPost(lab, dev); done = true; } }
            else if (tui && tui.def) done = tuiInput(tui.def, tui.st, {lab, dev}, action);
            else if (os.state === "running" && os.distro === "vhost" && !os.live) {
                if (action.key === "f2") { openDcui(lab, dev, "menu"); done = true; }
                else if (action.key === "f12") { openDcui(lab, dev, "power"); done = true; }
            }
            if (done) touch(dev);
            return done;
        },
        /** {console:true} → serverin öz konsolu (tty1, lab.cli ilə eyni); {user} → parolsuz daxil olmuş; əks halda yeni uzaq sessiya (login tələb edir). */
        shell(devId, opts = {}) {
            const dev = get(devId);
            if (!dev) return null;
            if (opts.console) return lab.cli(devId);
            if (opts.user) { const s = createShell(lab, dev); s.loginAs(opts.user); return s; }
            return remoteShell(dev, {via: "ssh", ...opts});
        },
        /** Başsız icra: root (və ya opts.user) kimi parolsuz. → hər sətrin çıxış mətni */
        sh(devId, lines, opts = {}) {
            const dev = get(devId);
            if (!dev || dev.os.state !== "running") throw new Error(`server işləmir: ${devId} (vəziyyət: ${dev?.os.state || "?"})`);
            const s = createShell(lab, dev);
            if (!s.loginAs(opts.user || "root")) throw new Error(`istifadəçi yoxdur: ${opts.user}`);
            return [].concat(lines).map(line => (s.exec(line).lines || []).map(l => (typeof l === "string" ? l : l.text)).join("\n"));
        },
        writeFile(devId, path, text) { const dev = get(devId); if (!dev) return false; dev.os.files[path] = text; syncServices(lab, dev); touch(dev, {file: path}); return true; },
        readFile(devId, path) { const dev = get(devId); return dev ? dev.os.files[path] ?? null : null; },
        fastForward: (devId, max) => fastForward(lab, devId, max),
        provision: (devId, spec) => provision(lab, devId, spec),
        install: (devId, answers) => scriptInstall(lab, devId, answers),
        fault(devId, type, opts) { const dev = get(devId); return dev ? fault(lab, dev, type, opts) : {ok: false, error: "no-device"}; },
        bios: {
            get: devId => { const dev = get(devId); return dev ? biosDraft(lab, dev) : null; },
            set: (devId, opts) => biosSet(lab, devId, opts),
        },
        raid: {
            levels: R.LEVELS, capacity: R.capacity, validate: R.validate,
            list: devId => get(devId)?.hw.raid.arrays || [],
            free: devId => { const dev = get(devId); return dev ? R.freeSlots(dev) : []; },
            create: (devId, opts) => raidOp(devId, dev => R.create(lab, dev, opts)),
            remove: (devId, arrayId) => raidOp(devId, dev => { const res = R.remove(lab, dev, arrayId); if (res.ok) B.volumeLoss(lab, dev, [arrayId]); return res; }),
            spare: (devId, slot, on = true) => raidOp(devId, dev => R.setSpare(lab, dev, slot, on)),
            fail: (devId, slot) => raidOp(devId, dev => R.failDisk(lab, dev, slot)),
            replace: (devId, slot, opts) => raidOp(devId, dev => R.replaceDisk(lab, dev, slot, opts)),
            role: (devId, slot) => { const dev = get(devId); return dev ? R.diskRole(dev, slot) : null; },
        },
        disk: {
            insert: (devId, slot, opts) => raidOp(devId, dev => insertDisk(lab, dev, slot, opts)),
            pull: (devId, slot) => raidOp(devId, dev => pullDisk(lab, dev, slot)),
            set: (devId, list) => raidOp(devId, dev => { setDisks(lab, dev, list); return {ok: true}; }),
        },
        bmc: Object.fromEntries(Object.entries(bmc).map(([k, fn]) => [k, (...args) => fn(lab, ...args)])),
        vm: Object.fromEntries(Object.entries(vm).map(([k, fn]) => [k, (...args) => fn(lab, ...args)])),
        vswitch: Object.fromEntries(Object.entries(vswitch).map(([k, fn]) => [k, (...args) => fn(lab, ...args)])),
        hv: {
            stats: hostId => { const dev = get(hostId); return dev && isHv(dev) ? stats(lab, dev) : null; },
            setMgmt(hostId, opts) { const dev = get(hostId); if (!dev || !isHv(dev)) return {ok: false, error: "no-host"}; const err = setMgmt(lab, dev, opts); touch(dev); return err ? {ok: false, error: "invalid", detail: err} : {ok: true}; },
            compat: hostId => { const dev = get(hostId); return dev ? compatErrors(dev) : []; },
            running: hostId => { const dev = get(hostId); return !!dev && isHv(dev) && dev.os.state === "running"; },
        },
        /** Vaxtı irəli aparır (lab.onTick bunu çağırır). */
        tick(dt) {
            let hard = false;
            for (const dev of hosts()) {
                ensure(lab, dev);
                const before = `${dev.os.state}|${dev.os.boot?.phase}`;
                if (B.advance(lab, dev, dt)) tickState.pending = true;
                if (dev.kind === "server" && bmcTick(lab, dev, dt)) hard = true;
                if (before !== `${dev.os.state}|${dev.os.boot?.phase}`) hard = true;
            }
            // Vəziyyət keçidi dərhal bildirilir; POST/quraşdırma/rebuild irəliləyişi isə saniyədə ən çox ~10 dəfə
            // (hər kadrda lab.changed bütün UI-ni və mühərrik keşlərini yeniləyərdi).
            tickState.acc += dt;
            if (hard || (tickState.pending && tickState.acc >= 0.1)) { tickState.pending = false; tickState.acc = 0; lab.changed("server", {tick: true}); }
        },
    };

    lab.server = api;
    lab.sessions.register("linux", {match: dev => isHostDev(dev), create: (lab_, dev, opts = {}) => (opts.via || opts.remote ? remoteShell(ensure(lab, dev), opts) : createShell(lab, ensure(lab, dev)))});
    registerChecks(lab);
    lab.onTick(dt => api.tick(dt));

    // Qida dəyişikliyinə (düymə, PDU, kabel) dərhal reaksiya: söndürülən server tick gözləmədən «off» olur.
    let busy = false;
    lab.on("change", evt => {
        if (busy || evt?.kind === "server") return;
        busy = true;
        try {
            for (const dev of hosts()) {
                ensure(lab, dev);
                const up = B.machineUp(lab, dev);
                if ((!up && dev.os.state !== "off") || (up && dev.os.state === "off")) B.advance(lab, dev, 0);
                else if (dev.kind === "server" && dev.hw.bmc) syncServices(lab, dev);
                refreshPages(lab, dev);                                 // fayl qabıqdan kənar dəyişibsə də, veb-server diskdəkini verir
            }
        } finally { busy = false; }
    });
    return api;
}
