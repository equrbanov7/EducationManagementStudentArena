// İT laboratoriyası — şəbəkə cihazlarının «CLI» tabı (marşrutlaşdırıcı, kommutator, L3 kommutator, firewall).
// Tab konsol portuna birbaşa qoşulma kimi işləyir; cihaz söndürülübsə ekran qaranlıqdır — real konsol kimi heç nə yazmır.
import {deviceUp} from "../sim/world.js";
import {clear, h} from "./dom.js";
import {createTerminal} from "./terminal.js";

const NOS_KINDS = new Set(["router", "switch", "l3switch", "firewall"]);

function renderCli(ui, container, dev) {
    const lab = ui.lab;
    const devId = dev.id;
    const note = h("p", {class: "itl-cli-note"},
        h("span", {class: "itl-cli-plug", "aria-hidden": "true"}),
        h("span", null, "Konsol portu ilə qoşulmusunuz"),
        h("span", {class: "itl-cli-serial"}, "9600 baud · 8N1"));
    const body = h("div", {class: "itl-cli-body"});
    const off = h("div", {class: "itl-cli-off", role: "status"},
        h("span", {class: "itl-cli-off-title"}, "Cihaz söndürülüb"),
        h("span", {class: "itl-cli-off-hint"}, "Konsolda heç nə görünmür. Qida kabelini yoxlayın və güc düyməsini basın — cihaz yüklənəndə əmr sətri açılacaq."));
    const wrap = h("div", {class: "itl-cli"}, note, body);
    container.append(wrap);

    let term = null;
    let session = null;
    let wasOff = false;
    let devRef = null;                                        // dünya yenidən yüklənəndə cihaz obyekti dəyişir

    const title = current => `${current.cfg?.hostname || current.name} — konsol`;

    function open(current) {
        lab.nos?.ensureStartup?.(devId);
        session = lab.cli(devId);
        if (!session) return;
        devRef = current;
        clear(body);
        term = createTerminal(body, session, {title: title(current), restore: !wasOff, onExec: () => ui.flag?.("cli")});
        wasOff = false;
    }

    function close() {
        term?.dispose();
        term = null;
        session = null;
        wasOff = true;
        clear(body);
        body.append(off);
    }

    function refresh() {
        const current = lab.dev(devId);
        if (!current) { if (term) close(); return; }
        const up = deviceUp(current);
        wrap.classList.toggle("is-off", !up);
        if (!up) { if (term || !body.firstChild) close(); return; }
        if (!term) { open(current); return; }
        if (current !== devRef) {                             // dünya yenidən yüklənib (saxlamadan bərpa) → yeni sessiya
            const live = lab.cli(devId);
            if (!live) { close(); return; }
            devRef = current;
            session = live;
            term.setSession(session);
        }
        term.setTitle(title(current));
        let lines = [];
        try { lines = session.poll?.() || []; } catch (err) { lines = []; }
        if (lines.length) term.print(lines);
    }

    refresh();
    return {
        refresh,
        focus() { term?.focus(); },
        dispose() { term?.dispose(); term = null; wrap.remove(); },
    };
}

export function installUi(ui) {
    ui.registerDeviceTab({
        id: "cli", title: "CLI", order: 30,
        match: dev => NOS_KINDS.has(dev?.kind),
        render: (container, dev) => renderCli(ui, container, dev),
    });
}
