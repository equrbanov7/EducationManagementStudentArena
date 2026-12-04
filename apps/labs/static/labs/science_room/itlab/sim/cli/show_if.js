// NOS CLI — interfeys «show» əmrləri: ip interface brief, interfaces [x], status, trunk, switchport, description.
import {dataPorts, longName, shortName} from "./ifnames.js";
import {compressList, macDots, pad, lpad} from "./util.js";
import {allowedText, ifRows, portState, portVlans} from "./view.js";

const SFP_MEDIA = {"sfp-sx": "1000BaseSX SFP", "sfp-lx": "1000BaseLX SFP", "sfp-t": "1000BaseT SFP",
    "sfpp-sr": "SFP-10GBase-SR", "sfpp-lr": "SFP-10GBase-LR"};

export function mediaType(lab, port) {
    if (port.media === "rj45") return "10/100/1000BaseTX";
    if (port.sfp) return SFP_MEDIA[port.sfp] || port.sfp;
    const link = port.link ? lab.world.links[port.link] : null;
    if (link?.cable === "dac") return "SFP-10GBase-CU";
    return "Not Present";
}

export function showIpIntBrief(c) {
    const out = [`${pad("Interface", 23)}${pad("IP-Address", 16)}OK? Method Status                Protocol`];
    for (const r of ifRows(c.lab, c.dev)) {
        out.push(`${pad(longName(r.id), 23)}${pad(r.ip || "unassigned", 16)}YES ${pad(r.method, 7)}${pad(r.status, 22)}${r.proto}`);
    }
    return out;
}

function speedText(mbps) {
    return mbps >= 1000 ? `${mbps / 1000 >= 10 ? "10Gb/s" : "1000Mb/s"}` : `${mbps}Mb/s`;
}

// Sayğaclar: sabit toxumdan (port MAC-ı) + iş vaxtından törəyən inandırıcı ədədlər; link aşağıdırsa artmır.
function counters(c, port, st) {
    const seed = parseInt(String(port.mac || "0").replace(/[^0-9a-f]/gi, "").slice(-4) || "0", 16);
    const up = Math.max(0, c.lab.world.clock - (c.dev.nv?.bootAt || 0));
    const active = st.up ? 1 : 0;
    const pin = active * Math.floor(up * (3 + (seed % 7)) + (seed % 50));
    const pout = active * Math.floor(up * (2 + (seed % 5)) + (seed % 30));
    const link = port.link ? c.lab.world.links[port.link] : null;
    let live = null;                                        // mühərrikin sayğacları: flap / boş birləşdirici (link qalxmış olsa da qalır)
    try { live = c.lab.engine?.counters?.(c.dev.id, port.id) || null; } catch (err) { live = null; }
    const crc = (link && link.ok === false ? 40 + (seed % 60) : 0) + (live?.crc || 0);
    return {pin, pout, bin: pin * (180 + (seed % 400)), bout: pout * (160 + (seed % 300)), crc, rate: active * (800 + (seed % 9) * 1000),
        resets: 1 + (live?.resets || 0)};
}

