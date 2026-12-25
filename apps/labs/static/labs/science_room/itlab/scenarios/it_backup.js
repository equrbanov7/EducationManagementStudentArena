// İT laboratoriyası · «Ehtiyat nüsxə: 3-2-1 qaydası və bərpa təlimi» (səviyyə 2, server).
// Arxiv serverində disk xarab olub, bir reyestr pozulub, «ehtiyat nüsxə» isə eyni serverin öz diskində saxlanılır.
// Tələbə massivi bərpa edir, pozulmuş faylı köhnə nüsxədən qaytarır, iki yerə (yerli və uzaq) nüsxə qurur, onu
// avtomatlaşdırır və axırda uzaq nüsxədən bərpanı sınaqdan keçirir.
const SRV = "srv", NAS = "nas", FAR = "far", PC = "pcit";
const IP = {[SRV]: "10.70.10.10", [NAS]: "10.70.10.20", [FAR]: "10.80.10.10", [PC]: "10.70.10.50"};
const NAME = {[SRV]: "SRV-ARXIV", [NAS]: "NAS-OFIS", [FAR]: "SRV-UZAQ"};
const TO = {[NAS]: "NAS-OFIS-ə", [FAR]: "SRV-UZAQ-a"};
const PASS = "Arxiv2026lab", BUSER = "nusxe", BPASS = "Nusxe2026lab";
const DATA = "/srv/arxiv", HOME = `/home/${BUSER}`, COPY = `${HOME}/arxiv`, SNAP = `${HOME}/noyabr`, DRILL = "/root/sinaq", CRON = "/etc/cron.d/nusxe", OLD = "/var/backups/arxiv";
const KEY = "ssh-ed25519 AAAAC3LabArxivServerRootKey2026 root@srv-arxiv", FAILED_BAY = 1;
const BROKEN = "reyestr/2025.csv", LIVE = "reyestr/2026.csv";

const csv = (...list) => ["nomre;tarix;muraciet;vereq", ...list].join("\n") + "\n";
const Y2025 = csv("2025-001;14.01.2025;Torpaq aktı;12", "2025-002;03.03.2025;Tikinti icazəsi;28", "2025-003;19.06.2025;Ev kitabı;4", "2025-004;22.10.2025;Torpaq aktı;9");
const R2026 = ["2026-001;11.02.2026;Ev kitabı;6", "2026-002;27.05.2026;Tikinti icazəsi;31", "2026-003;16.11.2026;Torpaq aktı;8", "2026-004;08.12.2026;Tikinti icazəsi;17"];
const GUIDE = "Arxiv otağı: 14. Oxu zalı: B.e.–Cümə, 10:00–17:00.\n", SCAN = "Skan növbəsi, dekabr: 2026-003, 2026-004\n";
const NOW = {"qeydler/oxu-zali.txt": GUIDE, "qeydler/skan-dekabr.txt": SCAN, [BROKEN]: "nomre;tarix;mur??#@@#?!\n", [LIVE]: csv(...R2026)};
const NOVEMBER = {"qeydler/oxu-zali.txt": GUIDE, [BROKEN]: Y2025, [LIVE]: csv(...R2026.slice(0, 2))};

const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (ok, text, detail = text, ping) => ({ok: !!ok, text, detail: ok ? "" : detail, ...(ping && !ok ? {ping} : {})});
const files = (lab, id) => lab.dev(id)?.os?.files || {};
/** Qovluğun faylları: {nisbi yol: mətn}. */
const tree = (lab, id, dir) => Object.fromEntries(Object.entries(files(lab, id)).filter(([p]) => p.startsWith(`${dir}/`)).map(([p, t]) => [p.slice(dir.length + 1), t]));

