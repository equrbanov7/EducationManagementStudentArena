// İT laboratoriyası · «Ehtiyat xətlər: dövrə, STP və qəza sınağı» (səviyyə 3, şəbəkə).
// Baş ofisdə üç kommutator halqa ilə birləşib, amma kimsə STP-ni söndürüb: yayım fırtınası hər şeyi dayandırıb.
// Halqanın bir tərəfi kassa VLAN-ını daşımır — bunu yalnız «kabeli kəssək nə olar?» sınağı üzə çıxarır. Filialın əsas xətti
// tək marşrutla işləyir; tələbə ehtiyat xətti üzən statik marşrutla qoşur və əsl qəza sınağı keçirir.
// Yoxlamalar kabeli müvəqqəti «kəsib» ölçür (dünya dəyişmir): `without()`.
import {unsavedKeys} from "./it_campus_checks.js";

const RING = [["core", "Gi0/21", "swa", "Gi0/21"], ["core", "Gi0/22", "swb", "Gi0/22"], ["swa", "Gi0/23", "swb", "Gi0/23"]];
const MAIN = [["rthq", "Gi0/1"], ["rtfl", "Gi0/1"]], BACK = [["rthq", "Gi0/2"], ["rtfl", "Gi0/2"]];
const SRV = "10.1.20.10", PC_FL = "10.2.0.11";
const DEVICES = ["core", "swa", "swb", "rthq", "rtfl"];

const nameOf = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const linkBetween = (lab, [a, pa], [b, pb]) => Object.values(lab.world.links).find(l => (l.a.dev === a && l.a.port === pa && l.b.dev === b && l.b.port === pb) || (l.b.dev === a && l.b.port === pa && l.a.dev === b && l.a.port === pb)) || null;
const mainLink = lab => linkBetween(lab, MAIN[0], MAIN[1]);
const ringLinks = lab => RING.map(([a, pa, b, pb]) => linkBetween(lab, [a, pa], [b, pb]));

/** Kabel kəsilmiş olsaydı nəticə nə olardı: ölçür və kabeli dərhal yerinə qaytarır (hadisə yayılmır). */
function without(lab, link, fn) {
    if (!link) return fn();
    const was = link.ok;
    link.ok = false;
    lab.engine.invalidate();
    try { return fn(); } finally { link.ok = was; lab.engine.invalidate(); }
}
function pingItem(lab, from, to, text = "") {
    const r = lab.engine.ping(from, to, {count: 1, quiet: true});
    const label = `${nameOf(lab, from)} → ${to}`;
    return {ok: r.ok, text: text || `ping ${label}`, detail: r.ok ? "" : `${text ? `${text} — ` : ""}${r.detail || `${label}: cavab yoxdur`}`, ping: {from, to}};
}
function ringItems(lab) {
    return RING.map(([a, pa, b, pb], i) => {
        const link = ringLinks(lab)[i], up = !!link && lab.engine.linkState(link.id).up;
        return {ok: up, text: `Halqa kabeli ${nameOf(lab, a)} ${pa} ↔ ${nameOf(lab, b)} ${pb} yerindədir`,
            detail: up ? "" : `${nameOf(lab, a)} ${pa} ↔ ${nameOf(lab, b)} ${pb}: ${link ? "port söndürülüb" : "kabel çıxarılıb"}. Fırtına dayanır, amma ehtiyat yol da itir — kabeli və portu yerinə qaytarın.`};
    });
}

const SW_BASE = host => ["enable", "configure terminal", `hostname ${host}`, "vlan 10", "name OFIS", "vlan 20", "name KASSA", "exit",
    "interface range gi0/1 - 10", "switchport mode access", "switchport access vlan 10", "exit",
    "interface range gi0/11 - 18", "switchport mode access", "switchport access vlan 20", "exit"];
const TRUNK = (range, vlans) => [`interface ${range}`, "description HALQA", "switchport mode trunk", `switchport trunk allowed vlan ${vlans}`, "exit"];
const SAVE = ["end", "write memory"];

