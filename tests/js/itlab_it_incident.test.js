"use strict";
// «Təhlükəsizlik insidenti: jurnaldan hesabata» — ssenarinin məntiqi: yarımçıq və yanlış həllər qəbul edilmir.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function start() {
    const sc = (await load("itlab/scenarios/it_incident.js")).default;
    const R = await load("itlab/ui/scenario_runner.js");
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    R.buildWorld(lab, sc);
    return {sc, lab, check: id => lab.checks.run(sc.tasks.find(t => t.id === id).check), sh: (...l) => lab.server.sh("srv", l)};
}

test("jurnal hadisəni göstərir: qonaq kompüterindən cəhdlər, sonra praktikant girişi", async () => {
    const {lab} = await start();
    const rows = lab.dev("srv").os.authlog.map(r => r.text);
    assert.ok(rows.length < 60, "tələbənin öz sətirləri üçün yer qalır (həd 80)");
    assert.ok(rows.filter(t => /Failed password/.test(t) && t.includes("10.90.30.77")).length >= 30);
    assert.equal(rows.filter(t => /Accepted/.test(t) && t.includes("10.90.30.77")).length, 2);
});

test("sübut: yarımçıq nüsxə qəbul edilmir, bütöv nüsxə edilir", async () => {
    const {check, sh} = await start();
    sh("mkdir -p /root/hadise", "tail -5 /var/log/auth.log > /root/hadise/auth.log");
    assert.equal(check("subut").ok, false);
    sh("cp /var/log/auth.log /root/hadise/auth.log");
    assert.equal(check("subut").ok, true, check("subut").detail);
});

test("təcrid: tək ünvanı bağlamaq, köhnə qaydanı saxlamaq və ya hər şeyi bağlamaq azdır", async () => {
    const {check, sh} = await start();
    sh("ufw delete allow 22/tcp", "ufw deny from 10.90.30.77 to any port 22 proto tcp", "ufw allow 22/tcp", "ufw enable");
    assert.match(check("tecrid").detail, /FOYE-PC2/);
    sh("ufw reset", "ufw enable");
    assert.match(check("tecrid").detail, /PC-IT/);
    sh("ufw allow from 10.90.20.0/24 to any port 22 proto tcp");
    assert.match(check("tecrid").detail, /80-ci port/);
    sh("ufw allow 80/tcp");
    assert.equal(check("tecrid").ok, true, check("tecrid").detail);
});

test("hesablar: cron, proses və sudo qalarsa — qəbul edilmir; qanuni hesab bağlansa da", async () => {
    const {check, sh} = await start();
    sh("usermod -L praktikant");
    assert.match(check("hesablar").detail, /sudo/);
    sh("gpasswd -d praktikant sudo", "userdel -r svc-update");
    assert.match(check("hesablar").detail, /cron/);
    sh("rm /etc/cron.d/svc-update");
    assert.match(check("hesablar").detail, /proses/);
    sh("pkill svc-update");
    assert.equal(check("hesablar").ok, true, check("hesablar").detail);
    sh("usermod -L rena");
    assert.equal(check("hesablar").ok, false);
});

test("bərpa: korlanmış və həddən artıq köhnə nüsxə keçmir", async () => {
    const {check, sh} = await start();
    sh("cp /var/backups/sayt/index-12-04.html /var/www/html/index.html");
    assert.equal(check("berpa").ok, false);
    sh("cp /var/backups/sayt/index-12-02.html /var/www/html/index.html");
    assert.match(check("berpa").detail, /qış turları/);
    sh("cp /var/backups/sayt/index-12-03.html /var/www/html/index.html");
    assert.equal(check("berpa").ok, true, check("berpa").detail);
});

test("möhkəmləndirmə: sshd-də ilk sətir işləyir, praktikant siyahıda ola bilməz", async () => {
    const {check, sh} = await start();
    sh("sed -i 's/^PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config", "echo \"MaxAuthTries 3\" >> /etc/ssh/sshd_config", "echo \"AllowUsers admin rena praktikant\" >> /etc/ssh/sshd_config");
    assert.match(check("mohkem").detail, /AllowUsers/);
    sh("sed -i 's/ praktikant//' /etc/ssh/sshd_config", "sshd -t", "systemctl restart ssh");
    assert.equal(check("mohkem").ok, true, check("mohkem").detail);
});

test("hesabat: boş şablon və yanlış fakt keçmir", async () => {
    const {check, sh} = await start();
    sh("mkdir -p /root/hadise", "cp /var/backups/hesabat-sablon.txt /root/hadise/hesabat.txt");
    assert.match(check("hesabat").detail, /MENBE/);
    const write = (ip, at) => sh("write /root/hadise/hesabat.txt <<EOF", `MENBE: ${ip}`, "HESAB: praktikant", `GIRIS: ${at}`, "TEDBIR: hesab bağlandı, sayt bərpa olundu", "EOF");
    write("10.90.20.50", "02:41");
    assert.equal(check("hesabat").ok, false);
    write("10.90.30.77", "2:41");
    assert.equal(check("hesabat").ok, true, check("hesabat").detail);
});

test("PC-dən ssh ilə açılan serverdə nano faylı məhz həmin serverdə yazır", async () => {
    const {lab} = await start();
    const s = lab.cli("pcit");
    for (const line of ["ssh admin@10.90.10.10", "Goygol2026srv", "sudo -i", "Goygol2026srv"]) s.exec(line);
    const res = s.exec("nano /root/qeyd.txt");
    assert.equal(res.editor?.path, "/root/qeyd.txt");
    assert.equal(res.editor.write("/root/qeyd.txt", "salam"), null);
    assert.equal(lab.server.readFile("srv", "/root/qeyd.txt"), "salam\n");
});
