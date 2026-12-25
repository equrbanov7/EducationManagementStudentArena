// SERVER — Linux qabığı: sistem məlumatı və resurslar (df, lsblk, free, uptime, top/htop, ps, kill, uname, lscpu,
// lsb_release, dmesg, mount/umount, chroot, lvextend/resize2fs/vgs/lvs, whoami, nproc, env).
import {parseArgs} from "./cmd_files.js";
import {UNITS, memUsedGB, stopUnit, journal, syncServices} from "./services.js";
import {recalc} from "./fs.js";
import {DISTRO} from "./osdata.js";
import {logicalCpus, cpuName, mediaOf, ISOS} from "./hw.js";
import {nowMs, fmtDate, human} from "./util.js";

const fail = (msg, code = 1) => ({out: [].concat(msg), code});
const gi = v => (v >= 1 ? `${v >= 10 ? Math.round(v) : v.toFixed(1)}Gi` : `${Math.round(v * 1024)}Mi`);

export function procList(c) {
    const os = c.os, ram = c.dev.hw.ramGB;
    const rows = [{pid: 1, user: "root", cpu: 0.0, memGB: 0.012, cmd: "/sbin/init"}, {pid: 2, user: "root", cpu: 0, memGB: 0, cmd: "[kthreadd]"}, {pid: 412, user: "root", cpu: 0, memGB: 0.02, cmd: "/usr/lib/systemd/systemd-journald"}];
    for (const [name, u] of Object.entries(os.units || {})) if (u.active && UNITS[name] && !UNITS[name].oneshot) rows.push({pid: u.pid, user: name === "nginx" || name === "apache2" ? "www-data" : name === "mariadb" ? "mysql" : "root", cpu: 0.1, memGB: UNITS[name].mem || 0.004, cmd: `/usr/sbin/${UNITS[name].prog}`, unit: name});
    for (const h of os.hogs || []) rows.push({pid: h.pid, user: h.user || "root", cpu: h.cpu ?? 3.2, memGB: h.memGB, cmd: h.cmd || h.name, hog: h});
    rows.push({pid: 1840, user: c.user, cpu: 0, memGB: 0.005, cmd: "-bash"});
    for (const r of rows) r.mem = (r.memGB / ram) * 100;
    return rows;
}

function killProc(c, r, sig) {
    if (r.pid === 1) return "Operation not permitted";
    if (!c.root && r.user !== c.user) return "Operation not permitted";
    if (r.hog) { c.os.hogs = c.os.hogs.filter(h => h !== r.hog); return null; }
    if (r.unit) {
        journal(c.lab, c.dev, r.unit, `${r.unit}.service: Main process exited, code=killed, status=${sig}/${sig === 9 ? "KILL" : "TERM"}`);
        stopUnit(c.lab, c.dev, r.unit);
        return null;
    }
    return null;
}

function disks(c) {
    // massivlər → sda, sdb …; OS olan massivin bölmələri os.mounts-dan
    const os = c.os, out = [];
    c.dev.hw.raid.arrays.filter(a => a.state !== "failed").forEach((a, i) => {
        const name = `sd${String.fromCharCode(97 + i)}`;
        const parts = os.installed?.vol === a.id ? (os.mounts || []) : [];
        out.push({name, sizeGB: a.sizeGB, parts});
    });
    return out;
}

