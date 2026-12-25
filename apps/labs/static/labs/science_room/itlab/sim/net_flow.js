// İT laboratoriyası — ikitərəfli axın: sorğu getdi → (xidmət dinləyir?) → cavab geri qayıtdı.
// Ping, TCP/UDP, DNS və DHCP relay eyni mexanizmdən istifadə edir. Asimmetrik nasazlıq (sorğu çatır, cavab
// qayıtmır) ayrıca mərhələ kimi (`phase:"reply"`) və harada kəsildiyini deyən izahla qaytarılır.
import {walk} from "./net_walk.js";
import {explain} from "./net_reasons.js";
import {nodes} from "./l3.js";
import {isIp, inSubnet} from "./ip.js";
import {aclDecision} from "./acl.js";
import {nth} from "./nth.js";

/** Qovşaqda dinləyən xidmət: {svc} | {svc:null, stopped: xidmət|null} */
export function findService(node, proto, port, ip) {
    let stopped = null;
    for (const svc of node.services || []) {
        if ((svc.proto || "tcp") !== proto || Number(svc.port) !== Number(port)) continue;
        if (svc.bind && svc.bind !== "0.0.0.0" && svc.bind !== "*" && svc.bind !== ip) continue;
        if (svc.up === false) { stopped = svc; continue; }
        return {svc, stopped: null};
    }
    return {svc: null, stopped};
}

function rttOf(snap, hops) {
    let ms = 0;
    for (const h of hops) {
        const dev = snap.world.devices[h.dev];
        if (h.layer === 2) ms += /Wi-Fi/.test(h.note || "") ? 1.4 : 0.04;
        else if (h.action === "route" || h.action === "forward") ms += dev?.kind === "isp" ? 6.5 : 0.16;
    }
    return ms;
}

function finish(res, failing) {
    if (failing && failing.hops.length) {
        const last = failing.hops[failing.hops.length - 1];
        if (!last.note) last.note = res.detail;
    }
    return res;
}

/**
 * roundtrip(snap, srcNode, pkt, {service?: bool}) →
 *   {ok, reason, detail, phase:"request"|"service"|"reply"|"done", hops, replyHops, fwd, back, dstNode, dstIp, service, rtt}
 *   hops: uğurlu olanda gediş yolu (cavab yolu ayrıca `replyHops`-dadır); cavab qayıtmayanda gediş + cavabın kəsildiyi yerə qədər.
 */
export function roundtrip(snap, srcNode, pkt, opts = {}) {
    const fwd = walk(snap, srcNode, pkt, {srcIf: opts.srcIf});
    const res = {ok: false, reason: fwd.reason, detail: "", phase: "request", hops: fwd.hops, fwd, back: null, dstNode: fwd.dstNode || null,
        dstIp: fwd.pkt?.dst || pkt.dst, service: null, rtt: 0, at: fwd.at, replyHops: []};
    if (!fwd.ok) {
        res.detail = explain(fwd.reason, fwd.info);
        return finish(res, fwd);
    }
    const needService = opts.service !== false && pkt.proto !== "icmp";
    if (needService) {
        const found = findService(fwd.dstNode, pkt.proto, fwd.pkt.dport, fwd.pkt.dst);
        if (!found.svc) {
            res.phase = "service";
            res.reason = "service-down";
            res.detail = explain("service-down", {dev: fwd.dstNode.name, proto: pkt.proto, port: fwd.pkt.dport, stopped: !!found.stopped, name: found.stopped?.name});
            res.at = {dev: fwd.dstNode.dev.id, node: fwd.dstNode.id, name: fwd.dstNode.name, if: null};
            res.hops = [...fwd.hops, {dev: fwd.dstNode.dev.id, name: fwd.dstNode.name, inIf: null, outIf: null, layer: 4, action: "drop",
                note: res.detail, srcIp: fwd.pkt.src, dstIp: fwd.pkt.dst, code: "service-down"}];
            return res;
        }
        // Xidmətə bağlanmış giriş ACL-i (NOS: «line vty» → «access-class <acl> in»): icazəsiz mənbəyə cihaz özü RST qaytarır.
        const guard = found.svc.acl ? aclDecision(fwd.dstNode.dev, found.svc.acl, {proto: pkt.proto, src: fwd.pkt.src, dst: fwd.pkt.dst, sport: fwd.pkt.sport, dport: fwd.pkt.dport}) : null;
        if (guard && !guard.permit) {
            res.phase = "service";
            res.reason = "service-down";
            res.cause = "access-class";
            res.acl = String(found.svc.acl);
            res.detail = `${fwd.dstNode.name}: «${found.svc.acl}» ACL-i (access-class) ${fwd.pkt.src} ünvanından «${found.svc.name || fwd.pkt.dport}» xidmətinə girişi rədd etdi — ` +
                `${guard.implicit ? "siyahının sonundakı gizli «deny any» qaydası" : `${nth(guard.index + 1)} sətir`} (bağlantı rədd edildi).`;
            res.at = {dev: fwd.dstNode.dev.id, node: fwd.dstNode.id, name: fwd.dstNode.name, if: null};
            res.hops = [...fwd.hops, {dev: fwd.dstNode.dev.id, name: fwd.dstNode.name, inIf: null, outIf: null, layer: 4, action: "deny",
                note: res.detail, srcIp: fwd.pkt.src, dstIp: fwd.pkt.dst, code: "acl-deny"}];
            return res;
        }
        res.service = found.svc;
    }
    const back = walk(snap, fwd.dstNode, {proto: pkt.proto, src: fwd.pkt.dst, dst: fwd.pkt.src, sport: fwd.pkt.dport, dport: fwd.pkt.sport},
        {reply: true, sessions: fwd.sessions, fw: fwd.fw});
    res.back = back;
    if (!back.ok || back.dstNode !== srcNode) {
        res.hops = [...fwd.hops, ...back.hops];              // iz cavabın kəsildiyi yerdə bitir
        res.phase = "reply";
        res.reason = back.ok ? "no-route" : back.reason;
        res.at = back.at;
        const why = back.ok ? explain("no-route", {why: "wrong-host", got: back.dstNode.name}) : explain(back.reason, back.info);
        res.detail = `Sorğu ${fwd.dstNode.name} cihazına çatdı, amma cavab geri qayıda bilmədi — ${why}`;
        return finish(res, back);
    }
    res.ok = true;
    res.reason = "ok";
    res.phase = "done";
    res.replyHops = back.hops;                               // uğurlu halda `hops` yalnız gediş yoludur (son hop — hədəfə çatdırılma)
    res.detail = explain("ok");
    res.rtt = rttOf(snap, fwd.hops) + rttOf(snap, back.hops);
    return res;
}

