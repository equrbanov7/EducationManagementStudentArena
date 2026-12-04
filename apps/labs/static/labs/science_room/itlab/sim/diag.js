// İT laboratoriyası — diaqnostika alətləri: ping, traceroute, tcp/udp bağlantısı.
// Hər nəticə hop-hop iz (`hops`) və harada/niyə alınmadığını deyən AZ cümləsi (`detail`) daşıyır;
// `lab.emit("packet", …)` ilə iz UI-yə (animasiya, OSI paneli) ötürülür (opts.quiet → ötürülmür).
import {getSnap} from "./net_snapshot.js";
import {walk} from "./net_walk.js";
import {nodes} from "./l3.js";
import {roundtrip, sourceNode, resolveTarget} from "./net_flow.js";
import {resolveName} from "./services.js";
import {ephemeralPort} from "./nat.js";
import {explain, REASONS} from "./net_reasons.js";

export {REASONS};

const round = ms => Math.max(0.1, Math.round(ms * 10) / 10);

function emit(lab, opts, payload) {
    if (!opts || !opts.quiet) lab.emit("packet", payload);
}

function badSource(src) {
    return {ok: false, reason: "bad-target", detail: `Mənbə cihaz tapılmadı: ${src}`, hops: []};
}

/** Başlanğıc TTL (cavab verən cihazın növünə görə — real sistemlərdəki kimi). */
function initialTtl(node) {
    if (["router", "switch", "l3switch", "firewall", "isp", "ap", "pbx", "phone", "bmc"].includes(node.kind)) return 255;
    return node.kind === "pc" || node.kind === "laptop" ? 128 : 64;
}

/**
 * ping(lab, src, dst, {count=4, size?, srcIf?, quiet?}) →
 *   {ok, sent, recv, rtt:[ms], reason, detail, hops, replyHops, ip, ttl?, phase, at}
 *   hops — gediş yolu (uğurlu olanda son hop hədəfdə «deliver»); cavab yolu `replyHops`-da. Cavab qayıtmayanda
 *   (phase:"reply") hops = gediş + cavabın kəsildiyi yerə qədər (həmin hoplarda reply:true).
 */
export function ping(lab, src, dst, opts = {}) {
    const snap = getSnap(lab), count = Math.max(1, Math.min(100, Number(opts.count) || 4));
    const node = sourceNode(snap, src);
    if (!node) return {...badSource(src), sent: count, recv: 0, rtt: []};
    const base = {ok: false, sent: count, recv: 0, rtt: [], hops: [], replyHops: [], ip: null};
    if (!node.alive) {
        const res = {...base, reason: node.why, detail: explain(node.why, {dev: node.name, side: "source"})};
        emit(lab, opts, {kind: "ping", ok: false, hops: [], src, dst, reason: res.reason, detail: res.detail});
        return res;
    }
    const target = resolveTarget(snap, node, dst, resolveName);
    if (!target.ok) {
        const res = {...base, reason: target.reason, detail: target.detail};
        emit(lab, opts, {kind: "ping", ok: false, hops: [], src, dst, reason: res.reason, detail: res.detail});
        return res;
    }
    const size = Number(opts.size) || 56;
    if (size > 65507) return {...base, ip: target.ip, reason: "mtu", detail: "Paket ölçüsü çox böyükdür (maksimum 65507 bayt)."};
    const rt = roundtrip(snap, node, {proto: "icmp", dst: target.ip, sport: ephemeralPort(node.id, target.ip, 0), dport: 0}, {srcIf: opts.srcIf});
    const res = {...base, ip: target.ip, reason: rt.reason, detail: rt.detail, hops: rt.hops, replyHops: rt.replyHops, phase: rt.phase, at: rt.at || null};
    if (rt.ok) {
        res.ok = true;
        res.recv = count;
        const routed = rt.back.l3.length;
        res.ttl = initialTtl(rt.dstNode) - Math.max(0, routed - 1);
        for (let i = 0; i < count; i++) res.rtt.push(round(rt.rtt * (i === 0 ? 1.6 : 1) + ((i * 37) % 11) / 55 + size / 4000));
        res.detail = `${target.ip} cavab verir (${count}/${count}).`;
    }
    emit(lab, opts, {kind: "ping", ok: res.ok, hops: res.hops, replyHops: res.replyHops, src, dst, ip: target.ip, reason: res.reason, detail: res.detail});
    return res;
}

/**
 * traceroute(lab, src, dst, {quiet?}) → {ok, ip, hops:[{n, ip, name, rtt}|{n, timeout:true}], reason, detail}
 * Hər hop — paketi qəbul edən marşrutlaşdırıcının giriş interfeysinin ünvanıdır; cavabı (TTL exceeded) geri
 * qayıda bilməyən hop «* * *» kimi görünür.
 */
