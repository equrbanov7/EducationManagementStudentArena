// SERVER — Linux qabığı: host firewall (ufw → cfg.hostFw) və xidmətlərin konfiq yoxlama alətləri (nginx -t,
// apache2ctl configtest, sshd -t, dhcpd -t, named-checkconf/-checkzone, testparm, exportfs, rndc, mysql -e).
import * as C from "./svcconf.js";
import {UNITS, syncServices, restartUnit, journal, syslog} from "./services.js";
import {ipValid, parseCidr} from "./util.js";

const fail = (msg, code = 1) => ({out: [].concat(msg), code});
const NAMED = {ssh: [22, "tcp"], http: [80, "tcp"], https: [443, "tcp"], dns: [53, "any"], dhcp: [67, "udp"], mysql: [3306, "tcp"], samba: [445, "tcp"], smb: [445, "tcp"], nfs: [2049, "tcp"], smtp: [25, "tcp"], ntp: [123, "udp"], ftp: [21, "tcp"], telnet: [23, "tcp"]};
const PROFILES = {"openssh": [[22, "tcp"]], "nginx http": [[80, "tcp"]], "nginx https": [[443, "tcp"]], "nginx full": [[80, "tcp"], [443, "tcp"]], "apache": [[80, "tcp"]], "apache full": [[80, "tcp"], [443, "tcp"]], "samba": [[445, "tcp"], [139, "tcp"]]};

