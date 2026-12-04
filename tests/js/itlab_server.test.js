"use strict";
// SERVER: RAID riyaziyyatı, degraded/rebuild, çılpaq dəmir → BIOS → RAID → ISO → quraşdırıcı → reboot tələsi → login.
const test = require("node:test");
const assert = require("node:assert/strict");
const {setup} = require("./itlab_server_helper");

test("RAID tutumu və minimum disk sayları realdır", async () => {
    const {S} = await setup();
    const cap = S.raidCapacity, val = S.raidValidate;
    assert.equal(cap(0, [960, 960]), 1920);
    assert.equal(cap(1, [960, 960]), 960);
    assert.equal(cap(5, [960, 960, 960]), 1920);
    assert.equal(cap(6, [960, 960, 960, 960]), 1920);
    assert.equal(cap(10, [960, 960, 960, 960]), 1920);
    assert.equal(cap(5, [960, 480, 960]), 960, "ən kiçik disk hamını məhdudlaşdırır");
    assert.equal(val(5, 2).code, "few-disks");
    assert.equal(val(6, 3).code, "few-disks");
    assert.equal(val(1, 3).code, "many-disks");
    assert.equal(val(10, 5).code, "odd-disks");
    assert.equal(val(10, 4), null);
    assert.equal(val(7, 4).code, "bad-level");
});

test("disk xarab olur → degraded → dəyişdirilir → rebuild → optimal; hot spare özü işə düşür", async () => {
    const {lab, srv} = await setup();
    lab.add("srv-1u", {id: "s"});
    assert.equal(srv.raid.create("s", {level: 5, disks: [0, 1]}).error, "few-disks");
    const r = srv.raid.create("s", {level: 5, disks: [0, 1, 2]});
    assert.ok(r.ok);
    assert.equal(r.array.sizeGB, 1920);
    assert.equal(srv.raid.create("s", {level: 0, disks: [2, 3]}).error, "disk-used");
    srv.raid.fail("s", 1);
    assert.equal(srv.raid.list("s")[0].state, "degraded");
    assert.equal(lab.checks.run({type: "raid", dev: "s"}).ok, false);
    srv.raid.replace("s", 1);
    assert.equal(srv.raid.list("s")[0].state, "rebuilding");
    lab.tick(5);
    const mid = srv.raid.list("s")[0].progress;
    assert.ok(mid > 0 && mid < 100, `rebuild gedişi sim vaxtı ilə: ${mid}`);
    srv.fastForward("s");
    assert.equal(srv.raid.list("s")[0].state, "optimal");
    assert.ok(lab.checks.run({type: "raid", dev: "s", level: 5, minGB: 1900}).ok);
    // hot spare
    assert.ok(srv.raid.spare("s", 3).ok);
    srv.raid.fail("s", 0);
    const arr = srv.raid.list("s")[0];
    assert.equal(arr.state, "rebuilding");
    assert.deepEqual([...arr.disks].sort(), [1, 2, 3]);
    srv.fastForward("s");
    assert.equal(srv.raid.list("s")[0].state, "optimal");
    // RAID 5 iki itkiyə dözmür
    srv.raid.fail("s", 1); srv.raid.fail("s", 2);
    assert.equal(srv.raid.list("s")[0].state, "failed");
});

test("RAID 0-da bir disk itkisi = məlumat itkisi: işləyən OS panic olur, sonra yüklənmir", async () => {
    const {lab, srv} = await setup();
    lab.add("srv-1u", {id: "s"});
    assert.ok(srv.provision("s", {os: "linux", raid: {level: 0, disks: [0, 1]}, hostname: "db1"}).ok);
    assert.equal(lab.dev("s").os.state, "running");
    srv.raid.fail("s", 0);
    assert.equal(lab.dev("s").os.state, "panic");
    assert.match(srv.text("s"), /Kernel panic/);
    srv.power("s", "reset"); srv.fastForward("s");
    assert.equal(lab.dev("s").os.state, "no-boot");
    assert.match(srv.text("s"), /No bootable device/);
});

