// SERVER — Linux qabığı: fayl əmrləri (ls cd pwd cat less head tail grep echo touch mkdir rm cp mv nano write tee
// wc sort uniq find du sed truncate chmod chown which tree).
import {dirname, basename} from "./fs.js";

/** "-la" → flags {l,a}; "--help" → long; qalanı mövqe arqumentləri. */
export function parseArgs(args, valued = "") {
    const flags = new Set(), pos = [], vals = {};
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a.startsWith("--") && a.length > 2) flags.add(a.slice(2));
        else if (/^-[A-Za-z]/.test(a)) {
            for (let j = 1; j < a.length; j++) {
                const ch = a[j];
                if (valued.includes(ch)) { vals[ch] = a.slice(j + 1) || args[++i]; break; }
                flags.add(ch);
            }
        } else if (/^-\d+$/.test(a)) vals.n = a.slice(1);
        else pos.push(a);
    }
    return {flags, pos, vals};
}
const fail = (msg, code = 1) => ({out: [].concat(msg), code});
const lines = text => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));

function readFile(c, cmd, arg) {
    const p = c.path(arg);
    if (c.fs.isDir(p)) return {err: `${cmd}: ${arg}: Is a directory`};
    if (!c.fs.isFile(p)) return {err: `${cmd}: ${arg}: No such file or directory`};
    if (!c.canRead(p)) return {err: `${cmd}: ${arg}: Permission denied`};
    return {text: c.fs.read(p), path: p};
}
function inputs(c, cmd, pos, stdin) {
    if (!pos.length) return {rows: stdin || [], errs: []};
    const rows = [], errs = [];
    for (const a of pos) { const r = readFile(c, cmd, a); if (r.err) errs.push(r.err); else rows.push(...lines(r.text)); }
    return {rows, errs};
}
function writeTo(c, cmd, arg, text) {
    const p = c.path(arg);
    if (!c.canWrite(p)) return `${cmd}: ${arg}: Permission denied`;
    const err = c.fs.write(p, text);
    if (!err) c.lab.changed("server", {dev: c.dev.id, file: p});
    return err ? `${cmd}: ${arg}: ${err}` : null;
}
const owner = (c, p) => (p.startsWith("/home/") ? p.split("/")[2] : "root");
const sizeText = (n, h) => (h ? (n >= 1073741824 ? `${(n / 1073741824).toFixed(n >= 10737418240 ? 0 : 1)}G` : n >= 1048576 ? `${(n / 1048576).toFixed(1)}M` : n >= 1024 ? `${(n / 1024).toFixed(1)}K` : String(n)) : String(n));

function ls(c, args) {
    const {flags, pos} = parseArgs(args);
    const out = [], errs = [];
    const targets = pos.length ? pos : ["."];
    const fmt = (dir, e) => {
        if (!flags.has("l")) return e.name + (flags.has("F") && e.dir ? "/" : "");
        const full = `${dir === "/" ? "" : dir}/${e.name}`;
        const own = owner(c, full);
        return `${e.dir ? "drwxr-xr-x" : c.fs.rootOnly(full) ? "-rw-r-----" : "-rw-r--r--"} ${e.dir ? 2 : 1} ${own.padEnd(8)} ${own.padEnd(8)} ${sizeText(e.dir ? 4096 : c.fs.size(full), flags.has("h")).padStart(8)} Dec  4 09:00 ${e.name}`;
    };
    for (const t of targets) {
        const p = c.path(t);
        if (c.fs.isFile(p)) { out.push(fmt(dirname(p), {name: flags.has("l") ? basename(p) : t, dir: false})); continue; }
        if (!c.fs.isDir(p)) { errs.push(`ls: cannot access '${t}': No such file or directory`); continue; }
        if (!c.canRead(p)) { errs.push(`ls: cannot open directory '${t}': Permission denied`); continue; }
        if (targets.length > 1) out.push(`${t}:`);
        const entries = c.fs.list(p).filter(e => flags.has("a") || flags.has("A") || !e.name.startsWith("."));
        if (flags.has("l")) { out.push(`total ${entries.length * 4}`, ...entries.map(e => fmt(p, e))); }
        else if (entries.length) out.push(entries.map(e => fmt(p, e)).join("  "));
    }
    return {out: [...errs, ...out], code: errs.length ? 2 : 0};
}

