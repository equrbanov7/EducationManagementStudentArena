// İT laboratoriyası — «IP kalkulyatoru» (aşağı panel): ünvan/prefiks → şəbəkə, yayım, maska, wildcard, istifadə oluna bilən aralıq;
// alt-şəbəkələrə bölmə; ikilik görünüş. Hesab sim/ip.js-dədir — cihazların işlətdiyi eyni funksiyalar.
import {h, clear} from "./dom.js";
import {parseIp, formatIp, toPrefix, prefixToMask, wildcard, networkInt, broadcastInt, hostCount, isPrivate, isLinkLocal, isLoopback} from "../sim/ip.js";
import {copyText} from "./tasks_help.js";

/** «192.168.10.37/26», «192.168.10.37 255.255.255.192» və ya tək IP (/24 sayılır) → {ip, prefix} | null */
export function readInput(text) {
    const m = String(text || "").trim().match(/^([\d.]+)(?:\s*\/\s*|\s+)?([\d.]+)?$/);
    if (!m || parseIp(m[1]) === null) return null;
    const prefix = m[2] === undefined ? 24 : m[2].includes(".") ? toPrefix(m[2]) : Number(m[2]);
    return Number.isInteger(prefix) && prefix >= 0 && prefix <= 32 ? {ip: m[1], prefix} : null;
}

export function describe({ip, prefix}) {
    const n = parseIp(ip), net = networkInt(n, prefix), bc = broadcastInt(n, prefix);
    const single = prefix >= 31;
    const role = single ? "host" : n === net ? "network" : n === bc ? "broadcast" : "host";
    return {
        network: formatIp(net), broadcast: single ? "" : formatIp(bc), mask: prefixToMask(prefix), wildcard: wildcard(prefix), hosts: hostCount(prefix),
        first: formatIp(single ? net : net + 1), last: formatIp(single ? bc : bc - 1), role, prefix,
        scope: isLoopback(ip) ? "loopback (cihazın özü)" : isLinkLocal(ip) ? "link-local (DHCP cavab verməyib)" : isPrivate(ip) ? "özəl (internetdə marşrutlanmır)" : "ictimai",
    };
}

/** Şəbəkəni `prefix` uzunluqlu hissələrə bölür (ən çox `max` sətir). */
export function split({ip, prefix}, next, max = 16) {
    if (!(next > prefix) || next > 32) return {total: 0, rows: []};
    const total = 2 ** (next - prefix), step = 2 ** (32 - next), base = networkInt(parseIp(ip), prefix);
    return {total, rows: Array.from({length: Math.min(total, max)}, (_, i) => describe({ip: formatIp(base + i * step), prefix: next}))};
}

const ROLE_AZ = {network: "Bu, şəbəkənin öz ünvanıdır — cihaza verilmir.", broadcast: "Bu, yayım (broadcast) ünvanıdır — cihaza verilmir.", host: ""};
const bits = n => n.toString(2).padStart(32, "0");

export function createIpCalc(ui, el) {
    let text = "192.168.10.37/26", next = null;
    const out = h("div", {class: "itl-calc-out", role: "status"});
    const input = h("input", {class: "itl-input", type: "text", value: text, "aria-label": "IP ünvanı və prefiks", placeholder: "192.168.10.37/26", autocomplete: "off", spellcheck: "false", onInput: () => { text = input.value; next = null; paint(); }});
    el.append(h("div", {class: "itl-calc-form"}, h("label", {class: "itl-field"}, h("span", {}, "Ünvan və prefiks (və ya maska)"), input)), out);

    function cell(label, value) {
        return h("div", {class: "itl-calc-cell"}, h("span", {}, label), h("button", {type: "button", class: "itl-mono", title: "Kopyala", disabled: value ? null : true, onClick: () => copyText(ui, value)}, value || "—"));
    }
    function binary(ip, prefix) {
        const b = bits(parseIp(ip)), row = h("div", {class: "itl-calc-bits itl-mono", "aria-hidden": "true"});
        for (let i = 0; i < 32; i++) {
            if (i && i % 8 === 0) row.append(h("i", {class: "is-dot"}, "."));
            row.append(h("i", {class: i < prefix ? "is-net" : "is-host"}, b[i]));
        }
        return row;
    }
    function paint() {
        clear(out);
        const q = readInput(text);
        if (!q) { out.append(h("p", {class: "itl-empty"}, "Belə yazın: 192.168.10.37/26 və ya 192.168.10.37 255.255.255.192")); return; }
        const r = describe(q);
        out.append(h("div", {class: "itl-calc-grid"},
            cell("Şəbəkə", `${r.network}/${r.prefix}`), cell("Maska", r.mask), cell("Wildcard (ACL)", r.wildcard), cell("Yayım", r.broadcast),
            cell("İlk ünvan", r.first), cell("Son ünvan", r.last), cell("Cihaz sayı", String(r.hosts)), h("div", {class: "itl-calc-cell"}, h("span", {}, "Növü"), h("b", {}, r.scope))),
        binary(q.ip, q.prefix), h("p", {class: "itl-calc-key"}, h("i", {class: "is-net"}, "şəbəkə bitləri"), " · ", h("i", {class: "is-host"}, "cihaz bitləri")),
        ROLE_AZ[r.role] ? h("p", {class: "itl-calc-note"}, ROLE_AZ[r.role]) : "");
        if (q.prefix >= 30) return;
        const choices = [1, 2, 3, 4].map(d => q.prefix + d).filter(p => p <= 30);
        if (!choices.includes(next)) next = choices[0];
        const parts = split(q, next);
        out.append(h("div", {class: "itl-calc-split"}, h("span", {}, "Böl:"), choices.map(p => h("button", {type: "button", class: ["itl-chip", p === next && "is-on"], "aria-pressed": String(p === next), onClick: () => { next = p; paint(); }}, `${2 ** (p - q.prefix)} × /${p}`))),
            h("table", {class: "itl-calc-table"}, h("thead", {}, h("tr", {}, ["Alt-şəbəkə", "Cihazlar üçün aralıq", "Yayım", "Say"].map(t => h("th", {scope: "col"}, t)))),
                h("tbody", {}, parts.rows.map(x => h("tr", {}, h("td", {}, `${x.network}/${x.prefix}`), h("td", {}, `${x.first} – ${x.last}`), h("td", {}, x.broadcast), h("td", {}, String(x.hosts)))))));
    }
    paint();
    return {refresh() {}, dispose() { clear(el); }};
}
