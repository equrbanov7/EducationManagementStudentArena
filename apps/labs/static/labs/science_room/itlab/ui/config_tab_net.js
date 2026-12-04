// İT laboratoriyası — «Konfiq» tabı: ümumi, interfeyslər (admin, IP/maska, access/trunk, VLAN), SVI/subinterfeys,
// VLAN bazası və statik marşrutlar. Yazılan açarlar: cfg.hostname, port.admin/l2/l3, cfg.vlans, cfg.svis, cfg.subifs, cfg.routes.
import {h} from "./dom.js";
import {chips} from "./windows_dialogs.js";
import {portLed} from "./topology_draw.js";
import {reasonText} from "./trace_hops.js";
import {isIp, prefixToMask, parseCidr, cidr, textInput, toggle, field, card, table, delBtn, addBtn} from "./config_tab_kit.js";

const DATA = new Set(["rj45", "sfp", "sfp+"]);
const vlanOk = t => (/^\d{1,4}$/.test(t) && Number(t) >= 1 && Number(t) <= 4094 ? "" : "VLAN nömrəsi 1–4094 arasında olmalıdır");
const cidrOk = t => (!t || parseCidr(t) ? "" : "Format: 192.168.10.1/24 və ya 192.168.10.1 255.255.255.0");
const vlanName = id => `VLAN${String(id).padStart(4, "0")}`;

export function secGeneral(api, dev) {
    const {lab} = api, model = lab.model(dev) || {};
    const isNet = ["router", "switch", "l3switch", "firewall"].includes(dev.kind);
    const out = [];
    out.push(card(model.title || dev.model, model.summary || "",
        h("dl", {class: "itl-cfg-facts"},
            h("dt", {}, "Model"), h("dd", {class: "itl-mono"}, model.line || dev.model),
            h("dt", {}, "Yerləşmə"), h("dd", {}, dev.place?.rack ? `${lab.world.racks[dev.place.rack]?.name || dev.place.rack}, U${dev.place.u}` : model.rack ? "rəfə quraşdırılmayıb" : "ofis / masaüstü"),
            h("dt", {}, "Güc sərfi"), h("dd", {}, model.watts ? `${model.watts.idle}–${model.watts.max} Vt` : "—"),
            h("dt", {}, "Portlar"), h("dd", {}, `${dev.ports.filter(p => DATA.has(p.media)).length} məlumat portu, ${dev.ports.filter(p => p.link).length} kabel taxılıb`))));
    out.push(card("Ad", isNet ? "Hostname CLI dəvətində görünür (məs. «SW1#») və cihazı şəbəkədə tanıdır." : "Cihazın şəbəkədəki adı.",
        field("Hostname", textInput({value: dev.cfg.hostname || "", label: "Hostname", width: "16rem",
            validate: t => (/^[A-Za-z][A-Za-z0-9-]{0,31}$/.test(t) ? "" : "Latın hərfi ilə başlamalı; yalnız hərf, rəqəm və «-» (ən çox 32 simvol)"),
            onCommit: v => { const d = api.dev; if (d.name === d.cfg.hostname) d.name = v; d.cfg.hostname = v; api.commit(isNet ? [`hostname ${v}`] : []); }}))));
    if (dev.kind === "l3switch") {
        out.push(card("L3 marşrutlaşdırma", "Açıq olanda kommutator VLAN-lar arasında (SVI-lər vasitəsilə) paket marşrutlaşdırır.",
            toggle(!!dev.cfg.ipRouting, on => { api.dev.cfg.ipRouting = on; api.commit([on ? "ip routing" : "no ip routing"]); }, "ip routing")));
    }
    if (dev.kind === "switch" || dev.kind === "l3switch") {
        out.push(card("Spanning Tree (STP)", "Açıq olanda kommutator dövrə yaradan portu bloklayır; söndürsəniz, dövrə yayım fırtınasına səbəb olar.",
            toggle(dev.cfg.stp !== false, on => { api.dev.cfg.stp = on; api.commit([on ? "spanning-tree vlan 1-4094" : "no spanning-tree vlan 1-4094"]); }, "Spanning Tree")));
    }
    return out;
}

function statusCell(lab, dev, port) {
    const led = portLed(lab, dev.id, port.id);
    let st = null;
    try { st = lab.engine?.portState?.(dev.id, port.id) || null; } catch { st = null; }
    const text = st ? (st.up ? `up${st.speed ? " · " + (st.speed >= 1000 ? st.speed / 1000 + "G" : st.speed + "M") : ""}` : st.oper === "admin-down" ? "admin down" : "down") : port.link ? "kabel var" : "boş";
    return h("td", {title: st && !st.up && st.reason ? reasonText(st.reason) : ""}, h("span", {class: `itl-led is-${led}`}), h("span", {class: "itl-mono"}, text));
}

