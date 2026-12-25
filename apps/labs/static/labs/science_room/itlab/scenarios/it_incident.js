// İT laboratoriyası · «Təhlükəsizlik insidenti: jurnaldan hesabata» (səviyyə 3, bilet rejimi, təhlükəsizlik — yalnız müdafiə).
// Gecə foyedəki qonaq kompüterindən SRV-WEB-də unudulmuş «praktikant» hesabının parolu tapılıb, yeni sudo hesabı açılıb,
// firewall söndürülüb və saytın ödəniş mətni dəyişdirilib. Tələbə insident ardıcıllığını keçir: sübut → təcrid →
// hesablar və izlər → bərpa (sonuncu nüsxə də korlanıb) → möhkəmləndirmə → hesabat. Hücumun özü göstərilmir, yalnız izləri var.
const SRV = "srv", PC_IT = "pcit", PC_SALES = "pcs", GUEST1 = "g1", GUEST2 = "g2", CORE = "core";
const IP = {[SRV]: "10.90.10.10", [PC_IT]: "10.90.20.50", [PC_SALES]: "10.90.20.31", [GUEST1]: "10.90.30.77", [GUEST2]: "10.90.30.78"};
const PASS = "Goygol2026srv", INTERN = "praktikant", ROGUE = "svc-update";
const DIR = "/root/hadise", EVIDENCE = `${DIR}/auth.log`, REPORT = `${DIR}/hesabat.txt`, FORM = "/var/backups/hesabat-sablon.txt";
const CRON = "/etc/cron.d/svc-update", INDEX = "/var/www/html/index.html", BACKUPS = "/var/backups/sayt", SSHD = "/etc/ssh/sshd_config";
const FAKE = "yeni hesaba", FRESH = "Qış turları", LOGIN_AT = "02:41";

const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (ok, text, detail = text, ping) => ({ok: !!ok, text, detail: ok ? "" : detail, ...(ping && !ok ? {ping} : {})});
const check = (lab, spec, text) => { const r = lab.checks.run(spec); return item(r.ok, text, r.detail || text); };
const files = lab => lab.dev(SRV)?.os?.files || {};
const userOf = (lab, name) => (lab.dev(SRV)?.os?.users || []).find(u => u.name === name) || null;
const tcpOpen = (lab, from, port) => lab.engine.tcp(from, IP[SRV], port, {quiet: true}).ok;

const page = (tours, pay) => ["<html><head><title>Göygöl Səyahət</title></head><body>", "<h1>Göygöl Səyahət — turlar və bilet</h1>",
    `<p>${tours}</p>`, `<p>${pay}</p>`, "</body></html>"].join("\n") + "\n";
const PAY_OK = "Ödəniş: ofisdə və ya şirkətin müqavilədə yazılan hesabına.", PAY_BAD = "DİQQƏT! Bu gündən ödənişi yalnız yeni hesaba köçürün: AZ00 XXXX 0000.";
const WINTER = "Qış turları 2026/2027: Şahdağ, Göygöl, Laçın. Qiymətlər dekabrın 3-də yenilənib.";
const PAGES = {old: page("Payız turları 2026: Şəki, Qax, Zaqatala.", PAY_OK), good: page(WINTER, PAY_OK), bad: page(WINTER, PAY_BAD)};

