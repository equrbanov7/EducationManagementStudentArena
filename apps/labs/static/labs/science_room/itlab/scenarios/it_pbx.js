// İT laboratoriyası · «IP-ATS və IP telefoniya» (səviyyə 2, telefoniya).
// Klinikanın data şəbəkəsi (VLAN 10) işləyir; IP-ATS rəfdədir, dörd IP telefon qutudan çıxıb masalardadır, şəhər xətti
// divardadır. Tələbə səs VLAN-ı (20) qurur, DHCP opsiya 150 ilə telefonlara ATS-in ünvanını verir, daxili nömrələr,
// «Qəbul» zəng qrupu və 9-la çıxan FXO şəhər xətti yaradır, qəbul kompüterini telefonun arxasına qoşur.
const PBX_IP = "192.168.20.5";
const STAFF = [
    // [telefon id, telefon adı, kommutator portu, daxili nömrə, ad, SIP parolu]
    ["tel1", "TEL-QEBUL1", "Gi0/1", "101", "Aygün Məmmədova (qəbul)", "Qbl-101-sip"],
    ["tel2", "TEL-QEBUL2", "Gi0/2", "102", "Günay Rzayeva (kassa)", "Qbl-102-sip"],
    ["tel3", "TEL-HEKIM1", "Gi0/3", "103", "dr. Rəşad Əliyev", "Hkm-103-sip"],
    ["tel4", "TEL-HEKIM2", "Gi0/4", "104", "dr. Nigar Hüseynova", "Hkm-104-sip"],
];
const OUT_NUMBER = "0125550170";               // təchizatçı ofisi (şəhər şəbəkəsinin sınaq nömrəsi)

const label = (check, text) => ({...check, label: text});
const pass = items => { const bad = items.find(i => !i.ok); return {ok: !bad, detail: bad?.detail || "", items}; };
const linkOf = (lab, dev, port) => Object.values(lab.world.links).find(l => (l.a.dev === dev && l.a.port === port) || (l.b.dev === dev && l.b.port === port)) || null;

// ── həllin CLI blokları (solution və solve() eyni massivləri işlədir) ──
const CLI_SW = [
    "enable", "configure terminal",
    "vlan 20", "name SES", "exit",
    "interface range gi0/1 - 8", "switchport voice vlan 20",
    "interface gi0/20", "description ATS-KLINIKA", "switchport mode access", "switchport access vlan 20",
    "interface gi0/24", "switchport trunk allowed vlan add 20",
    "end", "write memory", "show interfaces gi0/1 switchport", "show power inline",
];
const CLI_RT = [
    "enable", "configure terminal",
    "interface gi0/1.20", "description Ses VLAN", "encapsulation dot1q 20", "ip address 192.168.20.1 255.255.255.0", "exit",
    "ip dhcp excluded-address 192.168.20.1 192.168.20.9",
    "ip dhcp pool SES", "network 192.168.20.0 255.255.255.0", "default-router 192.168.20.1", `option 150 ip ${PBX_IP}`, "exit",
    "end", "write memory", "show ip dhcp binding",
];

