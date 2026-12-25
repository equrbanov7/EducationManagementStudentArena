// İT laboratoriyası · «VLAN və VLAN-lararası marşrutlaşdırma» (səviyyə 2, şəbəkə).
// Məktəbin iki mərtəbə kommutatoru və marşrutlaşdırıcısı kabellənib, kompüterlərin ünvanları yazılıb — amma hamı
// VLAN 1-dədir. Tələbə Mühasibat / Müəllimlər / Qonaq / İdarəetmə VLAN-larını yaradır, portları bölür, mərtəbələr
// arasında trunk qurur, VLAN-ları marşrutlaşdırır (router-on-a-stick və ya L3 kommutatorda SVI) və qonaq
// şəbəkəsini ACL ilə mühasibatlıqdan və idarəetmədən ayırır. Yoxlamalar funksionaldır (ping), konfiqurasiyaya
// yalnız «nə» tələb olunanda baxılır (VLAN adları, port rejimi, trunk siyahısı).
const VLANS = {10: "MUHASIBAT", 20: "MUELLIMLER", 30: "QONAQ", 99: "IDARE"};
const NEED = [10, 20, 30, 99];
// endpoint → {kommutator, port, VLAN, IP}
const HOSTS = {
    muh1: {name: "MUH-PC1", sw: "sw1", port: "Gi0/1", vlan: 10, ip: "192.168.10.11"},
    muel1: {name: "MUEL-PC1", sw: "sw1", port: "Gi0/5", vlan: 20, ip: "192.168.20.11"},
    qonaq1: {name: "QONAQ-PC1", sw: "sw1", port: "Gi0/9", vlan: 30, ip: "192.168.30.11"},
    muh2: {name: "MUH-PC2", sw: "sw2", port: "Gi0/1", vlan: 10, ip: "192.168.10.12"},
    muel2: {name: "MUEL-PC2", sw: "sw2", port: "Gi0/5", vlan: 20, ip: "192.168.20.12"},
    prn1: {name: "PRN-MUELLIM", sw: "sw2", port: "Gi0/6", vlan: 20, ip: "192.168.20.50", printer: true},
    qonaq2: {name: "QONAQ-PC2", sw: "sw2", port: "Gi0/9", vlan: 30, ip: "192.168.30.12"},
};
const MGMT = {sw1: "192.168.99.2", sw2: "192.168.99.3"};

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };

function pingItem(lab, from, to, want = true) {
    const r = lab.engine.ping(from, to, {count: 1, quiet: true});
    const label = `${nameOf(lab, from)} → ${to}`;
    if (want) return {ok: r.ok, text: `${label}: cavab gəlməlidir`, detail: r.ok ? "" : `${label}: ${r.detail || "cavab yoxdur"}`, ping: {from, to}};
    return {ok: !r.ok, text: `${label}: bağlı olmalıdır`, detail: r.ok ? `${label}: ping çatır — bu trafik bağlanmalıdır.` : ""};
}

/** İki kommutator arasındakı kabellər (hansı portlara taxılmasından asılı olmayaraq). */
function interSwitchLinks(lab) {
    return Object.values(lab.world.links).filter(l => (l.a.dev === "sw1" && l.b.dev === "sw2") || (l.a.dev === "sw2" && l.b.dev === "sw1"));
}

function trunkProblem(lab, end) {
    const port = lab.port(end), dev = nameOf(lab, end.dev);
    if (!port?.l2) return `${dev} ${end.port}: kommutasiya portu deyil.`;
    if (port.l2.mode !== "trunk") return `${dev} ${end.port}: rejim «${port.l2.mode}» — mərtəbələr arası keçid trunk olmalıdır (bir neçə VLAN-ı daşıyır).`;
    const allowed = port.l2.allowed;
    if (allowed === "all" || !Array.isArray(allowed)) return `${dev} ${end.port}: trunkda bütün VLAN-lar icazəlidir — yalnız ${NEED.join(", ")} buraxılmalıdır.`;
    const missing = NEED.filter(v => !allowed.map(Number).includes(v));
    if (missing.length) return `${dev} ${end.port}: trunkun icazəli siyahısında VLAN ${missing.join(", ")} yoxdur.`;
    const extra = allowed.map(Number).filter(v => v !== 1 && !NEED.includes(v));
    if (extra.length) return `${dev} ${end.port}: trunkda artıq VLAN-lar var (${extra.join(", ")}) — yalnız lazım olanları saxlayın.`;
    return "";
}

