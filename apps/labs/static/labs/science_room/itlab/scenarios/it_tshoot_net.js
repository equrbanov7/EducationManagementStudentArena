// İT laboratoriyası · «Nasazlıq biletləri: şəbəkə» (səviyyə 3, bilet rejimi, nasazlıq axtarışı).
// build() əvvəl tam işləyən filial şəbəkəsini qurur (router-on-a-stick, iki mərtəbə kommutatoru, üç VLAN, DHCP, NAT,
// ACL), sonra altı MÜSTƏQİL nasazlıq vurur. Hər tapşırıq bir bilet: işçinin dili ilə əlamət → kök səbəb → düzəliş.
// Nasazlıqlar bir-birindən asılı deyil: istənilən ardıcıllıqla həll olunur, hər düzəliş yalnız öz biletini bağlayır.
const DNS = "198.51.100.53";
const BAD_DNS = "198.51.100.35";
const label = (check, text) => ({...check, label: text});

// Kompüterlər: [id, ad, kommutator, port] — PC-KAMRAN statik ünvanlıdır (köhnə ofisdən qalıb), qalanları DHCP.
const PCS = [
    ["pcA", "PC-GUNEL", "sw1", "Gi0/3"], ["pcB", "PC-TURAL", "sw2", "Gi0/10"], ["pcC", "PC-KAMRAN", "sw2", "Gi0/2"],
    ["pcD", "PC-ANBAR", "sw1", "Gi0/18"], ["pcE", "PC-SEVINC", "sw1", "Gi0/11"], ["pcF", "PC-ORXAN", "sw1", "Gi0/5"],
];

// ── işləyən şəbəkənin konfiqurasiyası ──
const RT_BASE = [
    "enable", "configure terminal", "hostname RT-FILIAL",
    "interface gi0/0", "description Provayder", "ip address 203.0.113.30 255.255.255.0", "ip nat outside", "no shutdown",
    "interface gi0/1", "description SW-MERTEBE1 trunk", "no shutdown",
    "interface gi0/1.10", "description SATIS", "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0", "ip nat inside",
    "interface gi0/1.20", "description MUHASIBAT", "encapsulation dot1q 20", "ip address 192.168.20.1 255.255.255.0", "ip nat inside",
    "interface gi0/1.30", "description ANBAR", "encapsulation dot1q 30", "ip address 192.168.30.1 255.255.255.0", "ip nat inside", "exit",
    "ip route 0.0.0.0 0.0.0.0 203.0.113.1",
    "access-list 1 permit 192.168.0.0 0.0.255.255", "ip nat inside source list 1 interface gi0/0 overload",
    "ip dhcp excluded-address 192.168.10.1 192.168.10.49", "ip dhcp excluded-address 192.168.20.1 192.168.20.49", "ip dhcp excluded-address 192.168.30.1 192.168.30.25",
    "ip dhcp pool SATIS", "network 192.168.10.0 255.255.255.0", "default-router 192.168.10.1", `dns-server ${DNS}`, "exit",
    "ip dhcp pool MUHASIB", "network 192.168.20.0 255.255.255.0", "default-router 192.168.20.1", `dns-server ${DNS}`, "exit",
    "ip dhcp pool ANBAR", "network 192.168.30.0 255.255.255.0", "default-router 192.168.30.1", `dns-server ${DNS}`, "exit",
    "ip access-list extended SATIS-IN",
    "remark Satis arxiv paylasimina (SMB) girmir",
    "deny tcp 192.168.10.0 0.0.0.255 host 192.168.20.10 eq 445",
    "permit ip any any", "exit",
    "interface gi0/1.10", "ip access-group SATIS-IN in",
    "end",
];
const SW1_BASE = [
    "enable", "configure terminal", "hostname SW-MERTEBE1",
    "vlan 10", "name SATIS", "vlan 20", "name MUHASIBAT", "vlan 30", "name ANBAR", "exit",
    "interface range gi0/1 - 8", "switchport mode access", "switchport access vlan 10",
    "interface range gi0/9 - 16", "switchport mode access", "switchport access vlan 20",
    "interface range gi0/17 - 20", "switchport mode access", "switchport access vlan 30",
    "interface gi0/23", "description SW-MERTEBE2", "switchport mode trunk", "switchport trunk allowed vlan 10,20",
    "interface gi0/24", "description RT-FILIAL", "switchport mode trunk", "switchport trunk allowed vlan 10,20,30",
    "end",
];
const SW2_BASE = [
    "enable", "configure terminal", "hostname SW-MERTEBE2",
    "vlan 10", "name SATIS", "vlan 20", "name MUHASIBAT", "exit",
    "interface range gi0/1 - 8", "switchport mode access", "switchport access vlan 10",
    "interface range gi0/9 - 16", "switchport mode access", "switchport access vlan 20",
    "interface gi0/24", "description SW-MERTEBE1", "switchport mode trunk", "switchport trunk allowed vlan 10,20",
    "end",
];

