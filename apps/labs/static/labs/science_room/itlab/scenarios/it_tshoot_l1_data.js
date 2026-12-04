// İT laboratoriyası · «Nasazlıq biletləri: fiziki qat» — işləyən kampusun məlumatları (rəflər, cihazlar, kabellər).
// Ssenari deyil (default ixrac yoxdur): it_tshoot_l1.js build()-i bunu oxuyur.
// Ünvan planı: düz şəbəkə 10.20.0.0/24 (VLAN 1), CORE SVI .1, SRV-FAYL .10, vHost-lar .21–.24, istifadəçilər .101–.104.

export const NET = {server: "10.20.0.10", gw: "10.20.0.1", hosts: [["vh1", "10.20.0.21"], ["vh2", "10.20.0.22"], ["vh3", "10.20.0.23"], ["vh4", "10.20.0.24"]]};

/** [kompüter, IP] — hamısı /24, şlüz NET.gw. */
export const OFFICE = [["pcmhs", "10.20.0.101"], ["pcqbl", "10.20.0.102"], ["pcdek", "10.20.0.103"], ["pcktb", "10.20.0.104"]];

const VH = [1, 2, 3, 4].map(n => ({id: `vh${n}`, model: "srv-2u", name: `VH-0${n}`, rack: "r2", u: 1 + (n - 1) * 3, on: true, util: 0.6}));

export const S = {
    racks: [
        {id: "r1", name: "RƏF-01 (şəbəkə)", units: 42},
        {id: "r2", name: "RƏF-02 (virtualizasiya)", units: 42},
        {id: "rb", name: "RƏF-B (B binası)", units: 24},
    ],
    // rack/u: quraşdırma (u:0 → şaquli PDU, side), feed: PDU-nun divar xətti, on: güc düyməsi, util: CPU yükü (0…1)
    devices: [
        {id: "pdu1a", model: "pdu-8", name: "PDU-1A", rack: "r1", u: 0, side: "left", feed: "A"},
        {id: "pdu1b", model: "pdu-8", name: "PDU-1B", rack: "r1", u: 0, side: "right", feed: "B"},
        {id: "ppa", model: "pp-24", name: "PP-01", rack: "r1", u: 42},
        {id: "sw1m", model: "sw-24g", name: "SW-1MRT", rack: "r1", u: 41, on: true},
        {id: "sw2m", model: "sw-24g", name: "SW-2MRT", rack: "r1", u: 40, on: true},
        {id: "core", model: "sw-l3-24x", name: "CORE", rack: "r1", u: 38, on: true},
        {id: "srvfayl", model: "srv-2u", name: "SRV-FAYL", rack: "r1", u: 3},
        {id: "pdu2a", model: "pdu-8", name: "PDU-2A", rack: "r2", u: 0, side: "left", feed: "A"},
        {id: "pdu2b", model: "pdu-8", name: "PDU-2B", rack: "r2", u: 0, side: "right", feed: "B"},
        {id: "pp2", model: "pp-24", name: "PP-02", rack: "r2", u: 40},
        ...VH,
        {id: "pdub1", model: "pdu-8", name: "PDU-B1", rack: "rb", u: 1, feed: "A"},
        {id: "swktb", model: "sw-24g", name: "SW-KTB", rack: "rb", u: 20, on: true},
        {id: "wp104", model: "wallport", name: "WP-104"},
        {id: "wp106", model: "wallport", name: "WP-106"},
        {id: "wp210", model: "wallport", name: "WP-210"},
        {id: "pcmhs", model: "pc", name: "PC-MHS", on: true},
        {id: "pcqbl", model: "pc", name: "PC-QBL", on: true},
        {id: "pcdek", model: "pc", name: "PC-DEK", on: true},
        {id: "pcktb", model: "pc", name: "PC-KTB", on: true},
    ],
    // Qida kabelləri (Qida C13): ikiqat PSU-lar A/B PDU-lara, tək PSU-lu kommutatorlar bir PDU-ya.
    power: [
        ["sw1m:psu1", "pdu1a:out1"], ["sw2m:psu1", "pdu1b:out1"],
        ["core:psu1", "pdu1a:out2"], ["core:psu2", "pdu1b:out2"],
        ["srvfayl:psu1", "pdu1a:out3"], ["srvfayl:psu2", "pdu1b:out3"],
        ...[1, 2, 3, 4].flatMap(n => [[`vh${n}:psu1`, `pdu2a:out${n}`], [`vh${n}:psu2`, `pdu2b:out${n}`]]),
        ["swktb:psu1", "pdub1:out1"],
    ],
    sfps: [["core", "Te0/2", "sfp-lx"], ["swktb", "Gi0/25", "sfp-lx"]],
    // [a, b, kabel, uzunluq m, etiket]
    data: [
        ["pcmhs:eth0", "wp104:1", "cat6", 3, "WP-104 ↔ PC-MHS"],
        ["wp104:R1", "ppa:R4", "cat6", 35, "PP-01/04 ↔ OTAQ 104"],
        ["ppa:4", "sw1m:Gi0/4", "cat6", 1, "SW-1MRT Gi0/4 ↔ PP-01/04"],
        ["pcqbl:eth0", "wp106:1", "cat6", 3, "WP-106 ↔ PC-QBL"],
        ["wp106:R1", "ppa:R6", "cat6", 41, "PP-01/06 ↔ OTAQ 106"],
        ["ppa:6", "sw1m:Gi0/6", "cat6", 1, "SW-1MRT Gi0/6 ↔ PP-01/06"],
        ["pcdek:eth0", "wp210:1", "cat6", 3, "WP-210 ↔ PC-DEK"],
        ["wp210:R1", "ppa:R10", "cat6", 62, "PP-01/10 ↔ OTAQ 210"],
        ["ppa:10", "sw2m:Gi0/10", "cat6", 1, "SW-2MRT Gi0/10 ↔ PP-01/10"],
        ["sw1m:Gi0/24", "core:Gi0/1", "cat6", 1, "CORE Gi0/1 ↔ SW-1MRT"],
        ["sw2m:Gi0/24", "core:Gi0/2", "cat6", 1, "CORE Gi0/2 ↔ SW-2MRT"],
        ["srvfayl:eno1", "core:Gi0/10", "cat6", 2, "CORE Gi0/10 ↔ SRV-FAYL"],
        ...[1, 2, 3, 4].map(n => [`vh${n}:eno1`, `core:Gi0/1${n}`, "cat6", 5, `CORE Gi0/1${n} ↔ VH-0${n}`]),
        ["core:Te0/2", "swktb:Gi0/25", "fiber-sm", 1200, "CORE Te0/2 ↔ KTB Gi0/25"],
        ["pcktb:eth0", "swktb:Gi0/5", "cat6", 25, "KTB Gi0/5 ↔ PC-KTB"],
    ],
    cli: {
        core: ["enable", "configure terminal", "interface vlan 1", "ip address 10.20.0.1 255.255.255.0", "no shutdown", "end", "write memory"],
        swktb: ["enable", "configure terminal", "interface Gi0/24", "description EHTIYAT - istifade olunmur", "shutdown", "end", "write memory"],
    },
};
