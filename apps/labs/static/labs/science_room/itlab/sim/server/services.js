// SERVER — systemd vahidləri (xidmətlər): start/stop/enable, konfiqurasiya yoxlaması, jurnal (journalctl),
// dinləyən portlar → `dev.services` (şəbəkə mühərrikinin `tcp` yoxlaması bunu oxuyur), DHCP/DNS → cfg.dhcp / cfg.dnsZone.
import {PACKAGES} from "./osdata.js";
import * as C from "./svcconf.js";
import {diskFull} from "./fs.js";
import {nics, sameSubnet, NTP_HOST, withLive} from "./util.js";

function pageFor(os, root, server) {
    const html = os.files[`${root.replace(/\/$/, "")}/index.html`];
    if (html === undefined) return {title: "403 Forbidden", body: `403 Forbidden\n${server}`, status: 403, html: `<html><head><title>403 Forbidden</title></head><body><center><h1>403 Forbidden</h1></center><hr><center>${server}</center></body></html>`};
    const title = (/<title>([^<]*)<\/title>/i.exec(html) || [])[1] || "";
    const body = html.replace(/<head>[\s\S]*?<\/head>/i, "").replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").split("\n").map(x => x.trim()).filter(Boolean).join("\n");
    return {title, body, status: 200, html};
}

// Veb-server konfiqi işə düşəndə / reload olunanda oxunur (`unit.run`), səhifə faylı isə hər sorğuda diskdən:
// index.html-i dəyişmək dərhal görünür, nginx.conf / sites-* dəyişikliyi isə reload/restart tələb edir — realdakı kimi.
const WEB = {nginx: {parse: C.nginxConf, server: "nginx/1.24.0", fallback: [80]}, apache2: {parse: C.apacheConf, server: "Apache/2.4.58", fallback: []}};
function webConf(dev, unit, fresh = false) {
    const u = dev.os.units?.[unit];
    if (!fresh && u?.active && u.run) return u.run;
    const c = WEB[unit].parse(dev.os.files);
    return c.error ? null : {root: c.root, ports: c.ports.length ? c.ports : WEB[unit].fallback};
}
const webListens = unit => (lab, dev) => { const c = webConf(dev, unit); return !c ? [] : c.ports.map(port => ({name: port === 443 ? "https" : "http", proto: "tcp", port, addr: "0.0.0.0", page: pageFor(dev.os, c.root, WEB[unit].server)})); };
const webStart = unit => (lab, dev) => { const u = dev.os.units[unit], c = webConf(dev, unit, true); if (u && c) u.run = c; };

/** Fayl dəyişəndən sonra: işləyən veb-serverlərin `dev.services[].page` məzmununu diskdəki index.html ilə uzlaşdırır. → dəyişdimi */
export function refreshPages(lab, dev) {
    const os = dev.os;
    if (os?.state !== "running" || os.live || os.distro !== "linux") return false;
    let changed = false;
    for (const row of dev.services || []) {
        if (row.src !== "srv" || !WEB[row.unit] || !row.page) continue;
        const c = webConf(dev, row.unit);
        if (!c) continue;
        const page = pageFor(os, c.root, WEB[row.unit].server);
        if (page.html !== row.page.html || page.status !== row.page.status) { row.page = page; changed = true; }
    }
    if (changed) lab.changed("server", {dev: dev.id, page: true});
    return changed;
}

/**
 * Vahid tərifləri. check(lab, dev) → null | {error, extra?} (konfiq səhvi — start alınmır);
 * listens(lab, dev) → [{name, proto, port, addr, page?}]; onStart/onStop — yan təsirlər (cfg.dhcp, cfg.dnsZone).
 */
