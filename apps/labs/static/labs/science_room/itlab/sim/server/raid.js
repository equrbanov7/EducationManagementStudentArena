// SERVER — aparat RAID kontrolleri: massiv yarat/sil, real tutum riyaziyyatı, disk sıradan çıxması → degraded,
// isti ehtiyat (hot spare), disk dəyişdirmə → rebuild (sim vaxtı ilə irəliləyir), RAID 0 itkisi = məlumat itkisi.
import {sel, makeDisk} from "./hw.js";

export const LEVELS = {
    0: {min: 2, name: "RAID 0", note: "Stripe — sürətli, ehtiyatsız: bir disk xarab olsa bütün məlumat itir."},
    1: {min: 2, max: 2, name: "RAID 1", note: "Güzgü — iki disk, biri xarab ola bilər."},
    5: {min: 3, name: "RAID 5", note: "Paritet — bir diskin tutumu paritetə gedir, bir disk xarab ola bilər."},
    6: {min: 4, name: "RAID 6", note: "İkiqat paritet — iki disk xarab ola bilər."},
    10: {min: 4, even: true, name: "RAID 10", note: "Güzgülərin stripe-ı — hər cütdən bir disk xarab ola bilər."},
};

/** İstifadə olunan tutum (GB). sizes — üzv disklərin ölçüləri; ən kiçik disk hamını məhdudlaşdırır. */
export function capacity(level, sizes) {
    const n = sizes.length, s = Math.min(...sizes);
    if (!n) return 0;
    switch (Number(level)) {
        case 0: return n * s;
        case 1: return s;
        case 5: return (n - 1) * s;
        case 6: return (n - 2) * s;
        case 10: return (n / 2) * s;
        default: return 0;
    }
}

/** Massiv yaratmağın düzgünlüyü. → null | {code, text} (text — ingiliscə kontroller mesajı) */
export function validate(level, count) {
    const spec = LEVELS[Number(level)];
    if (!spec) return {code: "bad-level", text: `Unsupported RAID level: ${level}`};
    if (count < spec.min) return {code: "few-disks", text: `${spec.name} requires at least ${spec.min} physical disks (selected: ${count})`};
    if (spec.max && count > spec.max) return {code: "many-disks", text: `${spec.name} supports exactly ${spec.max} physical disks (selected: ${count})`};
    if (spec.even && count % 2) return {code: "odd-disks", text: `${spec.name} requires an even number of physical disks (selected: ${count})`};
    return null;
}

/** Neçə üzvün itkisinə dözür (RAID 10 üçün cütlərə görə ayrıca yoxlanır). */
function tolerates(arr, lost) {
    const n = lost.length;
    if (!n) return true;
    switch (Number(arr.level)) {
        case 0: return false;
        case 1: return n < arr.disks.length;
        case 5: return n <= 1;
        case 6: return n <= 2;
        case 10:
            for (let i = 0; i < arr.disks.length; i += 2) if (lost.includes(arr.disks[i]) && lost.includes(arr.disks[i + 1])) return false;
            return true;
        default: return false;
    }
}

const bayOf = (dev, slot) => dev.hw.bays.find(b => b.slot === slot) || null;
export const usedSlots = dev => new Set([...dev.hw.raid.arrays.flatMap(a => a.disks), ...dev.hw.raid.spares]);
/** Massivə və ya ehtiyata daxil olmayan sağlam disklərin yuvaları. */
export function freeSlots(dev) {
    const used = usedSlots(dev);
    return dev.hw.bays.filter(b => b.disk && b.disk.ok && !used.has(b.slot)).map(b => b.slot);
}

export function create(lab, dev, {level, disks, name} = {}) {
    const raid = dev.hw.raid;
    const slots = [...new Set((disks || []).map(Number))];
    const err = validate(level, slots.length);
    if (err) return {ok: false, error: err.code, text: err.text};
    const used = usedSlots(dev);
    const sizes = [];
    for (const slot of slots) {
        const bay = bayOf(dev, slot);
        if (!bay || !bay.disk) return {ok: false, error: "no-disk", text: `Bay ${slot}: no physical disk present`};
        if (!bay.disk.ok) return {ok: false, error: "bad-disk", text: `Bay ${slot}: physical disk is in FAILED state`};
        if (used.has(slot)) return {ok: false, error: "disk-used", text: `Bay ${slot}: physical disk already belongs to a virtual disk or is a hot spare`};
        sizes.push(bay.disk.sizeGB);
    }
    let n = 0;
    while (raid.arrays.some(a => a.id === `vd${n}`)) n++;
    const arr = {
        id: `vd${n}`, name: name || `VD${n}`, level: Number(level), disks: slots, sizeGB: capacity(level, sizes), state: "optimal", progress: 100,
        members: Object.fromEntries(slots.map(slot => [slot, bayOf(dev, slot).disk.id])), lost: [], unit: Math.min(...sizes),
    };
    raid.arrays.push(arr);
    sel(lab, dev, `RAID: virtual disk ${arr.name} created (${LEVELS[arr.level].name}, ${slots.length} disks, ${arr.sizeGB} GB)`);
    return {ok: true, array: arr};
}

