// İT laboratoriyası — L2 (kanal qatı): kadrın yayım domenində yayılması.
// `reach(snap, iface)` bir interfeysdən çıxan yayım (broadcast/ARP) kadrının hara çatdığını hesablayır:
// kommutatorlar (VLAN, trunk, STP), IP telefonun keçid portu, Wi-Fi nöqtəsi, hipervizorun virtual kommutatoru.
// Nəticə: {hits: Map<açar, yol>, entered: Map<"sw#vlan", girişPortu>, storm} — açarlar l3.js-dəki iface.key ilə eynidir.
//
// Mənbə (iface.l2) növləri:
//   {t:"port", dev, port, tag}            adi şəbəkə kartı / marşrutlaşdırılan port / alt-interfeys (tag = dot1q)
//   {t:"svi", dev, vlan}                  kommutatorun VLAN interfeysi
//   {t:"vnic", dev, port, host, vswitch, vlan}   virtual maşının adapteri
//   {t:"hv", dev, port, vswitch}          hipervizorun idarəetmə ünvanı (vSwitch uplink portunda)
//   {t:"wifi", dev, port, ap, tag}        Wi-Fi müştərisi
//   {t:"phone", dev, tag}                 IP telefonun öz hostu (səs VLAN-ı teqi ilə)
//   {t:"apmgmt", dev, port}               giriş nöqtəsinin idarəetmə ünvanı
import {memo, powered, liveness} from "./net_snapshot.js";
import {segments, l1Peer, DATA_MEDIA, endKey} from "./l1.js";
import {associations, wifiPortOf} from "./wifi.js";
import {stp, isSwitch, ingressVlan, egressTag} from "./net_stp.js";

export const portKey = (dev, port, tag) => `p|${dev}|${port}|${tag === null || tag === undefined ? "-" : tag}`;
export const sviKey = (dev, vlan) => `s|${dev}|${vlan}`;

const findPort = (dev, id) => dev?.ports.find(p => p.id === id) || null;

/** Telefon səs VLAN-ını kommutatordan öyrənir (LLDP-MED kimi): qonşu access portunda `voice` varsa — o teq. */
export function phoneVoiceTag(snap, phone) {
    const peer = l1Peer(snap, phone.id, "lan");
    if (!peer) return null;
    const dev = snap.world.devices[peer.dev], port = findPort(dev, peer.port);
    if (!isSwitch(dev) || !port?.l2 || port.l2.mode === "trunk") return null;
    return port.l2.voice ? Number(port.l2.voice) : null;
}

/** Serverin portu hansı virtual kommutatorun uplinkidir (yoxdursa null). */
export function vswitchOfUplink(dev, portId) {
    return (dev.cfg?.vswitches || []).find(vs => (vs.uplinks || []).includes(portId)) || null;
}

export function groupVlan(vs, groupName) {
    const group = (vs?.groups || []).find(g => g.name === groupName);
    return Number(group?.vlan) || 0;
}

/** Hostdakı virtual maşınların adapterləri: [{vm, port, vswitch, vlan}] */
export function vnicsOf(snap, host) {
    return memo(snap, `vnics|${host.id}`, () => {
        const out = [];
        for (const vm of Object.values(snap.world.devices)) {
            if (vm.place?.host !== host.id) continue;
            for (const port of vm.ports) {
                if (!port.vnet) continue;
                const vs = (host.cfg?.vswitches || []).find(v => v.id === port.vnet.vswitch || v.name === port.vnet.vswitch);
                if (vs) out.push({vm, port, vswitch: vs, vlan: groupVlan(vs, port.vnet.group)});
            }
        }
        return out;
    });
}

const cons = (prev, hop) => ({prev, hop});

/** Yol zəncirini massivə çevirir: [{dev, in, out, vlan}] */
export function pathOf(node) {
    const out = [];
    for (let n = node; n; n = n.prev) out.push(n.hop);
    return out.reverse();
}

