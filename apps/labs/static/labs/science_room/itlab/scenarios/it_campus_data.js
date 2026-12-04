// İT laboratoriyası · «Yekun layihə: kampus şəbəkəsi və server otağı» — sabitlər, ünvan planı və həllin CLI blokları.
// Bu modul ssenari deyil (default ixrac yoxdur): it_campus.js, it_campus_checks.js və it_campus_solve.js onu işlədir.
// solution.steps və solve() EYNİ massivləri işlədir — yazılı həll ilə başsız həll bir-birindən ayrıla bilməz.

export const RACK = "r1";
export const DOMAIN = "ikf.edu.az";
export const WEB = `intranet.${DOMAIN}`;
export const PAGE_TITLE = "İKF — daxili portal";
export const SRV_IP = "10.20.40.10";
export const PBX_IP = "10.20.30.5";
export const PCIT_IP = "10.20.99.50";
export const CORE_MGMT = "10.20.99.1", ACC_MGMT = "10.20.99.2";
export const FW_IN = "10.20.0.1", CORE_UP = "10.20.0.2";
export const FW_WAN = "203.0.113.10", ISP_GW = "203.0.113.1", RESOLVER = "198.51.100.53";
export const NET_SITE = "www.example.az";
export const OUT_NUMBER = "0125550170";
export const SSID = {name: "IKF-Telebe", psk: "Ikf-Wifi-2026"};
export const SRV_LOGIN = {user: "ikfadmin", pass: "Ikf2026parol"};

export const VLANS = {10: "ISCI", 20: "TELEBE", 30: "SES", 40: "SERVER", 99: "IDARE"};
export const ACCESS_VLANS = [10, 20, 30, 99];                    // SW-ACC-1-ə lazım olanlar (40 yalnız nüvədədir)
export const GW = {10: "10.20.10.1", 20: "10.20.20.1", 30: "10.20.30.1", 40: "10.20.40.1", 99: CORE_MGMT};

// Rəf avadanlığı (build() onları stendə qoyur): [id, model, ad, iki PSU?]
export const GEAR = [
    ["ups1", "ups-3k", "UPS-01"], ["pdua", "pdu-8", "PDU-A"], ["pdub", "pdu-8", "PDU-B"],
    ["core", "sw-l3-24x", "CORE-01", true], ["acc", "sw-24p", "SW-ACC-1", false], ["fw", "fw-200", "FW-01", true],
    ["srv", "srv-1u", "SRV-01", true], ["pbx", "pbx-50", "ATS-01", false],
];
export const DUAL = ["core", "fw", "srv"], SINGLE = ["acc", "pbx"];
export const NOS = ["core", "acc", "fw"];

// Otaq rozetkaları → PP-01 arxası (Rn). Ön port n → SW-ACC-1 Gi0/n.
export const OUTLETS = [
    {id: "pc1", model: "pc", name: "PC-DEKANLIQ", port: "eth0", rear: "R1", room: "Otaq 101 — dekanlıq", kind: "staff"},
    {id: "pc2", model: "pc", name: "PC-KAFEDRA", port: "eth0", rear: "R2", room: "Otaq 204 — kafedra", kind: "staff"},
    {id: "tel1", model: "phone-ip", name: "TEL-QEBUL1", port: "lan", rear: "R3", room: "Otaq 102 — qəbul", kind: "phone", ext: "101", who: "Səbinə Əhmədova (qəbul)", secret: "Qbl-101-ikf"},
    {id: "tel2", model: "phone-ip", name: "TEL-QEBUL2", port: "lan", rear: "R4", room: "Otaq 102 — qəbul", kind: "phone", ext: "102", who: "Orxan Məmmədli (qəbul)", secret: "Qbl-102-ikf"},
    {id: "tel3", model: "phone-ip", name: "TEL-DEKAN", port: "lan", rear: "R5", room: "Otaq 103 — dekan", kind: "phone", ext: "103", who: "Ramin Qasımov (dekan)", secret: "Dkn-103-ikf"},
    {id: "ap1", model: "ap-ac", name: "AP-FOYE", port: "eth0", rear: "R6", room: "Foye — tavan", kind: "ap"},
    {id: "pcit", model: "pc", name: "PC-IT", port: "eth0", rear: "R7", room: "Otaq 001 — İT", kind: "mgmt"},
];
export const STAFF = OUTLETS.filter(o => o.kind === "staff");
export const PHONES = OUTLETS.filter(o => o.kind === "phone");
export const LAPTOPS = [["nb1", "NB-TELEBE1"], ["nb2", "NB-TELEBE2"]];