function grep(c, args, stdin) {
    const {flags, pos} = parseArgs(args, "e");
    const pat = pos.shift();
    if (pat === undefined) return fail("Usage: grep [OPTION]... PATTERNS [FILE]...", 2);
    let re;
    try { re = new RegExp(flags.has("F") ? pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : pat, flags.has("i") ? "i" : ""); } catch (err) { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags.has("i") ? "i" : ""); }
    const out = [], errs = [];
    const scan = (rows, label) => {
        let n = 0;
        rows.forEach((row, i) => {
            if (re.test(row) === flags.has("v")) return;
            n++;
            if (!flags.has("c") && !flags.has("q") && !flags.has("l")) out.push(`${label ? label + ":" : ""}${flags.has("n") ? i + 1 + ":" : ""}${row}`);
        });
        if (flags.has("c")) out.push(`${label ? label + ":" : ""}${n}`);
        if (flags.has("l") && n && label) out.push(label);
        return n;
    };
    let total = 0;
    if (!pos.length) total = scan(stdin || [], "");
    else {
        const files = [];
        for (const a of pos) {
            const p = c.path(a);
            if (c.fs.isDir(p)) { if (flags.has("r") || flags.has("R")) files.push(...c.fs.walk(p).map(f => ({p: f, label: f}))); else errs.push(`grep: ${a}: Is a directory`); }
            else if (!c.fs.isFile(p)) errs.push(`grep: ${a}: No such file or directory`);
            else files.push({p, label: a});
        }
        const many = files.length > 1 || flags.has("r") || flags.has("R");
        for (const f of files) {
            if (!c.canRead(f.p)) { errs.push(`grep: ${f.label}: Permission denied`); continue; }
            total += scan(lines(c.fs.read(f.p) || ""), many || flags.has("l") ? f.label : "");
        }
    }
    return {out: [...errs, ...out], code: total ? 0 : 1};
}

function headTail(c, args, stdin, name) {
    const {pos, vals, flags} = parseArgs(args, "nc");
    const n = Math.max(0, parseInt(vals.n ?? "10", 10) || 0);
    const {rows, errs} = inputs(c, name, pos, stdin);
    const out = name === "head" ? rows.slice(0, n) : n ? rows.slice(-n) : [];
    if (flags.has("f")) out.push({text: "(tail -f: yeni sətirlər gözlənilir — Ctrl+C ilə çıxın)", cls: "dim"});
    return {out: [...errs, ...out], code: errs.length ? 1 : 0};
}

function rm(c, args) {
    const {flags, pos} = parseArgs(args);
    if (!pos.length) return fail("rm: missing operand");
    const errs = [];
    for (const a of pos) {
        const p = c.path(a);
        if (!c.fs.exists(p)) { if (!flags.has("f")) errs.push(`rm: cannot remove '${a}': No such file or directory`); continue; }
        if (!c.canWrite(p)) { errs.push(`rm: cannot remove '${a}': Permission denied`); continue; }
        if (p === "/" && !flags.has("no-preserve-root")) { errs.push("rm: it is dangerous to operate recursively on '/'", "rm: use --no-preserve-root to override this failsafe"); continue; }
        const err = c.fs.remove(p, flags.has("r") || flags.has("R"));
        if (err) errs.push(`rm: cannot remove '${a}': ${err}`);
    }
    c.lab.changed("server", {dev: c.dev.id});
    return {out: errs, code: errs.length ? 1 : 0};
}

function copyMove(c, args, stdin, name) {
    const {flags, pos} = parseArgs(args);
    if (pos.length < 2) return fail(`${name}: missing destination file operand after '${pos[0] || ""}'`);
    const dstArg = pos.pop();
    let dst = c.path(dstArg);
    const errs = [];
    for (const a of pos) {
        const src = c.path(a);
        if (!c.fs.exists(src)) { errs.push(`${name}: cannot stat '${a}': No such file or directory`); continue; }
        if (!c.canRead(src)) { errs.push(`${name}: cannot open '${a}' for reading: Permission denied`); continue; }
        const target = c.fs.isDir(dst) ? `${dst === "/" ? "" : dst}/${basename(src)}` : dst;
        if (!c.canWrite(target) || (name === "mv" && !c.canWrite(src))) { errs.push(`${name}: cannot ${name === "mv" ? "move" : "create regular file"} '${dstArg}': Permission denied`); continue; }
        if (c.fs.isDir(src)) {
            if (name === "cp" && !flags.has("r") && !flags.has("R") && !flags.has("a")) { errs.push(`cp: -r not specified; omitting directory '${a}'`); continue; }
            c.fs.mkdir(target);
            for (const f of c.fs.walk(src)) { const e = c.fs.write(target + f.slice(src.length), c.fs.read(f) || ""); if (e) { c.fs.mkdir(dirname(target + f.slice(src.length))); c.fs.write(target + f.slice(src.length), c.fs.read(f) || ""); } }
            if (name === "mv") c.fs.remove(src, true);
        } else {
            const big = c.os.big?.[src];
            const e = c.fs.write(target, c.fs.read(src) || "");
            if (e) { errs.push(`${name}: cannot create regular file '${dstArg}': ${e}`); continue; }
            if (name === "mv") { c.fs.remove(src); if (big !== undefined) c.os.big[target] = big; }
        }
    }
    c.lab.changed("server", {dev: c.dev.id});
    return {out: errs, code: errs.length ? 1 : 0};
}

