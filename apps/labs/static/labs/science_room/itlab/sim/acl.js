// İT laboratoriyası — süzgəclər: ACL (standart/genişləndirilmiş), zonalı firewall, host firewall.
// Paket: {proto:"icmp"|"tcp"|"udp", src, dst, sport, dport, reply:bool}
import {wildMatch, ipMatches, portMatches} from "./ip.js";

const protoMatch = (want, proto) => !want || want === "ip" || want === "any" || want === proto;

/** ACL sətri paketə uyğundurmu. Standart ACL-də yalnız `src` olur (dst boş → istənilən). */
export function entryMatches(entry, pkt) {
    if (!protoMatch(entry.proto, pkt.proto)) return false;
    if (!wildMatch(pkt.src, entry.src, entry.srcWild)) return false;
    if (!wildMatch(pkt.dst, entry.dst, entry.dstWild)) return false;
    if (entry.established && !(pkt.proto === "tcp" && pkt.reply)) return false;
    const l4 = pkt.proto === "tcp" || pkt.proto === "udp";
    if (entry.port !== undefined && entry.port !== null && entry.port !== "") {
        if (!l4 || !portMatches(pkt.dport, entry.port)) return false;
    }
    if (entry.srcPort !== undefined && entry.srcPort !== null && entry.srcPort !== "") {
        if (!l4 || !portMatches(pkt.sport, entry.srcPort)) return false;
    }
    return true;
}

/**
 * ACL-in paketə qərarı → {permit, index, entry, implicit}.
 * Mövcud olmayan və ya boş ACL hər şeyi buraxır (real avadanlıqdakı kimi); sonda gizli «deny any».
 */
export function aclDecision(dev, name, pkt) {
    const list = dev.cfg?.acls?.[name];
    if (!Array.isArray(list) || !list.length) return {permit: true, index: -1, entry: null, implicit: false};
    for (let i = 0; i < list.length; i++) {
        if (entryMatches(list[i], pkt)) return {permit: list[i].action === "permit", index: i, entry: list[i], implicit: false};
    }
    return {permit: false, index: -1, entry: null, implicit: true};
}

/** Interfeysə bağlanmış ACL-i yoxlayır (dir: "in"|"out") → null (keçir) | {acl, dir, if, index, implicit} */
export function aclBlock(dev, ifId, dir, pkt) {
    const name = dev.cfg?.aclBind?.[ifId]?.[dir];
    if (!name) return null;
    const res = aclDecision(dev, name, pkt);
    return res.permit ? null : {acl: String(name), dir, if: ifId, index: res.index, implicit: res.implicit};
}

/** Standart ACL ilə mənbə seçimi (NAT overload üçün): ad "any"/boş → hamısı. */
export function aclSelects(dev, name, srcIp) {
    if (!name || name === "any") return true;
    const list = dev.cfg?.acls?.[name];
    if (!Array.isArray(list) || !list.length) return false;
    for (const entry of list) if (wildMatch(srcIp, entry.src, entry.srcWild)) return entry.action === "permit";
    return false;
}

export function zoneOf(dev, ifId) {
    for (const [zone, ifs] of Object.entries(dev.cfg?.zones || {})) if ((ifs || []).includes(ifId)) return zone;
    return null;
}

/**
 * Zona siyasəti bu tranzitə aiddirmi. Firewall cihazında həmişə; zonaları qurulmuş marşrutlaşdırıcıda yalnız
 * interfeyslərdən ən azı biri zona üzvüdürsə (iki zonasız interfeys arasında trafik adi qaydada keçir).
 */
export function fwApplies(dev, kind, inIf, outIf) {
    return kind === "firewall" || !!zoneOf(dev, inIf) || !!zoneOf(dev, outIf);
}

const zoneMatch = (want, zone) => !want || want === "any" || want === zone;
const ALLOW = new Set(["allow", "permit", "accept", "pass"]);

function policyMatches(rule, from, to, pkt) {
    return zoneMatch(rule.from, from) && zoneMatch(rule.to, to) && protoMatch(rule.proto, pkt.proto) &&
        ipMatches(pkt.src, rule.src) && ipMatches(pkt.dst, rule.dst) &&
        (rule.port === undefined || rule.port === null || rule.port === "" || rule.port === "any" ||
            ((pkt.proto === "tcp" || pkt.proto === "udp") && portMatches(pkt.dport, rule.port)));
}

/**
 * Zonalı firewall qərarı (tranzit paket) → {allow, from, to, index, why}.
 * Eyni zona daxilində sərbəst; zonalar arasında ilk uyğun qayda, qayda yoxdursa — qadağan (default deny).
 * Zonaya salınmamış interfeys heç bir zonalararası trafiki keçirmir.
 */
export function fwTransit(dev, inIf, outIf, pkt) {
    const from = zoneOf(dev, inIf), to = zoneOf(dev, outIf);
    if (!from || !to) return {allow: false, from, to, index: -1, why: "no-zone", iface: !from ? inIf : outIf};
    if (from === to) return {allow: true, from, to, index: -1, why: "same-zone"};
    const rules = dev.cfg?.policies || [];
    for (let i = 0; i < rules.length; i++) {
        if (rules[i].to === "self") continue;
        if (policyMatches(rules[i], from, to, pkt)) return {allow: ALLOW.has(rules[i].action), from, to, index: i, why: "policy", rule: rules[i]};
    }
    return {allow: false, from, to, index: -1, why: "default-deny"};
}

/** Firewall-un özünə gələn paket: standart olaraq icazəli; `to:"self"` qaydası ilə məhdudlaşdırıla bilər. */
export function fwToSelf(dev, inIf, pkt) {
    const from = zoneOf(dev, inIf);
    const rules = dev.cfg?.policies || [];
    for (let i = 0; i < rules.length; i++) {
        if (rules[i].to !== "self") continue;
        if (policyMatches({...rules[i], to: "any"}, from, null, pkt)) return {allow: ALLOW.has(rules[i].action), from, to: "self", index: i, why: "policy"};
    }
    return {allow: true, from, to: "self", index: -1, why: "default"};
}

/**
 * Host firewall (ufw tipli): aktivdirsə daxil olan yeni bağlantılar standart olaraq qadağandır.
 * ICMP echo icazəlidir (cfg.hostFw.blockIcmp ilə bağlamaq olar); cavab paketləri (stateful) həmişə keçir.
 */
export function hostFwAllows(dev, pkt) {
    const fw = dev.cfg?.hostFw;
    if (!fw || !fw.enabled || pkt.reply) return true;
    if (pkt.proto === "icmp") return !fw.blockIcmp;
    const hit = rule => protoMatch(rule.proto, pkt.proto) && portMatches(pkt.dport, rule.port) && ipMatches(pkt.src, rule.from);
    if (fw.rules) return fw.rules.find(hit)?.action === "allow";
    return (fw.allow || []).some(hit);
}