function lsblk(c) {
    const out = ["NAME          MAJ:MIN RM   SIZE RO TYPE MOUNTPOINTS"];
    const live = !!c.os.live && !c.sess.chroot;
    const mp = m => (live ? (c.os.live.mounted && m.mount === "/" ? "/mnt" : "") : m.mount);
    disks(c).forEach((d, di) => {
        out.push(`${d.name.padEnd(13)}   8:${di * 16}    0 ${human(d.sizeGB).padStart(6)}  0 disk`);
        const phys = [];
        for (const m of d.parts) {
            if (m.lvm) { let p = phys.find(x => x.lvmPv); if (!p) { p = {lvmPv: true, dev: "/dev/sda3", sizeGB: m.sizeGB + (c.os.vgFree || 0), kids: []}; phys.push(p); } p.kids.push(m); } else phys.push(m);
        }
        phys.forEach((m, i) => {
            const last = i === phys.length - 1;
            out.push(`${(last ? "└─" : "├─") + m.dev.replace("/dev/", "")}`.padEnd(13) + `   8:${di * 16 + i + 1}    0 ${human(m.sizeGB).padStart(6)}  0 part ${m.lvmPv ? "" : mp(m)}`);
            for (const k of m.kids || []) out.push(`${last ? "  " : "│ "}└─vg0-root`.padEnd(13) + ` 252:0    0 ${human(k.sizeGB).padStart(6)}  0 lvm  ${mp(k)}`);
        });
    });
    const iso = mediaOf(c.dev);
    if (iso) out.push(`sr0            11:0    1 ${human((ISOS[iso]?.sizeMB || 700) / 1024).padStart(6)}  0 rom`);
    return out;
}

function df(c, args) {
    const {flags, pos} = parseArgs(args);
    recalc(c.os);
    const h = flags.has("h");
    const fmt = g => (h ? human(g) : String(Math.round(g * 1048576)));
    const rows = [{dev: "tmpfs", sizeGB: c.dev.hw.ramGB / 10, usedGB: 0.0012, mount: "/run"}, ...(c.os.mounts || []).filter(m => m.fs !== "swap").sort((a, b) => a.mount.localeCompare(b.mount))];
    const want = pos[0] ? c.path(pos[0]) : null;
    const pick = want ? [rows.slice(1).filter(m => want === m.mount || want.startsWith(m.mount === "/" ? "/" : m.mount + "/")).sort((a, b) => b.mount.length - a.mount.length)[0]].filter(Boolean) : rows;
    return [`Filesystem              ${h ? " Size  Used Avail" : "1K-blocks      Used Available"} Use% Mounted on`,
        ...pick.map(m => `${m.dev.padEnd(23)} ${fmt(m.sizeGB).padStart(h ? 5 : 9)} ${fmt(m.usedGB).padStart(h ? 5 : 9)} ${fmt(Math.max(0, m.sizeGB - m.usedGB)).padStart(h ? 5 : 9)} ${String(Math.min(100, Math.ceil((m.usedGB / m.sizeGB) * 100))).padStart(3)}% ${m.mount}`)];
}

function free(c, args) {
    const total = c.dev.hw.ramGB * 0.97, used = memUsedGB(c.dev), cache = Math.min(0.5, total - used);
    const swap = (c.os.mounts || []).find(m => m.fs === "swap")?.sizeGB || 4;
    const swapUsed = used > total * 0.95 ? Math.min(swap, swap * 0.9) : 0;
    const f = args.some(a => /h/.test(a) && a.startsWith("-")) ? gi : v => String(Math.round(v * (args.includes("-m") ? 1024 : 1048576)));
    const row = (label, cols) => label.padEnd(8) + cols.map(x => String(x).padStart(12)).join("");
    return [row("", ["total", "used", "free", "shared", "buff/cache", "available"]), row("Mem:", [f(total), f(used), f(Math.max(0, total - used - cache)), f(0.001), f(cache), f(Math.max(0, total - used))]), row("Swap:", [f(swap), f(swapUsed), f(swap - swapUsed)])];
}

function upLine(c) {
    const up = c.lab.world.clock - (c.os.upSince || 0);
    const hogCpu = (c.os.hogs || []).reduce((s, h) => s + (h.cpu ?? 3) / 100, 0);
    const load = (0.08 + hogCpu).toFixed(2);
    return ` ${fmtDate(nowMs(c.lab, c.dev), "time")} up ${up < 3600 ? `${Math.floor(up / 60)} min` : `${Math.floor(up / 3600)}:${String(Math.floor((up % 3600) / 60)).padStart(2, "0")}`},  1 user,  load average: ${load}, ${(load * 0.8).toFixed(2)}, ${(load * 0.5).toFixed(2)}`;
}

