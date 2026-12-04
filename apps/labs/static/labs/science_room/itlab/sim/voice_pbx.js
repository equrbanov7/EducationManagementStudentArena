// İT laboratoriyası — IP‑ATS konfiqurasiyası: daxili nömrələr, zəng qrupları, şəhər xətləri (FXO trunk), yığım planı.
// Hamısı müqavilə açarı `dev.cfg.pbx`-də saxlanır; iş vaxtı vəziyyəti (qeydiyyatlar, zənglər, CDR) — `dev.voice`.
import {peerOf, deviceUp} from "./world.js";

export const SERVICE_CODES = {
    "*43": {key: "echo", title: "Exo testi", detail: "Dediyiniz səs özünüzə qayıdır — səs yolunu yoxlamaq üçün."},
    "*60": {key: "clock", title: "Danışan saat", detail: "ATS cari vaxtı deyir."},
    "*97": {key: "voicemail", title: "Səsli poçt", detail: "Səsli poçt qutunuz."},
};

/** Şəhər şəbəkəsindəki (PSTN) uydurma nömrələr. `pstn.cfg.numbers` verilibsə o istifadə olunur. */
export const PSTN_NUMBERS = {
    "0125550101": {name: "Provayder dəstəyi", answer: 3},
    "0125550123": {name: "Bank məlumat xətti", answer: 4},
    "0125550170": {name: "Təchizatçı ofisi", answer: 5},
    "0505550199": {name: "Mobil abunəçi", busy: true},
    "0555550144": {name: "Mobil abunəçi", answer: null},
    "112": {name: "Təcili yardım (sınaq)", answer: 2},
};

const DIALPLAN_DEFAULTS = {operator: "", outPrefix: "9", ringSec: 20, voicemail: false, inbound: "", ivr: null, moh: "Klassik"};

export function pbxCfg(dev) {
    const cfg = dev.cfg.pbx && typeof dev.cfg.pbx === "object" ? dev.cfg.pbx : (dev.cfg.pbx = {});
    for (const key of ["extensions", "groups", "trunks"]) if (!Array.isArray(cfg[key])) cfg[key] = [];
    cfg.dialplan = {...DIALPLAN_DEFAULTS, ...(cfg.dialplan || {})};
    return cfg;
}

export function pbxRuntime(dev) {
    const rt = dev.voice && typeof dev.voice === "object" ? dev.voice : (dev.voice = {});
    rt.regs ??= {}; rt.calls ??= {}; rt.cdr ??= []; rt.vm ??= {}; rt.seq ??= 1;
    return rt;
}

