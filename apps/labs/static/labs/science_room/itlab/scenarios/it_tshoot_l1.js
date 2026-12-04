// İT laboratoriyası · «Nasazlıq biletləri: fiziki qat» (səviyyə 2–3, bilet rejimi, nasazlıq axtarışı).
// build(): işləyən kampus şəbəkəsi qurulur (iki rəf + B binasının şkafı, flat 10.20.0.0/24, fayl serveri),
// sonra altı MÜSTƏQİL fiziki nasazlıq yaradılır — hər bilet bir tapşırıqdır və istənilən ardıcıllıqla həll olunur:
//   kəsik patch kabel · MM modul SM trassada · VH-03-də PSU nasazlığı · PDU-1B avtomatı (başlanğıc cərəyanı)
//   · RƏF-02-də boş panellərin yoxluğu (isti havanın qayıtması) · boş oturmuş birləşdirici (link «titrəyir»).
// Yanlış iz: SW-KTB-də Gi0/24 «administratively down» — o port ehtiyatdadır, heç nəyə qoşulmayıb.
import {S, OFFICE, NET} from "./it_tshoot_l1_data.js";

const dev = (lab, id) => lab.world.devices[id];
const nm = (lab, id) => dev(lab, id)?.name || id;
const portLink = (lab, end) => lab.port(end)?.link || null;

function report(items) {
    const bad = items.find(i => !i.ok);
    return {ok: !bad, detail: bad ? bad.detail || bad.text : "", items};
}

/** İstifadəçinin kompüterindən fayl serverinə ping (bir paket, səssiz). */
function pingItem(lab, pcId) {
    const r = lab.engine.ping(pcId, NET.server, {count: 1, quiet: true});
    return {ok: r.ok, text: `${nm(lab, pcId)} → SRV-FAYL (${NET.server}) ping`, detail: r.ok ? "" : `${nm(lab, pcId)} → ${NET.server}: ${r.detail || "cavab yoxdur"}`, ping: {from: pcId, to: NET.server}};
}

/** Kompüterin eth0-dan kommutatora qədər kanalı: fiziki problemlər (kəsik, boş birləşdirici…). */
function channelItem(lab, pcId, code, text) {
    const tr = lab.physical.trace(pcId, "eth0");
    const bad = tr.issues.includes(code) || !tr.end;
    return {ok: !bad, text, detail: bad ? `${nm(lab, pcId)} kanalında: ${tr.end ? lab.physical.issueText(code) : "kanal kompüterdən kommutatora qədər tam deyil"}` : ""};
}

