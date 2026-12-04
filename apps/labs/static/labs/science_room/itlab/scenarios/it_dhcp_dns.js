// İT laboratoriyası · «DHCP və DNS xidmətləri» (səviyyə 2, şəbəkə).
// L3 nüvə kommutatoru VLAN-ları marşrutlaşdırır, sərhəd marşrutlaşdırıcısı ona /30 ilə qoşulub; SRV-INTRA serverində
// nginx (daxili portal) işləyir, bind9 quraşdırılıb, amma zona yoxdur. Kompüterlər DHCP gözləyir — heç kim ünvan
// vermir. Tələbə marşrutlaşdırıcıda hər VLAN üçün hovuz yaradır (statik ünvanları istisna edir), nüvədə DHCP relay
// qurur, serverdə DNS zonası yazır və brauzerdə intranet.kurlogistika.az açılır. DHCP-ni başqa cihazda (məs. nüvənin
// özündə və ya serverdə) qurmaq da düzgün sayılır — yoxlamalar hovuzu hansı cihazda olursa olsun tapır.
const DOMAIN = "kurlogistika.az", WEB = `intranet.${DOMAIN}`, SRV_IP = "192.168.30.10", PRN_IP = "192.168.10.20";
const NETS = {10: {name: "OFIS", net: "192.168.10.0", gw: "192.168.10.1"}, 20: {name: "ANBAR", net: "192.168.20.0", gw: "192.168.20.1"}};
const PCS = {ofis1: {name: "OFIS-PC1", vlan: 10, port: "Gi0/1"}, ofis2: {name: "OFIS-PC2", vlan: 10, port: "Gi0/2"},
    anbar1: {name: "ANBAR-PC1", vlan: 20, port: "Gi0/9"}, anbar2: {name: "ANBAR-PC2", vlan: 20, port: "Gi0/10"}};
const RESERVED = 20;          // hər VLAN-da .1–.20 statik cihazlar üçün saxlanılır

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const ipInt = ip => String(ip || "").split(".").reduce((n, x) => n * 256 + Number(x), 0);
const sameNet24 = (ip, net) => String(ip || "").split(".").slice(0, 3).join(".") === net.split(".").slice(0, 3).join(".");

function pingItem(lab, from, to) {
    const r = lab.engine.ping(from, to, {count: 1, quiet: true});
    const label = `${nameOf(lab, from)} → ${to}`;
    return {ok: r.ok, text: `ping ${label}`, detail: r.ok ? "" : `${label}: ${r.detail || "cavab yoxdur"}`, ping: {from, to}};
}

/** Şəbəkəni əhatə edən işlək DHCP hovuzu (provayder buludundan başqa istənilən cihazda). → {dev, pool} | null */
function poolFor(lab, net) {
    for (const dev of Object.values(lab.world.devices)) {
        const dhcp = dev.cfg?.dhcp;
        if (dev.kind === "isp" || !dhcp || dhcp.enabled === false) continue;
        const pool = (dhcp.pools || []).find(p => p.net === net && Number(p.mask) === 24);
        if (pool) return {dev, pool};
    }
    return null;
}

/** Hovuz bu ünvanı verə bilərmi (start–end aralığında və istisna siyahısında deyil). */
function leasable(pool, ip) {
    const n = ipInt(ip);
    if (pool.start && n < ipInt(pool.start)) return false;
    if (pool.end && n > ipInt(pool.end)) return false;
    for (const item of pool.excluded || []) {
        const [a, b] = Array.isArray(item) ? item : item && typeof item === "object" ? [item.from, item.to ?? item.from] : String(item).split("-").map(x => x.trim());
        if (n >= ipInt(a) && n <= ipInt(b || a)) return false;
    }
    return true;
}

