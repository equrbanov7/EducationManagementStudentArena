// İT laboratoriyası — VLAN port semantikası və sadələşdirilmiş STP (dövrə aşkarlanması).
// VLAN: access port teqsiz kadrı öz VLAN-ına salır; trunk teqli kadrları yalnız «allowed» siyahısındadırsa keçirir,
//       teqsiz kadr «native» VLAN-a düşür; VLAN kommutatorun bazasında (cfg.vlans) yoxdursa kadr atılır.
// STP:  cfg.stp (standart true) açıq olan kommutator dövrəni görür və bir portu bloklayır (determinik seçim:
//       kök körpü = ən kiçik prioritet+MAC; kökdən uzaq uc bloklanır). İki STP-siz kommutator arasında dövrə
//       qalırsa — yayım fırtınası (broadcast storm): `loops()` onu qaytarır, həmin VLAN-da trafik işləmir.
import {memo, powered} from "./net_snapshot.js";
import {segments, DATA_MEDIA, endKey} from "./l1.js";

export const isSwitch = dev => dev?.kind === "switch" || dev?.kind === "l3switch";
export const stpOn = dev => isSwitch(dev) && dev.cfg?.stp !== false;

export function vlanExists(dev, vlan) { return Number(vlan) === 1 || !!dev.cfg?.vlans?.[vlan]; }

function allowed(l2, vlan) {
    const list = l2.allowed, v = Number(vlan);
    if (list === "all" || list === undefined || list === null) return true;
    if (Array.isArray(list)) return list.some(x => Number(x) === v);
    if (list === "none") return false;
    return String(list).split(",").some(part => {            // "10,20,30-35" yazılışı da qəbul olunur
        const [a, b] = part.split("-").map(Number);
        return b === undefined ? a === v : v >= a && v <= b;
    });
}

/**
 * Kommutator portuna daxil olan kadrın VLAN-ı → {vlan} və ya {drop: kod, vlan?}.
 * Kodlar: "tag-on-access" (access porta yad teqli kadr), "not-allowed" (trunk siyahısında yoxdur), "vlan-missing".
 */
export function ingressVlan(dev, port, tag) {
    const l2 = port.l2;
    let vlan;
    if (l2.mode === "trunk") {
        vlan = tag === null ? Number(l2.native) || 1 : Number(tag);
        if (!allowed(l2, vlan)) return {drop: "not-allowed", vlan};
    } else {
        const access = Number(l2.vlan) || 1;
        if (tag === null) vlan = access;
        else if (Number(tag) === access || (l2.voice && Number(tag) === Number(l2.voice))) vlan = Number(tag);
        else return {drop: "tag-on-access", vlan: Number(tag)};
    }
    if (!vlanExists(dev, vlan)) return {drop: "vlan-missing", vlan};
    return {vlan};
}

/** VLAN `vlan` kadrı bu portdan necə çıxır: undefined (çıxmır) | null (teqsiz) | ədəd (802.1Q teqi). */
export function egressTag(dev, port, vlan) {
    const l2 = port.l2, v = Number(vlan);
    if (l2.mode === "trunk") {
        if (!allowed(l2, v)) return undefined;
        return v === (Number(l2.native) || 1) ? null : v;
    }
    if (v === (Number(l2.vlan) || 1)) return null;
    if (l2.voice && v === Number(l2.voice)) return v;
    return undefined;
}

/** Portun daşıdığı VLAN-lar (kommutatorun bazasında mövcud olanlar). */
export function portVlans(dev, port) {
    const l2 = port.l2;
    if (!l2) return [];
    const known = [1, ...Object.keys(dev.cfg?.vlans || {}).map(Number)];
    const set = new Set(known.filter(v => egressTag(dev, port, v) !== undefined));
    return [...set].sort((a, b) => a - b);
}

/** L2 körpüləmə portudurmu (kommutatorun switchport-u və ya telefonun lan/pc portu). */
export function bridgePort(dev, port) {
    if (!port || !DATA_MEDIA.has(port.media)) return false;
    if (isSwitch(dev)) return !!port.l2;
    return dev.kind === "phone";
}

