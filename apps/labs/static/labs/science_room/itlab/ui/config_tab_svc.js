// İT laboratoriyası — «Konfiq» tabı: DHCP serveri (hovuzlar), sadə NAT/PAT + port yönləndirmə, zonalı firewall (zonalar, siyasətlər).
// Yazılan açarlar: cfg.dhcp, cfg.nat, cfg.zones, cfg.policies (CONTRACT §3).
import {h} from "./dom.js";
import {chips} from "./windows_dialogs.js";
import {isIp, prefixToMask, parseCidr, networkOf, textInput, toggle, field, card, table, delBtn, addBtn, l3Interfaces} from "./config_tab_kit.js";

const ipOk = t => (!t || isIp(t) ? "" : "IP ünvanı: 192.168.1.1");
const portOk = t => (/^\d{1,5}$/.test(t) && Number(t) >= 1 && Number(t) <= 65535 ? "" : "Port: 1–65535");
const nameOk = t => (/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(t) ? "" : "Ad latın hərfi ilə başlamalı, boşluqsuz olmalıdır");
const toInt = ip => ip.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;

// ── DHCP ──
function poolCli(p) {
    return [`ip dhcp pool ${p.name}`, p.net ? `network ${p.net} ${prefixToMask(Number(p.mask))}` : "", p.gateway ? `default-router ${p.gateway}` : "", p.dns?.length ? `dns-server ${p.dns.join(" ")}` : ""];
}

export function secDhcp(api, dev) {
    const {lab} = api;
    const dhcp = dev.cfg.dhcp || {enabled: false, pools: [], leases: {}};
    const ensure = () => (api.dev.cfg.dhcp ||= {enabled: false, pools: [], leases: {}});
    const out = [card("DHCP serveri", "DHCP cihazlara IP ünvanı, maska, şlüz və DNS-i avtomatik paylayır. Başqa şəbəkədəki müştərilər üçün relay («ip helper-address») lazımdır.",
        toggle(!!dhcp.enabled, on => { ensure().enabled = on; api.commit([on ? "service dhcp" : "no service dhcp"]); }, "DHCP xidməti"))];
    (dhcp.pools || []).forEach((pool, i) => {
        const save = () => api.commit(poolCli(pool));
        out.push(card(`Hovuz: ${pool.name}`, "",
            h("div", {class: "itl-cfg-grid"},
                field("Şəbəkə", textInput({value: pool.net ? `${pool.net}/${pool.mask}` : "", placeholder: "192.168.10.0/24", label: "Hovuzun şəbəkəsi", validate: t => (parseCidr(t) ? "" : "Format: 192.168.10.0/24"), onCommit: v => {
                    const c = parseCidr(v);
                    Object.assign(pool, {net: networkOf(c.ip, c.mask), mask: c.mask});      // start/end/excluded-i NOS özü törədir (lab.nos.sync)
                    save(); api.rerender();
                }})),
                field("Şlüz (default-router)", textInput({value: pool.gateway || "", placeholder: "192.168.10.1", label: "Şlüz", validate: ipOk, onCommit: v => { pool.gateway = v; save(); }})),
                field("DNS serverləri", textInput({value: (pool.dns || []).join(", "), placeholder: "198.51.100.53", label: "DNS serverləri", validate: t => (t.split(/[\s,]+/).filter(Boolean).every(isIp) ? "" : "Vergüllə ayrılmış IP ünvanları"),
                    onCommit: v => { pool.dns = v.split(/[\s,]+/).filter(Boolean); save(); }})),
                field("Paylanan diapazon", h("span", {class: "itl-mono itl-cfg-range"}, pool.start && pool.end ? `${pool.start} – ${pool.end}` : "—"),
                    (pool.excluded || []).length ? `${pool.excluded.length} ünvan istisna edilib` : "şəbəkənin bütün host ünvanları")),
            h("div", {class: "itl-cfg-add"}, delBtn(`${pool.name} hovuzunu sil`, () => { ensure().pools.splice(i, 1); api.commit([`no ip dhcp pool ${pool.name}`]); api.rerender(); }), h("small", {}, "Hovuzu sil"))));
    });
    const nameIn = textInput({placeholder: "Hovuzun adı (məs. LAN)", width: "13rem", label: "Yeni hovuzun adı", onCommit: () => {}});
    out.push(card("Yeni hovuz", "", h("div", {class: "itl-cfg-add"}, nameIn, addBtn("Hovuz əlavə et", () => {
        const name = nameIn.value.trim();
        if (nameOk(name) || ensure().pools.some(p => p.name === name)) { nameIn.setAttribute("aria-invalid", "true"); nameIn.title = "Ad səhvdir və ya artıq var"; nameIn.focus(); return; }
        ensure().pools.push({name, net: "", mask: 24, gateway: "", dns: [], start: "", end: "", excluded: [], options: {}});
        ensure().enabled = true;
        api.commit([`ip dhcp pool ${name}`]);
        api.rerender();
    }))));
    const ranges = Array.isArray(dhcp.excludedRanges) ? dhcp.excludedRanges : [];
    const fromIn = textInput({placeholder: "başlanğıc: 192.168.10.1", width: "12rem", label: "İstisna diapazonunun başlanğıcı", onCommit: () => {}}),
        toIn = textInput({placeholder: "son: 192.168.10.20", width: "11rem", label: "İstisna diapazonunun sonu", onCommit: () => {}});
    out.push(card("İstisna edilən ünvanlar", "Statik ünvanlı cihazların (şlüz, server, printer) ünvanları paylanmamalıdır — əks halda iki cihaz eyni IP-ni alar.",
        table(["Başlanğıc", "Son", ""], ranges.map((r, i) => h("tr", {}, h("td", {class: "itl-mono"}, r.from), h("td", {class: "itl-mono"}, r.to),
            h("td", {}, delBtn("İstisnanı sil", () => { ensure().excludedRanges.splice(i, 1); api.commit([`no ip dhcp excluded-address ${r.from} ${r.to}`]); api.rerender(); })))), {empty: "İstisna yoxdur."}),
        h("div", {class: "itl-cfg-add"}, fromIn, toIn, addBtn("İstisna əlavə et", () => {
            const from = fromIn.value.trim(), to = toIn.value.trim() || from;
            if (!isIp(from)) { fromIn.setAttribute("aria-invalid", "true"); fromIn.focus(); return; }
            if (!isIp(to) || toInt(to) < toInt(from)) { toIn.setAttribute("aria-invalid", "true"); toIn.focus(); return; }
            (ensure().excludedRanges ||= []).push({from, to});
            api.commit([`ip dhcp excluded-address ${from}${to !== from ? " " + to : ""}`]);
            api.rerender();
        }))));
    let leases = [];
    try { leases = lab.engine?.leases?.(dev.id) || Object.entries(dhcp.leases || {}).map(([mac, l]) => ({mac, ...l})); } catch { leases = []; }
    out.push(card("Verilmiş ünvanlar", "show ip dhcp binding", table(["MAC", "IP", "Hovuz"], leases.map(l => h("tr", {}, h("td", {class: "itl-mono"}, l.mac || ""), h("td", {class: "itl-mono"}, l.ip || ""), h("td", {}, l.pool || ""))), {empty: "Hələ heç bir cihaz ünvan almayıb."})));
    return out;
}

