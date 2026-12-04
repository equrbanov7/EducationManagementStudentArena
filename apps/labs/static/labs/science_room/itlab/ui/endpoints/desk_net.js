// İT laboratoriyası — iş masası tətbiqi «Şəbəkə parametrləri»: adapterlər, DHCP ↔ statik forma, Wi‑Fi şəbəkələri.
import {h, clear} from "../dom.js";
import {btn, ico, wifiIco, toggle, field, badge, dot} from "./widgets.js";
import {ipForm} from "./netform.js";

const WHY = {
    "link-down": "Şəbəkə kabeli taxılmayıb", "port-shutdown": "Qarşı port söndürülüb", "wifi-down": "Qoşulmayıb", "power-off": "Qarşı cihaz sönülüdür",
    "no-profile": "Şəbəkə seçilməyib", "radio-off": "Wi‑Fi söndürülüb",
};

function adapterState(info) {
    if (!info.up) return {kind: "off", text: WHY[info.reason] || "Qoşulmayıb"};
    if (!info.ip) return {kind: "warn", text: "IP ünvan yoxdur"};
    if (info.apipa) return {kind: "warn", text: "Məhdud bağlantı (APIPA)"};
    return {kind: "ok", text: info.kind === "wifi" ? `Qoşulub: ${info.ssid}` : "Qoşulub"};
}

/** Wi‑Fi şəbəkələrinin siyahısı (parol sorğusu ilə). → {el, refresh()} */
export function wifiList(ui, devId) {
    const {lab} = ui;
    let openSsid = null, error = "", busy = "", sig = "";
    const el = h("div", {class: "itl-ep-wifi-list"});
    const pass = field("Şəbəkə açarı (parol)", {type: "password", onEnter: () => connect(openSsid, pass.value())});

    function connect(ssid, psk) {
        busy = ssid; error = ""; paint();
        setTimeout(() => {
            const res = lab.pc.wifiConnect(devId, ssid, psk);
            busy = "";
            if (!res.ok) { error = res.detail || "Qoşulmaq alınmadı."; openSsid = ssid; }
            else { openSsid = null; pass.set(""); ui.toast?.(`«${ssid}» şəbəkəsinə qoşuldu`, "ok"); ui.flag?.("pc:wifi"); }
            if (el.isConnected) paint();
        }, 900);
    }

    function paint() {
        const state = lab.pc.wifiState(devId);
        const nets = state.enabled === false ? [] : lab.pc.wifiScan(devId);
        clear(el);
        const sw = toggle("Wi‑Fi", state.enabled !== false, on => { lab.pc.wifiRadio(devId, on); paint(); });
        el.append(h("div", {class: "itl-ep-wifi-head"}, sw.el, btn("", () => paint(), {icon: "reload", title: "Şəbəkələri yenilə", kind: "ghost", small: true})));
        if (state.enabled === false) { el.append(h("p", {class: "itl-ep-empty"}, "Wi‑Fi söndürülüb.")); return; }
        if (state.ssid && !state.associated && !nets.some(n => n.ssid === state.ssid)) {
            el.append(h("p", {class: "itl-ep-note is-warn"}, ico("warn", {size: 15}), `«${state.ssid}»: ${state.detail || "şəbəkə görünmür."}`));
        }
        if (!nets.length) { el.append(h("p", {class: "itl-ep-empty"}, wifiIco(0, {size: 22}), "Yaxınlıqda Wi‑Fi şəbəkəsi tapılmadı. Giriş nöqtəsi (AP) işləyirmi və SSID yaradılıbmı?")); return; }
        const list = h("ul", {class: "itl-ep-rows", role: "list"});
        for (const net of nets) {
            const isOpen = openSsid === net.ssid;
            const row = h("li", {class: ["itl-ep-rowitem is-wifi", net.connected && "is-on", isOpen && "is-open"]},
                h("button", {type: "button", class: "itl-ep-wifi-row", "aria-expanded": String(isOpen),
                    onClick: () => { openSsid = isOpen ? null : net.ssid; error = ""; paint(); if (!isOpen && net.security === "wpa2" && !net.connected) pass.input.focus(); }},
                wifiIco(net.bars, {size: 22, lock: net.security === "wpa2"}),
                h("span", {class: "itl-ep-rowmain"}, h("strong", {}, net.ssid),
                    h("small", {}, net.connected ? "Qoşulub, təhlükəsiz" : net.security === "wpa2" ? "Qorunur (WPA2)" : "Açıq şəbəkə — parolsuz")),
                net.connected && badge("Qoşulub", "ok")));
            if (isOpen) {
                const box = h("div", {class: "itl-ep-wifi-box"});
                if (busy === net.ssid) box.append(h("p", {class: "itl-ep-busy"}, h("span", {class: "itl-ep-spin"}), "Qoşulur…"));
                else if (net.connected) {
                    box.append(h("dl", {class: "itl-ep-kv"}, h("dt", {}, "Siqnal"), h("dd", {}, `${net.dbm} dBm`), h("dt", {}, "Diapazon"), h("dd", {}, net.band === "2.4" ? "2,4 GHz" : net.band === "5" ? "5 GHz" : "2,4 / 5 GHz"),
                        h("dt", {}, "Giriş nöqtəsi"), h("dd", {}, net.apName)),
                    h("div", {class: "itl-ep-actions"}, btn("Ayır", () => { lab.pc.wifiDisconnect(devId); openSsid = null; paint(); }, {kind: "ghost"})));
                } else {
                    if (net.security === "wpa2") { pass.error(error); box.append(pass.el); }
                    else {
                        box.append(h("p", {class: "itl-ep-note is-warn"}, ico("unlock", {size: 15}), "Açıq şəbəkə: məlumat şifrələnmir."));
                        if (error) box.append(h("p", {class: "itl-ep-note is-err"}, error));
                    }
                    box.append(h("div", {class: "itl-ep-actions"}, btn("Qoşul", () => connect(net.ssid, net.security === "wpa2" ? pass.input.value : ""), {kind: "primary", icon: "check"})));
                }
                row.append(box);
            }
            list.append(row);
        }
        el.append(list);
    }
    const signature = () => JSON.stringify([lab.pc.wifiState(devId), lab.pc.wifiScan(devId).map(n => [n.ssid, n.security, n.connected, n.bars])]);
    paint();
    sig = signature();
    return {el, refresh() { const next = signature(); if (next === sig || busy || el.contains(document.activeElement)) return; sig = next; paint(); }};
}

