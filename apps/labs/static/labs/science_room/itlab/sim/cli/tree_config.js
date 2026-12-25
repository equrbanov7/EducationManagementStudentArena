// NOS CLI — qlobal konfiqurasiya rejimi «(config)#»: hostname, enable secret, banner, ip route, DHCP, NAT, ACL,
// VLAN, interface, spanning-tree, line, username, firewall zonaları və qaydaları.
import {parseAclRule, readPortSelector, readSelector} from "./acl.js";
import {readRange} from "./ifnames.js";
import {grammar, tokenize} from "./parser.js";
import {aclIsStandard, policyText} from "./show_run.js";
import {bag, dhcpOf, list, natOf} from "./state.js";
import {expandList, isHash, maskToLen, netOf, secretHash} from "./util.js";

const WORDS = {
    "ip": "Global IP configuration subcommands", "no": "Negate a command or set its defaults", "enable": "Modify enable password parameters",
    "banner": "Define a login banner", "ip dhcp": "Configure DHCP server and relay parameters", "ip nat": "NAT configuration commands",
    "ip nat inside": "Inside address translation", "ip nat inside source": "Source address translation",
    "ip nat inside source list": "Specify access list describing local addresses", "ip nat inside source static": "Specify static local->global mapping",
    "ip access-list": "Named access-list", "ip domain-name": "Define the default domain name", "ip name-server": "Specify address of name server to use",
    "ip ssh": "Configure ssh options", "line": "Configure a terminal line", "spanning-tree": "Spanning Tree Subsystem",
    "spanning-tree vlan": "VLAN Switch Spanning Tree", "spanning-tree mode": "Spanning tree operating mode", "crypto": "Encryption module",
    "crypto key": "Long term key operations", "crypto key generate": "Generate new keys", "zone": "Firewall zone configuration",
    "policy": "Zone policy: policy from <zone> to <zone> permit|deny <proto> <src> <dst> [port] [log]", "policy from": "Source zone",
    "to": "Destination zone", "permit": "Allow matching traffic", "deny": "Drop matching traffic", "interface": "Select an interface to configure",
    "interface range": "interface range command", "service": "Modify use of network based services", "router": "Enable a routing process",
    "username": "Establish User Name Authentication", "secret": "Specify the secret for the user", "password": "Specify the password for the user",
    "privilege": "Set user privilege level", "standard": "Standard Access List", "extended": "Extended Access List", "overload": "Overload an address translation",
    "tcp": "Transmission Control Protocol", "udp": "User Datagram Protocol", "icmp": "Internet Control Message Protocol", "log": "Log matches",
    "<name>": "Name", "<net>": "Destination prefix", "<via>": "Forwarding router's address", "<metric>": "Distance metric for this route",
    "<acl>": "Access list number or name", "<src>": "Source: any | A.B.C.D | A.B.C.D/len", "<dst>": "Destination: any | A.B.C.D | A.B.C.D/len",
    "<port>": "Destination port: 443 | 80,443 | 1000-2000", "<from>": "Source zone name, or any",
    "<to>": "Destination zone name, any, or self = traffic addressed to the firewall itself (mgmt ssh/https, ping): permitted by default, 'to self' rules restrict it", "<ids>": "VLAN IDs 1-4094 (e.g. 10 or 10,20,30-35)",
    "<range>": "Interface range, e.g. gi0/1 - 4 , gi0/10", "<rule>": "permit|deny <source> — or <proto> <source> <destination> [eq <port>]",
    "version": "Configuration file version (ignored)", "vlan": "Vlan commands", "hostname": "Set system's network name",
    "do": "To run exec commands in config mode", "access-list": "Add an access list entry",
};

function setSecret(text) {
    const m = /^(\d)\s+(\S+)$/.exec(text.trim());
    if (m && isHash(m[2])) return m[2];
    return secretHash(m && m[1] === "0" ? m[2] : text.trim());
}

function aclRule(c, name, action, text, pos, standard) {
    const toks = tokenize(text);
    const res = parseAclRule(action, toks, standard);
    if (res.error === "incomplete") { c.out("% Incomplete command."); return; }
    if (res.error) { c.bad(pos + (toks[res.at]?.pos ?? 0)); return; }
    bag(c.cfg, "acls");
    (c.cfg.acls[name] ||= []).push(res.entry);
    c.touch();
}

export function addAclEntry(c, name, action, text, pos, standard) { aclRule(c, name, action, text, pos, standard); }

