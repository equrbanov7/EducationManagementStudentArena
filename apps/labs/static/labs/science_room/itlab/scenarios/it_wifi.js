// İT laboratoriyası · «Simsiz şəbəkə: işçi və qonaq SSID-ləri» (səviyyə 2, şəbəkə).
// Otelin kabel şəbəkəsi (VLAN 10) işləyir; iki tavan AP-si PoE kommutatora taxılıb, amma sazlanmayıb. Tələbə
// qonaq (30) və idarəetmə (99) VLAN-larını yaradır, AP portlarını trunk edir, hər VLAN üçün DHCP verir, iki SSID
// qurur (işçi — VLAN 10, qonaq — VLAN 30 + müştəri izolyasiyası) və qonaqları ACL ilə yalnız internetə buraxır.
const ISCI = {name: "Isci", psk: "Goygol-Isci-26"};
const QONAQ = {name: "Qonaq", psk: "XosGelmisiniz"};
const APS = [["ap1", "AP-LOBBI", "Gi0/1"], ["ap2", "AP-MERTEBE2", "Gi0/2"]];

const ipInt = ip => String(ip || "").split(".").reduce((n, x) => n * 256 + (Number(x) || 0), 0);
const in24 = (ip, net) => !!ip && Math.floor(ipInt(ip) / 256) === Math.floor(ipInt(net) / 256);
const label = (check, text) => ({...check, label: text});
const carries = (l2, ids) => l2?.mode === "trunk" && (l2.allowed === "all" || ids.every(id => [].concat(l2.allowed || []).map(Number).includes(id)));
const pass = items => { const bad = items.find(i => !i.ok); return {ok: !bad, detail: bad?.detail || "", items}; };

// ── həllin CLI blokları (solution və solve() eyni massivləri işlədir) ──
const CLI_SW = [
    "enable", "configure terminal",
    "vlan 30", "name QONAQ", "vlan 99", "name IDARE", "exit",
    "interface range gi0/1 - 2", "description Tavan AP", "switchport mode trunk", "switchport trunk native vlan 99", "switchport trunk allowed vlan 10,30,99",
    "interface gi0/24", "switchport trunk allowed vlan add 30,99",
    "end", "write memory", "show interfaces trunk",
];
const CLI_RT_MGMT = [
    "enable", "configure terminal",
    "interface gi0/1.99", "description AP idareetme", "encapsulation dot1q 99", "ip address 192.168.99.1 255.255.255.0", "exit",
    "ip dhcp excluded-address 192.168.99.1 192.168.99.9",
    "ip dhcp pool IDARE", "network 192.168.99.0 255.255.255.0", "default-router 192.168.99.1", "exit",
    "end",
];
const CLI_RT_GUEST = [
    "configure terminal",
    "interface gi0/1.30", "description Qonaq Wi-Fi", "encapsulation dot1q 30", "ip address 192.168.30.1 255.255.255.0", "ip nat inside", "exit",
    "ip dhcp excluded-address 192.168.30.1 192.168.30.9",
    "ip dhcp pool QONAQ", "network 192.168.30.0 255.255.255.0", "default-router 192.168.30.1", "dns-server 198.51.100.53", "lease 0 4", "exit",
    "end",
];
const CLI_RT_ACL = [
    "configure terminal",
    "ip access-list extended QONAQ-IN",
    "deny ip 192.168.30.0 0.0.0.255 192.168.0.0 0.0.255.255",
    "permit ip any any", "exit",
    "interface gi0/1.30", "ip access-group QONAQ-IN in",
    "end", "write memory", "show ip dhcp binding",
];

