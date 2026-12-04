// İT laboratoriyası — saxta brauzerin / curl-un «HTTP» qatı: URL → DNS → TCP → səhifə modeli.
// Real şəbəkə sorğusu YOXDUR — hər şey `lab.engine` üzərindən laboratoriya dünyasında hesablanır.
import {eng, hostRunning, adapters, mediaState, resolveName, deliveredTo, isIp} from "./pc_net.js";

const SEP = ":" + "//";
const WEB_NAMES = new Set(["http", "https", "web", "www", "admin", "gui"]);

/** "intranet.lab/yol", "10.0.0.5:8080", "https…" → {ok, scheme, host, port, path, href} */
export function parseUrl(text) {
    let raw = String(text || "").trim();
    if (!raw || /\s/.test(raw)) return {ok: false, raw};
    let scheme = "http";
    const m = /^([a-z][a-z0-9+.-]*):\/\//i.exec(raw);
    if (m) { scheme = m[1].toLowerCase(); raw = raw.slice(m[0].length); }
    if (scheme !== "http" && scheme !== "https") return {ok: false, raw};
    const slash = raw.search(/[/?#]/);
    const authority = slash < 0 ? raw : raw.slice(0, slash);
    let path = slash < 0 ? "/" : raw.slice(slash);
    if (!path.startsWith("/")) path = "/" + path;
    const hm = /^([a-z0-9.-]+)(?::(\d{1,5}))?$/i.exec(authority);
    if (!hm || !hm[1] || hm[1].startsWith(".") || hm[1].endsWith("-")) return {ok: false, raw};
    const host = hm[1].toLowerCase();
    if (/^[\d.]+$/.test(host) && !isIp(host)) return {ok: false, raw};
    const port = hm[2] ? Number(hm[2]) : scheme === "https" ? 443 : 80;
    if (port < 1 || port > 65535) return {ok: false, raw};
    const std = (scheme === "http" && port === 80) || (scheme === "https" && port === 443);
    return {ok: true, scheme, host, port, path, href: scheme + SEP + host + (std ? "" : ":" + port) + (path === "/" ? "" : path)};
}

const ERRORS = {
    ERR_INVALID_URL: ["Ünvan düzgün deyil", "Yazdığınız ünvan veb ünvan kimi oxunmur.", ["Ünvanı yoxlayın: məsələn intranet.lab və ya 192.168.10.5"]],
    ERR_INTERNET_DISCONNECTED: ["Şəbəkə bağlantısı yoxdur", "Kompüter heç bir şəbəkəyə qoşulmayıb.", ["Şəbəkə kabelini və ya Wi‑Fi bağlantısını yoxlayın", "«Şəbəkə parametrləri»ndə IP ünvanın olduğuna baxın"]],
    DNS_PROBE_FINISHED_BAD_CONFIG: ["Sayta daxil olmaq mümkün deyil", "DNS server təyin edilməyib — ad IP ünvana çevrilə bilmir.", ["Şəbəkə parametrlərində DNS serveri yoxlayın", "Əmr sətrində: nslookup " + "<ad>"]],
    DNS_PROBE_FINISHED_NXDOMAIN: ["Sayta daxil olmaq mümkün deyil", "Bu adın IP ünvanı tapılmadı.", ["Adda hərf səhvi olmadığını yoxlayın", "DNS serverdə bu ad üçün qeyd (A record) varmı?", "Əmr sətrində: nslookup " + "<ad>"]],
    DNS_PROBE_FINISHED_NO_INTERNET: ["Sayta daxil olmaq mümkün deyil", "DNS server cavab vermir.", ["DNS serverə ping gedirmi?", "Şlüz (gateway) və marşrutları yoxlayın"]],
    ERR_ADDRESS_UNREACHABLE: ["Sayta daxil olmaq mümkün deyil", "Bu ünvana gedən yol yoxdur.", ["Şlüz (default gateway) təyin olunubmu?", "Əmr sətrində: tracert ilə paketin harada dayandığına baxın"]],
    ERR_CONNECTION_TIMED_OUT: ["Sayta daxil olmaq mümkün deyil", "Server cavab vermək üçün çox uzun vaxt apardı.", ["Server işləyirmi və şəbəkəyə qoşuludurmu?", "Arada firewall və ya ACL bu portu bağlaya bilər", "Əmr sətrində: ping və tracert"]],
    ERR_CONNECTION_REFUSED: ["Sayta daxil olmaq mümkün deyil", "Server bağlantını rədd etdi.", ["Serverdə veb xidməti işə salınıbmı?", "Port nömrəsi düzgündürmü?"]],
    ERR_EMPTY_RESPONSE: ["Səhifə işləmir", "Server heç bir məlumat göndərmədi.", ["Veb xidmətinin konfiqurasiyasını yoxlayın"]],
    HTTP_404: ["404 — Səhifə tapılmadı", "Server işləyir, amma bu ünvanda səhifə yoxdur.", ["Ünvanın yolunu (path) yoxlayın"]],
};

const REASON_TO_CODE = {
    "service-down": "ERR_CONNECTION_REFUSED",
    "no-gateway": "ERR_ADDRESS_UNREACHABLE", "no-route": "ERR_ADDRESS_UNREACHABLE",
    "no-ip": "ERR_INTERNET_DISCONNECTED", "wifi-down": "ERR_INTERNET_DISCONNECTED",
};

export function httpError(code, extra = {}) {
    const [title, text, tips] = ERRORS[code] || ERRORS.ERR_CONNECTION_TIMED_OUT;
    return {ok: false, code, title, text, tips: [...tips], ...extra};
}

function sitePage(dev, service, url) {
    const byHost = service?.pages?.[url.host] || dev.cfg?.sites?.[url.host] || service?.sites?.[url.host];
    let page = byHost || service?.page || null;
    if (!page && dev.kind === "isp") {
        page = {title: url.host, kind: "site", body: [
            {h: url.host},
            "Bu, laboratoriya «internetində»ki nümunə saytdır. Səhifənin açılması o deməkdir ki, kompüteriniz internetə çıxa bilir: ad DNS ilə tapıldı, paketlər şlüzdən və NAT-dan keçdi.",
            {note: "Nümunə sayt — real internet deyil."},
        ]};
    }
    if (!page) page = {title: dev.cfg?.hostname || dev.name, kind: "device", body: []};
    if (typeof page === "string") page = {title: url.host, body: page};
    const sub = url.path !== "/" ? page.paths?.[url.path] ?? page.paths?.[url.path.replace(/\/$/, "")] : null;
    if (sub) page = typeof sub === "string" ? {title: page.title, body: sub} : sub;
    else if (url.path !== "/" && page.paths && page.strict) return null;
    return {title: page.title || url.host, kind: page.kind || "site", body: page.body ?? "", links: page.links || [], icon: page.icon || ""};
}

/**
 * Brauzer sorğusu. Qaytarır:
 *  {ok:true, url, ip, target (devId), service, page:{title, kind, body, links}, secure}
 *  {ok:false, code, title, text, tips:[…], reason?, detail?, url?}
 */
export function fetchPage(lab, devId, address, opts = {}) {
    const url = parseUrl(address);
    if (!url.ok) return httpError("ERR_INVALID_URL");
    const dev = lab.dev(devId);
    if (!dev || !hostRunning(dev)) return httpError("ERR_INTERNET_DISCONNECTED", {url});
    const online = adapters(dev).some(a => a.port.l3?.ip && mediaState(lab, dev, a.port).up);
    if (!online) return httpError("ERR_INTERNET_DISCONNECTED", {url});
    const name = resolveName(lab, devId, url.host);
    if (!name.ok) {
        const noDns = !(dev.cfg?.dns || []).length;
        const code = noDns ? "DNS_PROBE_FINISHED_BAD_CONFIG" : name.reason === "dns-fail" || name.reason === "nxdomain" ? "DNS_PROBE_FINISHED_NXDOMAIN" : "DNS_PROBE_FINISHED_NO_INTERNET";
        return httpError(code, {url, reason: name.reason, detail: name.detail || ""});
    }
    const tcp = eng(lab, "tcp", devId, name.ip, url.port, opts.quiet ? {quiet: true} : undefined);
    if (!tcp) return httpError("ERR_CONNECTION_TIMED_OUT", {url, reason: "no-engine", detail: "Şəbəkə mühərriki qoşulmayıb."});
    if (!tcp.ok) return httpError(REASON_TO_CODE[tcp.reason] || "ERR_CONNECTION_TIMED_OUT", {url, ip: name.ip, reason: tcp.reason, detail: tcp.detail || ""});
    const target = deliveredTo(lab, tcp, name.ip);
    if (!target) return httpError("ERR_EMPTY_RESPONSE", {url, ip: name.ip});
    const services = (target.services || []).filter(sv => sv.proto !== "udp" && sv.up !== false && sv.port === url.port);
    const service = services.find(sv => WEB_NAMES.has(sv.name) || sv.page || sv.pages) || services[0] || null;
    const page = sitePage(target, service, url);
    if (!page) return httpError("HTTP_404", {url, ip: name.ip, target: target.id, status: 404});
    return {ok: true, status: 200, url, ip: name.ip, target: target.id, service: service?.name || "", page, secure: url.scheme === "https"};
}

/** Səhifə gövdəsini sadə mətn sətirlərinə çevirir (curl çıxışı, `http` yoxlamasının `expect`-i). */
export function pageText(page) {
    const out = [];
    const walk = item => {
        if (item == null) return;
        if (typeof item === "string") { out.push(...item.split("\n")); return; }
        if (Array.isArray(item)) { item.forEach(walk); return; }
        for (const key of ["h", "p", "note", "code"]) if (item[key]) out.push(String(item[key]));
        if (item.list) item.list.forEach(x => out.push("- " + x));
        if (item.table) item.table.forEach(row => out.push([].concat(row).join(" | ")));
    };
    walk(page?.body);
    return out;
}

/** `http` yoxlaması: {from, url|to, expect?} — brauzer səhifəni aça bilirmi. */
export function httpCheck(lab, check) {
    const res = fetchPage(lab, check.from, check.url || check.to, {quiet: true});
    if (!res.ok) return {ok: false, detail: `${res.text} (${res.code})${res.detail ? " — " + res.detail : ""}`};
    if (check.expect) {
        const hay = [res.page.title, ...pageText(res.page)].join("\n").toLowerCase();
        if (!hay.includes(String(check.expect).toLowerCase())) return {ok: false, detail: `Səhifə açıldı, amma gözlənilən məzmun («${check.expect}») yoxdur.`};
    }
    return {ok: true, detail: `Səhifə açıldı: ${res.page.title}`};
}

export function curlLines(lab, dev, args) {
    const flags = args.filter(a => a.startsWith("-"));
    const address = args.find(a => !a.startsWith("-"));
    if (!address) return ["curl: try 'curl --help' for more information"];
    const res = fetchPage(lab, dev.id, address);
    const url = parseUrl(address);
    const host = url.ok ? url.host : address;
    if (!res.ok) {
        if (res.code === "ERR_INVALID_URL") return [`curl: (3) URL rejected: Malformed input to a URL function`];
        if (res.code.startsWith("DNS_")) return [`curl: (6) Could not resolve host: ${host}`];
        if (res.code === "ERR_CONNECTION_REFUSED") return [`curl: (7) Failed to connect to ${host} port ${url.port} after 12 ms: Connection refused`];
        if (res.code === "HTTP_404") return ["<html><head><title>404 Not Found</title></head>", "<body><h1>Not Found</h1></body></html>"];
        if (res.code === "ERR_INTERNET_DISCONNECTED" || res.code === "ERR_ADDRESS_UNREACHABLE") return [`curl: (7) Failed to connect to ${host} port ${url.port} after 0 ms: Couldn't connect to server`];
        return [{text: `curl: (28) Failed to connect to ${host} port ${url.port} after 21043 ms: Timed out`, delay: 1800}];
    }
    const head = ["HTTP/1.1 200 OK", "Server: lab-httpd", "Content-Type: text/html; charset=utf-8", "Connection: close", ""];
    if (flags.includes("-I") || flags.includes("--head")) return head;
    const body = ["<!doctype html>", `<html><head><title>${res.page.title}</title></head>`, "<body>", ...pageText(res.page).map(l => "  " + l), "</body></html>"];
    return flags.includes("-i") || flags.includes("-v") ? [...head, ...body] : body;
}
