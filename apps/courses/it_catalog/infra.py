"""Şəbəkə və Server İnfrastrukturu — server otağı, kabellər, LAN/VLAN, marşrutlaşdırma, NAT, firewall, Linux,
virtuallaşdırma və IP-ATS. Kursun 12 mövzusu «Laboratoriya otağı» İT qapısındakı ssenarilərlə bir-birə-bir
uyğundur (``labs`` — «Laboratoriyada aç» düyməsi, ``CourseResource.resource_type="lab"``).

Video ID-ləri və sənəd keçidləri 2026-12-04-də YouTube oEmbed / HTTP 200 ilə yoxlanılıb.
Sual bankı ``infra_questions.py``-dadır. Yaradan: ``manage.py seed_infra_course_20261204``.
"""

from .infra_questions import QUESTIONS

YT = "https://www.youtube.com/watch?v="
WIKI = "https://en.wikipedia.org/wiki/"
RFC = "https://www.rfc-editor.org/rfc/"
LAB = "Laboratoriya otağında İT qapısından «{name}» ssenarisini açın və "

#: Əlavə məşq ssenariləri (son mövzuda): Wi-Fi, problem həlli (L1 / şəbəkə / server) və yekun «kampus» layihəsi.
EXTRA_LABS = [
    ("it_wifi", "Simsiz şəbəkə: işçi və qonaq SSID-ləri", "SSID, WPA2 və VLAN ilə simsiz şəbəkə qurun."),
    ("it_tshoot_l1", "Nasazlıq biletləri: fiziki qat", "Kabel, port, enerji və LED əlamətləri ilə nasazlığı tapın."),
    (
        "it_tshoot_net",
        "Nasazlıq biletləri: şəbəkə",
        "ping, traceroute və show əmrləri ilə şəbəkə nasazlığını aşkarlayın.",
    ),
    (
        "it_tshoot_server",
        "Nasazlıq biletləri: server",
        "Açılmayan və ya əlçatmaz serveri BMC və loglarla diaqnoz edin.",
    ),
    (
        "it_campus",
        "Yekun layihə: kampus şəbəkəsi və server otağı",
        "Bütün bacarıqları birləşdirib kiçik kampus infrastrukturu qurun.",
    ),
]

