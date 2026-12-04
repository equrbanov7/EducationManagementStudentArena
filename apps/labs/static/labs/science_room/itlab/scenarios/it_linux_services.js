// İT laboratoriyası · «Linux serverdə xidmətlər: SSH, veb, firewall» (səviyyə 2, server).
// SRV-INTRA quraşdırılıb, amma netplan-da şlüz kimi köhnə (artıq olmayan) firewall-un ünvanı qalıb → paket arxivi
// əlçatmazdır, apt real səhvlə dayanır. Serverdə köhnə apache2 80-ci portu tutub → nginx «Address already in use».
// Tələbə şəbəkəni qalıcı düzəldir, apache2-ni söndürüb nginx qurur, daxili səhifəni dərc edir, ufw ilə SSH-ı yalnız
// IT şəbəkəsinə, veb-i hamıya açır və həmkarına sudo hüquqlu hesab yaradır.
import {parseNetplan} from "../sim/server/netcfg.js";

const SRV = "srv1", PC_IT = "pcIt", PC_Q = "pcQeyd";
const IP = "10.40.10.20", GW = "10.40.10.1", OLD_GW = "10.40.10.254", DNS = "198.51.100.53";
const IT_NET = "10.40.20.0/24", ADMIN = "admin", PASS = "Lenkeran2026", NEW_USER = "nigar", NEW_PASS = "Diaqnoz2026";
const PAGE_TEXT = "Həkimlərin növbə cədvəli";

const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (r, text, ping) => ({ok: !!r.ok, text, detail: r.ok ? "" : r.detail || text, ...(ping && !r.ok ? {ping} : {})});

const RT_CLI = ["enable", "configure terminal", "hostname RT-EDGE",
    "interface gi0/0", "description Provayder", "ip address 203.0.113.30 255.255.255.0", "ip nat outside", "no shutdown",
    "interface gi0/1", "description CORE-LDM", "ip address 10.40.0.1 255.255.255.252", "ip nat inside", "no shutdown", "exit",
    "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "ip route 10.40.0.0 255.255.0.0 10.40.0.2",
    "access-list 1 permit 10.40.0.0 0.0.255.255", "ip nat inside source list 1 interface gi0/0 overload", "end", "write memory"];
const CORE_CLI = ["enable", "configure terminal", "hostname CORE-LDM", "ip routing",
    "vlan 10", "name SERVER", "vlan 20", "name IT", "vlan 30", "name QEYDIYYAT", "exit",
    "interface gi0/1", "switchport mode access", "switchport access vlan 20", "exit",
    "interface gi0/2", "switchport mode access", "switchport access vlan 30", "exit",
    "interface gi0/10", "description SRV-INTRA", "switchport mode access", "switchport access vlan 10", "exit",
    "interface vlan 10", "ip address 10.40.10.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 20", "ip address 10.40.20.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 30", "ip address 10.40.30.1 255.255.255.0", "no shutdown", "exit",
    "interface gi0/24", "no switchport", "ip address 10.40.0.2 255.255.255.252", "no shutdown", "exit",
    "ip route 0.0.0.0 0.0.0.0 10.40.0.1", "end", "write memory"];

const NETPLAN = ["network:", "  version: 2", "  ethernets:", "    eno1:", "      dhcp4: false", "      addresses:", `        - ${IP}/24`,
    "      routes:", "        - to: default", `          via: ${GW}`, "      nameservers:", `        addresses: [${DNS}]`];
const PAGE = ["<html><head><title>Lənkəran Diaqnostika — daxili portal</title></head><body>", "<h1>Lənkəran Diaqnostika — daxili portal</h1>",
    `<h2>${PAGE_TEXT}</h2>`, "<p>Bazar ertəsi: dr. Səbinə Əliyeva (USM), dr. Kamal Rzayev (EKQ). Çərşənbə axşamı: dr. Aytən Qasımova (laboratoriya).</p>", "</body></html>"];