// ── nasazlıqlar (cümə axşamı «səliqəyə salınma») ──
const FAULTS = [
    ["sw1", ["configure terminal", "interface gi0/3", "no switchport access vlan", "end"]],                                    // 1: port VLAN 1-ə düşüb
    ["sw1", ["configure terminal", "interface gi0/23", "switchport trunk allowed vlan remove 20", "end"]],                     // 2: trunk VLAN 20-ni daşımır
    null,                                                                                                                     // 3: PC-KAMRAN-ın şlüzü (build-də)
    ["rt1", ["configure terminal", "no ip dhcp excluded-address 192.168.30.1 192.168.30.25", "ip dhcp excluded-address 192.168.30.1 192.168.30.254", "end"]], // 4
    ["rt1", ["configure terminal", "ip dhcp pool MUHASIB", `dns-server ${BAD_DNS}`, "end"]],                                  // 5: DNS-də hərf səhvi
    ["rt1", ["configure terminal", "ip access-list extended SATIS-IN", "no 10", "10 deny ip 192.168.10.0 0.0.0.255 192.168.20.0 0.0.0.255", "end"]], // 6
];

// ── düzəlişlər (solution və solve() eyni bloklardan) ──
const FIX = {
    vlan: ["enable", "show interfaces status", "show interfaces gi0/3 switchport", "configure terminal", "interface gi0/3", "switchport access vlan 10", "end", "write memory"],
    trunk: ["enable", "show interfaces trunk", "configure terminal", "interface gi0/23", "switchport trunk allowed vlan add 20", "end", "write memory"],
    dhcp: ["enable", "show ip dhcp pool", "show running-config | include excluded", "configure terminal", "no ip dhcp excluded-address 192.168.30.1 192.168.30.254", "ip dhcp excluded-address 192.168.30.1 192.168.30.25", "end"],
    dns: ["show ip dhcp pool", "configure terminal", "ip dhcp pool MUHASIB", `dns-server ${DNS}`, "end"],
    acl: ["show access-lists SATIS-IN", "configure terminal", "ip access-list extended SATIS-IN", "no 10", "10 deny tcp 192.168.10.0 0.0.0.255 host 192.168.20.10 eq 445", "end", "write memory"],
};

