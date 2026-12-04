// İT laboratoriyası — L3 (şəbəkə qatı): məntiqi qovşaqlar, interfeyslər, marşrut cədvəli.
// «Qovşaq» (node) — IP ilə cavab verən məntiqi host. Adətən cihaz = bir qovşaq; serverdə BMC ayrıca qovşaqdır
// (`<devId>#bmc`): server sönülü olsa da növbətçi qidada işləyir, öz ünvanı və şlüzü var (dev.hw.bmc).
// Interfeys növləri: phys (port), sub (router alt-interfeysi, dot1q), svi (VlanN), lo (loopback), wifi, bmc.
import {memo, powered, liveness, displayName} from "./net_snapshot.js";
import {parseIp, formatIp, toPrefix, networkInt, prefixToMaskInt, isIp} from "./ip.js";
import {portState, DATA_MEDIA, isPassive, segments, endKey} from "./l1.js";
import {associations} from "./wifi.js";
import {isSwitch, stp, vlanExists, egressTag} from "./net_stp.js";
import {portKey, sviKey, phoneVoiceTag, vswitchOfUplink, groupVlan} from "./l2.js";

export const BMC_SERVICES = [
    {name: "https", proto: "tcp", port: 443, up: true}, {name: "http", proto: "tcp", port: 80, up: true},
    {name: "ssh", proto: "tcp", port: 22, up: true}, {name: "ipmi", proto: "udp", port: 623, up: true},
];

/** Maska yazılmayıbsa (0) köhnə sistemlərdəki kimi sinfə görə götürülür: A → /8, B → /16, qalanı → /24. */
function classful(ip) {
    const first = parseIp(ip) >>> 24;
    return first < 128 ? 8 : first < 192 ? 16 : 24;
}

function makeIface(node, spec) {
    const ip = isIp(spec.ip) ? spec.ip.trim() : "";
    let mask = toPrefix(spec.mask);
    if (ip && (mask === null || mask === 0)) mask = classful(ip);
    return {
        node, id: spec.id, kind: spec.kind, ip, mask: mask === null ? 0 : mask,
        mac: spec.mac || "", port: spec.port ?? null, vlan: spec.vlan ?? null, admin: spec.admin !== false,
        up: !!spec.up, l2: spec.l2 || null, key: spec.key || null, dhcp: !!spec.dhcp, down: spec.down || null,
    };
}

/** SVI «autostate»: VLAN mövcuddur və onu daşıyan ən azı bir port qalxıb (bloklanmayıb). */
function sviCarried(snap, dev, vlan) {
    if (!vlanExists(dev, vlan)) return false;
    const segs = segments(snap).byEnd, blocked = stp(snap).blocked;
    return dev.ports.some(p => {
        if (!p.l2 || !DATA_MEDIA.has(p.media) || egressTag(dev, p, vlan) === undefined) return false;
        const key = endKey(dev.id, p.id);
        return !!segs.get(key)?.up && !blocked.has(key);
    });
}