export function traceroute(lab, src, dst, opts = {}) {
    const snap = getSnap(lab), node = sourceNode(snap, src);
    if (!node) return {...badSource(src), ip: null};
    if (!node.alive) return {ok: false, ip: null, hops: [], reason: node.why, detail: explain(node.why, {dev: node.name, side: "source"})};
    const target = resolveTarget(snap, node, dst, resolveName);
    if (!target.ok) return {ok: false, ip: null, hops: [], reason: target.reason, detail: target.detail};
    const sport = ephemeralPort(node.id, target.ip, 33434);
    const fwd = walk(snap, node, {proto: "udp", dst: target.ip, sport, dport: 33434});
    const hops = [];
    let ms = 0;
    for (const h of fwd.l3) {
        const hopNode = nodes(snap).byId.get(h.node);
        const back = walk(snap, hopNode, {proto: "icmp", related: "udp", src: h.ip, dst: h.src, sport: 0, dport: h.sport}, {reply: true, sessions: fwd.sessions, fw: fwd.fw});
        ms += hopNode.kind === "isp" ? 6.5 : 0.4;
        const n = hops.length + 1;
        if (back.ok && back.dstNode === node) hops.push({n, ip: h.ip, name: h.name, dev: h.dev, rtt: round(ms * 2 + (n % 3) / 10)});
        else hops.push({n, timeout: true});
    }
    const res = {ok: fwd.ok, ip: target.ip, hops, reason: fwd.ok ? "ok" : fwd.reason, detail: fwd.ok ? `${target.ip} ünvanına ${hops.length} hopla çatıldı.` : explain(fwd.reason, fwd.info)};
    if (!fwd.ok) for (let i = 0; i < 3; i++) hops.push({n: hops.length + 1, timeout: true});
    if (fwd.ok && hops.length && hops[hops.length - 1].timeout) {
        res.ok = false;
        res.reason = "no-route";
        res.detail = "Hədəfə paket çatır, amma cavab geri qayıtmır (qayıdış marşrutunu yoxlayın).";
    }
    emit(lab, opts, {kind: "traceroute", ok: res.ok, hops: fwd.hops, src, dst, ip: target.ip, reason: res.reason, detail: res.detail});
    return res;
}

function l4(lab, proto, src, dst, port, opts = {}) {
    const snap = getSnap(lab), node = sourceNode(snap, src);
    if (!node) return badSource(src);
    const out = {ok: false, reason: "", detail: "", hops: [], ip: null, port: Number(port), service: null};
    const done = res => { emit(lab, opts, {kind: proto, ok: res.ok, hops: res.hops, replyHops: res.replyHops || [], src, dst, ip: res.ip, port: res.port, reason: res.reason, detail: res.detail}); return res; };
    if (!node.alive) return done({...out, reason: node.why, detail: explain(node.why, {dev: node.name, side: "source"})});
    const target = resolveTarget(snap, node, dst, resolveName);
    if (!target.ok) return done({...out, reason: target.reason, detail: target.detail});
    const rt = roundtrip(snap, node, {proto, dst: target.ip, dport: Number(port), sport: ephemeralPort(node.id, target.ip, port)}, {srcIf: opts.srcIf});
    return done({...out, ok: rt.ok, reason: rt.reason, hops: rt.hops, replyHops: rt.replyHops, ip: target.ip, phase: rt.phase, at: rt.at || null,
        detail: rt.ok ? `${target.ip}:${port} (${proto}) ilə bağlantı quruldu${rt.service?.name ? ` — «${rt.service.name}» xidməti cavab verir` : ""}.` : rt.detail,
        ...(rt.cause ? {cause: rt.cause, acl: rt.acl} : {}), service: rt.service ? {...rt.service} : null, target: rt.dstNode ? rt.dstNode.dev.id : null, targetNode: rt.dstNode ? rt.dstNode.id : null});
}

/** tcp(lab, src, dst, port) → {ok, reason, detail, hops, ip, service, target}; xidmətin `acl`-i (access-class) rədd edəndə reason:"service-down", cause:"access-class", acl */
export const tcp = (lab, src, dst, port, opts) => l4(lab, "tcp", src, dst, port, opts);
export const udp = (lab, src, dst, port, opts) => l4(lab, "udp", src, dst, port, opts);

/** resolve(lab, src, name) → {ok, ip, server, reason, cause?, detail}; cause: "nxdomain" | "service-down" | marşrut səbəbi */
export function resolve(lab, src, name) {
    const snap = getSnap(lab), node = sourceNode(snap, src);
    if (!node) return {ok: false, ip: null, server: null, reason: "bad-target", detail: `Mənbə cihaz tapılmadı: ${src}`};
    const res = resolveName(snap, node, name);
    return {ok: res.ok, ip: res.ip, server: res.server, reason: res.reason, ...(res.cause ? {cause: res.cause} : {}), detail: res.detail};
}
