// İT laboratoriyası — fiziki qat: elektrik qidası (PSU ↔ PDU/UPS ↔ şəhər xətti A/B). DOM yoxdur.
//
// Model:
//   • Otağa iki müstəqil xətt gəlir: world.room.feeds.A / .B ({ok}). Qəza: fault {type:"mains-fail", feed}.
//   • PDU / UPS girişi (media "power"): kabel taxılıbsa — o biri ucdakı PDU/UPS çıxışından (power-out);
//     kabel yoxdursa və cfg.feed = "A"|"B" — birbaşa divardakı xəttdən qidalanır.
//   • Cihazın PSU-su (media "power") «power-c13» kabeli ilə PDU/UPS çıxışına taxılır. Cihaz qidalıdır
//     (power.fed) — ən azı bir sağlam PSU-nun canlı yolu varsa. İki PSU yalnız yolları heç bir ortaq
//     elementdə (PDU, UPS, xətt) kəsişmirsə ehtiyatlıdır (redundant).
//   • Yük: işləyən cihazın gücü canlı PSU-lar arasında bərabər bölünür; PDU/UPS limiti aşılırsa avtomat
//     açılır (power.tripped) və ona qoşulan hər şey sönür — bir PSU sıradan çıxanda bütün yükün o biri
//     PDU-ya keçib onu da söndürməsi (kaskad) real nasazlıqdır.
//   • UPS: şəhər xətti kəsiləndə batareyadan (power.batt.pct) işləyir, vaxt keçdikcə boşalır.
//   • Sərt rejim (world.room.strictPower): söndürülübsə, HEÇ bir güc kabeli taxılmamış cihaz «bina
//     şəbəkəsindən» qidalı sayılır (şəbəkə dərslərində enerji ilə məşğul olmamaq üçün). Yandırılıbsa
//     rəf avadanlığı mütləq PDU/UPS-ə taxılmalıdır. Ofis cihazları (PK, printer…) həmişə divar rozetkasındadır.
//   • PoE: güc girişi olmayan, portunda `poe` olan cihaz (IP telefon, AP) sərt rejimdə yalnız PoE verən
//     işlək kommutator portuna taxılıbsa qidalanır.

const PROVIDERS = new Set(["pdu", "ups"]);
const DEFAULT_CAP = {pdu: 3680, ups: 2700};      // 16 A × 230 V; 3 kVA × 0,9
const DEFAULT_BATT_WH = 520;
const ALWAYS_FED = new Set(["isp", "pstn", "patchpanel", "wallport", "laptop", "vm"]);   // vm: aşağıda hostuna görə düzəldilir
const OFFICE_KINDS = new Set(["pc", "laptop", "printer", "phone", "ap"]);
const STANDBY_W = {server: 9, nas: 4};

export function roomOf(world) {
    if (!world.room || typeof world.room !== "object") world.room = {};
    const room = world.room;
    if (!room.feeds) room.feeds = {A: {ok: true}, B: {ok: true}};
    for (const f of ["A", "B"]) if (!room.feeds[f]) room.feeds[f] = {ok: true};
    if (typeof room.strictPower !== "boolean") room.strictPower = false;
    if (typeof room.ambientC !== "number") room.ambientC = 22;
    if (!Array.isArray(room.faults)) room.faults = [];
    return room;
}

export function isProvider(dev) { return !!dev && PROVIDERS.has(dev.kind); }
export function inletsOf(dev) { return dev.ports.filter(p => p.media === "power"); }
export function outletsOf(dev) { return dev.ports.filter(p => p.media === "power-out"); }

export function feedOk(world, feed) {
    const room = roomOf(world);
    if (!room.feeds[feed] || room.feeds[feed].ok === false) return false;
    if (room.faults.some(f => f.type === "mains-fail" && f.feed === feed)) return false;
    for (const dev of Object.values(world.devices)) {
        if (dev.faults?.some(f => f.type === "mains-fail" && f.feed === feed)) return false;
    }
    return true;
}

