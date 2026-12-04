// SERVER — «vHost» hipervizoru: host resursları, virtual maşınlar (kind "vm" cihazları, place.host = serverId),
// virtual kommutatorlar + port qrupları (cfg.vswitches; VM portunda vnet:{vswitch, group}) və snapshot-lar.
// Limitlər realdır: bir VM-in vCPU-su hostun məntiqi nüvələrindən, RAM-ı host RAM-ından çox ola bilməz; işə salınan
// VM-lərin RAM cəmi host RAM-ına sığmalıdır; disklər datastore-a sığmalıdır. Overcommit — xəbərdarlıqdır.
import {ensure, logicalCpus, ISOS, setMedia} from "./hw.js";
import {halt, startPost, machineUp} from "./boot.js";
import {syncServices} from "./services.js";
import {clearNet, dhcp} from "./netcfg.js";
import {nics, ipValid, sameSubnet, hostIpError} from "./util.js";

export const HV = {name: "vHost", version: "8.0.2", build: "20261204", reserveGB: 2, minCores: 2, minRamGB: 4, overcommit: 4};
const fail = (error, detail) => ({ok: false, error, detail});

export const isHv = dev => !!dev && dev.kind === "server" && dev.os?.distro === "vhost";
export const hvRunning = dev => isHv(dev) && dev.os.state === "running";
export const vmsOf = (lab, hostId) => Object.values(lab.world.devices).filter(d => d.kind === "vm" && d.place?.host === hostId);

/** Quraşdırmadan əvvəl uyğunluq yoxlaması. → [səhv mətnləri] */
export function compatErrors(dev) {
    const out = [];
    if (!dev.hw.bios.vt) out.push("Hardware virtualization is not enabled in the BIOS (Virtualization Extensions: Disabled).");
    if (dev.hw.cpu.sockets * dev.hw.cpu.cores < HV.minCores) out.push(`This host has ${dev.hw.cpu.sockets * dev.hw.cpu.cores} CPU core(s); at least ${HV.minCores} are required.`);
    if (dev.hw.ramGB < HV.minRamGB) out.push(`This host has ${dev.hw.ramGB} GB of memory; at least ${HV.minRamGB} GB is required.`);
    return out;
}

export function installVhost(lab, dev, {vol, pass}, wipe) {
    const os = dev.os;
    wipe(dev);
    const arr = dev.hw.raid.arrays.find(a => a.id === vol);
    const nic = nics(dev)[0];
    Object.assign(os, {
        distro: "vhost", version: HV.version, hostname: "localhost", users: [{name: "root", sudo: true, pass, uid: 0}], packages: [], units: {}, files: {}, mounts: [],
        installed: {distro: "vhost", version: HV.version, vol, mode: dev.hw.boot.mode},
        hv: {mgmt: {port: nic?.id || "", dhcp: true, ip: "", mask: 0, gateway: "", vlan: 0, dns: []}, datastore: {name: "datastore1", sizeGB: Math.max(1, (arr?.sizeGB || 0) - 8)}, ssh: false, snaps: {}},
    });
    dev.cfg.vswitches = [{id: "vs0", name: "vSwitch0", uplinks: nic ? [nic.id] : [], groups: [{name: "Management Network", vlan: 0}, {name: "VM Network", vlan: 0}]}];
    lab.log(`${dev.name}: vHost ${HV.version} hipervizoru quraşdırıldı`, {dev: dev.id});
}

/** İdarəetmə şəbəkəsini (mgmt) hostun portuna tətbiq edir. */
export function applyMgmt(lab, dev) {
    const m = dev.os.hv.mgmt;
    clearNet(lab, dev);
    const port = nics(dev).find(p => p.id === m.port);
    if (!port) return;
    if (m.dhcp) {
        const res = dhcp(lab, dev, port);
        m.ip = res.ok ? port.l3.ip : ""; m.mask = res.ok ? port.l3.mask : 0;
        if (res.ok) m.gateway = dev.cfg.gateway || "";
    } else if (m.ip) {
        port.l3.ip = m.ip; port.l3.mask = m.mask; port.l3.dhcp = false;
        dev.cfg.gateway = m.gateway || "";
        dev.cfg.dns = [...(m.dns || [])];
    }
    if (m.vlan) port.l3.vlan = m.vlan; else delete port.l3.vlan;
    for (const vs of dev.cfg.vswitches || []) for (const g of vs.groups || []) if (g.name === "Management Network") g.vlan = m.vlan || 0;
}

