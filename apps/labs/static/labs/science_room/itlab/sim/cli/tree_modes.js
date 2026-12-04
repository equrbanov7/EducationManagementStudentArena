// NOS CLI — alt-rejimlər: «(config-vlan)#», «(config-line)#», «(dhcp-config)#», «(config-std-nacl)#/(config-ext-nacl)#»,
// «(config-sec-zone)#».
import {parseAclRule} from "./acl.js";
import {grammar, tokenize} from "./parser.js";
import {dhcpOf, lineOf} from "./state.js";
import {isIp, maskToLen, netOf} from "./util.js";

const COMMON = {"no": "Negate a command or set its defaults", "do": "To run exec commands in config mode"};

function leave(g) {
    g.add("exit", "Exit from this configuration mode", c => c.mode("config"));
    g.add("end", "Exit from configure mode", c => c.leaveConfig());
    return g;
}

export function buildVlan() {
    const g = grammar(COMMON);
    g.add("name <name:word>", "Ascii name of the VLAN", (c, a) => {
        if (c.st.sel.ids.length > 1) { c.err("A name cannot be applied to a list of VLANs"); return; }
        c.cfg.vlans[c.st.sel.ids[0]] = {...c.cfg.vlans[c.st.sel.ids[0]], name: a.name};
        c.touch();
    });
    g.add("no name", "", c => {
        for (const id of c.st.sel.ids) c.cfg.vlans[id].name = id === 1 ? "default" : `VLAN${String(id).padStart(4, "0")}`;
        c.touch();
    });
    g.add("state <s:active|suspend>", "Operational state of the VLAN", () => {});
    return leave(g);
}

export function buildLine() {
    const g = grammar({...COMMON, "transport": "Define transport protocols for line", "login": "Enable password checking",
        "transport input": "Define which protocols to use when connecting to the terminal server",
        "<protocols>": "ssh | telnet | all | none (space separated)", "access-class": "Filter connections based on an IP access list",
        "<acl>": "IP access list (standard or extended) name or number; sources it denies get 'connection refused'", "in": "Filter incoming connections"});
    const row = c => lineOf(c.cfg, c.st.sel.line);
    g.add("password <pw:line>", "Set a password", (c, a) => { row(c).password = a.pw.replace(/^0\s+/, ""); c.touch(); });
    g.add("no password", "", c => { row(c).password = ""; c.touch(); });
    g.add("login", "Enable password checking", c => {
        const line = row(c);
        line.login = true;
        if (!line.password) c.out("% Login disabled on line, until 'password' is set");
        c.touch();
    });
    g.add("login local", "Local password checking", c => {
        row(c).login = "local";
        if (!(c.cfg.users || []).length) c.out("% Warning: no local users are defined (username <name> secret <password>)");
        c.touch();
    });
    g.add("no login", "", c => { row(c).login = false; c.touch(); });
    g.add("transport input <protocols:line>", "", (c, a) => {
        if (c.st.sel.line !== "vty") { c.err("Transport is configured on vty lines"); return; }
        const words = a.protocols.toLowerCase().split(/\s+/);
        if (words.some(w => !["ssh", "telnet", "all", "none"].includes(w))) { c.bad(a._at.protocols); return; }
        row(c).transport = words.includes("all") ? ["ssh", "telnet"] : words.includes("none") ? [] : [...new Set(words)].sort();
        c.touch();
    });
    g.add("no transport input", "", c => { row(c).transport = ["telnet"]; c.touch(); });
    const vtyOnly = c => c.st.sel.line === "vty" || (c.err("Access class filters incoming telnet/ssh sessions; configure it on vty lines"), false);
    g.add("access-class <acl:word> in", "Filter incoming connections", (c, a) => {
        if (!vtyOnly(c)) return;
        if (!c.cfg.acls?.[a.acl]) c.out(`% Warning: access-list ${a.acl} is not defined yet (every source is permitted until it is created)`);
        row(c).accessClass = String(a.acl);
        c.touch();
    });
    const drop = (c, a) => {
        if (!vtyOnly(c)) return;
        const line = row(c);
        if (a.acl && line.accessClass !== a.acl) { c.err(`Access class ${a.acl} is not applied to this line`); return; }
        delete line.accessClass;
        c.touch();
    };
    g.add("no access-class <acl:word> in", "Filter incoming connections", drop);
    g.add("no access-class", "Filter connections based on an IP access list", drop);
    g.add("exec-timeout <minutes:0-35791> [<seconds:0-2147483>]", "Set the EXEC timeout", () => {});
    g.add("[no] logging synchronous", "Synchronized message output", () => {});
    return leave(g);
}