export function capacityOf(lab, dev) {
    const m = lab.model(dev) || {};
    return m.maxWatts ?? m.capacityW ?? m.power?.maxWatts ?? m.capacity?.watts ?? DEFAULT_CAP[dev.kind] ?? 0;
}
export function batteryWh(lab, dev) {
    const m = lab.model(dev) || {};
    return m.batteryWh ?? m.battery?.wh ?? DEFAULT_BATT_WH;
}

export function psuOk(dev, psuId) {
    const st = dev.power.psus?.[psuId];
    if (st && (st.ok === false || st.present === false)) return false;
    return !dev.faults?.some(f => f.type === "psu-fail" && (!f.psu || f.psu === psuId));
}

/** İşləyən cihazın hazırkı güc sərfi (Vt). İşləmirsə gözləmə rejimi (server BMC-si) və ya 0. */
export function drawOf(lab, dev, running = dev.power.on && dev.power.fed !== false) {
    if (isProvider(dev)) return lab.model(dev)?.watts?.idle ?? 0;
    const w = lab.model(dev)?.watts || {idle: 0, max: 0};
    if (!running) return dev.power.fed === false ? 0 : STANDBY_W[dev.kind] || 0;
    const util = typeof dev.power.util === "number" ? dev.power.util : dev.os?.state === "running" ? 0.45 : 0.3;
    const max = Math.max(w.idle || 0, (w.max || w.idle || 0) - (lab.model(dev)?.poeBudgetW || 0));   // PoE payı ayrıca əlavə olunur
    return Math.round((w.idle || 0) + (max - (w.idle || 0)) * Math.min(1, Math.max(0, util)));
}

function peerEnd(world, dev, port) {
    const link = port.link ? world.links[port.link] : null;
    if (!link) return null;
    const other = link.a.dev === dev.id && link.a.port === port.id ? link.b : link.a;
    const pd = world.devices[other.dev];
    const pp = pd?.ports.find(p => p.id === other.port);
    return pd && pp ? {dev: pd, port: pp, link} : null;
}

/** PoE üçün: patch panel / divar rozetkası kimi passiv keçidlərdən keçərək o biri ucdakı aktiv portu tapır. */
function peerThroughPanels(world, dev, port) {
    let cur = peerEnd(world, dev, port), ok = !!cur && cur.link.ok !== false;
    const first = cur?.link;
    for (let i = 0; cur && i < 6 && (cur.dev.kind === "patchpanel" || cur.dev.kind === "wallport"); i++) {
        const id = cur.port.id, twinId = /^R\d+$/.test(id) ? id.slice(1) : `R${id}`;
        const twin = cur.dev.ports.find(p => p.id === twinId);
        cur = twin ? peerEnd(world, cur.dev, twin) : null;
        ok = ok && !!cur && cur.link.ok !== false;
    }
    return cur ? {...cur, link: {...first, ok}} : null;
}

function powerCableOk(lab, link) {
    if (!link || link.ok === false) return false;
    const c = lab.cables[link.cable];
    return c ? c.kind === "power" : link.cable === "power-c13";
}

