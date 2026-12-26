// İT laboratoriyası · «Növbətçi mühəndis: növbə» (səviyyə 3, bilet rejimi, nasazlıq axtarışı, BAL REJİMİ).
// build() gecə-gündüz işləyən çeşidləmə mərkəzinin hazır şəbəkəsini qurur (provayder → RT-KARGO router-on-a-stick →
// SW-OFIS → SW-ANBAR, Linux server: portal, DNS, uçot bazası, ufw), sonra gündüz növbəsinin «xırda işlərindən» qalan
// altı MÜSTƏQİL nasazlığı vurur — hər biri başqa qatdadır: port, VLAN, marşrut, DNS qeydi, firewall qaydası, xidmət.
// Hər bilet bir tapşırıqdır və istənilən ardıcıllıqla bağlanır.
//
// Bal rejimi (yalnız oyun — heç yerə göndərilmir, qiymətə və davamiyyətə aidiyyəti yoxdur):
//   • sim/checks_ui.js hər icra olunan konsol əmrini `lab.flags.cmds`-də sayır;
//   • biletin yoxlaması ilk dəfə keçəndə həmin an `lab.flags["oncall:<id>"] = {at, sol}` kimi yazılır
//     (at — o anadək əmrlərin sayı, sol — hazır həll açılmışdımı). Biletin addımı = əvvəlki bağlanışdan bəri əmrlər;
//     addım yalnız konsol əmridir (kommutator/marşrutlaşdırıcı CLI, Linux qabığı, kompüterin əmr sətri);
//   • `score(lab, {hintsUsed})` «Növbə hesabatı»nı qaytarır: 100 − 20 × ipucu − 2 × (normadan artıq addım), alt hədd 40.
//     Hesabatı itlab/ui/tasks_score.js tapşırıq panelində göstərir; ipucu sayı UI vəziyyətindən (hintsUsed) gəlir.
const RT = "rt1", SW1 = "sw1", SW2 = "sw2", SRV = "srv";
const PC_ME = "pcn", PC_DISP = "pcd", PC_WH = "pca", PC_RAMP = "pcr", PC_ACC = "pcm";
const SRV_IP = "10.60.30.10", OLD_SRV_IP = "10.60.30.11", ISP_GW = "203.0.113.1", OLD_GW = "203.0.113.254", WEB_IP = "198.51.100.80", UPSTREAM_DNS = "198.51.100.53";
const DOMAIN = "sirvankargo.az", PORTAL = `portal.${DOMAIN}`, ZONE = `/etc/bind/db.${DOMAIN}`, PASS = "Sirvan2026gece", PAGE_TEXT = "Gecə reysləri";
const WH_NET = "10.60.20.0/24", OFFICE_NET = "10.60.10.0/24";
const MAX = 100, FLOOR = 40, HINT_COST = 20, STEP_COST = 2;

// Kompüterlər: [id, ad, kommutator, port, x, y]
const PCS = [
    [PC_ME, "PC-NOVBE", SW1, "Gi0/1", -330, 110], [PC_DISP, "PC-DISPETCER", SW1, "Gi0/5", -190, 110], [PC_RAMP, "PC-RAMPA", SW1, "Gi0/17", -50, 110],
    [PC_ACC, "PC-UCOT", SW2, "Gi0/2", 150, 200], [PC_WH, "PC-ANBAR", SW2, "Gi0/9", 300, 200],
];

// ── işləyən şəbəkənin konfiqurasiyası ──
const RT_BASE = ["enable", "configure terminal", "hostname RT-KARGO",
    "interface gi0/0", "description Provayder", "ip address 203.0.113.30 255.255.255.0", "ip nat outside", "no shutdown",
    "interface gi0/1", "description SW-OFIS trunk", "no shutdown",
    ...[[10, "OFIS"], [20, "ANBAR"], [30, "SERVER"]].flatMap(([v, name]) => [`interface gi0/1.${v}`, `description ${name}`, `encapsulation dot1q ${v}`, `ip address 10.60.${v}.1 255.255.255.0`, "ip nat inside"]), "exit",
    `ip route 0.0.0.0 0.0.0.0 ${ISP_GW}`,
    "access-list 1 permit 10.60.0.0 0.0.255.255", "ip nat inside source list 1 interface gi0/0 overload",
    "ip dhcp excluded-address 10.60.10.1 10.60.10.49", "ip dhcp excluded-address 10.60.20.1 10.60.20.49",
    "ip dhcp pool OFIS", "network 10.60.10.0 255.255.255.0", "default-router 10.60.10.1", `dns-server ${SRV_IP}`, `domain-name ${DOMAIN}`, "exit",
    "ip dhcp pool ANBAR", "network 10.60.20.0 255.255.255.0", "default-router 10.60.20.1", `dns-server ${SRV_IP}`, `domain-name ${DOMAIN}`, "end"];
const swBase = (host, extra) => ["enable", "configure terminal", `hostname ${host}`,
    "vlan 10", "name OFIS", "vlan 20", "name ANBAR", "vlan 30", "name SERVER", "exit",
    "interface range gi0/1 - 8", "switchport mode access", "switchport access vlan 10",
    "interface range gi0/9 - 18", "switchport mode access", "switchport access vlan 20",
    ...extra, "end"];
