// SERVER — Linux qabığı: şəbəkə əmrləri (ip, ifconfig, ping, traceroute, ss/netstat, curl/wget, dig/nslookup/host,
// hostname/hostnamectl, netplan, resolvectl, nc, arp, ssh). Şəbəkə mühərriki (lab.engine) yoxdursa əmrlər real
// «şəbəkə əlçatmazdır» səhvləri verir.
import {parseArgs} from "./cmd_files.js";
import {applyNetplan, netplanFiles, parseNetplan} from "./netcfg.js";
import {listeners, syncServices, syslog, refreshPages} from "./services.js";
import {sshdConf} from "./svcconf.js";
import {clockSkew} from "./runtime.js";
import {nics, ipValid, parseCidr, network, broadcast, sameSubnet, findByIp, isHostDev, prefixToMask} from "./util.js";

const fail = (msg, code = 1) => ({out: [].concat(msg), code});
const safe = fn => { try { return fn(); } catch (err) { return null; } };
const slow = (list, ms) => list.map((text, i) => (typeof text === "string" && i ? {text, delay: ms} : text));

function linkUp(c, port) {
    if (!port.admin) return false;
    const st = c.lab.engine?.portState ? safe(() => c.lab.engine.portState(c.dev.id, port.id)) : null;
    return st ? !!st.up : !!port.link;
}
const ownIps = c => nics(c.dev).filter(p => p.l3.ip).map(p => p.l3.ip);