export const pbxList = lab => Object.values(lab.world.devices).filter(d => d.kind === "pbx");
export const digits = text => String(text ?? "").replace(/[^\d*#]/g, "");

function numberTaken(cfg, num, skip) {
    if (cfg.extensions.some(e => e !== skip && e.num === num)) return "daxili nömrə";
    if (cfg.groups.some(g => g !== skip && g.num === num)) return "zəng qrupu";
    if (cfg.dialplan.ivr && cfg.dialplan.ivr !== skip && cfg.dialplan.ivr.num === num) return "səsli menyu";
    return "";
}

function checkNumber(cfg, num, skip) {
    if (!/^\d{2,6}$/.test(num)) return "Nömrə 2–6 rəqəmdən ibarət olmalıdır.";
    if (num.startsWith("0")) return "Nömrə 0 ilə başlaya bilməz (0 — operator üçündür).";
    const prefix = cfg.dialplan.outPrefix;
    if (prefix && num.startsWith(prefix)) return `Nömrə ${prefix} ilə başlaya bilməz — bu, şəhər xəttinə çıxış prefiksidir.`;
    const taken = numberTaken(cfg, num, skip);
    return taken ? `Bu nömrə artıq istifadə olunur (${taken}).` : "";
}

export function validateExtension(cfg, input, current = null) {
    const num = String(input.num ?? "").trim(), name = String(input.name ?? "").trim(), secret = String(input.secret ?? "");
    const err = checkNumber(cfg, num, current);
    if (err) return {ok: false, field: "num", error: err};
    if (!name) return {ok: false, field: "name", error: "Ad boş ola bilməz (məs. «Qəbul otağı»)."};
    if (name.length > 40) return {ok: false, field: "name", error: "Ad çox uzundur."};
    if (secret.length < 4) return {ok: false, field: "secret", error: "SIP parolu ən azı 4 simvol olmalıdır."};
    return {ok: true, value: {num, name, secret}};
}

export function validateGroup(cfg, input, current = null) {
    const num = String(input.num ?? "").trim(), name = String(input.name ?? "").trim() || `Qrup ${num}`;
    const err = checkNumber(cfg, num, current);
    if (err) return {ok: false, field: "num", error: err};
    const members = [...new Set([].concat(input.members || []).map(String))];
    if (!members.length) return {ok: false, field: "members", error: "Qrupa ən azı bir daxili nömrə əlavə edin."};
    const missing = members.find(m => !cfg.extensions.some(e => e.num === m));
    if (missing) return {ok: false, field: "members", error: `${missing} nömrəli daxili abunəçi yoxdur.`};
    return {ok: true, value: {num, name, members, strategy: input.strategy === "hunt" ? "hunt" : "ringall"}};
}

export function validateTrunk(dev, cfg, input, current = null) {
    const name = String(input.name ?? "").trim() || "Şəhər xətti";
    const port = String(input.port ?? "").trim();
    const prefix = String(input.prefix ?? cfg.dialplan.outPrefix ?? "9").trim();
    if (!dev.ports.some(p => p.id === port && p.media === "fxo")) return {ok: false, field: "port", error: "FXO portu seçin (şəhər xətti bu porta taxılır)."};
    if (cfg.trunks.some(t => t !== current && t.port === port)) return {ok: false, field: "port", error: "Bu FXO portu artıq başqa xəttə verilib."};
    if (!/^\d{1,2}$/.test(prefix)) return {ok: false, field: "prefix", error: "Prefiks 1–2 rəqəm olmalıdır (adətən 9)."};
    return {ok: true, value: {name, port, prefix}};
}

export function validateDialplan(cfg, input) {
    const dp = {...cfg.dialplan, ...input};
    const known = num => !num || cfg.extensions.some(e => e.num === num) || cfg.groups.some(g => g.num === num) || dp.ivr?.num === num;
    if (!known(dp.operator)) return {ok: false, field: "operator", error: "Operator üçün mövcud daxili nömrə və ya qrup seçin."};
    if (!known(dp.inbound)) return {ok: false, field: "inbound", error: "Gələn zənglər üçün mövcud nömrə, qrup və ya menyu seçin."};
    if (!/^\d{1,2}$/.test(String(dp.outPrefix))) return {ok: false, field: "outPrefix", error: "Çıxış prefiksi 1–2 rəqəm olmalıdır."};
    const ring = Number(dp.ringSec);
    if (!Number.isFinite(ring) || ring < 5 || ring > 120) return {ok: false, field: "ringSec", error: "Zəng müddəti 5–120 saniyə aralığında olmalıdır."};
    if (dp.ivr) {
        const ivr = {num: String(dp.ivr.num ?? "").trim(), greeting: String(dp.ivr.greeting ?? "").trim() || "Xoş gəlmisiniz.", options: {...(dp.ivr.options || {})}};
        const err = checkNumber({...cfg, dialplan: {...dp, ivr: null}}, ivr.num, null);
        if (err) return {ok: false, field: "ivr", error: "Səsli menyu: " + err};
        for (const [key, dest] of Object.entries(ivr.options)) {
            if (!/^[0-9]$/.test(key)) return {ok: false, field: "ivr", error: "Menyu düyməsi 0–9 olmalıdır."};
            if (!dest) { delete ivr.options[key]; continue; }
            if (!cfg.extensions.some(e => e.num === dest) && !cfg.groups.some(g => g.num === dest)) return {ok: false, field: "ivr", error: `Menyu ${key}: ${dest} nömrəsi yoxdur.`};
        }
        dp.ivr = ivr;
    } else dp.ivr = null;
    return {ok: true, value: {...dp, operator: String(dp.operator || ""), inbound: String(dp.inbound || ""), outPrefix: String(dp.outPrefix), ringSec: ring, voicemail: !!dp.voicemail}};
}

/** Bütöv konfiqurasiyanı yoxlayıb yazır (ATS panelindəki «Tətbiq et»). → {ok, error?, section?} */
export function replaceConfig(lab, dev, draft) {
    const next = {extensions: [], groups: [], trunks: [], dialplan: {...DIALPLAN_DEFAULTS, outPrefix: String(draft?.dialplan?.outPrefix ?? "9")}};
    for (const e of draft?.extensions || []) {
        const r = validateExtension(next, e);
        if (!r.ok) return {...r, section: "extensions", error: `Daxili nömrə ${e.num || "?"}: ${r.error}`};
        next.extensions.push(r.value);
    }
    for (const g of draft?.groups || []) {
        const r = validateGroup(next, g);
        if (!r.ok) return {...r, section: "groups", error: `Qrup ${g.num || "?"}: ${r.error}`};
        next.groups.push(r.value);
    }
    for (const t of draft?.trunks || []) {
        const r = validateTrunk(dev, next, t);
        if (!r.ok) return {...r, section: "trunks", error: `Xətt «${t.name || "?"}»: ${r.error}`};
        next.trunks.push(r.value);
    }
    const dp = validateDialplan(next, draft?.dialplan || {});
    if (!dp.ok) return {...dp, section: "dialplan"};
    next.dialplan = dp.value;
    dev.cfg.pbx = next;
    lab.changed("pbx", {dev: dev.id});
    lab.log(`${dev.name}: konfiqurasiya tətbiq olundu (${next.extensions.length} daxili nömrə, ${next.groups.length} qrup, ${next.trunks.length} şəhər xətti).`, {dev: dev.id});
    return {ok: true};
}

/** Şəhər xətlərinin vəziyyəti: [{name, port, prefix, up, reason, detail, call}] */
export function trunkStatus(lab, dev) {
    const cfg = pbxCfg(dev), rt = pbxRuntime(dev);
    return cfg.trunks.map(t => {
        const base = {name: t.name, port: t.port, prefix: t.prefix};
        const busy = Object.values(rt.calls).find(c => c.trunk === t.port && c.state !== "ended");
        const peer = peerOf(lab.world, dev.id, t.port);
        if (!peer) return {...base, up: false, reason: "no-line", detail: `${t.port} portuna telefon xətti taxılmayıb.`};
        const cable = lab.cables?.[peer.link.cable];
        if (peer.link.cable !== "phone-rj11" && cable?.kind !== "voice") return {...base, up: false, reason: "wrong-cable", detail: `${t.port}: bu kabel telefon xətti deyil (RJ11 lazımdır).`};
        if (peer.link.ok === false) return {...base, up: false, reason: "cable-fault", detail: `${t.port}: xətt kabeli zədəlidir.`};
        if (peer.dev.kind !== "pstn") return {...base, up: false, reason: "no-dialtone", detail: `${t.port}: xəttin o biri ucu şəhər telefon şəbəkəsi deyil — siqnal yoxdur.`};
        if (!deviceUp(peer.dev)) return {...base, up: false, reason: "no-dialtone", detail: `${t.port}: şəhər şəbəkəsindən siqnal gəlmir.`};
        return {...base, up: true, reason: "ok", detail: "Xətt hazırdır.", call: busy?.id || null, pstn: peer.dev.id};
    });
}

export function pstnDirectory(lab, pstnId) {
    const dev = pstnId ? lab.dev(pstnId) : Object.values(lab.world.devices).find(d => d.kind === "pstn");
    return dev?.cfg?.numbers && typeof dev.cfg.numbers === "object" ? dev.cfg.numbers : PSTN_NUMBERS;
}

/** Başsız CRUD (ssenarilər üçün): lab.voice.pbx.addExtension("pbx1", {num:"101", name:"Qəbul", secret:"s101"}) */
export function pbxApi(lab) {
    const get = id => { const dev = lab.dev(id); return dev?.kind === "pbx" ? dev : null; };
    const done = (dev, what) => { lab.changed("pbx", {dev: dev.id, what}); return {ok: true}; };
    const NO = {ok: false, error: "ATS tapılmadı."};
    return {
        config(id) { const dev = get(id); return dev ? structuredClone(pbxCfg(dev)) : null; },
        apply(id, draft) { const dev = get(id); return dev ? replaceConfig(lab, dev, draft) : NO; },
        addExtension(id, input) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), r = validateExtension(cfg, input);
            if (!r.ok) return r;
            cfg.extensions.push(r.value);
            cfg.extensions.sort((a, b) => a.num.localeCompare(b.num, "en", {numeric: true}));
            return done(dev, "ext");
        },
        updateExtension(id, num, patch) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), cur = cfg.extensions.find(e => e.num === String(num));
            if (!cur) return {ok: false, error: "Belə daxili nömrə yoxdur."};
            const r = validateExtension(cfg, {...cur, ...patch}, cur);
            if (!r.ok) return r;
            if (r.value.num !== cur.num) for (const g of cfg.groups) g.members = g.members.map(m => (m === cur.num ? r.value.num : m));
            Object.assign(cur, r.value);
            return done(dev, "ext");
        },
        removeExtension(id, num) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), i = cfg.extensions.findIndex(e => e.num === String(num));
            if (i < 0) return {ok: false, error: "Belə daxili nömrə yoxdur."};
            cfg.extensions.splice(i, 1);
            for (const g of cfg.groups) g.members = g.members.filter(m => m !== String(num));
            if (cfg.dialplan.operator === String(num)) cfg.dialplan.operator = "";
            return done(dev, "ext");
        },
        setGroup(id, input) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), cur = cfg.groups.find(g => g.num === String(input.num)) || null;
            const r = validateGroup(cfg, input, cur);
            if (!r.ok) return r;
            if (cur) Object.assign(cur, r.value); else cfg.groups.push(r.value);
            return done(dev, "group");
        },
        removeGroup(id, num) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), i = cfg.groups.findIndex(g => g.num === String(num));
            if (i < 0) return {ok: false, error: "Belə qrup yoxdur."};
            cfg.groups.splice(i, 1);
            return done(dev, "group");
        },
        /** {name, port:"fxo1", prefix:"9"} — eyni portlu xətt varsa yenilənir. */
        setTrunk(id, input) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), cur = cfg.trunks.find(t => t.port === String(input.port)) || null;
            const r = validateTrunk(dev, cfg, input, cur);
            if (!r.ok) return r;
            if (cur) Object.assign(cur, r.value); else cfg.trunks.push(r.value);
            return done(dev, "trunk");
        },
        removeTrunk(id, port) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), i = cfg.trunks.findIndex(t => t.port === String(port));
            if (i < 0) return {ok: false, error: "Belə xətt yoxdur."};
            cfg.trunks.splice(i, 1);
            return done(dev, "trunk");
        },
        /** {operator?, outPrefix?, ringSec?, voicemail?, inbound?, ivr?: {num, greeting, options:{"1":"101"}} | null} */
        setDialplan(id, patch) {
            const dev = get(id); if (!dev) return NO;
            const cfg = pbxCfg(dev), r = validateDialplan(cfg, patch);
            if (!r.ok) return r;
            cfg.dialplan = r.value;
            return done(dev, "dialplan");
        },
        trunks(id) { const dev = get(id); return dev ? trunkStatus(lab, dev) : []; },
        cdr(id) { const dev = get(id); return dev ? [...pbxRuntime(dev).cdr] : []; },
        clearCdr(id) { const dev = get(id); if (dev) { pbxRuntime(dev).cdr = []; lab.changed("pbx", {dev: id}); } },
    };
}
