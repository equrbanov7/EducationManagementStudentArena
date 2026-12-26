"use strict";
// «Növbətçi mühəndis: növbə» — altı müstəqil bilet (port, VLAN, marşrut, DNS, firewall, xidmət) və bal rejimi:
// yarımçıq/yanlış həllər qəbul edilmir, hər düzəliş yalnız öz biletini bağlayır, «Növbə hesabatı» ipucu və əmr sayına görə hesablanır.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");

const PASS = "Sirvan2026gece", SRV = "10.60.30.10", ZONE = "/etc/bind/db.sirvankargo.az";
const IDS = ["bilet-1", "bilet-2", "bilet-3", "bilet-4", "bilet-5", "bilet-6"];
// Tələbənin yolu: şəbəkə cihazlarında CLI, serverdə PC-NOVBE-dən ssh + sudo (bütün sətirlər «addım» sayılır).
const LOGIN = [`ssh admin@${SRV}`, PASS, "sudo -i", PASS];
const FIX = {
    "bilet-1": lab => lab.run("sw1", ["enable", "configure terminal", "interface gi0/5", "no shutdown", "end"]),
    "bilet-2": lab => { lab.run("sw2", ["enable", "configure terminal", "vlan 20", "end"]); lab.run("pca", ["ipconfig /renew"]); },
    "bilet-3": lab => lab.run("rt1", ["enable", "configure terminal", "no ip route 0.0.0.0 0.0.0.0 203.0.113.254", "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "end"]),
    "bilet-4": lab => lab.server.sh("srv", [`sed -i 's/10.60.30.11/${SRV}/' ${ZONE}`, "rndc reload"]),
    "bilet-5": lab => lab.server.sh("srv", ["ufw allow from 10.60.20.0/24 to any port 80 proto tcp"]),
    "bilet-6": lab => lab.server.sh("srv", ["systemctl enable --now mariadb"]),
};

async function start() {
    const sc = (await load("itlab/scenarios/it_oncall.js")).default;
    const R = await load("itlab/ui/scenario_runner.js");
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    R.buildWorld(lab, sc);
    const check = id => lab.checks.run(sc.tasks.find(t => t.id === id).check);
    const settle = () => { for (let i = 0; i < 20; i++) lab.tick(0.5); };
    return {sc, lab, check, settle, open: () => IDS.filter(id => !check(id).ok), sh: (...l) => lab.server.sh("srv", l), row: (id, ui) => sc.score(lab, ui).rows.find(r => r.id === id)};
}

test("build: altı biletin hamısı açıqdır, sayğac sıfırdan başlayır, hesabat boşdur", async () => {
    const {sc, lab, open} = await start();
    assert.equal(sc.title, "Növbətçi mühəndis: növbə");
    assert.deepEqual(open(), IDS);
    assert.equal(lab.flags.cmds, 0, "qurma əmrləri addım sayılmamalıdır");
    const rep = sc.score(lab, {hintsUsed: {}});
    assert.equal(rep.done, false);
    assert.equal(rep.points, 0);
    assert.equal(rep.total, "0 / 600");
    assert.equal(rep.rows.length, 6);
    assert.ok(rep.rows.every(r => r.state === "open"));
    assert.match(rep.note, /yalnız oyundur/);
    assert.match(rep.note, /qiymətə və davamiyyətə aidiyyəti yoxdur/);
    assert.ok(sc.brief.some(p => /qiymətə və davamiyyətə aidiyyəti yoxdur/.test(p)), "giriş mətnində də yazılmalıdır");
});

test("nasazlıqlar müstəqildir: hər düzəliş yalnız öz biletini bağlayır", async () => {
    for (const id of IDS) {
        const {lab, open, settle} = await start();
        FIX[id](lab);
        settle();
        assert.deepEqual(open(), IDS.filter(x => x !== id), `yalnız ${id} bağlanmalıdır`);
    }
});

test("əlamətlər real alətlərlə görünür: disabled port, itmiş VLAN, köhnə şlüz, köhnə A qeydi, ufw, dayanmış xidmət", async () => {
    const {lab, sh} = await start();
    assert.match(lab.run("sw1", ["enable", "show interfaces status"])[1], /Gi0\/5\s+PC-DISPETCER\s+disabled/);
    assert.doesNotMatch(lab.run("sw2", ["enable", "show vlan brief"])[1], /^20\s/m);
    assert.match(lab.run("pca", ["ipconfig"])[0], /169\.254\./);
    assert.match(lab.run("rt1", ["enable", "show ip route"])[1], /Gateway of last resort is 203\.0\.113\.254/);
    assert.match(lab.run("pcn", ["nslookup portal.sirvankargo.az"])[0], /10\.60\.30\.11/);
    const [fw, db] = sh("ufw status numbered", "systemctl status mariadb");
    assert.match(fw, /80\/tcp\s+ALLOW IN\s+10\.60\.10\.0\/24/);
    assert.doesNotMatch(fw, /10\.60\.20\.0/);
    assert.match(db, /disabled/);
    assert.match(db, /inactive \(dead\)/);
});

test("bilet 2 və 3: portu başqa VLAN-a keçirmək və köhnə marşrutu saxlamaq qəbul edilmir", async () => {
    const {lab, check, settle} = await start();
    lab.run("sw2", ["enable", "configure terminal", "interface gi0/9", "switchport access vlan 10", "end"]);
    lab.run("pca", ["ipconfig /renew"]);
    settle();
    assert.equal(check("bilet-2").ok, false);
    lab.run("sw2", ["configure terminal", "vlan 20", "interface gi0/9", "switchport access vlan 20", "end"]);
    lab.run("pca", ["ipconfig /renew"]);
    settle();
    assert.equal(check("bilet-2").ok, true, check("bilet-2").detail);

    lab.run("rt1", ["enable", "configure terminal", "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "end"]);
    assert.equal(check("bilet-3").ok, false, "köhnə şlüzə marşrut qalıb");
    lab.run("rt1", ["configure terminal", "no ip route 0.0.0.0 0.0.0.0 203.0.113.254", "end"]);
    assert.equal(check("bilet-3").ok, true, check("bilet-3").detail);
});

test("bilet 4–6: zonanı düzəltmədən yenidən başlatmaq, ufw-ni söndürmək, SSH-ı anbara açmaq, yalnız «start» — qəbul edilmir", async () => {
    const {check, sh} = await start();
    sh("systemctl restart named");
    assert.match(check("bilet-4").detail, /10\.60\.30\.11/);
    sh(`sed -i 's/10.60.30.11/${SRV}/' ${ZONE}`, "systemctl restart named");
    assert.equal(check("bilet-4").ok, true, check("bilet-4").detail);

    sh("ufw disable");
    assert.match(check("bilet-5").detail, /ufw/);
    sh("ufw enable", "ufw allow from 10.60.20.0/24");
    assert.match(check("bilet-5").detail, /22-ci port|SSH/);
    sh("ufw delete allow from 10.60.20.0/24", "ufw allow from 10.60.20.0/24 to any port 80 proto tcp");
    assert.equal(check("bilet-5").ok, true, check("bilet-5").detail);

    sh("systemctl start mariadb");
    assert.match(check("bilet-6").detail, /enable edilməyib/);
    sh("systemctl enable mariadb");
    assert.equal(check("bilet-6").ok, true, check("bilet-6").detail);
});

test("bal: ipucusuz və normadan az əmrlə 100; hər ipucu −20; artıq əmr −2; alt hədd 40", async () => {
    const {sc, lab, check, row, settle} = await start();
    lab.run("sw1", ["enable", "show interfaces status", "configure terminal", "interface gi0/5", "no shutdown", "end"]);
    settle();
    assert.equal(lab.flags.cmds, 6, "hər konsol əmri bir addımdır");
    assert.equal(check("bilet-1").ok, true);
    assert.deepEqual(lab.flags["oncall:bilet-1"], {at: 6, sol: false});
    assert.deepEqual(row("bilet-1", {hintsUsed: {}}).cells, [0, 6, 100]);
    assert.deepEqual(row("bilet-1", {hintsUsed: {"bilet-1": 2}}).cells, [2, 6, 60]);
    assert.equal(row("bilet-1", {hintsUsed: {"bilet-1": 3}}).points, 40);

    // bilet 3: 12 əmrlik normadan 9 əmr artıq → 100 − 18 = 82; addımlar əvvəlki bağlanışdan sayılır
    lab.run("rt1", ["enable", ...Array(15).fill("show ip route"), "configure terminal", "no ip route 0.0.0.0 0.0.0.0 203.0.113.254", "ip route 0.0.0.0 0.0.0.0 203.0.113.1", "end", "write memory"]);
    assert.equal(check("bilet-3").ok, true);
    assert.deepEqual(row("bilet-3", {}).cells, [0, 21, 82]);
    assert.equal(check("bilet-1").ok, true);
    assert.deepEqual(lab.flags["oncall:bilet-1"], {at: 6, sol: false}, "bağlanış bir dəfə yazılır");

    // bilet 6: 60 artıq əmr → alt hədd 40 (mənfi olmur)
    lab.run("pcn", [...LOGIN, ...Array(66).fill("systemctl status mariadb"), "systemctl enable --now mariadb"]);
    assert.equal(check("bilet-6").ok, true, check("bilet-6").detail);
    assert.equal(row("bilet-6", {}).points, 40);
    const rep = sc.score(lab, {hintsUsed: {"bilet-1": 1}});
    assert.equal(rep.points, 80 + 82 + 40);
    assert.equal(rep.done, false);
    assert.match(rep.verdict, /3\/6/);
});

test("bal: hazır həll açılandan sonra bağlanan bilet 40 alır; solve() sonrası hesabat tamamlanır və saxlamadan bərpa olunur", async () => {
    const {sc, lab, check, settle, row} = await start();
    FIX["bilet-1"](lab);
    settle();
    assert.equal(check("bilet-1").ok, true);
    lab.flag("solution");                                             // «Həllə bax» təsdiqləndi
    sc.solve(lab);
    settle();
    for (const id of IDS) assert.equal(check(id).ok, true, `${id}: ${check(id).detail}`);
    assert.equal(row("bilet-1", {}).points, 100);
    for (const id of IDS.slice(1)) assert.equal(row(id, {}).points, 40, id);
    const rep = sc.score(lab, {});
    assert.equal(rep.done, true);
    assert.equal(rep.points, 100 + 5 * 40);
    assert.match(rep.verdict, /Növbə/);

    const {createFullLab} = await load("itlab/sim/index.js");
    const again = createFullLab();
    again.scenario = sc;
    assert.equal(again.load(JSON.parse(JSON.stringify(lab.save()))), true);
    again.flags = JSON.parse(JSON.stringify(lab.flags));
    assert.deepEqual(sc.score(again, {}).rows.map(r => r.points), rep.rows.map(r => r.points));
});

test("əmr sayğacı (lab.flags.cmds) boş sətri saymır və başqa ssenarilərin bayraqlarını pozmur", async () => {
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    lab.add("sw-24g", {id: "s", name: "S", on: true});
    lab.run("s", ["enable", "", "   ", "show vlan brief"]);
    assert.equal(lab.flags.cmds, 2);
    assert.equal(lab.flags.cli, true);
    assert.equal(lab.flags["cli:show"], true);
    assert.equal(lab.checks.run({type: "visited", what: "cli"}).ok, true);
});

// ── UI: «Növbə hesabatı» kartı tapşırıq panelində ──
let dom, App;
const live = [];
before(async () => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: false});
    global.window = dom.window;
    global.document = dom.window.document;
    global.ResizeObserver = class { observe() {} disconnect() {} };
    global.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 16);
    global.cancelAnimationFrame = id => clearTimeout(id);
    App = await load("itlab/ui/app.js");
});
after(() => { for (const inst of live.splice(0)) inst.destroy(); dom.window.close(); delete global.window; delete global.document; });

