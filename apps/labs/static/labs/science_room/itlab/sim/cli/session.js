// NOS CLI — konsol sessiyası (CONTRACT §3 «Session interface»): rejimlər, prompt, əmrin icrası, «?» köməyi, Tab,
// gözləyən suallar (parol, [confirm]), iç-içə telnet/ssh sessiyası, jurnal sətirlərinin növbəsi.
// exec() sinxrondur və dünyanı dərhal dəyişir — `lab.run(dev, [...])` başsız işləyir.
import {logMsg, markBoot, syncLinks, tracker} from "./logs.js";
import {completeAt, errorLines, helpAt, parse} from "./parser.js";
import {NOS_VERSION} from "./show_run.js";
import {bootFrom, capsOf, restoreStartup, syncDerived} from "./state.js";
import {grammarsFor} from "./trees.js";
import {secretHash} from "./util.js";

const EXEC = new Set(["user", "priv"]);
const SUB = new Set(["if", "vlan", "line", "dhcp", "acl", "zone"]);
const SUFFIX = {user: ">", priv: "#", config: "(config)#", vlan: "(config-vlan)#", line: "(config-line)#",
    dhcp: "(dhcp-config)#", zone: "(config-sec-zone)#"};

const textOf = l => (typeof l === "string" ? l : l.text);

function applyFilter(lines, kind, needle) {
    let test;
    try { const re = new RegExp(needle); test = t => re.test(t); } catch (err) { test = t => t.includes(needle); }
    if (kind.startsWith("i")) return lines.filter(l => test(textOf(l)));
    if (kind.startsWith("e")) return lines.filter(l => !test(textOf(l)));
    if (kind.startsWith("b")) { const i = lines.findIndex(l => test(textOf(l))); return i < 0 ? [] : lines.slice(i); }
    if (kind.startsWith("s")) {                                   // section: uyğun sətir + onun girintili davamı
        const out = [];
        let on = false;
        for (const l of lines) {
            const t = textOf(l);
            if (!t.startsWith(" ")) on = test(t);
            if (on) out.push(l);
        }
        return out;
    }
    return lines;
}

/**
 * opts.vty → uzaqdan (telnet/ssh) gələn sessiya: giriş `line vty` qaydaları ilə yoxlanır (banner() giriş dialoqunu
 * başladır), `exit` sessiyanı bağlayır (exec nəticəsində `closed: true`).
 * opts.user → ssh ilə verilən istifadəçi adı; opts.password → müştərinin artıq soruşduğu parol (səssiz yoxlanır).
 */