function numberedAcl(c, a) {
    const m = /^(permit|deny)\s*(.*)$/i.exec(a.rule);
    if (!m) { c.bad(a._at.rule); return; }
    aclRule(c, String(a.n), m[1].toLowerCase(), m[2], a._at.rule + a.rule.length - m[2].length, a.n < 100);
}

function ipRoute(c, a) {
    const len = maskToLen(a.mask);
    if (len < 0) { c.err("Invalid mask"); return; }
    const net = netOf(a.net, len);
    if (net !== a.net) { c.err("Inconsistent address and mask"); return; }
    const routes = list(c.cfg, "routes");
    const same = r => r.net === net && r.mask === len && (!a.via || r.via === a.via);
    if (a.no) {
        const before = routes.length;
        c.cfg.routes = routes.filter(r => !same(r));
        if (c.cfg.routes.length === before) c.err("No matching route to delete");
        else c.touch();
        return;
    }
    if (!routes.some(same)) routes.push(a.metric && a.metric !== 1 ? {net, mask: len, via: a.via, metric: a.metric} : {net, mask: len, via: a.via});
    c.touch();
}

function natStatic(c, a) {
    const nat = natOf(c.cfg);
    const entry = a.proto ? {proto: a.proto, insideIp: a.lip, insidePort: a.lport, outsidePort: a.gport} : {proto: "ip", insideIp: a.lip};
    if (a.target) entry.outIf = a.target.id;
    else entry.outsideIp = a.gip;
    const same = s => s.insideIp === entry.insideIp && (s.proto || "ip") === entry.proto && s.insidePort === entry.insidePort && s.outsidePort === entry.outsidePort;
    nat.static = nat.static.filter(s => !same(s));
    if (!a.no) nat.static.push(entry);
    c.touch();
}

function vlanCmd(c, a) {
    const ids = expandList(a.ids);
    if (!ids) { c.bad(a._at.ids); return; }
    const vlans = bag(c.cfg, "vlans");
    if (a.no) {
        for (const id of ids) {
            if (id === 1) { c.out("%Default VLAN 1 may not be deleted."); continue; }
            delete vlans[id];
        }
        c.touch();
        return;
    }
    for (const id of ids) vlans[id] ||= {name: `VLAN${String(id).padStart(4, "0")}`};
    c.touch();
    c.mode("vlan", {ids});
}

function enterInterface(c, refs, range) {
    for (const ref of refs) {
        if (ref.kind === "svi") {
            const svis = bag(c.cfg, "svis");
            if (!svis[ref.vlan]) { svis[ref.vlan] = {ip: "", mask: 0, admin: ref.vlan !== 1}; c.touch(); }
        } else if (ref.kind === "sub") {
            const subs = bag(c.cfg, "subifs");
            if (!subs[ref.id]) { subs[ref.id] = {vlan: 0, ip: "", mask: 0}; c.touch(); }
        }
    }
    c.mode("if", {refs, range});
}

function removeInterface(c, a) {
    const ref = a.target;
    if (ref.kind === "phys") { c.err("Removal of physical interfaces is not permitted"); return; }
    if (ref.kind === "svi") delete bag(c.cfg, "svis")[ref.vlan];
    else delete bag(c.cfg, "subifs")[ref.id];
    for (const key of ["helpers", "aclBind"]) if (c.cfg[key]) delete c.cfg[key][ref.id];
    c.touch();
}

/** «self» — firewall-un özünə ünvanlanmış trafik (idarəetmə ssh/https, ping); «any» — istənilən zona. Zona adı kimi yaradıla bilməz. */
const RESERVED_ZONES = new Set(["self", "any"]);

function policy(c, a) {
    const zones = c.cfg.zones || {};
    if (a.from === "self") { c.err("Traffic originated by the firewall itself is not filtered; 'self' is valid only as the destination zone"); return; }
    for (const z of [a.from, a.to]) {
        if (!zones[z] && !RESERVED_ZONES.has(z)) { c.err(`Zone ${z} does not exist (create it with: zone security ${z})`); return; }
    }
    const src = readSelector(a.src), dst = readSelector(a.dst);
    if (!src) { c.bad(a._at.src); return; }
    if (!dst) { c.bad(a._at.dst); return; }
    const entry = {from: a.from, to: a.to, action: a.action, proto: a.proto, src, dst, port: "any"};
    if (a.port !== undefined) {
        const port = readPortSelector(a.port);
        if (port === null || (a.proto !== "tcp" && a.proto !== "udp" && port !== "any")) { c.bad(a._at.port); return; }
        entry.port = port;
    }
    if (a.has("log")) entry.log = true;
    const policies = list(c.cfg, "policies");
    const text = policyText(entry).replace(/ log$/, "");
    const at = policies.findIndex(p => policyText(p).replace(/ log$/, "") === text);
    if (a.no) {
        if (at < 0) { c.err("No such policy"); return; }
        policies.splice(at, 1);
    } else if (at < 0) policies.push(entry);
    else policies[at] = entry;
    c.touch();
}