const ROUTER_CLI = ["enable", "configure terminal",
    "ip dhcp excluded-address 192.168.10.1 192.168.10.20",
    "ip dhcp excluded-address 192.168.20.1 192.168.20.20",
    "ip dhcp pool OFIS", "network 192.168.10.0 255.255.255.0", "default-router 192.168.10.1", `dns-server ${SRV_IP}`, `domain-name ${DOMAIN}`, "exit",
    "ip dhcp pool ANBAR", "network 192.168.20.0 255.255.255.0", "default-router 192.168.20.1", `dns-server ${SRV_IP}`, `domain-name ${DOMAIN}`, "end", "write memory"];
const CORE_CLI = ["enable", "configure terminal",
    "interface vlan 10", "ip helper-address 10.0.0.1", "exit",
    "interface vlan 20", "ip helper-address 10.0.0.1", "end", "write memory"];
const ZONE_FILE = [`$TTL 604800`, `@ IN SOA srv-intra.${DOMAIN}. admin.${DOMAIN}. ( 2 604800 86400 2419200 604800 )`, `@ IN NS srv-intra.${DOMAIN}.`,
    `srv-intra IN A ${SRV_IP}`, `intranet IN A ${SRV_IP}`];
const SRV_CLI = [
    "cat >> /etc/bind/named.conf.local <<EOF", `zone "${DOMAIN}" {`, "    type master;", `    file "/etc/bind/db.${DOMAIN}";`, "};", "EOF",
    `cat > /etc/bind/db.${DOMAIN} <<EOF`, ...ZONE_FILE, "EOF",
    "named-checkconf", `named-checkzone ${DOMAIN} /etc/bind/db.${DOMAIN}`, "systemctl restart named"];

