// İT laboratoriyası · «Server: BMC, RAID və əməliyyat sisteminin quraşdırılması» (səviyyə 2, server, sərt qida rejimi).
// Stenddə yeni SRV-1U qutusu durur: yuvaları boşdur, BMC-nin ünvanı yoxdur, BIOS-da CD/DVD yüklənmə sırasında birincidir
// (quraşdırmadan sonra ISO çıxarılmasa server yenə quraşdırıcını açır — bu, dərsin «tələsi»dir). Tələbə serveri rəfə
// bərkidir, iki PSU-nu A/B PDU-larına, eno1-i server VLAN-ına, BMC portunu idarəetmə VLAN-ına qoşur, BIOS-da BMC
// ünvanını verir, standart parolu dəyişir, disk taxıb RAID 1 + hot spare yaradır, ISO-nu BMC virtual mediası ilə qoşub
// Linux-u statik IP ilə quraşdırır, ISO-nu çıxarıb (və ya yüklənmə sırasını dəyişib) sistemi diskdən yükləyir.
const SRV = "srv1", RACK = "rack1", CORE = "core", ADMIN = "pcAdmin";
const HOST = "srv-jurnal", USER = "rauf", PASS = "Gence2026srv", BMC_PASS = "Gence2026bmc";
const IP = "10.20.10.21", GW = "10.20.10.1", DNS = "10.20.10.10";
const BMC_IP = "10.20.99.21", BMC_GW = "10.20.99.1";
const VLAN_DATA = 10, VLAN_MGMT = 99;

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (r, text, ping) => ({ok: !!r.ok, text, detail: r.ok ? "" : r.detail || text, ...(ping && !r.ok ? {ping} : {})});
const isData = p => p.media === "rj45" && !p.role;
const portVlan = p => (p?.l2 && p.l2.mode !== "trunk" ? Number(p.l2.vlan || 1) : null);

/** Server portunun o biri ucu: kommutator portu və onun access VLAN-ı. → {peer, vlan, text} */
function landing(lab, portId) {
    const port = lab.port({dev: SRV, port: portId});
    if (!port?.link) return {peer: null, vlan: null};
    const peer = lab.peer({dev: SRV, port: portId});
    return {peer, vlan: portVlan(peer?.port), cable: lab.world.links[port.link]?.cable};
}

const CORE_CLI = ["enable", "configure terminal", "hostname CORE-KOLLEC", "ip routing",
    "vlan 10", "name SERVER", "vlan 20", "name IT", "vlan 99", "name MGMT", "exit",
    "interface gi0/1", "description PC-ADMIN", "switchport mode access", "switchport access vlan 20", "exit",
    "interface range gi0/5 - 8", "description SERVER", "switchport mode access", "switchport access vlan 10", "exit",
    "interface range gi0/9 - 12", "description IT-OTAQ", "switchport mode access", "switchport access vlan 20", "exit",
    "interface range gi0/21 - 23", "description MGMT-BMC", "switchport mode access", "switchport access vlan 99", "exit",
    "interface vlan 10", "ip address 10.20.10.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 20", "ip address 10.20.20.1 255.255.255.0", "no shutdown", "exit",
    "interface vlan 99", "ip address 10.20.99.1 255.255.255.0", "no shutdown", "end", "write memory"];

const INSTALL = {hostname: HOST, user: USER, pass: PASS, fullName: "Rauf Huseynov", addr: `${IP}/24`, gw: GW, dns: DNS, ssh: true};