function top(c) {
    const rows = procList(c).sort((a, b) => b.mem - a.mem || b.cpu - a.cpu);
    const total = c.dev.hw.ramGB * 1024 * 0.97, used = memUsedGB(c.dev) * 1024;
    return [`top -${upLine(c)}`, `Tasks: ${rows.length + 96} total,   1 running, ${rows.length + 95} sleeping,   0 stopped,   0 zombie`,
        `%Cpu(s): ${rows.reduce((s, r) => s + r.cpu, 0).toFixed(1)} us,  0.3 sy,  0.0 ni, ${Math.max(0, 99.7 - rows.reduce((s, r) => s + r.cpu, 0)).toFixed(1)} id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st`,
        {text: `MiB Mem : ${total.toFixed(1).padStart(9)} total, ${Math.max(0, total - used - 400).toFixed(1).padStart(9)} free, ${used.toFixed(1).padStart(9)} used,     400.0 buff/cache`, cls: used / total > 0.9 ? "err" : ""},
        "", "    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND",
        ...rows.slice(0, 12).map(r => `${String(r.pid).padStart(7)} ${r.user.padEnd(9)} 20   0 ${String(Math.round(r.memGB * 1400000)).padStart(7)} ${String(Math.round(r.memGB * 1048576)).padStart(6)}   4096 S ${r.cpu.toFixed(1).padStart(5)} ${r.mem.toFixed(1).padStart(5)}   0:0${r.pid % 9}.${r.pid % 60} ${r.cmd.split("/").pop()}`)];
}

