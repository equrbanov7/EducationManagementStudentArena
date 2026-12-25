// İT laboratoriyası · «İnternetə çıxış: NAT/PAT və port yönləndirmə» (səviyyə 3, şəbəkə).
// Turizm şirkətinin ofisi: provayder /29 ictimai blok verib (203.0.113.48/29, şlüz .49, şirkətə .50), RT-SERHED
// sərhəd marşrutlaşdırıcısının LAN tərəfi və DHCP hovuzu hazırdır (DNS-siz), WAN tərəfi isə boşdur.
// Tələbə WAN ünvanını, default route-u, PAT-ı qurur, hovuza provayderin DNS-ini əlavə edir, veb serverə yalnız
// 80-ci portu yönləndirir. «Xaricdən» yoxlama provayderin ikinci xəttinə qoşulmuş ev noutbukundan (NB-EV) aparılır;
// provayderin DNS-ində www.sekiseyahat.az artıq 203.0.113.50-yə göstərir.
const PUB = "203.0.113.50", ISP_GW = "203.0.113.49", RESOLVER = "198.51.100.53", SITE = "www.sekiseyahat.az", WEB_IP = "192.168.50.10";
const TITLE = "Şəki Səyahət — turlar və bron";

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const ipInt = ip => String(ip || "").split(".").reduce((n, x) => n * 256 + Number(x), 0);

function pingItem(lab, from, to) {
    const r = lab.engine.ping(from, to, {count: 1, quiet: true});
    const label = `${nameOf(lab, from)} → ${to}`;
    return {ok: r.ok, text: `ping ${label}`, detail: r.ok ? "" : `${label}: ${r.detail || "cavab yoxdur"}`, ping: {from, to}};
}
function httpItem(lab, from, url, expect) {
    const r = lab.checks.run({type: "http", from, url, expect});
    return {ok: r.ok, text: `${nameOf(lab, from)}: brauzerdə ${url}`, detail: r.ok ? "" : `${nameOf(lab, from)} → ${url}: ${r.detail}`};
}
function tcpItem(lab, from, to, port, want) {
    const r = lab.engine.tcp(from, to, port, {quiet: true});
    const label = `${nameOf(lab, from)} → ${to}:${port}`;
    return want ? {ok: r.ok, text: `${label} açıqdır`, detail: r.ok ? "" : `${label}: ${r.detail}`}
        : {ok: !r.ok, text: `${label} bağlıdır`, detail: r.ok ? `${label}: bağlantı qurulur — bu port internetə açılmamalıdır.` : ""};
}

const RT_CLI = ["enable", "configure terminal",
    "interface gi0/0", "description PROVAYDER", `ip address ${PUB} 255.255.255.248`, "ip nat outside", "no shutdown", "exit",
    "interface gi0/1", "ip nat inside", "exit",
    `ip route 0.0.0.0 0.0.0.0 ${ISP_GW}`,
    "access-list 1 permit 192.168.50.0 0.0.0.255",
    "ip nat inside source list 1 interface gi0/0 overload",
    `ip nat inside source static tcp ${WEB_IP} 80 interface gi0/0 80`,
    "ip dhcp pool LAN", `dns-server ${RESOLVER}`, "end", "write memory"];