function physDetail(c, port) {
    const {lab, dev} = c;
    const st = portState(lab, dev, port);
    const status = st.oper === "admin-down" ? "administratively down" : st.up ? "up" : "down";
    const note = st.oper === "admin-down" ? "disabled" : st.up ? "connected" : st.oper === "err" ? "err-disabled" : "notconnect";
    const out = [`${longName(port.id)} is ${status}, line protocol is ${st.up ? "up" : "down"} (${note})`];
    const hw = port.speed >= 10000 ? "Ten Gigabit Ethernet" : "Gigabit Ethernet";
    out.push(`  Hardware is ${hw}, address is ${macDots(port.mac)} (bia ${macDots(port.mac)})`);
    if (port.desc) out.push(`  Description: ${port.desc}`);
    if (port.l3?.ip) out.push(`  Internet address is ${port.l3.ip}/${port.l3.mask}`);
    const bw = (st.up ? st.speed : port.speed) || 1000;
    out.push(`  MTU 1500 bytes, BW ${bw * 1000} Kbit/sec, DLY 10 usec,`);
    out.push("     reliability 255/255, txload 1/255, rxload 1/255");
    out.push("  Encapsulation ARPA, loopback not set");
    const extra = dev.cfg.ifx?.[port.id] || {};
    const duplex = extra.duplex && extra.duplex !== "auto" ? `${extra.duplex[0].toUpperCase()}${extra.duplex.slice(1)}-duplex` : st.up ? "Full-duplex" : "Auto-duplex";
    const speed = extra.speed && extra.speed !== "auto" ? `${extra.speed}Mb/s` : st.up ? speedText(bw) : "Auto-speed";
    out.push(`  ${duplex}, ${speed}, media type is ${mediaType(lab, port)}`);
    const n = counters(c, port, st);
    out.push(`  Last input ${st.up ? "00:00:00" : "never"}, output ${st.up ? "00:00:00" : "never"}, output hang never`);
    out.push(`  5 minute input rate ${n.rate} bits/sec, ${Math.floor(n.rate / 4000)} packets/sec`);
    out.push(`  5 minute output rate ${Math.floor(n.rate * 0.8)} bits/sec, ${Math.floor(n.rate / 5000)} packets/sec`);
    out.push(`     ${n.pin} packets input, ${n.bin} bytes, 0 no buffer`);
    out.push(`     ${n.crc} input errors, ${n.crc} CRC, 0 frame, 0 overrun, 0 ignored`);
    out.push(`     ${n.pout} packets output, ${n.bout} bytes, 0 underruns`);
    out.push(`     0 output errors, 0 collisions, ${n.resets} interface resets`);
    return out;
}

function virtDetail(c, row) {
    const {dev} = c;
    const out = [`${longName(row.id)} is ${row.status}, line protocol is ${row.proto}`];
    if (row.kind === "svi") {
        const mac = dataPorts(dev)[0]?.mac;
        out.push(`  Hardware is EtherSVI, address is ${macDots(mac)} (bia ${macDots(mac)})`);
    } else {
        const parent = dev.ports.find(p => p.id === row.id.split(".")[0]);
        out.push(`  Hardware is Gigabit Ethernet, address is ${macDots(parent?.mac)} (bia ${macDots(parent?.mac)})`);
    }
    const desc = row.kind === "svi" ? dev.cfg.svis?.[row.id.slice(4)]?.desc : dev.cfg.subifs?.[row.id]?.desc;
    if (desc) out.push(`  Description: ${desc}`);
    if (row.ip) out.push(`  Internet address is ${row.ip}/${row.mask}`);
    out.push("  MTU 1500 bytes, BW 1000000 Kbit/sec, DLY 10 usec,");
    if (row.kind === "sub") out.push(`  Encapsulation 802.1Q Virtual LAN, Vlan ID  ${dev.cfg.subifs[row.id].vlan || "not set"}.`);
    else out.push("  Encapsulation ARPA, loopback not set");
    return out;
}

/** show interfaces [x] */
export function showInterfaces(c, a) {
    const rows = ifRows(c.lab, c.dev);
    const pick = a.target ? rows.filter(r => r.id === a.target.id) : rows;
    if (a.target && !pick.length) return ["% Interface is not configured"];
    return pick.flatMap(r => (r.kind === "phys" ? physDetail(c, c.dev.ports.find(p => p.id === r.id)) : virtDetail(c, r)));
}

function statusWord(st) {
    return st.oper === "admin-down" ? "disabled" : st.up ? "connected" : st.oper === "err" ? "err-disabled" : "notconnect";
}