function l2Cell(api, port) {
    const {dev} = api, l2 = port.l2;
    const head = [`interface ${port.id}`];
    const mode = chips([{value: "access", label: "access", title: "Bir VLAN-a aid son cihaz portu"}, {value: "trunk", label: "trunk", title: "Bir neçə VLAN daşıyan kommutatorlararası port (802.1Q)"}], l2.mode, v => {
        l2.mode = v;
        api.commit([...head, `switchport mode ${v}`]);
    }, {label: `${port.id} rejimi`, cls: "is-small"});
    const box = h("div", {class: "itl-cfg-l2"}, mode.el);
    if (l2.mode === "access") {
        box.append(h("span", {class: "itl-cfg-k"}, "VLAN"), textInput({value: String(l2.vlan ?? 1), width: "4.2rem", label: `${port.id} access VLAN`, validate: vlanOk, onCommit: v => {
            const id = Number(v), created = !dev.cfg.vlans?.[id];
            if (created) (dev.cfg.vlans ||= {})[id] = {name: vlanName(id)};
            l2.vlan = id;
            api.commit([...head, "switchport mode access", `switchport access vlan ${id}`], {note: created ? `VLAN ${id} bazada yox idi — avtomatik yaradıldı.` : ""});
        }}));
    } else {
        const allowed = l2.allowed === "all" || !Array.isArray(l2.allowed) ? "all" : l2.allowed.join(",");
        box.append(h("span", {class: "itl-cfg-k"}, "icazəli"), textInput({value: allowed, width: "7rem", label: `${port.id} icazəli VLAN-lar`, placeholder: "all və ya 10,20",
            validate: t => (t === "all" || (/^\d{1,4}(,\d{1,4})*$/.test(t) && t.split(",").every(x => !vlanOk(x))) ? "" : "«all» və ya vergüllə siyahı: 10,20,30"),
            onCommit: v => { l2.allowed = v === "all" ? "all" : [...new Set(v.split(",").map(Number))]; api.commit([...head, "switchport mode trunk", `switchport trunk allowed vlan ${v}`]); }}),
        h("span", {class: "itl-cfg-k"}, "native"), textInput({value: String(l2.native ?? 1), width: "3.6rem", label: `${port.id} native VLAN`, validate: vlanOk,
            onCommit: v => { l2.native = Number(v); api.commit([...head, `switchport trunk native vlan ${v}`]); }}));
    }
    return h("td", {}, box);
}

function l3Cell(api, port) {
    const head = [`interface ${port.id}`];
    const box = h("div", {class: "itl-cfg-l2"});
    box.append(textInput({value: port.l3.dhcp ? "" : cidr(port.l3.ip, port.l3.mask), width: "11.5rem", label: `${port.id} IP ünvanı`, placeholder: port.l3.dhcp ? (port.l3.ip ? `${port.l3.ip}/${port.l3.mask} (DHCP)` : "DHCP gözlənilir…") : "192.168.1.1/24",
        validate: cidrOk, disabled: !!port.l3.dhcp, onCommit: v => {
            const c = parseCidr(v);
            port.l3.ip = c ? c.ip : ""; port.l3.mask = c ? c.mask : 0; port.l3.dhcp = false;
            api.commit([...head, c ? `ip address ${c.ip} ${prefixToMask(c.mask)}` : "no ip address"]);
        }}));
    if (["router", "firewall"].includes(api.dev.kind)) {
        box.append(toggle(!!port.l3.dhcp, on => {
            port.l3.dhcp = on;
            if (!on) { port.l3.ip = ""; port.l3.mask = 0; }
            api.commit([...head, on ? "ip address dhcp" : "no ip address"]);
            if (on) { try { api.lab.engine?.dhcpRenew?.(api.dev.id, port.id); } catch (err) { console.error(err); } }
        }, `${port.id}: ünvanı DHCP ilə al`, {onText: "DHCP", offText: "statik"}));
    }
    return h("td", {}, box);
}

