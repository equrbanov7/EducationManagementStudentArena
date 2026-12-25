"use strict";
// «Ehtiyat nüsxə: 3-2-1» — rsync/scp/diff/ssh-copy-id əmrləri və ssenarinin yarımçıq, yanlış həlləri.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

const PW = "Nusxe2026lab", NAS = "nusxe@10.70.10.20", FAR = "nusxe@10.80.10.10";
async function start() {
    const sc = (await load("itlab/scenarios/it_backup.js")).default;
    const R = await load("itlab/ui/scenario_runner.js");
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    R.buildWorld(lab, sc);
    return {sc, lab, check: id => lab.checks.run(sc.tasks.find(t => t.id === id).check), sh: (...l) => lab.server.sh("srv", l), at: (dev, ...l) => lab.server.sh(dev, l)};
}
const fixFile = sh => sh(`scp ${NAS}:noyabr/reyestr/2025.csv /srv/arxiv/reyestr/2025.csv`);
const openFar = at => at("far", "ufw allow from 10.70.10.10 to any port 22 proto tcp");

test("disk: sağlam diski çıxarmaq məlumatı itirir, xarabı dəyişmək bərpa edir", async () => {
    const a = await start();
    assert.match(a.check("disk").detail, /xarabdır/);
    a.lab.server.disk.pull("srv", 1);
    assert.match(a.check("disk").detail, /boşdur/);
    a.lab.server.disk.insert("srv", 1, {sizeGB: 960, type: "ssd"});
    a.lab.tick(1);
    assert.match(a.check("disk").detail, /%/);
    a.lab.server.fastForward("srv");
    assert.equal(a.check("disk").ok, true, a.check("disk").detail);
});

test("bərpa: bütün noyabr nüsxəsini üstünə yazmaq yeni qeydləri itirir", async () => {
    const a = await start();
    a.sh(`rsync -av ${NAS}:noyabr/ /srv/arxiv/`);
    assert.match(a.check("berpa").detail, /dekabrın qeydi/);
    const b = await start();
    fixFile(b.sh);
    assert.equal(b.check("berpa").ok, true, b.check("berpa").detail);
});

test("rsync: sondakı / içi köçürür, onsuz qovluğun özü gedir; -n heç nə yazmır; --delete artığı silir", async () => {
    const {lab, sh} = await start(), nas = () => Object.keys(lab.dev("nas").os.files).filter(p => p.startsWith("/home/nusxe/") && !p.includes("noyabr") && !p.includes(".ssh"));
    const before = nas().length;
    assert.match(sh(`rsync -avn /srv/arxiv/ ${NAS}:arxiv/`)[0], /DRY RUN/);
    assert.equal(nas().length, before);
    sh(`rsync -a /srv/arxiv ${NAS}:arxiv/`);
    assert.ok(nas().includes("/home/nusxe/arxiv/arxiv/reyestr/2026.csv"));
    sh(`rsync -a --delete /srv/arxiv/ ${NAS}:arxiv/`);
    assert.ok(nas().includes("/home/nusxe/arxiv/reyestr/2026.csv") && !nas().some(p => p.includes("arxiv/arxiv")));
    assert.match(sh(`rsync -av /srv/arxiv/ ${NAS}:arxiv/`)[0], /files transferred: 0/);
    assert.match(sh(`rsync /srv/arxiv/ ${NAS}:arxiv/`)[0], /skipping directory/);
    assert.match(sh(`scp /srv/yoxdur ${NAS}:arxiv/`)[0], /No such file/);
    assert.match(sh(`scp /root/.ssh/id_ed25519.pub ${NAS}:/etc/x`)[0], /Permission denied/);
});

test("yerli nüsxə pozuq faylla və ya yarımçıq qəbul edilmir", async () => {
    const {sh, check} = await start();
    sh(`rsync -a /srv/arxiv/ ${NAS}:arxiv/`);
    assert.match(check("yerli").detail, /pozuqdur/);
    fixFile(sh);
    assert.match(check("yerli").detail, /fərqlənir/);
    sh(`rsync -a /srv/arxiv/ ${NAS}:arxiv/`);
    assert.equal(check("yerli").ok, true, check("yerli").detail);
});