function physIface(snap, node, dev, port, wifi) {
    const base = {id: port.id, kind: "phys", ip: port.l3?.ip, mask: port.l3?.mask, mac: port.mac, port: port.id, admin: port.admin, dhcp: port.l3?.dhcp};
    if (port.media === "wifi") {
        const assoc = wifi.byClient.get(dev.id);
        return makeIface(node, {...base, kind: "wifi", up: !!assoc, down: assoc ? null : wifi.why.get(dev.id) || "wifi-off",
            l2: assoc ? {t: "wifi", dev: dev.id, port: port.id, ap: assoc.ap, tag: assoc.tag} : null, key: portKey(dev.id, port.id, null)});
    }
    if (port.vnet && dev.place?.host) {
        const host = snap.world.devices[dev.place.host];
        const vs = (host?.cfg?.vswitches || []).find(v => v.id === port.vnet.vswitch || v.name === port.vnet.vswitch);
        const up = !!vs && powered(snap, dev) && port.admin !== false;
        return makeIface(node, {...base, up, down: up ? null : vs ? "power-off" : "link-down",
            l2: vs ? {t: "vnic", dev: dev.id, port: port.id, host: host.id, vswitch: vs.id, vlan: groupVlan(vs, port.vnet.group)} : null,
            key: portKey(dev.id, port.id, null)});
    }
    const state = portState(snap, dev.id, port.id);
    const common = {...base, up: state.up, down: state.up ? null : state.reason};
    if (dev.kind === "phone") {
        const tag = phoneVoiceTag(snap, dev);
        return makeIface(node, {...common, vlan: tag, l2: {t: "phone", dev: dev.id, tag}, key: portKey(dev.id, "lan", tag)});
    }
    if (dev.kind === "ap") return makeIface(node, {...common, l2: {t: "apmgmt", dev: dev.id, port: port.id}, key: portKey(dev.id, port.id, null)});
    if (vswitchOfUplink(dev, port.id)) {
        const tag = Number(port.l3?.vlan) || null;                      // hipervizorun idarəetmə interfeysinin VLAN teqi (0/boş → teqsiz)
        return makeIface(node, {...common, vlan: tag, l2: {t: "hv", dev: dev.id, port: port.id, tag}, key: portKey(dev.id, port.id, tag)});
    }
    return makeIface(node, {...common, l2: {t: "port", dev: dev.id, port: port.id, tag: null}, key: portKey(dev.id, port.id, null)});
}

function buildNodes(snap, dev, wifi) {
    if (isPassive(dev)) return [];
    const live = liveness(snap, dev);
    const node = {id: dev.id, dev, name: displayName(dev), kind: dev.kind, alive: live.alive, why: live.why,
        forwards: dev.cfg?.ipRouting === true, gateway: dev.cfg?.gateway || "", bmc: false, ifaces: [], services: dev.services || []};
    const out = [node];
    for (const port of dev.ports) {
        if (!DATA_MEDIA.has(port.media) && port.media !== "wifi") continue;
        if (port.role === "bmc" && dev.hw?.bmc) { out.push(bmcNode(snap, dev, port)); continue; }
        if (isSwitch(dev) && port.l2) continue;                       // körpüləmə portu — L3 deyil
        if (dev.kind === "phone" && port.id !== "lan") continue;
        if (dev.kind === "ap" && port.media === "wifi") continue;
        if (!port.l3) continue;
        node.ifaces.push(physIface(snap, node, dev, port, wifi));
    }
    for (const [name, sub] of Object.entries(dev.cfg?.subifs || {})) {
        const parentId = name.split(".")[0], parent = dev.ports.find(p => p.id === parentId);
        if (!parent) continue;
        const state = portState(snap, dev.id, parentId), admin = sub.admin !== false && parent.admin !== false;
        const tag = sub.native ? null : Number(sub.vlan) || null;
        node.ifaces.push(makeIface(node, {id: name, kind: "sub", ip: sub.ip, mask: sub.mask, mac: parent.mac, port: parentId, vlan: Number(sub.vlan) || null,
            admin, up: state.up && admin, down: state.up ? (admin ? null : "port-shutdown") : state.reason,
            l2: {t: "port", dev: dev.id, port: parentId, tag}, key: portKey(dev.id, parentId, tag)}));
    }
    const baseMac = dev.ports.find(p => p.mac)?.mac || "";
    for (const [vid, svi] of Object.entries(dev.cfg?.svis || {})) {
        if (!isSwitch(dev)) continue;
        const vlan = Number(vid), admin = svi.admin !== false, carried = sviCarried(snap, dev, vlan);
        node.ifaces.push(makeIface(node, {id: `Vlan${vlan}`, kind: "svi", ip: svi.ip, mask: svi.mask, mac: baseMac, vlan, admin,
            up: admin && carried && powered(snap, dev), down: !admin ? "port-shutdown" : carried ? null : "link-down",
            l2: {t: "svi", dev: dev.id, vlan}, key: sviKey(dev.id, vlan)}));
    }
    for (const [name, lo] of Object.entries(dev.cfg?.loopbacks || {})) {
        node.ifaces.push(makeIface(node, {id: name, kind: "lo", ip: lo.ip, mask: lo.mask ?? 32, admin: true, up: live.alive}));
    }
    return out;
}

