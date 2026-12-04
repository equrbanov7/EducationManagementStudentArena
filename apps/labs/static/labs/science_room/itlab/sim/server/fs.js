// SERVER — Linux fayl sistemi modeli: `os.files` {yol: mətn} + `os.dirs` (boş qovluqlar) + «virtual» fayllar
// (/etc/passwd, /var/log/syslog … vəziyyətdən yaradılır) + bölmələrin dolması (`os.big` {yol: GB} — iri fayllar).
import {PACKAGES} from "./osdata.js";
import {nowMs, fmtDate} from "./util.js";
import {logicalCpus, cpuName} from "./hw.js";

const BASE_DIRS = ["/", "/bin", "/boot", "/dev", "/etc", "/home", "/mnt", "/opt", "/proc", "/root", "/run", "/srv", "/tmp", "/usr", "/usr/bin", "/var", "/var/log", "/var/lib", "/var/www"];
const VIRTUAL = ["/etc/passwd", "/etc/group", "/etc/shadow", "/etc/resolv.conf", "/proc/cpuinfo", "/proc/meminfo", "/proc/version", "/var/log/syslog", "/var/log/auth.log"];
const ROOT_ONLY = [/^\/etc\/shadow$/, /^\/etc\/sudoers/, /^\/root(\/|$)/, /^\/var\/log\/auth\.log$/];

/** Yolu mütləq və normal şəklə salır ("~", ".", ".."). */
export function normPath(cwd, path, home = "/root") {
    let p = String(path || "");
    if (p === "~" || p.startsWith("~/")) p = home + p.slice(1);
    if (!p.startsWith("/")) p = `${cwd.replace(/\/$/, "")}/${p}`;
    const out = [];
    for (const part of p.split("/")) {
        if (!part || part === ".") continue;
        if (part === "..") out.pop(); else out.push(part);
    }
    return "/" + out.join("/");
}
export const dirname = p => (p.lastIndexOf("/") <= 0 ? "/" : p.slice(0, p.lastIndexOf("/")));
export const basename = p => p.slice(p.lastIndexOf("/") + 1);

function logLines(lab, dev, rows) {
    const off = nowMs(lab, dev) - lab.world.clock * 1000;
    return rows.map(r => `${fmtDate(off + r.t * 1000, "log")} ${dev.os.hostname} ${r.tag}: ${r.text}`).join("\n") + (rows.length ? "\n" : "");
}

/** Vəziyyətdən yaradılan fayllar. Yoxdursa undefined. */
export function virtualFile(lab, dev, path) {
    const os = dev.os;
    switch (path) {
        case "/etc/passwd":
            return ["root:x:0:0:root:/root:/bin/bash", "daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin", "www-data:x:33:33:www-data:/var/www:/usr/sbin/nologin",
                ...os.users.map(u => `${u.name}:x:${u.uid}:${u.uid}:${u.gecos || ""}:${u.home || `/home/${u.name}`}:${u.shell || "/bin/bash"}`)].join("\n") + "\n";
        case "/etc/group":
            return ["root:x:0:", `sudo:x:27:${os.users.filter(u => u.sudo).map(u => u.name).join(",")}`, "www-data:x:33:",
                ...os.users.map(u => `${u.name}:x:${u.uid}:`)].join("\n") + "\n";
        case "/etc/shadow":
            return ["root:!:19990:0:99999:7:::", ...os.users.map(u => `${u.name}:$y$j9T$${"x".repeat(12)}:${u.expired ? 0 : 19990}:0:99999:7:::`)].join("\n") + "\n";
        case "/etc/resolv.conf": {
            const dns = dev.cfg.dns || [];
            return "# This is /run/systemd/resolve/stub-resolv.conf managed by systemd-resolved.\n# Do not edit — configure DNS in /etc/netplan/*.yaml and run 'netplan apply'.\n" +
                (dns.length ? dns.map(d => `nameserver ${d}`).join("\n") : "# No DNS servers known.") + "\n" + (os.search ? `search ${os.search}\n` : "");
        }
        case "/proc/cpuinfo":
            return Array.from({length: logicalCpus(dev)}, (_, i) => `processor\t: ${i}\nmodel name\t: ${cpuName(dev)}\nflags\t\t: fpu vme de pse tsc msr pae${dev.hw.bios.vt ? " vmx" : ""} sse4_2 avx2\n`).join("\n");
        case "/proc/meminfo":
            return `MemTotal:       ${dev.hw.ramGB * 1024 * 1024} kB\n`;
        case "/proc/version":
            return "Linux version 6.8.0-45-generic (buildd@lsrv) (gcc 13.2.0) #45 SMP PREEMPT_DYNAMIC\n";
        case "/var/log/syslog": return logLines(lab, dev, os.syslog || []);
        case "/var/log/auth.log": return logLines(lab, dev, os.authlog || []);
        default: return undefined;
    }
}