export function secInterfaces(api, dev) {
    const {lab} = api;
    const rows = dev.ports.filter(p => DATA.has(p.media) && (p.l2 || p.l3)).map(port => {
        const peer = port.link ? lab.peer({dev: dev.id, port: port.id}) : null;
        return h("tr", {},
            h("td", {}, h("strong", {class: "itl-mono"}, port.id), port.role && !["", "pass"].includes(port.role) ? h("span", {class: "itl-tag is-muted"}, port.role) : null,
                (port.media !== "rj45") ? h("span", {class: ["itl-tag", port.sfp ? "is-ok" : "is-warn"], title: port.sfp ? "SFP modulu taxılıb" : "SFP modulu yoxdur — «Fiziki» tabda taxın"}, port.sfp || "SFP yox") : null),
            statusCell(lab, dev, port),
            h("td", {}, toggle(port.admin !== false, on => { port.admin = on; api.commit([`interface ${port.id}`, on ? "no shutdown" : "shutdown"]); }, `${port.id}: inzibati vəziyyət`, {onText: "açıq", offText: "shutdown"})),
            port.l2 ? l2Cell(api, port) : l3Cell(api, port),
            h("td", {class: "itl-cfg-peer"}, peer ? `${peer.dev.name}:${peer.port.id}` : "—"));
    });
    const out = [card("İnterfeyslər", dev.kind === "router" || dev.kind === "firewall"
        ? "Marşrutlaşdırıcı interfeysləri susmaya görə «shutdown» vəziyyətindədir — IP verib açmaq lazımdır."
        : "Access port bir VLAN-a aiddir (son cihazlar); trunk port bir neçə VLAN-ı etiketli daşıyır (kommutatorlar arası).",
    table(["Port", "Vəziyyət", "Admin", "Sazlama", "Qonşu"], rows, {empty: "Bu cihazda sazlanan məlumat portu yoxdur."}))];
    if (dev.kind === "l3switch" || dev.kind === "switch") out.push(sviCard(api, dev));
    if (dev.kind === "router" || dev.kind === "firewall") out.push(subifCard(api, dev));
    return out;
}

function sviCard(api, dev) {
    const svis = dev.cfg.svis || {};
    const rows = Object.entries(svis).map(([id, svi]) => h("tr", {},
        h("td", {}, h("strong", {class: "itl-mono"}, `Vlan${id}`)),
        h("td", {}, textInput({value: cidr(svi.ip, svi.mask), width: "11.5rem", label: `Vlan${id} IP ünvanı`, placeholder: "192.168.10.1/24", validate: cidrOk, onCommit: v => {
            const c = parseCidr(v); svi.ip = c ? c.ip : ""; svi.mask = c ? c.mask : 0;
            api.commit([`interface vlan ${id}`, c ? `ip address ${c.ip} ${prefixToMask(c.mask)}` : "no ip address"]);
        }})),
        h("td", {}, toggle(svi.admin !== false, on => { svi.admin = on; api.commit([`interface vlan ${id}`, on ? "no shutdown" : "shutdown"]); }, `Vlan${id}: inzibati vəziyyət`, {onText: "açıq", offText: "shutdown"})),
        h("td", {}, delBtn(`Vlan${id} interfeysini sil`, () => { delete api.dev.cfg.svis[id]; api.commit([`no interface vlan ${id}`]); }))));
    const idIn = textInput({placeholder: "VLAN №", width: "5rem", label: "Yeni SVI üçün VLAN nömrəsi", validate: t => (t ? vlanOk(t) : ""), onCommit: () => {}});
    return card("VLAN interfeysləri (SVI)", dev.kind === "switch" ? "L2 kommutatorda SVI yalnız idarəetmə (mgmt) ünvanı üçündür." : "Hər SVI öz VLAN-ı üçün şlüzdür: VLAN-lararası marşrutlaşdırma bunlarla işləyir («ip routing» açıq olmalıdır).",
        table(["İnterfeys", "IP / maska", "Admin", ""], rows, {empty: "Hələ SVI yoxdur."}),
        h("div", {class: "itl-cfg-add"}, idIn, addBtn("SVI əlavə et", () => {
            const id = idIn.value.trim();
            if (vlanOk(id)) { idIn.setAttribute("aria-invalid", "true"); idIn.focus(); return; }
            const cfg = api.dev.cfg;
            (cfg.svis ||= {})[Number(id)] ||= {ip: "", mask: 0, admin: true};
            const created = !cfg.vlans?.[Number(id)];
            if (created) (cfg.vlans ||= {})[Number(id)] = {name: vlanName(id)};
            api.commit([created ? `vlan ${id}` : "", `interface vlan ${id}`, "no shutdown"]);
            api.rerender();
        })));
}

