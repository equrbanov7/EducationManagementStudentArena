// İT laboratoriyası — IP‑ATS zəng məntiqi: yığım planı (marşrut) və zəngin vəziyyət maşını.
//   dialing → ringing → connected → ended   (lab.onTick irəlilədir; answer/hangup dərhal təsir edir)
// Zəng obyekti ATS-in iş vaxtı vəziyyətindədir: pbx.voice.calls[id] (saf JSON).
import {eng} from "./pc_net.js";
import {pbxCfg, pbxRuntime, pbxList, trunkStatus, pstnDirectory, SERVICE_CODES, digits} from "./voice_pbx.js";
import {phoneRuntime, pbxOf, extName, phoneNet} from "./voice_reg.js";

const DIAL_DELAY = 0.5;       // yığımdan sonra zəng siqnalına qədər (s)
const KEEP_ENDED = 3;         // bitmiş zəng ekranda nə qədər qalır (s)
const ACTIVE = new Set(["dialing", "ringing", "connected"]);

export const RESULT_TEXT = {
    answered: "Cavablandırıldı", "no-answer": "Cavab yoxdur", busy: "Məşğul", cancelled: "Ləğv edildi", rejected: "Rədd edildi",
    dropped: "Kəsildi (əlaqə itdi)", transferred: "Yönləndirildi", voicemail: "Səsli poçt", failed: "Alınmadı",
    congestion: "Xətlər məşğuldur", "no-route": "Marşrut yoxdur", unreachable: "Əlçatmaz",
};

export function allCalls(lab, {ended = false} = {}) {
    const out = [];
    for (const pbx of pbxList(lab)) for (const c of Object.values(pbxRuntime(pbx).calls)) if (ended || ACTIVE.has(c.state)) out.push(c);
    return out;
}
export function findCall(lab, callId) {
    for (const pbx of pbxList(lab)) { const c = pbxRuntime(pbx).calls[callId]; if (c) return c; }
    return null;
}
/** Telefonun cari zəngi: {call, role:"caller"|"callee"|"ringing"} və ya null. */
export function callOf(lab, phoneId, {ended = false} = {}) {
    let last = null;
    for (const c of allCalls(lab, {ended})) {
        const role = c.from === phoneId ? "caller" : c.peer === phoneId ? "callee" : c.state !== "connected" && c.targets.includes(phoneId) ? "ringing" : null;
        if (!role) continue;
        if (ACTIVE.has(c.state)) return {call: c, role};
        last = {call: c, role};
    }
    return last;
}
const inCall = (lab, phoneId) => !!callOf(lab, phoneId);

const bad = (state, reason, detail) => ({ok: false, state, reason, detail});

/**
 * Yığım planı: nömrə hara gedir? Zəng YARATMIR (yoxlamalar və `dial` eyni funksiyanı işlədir).
 * → {ok:true, kind, label, targets:[phoneId], …} | {ok:false, state:"busy"|"unreachable"|"no-route", reason, detail}
 */
