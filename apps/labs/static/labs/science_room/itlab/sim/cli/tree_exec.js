// NOS CLI — EXEC rejimləri (istifadəçi «>» və imtiyazlı «#»): enable, configure, show …, ping, traceroute,
// copy / write / erase / reload, clear, terminal, telnet / ssh.
import {ping, remote, traceroute} from "./exec_net.js";
import {grammar, parse} from "./parser.js";
import {showIntDescription, showIntStatus, showIntSwitchport, showIntTrunk, showInterfaces, showIpIntBrief} from "./show_if.js";
import {showMac, showNeighbors, showPower, showStp, showVlan} from "./show_l2.js";
import {showAcl, showArp, showDhcpBinding, showDhcpPool, showIpInterface, showIpRoute, showNat, showPolicy, showZones} from "./show_l3.js";
import {NOS_VERSION} from "./show_run.js";
import {showClock, showFlash, showInventory, showLogging, showRunning, showStartup, showLine, showUsers, showVersion} from "./show_sys.js";
import {hasStartup, isDirty, nvOf, saveStartup} from "./state.js";
import {secretHash} from "./util.js";
import {ifRows} from "./view.js";

const WORDS = {
    "show": "Show running system information", "configure": "Enter configuration mode", "copy": "Copy from one file to another",
    "clear": "Reset functions", "terminal": "Set terminal line parameters", "write": "Write running configuration to memory",
    "erase": "Erase a filesystem", "clock": "Manage the system clock", "debug": "Debugging functions",
    "show ip": "IP information", "show interfaces": "Interface status and configuration", "show mac": "MAC configuration",
    "show mac address-table": "MAC forwarding table", "show ip dhcp": "Show items in the DHCP database",
    "show ip nat": "IP NAT information", "show lldp": "LLDP information", "show cdp": "Neighbor discovery information",
    "show power": "Switch power", "show zone": "Zone information", "show ip interface": "IP interface status and configuration",
    "show vlan": "VLAN status", "show spanning-tree": "Spanning tree topology", "show access-lists": "List access lists",
    "show ip access-lists": "List IP access lists", "show running-config": "Current operating configuration",
    "interface": "Select an interface", "vlan": "VLAN id", "repeat": "specify repeat count", "size": "specify datagram size",
    "source": "specify source interface", "copy running-config": "Copy from current system configuration",
    "copy startup-config": "Copy from startup configuration", "running-config": "Current operating configuration",
    "startup-config": "Contents of startup configuration", "clear mac": "MAC forwarding table", "clear ip": "IP",
    "clear ip nat": "Clear NAT", "clear ip dhcp": "Delete items from the DHCP database", "-l": "Log in using this user name",
    "<dst>": "Hostname or A.B.C.D", "<count>": "Repeat count", "<port>": "TCP port number", "<user>": "Login name",
    "<name>": "ACL name or number", "detail": "Show detailed information", "brief": "Brief summary",
    "terminal no": "Negate a command or set its defaults",
};

function enable(c) {
    if (c.st.mode !== "user") return;
    const secret = c.cfg.enableSecret;
    if (!secret) {
        if (c.st.vty) c.err("No password set");
        else c.mode("priv");
        return;
    }
    const ask = (ctx, tries) => ctx.ask("Password: ", (line, next) => {
        if (secretHash(line) === secret) { next.mode("priv"); return; }
        if (tries >= 3) { next.err("Bad secrets"); next.out(""); return; }
        ask(next, tries + 1);
    }, {secret: true});
    ask(c, 1);
}

function save(c) {
    saveStartup(c.dev);
    c.out("Building configuration...", {text: "[OK]", delay: 500});
    c.touch();
}

function bootLines(c) {
    const model = c.lab.model(c.dev);
    return ["", {text: "%SYS-5-RELOAD: Reload requested by console. Reload Reason: Reload Command.", delay: 300},
        {text: "", delay: 700}, `NOS boot loader, Version ${NOS_VERSION}`, {text: "Initializing memory... done", delay: 400},
        {text: `Loading "flash:nos-${NOS_VERSION}.1.bin"...`, delay: 300}, {text: `${"#".repeat(56)} [OK]`, delay: 200, typed: 14}, "",
        `NOS Software, Version ${NOS_VERSION}(1), RELEASE SOFTWARE`, `${model?.line || c.dev.model} processor with 524288K bytes of memory.`,
        ...(hasStartup(c.dev) ? [] : ["", "% startup-config is not present — booting with factory default configuration"]),
        "", "", "Press RETURN to get started!", ""];
}

