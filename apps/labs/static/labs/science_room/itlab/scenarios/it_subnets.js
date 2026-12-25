// İT laboratoriyası · «Ünvan planı: VLSM ilə bölgü» (səviyyə 2, şəbəkə).
// Kollecə bir /23 blok verilib. Tələbə dörd şəbəkəni və iki bina arasındakı xətti ehtiyaca görə bölür, marşrutlaşdırıcılara
// yazır, DHCP hovuzlarını və marşrutları qurur, axırda köhnə planı pozmadan yeni kabinet üçün yer tapır.
// Yoxlamalar konkret ünvan tələb etmir: ölçü, sərhəd, blokun daxili və kəsişmə hesablanır — düzgün olan hər plan keçir.
import {parseIp, networkInt, broadcastInt, network, prefixToMask, hostCount, inSubnet} from "../sim/ip.js";

const BLOCK = {net: "172.20.8.0", mask: 23};
const NEEDS = {
    10: {name: "Tələbələr", users: 200, rt: "rta", pc: "pct"},
    20: {name: "Müəllimlər", users: 100, rt: "rta", pc: "pcm"},
    30: {name: "Mühasibatlıq", users: 28, rt: "rtb", pc: "pch"},
    40: {name: "Kameralar", users: 12, rt: "rtb", pc: "pck"},
    50: {name: "Yeni kabinet", users: 10, rt: "rtb", pc: "pcl"},
};
const OLD = [10, 20, 30, 40], SRV_IP = "172.20.9.226", RT = {rta: "RT-A", rtb: "RT-B"}, AT = {rta: "RT-A-da", rtb: "RT-B-də"};

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (ok, text, detail = text, ping) => ({ok: !!ok, text, detail: ok ? "" : detail, ...(ping && !ok ? {ping} : {})});
const show = n => `${network(n.ip, n.mask)}/${n.mask}`;

/** İki marşrutlaşdırıcıda yazılmış bütün şəbəkələr: [{key, label, ip, mask}] (xəttin iki ucu bir şəbəkədir). */
function networks(lab) {
    const out = [];
    for (const rt of ["rta", "rtb"]) for (const sub of Object.values(lab.dev(rt).cfg.subifs || {})) {
        if (sub.ip) out.push({key: `${rt}#${sub.vlan}`, label: NEEDS[sub.vlan]?.name || (Number(sub.vlan) === 60 ? "Serverlər" : `VLAN ${sub.vlan}`), ip: sub.ip, mask: Number(sub.mask)});
    }
    const wan = ["rta", "rtb"].map(rt => lab.port({dev: rt, port: "Gi0/1"})?.l3).find(l => l?.ip);
    if (wan) out.push({key: "wan", label: "Binalararası xətt", ip: wan.ip, mask: Number(wan.mask)});
    return out;
}
const gatewayOf = (lab, vlan) => networks(lab).find(n => n.key === `${NEEDS[vlan].rt}#${vlan}`) || null;
const cross = (a, b) => networkInt(parseIp(a.ip), a.mask) <= broadcastInt(parseIp(b.ip), b.mask) && networkInt(parseIp(b.ip), b.mask) <= broadcastInt(parseIp(a.ip), a.mask);
const inBlock = n => n.mask >= BLOCK.mask && inSubnet(n.ip, BLOCK.net, BLOCK.mask);

