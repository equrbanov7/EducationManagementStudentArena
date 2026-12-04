// SERVER — xidmət konfiqurasiya fayllarının təhlili və yoxlanması (nginx, apache2, sshd, dhcpd, bind, mariadb, samba).
// Hər yoxlayıcı real demonun səhv mesajına bənzər sətir qaytarır ki, `journalctl -u …` ilə diaqnoz mümkün olsun.
import {ipValid, ipToInt, maskToPrefix, network, sameSubnet} from "./util.js";

const strip = line => line.replace(/#.*$/, "").trim();

// ── nginx ──
const NGINX_DIRECTIVES = new Set(("user worker_processes pid events worker_connections http sendfile include access_log error_log server listen root index " +
    "server_name location try_files return proxy_pass default_type types_hash_max_size keepalive_timeout gzip ssl_certificate ssl_certificate_key " +
    "client_max_body_size add_header rewrite autoindex charset error_page proxy_set_header tcp_nopush tcp_nodelay upstream server_tokens gzip_types " +
    "ssl_protocols ssl_prefer_server_ciphers multi_accept worker_rlimit_nofile alias deny allow auth_basic auth_basic_user_file expires fastcgi_pass " +
    "fastcgi_param proxy_redirect proxy_http_version proxy_read_timeout limit_req limit_req_zone map set if types log_format resolver stream").split(" "));

function nginxFile(path, text) {
    let depth = 0;
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
        const line = strip(lines[i]);
        if (!line) continue;
        if (line === "}") { if (--depth < 0) return `nginx: [emerg] unexpected "}" in ${path}:${i + 1}`; continue; }
        const word = line.split(/\s+/)[0].replace(/[;{]$/, "");
        if (!/[;{}]$/.test(line)) return `nginx: [emerg] directive "${word}" is not terminated by ";" in ${path}:${i + 1}`;
        if (!NGINX_DIRECTIVES.has(word)) return `nginx: [emerg] unknown directive "${word}" in ${path}:${i + 1}`;
        if (line.endsWith("{")) depth++;
        if (word === "listen") {
            const port = /(?::|\s)(\d+)\b/.exec(" " + line.replace(/^listen\s+/, "").replace(/;$/, "").split(/\s+/)[0]);
            if (!port || +port[1] < 1 || +port[1] > 65535) return `nginx: [emerg] invalid port in "${line.replace(/;$/, "")}" of the "listen" directive in ${path}:${i + 1}`;
        }
    }
    if (depth > 0) return `nginx: [emerg] unexpected end of file, expecting "}" in ${path}:${lines.length}`;
    return null;
}
export function nginxConf(files) {
    const main = "/etc/nginx/nginx.conf";
    if (files[main] === undefined) return {error: `nginx: [emerg] open() "${main}" failed (2: No such file or directory)`};
    const sites = Object.keys(files).filter(p => /^\/etc\/nginx\/(sites-enabled\/[^/]+|conf\.d\/[^/]+\.conf)$/.test(p)).sort();
    for (const path of [main, ...sites]) {
        const err = nginxFile(path, files[path]);
        if (err) return {error: err};
    }
    const ports = [];
    let root = "/var/www/html";
    for (const path of sites) for (const raw of files[path].split("\n")) {
        const line = strip(raw);
        const m = /^listen\s+(?:[\d.]+:)?(\d+)/.exec(line);
        if (m && !ports.includes(+m[1])) ports.push(+m[1]);
        const r = /^root\s+([^;]+);/.exec(line);
        if (r) root = r[1].trim();
    }
    return {error: null, ports, root};
}

// ── apache2 ──
export function apacheConf(files) {
    const pc = "/etc/apache2/ports.conf";
    if (files[pc] === undefined) return {error: `apache2: Could not open configuration file ${pc}: No such file or directory`};
    const ports = [];
    const lines = files[pc].split("\n");
    for (let i = 0; i < lines.length; i++) {
        const line = strip(lines[i]);
        if (!line || /^<\/?IfModule/.test(line)) continue;
        const m = /^Listen\s+(?:[\d.]+:)?(\d+)$/.exec(line);
        if (!m) return {error: `AH00526: Syntax error on line ${i + 1} of ${pc}: Invalid command '${line.split(/\s+/)[0]}', perhaps misspelled or defined by a module not included in the server configuration`};
        ports.push(+m[1]);
    }
    let root = "/var/www/html";
    for (const path of Object.keys(files).filter(p => /^\/etc\/apache2\/sites-enabled\//.test(p))) {
        const open = (files[path].match(/<VirtualHost/g) || []).length, close = (files[path].match(/<\/VirtualHost>/g) || []).length;
        if (open !== close) return {error: `AH00526: Syntax error on line ${files[path].split("\n").length} of ${path}: <VirtualHost> was not closed.`};
        const r = /^\s*DocumentRoot\s+(\S+)/m.exec(files[path]);
        if (r) root = r[1];
    }
    if (!ports.length) return {error: "AH00534: apache2: Configuration error: No MPM loaded / no listening sockets available, shutting down"};
    return {error: null, ports, root};
}

// ── sshd ──
const SSHD_KEYS = new Set("port listenaddress permitrootlogin passwordauthentication pubkeyauthentication x11forwarding subsystem allowusers denyusers maxauthtries usepam clientaliveinterval banner logingracetime permitemptypasswords kbdinteractiveauthentication addressfamily protocol allowgroups printmotd acceptenv".split(" "));
export function sshdConf(files) {
    const path = "/etc/ssh/sshd_config";
    if (files[path] === undefined) return {error: `${path}: No such file or directory`};
    let port = 22, rootLogin = "prohibit-password", passAuth = true;
    const lines = files[path].split("\n");
    for (let i = 0; i < lines.length; i++) {
        const line = strip(lines[i]);
        if (!line) continue;
        const [key, ...rest] = line.split(/\s+/);
        const val = rest.join(" ");
        if (!SSHD_KEYS.has(key.toLowerCase())) return {error: `${path}: line ${i + 1}: Bad configuration option: ${key}`, extra: [`${path}: terminating, 1 bad configuration options`]};
        if (key.toLowerCase() === "port") {
            if (!/^\d+$/.test(val) || +val < 1 || +val > 65535) return {error: `${path} line ${i + 1}: Badly formatted port number.`};
            port = +val;
        }
        if (key.toLowerCase() === "permitrootlogin") rootLogin = val;
        if (key.toLowerCase() === "passwordauthentication") passAuth = val !== "no";
    }
    return {error: null, port, rootLogin, passAuth};
}

// ── ISC dhcpd.conf (alt çoxluq) ──
/** → {error:null, pools:[{name,net,mask,gateway,dns,start,end,excluded:[],options:{}}]} | {error} */
export function dhcpdConf(files) {
    const path = "/etc/dhcp/dhcpd.conf";
    if (files[path] === undefined) return {error: `Can't open ${path}: No such file or directory`};
    const pools = [];
    const global = {dns: [], domain: ""};
    let cur = null;
    const lines = files[path].split("\n");
    for (let i = 0; i < lines.length; i++) {
        const line = strip(lines[i]);
        if (!line) continue;
        const where = `${path} line ${i + 1}`;
        if (line === "}") { if (!cur) return {error: `${where}: unexpected '}'`}; pools.push(cur); cur = null; continue; }
        let m = /^subnet\s+(\S+)\s+netmask\s+(\S+)\s*\{$/.exec(line);
        if (m) {
            if (cur) return {error: `${where}: subnet declarations not allowed here.`};
            const prefix = maskToPrefix(m[2]);
            if (!ipValid(m[1]) || prefix === null) return {error: `${where}: expecting numeric value for subnet/netmask.`};
            if (network(m[1], prefix) !== m[1]) return {error: `${where}: subnet ${m[1]} netmask ${m[2]}: bad subnet number/mask combination.`};
            cur = {name: `subnet-${m[1]}`, net: m[1], mask: prefix, gateway: "", dns: [], start: "", end: "", excluded: [], options: {}};
            continue;
        }
        if (/^subnet\b/.test(line)) return {error: `${where}: expecting netmask and '{' in subnet declaration.`};
        if (!line.endsWith(";")) return {error: `${where}: semicolon expected.`, extra: [lines[i], " ".repeat(Math.max(0, lines[i].length - 1)) + "^"]};
        const body = line.slice(0, -1).trim();
        if ((m = /^range\s+(\S+)(?:\s+(\S+))?$/.exec(body))) {
            if (!cur) return {error: `${where}: range declaration not allowed here.`};
            const end = m[2] || m[1];
            if (!ipValid(m[1]) || !ipValid(end)) return {error: `${where}: expecting numeric value in range.`};
            if (!sameSubnet(m[1], cur.net, cur.mask) || !sameSubnet(end, cur.net, cur.mask)) return {error: `${where}: Address range ${m[1]} to ${end} not on net ${cur.net}/${cur.mask}!`};
            if (ipToInt(m[1]) > ipToInt(end)) return {error: `${where}: range ${m[1]} ${end}: start is greater than end.`};
            cur.start = m[1]; cur.end = end;
        } else if ((m = /^option\s+routers\s+(\S+)$/.exec(body))) {
            if (!ipValid(m[1])) return {error: `${where}: ${m[1]}: host unknown.`};
            if (cur) cur.gateway = m[1];
        } else if ((m = /^option\s+domain-name-servers\s+(.+)$/.exec(body))) {
            const list = m[1].split(",").map(x => x.trim());
            if (list.some(x => !ipValid(x))) return {error: `${where}: ${list.find(x => !ipValid(x))}: host unknown.`};
            if (cur) cur.dns = list; else global.dns = list;
        } else if ((m = /^option\s+domain-name\s+"?([^"]+)"?$/.exec(body))) {
            if (cur) cur.options.domain = m[1]; else global.domain = m[1];
        } else if ((m = /^option\s+(\S+)\s+(.+)$/.exec(body))) {
            if (cur) cur.options[m[1]] = m[2].replace(/"/g, "");
        } else if (!/^(default-lease-time|max-lease-time|authoritative|ddns-update-style|log-facility|next-server|filename|min-lease-time|one-lease-per-client|deny|allow|ignore)\b/.test(body)) {
            return {error: `${where}: expecting a parameter or declaration`, extra: [lines[i]]};
        }
    }
    if (cur) return {error: `${path} line ${lines.length}: unexpected end of file (missing '}')`};
    for (const p of pools) {
        if (!p.dns.length) p.dns = [...global.dns];
        if (global.domain && !p.options.domain) p.options.domain = global.domain;
    }
    return {error: null, pools};
}

// ── bind9 ──
/** named.conf.local + zona faylları → {error:null, zone:{fqdn:ip}, problems:[sətir], forwarders:[ip]} */
export function bindConf(files) {
    const local = "/etc/bind/named.conf.local", opts = "/etc/bind/named.conf.options";
    const problems = [];
    const zone = {};
    const forwarders = [];
    for (const path of [opts, local]) {
        const text = (files[path] || "").replace(/\/\/.*$/gm, "").replace(/#.*$/gm, "");
        const open = (text.match(/\{/g) || []).length, close = (text.match(/\}/g) || []).length;
        if (open !== close) return {error: `${path}:${(files[path] || "").split("\n").length}: '}' expected near end of file`};
        if (text.replace(/\}\s*;/g, "").includes("}")) return {error: `${path}: missing ';' after '}'`};
    }
    const fw = /forwarders\s*\{([^}]*)\}/.exec((files[opts] || "").replace(/\/\/.*$/gm, ""));
    if (fw) for (const ip of fw[1].split(";").map(x => x.trim()).filter(Boolean)) if (ipValid(ip)) forwarders.push(ip);
    const text = (files[local] || "").replace(/\/\/.*$/gm, "");
    const re = /zone\s+"([^"]+)"\s*\{([^}]*)\}/g;
    let m;
    while ((m = re.exec(text))) {
        const name = m[1].replace(/\.$/, "");
        const file = /file\s+"([^"]+)"/.exec(m[2]);
        if (!/type\s+(master|primary)\s*;/.test(m[2])) continue;
        if (!file) { problems.push(`zone ${name}/IN: no 'file' statement`); continue; }
        if (files[file[1]] === undefined) {
            problems.push(`zone ${name}/IN: loading from master file ${file[1]} failed: file not found`, `zone ${name}/IN: not loaded due to errors.`);
            continue;
        }
        let origin = name, last = name, bad = false;
        const rows = files[file[1]].split("\n");
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i].replace(/;.*$/, "").trim();
            if (!row) continue;
            if (/^\$ORIGIN\s+(\S+)/.test(row)) { origin = /^\$ORIGIN\s+(\S+)/.exec(row)[1].replace(/\.$/, ""); continue; }
            if (row.startsWith("$") || /\b(SOA|NS|MX|TXT|PTR|SRV)\b/.test(row) || /^[\d\s()]+$/.test(row) || row === ")") continue;
            const parts = row.split(/\s+/);
            const ai = parts.indexOf("A"), ci = parts.indexOf("CNAME");
            const full = h => (h === "@" ? origin : h.endsWith(".") ? h.slice(0, -1) : `${h}.${origin}`).toLowerCase();
            if (ai < 0 && ci > 0) {                                            // ləqəb: `intranet IN CNAME srv-intra` → {cname: "srv-intra.<zona>"}
                const target = parts[ci + 1];
                if (!target || /^\s/.test(rows[i])) { problems.push(`${file[1]}:${i + 1}: CNAME needs an owner name and a target`); bad = true; continue; }
                zone[full(parts[0])] = {cname: full(target)};
                last = parts[0];
                continue;
            }
            if (ai < 0) { problems.push(`${file[1]}:${i + 1}: unknown RR type or syntax error near '${parts[0]}'`); bad = true; continue; }
            const ip = parts[ai + 1];
            if (!ipValid(ip)) { problems.push(`${file[1]}:${i + 1}: bad dotted quad '${ip ?? ""}'`); bad = true; continue; }
            let host = /^\s/.test(rows[i]) ? last : parts[0];
            if (host === "IN" || host === "A" || /^\d+$/.test(host)) host = last;
            last = host;
            zone[full(host)] = ip;
        }
        if (bad) problems.push(`zone ${name}/IN: loaded with errors (bad records skipped)`);
        else problems.push(`zone ${name}/IN: loaded serial 1`);
    }
    return {error: null, zone, problems, forwarders};
}