function reload(c) {
    const confirmReload = ctx => ctx.ask("Proceed with reload? [confirm]", (line, next) => {
        const t = line.trim().toLowerCase();
        if (t && !t.startsWith("y")) return;
        next.reboot(bootLines(next));
    });
    if (!isDirty(c.dev)) { confirmReload(c); return; }
    c.ask("System configuration has been modified. Save? [yes/no]: ", (line, next) => {
        const t = line.trim().toLowerCase();
        if (t.startsWith("y")) save(next);
        else if (!t.startsWith("n")) { next.out("% Please answer 'yes' or 'no'."); reload(next); return; }
        confirmReload(next);
    });
}

function copyRunStart(c) {
    c.ask("Destination filename [startup-config]? ", (line, next) => {
        const t = line.trim();
        if (!t || t === "startup-config") { save(next); return; }
        // Başsız skriptlərdə (lab.run) cavab əvəzinə növbəti əmr gələ bilər: yadda saxla və əmri icra et.
        if (parse(next.grams.priv, t, next.env).ok) { save(next); next.runExec(t, 0); return; }
        next.out(`%Error opening nvram:/${t} (Invalid argument)`);
    });
}

function eraseStartup(c) {
    c.ask("Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]", (line, next) => {
        const t = line.trim().toLowerCase();
        if (t && !t.startsWith("y")) return;
        nvOf(next.dev).startup = null;
        next.out("[OK]", "Erase of nvram: complete");
        next.log("SYS-7-NV_BLOCK_INIT", "Initialized the geometry of nvram");
        next.touch();
    });
}

function addShow(g, caps, priv) {
    const show = (pattern, help, fn) => g.add(`show ${pattern}`, help, (c, a) => c.out(...fn(c, a)));
    show("version", "System hardware and software status", showVersion);
    show("clock", "Display the system clock", showClock);
    show("inventory", "Show the physical inventory", showInventory);
    show("logging", "Show the contents of logging buffers", showLogging);
    show("users", "Display information about terminal lines", showUsers);
    show("line", "TTY line information (AccI = access-class in)", showLine);
    show("flash:", "Display information about flash: file system", showFlash);
    if (priv) {
        show("running-config", "Current operating configuration", showRunning);
        show("running-config interface <target:if>", "Show interface configuration", showRunning);
        show("startup-config", "Contents of startup configuration", showStartup);
    }
    show("ip interface brief", "Brief summary of IP status and configuration", showIpIntBrief);
    show("ip interface", "IP interface status and configuration", c => showIpInterface(c, ifRows(c.lab, c.dev)));
    show("ip interface <target:if>", "", (c, a) => showIpInterface(c, ifRows(c.lab, c.dev).filter(r => r.id === a.target.id)));
    show("interfaces", "Interface status and configuration", showInterfaces);
    show("interfaces <target:if>", "", showInterfaces);
    show("interfaces status", "Show interface line status", showIntStatus);
    show("interfaces description", "Show interface description", showIntDescription);
    if (caps.l2) {
        show("interfaces trunk", "Show interface trunk information", showIntTrunk);
        show("interfaces switchport", "Show interface switchport information", showIntSwitchport);
        show("interfaces <target:if> switchport", "Show interface switchport information", showIntSwitchport);
        show("vlan [brief]", "VTP VLAN status in brief", showVlan);
        show("mac address-table [dynamic]", "MAC forwarding table", showMac);
        show("mac address-table vlan <vlan:1-4094>", "VLAN keyword", showMac);
        show("mac address-table interface <target:if>", "interface keyword", showMac);
        show("spanning-tree [vlan <vlan:1-4094>]", "Spanning tree topology", showStp);
        show("power inline", "Show inline power (PoE) information", showPower);
    }
    show("ip route", "IP routing table", showIpRoute);
    show("arp", "ARP table", showArp);
    show("ip arp", "IP ARP table", showArp);
    if (caps.dhcp) {
        show("ip dhcp binding", "DHCP address bindings", showDhcpBinding);
        show("ip dhcp pool", "DHCP pools information", showDhcpPool);
    }
    if (caps.nat) show("ip nat translations", "Translation entries", showNat);
    if (caps.aclDef) {
        show("access-lists [<name:word>]", "List access lists", showAcl);
        show("ip access-lists [<name:word>]", "List IP access lists", showAcl);
    }
    show("lldp neighbors [detail]", "LLDP neighbor entries", (c, a) => showNeighbors(c, {detail: a.has("detail")}));
    show("cdp neighbors [detail]", "Neighbor discovery entries", (c, a) => showNeighbors(c, {detail: a.has("detail")}));
    show("ip ssh", "Information on SSH", c => {
        const up = (c.dev.services || []).find(s => s.name === "ssh")?.up;
        return [`SSH ${up ? "Enabled" : "Disabled"} - version 2.0`, "Authentication timeout: 120 secs; Authentication retries: 3"];
    });
    if (caps.fw) {
        show("zone security", "Security zones and member interfaces", showZones);
        show("policy", "Zone policy table", showPolicy);
    }
}

