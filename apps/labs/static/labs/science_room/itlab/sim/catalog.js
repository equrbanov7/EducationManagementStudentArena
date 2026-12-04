// İT laboratoriyası — avadanlıq kataloqu (uydurma məhsul xətti; real marka/model yoxdur).
// MODELS[key]  — cihaz modelləri (portlar fiziki ardıcıllıqla: soldan sağa, üst sıra birinci)
// CABLES[key]  — kabellər (`ends` — hansı port növünə taxılır; linkin qalxması l1.js-də hesablanır)
// SFPS[key]    — SFP/SFP+ modulları
// Model `defaults`-ı world.addDevice tətbiq edir: {cfg, os, hw, voice, services, on, ports:{[id]:{…}}}.

/** Ardıcıl port siyahısı: range("Gi0/", 1, 24, {media:"rj45", speed:1000}) → Gi0/1 … Gi0/24 */
export function range(prefix, from, to, spec = {}) {
    const out = [];
    for (let n = from; n <= to; n++) out.push({id: `${prefix}${n}`, ...spec});
    return out;
}

const GE = {media: "rj45", speed: 1000, face: "front"};
const GE_REAR = {media: "rj45", speed: 1000, face: "rear"};
const SFP = {media: "sfp", speed: 1000, face: "front"};
const SFPP = {media: "sfp+", speed: 10000, face: "front"};
const CONSOLE = {id: "console", media: "console", speed: 0, face: "front", role: "console"};
const psu = n => range("psu", 1, n, {media: "power", speed: 0, face: "rear", role: "psu"});
const usb = (n, face = "front") => range("usb", 1, n, {media: "usb", speed: 0, face, role: "usb"});

const NET_SERVICES = [{name: "telnet", proto: "tcp", port: 23, up: true}, {name: "ssh", proto: "tcp", port: 22, up: false}];
const SWITCH_CFG = {vlans: {1: {name: "default"}}, svis: {}, ipRouting: false, routes: [], stp: true};
const ROUTER_CFG = {ipRouting: true, routes: [], subifs: {}, acls: {}, aclBind: {}};

function serverDefaults(bays, cpu, ramGB) {
    return {
        cfg: {routes: [], dns: [], gateway: ""},
        os: {state: "off"},
        hw: {
            cpu: {...cpu}, ramGB,
            bays: Array.from({length: bays}, (_, slot) => ({slot, disk: null})),
            raid: {arrays: []},
            bmc: {ip: "", mask: 0, gateway: "", user: "admin", media: null},
            boot: {order: ["disk", "cd", "pxe"], mode: "uefi"},
        },
    };
}

const HOST_CFG = {gateway: "", dns: [], routes: []};

// Provayder buludunun «internet»i: sənədləşdirmə diapazonları (RFC 5737), uydurma saytlar.
const ISP_ZONE = {
    "dns.example.az": "198.51.100.53",
    "www.example.az": "198.51.100.80",
    "portal.example.az": "198.51.100.81",
    "xeber.example.az": "198.51.100.82",
    "bulud.example.az": "198.51.100.83",
    "mail.example.az": "198.51.100.25",
    "ntp.example.az": "198.51.100.123",
    "archive.example.az": "198.51.100.84",   // Linux paket güzgüsü (apt) — sim/server/util.js MIRROR_HOST
};
const ISP_SITES = {
    "www.example.az": {title: "Example AZ", body: "Sınaq saytı — internet bağlantınız işləyir."},
    "portal.example.az": {title: "Portal", body: "Tələbə portalı (nümunə)."},
    "xeber.example.az": {title: "Xəbərlər", body: "Günün xəbərləri (nümunə)."},
    "bulud.example.az": {title: "Bulud", body: "Bulud xidmətləri (nümunə)."},
    "archive.example.az": {title: "Paket arxivi", body: "Linux Server 24 LTS paket güzgüsü (nümunə)."},
};
const ISP_DEFAULTS = {
    on: true,
    cfg: {
        ipRouting: true, routes: [],
        loopbacks: {
            Lo0: {ip: "198.51.100.1", mask: 32}, Lo53: {ip: "198.51.100.53", mask: 32}, Lo80: {ip: "198.51.100.80", mask: 32},
            Lo81: {ip: "198.51.100.81", mask: 32}, Lo82: {ip: "198.51.100.82", mask: 32}, Lo83: {ip: "198.51.100.83", mask: 32}, Lo84: {ip: "198.51.100.84", mask: 32},
            Lo25: {ip: "198.51.100.25", mask: 32}, Lo123: {ip: "198.51.100.123", mask: 32}, Lo8: {ip: "8.8.8.8", mask: 32},
        },
        dnsZone: ISP_ZONE,
        dhcp: {
            enabled: true, leases: {},
            pools: [
                {name: "WAN-A", net: "203.0.113.0", mask: 24, gateway: "203.0.113.1", dns: ["198.51.100.53"],
                    start: "203.0.113.100", end: "203.0.113.199", excluded: [], options: {}},
                {name: "WAN-B", net: "192.0.2.0", mask: 24, gateway: "192.0.2.1", dns: ["198.51.100.53"],
                    start: "192.0.2.100", end: "192.0.2.199", excluded: [], options: {}},
            ],
        },
    },
    ports: {
        "Gi0/0": {l3: {ip: "203.0.113.1", mask: 24, dhcp: false}, desc: "Müştəri xətti A (mis)"},
        "Gi0/1": {sfp: "sfp-lx", l3: {ip: "192.0.2.1", mask: 24, dhcp: false}, desc: "Müştəri xətti B (optika, SM)"},
    },
    services: [
        {name: "dns", proto: "udp", port: 53, up: true}, {name: "dns-tcp", proto: "tcp", port: 53, up: true},
        {name: "http", proto: "tcp", port: 80, up: true, sites: ISP_SITES},
        {name: "https", proto: "tcp", port: 443, up: true, sites: ISP_SITES},
        {name: "smtp", proto: "tcp", port: 25, up: true, bind: "198.51.100.25"},
        {name: "ntp", proto: "udp", port: 123, up: true},
    ],
};

