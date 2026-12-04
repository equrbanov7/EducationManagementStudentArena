// İT laboratoriyası — «Workstation OS» əmr sətrinin şəbəkə əmrləri (çıxış real ƏS-dəki kimi ingiliscədir).
// Hər əmr: fn({lab, dev}, args) → sətirlər ([string | {text, delay}]). Təsirlər dərhal tətbiq olunur.
import {
    eng, adapters, adapterInfo, isIp, prefixToMask, macDash, resolveName, dhcpAcquire, dhcpDrop,
    netOf, intToIp, deliveredTo, portOf,
} from "./pc_net.js";

export const OS_NAME = "Workstation OS";
export const OS_VERSION = "10.4.2612";

function row(label, value = "") {
    let text = "   " + label;
    if (label === "Connection-specific DNS Suffix") text += "  . :";
    else {
        for (let i = text.length; i <= 35; i++) text += i % 2 === 1 ? "." : " ";
        text += " :";
    }
    return value === "" ? text : `${text} ${value}`;
}
const stamp = (lab, plusSec = 0) => {
    const t = Math.floor(lab.world.clock + plusSec);
    const hh = String(9 + Math.floor(t / 3600) % 12).padStart(2, "0"), mm = String(Math.floor(t / 60) % 60).padStart(2, "0"), ss = String(t % 60).padStart(2, "0");
    return `04.12.2026 ${hh}:${mm}:${ss}`;
};
const infos = (lab, dev) => adapters(dev).map(a => adapterInfo(lab, dev, a));
const adapterTitle = info => (info.kind === "wifi" ? `Wireless LAN adapter ${info.label}:` : `Ethernet adapter ${info.label}:`);

function ipconfigShow(lab, dev, all) {
    const out = ["", `${OS_NAME} IP Configuration`, ""];
    if (all) {
        out.push(row("Host Name", dev.cfg.hostname || dev.name), row("Primary Dns Suffix", ""), row("Node Type", "Hybrid"),
            row("IP Routing Enabled", "No"), row("WINS Proxy Enabled", "No"), "");
    }
    for (const info of infos(lab, dev)) {
        out.push("", adapterTitle(info), "");
        if (!info.up) out.push(row("Media State", "Media disconnected"));
        out.push(row("Connection-specific DNS Suffix"));
        if (all) {
            out.push(row("Description", info.kind === "wifi" ? "Dual Band Wireless-AC Adapter" : "Gigabit Network Connection"),
                row("Physical Address", macDash(info.mac)), row("DHCP Enabled", info.dhcp ? "Yes" : "No"),
                row("Autoconfiguration Enabled", "Yes"));
        }
        if (!info.up || !info.ip) continue;
        if (info.apipa) out.push(row("Autoconfiguration IPv4 Address", info.ip + (all ? "(Preferred)" : "")));
        else out.push(row("IPv4 Address", info.ip + (all ? "(Preferred)" : "")));
        out.push(row("Subnet Mask", info.mask));
        if (all && info.dhcp && !info.apipa) {
            out.push(row("Lease Obtained", stamp(lab)), row("Lease Expires", stamp(lab, 86400).replace("04.12", "05.12")));
        }
        out.push(row("Default Gateway", info.gateway));
        if (all) {
            if (info.dhcp && info.dhcpServer) out.push(row("DHCP Server", info.dhcpServer));
            if (info.dns.length) {
                out.push(row("DNS Servers", info.dns[0]));
                for (const extra of info.dns.slice(1)) out.push(" ".repeat(39) + extra);
            }
            out.push(row("NetBIOS over Tcpip", "Enabled"));
        }
    }
    return out;
}

