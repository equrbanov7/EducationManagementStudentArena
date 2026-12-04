// SERVER UI — «monitor»: serverin (və ya VM-in) ekranı. Eyni komponent «Ekran» tabında, BMC-nin uzaq konsolunda və
// vHost-da VM konsolunda işlədilir. POST/BIOS/RAID/quraşdırıcı — mətn-UI (klaviatura + klik), işləyən Linux — terminal.
import {h, clear, disposer} from "../dom.js";
import {createTerminal} from "../terminal.js";
import {renderText, renderTui, keyBar} from "./tui_render.js";
import {openNano} from "./nano.js";

const KEYMAP = {ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "enter", Escape: "esc", Backspace: "backspace", " ": "space", Delete: "del", "+": "+", "-": "-"};
const STATE_AZ = {off: "Sönülüdür", post: "POST — özünüyoxlama", setup: "Quraşdırma utiliti", "no-boot": "Yüklənə bilən qurğu yoxdur", installer: "Quraşdırıcı", booting: "Yüklənir…", running: "İşləyir", panic: "Kernel panic"};
const GUIDE = {
    off: "Server sönülüdür. Qida düyməsini basın — POST ekranı açılacaq.",
    post: "POST gedir: F2 — BIOS, F10 — RAID utiliti, F11 — yüklənmə menyusu, F12 — şəbəkədən yüklənmə. Düyməni POST bitməmiş basın.",
    "no-boot": "Yüklənmə sırasındakı qurğuların heç birində sistem tapılmadı. Ekrandakı səbəbləri oxuyun: RAID massivi varmı? ISO qoşulubmu?",
    panic: "Sistem diski itdi. Serveri söndürüb-yandırın və RAID vəziyyətinə baxın.",
};

