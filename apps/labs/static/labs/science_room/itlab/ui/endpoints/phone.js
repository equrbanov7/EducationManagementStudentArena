// İT laboratoriyası — masaüstü IP telefon («Telefon» tabı): LCD, proqram düymələri, klaviatura, dəstək, dinamik,
// gözlətmə, yönləndirmə, təkrar yığım, tarixçə və menyu. Bütün zəng məntiqi `lab.voice`-dadır.
import {h, clear, disposer} from "../dom.js";
import {ico, clockOf, mmss, beep} from "./widgets.js";
import {createMenu} from "./phone_menu.js";

const KEYS = [["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["*", "."], ["0", "+"], ["#", "GÖNDƏR"]];
const PITCH = {1: 0.8, 2: 0.86, 3: 0.92, 4: 0.98, 5: 1.04, 6: 1.1, 7: 1.16, 8: 1.22, 9: 1.28, "*": 1.34, 0: 1.4, "#": 1.46};
const FAIL_TITLE = {busy: "Məşğul", unreachable: "Abunəçi əlçatmazdır", "no-route": "Zəng alınmadı"};
const END_TEXT = {answered: "Zəng bitdi", "no-answer": "Cavab yoxdur", cancelled: "Zəng ləğv edildi", rejected: "Zəng rədd edildi", dropped: "Əlaqə kəsildi",
    transferred: "Zəng yönləndirildi", voicemail: "Səsli poçta yazıldı", unreachable: "Abunəçi əlçatmazdır"};
const REG_SHORT = {"power-off": "Qida yoxdur", "link-down": "Şəbəkə yoxdur", "no-ip": "IP ünvan yoxdur", "no-server": "SIP server yoxdur", "no-ext": "Hesab sazlanmayıb",
    unreachable: "ATS əlçatmazdır", "not-pbx": "Server ATS deyil", "service-down": "ATS xidməti işləmir", "no-such-ext": "Nömrə ATS-də yoxdur", "bad-secret": "Parol yanlışdır",
    "ext-in-use": "Nömrə məşğuldur", "dns-fail": "Server adı tapılmadı", "no-engine": "Şəbəkə yoxdur"};

const memory = new WeakMap();
function uiState(lab, devId) {
    if (!memory.has(lab)) memory.set(lab, new Map());
    const map = memory.get(lab);
    if (!map.has(devId)) map.set(devId, {offHook: false, speaker: false, mute: false, buffer: "", transfer: null, flash: null, hadCall: false});
    return map.get(devId);
}

export function renderPhone(ui, container, dev) {
    const {lab} = ui;
    const d = disposer();
    const st = uiState(lab, dev.id);
    let ringTimer = null, lastSig = "", flashTimer = null;
    const status = () => lab.voice?.status(dev.id) || {powered: false, state: "off", history: []};
    const activeCall = s => (s.call && s.call.state !== "ended" ? s.call : null);

    const menu = createMenu(ui, dev, {
        redial: num => { st.buffer = num; send(); },
        flash: (title, sub, kind) => flash(title, sub, kind),
        done: () => paint(true),
    });

    // ── gövdə ──
    const lcdStatus = h("div", {class: "itl-ep-lcd-status"});
    const lcdBody = h("div", {class: "itl-ep-lcd-body", "aria-live": "polite"});
    const lcdSoft = h("div", {class: "itl-ep-lcd-soft", "aria-hidden": "true"});
    const lcd = h("div", {class: "itl-ep-lcd", role: "status", "aria-label": "Telefonun ekranı"}, lcdStatus, lcdBody, lcdSoft);
    const softBtns = [0, 1, 2, 3].map(i => h("button", {type: "button", class: "itl-ep-softkey", onClick: () => soft(i)}, h("i")));
    const mwi = h("span", {class: "itl-ep-phone-mwi", title: "Buraxılmış zəng / səsli poçt göstəricisi"});
    const lineBtns = [0, 1].map(i => h("button", {type: "button", class: "itl-ep-linekey", "aria-label": `Xətt ${i + 1}`, onClick: () => { if (i === 0) hook("speaker"); }}, h("i", {class: "itl-ep-linekey-led"}), h("span", {}, `Xətt ${i + 1}`)));
    const fnKey = (id, label, icon, fn) => h("button", {type: "button", class: `itl-ep-fnkey is-${id}`, title: label, "aria-label": label, dataset: {fn: id}, onClick: () => { beep(ui, "click"); fn(); }}, ico(icon, {size: 16}), h("span", {}, label));
    const fn = {
        menu: fnKey("menu", "Menyu", "menu", () => { if (menu.isOpen()) menu.close(); else if (!activeCall(status())) menu.open(); paint(true); }),
        history: fnKey("history", "Tarixçə", "list", () => { if (!activeCall(status())) { menu.open("history"); paint(true); } }),
        redial: fnKey("redial", "Təkrar", "redial", () => { const s = status(); if (!activeCall(s) && s.lastDialed) { st.buffer = s.lastDialed; send(); } }),
        hold: fnKey("hold", "Gözlət", "hold", () => { const c = activeCall(status()); if (c?.state === "connected") lab.voice.hold(c.id); }),
        transfer: fnKey("transfer", "Yönləndir", "transfer", () => { const c = activeCall(status()); if (c?.state === "connected") { st.transfer = st.transfer === null ? "" : null; paint(true); } }),
        mute: fnKey("mute", "Səssiz", "mute", () => { st.mute = !st.mute; paint(true); }),
        speaker: fnKey("speaker", "Dinamik", "speaker", () => hook("speaker")),
    };
    const navKey = (key, label, icon) => h("button", {type: "button", class: `itl-ep-navkey is-${key}`, "aria-label": label, title: label, onClick: () => nav(key)}, icon ? ico(icon, {size: 14}) : "OK");
    const handset = h("button", {type: "button", class: "itl-ep-handset", "aria-pressed": "false", onClick: () => hook("handset")},
        h("span", {class: "itl-ep-handset-body", "aria-hidden": "true"}, h("i"), h("i")), h("span", {class: "itl-ep-handset-label"}));
    const keypad = h("div", {class: "itl-ep-keypad", role: "group", "aria-label": "Klaviatura"},
        KEYS.map(([k, sub]) => h("button", {type: "button", class: "itl-ep-key", dataset: {key: k}, "aria-label": k === "*" ? "ulduz" : k === "#" ? "diyez" : k, onClick: () => digit(k)}, h("b", {}, k), h("small", {}, sub))));
    const offNote = h("div", {class: "itl-ep-phone-offnote"});
    const root = h("div", {class: "itl-ep-phone", tabindex: "0", "aria-label": `${dev.name} — IP telefon`},
        h("div", {class: "itl-ep-phone-left"}, handset),
        h("div", {class: "itl-ep-phone-main"},
            h("div", {class: "itl-ep-phone-top"}, h("span", {class: "itl-ep-phone-brand"}, "IP·PHONE"), h("span", {class: "itl-ep-phone-model"}, "HD səs · PoE"), mwi),
            h("div", {class: "itl-ep-phone-screen"}, h("div", {class: "itl-ep-linekeys"}, lineBtns), h("div", {class: "itl-ep-lcdwrap"}, lcd, h("div", {class: "itl-ep-softkeys"}, softBtns))),
            h("div", {class: "itl-ep-phone-lower"},
                keypad,
                h("div", {class: "itl-ep-phone-side"},
                    h("div", {class: "itl-ep-navpad"}, navKey("up", "Yuxarı", "up"), navKey("back", "Geri", "back"), navKey("ok", "OK"), navKey("fwd", "Seç", "fwd"), navKey("down", "Aşağı", "down")),
                    h("div", {class: "itl-ep-fnkeys"}, fn.menu, fn.history, fn.redial, fn.hold, fn.transfer, fn.mute, fn.speaker)))),
        offNote);
    container.append(root);

    // ── hərəkətlər ──
    function flash(title, sub = "", kind = "") {
        st.flash = {title, sub, kind};
        if (flashTimer) clearTimeout(flashTimer);
        flashTimer = setTimeout(() => { st.flash = null; flashTimer = null; if (root.isConnected) paint(true); }, 4200);
        beep(ui, kind === "ok" ? "ding" : "error");
        paint(true);
    }
    function send() {
        const s = status();
        const call = activeCall(s);
        if (st.transfer !== null && call) {
            if (!st.transfer) return;
            const r = lab.voice.transfer(call.id, st.transfer, dev.id);
            st.transfer = null;
            if (!r.ok) flash("Yönləndirmə alınmadı", r.detail, "err"); else flash("Zəng yönləndirildi", r.detail, "ok");
            return;
        }
        if (call || !st.buffer) return;
        const number = st.buffer;
        st.buffer = "";
        menu.close();
        const r = lab.voice.dial(dev.id, number);
        if (!r.ok) { st.offHook = false; st.speaker = false; flash(FAIL_TITLE[r.state] || "Zəng alınmadı", r.detail, "err"); return; }
        if (!st.offHook) st.speaker = true;
        ui.flag?.("phone:dial");
        paint(true);
    }
    function hook(via) {
        const s = status();
        if (!s.powered) return;
        const call = activeCall(s);
        beep(ui, "click");
        if (call && call.role === "ringing") { lab.voice.answer(call.id, dev.id); st.offHook = via === "handset"; st.speaker = via !== "handset"; ui.flag?.("phone:answer"); return; }
        if (call) {
            if (via === "speaker" && st.offHook && call.state === "connected") { st.speaker = !st.speaker; paint(true); return; }
            lab.voice.hangup(call.id, dev.id);
            st.offHook = false; st.speaker = false; st.transfer = null;
            return;
        }
        const on = via === "handset" ? !st.offHook : !st.speaker;
        if (via === "handset") st.offHook = on; else st.speaker = on;
        if (!st.offHook && !st.speaker) st.buffer = "";
        else if (st.buffer) { send(); return; }
        menu.close();
        paint(true);
    }
    function digit(k) {
        const s = status();
        if (!s.powered) return;
        beep(ui, "tick", {pitch: PITCH[k] || 1});
        if (menu.isOpen()) { menu.key(k); paint(true); return; }
        const call = activeCall(s);
        if (st.transfer !== null && call) { if (k === "#") send(); else st.transfer += k; paint(true); return; }
        if (call) { if (call.state === "connected") lab.voice.dtmf(call.id, k); return; }
        if (k === "#" && st.buffer && !st.buffer.startsWith("*")) { send(); return; }
        st.flash = null;
        if (st.buffer.length < 24) st.buffer += k;
        paint(true);
    }
    function nav(key) {
        beep(ui, "click");
        if (menu.isOpen()) { menu.key(key === "fwd" ? "ok" : key); paint(true); return; }
        if (key === "ok" || key === "fwd") { if (st.buffer) send(); else { menu.open(); paint(true); } } else if (key === "back") { st.buffer = st.buffer.slice(0, -1); paint(true); } else if (key === "up" || key === "down") { menu.open("history"); paint(true); }
    }
    function softkeys(s) {
        const call = activeCall(s);
        if (!s.powered) return [];
        if (call?.role === "ringing") return [{label: "Cavab", run: () => hook("speaker")}, null, null, {label: "Rədd et", run: () => lab.voice.hangup(call.id, dev.id)}];
        if (call && st.transfer !== null) return [{label: "Yönləndir", run: send}, {label: "Sil", run: () => { st.transfer = st.transfer.slice(0, -1); paint(true); }}, null, {label: "Ləğv", run: () => { st.transfer = null; paint(true); }}];
        if (call?.state === "connected") return [{label: call.hold ? "Davam" : "Gözlət", run: () => lab.voice.hold(call.id)}, {label: "Yönlən.", run: () => { st.transfer = ""; paint(true); }}, null, {label: "Bitir", run: () => hook("end")}];
        if (call) return [null, null, null, {label: "Bitir", run: () => hook("end")}];
        if (menu.isOpen()) return menu.softkeys();
        if (st.buffer) return [{label: "Zəng et", run: send}, {label: "Sil", run: () => { st.buffer = st.buffer.slice(0, -1); paint(true); }}, null, {label: "Ləğv", run: () => { st.buffer = ""; st.offHook = false; st.speaker = false; paint(true); }}];
        return [{label: "Təkrar", run: () => fn.redial.click()}, {label: "Tarixçə", run: () => fn.history.click()}, {label: s.dnd ? "DND ✓" : "DND", run: () => lab.voice.setDnd(dev.id, !s.dnd)}, {label: "Menyu", run: () => fn.menu.click()}];
    }
    let softNow = [];
    function soft(i) { const k = softNow[i]; if (k) { beep(ui, "click"); k.run(); paint(true); } }

    // ── ekran ──
    function body(s) {
        const call = activeCall(s);
        const now = lab.world.clock;
        const big = (text, cls = "") => h("div", {class: ["itl-ep-lcd-big", cls]}, text);
        const sub = text => h("div", {class: "itl-ep-lcd-sub"}, text);
        if (call) {
            const other = call.role === "caller" ? {num: call.number, name: call.label} : {num: call.fromExt, name: call.fromName};
            const who = [big(other.num), sub(other.name || " ")];
            if (st.transfer !== null) return [h("div", {class: "itl-ep-lcd-title"}, "Yönləndir: nömrəni yığın"), big(st.transfer || "_"), sub(`Xətdə: ${other.num} ${other.name || ""}`)];
            if (call.role === "ringing") return [h("div", {class: "itl-ep-lcd-title is-ring"}, ico("phone", {size: 14}), "Gələn zəng"), ...who];
            if (call.state === "connected") {
                return [h("div", {class: "itl-ep-lcd-title"}, call.hold ? "Gözləmədə ♪" : call.audio === "none" ? "Danışıq — SƏS YOXDUR (RTP)" : "Danışıq", h("span", {}, mmss(now - call.tAnswer))), ...who,
                    call.kind === "ivr" || call.service ? sub(call.service === "echo" ? "Exo testi: səsiniz geri qayıdır" : call.service === "clock" ? `Saat ${clockOf(lab.world).time}` : "Səsli menyu: düyməni basın") : null,
                    st.mute ? sub("Mikrofon bağlıdır") : null];
            }
            return [h("div", {class: "itl-ep-lcd-title"}, call.state === "dialing" ? "Yığılır…" : "Zəng gedir…"), ...who];
        }
        if (st.flash) return [h("div", {class: ["itl-ep-lcd-title", st.flash.kind && `is-${st.flash.kind}`]}, st.flash.title), h("div", {class: "itl-ep-lcd-msg"}, st.flash.sub || "")];
        if (st.buffer) return [h("div", {class: "itl-ep-lcd-title"}, "Nömrə"), big(st.buffer), sub("# və ya «Zəng et»")];
        if (s.call?.state === "ended" && st.hadCall) return [h("div", {class: "itl-ep-lcd-title"}, END_TEXT[s.call.result] || "Zəng bitdi", s.call.dur ? h("span", {}, mmss(s.call.dur)) : null), big(s.call.role === "caller" ? s.call.number : s.call.fromExt)];
        if (st.offHook || st.speaker) return [h("div", {class: "itl-ep-lcd-title"}, "Xətt hazırdır"), big("_"), sub(s.registered ? "Nömrəni yığın" : "Qeydiyyat yoxdur — zəng etmək olmaz")];
        if (!s.registered) return [big(REG_SHORT[s.reason] || "Qeydiyyat yoxdur", "is-warn"), h("div", {class: "itl-ep-lcd-msg"}, s.detail || "")];
        return [big(s.ext, "is-idle"), sub(s.extName || " "), s.missed ? h("div", {class: "itl-ep-lcd-missed"}, `${s.missed} buraxılmış zəng`) : s.mwi ? h("div", {class: "itl-ep-lcd-missed"}, `${s.mwi} səsli mesaj — *97`) : null];
    }

    function paint(force = false) {
        const s = status();
        const call = activeCall(s);
        if (!call && st.hadCall && s.call?.state !== "ended") st.hadCall = false;
        if (call) { st.hadCall = true; st.buffer = ""; st.flash = null; if (menu.isOpen() && !menu.isEditing()) menu.close(); }
        else if (st.hadCall && (st.offHook || st.speaker || st.transfer !== null)) { st.offHook = false; st.speaker = false; st.transfer = null; st.mute = false; }
        const ringing = !!call && call.role === "ringing";
        root.classList.toggle("is-off", !s.powered);
        root.classList.toggle("is-ringing", ringing);
        root.classList.toggle("is-offhook", st.offHook);
        handset.setAttribute("aria-pressed", String(st.offHook));
        handset.querySelector(".itl-ep-handset-label").textContent = st.offHook ? "Dəstəyi qoy" : ringing ? "Dəstəyi qaldır (cavab ver)" : "Dəstəyi qaldır";
        mwi.classList.toggle("is-on", s.powered && (s.missed > 0 || s.mwi > 0 || ringing));
        lineBtns[0].firstChild.className = `itl-ep-linekey-led${!s.powered ? "" : ringing ? " is-blink" : call ? (call.hold ? " is-blink is-amber" : " is-green") : s.registered ? "" : " is-red"}`;
        fn.speaker.classList.toggle("is-on", st.speaker);
        fn.mute.classList.toggle("is-on", st.mute);
        fn.hold.classList.toggle("is-on", !!call?.hold);
        clear(offNote);
        if (!s.powered) offNote.append(ico("bolt", {size: 18}), h("div", {}, h("strong", {}, "Telefon sönülüdür"), h("p", {}, s.detail || "PoE qidası yoxdur.")));
        if (ringing && !ringTimer) { beep(ui, "ding"); ringTimer = setInterval(() => beep(ui, "ding", {pitch: 1.2}), 2100); }
        else if (!ringing && ringTimer) { clearInterval(ringTimer); ringTimer = null; }

        const c = clockOf(lab.world);
        clear(lcdStatus);
        if (s.powered) {
            lcdStatus.append(h("span", {class: ["itl-ep-lcd-reg", s.registered ? "is-ok" : "is-bad"]}, ico(s.registered ? "check" : "warn", {size: 12}), s.registered ? `${s.ext}` : "SIP"),
                h("span", {class: "itl-ep-lcd-flags"}, s.dnd ? "DND " : "", st.speaker ? "DİNAMİK " : "", st.mute ? "SƏSSİZ" : ""), h("span", {}, `${c.date}  ${c.time}`));
        }
        softNow = softkeys(s);
        const sig = JSON.stringify([s.powered, s.state, s.reason, s.ext, s.missed, s.mwi, s.dnd, call ? [call.id, call.state, call.hold, call.role, call.audio, Math.floor(lab.world.clock - (call.tAnswer || 0))] : s.call?.state,
            st, menu.signature(), softNow.map(k => k?.label || "")]);
        if (!force && sig === lastSig) return;
        if (menu.isEditing() && sig === lastSig) return;
        lastSig = sig;
        clear(lcdSoft);
        softNow.concat([null, null, null, null]).slice(0, 4).forEach((k, i) => { lcdSoft.append(h("span", {}, k?.label || "")); softBtns[i].disabled = !k; softBtns[i].setAttribute("aria-label", k?.label || `Proqram düyməsi ${i + 1}`); });
        if (!s.powered) { clear(lcdBody); return; }
        if (!call && !st.flash && menu.isOpen()) menu.render(lcdBody);
        else { clear(lcdBody); lcdBody.append(...body(s).filter(Boolean)); }
    }

    d.on(root, "keydown", ev => {
        if (ev.target.matches("input")) return;
        if (/^[0-9*#]$/.test(ev.key)) { ev.preventDefault(); digit(ev.key); }
        else if (ev.key === "Enter" && !ev.target.matches("button")) { ev.preventDefault(); nav("ok"); }
        else if (ev.key === "Backspace") { ev.preventDefault(); nav("back"); }
        else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") { if (menu.isOpen()) { ev.preventDefault(); nav(ev.key === "ArrowUp" ? "up" : "down"); } }
    });
    d.add(lab.on("tick", () => { if (root.isConnected) paint(); }));
    d.add(() => { if (ringTimer) clearInterval(ringTimer); if (flashTimer) clearTimeout(flashTimer); });
    paint(true);
    return {refresh: () => paint(), focus: () => root.focus({preventScroll: true}), dispose() { d.dispose(); root.remove(); }};
}
