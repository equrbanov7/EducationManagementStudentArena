"use strict";
// SERVER: Linux qabığı — apt (şəbəkə asılılığı), systemctl/journalctl, dev.services, netplan davamlılığı, ufw,
// istifadəçilər, fayllar, nasazlıqlar (disk dolu, konfiq səhvi, vaxt sürüşməsi, RAM, parol müddəti).
const test = require("node:test");
const assert = require("node:assert/strict");
const {linuxServer} = require("./itlab_server_helper");

const PW = "Parol12345";

test("apt: DNS/marşrut yoxdursa real səhv; update → install nginx → xidmət dev.services-də görünür", async () => {
    const {lab, srv, net} = await linuxServer({spec: {ssh: true}});
    const dev = lab.dev("srv1");
    dev.os.aptUpdated = false;
    lab.run("srv1", ["admin", PW]);
    assert.match(lab.run("srv1", ["apt update"])[0], /Permission denied/);
    net.dns = false;
    let out = lab.run("srv1", ["sudo apt update", PW])[1];
    assert.match(out, /Temporary failure resolving 'archive\.example\.az'/);
    assert.match(lab.run("srv1", ["sudo apt install -y nginx"])[0], /Unable to locate package nginx/, "siyahılar yenilənməyib");
    net.dns = true; net.route = false;
    assert.match(lab.run("srv1", ["sudo apt update"])[0], /Could not connect to archive\.example\.az:80/);
    net.route = true;
    assert.match(lab.run("srv1", ["sudo apt update"])[0], /Reading package lists\.\.\. Done/);
    assert.match(lab.run("srv1", ["nginx -v"])[0], /Command 'nginx' not found, but can be installed with/);
    out = lab.run("srv1", ["sudo apt install nginx", "y"]);
    assert.match(out[0], /The following NEW packages will be installed/);
    assert.match(out[1], /Setting up nginx/);
    assert.ok(dev.os.packages.includes("nginx"));
    assert.ok(dev.services.some(s => s.name === "http" && s.port === 80 && s.up && s.page.title === "Welcome to nginx!"));
    assert.ok(lab.checks.run({type: "service", dev: "srv1", name: "nginx", enabled: true}).ok);
    assert.match(lab.run("srv1", ["systemctl status nginx"])[0], /active \(running\)/);
    assert.match(lab.run("srv1", ["sudo ss -tlnp"])[0], /0\.0\.0\.0:80 .*nginx/);
    assert.match(lab.run("srv1", ["curl -s localhost"])[0], /Welcome to nginx!/);
    // dayandır → servis siyahıdan çıxır
    lab.run("srv1", ["sudo systemctl stop nginx"]);
    assert.equal(dev.services.some(s => s.name === "http"), false);
    assert.equal(lab.checks.run({type: "service", dev: "srv1", name: "nginx"}).ok, false);
    // səhifəni dəyiş → page yenilənir
    lab.run("srv1", ["write /tmp/index.html <<EOF", "<html><head><title>WCU</title></head><body>Salam</body></html>", "EOF", "sudo cp /tmp/index.html /var/www/html/index.html", "sudo systemctl start nginx"]);
    assert.equal(dev.services.find(s => s.name === "http").page.title, "WCU");
});

test("konfiq sintaksis səhvi: xidmət qalxmır, journalctl sətri göstərir; düzəldəndən sonra işləyir", async () => {
    const {lab, srv} = await linuxServer({spec: {packages: ["nginx"]}});
    assert.ok(lab.checks.run({type: "service", dev: "srv1", name: "http", port: 80}).ok);
    assert.ok(srv.fault("srv1", "svc-config", {unit: "nginx"}).ok);
    assert.equal(lab.checks.run({type: "service", dev: "srv1", name: "nginx"}).ok, false);
    const out = srv.sh("srv1", ["systemctl status nginx", "journalctl -u nginx -n 20", "nginx -t"]);
    assert.match(out[0], /failed \(Result: exit-code\)/);
    assert.match(out[1], /directive "listen" is not terminated by ";" in \/etc\/nginx\/sites-enabled\/default:2/);
    assert.match(out[2], /test failed/);
    srv.sh("srv1", ["sed -i 's/default_server$/default_server;/' /etc/nginx/sites-enabled/default", "systemctl restart nginx"]);
    assert.ok(lab.checks.run({type: "service", dev: "srv1", name: "nginx"}).ok);
    // port toqquşması: apache2 eyni 80-ci portu tuta bilmir
    const ap = srv.sh("srv1", ["apt install -y apache2", "journalctl -u apache2"]);
    assert.match(ap[0], /Job for apache2\.service failed/);
    assert.match(ap[1], /Address already in use/);
});