const FIX_NET = ["ip r", `ping -c 2 ${OLD_GW}`, "cat /etc/netplan/01-netcfg.yaml", `sed -i 's/${OLD_GW}/${GW}/' /etc/netplan/01-netcfg.yaml`, "netplan apply", "ip r", "apt update"];
const FIX_WEB = ["apt install -y nginx", "systemctl status nginx", "ss -tlnp", "systemctl disable --now apache2", "systemctl enable --now nginx", "systemctl restart nginx", "systemctl is-enabled nginx"];
const FIX_PAGE = ["write /var/www/html/index.html <<EOF", ...PAGE, "EOF", "nginx -t", "systemctl reload nginx", "curl localhost"];
const FIX_FW = [`ufw allow from ${IT_NET} to any port 22 proto tcp`, "ufw allow 80/tcp", "ufw enable", "ufw status numbered"];
const FIX_USER = [`adduser ${NEW_USER}`, NEW_PASS, NEW_PASS, `usermod -aG sudo ${NEW_USER}`, `id ${NEW_USER}`];

export default {
    id: "it_linux_services",
    title: "Linux serverdə xidmətlər: SSH, veb, firewall",
    goal: "Linux serverin şəbəkəsini qalıcı düzəldin, apache2-ni nginx ilə əvəz edib daxili portalı dərc edin, ufw ilə SSH-ı yalnız IT şəbəkəsinə, veb-i hamıya açın və həmkarınıza sudo hüquqlu hesab yaradın.",
    level: 2, minutes: 40, track: "server", mode: "build", startView: "topology",
    brief: [
        "«Lənkəran Regional Diaqnostika Mərkəzi»ndə daxili portal (həkimlərin növbə cədvəli) SRV-INTRA serverində işləməlidir. Server bir ay əvvəl quraşdırılıb, sonra işi görən sistem administratoru başqa işə keçib. O vaxtdan bəri serverə heç kim baxmayıb.",
        `Şəbəkə: SERVER VLAN-ı 10.40.10.0/24 (şlüz ${GW} — CORE-LDM), IT şöbəsi 10.40.20.0/24, qeydiyyat 10.40.30.0/24. İnternetə RT-EDGE marşrutlaşdırıcısı çıxarır, DNS ${DNS}. Keçən ay köhnə firewall (${OLD_GW}) söküldü və bütün şəbəkələrin şlüzü CORE-LDM-ə köçürüldü.`,
        `Baş həkimin müavini İlqar Nəsibov tapşırıq verib: portal nginx üzərində işləsin (köhnə apache2 ləğv olunur, onun səhifəsi artıq lazım deyil), qeydiyyat masasındakı kompüterdən (PC-QEYD) açılsın və «${PAGE_TEXT}» başlığını göstərsin. İnformasiya təhlükəsizliyi qaydası: serverə SSH ilə yalnız IT şöbəsinin şəbəkəsindən qoşulmaq olar, veb isə hamıya açıqdır.`,
        `Sabahdan IT şöbəsində Nigar Məmmədova işə başlayır — ona serverdə «${NEW_USER}» adlı, sudo hüquqlu hesab lazımdır (ilkin parol ${NEW_PASS}). Serverə giriş: ${ADMIN} / ${PASS} (konsol və ya PC-IT-dən ssh). Server yenidən yüklənəndən sonra da hər şey öz-özünə qalxmalıdır.`,
    ],
    inventory: [{model: "pc", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("isp", {id: "isp1", name: "İnternet", pos: {x: 0, y: -300}});
        lab.add("rt-4g", {id: "rt1", name: "RT-EDGE", on: true, pos: {x: 0, y: -190}});
        lab.add("sw-l3-24x", {id: "core", name: "CORE-LDM", on: true, pos: {x: 0, y: -70}});
        lab.add("srv-1u", {id: SRV, name: "SRV-INTRA", pos: {x: 280, y: -70}});
        lab.add("pc", {id: PC_IT, name: "PC-IT", on: true, pos: {x: -160, y: 80}});
        lab.add("pc", {id: PC_Q, name: "PC-QEYD", on: true, pos: {x: 160, y: 80}});
        lab.physical.mount("rt1", "rack1", 20);
        lab.physical.mount("core", "rack1", 18);
        lab.physical.mount(SRV, "rack1", 10);
        lab.connect({dev: "rt1", port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6");
        lab.connect({dev: "rt1", port: "Gi0/1"}, {dev: "core", port: "Gi0/24"}, "cat6");
        lab.connect({dev: PC_IT, port: "eth0"}, {dev: "core", port: "Gi0/1"}, "cat6");
        lab.connect({dev: PC_Q, port: "eth0"}, {dev: "core", port: "Gi0/2"}, "cat6");
        lab.connect({dev: SRV, port: "eno1"}, {dev: "core", port: "Gi0/10"}, "cat6");
        lab.run("rt1", RT_CLI);
        lab.run("core", CORE_CLI);
        lab.pc.setStatic(PC_IT, {ip: "10.40.20.50", mask: 24, gateway: "10.40.20.1", dns: [DNS]});
        lab.pc.setStatic(PC_Q, {ip: "10.40.30.50", mask: 24, gateway: "10.40.30.1", dns: [DNS]});
        // bir ay əvvəlki quraşdırma: şlüz köhnə firewall-dur, köhnə apache2 işləyir
        lab.server.provision(SRV, {os: "linux", hostname: "srv-intra", user: ADMIN, pass: PASS, ip: `${IP}/24`, gateway: OLD_GW, dns: [DNS], packages: ["apache2"],
            bmc: {ip: "10.40.99.20", mask: "255.255.255.0", gateway: "10.40.99.1"}});
        lab.log("SRV-INTRA: «apt update» səhvlə bitir, portal açılmır.", {level: "warn"});
    },
    fns: {
        net(lab) {
            const dev = lab.dev(SRV), files = dev.os?.files || {};
            const plans = Object.keys(files).filter(p => /^\/etc\/netplan\/[^/]+\.ya?ml$/.test(p)).map(p => ({p, r: parseNetplan(files[p], p)}));
            const broken = plans.find(x => !x.r.ok);
            const gws = plans.flatMap(x => (x.r.ok ? Object.values(x.r.ifaces).map(i => i.gateway).filter(Boolean) : []));
            const items = [];
            items.push(item(lab.checks.run({type: "ping", from: SRV, to: DNS}), `SRV-INTRA → ${DNS} (internet, ping)`, {from: SRV, to: DNS}));
            const res = lab.engine.resolve(SRV, "archive.example.az");
            items.push({ok: !!res?.ok, text: "SRV-INTRA paket arxivinin adını həll edir", detail: res?.ok ? "" : "SRV-INTRA archive.example.az adını həll edə bilmir — «apt update» elə buna görə «Temporary failure resolving» yazır."});
            const persist = !broken && gws.includes(GW) && !gws.includes(OLD_GW);
            items.push({ok: persist, text: `Netplan faylında şlüz ${GW}`,
                detail: persist ? "" : broken ? `${broken.r.error} — netplan faylı səhvdir, yenidən yüklənmədə şəbəkə qalxmayacaq.` : gws.includes(OLD_GW) ? `/etc/netplan faylında hələ də köhnə şlüz ${OLD_GW} yazılıb — «ip route» ilə edilən düzəliş yenidən yüklənmədə itəcək.` : `/etc/netplan faylında default marşrut (${GW}) yoxdur — düzəliş yalnız yaddaşdadır, yenidən yüklənmədə itəcək.`});
            return verdict(items);
        },
        web(lab) {
            return verdict([
                item(lab.checks.run({type: "service", dev: SRV, name: "nginx", up: true, enabled: true}), "nginx işləyir və yüklənmədə avtomatik qalxır"),
                item(lab.checks.run({type: "service", dev: SRV, name: "apache2", up: false, enabled: false}), "apache2 dayandırılıb və avtomatik başlamır"),
            ]);
        },
        page(lab) {
            const r = lab.checks.run({type: "service", dev: SRV, name: "nginx", up: true});
            if (!r.ok) return {ok: false, detail: `Portalı nginx verməlidir: ${r.detail}`};
            return verdict([item(lab.checks.run({type: "http", from: PC_Q, url: IP, expect: PAGE_TEXT}), `PC-QEYD → ${IP}: «${PAGE_TEXT}»`, {from: PC_Q, to: IP})]);
        },
        fw(lab) {
            const fw = lab.dev(SRV).cfg?.hostFw;
            const items = [{ok: !!fw?.enabled, text: "ufw aktivdir", detail: fw?.enabled ? "" : "Host firewall (ufw) aktiv deyil — hazırda hər kəs hər porta qoşula bilir."}];
            items.push(item(lab.checks.run({type: "tcp", from: PC_IT, to: IP, port: 22}), "PC-IT → SSH (22/tcp) açıqdır", {from: PC_IT, to: IP}));
            const q22 = lab.checks.run({type: "tcp", from: PC_Q, to: IP, port: 22});
            items.push({ok: !q22.ok, text: "PC-QEYD → SSH (22/tcp) bağlıdır", detail: q22.ok ? "Qeydiyyat kompüteri (10.40.30.0/24) serverin SSH portuna qoşula bilir — SSH yalnız IT şəbəkəsinə (10.40.20.0/24) açıq olmalıdır." : ""});
            items.push(item(lab.checks.run({type: "tcp", from: PC_Q, to: IP, port: 80}), "PC-QEYD → veb (80/tcp) açıqdır", {from: PC_Q, to: IP}));
            return verdict(items);
        },
    },
    tasks: [
        {id: "net", text: `SRV-INTRA internetə və paket arxivinə çıxsın; şəbəkə ayarı (şlüz ${GW}) yenidən yüklənmədən sonra da qalsın`, check: {type: "fn", id: "net"}, hints: [
            "«apt update» adı həll edə bilmir, çünki DNS server başqa şəbəkədədir və ona gedən paketlər şlüzdən keçir. Yerli şəbəkə işləyir, kənar şəbəkə işləmir — ilk şübhəli şlüzdür.",
            "Serverdə «ip r» default marşrutu göstərir; «ping» ilə həmin şlüzü yoxlayın. Qalıcı ayar /etc/netplan/ qovluğundakı YAML faylındadır — «ip route» ilə edilən dəyişiklik yenidən yüklənmədə itir.",
            `sudo nano /etc/netplan/01-netcfg.yaml → «via: ${OLD_GW}» əvəzinə «via: ${GW}» (abzaslar boşluqla!) → sudo netplan apply → ip r → sudo apt update.`,
        ]},
        {id: "web", text: "Veb server nginx olsun: işləsin və yüklənmədə avtomatik qalxsın; köhnə apache2 dayandırılsın və avtomatik başlamasın", check: {type: "fn", id: "web"}, hints: [
            "Bir portu (80) eyni anda yalnız bir proqram dinləyə bilər. nginx qalxmırsa, jurnalda səbəbini oxuyun — başqa xidmət portu tutmuş ola bilər.",
            "«systemctl status nginx» və «journalctl -u nginx» səhvi göstərir; «ss -tlnp» 80-ci portu kimin dinlədiyini deyir. «enable» yüklənmədə başlatmaq, «start» isə indi başlatmaq deməkdir.",
            "sudo apt install nginx → sudo systemctl disable --now apache2 → sudo systemctl enable --now nginx (və ya restart) → systemctl is-enabled nginx.",
        ]},
        {id: "page", text: `Qeydiyyat kompüterində (PC-QEYD) brauzer ${IP} ünvanında «${PAGE_TEXT}» səhifəsini açsın`, check: {type: "fn", id: "page"}, hints: [
            "nginx səhifəni «document root» qovluğundan verir: portalın məzmunu serverdəki adi HTML faylıdır. Köhnə apache səhifəsini əvəz edin.",
            "/etc/nginx/sites-enabled/default faylında «root» sətri qovluğu göstərir (/var/www/html). Serverdə «curl localhost» nəticəni dərhal göstərir; PC-QEYD-in «İş masası»nda brauzer.",
            `sudo nano /var/www/html/index.html → <title> və <h1>/<h2> içində «${PAGE_TEXT}» → yadda saxlayın → sudo systemctl reload nginx → PC-QEYD brauzerində ${IP}.`,
        ]},
        {id: "fw", text: "ufw aktiv olsun: SSH (22/tcp) yalnız IT şəbəkəsindən (10.40.20.0/24), veb (80/tcp) hamıdan açıq olsun", check: {type: "fn", id: "fw"}, hints: [
            "Host firewall aktiv olanda gələn bütün yeni bağlantılar qadağandır — yalnız icazə verdiyiniz portlar açılır. Mənbə şəbəkəsini də qaydaya yazmaq olar.",
            "«sudo ufw status numbered» qaydaları göstərir. Qaydaları ufw-ni yandırmazdan ƏVVƏL yazın — SSH ilə qoşulmusunuzsa, özünüzü serverdən kənarda qoymaya bilərsiniz.",
            `sudo ufw allow from ${IT_NET} to any port 22 proto tcp → sudo ufw allow 80/tcp → sudo ufw enable. Yoxlama: PC-IT-dən «telnet ${IP} 22» açılır, PC-QEYD-dən açılmır.`,
        ]},
        {id: "user", text: `Nigar Məmmədova üçün «${NEW_USER}» hesabı parol ilə yaradılsın və sudo hüququ olsun`, check: {type: "all", of: [{type: "user", dev: SRV, name: NEW_USER, password: true}, {type: "user", dev: SRV, name: NEW_USER, sudo: true}]}, hints: [
            "Hər inzibatçının öz hesabı olmalıdır (ortaq «admin» parolu paylaşılmır) — kim nə edib, jurnalda görünsün. İnzibati hüquq «sudo» qrupu ilə verilir.",
            "«adduser» istifadəçini ev qovluğu və parol ilə yaradır; «id nigar» və «groups nigar» qruplarını göstərir. «usermod -G» -a olmadan digər qrupları silir!",
            `sudo adduser ${NEW_USER} (parol: ${NEW_PASS}) → sudo usermod -aG sudo ${NEW_USER} → id ${NEW_USER}.`,
        ]},
    ],
    solution: {
        summary: "Əvvəl şəbəkə (paketsiz heç nə qurulmur), sonra xidmət (port münaqişəsi), sonra məzmun, sonra qoruma (firewall), sonda hesablar. Hər addımdan sonra serverdə və istifadəçinin kompüterindən yoxlayın.",
        steps: [
            {text: `SRV-INTRA konsolunda ${ADMIN} / ${PASS} ilə daxil olun və «sudo -i» ilə root olun. «apt update» → Temporary failure resolving. «ip r»: default via ${OLD_GW} — bu, sökülmüş firewall-dur (ping cavab vermir). Netplan faylını düzəldin və tətbiq edin.`, dev: SRV, cli: FIX_NET,
                note: `«ip route replace default via ${GW}» də dərhal işləyər, amma yenidən yüklənmədə itər — qalıcı ayar netplan faylıdır.`},
            {text: "nginx-i quraşdırın: start alınmır — «bind() to 0.0.0.0:80 failed (98: Address already in use)». 80-ci portu apache2 tutub. apache2-ni dayandırıb yüklənmədən çıxarın, nginx-i işə salıb «enable» edin.", dev: SRV, cli: FIX_WEB,
                note: "«apt remove apache2» də düzgün yoldur."},
            {text: "Portal səhifəsini yazın (nano ilə də olar) və yoxlayın.", dev: SRV, cli: FIX_PAGE},
            {text: "Firewall: əvvəl qaydalar, sonra «enable».", dev: SRV, cli: FIX_FW, note: "Defolt siyasət: gələnlər qadağan, gedənlər icazəli. ICMP (ping) ufw-də açıq qalır."},
            {text: "Nigar üçün hesab.", dev: SRV, cli: FIX_USER},
            {text: "Yoxlama: PC-QEYD brauzerində portal açılır, SSH isə yox; PC-IT-dən SSH işləyir.", dev: PC_Q, cli: [`curl ${IP}`, `telnet ${IP} 22`]},
            {text: "PC-IT-dən:", dev: PC_IT, cli: [`ssh ${NEW_USER}@${IP}`]},
        ],
        why: "Linux serverdə hər dəyişikliyin iki halı var: indiki (yaddaşda) və qalıcı (faylda, «enable»da). «ip route» və «systemctl start» indini düzəldir, netplan faylı və «systemctl enable» isə yenidən yüklənmədən sonrakını. Bir portu yalnız bir xidmət dinləyə bilər — jurnal (journalctl) bunu açıq yazır. Firewall «hər şey qadağandır, icazə verilənlər istisna» prinsipi ilə qurulur və idarəetmə portu (SSH) yalnız inzibatçıların şəbəkəsinə açılır. Hər inzibatçının öz hesabı və sudo hüququ olur ki, əməliyyatlar şəxsə bağlansın.",
    },
    solve(lab) {
        const S = lab.server;
        S.sh(SRV, FIX_NET);
        S.sh(SRV, FIX_WEB);
        S.sh(SRV, FIX_PAGE);
        S.sh(SRV, FIX_FW);
        S.sh(SRV, FIX_USER);
        lab.changed("server", {dev: SRV});
    },
    learn: [
        "Qalıcı və müvəqqəti: «ip addr/route» yaddaşı dəyişir, /etc/netplan/*.yaml + «netplan apply» isə yenidən yüklənmədən sonra da qalır.",
        "apt paketləri internetdəki arxivdən yükləyir: DNS (ad həlli) və şlüz (marşrut) olmadan «Temporary failure resolving» / «Could not connect».",
        "systemd: «start/stop» — indi, «enable/disable» — yüklənmədə; «--now» hər ikisini birlikdə edir. «systemctl status» və «journalctl -u» səbəbi göstərir.",
        "Bir TCP portunu bir proses dinləyir: «Address already in use» — portu tutanı «ss -tlnp» ilə tapın.",
        "nginx-in sayt faylları «root» qovluğundadır (/var/www/html); konfiqi dəyişdikdən sonra «nginx -t», sonra «systemctl reload nginx».",
        "ufw: defolt gələnlər qadağan; «allow from <şəbəkə> to any port 22 proto tcp» — mənbəyə görə məhdudiyyət. Qaydaları «enable»dan əvvəl yazın.",
        "Hesablar: «adduser» (interaktiv), «usermod -aG sudo» (-a olmadan digər qruplar silinir), «id», «groups».",
    ],
    cheats: [
        {cmd: "ip r", text: "Marşrut cədvəli (default via …)"},
        {cmd: "sudo nano /etc/netplan/01-netcfg.yaml", text: "Qalıcı şəbəkə ayarı"},
        {cmd: "sudo netplan apply", text: "Netplan faylını tətbiq etmək"},
        {cmd: "sudo apt update · sudo apt install nginx", text: "Paket siyahısını yeniləmək · paket qurmaq"},
        {cmd: "systemctl status nginx", text: "Xidmətin vəziyyəti və son jurnal sətirləri"},
        {cmd: "journalctl -u nginx", text: "Xidmətin tam jurnalı"},
        {cmd: "ss -tlnp", text: "Hansı proses hansı TCP portu dinləyir"},
        {cmd: "sudo systemctl disable --now apache2", text: "Dayandırmaq və yüklənmədən çıxarmaq"},
        {cmd: "sudo systemctl enable --now nginx", text: "İşə salmaq və yüklənməyə əlavə etmək"},
        {cmd: "curl localhost", text: "Veb səhifəni serverin özündən yoxlamaq"},
        {cmd: "sudo ufw allow from 10.40.20.0/24 to any port 22 proto tcp", text: "SSH-ı yalnız bir şəbəkəyə açmaq"},
        {cmd: "sudo ufw enable · sudo ufw status numbered", text: "Firewall-u yandırmaq · qaydalar"},
        {cmd: "sudo adduser nigar · sudo usermod -aG sudo nigar", text: "Hesab yaratmaq · sudo hüququ"},
    ],
};
