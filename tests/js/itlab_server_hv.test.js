"use strict";
// SERVER: vHost hipervizoru (VT tələbi, VM limitləri, vSwitch/port qrupu, VM-də OS quraşdırma, snapshot), rescue,
// ssh iç-içə sessiya və real şəbəkə mühərriki ilə inteqrasiya (apt → provayder buludu).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {load, ROOM} = require("./itlab_helper");
const {setup, linuxServer} = require("./itlab_server_helper");

async function hvHost() {
    const ctx = await setup();
    ctx.lab.add("srv-1u", {id: "hv1", name: "HV1"});
    return ctx;
}

test("vHost quraşdırıcısı VT söndürülübsə dayanır; BIOS-da açandan sonra quraşdırılır və DCUI idarəetmə ünvanını göstərir", async () => {
    const {lab, srv} = await hvHost();
    srv.raid.create("hv1", {level: 10, disks: [0, 1, 2, 3]});
    srv.bmc.mount("hv1", "vhost-8");
    srv.power("hv1", "on"); srv.fastForward("hv1");
    assert.equal(srv.screen("hv1").theme, "vhost");
    let res = srv.install("hv1", {pass: "VhostParol1"});
    assert.equal(res.error, "compat");
    assert.match(srv.text("hv1"), /Hardware virtualization is not enabled/);
    assert.ok(srv.bios.set("hv1", {vt: true, order: ["disk", "cd", "pxe"]}).ok);
    srv.power("hv1", "reset");
    srv.bmc.bootOnce("hv1", "cd"); srv.power("hv1", "reset"); srv.fastForward("hv1");
    assert.equal(lab.dev("hv1").os.state, "installer", "BMC-dən birdəfəlik CD yüklənməsi");
    res = srv.install("hv1", {pass: "VhostParol1"});
    assert.ok(res.ok, JSON.stringify(res));
    srv.input("hv1", {action: "reboot"}); srv.fastForward("hv1");
    const os = lab.dev("hv1").os;
    assert.deepEqual([os.state, os.distro], ["running", "vhost"], "disk birincidir — ISO qalsa da hipervizor yüklənir");
    assert.match(srv.text("hv1"), /To manage this host, go to:/);
    assert.match(srv.text("hv1"), /no management IP address/);
    // DCUI: F2 → parol → idarəetmə şəbəkəsi
    srv.input("hv1", {key: "f2"});
    srv.input("hv1", {set: "yanlis", id: "pw"}); srv.input("hv1", {action: "auth"});
    assert.match(srv.screen("hv1").error, /incorrect password/);
    srv.input("hv1", {set: "VhostParol1", id: "pw"}); srv.input("hv1", {action: "auth"});
    srv.input("hv1", {action: "go-net"});
    for (const [id, v] of [["dhcp", false], ["ip", "10.10.20.5"], ["mask", "255.255.255.0"], ["gw", "10.10.20.1"], ["hostname", "hv1"]]) assert.ok(srv.input("hv1", {set: v, id}), id);
    srv.input("hv1", {action: "apply-net"});
    srv.input("hv1", {action: "close"});
    assert.match(srv.text("hv1"), /10\.10\.20\.5\/ \(STATIC\)/);
    assert.equal(lab.dev("hv1").ports[0].l3.ip, "10.10.20.5");
    assert.ok(lab.dev("hv1").services.some(s => s.name === "https" && s.port === 443));
    assert.ok(lab.checks.run({type: "os", dev: "hv1", distro: "vhost-8", hostname: "hv1"}).ok);
});

