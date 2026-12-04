"use strict";
// SERVER + real şəbəkə mühərriki: veb-server səhifəni diskdən verir, vHost idarəetmə VLAN teqi, BMC portunun diaqnozu.
const test = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function lanLab() {
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    lab.add("sw-24g", {id: "sw", name: "SW", on: true});
    lab.add("pc", {id: "pc1", name: "PC1", on: true});
    lab.connect({dev: "pc1", port: "eth0"}, {dev: "sw", port: "Gi0/1"}, "cat6");
    return {lab, S: lab.server};
}
const http = (lab, expect, url = "10.0.0.10") => lab.checks.run({type: "http", from: "pc1", url, expect});

test("nginx səhifəni sorğu anında diskdən verir; konfiq dəyişikliyi isə reload tələb edir", async () => {
    const {lab, S} = await lanLab();
    lab.add("srv-1u", {id: "s1", name: "S1"});
    lab.connect({dev: "s1", port: "eno1"}, {dev: "sw", port: "Gi0/2"}, "cat6");
    lab.pc.setStatic("pc1", {ip: "10.0.0.5", mask: 24});
    assert.ok(S.provision("s1", {os: "linux", hostname: "web1", ip: "10.0.0.10/24", packages: ["nginx"]}).ok);
    assert.ok(http(lab, "Welcome to nginx").ok);
    // qabıqdan fayl dəyişir — reload YOXDUR
    S.sh("s1", ["write /var/www/html/index.html <<EOF", "<html><body>hello-new</body></html>", "EOF"]);
    assert.ok(http(lab, "hello-new").ok, "yeni index.html reload-suz verilir");
    assert.match(S.sh("s1", ["echo '<h1>hello-echo</h1>' > /var/www/html/index.html && curl -s localhost"])[0], /hello-echo/, "eyni sətirdə curl də təzəsini görür");
    assert.ok(http(lab, "hello-echo").ok);
    // API yazısı və birbaşa dünya dəyişikliyi (+ lab.changed) də görünür
    S.writeFile("s1", "/var/www/html/index.html", "<html>hello-api</html>");
    assert.ok(http(lab, "hello-api").ok);
    lab.dev("s1").os.files["/var/www/html/index.html"] = "<html>hello-direct</html>";
    lab.changed("test");
    assert.ok(http(lab, "hello-direct").ok);
    S.sh("s1", ["rm /var/www/html/index.html"]);
    assert.equal(http(lab, "hello-direct").ok, false, "fayl silinib — köhnə məzmun verilmir");
    S.sh("s1", ["echo '<p>hello-back</p>' > /var/www/html/index.html"]);
    // konfiq: yeni root + port — işləyən nginx köhnə konfiqlə qalır
    S.sh("s1", ["mkdir -p /srv/site", "echo '<p>from-srv-site</p>' > /srv/site/index.html",
        "write /etc/nginx/sites-enabled/default <<EOF", "server {", "    listen 8080 default_server;", "    root /srv/site;", "    index index.html;", "}", "EOF"]);
    assert.ok(http(lab, "hello-back").ok, "reload-a qədər köhnə root və 80-ci port");
    assert.equal(lab.checks.run({type: "tcp", from: "pc1", to: "10.0.0.10", port: 8080}).ok, false);
    assert.match(S.sh("s1", ["nginx -t"]).join("\n"), /syntax is ok/);
    S.sh("s1", ["systemctl reload nginx"]);
    assert.equal(lab.checks.run({type: "tcp", from: "pc1", to: "10.0.0.10", port: 80}).ok, false, "reload-dan sonra 80 bağlıdır");
    assert.ok(http(lab, "from-srv-site", "10.0.0.10:8080").ok);
    S.sh("s1", ["echo '<p>srv-site-v2</p>' > /srv/site/index.html"]);
    assert.ok(http(lab, "srv-site-v2", "10.0.0.10:8080").ok, "yeni root-dakı fayl da diskdən oxunur");
});

/** PC1 (VLAN 99) + vHost eno1 → Gi0/10 (`uplink` CLI-si ilə) + BMC → Gi0/22 (VLAN 10 — səhv VLAN). */
async function hvLab(uplink, mgmt) {
    const {lab, S} = await lanLab();
    lab.add("srv-1u", {id: "hv", name: "HV"});
    lab.connect({dev: "hv", port: "eno1"}, {dev: "sw", port: "Gi0/10"}, "cat6");
    lab.connect({dev: "hv", port: "bmc"}, {dev: "sw", port: "Gi0/22"}, "cat6");
    lab.run("sw", ["enable", "configure terminal", "vlan 99", "exit", "vlan 10", "exit", "interface gi0/1", "switchport mode access", "switchport access vlan 99", "exit",
        "interface gi0/22", "switchport mode access", "switchport access vlan 10", "exit", "interface gi0/10", ...uplink, "end"]);
    lab.pc.setStatic("pc1", {ip: "10.50.99.50", mask: 24});
    assert.ok(S.provision("hv", {os: "vhost", pass: "Parol12345!", bmc: {ip: "10.50.99.12", mask: "255.255.255.0"}}).ok);
    assert.ok(S.hv.setMgmt("hv", {dhcp: false, ip: "10.50.99.11", mask: 24, ...mgmt}).ok);
    return {lab, S, ping: () => lab.checks.run({type: "ping", from: "pc1", to: "10.50.99.11"}), back: () => lab.engine.ping("hv", "10.50.99.50", {quiet: true})};
}
const ACCESS99 = ["switchport mode access", "switchport access vlan 99"];
const TRUNK = ["switchport mode trunk", "switchport trunk allowed vlan 10,20,99"];
const TRUNK_NATIVE99 = ["switchport mode trunk", "switchport trunk native vlan 99", "switchport trunk allowed vlan 10,20,99"];

