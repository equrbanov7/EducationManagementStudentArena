// İT laboratoriyası — kompüterin əmr sətri sessiyası (Session müqaviləsi, kind "pc").
// İç-içə sessiyalar: telnet / ssh / console başqa cihazın sessiyasını açır; `exit` geri qaytarır.
import {peerOf, deviceUp} from "./world.js";
import {eng, hostRunning, resolveName, deliveredTo} from "./pc_net.js";
import * as C from "./pc_cmds.js";
import {curlLines} from "./pc_http.js";

const LEAVE = new Set(["exit", "logout", "quit"]);

/** Bu kompüterə konsol kabeli ilə qoşulmuş cihazlar: [{com, port, peer:{dev, port, link}}] */
export function consoleLinks(lab, dev) {
    const out = [];
    for (const port of dev.ports) {
        if (!port.link) continue;
        const peer = peerOf(lab.world, dev.id, port.id);
        if (!peer) continue;
        const cable = lab.cables?.[peer.link.cable];
        const isConsole = peer.link.cable === "console" || cable?.kind === "console";
        if (!isConsole || peer.port.media !== "console") continue;
        out.push({com: `COM${out.length + 3}`, port: port.id, peer});
    }
    return out;
}

export function createPcSession(lab, dev) {
    const st = {nested: null, pending: null};
    const user = () => dev.os?.user || "student";
    const base = () => `C:\\Users\\${user()}>`;

    /** Uzaq/konsol sessiyanı açır. → {lines, secret?} | null (sessiya yoxdur). Giriş rədd olunubsa iç-içə keçmir. */
    function openNested(target, via, extra = {}) {
        const session = via === "console" ? lab.cli(target.id) : lab.cli(target.id, {fresh: true, via, ...extra});
        if (!session) return null;
        let banner = [];
        try { banner = session.banner?.() || []; } catch { banner = []; }
        if (session.closed) return {lines: banner, denied: true};
        st.nested = {session, via, target: target.id, label: extra.label || target.name};
        let prompt = "";
        try { prompt = String(session.prompt() || ""); } catch { prompt = ""; }
        return {lines: banner, secret: /password/i.test(prompt)};
    }

    function closeNested() {
        const n = st.nested;
        st.nested = null;
        if (!n) return [];
        if (n.via === "console") return ["", `[${n.label}] serial line closed.`, ""];
        if (n.via === "ssh") return [`Connection to ${n.label} closed.`, ""];
        return ["", "Connection to host lost.", ""];
    }

    function execNested(line) {
        const n = st.nested;
        const text = line.trim().toLowerCase();
        if (text === "~." || text === "disconnect") return {lines: closeNested()};
        const target = lab.dev(n.target);
        if (!target || !deviceUp(target)) return {lines: [...closeNested(), n.via === "console" ? "(no response from device)" : "Connection timed out."]};
        const smart = "closed" in n.session;                  // sessiya bağlandığını özü bildirir (NOS vty)
        let promptBefore = "";
        try { promptBefore = String(n.session.prompt() || ""); } catch { promptBefore = ""; }
        const top = !promptBefore.includes("(");
        if (!smart && LEAVE.has(text) && top && n.via !== "console") return {lines: closeNested()};
        let res;
        try { res = n.session.exec(line) || {}; } catch (err) { res = {lines: [`% ${String(err?.message || err)}`]}; }
        const ended = res.closed || res.exit || res.close || n.session.closed === true || (!smart && LEAVE.has(text) && top);
        if (ended && n.via !== "console") return {lines: [...(res.lines || []), ...closeNested()], clear: res.clear};
        if (ended && !smart) return {lines: [...(res.lines || []), ...closeNested()], clear: res.clear};
        return res;
    }

    // ── telnet / ssh / console ──
    function connect(host, port, via, userName) {
        const name = resolveName(lab, dev.id, host);
        if (!name.ok) {
            return via === "ssh" ? [`ssh: Could not resolve hostname ${host}: No such host is known.`]
                : [`Connecting To ${host}...Could not open connection to the host, on port ${port}: Connect failed`];
        }
        const res = eng(lab, "tcp", dev.id, name.ip, port) || {ok: false, reason: "no-engine"};
        if (!res.ok) {
            if (via === "ssh") {
                return res.reason === "service-down" ? [`ssh: connect to host ${host} port ${port}: Connection refused`]
                    : [{text: `ssh: connect to host ${host} port ${port}: Connection timed out`, delay: 1800}];
            }
            return [{text: `Connecting To ${host}...Could not open connection to the host, on port ${port}: Connect failed`, delay: res.reason === "service-down" ? 300 : 1800}];
        }
        const target = deliveredTo(lab, res, name.ip);
        const shellPort = (via === "ssh" && port === 22) || (via === "telnet" && port === 23);
        if (!target || !shellPort) {
            return via === "ssh" ? [`ssh: connect to host ${host} port ${port}: Connection refused`]
                : [`Connected to ${host} on port ${port}.`, "(the service accepted the connection; no interactive shell on this port)", "", "Connection to host lost."];
        }
        if (via === "ssh") {
            st.pending = {
                prompt: `${userName}@${host}'s password: `, secret: true,
                run(password) {
                    st.pending = null;
                    const users = target.os?.users;
                    const known = !Array.isArray(users) || !users.length || users.some(u => u.name === userName) || userName === "root";
                    const denied = {lines: ["Permission denied, please try again.", `${userName}@${host}: Permission denied (publickey,password).`]};
                    if (!password || !known) return denied;
                    const opened = openNested(target, "ssh", {user: userName, password, label: host});
                    if (!opened) return {lines: [`Connection to ${host} closed by remote host.`]};
                    return opened.denied ? denied : {lines: opened.lines, secret: opened.secret};
                },
            };
            return {lines: [], secret: true};
        }
        const opened = openNested(target, "telnet", {label: host});
        if (!opened) return ["Connection to host lost."];
        if (opened.denied) return ["", ...opened.lines, "", "Connection to host lost."];
        return {lines: ["", ...opened.lines], secret: opened.secret};
    }

    function consoleCmd(args) {
        const links = consoleLinks(lab, dev);
        if (!links.length) {
            return ["No serial device found.", "Connect a console (rollover) cable from this computer's USB/serial port", "to the CONSOLE port of the device, then run this command again."];
        }
        let pick = links[0];
        if (args[0]) {
            const want = args[0].toLowerCase();
            pick = links.find(l => l.com.toLowerCase() === want || String(links.indexOf(l) + 1) === want || l.peer.dev.name.toLowerCase() === want || l.peer.dev.id.toLowerCase() === want);
            if (!pick) return [`Serial port ${args[0]} not found.`, ...links.map(l => `  ${l.com}  ->  ${l.peer.dev.name}`)];
        } else if (links.length > 1) {
            return ["Several serial lines are connected — choose one:", ...links.map(l => `  console ${l.com}    (${l.peer.dev.name})`)];
        }
        const head = [`Serial line ${pick.com} opened (9600 baud, 8 data bits, no parity, 1 stop bit).`, "Type ~. to close the line.", ""];
        if (!deviceUp(pick.peer.dev)) return [...head, "(no output — is the device powered on?)"];
        const opened = openNested(pick.peer.dev, "console", {label: pick.com});
        if (!opened) return [...head, "(no output — the device does not respond on its console port)"];
        return {lines: [...head, ...opened.lines], secret: opened.secret};
    }

    const COMMANDS = {
        ipconfig: C.ipconfig, ping: C.ping, tracert: C.tracert, nslookup: C.nslookup, arp: C.arp, route: C.routePrint,
        netstat: C.netstat, getmac: C.getmac, systeminfo: C.systeminfo,
        hostname: () => [dev.cfg.hostname || dev.name],
        whoami: () => [`${String(dev.cfg.hostname || dev.name).toLowerCase()}\\${user()}`],
        ver: () => ["", `${C.OS_NAME} [Version ${C.OS_VERSION}]`],
        echo: (_ctx, args, raw) => [raw.replace(/^\s*echo\s?/i, "") || "ECHO is on."],
        help: () => C.HELP,
        curl: (_ctx, args) => curlLines(lab, dev, args),
        http: (_ctx, args) => curlLines(lab, dev, args),
        telnet: (_ctx, args) => {
            if (!args[0]) return ["", "Usage: telnet host [port]"];
            const port = args[1] ? Number(args[1]) : 23;
            if (!Number.isInteger(port) || port < 1 || port > 65535) return ["Invalid port number."];
            return connect(args[0], port, "telnet");
        },
        ssh: (_ctx, args) => {
            let port = 22, dest = "", login = "";
            for (let i = 0; i < args.length; i++) {
                if (args[i] === "-p") port = Number(args[++i]) || 22;
                else if (args[i] === "-l") login = args[++i] || "";
                else if (!dest) dest = args[i];
            }
            if (!dest) return ["usage: ssh [-p port] [-l login_name] [user@]hostname"];
            const at = dest.lastIndexOf("@");
            const userName = at > 0 ? dest.slice(0, at) : login || user();
            return connect(at > 0 ? dest.slice(at + 1) : dest, port, "ssh", userName);
        },
        console: (_ctx, args) => consoleCmd(args),
    };
    const NAMES = [...Object.keys(COMMANDS), "cls", "exit"].sort();

    function exec(line) {
        const raw = String(line ?? "");
        if (!hostRunning(dev)) return {lines: []};
        if (st.pending) return st.pending.run(raw);
        if (st.nested) return execNested(raw);
        const parts = raw.trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return {lines: []};
        const name = parts[0].toLowerCase().replace(/\.exe$/, "");
        const args = parts.slice(1);
        if (name === "cls" || name === "clear") return {lines: [], clear: true};
        if (name === "exit") return {lines: [], exit: true};
        const fn = COMMANDS[name];
        if (!fn) return {lines: [`'${parts[0]}' is not recognized as an internal or external command,`, "operable program or batch file.", ""]};
        const res = fn({lab, dev}, args, raw);
        if (Array.isArray(res)) return {lines: [...res, ""]};
        return res;
    }

    return {
        kind: "pc",
        banner: () => (hostRunning(dev) ? [`${C.OS_NAME} [Version ${C.OS_VERSION}]`, "(c) Lab Systems. All rights reserved.", ""] : []),
        prompt() {
            if (st.pending) return st.pending.prompt;
            if (st.nested) { try { return st.nested.session.prompt(); } catch { return "> "; } }
            return base();
        },
        exec,
        complete(line) {
            if (st.nested) { try { return st.nested.session.complete?.(line) || {line, options: []}; } catch { return {line, options: []}; } }
            const text = String(line ?? "");
            if (/\s/.test(text.trimStart())) {
                const m = /^(\s*ipconfig\s+)(\/\w*)$/i.exec(text);
                if (!m) return {line: text, options: []};
                const opts = ["/all", "/release", "/renew", "/flushdns"].filter(o => o.startsWith(m[2].toLowerCase()));
                return opts.length === 1 ? {line: m[1] + opts[0], options: []} : {line: text, options: opts};
            }
            const word = text.trim().toLowerCase();
            const options = NAMES.filter(n => n.startsWith(word));
            return options.length === 1 ? {line: options[0] + " ", options: []} : {line: text, options};
        },
        help: line => (st.nested ? st.nested.session.help?.(line) || [] : []),
        /** UI üçün: hazırda hansı uzaq sessiya açıqdır (başlıqda göstərmək üçün). */
        nested: () => (st.nested ? {via: st.nested.via, target: st.nested.target, label: st.nested.label} : null),
        /** Serial konsol pəncərəsi birbaşa açmaq üçün: session.exec("console COM3") ilə eynidir. */
        consoleLinks: () => consoleLinks(lab, dev),
    };
}
