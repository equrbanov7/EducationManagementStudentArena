// NOS CLI — interfeys rejimi «(config-if)#» / «(config-subif)#» / «(config-if-range)#»:
// shutdown, description, ip address, switchport …, encapsulation dot1q, ip helper-address, ip nat, ip access-group,
// zone-member security, duplex/speed.
import {longName} from "./ifnames.js";
import {grammar} from "./parser.js";
import {bag, l3Ifaces, natOf} from "./state.js";
import {broadcastOf, expandList, inNet, maskToLen, netOf} from "./util.js";

const WORDS = {
    "ip": "Interface Internet Protocol config commands", "no": "Negate a command or set its defaults",
    "switchport": "Set switching mode characteristics", "switchport mode": "Set trunking mode of the interface",
    "switchport access": "Set access mode characteristics of the interface", "switchport trunk": "Set trunking characteristics of the interface",
    "switchport trunk allowed": "Set allowed VLAN characteristics when interface is in trunking mode",
    "switchport trunk allowed vlan": "Set allowed VLANs when interface is in trunking mode",
    "switchport trunk native": "Set trunking native characteristics when interface is in trunking mode",
    "switchport voice": "Voice appliance attributes", "switchport access vlan": "Set VLAN when interface is in access mode",
    "access": "Set trunking mode to ACCESS unconditionally", "trunk": "Set trunking mode to TRUNK unconditionally",
    "ip nat": "NAT interface commands", "inside": "Inside interface for address translation", "outside": "Outside interface for address translation",
    "ip access-group": "Specify access control for packets", "in": "inbound packets", "out": "outbound packets",
    "encapsulation": "Set encapsulation type for an interface", "zone-member": "Apply zone name", "spanning-tree": "Spanning Tree Subsystem",
    "add": "add VLANs to the current list", "remove": "remove VLANs from the current list", "power": "Power configuration",
    "<vlan>": "VLAN ID", "<list>": "VLAN IDs of the allowed VLANs (e.g. 10,20,30-35), all or none", "<name>": "Access-list number or name",
    "<zone>": "Zone name", "native": "Make this the native vlan", "dhcp": "IP Address negotiated via DHCP", "do": "To run exec commands in config mode",
};

/** Hər seçilmiş interfeysə tətbiq et; fn false qaytarsa dayan (xəta artıq çap olunub). */
function each(c, fn) {
    for (const ref of c.refs()) {
        if (fn(ref) === false) return;
        c.touch();
    }
}

const subOf = (c, ref) => bag(c.cfg, "subifs")[ref.id];
const sviOf = (c, ref) => bag(c.cfg, "svis")[ref.vlan];

function shutdown(c, a) {
    each(c, ref => {
        if (ref.kind === "phys") ref.port.admin = !!a.no;
        else if (ref.kind === "svi") sviOf(c, ref).admin = !!a.no;
        else subOf(c, ref).admin = !!a.no;
    });
}

function description(c, a) {
    const text = a.no ? "" : a.text;
    each(c, ref => {
        if (ref.kind === "phys") { ref.port.desc = text; return; }
        const row = ref.kind === "svi" ? sviOf(c, ref) : subOf(c, ref);
        if (text) row.desc = text;
        else delete row.desc;
    });
}

function ipAddress(c, a) {
    const len = a.no || a.has("dhcp") ? 0 : maskToLen(a.mask);
    if (!a.no && !a.has("dhcp")) {
        if (len < 1 || len > 32) { c.err(`Bad mask ${a.mask} for address ${a.ip}`); return; }
        if (len < 31 && (a.ip === netOf(a.ip, len) || a.ip === broadcastOf(a.ip, len))) { c.err(`Bad mask /${len} for address ${a.ip}`); return; }
        if (c.refs().length > 1) { c.err("The same IP address cannot be configured on a range of interfaces"); return; }
    }
    each(c, ref => {
        if (ref.kind === "phys" && ref.port.l2) { c.err("IP addresses may not be configured on L2 links."); return false; }
        if (!a.no && !a.has("dhcp")) {
            const clash = l3Ifaces(c.dev).find(i => i.id !== ref.id && inNet(a.ip, i.ip, Math.min(len, i.mask)));
            if (clash) { c.err(`${netOf(a.ip, len)} overlaps with ${longName(clash.id)}`); return false; }
        }
        const value = a.no || a.has("dhcp") ? {ip: "", mask: 0} : {ip: a.ip, mask: len};
        if (ref.kind === "phys") {
            ref.port.l3 = {...value, dhcp: !a.no && a.has("dhcp")};
        } else if (ref.kind === "svi") {
            Object.assign(sviOf(c, ref), value);
        } else {
            const sub = subOf(c, ref);
            if (!a.no && !sub.vlan) {
                c.out("% Configuring IP routing on a LAN subinterface is only allowed if that",
                    "subinterface is already configured as part of an IEEE 802.1Q VLAN (encapsulation dot1q <vlan>).");
                return false;
            }
            Object.assign(sub, value);
        }
        return true;
    });
}