// ── M1: server otağı (fiziki) ──
export const MOUNTS = [["ups1", 1], ["srv", 3], ["pbx", 36], ["fw", 38], ["core", 39], ["acc", 41]];
export const POWER = [                                           // [cihaz, PSU, PDU, çıxış]
    ["core", "psu1", "pdua", "out1"], ["core", "psu2", "pdub", "out1"],
    ["fw", "psu1", "pdua", "out2"], ["fw", "psu2", "pdub", "out2"],
    ["srv", "psu1", "pdua", "out3"], ["srv", "psu2", "pdub", "out3"],
    ["acc", "psu1", "pdua", "out4"], ["pbx", "psu1", "pdua", "out5"],
];

// ── M2: kampus şəbəkəsi ──
const vlanDb = ids => [...ids.flatMap(id => [`vlan ${id}`, `name ${VLANS[id]}`]), "exit"];
const svi = id => [`interface vlan ${id}`, `ip address ${GW[id]} 255.255.255.0`, "no shutdown", "exit"];
export const CLI_CORE_NET = [
    "enable", "configure terminal", "hostname CORE-01", "ip routing", ...vlanDb([10, 20, 30, 40, 99]),
    "interface te0/1", "description SW-ACC-1 uplink", "switchport mode trunk", "switchport trunk allowed vlan 10,20,30,99", "exit",
    "interface gi0/1", "description SRV-01", "switchport mode access", "switchport access vlan 40", "exit",
    ...svi(10), ...svi(20), ...svi(30), ...svi(40), ...svi(99), "end",
];
export const CLI_ACC_NET = [
    "enable", "configure terminal", "hostname SW-ACC-1", ...vlanDb(ACCESS_VLANS),
    "interface range gi0/1 - 2", "description Ofis PC", "switchport mode access", "switchport access vlan 10", "exit",
    "interface gi0/7", "description PC-IT", "switchport mode access", "switchport access vlan 99", "exit",
    "interface gi0/25", "description CORE-01 uplink", "switchport mode trunk", "switchport trunk allowed vlan 10,20,30,99", "exit",
    "interface vlan 99", `ip address ${ACC_MGMT} 255.255.255.0`, "no shutdown", "exit",
    `ip default-gateway ${CORE_MGMT}`, "end",
];

// ── M3: server və xidmətlər ──
export const INSTALL = {hostname: "srv-01", user: SRV_LOGIN.user, pass: SRV_LOGIN.pass, fullName: "IKF Admin",
    addr: `${SRV_IP}/24`, gw: GW[40], dns: "127.0.0.1", search: DOMAIN, sets: ["web", "dns"]};
const PAGE = [`<html><head><title>${PAGE_TITLE}</title></head><body>`, `<h1>${PAGE_TITLE}</h1>`,
    "<p>Dərs cədvəli, imtahan otaqları və kafedra elanları — yalnız fakültə şəbəkəsindən.</p>", "</body></html>"];
export const ZONE_FILE = ["$TTL 604800", `@ IN SOA srv-01.${DOMAIN}. admin.${DOMAIN}. ( 3 604800 86400 2419200 604800 )`,
    `@ IN NS srv-01.${DOMAIN}.`, `srv-01 IN A ${SRV_IP}`, `intranet IN A ${SRV_IP}`];
export const SH_SERVICES = [
    "write /var/www/html/index.html <<EOF", ...PAGE, "EOF", "nginx -t", "systemctl reload nginx",
    "cat >> /etc/bind/named.conf.local <<EOF", `zone "${DOMAIN}" {`, "    type master;", `    file "/etc/bind/db.${DOMAIN}";`, "};", "EOF",
    `cat > /etc/bind/db.${DOMAIN} <<EOF`, ...ZONE_FILE, "EOF",
    "cat > /etc/bind/named.conf.options <<EOF", "options {", "    directory \"/var/cache/bind\";", "    recursion yes;",
    "    allow-query { 10.20.0.0/16; localhost; };", `    forwarders { ${RESOLVER}; };`, "    listen-on { any; };", "};", "EOF",
    "named-checkconf", `named-checkzone ${DOMAIN} /etc/bind/db.${DOMAIN}`, "systemctl restart named",
    "ufw allow 22/tcp", "ufw allow 80/tcp", "ufw allow 53", "ufw enable",
];
const pool = (name, id, extra = []) => [`ip dhcp pool ${name}`, `network ${GW[id].replace(/\.1$/, ".0")} 255.255.255.0`,
    `default-router ${GW[id]}`, ...extra, "exit"];
