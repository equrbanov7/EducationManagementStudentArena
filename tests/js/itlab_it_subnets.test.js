"use strict";
// «Ünvan planı: VLSM ilə bölgü» — düzgün olan istənilən plan keçməli, dar / israfçı / kəsişən plan keçməməlidir.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function start() {
    const sc = (await load("itlab/scenarios/it_subnets.js")).default;
    const R = await load("itlab/ui/scenario_runner.js");
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    R.buildWorld(lab, sc);
    const cfg = (dev, ...lines) => lab.run(dev, ["enable", "configure terminal", ...lines, "end"]);
    const sub = (dev, vlan, ip, mask) => cfg(dev, `interface gi0/0.${vlan}`, `encapsulation dot1q ${vlan}`, `ip address ${ip} ${mask}`);
    return {sc, lab, cfg, sub, check: id => lab.checks.run(sc.tasks.find(t => t.id === id).check)};
}

test("ölçü: dar və israfçı maska, blokdan kənar ünvan qəbul edilmir", async () => {
    const {sub, check} = await start();
    assert.match(check("bina-a").detail, /126/);
    sub("rta", 10, "172.20.8.1", "255.255.255.0");
    sub("rta", 20, "172.20.10.1", "255.255.255.128");
    assert.match(check("bina-a").detail, /kənardır/);
    sub("rta", 20, "172.20.9.1", "255.255.255.192");
    assert.match(check("bina-a").detail, /62/);
    sub("rta", 20, "172.20.9.1", "255.255.255.128");
    assert.equal(check("bina-a").ok, true, check("bina-a").detail);
    sub("rtb", 30, "172.20.9.129", "255.255.255.192");
    assert.match(check("bina-b").detail, /Yarısı/);
});

test("kəsişmə iki marşrutlaşdırıcı arasında da tutulur", async () => {
    const {sub, check} = await start();
    sub("rta", 20, "172.20.9.1", "255.255.255.128");
    sub("rtb", 30, "172.20.9.97", "255.255.255.224");
    assert.match(check("bina-b").detail, /Müəllimlər.*kəsişir/);
    sub("rtb", 30, "172.20.9.129", "255.255.255.224");
    sub("rtb", 40, "172.20.9.238", "255.255.255.240");
    assert.match(check("bina-b").detail, /Serverlər.*kəsişir/);
});

test("həlldən fərqli, amma düzgün plan axıra qədər keçir", async () => {
    const {sc, lab, cfg, sub, check} = await start();
    sub("rta", 10, "172.20.8.254", "255.255.255.0");
    sub("rta", 20, "172.20.9.126", "255.255.255.128");
    sub("rtb", 30, "172.20.9.222", "255.255.255.224");
    sub("rtb", 40, "172.20.9.190", "255.255.255.240");
    cfg("rta", "interface gi0/1", "ip address 172.20.9.129 255.255.255.252", "no shutdown");
    cfg("rtb", "interface gi0/1", "ip address 172.20.9.130 255.255.255.252", "no shutdown");
    const pool = (dev, name, net, mask, gw) => cfg(dev, `ip dhcp excluded-address ${gw}`, `ip dhcp pool ${name}`, `network ${net} ${mask}`, `default-router ${gw}`);
    pool("rta", "T", "172.20.8.0", "255.255.255.0", "172.20.8.254");
    pool("rta", "M", "172.20.9.0", "255.255.255.128", "172.20.9.126");
    pool("rtb", "H", "172.20.9.192", "255.255.255.224", "172.20.9.222");
    pool("rtb", "K", "172.20.9.176", "255.255.255.240", "172.20.9.190");
    for (const pc of ["pct", "pcm", "pch", "pck"]) lab.run(pc, ["ipconfig /renew"]);
    for (const id of ["bina-a", "bina-b", "xett", "dhcp"]) assert.equal(check(id).ok, true, `${id}: ${check(id).detail}`);
    cfg("rtb", "ip route 0.0.0.0 0.0.0.0 172.20.9.129");
    assert.equal(check("marsrut").ok, false, "RT-A qayıdış yolunu bilmir");
    cfg("rta", "ip route 172.20.9.176 255.255.255.240 172.20.9.130", "ip route 172.20.9.192 255.255.255.224 172.20.9.130");
    assert.equal(check("marsrut").ok, true, check("marsrut").detail);
    sub("rtb", 50, "172.20.9.145", "255.255.255.240");
    pool("rtb", "Y", "172.20.9.144", "255.255.255.240", "172.20.9.145");
    lab.run("pcl", ["ipconfig /renew"]);
    assert.match(check("yeni").detail, /PC-KABINET/, "yeni aralığın qayıdış marşrutu yoxdur");
    cfg("rta", "ip route 172.20.9.144 255.255.255.240 172.20.9.130");
    assert.equal(check("yeni").ok, true, check("yeni").detail);
    assert.ok(sc.tasks.every(t => lab.checks.run(t.check).ok));
});

test("xətt üçün /28 israfdır", async () => {
    const {cfg, check} = await start();
    cfg("rta", "interface gi0/1", "ip address 172.20.9.177 255.255.255.240", "no shutdown");
    cfg("rtb", "interface gi0/1", "ip address 172.20.9.178 255.255.255.240", "no shutdown");
    assert.match(check("xett").detail, /\/28/);
});