/** Massivi silir — üstündəki məlumat (OS daxil) itir. */
export function remove(lab, dev, arrayId) {
    const raid = dev.hw.raid;
    const i = raid.arrays.findIndex(a => a.id === arrayId);
    if (i < 0) return {ok: false, error: "no-array", text: `Virtual disk ${arrayId} not found`};
    const [arr] = raid.arrays.splice(i, 1);
    sel(lab, dev, `RAID: virtual disk ${arr.name} deleted`, "warn");
    return {ok: true, array: arr, dataLost: true};
}

export function setSpare(lab, dev, slot, on = true) {
    const raid = dev.hw.raid;
    slot = Number(slot);
    if (!on) {
        raid.spares = raid.spares.filter(s => s !== slot);
        return {ok: true};
    }
    const bay = bayOf(dev, slot);
    if (!bay || !bay.disk || !bay.disk.ok) return {ok: false, error: "no-disk", text: `Bay ${slot}: no healthy physical disk`};
    if (usedSlots(dev).has(slot)) return {ok: false, error: "disk-used", text: `Bay ${slot}: disk is already in use`};
    raid.spares.push(slot);
    sel(lab, dev, `RAID: bay ${slot} assigned as global hot spare`);
    return {ok: true};
}

/** Diski «xarab» edir (nasazlıq). Massiv vəziyyəti reconcile-da yenilənir. */
export function failDisk(lab, dev, slot) {
    const bay = bayOf(dev, Number(slot));
    if (!bay || !bay.disk) return {ok: false, error: "no-disk"};
    bay.disk.ok = false;
    sel(lab, dev, `Drive Bay ${slot}: drive fault detected (predictive failure → FAILED)`, "crit");
    return {ok: true};
}

function slotHealthy(dev, arr, slot) {
    const bay = bayOf(dev, slot);
    return !!(bay && bay.disk && bay.disk.ok && arr.members[slot] === bay.disk.id);
}

/**
 * Massivlərin vəziyyətini fiziki disklərlə uzlaşdırır (disk çıxarılıb / xarab olub / yenisi taxılıb).
 * Qaytarır: {changed, failed:[arrayId]} — failed: BU çağırışda məlumatı itən massivlər.
 */
export function reconcile(lab, dev) {
    const raid = dev.hw.raid;
    let changed = false;
    const failed = [];
    raid.spares = raid.spares.filter(slot => { const b = bayOf(dev, slot); return b && b.disk && b.disk.ok; });
    for (const arr of raid.arrays) {
        if (arr.state === "failed") continue;
        arr.members = arr.members || {};
        arr.lost = arr.lost || [];
        for (const slot of arr.disks) {
            if (arr.lost.includes(slot) || arr.rebuild === slot) continue;
            if (!slotHealthy(dev, arr, slot)) { arr.lost.push(slot); changed = true; }
        }
        // rebuild gedən disk də itə bilər
        if (arr.rebuild !== undefined && arr.rebuild !== null) {
            const b = bayOf(dev, arr.rebuild);
            if (!b || !b.disk || !b.disk.ok) { arr.rebuild = null; arr.progress = 0; changed = true; }
        }
        if (!tolerates(arr, arr.lost)) {
            arr.state = "failed"; arr.progress = 0; arr.rebuild = null;
            failed.push(arr.id); changed = true;
            sel(lab, dev, `RAID: virtual disk ${arr.name} FAILED — data lost (${arr.lost.length} member disk(s) missing)`, "crit");
            lab.log(`${dev.name}: ${arr.name} (${LEVELS[arr.level].name}) massivi sıradan çıxdı — məlumat itdi`, {level: "err", dev: dev.id});
            continue;
        }
        if (!arr.lost.length) {
            if (arr.state !== "optimal") { arr.state = "optimal"; arr.progress = 100; arr.rebuild = null; changed = true; }
            continue;
        }
        if (arr.rebuild !== undefined && arr.rebuild !== null) continue;      // rebuild gedir
        // bərpa mənbəyi: (1) itmiş yuvaya taxılmış yeni sağlam disk, (2) isti ehtiyat
        const slot = arr.lost[0];
        const bay = bayOf(dev, slot);
        let target = null;
        if (bay && bay.disk && bay.disk.ok && bay.disk.sizeGB >= (arr.unit || 0)) target = slot;
        else {
            const spare = raid.spares.find(s => (bayOf(dev, s)?.disk?.sizeGB || 0) >= (arr.unit || 0));
            if (spare !== undefined) {
                raid.spares = raid.spares.filter(s => s !== spare);
                arr.disks[arr.disks.indexOf(slot)] = spare;
                delete arr.members[slot];
                arr.lost[0] = spare;
                target = spare;
                sel(lab, dev, `RAID: hot spare in bay ${spare} taken over for failed bay ${slot}`, "warn");
            }
        }
        if (target !== null) {
            arr.members[target] = bayOf(dev, target).disk.id;
            arr.rebuild = target; arr.state = "rebuilding"; arr.progress = 0; changed = true;
            sel(lab, dev, `RAID: rebuild started on ${arr.name} (bay ${target})`, "warn");
            lab.log(`${dev.name}: ${arr.name} bərpa olunur (rebuild) — yuva ${target}`, {level: "warn", dev: dev.id});
        } else if (arr.state !== "degraded") {
            arr.state = "degraded"; arr.progress = 0; changed = true;
            sel(lab, dev, `RAID: virtual disk ${arr.name} is DEGRADED (bay ${arr.lost.join(", ")})`, "crit");
            lab.log(`${dev.name}: ${arr.name} massivi degraded vəziyyətdədir — xarab diski dəyişin`, {level: "warn", dev: dev.id});
        }
    }
    return {changed, failed};
}

