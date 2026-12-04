// İT laboratoriyası — «AP paneli» (Wi‑Fi giriş nöqtəsinin veb interfeysi) və printerin kiçik vəziyyət paneli.
// SSID-lər müqavilə açarı `cfg.ssids`-ə yazılır (lab.pc.ap.*); müştərilər mühərrikin `wifiClients`-indən gəlir.
import {h, clear, disposer} from "../dom.js";
import {btn, ico, wifiIco, field, segmented, toggle, listbox, badge, dot, table, clockOf} from "./widgets.js";
import {ipForm} from "./netform.js";
import {deviceUp} from "../../sim/world.js";

const BAND = {"2.4": "2,4 GHz", "5": "5 GHz", dual: "2,4 + 5 GHz"};
const memory = new WeakMap();
function panelState(lab, devId) {
    if (!memory.has(lab)) memory.set(lab, new Map());
    const map = memory.get(lab);
    if (!map.has(devId)) map.set(devId, {section: "wifi", form: null});
    return map.get(devId);
}

export function renderApAdmin(ui, container, dev, {embedded = false} = {}) {
    const {lab} = ui;
    const d = disposer();
    const ps = panelState(lab, dev.id);
    let net = null, lastSig = "";
    const SECTIONS = [{id: "wifi", title: "Simsiz şəbəkələr", icon: "globe"}, {id: "clients", title: "Müştərilər", icon: "users"}, {id: "radio", title: "Radio", icon: "trunk"}, {id: "net", title: "Şəbəkə", icon: "eth"}];
    const head = h("header", {class: "itl-ep-adm-head"});
    const nav = h("nav", {class: "itl-ep-adm-nav", "aria-label": "AP bölmələri"});
    const main = h("div", {class: "itl-ep-adm-main"});
    const root = h("div", {class: ["itl-ep-adm is-ap", embedded && "is-embedded"]}, head, h("div", {class: "itl-ep-adm-cols"}, nav, main));
    container.append(root);

    const uplink = () => dev.ports.find(p => p.media === "rj45");
    const poe = () => lab.voice?.poe?.source(dev.id) || {ok: deviceUp(dev), detail: ""};

    function ssidForm() {
        const cur = ps.form.index !== null ? dev.cfg.ssids[ps.form.index] : null;
        const f = {
            name: field("Şəbəkə adı (SSID)", {value: cur?.name ?? "", placeholder: "məs. Ofis-WiFi", maxLength: 32}),
            psk: field("Şəbəkə açarı (WPA2 parolu)", {value: cur?.psk ?? "", mono: true, hint: "8–63 simvol"}),
            vlan: field("VLAN", {value: String(cur?.vlan ?? 1), mono: true, width: "s", maxLength: 4, hint: "bu SSID-nin trafiki hansı VLAN-a düşür"}),
        };
        const sec = segmented([{value: "wpa2", label: "WPA2 (parollu)", icon: "lock"}, {value: "open", label: "Açıq", icon: "unlock"}], cur?.security ?? "wpa2",
            v => { f.psk.el.hidden = v !== "wpa2"; }, {label: "Təhlükəsizlik"});
        f.psk.el.hidden = sec.value() !== "wpa2";
        const band = segmented([{value: "dual", label: "2,4 + 5 GHz"}, {value: "5", label: "5 GHz"}, {value: "2.4", label: "2,4 GHz"}], cur?.band ?? "dual", null, {label: "Diapazon"});
        const isolate = toggle("Qonaq izolyasiyası", !!cur?.isolate, null, {hint: "müştərilər bir-birini görmür, yalnız internetə çıxır"});
        const hidden = toggle("SSID-ni gizlət", !!cur?.hidden, null, {hint: "şəbəkə siyahıda görünmür, adı əl ilə yazılır"});
        const save = () => {
            for (const x of Object.values(f)) x.error("");
            const res = lab.pc.ap.setSsid(dev.id, {name: f.name.value(), security: sec.value(), psk: f.psk.input.value, vlan: Number(f.vlan.value()), band: band.value(),
                isolate: isolate.value(), hidden: hidden.value()}, ps.form.index);
            if (!res.ok) { const t = f[res.field] || f.name; t.error(res.error); t.input.focus(); return; }
            ps.form = null;
            ui.toast?.(`SSID «${res.ssid.name}» yadda saxlandı`, "ok");
            ui.flag?.("ap:ssid");
            paint();
        };
        for (const x of Object.values(f)) x.input.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); save(); } });
        setTimeout(() => f.name.input.focus(), 0);
        return h("div", {class: "itl-ep-card is-form"}, h("h4", {}, cur ? `SSID-ni dəyiş: ${cur.name}` : "Yeni simsiz şəbəkə"),
            h("div", {class: "itl-ep-formgrid"}, f.name.el, h("div", {class: "itl-ep-field"}, h("span", {class: "itl-ep-label"}, "Təhlükəsizlik"), sec.el), f.psk.el, f.vlan.el,
                h("div", {class: "itl-ep-field"}, h("span", {class: "itl-ep-label"}, "Diapazon"), band.el)),
            isolate.el, hidden.el,
            h("div", {class: "itl-ep-actions"}, btn("Yadda saxla", save, {kind: "primary", icon: "check"}), btn("Ləğv et", () => { ps.form = null; paint(); }, {kind: "ghost"})));
    }

    function viewWifi() {
        const ssids = dev.cfg.ssids || [];
        const clients = lab.pc.ap.clients(dev.id);
        main.append(h("div", {class: "itl-ep-sechead"}, h("h3", {}, "Simsiz şəbəkələr (SSID)"),
            btn("Yeni SSID", () => { ps.form = {index: null}; paint(); }, {icon: "plus", kind: "primary", small: true, disabled: ssids.length >= 8})));
        if (ps.form) main.append(ssidForm());
        if (!ssids.length && !ps.form) main.append(h("p", {class: "itl-ep-empty"}, wifiIco(0, {size: 22}), "Hələ heç bir şəbəkə yayımlanmır. «Yeni SSID» ilə şəbəkə yaradın — sonra noutbuk onu siyahıda görəcək."));
        main.append(h("div", {class: "itl-ep-ssids"}, ssids.map((s, i) => h("div", {class: "itl-ep-card is-ssid"},
            wifiIco(4, {size: 26, lock: s.security === "wpa2"}),
            h("div", {class: "itl-ep-rowmain"}, h("strong", {}, s.name), h("small", {}, `${s.security === "wpa2" ? "WPA2‑Personal" : "Açıq (şifrəsiz)"} · ${BAND[s.band] || BAND.dual}`)),
            badge(`VLAN ${s.vlan ?? 1}`), s.isolate ? badge("izolyasiya", "warn") : null, s.hidden ? badge("gizli") : null,
            badge(`${clients.filter(c => c.ssid === s.name).length} müştəri`, clients.some(c => c.ssid === s.name) ? "ok" : ""),
            h("span", {class: "itl-ep-rowacts"}, btn("", () => { ps.form = {index: i}; paint(); }, {icon: "edit", title: "Dəyiş", kind: "ghost", small: true}),
                btn("", () => { lab.pc.ap.removeSsid(dev.id, i); ps.form = null; paint(); }, {icon: "trash", title: "Sil", kind: "ghost", small: true}))))));
        if (ssids.some(s => (s.vlan ?? 1) !== (dev.cfg.nativeVlan ?? 1))) {
            main.append(h("p", {class: "itl-ep-note"}, ico("info", {size: 15}), "VLAN-lı SSID-lər üçün AP-nin qoşulduğu kommutator portu trunk olmalı və bu VLAN-ları buraxmalıdır."));
        }
    }
    function viewClients() {
        const clients = lab.pc.ap.clients(dev.id);
        main.append(h("h3", {}, `Qoşulmuş müştərilər (${clients.length})`), table(["Cihaz", "SSID", "IP ünvan", "MAC", "Siqnal"], clients.map(c => [c.name, c.ssid,
            h("span", {class: "is-mono"}, c.ip || "—"), h("span", {class: "is-mono"}, String(c.mac).replace(/:/g, "-")), h("span", {class: "itl-ep-state"}, wifiIco(c.bars, {size: 16}), `${c.dbm} dBm`)]),
        {empty: "Heç bir müştəri qoşulmayıb."}));
    }
    function viewRadio() {
        const r = {ch24: "auto", ch5: "auto", power: "auto", width: "80", ...(dev.cfg.radio || {})};
        const ch = (key, list, label) => h("div", {class: "itl-ep-field"}, h("span", {class: "itl-ep-label"}, label),
            listbox([{value: "auto", label: "Avtomatik"}, ...list.map(c => ({value: String(c), label: `Kanal ${c}`}))], String(r[key]), v => lab.pc.ap.setRadio(dev.id, {[key]: v}), {label}).el);
        main.append(h("h3", {}, "Radio parametrləri"), h("div", {class: "itl-ep-formgrid"}, ch("ch24", [1, 6, 11], "2,4 GHz kanalı"), ch("ch5", [36, 40, 44, 48, 149, 153], "5 GHz kanalı"),
            h("div", {class: "itl-ep-field"}, h("span", {class: "itl-ep-label"}, "Ötürmə gücü"),
                segmented([{value: "auto", label: "Avto"}, {value: "low", label: "Aşağı"}, {value: "high", label: "Yüksək"}], r.power, v => lab.pc.ap.setRadio(dev.id, {power: v}), {label: "Ötürmə gücü"}).el)),
        h("p", {class: "itl-ep-hint"}, "2,4 GHz-də bir-birini örtməyən kanallar: 1, 6, 11. Qonşu AP-lər fərqli kanalda işləməlidir."));
    }

    function paint() {
        const up = deviceUp(dev), p = poe(), port = uplink();
        clear(head);
        head.append(h("span", {class: "itl-ep-adm-logo", "aria-hidden": "true"}, wifiIco(4, {size: 18})),
            h("div", {class: "itl-ep-adm-title"}, h("strong", {}, "AP‑AC"), h("small", {}, `${dev.cfg?.hostname || dev.name} · giriş nöqtəsi`)),
            h("span", {class: "itl-ep-adm-user"}, dot(up ? "ok" : "off"), up ? `İşləyir${port?.l3?.ip ? " · " + port.l3.ip : ""}` : "Sönülüdür"));
        clear(nav);
        for (const sec of SECTIONS) {
            const on = sec.id === ps.section;
            nav.append(h("button", {type: "button", class: ["itl-ep-adm-navbtn", on && "is-on"], "aria-current": on ? "page" : null, onClick: () => { ps.section = sec.id; ps.form = null; paint(); }},
                ico(sec.icon, {size: 16}), h("span", {}, sec.title)));
        }
        clear(main);
        net = null;
        root.classList.toggle("is-down", !up);
        if (!up) { main.append(h("p", {class: "itl-ep-empty"}, ico("bolt", {size: 22}), `Giriş nöqtəsi sönülüdür. ${p.detail || ""}`)); lastSig = sig(); return; }
        if (!lab.pc) { main.append(h("p", {class: "itl-ep-empty"}, "Şəbəkə modulu qoşulmayıb.")); return; }
        if (ps.section === "wifi") viewWifi();
        else if (ps.section === "clients") viewClients();
        else if (ps.section === "radio") viewRadio();
        else {
            net = ipForm(ui, dev.id, port?.id, {apipaNote: false});
            main.append(h("h3", {}, "İdarəetmə ünvanı"), h("dl", {class: "itl-ep-kv"}, h("dt", {}, "Qida"), h("dd", {}, p.detail || "—"), h("dt", {}, "MAC"), h("dd", {class: "is-mono"}, String(port?.mac || "").replace(/:/g, "-"))), net.el);
        }
        lastSig = sig();
    }
    const sig = () => JSON.stringify([deviceUp(dev), dev.cfg.ssids, dev.cfg.radio, lab.pc ? lab.pc.ap.clients(dev.id) : 0, uplink()?.l3]);
    paint();
    return {
        refresh() {
            if (ps.section === "net" && deviceUp(dev)) { net?.refresh(); if (sig() === lastSig) return; }
            if (sig() === lastSig || (main.contains(document.activeElement) && document.activeElement.matches("input"))) return;
            paint();
        },
        dispose() { d.dispose(); root.remove(); },
    };
}