export function ipconfig({lab, dev}, args) {
    const flag = (args[0] || "").toLowerCase();
    if (!flag) return ipconfigShow(lab, dev, false);
    if (flag === "/all") return ipconfigShow(lab, dev, true);
    if (flag === "/release" || flag === "/renew") {
        const list = adapters(dev);
        const dhcpOnes = list.filter(a => a.port.l3?.dhcp);
        if (!dhcpOnes.length) {
            return ["", `${OS_NAME} IP Configuration`, "", "The operation failed as no adapter is in the state permissible for", "this operation."];
        }
        const pre = ["", `${OS_NAME} IP Configuration`, ""];
        const errors = [];
        let waited = 0;
        for (const a of dhcpOnes) {
            const info = adapterInfo(lab, dev, a);
            if (!info.up) {
                errors.push(`No operation can be performed on ${info.label} while it has its media disconnected.`);
                continue;
            }
            if (flag === "/release") { dhcpDrop(lab, dev, a.port); continue; }
            const res = dhcpAcquire(lab, dev, a.port);
            if (!res.ok) {
                waited = 2600;
                errors.push(`An error occurred while renewing interface ${info.label} : unable to contact your DHCP server. Request has timed out.`);
            } else waited = Math.max(waited, 700);
        }
        const shown = ipconfigShow(lab, dev, false).slice(3);
        const body = [...errors, ...shown];
        if (body.length && waited) body[0] = {text: typeof body[0] === "string" ? body[0] : body[0].text, delay: waited};
        return [...pre, ...body];
    }
    if (flag === "/flushdns") return ["", `${OS_NAME} IP Configuration`, "", "Successfully flushed the DNS Resolver Cache."];
    if (flag === "/?" || flag === "/help") {
        return ["", "USAGE:", "    ipconfig [/all | /release | /renew | /flushdns]", "", "    /all        Display full configuration information.",
            "    /release    Release the IPv4 address for the adapter.", "    /renew      Renew the IPv4 address for the adapter.",
            "    /flushdns   Purges the DNS Resolver cache."];
    }
    return ["", "Error: unrecognized or incomplete command line.", "", "USAGE:", "    ipconfig [/all | /release | /renew | /flushdns]"];
}

// ── ping ──
const LOCAL_FAIL = new Set(["no-ip", "link-down", "port-shutdown", "wifi-down", "power-off", "not-booted", "no-gateway", "no-engine"]);
const TTL_BASE = {pc: 128, laptop: 128, router: 255, switch: 255, l3switch: 255, firewall: 255, isp: 255, ap: 64, printer: 64};

function hopIp(lab, hop) {
    const port = hop?.inIf ? portOf(lab.world, hop.dev, hop.inIf) : null;
    if (port?.l3?.ip) return port.l3.ip;
    const d = lab.world.devices[hop?.dev];
    return d?.ports.find(p => p.l3?.ip)?.l3.ip || Object.values(d?.cfg?.svis || {}).find(v => v?.ip)?.ip || "";
}

/** Uğursuz ping-in ekrandakı sətri (mühərrikin səbəb kodundan). `counts` — bu sətir «Received» sayılırmı (real ƏS qəribəliyi). */
export function pingFailure(lab, dev, res) {
    const reason = res.reason || "timeout";
    const hops = res.hops || [];
    const last = hops[hops.length - 1];
    const local = !last || last.dev === dev.id;
    const myIp = adapters(dev).map(a => a.port.l3?.ip).find(Boolean) || "";
    if (local && LOCAL_FAIL.has(reason)) return {text: "PING: transmit failed. General failure. ", counts: false, delay: 250};
    if (local && reason === "no-route") return {text: "PING: transmit failed. General failure. ", counts: false, delay: 250};
    if (local && reason === "arp-fail" && myIp) return {text: `Reply from ${myIp}: Destination host unreachable.`, counts: true, delay: 900};
    if (!local && (reason === "no-route" || reason === "acl-deny")) {
        const ip = hopIp(lab, last) || dev.cfg.gateway;
        if (ip) return {text: `Reply from ${ip}: Destination net unreachable.`, counts: true, delay: 350};
    }
    if (!local && reason === "ttl") {
        const ip = hopIp(lab, last) || dev.cfg.gateway;
        if (ip) return {text: `Reply from ${ip}: TTL expired in transit.`, counts: true, delay: 350};
    }
    return {text: "Request timed out.", counts: false, delay: 1100};
}

