// İT laboratoriyası — topologiyanın avtomatik düzülüşü (saf funksiyalar, DOM yoxdur).
// Qatlar rola görə: internet → şəbəkə ekranı → marşrutlaşdırıcı → nüvə (L3) → giriş kommutatoru → host-lar (server, ATS, AP, son cihazlar) → VM.
// Server/ATS və son cihazlar BİR sətirdədir: aralıq sətir olsaydı, kommutatordan aşağı gedən xətlər onların üstündən keçərdi.
export const LAYER_OF = {
    isp: 0, pstn: 0, firewall: 1, router: 2, l3switch: 3, switch: 4, patchpanel: 4, wallport: 4, kvm: 4,
    server: 5, nas: 5, pbx: 5, ap: 5, pc: 5, laptop: 5, phone: 5, printer: 5, vm: 6, pdu: 7, ups: 7,
};
const KIND_RANK = {server: 0, nas: 1, pbx: 2, ap: 3, printer: 4, pc: 5, laptop: 6, phone: 7};
const byRole = (a, b) => (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[b.kind] ?? 9) || a.name.localeCompare(b.name, "az", {numeric: true});
export const GAP_X = 150, GAP_Y = 130;
const HIDDEN_POWER = new Set(["pdu", "ups"]);

/** Topologiyada görünən cihazlar (enerji avadanlığı yalnız `power` açıqdırsa). */
export function visibleDevices(world, {power = false} = {}) {
    return Object.values(world.devices).filter(d => power || !HIDDEN_POWER.has(d.kind));
}

function neighbours(world) {
    const map = new Map();
    const add = (a, b) => { if (!map.has(a)) map.set(a, new Set()); map.get(a).add(b); };
    for (const link of Object.values(world.links)) { add(link.a.dev, link.b.dev); add(link.b.dev, link.a.dev); }
    for (const dev of Object.values(world.devices)) if (dev.place?.host) { add(dev.id, dev.place.host); add(dev.place.host, dev.id); }
    return map;
}

/**
 * Qatlı düzülüş: {devId: {x, y}}. Qat daxilində sıra — yuxarı qatdakı qonşuların orta mövqeyinə görə
 * (xətlərin kəsişməsini azaldır); bir neçə keçid edilir.
 */
export function autoLayout(world, opts = {}) {
    const devs = visibleDevices(world, opts);
    const nb = neighbours(world);
    const layers = new Map();
    for (const dev of devs) {
        const layer = LAYER_OF[dev.kind] ?? 5;
        if (!layers.has(layer)) layers.set(layer, []);
        layers.get(layer).push(dev);
    }
    const order = [...layers.keys()].sort((a, b) => a - b);
    const slot = new Map();
    const place = list => list.forEach((dev, i) => slot.set(dev.id, i - (list.length - 1) / 2));
    for (const key of order) { layers.get(key).sort(byRole); place(layers.get(key)); }
    const bary = (dev, fallback) => {
        const ns = [...(nb.get(dev.id) || [])].filter(id => slot.has(id));
        return ns.length ? ns.reduce((sum, id) => sum + slot.get(id), 0) / ns.length : fallback;
    };
    for (let pass = 0; pass < 4; pass++) {
        const seq = pass % 2 ? [...order].reverse() : order;
        for (const key of seq) {
            const list = layers.get(key);
            const score = new Map(list.map(dev => [dev.id, bary(dev, slot.get(dev.id))]));
            list.sort((a, b) => score.get(a.id) - score.get(b.id) || byRole(a, b));
            place(list);
        }
    }
    const out = {};
    let y = 0;
    order.forEach((key, row) => {
        const list = layers.get(key);
        // çox geniş qat iki sıraya bölünür (şahmat) ki, ekrana sığsın; geniş sətrə xətlər yastı düşməsin deyə əlavə məsafə verilir
        const wrap = list.length > 8 ? Math.ceil(list.length / 2) : list.length;
        if (row) y += GAP_Y + (wrap > 4 ? 50 : 0);
        list.forEach((dev, i) => {
            const col = i % wrap, sub = Math.floor(i / wrap);
            out[dev.id] = {x: Math.round((col - (wrap - 1) / 2) * GAP_X + (sub ? GAP_X / 2 : 0)), y: Math.round(y + sub * 116)};
        });
        if (list.length > wrap) y += 116;
    });
    return out;
}

/** Yeni cihaz üçün boş yer: (x0,y0)-dan başlayaraq spiral üzrə, mövcud cihazlardan ən azı `min` px aralı. */
export function freeSpot(world, x0 = 0, y0 = 0, min = 96) {
    const taken = Object.values(world.devices).filter(d => d.pos).map(d => d.pos);
    const clear = (x, y) => taken.every(p => Math.hypot(p.x - x, p.y - y) >= min);
    if (clear(x0, y0)) return {x: x0, y: y0};
    for (let ring = 1; ring < 12; ring++) {
        for (let i = 0; i < ring * 8; i++) {
            const a = (i / (ring * 8)) * Math.PI * 2;
            const x = Math.round(x0 + Math.cos(a) * ring * 110), y = Math.round(y0 + Math.sin(a) * ring * 90);
            if (clear(x, y)) return {x, y};
        }
    }
    return {x: x0 + taken.length * 12, y: y0 + taken.length * 12};
}

/** Rol sətrində (y) boş sütun: mərkəzdən növbə ilə sağa-sola (0, +1, −1, +2, …). */
export function rowSpot(world, y, min = 110) {
    const taken = Object.values(world.devices).filter(d => d.pos).map(d => d.pos);
    for (let i = 0; i < 60; i++) {
        const x = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * GAP_X;
        if (taken.every(p => Math.hypot(p.x - x, p.y - y) >= min)) return {x, y};
    }
    return freeSpot(world, 0, y);
}

/** Mövqeyi olmayan cihazlara yer verir (rol qatına uyğun sətirdə). Dəyişiklik olubsa true. */
export function ensurePositions(world) {
    let changed = false;
    for (const dev of Object.values(world.devices)) {
        if (dev.pos && Number.isFinite(dev.pos.x) && Number.isFinite(dev.pos.y)) continue;
        dev.pos = rowSpot(world, (LAYER_OF[dev.kind] ?? 5) * GAP_Y);
        changed = true;
    }
    return changed;
}

/** `pad` — yanlardan; `up`/`down` — yuxarıdan və aşağıdan (ad və IP düyünün altında yazılır). */
export function boundsOf(points, pad = 80, up = pad, down = pad) {
    if (!points.length) return {x: -400, y: -250, w: 800, h: 500};
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const p of points) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }
    return {x: x1 - pad, y: y1 - up, w: x2 - x1 + pad * 2, h: y2 - y1 + up + down};
}

/** İzin cihaz ardıcıllığı: Hop siyahısından təkrarsız ardıcıl cihaz id-ləri (animasiya yolu). */
export function pathOfHops(world, src, hops) {
    const path = [];
    const push = id => { if (id && world.devices[id] && path[path.length - 1] !== id) path.push(id); };
    push(src);
    for (const hop of hops || []) push(hop.dev);
    return path;
}