function sed(c, args, stdin) {
    const {flags, pos} = parseArgs(args, "e");
    const expr = pos.shift();
    const m = /^s(.)(.*?)\1(.*?)\1([gi]*)$/.exec(expr || "");
    if (!m) return fail(`sed: -e expression #1, char ${String(expr || "").length}: unknown command or unsupported expression (only s/old/new/[g] is supported)`);
    let re;
    try { re = new RegExp(m[2], m[4].includes("g") ? "g" + (m[4].includes("i") ? "i" : "") : m[4].includes("i") ? "i" : ""); } catch (err) { return fail(`sed: -e expression #1: Invalid regular expression`); }
    const rep = m[3].replace(/\\([1-9])/g, "$$$1").replace(/&/g, "$$&").replace(/\\t/g, "\t").replace(/\\n/g, "\n");
    if (!pos.length) return (stdin || []).map(row => row.replace(re, rep));
    const out = [];
    for (const a of pos) {
        const r = readFile(c, "sed", a);
        if (r.err) return fail(r.err.replace("sed: ", "sed: can't read "));
        const next = lines(r.text).map(row => row.replace(re, rep));
        if (flags.has("i")) { const e = writeTo(c, "sed", a, next.join("\n") + "\n"); if (e) return fail(e.replace(`sed: ${a}:`, `sed: couldn't open temporary file ${a}:`)); }
        else out.push(...next);
    }
    return out;
}