function addFirewall(g) {
    g.add("zone security <name:word>", "Create a security zone", (c, a) => {
        if (RESERVED_ZONES.has(a.name)) { c.err(`'${a.name}' is a reserved zone name`); return; }
        const zones = bag(c.cfg, "zones");
        zones[a.name] ||= [];
        c.touch();
        c.mode("zone", {zone: a.name});
    });
    g.add("no zone security <name:word>", "Security zone", (c, a) => {
        const zones = bag(c.cfg, "zones");
        if (!zones[a.name]) { c.err(`Zone ${a.name} does not exist`); return; }
        delete zones[a.name];
        c.cfg.policies = (c.cfg.policies || []).filter(p => p.from !== a.name && p.to !== a.name);
        c.touch();
    });
    const tail = "from <from:word> to <to:word> <action:permit|deny> <proto:ip|tcp|udp|icmp> <src:word> <dst:word> [<port:word>] [log]";
    g.add(`policy ${tail}`, "Zone policy rule", policy);
    g.add(`no policy ${tail}`, "Zone policy rule", policy);
    g.add("no policy all", "Remove every zone policy", c => { c.cfg.policies = []; c.touch(); });
}

function addServices(g, caps) {
    if (caps.dhcp) {
        g.add("ip dhcp excluded-address <from:ip> [<to:ip>]", "Prevent DHCP from assigning certain addresses", (c, a) => {
            const dhcp = dhcpOf(c.cfg);
            (dhcp.excludedRanges ||= []).push({from: a.from, to: a.to || a.from});
            c.touch();
        });
        g.add("no ip dhcp excluded-address <from:ip> [<to:ip>]", "", (c, a) => {
            const dhcp = dhcpOf(c.cfg);
            dhcp.excludedRanges = (dhcp.excludedRanges || []).filter(r => !(r.from === a.from && r.to === (a.to || a.from)));
            c.touch();
        });
        g.add("ip dhcp pool <name:word>", "Configure DHCP address pools", (c, a) => {
            const dhcp = dhcpOf(c.cfg);
            if (!dhcp.pools.find(p => p.name === a.name)) {
                dhcp.pools.push({name: a.name, net: "", mask: 0, gateway: "", dns: [], start: "", end: "", excluded: [], options: {}});
            }
            c.touch();
            c.mode("dhcp", {pool: a.name});
        });
        g.add("no ip dhcp pool <name:word>", "", (c, a) => {
            const dhcp = dhcpOf(c.cfg);
            dhcp.pools = dhcp.pools.filter(p => p.name !== a.name);
            for (const [mac, lease] of Object.entries(dhcp.leases)) if (lease.pool === a.name) delete dhcp.leases[mac];
            c.touch();
        });
        g.add("[no] service dhcp", "Enable DHCP server and relay agent", (c, a) => { dhcpOf(c.cfg).enabled = !a.no; c.touch(); });
    }
    if (caps.nat) {
        g.add("ip nat inside source list <acl:word> interface <target:if> [overload]", "Specify interface for global address", (c, a) => {
            natOf(c.cfg).overload = {acl: a.acl, outIf: a.target.id};
            if (!a.has("overload")) c.out("% NOS: dynamic NAT to an interface address always uses port overload (PAT)");
            c.touch();
        });
        g.add("no ip nat inside source list <acl:word> [interface <target:if>] [overload]", "", c => { natOf(c.cfg).overload = null; c.touch(); });
        for (const no of ["", "no "]) {
            g.add(`${no}ip nat inside source static <proto:tcp|udp> <lip:ip> <lport:1-65535> <gip:ip> <gport:1-65535>`, "Global port", natStatic);
            g.add(`${no}ip nat inside source static <proto:tcp|udp> <lip:ip> <lport:1-65535> interface <target:if> <gport:1-65535>`, "Global port", natStatic);
            g.add(`${no}ip nat inside source static <lip:ip> <gip:ip>`, "Inside global IP address", natStatic);
        }
    }
    if (caps.aclDef) {
        g.add("access-list <n:1-199> <rule:line>", "Add an access list entry", numberedAcl);
        g.add("no access-list <n:1-199>", "", (c, a) => { delete bag(c.cfg, "acls")[a.n]; c.touch(); });
        g.add("ip access-list <type:standard|extended> <name:word>", "Access-list name", (c, a) => {
            const acls = bag(c.cfg, "acls");
            if (acls[a.name] && !/^\d+$/.test(a.name) && aclIsStandard(c.cfg, a.name) !== (a.type === "standard")) {
                c.err(`Access-list type conflicts with prior definition`);
                return;
            }
            acls[a.name] ||= [];
            if (!/^\d+$/.test(a.name)) bag(c.cfg, "aclMeta")[a.name] = {type: a.type};
            c.touch();
            c.mode("acl", {name: a.name, std: a.type === "standard"});
        });
        g.add("no ip access-list <type:standard|extended> <name:word>", "", (c, a) => {
            delete bag(c.cfg, "acls")[a.name];
            if (c.cfg.aclMeta) delete c.cfg.aclMeta[a.name];
            c.touch();
        });
    }
}