/** → null | səhv mətni */
export function setMgmt(lab, dev, {port, dhcp: useDhcp, ip, mask, gateway, vlan, dns} = {}) {
    const m = dev.os.hv.mgmt;
    if (port !== undefined) { if (!nics(dev).some(p => p.id === port)) return `Network adapter ${port} not found`; m.port = port; }
    if (vlan !== undefined) { const v = Number(vlan) || 0; if (v < 0 || v > 4094) return "VLAN ID must be 0-4094 (0 = none)"; m.vlan = v; }
    if (useDhcp !== undefined) m.dhcp = !!useDhcp;
    if (!m.dhcp) {
        const nip = ip ?? m.ip, nmask = Number(mask ?? m.mask), ngw = gateway ?? m.gateway;
        const err = hostIpError(nip, nmask);
        if (err) return `IPv4 address ${nip || "(empty)"} ${err}`;
        if (ngw && (!ipValid(ngw) || !sameSubnet(ngw, nip, nmask))) return "Default gateway must be in the management subnet";
        m.ip = nip; m.mask = nmask; m.gateway = ngw || "";
        if (dns !== undefined) m.dns = [].concat(dns).filter(ipValid);
    }
    if (dev.os.state === "running") { applyMgmt(lab, dev); syncServices(lab, dev); }
    return null;
}

export function bootVhost(lab, dev) {
    const os = dev.os;
    os.state = "running"; os.boot = null; os.live = null; os.ui = null;
    os.bootId = (os.bootId || 0) + 1;
    os.upSince = lab.world.clock;
    dev.cfg.hostname = os.hostname;
    for (const port of nics(dev)) port.admin = true;
    applyMgmt(lab, dev);
    syncServices(lab, dev);
    for (const vm of vmsOf(lab, dev.id)) if (vm.hw?.autostart) { vm.power.on = true; }
    lab.log(`${dev.name}: vHost hipervizoru işə düşdü${os.hv.mgmt.ip ? ` — idarəetmə ünvanı ${os.hv.mgmt.ip}` : " — idarəetmə ünvanı yoxdur"}`, {dev: dev.id});
}

/** Host sönəndə bütün VM-lər də sönür. */
export function haltVms(lab, host) {
    for (const vm of vmsOf(lab, host.id)) {
        ensure(lab, vm);
        if (vm.os.state !== "off") halt(lab, vm);
        vm.power.on = false;
    }
}
/** Datastore itəndə VM-lər də itir. */
export function destroyVms(lab, host) {
    for (const vm of vmsOf(lab, host.id)) lab.remove(vm.id);
}

export function stats(lab, host) {
    const vms = vmsOf(lab, host.id);
    const on = vms.filter(v => v.power.on);
    const logical = logicalCpus(host);
    const sum = (list, f) => list.reduce((a, v) => a + f(v), 0);
    const dsUsed = sum(vms, v => v.hw.raid.arrays[0]?.sizeGB || 0);
    return {
        cpu: {logical, alloc: sum(vms, v => v.hw.cpu.cores), running: sum(on, v => v.hw.cpu.cores)},
        ram: {totalGB: host.hw.ramGB, reserveGB: HV.reserveGB, allocGB: sum(vms, v => v.hw.ramGB), runningGB: sum(on, v => v.hw.ramGB), freeGB: host.hw.ramGB - HV.reserveGB - sum(on, v => v.hw.ramGB)},
        ds: {name: host.os.hv.datastore.name, sizeGB: host.os.hv.datastore.sizeGB, usedGB: dsUsed, freeGB: host.os.hv.datastore.sizeGB - dsUsed},
        vms: vms.length, running: on.length,
    };
}

