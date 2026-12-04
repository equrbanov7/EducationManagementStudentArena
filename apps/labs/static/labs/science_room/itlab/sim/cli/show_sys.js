// NOS CLI — sistem «show» əmrləri: version, inventory, clock, logging, running-config / startup-config, users, flash.
import {dataPorts, longName} from "./ifnames.js";
import {tracker} from "./logs.js";
import {configLines, liveView, NOS_VERSION, snapView, withHeader} from "./show_run.js";
import {hasStartup} from "./state.js";
import {lpad, macDots, pad, serialFor, uptimeText} from "./util.js";

const uptime = c => c.lab.world.clock - (c.dev.nv?.bootAt || 0);

const SFP_PID = {"sfp-sx": ["1000BASE-SX SFP", "SFP-SX"], "sfp-lx": ["1000BASE-LX SFP", "SFP-LX"], "sfp-t": ["1000BASE-T SFP", "SFP-T"],
    "sfpp-sr": ["10GBASE-SR SFP+", "SFPP-SR"], "sfpp-lr": ["10GBASE-LR SFP+", "SFPP-LR"]};

/** show version */
export function showVersion(c) {
    const {lab, dev} = c;
    const model = lab.model(dev);
    const ports = dataPorts(dev);
    const ge = ports.filter(p => p.speed < 10000).length, te = ports.filter(p => p.speed >= 10000).length;
    const out = [`NOS Software, Version ${NOS_VERSION}(1), RELEASE SOFTWARE`,
        "Educational network operating system — WCU virtual IT laboratory", "",
        "ROM: Bootstrap program is NOS boot loader", "",
        `${dev.cfg.hostname} uptime is ${uptimeText(uptime(c))}`,
        "System returned to ROM by power-on", `System image file is "flash:nos-${NOS_VERSION}.1.bin"`, "",
        `${model?.line || dev.model} (${dev.kind}) processor with 524288K bytes of memory.`,
        `Processor board ID ${serialFor(dev.id)}`];
    if (ge) out.push(`${ge} Gigabit Ethernet interface${ge === 1 ? "" : "s"}`);
    if (te) out.push(`${te} Ten Gigabit Ethernet interface${te === 1 ? "" : "s"}`);
    out.push("64016K bytes of flash memory.", "", `Base ethernet MAC Address       : ${macDots(ports[0]?.mac)}`,
        `Model number                    : ${String(dev.model).toUpperCase()}`,
        `System serial number            : ${serialFor(dev.id)}`, "", "Configuration register is 0x2102");
    return out;
}

/** show inventory */
export function showInventory(c) {
    const {lab, dev} = c;
    const model = lab.model(dev);
    const pid = String(dev.model).toUpperCase();
    const out = [`NAME: "Chassis", DESCR: "${model?.line || pid}"`, `PID: ${pid.padEnd(18)}, VID: V01  , SN: ${serialFor(dev.id)}`, ""];
    for (const port of dataPorts(dev)) {
        if (!port.sfp) continue;
        const [descr, spid] = SFP_PID[port.sfp] || [port.sfp, String(port.sfp).toUpperCase()];
        out.push(`NAME: "${longName(port.id)}", DESCR: "${descr}"`, `PID: ${spid.padEnd(18)}, VID: V01  , SN: ${serialFor(dev.id + port.id)}`, "");
    }
    for (const id of Object.keys(dev.power?.psus || {})) {
        const ok = dev.power.psus[id]?.ok !== false;
        out.push(`NAME: "Power Supply ${id}", DESCR: "AC Power Supply${ok ? "" : " (FAULTY)"}"`, `PID: PWR-AC            , VID: V01  , SN: ${serialFor(dev.id + id)}`, "");
    }
    return out;
}

/** show clock — saat sinxron deyil (NTP yoxdur), yüklənmədən sayır. */
export function showClock(c) {
    const t = Math.max(0, Math.floor(uptime(c)));
    const two = v => String(v).padStart(2, "0");
    return [`*${two(Math.floor(t / 3600) % 24)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}.000 UTC Mon Mar ${1 + Math.floor(t / 86400)} 1993`];
}

/** show logging */
export function showLogging(c) {
    const buf = tracker(c.dev).buf;
    return ["Syslog logging: enabled (0 messages dropped, 0 flushes, 0 overruns)", "    Console logging: level debugging",
        "    Buffer logging:  level debugging", "", `Log Buffer (8192 bytes):`, "", ...buf];
}

export function showRunning(c, a) {
    const lines = configLines(liveView(c.dev));
    if (a?.target) {                                       // show running-config interface X
        const head = `interface ${longName(a.target.id)}`;
        const i = lines.indexOf(head);
        if (i < 0) return ["% No such interface configuration"];
        const j = lines.indexOf("!", i);
        return ["Building configuration...", "", `Current configuration : ${lines.slice(i, j).join("\n").length} bytes`, "!", ...lines.slice(i, j), "end"];
    }
    return withHeader(lines);
}

export function showStartup(c) {
    if (!hasStartup(c.dev)) return ["startup-config is not present"];
    const lines = configLines(snapView(c.dev, c.dev.nv.startup));
    return [`Using ${lines.reduce((n, l) => n + l.length + 1, 0)} out of 65536 bytes`, ...lines];
}

export function showUsers(c) {
    return ["    Line       User       Host(s)              Idle       Location",
        `*  0 ${c.st.vty ? "vty 0" : "con 0"}                idle                 00:00:00`];
}

/** «show line»: AccI — vty-yə bağlanmış giriş ACL-i (access-class … in). */
export function showLine(c) {
    const acl = c.cfg.lines?.vty?.accessClass || "-";
    const row = (mark, tty, typ, accI) => `${mark}${lpad(tty, 5)} ${pad(typ, 8)}${pad("", 9)}${pad("-", 5)}${pad("-", 7)}${pad("-", 5)}${pad("-", 5)}${pad(accI, Math.max(8, String(accI).length + 1))}${lpad(0, 5)}${lpad(0, 8)}${lpad("0/0", 9)}${lpad("-", 6)}`;
    const out = ["   Tty Typ     Tx/Rx    A    Modem  Roty AccO AccI     Uses   Noise Overruns   Int",
        row(c.st.vty ? " " : "*", 0, "CTY", "-")];
    for (let i = 0; i < 5; i++) out.push(row(c.st.vty && i === 0 ? "*" : " ", i + 1, "VTY", acl));
    const vty = c.cfg.lines?.vty;
    const transport = vty?.transport || ["telnet"];
    out.push("", `Line vty 0 4: transport input ${transport.length ? transport.join(" ") : "none"}, access-class in: ${acl === "-" ? "not set (any source may connect)" : acl}`);
    return out;
}

export function showFlash() {
    return ["Directory of flash:/", "", `    1  -rw-    18652160   Mar 1 1993 00:00:42 +00:00  nos-${NOS_VERSION}.1.bin`,
        "    2  -rw-        1048   Mar 1 1993 00:01:10 +00:00  vlan.dat", "", "64016384 bytes total (45363200 bytes free)"];
}
