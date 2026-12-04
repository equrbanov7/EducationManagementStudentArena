// İT laboratoriyası · «Kabellər, portlar və transiverlər» (səviyyə 1–2, şəbəkə / fiziki qat).
// Bütün avadanlıq rəflərdə və otaqlardadır (qida rejimi sadə). Tələbə yeni kommutatoru konsoldan ilk dəfə sazlayır,
// binalar arası 1,2 km optikanı düzgün lif + modulla çəkir, nüvə ↔ server 10G DAC qoyur, ofis kompüterlərini
// struktur kabel sistemi (patch panel → divar rozetkası) ilə qoşur və kabelləri etiketləyir.
// Cihaz id-ləri build()-də sabitdir; yoxlamalar `fns` ilə dostcasına izah verir.
const FIBER_M = 1200, NEW_NAME = "SW-BINA-B";
const OFFICE = [["pc101", "wp101"], ["pc102", "wp102"]];
const dev = (lab, id) => lab.world.devices[id];
const nm = (lab, id) => dev(lab, id)?.name || id;
const cableTitle = (lab, key) => lab.cables[key]?.title || key;

function report(items) {
    const bad = items.find(i => !i.ok);
    return {ok: !bad, detail: bad ? bad.detail || bad.text : "", items};
}

/** a və b cihazları arasında birbaşa kabellər (istənilən portlar). */
function direct(lab, a, b) {
    return Object.values(lab.world.links).filter(l => (l.a.dev === a && l.b.dev === b) || (l.a.dev === b && l.b.dev === a));
}
const endOn = (link, devId) => (link.a.dev === devId ? link.a : link.b);
const portOn = (lab, link, devId) => { const e = endOn(link, devId); return dev(lab, devId).ports.find(p => p.id === e.port); };

/** Linkin vəziyyəti AZ dilində: fiziki qatın tapdığı problem + mühərrikin səbəbi. */
function linkWhy(lab, link) {
    const st = lab.engine.linkState(link.id);
    if (st.up) return "";
    const issue = lab.physical.cableIssues(link.id)[0];
    return issue ? lab.physical.issueText(issue) : st.detail || "link qalxmayıb";
}

function labelItem(lab, links, what) {
    const bare = links.filter(l => String(l.label || "").trim().length < 3);
    return {ok: links.length > 0 && !bare.length, text: `${what}: etiket`,
        detail: !links.length ? `${what}: kabel hələ çəkilməyib.` : `${what}: ${bare.length} kabeldə etiket yoxdur — kabelə klikləyin və «Etiket» sahəsinə hər iki ucu yazın (məs. «CORE Gi0/1 ↔ PP-A1/01»).`};
}