/** Printerin kiçik paneli: vəziyyət, IP, sayğac, çap növbəsi, sınaq səhifəsi. */
export function renderPrinter(ui, container, dev, {embedded = false} = {}) {
    const {lab} = ui;
    let net = null, lastSig = "";
    const top = h("div", {class: "itl-ep-prn-top"});
    const jobs = h("div", {class: "itl-ep-prn-jobs"});
    const netBox = h("div", {});
    const root = h("div", {class: ["itl-ep-adm is-printer", embedded && "is-embedded"]}, h("div", {class: "itl-ep-adm-main"}, top, jobs, netBox));
    container.append(root);
    const port = dev.ports.find(p => p.l3);
    const sig = () => JSON.stringify([deviceUp(dev), port?.l3, dev.cfg.jobs?.length, dev.cfg.pageCount]);
    function paint() {
        const up = deviceUp(dev);
        clear(top); clear(jobs);
        top.append(h("div", {class: "itl-ep-prn-face"}, ico("printer", {size: 40}), h("div", {class: "itl-ep-prn-lcd"}, up ? (port?.l3?.ip ? "Hazırdır" : "Şəbəkə yoxdur") : "")),
            h("div", {class: "itl-ep-rowmain"}, h("strong", {}, dev.cfg?.hostname || dev.name), h("small", {}, up ? `Şəbəkə printeri · ${port?.l3?.ip || "IP ünvan yoxdur"}` : "Sönülüdür"),
                h("div", {class: "itl-ep-toner"}, ["Q", "M", "S", "Y"].map((c, i) => h("span", {class: `is-c${i}`, title: "Toner"}, h("i", {vars: {"--lvl": `${[72, 48, 61, 35][i]}%`}}), c)))),
            h("div", {class: "itl-ep-prn-count"}, h("strong", {}, String(dev.cfg.pageCount || 1240)), h("small", {}, "çap olunmuş səhifə")),
            btn("Sınaq səhifəsi", () => { const r = lab.pc?.printTest(dev.id); ui.toast?.(r?.ok ? "Sınaq səhifəsi çap olundu" : r?.detail || "Çap alınmadı", r?.ok ? "ok" : "err"); }, {kind: "primary", icon: "printer", disabled: !up}));
        const list = [...(dev.cfg.jobs || [])].reverse().slice(0, 6);
        jobs.append(h("h3", {}, "Son çap işləri"), table(["Vaxt", "Sənəd", "Kimdən", "Səhifə"], list.map(j => [clockOf({clock: j.t}).time, j.name, j.from === "panel" ? "Panel" : j.from, String(j.pages)]), {empty: "Hələ heç nə çap olunmayıb.", cls: "is-dense"}));
        lastSig = sig();
    }
    paint();
    if (lab.pc && port) { net = ipForm(ui, dev.id, port.id, {apipaNote: false}); netBox.append(h("h3", {}, "Şəbəkə"), net.el); }
    return {refresh() { net?.refresh(); if (sig() !== lastSig) paint(); }, dispose() { root.remove(); }};
}
