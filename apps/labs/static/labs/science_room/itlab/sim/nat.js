// İT laboratoriyası — NAT: PAT (overload, daxil→xaric), statik port yönləndirmə (xaric→daxil), statik 1:1.
// cfg.nat = {inside:[ifId], outside:[ifId], overload:{acl|"any", outIf}, static:[{proto, insideIp, insidePort, outsidePort, outsideIp?}]}
// Sessiyalar paketin gedişində yaranır (ctx.sessions) və cavab paketi geri tərcümə olunur; son tərcümələr
// `natTable(devId)` üçün iş vaxtı yaddaşında saxlanır (saxlamaya yazılmır — real cihazda da yenidən yüklənəndə silinir).
import {aclSelects} from "./acl.js";
import {runtime, memo} from "./net_snapshot.js";
import {isIp, inSubnet} from "./ip.js";

const inList = (list, ifId) => Array.isArray(list) && list.includes(ifId);
const samePort = (a, b) => Number(a ?? 0) === Number(b ?? 0);

/**
 * Proxy-ARP: statik NAT / port yönləndirmə ilə «sahib olunan» xarici ünvanlar. Real marşrutlaşdırıcı kimi cihaz
 * xarici (outside) interfeysinin öz şəbəkəsinə düşən `outsideIp` üçün ARP sorğusuna özü cavab verir —
 * əks halda provayder həmin ünvanı heç kimdə tapmaz. → Map<ip, [Iface]>
 */
export function natProxy(snap, nodeList) {
    return memo(snap, "natProxy", () => {
        const out = new Map();
        for (const node of nodeList) {
            const nat = node.bmc ? null : node.dev.cfg?.nat;
            if (!nat || !Array.isArray(nat.static) || !nat.static.length) continue;
            for (const iface of node.ifaces) {
                if (!iface.ip || !inList(nat.outside, iface.id)) continue;
                for (const st of nat.static) {
                    const ip = st.outsideIp;
                    if (!ip || !isIp(ip) || !st.insideIp || ip === iface.ip || (st.outIf && st.outIf !== iface.id)) continue;
                    if (!inSubnet(ip, iface.ip, iface.mask)) continue;
                    if (!out.has(ip)) out.set(ip, []);
                    if (!out.get(ip).includes(iface)) out.get(ip).push(iface);
                }
            }
        }
        return out;
    });
}