function clashItem(lab, me) {
    const other = networks(lab).find(n => n.key !== me.key && cross(n, me));
    return item(!other, `${me.label}: başqa şəbəkə ilə kəsişmir`, other && `${me.label} (${show(me)}) ilə ${other.label} (${show(other)}) kəsişir: eyni ünvan iki yerdə ola bilər.`);
}
/** Bir şəbəkənin planı: yazılıb, blokun içindədir, ehtiyaca bəs edir, israf yoxdur, kəsişmir. */
function planItems(lab, vlan) {
    const need = NEEDS[vlan], me = gatewayOf(lab, vlan), at = AT[need.rt], hosts = need.users + 1;            // +1 — şlüzün özü
    if (!me) return [item(false, `${need.name}: ${at} şlüz ünvanı yazılıb`, `${need.name}: ${at} Gi0/0.${vlan} (VLAN ${vlan}) üçün ünvan yazılmayıb.`)];
    const has = hostCount(me.mask), half = hostCount(me.mask + 1);
    return [
        item(inBlock(me), `${need.name}: ${show(me)} verilmiş blokun içindədir`, `${need.name}: ${show(me)} bizə verilmiş ${BLOCK.net}/${BLOCK.mask} blokundan kənardır.`),
        item(has >= hosts, `${need.name}: ünvan çatır (${has} ≥ ${hosts})`, `${need.name}: /${me.mask} cəmi ${has} cihaz ünvanı verir, lazımdır ${hosts} (${need.users} cihaz + şlüz).`),
        item(half < hosts, `${need.name}: artıq ünvan sərf olunmur`, `${need.name}: /${me.mask} ${has} ünvan verir, ehtiyac isə ${hosts}-dir. Yarısı da bəs edərdi — belə israfla blok hamıya çatmayacaq.`),
        clashItem(lab, me),
    ];
}
function dhcpItems(lab, vlan) {
    const need = NEEDS[vlan], me = gatewayOf(lab, vlan), l3 = lab.port({dev: need.pc, port: "eth0"})?.l3, who = nameOf(lab, need.pc);
    const has = lab.checks.run({type: "dhcp", dev: need.pc, port: "eth0"});
    if (!me) return [item(false, `${who}: DHCP ilə ünvan alıb`, `${need.name}: əvvəlcə şlüzün ünvanını yazın.`)];
    if (!has.ok || !l3?.ip) return [item(false, `${who}: DHCP ilə ünvan alıb`, `${who} ünvan almayıb: ${AT[need.rt]} ${need.name} üçün hovuz varmı? Hovuzu yazandan sonra kompüterdə «ipconfig /renew» edin.`)];
    return [
        item(inSubnet(l3.ip, network(me.ip, me.mask), me.mask) && Number(l3.mask) === me.mask, `${who}: ünvan öz şəbəkəsindəndir`, `${who} ${l3.ip}/${l3.mask} alıb, şəbəkə isə ${show(me)}. Hovuzun «network» sətrini düzəldib ünvanı yeniləyin.`),
        item(lab.engine.ping(need.pc, me.ip, {count: 1, quiet: true}).ok && l3.ip !== me.ip, `${who} → öz şlüzü ${me.ip}`, `${who} öz şlüzünə (${me.ip}) çatmır: hovuzda default-router və şlüzün istisna edilməsinə baxın.`, {from: need.pc, to: me.ip}),
    ];
}
function pingItem(lab, from, to, label = to) {
    const r = lab.engine.ping(from, to, {count: 1, quiet: true});
    return item(r.ok, `${nameOf(lab, from)} → ${label}`, `${nameOf(lab, from)} → ${label}: ${r.detail || "cavab yoxdur"}`, {from, to});
}

const SW = (host, access) => ["enable", "configure terminal", `hostname ${host}`, ...access.flatMap(([port, vlan, name]) => [`vlan ${vlan}`, `name ${name}`, "exit", `interface ${port}`, "switchport mode access", `switchport access vlan ${vlan}`, "exit"]),
    "interface gi0/24", "switchport mode trunk", "end", "write memory"];
const SUB = (vlan, ip, prefix) => [`interface gi0/0.${vlan}`, `encapsulation dot1q ${vlan}`, `ip address ${ip} ${prefixToMask(prefix)}`, "exit"];
const POOL = (name, net, prefix, gw) => [`ip dhcp excluded-address ${gw}`, `ip dhcp pool ${name}`, `network ${net} ${prefixToMask(prefix)}`, `default-router ${gw}`, "exit"];
const CONF = lines => ["enable", "configure terminal", ...lines, "end", "write memory"];