export const CLI_CORE_DHCP = [
    "configure terminal", "ip dhcp excluded-address 10.20.10.1 10.20.10.20",
    ...pool("ISCI", 10, [`dns-server ${SRV_IP}`, `domain-name ${DOMAIN}`]), "end",
];

// ── M4: internet və təhlükəsizlik ──
export const CLI_FW = [
    "enable", "configure terminal", "hostname FW-01",
    "zone security INSIDE", "exit", "zone security OUTSIDE", "exit",
    "interface gi0/0", "description PROVAYDER", `ip address ${FW_WAN} 255.255.255.0`, "zone-member security OUTSIDE", "ip nat outside", "no shutdown", "exit",
    "interface gi0/1", "description CORE-01", `ip address ${FW_IN} 255.255.255.252`, "zone-member security INSIDE", "ip nat inside", "no shutdown", "exit",
    `ip route 0.0.0.0 0.0.0.0 ${ISP_GW}`, `ip route 10.20.0.0 255.255.0.0 ${CORE_UP}`,
    "access-list 1 permit 10.20.0.0 0.0.255.255", "ip nat inside source list 1 interface gi0/0 overload",
    "policy from INSIDE to OUTSIDE permit ip any any",
    "ip access-list extended WAN-IN",
    `deny tcp any host ${FW_WAN} eq 22`, `deny tcp any host ${FW_WAN} eq 23`, `deny tcp any host ${FW_WAN} eq 443`, "permit ip any any", "exit",
    "interface gi0/0", "ip access-group WAN-IN in", "exit", "end",
];
export const sshLines = () => [`ip domain-name ${DOMAIN}`, "crypto key generate rsa modulus 2048",
    "username netadmin privilege 15 secret Ikf-Net-2026", "line vty 0 4", "login local", "transport input ssh", "exit"];
export const CLI_CORE_EDGE = [
    "configure terminal",
    "interface gi0/24", "description FW-01", "no switchport", `ip address ${CORE_UP} 255.255.255.252`, "no shutdown", "exit",
    `ip route 0.0.0.0 0.0.0.0 ${FW_IN}`,
    "ip access-list extended ISCI-IN",
    "deny tcp 10.20.10.0 0.0.0.255 10.20.0.0 0.0.255.255 eq 22", "deny tcp 10.20.10.0 0.0.0.255 10.20.0.0 0.0.255.255 eq 23",
    "permit ip any any", "exit",
    "interface vlan 10", "ip access-group ISCI-IN in", "exit",
    ...sshLines(), "end",
];
export const CLI_FW_SSH = ["configure terminal", ...sshLines(), "end"];
export const CLI_ACC_SSH = ["configure terminal", ...sshLines(), "end"];

// ── M5: simsiz və telefoniya ──
export const CLI_ACC_EDGE = [
    "configure terminal",
    "interface range gi0/3 - 5", "description IP telefon", "switchport mode access", "switchport access vlan 10", "switchport voice vlan 30", "exit",
    "interface gi0/6", "description AP-FOYE", "switchport mode trunk", "switchport trunk native vlan 99", "switchport trunk allowed vlan 20,99", "exit",
    "interface gi0/20", "description ATS-01", "switchport mode access", "switchport access vlan 30", "exit", "end",
];
export const CLI_CORE_EDGE_SVC = [
    "configure terminal",
    "ip dhcp excluded-address 10.20.20.1 10.20.20.20", "ip dhcp excluded-address 10.20.30.1 10.20.30.20",
    ...pool("TELEBE", 20, [`dns-server ${SRV_IP}`, "lease 0 8"]),
    ...pool("SES", 30, [`option 150 ip ${PBX_IP}`]),
    "ip access-list extended TELEBE-IN",
    `permit udp 10.20.20.0 0.0.0.255 host ${SRV_IP} eq 53`, `permit tcp 10.20.20.0 0.0.0.255 host ${SRV_IP} eq 80`,
    "deny ip 10.20.20.0 0.0.0.255 10.20.0.0 0.0.255.255", "permit ip 10.20.20.0 0.0.0.255 any", "exit",
    "interface vlan 20", "ip access-group TELEBE-IN in", "exit", "end",
];
export const PBX_PLAN = {group: {num: "600", name: "Qəbul", members: ["101", "102"], strategy: "ringall"},
    trunk: {name: "Şəhər xətti", port: "fxo1", prefix: "9"}, inbound: "600"};

// ── M6: təhvil ──
export const CLI_SAVE = ["write memory", "show startup-config"];
export const SH_HANDOVER = ["systemctl enable nginx", "systemctl enable named", "systemctl is-enabled nginx named"];