function carries(dev, port, vlan) {
    if (dev.kind === "phone") return true;
    return vlanExists(dev, vlan) && egressTag(dev, port, vlan) !== undefined;
}

const COST = speed => (speed >= 10000 ? 2 : speed >= 1000 ? 4 : speed >= 100 ? 19 : 100);

export function bridgeId(dev) {
    const prio = Number(dev.cfg?.stpPriority ?? 32768);
    const mac = dev.ports.find(p => p.mac)?.mac || dev.id;
    return `${String(prio).padStart(5, "0")}.${mac}`;
}

function makeUf() {
    const parent = new Map();
    const find = x => { if (!parent.has(x)) parent.set(x, x); let r = x; while (parent.get(r) !== r) r = parent.get(r); parent.set(x, r); return r; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra === rb) return false; parent.set(ra, rb); return true; };
    return {find, union};
}

/**
 * → {blocked:Set<"dev:port">, roles:Map<"dev:port", "root"|"designated"|"alternate">, rootOf:Map<devId, kökDevId>,
 *    loops:[{vlan, vlans:[..], devices:[..]}], loopSet:Set<"dev#vlan">}
 */
export function stp(snap) {
    return memo(snap, "stp", () => {
        const world = snap.world;
        const out = {blocked: new Set(), roles: new Map(), rootOf: new Map(), loops: [], loopSet: new Set()};
        const edges = [], done = new Set();
        for (const seg of segments(snap).byEnd.values()) {
            if (!seg.up || !seg.b) continue;
            const ka = endKey(seg.a.dev, seg.a.port), kb = endKey(seg.b.dev, seg.b.port);
            const id = ka < kb ? `${ka}~${kb}` : `${kb}~${ka}`;
            if (done.has(id)) continue;
            done.add(id);
            const da = world.devices[seg.a.dev], db = world.devices[seg.b.dev];
            const pa = da.ports.find(p => p.id === seg.a.port), pb = db.ports.find(p => p.id === seg.b.port);
            if (!bridgePort(da, pa) || !bridgePort(db, pb)) continue;
            edges.push({id, a: seg.a, b: seg.b, da, db, pa, pb, cost: COST(seg.speed)});
        }
        if (!edges.length) return out;
        edges.sort((x, y) => (x.id < y.id ? -1 : 1));
        findStorms(edges, out);
        blockRedundant(edges, out);
        return out;
    });
}

/** STP-siz kommutatorlar arasında qalan dövrələr (VLAN üzrə). */
function findStorms(edges, out) {
    const free = edges.filter(e => !stpOn(e.da) && !stpOn(e.db));
    if (!free.length) return;
    const vlans = new Set([1]);
    for (const e of free) for (const [dev, port] of [[e.da, e.pa], [e.db, e.pb]]) {
        if (isSwitch(dev)) for (const v of portVlans(dev, port)) vlans.add(v);
    }
    const groups = new Map();
    for (const vlan of [...vlans].sort((a, b) => a - b)) {
        const uf = makeUf(), live = free.filter(e => carries(e.da, e.pa, vlan) && carries(e.db, e.pb, vlan));
        const looped = [];
        for (const e of live) if (!uf.union(e.a.dev, e.b.dev)) looped.push(e);
        const roots = new Set(looped.map(e => uf.find(e.a.dev)));
        for (const root of roots) {
            const devs = new Set();
            for (const e of live) if (uf.find(e.a.dev) === root) { devs.add(e.a.dev); devs.add(e.b.dev); }
            const list = [...devs].sort();
            for (const d of list) out.loopSet.add(`${d}#${vlan}`);
            const key = list.join(",");
            if (!groups.has(key)) groups.set(key, {vlan, vlans: [], devices: list});
            groups.get(key).vlans.push(vlan);
        }
    }
    out.loops.push(...groups.values());
}