export const UNITS = {
    "ssh": {
        desc: "Secure Shell server", prog: "sshd", mem: 0.01,
        check: (lab, dev) => { const c = C.sshdConf(dev.os.files); return c.error ? c : null; },
        listens: (lab, dev) => { const c = C.sshdConf(dev.os.files); return c.error ? [] : [{name: "ssh", proto: "tcp", port: c.port, addr: "0.0.0.0"}]; },
        started: "Server listening on 0.0.0.0 port {port}.",
    },
    "nginx": {
        desc: "A high performance web server and a reverse proxy server", prog: "nginx", mem: 0.02, logs: "/var/log/nginx/error.log",
        fullMsg: 'nginx: [emerg] open() "/var/log/nginx/error.log" failed (28: No space left on device)',
        check: (lab, dev) => { const c = C.nginxConf(dev.os.files); return c.error ? {error: c.error, extra: ["nginx: configuration file /etc/nginx/nginx.conf test failed"]} : null; },
        listens: webListens("nginx"), onStart: webStart("nginx"),
    },
    "apache2": {
        desc: "The Apache HTTP Server", prog: "apache2", mem: 0.05, logs: "/var/log/apache2/error.log",
        check: (lab, dev) => { const c = C.apacheConf(dev.os.files); return c.error ? {error: c.error, extra: ["Action 'start' failed.", "The Apache error log may have more information."]} : null; },
        listens: webListens("apache2"), onStart: webStart("apache2"),
    },
    "isc-dhcp-server": {
        desc: "ISC DHCP IPv4 server", prog: "dhcpd", mem: 0.01,
        check(lab, dev) {
            const c = C.dhcpdConf(dev.os.files);
            if (c.error) return {error: c.error, extra: [...(c.extra || []), "Configuration file errors encountered -- exiting"]};
            const ifs = nics(dev);
            const served = ifs.filter(p => p.l3.ip && c.pools.some(pool => sameSubnet(p.l3.ip, pool.net, pool.mask)));
            if (!served.length) {
                return {error: "Not configured to listen on any interfaces!", pre: ifs.flatMap(p => [`No subnet declaration for ${p.id} (${p.l3.ip || "no IPv4 addresses"}).`, `** Ignoring requests on ${p.id}.  If this is not what`, "   you want, please write a subnet declaration", `   in your dhcpd.conf file for the network segment`, `   to which interface ${p.id} is attached. **`])};
            }
            return null;
        },
        listens: () => [{name: "dhcp", proto: "udp", port: 67, addr: "0.0.0.0"}],
        onStart(lab, dev) {
            const c = C.dhcpdConf(dev.os.files);
            dev.cfg.dhcp = {enabled: true, pools: c.pools.filter(p => p.start), leases: dev.cfg.dhcp?.leases || {}};
        },
        onStop(lab, dev) { if (dev.cfg.dhcp) dev.cfg.dhcp.enabled = false; },
    },
    "named": {
        desc: "BIND Domain Name Server", prog: "named", mem: 0.03, alias: "bind9",
        check: (lab, dev) => { const c = C.bindConf(dev.os.files); return c.error ? {error: c.error, extra: ["loading configuration: unexpected token", "exiting (due to fatal error)"]} : null; },
        listens: () => [{name: "dns", proto: "udp", port: 53, addr: "0.0.0.0"}, {name: "dns", proto: "tcp", port: 53, addr: "0.0.0.0"}],
        onStart(lab, dev, log) {
            const c = C.bindConf(dev.os.files);
            dev.cfg.dnsZone = c.zone;
            dev.cfg.dnsForwarders = c.forwarders;
            for (const line of c.problems) log(line);
        },
    },
    "mariadb": {
        desc: "MariaDB 10.11.8 database server", prog: "mariadbd", mem: 0.4, logs: "/var/lib/mysql/aria_log",
        fullMsg: "[ERROR] mariadbd: Disk is full writing './aria_log.00000001' (Errcode: 28 \"No space left on device\")",
        check: (lab, dev) => { const c = C.mariadbConf(dev.os.files); return c.error ? c : null; },
        listens: (lab, dev) => { const c = C.mariadbConf(dev.os.files); return c.error ? [] : [{name: "mysql", proto: "tcp", port: c.port, addr: c.bind}]; },
    },
    "smbd": {
        desc: "Samba SMB Daemon", prog: "smbd", mem: 0.03, alias: "samba",
        check: (lab, dev) => { const c = C.sambaConf(dev.os.files); return c.error ? c : null; },
        listens: () => [{name: "smb", proto: "tcp", port: 445, addr: "0.0.0.0"}, {name: "netbios-ssn", proto: "tcp", port: 139, addr: "0.0.0.0"}],
    },
    "nfs-server": {desc: "NFS server and services", prog: "nfsd", mem: 0.01, alias: "nfs-kernel-server", listens: () => [{name: "nfs", proto: "tcp", port: 2049, addr: "0.0.0.0"}]},
    "ufw": {desc: "Uncomplicated firewall", prog: "ufw", mem: 0, oneshot: true},
    "cron": {desc: "Regular background program processing daemon", prog: "cron", mem: 0.003},
    "rsyslog": {desc: "System Logging Service", prog: "rsyslogd", mem: 0.005},
    "chrony": {desc: "chrony, an NTP client/server", prog: "chronyd", mem: 0.004, onStart: (lab, dev, log) => ntpSync(lab, dev, log)},
    "fail2ban": {desc: "Fail2Ban Service", prog: "fail2ban-server", mem: 0.03},
    "systemd-timesyncd": {desc: "Network Time Synchronization", prog: "systemd-timesyncd", mem: 0.003, onStart: (lab, dev, log) => ntpSync(lab, dev, log)},
};
const ALIASES = Object.fromEntries(Object.entries(UNITS).filter(([, u]) => u.alias).map(([name, u]) => [u.alias, name]));
ALIASES.sshd = "ssh"; ALIASES.mysql = "mariadb"; ALIASES.dhcpd = "isc-dhcp-server";

