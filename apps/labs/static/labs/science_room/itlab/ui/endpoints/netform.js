// İT laboratoriyası — hostun IP parametrləri forması (DHCP ↔ statik). Kompüterin «Şəbəkə parametrləri»,
// AP, printer və ATS panelləri eyni formanı işlədir. Yazı `lab.pc.setStatic / setDhcp` ilə gedir.
import {h, clear} from "../dom.js";
import {segmented, field, btn, ico} from "./widgets.js";

const REASON = {
    "link-down": "Şəbəkə bağlantısı yoxdur — əvvəlcə kabeli (və ya Wi‑Fi-ı) qoşun.",
    "no-dhcp": "DHCP server cavab vermədi.", "dhcp-no-server": "DHCP server cavab vermədi — bu şəbəkədə DHCP server də, relay də yoxdur.",
    "dhcp-pool-empty": "DHCP serverin hovuzunda boş ünvan qalmayıb.", "no-engine": "Şəbəkə mühərriki qoşulmayıb.",
};

/** → {el, refresh()} */
export function ipForm(ui, devId, portId, {apipaNote = true} = {}) {
    const {lab} = ui;
    const info = () => lab.pc?.adapters(devId).find(a => a.id === portId) || null;
    let mode = info()?.dhcp ? "dhcp" : "static";
    let dirty = false, busy = false, note = null;
    const el = h("div", {class: "itl-ep-ipform"});
    const pane = h("div", {class: "itl-ep-ipform-pane"});
    const seg = segmented([{value: "dhcp", label: "Avtomatik (DHCP)"}, {value: "static", label: "Əl ilə (statik)"}], mode, v => {
        mode = v; dirty = v === "static"; note = null;
        if (v === "dhcp" && !info()?.dhcp) runDhcp();
        else paint();
    }, {label: "IP təyinatı"});
    const f = {
        ip: field("IP ünvan", {mono: true, placeholder: "192.168.10.25", onInput: () => { dirty = true; }, onEnter: save}),
        mask: field("Alt şəbəkə maskası", {mono: true, placeholder: "255.255.255.0", onInput: () => { dirty = true; }, onEnter: save}),
        gateway: field("Şlüz (default gateway)", {mono: true, placeholder: "192.168.10.1", onInput: () => { dirty = true; }, onEnter: save}),
        dns1: field("Əsas DNS", {mono: true, placeholder: "192.168.10.5", onInput: () => { dirty = true; }, onEnter: save}),
        dns2: field("Əlavə DNS", {mono: true, placeholder: "ixtiyari", onInput: () => { dirty = true; }, onEnter: save}),
    };

    function fill() {
        const i = info();
        if (!i) return;
        const fixed = i.ip && !i.apipa;
        f.ip.set(fixed ? i.ip : "");
        f.mask.set(fixed ? i.mask : "255.255.255.0");
        f.gateway.set(fixed ? i.gateway : "");
        f.dns1.set(fixed ? i.dns[0] || "" : "");
        f.dns2.set(fixed ? i.dns[1] || "" : "");
        for (const x of Object.values(f)) x.error("");
    }

    function runDhcp() {
        busy = true; note = null; paint();
        setTimeout(() => {
            busy = false;
            const res = lab.pc.setDhcp(devId, {port: portId});
            note = res.ok ? {kind: "ok", text: `DHCP-dən ünvan alındı: ${res.lease.ip}`}
                : {kind: "warn", text: (REASON[res.reason] || "DHCP-dən ünvan alınmadı.") + (res.apipa && apipaNote ? ` Avtomatik ünvan verildi: ${res.apipa} (APIPA) — bu ünvanla yalnız eyni kabeldəki cihazlar görünür.` : "")};
            if (el.isConnected) paint();
        }, 650);
    }

    function save() {
        for (const x of Object.values(f)) x.error("");
        const res = lab.pc.setStatic(devId, {port: portId, ip: f.ip.value(), mask: f.mask.value() || "255.255.255.0", gateway: f.gateway.value(),
            dns: [f.dns1.value(), f.dns2.value()].filter(Boolean)});
        if (!res.ok) {
            const target = res.field === "dns" ? f.dns1 : f[res.field] || f.ip;
            target.error(res.error);
            target.input.focus();
            note = null;
        } else {
            dirty = false;
            note = {kind: "ok", text: "Parametrlər yadda saxlandı."};
            ui.toast?.("Şəbəkə parametrləri yadda saxlandı", "ok");
        }
        paintNote();
    }

    const noteEl = h("p", {class: "itl-ep-note", role: "status"});
    function paintNote() {
        noteEl.hidden = !note;
        noteEl.className = `itl-ep-note${note ? " is-" + note.kind : ""}`;
        clear(noteEl);
        if (note) noteEl.append(ico(note.kind === "ok" ? "check" : "warn", {size: 15}), note.text);
    }

    function paint() {
        const i = info();
        clear(pane);
        if (!lab.pc || !i) { pane.append(h("p", {class: "itl-ep-empty"}, "Şəbəkə adapteri tapılmadı.")); return; }
        if (seg.value() !== mode) seg.set(mode);
        if (mode === "dhcp") {
            if (busy) pane.append(h("p", {class: "itl-ep-busy"}, h("span", {class: "itl-ep-spin"}), "DHCP serverdən ünvan istənilir…"));
            else {
                const rows = [["IP ünvan", i.ip || "—"], ["Alt şəbəkə maskası", i.mask || "—"], ["Şlüz", i.gateway || "—"], ["DNS", i.dns.join(", ") || "—"],
                    ["DHCP server", i.dhcpServer || "—"]];
                pane.append(h("dl", {class: "itl-ep-kv"}, rows.map(([k, v]) => [h("dt", {}, k), h("dd", {class: "is-mono"}, v)])));
                if (i.apipa && !note) pane.append(h("p", {class: "itl-ep-note is-warn"}, ico("warn", {size: 15}), "DHCP server cavab vermir — kompüter özünə 169.254.x.x (APIPA) ünvanı götürüb."));
                pane.append(h("div", {class: "itl-ep-actions"},
                    btn("Yenilə (renew)", runDhcp, {icon: "reload", kind: "primary"}),
                    btn("Burax (release)", () => { lab.pc.release(devId, portId); note = {kind: "ok", text: "Ünvan buraxıldı."}; paint(); }, {kind: "ghost"})));
            }
        } else {
            if (!dirty) fill();
            pane.append(h("div", {class: "itl-ep-formgrid"}, f.ip.el, f.mask.el, f.gateway.el, f.dns1.el, f.dns2.el),
                h("div", {class: "itl-ep-actions"}, btn("Yadda saxla", save, {icon: "check", kind: "primary"})));
        }
        pane.append(noteEl);
        paintNote();
    }

    el.append(h("div", {class: "itl-ep-ipform-head"}, h("span", {class: "itl-ep-label"}, "IP təyinatı"), seg.el), pane);
    paint();
    return {
        el,
        refresh() {
            if (busy) return;
            const i = info();
            if (i && !dirty && (i.dhcp ? "dhcp" : "static") !== mode) mode = i.dhcp ? "dhcp" : "static";
            if (mode === "static" && el.contains(document.activeElement)) return;      // yazı zamanı sahələrə toxunmuruq
            paint();
        },
    };
}