/** Bütün qida qrafını hesablayır (saf: dünyanı dəyişmir). tripped — əlavə açılmış sayılacaq PDU/UPS id-ləri. */
export function solve(lab, tripped = new Set()) {
    const world = lab.world, room = roomOf(world);
    const devs = Object.values(world.devices);
    const memo = new Map();              // providerId → {live, pdu, ups, feed, chain:[ids], mains}
    const visiting = new Set();

    // Girişin mənbəyi: {live, chain:[element id-ləri], pdu, ups, feed, mains /*şəhər xətti varmı*/}
    function inletSource(dev, port) {
        const peer = peerEnd(world, dev, port);
        if (peer) {
            if (peer.port.media !== "power-out" || !isProvider(peer.dev)) return {live: false, chain: [], cabled: true};
            const up = provider(peer.dev);
            const live = up.live && powerCableOk(lab, peer.link);
            return {live, mains: live && up.mains, chain: [peer.dev.id, ...up.chain], cabled: true,
                pdu: peer.dev.kind === "pdu" ? peer.dev.id : up.pdu, ups: peer.dev.kind === "ups" ? peer.dev.id : up.ups, feed: up.feed};
        }
        const feed = isProvider(dev) ? dev.cfg?.feed : null;
        if (feed === "A" || feed === "B") {
            const live = feedOk(world, feed);
            return {live, mains: live, chain: [`feed:${feed}`], feed, pdu: null, ups: null, cabled: false};
        }
        return {live: false, chain: [], cabled: false};
    }

    function provider(dev) {
        if (memo.has(dev.id)) return memo.get(dev.id);
        if (visiting.has(dev.id)) return {live: false, chain: [], mains: false};       // dövrə: UPS öz çıxışına taxılıb
        visiting.add(dev.id);
        const inlet = inletsOf(dev)[0];
        const src = inlet ? inletSource(dev, inlet) : {live: false, chain: []};
        const off = dev.power.tripped || tripped.has(dev.id);
        let res;
        if (dev.kind === "ups") {
            const broken = dev.faults?.some(f => f.type === "ups-fail");
            const batt = (dev.power.batt?.pct ?? 100) > 0 && !dev.faults?.some(f => f.type === "battery-fail");
            const inLive = src.live && !broken;
            const live = dev.power.on && !off && !broken && (inLive || batt);
            res = {...src, live, mains: live && inLive, inlet: !!src.live, onBattery: live && !inLive, chain: src.chain};
        } else {
            res = {...src, live: !!src.live && !off, mains: !!src.live && !off && src.mains, inlet: !!src.live};
        }
        visiting.delete(dev.id);
        memo.set(dev.id, res);
        return res;
    }

    const out = {fed: {}, paths: {}, loads: {}, prov: {}, implicit: {}, poe: {}, room};
    for (const dev of devs) if (isProvider(dev)) out.prov[dev.id] = provider(dev);

    // 1) PSU-lu istehlakçılar
    for (const dev of devs) {
        if (isProvider(dev)) { out.fed[dev.id] = !!out.prov[dev.id].inlet; continue; }
        if (ALWAYS_FED.has(dev.kind) || lab.model(dev)?.caps?.includes("always-on")) { out.fed[dev.id] = true; out.paths[dev.id] = []; continue; }
        const inlets = inletsOf(dev);
        if (!inlets.length) continue;
        const paths = inlets.map(p => {
            const src = inletSource(dev, p);
            const ok = psuOk(dev, p.id);
            return {psu: p.id, pdu: src.pdu || null, ups: src.ups || null, feed: src.feed || null, chain: src.chain,
                cabled: !!src.cabled, psuOk: ok, live: !!src.live && ok};
        });
        const anyCabled = paths.some(p => p.cabled);
        const model = lab.model(dev);
        const desk = model ? !model.rack : OFFICE_KINDS.has(dev.kind);     // masaüstü cihaz divar rozetkasındadır
        const implicit = !anyCabled && (dev.kind === "laptop" || (desk && !dev.place?.rack) || !room.strictPower);
        if (implicit) {
            const feed = dev.kind === "laptop" ? null : "A";                   // ofis rozetkaları A xəttindədir
            const live = feed ? feedOk(world, feed) : true;
            const first = paths.find(p => p.psuOk);
            if (first) { first.live = live; first.feed = feed; first.implicit = true; first.chain = feed ? [`feed:${feed}`] : []; }
            out.implicit[dev.id] = true;
        }
        out.paths[dev.id] = paths;
        out.fed[dev.id] = paths.some(p => p.live);
    }
    // 2) Güc girişi olmayanlar: PoE və ya həmişə qidalı (provayder buludu, patch panel…)
    const poeUsed = {}, cands = [];
    for (const dev of devs) {
        if (dev.id in out.fed) continue;
        const pd = dev.ports.find(p => p.poe && (p.media === "rj45"));
        if (!pd || !room.strictPower) { out.fed[dev.id] = true; out.paths[dev.id] = []; continue; }
        const peer = peerThroughPanels(world, dev, pd);
        cands.push({dev, pd, peer, order: peer ? peer.dev.ports.indexOf(peer.port) : 0});
    }
    cands.sort((a, b) => a.order - b.order);                        // PoE büdcəsi aşağı nömrəli portdan paylanır
    for (const {dev, pd, peer} of cands) {
        const src = peer?.dev;
        let ok = !!peer && peer.link.ok !== false && !!peer.port.poe && src.power.on && out.fed[src.id] === true
            && (lab.cables[peer.link.cable]?.ends || ["rj45"]).includes("rj45");
        if (ok) {                                                   // büdcə aşılırsa sonrakı cihaz qidalanmır
            const need = lab.model(dev)?.watts?.max || 7, budget = lab.model(src)?.poeBudgetW;
            if (budget && (poeUsed[src.id] || 0) + need > budget) ok = false;
            else poeUsed[src.id] = (poeUsed[src.id] || 0) + need;
        }
        out.fed[dev.id] = ok;
        out.paths[dev.id] = [{psu: pd.id, poe: true, from: src?.id || null, live: ok, chain: ok ? [src.id] : [], pdu: null, ups: null, feed: null}];
        if (ok) out.poe[dev.id] = src.id;
    }
    for (const dev of devs) {                                      // virtual maşın hostu işləyirsə «qidalıdır»
        const host = dev.kind === "vm" && dev.place?.host ? world.devices[dev.place.host] : null;
        if (host) out.fed[dev.id] = !!out.fed[host.id] && host.power.on;
    }
    // 3) Yüklər: sərf PSU-nun yolundakı hər elementə yazılır; batareyada işləyən UPS-dən yuxarı keçmir
    const add = (id, w) => { out.loads[id] = (out.loads[id] || 0) + w; };
    const charge = (chain, w) => {
        for (const el of chain) {
            add(el, w);
            if (out.prov[el]?.onBattery) break;
        }
    };
    const poeExtra = {};
    for (const [pdId, srcId] of Object.entries(out.poe)) {
        const pd = world.devices[pdId];
        if (pd.power.on) poeExtra[srcId] = (poeExtra[srcId] || 0) + drawOf(lab, pd, true);
    }
    out.draw = {};
    for (const dev of devs) {
        if (isProvider(dev)) continue;
        const paths = out.paths[dev.id] || [];
        const running = dev.power.on && out.fed[dev.id];
        const watts = out.fed[dev.id] ? drawOf(lab, {...dev, power: {...dev.power, fed: true}}, running) + (running ? poeExtra[dev.id] || 0 : 0) : 0;
        out.draw[dev.id] = watts;
        if (paths.some(p => p.poe)) continue;                      // PoE cihazının sərfi kommutatorun üzərindədir
        const live = paths.filter(p => p.live && !p.implicit);
        for (const p of live) charge(p.chain, watts / live.length);
    }
    for (const dev of devs) {
        if (!isProvider(dev)) continue;
        const pr = out.prov[dev.id];
        const own = drawOf(lab, dev);
        out.draw[dev.id] = pr.inlet ? own : 0;
        if (pr.inlet && !pr.onBattery) charge(pr.chain, own);
    }
    for (const k of Object.keys(out.loads)) out.loads[k] = Math.round(out.loads[k]);
    return out;
}