export default {
    id: "it_wifi",
    title: "Simsiz şəbəkə: işçi və qonaq SSID-ləri",
    goal: "İki Wi-Fi nöqtəsində işçi («Isci», VLAN 10) və qonaq («Qonaq», VLAN 30) şəbəkələrini qurun: hər VLAN öz ünvanını DHCP-dən alsın, qonaqlar yalnız internetə çıxsın və bir-birini görməsin.",
    level: 2, minutes: 35, track: "network", mode: "build", startView: "topology",
    brief: [
        "Gəncədəki «Göygöl» otelində kabel şəbəkəsi işləyir: resepsiyadakı kompüter və printer VLAN 10 «ISCI» şəbəkəsindədir, RT-OTEL internetə çıxışı və bu VLAN üçün DHCP-ni verir. Ötən həftə podratçı iki tavan Wi-Fi nöqtəsi (AP-LOBBI və AP-MERTEBE2) quraşdırıb, onları SW-OTEL PoE kommutatorunun Gi0/1 və Gi0/2 portlarına taxıb — və gedib. AP-lər yanır, amma heç bir şəbəkə yaymır.",
        "Administrator Lalə Hüseynli iki şəbəkə istəyir. «Isci» — işçilər üçün, WPA2, açar «Goygol-Isci-26», işçi VLAN-ı 10-a düşməlidir ki, resepsiya printerinə (192.168.10.20) çap etmək olsun. «Qonaq» — qonaqlar üçün, WPA2, açar «XosGelmisiniz» (resepsiyada kartda yazılıb), VLAN 30.",
        "Otelin təhlükəsizlik qaydası: qonaq yalnız internetə çıxır — otelin printerini, kompüterlərini, AP-lərin idarəetmə panelini görməməli, qonaqlar bir-birinin noutbukuna da girə bilməməlidir.",
        "Ünvan planı: VLAN 30 «QONAQ» — 192.168.30.0/24; VLAN 99 «IDARE» (AP-lərin özləri) — 192.168.99.0/24; şlüzlər RT-OTEL-də .1, hər hovuzda ilk doqquz ünvan (.1–.9) ehtiyatdadır. AP-lərin idarəetmə trafiki teqsiz gəlir. Yoxlama üçün Lalənin noutbuku (NB-ADMIN) və iki qonaq noutbuku (NB-QONAQ1, NB-QONAQ2) hazırdır.",
    ],
    inventory: [{model: "sw-24g", count: 1}, {model: "ap-ac", count: 1}, {model: "laptop", count: 1}, {model: "phone-ip", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 12});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("isp", {id: "isp1", name: "İnternet"});
        lab.add("rt-4g", {id: "rt1", name: "RT-OTEL"});
        lab.add("sw-24p", {id: "sw1", name: "SW-OTEL"});
        for (const [id, name] of APS) lab.add("ap-ac", {id, name});
        lab.add("printer", {id: "prn1", name: "PRN-QEBUL"});
        lab.add("pc", {id: "pc1", name: "PC-QEBUL"});
        lab.add("laptop", {id: "nb1", name: "NB-ADMIN"});
        lab.add("laptop", {id: "nb2", name: "NB-QONAQ1"});
        lab.add("laptop", {id: "nb3", name: "NB-QONAQ2"});
        lab.physical.mount("rt1", "rack1", 8);
        lab.physical.mount("sw1", "rack1", 6);
        lab.connect({dev: "rt1", port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6");
        lab.connect({dev: "rt1", port: "Gi0/1"}, {dev: "sw1", port: "Gi0/24"}, "cat6");
        for (const [id, , port] of APS) lab.connect({dev: id, port: "eth0"}, {dev: "sw1", port}, "cat6");
        lab.connect({dev: "prn1", port: "eth0"}, {dev: "sw1", port: "Gi0/10"}, "cat6");
        lab.connect({dev: "pc1", port: "eth0"}, {dev: "sw1", port: "Gi0/11"}, "cat6");
        for (const id of ["rt1", "sw1", "prn1", "pc1", "nb1", "nb2", "nb3"]) lab.physical.setPower(id, true);
        lab.run("sw1", ["enable", "configure terminal", "hostname SW-OTEL", "vlan 10", "name ISCI", "exit",
            "interface range gi0/10 - 16", "switchport mode access", "switchport access vlan 10",
            "interface gi0/24", "description RT-OTEL", "switchport mode trunk", "switchport trunk allowed vlan 10", "end", "write memory"]);
        lab.run("rt1", ["enable", "configure terminal", "hostname RT-OTEL",
            "interface gi0/0", "ip address 203.0.113.20 255.255.255.0", "ip nat outside", "no shutdown",
            "interface gi0/1", "no shutdown",
            "interface gi0/1.10", "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0", "ip nat inside", "exit",
            "ip route 0.0.0.0 0.0.0.0 203.0.113.1",
            "access-list 1 permit 192.168.0.0 0.0.255.255", "ip nat inside source list 1 interface gi0/0 overload",
            "ip dhcp excluded-address 192.168.10.1 192.168.10.49",
            "ip dhcp pool ISCI", "network 192.168.10.0 255.255.255.0", "default-router 192.168.10.1", "dns-server 198.51.100.53", "exit",
            "end", "write memory"]);
        lab.pc.setStatic("prn1", {ip: "192.168.10.20", mask: 24, gateway: "192.168.10.1"});
        lab.pc.refresh();
        lab.log("AP-LOBBI və AP-MERTEBE2 PoE ilə yanır, amma heç bir SSID yaymır.", {level: "warn", dev: "ap1"});
    },
    fns: {
        trunks(lab) {
            const sw = lab.dev("sw1");
            const items = [];
            for (const [id, name] of [[30, "QONAQ"], [99, "IDARE"]]) {
                const r = lab.checks.run({type: "vlan", dev: "sw1", id, name});
                items.push({ok: r.ok, text: `SW-OTEL: VLAN ${id} «${name}»`, detail: r.detail});
            }
            for (const [, name, port] of APS) {
                const l2 = sw.ports.find(p => p.id === port)?.l2;
                const ok = carries(l2, [10, 30]);
                items.push({ok, text: `${port} (${name}): trunk, VLAN 10 və 30`, detail: ok ? "" : `SW-OTEL ${port}: ${l2?.mode === "trunk" ? `trunk VLAN 10 və 30-u daşımır (allowed: ${[].concat(l2.allowed).join(",")})` : "access portdur — bir AP iki SSID-in trafikini teqli göndərir, ona trunk lazımdır"}.`});
            }
            const up = sw.ports.find(p => p.id === "Gi0/24")?.l2;
            const okUp = carries(up, [10, 30, 99]);
            items.push({ok: okUp, text: "Gi0/24 (RT-OTEL uplink): VLAN 10, 30, 99", detail: okUp ? "" : `SW-OTEL Gi0/24: uplink trunk yeni VLAN-ları daşımır (allowed: ${[].concat(up?.allowed ?? "").join(",")}) — router onları görməyəcək.`});
            return pass(items);
        },
        mgmt(lab) {
            return pass(APS.map(([id, name]) => {
                const l3 = lab.dev(id)?.ports.find(p => p.id === "eth0")?.l3;
                const lease = lab.checks.run({type: "dhcp", dev: id});
                let detail = "";
                if (!lease.ok) detail = `${name}: DHCP-dən ünvan ala bilmir — teqsiz (native) VLAN-da DHCP hovuzu və şlüz varmı?`;
                else if (!in24(l3?.ip, "192.168.99.0")) detail = `${name}: ${l3?.ip} ünvanını alıb, amma idarəetmə şəbəkəsi 192.168.99.0/24 olmalıdır — portun native VLAN-ı hansıdır?`;
                else {
                    const res = lab.engine.ping("pc1", l3.ip, {count: 1, quiet: true});
                    if (!res.ok) detail = `PC-QEBUL → ${name} (${l3.ip}): idarəetmə paneli əlçatmazdır — ${res.detail || "cavab yoxdur"}`;
                }
                return {ok: !detail, text: `${name}: idarəetmə ünvanı ${l3?.ip || "yoxdur"}`, detail};
            }));
        },
        ssids(lab) {
            const items = [];
            for (const [id, name] of APS) {
                const list = lab.dev(id)?.cfg?.ssids || [];
                const isci = list.find(s => s.name === ISCI.name), qonaq = list.find(s => s.name === QONAQ.name);
                let d1 = "", d2 = "";
                if (!isci) d1 = `${name}: «${ISCI.name}» SSID-i yoxdur.`;
                else if (isci.security !== "wpa2") d1 = `${name}: «${ISCI.name}» açıqdır — işçi şəbəkəsi WPA2 ilə qorunmalıdır.`;
                else if (Number(isci.vlan) !== 10) d1 = `${name}: «${ISCI.name}» VLAN ${isci.vlan}-a düşür, 10 olmalıdır.`;
                if (!qonaq) d2 = `${name}: «${QONAQ.name}» SSID-i yoxdur.`;
                else if (Number(qonaq.vlan) !== 30) d2 = `${name}: «${QONAQ.name}» VLAN ${qonaq.vlan}-a düşür, 30 olmalıdır.`;
                else if (qonaq.security !== "wpa2") d2 = `${name}: «${QONAQ.name}» açıqdır — resepsiyadakı kartdakı açarla WPA2 olmalıdır.`;
                else if (!qonaq.isolate) d2 = `${name}: «${QONAQ.name}» üçün müştəri izolyasiyası söndürülüb — qonaqlar bir-birini görəcək.`;
                items.push({ok: !d1, text: `${name}: «${ISCI.name}» (WPA2, VLAN 10)`, detail: d1}, {ok: !d2, text: `${name}: «${QONAQ.name}» (WPA2, VLAN 30, izolyasiya)`, detail: d2});
            }
            for (const [dev, ssid, who] of [["nb1", ISCI.name, "NB-ADMIN"], ["nb2", QONAQ.name, "NB-QONAQ1"], ["nb3", QONAQ.name, "NB-QONAQ2"]]) {
                const r = lab.checks.run({type: "wifi", dev, ssid});
                items.push({ok: r.ok, text: `${who} → «${ssid}»`, detail: r.ok ? "" : `${who}: ${r.detail}`});
            }
            return pass(items);
        },
    },
    tasks: [
        {id: "trunk", text: "SW-OTEL-də VLAN 30 «QONAQ» və VLAN 99 «IDARE» olsun; AP portları və RT-OTEL-ə gedən uplink lazım olan VLAN-ları daşısın", check: {type: "fn", id: "trunks"}, hints: [
            "Bir AP bir neçə SSID yayanda hər SSID-in trafiki öz VLAN teqi ilə kabelə düşür. Belə portu access yox, trunk etmək lazımdır; uplink də yeni VLAN-ları routerə çatdırmalıdır.",
            "SW-OTEL CLI-də «show vlan brief» və «show interfaces trunk»: Gi0/1, Gi0/2 hansı rejimdədir, Gi0/24-də hansı VLAN-lar icazəlidir?",
            "vlan 30 → name QONAQ, vlan 99 → name IDARE; interface range gi0/1 - 2 → switchport mode trunk, switchport trunk native vlan 99, switchport trunk allowed vlan 10,30,99; gi0/24 → switchport trunk allowed vlan add 30,99.",
        ]},
        {id: "mgmt", text: "Hər iki AP idarəetmə VLAN-ından (192.168.99.0/24) DHCP ilə ünvan alsın və resepsiya kompüterindən (PC-QEBUL) əlçatan olsun", check: {type: "fn", id: "mgmt"}, hints: [
            "AP-nin özü (idarəetmə paneli) teqsiz trafiklə danışır — o, trunk-ın native VLAN-ına düşür. Həmin VLAN-da şlüz və DHCP hovuzu olmalıdır.",
            "RT-OTEL-də «show ip interface brief» və «show ip dhcp pool»: VLAN 99 üçün alt interfeys və hovuz varmı? AP-yə iki klik → «Panel» səhifəsində ünvanını görəcəksiniz.",
            "RT-OTEL: interface gi0/1.99 → encapsulation dot1q 99, ip address 192.168.99.1 255.255.255.0; ip dhcp excluded-address 192.168.99.1 192.168.99.9; ip dhcp pool IDARE → network 192.168.99.0 255.255.255.0, default-router 192.168.99.1.",
        ]},
        {id: "ssid", text: "Hər iki AP «Isci» (WPA2, VLAN 10) və «Qonaq» (WPA2, VLAN 30, müştəri izolyasiyası) yaysın; NB-ADMIN «Isci»-yə, qonaq noutbukları «Qonaq»-a qoşulsun", check: {type: "fn", id: "ssids"}, hints: [
            "SSID — havadakı şəbəkənin adıdır; hər SSID-in təhlükəsizlik növü, açarı və kabeldə düşdüyü VLAN olur. Qonaq kimi qoşulan cihazlar üçün «izolyasiya» onları bir-birindən ayırır.",
            "AP-yə iki klik → «Simsiz şəbəkələr (SSID)» → «Yeni SSID»: ad, «WPA2 (parollu)», açar, VLAN və «Qonaq izolyasiyası». Hər iki AP eyni sazlanmalıdır ki, qonaq mərtəbə dəyişəndə qoşulu qalsın. Noutbukda sağ aşağıdakı Wi‑Fi ikonu şəbəkələri göstərir.",
            "AP-LOBBI və AP-MERTEBE2: «Isci» — WPA2, Goygol-Isci-26, VLAN 10; «Qonaq» — WPA2, XosGelmisiniz, VLAN 30, izolyasiya açıq. Sonra NB-ADMIN → Isci, NB-QONAQ1 və NB-QONAQ2 → Qonaq.",
        ]},
        {id: "dhcp", text: "Simsiz müştərilər öz VLAN-ından ünvan alsın: NB-ADMIN 192.168.10.0/24-dən, qonaq noutbukları 192.168.30.0/24-dən", check: {type: "all", of: [
            {type: "dhcp", dev: "nb1"}, label({type: "port", dev: "nb1", port: "wifi", where: {"l3.ip": {matches: "^192\\.168\\.10\\."}}}, "NB-ADMIN-in Wi‑Fi ünvanı 192.168.10.x"),
            {type: "dhcp", dev: "nb2"}, label({type: "port", dev: "nb2", port: "wifi", where: {"l3.ip": {matches: "^192\\.168\\.30\\."}}}, "NB-QONAQ1-in Wi‑Fi ünvanı 192.168.30.x")]}, hints: [
            "AP sadəcə körpüdür: simsiz müştərinin DHCP sorğusu SSID-in VLAN-ı ilə routerə gedir. Hər VLAN üçün routerdə şlüz (alt interfeys) və hovuz lazımdır.",
            "Noutbukda əmr sətri: ipconfig /all — 169.254.x.x görürsünüzsə, DHCP cavab vermir. RT-OTEL-də «show ip dhcp pool» və «show ip dhcp binding».",
            "RT-OTEL: interface gi0/1.30 → encapsulation dot1q 30, ip address 192.168.30.1 255.255.255.0; ip dhcp excluded-address 192.168.30.1 192.168.30.9; ip dhcp pool QONAQ → network 192.168.30.0 255.255.255.0, default-router 192.168.30.1, dns-server 198.51.100.53. Noutbukda: ipconfig /renew.",
        ]},
        {id: "internet", text: "NB-ADMIN və NB-QONAQ1 internetdə www.example.az saytını açsın; NB-ADMIN resepsiya printerinə (192.168.10.20) çatsın", check: {type: "all", of: [
            {type: "http", from: "nb1", url: "www.example.az"}, {type: "http", from: "nb2", url: "www.example.az"},
            {type: "ping", from: "nb1", to: "192.168.10.20"}]}, hints: [
            "Yeni VLAN-ın internetə çıxması üçün router onun şəxsi ünvanlarını ictimai ünvana çevirməlidir (NAT) — hansı interfeyslərin «inside» olduğuna baxın.",
            "«Paket izi»: NB-QONAQ1 → 198.51.100.80. Paket provayderdə «NAT yoxdur» səbəbi ilə atılırsa, RT-OTEL-də «show ip nat translations» və alt interfeysin konfiqinə baxın.",
            "RT-OTEL: interface gi0/1.30 → ip nat inside (access-list 1 artıq 192.168.0.0/16-nı əhatə edir).",
        ]},
        {id: "guest", text: "Qonaqlar yalnız internetə çıxsın: NB-QONAQ2 sayt açsın, amma qonaqlar otelin printerinə və bir-birinə çata bilməsin", check: {type: "all", of: [
            {type: "http", from: "nb3", url: "www.example.az"},
            label({type: "not", of: {type: "ping", from: "nb2", to: "192.168.10.20"}}, "NB-QONAQ1 → printer (192.168.10.20) BAĞLI olmalıdır"),
            label({type: "not", of: {type: "tcp", from: "nb3", to: "192.168.10.20", port: 9100}}, "NB-QONAQ2 → printerə çap (tcp/9100) BAĞLI olmalıdır"),
            label({type: "not", of: {type: "ping", from: "nb2", to: "nb3"}}, "NB-QONAQ1 → NB-QONAQ2 BAĞLI olmalıdır (müştəri izolyasiyası)")]}, hints: [
            "Qonaq VLAN-ı ayrıdır, amma router VLAN-lar arasında marşrutlaşdırır — ona görə qonaqdan printerə yol açıqdır. Bunu routerdə ACL ilə kəsmək, qonaqların bir-birini görməsini isə AP-də izolyasiya ilə bağlamaq lazımdır.",
            "«Paket izi»: NB-QONAQ1 → 192.168.10.20 — paket RT-OTEL-dən keçirsə, qadağa orada qoyulmalıdır. ACL-i qonaq alt interfeysinə «in» istiqamətində bağlamaq ən yaxın nöqtədir.",
            "ip access-list extended QONAQ-IN → deny ip 192.168.30.0 0.0.0.255 192.168.0.0 0.0.255.255, permit ip any any; interface gi0/1.30 → ip access-group QONAQ-IN in. AP-lərdə «Qonaq» üçün «Qonaq izolyasiyası» açıq olmalıdır.",
        ]},
    ],
    solution: {
        summary: "Kabel tərəfindən başlayın (VLAN-lar və trunk-lar), sonra routerdə hər VLAN üçün şlüz + DHCP, sonra AP-lərdə SSID-lər, ən sonda qonaq siyasəti (ACL + izolyasiya) və yoxlama.",
        steps: [
            {text: "SW-OTEL: yeni VLAN-lar, AP portları trunk (native VLAN 99 — AP-nin öz idarəetməsi teqsiz gəlir), uplink-ə yeni VLAN-ları əlavə edin.", dev: "sw1", cli: CLI_SW,
                note: "«allowed vlan add» mövcud siyahıya əlavə edir; «allowed vlan 30,99» yazsaydınız VLAN 10 uplink-dən silinər, resepsiya internetsiz qalardı."},
            {text: "RT-OTEL: idarəetmə VLAN-ı 99 üçün alt interfeys və DHCP hovuzu — AP-lər 192.168.99.10 və .11 alacaq.", dev: "rt1", cli: CLI_RT_MGMT},
            {text: "Hər iki AP-də (iki klik → «Simsiz şəbəkələr (SSID)» → «Yeni SSID»): «Isci» — WPA2, Goygol-Isci-26, VLAN 10; «Qonaq» — WPA2, XosGelmisiniz, VLAN 30, «Qonaq izolyasiyası» açıq → «Yadda saxla»."},
            {text: "RT-OTEL: qonaq VLAN-ı 30 üçün şlüz, NAT inside və hovuz (DNS — provayderin 198.51.100.53, daxili server deyil; icarə 4 saat).", dev: "rt1", cli: CLI_RT_GUEST},
            {text: "Noutbuklarda Wi‑Fi ikonundan qoşulun: NB-ADMIN → «Isci», NB-QONAQ1 və NB-QONAQ2 → «Qonaq» (açarlar brief-də). ipconfig ilə ünvanları yoxlayın."},
            {text: "RT-OTEL: qonaq VLAN-ından daxili şəbəkələrə (192.168.0.0/16) hər şeyi qadağan edən, qalanını buraxan ACL — qonaq alt interfeysinə «in».", dev: "rt1", cli: CLI_RT_ACL},
            {text: "Yoxlama: NB-QONAQ1-dən ping 192.168.10.20 (Destination unreachable / ACL), ping NB-QONAQ2 (cavab yoxdur — izolyasiya), brauzerdə www.example.az (açılır); NB-ADMIN-dən printerə ping (cavab var)."},
        ],
        why: "VLAN-lar bir fiziki şəbəkədə məntiqi olaraq ayrı şəbəkələr yaradır; AP hər SSID-i ayrı VLAN-a bağlayır, ona görə AP portu trunk olmalıdır. VLAN-lar arasında isə router marşrutlaşdırır — ayrılıq yalnız ACL ilə təhlükəsizlik sərhədinə çevrilir. Müştəri izolyasiyası eyni SSID-dəki qonaqları bir-birindən qoruyur: otel, kafe kimi yerlərdə qonağın cihazı başqa qonaq üçün hədəf olmamalıdır.",
    },
    solve(lab) {
        lab.run("sw1", CLI_SW);
        lab.run("rt1", CLI_RT_MGMT);
        for (const [id] of APS) {
            lab.pc.ap.setSsid(id, {name: ISCI.name, security: "wpa2", psk: ISCI.psk, vlan: 10});
            lab.pc.ap.setSsid(id, {name: QONAQ.name, security: "wpa2", psk: QONAQ.psk, vlan: 30, isolate: true});
        }
        lab.run("rt1", CLI_RT_GUEST);
        lab.pc.wifiConnect("nb1", ISCI.name, ISCI.psk);
        lab.pc.wifiConnect("nb2", QONAQ.name, QONAQ.psk);
        lab.pc.wifiConnect("nb3", QONAQ.name, QONAQ.psk);
        lab.run("rt1", CLI_RT_ACL);
        lab.pc.refresh();
    },
    learn: [
        "SSID — simsiz şəbəkənin adı. Bir AP bir neçə SSID yaya bilər; hər biri ayrı VLAN-a bağlanır.",
        "WPA2-Personal — ortaq açarla (PSK) şifrələnən Wi‑Fi; açıq şəbəkədə trafik havada şifrəsiz gedir.",
        "AP portu trunk-dır: SSID-lərin trafiki VLAN teqi ilə gəlir, AP-nin öz idarəetməsi isə teqsiz (native VLAN).",
        "PoE — AP və telefonlar qidanı şəbəkə kabelindən alır; adi kommutatora taxılan AP yanmır.",
        "Hər VLAN ayrı IP şəbəkəsidir: routerdə öz şlüzü (alt interfeys) və öz DHCP hovuzu olmalıdır.",
        "Qonaq şəbəkəsi = ayrı VLAN + daxili şəbəkələrə ACL qadağası + müştəri izolyasiyası (qonaqlar bir-birini görmür).",
        "Bütün AP-lərdə eyni SSID və açar — cihaz bir AP-dən digərinə (roaming) qopmadan keçir.",
    ],
    cheats: [
        {cmd: "show vlan brief", text: "VLAN-lar və onların access portları"},
        {cmd: "show interfaces trunk", text: "Trunk portlar, native və icazəli VLAN-lar"},
        {cmd: "switchport trunk native vlan 99", text: "Teqsiz trafikin düşdüyü VLAN"},
        {cmd: "switchport trunk allowed vlan add 30,99", text: "Trunk siyahısına VLAN əlavə edir (köhnələri silmədən)"},
        {cmd: "interface gi0/1.30 · encapsulation dot1q 30", text: "Routerdə VLAN 30 üçün alt interfeys"},
        {cmd: "ip dhcp pool QONAQ", text: "DHCP hovuzu: network, default-router, dns-server"},
        {cmd: "show ip dhcp binding", text: "Kimə hansı ünvan verilib"},
        {cmd: "ip access-list extended QONAQ-IN", text: "Adlı genişləndirilmiş ACL"},
        {cmd: "ip access-group QONAQ-IN in", text: "ACL-i interfeysə daxil olan trafik üçün bağlayır"},
        {cmd: "ipconfig /all", text: "Noutbukun ünvanı, şlüzü, DNS-i və DHCP serveri"},
        {cmd: "ipconfig /renew", text: "DHCP-dən ünvanı yenidən istəmək"},
    ],
};