export default {
    id: "it_internet",
    title: "İnternetə çıxış: NAT/PAT və port yönləndirmə",
    goal: "Sərhəd marşrutlaşdırıcısında provayderin ictimai ünvanını, default route-u və PAT-ı qurun, kompüterlərə DNS verin və şirkətin veb serverini port yönləndirmə ilə internetdən əlçatan edin.",
    level: 3, minutes: 40, track: "network", mode: "build", startView: "topology",
    brief: [
        "«Şəki Səyahət» MMC turistlər üçün turlar satır. Ofisə yeni internet xətti çəkilib və bu həftə şirkətin bron saytı (SRV-WEB01 serverində) internetdə açılmalıdır — turistlər sifarişi saytdan verəcək.",
        "Provayderin məktubu: «Sizə 203.0.113.48/29 ictimai bloku ayrılıb. Şlüzümüz 203.0.113.49-dur, marşrutlaşdırıcınızın xarici ünvanı 203.0.113.50 olsun. DNS serverimiz: 198.51.100.53. www.sekiseyahat.az domeni üçün A qeydi artıq 203.0.113.50-yə yönəldilib.»",
        "Ofis daxilində hər şey hazırdır: LAN 192.168.50.0/24, RT-SERHED-in Gi0/1 portu 192.168.50.1, kompüterlər ünvanı ondan DHCP ilə alır, SRV-WEB01 isə 192.168.50.10 statik ünvanındadır. Amma kompüterlərdə nə saytlar açılır, nə də sayt xaricdən görünür. RT-SERHED-in Gi0/0 portu provayderə qoşulub.",
        "Təhlükəsizlik tələbi: internetdən serverə yalnız veb (TCP 80) açılmalıdır — serverin SSH-ı yalnız ofis daxilindən işləməlidir. Yoxlama üçün direktor Rəşad bəyin evdəki noutbuku (NB-EV) eyni provayderin başqa xəttinə qoşulub.",
    ],
    inventory: [{model: "fw-200", count: 1}, {model: "sw-8", count: 1}, {model: "rt-4g", count: 1}],
    build(lab) {
        const isp = lab.add("isp", {id: "isp1", name: "Provayder", pos: {x: 0, y: -250}});
        // provayder bu müştəriyə /29 blok ayırıb: buludun müştəri portu blokun şlüzüdür (.49), WAN hovuzu da həmin bloku paylayır
        isp.ports.find(p => p.id === "Gi0/0").l3 = {ip: ISP_GW, mask: 29, dhcp: false};
        Object.assign(isp.cfg.dhcp.pools.find(p => p.name === "WAN-A"), {net: "203.0.113.48", mask: 29, gateway: ISP_GW, start: PUB, end: "203.0.113.54"});
        isp.cfg.dnsZone[SITE] = PUB;
        isp.cfg.dnsZone["sekiseyahat.az"] = PUB;
        lab.physical.removeSfp("isp1", "Gi0/1");                     // ev abunəçisinin xətti mis modulla verilir
        lab.physical.insertSfp("isp1", "Gi0/1", "sfp-t");
        lab.changed("cfg", {dev: "isp1"});

        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("rt-edge", {id: "rt1", name: "RT-SERHED", on: true, pos: {x: 0, y: -110}});
        lab.add("sw-24g", {id: "sw1", name: "SW-OFIS", on: true, pos: {x: 0, y: 20}});
        lab.add("srv-1u", {id: "srv1", name: "SRV-WEB01", pos: {x: 220, y: 150}});
        [["rt1", 14, ["psu1", "psu2"]], ["sw1", 12, ["psu1"]], ["srv1", 6, ["psu1", "psu2"]]].forEach(([id, u, psus], i) => {
            lab.physical.mount(id, "rack1", u);
            psus.forEach((psu, k) => lab.connect({dev: id, port: psu}, {dev: "pdu1", port: `out${i * 2 + k + 1}`}, "power-c13"));
        });
        lab.add("pc", {id: "pc1", name: "PC-QEBUL", on: true, pos: {x: -220, y: 150}});
        lab.add("pc", {id: "pc2", name: "PC-MENECER", on: true, pos: {x: 0, y: 150}});
        lab.add("laptop", {id: "nb1", name: "NB-EV", on: true, pos: {x: 280, y: -250}});
        lab.connect({dev: "rt1", port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6", {label: "Provayder xətti"});
        lab.connect({dev: "rt1", port: "Gi0/1"}, {dev: "sw1", port: "Gi0/24"}, "cat6");
        lab.connect({dev: "pc1", port: "eth0"}, {dev: "sw1", port: "Gi0/1"}, "cat6");
        lab.connect({dev: "pc2", port: "eth0"}, {dev: "sw1", port: "Gi0/2"}, "cat6");
        lab.connect({dev: "srv1", port: "eno1"}, {dev: "sw1", port: "Gi0/10"}, "cat6");
        lab.connect({dev: "nb1", port: "eth0"}, {dev: "isp1", port: "Gi0/1"}, "cat6", {label: "Ev xətti"});
        lab.pc.setStatic("nb1", {ip: "192.0.2.50", mask: 24, gateway: "192.0.2.1", dns: [RESOLVER]});
        lab.run("rt1", ["enable", "configure terminal",
            "interface gi0/1", "description OFIS-LAN", "ip address 192.168.50.1 255.255.255.0", "no shutdown", "exit",
            "ip dhcp excluded-address 192.168.50.1 192.168.50.20",
            "ip dhcp pool LAN", "network 192.168.50.0 255.255.255.0", "default-router 192.168.50.1", "end", "write memory"]);
        lab.server.provision("srv1", {os: "linux", hostname: "srv-web01", ip: `${WEB_IP}/24`, gateway: "192.168.50.1", dns: [RESOLVER], packages: ["nginx"]});
        lab.server.sh("srv1", ["write /var/www/html/index.html <<EOF",
            `<html><head><title>${TITLE}</title></head><body>`, `<h1>${TITLE}</h1>`,
            "<p>Şəki xan sarayı, Kiş alban məbədi, Marxal yaylağı — günlük turlar. Bron üçün formu doldurun.</p>", "</body></html>", "EOF"]);
        for (const id of ["pc1", "pc2"]) lab.engine.dhcpRenew(id);
        lab.log("Ofis LAN-ı işləyir; RT-SERHED-in provayder portu (Gi0/0) hələ sazlanmayıb.");
    },
    fns: {
        wan(lab) {
            const l3 = lab.port({dev: "rt1", port: "Gi0/0"})?.l3, st = lab.engine.portState("rt1", "Gi0/0");
            let detail = "";
            if (!l3?.ip) detail = "RT-SERHED Gi0/0: IP ünvanı yoxdur — provayderin verdiyi blokdan ünvan yazın.";
            else if (Number(l3.mask) !== 29 || ipInt(l3.ip) < ipInt("203.0.113.49") || ipInt(l3.ip) > ipInt("203.0.113.54")) detail = `RT-SERHED Gi0/0: ${l3.ip}/${l3.mask} — provayderin bloku 203.0.113.48/29 (255.255.255.248), şirkətin ünvanı ${PUB}.`;
            else if (!st.up) detail = `RT-SERHED Gi0/0: interfeys qalxmayıb (${st.oper || "down"}) — «no shutdown» yazılıbmı?`;
            const items = [{ok: !detail, text: `RT-SERHED Gi0/0: ${PUB}/29, up`, detail}];
            items.push(pingItem(lab, "rt1", ISP_GW));
            return verdict(items);
        },
        route(lab) {
            const r = lab.checks.run({type: "route", dev: "rt1", to: "198.51.100.80", via: ISP_GW});
            return verdict([{ok: r.ok, text: `RT-SERHED: default route → ${ISP_GW}`, detail: r.detail}, pingItem(lab, "rt1", "198.51.100.80")]);
        },
        pat(lab) {
            return verdict([pingItem(lab, "pc1", "198.51.100.80"), pingItem(lab, "pc2", "198.51.100.80"), pingItem(lab, "srv1", "198.51.100.80")]);
        },
        dns(lab) {
            return verdict([httpItem(lab, "pc1", "www.example.az"), httpItem(lab, "pc2", "xeber.example.az")]);
        },
        publish(lab) {
            return verdict([httpItem(lab, "nb1", SITE, "Şəki Səyahət"), httpItem(lab, "nb1", PUB, "Şəki Səyahət")]);
        },
        secure(lab) {
            const site = httpItem(lab, "nb1", PUB, "Şəki Səyahət");
            if (!site.ok) return {ok: false, detail: `Əvvəl veb saytı internetə açın (port yönləndirmə) — ${site.detail}`, items: [site]};
            return verdict([site, tcpItem(lab, "nb1", PUB, 22, false), tcpItem(lab, "pc2", WEB_IP, 22, true)]);
        },
    },
    tasks: [
        {id: "wan", text: "RT-SERHED provayderə qoşulsun: Gi0/0 portunda 203.0.113.50/29 və provayderin şlüzü (203.0.113.49) ping-ə cavab versin", check: {type: "fn", id: "wan"}, hints: [
            "Xarici (WAN) port provayderin bloku ilə eyni şəbəkədə olmalıdır. /29 — 8 ünvan, onlardan 6-sı istifadə oluna bilər.",
            "RT-SERHED-də «show ip interface brief»: Gi0/0 ünvansız və «administratively down»-dırsa, provayderə heç nə getmir. /29 maskası onluq yazılışda 255.255.255.248-dir.",
            "interface gi0/0 → ip address 203.0.113.50 255.255.255.248 → no shutdown. Sonra: ping 203.0.113.49.",
        ]},
        {id: "route", text: "RT-SERHED internetdəki istənilən ünvana yol bilsin (default route) — 198.51.100.80 ping-ə cavab versin", check: {type: "fn", id: "route"}, hints: [
            "Marşrutlaşdırıcı yalnız qoşulu şəbəkələri bilir. «Bilmədiyin hər şeyi provayderə göndər» qaydası default route-dur (0.0.0.0/0).",
            "«show ip route»: «Gateway of last resort is not set» yazılıbsa default route yoxdur. Növbəti hop provayderin şlüzüdür.",
            "ip route 0.0.0.0 0.0.0.0 203.0.113.49",
        ]},
        {id: "pat", text: "Ofis kompüterləri və server internetə çıxsın (PAT): 198.51.100.80 ping-ə cavab versin", check: {type: "fn", id: "pat"}, hints: [
            "192.168.x.x özəl ünvanlardır — internetdə marşrutlaşdırılmır, provayder belə paketləri atır. Çıxışda mənbə ünvanı şirkətin ictimai ünvanına çevrilməlidir; bir ünvanı çox kompüter port nömrələri ilə bölüşür (PAT).",
            "NAT üç hissədən ibarətdir: daxili (inside) və xarici (outside) interfeyslər, hansı ünvanların çevriləcəyini seçən ACL və tərcümə qaydası. «Paket izi» provayderdə «NAT yoxdur» deyirsə, harada qırıldığını göstərir.",
            "Gi0/1-də ip nat inside, Gi0/0-da ip nat outside; access-list 1 permit 192.168.50.0 0.0.0.255; ip nat inside source list 1 interface gi0/0 overload.",
        ]},
        {id: "dns", text: "Kompüterlərdə saytlar adla açılsın: brauzerdə www.example.az və xeber.example.az", check: {type: "fn", id: "dns"}, hints: [
            "IP ilə ping gedirsə, amma ad açılmırsa, problem DNS-dədir: kompüter adı hansı serverdən soruşacağını bilmir.",
            "Kompüterdə «ipconfig /all»: DNS server boşdur. Kompüterlər parametrləri RT-SERHED-in DHCP hovuzundan alır — «show ip dhcp pool» / «show running-config»-də LAN hovuzuna baxın.",
            "ip dhcp pool LAN → dns-server 198.51.100.53. Sonra hər kompüterdə: ipconfig /renew (köhnə icarədə DNS yoxdur).",
        ]},
        {id: "publish", text: "Bron saytı internetdən açılsın: evdəki noutbukda www.sekiseyahat.az və 203.0.113.50 ünvanı brauzerdə", check: {type: "fn", id: "publish"}, hints: [
            "Xaricdən gələn bağlantı şirkətin ictimai ünvanına gəlir — marşrutlaşdırıcı onu hansı daxili serverə verəcəyini bilməlidir. PAT yalnız içəridən başlanan bağlantıları geri qaytarır.",
            "Statik NAT qaydası xarici ünvan:port-u daxili ünvan:port-a bağlayır (port forwarding). «show ip nat translations» qaydanı və aktiv tərcümələri göstərir.",
            "ip nat inside source static tcp 192.168.50.10 80 interface gi0/0 80 (və ya «… 192.168.50.10 80 203.0.113.50 80»). Sonra NB-EV-in brauzerində www.sekiseyahat.az.",
        ]},
        {id: "secure", text: "İnternetdən serverə yalnız veb açıq olsun: SSH (22) xaricdən bağlı, ofis daxilindən isə işləsin", check: {type: "fn", id: "secure"}, hints: [
            "Bütün serveri xarici ünvana «açmaq» (1:1 statik NAT) asandır, amma onda SSH, verilənlər bazası və digər xidmətlər də internetə çıxır. Yalnız lazım olan portu yönləndirin.",
            "NB-EV-in əmr sətrindən «telnet 203.0.113.50 22» və ya «Paket izi» ilə yoxlayın: bağlantı serverə çatırsa, qayda çox genişdir. «show running-config | include nat» bütün NAT qaydalarını göstərir.",
            "1:1 qaydanı silin (no ip nat inside source static 192.168.50.10 …) və yalnız «ip nat inside source static tcp 192.168.50.10 80 interface gi0/0 80» saxlayın.",
        ]},
    ],
    solution: {
        summary: "İçəridən xaricə doğru: WAN ünvanı → default route → PAT → DNS; sonra xaricdən içəriyə: yalnız 80-ci port üçün statik NAT. Hər addımı ping, brauzer və «Paket izi» ilə yoxlayın.",
        steps: [
            {text: "RT-SERHED: WAN portu, NAT interfeysləri, default route, PAT, veb server üçün port yönləndirmə və DHCP hovuzuna DNS.", dev: "rt1", cli: RT_CLI,
                note: "«interface gi0/0» yazılışı WAN ünvanı dəyişsə də qaydaların işləməsini təmin edir (məs. ünvan provayderdən DHCP ilə gələndə)."},
            {text: "Kompüterlər köhnə icarədə DNS almayıb — HƏR kompüterdə icarəni yeniləyin və yoxlayın.", dev: "pc1", cli: ["ipconfig /renew", "ipconfig /all", "ping 198.51.100.80", "nslookup www.example.az"]},
            {text: "Evdəki noutbukdan saytı və SSH-ın bağlı olduğunu yoxlayın.", dev: "nb1", cli: [`nslookup ${SITE}`, `curl ${SITE}`, `telnet ${PUB} 22`]},
            {text: "Tərcümələrə baxın: içəridən çıxanlar (PAT) və xaricdən gələn (port yönləndirmə).", dev: "rt1", cli: ["show ip nat translations", "show ip route", "show ip interface brief"]},
        ],
        why: "Özəl (RFC 1918) ünvanlar internetdə marşrutlaşdırılmır, ona görə sərhəd marşrutlaşdırıcısı çıxan paketlərin mənbəyini öz ictimai ünvanına çevirir (PAT — bir ünvan, çox port) və cavabları geri tərcümə edir. Xaricdən başlanan bağlantı üçün belə yaddaş yoxdur — onu statik qayda (port yönləndirmə) ilə konkret daxili serverə yönəltmək lazımdır. Ən az imtiyaz prinsipi: yalnız xidmətin portunu açın, bütün serveri yox.",
    },
    solve(lab) {
        lab.run("rt1", RT_CLI);
        for (const id of ["pc1", "pc2"]) lab.run(id, ["ipconfig /renew"]);
        lab.changed("cfg");
    },
    learn: [
        "İctimai və özəl ünvanlar: 10/8, 172.16/12, 192.168/16 özəldir (RFC 1918) — internetdə marşrutlaşdırılmır.",
        "/29 blok — 8 ünvan: şəbəkə (.48), provayder şlüzü (.49), müştəriyə 5 ünvan (.50–.54), yayım (.55).",
        "PAT (NAT overload) — bütün ofis bir ictimai ünvanla çıxır; seanslar mənbə port nömrəsi ilə ayrılır.",
        "NAT inside/outside — tərcümə yalnız «inside» interfeysdən «outside» interfeysə keçən trafikə tətbiq olunur.",
        "Port yönləndirmə (statik PAT) — xarici ünvan:port → daxili server:port; xaricdən başlanan bağlantılar üçün.",
        "Default route — sərhəddə provayderə: 0.0.0.0/0 via provayder şlüzü.",
        "Ən az imtiyaz — 1:1 statik NAT bütün portları açır; yalnız lazım olan xidməti yönləndirin.",
        "DNS — kompüter ad həll etmək üçün resolverin ünvanını (DHCP option 6) bilməlidir; IP ilə ping getməsi DNS-in işləməsi demək deyil.",
    ],
    cheats: [
        {cmd: "ip address 203.0.113.50 255.255.255.248", text: "WAN portuna /29 ünvan"},
        {cmd: "ip route 0.0.0.0 0.0.0.0 203.0.113.49", text: "Provayderə default route"},
        {cmd: "ip nat inside / ip nat outside", text: "NAT tərəflərini təyin etmək (interfeys rejimində)"},
        {cmd: "access-list 1 permit 192.168.50.0 0.0.0.255", text: "Tərcümə olunacaq daxili ünvanlar"},
        {cmd: "ip nat inside source list 1 interface gi0/0 overload", text: "PAT — hamı WAN ünvanı ilə çıxır"},
        {cmd: "ip nat inside source static tcp 192.168.50.10 80 interface gi0/0 80", text: "Port yönləndirmə (80 → veb server)"},
        {cmd: "show ip nat translations", text: "Aktiv NAT tərcümələri"},
        {cmd: "show ip route", text: "Marşrut cədvəli və «gateway of last resort»"},
        {cmd: "ip dhcp pool LAN / dns-server 198.51.100.53", text: "Kompüterlərə DNS server vermək"},
        {cmd: "ipconfig /renew", text: "Kompüterdə yeni DHCP parametrlərini almaq"},
        {cmd: "nslookup www.example.az", text: "Ad həllini yoxlamaq"},
        {cmd: "telnet 203.0.113.50 22", text: "Portun xaricdən açıq olub-olmadığını yoxlamaq"},
    ],
};
