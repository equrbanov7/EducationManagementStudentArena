// SERVER — şəbəkə konfiqurasiyası: netplan üslublu YAML faylı (/etc/netplan/*.yaml) → portların l3-ü, cfg.gateway,
// cfg.dns, cfg.routes. `ip addr add` kimi əmrlər birbaşa portu dəyişir (müvəqqəti) — yenidən yüklənmədə itir,
// çünki boot zamanı yalnız netplan faylı tətbiq olunur. Bu, «davamlılıq» (persistence) dərsidir.
import {nics, ipValid, parseCidr, maskToPrefix, hostIpError, sameSubnet, network} from "./util.js";

const tokenRe = /^([A-Za-z0-9_.-]+):(?:\s+(.*))?$/;

function scalar(text) {
    const t = text.trim();
    if (/^\[.*\]$/.test(t)) return t.slice(1, -1).split(",").map(x => scalar(x)).filter(x => x !== "");
    if (/^".*"$/.test(t) || /^'.*'$/.test(t)) return t.slice(1, -1);
    if (t === "true" || t === "yes" || t === "on") return true;
    if (t === "false" || t === "no" || t === "off") return false;
    if (t === "{}") return {};
    return t;
}

/** YAML alt çoxluğu (iç-içə xəritələr, "- " siyahıları, [a, b]). → {ok, data} | {ok:false, line, msg} */
export function parseYaml(text) {
    const toks = [];
    const lines = String(text || "").split("\n");
    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i].replace(/\s+#.*$/, "").replace(/\s+$/, "");
        if (!raw.trim() || raw.trim().startsWith("#")) continue;
        const lead = /^[ \t]*/.exec(raw)[0];
        if (lead.includes("\t")) return {ok: false, line: i + 1, msg: "found character that cannot start any token (tabs are not allowed for indentation)"};
        toks.push({indent: lead.length, text: raw.trim(), line: i + 1});
    }
    let pos = 0;
    const fail = (line, msg) => { throw {line, msg}; };
    function block(indent) {
        if (toks[pos].text.startsWith("- ") || toks[pos].text === "-") {
            const arr = [];
            while (pos < toks.length && toks[pos].indent === indent && toks[pos].text.startsWith("-")) {
                const tok = toks[pos];
                const rest = tok.text.slice(1).trim();
                if (tokenRe.test(rest)) {
                    // "- key: value" → obyekt; davamı daha dərin abzasla gəlir
                    tok.text = rest; tok.indent = indent + 2;
                    arr.push(block(indent + 2));
                } else { arr.push(scalar(rest)); pos++; }
            }
            if (pos < toks.length && toks[pos].indent > indent) fail(toks[pos].line, "bad indentation of a sequence entry");
            return arr;
        }
        const obj = {};
        while (pos < toks.length && toks[pos].indent === indent) {
            const tok = toks[pos];
            if (tok.text.startsWith("-")) break;
            const m = tokenRe.exec(tok.text);
            if (!m) fail(tok.line, "could not find expected ':'");
            pos++;
            if (m[2] !== undefined && m[2] !== "") obj[m[1]] = scalar(m[2]);
            else if (pos < toks.length && toks[pos].indent > indent) obj[m[1]] = block(toks[pos].indent);
            else if (pos < toks.length && toks[pos].indent === indent && toks[pos].text.startsWith("-")) obj[m[1]] = block(indent);
            else obj[m[1]] = null;
            Object.defineProperty(obj, `__line_${m[1]}`, {value: tok.line, enumerable: false});
        }
        if (pos < toks.length && toks[pos].indent > indent) fail(toks[pos].line, "mapping values are not allowed in this context (inconsistent indentation)");
        return obj;
    }
    try {
        if (!toks.length) return {ok: true, data: {}};
        const data = block(toks[0].indent);
        if (pos < toks.length) fail(toks[pos].line, "did not find expected key (inconsistent indentation)");
        return {ok: true, data};
    } catch (err) {
        if (err && err.msg) return {ok: false, line: err.line, msg: err.msg};
        throw err;
    }
}

const IF_KEYS = new Set(["dhcp4", "dhcp6", "addresses", "routes", "nameservers", "gateway4", "optional", "mtu", "match", "set-name", "link-local", "accept-ra"]);