/** "nginx.service" / "sshd" / "bind9" → kanonik vahid adı (və ya olduğu kimi). */
export function unitName(name) {
    const n = String(name || "").replace(/\.service$/, "");
    return ALIASES[n] || n;
}
/** Paketi quraşdırılmış vahid mövcuddurmu. */
export const unitExists = (os, name) => !!UNITS[name] && !!os.units[name];
export const pkgUnits = pkg => PACKAGES[pkg]?.units || [];

export function syslog(lab, dev, tag, text) {
    const os = dev.os;
    (os.syslog = os.syslog || []).push({t: lab.world.clock, tag, text});
    if (os.syslog.length > 150) os.syslog.splice(0, os.syslog.length - 150);
}
export function authlog(lab, dev, tag, text) {
    const os = dev.os;
    (os.authlog = os.authlog || []).push({t: lab.world.clock, tag, text});
    if (os.authlog.length > 80) os.authlog.splice(0, os.authlog.length - 80);
}
export function journal(lab, dev, name, text) {
    const u = dev.os.units[name];
    if (!u) return;
    (u.log = u.log || []).push({t: lab.world.clock, text});
    if (u.log.length > 40) u.log.splice(0, u.log.length - 40);
}

/** NTP ilə saatı düzəldir (internet/NTP əlçatandırsa). → bool */
export function ntpSync(lab, dev, log) {
    const eng = lab.engine;
    const skew = (dev.hw.bios.rtcOffset || 0) + (dev.os.clockAdj || 0);
    let ok = false;
    if (eng?.resolve) {
        try {
            ok = withLive(dev, () => {
                const r = eng.resolve(dev.id, NTP_HOST);
                if (!r?.ok || !r.ip) return false;
                const u = eng.udp ? eng.udp(dev.id, r.ip, 123, {quiet: true}) : eng.ping?.(dev.id, r.ip, {count: 1, quiet: true});
                return !!u?.ok;
            });
        } catch (err) { ok = false; }
    }
    if (!ok) { log?.(`Timed out waiting for reply from ${NTP_HOST} (no route to NTP server).`); return false; }
    if (skew) { dev.hw.bios.rtcOffset = 0; dev.os.clockAdj = 0; log?.(`System clock time unset or jumped backwards/forwards, adjusted by ${skew > 0 ? "-" : "+"}${Math.abs(skew)}s.`); }
    log?.(`Initial clock synchronization to time server (${NTP_HOST}).`);
    dev.os.ntpSynced = true;
    return true;
}

export function memUsedGB(dev) {
    const os = dev.os;
    let used = 0.35;
    for (const [name, u] of Object.entries(os.units || {})) if (u.active) used += UNITS[name]?.mem || 0.005;
    for (const h of os.hogs || []) used += h.memGB;
    return Math.min(dev.hw.ramGB, used);
}

/** Aktiv vahidlərin dinlədiyi soketlər (ss -tlnp üçün; 127.0.0.1 daxil). */
export function listeners(lab, dev) {
    const out = [];
    for (const [name, u] of Object.entries(dev.os.units || {})) {
        if (!u.active || !UNITS[name]?.listens) continue;
        for (const l of UNITS[name].listens(lab, dev)) out.push({...l, unit: name, pid: u.pid, prog: UNITS[name].prog});
    }
    return out;
}