/** Yolları ortaq elementə görə müqayisə edir: iki canlı PSU-nun yolları kəsişmirsə → ehtiyatlı. */
export function isRedundant(paths) {
    const live = (paths || []).filter(p => p.live && !p.implicit && !p.poe);
    for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
            const a = new Set(live[i].chain);
            if (live[i].chain.length && live[j].chain.length && !live[j].chain.some(el => a.has(el))) return true;
        }
    }
    return false;
}

/**
 * Qidanı yenidən hesablayır və dünyaya yazır (power.fed, power.tripped, UPS batt.onBattery).
 * Limit aşılırsa avtomat açılır və hesab təkrarlanır (kaskad). → {changed, state}
 */
export function recompute(lab) {
    const world = lab.world;
    const tripped = new Set(), tripW = {};
    let state = solve(lab, tripped);
    for (let i = 0; i < 12; i++) {
        let more = false;
        for (const dev of Object.values(world.devices)) {
            if (!isProvider(dev) || tripped.has(dev.id) || dev.power.tripped) continue;
            const cap = capacityOf(lab, dev);
            if (cap && state.prov[dev.id].live && (state.loads[dev.id] || 0) > cap) { tripped.add(dev.id); tripW[dev.id] = state.loads[dev.id]; more = true; }
        }
        if (!more) break;
        state = solve(lab, tripped);
    }
    let changed = false;
    for (const id of tripped) {
        const dev = world.devices[id];
        dev.power.tripped = true;
        dev.power.tripW = tripW[id];
        changed = true;
        lab.log(dev.kind === "ups"
            ? `${dev.name}: həddən artıq yük — UPS çıxışı söndürüldü.`
            : `${dev.name}: həddən artıq yük — avtomat açıldı, bu PDU-dakı bütün avadanlıq qidasız qaldı.`, {level: "err", dev: id});
    }
    for (const dev of Object.values(world.devices)) {
        const fed = !!state.fed[dev.id];
        if (dev.power.fed !== fed) {
            const was = dev.power.fed;
            dev.power.fed = fed;
            changed = true;
            if (was === true && !fed && dev.power.on && !isProvider(dev)) lab.log(`${dev.name}: qida kəsildi — cihaz söndü.`, {level: "err", dev: dev.id});
            else if (was === false && fed && dev.power.on && !isProvider(dev)) lab.log(`${dev.name}: qida bərpa olundu.`, {level: "info", dev: dev.id});
            else if (isProvider(dev) && was === true && !fed) lab.log(`${dev.name}: girişdə gərginlik yoxdur.`, {level: "warn", dev: dev.id});
        }
        if (dev.kind === "ups") {
            if (!dev.power.batt) { dev.power.batt = {pct: 100, onBattery: false}; }
            const onBatt = !!state.prov[dev.id].onBattery;
            if (dev.power.batt.onBattery !== onBatt) {
                dev.power.batt.onBattery = onBatt;
                changed = true;
                lab.log(onBatt ? `${dev.name}: şəhər xətti yoxdur — batareyadan işləyir.` : `${dev.name}: şəbəkə qidasına qayıtdı.`,
                    {level: onBatt ? "warn" : "info", dev: dev.id});
            }
        }
    }
    return {changed, state};
}

