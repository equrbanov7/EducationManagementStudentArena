// İT laboratoriyası · «Nasazlıq biletləri: server» (səviyyə 3, bilet rejimi, nasazlıq axtarışı).
// build() beş işləyən Linux serverini qurur (portal, fayl serveri RAID 5 ilə, baza, tətbiq, ehtiyat nüsxə), sonra
// həftəsonu «planlı elektrik işləri» bəhanəsi ilə altı MÜSTƏQİL nasazlıq vurur və serverləri yenidən yükləyir:
// nginx konfiq səhvi, RAID 5-də xarab disk, xidmət hesabının parolunun vaxtı, /var-ın dolması, netplan-da TAB,
// BIOS-da yüklənmə sırası. Hər bilet öz serverinin öz alt sistemini yoxlayır — istənilən ardıcıllıqla həll olunur.
import {parseNetplan} from "../sim/server/netcfg.js";

const PC_HR = "pcHr", PC_IT = "pcIt", CORE = "core";
const SRV = {
    portal: {id: "srvPortal", name: "SRV-PORTAL", host: "srv-portal", ip: "10.70.10.11", pkgs: ["nginx"]},
    file: {id: "srvFile", name: "SRV-FILE", host: "srv-file", ip: "10.70.10.12", pkgs: ["samba"]},
    db: {id: "srvDb", name: "SRV-DB", host: "srv-db", ip: "10.70.10.13", pkgs: ["mariadb-server"]},
    app: {id: "srvApp", name: "SRV-APP", host: "srv-app", ip: "10.70.10.14", pkgs: []},
    bak: {id: "srvBak", name: "SRV-BACKUP", host: "srv-backup", ip: "10.70.10.15", pkgs: []},
};
const PASS = "Semkir2026srv", GW = "10.70.10.1", DNS = "10.70.10.1";
const LOG = "/var/log/app/debug.log";
const PORTAL = ["<html><head><title>ŞES daxili portal</title></head><body>", "<h1>Şəmkir Elektrik Şəbəkələri — daxili portal</h1>",
    "<p>Növbətçi dispetçer: 24/7, daxili 105. Məzuniyyət ərizələri: kadrlar şöbəsi.</p>", "</body></html>"];
const NETPLAN_APP = ["network:", "  version: 2", "  ethernets:", "    eno1:", "      dhcp4: false", "      addresses:", `        - ${SRV.app.ip}/24`,
    "      routes:", "        - to: default", `          via: ${GW}`, "      nameservers:", `        addresses: [${DNS}]`];

const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (r, text, ping) => ({ok: !!r.ok, text, detail: r.ok ? "" : r.detail || text, ...(ping && !r.ok ? {ping} : {})});

const CORE_CLI = ["enable", "configure terminal", "hostname CORE-SES", "ip routing",
    "vlan 10", "name SERVER", "vlan 20", "name OFIS", "vlan 99", "name MGMT", "exit",
    "interface range gi0/1 - 8", "description OFIS", "switchport mode access", "switchport access vlan 20", "exit",
    "interface range gi0/11 - 15", "description SERVER", "switchport mode access", "switchport access vlan 10", "exit",
    "interface range gi0/16 - 20", "description MGMT-BMC", "switchport mode access", "switchport access vlan 99", "exit",
    "interface vlan 10", "ip address 10.70.10.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 20", "ip address 10.70.20.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 99", "ip address 10.70.99.1 255.255.255.0", "no shutdown", "end", "write memory"];

// ── düzəlişlər (solution və solve() eyni bloklardan) ──
const FIX = {
    portal: ["systemctl status nginx", "journalctl -u nginx -n 20", "nginx -t", "sed -i 's/default_server$/default_server;/' /etc/nginx/sites-enabled/default", "nginx -t", "systemctl restart nginx", "systemctl is-active nginx"],
    account: ["chage -l yedek", "chage -d 2026-12-04 -M 99999 yedek", "chage -l yedek"],
    db: ["systemctl status mariadb", "df -h", "du -sh /var/log/*", "ls -la /var/log/app", `truncate -s 0 ${LOG}`, "df -h /var", "systemctl restart mariadb", "systemctl status mariadb"],
    app: ["ip a", "netplan apply", "cat /etc/netplan/01-netcfg.yaml", "write /etc/netplan/01-netcfg.yaml <<EOF", ...NETPLAN_APP, "EOF", "netplan apply", "ip a", `ping -c 2 ${GW}`],
};