const FIX = {
    a: CONF([...SUB(10, "172.20.8.1", 24), ...SUB(20, "172.20.9.1", 25)]),
    b: CONF([...SUB(30, "172.20.9.129", 27), ...SUB(40, "172.20.9.161", 28)]),
    wanA: CONF(["interface gi0/1", "ip address 172.20.9.177 255.255.255.252", "no shutdown", "exit"]),
    wanB: CONF(["interface gi0/1", "ip address 172.20.9.178 255.255.255.252", "no shutdown", "exit"]),
    poolA: CONF([...POOL("TELEBE", "172.20.8.0", 24, "172.20.8.1"), ...POOL("MUELLIM", "172.20.9.0", 25, "172.20.9.1")]),
    poolB: CONF([...POOL("MUHASIBAT", "172.20.9.128", 27, "172.20.9.129"), ...POOL("KAMERA", "172.20.9.160", 28, "172.20.9.161")]),
    routeA: CONF(["ip route 172.20.9.128 255.255.255.192 172.20.9.178"]),
    routeB: CONF(["ip route 0.0.0.0 0.0.0.0 172.20.9.177"]),
    newB: CONF([...SUB(50, "172.20.9.193", 28), ...POOL("KABINET", "172.20.9.192", 28, "172.20.9.193")]),
    newA: CONF(["ip route 172.20.9.192 255.255.255.240 172.20.9.178"]),
};