/** Nüsxə mənbə ilə eynidirmi. → "" | izah */
function gap(lab, id, dir) {
    const want = tree(lab, SRV, DATA), got = tree(lab, id, dir), names = Object.keys(want);
    if (!Object.keys(got).length) return `${NAME[id]}: ${dir} qovluğunda heç bir fayl yoxdur.`;
    if (!names.length) return `${DATA} boşdur: müqayisə etməyə fayl yoxdur.`;
    const missing = names.find(n => !(n in got)), differs = names.find(n => got[n] !== want[n]);
    return missing ? `${NAME[id]}: ${dir}/${missing} yoxdur — nüsxə yarımçıqdır.` : differs ? `${NAME[id]}: ${dir}/${differs} mənbədən fərqlənir — nüsxə köhnədir və ya səhvdir.` : "";
}
function healthy(lab) {
    const now = tree(lab, SRV, DATA), old = now[BROKEN] === Y2025 && now[LIVE] !== NOW[LIVE];
    return item(now[BROKEN] === Y2025 && !old, "Mənbədə bütün fayllar düzgündür", old ? `${DATA}/${LIVE} köhnə variantdır: dekabrın qeydi yoxdur, nüsxə də yarımçıq olar.`
        : `${DATA}/${BROKEN} hələ pozuqdur: belə nüsxə pozuntunu da köçürür. Əvvəl faylı bərpa edin.`);
}
function copyItems(lab, id) {
    const why = gap(lab, id, COPY);
    return [healthy(lab), item(!why, `${NAME[id]}: ${COPY} mənbə ilə eynidir`, why)];
}
const hasKey = (lab, id) => String(files(lab, id)[`${HOME}/.ssh/authorized_keys`] || "").split("\n").some(l => l.trim() === KEY);

/** /etc/cron.d fayllarındakı rsync/scp sətirləri: {night, user, src, dst}. */
function jobs(lab) {
    const rows = Object.entries(files(lab, SRV)).filter(([p]) => p.startsWith("/etc/cron.d/")).flatMap(([, t]) => t.split("\n"));
    return rows.map(row => {
        const m = /^\s*(\d{1,2})\s+(\d{1,2})\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/.exec(row);
        if (!m) return null;
        const words = m[7].trim().split(/\s+/), args = words.slice(1).filter(w => !w.startsWith("-"));
        const daily = m[3] === "*" && m[4] === "*" && (m[5] === "*" || m[5] === "1-7" || m[5] === "0-6");
        return {night: +m[1] < 60 && (+m[2] < 7 || (+m[2] >= 20 && +m[2] < 24)), daily, user: m[6], tool: words[0].split("/").pop(), all: words.some(w => /^-[a-z]*[ar]/.test(w)), src: args[0] || "", dst: args[1] || ""};
    }).filter(Boolean);
}
function jobItem(lab, id) {
    const near = jobs(lab).filter(j => ["rsync", "scp"].includes(j.tool) && j.dst.includes(`@${IP[id]}:`));
    const to = new RegExp(`^${BUSER}@${IP[id].replace(/\./g, "\\.")}:(${HOME}/|~/)?arxiv/?$`), label = `Hər gecə ${TO[id]} nüsxə`;
    if (!near.length) return item(false, label, `${CRON}: ${NAME[id]} (${IP[id]}) üçün rsync sətri yoxdur. Sətrin quruluşu: dəqiqə saat * * * root əmr.`);
    const good = near.find(j => j.night && j.daily && j.user === "root" && j.all && j.src === `${DATA}/` && to.test(j.dst));
    const j = near[0];
    return item(good, label, !j.night || !j.daily ? `${NAME[id]} sətri hər gecə işləməlidir (saat 20–06 arası, son üç ulduz «* * *»).`
        : j.user !== "root" ? `${NAME[id]} sətrində istifadəçi «root» olmalıdır: açar root-dadır.` : !j.all ? `${NAME[id]} sətrində «-a» yoxdur: qovluqların içi köçürülmür.`
            : j.src !== `${DATA}/` ? `Mənbə «${j.src}» yazılıb. Qovluğun içini köçürmək üçün «${DATA}/» (sonda / ilə) yazın.` : `Hədəf «${j.dst}» yanlışdır: ${BUSER}@${IP[id]}:arxiv/ olmalıdır.`);
}