function find(c, args) {
    const start = args[0] && !args[0].startsWith("-") ? args[0] : ".";
    const ni = args.indexOf("-name"), ti = args.indexOf("-type");
    const pat = ni >= 0 ? args[ni + 1] : null;
    const re = pat ? new RegExp("^" + pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$") : null;
    const root = c.path(start);
    if (!c.fs.exists(root)) return fail(`find: '${start}': No such file or directory`);
    const show = p => (start.startsWith("/") ? p : start === "." ? "." + p.slice(root.length === 1 ? 0 : root.length) : start + p.slice(root.length));
    const dirs = new Set();
    const files = c.fs.isFile(root) ? [root] : c.fs.walk(root);
    for (const f of files) { let d = dirname(f); while (d.length >= root.length && d !== "/") { dirs.add(d); d = dirname(d); } }
    const all = [...(ti >= 0 && args[ti + 1] === "f" ? [] : [...dirs]), ...(ti >= 0 && args[ti + 1] === "d" ? [] : files)].sort();
    return all.filter(p => !re || re.test(basename(p))).filter(p => c.canRead(p)).map(show);
}

function du(c, args) {
    const {flags, pos} = parseArgs(args, "d");
    const out = [];
    for (const a of pos.length ? pos : ["."]) {
        const p = c.path(a);
        if (!c.fs.exists(p)) { out.push(`du: cannot access '${a}': No such file or directory`); continue; }
        const files = c.fs.isFile(p) ? [p] : c.fs.walk(p);
        const total = files.reduce((sum, f) => sum + c.fs.size(f), 0) + 4096;
        out.push(`${flags.has("h") ? sizeText(total, true) : Math.ceil(total / 1024)}\t${a}`);
    }
    return out;
}

function editor(c, args, stdin, name) {
    const {pos} = parseArgs(args);
    if (!pos.length) return fail(`${name}: fayl adı tələb olunur — məsələn: ${name} /etc/hostname`);
    const p = c.path(pos[0]);
    if (c.fs.isDir(p)) return fail(`${name}: ${pos[0]}: Is a directory`);
    if (c.fs.isFile(p) && !c.canRead(p)) return fail(`[ Error reading ${pos[0]}: Permission denied ]`);
    if (!c.fs.isDir(dirname(p))) return fail(`[ Directory '${dirname(p)}' does not exist ]`);
    c.sess.editRoot = c.root;
    return {out: [], code: 0, editor: {path: p, text: c.fs.read(p) ?? "", readonly: !c.canWrite(p), isNew: !c.fs.isFile(p), name}};
}

function tree(c, args) {
    const root = c.path(args.find(a => !a.startsWith("-")) || ".");
    if (!c.fs.isDir(root)) return fail(`${root} [error opening dir]`);
    const out = [args.find(a => !a.startsWith("-")) || "."];
    let nd = 0, nf = 0;
    const walk = (dir, pre, depth) => {
        if (depth > 4) return;
        const list = c.fs.list(dir).filter(e => !e.name.startsWith("."));
        list.forEach((e, i) => {
            const last = i === list.length - 1;
            out.push(`${pre}${last ? "└── " : "├── "}${e.name}`);
            if (e.dir) { nd++; walk(`${dir === "/" ? "" : dir}/${e.name}`, pre + (last ? "    " : "│   "), depth + 1); } else nf++;
        });
    };
    walk(root, "", 0);
    out.push("", `${nd} directories, ${nf} files`);
    return out;
}

export const FILE_CMDS = {
    pwd: c => [c.cwd],
    cd(c, args) {
        const target = args[0] === "-" ? c.sess.prev || c.cwd : args[0] || c.home;
        const p = c.path(target);
        if (c.fs.isFile(p)) return fail(`bash: cd: ${target}: Not a directory`);
        if (!c.fs.isDir(p)) return fail(`bash: cd: ${target}: No such file or directory`);
        if (!c.canRead(p)) return fail(`bash: cd: ${target}: Permission denied`);
        c.sess.prev = c.sess.cwd; c.sess.cwd = p;
        return [];
    },
    ls, ll: (c, args) => ls(c, ["-alF", ...args]), dir: ls,
    cat(c, args, stdin) {
        const {flags, pos} = parseArgs(args);
        const {rows, errs} = inputs(c, "cat", pos, stdin);
        return {out: [...errs, ...(flags.has("n") ? rows.map((r, i) => `${String(i + 1).padStart(6)}\t${r}`) : rows)], code: errs.length ? 1 : 0};
    },
    less: (c, args, stdin) => FILE_CMDS.cat(c, args.filter(a => !a.startsWith("-")), stdin),
    more: (c, args, stdin) => FILE_CMDS.cat(c, args.filter(a => !a.startsWith("-")), stdin),
    head: headTail, tail: headTail, grep, egrep: grep,
    echo(c, args) {
        let esc = false;
        while (args[0] === "-n" || args[0] === "-e" || args[0] === "-ne" || args[0] === "-en") { if (args[0].includes("e")) esc = true; args = args.slice(1); }
        let text = args.join(" ");
        if (esc) text = text.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
        return text.split("\n");
    },
    printf: (c, args) => (args[0] || "").replace(/\\n/g, "\n").replace(/%s/g, () => args.splice(1, 1)[0] ?? "").replace(/\n$/, "").split("\n"),
    touch(c, args) {
        const errs = [];
        for (const a of args.filter(x => !x.startsWith("-"))) {
            const p = c.path(a);
            if (c.fs.exists(p)) continue;
            const e = writeTo(c, "touch", a, "");
            if (e) errs.push(e.replace(`touch: ${a}:`, `touch: cannot touch '${a}':`));
        }
        return {out: errs, code: errs.length ? 1 : 0};
    },
    mkdir(c, args) {
        const {flags, pos} = parseArgs(args);
        if (!pos.length) return fail("mkdir: missing operand");
        const errs = [];
        for (const a of pos) {
            const p = c.path(a);
            if (!c.canWrite(p)) { errs.push(`mkdir: cannot create directory '${a}': Permission denied`); continue; }
            if (flags.has("p")) {
                const parts = p.split("/").filter(Boolean);
                let cur = "";
                for (const part of parts) { cur += "/" + part; if (!c.fs.exists(cur)) c.fs.mkdir(cur); }
                continue;
            }
            const e = c.fs.mkdir(p);
            if (e) errs.push(`mkdir: cannot create directory '${a}': ${e}`);
        }
        c.lab.changed("server", {dev: c.dev.id});
        return {out: errs, code: errs.length ? 1 : 0};
    },
    rmdir(c, args) {
        const errs = [];
        for (const a of args) {
            const p = c.path(a);
            if (!c.fs.isDir(p)) errs.push(`rmdir: failed to remove '${a}': No such file or directory`);
            else if (c.fs.list(p).length) errs.push(`rmdir: failed to remove '${a}': Directory not empty`);
            else if (!c.canWrite(p)) errs.push(`rmdir: failed to remove '${a}': Permission denied`);
            else c.fs.remove(p, true);
        }
        return {out: errs, code: errs.length ? 1 : 0};
    },
    rm, cp: copyMove, mv: copyMove, sed, find, du, tree,
    nano: editor, vi: editor, vim: editor,
    /** Başsız köməkçi: `write <fayl> <<EOF … EOF` — stdin-i fayla yazır (nano-nun skript qarşılığı). */
    write(c, args, stdin) {
        if (!args[0]) return fail("write: usage: write <file> <<EOF ... EOF");
        const e = writeTo(c, "write", args[0], (stdin || []).join("\n") + "\n");
        return e ? fail(e) : [];
    },
    tee(c, args, stdin) {
        const {flags, pos} = parseArgs(args);
        const errs = [];
        for (const a of pos) {
            const p = c.path(a);
            const prev = flags.has("a") ? c.fs.read(p) || "" : "";
            const e = writeTo(c, "tee", a, prev + (stdin || []).join("\n") + ((stdin || []).length ? "\n" : ""));
            if (e) errs.push(e);
        }
        return {out: [...errs, ...(stdin || [])], code: errs.length ? 1 : 0};
    },
    wc(c, args, stdin) {
        const {flags, pos} = parseArgs(args);
        const {rows, errs} = inputs(c, "wc", pos, stdin);
        const text = rows.join("\n");
        const words = text.split(/\s+/).filter(Boolean).length;
        const label = pos.length === 1 ? ` ${pos[0]}` : "";
        if (flags.has("l")) return [...errs, `${rows.length}${label}`];
        if (flags.has("w")) return [...errs, `${words}${label}`];
        if (flags.has("c")) return [...errs, `${text.length + (rows.length ? 1 : 0)}${label}`];
        return [...errs, ` ${rows.length} ${words} ${text.length + (rows.length ? 1 : 0)}${label}`];
    },
    sort(c, args, stdin) {
        const {flags, pos} = parseArgs(args, "k");
        const {rows, errs} = inputs(c, "sort", pos, stdin);
        const out = [...rows].sort(flags.has("n") ? (a, b) => parseFloat(a) - parseFloat(b) : undefined);
        if (flags.has("r")) out.reverse();
        return [...errs, ...(flags.has("u") ? [...new Set(out)] : out)];
    },
    uniq(c, args, stdin) {
        const {flags, pos} = parseArgs(args);
        const {rows} = inputs(c, "uniq", pos, stdin);
        const out = [];
        let n = 0;
        rows.forEach((r, i) => { n++; if (r !== rows[i + 1]) { out.push(flags.has("c") ? `${String(n).padStart(7)} ${r}` : r); n = 0; } });
        return out;
    },
    truncate(c, args) {
        const {pos, vals} = parseArgs(args, "s");
        if (vals.s === undefined || !pos.length) return fail("truncate: you must specify either '--size' or '--reference'");
        const errs = [];
        for (const a of pos) { const e = writeTo(c, "truncate", a, ""); if (e) errs.push(e.replace(`truncate: ${a}:`, `truncate: cannot open '${a}' for writing:`)); }
        return {out: errs, code: errs.length ? 1 : 0};
    },
    chmod: (c, args) => permCmd(c, args, "chmod"),
    chown: (c, args) => permCmd(c, args, "chown"),
    which: (c, args) => args.filter(a => !a.startsWith("-")).map(a => `/usr/bin/${a}`),
    stat(c, args) {
        const p = c.path(args[0] || "");
        if (!c.fs.exists(p)) return fail(`stat: cannot statx '${args[0] || ""}': No such file or directory`);
        return [`  File: ${args[0]}`, `  Size: ${c.fs.size(p)}\t${c.fs.isDir(p) ? "directory" : "regular file"}`, `Access: (${c.fs.isDir(p) ? "0755/drwxr-xr-x" : "0644/-rw-r--r--"})  Uid: (${owner(c, p) === "root" ? 0 : 1000}/${owner(c, p)})`];
    },
};

function permCmd(c, args, name) {
    const pos = args.filter(a => !a.startsWith("-"));
    if (pos.length < 2) return fail(`${name}: missing operand`);
    const errs = [];
    for (const a of pos.slice(1)) {
        const p = c.path(a);
        if (!c.fs.exists(p)) errs.push(`${name}: cannot access '${a}': No such file or directory`);
        else if (!c.canWrite(p)) errs.push(`${name}: changing ${name === "chmod" ? "permissions" : "ownership"} of '${a}': Operation not permitted`);
    }
    return {out: errs, code: errs.length ? 1 : 0};
}
