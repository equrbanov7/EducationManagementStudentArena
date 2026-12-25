// İT laboratoriyası · «İlk ofis şəbəkəsi» (səviyyə 1, şəbəkə).
// Boş rəf + qidalı PDU verilir; kommutator, üç kompüter və printer anbardadır. Tələbə kommutatoru rəfə quraşdırır,
// qidaya qoşur, cihazları kabelləyir, bir alt şəbəkədən statik ünvanlar verir və ping ilə yoxlayır.
// Cihazlar anbardan götürüldüyü üçün id-lər əvvəlcədən məlum deyil — yoxlamalar `fns` ilə dünyanı gəzir.
const NET = "192.168.10.", MASK = 24;
const all = lab => Object.values(lab.world.devices);
const switches = lab => all(lab).filter(d => d.kind === "switch");
const pcs = lab => all(lab).filter(d => d.kind === "pc");
const printers = lab => all(lab).filter(d => d.kind === "printer");
const hosts = lab => [...pcs(lab), ...printers(lab)];
const theSwitch = lab => switches(lab).find(d => d.place?.rack) || switches(lab)[0] || null;
const ipOf = dev => dev.ports.find(p => p.id === "eth0")?.l3 || null;
const inNet = l3 => !!l3 && typeof l3.ip === "string" && l3.ip.startsWith(NET) && Number(l3.mask) === MASK && /^\d+$/.test(l3.ip.slice(NET.length)) && Number(l3.ip.slice(NET.length)) >= 1 && Number(l3.ip.slice(NET.length)) <= 254;

function linkedToSwitch(lab, dev) {
    const peer = lab.peer({dev: dev.id, port: "eth0"});
    if (!peer || peer.dev.kind !== "switch") return {ok: false, detail: `${dev.name}: eth0 portu kommutatora taxılmayıb.`};
    const st = lab.engine.portState(dev.id, "eth0");
    return st.up ? {ok: true} : {ok: false, detail: `${dev.name}: kabel taxılıb, amma link qalxmayıb — ${st.detail || "hər iki cihazın yandırıldığını və kabelin növünü yoxlayın"}.`};
}

function pingAll(lab, sources, targets) {
    for (const a of sources) {
        for (const b of targets) {
            if (a.id === b.id) continue;
            const res = lab.engine.ping(a.id, b.id, {count: 1, quiet: true});
            if (!res.ok) return {ok: false, detail: `${a.name} → ${b.name}: ${res.detail || "cavab yoxdur"}`, ping: {from: a.id, to: b.id}};
        }
    }
    return {ok: true};
}

