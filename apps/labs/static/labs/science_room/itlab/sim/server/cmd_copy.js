// SERVER — Linux qabığı: serverlər arasında köçürmə və müqayisə (rsync, scp, diff). Uzaq tərəf `istifadəçi@host:yol`
// şəklindədir, SSH portu ilə gedir: port bağlıdırsa və ya xidmət dayanıbsa, real əmrdəki kimi səhv qaytarır. Root-un
// /root/.ssh/id_ed25519.pub açarı qarşı tərəfin authorized_keys faylındadırsa, parol soruşulmur.
import {makeFs, normPath, dirname, basename} from "./fs.js";
import {parseArgs} from "./cmd_files.js";
import {lookup, tcpConnect} from "./cmd_net.js";
import {sshdConf} from "./svcconf.js";
import {authlog} from "./services.js";
import {isHostDev, nics} from "./util.js";

const fail = (msg, code = 1) => ({out: [].concat(msg), code});
const CONN = {refused: "Connection refused", timeout: "Connection timed out", noroute: "No route to host", unreach: "Network is unreachable"};
const join = (dir, name) => `${dir === "/" ? "" : dir}/${name}`;

const pubkey = c => (c.root ? String(c.fs.read("/root/.ssh/id_ed25519.pub") || "").trim() : "");
/** Root-un açarı qarşı tərəfdə tanınırmı (parolsuz giriş). */
export function keyOk(c, target, user) {
    const key = pubkey(c);
    return !!key && String(target.os.files[`/home/${user}/.ssh/authorized_keys`] || "").split("\n").some(l => l.trim() === key);
}

function side(c, arg) {
    const m = /^(?:([a-z_][a-z0-9_-]*)@)?([A-Za-z0-9][\w.-]*):(.*)$/.exec(arg);
    if (!m || arg.startsWith("/")) return {local: true, fs: c.fs, path: c.path(arg), slash: arg.endsWith("/"), canRead: c.canRead, canWrite: c.canWrite, dev: c.dev, raw: arg};
    return {local: false, user: m[1] || c.user, host: m[2], rel: m[3], raw: arg};
}
/** Uzaq tərəfi açır. → {err} | tamamlanmış tərəf */
function dial(c, s) {
    const res = lookup(c, s.host);
    if (res.error) return {err: `ssh: Could not resolve hostname ${s.host}: Name or service not known`};
    const t = tcpConnect(c, res.ip, 22);
    if (!t.ok) return {err: `ssh: connect to host ${s.host} port 22: ${CONN[t.kind]}`};
    const dev = t.dev;
    if (!dev || !isHostDev(dev) || dev.os?.distro !== "linux") return {err: `ssh: connect to host ${s.host} port 22: Connection refused`};
    const acct = dev.os.users.find(u => u.name === s.user);
    const home = acct?.home || `/home/${s.user}`;
    const path = normPath(home, s.rel || ".", home), fs = makeFs(c.lab, dev, {});
    const mine = p => p === home || p.startsWith(home + "/") || p === "/tmp" || p.startsWith("/tmp/");
    return {...s, fs, dev, acct, path, slash: s.rel === "" || s.rel.endsWith("/"), canRead: p => mine(p) || !fs.rootOnly(p), canWrite: mine};
}
function mkdirs(fs, path) {
    if (fs.isDir(path)) return null;
    return mkdirs(fs, dirname(path)) || fs.mkdir(path);
}