function needL2(c, ref) {
    if (ref.kind === "phys" && ref.port.l2) return true;
    c.out(ref.kind === "phys" ? `% Command rejected: ${longName(ref.id)} is a routed port (use "switchport" first).` : "% Command rejected: not a switching port.");
    return false;
}

function addSwitchport(g, caps) {
    const l2set = (c, fn) => each(c, ref => { if (!needL2(c, ref)) return false; fn(ref.port.l2, ref); return true; });
    g.add("switchport mode <mode:access|trunk>", "", (c, a) => l2set(c, l2 => { l2.mode = a.mode; }));
    g.add("switchport mode dynamic <neg:auto|desirable>", "Set trunking mode to dynamically negotiate access or trunk mode",
        c => c.err("Dynamic trunk negotiation is not supported in this NOS image — use: switchport mode access | trunk"));
    g.add("no switchport mode", "", c => l2set(c, l2 => { l2.mode = "access"; }));
    g.add("switchport access vlan <vlan:1-4094>", "VLAN ID of the VLAN when this port is in access mode", (c, a) => {
        const vlans = bag(c.cfg, "vlans");
        if (!vlans[a.vlan]) {
            c.out(`% Access VLAN does not exist. Creating vlan ${a.vlan}`);
            vlans[a.vlan] = {name: `VLAN${String(a.vlan).padStart(4, "0")}`};
        }
        l2set(c, l2 => { l2.vlan = a.vlan; });
    });
    g.add("no switchport access vlan", "", c => l2set(c, l2 => { l2.vlan = 1; }));
    const allowed = (c, a, how) => {
        const word = String(a.list).toLowerCase();
        const ids = word === "all" || word === "none" ? [] : expandList(a.list);
        if (!ids) { c.bad(a._at.list); return; }
        l2set(c, l2 => {
            const current = Array.isArray(l2.allowed) ? l2.allowed : null;
            if (how === "set") l2.allowed = word === "all" ? "all" : ids;
            else if (how === "add") l2.allowed = current ? [...new Set([...current, ...ids])].sort((x, y) => x - y) : "all";
            else {
                const base = current || expandList("1-4094");
                l2.allowed = base.filter(v => !ids.includes(v));
            }
        });
    };
    g.add("switchport trunk allowed vlan <list:word>", "", (c, a) => allowed(c, a, "set"));
    g.add("switchport trunk allowed vlan add <list:word>", "", (c, a) => allowed(c, a, "add"));
    g.add("switchport trunk allowed vlan remove <list:word>", "", (c, a) => allowed(c, a, "remove"));
    g.add("no switchport trunk allowed vlan", "", c => l2set(c, l2 => { l2.allowed = "all"; }));
    g.add("switchport trunk native vlan <vlan:1-4094>", "VLAN ID of the native VLAN when this port is in trunking mode", (c, a) => l2set(c, l2 => { l2.native = a.vlan; }));
    g.add("no switchport trunk native vlan", "", c => l2set(c, l2 => { l2.native = 1; }));
    g.add("switchport trunk encapsulation dot1q", "Set trunking encapsulation when interface is in trunking mode", () => {});
    g.add("switchport voice vlan <vlan:1-4094>", "Vlan for voice traffic", (c, a) => {
        const vlans = bag(c.cfg, "vlans");
        if (!vlans[a.vlan]) {
            c.out(`% Voice VLAN does not exist. Creating vlan ${a.vlan}`);
            vlans[a.vlan] = {name: `VLAN${String(a.vlan).padStart(4, "0")}`};
        }
        l2set(c, l2 => { l2.voice = a.vlan; });
    });
    g.add("no switchport voice vlan", "", c => l2set(c, l2 => { l2.voice = null; }));
    g.add("[no] switchport nonegotiate", "Device will not engage in negotiation protocol on this interface", () => {});
    g.add("[no] spanning-tree portfast", "Enable an interface to move directly to forwarding on link up", (c, a) => {
        if (!a.no) c.out("%Warning: portfast should only be enabled on ports connected to a single host.");
    });
    g.add("[no] spanning-tree bpduguard enable", "Enable BPDU guard on this interface", () => {});
    g.add("[no] power inline <mode:auto|never>", "Inline power (PoE) mode", () => {});
    if (!caps.l3sw) return;
    g.add("switchport", "Set switching mode characteristics", c => each(c, ref => {
        if (ref.kind !== "phys") { c.err("Command rejected: not a physical port."); return false; }
        if (!ref.port.l2) { ref.port.l2 = {mode: "access", vlan: 1, allowed: "all", native: 1, voice: null}; ref.port.l3 = null; }
        return true;
    }));
    g.add("no switchport", "", c => each(c, ref => {
        if (ref.kind !== "phys") { c.err("Command rejected: not a physical port."); return false; }
        if (ref.port.l2) { ref.port.l2 = null; ref.port.l3 = {ip: "", mask: 0, dhcp: false}; }
        return true;
    }));
}