const SW1_BASE = swBase("SW-OFIS", ["interface range gi0/19 - 20", "switchport mode access", "switchport access vlan 30",
    "interface gi0/1", "description PC-NOVBE", "interface gi0/5", "description PC-DISPETCER", "interface gi0/17", "description PC-RAMPA", "interface gi0/20", "description SRV-KARGO",
    "interface gi0/23", "description SW-ANBAR", "switchport mode trunk", "switchport trunk allowed vlan 10,20",
    "interface gi0/24", "description RT-KARGO", "switchport mode trunk", "switchport trunk allowed vlan 10,20,30"]);
const SW2_BASE = swBase("SW-ANBAR", ["interface gi0/2", "description PC-UCOT", "interface gi0/9", "description PC-ANBAR",
    "interface gi0/24", "description SW-OFIS", "switchport mode trunk", "switchport trunk allowed vlan 10,20"]);
const zoneFile = portalIp => ["$TTL 604800", `@ IN SOA srv-kargo.${DOMAIN}. admin.${DOMAIN}. ( 14 604800 86400 2419200 604800 )`, `@ IN NS srv-kargo.${DOMAIN}.`,
    `srv-kargo IN A ${SRV_IP}`, `portal IN A ${portalIp}`];
const SRV_BASE = [
    "sed -i 's|// forwarders {|forwarders { " + UPSTREAM_DNS + "; };|' /etc/bind/named.conf.options",
    "cat >> /etc/bind/named.conf.local <<EOF", `zone "${DOMAIN}" {`, "    type master;", `    file "${ZONE}";`, "};", "EOF",
    `cat > ${ZONE} <<EOF`, ...zoneFile(OLD_SRV_IP), "EOF", "systemctl restart named",                    // nasazlıq 4: portalın köhnə ünvanı
    "sed -i 's/^bind-address.*/bind-address = 0.0.0.0/' /etc/mysql/mariadb.conf.d/50-server.cnf", "systemctl restart mariadb",
    "write /var/www/html/index.html <<EOF", "<html><head><title>Şirvan Kargo — daxili portal</title></head><body>", "<h1>Şirvan Kargo — daxili portal</h1>",
    `<h2>${PAGE_TEXT}</h2>`, "<p>01:30 Bakı → Gəncə · 03:15 Bakı → Lənkəran · 05:00 Bakı → Şəki. Yükləmə rampası: 2 və 4.</p>", "</body></html>", "EOF",
    `ufw allow from ${OFFICE_NET} to any port 22 proto tcp`, `ufw allow from ${OFFICE_NET} to any port 80 proto tcp`,       // nasazlıq 5: anbar şəbəkəsi unudulub
    "ufw allow 53", `ufw allow from ${OFFICE_NET} to any port 3306 proto tcp`, "ufw enable"];

// ── nasazlıqlar (gündüz növbəsinin «xırda işləri»; 4 və 5 SRV_BASE-də, 6 build-də) ──
const FAULTS = [
    [SW1, ["configure terminal", "interface gi0/5", "shutdown", "end"]],                                              // 1: «boş» port söndürülüb
    [SW2, ["configure terminal", "no vlan 20", "end"]],                                                               // 2: VLAN bazadan silinib
    [RT, ["configure terminal", `no ip route 0.0.0.0 0.0.0.0 ${ISP_GW}`, `ip route 0.0.0.0 0.0.0.0 ${OLD_GW}`, "end"]], // 3: köhnə provayderin şlüzü
];

// ── düzəlişlər (solution və solve() eyni bloklardan) ──
const FIX = {
    port: ["enable", "show interfaces status", "configure terminal", "interface gi0/5", "no shutdown", "end", "write memory"],
    vlan: ["enable", "show vlan brief", "configure terminal", "vlan 20", "name ANBAR", "end", "write memory"],
    route: ["enable", "show ip route", `ping ${OLD_GW}`, "configure terminal", `no ip route 0.0.0.0 0.0.0.0 ${OLD_GW}`, `ip route 0.0.0.0 0.0.0.0 ${ISP_GW}`, "end", "write memory"],
    dns: [`cat ${ZONE}`, `sed -i 's/${OLD_SRV_IP}/${SRV_IP}/' ${ZONE}`, `named-checkzone ${DOMAIN} ${ZONE}`, "rndc reload"],
    fw: ["ufw status numbered", `ufw allow from ${WH_NET} to any port 80 proto tcp`],
    svc: ["systemctl status mariadb", "systemctl enable --now mariadb", "systemctl is-enabled mariadb"],
};

// Biletlər: [id, başlıq (hesabat üçün), norma — bu qədər əmr cərimə gətirmir (diaqnostika və serverə giriş daxil)]
const TICKETS = [["bilet-1", "Bilet 1 · port", 10], ["bilet-2", "Bilet 2 · VLAN", 12], ["bilet-3", "Bilet 3 · marşrut", 12],
    ["bilet-4", "Bilet 4 · DNS", 14], ["bilet-5", "Bilet 5 · firewall", 12], ["bilet-6", "Bilet 6 · xidmət", 10]];