export function buildDhcp() {
    const g = grammar({...COMMON, "<mask>": "Network mask (255.255.255.0) or prefix (/24)", "option": "Raw DHCP options",
        "<code>": "DHCP option code (150 = TFTP server for phones, 66 = TFTP server name)", "ip": "Server's IP address", "ascii": "Data is an ASCII string"});
    const pool = c => dhcpOf(c.cfg).pools.find(p => p.name === c.st.sel.pool);
    g.add("network <net:ip> <mask:word>", "Network number and mask", (c, a) => {
        const len = /^\/\d{1,2}$/.test(a.mask) ? Number(a.mask.slice(1)) : maskToLen(a.mask);
        if (!(len >= 1 && len <= 30)) { c.bad(a._at.mask); return; }
        if (netOf(a.net, len) !== a.net) { c.err(`${a.net} / ${a.mask} is an invalid network.`); return; }
        Object.assign(pool(c), {net: a.net, mask: len});
        c.touch();
    });
    g.add("no network", "", c => { Object.assign(pool(c), {net: "", mask: 0, start: "", end: "", excluded: []}); c.touch(); });
    g.add("default-router <gw:ip>", "Default routers", (c, a) => { pool(c).gateway = a.gw; c.touch(); });
    g.add("no default-router", "", c => { pool(c).gateway = ""; c.touch(); });
    g.add("dns-server <a:ip> [<b:ip>]", "DNS servers", (c, a) => { pool(c).dns = [a.a, a.b].filter(Boolean); c.touch(); });
    g.add("no dns-server", "", c => { pool(c).dns = []; c.touch(); });
    g.add("domain-name <name:word>", "Domain name", (c, a) => { pool(c).domain = a.name; c.touch(); });
    g.add("no domain-name", "", c => { delete pool(c).domain; c.touch(); });
    g.add("lease <days:line>", "Address lease time", (c, a) => { pool(c).lease = a.days; c.touch(); });
    g.add("no lease", "", c => { delete pool(c).lease; c.touch(); });
    g.add("option <code:1-254> <kind:ip|ascii> <value:line>", "", (c, a) => {
        if (a.kind === "ip" && !isIp(a.value)) { c.bad(a._at.value); return; }
        pool(c).options[a.code] = a.value;
        c.touch();
    });
    g.add("no option <code:1-254>", "", (c, a) => { delete pool(c).options[a.code]; c.touch(); });
    return leave(g);
}

export function buildAcl() {
    const g = grammar({...COMMON, "permit": "Specify packets to forward", "deny": "Specify packets to reject",
        "<rule>": "standard: any | host A.B.C.D | A.B.C.D wildcard — extended: <ip|tcp|udp|icmp> <src> <dst> [eq|gt|lt|range <port>]",
        "<seq>": "Sequence number"});
    const add = (c, a) => {
        const toks = tokenize(a.rule);
        const res = parseAclRule(a.action, toks, c.st.sel.std);
        if (res.error === "incomplete") { c.out("% Incomplete command."); return; }
        if (res.error) { c.bad(a._at.rule + (toks[res.at]?.pos ?? 0)); return; }
        const entries = (c.cfg.acls[c.st.sel.name] ||= []);
        if (a.no) {
            const text = JSON.stringify(res.entry);
            const at = entries.findIndex(e => JSON.stringify(e) === text);
            if (at >= 0) entries.splice(at, 1);
        } else if (a.seq) entries.splice(Math.max(0, Math.ceil(a.seq / 10) - 1), 0, res.entry);
        else entries.push(res.entry);
        c.touch();
    };
    g.add("[<seq:1-99999>] <action:permit|deny> <rule:line>", "", add);
    g.add("no <action:permit|deny> <rule:line>", "", add);
    g.add("no <seq:1-99999>", "", (c, a) => {
        const entries = c.cfg.acls[c.st.sel.name] || [];
        const at = Math.round(a.seq / 10) - 1;
        if (!entries[at]) { c.err("Entry does not exist"); return; }
        entries.splice(at, 1);
        c.touch();
    });
    g.add("remark <text:line>", "Access list entry comment", () => {});
    return leave(g);
}

export function buildZone() {
    const g = grammar(COMMON);
    g.add("description <text:line>", "Zone description", () => {});
    return leave(g);
}