export const INFO_CMDS = {
    df, lsblk, free, top, htop: top,
    uptime: c => [upLine(c)],
    ps(c, args) {
        const all = args.some(a => /a|e|x/.test(a));
        const rows = procList(c).filter(r => all || r.user === c.user).sort((a, b) => a.pid - b.pid);
        if (args.some(a => /u|f/.test(a))) return ["USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND", ...rows.map(r => `${r.user.padEnd(10)} ${String(r.pid).padStart(5)} ${r.cpu.toFixed(1).padStart(4)} ${r.mem.toFixed(1).padStart(4)} ${String(Math.round(r.memGB * 1400000)).padStart(6)} ${String(Math.round(r.memGB * 1048576)).padStart(5)} ?        Ss   09:00   0:00 ${r.cmd}`)];
        return ["    PID TTY          TIME CMD", ...rows.map(r => `${String(r.pid).padStart(7)} ${r.pid === 1840 ? "tty1 " : "?    "}    00:00:00 ${r.cmd.split("/").pop()}`)];
    },
    kill(c, args) {
        const sig = args.some(a => a === "-9" || a === "-KILL" || a === "-SIGKILL") ? 9 : 15;
        const pids = args.filter(a => /^\d+$/.test(a)).map(Number);
        if (!pids.length) return fail("kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ...");
        const out = [];
        for (const pid of pids) {
            const r = procList(c).find(x => x.pid === pid);
            const err = r ? killProc(c, r, sig) : "No such process";
            if (err) out.push(`bash: kill: (${pid}) - ${err}`);
        }
        syncServices(c.lab, c.dev);
        c.lab.changed("server", {dev: c.dev.id});
        return {out, code: out.length ? 1 : 0};
    },
    pkill: (c, args) => INFO_CMDS.killall(c, args),
    killall(c, args) {
        const name = args.find(a => !a.startsWith("-"));
        const hits = procList(c).filter(r => name && r.cmd.split("/").pop().replace(/^-/, "").startsWith(name) && r.pid !== 1840);
        if (!hits.length) return fail(`${name || ""}: no process found`);
        const errs = hits.map(r => killProc(c, r, args.includes("-9") ? 9 : 15)).filter(Boolean);
        syncServices(c.lab, c.dev);
        c.lab.changed("server", {dev: c.dev.id});
        return errs.length ? fail(`${name}: ${errs[0]}`) : [];
    },
    uname(c, args) {
        if (args.includes("-a")) return [`Linux ${c.hostname()} ${DISTRO.kernel} #45 SMP PREEMPT_DYNAMIC x86_64 x86_64 x86_64 GNU/Linux`];
        if (args.includes("-r")) return [DISTRO.kernel];
        if (args.includes("-n")) return [c.hostname()];
        return ["Linux"];
    },
    lscpu: c => ["Architecture:             x86_64", `CPU(s):                   ${logicalCpus(c.dev)}`, `Model name:               ${cpuName(c.dev)}`, `Thread(s) per core:       ${c.dev.hw.bios.ht && !c.dev.hw.virtual ? 2 : 1}`, `Core(s) per socket:       ${c.dev.hw.cpu.cores}`, `Socket(s):                ${c.dev.hw.cpu.sockets}`, `Virtualization:           ${c.dev.hw.virtual ? "full (hypervisor vendor: vHost)" : c.dev.hw.bios.vt ? "VT (hardware-assisted)" : "(disabled in BIOS)"}`],
    nproc: c => [String(logicalCpus(c.dev))],
    lsb_release: c => (c.os.live && !c.sess.chroot ? ["Distributor ID:\tRescueLive", "Release:\t24"] : ["Distributor ID:\tLinuxServer", `Description:\t${DISTRO.pretty}`, "Release:\t24.04", `Codename:\t${DISTRO.codename}`]),
    dmesg(c) {
        if (!c.root) return fail("dmesg: read kernel buffer failed: Operation not permitted");
        return [`[    0.000000] Linux version ${DISTRO.kernel}`, `[    0.004211] DMI: ${c.dev.hw.virtual ? "vHost Virtual Platform" : "Nimbus Systems"}`, `[    0.310045] smpboot: Allowing ${logicalCpus(c.dev)} CPUs`, `[    0.512300] Memory: ${c.dev.hw.ramGB * 1024 * 1024}K available`,
            "[    1.102344] scsi host0: StorCore RAID", ...c.dev.hw.raid.arrays.map((a, i) => `[    1.5301${i}2] sd 0:2:${i}:0: [sd${String.fromCharCode(97 + i)}] ${Math.round(a.sizeGB * 1953125)} 512-byte logical blocks: (${a.sizeGB} GB)${a.state !== "optimal" ? ` — array state: ${a.state.toUpperCase()}` : ""}`),
            ...(c.os.hogs || []).length && memUsedGB(c.dev) > c.dev.hw.ramGB * 0.95 ? [`[ 3310.441200] Out of memory: Killed process 2291 (worker) total-vm:812344kB`, "[ 3310.441811] oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null)"] : []];
    },
    mount(c, args) {
        const pos = args.filter(a => !a.startsWith("-"));
        const live = c.os.live && !c.sess.chroot;
        if (!pos.length) return live ? ["overlay on / type overlay (rw)", ...(c.os.live.mounted ? [`${c.os.mounts.find(m => m.mount === "/")?.dev} on /mnt type ext4 (rw,relatime)`] : [])] : (c.os.mounts || []).filter(m => m.fs !== "swap").map(m => `${m.dev} on ${m.mount} type ${m.fs} (rw,relatime)`);
        if (!c.root) return fail("mount: only root can do that");
        if (!live) return fail(`mount: ${pos[1] || pos[0]}: ${pos[0]} already mounted or mount point busy.`, 32);
        const part = (c.os.mounts || []).find(m => m.dev === pos[0] || (m.lvm && pos[0] === "/dev/vg0/root"));
        if (!part) return fail(`mount: ${pos[1] || "/mnt"}: special device ${pos[0]} does not exist.`, 32);
        if (c.path(pos[1] || "") !== "/mnt") return fail(`mount: ${pos[1] || ""}: mount point does not exist (use /mnt).`, 32);
        if (part.fs === "swap") return fail(`mount: /mnt: unknown filesystem type 'swap'.`, 32);
        c.os.live.mounted = part.mount === "/";
        c.os.live.other = part.mount === "/" ? null : part.dev;
        return [];
    },
    umount(c, args) {
        if (!c.root) return fail("umount: only root can do that");
        if (c.os.live && !c.sess.chroot && c.path(args[0] || "") === "/mnt" && (c.os.live.mounted || c.os.live.other)) { c.os.live.mounted = false; c.os.live.other = null; return []; }
        return fail(`umount: ${args[0] || ""}: not mounted.`, 32);
    },
    chroot(c, args) {
        if (!c.root) return fail("chroot: cannot change root directory: Operation not permitted");
        if (!c.os.live) return fail("chroot: yalnız rescue mühitində dəstəklənir");
        if (c.path(args[0] || "") !== "/mnt" || !c.os.live.mounted) return fail(`chroot: failed to run command '/bin/bash': No such file or directory`, 127);
        c.sess.chroot = true; c.sess.cwd = "/";
        return [];
    },
    vgs: c => (c.os.mounts?.some(m => m.lvm) ? ["  VG  #PV #LV #SN Attr   VSize    VFree", `  vg0   1   1   0 wz--n- ${human((c.os.mounts.find(m => m.lvm).sizeGB) + (c.os.vgFree || 0)).padStart(7)} ${human(c.os.vgFree || 0).padStart(7)}`] : []),
    lvs: c => (c.os.mounts?.some(m => m.lvm) ? ["  LV   VG  Attr       LSize", `  root vg0 -wi-ao---- ${human(c.os.mounts.find(m => m.lvm).sizeGB + (c.os.lvPending || 0))}`] : []),
    lvextend(c, args) {
        if (!c.root) return fail("  WARNING: Running as a non-root user. Functionality may be unavailable.");
        const lv = c.os.mounts?.find(m => m.lvm);
        if (!lv || !args.some(a => /vg0[-/]root/.test(a))) return fail("  Failed to find logical volume. Usage: lvextend -l +100%FREE /dev/vg0/root");
        if (!(c.os.vgFree > 0)) return fail("  New size given (0 extents) not larger than existing size", 5);
        const add = c.os.vgFree;
        c.os.vgFree = 0; c.os.lvPending = (c.os.lvPending || 0) + add;
        const out = [`  Size of logical volume vg0/root changed from ${human(lv.sizeGB)} to ${human(lv.sizeGB + c.os.lvPending)}.`, "  Logical volume vg0/root successfully resized."];
        if (args.includes("-r") || args.includes("--resizefs")) out.push(...INFO_CMDS.resize2fs(c, ["/dev/vg0/root"]));
        return out;
    },
    resize2fs(c, args) {
        if (!c.root) return fail("resize2fs: Permission denied to resize filesystem");
        const lv = c.os.mounts?.find(m => m.lvm);
        if (!lv || !args.some(a => /vg0[-/]root/.test(a))) return fail("resize2fs: Bad magic number in super-block while trying to open device");
        if (!c.os.lvPending) return ["The filesystem is already the right size. Nothing to do!"];
        lv.sizeGB += c.os.lvPending; c.os.lvPending = 0;
        c.lab.changed("server", {dev: c.dev.id});
        return ["resize2fs 1.47.0", `Filesystem at /dev/mapper/vg0-root is mounted on /; on-line resizing required`, `The filesystem on /dev/mapper/vg0-root is now ${Math.round(lv.sizeGB * 262144)} (4k) blocks long.`];
    },
    whoami: c => [c.root && c.user !== "root" ? "root" : c.user],
    env: c => [`USER=${c.user}`, `HOME=${c.home}`, `PWD=${c.cwd}`, "SHELL=/bin/bash", "LANG=en_US.UTF-8", "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"],
    tty: c => [c.sess.remote ? "/dev/pts/0" : "/dev/tty1"],
};