export function route(lab, pbx, fromPhoneId, rawNumber, depth = 0) {
    const cfg = pbxCfg(pbx), rt = pbxRuntime(pbx), dp = cfg.dialplan;
    const number = digits(rawNumber);
    if (!number) return bad("no-route", "empty", "Nömrə yığılmayıb.");
    if (depth > 3) return bad("no-route", "loop", "Yığım planında dövr var.");
    if (SERVICE_CODES[number]) return {ok: true, kind: "service", service: SERVICE_CODES[number].key, label: SERVICE_CODES[number].title, targets: [], answer: 1};
    if (dp.ivr && dp.ivr.num === number) return {ok: true, kind: "ivr", label: "Səsli menyu", targets: [], answer: 1};
    if (number === "0") {
        if (!dp.operator) return bad("no-route", "no-operator", "Operator nömrəsi (0) yığım planında təyin edilməyib.");
        const r = route(lab, pbx, fromPhoneId, dp.operator, depth + 1);
        return r.ok ? {...r, label: `Operator (${dp.operator})`} : r;
    }
    const free = ext => {
        const reg = rt.regs[ext];
        if (!reg) return {state: "unreachable"};
        if (reg.phone === fromPhoneId) return {state: "self"};
        const phone = lab.dev(reg.phone);
        if (phone?.cfg?.dnd || inCall(lab, reg.phone)) return {state: "busy", phone: reg.phone};
        return {state: "free", phone: reg.phone};
    };
    const ext = cfg.extensions.find(e => e.num === number);
    if (ext) {
        const st = free(number);
        if (st.state === "self") return bad("busy", "self", "Öz nömrənizə zəng edə bilməzsiniz.");
        if (st.state === "unreachable") return bad("unreachable", "not-registered", `${number} (${ext.name}) nömrəli telefon qeydiyyatda deyil — sönülüdür və ya şəbəkəyə qoşulmayıb.`);
        if (st.state === "busy") return bad("busy", "busy", `${number} (${ext.name}) məşğuldur.`);
        return {ok: true, kind: "ext", label: ext.name, targets: [st.phone], ext: number};
    }
    const group = cfg.groups.find(g => g.num === number);
    if (group) {
        const states = group.members.map(free).filter(s => s.state !== "self");
        const ready = states.filter(s => s.state === "free").map(s => s.phone);
        if (ready.length) return {ok: true, kind: "group", label: group.name, targets: group.strategy === "hunt" ? ready.slice(0, 1) : ready, group: number};
        if (states.some(s => s.state === "busy")) return bad("busy", "busy", `«${group.name}» qrupunun bütün üzvləri məşğuldur.`);
        return bad("unreachable", "not-registered", `«${group.name}» qrupunda qeydiyyatda olan telefon yoxdur.`);
    }
    const prefix = String(dp.outPrefix || "9");
    if (number.startsWith(prefix) && number.length > prefix.length) {
        const outside = number.slice(prefix.length);
        const trunks = trunkStatus(lab, pbx).filter(t => !t.prefix || t.prefix === prefix);
        if (!trunks.length) return bad("no-route", "no-trunk", "Şəhər xətti (trunk) qurulmayıb — xarici zəng üçün çıxış yoxdur.");
        const up = trunks.filter(t => t.up);
        if (!up.length) return bad("no-route", "congestion", `Şəhər xətti işləmir: ${trunks[0].detail}`);
        const idle = up.find(t => !t.call);
        if (!idle) return bad("busy", "congestion", "Bütün şəhər xətləri məşğuldur — bir az sonra yenidən yığın.");
        const entry = pstnDirectory(lab, idle.pstn)[outside];
        if (!entry) return bad("no-route", "bad-number", `Yığılan nömrə (${outside}) mövcud deyil.`);
        if (entry.busy) return bad("busy", "busy", `${outside} (${entry.name}) məşğuldur.`);
        return {ok: true, kind: "outside", label: entry.name, targets: [], trunk: idle.port, outside, answer: entry.answer === undefined ? 3 : entry.answer};
    }
    return bad("no-route", "no-such-number", `Belə nömrə yoxdur: ${number}.`);
}

function logHistory(lab, phoneId, entry) {
    const phone = lab.dev(phoneId);
    if (!phone) return;
    const rt = phoneRuntime(phone);
    rt.history.unshift(entry);
    if (rt.history.length > 20) rt.history.length = 20;
    if (entry.dir === "missed") rt.missed++;
}

function finish(lab, call, result) {
    if (!ACTIVE.has(call.state)) return;
    const pbx = lab.dev(call.pbx);
    const answered = call.state === "connected";
    const dur = answered ? Math.max(0, Math.round(lab.world.clock - call.tAnswer)) : 0;
    call.result = result || (answered ? "answered" : "cancelled");
    call.state = "ended";
    call.tEnd = lab.world.clock;
    call.dur = dur;
    if (pbx) {
        const rt = pbxRuntime(pbx);
        rt.cdr.unshift({id: call.id, t: call.t0, from: call.fromExt, to: call.number, kind: call.kind, dur, result: call.result, by: call.peerExt || ""});
        if (rt.cdr.length > 100) rt.cdr.length = 100;
    }
    if (call.from) logHistory(lab, call.from, {dir: "out", num: call.number, name: call.label, t: call.t0, dur, result: call.result});
    if (call.peer) logHistory(lab, call.peer, {dir: "in", num: call.fromExt, name: call.fromName, t: call.t0, dur, result: call.result});
    else if (call.result !== "answered") for (const id of call.targets) logHistory(lab, id, {dir: "missed", num: call.fromExt, name: call.fromName, t: call.t0, dur: 0, result: call.result});
    lab.changed("call", {call: call.id, state: "ended"});
}

