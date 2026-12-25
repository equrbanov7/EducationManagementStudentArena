// SERVER — Linux qabığı: istifadəçilər (useradd, adduser, userdel/deluser, passwd, usermod, gpasswd, chage, id, who,
// w, groups, getent, last).
import {parseArgs} from "./cmd_files.js";
import {authlog} from "./services.js";
import {virtualFile} from "./fs.js";
import {nowMs, fmtDate} from "./util.js";

const fail = (msg, code = 1) => ({out: [].concat(msg), code});
const NAME_RE = /^[a-z_][a-z0-9_-]{0,31}$/;
const SYSTEM = new Set(["root", "daemon", "bin", "sys", "www-data", "nobody", "sshd", "mysql"]);
const find = (c, name) => c.os.users.find(u => u.name === name) || null;

function create(c, name, {home = true, shell = "/bin/bash", sudo = false, gecos = ""} = {}) {
    const uid = Math.max(999, ...c.os.users.map(u => u.uid || 1000)) + 1;
    const user = {name, sudo, pass: null, uid, gecos, home: `/home/${name}`, shell};
    c.os.users.push(user);
    if (home) {
        if (!c.os.dirs.includes(user.home)) c.os.dirs.push(user.home);
        c.os.files[`${user.home}/.bashrc`] = "# ~/.bashrc\n";
        c.os.files[`${user.home}/.profile`] = "# ~/.profile\n";
    }
    authlog(c.lab, c.dev, "useradd", `new user: name=${name}, UID=${uid}, GID=${uid}, home=${user.home}, shell=${shell}`);
    c.lab.changed("server", {dev: c.dev.id, users: true});
    return user;
}

/** Yeni parolu iki dəfə soruşur; uğurda then(pass). */
function askNewPass(c, user, done) {
    const ask = () => ({prompt: "New password: ", secret: true, then: p1 => ({out: [], ask: {prompt: "Retype new password: ", secret: true, then: p2 => {
        if (p1 !== p2) return fail(["Sorry, passwords do not match.", "passwd: Authentication token manipulation error", "passwd: password unchanged"], 10);
        if (!p1) return fail(["No password has been supplied.", "passwd: password unchanged"], 10);
        const weak = p1.length < 8 ? "BAD PASSWORD: The password is shorter than 8 characters" : p1.toLowerCase().includes(user.name) ? "BAD PASSWORD: The password contains the user name in some form" : null;
        if (weak && !c.root) return {out: [weak], ask: ask()};
        user.pass = p1; user.expired = false; user.locked = false;
        authlog(c.lab, c.dev, "passwd", `pam_unix(passwd:chauthtok): password changed for ${user.name}`);
        c.lab.changed("server", {dev: c.dev.id, users: true});
        return {out: [...(weak ? [weak] : []), "passwd: password updated successfully", ...(done ? done() : [])], code: 0};
    }}})});
    return ask();
}

function idLine(c, name) {
    if (name === "root") return "uid=0(root) gid=0(root) groups=0(root)";
    const u = find(c, name);
    return u ? `uid=${u.uid}(${u.name}) gid=${u.uid}(${u.name}) groups=${u.uid}(${u.name})${u.sudo ? ",27(sudo)" : ""}${(u.groups || []).map((g, i) => `,${1100 + i}(${g})`).join("")}` : null;
}