test("çılpaq dəmirdən girişə qədər: POST → BIOS → RAID utiliti → ISO → quraşdırıcı → reboot tələsi → login", async () => {
    const {lab, srv, net} = await setup();
    lab.add("srv-1u", {id: "s", name: "SRV1"});
    const os = () => lab.dev("s").os;
    const key = k => srv.input("s", {key: k});
    assert.equal(srv.screen("s").kind, "off");
    srv.power("s", "on");
    assert.equal(os().state, "post");
    lab.tick(1);
    assert.match(srv.text("s"), /Memory Test/);
    assert.ok(srv.screen("s").keys.some(k => k.key === "f2"));
    // boş server: yüklənə bilən qurğu yoxdur
    srv.fastForward("s");
    assert.equal(os().state, "no-boot");
    assert.match(srv.text("s"), /No virtual disk configured/);
    assert.match(srv.text("s"), /PXE-E/);
    // BIOS: F2 → Advanced → VT Enabled → F10 → Yes
    key("enter");
    assert.equal(os().state, "post");
    assert.ok(key("f2"));
    lab.tick(6);
    assert.equal(os().state, "setup");
    assert.equal(srv.screen("s").theme, "bios");
    key("right");
    assert.equal(srv.screen("s").page, "advanced");
    key("enter");
    key("f10");
    assert.equal(srv.screen("s").dialog.id, "save");
    key("enter");
    assert.equal(os().state, "post", "saxlayandan sonra server yenidən başlayır");
    assert.equal(lab.dev("s").hw.bios.vt, true);
    // RAID utiliti: F10 → Create → RAID 1, yuva 0 və 1
    key("f10"); lab.tick(6);
    assert.equal(srv.screen("s").theme, "raid");
    srv.input("s", {action: "go-create"});
    srv.input("s", {set: 5, id: "level"});
    srv.input("s", {set: true, id: "d0"}); srv.input("s", {set: true, id: "d1"});
    srv.input("s", {action: "create"});
    assert.match(srv.screen("s").error, /at least 3/);
    srv.input("s", {set: 1, id: "level"});
    srv.input("s", {action: "create"});
    assert.equal(srv.screen("s").dialog.id, "created");
    key("enter");
    assert.equal(srv.raid.list("s")[0].sizeGB, 960);
    key("esc"); key("enter");                         // Exit → Yes
    srv.fastForward("s");
    assert.equal(os().state, "no-boot");
    assert.match(srv.text("s"), /No operating system found/);
    // ISO → quraşdırıcı
    assert.ok(srv.bmc.mount("s", "linux-server-24").ok);
    key("enter"); srv.fastForward("s");
    assert.equal(os().state, "installer");
    assert.equal(srv.screen("s").page, "lang");
    // sehrbaz yoxlamaları: şəbəkədən kənar şlüz, zəif parol
    let res = srv.install("s", {hostname: "web1", user: "admin", pass: "Parol12345", addr: "192.168.10.10/24", gw: "192.168.20.1", dns: "192.168.10.1"});
    assert.equal(res.ok, false);
    assert.match(res.detail, /not in the subnet/);
    srv.input("s", {set: "192.168.10.1", id: "gw"});
    res = srv.install("s", {hostname: "web1", user: "admin", pass: "qisa", addr: "192.168.10.10/24", gw: "192.168.10.1", dns: "192.168.10.1"});
    assert.equal(res.page, "profile");
    assert.match(res.detail, /at least 8 characters/);
    net.dns = true;
    res = srv.install("s", {hostname: "web1", user: "admin", pass: "Parol12345", addr: "192.168.10.10/24", gw: "192.168.10.1", dns: "192.168.10.1", sets: []});
    assert.deepEqual({ok: res.ok, state: res.state}, {ok: true, state: "installer"});
    assert.equal(srv.screen("s").page, "done");
    // tələ: ISO çıxarılmayıb, CD birincidir → yenə quraşdırıcı
    srv.input("s", {action: "reboot"}); srv.fastForward("s");
    assert.equal(os().state, "installer");
    assert.equal(srv.screen("s").page, "lang");
    assert.ok(os().installed, "quraşdırılmış sistem diskdə qalır");
    srv.bmc.eject("s"); srv.power("s", "reset");
    for (let i = 0; i < 8; i++) lab.tick(1);
    assert.equal(os().state, "booting");
    assert.match(srv.text("s"), /Loading Linux/);
    srv.fastForward("s");
    assert.equal(os().state, "running");
    assert.deepEqual(srv.screen("s"), {kind: "console", distro: "linux", hostname: "web1"});
    assert.ok(lab.checks.run({type: "os", dev: "s", hostname: "web1", distro: "linux"}).ok);
    // konsol: login
    const sh = lab.cli("s");
    assert.equal(sh.prompt(), "web1 login: ");
    sh.exec("admin");
    assert.equal(sh.prompt(), "Password: ");
    assert.equal(sh.exec("yanlis").lines.join("\n").includes("Login incorrect"), true);
    sh.exec("admin");
    assert.match(sh.exec("Parol12345").lines.join("\n"), /Welcome to Linux Server/);
    assert.equal(sh.prompt(), "admin@web1:~$ ");
    assert.match(lab.run("s", ["ip -br a"])[0], /eno1\s+UP\s+192\.168\.10\.10\/24/);
});