export default {
    id: "it_cabling",
    title: "Kabellər, portlar və transiverlər",
    goal: "Yeni kommutatoru konsoldan sazlayın, binaları düzgün optika ilə birləşdirin, serveri DAC ilə 10G-yə qoşun, ofisi patch panel və divar rozetkaları üzərindən kabelləyin və bütün kabelləri etiketləyin.",
    level: 2, minutes: 30, track: "network", mode: "build", startView: "room",
    brief: [
        "Mingəçevirdəki «Kür Texnoloji Kolleci»nin kampusu genişlənir: kitabxana yeni B binasına köçüb. B binasının kommutasiya şkafında (RƏF-B) qutudan təzə çıxmış SW-B1 kommutatoru quraşdırılıb, amma hələ heç vaxt sazlanmayıb — onun nə IP ünvanı, nə də adı var.",
        "A binasındakı serverxanada nüvə kommutatoru CORE-A, virtualizasiya serveri SRV-VM01 və patch panel PP-A1 durur. Binalar arası kanalizasiyadan optik kabel trassası keçir: ölçmə aktına görə uzunluğu 1200 m-dir. Anbarda çoxmodlu və təkmodlu lif, müxtəlif SFP/SFP+ modulları, DAC, düz və çarpaz Cat6 kabellər var — hamısı uyğun deyil.",
        "Podratçı 101 və 102 saylı otaqların divar rozetkalarından PP-A1 panelinə üfüqi kabelləri artıq çəkib və etiketləyib. Sizdən qalan işdir: aktiv avadanlığı düzgün kabel və transiverlərlə birləşdirmək və şəbəkə jurnalının tələb etdiyi kimi hər kabeli iki ucundan etiketləmək. Şəbəkə rəhbəri Kamran müəllim işi kabel jurnalına görə qəbul edəcək.",
    ],
    inventory: [{model: "sw-8", count: 1}],
    build(lab) {
        lab.rack("ra", {name: "RƏF-A (A binası)", units: 42});
        lab.rack("rb", {name: "RƏF-B (B binası)", units: 24});
        const put = (model, id, name, rack, u, extra = {}) => {
            lab.add(model, {id, name, ...extra});
            if (rack) lab.physical.mount(id, rack, u);
            if (model !== "pp-24" && model !== "wallport") lab.physical.setPower(id, true);
        };
        put("pp-24", "ppa", "PP-A1", "ra", 42);
        put("sw-l3-24x", "core", "CORE-A", "ra", 40);
        put("srv-2u", "srv", "SRV-VM01", "ra", 10);
        put("sw-24g", "swb", "SW-B1", "rb", 20, {cfg: {hostname: "Switch"}});
        for (const [pc, wp] of OFFICE) {
            const room = pc.slice(2);
            put("wallport", wp, `WP-${room}`, null, null);
            put("pc", pc, `PC-${room}`, null, null);
            lab.connect({dev: "ppa", port: `R${room.slice(2)}`}, {dev: wp, port: "R1"}, "cat6", {len: room === "101" ? 38 : 44, label: `PP-A1/0${room.slice(2)} ↔ OTAQ ${room}`});
        }
        put("laptop", "nb", "NB-ADMIN", null, null);
        lab.log("A və B binaları hazırdır: SW-B1 zavod vəziyyətindədir, üfüqi kabellər (PP-A1 ↔ divar rozetkaları) çəkilib.");
    },
    fns: {
        console(lab) {
            const cl = direct(lab, "nb", "swb").find(l => portOn(lab, l, "swb")?.media === "console");
            const sw = dev(lab, "swb");
            const items = [
                {ok: !!cl && cl.cable === "console", text: "NB-ADMIN ↔ SW-B1 konsol kabeli",
                    detail: !cl ? "Noutbukun USB/serial portunu (usb0) SW-B1-in CONSOLE portuna konsol (rollover) kabeli ilə qoşun." : `Konsol portuna «${cableTitle(lab, cl.cable)}» taxılıb — burada yalnız konsol (rollover) kabeli işləyir.`},
                {ok: !!cl && lab.engine.linkState(cl.id).up, text: "Serial xətt işləyir", detail: cl ? `Serial xətt qalxmayıb: ${linkWhy(lab, cl) || "noutbuku və kommutatoru yandırın"}.` : ""},
                {ok: sw.cfg.hostname === NEW_NAME, text: `hostname ${NEW_NAME}`, detail: `SW-B1-in adı hələ «${sw.cfg.hostname}»-dir: konsoldan «hostname ${NEW_NAME}» yazın.`},
                {ok: sw.nv?.startup?.cfg?.hostname === NEW_NAME, text: "Konfiqurasiya yadda saxlanıb", detail: "Ad dəyişib, amma startup-config-ə yazılmayıb — qida kəsilsə itəcək. «write memory» edin."},
            ];
            return report(items);
        },
        fiber(lab) {
            const links = direct(lab, "core", "swb");
            if (!links.length) return {ok: false, detail: "CORE-A ilə SW-B1 arasında hələ kabel yoxdur. Binalar arası trassa optik kabel tələb edir."};
            const link = links.find(l => l.cable === "fiber-sm") || links[0];
            const a = portOn(lab, link, "core"), b = portOn(lab, link, "swb");
            const sfpOf = p => (p?.sfp ? lab.sfps[p.sfp] : null);
            const items = [
                {ok: link.cable === "fiber-sm", text: "Lif növü: təkmodlu (SM)",
                    detail: link.cable === "fiber-mm" ? "Çoxmodlu (MM) lif 1200 m üçün yaramır: 1G SX OM3-də ≈ 550 m-ə, 10G SR ≈ 300 m-ə qədər işləyir. Binalar arası trassaya təkmodlu (SM) lif lazımdır." : `«${cableTitle(lab, link.cable)}» binalar arası 1200 m üçün yaramır — təkmodlu optik lif lazımdır.`},
                {ok: link.len >= FIBER_M, text: `Uzunluq jurnalda: ${String(link.len).replace(".", ",")} m`,
                    detail: `Kabel jurnalında uzunluq ${String(link.len).replace(".", ",")} m yazılıb, ölçmə aktında isə ${FIBER_M} m. Kabelə klikləyin və «Uzunluq, m» sahəsinə ${FIBER_M} yazın.`},
                {ok: [a, b].every(p => sfpOf(p)?.fiber === "sm"), text: "Hər iki ucda təkmodlu (LX/LR) modul",
                    detail: `Modullar: CORE-A ${a?.id} — ${sfpOf(a)?.title || "yoxdur"}, SW-B1 ${b?.id} — ${sfpOf(b)?.title || "yoxdur"}. SM lif üçün hər iki uca təkmodlu modul taxılmalıdır.`},
                {ok: lab.engine.linkState(link.id).up, text: "Link qalxıb", detail: `Link qalxmayıb: ${linkWhy(lab, link)}`},
            ];
            return report(items);
        },
        dac(lab) {
            const links = direct(lab, "core", "srv");
            if (!links.length) return {ok: false, detail: "CORE-A ilə SRV-VM01 arasında kabel yoxdur. Serverin 10G portları ens1f0/ens1f1, nüvədəki 10G portlar Te0/1–Te0/4-dür."};
            const link = links.find(l => l.cable === "dac") || links[0];
            const st = lab.engine.linkState(link.id);
            const issue = lab.physical.cableIssues(link.id)[0];
            const caged = ["core", "srv"].some(id => portOn(lab, link, id)?.sfp);
            return report([
                {ok: link.cable === "dac", text: "DAC kabeli", detail: `Kabel: «${cableTitle(lab, link.cable)}». Eyni rəf daxilində 10G üçün tapşırıq DAC (SFP+ birbaşa mis) tələb edir — modul almaq lazım deyil, ucuz və etibarlıdır.`},
                {ok: !issue, text: "Fiziki uyğunluq", detail: issue ? `${lab.physical.issueText(issue)}${caged ? " DAC-ın ucluğu özü moduldur — yuvadakı SFP modulunu çıxarın." : ""}` : ""},
                {ok: st.up, text: "Link qalxıb", detail: `Link qalxmayıb: ${linkWhy(lab, link)}`},
                {ok: st.up && st.speed >= 10000, text: "Sürət 10 Gbit/s", detail: "Link 10 Gbit/s-də deyil — DAC yalnız SFP+ (10G) yuvaları arasında işləyir."},
            ]);
        },
        office(lab) {
            const items = [];
            for (const [pc, wp] of OFFICE) {
                const tr = lab.physical.trace(pc, "eth0"), name = nm(lab, pc);
                const links = tr.links.map(id => lab.world.links[id]);
                const viaWall = tr.via.some(v => v.dev === wp), viaPanel = tr.via.some(v => v.dev === "ppa");
                const odd = links.find(l => l.cable !== "cat6");
                let detail = "";
                if (!links.length) detail = `${name}: eth0 portuna kabel taxılmayıb — kompüteri öz divar rozetkasına (${nm(lab, wp)}) qoşun.`;
                else if (!viaWall) detail = `${name} öz divar rozetkasına (${nm(lab, wp)}) qoşulmayıb.`;
                else if (!viaPanel || !tr.end) detail = `${name}: kanal PP-A1-də bitir — panelin ön portundan CORE-A-ya patch kabel çəkin (rozetka R-portu ilə eyni nömrəli ön port).`;
                else if (tr.end.dev !== "core") detail = `${name}: kanal ${nm(lab, tr.end.dev)}-də bitir, CORE-A-da yox.`;
                else if (odd) detail = `${name}: kanalda «${cableTitle(lab, odd.cable)}» var — struktur kabel sistemində patch kabellər düz (T568B ↔ T568B) Cat6 olur. Müasir portlar auto-MDIX-dir, amma standart düz kabeldir.`;
                else if (!lab.engine.portState(pc, "eth0").up) detail = `${name}: link qalxmayıb — ${tr.issues.map(c => lab.physical.issueText(c))[0] || "port söndürülüb və ya cihaz sönülüdür"}`;
                items.push({ok: !detail, text: `${name} → ${nm(lab, wp)} → PP-A1 → CORE-A`, detail});
            }
            return report(items);
        },
        labels(lab) {
            const pick = (a, b) => direct(lab, a, b).filter(l => l.cable !== "console");
            const items = [labelItem(lab, pick("core", "srv"), "CORE-A ↔ SRV-VM01"), labelItem(lab, pick("core", "swb"), "CORE-A ↔ SW-B1")];
            for (const [pc] of OFFICE) items.push(labelItem(lab, lab.physical.trace(pc, "eth0").links.map(id => lab.world.links[id]), `${nm(lab, pc)} kanalı`));
            return report(items);
        },
    },
    tasks: [
        {id: "console", text: "Yeni SW-B1-i NB-ADMIN noutbukundan konsol ilə sazlayın: adı SW-BINA-B olsun və konfiqurasiya yadda saxlanılsın", check: {type: "fn", id: "console"}, hints: [
            "IP ünvanı olmayan yeni cihaza şəbəkədən girmək olmur — ilk sazlama «zolaqdankənar» (out-of-band) konsol portundan aparılır.",
            "Kabel siyahısında «Konsol kabeli (rollover)» var: bir ucu noutbukun usb0 portuna, o biri SW-B1-in CONSOLE portuna. Sonra noutbukun əmr sətrində «console» əmri serial xətti açır.",
            "NB-ADMIN: console → enable → configure terminal → hostname SW-BINA-B → end → write memory. «~.» serial xətti bağlayır.",
        ]},
        {id: "fiber", text: "CORE-A ilə SW-B1-i binalar arası 1200 m-lik optik trassa ilə birləşdirin: düzgün lif, hər iki ucda uyğun modul, kabel jurnalında real uzunluq", check: {type: "fn", id: "fiber"}, hints: [
            "Lif növünü məsafə seçir: çoxmodlu (MM) bir neçə yüz metrə, təkmodlu (SM) kilometrlərə çatır. Modul (transiver) lifin növünə və portun sürətinə uyğun olmalıdır.",
            "SW-B1-in uplink yuvaları Gi0/25–28 1G SFP-dir — SFP+ (10G) modulu orada işləməz. CORE-A-nın Te0/x yuvaları SFP+-dır, 1G SFP-ni də qəbul edir. İki uc eyni sürətdə olmalıdır.",
            "Hər iki tərəfə «SFP 1G LX (təkmodlu)» taxın: CORE-A Te0/2 və SW-B1 Gi0/25. «Optik kabel, təkmodlu (SM)» ilə birləşdirin, sonra kabelə klikləyib uzunluğu 1200 m yazın.",
        ]},
        {id: "dac", text: "SRV-VM01-in 10G portunu CORE-A-nın 10G portuna DAC kabeli ilə qoşun — link 10 Gbit/s-də qalxsın", check: {type: "fn", id: "dac"}, hints: [
            "Eyni rəfdə bir neçə metrlik 10G əlaqə üçün ən sadə həll DAC-dır: uclarında modul hazır olan mis kabel.",
            "Serverin arxasında iki SFP+ portu var (ens1f0, ens1f1), CORE-A-da Te0/1–Te0/4. DAC-ı taxmazdan əvvəl yuva boş olmalıdır — içində SFP modulu varsa, çıxarın.",
            "«DAC kabel» seçin: CORE-A Te0/1 ↔ SRV-VM01 ens1f0. DAC ≤ 5 m-dir və 1G SFP yuvasına taxılmır.",
        ]},
        {id: "office", text: "PC-101 və PC-102 öz divar rozetkaları və PP-A1 paneli üzərindən CORE-A-ya qoşulsun (düz Cat6 patch kabellərlə), linklər qalxsın", check: {type: "fn", id: "office"}, hints: [
            "Struktur kabel sistemi: kompüter → (patch kabel) → divar rozetkası → (divardakı üfüqi kabel) → patch panelin arxası → panelin önü → (patch kabel) → kommutator.",
            "Üfüqi kabellər artıq çəkilib: PP-A1 R1 ↔ WP-101, R2 ↔ WP-102. Panelin arxa R1 portu ön «1» portuna keçir. Kabelin popover-ində kanalın tam yolu və uzunluğu görünür (mis kanal ≤ 100 m).",
            "Cat6 (düz): PC-101 eth0 ↔ WP-101 «1», PC-102 eth0 ↔ WP-102 «1», PP-A1 «1» ↔ CORE-A Gi0/1, PP-A1 «2» ↔ CORE-A Gi0/2. Çarpaz kabel işləsə də standarta uyğun deyil.",
        ]},
        {id: "labels", text: "Kabel jurnalı: DAC, optika və hər iki ofis kanalındakı bütün kabellər etiketlənsin", check: {type: "fn", id: "labels"}, hints: [
            "Etiketsiz kabel bir ildən sonra «kimsə bilmir hara gedir» kabelinə çevrilir. Etiket hər iki ucu adlandırır: haradan → haraya.",
            "Kabelə klikləyəndə açılan pəncərədə «Etiket» sahəsi var (28 simvola qədər). Ofis kanalının ortasındakı üfüqi kabellər podratçı tərəfindən artıq etiketlənib.",
            "Nümunə: «CORE Te0/1 ↔ VM01 f0», «CORE Te0/2 ↔ SWB1 Gi0/25», «CORE Gi0/1 ↔ PP-A1/01», «WP-101 ↔ PC-101» və s.",
        ]},
    ],
    solution: {
        summary: "Hər əlaqə üçün əvvəl fiziki mühit (məsafə → lif/mis, port növü → modul), sonra kabel, sonra jurnal: uzunluq və etiket.",
        steps: [
            {text: "Konsol: «Konsol kabeli (rollover)» ilə NB-ADMIN usb0 ↔ SW-B1 CONSOLE. NB-ADMIN-in əmr sətrində serial xətti açın və kommutatoru sazlayın:", dev: "nb", cli: ["console", "enable", "configure terminal", "hostname SW-BINA-B", "end", "write memory", "~."]},
            {text: "Optika: CORE-A Te0/2 və SW-B1 Gi0/25 yuvalarına «SFP 1G LX (təkmodlu, 1310 nm)» taxın. «Optik kabel, təkmodlu (SM)» ilə birləşdirin, kabelin pəncərəsində uzunluq: 1200 m.", note: "MM lif + SX modul 1200 m-də işləməz (too long); SFP+ LR modulu SW-B1-in 1G SFP yuvasına uyğun deyil."},
            {text: "DAC: «DAC kabel» ilə CORE-A Te0/1 ↔ SRV-VM01 ens1f0 (yuvalar boş olmalıdır — DAC-ın ucluğu özü moduldur)."},
            {text: "Ofis: düz Cat6 ilə PC-101 eth0 ↔ WP-101 «1», PC-102 eth0 ↔ WP-102 «1», PP-A1 «1» ↔ CORE-A Gi0/1, PP-A1 «2» ↔ CORE-A Gi0/2."},
            {text: "Etiketlər: hər yeni kabelin pəncərəsində «Etiket» sahəsinə iki ucu yazın — «CORE Te0/1 ↔ VM01 f0», «CORE Te0/2 ↔ SWB1 Gi0/25», «CORE Gi0/1 ↔ PP-A1/01», «WP-101 ↔ PC-101» və s."},
            {text: "Yoxlama: CORE-A-da portların vəziyyəti və qonşular.", dev: "core", cli: ["enable", "show interfaces status", "show interfaces Te0/2", "show lldp neighbors"], note: "Te0/1 10G, Te0/2 1000Mb/s, Gi0/1–2 connected olmalıdır."},
        ],
        why: "Fiziki qatda «işləyir» üç şeyin uyğunluğudur: mühit (lifin növü məsafəyə görə: MM yüzlərlə metr, SM kilometrlər), transiver (lif növü + sürət + yuva: SFP 1G, SFP+ 10G; iki uc eyni olmalıdır) və kabel standartı (struktur sistemdə düz Cat6, kanal ≤ 100 m). Konsol isə IP-si olmayan cihazın yeganə qapısıdır. Etiket və uzunluq jurnalı nasazlığı dəqiqələrlə tapmağa imkan verir.",
    },
    solve(lab) {
        const P = lab.physical;
        lab.connect({dev: "nb", port: "usb0"}, {dev: "swb", port: "console"}, "console");
        lab.run("nb", ["console", "enable", "configure terminal", `hostname ${NEW_NAME}`, "end", "write memory", "~."]);
        P.insertSfp("core", "Te0/2", "sfp-lx");
        P.insertSfp("swb", "Gi0/25", "sfp-lx");
        const fiber = lab.connect({dev: "core", port: "Te0/2"}, {dev: "swb", port: "Gi0/25"}, "fiber-sm", {len: 5});
        P.setLength(fiber.link.id, FIBER_M);
        P.setLabel(fiber.link.id, "CORE Te0/2 ↔ SWB1 Gi0/25");
        const dac = lab.connect({dev: "core", port: "Te0/1"}, {dev: "srv", port: "ens1f0"}, "dac", {len: 1.5});
        P.setLabel(dac.link.id, "CORE Te0/1 ↔ VM01 f0");
        OFFICE.forEach(([pc, wp], i) => {
            const n = i + 1, room = pc.slice(2);
            const work = lab.connect({dev: pc, port: "eth0"}, {dev: wp, port: "1"}, "cat6", {len: 3});
            P.setLabel(work.link.id, `WP-${room} ↔ PC-${room}`);
            const patch = lab.connect({dev: "ppa", port: String(n)}, {dev: "core", port: `Gi0/${n}`}, "cat6", {len: 1});
            P.setLabel(patch.link.id, `CORE Gi0/${n} ↔ PP-A1/0${n}`);
        });
        lab.changed("cable");
    },
    learn: [
        "Konsol portu — cihazın «zolaqdankənar» girişi: IP ünvanı, şəbəkə və parol olmadan da işləyir. Rollover kabeli, 9600 baud, 8N1.",
        "Çoxmodlu lif (MM, OM3/OM4) — qısa məsafələr: 1G SX ≈ 550 m, 10G SR ≈ 300 m. Təkmodlu lif (SM) — 1G LX / 10G LR 10 km-ə qədər.",
        "SFP / SFP+ — dəyişdirilə bilən transiver: SFP 1G, SFP+ 10G. SFP+ yuvası adətən 1G SFP-ni də qəbul edir, əksi olmur. Linkin iki ucu eyni lif növü və sürətdə olmalıdır.",
        "DAC — uclarında hazır SFP+ modulu olan mis kabel: rəf daxilində 10G üçün ucuz və az enerji yeyən həll, ≤ 5 m.",
        "Struktur kabel sistemi — kommutator → patch panel (ön) → üfüqi kabel (arxa → divar) → rozetka → kompüter. Mis kanal patch kabellər daxil ≤ 100 m.",
        "Düz və çarpaz kabel — müasir portlar auto-MDIX ilə hər ikisində işləyir, amma standart patch kabel düzdür (T568B ↔ T568B).",
        "Etiketləmə — hər kabelin iki ucunda eyni etiket: haradan → haraya. Kabel jurnalında uzunluq və növ də yazılır.",
    ],
    cheats: [
        {cmd: "console", text: "Noutbukda: konsol kabelindəki serial xətti açır (COM3)"},
        {cmd: "~.", text: "Serial xətti bağlayır, noutbukun əmr sətrinə qayıdır"},
        {cmd: "hostname SW-BINA-B", text: "Cihazın adını dəyişir (configure terminal rejimində)"},
        {cmd: "write memory", text: "Konfiqurasiyanı startup-config-ə yazır — qida kəsiləndə itməsin"},
        {cmd: "show interfaces status", text: "Portlar: connected / notconnect / err-disabled, sürət, növ"},
        {cmd: "show interfaces Te0/2", text: "Portun ətraflı vəziyyəti: media növü, sürət, xətalar"},
        {cmd: "show inventory", text: "Cihazdakı modullar (transiverlər) siyahısı"},
        {cmd: "show lldp neighbors", text: "Kabelin o biri ucunda hansı cihaz və port var"},
        {cmd: "SFP 1G LX / SFP+ 10G LR", text: "Təkmodlu lif üçün modullar (1310 nm)"},
        {cmd: "SFP 1G SX / SFP+ 10G SR", text: "Çoxmodlu lif üçün modullar (850 nm)"},
    ],
};