export function ping({lab, dev}, args) {
    let count = 4, forever = false, target = "", size = 32;
    for (let i = 0; i < args.length; i++) {
        const a = args[i].toLowerCase();
        if (a === "-t" || a === "/t") forever = true;
        else if (a === "-n" || a === "/n") {
            count = Number(args[++i]);
            if (!Number.isInteger(count) || count < 1) return ["Bad value for option -n, valid range is from 1 to 4294967295."];
        } else if (a === "-l" || a === "/l") size = Math.max(0, Math.min(65500, Number(args[++i]) || 32));
        else if (a === "-4" || a === "/4") continue;
        else if (a === "/?" || a === "-?") target = "";
        else target = args[i];
    }
    if (!target) {
        return ["", "Usage: ping [-t] [-n count] [-l size] target_name", "", "Options:", "    -t             Ping the specified host until stopped.",
            "    -n count       Number of echo requests to send.", "    -l size        Send buffer size."];
    }
    const name = resolveName(lab, dev.id, target);
    if (!name.ok) return [`Ping request could not find host ${target}. Please check the name and try again.`];
    const shown = forever ? 8 : Math.min(count, 20);
    const res = eng(lab, "ping", dev.id, name.ip, {count: shown, size}) || {ok: false, sent: shown, recv: 0, rtt: [], reason: "no-engine", hops: []};
    const out = ["", name.literal ? `Pinging ${name.ip} with ${size} bytes of data:` : `Pinging ${target} [${name.ip}] with ${size} bytes of data:`];
    const recv = Math.max(0, Math.min(shown, res.recv ?? (res.ok ? shown : 0)));
    const lost = shown - recv;
    const target_ = deliveredTo(lab, res, name.ip);
    const routed = (res.hops || []).filter(hp => hp.action === "route").length;
    const ttl = Math.max(1, (TTL_BASE[target_?.kind] ?? 64) - (res.ok || recv ? routed : 0));
    const fail = recv < shown ? pingFailure(lab, dev, {...res, reason: res.reason && res.reason !== "ok" ? res.reason : "timeout"}) : null;
    const rtts = [];
    let counted = 0;
    for (let i = 0; i < shown; i++) {
        if (i < lost) {                                   // itkilər əvvəldə olur (ARP gözləməsi) — real şəbəkədəki kimi
            out.push({text: fail.text, delay: fail.delay});
            if (fail.counts) counted++;
            continue;
        }
        const rtt = Number((res.rtt || [])[i - lost] ?? (res.rtt || [])[0] ?? 0.4);
        rtts.push(Math.round(rtt));
        out.push({text: `Reply from ${name.ip}: bytes=${size} time${rtt < 1 ? "<1ms" : "=" + Math.round(rtt) + "ms"} TTL=${ttl}`, delay: i ? 520 : 60});
        counted++;
    }
    if (fail && /General failure/.test(fail.text)) {
        out.push("", `Ping statistics for ${name.ip}:`, `    Packets: Sent = ${shown}, Received = 0, Lost = ${shown} (100% loss),`);
        return out;
    }
    const lostN = shown - counted;
    out.push("", `Ping statistics for ${name.ip}:`,
        `    Packets: Sent = ${shown}, Received = ${counted}, Lost = ${lostN} (${Math.round(lostN * 100 / shown)}% loss),`);
    if (rtts.length) {
        const avg = Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length);
        out.push("Approximate round trip times in milli-seconds:", `    Minimum = ${Math.min(...rtts)}ms, Maximum = ${Math.max(...rtts)}ms, Average = ${avg}ms`);
    }
    if (forever) out.push("Control-C", "^C");
    return out;
}

export function tracert({lab, dev}, args) {
    const target = args.find(a => !/^[-/]/.test(a));
    if (!target) return ["", "Usage: tracert [-d] [-h maximum_hops] target_name"];
    const name = resolveName(lab, dev.id, target);
    if (!name.ok) return [`Unable to resolve target system name ${target}.`];
    const res = eng(lab, "traceroute", dev.id, name.ip) || {ok: false, hops: [], reason: "no-engine"};
    const out = ["", name.literal ? `Tracing route to ${name.ip} over a maximum of 30 hops` : `Tracing route to ${target} [${name.ip}]`, ""];
    if (!name.literal) out.splice(2, 0, "over a maximum of 30 hops:");
    const ms = v => (v < 1 ? "   <1 ms" : String(Math.round(v)).padStart(5) + " ms");
    let n = 0;
    for (const hop of res.hops || []) {
        n = hop.n ?? n + 1;
        const num = String(n).padStart(3);
        if (hop.timeout || !hop.ip) out.push({text: `${num}     *        *        *     Request timed out.`, delay: 1300});
        else {
            const rtt = Number(hop.rtt ?? 0.5);
            out.push({text: `${num} ${ms(rtt)} ${ms(rtt)} ${ms(rtt)}  ${hop.name && !name.literal && hop.ip === name.ip ? `${target} [${hop.ip}]` : hop.ip}`, delay: 380});
        }
    }
    if (!res.ok) {
        const last = (res.hops || []).filter(hp => hp.ip).pop();
        if ((res.reason === "no-route" || res.reason === "acl-deny") && last) {
            out.push({text: `${String(n + 1).padStart(3)}  ${last.ip}  reports: Destination net unreachable.`, delay: 400});
        } else if (!(res.hops || []).length && LOCAL_FAIL.has(res.reason)) {
            out.push("  1  Transmit error: code 1231.");
        } else {
            for (let i = 0; i < 2; i++) out.push({text: `${String(++n).padStart(3)}     *        *        *     Request timed out.`, delay: 1300});
        }
    }
    out.push("", "Trace complete.");
    return out;
}

