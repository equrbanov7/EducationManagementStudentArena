// SERVER — Linux qabığı: paket idarəsi (apt / apt-get / dpkg). Paket deposu «Provayder» buludundadır: DNS və ya
// marşrut yoxdursa real «Temporary failure resolving …» / «Could not connect …» səhvləri alınır.
import {PACKAGES, DISTRO, packageFiles} from "./osdata.js";
import {mirrorHost, reach, addPackage, clockSkew} from "./runtime.js";
import {removeUnits, syslog, pkgUnits, UNITS} from "./services.js";
import {freeGB, recalc} from "./fs.js";
import {URL_HTTP} from "./util.js";

const fail = (msg, code = 100) => ({out: [].concat(msg), code});
const slow = (list, ms = 110) => list.map((text, i) => (typeof text === "string" && i ? {text, delay: ms} : text));
const READ = ["Reading package lists... Done", "Building dependency tree... Done", "Reading state information... Done"];
const LOCK = ["E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)", "E: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?"];
const kb = mb => `${Math.max(1, Math.round(mb * 1000 * 0.42)).toLocaleString("en-US")} kB`;

function repo(c) { return `${URL_HTTP}${mirrorHost(c.os)}/linuxserver`; }

/** Depoya çıxış. → null (yaxşıdır) | [səhv sətirləri üçün məlumat] */
function netProblem(c) {
    const host = mirrorHost(c.os);
    const r = reach(c.lab, c.dev, host);
    if (r.ok) return null;
    return r.stage === "dns" ? {host, text: `Temporary failure resolving '${host}'`} : {host, text: `Could not connect to ${host}:80 (${r.ip}). - connect (${r.reason === "no-route" ? "113: No route to host" : "110: Connection timed out"})`};
}

function skewError(c) {
    const skew = clockSkew(c.dev);
    if (Math.abs(skew) < 86400) return null;
    const d = Math.floor(Math.abs(skew) / 86400), h = Math.floor((Math.abs(skew) % 86400) / 3600);
    return skew < 0
        ? [`E: Release file for ${repo(c)}/dists/${DISTRO.codename}/InRelease is not valid yet (invalid for another ${d}d ${h}h 12min 5s). Updates for this repository will not be applied.`]
        : [`E: Release file for ${repo(c)}/dists/${DISTRO.codename}/InRelease is expired (invalid since ${d}d ${h}h 3min 41s). Updates for this repository will not be applied.`];
}

function update(c) {
    if (!c.root) return fail(["E: Could not open lock file /var/lib/apt/lists/lock - open (13: Permission denied)", "E: Unable to lock directory /var/lib/apt/lists/"]);
    const suites = [DISTRO.codename, `${DISTRO.codename}-updates`, `${DISTRO.codename}-security`];
    const bad = netProblem(c);
    if (bad) {
        return {out: slow([...suites.flatMap((s, i) => [`Ign:${i + 1} ${repo(c)} ${s} InRelease`]), ...suites.flatMap((s, i) => [`Err:${i + 1} ${repo(c)} ${s} InRelease`, `  ${bad.text}`]), ...READ,
            ...suites.map(s => `W: Failed to fetch ${repo(c)}/dists/${s}/InRelease  ${bad.text}`), "W: Some index files failed to download. They have been ignored, or old ones used instead."], 260), code: 0};
    }
    const skew = skewError(c);
    if (skew) return {out: [`Get:1 ${repo(c)} ${DISTRO.codename} InRelease [256 kB]`, "Reading package lists... Done", ...skew], code: 100};
    if (freeGB(c.os, "/var/lib/apt") < 0.01) return fail(["Reading package lists... Error!", "E: Write error - write (28: No space left on device)", "E: The package lists or status file could not be parsed or opened."]);
    c.os.aptUpdated = true;
    const n = c.os.upgraded ? 0 : 14;
    return slow([`Hit:1 ${repo(c)} ${DISTRO.codename} InRelease`, `Get:2 ${repo(c)} ${DISTRO.codename}-updates InRelease [126 kB]`, `Get:3 ${repo(c)} ${DISTRO.codename}-security InRelease [126 kB]`,
        `Get:4 ${repo(c)} ${DISTRO.codename}-updates/main amd64 Packages [612 kB]`, "Fetched 864 kB in 1s (1,204 kB/s)", ...READ, n ? `${n} packages can be upgraded. Run 'apt list --upgradable' to see them.` : "All packages are up to date."], 180);
}

