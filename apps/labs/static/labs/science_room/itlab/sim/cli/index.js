// NOS CLI — şəbəkə əməliyyat sisteminin («NOS») əmr sətri: marşrutlaşdırıcı, kommutator, L3 kommutator, firewall.
// install(lab): "nos" sessiya növünü qeyd edir (`lab.cli(devId)`, `lab.run(devId, [...])`) və `lab.nos` köməkçilərini verir.
import {markBoot, syncLinks, tracker} from "./logs.js";
import {createSession} from "./session.js";
import {configLines, liveView} from "./show_run.js";
import {bootFrom, ensureStartup, hasStartup, saveStartup, syncDerived} from "./state.js";

export const NOS_KINDS = ["router", "switch", "l3switch", "firewall"];
const isNos = dev => NOS_KINDS.includes(dev?.kind);
const isUp = dev => !!dev && dev.power.on && dev.power.fed !== false;

export function install(lab) {
    // `create`-in üçüncü arqumenti (lab.cli(dev, {fresh, via:"telnet"|"ssh", user, password})) verilərsə uzaq (vty) sessiya açılır.
    lab.sessions.register("nos", {
        match: isNos,
        create: (l, dev, opts) => createSession(l, dev, opts && (opts.via === "telnet" || opts.via === "ssh")
            ? {vty: true, user: opts.user, password: opts.password, proto: opts.via} : {}),
    });

    // Qida kəsilib qayıdanda running-config itir: startup-config varsa ondan yüklənir (real avadanlıq kimi).
    // Startup heç vaxt yazılmayıbsa (ssenarinin qurduğu, hələ toxunulmamış cihaz) konfiqurasiya saxlanılır.
    let power = new Map();
    let busy = false;
    lab.on("change", evt => {
        if (busy) return;
        if (evt?.kind === "load") { power = new Map(); }
        for (const dev of Object.values(lab.world.devices)) {
            if (!isNos(dev)) continue;
            const up = isUp(dev), was = power.get(dev.id);
            power.set(dev.id, up);
            if (was !== false || !up || !hasStartup(dev)) continue;
            busy = true;
            try {
                bootFrom(lab, dev);
                markBoot(dev);
                lab.changed("cfg", {dev: dev.id, boot: true});
            } finally { busy = false; }
        }
        // Jurnal hadisə anında yazılır: iki əmr arasında düşüb-qalxan link (boş birləşdirici, kabelin yenidən taxılması)
        // də %LINK-3-UPDOWN sətri verir. Konsolu heç açılmamış cihazlar ilk «link-flap» hadisəsindən izlənir.
        for (const dev of Object.values(lab.world.devices)) {
            if (isNos(dev) && (tracker(dev).states || evt?.kind === "link-flap")) syncLinks(lab, dev);
        }
    });

    lab.nos = {
        kinds: NOS_KINDS,
        /** Running-config mətni (sətirlər). */
        runningConfig(devId) { const dev = lab.dev(devId); return dev && isNos(dev) ? configLines(liveView(dev)) : []; },
        /** `write memory`-nin başsız qarşılığı. */
        save(devId) { const dev = lab.dev(devId); if (dev && isNos(dev)) saveStartup(dev); },
        /** Ssenari qurulandan sonra: bütün şəbəkə cihazlarının cari konfiqini startup kimi yadda saxla. */
        saveAll() { for (const dev of Object.values(lab.world.devices)) if (isNos(dev)) saveStartup(dev); },
        /** Konsol açılanda: startup heç yazılmayıbsa cari vəziyyəti «zavoddan gələn» startup say. */
        ensureStartup(devId) { const dev = lab.dev(devId); if (dev && isNos(dev)) ensureStartup(dev); },
        /** GUI formaları cfg-ni birbaşa dəyişəndən sonra törəmə sahələri (DHCP start/end, ssh/telnet) yeniləyir. */
        sync(devId) { const dev = lab.dev(devId); if (dev && isNos(dev)) syncDerived(dev); },
        /** Konsol jurnalının buferi (show logging). */
        logBuffer(devId) { const dev = lab.dev(devId); return dev ? [...tracker(dev).buf] : []; },
    };
}