function create(lab, pbx, base) {
    const rt = pbxRuntime(pbx);
    const call = {id: `c${pbx.id}-${rt.seq++}`, pbx: pbx.id, state: "dialing", t0: lab.world.clock, tState: lab.world.clock, tAnswer: null, peer: null, peerExt: "",
        hold: false, audio: "ok", result: null, trunk: null, answer: null, service: null, ...base};
    rt.calls[call.id] = call;
    lab.changed("call", {call: call.id, state: call.state});
    return call;
}

/** Telefondan nömrə yığılır. → {ok, state, reason, detail, callId?} */
export function dial(lab, phoneId, number) {
    const phone = lab.dev(phoneId);
    if (!phone || phone.kind !== "phone") return bad("unreachable", "no-phone", "Telefon tapılmadı.");
    const reg = phoneRuntime(phone).reg;
    const pbx = pbxOf(lab, phone);
    if (!pbx) return bad("unreachable", "not-registered", `Telefon ATS-də qeydiyyatda deyil. ${reg.detail || ""}`.trim());
    if (inCall(lab, phoneId)) return bad("busy", "line-busy", "Telefonda artıq aktiv zəng var.");
    const num = digits(number);
    phoneRuntime(phone).lastDialed = num;
    const r = route(lab, pbx, phoneId, num);
    if (!r.ok) {
        const rt = pbxRuntime(pbx);
        rt.cdr.unshift({id: `x${rt.seq++}`, t: lab.world.clock, from: reg.ext, to: num, kind: "", dur: 0, result: r.reason === "congestion" ? "congestion" : r.state});
        logHistory(lab, phoneId, {dir: "out", num, name: "", t: lab.world.clock, dur: 0, result: r.state});
        lab.changed("call", {phone: phoneId, state: r.state});
        return r;
    }
    const call = create(lab, pbx, {from: phoneId, fromExt: reg.ext, fromName: extName(pbx, reg.ext), number: num, kind: r.kind, label: r.label, targets: r.targets,
        trunk: r.trunk || null, answer: r.answer ?? null, service: r.service || null, outside: r.outside || ""});
    return {ok: true, state: "ringing", reason: "ok", detail: `Zəng gedir: ${num}${r.label ? " — " + r.label : ""}.`, callId: call.id};
}

/** Şəhərdən gələn zəng (ssenarilər üçün): boş FXO xətti ilə gəlir, `dialplan.inbound` → operator sırası ilə yönlənir. */
export function incoming(lab, pbxId, fromNumber = "0125550101") {
    const pbx = lab.dev(pbxId);
    if (!pbx || pbx.kind !== "pbx") return bad("no-route", "no-pbx", "ATS tapılmadı.");
    const line = trunkStatus(lab, pbx).find(t => t.up && !t.call);
    if (!line) return bad("no-route", "congestion", "Gələn zəng üçün işlək boş şəhər xətti yoxdur.");
    const dp = pbxCfg(pbx).dialplan;
    const dest = dp.inbound || dp.operator;
    if (!dest) return bad("no-route", "no-inbound", "Gələn zənglərin hara yönlənəcəyi təyin edilməyib.");
    const r = route(lab, pbx, null, dest);
    if (!r.ok) return r;
    const name = pstnDirectory(lab, line.pstn)[digits(fromNumber)]?.name || "Şəhər nömrəsi";
    const call = create(lab, pbx, {from: null, fromExt: digits(fromNumber), fromName: name, number: dest, kind: r.kind === "ivr" ? "ivr" : "inbound", label: r.label,
        targets: r.targets, trunk: line.port, answer: r.kind === "ivr" ? 1 : null});
    return {ok: true, state: "ringing", reason: "ok", detail: `Gələn zəng: ${fromNumber} → ${dest}.`, callId: call.id};
}

