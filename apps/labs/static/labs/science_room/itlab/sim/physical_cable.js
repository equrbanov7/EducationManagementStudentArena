// İT laboratoriyası — fiziki qat: kabellər, SFP modulları, patch panel izləmə. DOM yoxdur.
// Kabel istənilən porta taxıla bilər (world.connect rədd etmir) — burada yalnız NƏYİN səhv olduğu deyilir:
//   cableIssues(linkId) → ["damaged","loose","wrong-media","no-sfp","sfp-mismatch","sfp-unsupported",
//                          "speed-mismatch","sfp-fail","too-long"]   (boş siyahı = fiziki cəhətdən sağlamdır)
// Link obyektinə fiziki qatın əlavə etdiyi sahələr: link.fault = "cut" (kabel kəsilib), link.loose = {phase}
// (boş taxılmış birləşdirici — link vaxtaşırı düşür: link.ok dövri olaraq false olur).

const CAGE = new Set(["sfp", "sfp+"]);
const FIBER_OF = {"fiber-mm": "mm", "fiber-sm": "sm"};
const FALLBACK = {
    cat6: {kind: "data", ends: ["rj45"], maxLen: 100}, cat6x: {kind: "data", ends: ["rj45"], maxLen: 100},
    "fiber-mm": {kind: "data", ends: ["sfp", "sfp+"], maxLen: 300}, "fiber-sm": {kind: "data", ends: ["sfp", "sfp+"], maxLen: 10000},
    dac: {kind: "data", ends: ["sfp+"], maxLen: 5}, console: {kind: "console", ends: ["console", "usb"], maxLen: 3},
    "power-c13": {kind: "power", ends: ["power", "power-out"], maxLen: 3}, "phone-rj11": {kind: "voice", ends: ["fxo", "fxs"], maxLen: 100},
};
const FLAP_PERIOD = 8, FLAP_DOWN = 2;       // boş birləşdirici: hər 8 san-dən 2 san link yoxdur

export const ISSUE_TEXT = {
    "damaged": "Kabel zədələnib (qırılıb) — yenisi ilə əvəz edin.",
    "loose": "Birləşdirici tam oturmayıb — link vaxtaşırı düşür. Kabeli çıxarıb «çıqq» səsinə qədər yenidən taxın.",
    "wrong-media": "Kabel bu port növünə uyğun deyil.",
    "no-sfp": "SFP yuvası boşdur — əvvəlcə uyğun modul (transiver) taxın.",
    "sfp-mismatch": "Modul və lif növü uyğun gəlmir (çoxmodlu MM ↔ təkmodlu SM).",
    "sfp-unsupported": "Bu modul bu yuvanın sürətini dəstəkləmir (SFP+ modulu SFP yuvasında işləmir).",
    "speed-mismatch": "İki ucdakı modulların sürəti fərqlidir (1G ↔ 10G) — link qalxmır.",
    "sfp-fail": "SFP modulu sıradan çıxıb — dəyişdirin.",
    "too-long": "Kabel bu standart üçün həddən artıq uzundur.",
};

export const SFP_TEXT = {
    "no-device": "Cihaz tapılmadı.", "no-port": "Port tapılmadı.", "not-cage": "Bu port SFP yuvası deyil.",
    "occupied": "Yuvada artıq modul var — əvvəlcə onu çıxarın.", "unknown-sfp": "Naməlum modul.",
    "cabled": "Əvvəlcə kabeli çıxarın — birləşdirici modulun kilidini bağlı saxlayır.", "empty": "Yuva boşdur.",
};

export function cableSpec(lab, key) {
    return lab.cables[key] || FALLBACK[key] || null;
}
export function isCage(port) { return !!port && CAGE.has(port.media); }

function ends(lab, link) {
    const w = lab.world;
    const da = w.devices[link.a.dev], db = w.devices[link.b.dev];
    return [{dev: da, port: da?.ports.find(p => p.id === link.a.port)}, {dev: db, port: db?.ports.find(p => p.id === link.b.port)}];
}

