"""«Şəbəkə və Server İnfrastrukturu» kursunun sertifikat imtahanı — 40 sual (hər cəhddə təsadüfi 20).

Format: ``(sual, [4 variant], düzgün_indeks)``. Suallar 12 mövzu üzrə qruplaşdırılıb (şərhlərdə nömrə); hər sualda
yalnız bir düzgün cavab var. Variantların sırası seed zamanı deterministik qarışdırılır.
"""

QUESTIONS = [
    # ── 1. Server otağı və rack ─────────────────────────────────────────────────────────────────────────────────
    (
        "Rack-də 2U hündürlüyündə server üçün neçə millimetr yer ayrılır (1U = 44,45 mm)?",
        ["88,9 mm", "44,45 mm", "133,35 mm", "177,8 mm"],
        0,
    ),
    (
        "Serverin iki qidalandırma bloku (PSU) var. Rack-də A və B adlı iki ayrı PDU, onlar isə ayrı enerji "
        "xətlərindən qidalanır. Enerji dublikasiyasını (redundancy) təmin edən qoşulma hansıdır?",
        [
            "PSU-1 → PDU-A, PSU-2 → PDU-B",
            "Hər iki PSU → PDU-A",
            "Hər iki PSU → PDU-B",
            "PSU-1 → PDU-A, PSU-2 → eyni PDU-A-nın ikinci rozetkasına",
        ],
        0,
    ),
    (
        "UPS-in gücü 3000 VA, güc əmsalı 0,9-dur. Serverlərin ümumi yükü 2400 W olarsa, UPS-in təxminən neçə "
        "faizi yüklənib?",
        ["Təxminən 89%", "80%", "125%", "72%"],
        0,
    ),
    # ── 2. Kabellər, portlar, transiverlər ──────────────────────────────────────────────────────────────────────
    (
        "İki bina arasında 2 km məsafəni kommutatorlarla birləşdirmək lazımdır. Hansı seçim düzgündür?",
        [
            "Single-mode fiber və uzaq məsafəli (LR) SFP modulları",
            "Multimode OM3 fiber və qısa məsafəli (SX) SFP modulları",
            "Cat6 UTP kabel və RJ45 portlar",
            "Cat5e kabel və PoE injektor",
        ],
        0,
    ),
    (
        "Yeni kommutatora ilk dəfə CLI ilə daxil olmaq üçün şəbəkə hələ qurulmayıb. Hansı yol düzgündür?",
        [
            "Konsol kabeli ilə kompüterin serial/USB portundan cihazın konsol portuna qoşulub terminal proqramı açmaq",
            "Cat6 kabellə kompüteri istənilən portuna qoşub SSH ilə daxil olmaq",
            "SFP modulu taxıb telnet açmaq",
            "Patch panelin arxa tərəfinə qoşulmaq",
        ],
        0,
    ),
    (
        "Bir kommutatorda single-mode (LR, 1310 nm) SFP, digər kommutatorda multimode (SX, 850 nm) SFP var, "
        "aralarında optik kabel qoşulub. Link niyə qalxmır?",
        [
            "Lif tipi və dalğa uzunluğu uyğun gəlmir; hər iki ucda eyni tip modul olmalıdır",
            "SFP modulları yalnız mis kabellə işləyir",
            "Kommutatorlarda spanning-tree optik portları bağlayır",
            "Optik kabel üçün native VLAN təyin edilməyib",
        ],
        0,
    ),
    # ── 3. İlk LAN ──────────────────────────────────────────────────────────────────────────────────────────────
    (
        "Host-un ünvanı 192.168.10.77/26-dır. O hansı şəbəkəyə aiddir?",
        ["192.168.10.64/26", "192.168.10.0/26", "192.168.10.76/26", "192.168.10.128/26"],
        0,
    ),
    (
        "/27 prefiksli şəbəkədə neçə host ünvanı təyin etmək olar?",
        ["30", "32", "28", "62"],
        0,
    ),
    (
        "PC1 (192.168.1.10/24) və PC2 (192.168.2.20/24) eyni kommutatora qoşulub, router yoxdur. PC1 PC2-ni ping edə "
        "bilmir. Əsas səbəb nədir?",
        [
            "Fərqli IP şəbəkələridir və aralarında marşrutlaşdırma yoxdur",
            "Kommutator ICMP paketlərini həmişə bloklayır",
            "Kommutatorun MAC cədvəli dolub",
            "Kabellər Cat6 deyil",
        ],
        0,
    ),
    (
        "Kommutator MAC cədvəlində olmayan təyinat ünvanlı çərçivə alanda nə edir?",
        [
            "Çərçivəni daxil olduğu port istisna olmaqla bütün portlara yayır (flood)",
            "Çərçivəni atır",
            "Yalnız default gateway portuna göndərir",
            "Göndərənə xəta mesajı qaytarır və gözləyir",
        ],
        0,
    ),
    # ── 4. VLAN, trunk, inter-VLAN ──────────────────────────────────────────────────────────────────────────────
    (
        "İki kommutator arasındakı trunk-da allowed VLAN siyahısı 10,30-dur. Hər iki kommutatorda VLAN 20 access "
        "portlarında PC-lər var. PC-lər bir-birini ping edə bilərmi?",
        [
            "Xeyr, VLAN 20 trunk-dan keçmir; allowed siyahısına əlavə etmək lazımdır",
            "Bəli, trunk bütün VLAN-ları avtomatik keçirir",
            "Bəli, çünki native VLAN 1-dir",
            "Xeyr, trunk yalnız router portunda ola bilər",
        ],
        0,
    ),
    (
        "Trunk portdan VLAN 10 çərçivəsi (native VLAN 1) necə göndərilir?",
        [
            "802.1Q teqi ilə, VID = 10",
            "Teqsiz, çünki trunk teq istifadə etmir",
            "Yalnız VLAN 1 teqi ilə",
            "Çərçivə MAC ünvanı dəyişdirilərək",
        ],
        0,
    ),
    (
        "Router-on-a-stick qurulur. VLAN 10 çərçivələrini qəbul etmək üçün Gi0/0.10 subinterfeysində hansı əmr "
        "mütləqdir?",
        [
            "encapsulation dot1q 10",
            "switchport access vlan 10",
            "ip helper-address 10.0.0.1",
            "spanning-tree vlan 10",
        ],
        0,
    ),
    (
        "VLAN 10 və VLAN 20 PC-ləri öz VLAN-larında yaxşı işləyir, trunk və access portlar düzgündür, amma bir-biri "
        "ilə əlaqə yoxdur. Nə çatışmır?",
        [
            "Hər VLAN üçün gateway rolunu oynayan L3 cihaz (router subinterfeysi və ya SVI)",
            "Daha çox VLAN yaratmaq",
            "Native VLAN-ı 10 etmək",
            "Kommutatorda daha böyük MAC cədvəli",
        ],
        0,
    ),
    # ── 5. Statik marşrutlaşdırma ───────────────────────────────────────────────────────────────────────────────
    (
        "Routerin cədvəli: C 10.0.1.0/24 (Gi0/0); S 10.0.2.0/24 via 10.0.1.2; S 0.0.0.0/0 via 10.0.1.254. "
        "Təyinatı 10.0.2.55 olan paket hara göndərilir?",
        ["10.0.1.2", "10.0.1.254", "Gi0/0-dan birbaşa 10.0.2.55-ə", "Paket atılır"],
        0,
    ),
    (
        "Routerdə 10.1.0.0/16 via A və 10.1.5.0/24 via B marşrutları var. Təyinatı 10.1.5.9 olan paket hara gedir?",
        ["B-yə, çünki prefiks daha uzundur", "A-ya, çünki /16 əvvəl yazılıb", "A və B arasında bölünür", "Atılır"],
        0,
    ),
    (
        "Mərkəzin routerində filialın 172.16.5.0/24 şəbəkəsinə marşrut var, filialın routerində isə mərkəzə qayıdış "
        "marşrutu yoxdur. Mərkəzdən filialdakı PC-yə ping necə nəticələnir?",
        [
            "Request timed out: paket çatır, cavab qayıtmır",
            "Ping uğurla keçir",
            "Mərkəzdəki router ping-i dərhal rədd edir",
            "Filialdakı PC avtomatik marşrut öyrənir",
        ],
        0,
    ),
    (
        "ip route 192.168.50.0 255.255.255.0 10.0.0.2 yazılıb. 10.0.0.2-yə gedən interfeys down olarsa nə baş verir?",
        [
            "Marşrut routing cədvəlindən silinir",
            "Marşrut cədvəldə qalır və paketləri yenə də göndərir",
            "Router avtomatik default marşrut yaradır",
            "Router interfeysi yenidən qaldırır",
        ],
        0,
    ),
    # ── 6. DHCP və DNS ──────────────────────────────────────────────────────────────────────────────────────────
    (
        "Müştəri VLAN 20-dədir, DHCP server isə başqa şəbəkədədir və müştəri ünvan ala bilmir. Router-də nə "
        "qurulmalıdır?",
        [
            "VLAN 20 interfeysində DHCP relay (ip helper-address)",
            "Statik NAT",
            "Trunk üçün native VLAN",
            "Əlavə default marşrut",
        ],
        0,
    ),
    (
        "PC-nin ünvanı 169.254.37.8-dir. Bu nəyi göstərir?",
        [
            "DHCP serverdən cavab alınmayıb və PC avtomatik özünə APIPA ünvanı verib",
            "PC internetə birbaşa qoşulub",
            "DHCP server ünvanı uğurla verib",
            "PC statik ünvanla konfiqurasiya olunub",
        ],
        0,
    ),
    (
        "ping 8.8.8.8 uğurludur, ping example.org isə ad tapılmadığını bildirir. Əsas səbəb nədir?",
        [
            "DNS server ünvanı yanlış və ya əlçatmazdır",
            "Default gateway yoxdur",
            "Kommutator portu shutdown-dır",
            "NAT qaydası silinib",
        ],
        0,
    ),
    # ── 7. NAT/PAT ──────────────────────────────────────────────────────────────────────────────────────────────
    (
        "50 daxili kompüter bir ictimai IP ilə internetə çıxır. Hansı mexanizm bunu mümkün edir?",
        [
            "PAT (NAT overload): port nömrələri ilə ayrılma",
            "Statik NAT 1:1",
            "VLAN trunk",
            "DHCP relay",
        ],
        0,
    ),
    (
        "Daxili veb server (10.0.0.10:80) internetdən əlçatan olmalıdır. Düzgün yanaşma hansıdır?",
        [
            "Statik NAT / port yönləndirmə və firewall-da həmin portun açılması",
            "Serverin ünvanını 0.0.0.0 etmək",
            "Yalnız DNS qeydi yazmaq",
            "Daxili interfeysi outside elan etmək",
        ],
        0,
    ),
    (
        "Aşağıdakı ünvanlardan hansı xüsusi (private) RFC 1918 blokuna daxildir?",
        ["172.20.4.8", "172.32.1.5", "192.169.1.1", "9.255.0.1"],
        0,
    ),
    # ── 8. Firewall, zonalar, DMZ ───────────────────────────────────────────────────────────────────────────────
    (
        "Hansı siyasət dəsti DMZ prinsipinə uyğundur?",
        [
            "WAN → DMZ yalnız tcp/443; LAN → DMZ idarəetmə üçün; DMZ → LAN qadağan",
            "WAN → LAN hamısına icazə",
            "DMZ → LAN hamısına icazə",
            "WAN → DMZ hamısına icazə və DMZ → LAN tcp/445",
        ],
        0,
    ),
    (
        "Firewall siyasətində 1-ci qayda 'deny ip any any', 2-ci qayda 'permit tcp any host 10.0.0.5 eq 443'-dür. "
        "Nəticə nədir?",
        [
            "Bütün trafik bloklanır: ilk uyğunluq qalib gəlir, 2-ci qayda işləmir",
            "443 trafiki keçir, çünki 2-ci qayda daha dəqiqdir",
            "Firewall qaydaları təsadüfi sırada yoxlayır",
            "İkinci qayda birinciyə üstün gəlir",
        ],
        0,
    ),
    (
        "Stateful firewall-un əsas üstünlüyü nədir?",
        [
            "Daxildən başlanan əlaqənin cavab trafikinə sessiya cədvəlinə görə avtomatik icazə verir",
            "Heç bir qayda yazmağa ehtiyac qoymur",
            "Yalnız MAC ünvanlara baxır",
            "Trafiki şifrələyib sürətləndirir",
        ],
        0,
    ),
    # ── 9. Server: BMC, RAID, OS quraşdırma ─────────────────────────────────────────────────────────────────────
    (
        "6 ədəd 4 TB disk RAID 5-də birləşdirilib. Faydalı tutum nə qədərdir?",
        ["20 TB", "24 TB", "16 TB", "12 TB"],
        0,
    ),
    (
        "4 ədəd 2 TB disk RAID 10-da birləşdirilib. Faydalı tutum nə qədərdir?",
        ["4 TB", "8 TB", "6 TB", "2 TB"],
        0,
    ),
    (
        "Server işə düşür, POST keçir, lakin 'No bootable device' yazır. Ən məntiqli addım nədir?",
        [
            "Quraşdırma ISO-sunu BMC virtual media ilə qoşub boot sırasında onu birinci qoymaq",
            "RAID massivini silmək",
            "PDU-nu dəyişmək",
            "VLAN-ı dəyişmək",
        ],
        0,
    ),
    (
        "Serverin əməliyyat sistemi donub, SSH cavab vermir, server isə başqa şəhərdədir. Hansı kanal ilə konsola "
        "çıxmaq və güc dövrü etmək olar?",
        [
            "Ayrıca idarəetmə şəbəkəsindəki BMC (KVM və power cycle)",
            "Yalnız fiziki olaraq serverin yanına getmək",
            "DHCP relay",
            "DNS qeydi",
        ],
        0,
    ),
    # ── 10. Linux xidmətləri ────────────────────────────────────────────────────────────────────────────────────
    (
        "nginx yüklənib, 'systemctl status nginx' inactive (dead) göstərir. Xidməti dərhal işə salmaq və açılışda "
        "avtomatik qalxmasını təmin etmək üçün hansı əmr düzgündür?",
        [
            "sudo systemctl enable --now nginx",
            "sudo systemctl mask nginx",
            "sudo systemctl disable --now nginx",
            "sudo systemctl daemon-reload nginx",
        ],
        0,
    ),
    (
        "Uzaq serverdə ufw ilə SSH-ı bağlamadan firewall-u işə salmaq üçün düzgün ardıcıllıq hansıdır?",
        [
            "ufw allow 22/tcp, sonra ufw enable",
            "ufw enable, sonra ufw allow 22/tcp",
            "ufw default allow incoming, sonra ufw enable",
            "ufw deny 22/tcp, sonra ufw enable",
        ],
        0,
    ),
    (
        "Serverdə SSH üçün ən təhlükəsiz praktika hansıdır?",
        [
            "Açar ilə autentifikasiya qurub, yoxladıqdan sonra parolla girişi söndürmək",
            "Parolu sadə saxlamaq ki, unudulmasın",
            "root ilə parolla girişi hamıya açmaq",
            "SSH portunu firewall-dan çıxarıb telnet istifadə etmək",
        ],
        0,
    ),
    # ── 11. Virtuallaşdırma ─────────────────────────────────────────────────────────────────────────────────────
    (
        "Hypervisor host-un 64 GB RAM-ı var, host üçün 8 GB ehtiyat saxlanır. Hər VM 8 GB tələb edir və RAM "
        "overcommit edilmir. Maksimum neçə VM işə salmaq olar?",
        ["7", "8", "6", "9"],
        0,
    ),
    (
        "Type 1 və Type 2 hypervisor arasındakı əsas fərq hansıdır?",
        [
            "Type 1 birbaşa avadanlıq üzərində, Type 2 host əməliyyat sistemi üzərində işləyir",
            "Type 1 yalnız Linux, Type 2 yalnız Windows üçündür",
            "Type 2 daha sürətli və serverlər üçün tövsiyə olunur",
            "Type 1 VM yaratmır, yalnız konteyner işlədir",
        ],
        0,
    ),
    (
        "VM-lər VLAN 30-da olmalıdır. Hypervisor-un fiziki portu qoşulduğu kommutatorda necə qurulmalıdır?",
        [
            "Trunk, allowed siyahısında VLAN 30; vSwitch port qrupunda VLAN ID 30",
            "Access VLAN 1; port qrupunda VLAN ID yoxdur",
            "Access VLAN 30; port qrupunda VLAN ID 30",
            "Port shutdown; VM-lər yalnız host-a bağlıdır",
        ],
        0,
    ),
    # ── 12. IP-ATS və IP telefoniya ─────────────────────────────────────────────────────────────────────────────
    (
        "IP telefon PBX-ə register olmur (Unregistered), PBX-ə ping isə gedir. Ən ehtimal səbəb hansıdır?",
        [
            "Telefonda extension nömrəsi, şifrə (secret) və ya SIP server ünvanı səhvdir",
            "PBX serverində RAID 5 qurulmayıb",
            "Kommutatorda PoE gücü artıqdır",
            "Telefonun kabeli Cat3-dür",
        ],
        0,
    ),
    (
        "Voice VLAN nə üçün istifadə olunur?",
        [
            "Telefon trafikini data trafikindən ayırıb prioritet və təhlükəsizlik vermək",
            "Telefonları internetə NAT olmadan çıxarmaq",
            "PBX-in RAID səviyyəsini artırmaq",
            "Telefonları VLAN olmadan işlətmək",
        ],
        0,
    ),
    (
        "Şifrələnməmiş SIP siqnalizasiyası üçün standart port hansıdır?",
        ["5060", "5061", "4569", "3389"],
        0,
    ),
]