function subifCard(api, dev) {
    const subs = dev.cfg.subifs || {};
    const rows = Object.entries(subs).map(([id, sub]) => h("tr", {},
        h("td", {}, h("strong", {class: "itl-mono"}, id)), h("td", {class: "itl-mono"}, `dot1Q ${sub.vlan}`),
        h("td", {}, textInput({value: cidr(sub.ip, sub.mask), width: "11.5rem", label: `${id} IP ünvanı`, placeholder: "192.168.10.1/24", validate: cidrOk, onCommit: v => {
            const c = parseCidr(v); sub.ip = c ? c.ip : ""; sub.mask = c ? c.mask : 0;
            api.commit([`interface ${id}`, `encapsulation dot1q ${sub.vlan}`, c ? `ip address ${c.ip} ${prefixToMask(c.mask)}` : "no ip address"]);
        }})),
        h("td", {}, delBtn(`${id} subinterfeysini sil`, () => { delete api.dev.cfg.subifs[id]; api.commit([`no interface ${id}`]); }))));
    const parents = dev.ports.filter(p => p.l3 && DATA.has(p.media) && p.role !== "mgmt");
    let parent = parents[0]?.id || null;
    const parentChips = chips(parents.map(p => ({value: p.id, label: p.id})), parent, v => { parent = v; }, {label: "Ana interfeys", cls: "is-small"});
    const vlanIn = textInput({placeholder: "VLAN №", width: "5rem", label: "Subinterfeysin VLAN nömrəsi", onCommit: () => {}});
    return card("Subinterfeyslər (router-on-a-stick)", "Bir fiziki port üzərində hər VLAN üçün ayrıca məntiqi interfeys: kommutator tərəfi trunk olmalıdır.",
        table(["İnterfeys", "Etiket", "IP / maska", ""], rows, {empty: "Hələ subinterfeys yoxdur."}),
        parents.length ? h("div", {class: "itl-cfg-add"}, parentChips.el, vlanIn, addBtn("Subinterfeys əlavə et", () => {
            const v = vlanIn.value.trim();
            if (!parent || vlanOk(v)) { vlanIn.setAttribute("aria-invalid", "true"); vlanIn.focus(); return; }
            const id = `${parent}.${v}`;
            (api.dev.cfg.subifs ||= {})[id] ||= {vlan: Number(v), ip: "", mask: 0};
            api.commit([`interface ${id}`, `encapsulation dot1q ${v}`]);
            api.rerender();
        })) : null);
}

export function secVlans(api, dev) {
    const vlans = dev.cfg.vlans || {};
    const members = id => dev.ports.filter(p => p.l2?.mode === "access" && Number(p.l2.vlan) === Number(id)).map(p => p.id);
    const rows = Object.entries(vlans).sort((a, b) => Number(a[0]) - Number(b[0])).map(([id, v]) => {
        const ports = members(id);
        return h("tr", {},
            h("td", {}, h("strong", {class: "itl-mono"}, id)),
            h("td", {}, textInput({value: v.name || "", width: "11rem", label: `VLAN ${id} adı`, validate: t => (/^[A-Za-z0-9_-]{1,32}$/.test(t) ? "" : "Ad: latın hərfləri, rəqəm, «-», «_» (boşluqsuz)"),
                onCommit: t => { v.name = t; api.commit([`vlan ${id}`, `name ${t}`]); }})),
            h("td", {class: "itl-cfg-peer"}, ports.length ? (ports.length > 6 ? `${ports.slice(0, 6).join(", ")} … (+${ports.length - 6})` : ports.join(", ")) : "—"),
            h("td", {}, Number(id) === 1 ? null : delBtn(`VLAN ${id} sil`, () => {
                delete api.dev.cfg.vlans[id];
                api.commit([`no vlan ${id}`], {note: ports.length ? `Diqqət: ${ports.length} port hələ bu VLAN-dadır — VLAN yoxdursa həmin portlar trafik ötürmür.` : ""});
                api.rerender();
            })));
    });
    const idIn = textInput({placeholder: "№ (2–4094)", width: "7rem", label: "Yeni VLAN nömrəsi", onCommit: () => {}});
    const nameIn = textInput({placeholder: "Ad (məs. MUHASIBAT)", width: "12rem", label: "Yeni VLAN adı", onCommit: () => {}});
    const add = () => {
        const id = idIn.value.trim(), name = nameIn.value.trim() || vlanName(id);
        if (vlanOk(id) || api.dev.cfg.vlans?.[Number(id)]) { idIn.setAttribute("aria-invalid", "true"); idIn.title = "Nömrə səhvdir və ya artıq mövcuddur"; idIn.focus(); return; }
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) { nameIn.setAttribute("aria-invalid", "true"); nameIn.focus(); return; }
        (api.dev.cfg.vlans ||= {})[Number(id)] = {name};
        api.commit([`vlan ${id}`, `name ${name}`]);
        api.rerender();
    };
    nameIn.addEventListener("keydown", ev => { if (ev.key === "Enter") add(); });
    return [card("VLAN bazası", "VLAN bir kommutatoru bir neçə ayrı şəbəkəyə bölür. VLAN əvvəl bazada yaradılır, sonra portlar ona təyin olunur («İnterfeyslər»).",
        table(["№", "Ad", "Access portlar", ""], rows), h("div", {class: "itl-cfg-add"}, idIn, nameIn, addBtn("VLAN əlavə et", add)))];
}