// ── mariadb ──
const MY_KEYS = new Set("user pid-file datadir bind-address port max_connections character-set-server collation-server socket basedir tmpdir skip-name-resolve innodb_buffer_pool_size log_error key_buffer_size expire_logs_days max_allowed_packet lc-messages".split(" "));
export function mariadbConf(files) {
    const path = "/etc/mysql/mariadb.conf.d/50-server.cnf";
    let bind = "127.0.0.1", port = 3306;
    const lines = (files[path] || "").split("\n");
    for (let i = 0; i < lines.length; i++) {
        const line = strip(lines[i]);
        if (!line || /^\[.+\]$/.test(line)) continue;
        const m = /^([\w-]+)\s*(?:=\s*(.*))?$/.exec(line);
        if (!m) return {error: `mariadbd: Error: Wrong group definition or syntax error in config file: ${path} at line ${i + 1}`};
        if (!MY_KEYS.has(m[1])) return {error: `[ERROR] mariadbd: unknown variable '${m[1]}${m[2] !== undefined ? "=" + m[2] : ""}'`, extra: ["[ERROR] Aborting"]};
        if (m[1] === "bind-address") {
            if (!ipValid(m[2] || "")) return {error: `[ERROR] Can't start server: cannot resolve bind-address: '${m[2] || ""}'`};
            bind = m[2];
        }
        if (m[1] === "port") {
            if (!/^\d+$/.test(m[2] || "")) return {error: `[ERROR] mariadbd: Unknown suffix in option 'port=${m[2] || ""}'`};
            port = +m[2];
        }
    }
    return {error: null, bind, port};
}

// ── samba ──
export function sambaConf(files) {
    const path = "/etc/samba/smb.conf";
    if (files[path] === undefined) return {error: `Can't load ${path} - run testparm to debug it`};
    const shares = [];
    let cur = null;
    const lines = files[path].split("\n");
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].replace(/[;#].*$/, "").trim();
        if (!line) continue;
        const sec = /^\[(.+)\]$/.exec(line);
        if (sec) { cur = {name: sec[1], path: ""}; if (sec[1] !== "global") shares.push(cur); continue; }
        const kv = /^([\w ]+?)\s*=\s*(.*)$/.exec(line);
        if (!kv) return {error: `params.c:Parameter() - Ignoring badly formed line in configuration file: ${line}`, line: i + 1};
        if (cur && kv[1] === "path") cur.path = kv[2];
    }
    return {error: null, shares};
}