test("netplan davamlılığı: `ip addr add` reboot-da itir, netplan faylı qalır; YAML səhvi tətbiq olunmur", async () => {
    const {lab, srv} = await linuxServer();
    const port = () => lab.dev("srv1").ports.find(p => p.id === "eno2");
    srv.sh("srv1", ["ip addr add 10.20.0.5/24 dev eno2", "ip route add 172.16.0.0/16 via 192.168.10.254"]);
    assert.equal(port().l3.ip, "10.20.0.5");
    assert.equal(lab.dev("srv1").cfg.routes.length, 1);
    srv.sh("srv1", ["reboot"]); srv.fastForward("srv1");
    assert.equal(lab.dev("srv1").os.state, "running");
    assert.equal(port().l3.ip, "", "müvəqqəti ünvan reboot-dan sonra yoxdur");
    assert.equal(lab.dev("srv1").cfg.routes.length, 0);
    assert.equal(lab.dev("srv1").ports[0].l3.ip, "192.168.10.10", "netplan-dakı ünvan qalır");
    // qalıcı: netplan faylı
    const yaml = ["network:", "  version: 2", "  ethernets:", "    eno1:", "      addresses: [192.168.10.10/24]", "      routes:", "        - to: default", "          via: 192.168.10.1",
        "        - to: 172.16.0.0/16", "          via: 192.168.10.254", "      nameservers:", "        addresses: [192.168.10.1, 198.51.100.53]", "    eno2:", "      addresses:", "        - 10.20.0.5/24"];
    let out = srv.sh("srv1", ["write /etc/netplan/01-netcfg.yaml <<EOF", ...yaml, "EOF", "netplan apply", "ip r"]);
    assert.equal(out[yaml.length + 2], "");
    assert.match(out[yaml.length + 3], /default via 192\.168\.10\.1 dev eno1/);
    srv.sh("srv1", ["reboot"]); srv.fastForward("srv1");
    assert.equal(port().l3.ip, "10.20.0.5");
    assert.deepEqual(lab.dev("srv1").cfg.dns, ["192.168.10.1", "198.51.100.53"]);
    assert.deepEqual(lab.dev("srv1").cfg.routes, [{net: "172.16.0.0", mask: 16, via: "192.168.10.254"}]);
    // səhv YAML: tab və naməlum açar — köhnə konfiqurasiya yerində qalır
    out = srv.sh("srv1", ["sed -i 's/      addresses: \\[192/\\taddresses: [192/' /etc/netplan/01-netcfg.yaml", "netplan apply"]);
    assert.match(out[1], /Invalid YAML: .*tabs are not allowed/);
    assert.equal(lab.dev("srv1").ports[0].l3.ip, "192.168.10.10");
    out = srv.sh("srv1", ["sed -i 's/\\taddresses: \\[192/      adresses: [192/' /etc/netplan/01-netcfg.yaml", "netplan apply"]);
    assert.match(out[1], /unknown key 'adresses'/);
    // hostname: müvəqqəti vs qalıcı
    srv.sh("srv1", ["hostname muveqqeti"]);
    assert.equal(lab.dev("srv1").cfg.hostname, "muveqqeti");
    srv.sh("srv1", ["sed -i 's/      adresses/      addresses/' /etc/netplan/01-netcfg.yaml", "hostnamectl set-hostname app1", "reboot"]); srv.fastForward("srv1");
    assert.equal(lab.dev("srv1").os.hostname, "app1");
});