/** Ad → IP: /etc/hosts, localhost, öz adı, sonra DNS. → {ip} | {error:"dns"|"nx", server?} */
export function lookup(c, name) {
    if (ipValid(name)) return {ip: name};
    const n = String(name).toLowerCase();
    if (n === "localhost" || n === c.hostname().toLowerCase()) return {ip: "127.0.0.1"};
    for (const row of (c.fs.read("/etc/hosts") || "").split("\n")) {
        const parts = row.replace(/#.*$/, "").trim().split(/\s+/);
        if (parts.length > 1 && ipValid(parts[0]) && parts.slice(1).some(x => x.toLowerCase() === n)) return {ip: parts[0]};
    }
    return dnsQuery(c, name);
}
const isLocal = (c, ip) => ip.startsWith("127.") || ownIps(c).includes(ip);

/** Zonada ad → IP (CNAME zənciri ilə). */
function zoneIp(zone, name) {
    let cur = String(name).toLowerCase().replace(/\.$/, "");
    for (let depth = 0; depth < 5; depth++) {
        const key = Object.keys(zone || {}).find(k => k.toLowerCase().replace(/\.$/, "") === cur);
        if (key === undefined) return null;
        const v = zone[key], ip = typeof v === "string" ? v : v?.a || v?.ip || "";
        if (ipValid(ip)) return ip;
        if (!v?.cname) return null;
        cur = String(v.cname).toLowerCase().replace(/\.$/, "");
    }
    return null;
}

/** Bir DNS serverə sorğu. Öz ünvanı / 127.x → yerli bind9 (şəbəkəsiz də cavab verir); başqası → mühərrik. */
function askDns(c, name, server, depth = 0) {
    const cfg = c.dev.cfg;
    if (isLocal(c, server) && server !== "127.0.0.53") {
        if (!(c.dev.services || []).some(s => s.proto === "udp" && s.port === 53 && s.up !== false)) return {error: "refused", server};
        const ip = zoneIp(cfg.dnsZone, name);
        if (ip) return {ip, server};
        if (depth < 2) for (const fw of cfg.dnsForwarders || []) { const up = isLocal(c, fw) ? null : askDns(c, name, fw, depth + 1); if (up?.ip) return {ip: up.ip, server}; }
        return {error: "nx", server};
    }
    if (!c.lab.engine?.resolve) return {error: "dns", server};
    const saved = {dns: cfg.dns, hosts: cfg.hosts};                       // mühərrik yalnız cfg.dns-ə baxır: sorğu müddətinə dəyişirik
    cfg.dns = [server]; cfg.hosts = {};
    let r = null;
    try { r = safe(() => c.lab.engine.resolve(c.dev.id, name)); }
    finally { cfg.dns = saved.dns; if (saved.hosts === undefined) delete cfg.hosts; else cfg.hosts = saved.hosts; }
    if (r?.ok && r.ip) return {ip: r.ip, server};
    const text = `${r?.cause || ""} ${r?.detail || ""}`;
    return {error: /nxdomain/i.test(text) ? "nx" : /service-down|xidməti işləmir/.test(text) ? "refused" : "dns", server};
}

/** DNS sorğusu (hosts faylına baxmır). server verilməyibsə resolv.conf sırası ilə. → {ip, server} | {error:"dns"|"nx"|"refused", server} */
export function dnsQuery(c, name, server) {
    const servers = server ? [server] : (c.dev.cfg.dns || []).filter(ipValid);
    let last = {error: "dns", server: servers[0]};
    for (const s of servers) {
        let r = askDns(c, name, s);
        if (!r.ip && c.os.search && !String(name).includes(".")) { const r2 = askDns(c, `${name}.${c.os.search}`, s); if (r2.ip) r = r2; }
        if (r.ip) return r;
        last = r;
        if (r.error === "nx") break;                                       // cavab gəldi (ad yoxdur) — növbəti serverə keçilmir
    }
    return last;
}

function ifaceLines(c, port, idx, brief) {
    const up = linkUp(c, port);
    const flags = !port.admin ? "BROADCAST,MULTICAST" : up ? "BROADCAST,MULTICAST,UP,LOWER_UP" : "NO-CARRIER,BROADCAST,MULTICAST,UP";
    const state = up ? "UP" : "DOWN";
    if (brief) return [`${port.id.padEnd(16)} ${state.padEnd(14)} ${port.l3.ip ? `${port.l3.ip}/${port.l3.mask}` : ""}`];
    const out = [`${idx}: ${port.id}: <${flags}> mtu 1500 qdisc mq state ${state} group default qlen 1000`, `    link/ether ${port.mac.toLowerCase()} brd ff:ff:ff:ff:ff:ff`];
    if (port.l3.ip) out.push(`    inet ${port.l3.ip}/${port.l3.mask} brd ${broadcast(port.l3.ip, port.l3.mask)} scope global ${port.l3.dhcp ? "dynamic " : ""}${port.id}`, "       valid_lft forever preferred_lft forever");
    return out;
}

function routeLines(c) {
    const out = [], dev = c.dev;
    const ifs = nics(dev).filter(p => p.l3.ip && linkUp(c, p));
    const via = gw => ifs.find(p => sameSubnet(gw, p.l3.ip, p.l3.mask));
    if (dev.cfg.gateway && via(dev.cfg.gateway)) out.push(`default via ${dev.cfg.gateway} dev ${via(dev.cfg.gateway).id} proto ${via(dev.cfg.gateway).l3.dhcp ? "dhcp" : "static"}`);
    for (const p of ifs) out.push(`${network(p.l3.ip, p.l3.mask)}/${p.l3.mask} dev ${p.id} proto kernel scope link src ${p.l3.ip}`);
    for (const r of dev.cfg.routes || []) if (via(r.via)) out.push(`${r.net}/${r.mask} via ${r.via} dev ${via(r.via).id} proto static`);
    return out;
}

function ip(c, args) {
    const brief = args.some(a => a === "-br" || a === "-brief");
    args = args.filter(a => !/^-/.test(a));
    const obj = args[0] || "", verb = args[1] || "show";
    const ifs = nics(c.dev);
    const devArg = () => { const i = args.indexOf("dev"); return i >= 0 ? args[i + 1] : null; };
    const find = name => ifs.find(p => p.id === name);
    const changed = () => { syncServices(c.lab, c.dev); c.lab.changed("server", {dev: c.dev.id, net: true}); };
    if (/^a(d|dd|ddr|ddress)?$/.test(obj)) {
        if (verb === "add" || verb === "del" || verb === "flush") {
            if (!c.root) return fail("RTNETLINK answers: Operation not permitted", 2);
            const port = find(devArg());
            if (!port) return fail(devArg() ? `Cannot find device "${devArg()}"` : "Not enough information: \"dev\" argument is required.");
            if (verb === "flush") { port.l3.ip = ""; port.l3.mask = 0; port.l3.dhcp = false; changed(); return []; }
            const cidr = parseCidr(args[2]);
            if (!cidr) return fail(`Error: any valid prefix is expected rather than "${args[2] || ""}".`);
            if (verb === "add") {
                if (port.l3.ip === cidr.ip) return fail("RTNETLINK answers: File exists", 2);
                port.l3.ip = cidr.ip; port.l3.mask = cidr.prefix; port.l3.dhcp = false;
            } else {
                if (port.l3.ip !== cidr.ip) return fail("RTNETLINK answers: Cannot assign requested address", 2);
                port.l3.ip = ""; port.l3.mask = 0;
            }
            changed();
            return [];
        }
        const only = devArg() || (verb !== "show" && verb !== "list" ? verb : args[2]);
        if (only && only !== "lo" && !find(only)) return fail(`Device "${only}" does not exist.`);
        const out = [];
        if (!only || only === "lo") out.push(...(brief ? ["lo               UNKNOWN        127.0.0.1/8"] : ["1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000", "    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00", "    inet 127.0.0.1/8 scope host lo", "       valid_lft forever preferred_lft forever"]));
        ifs.forEach((p, i) => { if (!only || only === p.id) out.push(...ifaceLines(c, p, i + 2, brief)); });
        return out;
    }
    if (/^l(i|in|ink)?$/.test(obj)) {
        if (verb === "set") {
            if (!c.root) return fail("RTNETLINK answers: Operation not permitted", 2);
            const name = args[2] === "dev" ? args[3] : args[2];
            const port = find(name);
            if (!port) return fail(`Cannot find device "${name || ""}"`);
            if (args.includes("up")) port.admin = true;
            else if (args.includes("down")) port.admin = false;
            else return fail("Error: either \"up\" or \"down\" is expected.");
            changed();
            return [];
        }
        return ["1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN mode DEFAULT", "    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00", ...ifs.flatMap((p, i) => ifaceLines(c, p, i + 2, false).slice(0, 2))];
    }
    if (/^r(o|ou|out|oute)?$/.test(obj)) {
        if (verb === "add" || verb === "del" || verb === "replace") {
            if (!c.root) return fail("RTNETLINK answers: Operation not permitted", 2);
            const dst = args[2], vi = args.indexOf("via"), gw = vi >= 0 ? args[vi + 1] : null;
            const isDefault = dst === "default" || dst === "0.0.0.0/0";
            if (verb === "del") {
                if (isDefault) { if (!c.dev.cfg.gateway) return fail("RTNETLINK answers: No such process", 2); c.dev.cfg.gateway = ""; }
                else {
                    const n = (c.dev.cfg.routes || []).length;
                    c.dev.cfg.routes = (c.dev.cfg.routes || []).filter(r => `${r.net}/${r.mask}` !== dst);
                    if (c.dev.cfg.routes.length === n) return fail("RTNETLINK answers: No such process", 2);
                }
                changed();
                return [];
            }
            if (!gw || !ipValid(gw)) return fail("Error: inet address is expected rather than \"" + (gw || "") + "\".");
            if (!ifs.some(p => p.l3.ip && sameSubnet(gw, p.l3.ip, p.l3.mask))) return fail("Error: Nexthop has invalid gateway.", 2);
            if (isDefault) {
                if (c.dev.cfg.gateway && verb === "add") return fail("RTNETLINK answers: File exists", 2);
                c.dev.cfg.gateway = gw;
            } else {
                const cidr = parseCidr(dst);
                if (!cidr) return fail(`Error: inet prefix is expected rather than "${dst || ""}".`);
                c.dev.cfg.routes = [...(c.dev.cfg.routes || []).filter(r => `${r.net}/${r.mask}` !== `${network(cidr.ip, cidr.prefix)}/${cidr.prefix}`), {net: network(cidr.ip, cidr.prefix), mask: cidr.prefix, via: gw}];
            }
            changed();
            return [];
        }
        return routeLines(c);
    }
    if (/^n(e|ei|eig|eigh|eighbor)?$/.test(obj)) {
        const rows = safe(() => c.lab.engine?.arpTable?.(c.dev.id)) || [];
        return rows.map(r => `${r.ip} dev ${r.if || ifs[0]?.id} lladdr ${String(r.mac).toLowerCase()} REACHABLE`);
    }
    return fail(["Usage: ip [ OPTIONS ] OBJECT { COMMAND | help }", "where  OBJECT := { address | link | route | neigh }"], 255);
}

function ping(c, args) {
    const {pos, vals} = parseArgs(args, "cWiIs");
    const target = pos[0];
    if (!target) return fail("ping: usage error: Destination address required", 2);
    const count = Math.max(1, Math.min(10, parseInt(vals.c ?? "4", 10) || 4));
    const res = lookup(c, target);
    if (res.error) return fail(`ping: ${target}: ${res.error === "nx" ? "Name or service not known" : "Temporary failure in name resolution"}`, 2);
    const ipAddr = res.ip;
    const head = `PING ${target} (${ipAddr}) 56(84) bytes of data.`;
    const stats = (recv, extra = "") => ["", `--- ${target} ping statistics ---`, `${count} packets transmitted, ${recv} received, ${extra}${Math.round(((count - recv) / count) * 100)}% packet loss, time ${(count - 1) * 1001}ms`];
    if (isLocal(c, ipAddr)) return slow([head, ...Array.from({length: count}, (_, i) => `64 bytes from ${ipAddr}: icmp_seq=${i + 1} ttl=64 time=0.0${21 + i} ms`), ...stats(count), "rtt min/avg/max/mdev = 0.021/0.023/0.026/0.002 ms"], 300);
    const src = nics(c.dev).filter(p => p.l3.ip && linkUp(c, p));
    const onLink = src.find(p => sameSubnet(ipAddr, p.l3.ip, p.l3.mask));
    if (!src.length || (!onLink && !c.dev.cfg.gateway && !(c.dev.cfg.routes || []).length)) return fail("ping: connect: Network is unreachable", 2);
    const r = safe(() => c.lab.engine?.ping?.(c.dev.id, ipAddr, {count}));
    if (r?.ok || (r && r.recv > 0)) {
        const rtts = r.rtt?.length ? r.rtt : Array.from({length: r.recv ?? count}, (_, i) => 0.4 + i * 0.03);
        const recv = Math.min(count, r.recv ?? rtts.length);
        const fmt = x => Number(x).toFixed(3);
        return slow([head, ...rtts.slice(0, recv).map((t, i) => `64 bytes from ${ipAddr}: icmp_seq=${i + 1} ttl=${onLink ? 64 : 62} time=${fmt(t)} ms`), ...stats(recv),
            `rtt min/avg/max/mdev = ${fmt(Math.min(...rtts))}/${fmt(rtts.reduce((a, b) => a + b, 0) / rtts.length)}/${fmt(Math.max(...rtts))}/0.021 ms`], 400);
    }
    if (onLink && (!r || ["arp-fail", "link-down", "power-off", "not-booted", "vlan-mismatch", "port-shutdown"].includes(r.reason))) {
        return {out: slow([head, ...Array.from({length: count}, (_, i) => `From ${onLink.l3.ip} icmp_seq=${i + 1} Destination Host Unreachable`), ...stats(0, `+${count} errors, `)], 500), code: 1};
    }
    return {out: [head, ...stats(0).map((text, i) => (i === 0 ? {text, delay: 1500} : text))], code: 1};
}

function traceroute(c, args) {
    const target = args.find(a => !a.startsWith("-"));
    if (!target) return fail("Usage: traceroute host", 2);
    const res = lookup(c, target);
    if (res.error) return fail(`${target}: Temporary failure in name resolution\nCannot handle "host" cmdline arg \`${target}' on position 1 (argc 1)`.split("\n"), 2);
    const head = `traceroute to ${target} (${res.ip}), 30 hops max, 60 byte packets`;
    const r = safe(() => c.lab.engine?.traceroute?.(c.dev.id, res.ip));
    if (!r) return {out: [head, " 1  * * *", " 2  * * *", " 3  * * *"], code: 1};
    const rows = (r.hops || []).map(h => (h.timeout ? `${String(h.n).padStart(2)}  * * *` : `${String(h.n).padStart(2)}  ${h.name || h.ip} (${h.ip})  ${Number(h.rtt ?? 0.5).toFixed(3)} ms  ${(Number(h.rtt ?? 0.5) * 0.97).toFixed(3)} ms  ${(Number(h.rtt ?? 0.5) * 1.04).toFixed(3)} ms`));
    if (!r.ok && !(r.hops || []).some(h => h.timeout)) rows.push(`${String(rows.length + 1).padStart(2)}  * * *`, `${String(rows.length + 2).padStart(2)}  * * *`);
    return {out: slow([head, ...rows], 350), code: r.ok ? 0 : 1};
}

function ss(c, args, stdin, name) {
    const {flags} = parseArgs(args);
    const all = !flags.has("t") && !flags.has("u");
    const rows = listeners(c.lab, c.dev).filter(l => (l.proto === "tcp" ? all || flags.has("t") : all || flags.has("u")));
    const proc = l => (flags.has("p") ? (c.root ? (name === "ss" ? `users:(("${l.prog}",pid=${l.pid},fd=6))` : `${l.pid}/${l.prog}`) : name === "ss" ? "" : "-") : "");
    if (name === "netstat") {
        return ["Active Internet connections (only servers)", "Proto Recv-Q Send-Q Local Address           Foreign Address         State       PID/Program name",
            ...rows.map(l => `${l.proto.padEnd(5)} ${"0".padStart(6)} ${"0".padStart(6)} ${`${l.addr}:${l.port}`.padEnd(23)} ${"0.0.0.0:*".padEnd(23)} ${(l.proto === "tcp" ? "LISTEN" : "").padEnd(11)} ${proc(l)}`)];
    }
    return ["Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process",
        ...rows.map(l => `${l.proto.padEnd(5)} ${(l.proto === "tcp" ? "LISTEN" : "UNCONN").padEnd(6)} 0      ${l.proto === "tcp" ? "511" : "0  "}    ${`${l.addr}:${l.port}`.padStart(18)}       0.0.0.0:*     ${proc(l)}`)];
}

/** TCP qoşulması: {ok} | {ok:false, kind:"refused"|"timeout"|"noroute"} + hədəf cihaz. */
export function tcpConnect(c, ipAddr, port) {
    if (isLocal(c, ipAddr)) {
        const l = listeners(c.lab, c.dev).find(x => x.proto === "tcp" && x.port === port);
        return l ? {ok: true, dev: c.dev, local: l} : {ok: false, kind: "refused"};
    }
    const src = nics(c.dev).filter(p => p.l3.ip && linkUp(c, p));
    if (!src.length || (!src.some(p => sameSubnet(ipAddr, p.l3.ip, p.l3.mask)) && !c.dev.cfg.gateway && !(c.dev.cfg.routes || []).length)) return {ok: false, kind: "unreach"};
    const r = safe(() => c.lab.engine?.tcp?.(c.dev.id, ipAddr, port));
    if (r?.ok) return {ok: true, dev: findByIp(c.lab, ipAddr)?.dev || null};
    if (r?.reason === "service-down") return {ok: false, kind: "refused"};
    if (["no-route", "arp-fail", "link-down", "no-gateway", "power-off", "not-booted"].includes(r?.reason)) return {ok: false, kind: "noroute"};
    return {ok: false, kind: "timeout"};
}
const connErr = {refused: "Connection refused", timeout: "Connection timed out", noroute: "No route to host", unreach: "Network is unreachable"};

function parseUrl(text) {
    const m = /^(?:(https?):\/\/)?([^/:\s]+)(?::(\d+))?(\/\S*)?$/.exec(text || "");
    if (!m) return null;
    return {scheme: m[1] || "http", host: m[2], port: m[3] ? +m[3] : m[1] === "https" ? 443 : 80, path: m[4] || "/"};
}

function fetchPage(c, url) {
    refreshPages(c.lab, c.dev);                                         // `echo … > index.html && curl localhost` — eyni sətirdə də təzə məzmun
    const u = parseUrl(url);
    if (!u) return {err: `curl: (3) URL rejected: Malformed input to a URL function`, code: 3};
    const res = lookup(c, u.host);
    if (res.error) return {err: `curl: (6) Could not resolve host: ${u.host}`, code: 6};
    const t = tcpConnect(c, res.ip, u.port);
    if (!t.ok) return {err: t.kind === "timeout" ? `curl: (28) Failed to connect to ${u.host} port ${u.port} after 5002 ms: Timeout was reached` : `curl: (7) Failed to connect to ${u.host} port ${u.port} after 2 ms: ${connErr[t.kind]}`, code: t.kind === "timeout" ? 28 : 7};
    if (u.scheme === "https" && Math.abs(clockSkew(c.dev)) > 86400) return {err: "curl: (60) SSL certificate problem: certificate is not yet valid (check the system clock)", code: 60};
    const svc = t.local ? t.local : (t.dev?.services || []).find(s => s.proto === "tcp" && s.port === u.port && s.up);
    const page = svc?.page || {title: u.host, body: `It works! (${u.host})`, status: 200};
    const html = page.html || `<!DOCTYPE html>\n<html>\n<head><title>${page.title || ""}</title></head>\n<body>\n${page.body || ""}\n</body>\n</html>`;
    return {page, html, u, server: /nginx/.test(html) || svc?.unit === "nginx" ? "nginx/1.24.0" : svc?.unit === "apache2" ? "Apache/2.4.58" : "httpd"};
}

function curl(c, args) {
    const {flags, pos, vals} = parseArgs(args, "omXHdw");
    if (!pos[0]) return fail("curl: try 'curl --help' for more information", 2);
    const r = fetchPage(c, pos[0]);
    if (r.err) return fail(r.err, r.code);
    const status = r.page.status || 200;
    const head = [`HTTP/1.1 ${status} ${status === 200 ? "OK" : status === 403 ? "Forbidden" : "Error"}`, `Server: ${r.server}`, "Content-Type: text/html", `Content-Length: ${r.html.length}`, "Connection: keep-alive", ""];
    if (flags.has("I") || flags.has("head")) return head;
    if (vals.o && vals.o !== "/dev/null") {
        const p = c.path(vals.o);
        if (!c.canWrite(p)) return fail(`curl: (23) Failure writing output to destination: Permission denied`, 23);
        const e = c.fs.write(p, r.html);
        return e ? fail(`curl: (23) Failure writing output to destination: ${e}`, 23) : [];
    }
    if (vals.o === "/dev/null") return vals.w ? [String(status)] : [];
    return [...(flags.has("i") ? head : []), ...r.html.replace(/\n$/, "").split("\n")];
}

function wget(c, args) {
    const url = args.find(a => !a.startsWith("-"));
    if (!url) return fail("wget: missing URL");
    const r = fetchPage(c, url);
    if (r.err) return fail(r.err.replace(/^curl: \(\d+\) /, "wget: "), 4);
    const file = c.path("index.html");
    if (!c.canWrite(file)) return fail("index.html: Permission denied");
    c.fs.write(file, r.html);
    return [`--${url}--`, `Connecting to ${r.u.host}:${r.u.port}... connected.`, "HTTP request sent, awaiting response... 200 OK", `Length: ${r.html.length} [text/html]`, "Saving to: 'index.html'", "", `'index.html' saved [${r.html.length}/${r.html.length}]`];
}

function dns(c, args, stdin, name) {
    const names = args.filter(a => !a.startsWith("+") && !a.startsWith("-") && !a.startsWith("@") && !/^(A|AAAA|ANY|MX|NS)$/.test(a));
    const q = names[0];
    if (!q) return fail(name === "dig" ? "usage: dig [@server] name [+short]" : `usage: ${name} name`);
    const given = (args.find(a => a.startsWith("@")) || "").slice(1) || ((name === "nslookup" || name === "host") && names[1]) || "";
    const explicit = !given ? "" : ipValid(given) ? given : lookup(c, given).ip || "";
    if (given && !explicit) return fail(`${name}: couldn't get address for '${given}': not found`);
    const res = ipValid(q) ? {ip: q} : dnsQuery(c, q, explicit || undefined);
    const server = res.server || explicit || (c.dev.cfg.dns || [])[0] || "";
    const down = res.error === "dns" || res.error === "refused";
    const downMsg = [`;; communications error to ${server || "127.0.0.53"}#53: ${res.error === "refused" ? "connection refused" : "timed out"}`, ";; no servers could be reached"];
    const short = args.includes("+short");
    if (name === "dig") {
        if (short) return res.ip ? [res.ip] : [];
        if (down) return fail(downMsg, 9);
        return [`; <<>> DiG 9.18.28 <<>> ${args.join(" ")}`, ";; global options: +cmd", ";; Got answer:", `;; ->>HEADER<<- opcode: QUERY, status: ${res.ip ? "NOERROR" : "NXDOMAIN"}, id: 40${q.length}7`, `;; flags: qr rd ra; QUERY: 1, ANSWER: ${res.ip ? 1 : 0}, AUTHORITY: 0, ADDITIONAL: 1`, "",
            ";; QUESTION SECTION:", `;${q}.\t\t\tIN\tA`, "", ...(res.ip ? [";; ANSWER SECTION:", `${q}.\t\t300\tIN\tA\t${res.ip}`, ""] : []), ";; Query time: 2 msec", `;; SERVER: ${res.server || server || "127.0.0.53"}#53(${res.server || server || "127.0.0.53"}) (UDP)`];
    }
    if (name === "host") return res.ip ? [...(explicit ? ["Using domain server:", `Name: ${given}`, `Address: ${explicit}#53`, "Aliases: ", ""] : []), `${q} has address ${res.ip}`] : fail(res.error === "nx" ? `Host ${q} not found: 3(NXDOMAIN)` : downMsg);
    if (down) return fail(downMsg);
    const head = [`Server:\t\t${res.server || server || "127.0.0.53"}`, `Address:\t${res.server || server || "127.0.0.53"}#53`, ""];
    return res.ip ? [...head, "Non-authoritative answer:", `Name:\t${q}`, `Address: ${res.ip}`] : {out: [...head, `** server can't find ${q}: NXDOMAIN`], code: 1};
}

function setHostname(c, name) {
    c.os.hostname = name; c.dev.cfg.hostname = name;
    c.os.files["/etc/hostname"] = `${name}\n`;
    const hosts = c.os.files["/etc/hosts"] || "";
    c.os.files["/etc/hosts"] = /^127\.0\.1\.1\s/m.test(hosts) ? hosts.replace(/^127\.0\.1\.1\s.*$/m, `127.0.1.1 ${name}`) : `${hosts}127.0.1.1 ${name}\n`;
    c.lab.changed("server", {dev: c.dev.id});
}

function ssh(c, args) {
    const {pos, vals} = parseArgs(args, "pilo");
    if (!pos[0]) return fail("usage: ssh [-p port] [user@]hostname");
    const [user, host] = pos[0].includes("@") ? pos[0].split("@") : [vals.l || c.user, pos[0]];
    const port = parseInt(vals.p ?? "22", 10);
    const res = lookup(c, host);
    if (res.error) return fail(`ssh: Could not resolve hostname ${host}: ${res.error === "nx" ? "Name or service not known" : "Temporary failure in name resolution"}`, 255);
    const t = tcpConnect(c, res.ip, port);
    if (!t.ok) return fail(`ssh: connect to host ${host} port ${port}: ${connErr[t.kind]}`, 255);
    const target = t.dev;
    const pre = [`Warning: Permanently added '${host}' (ED25519) to the list of known hosts.`];
    if (target && isHostDev(target) && target.os?.distro === "linux") {
        const conf = sshdConf(target.os.files);
        if (!conf.passAuth) return fail(`${user}@${host}: Permission denied (publickey).`, 255);
        if (user === "root") return fail([...pre, `${user}@${host}: Permission denied (publickey,password).`, "(root parolla SSH girişi bağlıdır: PermitRootLogin prohibit-password)"], 255);
        c.sess.nestedHost = host;
        return {out: pre, code: 0, nest: c.spawn(target, {remote: ownIps(c)[0] || "127.0.0.1", user, host})};
    }
    const foreign = target && target.id !== c.dev.id ? safe(() => c.lab.cli(target.id, {fresh: true})) : null;
    if (!foreign) return fail(`ssh: connect to host ${host} port ${port}: Connection refused`, 255);
    c.sess.nestedHost = host;
    return {out: [...pre, ...(foreign.banner?.() || [])], code: 0, nest: foreign};
}

export const NET_CMDS = {
    ip, ping, traceroute, tracepath: traceroute, ss, netstat: (c, args, stdin) => (args.some(a => /r/.test(a) && a.startsWith("-") && !/[tul]/.test(a)) ? NET_CMDS.route(c, ["-n"]) : ss(c, args, stdin, "netstat")),
    curl, wget, dig: dns, nslookup: dns, host: dns, ssh,
    ifconfig(c) {
        return nics(c.dev).flatMap(p => [`${p.id}: flags=${linkUp(c, p) ? "4163<UP,BROADCAST,RUNNING,MULTICAST>" : p.admin ? "4099<UP,BROADCAST,MULTICAST>" : "4098<BROADCAST,MULTICAST>"}  mtu 1500`,
            ...(p.l3.ip ? [`        inet ${p.l3.ip}  netmask ${prefixToMask(p.l3.mask)}  broadcast ${broadcast(p.l3.ip, p.l3.mask)}`] : []), `        ether ${p.mac.toLowerCase()}  txqueuelen 1000  (Ethernet)`, ""]);
    },
    route(c) {
        const rows = routeLines(c).map(r => {
            const m = /^(\S+)(?: via (\S+))? dev (\S+)/.exec(r);
            const cidr = m[1] === "default" ? {ip: "0.0.0.0", prefix: 0} : parseCidr(m[1]);
            return `${cidr.ip.padEnd(15)} ${(m[2] || "0.0.0.0").padEnd(15)} ${prefixToMask(cidr.prefix).padEnd(15)} ${m[2] ? "UG" : "U "}    0      0        0 ${m[3]}`;
        });
        return ["Kernel IP routing table", "Destination     Gateway         Genmask         Flags Metric Ref    Use Iface", ...rows];
    },
    arp(c) {
        const rows = safe(() => c.lab.engine?.arpTable?.(c.dev.id)) || [];
        return ["Address                  HWtype  HWaddress           Flags Mask            Iface", ...rows.map(r => `${String(r.ip).padEnd(24)} ether   ${String(r.mac).toLowerCase()}   C                     ${r.if || nics(c.dev)[0]?.id}`)];
    },
    nc(c, args) {
        const {pos} = parseArgs(args, "w");
        if (pos.length < 2) return fail("usage: nc -zv host port");
        const res = lookup(c, pos[0]);
        if (res.error) return fail(`nc: getaddrinfo for host "${pos[0]}" port ${pos[1]}: Temporary failure in name resolution`);
        const t = tcpConnect(c, res.ip, +pos[1]);
        return t.ok ? [`Connection to ${pos[0]} (${res.ip}) ${pos[1]} port [tcp/*] succeeded!`] : fail(`nc: connect to ${pos[0]} (${res.ip}) port ${pos[1]} (tcp) failed: ${connErr[t.kind]}`);
    },
    hostname(c, args) {
        if (args[0] === "-I") return [ownIps(c).join(" ")];
        if (args[0] === "-f") return [c.os.search ? `${c.hostname()}.${c.os.search}` : c.hostname()];
        if (args[0] && !args[0].startsWith("-")) {
            if (!c.root) return fail("hostname: you must be root to change the host name");
            c.os.hostname = args[0]; c.dev.cfg.hostname = args[0];        // müvəqqəti: /etc/hostname dəyişmir → reboot-da geri qayıdır
            return [];
        }
        return [c.hostname()];
    },
    hostnamectl(c, args) {
        if (args[0] === "set-hostname" || args[0] === "hostname") {
            if (!args[1]) return [c.hostname()];
            if (!c.root) return fail("Could not set static hostname: Access denied");
            if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(args[1])) return fail(`Invalid hostname '${args[1]}'`);
            setHostname(c, args[1]);
            return [];
        }
        return [` Static hostname: ${c.hostname()}`, "       Icon name: computer-server", `         Chassis: ${c.dev.hw.virtual ? "vm" : "server"}`, `  Virtualization: ${c.dev.hw.virtual ? "vhost" : "none"}`, "Operating System: Linux Server 24.04 LTS", "          Kernel: Linux 6.8.0-45-generic", "    Architecture: x86-64", ` Hardware Vendor: ${c.dev.hw.virtual ? "vHost" : "Nimbus Systems"}`];
    },
    netplan(c, args) {
        const verb = args[0];
        if (!verb || verb === "help" || verb === "--help") return ["usage: netplan [-h] COMMAND", "  apply     Apply current netplan config to running system", "  try       Try to apply a new netplan config, with automatic rollback", "  generate  Generate backend specific configuration files", "  get       Show the merged configuration"];
        if (verb === "get") return netplanFiles(c.os).flatMap(f => (c.os.files[f] || "").replace(/\n$/, "").split("\n"));
        if (!c.root) return fail("Permission denied: netplan requires root privileges (try: sudo netplan " + verb + ")");
        if (verb === "generate") {
            for (const f of netplanFiles(c.os)) { const r = parseNetplan(c.os.files[f], f); if (!r.ok) return fail(r.error); }
            return [];
        }
        if (verb !== "apply" && verb !== "try") return fail(`netplan: unknown command '${verb}'`, 2);
        const res = applyNetplan(c.lab, c.dev);
        if (!res.ok) return fail(res.lines);
        syslog(c.lab, c.dev, "systemd-networkd", "netplan configuration applied");
        syncServices(c.lab, c.dev);
        c.lab.changed("server", {dev: c.dev.id, net: true});
        return verb === "try" ? [...res.lines, "Do you want to keep these settings?", "Configuration accepted."] : res.lines;
    },
    resolvectl(c, args) {
        if (args[0] === "dns" && args.length >= 3) {
            if (!c.root) return fail("Failed to set DNS configuration: Access denied");
            const list = args.slice(2).filter(ipValid);
            c.dev.cfg.dns = list;
            c.lab.changed("server", {dev: c.dev.id, net: true});
            return [];
        }
        const dnsList = c.dev.cfg.dns || [];
        return ["Global", "         Protocols: -LLMNR -mDNS -DNSOverTLS DNSSEC=no/unsupported", "  resolv.conf mode: stub", "", ...nics(c.dev).flatMap((p, i) => [`Link ${i + 2} (${p.id})`, `    Current Scopes: ${dnsList.length && p.l3.ip ? "DNS" : "none"}`, ...(dnsList.length && p.l3.ip ? [`Current DNS Server: ${dnsList[0]}`, `       DNS Servers: ${dnsList.join(" ")}`] : []), ...(c.os.search ? [`        DNS Domain: ${c.os.search}`] : []), ""])];
    },
};