/** Gecənin giriş jurnalı. t — iş gününün başlanğıcına (09:00) nisbətən saniyə. */
function nightLog() {
    const at = (h, m, sec) => (h - 9) * 3600 + m * 60 + sec, rows = [];
    const add = (h, m, sec, tag, text) => rows.push({t: at(h, m, sec), tag, text});
    const failed = (h, m, sec, name, from, known = true) => add(h, m, sec, "sshd", `Failed password for ${known ? "" : "invalid user "}${name} from ${from} port ${40000 + rows.length * 7} ssh2`);
    add(0, 5, 2, "sshd", `Accepted password for admin from ${IP[PC_IT]} port 50112 ssh2`);
    failed(0, 4, 40, "admin", IP[PC_IT]);
    rows.reverse();                                                       // növbətçinin adi yazı səhvi — şübhəli deyil
    const names = [["admin", true], ["root", true], ["test", false], ["rena", true], ["user", false], [INTERN, true]];
    for (let i = 0; i < 36; i++) failed(2, 38 + Math.floor(i / 12), (i % 12) * 5 + 1, ...((n) => [n[0], IP[GUEST1], n[1]])(names[Math.floor(i / 6)]));
    add(2, 41, 17, "sshd", `Accepted password for ${INTERN} from ${IP[GUEST1]} port 41873 ssh2`);
    add(2, 43, 5, "sudo", `${INTERN} : TTY=pts/0 ; PWD=/home/${INTERN} ; USER=root ; COMMAND=/usr/sbin/useradd -m -G sudo ${ROGUE}`);
    add(2, 43, 6, "useradd", `new user: name=${ROGUE}, UID=1003, GID=1003, home=/home/${ROGUE}, shell=/bin/bash`);
    add(2, 47, 30, "sshd", `Accepted password for ${ROGUE} from ${IP[GUEST1]} port 41902 ssh2`);
    add(2, 48, 11, "sudo", `${ROGUE} : TTY=pts/0 ; PWD=/home/${ROGUE} ; USER=root ; COMMAND=/usr/sbin/ufw disable`);
    add(2, 50, 44, "sudo", `${ROGUE} : TTY=pts/0 ; PWD=/home/${ROGUE} ; USER=root ; COMMAND=/usr/bin/tee ${CRON}`);
    add(2, 52, 19, "sudo", `${ROGUE} : TTY=pts/0 ; PWD=/home/${ROGUE} ; USER=root ; COMMAND=/usr/bin/tee ${INDEX}`);
    failed(8, 31, 8, "rena", IP[PC_SALES]);
    add(8, 31, 20, "sshd", `Accepted password for rena from ${IP[PC_SALES]} port 52210 ssh2`);
    return rows;
}

const CORE_CLI = ["enable", "configure terminal", "hostname CORE-GS", "ip routing", "vlan 10", "name SERVER", "vlan 20", "name OFIS", "vlan 30", "name QONAQ", "exit",
    "interface gi0/10", "switchport mode access", "switchport access vlan 10", "exit", "interface range gi0/1 - 2", "switchport mode access", "switchport access vlan 20", "exit",
    "interface range gi0/5 - 6", "switchport mode access", "switchport access vlan 30", "exit",
    ...[10, 20, 30].flatMap(v => [`interface vlan ${v}`, `ip address 10.90.${v}.1 255.255.255.0`, "no shutdown", "exit"]), "end", "write memory"];

// ── düzəlişlər (solution və solve() eyni bloklardan) ──
const FIX = {
    evidence: ["mkdir -p /root/hadise", `cp /var/log/auth.log ${EVIDENCE}`, `grep Accepted ${EVIDENCE}`, `grep -c "Failed password" ${EVIDENCE}`],
    contain: ["ufw allow from 10.90.20.0/24 to any port 22 proto tcp", "ufw delete allow 22/tcp", "ufw allow 80/tcp", "ufw enable", "ufw status numbered"],
    accounts: [`usermod -L ${INTERN}`, `gpasswd -d ${INTERN} sudo`, `userdel -r ${ROGUE}`, `rm ${CRON}`, `pkill ${ROGUE}`, "getent group sudo", "ls /etc/cron.d"],
    restore: [`ls -l ${BACKUPS}`, `grep hesab ${BACKUPS}/index-12-04.html`, `cp ${BACKUPS}/index-12-03.html ${INDEX}`, "curl localhost"],
    harden: [`sed -i 's/^PermitRootLogin.*/PermitRootLogin no/' ${SSHD}`, `echo "MaxAuthTries 3" >> ${SSHD}`, `echo "AllowUsers admin rena" >> ${SSHD}`, "sshd -t", "systemctl restart ssh"],
    report: [`write ${REPORT} <<EOF`, `MENBE: ${IP[GUEST1]}`, `HESAB: ${INTERN}`, `GIRIS: ${LOGIN_AT}`,
        "TEDBIR: SSH yalniz ofisden aciqdir, hesab kilidlendi, yad hesab silindi, sayt 3 dekabr nusxesinden berpa olundu", "EOF"],
};
const field = (text, name) => (new RegExp(`^\\s*${name}\\s*:\\s*(.*)$`, "mi").exec(text || "") || [])[1]?.trim() || "";