function addMgmt(g) {
    g.add("hostname <name:word>", "Set system's network name", (c, a) => {
        if (!/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(a.name)) { c.err("Hostname contains one or more illegal characters."); return; }
        c.cfg.hostname = a.name;
        c.touch();
    });
    g.add("no hostname", "", c => { c.cfg.hostname = c.caps.l2 ? "Switch" : c.caps.fw ? "Firewall" : "Router"; c.touch(); });
    g.add("enable secret <pw:line>", "Assign the privileged level secret", (c, a) => { c.cfg.enableSecret = setSecret(a.pw); c.touch(); });
    g.add("enable password <pw:line>", "Assign the privileged level password", (c, a) => { c.cfg.enableSecret = setSecret(a.pw); c.touch(); });
    g.add("no enable secret", "", c => { delete c.cfg.enableSecret; c.touch(); });
    g.add("no enable password", "", c => { delete c.cfg.enableSecret; c.touch(); });
    g.add("banner motd <text:line>", "Set Message of the Day banner", (c, a) => {
        const delim = a.text.startsWith("^C") ? "^C" : a.text[0];
        const rest = a.text.slice(delim.length);
        const close = rest.indexOf(delim);
        if (close >= 0) { c.cfg.banner = rest.slice(0, close); c.touch(); return; }
        const lines = rest ? [rest] : [];
        c.out(`Enter TEXT message.  End with the character '${delim}'.`);
        const more = ctx => ctx.ask("", (line, next) => {
            const end = line.indexOf(delim);
            if (end < 0) { lines.push(line); more(next); return; }
            if (line.slice(0, end)) lines.push(line.slice(0, end));
            next.cfg.banner = lines.join("\n");
            next.touch();
        });
        more(c);
    });
    g.add("no banner motd", "", c => { delete c.cfg.banner; c.touch(); });
    g.add("username <name:word> [privilege <priv:0-15>] <kind:secret|password> <pw:line>", "User secret", (c, a) => {
        const users = list(c.cfg, "users");
        const row = {name: a.name, secret: setSecret(a.pw), priv: a.priv ?? 1};
        const at = users.findIndex(u => u.name === a.name);
        if (at < 0) users.push(row); else users[at] = row;
        c.touch();
    });
    g.add("no username <name:word>", "", (c, a) => { c.cfg.users = (c.cfg.users || []).filter(u => u.name !== a.name); c.touch(); });
    g.add("ip domain-name <name:word>", "Define the default domain name", (c, a) => { c.cfg.domain = a.name; c.touch(); });
    g.add("no ip domain-name", "", c => { delete c.cfg.domain; c.touch(); });
    g.add("ip name-server <a:ip> [<b:ip>]", "Domain server IP address", (c, a) => {
        const dns = list(c.cfg, "dns");
        for (const ip of [a.a, a.b]) if (ip && !dns.includes(ip)) dns.push(ip);
        c.touch();
    });
    g.add("no ip name-server [<a:ip>]", "", (c, a) => { c.cfg.dns = a.a ? (c.cfg.dns || []).filter(ip => ip !== a.a) : []; c.touch(); });
    g.add("[no] ip domain-lookup", "Enable IP Domain Name System hostname translation", () => {});
    g.add("ip ssh version <v:1-2>", "Specify protocol version to be supported", () => {});
    g.add("crypto key generate rsa [modulus <bits:360-4096>]", "Generate RSA keys", (c, a) => {
        if (!c.cfg.domain) { c.err("Please define a domain-name first."); return; }
        c.out(`The name for the keys will be: ${c.cfg.hostname}.${c.cfg.domain}`, "",
            {text: `% Generating ${a.bits || 2048} bit RSA keys, keys will be non-exportable...`, delay: 200}, {text: "[OK] (elapsed time was 1 seconds)", delay: 900}, "");
        c.log("SSH-5-ENABLED", "SSH 2.0 has been enabled");
    });
    g.add("[no] service password-encryption", "Encrypt system passwords", () => {});
    g.add("[no] lldp run", "Enable LLDP", () => {});
    g.add("[no] cdp run", "Enable neighbor discovery", () => {});
    g.add("line console <n:0-0>", "Primary terminal line", c => c.mode("line", {line: "con"}));
    g.add("line vty <a:0-15> [<b:0-15>]", "Virtual terminal", c => c.mode("line", {line: "vty"}));
    g.add("version <v:line>", "", () => {});
}