const FIX = {
    stp: ["enable", "configure terminal", "spanning-tree vlan 1-4094", ...SAVE],
    root: ["enable", "configure terminal", "spanning-tree vlan 1-4094", "spanning-tree vlan 1-4094 priority 4096", ...SAVE],
    trunk: ["enable", "configure terminal", "interface gi0/23", "switchport trunk allowed vlan 10,20", ...SAVE],
    hq: ["enable", "configure terminal", "interface gi0/2", "no shutdown", "exit", "ip route 10.2.0.0 255.255.255.0 10.255.2.2 10", ...SAVE],
    fl: ["enable", "configure terminal", "interface gi0/2", "no shutdown", "exit", "ip route 0.0.0.0 0.0.0.0 10.255.2.1 10", ...SAVE],
};

export default {
    id: "it_redundancy",
    title: "Ehtiyat xətlər: dövrə, STP və qəza sınağı",
    goal: "Yayım fırtınasını ehtiyat kabelləri çıxarmadan dayandırın, halqanı və filialın ehtiyat xəttini qurun, sonra əsas xətti kəsib şəbəkənin işlədiyini sübut edin.",
    level: 3, minutes: 40, track: "network", mode: "build", startView: "topology",
    brief: [
        "«Naxçıvan Marketlər» şirkətinin baş ofisində üç kommutator halqa ilə birləşdirilib ki, bir kabel qırılanda iş dayanmasın: CORE-NM ↔ SW-A ↔ SW-B ↔ CORE-NM. Bu gün səhər halqanın üçüncü kabelini taxan kimi bütün şəbəkə donub: portların işıqları dayanmadan yanıb-sönür, heç bir ping keçmir.",
        "Növbətçi yazıb: «Kabeli çıxaranda düzəlir». Rəhbərlik isə razı deyil: kabel məhz ehtiyat üçün alınıb və yerində qalmalıdır.",
        "Ünvanlar: ofis VLAN 10 — 10.1.10.0/24, kassa VLAN 20 — 10.1.20.0/24 (SRV-KASSA 10.1.20.10), filial — 10.2.0.0/24. Kompüterlərdə hər şey yazılıb.",
        "Filialın iki xətti var: əsas (hər iki marşrutlaşdırıcıda Gi0/1, 10.255.1.0/30) və ehtiyat radio xətti (Gi0/2, 10.255.2.0/30). Baş ofis tərəfi .1, filial tərəfi .2-dir. Ehtiyat xəttin ünvanları yazılıb, amma portları söndürülüdür və heç bir marşrut onu tanımır.",
        "İşin sonunda «yəqin işləyər» qəbul olunmur: əsas xətti özünüz kəsəcək, ölçəcək və geri qaytaracaqsınız.",
    ],
    inventory: [{model: "sw-24g", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Baş ofis rəfi", units: 24});
        lab.add("sw-24g", {id: "swb", name: "SW-B", on: true, pos: {x: 170, y: 90}});
        lab.add("sw-24g", {id: "swa", name: "SW-A", on: true, pos: {x: -170, y: 90}});
        lab.add("sw-l3-24x", {id: "core", name: "CORE-NM", on: true, pos: {x: 0, y: -60}});
        lab.add("rt-4g", {id: "rthq", name: "RT-BAS", on: true, pos: {x: 0, y: -210}});
        lab.add("rt-4g", {id: "rtfl", name: "RT-FILIAL", on: true, pos: {x: 400, y: -210}});
        lab.add("sw-8", {id: "swfl", name: "SW-FILIAL", on: true, pos: {x: 400, y: -60}});
        lab.add("srv-1u", {id: "srv", name: "SRV-KASSA", pos: {x: -170, y: -100}});
        lab.add("pc", {id: "pca", name: "PC-OFIS", on: true, pos: {x: -170, y: 230}});
        lab.add("pc", {id: "pcb", name: "PC-KASSA", on: true, pos: {x: 170, y: 230}});
        lab.add("pc", {id: "pcfl", name: "PC-FILIAL", on: true, pos: {x: 400, y: 90}});
        [["core", 20], ["swa", 18], ["swb", 16], ["rthq", 22], ["srv", 4]].forEach(([id, u]) => lab.physical.mount(id, "rack1", u));
        lab.connect("rthq:Gi0/0", "core:Gi0/24", "cat6");
        lab.connect("rthq:Gi0/1", "rtfl:Gi0/1", "cat6", {label: "Əsas xətt"});
        lab.connect("rthq:Gi0/2", "rtfl:Gi0/2", "cat6", {label: "Ehtiyat xətt"});
        lab.connect("rtfl:Gi0/0", "swfl:Gi0/8", "cat6");
        lab.connect("pcfl:eth0", "swfl:Gi0/1", "cat6");
        lab.connect("srv:eno1", "core:Gi0/11", "cat6");
        lab.connect("pca:eth0", "swa:Gi0/1", "cat6");
        lab.connect("pcb:eth0", "swb:Gi0/11", "cat6");
        lab.run("core", [...SW_BASE("CORE-NM"), "ip routing", ...TRUNK("range gi0/21 - 22", "10,20"),
            "interface vlan 10", "ip address 10.1.10.1 255.255.255.0", "no shutdown", "exit", "interface vlan 20", "ip address 10.1.20.1 255.255.255.0", "no shutdown", "exit",
            "interface gi0/24", "no switchport", "ip address 10.1.99.2 255.255.255.252", "no shutdown", "exit", "ip route 0.0.0.0 0.0.0.0 10.1.99.1", "no spanning-tree vlan 1-4094", ...SAVE]);
        lab.run("swa", [...SW_BASE("SW-A"), ...TRUNK("gi0/21", "10,20"), ...TRUNK("gi0/23", "10"), "no spanning-tree vlan 1-4094", ...SAVE]);
        lab.run("swb", [...SW_BASE("SW-B"), ...TRUNK("gi0/22", "10,20"), ...TRUNK("gi0/23", "10"), "no spanning-tree vlan 1-4094", ...SAVE]);
        lab.run("rthq", ["enable", "configure terminal", "hostname RT-BAS", "interface gi0/0", "ip address 10.1.99.1 255.255.255.252", "no shutdown", "exit",
            "interface gi0/1", "description ESAS-XETT", "ip address 10.255.1.1 255.255.255.252", "no shutdown", "exit", "interface gi0/2", "description EHTIYAT-RADIO", "ip address 10.255.2.1 255.255.255.252", "shutdown", "exit",
            "ip route 10.1.0.0 255.255.0.0 10.1.99.2", "ip route 10.2.0.0 255.255.255.0 10.255.1.2", ...SAVE]);
        lab.run("rtfl", ["enable", "configure terminal", "hostname RT-FILIAL", "interface gi0/0", "ip address 10.2.0.1 255.255.255.0", "no shutdown", "exit",
            "interface gi0/1", "description ESAS-XETT", "ip address 10.255.1.2 255.255.255.252", "no shutdown", "exit", "interface gi0/2", "description EHTIYAT-RADIO", "ip address 10.255.2.2 255.255.255.252", "shutdown", "exit",
            "ip route 0.0.0.0 0.0.0.0 10.255.1.1", ...SAVE]);
        lab.pc.setStatic("pca", {ip: "10.1.10.11", mask: 24, gateway: "10.1.10.1"});
        lab.pc.setStatic("pcb", {ip: "10.1.20.11", mask: 24, gateway: "10.1.20.1"});
        lab.pc.setStatic("pcfl", {ip: PC_FL, mask: 24, gateway: "10.2.0.1"});
        lab.server.provision("srv", {os: "linux", hostname: "srv-kassa", ip: `${SRV}/24`, gateway: "10.1.20.1", packages: ["nginx"]});
        RING.forEach(([a, pa, b, pb]) => lab.connect({dev: a, port: pa}, {dev: b, port: pb}, "cat6", {label: "Halqa"}));
        lab.log("08:41 — halqanın üçüncü kabeli taxıldı və ofis şəbəkəsi dayandı.", {level: "warn"});
    },
    fns: {
        storm(lab) {
            const loops = lab.engine.loops();
            return verdict([
                ...["core", "swa", "swb"].map(id => ({ok: lab.engine.stp(id)?.enabled === true, text: `${nameOf(lab, id)}: STP açıqdır`, detail: `${nameOf(lab, id)}: STP söndürülüb — dövrəni görmür və kadrları sonsuz təkrarlayır.`})),
                {ok: !loops.length, text: "Yayım fırtınası yoxdur", detail: "Kadrlar hələ halqada fırlanır: bütün portlar doludur."},
                ...ringItems(lab), pingItem(lab, "pca", SRV), pingItem(lab, "pcb", SRV),
            ]);
        },
        root(lab) {
            return verdict(["core", "swa", "swb"].map(id => {
                const st = lab.engine.stp(id), ok = !!st?.enabled && st.root === "core";
                return {ok, text: `${nameOf(lab, id)}: kök körpü CORE-NM-dir`, detail: !st?.enabled ? `${nameOf(lab, id)}: STP söndürülüb.` : `${nameOf(lab, id)} kök kimi ${nameOf(lab, st.root)}-ni görür. Prioriteti ən kiçik olan kommutator kök seçilir.`};
            }).concat({ok: Number(lab.dev("core").cfg.stpPriority ?? 32768) < 32768, text: "CORE-NM-in prioriteti qəsdən kiçildilib", detail: "CORE-NM-in prioriteti hələ standartdır (32768): kök təsadüfən, MAC ünvanına görə seçilir."}));
        },
        ring(lab) {
            const base = lab.engine.loops().length ? [{ok: false, text: "Yayım fırtınası yoxdur", detail: "Əvvəlcə yayım fırtınasını dayandırın."}] : [];
            return verdict([...base, ...ringItems(lab), ...RING.flatMap(([a, , b], i) => without(lab, ringLinks(lab)[i], () => {
                const cut = `${nameOf(lab, a)} ↔ ${nameOf(lab, b)} kəsilsə`;
                return [pingItem(lab, "pca", SRV, `${cut}, PC-OFIS serverə çatır`), pingItem(lab, "pcb", SRV, `${cut}, PC-KASSA serverə çatır`)];
            }))]);
        },
        backup(lab) {
            const via = (dev, to, hop) => { const r = lab.checks.run({type: "route", dev, to, via: hop}); return {ok: r.ok, text: `${nameOf(lab, dev)}: adi halda ${to} → ${hop} (əsas xətt)`, detail: r.detail}; };
            const main = mainLink(lab);
            return verdict([
                {ok: !!main && lab.engine.linkState(main.id).up, text: "Əsas xətt işləyir", detail: "Əsas xətt (Gi0/1 ↔ Gi0/1) qoşulu deyil — onu qaytarın."},
                ...BACK.map(([dev, port]) => { const st = lab.engine.portState(dev, port); return {ok: st.up, text: `${nameOf(lab, dev)} ${port}: ehtiyat port qalxıb`, detail: `${nameOf(lab, dev)} ${port} qalxmayıb — ${st.detail || "port söndürülüb"}`}; }),
                via("rthq", PC_FL, "10.255.1.2"), via("rtfl", SRV, "10.255.1.1"),
                ...without(lab, main, () => [pingItem(lab, "pcfl", SRV, "Əsas xətt kəsilsə, filial serverə çatır"), pingItem(lab, "srv", PC_FL, "Əsas xətt kəsilsə, server filiala çatır")]),
            ]);
        },
        drill(lab) {
            const main = mainLink(lab), up = !!main && lab.engine.linkState(main.id).up;
            const ping = pingItem(lab, "pcfl", SRV);
            if (!up && ping.ok) lab.flags = Object.assign(lab.flags || {}, {drillOk: true});        // əsas xətt həqiqətən kəsik ikən ölçülüb
            const done = !!lab.flags?.drillOk;
            return verdict([
                {ok: done, text: "Əsas xətt kəsik ikən filial serverə çatıb", detail: up ? "Sınaq hələ keçirilməyib: əsas xəttin kabelini çıxarın və ya Gi0/1 portunu «shutdown» edin." : `Əsas xətt kəsikdir, amma filial serverə çatmır — ${ping.detail}`, ping: ping.ping},
                {ok: up, text: "Sınaqdan sonra əsas xətt qaytarılıb", detail: "Sınaq alındı. İndi əsas xətti yerinə qaytarın: RT-BAS Gi0/1 ↔ RT-FILIAL Gi0/1."},
                ping,
            ]);
        },
        saved(lab) {
            const base = DEVICES.map(id => {
                const d = lab.dev(id), diff = unsavedKeys(d);
                return {ok: !diff.length, text: `${d.name}: konfiqurasiya yadda saxlanılıb`, detail: `${d.name}: dəyişikliklər yalnız yaddaşdadır (${diff.slice(0, 3).join(", ")}) — elektrik kəsilsə, köhnə vəziyyət qayıdacaq. «write memory» yazın.`};
            });
            const live = [{ok: ["core", "swa", "swb"].every(id => lab.dev(id).cfg.stp !== false), text: "Saxlanan konfiqurasiyada STP açıqdır", detail: "STP hələ söndürülü olan kommutator var."},
                {ok: !!lab.flags?.drillOk, text: "Qəza sınağı keçirilib — son vəziyyət saxlanılır", detail: "Əvvəlcə qəza sınağını keçirin: yadda saxlanan konfiqurasiya sınaqdan çıxmış olmalıdır."}];
            return verdict([...live, ...base]);
        },
    },
    tasks: [
        {id: "dovre", text: "Yayım fırtınasını dayandırın: üç halqa kabeli yerində qalsın, PC-OFIS və PC-KASSA serverə (10.1.20.10) çatsın", check: {type: "fn", id: "storm"}, hints: [
            "Kommutator naməlum və yayım kadrlarını bütün portlara göndərir. Halqada belə kadr heç vaxt ölmür — Ethernet başlığında TTL yoxdur. Dövrəni görüb bir portu bloklayan protokol hansıdır?",
            "Hər kommutatorun CLI-sində «show spanning-tree» yazın. «No spanning tree instance exists» — STP söndürülüb. Üç kommutatorun üçündə də baxın.",
            "CORE-NM, SW-A və SW-B: enable → configure terminal → spanning-tree vlan 1-4094 → end → write memory. Kabelə toxunmayın.",
        ]},
        {id: "kok", text: "CORE-NM kommutatorunu qəsdən kök körpü (root bridge) edin", check: {type: "fn", id: "root"}, hints: [
            "Trafik ağacın kökü üzərindən axır. Kök təsadüfən seçilsə, bütün ofis zəif bir giriş kommutatorundan keçə bilər.",
            "Kök — «bridge ID»-si ən kiçik olan kommutatordur: əvvəl prioritet (standart 32768), bərabərdirsə MAC ünvanı müqayisə olunur. «show spanning-tree» kökü göstərir.",
            "CORE-NM: configure terminal → spanning-tree vlan 1-4094 priority 4096 → end. Sonra SW-A-da «show spanning-tree» ilə yoxlayın.",
        ]},
        {id: "halqa", text: "Halqanın istənilən bir kabeli kəsiləndə ofis də, kassa da serverə çatsın", check: {type: "fn", id: "ring"}, hints: [
            "Kabelin olması ehtiyat demək deyil: o, lazım olan bütün VLAN-ları daşımalıdır. «Niyə alınmır?» hansı kabel kəsiləndə kimin itdiyini göstərir.",
            "CORE-NM ↔ SW-B kəsiləndə kassanın yolu SW-A üzərindən keçir. SW-A və SW-B-də «show interfaces trunk» yazın: Gi0/23 hansı VLAN-lara icazə verir?",
            "SW-A və SW-B-də: interface gi0/23 → switchport trunk allowed vlan 10,20 → end → write memory.",
        ]},
        {id: "ehtiyat", text: "Filialın ehtiyat xəttini qurun: adi halda trafik əsas xətlə getsin, əsas xətt düşəndə özü ehtiyata keçsin", check: {type: "fn", id: "backup"}, hints: [
            "Eyni şəbəkəyə iki statik marşrut yazmaq olar. Məsafəsi (administrative distance) kiçik olan işləyir, böyük olan isə yalnız birincisi itəndə cədvələ düşür — buna «üzən» marşrut deyilir.",
            "Hər iki marşrutlaşdırıcıda Gi0/2 portunu açın və ehtiyat marşrutu sonuna məsafə (məsələn, 10) yazmaqla əlavə edin. Yalnız bir tərəfdə yazsanız, paket gedəcək, cavab qayıtmayacaq.",
            "RT-BAS: int gi0/2 → no shutdown → exit → ip route 10.2.0.0 255.255.255.0 10.255.2.2 10. RT-FILIAL: int gi0/2 → no shutdown → exit → ip route 0.0.0.0 0.0.0.0 10.255.2.1 10.",
        ]},
        {id: "sinaq", text: "Qəza sınağı keçirin: əsas xətti kəsin, PC-FILIAL-dan serverə ping atın, sonra əsas xətti qaytarın", check: {type: "fn", id: "drill"}, hints: [
            "Sınanmamış ehtiyat — ümiddir, ehtiyat deyil. Əsl sınaqda xətt həqiqətən kəsilir və nəticə istifadəçinin yerindən ölçülür.",
            "Topologiyada RT-BAS ↔ RT-FILIAL «Əsas xətt» kabelini çıxarın (sağ klik) və ya RT-BAS Gi0/1-də «shutdown» yazın. PC-FILIAL: ping 10.1.20.10 və tracert 10.1.20.10 — yolun dəyişdiyini görəcəksiniz.",
            "RT-BAS: int gi0/1 → shutdown. PC-FILIAL: ping 10.1.20.10 cavab verir. Sonra RT-BAS: int gi0/1 → no shutdown (və ya Cat6 ilə Gi0/1 ↔ Gi0/1 qaytarın).",
        ]},
        {id: "saxla", text: "Beş şəbəkə cihazının hamısında dəyişiklikləri yadda saxlayın ki, elektrik kəsiləndə fırtına qayıtmasın", check: {type: "fn", id: "saved"}, hints: [
            "running-config yaddaşdadır, startup-config isə daimi yaddaşda. Cihaz yenidən yüklənəndə yalnız ikincisi oxunur.",
            "Dəyişdiyiniz hər cihazda «show startup-config» ilə «show running-config»i müqayisə edin.",
            "CORE-NM, SW-A, SW-B, RT-BAS və RT-FILIAL: enable → write memory.",
        ]},
    ],
    solution: {
        summary: "Əvvəl fırtına (STP), sonra kökün yeri, sonra halqanın həqiqətən ehtiyat olub-olmadığı, ən sonda filialın üzən marşrutu və əsl sınaq.",
        steps: [
            {text: "SW-A və SW-B-də STP-ni açın (CORE-NM növbəti addımda). Halqanın bir portu bloklanacaq — bu, nasazlıq yox, ehtiyatdır.", dev: "swa", cli: FIX.stp, note: "Eyni əmrlər SW-B-də də yazılır."},
            {text: "CORE-NM: STP açılır və prioritet 4096 olur — kök odur.", dev: "core", cli: FIX.root},
            {text: "SW-A və SW-B: halqanın üçüncü kabeli (Gi0/23) kassa VLAN-ını da daşısın.", dev: "swb", cli: FIX.trunk, note: "Trunk-ın hər iki ucu eyni olmalıdır: SW-A-da da yazın."},
            {text: "RT-BAS: ehtiyat port və məsafəsi 10 olan üzən marşrut.", dev: "rthq", cli: FIX.hq},
            {text: "RT-FILIAL: eyni iş qarşı tərəfdə.", dev: "rtfl", cli: FIX.fl},
            {text: "Sınaq: RT-BAS-da Gi0/1-i söndürün, PC-FILIAL-dan ölçün, sonra portu qaytarın.", dev: "pcfl", cli: [`ping ${SRV}`, `tracert ${SRV}`]},
        ],
        why: "Ehtiyat kabel 2-ci qatda təhlükəlidir: Ethernet kadrının TTL-i yoxdur, dövrədə əbədi çoxalır. STP kök seçir, ağac qurur və artıq portu bloklayır; kabel qırılanda isə onu açır. 3-cü qatda eyni işi üzən statik marşrut görür: məsafəsi böyük olan marşrut yalnız əsas yol itəndə cədvələ düşür. Hər iki halda ehtiyat yalnız sınaqdan keçəndən sonra ehtiyat sayılır — burada olduğu kimi, bir unudulmuş VLAN bütün kassanı dayandıra bilər.",
    },
    solve(lab) {
        lab.run("swa", FIX.stp);
        lab.run("swb", FIX.stp);
        lab.run("core", FIX.root);
        lab.run("swa", FIX.trunk);
        lab.run("swb", FIX.trunk);
        lab.run("rthq", FIX.hq);
        lab.run("rtfl", FIX.fl);
        lab.run("rthq", ["enable", "configure terminal", "interface gi0/1", "shutdown", "end"]);
        lab.checks.run({type: "fn", id: "drill"});                            // xətt kəsik ikən ölçmə
        lab.run("rthq", ["configure terminal", "interface gi0/1", "no shutdown", ...SAVE]);
    },
    learn: [
        "Yayım fırtınası — 2-ci qat dövrəsində kadrların sonsuz çoxalması. Əlaməti: bütün portların işığı eyni vaxtda sürətlə yanıb-sönür, heç nə cavab vermir.",
        "STP (Spanning Tree) — kommutatorlar kök seçir, hər biri kökə ən qısa yolu saxlayır, artıq portları bloklayır (BLK). Kabel qırılanda bloklanmış port açılır.",
        "Bridge ID = prioritet + MAC. Prioritet kiçikdirsə, kök odur. Kökü həmişə qəsdən seçin.",
        "Trunk-da «allowed vlan» siyahısı: ehtiyat yol bütün lazımi VLAN-ları daşımırsa, onların bəzisi üçün ehtiyat yoxdur.",
        "Üzən statik marşrut — administrative distance əsas marşrutdan böyükdür; yalnız əsas marşrut itəndə işə düşür. Hər iki tərəfdə yazılmalıdır.",
        "Qəza sınağı: planlı vaxtda xətti həqiqətən kəsin, istifadəçinin yerindən ölçün, qaytarın və nəticəni yazın.",
    ],
    cheats: [
        {cmd: "show spanning-tree", text: "Kök körpü, portların rolu və vəziyyəti (FWD / BLK)"},
        {cmd: "spanning-tree vlan 1-4094", text: "STP-ni açmaq"},
        {cmd: "spanning-tree vlan 1-4094 priority 4096", text: "Kommutatoru kök etmək"},
        {cmd: "show interfaces trunk", text: "Trunk portları və icazəli VLAN-lar"},
        {cmd: "switchport trunk allowed vlan 10,20", text: "Trunk-ın daşıdığı VLAN-lar"},
        {cmd: "ip route <şəbəkə> <maska> <növbəti> 10", text: "Məsafəsi 10 olan üzən (ehtiyat) marşrut"},
        {cmd: "show ip route", text: "Hazırda işləyən marşrutlar"},
        {cmd: "tracert 10.1.20.10", text: "Paketin keçdiyi yol (kompüterdə)"},
    ],
};
