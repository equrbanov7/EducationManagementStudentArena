// İT laboratoriyası · «Server otağı: rack montajı və enerji» (səviyyə 1–2, data mərkəzi, sərt qida rejimi).
// Boş 42U rəf + stenddə 8 qutu (UPS, iki 0U PDU, patch panel, kommutator, firewall, iki server). Tələbə ağır
// avadanlığı aşağıya, şəbəkəni yuxarıya qoyur, PDU-ları A/B xətlərindən (biri UPS arxasında) qidalandırır,
// ikiqat PSU-ları müstəqil mənbələrə taxır, boş panellərlə hava axınını düzəldir və «A xətti kəsildi» təliminin
// nəticəsini yoxlayır. Təlim yoxlaması dünyanı dəyişmir: qida yollarına baxıb A xəttinin itkisini «zehnən» oynadır.
const RACK = "r1";
const UPS = "ups1", PDUS = ["pdua", "pdub"];
const DUAL = ["srv1", "srv2", "fw1"], SINGLE = ["sw1"];
const LOAD_MAX = 80, UPS_MIN_RUNTIME = 15;
const dev = (lab, id) => lab.world.devices[id];
const nm = (lab, id) => dev(lab, id)?.name || id;
const isProv = d => d && (d.kind === "pdu" || d.kind === "ups");
const mountedHere = d => d?.place?.rack === RACK && Number.isInteger(d.place.u);

function report(items) {
    const bad = items.find(i => !i.ok);
    return {ok: !bad, detail: bad ? bad.detail || bad.text : "", items};
}

/** PDU/UPS-in qida zənciri yuxarıya doğru: ["ups1", "feed:A"] (kabel yoxdursa və xətt seçilməyibsə []). */
function chainOf(lab, id, seen = new Set()) {
    const d = dev(lab, id);
    if (!d || seen.has(id)) return [];
    seen.add(id);
    const inlet = d.ports.find(p => p.media === "power");
    if (inlet?.link) {
        const peer = lab.peer({dev: id, port: inlet.id});
        return peer && isProv(peer.dev) && peer.port.media === "power-out" ? [peer.dev.id, ...chainOf(lab, peer.dev.id, seen)] : [];
    }
    return d.cfg?.feed === "A" || d.cfg?.feed === "B" ? [`feed:${d.cfg.feed}`] : [];
}
const mainsOf = (lab, id) => chainOf(lab, id).find(x => x.startsWith("feed:"))?.slice(5) || null;

function upsReady(lab, id) {
    const d = dev(lab, id);
    return !!d && d.power.on && !d.power.tripped && (d.power.batt?.pct ?? 100) > 10
        && !d.faults?.some(f => f.type === "ups-fail" || f.type === "battery-fail");
}

/**
 * «Xətt X kəsilsə nə olar?» — saf hesab (dünya dəyişmir). Hər işləyən cihazın canlı PSU yollarından hansının
 * qalacağını tapır (xətt X-də olan, arada sağlam UPS olmayan yol ölür), yükü qalan yollara bölür və PDU/UPS
 * limitləri ilə müqayisə edir. → {dark:[devId], over:[{id, watts, max}], ups:{id, watts}|null}
 */
function simulateLoss(lab, feed) {
    const P = lab.physical, loads = {}, dark = [];
    const survives = p => p.live && !p.poe && (p.feed !== feed || (p.ups && upsReady(lab, p.ups)) || p.implicit && !p.feed);
    for (const d of Object.values(lab.world.devices)) {
        if (isProv(d) || !mountedHere(d) || !d.power.on || d.power.fed !== true) continue;
        const live = P.powerPath(d.id).filter(survives);
        if (!live.length) { dark.push(d.id); continue; }
        const share = P.watts(d.id) / live.length;
        for (const p of live) for (const id of [p.pdu, p.ups].filter(Boolean)) loads[id] = (loads[id] || 0) + share;
    }
    const over = [];
    for (const [id, watts] of Object.entries(loads)) {
        const max = P.load(id).maxWatts;
        if (max && watts > max) over.push({id, watts: Math.round(watts), max});
    }
    const upsId = Object.keys(loads).find(id => dev(lab, id)?.kind === "ups") || null;
    return {dark, over, ups: upsId ? {id: upsId, watts: Math.round(loads[upsId])} : null};
}