test("VM limitləri: vCPU/RAM/disk hostla məhdudlaşır, overcommit xəbərdarlıqdır, RAM çatmasa VM işə düşmür", async () => {
    const {lab, srv} = await hvHost();
    assert.ok(srv.provision("hv1", {os: "vhost", raid: {level: 1, disks: [0, 1]}, ip: "10.10.20.5/24", gateway: "10.10.20.1"}).ok);
    const st = srv.hv.stats("hv1");
    assert.deepEqual([st.cpu.logical, st.ram.totalGB, st.ds.sizeGB], [16, 32, 952]);
    assert.equal(srv.vm.create("hv1", {name: "boyuk", vcpu: 17, ramGB: 4, diskGB: 40}).error, "vcpu-limit");
    assert.equal(srv.vm.create("hv1", {name: "boyuk", vcpu: 4, ramGB: 31, diskGB: 40}).error, "ram-limit");
    assert.equal(srv.vm.create("hv1", {name: "boyuk", vcpu: 4, ramGB: 8, diskGB: 2000}).error, "disk-full");
    assert.equal(srv.vm.create("hv1", {name: "a", vcpu: 2, ramGB: 4, group: "Yoxdur"}).error, "no-portgroup");
    const a = srv.vm.create("hv1", {name: "web-vm", vcpu: 4, ramGB: 16, diskGB: 80});
    assert.ok(a.ok && !a.warn.length);
    assert.equal(srv.vm.create("hv1", {name: "web-vm", vcpu: 1, ramGB: 1, diskGB: 10}).error, "name-exists");
    const b = srv.vm.create("hv1", {name: "db-vm", vcpu: 8, ramGB: 20, diskGB: 200});
    assert.ok(b.ok);
    assert.match(b.warn.join(" "), /RAM overcommit/);
    assert.ok(srv.vm.start(a.vm.id).ok);
    const r = srv.vm.start(b.vm.id);
    assert.equal(r.error, "no-memory");
    assert.ok(lab.checks.run({type: "vm", host: "hv1", count: 2}).ok);
    assert.equal(lab.checks.run({type: "vm", host: "hv1", count: 2, state: "on"}).ok, false);
    // virtual kommutator + VLAN-lı port qrupu
    assert.equal(srv.vswitch.create("hv1", {name: "vSwitch1", uplinks: ["eno1"]}).error, "uplink-used");
    const vs = srv.vswitch.create("hv1", {name: "vSwitch1", uplinks: ["eno2"]});
    assert.ok(vs.ok);
    assert.equal(srv.vswitch.addGroup("hv1", vs.vswitch.id, {name: "Serverlər", vlan: 5000}).error, "bad-vlan");
    assert.ok(srv.vswitch.addGroup("hv1", vs.vswitch.id, {name: "Serverlər", vlan: 20}).ok);
    assert.ok(srv.vm.set(b.vm.id, {group: "Serverlər", ramGB: 12}).ok);
    assert.deepEqual(lab.dev(b.vm.id).ports[0].vnet, {vswitch: vs.vswitch.id, group: "Serverlər"});
    assert.deepEqual(lab.dev("hv1").cfg.vswitches[1], {id: "vs1", name: "vSwitch1", uplinks: ["eno2"], groups: [{name: "Serverlər", vlan: 20}]});
    assert.equal(srv.vswitch.removeGroup("hv1", vs.vswitch.id, "Serverlər").error, "in-use");
    assert.ok(srv.vm.start(b.vm.id).ok, "RAM azaldılandan sonra işə düşür");
    // VM-in ekranı eyni mexanizmdir: boş disk → No bootable device; ISO → quraşdırıcı → Linux
    srv.fastForward(a.vm.id);
    assert.equal(lab.dev(a.vm.id).os.state, "no-boot");
    srv.vm.mount(a.vm.id, "linux-server-24"); srv.vm.reset(a.vm.id); srv.fastForward(a.vm.id);
    assert.equal(lab.dev(a.vm.id).os.state, "installer");
    assert.ok(srv.install(a.vm.id, {hostname: "web-vm", user: "admin", pass: "Parol12345", addr: "10.10.30.11/24", gw: "10.10.30.1", dns: "10.10.30.1", sets: ["web"]}).ok);
    srv.vm.mount(a.vm.id, null); srv.vm.reset(a.vm.id); srv.fastForward(a.vm.id);
    assert.ok(lab.checks.run({type: "os", dev: a.vm.id, hostname: "web-vm"}).ok);
    assert.ok(lab.checks.run({type: "service", dev: a.vm.id, name: "nginx"}).ok);
    assert.match(srv.sh(a.vm.id, ["lscpu", "ip -br a"]).join("\n"), /vHost[\s\S]*ens3|vHost[\s\S]*eth0/);
    // snapshot → dəyişiklik → geri qaytarma
    const snap = srv.vm.snapshot(a.vm.id, "təmiz");
    srv.sh(a.vm.id, ["systemctl stop nginx", "hostnamectl set-hostname pozuldu"]);
    assert.equal(lab.checks.run({type: "service", dev: a.vm.id, name: "nginx"}).ok, false);
    assert.ok(srv.vm.revert(a.vm.id, snap.id).ok);
    assert.ok(lab.checks.run({type: "service", dev: a.vm.id, name: "nginx"}).ok);
    assert.equal(lab.dev(a.vm.id).os.hostname, "web-vm");
    // host sönür → VM-lər də sönür; işləyən VM silinmir
    assert.equal(srv.vm.delete(a.vm.id).error, "vm-on");
    srv.power("hv1", "off");
    assert.equal(lab.dev(a.vm.id).os.state, "off");
    assert.equal(lab.dev(a.vm.id).power.on, false);
    assert.ok(srv.vm.delete(b.vm.id).ok);
    assert.equal(lab.dev(b.vm.id), null);
});

