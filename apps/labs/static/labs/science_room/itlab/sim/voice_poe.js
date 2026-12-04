// İT laboratoriyası — PoE qidası (IP telefon və Wi‑Fi giriş nöqtəsi).
// Qayda: telefonun / AP-nin güc düyməsi və adapteri YOXDUR — o, yalnız şəbəkə kabeli ilə PoE verən (port.poe)
// İŞLƏK kommutator portuna (patch panel / divar rozetkası arası ola bilər) taxılıbsa işləyir. İstisna:
// `cfg.poeInjector = true` (ayrıca PoE injektoru / adapter) — lab.voice.poe.injector(devId, true).
// Nəticə cihazın `power.on` sahəsinə yazılır (bu növlərdə «düymə» = PoE var), ona görə `deviceUp()` hər yerdə
// (mühərrik, fiziki qat) düzgün cavab verir; `power.fed`-ə toxunulmur — o, fiziki qatındır.
import {peerOf, deviceUp} from "./world.js";

export const PD_KINDS = new Set(["phone", "ap"]);
const PASSIVE = new Set(["patchpanel", "wallport"]);

const DETAIL = {
    "no-cable": "Şəbəkə kabeli taxılmayıb — cihaz PoE ilə qidalanır.",
    "cable-fault": "Kabel zədəlidir — PoE qidası gəlmir.",
    "no-poe": "Qoşulduğu port PoE vermir (PoE kommutator və ya injektor lazımdır).",
    "source-off": "PoE verən kommutator sönülüdür.",
    "port-shutdown": "Kommutator portu söndürülüb (shutdown) — PoE də kəsilir.",
    "injector": "PoE injektoru ilə qidalanır.",
    "ok": "PoE qidası var.",
};

function twin(dev, port) {
    const id = String(port.id);
    const other = id.startsWith("R") ? id.slice(1) : "R" + id;
    return dev.ports.find(p => p.id === other) || null;
}

/** PoE mənbəyi: {ok, reason, detail, src?: devId, port?: portId} */
export function poeSource(lab, dev) {
    if (dev.cfg?.poeInjector) return {ok: true, reason: "injector", detail: DETAIL.injector, src: null};
    const pd = dev.ports.find(p => p.poe && p.media === "rj45") || dev.ports.find(p => p.media === "rj45");
    if (!pd) return {ok: false, reason: "no-cable", detail: DETAIL["no-cable"]};
    let cur = {dev, port: pd};
    for (let i = 0; i < 8; i++) {
        const peer = peerOf(lab.world, cur.dev.id, cur.port.id);
        if (!peer) return {ok: false, reason: "no-cable", detail: DETAIL["no-cable"]};
        if (peer.link.ok === false) return {ok: false, reason: "cable-fault", detail: DETAIL["cable-fault"]};
        if (PASSIVE.has(peer.dev.kind)) {
            const next = twin(peer.dev, peer.port);
            if (!next) return {ok: false, reason: "no-cable", detail: DETAIL["no-cable"]};
            cur = {dev: peer.dev, port: next};
            continue;
        }
        const fail = reason => ({ok: false, reason, detail: DETAIL[reason], src: peer.dev.id, port: peer.port.id});
        if (PD_KINDS.has(peer.dev.kind) || !peer.port.poe) return fail("no-poe");
        if (!deviceUp(peer.dev)) return fail("source-off");
        if (peer.port.admin === false) return fail("port-shutdown");
        return {ok: true, reason: "ok", detail: DETAIL.ok, src: peer.dev.id, port: peer.port.id};
    }
    return {ok: false, reason: "no-cable", detail: DETAIL["no-cable"]};
}

/** Cihaz işləyirmi (telefon/AP üçün PoE qaydası ilə, qalanlar üçün deviceUp). */
export function isPowered(lab, dev) {
    if (!dev) return false;
    if (!PD_KINDS.has(dev.kind)) return deviceUp(dev);
    return poeSource(lab, dev).ok && dev.power.fed !== false;
}

/** Bütün telefon/AP-lərin `power.on` sahəsini PoE vəziyyətinə uyğunlaşdırır. → dəyişən cihazların id-ləri */
export function applyPoe(lab) {
    const changed = [];
    for (const dev of Object.values(lab.world.devices)) {
        if (!PD_KINDS.has(dev.kind)) continue;
        const want = poeSource(lab, dev).ok;
        if (dev.power.on !== want) { dev.power.on = want; changed.push(dev.id); }
    }
    return changed;
}

export function installPoe(lab) {
    let busy = false;
    const run = () => {
        if (busy) return;
        busy = true;
        try {
            // kommutator sönəndə ondan qidalanan cihazlar da sönür — zəncir bitənə qədər (ən çox 4 dövr)
            for (let i = 0; i < 4; i++) {
                const changed = applyPoe(lab);
                if (!changed.length) break;
                for (const id of changed) {
                    const dev = lab.dev(id);
                    lab.log(dev.power.on ? `${dev.name}: PoE qidası gəldi — cihaz işə düşür.` : `${dev.name}: PoE qidası kəsildi — cihaz söndü.`,
                        {dev: id, level: dev.power.on ? "info" : "warn"});
                }
                lab.changed("power", {poe: true, devs: changed});
            }
        } finally { busy = false; }
    };
    run();
    lab.on("change", run);
    return {
        source: devId => poeSource(lab, lab.dev(devId) || {ports: []}),
        powered: devId => isPowered(lab, lab.dev(devId)),
        /** Ayrıca PoE injektoru / qida adapteri (PoE olmayan kommutatorla işləmək üçün). */
        injector(devId, on = true) {
            const dev = lab.dev(devId);
            if (!dev || !PD_KINDS.has(dev.kind)) return false;
            if (on) dev.cfg.poeInjector = true; else delete dev.cfg.poeInjector;
            lab.changed("power", {dev: devId});
            return true;
        },
        apply: run,
    };
}