const sync = id => `rsync -av ${DATA}/ ${BUSER}@${IP[id]}:arxiv/`;
const FIX = {
    restore: [`scp -r ${BUSER}@${IP[NAS]}:noyabr /root/`, `diff -r /root/noyabr ${DATA}`, `cp /root/noyabr/${BROKEN} ${DATA}/${BROKEN}`, `cat ${DATA}/${BROKEN}`],
    local: [sync(NAS)],
    wall: ["ufw status numbered", `ufw allow from ${IP[SRV]} to any port 22 proto tcp`],
    far: [`ssh-copy-id ${BUSER}@${IP[FAR]}`, BPASS, sync(FAR)],
    cron: [`write ${CRON} <<EOF`, `0 2 * * * root ${sync(NAS)}`, `30 2 * * * root ${sync(FAR)}`, "EOF", `cat ${CRON}`],
    drill: [`rsync -av ${BUSER}@${IP[FAR]}:arxiv/ ${DRILL}/`, `diff -r ${DRILL} ${DATA}`],
};

export default {
    id: "it_backup",
    title: "Ehtiyat nüsxə: 3-2-1 qaydası və bərpa təlimi",
    goal: "Xarab diski dəyişin, pozulmuş faylı köhnə nüsxədən qaytarın, arxivi iki ayrı yerə köçürün, işi avtomatlaşdırın və bərpanı sınaqdan keçirin.",
    level: 2, minutes: 40, track: "server", mode: "build", startView: "topology",
    brief: [
        `Rayon arxivinin elektron reyestri ${NAME[SRV]} serverindədir (${IP[SRV]}, qovluq ${DATA}). Səhər serverin qabağında qırmızı işıq yanıb, arxivçi də deyir ki, 2025-ci ilin reyestri açılmır: ${BROKEN}.`,
        `İndiyə qədər «ehtiyat nüsxə» hər gecə eyni serverin öz diskinə yazılırdı (${OLD}, cədvəl ${CRON}). Server itsə, nüsxə də itəcək; reyestr isə dünəndən pozuqdur, ona görə bu nüsxədə də açılmır.`,
        `${NAME[NAS]} (${IP[NAS]}) — həmin binadadır; ${SNAP} qovluğunda noyabrın 30-da əl ilə götürülmüş nüsxə var. ${NAME[FAR]} (${IP[FAR]}) — başqa şəhərdəki filialdadır, hələ boşdur.`,
        `Üç serverə giriş: admin, parol ${PASS}, sonra «sudo -i». Nüsxə hesabı (${NAME[NAS]} və ${NAME[FAR]}): ${BUSER}, parol ${BPASS}. ${NAME[SRV]}-in root açarını hələlik yalnız ${NAME[NAS]} tanıyır.`,
        "Qayda 3-2-1: məlumatın üç nüsxəsi, iki ayrı qurğuda, biri başqa yerdə.",
    ],
    inventory: [{model: "pc", count: 1}],
    build(lab) {
        const S = lab.server;
        lab.add("rt-4g", {id: "rta", name: "RT-OFIS", on: true, pos: {x: -60, y: -170}});
        lab.add("rt-4g", {id: "rtb", name: "RT-FILIAL", on: true, pos: {x: 260, y: -170}});
        lab.add("sw-24g", {id: "sw", name: "SW-OFIS", on: true, pos: {x: -60, y: -20}});
        lab.add("srv-1u", {id: SRV, name: NAME[SRV], pos: {x: -240, y: 130}});
        lab.add("srv-1u", {id: NAS, name: NAME[NAS], pos: {x: -60, y: 130}});
        lab.add("pc", {id: PC, name: "PC-IT", on: true, pos: {x: 110, y: 130}});
        lab.add("srv-1u", {id: FAR, name: NAME[FAR], pos: {x: 260, y: 130}});
        lab.connect("rta:Gi0/0", "sw:Gi0/24", "cat6");
        lab.connect("rta:Gi0/1", "rtb:Gi0/1", "cat6", {label: "Filiala xətt"});
        lab.connect(`${SRV}:eno1`, "sw:Gi0/1", "cat6");
        lab.connect(`${NAS}:eno1`, "sw:Gi0/2", "cat6");
        lab.connect(`${PC}:eth0`, "sw:Gi0/3", "cat6");
        lab.connect(`${FAR}:eno1`, "rtb:Gi0/0", "cat6");
        const router = (id, host, lan, wan, net, via) => lab.run(id, ["enable", "configure terminal", `hostname ${host}`, "interface gi0/0", `ip address ${lan} 255.255.255.0`, "no shutdown", "exit",
            "interface gi0/1", `ip address ${wan} 255.255.255.252`, "no shutdown", "exit", `ip route ${net} 255.255.255.0 ${via}`, "end", "write memory"]);
        router("rta", "RT-OFIS", "10.70.10.1", "10.70.99.1", "10.80.10.0", "10.70.99.2");
        router("rtb", "RT-FILIAL", "10.80.10.1", "10.70.99.2", "10.70.10.0", "10.70.99.1");
        lab.pc.setStatic(PC, {ip: IP[PC], mask: 24, gateway: "10.70.10.1"});
        for (const id of [SRV, NAS, FAR]) {
            const r = S.provision(id, {os: "linux", hostname: NAME[id].toLowerCase(), pass: PASS, ip: `${IP[id]}/24`, gateway: IP[id].replace(/\d+$/, "1")});
            if (!r.ok) throw new Error(`it_backup: ${id}: ${r.detail || r.error}`);
            if (id !== SRV) S.sh(id, [`useradd -m -s /bin/bash ${BUSER}`, `passwd ${BUSER}`, BPASS, BPASS]);
        }
        for (const [name, text] of Object.entries(NOW)) { S.writeFile(SRV, `${DATA}/${name}`, text); S.writeFile(SRV, `${OLD}/${name}`, text); }
        for (const [name, text] of Object.entries(NOVEMBER)) S.writeFile(NAS, `${SNAP}/${name}`, text);
        S.writeFile(SRV, "/root/.ssh/id_ed25519.pub", `${KEY}\n`);
        S.writeFile(NAS, `${HOME}/.ssh/authorized_keys`, `${KEY}\n`);
        S.writeFile(SRV, CRON, `# gecə nüsxəsi (köhnə üsul: eyni diskə)\n0 3 * * * root cp -r ${DATA} /var/backups/\n`);
        S.sh(FAR, ["ufw allow from 10.70.20.0/24 to any port 22 proto tcp", "ufw enable"]);          // ünvan səhvi: ofis 10.70.10.0/24-dür
        S.fault(SRV, "disk-fail", {slot: FAILED_BAY});
        lab.log(`${NAME[SRV]}: RAID massivi degraded — bir disk cavab vermir.`, {level: "warn"});
    },
    fns: {
        disk(lab) {
            const arr = lab.dev(SRV).hw.raid.arrays[0], bay = lab.dev(SRV).hw.bays[FAILED_BAY]?.disk;
            return verdict([
                item(arr && arr.state !== "failed", "Məlumat yerindədir", "Massiv tamamilə dağılıb: sağlam disk də çıxarılıb, məlumat itib. Tapşırığı «Sıfırla» düyməsi ilə yenidən başlayın."),
                item(arr?.state !== "degraded", "Xarab disk dəyişdirilib", bay && !bay.ok ? `Yuva ${FAILED_BAY}-dəki disk xarabdır: onu çıxarıb yerinə eyni ölçülü disk taxın.` : `Yuva ${FAILED_BAY} boşdur: eyni ölçülü yeni disk taxın.`),
                item(arr?.state === "optimal", "Massiv «optimal» vəziyyətdədir", `Yeni diskə köçürmə gedir: ${Math.floor(arr?.progress || 0)} %. Bitməsini gözləyin.`),
            ]);
        },
        restore(lab) {
            const now = tree(lab, SRV, DATA);
            return verdict([
                item(now[BROKEN] === Y2025, `${BROKEN} oxunur və tamdır`, `${DATA}/${BROKEN} hələ düzgün deyil. ${NAME[NAS]}-dəki noyabr nüsxəsində bu faylın sağlam variantı var.`),
                item(now[LIVE] === NOW[LIVE], "2026-cı ilin son qeydləri itməyib", `${LIVE} noyabr variantı ilə əvəz olunub: dekabrın qeydi (2026-004) itib. Bu gecənin variantı ${OLD} qovluğundadır, onu geri köçürün.`),
                item(now["qeydler/skan-dekabr.txt"] === SCAN, "Dekabr qeydləri yerindədir", `qeydler/skan-dekabr.txt itib: o, noyabr nüsxəsində yoxdur. Bu gecənin variantı ${OLD} qovluğundadır.`),
            ]);
        },
        local: lab => verdict([...copyItems(lab, NAS), item(tree(lab, NAS, SNAP)[BROKEN] === Y2025, "Noyabr nüsxəsi saxlanılıb", `${SNAP} dəyişib və ya silinib: köhnə nüsxə pozuntunu gec görəndə lazım olur, ona toxunmayın.`)]),
        remote(lab) {
            const open = lab.engine.tcp(SRV, IP[FAR], 22, {quiet: true}).ok;
            return verdict([
                item(open, `${NAME[SRV]} → ${NAME[FAR]}, port 22 açıqdır`, `${NAME[SRV]}-dən ${NAME[FAR]}-ın 22-ci portuna qoşulmaq olmur. Ping gedirsə, yol var, deməli ${NAME[FAR]}-ın firewall-ına baxın.`, {from: SRV, to: IP[FAR]}),
                item(!lab.engine.tcp(PC, IP[FAR], 22, {quiet: true}).ok, "SSH yalnız nüsxə serverinə açıqdır", `${NAME[FAR]} 22-ci portu PC-IT-yə də açıb. Ehtiyat nüsxə serverinə yalnız ${IP[SRV]} girməlidir.`),
                ...copyItems(lab, FAR),
            ]);
        },
        auto(lab) {
            return verdict([
                jobItem(lab, NAS), jobItem(lab, FAR),
                ...[NAS, FAR].map(id => item(hasKey(lab, id), `${NAME[id]} root açarını tanıyır`, `${NAME[id]} hələ parol soruşur, gecə isə onu yazan olmayacaq: ssh-copy-id ${BUSER}@${IP[id]}`)),
            ]);
        },
        drill(lab) {
            const dir = [DRILL, `${DRILL}/arxiv`].find(d => !gap(lab, SRV, d));
            const from = (lab.dev(SRV).os.copies || []).some(c => c.from === FAR && (c.to === DRILL || c.to.startsWith(`${DRILL}/`)));
            return verdict([
                healthy(lab),
                item(dir, `${DRILL} arxivlə eynidir`, gap(lab, SRV, DRILL)),
                item(from, `Bərpa ${NAME[FAR]}-dan edilib`, `${DRILL} qovluğu ${NAME[FAR]}-dan gəlməyib. Təlimin mənası budur: bina əlçatmaz olsa, yalnız uzaq nüsxə qalır.`),
            ]);
        },
    },
    tasks: [
        {id: "disk", text: `${NAME[SRV]}-də xarab diski dəyişin və massivin tam bərpasını gözləyin`, check: {type: "fn", id: "disk"}, hints: [
            "RAID 1 iki eyni diskdir: biri xarab olanda server işləyir, amma ikincisi də getsə, hər şey itir. Ona görə iş diskdən başlayır.",
            `${NAME[SRV]} → «Fiziki» → Disk yuvaları: hansı yuva qırmızıdır? Sağlam diski çıxarmayın. Serveri söndürmək lazım deyil.`,
            `Yuva ${FAILED_BAY}: diski «Çıxar», yerinə 960 GB SSD taxın. Köçürmə özü başlayır, faizi BMC → «Saxlama» bölməsində görünür.`,
        ]},
        {id: "berpa", text: `Pozulmuş ${BROKEN} faylını noyabr nüsxəsindən qaytarın, dekabr qeydlərini itirmədən`, check: {type: "fn", id: "restore"}, hints: [
            "RAID disk xarab olanda kömək edir, fayl pozulanda yox: pozuntu iki diskə eyni anda yazılır. Burada nüsxə lazımdır.",
            "Noyabr nüsxəsini əvvəl ayrı qovluğa köçürün və müqayisə edin (diff -r). Hansı fayl pozulub, hansı sadəcə təzələnib?",
            `sudo -i → scp -r ${BUSER}@${IP[NAS]}:noyabr /root/ → diff -r /root/noyabr ${DATA} → cp /root/noyabr/${BROKEN} ${DATA}/${BROKEN}`,
        ]},
        {id: "yerli", text: `İkinci nüsxə: ${DATA} qovluğunu ${TO[NAS]} (${COPY}) köçürün`, check: {type: "fn", id: "local"}, hints: [
            "Başqa qurğudakı nüsxə server tamamilə sıradan çıxanda qalır. Noyabr nüsxəsinin üstünə yazmayın, ona da ehtiyac olacaq.",
            "rsync yalnız dəyişən faylları göndərir. Mənbənin sonundakı «/» vacibdir: onunla qovluğun içi, onsuz qovluğun özü köçürülür.",
            sync(NAS),
        ]},
        {id: "uzaq", text: `Üçüncü nüsxə başqa yerdə: ${NAME[FAR]}-a (${COPY}). Qoşulma alınmırsa, səbəbini tapın`, check: {type: "fn", id: "remote"}, hints: [
            "«Connection timed out» — paketi kimsə səssizcə atır. «ping» və «nc -zv» fərqli nəticə verirsə, yol var, port bağlıdır.",
            `${NAME[FAR]} → Ekran → admin ilə daxil olun → sudo -i → ufw status numbered. İcazə verilən şəbəkəni ${NAME[SRV]}-in ünvanı ilə tutuşdurun.`,
            `${NAME[FAR]}: ufw allow from ${IP[SRV]} to any port 22 proto tcp. Sonra ${NAME[SRV]}: ${sync(FAR)}`,
        ]},
        {id: "avto", text: `Hər iki nüsxəni hər gecə avtomatik edin: ${CRON} və parolsuz giriş`, check: {type: "fn", id: "auto"}, hints: [
            "Gecə saat 2-də parol yazan olmayacaq. İnsanın unuda biləcəyi iş avtomatik olmalıdır.",
            `Əvvəl açar: ssh-copy-id ${BUSER}@${IP[FAR]} (parol bir dəfə soruşulur). Sonra ${CRON} faylında hər server üçün bir sətir; köhnə sətri silə bilərsiniz.`,
            `nano ${CRON}: «0 2 * * * root ${sync(NAS)}» və «30 2 * * * root ${sync(FAR)}»`,
        ]},
        {id: "telim", text: `Bərpa təlimi: arxivi ${NAME[FAR]}-dan ${DRILL} qovluğuna qaytarın və əsli ilə tutuşdurun`, check: {type: "fn", id: "drill"}, hints: [
            "Sınanmamış nüsxəyə güvənmək olmaz: problemi qəza günü yox, bu gün tapmaq lazımdır.",
            "İstiqamət tərsinədir: mənbə uzaq server, hədəf yerli qovluqdur. İşlək qovluğun üstünə yox, ayrı yerə bərpa edin.",
            `rsync -av ${BUSER}@${IP[FAR]}:arxiv/ ${DRILL}/ → diff -r ${DRILL} ${DATA} (cavab boşdursa, fərq yoxdur)`,
        ]},
    ],
    solution: {
        summary: "Disk → pozulmuş fayl → yerli nüsxə → uzaq nüsxə → avtomatlaşdırma → sınaq. Pozuntu düzəlməmiş nüsxə götürülsə, o da pozuq olardı.",
        steps: [
            {text: `${NAME[SRV]} → Fiziki: yuva ${FAILED_BAY}-dəki xarab diski çıxarıb 960 GB SSD taxın, massiv «optimal» olana qədər gözləyin.`, dev: SRV, note: "Disk işlək serverdə dəyişdirilir (hot-swap)."},
            {text: "Noyabr nüsxəsini ayrı qovluğa götürün, müqayisə edin, yalnız pozulmuş faylı qaytarın.", dev: SRV, cli: FIX.restore},
            {text: "Yerli nüsxə.", dev: SRV, cli: FIX.local},
            {text: `${NAME[FAR]}-ın firewall-ında səhv şəbəkə yazılıb (10.70.20.0/24). Nüsxə serverinin ünvanına icazə verin.`, dev: FAR, cli: FIX.wall},
            {text: "Açarı tanıdın və uzaq nüsxəni göndərin.", dev: SRV, cli: FIX.far},
            {text: "Gecə cədvəli.", dev: SRV, cli: FIX.cron},
            {text: "Bərpa təlimi. «diff» heç nə yazmırsa, nüsxə əsli ilə eynidir.", dev: SRV, cli: FIX.drill},
        ],
        why: "RAID nüsxə deyil: o yalnız disk xarab olanda kömək edir. Silinmiş və ya pozulmuş fayl bütün disklərdə eyni anda pozulur. Eyni serverdəki nüsxə yanğında serverlə birlikdə itir. 3-2-1 qaydası hər hal üçün ayrıca nüsxə saxlayır, köhnə nüsxə isə pozuntu gec görünəndə lazım olur. Bərpa sınağı bütün zəncirin işlədiyini göstərir.",
    },
    solve(lab) {
        const S = lab.server;
        S.disk.pull(SRV, FAILED_BAY);
        S.disk.insert(SRV, FAILED_BAY, {sizeGB: 960, type: "ssd"});
        S.fastForward(SRV);
        S.sh(SRV, FIX.restore);
        S.sh(SRV, FIX.local);
        S.sh(FAR, FIX.wall);
        S.sh(SRV, FIX.far);
        S.sh(SRV, FIX.cron);
        S.sh(SRV, FIX.drill);
    },
    learn: [
        "3-2-1: üç nüsxə (işlək daxil olmaqla), iki ayrı qurğu, biri başqa yerdə.",
        "RAID əlçatanlıq üçündür, nüsxə bərpa üçün. Biri digərini əvəz etmir.",
        "RPO — nə qədər məlumat itirməyə razıyıq (gecə nüsxəsində ən çoxu bir gün). RTO — nə qədər vaxta bərpa etməliyik.",
        "Bir neçə tarixli nüsxə saxlayın: bu gecənin nüsxəsi pozulmuş faylı da köçürə bilər.",
        "Uzaq nüsxə serverinə giriş dar olmalıdır: yalnız bir ünvan, ayrıca hesab, açarla giriş.",
        "rsync-də «mənbə/» qovluğun içini, «mənbə» qovluğun özünü köçürür. «-n» əlavə etsəniz, heç nə yazmadan nə edəcəyini göstərir.",
    ],
    cheats: [
        {cmd: "rsync -av <mənbə>/ <hesab>@<ünvan>:<qovluq>/", text: "Dəyişən faylları köçürmək"},
        {cmd: "rsync -avn …", text: "Sınaq: yazmadan göstərmək"},
        {cmd: "scp -r <hesab>@<ünvan>:<qovluq> /root/", text: "Uzaqdan qovluq götürmək"},
        {cmd: "diff -r <qovluq1> <qovluq2>", text: "İki qovluğu tutuşdurmaq"},
        {cmd: "ssh-copy-id <hesab>@<ünvan>", text: "Parolsuz giriş üçün açar"},
        {cmd: "nc -zv <ünvan> 22 · ping -c 3 <ünvan>", text: "Port açıqdırmı · yol varmı"},
        {cmd: "ufw status numbered", text: "Firewall qaydaları"},
        {cmd: "0 2 * * * root <əmr>", text: "Cron: hər gecə 02:00"},
        {cmd: "nano <fayl>", text: "Faylı redaktə etmək"},
    ],
};
