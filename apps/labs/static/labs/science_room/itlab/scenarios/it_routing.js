// İT laboratoriyası · «Statik marşrutlaşdırma: baş ofis və filiallar» (səviyyə 3, şəbəkə).
// Bakı baş ofisi + Gəncə və Lənkəran filialları. LAN-lar və baş ofisin internet çıxışı (NAT) hazırdır; filiallara
// gedən /30 icarə xətləri kabellənib, amma ünvansız və söndürülüdür. Tələbə nöqtə-nöqtə keçidləri ünvanlayır,
// statik marşrutları və default route-ları yazır. Klassik tələ: filialda marşrut var, baş ofisdə qayıdış marşrutu
// yoxdur — paket gedir, cavab qayıtmır. Yoxlamalar funksionaldır (ping/http) + marşrut cədvəlinə `route` baxışı.
const SITE_TITLE = "Abşeron Aqro — anbar uçotu";
const P2P = [
    {dev: "rthq", port: "Gi0/1", ip: "10.255.0.1"}, {dev: "rtgen", port: "Gi0/0", ip: "10.255.0.2"},
    {dev: "rthq", port: "Gi0/2", ip: "10.255.0.5"}, {dev: "rtlen", port: "Gi0/0", ip: "10.255.0.6"},
];

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };

function pingItem(lab, from, to) {
    const r = lab.engine.ping(from, to, {count: 1, quiet: true});
    const label = `${nameOf(lab, from)} → ${to}`;
    return {ok: r.ok, text: `ping ${label}`, detail: r.ok ? "" : `${label}: ${r.detail || "cavab yoxdur"}`, ping: {from, to}};
}
function routeItem(lab, dev, to, via) {
    const r = lab.checks.run({type: "route", dev, to, via});
    return {ok: r.ok, text: `${nameOf(lab, dev)}: ${to} üçün marşrut → ${via}`, detail: r.detail};
}
function httpItem(lab, from, url, expect) {
    const r = lab.checks.run({type: "http", from, url, expect});
    return {ok: r.ok, text: `${nameOf(lab, from)}: brauzerdə ${url}`, detail: r.ok ? "" : `${nameOf(lab, from)} → ${url}: ${r.detail}`};
}

