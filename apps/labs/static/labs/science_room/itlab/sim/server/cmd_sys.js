// SERVER — Linux qabığı: sistem idarəsi (systemctl, service, journalctl, timedatectl, date, hwclock, reboot,
// shutdown, poweroff, su, exit, clear, history, help, man).
import {parseArgs} from "./cmd_files.js";
import {UNITS, unitName, startUnit, stopUnit, restartUnit, syncServices, journal, ntpSync} from "./services.js";
import {halt, startPost} from "./boot.js";
import {nowMs, fmtDate, EPOCH0} from "./util.js";

const fail = (msg, code = 1) => ({out: [].concat(msg), code});
const dur = s => (s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}min ${Math.floor(s % 60)}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}min`);
const stamp = (c, t) => fmtDate(nowMs(c.lab, c.dev) - (c.lab.world.clock - t) * 1000, "log");

function logRows(c, name, u) {
    const prog = UNITS[name]?.prog || name;
    return (u.log || []).map(r => ({t: r.t, text: `${stamp(c, r.t)} ${c.hostname()} ${/^(Start|Stopp|Failed to start|Reload)/.test(r.text) || r.text.startsWith(`${name}.service`) ? "systemd[1]" : `${prog}[${u.pid || 0}]`}: ${r.text}`}));
}

function status(c, raw) {
    const name = unitName(raw), spec = UNITS[name], u = c.os.units[name];
    if (!spec || !u) return fail(`Unit ${String(raw).replace(/\.service$/, "")}.service could not be found.`, 4);
    const since = `${fmtDate(nowMs(c.lab, c.dev) - (c.lab.world.clock - (u.since || 0)) * 1000, "iso")} UTC; ${dur(c.lab.world.clock - (u.since || 0))} ago`;
    const dot = u.active ? "●" : u.failed ? "×" : "○";
    const out = [{text: `${dot} ${name}.service - ${spec.desc}`, cls: u.active ? "ok" : u.failed ? "err" : ""},
        `     Loaded: loaded (/usr/lib/systemd/system/${name}.service; ${u.enabled ? "enabled" : "disabled"}; preset: enabled)`,
        {text: `     Active: ${u.active ? (spec.oneshot ? "active (exited)" : "active (running)") : u.failed ? "failed (Result: exit-code)" : "inactive (dead)"} since ${since}`, cls: u.active ? "ok" : u.failed ? "err" : ""}];
    if (u.active && !spec.oneshot) out.push(`   Main PID: ${u.pid} (${spec.prog})`, "      Tasks: 3 (limit: 38345)", `     Memory: ${Math.max(1, Math.round((spec.mem || 0.004) * 1024))}.0M`, `     CGroup: /system.slice/${name}.service`, `             └─${u.pid} /usr/sbin/${spec.prog}`);
    else if (u.failed) out.push(`    Process: ${(u.pid || 600) + 3} ExecStart=/usr/sbin/${spec.prog} (code=exited, status=1/FAILURE)`);
    out.push("", ...logRows(c, name, u).slice(-8).map(r => r.text));
    return {out, code: u.active ? 0 : 3};
}

function systemctl(c, args) {
    const now = args.includes("--now");
    const pos = args.filter(a => !a.startsWith("-"));
    const verb = pos[0], names = pos.slice(1);
    const os = c.os;
    if (!verb || verb === "list-units") {
        const rows = Object.entries(os.units).filter(([n]) => UNITS[n]).sort();
        return ["  UNIT                           LOAD   ACTIVE   SUB     DESCRIPTION",
            ...rows.filter(([, u]) => u.active || u.failed || args.includes("--all") || args.includes("-a")).map(([n, u]) => `${u.failed ? "●" : " "} ${(n + ".service").padEnd(30)} loaded ${(u.active ? "active" : u.failed ? "failed" : "inactive").padEnd(8)} ${(u.active ? (UNITS[n].oneshot ? "exited" : "running") : u.failed ? "failed" : "dead").padEnd(7)} ${UNITS[n].desc}`),
            "", `${rows.filter(([, u]) => u.active).length} loaded units listed.`];
    }
    if (verb === "list-unit-files") return ["UNIT FILE                      STATE    PRESET", ...Object.entries(os.units).filter(([n]) => UNITS[n]).sort().map(([n, u]) => `${(n + ".service").padEnd(30)} ${(u.enabled ? "enabled" : "disabled").padEnd(8)} enabled`)];
    if (verb === "daemon-reload") return c.root ? [] : fail("Failed to reload daemon: Interactive authentication required.");
    if (verb === "reboot" || verb === "poweroff" || verb === "halt") return power(c, verb === "reboot" ? "reboot" : "poweroff");
    if (verb === "--failed" || args.includes("--failed")) return ["  UNIT LOAD ACTIVE SUB DESCRIPTION", ...Object.entries(os.units).filter(([, u]) => u.failed).map(([n]) => `● ${n}.service loaded failed failed ${UNITS[n]?.desc || ""}`)];
    if (!names.length) return fail(verb === "status" ? ["● " + c.hostname(), "    State: " + (Object.values(os.units).some(u => u.failed) ? "degraded" : "running"), `    Units: ${Object.keys(os.units).length} loaded`, `   Failed: ${Object.values(os.units).filter(u => u.failed).length} units`] : "Too few arguments.", verb === "status" ? 0 : 1);
    const out = [];
    let code = 0;
    for (const raw of names) {
        const name = unitName(raw), spec = UNITS[name], u = os.units[name];
        const short = String(raw).replace(/\.service$/, "");
        if (verb === "status") { const r = status(c, raw); out.push(...r.out); code = code || r.code; continue; }
        if (verb === "is-active") { out.push(u?.active ? "active" : u?.failed ? "failed" : "inactive"); code = u?.active ? 0 : 3; continue; }
        if (verb === "is-enabled") { if (!u) { out.push(`Failed to get unit file state for ${short}.service: No such file or directory`); code = 1; } else { out.push(u.enabled ? "enabled" : "disabled"); code = u.enabled ? 0 : 1; } continue; }
        if (!["start", "stop", "restart", "reload", "enable", "disable", "try-restart", "reload-or-restart", "mask", "unmask"].includes(verb)) return fail(`Unknown command verb '${verb}'.`);
        if (!c.root) { out.push(`Failed to ${verb} ${short}.service: Interactive authentication required.`, `See system logs and 'systemctl status ${short}.service' for details.`); code = 1; continue; }
        if (!spec || !u) { out.push(`Failed to ${verb} ${short}.service: Unit ${short}.service not found.`); code = 5; continue; }
        let res = {ok: true, lines: []};
        if (verb === "start") res = startUnit(c.lab, c.dev, name);
        else if (verb === "stop") res = stopUnit(c.lab, c.dev, name);
        else if (verb === "restart" || verb === "try-restart" || verb === "reload-or-restart") res = restartUnit(c.lab, c.dev, name);
        else if (verb === "reload") {
            if (!u.active) res = {ok: false, lines: [`${name}.service is not active, cannot reload.`]};
            else {
                const bad = spec.check?.(c.lab, c.dev);
                if (bad) { journal(c.lab, c.dev, name, bad.error); journal(c.lab, c.dev, name, `${name}.service: Control process exited, code=exited, status=1/FAILURE`); journal(c.lab, c.dev, name, `Reload failed for ${name}.service - ${spec.desc}.`); res = {ok: false, lines: [`Job for ${name}.service failed.`, `See "systemctl status ${name}.service" and "journalctl -xeu ${name}.service" for details.`]}; }
                else { spec.onStart?.(c.lab, c.dev, t => journal(c.lab, c.dev, name, t)); journal(c.lab, c.dev, name, `Reloaded ${name}.service - ${spec.desc}.`); syncServices(c.lab, c.dev); }
            }
        } else if (verb === "enable") {
            if (!u.enabled) out.push(`Created symlink /etc/systemd/system/multi-user.target.wants/${name}.service → /usr/lib/systemd/system/${name}.service.`);
            u.enabled = true;
            if (now) res = startUnit(c.lab, c.dev, name);
        } else if (verb === "disable") {
            if (u.enabled) out.push(`Removed "/etc/systemd/system/multi-user.target.wants/${name}.service".`);
            u.enabled = false;
            if (now) res = stopUnit(c.lab, c.dev, name);
        }
        if (name === "ufw" && c.os.ufw && (verb === "start" || verb === "stop")) { c.os.ufw.enabled = verb === "start"; u.active = verb === "start"; syncServices(c.lab, c.dev); }
        out.push(...res.lines);
        if (!res.ok) code = 1;
    }
    c.lab.changed("server", {dev: c.dev.id, units: true});
    return {out, code};
}

function journalctl(c, args) {
    const {flags, vals} = parseArgs(args, "unp");
    const os = c.os;
    if (!c.root && !os.users.find(u => u.name === c.user)?.sudo) return fail(["Hint: You are currently not seeing messages from other users and the system.", "      Users in groups 'adm', 'systemd-journal' can see all messages.", "-- No entries --"]);
    let rows = [];
    if (vals.u) {
        const name = unitName(vals.u), u = os.units[name];
        if (!u) return ["-- No entries --"];
        rows = logRows(c, name, u);
    } else {
        for (const [name, u] of Object.entries(os.units)) rows.push(...logRows(c, name, u));
        rows.push(...(os.syslog || []).map(r => ({t: r.t, text: `${stamp(c, r.t)} ${c.hostname()} ${r.tag}: ${r.text}`})));
        rows.sort((a, b) => a.t - b.t);
    }
    if (vals.p && /^(err|3|crit|2)$/.test(vals.p)) rows = rows.filter(r => /fail|error|emerg|cannot|not configured|exit-code/i.test(r.text));
    const n = vals.n ? parseInt(vals.n, 10) : flags.has("e") ? 30 : 60;
    const out = rows.slice(-Math.max(1, n || 10)).map(r => ({text: r.text, cls: /fail|error|emerg|cannot allocate|not configured|No space/i.test(r.text) ? "err" : ""}));
    return out.length ? out : ["-- No entries --"];
}

function power(c, kind) {
    if (!c.root && c.sess.remote) return fail(["Failed to set wall message, ignoring: Interactive authentication required.", `Failed to ${kind === "reboot" ? "reboot" : "power off"} system via logind: Interactive authentication required.`]);
    c.lab.log(`${c.dev.name}: ${kind === "reboot" ? "yenidən yüklənir (reboot)" : "söndürülür (shutdown)"}`, {dev: c.dev.id});
    halt(c.lab, c.dev);
    if (kind === "reboot") startPost(c.lab, c.dev);
    else c.dev.power.on = false;
    c.lab.changed("server", {dev: c.dev.id});
    return {out: [`Broadcast message from ${c.user}@${c.hostname()} on tty1:`, "", kind === "reboot" ? "The system will reboot now!" : "The system will power off now!"], code: 0, logout: true};
}

function timedatectl(c, args) {
    const verb = args[0] || "status";
    const ms = nowMs(c.lab, c.dev);
    const ntp = !!c.os.units["systemd-timesyncd"]?.active || !!c.os.units.chrony?.active;
    if (verb === "status" || verb === "show") {
        return [`               Local time: ${fmtDate(ms + 4 * 3600000, "full").replace(" UTC ", " +04 ")}`, `           Universal time: ${fmtDate(ms, "full")}`,
            `                 RTC time: ${fmtDate(EPOCH0 + c.lab.world.clock * 1000 + (c.dev.hw.bios.rtcOffset || 0) * 1000, "full").replace(" UTC", "")}`, "                Time zone: Asia/Baku (+04, +0400)",
            `System clock synchronized: ${c.os.ntpSynced ? "yes" : "no"}`, `              NTP service: ${ntp ? "active" : "inactive"}`, "          RTC in local TZ: no"];
    }
    if (!c.root) return fail(`Failed to ${verb.replace("set-", "set ")}: Interactive authentication required.`);
    if (verb === "set-ntp") {
        const on = /^(true|1|yes|on)$/.test(args[1] || "");
        const u = c.os.units["systemd-timesyncd"];
        if (!u) return fail("Failed to set ntp: NTP not supported");
        if (on) { u.enabled = true; stopUnit(c.lab, c.dev, "systemd-timesyncd"); startUnit(c.lab, c.dev, "systemd-timesyncd"); } else { u.enabled = false; stopUnit(c.lab, c.dev, "systemd-timesyncd"); }
        c.lab.changed("server", {dev: c.dev.id});
        return [];
    }
    if (verb === "set-time") {
        if (ntp) return fail("Failed to set time: Automatic time synchronization is enabled");
        const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(args.slice(1).join(" "));
        if (!m) return fail(`Failed to parse time specification '${args.slice(1).join(" ")}': Invalid argument`);
        const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
        c.dev.hw.bios.rtcOffset = Math.round((want - EPOCH0) / 1000 - c.lab.world.clock);
        c.os.clockAdj = 0;
        c.lab.changed("server", {dev: c.dev.id});
        return [];
    }
    if (verb === "set-timezone") return [];
    return fail(`Unknown command verb '${verb}'.`);
}

const HELP = ["Əsas əmrlər (Linux Server 24 LTS):", "  Fayllar:   ls cd pwd cat less head tail grep find du echo touch mkdir rm cp mv nano sed tee",
    "  Köçürmə:   rsync -av <mənbə>/ istifadəçi@host:<yol>/ | scp -r | ssh-copy-id istifadəçi@host | diff -r <qovluq1> <qovluq2>",
    "  Şəbəkə:    ip a | ip r | ip link set <if> up|down | ping | traceroute | ss -tlnp | curl | dig | nslookup | nc -zv | ssh",
    "             netplan apply  (/etc/netplan/*.yaml — qalıcı konfiqurasiya)   hostnamectl set-hostname <ad>",
    "  Paketlər:  apt update | apt install <paket> | apt remove <paket> | apt list --installed | dpkg -l",
    "  Xidmətlər: systemctl start|stop|restart|enable|disable|status <ad> | journalctl -u <ad> | nginx -t",
    "  Firewall:  ufw status | ufw allow 22/tcp | ufw enable",
    "  İstifadəçi: adduser | useradd -m | passwd | usermod -aG sudo <ad> | id | who | su -",
    "  Sistem:    df -h | lsblk | free -h | uptime | top | ps aux | kill | timedatectl | reboot | shutdown -h now",
    "  Root tələb edən əmrlərin əvvəlinə «sudo» yazın. Tab — tamamlama."];

export const SYS_CMDS = {
    systemctl, journalctl, timedatectl,
    service(c, args) {
        if (args[0] === "--status-all") return Object.entries(c.os.units).sort().map(([n, u]) => ` [ ${u.active ? "+" : "-"} ]  ${n}`);
        if (args.length < 2) return fail("Usage: service < option > | --status-all | [ service_name [ command | --full-restart ] ]");
        return systemctl(c, [args[1], args[0]]);
    },
    date(c, args) {
        if (args[0] === "-s" || args[0] === "--set") {
            if (!c.root) return fail("date: cannot set date: Operation not permitted");
            const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(args.slice(1).join(" "));
            if (!m) return fail(`date: invalid date '${args.slice(1).join(" ")}'`);
            const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
            c.os.clockAdj = Math.round((want - EPOCH0) / 1000 - c.lab.world.clock - (c.dev.hw.bios.rtcOffset || 0));   // RTC dəyişmir → reboot-da itir
            c.lab.changed("server", {dev: c.dev.id});
        }
        if (args[0] === "+%s") return [String(Math.floor(nowMs(c.lab, c.dev) / 1000))];
        if (args[0] === "+%F") return [fmtDate(nowMs(c.lab, c.dev), "iso").slice(0, 10)];
        return [fmtDate(nowMs(c.lab, c.dev), "full")];
    },
    hwclock(c, args) {
        if (!c.root) return fail("hwclock: Cannot access the Hardware Clock via any known method.");
        if (args.includes("-w") || args.includes("--systohc")) { c.dev.hw.bios.rtcOffset = (c.dev.hw.bios.rtcOffset || 0) + (c.os.clockAdj || 0); c.os.clockAdj = 0; return []; }
        if (args.includes("-s") || args.includes("--hctosys")) { c.os.clockAdj = 0; return []; }
        return [fmtDate(EPOCH0 + c.lab.world.clock * 1000 + (c.dev.hw.bios.rtcOffset || 0) * 1000, "iso") + ".000000+00:00"];
    },
    ntpdate: c => (c.root ? (ntpSync(c.lab, c.dev) ? ["adjust time server offset 0.000412 sec"] : fail("ntpdate: no server suitable for synchronization found")) : fail("ntpdate: must be root")),
    reboot: c => power(c, "reboot"),
    poweroff: c => power(c, "poweroff"),
    halt: c => power(c, "poweroff"),
    shutdown(c, args) {
        if (args.includes("-c")) return [];
        return power(c, args.includes("-r") ? "reboot" : "poweroff");
    },
    exit(c) {
        if (c.sess.chroot) { c.sess.chroot = false; c.sess.cwd = "/root"; return []; }
        return c.sess.api._logout() ? {out: ["logout"], code: 0, logout: true, clear: !c.sess.remote} : [];
    },
    logout: c => SYS_CMDS.exit(c),
    su(c, args) {
        const name = args.find(a => !a.startsWith("-")) || "root";
        const acct = name === "root" ? {name: "root", pass: null} : c.os.users.find(u => u.name === name);
        if (!acct) return fail(`su: user ${name} does not exist or the user entry does not contain all the required fields`);
        if (c.root) { c.login(name); return []; }
        return {out: [], code: 0, ask: {prompt: "Password: ", secret: true, then: pw => (acct.pass !== null && pw === acct.pass ? (c.login(name), {out: [], code: 0}) : fail("su: Authentication failure"))}};
    },
    clear: () => ({out: [], code: 0, clear: true}),
    reset: () => ({out: [], code: 0, clear: true}),
    history: c => c.sess.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`),
    help: () => HELP,
    man: (c, args) => (args[0] ? [`${args[0].toUpperCase()}(1)`, "", `Bu laboratoriyada «man» səhifələri qısaldılıb. Ümumi yardım üçün: help`, `Əmrin öz yardımı: ${args[0]} --help`] : fail("What manual page do you want?")),
    true: () => [], false: () => ({out: [], code: 1}),
    sleep: () => [],
    export: () => [], alias: () => [], source: () => [], ".": () => [],
};