/** UPS batareyaları: boşalma / dolma. Batareya bitəndə və ya bərpa olunanda true qaytarır (yenidən hesab lazımdır). */
export function tickBatteries(lab, dt, state) {
    let flip = false;
    for (const dev of Object.values(lab.world.devices)) {
        if (dev.kind !== "ups") continue;
        const batt = dev.power.batt || (dev.power.batt = {pct: 100, onBattery: false});
        if (batt.onBattery) {
            const load = Math.max(20, state?.loads[dev.id] || 0);
            const before = batt.pct;
            batt.pct = Math.max(0, batt.pct - (load * dt) / (batteryWh(lab, dev) * 3600 * 0.9) * 100);
            if (before > 0 && batt.pct === 0) {
                flip = true;
                lab.log(`${dev.name}: batareya tükəndi — çıxış söndü.`, {level: "err", dev: dev.id});
            } else if (before > 20 && batt.pct <= 20) {
                lab.log(`${dev.name}: batareya zəifdir (20 %).`, {level: "warn", dev: dev.id});
            }
        } else if (dev.power.fed && batt.pct < 100) {
            const was = batt.pct;
            batt.pct = Math.min(100, batt.pct + dt * (100 / 900));          // tam dolma ≈ 15 sim. dəqiqə
            if (was === 0) flip = true;
        }
    }
    return flip;
}

/** UPS-in batareyada təxmini işləmə müddəti (dəqiqə) hazırkı yüklə. */
export function runtimeMin(lab, dev, loadW) {
    const pct = dev.power.batt?.pct ?? 100;
    return Math.round((batteryWh(lab, dev) * 0.9 * pct / 100) / Math.max(20, loadW || 0) * 60);
}