function fail(lab, dev, name, lines) {
    const u = dev.os.units[name];
    u.active = false; u.failed = true; u.since = lab.world.clock;
    for (const line of lines) journal(lab, dev, name, line);
    journal(lab, dev, name, `${name}.service: Main process exited, code=exited, status=1/FAILURE`);
    journal(lab, dev, name, `${name}.service: Failed with result 'exit-code'.`);
    journal(lab, dev, name, `Failed to start ${name}.service - ${UNITS[name].desc}.`);
    syslog(lab, dev, "systemd[1]", `${name}.service: Failed with result 'exit-code'.`);
    syncServices(lab, dev);
    return {ok: false, lines: [`Job for ${name}.service failed because the control process exited with error code.`, `See "systemctl status ${name}.service" and "journalctl -xeu ${name}.service" for details.`]};
}

export function startUnit(lab, dev, rawName) {
    const os = dev.os, name = unitName(rawName), spec = UNITS[name], u = os.units[name];
    if (!spec || !u) return {ok: false, lines: [`Failed to start ${String(rawName).replace(/\.service$/, "")}.service: Unit ${String(rawName).replace(/\.service$/, "")}.service not found.`]};
    if (u.active) return {ok: true, lines: []};
    journal(lab, dev, name, `Starting ${name}.service - ${spec.desc}...`);
    const free = dev.hw.ramGB - memUsedGB(dev);
    if (free < Math.max(0.05, spec.mem || 0)) return fail(lab, dev, name, [`${spec.prog}: fork: Cannot allocate memory`, `${name}.service: Failed to fork: Cannot allocate memory`]);
    if (spec.logs && diskFull(os, spec.logs)) return fail(lab, dev, name, [spec.fullMsg || `${spec.prog}: could not open log file ${spec.logs}: No space left on device`]);
    const bad = spec.check?.(lab, dev);
    if (bad) return fail(lab, dev, name, [...(bad.pre || []), bad.error, ...(bad.extra || [])]);
    const mine = spec.listens ? spec.listens(lab, dev) : [];
    const others = listeners(lab, dev);
    const clash = mine.find(l => others.some(o => o.proto === l.proto && o.port === l.port));
    if (clash) {
        const line = name === "nginx" ? `nginx: [emerg] bind() to ${clash.addr}:${clash.port} failed (98: Address already in use)` : `${spec.prog}: (98)Address already in use: could not bind to address ${clash.addr}:${clash.port}`;
        return fail(lab, dev, name, [line, `${spec.prog}: no listening sockets available, shutting down`]);
    }
    u.active = true; u.failed = false; u.since = lab.world.clock;
    u.pid = os.pidSeq = (os.pidSeq || 700) + 7;
    spec.onStart?.(lab, dev, text => journal(lab, dev, name, text));
    if (spec.started && mine[0]) journal(lab, dev, name, spec.started.replace("{port}", mine[0].port));
    journal(lab, dev, name, `Started ${name}.service - ${spec.desc}.`);
    syslog(lab, dev, "systemd[1]", `Started ${name}.service - ${spec.desc}.`);
    syncServices(lab, dev);
    return {ok: true, lines: []};
}

export function stopUnit(lab, dev, rawName) {
    const os = dev.os, name = unitName(rawName), spec = UNITS[name], u = os.units[name];
    if (!spec || !u) return {ok: false, lines: [`Failed to stop ${String(rawName).replace(/\.service$/, "")}.service: Unit ${String(rawName).replace(/\.service$/, "")}.service not loaded.`]};
    if (u.active) {
        u.active = false; u.since = lab.world.clock;
        spec.onStop?.(lab, dev);
        journal(lab, dev, name, `Stopping ${name}.service - ${spec.desc}...`);
        journal(lab, dev, name, `${name}.service: Deactivated successfully.`);
        journal(lab, dev, name, `Stopped ${name}.service - ${spec.desc}.`);
    }
    u.failed = false;
    syncServices(lab, dev);
    return {ok: true, lines: []};
}

export function restartUnit(lab, dev, rawName) {
    const name = unitName(rawName);
    if (!dev.os.units[name]) return startUnit(lab, dev, rawName);
    stopUnit(lab, dev, name);
    return startUnit(lab, dev, name);
}

