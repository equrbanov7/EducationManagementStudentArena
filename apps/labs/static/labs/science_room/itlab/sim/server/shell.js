// SERVER — Linux qabığı (Session növü "linux"): giriş (login), sudo, boru (|), yönləndirmə (>, >>), `&&` / `;`,
// heredoc, iç-içə ssh sessiyası. Əmrlər cmd_*.js modullarındadır.
//
// Başsız skriptlər üçün (lab.run / lab.server.sh):
//   • çoxsətirli fayl:  "write /etc/x.conf <<EOF", "sətir 1", "sətir 2", "EOF"   (və ya `cat > fayl <<EOF`, `tee fayl <<EOF`)
//   • sudo parolu növbəti sətir kimi verilir: ["sudo apt update", "Parol123"]; lab.server.sh() isə root kimi işləyir.
//   • nano: exec nəticəsində `editor:{path, text, readonly}` qayıdır — UI redaktor açır, `session.writeFile(path, text)` ilə yazır.
import {makeFs, normPath, dirname, basename} from "./fs.js";
import {CMD_PKG, DISTRO} from "./osdata.js";
import {authlog, refreshPages} from "./services.js";
import {nics} from "./util.js";
import {FILE_CMDS} from "./cmd_files.js";
import {NET_CMDS} from "./cmd_net.js";
import {PKG_CMDS} from "./cmd_pkg.js";
import {SYS_CMDS} from "./cmd_sys.js";
import {INFO_CMDS} from "./cmd_info.js";
import {USER_CMDS} from "./cmd_users.js";
import {FW_CMDS} from "./cmd_fw.js";
import {COPY_CMDS, keyOk} from "./cmd_copy.js";

export const COMMANDS = {...FILE_CMDS, ...NET_CMDS, ...PKG_CMDS, ...SYS_CMDS, ...INFO_CMDS, ...USER_CMDS, ...FW_CMDS, ...COPY_CMDS};
const LIVE_OK = new Set(["dig", "nslookup", "host", "traceroute", "curl", "wget", "nano", "ping", "ip", "ss"]);
const OPS = ["&&", "||", ">>", "<<", "|", ";", ">"];

/** Sətri tokenlərə ayırır: {v, op} — dırnaq daxilindəki operatorlar adi mətndir. */
export function tokenize(line) {
    const out = [];
    let cur = "", quote = null, has = false, i = 0;
    const push = () => { if (cur || has) out.push(has ? {v: cur, q: true} : {v: cur}); cur = ""; has = false; };
    while (i < line.length) {
        const ch = line[i];
        if (quote) { if (ch === quote) quote = null; else cur += ch; i++; continue; }
        if (ch === '"' || ch === "'") { quote = ch; has = true; i++; continue; }
        if (ch === "\\" && i + 1 < line.length) { cur += line[i + 1]; i += 2; continue; }
        if (ch === " " || ch === "\t") { push(); i++; continue; }
        const op = OPS.find(o => line.startsWith(o, i));
        if (op && !(op === ">" && /^\d$/.test(cur) && line[i + 1] === "&")) { push(); out.push({v: op, op: true}); i += op.length; continue; }
        if (ch === "2" && !cur && line.startsWith("2>&1", i)) { i += 4; continue; }
        if (ch === "2" && !cur && line.startsWith("2>/dev/null", i)) { i += 11; continue; }
        cur += ch; i++;
    }
    push();
    return out;
}

function splitOn(tokens, ops) {
    const groups = [[]], seps = [];
    for (const t of tokens) {
        if (t.op && ops.includes(t.v)) { groups.push([]); seps.push(t.v); } else groups[groups.length - 1].push(t);
    }
    return {groups, seps};
}

const norm = res => (Array.isArray(res) ? {out: res, code: 0} : res && typeof res === "object" ? {out: [], code: 0, ...res} : {out: [], code: 0});
export const fail = (msg, code = 1) => ({out: [].concat(msg), code});

