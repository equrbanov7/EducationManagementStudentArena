// İT laboratoriyası — topologiya çəkimi: cihaz düyünləri və kabel xətləri (SVG). Vəziyyət `lab.engine`-dən oxunur.
import {s} from "./dom.js";
import {icon} from "./icons.js";
import {powerState} from "./windows.js";

export const NODE_R = 34;
const FALLBACK_CABLE = {data: "#3ea6ff", console: "#7dd3fc", power: "#6b7280", voice: "#d1d5db"};

/** Cihazın əsas IP ünvanı (etiket üçün): ilk ünvanlı port, sonra SVI; DHCP gözləyirsə «DHCP…». */
export function primaryIp(lab, dev) {
    for (const p of dev.ports) if (p.l3?.ip && p.role !== "bmc") return `${p.l3.ip}/${p.l3.mask}`;
    for (const [id, svi] of Object.entries(dev.cfg?.svis || {})) if (svi?.ip) return `${svi.ip}/${svi.mask} · Vlan${id}`;
    for (const sub of Object.values(dev.cfg?.subifs || {})) if (sub?.ip) return `${sub.ip}/${sub.mask}`;
    if (dev.ports.some(p => p.l3?.dhcp)) return "DHCP…";
    return "";
}

/** Port LED vəziyyəti: "ok" (yaşıl) | "warn" (kəhrəba) | "off" | "err" (qırmızı). */
export function portLed(lab, devId, portId) {
    const dev = lab.dev(devId), port = lab.port({dev: devId, port: portId});
    if (!dev || !port) return "off";
    let st = null;
    try { st = lab.engine?.portState?.(devId, portId) || null; } catch { st = null; }
    if (st) {
        if (st.oper === "err") return "err";
        if (st.up) return st.warn || (st.reason && st.reason !== "ok") ? "warn" : "ok";
        return "off";
    }
    const peer = lab.peer({dev: devId, port: portId});
    const up = d => !!d && d.power.on && d.power.fed !== false;
    if (!peer || !up(dev) || !up(peer.dev)) return "off";
    if (peer.link.ok === false) return "err";
    return port.admin !== false && peer.port.admin !== false ? "ok" : "off";
}

export function cableColor(lab, link) {
    const c = lab.cables[link.cable];
    return c?.color && c.color !== "#111827" ? c.color : FALLBACK_CABLE[c?.kind || "data"];
}

/** Yayım fırtınasında olan kommutatorlar (STP-siz dövrə). Mühərrik nəticəni yaddaşda saxlayır — hər çəkilişdə ucuzdur. */
export function stormDevices(lab) {
    try { return new Set((lab.engine?.loops?.() || []).flatMap(l => l.devices)); } catch { return new Set(); }
}

export function drawNode(ui, dev, {selected = false, dim = false} = {}) {
    const lab = ui.lab;
    let st = powerState(lab, dev);
    if (st.cls === "ok" && stormDevices(lab).has(dev.id)) st = {cls: "warn", text: "yayım fırtınası"};
    const ip = primaryIp(lab, dev);
    const ico = icon(dev.kind, {size: 60});
    ico.setAttribute("x", "-30"); ico.setAttribute("y", "-34");
    const g = s("g", {class: ["itl-node", selected && "is-sel", dim && "is-dim", `is-${st.cls}`], transform: `translate(${dev.pos.x} ${dev.pos.y})`,
        tabindex: "0", role: "button", "aria-label": `${dev.name}${ip ? ", " + ip : ""}, ${st.text}`, dataset: {dev: dev.id}},
    s("ellipse", {class: "itl-node-halo", cx: 0, cy: 2, rx: 42, ry: 36}),
    ico,
    s("circle", {class: `itl-node-led is-${st.cls}`, cx: 24, cy: -24, r: 4.5}),
    s("text", {class: "itl-node-name", x: 0, y: 44, "text-anchor": "middle"}, dev.name),
    ip && s("text", {class: "itl-node-ip", x: 0, y: 58, "text-anchor": "middle"}, ip));
    if (!dev.place?.rack && lab.model(dev)?.rack) g.append(s("title", {}, "Rəfə quraşdırılmayıb"));
    return g;
}

/** Kvadratik əyri üzərində nöqtə və istiqamət. */
function along(a, c, b, t) {
    const u = 1 - t;
    return {x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y};
}

/**
 * Kabel xətti. index/total — eyni cüt arasında neçənci xətt (paralel xətlər əyilir).
 * opts: {labels, selected, virtual}
 */