const list = [
    // ── marşrutlaşdırıcılar ──
    {key: "rt-4g", kind: "router", title: "Marşrutlaşdırıcı RT-4G", line: "RT-4G", rack: {u: 1, depth: "short"},
        summary: "Dörd gigabit portlu filial marşrutlaşdırıcısı: şəbəkələri birləşdirir, NAT və DHCP edir.",
        watts: {idle: 18, max: 30}, btu: 102, weightKg: 2.8,
        ports: [...range("Gi0/", 0, 3, GE), CONSOLE, ...psu(1)],
        caps: ["l3", "nat", "dhcp", "acl"], defaults: {cfg: ROUTER_CFG, services: NET_SERVICES}},
    {key: "rt-edge", kind: "router", title: "Sərhəd marşrutlaşdırıcısı RT-EDGE", line: "RT-EDGE", rack: {u: 1, depth: "full"},
        summary: "Provayderə çıxış üçün: iki mis, iki optik (SFP) port və ehtiyat qida bloku.",
        watts: {idle: 45, max: 90}, btu: 307, weightKg: 5.4,
        ports: [...range("Gi0/", 0, 1, GE), ...range("Gi0/", 2, 3, SFP), CONSOLE, ...psu(2)],
        caps: ["l3", "nat", "dhcp", "acl"], defaults: {cfg: ROUTER_CFG, services: NET_SERVICES}},

    // ── kommutatorlar ──
    {key: "sw-8", kind: "switch", title: "Masaüstü kommutator SW-8", line: "SW-8", rack: null,
        summary: "Səkkiz portlu kiçik kommutator: otaqda bir neçə kompüteri şəbəkəyə qoşur (VLAN dəstəyi var).",
        watts: {idle: 6, max: 10}, btu: 34, weightKg: 0.6,
        ports: [...range("Gi0/", 1, 8, GE), {...CONSOLE, face: "rear"}, ...psu(1)],
        caps: ["l2"], defaults: {cfg: SWITCH_CFG, services: NET_SERVICES}},
    {key: "sw-24g", kind: "switch", title: "Kommutator SW-24G", line: "SW-24G", rack: {u: 1, depth: "short"},
        summary: "24 gigabit portlu idarə olunan giriş kommutatoru, dörd SFP uplink yuvası ilə.",
        watts: {idle: 22, max: 38}, btu: 130, weightKg: 3.1,
        ports: [...range("Gi0/", 1, 24, GE), ...range("Gi0/", 25, 28, SFP), CONSOLE, ...psu(1)],
        caps: ["l2"], defaults: {cfg: SWITCH_CFG, services: NET_SERVICES}},
    {key: "sw-24p", kind: "switch", title: "PoE kommutator SW-24P", line: "SW-24P PoE+", rack: {u: 1, depth: "short"},
        summary: "SW-24G-nin PoE+ variantı: telefonları və Wi-Fi nöqtələrini şəbəkə kabeli ilə qidalandırır.",
        watts: {idle: 35, max: 410}, btu: 1400, weightKg: 4.6, poeBudgetW: 370,
        ports: [...range("Gi0/", 1, 24, {...GE, poe: true}), ...range("Gi0/", 25, 28, SFP), CONSOLE, ...psu(1)],
        caps: ["l2", "poe"], defaults: {cfg: SWITCH_CFG, services: NET_SERVICES}},
    {key: "sw-l3-24x", kind: "l3switch", title: "L3 kommutator SW-L3-24X", line: "SW-L3-24X", rack: {u: 1, depth: "full"},
        summary: "Nüvə/paylayıcı kommutator: VLAN-lar arasında marşrutlaşdırma (SVI) və 10G SFP+ uplinklər.",
        watts: {idle: 60, max: 120}, btu: 410, weightKg: 6.2,
        ports: [...range("Gi0/", 1, 24, GE), ...range("Te0/", 1, 4, SFPP),
            {id: "mgmt", ...GE, role: "mgmt"}, CONSOLE, ...psu(2)],
        caps: ["l2", "l3", "dhcp", "acl"], defaults: {cfg: {...SWITCH_CFG, acls: {}, aclBind: {}}, services: NET_SERVICES}},

    // ── təhlükəsizlik ──
    {key: "fw-200", kind: "firewall", title: "Şəbəkə ekranı FW-200", line: "FW-200", rack: {u: 1, depth: "full"},
        summary: "Zonalı firewall: zonalar arasında standart olaraq hər şey qadağandır, icazələr qayda ilə verilir.",
        watts: {idle: 40, max: 75}, btu: 256, weightKg: 4.9,
        ports: [{id: "Gi0/0", ...GE, role: "wan"}, {id: "Gi0/1", ...GE, role: "lan"}, {id: "Gi0/2", ...GE, role: "dmz"},
            ...range("Gi0/", 3, 5, GE), {id: "mgmt", ...GE, role: "mgmt"}, CONSOLE, ...psu(2)],
        caps: ["l3", "nat", "fw", "dhcp", "acl"],
        defaults: {cfg: {...ROUTER_CFG, zones: {}, policies: []},
            services: [...NET_SERVICES, {name: "https", proto: "tcp", port: 443, up: true}]}},

    // ── serverlər / saxlama ──
    {key: "srv-1u", kind: "server", title: "Server SRV-1U", line: "SRV-1U", rack: {u: 1, depth: "full"},
        summary: "Bir yuvalı (1U) server: iki şəbəkə portu, BMC uzaqdan idarəetmə, dörd disk yuvası, iki qida bloku.",
        watts: {idle: 110, max: 350}, btu: 1194, weightKg: 14,
        ports: [{id: "eno1", ...GE_REAR}, {id: "eno2", ...GE_REAR}, {id: "bmc", ...GE_REAR, role: "bmc"},
            ...usb(2, "front"), {id: "vga", media: "usb", speed: 0, face: "rear", role: "vga"}, ...psu(2)],
        caps: ["host", "hv", "dhcp"], bays: 4, cpu: {sockets: 1, cores: 8}, ramGB: 32,
        defaults: serverDefaults(4, {sockets: 1, cores: 8}, 32)},
    {key: "srv-2u", kind: "server", title: "Server SRV-2U", line: "SRV-2U", rack: {u: 2, depth: "full"},
        summary: "İki yuvalı (2U) güclü server: dörd gigabit + iki 10G SFP+ port, səkkiz disk yuvası — virtuallaşdırma üçün.",
        watts: {idle: 180, max: 750}, btu: 2559, weightKg: 26,
        ports: [...range("eno", 1, 4, GE_REAR), {id: "ens1f0", ...SFPP, face: "rear"}, {id: "ens1f1", ...SFPP, face: "rear"},
            {id: "bmc", ...GE_REAR, role: "bmc"}, ...usb(2, "front"),
            {id: "vga", media: "usb", speed: 0, face: "rear", role: "vga"}, ...psu(2)],
        caps: ["host", "hv", "dhcp"], bays: 8, cpu: {sockets: 2, cores: 16}, ramGB: 128,
        defaults: serverDefaults(8, {sockets: 2, cores: 16}, 128)},
    {key: "nas-4", kind: "nas", title: "Şəbəkə anbarı NAS-4", line: "NAS-4", rack: {u: 1, depth: "short"},
        summary: "Dörd diskli şəbəkə anbarı: ortaq qovluqlar və ehtiyat nüsxələr üçün (RAID ilə).",
        watts: {idle: 30, max: 70}, btu: 239, weightKg: 7.5,
        ports: [{id: "eth0", ...GE_REAR}, {id: "eth1", ...GE_REAR}, ...usb(1, "front"), ...psu(1)],
        caps: ["host", "nas"], bays: 4, cpu: {sockets: 1, cores: 4}, ramGB: 8,
        defaults: {cfg: HOST_CFG,
            hw: {cpu: {sockets: 1, cores: 4}, ramGB: 8, bays: Array.from({length: 4}, (_, slot) => ({slot, disk: null})),
                raid: {arrays: []}, boot: {order: ["disk"], mode: "uefi"}},
            services: [{name: "smb", proto: "tcp", port: 445, up: true}, {name: "http", proto: "tcp", port: 80, up: true}]}},
    {key: "vm", kind: "vm", title: "Virtual maşın", line: "VM", rack: null,
        summary: "Hipervizorun (vHost) üzərində işləyən virtual maşın; şəbəkəyə virtual kommutatorla qoşulur.",
        watts: {idle: 0, max: 0},
        ports: [{id: "eth0", media: "rj45", speed: 10000, face: "rear", role: "vnic"}],
        caps: ["host", "virtual"], defaults: {cfg: HOST_CFG, os: {state: "off"}, on: true}},

    // ── telefoniya ──
    {key: "pbx-50", kind: "pbx", title: "IP-ATS PBX-50", line: "IP-ATS 50", rack: {u: 1, depth: "short"},
        summary: "Ofis telefon stansiyası: daxili nömrələr (SIP), şəhər xətləri (FXO) və analoq telefonlar (FXS).",
        watts: {idle: 20, max: 45}, btu: 154, weightKg: 3.3,
        ports: [{id: "lan", ...GE, role: "lan"}, {id: "wan", ...GE, role: "wan"},
            ...range("fxo", 1, 4, {media: "fxo", speed: 0, face: "front", role: "fxo"}),
            ...range("fxs", 1, 2, {media: "fxs", speed: 0, face: "front", role: "fxs"}), CONSOLE, ...psu(1)],
        caps: ["host", "pbx"],
        defaults: {cfg: {...HOST_CFG, pbx: {extensions: [], groups: [], trunks: [], dialplan: {}}},
            services: [{name: "sip", proto: "udp", port: 5060, up: true}, {name: "http", proto: "tcp", port: 80, up: true}]}},
    {key: "phone-ip", kind: "phone", title: "IP telefon", line: "IP-PHONE", rack: null,
        summary: "Masaüstü IP telefon: PoE ilə qidalanır, arxasındakı ikinci porta kompüter qoşmaq olur.",
        watts: {idle: 3, max: 7},
        ports: [{id: "lan", ...GE_REAR, role: "lan", poe: true}, {id: "pc", ...GE_REAR, role: "pc"}],
        caps: ["host", "poe-in", "voice"], defaults: {cfg: {...HOST_CFG, sip: {server: "", ext: "", secret: ""}}}},
    {key: "pstn", kind: "pstn", title: "Şəhər telefon şəbəkəsi", line: "PSTN", rack: null,
        summary: "Şəhər telefon şəbəkəsinin buludu: ATS-in FXO portlarına analoq xətlər verir.",
        watts: {idle: 0, max: 0},
        ports: range("line", 1, 8, {media: "fxs", speed: 0, face: "front", role: "line"}),
        caps: ["always-on", "cloud"], defaults: {on: true}},

    // ── passiv / qida ──
    {key: "pp-24", kind: "patchpanel", title: "Patch panel PP-24", line: "PP-24 Cat6", rack: {u: 1, depth: "short"},
        summary: "24 portlu patch panel: divar kabelləri arxaya, qısa patch kabellər önə taxılır (passiv keçid).",
        watts: {idle: 0, max: 0}, weightKg: 1.2,
        ports: [...range("", 1, 24, {...GE, role: "pass"}), ...range("R", 1, 24, {...GE_REAR, role: "pass"})],
        caps: ["passive"]},
    {key: "wallport", kind: "wallport", title: "Divar rozetkası", line: "RJ45", rack: null,
        summary: "Otaqdakı şəbəkə rozetkası: arxası patch panelə gedən kabelə bağlanır (passiv keçid).",
        watts: {idle: 0, max: 0},
        ports: [{id: "1", ...GE, role: "pass"}, {id: "R1", ...GE_REAR, role: "pass"}],
        caps: ["passive"]},
    {key: "pdu-8", kind: "pdu", title: "Qida paylayıcısı PDU-8", line: "PDU-8 16A", rack: {u: 1, depth: "short"},
        summary: "Rəf üçün səkkiz çıxışlı qida paylayıcısı (16 A).",
        watts: {idle: 2, max: 3600}, weightKg: 2.1, maxWatts: 3600,
        ports: [...range("out", 1, 8, {media: "power-out", speed: 0, face: "rear", role: "outlet"}),
            {id: "in", media: "power", speed: 0, face: "rear", role: "inlet"}],
        caps: ["power"], defaults: {on: true}},
    {key: "ups-3k", kind: "ups", title: "Fasiləsiz qida mənbəyi UPS-3K", line: "UPS 3000VA", rack: {u: 2, depth: "full"},
        summary: "3 kVA fasiləsiz qida mənbəyi: işıq sönəndə avadanlığı batareyadan qidalandırır.",
        watts: {idle: 25, max: 2700}, btu: 300, weightKg: 31, maxWatts: 2700, batteryWh: 900,
        ports: [...range("out", 1, 8, {media: "power-out", speed: 0, face: "rear", role: "outlet"}),
            {id: "in", media: "power", speed: 0, face: "rear", role: "inlet"},
            {id: "mgmt", ...GE_REAR, role: "mgmt"}],
        caps: ["power", "battery", "host"], defaults: {cfg: HOST_CFG}},
    {key: "kvm-8", kind: "kvm", title: "KVM konsolu KVM-8", line: "KVM-8", rack: {u: 1, depth: "short"},
        summary: "Bir monitor və klaviatura ilə səkkiz serveri idarə etmək üçün açılan konsol.",
        watts: {idle: 12, max: 30}, weightKg: 5,
        ports: [...range("", 1, 8, {media: "usb", speed: 0, face: "rear", role: "kvm"}), ...psu(1)],
        caps: ["kvm"]},

    // ── son istifadəçi cihazları ──
    {key: "pc", kind: "pc", title: "Kompüter", line: "PC", rack: null,
        summary: "İş yerindəki kompüter: şəbəkəni yoxlamaq (ping, brauzer) və konsol kabeli ilə cihaz sazlamaq üçün.",
        watts: {idle: 60, max: 200},
        ports: [{id: "eth0", ...GE_REAR}, {id: "usb0", media: "usb", speed: 0, face: "front", role: "serial"},
            {id: "power", media: "power", speed: 0, face: "rear", role: "psu"}],
        caps: ["host"], defaults: {cfg: HOST_CFG, os: {state: "running"}}},
    {key: "laptop", kind: "laptop", title: "Noutbuk", line: "LAPTOP", rack: null,
        summary: "Daşına bilən kompüter: kabel və Wi-Fi ilə qoşulur, konsol kabeli üçün USB portu var.",
        watts: {idle: 15, max: 65},
        ports: [{id: "eth0", ...GE_REAR}, {id: "wifi", media: "wifi", speed: 867, face: "front", role: "wifi"},
            {id: "usb0", media: "usb", speed: 0, face: "front", role: "serial"}],
        caps: ["host", "wifi-client", "battery"], defaults: {cfg: {...HOST_CFG, wifi: {ssid: "", psk: ""}}, os: {state: "running"}}},
    {key: "ap-ac", kind: "ap", title: "Wi-Fi giriş nöqtəsi AP-AC", line: "AP-AC", rack: null,
        summary: "Tavan Wi-Fi nöqtəsi: PoE ilə qidalanır, simsiz cihazları kabel şəbəkəsinə körpüləyir.",
        watts: {idle: 6, max: 13},
        ports: [{id: "eth0", ...GE_REAR, poe: true, role: "uplink"},
            {id: "wifi", media: "wifi", speed: 867, face: "front", role: "radio"}],
        caps: ["wifi", "poe-in", "host"],
        defaults: {cfg: {...HOST_CFG, ssids: [], nativeVlan: 1},
            services: [{name: "http", proto: "tcp", port: 80, up: true}]}},
    {key: "printer", kind: "printer", title: "Şəbəkə printeri", line: "PRINTER", rack: null,
        summary: "Şəbəkə printeri: sabit IP ünvanı ilə çap xidməti göstərir.",
        watts: {idle: 10, max: 450},
        ports: [{id: "eth0", ...GE_REAR}, {id: "power", media: "power", speed: 0, face: "rear", role: "psu"}],
        caps: ["host"],
        defaults: {cfg: HOST_CFG, services: [{name: "ipp", proto: "tcp", port: 631, up: true},
            {name: "raw", proto: "tcp", port: 9100, up: true}, {name: "http", proto: "tcp", port: 80, up: true}]}},

    // ── xarici dünyalar ──
    {key: "isp", kind: "isp", title: "Provayder / İnternet", line: "ISP", rack: null,
        summary: "Provayderin buludu: həmişə işləyir, ictimai ünvanlar və uydurma saytlar (www.example.az) təqdim edir.",
        watts: {idle: 0, max: 0},
        ports: [{id: "Gi0/0", ...GE}, {id: "Gi0/1", ...SFP}],
        caps: ["l3", "dhcp", "always-on", "cloud"], defaults: ISP_DEFAULTS},
];

