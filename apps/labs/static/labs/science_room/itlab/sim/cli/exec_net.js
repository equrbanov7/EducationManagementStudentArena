// NOS CLI — şəbəkə alətləri: ping, traceroute, telnet, ssh. Nəticəni şəbəkə mühərriki (`lab.engine`, NET) verir;
// mühərrik yüklənməyibsə əmr bunu açıq deyir (konfiqurasiya əmrləri yenə işləyir).
import {deviceByIp} from "./state.js";
import {isIp} from "./util.js";

const NO_ENGINE = "% Network engine is not loaded in this lab build — the command cannot be simulated";
// Marşrutlaşdırıcının «çatmaz» cavabı ilə nəticələnən səbəblər → "U", qalanları → "." (cavab gəlmədi).
const UNREACH = new Set(["no-route", "acl-deny", "fw-deny"]);

function resolve(c, target) {
    if (isIp(target)) return {ip: target, lines: []};
    const res = c.lab.engine.resolve?.(c.dev.id, target);
    const server = res?.server || (c.cfg.dns || [])[0] || "255.255.255.255";
    if (res?.ok && res.ip) return {ip: res.ip, lines: [`Translating "${target}"...domain server (${server}) [OK]`, ""]};
    return {ip: null, lines: [{text: `Translating "${target}"...domain server (${server})`, delay: 600},
        "% Unrecognized host or address, or protocol not running.", ""]};
}

export function ping(c, a) {
    const {lab, dev} = c;
    if (!lab.engine?.ping) { c.out(NO_ENGINE); return; }
    const name = resolve(c, a.dst);
    c.out(...name.lines);
    if (!name.ip) return;
    const count = a.count ?? 5;
    const size = a.size ?? 100;
    const opts = {count, size};
    if (a.source?.id) opts.srcIf = a.source.id;
    let res;
    try { res = lab.engine.ping(dev.id, name.ip, opts) || {}; } catch (err) { res = {ok: false, sent: count, recv: 0, rtt: [], reason: "error"}; }
    const sent = res.sent ?? count;
    const recv = Math.min(sent, res.recv ?? (res.ok ? sent : 0));
    let marks;
    if (recv === 0) marks = UNREACH.has(res.reason) ? Array.from({length: sent}, (_, i) => (i % 2 ? "." : "U")).join("") : ".".repeat(sent);
    else marks = ".".repeat(sent - recv) + "!".repeat(recv);
    c.out("Type escape sequence to abort.", `Sending ${sent}, ${size}-byte ICMP Echos to ${name.ip}, timeout is 2 seconds:`);
    if (a.source?.id) c.out(`Packet sent with a source address of ${a.source.id}`);
    c.out({text: marks, delay: 150, typed: recv === sent ? 70 : 380});
    const pct = sent ? Math.round((recv / sent) * 100) : 0;
    const rtt = (res.rtt || []).filter(v => typeof v === "number");
    const stats = rtt.length ? `, round-trip min/avg/max = ${Math.max(1, Math.round(Math.min(...rtt)))}/${Math.max(1, Math.round(rtt.reduce((x, y) => x + y, 0) / rtt.length))}/${Math.max(1, Math.round(Math.max(...rtt)))} ms` : "";
    c.out(`Success rate is ${pct} percent (${recv}/${sent})${stats}`);
}

export function traceroute(c, a) {
    const {lab, dev} = c;
    if (!lab.engine?.traceroute) { c.out(NO_ENGINE); return; }
    const name = resolve(c, a.dst);
    c.out(...name.lines);
    if (!name.ip) return;
    let res;
    try { res = lab.engine.traceroute(dev.id, name.ip) || {}; } catch (err) { res = {ok: false, hops: []}; }
    c.out("Type escape sequence to abort.", `Tracing the route to ${name.ip}`, "");
    const hops = res.hops || [];
    hops.forEach((hop, i) => {
        const n = String(hop.n ?? i + 1).padStart(3);
        if (hop.timeout) c.out({text: `${n}  *  *  *`, delay: 500});
        else {
            const ms = Math.max(1, Math.round(hop.rtt ?? 1));
            c.out({text: `${n} ${hop.ip} ${ms} msec ${Math.max(0, ms - 1)} msec ${ms} msec`, delay: 180});
        }
    });
    if (!res.ok) {
        const unreachable = UNREACH.has(res.reason);
        const from = hops.length;
        if (!hops.some(h => h.timeout)) for (let n = from + 1; n <= from + 3; n++) c.out({text: `${String(n).padStart(3)}  ${unreachable ? "!H  *  !H" : "*  *  *"}`, delay: 500});
    }
}

/** telnet <host> [port] / ssh -l <user> <host> */
export function remote(c, a, proto) {
    const {lab, dev} = c;
    const port = a.port ?? (proto === "ssh" ? 22 : 23);
    if (!lab.engine?.tcp) { c.out(NO_ENGINE); return; }
    const name = resolve(c, a.dst);
    c.out(...name.lines);
    if (!name.ip) return;
    c.out({text: `Trying ${name.ip}${proto === "telnet" && port !== 23 ? `, ${port}` : ""} ... `, delay: 0});
    let res;
    try { res = lab.engine.tcp(dev.id, name.ip, port) || {}; } catch (err) { res = {ok: false, reason: "error"}; }
    if (!res.ok) {
        const refused = res.reason === "service-down" || res.reason === "host-fw";
        c.out({text: refused ? `% Connection refused by remote host` : `% Connection timed out; remote host not responding`, delay: refused ? 200 : 900}, "");
        return;
    }
    c.out("Open");
    if (port !== 22 && port !== 23) { c.out("", `[Connection to ${name.ip} closed by foreign host]`); return; }
    const target = deviceByIp(lab.world, name.ip);
    if (!target || target.id === dev.id) { c.out("", `[Connection to ${name.ip} closed by foreign host]`); return; }
    c.nest(target, name.ip, {proto, user: a.user});
}
