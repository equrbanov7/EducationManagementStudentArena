// İT laboratoriyası — «ATS paneli»: IP‑ATS-in veb idarəetmə interfeysi (cihaz tabı və brauzer səhifəsi kimi açılır).
// Dəyişikliklər qaralamada toplanır, yuxarıda «Tətbiq et» zolağı çıxır — yalnız tətbiqdən sonra ATS-ə yazılır.
import {h, clear, disposer} from "../dom.js";
import {btn, ico, dot} from "./widgets.js";
import {ipForm} from "./netform.js";
import {viewDashboard, viewExtensions, viewGroups, viewTrunks, viewDialplan, viewCdr} from "./pbx_views.js";
import {deviceUp} from "../../sim/world.js";

const SECTIONS = [
    {id: "dash", title: "İdarə paneli", icon: "dash", view: viewDashboard, live: true},
    {id: "ext", title: "Daxili nömrələr", icon: "user", view: viewExtensions},
    {id: "groups", title: "Zəng qrupları", icon: "users", view: viewGroups},
    {id: "trunks", title: "Şəhər xətləri", icon: "trunk", view: viewTrunks},
    {id: "dialplan", title: "Yığım planı", icon: "route", view: viewDialplan},
    {id: "cdr", title: "Zəng jurnalı", icon: "list", view: viewCdr, live: true},
    {id: "net", title: "Şəbəkə", icon: "eth"},
];

const memory = new WeakMap();        // lab → Map(devId → {section, draft, dirty})
function panelState(lab, devId) {
    if (!memory.has(lab)) memory.set(lab, new Map());
    const map = memory.get(lab);
    if (!map.has(devId)) map.set(devId, {section: "dash", draft: null, dirty: false});
    return map.get(devId);
}