function bmcNode(snap, dev, port) {
    const bmc = dev.hw.bmc, alive = dev.power?.fed !== false;
    const node = {id: `${dev.id}#bmc`, dev, name: `${displayName(dev)} (BMC)`, kind: "bmc", alive, why: alive ? "ok" : "power-off",
        forwards: false, gateway: bmc.gateway || "", bmc: true, ifaces: [], services: BMC_SERVICES};
    const state = portState(snap, dev.id, port.id);
    node.ifaces.push(makeIface(node, {id: port.id, kind: "bmc", ip: bmc.ip, mask: bmc.mask, mac: port.mac, port: port.id, admin: port.admin,
        up: state.up, down: state.up ? null : state.reason, l2: {t: "port", dev: dev.id, port: port.id, tag: null}, key: portKey(dev.id, port.id, null)}));
    return node;
}

/** → {list, byId: Map<nodeId, Node>, ipIndex: Map<ip, [Iface]>, byKey: Map<l2 açarı, [Iface]>} */
export function nodes(snap) {
    return memo(snap, "nodes", () => {
        const wifi = associations(snap);
        const out = {list: [], byId: new Map(), ipIndex: new Map(), byKey: new Map()};
        const ids = Object.keys(snap.world.devices).sort();
        for (const id of ids) {
            for (const node of buildNodes(snap, snap.world.devices[id], wifi)) {
                out.list.push(node);
                out.byId.set(node.id, node);
                for (const iface of node.ifaces) {
                    if (iface.ip) { if (!out.ipIndex.has(iface.ip)) out.ipIndex.set(iface.ip, []); out.ipIndex.get(iface.ip).push(iface); }
                    if (iface.key) { if (!out.byKey.has(iface.key)) out.byKey.set(iface.key, []); out.byKey.get(iface.key).push(iface); }
                }
            }
        }
        return out;
    });
}

export function nodeOf(snap, id) { return nodes(snap).byId.get(id) || null; }
export function ifaceOf(node, ifId) { return node?.ifaces.find(i => i.id === ifId) || null; }
export const usable = iface => !!iface && iface.up && !!iface.ip && iface.node.alive;

/** Ünvanın sahibləri (işləyən qovşaqlardakı qalxmış interfeyslər). */
export function ownersOf(snap, ip) { return (nodes(snap).ipIndex.get(ip) || []).filter(usable); }

function connectedFor(entries, ipInt) {
    let best = null;
    for (const e of entries) {
        if (e.type !== "C") continue;
        if (((ipInt & prefixToMaskInt(e.mask)) >>> 0) === e.netInt && (!best || e.mask > best.mask)) best = e;
    }
    return best;
}

/**
 * Qovşağın aktiv marşrutları: [{net, mask, netInt, via, if, iface, type:"C"|"L"|"S"|"S*"|"D", metric}].
 * Statik marşrut yalnız növbəti hop birbaşa qoşulmuş şəbəkədədirsə (və ya çıxış interfeysi qalxıbsa) cədvələ düşür.
 */
