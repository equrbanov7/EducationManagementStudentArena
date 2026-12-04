// İT laboratoriyası — paketin şəbəkədə addım-addım yolu (L3 ötürmə + L2 çatdırılma + süzgəclər + NAT).
// Hər qovşaqda real avadanlığın ardıcıllığı: giriş ACL → (giriş NAT) → yerli çatdırılma? → TTL → marşrut →
// zona siyasəti → (çıxış NAT) → çıxış ACL → ARP/L2 → növbəti qovşaq.
import {isPrivate, isLinkLocal, isIp, isLoopback} from "./ip.js";
import {nodes, lookup, gatewayProblem, downIfaceFor} from "./l3.js";
import {l2Resolve, downReason} from "./net_arp.js";
import {aclBlock, fwTransit, fwToSelf, fwApplies, hostFwAllows} from "./acl.js";
import {natInbound, natOutbound, natGap} from "./nat.js";

const MAX_STEPS = 80;

/** Zona siyasəti tətbiq olunan qovşaq: firewall cihazı və ya zonaları qurulmuş marşrutlaşdırıcı (zone-based firewall). */
const zoned = node => node.kind === "firewall" || Object.keys(node.dev.cfg?.zones || {}).length > 0;

/**
 * walk(snap, srcNode, pkt, ctx) → {ok, reason, info, hops, l3, pkt, dstNode?, dstIface?, sessions, fw, at}
 *   pkt: {proto, src?, dst, sport?, dport?, ttl?}   ctx: {reply?, sessions?, fw?, srcIf?}
 *   l3: marşrutlaşdırıcı hopları (traceroute üçün): [{node, name, ip}]
 */