/** Mənbə identifikatoru: devId və ya "<devId>#bmc" → Node | null */
export function sourceNode(snap, src) {
    const idx = nodes(snap);
    return idx.byId.get(String(src)) || null;
}

/** Cihazın «əsas» ünvanı (hədəf devId verildikdə): mənbə ilə eyni şəbəkədə olan, yoxdursa ilk qurulmuş ünvan. */
export function primaryIp(snap, devId, srcNode) {
    const idx = nodes(snap), node = idx.byId.get(devId);
    if (!node) return null;
    const mine = node.ifaces.filter(i => i.ip);
    if (!mine.length) return {node, ip: null};
    const up = mine.filter(i => i.up);
    const pool = up.length ? up : mine;
    const near = srcNode ? pool.find(i => srcNode.ifaces.some(s => s.ip && s.mask === i.mask && inSubnet(s.ip, i.ip, i.mask))) : null;
    return {node, ip: (near || pool[0]).ip};
}

/**
 * Hədəfi IP-yə çevirir: ip | devId | "dev:port" | fqdn (resolveName vasitəsilə).
 * → {ok, ip, via:"ip"|"dev"|"dns", server?} | {ok:false, reason, detail}
 */
export function resolveTarget(snap, srcNode, dst, resolveName) {
    const text = String(dst ?? "").trim();
    if (!text) return {ok: false, reason: "bad-target", detail: "Hədəf göstərilməyib."};
    if (isIp(text)) return {ok: true, ip: text, via: "ip"};
    const idx = nodes(snap);
    const colon = text.indexOf(":");
    if (colon > 0 && snap.world.devices[text.slice(0, colon)]) {
        const [devId, portId] = [text.slice(0, colon), text.slice(colon + 1)];
        for (const node of idx.list) {
            if (node.dev.id !== devId) continue;
            const iface = node.ifaces.find(i => i.id === portId);
            if (iface) return iface.ip ? {ok: true, ip: iface.ip, via: "dev"} : {ok: false, reason: "no-ip", detail: explain("no-ip", {dev: node.name, side: "target"})};
        }
    }
    if (idx.byId.has(text)) {
        const prim = primaryIp(snap, text, srcNode);
        if (!prim.ip) return {ok: false, reason: "no-ip", detail: explain("no-ip", {dev: prim.node.name, side: "target"})};
        return {ok: true, ip: prim.ip, via: "dev"};
    }
    if (/^\d+(\.\d+)*$/.test(text)) return {ok: false, reason: "bad-target", detail: `«${text}» düzgün IP ünvanı deyil.`};
    const dns = resolveName(snap, srcNode, text);
    if (!dns.ok) return {ok: false, reason: dns.reason, detail: dns.detail};
    return {ok: true, ip: dns.ip, via: "dns", server: dns.server};
}