const KEY = id => `oncall:${id}`;

const nm = (lab, id) => lab.dev(id)?.name || id;
const verdict = items => { const bad = items.find(i => !i.ok); return bad ? {ok: false, detail: bad.detail || bad.text, items, ...(bad.ping ? {ping: bad.ping} : {})} : {ok: true, items}; };
const item = (ok, text, detail = text, ping) => ({ok: !!ok, text, detail: ok ? "" : detail, ...(ping && !ok ? {ping} : {})});
const run = (lab, spec, text, ping) => { const r = lab.checks.run(spec); return item(r.ok, text, r.detail || text, ping); };
const pingItem = (lab, from, to, text) => run(lab, {type: "ping", from, to}, text || `${nm(lab, from)} → ${to} (ping)`, {from, to});
const inNet = (lab, pc, prefix, text) => run(lab, {type: "port", dev: pc, port: "eth0", where: {"l3.ip": {matches: `^${prefix.replace(/\./g, "\\.")}\\.`}}}, text);
const tcpOpen = (lab, from, port) => lab.engine.tcp(from, SRV_IP, port, {quiet: true}).ok;

/** Biletin yoxlaması: ilk dəfə keçəndə bağlanış anı bal hesabatı üçün yazılır (bir dəfə). */
const ticket = (id, items) => lab => {
    const res = verdict(items(lab));
    if (res.ok && lab.flags && !lab.flags[KEY(id)]) lab.flag?.(KEY(id), {at: Number(lab.flags.cmds) || 0, sol: !!lab.flags.solution});
    return res;
};

/** «Növbə hesabatı» — saf hesablamadır (testdə DOM-suz yoxlanılır). ui = {hintsUsed: {biletId: n}}. */
/** Balın hara getdiyi: əvvəl ipucu, sonra artıq addım; cəmi alt həddi keçmir. */
function lostOf(hints, steps) {
    const byHints = Math.min(hints, MAX - FLOOR), bySteps = Math.min(steps, MAX - FLOOR - byHints);
    return [{why: "ipucu", n: byHints}, {why: "artıq addım", n: bySteps}].filter(x => x.n);
}
function score(lab, ui = {}) {
    const flags = lab.flags || {}, hints = ui.hintsUsed || {};
    const closed = TICKETS.filter(([id]) => flags[KEY(id)]).map(([id]) => ({id, ...flags[KEY(id)]})).sort((a, b) => a.at - b.at);
    const steps = {};
    let prev = 0, cur = 0;                                 // eyni anda bağlanan biletlərin hər birinə həmin aralığın əmrləri yazılır
    for (const c of closed) { if (c.at !== cur) { prev = cur; cur = c.at; } steps[c.id] = Math.max(0, c.at - prev); }
    let total = 0;
    const rows = TICKETS.map(([id, label, par]) => {
        const rec = flags[KEY(id)], used = Math.min(3, Number(hints[id]) || 0);
        if (!rec) return {id, label, cells: [used, "—", "—"], state: "open", points: 0, max: MAX, lost: []};
        const extra = Math.max(0, steps[id] - par);
        const points = rec.sol ? FLOOR : Math.max(FLOOR, MAX - HINT_COST * used - STEP_COST * extra);
        total += points;
        return {id, label, cells: [used, steps[id], points], state: points >= 80 ? "ok" : "low", points, steps: steps[id], hints: used, solution: !!rec.sol, max: MAX,
            lost: rec.sol ? [{why: "hazır həll", n: MAX - FLOOR}] : lostOf(HINT_COST * used, STEP_COST * extra)};
    });
    const max = MAX * TICKETS.length, done = closed.length === TICKETS.length;
    const verdictText = !done ? `Növbə davam edir: ${closed.length}/${TICKETS.length} bilet bağlanıb.`
        : total >= 540 ? "Növbə təhvil verildi — baş mühəndis səviyyəsi: demək olar ki, ipucusuz və artıq addımsız."
            : total >= 420 ? "Növbə təhvil verildi — etibarlı növbətçi. İpucuları azaltmağa çalışın."
                : total >= 300 ? "Növbə təhvil verildi. Növbəti dəfə əvvəl diaqnostika, sonra dəyişiklik — bal artacaq."
                    : "Növbə çətin keçdi, amma bütün biletlər bağlandı. Sıfırlayıb bir dəfə də köməksiz cəhd edin.";
    return {
        title: "Növbə hesabatı", total: `${total} / ${max}`, points: total, max, done,
        head: ["Bilet", "İpucu", "Addım", "Bal"], rows, verdict: verdictText,
        note: `Bilet başına ${MAX} bal: hər ipucu −${HINT_COST}, normadan artıq hər konsol əmri −${STEP_COST}, alt hədd ${FLOOR} (hazır həll açılandan sonra bağlanan bilet — ${FLOOR}). Bal yalnız oyundur: heç yerə yazılmır, qiymətə və davamiyyətə aidiyyəti yoxdur.`,
    };
}