export const MODELS = Object.fromEntries(list.map(m => [m.key, m]));

export const CABLES = {
    "cat6": {key: "cat6", title: "Cat6 patch kabel (düz)", kind: "data", ends: ["rj45"], color: "#3ea6ff", maxLen: 100},
    "cat6x": {key: "cat6x", title: "Cat6 çarpaz kabel", kind: "data", ends: ["rj45"], color: "#ff8c42", maxLen: 100,
        note: "Müasir portlar auto-MDIX-dir — düz və çarpaz kabel eyni işləyir."},
    "fiber-mm": {key: "fiber-mm", title: "Optik kabel, çoxmodlu (MM, OM3)", kind: "data", ends: ["sfp", "sfp+"],
        fiber: "mm", color: "#35d0c0", maxLen: 300},
    "fiber-sm": {key: "fiber-sm", title: "Optik kabel, təkmodlu (SM)", kind: "data", ends: ["sfp", "sfp+"],
        fiber: "sm", color: "#ffd23f", maxLen: 10000},
    "dac": {key: "dac", title: "DAC kabel (SFP+ birbaşa mis)", kind: "data", ends: ["sfp+"], color: "#6b7280", maxLen: 5,
        note: "Uclarında modul hazırdır — ayrıca SFP+ lazım deyil; yalnız 5 m-ə qədər."},
    "console": {key: "console", title: "Konsol kabeli (rollover)", kind: "console", ends: ["console", "usb"],
        color: "#7dd3fc", maxLen: 3},
    "power-c13": {key: "power-c13", title: "Qida kabeli C13", kind: "power", ends: ["power", "power-out"],
        color: "#111827", maxLen: 3},
    "phone-rj11": {key: "phone-rj11", title: "Telefon kabeli RJ11", kind: "voice", ends: ["fxo", "fxs"],
        color: "#d1d5db", maxLen: 50},
};