const RT_CLI = ["enable", "configure terminal",
    "interface gi0/0", "no shutdown", "exit",
    "interface gi0/0.10", "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0", "exit",
    "interface gi0/0.20", "encapsulation dot1q 20", "ip address 192.168.20.1 255.255.255.0", "exit",
    "interface gi0/0.30", "encapsulation dot1q 30", "ip address 192.168.30.1 255.255.255.0", "exit",
    "interface gi0/0.99", "encapsulation dot1q 99", "ip address 192.168.99.1 255.255.255.0", "end"];

const SW_VLANS = ["vlan 10", "name MUHASIBAT", "vlan 20", "name MUELLIMLER", "vlan 30", "name QONAQ", "vlan 99", "name IDARE", "exit"];
const ACL_LINES = ["ip access-list extended QONAQ-IN",
    "deny ip 192.168.30.0 0.0.0.255 192.168.10.0 0.0.0.255",
    "deny ip 192.168.30.0 0.0.0.255 192.168.99.0 0.0.0.255",
    "permit ip any any", "exit",
    "interface gi0/0.30", "ip access-group QONAQ-IN in", "end", "write memory"];
const SW1_CLI = ["enable", "configure terminal", ...SW_VLANS,
    "interface gi0/1", "switchport mode access", "switchport access vlan 10", "exit",
    "interface gi0/5", "switchport mode access", "switchport access vlan 20", "exit",
    "interface gi0/9", "switchport mode access", "switchport access vlan 30", "exit",
    "interface range gi0/23 - 24", "switchport mode trunk", "switchport trunk allowed vlan 10,20,30,99", "exit",
    "interface vlan 99", "ip address 192.168.99.2 255.255.255.0", "no shutdown", "exit",
    "ip default-gateway 192.168.99.1", "end", "write memory"];
const SW2_CLI = ["enable", "configure terminal", ...SW_VLANS,
    "interface gi0/1", "switchport mode access", "switchport access vlan 10", "exit",
    "interface range gi0/5 - 6", "switchport mode access", "switchport access vlan 20", "exit",
    "interface gi0/9", "switchport mode access", "switchport access vlan 30", "exit",
    "interface gi0/23", "switchport mode trunk", "switchport trunk allowed vlan 10,20,30,99", "exit",
    "interface vlan 99", "ip address 192.168.99.3 255.255.255.0", "no shutdown", "exit",
    "ip default-gateway 192.168.99.1", "end", "write memory"];