/** show interfaces status */
export function showIntStatus(c) {
    const {lab, dev} = c;
    const out = ["", `${pad("Port", 10)}${pad("Name", 19)}${pad("Status", 13)}${pad("Vlan", 11)}${pad("Duplex", 8)}${pad("Speed", 7)}Type`];
    for (const port of dataPorts(dev)) {
        const st = portState(lab, dev, port);
        const vlan = !port.l2 ? "routed" : port.l2.mode === "trunk" ? "trunk" : String(port.l2.vlan);
        const extra = dev.cfg.ifx?.[port.id] || {};
        const duplex = extra.duplex && extra.duplex !== "auto" ? extra.duplex : st.up ? "a-full" : "auto";
        const speed = extra.speed && extra.speed !== "auto" ? extra.speed : st.up ? `a-${st.speed >= 10000 ? "10G" : st.speed}` : "auto";
        out.push(`${pad(shortName(port.id), 10)}${pad((port.desc || "").slice(0, 18), 19)}${pad(statusWord(st), 13)}${pad(vlan, 11)}${lpad(duplex, 6)}  ${lpad(speed, 6)} ${mediaType(lab, port)}`);
    }
    return out;
}

/** show interfaces description */
export function showIntDescription(c) {
    const out = [`${pad("Interface", 31)}${pad("Status", 15)}${pad("Protocol", 9)}Description`];
    for (const r of ifRows(c.lab, c.dev)) {
        const desc = r.kind === "phys" ? c.dev.ports.find(p => p.id === r.id)?.desc
            : r.kind === "svi" ? c.dev.cfg.svis?.[r.id.slice(4)]?.desc : c.dev.cfg.subifs?.[r.id]?.desc;
        out.push(`${pad(shortName(r.id), 31)}${pad(r.status === "administratively down" ? "admin down" : r.status, 15)}${pad(r.proto, 9)}${desc || ""}`);
    }
    return out;
}

/** show interfaces trunk */
export function showIntTrunk(c) {
    const {lab, dev} = c;
    const trunks = dataPorts(dev).filter(p => p.l2?.mode === "trunk" && portState(lab, dev, p).up);
    if (!trunks.length) return [""];
    const name = p => pad(shortName(p.id), 12);
    const out = ["", `${pad("Port", 12)}${pad("Mode", 17)}${pad("Encapsulation", 15)}${pad("Status", 14)}Native vlan`];
    for (const p of trunks) out.push(`${name(p)}${pad("on", 17)}${pad("802.1q", 15)}${pad("trunking", 14)}${p.l2.native || 1}`);
    out.push("", `${pad("Port", 12)}Vlans allowed on trunk`);
    for (const p of trunks) out.push(`${name(p)}${allowedText(p)}`);
    out.push("", `${pad("Port", 12)}Vlans allowed and active in management domain`);
    for (const p of trunks) out.push(`${name(p)}${compressList(portVlans(dev, p)) || "none"}`);
    out.push("", `${pad("Port", 12)}Vlans in spanning tree forwarding state and not pruned`);
    for (const p of trunks) out.push(`${name(p)}${compressList(portVlans(dev, p)) || "none"}`);
    return out;
}

/** show interfaces [x] switchport */
export function showIntSwitchport(c, a) {
    const {lab, dev} = c;
    const ports = a.target ? dataPorts(dev).filter(p => p.id === a.target.id) : dataPorts(dev);
    const out = [];
    for (const p of ports) {
        out.push(`Name: ${shortName(p.id)}`);
        if (!p.l2) { out.push("Switchport: Disabled", ""); continue; }
        const st = portState(lab, dev, p);
        const vlanName = id => dev.cfg.vlans?.[id]?.name || (id === 1 ? "default" : "Inactive");
        out.push("Switchport: Enabled");
        out.push(`Administrative Mode: ${p.l2.mode === "trunk" ? "trunk" : "static access"}`);
        out.push(`Operational Mode: ${!st.up ? "down" : p.l2.mode === "trunk" ? "trunk" : "static access"}`);
        out.push("Administrative Trunking Encapsulation: dot1q");
        out.push(`Access Mode VLAN: ${p.l2.vlan} (${vlanName(p.l2.vlan)})`);
        out.push(`Trunking Native Mode VLAN: ${p.l2.native || 1} (${vlanName(p.l2.native || 1)})`);
        out.push(`Voice VLAN: ${p.l2.voice || "none"}`);
        out.push(`Trunking VLANs Enabled: ${p.l2.allowed === "all" ? "ALL" : allowedText(p)}`, "");
    }
    return out;
}