export default {
    id: "it_server_install",
    title: "Server: BMC, RAID və əməliyyat sisteminin quraşdırılması",
    goal: "Yeni rack serverini rəfə quraşdırın və qoşun, BMC-ni idarəetmə şəbəkəsinə çıxarın, RAID 1 və hot spare yaradın, Linux-u BMC virtual mediası ilə statik IP-də quraşdırın və serveri SSH ilə idarə olunan vəziyyətə gətirin.",
    level: 2, minutes: 45, track: "server", mode: "build", startView: "room",
    brief: [
        "«Gəncə Dövlət Regional Kolleci» elektron jurnal sistemi üçün yeni server alıb. Qutu server otağındakı stendə qoyulub: SRV-JURNAL (SRV-1U, 32 GB RAM, dörd boş disk yuvası). Anbardan onunla bərabər bir qutu disk gəlib — içində həm 960 GB-lıq, həm də köhnə serverlərdən qalmış 480 GB-lıq SSD-lər, bir neçə HDD var.",
        "İT bölməsinin rəhbəri Rauf Hüseynovun qaydaları: hər server iki qida blokuna malikdir və onlar fərqli xətlərə (PDU-A və PDU-B) qoşulur; məlumat portu SERVER VLAN-ına (10, 10.20.10.0/24), BMC isə ayrıca idarəetmə VLAN-ına (99, 10.20.99.0/24) gedir. CORE-KOLLEC kommutatorunda portların təsviri (description) yazılıb. Fabrikdən gələn BMC parolu admin/admin bütün dünyaya məlumdur və ilk gün dəyişdirilir (yeni parol: Gence2026bmc).",
        "Sistem diski güzgülənməlidir (RAID 1, iki eyni SSD, hər biri ən azı 960 GB) və bir disk xarab olarsa bərpa gecə özü başlasın deyə rəfdə ehtiyat (hot spare) disk dayanmalıdır. ISO obrazları (Linux Server 24 LTS) BMC-nin virtual media bölməsindədir — server otağına flaş kart gətirmək qadağandır.",
        `Ünvan planı: SRV-JURNAL ${IP}/24, şlüz ${GW}, DNS ${DNS} (SRV-DC); BMC ${BMC_IP}/24, şlüz ${BMC_GW}. Server adı ${HOST}, inzibatçı hesabı ${USER} (parol ${PASS}). Rauf müəllim serveri öz kompüterindən (PC-ADMIN, IT VLAN-ı) SSH ilə idarə edəcək — sizdən sonra serverə yalnız şəbəkədən qoşulacaq.`,
    ],
    inventory: [{model: "pdu-8", count: 1}, {model: "sw-8", count: 1}, {model: "kvm-8", count: 1}],
    build(lab) {
        const P = lab.physical, S = lab.server;
        lab.rack(RACK, {name: "RƏF-SERVER", units: 24});
        lab.add("pdu-8", {id: "pdua", name: "PDU-A"});
        lab.add("pdu-8", {id: "pdub", name: "PDU-B"});
        P.mount("pdua", RACK, 1); P.setFeed("pdua", "A");
        P.mount("pdub", RACK, 2); P.setFeed("pdub", "B");
        lab.add("sw-l3-24x", {id: CORE, name: "CORE-KOLLEC", on: true, pos: {x: 0, y: -160}});
        lab.add("srv-1u", {id: "dc1", name: "SRV-DC", pos: {x: -260, y: 0}});
        lab.add("srv-1u", {id: SRV, name: "SRV-JURNAL", pos: {x: 260, y: 0}});          // stenddədir: rəfə bərkidilməyib
        lab.add("pc", {id: ADMIN, name: "PC-ADMIN", on: true, pos: {x: 0, y: 140}});
        P.mount(CORE, RACK, 22);
        P.mount("dc1", RACK, 12);
        P.strict(true);                                                         // rəf avadanlığı yalnız PDU-dan qidalanır
        for (const [id, out] of [[CORE, 1], ["dc1", 2]]) {
            lab.connect({dev: id, port: "psu1"}, {dev: "pdua", port: `out${out}`}, "power-c13");
            lab.connect({dev: id, port: "psu2"}, {dev: "pdub", port: `out${out}`}, "power-c13");
        }
        lab.connect({dev: ADMIN, port: "eth0"}, {dev: CORE, port: "Gi0/1"}, "cat6");
        lab.connect({dev: "dc1", port: "eno1"}, {dev: CORE, port: "Gi0/5"}, "cat6");
        lab.connect({dev: "dc1", port: "bmc"}, {dev: CORE, port: "Gi0/21"}, "cat6");
        P.recompute();
        lab.run(CORE, CORE_CLI);
        lab.pc.setStatic(ADMIN, {ip: "10.20.20.50", mask: 24, gateway: "10.20.20.1", dns: [DNS]});
        S.provision("dc1", {os: "linux", hostname: "srv-dc", pass: "Gence2026dc", ip: `${DNS}/24`, gateway: GW, dns: ["127.0.0.1"], packages: ["bind9"],
            bmc: {ip: "10.20.99.10", mask: "255.255.255.0", gateway: BMC_GW}});
        S.bmc.setPassword("dc1", "Gence2026dcbmc");
        S.bios.set(SRV, {order: ["cd", "disk", "pxe"]});                        // zavod sırası: əvvəl CD — ISO unudulsa quraşdırıcı yenə açılır
        lab.log("Stenddə yeni server: SRV-JURNAL. Disk yuvaları boşdur, BMC-nin ünvanı yoxdur.", {level: "warn"});
    },
    fns: {
        rack(lab) {
            const d = lab.dev(SRV);
            const mounted = d.place?.rack === RACK && Number.isInteger(d.place.u);
            return verdict([
                {ok: mounted, text: "SRV-JURNAL rəfdədir", detail: mounted ? "" : "SRV-JURNAL hələ stenddədir — onu «Fiziki» tabında və ya rəf görünüşündə RƏF-SERVER-in boş vahidinə bərkidin."},
                item(lab.checks.run({type: "powered", dev: SRV, redundant: true}), "SRV-JURNAL yanılıdır, iki PSU iki ayrı PDU-dadır"),
            ]);
        },
        cabling(lab) {
            const dev = lab.dev(SRV), items = [];
            const data = dev.ports.filter(isData).map(p => ({p, l: landing(lab, p.id)})).filter(x => x.l.peer);
            const good = data.find(x => x.l.vlan === VLAN_DATA && x.l.peer.dev.id === CORE);
            items.push({ok: !!good, text: `Məlumat portu (eno1/eno2) → CORE-KOLLEC, VLAN ${VLAN_DATA}`,
                detail: good ? "" : data.length ? `${data[0].p.id} ${nameOf(lab, data[0].l.peer.dev.id)} ${data[0].l.peer.port.id} portuna qoşulub — o port ${data[0].l.vlan ? `VLAN ${data[0].l.vlan}` : "trunk/marşrut portu"}-dadır, server isə SERVER VLAN-ında (${VLAN_DATA}) olmalıdır. «show interfaces status» ilə portların VLAN-ına baxın.`
                    : "Serverin heç bir məlumat portu (eno1/eno2) kommutatora qoşulmayıb — cat6 kabeli ilə SERVER portuna taxın."});
            const b = landing(lab, "bmc");
            const bmcOk = !!b.peer && b.peer.dev.id === CORE && b.vlan === VLAN_MGMT;
            items.push({ok: bmcOk, text: `BMC portu → CORE-KOLLEC, VLAN ${VLAN_MGMT}`,
                detail: bmcOk ? "" : !b.peer ? "BMC portuna kabel taxılmayıb. BMC serverin arxasındakı ayrıca RJ45 portudur — əməliyyat sistemi onu görmür, idarəetmə VLAN-ına qoşulur." : `BMC portu ${nameOf(lab, b.peer.dev.id)} ${b.peer.port.id} portuna qoşulub (${b.vlan ? `VLAN ${b.vlan}` : "access deyil"}) — idarəetmə VLAN-ı ${VLAN_MGMT}-dur (MGMT-BMC portları).`});
            return verdict(items);
        },
        bmc(lab) {
            return verdict([
                item(lab.checks.run({type: "bmc", dev: SRV, ip: BMC_IP}), `BMC ${BMC_IP} ünvanında işləyir`),
                item(lab.checks.run({type: "ping", from: ADMIN, to: BMC_IP}), `PC-ADMIN → BMC ${BMC_IP} (ping)`, {from: ADMIN, to: BMC_IP}),
                item(lab.checks.run({type: "bmc", dev: SRV, password: "changed"}), "BMC-nin standart parolu dəyişdirilib"),
            ]);
        },
        raid(lab) {
            const hw = lab.dev(SRV).hw, items = [];
            const r = lab.checks.run({type: "raid", dev: SRV, level: 1, state: "optimal", minGB: 900});
            items.push(item(r, "RAID 1, optimal, ≥ 900 GB"));
            const arr = (hw?.raid?.arrays || []).find(a => Number(a.level) === 1 && a.state === "optimal" && a.sizeGB >= 900);
            if (arr) {
                const hdd = arr.disks.filter(s => hw.bays.find(b => b.slot === s)?.disk?.type !== "ssd");
                items.push({ok: !hdd.length, text: "Güzgü SSD-lərdən ibarətdir", detail: hdd.length ? `${arr.name}: yuva ${hdd.join(", ")} HDD-dir — sistem diski üçün iki SSD istifadə edin.` : ""});
                const spares = (hw.raid.spares || []).map(s => hw.bays.find(b => b.slot === s)?.disk).filter(Boolean);
                const fit = spares.find(dk => dk.ok && dk.sizeGB >= (arr.unit || arr.sizeGB));
                items.push({ok: !!fit, text: "Hot spare disk təyin edilib və güzgünü əvəz edə bilər",
                    detail: fit ? "" : spares.length ? `Ehtiyat disk (${spares[0].sizeGB} GB) güzgü üzvündən (${arr.unit || arr.sizeGB} GB) kiçikdir — kontroller onunla bərpa edə bilməz.` : "Hot spare yoxdur: üçüncü diski taxıb RAID utilitində (F10) və ya BMC-də «Hot Spare» kimi təyin edin."});
            }
            return verdict(items);
        },
        os(lab) {
            const d = lab.dev(SRV), items = [];
            items.push(item(lab.checks.run({type: "os", dev: SRV, state: "running", distro: "linux", hostname: HOST}), `Linux Server işləyir, ad: ${HOST}`));
            const media = lab.server.media(SRV), order = (d.hw?.boot?.order || []).filter(x => x !== "none");
            const safe = !!d.os?.installed && (!media || order.indexOf("disk") !== -1 && (order.indexOf("cd") === -1 || order.indexOf("disk") < order.indexOf("cd")));
            items.push({ok: safe, text: "Növbəti yenidən yüklənmədə də sistem diskdən açılacaq",
                detail: safe ? "" : !d.os?.installed ? "Sistem hələ diskə quraşdırılmayıb." : "ISO hələ virtual mediada qoşulub və CD yüklənmə sırasında diskdən əvvəldir — server hər yenidən yüklənmədə quraşdırıcını açacaq. BMC → Virtual media → Çıxar (və ya BIOS-da diski birinci qoyun)."});
            items.push(item(lab.checks.run({type: "user", dev: SRV, name: USER, sudo: true}), `«${USER}» hesabı sudo hüququ ilə`));
            return verdict(items);
        },
        ssh(lab) {
            const nics = lab.dev(SRV).ports.filter(isData);
            const nic = nics.find(p => p.l3?.ip === IP);
            const items = [{ok: !!nic && !nic.l3.dhcp && Number(nic.l3.mask) === 24, text: `Statik ünvan ${IP}/24`,
                detail: !nic ? `Serverin heç bir interfeysində ${IP} yoxdur${nics.some(p => p.l3?.ip) ? ` (indi: ${nics.filter(p => p.l3?.ip).map(p => `${p.id} ${p.l3.ip}/${p.l3.mask}`).join(", ")})` : ""}.` : nic.l3.dhcp ? `${nic.id} ünvanı DHCP ilə alıb — server statik ünvanda olmalıdır.` : `${nic.id}: maska /${nic.l3.mask} — /24 olmalıdır.`}];
            items.push(item(lab.checks.run({type: "ping", from: ADMIN, to: IP}), `PC-ADMIN → ${IP} (ping)`, {from: ADMIN, to: IP}));
            items.push(item(lab.checks.run({type: "tcp", from: ADMIN, to: IP, port: 22}), `PC-ADMIN → ${IP}:22 (SSH)`, {from: ADMIN, to: IP}));
            return verdict(items);
        },
    },
    tasks: [
        {id: "montaj", text: "SRV-JURNAL rəfə bərkidilsin, iki qida bloku fərqli PDU-lara (A və B) qoşulsun və server yandırılsın", check: {type: "fn", id: "rack"}, hints: [
            "Rack serveri stenddən rəfə «sürüşdürüb» bərkidirlər; iki qida bloku (PSU) yalnız iki MÜSTƏQİL mənbəyə qoşulanda ehtiyat sayılır.",
            "Serveri seçin → «Fiziki» tab: «Rəfdə yeri» bölməsində boş vahid seçin. Sonra rəfdə güc kabeli (power-c13) ilə psu1 və psu2-ni taxın — hansı PDU-ya getdiyinə baxın.",
            "psu1 → PDU-A-nın boş çıxışı, psu2 → PDU-B-nin boş çıxışı; sonra ön paneldəki güc düyməsi (və ya BMC → Qida → Yandır).",
        ]},
        {id: "kabel", text: "Serverin məlumat portu SERVER VLAN-ına (10), BMC portu idarəetmə VLAN-ına (99) qoşulsun", check: {type: "fn", id: "cabling"}, hints: [
            "Serverin arxasında iki növ şəbəkə portu var: əməliyyat sisteminin portları (eno1, eno2) və ayrıca BMC portu. Onlar fərqli şəbəkələrə gedir.",
            "CORE-KOLLEC-də «show interfaces status» portların təsvirini və VLAN-ını göstərir: SERVER (Gi0/5–8, VLAN 10), MGMT-BMC (Gi0/21–23, VLAN 99). Gi0/5 və Gi0/21 artıq SRV-DC-yə məşğuldur.",
            "cat6: SRV-JURNAL eno1 → CORE-KOLLEC Gi0/6; SRV-JURNAL bmc → CORE-KOLLEC Gi0/22.",
        ]},
        {id: "bmc", text: `BMC ${BMC_IP}/24 ünvanında PC-ADMIN-dən əlçatan olsun və standart parolu dəyişdirilsin`, check: {type: "fn", id: "bmc"}, hints: [
            "BMC — serverin içindəki ayrıca kiçik kompüterdir: server sönülü olsa da növbətçi qida ilə işləyir. İlk dəfə ünvanı BIOS-dan verilir, çünki ünvansız onun veb səhifəsinə çatmaq olmur.",
            "Serveri yandırın və «Ekran» tabında POST zamanı F2 basın → BIOS-un «BMC» bölməsi: DHCP-ni söndürün, IP, maska və şlüz yazın, saxlayıb çıxın. Sonra PC-ADMIN-in brauzerində BMC ünvanını açın (və ya serverin «BMC» tabı).",
            `BIOS → BMC: Static, ${BMC_IP} / 255.255.255.0 / ${BMC_GW}. BMC-yə admin/admin ilə girin → «Parol» bölməsi → ${BMC_PASS}. PC-ADMIN-dən: ping ${BMC_IP}.`,
        ]},
        {id: "raid", text: "Sistem üçün iki SSD-dən RAID 1 (≥ 960 GB) yaradılsın və bir disk hot spare olsun", check: {type: "fn", id: "raid"}, hints: [
            "RAID 1 — güzgü: iki disk eyni məlumatı saxlayır, tutum ən kiçik diskə bərabərdir. Hot spare isə boş gözləyən diskdir: üzvlərdən biri xarab olan kimi kontroller onu güzgüyə qoşub bərpaya başlayır.",
            "Disklər «Fiziki» tabdakı «Disk yuvaları» bölməsindən taxılır (ölçüyə diqqət!). Massiv POST zamanı F10 ilə açılan RAID utilitində yaradılır; BMC-nin «Saxlama» səhifəsi nəticəni göstərir.",
            "Yuva 0, 1, 2-yə SSD 960 GB taxın → F10 → Create Virtual Disk: RAID 1, yuva 0 və 1 → yuva 2-ni «Hot Spare» edin. 480 GB-lıq diski ehtiyat etsəniz, 960 GB-lıq güzgünü əvəz edə bilməz.",
        ]},
        {id: "os", text: `Linux Server 24 LTS diskə quraşdırılsın, ${HOST} adı ilə diskdən yüklənsin, «${USER}» sudo hüquqlu inzibatçı olsun`, check: {type: "fn", id: "os"}, hints: [
            "Server otağına flaş kart gətirmək olmur: ISO BMC-nin virtual mediası ilə virtual CD/DVD kimi qoşulur. Quraşdırmadan sonra medianı çıxarmağı unutmayın — bu serverdə CD yüklənmə sırasında birincidir.",
            "BMC → «Virtual media» → linux-server-24 → «Qoş», sonra serveri sıfırlayın (Qida → Sıfırla). Quraşdırıcı «Ekran»da və ya BMC → «Uzaq konsol»da açılır: dil → klaviatura → şəbəkə → güzgü → disk → profil → SSH → paketlər.",
            `Profil: server adı ${HOST}, istifadəçi ${USER}, parol ${PASS}. «Install complete» ekranında «Reboot»dan ƏVVƏL BMC → Virtual media → Çıxar. Yenidən quraşdırıcı açılırsa — ISO hələ qoşuludur.`,
        ]},
        {id: "ssh", text: `Server statik ${IP}/24 ünvanında olsun və PC-ADMIN-dən SSH (22/tcp) ilə qoşulmaq mümkün olsun`, check: {type: "fn", id: "ssh"}, hints: [
            "Serverin ünvanı dəyişməməlidir (DNS qeydləri, firewall qaydaları ona bağlıdır) — ona görə DHCP yox, statik ünvan. Uzaqdan idarə üçün SSH xidməti lazımdır.",
            "Quraşdırıcının «Network» addımında IPv4 Method = Manual; «SSH configuration» addımında «Install OpenSSH server». Quraşdırmadan sonra serverdə «ip a», «ip r», «systemctl status ssh»; PC-ADMIN-də «ping» və «ssh».",
            `Address ${IP}/24, Gateway ${GW}, Name servers ${DNS}. Səhv yazmısınızsa: sudo nano /etc/netplan/01-netcfg.yaml → sudo netplan apply. Yoxlama: PC-ADMIN → ssh ${USER}@${IP}.`,
        ]},
    ],
    solution: {
        summary: "Fiziki hissə (rəf, qida, kabellər) → zolaqdankənar idarəetmə (BMC) → saxlama (RAID) → əməliyyat sistemi (virtual media, quraşdırıcı, medianı çıxarmaq) → şəbəkədən idarəetmə (statik IP, SSH). Hər mərhələnin nəticəsini növbəti mərhələdən əvvəl yoxlayın.",
        steps: [
            {text: "SRV-JURNAL-ı stenddən RƏF-SERVER-ə bərkidin (məs. U8). Güc kabeli ilə psu1 → PDU-A, psu2 → PDU-B. cat6 ilə eno1 → CORE-KOLLEC Gi0/6 (SERVER), bmc → Gi0/22 (MGMT-BMC). Portların təsvirini kommutatorda yoxlayın.", dev: CORE, cli: ["show interfaces status"],
                note: "Gi0/9–12 IT VLAN-ıdır — BMC-ni ora taxsanız link yanacaq, amma PC-ADMIN BMC-yə çatmayacaq."},
            {text: "«Fiziki» → Disk yuvaları: yuva 0, 1, 2 — SSD 960 GB. Güc düyməsini basın.", note: "480 GB-lıq SSD və HDD-lər bu iş üçün deyil: güzgünün tutumu ən kiçik diskə bərabərdir."},
            {text: `«Ekran»: POST zamanı F2 → BIOS → BMC: DHCP söndür, IP ${BMC_IP}, maska 255.255.255.0, şlüz ${BMC_GW} → Save & Exit. POST-da F10 → RAID utiliti: Create Virtual Disk → RAID 1 (yuva 0, 1) → yuva 2 → Hot Spare.`},
            {text: `PC-ADMIN-dən BMC-ni yoxlayın, sonra BMC veb-interfeysinə admin/admin ilə girin → «Parol» → ${BMC_PASS}.`, dev: ADMIN, cli: [`ping ${BMC_IP}`]},
            {text: "BMC → «Virtual media» → Linux Server 24 LTS → «Qoş»; «Qida» → «Sıfırla». Quraşdırıcıda (Ekran və ya BMC → Uzaq konsol): English → us → eno1: Manual — "
                + `${IP}/24, gateway ${GW}, DNS ${DNS} → mirror (şəbəkə yoxdursa «Continue offline») → VD0 «Use an entire disk» → Continue → profil: ${HOST} / ${USER} / ${PASS} → Install OpenSSH server ✓ → Install.`},
            {text: "«Install complete!» ekranında: BMC → Virtual media → «Çıxar (eject)», sonra «Reboot Now». Server diskdən yüklənir və login ekranı çıxır.",
                note: "ISO-nu çıxarmasanız CD birinci olduğu üçün server yenə quraşdırıcını açacaq. Alternativ: BIOS → Boot → Hard Disk-i birinci qoymaq."},
            {text: `Konsolda ${USER} / ${PASS} ilə daxil olun və vəziyyəti yoxlayın.`, dev: SRV, cli: ["hostnamectl", "ip a", "ip r", "lsblk", "systemctl status ssh", "groups"]},
            {text: "PC-ADMIN-dən şəbəkə üzərindən yoxlayın.", dev: ADMIN, cli: [`ping ${IP}`, `ssh ${USER}@${IP}`]},
        ],
        why: "Serverin quraşdırılması aşağıdan yuxarı gedir: qida və kabel olmadan BMC işləməz, BMC olmadan uzaqdan media qoşmaq olmaz, RAID olmadan quraşdırıcı disk görmür. BMC ayrıca idarəetmə şəbəkəsində saxlanılır və ilk gün parolu dəyişdirilir, çünki o, serverə tam (hətta söndürüb-yandırma) nəzarət verir. Güzgü bir diskin itkisinə dözür, hot spare isə bərpanı insan gözləmədən başladır. Quraşdırmadan sonra ISO-nu çıxarmaq və ya yüklənmə sırasını düzəltmək server dünyasının klassik dərsidir: «yenidən yükləndi və yenə quraşdırıcı açıldı».",
    },
    solve(lab) {
        const P = lab.physical, S = lab.server;
        P.mount(SRV, RACK, 8);
        lab.connect({dev: SRV, port: "psu1"}, {dev: "pdua", port: "out3"}, "power-c13");
        lab.connect({dev: SRV, port: "psu2"}, {dev: "pdub", port: "out3"}, "power-c13");
        lab.connect({dev: SRV, port: "eno1"}, {dev: CORE, port: "Gi0/6"}, "cat6");
        lab.connect({dev: SRV, port: "bmc"}, {dev: CORE, port: "Gi0/22"}, "cat6");
        for (const slot of [0, 1, 2]) S.disk.insert(SRV, slot, {sizeGB: 960, type: "ssd"});
        P.recompute();
        S.power(SRV, "on");
        S.fastForward(SRV);                                                    // POST → (disk yoxdur) No bootable device
        S.bios.set(SRV, {bmc: {dhcp: false, ip: BMC_IP, mask: "255.255.255.0", gateway: BMC_GW}});
        S.raid.create(SRV, {level: 1, disks: [0, 1]});
        S.raid.spare(SRV, 2);
        S.bmc.setPassword(SRV, BMC_PASS);
        S.bmc.mount(SRV, "linux-server-24");
        S.power(SRV, "reset");
        S.fastForward(SRV);                                                    // → quraşdırıcı
        const res = S.install(SRV, INSTALL);
        if (!res.ok) throw new Error(`it_server_install: quraşdırma alınmadı — ${res.detail || res.error}`);
        S.bmc.eject(SRV);
        S.power(SRV, "reset");
        S.fastForward(SRV);                                                    // → diskdən yüklənir
        lab.changed("server", {dev: SRV});
    },
    learn: [
        "BMC (zolaqdankənar idarəetmə) — serverin ayrıca portu və prosessoru: sensorlar, qida, uzaq konsol, virtual media, hadisə jurnalı (SEL). Server sönülü olanda da işləyir.",
        "BMC ayrıca idarəetmə VLAN-ında saxlanılır və standart parolu (admin/admin) ilk gün dəyişdirilir — o, serverə fiziki girişə bərabərdir.",
        "RAID 1 (güzgü) — 2 disk, tutum = ən kiçik disk; bir diskin itkisinə dözür. Hot spare — xarab disk görünən kimi avtomatik bərpaya (rebuild) qoşulan ehtiyat disk.",
        "Quraşdırıcı fiziki diskləri yox, RAID kontrollerinin virtual diskini (VD) görür — massiv olmadan «No disks were detected».",
        "Yüklənmə sırası (boot order): CD birincidirsə və ISO qoşulu qalıbsa, server hər dəfə quraşdırıcıya düşür. Medianı çıxarın və ya diski birinci qoyun.",
        "Serverlər statik ünvanda işləyir: netplan faylı (/etc/netplan/*.yaml) qalıcı konfiqurasiyadır, «ip addr add» isə yenidən yüklənmədə itir.",
        "Qida ehtiyatı: iki PSU yalnız iki müstəqil PDU/xəttə qoşulanda bir xəttin itkisinə dözür.",
    ],
    cheats: [
        {cmd: "F2 (POST zamanı)", text: "BIOS: BMC şəbəkəsi, VT, yüklənmə sırası, tarix"},
        {cmd: "F10 (POST zamanı)", text: "RAID utiliti: virtual disk yaratmaq, hot spare"},
        {cmd: "F11 (POST zamanı)", text: "Birdəfəlik yüklənmə menyusu"},
        {cmd: "BMC → Virtual media", text: "ISO obrazını qoşmaq / çıxarmaq (eject)"},
        {cmd: "BMC → Qida → Sıfırla", text: "Serveri uzaqdan yenidən yükləmək"},
        {cmd: "show interfaces status", text: "Kommutator portlarının təsviri və VLAN-ı"},
        {cmd: "ip a / ip r", text: "Serverin ünvanları və marşrutları"},
        {cmd: "lsblk", text: "Disklər və bölmələr (RAID virtual diski /dev/sda kimi görünür)"},
        {cmd: "hostnamectl", text: "Server adı və OS versiyası"},
        {cmd: "systemctl status ssh", text: "SSH xidmətinin vəziyyəti"},
        {cmd: "sudo nano /etc/netplan/01-netcfg.yaml", text: "Qalıcı şəbəkə konfiqurasiyası"},
        {cmd: "sudo netplan apply", text: "Netplan faylını tətbiq etmək"},
        {cmd: "ssh rauf@10.20.10.21", text: "PC-ADMIN-dən serverə qoşulmaq"},
    ],
};
