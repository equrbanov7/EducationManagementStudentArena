// İT laboratoriyası — şəbəkə mühərriki (`lab.engine`): kataloq + L1/L2/L3 + süzgəclər + NAT + xidmətlər + diaqnostika.
// Saf JS, DOM yoxdur, determinikdir. Bütün nəticələr cari dünyadan tənbəl hesablanır və `world.rev`-ə görə keşlənir —
// dünyanı dəyişən hər kəs `lab.changed(...)` çağırmalıdır (əks halda köhnə nəticə görünə bilər; `engine.invalidate()` var).
//
//   import {installNet} from "./engine.js";  const lab = createLab(); installNet(lab);
//   lab.engine.ping("pc1", "10.0.0.1") → {ok, sent, recv, rtt, reason, detail, hops}
import {install as installCatalog} from "./catalog.js";
import {getSnap, invalidate, liveness} from "./net_snapshot.js";
import {linkState, portState, neighbors} from "./l1.js";
import {wifiClients, wifiState} from "./wifi.js";
import {loops} from "./l2.js";
import {stpInfo} from "./net_stp.js";
import {nodes, nodeOf, routeTable, lookup} from "./l3.js";
import {natTable, clearNat} from "./nat.js";
import {macTable, arpTable, interfaces, duplicates} from "./net_tables.js";
import {dhcpRenew, dhcpRelease, leases, leaseOf, autoDhcp} from "./services.js";
import {ping, traceroute, tcp, udp, resolve} from "./diag.js";
import {REASONS, explain, explainLink, reasonTitle, l1Text} from "./net_reasons.js";
import {registerNetChecks} from "./net_checks.js";
import {installCounters, countersOf, clearCounters} from "./net_counters.js";

export {REASONS, explain, reasonTitle};

export function installNet(lab) {
    installCatalog(lab);
    const snap = () => getSnap(lab);
    const auto = {rev: -1};

    lab.engine = {
        REASONS,
        // ── diaqnostika ──
        ping: (src, dst, opts) => ping(lab, src, dst, opts),
        traceroute: (src, dst, opts) => traceroute(lab, src, dst, opts),
        tcp: (src, dst, port, opts) => tcp(lab, src, dst, port, opts),
        udp: (src, dst, port, opts) => udp(lab, src, dst, port, opts),
        resolve: (src, name) => resolve(lab, src, name),
        // ── DHCP ──
        dhcpRenew: (devId, portId, opts) => dhcpRenew(lab, devId, portId, opts),
        dhcpRelease: (devId, portId) => dhcpRelease(lab, devId, portId),
        leases: devId => leases(snap(), devId),
        lease: (devId, portId) => leaseOf(snap(), devId, portId),
        // ── L1 ──
        linkState(linkId) { const st = linkState(snap(), linkId); return {...st, detail: explainLink(st)}; },
        portState(devId, portId) { const st = portState(snap(), devId, portId); return {...st, detail: explainLink(st)}; },
        neighbors: devId => neighbors(snap(), devId),
        /** İnterfeys xəta sayğacları (boş birləşdirici / flap): {crc, input, resets, flaps} */
        counters: (devId, portId) => countersOf(lab, devId, portId),
        clearCounters: devId => clearCounters(lab, devId),
        // ── L2 ──
        macTable: switchId => macTable(snap(), switchId),
        loops: () => loops(snap()),
        stp: devId => stpInfo(snap(), devId),
        wifiClients: apId => wifiClients(snap(), apId),
        wifiState(devId) { const st = wifiState(snap(), devId); return {...st, detail: st.up ? "" : l1Text(st.reason)}; },
        duplicates: () => duplicates(snap()),
        // ── L3 ──
        arpTable: devId => arpTable(snap(), devId),
        routeTable: devId => routeTable(snap(), devId),
        interfaces: devId => interfaces(snap(), devId),
        /** Marşrut axtarışı: ünvan üçün seçilən marşrut → {net, mask, via, if, type, metric} | null */
        lookup(devId, ip) {
            const node = nodeOf(snap(), devId), r = node ? lookup(snap(), node, ip) : null;
            return r ? {net: r.route.net, mask: r.route.mask, via: r.route.via, if: r.outIf.id, type: r.route.type, metric: r.route.metric} : null;
        },
        natTable: devId => natTable(snap(), devId),
        clearNat: devId => clearNat(snap(), devId),
        /** Cihaz şəbəkədə cavab verə bilirmi: {alive, why} */
        alive(devId) { const dev = lab.world.devices[devId]; return dev ? liveness(snap(), dev) : {alive: false, why: "bad-target"}; },
        /** Ünvanın sahibləri: [{dev, node, if, up}] */
        ipOwners: ip => (nodes(snap()).ipIndex.get(ip) || []).map(i => ({dev: i.node.dev.id, node: i.node.id, if: i.id, up: i.up && i.node.alive})),
        // ── köməkçi ──
        explain, reasonTitle, explainLink,
        invalidate: () => invalidate(lab),
    };

    registerNetChecks(lab, () => autoDhcp(lab, auto));
    installCounters(lab);
    lab.onTick(() => { autoDhcp(lab, auto); });
    return lab.engine;
}

export const install = installNet;