export function renderPbxAdmin(ui, container, dev, {embedded = false} = {}) {
    const {lab} = ui;
    const d = disposer();
    const ps = panelState(lab, dev.id);
    let applying = false, notice = null, net = null, lastLive = "", timer = null;

    const nav = h("nav", {class: "itl-ep-adm-nav", "aria-label": "ATS bölmələri"});
    const main = h("div", {class: "itl-ep-adm-main"});
    const banner = h("div", {class: "itl-ep-adm-banner", role: "status"});
    const head = h("header", {class: "itl-ep-adm-head"});
    const root = h("div", {class: ["itl-ep-adm is-pbx", embedded && "is-embedded"]}, head, banner, h("div", {class: "itl-ep-adm-cols"}, nav, main));
    container.append(root);

    const liveCfg = () => lab.voice.pbx.config(dev.id);
    const cfg = () => (ps.dirty && ps.draft ? ps.draft : liveCfg());
    function edit(fn) {
        if (!ps.dirty || !ps.draft) ps.draft = liveCfg();
        fn(ps.draft);
        ps.dirty = true;
        notice = null;
        paint();
    }

    function apply() {
        if (applying) return;
        applying = true; notice = null;
        paintBanner();
        timer = setTimeout(() => {
            timer = null; applying = false;
            const res = lab.voice.pbx.apply(dev.id, ps.draft);
            if (res.ok) { ps.dirty = false; ps.draft = null; notice = {kind: "ok", text: "Konfiqurasiya tətbiq olundu — ATS yenidən yükləndi."}; ui.flag?.("pbx:apply"); }
            else { notice = {kind: "err", text: res.error || "Konfiqurasiya tətbiq olunmadı."}; if (res.section) ps.section = res.section; }
            if (root.isConnected) paint();
        }, 1100);
    }

    function paintBanner() {
        clear(banner);
        banner.className = "itl-ep-adm-banner";
        if (applying) { banner.classList.add("is-busy"); banner.append(h("span", {class: "itl-ep-spin"}), "Konfiqurasiya yenidən yüklənir…"); }
        else if (ps.dirty) {
            banner.classList.add("is-dirty");
            banner.append(ico("warn", {size: 16}), h("span", {}, "Dəyişikliklər hələ tətbiq edilməyib — telefonlar köhnə konfiqurasiya ilə işləyir."),
                btn("Tətbiq et", apply, {kind: "primary", small: true, icon: "check"}), btn("Ləğv et", () => { ps.dirty = false; ps.draft = null; notice = null; paint(); }, {kind: "ghost", small: true}));
        } else if (notice) { banner.classList.add(`is-${notice.kind}`); banner.append(ico(notice.kind === "ok" ? "check" : "warn", {size: 16}), notice.text); }
        if (notice && ps.dirty && !applying) banner.append(h("p", {class: "itl-ep-adm-bannererr"}, notice.text));
        banner.hidden = !banner.childNodes.length;
    }

    function paintHead(st) {
        clear(head);
        head.append(h("span", {class: "itl-ep-adm-logo", "aria-hidden": "true"}, ico("phone", {size: 18})),
            h("div", {class: "itl-ep-adm-title"}, h("strong", {}, "IP‑ATS 50"), h("small", {}, `${dev.cfg?.hostname || dev.name} · idarəetmə paneli`)),
            h("span", {class: "itl-ep-adm-user"}, dot(st.up ? "ok" : "off"), st.up ? "İşləyir" : "Sönülüdür", h("i", {}, "admin")));
    }

    function paint() {
        const st = lab.voice.status(dev.id);
        paintHead(st);
        paintBanner();
        clear(nav);
        for (const sec of SECTIONS) {
            const on = sec.id === ps.section;
            const count = sec.id === "ext" ? cfg().extensions.length : sec.id === "groups" ? cfg().groups.length : sec.id === "trunks" ? cfg().trunks.length : sec.id === "dash" ? st.calls.length || "" : "";
            nav.append(h("button", {type: "button", class: ["itl-ep-adm-navbtn", on && "is-on"], "aria-current": on ? "page" : null,
                onClick: () => { ps.section = sec.id; paint(); }}, ico(sec.icon, {size: 16}), h("span", {}, sec.title), count !== "" ? h("i", {}, String(count)) : null));
        }
        clear(main);
        net = null;
        root.classList.toggle("is-down", !st.up);
        if (!st.up) { main.append(h("p", {class: "itl-ep-empty"}, ico("power", {size: 22}), "ATS sönülüdür — panel əlçatmazdır. Qidanı yoxlayın.")); return; }
        const sec = SECTIONS.find(x => x.id === ps.section) || SECTIONS[0];
        if (sec.id === "net") {
            const port = dev.ports.find(p => p.role === "lan" || p.id === "lan") || dev.ports.find(p => p.l3);
            net = ipForm(ui, dev.id, port?.id, {apipaNote: false});
            main.append(h("h3", {}, "Şəbəkə (LAN portu)"), h("p", {class: "itl-ep-hint"}, "Telefonlar ATS-i bu IP ünvanla tapır (SIP server ünvanı / DHCP opsiya 150). ATS-ə adətən statik ünvan verilir."), net.el);
        } else sec.view(main, {ui, lab, dev, cfg: cfg(), status: st, edit, repaint: paint});
        lastLive = liveSig();
    }
    const liveSig = () => { const st = lab.voice.status(dev.id); return JSON.stringify([st.up, st.ip, st.extensions, st.calls.map(c => [c.id, c.state, c.hold]), st.trunks, st.cdr.length, lab.dev(dev.id)?.cfg.pbx]); };

    d.add(lab.on("tick", () => { if (root.isConnected && ps.section === "dash" && deviceUp(dev) && lab.voice.status(dev.id).calls.length && !main.contains(document.activeElement)) paint(); }));
    d.add(() => { if (timer) clearTimeout(timer); });
    if (!lab.voice) { main.append(h("p", {class: "itl-ep-empty"}, "Telefoniya modulu qoşulmayıb.")); return {dispose() { d.dispose(); root.remove(); }}; }
    paint();
    return {
        refresh() {
            if (applying) return;
            if (ps.section === "net") { net?.refresh(); paintHead(lab.voice.status(dev.id)); return; }
            const sig = liveSig();
            if (sig === lastLive) return;
            const typing = main.contains(document.activeElement) && document.activeElement.matches("input");
            if (typing) return;
            paint();
        },
        dispose() { d.dispose(); root.remove(); },
    };
}