export function createShell(lab, dev, opts = {}) {
    const sess = {
        user: null, stack: [], cwd: "/", sudoOk: false, ask: null, nested: null, heredoc: null, history: [],
        chroot: false, bootId: dev.os.bootId, remote: opts.remote || null, closed: false, loginName: null,
    };
    const os = () => dev.os;
    const live = () => !!os().live;
    const hostname = () => (live() && !sess.chroot ? "rescue" : os().hostname || "localhost");
    const account = name => (name === "root" ? {name: "root", uid: 0, home: "/root", sudo: true, pass: null} : os().users.find(u => u.name === name) || null);
    const homeOf = name => account(name)?.home || `/home/${name}`;
    const fs = makeFs(lab, dev, sess);

    function ctx(root) {
        const isRoot = root || sess.user === "root";
        const c = {
            lab, dev, sess, fs, user: sess.user, root: isRoot, home: homeOf(sess.user), hostname,
            get os() { return dev.os; },
            get cwd() { return sess.cwd; },
            path: p => normPath(sess.cwd, p, homeOf(sess.user)),
            canRead: p => isRoot || !fs.rootOnly(p),
            canWrite(p) {
                if (isRoot) return true;
                const home = homeOf(sess.user);
                return p === home || p.startsWith(home + "/") || p.startsWith("/tmp/") || p === "/tmp";
            },
            needRoot: what => (isRoot ? null : fail(what)),
            run: (line, asRoot) => runLine(line, asRoot ?? isRoot),
            login: name => { sess.stack.push({user: sess.user, cwd: sess.cwd}); sess.user = name; sess.cwd = homeOf(name); if (!fs.isDir(sess.cwd)) sess.cwd = "/"; },
            spawn(target, o) {
                const s = createShell(lab, target, o);
                if (o?.user && keyOk(c, target, o.user)) s.loginAs(o.user);          // açar tanınır — parol soruşulmur
                return s;
            },
            fail,
        };
        return c;
    }

    function expand(tokens) {
        const out = [];
        for (const t of tokens) {
            if (t.op) { out.push(t); continue; }
            let v = t.v.replace(/\$\{?(USER|HOME|PWD|HOSTNAME)\}?/g, (m, k) => ({USER: sess.user, HOME: homeOf(sess.user), PWD: sess.cwd, HOSTNAME: hostname()}[k]));
            if (v.includes("*") && out.length && !t.q) {
                const abs = normPath(sess.cwd, v, homeOf(sess.user));
                const dir = dirname(abs), pat = basename(abs);
                if (!dir.includes("*") && fs.isDir(dir)) {
                    const re = new RegExp("^" + pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
                    const hits = fs.list(dir).filter(e => re.test(e.name) && (pat.startsWith(".") || !e.name.startsWith("."))).map(e => (v.startsWith("/") || v.startsWith("~") ? `${dir === "/" ? "" : dir}/${e.name}` : v.slice(0, v.length - pat.length) + e.name));
                    if (hits.length) { for (const hit of hits) out.push({v: hit}); continue; }
                }
            }
            out.push({v});
        }
        return out;
    }

    function runStage(tokens, stdin, root) {
        let args = tokens.map(t => t.v);
        let asRoot = root;
        if (args[0] === "sudo") {
            const acct = account(sess.user);
            if (sess.user !== "root" && !acct?.sudo) {
                authlog(lab, dev, "sudo", `${sess.user} : user NOT in sudoers ; TTY=tty1 ; PWD=${sess.cwd} ; USER=root ; COMMAND=${args.slice(1).join(" ")}`);
                return fail(`${sess.user} is not in the sudoers file.  This incident will be reported.`);
            }
            args = args.slice(1);
            while (args[0]?.startsWith("-") && !["-i", "-s"].includes(args[0])) args = args.slice(args[0] === "-u" ? 2 : 1);
            if (!args.length) return fail("usage: sudo -h | -K | -k | -V\nusage: sudo [-u user] command".split("\n"));
            if (args[0] === "-i" || args[0] === "-s" || (args[0] === "su" && (!args[1] || args[1] === "-"))) { ctx(true).login("root"); return {out: [], code: 0}; }
            asRoot = true;
        }
        const name = args[0];
        if (!name) return {out: stdin || [], code: 0};
        const fn = COMMANDS[name];
        const pkg = CMD_PKG[name];
        if (fn && pkg && !(live() && !sess.chroot ? LIVE_OK.has(name) : os().packages.includes(pkg))) {
            return fail([`Command '${name}' not found, but can be installed with:`, `sudo apt install ${pkg}`], 127);
        }
        if (!fn) return fail(`${name}: command not found`, 127);
        return norm(fn(ctx(asRoot), args.slice(1), stdin, name));
    }

    function redirect(target, append, lines, root) {
        const c = ctx(root);
        const path = c.path(target);
        if (path === "/dev/null") return null;
        if (!c.canWrite(path)) return `bash: ${target}: Permission denied`;
        const prev = append ? fs.read(path) || "" : "";
        const err = fs.write(path, prev + lines.join("\n") + (lines.length ? "\n" : ""));
        return err ? `bash: ${target}: ${err}` : null;
    }

    function runPipeline(tokens, root, stdin0 = null) {
        let redir = null;
        const idx = tokens.findIndex(t => t.op && (t.v === ">" || t.v === ">>"));
        if (idx >= 0) {
            redir = {append: tokens[idx].v === ">>", target: tokens[idx + 1]?.v};
            tokens = [...tokens.slice(0, idx), ...tokens.slice(idx + 2)];
            if (!redir.target) return fail("bash: syntax error near unexpected token `newline'", 2);
        }
        const {groups} = splitOn(tokens, ["|"]);
        let stdin = stdin0, res = {out: [], code: 0};
        for (let i = 0; i < groups.length; i++) {
            if (!groups[i].length) return fail("bash: syntax error near unexpected token `|'", 2);
            res = runStage(groups[i], stdin, root);
            if (res.ask || res.editor || res.nest) return res;
            stdin = res.out.map(l => (typeof l === "string" ? l : l.text));
        }
        if (redir) {
            const err = redirect(redir.target, redir.append, res.out.map(l => (typeof l === "string" ? l : l.text)), root);
            return err ? fail(err) : {...res, out: []};
        }
        return res;
    }

    function runLine(line, root = false) {
        let tokens = expand(tokenize(line));
        const hd = tokens.findIndex(t => t.op && t.v === "<<");
        if (hd >= 0) {
            const term = tokens[hd + 1]?.v;
            if (!term) return fail("bash: syntax error near unexpected token `newline'", 2);
            const rest = [...tokens.slice(0, hd), ...tokens.slice(hd + 2)];
            sess.heredoc = {term, lines: [], tokens: rest, root};
            return {out: [], code: 0};
        }
        const {groups, seps} = splitOn(tokens, ["&&", ";", "||"]);
        const out = [];
        let last = {out: [], code: 0};
        for (let i = 0; i < groups.length; i++) {
            if (!groups[i].length) continue;
            if (i > 0 && seps[i - 1] === "&&" && last.code !== 0) continue;
            if (i > 0 && seps[i - 1] === "||" && last.code === 0) continue;
            last = runPipeline(groups[i], root);
            out.push(...last.out);
            if (last.ask || last.editor || last.nest || last.logout || sess.closed || !sess.user) break;
        }
        return {...last, out};
    }

    function needsSudoPw(line) {
        if (sess.user === "root" || sess.sudoOk) return false;
        const acct = account(sess.user);
        return !!acct?.sudo && tokenize(line).some((t, i, all) => !t.op && t.v === "sudo" && (i === 0 || all[i - 1].op));
    }

    function welcome(name) {
        const ip = nics(dev).find(p => p.l3.ip)?.l3.ip;
        const root = os().mounts?.find(m => m.mount === "/");
        return [`Welcome to ${DISTRO.pretty} (GNU/Linux ${DISTRO.kernel} x86_64)`, "",
            `  System load:  0.08               Memory usage: ${Math.round((0.4 / dev.hw.ramGB) * 100) + 3}%`,
            `  Usage of /:   ${root ? `${((root.usedGB / root.sizeGB) * 100).toFixed(1)}% of ${root.sizeGB.toFixed(2)}GB` : "n/a"}   IPv4 address: ${ip || "(none)"}`, "",
            ...(name === "root" ? [] : [`Last login: ${sess.remote ? `from ${sess.remote}` : "on tty1"}`])];
    }

    function finishLogin(name) {
        sess.user = name; sess.loginName = name; sess.stack = []; sess.sudoOk = false;
        sess.cwd = fs.isDir(homeOf(name)) ? homeOf(name) : "/";
        authlog(lab, dev, sess.remote ? "sshd" : "login", sess.remote ? `Accepted password for ${name} from ${sess.remote} port 51122 ssh2` : `pam_unix(login:session): session opened for user ${name}`);
        return {out: welcome(name), code: 0};
    }

    function changeExpired(acct) {
        const askNew = () => ({out: [], ask: {prompt: "New password: ", secret: true, then: p1 => ({out: [], ask: {prompt: "Retype new password: ", secret: true, then: p2 => {
            if (p1 !== p2) return {out: ["Sorry, passwords do not match."], ask: askNew().ask};
            if (p1.length < 8) return {out: ["BAD PASSWORD: The password is shorter than 8 characters"], ask: askNew().ask};
            if (p1 === acct.pass) return {out: ["Password unchanged"], ask: askNew().ask};
            acct.pass = p1; acct.expired = false;
            lab.changed("server", {dev: dev.id});
            return {out: ["passwd: password updated successfully", ...finishLogin(acct.name).out], code: 0};
        }}})}});
        return {out: ["You are required to change your password immediately (administrator enforced).", `Changing password for ${acct.name}.`], ask: {prompt: "Current password: ", secret: true, then: cur => (cur === acct.pass ? askNew() : {out: ["passwd: Authentication token manipulation error"], code: 1})}};
    }

    function tryLogin(name, pass) {
        const acct = account(name);
        if (!acct || acct.pass === null || acct.pass === undefined || acct.pass !== pass || acct.locked) {
            authlog(lab, dev, sess.remote ? "sshd" : "login", `FAILED LOGIN for '${name}'${sess.remote ? ` from ${sess.remote}` : " on tty1"}: authentication failure`);
            return fail(sess.remote ? "Permission denied, please try again." : ["", "Login incorrect"]);
        }
        if (acct.expired) return changeExpired(acct);
        return finishLogin(name);
    }

    function loginStep(line) {
        if (live()) return finishLogin("root");
        const name = line.trim();
        if (!name) return {out: [], code: 0};
        return {out: [], ask: {prompt: "Password: ", secret: true, then: pass => tryLogin(name, pass)}};
    }

    function sync() {
        if (dev.os.state !== "running" || dev.os.distro === "vhost" && !live()) { sess.user = null; sess.ask = null; sess.nested = null; sess.heredoc = null; return false; }
        if (sess.bootId !== dev.os.bootId) {
            Object.assign(sess, {user: null, stack: [], cwd: "/", sudoOk: false, ask: null, nested: null, heredoc: null, chroot: false, bootId: dev.os.bootId});
            if (sess.remote) sess.closed = true;
        }
        if (live() && !sess.user) { sess.user = "root"; sess.cwd = "/root"; }
        return true;
    }

    function finish(res) {
        res = norm(res);
        refreshPages(lab, dev);                                         // əmr index.html-i dəyişibsə, veb-server yeni məzmunu verir
        if (res.ask) sess.ask = res.ask;
        if (res.nest) sess.nested = res.nest;
        const out = {lines: res.out};
        if (res.clear) out.clear = true;
        if (res.ask?.secret || (sess.nested && res.secret)) out.secret = true;
        if (res.editor) out.editor = {...res.editor, write: (path, text) => api.writeFile(path, text)};   // iç-içə ssh-da fayl məhz bu serverdə yazılır
        if (sess.closed) out.closed = true;
        return out;
    }

    const api = {
        kind: "linux",
        get user() { return sess.user; },
        get closed() { return sess.closed; },
        banner() {
            if (!sync()) return [];
            if (live()) return ["Rescue Live 24 — recovery environment (tty1)", "Type 'cat /root/README.txt' for help.", ""];
            return sess.remote ? [] : [`${DISTRO.pretty} ${hostname()} tty1`, ""];
        },
        prompt() {
            if (!sync()) return "";
            if (sess.nested) return sess.nested.prompt();
            if (sess.heredoc) return "> ";
            if (sess.ask) return sess.ask.prompt;
            if (!sess.user) return `${hostname()} login: `;
            const home = homeOf(sess.user);
            const where = sess.cwd === home ? "~" : sess.cwd.startsWith(home + "/") ? "~" + sess.cwd.slice(home.length) : sess.cwd;
            return `${sess.user}@${hostname()}:${where}${sess.user === "root" ? "#" : "$"} `;
        },
        exec(line) {
            line = String(line ?? "");
            if (!sync()) return {lines: []};
            if (sess.nested) {
                const res = sess.nested.exec(line) || {lines: []};
                const p = sess.nested.closed ? "" : sess.nested.prompt?.() || "";
                const foreignExit = !("closed" in sess.nested) && /^(exit|logout|quit)$/.test(line.trim()) && !/\(config/.test(p);
                if (sess.nested.closed || foreignExit) {
                    const host = sess.nestedHost || "remote host";
                    sess.nested = null;
                    return {lines: [...(res.lines || []), `Connection to ${host} closed.`]};
                }
                return res;
            }
            if (sess.heredoc) {
                const hd = sess.heredoc;
                if (line.trim() !== hd.term) { hd.lines.push(line); return {lines: []}; }
                sess.heredoc = null;
                return finish(runPipeline(hd.tokens, hd.root, hd.lines));
            }
            if (sess.ask) {
                const ask = sess.ask;
                sess.ask = null;
                return finish(ask.then(line));
            }
            if (!sess.user) return finish(loginStep(line));
            if (!line.trim() || line.trim().startsWith("#")) return {lines: []};
            sess.history.push(line);
            if (needsSudoPw(line)) {
                let tries = 0;
                const ask = () => ({prompt: `[sudo] password for ${sess.user}: `, secret: true, then: pw => {
                    if (pw === account(sess.user).pass) { sess.sudoOk = true; return runLine(line); }
                    authlog(lab, dev, "sudo", `pam_unix(sudo:auth): authentication failure; user=${sess.user}`);
                    return ++tries >= 3 ? fail("sudo: 3 incorrect password attempts") : {out: ["Sorry, try again."], ask: ask()};
                }});
                return finish({out: [], ask: ask()});
            }
            return finish(runLine(line));
        },
        complete(line) {
            if (!sync() || !sess.user || sess.ask || sess.nested) return {line, options: []};
            const m = /^(.*?)(\S*)$/.exec(line);
            const head = m[1], word = m[2];
            let options;
            if (!head.trim() || /(\||&&|;|sudo)\s*$/.test(head)) options = Object.keys(COMMANDS).filter(k => k.startsWith(word)).sort();
            else {
                const abs = normPath(sess.cwd, word || ".", homeOf(sess.user));
                const dir = word.endsWith("/") || !word ? abs : dirname(abs), pre = word.endsWith("/") || !word ? "" : basename(abs);
                const base = word.slice(0, word.length - pre.length);
                options = fs.isDir(dir) ? fs.list(dir).filter(e => e.name.startsWith(pre)).map(e => base + e.name + (e.dir ? "/" : "")) : [];
            }
            if (options.length === 1) return {line: head + options[0] + (options[0].endsWith("/") ? "" : " "), options: []};
            let common = options[0] || word;
            for (const o of options) while (!o.startsWith(common)) common = common.slice(0, -1);
            return {line: head + (common.length > word.length ? common : word), options};
        },
        /** Redaktorun (nano) yadda saxlaması. → null | səhv mətni */
        writeFile(path, text) {
            if (!sync() || !sess.user) return "session closed";
            const c = ctx(sess.editRoot || false);
            if (!c.canWrite(path)) return `Error writing ${path}: Permission denied`;
            const err = fs.write(path, text.endsWith("\n") || !text ? text : text + "\n");
            if (!err) { refreshPages(lab, dev); lab.changed("server", {dev: dev.id, file: path}); }
            return err ? `Error writing ${path}: ${err}` : null;
        },
        /** Başsız: parolsuz daxil ol (ssenari solve() / testlər). */
        loginAs(name = "root") { sync(); sess.ask = null; if (name !== "root" && !account(name)) return false; finishLogin(name); if (name !== "root") sess.sudoOk = true; return true; },
        _sess: sess, _logout() { if (sess.stack.length) { const prev = sess.stack.pop(); sess.user = prev.user; sess.cwd = prev.cwd; return false; } sess.user = null; sess.sudoOk = false; if (sess.remote) sess.closed = true; return true; },
    };
    sess.api = api;
    if (opts.remote && opts.user) {
        // ssh ilə gələn sessiya: konsol «login:» mərhələsi yoxdur, yalnız parol soruşulur
        let tries = 0;
        const ask = () => ({prompt: `${opts.user}@${opts.host || hostname()}'s password: `, secret: true, then: pw => {
            const res = tryLogin(opts.user, pw);
            if (sess.user || res.ask) return res;
            if (++tries >= 3) { sess.closed = true; return fail(`${opts.user}@${opts.host || hostname()}: Permission denied (publickey,password).`); }
            return {out: res.out, ask: ask()};
        }});
        sess.ask = ask();
    }
    return api;
}
