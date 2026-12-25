// İT laboratoriyası · «Sərbəst rejim» (qum qutusu): bütün avadanlıq rəfdədir, istədiyinizi qurun.
// Tapşırıqlar kəşf xarakterlidir və alətlərlə tanış edir: cihaz yerləşdirmək, link qaldırmaq, konsol, ping, hostname.
const BASE = new Set(["pdu1", "isp1"]);
const AUTO_NAME = /^(R|SW|CORE|FW|SRV|VM|NAS|ATS|PP|PDU|UPS|PC|NB|TEL|AP|PRN|ISP|PSTN|KVM|WP)\d+$/;
const NET_KINDS = new Set(["router", "switch", "l3switch", "firewall"]);
const all = lab => Object.values(lab.world.devices);
const added = lab => all(lab).filter(d => !BASE.has(d.id));
// 169.254.x.x (APIPA) — DHCP cavab verməyəndə kompüterin özünə götürdüyü ünvan; «IP verin» tapşırığı üçün sayılmır.
const real = ip => !!ip && !String(ip).startsWith("169.254.");
const addressOf = dev => dev.ports.find(p => real(p.l3?.ip))?.l3.ip || Object.values(dev.cfg?.svis || {}).find(s => real(s?.ip))?.ip || "";

export default {
    id: "it_sandbox",
    title: "Sərbəst rejim",
    goal: "Bütün avadanlıqla sərbəst işləyin: öz şəbəkənizi qurun, kabelləyin, sazlayın və alətləri sınayın.",
    level: 1, minutes: 30, track: "network", mode: "sandbox", startView: "topology",
    brief: [
        "Bu, boş laboratoriyadır: anbarda marşrutlaşdırıcılar, kommutatorlar, şəbəkə ekranı, serverlər, IP-ATS, Wi-Fi nöqtəsi, kompüterlər və hər növ kabel var. Limit yoxdur — nə istəsəniz qurun.",
        "Otaqda bir rəf (PDU ilə) və provayderin «İnternet» buludu hazırdır. Buludun Gi0/0 portu DHCP ilə ictimai ünvan paylayır, www.example.az kimi sınaq saytları da oradadır.",
        "Aşağıdakı beş kiçik tapşırıq sizi əsas alətlərlə tanış edir. Onları bitirəndən sonra da iş sahəsi sizindir: işinizi yuxarıdakı «Yadda saxla» ilə adlandırıb saxlaya bilərsiniz.",
    ],
    inventory: "all",
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 42});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("isp", {id: "isp1", name: "İnternet", pos: {x: 0, y: -150}});
        lab.log("Sərbəst rejim: Rəf A və «İnternet» buludu hazırdır.");
    },
    fns: {
        placed(lab) {
            const n = added(lab).length;
            return n >= 2 ? {ok: true} : {ok: false, detail: `İş sahəsində ${n} cihazınız var — anbardan ən azı iki cihaz götürün (kliklə və ya sürükləyin).`};
        },
        linkUp(lab) {
            const data = Object.values(lab.world.links).filter(l => (lab.cables[l.cable]?.kind || "data") === "data");
            if (!data.length) return {ok: false, detail: "Hələ məlumat kabeli çəkilməyib: anbardan kabel seçin, sonra iki cihazın portunu klikləyin."};
            for (const link of data) if (lab.engine.linkState(link.id).up) return {ok: true};
            const st = lab.engine.linkState(data[0].id);
            return {ok: false, detail: `Kabel taxılıb, amma link qalxmayıb: ${st.detail || "hər iki cihazı yandırın, kabel və port növünün uyğunluğunu yoxlayın"}.`};
        },
        anyPing(lab) {
            const list = added(lab).filter(d => addressOf(d)).slice(0, 8);
            if (list.length < 2) return {ok: false, detail: "Ping üçün IP ünvanı olan ən azı iki cihaz lazımdır («Konfiq» tabı və ya CLI)."};
            let last = null;
            for (const a of list) {
                for (const b of list) {
                    if (a.id === b.id) continue;
                    const res = lab.engine.ping(a.id, addressOf(b), {count: 1, quiet: true});
                    if (res.ok) return {ok: true};
                    last = last || {a, b, res};
                }
            }
            return {ok: false, detail: `${last.a.name} → ${last.b.name}: ${last.res.detail || "cavab yoxdur"}`, ping: {from: last.a.id, to: last.b.id}};
        },
        renamed(lab) {
            const dev = added(lab).find(d => NET_KINDS.has(d.kind) && d.cfg?.hostname && !AUTO_NAME.test(d.cfg.hostname));
            return dev ? {ok: true} : {ok: false, detail: "Şəbəkə cihazlarının hostname-i hələ standart addadır (R1, SW1…). CLI-də «hostname OFIS-SW» və ya «Konfiq → Ümumi»."};
        },
    },
    tasks: [
        {id: "place", text: "Anbardan ən azı iki cihaz götürüb iş sahəsinə yerləşdirin", check: {type: "fn", id: "placed"}, hints: [
            "Sol tərəfdəki «Avadanlıq anbarı» kateqoriyalara bölünüb; axtarış sahəsi də var.",
            "Cihazın üzərinə klikləyin və ya onu «Topologiya» sahəsinə sürükləyin. Rəf avadanlığını sonra «Server otağı»nda rəfə də qoya bilərsiniz.",
            "Məsələn: «SW-8» masaüstü kommutatoru və iki «Kompüter» əlavə edin.",
        ]},
        {id: "link", text: "İki cihazı uyğun kabellə birləşdirin — link qalxsın (hər iki ucda yaşıl nöqtə)", check: {type: "fn", id: "linkUp"}, hints: [
            "Link üçün üç şərt: uyğun kabel, hər iki cihaz yandırılıb, portlar söndürülməyib (marşrutlaşdırıcıda susmaya görə shutdown-dur).",
            "Rəfin altındakı «Kabellər»dən «Cat6» seçin, birinci cihazı klikləyib portunu seçin, sonra ikincini. Cihazı yandırmaq üçün: sağ klik → «Yandır».",
            "SW-8 və bir kompüteri yandırın; Cat6 ilə kompüterin eth0 portunu kommutatorun Gi0/1 portuna qoşun — nöqtələr yaşıl olacaq.",
        ]},
        {id: "console", text: "Şəbəkə cihazının CLI-sində bir «show» əmri icra edin", check: {type: "visited", what: "cli:show", detail: "Hələ heç bir «show» əmri icra olunmayıb: kommutatora iki klik → «CLI» tabı."}, hints: [
            "Şəbəkə avadanlığı əmr sətri (CLI) ilə idarə olunur. «show» əmrləri heç nəyi dəyişmir — yalnız vəziyyəti göstərir.",
            "Kommutatora və ya marşrutlaşdırıcıya iki klik edin, «CLI» tabını açın. Cihaz yandırılmış olmalıdır. «?» mümkün əmrləri göstərir, Tab tamamlayır.",
            "CLI-də yazın: enable, sonra show version (və ya show interfaces status).",
        ]},
        {id: "ping", text: "İki cihaza eyni şəbəkədən IP verin və aralarında uğurlu ping alın", check: {type: "fn", id: "anyPing"}, hints: [
            "Ping üçün hər iki cihazın IP ünvanı və aralarında işləyən yol (link) olmalıdır.",
            "İki kompüteri eyni kommutatora qoşun; «Konfiq → IP ayarları»nda 192.168.1.10/24 və 192.168.1.11/24 yazın. Sonra aşağıda «Paket izi» alətini sınayın.",
            "PC1: 192.168.1.10/24, PC2: 192.168.1.11/24, hər ikisi yandırılıb və SW-8-ə Cat6 ilə qoşulub. «Paket izi»: mənbə PC1, hədəf PC2 → «Göndər».",
        ]},
        {id: "name", text: "Bir şəbəkə cihazının hostname-ini dəyişin (CLI: hostname … və ya «Konfiq» tabı)", check: {type: "fn", id: "renamed"}, hints: [
            "Hostname cihazın CLI dəvətində görünən addır. Real şəbəkədə ad cihazın yerini və rolunu bildirir (məs. BAKI-OFIS-SW1).",
            "CLI-də konfiqurasiya rejiminə keçmək lazımdır: enable → configure terminal. «Konfiq → Ümumi» bölməsində də eyni sahə var.",
            "enable → configure terminal → hostname OFIS-SW → end. Dəvət «OFIS-SW#» olacaq.",
        ]},
    ],
    solution: {
        summary: "Ən kiçik işləyən şəbəkə: bir kommutator, iki kompüter, iki kabel və iki ünvan.",
        steps: [
            {text: "Anbardan «SW-8» və iki «Kompüter» götürün; hər üçünü yandırın (sağ klik → «Yandır»)."},
            {text: "«Cat6» kabeli ilə PC1 eth0 ↔ SW Gi0/1 və PC2 eth0 ↔ SW Gi0/2 birləşdirin."},
            {text: "Kompüterlərə ünvan verin («Konfiq → IP ayarları»): 192.168.1.10/24 və 192.168.1.11/24."},
            {text: "Kommutatorun CLI-sində vəziyyətə baxın və ad verin.", cli: ["enable", "show interfaces status", "configure terminal", "hostname OFIS-SW", "end", "write memory"]},
            {text: "PC1-in əmr sətrindən yoxlayın.", cli: ["ping 192.168.1.11"]},
        ],
        why: "Hər şəbəkə eyni təməldən başlayır: fiziki bağlantı (link), ünvanlar və yoxlama. Daha mürəkkəb quruluşlar — VLAN, marşrutlaşdırma, NAT — bu təməlin üzərində qurulur.",
    },
    solve(lab) {
        const sw = lab.add("sw-8", {name: "SW1"});
        lab.physical.setPower(sw.id, true);
        ["10", "11"].forEach((last, i) => {
            const pc = lab.add("pc", {name: `PC${i + 1}`});
            lab.physical.setPower(pc.id, true);
            lab.connect({dev: pc.id, port: "eth0"}, {dev: sw.id, port: `Gi0/${i + 1}`}, "cat6");
            lab.pc.setStatic(pc.id, {ip: `192.168.1.${last}`, mask: 24});
        });
        lab.changed("cfg");
        lab.run(sw.id, ["enable", "show version", "configure terminal", "hostname OFIS-SW", "end", "write memory"]);
    },
    learn: [
        "Topologiya — şəbəkənin məntiqi sxemi: cihazlar və aralarındakı bağlantılar. «Server otağı» isə eyni avadanlığın fiziki görünüşüdür.",
        "Konsol kabeli — cihazın şəbəkəsi hələ işləməyəndə ona birbaşa qoşulmaq üçün (kompüterin USB portu ↔ cihazın console portu).",
        "Paket izi — paketin yolunu hop-hop göstərir və hər cihazda OSI modelinin hansı qatında nə baş verdiyini izah edir.",
        "Simulyasiya rejimi — paket addım-addım irəliləyir: nasazlığın hansı cihazda olduğunu tapmaq üçün ən rahat üsul.",
        "DHCP — «İnternet» buludunun Gi0/0 portuna qoşulan marşrutlaşdırıcı ünvanını avtomatik ala bilər (ip address dhcp).",
    ],
    cheats: [
        {cmd: "enable", text: "İmtiyazlı rejim (SW1> → SW1#)"},
        {cmd: "configure terminal", text: "Konfiqurasiya rejimi"},
        {cmd: "show running-config", text: "Cihazın cari konfiqurasiyası"},
        {cmd: "show ip interface brief", text: "İnterfeyslər, ünvanlar və vəziyyət — bir baxışda"},
        {cmd: "interface gi0/1", text: "İnterfeysin sazlama rejimi"},
        {cmd: "no shutdown", text: "İnterfeysi açır (marşrutlaşdırıcıda susmaya görə bağlıdır)"},
        {cmd: "write memory", text: "Konfiqurasiyanı yaddaşa yazır (qida kəsilsə itməsin)"},
    ],
};