export function secRoutes(api, dev) {
    const {lab} = api;
    const routes = Array.isArray(dev.cfg.routes) ? dev.cfg.routes : [];
    const rows = routes.map((r, i) => h("tr", {},
        h("td", {class: "itl-mono"}, `${r.net}/${r.mask}`, r.net === "0.0.0.0" && Number(r.mask) === 0 ? h("span", {class: "itl-tag"}, "default") : null),
        h("td", {class: "itl-mono"}, r.via || "—"), h("td", {class: "itl-mono"}, String(r.metric ?? 1)),
        h("td", {}, delBtn("Marşrutu sil", () => { api.dev.cfg.routes.splice(i, 1); api.commit([`no ip route ${r.net} ${prefixToMask(Number(r.mask))} ${r.via || ""}`.trim()]); api.rerender(); }))));
    const netIn = textInput({placeholder: "Təyinat: 0.0.0.0/0", width: "12rem", label: "Təyinat şəbəkəsi", onCommit: () => {}});
    const viaIn = textInput({placeholder: "Növbəti hop: 10.0.0.1", width: "11rem", label: "Növbəti hop", onCommit: () => {}});
    const add = () => {
        const c = parseCidr(netIn.value), via = viaIn.value.trim();
        if (!c) { netIn.setAttribute("aria-invalid", "true"); netIn.title = "Format: 10.20.0.0/16 (default üçün 0.0.0.0/0)"; netIn.focus(); return; }
        if (!isIp(via)) { viaIn.setAttribute("aria-invalid", "true"); viaIn.title = "Növbəti hopun IP ünvanı"; viaIn.focus(); return; }
        (api.dev.cfg.routes ||= []).push({net: c.ip, mask: c.mask, via, metric: 1});
        api.commit([`ip route ${c.ip} ${prefixToMask(c.mask)} ${via}`]);
        api.rerender();
    };
    viaIn.addEventListener("keydown", ev => { if (ev.key === "Enter") add(); });
    let live = [];
    try { live = lab.engine?.routeTable?.(dev.id) || []; } catch { live = []; }
    const TYPE = {C: "birbaşa qoşulu", L: "lokal", S: "statik", "S*": "statik (default)", D: "DHCP"};
    return [
        card("Statik marşrutlar", "Marşrut «bu şəbəkəyə getmək üçün paketi bu qonşuya ver» deməkdir. 0.0.0.0/0 — default marşrut (qalan hər şey).",
            table(["Təyinat", "Növbəti hop", "Metrik", ""], rows, {empty: "Statik marşrut yoxdur."}), h("div", {class: "itl-cfg-add"}, netIn, viaIn, addBtn("Marşrut əlavə et", add))),
        card("Hazırkı marşrut cədvəli", "Cihazın indi istifadə etdiyi cədvəl (show ip route). Qoşulu şəbəkələr interfeys «up» olanda görünür.",
            table(["Növ", "Şəbəkə", "Növbəti hop", "İnterfeys"], live.map(r => h("tr", {}, h("td", {}, h("span", {class: "itl-tag", title: TYPE[r.type] || ""}, r.type)),
                h("td", {class: "itl-mono"}, `${r.net}/${r.mask}`), h("td", {class: "itl-mono"}, r.via || "—"), h("td", {class: "itl-mono"}, r.if || "—"))), {empty: api.up() ? "Cədvəl boşdur — heç bir interfeys «up» deyil." : "Cihaz sönülüdür."})),
    ];
}
