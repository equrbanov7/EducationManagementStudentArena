// İT laboratoriyası · «Firewall: zonalar və DMZ» (səviyyə 3, təhlükəsizlik).
// Köhnə marşrutlaşdırıcının yerinə FW-200 qoyulub: tələbə INSIDE / DMZ / OUTSIDE zonalarını qurur, daxili
// istifadəçiləri internetə çıxarır (PAT), DMZ-dəki veb serveri ictimai ünvanla (statik NAT) yalnız 80/443-də açır,
// SSH-ni yalnız İT VLAN-ına verir, DMZ → INSIDE təşəbbüsünü qadağan edib jurnala yazdırır və konfiqi saxlayır.
const PUB_WEB = "203.0.113.10";

const ipInt = ip => String(ip || "").split(".").reduce((n, x) => n * 256 + (Number(x) || 0), 0);
const inNet = (ip, net, len) => !!ip && (len === 0 || Math.floor(ipInt(ip) / 2 ** (32 - len)) === Math.floor(ipInt(net) / 2 ** (32 - len)));
const label = (check, text) => ({...check, label: text});

// ── həllin CLI blokları (solution və solve() eyni massivləri işlədir) ──
const CLI_ZONES = [
    "enable", "configure terminal",
    "zone security INSIDE", "exit", "zone security DMZ", "exit", "zone security OUTSIDE", "exit",
    "interface gi0/0", "ip address 203.0.113.2 255.255.255.0", "zone-member security OUTSIDE", "no shutdown",
    "interface gi0/1", "no shutdown",
    "interface gi0/1.10", "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0", "zone-member security INSIDE",
    "interface gi0/1.20", "encapsulation dot1q 20", "ip address 192.168.20.1 255.255.255.0", "zone-member security INSIDE",
    "interface gi0/2", "ip address 172.16.50.1 255.255.255.0", "zone-member security DMZ", "no shutdown",
    "end",
];
const CLI_INTERNET = [
    "configure terminal",
    "ip route 0.0.0.0 0.0.0.0 203.0.113.1",
    "interface gi0/0", "ip nat outside",
    "interface gi0/1.10", "ip nat inside", "interface gi0/1.20", "ip nat inside", "exit",
    "access-list 1 permit 192.168.10.0 0.0.0.255", "access-list 1 permit 192.168.20.0 0.0.0.255",
    "ip nat inside source list 1 interface gi0/0 overload",
    "policy from INSIDE to OUTSIDE permit ip any any",
    "end",
];
const CLI_PUBLISH = [
    "configure terminal",
    "interface gi0/2", "ip nat inside", "exit",
    `ip nat inside source static 172.16.50.10 ${PUB_WEB}`,
    "policy from OUTSIDE to DMZ permit tcp any 172.16.50.10 80,443 log",
    "end",
];
const CLI_SSH = [
    "configure terminal",
    "policy from INSIDE to DMZ permit tcp any 172.16.50.10 80,443",
    "policy from INSIDE to DMZ permit tcp 192.168.20.0/24 172.16.50.10 22 log",
    "end",
];
const CLI_DMZ = [
    "configure terminal",
    "policy from DMZ to OUTSIDE permit tcp 172.16.50.10 any 80,443",
    "policy from DMZ to OUTSIDE permit udp 172.16.50.10 any 53",
    "policy from DMZ to INSIDE deny ip any any log",
    "end",
];
const CLI_SAVE = ["write memory", "show policy", "show ip nat translations"];

const SAVED_KEYS = ["zones", "policies", "nat", "routes", "subifs"];