export default {
    id: "it_lan",
    title: "İlk ofis şəbəkəsi",
    goal: "Kommutatoru rəfə quraşdırıb qidaya qoşun, üç kompüteri və printeri kabellə birləşdirin, bir alt şəbəkədən statik IP verin və ping ilə yoxlayın.",
    level: 1, minutes: 20, track: "network", mode: "build", startView: "room",
    brief: [
        "«Xəzər Logistika» yeni ofisə köçüb. Otaqda bir şəbəkə rəfi və ona bərkidilmiş qida paylayıcısı (PDU) var; qutularda bir kommutator, üç kompüter və bir şəbəkə printeri gözləyir.",
        "İlk iş gününüzdür: mühasiblər sabah səhər sənədləri çap etməlidir. İnternet hələ çəkilməyib — sizə yalnız ofis daxilində işləyən kiçik bir şəbəkə (LAN) lazımdır.",
        "Rəhbərin verdiyi ünvan planı: şəbəkə 192.168.10.0/24. Kompüterlər .11, .12, .13, printer .20 ünvanını alsın.",
    ],
    inventory: [{model: "sw-24g", count: 1}, {model: "pc", count: 3}, {model: "printer", count: 1}],
    build(lab) {
        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("pdu-8", {id: "pdu1", name: "PDU-A"});
        lab.physical.mount("pdu1", "rack1", 1);
        lab.physical.setFeed("pdu1", "A");
        lab.physical.strict(true);                 // rəf avadanlığı mütləq PDU-ya taxılmalıdır
        lab.log("Otaq hazırdır: Rəf A boşdur, PDU-A şəhər xəttindən (A) qidalanır.");
    },
    fns: {
        mounted(lab) {
            const sw = switches(lab);
            if (!sw.length) return {ok: false, detail: "Kommutator hələ anbardan götürülməyib: soldakı anbardan «SW-24G»-ni «Server otağı»ndakı rəfə sürükləyin."};
            return sw.some(d => d.place?.rack) ? {ok: true} : {ok: false, detail: `${sw[0].name} iş sahəsindədir, amma rəfə bərkidilməyib — «Server otağı» görünüşündə onu boş vahidə (U) sürükləyin.`};
        },
        powered(lab) {
            const sw = theSwitch(lab);
            if (!sw) return {ok: false, detail: "Əvvəl kommutatoru rəfə quraşdırın."};
            return lab.checks.run({type: "powered", dev: sw.id});
        },
        cabled(lab) {
            const need = [...pcs(lab).slice(0, 3), ...printers(lab).slice(0, 1)];
            const items = [];
            if (pcs(lab).length < 3) items.push({ok: false, text: `Üç kompüter lazımdır (indi: ${pcs(lab).length})`, detail: "Anbardan «Kompüter» götürün."});
            if (!printers(lab).length) items.push({ok: false, text: "Şəbəkə printeri lazımdır", detail: "Anbardan «Şəbəkə printeri» götürün."});
            for (const dev of need) { const r = linkedToSwitch(lab, dev); items.push({ok: r.ok, text: `${dev.name} ↔ kommutator: link`, detail: r.detail || ""}); }
            const bad = items.find(i => !i.ok);
            return {ok: !bad, detail: bad ? bad.detail || bad.text : "", items};
        },
        addressed(lab) {
            const need = hosts(lab), items = [], seen = new Map();
            if (need.length < 4) return {ok: false, detail: "Əvvəl üç kompüteri və printeri iş sahəsinə əlavə edin."};
            for (const dev of need) {
                const l3 = ipOf(dev);
                let detail = "";
                if (!l3?.ip) detail = `${dev.name}: IP ünvanı verilməyib.`;
                else if (l3.dhcp) detail = `${dev.name}: DHCP açıqdır — bu şəbəkədə DHCP serveri yoxdur, ünvanı statik yazın.`;
                else if (!inNet(l3)) detail = `${dev.name}: ${l3.ip}/${l3.mask} — 192.168.10.0/24 şəbəkəsinə aid deyil.`;
                else if (seen.has(l3.ip)) detail = `${dev.name} və ${seen.get(l3.ip)} eyni ünvandadır (${l3.ip}) — ünvanlar təkrarlanmamalıdır.`;
                if (l3?.ip) seen.set(l3.ip, dev.name);
                items.push({ok: !detail, text: `${dev.name}: ${l3?.ip ? `${l3.ip}/${l3.mask}` : "ünvan yoxdur"}`, detail});
            }
            const bad = items.find(i => !i.ok);
            return {ok: !bad, detail: bad?.detail || "", items};
        },
        pcsPing(lab) {
            const list = pcs(lab);
            if (list.length < 3) return {ok: false, detail: "Üç kompüter lazımdır."};
            return pingAll(lab, [list[0]], list.slice(1));
        },
        printerPing(lab) {
            const prn = printers(lab)[0], list = pcs(lab);
            if (!prn || list.length < 3) return {ok: false, detail: "Üç kompüter və printer lazımdır."};
            return pingAll(lab, list, [prn]);
        },
    },
    tasks: [
        {id: "mount", text: "Kommutatoru (SW-24G) anbardan götürüb «Rəf A»ya quraşdırın", check: {type: "fn", id: "mounted"}, hints: [
            "Avadanlıq əvvəl rəfə bərkidilir, sonra kabellənir. «Server otağı» görünüşünə baxın.",
            "Soldakı «Avadanlıq anbarı»nda «Şəbəkə» bölməsində SW-24G var. Onu rəfin boş vahidinə (U) sürükləyin; PDU artıq U1-dədir.",
            "SW-24G-ni «Server otağı»nda Rəf A-nın orta hissəsinə (məsələn, U12) sürükləyib buraxın — 1U yer tutur.",
        ]},
        {id: "power", text: "Kommutatoru qida kabeli ilə PDU-ya qoşun və yandırın", check: {type: "fn", id: "powered"}, hints: [
            "Rəf avadanlığı öz-özünə işləmir: qida bloku (PSU) PDU-nun rozetkasına taxılmalıdır, sonra güc düyməsi basılmalıdır.",
            "Anbardan «Qida C13» kabelini seçin. Kommutatorun arxa tərəfindəki psu1 girişini PDU-A-nın out1…out8 çıxışlarından birinə qoşun.",
            "Kabel: Qida C13 → kommutatorun psu1 portu → PDU-A out1. Sonra kommutatora sağ kliklə «Yandır» (və ya «Fiziki» tabdakı güc düyməsi). LED yaşıl olmalıdır.",
        ]},
        {id: "cable", text: "Üç kompüteri və printeri Cat6 kabellə kommutatora qoşun — dörd link də qalxsın", check: {type: "fn", id: "cabled"}, hints: [
            "Hər son cihazın şəbəkə portu (eth0) kommutatorun ayrı bir portuna gedir. Link yalnız hər iki cihaz işləyəndə qalxır.",
            "Anbardan üç «Kompüter» və «Şəbəkə printeri» götürün, hamısını yandırın. «Cat6» kabelini seçib əvvəl cihazın eth0, sonra kommutatorun Gi0/1…Gi0/4 portunu klikləyin.",
            "PC1 eth0 ↔ Gi0/1, PC2 eth0 ↔ Gi0/2, PC3 eth0 ↔ Gi0/3, PRN1 eth0 ↔ Gi0/4. Xəttin hər iki ucundakı nöqtə yaşıl olmalıdır; boz qalırsa cihaz sönülüdür.",
        ]},
        {id: "addr", text: "Dörd cihaza 192.168.10.0/24 şəbəkəsindən təkrarlanmayan statik IP verin (.11, .12, .13 və .20)", check: {type: "fn", id: "addressed"}, hints: [
            "Bir şəbəkədəki cihazların ünvanının ilk üç okteti və maskası eyni, son okteti fərqli olmalıdır.",
            "Cihaza iki klik → «Konfiq» → «IP ayarları» (kompüterdə «İş masası»ndakı şəbəkə ayarları da olar). DHCP söndürülmüş olmalıdır.",
            "PC1: 192.168.10.11/24, PC2: 192.168.10.12/24, PC3: 192.168.10.13/24, printer: 192.168.10.20/24. Şlüz lazım deyil — hamısı bir şəbəkədədir.",
        ]},
        {id: "ping", text: "Kompüterlər bir-birini görsün: PC-dən digər iki PC-yə ping cavab versin", check: {type: "fn", id: "pcsPing"}, hints: [
            "Ping — «orada kimsə var?» sualıdır. Cavab gəlmirsə aşağıdan yuxarı yoxlayın: qida → kabel/link → IP ünvanı.",
            "Aşağı paneldə «Paket izi» alətində mənbə və hədəf seçib «Göndər» basın: paketin hansı cihazda dayandığını görəcəksiniz.",
            "PC1-in əmr sətrində: ping 192.168.10.12 və ping 192.168.10.13. Cavab yoxdursa, həmin PC-nin ünvanını və maskasını (/24) yenidən yoxlayın.",
        ]},
        {id: "print", text: "Printer əlçatan olsun: hər üç kompüterdən printerə (192.168.10.20) ping çatsın", check: {type: "fn", id: "printerPing"}, hints: [
            "Printer də adi şəbəkə cihazıdır: yandırılmalı, kabellənməli və eyni şəbəkədən ünvan almalıdır.",
            "«Niyə alınmır?» düyməsi hansı kompüterdən printerə paketin çatmadığını və harada itdiyini göstərir.",
            "Printerə iki klik → «Konfiq» → «IP ayarları»: 192.168.10.20/24. Sonra hər PC-dən: ping 192.168.10.20.",
        ]},
    ],
    solution: {
        summary: "Aşağıdan yuxarı: əvvəl fiziki qat (rəf, qida, kabel), sonra ünvanlar, ən sonda yoxlama.",
        steps: [
            {text: "«Server otağı»nda SW-24G-ni Rəf A-nın boş vahidinə (məs. U12) sürükləyin."},
            {text: "«Qida C13» kabeli ilə kommutatorun psu1 girişini PDU-A-nın out1 çıxışına qoşun və kommutatoru yandırın.", note: "PDU artıq A xəttindən qidalanır; kommutatorun LED-i yaşıl olmalıdır."},
            {text: "Anbardan üç kompüter və printer götürüb yandırın. «Cat6» ilə hər birinin eth0 portunu kommutatorun Gi0/1–Gi0/4 portlarına qoşun."},
            {text: "Hər cihazın «Konfiq → IP ayarları» bölməsində statik ünvan yazın: 192.168.10.11/24, .12/24, .13/24, printerə .20/24."},
            {text: "PC1-in əmr sətrində yoxlayın.", cli: ["ipconfig", "ping 192.168.10.12", "ping 192.168.10.13", "ping 192.168.10.20"]},
            {text: "Kommutatorun CLI-sində hansı portun hansı cihazı gördüyünə baxın.", cli: ["enable", "show interfaces status", "show mac address-table"], note: "MAC cədvəli pingdən sonra dolur — kommutator ünvanları trafikdən öyrənir."},
        ],
        why: "Kommutator eyni şəbəkədəki cihazları 2-ci qatda (MAC ünvanları ilə) birləşdirir, ona görə burada nə şlüz, nə də marşrutlaşdırıcı lazımdır. Cihazlar bir-birini yalnız eyni alt şəbəkədə olduqda (ünvanın şəbəkə hissəsi və maska eyni) birbaşa tapır.",
    },
    solve(lab) {
        const sw = lab.add("sw-24g", {name: "SW1"});
        lab.physical.mount(sw.id, "rack1", 12);
        lab.connect({dev: sw.id, port: "psu1"}, {dev: "pdu1", port: "out1"}, "power-c13");
        lab.physical.setPower(sw.id, true);
        const plan = [["pc", "PC1", "11"], ["pc", "PC2", "12"], ["pc", "PC3", "13"], ["printer", "PRN1", "20"]];
        plan.forEach(([model, name, last], i) => {
            const dev = lab.add(model, {name});
            lab.physical.setPower(dev.id, true);
            lab.connect({dev: dev.id, port: "eth0"}, {dev: sw.id, port: `Gi0/${i + 1}`}, "cat6");
            lab.pc.setStatic(dev.id, {ip: NET + last, mask: MASK});          // yeni cihazlarda DHCP açıq gəlir — statikə keçirik
        });
        lab.changed("cfg");
    },
    learn: [
        "Kommutator (switch) — eyni şəbəkədəki cihazları birləşdirir; kadrı MAC ünvanına görə yalnız lazımi porta ötürür.",
        "Rack vahidi (U) — rəfdə hündürlük ölçüsü: 1U = 44,45 mm. SW-24G 1U yer tutur.",
        "PDU — rəfdəki qida paylayıcısı: avadanlığın qida blokları (PSU) onun rozetkalarına taxılır.",
        "IP ünvanı və maska — /24 maskası ilk üç okteti şəbəkə, sonuncunu cihaz nömrəsi edir: 192.168.10.11 və 192.168.10.20 eyni şəbəkədədir.",
        "Link LED-i — kabelin hər iki ucunda işləyən cihaz olanda yanır; link yoxdursa IP sazlamasının mənası yoxdur.",
        "Ping — ICMP echo sorğusu: cavab gəlirsə, iki cihaz arasında 1–3-cü qatlar işləyir.",
    ],
    cheats: [
        {cmd: "ipconfig", text: "Kompüterin IP ünvanı, maskası və şlüzü"},
        {cmd: "ping 192.168.10.20", text: "Hədəfin cavab verib-vermədiyini yoxlayır"},
        {cmd: "arp -a", text: "Kompüterin öyrəndiyi IP ↔ MAC cütləri"},
        {cmd: "show interfaces status", text: "Kommutator portlarının vəziyyəti (connected / notconnect)"},
        {cmd: "show mac address-table", text: "Hansı MAC ünvanı hansı portun arxasındadır"},
    ],
};
