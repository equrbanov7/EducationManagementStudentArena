// İT laboratoriyası — şəbəkə tapşırıq yoxlamaları (lab.checks): ping, tcp, dns, dhcp, link, cfg, port, vlan, route, noloop.
// Yoxlamalar «packet» hadisəsi yaymır (tez-tez işə düşür). Dünyaya toxunan yeganə şey: ping/tcp/dns/dhcp yoxlamasından
// əvvəl DHCP müştərilərinin fon işi (`sync`) — VLAN-ı dəyişmiş və ya linki düşüb-qalxmış müştəri icarəsini yeniləyir.
import {getSnap} from "./net_snapshot.js";
import {ping, tcp, udp, resolve} from "./diag.js";
import {leaseOf} from "./services.js";
import {segmentsBetween, linkState} from "./l1.js";
import {loops} from "./l2.js";
import {nodeOf, lookup} from "./l3.js";
import {l1Text} from "./net_reasons.js";

/** Nöqtəli yol: "cfg.hostname", "ports[0].l3.ip", 'cfg.subifs["Gi0/0.10"].vlan'; nöqtəli açarlar üçün acgöz axtarış. */
export function getPath(root, path) {
    const tokens = [];
    String(path || "").replace(/\[(?:"([^"]*)"|'([^']*)'|([^\]]*))\]|[^.[\]]+/g, (m, dq, sq, raw) => {
        tokens.push({key: dq ?? sq ?? raw ?? m, bracket: dq !== undefined || sq !== undefined || raw !== undefined});
        return m;
    });
    let cur = root;
    for (let i = 0; i < tokens.length; i++) {
        if (cur === null || cur === undefined) return undefined;
        let key = tokens[i].key;
        if (Array.isArray(cur) && !/^\d+$/.test(key)) {                 // massivdə id/name ilə axtarış: ports.Gi0/1
            const hit = cur.find(x => x && (x.id === key || x.name === key));
            if (hit !== undefined) { cur = hit; continue; }
        }
        if (typeof cur === "object" && !(key in cur) && !tokens[i].bracket) {
            let joined = key, found = false;
            for (let j = i + 1; j < tokens.length && !tokens[j].bracket; j++) {
                joined += `.${tokens[j].key}`;
                if (joined in cur) { key = joined; i = j; found = true; break; }
            }
            if (!found) return undefined;
        }
        cur = cur[key];
    }
    return cur;
}

function same(a, b) {
    if (a === b) return true;
    if (a === null || b === null || a === undefined || b === undefined) return false;
    if (typeof a !== "object" && typeof b !== "object") return String(a) === String(b);
    if (Array.isArray(a) !== Array.isArray(b) || typeof a !== typeof b) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => same(a[k], b[k]));
}

/** Obyekt alt-çoxluq uyğunluğu: want-ın hər açarı actual-da eyni dəyərdədir. */
function subset(actual, want) {
    if (want === null || typeof want !== "object") return same(actual, want);
    if (actual === null || typeof actual !== "object") return false;
    if (Array.isArray(want)) return Array.isArray(actual) && want.every(w => actual.some(x => subset(x, w)));
    return Object.keys(want).every(k => subset(actual[k], want[k]));
}

const OPS = ["equals", "matches", "includes", "exists", "gte", "lte", "in", "not"];

/** Dəyər gözləntiyə uyğundurmu. Gözlənti sadə dəyər və ya {equals|matches|includes|exists|gte|lte|in|not}. */
export function matchValue(actual, want) {
    if (want !== null && typeof want === "object" && !Array.isArray(want) && OPS.some(op => op in want)) {
        if ("exists" in want && (actual !== undefined && actual !== null && actual !== "") !== !!want.exists) return false;
        if ("equals" in want && !same(actual, want.equals)) return false;
        if ("not" in want && same(actual, want.not)) return false;
        if ("matches" in want && !new RegExp(want.matches, "i").test(String(actual ?? ""))) return false;
        if ("gte" in want && !(Number(actual) >= Number(want.gte))) return false;
        if ("lte" in want && !(Number(actual) <= Number(want.lte))) return false;
        if ("in" in want && !want.in.some(x => same(actual, x))) return false;
        if ("includes" in want) {
            if (Array.isArray(actual)) { if (!actual.some(x => subset(x, want.includes))) return false; }
            else if (actual && typeof actual === "object") { if (!subset(actual, want.includes) && !(String(want.includes) in actual)) return false; }
            else if (!String(actual ?? "").includes(String(want.includes))) return false;
        }
        return true;
    }
    return same(actual, want);
}

const show = v => (v === undefined ? "yoxdur" : typeof v === "object" ? JSON.stringify(v) : String(v));