test("ufw → cfg.hostFw; sudo və icazələr; istifadəçilər", async () => {
    const {lab, srv} = await linuxServer();
    const dev = lab.dev("srv1");
    lab.run("srv1", ["admin", PW]);
    assert.match(lab.run("srv1", ["ufw status"])[0], /need to be root/);
    assert.match(lab.run("srv1", ["cat /etc/shadow"])[0], /Permission denied/);
    assert.match(lab.run("srv1", ["echo x > /etc/motd"])[0], /Permission denied/);
    let out = lab.run("srv1", ["sudo ufw allow ssh", "yanlis", PW, "sudo ufw allow 80/tcp", "sudo ufw allow from 192.168.10.0/24 to any port 3306 proto tcp", "sudo ufw enable", "sudo ufw status"]);
    assert.match(out[1], /Sorry, try again/);
    assert.match(out[2], /Rules updated/);
    assert.match(out[5], /Firewall is active/);
    assert.match(out[6], /22\/tcp\s+ALLOW\s+Anywhere/);
    assert.deepEqual(dev.cfg.hostFw, {enabled: true, allow: [{proto: "tcp", port: 22}, {proto: "tcp", port: 80}, {proto: "tcp", port: 3306, from: "192.168.10.0/24"}]});
    lab.run("srv1", ["sudo ufw delete allow 80/tcp", "sudo ufw disable"]);
    assert.deepEqual(dev.cfg.hostFw, {enabled: false, allow: [{proto: "tcp", port: 22}, {proto: "tcp", port: 3306, from: "192.168.10.0/24"}]});
    // istifadəçilər
    out = lab.run("srv1", ["sudo adduser leyla", "LeylaParol1", "LeylaParol1", "id leyla", "sudo usermod -aG sudo leyla", "id leyla", "sudo useradd -m tural", "exit"]);
    assert.match(out[2], /password updated successfully/);
    assert.doesNotMatch(out[3], /sudo/);
    assert.match(out[5], /27\(sudo\)/);
    assert.ok(lab.checks.run({type: "user", dev: "srv1", name: "leyla", sudo: true}).ok);
    assert.equal(lab.checks.run({type: "user", dev: "srv1", name: "tural", sudo: true}).ok, false);
    // parolsuz yaradılan hesabla girmək olmur; leyla girir
    const sh = lab.cli("srv1");
    assert.equal(sh.prompt(), "web1 login: ");
    sh.exec("tural"); assert.match(sh.exec("").lines.join(" "), /Login incorrect/);
    sh.exec("leyla"); sh.exec("LeylaParol1");
    assert.equal(sh.prompt(), "leyla@web1:~$ ");
    // parolun müddəti bitib → girişdə dəyişmə tələbi
    srv.fault("srv1", "pw-expired", {user: "leyla"});
    sh.exec("exit"); sh.exec("leyla");
    assert.match(sh.exec("LeylaParol1").lines.join(" "), /required to change your password immediately/);
    sh.exec("LeylaParol1"); sh.exec("YeniParol2026");
    assert.match(sh.exec("YeniParol2026").lines.join(" "), /password updated successfully/);
    assert.equal(sh.prompt(), "leyla@web1:~$ ");
    assert.ok(lab.checks.run({type: "user", dev: "srv1", name: "leyla", expired: false}).ok);
});

test("fayl əmrləri, boru və nano redaktor obyekti", async () => {
    const {lab, srv} = await linuxServer();
    const s = srv.shell("srv1", {user: "admin"});
    const run = line => s.exec(line).lines.map(l => (typeof l === "string" ? l : l.text));
    assert.deepEqual(run("pwd"), ["/home/admin"]);
    run("mkdir -p layihe/sened && cd layihe && echo birinci > a.txt && echo ikinci >> a.txt");
    assert.deepEqual(run("cat a.txt | grep -n ik"), ["2:ikinci"]);
    assert.deepEqual(run("wc -l a.txt"), ["2 a.txt"]);
    run("cp a.txt sened/b.txt; mv sened/b.txt sened/c.txt");
    assert.deepEqual(run("ls sened"), ["c.txt"]);
    assert.deepEqual(run("find . -name '*.txt'"), ["./a.txt", "./sened/c.txt"]);
    assert.match(run("ls -la /etc/netplan").join("\n"), /01-netcfg\.yaml/);
    assert.deepEqual(run("rm sened"), ["rm: cannot remove 'sened': Is a directory"]);
    run("rm -r sened");
    assert.deepEqual(run("ls"), ["a.txt"]);
    assert.equal(s.complete("cat a").line, "cat a.txt ");
    assert.equal(s.complete("sys").line, "systemctl ");
    assert.ok(s.complete("s").options.includes("ss"));
    // nano: redaktor obyekti qayıdır, yazı sessiya üzərindən gedir (icazə yoxlanır)
    let res = s.exec("nano /etc/hostname");
    assert.deepEqual({path: res.editor.path, text: res.editor.text, readonly: res.editor.readonly}, {path: "/etc/hostname", text: "web1\n", readonly: true});
    assert.match(s.writeFile("/etc/hostname", "x\n"), /Permission denied/);
    res = s.exec("sudo nano /etc/hostname");
    assert.equal(res.editor.readonly, false);
    assert.equal(s.writeFile("/etc/hostname", "db7"), null);
    assert.equal(lab.dev("srv1").os.files["/etc/hostname"], "db7\n");
    assert.deepEqual(run("echo $USER@$HOSTNAME"), ["admin@web1"]);
    assert.match(run("yoxdur")[0], /command not found/);
});