/** Netplan faylını təhlil edir. → {ok, ifaces:{[ad]:{dhcp, addrs:[{ip,prefix}], gateway, dns:[], search, routes:[{net,mask,via}]}}, warnings} | {ok:false, error} */
export function parseNetplan(text, file = "/etc/netplan/01-netcfg.yaml") {
    const y = parseYaml(text);
    if (!y.ok) return {ok: false, error: `${file}:${y.line}: Invalid YAML: ${y.msg}`};
    const net = y.data.network;
    if (!net || typeof net !== "object") return {ok: false, error: `${file}: Error in network definition: missing top-level 'network' key`};
    const eth = net.ethernets;
    const ifaces = {}, warnings = [];
    if (eth === undefined || eth === null) return {ok: true, ifaces, warnings};
    if (typeof eth !== "object" || Array.isArray(eth)) return {ok: false, error: `${file}: Error in network definition: 'ethernets' must be a mapping`};
    const bad = (name, msg) => ({ok: false, error: `${file}: Error in network definition: ${name}: ${msg}`});
    for (const [name, def] of Object.entries(eth)) {
        const d = def && typeof def === "object" ? def : {};
        for (const key of Object.keys(d)) if (!IF_KEYS.has(key)) return bad(name, `unknown key '${key}'`);
        const out = {dhcp: d.dhcp4 === true, addrs: [], gateway: "", dns: [], search: "", routes: []};
        for (const a of [].concat(d.addresses || [])) {
            const text2 = String(a);
            if (!text2.includes("/")) return bad(name, `address '${text2}' is missing /prefixlength`);
            const c = parseCidr(text2);
            if (!c) return bad(name, `malformed address '${text2}', must be X.X.X.X/NN`);
            const herr = hostIpError(c.ip, c.prefix);
            if (herr) warnings.push(`WARNING: ${name}: address ${text2} ${herr}`);
            out.addrs.push(c);
        }
        if (d.gateway4 !== undefined) {
            if (!ipValid(String(d.gateway4))) return bad(name, `invalid IPv4 address '${d.gateway4}' for gateway4`);
            out.gateway = String(d.gateway4);
            warnings.push(`** (generate) WARNING: \`gateway4\` has been deprecated, use default routes instead.`);
        }
        for (const r of [].concat(d.routes || [])) {
            if (!r || typeof r !== "object") return bad(name, "routes entries must be mappings with 'to' and 'via'");
            if (r.via === undefined || !ipValid(String(r.via))) return bad(name, `invalid IP address '${r.via ?? ""}' in route 'via'`);
            const to = String(r.to ?? "");
            if (to === "default" || to === "0.0.0.0/0") out.gateway = out.gateway || String(r.via);
            else {
                const c = parseCidr(to);
                if (!c) return bad(name, `invalid route destination '${to}'`);
                out.routes.push({net: network(c.ip, c.prefix), mask: c.prefix, via: String(r.via)});
            }
        }
        const ns = d.nameservers;
        if (ns && typeof ns === "object") {
            for (const key of Object.keys(ns)) if (key !== "addresses" && key !== "search") return bad(name, `unknown key '${key}' in nameservers`);
            for (const s of [].concat(ns.addresses || [])) {
                if (!ipValid(String(s))) return bad(name, `malformed address '${s}', must be X.X.X.X`);
                out.dns.push(String(s));
            }
            out.search = [].concat(ns.search || [])[0] || "";
        }
        ifaces[name] = out;
    }
    return {ok: true, ifaces, warnings};
}

export function netplanFiles(os) {
    return Object.keys(os.files).filter(p => /^\/etc\/netplan\/[^/]+\.ya?ml$/.test(p)).sort();
}

/** Bütün OS şəbəkə vəziyyətini sıfırlayır (yüklənmədə və `netplan apply`-dan əvvəl). */
export function clearNet(lab, dev) {
    for (const port of nics(dev)) {
        if (port.l3.dhcp) { try { lab.engine?.dhcpRelease?.(dev.id, port.id); } catch (err) { /* ignore */ } }
        port.l3.ip = ""; port.l3.mask = 0; port.l3.dhcp = false;
    }
    dev.cfg.gateway = "";
    dev.cfg.dns = [];
    dev.cfg.routes = [];
    dev.os.search = "";
}

/** DHCP müştərisi (mühərrik varsa). → {ok, lease, reason} */
export function dhcp(lab, dev, port) {
    const eng = lab.engine;
    port.l3.dhcp = true;
    if (!eng?.dhcpRenew) return {ok: false, reason: "no-engine"};
    let res;
    try { res = eng.dhcpRenew(dev.id, port.id); } catch (err) { return {ok: false, reason: "error"}; }
    if (!res?.ok || !res.lease) return {ok: false, reason: res?.reason || "no-offer"};
    const lease = res.lease;
    port.l3.ip = lease.ip;
    port.l3.mask = maskToPrefix(lease.mask) ?? port.l3.mask;
    if (lease.gateway && !dev.cfg.gateway) dev.cfg.gateway = lease.gateway;
    if (lease.dns?.length && !(dev.cfg.dns || []).length) dev.cfg.dns = [...lease.dns];
    return {ok: true, lease};
}

/**
 * Netplan fayllarını oxuyub tətbiq edir. Səhv olduqda HEÇ NƏ dəyişmir (real `netplan apply` kimi).
 * → {ok, lines:[çıxış], errors:[...]}
 */
export function applyNetplan(lab, dev) {
    const os = dev.os;
    const files = netplanFiles(os);
    const merged = {}, lines = [];
    for (const file of files) {
        const res = parseNetplan(os.files[file], file);
        if (!res.ok) return {ok: false, lines: [res.error], errors: [res.error]};
        lines.push(...res.warnings);
        Object.assign(merged, res.ifaces);
    }
    clearNet(lab, dev);
    const byName = Object.fromEntries(nics(dev).map(p => [p.id, p]));
    for (const [name, conf] of Object.entries(merged)) {
        const port = byName[name];
        if (!port) { lines.push(`WARNING: interface ${name} is defined in netplan but does not exist on this system`); continue; }
        if (conf.addrs.length) {
            port.l3.ip = conf.addrs[0].ip; port.l3.mask = conf.addrs[0].prefix;
        }
        if (conf.gateway && !dev.cfg.gateway) {
            dev.cfg.gateway = conf.gateway;
            if (conf.addrs.length && !sameSubnet(conf.gateway, conf.addrs[0].ip, conf.addrs[0].prefix)) lines.push(`WARNING: ${name}: gateway ${conf.gateway} is not on-link for ${conf.addrs[0].ip}/${conf.addrs[0].prefix}`);
        }
        for (const d of conf.dns) if (!dev.cfg.dns.includes(d)) dev.cfg.dns.push(d);
        if (conf.search) os.search = conf.search;
        dev.cfg.routes.push(...conf.routes);
        if (conf.dhcp && !conf.addrs.length) {
            const res = dhcp(lab, dev, port);
            if (!res.ok) lines.push(`WARNING: ${name}: DHCP: no lease obtained (no DHCPOFFER received)`);
        }
    }
    return {ok: true, lines, errors: []};
}