function checkLink(lab, c) {
    const snap = getSnap(lab);
    const segs = [...segmentsBetween(snap, c.a, c.b), ...segmentsBetween(snap, c.b, c.a)];
    const states = segs.map(seg => ({up: seg.up, reason: seg.reason, cables: seg.links.map(id => snap.world.links[id]?.cable)}));
    if (!states.length) {                                    // passiv uclu (patch panel) birbaşa kabel
        const devOf = end => String(end).split(":")[0], portOf = end => (String(end).includes(":") ? String(end).slice(String(end).indexOf(":") + 1) : null);
        const hit = (end, want) => end.dev === devOf(want) && (portOf(want) === null || end.port === portOf(want));
        for (const link of Object.values(snap.world.links)) {
            if ((hit(link.a, c.a) && hit(link.b, c.b)) || (hit(link.a, c.b) && hit(link.b, c.a))) {
                const st = linkState(snap, link.id);
                states.push({up: st.up, reason: st.reason, cables: [link.cable]});
            }
        }
    }
    if (!states.length) return {ok: false, detail: `${c.a} ↔ ${c.b} arasında kabel yoxdur.`};
    const fits = states.filter(s => !c.cable || s.cables.includes(c.cable));
    if (!fits.length) return {ok: false, detail: `${c.a} ↔ ${c.b}: tələb olunan kabel növü «${c.cable}» deyil.`};
    if (c.up === false) return {ok: true, detail: "Kabel taxılıb."};
    const up = fits.find(s => s.up);
    return up ? {ok: true, detail: "Link yuxarıdır."} : {ok: false, detail: `${c.a} ↔ ${c.b}: link aşağıdır — ${l1Text(fits[0].reason)}.`};
}

export function registerNetChecks(lab, sync = () => {}) {
    const quiet = {quiet: true, count: 1};
    const LIVE = new Set(["ping", "tcp", "dns", "dhcp"]);
    const reg = (type, fn) => lab.checks.register(type, LIVE.has(type) ? (l, c) => { sync(); return fn(l, c); } : fn);

    reg("ping", (l, c) => { const r = ping(l, c.from, c.to, {...quiet, srcIf: c.srcIf}); return {ok: r.ok, detail: r.detail, reason: r.reason}; });
    reg("tcp", (l, c) => { const r = (c.proto === "udp" ? udp : tcp)(l, c.from, c.to, c.port, quiet); return {ok: r.ok, detail: r.detail, reason: r.reason}; });
    reg("dns", (l, c) => {
        const r = resolve(l, c.from, c.name);
        if (r.ok && c.expect && r.ip !== c.expect) return {ok: false, detail: `«${c.name}» ${r.ip} ünvanına həll olunur, gözlənilən: ${c.expect}.`};
        return {ok: r.ok, detail: r.detail, reason: r.reason};
    });
    reg("dhcp", (l, c) => {
        const r = leaseOf(getSnap(l), c.dev, c.port);
        return r.ok ? {ok: true, detail: `DHCP icarəsi var: ${r.ip}.`} : {ok: false, detail: `${c.dev}: DHCP ilə alınmış ünvan yoxdur.`};
    });
    reg("link", checkLink);
    reg("cfg", (l, c) => {
        const dev = l.world.devices[c.dev];
        if (!dev) return {ok: false, detail: `Cihaz tapılmadı: ${c.dev}`};
        const value = getPath(dev, c.path), want = {};
        for (const op of OPS) if (op in c) want[op] = c[op];
        if (!Object.keys(want).length) want.exists = true;
        const ok = matchValue(value, want);
        return {ok, detail: ok ? "" : `${dev.name}: ${c.path} = ${show(value)}`};
    });
    reg("port", (l, c) => {
        const dev = l.world.devices[c.dev], port = dev?.ports.find(p => p.id === c.port);
        if (!port) return {ok: false, detail: `Port tapılmadı: ${c.dev}:${c.port}`};
        for (const [path, want] of Object.entries(c.where || {})) {
            const value = getPath(port, path);
            if (!matchValue(value, want)) return {ok: false, detail: `${dev.name} ${c.port}: ${path} = ${show(value)}`};
        }
        return {ok: true, detail: ""};
    });
    reg("vlan", (l, c) => {
        const dev = l.world.devices[c.dev], vlan = dev?.cfg?.vlans?.[c.id];
        if (!vlan) return {ok: false, detail: `${dev?.name || c.dev}: VLAN ${c.id} yaradılmayıb.`};
        if (c.name && String(vlan.name || "").toLowerCase() !== String(c.name).toLowerCase()) {
            return {ok: false, detail: `${dev.name}: VLAN ${c.id} adı «${vlan.name || ""}», gözlənilən «${c.name}».`};
        }
        return {ok: true, detail: ""};
    });
    reg("route", (l, c) => {
        const snap = getSnap(l), node = nodeOf(snap, c.dev);
        if (!node) return {ok: false, detail: `Cihaz tapılmadı: ${c.dev}`};
        const r = lookup(snap, node, c.to);
        if (!r) return {ok: false, detail: `${node.name}: ${c.to} üçün marşrut yoxdur.`};
        if (c.via && c.via !== (r.route.via || "connected")) return {ok: false, detail: `${node.name}: ${c.to} üçün marşrut ${r.route.via || "birbaşa"} üzərindəndir, gözlənilən: ${c.via}.`};
        if (c.if && c.if !== r.outIf.id) return {ok: false, detail: `${node.name}: ${c.to} üçün çıxış interfeysi ${r.outIf.id}, gözlənilən: ${c.if}.`};
        if (c.kind && c.kind !== r.route.type) return {ok: false, detail: `${node.name}: marşrut növü ${r.route.type}, gözlənilən: ${c.kind}.`};
        return {ok: true, detail: ""};
    });
    reg("noloop", l => {
        const found = loops(getSnap(l));
        return found.length ? {ok: false, detail: `L2 dövrəsi var (VLAN ${found[0].vlan}): ${found[0].devices.join(", ")}.`} : {ok: true, detail: ""};
    });
}