export function drawLink(ui, link, a, b, index, total, opts = {}) {
    const lab = ui.lab;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const kind = lab.cables[link.cable]?.kind || "data";
    let bend = (index - (total - 1) / 2) * 22;
    if (kind === "console" && total === 1) bend = 26;
    const c = {x: (a.x + b.x) / 2 + nx * bend * 2, y: (a.y + b.y) / 2 + ny * bend * 2};
    const d = `M${a.x} ${a.y} Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x} ${b.y}`;
    const ledA = opts.virtual ? "ok" : portLed(lab, link.a.dev, link.a.port), ledB = opts.virtual ? "ok" : portLed(lab, link.b.dev, link.b.port);
    const up = ledA !== "off" && ledB !== "off" && ledA !== "err" && ledB !== "err";
    const storming = up && !opts.virtual && kind === "data" && [link.a.dev, link.b.dev].every(id => stormDevices(lab).has(id));
    const g = s("g", {class: ["itl-link", storming && "is-storm", `is-${kind}`, up ? "is-up" : "is-down", opts.selected && "is-sel", opts.virtual && "is-virtual", link.ok === false && "is-broken"],
        dataset: opts.virtual ? {} : {link: link.id}});
    g.append(s("path", {class: "itl-link-hit", d}));
    g.append(s("path", {class: "itl-link-line", d, stroke: opts.virtual ? "#4fc3e8" : cableColor(lab, link)}));
    if (opts.virtual) return g;
    const tDot = Math.min(0.42, (NODE_R + 8) / len);
    const labAt = deg => Math.min(0.44, (NODE_R + 24 + Math.min(64, Math.max(0, (deg || 1) - 1) * 16)) / len);
    const pa = along(a, c, b, tDot), pb = along(a, c, b, 1 - tDot);
    g.append(s("circle", {class: `itl-link-dot is-${ledA}`, cx: pa.x.toFixed(1), cy: pa.y.toFixed(1), r: 4}));
    g.append(s("circle", {class: `itl-link-dot is-${ledB}`, cx: pb.x.toFixed(1), cy: pb.y.toFixed(1), r: 4}));
    if (opts.labels && len > 150) {
        const la = along(a, c, b, labAt(opts.degA)), lb = along(a, c, b, 1 - labAt(opts.degB));
        const off = 11;
        g.append(s("text", {class: "itl-link-port", x: (la.x + nx * off).toFixed(1), y: (la.y + ny * off + 3).toFixed(1), "text-anchor": "middle"}, link.a.port));
        g.append(s("text", {class: "itl-link-port", x: (lb.x + nx * off).toFixed(1), y: (lb.y + ny * off + 3).toFixed(1), "text-anchor": "middle"}, link.b.port));
    }
    if (link.label && len > 220) {
        const m = along(a, c, b, 0.5);
        g.append(s("text", {class: "itl-link-label", x: m.x.toFixed(1), y: (m.y - 6).toFixed(1), "text-anchor": "middle"}, link.label));
    }
    if (link.ok === false) {
        const m = along(a, c, b, 0.5);
        g.append(s("path", {class: "itl-link-cut", d: `M${m.x - 6} ${m.y - 6}l12 12M${m.x + 6} ${m.y - 6}l-12 12`}));
    }
    return g;
}

/** Görünən xətlərin siyahısı: [{link, a:{x,y}, b:{x,y}, index, total, virtual?}] */
export function linkLayout(lab, visibleIds, {power = false} = {}) {
    const rows = [], groups = new Map();
    for (const link of Object.values(lab.world.links)) {
        if (!visibleIds.has(link.a.dev) || !visibleIds.has(link.b.dev) || link.a.dev === link.b.dev) continue;
        if (!power && (lab.cables[link.cable]?.kind === "power")) continue;
        const key = [link.a.dev, link.b.dev].sort().join("|");
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(link);
    }
    const degree = new Map();
    for (const list of groups.values()) for (const link of list) for (const end of [link.a.dev, link.b.dev]) degree.set(end, (degree.get(end) || 0) + 1);
    for (const list of groups.values()) {
        list.forEach((link, index) => {
            // paralel xətlərin əyilmə istiqaməti sabit qalsın deyə uclar id sırası ilə götürülür
            const flip = link.a.dev > link.b.dev;
            const A = lab.dev(link.a.dev).pos, B = lab.dev(link.b.dev).pos;
            rows.push({link, a: A, b: B, index: flip ? list.length - 1 - index : index, total: list.length, degA: degree.get(link.a.dev), degB: degree.get(link.b.dev)});
        });
    }
    for (const dev of Object.values(lab.world.devices)) {
        const host = dev.place?.host;
        if (host && visibleIds.has(dev.id) && visibleIds.has(host)) rows.push({link: {id: `v:${dev.id}`, a: {dev: dev.id}, b: {dev: host}, cable: ""}, a: dev.pos, b: lab.dev(host).pos, index: 0, total: 1, virtual: true});
    }
    return rows;
}

export function gridDefs(id) {
    return s("defs", {},
        s("pattern", {id: `${id}-s`, width: 24, height: 24, patternUnits: "userSpaceOnUse"}, s("circle", {cx: 1, cy: 1, r: 1, class: "itl-topo-griddot"})),
        s("pattern", {id: `${id}-l`, width: 120, height: 120, patternUnits: "userSpaceOnUse"},
            s("rect", {width: 120, height: 120, fill: `url(#${id}-s)`}), s("path", {d: "M120 0H0V120", class: "itl-topo-gridline"})));
}