function findGroup(host, vswitch, group) {
    // kommutator göstərilməyibsə port qrupu adına görə bütün kommutatorlarda axtarılır (adlar host daxilində unikaldır)
    const vs = (host.cfg.vswitches || []).find(v => (vswitch ? v.id === vswitch || v.name === vswitch : v.groups.some(x => x.name === group)));
    const g = vs?.groups.find(x => x.name === group);
    return vs && g ? {vs, g} : null;
}

export const vm = {
    /** opts: {name, vcpu, ramGB, diskGB, vswitch?, group?, iso?, autostart?} → {ok, vm, warn:[...]} | {ok:false, error, detail} */
    create(lab, hostId, opts = {}) {
        const host = lab.dev(hostId);
        if (!hvRunning(host)) return fail("host-down", "Host işləmir və ya vHost quraşdırılmayıb.");
        const name = String(opts.name || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(name)) return fail("bad-name", "VM adı hərf/rəqəmlə başlamalı, yalnız hərf, rəqəm, «-», «_», «.» olmalıdır.");
        if (vmsOf(lab, hostId).some(v => v.name === name)) return fail("name-exists", `«${name}» adlı VM artıq var.`);
        const st = stats(lab, host);
        const vcpu = Math.floor(Number(opts.vcpu ?? 1)), ramGB = Number(opts.ramGB ?? 2), diskGB = Number(opts.diskGB ?? 20);
        if (!(vcpu >= 1)) return fail("bad-vcpu", "vCPU sayı ən azı 1 olmalıdır.");
        if (vcpu > st.cpu.logical) return fail("vcpu-limit", `Bir VM-ə hostun məntiqi nüvələrindən (${st.cpu.logical}) çox vCPU vermək olmaz.`);
        if (!(ramGB >= 0.5)) return fail("bad-ram", "RAM ən azı 0,5 GB olmalıdır.");
        if (ramGB > st.ram.totalGB - HV.reserveGB) return fail("ram-limit", `VM-in RAM-ı hostun istifadə edilə bilən yaddaşından (${st.ram.totalGB - HV.reserveGB} GB) çox ola bilməz.`);
        if (!(diskGB >= 1)) return fail("bad-disk", "Disk ən azı 1 GB olmalıdır.");
        if (diskGB > st.ds.freeGB) return fail("disk-full", `Datastore-da yer çatmır: tələb ${diskGB} GB, boş ${st.ds.freeGB} GB.`);
        const grName = opts.group || "VM Network";
        const net = findGroup(host, opts.vswitch, grName);
        if (!net) return fail("no-portgroup", `«${grName}» port qrupu tapılmadı.`);
        if (opts.iso && !ISOS[opts.iso]) return fail("bad-iso", "Belə ISO yoxdur.");
        const dev = lab.add("vm", {name});
        dev.place.host = hostId;
        dev.hw = {
            cpu: {sockets: 1, cores: vcpu}, ramGB, bays: [], virtual: true, media: opts.iso || null, autostart: !!opts.autostart,
            raid: {arrays: [{id: "vd0", name: "Virtual disk", level: "vdisk", disks: [], sizeGB: diskGB, state: "optimal", progress: 100, members: {}, lost: []}], spares: []},
            boot: {order: ["cd", "disk", "pxe"], mode: "uefi"}, bios: {vt: false, ht: false, rtcOffset: host.hw.bios.rtcOffset || 0},
        };
        dev.power.on = false;
        dev.ports[0].vnet = {vswitch: net.vs.id, group: net.g.name};
        ensure(lab, dev);
        const warn = [];
        if ((st.cpu.alloc + vcpu) / st.cpu.logical > HV.overcommit) warn.push(`CPU overcommit: ${st.cpu.alloc + vcpu} vCPU / ${st.cpu.logical} məntiqi nüvə (> ${HV.overcommit}:1) — performans düşəcək.`);
        if (st.ram.allocGB + ramGB > st.ram.totalGB - HV.reserveGB) warn.push(`RAM overcommit: ayrılmış ${st.ram.allocGB + ramGB} GB > mövcud ${st.ram.totalGB - HV.reserveGB} GB — bütün VM-ləri eyni vaxtda işə salmaq olmayacaq.`);
        lab.log(`${host.name}: «${name}» VM yaradıldı (${vcpu} vCPU, ${ramGB} GB RAM, ${diskGB} GB disk)`, {dev: host.id});
        lab.changed("vm-add", {dev: dev.id, host: hostId});
        return {ok: true, vm: dev, warn};
    },
    start(lab, vmId) {
        const dev = lab.dev(vmId), host = lab.dev(dev?.place?.host);
        if (!dev || dev.kind !== "vm") return fail("no-vm", "VM tapılmadı.");
        if (!hvRunning(host)) return fail("host-down", "Host işləmir.");
        if (dev.power.on && dev.os.state !== "off") return {ok: true, already: true};
        const st = stats(lab, host);
        if (dev.hw.ramGB > st.ram.freeGB) return fail("no-memory", `Yaddaş çatmır (Insufficient memory resources): tələb ${dev.hw.ramGB} GB, boş ${Math.max(0, st.ram.freeGB)} GB.`);
        dev.power.on = true;
        if (machineUp(lab, dev)) startPost(lab, dev);
        lab.changed("vm", {dev: dev.id});
        return {ok: true};
    },
    stop(lab, vmId) {
        const dev = lab.dev(vmId);
        if (!dev || dev.kind !== "vm") return fail("no-vm", "VM tapılmadı.");
        if (dev.os.state !== "off") halt(lab, dev);
        dev.power.on = false;
        lab.changed("vm", {dev: dev.id});
        return {ok: true};
    },
    reset(lab, vmId) {
        const dev = lab.dev(vmId);
        if (!dev || dev.kind !== "vm" || !machineUp(lab, dev)) return fail("vm-off", "VM işləmir.");
        halt(lab, dev); startPost(lab, dev);
        lab.changed("vm", {dev: dev.id});
        return {ok: true};
    },
    delete(lab, vmId) {
        const dev = lab.dev(vmId), host = lab.dev(dev?.place?.host);
        if (!dev || dev.kind !== "vm") return fail("no-vm", "VM tapılmadı.");
        if (dev.power.on && dev.os.state !== "off") return fail("vm-on", "İşləyən VM silinə bilməz — əvvəlcə söndürün.");
        if (host?.os?.hv?.snaps) delete host.os.hv.snaps[vmId];
        lab.remove(vmId);
        return {ok: true};
    },
    /** opts: {vcpu, ramGB, vswitch, group, autostart} — vCPU/RAM yalnız sönülü VM-də dəyişir. */
    set(lab, vmId, opts = {}) {
        const dev = lab.dev(vmId), host = lab.dev(dev?.place?.host);
        if (!dev || dev.kind !== "vm" || !host) return fail("no-vm", "VM tapılmadı.");
        if ((opts.vcpu !== undefined || opts.ramGB !== undefined) && dev.power.on) return fail("vm-on", "vCPU/RAM dəyişmək üçün VM-i söndürün.");
        const st = stats(lab, host);
        if (opts.vcpu !== undefined) { if (!(opts.vcpu >= 1) || opts.vcpu > st.cpu.logical) return fail("vcpu-limit", `vCPU 1–${st.cpu.logical} aralığında olmalıdır.`); dev.hw.cpu.cores = Math.floor(opts.vcpu); }
        if (opts.ramGB !== undefined) { if (!(opts.ramGB >= 0.5) || opts.ramGB > st.ram.totalGB - HV.reserveGB) return fail("ram-limit", `RAM 0,5–${st.ram.totalGB - HV.reserveGB} GB aralığında olmalıdır.`); dev.hw.ramGB = Number(opts.ramGB); }
        if (opts.group !== undefined || opts.vswitch !== undefined) {
            const net = findGroup(host, opts.vswitch, opts.group || dev.ports[0].vnet?.group);
            if (!net) return fail("no-portgroup", "Port qrupu tapılmadı.");
            dev.ports[0].vnet = {vswitch: net.vs.id, group: net.g.name};
        }
        if (opts.autostart !== undefined) dev.hw.autostart = !!opts.autostart;
        lab.changed("vm", {dev: dev.id});
        return {ok: true};
    },
    mount(lab, vmId, iso) {
        const dev = lab.dev(vmId);
        if (!dev || dev.kind !== "vm") return fail("no-vm", "VM tapılmadı.");
        if (iso && !ISOS[iso]) return fail("bad-iso", "Belə ISO yoxdur.");
        setMedia(dev, iso || null);
        lab.changed("vm", {dev: dev.id});
        return {ok: true};
    },
    snapshot(lab, vmId, name) {
        const dev = lab.dev(vmId), host = lab.dev(dev?.place?.host);
        if (!dev || dev.kind !== "vm" || !host?.os?.hv) return fail("no-vm", "VM tapılmadı.");
        const list = (host.os.hv.snaps[vmId] = host.os.hv.snaps[vmId] || []);
        const id = `snap${(list[list.length - 1]?.n || 0) + 1}`;
        list.push({id, n: (list[list.length - 1]?.n || 0) + 1, name: String(name || id).slice(0, 40), t: lab.world.clock,
            state: structuredClone({os: dev.os, cfg: dev.cfg, services: dev.services, hw: dev.hw, l3: dev.ports.map(p => p.l3), on: dev.power.on})});
        lab.changed("vm", {dev: dev.id});
        return {ok: true, id};
    },
    revert(lab, vmId, snapId) {
        const dev = lab.dev(vmId), host = lab.dev(dev?.place?.host);
        const snap = host?.os?.hv?.snaps[vmId]?.find(s => s.id === snapId);
        if (!dev || !snap) return fail("no-snapshot", "Snapshot tapılmadı.");
        const s = structuredClone(snap.state);
        const bootId = (dev.os.bootId || 0) + 1;
        dev.os = s.os; dev.cfg = s.cfg; dev.services = s.services; dev.hw = s.hw;
        dev.os.bootId = bootId;
        dev.ports.forEach((p, i) => { if (s.l3[i]) p.l3 = s.l3[i]; });
        dev.power.on = s.on;
        ensure(lab, dev);
        lab.log(`${host.name}: «${dev.name}» VM «${snap.name}» snapshot-una qaytarıldı`, {dev: host.id});
        lab.changed("vm", {dev: dev.id});
        return {ok: true};
    },
    removeSnapshot(lab, vmId, snapId) {
        const dev = lab.dev(vmId), host = lab.dev(dev?.place?.host);
        const list = host?.os?.hv?.snaps[vmId];
        if (!list) return fail("no-snapshot", "Snapshot tapılmadı.");
        host.os.hv.snaps[vmId] = list.filter(s => s.id !== snapId);
        lab.changed("vm", {dev: vmId});
        return {ok: true};
    },
    list: (lab, hostId) => vmsOf(lab, hostId),
    snapshots: (lab, vmId) => (lab.dev(lab.dev(vmId)?.place?.host)?.os?.hv?.snaps[vmId] || []).map(s => ({id: s.id, name: s.name, t: s.t})),
};

