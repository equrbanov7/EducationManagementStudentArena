// İT laboratoriyası — ARP həlli: növbəti hop ünvanı çıxış interfeysinin yayım domenində kimdir.
// Tapılmırsa SƏBƏBİ axtarılır (diaqnostika): host yoxdur / sönülüdür / link düşüb / VLAN ayırır / dövrə var.
import {segments, endKey} from "./l1.js";
import {associations, wifiPortOf} from "./wifi.js";
import {stp, isSwitch, ingressVlan, egressTag} from "./net_stp.js";
import {reach, pathOf, phoneVoiceTag} from "./l2.js";
import {nodes, usable} from "./l3.js";
import {natProxy} from "./nat.js";

/**
 * → {ok:true, target: Iface, path:[{dev,in,out,vlan}]} | {ok:false, reason, info}
 * reason: "link-down"|"port-shutdown"|"wifi-down"|"loop"|"dup-ip"|"arp-fail"|"vlan-mismatch"|"wifi-isolated"|"power-off"|"not-booted"
 */
export function l2Resolve(snap, outIf, ip) {
    if (!outIf.up || !outIf.l2) return {ok: false, reason: downReason(outIf), info: {dev: outIf.node.name, if: outIf.id, l1: outIf.down, side: "local"}};
    const r = reach(snap, outIf), idx = nodes(snap);
    if (r.storm) return {ok: false, reason: "loop", info: {dev: outIf.node.name, if: outIf.id}};
    const seen = iface => iface !== outIf && usable(iface) && r.hits.has(iface.key);
    const clash = (idx.ipIndex.get(outIf.ip) || []).filter(i => seen(i) && i.node !== outIf.node);
    if (clash.length) return {ok: false, reason: "dup-ip", info: {ip: outIf.ip, devs: [outIf.node.name, clash[0].node.name]}};
    const found = (idx.ipIndex.get(ip) || []).filter(seen);
    if (found.length > 1 && new Set(found.map(i => i.node.id)).size > 1) {
        return {ok: false, reason: "dup-ip", info: {ip, devs: found.map(i => i.node.name)}};
    }
    if (found.length) return {ok: true, target: found[0], path: pathOf(r.hits.get(found[0].key))};
    const proxy = (natProxy(snap, idx.list).get(ip) || []).filter(seen);     // NAT ünvanı üçün proxy-ARP
    if (proxy.length) return {ok: true, target: proxy[0], path: pathOf(r.hits.get(proxy[0].key)), proxy: true};
    return diagnose(snap, outIf, ip, idx);
}

export function downReason(iface) {
    if (iface.kind === "wifi") return "wifi-down";
    if (iface.down === "port-shutdown") return "port-shutdown";
    if (iface.down === "power-off") return "power-off";
    return "link-down";
}

function diagnose(snap, outIf, ip, idx) {
    const all = (idx.ipIndex.get(ip) || []).filter(i => i !== outIf);
    if (!all.length) return {ok: false, reason: "arp-fail", info: {ip, why: "no-host", dev: outIf.node.name, if: outIf.id}};
    const c = all.find(usable) || all.find(i => i.node.alive) || all[0];
    if (!c.node.alive) return {ok: false, reason: c.node.why, info: {dev: c.node.name, ip, side: "target"}};
    if (!c.up) return {ok: false, reason: downReason(c), info: {dev: c.node.name, if: c.id, l1: c.down, ip, side: "target"}};
    const iso = isolation(snap, outIf, c);
    if (iso) return {ok: false, reason: "wifi-isolated", info: {...iso, ip, dev: outIf.node.name, target: c.node.name}};
    const v = vlanDiagnosis(snap, outIf, c);
    if (v) return {ok: false, reason: "vlan-mismatch", info: {...v, ip, target: c.node.name}};
    return {ok: false, reason: "arp-fail", info: {ip, why: "isolated", dev: outIf.node.name, if: outIf.id, target: c.node.name}};
}

/** İki Wi-Fi müştərisi eyni giriş nöqtəsində, eyni SSID/VLAN-dadır, amma müştəri izolyasiyası açıqdır → {ssid, ap} | null */
function isolation(snap, outIf, target) {
    if (outIf.l2?.t !== "wifi" || target.l2?.t !== "wifi") return null;
    const wifi = associations(snap), a = wifi.byClient.get(outIf.l2.dev), b = wifi.byClient.get(target.l2.dev);
    if (!a || !b || a.ap !== b.ap || a.tag !== b.tag || !(a.isolate || b.isolate)) return null;
    const ap = snap.world.devices[a.ap];
    return {ssid: a.isolate ? a.ssid : b.ssid, ap: ap?.cfg?.hostname || ap?.name || a.ap};
}

/** Fiziki qonşuluq qrafı (VLAN nəzərə alınmadan): devId → [{to, out, in}] */
function physGraph(snap) {
    const adj = new Map();
    const add = (from, out, to, inPort) => { if (!adj.has(from)) adj.set(from, []); adj.get(from).push({to, out, in: inPort}); };
    for (const seg of segments(snap).byEnd.values()) if (seg.up && seg.b) add(seg.a.dev, seg.a.port, seg.b.dev, seg.b.port);
    for (const [client, a] of associations(snap).byClient) {
        const radio = wifiPortOf(snap.world.devices[a.ap])?.id, mine = wifiPortOf(snap.world.devices[client])?.id;
        add(client, mine, a.ap, radio);
        add(a.ap, radio, client, mine);
    }
    for (const vm of Object.values(snap.world.devices)) {
        if (!vm.place?.host) continue;
        add(vm.id, "vnic", vm.place.host, `vm:${vm.id}`);
        add(vm.place.host, `vm:${vm.id}`, vm.id, "vnic");
    }
    return adj;
}