function transfer(c, name, sources, dst, {recursive, remove, verbose, dry}) {
    const out = [], errs = [], keep = new Set(), roots = [];
    let count = 0, bytes = 0;
    const put = (src, from, to) => {
        keep.add(to);
        const text = src.fs.read(from) ?? "", same = dst.fs.isFile(to) && dst.fs.read(to) === text;
        if (name === "rsync" && same) return;
        if (!dry) {
            const err = dst.canWrite(to) ? mkdirs(dst.fs, dirname(to)) || dst.fs.write(to, text) : "Permission denied";
            if (err) { errs.push(name === "rsync" ? `rsync: [receiver] mkstemp "${to}" failed: ${err}` : `scp: ${to}: ${err}`); return; }
        }
        count++; bytes += text.length;
        if (verbose) out.push(to.startsWith(dst.path + "/") ? to.slice(dst.path.length + 1) : basename(to));
    };
    for (const src of sources) {
        if (!src.fs.exists(src.path)) { errs.push(name === "rsync" ? `rsync: [sender] link_stat "${src.path}" failed: No such file or directory (2)` : `scp: ${src.raw}: No such file or directory`); continue; }
        if (!src.canRead(src.path)) { errs.push(`${name}: ${src.path}: Permission denied`); continue; }
        if (!src.fs.isDir(src.path)) { put(src, src.path, dst.fs.isDir(dst.path) || dst.slash ? join(dst.path, basename(src.path)) : dst.path); continue; }
        if (!recursive) { out.push(name === "rsync" ? `skipping directory ${basename(src.path)}` : `scp: ${src.raw}: not a regular file`); continue; }
        // rsync: «qovluq/» — içindəkilər, «qovluq» — qovluğun özü; scp -r — hədəf varsa, qovluğun özü
        const root = (name === "rsync" ? src.slash : !dst.fs.isDir(dst.path)) ? dst.path : join(dst.path, basename(src.path));
        roots.push(root);
        if (!dry && dst.canWrite(root)) { const err = mkdirs(dst.fs, root); if (err) errs.push(`${name}: mkdir "${root}" failed: ${err}`); }
        for (const f of src.fs.walk(src.path)) put(src, f, root + f.slice(src.path === "/" ? 0 : src.path.length));
    }
    if (remove) for (const root of roots) for (const f of dst.fs.walk(root)) if (!keep.has(f) && dst.canWrite(f)) { out.push(`deleting ${f.slice(root.length + 1)}`); if (!dry) dst.fs.remove(f); }
    if (name === "rsync") {
        if (verbose) out.unshift("sending incremental file list");
        if (verbose) out.push("", `sent ${bytes + 214} bytes  received ${count * 19 + 35} bytes`, `total size is ${bytes}  files transferred: ${count}${dry ? " (DRY RUN)" : ""}`);
        if (errs.length) errs.push("rsync error: some files/attrs were not transferred (see previous errors) (code 23)");
    } else out.push(...(count ? [`${count} file(s) copied, ${bytes} bytes`] : []));
    // haradan hara köçürülüb — bərpa təlimi kimi tapşırıqlar mənbəyi buradan bilir
    if (!dry && !errs.length) dst.dev.os.copies = [...(dst.dev.os.copies || []), ...sources.map(x => ({from: x.dev.id, src: x.path, to: dst.path}))].slice(-20);
    for (const d of new Set([dst.dev, c.dev])) c.lab.changed("server", {dev: d.id, copy: true});
    return {out: [...out, ...errs], code: errs.length ? 23 : 0};
}

function copy(c, args, stdin, name) {
    const {flags, pos} = parseArgs(args, name === "scp" ? "Pio" : "e");
    if (pos.length < 2) return fail(name === "scp" ? "usage: scp [-r] source ... target" : "usage: rsync [-avn] [--delete] SRC... DEST   (uzaq tərəf: istifadəçi@host:yol)");
    const all = pos.map(a => side(c, a)), remotes = all.filter(s => !s.local);
    if (remotes.length && all[all.length - 1].local === false && remotes.length > 1) return fail("The source and destination cannot both be remote.");
    const opts = {recursive: flags.has("r") || flags.has("a") || flags.has("recursive") || flags.has("archive"), remove: flags.has("delete"), verbose: flags.has("v") || flags.has("verbose"), dry: flags.has("n") || flags.has("dry-run")};
    const go = list => transfer(c, name, list.slice(0, -1), list[list.length - 1], opts);
    if (!remotes.length) return go(all);
    const opened = [];
    for (const s of all) {
        if (s.local) { opened.push(s); continue; }
        const d = dial(c, s);
        if (d.err) return fail([d.err, ...(name === "rsync" ? ["rsync: connection unexpectedly closed (0 bytes received so far) [sender]", "rsync error: unexplained error (code 255)"] : ["scp: Connection closed"])], 255);
        opened.push(d);
    }
    return signIn(c, opened.find(s => !s.local), () => go(opened));
}

/** Uzaq tərəfə giriş: açar tanınırsa dərhal, yoxsa parolla (3 cəhd); alınanda then() icra olunur. */
function signIn(c, r, then) {
    const from = nics(c.dev).find(p => p.l3.ip)?.l3.ip || "127.0.0.1";
    const log = how => authlog(c.lab, r.dev, "sshd", `Accepted ${how} for ${r.user} from ${from} port 51140 ssh2`);
    if (r.acct && !r.acct.locked && keyOk(c, r.dev, r.user)) { log("publickey"); return then(); }
    if (!sshdConf(r.dev.os.files).passAuth || r.user === "root") return fail(`${r.user}@${r.host}: Permission denied (publickey).`, 255);
    let tries = 0;
    const ask = () => ({prompt: `${r.user}@${r.host}'s password: `, secret: true, then: pw => {
        if (r.acct && !r.acct.locked && r.acct.pass && r.acct.pass === pw) { log("password"); return then(); }
        authlog(c.lab, r.dev, "sshd", `Failed password for ${r.user} from ${from} port 51140 ssh2`);
        return ++tries >= 3 ? fail(`${r.user}@${r.host}: Permission denied (publickey,password).`, 255) : {out: ["Permission denied, please try again."], ask: ask()};
    }});
    return {out: [], code: 0, ask: ask()};
}