export function nslookup({lab, dev}, args) {
    const name = args.find(a => !a.startsWith("-"));
    const server = (dev.cfg.dns || [])[0] || "";
    if (!name) return [`Default Server:  UnKnown`, `Address:  ${server || "127.0.0.1"}`, "", "> (interactive mode is not available — use: nslookup <name>)"];
    if (!server) return ["*** Default servers are not available", "Server:  UnKnown", "Address:  127.0.0.1", "", `*** UnKnown can't find ${name}: No response from server`];
    const res = eng(lab, "resolve", dev.id, name) || {ok: false, reason: "no-engine"};
    const head = ["Server:  UnKnown", `Address:  ${res.server || server}`, ""];
    if (res.ok) return [...head, isIp(name) ? `Name:    ${res.name || name}` : `Name:    ${name}`, `Address:  ${res.ip}`, ""];
    if (res.reason === "dns-fail" || res.reason === "nxdomain") return [...head, `*** UnKnown can't find ${name}: Non-existent domain`];
    return [{text: "DNS request timed out.", delay: 1500}, "    timeout was 2 seconds.", ...head,
        {text: "DNS request timed out.", delay: 1500}, "    timeout was 2 seconds.", `*** Request to UnKnown timed-out`];
}

export function arp({lab, dev}, args) {
    const flag = (args[0] || "").toLowerCase();
    if (flag !== "-a" && flag !== "/a" && flag !== "-g") {
        return ["", "Displays and modifies the IP-to-Physical address translation tables.", "", "ARP -a [inet_addr]", "", "  -a            Displays current ARP entries."];
    }
    const table = eng(lab, "arpTable", dev.id);
    const rows = Array.isArray(table) ? table : [];
    const out = [];
    for (const info of infos(lab, dev)) {
        if (!info.up || !info.ip) continue;
        const mine = rows.filter(r => !r.if || r.if === info.id);
        if (!mine.length) continue;
        out.push("", `Interface: ${info.ip} --- 0x${(adapters(dev).findIndex(a => a.port.id === info.id) + 4).toString(16)}`,
            "  Internet Address      Physical Address      Type");
        for (const r of mine) out.push(`  ${String(r.ip).padEnd(22)}${macDash(r.mac).toLowerCase().padEnd(22)}${r.type || "dynamic"}`);
        const bc = intToIp((netOf(info.ip, info.prefix) | (~((0xffffffff << (32 - info.prefix)) >>> 0) >>> 0)) >>> 0);
        out.push(`  ${bc.padEnd(22)}${"ff-ff-ff-ff-ff-ff".padEnd(22)}static`);
    }
    return out.length ? out : ["No ARP Entries Found."];
}

export function routePrint({lab, dev}, args) {
    if ((args[0] || "").toLowerCase() !== "print") return ["", "Manipulates network routing tables.", "", "ROUTE PRINT"];
    const line = "=".repeat(75);
    const out = [line, "Interface List"];
    adapters(dev).forEach((a, i) => out.push(` ${String(i + 4).padStart(2)}...${String(a.port.mac || "").replace(/:/g, " ").toLowerCase()} ......${a.kind === "wifi" ? "Dual Band Wireless-AC Adapter" : "Gigabit Network Connection"}`));
    out.push("  1...........................Software Loopback Interface 1", line, "", "IPv4 Route Table", line, "Active Routes:",
        "Network Destination        Netmask          Gateway       Interface  Metric");
    const r = (net, mask, gw, ifc, metric) => out.push(`${net.padStart(17)}${mask.padStart(17)}${gw.padStart(17)}${ifc.padStart(16)}${String(metric).padStart(7)}`);
    const live = infos(lab, dev).filter(i => i.up && i.ip);
    for (const info of live) if (info.gateway) r("0.0.0.0", "0.0.0.0", info.gateway, info.ip, info.kind === "wifi" ? 35 : 25);
    r("127.0.0.0", "255.0.0.0", "On-link", "127.0.0.1", 331);
    r("127.0.0.1", "255.255.255.255", "On-link", "127.0.0.1", 331);
    for (const info of live) {
        r(intToIp(netOf(info.ip, info.prefix)), prefixToMask(info.prefix), "On-link", info.ip, 281);
        r(info.ip, "255.255.255.255", "On-link", info.ip, 281);
    }
    for (const rt of dev.cfg.routes || []) {
        if (rt?.net && rt.via) r(rt.net, prefixToMask(rt.mask), rt.via, live[0]?.ip || "0.0.0.0", rt.metric ?? 26);
    }
    r("224.0.0.0", "240.0.0.0", "On-link", "127.0.0.1", 331);
    out.push(line, "Persistent Routes:");
    const gwStatic = live.find(i => i.gateway && !i.dhcp);
    if (gwStatic) out.push("  Network Address          Netmask  Gateway Address  Metric", `${"0.0.0.0".padStart(17)}${"0.0.0.0".padStart(17)}${gwStatic.gateway.padStart(17)}  Default`);
    else out.push("  None");
    out.push(line);
    return out;
}

