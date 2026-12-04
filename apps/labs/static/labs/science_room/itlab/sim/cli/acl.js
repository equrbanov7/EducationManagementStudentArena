// NOS CLI — ACL və firewall qaydası sətirlərinin təhlili (cfg.acls / cfg.policies formatına).
// ACL qeydi: {action, proto, src:"any"|ip, srcWild:""|wildcard, dst, dstWild, port?} — port: ədəd (eq), "a-b" (range), {gt}|{lt}.
import {PORT_NUMBERS} from "./show_run.js";
import {isIp, netOf, wildToLen} from "./util.js";

const PROTOS = new Set(["ip", "tcp", "udp", "icmp"]);

function readAddr(toks, i) {
    const t = toks[i];
    if (!t) return {error: "incomplete"};
    if (t.text.toLowerCase() === "any") return {n: 1, ip: "any", wild: ""};
    if (t.text.toLowerCase() === "host") {
        if (!toks[i + 1]) return {error: "incomplete"};
        if (!isIp(toks[i + 1].text)) return {error: "invalid", at: i + 1};
        return {n: 2, ip: toks[i + 1].text, wild: "0.0.0.0"};
    }
    if (!isIp(t.text)) return {error: "invalid", at: i};
    const next = toks[i + 1];
    if (next && isIp(next.text)) {
        if (wildToLen(next.text) < 0) return {error: "invalid", at: i + 1};
        return {n: 2, ip: t.text, wild: next.text};
    }
    return {n: 1, ip: t.text, wild: "0.0.0.0"};
}

function readPort(text) {
    if (/^\d+$/.test(text) && Number(text) <= 65535) return Number(text);
    return PORT_NUMBERS[text.toLowerCase()] ?? null;
}

/**
 * "permit tcp any host 10.0.0.5 eq 80" (action ayrıca verilir) → {entry} | {error:"invalid"|"incomplete", at: token indeksi}
 * toks — `tokenize()` nəticəsi (qaydanın action-dan SONRAKI hissəsi), standard → yalnız mənbə ünvanı.
 */
export function parseAclRule(action, toks, standard) {
    if (standard) {
        const src = readAddr(toks, 0);
        if (src.error) return src;
        if (toks.length > src.n && toks[src.n].text.toLowerCase() !== "log") return {error: "invalid", at: src.n};
        return {entry: {action, proto: "ip", src: src.ip, srcWild: src.wild, dst: "any", dstWild: ""}};
    }
    if (!toks.length) return {error: "incomplete"};
    const proto = toks[0].text.toLowerCase();
    if (!PROTOS.has(proto)) return {error: "invalid", at: 0};
    let i = 1;
    const src = readAddr(toks, i);
    if (src.error) return src;
    i += src.n;
    const dst = readAddr(toks, i);
    if (dst.error) return dst;
    i += dst.n;
    const entry = {action, proto, src: src.ip, srcWild: src.wild, dst: dst.ip, dstWild: dst.wild};
    if (toks[i]) {
        const op = toks[i].text.toLowerCase();
        if (["eq", "gt", "lt", "range"].includes(op)) {
            if (proto !== "tcp" && proto !== "udp") return {error: "invalid", at: i};
            const a = toks[i + 1] ? readPort(toks[i + 1].text) : null;
            if (!toks[i + 1]) return {error: "incomplete"};
            if (a === null) return {error: "invalid", at: i + 1};
            if (op === "range") {
                if (!toks[i + 2]) return {error: "incomplete"};
                const b = readPort(toks[i + 2].text);
                if (b === null || b < a) return {error: "invalid", at: i + 2};
                entry.port = `${a}-${b}`;
                i += 3;
            } else {
                entry.port = op === "eq" ? a : {[op]: a};
                i += 2;
            }
        }
    }
    while (toks[i] && ["log", "established", "echo", "echo-reply"].includes(toks[i].text.toLowerCase())) i++;
    if (toks[i]) return {error: "invalid", at: i};
    return {entry};
}

/** Firewall ünvan seçicisi: any | A.B.C.D | A.B.C.D/len | A.B.C.D M.M.M.M(yox) → normallaşmış mətn və ya null. */
export function readSelector(text) {
    const t = String(text).toLowerCase();
    if (t === "any") return "any";
    if (isIp(t)) return t;
    const m = /^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/.exec(t);
    if (m && isIp(m[1]) && Number(m[2]) <= 32) return `${netOf(m[1], Number(m[2]))}/${Number(m[2])}`;
    return null;
}

/** Firewall port seçicisi: 443 | 80,443 | 1000-2000 | www → normallaşmış dəyər və ya null. */
export function readPortSelector(text) {
    const t = String(text).toLowerCase();
    if (t === "any") return "any";
    const single = readPort(t);
    if (single !== null) return single;
    const parts = t.split(",");
    for (const part of parts) {
        const m = /^(\d+)(?:-(\d+))?$/.exec(part);
        if (!m || Number(m[1]) > 65535 || Number(m[2] ?? m[1]) > 65535 || Number(m[2] ?? m[1]) < Number(m[1])) return null;
    }
    return t;
}