function addRouted(g, caps) {
    g.add("ip address <ip:ip> <mask:mask>", "IP subnet mask", ipAddress);
    if (caps.router) g.add("ip address dhcp", "IP Address negotiated via DHCP", ipAddress);
    g.add("no ip address [<ip:ip> <mask:mask>]", "", ipAddress);
    g.add("ip helper-address <ip:ip>", "Specify a destination address for UDP broadcasts (DHCP relay)", (c, a) => each(c, ref => { bag(c.cfg, "helpers")[ref.id] = a.ip; }));
    g.add("no ip helper-address [<ip:ip>]", "", c => each(c, ref => { delete bag(c.cfg, "helpers")[ref.id]; }));
    if (caps.acl) {
        g.add("ip access-group <name:word> <dir:in|out>", "", (c, a) => {
            if (!c.cfg.acls?.[a.name]) c.out(`% Warning: access-list ${a.name} is not defined yet (all traffic is permitted until it is created)`);
            each(c, ref => { (bag(c.cfg, "aclBind")[ref.id] ||= {})[a.dir] = String(a.name); });
        });
        g.add("no ip access-group [<name:word>] <dir:in|out>", "", (c, a) => each(c, ref => {
            const binds = bag(c.cfg, "aclBind");
            if (!binds[ref.id]) return;
            delete binds[ref.id][a.dir];
            if (!Object.keys(binds[ref.id]).length) delete binds[ref.id];
        }));
    }
    if (caps.nat) {
        const natDir = (c, a) => each(c, ref => {
            const nat = natOf(c.cfg);
            nat.inside = nat.inside.filter(id => id !== ref.id);
            nat.outside = nat.outside.filter(id => id !== ref.id);
            if (!a.no) nat[a.dir].push(ref.id);
        });
        g.add("ip nat <dir:inside|outside>", "", natDir);
        g.add("no ip nat <dir:inside|outside>", "", natDir);
    }
    if (caps.subif) {
        g.add("encapsulation dot1q <vlan:1-4094> [native]", "IEEE 802.1Q Virtual LAN", (c, a) => each(c, ref => {
            if (ref.kind !== "sub") { c.err("Encapsulation dot1q is configured on subinterfaces (e.g. interface gi0/0.10)"); return false; }
            const subs = bag(c.cfg, "subifs");
            const taken = Object.entries(subs).find(([id, s]) => id !== ref.id && id.split(".")[0] === ref.id.split(".")[0] && s.vlan === a.vlan);
            if (taken) { c.out(`%Configuration of multiple subinterfaces of the same main`, `interface with the same VID (${a.vlan}) is not permitted.`, `This VID is already configured on ${longName(taken[0])}.`); return false; }
            subs[ref.id].vlan = a.vlan;
            if (a.has("native")) subs[ref.id].native = true; else delete subs[ref.id].native;
            return true;
        }));
        g.add("no encapsulation dot1q [<vlan:1-4094>]", "", c => each(c, ref => {
            if (ref.kind !== "sub") return false;
            Object.assign(subOf(c, ref), {vlan: 0, ip: "", mask: 0});
            return true;
        }));
    }
    if (caps.fw) {
        g.add("zone-member security <zone:word>", "Security zone name", (c, a) => {
            const zones = bag(c.cfg, "zones");
            if (!zones[a.zone]) { c.err(`Security zone ${a.zone} does not exist. Create it with "zone security ${a.zone}"`); return; }
            each(c, ref => {
                for (const members of Object.values(zones)) { const i = members.indexOf(ref.id); if (i >= 0) members.splice(i, 1); }
                zones[a.zone].push(ref.id);
            });
        });
        g.add("no zone-member security [<zone:word>]", "", c => each(c, ref => {
            for (const members of Object.values(bag(c.cfg, "zones"))) { const i = members.indexOf(ref.id); if (i >= 0) members.splice(i, 1); }
        }));
    }
}

/** İnterfeys rejiminin ağacı (cihaz növünə görə). */
export function buildIface(caps) {
    const g = grammar(WORDS);
    g.add("[no] shutdown", "Shutdown the selected interface", shutdown);
    g.add("description <text:line>", "Interface specific description", description);
    g.add("no description", "", description);
    addRouted(g, caps);
    if (caps.l2) addSwitchport(g, caps);
    const extra = (c, key, value) => each(c, ref => {
        if (ref.kind !== "phys") return false;
        const ifx = bag(c.cfg, "ifx");
        ifx[ref.id] ||= {};
        if (value === "auto" || value === null) delete ifx[ref.id][key]; else ifx[ref.id][key] = value;
        if (!Object.keys(ifx[ref.id]).length) delete ifx[ref.id];
        return true;
    });
    g.add("duplex <d:auto|full|half>", "Configure duplex operation", (c, a) => extra(c, "duplex", a.d));
    g.add("no duplex", "", c => extra(c, "duplex", null));
    g.add("speed <s:auto|10|100|1000>", "Configure speed operation", (c, a) => extra(c, "speed", a.s));
    g.add("no speed", "", c => extra(c, "speed", null));
    g.add("exit", "Exit from interface configuration mode", c => c.mode("config"));
    g.add("end", "Exit from configure mode", c => c.leaveConfig());
    return g;
}