test("vHost idarəetmə VLAN teqi: trunk-da işləyir, access portda işləmir; teqsiz idarəetmə native/access VLAN-da qalır", async () => {
    let t = await hvLab(TRUNK, {vlan: 99});
    assert.equal(t.lab.dev("hv").ports.find(p => p.id === "eno1").l3.vlan, 99);
    assert.equal(t.S.vswitch.list("hv")[0].groups.find(g => g.name === "Management Network").vlan, 99, "port qrupu da VLAN 99 göstərir");
    assert.ok(t.ping().ok, "teqli idarəetmə + trunk (allowed 99)");
    assert.ok(t.back().ok, "host → PC də işləyir");
    t.lab.run("sw", ["enable", "configure terminal", "interface gi0/10", "switchport trunk allowed vlan 10,20", "end"]);
    assert.equal(t.ping().ok, false, "VLAN 99 trunk-da icazəli deyil");

    t = await hvLab(ACCESS99, {vlan: 99});
    const res = t.ping();
    assert.equal(res.ok, false, "host teqli kadr göndərir/gözləyir — access port teqsiz verir");
    assert.match(res.detail, /VLAN 99 teqli kadr gözləyir.*trunk olmalıdır/);
    assert.equal(t.back().ok, false);
    assert.ok(t.S.hv.setMgmt("hv", {vlan: 0}).ok);                     // teqi götürəndə düzəlir
    assert.ok(t.ping().ok);
    assert.equal(t.S.vswitch.list("hv")[0].groups.find(g => g.name === "Management Network").vlan, 0);

    for (const uplink of [ACCESS99, TRUNK_NATIVE99]) {
        t = await hvLab(uplink, {});
        assert.ok(t.ping().ok, `teqsiz idarəetmə: ${uplink[0]}`);
        assert.ok(t.back().ok);
    }
    t = await hvLab(TRUNK, {});
    assert.equal(t.ping().ok, false, "teqsiz kadr native VLAN 1-ə düşür, PC isə VLAN 99-dadır");
});

test("teqli idarəetmə interfeysi eyni VLAN-lı port qrupundakı VM ilə virtual kommutator daxilində görüşür", async () => {
    const {lab, S} = await hvLab(TRUNK, {vlan: 99});
    const vs = S.vswitch.list("hv")[0].id;
    assert.ok(S.vswitch.addGroup("hv", vs, {name: "MGMT-VM", vlan: 99}).ok);
    assert.ok(S.vswitch.addGroup("hv", vs, {name: "WEB", vlan: 10}).ok);
    const mk = (name, group, ip) => {
        const r = S.vm.create("hv", {name, vcpu: 1, ramGB: 2, diskGB: 20, group});
        assert.ok(r.ok, r.detail || r.error);
        assert.ok(S.provision(r.vm.id, {os: "linux", hostname: name.toLowerCase(), ip}).ok);
        return r.vm.id;
    };
    const a = mk("ADM", "MGMT-VM", "10.50.99.20/24"), w = mk("WEB", "WEB", "10.50.99.30/24");
    assert.ok(lab.engine.ping(a, "10.50.99.11", {quiet: true}).ok, "VLAN 99 port qrupu ↔ teqli idarəetmə");
    assert.ok(lab.engine.ping("hv", "10.50.99.20", {quiet: true}).ok);
    assert.ok(lab.engine.ping(a, "10.50.99.50", {quiet: true}).ok, "VM trunk üzərindən PC-yə çıxır");
    assert.equal(lab.engine.ping(w, "10.50.99.11", {quiet: true}).ok, false, "başqa VLAN-dakı VM idarəetməni görmür");
});

test("BMC portu səhv VLAN-dadırsa, diaqnoz BMC-nin qoşulduğu kommutator portunu göstərir (data portunu yox)", async () => {
    const {lab} = await hvLab(ACCESS99, {});
    const res = lab.checks.run({type: "ping", from: "pc1", to: "10.50.99.12"});
    assert.equal(res.ok, false);
    assert.match(res.detail, /Gi0\/22/);
    assert.doesNotMatch(res.detail, /Gi0\/10|eno1/);
    lab.run("sw", ["enable", "configure terminal", "interface gi0/22", "switchport access vlan 99", "end"]);
    assert.ok(lab.checks.run({type: "ping", from: "pc1", to: "10.50.99.12"}).ok);
});