test("quraşdırıcı: massiv yoxdursa disk tapılmır; manual bölmələr massivin ölçüsünə görə yoxlanır", async () => {
    const {lab, srv} = await setup();
    lab.add("srv-1u", {id: "s"});
    srv.bmc.mount("s", "linux-server-24");
    srv.power("s", "on"); srv.fastForward("s");
    let res = srv.install("s", {hostname: "a1", user: "admin", pass: "Parol12345", mode: "none"});
    assert.equal(res.ok, false);
    assert.equal(res.page, "storage");
    assert.match(srv.text("s"), /No disks were detected/);
    srv.raid.create("s", {level: 1, disks: [0, 1]});
    srv.power("s", "reset"); srv.fastForward("s");
    res = srv.install("s", {hostname: "a1", user: "admin", pass: "Parol12345", mode: "none", scheme: "manual", parts: {boot: 2, root: 900, swap: 64, var: 50}});
    assert.match(res.detail, /exceed the disk/);
    srv.power("s", "reset"); srv.fastForward("s");
    res = srv.install("s", {hostname: "a1", user: "admin", pass: "Parol12345", mode: "none", scheme: "manual", parts: {boot: 2, root: 100, swap: 8, var: 200}});
    assert.ok(res.ok, JSON.stringify(res));
    srv.bmc.eject("s"); srv.power("s", "reset"); srv.fastForward("s");
    assert.ok(lab.checks.run({type: "disk", dev: "s", mount: "/var", maxUsePct: 50}).ok);
    assert.match(srv.sh("s", ["df -h /var/log"])[0], /\/dev\/sda4\s+200G/);
});

test("BMC: standart parol xəbərdarlığı, şəbəkə yoxlaması, qida idarəsi, sensorlar, SEL", async () => {
    const {lab, srv} = await setup();
    lab.add("srv-1u", {id: "s"});
    assert.equal(srv.bmc.reach("s").error, "no-link");
    lab.add("srv-1u", {id: "t"});
    lab.connect("s:bmc", "t:eno2");
    assert.equal(srv.bmc.reach("s").error, "no-ip");
    assert.equal(srv.bmc.setNetwork("s", {ip: "10.10.99.21", mask: "255.255.255.0", gateway: "10.10.98.1"}).error, "bad-gateway");
    assert.ok(srv.bmc.setNetwork("s", {ip: "10.10.99.21", mask: "255.255.255.0", gateway: "10.10.99.1"}).ok);
    assert.ok(srv.bmc.reach("s").ok);
    assert.ok(lab.checks.run({type: "bmc", dev: "s", ip: "10.10.99.21"}).ok);
    let info = srv.bmc.info("s");
    assert.equal(info.defaultCreds, true);
    assert.equal(info.power.on, false, "server sönülüdür, BMC isə işləyir");
    assert.equal(srv.bmc.login("s", "admin", "admin"), true);
    assert.equal(srv.bmc.setPassword("s", "qisa").error, "weak");
    assert.ok(srv.bmc.setPassword("s", "BmcParol2026").ok);
    assert.ok(lab.checks.run({type: "bmc", dev: "s", password: "changed"}).ok);
    assert.ok(srv.bmc.power("s", "on").ok);
    assert.equal(lab.dev("s").os.state, "post");
    info = srv.bmc.info("s");
    assert.ok(info.sensors.find(x => x.id === "fan1").value > 0);
    assert.ok(info.sel.some(e => /powered on/.test(e.text)));
    // BMC-dən birdəfəlik «BIOS-a gir»
    srv.bmc.bootOnce("s", "bios"); srv.bmc.power("s", "reset"); srv.fastForward("s");
    assert.equal(lab.dev("s").os.state, "setup");
    // qida kəsilsə BMC də sönür
    lab.dev("s").power.fed = false; lab.changed("power");
    assert.equal(lab.dev("s").os.state, "off");
    assert.equal(srv.bmc.reach("s").error, "no-power");
});