/** Vahid STP ağacı: artıq (ağaca düşməyən) linklərdə bir uc bloklanır. */
function blockRedundant(edges, out) {
    const uf = makeUf();
    for (const e of edges) if (!stpOn(e.da) && !stpOn(e.db)) uf.union(e.a.dev, e.b.dev);
    const active = edges.filter(e => stpOn(e.da) || stpOn(e.db));
    const comp = makeUf();
    for (const e of edges) comp.union(e.a.dev, e.b.dev);
    const byComp = new Map();
    for (const e of edges) for (const dev of [e.da, e.db]) {
        const c = comp.find(dev.id);
        if (!byComp.has(c)) byComp.set(c, new Map());
        byComp.get(c).set(dev.id, dev);
    }
    for (const [c, devs] of byComp) {
        const stpDevs = [...devs.values()].filter(stpOn).sort((x, y) => (bridgeId(x) < bridgeId(y) ? -1 : 1));
        if (!stpDevs.length) continue;
        const root = stpDevs[0];
        for (const d of devs.keys()) out.rootOf.set(d, root.id);
        const mine = active.filter(e => comp.find(e.a.dev) === c);
        const dist = new Map([[uf.find(root.id), 0]]), parent = new Map(), settled = new Set();
        const tie = (e, from) => `${bridgeId(from === e.a.dev ? e.da : e.db)}|${e.id}`;
        for (;;) {
            let cur = null;
            for (const [node, d] of dist) if (!settled.has(node) && (cur === null || d < dist.get(cur) || (d === dist.get(cur) && node < cur))) cur = node;
            if (cur === null) break;
            settled.add(cur);
            for (const e of mine) {
                const sa = uf.find(e.a.dev), sb = uf.find(e.b.dev);
                if (sa === sb || (sa !== cur && sb !== cur)) continue;
                const next = sa === cur ? sb : sa, fromDev = sa === cur ? e.a.dev : e.b.dev;
                if (settled.has(next)) continue;
                const nd = dist.get(cur) + e.cost, old = dist.get(next);
                const better = old === undefined || nd < old || (nd === old && tie(e, fromDev) < parent.get(next).tie);
                if (better) { dist.set(next, nd); parent.set(next, {edge: e, tie: tie(e, fromDev)}); }
            }
        }
        const treeEdges = new Map([...parent].map(([node, p]) => [p.edge.id, node]));
        for (const e of mine) {
            const ka = endKey(e.a.dev, e.a.port), kb = endKey(e.b.dev, e.b.port);
            if (treeEdges.has(e.id)) {
                const child = treeEdges.get(e.id), aIsChild = uf.find(e.a.dev) === child;
                out.roles.set(aIsChild ? ka : kb, "root");
                out.roles.set(aIsChild ? kb : ka, "designated");
                continue;
            }
            const rank = (dev, devId) => [dist.get(uf.find(devId)) ?? 0, bridgeId(dev), e.id];
            const ends = [{key: ka, dev: e.da, r: rank(e.da, e.a.dev), other: kb}, {key: kb, dev: e.db, r: rank(e.db, e.b.dev), other: ka}]
                .filter(x => stpOn(x.dev));
            ends.sort((x, y) => (y.r[0] - x.r[0]) || (x.r[1] < y.r[1] ? 1 : x.r[1] > y.r[1] ? -1 : (x.key < y.key ? 1 : -1)));
            const lose = ends[0];
            out.blocked.add(lose.key);
            out.roles.set(lose.key, "alternate");
            if (!out.roles.has(lose.other)) out.roles.set(lose.other, "designated");
        }
    }
}

/** `show spanning-tree` üçün: {enabled, bridgeId, root, isRoot, ports:[{port, role, state}]} */
export function stpInfo(snap, devId) {
    const dev = snap.world.devices[devId];
    if (!dev || !isSwitch(dev)) return null;
    const st = stp(snap), segs = segments(snap);
    const rootId = st.rootOf.get(devId) || devId;
    const ports = [];
    for (const port of dev.ports) {
        if (!bridgePort(dev, port)) continue;
        const key = endKey(devId, port.id), seg = segs.byEnd.get(key);
        if (!seg || !seg.up) continue;
        const role = st.roles.get(key) || "designated";
        ports.push({port: port.id, role, state: st.blocked.has(key) ? "BLK" : "FWD", cost: COST(seg.speed)});
    }
    const root = snap.world.devices[rootId];
    return {enabled: stpOn(dev) && powered(snap, dev), bridgeId: bridgeId(dev), root: rootId, rootBridgeId: bridgeId(root), isRoot: rootId === devId, ports};
}