export const USER_CMDS = {
    useradd(c, args) {
        if (!c.root) return fail(["useradd: Permission denied.", "useradd: cannot lock /etc/passwd; try again later."]);
        const {flags, pos, vals} = parseArgs(args, "sGgcdu");
        const name = pos[0];
        if (!name) return fail("Usage: useradd [options] LOGIN", 2);
        if (!NAME_RE.test(name)) return fail(`useradd: invalid user name '${name}': use --badname to ignore`, 3);
        if (find(c, name) || SYSTEM.has(name)) return fail(`useradd: user '${name}' already exists`, 9);
        create(c, name, {home: flags.has("m"), shell: vals.s || "/bin/sh", sudo: (vals.G || "").split(",").includes("sudo"), gecos: vals.c || ""});
        return [];
    },
    adduser(c, args) {
        if (!c.root) return fail("fatal: Only root may add a user or group to the system.");
        const pos = args.filter(a => !a.startsWith("-"));
        const name = pos[0];
        if (!name) return fail("adduser: usage: adduser USER [GROUP]");
        if (pos[1]) {                                           // adduser USER GROUP
            const u = find(c, name);
            if (!u) return fail(`fatal: The user \`${name}' does not exist.`);
            if (pos[1] === "sudo") u.sudo = true; else u.groups = [...new Set([...(u.groups || []), pos[1]])];
            c.lab.changed("server", {dev: c.dev.id, users: true});
            return [`info: Adding user \`${name}' to group \`${pos[1]}' ...`];
        }
        if (!NAME_RE.test(name)) return fail(`fatal: The user name \`${name}' is not valid: use lowercase letters, digits, '-' and '_'.`);
        if (find(c, name) || SYSTEM.has(name)) return fail(`fatal: The user \`${name}' already exists.`);
        const u = create(c, name, {home: true});
        return {out: [`info: Adding user \`${name}' ...`, `info: Adding new group \`${name}' (${u.uid}) ...`, `info: Adding new user \`${name}' (${u.uid}) with group \`${name} (${u.uid})' ...`, `info: Creating home directory \`/home/${name}' ...`, "info: Copying files from `/etc/skel' ..."],
            code: 0, ask: askNewPass(c, u, () => [`info: Adding user \`${name}' to supplemental / extra groups \`users' ...`])};
    },
    userdel(c, args) {
        if (!c.root) return fail("userdel: Permission denied.");
        const {flags, pos} = parseArgs(args);
        const u = find(c, pos[0]);
        if (!u) return fail(`userdel: user '${pos[0] || ""}' does not exist`, 6);
        if (c.sess.loginName === u.name) return fail(`userdel: user ${u.name} is currently used by process 1840`, 8);
        c.os.users = c.os.users.filter(x => x !== u);
        if (flags.has("r")) c.fs.remove(u.home, true);
        c.lab.changed("server", {dev: c.dev.id, users: true});
        return [];
    },
    deluser(c, args) {
        const pos = args.filter(a => !a.startsWith("-"));
        if (pos[1]) return USER_CMDS.gpasswd(c, ["-d", pos[0], pos[1]]);
        return USER_CMDS.userdel(c, [...(args.includes("--remove-home") ? ["-r"] : []), pos[0] || ""]);
    },
    passwd(c, args) {
        const {flags, pos} = parseArgs(args);
        const name = pos[0] || c.user;
        const u = find(c, name);
        if (name === "root") return c.root ? fail("passwd: bu laboratoriyada root hesabı kilidlidir — sudo istifadə edin") : fail("passwd: You may not view or modify password information for root.");
        if (!u) return fail(`passwd: user '${name}' does not exist`);
        if (name !== c.user && !c.root) return fail(`passwd: You may not view or modify password information for ${name}.`);
        if (flags.has("e") || flags.has("expire")) { if (!c.root) return fail("passwd: Permission denied."); u.expired = true; return [`passwd: password expiry information changed.`]; }
        if (flags.has("l")) { if (!c.root) return fail("passwd: Permission denied."); u.locked = true; return ["passwd: password changed."]; }
        if (flags.has("u")) { if (!c.root) return fail("passwd: Permission denied."); u.locked = false; return ["passwd: password changed."]; }
        if (flags.has("S")) return [`${u.name} ${u.locked ? "L" : u.pass === null ? "NP" : "P"} ${u.expired ? "1970-01-01" : "2026-12-04"} 0 99999 7 -1`];
        if (c.root) return {out: [], code: 0, ask: askNewPass(c, u)};
        return {out: [`Changing password for ${u.name}.`], code: 0, ask: {prompt: "Current password: ", secret: true, then: cur => (cur === u.pass ? {out: [], ask: askNewPass(c, u)} : fail(["passwd: Authentication token manipulation error", "passwd: password unchanged"], 10))}};
    },
    usermod(c, args) {
        if (!c.root) return fail(["usermod: Permission denied.", "usermod: cannot lock /etc/passwd; try again later."]);
        const {flags, pos, vals} = parseArgs(args, "Gsgdlc");
        const u = find(c, pos[0]);
        if (!pos[0]) return fail("Usage: usermod [options] LOGIN", 2);
        if (!u) return fail(`usermod: user '${pos[0]}' does not exist`, 6);
        if (vals.G !== undefined) {
            const groups = vals.G.split(",").filter(Boolean);
            if (flags.has("a")) { if (groups.includes("sudo")) u.sudo = true; u.groups = [...new Set([...(u.groups || []), ...groups.filter(g => g !== "sudo")])]; }
            else { u.sudo = groups.includes("sudo"); u.groups = groups.filter(g => g !== "sudo"); }      // -a olmadan: digər qruplardan çıxarılır (real tələ)
        }
        if (vals.s) u.shell = vals.s;
        if (flags.has("L")) u.locked = true;
        if (flags.has("U")) u.locked = false;
        c.lab.changed("server", {dev: c.dev.id, users: true});
        return [];
    },
    gpasswd(c, args) {
        if (!c.root) return fail("gpasswd: Permission denied.");
        const {vals} = parseArgs(args, "da");
        const name = vals.d || vals.a, group = args[args.length - 1];
        const u = find(c, name);
        if (!u) return fail(`gpasswd: user '${name || ""}' does not exist`);
        if (vals.a) { if (group === "sudo") u.sudo = true; else u.groups = [...new Set([...(u.groups || []), group])]; return [`Adding user ${name} to group ${group}`]; }
        if (group === "sudo") u.sudo = false; else u.groups = (u.groups || []).filter(g => g !== group);
        c.lab.changed("server", {dev: c.dev.id, users: true});
        return [`Removing user ${name} from group ${group}`];
    },
    chage(c, args) {
        const {flags, pos, vals} = parseArgs(args, "dMEmW");
        const u = find(c, pos[0]);
        if (!u) return fail(`chage: user '${pos[0] || ""}' does not exist in /etc/passwd`);
        if (flags.has("l")) {
            if (!c.root && c.user !== u.name) return fail("chage: Permission denied.");
            return [`Last password change\t\t\t\t\t: ${u.expired ? "password must be changed" : "Dec 04, 2026"}`, `Password expires\t\t\t\t\t: ${u.expired ? "password must be changed" : "never"}`, "Password inactive\t\t\t\t\t: never", "Account expires\t\t\t\t\t\t: never", "Minimum number of days between password change\t\t: 0", "Maximum number of days between password change\t\t: 99999", "Number of days of warning before password expires\t: 7"];
        }
        if (!c.root) return fail("chage: Permission denied.");
        if (vals.d !== undefined) u.expired = vals.d === "0";
        if (vals.M !== undefined || vals.E !== undefined) u.expired = false;
        c.lab.changed("server", {dev: c.dev.id, users: true});
        return [];
    },
    id(c, args) {
        const name = args.find(a => !a.startsWith("-")) || (c.root ? "root" : c.user);
        const line = idLine(c, name);
        if (!line) return fail(`id: '${name}': no such user`);
        if (args.includes("-u")) return [/uid=(\d+)/.exec(line)[1]];
        if (args.includes("-un")) return [name];
        return [line];
    },
    groups(c, args) {
        const name = args[0] || c.user;
        const u = name === "root" ? {name: "root"} : find(c, name);
        if (!u) return fail(`groups: '${name}': no such user`);
        return [`${args[0] ? name + " : " : ""}${[u.name, ...(u.sudo ? ["sudo"] : []), ...(u.groups || [])].join(" ")}`];
    },
    who: c => [`${(c.sess.loginName || c.user).padEnd(8)} ${c.sess.remote ? "pts/0" : "tty1 "}        ${fmtDate(nowMs(c.lab, c.dev), "iso").slice(0, 16)}${c.sess.remote ? ` (${c.sess.remote})` : ""}`],
    w: c => [` ${fmtDate(nowMs(c.lab, c.dev), "time")} up ${Math.floor((c.lab.world.clock - (c.os.upSince || 0)) / 60)} min,  1 user,  load average: 0.08, 0.03, 0.01`, "USER     TTY      FROM             LOGIN@   IDLE   JCPU   PCPU WHAT", `${(c.sess.loginName || c.user).padEnd(8)} ${c.sess.remote ? "pts/0   " : "tty1    "} ${(c.sess.remote || "-").padEnd(16)} 09:00    0.00s  0.02s  0.00s w`],
    last: c => (c.os.authlog || []).filter(r => /session opened|Accepted password/.test(r.text)).slice(-8).reverse().map(r => `${(/for (?:user )?(\S+)/.exec(r.text) || [])[1] || "?"}`.padEnd(12) + `${/sshd/.test(r.tag) ? "pts/0" : "tty1 "}   ${fmtDate(nowMs(c.lab, c.dev) - (c.lab.world.clock - r.t) * 1000, "log")}`),
    getent(c, args) {
        if (args[0] !== "passwd" && args[0] !== "group") return fail("Usage: getent passwd|group [key]", 2);
        const rows = virtualFile(c.lab, c.dev, `/etc/${args[0]}`).trim().split("\n");
        const hit = args[1] ? rows.filter(r => r.startsWith(args[1] + ":")) : rows;
        return hit.length ? hit : {out: [], code: 2};
    },
    visudo: c => (c.root ? fail("visudo: bu laboratoriyada sudo hüququ `usermod -aG sudo <istifadəçi>` ilə verilir") : fail("visudo: /etc/sudoers: Permission denied")),
};
