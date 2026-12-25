// İT laboratoriyası · «Yekun layihə: kampus şəbəkəsi və server otağı» (səviyyə 4, şəbəkə, ~90 dəq).
// Fakültənin yeni binası: boş 42U rəf (yalnız podratçının patch paneli U42-də, otaq kabelləri onun arxasında), stenddə
// UPS, iki 0U PDU, L3 nüvə, PoE giriş kommutatoru, firewall, server (RAID 1 hazır, ISO BMC-də qoşulu) və IP-ATS.
// Tələbə hər şeyi özü qurur: qida → VLAN-lar → server xidmətləri → internet/təhlükəsizlik → Wi‑Fi/telefoniya → təhvil.
// Altı tapşırığın hər biri bir mərhələdir (`all` + mərhələ funksiyaları). Məlumat/CLI: it_campus_data.js,
// yoxlamalar: it_campus_checks.js, istinad həlli: it_campus_solve.js.
import * as D from "./it_campus_data.js";
import {fns} from "./it_campus_checks.js";
import {solveAll} from "./it_campus_solve.js";

const fn = id => ({type: "fn", id});

export default {
    id: "it_campus",
    title: "Yekun layihə: kampus şəbəkəsi və server otağı",
    goal: "Fakültənin yeni binasını boş server otağından işlək kampusa çevirin: rəf və ehtiyatlı qida, VLAN-lar və nüvədə marşrutlaşdırma, Linux serverdə portal və DNS, firewall ilə internet, tələbə Wi‑Fi-ı, IP telefoniya və təhvil.",
    level: 4, minutes: 90, track: "network", mode: "build", startView: "room",
    brief: [
        "Universitetin İnformatika və kompüter elmləri fakültəsi (İKF) sentyabrda Yasamaldakı yeni binaya köçür. Podratçı otaqlara kabel çəkib: rozetkaların hamısı server otağında U42-yə bərkidilmiş PP-01 patch panelinin arxasına gəlir — R1 dekanlıq, R2 kafedra, R3–R4 qəbulun iki telefonu, R5 dekanın telefonu, R6 foyedəki Wi‑Fi nöqtəsi, R7 İT otağı. Qalan hər şey qutulardadır: UPS-01, PDU-A, PDU-B, CORE-01 (L3), SW-ACC-1 (PoE), FW-01, SRV-01 və ATS-01.",
        "Siz fakültənin şəbəkə və sistem mühəndisisiniz. Dekan Ramin Qasımovun tələbləri: A xətti (şəhər) tez-tez kəsilir — heç nə sönməməlidir; işçilər, tələbələrin Wi‑Fi-ı, telefonlar, serverlər və avadanlığın idarəetməsi ayrı şəbəkələrdə olsun; daxili portal intranet.ikf.edu.az adı ilə açılsın, amma internetdən görünməsin; tələbələr yalnız internetə və portala çıxsın, bir-birini görməsin; avadanlığa SSH yalnız İT otağından.",
        "Ünvan planı: VLAN 10 ISCI 10.20.10.0/24, 20 TELEBE 10.20.20.0/24, 30 SES 10.20.30.0/24 (ATS-01 .5), 40 SERVER 10.20.40.0/24 (SRV-01 .10), 99 IDARE 10.20.99.0/24 (CORE-01 .1, SW-ACC-1 .2, PC-IT .50 — statik). Şlüzlər .1, hovuzlarda .1–.20 ehtiyatdadır. CORE-01 ↔ FW-01: 10.20.0.0/30 (FW .1, CORE .2). Provayder: 203.0.113.10/24, şlüz 203.0.113.1, DNS 198.51.100.53.",
        "SRV-01 zavoddan iki SSD ilə RAID 1-də gəlib, BMC-də «Linux Server 24 LTS» diski qoşulub: hostname srv-01, istifadəçi ikfadmin, parol Ikf2026parol. Wi‑Fi: «IKF-Telebe», WPA2, açar Ikf-Wifi-2026. Telefonlar: 101 TEL-QEBUL1, 102 TEL-QEBUL2, 103 TEL-DEKAN (SIP parolları ATS-də sizin seçiminizdir); qəbul qrupu 600, şəhərə 9 ilə.",
    ],
    inventory: [{model: "sw-24g", count: 1}, {model: "rt-4g", count: 1}, {model: "sw-8", count: 1}, {model: "pdu-8", count: 1}, {model: "ap-ac", count: 1}, {model: "phone-ip", count: 1}],
    build(lab) {
        lab.rack(D.RACK, {name: "RƏF-01", units: 42});
        const at = {core: {x: 0, y: -120}, acc: {x: 0, y: 20}, fw: {x: 0, y: -240}, srv: {x: 240, y: -120}, pbx: {x: 240, y: 20}};
        D.GEAR.forEach(([id, model, name], i) => lab.add(model, {id, name, pos: at[id] || {x: -420 + (i % 4) * 110, y: -260}}));
        lab.add("pp-24", {id: "pp1", name: "PP-01", pos: {x: -240, y: 20}});
        lab.physical.mount("pp1", D.RACK, 42);
        lab.add("isp", {id: "isp1", name: "Provayder", pos: {x: 0, y: -360}});
        lab.add("pstn", {id: "pstn1", name: "Şəhər xətti", pos: {x: 420, y: 20}});
        D.OUTLETS.forEach((o, i) => {
            lab.add(o.model, {id: o.id, name: o.name, on: true, pos: {x: -420 + i * 125, y: 190 + (i % 2) * 50}});
            lab.connect({dev: o.id, port: o.port}, {dev: "pp1", port: o.rear}, "cat6", {len: 30 + i * 6, label: o.room});
        });
        D.LAPTOPS.forEach(([id, name], i) => lab.add("laptop", {id, name, on: true, pos: {x: 120 + i * 130, y: 330}}));
        lab.pc.setStatic("pcit", {ip: D.PCIT_IP, mask: 24, gateway: D.CORE_MGMT, dns: [D.SRV_IP]});
        const S = lab.server;
        S.disk.insert("srv", 0, {sizeGB: 960, type: "ssd"});
        S.disk.insert("srv", 1, {sizeGB: 960, type: "ssd"});
        S.raid.create("srv", {level: 1, disks: [0, 1]});
        S.bmc.mount("srv", "linux-server-24");
        lab.physical.strict(true);                 // rəf avadanlığı yalnız PDU/UPS-dən qidalanır
        lab.log("Server otağı boşdur: avadanlıq stenddədir, otaq kabelləri PP-01-in arxasındadır. Xətt A — şəhər, xətt B — binanın ikinci girişi.");
    },
    fns,
    tasks: [
        {id: "room", text: "Server otağı hazırdır: bütün avadanlıq RƏF-01-də, A/B qida və UPS ehtiyatı, ikiqat PSU-lar ayrı mənbələrdə, tək PSU-lu cihazlar UPS arxasında, hamısı yanılı və rəf qəbul aktından keçir",
            check: {type: "all", of: [fn("rack"), fn("power")]}, hints: [
                "«Server otağı: rack montajı və enerji» ssenarisini xatırlayın: ağır cihazlar (UPS, server) aşağıda, kabel paylayıcıları yuxarıda; qida zənciri xətt → (UPS) → PDU → PSU.",
                "«Server otağı» görünüşündə cihazları sürükləyin; PDU-lar 0U-dur (arxa yan dirəklər). Hər cihazın «Fiziki» tabında PSU-ların mənbəyi və «Ehtiyatlı qida» qeydi görünür, HUD isə yükü və giriş havasını göstərir.",
                "UPS-01 → U1, SRV-01 → U3; ATS-01, FW-01, CORE-01, SW-ACC-1 yuxarıda (U36–U41). UPS girişi «Xətt A» + düymə; PDU-A in ↔ UPS out1; PDU-B → «Xətt B». İkiqat PSU-lar: psu1 → PDU-A, psu2 → PDU-B; SW-ACC-1 və ATS-01 → PDU-A. Hamısını yandırın, «Boşluqları bağla».",
            ]},
        {id: "campus", text: "Kampus şəbəkəsi VLAN-larla işləyir: VLAN-lar hər iki kommutatorda, CORE-01 ↔ SW-ACC-1 uplinki trunk, otaq və server portları öz VLAN-ında, CORE-01 VLAN-lar arasında marşrutlaşdırır",
            check: {type: "all", of: [fn("campus")]}, hints: [
                "«VLAN və VLAN-lararası marşrutlaşdırma» və «Kabellər, portlar və transiverlər» ssenariləri: əvvəl fiziki yol (uplink, patch), sonra VLAN bazası, access/trunk portlar, ən sonda SVI + «ip routing».",
                "Uplink üçün nüvənin SFP+ (Te0/1) və SW-ACC-1-in SFP (Gi0/25) yuvası var — iki ucda eyni növ modul və uyğun lif. PP-01-in ön portu n → SW-ACC-1 Gi0/n. «show vlan brief», «show interfaces trunk», «show ip interface brief» ilə yoxlayın.",
                "SFP-SX + çoxmodlu optika; CORE-01: vlan 10/20/30/40/99 + adlar, te0/1 trunk allowed 10,20,30,99, gi0/1 access vlan 40, interface vlan N + ip address 10.20.N.1, ip routing. SW-ACC-1: gi0/1-2 access 10, gi0/7 access 99, gi0/25 trunk, interface vlan 99 = 10.20.99.2, ip default-gateway 10.20.99.1.",
            ]},
        {id: "services", text: "Server və xidmətlər: SRV-01-də Linux qurulub (srv-01, RAID 1), 10.20.40.10-da veb və DNS işləyir; işçi kompüterləri DHCP-dən ünvan alıb portalı intranet.ikf.edu.az adı ilə açır",
            check: {type: "all", of: [{type: "os", dev: "srv", hostname: "srv-01"}, {type: "raid", dev: "srv", level: 1}, {type: "service", dev: "srv", name: "nginx"}, {type: "service", dev: "srv", name: "named"}, fn("services")]}, hints: [
                "«Server: BMC, RAID və əməliyyat sisteminin quraşdırılması» və «DHCP və DNS xidmətləri» ssenariləri: quraşdırma → ISO-nu çıxar → yenidən yüklə; sonra xidmətlər. DHCP yayımdır — ya nüvədə hovuz, ya da relay (ip helper-address) + serverdə hovuz.",
                "SRV-01-in «Ekran»ında quraşdırıcıda statik ünvan (10.20.40.10/24, şlüz .1) və «web», «dns» paket dəstləri. Sonra /var/www/html/index.html, /etc/bind/named.conf.local + zona faylı; named-checkzone. Kompüterdə ipconfig /all, nslookup.",
                "Quraşdırıcı: hostname srv-01, ikfadmin / Ikf2026parol; eject + reset. Zona ikf.edu.az: «intranet IN A 10.20.40.10», systemctl restart named. CORE-01: ip dhcp excluded-address 10.20.10.1 10.20.10.20; ip dhcp pool ISCI → network, default-router 10.20.10.1, dns-server 10.20.40.10. PC-lərdə ipconfig /renew.",
            ]},
        {id: "internet", text: "İnternet və təhlükəsizlik: hamı FW-01 üzərindən (PAT) internetə çıxır, portal və FW-01-in idarəetməsi internetdən bağlıdır, CORE-01 / SW-ACC-1 / FW-01-ə SSH yalnız idarəetmə VLAN-ından (telnet yox)",
            check: {type: "all", of: [fn("internet")]}, hints: [
                "«İnternetə çıxış: NAT/PAT və port yönləndirmə» və «Firewall: zonalar və DMZ» ssenariləri: WAN ünvanı + default route + PAT + INSIDE → OUTSIDE qaydası; qayıdış yolu üçün FW 10.20.0.0/16-ı nüvəyə marşrutlamalıdır. Portal üçün port yönləndirmə YAZMAYIN.",
                "«Paket izi»: PC-DEKANLIQ → 198.51.100.80 — paket harada dayanır? SSH üçün: ip domain-name, crypto key generate rsa, username … secret, line vty 0 4 → login local, transport input ssh. Kimin SSH edə biləcəyini nüvədəki ACL (VLAN interfeysində «in»), FW-nin öz WAN-ını isə WAN ACL-i qoruyur.",
                "FW-01: gi0/0 203.0.113.10/24 OUTSIDE + nat outside, gi0/1 10.20.0.1/30 INSIDE + nat inside; ip route 0.0.0.0 0.0.0.0 203.0.113.1, ip route 10.20.0.0 255.255.0.0 10.20.0.2; PAT; policy from INSIDE to OUTSIDE permit ip any any; WAN-IN: deny tcp any host 203.0.113.10 eq 22/23/443. CORE-01: gi0/24 no switchport 10.20.0.2/30, default route → 10.20.0.1, ISCI-IN: deny tcp 10.20.10.0 0.0.0.255 10.20.0.0 0.0.255.255 eq 22 (və 23), permit ip any any.",
            ]},
        {id: "wireless", text: "Simsiz və telefoniya: «IKF-Telebe» tələbələrə yalnız internet və portal verir, tələbələr bir-birini görmür; üç telefon ATS-01-də qeydiyyatda, 600 qəbulu çaldırır, şəhərə 9 ilə çıxılır",
            check: {type: "all", of: [fn("wifi"), fn("voice")]}, hints: [
                "«Simsiz şəbəkə: işçi və qonaq SSID-ləri» və «IP-ATS və IP telefoniya» ssenariləri: AP portu trunk (SSID VLAN-ı teqli), telefon portu access + voice VLAN, səs hovuzunda opsiya 150; tələbə VLAN-ı üçün ACL + AP-də izolyasiya.",
                "SW-ACC-1-də Gi0/3–5 (telefonlar), Gi0/6 (AP), Gi0/20 (ATS). Nüvədə TELEBE və SES hovuzları. TELEBE-IN ACL-də əvvəl icazələr (DNS 53 və veb 80 yalnız 10.20.40.10-a), sonra 10.20.0.0/16-a qadağa, sonda internet. ATS paneli: daxili nömrələr, zəng qrupu, şəhər xətti (fxo1 ↔ RJ11), yığım planı.",
                "SW-ACC-1: gi0/3-5 → access vlan 10 + voice vlan 30; gi0/6 → trunk native 99, allowed 20,99; gi0/20 → access 30. CORE-01: pool TELEBE (dns-server 10.20.40.10), pool SES (option 150 ip 10.20.30.5), ACL TELEBE-IN → interface vlan 20 in. AP-FOYE: IKF-Telebe, WPA2, VLAN 20, izolyasiya. ATS 10.20.30.5/24: 101–103, qrup 600 = 101+102, fxo1 prefiks 9, gələn → 600.",
            ]},
        {id: "handover", text: "Təhvil: CORE-01, SW-ACC-1 və FW-01-in konfiqi yadda saxlanılıb, serverin xidmətləri açılışda qalxır və hər seqmentdən (işçi, tələbə, telefon, İT) qəbul testi keçir",
            check: {type: "all", of: [fn("handover")]}, hints: [
                "«Firewall: zonalar və DMZ» ssenarisinin son addımını xatırlayın: dəyişikliklər running-config-dədir, elektrik kəsiləndə cihaz startup-config ilə açılır. A xətti bu binada tez-tez kəsilir.",
                "Hər şəbəkə cihazında «show startup-config» ilə «show running-config»i müqayisə edin. Serverdə «systemctl is-enabled nginx named». Qəbul testi: PC-KAFEDRA-da portal, NB-TELEBE2-də sayt, qəbul telefonundan dekana və şəhərə zəng, PC-IT-dən ssh.",
                "CORE-01, SW-ACC-1, FW-01: privileged rejimdə write memory. SRV-01: systemctl enable nginx named. Sonra «Tapşırıqlar» panelində «Niyə alınmır?» ilə qalan sətirlərə baxın.",
            ]},
    ],
    solution: {
        summary: "Peşəkar ardıcıllıq: fiziki qat (rəf, qida) → 2-ci/3-cü qat (VLAN, trunk, SVI) → xidmətlər (server, DHCP, DNS, veb) → kənar (firewall, NAT, idarəetmənin qorunması) → simsiz və səs → yadda saxla və qəbul testi. Hər mərhələdən sonra «Tapşırıqlar» panelində ✓ görünməlidir.",
        steps: [
            {text: "Tapşırıq 1 · Montaj: UPS-01 → U1, SRV-01 → U3, ATS-01 → U36, FW-01 → U38, CORE-01 → U39, SW-ACC-1 → U41 (PP-01 artıq U42-dədir); PDU-A → 0U sol, PDU-B → 0U sağ."},
            {text: "Tapşırıq 1 · Qida: UPS-01 girişi «Xətt A» + güc düyməsi; «Qida C13»: PDU-A in ↔ UPS-01 out1; PDU-B girişi «Xətt B». CORE-01, FW-01, SRV-01: psu1 → PDU-A, psu2 → PDU-B; SW-ACC-1 və ATS-01 (tək PSU) → PDU-A. Hamısını yandırın, «Boşluqları bağla».",
                note: "SRV-01 yandırılanda RAID hazır, ISO qoşulu olduğu üçün birbaşa quraşdırıcı açılır — bunu 3-cü mərhələdə bitirəcəksiniz."},
            {text: "Tapşırıq 2 · Kabellər: CORE-01 Te0/1 və SW-ACC-1 Gi0/25-ə SFP-SX, aralarında çoxmodlu optika; PP-01 ön 1–7 → SW-ACC-1 Gi0/1–7 (Cat6 patch); SRV-01 eno1 → CORE-01 Gi0/1; ATS-01 lan → SW-ACC-1 Gi0/20."},
            {text: "Tapşırıq 2 · CORE-01: VLAN bazası, uplink trunk, server portu, SVI-lər və marşrutlaşdırma.", dev: "core", cli: D.CLI_CORE_NET},
            {text: "Tapşırıq 2 · SW-ACC-1: VLAN bazası, ofis və İT portları, uplink, idarəetmə ünvanı.", dev: "acc", cli: D.CLI_ACC_NET,
                note: "Yoxlama: PC-IT-dən ping 10.20.99.2, 10.20.40.1 — VLAN 99-dan başqa VLAN-lara çatırsa, marşrutlaşdırma işləyir."},
            {text: "Tapşırıq 3 · SRV-01 «Ekran»: quraşdırıcıda dil/klaviatura → şəbəkə: statik 10.20.40.10/24, şlüz 10.20.40.1, DNS 127.0.0.1, axtarış ikf.edu.az → güzgü (oflayn davam) → disk: RAID 1 virtual diski → profil: srv-01, ikfadmin / Ikf2026parol → OpenSSH → paket dəstləri «web» və «dns» → quraşdır. Sonra BMC-də ISO-nu çıxarın və serveri yenidən yükləyin."},
            {text: "Tapşırıq 3 · SRV-01 konsolunda (sudo -i): portal səhifəsi, DNS zonası, forwarder və host firewall.", dev: "srv", cli: D.SH_SERVICES,
                note: "forwarders sayəsində kompüterlər bir DNS serverdən (10.20.40.10) həm daxili, həm internet adlarını həll edir."},
            {text: "Tapşırıq 3 · CORE-01: işçilər üçün DHCP hovuzu; sonra PC-lərdə ipconfig /renew.", dev: "core", cli: D.CLI_CORE_DHCP,
                note: "Alternativ: serverdə isc-dhcp-server + CORE-01-də «interface vlan 10 → ip helper-address 10.20.40.10» — yoxlama hər iki yolu qəbul edir."},
            {text: "Tapşırıq 4 · Cat6: FW-01 Gi0/0 ↔ Provayder Gi0/0, FW-01 Gi0/1 ↔ CORE-01 Gi0/24. FW-01: zonalar, ünvanlar, marşrutlar, PAT, çıxış qaydası və WAN ACL.", dev: "fw", cli: D.CLI_FW},
            {text: "Tapşırıq 4 · FW-01: yerli istifadəçi ilə SSH, telnet söndürülür.", dev: "fw", cli: D.CLI_FW_SSH},
            {text: "Tapşırıq 4 · SW-ACC-1: eyni SSH ayarı (idarəetmə VLAN 99 ünvanı ilə).", dev: "acc", cli: D.CLI_ACC_SSH},
            {text: "Tapşırıq 4 · CORE-01: FW-ə /30 keçid, default route, işçi VLAN-ından SSH/telnet qadağası və SSH.", dev: "core", cli: D.CLI_CORE_EDGE,
                note: "SW-ACC-1-də də eyni SSH sətirləri (ip domain-name … transport input ssh). Tələbə VLAN-ı 5-ci mərhələdəki ACL ilə qorunur."},
            {text: "Tapşırıq 5 · SW-ACC-1: telefon portları (voice VLAN), AP trunk-ı (native 99), ATS portu.", dev: "acc", cli: D.CLI_ACC_EDGE},
            {text: "Tapşırıq 5 · CORE-01: tələbə və səs hovuzları (opsiya 150), tələbə VLAN-ının ACL-i.", dev: "core", cli: D.CLI_CORE_EDGE_SVC,
                note: "ACL-də sıra vacibdir: əvvəl portal (80) və DNS (53) icazəsi, sonra daxili şəbəkəyə qadağa, ən sonda internet."},
            {text: "Tapşırıq 5 · AP-FOYE → «Yeni SSID»: IKF-Telebe, WPA2, Ikf-Wifi-2026, VLAN 20, «Qonaq izolyasiyası». Noutbuklarda Wi‑Fi ikonundan qoşulun."},
            {text: "Tapşırıq 5 · ATS-01: IP 10.20.30.5/24, şlüz 10.20.30.1; daxili nömrələr 101–103 (parollarla); zəng qrupu 600 «Qəbul» = 101 + 102 (hamısı birdən); RJ11: fxo1 ↔ Şəhər xətti line1, şəhər xətti prefiks 9; yığım planı → gələn zənglər 600. Telefonlarda «SIP hesabı»: server boş (opsiya 150), nömrə + parol."},
            {text: "Tapşırıq 6 · Təhvil: hər şəbəkə cihazında yadda saxlayın (CORE-01, SW-ACC-1, FW-01).", dev: "core", cli: D.CLI_SAVE},
            {text: "Tapşırıq 6 · SRV-01: xidmətlər açılışda qalxsın.", dev: "srv", cli: D.SH_HANDOVER,
                note: "Qəbul testi: PC-KAFEDRA → intranet.ikf.edu.az, NB-TELEBE2 → www.example.az, TEL-QEBUL1 → 103, TEL-QEBUL2 → 9 0125550170, PC-IT → ssh -l netadmin 10.20.99.1."},
        ],
        why: "Kampus qat-qat qurulur: fiziki qat (qida, kabel) olmadan heç bir konfiq işləmir, VLAN-lar olmadan xidmətlərin yeri yoxdur, xidmətlər olmadan internet mənasızdır. Seqmentasiya (VLAN) + nüvədə ACL + firewall-da zonalar «ən az imtiyaz» prinsipini həyata keçirir: tələbə yalnız lazım olanı görür, idarəetmə yalnız İT-dən mümkündür, daxili portal internetə açılmır. Təhvil isə yalnız «işləyir» deyil, «elektrik kəsiləndən sonra da işləyəcək» deməkdir — write memory, enable olunmuş xidmətlər, UPS arxasında tək PSU-lu cihazlar.",
    },
    solve(lab) {
        solveAll(lab);
    },
    learn: [
        "Kampusun qatları: fiziki (rəf, qida, kabel) → keçid (VLAN, trunk) → şəbəkə (SVI, marşrut) → xidmətlər (DHCP, DNS, veb) → kənar (NAT, firewall) → tətbiqlər (Wi‑Fi, səs).",
        "Nüvə–giriş modeli: L3 nüvə VLAN-lar arasında marşrutlaşdırır və siyasəti (ACL) tətbiq edir, PoE giriş kommutatoru isə otaqları, telefonları və AP-ləri birləşdirir.",
        "Ehtiyatlı qida: ikiqat PSU — iki müstəqil zəncir (A və B), tək PSU-lu cihaz isə UPS-in qoruduğu zəncirdə.",
        "DHCP: hovuz istənilən yerdə ola bilər (nüvə və ya server); server başqa VLAN-dadırsa, şlüz interfeysində relay (ip helper-address) lazımdır.",
        "DNS forwarder: daxili server öz zonasını özü cavablandırır, qalan adları provayderin DNS-indən soruşur — kompüterlərə bir DNS ünvanı kifayətdir.",
        "İdarəetmə müstəvisinin qorunması: telnet yox, yalnız SSH (yerli istifadəçi ilə); kimin qoşula biləcəyini ACL məhdudlaşdırır; firewall-un WAN-ında idarəetmə portları bağlıdır.",
        "Tələbə (qonaq) seqmenti: ayrı VLAN + ACL (yalnız lazımi xidmətlər + internet) + AP-də müştəri izolyasiyası.",
        "Təhvil: running-config → startup-config, xidmətlər enable, son istifadəçi gözü ilə qəbul testi hər seqmentdən.",
    ],
    cheats: [
        {cmd: "show vlan brief / show interfaces trunk", text: "VLAN-lar, access portlar və trunk-ların icazəli siyahısı"},
        {cmd: "ip routing / interface vlan 10", text: "L3 nüvədə VLAN-lar arası marşrutlaşdırma (SVI)"},
        {cmd: "switchport voice vlan 30", text: "Telefon portu: data VLAN-ı teqsiz, səs VLAN-ı teqli"},
        {cmd: "switchport trunk native vlan 99", text: "AP-nin öz idarəetmə trafiki teqsiz VLAN 99-a düşür"},
        {cmd: "ip dhcp pool ISCI / ip helper-address", text: "Nüvədə hovuz və ya başqa serverə relay"},
        {cmd: "option 150 ip 10.20.30.5", text: "Telefonlara ATS-in ünvanı"},
        {cmd: "named-checkzone ikf.edu.az /etc/bind/db.ikf.edu.az", text: "Zona faylını yoxlamaq"},
        {cmd: "forwarders { 198.51.100.53; };", text: "Daxili DNS internet adlarını provayderdən soruşur"},
        {cmd: "ip nat inside source list 1 interface gi0/0 overload", text: "PAT: kampus bir ictimai ünvanla çıxır"},
        {cmd: "policy from INSIDE to OUTSIDE permit ip any any", text: "Firewall-da çıxış icazəsi"},
        {cmd: "line vty 0 4 / transport input ssh", text: "Uzaq idarəetmə yalnız SSH ilə"},
        {cmd: "ip access-group TELEBE-IN in", text: "ACL-i VLAN interfeysinə giriş istiqamətində bağlamaq"},
        {cmd: "write memory", text: "running-config → startup-config"},
        {cmd: "systemctl enable nginx named", text: "Xidmətlər server açılanda avtomatik qalxsın"},
    ],
};