export default {
    id: "it_oncall",
    title: "Növbətçi mühəndis: növbə",
    goal: "Gecə növbəsində ardıcıl gələn altı bileti bağlayın: hər birində əlaməti özünüz yoxlayın, kök səbəbi tapın və yalnız onu düzəldin. Növbənin sonunda bal hesabatı çıxır — ipucusuz və az addımla həll daha yüksək bal gətirir.",
    level: 3, minutes: 50, track: "troubleshoot", mode: "ticket", startView: "topology",
    ticket: {subject: "Gecə növbəsi: 23:00–07:00, altı müraciət", from: "Növbə dispetçeri Rövşən Əhmədov", priority: 3, slaMinutes: 60},
    brief: [
        "«Şirvan Kargo»nun çeşidləmə mərkəzi gecə-gündüz işləyir. Saat 23:00-da növbəni qəbul etdiniz: bu gecə şəbəkəyə və serverə cavabdeh tək mühəndis sizsiniz. İş yeriniz PC-NOVBE-dir.",
        `Şəbəkə: RT-KARGO (provayderə çıxış, VLAN-lar arası marşrutlaşdırma, DHCP) → SW-OFIS → SW-ANBAR (anbar binası, SW-OFIS-in Gi0/23 portuna trunk ilə). VLAN 10 «OFIS» ${OFFICE_NET}, VLAN 20 «ANBAR» ${WH_NET}, VLAN 30 «SERVER» 10.60.30.0/24; şlüzlər .1-dir. Provayderin şlüzü ${ISP_GW}.`,
        `SRV-KARGO (${SRV_IP}, Linux): daxili portal ${PORTAL} (nginx), DNS (bind9), uçot bazası (MariaDB, 3306) və host firewall (ufw). Giriş: admin, parol ${PASS}; inzibatçı hüququ üçün «sudo -i» (PC-NOVBE-dən «ssh admin@${SRV_IP}» və ya serverin ekranı).`,
        "Gündüz növbəsinin təhvil qeydi qısadır: «Provayder dəyişdi, yeni xətt qoşuldu. Köhnə portal serveri söküldü, portal SRV-KARGO-ya köçürüldü. Kommutatorlarda istifadəsiz portlar və VLAN-lar səliqəyə salındı. Serverdə firewall qaydaları yeniləndi, paketlər yeniləndi. Hər şey işləyir.» Gecə göstərəcək ki, hər şey işləmir.",
        "Biletlər gecə boyu növbə ilə gəlir; hər biri ayrıca nasazlıqdır. Bal rejimi: bilet başına 100 bal, hər ipucu −20, normadan artıq hər konsol əmri −2, alt hədd 40. Bal yalnız oyundur — heç yerə yazılmır, qiymətə və davamiyyətə aidiyyəti yoxdur.",
    ],
    rootCauses: [
        {id: "handover", correct: true, text: "Gündüz edilmiş dəyişikliklər yoxlanmadan və növbəyə təfsilatı ilə təhvil verilmədən qalıb"},
        {id: "isp", text: "Yeni provayderin xəttində qəza", why: "Provayderin şlüzü ping-ə cavab verirdi; internet marşrutlaşdırıcıdakı bir sətrə görə işləmirdi, qalan beş biletin isə provayderlə əlaqəsi yox idi."},
        {id: "hardware", text: "Kommutatorun və ya serverin aparat nasazlığı", why: "Heç bir cihazı və kabeli dəyişmədiniz: bütün düzəlişlər konfiqurasiya sətirləri və bir xidmətin işə salınması idi."},
        {id: "attack", text: "Gecə kimsə şəbəkəyə icazəsiz girib", why: "Dəyişikliklərin hamısı gündüz növbəsinin təhvil qeydindəki işlərlə üst-üstə düşür — yad giriş izi yoxdur."},
    ],
    inventory: [{model: "pc", count: 1}],
    build(lab) {
        const S = lab.server;
        lab.rack("rack1", {name: "Rəf A", units: 24});
        lab.add("isp", {id: "isp1", name: "İnternet", pos: {x: 0, y: -320}});
        lab.add("rt-4g", {id: RT, name: "RT-KARGO", on: true, pos: {x: 0, y: -210}});
        lab.add("sw-24g", {id: SW1, name: "SW-OFIS", on: true, pos: {x: 0, y: -80}});
        lab.add("sw-24g", {id: SW2, name: "SW-ANBAR", on: true, pos: {x: 230, y: 60}});
        lab.add("srv-1u", {id: SRV, name: "SRV-KARGO", pos: {x: -260, y: -80}});
        for (const [id, name, , , x, y] of PCS) lab.add("pc", {id, name, on: true, pos: {x, y}});
        lab.physical.mount(RT, "rack1", 20);
        lab.physical.mount(SW1, "rack1", 18);
        lab.physical.mount(SRV, "rack1", 10);
        lab.connect({dev: RT, port: "Gi0/0"}, {dev: "isp1", port: "Gi0/0"}, "cat6");
        lab.connect({dev: RT, port: "Gi0/1"}, {dev: SW1, port: "Gi0/24"}, "cat6");
        lab.connect({dev: SW1, port: "Gi0/23"}, {dev: SW2, port: "Gi0/24"}, "cat6");
        lab.connect({dev: SRV, port: "eno1"}, {dev: SW1, port: "Gi0/20"}, "cat6");
        for (const [id, , sw, port] of PCS) lab.connect({dev: id, port: "eth0"}, {dev: sw, port}, "cat6");
        lab.run(RT, RT_BASE);
        lab.run(SW1, SW1_BASE);
        lab.run(SW2, SW2_BASE);
        const r = S.provision(SRV, {os: "linux", hostname: "srv-kargo", pass: PASS, ip: `${SRV_IP}/24`, gateway: "10.60.30.1", dns: ["127.0.0.1"], packages: ["nginx", "bind9", "mariadb-server"]});
        if (!r.ok) throw new Error(`it_oncall: ${r.detail || r.error}`);
        S.sh(SRV, SRV_BASE);
        const f = S.fault(SRV, "svc-disabled", {unit: "mariadb"});                                 // nasazlıq 6: yeniləmədən sonra xidmət qalxmayıb
        if (!f.ok) throw new Error(`it_oncall: ${f.detail || f.error}`);
        for (const [dev, lines] of FAULTS) lab.run(dev, lines);
        for (const id of [RT, SW1, SW2]) lab.run(id, ["write memory"]);                            // saxlanıb — yenidən yükləmə kömək etməz
        lab.pc.refresh();
        lab.flags.cmds = 0;                                                                       // qurma əmrləri sayılmır — növbə buradan başlayır
        lab.log("23:00 — növbə qəbul olundu. Növbə dispetçerində 6 müraciət var.", {level: "warn"});
    },
    fns: {
        port: ticket("bilet-1", lab => [
            run(lab, {type: "link", a: `${PC_DISP}:eth0`, b: `${SW1}:Gi0/5`}, "PC-DISPETCER ↔ SW-OFIS Gi0/5: link qalxıb"),
            inNet(lab, PC_DISP, "10.60.10", "PC-DISPETCER-in ünvanı 10.60.10.x (ofis VLAN-ı)"),
            pingItem(lab, PC_DISP, SRV_IP, `PC-DISPETCER → SRV-KARGO (${SRV_IP})`),
        ]),
        vlan: ticket("bilet-2", lab => [
            run(lab, {type: "vlan", dev: SW2, id: 20}, "SW-ANBAR: VLAN 20 mövcuddur"),
            inNet(lab, PC_WH, "10.60.20", "PC-ANBAR-ın ünvanı 10.60.20.x (anbar VLAN-ı)"),
            pingItem(lab, PC_WH, "10.60.20.1", "PC-ANBAR → şlüz 10.60.20.1"),
            pingItem(lab, PC_ACC, "10.60.10.1", "Anbar binasında ofis VLAN-ı da işləyir (PC-UCOT → 10.60.10.1)"),
        ]),
        route: ticket("bilet-3", lab => {
            const defaults = (lab.dev(RT)?.cfg?.routes || []).filter(x => x.net === "0.0.0.0" && Number(x.mask) === 0);
            const stale = defaults.find(x => x.via !== ISP_GW);
            return [
                pingItem(lab, PC_ME, WEB_IP, `PC-NOVBE → internet (${WEB_IP})`),
                item(!stale, "RT-KARGO: köhnə şlüzə marşrut qalmayıb", `RT-KARGO-da hələ ${stale?.via || "köhnə ünvan"} üzərindən susmaya görə marşrut var — köhnə provayderin şlüzü artıq mövcud deyil, sətri silin.`),
            ];
        }),
        dns: ticket("bilet-4", lab => {
            const res = lab.engine.resolve(PC_ME, PORTAL);
            return [
                item(res?.ok && res.ip === SRV_IP, `${PORTAL} → ${SRV_IP}`, res?.ok ? `DNS ${PORTAL} adını ${res.ip} ünvanına çevirir — o ünvanda artıq server yoxdur.` : `PC-NOVBE ${PORTAL} adını həll edə bilmir — DNS xidməti və zona faylı yoxlanmalıdır.`),
                run(lab, {type: "http", from: PC_ME, url: PORTAL, expect: PAGE_TEXT}, `PC-NOVBE brauzerdə ${PORTAL} səhifəsini açır`, {from: PC_ME, to: SRV_IP}),
            ];
        }),
        fw: ticket("bilet-5", lab => [
            item(!!lab.dev(SRV)?.cfg?.hostFw?.enabled, "SRV-KARGO: ufw aktivdir", "Host firewall söndürülüb — bu, nasazlığı «həll edir», amma serveri bütün şəbəkələrə açır. ufw-ni işə salın və yalnız çatışmayan qaydanı əlavə edin."),
            run(lab, {type: "http", from: PC_RAMP, url: SRV_IP, expect: PAGE_TEXT}, `PC-RAMPA portalı açır (${SRV_IP})`, {from: PC_RAMP, to: SRV_IP}),
            item(!tcpOpen(lab, PC_RAMP, 22), "Anbar şəbəkəsinə SSH bağlı qalıb", "PC-RAMPA-dan serverin 22-ci portu açılıb: anbar şəbəkəsinə yalnız portal (80/tcp) lazımdır, SSH yox."),
            item(!tcpOpen(lab, PC_RAMP, 3306), "Anbar şəbəkəsinə uçot bazası bağlı qalıb", "PC-RAMPA-dan 3306-cı port açılıb: uçot bazası yalnız ofis şəbəkəsi üçündür."),
            item(tcpOpen(lab, PC_ME, 80) && tcpOpen(lab, PC_ME, 22), "Ofisdən portal və SSH işləyir", "Ofis şəbəkəsinin qaydaları pozulub: PC-NOVBE-dən 80 və 22-ci portlar açıq qalmalıdır."),
        ]),
        svc: ticket("bilet-6", lab => [
            run(lab, {type: "service", dev: SRV, name: "mariadb", up: true}, "SRV-KARGO: mariadb işləyir"),
            run(lab, {type: "service", dev: SRV, name: "mariadb", up: true, enabled: true}, "mariadb yüklənmədə avtomatik qalxır (enabled)"),
            run(lab, {type: "tcp", from: PC_ACC, to: SRV_IP, port: 3306}, "PC-UCOT → uçot bazası (3306/tcp)", {from: PC_ACC, to: SRV_IP}),
        ]),
    },
    score,
    tasks: [
        {id: "bilet-1", text: "Bilet 1 · 23:10 · Dispetçer Könül Rzayeva: «Kompüteri yandırdım, küncdə „şəbəkə kabeli qoşulmayıb“ yazır. Axşam növbəsində işləyirdi, kabelə əl vurmamışam.» — PC-DISPETCER şəbəkəyə qayıtsın və serverə çatsın", check: {type: "fn", id: "port"}, hints: [
            "«Kabel qoşulmayıb» fiziki qatdır, amma kabelin özü həmişə günahkar olmur: linki iki uc birlikdə qaldırır. Kompüterin o biri ucunda nə var?",
            "Topologiyada PC-DISPETCER-in hansı porta taxıldığına baxın, sonra SW-OFIS-də «show interfaces status»: «notconnect» (kabel yoxdur) ilə «disabled» (port söndürülüb) fərqli şeylərdir.",
            "SW-OFIS: enable → configure terminal → interface gi0/5 → no shutdown → end → write memory.",
        ]},
        {id: "bilet-2", text: "Bilet 2 · 23:50 · Anbardar Elşən Quliyev: «Anbardakı terminalda skaner proqramı açılmır, „şəbəkə yoxdur“ deyir. Yanımdakı uçot kompüteri işləyir.» — PC-ANBAR anbar şəbəkəsindən ünvan alsın və şlüzə çatsın", check: {type: "fn", id: "vlan"}, hints: [
            "Link yanır, kompüter isə 169.254.x.x götürüb — DHCP sorğusu serverə çatmır. Eyni kommutatordakı qonşu kompüter (başqa VLAN) işləyir: deməli, kabel və uplink yerindədir, problem bir VLAN-dadır.",
            "SW-ANBAR-da «show vlan brief» və «show interfaces status»: Gi0/9 hansı VLAN-dadır və o VLAN kommutatorun siyahısında varmı? SW-OFIS-dəki siyahı ilə müqayisə edin.",
            "SW-ANBAR: configure terminal → vlan 20 → name ANBAR → end → write memory; sonra PC-ANBAR-da ipconfig /renew.",
        ]},
        {id: "bilet-3", text: `Bilet 3 · 00:40 · Növbə rəisi Tahir Məmmədli: «Heç kimdə internet yoxdur — daşıyıcının izləmə saytı açılmır. Daxili proqramlar işləyir.» — PC-NOVBE-dən internet (${WEB_IP}) əlçatan olsun`, check: {type: "fn", id: "route"}, hints: [
            "Daxili şəbəkə işləyir, kənar ünvanlar hamıda işləmir — bir kompüterin yox, çıxışın problemidir. Paket hansı cihazda dayanır?",
            `PC-NOVBE-də «tracert ${WEB_IP}» ilk addımdan (şlüzdən) o yana getmir. RT-KARGO-da «show ip route» — «Gateway of last resort» hansı ünvandır? Ona və provayderin şlüzünə (${ISP_GW}) ping atın.`,
            `RT-KARGO: no ip route 0.0.0.0 0.0.0.0 ${OLD_GW} → ip route 0.0.0.0 0.0.0.0 ${ISP_GW} → end → write memory.`,
        ]},
        {id: "bilet-4", text: `Bilet 4 · 02:00 · Dispetçer Aysel Nuriyeva: «Reys cədvəli açılmır: ${PORTAL} „cavab vermir“. Sürücülər yola düşməlidir!» — portal adla açılsın`, check: {type: "fn", id: "dns"}, hints: [
            "Sayt adla açılmırsa, iki ayrı sual var: ad hansı ünvana çevrilir və o ünvanda cavab verən varmı? Hər birini ayrıca yoxlayın.",
            `PC-NOVBE-də «nslookup ${PORTAL}» — hansı ünvan qayıdır? Həmin ünvana və serverin əsl ünvanına (${SRV_IP}) ping atın. Adları SRV-KARGO-dakı zona faylı verir: ${ZONE}.`,
            `SRV-KARGO (sudo -i): nano ${ZONE} — «portal IN A ${OLD_SRV_IP}» sətrində ünvanı ${SRV_IP} edin → named-checkzone ${DOMAIN} ${ZONE} → rndc reload.`,
        ]},
        {id: "bilet-5", text: "Bilet 5 · 03:20 · Rampa operatoru Vüqar Səfərov: «Rampadakı kompüterdə reys cədvəli açılmır, ofisdəkilərdə açılır. Ünvanı rəqəmlə yazanda da açılmır.» — PC-RAMPA portalı açsın, anbar şəbəkəsinə başqa heç nə açılmasın", check: {type: "fn", id: "fw"}, hints: [
            "Eyni səhifə bir şəbəkədən açılır, o birindən yox, ünvanla da açılmır — deməli, DNS deyil. Ping gedir, bağlantı isə cavabsız qalır: yolda və ya serverin özündə kimsə bu trafiki süzür.",
            "PC-RAMPA-da «ping 10.60.30.10» və «curl 10.60.30.10»; «Paket izi» paketin harada dayandığını göstərir. Serverdə «ufw status numbered» — 80-ci port kimə açıqdır?",
            `SRV-KARGO (sudo -i): ufw allow from ${WH_NET} to any port 80 proto tcp. ufw-ni söndürmək və ya anbara SSH-ı da açmaq həll deyil.`,
        ]},
        {id: "bilet-6", text: "Bilet 6 · 04:50 · Uçotçu Nərgiz Hüseynova: «Uçot proqramı „bazaya qoşulmaq mümkün olmadı“ yazır. Səhər 6-da təhvil aktlarını çap etməliyəm.» — uçot bazası işləsin və serverin yenidən yüklənməsindən sonra da özü qalxsın", check: {type: "fn", id: "svc"}, hints: [
            "Serverə ping gedir, portal açılır, yalnız bir proqram qoşula bilmir. «Rədd edildi» (refused) cavabı «cavab yoxdur»dan fərqlidir: paket serverə çatır, amma portda dinləyən yoxdur.",
            "SRV-KARGO-da «ss -tlnp» — 3306 dinlənirmi? «systemctl status mariadb»: «inactive (dead)» və «disabled» sözlərinə diqqət edin — xidmət səhvlə yıxılmayıb, sadəcə işə salınmayıb.",
            "SRV-KARGO (sudo -i): systemctl enable --now mariadb — «start» yalnız indi işə salır, «enable» isə yenidən yüklənmədən sonra da.",
        ]},
    ],
    solution: {
        summary: "Hər bilet üçün eyni ardıcıllıq: əlaməti istifadəçinin yerindən təkrarlayın → aşağıdan yuxarı yoxlayın (link → VLAN → IP/marşrut → DNS → firewall → xidmət) → yalnız kök səbəbi düzəldin → yenidən istifadəçinin yerindən yoxlayın.",
        steps: [
            {text: "Bilet 1: PC-DISPETCER SW-OFIS-in Gi0/5 portundadır. «show interfaces status»da port «disabled»dır — gündüz «istifadəsiz» sayılıb söndürülüb.", dev: SW1, cli: FIX.port},
            {text: "Bilet 2: PC-ANBAR 169.254.x.x götürüb. SW-ANBAR-da «show vlan brief» VLAN 20-ni göstərmir — «artıq VLAN» kimi silinib, portlar isə onda qalıb.", dev: SW2, cli: FIX.vlan,
                note: "Sonra PC-ANBAR-da: ipconfig /renew → 10.60.20.x."},
            {text: `Bilet 3: «tracert» şlüzdən o yana getmir. «show ip route»: susmaya görə marşrut ${OLD_GW} (köhnə provayder) üzərindəndir, o ünvan ping-ə cavab vermir; yeni şlüz ${ISP_GW}-dir.`, dev: RT, cli: FIX.route},
            {text: `Bilet 4: «nslookup ${PORTAL}» → ${OLD_SRV_IP} (sökülmüş köhnə server). Zona faylında A qeydi köçürmədən sonra yenilənməyib.`, dev: SRV, cli: FIX.dns,
                note: `Serverə giriş: PC-NOVBE → ssh admin@${SRV_IP} → sudo -i. Yoxlama: PC-NOVBE brauzerində ${PORTAL}.`},
            {text: "Bilet 5: PC-RAMPA-dan ping gedir, 80-ci port cavabsızdır. «ufw status numbered»: 80/tcp yalnız ofis şəbəkəsinə açıqdır — anbar unudulub. Yalnız çatışmayan qaydanı əlavə edin.", dev: SRV, cli: FIX.fw},
            {text: "Bilet 6: PC-UCOT-dan 3306 «rədd edilir». «systemctl status mariadb»: inactive (dead), disabled — paket yeniləməsindən sonra xidmət işə salınmayıb.", dev: SRV, cli: FIX.svc,
                note: "Səhər təhvil qeydinə altı düzəlişin hamısını səbəbi ilə yazın — növbəti növbə eyni gecəni yaşamasın."},
        ],
        why: "Altı biletin heç biri «qəza» deyildi: hər biri gündüz edilmiş və yoxlanmamış kiçik dəyişikliyin gecə üzə çıxan nəticəsidir. Növbətçi üçün ən sürətli yol təxmin yox, qatlar üzrə yoxlamadır: «kabel qoşulmayıb» → port, 169.254 → VLAN/DHCP, «daxili işləyir, internet yox» → marşrut, «adla açılmır» → DNS, «bir şəbəkədən açılmır» → süzgəc, «rədd edildi» → xidmət. Bal da bunu ölçür: əvvəl bir-iki dəqiq yoxlama əmri, sonra bir düzəliş — ipucusuz və artıq addımsız.",
    },
    solve(lab) {
        lab.run(SW1, FIX.port);
        lab.run(SW2, FIX.vlan);
        lab.run(PC_WH, ["ipconfig /renew"]);
        lab.run(RT, FIX.route);
        lab.server.sh(SRV, [...FIX.dns, ...FIX.fw, ...FIX.svc]);
    },
    learn: [
        "Növbətçi mühəndis (on-call) — iş saatından kənar nasazlıqlara cavab verən şəxs: əlaməti qəbul edir, təkrarlayır, kök səbəbi tapır, düzəldir və səhər təhvil qeydi yazır.",
        "Aşağıdan yuxarı metod: link və port → VLAN → IP, şlüz, marşrut → DNS → firewall → xidmət. Əlamət hansı qatdan başlamağı deyir.",
        "notconnect / disabled — «show interfaces status»da birincisi kabelin və ya qarşı tərəfin, ikincisi inzibatçının söndürdüyü portun əlamətidir.",
        "VLAN bazası — access portun VLAN-ı kommutatorda yaradılmayıbsa (və ya silinibsə), port heç bir kadr ötürmür, halbuki link yanır.",
        "Susmaya görə marşrut — «show ip route»da «Gateway of last resort». Növbəti addım (next-hop) əlçatmazdırsa, bütün kənar trafik itir.",
        "DNS qeydi köhnələ bilər: server köçürüləndə A qeydi də yenilənməlidir. nslookup adın hansı ünvana çevrildiyini göstərir.",
        "«Timed out» adətən süzgəcdir (paket atılır), «refused» isə portda dinləyən xidmətin olmamasıdır.",
        "systemctl start — xidməti indi işə salır; enable — yüklənmədə avtomatik başladır; «enable --now» hər ikisini edir.",
        "Təhvil qeydi — növbələr arasında dəyişikliklərin siyahısı: nə dəyişdi, niyə və necə geri qaytarılır. «Hər şey işləyir» təhvil qeydi deyil.",
    ],
    cheats: [
        {cmd: "ipconfig /all · ipconfig /renew", text: "Kompüterin ünvanı, şlüzü, DNS-i · DHCP-dən yenidən almaq"},
        {cmd: `tracert ${WEB_IP}`, text: "Paketin hansı addımda dayandığı"},
        {cmd: `nslookup ${PORTAL}`, text: "Adın hansı ünvana çevrildiyi"},
        {cmd: `curl ${SRV_IP}`, text: "Veb-serverin cavabı (timed out / refused / səhifə)"},
        {cmd: "show interfaces status", text: "Portlar: connected / notconnect / disabled və VLAN-lar"},
        {cmd: "show vlan brief", text: "Kommutatorun VLAN bazası və portların bölgüsü"},
        {cmd: "show interfaces trunk", text: "Trunk-lar və onlarda icazəli, aktiv VLAN-lar"},
        {cmd: "show ip route", text: "Marşrut cədvəli və susmaya görə şlüz"},
        {cmd: `ssh admin@${SRV_IP} · sudo -i`, text: "Serverə daxil olmaq · root qabığı"},
        {cmd: `cat ${ZONE}`, text: "DNS zonasının qeydləri"},
        {cmd: `named-checkzone ${DOMAIN} ${ZONE} · rndc reload`, text: "Zonanı yoxlamaq · yenidən yükləmək"},
        {cmd: "ufw status numbered", text: "Firewall qaydaları nömrə ilə"},
        {cmd: "ufw allow from <şəbəkə> to any port 80 proto tcp", text: "Portu yalnız bir şəbəkəyə açmaq"},
        {cmd: "ss -tlnp · systemctl status <xidmət>", text: "Dinlənən portlar · xidmətin vəziyyəti"},
        {cmd: "systemctl enable --now <xidmət>", text: "Xidməti işə salmaq və avtomatik başlatmaq"},
        {cmd: "write memory", text: "Şəbəkə cihazında düzəlişi saxlamaq"},
    ],
};