const transits = dev => isSwitch(dev) || dev.kind === "phone" || dev.kind === "ap" || (dev.cfg?.vswitches || []).length > 0;

/** Mənbədən hədəfə fiziki yol varsa, kadrı VLAN qaydaları ilə addım-addım keçirib ilk maneəni qaytarır. */
function vlanDiagnosis(snap, outIf, target) {
    const world = snap.world, from = outIf.l2.dev, to = target.l2?.dev;
    if (!to || from === to) return null;
    const adj = physGraph(snap), prev = new Map([[from, null]]), queue = [from];
    for (let i = 0; i < queue.length && !prev.has(to); i++) {
        const cur = queue[i];
        if (cur !== from && !transits(world.devices[cur])) continue;
        for (const edge of adj.get(cur) || []) {
            if (prev.has(edge.to)) continue;
            if (cur === from && TAGGED.has(outIf.l2.t) && edge.out !== outIf.l2.port) continue;
            if (edge.to === to && TAGGED.has(target.l2.t) && edge.in !== target.l2.port) continue;   // hədəfin MƏHZ öz portuna gələn yol (məs. BMC ≠ eno1)
            prev.set(edge.to, {dev: cur, out: edge.out, in: edge.in});
            queue.push(edge.to);
        }
    }
    if (!prev.has(to)) return null;
    const chain = [];                                     // from-dan sonrakı cihazlar: {dev, in, outOfPrev}
    for (let cur = to; cur !== from; cur = prev.get(cur).dev) {
        const p = prev.get(cur);
        chain.unshift({dev: cur, in: p.in, outOfPrev: p.out});
    }
    const steps = [];                                     // tranzit addımları: {dev, in, out}
    if (isSwitch(world.devices[from])) steps.push({dev: from, in: null, out: chain[0].outOfPrev});
    for (let i = 0; i < chain.length - 1; i++) steps.push({dev: chain[i].dev, in: chain[i].in, out: chain[i + 1].outOfPrev});
    if (target.l2.t === "svi") steps.push({dev: to, in: chain[chain.length - 1].in, out: null});
    return replay(snap, outIf, target, steps);
}

const TAGGED = new Set(["port", "hv"]);                    // l2 mənbələri: {port, tag} daşıyan fiziki uclar

function replay(snap, outIf, target, steps) {
    const world = snap.world, blocked = stp(snap).blocked;
    let tag = TAGGED.has(outIf.l2.t) || outIf.l2.t === "phone" ? outIf.l2.tag ?? null : null;
    let vlan = outIf.l2.t === "svi" ? Number(outIf.l2.vlan) : null;
    const name = dev => dev.cfg?.hostname || dev.name;
    for (const step of steps) {
        const dev = world.devices[step.dev];
        if (!isSwitch(dev)) {
            if (dev.kind !== "phone") return {why: "generic"};
            if (step.in === "lan" && tag !== null) return {why: "phone-tag", dev: name(dev), vlan: tag};
            continue;
        }
        if (step.in !== null) {
            const port = dev.ports.find(p => p.id === step.in);
            if (!port?.l2 || blocked.has(endKey(dev.id, step.in))) return null;
            const c = ingressVlan(dev, port, tag);
            if (c.drop) return {why: c.drop, dev: name(dev), port: step.in, vlan: c.vlan, mode: port.l2.mode, portVlan: port.l2.vlan};
            vlan = c.vlan;
        }
        if (step.out === null) {                          // hədəf bu kommutatorun SVI-sidir
            const want = Number(target.l2.vlan);
            return vlan === want ? {why: "generic"} : {why: "svi-vlan", dev: name(dev), vlan, want};
        }
        const out = dev.ports.find(p => p.id === step.out);
        if (!out?.l2 || blocked.has(endKey(dev.id, step.out))) return null;
        const e = egressTag(dev, out, vlan);
        if (e === undefined) {
            const last = step === steps[steps.length - 1], wantTag = TAGGED.has(target.l2.t) ? target.l2.tag ?? null : null;
            if (last && wantTag !== null && out.l2.mode !== "trunk") {
                return {why: "need-trunk", dev: name(dev), port: step.out, vlan, portVlan: out.l2.vlan, want: wantTag, target: target.node.name, if: target.id};
            }
            return {why: "egress", dev: name(dev), port: step.out, vlan, mode: out.l2.mode, portVlan: out.l2.vlan};
        }
        tag = e;
    }
    if (target.l2.t === "svi") return {why: "generic"};
    const want = target.l2.t === "phone" ? phoneVoiceTag(snap, world.devices[target.l2.dev]) : TAGGED.has(target.l2.t) ? target.l2.tag ?? null : null;
    if (tag !== want) return {why: "end-tag", got: tag, want, dev: target.node.name, if: target.id};
    return {why: "generic"};
}