function addNetTools(g) {
    g.add("ping <dst:word> [repeat <count:1-1000>] [size <size:36-18024>] [source <source:if>]", "Send echo messages", ping);
    g.add("traceroute <dst:word>", "Trace route to destination", traceroute);
    g.add("telnet <dst:word> [<port:1-65535>]", "Open a telnet connection", (c, a) => remote(c, a, "telnet"));
    g.add("ssh -l <user:word> <dst:word>", "Open a secure shell client connection", (c, a) => remote(c, a, "ssh"));
}

/** İstifadəçi və ya imtiyazlı EXEC ağacı. */
export function buildExec(caps, priv) {
    const g = grammar(WORDS);
    addShow(g, caps, priv);
    addNetTools(g);
    g.add("enable", "Turn on privileged commands", enable);
    g.add("exit", "Exit from the EXEC", c => c.logout());
    g.add("logout", "Exit from the EXEC", c => c.logout());
    g.add("terminal length <n:0-512>", "Set number of lines on a screen", (c, a) => { c.st.termLen = a.n; });
    g.add("terminal monitor", "Copy debug output to the current terminal line", c => { c.st.monitor = true; });
    g.add("terminal no monitor", "Stop copying log output to this line", c => { c.st.monitor = false; });
    if (!priv) return g;

    g.add("disable", "Turn off privileged commands", c => c.mode("user"));
    g.add("configure terminal", "Configure from the terminal", c => {
        c.out("Enter configuration commands, one per line.  End with CNTL/Z.");
        c.mode("config");
    });
    g.add("configure", "Enter configuration mode", c => c.ask("Configuring from terminal, memory, or network [terminal]? ", (line, next) => {
        if (line.trim() && !"terminal".startsWith(line.trim().toLowerCase())) { next.err("Only terminal configuration is supported in this image"); return; }
        next.out("Enter configuration commands, one per line.  End with CNTL/Z.");
        next.mode("config");
    }));
    g.add("copy running-config startup-config", "Copy to startup configuration", copyRunStart);
    g.add("copy startup-config running-config", "Copy to current system configuration", c => {
        if (!hasStartup(c.dev)) { c.out("%Error opening nvram:/startup-config (No such file or directory)"); return; }
        const text = JSON.stringify(c.dev.nv.startup).length;
        c.reloadConfig();
        c.out(`${text} bytes copied in 0.416 secs`);
    });
    g.add("write [memory]", "Write to NV memory", save);
    g.add("write erase", "Erase NV memory", eraseStartup);
    g.add("erase startup-config", "Erase contents of configuration memory", eraseStartup);
    g.add("reload", "Halt and perform a cold restart", reload);
    g.add("clock set <time:line>", "Set the time and date", c => c.out("% Clock is driven by the lab simulation time (no NTP source configured)"));
    g.add("clear mac address-table [dynamic]", "MAC forwarding table", () => {});
    g.add("clear arp-cache", "Clear the entire ARP cache", () => {});
    g.add("clear counters", "Clear counters on one or all interfaces", c => c.ask("Clear \"show interface\" counters on all interfaces [confirm]", () => c.lab.engine?.clearCounters?.(c.dev.id)));
    g.add("clear logging", "Clear logging buffer", c => c.ask("Clear logging buffer [confirm]", (line, next) => next.clearLog()));
    g.add("clear ip nat translation *", "Delete all dynamic translations", () => {});
    g.add("clear ip dhcp binding *", "Clear all automatic bindings", c => {
        if (c.cfg.dhcp) { c.cfg.dhcp.leases = {}; c.touch(); }
    });
    g.add("debug <what:line>", "Debugging functions", c => c.err("Debugging output is not available in this NOS image"));
    g.add("undebug all", "Disable all debugging", c => c.out("All possible debugging has been turned off"));
    g.add("dir", "List files on a filesystem", c => c.out(...showFlash()));
    return g;
}
