// SERVER — «Linux Server 24 LTS» məlumatları: paket kataloqu, baza fayl sistemi, ilkin konfiqurasiya faylları.
import {URL_HTTP, MIRROR_HOST, prefixToMask, network} from "./util.js";

export const DISTRO = {id: "linux", name: "Linux Server", version: "24.04 LTS", pretty: "Linux Server 24.04 LTS", kernel: "6.8.0-45-generic", codename: "lynx"};

/** Paket kataloqu. units — paketin gətirdiyi systemd vahidləri; cmds — əmrlər; mb — quraşdırılmış ölçü (MB). */
export const PACKAGES = {
    "nginx": {ver: "1.24.0-2", mb: 1.6, desc: "small, powerful, scalable web/proxy server", units: ["nginx"], cmds: ["nginx"]},
    "apache2": {ver: "2.4.58-1", mb: 8.4, desc: "Apache HTTP Server", units: ["apache2"], cmds: ["apache2ctl", "apachectl"]},
    "openssh-server": {ver: "1:9.6p1-3", mb: 2.1, desc: "secure shell (SSH) server, for secure access from remote machines", units: ["ssh"], cmds: ["sshd"]},
    "isc-dhcp-server": {ver: "4.4.3-P1-4", mb: 1.5, desc: "ISC DHCP server for automatic IP address assignment", units: ["isc-dhcp-server"], cmds: ["dhcpd"]},
    "bind9": {ver: "1:9.18.28-0", mb: 3.4, desc: "Internet Domain Name Server", units: ["named"], cmds: ["named-checkconf", "named-checkzone", "rndc"]},
    "mariadb-server": {ver: "1:10.11.8-0", mb: 196, desc: "MariaDB database server", units: ["mariadb"], cmds: ["mysql", "mariadb"]},
    "samba": {ver: "2:4.19.5", mb: 71, desc: "SMB/CIFS file, print, and login server for Unix", units: ["smbd"], cmds: ["testparm", "smbstatus"]},
    "nfs-kernel-server": {ver: "1:2.6.4-3", mb: 0.6, desc: "support for NFS kernel server", units: ["nfs-server"], cmds: ["exportfs"]},
    "ufw": {ver: "0.36.2-6", mb: 0.8, desc: "program for managing a Netfilter firewall", units: ["ufw"], cmds: ["ufw"], base: true},
    "htop": {ver: "3.3.0-4", mb: 0.4, desc: "interactive processes viewer", cmds: ["htop"]},
    "net-tools": {ver: "2.10-0.1", mb: 0.8, desc: "NET-3 networking toolkit (ifconfig, netstat, route)", cmds: ["ifconfig", "netstat", "route"]},
    "dnsutils": {ver: "1:9.18.28-0", mb: 0.3, desc: "clients provided with BIND 9 (dig, nslookup)", cmds: ["dig", "nslookup", "host"], base: true},
    "traceroute": {ver: "1:2.1.5-1", mb: 0.2, desc: "traces the route taken by packets over an IPv4 network", cmds: ["traceroute"], base: true},
    "curl": {ver: "8.5.0-2", mb: 0.5, desc: "command line tool for transferring data with URL syntax", cmds: ["curl"], base: true},
    "wget": {ver: "1.21.4-1", mb: 0.9, desc: "retrieves files from the web", cmds: ["wget"], base: true},
    "nano": {ver: "7.2-2", mb: 0.9, desc: "small, friendly text editor", cmds: ["nano"], base: true},
    "vim": {ver: "2:9.1.0016", mb: 4.0, desc: "Vi IMproved - enhanced vi editor", cmds: ["vim", "vi"]},
    "tree": {ver: "2.1.1-2", mb: 0.1, desc: "displays an indented directory tree", cmds: ["tree"]},
    "chrony": {ver: "4.5-1", mb: 0.6, desc: "versatile implementation of the Network Time Protocol", units: ["chrony"], cmds: ["chronyc"]},
    "fail2ban": {ver: "1.0.2-3", mb: 2.3, desc: "ban hosts that cause multiple authentication errors", units: ["fail2ban"], cmds: ["fail2ban-client"]},
    "sudo": {ver: "1.9.15p5-3", mb: 2.2, desc: "provide limited super user privileges to specific users", cmds: ["sudo"], base: true},
    "systemd": {ver: "255.4-1", mb: 22, desc: "system and service manager", base: true},
    "iproute2": {ver: "6.1.0-1", mb: 3.6, desc: "networking and traffic control tools", cmds: ["ip", "ss"], base: true},
    "iputils-ping": {ver: "3:20240117-1", mb: 0.1, desc: "tools to test the reachability of network hosts", cmds: ["ping"], base: true},
    "netplan.io": {ver: "1.0-2", mb: 0.4, desc: "declarative network configuration", cmds: ["netplan"], base: true},
    "apt": {ver: "2.7.14", mb: 4.2, desc: "commandline package manager", cmds: ["apt", "apt-get"], base: true},
    "cron": {ver: "3.0pl1-184", mb: 0.2, desc: "process scheduling daemon", units: ["cron"], base: true},
    "rsyslog": {ver: "8.2312.0-3", mb: 1.7, desc: "reliable system and kernel logging daemon", units: ["rsyslog"], base: true},
    "systemd-timesyncd": {ver: "255.4-1", mb: 0.2, desc: "minimalistic service to synchronize local time with NTP servers", units: ["systemd-timesyncd"], base: true},
};
export const BASE_PACKAGES = Object.keys(PACKAGES).filter(k => PACKAGES[k].base);