test("nasazlıqlar: disk dolu, vaxt sürüşməsi, RAM dolu — real alətlərlə tapılır və düzəlir", async () => {
    const {lab, srv} = await linuxServer({spec: {packages: ["nginx"]}});
    // disk dolu
    srv.fault("srv1", "disk-full");
    assert.equal(lab.checks.run({type: "disk", dev: "srv1", mount: "/"}).ok, false);
    let out = srv.sh("srv1", ["df -h /", "systemctl restart nginx", "journalctl -u nginx -n 5", "echo data > /var/log/test.log", "du -sh /var/log/syslog.1", "rm /var/log/syslog.1", "systemctl restart nginx", "df -h /"]);
    assert.match(out[0], /100% \/$/m);
    assert.match(out[1], /failed/);
    assert.match(out[2], /No space left on device/);
    assert.match(out[3], /No space left on device/);
    assert.match(out[4], /^9\d\dG/);
    assert.match(out[7], /\s1% \/$/m);
    assert.ok(lab.checks.run({type: "service", dev: "srv1", name: "nginx"}).ok);
    // vaxt sürüşməsi (CMOS batareyası): apt update imza vaxtına görə rədd edir
    srv.fault("srv1", "time-skew");
    out = srv.sh("srv1", ["date", "apt update", "timedatectl set-ntp true", "date", "apt update"]);
    assert.match(out[0], /2019/);
    assert.match(out[1], /is not valid yet/);
    assert.match(out[3], /2026/);
    assert.match(out[4], /Reading package lists/);
    assert.equal(lab.dev("srv1").hw.bios.rtcOffset, 0);
    // RAM dolu
    srv.fault("srv1", "ram-full", {name: "java"});
    out = srv.sh("srv1", ["free -h", "systemctl restart nginx", "journalctl -u nginx -n 4", "ps aux"]);
    assert.match(out[1], /failed/);
    assert.match(out[2], /Cannot allocate memory/);
    const pid = /root\s+(\d+).*java/.exec(out[3])[1];
    srv.sh("srv1", [`kill -9 ${pid}`, "systemctl start nginx"]);
    assert.ok(lab.checks.run({type: "service", dev: "srv1", name: "nginx"}).ok);
    // səhv yüklənmə sırası
    srv.fault("srv1", "boot-order"); srv.fastForward("srv1");
    assert.equal(lab.dev("srv1").os.state, "no-boot");
    assert.ok(srv.bios.set("srv1", {order: ["disk", "cd", "pxe"]}).ok);
    srv.power("srv1", "reset"); srv.fastForward("srv1");
    assert.equal(lab.dev("srv1").os.state, "running");
});

test("DHCP və DNS server rolları: dhcpd.conf → cfg.dhcp, bind zonası → cfg.dnsZone", async () => {
    const {lab, srv} = await linuxServer({spec: {packages: ["isc-dhcp-server", "bind9"]}});
    const dev = lab.dev("srv1");
    let out = srv.sh("srv1", ["systemctl status isc-dhcp-server", "journalctl -u isc-dhcp-server"]);
    assert.match(out[1], /No subnet declaration for eno1 \(192\.168\.10\.10\)/);
    out = srv.sh("srv1", ["write /etc/dhcp/dhcpd.conf <<EOF", "subnet 192.168.10.0 netmask 255.255.255.0 {", "  range 192.168.10.100 192.168.10.150", "  option routers 192.168.10.1;", "  option domain-name-servers 192.168.10.10;", "}", "EOF", "dhcpd -t"]);
    assert.match(out[7], /line 2: semicolon expected/);
    srv.sh("srv1", ["sed -i 's/10.150$/10.150;/' /etc/dhcp/dhcpd.conf", "systemctl restart isc-dhcp-server"]);
    assert.equal(dev.cfg.dhcp.enabled, true);
    assert.deepEqual(dev.cfg.dhcp.pools[0], {name: "subnet-192.168.10.0", net: "192.168.10.0", mask: 24, gateway: "192.168.10.1", dns: ["192.168.10.10"], start: "192.168.10.100", end: "192.168.10.150", excluded: [], options: {}});
    assert.ok(dev.services.some(s => s.name === "dhcp" && s.proto === "udp" && s.port === 67));
    // DNS
    srv.sh("srv1", ["write /etc/bind/named.conf.local <<EOF", 'zone "wcu.lan" {', "    type master;", '    file "/etc/bind/db.wcu.lan";', "};", "EOF",
        "write /etc/bind/db.wcu.lan <<EOF", "$TTL 3600", "@   IN  SOA ns1.wcu.lan. admin.wcu.lan. ( 1 3600 600 86400 3600 )", "@   IN  NS  ns1.wcu.lan.", "ns1 IN  A   192.168.10.10", "www IN  A   192.168.10.20", "EOF", "systemctl restart named"]);
    assert.deepEqual(dev.cfg.dnsZone, {"ns1.wcu.lan": "192.168.10.10", "www.wcu.lan": "192.168.10.20"});
    assert.ok(dev.services.some(s => s.name === "dns" && s.proto === "udp" && s.port === 53 && s.up));
    srv.sh("srv1", ["systemctl stop isc-dhcp-server"]);
    assert.equal(dev.cfg.dhcp.enabled, false);
});