export function createSession(lab, dev, opts = {}) {
    const caps = capsOf(dev);
    const grams = grammarsFor(dev.kind);
    const env = {dev, caps};
    const trk = tracker(dev);
    const st = {mode: "user", sel: null, pending: null, nested: null, idle: false, closed: false, dirty: false,
        clear: false, vty: !!opts.vty, monitor: !opts.vty, logAt: trk.buf.length, boots: trk.boots, termLen: 24};

    if (!trk.states) syncLinks(lab, dev);          // jurnal üçün başlanğıc vəziyyət: sonrakı dəyişikliklər %LINK sətri verir

    const host = () => dev.cfg.hostname || "NOS";

    function prompt() {
        if (st.boots !== trk.boots) reset();
        if (st.nested) return st.nested.session.prompt();
        if (st.pending) return st.pending.prompt;
        if (st.idle || st.closed) return "";
        if (st.mode === "if") {
            const ref = st.sel?.refs?.[0];
            return host() + (st.sel?.range ? "(config-if-range)#" : ref?.kind === "sub" ? "(config-subif)#" : "(config-if)#");
        }
        if (st.mode === "acl") return host() + (st.sel?.std ? "(config-std-nacl)#" : "(config-ext-nacl)#");
        return host() + SUFFIX[st.mode];
    }

    function motd() {
        return dev.cfg.banner ? ["", ...String(dev.cfg.banner).split("\n"), ""] : [];
    }

    function banner() {
        const model = lab.model(dev);
        const lines = [`NOS Software, Version ${NOS_VERSION}(1), RELEASE SOFTWARE`,
            `${model?.line || dev.model} — console line con0, 9600 8N1`, ""];
        if (!st.vty) return [...lines, ...motd()];
        if (st.greeted) return [];
        st.greeted = true;                                  // uzaq sessiya: banner = giriş dialoqunun başlanğıcı
        return greet();
    }

    function makeCtx(out) {
        const c = {
            lab, dev, caps, st, env, grams, session,
            get cfg() { return dev.cfg; },
            out: (...lines) => { out.push(...lines.flat()); },
            err: text => { out.push(`% ${text}`); },
            mode(name, sel = null) { st.mode = name; st.sel = sel; },
            touch() { st.dirty = true; },
            refs: () => st.sel?.refs || [],
            ask(text, fn, {secret = false} = {}) { st.pending = {prompt: text, fn, secret}; },
            log: (facility, text) => logMsg(lab, dev, facility, text),
            leaveConfig() {
                if (EXEC.has(st.mode)) return;
                c.mode("priv");
                logMsg(lab, dev, "SYS-5-CONFIG_I", `Configured from console by ${st.vty ? "vty0" : "console"}`);
            },
            logout() {
                if (st.vty) { st.closed = true; return; }
                st.idle = true;
                st.mode = "user";
                out.push("", `${host()} con0 is now available`, "", "", "Press RETURN to get started.", "");
            },
            reboot(lines) {
                bootFrom(lab, dev);
                markBoot(dev);
                reset();
                st.idle = true;
                out.push(...lines);
                st.dirty = true;
            },
            reloadConfig() { restoreStartup(dev); st.dirty = true; },
            clearLog() { trk.buf.length = 0; st.logAt = 0; },
            bad(pos) { out.push(`${" ".repeat(prompt().length + (pos || 0))}^`, "% Invalid input detected at '^' marker.", ""); },
            nest(target, name, how) { openNested(target, name, how, out); },
            runExec: (line, offset) => run("priv", line, out, offset),
        };
        return c;
    }

    function reset() {
        st.mode = "user";
        st.sel = null;
        st.pending = null;
        st.nested = null;
        st.idle = false;
        st.boots = trk.boots;
        st.logAt = trk.buf.length;
    }

    function openNested(target, name, how, out) {
        const nos = ["router", "switch", "l3switch", "firewall"].includes(target.kind);
        let inner = null;
        if (nos) inner = createSession(lab, target, {vty: true, user: how.user, proto: how.proto});
        else inner = lab.server?.shell?.(target.id) || lab.cli(target.id);
        if (!inner) { out.push(`% Connection refused by remote host`); return; }
        out.push(...(inner.banner?.() || []));
        if (inner.closed) { out.push("", `[Connection to ${name} closed by foreign host]`); return; }
        st.nested = {session: inner, foreign: !nos, name};
    }

    /** vty sessiyasının girişi: `line vty` → login / login local / no login. */
    function greet() {
        const out = [];
        const vty = dev.cfg.lines?.vty || {password: "", login: true};
        if (vty.login === false) { out.push(...motd()); return out; }
        if (opts.password !== undefined) {                  // müştəri parolu artıq soruşub (məs. PC-nin ssh əmri) — səssiz yoxla
            const user = (dev.cfg.users || []).find(u => u.name === opts.user);
            const ok = vty.login === "local" ? !!user && user.secret === secretHash(String(opts.password)) : !!vty.password && opts.password === vty.password;
            if (!ok) { out.push("% Login invalid"); st.closed = true; return out; }
            if (vty.login === "local" && (user.priv ?? 1) >= 15) st.mode = "priv";
            out.push(...motd());
            return out;
        }
        if (vty.login === "local") {
            const check = (name, tries) => {
                st.pending = {prompt: "Password: ", secret: true, fn: (line, c) => {
                    const user = (dev.cfg.users || []).find(u => u.name === name);
                    if (user && user.secret === secretHash(line)) { if ((user.priv ?? 1) >= 15) st.mode = "priv"; c.out(...motd()); return; }
                    c.out("% Login invalid", "");
                    if (tries >= 3) { st.closed = true; return; }
                    askUser(tries + 1);
                }};
            };
            const askUser = tries => {
                if (opts.user) { check(opts.user, tries); return; }
                st.pending = {prompt: "Username: ", fn: line => check(line.trim(), tries)};
            };
            out.push("", "User Access Verification", "");
            askUser(1);
            return out;
        }
        if (!vty.password) { out.push("", "Password required, but none set"); st.closed = true; return out; }
        const ask = tries => {
            st.pending = {prompt: "Password: ", secret: true, fn: (line, c) => {
                if (line === vty.password) { c.out(...motd()); return; }
                if (tries >= 3) { c.out("% Bad passwords"); st.closed = true; return; }
                ask(tries + 1);
            }};
        };
        out.push("", "User Access Verification", "");
        ask(1);
        return out;
    }

    function wake(out) {
        st.idle = false;
        st.mode = "user";
        out.push(...motd());
        const con = dev.cfg.lines?.con;
        if (con?.login && con.password) {
            out.push("User Access Verification", "");
            const ask = tries => {
                st.pending = {prompt: "Password: ", secret: true, fn: (line, c) => {
                    if (line === con.password) return;
                    if (tries >= 3) { c.out("% Bad passwords"); st.idle = true; return; }
                    ask(tries + 1);
                }};
            };
            ask(1);
        }
    }

    function run(mode, line, out, offset = 0) {
        let body = line;
        let filter = null;
        if (EXEC.has(mode)) {
            const m = /^(.*?)\s\|\s*(include|exclude|begin|section|i|e|b|s)\S*\s+(.+)$/i.exec(line);
            if (m) { body = m[1]; filter = [m[2].toLowerCase(), m[3].trim()]; }
        }
        const from = out.length;
        let res = parse(grams[mode], body, env);
        if (res.error && SUB.has(mode)) {
            const alt = parse(grams.config, body, env);
            if (alt.ok || (res.error === "invalid" && alt.error && (alt.pos ?? 0) > (res.pos ?? 0))) {
                if (alt.ok) { st.mode = "config"; st.sel = null; }
                res = alt;
            }
        }
        if (res.error) {
            res.line = body;
            out.push(...errorLines(res, prompt().length + offset));
            return;
        }
        res.run(makeCtx(out), res.args);
        if (filter) out.splice(from, out.length - from, ...applyFilter(out.slice(from), filter[0], filter[1]));
    }

    function command(line, out) {
        const text = line.trim();
        if (!text || text.startsWith("!")) return;
        if (text.endsWith("?")) { out.push(...help(line.slice(0, line.lastIndexOf("?")))); return; }
        const doCmd = !EXEC.has(st.mode) && /^(\s*do\s+)(\S.*)$/i.exec(line);
        if (doCmd) run("priv", doCmd[2], out, doCmd[1].length);
        else run(st.mode, line, out);
    }

    function checkBoot() {
        if (st.boots !== trk.boots) reset();
    }

    function drain(out) {
        syncLinks(lab, dev);
        if (st.monitor && trk.buf.length > st.logAt) out.push(...trk.buf.slice(st.logAt));
        st.logAt = trk.buf.length;
    }

    function finish(out) {
        if (st.dirty) {
            st.dirty = false;
            syncDerived(dev);
            lab.changed("cfg", {dev: dev.id});
        }
        drain(out);
    }

    function execNested(line) {
        const n = st.nested;
        let res = {lines: []};
        const leaving = n.foreign && /^(exit|logout|quit)$/i.test(String(line).trim());
        if (!leaving) res = n.session.exec(line) || {lines: []};
        const lines = [...(res.lines || [])];
        if (leaving || n.session.closed) {
            st.nested = null;
            lines.push("", `[Connection to ${n.name} closed by foreign host]`);
            return {lines};
        }
        return {...res, lines};
    }

    function exec(raw) {
        checkBoot();
        if (st.nested) return execNested(raw);
        const line = String(raw ?? "");
        const out = [];
        if (st.closed) return {lines: out, closed: true};
        if (st.pending) {
            const pending = st.pending;
            st.pending = null;
            pending.fn(line, makeCtx(out));
        } else if (st.idle) {
            wake(out);
            if (line.trim() && !st.pending) command(line, out);
        } else {
            command(line, out);
        }
        finish(out);
        const res = {lines: out};
        if (st.pending?.secret) res.secret = true;
        if (st.clear) { res.clear = true; st.clear = false; }
        if (st.closed) res.closed = true;
        return res;
    }

    function scope(line) {
        const doCmd = !EXEC.has(st.mode) && /^(\s*do\s+)(.*)$/i.exec(line);
        return doCmd ? {mode: "priv", head: doCmd[1], text: doCmd[2]} : {mode: st.mode, head: "", text: line};
    }

    function help(line) {
        if (st.nested) return st.nested.session.help?.(line) || [];
        if (st.pending || st.idle || st.closed) return [];
        const sc = scope(line);
        let lines = helpAt(grams[sc.mode], sc.text, env);
        if (!lines && SUB.has(sc.mode)) lines = helpAt(grams.config, sc.text, env);
        return lines || ["% Unrecognized command"];
    }

    function complete(line) {
        if (st.nested) return st.nested.session.complete?.(line) || {line, options: []};
        if (st.pending || st.idle || st.closed) return {line, options: []};
        const sc = scope(line);
        let res = completeAt(grams[sc.mode], sc.text, env);
        if (res.line === sc.text && !res.options.length && SUB.has(sc.mode)) res = completeAt(grams.config, sc.text, env);
        return {line: sc.head + res.line, options: res.options};
    }

    /** Terminalın düymə siqnalları: "ctrl-z" (konfiqdən çıx), "ctrl-c" (sualı/konfiqi kəs). */
    function signal(name) {
        if (st.nested) return st.nested.session.signal?.(name) || {lines: []};
        const out = [];
        if (st.pending) {
            st.pending = null;
            out.push("");
        } else if (name === "ctrl-z" || name === "ctrl-c") {
            if (!EXEC.has(st.mode)) { out.push(name === "ctrl-z" ? "^Z" : "^C"); makeCtx(out).leaveConfig(); }
        }
        finish(out);
        return {lines: out};
    }

    /** Əmrsiz yeni jurnal sətirləri (terminal vidceti dünya dəyişəndə çağırır). */
    function poll() {
        if (st.nested) return st.nested.session.poll?.() || [];
        checkBoot();
        const out = [];
        if (!st.idle && !st.closed) drain(out);
        return out;
    }

    const session = {
        kind: "nos", banner, prompt, exec, complete, help, signal, poll,
        get closed() { return st.closed; },
        get mode() { return st.mode; },
    };
    return session;
}