export function routes(snap, node) {
    return memo(snap, `rt|${node.id}`, () => {
        const entries = [];
        if (!node.alive) return entries;
        for (const iface of node.ifaces) {
            const ipInt = parseIp(iface.ip);
            if (!iface.up || ipInt === null) continue;
            const netInt = networkInt(ipInt, iface.mask);
            entries.push({net: formatIp(netInt), mask: iface.mask, netInt, via: null, if: iface.id, iface, type: "C", metric: 0});
            entries.push({net: iface.ip, mask: 32, netInt: ipInt, via: null, if: iface.id, iface, type: "L", metric: 0});
        }
        const add = (netText, maskRaw, via, ifId, metric, type) => {
            const mask = toPrefix(maskRaw), n = parseIp(netText);
            if (mask === null || n === null) return;
            let iface = ifId ? node.ifaces.find(i => i.id === ifId && i.up) : null;
            const viaInt = via ? parseIp(via) : null;
            if (!iface && viaInt !== null) iface = connectedFor(entries, viaInt)?.iface || null;
            if (!iface || (via && viaInt === null)) return;
            const netInt = networkInt(n, mask);
            if (entries.some(e => e.netInt === netInt && e.mask === mask && e.via === (via || null) && e.type !== "L" && e.type !== "C")) return;
            entries.push({net: formatIp(netInt), mask, netInt, via: via || null, if: iface.id, iface,
                type: type || (mask === 0 ? "S*" : "S"), metric: Number(metric ?? 1)});
        };
        if (!node.bmc) for (const r of node.dev.cfg?.routes || []) add(r.net, r.mask, r.via, r.if || r.dev, r.metric);
        if (node.gateway) add("0.0.0.0", 0, node.gateway, null, node.forwards ? 254 : 1, node.ifaces.some(i => i.dhcp) ? "D" : "S*");
        return entries;
    });
}

/** Ən uzun prefiks uyğunluğu (bərabərdirsə kiçik metrika) → {route, outIf, nextHop} | null */
export function lookup(snap, node, dstIp) {
    const dst = parseIp(dstIp);
    if (dst === null) return null;
    let best = null;
    for (const e of routes(snap, node)) {
        if (e.type === "L") continue;
        if (((dst & prefixToMaskInt(e.mask)) >>> 0) !== e.netInt) continue;
        if (!best || e.mask > best.mask || (e.mask === best.mask && e.metric < best.metric)) best = e;
    }
    return best ? {route: best, outIf: best.iface, nextHop: best.via || dstIp} : null;
}

/** API üçün marşrut cədvəli (sıra: C/L, sonra statiklər). */
export function routeTable(snap, devId) {
    const node = nodeOf(snap, devId);
    if (!node) return [];
    const order = {C: 0, L: 1, S: 2, D: 3, "S*": 4};
    return routes(snap, node)
        .map(e => ({net: e.net, mask: e.mask, via: e.via, if: e.if, type: e.type, metric: e.metric}))
        .sort((a, b) => (order[a.type] - order[b.type]) || (parseIp(a.net) - parseIp(b.net)) || (a.mask - b.mask));
}

/** Qovşağın şlüzü niyə işləmir: null (problem yoxdur) | "unset" | "off-subnet" */
export function gatewayProblem(snap, node) {
    if (!node.gateway) return "unset";
    const gw = parseIp(node.gateway);
    if (gw === null) return "unset";
    return connectedFor(routes(snap, node), gw) ? null : "off-subnet";
}

/**
 * Marşrut tapılmayanda: hədəfə (və ya onun şlüzünə / statik marşrutun növbəti hopuna) aparan interfeys
 * sadəcə DÜŞÜB-mü? → həmin interfeys | null. («Marşrut yoxdur» əvəzinə «link yoxdur» diaqnozu üçün.)
 */
export function downIfaceFor(snap, node, dstIp) {
    const dst = parseIp(dstIp);
    if (dst === null) return null;
    const down = node.ifaces.filter(i => !i.up && i.ip && i.kind !== "lo");
    if (!down.length) return null;
    const covers = (iface, ipInt) => ipInt !== null && ((ipInt & prefixToMaskInt(iface.mask)) >>> 0) === networkInt(parseIp(iface.ip), iface.mask);
    const direct = down.find(i => covers(i, dst));
    if (direct) return direct;
    const vias = [];
    if (!node.bmc) for (const r of node.dev.cfg?.routes || []) {
        const mask = toPrefix(r.mask), net = parseIp(r.net);
        if (mask !== null && net !== null && ((dst & prefixToMaskInt(mask)) >>> 0) === networkInt(net, mask)) vias.push(parseIp(r.via || ""));
    }
    if (node.gateway) vias.push(parseIp(node.gateway));
    for (const via of vias) { const hit = down.find(i => covers(i, via)); if (hit) return hit; }
    return null;
}