export default {
    id: "it_tshoot_server",
    title: "Nasazlıq biletləri: server",
    goal: "Həftəsonu elektrik işlərindən sonra bazar ertəsi gələn altı server biletini bağlayın: hər birində əlaməti yoxlayın, jurnal, disk, BMC və konsol vasitəsilə kök səbəbi tapın və yalnız onu düzəldin.",
    level: 3, minutes: 55, track: "troubleshoot", mode: "ticket", startView: "room",
    ticket: {subject: "Server otağı: bazar ertəsi səhəri 6 müraciət", from: "İT şöbəsinin rəhbəri Vüqar Əlizadə", priority: 3, slaMinutes: 60},
    brief: [
        "«Şəmkir Elektrik Şəbəkələri» ASC-nin server otağında şənbə günü planlı işlər aparılıb: «Enerji Servis» podratçısı UPS batareyalarını dəyişib. Cümə axşamı bütün serverlər söndürülüb, bazar günü podratçının mühəndisi onları yenidən yandırıb və «hamısı yaşıl yanır» deyə gedib. Bazar ertəsi 08:30-da dəstək növbəsinə altı müraciət düşüb.",
        `Serverlər (SERVER VLAN-ı 10.70.10.0/24, şlüz ${GW}): SRV-PORTAL (.11, daxili portal), SRV-FILE (.12, fayl serveri, RAID 5), SRV-DB (.13, mühasibatlıq bazası), SRV-APP (.14, dispetçer proqramı), SRV-BACKUP (.15, gecə ehtiyat nüsxələri). Hamısında giriş: admin / ${PASS}. BMC-lər idarəetmə VLAN-ındadır (10.70.99.11–15, admin / admin) — konsol, sensorlar, disklər və hadisə jurnalı (SEL) oradan görünür.`,
        "Elektrikçilər deyir ki, bazar günü qida veriləndə «bir anlıq gərginlik sıçrayışı» olub, və bəzi işçilər hər şeyi buna bağlayır. Podratçı isə xəbər verir ki, «bir serveri yoxlamaq üçün diaqnostika diskindən yükləmişdi».",
        "Hər bilet ayrıca nasazlıqdır. Əvvəl əlaməti öz gözünüzlə görün, sonra jurnallara və göstəricilərə baxın, yalnız səbəbi düzəldin. Serverləri «hər ehtimala qarşı» yenidən yükləmək və diskləri formatlamaq qadağandır.",
    ],
    rootCauses: [
        {id: "latent", text: "Bir-biri ilə bağlı olmayan, əvvəlcədən mövcud problemlər: yoxlanmamış konfiqurasiya dəyişiklikləri, izlənməyən disk/RAID və hesab vəziyyəti, podratçının BIOS dəyişikliyi — yenidən yüklənmə onları üzə çıxardı", correct: true},
        {id: "surge", text: "Bazar günü qida verilərkən gərginlik sıçrayışı serverləri zədələyib", why: "Sıçrayış olsaydı, PSU-lar və ana platalar sıradan çıxardı. Yalnız bir disk xarab oldu (köhnə disklər tez-tez məhz söndürüb-yandırmada ölür), qalan biletlərin hamısı konfiqurasiya və ayarlarla həll olundu."},
        {id: "attack", text: "Kiberhücum — kimsə serverlərdə ayarları dəyişib", why: "Dəyişikliklərin hamısının izahı var: köhnə redaktə edilib yoxlanmamış fayllar, parolun vaxtı, podratçının yüklənmə sırası. Jurnallarda yad giriş izi yox idi."},
        {id: "ups", text: "Yeni UPS batareyaları serverlərə kifayət qədər güc vermir", why: "BMC sensorlarında PSU-lar «AC OK» göstərir, serverlər sönmür — qida problemi yoxdur."},
    ],
    inventory: [{model: "srv-1u", count: 1}],
    build(lab) {
        const S = lab.server;
        lab.rack("rack1", {name: "RƏF-SERVER", units: 24});
        lab.add("sw-l3-24x", {id: CORE, name: "CORE-SES", on: true, pos: {x: 0, y: -170}});
        lab.add("pc", {id: PC_HR, name: "PC-KADR", on: true, pos: {x: -200, y: -300}});
        lab.add("pc", {id: PC_IT, name: "PC-IT", on: true, pos: {x: 200, y: -300}});
        lab.physical.mount(CORE, "rack1", 22);
        lab.connect({dev: PC_HR, port: "eth0"}, {dev: CORE, port: "Gi0/1"}, "cat6");
        lab.connect({dev: PC_IT, port: "eth0"}, {dev: CORE, port: "Gi0/2"}, "cat6");
        Object.values(SRV).forEach((s, i) => {
            lab.add("srv-1u", {id: s.id, name: s.name, pos: {x: -360 + i * 180, y: 0}});
            lab.physical.mount(s.id, "rack1", 4 + i * 2);
            lab.connect({dev: s.id, port: "eno1"}, {dev: CORE, port: `Gi0/${11 + i}`}, "cat6");
            lab.connect({dev: s.id, port: "bmc"}, {dev: CORE, port: `Gi0/${16 + i}`}, "cat6");
        });
        lab.run(CORE, CORE_CLI);
        lab.pc.setStatic(PC_HR, {ip: "10.70.20.31", mask: 24, gateway: "10.70.20.1", dns: [DNS]});
        lab.pc.setStatic(PC_IT, {ip: "10.70.20.50", mask: 24, gateway: "10.70.20.1", dns: [DNS]});
        Object.values(SRV).forEach((s, i) => {
            const spec = {os: "linux", hostname: s.host, pass: PASS, ip: `${s.ip}/24`, gateway: GW, dns: [DNS], packages: s.pkgs,
                bmc: {ip: `10.70.99.${11 + i}`, mask: "255.255.255.0", gateway: "10.70.99.1"}};
            if (s === SRV.file) Object.assign(spec, {disks: [{sizeGB: 960, type: "ssd"}, {sizeGB: 960, type: "ssd"}, {sizeGB: 960, type: "ssd"}, null], raid: {level: 5, disks: [0, 1, 2]}});
            if (s === SRV.db) Object.assign(spec, {scheme: "manual", parts: {boot: 2, swap: 4, var: 40}});
            const r = S.provision(s.id, spec);
            if (!r.ok) throw new Error(`it_tshoot_server: ${s.name} — ${r.detail || r.error}`);
        });
        S.sh(SRV.portal.id, ["write /var/www/html/index.html <<EOF", ...PORTAL, "EOF", "systemctl reload nginx"]);
        S.sh(SRV.file.id, ["useradd -m -s /bin/bash yedek", "passwd yedek", "Yedek2026gece", "Yedek2026gece"]);
        // ── həftəsonu: nasazlıqlar ──
        S.fault(SRV.portal.id, "svc-config", {unit: "nginx"});                // 1: kimsə listen sətrini redaktə edib, test etməyib
        S.fault(SRV.file.id, "disk-fail", {slot: 1});                         // 2: söndürüb-yandırmada disk öldü
        S.fault(SRV.file.id, "pw-expired", {user: "yedek"});                  // 3: xidmət hesabının parolu 90 gün siyasəti ilə bitdi
        S.fault(SRV.db.id, "disk-full", {path: LOG});                          // 4: debug jurnalı unudulub, /var doldu
        S.fault(SRV.app.id, "bad-netplan", {kind: "indent"});                 // 5: netplan redaktə edilib, «apply» edilməyib
        S.fault(SRV.bak.id, "boot-order", {});                                // 6: podratçı diaqnostika üçün PXE/CD-ni birinci qoyub
        for (const s of Object.values(SRV)) { S.power(s.id, "reset"); S.fastForward(s.id); }
        lab.log("Bazar ertəsi, 08:30 — dəstək növbəsinə 6 bilet düşüb. Bazar günü bütün serverlər yenidən yandırılıb.", {level: "warn"});
    },
    fns: {
        portal(lab) {
            return verdict([
                item(lab.checks.run({type: "service", dev: SRV.portal.id, name: "nginx", up: true, enabled: true}), "SRV-PORTAL: nginx işləyir və enable-dir"),
                item(lab.checks.run({type: "http", from: PC_HR, url: SRV.portal.ip, expect: "daxili portal"}), `PC-KADR → ${SRV.portal.ip}: portal açılır`, {from: PC_HR, to: SRV.portal.ip}),
            ]);
        },
        app(lab) {
            const files = lab.dev(SRV.app.id)?.os?.files || {};
            const plans = Object.keys(files).filter(p => /^\/etc\/netplan\/[^/]+\.ya?ml$/.test(p)).map(p => parseNetplan(files[p], p));
            const bad = plans.find(r => !r.ok);
            const has = plans.some(r => r.ok && Object.values(r.ifaces).some(i => i.addrs.some(a => a.ip === SRV.app.ip)));
            return verdict([
                {ok: !bad && has, text: "SRV-APP: netplan faylı düzgündür", detail: bad ? `${bad.error} — fayl düzəlməyincə yenidən yüklənmədə şəbəkə qalxmayacaq.` : has ? "" : `Netplan faylında ${SRV.app.ip} ünvanı yoxdur.`},
                item(lab.checks.run({type: "ping", from: PC_IT, to: SRV.app.ip}), `PC-IT → SRV-APP ${SRV.app.ip} (ping)`, {from: PC_IT, to: SRV.app.ip}),
                item(lab.checks.run({type: "tcp", from: PC_IT, to: SRV.app.ip, port: 22}), "PC-IT → SRV-APP SSH", {from: PC_IT, to: SRV.app.ip}),
            ]);
        },
        backup(lab) {
            const d = lab.dev(SRV.bak.id);
            const order = (d.hw?.boot?.order || []).filter(x => x !== "none");
            const first = order[0];
            return verdict([
                item(lab.checks.run({type: "os", dev: SRV.bak.id, state: "running"}), "SRV-BACKUP işləyir"),
                {ok: first === "disk", text: "Yüklənmə sırasında disk birincidir",
                    detail: first === "disk" ? "" : `BIOS-da yüklənmə sırası: ${order.join(" → ") || "boş"} — birdəfəlik yüklənmə (F11) bu gün işləyər, amma növbəti yenidən yüklənmədə server yenə PXE-də ilişəcək. Diski birinci qoyun.`},
                item(lab.checks.run({type: "ping", from: PC_IT, to: SRV.bak.ip}), `PC-IT → SRV-BACKUP ${SRV.bak.ip}`, {from: PC_IT, to: SRV.bak.ip}),
            ]);
        },
    },
    tasks: [
        {id: "bilet-1", text: "Bilet 1 · Ülviyyə Səfərova (kadrlar): «Daxili portal səhər açılmır, brauzer „Bu sayta qoşulmaq mümkün deyil“ yazır. Cümə günü işləyirdi.» — PC-KADR portalı açsın", check: {type: "fn", id: "portal"}, hints: [
            "«Qoşulmaq mümkün deyil» (connection refused) — server cavab verir, amma 80-ci portda dinləyən proqram yoxdur. Şəbəkəyə yox, veb xidmətinə baxın.",
            "SRV-PORTAL: «systemctl status nginx» və «journalctl -u nginx» səhvin faylını və sətrini göstərir; «nginx -t» konfiqi xidməti işə salmadan yoxlayır.",
            "/etc/nginx/sites-enabled/default, 2-ci sətir: «listen 80 default_server» sonunda «;» yoxdur. Əlavə edin → nginx -t → systemctl restart nginx.",
        ]},
        {id: "bilet-2", text: "Bilet 2 · Nicat Məmmədov (növbətçi texnik): «SRV-FILE-ın qabağında bir disk qırmızı yanır, BMC-dən „Virtual disk degraded“ məktubu gəlib. Fayllar hələ açılır.» — SRV-FILE-ın RAID 5 massivi optimal vəziyyətə qayıtsın", check: {type: "raid", dev: SRV.file.id, level: 5, state: "optimal"}, hints: [
            "RAID 5 bir diskin itkisinə dözür — fayllar ona görə hələ açılır. Amma ikinci disk də getsə, bütün məlumat itəcək: degraded vəziyyət təcili işdir.",
            "SRV-FILE-ın BMC-si → «Saxlama»: hansı yuvanın disk FAILED-dir; «Hadisə jurnalı» (SEL) nə vaxt xarab olduğunu deyir. Disk isti dəyişdirilə bilər (hot-swap) — serveri söndürmək lazım deyil.",
            "«Fiziki» tab → Disk yuvaları: yuva 1-dəki xarab diski «Çıxar», eyni yuvaya ən azı eyni ölçüdə (SSD 960 GB) disk taxın — rebuild özü başlayır; BMC-də faizi izləyin.",
        ]},
        {id: "bilet-3", text: "Bilet 3 · Avtomatik hesabat (ehtiyat sistemi): «Gecə ehtiyat nüsxəsi alınmadı: yedek@srv-file — „Your password has expired“.» — SRV-FILE-da «yedek» xidmət hesabının parolu işlək olsun", check: {type: "all", of: [{type: "user", dev: SRV.file.id, name: "yedek", expired: false}, {type: "user", dev: SRV.file.id, name: "yedek", password: true}]}, hints: [
            "Xidmət hesabları (skriptlərin istifadə etdiyi) interaktiv parol dəyişmə tələbinə cavab verə bilmir. Parolun yaşlanma siyasəti onlar üçün ayrıca qurulur.",
            "SRV-FILE: «sudo chage -l yedek» — «Password expires: password must be changed». «passwd -S yedek» də vəziyyəti göstərir.",
            "sudo chage -d 2026-12-04 -M 99999 yedek (son dəyişmə bu gün, müddət limitsiz) və ya sudo passwd yedek ilə yeni parol (onda ehtiyat skriptində də dəyişin).",
        ]},
        {id: "bilet-4", text: "Bilet 4 · Səbinə Hüseynova (mühasibatlıq): «Mühasibat proqramı „Can't connect to MySQL server“ yazır, hesabatı bu gün təhvil verməliyəm!» — SRV-DB-də baza işləsin və /var bölməsində yer olsun", check: {type: "all", of: [{type: "disk", dev: SRV.db.id, mount: "/var", maxUsePct: 80}, {type: "service", dev: SRV.db.id, name: "mariadb", up: true}]}, hints: [
            "Baza xidməti qalxmırsa, səbəb onun jurnalındadır. «No space left on device» — disk doludursa, heç bir yazan xidmət işləməz.",
            "SRV-DB: «systemctl status mariadb», sonra «df -h» — hansı bölmə 100 %-dir? «du -sh /var/log/*» yeri kimin tutduğunu göstərir.",
            `/var/log/app/debug.log 39 GB-dır (proqramçının unudulmuş debug jurnalı): sudo truncate -s 0 ${LOG} → df -h /var → sudo systemctl restart mariadb.`,
        ]},
        {id: "bilet-5", text: "Bilet 5 · Elçin Quliyev (dispetçer): «Növbə proqramı „server tapılmadı“ deyir. Dünən gecə IT-dən kimsə serverdə nəsə dəyişəcəkdi.» — SRV-APP şəbəkədə əlçatan olsun və netplan faylı düzgün olsun", check: {type: "fn", id: "app"}, hints: [
            "Server yanılıdır, amma şəbəkədə görünmür — demək, ya link, ya da IP ayarı. Şəbəkədən çatmırsınızsa, BMC-nin uzaq konsolundan girin.",
            "SRV-APP konsolu: «ip a» — eno1-də IPv4 ünvanı varmı? «sudo netplan apply» faylın səhvini sətir nömrəsi ilə göstərir.",
            "/etc/netplan/01-netcfg.yaml, 7-ci sətir abzası TAB ilə yazılıb — YAML yalnız boşluq qəbul edir. «addresses:» sətrini 6 boşluqla yazın → sudo netplan apply → ip a.",
        ]},
        {id: "bilet-6", text: "Bilet 6 · Monitorinq (növbətçi mühəndis Fərid Əliyev): «SRV-BACKUP bazar günündən ping-ə cavab vermir, gecə ehtiyat işi başlamadı.» — SRV-BACKUP diskdən yüklənsin və növbəti yenidən yüklənmədə də belə qalsın", check: {type: "fn", id: "backup"}, hints: [
            "Server yanılıdır, amma əməliyyat sistemi cavab vermir. Ekranda nə yazıldığını görmək lazımdır — server otağına getmədən bunu BMC edir.",
            "SRV-BACKUP-un BMC-si → «Uzaq konsol»: «No bootable device» və yüklənmə sırası. BMC → «Qida» səhifəsində də BIOS sırası yazılır. Podratçının sözlərini xatırlayın.",
            "Serveri sıfırlayın → POST zamanı F2 → Boot: 1-ci Hard Disk → Save & Exit. Birdəfəlik yüklənmə (F11) bu günü xilas edir, amma sıranı düzəltmir.",
        ]},
    ],
    solution: {
        summary: "Hər bilet üçün: əlaməti istifadəçinin yerindən təkrarlayın → serverin öz göstəricilərinə baxın (systemctl/journalctl, df/du, BMC saxlama və SEL, ip a/netplan, uzaq konsol) → yalnız kök səbəbi düzəldin → istifadəçinin yerindən yenidən yoxlayın.",
        steps: [
            {text: "Bilet 1: PC-KADR-da «curl 10.70.10.11» → Connection refused (şəbəkə var, xidmət yoxdur). SRV-PORTAL-da (admin, «sudo -i»): nginx failed, jurnalda «directive \"listen\" is not terminated by \";\"». Kimsə faylı redaktə edib, «nginx -t» etməyib; yenidən yüklənəndə səhv üzə çıxıb.", dev: SRV.portal.id, cli: FIX.portal},
            {text: "Bilet 2: SRV-FILE BMC → Saxlama: Bay 1 FAILED, VD0 RAID 5 degraded; SEL: «Drive Bay 1: drive fault detected». «Fiziki» tab → Disk yuvaları → yuva 1 «Çıxar» → «SSD 960 GB» tax. Rebuild avtomatik başlayır (BMC-də faiz), bitəndə massiv optimal olur.",
                note: "Alternativ: boş yuva 3-ə disk taxıb onu hot spare etmək — kontroller onu dərhal massivə qoşur. Gələcək üçün bu serverə daimi hot spare tövsiyə olunur."},
            {text: "Bilet 3: SRV-FILE-da yedek hesabının parol vəziyyəti — «password must be changed». Xidmət hesabının parol müddətini limitsiz edin.", dev: SRV.file.id, cli: FIX.account,
                note: "Real mühitdə xidmət hesabları üçün parol əvəzinə SSH açarı istifadə edilir."},
            {text: "Bilet 4: SRV-DB-də mariadb failed — «Disk is full … No space left on device». df -h: /var 100 %. du: /var/log/app 39 GB. Faylı silmək əvəzinə «truncate» — yazan proses faylı açıq saxlayırsa, silinmiş fayl yeri boşaltmır.", dev: SRV.db.id, cli: FIX.db,
                note: "Sonra proqramçılara xəbər verin: debug jurnalı söndürülsün və logrotate qurulsun."},
            {text: "Bilet 5: PC-IT-dən ping .14 getmir. SRV-APP-a BMC uzaq konsolundan girin: eno1-də IPv4 yoxdur; «netplan apply» → «Invalid YAML … tabs are not allowed». Faylı boşluqlarla yenidən yazın (nano ilə 7-ci sətri düzəltmək kifayətdir) və tətbiq edin.", dev: SRV.app.id, cli: FIX.app},
            {text: "Bilet 6: SRV-BACKUP BMC → Uzaq konsol: «PXE-E18 … Boot Failed: Virtual CD/DVD … No bootable device», sıra: Network → CD. Qida → Sıfırla → POST-da F2 → Boot Order: 1st Hard Disk → Save & Exit. Server diskdən yüklənir.", dev: PC_IT, cli: [`ping ${SRV.bak.ip}`]},
            {text: "Bütün biletləri bağlayarkən kök səbəbi qeyd edin və «dəyişiklik jurnalı» təklif edin: hər konfiq dəyişikliyi test edilsin (nginx -t, netplan try), xidmət hesablarının parol siyasəti ayrıca olsun, RAID/disk/doluluq monitorinqi xəbərdarlıq göndərsin."},
        ],
        why: "Yenidən yüklənmə çox vaxt problem yaratmır — onu üzə çıxarır: yaddaşda işləyən köhnə konfiq yerinə diskdəki səhv fayl yüklənir, yorğun disk söndürüb-yandırmada ölür, podratçının BIOS dəyişikliyi qüvvəyə minir. Ona görə nasazlıq axtarışında hər əlaməti öz alətinə yönəldirik: xidmət → systemctl/journalctl, yer → df/du, aparat → BMC (saxlama, SEL, sensorlar), şəbəkə → ip a/netplan, yüklənmə → uzaq konsol. Ümumi bəhanəyə («gərginlik sıçrayışı») inanmaq əvəzinə hər bileti sübutla bağlamaq və yalnız kök səbəbi dəyişmək yeni nasazlıqların qarşısını alır.",
    },
    solve(lab) {
        const S = lab.server;
        S.sh(SRV.portal.id, FIX.portal);
        S.disk.pull(SRV.file.id, 1);
        S.disk.insert(SRV.file.id, 1, {sizeGB: 960, type: "ssd"});
        S.fastForward(SRV.file.id);                                           // rebuild bitənə qədər
        S.sh(SRV.file.id, FIX.account);
        S.sh(SRV.db.id, FIX.db);
        S.sh(SRV.app.id, FIX.app);
        S.bios.set(SRV.bak.id, {order: ["disk", "cd", "pxe"]});
        S.power(SRV.bak.id, "reset");
        S.fastForward(SRV.bak.id);
        lab.changed("server", {});
    },
    learn: [
        "«Connection refused» — host cavab verir, port bağlıdır (xidmət dayanıb); «timed out» — paket çatmır (şəbəkə/firewall).",
        "systemctl status + journalctl -u <xidmət> — xidmətin niyə qalxmadığının birinci mənbəyi. Konfiqi dəyişəndən sonra həmişə test: nginx -t, sshd -t, named-checkconf.",
        "df -h — bölmələrin doluluğu; du -sh — yeri kim tutur. İşləyən prosesin açıq faylını silmək yer boşaltmır — truncate və ya xidməti yenidən başlatmaq.",
        "RAID 5 bir diskin itkisinə dözür; degraded vəziyyətdə ikinci itki = bütün məlumat. Xarab disk isti dəyişdirilir, rebuild avtomatik başlayır; hot spare bunu insan gözləmədən edir.",
        "BMC: uzaq konsol (yüklənmə ekranı), saxlama (disk rolları), SEL (hadisə jurnalı), sensorlar (PSU, temperatur) — server otağına getmədən aparat diaqnostikası.",
        "Netplan YAML-dır: abzas yalnız boşluqla; «netplan apply» səhvi sətir nömrəsi ilə göstərir, «netplan try» isə səhv ayarı avtomatik geri qaytarır.",
        "Parol yaşlanması (chage): xidmət hesablarının parolu bitəndə avtomatik işlər dayanır — onlar üçün ayrıca siyasət və ya SSH açarı.",
        "Yüklənmə sırası BIOS-da saxlanılır; birdəfəlik yüklənmə (F11 / BMC boot once) sıranı dəyişmir.",
    ],
    cheats: [
        {cmd: "systemctl status <xidmət>", text: "Xidmətin vəziyyəti və son jurnal sətirləri"},
        {cmd: "journalctl -u nginx -n 20", text: "Xidmətin son 20 jurnal sətri"},
        {cmd: "nginx -t", text: "nginx konfiqurasiyasını yoxlamaq"},
        {cmd: "df -h · du -sh /var/log/*", text: "Bölmələrin doluluğu · qovluqların ölçüsü"},
        {cmd: "truncate -s 0 <fayl>", text: "Faylı sıfırlamaq (açıq fayl üçün də yer boşalır)"},
        {cmd: "chage -l <istifadəçi>", text: "Parolun yaşlanma məlumatı"},
        {cmd: "chage -d 2026-12-04 -M 99999 <istifadəçi>", text: "Parol müddətini yeniləmək / limitsiz etmək"},
        {cmd: "ip a · sudo netplan apply", text: "Ünvanlar · netplan faylını tətbiq (səhvləri göstərir)"},
        {cmd: "BMC → Saxlama / Hadisə jurnalı", text: "Disk rolları, RAID vəziyyəti, SEL"},
        {cmd: "BMC → Uzaq konsol", text: "Serverin ekranı (POST, «No bootable device»)"},
        {cmd: "F2 (POST) → Boot", text: "Yüklənmə sırasını dəyişmək"},
        {cmd: "lsblk · passwd -S <istifadəçi>", text: "Disklər və bölmələr · hesabın parol vəziyyəti"},
    ],
};