function mediaOk(lab, a, b) {
    const pa = lab.dev(a), pb = lab.dev(b);
    if (!pa || !pb || !lab.engine?.udp) return true;
    const ipA = phoneNet(lab, pa).ip, ipB = phoneNet(lab, pb).ip;
    const ok = r => !r || r.ok || r.reason === "service-down";
    return ok(eng(lab, "udp", a, ipB, 16384, {quiet: true})) && ok(eng(lab, "udp", b, ipA, 16384, {quiet: true}));
}

function connectCall(lab, call, phoneId) {
    call.state = "connected";
    call.tState = call.tAnswer = lab.world.clock;
    if (phoneId) {
        const reg = phoneRuntime(lab.dev(phoneId)).reg;
        call.peer = phoneId;
        call.peerExt = reg.ext || "";
        call.label = call.kind === "group" ? `${call.label} — ${reg.name || reg.ext}` : call.label;
        for (const other of call.targets) if (other !== phoneId) logHistory(lab, other, {dir: "in", num: call.fromExt, name: call.fromName, t: call.t0, dur: 0, result: "elsewhere"});
        call.targets = [phoneId];
        if (call.from && !mediaOk(lab, call.from, phoneId)) call.audio = "none";
    }
    lab.changed("call", {call: call.id, state: "connected"});
}

export function answer(lab, callId, phoneId) {
    const call = findCall(lab, callId);
    if (!call || (call.state !== "ringing" && call.state !== "dialing")) return bad("no-route", "no-call", "Cavablandırılacaq zəng yoxdur.");
    const who = phoneId || call.targets[0];
    if (!who || !call.targets.includes(who)) return bad("no-route", "not-ringing", "Bu telefona zəng gəlmir.");
    connectCall(lab, call, who);
    return {ok: true, state: "connected", callId, audio: call.audio};
}

/** Dəstəyi qoymaq. `phoneId` verilibsə və o, zəng çalan hədəflərdən biridirsə — rədd etmə sayılır. */
export function hangup(lab, callId, phoneId) {
    const call = findCall(lab, callId);
    if (!call || !ACTIVE.has(call.state)) return false;
    if (call.state !== "connected" && phoneId && phoneId !== call.from && call.targets.includes(phoneId)) {
        call.targets = call.targets.filter(t => t !== phoneId);
        logHistory(lab, phoneId, {dir: "in", num: call.fromExt, name: call.fromName, t: call.t0, dur: 0, result: "rejected"});
        if (call.targets.length) { lab.changed("call", {call: call.id}); return true; }
        finish(lab, call, "rejected");
        return true;
    }
    finish(lab, call, call.state === "connected" ? "answered" : "cancelled");
    return true;
}

export function hold(lab, callId, on) {
    const call = findCall(lab, callId);
    if (!call || call.state !== "connected") return false;
    call.hold = on === undefined ? !call.hold : !!on;
    lab.changed("call", {call: call.id, hold: call.hold});
    return true;
}

/** Kor yönləndirmə (blind transfer): `byPhone` zəngdən çıxır, qarşı tərəf yeni nömrəyə qoşulur. */
export function transfer(lab, callId, number, byPhone) {
    const call = findCall(lab, callId);
    if (!call || call.state !== "connected") return bad("no-route", "no-call", "Yönləndiriləcək aktiv zəng yoxdur.");
    const pbx = lab.dev(call.pbx);
    const keep = byPhone && byPhone === call.from ? call.peer : call.from;
    const r = route(lab, pbx, byPhone || null, number);
    if (!r.ok) return r;
    if (r.targets.includes(keep)) return bad("busy", "self", "Zəngi onun öz nömrəsinə yönləndirmək olmaz.");
    finish(lab, call, "transferred");
    const keepReg = keep ? phoneRuntime(lab.dev(keep)).reg : null;
    const next = create(lab, pbx, {from: keep, fromExt: keep ? keepReg.ext : call.fromExt, fromName: keep ? keepReg.name || "" : call.fromName, number: digits(number),
        kind: r.kind, label: r.label, targets: r.targets, trunk: r.trunk || (keep ? null : call.trunk), answer: r.answer ?? null, service: r.service || null});
    return {ok: true, state: "ringing", callId: next.id, detail: `Zəng ${digits(number)} nömrəsinə yönləndirildi.`};
}