// ── bölmələr / disk sahəsi ──
/** Yolun düşdüyü bölmə (ən uzun uyğun mount). */
export function mountFor(os, path) {
    let best = null;
    for (const m of os.mounts || []) {
        if (m.fs === "swap" || !m.mount.startsWith("/")) continue;
        if (path === m.mount || path.startsWith(m.mount === "/" ? "/" : m.mount + "/")) if (!best || m.mount.length > best.mount.length) best = m;
    }
    return best;
}
/** Bölmələrin `usedGB` dəyərlərini yenidən hesablayır (baza + paketlər + iri fayllar). */
export function recalc(os) {
    const mounts = os.mounts || [];
    const base = {"/": 3.6, "/boot": 0.3, "/var": 0.9, "/boot/efi": 0.01};
    for (const m of mounts) m.usedGB = m.fs === "swap" ? 0 : base[m.mount] ?? 0.1;
    const root = mounts.find(m => m.mount === "/");
    if (root) root.usedGB += (os.packages || []).reduce((sum, name) => sum + (PACKAGES[name]?.mb || 1), 0) / 1024;
    for (const [path, size] of Object.entries(os.big || {})) {
        const m = mountFor(os, path);
        if (m) m.usedGB += size;
    }
    for (const m of mounts) m.usedGB = Math.min(m.sizeGB, Math.round(m.usedGB * 100) / 100);
    return mounts;
}
export function freeGB(os, path) {
    recalc(os);
    const m = mountFor(os, path);
    return m ? m.sizeGB - m.usedGB : 1;
}
export const diskFull = (os, path) => freeGB(os, path) < 0.01;

/**
 * Sessiya üçün fayl sistemi görünüşü. `sess.chroot` / `os.live` (rescue) nəzərə alınır:
 * rescue-da "/" RAM-dakı kiçik ağacdır, quraşdırılmış sistem `mount`-dan sonra /mnt altında görünür.
 */