export function walk(snap, srcNode, pkt0, ctx = {}) {
    const reply = !!ctx.reply;
    const state = {sessions: ctx.sessions || [], fw: ctx.fw || new Set()};
    const out = {ok: false, reason: "", info: {}, hops: [], l3: [], pkt: null, sessions: state.sessions, fw: state.fw, at: null, lastNat: null};
    let p = {proto: pkt0.proto, src: pkt0.src || "", dst: pkt0.dst, sport: pkt0.sport ?? 0, dport: pkt0.dport ?? 0, reply};
    if (pkt0.related) p.related = pkt0.related;
    let node = srcNode, inIf = null, ttl = pkt0.ttl ?? 64;

    const hop = (h) => {
        const row = {dev: h.node.dev.id, name: h.node.name, inIf: h.inIf ?? null, outIf: h.outIf ?? null, layer: h.layer, action: h.action,
            note: h.note, srcIp: p.src, dstIp: p.dst};
        if (h.vlan !== undefined && h.vlan !== null) row.vlan = h.vlan;
        if (reply) row.reply = true;
        if (h.code) row.code = h.code;
        out.hops.push(row);
    };
    const fail = (reason, info = {}, action = "drop", layer = 3) => {
        out.reason = reason;
        out.info = {...info, node: node.name, nodeId: node.id, inIf: inIf?.id ?? null, origin: !inIf};
        out.at = {dev: node.dev.id, node: node.id, name: node.name, if: info.if ?? inIf?.id ?? null};
        out.pkt = p;
        hop({node, inIf: inIf?.id, outIf: info.outIf ?? null, layer, action, note: "", code: reason});
        return out;
    };

    if (!node.alive) return fail(node.why, {dev: node.name, side: "source"});
    if (ctx.srcIf) {
        const forced = node.ifaces.find(i => i.id === ctx.srcIf);
        if (forced?.ip) p.src = forced.ip;
    }
    if (!isIp(p.dst)) return fail("no-route", {dst: p.dst});
    if (isLoopback(p.dst)) {                                       // 127.0.0.0/8 — hostun özü
        p.src = p.src || p.dst;
        Object.assign(out, {ok: true, reason: "ok", dstNode: node, dstIface: null, pkt: p});
        hop({node, layer: 3, action: "deliver", note: "Loopback ünvanı — paket cihazın özündə qalır"});
        return out;
    }
    if (!node.ifaces.some(i => i.ip)) return fail("no-ip", {dev: node.name});

    for (let step = 0; step < MAX_STEPS; step++) {
        if (inIf) {
            out.l3.push({node: node.id, name: node.name, ip: inIf.ip, dev: node.dev.id, src: p.src, sport: p.sport});
            if (node.kind === "isp" && (isPrivate(p.src) || isLinkLocal(p.src))) {
                return fail("nat-missing", {src: p.src, gap: out.lastNat}, "drop");
            }
            const blockIn = aclBlock(node.dev, inIf.id, "in", p);
            if (blockIn) return fail("acl-deny", blockIn, "deny");
            const dnat = natInbound(snap, node, inIf, p, state);
            if (dnat) {
                hop({node, inIf: inIf.id, layer: 3, action: "nat", note: dnat.kind === "forward"
                    ? `NAT (port yönləndirmə): təyinat ${dnat.from} → ${dnat.to}` : `NAT: təyinat ${dnat.from} → ${dnat.to}`});
                p = dnat.pkt;
            }
        }
        const own = node.ifaces.find(i => i.ip === p.dst && (i.up || !inIf));
        if (own) {
            if (inIf && zoned(node) && !reply) {
                const self = fwToSelf(node.dev, inIf.id, p);
                if (!self.allow) return fail("fw-deny", {...self, self: true}, "deny");
            }
            if (inIf && !hostFwAllows(node.dev, p)) return fail("host-fw", {dev: node.name, proto: p.proto, port: p.dport}, "deny", 4);
            if (!p.src) p.src = own.ip;
            out.ok = true;
            out.reason = "ok";
            out.dstNode = node;
            out.dstIface = own;
            out.pkt = p;
            hop({node, inIf: inIf?.id, layer: 3, action: "deliver", note: `Paket ${p.dst} ünvanına çatdı`});
            return out;
        }
        if (inIf) {
            if (!node.forwards) return fail("no-route", {why: "not-router", dst: p.dst});
            ttl -= 1;
            if (ttl <= 0) return fail("ttl", {dst: p.dst});
        }
        const r = lookup(snap, node, p.dst);
        if (!r) {
            const dead = downIfaceFor(snap, node, p.dst);
            if (dead) return fail(downReason(dead), {dev: node.name, if: dead.id, l1: dead.down, side: "local", outIf: dead.id}, "drop", 1);
            if (!inIf && !node.forwards) return fail("no-gateway", {dst: p.dst, gw: node.gateway, why: gatewayProblem(snap, node)});
            return fail("no-route", {dst: p.dst, why: "no-match"});
        }
        const outIf = r.outIf;
        if (!inIf && !p.src) p.src = outIf.ip;
        if (inIf && zoned(node) && fwApplies(node.dev, node.kind, inIf.id, outIf.id)) {
            if (reply && state.fw.has(node.id)) {
                hop({node, inIf: inIf.id, outIf: outIf.id, layer: 4, action: "forward", note: "Firewall: mövcud sessiyanın cavabı — buraxılır (stateful)"});
            } else {
                const verdict = fwTransit(node.dev, inIf.id, outIf.id, p);
                if (!verdict.allow) return fail("fw-deny", {...verdict, outIf: outIf.id}, "deny");
                state.fw.add(node.id);
            }
        }
        if (inIf) {
            const snat = natOutbound(snap, node, inIf, outIf, p, state);
            if (snat) {
                hop({node, inIf: inIf.id, outIf: outIf.id, layer: 3, action: "nat", note: snat.kind === "pat"
                    ? `NAT (PAT): mənbə ${snat.from} → ${snat.to}` : `NAT: mənbə ${snat.from} → ${snat.to}`});
                p = snat.pkt;
                out.lastNat = null;
            } else if (isPrivate(p.src)) {
                out.lastNat = {dev: node.name, gap: natGap(node, inIf, outIf, p), inIf: inIf.id, outIf: outIf.id};
            }
            const blockOut = aclBlock(node.dev, outIf.id, "out", p);
            if (blockOut) return fail("acl-deny", {...blockOut, outIf: outIf.id}, "deny");
        }
        const l2 = l2Resolve(snap, outIf, r.nextHop);
        if (!l2.ok) {
            const arp = l2.reason === "arp-fail" || l2.reason === "vlan-mismatch" || l2.reason === "dup-ip" || l2.reason === "wifi-isolated";
            return fail(l2.reason, {...l2.info, outIf: outIf.id, nextHop: r.nextHop, direct: !r.route.via, dst: p.dst}, arp ? "arp" : "drop", arp ? 2 : 1);
        }
        const direct = !r.route.via;
        hop({node, inIf: inIf?.id, outIf: outIf.id, layer: 3, action: inIf ? "route" : "forward",
            note: inIf
                ? `Marşrut ${r.route.net}/${r.route.mask} → ${direct ? "birbaşa qoşulub" : r.route.via} (${outIf.id})`
                : direct ? `${p.dst} eyni şəbəkədədir — birbaşa göndərilir (${outIf.id})` : `${p.dst} başqa şəbəkədədir — şlüzə (${r.nextHop}) göndərilir`});
        const world = snap.world;
        for (const h of l2.path) {
            const dev = world.devices[h.dev];
            const note = h.wifi ? `Wi-Fi «${h.wifi}»: ${h.in ?? "—"} → ${h.out ?? "—"}`
                : h.virtual ? `Virtual kommutator «${h.virtual}»: ${h.in ?? "—"} → ${h.out ?? "—"}`
                    : h.vlan ? `VLAN ${h.vlan}: ${h.in ?? "SVI"} → ${h.out}` : `${h.in} → ${h.out}`;
            out.hops.push({dev: dev.id, name: dev.cfg?.hostname || dev.name, inIf: h.in, outIf: h.out, layer: 2, action: "switch", note,
                ...(h.vlan ? {vlan: h.vlan} : {}), srcIp: p.src, dstIp: p.dst, ...(reply ? {reply: true} : {})});
        }
        node = l2.target.node;
        inIf = l2.target;
    }
    return fail("ttl", {dst: p.dst, why: "loop"});
}

/** Ünvanın sahibi olan qovşaq (ilk işlək interfeys) — testlər və yoxlamalar üçün. */
export function nodeByIp(snap, ip) {
    const list = nodes(snap).ipIndex.get(ip) || [];
    const hit = list.find(i => i.up && i.node.alive) || list[0];
    return hit ? hit.node : null;
}