test("uzaq nüsxə: firewall səhvi, səhv parol, hamıya açmaq", async () => {
    const {sh, at, check} = await start();
    fixFile(sh);
    assert.match(sh(`rsync -a /srv/arxiv/ ${FAR}:arxiv/`)[0], /port 22: Connection timed out/);
    at("far", "ufw allow 22/tcp");
    sh(`rsync -a /srv/arxiv/ ${FAR}:arxiv/`, "yanlis", PW);
    assert.match(check("uzaq").detail, /PC-IT/);
    at("far", "ufw delete allow 22/tcp");
    openFar(at);
    assert.equal(check("uzaq").ok, true, check("uzaq").detail);
});

test("avtomatlaşdırma: açar, vaxt, mənbə və hədəf yoxlanır", async () => {
    const {sh, at, check} = await start(), cron = (...l) => sh("cat > /etc/cron.d/nusxe <<EOF", ...l, "EOF");
    openFar(at);
    const nas = `0 2 * * * root rsync -av /srv/arxiv/ ${NAS}:arxiv/`, far = `30 2 * * * root /usr/bin/rsync -a --delete /srv/arxiv/ ${FAR}:/home/nusxe/arxiv`;
    cron(nas.replace("0 2", "0 12"), far);
    assert.match(check("avto").detail, /hər gecə/);
    cron(nas.replace("/srv/arxiv/ ", "/srv/arxiv "), far);
    assert.match(check("avto").detail, /sonda \//);
    cron(nas);
    assert.match(check("avto").detail, /SRV-UZAQ.*yoxdur/);
    cron(nas, far);
    assert.match(check("avto").detail, /ssh-copy-id/);
    sh(`ssh-copy-id ${FAR}`, PW);
    assert.equal(check("avto").ok, true, check("avto").detail);
    assert.match(sh(`ssh-copy-id ${FAR}`)[0], /already exist/);
});

test("təlim: yerli cp ilə düzəldilən qovluq qəbul edilmir, uzaqdan gətirilən edilir", async () => {
    const {sh, at, check} = await start();
    fixFile(sh); openFar(at);
    sh("mkdir -p /root/sinaq", "cp -r /srv/arxiv /root/sinaq/");
    assert.match(check("telim").detail, /SRV-UZAQ-dan gəlməyib/);
    sh(`ssh-copy-id ${FAR}`, PW, `rsync -a /srv/arxiv/ ${FAR}:arxiv/`, "rm -r /root/sinaq", `scp -r ${FAR}:arxiv /root/sinaq`);
    assert.equal(check("telim").ok, true, check("telim").detail);
    assert.equal(sh("diff -r /root/sinaq /srv/arxiv")[0], "");
});

test("səhvən üstünə yazılan yeni qeydlər gecə nüsxəsindən qaytarıla bilir (dalan yoxdur)", async () => {
    const {sh, check} = await start();
    sh(`rsync -a --delete ${NAS}:noyabr/ /srv/arxiv/`);
    assert.equal(check("berpa").ok, false);
    sh("cp /var/backups/arxiv/reyestr/2026.csv /srv/arxiv/reyestr/2026.csv", "cp /var/backups/arxiv/qeydler/skan-dekabr.txt /srv/arxiv/qeydler/skan-dekabr.txt");
    assert.equal(check("berpa").ok, true, check("berpa").detail);
});

test("DHCP: hovuz sətir-sətir yazılanda ünvanı tez tutan cihaz sonradan şlüzü də alır", async () => {
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    lab.add("rt-4g", {id: "r", name: "R", on: true});
    lab.add("pc", {id: "p", name: "P", on: true});
    lab.connect("r:Gi0/0", "p:eth0", "cat6");
    lab.pc.setDhcp("p");
    const cli = lab.cli("r");
    for (const l of ["enable", "configure terminal", "interface gi0/0", "ip address 10.1.1.1 255.255.255.0", "no shutdown", "exit", "ip dhcp excluded-address 10.1.1.1", "ip dhcp pool A", "network 10.1.1.0 255.255.255.0"]) cli.exec(l);
    for (let i = 0; i < 12; i++) lab.tick(0.5);
    assert.equal(lab.port({dev: "p", port: "eth0"}).l3.ip, "10.1.1.2");
    assert.equal(lab.dev("p").cfg.gateway || "", "");
    cli.exec("default-router 10.1.1.1");
    for (let i = 0; i < 12; i++) lab.tick(0.5);
    assert.equal(lab.dev("p").cfg.gateway, "10.1.1.1");
});