function endIssues(lab, link, cable, end, out) {
    const {dev, port} = end;
    if (!dev || !port) return;
    const fits = cable.ends || [];
    if (!isCage(port)) {
        if (!fits.includes(port.media)) out.add("wrong-media");
        return;
    }
    const fiber = FIBER_OF[link.cable] || null;
    const sfp = port.sfp ? lab.sfps[port.sfp] : null;
    if (dev.faults?.some(f => f.type === "sfp-fail" && f.port === port.id)) out.add("sfp-fail");
    if (link.cable === "dac") {                                 // DAC-ın öz ucluğu yuvaya girir, modul lazım deyil
        if (port.sfp || !fits.includes(port.media)) out.add("wrong-media");
        return;
    }
    if (fiber) {
        if (!port.sfp) return void out.add("no-sfp");
        if (!sfp || !sfp.fiber) return void out.add("wrong-media");
        if (sfp.fiber !== fiber) out.add("sfp-mismatch");
        if (sfp.fits && !sfp.fits.includes(port.media)) out.add("sfp-unsupported");
        return;
    }
    if (fits.includes("rj45")) {                                // mis kabel yalnız mis (T) modula taxılır
        if (!port.sfp) return void out.add("no-sfp");
        if (!sfp || sfp.fiber) return void out.add("wrong-media");
        if (sfp.fits && !sfp.fits.includes(port.media)) out.add("sfp-unsupported");
        return;
    }
    out.add("wrong-media");
}

export function cableIssues(lab, linkId) {
    const link = lab.world.links[linkId];
    if (!link) return [];
    const out = new Set();
    if (link.fault === "cut") out.add("damaged");
    else if (link.loose) out.add("loose");
    else if (link.ok === false) out.add("damaged");
    const cable = cableSpec(lab, link.cable);
    if (!cable) return [...out, "wrong-media"];
    const [a, b] = ends(lab, link);
    endIssues(lab, link, cable, a, out);
    endIssues(lab, link, cable, b, out);
    if (cable.kind === "power" && a.port && b.port && a.port.media === b.port.media) out.add("wrong-media");   // giriş↔giriş
    const sa = a.port?.sfp ? lab.sfps[a.port.sfp] : null, sb = b.port?.sfp ? lab.sfps[b.port.sfp] : null;
    if (sa && sb && sa.speed && sb.speed && sa.speed !== sb.speed) out.add("speed-mismatch");
    if (cable.maxLen && link.len > cable.maxLen) out.add("too-long");
    return [...out];
}

/** Kabel fiziki cəhətdən işləkdirmi (heç bir problem yoxdur). */
export function cableOk(lab, linkId) {
    return cableIssues(lab, linkId).length === 0;
}

export function insertSfp(lab, devId, portId, sfpKey) {
    const dev = lab.world.devices[devId];
    const port = dev?.ports.find(p => p.id === portId);
    const fail = error => ({ok: false, error, detail: SFP_TEXT[error]});
    if (!dev) return fail("no-device");
    if (!port) return fail("no-port");
    if (!isCage(port)) return fail("not-cage");
    if (!lab.sfps[sfpKey]) return fail("unknown-sfp");
    if (port.sfp) return fail("occupied");
    if (port.link) return fail("cabled");
    port.sfp = sfpKey;
    dev.faults = (dev.faults || []).filter(f => !(f.type === "sfp-fail" && f.port === portId));   // yeni modul sağlamdır
    lab.changed("sfp", {dev: devId, port: portId});
    return {ok: true};
}

export function removeSfp(lab, devId, portId) {
    const dev = lab.world.devices[devId];
    const port = dev?.ports.find(p => p.id === portId);
    const fail = error => ({ok: false, error, detail: SFP_TEXT[error]});
    if (!dev) return fail("no-device");
    if (!port) return fail("no-port");
    if (!isCage(port)) return fail("not-cage");
    if (!port.sfp) return fail("empty");
    if (port.link) return fail("cabled");
    const was = port.sfp;
    port.sfp = null;
    dev.faults = (dev.faults || []).filter(f => !(f.type === "sfp-fail" && f.port === portId));
    lab.changed("sfp", {dev: devId, port: portId});
    return {ok: true, sfp: was};
}

export function setLabel(lab, linkId, text) {
    const link = lab.world.links[linkId];
    if (!link) return false;
    link.label = String(text || "").trim().slice(0, 28);
    lab.changed("label", {link: linkId});
    return true;
}