/** Rəfin önündə avadanlıq arasında boş panelsiz açıq vahidlər. */
function openGaps(lab) {
    const occ = lab.physical.occupancy(RACK);
    let lo = 0, hi = 0;
    for (let u = 1; u < occ.length; u++) if (occ[u]?.front && occ[u].front !== "blank") { lo = lo || u; hi = u; }
    const gaps = [];
    for (let u = lo + 1; u < hi; u++) if (!occ[u].front) gaps.push(u);
    return gaps;
}

function mountItem(lab, id, test, where) {
    const d = dev(lab, id);
    if (!mountedHere(d)) return {ok: false, text: `${nm(lab, id)}: stenddədir`, detail: `${nm(lab, id)} hələ stenddədir — onu RƏF-01-ə ${where} sürükləyin.`};
    const msg = test(d);
    return {ok: !msg, text: `${d.name}: U${d.place.u}`, detail: msg || ""};
}

export default {
    id: "it_rack",
    title: "Server otağı: rack montajı və enerji",
    goal: "Boş 42U rəfə UPS, iki 0U PDU, patch panel, kommutator, firewall və iki server quraşdırın; qidanı A/B xətləri üzrə ehtiyatlı qurun, hava axınını düzəldin və A xəttinin kəsilməsinə hazır olun.",
    level: 2, minutes: 30, track: "datacenter", mode: "build", startView: "room",
    brief: [
        "«Gəncə Tibb Mərkəzi» yeni server otağı açır. Otaqda boş 42U rəf (RƏF-01) var, stendin üstündə isə qutular: UPS-01, iki şaquli PDU, patch panel PP-01, kommutator SW-01, şəbəkə ekranı FW-01 və iki server — SRV-01 (xəstə qeydiyyatı) və SRV-02 (laboratoriya nəticələri).",
        "Otağa iki müstəqil elektrik xətti gəlir. A xətti şəhər şəbəkəsidir və elektrikçi Rauf müəllimin dediyinə görə ayda bir-iki dəfə qısa müddətə kəsilir; B xətti binanın ikinci girişidir. Klinikanın tələbi sadədir: xəttlərdən biri sönəndə heç bir server sönməməlidir.",
        "Rəfi elə yığın ki, montajçı da, enerji mühəndisi də qəbul aktına imza atsın: ağır avadanlıq aşağıda, kabel paylayıcıları yuxarıda, hər yükün öz büdcəsi, hər ikiqat qida blokunun ayrı mənbəyi. Sonda Rauf müəllim A xəttini yoxlama üçün söndürəcək.",
    ],
    inventory: [{model: "pdu-8", count: 1}, {model: "sw-8", count: 1}, {model: "kvm-8", count: 1}],
    build(lab) {
        lab.rack(RACK, {name: "RƏF-01", units: 42});
        const box = [["ups-3k", UPS, "UPS-01"], ["pdu-8", "pdua", "PDU-A"], ["pdu-8", "pdub", "PDU-B"], ["pp-24", "pp1", "PP-01"],
            ["sw-24g", "sw1", "SW-01"], ["fw-200", "fw1", "FW-01"], ["srv-2u", "srv1", "SRV-01"], ["srv-2u", "srv2", "SRV-02"]];
        for (const [model, id, name] of box) lab.add(model, {id, name});
        lab.physical.strict(true);                 // rəf avadanlığı yalnız PDU/UPS-dən qidalanır
        lab.log("Yeni server otağı: RƏF-01 boşdur, avadanlıq stenddədir. Xətt A — şəhər, xətt B — binanın ikinci girişi.");
    },
    fns: {
        heavy(lab) {
            return report([
                mountItem(lab, UPS, d => (d.place.u > 3 ? `${d.name} U${d.place.u}-dədir — 31 kq-lıq UPS rəfin ən aşağısında (U1–U4) olmalıdır.` : ""), "ən aşağı vahidlərə (U1–U2)"),
                ...["srv1", "srv2"].map(id => mountItem(lab, id, d => (d.place.u + 1 > 12 ? `${d.name} U${d.place.u}–U${d.place.u + 1}-dədir — 26 kq-lıq server rəfin aşağı üçdə birində (U12-dən aşağı) olmalıdır.` : ""), "UPS-in üstünə (U3–U12)")),
            ]);
        },
        top(lab) {
            const high = d => (d.place.u < 36 ? `${d.name} U${d.place.u}-dədir — kabel paylayıcıları rəfin yuxarısında (U36–U42) olmalıdır.` : "");
            return report([mountItem(lab, "pp1", high, "ən yuxarıya (U42)"), mountItem(lab, "sw1", high, "patch panelin altına (U41)"),
                mountItem(lab, "fw1", () => "", "kommutatorun altına (məs. U39)")]);
        },
        feeds(lab) {
            const P = lab.physical, items = [];
            for (const id of PDUS) {
                const d = dev(lab, id);
                if (!mountedHere(d) || d.place.u !== 0) {
                    items.push({ok: false, text: `${nm(lab, id)}: 0U`, detail: `${nm(lab, id)} şaquli (0U) PDU-dur — onu rəfin arxa yan dirəyinə (sol və ya sağ) bərkidin.`});
                    continue;
                }
                const live = P.load(id).live && !d.power.tripped;
                items.push({ok: live, text: `${d.name}: ${mainsOf(lab, id) ? `xətt ${mainsOf(lab, id)}` : "qidasız"}`,
                    detail: live ? "" : `${d.name}: girişdə gərginlik yoxdur — PDU-nu divardakı xəttə və ya UPS-in çıxışına qoşun.`});
            }
            const ups = dev(lab, UPS);
            const upsChain = chainOf(lab, UPS);
            items.push({ok: mountedHere(ups) && ups.power.on && upsChain.length === 1 && P.load(UPS).live,
                text: `${ups.name}: ${ups.power.on ? "yanılıdır" : "sönülüdür"}`,
                detail: !mountedHere(ups) ? `${ups.name} rəfə quraşdırılmayıb.` : upsChain.length !== 1 ? `${ups.name}: UPS-in girişi birbaşa divardakı xəttə (A və ya B) qoşulmalıdır — UPS-i PDU-dan qidalandırmayın.`
                    : !ups.power.on ? `${ups.name} sönülüdür: ön paneldəki güc düyməsini basın, yoxsa çıxışlarında gərginlik olmayacaq.` : `${ups.name}: UPS-in çıxışında gərginlik yoxdur.`});
            const [ma, mb] = PDUS.map(id => mainsOf(lab, id));
            items.push({ok: !!ma && !!mb && ma !== mb, text: "PDU-lar fərqli xətlərdə",
                detail: ma && mb && ma === mb ? `Hər iki PDU eyni xətdən (${ma}) qidalanır — o xətt sönəndə rəf tam qaranlıq qalacaq. Birini A, digərini B xəttinə verin.` : "Hər iki PDU-nun mənbəyi müəyyən olmalıdır."});
            items.push({ok: PDUS.some(id => chainOf(lab, id).includes(UPS)), text: "Bir PDU UPS arxasında",
                detail: `${ups.name}: UPS heç bir PDU-nu qidalandırmır: PDU-lardan birinin girişini UPS-in çıxışına (out1) taxın.`});
            return report(items);
        },
        redundant(lab) {
            const items = DUAL.map(id => ({id, r: lab.checks.run({type: "powered", dev: id, redundant: true})}))
                .concat(SINGLE.map(id => ({id, r: lab.checks.run({type: "powered", dev: id})})))
                .map(({id, r}) => ({ok: r.ok, text: `${nm(lab, id)}${DUAL.includes(id) ? " — iki müstəqil mənbə" : ""}`, detail: r.ok ? "" : r.detail}));
            return report(items);
        },
        airflow(lab) {
            const rk = lab.checks.run({type: "rackok", rack: RACK, maxLoadPct: LOAD_MAX});
            const gaps = openGaps(lab);
            const busy = Object.values(lab.world.devices).filter(mountedHere).length;
            return report([
                {ok: busy >= 6, text: "Avadanlıq rəfdədir", detail: "Əvvəl avadanlığı rəfə quraşdırın."},
                {ok: rk.ok, text: `Rəf qaydaları (üst-üstə düşmə, yük ≤ ${LOAD_MAX} %, ağır cihazlar aşağıda)`, detail: rk.detail},
                {ok: !gaps.length, text: "Boşluqlar boş panellə bağlanıb",
                    detail: gaps.length ? `Avadanlıq arasında ${gaps.length} açıq vahid var (U${gaps[0]}–U${gaps[gaps.length - 1]}): serverlərin arxasından çıxan isti hava bu deşiklərdən önə qayıdır. Boş panellər (blanking) taxın.` : ""},
            ]);
        },
        drill(lab) {
            const need = [...DUAL, ...SINGLE];
            const off = need.filter(id => dev(lab, id).power.fed !== true || !dev(lab, id).power.on);
            if (off.length) return {ok: false, detail: `Təlimdən əvvəl bütün avadanlıq işləməlidir: ${off.map(id => nm(lab, id)).join(", ")} hələ qidasızdır və ya sönülüdür.`};
            const sim = simulateLoss(lab, "A"), items = [];
            for (const id of need) {
                const dark = sim.dark.includes(id);
                items.push({ok: !dark, text: `${nm(lab, id)} xətt A olmadan işləyir`,
                    detail: dark ? `Xətt A kəsiləndə ${nm(lab, id)} sönəcək: onun bütün canlı qida yolları UPS-siz A xəttindən keçir. ${SINGLE.includes(id) ? "Tək PSU-lu cihazı UPS-in qoruduğu PDU-ya taxın." : "İkinci PSU-nu B xəttindəki (və ya UPS arxasındakı) PDU-ya taxın."}` : ""});
            }
            for (const o of sim.over) items.push({ok: false, text: `${nm(lab, o.id)}: yük`, detail: `Xətt A kəsiləndə yük ${nm(lab, o.id)} üzərinə keçir: ${o.watts} Vt > ${o.max} Vt — avtomat açılacaq.`});
            if (sim.ups) {
                const now = lab.physical.load(sim.ups.id);
                const runtime = Math.round(now.runtimeMin * Math.max(20, now.watts) / Math.max(20, sim.ups.watts));
                items.push({ok: runtime >= UPS_MIN_RUNTIME, text: `${nm(lab, sim.ups.id)}: batareya ≈ ${runtime} dəq`,
                    detail: `${nm(lab, sim.ups.id)} bu yüklə cəmi ≈ ${runtime} dəq dayanar — tələb ≥ ${UPS_MIN_RUNTIME} dəq. Yükü azaldın.`});
            }
            return report(items);
        },
    },
    tasks: [
        {id: "heavy", text: "Ağır avadanlığı aşağıya quraşdırın: UPS-01 rəfin dibində (U1–U4), SRV-01 və SRV-02 U12-dən aşağıda", check: {type: "fn", id: "heavy"}, hints: [
            "Rəf yuxarıdan ağır olanda aşa bilər, montaj da çətinləşir. Ən ağır cihazlar ən aşağıda olur.",
            "«Server otağı» görünüşündə stenddəki cihazı RƏF-01-in boş vahidinə sürükləyin. Cihazın çəkisi «Fiziki» tabda görünür: UPS-3K ≈ 31 kq, SRV-2U ≈ 26 kq.",
            "UPS-01 → U1 (2U tutur, U1–U2), SRV-01 → U3, SRV-02 → U5. Hər server 2U-dur.",
        ]},
        {id: "top", text: "Patch panel PP-01 və kommutator SW-01 rəfin yuxarısında (U36–U42) olsun, FW-01 də rəfə quraşdırılsın", check: {type: "fn", id: "top"}, hints: [
            "Bina kabelləri tavandakı lotokdan rəfə yuxarıdan girir — onları qəbul edən panel və kommutator yuxarıda olanda patch kabellər qısa və səliqəli olur.",
            "Ən yuxarı vahid U42-dir. Patch panel və kommutator 1U-luq, qısa (short) cihazlardır; firewall tam dərinlikli 1U-dur.",
            "PP-01 → U42, SW-01 → U41, FW-01 → U39 (ya da U40). Aralarında bir vahid boş qalsa, sonra onu boş panellə bağlayacaqsınız.",
        ]},
        {id: "feeds", text: "İki şaquli PDU-nu 0U yerlərinə bərkidin və fərqli xətlərdən qidalandırın: biri UPS-01 arxasında, digəri birbaşa o biri xətdə; UPS-01 işləsin", check: {type: "fn", id: "feeds"}, hints: [
            "Ehtiyatlı qida iki tam ayrı zəncirdir: xətt → (UPS) → PDU → PSU. Zəncirlər heç bir ortaq elementdə kəsişməməlidir.",
            "Görünüşü «Arxa» və ya «Hər ikisi» edin: 0U PDU rəfin arxa yan dirəyinə sürüklənir (sol və sağ). PDU-nun «Fiziki» tabında giriş xəttini seçmək olar; UPS-in də girişi var, çıxışları isə out1…out8-dir. UPS-in güc düyməsini unutmayın.",
            "UPS-01-in girişi → «Xətt A», UPS-i yandırın; «Qida C13» ilə PDU-A in ↔ UPS-01 out1; PDU-B-nin girişi → «Xətt B». (UPS-i B tərəfinə qoymaq da olar — onda tək PSU-lu cihazlar həmin tərəfdə olmalıdır.)",
        ]},
        {id: "redundant", text: "SRV-01, SRV-02 və FW-01 hər biri iki müstəqil mənbədən qidalansın; SW-01 də işləsin — hamısını yandırın", check: {type: "fn", id: "redundant"}, hints: [
            "İki qida bloku (PSU) yalnız fərqli PDU-lara və fərqli xətlərə taxılanda ehtiyat sayılır. Eyni PDU-ya taxılmış iki PSU — bir nasazlıqda ikisi birlikdə sönür.",
            "Cihazın «Fiziki» tabında hər PSU-nun mənbəyi yazılır: «PDU-A → UPS-01 → Xətt A» kimi. Ehtiyat düzgündürsə orada «Ehtiyatlı qida» qeydi çıxır.",
            "Hər ikiqat cihazda psu1 → PDU-A çıxışı, psu2 → PDU-B çıxışı (Qida C13). SW-01-in tək psu1-i A xəttinin kəsilməsindən qorunan PDU-ya (UPS arxasındakına) gedir. Sonra güc düymələri.",
        ]},
        {id: "airflow", text: "Rəf qəbul aktından keçsin: yük hər PDU/UPS-də ≤ 80 %, ağır cihazlar aşağıda, avadanlıq arasındakı boşluqlar boş panellə bağlı", check: {type: "fn", id: "airflow"}, hints: [
            "Serverlər havanı öndən sorub arxadan isti çıxarır. Rəfin önündə açıq vahid qalanda isti hava həmin deşikdən geri qayıdıb yenidən içəri sorulur.",
            "Yuxarıdakı HUD panelində rəfin giriş temperaturu və PDU/UPS yükü görünür; «Server otağı» alətlər zolağında boş panel (blanking) taxmaq düyməsi var.",
            "Alətlər zolağında «Boşluqları bağla» əmri bütün aralıq vahidlərə boş panel taxır. Yükü PDU/UPS-in «Fiziki» tabında yoxlayın: 80 %-dən aşağı olmalıdır.",
        ]},
        {id: "drill", text: "Təlim: A xətti kəsiləndə heç bir cihaz sönməsin, PDU/UPS yükü limitdə qalsın və UPS ən azı 15 dəqiqə dayansın", check: {type: "fn", id: "drill"}, hints: [
            "Hər cihaz üçün soruşun: «A xətti sönsə, bu cihaza hansı yoldan elektrik gələcək?» Yol ya B xəttindən, ya da UPS batareyasından keçməlidir.",
            "Tək PSU-lu cihazların (SW-01) yolu bir dənədir — o yol A xəttinə UPS-siz bağlıdırsa, təlimdə sönəcək. UPS-in «Fiziki» tabında batareya ehtiyatı (dəqiqə) yazılır.",
            "Özünüz sınayın: UPS-01-in (və ya A xəttindəki PDU-nun) girişini «Qoşulmayıb» edin — HUD-da UPS batareyaya keçməli, bütün LED-lər yaşıl qalmalıdır. Sonra girişi «Xətt A»-ya qaytarın.",
        ]},
    ],
    solution: {
        summary: "Aşağıdan yuxarı montaj, sonra qida zəncirləri (xətt → UPS → PDU → PSU), sonra hava axını, sonda «xətt sönsə nə olar?» sınağı.",
        steps: [
            {text: "Montaj: UPS-01 → U1, SRV-01 → U3, SRV-02 → U5 (ağır cihazlar aşağıda); PP-01 → U42, SW-01 → U41, FW-01 → U39."},
            {text: "PDU-A-nı rəfin arxa sol dirəyinə (0U, sol), PDU-B-ni sağ dirəyinə (0U, sağ) bərkidin."},
            {text: "UPS-01-in «Fiziki» tabında girişi «Xətt A» seçin və güc düyməsini basın. «Qida C13» ilə PDU-A in ↔ UPS-01 out1. PDU-B-nin girişi → «Xətt B».", note: "Tez-tez kəsilən A xətti UPS-in arxasındadır: A sönəndə PDU-A batareyadan işləməyə davam edir."},
            {text: "«Qida C13» kabelləri: SRV-01 psu1 → PDU-A out1, psu2 → PDU-B out1; SRV-02 psu1 → PDU-A out2, psu2 → PDU-B out2; FW-01 psu1 → PDU-A out3, psu2 → PDU-B out3; SW-01 psu1 → PDU-A out4."},
            {text: "SRV-01, SRV-02, FW-01 və SW-01-i yandırın. Hər birinin «Fiziki» tabında «Ehtiyatlı qida» qeydini yoxlayın.", note: "Serverlərdə hələ ƏS yoxdur — ekranda «No bootable device» normaldır; burada yalnız qida yoxlanılır."},
            {text: "«Server otağı» alətlər zolağında «Boşluqları bağla» — U7–U38 arası boş panellərlə bağlanır. HUD-da giriş havası ≤ 27 °C, PDU və UPS yükü 80 %-dən aşağıdır."},
            {text: "Təlim: UPS-01-in girişini «Qoşulmayıb» edin (A xəttinin kəsilməsini təqlid edir). HUD: «UPS-01 batareyadan işləyir», bütün cihazlar yaşıl. Girişi yenidən «Xətt A»-ya qaytarın.", note: "Kommutatorun CLI-sində də görünür ki, qida kəsilməsi onu yenidən yükləməyib:", dev: "sw1", cli: ["enable", "show version", "show logging"]},
        ],
        why: "Ehtiyatlı qidanın mənası budur: istənilən TƏK element (xətt, UPS, PDU, PSU) sıradan çıxanda yük o biri müstəqil zəncirdə qalır. İki PSU eyni PDU-dadırsa, ehtiyat yalnız kağız üzərindədir. Tək PSU-lu cihaz ehtiyatsızdır — onu ən etibarlı (UPS-li) zəncirə taxırlar. Ağır cihazlar aşağıda rəfin aşmasının qarşısını alır, boş panellər isə isti havanın qısa dövrə ilə geri sorulmasını kəsir.",
    },
    solve(lab) {
        const P = lab.physical;
        P.mount(UPS, RACK, 1); P.mount("srv1", RACK, 3); P.mount("srv2", RACK, 5);
        P.mount("pp1", RACK, 42); P.mount("sw1", RACK, 41); P.mount("fw1", RACK, 39);
        P.mount("pdua", RACK, 0, {side: "left"}); P.mount("pdub", RACK, 0, {side: "right"});
        P.setFeed(UPS, "A");
        P.setPower(UPS, true);
        lab.connect({dev: "pdua", port: "in"}, {dev: UPS, port: "out1"}, "power-c13");
        P.setFeed("pdub", "B");
        ["srv1", "srv2", "fw1"].forEach((id, i) => {
            lab.connect({dev: id, port: "psu1"}, {dev: "pdua", port: `out${i + 1}`}, "power-c13");
            lab.connect({dev: id, port: "psu2"}, {dev: "pdub", port: `out${i + 1}`}, "power-c13");
        });
        lab.connect({dev: "sw1", port: "psu1"}, {dev: "pdua", port: "out4"}, "power-c13");
        for (const id of [...DUAL, ...SINGLE]) P.setPower(id, true);
        P.fillBlanks(RACK);
        P.setFeed(UPS, null);                      // təlim: A xətti «kəsildi» — UPS batareyaya keçir
        P.recompute();
        P.setFeed(UPS, "A");                       // xətt qayıtdı
        lab.changed("power");
    },
    learn: [
        "Rack vahidi (U) — 44,45 mm. 42U rəfdə U1 ən aşağı, U42 ən yuxarı vahiddir; 2U server iki vahid tutur.",
        "0U PDU — rəfin arxa yan dirəyinə bərkidilən şaquli qida paylayıcısı: U tutmur, çıxışları serverlərin PSU-larına yaxındır.",
        "A/B qida — iki müstəqil zəncir (xətt → UPS → PDU → PSU). İkiqat PSU yalnız fərqli zəncirlərə taxılanda ehtiyatlıdır (N+N).",
        "UPS — fasiləsiz qida mənbəyi: xətt kəsiləndə yükü batareyadan saxlayır. Ehtiyat müddəti yükdən asılıdır: yük ikiqat artanda müddət təxminən yarıya enir.",
        "Qida büdcəsi — PDU/UPS-in davamlı yükünü 80 %-dən yuxarı qaldırmırlar: bir PSU və ya xətt sönəndə yük o biri tərəfə keçir.",
        "Ağırlıq mərkəzi — UPS və serverlər aşağıda: rəf aşmır, montajda adam yükü başı üzərinə qaldırmır.",
        "Boş panel (blanking) — boş ön vahidi bağlayır: isti hava arxadan önə qayıtmır, giriş havası ≤ 27 °C qalır.",
    ],
    cheats: [
        {cmd: "U1 / U42", text: "Rəfin ən aşağı / ən yuxarı vahidi: ağır avadanlıq aşağı, patch panel yuxarı"},
        {cmd: "0U sol / sağ", text: "Şaquli PDU-ların yeri: rəfin arxa yan dirəkləri"},
        {cmd: "Xətt A → UPS → PDU-A", text: "Tez-tez kəsilən xətti UPS-in arxasına qoyun"},
        {cmd: "psu1 → PDU-A, psu2 → PDU-B", text: "İkiqat qida bloklarının düzgün paylanması"},
        {cmd: "Fiziki tab → Qida", text: "Hər PSU-nun mənbəyi, yük (Vt) və «Ehtiyatlı qida» qeydi"},
        {cmd: "HUD → Qida", text: "A/B xətlərinin və UPS-in yükü, batareya faizi və dəqiqəsi"},
        {cmd: "Boşluqları bağla", text: "Aralıq boş vahidlərə boş panellər (blanking) taxır"},
        {cmd: "UPS girişi → Qoşulmayıb", text: "Xətt kəsilməsini təqlid edir: UPS batareyaya keçməlidir"},
        {cmd: "show version", text: "Kommutatorun iş vaxtı (uptime): qida kəsilməsi onu yenidən yükləyibmi?"},
        {cmd: "show logging", text: "Kommutatorun hadisə jurnalı"},
    ],
};