export function netApp(ui, dev) {
    return {
        id: "net", title: "Şəbəkə parametrləri", icon: "gear", w: 640, h: 420,
        render(body) {
            const {lab} = ui;
            if (!lab.pc) { body.append(h("p", {class: "itl-ep-empty"}, "Şəbəkə modulu qoşulmayıb.")); return {}; }
            let selected = lab.pc.adapters(dev.id)[0]?.id || null;
            let form = null, wifi = null;
            const side = h("div", {class: "itl-ep-net-side", role: "tablist", "aria-orientation": "vertical"});
            const main = h("div", {class: "itl-ep-net-main"});
            body.append(h("div", {class: "itl-ep-net"}, side, main));
            const statusEl = h("div", {class: "itl-ep-net-status"});

            function paintSide() {
                clear(side);
                for (const info of lab.pc.adapters(dev.id)) {
                    const st = adapterState(info);
                    side.append(h("button", {type: "button", role: "tab", class: ["itl-ep-net-adapter", info.id === selected && "is-on"], "aria-selected": String(info.id === selected),
                        onClick: () => { if (selected !== info.id) { selected = info.id; paintMain(); paintSide(); } }},
                    info.kind === "wifi" ? wifiIco(info.up ? 3 : 0, {size: 24}) : ico("eth", {size: 24}),
                    h("span", {class: "itl-ep-rowmain"}, h("strong", {}, info.label), h("small", {class: `is-${st.kind}`}, st.text))));
                }
            }
            function paintStatus() {
                const info = lab.pc.adapters(dev.id).find(a => a.id === selected);
                clear(statusEl);
                if (!info) return;
                const st = adapterState(info);
                statusEl.append(dot(st.kind), h("div", {class: "itl-ep-rowmain"}, h("strong", {}, st.text),
                    h("small", {}, `${info.kind === "wifi" ? "Simsiz adapter" : `Ethernet · ${info.up ? (info.speed >= 1000 ? info.speed / 1000 + " Gbit/s" : info.speed + " Mbit/s") : "bağlantı yoxdur"}`} · MAC ${String(info.mac).replace(/:/g, "-")}`)));
                if (info.up && info.ip) statusEl.append(h("span", {class: "itl-ep-net-ip is-mono"}, `${info.ip}/${info.prefix}`));
            }
            function paintMain() {
                clear(main);
                const info = lab.pc.adapters(dev.id).find(a => a.id === selected);
                if (!info) { main.append(h("p", {class: "itl-ep-empty"}, "Adapter yoxdur.")); return; }
                paintStatus();
                main.append(h("h3", {}, info.label), statusEl);
                wifi = null;
                if (info.kind === "wifi") { wifi = wifiList(ui, dev.id); main.append(h("h4", {}, "Şəbəkələr"), wifi.el); }
                form = ipForm(ui, dev.id, info.id);
                main.append(h("h4", {}, "IP parametrləri"), form.el);
            }
            paintSide();
            paintMain();
            let sig = JSON.stringify(lab.pc.adapters(dev.id));
            return {refresh() {
                const next = JSON.stringify(lab.pc.adapters(dev.id));
                if (next !== sig) { sig = next; paintSide(); paintStatus(); }
                wifi?.refresh(); form?.refresh();
            }};
        },
    };
}