// ── NAT ──
export function secNat(api, dev) {
    const ifs = l3Interfaces(dev);
    const nat = dev.cfg.nat || {inside: [], outside: [], overload: null, static: []};
    const ensure = () => { const n = (api.dev.cfg.nat ||= {inside: [], outside: [], overload: null, static: []}); n.inside ||= []; n.outside ||= []; n.static ||= []; return n; };
    const roleOf = id => ((nat.inside || []).includes(id) ? "inside" : (nat.outside || []).includes(id) ? "outside" : "none");
    const rows = ifs.map(id => h("tr", {}, h("td", {}, h("strong", {class: "itl-mono"}, id)),
        h("td", {}, chips([{value: "none", label: "yox"}, {value: "inside", label: "inside", title: "Daxili (özəl ünvanlı) şəbəkə"}, {value: "outside", label: "outside", title: "Xarici (provayder) tərəf"}], roleOf(id), v => {
            const n = ensure();
            n.inside = n.inside.filter(x => x !== id); n.outside = n.outside.filter(x => x !== id);
            if (v !== "none") n[v].push(id);
            if (n.overload && !n.outside.includes(n.overload.outIf)) n.overload = n.outside[0] ? {...n.overload, outIf: n.outside[0]} : null;
            api.commit([`interface ${id}`, v === "none" ? "no ip nat inside" : `ip nat ${v}`]);
        }, {label: `${id} NAT rolu`, cls: "is-small"}).el)));
    const outIf = nat.overload?.outIf || (nat.outside || [])[0] || null;
    const out = [card("NAT rolları", "Özəl ünvanlar (10.x, 172.16–31.x, 192.168.x) internetdə marşrutlanmır: NAT onları xarici interfeysin ünvanına çevirir.",
        table(["İnterfeys", "Rol"], rows, {empty: "L3 interfeys yoxdur."}))];
    out.push(card("PAT (overload)", "Bütün daxili cihazlar xaricə bir ünvanla, fərqli portlarla çıxır — ofis internetinin adi sxemi.",
        toggle(!!nat.overload, on => {
            const n = ensure();
            if (on && !n.outside.length) { api.ui.toast("Əvvəl bir interfeysi «outside» edin.", "warn"); return; }
            n.overload = on ? {acl: "any", outIf: n.outside[0]} : null;
            api.commit([on ? `ip nat inside source list any interface ${n.outside[0]} overload` : "no ip nat inside source list any"]);
        }, "PAT (overload)"),
        nat.overload && (nat.outside || []).length > 1 ? chips(nat.outside.map(id => ({value: id, label: id})), outIf, v => { ensure().overload.outIf = v; api.commit([`ip nat inside source list any interface ${v} overload`]); }, {label: "Xarici interfeys", cls: "is-small"}).el : null));
    const statics = (nat.static || []).map((st, i) => h("tr", {}, h("td", {class: "itl-mono"}, st.proto), h("td", {class: "itl-mono"}, String(st.outsidePort)), h("td", {class: "itl-mono"}, `${st.insideIp}:${st.insidePort}`),
        h("td", {}, delBtn("Yönləndirməni sil", () => { ensure().static.splice(i, 1); api.commit([`no ip nat inside source static ${st.proto} ${st.insideIp} ${st.insidePort} interface ${outIf || "?"} ${st.outsidePort}`]); api.rerender(); }))));
    let proto = "tcp";
    const protoChips = chips([{value: "tcp", label: "tcp"}, {value: "udp", label: "udp"}], proto, v => { proto = v; }, {label: "Protokol", cls: "is-small"});
    const gp = textInput({placeholder: "Xarici port", width: "7rem", label: "Xarici port", onCommit: () => {}}), lip = textInput({placeholder: "Daxili IP", width: "9.5rem", label: "Daxili IP", onCommit: () => {}}), lp = textInput({placeholder: "Daxili port", width: "7rem", label: "Daxili port", onCommit: () => {}});
    out.push(card("Port yönləndirmə (statik NAT)", "Xaricdən gələn sorğunu daxildəki serverə ötürür (məs. 443 → veb server).",
        table(["Protokol", "Xarici port", "Daxili ünvan", ""], statics, {empty: "Yönləndirmə yoxdur."}),
        h("div", {class: "itl-cfg-add"}, protoChips.el, gp, lip, lp, addBtn("Əlavə et", () => {
            for (const [el, bad] of [[gp, portOk(gp.value.trim())], [lip, !isIp(lip.value.trim())], [lp, portOk(lp.value.trim())]]) if (bad) { el.setAttribute("aria-invalid", "true"); el.focus(); return; }
            const st = {proto, insideIp: lip.value.trim(), insidePort: Number(lp.value), outsidePort: Number(gp.value)};
            ensure().static.push(st);
            api.commit([`ip nat inside source static ${st.proto} ${st.insideIp} ${st.insidePort} interface ${outIf || "<outside>"} ${st.outsidePort}`]);
            api.rerender();
        }))));
    return out;
}