/** ufw qayda spesifikasiyası → [{proto, port, from?}] | {error} */
function parseSpec(words) {
    let from, port, proto = "any";
    const w = [...words];
    if (w[0] === "in") w.shift();
    if (w[0] === "from" || w[0] === "to" || w[0] === "proto") {
        for (let i = 0; i < w.length; i++) {
            if (w[i] === "from") { from = w[++i]; if (from === "any") from = undefined; }
            else if (w[i] === "to") i++;
            else if (w[i] === "port") port = w[++i];
            else if (w[i] === "proto") proto = w[++i];
            else return {error: "ERROR: Wrong number of arguments"};
        }
        if (from && !ipValid(from) && !parseCidr(from)) return {error: "ERROR: Bad source address"};
        if (port === undefined) return [{proto, port: "any", from}];
        if (NAMED[port]) return [{proto: proto === "any" ? NAMED[port][1] : proto, port: NAMED[port][0], from}];
        if (!/^\d+$/.test(port) || +port < 1 || +port > 65535) return {error: "ERROR: Bad port"};
        return [{proto, port: +port, from}];
    }
    const spec = w.join(" ");
    if (PROFILES[spec.toLowerCase()]) return PROFILES[spec.toLowerCase()].map(([p, pr]) => ({proto: pr, port: p}));
    if (NAMED[spec]) return [{proto: NAMED[spec][1], port: NAMED[spec][0]}];
    const m = /^(\d+)(?:\/(tcp|udp))?$/.exec(spec);
    if (!m) return {error: /^\d+\//.test(spec) ? "ERROR: Bad port" : `ERROR: Could not find a profile matching '${spec}'`};
    if (+m[1] < 1 || +m[1] > 65535) return {error: "ERROR: Bad port"};
    return [{proto: m[2] || "any", port: +m[1]}];
}
const same = (a, b) => a.action === b.action && a.proto === b.proto && a.port === b.port && (a.from || "") === (b.from || "");
const ruleTo = r => (r.port === "any" ? "Anywhere" : `${r.port}${r.proto === "any" ? "" : "/" + r.proto}`);

function ufw(c, args) {
    if (!c.root) return fail("ERROR: You need to be root to run this script");
    const fw = (c.os.ufw = c.os.ufw || {enabled: false, rules: []});
    const done = () => { if (c.os.units.ufw) c.os.units.ufw.active = fw.enabled; syncServices(c.lab, c.dev); c.lab.changed("server", {dev: c.dev.id, fw: true}); };
    const verb = args[0];
    if (!verb || verb === "help" || verb === "--help") return ["Usage: ufw COMMAND", "", "Commands:", " enable                          enables the firewall", " disable                         disables the firewall", " status [verbose|numbered]       show firewall status", " allow ARGS                      add allow rule", " deny ARGS                       add deny rule", " delete RULE|NUM                 delete RULE", " reset                           reset firewall"];
    if (verb === "status") {
        if (!fw.enabled) return ["Status: inactive"];
        const numbered = args[1] === "numbered";
        const out = ["Status: active"];
        if (args[1] === "verbose") out.push("Logging: on (low)", "Default: deny (incoming), allow (outgoing), disabled (routed)", "New profiles: skip");
        if (!fw.rules.length) return out;
        out.push("", `${numbered ? "     " : ""}To                         Action      From`, `${numbered ? "     " : ""}--                         ------      ----`);
        fw.rules.forEach((r, i) => out.push(`${numbered ? `[${String(i + 1).padStart(2)}] ` : ""}${ruleTo(r).padEnd(26)} ${(r.action.toUpperCase() + (numbered ? " IN" : "")).padEnd(11)} ${r.from || "Anywhere"}`));
        return [...out, ""];
    }
    if (verb === "enable") {
        const go = () => { fw.enabled = true; if (c.os.units.ufw) c.os.units.ufw.enabled = true; c.os.files["/etc/ufw/ufw.conf"] = "# /etc/ufw/ufw.conf\nENABLED=yes\nLOGLEVEL=low\n"; syslog(c.lab, c.dev, "ufw", "firewall enabled (default: deny incoming)"); done(); return {out: ["Firewall is active and enabled on system startup"], code: 0}; };
        if (!c.sess.remote || args.includes("--force") || args.includes("-f")) return go();
        return {out: [], code: 0, ask: {prompt: "Command may disrupt existing ssh connections. Proceed with operation (y|n)? ", then: a => (/^y/i.test(a.trim()) ? go() : {out: ["Aborted"], code: 1})}};
    }
    if (verb === "disable") { fw.enabled = false; if (c.os.units.ufw) c.os.units.ufw.enabled = false; c.os.files["/etc/ufw/ufw.conf"] = "# /etc/ufw/ufw.conf\nENABLED=no\nLOGLEVEL=low\n"; done(); return ["Firewall stopped and disabled on system startup"]; }
    if (verb === "reload") { done(); return [fw.enabled ? "Firewall reloaded" : "Firewall not enabled (skipping reload)"]; }
    if (verb === "reset") { fw.enabled = false; fw.rules = []; done(); return ["Resetting all rules to installed defaults.", "Backing up 'user.rules' to '/etc/ufw/user.rules.20261204_090000'"]; }
    if (verb === "default") return [`Default ${args[2] || "incoming"} policy changed to '${args[1] || "deny"}'`, "(be sure to update your rules accordingly)"];
    if (verb === "logging") return ["Logging enabled"];
    if (verb === "delete") {
        if (/^\d+$/.test(args[1] || "")) {
            const i = +args[1] - 1;
            if (!fw.rules[i]) return fail("ERROR: Could not find rule '" + args[1] + "'");
            fw.rules.splice(i, 1); done();
            return ["Rule deleted"];
        }
        const action = args[1] === "limit" || args[1] === "reject" ? (args[1] === "limit" ? "allow" : "deny") : args[1];
        const spec = parseSpec(args.slice(2));
        if (spec.error) return fail(spec.error);
        let n = 0;
        for (const s of spec) { const before = fw.rules.length; fw.rules = fw.rules.filter(r => !same(r, {action, ...s})); n += before - fw.rules.length; }
        done();
        return n ? ["Rule deleted"] : ["Could not delete non-existent rule"];
    }
    if (["allow", "deny", "reject", "limit"].includes(verb)) {
        const action = verb === "allow" || verb === "limit" ? "allow" : "deny";
        const spec = parseSpec(args.slice(1));
        if (spec.error) return fail(spec.error);
        let added = 0;
        for (const s of spec) { const rule = {action, proto: s.proto, port: s.port}; if (s.from) rule.from = s.from; if (!fw.rules.some(r => same(r, rule))) { fw.rules.push(rule); added++; } }
        done();
        return [added ? (fw.enabled ? "Rule added" : "Rules updated") : "Skipping adding existing rule"];
    }
    return fail("ERROR: Invalid syntax", 2);
}

function nginx(c, args) {
    if (args.includes("-v") || args.includes("-V")) return ["nginx version: nginx/1.24.0"];
    if (!c.root) return fail(['nginx: [alert] could not open error log file: open() "/var/log/nginx/error.log" failed (13: Permission denied)', 'nginx: [emerg] open() "/run/nginx.pid" failed (13: Permission denied)']);
    const conf = C.nginxConf(c.os.files);
    if (args.includes("-t") || args.includes("-T")) return conf.error ? fail([conf.error, "nginx: configuration file /etc/nginx/nginx.conf test failed"]) : ["nginx: the configuration file /etc/nginx/nginx.conf syntax is ok", "nginx: configuration file /etc/nginx/nginx.conf test is successful"];
    if (args[0] === "-s") {
        if (!c.os.units.nginx?.active) return fail('nginx: [error] open() "/run/nginx.pid" failed (2: No such file or directory)');
        if (conf.error) return fail(conf.error);
        if (args[1] === "reload") { journal(c.lab, c.dev, "nginx", "signal process started: reload"); UNITS.nginx.onStart(c.lab, c.dev); syncServices(c.lab, c.dev); return []; }
        if (args[1] === "stop" || args[1] === "quit") { c.os.units.nginx.active = false; syncServices(c.lab, c.dev); return []; }
    }
    return fail("usage: nginx [-t] [-v] [-s reload|stop]");
}

function mysql(c, args) {
    if (args.includes("--version") || args.includes("-V")) return ["mysql  Ver 15.1 Distrib 10.11.8-MariaDB, for debian-linux-gnu (x86_64)"];
    if (!c.os.units.mariadb?.active) return fail("ERROR 2002 (HY000): Can't connect to local server through socket '/run/mysqld/mysqld.sock' (2)");
    if (!c.root) return fail(`ERROR 1698 (28000): Access denied for user '${c.user}'@'localhost'`);
    const ei = args.indexOf("-e");
    if (ei < 0) return ["Welcome to the MariaDB monitor.  Commands end with ; or \\g.", "Server version: 10.11.8-MariaDB", "", "(Laboratoriyada interaktiv rejim yoxdur — sorğunu belə verin: mysql -e \"SHOW DATABASES;\")"];
    const dbs = (c.os.dbs = c.os.dbs || []);
    const out = [];
    for (const q of (args[ei + 1] || "").split(";").map(x => x.trim()).filter(Boolean)) {
        let m;
        if (/^show\s+databases$/i.test(q)) { const all = ["information_schema", "mysql", "performance_schema", "sys", ...dbs]; const w = Math.max(18, ...all.map(x => x.length)); out.push(`+${"-".repeat(w + 2)}+`, `| ${"Database".padEnd(w)} |`, `+${"-".repeat(w + 2)}+`, ...all.map(d => `| ${d.padEnd(w)} |`), `+${"-".repeat(w + 2)}+`); }
        else if ((m = /^create\s+database\s+(?:if\s+not\s+exists\s+)?`?(\w+)`?$/i.exec(q))) { if (dbs.includes(m[1])) return fail(`ERROR 1007 (HY000) at line 1: Can't create database '${m[1]}'; database exists`); dbs.push(m[1]); }
        else if ((m = /^drop\s+database\s+`?(\w+)`?$/i.exec(q))) c.os.dbs = dbs.filter(d => d !== m[1]);
        else if (/^select\s+version\(\)$/i.test(q)) out.push("+-----------------+", "| version()       |", "+-----------------+", "| 10.11.8-MariaDB |", "+-----------------+");
        else if (/^(create\s+user|grant|flush\s+privileges|alter\s+user|use\s)/i.test(q)) continue;
        else return fail(`ERROR 1064 (42000) at line 1: You have an error in your SQL syntax near '${q.slice(0, 30)}'`);
    }
    c.lab.changed("server", {dev: c.dev.id});
    return out;
}

export const FW_CMDS = {
    ufw, nginx, mysql, mariadb: mysql,
    apache2ctl(c, args) {
        const conf = C.apacheConf(c.os.files);
        if (args.includes("configtest") || args.includes("-t")) return conf.error ? fail([conf.error, "Action 'configtest' failed.", "The Apache error log may have more information."]) : ["Syntax OK"];
        if (args.includes("-v")) return ["Server version: Apache/2.4.58"];
        return fail("Usage: apache2ctl configtest|-t|-v   (xidməti idarə etmək üçün: systemctl restart apache2)");
    },
    apachectl: (c, args) => FW_CMDS.apache2ctl(c, args),
    sshd(c, args) {
        if (!c.root) return fail("sshd: no hostkeys available -- exiting.");
        if (!args.includes("-t") && !args.includes("-T")) return fail("usage: sshd -t   (konfiqurasiyanı yoxlayır; xidmət: systemctl restart ssh)");
        const conf = C.sshdConf(c.os.files);
        if (conf.error) return fail([conf.error, ...(conf.extra || [])], 255);
        return args.includes("-T") ? [`port ${conf.port}`, `permitrootlogin ${conf.rootLogin}`, `passwordauthentication ${conf.passAuth ? "yes" : "no"}`] : [];
    },
    dhcpd(c, args) {
        const head = ["Internet Systems Consortium DHCP Server 4.4.3-P1", "Copyright 2004-2022 Internet Systems Consortium.", "All rights reserved."];
        if (!args.includes("-t")) return fail([...head, "usage: dhcpd -t   (konfiqurasiyanı yoxlayır; xidmət: systemctl restart isc-dhcp-server)"]);
        const conf = C.dhcpdConf(c.os.files);
        return conf.error ? fail([...head, conf.error, ...(conf.extra || []), "Configuration file errors encountered -- exiting"]) : [...head, "Config file: /etc/dhcp/dhcpd.conf"];
    },
    "named-checkconf"(c) {
        const conf = C.bindConf(c.os.files);
        return conf.error ? fail(conf.error) : conf.problems.filter(p => /failed|not loaded/.test(p)).length ? fail(conf.problems.filter(p => /failed|not loaded/.test(p))) : [];
    },
    "named-checkzone"(c, args) {
        if (args.length < 2) return fail("usage: named-checkzone zonename filename");
        const path = c.path(args[1]);
        if (!c.fs.isFile(path)) return fail([`zone ${args[0]}/IN: loading from master file ${args[1]} failed: file not found`, `zone ${args[0]}/IN: not loaded due to errors.`]);
        const probe = C.bindConf({"/etc/bind/named.conf.local": `zone "${args[0]}" { type master; file "${path}"; };`, [path]: c.fs.read(path)});
        const bad = probe.problems.filter(p => !/loaded serial/.test(p));
        return bad.length ? fail([...bad, `zone ${args[0]}/IN: not loaded due to errors.`]) : [`zone ${args[0]}/IN: loaded serial 1`, "OK"];
    },
    rndc(c, args) {
        if (!c.root) return fail("rndc: error: open: /etc/bind/rndc.key: permission denied");
        if (!c.os.units.named?.active) return fail("rndc: connect failed: 127.0.0.1#953: connection refused");
        if (args[0] === "reload" || args[0] === "reconfig") { const r = restartUnit(c.lab, c.dev, "named"); return r.ok ? ["server reload successful"] : fail(r.lines); }
        if (args[0] === "status") return ["version: BIND 9.18.28", `number of zones: ${Object.keys(c.dev.cfg.dnsZone || {}).length}`, "server is up and running"];
        return fail("Usage: rndc reload|status");
    },
    testparm(c) {
        const conf = C.sambaConf(c.os.files);
        if (conf.error) return fail(conf.error);
        const missing = conf.shares.filter(s => s.path && !c.fs.isDir(s.path));
        return ["Load smb config files from /etc/samba/smb.conf", "Loaded services file OK.", ...missing.map(s => `WARNING: The share [${s.name}] path '${s.path}' does not exist.`), "", "Server role: ROLE_STANDALONE", ...conf.shares.map(s => `[${s.name}]\tpath = ${s.path}`)];
    },
    smbstatus: c => (c.os.units.smbd?.active ? ["Samba version 4.19.5", "PID     Username     Group        Machine", "----------------------------------------"] : fail("smbstatus: smbd is not running")),
    exportfs(c) {
        if (!c.root) return fail("exportfs: could not open /var/lib/nfs/.etab.lock for locking: errno 13 (Permission denied)");
        const out = [];
        for (const row of (c.os.files["/etc/exports"] || "").split("\n")) {
            const line = row.replace(/#.*$/, "").trim();
            if (!line) continue;
            const m = /^(\S+)\s+(\S+\(.*\))$/.exec(line);
            if (!m) { out.push(`exportfs: /etc/exports:${line}: syntax error: bad option list`); continue; }
            out.push(c.fs.isDir(m[1]) ? `exporting ${m[2].replace(/\(.*$/, "")}:${m[1]}` : `exportfs: Failed to stat ${m[1]}: No such file or directory`);
        }
        return out;
    },
    chronyc: c => (c.os.units.chrony?.active ? ["Reference ID    : C6336435 (ntp.example.az)", "Stratum         : 3", `Leap status     : ${c.os.ntpSynced ? "Normal" : "Not synchronised"}`] : fail("506 Cannot talk to daemon")),
    "fail2ban-client": c => (c.os.units.fail2ban?.active ? ["Status", "|- Number of jail:\t1", "`- Jail list:\tsshd"] : fail("ERROR  Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?")),
};