export const vswitch = {
    list: (lab, hostId) => lab.dev(hostId)?.cfg.vswitches || [],
    create(lab, hostId, {name, uplinks = []} = {}) {
        const host = lab.dev(hostId);
        if (!isHv(host)) return fail("host-down", "vHost quraşdırılmayıb.");
        const list = host.cfg.vswitches;
        const nm = String(name || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,31}$/.test(nm)) return fail("bad-name", "Virtual kommutator adı düzgün deyil.");
        if (list.some(v => v.name === nm)) return fail("name-exists", "Bu adda virtual kommutator var.");
        const err = checkUplinks(host, uplinks, null);
        if (err) return err;
        let n = 0;
        while (list.some(v => v.id === `vs${n}`)) n++;
        const vs = {id: `vs${n}`, name: nm, uplinks: [...uplinks], groups: []};
        list.push(vs);
        lab.changed("vswitch", {dev: hostId});
        return {ok: true, vswitch: vs};
    },
    setUplinks(lab, hostId, vsId, uplinks) {
        const host = lab.dev(hostId), vs = host?.cfg.vswitches?.find(v => v.id === vsId);
        if (!vs) return fail("no-vswitch", "Virtual kommutator tapılmadı.");
        const err = checkUplinks(host, uplinks, vsId);
        if (err) return err;
        vs.uplinks = [...uplinks];
        lab.changed("vswitch", {dev: hostId});
        return {ok: true};
    },
    remove(lab, hostId, vsId) {
        const host = lab.dev(hostId), list = host?.cfg.vswitches || [];
        const vs = list.find(v => v.id === vsId);
        if (!vs) return fail("no-vswitch", "Virtual kommutator tapılmadı.");
        if (vs.groups.some(g => g.name === "Management Network")) return fail("mgmt", "İdarəetmə şəbəkəsi olan kommutator silinə bilməz.");
        if (vmsOf(lab, hostId).some(v => v.ports[0].vnet?.vswitch === vsId)) return fail("in-use", "Bu kommutatora qoşulmuş VM var.");
        host.cfg.vswitches = list.filter(v => v.id !== vsId);
        lab.changed("vswitch", {dev: hostId});
        return {ok: true};
    },
    addGroup(lab, hostId, vsId, {name, vlan = 0} = {}) {
        const host = lab.dev(hostId), vs = host?.cfg.vswitches?.find(v => v.id === vsId);
        if (!vs) return fail("no-vswitch", "Virtual kommutator tapılmadı.");
        const nm = String(name || "").trim(), id = Number(vlan);
        if (!nm || nm.length > 40) return fail("bad-name", "Port qrupunun adı boş ola bilməz.");
        if (host.cfg.vswitches.some(v => v.groups.some(g => g.name === nm))) return fail("name-exists", "Bu adda port qrupu var.");
        if (!Number.isInteger(id) || id < 0 || id > 4094) return fail("bad-vlan", "VLAN ID 0–4094 aralığında olmalıdır (0 = teqsiz).");
        vs.groups.push({name: nm, vlan: id});
        lab.changed("vswitch", {dev: hostId});
        return {ok: true};
    },
    removeGroup(lab, hostId, vsId, name) {
        const host = lab.dev(hostId), vs = host?.cfg.vswitches?.find(v => v.id === vsId);
        if (!vs) return fail("no-vswitch", "Virtual kommutator tapılmadı.");
        if (name === "Management Network") return fail("mgmt", "İdarəetmə port qrupu silinə bilməz.");
        if (vmsOf(lab, hostId).some(v => v.ports[0].vnet?.group === name)) return fail("in-use", "Bu port qrupuna qoşulmuş VM var.");
        vs.groups = vs.groups.filter(g => g.name !== name);
        lab.changed("vswitch", {dev: hostId});
        return {ok: true};
    },
};

function checkUplinks(host, uplinks, selfId) {
    const ids = nics(host).map(p => p.id);
    for (const u of uplinks) {
        if (!ids.includes(u)) return fail("no-nic", `${u} adlı fiziki adapter yoxdur.`);
        if (host.cfg.vswitches.some(v => v.id !== selfId && v.uplinks.includes(u))) return fail("uplink-used", `${u} artıq başqa virtual kommutatorun uplink-idir.`);
    }
    return null;
}