export default {
    id: "it_subnets",
    title: "Ünvan planı: VLSM ilə bölgü",
    goal: "Bir /23 bloku beş şəbəkəyə ehtiyaca görə bölün, iki binanın marşrutlaşdırıcılarında qurun və yeni kabinet üçün köhnə planı pozmadan yer tapın.",
    level: 2, minutes: 40, track: "network", mode: "build", startView: "topology",
    brief: [
        `Lənkəran Texniki Kollecinə ${BLOCK.net}/${BLOCK.mask} bloku verilib — cəmi 512 ünvan. Başqa ünvan olmayacaq.`,
        "A binası (RT-A): tələbələr VLAN 10 — 200 cihaz, müəllimlər VLAN 20 — 100 cihaz. B binası (RT-B): mühasibatlıq VLAN 30 — 28 cihaz, kameralar VLAN 40 — 12 cihaz. Binaları RT-A Gi0/1 ↔ RT-B Gi0/1 xətti birləşdirir.",
        "Server şəbəkəsi (VLAN 60, 172.20.9.224/28) işləyir və ona toxunmaq olmaz: SRV-KOLLEC 172.20.9.226.",
        "Hər şəbəkəyə cihazlardan əlavə bir ünvan da şlüz üçün lazımdır. Maska ehtiyaca bəs edən ƏN KİÇİK şəbəkəni verməlidir. Kommutatorlar və VLAN-lar hazırdır.",
        "Köməkçiniz tələbə şəbəkəsini başlayıb, amma hesabını yoxlamayıb. Əvvəl planı kağızda və ya «Qeydlər»də qurun; aşağıdakı «IP kalkulyatoru» sərhədləri yoxlamağa kömək edir.",
    ],
    inventory: [{model: "pc", count: 1}],
    build(lab) {
        lab.add("rt-4g", {id: "rta", name: "RT-A", on: true, pos: {x: -210, y: -170}});
        lab.add("rt-4g", {id: "rtb", name: "RT-B", on: true, pos: {x: 210, y: -170}});
        lab.add("sw-24g", {id: "swa", name: "SW-A", on: true, pos: {x: -210, y: -20}});
        lab.add("sw-24g", {id: "swb", name: "SW-B", on: true, pos: {x: 210, y: -20}});
        lab.add("srv-1u", {id: "srv", name: "SRV-KOLLEC", pos: {x: -350, y: 130}});
        [["pct", "PC-TELEBE", -210], ["pcm", "PC-MUELLIM", -70], ["pch", "PC-MUHASIB", 80], ["pck", "NVR-KAMERA", 210], ["pcl", "PC-KABINET", 340]].forEach(([id, name, x]) => lab.add("pc", {id, name, on: true, pos: {x, y: 130}}));
        lab.connect("rta:Gi0/0", "swa:Gi0/24", "cat6");
        lab.connect("rtb:Gi0/0", "swb:Gi0/24", "cat6");
        lab.connect("rta:Gi0/1", "rtb:Gi0/1", "cat6", {label: "Binalararası xətt"});
        [["pct", "swa:Gi0/1"], ["pcm", "swa:Gi0/2"], ["pch", "swb:Gi0/1"], ["pck", "swb:Gi0/2"], ["pcl", "swb:Gi0/3"]].forEach(([id, to]) => lab.connect(`${id}:eth0`, to, "cat6"));
        lab.connect("srv:eno1", "swa:Gi0/3", "cat6");
        lab.run("swa", SW("SW-A", [["gi0/1", 10, "TELEBE"], ["gi0/2", 20, "MUELLIM"], ["gi0/3", 60, "SERVER"]]));
        lab.run("swb", SW("SW-B", [["gi0/1", 30, "MUHASIBAT"], ["gi0/2", 40, "KAMERA"], ["gi0/3", 50, "KABINET"]]));
        lab.run("rta", ["enable", "configure terminal", "hostname RT-A", "interface gi0/0", "no shutdown", "exit", ...SUB(60, "172.20.9.225", 28), ...SUB(10, "172.20.8.1", 25), "end", "write memory"]);
        lab.run("rtb", ["enable", "configure terminal", "hostname RT-B", "interface gi0/0", "no shutdown", "end", "write memory"]);
        lab.server.provision("srv", {os: "linux", hostname: "srv-kollec", ip: `${SRV_IP}/28`, gateway: "172.20.9.225", packages: ["nginx"]});
        for (const need of Object.values(NEEDS)) lab.pc.setDhcp(need.pc);
        lab.log("Serverlərdən başqa heç bir şəbəkə hazır deyil: kompüterlər DHCP-dən ünvan ala bilmir.", {level: "info"});
    },
    fns: {
        planA: lab => verdict([...planItems(lab, 10), ...planItems(lab, 20)]),
        planB: lab => verdict([...planItems(lab, 30), ...planItems(lab, 40)]),
        wan(lab) {
            const [a, b] = ["rta", "rtb"].map(rt => lab.port({dev: rt, port: "Gi0/1"})?.l3);
            if (!a?.ip || !b?.ip) return verdict([item(false, "Xəttin iki ucunda ünvan var", `${a?.ip ? RT.rtb : RT.rta} Gi0/1-də ünvan yoxdur.`)]);
            const me = {key: "wan", label: "Binalararası xətt", ip: a.ip, mask: Number(a.mask)};
            return verdict([
                item(me.mask === Number(b.mask) && inSubnet(b.ip, network(a.ip, me.mask), me.mask) && a.ip !== b.ip, "İki uc eyni şəbəkədədir", `RT-A ${a.ip}/${a.mask}, RT-B ${b.ip}/${b.mask} — eyni şəbəkədə iki fərqli ünvan olmalıdır.`),
                item(inBlock(me), "Xətt verilmiş blokdandır", `${show(me)} ${BLOCK.net}/${BLOCK.mask} blokundan kənardır.`),
                item(me.mask >= 30, "Xəttə yalnız iki ünvan sərf olunub", `Xətdə cəmi iki cihaz var, /${me.mask} isə ${hostCount(me.mask)} ünvan tutur.`),
                clashItem(lab, me),
                item(lab.engine.ping("rta", b.ip, {count: 1, quiet: true}).ok, `RT-A → ${b.ip}`, `RT-A → ${b.ip} cavab vermir: hər iki portda «no shutdown» yazılıbmı?`, {from: "rta", to: b.ip}),
            ]);
        },
        dhcp: lab => verdict(OLD.flatMap(v => dhcpItems(lab, v))),
        reach(lab) {
            const far = lab.port({dev: "pch", port: "eth0"})?.l3?.ip;
            return verdict([...OLD.map(v => pingItem(lab, NEEDS[v].pc, SRV_IP, `SRV-KOLLEC ${SRV_IP}`)),
                far ? pingItem(lab, "pct", far, `PC-MUHASIB ${far}`) : item(false, "PC-TELEBE → PC-MUHASIB", "PC-MUHASIB-in ünvanı yoxdur.")]);
        },
        grow: lab => verdict([...planItems(lab, 50), ...OLD.flatMap(v => planItems(lab, v)), ...dhcpItems(lab, 50), pingItem(lab, "pcl", SRV_IP, `SRV-KOLLEC ${SRV_IP}`)]),
    },
    tasks: [
        {id: "bina-a", text: "A binası: tələbələrə (VLAN 10, 200 cihaz) və müəllimlərə (VLAN 20, 100 cihaz) uyğun ölçülü şəbəkə ayırıb RT-A-da şlüzləri yazın", check: {type: "fn", id: "planA"}, hints: [
            "Bölgü ən böyük şəbəkədən başlayır: kiçiklər sonra qalan boşluqlara rahat sığır. /n maskası 2^(32−n) ünvan verir, ikisi (şəbəkə və yayım) cihaza verilmir.",
            "200 cihaz + şlüz = 201 → ən yaxın qüvvət 256. 100 + 1 = 101 → 128. Köməkçinin RT-A-da yazdığı /25 neçə cihaz tutur? «show running-config» ilə baxın.",
            "RT-A: int gi0/0.10 → ip address 172.20.8.1 255.255.255.0 → exit → int gi0/0.20 → encapsulation dot1q 20 → ip address 172.20.9.1 255.255.255.128",
        ]},
        {id: "bina-b", text: "B binası: mühasibatlığa (VLAN 30, 28 cihaz) və kameralara (VLAN 40, 12 cihaz) şəbəkə ayırıb RT-B-də şlüzləri yazın", check: {type: "fn", id: "planB"}, hints: [
            "28 + şlüz = 29, üstəgəl şəbəkə və yayım ünvanı. 32-lik blok bəs edir, 16-lıq yox. Şəbəkənin başlanğıcı öz ölçüsünə bölünməlidir.",
            "İkinci yarım (172.20.9.0–255) belə görünür: müəllimlər 0–127, serverlər 224–239. Boş qalan 128–223 aralığına 32-lik və 16-lıq blok yerləşdirin.",
            "RT-B: int gi0/0.30 → encapsulation dot1q 30 → ip address 172.20.9.129 255.255.255.224; int gi0/0.40 → encapsulation dot1q 40 → ip address 172.20.9.161 255.255.255.240",
        ]},
        {id: "xett", text: "İki bina arasındakı xəttə (Gi0/1 ↔ Gi0/1) ən kiçik uyğun şəbəkəni verin", check: {type: "fn", id: "wan"}, hints: [
            "Xətdə cəmi iki cihaz var: iki marşrutlaşdırıcı. Neçə ünvanlıq blok bəs edir?",
            "/30 — dörd ünvan, ikisi cihaz üçün. Boş yerdən dördə bölünən başlanğıc seçin və istifadə olunmuş aralıqlara dəyməyin.",
            "RT-A: int gi0/1 → ip address 172.20.9.177 255.255.255.252 → no shutdown. RT-B: int gi0/1 → ip address 172.20.9.178 255.255.255.252 → no shutdown",
        ]},
        {id: "dhcp", text: "Dörd şəbəkənin hər birinə DHCP hovuzu yazın və kompüterlərdə ünvanı yeniləyin", check: {type: "fn", id: "dhcp"}, hints: [
            "Hovuz şlüzün olduğu marşrutlaşdırıcıda yazılır. «network» sətrində planınızdakı şəbəkə və maska, «default-router»-də şlüz olmalıdır.",
            "Şlüzün ünvanını paylamadan çıxarın: «ip dhcp excluded-address». Hovuzdan sonra kompüterin «Əmr sətri»ndə: ipconfig /renew.",
            "RT-A: ip dhcp excluded-address 172.20.8.1 → ip dhcp pool TELEBE → network 172.20.8.0 255.255.255.0 → default-router 172.20.8.1. Qalan üç hovuz eyni qayda ilə.",
        ]},
        {id: "marsrut", text: "Marşrutları yazın: dörd şəbəkənin hamısı serverə, tələbələr isə mühasibatlıq kompüterinə ping atsın", check: {type: "fn", id: "reach"}, hints: [
            "Hər marşrutlaşdırıcı yalnız öz qoşulu şəbəkələrini tanıyır. Paket getsə də, cavabın qayıtması üçün qarşı tərəf də yolu bilməlidir.",
            "RT-B üçün bir standart marşrut kifayətdir. RT-A isə B binasının şəbəkələrini tanımalıdır: onlar yanaşıdırsa, bir ümumi (summary) marşrut yazmaq olar.",
            "RT-B: ip route 0.0.0.0 0.0.0.0 172.20.9.177. RT-A: ip route 172.20.9.128 255.255.255.192 172.20.9.178",
        ]},
        {id: "yeni", text: "Yeni kabinet: B binasında VLAN 50 üçün 10 cihazlıq şəbəkə əlavə edin (şlüz, hovuz, marşrut), köhnə şəbəkələri dəyişmədən", check: {type: "fn", id: "grow"}, hints: [
            "Boş aralıqları yazın: 512 ünvandan nə tutulub, nə qalıb? 10 cihaz + şlüz üçün 16-lıq blok lazımdır, başlanğıcı 16-ya bölünməlidir.",
            "Şlüz və hovuzdan sonra da serverə çatmırsa: RT-A bu yeni aralığı tanıyırmı? Ümumi marşrut onu əhatə edirmi?",
            "RT-B: int gi0/0.50 → encapsulation dot1q 50 → ip address 172.20.9.193 255.255.255.240, sonra hovuz. RT-A: ip route 172.20.9.192 255.255.255.240 172.20.9.178. PC-KABINET: ipconfig /renew",
        ]},
    ],
    solution: {
        summary: "Böyükdən kiçiyə bölün: /24, /25, /27, /28, /30. Bu, mümkün planlardan biridir — şərti ödəyən başqa bölgü də qəbul olunur.",
        steps: [
            {text: "RT-A: tələbələr 172.20.8.0/24 (köməkçinin /25-i 126 cihaz tuturdu), müəllimlər 172.20.9.0/25.", dev: "rta", cli: FIX.a},
            {text: "RT-B: mühasibatlıq 172.20.9.128/27, kameralar 172.20.9.160/28.", dev: "rtb", cli: FIX.b},
            {text: "Binalararası xətt: 172.20.9.176/30 — RT-A tərəfi.", dev: "rta", cli: FIX.wanA},
            {text: "Xəttin RT-B tərəfi.", dev: "rtb", cli: FIX.wanB},
            {text: "RT-A-da iki DHCP hovuzu.", dev: "rta", cli: FIX.poolA},
            {text: "RT-B-də iki DHCP hovuzu.", dev: "rtb", cli: FIX.poolB, note: "Sonra dörd kompüterin hər birində: ipconfig /renew."},
            {text: "RT-A: B binasının 128–191 aralığına bir ümumi marşrut (/26).", dev: "rta", cli: FIX.routeA},
            {text: "RT-B: standart marşrut A binasına.", dev: "rtb", cli: FIX.routeB},
            {text: "Yeni kabinet: 172.20.9.192/28 — şlüz və hovuz.", dev: "rtb", cli: FIX.newB},
            {text: "RT-A yeni aralığı da tanımalıdır: o, /26 ümumi marşrutuna düşmür.", dev: "rta", cli: FIX.newA, note: "PC-KABINET-də: ipconfig /renew."},
        ],
        why: "Hamıya eyni maska verilsəydi, 200 cihaza görə hər şəbəkə /24 olardı və 512 ünvanlıq blok cəmi ikisinə çatardı. VLSM hər şəbəkəyə ehtiyacı qədər verir: altı şəbəkə və xətt 468 ünvana sığır. Böyükdən başlamaq vacibdir, çünki hər blok öz ölçüsünə bölünən ünvandan başlayır. Yanaşı yerləşən kiçik şəbəkələr isə marşrut cədvəlində bir sətirlə göstərilir.",
    },
    solve(lab) {
        const renew = ids => ids.forEach(id => lab.run(id, ["ipconfig /renew"]));
        lab.run("rta", FIX.a);
        lab.run("rtb", FIX.b);
        lab.run("rta", FIX.wanA);
        lab.run("rtb", FIX.wanB);
        lab.run("rta", FIX.poolA);
        lab.run("rtb", FIX.poolB);
        renew(OLD.map(v => NEEDS[v].pc));
        lab.run("rta", FIX.routeA);
        lab.run("rtb", FIX.routeB);
        lab.run("rtb", FIX.newB);
        lab.run("rta", FIX.newA);
        renew(["pcl"]);
    },
    learn: [
        "Prefiks və ölçü: /24 = 256, /25 = 128, /26 = 64, /27 = 32, /28 = 16, /29 = 8, /30 = 4 ünvan. Cihazlara iki az qalır: ilk ünvan şəbəkənin, sonuncu yayımındır.",
        "VLSM — bir bloku müxtəlif ölçülü hissələrə bölmək. Sıra: ən böyük ehtiyacdan ən kiçiyə.",
        "Sərhəd qaydası: 32-lik blok yalnız 0, 32, 64, 96 … ünvanından başlaya bilər. 172.20.9.140/27 — şəbəkənin başlanğıcı deyil, 172.20.9.128/27 içindəki cihazdır.",
        "Kəsişmə təhlükəlidir: iki şəbəkə eyni aralığı bölüşsə, cavablar yanlış yerə gedir.",
        "Ümumiləşdirmə (summary): yanaşı şəbəkələr bir qısa prefikslə göstərilir. Yeni şəbəkə həmin aralıqdan kənardadırsa, ayrıca marşrut lazımdır.",
        "Planı yazılı saxlayın: kimə hansı aralıq verilib və nə boşdur.",
    ],
    cheats: [
        {cmd: "255.255.255.0 / .128 / .192", text: "/24 · /25 · /26"},
        {cmd: "255.255.255.224 / .240 / .252", text: "/27 · /28 · /30"},
        {cmd: "interface gi0/0.20 · encapsulation dot1q 20", text: "VLAN 20 üçün subinterfeys"},
        {cmd: "ip address <ünvan> <maska>", text: "Şlüzün ünvanı"},
        {cmd: "ip dhcp pool AD · network · default-router", text: "DHCP hovuzu"},
        {cmd: "ip dhcp excluded-address <ünvan>", text: "Ünvanı paylamadan çıxarmaq"},
        {cmd: "ip route <şəbəkə> <maska> <növbəti>", text: "Statik marşrut"},
        {cmd: "show ip interface brief · show ip route", text: "Ünvanlar · marşrutlar"},
        {cmd: "ipconfig /renew", text: "Kompüterdə ünvanı yeniləmək"},
    ],
};