/** Paket quraşdırılanda vahidləri qeydiyyata alır (deb paket üslubu: dərhal enable + start). */
export function registerUnits(lab, dev, pkg, {start = true} = {}) {
    const out = [];
    for (const name of pkgUnits(pkg)) {
        if (!dev.os.units[name]) dev.os.units[name] = {active: false, enabled: name !== "ufw", failed: false, since: lab.world.clock, log: []};
        if (start && name !== "ufw") out.push({name, res: startUnit(lab, dev, name)});
    }
    return out;
}
export function removeUnits(lab, dev, pkg) {
    for (const name of pkgUnits(pkg)) {
        if (!dev.os.units[name]) continue;
        stopUnit(lab, dev, name);
        delete dev.os.units[name];
    }
    syncServices(lab, dev);
}

/** Yüklənmədə: enabled vahidləri işə salır; qalanları dayanmış sayılır. */
export function bootUnits(lab, dev) {
    for (const u of Object.values(dev.os.units)) { u.active = false; u.failed = false; }
    for (const [name, u] of Object.entries(dev.os.units)) {
        if (name === "ufw") { u.active = !!dev.os.ufw?.enabled; continue; }
        if (u.enabled) startUnit(lab, dev, name);
    }
    syncServices(lab, dev);
}

/** `dev.services` + asılı cfg açarlarını cari vəziyyətlə uzlaşdırır. */
export function syncServices(lab, dev) {
    const os = dev.os;
    const foreign = (dev.services || []).filter(s => s.src !== "srv");
    const mine = [];
    const linux = os.state === "running" && !os.live && os.distro === "linux";
    if (linux) {
        for (const l of listeners(lab, dev)) {
            if (l.addr === "127.0.0.1") continue;
            const row = {name: l.name, proto: l.proto, port: l.port, up: true, src: "srv", unit: l.unit};
            if (l.page) row.page = l.page;
            mine.push(row);
        }
        if (dev.cfg.dhcp) dev.cfg.dhcp.enabled = !!os.units["isc-dhcp-server"]?.active;
    } else if (dev.cfg.dhcp) dev.cfg.dhcp.enabled = false;
    if (os.state === "running" && os.distro === "vhost") {
        mine.push({name: "https", proto: "tcp", port: 443, up: true, src: "srv", unit: "vhost-ui", page: {title: "vHost Client", body: "vHost 8.0 — web management", app: "vhost"}});
        if (os.hv?.ssh) mine.push({name: "ssh", proto: "tcp", port: 22, up: true, src: "srv", unit: "vhost-ssh"});
    }
    // BMC ayrıca məntiqi qovşaqdır (`<dev>#bmc`, şəbəkə mühərriki özü xidmətlərini bilir) — burada dərc olunmur.
    if (linux) {
        // /etc/hosts → cfg.hosts (mühərrikin ad həlli də eyni faylı görsün)
        const hosts = {};
        for (const row of (os.files["/etc/hosts"] || "").split("\n")) {
            const parts = row.replace(/#.*$/, "").trim().split(/\s+/);
            if (parts.length > 1 && /^\d+\.\d+\.\d+\.\d+$/.test(parts[0]) && !parts[0].startsWith("127.")) for (const n of parts.slice(1)) hosts[n.toLowerCase()] = parts[0];
        }
        dev.cfg.hosts = hosts;
    }
    dev.services = [...foreign, ...mine];
    // host firewall (ufw) → cfg.hostFw
    const fw = os.ufw;
    if (linux && fw) {
        const allow = [];
        const denied = new Set();
        for (const r of fw.rules) {
            const protos = r.proto === "any" ? ["tcp", "udp"] : [r.proto];
            for (const proto of protos) {
                const key = `${proto}/${r.port}`;
                if (r.action === "deny") { if (!r.from) denied.add(key); continue; }
                if (denied.has(key)) continue;
                allow.push(r.from ? {proto, port: r.port, from: r.from} : {proto, port: r.port});
            }
        }
        dev.cfg.hostFw = {enabled: !!fw.enabled, allow};
        // mənbəyə görə «deny» varsa sıra vacibdir: real ufw kimi ilk uyğun gələn qayda həlledicidir
        if (fw.rules.some(r => r.action === "deny" && r.from)) dev.cfg.hostFw.rules = fw.rules.map(r => ({...r}));
    } else if (dev.cfg.hostFw) dev.cfg.hostFw.enabled = false;
}