export default {
    id: "it_incident",
    title: "Təhlükəsizlik insidenti: jurnaldan hesabata",
    goal: "Gecə baş vermiş icazəsiz girişi araşdırın: sübutu saxlayın, yolu bağlayın, izləri təmizləyin, saytı təmiz nüsxədən bərpa edin və qısa hesabat yazın.",
    level: 3, minutes: 45, track: "security", mode: "ticket", startView: "topology",
    ticket: {subject: "Saytda bizə aid olmayan bank hesabı görünür", from: "Satış meneceri Rəna Kərimova", priority: 4, slaMinutes: 45},
    brief: [
        "«Göygöl Səyahət» şirkəti. Səhər 08:45-də müştəri zəng edib: saytda «ödənişi yalnız yeni hesaba köçürün» yazılıb. Şirkət belə elan verməyib. Kimsə gecə serverə girib.",
        `Server: SRV-WEB (${IP[SRV]}, Linux, nginx). Giriş: admin, parol ${PASS}; inzibatçı hüququ üçün «sudo -i». Ofis şəbəkəsi 10.90.20.0/24 (sizin PC-IT ${IP[PC_IT]}, Rənanın PC-SATIS ${IP[PC_SALES]}), foyedəki qonaq kompüterləri 10.90.30.0/24.`,
        `Serverdə qanuni hesablar: admin (siz) və rena (saytın mətnini yeniləyir). «${INTERN}» hesabı yayda təcrübəçi üçün açılmışdı, təcrübəçi sentyabrda gedib.`,
        `Hər gecə saat 03:00-da saytın nüsxəsi ${BACKUPS} qovluğuna düşür. Hesabatın şablonu: ${FORM}.`,
        "Ardıcıllıq vacibdir: əvvəl sübut, sonra təcrid, təmizləmə, bərpa, möhkəmləndirmə, hesabat. Serveri söndürməyin və jurnalları silməyin.",
    ],
    rootCauses: [
        {id: "stale", correct: true, text: "Sudo hüququ ilə unudulmuş hesabın zəif parolu və SSH-in qonaq şəbəkəsinə açıq qalması"},
        {id: "adminpw", text: "Admin hesabının parolu oğurlanıb", why: "Admin üçün gecə yalnız uğursuz cəhdlər var; uğurlu giriş isə yalnız PC-IT-dəndir."},
        {id: "nginx", text: "nginx veb-serverindəki proqram boşluğu", why: "Fayl veb-server vasitəsilə yox, SSH ilə girən hesabın sudo əmri ilə dəyişdirilib — bu, auth.log-da yazılıb."},
        {id: "rena", text: "Rəna səhvən yanlış mətn yükləyib", why: "Rənanın girişi səhər 08:31-dədir, sayt isə 02:52-də dəyişib."},
    ],
    inventory: [{model: "pc", count: 1}],
    build(lab) {
        const S = lab.server;
        lab.rack("rack1", {name: "Server rəfi", units: 12});
        lab.add("sw-l3-24x", {id: CORE, name: "CORE-GS", on: true, pos: {x: 0, y: -40}});
        lab.add("srv-1u", {id: SRV, name: "SRV-WEB", pos: {x: 0, y: -200}});
        lab.add("pc", {id: PC_IT, name: "PC-IT", on: true, pos: {x: -280, y: 110}});
        lab.add("pc", {id: PC_SALES, name: "PC-SATIS", on: true, pos: {x: -110, y: 110}});
        lab.add("pc", {id: GUEST1, name: "FOYE-PC1", on: true, pos: {x: 110, y: 110}});
        lab.add("pc", {id: GUEST2, name: "FOYE-PC2", on: true, pos: {x: 280, y: 110}});
        lab.physical.mount(CORE, "rack1", 10);
        lab.physical.mount(SRV, "rack1", 4);
        [[PC_IT, "Gi0/1"], [PC_SALES, "Gi0/2"], [GUEST1, "Gi0/5"], [GUEST2, "Gi0/6"]].forEach(([id, port]) => lab.connect({dev: id, port: "eth0"}, {dev: CORE, port}, "cat6"));
        lab.connect({dev: SRV, port: "eno1"}, {dev: CORE, port: "Gi0/10"}, "cat6");
        lab.run(CORE, CORE_CLI);
        for (const id of [PC_IT, PC_SALES, GUEST1, GUEST2]) lab.pc.setStatic(id, {ip: IP[id], mask: 24, gateway: IP[id].replace(/\d+$/, "1")});
        const r = S.provision(SRV, {os: "linux", hostname: "srv-web", pass: PASS, ip: `${IP[SRV]}/24`, gateway: "10.90.10.1", packages: ["nginx"]});
        if (!r.ok) throw new Error(`it_incident: ${r.detail || r.error}`);
        S.sh(SRV, ["useradd -m -s /bin/bash rena", "passwd rena", "Turlar2026qis", "Turlar2026qis", `useradd -m -s /bin/bash -G sudo ${INTERN}`, `passwd ${INTERN}`, "yay2026", "yay2026",
            `useradd -m -s /bin/bash -G sudo ${ROGUE}`, `passwd ${ROGUE}`, "x9-gizli-77", "x9-gizli-77", "ufw allow 22/tcp", "ufw allow 80/tcp", "ufw disable", `mkdir -p ${BACKUPS}`]);
        S.writeFile(SRV, `${BACKUPS}/index-12-02.html`, PAGES.old);
        S.writeFile(SRV, `${BACKUPS}/index-12-03.html`, PAGES.good);
        S.writeFile(SRV, `${BACKUPS}/index-12-04.html`, PAGES.bad);
        S.writeFile(SRV, INDEX, PAGES.bad);
        S.writeFile(SRV, CRON, `# hər 5 dəqiqədən bir\n*/5 * * * * root /usr/bin/id ${ROGUE} || /usr/sbin/useradd -m -G sudo ${ROGUE}\n`);
        S.writeFile(SRV, FORM, "MENBE: (IP ünvanı)\nHESAB: (hansı hesabla girilib)\nGIRIS: (ilk uğurlu giriş, SS:DD)\nTEDBIR: (nə etdiniz, bir cümlə)\n");
        const os = lab.dev(SRV).os;
        os.authlog = nightLog();
        os.hogs = [...(os.hogs || []), {name: ROGUE, cmd: `/home/${ROGUE}/${ROGUE}`, pid: 6613, user: ROGUE, cpu: 87.4, memGB: 0.4}];
        lab.log("08:47 — SRV-WEB: prosessor yükü 87 %, firewall söndürülüb.", {level: "warn"});
    },
    fns: {
        evidence(lab) {
            const text = files(lab)[EVIDENCE];
            const rows = String(text || "").split("\n");
            return verdict([
                item(text !== undefined, `Jurnalın nüsxəsi var: ${EVIDENCE}`, `${EVIDENCE} faylı yoxdur — jurnal 80 sətirdən sonra köhnələri itirir, onu ilk növbədə köçürün.`),
                item(rows.filter(l => l.includes("Failed password") && l.includes(IP[GUEST1])).length >= 20 && rows.some(l => l.includes(`Accepted password for ${INTERN}`)),
                    "Nüsxədə gecənin bütün izləri var", "Nüsxə natamamdır: gecənin uğursuz cəhdləri və uğurlu giriş onda görünməlidir. Bütün faylı köçürün."),
            ]);
        },
        contain(lab) {
            return verdict([
                item(!tcpOpen(lab, GUEST1, 22), "FOYE-PC1 → SSH bağlıdır", "FOYE-PC1-dən SRV-WEB-in 22-ci portu hələ açıqdır: gələn adam yenidən girə bilər.", {from: GUEST1, to: IP[SRV]}),
                item(!tcpOpen(lab, GUEST2, 22), "FOYE-PC2 → SSH bağlıdır", "Yalnız bir ünvan bağlanıb, qonşu FOYE-PC2-dən SSH açıqdır. Qonaq şəbəkəsinin SSH-ə ümumiyyətlə ehtiyacı yoxdur.", {from: GUEST2, to: IP[SRV]}),
                item(tcpOpen(lab, PC_IT, 22), "PC-IT → SSH işləyir", "PC-IT-dən SSH bağlanıb — öz işinizi də kəsmisiniz. Ofis şəbəkəsinə (10.90.20.0/24) 22-ci portu açın.", {from: PC_IT, to: IP[SRV]}),
                item(tcpOpen(lab, PC_SALES, 80) && tcpOpen(lab, GUEST2, 80), "Sayt ofisdən və qonaq şəbəkəsindən açılır", "80-ci port bağlanıb: sayt müştərilərə açıq qalmalıdır (ufw allow 80/tcp)."),
            ]);
        },
        accounts(lab) {
            const intern = userOf(lab, INTERN), rogue = userOf(lab, ROGUE), os = lab.dev(SRV).os;
            const badCron = Object.keys(files(lab)).find(p => p.startsWith("/etc/cron.d/") && files(lab)[p].includes(ROGUE));
            const admin = userOf(lab, "admin"), rena = userOf(lab, "rena");
            return verdict([
                item(!intern || (intern.locked && !intern.sudo), `«${INTERN}» bağlanıb və sudo hüququ yoxdur`, !intern?.locked ? `«${INTERN}» hesabı ilə hələ daxil olmaq olur.` : `«${INTERN}» kilidlidir, amma sudo qrupunda qalıb.`),
                item(!rogue, "Gecə yaradılmış hesab silinib", "Serverdə nə sizin, nə Rənanın tanıdığı hesab var. «getent passwd» və auth.log-dakı «new user» sətrinə baxın."),
                item(!badCron, "Hesabı geri qaytaran cron tapşırığı silinib", `${badCron}: bu tapşırıq silinən hesabı hər 5 dəqiqədən bir yenidən yaradır.`),
                item(!(os.hogs || []).some(h => h.user === ROGUE), "Yad proses dayandırılıb", "Yad hesabın prosesi hələ işləyir və prosessoru yükləyir (top, ps aux)."),
                item(admin && !admin.locked && admin.sudo && rena && !rena.locked, "admin və rena işləməyə davam edir", "Qanuni hesablardan biri də bağlanıb: admin və rena işləməlidir."),
            ]);
        },
        restore(lab) {
            const html = files(lab)[INDEX] || "";
            return verdict([
                item(!html.includes(FAKE), "Saytda yad bank hesabı yoxdur", "Saytda hələ «ödənişi yalnız yeni hesaba köçürün» yazılıb. Ən yeni nüsxə hücumdan SONRA götürülüb — içinə baxın."),
                item(html.includes(FRESH), "Sayt son təmiz məzmunla açılır", "Saytda qış turları yoxdur: nüsxə təmizdir, amma lazım olduğundan köhnədir. Hücumdan əvvəlki SON nüsxəni seçin."),
                check(lab, {type: "http", from: PC_SALES, url: IP[SRV], expect: FRESH}, "PC-SATIS saytı açır"),
            ]);
        },
        harden(lab) {
            const conf = {};
            for (const line of (files(lab)[SSHD] || "").split("\n")) { const m = /^\s*([A-Za-z]+)\s+(.+?)\s*$/.exec(line); if (m && !(m[1].toLowerCase() in conf)) conf[m[1].toLowerCase()] = m[2]; }
            const allowed = (conf.allowusers || "").split(/\s+/).filter(Boolean), tries = Number(conf.maxauthtries || 6);
            return verdict([
                item((conf.permitrootlogin || "") === "no", "PermitRootLogin no", `PermitRootLogin hazırda «${conf.permitrootlogin || "yazılmayıb"}» — root SSH ilə heç cür girməməlidir.`),
                item(tries >= 1 && tries <= 3, "MaxAuthTries 3 və ya az", `MaxAuthTries hazırda ${tries}: bir qoşulmada ən çoxu 3 cəhd olsun.`),
                item(allowed.length === 2 && ["admin", "rena"].every(n => allowed.includes(n)), "AllowUsers: yalnız admin və rena", allowed.length ? `AllowUsers siyahısı: ${allowed.join(", ")} — orada yalnız admin və rena olmalıdır.` : "AllowUsers yazılmayıb: SSH-ə kimin girə biləcəyi adbaad göstərilməlidir."),
                check(lab, {type: "service", dev: SRV, name: "ssh", up: true, enabled: true}, "SSH xidməti işləyir"),
            ]);
        },
        report(lab) {
            const text = files(lab)[REPORT];
            const time = (/(\d{1,2}):(\d{2})/.exec(field(text, "GIRIS")) || []).slice(1).join(":").padStart(5, "0");
            return verdict([
                item(text !== undefined, `Hesabat yazılıb: ${REPORT}`, `${REPORT} faylı yoxdur. Şablonu köçürün: cp ${FORM} ${REPORT}`),
                item(field(text, "MENBE") === IP[GUEST1], "Mənbə düzgündür", "MENBE sətri yanlış və ya boşdur: uğursuz cəhdlərin və ilk yad girişin gəldiyi IP ünvanı yazın."),
                item(field(text, "HESAB").toLowerCase() === INTERN, "Hesab düzgündür", "HESAB sətri yanlış və ya boşdur: ilk uğurlu yad giriş hansı hesabla olub?"),
                item(time === LOGIN_AT, "Giriş vaxtı düzgündür", "GIRIS sətri yanlış və ya boşdur: ilk uğurlu yad girişin saatını SS:DD şəklində yazın («Accepted password» sətri)."),
                item(field(text, "TEDBIR").length >= 20 && !field(text, "TEDBIR").startsWith("("), "Görülən tədbirlər yazılıb", "TEDBIR sətrində nə etdiyinizi ən azı bir cümlə ilə yazın."),
            ]);
        },
    },
    tasks: [
        {id: "subut", text: `Sübutu saxlayın: giriş jurnalını (/var/log/auth.log) ${EVIDENCE} faylına köçürün`, check: {type: "fn", id: "evidence"}, hints: [
            "Jurnal dolduqca köhnə sətirlər itir, sizin hər girişiniz də ora yeni sətir yazır. Ona görə heç nəyə toxunmazdan əvvəl nüsxə götürülür.",
            "PC-IT-nin terminalından «ssh admin@10.90.10.10» ilə daxil olun (və ya SRV-WEB → Ekran), sonra «sudo -i». auth.log-u yalnız root oxuya bilər.",
            `mkdir -p ${DIR} → cp /var/log/auth.log ${EVIDENCE} → grep Accepted ${EVIDENCE}`,
        ]},
        {id: "tecrid", text: "Yolu bağlayın: SSH yalnız ofis şəbəkəsindən açıq olsun, sayt isə hamıya işləsin", check: {type: "fn", id: "contain"}, hints: [
            "«Accepted password» sətirlərində hansı ünvan ofisə aid deyil? Bir ünvanı bağlamaq azdır: həmin adam qonşu kompüterə keçə bilər.",
            "«ufw status» — firewall söndürülüb. Əvvəl ofisə icazə yazın, sonra işə salın, yoxsa öz sessiyanızı kəsərsiniz. İşə salandan sonra köhnə qaydalara da baxın.",
            "ufw allow from 10.90.20.0/24 to any port 22 proto tcp → ufw allow 80/tcp → ufw delete allow 22/tcp → ufw enable → ufw status numbered",
        ]},
        {id: "hesablar", text: "Yad izləri təmizləyin: unudulmuş hesabı bağlayın, gecə yaranan hesabı, onun prosesini və cron tapşırığını silin", check: {type: "fn", id: "accounts"}, hints: [
            "Girən adam adətən özünə ikinci qapı qoyur. auth.log-da uğurlu girişdən sonrakı «sudo» və «useradd» sətirlərini sıra ilə oxuyun.",
            "«getent group sudo» — kim inzibatçıdır? «ls /etc/cron.d» və «top» — nə avtomatik işləyir? Hesabı silib cron-u saxlasanız, hesab qayıdacaq.",
            `usermod -L ${INTERN} → gpasswd -d ${INTERN} sudo → rm ${CRON} → pkill ${ROGUE} → userdel -r ${ROGUE}`,
        ]},
        {id: "berpa", text: `Saytı ${BACKUPS} qovluğundakı son TƏMİZ nüsxədən bərpa edin`, check: {type: "fn", id: "restore"}, hints: [
            "Ən yeni nüsxə həmişə ən yaxşı nüsxə deyil. Sayt saat neçədə dəyişib, gecə nüsxəsi neçədə götürülür?",
            `Nüsxələrin içinə baxın: grep hesab ${BACKUPS}/*.html və cat. Hücumdan əvvəlki son nüsxə lazımdır, daha köhnəsi qış turlarını itirir.`,
            `cp ${BACKUPS}/index-12-03.html ${INDEX} → curl localhost, sonra PC-SATIS-ın brauzerində ${IP[SRV]}`,
        ]},
        {id: "mohkem", text: "SSH-i möhkəmləndirin: root girişi bağlı, bir qoşulmada ən çoxu 3 cəhd, yalnız admin və rena", check: {type: "fn", id: "harden"}, hints: [
            "Zəif parol yenə tapıla bilər. Ona görə girişin özünü daraldırıq: kim, neçə cəhdlə və hansı hesabla.",
            `Üç sətir: PermitRootLogin, MaxAuthTries, AllowUsers — ${SSHD} faylında. Dəyişəndən sonra «sshd -t» səhvi xidməti dayandırmadan göstərir.`,
            `nano ${SSHD}: «PermitRootLogin no», «MaxAuthTries 3», «AllowUsers admin rena» → sshd -t → systemctl restart ssh`,
        ]},
        {id: "hesabat", text: `Rəhbərliyə qısa hesabat yazın (${REPORT}): mənbə, hesab, ilk girişin vaxtı, görülən tədbirlər`, check: {type: "fn", id: "report"}, hints: [
            "Hesabat fakta söykənir: hər sətrin qarşılığı jurnalın nüsxəsində olmalıdır. Admin və rena üçün adi yazı səhvləri də var — onları qarışdırmayın.",
            `Şablon hazırdır: cp ${FORM} ${REPORT} → nano ${REPORT}. Mötərizədəki izahları öz cavabınızla əvəz edin.`,
            `grep Accepted ${EVIDENCE} — ofisdən gəlməyən ilk sətir: ünvan, hesab və saat (SS:DD) oradadır.`,
        ]},
    ],
    solution: {
        summary: "Sübut → təcrid → təmizləmə → bərpa → möhkəmləndirmə → hesabat. Bu sıra pozulsa, ya izlər itir, ya da adam işin ortasında geri qayıdır.",
        steps: [
            {text: "Root olun və jurnalı köçürün. «Accepted» sətirlərində ofisdən olmayan ünvan 10.90.30.77-dir.", dev: SRV, cli: FIX.evidence},
            {text: "Təcrid: SSH yalnız ofisdən, sayt hamıya. Köhnə «22/tcp hamıya» qaydasını silməyi unutmayın.", dev: SRV, cli: FIX.contain},
            {text: "Hesablar və izlər: unudulmuş hesab kilidlənir, yad hesab, cron tapşırığı və proses silinir.", dev: SRV, cli: FIX.accounts},
            {text: "Bərpa: 4 dekabr nüsxəsi 03:00-da, yəni dəyişiklikdən sonra götürülüb və korlanıb. 3 dekabr nüsxəsi təmizdir.", dev: SRV, cli: FIX.restore},
            {text: "SSH-in möhkəmləndirilməsi. Əvvəl «sshd -t», sonra yenidən başlatma.", dev: SRV, cli: FIX.harden},
            {text: "Hesabat.", dev: SRV, cli: FIX.report, note: "Real işdə müştərilərə xəbərdarlıq, bankla əlaqə və parolların dəyişdirilməsi də hesabata əlavə olunur."},
        ],
        why: "Hücum mürəkkəb deyildi: işdən çıxan adamın sudo hüquqlu hesabı qalmışdı, parolu zəif idi və serverin SSH portu foyedəki kompüterlərə açıq idi. Üç səddən biri işləsəydi, giriş alınmazdı. Ona görə düzəliş də təkcə hesabı silmək deyil: hesabların siyahısı müntəzəm yoxlanılır, inzibatçı portu yalnız lazım olan şəbəkəyə açılır, nüsxələr isə bərpadan əvvəl yoxlanılır.",
    },
    solve(lab) {
        for (const key of ["evidence", "contain", "accounts", "restore", "harden", "report"]) lab.server.sh(SRV, FIX[key]);
    },
    learn: [
        "İnsidentə cavabın mərhələləri: aşkarlama → sübutun saxlanması → təcrid → təmizləmə → bərpa → dərs çıxarma.",
        "auth.log: «Failed password» — uğursuz cəhd, «Accepted password» — giriş, «sudo … COMMAND=» — kimin root kimi nə etdiyi. Bir ünvandan ardıcıl onlarla cəhd parol seçmə əlamətidir.",
        "Tək uğursuz cəhd və dərhal ardınca eyni kompüterdən uğurlu giriş — adətən adi yazı səhvidir.",
        "Ən az hüquq prinsipi: hesab, port və sudo yalnız ehtiyacı olana verilir və ehtiyac bitəndə geri alınır.",
        "Davamlılıq (persistence): girən adam ikinci hesab, cron tapşırığı və ya xidmət saxlayır. Yalnız birini silmək kifayət etmir.",
        "Nüsxə hücumdan sonra götürülübsə, o da korlanıb. Bərpadan əvvəl nüsxənin tarixinə və içinə baxılır.",
    ],
    cheats: [
        {cmd: "ssh admin@10.90.10.10 · sudo -i", text: "Serverə daxil olmaq · root qabığı"},
        {cmd: "grep Accepted /var/log/auth.log", text: "Uğurlu girişlər"},
        {cmd: "grep -c \"Failed password\" <fayl>", text: "Uğursuz cəhdlərin sayı"},
        {cmd: "getent group sudo · getent passwd", text: "Kim inzibatçıdır · bütün hesablar"},
        {cmd: "usermod -L <ad> · userdel -r <ad>", text: "Hesabı kilidləmək · silmək"},
        {cmd: "top · ps aux · pkill <ad>", text: "Proseslər · prosesi dayandırmaq"},
        {cmd: "ls /etc/cron.d", text: "Cədvəl üzrə işləyən tapşırıqlar"},
        {cmd: "ufw allow from <şəbəkə> to any port 22 proto tcp", text: "Portu yalnız bir şəbəkəyə açmaq"},
        {cmd: "ufw status numbered · ufw delete <nömrə>", text: "Qaydalar nömrə ilə · qaydanı silmək"},
        {cmd: "sshd -t · systemctl restart ssh", text: "SSH ayarını yoxlamaq · tətbiq etmək"},
        {cmd: "nano <fayl>", text: "Faylı redaktə etmək"},
    ],
};