export function netstat({lab, dev}, args) {
    const out = ["", "Active Connections", "", "  Proto  Local Address          Foreign Address        State"];
    const listen = [["TCP", 135], ["TCP", 445], ...(dev.services || []).filter(sv => sv.up !== false).map(sv => [String(sv.proto).toUpperCase(), sv.port]), ["UDP", 68], ["UDP", 5353]];
    const flag = (args[0] || "").toLowerCase();
    if (flag && !/^[-/]a?n?o?$/.test(flag)) return ["", "Displays protocol statistics and current TCP/IP network connections.", "", "NETSTAT [-a] [-n]"];
    for (const [proto, port] of listen) {
        out.push(`  ${proto.padEnd(7)}${("0.0.0.0:" + port).padEnd(23)}${(proto === "TCP" ? "0.0.0.0:0" : "*:*").padEnd(23)}${proto === "TCP" ? "LISTENING" : ""}`);
    }
    const ip = infos(lab, dev).find(i => i.up && i.ip)?.ip;
    if (ip) out.push(`  ${"TCP".padEnd(7)}${(ip + ":139").padEnd(23)}${"0.0.0.0:0".padEnd(23)}LISTENING`);
    return out;
}

export function getmac({lab, dev}) {
    const out = ["", "Physical Address    Transport Name", "=================== =========================================================="];
    for (const info of infos(lab, dev)) out.push(`${macDash(info.mac).padEnd(20)}${info.up ? `\\Device\\Tcpip_{${info.id}}` : "Media disconnected"}`);
    return out;
}

export function systeminfo({lab, dev}) {
    const up = Math.floor(lab.world.clock);
    return ["", `Host Name:                 ${String(dev.cfg.hostname || dev.name).toUpperCase()}`, `OS Name:                   ${OS_NAME} Pro`,
        `OS Version:                ${OS_VERSION} Build 2612`, "OS Manufacturer:           Lab Systems", "System Type:               x64-based PC",
        `System Model:              ${dev.kind === "laptop" ? "Laptop L-14" : "Desktop D-400"}`, "Total Physical Memory:     16 384 MB",
        `System Up Time:            0 Days, ${Math.floor(up / 3600)} Hours, ${Math.floor(up / 60) % 60} Minutes, ${up % 60} Seconds`,
        `Network Card(s):           ${adapters(dev).length} NIC(s) Installed.`,
        ...infos(lab, dev).flatMap((i, n) => [`                           [${String(n + 1).padStart(2, "0")}]: ${i.kind === "wifi" ? "Dual Band Wireless-AC Adapter" : "Gigabit Network Connection"}`,
            `                                 Connection Name: ${i.label}`, ...(i.up && i.ip ? [`                                 DHCP Enabled:    ${i.dhcp ? "Yes" : "No"}`, `                                 IP address(es):  ${i.ip}`] : ["                                 Status:          Media disconnected"])])];
}

export const HELP = [
    "For more information on a specific command, type HELP command-name", "",
    "ARP            Displays the IP-to-Physical address translation table (arp -a).",
    "CLS            Clears the screen.",
    "CONSOLE        Opens the serial console (COM port) of the device on the console cable.",
    "CURL           Requests a web page and prints the response.",
    "ECHO           Displays messages.",
    "EXIT           Quits the command interpreter or closes a remote session.",
    "GETMAC         Displays the MAC addresses of network adapters.",
    "HOSTNAME       Prints the name of the current host.",
    "IPCONFIG       Displays or renews the IP configuration (/all, /release, /renew).",
    "NETSTAT        Displays listening ports and connections (netstat -an).",
    "NSLOOKUP       Queries the DNS server for a name.",
    "PING           Sends ICMP echo requests to a host (-t, -n count).",
    "ROUTE          Displays the routing table (route print).",
    "SSH            Opens a secure shell session (ssh user@host).",
    "SYSTEMINFO     Displays system configuration.",
    "TELNET         Opens a telnet session (telnet host [port]).",
    "TRACERT        Traces the route packets take to a host.",
    "VER            Displays the operating system version.",
    "WHOAMI         Displays the current user.",
];