/** Qlobal konfiqurasiya ağacı. */
export function buildConfig(caps) {
    const g = grammar(WORDS);
    addMgmt(g);
    addServices(g, caps);
    if (caps.fw) addFirewall(g);
    g.add("interface <target:if>", "Select an interface to configure", (c, a) => enterInterface(c, [a.target], false));
    g.add("interface range <range:line>", "interface range command", (c, a) => {
        const refs = readRange(a.range, c.env);
        if (!refs) { c.bad(a._at.range); return; }
        enterInterface(c, refs, true);
    });
    g.add("no interface <target:if>", "", removeInterface);
    if (caps.l2) {
        g.add("vlan <ids:word>", "VLAN commands", vlanCmd);
        g.add("no vlan <ids:word>", "", vlanCmd);
        g.add("[no] spanning-tree vlan <vlans:word>", "VLAN Switch Spanning Tree", (c, a) => {
            if (!expandList(a.vlans)) { c.bad(a._at.vlans); return; }
            c.cfg.stp = !a.no;
            if (a.vlans !== "1-4094") c.out("% NOS: spanning tree is switched on/off for all VLANs of the device at once");
            if (a.no) c.out("% Warning: with spanning tree disabled a redundant link will cause a broadcast storm");
            c.touch();
        });
        const priority = value => (c, a) => {
            if (!expandList(a.vlans)) { c.bad(a._at.vlans); return; }
            const prio = value ?? a.prio;
            if (!a.no && prio % 4096) { c.out("% Bridge Priority must be in increments of 4096.", "% Allowed values are: 0 4096 8192 12288 16384 20480 24576 28672 32768 …"); return; }
            if (a.no) delete c.cfg.stpPriority; else c.cfg.stpPriority = prio;
            if (a.vlans !== "1-4094") c.out("% NOS: the bridge priority applies to all VLANs of the device at once");
            c.touch();
        };
        g.add("[no] spanning-tree vlan <vlans:word> priority <prio:0-61440>", "Set the bridge priority for the spanning tree", priority());
        g.add("spanning-tree vlan <vlans:word> root primary", "Configure switch as root", priority(24576));
        g.add("[no] spanning-tree", "Spanning Tree Subsystem", (c, a) => { c.cfg.stp = !a.no; c.touch(); });
        g.add("spanning-tree mode <mode:pvst|rapid-pvst|mst>", "Spanning tree operating mode", () => {});
        g.add("ip default-gateway <gw:ip>", "Specify default gateway (if not routing IP)", (c, a) => { c.cfg.gateway = a.gw; c.touch(); });
        g.add("no ip default-gateway", "", c => { c.cfg.gateway = ""; c.touch(); });
    }
    if (caps.routes) {
        g.add("[no] ip routing", "Enable IP routing", (c, a) => { c.cfg.ipRouting = !a.no; c.touch(); });
        g.add("ip route <net:ip> <mask:mask> <via:ip> [<metric:1-255>]", "Establish static routes", ipRoute);
        g.add("no ip route <net:ip> <mask:mask> [<via:ip>]", "", ipRoute);
        g.add("router <proto:ospf|rip|bgp> [<id:line>]", "Enable a routing process",
            c => c.err("Dynamic routing protocols are not supported in this NOS image — use static routes (ip route)"));
    }
    g.add("end", "Exit from configure mode", c => c.leaveConfig());
    g.add("exit", "Exit from configure mode", c => c.leaveConfig());
    return g;
}
