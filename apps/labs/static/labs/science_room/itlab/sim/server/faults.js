// SERVER — nasazlıq ssenariləri üçün inyeksiya: `lab.server.fault(devId, type, opts)`.
// Hər nasazlıq real alətlərlə diaqnoz olunur (df, journalctl, systemctl status, ip a, BMC, POST ekranı…):
//
//   type            opts                                   əlamət → düzəliş
//   "disk-full"     {path="/var/log/syslog.1"}             df -h 100 %, xidmətlər qalxmır → iri faylı sil/truncate
//   "svc-config"    {unit="nginx"}                         systemctl status: failed; journalctl -u sətri göstərir → konfiqi düzəlt
//   "svc-disabled"  {unit}                                 xidmət dayanıb və enable deyil → start + enable
//   "bad-netplan"   {kind:"gateway"|"indent"|"mask"|"dns"} ping/apt işləmir → /etc/netplan/*.yaml düzəlt + netplan apply
//   "pw-expired"    {user}                                 girişdə parol dəyişmə tələbi → yeni parol / chage
//   "disk-fail"     {slot}                                 BMC/POST: degraded → diski dəyiş (raid.replace) → rebuild
//   "boot-order"    {}                                     «No bootable device» → BIOS → Boot sırasını düzəlt
//   "time-skew"     {days=-2555}                           apt update «not valid yet», TLS səhvi → BIOS tarixi / timedatectl
//   "ram-full"      {name="java", leaveGB=0.02}            free -h dolu, xidmət «Cannot allocate memory» → kill <pid>
import {failDisk, reconcile} from "./raid.js";
import {restartUnit, stopUnit, syncServices, memUsedGB} from "./services.js";
import {applyNetplan, clearNet, netplanFiles} from "./netcfg.js";
import {recalc, mountFor} from "./fs.js";
import {halt, startPost, machineUp, volumeLoss} from "./boot.js";

const fail = (error, detail) => ({ok: false, error, detail});
const linuxUp = dev => dev.os.distro === "linux" && !!dev.os.installed;

const BREAK = {
    nginx: os => { const p = "/etc/nginx/sites-enabled/default"; os.files[p] = (os.files[p] || "").replace(/listen (\d+)[^;\n]*;/, "listen $1 default_server"); },
    apache2: os => { const p = "/etc/apache2/ports.conf"; os.files[p] = (os.files[p] || "").replace(/^Listen /m, "Listn "); },
    ssh: os => { const p = "/etc/ssh/sshd_config"; os.files[p] = (os.files[p] || "") + "PermitRootLogn no\n"; },
    "isc-dhcp-server": os => { const p = "/etc/dhcp/dhcpd.conf"; os.files[p] = (os.files[p] || "").replace(/^(\s*range [^;\n]+);/m, "$1"); },
    named: os => { const p = "/etc/bind/named.conf.local"; os.files[p] = (os.files[p] || "") + 'zone "broken.lan" { type master; file "/etc/bind/db.broken.lan";\n'; },
    mariadb: os => { const p = "/etc/mysql/mariadb.conf.d/50-server.cnf"; os.files[p] = (os.files[p] || "").replace("bind-address", "bnd-address"); },
};

export function fault(lab, dev, type, opts = {}) {
    const os = dev.os;
    const note = extra => { dev.faults.push({type, ...extra}); lab.changed("server", {dev: dev.id, fault: type}); return {ok: true}; };
    switch (type) {
        case "disk-full": {
            if (!linuxUp(dev)) return fail("no-os", "Linux quraşdırılmayıb.");
            const path = opts.path || "/var/log/syslog.1";
            recalc(os);
            const m = mountFor(os, path);
            os.big = os.big || {};
            os.big[path] = Math.max(0.1, m.sizeGB - m.usedGB);
            os.files[path] = "";
            recalc(os);
            return note({path});
        }
        case "svc-config": {
            const unit = opts.unit || "nginx";
            if (!linuxUp(dev) || !os.units[unit] || !BREAK[unit]) return fail("no-unit", `«${unit}» xidməti quraşdırılmayıb.`);
            BREAK[unit](os);
            if (os.state === "running") restartUnit(lab, dev, unit);
            return note({unit});
        }
        case "svc-disabled": {
            const unit = opts.unit || "nginx";
            if (!linuxUp(dev) || !os.units[unit]) return fail("no-unit", `«${unit}» xidməti quraşdırılmayıb.`);
            os.units[unit].enabled = false;
            if (os.state === "running") stopUnit(lab, dev, unit);
            return note({unit});
        }
        case "bad-netplan": {
            if (!linuxUp(dev)) return fail("no-os", "Linux quraşdırılmayıb.");
            const file = netplanFiles(os)[0];
            if (!file) return fail("no-netplan", "netplan faylı yoxdur.");
            const kind = opts.kind || "gateway";
            let text = os.files[file];
            if (kind === "gateway") text = text.replace(/via: (\d+)\.(\d+)\.(\d+)\.(\d+)/, (m, a, b, c2, d) => `via: ${a}.${b}.${(+c2 + 1) % 255}.${d}`);
            else if (kind === "indent") text = text.replace(/\n {6}addresses:/, "\n\taddresses:");
            else if (kind === "mask") text = text.replace(/(- \d+\.\d+\.\d+\.\d+)\/\d+/, "$1/30");
            else if (kind === "dns") text = text.replace(/\n {6}nameservers:\n {8}addresses: \[[^\]]*\]\n(?: {8}search: \[[^\]]*\]\n)?/, "\n");
            os.files[file] = text;
            if (os.state === "running") { const r = applyNetplan(lab, dev); if (!r.ok) clearNet(lab, dev); syncServices(lab, dev); }
            return note({kind});
        }
        case "pw-expired": {
            const u = os.users.find(x => x.name === (opts.user || os.users[0]?.name));
            if (!u) return fail("no-user", "İstifadəçi tapılmadı.");
            u.expired = true;
            return note({user: u.name});
        }
        case "disk-fail": {
            const slot = opts.slot ?? dev.hw.raid.arrays[0]?.disks[0] ?? 0;
            const r = failDisk(lab, dev, slot);
            if (!r.ok) return fail("no-disk", "Bu yuvada disk yoxdur.");
            const rec = reconcile(lab, dev);
            if (rec.failed.length) volumeLoss(lab, dev, rec.failed);
            return note({slot});
        }
        case "boot-order": {
            dev.hw.boot.order = ["pxe", "cd", "none"];
            if (machineUp(lab, dev) && os.state !== "off") { halt(lab, dev); startPost(lab, dev); }
            return note({});
        }
        case "time-skew": {
            dev.hw.bios.rtcOffset = Math.round((opts.days ?? -2555) * 86400);
            os.clockAdj = 0; os.ntpSynced = false;
            return note({days: opts.days ?? -2555});
        }
        case "ram-full": {
            if (!linuxUp(dev)) return fail("no-os", "Linux quraşdırılmayıb.");
            const name = opts.name || "java";
            os.hogs = os.hogs || [];
            const pid = (os.pidSeq = (os.pidSeq || 700) + 1591);
            os.hogs.push({pid, name, cmd: opts.cmd || `/usr/bin/${name} -Xmx${dev.hw.ramGB}g -jar /opt/app/report-worker.jar`, memGB: Math.max(0.1, dev.hw.ramGB - memUsedGB(dev) - (opts.leaveGB ?? 0.02)), cpu: 187.5, user: opts.user || "root", persist: !!opts.persist});
            return note({name, pid});
        }
        default:
            return fail("bad-type", `Naməlum nasazlıq növü: ${type}`);
    }
}