export default {
    id: "it_tshoot_l1",
    title: "Nasazlıq biletləri: fiziki qat",
    goal: "Bazar ertəsi səhəri altı bilet: kabel, transiver, qida bloku, PDU avtomatı, hava axını və boş birləşdirici. Hər birinin səbəbini LED-lər, HUD, kabel pəncərəsi və show əmrləri ilə tapın və aradan qaldırın.",
    level: 3, minutes: 40, track: "troubleshoot", mode: "ticket", startView: "room",
    ticket: {id: "INC-24117", subject: "Bazar ertəsi: kampusda bir neçə şikayət birdən", from: "Növbətçi: Nigar Əliyeva (İT dəstək xidməti)", priority: 3, slaMinutes: 45},
    brief: [
        "«Abşeron Universiteti»nin Bakı kampusu. Həftəsonu podratçı server otağında «səliqə işləri» aparıb: RƏF-02-yə təzə virtualizasiya serverləri qoyub, bəzi kabelləri və modulları dəyişib. Bazar gecəsi isə şəhərin B xətti bir neçə saniyəlik sönüb-yanıb. Cümə günü hər şey işləyirdi.",
        "Bazar ertəsi saat 09:10-dan biletlər yağır: mühasibatda Leyla xanım «şəbəkə kabeli qoşulmayıb» yazısı görür; kitabxanada (B binası) heç bir kompüterdə şəbəkə yoxdur; dekanlıq (2-ci mərtəbə) da «internet yoxdur» deyir; qəbul komissiyasında video-zəng hər bir neçə saniyədən bir donur; monitorinq sistemi VH-03 üçün qırmızı işıq yandırıb; RƏF-02-nin önündə isə «çox isti, ventilyatorlar uğuldayır».",
        "Növbətçi həmkarınız bir müşahidəni də qeyd edib: «SW-KTB-də Gi0/24 portu administratively down vəziyyətindədir — bəlkə səbəb budur?» Ünvanlar və konfiqurasiya dəyişməyib. Fayl serveri SRV-FAYL — 10.20.0.10.",
    ],
    inventory: [{model: "pdu-8", count: 1}, {model: "srv-1u", count: 1}],
    rootCauses: [
        {id: "physical", text: "Bir-birindən asılı olmayan bir neçə fiziki qat nasazlığı (kabel, modul, qida, soyutma) — konfiqurasiya dəyişməyib", correct: true},
        {id: "port-shut", text: "SW-KTB-də Gi0/24 portunun söndürülməsi", why: "Gi0/24 ehtiyat portdur, ona heç nə qoşulmayıb — kitabxananın uplinki Gi0/25-dir. Bu, yanlış iz idi."},
        {id: "isp", text: "Provayderdə qəza — internet kanalı kəsilib", why: "Şikayətlərin hamısı daxili şəbəkədə idi: fayl serverinə ping belə getmirdi. Provayderin bununla əlaqəsi yoxdur."},
        {id: "config", text: "Kommutatorlarda VLAN / IP konfiqurasiyasının dəyişdirilməsi", why: "Heç bir bileti konfiqurasiya əmri ilə həll etmədiniz — hamısı kabel, modul, qida və hava axını idi."},
    ],
    build(lab) {
        const P = lab.physical;
        P.strict(true);
        P.room().ambientC = 24;                    // yay: otaq kondisionerlə 24 °C-də saxlanılır
        for (const r of S.racks) lab.rack(r.id, {name: r.name, units: r.units});
        for (const d of S.devices) {
            lab.add(d.model, {id: d.id, name: d.name});
            if (d.rack) P.mount(d.id, d.rack, d.u, d.side ? {side: d.side} : undefined);
            if (d.feed) P.setFeed(d.id, d.feed);
        }
        for (const [a, b] of S.power) lab.connect(a, b, "power-c13");
        for (const d of S.devices) if (d.on) P.setPower(d.id, true);
        for (const d of S.devices) if (typeof d.util === "number") dev(lab, d.id).power.util = d.util;
        P.fillBlanks("r1"); P.fillBlanks("rb");      // RƏF-02-də boş panel yoxdur — podratçı çıxarıb
        for (const [a, b, sfp] of S.sfps) { P.insertSfp(a, b, sfp); }
        for (const [a, b, cable, len, label] of S.data) lab.connect(a, b, cable, {len, label: label || ""});
        for (const [id, lines] of Object.entries(S.cli)) lab.run(id, lines);
        lab.server.provision("srvfayl", {os: "linux", hostname: "srv-fayl", ip: `${NET.server}/24`, gateway: NET.gw, iface: "eno1"});
        for (const [id, ip] of NET.hosts) lab.server.provision(id, {os: "vhost", hostname: id.replace("vh", "vh-0"), ip: `${ip}/24`, gateway: NET.gw, iface: "eno1"});
        for (const [pc, ip] of OFFICE) lab.pc.setStatic(pc, {ip, mask: 24, gateway: NET.gw});
        P.recompute();

        // ── nasazlıqlar (müstəqil) ──
        P.fault({type: "cable-cut", link: portLink(lab, "pcmhs:eth0")});                     // stulun təkəri altında əzilib
        const fib = portLink(lab, "swktb:Gi0/25");                                            // podratçı «ehtiyat» modulu taxıb
        lab.disconnect(fib);
        P.removeSfp("swktb", "Gi0/25");
        P.insertSfp("swktb", "Gi0/25", "sfp-sx");
        lab.connect({dev: "core", port: "Te0/2"}, {dev: "swktb", port: "Gi0/25"}, "fiber-sm", {len: 1200, label: "CORE Te0/2 ↔ KTB Gi0/25"});
        P.fault({type: "psu-fail", dev: "vh3", psu: "psu2"});
        P.fault({type: "mains-fail", feed: "B"});
        P.clearFault({type: "mains-fail", feed: "B"});
        P.fault({type: "breaker-trip", dev: "pdu1b"});
        dev(lab, "pdu1b").power.tripW = 4380;                                                 // başlanğıc cərəyanı (inrush)
        lab.log("PDU-1B: B xətti qayıdanda bütün qida blokları birdən işə düşdü — qısamüddətli yük 4380 Vt, avtomat açıldı.", {level: "err", dev: "pdu1b"});
        P.fault({type: "loose", link: portLink(lab, "ppa:6")});                              // patch kabel «çıqq» etməyib
        P.recompute();
        lab.log("Bazar ertəsi, 09:10 — dəstək xidmətinə ilk zənglər gəlir.", {level: "warn"});
    },
    fns: {
        cut(lab) {
            return report([channelItem(lab, "pcmhs", "damaged", "PC-MHS kanalında zədəli kabel yoxdur"), pingItem(lab, "pcmhs")]);
        },
        fiber(lab) {
            const links = Object.values(lab.world.links).filter(l => [l.a.dev, l.b.dev].sort().join() === "core,swktb");
            const link = links.find(l => l.cable === "fiber-sm") || links[0];
            if (!link) return {ok: false, detail: "CORE ilə SW-KTB arasında optik kabel yoxdur — trassa təkmodlu (SM) lifdir, 1200 m."};
            const ends = [link.a, link.b].map(e => ({dev: e.dev, port: dev(lab, e.dev).ports.find(p => p.id === e.port)}));
            const bad = ends.find(e => lab.sfps[e.port.sfp]?.fiber !== "sm");
            const st = lab.engine.linkState(link.id);
            return report([
                {ok: link.cable === "fiber-sm", text: "Binalar arası lif: təkmodlu (SM)", detail: "Binalar arası 1200 m trassa təkmodlu (SM) lifdir — kabeli dəyişdirmək lazım deyil."},
                {ok: !bad, text: "Hər iki ucda təkmodlu modul", detail: bad ? `${nm(lab, bad.dev)} ${bad.port.id}: ${lab.sfps[bad.port.sfp]?.title || "modul yoxdur"} — SM lif üçün təkmodlu (LX) modul lazımdır.` : ""},
                {ok: st.up, text: "Uplink qalxıb", detail: `Uplink qalxmayıb: ${lab.physical.issueText(lab.physical.cableIssues(link.id)[0] || "") || st.detail}`},
                pingItem(lab, "pcktb"),
            ]);
        },
        psu(lab) {
            const r = lab.checks.run({type: "powered", dev: "vh3", redundant: true});
            const d = dev(lab, "vh3"), bad = Object.entries(d.power.psus).find(([, s]) => s.ok === false || s.present === false);
            return report([
                {ok: !bad, text: "VH-03: hər iki qida bloku sağlamdır", detail: bad ? `VH-03: ${bad[0]} ${bad[1].present === false ? "çıxarılıb — yerinə yenisini taxın" : "nasazdır (LED sarı/qırmızı)"}.` : ""},
                {ok: r.ok, text: "VH-03: qida ehtiyatı bərpa olunub", detail: r.detail},
            ]);
        },
        breaker(lab) {
            const pdu = dev(lab, "pdu1b"), core = lab.checks.run({type: "powered", dev: "core", redundant: true});
            return report([
                {ok: !pdu.power.tripped, text: "PDU-1B: avtomat qoşulub", detail: "PDU-1B-nin avtomatı açıqdır — bu PDU-dakı bütün çıxışlarda gərginlik yoxdur."},
                {ok: core.ok, text: "CORE: iki qida bloku canlıdır", detail: core.detail},
                pingItem(lab, "pcdek"),
            ]);
        },
        airflow(lab) {
            const th = lab.physical.thermal("r2");
            const off = ["vh1", "vh2", "vh3", "vh4"].filter(id => !dev(lab, id).power.on || dev(lab, id).power.fed !== true);
            return report([
                {ok: !off.length, text: "Bütün virtualizasiya hostları işləyir", detail: `${off.map(id => nm(lab, id)).join(", ")} sönülüdür — hostu söndürmək həll deyil, istiliyin səbəbini aradan qaldırın.`},
                {ok: th.level === "ok", text: `RƏF-02 giriş havası ${String(th.inletC).replace(".", ",")} °C (≤ 27 °C)`,
                    detail: `RƏF-02-nin giriş havası ${String(th.inletC).replace(".", ",")} °C-dir (tövsiyə ≤ 27 °C); ${th.gaps ? `önündə ${th.gaps} açıq vahid var — isti hava arxadan önə qayıdır` : "rəfin yükünü yoxlayın"}.`},
            ]);
        },
        loose(lab) {
            return report([channelItem(lab, "pcqbl", "loose", "PC-QBL kanalında boş birləşdirici yoxdur"), pingItem(lab, "pcqbl")]);
        },
    },
    tasks: [
        {id: "cut", text: "Bilet 1 · Leyla Məmmədova (mühasibat): «Ekranın küncündə şəbəkə kabeli qoşulmayıb yazılıb, heç nə açılmır»", check: {type: "fn", id: "cut"}, hints: [
            "«Kabel qoşulmayıb» — 1-ci qat əlamətidir. Kompüterdən kommutatora qədər bütün kanalı (patch kabel → rozetka → panel → kommutator) gəzin.",
            "PC-MHS-in eth0 portunda link LED-i sönülüdür. Kabelə klikləyin: kabel pəncərəsi kanalın hər hissəsinin vəziyyətini göstərir. Kommutatorda: show interfaces status → Gi0/4.",
            "PC-MHS ↔ WP-104 patch kabeli zədələnib (stulun təkəri altında əzilib). Kabel pəncərəsində «Yenisi ilə əvəz et».",
        ]},
        {id: "fiber", text: "Bilet 2 · Kitabxana (B binası): «Səhərdən heç bir kompüterdə şəbəkə yoxdur, kitab axtarışı işləmir»", check: {type: "fn", id: "fiber"}, hints: [
            "Bütün bina birdən — deməli problem son istifadəçidə yox, binanı nüvəyə bağlayan uplinkdədir. Yanlış izə (Gi0/24) aldanmayın: hansı port həqiqətən uplinkdir?",
            "SW-KTB-də: show interfaces status və show interfaces Gi0/25 — media növü. Portun pəncərəsində taxılmış modul görünür; trassa təkmodlu (SM) lifdir.",
            "SW-KTB Gi0/25-də çoxmodlu SX modulu var. Optik kabeli çıxarın, modulu çıxarıb «SFP 1G LX (təkmodlu)» taxın, kabeli geri qoşun.",
        ]},
        {id: "psu", text: "Bilet 3 · Monitorinq: «VH-03 — PSU Redundancy Lost (qırmızı)». Server işləyir, istifadəçi şikayəti yoxdur", check: {type: "fn", id: "psu"}, hints: [
            "İkiqat qidalı server bir blokla işləyə bilər — amma indi ehtiyatı yoxdur: ikinci nasazlıqda sönəcək. Bu, «gözləyə bilər» bileti deyil.",
            "VH-03-ün arxa panelində PSU LED-lərinə, «Fiziki» tabdakı qida bölməsinə baxın. HUD-da xəbərdarlıq da var. Kabeli və PDU-nu yoxlayın: problem blokun özündədir, yoxsa mənbədə?",
            "psu2 nasazdır (PDU-2B canlıdır). Qida bölməsində psu2 → «Çıxar», sonra «Yenisini tax» (isti dəyişmə, server sönmür).",
        ]},
        {id: "breaker", text: "Bilet 4 · Dekanlıq (2-ci mərtəbə): «Heç birimizdə internet yoxdur, printer də görünmür»", check: {type: "fn", id: "breaker"}, hints: [
            "Bütün mərtəbə — o mərtəbənin kommutatoruna baxın. LED-ləri tamamilə sönükdürsə, problem şəbəkədə yox, qidadadır.",
            "SW-2MRT-in qida yolunu izləyin: tək PSU → hansı PDU? HUD-da və hadisə jurnalında PDU haqqında qırmızı qeyd var. Avtomatı qaytarmazdan əvvəl indiki yükə baxın.",
            "PDU-1B-nin avtomatı başlanğıc cərəyanından açılıb; indiki yük limitin çox altındadır. PDU-1B-nin «Fiziki» tabında «Yenidən qoş».",
        ]},
        {id: "airflow", text: "Bilet 5 · Növbətçi mühəndis: «RƏF-02-nin önü çox istidir, ventilyatorlar uğuldayır» — hostları söndürmədən", check: {type: "fn", id: "airflow"}, hints: [
            "Rəfin girişindəki havanın temperaturu otaqdan çox yüksəkdirsə, isti hava haradansa geri qayıdır. Rəfin önünə baxın.",
            "HUD-un «İstilik» bölməsində RƏF-02-nin giriş temperaturu; «Server otağı»nda RƏF-02-nin önündə serverlər arasında boş deşiklər görünür.",
            "Podratçı boş panelləri (blanking) geri taxmayıb. Alətlər zolağında «Boşluqları bağla» — giriş havası 27 °C-dən aşağı düşəcək.",
        ]},
        {id: "loose", text: "Bilet 6 · Tural Həsənli (qəbul komissiyası): «Video-zəng hər 6–8 saniyədən bir donur, sonra özü düzəlir»", check: {type: "fn", id: "loose"}, hints: [
            "«Gah var, gah yox» — link qalxıb-düşür (flap). Bu, adətən fiziki təmasdır: kabel, birləşdirici, port.",
            "PC-QBL-dən bir neçə saniyə ara ilə ping edin — bəzən cavab gəlmir. SW-1MRT-də show interfaces status / show logging-i təkrarlayın: Gi0/6 gah connected, gah notconnect olur; rəfdə həmin portun LED-i yanıb-sönür.",
            "SW-1MRT Gi0/6 ↔ PP-01 «6» patch kabelinin birləşdiricisi tam oturmayıb. Kabel pəncərəsində «Yenidən tax».",
        ]},
    ],
    solution: {
        summary: "Hər bilet üçün aşağıdan yuxarı: qida → LED/link → kabel və modul → və yalnız sonra konfiqurasiya. Altı nasazlığın hamısı fiziki qatdadır; Gi0/24 yanlış izdir.",
        steps: [
            {text: "Bilet 1 (mühasibat): PC-MHS eth0 LED-i sönük, SW-1MRT Gi0/4 notconnect. Kanal: PC-MHS → WP-104 → PP-01 R4/4 → Gi0/4. Kabel pəncərəsi: «Kabel zədələnib» — PC-MHS ↔ WP-104 kabelini «Yenisi ilə əvəz et».", dev: "sw1m", cli: ["enable", "show interfaces status"]},
            {text: "Bilet 2 (kitabxana): bütün bina düşüb → uplink. SW-KTB-də Gi0/24 «disabled» — ehtiyat port, ona kabel taxılmayıb (yanlış iz). Gi0/25 isə optik uplinkdir: modul SX (MM), trassa SM. Kabeli çıxarın → modulu çıxarın → «SFP 1G LX» taxın → «Optik kabel, təkmodlu (SM)» ilə CORE Te0/2-yə qaytarın.", dev: "swktb", cli: ["enable", "show interfaces status", "show interfaces Gi0/25", "show inventory"]},
            {text: "Bilet 3 (VH-03): arxa paneldə psu2 LED-i qırmızı, PDU-2B canlıdır — demək, blok özü nasazdır. Qida bölməsində psu2 «Çıxar» → «Yenisini tax». «Ehtiyatlı qida» qeydi qayıdır.", note: "Kabeli başqa PDU-ya keçirmək kömək etməz — nasaz olan blokdur."},
            {text: "Bilet 4 (dekanlıq): SW-2MRT-in bütün LED-ləri sönük; tək PSU-su PDU-1B-dədir. HUD və jurnal: «PDU-1B: avtomat açılıb (4380 Vt)» — B xətti qayıdanda başlanğıc cərəyanı. İndiki yük 3,6 kVt-dən çox aşağıdır → PDU-1B «Yenidən qoş». CORE-un ehtiyatı da bərpa olunur.", note: "Yük limitdən yüksəkdirsə avtomat yenidən açılar — əvvəl yükü azaltmaq lazımdır."},
            {text: "Bilet 5 (RƏF-02): HUD-da giriş havası ≈ 29 °C, rəfin önündə hostlar arasında açıq vahidlər. «Boşluqları bağla» → giriş ≈ 26,5 °C. Hostları söndürmək olmaz."},
            {text: "Bilet 6 (qəbul): PC-QBL-dən təkrar ping-lərin bir qismi cavabsızdır; SW-1MRT-də show interfaces status / show logging bir neçə dəfə — Gi0/6 gah up, gah down (%LINK-3-UPDOWN). Kanal: PC-QBL → WP-106 → PP-01 → Gi0/6. Kabel pəncərəsi: «Birləşdirici tam oturmayıb» → «Yenidən tax».", dev: "sw1m", cli: ["enable", "show interfaces status", "show logging"]},
            {text: "Yoxlama: hər istifadəçi kompüterindən fayl serverinə ping.", dev: "pcktb", cli: ["ping 10.20.0.10"]},
        ],
        why: "Fiziki qat nasazlığını axtararkən ən ucuz yoxlamadan başlayırlar: qida və LED, sonra link və kabel, sonra modul. «Bütün mərtəbə/bina» əlaməti ortaq nöqtəni (uplink, kommutator, PDU) göstərir, «bir istifadəçi» — onun öz kanalını. Əlaqəsiz müşahidə (ehtiyat portun söndürülməsi) səbəb deyil: hər fərziyyəni əlamətlə müqayisə edin. Avtomatı yükü yoxlamadan qaytarmırlar, isti rəfi isə hostları söndürərək yox, hava axınını düzəldərək soyudurlar.",
    },
    solve(lab) {
        const P = lab.physical;
        P.replaceCable(portLink(lab, "pcmhs:eth0"));                                         // 1: zədəli patch kabel
        lab.disconnect(portLink(lab, "swktb:Gi0/25"));                                        // 2: SX → LX
        P.removeSfp("swktb", "Gi0/25");
        P.insertSfp("swktb", "Gi0/25", "sfp-lx");
        const fib = lab.connect({dev: "core", port: "Te0/2"}, {dev: "swktb", port: "Gi0/25"}, "fiber-sm");
        P.setLength(fib.link.id, 1200);
        P.setLabel(fib.link.id, "CORE Te0/2 ↔ KTB Gi0/25");
        P.pullPsu("vh3", "psu2");                                                             // 3: isti dəyişmə
        P.insertPsu("vh3", "psu2");
        if (P.load("pdu1b").watts <= P.load("pdu1b").maxWatts) P.press("pdu1b");             // 4: yük normaldır → avtomat
        P.fillBlanks("r2");                                                                   // 5: boş panellər
        P.reseat(portLink(lab, "ppa:6"));                                                     // 6: birləşdirici
        lab.changed("power");
    },
    learn: [
        "Aşağıdan yuxarı yanaşma — əvvəl 1-ci qat (qida, LED, kabel, modul), sonra 2–3-cü qat. Konfiqurasiyanı dəyişməzdən əvvəl fiziki səbəbi istisna edin.",
        "Əlamətin miqyası — bir istifadəçi: onun kanalı; bütün mərtəbə: o mərtəbənin kommutatoru və ya qidası; bütün bina: uplink.",
        "Link flap — link vaxtaşırı qalxıb-düşür: boş birləşdirici, zədəli kabel, çirkli optika. Jurnalda up/down, sayğaclarda CRC xətaları görünür.",
        "Transiver uyğunluğu — SM trassada MM modul (və ya əksi) linki qaldırmır; SFP+ modulu 1G SFP yuvasında işləmir.",
        "PSU redundancy lost — server işləyir, amma ehtiyatsızdır. Nasaz blok isti dəyişmə (hot-swap) ilə serveri söndürmədən əvəz olunur.",
        "PDU avtomatı — həddən artıq yükdə açılır. Səbəb davamlı yükdürsə, yenidən qoşmaq yenə açılma ilə bitir; başlanğıc cərəyanı (inrush) isə qısamüddətlidir.",
        "Boş panel (blanking) — boş vahidlər açıq qalanda isti hava önə qayıdır, giriş temperaturu qalxır və bütün rəf qızır.",
        "Yanlış iz (red herring) — real, amma əlamətlə əlaqəsiz müşahidə. Hər fərziyyəni «bu, şikayəti izah edirmi?» sualı ilə yoxlayın.",
    ],
    cheats: [
        {cmd: "show interfaces status", text: "Portlar: connected / notconnect / disabled / err-disabled"},
        {cmd: "show interfaces Gi0/6", text: "Portun sayğacları: CRC xətaları, interface resets, media növü"},
        {cmd: "show logging", text: "Link up/down qeydləri — flap-ı burada görürsünüz"},
        {cmd: "show inventory", text: "Taxılmış modulların siyahısı"},
        {cmd: "show lldp neighbors", text: "Uplinkin o biri ucunda kim var"},
        {cmd: "ping 10.20.0.10", text: "Kompüterdən fayl serverinə əlaqə yoxlaması"},
        {cmd: "ipconfig", text: "Kompüterin ünvanı və «Media disconnected» vəziyyəti"},
        {cmd: "Kabel pəncərəsi", text: "Kabelə klik: kanalın yolu, qüsur, «Yenidən tax» / «Yenisi ilə əvəz et»"},
        {cmd: "Fiziki tab → Qida", text: "PSU vəziyyəti, mənbə, «Çıxar» / «Yenisini tax», PDU avtomatı"},
        {cmd: "HUD → İstilik", text: "Rəflərin giriş havası (≤ 27 °C) və xəbərdarlıqlar"},
        {cmd: "Boşluqları bağla", text: "Rəfin açıq vahidlərinə boş panellər taxır"},
    ],
};