export default {
    id: "it_tshoot_net",
    title: "Nasazlıq biletləri: şəbəkə",
    goal: "Filialın şəbəkəsində bazar ertəsi səhəri gələn altı bileti bağlayın: hər birində əlaməti yoxlayın, kök səbəbi tapın və yalnız onu düzəldin.",
    level: 3, minutes: 50, track: "troubleshoot", mode: "ticket", startView: "topology",
    ticket: {subject: "Sumqayıt filialı: bazar ertəsi səhəri 6 müraciət", from: "Filial müdiri Elçin Rzayev", priority: 3, slaMinutes: 60},
    brief: [
        "«Xəzər Sığorta»nın Sumqayıt filialı. Şəbəkə cümə günü normal işləyirdi. Həmin axşam köhnə sistem administratoru işdən çıxmazdan əvvəl «konfiqurasiyaları səliqəyə salıb», amma heç nə yazmayıb. Bazar ertəsi səhər saat 9:15-də dəstək növbəsinə altı müraciət düşüb — indi növbə sizdədir.",
        "Filialın quruluşu: RT-FILIAL (provayderə çıxış, VLAN-lar arası marşrutlaşdırma, DHCP), 1-ci mərtəbədə SW-MERTEBE1, 2-ci mərtəbədə SW-MERTEBE2 (SW-MERTEBE1-in Gi0/23 portuna trunk ilə qoşulub). VLAN-lar: 10 «SATIS» 192.168.10.0/24, 20 «MUHASIBAT» 192.168.20.0/24, 30 «ANBAR» 192.168.30.0/24; şlüzlər .1-dir. Mühasibatlığın arxiv serveri NAS-ARXIV — 192.168.20.10, ortaq printer PRN-OFIS — 192.168.20.30. Satış şöbəsi printerdən istifadə edir, amma arxiv paylaşımına (SMB) girməməlidir.",
        "Provayderdən cümə gecəsi SMS gəlib: «02:00–04:00 arası planlı texniki işlər aparılacaq». Bəzi işçilər bunu «internet yoxdur»un səbəbi hesab edir.",
        "Hər bilet ayrıca nasazlıqdır və onları istənilən ardıcıllıqla bağlaya bilərsiniz. Əvvəl yoxlayın, sonra dəyişin: işləyən bir şeyi «ehtiyat üçün» dəyişmək yeni bilet deməkdir.",
    ],
    rootCauses: [
        {id: "changes", text: "Cümə axşamı sənədləşdirilmədən və yoxlanmadan edilmiş konfiqurasiya dəyişiklikləri", correct: true},
        {id: "isp", text: "Provayderin gecə apardığı texniki işlər", why: "Provayderin işləri səhərə bitmişdi: biletlərin heç birində paket WAN tərəfdə dayanmırdı, digər işçilərin interneti işləyirdi."},
        {id: "hardware", text: "Kommutatorların və ya kabellərin aparat nasazlığı", why: "Bütün linklər «up» idi — paketlər VLAN, trunk, DHCP, DNS və ACL ayarlarında dayanırdı, yəni səbəb konfiqurasiyadır."},
        {id: "malware", text: "Kompüterlərdə zərərli proqram", why: "Düzəlişlərin demək olar ki, hamısı şəbəkə avadanlığında edildi; kompüterlər sadəcə səhv ayarların nəticəsini göstərirdi."},
    ],
    inventory: [{model: "pc", count: 1}, {model: "sw-8", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("isp", {id: "isp1", name: "İnternet"});
        lab.add("rt-4g", {id: "rt1", name: "RT-FILIAL"});
        lab.add("sw-24g", {id: "sw1", name: "SW-MERTEBE1"});
        lab.add("sw-24g", {id: "sw2", name: "SW-MERTEBE2"});
        lab.add("nas-4", {id: "nas1", name: "NAS-ARXIV"});
        lab.add("printer", {id: "prn1", name: "PRN-OFIS"});
        for (const [id, name] of PCS) lab.add("pc", {id, name});
        lab.physical.mount("rt1", "rack1", 20);
        lab.physical.mount("sw1", "rack1", 18);
        lab.physical.mount("nas1", "rack1", 12);
        lab.connect({dev: "rt1", port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6");
        lab.connect({dev: "rt1", port: "Gi0/1"}, {dev: "sw1", port: "Gi0/24"}, "cat6");
        lab.connect({dev: "sw1", port: "Gi0/23"}, {dev: "sw2", port: "Gi0/24"}, "cat6");
        lab.connect({dev: "nas1", port: "eth0"}, {dev: "sw1", port: "Gi0/16"}, "cat6");
        lab.connect({dev: "prn1", port: "eth0"}, {dev: "sw1", port: "Gi0/15"}, "cat6");
        for (const [id, , sw, port] of PCS) lab.connect({dev: id, port: "eth0"}, {dev: sw, port}, "cat6");
        for (const id of ["rt1", "sw1", "sw2", "nas1", "prn1", ...PCS.map(p => p[0])]) lab.physical.setPower(id, true);
        lab.run("rt1", RT_BASE);
        lab.run("sw1", SW1_BASE);
        lab.run("sw2", SW2_BASE);
        lab.pc.setStatic("nas1", {ip: "192.168.20.10", mask: 24, gateway: "192.168.20.1", dns: [DNS]});
        lab.pc.setStatic("prn1", {ip: "192.168.20.30", mask: 24, gateway: "192.168.20.1"});
        // PC-KAMRAN: köhnə ofisin ayarları — ünvan doğrudur, şlüz isə köhnə routerin ünvanıdır (nasazlıq 3)
        lab.pc.setStatic("pcC", {ip: "192.168.10.40", mask: 24, gateway: "192.168.10.254", dns: [DNS]});
        for (const fault of FAULTS) if (fault) lab.run(fault[0], fault[1]);
        for (const id of ["rt1", "sw1", "sw2"]) lab.run(id, ["write memory"]);            // dəyişikliklər saxlanıb — yenidən yükləmə kömək etməz
        lab.pc.refresh();
        lab.log("Bazar ertəsi, 09:15 — dəstək növbəsinə 6 bilet düşüb.", {level: "warn"});
    },
    fns: {
        poolDns(lab) {
            const pool = (lab.dev("rt1")?.cfg?.dhcp?.pools || []).find(p => p.name === "MUHASIB");
            if (!pool) return {ok: false, detail: "RT-FILIAL-da MUHASIB hovuzu tapılmadı."};
            const dns = pool.dns || [];
            if (!dns.length) return {ok: false, detail: "MUHASIB hovuzu müştərilərə heç bir DNS server vermir."};
            if (dns.includes(BAD_DNS)) return {ok: false, detail: `MUHASIB hovuzu hələ də ${BAD_DNS} ünvanını DNS kimi paylayır — digər mühasiblər də eyni problemi yaşayacaq.`};
            return {ok: true, detail: `MUHASIB hovuzu DNS: ${dns.join(", ")}`};
        },
    },
    tasks: [
        {id: "bilet-1", text: "Bilet 1 · Günel Əsgərova (satış, 1-ci mərtəbə): «Cümə günü masamı pəncərə tərəfə köçürdülər, bu gün kompüter „Şəbəkə müəyyən edilmədi“ yazır.» — PC-GUNEL satış şəbəkəsindən ünvan alsın və internet işləsin", check: {type: "all", of: [
            {type: "dhcp", dev: "pcA"},
            label({type: "port", dev: "pcA", port: "eth0", where: {"l3.ip": {matches: "^192\\.168\\.10\\."}}}, "PC-GUNEL-in ünvanı 192.168.10.x (satış VLAN-ı)"),
            {type: "http", from: "pcA", url: "www.example.az"}]}, hints: [
            "«Şəbəkə müəyyən edilmədi» + 169.254.x.x ünvanı = kompüter DHCP serverdən cavab almayıb. Link var, deməli fiziki qat yox, 2-ci qat (VLAN) şübhəlidir.",
            "Kompüterdə ipconfig, sonra SW-MERTEBE1-də «show interfaces status» — Gi0/3 portunun «Vlan» sütununu qonşu satış portları ilə müqayisə edin.",
            "SW-MERTEBE1: interface gi0/3 → switchport access vlan 10; sonra PC-GUNEL-də ipconfig /renew.",
        ]},
        {id: "bilet-2", text: "Bilet 2 · Tural Babayev (mühasibat, 2-ci mərtəbə): «Bizim otaqda heç kimin nə interneti var, nə arxivi. Satışçılar deyir onlarda hər şey işləyir.» — PC-TURAL ünvan alsın, NAS-ARXIV-ə və internetə (198.51.100.80) çatsın", check: {type: "all", of: [
            {type: "dhcp", dev: "pcB"},
            label({type: "port", dev: "pcB", port: "eth0", where: {"l3.ip": {matches: "^192\\.168\\.20\\."}}}, "PC-TURAL-ın ünvanı 192.168.20.x"),
            {type: "ping", from: "pcB", to: "192.168.20.10"},
            {type: "ping", from: "pcB", to: "198.51.100.80"},
            label({type: "ping", from: "pcC", to: "192.168.10.1"}, "2-ci mərtəbədə satış VLAN-ı da işləməyə davam edir (PC-KAMRAN → 192.168.10.1)")]}, hints: [
            "Bir mərtəbədə bir VLAN tam işləmir, başqa VLAN işləyir — problem o VLAN-ın mərtəbəyə gəldiyi yoldadır, ayrı kompüterlərdə yox.",
            "2-ci mərtəbə 1-ci mərtəbəyə bir trunk ilə bağlıdır. Hər iki kommutatorda «show interfaces trunk»: «Vlans allowed» sütununda hansı VLAN-lar var?",
            "SW-MERTEBE1: interface gi0/23 → switchport trunk allowed vlan add 20 («allowed vlan 20» yazsanız satış VLAN-ı 2-ci mərtəbədən silinər!).",
        ]},
        {id: "bilet-3", text: "Bilet 3 · Kamran Quliyev (satış, 2-ci mərtəbə): «Printerə çap edirəm, qonşu kompüterə ping gedir, amma internet açılmır. Dünən evdən gətirdiyim noutbuku taxanda işləyirdi.» — PC-KAMRAN internetdə sayt açsın", check: {type: "all", of: [
            {type: "http", from: "pcC", url: "www.example.az"},
            {type: "ping", from: "pcC", to: "198.51.100.80"}]}, hints: [
            "Yerli şəbəkə işləyir, kənar şəbəkələr işləmir → paket öz alt şəbəkəsindən çıxa bilmir. Bunun üçün kompüter paketi kimə verir?",
            "PC-KAMRAN-da ipconfig /all: ünvanın necə alındığına (statik / DHCP) və «Default Gateway»ə baxın; «tracert 198.51.100.80» birinci addımda dayanır. Satış VLAN-ının şlüzü routerdədir.",
            "PC-KAMRAN → şəbəkə parametrləri: şlüz 192.168.10.1 (və ya DHCP-yə keçirin — ofisdə ünvanlar DHCP ilə verilir).",
        ]},
        {id: "bilet-4", text: "Bilet 4 · Elnur Kərimov (anbar): «Anbara yeni kompüter qoydular, kabel taxılıb, işıqlar yanır, amma şəbəkə yoxdur.» — PC-ANBAR anbar şəbəkəsindən ünvan alsın və internet işləsin", check: {type: "all", of: [
            {type: "dhcp", dev: "pcD"},
            label({type: "port", dev: "pcD", port: "eth0", where: {"l3.ip": {matches: "^192\\.168\\.30\\."}}}, "PC-ANBAR-ın ünvanı 192.168.30.x"),
            {type: "http", from: "pcD", url: "www.example.az"}]}, hints: [
            "Kabel və link qaydasındadır, kompüter 169.254.x.x götürür. DHCP sorğusu ya serverə çatmır, ya da server verə biləcəyi ünvan tapmır.",
            "Əvvəl VLAN-ı yoxlayın (port VLAN 30-dadır?), sonra RT-FILIAL-da «show ip dhcp pool» — ANBAR hovuzunda neçə ünvan verilə bilər? «show running-config»də «excluded-address» sətirlərinə baxın.",
            "RT-FILIAL: no ip dhcp excluded-address 192.168.30.1 192.168.30.254, ip dhcp excluded-address 192.168.30.1 192.168.30.25; PC-ANBAR-da ipconfig /renew.",
        ]},
        {id: "bilet-5", text: "Bilet 5 · Sevinc Abbasova (mühasibat, 1-ci mərtəbə): «Bank saytı açılmır, „ünvan tapılmadı“ yazır. Amma Skype-da mesajlar gəlir.» — PC-SEVINC saytları adla açsın, mühasibat hovuzu düzgün DNS paylasın", check: {type: "all", of: [
            {type: "http", from: "pcE", url: "www.example.az"},
            label({type: "fn", id: "poolDns"}, "RT-FILIAL: MUHASIB hovuzu düzgün DNS server paylayır")]}, hints: [
            "«Ünvan tapılmadı» brauzerin dilində «adı IP ünvana çevirə bilmədim» deməkdir. IP ilə əlaqə varsa (mesajlar gəlir), problem DNS-dədir.",
            "PC-SEVINC-də: ping 198.51.100.80 (işləyir), nslookup www.example.az (alınmır), ipconfig /all — DNS server hansıdır, haradan gəlib? Sonra RT-FILIAL-da «show ip dhcp pool».",
            `RT-FILIAL: ip dhcp pool MUHASIB → dns-server ${DNS}; sonra PC-SEVINC-də ipconfig /renew (köhnə icarə köhnə DNS-i saxlayır).`,
        ]},
        {id: "bilet-6", text: "Bilet 6 · Orxan Səfərov (satış, 1-ci mərtəbə): «Bütün satış şöbəsi printerə çap edə bilmir, sənədlər növbədə ilişib qalır.» — Satışdan PRN-OFIS-ə çap (tcp/9100) işləsin, amma arxiv paylaşımı (NAS-ARXIV, SMB) satışa bağlı qalsın", check: {type: "all", of: [
            label({type: "tcp", from: "pcF", to: "192.168.20.30", port: 9100}, "PC-ORXAN → PRN-OFIS 9100/tcp (çap)"),
            label({type: "not", of: {type: "tcp", from: "pcF", to: "192.168.20.10", port: 445}}, "PC-ORXAN → NAS-ARXIV 445/tcp (SMB) BAĞLI qalmalıdır")]}, hints: [
            "Bütün şöbə eyni anda bir xidməti itiribsə və digər işlər qaydasındadırsa, səbəb fərdi kompüterdə deyil — o şöbənin trafikini süzən bir qaydadadır.",
            "«Paket izi»: PC-ORXAN → 192.168.20.30 — hansı cihazda və hansı ACL sətrində dayanır? RT-FILIAL-da «show access-lists SATIS-IN»: hər sətrin nəyi tutduğunu oxuyun.",
            "SATIS-IN ACL-in 10-cu sətri bütün 192.168.20.0/24-ü bağlayır; onu yalnız arxivin SMB-sini bağlayan sətirlə əvəz edin: no 10, 10 deny tcp 192.168.10.0 0.0.0.255 host 192.168.20.10 eq 445.",
        ]},
    ],
    solution: {
        summary: "Hər bilet üçün eyni metod: əlaməti özünüz təkrarlayın → aşağıdan yuxarı (link → VLAN → IP/şlüz → DHCP/DNS → süzgəc) yoxlayın → yalnız tapdığınız kök səbəbi düzəldin → istifadəçinin tərəfindən yenidən yoxlayın.",
        steps: [
            {text: "Bilet 1 (Günel): ipconfig 169.254.x.x göstərir — DHCP cavabı yoxdur. Link yanır, deməli əvvəl portun VLAN-ı: «show interfaces status»da Gi0/3 VLAN 1-dədir, qonşu satış portları VLAN 10-da. Masa köçəndə port sıfırlanıb.", dev: "sw1", cli: FIX.vlan,
                note: "Sonra PC-GUNEL-də: ipconfig /renew → 192.168.10.x."},
            {text: "Bilet 2 (Tural): yalnız 2-ci mərtəbənin mühasibatı düşüb, satış işləyir → ortaq yol trunk-dır. «show interfaces trunk»: Gi0/23-də yalnız VLAN 10 icazəlidir. «add» ilə VLAN 20-ni qaytarın.", dev: "sw1", cli: FIX.trunk,
                note: "Kompüter 169.254.x.x-dədirsə bir neçə saniyədə özü yenidən DHCP istəyir (və ya ipconfig /renew)."},
            {text: "Bilet 3 (Kamran): yerli ping işləyir, internet yox → şlüz. ipconfig /all: ünvan statik, şlüz 192.168.10.254 (köhnə ofisin routeri). «tracert 198.51.100.80» ilk addımda «timed out». PC-KAMRAN → şəbəkə parametrləri: şlüz 192.168.10.1 (və ya DHCP).",
                note: "Noutbuk DHCP-dən doğru şlüzü aldığı üçün işləyirdi — bu, «şəbəkə işləyir, problem kompüterdədir» deməkdir."},
            {text: "Bilet 4 (Elnur): port VLAN 30-dadır (show interfaces status), amma «show ip dhcp pool» ANBAR hovuzunda verilə bilən ünvan göstərmir. Səbəb: excluded-address 192.168.30.1–.254 (.25 yerinə .254 yazılıb).", dev: "rt1", cli: FIX.dhcp,
                note: "PC-ANBAR-da ipconfig /renew → 192.168.30.26."},
            {text: "Bilet 5 (Sevinc): ping 198.51.100.80 işləyir, nslookup alınmır → DNS. ipconfig /all: DNS 198.51.100.35 — DHCP-dən gəlib. Hovuzda hərf səhvi (.53 → .35).", dev: "rt1", cli: FIX.dns,
                note: "PC-SEVINC-də ipconfig /renew — icarə yenilənməsə köhnə DNS qalır. Mühasibatın digər kompüterləri də yenilənəndə düzələcək."},
            {text: "Bilet 6 (Orxan): «Paket izi» PC-ORXAN → 192.168.20.30 RT-FILIAL-da SATIS-IN ACL-in 10-cu sətrində dayanır: «deny ip 192.168.10.0 0.0.0.255 192.168.20.0 0.0.0.255» bütün mühasibat şəbəkəsini, printer də daxil, bağlayır. Niyyət yalnız arxivin SMB-sini bağlamaq idi.", dev: "rt1", cli: FIX.acl,
                note: "Yoxlama: PC-ORXAN-dan printerə çap (telnet 192.168.20.30 9100) işləyir, NAS-ARXIV-in 445-i bağlıdır."},
            {text: "Hər iki kommutatorda və routerdə «write memory»; biletləri bağlayarkən kök səbəbi qeyd edin və dəyişiklikləri jurnala yazın.", dev: "rt1", cli: ["write memory"]},
        ],
        why: "Nasazlıq axtarışında ən bahalı səhv — yoxlamadan dəyişmək. Əlamət sizi qata yönəldir: 169.254 → DHCP/VLAN, «yerli işləyir, kənar yox» → şlüz/marşrut, «IP ilə işləyir, adla yox» → DNS, «bir şöbədə bir xidmət» → ACL. Hər biletdə yalnız kök səbəbi düzəldib istifadəçinin yerindən yenidən yoxlamaq yan təsirlərin qarşısını alır. Bütün bu biletlərin ortaq səbəbi isə dəyişikliklərin sənədləşdirilməməsi idi — dəyişiklik jurnalı olsaydı, altı bilet əvəzinə bir geri qaytarma olardı.",
    },
    solve(lab) {
        lab.run("sw1", FIX.vlan);
        lab.run("pcA", ["ipconfig /renew"]);
        lab.run("sw1", FIX.trunk);
        lab.run("pcB", ["ipconfig /renew"]);
        lab.pc.setStatic("pcC", {ip: "192.168.10.40", mask: 24, gateway: "192.168.10.1", dns: [DNS]});
        lab.run("rt1", FIX.dhcp);
        lab.run("pcD", ["ipconfig /renew"]);
        lab.run("rt1", FIX.dns);
        lab.run("pcE", ["ipconfig /renew"]);
        lab.run("rt1", FIX.acl);
        lab.run("rt1", ["write memory"]);
        lab.run("sw1", ["write memory"]);
    },
    learn: [
        "Aşağıdan yuxarı metod: fiziki qat (link) → 2-ci qat (VLAN, trunk) → 3-cü qat (IP, maska, şlüz) → xidmətlər (DHCP, DNS) → süzgəclər (ACL).",
        "169.254.x.x (APIPA) — kompüter DHCP-dən cavab almayıb: VLAN, trunk, relay və ya hovuzun boş olması.",
        "«Yerli şəbəkə işləyir, internet yox» — ilk şübhəli şlüzdür (default gateway), sonra NAT/marşrut.",
        "«IP ilə açılır, adla açılmır» — DNS. nslookup DNS serverini və cavabı göstərir.",
        "Trunk-ın «allowed vlan» siyahısı: «add/remove» mövcud siyahını dəyişir, sadə «allowed vlan X» isə onu ƏVƏZ edir.",
        "ACL yuxarıdan aşağı oxunur; çox geniş bir sətir ondan sonrakı bütün qaydaları mənasız edir.",
        "DHCP müştərisi icarə müddəti bitənə qədər köhnə parametrləri saxlayır — serverdə düzəlişdən sonra ipconfig /renew.",
        "Dəyişiklik nəzarəti: hər dəyişikliyi səbəbi ilə yazmaq, əvvəlcədən yoxlamaq və geri qaytarma planı saxlamaq.",
    ],
    cheats: [
        {cmd: "ipconfig /all", text: "Kompüterin ünvanı, maskası, şlüzü, DNS-i və DHCP serveri"},
        {cmd: "ipconfig /renew", text: "DHCP-dən ünvanı və parametrləri yenidən almaq"},
        {cmd: "tracert 198.51.100.80", text: "Paketin hansı addımda dayandığını göstərir"},
        {cmd: "nslookup www.example.az", text: "Adın hansı DNS serverdən necə həll olunduğu"},
        {cmd: "show interfaces status", text: "Portların vəziyyəti və access VLAN-ları"},
        {cmd: "show interfaces trunk", text: "Trunk-lar və hər birində icazəli VLAN-lar"},
        {cmd: "show ip dhcp pool", text: "Hovuzların parametrləri və verilə bilən ünvanlar"},
        {cmd: "show ip dhcp binding", text: "Verilmiş icarələr"},
        {cmd: "show access-lists", text: "ACL sətirləri, nömrələri və uyğunluq sayğacları"},
        {cmd: "show ip interface brief", text: "Routerin interfeysləri, ünvanları və vəziyyəti"},
        {cmd: "no 10 · 10 deny …", text: "Adlı ACL-də bir sətri nömrəsi ilə dəyişmək"},
        {cmd: "write memory", text: "Düzəlişləri startup-config-ə yazmaq"},
    ],
};