test("rescue ISO: unudulmuş parol chroot ilə sıfırlanır; ssh ilə başqa serverə iç-içə sessiya", async () => {
    const {lab, srv, net} = await linuxServer();
    srv.bmc.mount("srv1", "rescue"); srv.bmc.bootOnce("srv1", "cd"); srv.power("srv1", "reset"); srv.fastForward("srv1");
    assert.deepEqual(srv.screen("srv1"), {kind: "console", distro: "rescue", hostname: "rescue"});
    const out = lab.run("srv1", ["lsblk", "systemctl status ssh", "mount /dev/sda3 /mnt", "cat /mnt/etc/hostname", "chroot /mnt", "passwd admin", "TezeParol2026", "TezeParol2026", "exit", "reboot"]);
    assert.match(out[0], /sda3/);
    assert.match(out[1], /rescue/i);
    assert.equal(out[3], "web1");
    assert.match(out[7], /password updated successfully/);
    srv.bmc.eject("srv1"); srv.fastForward("srv1");
    assert.equal(lab.dev("srv1").os.state, "running");
    assert.equal(lab.dev("srv1").os.live, null);
    assert.equal(lab.dev("srv1").os.users[0].pass, "TezeParol2026");
    // ikinci server + ssh
    lab.add("srv-1u", {id: "srv2", name: "SRV2"});
    srv.provision("srv2", {os: "linux", hostname: "db1", user: "ops", pass: "OpsParol2026", ip: "192.168.10.20/24"});
    const sh = srv.shell("srv1", {user: "admin"});
    const ex = l => sh.exec(l).lines.map(x => (typeof x === "string" ? x : x.text)).join("\n");
    net.route = false;
    assert.match(ex("ssh ops@192.168.10.20"), /No route to host|timed out/);
    net.route = true;
    ex("ssh ops@192.168.10.20");
    assert.match(sh.prompt(), /ops@192\.168\.10\.20's password/);
    assert.match(ex("OpsParol2026"), /Welcome to Linux Server/);
    assert.equal(sh.prompt(), "ops@db1:~$ ");
    assert.equal(ex("hostname"), "db1");
    assert.match(ex("exit"), /Connection to 192\.168\.10\.20 closed/);
    assert.equal(sh.prompt(), "admin@web1:~$ ");
    // uzaq sessiya (PC-dən ssh): lab.cli(dev, {fresh, via, user})
    const remote = lab.cli("srv2", {fresh: true, via: "ssh", user: "ops", from: "192.168.10.50"});
    assert.match(remote.prompt(), /password/);
    remote.exec("OpsParol2026");
    assert.equal(remote.prompt(), "ops@db1:~$ ");
    assert.equal(remote.exec("exit").closed, true);
    srv.sh("srv2", ["systemctl stop ssh"]);
    assert.equal(lab.cli("srv2", {fresh: true, via: "ssh", user: "ops"}).closed, true);
});

test("dünya saf JSON-dur: saxla → yüklə → server işləməyə davam edir", async () => {
    const {lab, srv} = await linuxServer({spec: {packages: ["nginx"]}});
    const saved = JSON.parse(JSON.stringify(lab.save()));
    assert.ok(lab.load(saved));
    assert.equal(lab.dev("srv1").os.state, "running");
    assert.match(srv.sh("srv1", ["systemctl is-active nginx", "hostname"]).join(" "), /active web1/);
    srv.sh("srv1", ["reboot"]); srv.fastForward("srv1");
    assert.ok(lab.checks.run({type: "service", dev: "srv1", name: "nginx"}).ok);
});

test("real şəbəkə mühərriki ilə: server provayderə qoşulub apt update/install edir, BMC ayrıca qovşaqdır", {skip: !fs.existsSync(path.join(ROOM, "itlab/sim/engine.js"))}, async () => {
    const {createLab} = await load("itlab/sim/lab.js");
    const {installNet} = await load("itlab/sim/engine.js");
    const S = await load("itlab/sim/server/index.js");
    const lab = createLab();
    installNet(lab);
    const srv = S.install(lab);
    lab.add("isp", {id: "isp"});
    lab.add("srv-1u", {id: "s1", name: "SRV1"});
    lab.add("pc", {id: "pc1", on: true});
    const ispPort = lab.dev("isp").ports.find(p => p.media === "rj45");
    assert.ok(lab.connect("s1:eno1", `isp:${ispPort.id}`).ok);
    assert.ok(lab.connect("s1:bmc", "pc1:eth0").ok);
    const m = /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(ispPort.l3.ip);
    assert.ok(m, `provayder portunun ünvanı: ${ispPort.l3.ip}`);
    const ip = `${m[1]}.${+m[2] + 1}/${ispPort.l3.mask}`;
    assert.ok(srv.provision("s1", {os: "linux", hostname: "edge1", ip, gateway: ispPort.l3.ip, dns: []}).ok, "boş yuvalar avtomatik doldurulur");
    lab.dev("s1").os.aptUpdated = false;
    assert.match(srv.sh("s1", ["ping -c 2 " + ispPort.l3.ip])[0], /2 received/);
    assert.match(srv.sh("s1", ["apt update"])[0], /Temporary failure resolving/, "DNS göstərilməyib");
    srv.sh("s1", ["resolvectl dns eno1 198.51.100.53"]);
    assert.match(srv.sh("s1", ["dig +short www.example.az"])[0], /198\.51\.100\.80/);
    const out = srv.sh("s1", ["apt update", "apt install -y nginx", "curl -s localhost"]);
    assert.match(out[0], /Reading package lists/);
    assert.match(out[1], /Setting up nginx/);
    assert.match(out[2], /Welcome to nginx/);
    assert.ok(lab.checks.run({type: "tcp", from: "isp", to: ip.split("/")[0], port: 80}).ok, "mühərrik nginx-i dev.services-dən görür");
    // BMC: server sönülü olsa da admin PC-dən əlçatandır
    assert.ok(srv.bios.set("s1", {bmc: {ip: "10.10.99.21", mask: "255.255.255.0"}}).ok);
    Object.assign(lab.dev("pc1").ports[0].l3, {ip: "10.10.99.50", mask: 24});
    lab.changed("test");
    srv.power("s1", "off");
    assert.ok(lab.checks.run({type: "ping", from: "pc1", to: "10.10.99.21"}).ok);
    assert.equal(lab.checks.run({type: "ping", from: "isp", to: ip.split("/")[0]}).ok, false, "OS sönülüdür");
    assert.ok(lab.checks.run({type: "bmc", dev: "s1", ip: "10.10.99.21"}).ok);
});

test("bind9: CNAME qeydi zonaya düşür; nslookup/dig göstərilən serverdən soruşur; loopback şəbəkəsiz cavab verir", {skip: !fs.existsSync(path.join(ROOM, "itlab/sim/engine.js"))}, async () => {
    const {createLab} = await load("itlab/sim/lab.js");
    const {installNet} = await load("itlab/sim/engine.js");
    const S = await load("itlab/sim/server/index.js");
    const lab = createLab();
    installNet(lab);
    const srv = S.install(lab);
    lab.add("srv-1u", {id: "ns", name: "NS1"});
    lab.add("srv-1u", {id: "cl", name: "CL1"});
    assert.ok(srv.provision("ns", {os: "linux", hostname: "ns1", ip: "10.0.0.10/24", dns: ["10.0.0.99"], packages: ["bind9"]}).ok);
    assert.ok(srv.provision("cl", {os: "linux", hostname: "cl1", ip: "10.0.0.20/24", dns: ["10.0.0.99"]}).ok);        // 10.0.0.99 — mövcud olmayan server
    srv.sh("ns", ["write /etc/bind/named.conf.local <<EOF", 'zone "wcu.lan" {', "    type master;", '    file "/etc/bind/db.wcu.lan";', "};", "EOF",
        "write /etc/bind/db.wcu.lan <<EOF", "$TTL 3600", "@   IN  SOA ns1.wcu.lan. admin.wcu.lan. ( 1 3600 600 86400 3600 )", "@   IN  NS  ns1.wcu.lan.", "ns1 IN  A   10.0.0.10",
        "srv-intra IN A 10.0.0.30", "intranet IN CNAME srv-intra", "portal  IN  CNAME  srv-intra.wcu.lan.", "EOF", "systemctl restart named"]);
    assert.deepEqual(lab.dev("ns").cfg.dnsZone, {"ns1.wcu.lan": "10.0.0.10", "srv-intra.wcu.lan": "10.0.0.30", "intranet.wcu.lan": {cname: "srv-intra.wcu.lan"}, "portal.wcu.lan": {cname: "srv-intra.wcu.lan"}});
    // loopback: kabel yoxdur, amma öz bind9-u cavab verir (CNAME zənciri ilə)
    let out = srv.sh("ns", ["dig @127.0.0.1 intranet.wcu.lan +short", "dig @127.0.0.1 yoxdur.wcu.lan", "nslookup portal.wcu.lan 10.0.0.10", "dig +short intranet.wcu.lan", "systemctl stop named", "dig @127.0.0.1 intranet.wcu.lan"]);
    assert.equal(out[0], "10.0.0.30");
    assert.match(out[1], /status: NXDOMAIN/);
    assert.match(out[2], /Server:\s+10\.0\.0\.10[\s\S]*Address: 10\.0\.0\.30/);
    assert.equal(out[3], "", "susmaya görə resolv.conf-dakı (əlçatmaz) server soruşulur");
    assert.match(out[5], /127\.0\.0\.1#53: connection refused/);
    srv.sh("ns", ["systemctl start named"]);
    // şəbəkə üzərindən: müştərinin resolv.conf-u başqa serveri göstərir, amma açıq verilən server soruşulur
    assert.ok(lab.connect("ns:eno1", "cl:eno1").ok);
    lab.changed("test");
    assert.ok(lab.engine.ping("cl", "10.0.0.10", {quiet: true}).ok);
    out = srv.sh("cl", ["nslookup intranet.wcu.lan", "nslookup intranet.wcu.lan 10.0.0.10", "dig @10.0.0.10 portal.wcu.lan", "dig @10.0.0.10 intranet.wcu.lan +short", "host intranet.wcu.lan 10.0.0.10", "nslookup yoxdur.wcu.lan 10.0.0.10"]);
    assert.match(out[0], /10\.0\.0\.99#53: timed out/);
    assert.match(out[1], /Server:\s+10\.0\.0\.10\nAddress:\s+10\.0\.0\.10#53[\s\S]*Address: 10\.0\.0\.30/);
    assert.match(out[2], /ANSWER: 1[\s\S]*10\.0\.0\.30[\s\S]*SERVER: 10\.0\.0\.10#53/);
    assert.equal(out[3], "10.0.0.30");
    assert.match(out[4], /Address: 10\.0\.0\.10#53[\s\S]*has address 10\.0\.0\.30/);
    assert.match(out[5], /server can't find yoxdur\.wcu\.lan: NXDOMAIN/);
    assert.deepEqual(lab.dev("cl").cfg.dns, ["10.0.0.99"], "sorğudan sonra resolv.conf dəyişmir");
    srv.sh("cl", ["resolvectl dns eno1 10.0.0.10"]);
    assert.equal(lab.engine.resolve("cl", "intranet.wcu.lan").ip, "10.0.0.30", "mühərrik CNAME-i izləyir");
    assert.match(srv.sh("cl", ["ping -c 1 intranet.wcu.lan"])[0], /PING intranet\.wcu\.lan \(10\.0\.0\.30\)/);
});