// ── zonalı firewall ──
export function secFirewall(api, dev) {
    const zones = dev.cfg.zones || {}, policies = Array.isArray(dev.cfg.policies) ? dev.cfg.policies : [];
    const names = Object.keys(zones);
    const ensureZones = () => (api.dev.cfg.zones ||= {});
    const zoneOf = id => names.find(z => (zones[z] || []).includes(id)) || "";
    const ifRows = l3Interfaces(dev).map(id => h("tr", {}, h("td", {}, h("strong", {class: "itl-mono"}, id)),
        h("td", {}, chips([{value: "", label: "—", title: "Zonasız: trafik buraxılmır"}, ...names.map(z => ({value: z, label: z}))], zoneOf(id), v => {
            const zs = ensureZones();
            for (const z of Object.keys(zs)) zs[z] = (zs[z] || []).filter(x => x !== id);
            if (v) zs[v].push(id);
            api.commit([`interface ${id}`, v ? `zone-member security ${v}` : "no zone-member security"]);
        }, {label: `${id} zonası`, cls: "is-small"}).el)));
    const zoneIn = textInput({placeholder: "Zona adı (məs. LAN, WAN, DMZ)", width: "15rem", label: "Yeni zona adı", onCommit: () => {}});
    const out = [card("Zonalar", "İnterfeyslər zonalara qruplaşdırılır. Zonalar arasında susmaya görə HƏR ŞEY qadağandır — icazə siyasətlə verilir.",
        h("div", {class: "itl-cfg-zones"}, names.map(z => h("span", {class: "itl-chip is-static"}, z, delBtn(`${z} zonasını sil`, () => {
            delete ensureZones()[z];
            api.dev.cfg.policies = (api.dev.cfg.policies || []).filter(p => p.from !== z && p.to !== z);
            api.commit([`no zone security ${z}`]); api.rerender();
        })))),
        table(["İnterfeys", "Zona"], ifRows, {empty: "L3 interfeys yoxdur."}),
        h("div", {class: "itl-cfg-add"}, zoneIn, addBtn("Zona əlavə et", () => {
            const name = zoneIn.value.trim().toUpperCase();
            if (nameOk(name) || ensureZones()[name]) { zoneIn.setAttribute("aria-invalid", "true"); zoneIn.focus(); return; }
            ensureZones()[name] = [];
            api.commit([`zone security ${name}`]); api.rerender();
        })))];
    const cli = p => `policy from ${p.from} to ${p.to} ${p.action} ${p.proto || "any"} ${p.src || "any"} ${p.dst || "any"}${p.port ? " " + p.port : ""}${p.log ? " log" : ""}`;
    const rows = policies.map((p, i) => h("tr", {class: p.action === "deny" ? "is-bad" : ""},
        h("td", {class: "itl-hop-n"}, String(i + 1)), h("td", {}, h("strong", {}, p.from), " → ", h("strong", {}, p.to)),
        h("td", {}, h("span", {class: ["itl-tag", p.action === "permit" ? "is-ok" : "is-crit"]}, p.action === "permit" ? "icazə" : "qadağa")),
        h("td", {class: "itl-mono"}, `${p.proto || "any"}${p.port ? "/" + p.port : ""}`), h("td", {class: "itl-mono"}, `${p.src || "any"} → ${p.dst || "any"}`),
        h("td", {}, i > 0 ? h("button", {type: "button", class: "itl-iconbtn is-small", "aria-label": "Yuxarı qaldır", title: "Yuxarı qaldır (qaydalar yuxarıdan aşağı yoxlanır)",
            onClick: () => { const list = api.dev.cfg.policies; [list[i - 1], list[i]] = [list[i], list[i - 1]]; api.commit([]); api.rerender(); }}, "↑") : null,
        delBtn("Siyasəti sil", () => { api.dev.cfg.policies.splice(i, 1); api.commit([`no ${cli(p)}`]); api.rerender(); }))));
    const draft = {from: names[0] || "", to: names[1] || names[0] || "", action: "permit", proto: "tcp"};
    const zc = key => chips(names.map(z => ({value: z, label: z})), draft[key], v => { draft[key] = v; }, {label: key === "from" ? "Haradan" : "Haraya", cls: "is-small"}).el;
    const srcIn = textInput({placeholder: "mənbə: any", width: "9rem", label: "Mənbə ünvanı", onCommit: () => {}}), dstIn = textInput({placeholder: "hədəf: any", width: "9rem", label: "Hədəf ünvanı", onCommit: () => {}}),
        portIn = textInput({placeholder: "port", width: "5rem", label: "Port", onCommit: () => {}});
    out.push(card("Siyasətlər", "Qaydalar yuxarıdan aşağı yoxlanır; ilk uyğun gələn tətbiq olunur. Heç biri uyğun gəlmirsə — qadağa.",
        table(["#", "Zonalar", "Qərar", "Protokol/port", "Mənbə → hədəf", ""], rows, {empty: "Siyasət yoxdur: zonalar arasında bütün trafik qadağandır."}),
        names.length >= 1 ? h("div", {class: "itl-cfg-add is-policy"},
            h("span", {class: "itl-cfg-k"}, "haradan"), zc("from"), h("span", {class: "itl-cfg-k"}, "haraya"), zc("to"),
            chips([{value: "permit", label: "icazə"}, {value: "deny", label: "qadağa"}], draft.action, v => { draft.action = v; }, {label: "Qərar", cls: "is-small"}).el,
            chips(["any", "tcp", "udp", "icmp"].map(v => ({value: v, label: v})), draft.proto, v => { draft.proto = v; }, {label: "Protokol", cls: "is-small"}).el,
            srcIn, dstIn, portIn, addBtn("Siyasət əlavə et", () => {
                if (!draft.from || !draft.to) return;
                const port = portIn.value.trim();
                if (port && portOk(port)) { portIn.setAttribute("aria-invalid", "true"); portIn.focus(); return; }
                const p = {from: draft.from, to: draft.to, action: draft.action, proto: draft.proto, src: srcIn.value.trim() || "any", dst: dstIn.value.trim() || "any", port: port ? Number(port) : null};
                (api.dev.cfg.policies ||= []).push(p);
                api.commit([cli(p)]); api.rerender();
            })) : h("p", {class: "itl-empty"}, "Əvvəl ən azı bir zona yaradın.")));
    return out;
}