function doInstall(c, list) {
    const out = [];
    let i = 1;
    for (const name of list) out.push(`Get:${i++} ${repo(c)} ${DISTRO.codename}/main amd64 ${name} amd64 ${PACKAGES[name].ver} [${kb(PACKAGES[name].mb)}]`);
    out.push(`Fetched ${kb(list.reduce((s, n) => s + PACKAGES[n].mb, 0))} in 1s (2,410 kB/s)`);
    for (const name of list) {
        out.push(`Selecting previously unselected package ${name}.`, `Preparing to unpack .../${name}_${PACKAGES[name].ver.replace(/^\d+:/, "")}_amd64.deb ...`, `Unpacking ${name} (${PACKAGES[name].ver}) ...`);
    }
    for (const name of list) {
        out.push(`Setting up ${name} (${PACKAGES[name].ver}) ...`);
        const started = addPackage(c.lab, c.dev, name, {start: true});
        for (const s of started) {
            out.push(`Created symlink /etc/systemd/system/multi-user.target.wants/${s.name}.service → /usr/lib/systemd/system/${s.name}.service.`);
            if (!s.res.ok) out.push(...s.res.lines, `invoke-rc.d: initscript ${s.name}, action "start" failed.`);
        }
        syslog(c.lab, c.dev, "dpkg", `status installed ${name}:amd64 ${PACKAGES[name].ver}`);
    }
    out.push("Processing triggers for man-db (2.12.0-4) ...");
    c.os.files["/var/log/apt/history.log"] = (c.os.files["/var/log/apt/history.log"] || "") + `Commandline: apt install ${list.join(" ")}\nInstall: ${list.map(n => `${n}:amd64 (${PACKAGES[n].ver})`).join(", ")}\n\n`;
    recalc(c.os);
    c.lab.log(`${c.dev.name}: paket quraşdırıldı — ${list.join(", ")}`, {dev: c.dev.id});
    c.lab.changed("server", {dev: c.dev.id, pkg: list});
    return slow(out, 120);
}