export const SFPS = {
    "sfp-sx": {key: "sfp-sx", title: "SFP 1G SX (çoxmodlu, 850 nm)", fiber: "mm", speed: 1000, fits: ["sfp", "sfp+"]},
    "sfp-lx": {key: "sfp-lx", title: "SFP 1G LX (təkmodlu, 1310 nm)", fiber: "sm", speed: 1000, fits: ["sfp", "sfp+"]},
    "sfp-t": {key: "sfp-t", title: "SFP 1G-T (mis RJ45)", fiber: null, speed: 1000, fits: ["sfp", "sfp+"]},
    "sfpp-sr": {key: "sfpp-sr", title: "SFP+ 10G SR (çoxmodlu)", fiber: "mm", speed: 10000, fits: ["sfp+"]},
    "sfpp-lr": {key: "sfpp-lr", title: "SFP+ 10G LR (təkmodlu)", fiber: "sm", speed: 10000, fits: ["sfp+"]},
};

/** Cihaz növləri üzrə qruplar (mühərrik və UI üçün ortaq). */
export const KINDS = {
    bridge: ["switch", "l3switch"],
    routed: ["router", "firewall", "isp"],
    passive: ["patchpanel", "wallport"],
    host: ["pc", "laptop", "server", "vm", "nas", "printer", "phone", "ap", "pbx", "ups"],
};

export function install(lab) {
    lab.registerModels(MODELS);
    lab.registerCables(CABLES);
    lab.registerSfps(SFPS);
}