/** Rebuild müddəti (sim saniyə): dərs üçün sürətləndirilib, amma ölçü ilə artır. */
export const rebuildSeconds = arr => Math.max(20, Math.min(90, 20 + (arr.unit || 0) / 40));

/** Rebuild irəliləyişi. → dəyişdimi */
export function advance(lab, dev, dt) {
    let changed = false;
    for (const arr of dev.hw.raid.arrays) {
        if (arr.state !== "rebuilding" || arr.rebuild === null || arr.rebuild === undefined) continue;
        arr.progress = Math.min(100, arr.progress + (dt / rebuildSeconds(arr)) * 100);
        changed = true;
        if (arr.progress >= 100) {
            arr.lost = arr.lost.filter(s => s !== arr.rebuild);
            sel(lab, dev, `RAID: rebuild completed on ${arr.name} (bay ${arr.rebuild})`);
            arr.rebuild = null;
            arr.state = arr.lost.length ? "degraded" : "optimal";
            arr.progress = arr.lost.length ? 0 : 100;
            if (!arr.lost.length) lab.log(`${dev.name}: ${arr.name} bərpa olundu — vəziyyət optimal`, {level: "info", dev: dev.id});
        }
    }
    return changed;
}

/** Xarab diski yenisi ilə əvəz edir (eyni yuva) — rebuild avtomatik başlayır. */
export function replaceDisk(lab, dev, slot, {sizeGB, type} = {}) {
    const bay = bayOf(dev, Number(slot));
    if (!bay) return {ok: false, error: "no-bay"};
    const old = bay.disk;
    bay.disk = makeDisk(lab.world, sizeGB || old?.sizeGB || 960, type || old?.type || "ssd");
    sel(lab, dev, `Drive Bay ${slot}: drive replaced (${bay.disk.sizeGB} GB)`);
    return {ok: true, disk: bay.disk};
}

/** Fiziki diskin kontrollerdəki rolu: mətn-UI və BMC üçün. */
export function diskRole(dev, slot) {
    const bay = bayOf(dev, slot);
    if (!bay || !bay.disk) return {state: "empty", label: "— empty —"};
    if (!bay.disk.ok) return {state: "failed", label: "FAILED"};
    if (dev.hw.raid.spares.includes(slot)) return {state: "spare", label: "Hot Spare"};
    const arr = dev.hw.raid.arrays.find(a => a.disks.includes(slot));
    if (!arr) return {state: "free", label: "Unconfigured Good"};
    if (arr.rebuild === slot) return {state: "rebuild", label: `Rebuilding ${Math.floor(arr.progress)}% (${arr.name})`, array: arr.id};
    if (arr.state === "failed") return {state: "failed-vd", label: `Offline (${arr.name} failed)`, array: arr.id};
    return {state: "online", label: `Online (${arr.name})`, array: arr.id};
}