export default {
    id: "it_pbx",
    title: "IP-ATS və IP telefoniya",
    goal: "Klinikada IP telefoniyanı işə salın: ayrıca səs VLAN-ı, DHCP opsiya 150 ilə avtomatik sazlama, işçilərin daxili nömrələri, «Qəbul» zəng qrupu, 9 ilə şəhərə çıxış və telefonun arxasına qoşulan kompüter.",
    level: 2, minutes: 40, track: "voice", mode: "build", startView: "topology",
    brief: [
        "«Səbail Diş Klinikası» (Bakı) köhnə analoq mini-ATS-dən imtina edir. Rəfdə yeni IP-ATS (ATS-KLINIKA) quraşdırılıb və kabeli SW-KLINIKA PoE kommutatorunun Gi0/20 portuna taxılıb; dörd IP telefon qutudan çıxarılıb masalara qoyulub. Şəhər telefon xətti divar rozetkasına gəlir, amma ATS-ə hələ qoşulmayıb.",
        "Data şəbəkəsi işləyir: VLAN 10 «DATA» (192.168.10.0/24), RT-KLINIKA şlüz və DHCP serveridir, Gi0/24 routerə gedən trunk-dır. Masalardakı rozetkalar kommutatorun Gi0/1–Gi0/4 portlarına gedir. Qəbulda masada bir rozetka var və orada indi PC-QEBUL taxılıb — telefon da həmin masada olmalıdır, ikinci kabel çəkmək mümkün deyil.",
        "Baş həkim telefon trafikinin kompüterlərdən ayrı olmasını istəyir: səs VLAN-ı 20 «SES», 192.168.20.0/24, şlüz .1, .1–.9 ehtiyatda; ATS-in ünvanı 192.168.20.5. Telefonlar ATS-in ünvanını özləri tapmalıdır — hər telefona əl ilə yazmaq olmaz.",
        "Nömrə planı: 101 — Aygün Məmmədova (qəbul, TEL-QEBUL1), 102 — Günay Rzayeva (kassa, TEL-QEBUL2), 103 — dr. Rəşad Əliyev (TEL-HEKIM1), 104 — dr. Nigar Hüseynova (TEL-HEKIM2). «Qəbul» qrupu 600 nömrəsində 101 və 102-ni birdən çaldırsın, şəhərdən gələn zənglər də ora düşsün. Şəhərə zəng 9 + nömrə ilə.",
    ],
    inventory: [{model: "sw-24g", count: 1}, {model: "phone-ip", count: 1}, {model: "pc", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 12});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.add("rt-4g", {id: "rt1", name: "RT-KLINIKA"});
        lab.add("sw-24p", {id: "sw1", name: "SW-KLINIKA"});
        lab.add("pbx-50", {id: "pbx1", name: "ATS-KLINIKA"});
        lab.add("pstn", {id: "pstn1", name: "Şəhər xətti"});
        for (const [id, name] of STAFF) lab.add("phone-ip", {id, name});
        lab.add("pc", {id: "pc1", name: "PC-QEBUL"});
        lab.physical.mount("rt1", "rack1", 8);
        lab.physical.mount("sw1", "rack1", 6);
        lab.physical.mount("pbx1", "rack1", 4);
        lab.connect({dev: "rt1", port: "Gi0/1"}, {dev: "sw1", port: "Gi0/24"}, "cat6");
        lab.connect({dev: "pbx1", port: "lan"}, {dev: "sw1", port: "Gi0/20"}, "cat6");
        lab.connect({dev: "pc1", port: "eth0"}, {dev: "sw1", port: "Gi0/1"}, "cat6");
        for (const id of ["rt1", "sw1", "pbx1", "pc1"]) lab.physical.setPower(id, true);
        lab.run("sw1", ["enable", "configure terminal", "hostname SW-KLINIKA", "vlan 10", "name DATA", "exit",
            "interface range gi0/1 - 16", "switchport mode access", "switchport access vlan 10",
            "interface gi0/24", "description RT-KLINIKA", "switchport mode trunk", "switchport trunk allowed vlan 10", "end", "write memory"]);
        lab.run("rt1", ["enable", "configure terminal", "hostname RT-KLINIKA", "interface gi0/1", "no shutdown",
            "interface gi0/1.10", "description Data VLAN", "encapsulation dot1q 10", "ip address 192.168.10.1 255.255.255.0", "exit",
            "ip dhcp excluded-address 192.168.10.1 192.168.10.9",
            "ip dhcp pool DATA", "network 192.168.10.0 255.255.255.0", "default-router 192.168.10.1", "exit", "end", "write memory"]);
        lab.pc.refresh();
        lab.log("ATS-KLINIKA zavod vəziyyətindədir: IP ünvanı, daxili nömrə və xətt yoxdur.", {level: "warn", dev: "pbx1"});
    },
    fns: {
        voiceVlan(lab) {
            const vlan = lab.checks.run({type: "vlan", dev: "sw1", id: 20, name: "SES"});
            const items = [{ok: vlan.ok, text: "SW-KLINIKA: VLAN 20 «SES»", detail: vlan.detail}];
            for (const [id, name, port] of STAFF) {
                const st = lab.voice.status(id);
                let detail = "";
                if (!st.link) detail = `${name}: şəbəkə kabeli taxılmayıb və ya link yoxdur (masadakı rozetka — ${port}).`;
                else if (!st.powered) detail = `${name}: telefon sönülüdür — ${st.poe?.detail || "PoE qidası yoxdur"}.`;
                else if (!/^192\.168\.20\./.test(st.ip)) detail = st.ip ? `${name}: ${st.ip} ünvanı data VLAN-ındandır — telefon səs VLAN-ından (192.168.20.x) ünvan almalıdır. Port sazlandıqdan sonra telefonda «Şəbəkə → Yadda saxla» ilə ünvanı yeniləyin.` : `${name}: IP ünvanı yoxdur — DHCP cavab vermir.`;
                items.push({ok: !detail, text: `${name}: ${st.ip || "ünvan yoxdur"}`, detail});
            }
            return pass(items);
        },
        provisioned(lab) {
            const ping = lab.engine.ping("rt1", PBX_IP, {count: 1, quiet: true});
            const items = [{ok: ping.ok, text: `ATS-KLINIKA ${PBX_IP} ünvanında cavab verir`, detail: ping.ok ? "" : `RT-KLINIKA → ${PBX_IP}: ${ping.detail || "cavab yoxdur"}`}];
            for (const [id, name] of STAFF) {
                const st = lab.voice.status(id);
                let detail = "";
                if (st.serverSource === "manual") detail = `${name}: SIP server əl ilə yazılıb (${st.server}) — sahəni boş saxlayın ki, telefon onu DHCP-dən götürsün.`;
                else if (st.serverSource !== "dhcp") detail = `${name}: DHCP cavabında ATS-in ünvanı (opsiya 150) gəlmir.`;
                else if (st.server !== PBX_IP) detail = `${name}: DHCP ATS ünvanı kimi ${st.server} verir, ${PBX_IP} olmalıdır.`;
                items.push({ok: !detail, text: `${name}: SIP server ${st.server || "—"}${st.serverSource === "dhcp" ? " (DHCP)" : ""}`, detail});
            }
            return pass(items);
        },
    },
    tasks: [
        {id: "voicevlan", text: "Dörd IP telefon PoE ilə işləsin və səs VLAN-ından (VLAN 20 «SES», 192.168.20.0/24) ünvan alsın", check: {type: "fn", id: "voiceVlan"}, hints: [
            "IP telefon qidanı kabeldən (PoE) alır və kommutatordan «səs VLAN-ı»nı öyrənir: öz trafikini teqli, arxasındakı kompüterinkini teqsiz göndərir. Yeni VLAN-ın şlüzü və DHCP hovuzu routerdə olmalıdır.",
            "SW-KLINIKA: «show vlan brief», «show interfaces gi0/2 switchport» (Voice VLAN sətri), «show interfaces trunk»; RT-KLINIKA: «show ip dhcp pool». Telefonun ekranında «Şəbəkə» bölməsi aldığı ünvanı göstərir.",
            "SW: vlan 20 → name SES; interface range gi0/1 - 8 → switchport voice vlan 20; gi0/24 → switchport trunk allowed vlan add 20. RT: interface gi0/1.20 → encapsulation dot1q 20, ip address 192.168.20.1 255.255.255.0; ip dhcp pool SES → network 192.168.20.0 255.255.255.0, default-router 192.168.20.1. Telefonları Gi0/1–Gi0/4-ə taxın.",
        ]},
        {id: "provision", text: `IP-ATS ${PBX_IP} ünvanında işləsin, telefonlar onun ünvanını DHCP-dən (opsiya 150) avtomatik öyrənsin`, check: {type: "fn", id: "provisioned"}, hints: [
            "Telefonun ATS-i tapmasının iki yolu var: hər telefona əl ilə yazmaq və ya DHCP cavabına xüsusi opsiya əlavə etmək. Klinikada telefonlar çoxaldıqca ikinci yol vaxt qənaət edir.",
            "ATS-ə iki klik → «ATS-in IP ünvanı» (və şlüz). ATS-in portu (Gi0/20) səs VLAN-ında olmalıdır. Routerdə «show running-config» ilə SES hovuzunda «option» sətrinə baxın; telefonda «Vəziyyət» → SIP server «(DHCP opsiya 150)» yazmalıdır.",
            `ATS: ${PBX_IP}/24, şlüz 192.168.20.1; SW: interface gi0/20 → switchport access vlan 20; RT: ip dhcp pool SES → option 150 ip ${PBX_IP}. Telefonda «SIP server» sahəsini boş saxlayın.`,
        ]},
        {id: "ext", text: "Hər işçinin daxili nömrəsi olsun və telefonu öz nömrəsi ilə qeydiyyatdan keçsin (101, 102, 103, 104)", check: {type: "all", of: STAFF.map(([id, name, , ext]) => label({type: "registered", phone: id, ext}, `${name} ${ext} nömrəsi ilə qeydiyyatdadır`))}, hints: [
            "Qeydiyyat (SIP REGISTER) üçün ATS-də daxili nömrə + parol olmalı, telefonda eyni nömrə və parol yazılmalıdır. Bir nömrə yalnız bir telefonda ola bilər.",
            "ATS → «Daxili nömrələr (SIP)» → «Yeni daxili nömrə». Telefonda menyu → «SIP hesabı». Qeydiyyat alınmırsa telefonun «Vəziyyət» ekranındakı səbəbə baxın (403 — parol, 404 — belə nömrə yoxdur).",
            "ATS: 101 «Aygün Məmmədova (qəbul)», 102 «Günay Rzayeva (kassa)», 103 «dr. Rəşad Əliyev», 104 «dr. Nigar Hüseynova» — hər birinə ayrı parol. TEL-QEBUL1 → 101, TEL-QEBUL2 → 102, TEL-HEKIM1 → 103, TEL-HEKIM2 → 104, parollar ATS-dəki ilə eyni.",
        ]},
        {id: "group", text: "«Qəbul» zəng qrupu: 600 yığılanda 101 və 102 birdən çalsın, şəhərdən gələn zənglər də bu qrupa düşsün", check: {type: "all", of: [
            label({type: "call", from: "tel3", to: "600"}, "TEL-HEKIM1 → 600 (Qəbul qrupu)"),
            label({type: "cfg", dev: "pbx1", path: "cfg.pbx.groups", includes: {num: "600", members: ["101", "102"]}}, "ATS: 600 qrupunda 101 və 102"),
            label({type: "cfg", dev: "pbx1", path: "cfg.pbx.dialplan.inbound", equals: "600"}, "ATS: gələn şəhər zəngləri → 600")]}, hints: [
            "Zəng qrupu (ring group) bir nömrə arxasında bir neçə telefonu birləşdirir: xəstə qəbula zəng edəndə kim boşdursa o götürür.",
            "ATS → «Zəng qrupları» → «Yeni zəng qrupu»: nömrə, üzvlər, strategiya. «Yığım planı» bölməsində «Gələn zənglər» sahəsi şəhərdən gələn zəngin hara düşəcəyini təyin edir.",
            "Qrup 600 «Qəbul», üzvlər 101 və 102, strategiya «Hamısı birdən»; Yığım planı → «Gələn zənglər»: 600.",
        ]},
        {id: "pstn", text: `Şəhər xətti işləsin: həkim telefonundan 9 + ${OUT_NUMBER} yığanda zəng şəhərə çıxsın`, check: {type: "all", of: [
            label({type: "call", from: "tel3", to: `9${OUT_NUMBER}`}, `TEL-HEKIM1 → 9${OUT_NUMBER} (şəhər)`),
            label({type: "call", from: "tel2", to: `9${OUT_NUMBER}`}, `TEL-QEBUL2 → 9${OUT_NUMBER} (şəhər)`)]}, hints: [
            "Analoq şəhər xətti ATS-in FXO portuna RJ11 telefon kabeli ilə taxılır. ATS-ə «hansı prefiks bu xəttə aiddir» deyilməlidir — prefiks yığılanda kəsilir, qalan nömrə şəhərə gedir.",
            "Anbardan «Telefon kabeli RJ11» götürün: ATS-in fxo1 portu ↔ «Şəhər xətti» buludunun line1 portu. ATS → «Şəhər xətləri» → «Xəttin vəziyyəti» — «Xətt hazırdır» yazmalıdır.",
            "RJ11: ATS-KLINIKA fxo1 ↔ Şəhər xətti line1; ATS → «Yeni şəhər xətti»: port fxo1, prefiks 9.",
        ]},
        {id: "pc", text: "PC-QEBUL qəbul telefonunun (TEL-QEBUL1) arxasına qoşulsun və data VLAN-ından (192.168.10.0/24) ünvan alsın; telefon da işləsin", check: {type: "all", of: [
            label({type: "link", a: "pc1:eth0", b: "tel1:pc"}, "PC-QEBUL eth0 ↔ TEL-QEBUL1 «PC» portu"),
            {type: "dhcp", dev: "pc1"},
            label({type: "port", dev: "pc1", port: "eth0", where: {"l3.ip": {matches: "^192\\.168\\.10\\."}}}, "PC-QEBUL-un ünvanı 192.168.10.x (data VLAN)"),
            label({type: "registered", phone: "tel1", ext: "101"}, "TEL-QEBUL1 101 ilə qeydiyyatdadır")]}, hints: [
            "Masada bir rozetka varsa, telefon kommutatorla kompüter arasına qoyulur: telefonun içində kiçik kommutator var, kompüterin teqsiz trafikini port access VLAN-ına (data) ötürür.",
            "Telefonun arxasında iki port var: «LAN» (divara/kommutatora) və «PC» (kompüterə). İndi PC-QEBUL birbaşa Gi0/1-dədir — o kabeli telefona keçirin.",
            "Gi0/1 ↔ TEL-QEBUL1 LAN, TEL-QEBUL1 PC ↔ PC-QEBUL eth0 (Cat6). Kompüterdə ipconfig — 192.168.10.x olmalıdır, telefonda 192.168.20.x.",
        ]},
    ],
    solution: {
        summary: "Əvvəl şəbəkə (səs VLAN-ı, DHCP + opsiya 150, ATS-in ünvanı), sonra fiziki qoşulma (telefonlar, PC telefonun arxasında, şəhər xətti), sonra ATS-in özü (nömrələr, qrup, xətt) və telefonların SIP hesabları.",
        steps: [
            {text: "SW-KLINIKA: VLAN 20 «SES», masa portlarında səs VLAN-ı, ATS portu VLAN 20-də, uplink-ə VLAN 20 əlavə.", dev: "sw1", cli: CLI_SW,
                note: "«switchport voice vlan» access portu trunk etmir: kompüter VLAN 10-da qalır, telefon öz trafikini VLAN 20 teqi ilə göndərir."},
            {text: "RT-KLINIKA: səs VLAN-ı üçün şlüz və opsiya 150 ilə DHCP hovuzu.", dev: "rt1", cli: CLI_RT},
            {text: `ATS-ə iki klik → «ATS-in IP ünvanı»: ${PBX_IP}/24, şlüz 192.168.20.1.`},
            {text: "Cat6 ilə: PC-QEBUL-un kabelini Gi0/1-dən çıxarın; Gi0/1 ↔ TEL-QEBUL1 LAN, TEL-QEBUL1 PC ↔ PC-QEBUL eth0; TEL-QEBUL2 → Gi0/2, TEL-HEKIM1 → Gi0/3, TEL-HEKIM2 → Gi0/4. Telefonlar PoE ilə yanıb səs VLAN-ından ünvan alır.",
                note: "Telefonu port sazlanmazdan əvvəl taxmısınızsa, o data VLAN-ından ünvan alıb: telefonda «Şəbəkə → Yadda saxla» (DHCP-dən yenidən al) və ya kabeli çıxarıb taxın."},
            {text: "RJ11 telefon kabeli: ATS-KLINIKA fxo1 ↔ Şəhər xətti line1."},
            {text: "ATS → «Daxili nömrələr (SIP)»: 101, 102, 103, 104 (ad + SIP parolu); «Zəng qrupları»: 600 «Qəbul» = 101 + 102, «Hamısı birdən»; «Şəhər xətləri»: fxo1, prefiks 9; «Yığım planı» → «Gələn zənglər»: 600."},
            {text: "Hər telefonda menyu → «SIP hesabı»: SIP server boş (DHCP-dən gəlir), daxili nömrə və ATS-dəki parol → «Yadda saxla və qeydiyyatdan keç»."},
            {text: "Yoxlama: TEL-HEKIM1-dən 600 yığın — iki qəbul telefonu birdən çalır; 9 0125550170 — «Təchizatçı ofisi» cavab verir; PC-QEBUL-da ipconfig → 192.168.10.x."},
        ],
        why: "Səs ayrıca VLAN-da olanda kompüter trafiki danışığı pozmur və telefonlar üçün ayrıca qaydalar (QoS, ACL) yazmaq asanlaşır. DHCP opsiya 150 avtomatik sazlamanın açarıdır: yeni telefon taxılan kimi ATS-in ünvanını öyrənir. Zəng qrupu bir xidmət nömrəsini bir neçə insana paylayır, FXO portu isə analoq şəhər xəttini ATS-ə bağlayır — çıxış prefiksi daxili nömrəni şəhər nömrəsindən ayırır.",
    },
    solve(lab) {
        lab.run("sw1", CLI_SW);
        lab.run("rt1", CLI_RT);
        lab.pc.setStatic("pbx1", {ip: PBX_IP, mask: 24, gateway: "192.168.20.1"});
        const old = linkOf(lab, "pc1", "eth0");
        if (old) lab.disconnect(old.id);
        for (const [id, , port] of STAFF) lab.connect({dev: id, port: "lan"}, {dev: "sw1", port}, "cat6");
        lab.connect({dev: "pc1", port: "eth0"}, {dev: "tel1", port: "pc"}, "cat6");
        lab.connect({dev: "pbx1", port: "fxo1"}, {dev: "pstn1", port: "line1"}, "phone-rj11");
        const P = lab.voice.pbx;
        for (const [, , , num, name, secret] of STAFF) P.addExtension("pbx1", {num, name, secret});
        P.setGroup("pbx1", {num: "600", name: "Qəbul", members: ["101", "102"], strategy: "ringall"});
        P.setTrunk("pbx1", {name: "Şəhər xətti", port: "fxo1", prefix: "9"});
        P.setDialplan("pbx1", {inbound: "600"});
        lab.pc.refresh();
        for (const [id, , , ext, , secret] of STAFF) lab.voice.setSip(id, {server: "", ext, secret});
        lab.voice.settle();
    },
    learn: [
        "PoE — telefon və AP qidanı şəbəkə kabelindən alır; kommutatorun PoE büdcəsi (W) neçə cihazı qidalandıra biləcəyini müəyyən edir.",
        "Səs VLAN-ı (voice VLAN) — eyni access portda kompüter data VLAN-ında (teqsiz), telefon isə səs VLAN-ında (teqli) işləyir.",
        "DHCP opsiya 150 (və ya 66) — telefona ATS / sazlama serverinin ünvanını verir; telefonlar əl ilə sazlanmır.",
        "SIP qeydiyyatı — telefon ATS-ə «bu nömrə mənəm» deyir; nömrə + parol ATS-dəki ilə eyni olmalıdır.",
        "Zəng qrupu — bir nömrə ilə bir neçə telefonu çaldırmaq: «hamısı birdən» və ya «növbə ilə».",
        "FXO portu — ATS-i analoq şəhər xəttinə bağlayır (FXS isə analoq telefonu ATS-ə). Çıxış prefiksi (9) yığılanda kəsilir.",
        "Telefonun «PC» portu — bir rozetkadan həm telefon, həm kompüter: telefon daxili kommutator kimi işləyir.",
    ],
    cheats: [
        {cmd: "switchport voice vlan 20", text: "Access portda telefon üçün səs VLAN-ı"},
        {cmd: "show interfaces gi0/1 switchport", text: "Portun access və voice VLAN-ları"},
        {cmd: "show power inline", text: "PoE: hansı port nə qədər güc verir"},
        {cmd: "option 150 ip 192.168.20.5", text: "DHCP hovuzunda telefonlara ATS ünvanı"},
        {cmd: "show ip dhcp binding", text: "Telefonlara və kompüterlərə verilən ünvanlar"},
        {cmd: "switchport trunk allowed vlan add 20", text: "Trunk-a VLAN əlavə edir"},
        {cmd: "show lldp neighbors", text: "Kommutatorun gördüyü qonşu cihazlar (telefonlar da)"},
        {cmd: "ipconfig", text: "Telefonun arxasındakı kompüterin ünvanı (data VLAN)"},
        {cmd: "*43", text: "Telefonda exo testi — səs yolunu yoxlayır"},
        {cmd: "9 + nömrə", text: "Şəhər xəttinə çıxış"},
    ],
};