export default {
    id: "it_dhcp_dns",
    title: "DHCP və DNS xidmətləri",
    goal: "Marşrutlaşdırıcıda hər VLAN üçün DHCP hovuzu yaradın, statik ünvanları qoruyun, DHCP relay qurun və serverdə DNS qeydi yazın ki, kompüterlər daxili portalı adla açsın.",
    level: 2, minutes: 40, track: "network", mode: "build", startView: "topology",
    brief: [
        "«Kür Logistika» (Mingəçevir) ofisində kompüterlər yenidən quraşdırılıb və hamısı ünvanı avtomatik (DHCP) almağa qurulub. Səhər ofis meneceri Aynur xanım zəng edib: «Heç bir kompüterdə şəbəkə yoxdur, anbarda da eyni vəziyyətdir». Əvvəlki DHCP serveri köhnə kompüterdə idi və o kompüter artıq yoxdur.",
        "Şəbəkə belədir: CORE-KUR nüvə kommutatoru VLAN-ları marşrutlaşdırır — VLAN 10 OFIS (192.168.10.0/24), VLAN 20 ANBAR (192.168.20.0/24), VLAN 30 SERVER (192.168.30.0/24); şlüzlər .1-dir. RT-KUR marşrutlaşdırıcısı nüvəyə 10.0.0.0/30 keçidi ilə qoşulub (RT-KUR 10.0.0.1, CORE-KUR 10.0.0.2) və bütün 192.168.x şəbəkələrinə gedən yolu bilir.",
        "Rəhbərliyin qərarı: DHCP bundan sonra RT-KUR-da işləsin. Hər VLAN-da ilk 20 ünvan (.1–.20) şlüz, printer və gələcək statik cihazlar üçün saxlanılır — ofis printeri PRN-OFIS 192.168.10.20 statik ünvandadır və dəyişməməlidir.",
        `SRV-INTRA (${SRV_IP}) serverində daxili portal (nginx) işləyir, BIND DNS serveri də quraşdırılıb, amma zona yazılmayıb. İşçilər portalı ünvanla yox, adla açmalıdır: ${WEB}. Serverə giriş: istifadəçi admin, parol Kur2026parol.`,
    ],
    inventory: [{model: "srv-1u", count: 1}, {model: "sw-8", count: 1}, {model: "pc", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("rt-4g", {id: "rt1", name: "RT-KUR", on: true, pos: {x: 0, y: -200}});
        lab.add("sw-l3-24x", {id: "core", name: "CORE-KUR", on: true, pos: {x: 0, y: -60}});
        lab.add("srv-1u", {id: "srv1", name: "SRV-INTRA", pos: {x: 300, y: -60}});
        [["rt1", 14, ["psu1"]], ["core", 12, ["psu1", "psu2"]], ["srv1", 6, ["psu1", "psu2"]]].forEach(([id, u, psus], i) => {
            lab.physical.mount(id, "rack1", u);
            psus.forEach((psu, k) => lab.connect({dev: id, port: psu}, {dev: "pdu1", port: `out${i * 2 + k + 1}`}, "power-c13"));
        });
        Object.entries(PCS).forEach(([id, p], i) => {
            lab.add("pc", {id, name: p.name, on: true, pos: {x: -330 + i * 150 + (p.vlan === 20 ? 60 : 0), y: 110}});
            lab.connect({dev: id, port: "eth0"}, {dev: "core", port: p.port}, "cat6");
        });
        lab.add("printer", {id: "prn1", name: "PRN-OFIS", on: true, pos: {x: -330, y: 220}});
        lab.connect({dev: "prn1", port: "eth0"}, {dev: "core", port: "Gi0/3"}, "cat6");
        lab.connect({dev: "srv1", port: "eno1"}, {dev: "core", port: "Gi0/17"}, "cat6");
        lab.connect({dev: "rt1", port: "Gi0/0"}, {dev: "core", port: "Gi0/24"}, "cat6");
        lab.run("rt1", ["enable", "configure terminal",
            "interface gi0/0", "description CORE-KUR", "ip address 10.0.0.1 255.255.255.252", "no shutdown", "exit",
            "ip route 192.168.0.0 255.255.0.0 10.0.0.2", "end", "write memory"]);
        lab.run("core", ["enable", "configure terminal", "ip routing",
            "vlan 10", "name OFIS", "vlan 20", "name ANBAR", "vlan 30", "name SERVER", "exit",
            "interface range gi0/1 - 3", "switchport mode access", "switchport access vlan 10", "exit",
            "interface range gi0/9 - 10", "switchport mode access", "switchport access vlan 20", "exit",
            "interface gi0/17", "switchport mode access", "switchport access vlan 30", "exit",
            "interface vlan 10", "ip address 192.168.10.1 255.255.255.0", "no shutdown", "exit",
            "interface vlan 20", "ip address 192.168.20.1 255.255.255.0", "no shutdown", "exit",
            "interface vlan 30", "ip address 192.168.30.1 255.255.255.0", "no shutdown", "exit",
            "interface gi0/24", "no switchport", "ip address 10.0.0.2 255.255.255.252", "no shutdown", "exit",
            "ip route 0.0.0.0 0.0.0.0 10.0.0.1", "end", "write memory"]);
        lab.pc.setStatic("prn1", {ip: PRN_IP, mask: 24, gateway: "192.168.10.1"});
        lab.server.provision("srv1", {os: "linux", hostname: "srv-intra", pass: "Kur2026parol", ip: `${SRV_IP}/24`, gateway: "192.168.30.1", dns: ["127.0.0.1"], packages: ["nginx", "bind9"]});
        lab.server.sh("srv1", ["write /var/www/html/index.html <<EOF",
            "<html><head><title>Kür Logistika — daxili portal</title></head><body>", "<h1>Kür Logistika — daxili portal</h1>",
            "<p>Bugünkü reyslər: Mingəçevir → Bakı 08:30, Mingəçevir → Gəncə 11:00.</p>", "</body></html>", "EOF"]);
        lab.log("Kompüterlər DHCP sorğusu göndərir, amma cavab verən yoxdur.", {level: "warn"});
    },
    fns: {
        pools(lab) {
            const items = [];
            for (const [vlan, n] of Object.entries(NETS)) {
                const hit = poolFor(lab, n.net);
                if (!hit) { items.push({ok: false, text: `VLAN ${vlan} (${n.net}/24) üçün hovuz`, detail: `${n.net}/24 şəbəkəsi üçün DHCP hovuzu yoxdur (VLAN ${vlan} ${n.name}).`}); continue; }
                const {dev, pool} = hit, where = `${dev.name} «${pool.name}»`;
                let detail = "";
                if (pool.gateway !== n.gw) detail = `${where}: şlüz (default-router) ${pool.gateway || "yazılmayıb"} — olmalıdır ${n.gw}.`;
                else if (!(pool.dns || []).includes(SRV_IP)) detail = `${where}: DNS server ${(pool.dns || []).join(", ") || "yazılmayıb"} — kompüterlərə ${SRV_IP} verilməlidir.`;
                items.push({ok: !detail, text: `${where}: ${n.net}/24, şlüz ${n.gw}, DNS ${SRV_IP}`, detail});
            }
            return verdict(items);
        },
        exclude(lab) {
            const items = [];
            for (const [vlan, n] of Object.entries(NETS)) {
                const hit = poolFor(lab, n.net);
                if (!hit) { items.push({ok: false, text: `VLAN ${vlan}: hovuz`, detail: `Əvvəl ${n.net}/24 üçün hovuz yaradın.`}); continue; }
                const base = n.net.replace(/\.0$/, ".");
                const open = [];
                for (let i = 1; i <= RESERVED; i++) if (leasable(hit.pool, base + i)) open.push(base + i);
                items.push({ok: !open.length, text: `${hit.dev.name} «${hit.pool.name}»: ${base}1–${base}${RESERVED} verilmir`,
                    detail: open.length ? `«${hit.pool.name}» hovuzu ehtiyat ünvanları da paylaya bilər (${open.length} ədəd, məs. ${open.includes(PRN_IP) ? PRN_IP : open[0]}) — ${base}1–${base}${RESERVED} istisna edilməlidir.` : ""});
            }
            return verdict(items);
        },
        leases(lab) {
            const items = Object.entries(PCS).map(([id, p]) => {
                const n = NETS[p.vlan], l3 = lab.port({dev: id, port: "eth0"})?.l3, has = lab.checks.run({type: "dhcp", dev: id, port: "eth0"});
                let detail = "";
                if (!has.ok) detail = `${p.name}: DHCP ilə ünvan alınmayıb${l3?.ip ? ` (indi ${l3.ip})` : ""} — DISCOVER yayımı VLAN ${p.vlan}-dan kənara çıxmır, kimsə onu serverə ötürməlidir.`;
                else if (!sameNet24(l3.ip, n.net)) detail = `${p.name}: ${l3.ip} aldı — bu VLAN ${p.vlan} (${n.net}/24) şəbəkəsi deyil.`;
                else if (lab.dev(id).cfg.gateway !== n.gw) detail = `${p.name}: şlüz ${lab.dev(id).cfg.gateway || "yoxdur"} — ${n.gw} olmalıdır.`;
                return {ok: !detail, text: `${p.name}: DHCP ünvanı ${n.net.replace(/0$/, "x")}`, detail};
            });
            return verdict(items);
        },
        printer(lab) {
            const items = [];
            const prn = lab.port({dev: "prn1", port: "eth0"})?.l3;
            items.push({ok: prn?.ip === PRN_IP, text: `PRN-OFIS ${PRN_IP} ünvanında qalır`, detail: prn?.ip === PRN_IP ? "" : `PRN-OFIS-in ünvanı dəyişib (${prn?.ip || "yoxdur"}) — o, ${PRN_IP} statik ünvanında qalmalıdır.`});
            for (const id of Object.keys(PCS)) {
                const ip = lab.port({dev: id, port: "eth0"})?.l3?.ip;
                if (ip === PRN_IP) items.push({ok: false, text: `${PCS[id].name}: ünvan toqquşması`, detail: `${PCS[id].name} printerin ünvanını (${PRN_IP}) alıb — IP toqquşması!`});
            }
            for (const id of Object.keys(PCS)) items.push(pingItem(lab, id, PRN_IP));
            return verdict(items);
        },
        dns(lab) {
            return verdict(["ofis1", "anbar1"].map(id => {
                const r = lab.checks.run({type: "dns", from: id, name: WEB, expect: SRV_IP});
                return {ok: r.ok, text: `${PCS[id].name}: nslookup ${WEB} → ${SRV_IP}`, detail: r.ok ? "" : `${PCS[id].name}: ${r.detail}`};
            }));
        },
        web(lab) {
            return verdict(["ofis2", "anbar2"].map(id => {
                const r = lab.checks.run({type: "http", from: id, url: WEB, expect: "Kür Logistika"});
                return {ok: r.ok, text: `${PCS[id].name}: brauzerdə ${WEB}`, detail: r.ok ? "" : `${PCS[id].name} → ${WEB}: ${r.detail}`};
            }));
        },
    },
    tasks: [
        {id: "pools", text: "OFIS (192.168.10.0/24) və ANBAR (192.168.20.0/24) üçün DHCP hovuzları yaradılsın: düzgün şlüz və DNS server 192.168.30.10", check: {type: "fn", id: "pools"}, hints: [
            "DHCP kompüterə dörd şey verir: IP ünvan, maska, şlüz (default-router) və DNS server. Hər alt şəbəkə (VLAN) üçün ayrıca hovuz lazımdır.",
            "RT-KUR-un CLI-sində «show ip dhcp pool» mövcud hovuzları göstərir. Hovuz qlobal rejimdə «ip dhcp pool AD» ilə yaradılır və «dhcp-config» rejiminə keçir.",
            "ip dhcp pool OFIS → network 192.168.10.0 255.255.255.0 → default-router 192.168.10.1 → dns-server 192.168.30.10. ANBAR üçün 192.168.20.0 və 192.168.20.1.",
        ]},
        {id: "exclude", text: "Hər VLAN-da .1–.20 ünvanları DHCP-dən çıxarılsın (şlüz, printer və statik cihazlar üçün)", check: {type: "fn", id: "exclude"}, hints: [
            "DHCP server statik ünvanlı cihazlardan xəbərsizdir: printerin ünvanını başqa kompüterə verə bilər və IP toqquşması yaranar.",
            "İstisnalar hovuzun içində yox, qlobal konfiqurasiya rejimində yazılır və bütün hovuzlara aiddir. «show running-config»-də «ip dhcp excluded-address» sətirlərinə baxın.",
            "ip dhcp excluded-address 192.168.10.1 192.168.10.20 və ip dhcp excluded-address 192.168.20.1 192.168.20.20.",
        ]},
        {id: "leases", text: "Dörd kompüterin hamısı DHCP ilə öz VLAN-ından ünvan və düzgün şlüz alsın", check: {type: "fn", id: "leases"}, hints: [
            "DHCP sorğusu (DISCOVER) yayımdır — marşrutlaşdırıcı yayımı başqa şəbəkəyə ötürmür. Server başqa alt şəbəkədədirsə, kompüterin şlüzü sorğunu ona «relay» etməlidir.",
            "Kompüterlərin şlüzləri CORE-KUR-dakı Vlan10 və Vlan20 interfeysləridir — relay orada qurulur. RT-KUR-da «show ip dhcp binding» verilmiş ünvanları, kompüterdə «ipconfig /all» alınan parametrləri göstərir.",
            "CORE-KUR: interface vlan 10 → ip helper-address 10.0.0.1; interface vlan 20 → ip helper-address 10.0.0.1. Sonra kompüterdə: ipconfig /renew.",
        ]},
        {id: "printer", text: "Printer statik 192.168.10.20 ünvanında qalsın və bütün kompüterlərdən əlçatan olsun", check: {type: "fn", id: "printer"}, hints: [
            "Statik ünvanlı cihaz DHCP hovuzunun istisna aralığında olmalıdır — əks halda bir gün o ünvan başqa kompüterə veriləcək.",
            "Hər kompüterdə «ipconfig» ilə alınmış ünvana baxın; heç biri .20 olmamalıdır. ANBAR kompüterləri printerə marşrutlaşdırma ilə (CORE-KUR üzərindən) çatır.",
            "Kompüterdən: ping 192.168.10.20. Cavab gəlmirsə, əvvəl kompüterin DHCP ilə ünvan və şlüz aldığını («ipconfig /all») yoxlayın.",
        ]},
        {id: "dns", text: `Kompüterlər ${WEB} adını ${SRV_IP} ünvanına həll etsin`, check: {type: "fn", id: "dns"}, hints: [
            "DNS adı IP ünvana çevirir. Daxili ad üçün öz DNS serverinizdə zona (domen) və A qeydi lazımdır; kompüter isə həmin serverdən soruşmalıdır.",
            "SRV-INTRA-da BIND zonaları /etc/bind/named.conf.local faylında elan olunur, qeydlər ayrıca zona faylındadır. «named-checkzone» faylı yoxlayır, «journalctl -u named» səhvləri göstərir. Kompüterdə «nslookup» hansı serverdən soruşduğunu yazır.",
            `named.conf.local-a: zone "${DOMAIN}" { type master; file "/etc/bind/db.${DOMAIN}"; }; zona faylına: intranet IN A ${SRV_IP}; sonra «systemctl restart named». Hovuzda dns-server yoxdursa əlavə edin və kompüterdə ipconfig /renew.`,
        ]},
        {id: "web", text: `Hər iki şöbədə brauzer ${WEB} portalını açsın`, check: {type: "fn", id: "web"}, hints: [
            "Brauzer üç addım atır: adı DNS ilə həll edir, serverin 80-ci portuna TCP bağlantısı açır, səhifəni alır. Hansı addımda dayandığını tapın.",
            `Kompüterin «İş masası»nda brauzerə ${WEB} yazın — səhv səhifəsi addımı deyir (DNS_PROBE… → DNS, ERR_CONNECTION… → şəbəkə/xidmət). Serverdə «systemctl status nginx».`,
            `Ad həll olunursa və ${SRV_IP}-ə ping gedirsə, səhifə açılmalıdır. Kompüterdə: nslookup ${WEB}, sonra curl ${WEB}.`,
        ]},
    ],
    solution: {
        summary: "Əvvəl DHCP serverini (hovuzlar + istisnalar), sonra yolunu (relay), sonra adları (DNS zonası). Hər addımı kompüterdə ipconfig / nslookup / brauzer ilə yoxlayın.",
        steps: [
            {text: "RT-KUR: ehtiyat ünvanları istisna edin və iki hovuz yaradın (şlüz, DNS server, domen).", dev: "rt1", cli: ROUTER_CLI,
                note: "İstisnaları hovuzdan ƏVVƏL yazın — yoxsa ilk kompüterlər ehtiyat ünvanları ala bilər."},
            {text: "CORE-KUR: kompüterlərin şlüzü olan VLAN interfeyslərində DHCP relay (helper) qurun.", dev: "core", cli: CORE_CLI,
                note: "Relay sorğuya öz ünvanını (giaddr, məs. 192.168.10.1) yazır — server hovuzu ona görə seçir."},
            {text: "SRV-INTRA: konsolda admin / Kur2026parol ilə daxil olun, «sudo -i» ilə root olun və zonanı yazın (nano ilə də olar).", dev: "srv1", cli: SRV_CLI},
            {text: "Kompüterdə yoxlayın: ünvanı yeniləyin, adı həll edin, portalı açın.", dev: "ofis1", cli: ["ipconfig /renew", "ipconfig /all", `nslookup ${WEB}`, "ping 192.168.10.20", `curl ${WEB}`]},
            {text: "RT-KUR-da verilmiş ünvanlara baxın.", dev: "rt1", cli: ["show ip dhcp binding", "show ip dhcp pool"]},
        ],
        why: "DHCP DISCOVER yayımdır və öz VLAN-ından kənara çıxmır; server başqa şəbəkədədirsə, şlüz rolunu oynayan cihaz sorğunu «ip helper-address» ilə unicast kimi serverə ötürür, server də relay ünvanına görə düzgün hovuzu seçir. Statik cihazların ünvanları hovuzdan istisna edilməlidir, çünki DHCP onlardan xəbərsizdir. DNS isə adları ünvanlara çevirir: kompüter DNS serverini DHCP-dən alır, server də öz zonasındakı A qeydi ilə cavab verir.",
    },
    solve(lab) {
        lab.run("rt1", ROUTER_CLI);
        lab.run("core", CORE_CLI);
        lab.server.sh("srv1", SRV_CLI);
        for (const id of Object.keys(PCS)) lab.run(id, ["ipconfig /renew"]);
        lab.changed("cfg");
    },
    learn: [
        "DHCP — DORA: Discover (yayım) → Offer → Request → Acknowledge; kompüter ünvan, maska, şlüz və DNS alır.",
        "Hovuz (pool) — hər alt şəbəkə üçün ayrıca: network, default-router, dns-server, domain-name.",
        "excluded-address — statik cihazların (şlüz, printer, server) ünvanları hovuzdan çıxarılır, yoxsa IP toqquşması olur.",
        "DHCP relay (ip helper-address) — yayımı başqa şəbəkədəki serverə unicast kimi ötürür; şlüz interfeysində (SVI) qurulur.",
        "APIPA (169.254.x.x) — DHCP cavab verməyəndə kompüterin özünə götürdüyü ünvan: «server tapılmadı» əlaməti.",
        "DNS zonası — domenin qeydləri: A (ad → IPv4), NS (zonanın serveri), SOA (zona haqqında), CNAME (ləqəb).",
        "Ad həlli zənciri: brauzer → kompüterin DNS serveri → zona → IP; sonra TCP 80 ilə veb serverə qoşulma.",
    ],
    cheats: [
        {cmd: "ip dhcp excluded-address 192.168.10.1 192.168.10.20", text: "Ünvan aralığını DHCP-dən çıxarmaq"},
        {cmd: "ip dhcp pool OFIS", text: "DHCP hovuzu yaratmaq"},
        {cmd: "network / default-router / dns-server", text: "Hovuzun şəbəkəsi, şlüzü və DNS serveri"},
        {cmd: "show ip dhcp binding", text: "Verilmiş ünvanlar (MAC ↔ IP)"},
        {cmd: "show ip dhcp pool", text: "Hovuzlar və istifadə"},
        {cmd: "ip helper-address 10.0.0.1", text: "DHCP relay (VLAN interfeysində)"},
        {cmd: "ipconfig /renew", text: "Kompüterdə DHCP ünvanını yeniləmək"},
        {cmd: "ipconfig /all", text: "Ünvan, şlüz, DNS server və DHCP server"},
        {cmd: "nslookup intranet.kurlogistika.az", text: "Adın hansı IP-yə həll olunduğu"},
        {cmd: "sudo nano /etc/bind/named.conf.local", text: "Zonanı elan etmək"},
        {cmd: "named-checkzone kurlogistika.az /etc/bind/db.kurlogistika.az", text: "Zona faylını yoxlamaq"},
        {cmd: "systemctl restart named", text: "DNS serveri yeni zona ilə yenidən başlatmaq"},
        {cmd: "journalctl -u named", text: "DNS serverin jurnalı (zona yüklənmə səhvləri)"},
    ],
};