/** DTMF düyməsi: səsli menyuda (IVR) seçim edir. */
export function dtmf(lab, callId, key) {
    const call = findCall(lab, callId);
    if (!call || call.state !== "connected") return {ok: false};
    call.dtmf = (call.dtmf || "") + String(key);
    if (call.kind !== "ivr") return {ok: true};
    const pbx = lab.dev(call.pbx);
    const ivr = pbxCfg(pbx).dialplan.ivr;
    const dest = ivr?.options?.[String(key)];
    if (!dest) { lab.changed("call", {call: call.id}); return {ok: false, detail: "Bu düymə üçün seçim yoxdur."}; }
    const r = route(lab, pbx, call.from, dest);
    if (!r.ok) return r;
    Object.assign(call, {kind: r.kind, label: r.label, targets: r.targets, number: dest, state: "ringing", tState: lab.world.clock, tAnswer: null, answer: null});
    lab.changed("call", {call: call.id, state: "ringing"});
    return {ok: true, state: "ringing", detail: `Menyu ${key} → ${dest}.`};
}

/** Zamanla irəliləmə + qeydiyyatı itən tərəflərin zənglərinin kəsilməsi. */
export function tickCalls(lab, dt = 0) {
    const now = lab.world.clock;
    for (const pbx of pbxList(lab)) {
        const rt = pbxRuntime(pbx), dp = pbxCfg(pbx).dialplan;
        for (const call of Object.values(rt.calls)) {
            if (call.state === "ended") { if (now - call.tEnd >= KEEP_ENDED) { delete rt.calls[call.id]; lab.changed("call", {call: call.id, purge: true}); } continue; }
            const registered = id => !id || rt.regs[phoneRuntime(lab.dev(id) || {}).reg?.ext]?.phone === id;
            if (!lab.dev(pbx.id) || !registered(call.from) || !registered(call.peer)) { finish(lab, call, "dropped"); continue; }
            if (call.trunk && !trunkStatus(lab, pbx).some(t => t.port === call.trunk && t.up)) { finish(lab, call, "dropped"); continue; }
            const live = call.targets.filter(registered);
            if (live.length !== call.targets.length) call.targets = live;
            const elapsed = now - call.tState;
            if (call.state === "dialing") {
                if (dt > 0 && elapsed >= DIAL_DELAY) {
                    call.state = "ringing"; call.tState = now;
                    lab.changed("call", {call: call.id, state: "ringing"});
                }
            } else if (call.state === "ringing") {
                const auto = call.kind === "service" || call.kind === "ivr" || call.kind === "outside";
                if (!auto && !call.targets.length) { finish(lab, call, "unreachable"); continue; }
                if (auto && call.answer != null && elapsed >= call.answer) { connectCall(lab, call, null); continue; }
                if (elapsed >= (dp.ringSec || 20)) {
                    if (dp.voicemail && call.kind === "ext") {
                        (rt.vm[call.number] ??= []).push({from: call.fromExt, name: call.fromName, t: now});
                        finish(lab, call, "voicemail");
                    } else finish(lab, call, "no-answer");
                }
            } else if (call.state === "connected") {
                if (call.service === "clock" && elapsed >= 6) finish(lab, call, "answered");
                else if (call.service === "voicemail" && elapsed >= 8) { rt.vm[call.fromExt] = []; finish(lab, call, "answered"); }
            }
        }
    }
}