/** ssh-copy-id istifadəçi@host — root-un açıq açarını qarşı tərəfin authorized_keys faylına əlavə edir. */
function copyId(c, args) {
    const target = args.filter(a => !a.startsWith("-")).pop();
    if (!target) return fail("Usage: ssh-copy-id [user@]hostname");
    const key = pubkey(c);
    if (!key) return fail(c.root ? "/usr/bin/ssh-copy-id: ERROR: No identities found" : "/usr/bin/ssh-copy-id: ERROR: açar root hesabındadır — əvvəl «sudo -i»");
    const r = dial(c, side(c, `${target}:`));
    if (r.err) return fail(`/usr/bin/ssh-copy-id: ERROR: ${r.err}`);
    if (r.acct && keyOk(c, r.dev, r.user)) return ["/usr/bin/ssh-copy-id: WARNING: All keys were skipped because they already exist on the remote system."];
    return signIn(c, r, () => {
        const file = join(r.acct.home || `/home/${r.user}`, ".ssh/authorized_keys"), old = r.fs.read(file) || "";
        const err = mkdirs(r.fs, dirname(file)) || r.fs.write(file, `${old}${old && !old.endsWith("\n") ? "\n" : ""}${key}\n`);
        if (err) return fail(`ssh-copy-id: ${err}`);
        c.lab.changed("server", {dev: r.dev.id, copy: true});
        return {out: ["Number of key(s) added: 1", "", `Now try logging into the machine, with:   "ssh '${target}'"`], code: 0};
    });
}

const rows = text => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));
function diffFiles(a, b) {
    const A = rows(a), B = rows(b), out = [];
    let s = 0, ea = A.length, eb = B.length;
    while (s < ea && s < eb && A[s] === B[s]) s++;
    while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
    const span = (x, y) => (y - x > 1 ? `${x + 1},${y}` : `${y > x ? x + 1 : x}`);
    out.push(`${span(s, ea)}${ea === s ? "a" : eb === s ? "d" : "c"}${span(s, eb)}`, ...A.slice(s, ea).map(l => `< ${l}`), ...(ea > s && eb > s ? ["---"] : []), ...B.slice(s, eb).map(l => `> ${l}`));
    return out;
}
function diff(c, args) {
    const {flags, pos} = parseArgs(args);
    if (pos.length !== 2) return fail("diff: usage: diff [-rq] FILE1 FILE2", 2);
    const [a, b] = pos.map(p => c.path(p));
    for (const [i, p] of [a, b].entries()) {
        if (!c.fs.exists(p)) return fail(`diff: ${pos[i]}: No such file or directory`, 2);
        if (!c.canRead(p)) return fail(`diff: ${pos[i]}: Permission denied`, 2);
    }
    if (c.fs.isFile(a) && c.fs.isFile(b)) {
        const [x, y] = [c.fs.read(a) ?? "", c.fs.read(b) ?? ""];
        return x === y ? [] : {out: flags.has("q") ? [`Files ${pos[0]} and ${pos[1]} differ`] : diffFiles(x, y), code: 1};
    }
    if (!c.fs.isDir(a) || !c.fs.isDir(b)) return fail("diff: bir tərəf fayl, o biri qovluqdur", 2);
    const names = dir => c.fs.walk(dir).map(f => f.slice(dir === "/" ? 1 : dir.length + 1)).filter(n => flags.has("r") || !n.includes("/"));
    const inA = new Set(names(a)), inB = new Set(names(b)), out = [];
    for (const n of [...new Set([...inA, ...inB])].sort()) {
        if (!inB.has(n)) out.push(`Only in ${pos[0]}: ${n}`);
        else if (!inA.has(n)) out.push(`Only in ${pos[1]}: ${n}`);
        else {
            const [x, y] = [c.fs.read(join(a, n)) ?? "", c.fs.read(join(b, n)) ?? ""];
            if (x !== y) out.push(...(flags.has("q") ? [`Files ${join(pos[0], n)} and ${join(pos[1], n)} differ`] : [`diff -r ${join(pos[0], n)} ${join(pos[1], n)}`, ...diffFiles(x, y)]));
        }
    }
    return {out, code: out.length ? 1 : 0};
}

export const COPY_CMDS = {rsync: copy, scp: copy, "ssh-copy-id": copyId, diff};