COURSE = {
    "key": "infra",
    "title": "Şəbəkə və Server İnfrastrukturu (Network & Systems Administration)",
    "track": "devops",
    "certificate_title": "Network & Server Infrastructure",
    "pass_percent": 80,
    "description": (
        "Server otağından istifadəçiyə qədər: rack, enerji və soyutma, kabellər və transiverlər, kommutator və "
        "VLAN, marşrutlaşdırma, DHCP/DNS, NAT, firewall və DMZ, serverin quraşdırılması (BMC, RAID, əməliyyat "
        "sistemi), Linux xidmətləri, virtuallaşdırma və IP-ATS. Hər mövzunun praktikası «Laboratoriya otağı»nın İT "
        "qapısındakı virtual server otağında və şəbəkə simulyatorunda aparılır: nəzəriyyəni oxuyun, «Laboratoriyada "
        "aç» ilə eyni ssenarini qurun, nəticəni avtomatik yoxlayın. Sertifikat imtahanından ən azı 80% toplayan "
        "tələbə QR kodlu rəsmi «Network & Server Infrastructure» sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Server otağı və rack: montaj, enerji (A/B PDU, UPS), soyutma",
            "goal": (
                "19 düymlük rack və U ölçüsü (1U = 44,45 mm), ağır cihazların aşağıda yerləşdirilməsi, kabel idarəsi "
                "və boş yuvalara blanking panel. Enerji: iki ayrı mənbə (A/B PDU), serverin iki qidalandırma blokunun "
                "(PSU) ayrı PDU-lara qoşulması, UPS-in gücü (VA / W) və ehtiyat vaxtı. Soyutma: soyuq və isti "
                "koridor, havanın öndən arxaya axını."
            ),
            "task": LAB.format(name="Server otağı və rack")
            + "serveri və kommutatoru rack-ə quraşdırın, hər serverin iki PSU-sunu A və B PDU-ya ayrı-ayrı qoşun, "
            "UPS yükünü hesablayıb 80%-dən aşağı saxlayın və boş yuvalara blanking panel qoyun.",
            "videos": [
                ("Data Centre Rack Explained: rack, enerji və soyutma", YT + "TFTRMkWMPUM", "We build data centres."),
                ("PDU, PSU və UPS arasındakı fərq", YT + "ah_vmjrox6Y", "Hani data center training."),
                ("UPS nədir?", YT + "bj5KpFR_LPU", "RealPars."),
            ],
            "links": [
                ("19-inch rack", WIKI + "19-inch_rack", "U ölçüsü və rack standartı."),
                ("Power distribution unit (PDU)", WIKI + "Power_distribution_unit", "PDU növləri."),
            ],
            "labs": [
                ("it_rack", "Server otağı: rack montajı və enerji", "Rack montajı, A/B enerji və soyutma praktikası.")
            ],
        },
        {
            "title": "2. Kabellər, portlar və transiverlər (Cat6, fiber MM/SM, SFP, konsol, patch panel)",
            "goal": (
                "Mis (Cat5e/Cat6/Cat6a, kanal ≤ 100 m) və optik (multimode qısa, single-mode uzun məsafə) kabellər; "
                "SFP/SFP+ modullarının növü, dalğa uzunluğu və hər iki ucda eyni tipin lazım olması. Konsol kabeli ilə "
                "cihazın ilk idarəsi, patch panel və etiketləmə. Yanlış kabel qoşulsa link niyə qalxmır."
            ),
            "task": LAB.format(name="Kabellər, portlar və transiverlər")
            + "iki kommutatoru uyğun kabel və SFP ilə birləşdirin (qısa məsafə və 2 km üçün ayrı seçim), "
            "konsol kabeli ilə cihaza daxil olun və patch panel üzərindən bir portu etiketləyib qoşun.",
            "videos": [
                ("Interfaces and Cables — CCNA", YT + "ieTH5lVhNaY", "Jeremy's IT Lab."),
                ("Single-mode və multimode fiber", YT + "kn8tW6DWhFs", "COBTEL."),
                ("Patch panel nədir?", YT + "FfQui0mk85Q", "PowerCert."),
            ],
            "links": [
                ("SFP modulları", WIKI + "Small_Form-factor_Pluggable", "SFP, SFP+ və dalğa uzunluqları."),
                ("Cat6 kabel", WIKI + "Category_6_cable", "Sürət və məsafə məhdudiyyətləri."),
            ],
            "labs": [("it_cabling", "Kabellər, portlar və transiverlər", "Kabel, SFP və konsol bağlantısı.")],
        },
        {
            "title": "3. İlk LAN: kommutator, IP ünvanlama, ping",
            "goal": (
                "Kommutator MAC cədvəlini öyrənir, bilinməyən ünvanı bütün portlara yayır (flood). IPv4 ünvan, "
                "alt şəbəkə maskası və prefiks (/24, /26, /27), şəbəkə və broadcast ünvanı, host sayı hesablanması. "
                "Eyni şəbəkədəki cihazlar bir-biri ilə birbaşa danışır; başqa şəbəkəyə çıxış üçün gateway lazımdır. "
                "ping (ICMP) əlaqənin yoxlanması üçün ilk alətdir."
            ),
            "task": LAB.format(name="İlk LAN")
            + "iki kompüteri kommutatora qoşun, 192.168.10.0/24 şəbəkəsindən ünvanlar verin, ping ilə əlaqəni "
            "yoxlayın; sonra maskanı səhv yazıb ping-in nə üçün itdiyini müşahidə edin.",
            "videos": [
                ("IP ünvan nədir?", YT + "5WfiTHiU4x8", "NetworkChuck."),
                ("Subnet mask izahı", YT + "s_Ntt6eTn94", "PowerCert."),
                ("Hub, switch və router fərqi", YT + "1z0ULvg_pW8", "PowerCert."),
            ],
            "links": [
                ("Subnetwork (alt şəbəkə)", WIKI + "Subnetwork", "Prefiks və maska hesabı."),
                ("RFC 1918: xüsusi ünvan blokları", RFC + "rfc1918", "10/8, 172.16/12, 192.168/16."),
            ],
            "labs": [("it_lan", "İlk ofis şəbəkəsi", "Kommutator, IP ünvanlama və ping.")],
        },
        {
            "title": "4. VLAN, trunk və VLAN-lararası marşrutlaşdırma",
            "goal": (
                "VLAN bir fiziki kommutatoru bir neçə məntiqi şəbəkəyə bölür. Access port bir VLAN-a aiddir, trunk "
                "port isə 802.1Q teqi ilə bir neçə VLAN daşıyır (native VLAN teqsizdir, allowed siyahısı məhdudlaşdırır). "
                "VLAN-lar arası trafik yalnız L3 cihazla (router-on-a-stick və ya SVI ilə L3 kommutator) keçir."
            ),
            "task": LAB.format(name="VLAN, trunk və VLAN-lararası marşrutlaşdırma")
            + "VLAN 10 və 20 yaradın, portları access rejimində təyin edin, kommutatorlar arasında trunk qurun "
            "və router subinterfeysləri ilə VLAN-lararası ping-i işlədin.",
            "videos": [
                ("VLAN-lar — ən sadə izah", YT + "MmwF1oHOvmg", "Practical Networking."),
                ("VLAN, tagging, trunking və native VLAN", YT + "MNZa-S4E-To", "PowerCert."),
                ("Inter-VLAN Routing (Router on a Stick)", YT + "3II2RwiXImg", "Jeremy's IT Lab."),
            ],
            "links": [("IEEE 802.1Q", WIKI + "IEEE_802.1Q", "VLAN teqi və trunk.")],
            "labs": [("it_vlan", "VLAN və VLAN-lararası marşrutlaşdırma", "VLAN, trunk və inter-VLAN routing.")],
        },
        {
            "title": "5. Statik marşrutlaşdırma və filiallar",
            "goal": (
                "Router paketi marşrutlaşdırma cədvəlinə görə ötürür: birbaşa qoşulmuş (C), statik (S) və default "
                "marşrut. Ən uzun prefiks qaydası (longest prefix match): daha dəqiq marşrut default-dan üstündür. "
                "İki filialın əlaqəsi üçün marşrut hər iki istiqamətdə lazımdır, əks halda cavab qayıtmır."
            ),
            "task": LAB.format(name="Statik marşrutlaşdırma və filiallar")
            + "mərkəz və iki filial routerini birləşdirin, interfeyslərə IP verib no shutdown edin, statik və "
            "default marşrutlar yazın; show ip route ilə cədvəli oxuyun və traceroute ilə yolu yoxlayın.",
            "videos": [
                ("Routing Fundamentals — CCNA", YT + "aHwAm8GYbn8", "Jeremy's IT Lab."),
                ("Static Routing — CCNA", YT + "YCv4-_sMvYE", "Jeremy's IT Lab."),
                ("Statik marşrutların konfiqurasiyası (lab)", YT + "XHxOtIav2k8", "Jeremy's IT Lab."),
            ],
            "links": [
                ("Routing table", WIKI + "Routing_table", "Cədvəlin tərkibi."),
                ("Static routing", WIKI + "Static_routing", "Statik marşrut."),
            ],
            "labs": [
                ("it_routing", "Statik marşrutlaşdırma: baş ofis və filiallar", "Statik marşrutlar və filial əlaqəsi.")
            ],
        },
        {
            "title": "6. DHCP və DNS",
            "goal": (
                "DHCP müştəriyə ünvan, maska, gateway və DNS verir (Discover-Offer-Request-Ack). Server başqa "
                "şəbəkədədirsə router-də DHCP relay (ip helper-address) lazımdır; 169.254.x.x (APIPA) serverə "
                "çatılmadığını göstərir. DNS adı IP-yə çevirir: IP ilə ping işləyib ad ilə işləmirsə problem DNS-dədir."
            ),
            "task": LAB.format(name="DHCP və DNS")
            + "serverdə DHCP pool və DNS qeydi yaradın, müştəridən ünvan alın; müştəri başqa VLAN-dadırsa "
            "relay qurun və nslookup ilə adın həllini yoxlayın.",
            "videos": [
                ("DHCP izahı", YT + "e6-TaH5bkjo", "PowerCert."),
                ("DNS server necə işləyir", YT + "mpQZVYPuDGU", "PowerCert."),
                ("DNS nədir?", YT + "NiQTs9DbtW4", "NetworkChuck."),
            ],
            "links": [
                ("RFC 2131: DHCP", RFC + "rfc2131", "Protokolun təsviri."),
                ("RFC 1035: DNS", RFC + "rfc1035", "Domen adları sistemi."),
            ],
            "labs": [("it_dhcp_dns", "DHCP və DNS xidmətləri", "DHCP pool, relay və DNS qeydləri.")],
        },
        {
            "title": "7. İnternetə çıxış: NAT/PAT",
            "goal": (
                "Daxili (private) ünvanlar internetdə marşrutlaşmır (RFC 1918). NAT onları ictimai ünvana çevirir; "
                "çoxlu cihaz bir ictimai IP ilə PAT (overload) sayəsində port nömrələri ilə ayrılır. Daxili serveri "
                "kənardan açmaq üçün statik NAT / port yönləndirmə və uyğun firewall qaydası lazımdır."
            ),
            "task": LAB.format(name="İnternetə çıxış: NAT/PAT")
            + "inside və outside interfeysləri təyin edin, PAT qaydası ilə daxili şəbəkəni internetə çıxarın, "
            "sonra daxili veb server üçün 80 portunu yönləndirin.",
            "videos": [
                ("NAT izahı", YT + "FTUV0t6JaDA", "PowerCert."),
                ("Public və Private IP ünvan", YT + "po8ZFG0Xc4Q", "PowerCert."),
            ],
            "links": [("RFC 3022: Traditional NAT", RFC + "rfc3022", "NAT və PAT.")],
            "labs": [
                ("it_internet", "İnternetə çıxış: NAT/PAT və port yönləndirmə", "NAT overload və port yönləndirmə.")
            ],
        },
        {
            "title": "8. Firewall, zonalar və DMZ",
            "goal": (
                "Stateful firewall daxildən başlanan əlaqənin cavabını avtomatik buraxır. Zonalar (LAN, DMZ, WAN) "
                "arasında defolt qadağa və yalnız lazım olan icazələr yazılır; qaydalar yuxarıdan aşağı oxunur və "
                "ilk uyğunluq qalib gəlir. DMZ-də açıq xidmətlər yerləşir; DMZ-dən LAN-a giriş bağlıdır ki, "
                "sındırılmış server daxili şəbəkəyə keçməsin."
            ),
            "task": LAB.format(name="Firewall, zonalar və DMZ")
            + "LAN, DMZ və WAN zonalarını qurun, siyasətləri yazın (WAN-dan yalnız DMZ veb serverin 443 portu), "
            "qaydaların sırasını yoxlayın və log ilə bloklanan trafiki tapın.",
            "videos": [
                ("Firewall nədir?", YT + "kDEX1HXybrU", "PowerCert."),
                ("DMZ nədir?", YT + "dqlzQXo1wqo", "PowerCert."),
            ],
            "links": [
                (
                    "NIST SP 800-41: Firewall bələdçisi",
                    "https://csrc.nist.gov/pubs/sp/800/41/r1/final",
                    "Rəsmi tövsiyələr.",
                ),
                ("DMZ (computing)", WIKI + "DMZ_(computing)", "Arxitektura nümunələri."),
            ],
            "labs": [("it_firewall", "Firewall: zonalar və DMZ", "Zonalar, siyasətlər və DMZ.")],
        },
        {
            "title": "9. Server: BMC, RAID və əməliyyat sisteminin quraşdırılması",
            "goal": (
                "BMC serverin əsas sistemindən asılı olmayan idarəetmə kontrolleridir: ayrıca şəbəkə, uzaq konsol, "
                "virtual media, güc idarəsi. RAID tutumu: RAID 0 (n), RAID 1 (n/2), RAID 5 ((n-1)·disk, min 3), "
                "RAID 6 ((n-2)·disk, min 4), RAID 10 (n/2, min 4). Quraşdırma: ISO-nu virtual media ilə qoşmaq, boot "
                "sırasını düzəltmək, disk bölgüsü, ilk şəbəkə ayarı."
            ),
            "task": LAB.format(name="Server: BMC, RAID və əməliyyat sisteminin quraşdırılması")
            + "BMC şəbəkəsinə qoşulun, diskləri RAID 5 və ya RAID 10 ilə birləşdirin (tutumu əvvəlcədən hesablayın), "
            "ISO-nu qoşub Linux Server 24 LTS quraşdırın və ilk girişi edin.",
            "videos": [
                ("RAID 0, 1, 5 və 10", YT + "U-OCdTeZLac", "PowerCert."),
                ("BMC ölü serveri necə xilas edir", YT + "5DS40fRuZTA", "Hani data center training."),
                ("Ubuntu Server quraşdırılması", YT + "K2m52F0S2w8", "TechHut."),
            ],
            "links": [
                ("RAID", WIKI + "RAID", "Səviyyələr və tutum."),
                ("IPMI / BMC", WIKI + "Intelligent_Platform_Management_Interface", "Uzaq idarəetmə."),
            ],
            "labs": [
                (
                    "it_server_install",
                    "Server: BMC, RAID və əməliyyat sisteminin quraşdırılması",
                    "BMC, RAID və OS quraşdırması.",
                )
            ],
        },
        {
            "title": "10. Linux serverdə xidmətlər (SSH, veb, ufw)",
            "goal": (
                "systemd ilə xidmət idarəsi: systemctl status / start / enable --now, jurnal (journalctl). SSH ilə "
                "uzaq giriş və açar autentifikasiyası; veb serverin (nginx/apache) 80/443 portunda dinləməsi; ufw "
                "host firewall-u: əvvəlcə SSH-a icazə, sonra aktivləşdirmə (əks halda özünüzü bağlaya bilərsiniz)."
            ),
            "task": LAB.format(name="Linux serverdə xidmətlər")
            + "serverdə veb xidməti qurub açılışda avtomatik qalxmasını təmin edin, SSH ilə uzaqdan daxil olun, "
            "ufw ilə yalnız 22 və 80 portlarına icazə verin və brauzerdən səhifənin açıldığını yoxlayın.",
            "videos": [
                ("Linux Server Course", YT + "WMy3OzvBWc0", "freeCodeCamp."),
                ("UFW Made Easy", YT + "F-ubkT1WNFk", "Learn Linux TV."),
            ],
            "links": [
                ("Ubuntu Server sənədləri", "https://ubuntu.com/server/docs", "Rəsmi bələdçi."),
                ("OpenSSH təlimatı", "https://www.openssh.com/manual.html", "ssh və sshd."),
                (
                    "Ubuntu: firewall (ufw)",
                    "https://ubuntu.com/server/docs/how-to/security/firewalls/",
                    "ufw istifadəsi.",
                ),
            ],
            "labs": [
                (
                    "it_linux_services",
                    "Linux serverdə xidmətlər: SSH, veb, firewall",
                    "systemctl, SSH, veb server və ufw.",
                )
            ],
        },
        {
            "title": "11. Virtuallaşdırma: hypervisor və VM-lər",
            "goal": (
                "Hypervisor fiziki resursları (CPU, RAM, disk, şəbəkə) virtual maşınlara bölür. Type 1 birbaşa "
                "avadanlıq üzərində, Type 2 host əməliyyat sistemi üzərində işləyir. Resurs planı: host ehtiyatı + "
                "VM-lərin cəmi fiziki həddi aşmamalıdır. Virtual switch və port qrupu VM-i VLAN-a bağlayır; fiziki "
                "kommutator portu isə trunk olmalıdır."
            ),
            "task": LAB.format(name="Virtuallaşdırma: hypervisor və VM-lər")
            + "vHost-da iki VM yaradın (CPU/RAM bölgüsünü hesablayın), vSwitch-də VLAN 30 port qrupu açın, "
            "VM-lərə IP verin və başqa VLAN-dakı kompüterlə əlaqəni yoxlayın. Əlavə: «Problem həlli: server» "
            "ssenarisində açılmayan VM-i diaqnoz edin.",
            "videos": [
                ("Virtualization izahı", YT + "UBVVq-xz5i0", "PowerCert."),
                ("Hypervisor nədir?", YT + "LMAEbB2a50M", "IBM Technology."),
            ],
            "links": [("Hypervisor", WIKI + "Hypervisor", "Type 1 və Type 2.")],
            "labs": [
                ("it_virtualization", "Virtuallaşdırma: hypervisor və VM-lər", "vHost, VM və virtual şəbəkə."),
                ("it_tshoot_server", "Nasazlıq biletləri: server", "Server və VM nasazlığının diaqnozu."),
            ],
        },
        {
            "title": "12. IP-ATS və IP telefoniya (+ Wi-Fi, problem həlli, yekun layihə)",
            "goal": (
                "IP-ATS (PBX) daxili nömrələri idarə edir; IP telefon SIP ilə (siqnalizasiya UDP/TCP 5060) PBX-ə "
                "register olur: extension, şifrə (secret) və server ünvanı düz olmalıdır. Voice VLAN telefon "
                "trafikini data-dan ayırır; PoE telefonu kabellə qidalandırır. Kursun sonunda Wi-Fi, problem həlli "
                "ssenariləri və yekun kampus layihəsi bütün mövzuları birləşdirir."
            ),
            "task": LAB.format(name="IP-ATS və IP telefoniya")
            + "PBX-də iki daxili nömrə yaradın, telefonları voice VLAN-da PoE ilə qoşub register edin və zəng "
            "edin. Sonra əlavə məşq: «Wi-Fi şəbəkəsi», üç «Problem həlli» ssenarisi və yekun «Kampus şəbəkəsi» "
            "layihəsini tamamlayın.",
            "videos": [
                ("SIP nədir?", YT + "HRoejedTl6A", "telecomTech."),
                ("Voice VLAN", YT + "CQPGJz4z8V0", "Smart Digital Learning."),
                ("FreePBX 101: planlaşdırma", YT + "l30WKTYf9ZY", "Crosstalk Solutions."),
            ],
            "links": [
                ("RFC 3261: SIP", RFC + "rfc3261", "Protokolun təsviri."),
                ("Asterisk sənədləri", "https://docs.asterisk.org/", "Açıq mənbəli IP-ATS."),
                ("IEEE 802.11 (Wi-Fi)", WIKI + "IEEE_802.11", "Simsiz şəbəkə standartları."),
            ],
            "labs": [("it_pbx", "IP-ATS və IP telefoniya", "PBX, telefon qeydiyyatı və zənglər."), *EXTRA_LABS],
        },
    ],
    "exam": {"title": "Şəbəkə və Server İnfrastrukturu — sertifikat imtahanı", "questions": QUESTIONS},
}