function mount(scenario, saved = null) {
    const viewport = document.createElement("div");
    document.body.append(viewport);
    const ctx = {viewport, stage: null, time: {paused: false, scale: 1}, saved, completed: [], changed() {}, complete(id) { ctx.completed.push(id); }, toast() {}, hint() {}, announce() {}, sound: {play() {}}};
    const inst = App.mountItLab(ctx, scenario, {installUi() {}});
    live.push(inst);
    return {ctx, inst, app: viewport.querySelector(".itl-app")};
}

test("UI: hesabat kartı görünür, ipucu balı azaldır, növbə bitəndə yekun çıxır və saxlamadan sonra qalır", async () => {
    const sc = (await load("itlab/scenarios/it_oncall.js")).default;
    const {ctx, inst, app} = mount(sc);
    app.querySelector(".itl-modal-foot .itl-btn").click();
    const card = () => app.querySelector(".itl-score");
    assert.ok(card(), "bal kartı yoxdur");
    assert.equal(card().querySelectorAll("tbody tr").length, 6);
    assert.equal(card().querySelector("header strong").textContent, "0 / 600");
    assert.match(card().querySelector(".itl-score-note").textContent, /qiymətə və davamiyyətə aidiyyəti yoxdur/);
    assert.equal(card().querySelectorAll("[style]").length, 0, "kartda inline style olmamalıdır");

    inst.ui.tasks.nextHint();                                         // bilet 1-in ilk ipucu
    assert.equal(inst.ui.state.hintsUsed["bilet-1"], 1);
    FIX["bilet-1"](inst.lab);
    for (let i = 0; i < 20; i++) inst.lab.tick(0.5);
    inst.evaluate();
    assert.deepEqual(ctx.completed, ["bilet-1"]);
    const first = card().querySelector("tbody tr");
    assert.deepEqual([...first.querySelectorAll("td")].map(td => td.textContent), ["1", "5", "80"]);
    assert.ok(first.classList.contains("is-ok"));

    sc.solve(inst.lab);
    for (let i = 0; i < 20; i++) inst.lab.tick(0.5);
    inst.evaluate();
    assert.equal(ctx.completed.length, 6);
    assert.ok(card().classList.contains("is-done"));
    const total = card().querySelector("header strong").textContent;
    assert.match(total, /^\d+ \/ 600$/);
    assert.ok(app.querySelector(".itl-close"), "növbəni bağlama forması");

    const saved = JSON.parse(JSON.stringify(inst.save()));
    assert.equal(saved.ui.flags["oncall:bilet-1"].at, 5);
    inst.destroy();
    const again = mount(sc, saved);
    assert.equal(again.app.querySelector(".itl-score header strong").textContent, total, "bal saxlamadan sonra dəyişməməlidir");
});

test("UI: `score` verməyən ssenaridə bal kartı yoxdur (geriyə uyğunluq)", async () => {
    const lan = (await load("itlab/scenarios/it_lan.js")).default;
    const {app} = mount(lan);
    assert.equal(app.querySelector(".itl-score"), null);
    assert.equal(app.querySelectorAll(".itl-task").length, lan.tasks.length);
});