export default {
    id: "it_vlan",
    title: "VLAN və VLAN-lararası marşrutlaşdırma",
    goal: "Məktəb şəbəkəsini Mühasibat, Müəllimlər, Qonaq və İdarəetmə VLAN-larına bölün, mərtəbələri trunk ilə birləşdirin, VLAN-ları marşrutlaşdırın və qonaq şəbəkəsini ACL ilə məhdudlaşdırın.",
    level: 2, minutes: 40, track: "network", mode: "build", startView: "topology",
    brief: [
        "«Zəka» özəl məktəbi (Gəncə) yeni binaya köçüb. İki mərtəbədə bir kommutator, server otağında marşrutlaşdırıcı var; kabellər çəkilib, kompüterlərin ünvanları keçən həftə yazılıb. Amma hamı bir şəbəkədədir: valideyn görüşündə qonaq kompüterindən mühasibatlığın paylaşılan qovluğu görünüb.",
        "Direktor Nərmin xanımın tələbi: mühasibat (Səbinə xanım və köməkçisi), müəllimlər və qonaqlar ayrı şəbəkələrdə olsun; müəllimlər mühasibatlıqla işləyə bilsin; qonaqlar yalnız müəllimlər otağındakı printerə çap edə bilsin — nə mühasibatlığa, nə də avadanlığın idarəetmə şəbəkəsinə çatmasın.",
        "Ünvan planı (kompüterlərdə artıq yazılıb): VLAN 10 MUHASIBAT — 192.168.10.0/24, VLAN 20 MUELLIMLER — 192.168.20.0/24 (printer 192.168.20.50), VLAN 30 QONAQ — 192.168.30.0/24, VLAN 99 IDARE — 192.168.99.0/24. Hər şəbəkənin şlüzü .1-dir; kommutatorların idarəetmə ünvanları SW-MERTEBE-1 üçün 192.168.99.2, SW-MERTEBE-2 üçün 192.168.99.3.",
        "Mərtəbələr arası kabel hər iki kommutatorun Gi0/23 portundadır, marşrutlaşdırıcı SW-MERTEBE-1-in Gi0/24 portuna qoşulub. Anbarda ehtiyat L3 kommutator da var — VLAN-ları onunla marşrutlaşdırmaq da olar.",
    ],
    inventory: [{model: "sw-l3-24x", count: 1}, {model: "sw-8", count: 1}, {model: "pc", count: 1}, {model: "ap-ac", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        const gear = [["rt-4g", "rt1", "RT-MEKTEB", 10, {x: 0, y: -170}], ["sw-24g", "sw1", "SW-MERTEBE-1", 8, {x: -230, y: -20}],
            ["sw-24g", "sw2", "SW-MERTEBE-2", 6, {x: 230, y: -20}]];
        gear.forEach(([model, id, name, u, pos], i) => {
            lab.add(model, {id, name, on: true, pos});
            lab.physical.mount(id, "rack1", u);
            lab.connect({dev: id, port: "psu1"}, {dev: "pdu1", port: `out${i + 1}`}, "power-c13");
        });
        lab.connect({dev: "rt1", port: "Gi0/0"}, {dev: "sw1", port: "Gi0/24"}, "cat6");
        lab.connect({dev: "sw1", port: "Gi0/23"}, {dev: "sw2", port: "Gi0/23"}, "cat6");
        Object.entries(HOSTS).forEach(([id, h], i) => {
            const side = h.sw === "sw1" ? -1 : 1, col = Object.values(HOSTS).filter(x => x.sw === h.sw).indexOf(h);
            lab.add(h.printer ? "printer" : "pc", {id, name: h.name, on: true, pos: {x: side * 230 + (col - 1.5) * 120, y: 150 + (i % 2) * 40}});
            lab.connect({dev: id, port: "eth0"}, {dev: h.sw, port: h.port}, "cat6");
            const gw = h.ip.replace(/\.\d+$/, ".1");
            lab.pc.setStatic(id, {ip: h.ip, mask: 24, gateway: gw});
        });
        lab.log("Şəbəkə kabellənib, kompüterlərin ünvanları yazılıb; bütün portlar hələ VLAN 1-dədir.");
    },
    fns: {
        vlans(lab) {
            const items = [];
            for (const sw of ["sw1", "sw2"]) {
                for (const id of NEED) {
                    const r = lab.checks.run({type: "vlan", dev: sw, id, name: VLANS[id]});
                    items.push({ok: r.ok, text: `${nameOf(lab, sw)}: VLAN ${id} «${VLANS[id]}»`, detail: r.detail});
                }
            }
            return verdict(items);
        },
        access(lab) {
            const items = Object.entries(HOSTS).map(([id, h]) => {
                const peer = lab.peer({dev: id, port: "eth0"});
                if (!peer || !["switch", "l3switch"].includes(peer.dev.kind)) return {ok: false, text: `${h.name}: kommutatora qoşulmayıb`, detail: `${h.name}: eth0 kabeli kommutatora getmir.`};
                const l2 = peer.port.l2, where = `${peer.dev.name} ${peer.port.id}`;
                let detail = "";
                if (!l2) detail = `${where}: marşrutlanan portdur — kompüter üçün access port lazımdır.`;
                else if (l2.mode !== "access") detail = `${where} (${h.name}): rejim «${l2.mode}» — son cihaz portu access olmalıdır.`;
                else if (Number(l2.vlan) !== h.vlan) detail = `${where} (${h.name}): VLAN ${l2.vlan}, olmalıdır: VLAN ${h.vlan} (${VLANS[h.vlan]}).`;
                return {ok: !detail, text: `${h.name} → ${where}: VLAN ${h.vlan}`, detail};
            });
            return verdict(items);
        },
        trunk(lab) {
            const links = interSwitchLinks(lab);
            if (!links.length) return {ok: false, detail: "SW-MERTEBE-1 ilə SW-MERTEBE-2 arasında kabel yoxdur."};
            const items = [];
            for (const link of links) {
                for (const end of [link.a, link.b]) {
                    const p = trunkProblem(lab, end);
                    items.push({ok: !p, text: `${nameOf(lab, end.dev)} ${end.port}: trunk, VLAN ${NEED.join(",")}`, detail: p});
                }
            }
            items.push(pingItem(lab, "muh1", HOSTS.muh2.ip), pingItem(lab, "muel1", HOSTS.muel2.ip), pingItem(lab, "qonaq1", HOSTS.qonaq2.ip));
            return verdict(items);
        },
        routing(lab) {
            return verdict([pingItem(lab, "muh1", HOSTS.muel2.ip), pingItem(lab, "muel1", HOSTS.muh2.ip), pingItem(lab, "qonaq2", "192.168.30.1")]);
        },
        mgmt(lab) {
            const items = [];
            for (const [sw, ip] of Object.entries(MGMT)) {
                const svi = lab.dev(sw)?.cfg?.svis?.[99];
                items.push({ok: svi?.ip === ip, text: `${nameOf(lab, sw)}: interface Vlan99 = ${ip}`,
                    detail: svi?.ip === ip ? "" : `${nameOf(lab, sw)}: idarəetmə ünvanı VLAN 99 interfeysində (SVI) ${ip} olmalıdır (indi: ${svi?.ip || "yoxdur"}).`});
                items.push(pingItem(lab, "muel1", ip));
            }
            return verdict(items);
        },
        guest(lab) {
            return verdict([
                pingItem(lab, "qonaq1", HOSTS.prn1.ip), pingItem(lab, "qonaq2", HOSTS.prn1.ip),
                pingItem(lab, "qonaq1", HOSTS.muh1.ip, false), pingItem(lab, "qonaq2", HOSTS.muh2.ip, false),
                pingItem(lab, "qonaq1", MGMT.sw1, false),
                pingItem(lab, "muel2", HOSTS.muh1.ip),
            ]);
        },
    },
    tasks: [
        {id: "vlans", text: "Hər iki kommutatorda VLAN 10 MUHASIBAT, 20 MUELLIMLER, 30 QONAQ və 99 IDARE yaradılsın", check: {type: "fn", id: "vlans"}, hints: [
            "VLAN bir fiziki kommutatoru bir neçə məntiqi kommutatora bölür. VLAN bazası hər kommutatorda ayrıdır — ikisində də yaradılmalıdır.",
            "Kommutatorun CLI-sində «show vlan brief» hansı VLAN-ların olduğunu göstərir. VLAN qlobal konfiqurasiya rejimində yaradılır, adı VLAN rejimində verilir.",
            "configure terminal → vlan 10 → name MUHASIBAT → vlan 20 → name MUELLIMLER → vlan 30 → name QONAQ → vlan 99 → name IDARE. Eyni əmrləri SW-MERTEBE-2-də də yazın.",
        ]},
        {id: "access", text: "Kompüter və printer portları öz şöbəsinin VLAN-ına access port kimi verilsin", check: {type: "fn", id: "access"}, hints: [
            "Son cihazın (kompüter, printer) portu access rejimində olur və yalnız bir VLAN-a aiddir. Hansı cihazın hansı porta taxıldığını əvvəlcə öyrənin.",
            "«show interfaces status» və topologiyadakı kabellər: MUH-PC* Gi0/1-də, MUEL-PC* Gi0/5-də, printer SW-MERTEBE-2 Gi0/6-da, QONAQ-PC* Gi0/9-da. «show vlan brief» portun hansı VLAN-da olduğunu göstərir.",
            "interface gi0/1 → switchport mode access → switchport access vlan 10; Gi0/5 (və SW-MERTEBE-2-də Gi0/6) üçün vlan 20, Gi0/9 üçün vlan 30. «interface range gi0/5 - 6» bir neçə portu birdən seçir.",
        ]},
        {id: "trunk", text: "Mərtəbələr arası keçid trunk olsun və yalnız 10, 20, 30, 99 VLAN-larını daşısın — eyni şöbənin kompüterləri mərtəbələr arasında bir-birini görsün", check: {type: "fn", id: "trunk"}, hints: [
            "Bir kabel bir neçə VLAN-ı daşıyanda kadrlara 802.1Q etiketi (VLAN nömrəsi) əlavə olunur — belə port trunk adlanır. Lazımsız VLAN-ları trunkda saxlamaq təhlükəsizlik riskidir.",
            "Hər iki kommutatorda Gi0/23-ə baxın: «show interfaces trunk» rejimi və icazəli VLAN siyahısını göstərir. Trunkun iki ucu eyni qurulmalıdır.",
            "interface gi0/23 → switchport mode trunk → switchport trunk allowed vlan 10,20,30,99 (hər iki kommutatorda). Sonra MUH-PC1-dən ping 192.168.10.12.",
        ]},
        {id: "routing", text: "VLAN-lar arasında marşrutlaşdırma işləsin: mühasibatlıq və müəllimlər bir-birinə çatsın, hər VLAN öz şlüzünü (.1) görsün", check: {type: "fn", id: "routing"}, hints: [
            "Fərqli VLAN-lar fərqli IP şəbəkələridir — aralarında paketi 3-cü qat cihazı (marşrutlaşdırıcı və ya L3 kommutator) ötürür. Hər VLAN-ın şlüzü (.1) həmin cihazda olmalıdır.",
            "«Router-on-a-stick»: RT-MEKTEB-in bir fiziki portu (Gi0/0) hər VLAN üçün alt-interfeysə bölünür. Ona gedən SW-MERTEBE-1 Gi0/24 portu da trunk olmalıdır. Marşrutlaşdırıcı portları susmaya görə shutdown-dur. Alternativ: L3 kommutatorda «interface vlan N» + «ip routing».",
            "RT-MEKTEB: interface gi0/0 → no shutdown; interface gi0/0.10 → encapsulation dot1q 10 → ip address 192.168.10.1 255.255.255.0 (eyni qayda ilə .20, .30, .99). SW-MERTEBE-1: interface gi0/24 → switchport mode trunk → switchport trunk allowed vlan 10,20,30,99.",
        ]},
        {id: "mgmt", text: "Kommutatorlar idarəetmə VLAN-ında ünvan alsın (192.168.99.2 və .3) və müəllimlər otağındakı İT kompüterindən (MUEL-PC1) ping cavabı versin", check: {type: "fn", id: "mgmt"}, hints: [
            "L2 kommutatorun özünün IP ünvanı yalnız idarəetmə üçündür və virtual VLAN interfeysində (SVI) olur. Başqa şəbəkədən gələn sorğuya cavab verə bilməsi üçün ona şlüz də lazımdır.",
            "«show ip interface brief» Vlan99 interfeysini göstərir: «up/up» olmalıdır. VLAN 99 trunkda icazəli olmalı, marşrutlaşdırıcıda da 192.168.99.1 şlüzü olmalıdır.",
            "SW-MERTEBE-1: interface vlan 99 → ip address 192.168.99.2 255.255.255.0 → no shutdown → exit → ip default-gateway 192.168.99.1. SW-MERTEBE-2-də ünvan 192.168.99.3.",
        ]},
        {id: "guest", text: "Qonaqlar printerə çatsın, amma mühasibat və idarəetmə şəbəkələrinə çata bilməsin (müəllimlərin mühasibatlığa girişi qalsın)", check: {type: "fn", id: "guest"}, hints: [
            "VLAN-lar arası marşrutlaşdırma qurulanda hamı hamını görür. Trafiki süzmək üçün giriş siyahısı (ACL) lazımdır — qayda yuxarıdan aşağı yoxlanır, sonda gizli «deny any» var.",
            "Qonaq trafikinin hamısı marşrutlaşdırıcıya Gi0/0.30 alt-interfeysindən daxil olur — ACL-i ora «in» istiqamətində bağlamaq ən dəqiq yerdir. «show access-lists» uyğunluq saylarını göstərir.",
            "ip access-list extended QONAQ-IN → deny ip 192.168.30.0 0.0.0.255 192.168.10.0 0.0.0.255 → deny ip 192.168.30.0 0.0.0.255 192.168.99.0 0.0.0.255 → permit ip any any; sonra interface gi0/0.30 → ip access-group QONAQ-IN in.",
        ]},
    ],
    solution: {
        summary: "Əvvəl 2-ci qat (VLAN-lar, access portlar, trunk), sonra 3-cü qat (alt-interfeyslər və şlüzlər), ən sonda süzgəc (ACL). Hər mərhələni ping ilə yoxlayın.",
        steps: [
            {text: "SW-MERTEBE-1: VLAN-ları yaradın, portları bölün, Gi0/23 (mərtəbələr arası) və Gi0/24 (marşrutlaşdırıcıya) portlarını trunk edin, idarəetmə ünvanını verin.", dev: "sw1", cli: SW1_CLI},
            {text: "SW-MERTEBE-2: eyni VLAN bazası, access portlar (printer Gi0/6 da VLAN 20-dədir), trunk Gi0/23 və idarəetmə ünvanı.", dev: "sw2", cli: SW2_CLI,
                note: "Trunkun iki ucunda icazəli siyahı eyni olmalıdır; native VLAN da (susmaya görə 1) iki tərəfdə üst-üstə düşməlidir."},
            {text: "RT-MEKTEB: fiziki portu yandırın və hər VLAN üçün 802.1Q alt-interfeysi yaradın (router-on-a-stick).", dev: "rt1", cli: RT_CLI},
            {text: "RT-MEKTEB: qonaq şəbəkəsi üçün ACL yazın və onu qonaq alt-interfeysinə giriş istiqamətində bağlayın.", dev: "rt1", cli: ["configure terminal", ...ACL_LINES]},
            {text: "Yoxlama: MUH-PC1-dən müəllim kompüterinə, QONAQ-PC1-dən printerə (çatmalıdır) və mühasibatlığa (çatmamalıdır) ping.", dev: "qonaq1", cli: ["ping 192.168.20.50", "ping 192.168.10.11", "tracert 192.168.20.50"]},
            {text: "Kommutatorda və marşrutlaşdırıcıda nəticəyə baxın.", dev: "rt1", cli: ["show ip interface brief", "show access-lists", "show running-config"],
                note: "Alternativ: anbardakı L3 kommutatoru SW-MERTEBE-1-ə trunkla qoşub «ip routing» və «interface vlan 10/20/30/99» (SVI) ilə də marşrutlaşdırmaq olar; ACL onda «interface vlan 30»-a bağlanır."},
        ],
        why: "VLAN yayım domenlərini ayırır: fərqli VLAN-dakı cihazlar bir-birini yalnız 3-cü qat cihazı vasitəsilə görür, ona görə nəzarət nöqtəsi (ACL) də orada qoyulur. Trunk bir kabeldə bir neçə VLAN-ı 802.1Q etiketi ilə daşıyır — icazəli siyahını məhdudlaşdırmaq lazımsız VLAN-ların binaya yayılmasının qarşısını alır. Avadanlığın idarəetməsini ayrıca VLAN-a çıxarmaq istifadəçilərin kommutatorlara çatmasını çətinləşdirir.",
    },
    solve(lab) {
        lab.run("sw1", SW1_CLI);
        lab.run("sw2", SW2_CLI);
        lab.run("rt1", RT_CLI);
        lab.run("rt1", ["configure terminal", ...ACL_LINES]);
        lab.changed("cfg");
    },
    learn: [
        "VLAN — kommutatoru məntiqi hissələrə bölür: hər VLAN ayrıca yayım domeni və adətən ayrıca IP şəbəkəsidir.",
        "Access port — bir VLAN-a aiddir, kadrlar etiketsiz gedir (kompüter, printer). Trunk port — bir neçə VLAN-ı 802.1Q etiketi ilə daşıyır (kommutator ↔ kommutator / marşrutlaşdırıcı).",
        "Trunkda «allowed vlan» siyahısı — yalnız lazım olan VLAN-ları buraxın; native VLAN iki tərəfdə eyni olmalıdır.",
        "Router-on-a-stick — marşrutlaşdırıcının bir portu hər VLAN üçün alt-interfeysə (Gi0/0.10) bölünür; «encapsulation dot1q 10» VLAN nömrəsini bağlayır.",
        "SVI (interface vlan N) — L3 kommutatorda VLAN-ın virtual şlüzü; «ip routing» ilə VLAN-lar arasında sürətli marşrutlaşdırma.",
        "İdarəetmə VLAN-ı — kommutatorların öz IP ünvanları istifadəçi şəbəkələrindən ayrı saxlanılır; L2 kommutatora «ip default-gateway» lazımdır.",
        "Genişləndirilmiş ACL — mənbə + təyinat + protokol üzrə süzür; qaydalar yuxarıdan aşağı, sonda gizli «deny any». Mənbəyə yaxın, «in» istiqamətində bağlanır.",
    ],
    cheats: [
        {cmd: "show vlan brief", text: "VLAN-lar və onlara aid access portlar"},
        {cmd: "vlan 10 / name MUHASIBAT", text: "VLAN yaratmaq və ad vermək"},
        {cmd: "switchport mode access / switchport access vlan 10", text: "Portu bir VLAN-a vermək"},
        {cmd: "interface range gi0/5 - 6", text: "Bir neçə portu birdən sazlamaq"},
        {cmd: "switchport mode trunk", text: "Portu trunk etmək (802.1Q)"},
        {cmd: "switchport trunk allowed vlan 10,20,30,99", text: "Trunkda yalnız bu VLAN-ları buraxmaq"},
        {cmd: "show interfaces trunk", text: "Trunk portlar, native VLAN və icazəli siyahı"},
        {cmd: "interface gi0/0.10 / encapsulation dot1q 10", text: "Router-on-a-stick alt-interfeysi"},
        {cmd: "interface vlan 99 / ip address …", text: "Kommutatorun idarəetmə (SVI) ünvanı"},
        {cmd: "ip default-gateway 192.168.99.1", text: "L2 kommutatorun şlüzü"},
        {cmd: "ip access-list extended QONAQ-IN", text: "Adlı genişləndirilmiş ACL"},
        {cmd: "ip access-group QONAQ-IN in", text: "ACL-i interfeysə giriş istiqamətində bağlamaq"},
        {cmd: "show access-lists", text: "ACL qaydaları və uyğunluq sayları"},
        {cmd: "write memory", text: "Konfiqurasiyanı yadda saxlamaq (startup-config)"},
    ],
};