export default {
    id: "it_firewall",
    title: "Firewall: zonalar və DMZ",
    goal: "FW-200 şəbəkə ekranında INSIDE, DMZ və OUTSIDE zonalarını qurun: işçilər internetə çıxsın, DMZ-dəki sayt internetdən yalnız 80/443 portlarında açılsın, SSH yalnız İT-dən olsun, DMZ daxili şəbəkəyə əl uzatmasın.",
    level: 3, minutes: 40, track: "security", mode: "build", startView: "topology",
    brief: [
        "«Kür Tekstil» (Mingəçevir) öz satış saytını — www.kurtekstil.az — ofisdəki SRV-WEB01 serverində saxlayır. İndiyədək server işçilərin kompüterləri ilə eyni şəbəkədə idi və köhnə marşrutlaşdırıcıda «bütün portları serverə yönləndir» qaydası vardı. Keçən ay serverə SSH ilə parol seçmə hücumu olub.",
        "İT rəhbəri Kamran Əliyev köhnə marşrutlaşdırıcını FW-200 şəbəkə ekranı (FW-OFIS) ilə əvəz edib, serveri ayrıca DMZ seqmentinə köçürüb və kabelləri çəkib. Firewall isə zavod vəziyyətindədir: interfeyslər söndürülüb, heç bir qayda yoxdur. Kommutator (SW-OFIS) hazırdır: VLAN 10 «SATIS», VLAN 20 «IT», Gi0/24 firewall-a trunk-dır.",
        "Ünvan planı: OUTSIDE — Gi0/0, 203.0.113.2/24, provayder şlüzü 203.0.113.1; provayder sizə əlavə 203.0.113.8/29 blokunu verib və onu 203.0.113.2-yə marşrutlayır — saytın ictimai ünvanı 203.0.113.10. INSIDE — Gi0/1 trunk: VLAN 10 192.168.10.0/24, VLAN 20 192.168.20.0/24 (şlüzlər .1). DMZ — Gi0/2, 172.16.50.0/24, şlüz .1, SRV-WEB01 = 172.16.50.10. Zonaların adları: INSIDE, DMZ, OUTSIDE.",
        "Kamranın tələbləri: işçilər internetdən istifadə etsin; sayt internetdən yalnız HTTP/HTTPS ilə açılsın; serverə SSH yalnız İT VLAN-ından olsun; DMZ-dən daxili şəbəkəyə heç bir bağlantı başlamasın və belə cəhdlər jurnala düşsün; firewall elektrik kəsiləndə konfiqi itirməsin.",
    ],
    inventory: [{model: "rt-4g", count: 1}, {model: "sw-8", count: 1}, {model: "laptop", count: 1}, {model: "pc", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("isp", {id: "isp1", name: "İnternet"});
        lab.add("fw-200", {id: "fw1", name: "FW-OFIS"});
        lab.add("sw-24g", {id: "sw1", name: "SW-OFIS"});
        lab.add("srv-1u", {id: "web1", name: "SRV-WEB01"});
        lab.add("pc", {id: "pc1", name: "PC-SATIS"});
        lab.add("pc", {id: "pc2", name: "PC-IT"});
        lab.physical.mount("sw1", "rack1", 20);
        lab.physical.mount("fw1", "rack1", 18);
        lab.physical.mount("web1", "rack1", 10);
        lab.connect({dev: "fw1", port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6");
        lab.connect({dev: "fw1", port: "Gi0/1"}, {dev: "sw1", port: "Gi0/24"}, "cat6");
        lab.connect({dev: "fw1", port: "Gi0/2"}, {dev: "web1", port: "eno1"}, "cat6");
        lab.connect({dev: "pc1", port: "eth0"}, {dev: "sw1", port: "Gi0/1"}, "cat6");
        lab.connect({dev: "pc2", port: "eth0"}, {dev: "sw1", port: "Gi0/10"}, "cat6");
        for (const id of ["fw1", "sw1", "pc1", "pc2"]) lab.physical.setPower(id, true);
        // provayder 203.0.113.8/29 blokunu müştərinin WAN ünvanına marşrutlayır (onun avadanlığıdır — tələbə dəyişmir)
        lab.dev("isp1").cfg.routes.push({net: "203.0.113.8", mask: 29, via: "203.0.113.2"});
        lab.run("sw1", ["enable", "configure terminal", "hostname SW-OFIS", "vlan 10", "name SATIS", "vlan 20", "name IT",
            "interface range gi0/1 - 8", "switchport mode access", "switchport access vlan 10",
            "interface range gi0/9 - 16", "switchport mode access", "switchport access vlan 20",
            "interface gi0/24", "switchport mode trunk", "switchport trunk allowed vlan 10,20", "end", "write memory"]);
        lab.run("fw1", ["enable", "configure terminal", "hostname FW-OFIS", "end"]);
        lab.server.provision("web1", {os: "linux", hostname: "srv-web01", ip: "172.16.50.10/24", gateway: "172.16.50.1", dns: ["198.51.100.53"], packages: ["nginx"]});
        lab.server.writeFile("web1", "/var/www/html/index.html",
            "<!DOCTYPE html>\n<html>\n<head>\n<title>Kür Tekstil</title>\n</head>\n<body>\n<h1>Kür Tekstil — pambıq parçalar</h1>\n<p>Sifariş üçün: satis@kurtekstil.az</p>\n</body>\n</html>\n");
        lab.server.writeFile("web1", "/etc/nginx/sites-enabled/default",
            "server {\n    listen 80 default_server;\n    listen 443 ssl default_server;\n    ssl_certificate /etc/ssl/certs/kurtekstil.pem;\n    ssl_certificate_key /etc/ssl/private/kurtekstil.key;\n    root /var/www/html;\n    index index.html;\n    server_name www.kurtekstil.az;\n}\n");
        lab.server.sh("web1", ["systemctl restart nginx"]);
        lab.pc.setStatic("pc1", {ip: "192.168.10.11", mask: 24, gateway: "192.168.10.1", dns: ["198.51.100.53"]});
        lab.pc.setStatic("pc2", {ip: "192.168.20.11", mask: 24, gateway: "192.168.20.1", dns: ["198.51.100.53"]});
        lab.log("FW-OFIS zavod vəziyyətindədir: interfeyslər söndürülüb, zona və qayda yoxdur.", {level: "warn", dev: "fw1"});
    },
    fns: {
        zones(lab) {
            const fw = lab.dev("fw1");
            if (!fw) return {ok: false, detail: "FW-OFIS tapılmadı."};
            const zones = fw.cfg.zones || {};
            const ifaces = lab.engine.interfaces("fw1").filter(i => i.ip);
            const plan = [["OUTSIDE", "203.0.113.0", 24, "provayder (Gi0/0)"], ["INSIDE", "192.168.10.0", 24, "VLAN 10 SATIS"],
                ["INSIDE", "192.168.20.0", 24, "VLAN 20 IT"], ["DMZ", "172.16.50.0", 24, "DMZ (Gi0/2)"]];
            const items = plan.map(([zone, net, len, what]) => {
                const iface = ifaces.find(i => inNet(i.ip, net, len));
                let detail = "";
                if (!iface) detail = `FW-OFIS-də ${net}/${len} (${what}) şəbəkəsində ünvanlı interfeys yoxdur.`;
                else if (!(zones[zone] || []).includes(iface.id)) detail = `${iface.id} (${iface.ip}) «${zone}» zonasına daxil edilməyib — zonasız interfeys zonalararası trafiki keçirmir.`;
                else if (iface.oper !== "up") detail = `${iface.id} aşağıdır (${iface.oper}) — «no shutdown» və kabeli yoxlayın.`;
                return {ok: !detail, text: `${what}: ${iface ? `${iface.id} ${iface.ip}` : "interfeys yoxdur"} → ${zone}`, detail};
            });
            for (const [from, gw, who] of [["pc1", "192.168.10.1", "PC-SATIS"], ["pc2", "192.168.20.1", "PC-IT"], ["web1", "172.16.50.1", "SRV-WEB01"], ["fw1", "203.0.113.1", "FW-OFIS"]]) {
                const res = lab.engine.ping(from, gw, {count: 1, quiet: true});
                items.push({ok: res.ok, text: `${who} → ${gw} (ping)`, detail: res.ok ? "" : `${who} → ${gw}: ${res.detail || "cavab yoxdur"}`});
            }
            const bad = items.find(i => !i.ok);
            return {ok: !bad, detail: bad?.detail || "", items};
        },
        saved(lab) {
            const fw = lab.dev("fw1");
            const start = fw?.nv?.startup?.cfg;
            if (!fw || !(fw.cfg.policies || []).length) return {ok: false, detail: "FW-OFIS-də hələ heç bir firewall qaydası yoxdur — saxlanacaq konfiq yoxdur."};
            if (!start) return {ok: false, detail: "FW-OFIS-in startup-config-i yoxdur — konfiq yaddaşa yazılmayıb."};
            const diff = SAVED_KEYS.filter(k => JSON.stringify(start[k] ?? null) !== JSON.stringify(fw.cfg[k] ?? null));
            return diff.length ? {ok: false, detail: `Running-config startup-config-dən fərqlənir (${diff.join(", ")}): qida kəsilsə bu dəyişikliklər itəcək.`} : {ok: true, detail: "Konfiq yaddaşa yazılıb."};
        },
    },
    tasks: [
        {id: "zones", text: "FW-OFIS-in üç tərəfi işləsin: interfeyslər plana görə ünvanlansın, INSIDE / DMZ / OUTSIDE zonalarına daxil edilsin və hər seqment öz şlüzünə ping etsin", check: {type: "fn", id: "zones"}, hints: [
            "Zonalı firewall-da hər interfeys bir zonaya aiddir; zonaya salınmamış interfeys ümumiyyətlə trafik keçirmir. Kommutatordan trunk gəlir — VLAN-lar üçün alt interfeyslər lazımdır.",
            "FW-OFIS CLI-də: «show ip interface brief» (ünvan və vəziyyət), «show zone security» və ya «show running-config». Gi0/1 trunk olduğuna görə VLAN 10 və 20 üçün Gi0/1.10 və Gi0/1.20 yaradılır.",
            "zone security INSIDE / DMZ / OUTSIDE; sonra interface gi0/1.10 → encapsulation dot1q 10, ip address 192.168.10.1 255.255.255.0, zone-member security INSIDE (eyni qayda ilə .20, gi0/2 → DMZ, gi0/0 → OUTSIDE); fiziki portlarda no shutdown.",
        ]},
        {id: "internet", text: "İşçilər internetə çıxsın: PC-SATIS və PC-IT brauzerdə www.example.az saytını açsın", check: {type: "all", of: [
            {type: "http", from: "pc1", url: "www.example.az"}, {type: "http", from: "pc2", url: "www.example.az"}]}, hints: [
            "İnternetə çıxış üçün üç şey lazımdır: firewall-un özünün çıxış yolu, şəxsi ünvanların ictimai ünvana çevrilməsi və INSIDE → OUTSIDE istiqamətində icazə (zonalar arasında standart olaraq hər şey qadağandır).",
            "«Paket izi» ilə PC-SATIS → 198.51.100.80 yoxlayın: paket harada dayanır — marşrut yoxdur, «fw-deny» və ya provayderdə «NAT yoxdur»? CLI-də «show ip route», «show policy», «show ip nat translations».",
            "ip route 0.0.0.0 0.0.0.0 203.0.113.1; gi0/0 → ip nat outside, gi0/1.10 və gi0/1.20 → ip nat inside; access-list 1 permit 192.168.10.0 0.0.0.255 (+ 192.168.20.0); ip nat inside source list 1 interface gi0/0 overload; policy from INSIDE to OUTSIDE permit ip any any.",
        ]},
        {id: "publish", text: `Sayt internetdən ${PUB_WEB} ünvanında açılsın — yalnız HTTP (80) və HTTPS (443); SSH internetdən əlçatmaz qalsın`, check: {type: "all", of: [
            label({type: "http", from: "isp1", url: PUB_WEB, expect: "Kür Tekstil"}, `İnternetdən brauzer ${PUB_WEB} ünvanında saytı açır`),
            label({type: "tcp", from: "isp1", to: PUB_WEB, port: 443}, `İnternetdən ${PUB_WEB}:443 (HTTPS) açıqdır`),
            label({type: "not", of: {type: "tcp", from: "isp1", to: PUB_WEB, port: 22}}, `İnternetdən ${PUB_WEB}:22 (SSH) BAĞLI olmalıdır`),
            label({type: "not", of: {type: "ping", from: "isp1", to: PUB_WEB}}, `İnternetdən ${PUB_WEB} ünvanına ping (ICMP) keçməməlidir`)]}, hints: [
            "İnternetdən gələn bağlantı iki maneədən keçir: ictimai ünvan DMZ-dəki şəxsi ünvana çevrilməlidir (NAT), sonra OUTSIDE → DMZ qaydası onu buraxmalıdır. Qayda nə qədər dar olsa, bir o qədər təhlükəsizdir.",
            "«Paket izi»ndə mənbə «İnternet», hədəf 203.0.113.10: NAT addımı görünürmü və hansı qayda paketi saxlayır? NAT-dan sonra qayda artıq daxili ünvanı (172.16.50.10) görür.",
            "ip nat inside source static 172.16.50.10 203.0.113.10 (gi0/2 → ip nat inside); policy from OUTSIDE to DMZ permit tcp any 172.16.50.10 80,443 — «ip any any» yazmayın, onda SSH də açılar.",
        ]},
        {id: "ssh", text: "Daxili şəbəkədən sayt (172.16.50.10) açılsın; serverə SSH isə yalnız İT VLAN-ından (PC-IT) mümkün olsun, PC-SATIS-dən yox", check: {type: "all", of: [
            {type: "http", from: "pc1", url: "172.16.50.10"},
            {type: "tcp", from: "pc2", to: "172.16.50.10", port: 22},
            label({type: "not", of: {type: "tcp", from: "pc1", to: "172.16.50.10", port: 22}}, "PC-SATIS → 172.16.50.10:22 (SSH) BAĞLI olmalıdır")]}, hints: [
            "INSIDE → DMZ də ayrıca zona cütüdür. Hamıya lazım olanı (veb) bir qayda, yalnız adminlərə lazım olanı (SSH) mənbə şəbəkəsi ilə məhdudlaşdırılmış ayrı qayda ilə verin.",
            "Qaydalar yuxarıdan aşağı yoxlanır, ilk uyğun gələn qərar verir. «show policy» siyahısında INSIDE → DMZ qaydalarının mənbə sütununa baxın.",
            "policy from INSIDE to DMZ permit tcp any 172.16.50.10 80,443 və policy from INSIDE to DMZ permit tcp 192.168.20.0/24 172.16.50.10 22 log.",
        ]},
        {id: "dmz", text: "DMZ serveri yeniləmələri internetdən alsın, amma daxili şəbəkəyə (INSIDE) heç bir bağlantı başlada bilməsin və belə cəhdlər jurnala yazılsın", check: {type: "all", of: [
            label({type: "tcp", from: "web1", to: "198.51.100.80", port: 443}, "SRV-WEB01 → internet (198.51.100.80:443) — yeniləmələr"),
            label({type: "not", of: {type: "ping", from: "web1", to: "192.168.10.11"}}, "SRV-WEB01 → PC-SATIS (192.168.10.11) bağlı olmalıdır"),
            label({type: "not", of: {type: "ping", from: "web1", to: "192.168.20.11"}}, "SRV-WEB01 → PC-IT (192.168.20.11) bağlı olmalıdır"),
            label({type: "cfg", dev: "fw1", path: "cfg.policies", includes: {from: "DMZ", to: "INSIDE", action: "deny", log: true}}, "FW-OFIS: DMZ → INSIDE üçün «deny … log» qaydası var")]}, hints: [
            "DMZ-nin mənası budur: orada sındırıla bilən, internetə açıq serverlər dayanır, ona görə DMZ daxili şəbəkəyə əl uzada bilməməlidir. Standart «deny» bunu edir, amma səssizcə — hücum cəhdini görmək üçün açıq qayda və jurnal lazımdır.",
            "SRV-WEB01-in internetə çıxışı DMZ → OUTSIDE qaydasından keçir; statik NAT onun cavablarını da 203.0.113.10 ilə çıxarır. «show policy»-də hər qaydanın sonunda «log» sözünə baxın, «show logging» isə qeydləri göstərir.",
            "policy from DMZ to OUTSIDE permit tcp 172.16.50.10 any 80,443 (+ udp 53 DNS üçün) və policy from DMZ to INSIDE deny ip any any log.",
        ]},
        {id: "save", text: "FW-OFIS-in konfiqurasiyası yenidən yüklənmədən sonra da qalsın (running-config yaddaşa yazılsın)", check: {type: "fn", id: "saved"}, hints: [
            "Şəbəkə cihazında etdiyiniz hər dəyişiklik əvvəlcə yalnız operativ yaddaşdadır (running-config). Qida kəsiləndə cihaz startup-config ilə açılır.",
            "«show startup-config» ilə «show running-config»i müqayisə edin: zonalar və qaydalar startup-da varmı?",
            "Privileged rejimdə: write memory (və ya copy running-config startup-config).",
        ]},
    ],
    solution: {
        summary: "Əvvəl interfeyslər və zonalar, sonra çıxış (marşrut + PAT + INSIDE→OUTSIDE), sonra içəri gələn (statik NAT + dar OUTSIDE→DMZ qaydası), daxili giriş və DMZ izolyasiyası; ən sonda yoxlama və «write memory».",
        steps: [
            {text: "Zonaları yaradın, interfeysləri ünvanlayıb zonalara salın. Gi0/1 kommutatordan trunk aldığı üçün VLAN 10 və 20 alt interfeyslərdə bitir.", dev: "fw1", cli: CLI_ZONES,
                note: "Yoxlama: show ip interface brief, show zone security; PC-SATIS-dən ping 192.168.10.1."},
            {text: "İnternet çıxışı: standart marşrut, PAT (bir ictimai ünvanın arxasında bütün daxili şəbəkə) və INSIDE → OUTSIDE icazəsi. Cavab trafiki stateful olduğu üçün geri qayıdır — OUTSIDE → INSIDE qaydası lazım deyil.", dev: "fw1", cli: CLI_INTERNET},
            {text: "Saytın dərci: 203.0.113.10 ↔ 172.16.50.10 statik NAT və yalnız 80/443 üçün OUTSIDE → DMZ qaydası. NAT qaydadan əvvəl işləyir, ona görə qaydada daxili ünvan yazılır.", dev: "fw1", cli: CLI_PUBLISH,
                note: "«permit ip any 172.16.50.10» yazsaydınız, SSH də internetə açılardı — keçən ayki hücum məhz belə olmuşdu."},
            {text: "Daxili giriş: veb hamıya, SSH yalnız 192.168.20.0/24 (İT VLAN-ı) mənbəyindən.", dev: "fw1", cli: CLI_SSH},
            {text: "DMZ izolyasiyası: server yalnız yeniləmə (80/443) və DNS üçün internetə çıxır; DMZ → INSIDE açıq «deny … log» qaydası ilə bağlanır.", dev: "fw1", cli: CLI_DMZ},
            {text: "Konfiqi yaddaşa yazın və qaydaları, NAT tərcümələrini nəzərdən keçirin.", dev: "fw1", cli: CLI_SAVE},
            {text: "Yoxlama: PC-IT-dən ssh 172.16.50.10 (açılır), PC-SATIS-dən ssh 172.16.50.10 (bağlıdır); «Paket izi»: İnternet → 203.0.113.10 (NAT → DMZ), SRV-WEB01 → 192.168.10.11 (fw-deny)."},
        ],
        why: "Zonalı firewall «standart olaraq qadağan» prinsipi ilə işləyir: zonalar arasında yalnız açıq yazılmış icazə keçir, cavab paketləri isə sessiya cədvəli sayəsində (stateful) avtomatik buraxılır. DMZ internetə açıq serverləri daxili şəbəkədən ayırır: server sındırılsa belə, hücumçu oradan INSIDE-a keçə bilmir. Ən az imtiyaz qaydası — yalnız lazım olan port və mənbə — hücum səthini kiçildir, «log» isə qadağan olunan cəhdləri görünən edir.",
    },
    solve(lab) {
        lab.run("fw1", CLI_ZONES);
        lab.run("fw1", CLI_INTERNET);
        lab.run("fw1", CLI_PUBLISH);
        lab.run("fw1", CLI_SSH);
        lab.run("fw1", CLI_DMZ);
        lab.run("fw1", CLI_SAVE);
    },
    learn: [
        "Təhlükəsizlik zonası — eyni etibar səviyyəli interfeyslər qrupu (INSIDE, DMZ, OUTSIDE). Zona daxilində trafik sərbəstdir, zonalar arasında isə yalnız qayda ilə.",
        "Default deny — zonalar arasında heç bir qayda yoxdursa, trafik qadağandır. Qaydalar yuxarıdan aşağı oxunur, ilk uyğun gələn qərar verir.",
        "Stateful yoxlama — firewall açılan sessiyanı yadda saxlayır və onun cavabını avtomatik buraxır; geri istiqamət üçün ayrıca qayda yazılmır.",
        "DMZ — internetə xidmət göstərən serverlər üçün ayrıca seqment: internetdən ora, oradan internetə dar icazələr; DMZ → INSIDE bağlıdır.",
        "PAT (NAT overload) — bütün daxili şəbəkə bir ictimai ünvanın arxasında internetə çıxır; statik NAT isə bir daxili serverə sabit ictimai ünvan verir.",
        "Ən az imtiyaz — yalnız lazım olan protokol, port və mənbə açılır: veb hamıya, SSH yalnız adminlərin VLAN-ına.",
        "Jurnal (log) — qadağan olunan cəhdləri qeyd etmək hücumu vaxtında görməyə imkan verir.",
    ],
    cheats: [
        {cmd: "zone security INSIDE", text: "Təhlükəsizlik zonası yaradır"},
        {cmd: "zone-member security DMZ", text: "İnterfeysi (interfeys rejimində) zonaya daxil edir"},
        {cmd: "policy from INSIDE to OUTSIDE permit ip any any", text: "Zonalar arası qayda: haradan, hara, nə, mənbə, hədəf"},
        {cmd: "policy from OUTSIDE to DMZ permit tcp any 172.16.50.10 80,443", text: "Yalnız iki port üçün icazə"},
        {cmd: "policy from DMZ to INSIDE deny ip any any log", text: "Açıq qadağa + jurnala yazmaq"},
        {cmd: "show policy", text: "Qaydaların sırası və nömrələri"},
        {cmd: "show zone security", text: "Zonalar və onların interfeysləri"},
        {cmd: "ip nat inside source list 1 interface gi0/0 overload", text: "PAT: daxili şəbəkə WAN ünvanının arxasında"},
        {cmd: "ip nat inside source static 172.16.50.10 203.0.113.10", text: "Statik NAT: serverə sabit ictimai ünvan"},
        {cmd: "show ip nat translations", text: "Aktiv NAT tərcümələri"},
        {cmd: "interface gi0/1.10 · encapsulation dot1q 10", text: "Trunk üzərində VLAN 10 üçün alt interfeys"},
        {cmd: "show logging", text: "Jurnal: «log» qaydalarının qeydləri"},
        {cmd: "write memory", text: "running-config → startup-config"},
    ],
};