const HQ_CLI = ["enable", "configure terminal",
    "interface gi0/1", "description ICARE-GENCE", "ip address 10.255.0.1 255.255.255.252", "no shutdown", "exit",
    "interface gi0/2", "description ICARE-LENKERAN", "ip address 10.255.0.5 255.255.255.252", "no shutdown", "exit",
    "ip route 10.20.0.0 255.255.255.0 10.255.0.2",
    "ip route 10.30.0.0 255.255.255.0 10.255.0.6",
    "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "end", "write memory"];
const GEN_CLI = ["enable", "configure terminal",
    "interface gi0/0", "description ICARE-BAKI", "ip address 10.255.0.2 255.255.255.252", "no shutdown", "exit",
    "ip route 0.0.0.0 0.0.0.0 10.255.0.1", "end", "write memory"];
const LEN_CLI = ["enable", "configure terminal",
    "interface gi0/0", "description ICARE-BAKI", "ip address 10.255.0.6 255.255.255.252", "no shutdown", "exit",
    "ip route 0.0.0.0 0.0.0.0 10.255.0.5", "end", "write memory"];

export default {
    id: "it_routing",
    title: "Statik marşrutlaşdırma: baş ofis və filiallar",
    goal: "Baş ofisi iki filialla /30 nöqtə-nöqtə xətlərlə birləşdirin, statik və default marşrutları yazın ki, hamı anbar serverinə və internetə çatsın.",
    level: 3, minutes: 35, track: "network", mode: "build", startView: "topology",
    brief: [
        "«Abşeron Aqro» MMC-nin baş ofisi Bakıdadır, Gəncə və Lənkəranda isə taxıl anbarı olan filialları var. Filiallar hər səhər baş ofisdəki SRV-BAKI serverində anbar uçotunu açmalıdır, amma indi heç bir filial Bakını görmür.",
        "Provayder iki icarə xətti çəkib: hər filialın marşrutlaşdırıcısı baş ofisin RT-BAKI marşrutlaşdırıcısına birbaşa qoşulub (RT-BAKI Gi0/1 → Gəncə, Gi0/2 → Lənkəran; filiallarda Gi0/0). Xətlərin portları hələ ünvansız və söndürülüdür. Dinamik marşrutlaşdırma bu cihazlarda lisenziyalı deyil — yalnız statik marşrutlar.",
        "Ünvan planı: Bakı LAN 10.10.0.0/24 (server 10.10.0.10), Gəncə LAN 10.20.0.0/24, Lənkəran LAN 10.30.0.0/24 — hər LAN-ın şlüzü .1-dir və artıq qurulub. İcarə xətləri: Bakı–Gəncə 10.255.0.0/30 (Bakı .1, Gəncə .2), Bakı–Lənkəran 10.255.0.4/30 (Bakı .5, Lənkəran .6).",
        "İnternet yalnız baş ofisdə var: RT-BAKI Gi0/3 provayderə 203.0.113.10/24 ünvanı ilə qoşulub (provayderin şlüzü 203.0.113.1), NAT bütün 10.x şəbəkələri üçün əvvəlki admin tərəfindən qurulub. Filiallar internetə Bakı üzərindən çıxmalıdır.",
    ],
    inventory: [{model: "rt-4g", count: 1}, {model: "rt-edge", count: 1}, {model: "sw-8", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Bakı rəfi", units: 24});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("isp", {id: "isp1", name: "İnternet", pos: {x: 0, y: -260}});
        lab.add("rt-4g", {id: "rthq", name: "RT-BAKI", on: true, pos: {x: 0, y: -120}});
        lab.add("sw-24g", {id: "swhq", name: "SW-BAKI", on: true, pos: {x: 0, y: 10}});
        lab.add("srv-1u", {id: "srvhq", name: "SRV-BAKI", pos: {x: -80, y: 140}});
        lab.add("pc", {id: "pchq", name: "PC-BAKI", on: true, pos: {x: 80, y: 140}});
        [["rthq", 12, ["psu1"]], ["swhq", 10, ["psu1"]], ["srvhq", 4, ["psu1", "psu2"]]].forEach(([id, u, psus], i) => {
            lab.physical.mount(id, "rack1", u);
            psus.forEach((psu, k) => lab.connect({dev: id, port: psu}, {dev: "pdu1", port: `out${i * 2 + k + 1}`}, "power-c13"));
        });
        for (const [side, id, city, x] of [["gen", "GENCE", "Gəncə", -330], ["len", "LENKERAN", "Lənkəran", 330]]) {
            lab.add("rt-4g", {id: `rt${side}`, name: `RT-${id}`, on: true, pos: {x, y: -40}});
            lab.add("sw-8", {id: `sw${side}`, name: `SW-${id}`, on: true, pos: {x, y: 80}});
            lab.add("pc", {id: `pc${side}`, name: `PC-${id}`, on: true, pos: {x, y: 190}});
            lab.connect({dev: `rt${side}`, port: "Gi0/1"}, {dev: `sw${side}`, port: "Gi0/8"}, "cat6");
            lab.connect({dev: `pc${side}`, port: "eth0"}, {dev: `sw${side}`, port: "Gi0/1"}, "cat6");
            lab.log(`${city} filialı: LAN hazırdır, icarə xətti RT-${id} Gi0/0 portuna gəlir.`);
        }
        lab.connect({dev: "rthq", port: "Gi0/0"}, {dev: "swhq", port: "Gi0/24"}, "cat6");
        lab.connect({dev: "srvhq", port: "eno1"}, {dev: "swhq", port: "Gi0/1"}, "cat6");
        lab.connect({dev: "pchq", port: "eth0"}, {dev: "swhq", port: "Gi0/2"}, "cat6");
        lab.connect({dev: "rthq", port: "Gi0/1"}, {dev: "rtgen", port: "Gi0/0"}, "cat6", {label: "İcarə xətti Bakı–Gəncə"});
        lab.connect({dev: "rthq", port: "Gi0/2"}, {dev: "rtlen", port: "Gi0/0"}, "cat6", {label: "İcarə xətti Bakı–Lənkəran"});
        lab.connect({dev: "rthq", port: "Gi0/3"}, {dev: "isp1", port: "Gi0/0"}, "cat6");
        lab.run("rthq", ["enable", "configure terminal",
            "interface gi0/0", "ip address 10.10.0.1 255.255.255.0", "ip nat inside", "no shutdown", "exit",
            "interface gi0/1", "ip nat inside", "exit", "interface gi0/2", "ip nat inside", "exit",
            "interface gi0/3", "ip address 203.0.113.10 255.255.255.0", "ip nat outside", "no shutdown", "exit",
            "access-list 1 permit 10.0.0.0 0.255.255.255", "ip nat inside source list 1 interface gi0/3 overload", "end", "write memory"]);
        lab.run("rtgen", ["enable", "configure terminal", "interface gi0/1", "ip address 10.20.0.1 255.255.255.0", "no shutdown", "end", "write memory"]);
        lab.run("rtlen", ["enable", "configure terminal", "interface gi0/1", "ip address 10.30.0.1 255.255.255.0", "no shutdown", "end", "write memory"]);
        const dns = ["198.51.100.53"];
        lab.pc.setStatic("pchq", {ip: "10.10.0.11", mask: 24, gateway: "10.10.0.1", dns});
        lab.pc.setStatic("pcgen", {ip: "10.20.0.11", mask: 24, gateway: "10.20.0.1", dns});
        lab.pc.setStatic("pclen", {ip: "10.30.0.11", mask: 24, gateway: "10.30.0.1", dns});
        lab.server.provision("srvhq", {os: "linux", hostname: "srv-baki", ip: "10.10.0.10/24", gateway: "10.10.0.1", dns, packages: ["nginx"]});
        lab.server.sh("srvhq", ["write /var/www/html/index.html <<EOF",
            `<html><head><title>${SITE_TITLE}</title></head><body>`, `<h1>${SITE_TITLE}</h1>`, "<p>Bugünkü qalıq: buğda 412 t, arpa 168 t.</p>", "</body></html>", "EOF"]);
        lab.log("Baş ofis LAN-ı və internet çıxışı işləyir; icarə xətləri hələ ünvansızdır.");
    },
    fns: {
        links(lab) {
            const items = P2P.map(({dev, port, ip}) => {
                const l3 = lab.port({dev, port})?.l3;
                const st = lab.engine.portState(dev, port);
                let detail = "";
                if (!l3?.ip) detail = `${nameOf(lab, dev)} ${port}: IP ünvanı yoxdur (olmalıdır: ${ip}/30).`;
                else if (l3.ip !== ip || Number(l3.mask) !== 30) detail = `${nameOf(lab, dev)} ${port}: ${l3.ip}/${l3.mask} — planda ${ip}/30 (255.255.255.252).`;
                else if (!st.up) detail = `${nameOf(lab, dev)} ${port}: interfeys qalxmayıb (${st.oper || "down"}) — «no shutdown» yazılıbmı?`;
                return {ok: !detail, text: `${nameOf(lab, dev)} ${port}: ${ip}/30, up`, detail};
            });
            items.push(pingItem(lab, "rthq", "10.255.0.2"), pingItem(lab, "rthq", "10.255.0.6"));
            return verdict(items);
        },
        gence(lab) {
            return verdict([pingItem(lab, "pcgen", "10.10.0.10"), pingItem(lab, "srvhq", "10.20.0.11"), httpItem(lab, "pcgen", "10.10.0.10", "anbar"),
                routeItem(lab, "rtgen", "10.10.0.10", "10.255.0.1"), routeItem(lab, "rthq", "10.20.0.11", "10.255.0.2")]);
        },
        lenkeran(lab) {
            return verdict([pingItem(lab, "pclen", "10.10.0.10"), pingItem(lab, "srvhq", "10.30.0.11"), httpItem(lab, "pclen", "10.10.0.10", "anbar"),
                routeItem(lab, "rtlen", "10.10.0.10", "10.255.0.5"), routeItem(lab, "rthq", "10.30.0.11", "10.255.0.6")]);
        },
        branches(lab) {
            return verdict([pingItem(lab, "pcgen", "10.30.0.11"), pingItem(lab, "pclen", "10.20.0.11")]);
        },
        hqnet(lab) {
            return verdict([routeItem(lab, "rthq", "198.51.100.80", "203.0.113.1"), httpItem(lab, "pchq", "www.example.az"), pingItem(lab, "srvhq", "8.8.8.8")]);
        },
        branchnet(lab) {
            return verdict([routeItem(lab, "rtgen", "198.51.100.80", "10.255.0.1"), routeItem(lab, "rtlen", "198.51.100.80", "10.255.0.5"),
                httpItem(lab, "pcgen", "www.example.az"), httpItem(lab, "pclen", "www.example.az")]);
        },
    },
    tasks: [
        {id: "links", text: "İcarə xətlərini /30 ünvanlarla qaldırın: RT-BAKI hər iki filial marşrutlaşdırıcısını ping etsin", check: {type: "fn", id: "links"}, hints: [
            "Nöqtə-nöqtə xəttdə cəmi iki cihaz var — /30 maska (255.255.255.252) düz iki istifadə oluna bilən ünvan verir. Marşrutlaşdırıcı portları susmaya görə söndürülüdür.",
            "Hər marşrutlaşdırıcıda «show ip interface brief»: icarə portu «administratively down» və ya ünvansızdırsa, xətt işləmir. Plana baxın: Bakı–Gəncə 10.255.0.0/30, Bakı–Lənkəran 10.255.0.4/30.",
            "RT-BAKI: interface gi0/1 → ip address 10.255.0.1 255.255.255.252 → no shutdown; gi0/2 → 10.255.0.5. RT-GENCE gi0/0 → 10.255.0.2, RT-LENKERAN gi0/0 → 10.255.0.6 (eyni maska, no shutdown).",
        ]},
        {id: "gence", text: "Gəncə filialı baş ofisin serverinə (10.10.0.10) çatsın və anbar uçotu səhifəsini açsın — iki istiqamətdə", check: {type: "fn", id: "gence"}, hints: [
            "Marşrutlaşdırıcı yalnız birbaşa qoşulu şəbəkələri bilir. Uzaq şəbəkə üçün marşrut lazımdır — və cavab paketi üçün əks istiqamətdə də marşrut olmalıdır.",
            "«show ip route» hər iki marşrutlaşdırıcıda: RT-GENCE 10.10.0.0/24-ü, RT-BAKI isə 10.20.0.0/24-ü tanıyırmı? PC-GENCE-dən «tracert 10.10.0.10» paketin harada dayandığını göstərir; «Paket izi» cavabın (reply) hansı cihazda itdiyini göstərir.",
            "RT-GENCE: ip route 10.10.0.0 255.255.255.0 10.255.0.1 (və ya hər şey üçün ip route 0.0.0.0 0.0.0.0 10.255.0.1). RT-BAKI-də qayıdış: ip route 10.20.0.0 255.255.255.0 10.255.0.2.",
        ]},
        {id: "lenkeran", text: "Lənkəran filialı da serverə çatsın və anbar uçotunu açsın — iki istiqamətdə", check: {type: "fn", id: "lenkeran"}, hints: [
            "Gəncə üçün etdiyinizin eynisi, amma başqa şəbəkə və başqa növbəti hop (next hop). Qayıdış marşrutunu unutmayın.",
            "RT-LENKERAN-ın növbəti hopu RT-BAKI-nin Gi0/2 ünvanıdır (10.255.0.5); RT-BAKI üçün Lənkəran LAN-ının növbəti hopu 10.255.0.6.",
            "RT-LENKERAN: ip route 10.10.0.0 255.255.255.0 10.255.0.5 (və ya default route 10.255.0.5). RT-BAKI: ip route 10.30.0.0 255.255.255.0 10.255.0.6.",
        ]},
        {id: "branches", text: "Filiallar bir-birini görsün: PC-GENCE ilə PC-LENKERAN arasında ping (Bakı üzərindən)", check: {type: "fn", id: "branches"}, hints: [
            "Filiallar arasında birbaşa xətt yoxdur — trafik Bakıdan keçir. Hər filial marşrutlaşdırıcısı digər filialın şəbəkəsinə gedən yolu bilməlidir.",
            "RT-GENCE-də «show ip route»: 10.30.0.0/24-ü əhatə edən marşrut (və ya S* default) varmı? Yalnız 10.10.0.0/24 yazmısınızsa, Lənkəran şəbəkəsi naməlumdur. «tracert 10.30.0.11» yolu göstərir.",
            "Ya hər filialda digər filialın LAN-ı üçün marşrut (ip route 10.30.0.0 255.255.255.0 10.255.0.1), ya da sadəcə default route: ip route 0.0.0.0 0.0.0.0 10.255.0.1 (Lənkəranda 10.255.0.5).",
        ]},
        {id: "hqnet", text: "Baş ofis internetə çıxsın: PC-BAKI brauzerdə www.example.az açsın", check: {type: "fn", id: "hqnet"}, hints: [
            "İnternetdəki milyonlarla şəbəkəni tək-tək yazmaq olmaz — «tanımadığın hər şeyi provayderə göndər» deyən default route (0.0.0.0/0) lazımdır.",
            "RT-BAKI-də «show ip route»: «Gateway of last resort is not set» yazılıbsa, default route yoxdur. NAT artıq qurulub («show running-config»-də «ip nat inside source» sətrinə baxın).",
            "RT-BAKI: ip route 0.0.0.0 0.0.0.0 203.0.113.1. Sonra PC-BAKI-dən: ping 198.51.100.80 və brauzerdə www.example.az.",
        ]},
        {id: "branchnet", text: "Filiallar da internetə Bakı üzərindən çıxsın: PC-GENCE və PC-LENKERAN www.example.az açsın", check: {type: "fn", id: "branchnet"}, hints: [
            "Filial marşrutlaşdırıcısı internet ünvanlarını tanımır — onun «son çarəsi» provayder deyil, Bakıdır.",
            "RT-GENCE-də «show ip route»: «Gateway of last resort» yoxdursa, internet ünvanına gedən paket elə filialda atılır. PC-GENCE-dən «tracert 198.51.100.80» yolun Bakıdan keçdiyini göstərməlidir.",
            "RT-GENCE: ip route 0.0.0.0 0.0.0.0 10.255.0.1; RT-LENKERAN: ip route 0.0.0.0 0.0.0.0 10.255.0.5. RT-BAKI-nin NAT siyahısı (access-list 1) bütün 10.x şəbəkələri əhatə edir.",
        ]},
    ],
    solution: {
        summary: "Əvvəl xətləri (ünvan + no shutdown), sonra marşrutları iki istiqamətdə yazın: filialdan Bakıya və Bakıdan filiala. İnternet üçün Bakıda provayderə, filiallarda Bakıya default route.",
        steps: [
            {text: "RT-BAKI: icarə portlarını ünvanlayın və qaldırın; filial LAN-larına qayıdış marşrutlarını və provayderə default route-u yazın.", dev: "rthq", cli: HQ_CLI},
            {text: "RT-GENCE: icarə portu 10.255.0.2/30; Bakıdan başqa çıxışı olmadığı üçün bir default route kifayətdir (həm Bakı, həm Lənkəran, həm internet).", dev: "rtgen", cli: GEN_CLI},
            {text: "RT-LENKERAN: icarə portu 10.255.0.6/30 və Bakıya default route.", dev: "rtlen", cli: LEN_CLI},
            {text: "Yoxlama: marşrut cədvəllərinə baxın.", dev: "rthq", cli: ["show ip route", "show ip interface brief", "show ip nat translations"],
                note: "«S» — statik, «S*» — default (gateway of last resort), «C» — birbaşa qoşulu şəbəkə."},
            {text: "PC-GENCE-dən yolu izləyin: Gəncə → Bakı → server; sonra filiallar arası və internet.", dev: "pcgen", cli: ["tracert 10.10.0.10", "ping 10.30.0.11", "tracert 198.51.100.80"]},
        ],
        why: "Hər marşrutlaşdırıcı qərarı yalnız öz marşrut cədvəlinə görə verir: paketi göndərən tərəfdə marşrut olması kifayət deyil, cavabı qaytaran tərəfdə də geri yol olmalıdır. Tək çıxışı olan şəbəkədə (stub — filial) ayrı-ayrı marşrutlar əvəzinə bir default route yazmaq sadə və səhvsizdir; mərkəz isə hər filial LAN-ını konkret bilməlidir. /30 maska nöqtə-nöqtə xəttə iki ünvan verir və ünvan fəzasını israf etmir.",
    },
    solve(lab) {
        lab.run("rthq", HQ_CLI);
        lab.run("rtgen", GEN_CLI);
        lab.run("rtlen", LEN_CLI);
        lab.changed("cfg");
    },
    learn: [
        "Marşrut cədvəli — «C» birbaşa qoşulu, «S» statik, «S*» default route; paket ən uzun uyğun prefiksə (longest match) görə yönləndirilir.",
        "Statik marşrut: ip route <şəbəkə> <maska> <növbəti hop> — növbəti hop birbaşa qoşulu şəbəkədə olmalıdır.",
        "Qayıdış marşrutu — ping üçün iki yol lazımdır: sorğu gedir, cavab geri qayıtmalıdır. Ən çox rast gəlinən səhv: bir tərəfdə marşrutu unutmaq.",
        "Default route (0.0.0.0/0) — «tanımadığın hər şey bura»: stub filialda mərkəzə, sərhəddə provayderə.",
        "/30 (255.255.255.252) — 4 ünvan: şəbəkə, iki cihaz, yayım; nöqtə-nöqtə xətlər üçün klassik seçim.",
        "Traceroute — TTL-i 1-dən artıraraq yoldakı hər marşrutlaşdırıcını göstərir; paketin harada itdiyini tapmağın ən sürətli yolu.",
        "NAT yalnız sərhəddə olur: filialların özəl 10.x ünvanları Bakıda provayderin verdiyi ünvana çevrilir.",
    ],
    cheats: [
        {cmd: "show ip route", text: "Marşrut cədvəli (C, S, S*)"},
                {cmd: "show ip interface brief", text: "Portların ünvanı və vəziyyəti (up/down)"},
        {cmd: "ip address 10.255.0.1 255.255.255.252", text: "/30 ünvan vermək"},
        {cmd: "no shutdown", text: "Marşrutlaşdırıcı portunu qaldırmaq"},
        {cmd: "ip route 10.20.0.0 255.255.255.0 10.255.0.2", text: "Statik marşrut"},
        {cmd: "ip route 0.0.0.0 0.0.0.0 10.255.0.1", text: "Default route"},
        {cmd: "no ip route …", text: "Səhv marşrutu silmək"},
        {cmd: "tracert 10.10.0.10", text: "Kompüterdən yolu izləmək"},
        {cmd: "traceroute 10.20.0.11", text: "Marşrutlaşdırıcıdan yolu izləmək"},
        {cmd: "show ip nat translations", text: "NAT cədvəli (Bakıda)"},
        {cmd: "write memory", text: "Konfiqurasiyanı yadda saxlamaq"},
    ],
};