export function makeFs(lab, dev, sess = {}) {
    const os = dev.os;
    function where(path) {
        if (os.live && !sess.chroot) {
            if (os.live.mounted && (path === "/mnt" || path.startsWith("/mnt/"))) return {st: os, key: path.slice(4) || "/", sys: true};
            return {st: os.live, key: path, sys: false};
        }
        return {st: os, key: path, sys: true};
    }
    const filesOf = st => (st.files = st.files || {});
    const dirsOf = st => (st.dirs = st.dirs || []);
    const fs = {
        isFile(path) {
            const w = where(path);
            return Object.prototype.hasOwnProperty.call(filesOf(w.st), w.key) || (w.sys && VIRTUAL.includes(w.key));
        },
        isDir(path) {
            const w = where(path);
            if (BASE_DIRS.includes(w.key) || dirsOf(w.st).includes(w.key)) return true;
            const pre = w.key === "/" ? "/" : w.key + "/";
            return Object.keys(filesOf(w.st)).some(k => k.startsWith(pre)) || dirsOf(w.st).some(k => k.startsWith(pre));
        },
        exists(path) { return fs.isFile(path) || fs.isDir(path); },
        read(path) {
            const w = where(path);
            if (w.sys) { const v = virtualFile(lab, dev, w.key); if (v !== undefined) return v; }
            const files = filesOf(w.st);
            return Object.prototype.hasOwnProperty.call(files, w.key) ? files[w.key] : null;
        },
        /** → null (uğurlu) | səhv mətni (errno üslubu) */
        write(path, text) {
            const w = where(path);
            if (fs.isDir(path)) return "Is a directory";
            if (!fs.isDir(dirname(path))) return "No such file or directory";
            if (w.sys && VIRTUAL.includes(w.key)) {
                if (w.key === "/var/log/syslog") { os.syslog = []; return null; }
                if (w.key === "/var/log/auth.log") { os.authlog = []; return null; }
                return "Operation not permitted";
            }
            const files = filesOf(w.st);
            if (w.sys) {
                if (os.big && os.big[w.key] !== undefined) delete os.big[w.key];       // üzərinə yazmaq iri faylı sıfırlayır
                if (text.length && diskFull(os, w.key)) return "No space left on device";
            }
            files[w.key] = text;
            return null;
        },
        mkdir(path) {
            const w = where(path);
            if (fs.exists(path)) return "File exists";
            if (!fs.isDir(dirname(path))) return "No such file or directory";
            if (w.sys && diskFull(os, w.key)) return "No space left on device";
            dirsOf(w.st).push(w.key);
            return null;
        },
        /** Fayl və ya (recursive) qovluq silir. → null | səhv */
        remove(path, recursive = false) {
            const w = where(path);
            const files = filesOf(w.st);
            if (w.sys && VIRTUAL.includes(w.key)) return "Operation not permitted";
            if (Object.prototype.hasOwnProperty.call(files, w.key)) {
                delete files[w.key];
                if (w.sys && os.big) delete os.big[w.key];
                // boş qalan qovluq itməsin
                const dir = dirname(w.key);
                if (!BASE_DIRS.includes(dir) && !dirsOf(w.st).includes(dir)) dirsOf(w.st).push(dir);
                return null;
            }
            if (!fs.isDir(path)) return "No such file or directory";
            if (!recursive) return "Is a directory";
            if (BASE_DIRS.includes(w.key)) return "Device or resource busy";
            const pre = w.key + "/";
            for (const k of Object.keys(files)) if (k.startsWith(pre)) { delete files[k]; if (w.sys && os.big) delete os.big[k]; }
            w.st.dirs = dirsOf(w.st).filter(d => d !== w.key && !d.startsWith(pre));
            const dir = dirname(w.key);
            if (!BASE_DIRS.includes(dir) && !w.st.dirs.includes(dir)) w.st.dirs.push(dir);
            return null;
        },
        /** Qovluğun birbaşa uşaqları: [{name, dir}] (əlifba sırası). */
        list(path) {
            const w = where(path);
            const pre = w.key === "/" ? "/" : w.key + "/";
            const seen = new Map();
            const add = (full, forceDir) => {
                if (!full.startsWith(pre) || full === pre) return;
                const rest = full.slice(pre.length);
                const name = rest.split("/")[0];
                if (!name) return;
                const isDir = forceDir || rest.includes("/");
                seen.set(name, seen.get(name) || isDir);
            };
            for (const k of Object.keys(filesOf(w.st))) add(k, false);
            for (const d of dirsOf(w.st)) add(d, true);
            for (const d of BASE_DIRS) add(d, true);
            if (w.sys) for (const v of VIRTUAL) add(v, false);
            return [...seen.entries()].filter(([name]) => name !== ".keep").map(([name, dir]) => ({name, dir})).sort((a, b) => a.name.localeCompare(b.name));
        },
        /** Fayl ölçüsü (bayt). İri fayllar `os.big`-dən. */
        size(path) {
            const w = where(path);
            if (w.sys && os.big && os.big[w.key] !== undefined) return Math.round(os.big[w.key] * 1073741824);
            const text = fs.read(path);
            return text === null ? 4096 : text.length;
        },
        /** Qovluq altındakı bütün fayl yolları (sessiya görünüşündə). */
        walk(path) {
            const w = where(path);
            const pre = w.key === "/" ? "/" : w.key + "/";
            const back = k => (w.key === path ? k : "/mnt" + k);
            const keys = Object.keys(filesOf(w.st)).filter(k => k.startsWith(pre) || k === w.key);
            if (w.sys) for (const v of VIRTUAL) if (v.startsWith(pre)) keys.push(v);
            return keys.filter(k => !k.endsWith("/.keep")).sort().map(back);
        },
        rootOnly: path => ROOT_ONLY.some(re => re.test(where(path).key)),
    };
    return fs;
}

/** Qabıqdan kənar (API) fayl yazısı — bölmə dolu olsa belə yazır (ssenari build() üçün). */
export function putFile(dev, path, text) {
    dev.os.files[path] = text;
}