export function setLength(lab, linkId, len) {
    const link = lab.world.links[linkId];
    const n = Number(len);
    if (!link || !Number.isFinite(n) || n <= 0) return false;
    link.len = Math.round(n * 10) / 10;
    lab.changed("cable-len", {link: linkId});
    return true;
}

/** Kabeli çıxarıb yenidən möhkəm taxmaq: boş birləşdirici nasazlığını aradan qaldırır (kəsiyi yox). */
export function reseat(lab, linkId) {
    const link = lab.world.links[linkId];
    if (!link) return false;
    delete link.loose;
    link.ok = link.fault !== "cut";
    lab.changed("reseat", {link: linkId});
    return true;
}

/** Zədəli kabeli eyni növ yenisi ilə əvəz edir. */
export function replaceCable(lab, linkId, cableKey) {
    const link = lab.world.links[linkId];
    if (!link) return false;
    delete link.fault;
    delete link.loose;
    link.ok = true;
    if (cableKey) link.cable = cableKey;
    for (const dev of Object.values(lab.world.devices)) {
        if (dev.faults?.length) dev.faults = dev.faults.filter(f => !(f.type === "cable-cut" && f.link === linkId));
    }
    lab.changed("cable-replace", {link: linkId});
    return true;
}

/** dev.faults içində yazılmış {type:"cable-cut", link} qeydlərini linklərə köçürür (ssenari birbaşa yaza bilər). */
export function syncLinkFaults(lab) {
    for (const dev of Object.values(lab.world.devices)) {
        for (const f of dev.faults || []) {
            const link = f.link ? lab.world.links[f.link] : null;
            if (!link) continue;
            if (f.type === "cable-cut" && link.fault !== "cut") { link.fault = "cut"; link.ok = false; }
            if ((f.type === "loose" || f.type === "loose-connector") && !link.loose && link.fault !== "cut") link.loose = {phase: 0};
        }
    }
    for (const link of Object.values(lab.world.links)) if (link.fault === "cut") link.ok = false;
}

/** Boş birləşdiricilərin «titrəməsi»: link.ok dövri dəyişir. Dəyişən link id-lərini qaytarır. */
export function tickLoose(lab) {
    const flipped = [];
    for (const link of Object.values(lab.world.links)) {
        if (!link.loose || link.fault === "cut") continue;
        const t = (lab.world.clock + (link.loose.phase || 0)) % FLAP_PERIOD;
        const ok = t >= FLAP_DOWN;
        if (link.ok !== ok) { link.ok = ok; flipped.push(link.id); }
    }
    return flipped;
}

/** Patch panel keçidi: "7" ↔ "R7". Uyğun cüt portu qaytarır (yoxdursa null). */
export function panelTwin(dev, portId) {
    if (dev?.kind !== "patchpanel" && dev?.kind !== "wallport") return null;
    const twin = /^R\d+$/.test(portId) ? portId.slice(1) : `R${portId}`;
    return dev.ports.find(p => p.id === twin) || null;
}

/**
 * Portdan başlayaraq kabel kanalını patch panellərin içindən keçməklə son aktiv porta qədər izləyir.
 * → {end:{dev,port}|null, links:[linkId], via:[{dev,port}], len, issues:[code]}
 */
export function trace(lab, devId, portId) {
    const w = lab.world;
    const res = {end: null, links: [], via: [], len: 0, issues: []};
    let dev = w.devices[devId], port = dev?.ports.find(p => p.id === portId);
    const seen = new Set();
    while (dev && port && port.link && !seen.has(port.link)) {
        const link = w.links[port.link];
        if (!link) break;
        seen.add(link.id);
        res.links.push(link.id);
        res.len += link.len || 0;
        for (const code of cableIssues(lab, link.id)) if (!res.issues.includes(code)) res.issues.push(code);
        const other = link.a.dev === dev.id && link.a.port === port.id ? link.b : link.a;
        const od = w.devices[other.dev], op = od?.ports.find(p => p.id === other.port);
        if (!od || !op) break;
        const twin = panelTwin(od, op.id);
        if (!twin) { res.end = {dev: od.id, port: op.id}; break; }
        res.via.push({dev: od.id, port: op.id});
        dev = od; port = twin;
        if (!port.link) { res.end = null; break; }
    }
    if (res.links.length > 1 && res.len > 100 && !res.issues.includes("too-long")) res.issues.push("too-long");   // mis kanal ≤ 100 m
    return res;
}
