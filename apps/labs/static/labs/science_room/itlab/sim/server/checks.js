// SERVER — tapşırıq yoxlamaları (CONTRACT §3): os, raid, service, vm, user, disk, bmc.
import {ensure} from "./hw.js";
import {LEVELS} from "./raid.js";
import {unitName} from "./services.js";
import {recalc} from "./fs.js";
import {reach} from "./bmc.js";
import {vmsOf} from "./vhost.js";

const DISTRO_ALIAS = {"linux-server-24": "linux", "linux-server": "linux", "vhost-8": "vhost", "hypervisor": "vhost"};
const no = detail => ({ok: false, detail});
const yes = detail => ({ok: true, detail});

function host(lab, id) {
    const dev = lab.dev(id);
    if (!dev) return {err: no(`«${id}» cihazı tapılmadı.`)};
    if (dev.kind !== "server" && dev.kind !== "vm") return {err: no(`«${dev.name}» server və ya VM deyil.`)};
    return {dev: ensure(lab, dev)};
}

export function registerChecks(lab) {
    const reg = lab.checks.register;

    reg("os", (lab_, c) => {
        const {dev, err} = host(lab, c.dev);
        if (err) return err;
        const os = dev.os, want = c.state === "login" ? "running" : c.state || "running";
        if (os.state !== want) return no(`${dev.name}: OS vəziyyəti «${os.state}» (gözlənilən: «${want}»).`);
        const distro = os.live ? "rescue" : os.distro;
        if (c.distro && (DISTRO_ALIAS[c.distro] || c.distro) !== distro) return no(`${dev.name}: quraşdırılmış sistem «${distro || "yoxdur"}» (gözlənilən: «${c.distro}»).`);
        if (c.hostname && os.hostname !== c.hostname) return no(`${dev.name}: hostname «${os.hostname}» (gözlənilən: «${c.hostname}»).`);
        return yes(`${dev.name}: sistem işləyir.`);
    });

    reg("raid", (lab_, c) => {
        const {dev, err} = host(lab, c.dev);
        if (err) return err;
        const arrays = dev.hw.raid.arrays;
        if (!arrays.length) return no(`${dev.name}: heç bir RAID massivi yaradılmayıb.`);
        const state = c.state || "optimal";
        const hit = arrays.find(a => (c.level === undefined || String(a.level) === String(c.level).replace(/^raid\s*/i, "")) && (state === "any" || a.state === state) && (c.minGB === undefined || a.sizeGB >= c.minGB));
        if (hit) return yes(`${dev.name}: ${hit.name} — ${LEVELS[hit.level]?.name || hit.level}, ${hit.sizeGB} GB, ${hit.state}.`);
        const a = arrays[0];
        return no(`${dev.name}: uyğun massiv yoxdur (mövcud: ${LEVELS[a.level]?.name || a.level}, ${a.sizeGB} GB, ${a.state}).`);
    });

    reg("service", (lab_, c) => {
        const {dev, err} = host(lab, c.dev);
        if (err) return err;
        const os = dev.os, name = unitName(c.name), unit = os.units?.[name];
        const wantUp = c.up !== false;
        const svc = (dev.services || []).find(s => (s.name === c.name || s.unit === name) && (c.port === undefined || s.port === c.port));
        const up = os.state === "running" && (unit ? !!unit.active : !!svc?.up);
        if (!unit && !svc && wantUp) return no(`${dev.name}: «${c.name}» xidməti quraşdırılmayıb.`);
        if (up !== wantUp) return no(`${dev.name}: «${c.name}» xidməti ${up ? "işləyir" : "işləmir"}${unit?.failed ? " (failed — journalctl -u ilə səbəbə baxın)" : ""}.`);
        if (c.port !== undefined && wantUp && !(dev.services || []).some(s => s.port === c.port && s.up)) return no(`${dev.name}: ${c.port} portu dinlənilmir.`);
        if (c.enabled !== undefined && !!unit?.enabled !== !!c.enabled) return no(`${dev.name}: «${c.name}» ${unit?.enabled ? "enable edilib" : "enable edilməyib — yenidən yüklənmədən sonra qalxmayacaq"}.`);
        return yes(`${dev.name}: «${c.name}» ${wantUp ? "işləyir" : "dayanıb"}.`);
    });

    reg("vm", (lab_, c) => {
        const h = lab.dev(c.host);
        if (!h) return no(`«${c.host}» hostu tapılmadı.`);
        let vms = vmsOf(lab, h.id);
        if (c.name) vms = vms.filter(v => v.name === c.name);
        if (c.state) {
            vms = vms.filter(v => {
                ensure(lab, v);
                if (c.state === "on") return v.power.on && v.os.state !== "off";
                if (c.state === "off") return !v.power.on || v.os.state === "off";
                return v.os.state === c.state;
            });
        }
        const need = c.count ?? 1;
        if (vms.length < need) return no(`${h.name}: tələbə uyğun VM sayı ${vms.length} (lazımdır: ${need})${c.name ? ` — «${c.name}»` : ""}${c.state ? `, vəziyyət «${c.state}»` : ""}.`);
        return yes(`${h.name}: ${vms.length} uyğun VM.`);
    });

    reg("user", (lab_, c) => {
        const {dev, err} = host(lab, c.dev);
        if (err) return err;
        const u = dev.os.users.find(x => x.name === c.name);
        if (!u) return no(`${dev.name}: «${c.name}» istifadəçisi yoxdur.`);
        if (c.sudo !== undefined && !!u.sudo !== !!c.sudo) return no(`${dev.name}: «${c.name}» ${u.sudo ? "sudo qrupundadır" : "sudo qrupunda deyil"}.`);
        if (c.expired !== undefined && !!u.expired !== !!c.expired) return no(`${dev.name}: «${c.name}» parolunun müddəti ${u.expired ? "bitib" : "bitməyib"}.`);
        if (c.password !== undefined && (u.pass === null) === !!c.password) return no(`${dev.name}: «${c.name}» üçün parol ${u.pass === null ? "təyin edilməyib" : "təyin edilib"}.`);
        return yes(`${dev.name}: «${c.name}» mövcuddur.`);
    });

    reg("disk", (lab_, c) => {
        const {dev, err} = host(lab, c.dev);
        if (err) return err;
        recalc(dev.os);
        const mount = c.mount || "/";
        const m = (dev.os.mounts || []).find(x => x.mount === mount);
        if (!m) return no(`${dev.name}: «${mount}» ayrıca bölmə kimi mövcud deyil.`);
        const pct = Math.ceil((m.usedGB / m.sizeGB) * 100);
        const max = c.maxUsePct ?? 90;
        if (pct > max) return no(`${dev.name}: «${mount}» ${pct} % doludur (hədd: ${max} %).`);
        if (c.minGB !== undefined && m.sizeGB < c.minGB) return no(`${dev.name}: «${mount}» ${m.sizeGB} GB-dır (ən azı ${c.minGB} GB olmalıdır).`);
        return yes(`${dev.name}: «${mount}» ${pct} % dolu.`);
    });

    reg("bmc", (lab_, c) => {
        const dev = lab.dev(c.dev);
        if (!dev || dev.kind !== "server") return no(`«${c.dev}» serveri tapılmadı.`);
        ensure(lab, dev);
        const r = reach(lab, dev);
        if (!r.ok) return no(`${dev.name}: BMC əlçatan deyil — ${r.detail}`);
        if (c.ip && dev.hw.bmc.ip !== c.ip) return no(`${dev.name}: BMC ünvanı ${dev.hw.bmc.ip} (gözlənilən: ${c.ip}).`);
        if (c.password === "changed" && !dev.hw.bmc.pwChanged) return no(`${dev.name}: BMC-nin standart parolu dəyişdirilməyib.`);
        if (c.media !== undefined && (dev.hw.bmc.media || null) !== (c.media || null)) return no(`${dev.name}: virtual media «${dev.hw.bmc.media || "boş"}» (gözlənilən: «${c.media || "boş"}»).`);
        return yes(`${dev.name}: BMC ${dev.hw.bmc.ip} ünvanında əlçatandır.`);
    });
}