function install(c, args) {
    if (!c.root) return fail(LOCK);
    const yes = args.some(a => a === "-y" || a === "--yes" || a === "--assume-yes");
    const names = args.filter(a => !a.startsWith("-"));
    if (!names.length) return {out: [...READ, "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded."], code: 0};
    const out = [...READ];
    const unknown = names.filter(n => !PACKAGES[n] || (!c.os.aptUpdated && !c.os.packages.includes(n)));
    if (unknown.length) return fail([...out, ...unknown.map(n => `E: Unable to locate package ${n}`)]);
    const fresh = [...new Set(names.filter(n => !c.os.packages.includes(n)))];
    for (const n of names) if (c.os.packages.includes(n)) out.push(`${n} is already the newest version (${PACKAGES[n].ver}).`);
    if (!fresh.length) return {out: [...out, "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded."], code: 0};
    const mb = fresh.reduce((s, n) => s + PACKAGES[n].mb, 0);
    out.push("The following NEW packages will be installed:", `  ${fresh.join(" ")}`, `0 upgraded, ${fresh.length} newly installed, 0 to remove and 0 not upgraded.`, `Need to get ${kb(mb)} of archives.`, `After this operation, ${mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(mb * 1024)} kB`} of additional disk space will be used.`);
    const go = () => {
        const bad = netProblem(c);
        if (bad) {
            return fail([...fresh.flatMap((n, i) => [`Err:${i + 1} ${repo(c)} ${DISTRO.codename}/main amd64 ${n} amd64 ${PACKAGES[n].ver}`, `  ${bad.text}`]),
                ...fresh.map(n => `E: Failed to fetch ${repo(c)}/pool/main/${n[0]}/${n}/${n}_${PACKAGES[n].ver.replace(/^\d+:/, "")}_amd64.deb  ${bad.text}`), "E: Unable to fetch some archives, maybe run apt-get update or try with --fix-missing?"]);
        }
        if (freeGB(c.os, "/var/cache/apt") * 1024 < mb + 1 || freeGB(c.os, "/usr") * 1024 < mb + 1) return fail("E: You don't have enough free space in /var/cache/apt/archives/.");
        return doInstall(c, fresh);
    };
    if (yes) { const r = go(); return Array.isArray(r) ? [...out, ...r] : {out: [...out, ...r.out], code: r.code}; }
    return {out, code: 0, ask: {prompt: "Do you want to continue? [Y/n] ", then: ans => (/^(y|yes|)$/i.test(ans.trim()) ? go() : {out: ["Abort."], code: 1})}};
}

function remove(c, args, purge) {
    if (!c.root) return fail(LOCK);
    const yes = args.some(a => a === "-y" || a === "--yes");
    const names = args.filter(a => !a.startsWith("-"));
    const out = [...READ];
    const unknown = names.filter(n => !PACKAGES[n]);
    if (unknown.length) return fail([...out, ...unknown.map(n => `E: Unable to locate package ${n}`)]);
    const have = names.filter(n => c.os.packages.includes(n));
    for (const n of names) if (!have.includes(n)) out.push(`Package '${n}' is not installed, so not removed`);
    if (!have.length) return {out: [...out, "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded."], code: 0};
    const base = have.filter(n => PACKAGES[n].base && ["systemd", "apt", "sudo", "iproute2", "netplan.io"].includes(n));
    if (base.length) return fail([...out, `E: Removing essential system-critical packages is not permitted. This might break the system. (${base.join(", ")})`]);
    out.push("The following packages will be REMOVED:", `  ${have.map(n => n + (purge ? "*" : "")).join(" ")}`, `0 upgraded, 0 newly installed, ${have.length} to remove and 0 not upgraded.`);
    const go = () => {
        const res = [];
        for (const n of have) {
            res.push(`Removing ${n} (${PACKAGES[n].ver}) ...`);
            removeUnits(c.lab, c.dev, n);
            c.os.packages = c.os.packages.filter(p => p !== n);
            if (purge) { res.push(`Purging configuration files for ${n} (${PACKAGES[n].ver}) ...`); for (const path of Object.keys(packageFiles(n, c.dev))) if (!path.startsWith("/var/www/")) delete c.os.files[path]; }
        }
        recalc(c.os);
        c.lab.changed("server", {dev: c.dev.id, pkg: have});
        return slow(res, 150);
    };
    if (yes) return [...out, ...go()];
    return {out, code: 0, ask: {prompt: "Do you want to continue? [Y/n] ", then: ans => (/^(y|yes|)$/i.test(ans.trim()) ? go() : {out: ["Abort."], code: 1})}};
}

function upgrade(c) {
    if (!c.root) return fail(LOCK);
    if (c.os.upgraded || !c.os.aptUpdated) return [...READ, "Calculating upgrade... Done", "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded."];
    const bad = netProblem(c);
    if (bad) return fail([...READ, "Calculating upgrade... Done", `Err:1 ${repo(c)} ${DISTRO.codename}-updates/main amd64 libc6 amd64 2.39-0.3`, `  ${bad.text}`, "E: Unable to fetch some archives, maybe run apt-get update or try with --fix-missing?"]);
    c.os.upgraded = true;
    return slow([...READ, "Calculating upgrade... Done", "The following packages will be upgraded:", "  base-files libc6 libssl3 openssl systemd tzdata (+8 more)", "14 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.",
        `Get:1 ${repo(c)} ${DISTRO.codename}-updates/main amd64 libc6 amd64 2.39-0.3 [3,263 kB]`, "Fetched 38.2 MB in 3s (12.1 MB/s)", "Preparing to unpack ...", "Unpacking ...", "Setting up libc6:amd64 (2.39-0.3) ...", "Setting up systemd (255.4-1.4) ...", "Processing triggers for man-db (2.12.0-4) ..."], 200);
}

function listPkgs(c, args) {
    const pat = args.find(a => !a.startsWith("-"));
    const rows = c.os.packages.filter(n => !pat || n.includes(pat.replace(/\*/g, ""))).sort();
    return ["Listing... Done", ...rows.map(n => `${n}/${DISTRO.codename},now ${PACKAGES[n]?.ver || "1.0"} amd64 [installed]`)];
}

function apt(c, args, stdin, name) {
    const verb = args.find(a => !a.startsWith("-"));
    const rest = args.filter(a => a !== verb);
    switch (verb) {
        case "update": return update(c);
        case "install": return install(c, rest);
        case "remove": return remove(c, rest, false);
        case "purge": return remove(c, rest, true);
        case "autoremove": case "autoclean": case "clean": return c.root ? [...READ, "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded."] : fail(LOCK);
        case "upgrade": case "full-upgrade": case "dist-upgrade": return upgrade(c);
        case "list": return listPkgs(c, rest);
        case "search": {
            const q = (rest.find(a => !a.startsWith("-")) || "").toLowerCase();
            const hits = Object.entries(PACKAGES).filter(([n, p]) => n.includes(q) || p.desc.toLowerCase().includes(q));
            return ["Sorting... Done", "Full Text Search... Done", ...hits.flatMap(([n, p]) => [`${n}/${DISTRO.codename} ${p.ver} amd64${c.os.packages.includes(n) ? " [installed]" : ""}`, `  ${p.desc}`, ""])];
        }
        case "show": case "policy": {
            const n = rest.find(a => !a.startsWith("-"));
            if (!n || !PACKAGES[n]) return fail(`N: Unable to locate package ${n || ""}`, 100);
            return [`Package: ${n}`, `Version: ${PACKAGES[n].ver}`, "Priority: optional", "Section: net", `Installed-Size: ${Math.round(PACKAGES[n].mb * 1024)} kB`, `Description: ${PACKAGES[n].desc}`, `APT-Sources: ${repo(c)} ${DISTRO.codename}/main amd64 Packages`, `Installed: ${c.os.packages.includes(n) ? "yes" : "no"}`];
        }
        default:
            return fail([`${name} 2.7.14 (amd64)`, `Usage: ${name} [options] command`, "", "Most used commands:", "  update - update list of available packages", "  install - install packages", "  remove - remove packages", "  purge - remove packages and config files", "  upgrade - upgrade the system by installing/upgrading packages", "  list - list packages based on package names", "  search - search in package descriptions", "  show - show package details"], verb ? 100 : 0);
    }
}

export const PKG_CMDS = {
    apt, "apt-get": apt, "apt-cache": apt,
    dpkg(c, args) {
        if (args[0] === "-l" || args[0] === "--list") {
            const pat = (args[1] || "").replace(/\*/g, "");
            return ["Desired=Unknown/Install/Remove/Purge/Hold", "||/ Name                 Version              Architecture Description", "+++-====================-====================-============-=================================",
                ...c.os.packages.filter(n => n.includes(pat)).sort().map(n => `ii  ${n.padEnd(20)} ${(PACKAGES[n]?.ver || "1.0").padEnd(20)} amd64        ${PACKAGES[n]?.desc || ""}`)];
        }
        if (args[0] === "-s" || args[0] === "--status") {
            const n = args[1];
            if (!c.os.packages.includes(n)) return fail(`dpkg-query: package '${n || ""}' is not installed and no information is available`, 1);
            return [`Package: ${n}`, "Status: install ok installed", `Version: ${PACKAGES[n].ver}`, `Description: ${PACKAGES[n].desc}`, ...(pkgUnits(n).length ? [`Units: ${pkgUnits(n).map(u => `${u}.service (${UNITS[u]?.desc || ""})`).join(", ")}`] : [])];
        }
        return fail("dpkg: error: need an action option (-l, -s)", 2);
    },
};