export function createScreen(ui, container, devId, opts = {}) {
    const {lab} = ui;
    const d = disposer();
    const stage = h("div", {class: "itl-srv-stage", tabindex: "0", role: "group", "aria-label": "Server ekranı (klaviatura ilə idarə olunur; F6 — fokusdan çıx)"});
    const stateEl = h("span", {class: "itl-srv-state"});
    const ledEl = h("span", {class: "itl-srv-led", role: "img"});
    const guide = h("p", {class: "itl-srv-guide"});
    const powerBtn = h("button", {type: "button", class: "itl-btn is-small", onClick: () => togglePower()}, "Qida");
    const resetBtn = h("button", {type: "button", class: "itl-btn is-small is-ghost", onClick: () => reset()}, "Reset");
    const bar = h("div", {class: "itl-srv-monbar"}, ledEl, stateEl, h("span", {class: "itl-srv-monbar-gap"}), opts.noPower ? null : powerBtn, opts.noPower ? null : resetBtn);
    const keysHost = h("div", {class: "itl-srv-keyhost"});
    const root = h("div", {class: ["itl-srv-monitor", opts.compact && "is-compact"]}, bar, stage, keysHost, guide);
    container.append(root);

    let lastSig = "", keySig = "", term = null, termBoot = null, nano = null;
    function paintKeys(keys) {
        const sig = JSON.stringify(keys || []);
        if (sig === keySig) return;
        keySig = sig;
        clear(keysHost);
        if (keys?.length) keysHost.append(keyBar(keys, send));
    }
    const dev = () => lab.dev(devId);
    const send = action => { const ok = lab.server.input(devId, action); if (ok) ui.flag?.("server-screen"); paint(); stage.focus({preventScroll: true}); return ok; };

    function togglePower() {
        const cur = dev();
        if (!cur) return;
        const on = cur.power.on && cur.os?.state !== "off";
        const res = cur.kind === "vm" ? (on ? lab.server.vm.stop(devId) : lab.server.vm.start(devId)) : lab.server.power(devId, on ? "off" : "on");
        if (res && !res.ok && res.detail) ui.toast?.(res.detail, "warn");
        paint();
    }
    async function reset() {
        const cur = dev();
        if (!cur || cur.os?.state === "off") return;
        if (cur.os.state === "running" && ui.confirm && !(await ui.confirm("Server işləyir. Sərt sıfırlama (reset) saxlanmamış məlumatı itirə bilər. Davam edilsin?"))) return;
        if (cur.kind === "vm") lab.server.vm.reset(devId); else lab.server.power(devId, "reset");
        paint();
    }

    function closeTerm() { if (nano) { nano.close(); nano = null; } if (term) { try { term.dispose(); } catch (err) { console.error(err); } term = null; termBoot = null; } }

    function showConsole(model) {
        const cur = dev();
        if (term && termBoot === cur.os.bootId) return;
        closeTerm();
        clear(stage);
        const session = lab.cli(devId);
        if (!session) { stage.append(h("div", {class: "itl-srv-nosig"}, "Konsol sessiyası açılmadı.")); return; }
        const box = h("div", {class: "itl-srv-console"});
        stage.append(box);
        termBoot = cur.os.bootId;
        term = createTerminal(box, session, {title: `${model.hostname || cur.name} — tty1`, restore: false, onExec(line, res) {
            ui.flag?.("server-shell");
            if (res?.editor) nano = openNano(box, session, res.editor, () => { nano = null; term?.focus(); });
        }});
    }

    function paint() {
        const cur = dev();
        if (!cur || !lab.server) { clear(stage); stage.append(h("div", {class: "itl-srv-nosig"}, "Cihaz tapılmadı.")); return; }
        const model = lab.server.screen(devId);
        const st = cur.os?.state || "off";
        const on = model.kind !== "off";
        ledEl.className = `itl-srv-led is-${!on ? (model.standby ? "standby" : "off") : st === "panic" || st === "no-boot" ? "err" : st === "running" ? "ok" : "busy"}`;
        ledEl.setAttribute("aria-label", on ? "Qida var" : model.standby ? "Növbətçi qida" : "Qida yoxdur");
        stateEl.textContent = STATE_AZ[st] || st;
        powerBtn.textContent = on ? "Söndür" : "Yandır";
        resetBtn.disabled = !on;
        guide.textContent = opts.compact ? "" : GUIDE[st] || (st === "setup" || st === "installer" ? "Ekran klaviatura ilə idarə olunur: oxlar, Enter, Esc, Tab, boşluq. Düymə sətrinə kliklə də basmaq olar." : "");
        guide.hidden = !guide.textContent;
        paintKeys(model.kind === "text" ? model.keys : null);
        if (model.kind === "console") { lastSig = "console"; showConsole(model); return; }
        const sig = JSON.stringify(model);
        if (sig === lastSig) return;
        lastSig = sig;
        closeTerm();
        const hadFocus = stage.contains(document.activeElement);
        clear(stage);
        if (model.kind === "off") stage.append(h("div", {class: "itl-srv-nosig"}, h("b", null, "Siqnal yoxdur"), h("span", null, model.standby ? "Server sönülüdür (növbətçi qida var — BMC işləyir)." : cur.kind === "vm" ? "Virtual maşın söndürülüb." : "Serverə qida gəlmir: PSU kabellərini və PDU-nu yoxlayın.")));
        else if (model.kind === "tui") stage.append(renderTui(model, send));
        else stage.append(renderText(model));
        const scroller = stage.querySelector(".itl-srv-text, .itl-srv-tui-main");
        if (scroller && model.kind === "text") scroller.scrollTop = scroller.scrollHeight;
        const focusEl = stage.querySelector(".itl-srv-w.is-focus");
        if (focusEl?.scrollIntoView && model.kind === "tui") focusEl.scrollIntoView({block: "nearest"});
        if (hadFocus) stage.focus({preventScroll: true});
    }

    d.on(stage, "keydown", evt => {
        if (term || evt.target !== stage) return;                  // terminal öz klaviaturasını idarə edir
        if (evt.key === "F6") { stage.blur(); return; }
        if (evt.ctrlKey || evt.metaKey || evt.altKey) return;
        let action = null;
        if (/^F\d{1,2}$/.test(evt.key)) action = {key: evt.key.toLowerCase()};
        else if (evt.key === "Tab") action = {key: evt.shiftKey ? "btab" : "tab"};
        else if (KEYMAP[evt.key]) action = {key: KEYMAP[evt.key]};
        else if (evt.key.length === 1) action = {text: evt.key};
        if (!action) return;
        evt.preventDefault();
        // mətn sahəsində «+», «-», boşluq hərf kimi yazılır — mühərrik özü ayırır; əvvəlcə düymə kimi sınanır
        if (!lab.server.input(devId, action) && action.key && evt.key.length === 1) lab.server.input(devId, {text: evt.key});
        paint();
    });
    d.on(stage, "mousedown", () => { if (!term) stage.focus({preventScroll: true}); });
    paint();
    return {
        el: root,
        refresh: paint,
        focus() { if (term) term.focus(); else stage.focus({preventScroll: true}); },
        dispose() { closeTerm(); d.dispose(); root.remove(); },
    };
}