function flood(snap, origin) {
    const world = snap.world, st = stp(snap), wifi = associations(snap);
    const res = {hits: new Map(), entered: new Map(), storm: false};
    const queue = [];
    const hit = (key, path) => { if (!res.hits.has(key)) res.hits.set(key, path); };
    const tx = (dev, portId, tag, path) => queue.push([dev, portId, tag, path]);

    function enterVlan(dev, vlan, inPort, path) {
        const key = `${dev.id}#${vlan}`;
        if (res.entered.has(key)) return;
        res.entered.set(key, inPort);
        if (st.loopSet.has(key)) res.storm = true;
        if (dev.cfg?.svis?.[vlan]) hit(sviKey(dev.id, vlan), path);
        for (const port of dev.ports) {
            if (port.id === inPort || !port.l2 || !DATA_MEDIA.has(port.media)) continue;
            if (st.blocked.has(endKey(dev.id, port.id))) continue;
            const tag = egressTag(dev, port, vlan);
            if (tag === undefined) continue;
            tx(dev, port.id, tag, cons(path, {dev: dev.id, in: inPort, out: port.id, vlan}));
        }
    }

    /** Virtual kommutatora kadr daxil olur: `fromVm` (VM-dən) və ya `inPort` (uplinkdən / hostun özündən). */
    function hvInject(host, vs, vlan, fromVm, inPort, path) {
        if (!liveness(snap, host).alive) return;
        const label = vs.name || vs.id, source = fromVm ? `vm:${fromVm}` : inPort;
        for (const nic of vnicsOf(snap, host)) {
            if (nic.vswitch !== vs || nic.vlan !== vlan || nic.vm.id === fromVm) continue;
            hit(portKey(nic.vm.id, nic.port.id, null), cons(path, {dev: host.id, in: source, out: `vm:${nic.vm.id}`, vlan: vlan || null, virtual: label}));
        }
        if (!fromVm) return;
        for (const up of vs.uplinks || []) hit(portKey(host.id, up, vlan || null), path);   // hostun öz (idarəetmə) interfeysi: eyni VLAN-dadırsa
        const active = (vs.uplinks || []).find(up => l1Peer(snap, host.id, up));
        if (active) tx(host, active, vlan || null, cons(path, {dev: host.id, in: source, out: active, vlan: vlan || null, virtual: label}));
    }

    function apInject(ap, tag, fromClient, path) {
        if (!powered(snap, ap)) return;
        const radio = wifiPortOf(ap), wired = ap.ports.find(p => DATA_MEDIA.has(p.media));
        for (const row of wifi.byAp.get(ap.id) || []) {
            const peer = wifi.byClient.get(row.dev);
            if (row.dev === fromClient || peer.tag !== tag) continue;
            if (fromClient && (peer.isolate || wifi.byClient.get(fromClient).isolate)) continue;   // müştəri izolyasiyası
            const client = world.devices[row.dev];
            hit(portKey(client.id, wifiPortOf(client).id, null), cons(path, {dev: ap.id, in: fromClient ? radio.id : wired?.id, out: radio.id, vlan: tag, wifi: row.ssid}));
        }
        if (fromClient && wired) {
            if (tag === null) hit(portKey(ap.id, wired.id, null), path);
            tx(ap, wired.id, tag, cons(path, {dev: ap.id, in: radio.id, out: wired.id, vlan: tag, wifi: wifi.byClient.get(fromClient).ssid}));
        }
    }

    function receive(dev, portId, tag, path) {
        const port = findPort(dev, portId);
        if (!port) return;
        if (isSwitch(dev)) {
            if (!port.l2) { hit(portKey(dev.id, portId, tag), path); return; }
            if (st.blocked.has(endKey(dev.id, portId))) return;
            const c = ingressVlan(dev, port, tag);
            if (!c.drop) enterVlan(dev, c.vlan, portId, path);
            return;
        }
        if (dev.kind === "phone") {
            const mark = `${dev.id}|${portId}|${tag}`;
            if (res.entered.has(mark)) return;                 // telefonlar zənciri dövrə yaratsa belə bir dəfə keçir
            res.entered.set(mark, portId);
            hit(portKey(dev.id, "lan", tag), path);
            const other = portId === "lan" ? "pc" : "lan";
            if (portId === "pc" || tag === null) tx(dev, other, tag, cons(path, {dev: dev.id, in: portId, out: other, vlan: tag}));
            return;
        }
        if (dev.kind === "ap") {
            hit(portKey(dev.id, portId, tag), path);
            apInject(dev, tag, null, path);
            return;
        }
        const vs = vswitchOfUplink(dev, portId);
        if (vs) hvInject(dev, vs, tag === null ? 0 : Number(tag), null, portId, path);
        hit(portKey(dev.id, portId, tag), path);
    }

    const o = origin, dev = world.devices[o.dev];
    if (!dev) return res;
    if (o.t === "port") tx(dev, o.port, o.tag ?? null, null);
    else if (o.t === "svi") enterVlan(dev, Number(o.vlan), null, null);
    else if (o.t === "vnic") {
        const host = world.devices[o.host];
        const vs = (host?.cfg?.vswitches || []).find(v => v.id === o.vswitch || v.name === o.vswitch);
        if (host && vs) hvInject(host, vs, Number(o.vlan) || 0, dev.id, null, null);
    } else if (o.t === "hv") {
        const vs = vswitchOfUplink(dev, o.port);
        const tag = Number(o.tag) || null;                     // idarəetmə interfeysi VLAN teqlidirsə, kadr uplinkdən teqli çıxır
        if (vs) hvInject(dev, vs, tag || 0, null, o.port, null);
        tx(dev, o.port, tag, null);
    } else if (o.t === "wifi") {
        const ap = world.devices[o.ap];
        if (ap) apInject(ap, o.tag ?? null, dev.id, null);
    } else if (o.t === "phone") {
        tx(dev, "lan", o.tag ?? null, null);
        if ((o.tag ?? null) === null) tx(dev, "pc", null, null);
    } else if (o.t === "apmgmt") {
        apInject(dev, null, null, null);
        tx(dev, o.port, null, null);
    }
    for (let i = 0; i < queue.length; i++) {
        const [fromDev, portId, tag, path] = queue[i];
        const peer = l1Peer(snap, fromDev.id, portId);
        if (peer) receive(world.devices[peer.dev], peer.port, tag, path);
    }
    return res;
}

/** Interfeysdən çıxan yayım kadrının çatdığı yerlər (görüntü daxilində keşlənir). */
export function reach(snap, iface) {
    return memo(snap, `reach|${iface.key}`, () => flood(snap, iface.l2));
}

/** İstənilən mənbə təsviri üçün (keşsiz) — diaqnostika və testlər. */
export function floodFrom(snap, origin) { return flood(snap, origin); }

/** Dövrələr (STP-siz): [{vlan, vlans, devices}] */
export function loops(snap) { return stp(snap).loops.map(l => ({vlan: l.vlan, vlans: [...l.vlans], devices: [...l.devices]})); }

export {segments};
