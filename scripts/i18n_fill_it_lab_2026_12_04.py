#!/usr/bin/env python3
"""İT laboratoriyası (2026-12-04) — lobbi, İT qapısı/kartları və kurs resursundakı «Laboratoriyada aç»; yalnız yeni msgid-ləri əlavə edir.

Şablonlar: apps/labs/templates/labs/science_room/**, apps/accounts/templates/accounts/profile/science_room_page.html,
apps/courses/templates/courses/partials/_resource_lab.html."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "İT": ("IT", "ИТ", "BT", "IT"),
        "İlk ofis şəbəkəsi": ("First office network", "Первая офисная сеть", "İlk ofis ağı", "Erstes Büronetzwerk"),
        "Kommutatoru rack-ə quraşdırın, kompüterləri kabellə qoşun, IP ünvan verin və ping ilə yoxlayın.": (
            "Mount the switch in the rack, cable the computers, assign IP addresses and verify with ping.",
            "Установите коммутатор в стойку, подключите компьютеры кабелем, назначьте IP-адреса и проверьте связь командой ping.",
            "Anahtarı rafa monte edin, bilgisayarları kabloyla bağlayın, IP adresleri verin ve ping ile doğrulayın.",
            "Montieren Sie den Switch im Rack, verkabeln Sie die Computer, vergeben Sie IP-Adressen und prüfen Sie mit ping.",
        ),
        "Sərbəst rejim": ("Sandbox mode", "Свободный режим", "Serbest mod", "Freier Modus"),
        "Bütün avadanlıq sərbəstdir: öz şəbəkənizi və server otağınızı istədiyiniz kimi qurun.": (
            "All equipment is unlocked: build your own network and server room any way you like.",
            "Всё оборудование доступно: постройте собственную сеть и серверную так, как вам нужно.",
            "Tüm donanım serbest: kendi ağınızı ve sunucu odanızı istediğiniz gibi kurun.",
            "Die gesamte Ausrüstung ist freigeschaltet: Bauen Sie Ihr eigenes Netzwerk und Ihren Serverraum ganz nach Wunsch auf.",
        ),
        "Dəhlizə qayıt": ("Back to the corridor", "Вернуться в коридор", "Koridora dön", "Zurück zum Flur"),
        "Yeni tabda aç": ("Open in new tab", "Открыть в новой вкладке", "Yeni sekmede aç", "In neuem Tab öffnen"),
        "Bu otaqda axtar": ("Search in this room", "Поиск в этой комнате", "Bu odada ara", "In diesem Raum suchen"),
        "Bu otaqda axtar…": (
            "Search in this room…",
            "Поиск в этой комнате…",
            "Bu odada ara…",
            "In diesem Raum suchen…",
        ),
        "Təcrübəni yeni tabda, geniş pəncərədə aç": (
            "Open the experiment in a new tab with a wider window",
            "Открыть эксперимент в новой вкладке, в широком окне",
            "Deneyi yeni sekmede, geniş pencerede aç",
            "Experiment in neuem Tab mit größerem Fenster öffnen",
        ),
        "Otaq {n}": ("Room {n}", "Кабинет {n}", "Oda {n}", "Raum {n}"),
        "Dəhlizə qayıtdınız": (
            "You are back in the corridor",
            "Вы вернулись в коридор",
            "Koridora döndünüz",
            "Sie sind zurück im Flur",
        ),
        "Başqa söz yazın və ya axtarışı təmizləyin.": (
            "Try another word or clear the search.",
            "Введите другое слово или очистите поиск.",
            "Başka bir sözcük yazın veya aramayı temizleyin.",
            "Geben Sie ein anderes Wort ein oder löschen Sie die Suche.",
        ),
        "Laboratoriyalar": ("Laboratories", "Лаборатории", "Laboratuvarlar", "Labore"),
        "Qapını seçin və otağa daxil olun: hər otağın öz təcrübələri, avadanlığı və tapşırıqları var.": (
            "Pick a door and step inside: every room has its own experiments, equipment and tasks.",
            "Выберите дверь и войдите: в каждой комнате свои эксперименты, оборудование и задания.",
            "Bir kapı seçip içeri girin: her odanın kendi deneyleri, donanımı ve görevleri var.",
            "Wählen Sie eine Tür und treten Sie ein: Jeder Raum hat eigene Experimente, Ausrüstung und Aufgaben.",
        ),
        "Laboratoriya otaqları": ("Laboratory rooms", "Лабораторные комнаты", "Laboratuvar odaları", "Laborräume"),
        "Fizika laboratoriyası": ("Physics laboratory", "Лаборатория физики", "Fizik laboratuvarı", "Physiklabor"),
        "Mexanika, elektrik, optika və istilik təcrübələri": (
            "Mechanics, electricity, optics and heat experiments",
            "Эксперименты по механике, электричеству, оптике и теплоте",
            "Mekanik, elektrik, optik ve ısı deneyleri",
            "Experimente zu Mechanik, Elektrizität, Optik und Wärme",
        ),
        "Fizika laboratoriyasına daxil oldunuz": (
            "You entered the physics laboratory",
            "Вы вошли в лабораторию физики",
            "Fizik laboratuvarına girdiniz",
            "Sie haben das Physiklabor betreten",
        ),
        "Kimya laboratoriyası": ("Chemistry laboratory", "Лаборатория химии", "Kimya laboratuvarı", "Chemielabor"),
        "Məhlullar, reaksiyalar, titrləmə və qazlar": (
            "Solutions, reactions, titration and gases",
            "Растворы, реакции, титрование и газы",
            "Çözeltiler, tepkimeler, titrasyon ve gazlar",
            "Lösungen, Reaktionen, Titration und Gase",
        ),
        "Kimya laboratoriyasına daxil oldunuz": (
            "You entered the chemistry laboratory",
            "Вы вошли в лабораторию химии",
            "Kimya laboratuvarına girdiniz",
            "Sie haben das Chemielabor betreten",
        ),
        "Riyaziyyat laboratoriyası": (
            "Mathematics laboratory",
            "Лаборатория математики",
            "Matematik laboratuvarı",
            "Mathematiklabor",
        ),
        "Funksiyalar, qrafiklər, ehtimal və triqonometriya": (
            "Functions, graphs, probability and trigonometry",
            "Функции, графики, вероятность и тригонометрия",
            "Fonksiyonlar, grafikler, olasılık ve trigonometri",
            "Funktionen, Graphen, Wahrscheinlichkeit und Trigonometrie",
        ),
        "Riyaziyyat laboratoriyasına daxil oldunuz": (
            "You entered the mathematics laboratory",
            "Вы вошли в лабораторию математики",
            "Matematik laboratuvarına girdiniz",
            "Sie haben das Mathematiklabor betreten",
        ),
        "Biologiya laboratoriyası": (
            "Biology laboratory",
            "Лаборатория биологии",
            "Biyoloji laboratuvarı",
            "Biologielabor",
        ),
        "Fotosintez, transpirasiya və populyasiyalar": (
            "Photosynthesis, transpiration and populations",
            "Фотосинтез, транспирация и популяции",
            "Fotosentez, terleme ve popülasyonlar",
            "Photosynthese, Transpiration und Populationen",
        ),
        "Biologiya laboratoriyasına daxil oldunuz": (
            "You entered the biology laboratory",
            "Вы вошли в лабораторию биологии",
            "Biyoloji laboratuvarına girdiniz",
            "Sie haben das Biologielabor betreten",
        ),
        "Yer və kosmos laboratoriyası": (
            "Earth and space laboratory",
            "Лаборатория «Земля и космос»",
            "Yer ve uzay laboratuvarı",
            "Erd- und Weltraumlabor",
        ),
        "Ayın fazaları, fəsillər və planet orbitləri": (
            "Moon phases, seasons and planetary orbits",
            "Фазы Луны, времена года и орбиты планет",
            "Ay evreleri, mevsimler ve gezegen yörüngeleri",
            "Mondphasen, Jahreszeiten und Planetenbahnen",
        ),
        "Yer və kosmos laboratoriyasına daxil oldunuz": (
            "You entered the Earth and space laboratory",
            "Вы вошли в лабораторию «Земля и космос»",
            "Yer ve uzay laboratuvarına girdiniz",
            "Sie haben das Erd- und Weltraumlabor betreten",
        ),
        "İT laboratoriyası": ("IT laboratory", "ИТ-лаборатория", "BT laboratuvarı", "IT-Labor"),
        "Server otağı, şəbəkə, kabellər, ƏS quraşdırılması": (
            "Server room, networking, cabling, OS installation",
            "Серверная, сеть, кабели, установка ОС",
            "Sunucu odası, ağ, kablolama, işletim sistemi kurulumu",
            "Serverraum, Netzwerk, Verkabelung, Betriebssysteminstallation",
        ),
        "İT laboratoriyasına daxil oldunuz": (
            "You entered the IT laboratory",
            "Вы вошли в ИТ-лабораторию",
            "BT laboratuvarına girdiniz",
            "Sie haben das IT-Labor betreten",
        ),
        "Giriş icazəsi verildi": ("Access granted", "Доступ разрешён", "Giriş izni verildi", "Zutritt gewährt"),
        "Kabinetə qayıt": ("Back to my cabinet", "Вернуться в кабинет", "Kabinemə dön", "Zurück zu meinem Bereich"),
        "VLAN və VLAN-lararası marşrutlaşdırma": (
            "VLANs and inter-VLAN routing",
            "VLAN и маршрутизация между VLAN",
            "VLAN'lar ve VLAN'lar arası yönlendirme",
            "VLANs und Inter-VLAN-Routing",
        ),
        "Şəbəkəni VLAN-lara bölün, mərtəbələri trunk ilə birləşdirin, VLAN-ları marşrutlaşdırın və qonaqları ACL ilə ayırın.": (
            "Split the network into VLANs, join the floors with a trunk, route between VLANs and isolate guests with an ACL.",
            "Разделите сеть на VLAN, соедините этажи транком, настройте маршрутизацию между VLAN и изолируйте гостей с помощью ACL.",
            "Ağı VLAN'lara bölün, katları trunk ile birleştirin, VLAN'lar arasında yönlendirme yapın ve misafirleri ACL ile ayırın.",
            "Teilen Sie das Netzwerk in VLANs auf, verbinden Sie die Etagen per Trunk, routen Sie zwischen den VLANs und trennen Sie Gäste per ACL.",
        ),
        "Statik marşrutlaşdırma: baş ofis və filiallar": (
            "Static routing: head office and branches",
            "Статическая маршрутизация: головной офис и филиалы",
            "Statik yönlendirme: merkez ofis ve şubeler",
            "Statisches Routing: Zentrale und Filialen",
        ),
        "Baş ofisi iki filialla /30 xətlərlə birləşdirin, statik və default marşrutları yazın — qayıdış yolunu unutmayın.": (
            "Connect the head office to two branches over /30 links, add static and default routes — and don't forget the return path.",
            "Соедините головной офис с двумя филиалами каналами /30, пропишите статические маршруты и маршрут по умолчанию — не забудьте обратный путь.",
            "Merkez ofisi iki şubeye /30 hatlarla bağlayın, statik ve varsayılan rotaları yazın — dönüş yolunu unutmayın.",
            "Verbinden Sie die Zentrale über /30-Verbindungen mit zwei Filialen, tragen Sie statische und Default-Routen ein — und vergessen Sie den Rückweg nicht.",
        ),
        "DHCP və DNS xidmətləri": (
            "DHCP and DNS services",
            "Службы DHCP и DNS",
            "DHCP ve DNS hizmetleri",
            "DHCP- und DNS-Dienste",
        ),
        "Hər VLAN üçün DHCP hovuzu və relay qurun, serverdə DNS zonası yazın — daxili portal adla açılsın.": (
            "Set up a DHCP pool and relay for each VLAN and write a DNS zone on the server so the intranet portal opens by name.",
            "Настройте пул DHCP и relay для каждого VLAN и создайте зону DNS на сервере, чтобы внутренний портал открывался по имени.",
            "Her VLAN için bir DHCP havuzu ve relay kurun, sunucuda DNS bölgesi yazın — iç portal ad ile açılsın.",
            "Richten Sie für jedes VLAN einen DHCP-Pool und Relay ein und legen Sie auf dem Server eine DNS-Zone an, damit sich das Intranet-Portal per Name öffnet.",
        ),
        "İnternetə çıxış: NAT/PAT və port yönləndirmə": (
            "Internet access: NAT/PAT and port forwarding",
            "Выход в интернет: NAT/PAT и проброс портов",
            "İnternet erişimi: NAT/PAT ve port yönlendirme",
            "Internetzugang: NAT/PAT und Portweiterleitung",
        ),
        "Ofisi provayderə qoşun: ictimai ünvan, default route, PAT və yalnız veb port üçün yönləndirmə.": (
            "Connect the office to the ISP: public address, default route, PAT and forwarding for the web port only.",
            "Подключите офис к провайдеру: публичный адрес, маршрут по умолчанию, PAT и проброс только веб-порта.",
            "Ofisi servis sağlayıcıya bağlayın: genel adres, varsayılan rota, PAT ve yalnızca web portu için yönlendirme.",
            "Binden Sie das Büro an den Provider an: öffentliche Adresse, Default-Route, PAT und Weiterleitung nur für den Web-Port.",
        ),
        "Firewall: zonalar və DMZ": (
            "Firewall: zones and DMZ",
            "Межсетевой экран: зоны и DMZ",
            "Güvenlik duvarı: bölgeler ve DMZ",
            "Firewall: Zonen und DMZ",
        ),
        "Şəbəkə ekranında INSIDE, DMZ və OUTSIDE zonalarını qurun, saytı internetə yalnız 80/443 ilə açın və DMZ-ni daxili şəbəkədən ayırın.": (
            "Build INSIDE, DMZ and OUTSIDE zones on the firewall, publish the website to the internet on 80/443 only and keep the DMZ away from the internal network.",
            "Создайте на межсетевом экране зоны INSIDE, DMZ и OUTSIDE, откройте сайт в интернет только по портам 80/443 и отделите DMZ от внутренней сети.",
            "Güvenlik duvarında INSIDE, DMZ ve OUTSIDE bölgelerini kurun, siteyi internete yalnızca 80/443 ile açın ve DMZ'yi iç ağdan ayırın.",
            "Richten Sie auf der Firewall die Zonen INSIDE, DMZ und OUTSIDE ein, veröffentlichen Sie die Website nur über 80/443 im Internet und trennen Sie die DMZ vom internen Netz.",
        ),
        "Simsiz şəbəkə: işçi və qonaq SSID-ləri": (
            "Wireless network: staff and guest SSIDs",
            "Беспроводная сеть: SSID для сотрудников и гостей",
            "Kablosuz ağ: personel ve misafir SSID'leri",
            "WLAN: SSIDs für Mitarbeitende und Gäste",
        ),
        "İki Wi-Fi nöqtəsində işçi və qonaq şəbəkələrini ayrı VLAN-larda qurun: qonaqlar yalnız internetə çıxsın və bir-birini görməsin.": (
            "Set up staff and guest networks in separate VLANs on two Wi-Fi access points: guests get internet only and cannot see each other.",
            "Настройте на двух точках Wi-Fi сети для сотрудников и гостей в отдельных VLAN: гости выходят только в интернет и не видят друг друга.",
            "İki Wi-Fi erişim noktasında personel ve misafir ağlarını ayrı VLAN'larda kurun: misafirler yalnızca internete çıksın ve birbirini görmesin.",
            "Richten Sie auf zwei WLAN-Access-Points Mitarbeiter- und Gastnetze in getrennten VLANs ein: Gäste erreichen nur das Internet und sehen sich nicht gegenseitig.",
        ),
        "IP-ATS və IP telefoniya": (
            "IP PBX and IP telephony",
            "IP-АТС и IP-телефония",
            "IP santral ve IP telefon",
            "IP-Telefonanlage und IP-Telefonie",
        ),
        "Klinikada IP telefoniyanı işə salın: səs VLAN-ı, avtomatik sazlama, daxili nömrələr, zəng qrupu və 9 ilə şəhərə çıxış.": (
            "Bring IP telephony up in a clinic: voice VLAN, auto-provisioning, extensions, a ring group and dialing 9 for an outside line.",
            "Запустите IP-телефонию в клинике: голосовой VLAN, автонастройка, внутренние номера, группа вызова и выход в город через 9.",
            "Bir klinikte IP telefonu devreye alın: ses VLAN'ı, otomatik yapılandırma, dahili numaralar, çağrı grubu ve 9 ile şehir hattına çıkış.",
            "Nehmen Sie in einer Klinik die IP-Telefonie in Betrieb: Voice-VLAN, automatische Provisionierung, Nebenstellen, Rufgruppe und Amtsholung mit 9.",
        ),
        "Nasazlıq biletləri: şəbəkə": (
            "Trouble tickets: network",
            "Заявки о неисправностях: сеть",
            "Arıza kayıtları: ağ",
            "Störungstickets: Netzwerk",
        ),
        "Filialda bazar ertəsi səhəri gələn altı bileti bağlayın: əlaməti yoxlayın, kök səbəbi tapın və yalnız onu düzəldin.": (
            "Close six Monday-morning tickets at a branch office: verify the symptom, find the root cause and fix only that.",
            "Закройте шесть заявок, пришедших в филиал в понедельник утром: проверьте симптом, найдите первопричину и исправьте только её.",
            "Şubede pazartesi sabahı gelen altı kaydı kapatın: belirtiyi doğrulayın, kök nedeni bulun ve yalnızca onu düzeltin.",
            "Schließen Sie sechs Tickets, die am Montagmorgen in einer Filiale eingegangen sind: Symptom prüfen, Ursache finden und nur diese beheben.",
        ),
        "Server otağı: rack montajı və enerji": (
            "Server room: rack mounting and power",
            "Серверная: монтаж стойки и электропитание",
            "Sunucu odası: raf montajı ve enerji",
            "Serverraum: Rack-Montage und Stromversorgung",
        ),
        "Boş rəfə UPS, PDU, kommutator və serverləri quraşdırın, qidanı A/B xətləri üzrə ehtiyatlı qurun və elektrik kəsilməsinə hazır olun.": (
            "Mount a UPS, PDUs, a switch and servers in an empty rack, make power redundant across feeds A/B and get ready for a mains outage.",
            "Установите в пустую стойку ИБП, PDU, коммутатор и серверы, зарезервируйте питание по вводам A/B и подготовьтесь к отключению электричества.",
            "Boş bir rafa UPS, PDU, anahtar ve sunucuları monte edin, beslemeyi A/B hatları üzerinden yedekli kurun ve elektrik kesintisine hazırlanın.",
            "Montieren Sie USV, PDUs, Switch und Server in einem leeren Rack, legen Sie die Stromversorgung über die Zuleitungen A/B redundant aus und bereiten Sie sich auf einen Stromausfall vor.",
        ),
        "Kabellər, portlar və transiverlər": (
            "Cables, ports and transceivers",
            "Кабели, порты и трансиверы",
            "Kablolar, portlar ve transceiver'lar",
            "Kabel, Ports und Transceiver",
        ),
        "Binaları məsafəyə uyğun optika ilə birləşdirin, serveri DAC ilə qoşun, ofisi patch panel üzərindən kabelləyin və kommutatoru konsoldan sazlayın.": (
            "Link the buildings with fiber suited to the distance, connect the server with a DAC, cable the office through a patch panel and configure the switch from the console.",
            "Соедините здания оптикой, подходящей по расстоянию, подключите сервер DAC-кабелем, проложите кабели офиса через патч-панель и настройте коммутатор через консоль.",
            "Binaları mesafeye uygun fiberle birleştirin, sunucuyu DAC ile bağlayın, ofisi patch panel üzerinden kablolayın ve anahtarı konsoldan yapılandırın.",
            "Verbinden Sie die Gebäude mit zur Entfernung passender Glasfaser, schließen Sie den Server per DAC an, verkabeln Sie das Büro über ein Patchpanel und konfigurieren Sie den Switch über die Konsole.",
        ),
        "Nasazlıq biletləri: fiziki qat": (
            "Trouble tickets: physical layer",
            "Заявки о неисправностях: физический уровень",
            "Arıza kayıtları: fiziksel katman",
            "Störungstickets: physische Schicht",
        ),
        "Altı bilet: kəsik kabel, səhv transiver, sıradan çıxmış qida bloku, düşmüş avtomat, isinən rəf və boş birləşdirici — LED-lər və show əmrləri ilə səbəbi tapın.": (
            "Six tickets: a cut cable, a wrong transceiver, a failed power supply, a tripped breaker, an overheating rack and a loose connector — find each cause with LEDs and show commands.",
            "Шесть заявок: перерезанный кабель, неверный трансивер, отказавший блок питания, сработавший автомат, перегревающаяся стойка и разболтанный разъём — найдите причину по светодиодам и командам show.",
            "Altı kayıt: kopuk kablo, yanlış transceiver, arızalı güç kaynağı, atmış sigorta, aşırı ısınan raf ve gevşek konnektör — nedeni LED'ler ve show komutlarıyla bulun.",
            "Sechs Tickets: ein durchtrenntes Kabel, ein falscher Transceiver, ein ausgefallenes Netzteil, ein ausgelöster Sicherungsautomat, ein überhitztes Rack und ein lockerer Stecker — finden Sie jede Ursache mit LEDs und show-Befehlen.",
        ),
        "Server: BMC, RAID və əməliyyat sistemi": (
            "Server: BMC, RAID and operating system",
            "Сервер: BMC, RAID и операционная система",
            "Sunucu: BMC, RAID ve işletim sistemi",
            "Server: BMC, RAID und Betriebssystem",
        ),
        "Yeni serveri rəfə quraşdırın, BMC-ni idarəetmə şəbəkəsinə çıxarın, RAID 1 və hot spare yaradın, Linux-u virtual media ilə qurun və SSH ilə daxil olun.": (
            "Mount a new server in the rack, put its BMC on the management network, build RAID 1 with a hot spare, install Linux from virtual media and log in over SSH.",
            "Установите новый сервер в стойку, выведите BMC в сеть управления, создайте RAID 1 с горячим резервом, установите Linux с виртуального носителя и войдите по SSH.",
            "Yeni sunucuyu rafa monte edin, BMC'yi yönetim ağına çıkarın, RAID 1 ve hot spare oluşturun, Linux'u sanal ortamdan kurun ve SSH ile giriş yapın.",
            "Montieren Sie einen neuen Server im Rack, legen Sie dessen BMC ins Managementnetz, richten Sie RAID 1 mit Hot-Spare ein, installieren Sie Linux von virtuellen Medien und melden Sie sich per SSH an.",
        ),
        "Linux serverdə xidmətlər: veb və firewall": (
            "Services on a Linux server: web and firewall",
            "Службы на Linux-сервере: веб и межсетевой экран",
            "Linux sunucuda hizmetler: web ve güvenlik duvarı",
            "Dienste auf einem Linux-Server: Web und Firewall",
        ),
        "Serverin şəbəkəsini qalıcı düzəldin, nginx ilə daxili portalı dərc edin, ufw ilə SSH-ı yalnız IT şəbəkəsinə açın və həmkarınıza sudo hesabı verin.": (
            "Fix the server's network permanently, publish the intranet portal with nginx, open SSH to the IT network only with ufw and give a colleague a sudo account.",
            "Исправьте сеть сервера на постоянной основе, опубликуйте внутренний портал на nginx, откройте SSH только для ИТ-сети с помощью ufw и выдайте коллеге учётную запись с sudo.",
            "Sunucunun ağını kalıcı olarak düzeltin, nginx ile iç portalı yayımlayın, ufw ile SSH'yi yalnızca BT ağına açın ve meslektaşınıza sudo hesabı verin.",
            "Korrigieren Sie die Netzwerkeinstellungen des Servers dauerhaft, veröffentlichen Sie das Intranet-Portal mit nginx, öffnen Sie SSH per ufw nur für das IT-Netz und richten Sie für einen Kollegen ein sudo-Konto ein.",
        ),
        "Virtuallaşdırma: hipervizor və virtual maşınlar": (
            "Virtualization: hypervisor and virtual machines",
            "Виртуализация: гипервизор и виртуальные машины",
            "Sanallaştırma: hipervizör ve sanal makineler",
            "Virtualisierung: Hypervisor und virtuelle Maschinen",
        ),
        "BIOS-da virtuallaşdırmanı açın, hipervizoru quraşdırın, VLAN-lar üçün port qrupları yaradın, resurs limitləri daxilində iki VM qaldırın və yeniləmədən əvvəl snapshot alın.": (
            "Enable virtualization in the BIOS, install the hypervisor, create port groups for the VLANs, bring up two VMs within resource limits and take a snapshot before updating.",
            "Включите виртуализацию в BIOS, установите гипервизор, создайте группы портов для VLAN, запустите две ВМ в пределах ресурсов и сделайте снимок перед обновлением.",
            "BIOS'ta sanallaştırmayı açın, hipervizörü kurun, VLAN'lar için port grupları oluşturun, kaynak sınırları içinde iki VM ayağa kaldırın ve güncellemeden önce anlık görüntü alın.",
            "Aktivieren Sie die Virtualisierung im BIOS, installieren Sie den Hypervisor, legen Sie Portgruppen für die VLANs an, starten Sie zwei VMs innerhalb der Ressourcenlimits und erstellen Sie vor dem Update einen Snapshot.",
        ),
        "Nasazlıq biletləri: server": (
            "Trouble tickets: servers",
            "Заявки о неисправностях: серверы",
            "Arıza kayıtları: sunucular",
            "Störungstickets: Server",
        ),
        "Elektrik işlərindən sonra gələn altı server biletini bağlayın: jurnal, disk, BMC və konsolla kök səbəbi tapın və yalnız onu düzəldin.": (
            "Close six server tickets that arrived after electrical maintenance: use logs, disks, the BMC and the console to find the root cause and fix only that.",
            "Закройте шесть заявок по серверам, пришедших после электромонтажных работ: найдите первопричину по журналам, дискам, BMC и консоли и исправьте только её.",
            "Elektrik çalışmalarından sonra gelen altı sunucu kaydını kapatın: günlükler, diskler, BMC ve konsolla kök nedeni bulun ve yalnızca onu düzeltin.",
            "Schließen Sie sechs Server-Tickets, die nach Elektroarbeiten eingegangen sind: Finden Sie die Ursache anhand von Logs, Datenträgern, BMC und Konsole und beheben Sie nur diese.",
        ),
        "Yekun layihə: kampus şəbəkəsi və server otağı": (
            "Capstone: campus network and server room",
            "Итоговый проект: сеть кампуса и серверная",
            "Bitirme projesi: kampüs ağı ve sunucu odası",
            "Abschlussprojekt: Campusnetzwerk und Serverraum",
        ),
        "Fakültənin yeni binasını sıfırdan qurun: rəf və A/B qida, VLAN-lar, Linux serverdə portal və DNS, firewall ilə internet, tələbə Wi-Fi-ı, IP telefoniya və konfiqlərin təhvili.": (
            "Build a faculty's new building from scratch: rack and A/B power, VLANs, an intranet portal and DNS on a Linux server, internet through a firewall, student Wi-Fi, IP telephony and a clean config handover.",
            "Постройте новый корпус факультета с нуля: стойка и питание A/B, VLAN, портал и DNS на сервере Linux, интернет через межсетевой экран, студенческий Wi-Fi, IP-телефония и сдача конфигураций.",
            "Fakültenin yeni binasını sıfırdan kurun: raf ve A/B besleme, VLAN'lar, Linux sunucuda portal ve DNS, güvenlik duvarı ile internet, öğrenci Wi-Fi'ı, IP telefon ve yapılandırmaların teslimi.",
            "Bauen Sie das neue Gebäude einer Fakultät von Grund auf auf: Rack und A/B-Stromversorgung, VLANs, Portal und DNS auf einem Linux-Server, Internet über eine Firewall, Studierenden-WLAN, IP-Telefonie und saubere Übergabe der Konfigurationen.",
        ),
    },
    "courses.resource_lab": {
        "Laboratoriyada aç": ("Open in lab", "Открыть в лаборатории", "Laboratuvarda aç", "Im Labor öffnen"),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
