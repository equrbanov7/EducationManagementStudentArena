// NOS CLI — interfeys adlarının normallaşdırılması: "g0/1", "gi 0/1", "GigabitEthernet0/1", "te0/1", "vlan 10",
// "gi0/0.10" (alt-interfeys), "interface range gi0/1 - 4 , gi0/10". Cihazın real port id-ləri kataloqdan gəlir
// (Gi0/1, Te0/1, mgmt, wan…) — istifadəçi yazdığı ad həmin id-lərlə tutuşdurulur.
import {defineType} from "./parser.js";

export const IF_TYPES = [
    {long: "GigabitEthernet", short: "Gi", help: "GigabitEthernet IEEE 802.3z"},
    {long: "TenGigabitEthernet", short: "Te", help: "Ten Gigabit Ethernet"},
    {long: "FastEthernet", short: "Fa", help: "FastEthernet IEEE 802.3"},
    {long: "Vlan", short: "Vl", help: "Vlan interface"},
];

const DATA_MEDIA = new Set(["rj45", "sfp", "sfp+"]);

/** CLI-də «interface» kimi görünən portlar (konsol/güc/usb/səs portları yox). */
export function dataPorts(dev) {
    return dev.ports.filter(p => DATA_MEDIA.has(p.media));
}

function splitId(id) {
    const m = /^([A-Za-z]+)(\d[\d/]*)$/.exec(id);
    if (!m) return null;
    const type = IF_TYPES.find(t => t.short.toLowerCase() === m[1].toLowerCase() || t.long.toLowerCase() === m[1].toLowerCase());
    return type ? {type, num: m[2]} : null;
}

/** "Gi0/1" → "GigabitEthernet0/1"; tanınmayan id (mgmt, wan) olduğu kimi qalır. Alt-interfeys və Vlan da işləyir. */
export function longName(id) {
    const [base, sub] = String(id).split(".");
    const parts = splitId(base);
    const name = parts ? parts.type.long + parts.num : base;
    return sub === undefined ? name : `${name}.${sub}`;
}

export function shortName(id) {
    const [base, sub] = String(id).split(".");
    const parts = splitId(base);
    const name = parts ? parts.type.short + parts.num : base;
    return sub === undefined ? name : `${name}.${sub}`;
}

function typesFor(word) {
    const w = word.toLowerCase();
    return IF_TYPES.filter(t => t.long.toLowerCase().startsWith(w));
}

/** Yazılan tip + nömrəyə uyğun fiziki port. */
function findPort(dev, typeWord, num) {
    const types = typesFor(typeWord);
    for (const port of dataPorts(dev)) {
        const parts = splitId(port.id);
        if (parts && types.includes(parts.type) && parts.num === num) return port;
    }
    return null;
}

/**
 * Tokenlərdən interfeys istinadı oxuyur (1 və ya 2 token: "gi0/1" / "gi 0/1").
 * Qaytarır {n, value: ref} və ya null. ref = {kind:"phys", id, port} | {kind:"svi", id:"Vlan10", vlan} |
 * {kind:"sub", id:"Gi0/0.10", parent, n} — alt-interfeys/SVI yalnız opts.create ilə icazə verilən cihazlarda.
 */
export function readIf(toks, i, env) {
    const dev = env.dev;
    let text = toks[i].text;
    let n = 1;
    if (/^[A-Za-z-]+$/.test(text) && toks[i + 1] && /^\d[\d/.]*$/.test(toks[i + 1].text)) {
        text += toks[i + 1].text;
        n = 2;
    }
    const exact = dataPorts(dev).find(p => p.id.toLowerCase() === text.toLowerCase());
    if (exact) return {n, value: {kind: "phys", id: exact.id, port: exact}};
    const m = /^([A-Za-z]+)(\d[\d/]*)(?:\.(\d+))?$/.exec(text);
    if (!m) return null;
    const [, typeWord, num, sub] = m;
    const types = typesFor(typeWord);
    if (!types.length) return null;
    if (types.some(t => t.long === "Vlan") && sub === undefined && /^\d+$/.test(num)) {
        const vlan = Number(num);
        if (vlan < 1 || vlan > 4094 || !env.caps?.svi) return null;
        return {n, value: {kind: "svi", id: `Vlan${vlan}`, vlan}};
    }
    const port = findPort(dev, typeWord, num);
    if (!port) return null;
    if (sub === undefined) return {n, value: {kind: "phys", id: port.id, port}};
    if (!env.caps?.subif) return null;
    return {n, value: {kind: "sub", id: `${port.id}.${Number(sub)}`, parent: port, n: Number(sub)}};
}

/**
 * "gi0/1 - 4 , gi0/10 , te0/1-2" → [ref…] və ya null (səhv aralıq). Yalnız fiziki portlar və SVI-lər.
 */
export function readRange(text, env) {
    const out = [];
    for (const chunk of String(text).split(",")) {
        const m = /^\s*([A-Za-z]+)\s*((?:\d+\/)*)(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(chunk);
        if (!m) return null;
        const [, typeWord, slot, from, to] = m;
        const lo = Number(from), hi = Number(to ?? from);
        if (hi < lo) return null;
        for (let v = lo; v <= hi; v++) {
            const got = readIf([{text: `${typeWord}${slot}${v}`, pos: 0}], 0, env);
            if (!got || got.value.kind === "sub") return null;
            out.push(got.value);
        }
    }
    return out.length ? out : null;
}

defineType("if", {
    label: "<interface>", help: "Interface name",
    parse: readIf,
    rows: () => [...IF_TYPES.map(t => [t.long, t.help])],
});

/** Portun sıra nömrəsi (sıralama və STP port nömrəsi üçün). */
export function portIndex(dev, portId) {
    return dataPorts(dev).findIndex(p => p.id === portId) + 1;
}

/** İnterfeys id-lərini cihazdakı fiziki sıra ilə düzür (alt-interfeyslər valideyndən sonra, SVI-lər sonda). */
export function sortIfIds(dev, ids) {
    const rank = id => {
        const s = String(id);
        if (/^Vlan\d+$/.test(s)) return [1e6 + Number(s.slice(4)), 0];
        const [base, sub] = s.split(".");
        return [portIndex(dev, base) || 9e5, sub === undefined ? 0 : Number(sub) + 1];
    };
    return [...ids].sort((a, b) => {
        const ra = rank(a), rb = rank(b);
        return ra[0] - rb[0] || ra[1] - rb[1];
    });
}