/** Determinik efemer port (eyni axın → eyni port; təsadüfi ədəd işlədilmir). */
export function ephemeralPort(src, dst, dport) {
    let h = 2166136261;
    for (const ch of `${src}>${dst}:${dport}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return 49152 + (h % 16000);
}

function remember(snap, node, session) {
    const rt = runtime(snap.lab);
    if (!rt.nat.has(node.dev.id)) rt.nat.set(node.dev.id, []);
    const list = rt.nat.get(node.dev.id);
    const key = `${session.proto}|${session.inside.ip}:${session.inside.port}|${session.remote.ip}:${session.remote.port}`;
    const at = list.findIndex(row => row.key === key);
    if (at >= 0) list.splice(at, 1);
    list.push({key, t: snap.world.clock, proto: session.proto, kind: session.kind,
        insideLocal: session.inside, insideGlobal: session.global, outside: session.remote});
    if (list.length > 100) list.splice(0, list.length - 100);
}

function open(snap, node, ctx, session) {
    session.node = node.id;
    ctx.sessions.push(session);
    remember(snap, node, session);
}

/**
 * Giriş tərcüməsi (marşrutlaşdırmadan ƏVVƏL): cavab paketini sessiyaya görə geri çevirir və ya
 * xaricdən gələn yeni bağlantını statik qaydaya görə daxili hosta yönləndirir.
 * → null | {pkt, kind:"un-pat"|"forward"|"static", from, to}
 */
export function natInbound(snap, node, inIf, pkt, ctx) {
    const nat = node.dev.cfg?.nat;
    if (!nat) return null;
    for (const s of ctx.sessions) {
        if (s.node !== node.id || (s.proto !== pkt.proto && s.proto !== pkt.related)) continue;   // related: ICMP xətası ilkin axına aiddir
        if (s.kind === "pat" && pkt.dst === s.global.ip && samePort(pkt.dport, s.global.port)) {
            return {pkt: {...pkt, dst: s.inside.ip, dport: s.inside.port}, kind: "un-pat", from: `${s.global.ip}`, to: `${s.inside.ip}`};
        }
        if (s.kind === "one" && pkt.dst === s.global.ip) {
            return {pkt: {...pkt, dst: s.inside.ip}, kind: "static", from: s.global.ip, to: s.inside.ip};
        }
    }
    if (!inList(nat.outside, inIf.id)) return null;
    for (const st of nat.static || []) {
        const outsideIp = st.outsideIp || inIf.ip;
        if (pkt.dst !== outsideIp || !st.insideIp || (st.outIf && st.outIf !== inIf.id)) continue;
        const hasPort = st.outsidePort !== undefined && st.outsidePort !== null && st.outsidePort !== "";
        if (hasPort) {
            if ((st.proto || "tcp") !== pkt.proto || !samePort(pkt.dport, st.outsidePort)) continue;
            const insidePort = Number(st.insidePort ?? st.outsidePort);
            open(snap, node, ctx, {kind: "fwd", proto: pkt.proto, inside: {ip: st.insideIp, port: insidePort},
                global: {ip: outsideIp, port: Number(st.outsidePort)}, remote: {ip: pkt.src, port: pkt.sport}});
            return {pkt: {...pkt, dst: st.insideIp, dport: insidePort}, kind: "forward", from: `${outsideIp}:${st.outsidePort}`, to: `${st.insideIp}:${insidePort}`};
        }
        if (!st.outsideIp) continue;
        open(snap, node, ctx, {kind: "one-in", proto: pkt.proto, inside: {ip: st.insideIp, port: pkt.dport},
            global: {ip: outsideIp, port: pkt.dport}, remote: {ip: pkt.src, port: pkt.sport}});
        return {pkt: {...pkt, dst: st.insideIp}, kind: "static", from: outsideIp, to: st.insideIp};
    }
    return null;
}

/**
 * Çıxış tərcüməsi (marşrutlaşdırmadan SONRA): daxil→xaric paketin mənbəyini xarici ünvana çevirir (PAT),
 * yönləndirilmiş bağlantının cavabında mənbəni geri qaytarır.
 * → null | {pkt, kind:"pat"|"un-forward"|"static", from, to}
 */
export function natOutbound(snap, node, inIf, outIf, pkt, ctx) {
    const nat = node.dev.cfg?.nat;
    if (!nat || !inIf) return null;
    for (const s of ctx.sessions) {
        if (s.node !== node.id || s.proto !== pkt.proto) continue;
        if (s.kind === "fwd" && pkt.src === s.inside.ip && samePort(pkt.sport, s.inside.port)) {
            return {pkt: {...pkt, src: s.global.ip, sport: s.global.port}, kind: "un-forward", from: `${s.inside.ip}:${s.inside.port}`, to: `${s.global.ip}:${s.global.port}`};
        }
        if (s.kind === "one-in" && pkt.src === s.inside.ip) {
            return {pkt: {...pkt, src: s.global.ip}, kind: "static", from: s.inside.ip, to: s.global.ip};
        }
    }
    if (!inList(nat.inside, inIf.id) || !inList(nat.outside, outIf.id)) return null;
    for (const st of nat.static || []) {
        const hasPort = st.outsidePort !== undefined && st.outsidePort !== null && st.outsidePort !== "";
        if (hasPort || !st.outsideIp || pkt.src !== st.insideIp) continue;
        open(snap, node, ctx, {kind: "one", proto: pkt.proto, inside: {ip: pkt.src, port: pkt.sport},
            global: {ip: st.outsideIp, port: pkt.sport}, remote: {ip: pkt.dst, port: pkt.dport}});
        return {pkt: {...pkt, src: st.outsideIp}, kind: "static", from: st.insideIp, to: st.outsideIp};
    }
    const ov = nat.overload === true ? {acl: "any"} : nat.overload;
    if (!ov || !outIf.ip) return null;
    if (ov.outIf && ov.outIf !== outIf.id) return null;
    if (!aclSelects(node.dev, ov.acl, pkt.src)) return null;
    const port = Number(pkt.sport) || ephemeralPort(pkt.src, pkt.dst, pkt.dport);
    open(snap, node, ctx, {kind: "pat", proto: pkt.proto, inside: {ip: pkt.src, port: pkt.sport},
        global: {ip: outIf.ip, port}, remote: {ip: pkt.dst, port: pkt.dport}});
    return {pkt: {...pkt, src: outIf.ip, sport: port}, kind: "pat", from: pkt.src, to: outIf.ip};
}

/** NAT konfiqurasiyası paketə tətbiq olunmalı idi, amma olunmadı — niyə (diaqnostika üçün) → kod | null */
export function natGap(node, inIf, outIf, pkt) {
    const nat = node.dev.cfg?.nat;
    if (!nat) return "no-nat";
    if (!inList(nat.inside, inIf.id)) return "inside-unset";
    if (!inList(nat.outside, outIf.id)) return "outside-unset";
    const ov = nat.overload === true ? {acl: "any"} : nat.overload;
    if (!ov) return "no-overload";
    if (ov.outIf && ov.outIf !== outIf.id) return "wrong-outif";
    if (!aclSelects(node.dev, ov.acl, pkt.src)) return "acl-miss";
    return null;
}

/**
 * `show ip nat translations` üçün son dinamik tərcümələr (statik qaydalar cfg.nat.static-dədir):
 * [{type:"dynamic", kind:"pat"|"fwd"|"one"|"one-in", proto, insideLocal:{ip,port}, insideGlobal:{ip,port}, outside:{ip,port}, t}]
 */
export function natTable(snap, devId) {
    if (!snap.world.devices[devId]) return [];
    return (runtime(snap.lab).nat.get(devId) || []).map(row => ({type: "dynamic", kind: row.kind, proto: row.proto,
        insideLocal: {...row.insideLocal}, insideGlobal: {...row.insideGlobal}, outside: {...row.outside}, t: row.t}));
}

export function clearNat(snap, devId) { runtime(snap.lab).nat.delete(devId); }