/** Quraşdırıcının «Featured server packages» dəstləri. */
export const PACKAGE_SETS = [
    {id: "web", label: "Web server (nginx)", pkgs: ["nginx"]},
    {id: "database", label: "Database server (mariadb-server)", pkgs: ["mariadb-server"]},
    {id: "dhcp", label: "DHCP server (isc-dhcp-server)", pkgs: ["isc-dhcp-server"]},
    {id: "dns", label: "DNS server (bind9)", pkgs: ["bind9"]},
    {id: "files", label: "File server (samba)", pkgs: ["samba"]},
];

/** Əmr → onu gətirən paket (quraşdırılmayıbsa «command not found … apt install»). */
export const CMD_PKG = {};
for (const [name, p] of Object.entries(PACKAGES)) for (const c of p.cmds || []) CMD_PKG[c] = name;

export const INDEX_HTML = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and working.</p>
</body>
</html>
`;

/** Paket quraşdırılanda yaranan konfiqurasiya faylları (mövcud fayllar üzərinə yazılmır). */
export function packageFiles(name, dev) {
    const host = dev.os?.hostname || "server";
    switch (name) {
        case "nginx": return {
            "/etc/nginx/nginx.conf": "user www-data;\nworker_processes auto;\npid /run/nginx.pid;\n\nevents {\n    worker_connections 768;\n}\n\nhttp {\n    sendfile on;\n    include /etc/nginx/mime.types;\n    access_log /var/log/nginx/access.log;\n    error_log /var/log/nginx/error.log;\n    include /etc/nginx/sites-enabled/*;\n}\n",
            "/etc/nginx/sites-enabled/default": "server {\n    listen 80 default_server;\n    root /var/www/html;\n    index index.html;\n    server_name _;\n\n    location / {\n        try_files $uri $uri/ =404;\n    }\n}\n",
            "/var/www/html/index.html": INDEX_HTML,
            "/var/log/nginx/access.log": "", "/var/log/nginx/error.log": "",
        };
        case "apache2": return {
            "/etc/apache2/ports.conf": "# If you just change the port or add more ports here, you will likely also\n# have to change the VirtualHost statement in sites-enabled/000-default.conf\n\nListen 80\n",
            "/etc/apache2/sites-enabled/000-default.conf": "<VirtualHost *:80>\n    ServerAdmin webmaster@localhost\n    DocumentRoot /var/www/html\n    ErrorLog ${APACHE_LOG_DIR}/error.log\n</VirtualHost>\n",
            "/var/www/html/index.html": INDEX_HTML.replace(/nginx/g, "Apache2").replace("Welcome to Apache2!", "Apache2 Default Page"),
        };
        case "openssh-server": return {
            "/etc/ssh/sshd_config": "# This is the sshd server system-wide configuration file.\n\nPort 22\n#ListenAddress 0.0.0.0\nPermitRootLogin prohibit-password\nPasswordAuthentication yes\nPubkeyAuthentication yes\nX11Forwarding no\nSubsystem sftp /usr/lib/openssh/sftp-server\n",
        };
        case "isc-dhcp-server": return {
            "/etc/dhcp/dhcpd.conf": "# dhcpd.conf — sample configuration file for the ISC DHCP server\n#\noption domain-name \"example.lan\";\ndefault-lease-time 600;\nmax-lease-time 7200;\nauthoritative;\n\n# A subnet declaration is required for every network the server listens on:\n#subnet 192.168.10.0 netmask 255.255.255.0 {\n#  range 192.168.10.100 192.168.10.200;\n#  option routers 192.168.10.1;\n#  option domain-name-servers 192.168.10.1;\n#}\n",
            "/etc/default/isc-dhcp-server": "# On what interfaces should the DHCP server (dhcpd) serve DHCP requests?\nINTERFACESv4=\"\"\n",
        };
        case "bind9": return {
            "/etc/bind/named.conf.options": "options {\n    directory \"/var/cache/bind\";\n    recursion yes;\n    allow-query { any; };\n    // forwarders {\n    //     198.51.100.53;\n    // };\n    listen-on { any; };\n};\n",
            "/etc/bind/named.conf.local": "//\n// Do any local configuration here\n//\n// zone \"example.lan\" {\n//     type master;\n//     file \"/etc/bind/db.example.lan\";\n// };\n",
            "/etc/bind/db.local": "$TTL 604800\n@   IN  SOA localhost. root.localhost. ( 2 604800 86400 2419200 604800 )\n@   IN  NS  localhost.\n@   IN  A   127.0.0.1\n",
        };
        case "mariadb-server": return {
            "/etc/mysql/mariadb.conf.d/50-server.cnf": "[mysqld]\nuser = mysql\npid-file = /run/mysqld/mysqld.pid\ndatadir = /var/lib/mysql\n\n# Instead of skip-networking the default is now to listen only on\n# localhost which is more compatible and is not less secure.\nbind-address = 127.0.0.1\nport = 3306\n",
        };
        case "samba": return {
            "/etc/samba/smb.conf": `[global]\n   workgroup = WORKGROUP\n   server string = ${host} server (Samba)\n   security = user\n   map to guest = bad user\n\n;[share]\n;   path = /srv/share\n;   read only = no\n;   guest ok = no\n`,
        };
        case "nfs-kernel-server": return {"/etc/exports": "# /etc/exports: the access control list for filesystems which may be exported to NFS clients.\n#\n# Example:\n# /srv/nfs  192.168.10.0/24(rw,sync,no_subtree_check)\n"};
        case "fail2ban": return {"/etc/fail2ban/jail.conf": "[DEFAULT]\nbantime = 10m\nfindtime = 10m\nmaxretry = 5\n\n[sshd]\nenabled = true\n"};
        case "chrony": return {"/etc/chrony/chrony.conf": "pool ntp.example.az iburst maxsources 4\ndriftfile /var/lib/chrony/chrony.drift\nmakestep 1 3\n"};
        default: return {};
    }
}

/** Quraşdırıcının yazdığı netplan faylı. net = {iface, mode:"dhcp"|"static"|"none", ip, prefix, gateway, dns:[..], search} */
export function netplanText(net, allIfaces) {
    const out = ["# This is the network config written by 'installer'", "network:", "  version: 2", "  ethernets:"];
    for (const name of allIfaces) {
        if (name !== net.iface || net.mode === "none") continue;
        out.push(`    ${name}:`);
        if (net.mode === "dhcp") { out.push("      dhcp4: true"); continue; }
        out.push("      dhcp4: false", "      addresses:", `        - ${net.ip}/${net.prefix}`);
        if (net.gateway) out.push("      routes:", "        - to: default", `          via: ${net.gateway}`);
        if (net.dns?.length) {
            out.push("      nameservers:", `        addresses: [${net.dns.join(", ")}]`);
            if (net.search) out.push(`        search: [${net.search}]`);
        }
    }
    if (out.length === 4) out[3] = "  ethernets: {}";
    return out.join("\n") + "\n";
}

/** Təzə quraşdırılmış sistemin fayl ağacı. */
export function baseFiles({hostname, user, fullName, layout}) {
    const fstab = ["# /etc/fstab: static file system information.", "# <file system> <mount point> <type> <options> <dump> <pass>",
        ...layout.map(m => `${m.dev.padEnd(28)} ${m.mount.padEnd(8)} ${m.fs.padEnd(6)} ${m.fs === "swap" ? "sw" : "defaults"}  0 ${m.mount === "/" ? 1 : m.fs === "swap" ? 0 : 2}`)];
    return {
        "/etc/os-release": `PRETTY_NAME="${DISTRO.pretty}"\nNAME="${DISTRO.name}"\nVERSION_ID="24.04"\nVERSION="${DISTRO.version} (${DISTRO.codename})"\nID=linuxserver\nID_LIKE=debian\n`,
        "/etc/hostname": `${hostname}\n`,
        "/etc/hosts": `127.0.0.1 localhost\n127.0.1.1 ${hostname}\n\n# The following lines are desirable for IPv6 capable hosts\n::1     ip6-localhost ip6-loopback\n`,
        "/etc/fstab": fstab.join("\n") + "\n",
        "/etc/timezone": "Asia/Baku\n",
        "/etc/motd": "",
        "/etc/issue": `${DISTRO.pretty} \\n \\l\n`,
        "/etc/sudoers": "# This file MUST be edited with the 'visudo' command as root.\nDefaults env_reset\nroot  ALL=(ALL:ALL) ALL\n%sudo ALL=(ALL:ALL) ALL\n",
        "/etc/apt/sources.list": `deb ${URL_HTTP}${MIRROR_HOST}/linuxserver ${DISTRO.codename} main restricted universe\ndeb ${URL_HTTP}${MIRROR_HOST}/linuxserver ${DISTRO.codename}-updates main restricted universe\ndeb ${URL_HTTP}${MIRROR_HOST}/linuxserver ${DISTRO.codename}-security main restricted universe\n`,
        "/etc/ufw/ufw.conf": "# /etc/ufw/ufw.conf\nENABLED=no\nLOGLEVEL=low\n",
        "/etc/systemd/timesyncd.conf": "[Time]\nNTP=ntp.example.az\n",
        "/etc/login.defs": "PASS_MAX_DAYS 99999\nPASS_MIN_DAYS 0\nPASS_WARN_AGE 7\nUID_MIN 1000\n",
        [`/home/${user}/.bashrc`]: "# ~/.bashrc: executed by bash(1) for non-login shells.\nalias ll='ls -alF'\nalias la='ls -A'\n",
        [`/home/${user}/.profile`]: "# ~/.profile: executed by the command interpreter for login shells.\n",
        "/root/.bashrc": "# ~/.bashrc: executed by bash(1) for non-login shells.\n",
        "/var/log/dpkg.log": "", "/var/log/apt/history.log": "",
        "/var/log/installer/installer-journal.txt": `installer: system installed for ${fullName || user}\n`,
        "/tmp/.keep": "",
    };
}

/** Rescue mühitinin (RAM-da) kiçik fayl sistemi. */
export const RESCUE_FILES = {
    "/etc/os-release": 'PRETTY_NAME="Rescue Live 24"\nNAME="Rescue Live"\nID=rescue\n',
    "/etc/hostname": "rescue\n",
    "/root/README.txt": "Rescue Live 24 — recovery environment (runs from RAM).\n\n  lsblk                      list disks and partitions\n  mount /dev/sda3 /mnt       mount the installed root partition (see lsblk; LVM: /dev/mapper/vg0-root)\n  chroot /mnt                switch into the installed system\n  passwd <user>              reset a forgotten password (inside chroot)\n  nano /etc/netplan/*.yaml   fix a broken network configuration (inside chroot)\n  exit ; reboot              leave chroot and restart (unmount the rescue ISO first!)\n",
};

/** Sadə şəbəkə xülasəsi (motd üçün). */
export function subnetText(ip, prefix) { return ip ? `${network(ip, prefix)}/${prefix} (${prefixToMask(prefix)})` : "—"; }
