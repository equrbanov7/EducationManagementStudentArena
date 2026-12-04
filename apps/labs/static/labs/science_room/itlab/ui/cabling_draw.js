// İT laboratoriyası — kabellərin çəkilməsi: marşrut (sallanan əyri / yan kanal / döşəmə və tavan nimçəsi),
// rənglər, etiket bayraqcığı, bir ucu görünməyən kabelin «quyruğu», seçilən kabelin pəncərəsi (etiket, uzunluq,
// baxış nəticəsi, «Çıxar»). Lövbərlər rack_draw / rack_office tərəfindən scene.anchors-a yazılır.
import {s, h} from "./dom.js";
import {cableStyle} from "./faceplate_parts.js";

const fmt = n => String(Math.round(n * 10) / 10).replace(".", ",");

/** Küncləri yumrulanmış sınıq xətt. */
export function roundedPath(pts, r = 14) {
    const p = pts.filter((q, i) => i === 0 || Math.abs(q[0] - pts[i - 1][0]) + Math.abs(q[1] - pts[i - 1][1]) > 0.5);
    if (p.length < 2) return "";
    let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
    for (let i = 1; i < p.length - 1; i++) {
        const [x0, y0] = p[i - 1], [x1, y1] = p[i], [x2, y2] = p[i + 1];
        const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
        const k = Math.min(r, l1 / 2, l2 / 2);
        const ax = x1 - (x1 - x0) / l1 * k, ay = y1 - (y1 - y0) / l1 * k, bx = x1 + (x2 - x1) / l2 * k, by = y1 + (y2 - y1) / l2 * k;
        d += `L${ax.toFixed(1)} ${ay.toFixed(1)}Q${x1.toFixed(1)} ${y1.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
    }
    const last = p[p.length - 1];
    return `${d}L${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
}

const dropY = a => (a.kind === "side" ? a.y : a.by != null ? a.by + (a.kind === "office" ? 0 : 0.4) : a.y + 16);

/** İki lövbər arasında marşrut. E — görünüşlər (id → {laneL, laneR, floorY}); i — zolaq nömrəsi. → {d, tag:[x,y]} */
export function route(a, b, E, i, ceilY = 63) {
    const off = 7 + (i % 7) * 6.2;
    const ea = E[a.elev], eb = E[b.elev];
    if (a.elev === b.elev && a.kind !== "office") {
        const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
        if (a.kind !== "side" && b.kind !== "side" && dy < 64 && dx < 420) {            // qonşu portlar: sallanan əyri
            const sag = 22 + dx * 0.16 + dy * 0.25 + (i % 4) * 3;
            const y = Math.max(a.y, b.y) + sag;
            return {d: `M${a.x} ${a.y}C${a.x} ${y} ${b.x} ${y} ${b.x} ${b.y}`, tag: [(a.x + b.x) / 2, y - sag * 0.25]};
        }
        const sideAnchor = a.kind === "side" ? a : b.kind === "side" ? b : null;
        const left = sideAnchor ? sideAnchor.x < (ea.laneL + ea.laneR) / 2 : (a.x + b.x) / 2 < (ea.laneL + ea.laneR) / 2;
        const lx = left ? ea.laneL - off : ea.laneR + off;
        const ya = dropY(a) - (a.kind === "side" ? 0 : (i % 3 - 1) * 2.6), yb = dropY(b) - (b.kind === "side" ? 0 : (i % 3 - 1) * 2.6);
        return {d: roundedPath([[a.x, a.y], [a.x, ya], [lx, ya], [lx, yb], [b.x, yb], [b.x, b.y]]), tag: [lx, (ya + yb) / 2]};
    }
    const ceil = a.tray === "ceil" || b.tray === "ceil";
    const trayY = ceil ? ceilY : Math.max(ea?.floorY || 0, eb?.floorY || 0) + 24 + (i % 6) * 7;
    const leg = (p, e, other) => {
        if (p.kind === "office") return ceil && p.tray === "ceil" ? [[p.x, p.y], [p.x - 30 - (i % 3) * 8, p.y], [p.x - 30 - (i % 3) * 8, trayY]] : [[p.x, p.y], [p.x, dropY(p)], [p.x, trayY]];
        const lx = other.x > p.x ? e.laneR + off : e.laneL - off;
        return [[p.x, p.y], [p.x, dropY(p)], [lx, dropY(p)], [lx, trayY]];
    };
    const pa = leg(a, ea, b), pb = leg(b, eb, a).reverse();
    return {d: roundedPath([...pa, ...pb]), tag: [(pa[pa.length - 1][0] + pb[0][0]) / 2, trayY]};
}

function cableNode(ui, link, d, opts = {}) {
    const lab = ui.lab, st = cableStyle(lab, link.cable);
    const A = lab.world.devices[link.a.dev], B = lab.world.devices[link.b.dev];
    const g = s("g", {class: ["itl-rack-cable", opts.stub && "itl-rack-cable--stub", opts.fresh && "is-new"], "data-link": link.id, "data-cable": link.cable, tabindex: 0, role: "button",
        "aria-label": `Kabel: ${A?.name || link.a.dev} ${link.a.port} ↔ ${B?.name || link.b.dev} ${link.b.port}`});
    g.append(s("path", {class: "itl-rack-cable__shadow", d, "stroke-width": st.w + 3.5}),
        s("path", {class: "itl-rack-cable__body", d, stroke: st.color, "stroke-width": st.w, pathLength: 1}),
        s("path", {class: "itl-rack-cable__shine", d, stroke: st.edge || "#ffffff", "stroke-width": Math.max(1, st.w * 0.26)}));
    if (st.stripe) g.append(s("path", {class: "itl-rack-cable__stripe", d, stroke: st.stripe, "stroke-width": st.w * 0.42, "stroke-dasharray": "9 9"}));
    if (st.flat) g.append(s("path", {class: "itl-rack-cable__stripe", d, stroke: "#3a86b8", "stroke-width": 1.2}));
    g.append(s("path", {class: "itl-rack-cable__hit", d, "stroke-width": Math.max(16, st.w + 10)}));
    return g;
}

function flag(x, y, text, cls) {
    const w = Math.max(26, text.length * 5.4 + 10);
    return s("g", {class: ["itl-rack-cabletag", cls], transform: `translate(${x - w / 2} ${y - 7})`, "pointer-events": "none"},
        s("rect", {x: 0, y: 0, width: w, height: 14, rx: 2.5}), s("text", {x: w / 2, y: 10.4, "font-size": 9, "text-anchor": "middle"}, text));
}

/**
 * Kabel qatını yenidən qurur. scene = {anchors: Map, elevs: {id→elev}}; prev — əvvəlki link id-ləri (animasiya üçün).
 * → {node, ids:Set}
 */
export function drawCables(ui, scene, prev) {
    const lab = ui.lab, layer = s("g", {class: "itl-rack-cables"});
    const ids = new Set();
    let i = 0, stubs = 0;
    const links = Object.values(lab.world.links).sort((x, y) => (x.cable === "power-c13") - (y.cable === "power-c13"));
    for (const link of links) {
        const a = scene.anchors.get(`${link.a.dev}:${link.a.port}`), b = scene.anchors.get(`${link.b.dev}:${link.b.port}`);
        if (!a && !b) continue;
        ids.add(link.id);
        const fresh = !!prev && !prev.has(link.id);
        if (a && b) {
            const r = route(a, b, scene.elevs, i++);
            const node = cableNode(ui, link, r.d, {fresh});
            if (link.label) node.append(flag(r.tag[0], r.tag[1], link.label));
            layer.append(node);
            continue;
        }
        // bir ucu bu görünüşdə yoxdur (o biri üzdə / gizli): kanala gedən quyruq + hara getdiyi
        const p = a || b, far = a ? link.b : link.a, e = scene.elevs[p.elev];
        const off = 7 + (i++ % 7) * 6.2;
        const lx = p.kind === "office" ? p.x : p.x < (e.laneL + e.laneR) / 2 ? e.laneL - off : e.laneR + off;
        const y1 = dropY(p), y2 = y1 + 34 + (stubs++ % 7) * 19;
        const node = cableNode(ui, link, roundedPath([[p.x, p.y], [p.x, y1], [lx, y1], [lx, y2]]), {stub: true, fresh});
        const farDev = lab.world.devices[far.dev];
        node.append(flag(lx, y2 + 9, `→ ${farDev?.name || far.dev} ${far.port}`, "itl-rack-cabletag--far"));
        layer.append(node);
    }
    return {node: layer, ids};
}

/** Kabeli «çəkib çıxarma» animasiyası, sonra fn(). */
export function pullCable(root, linkId, fn) {
    const nodes = root ? [...root.querySelectorAll(`.itl-rack-cable[data-link="${linkId}"], .itl-rack-port[data-link="${linkId}"] .itl-rack-plug`)] : [];
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!nodes.length || reduce) return void fn();
    for (const n of nodes) n.classList.add("is-pulling");
    setTimeout(fn, 240);
}

/** Kabelin pəncərəsinin məzmunu (HTML). onDone() — bağlamaq üçün. Uzunluq: iri sahə + hazır dəyərlər (dərhal yazılır). */
export function cablePanel(ui, linkId, onDone, pull) {
    const lab = ui.lab, P = lab.physical, link = lab.world.links[linkId];
    if (!link) return null;
    const spec = lab.cables[link.cable] || {title: link.cable};
    const st = cableStyle(lab, link.cable);
    const name = end => `${lab.world.devices[end.dev]?.name || end.dev} · ${end.port}`;
    const getIssues = () => (P ? P.cableIssues(linkId) : link.ok === false ? ["damaged"] : []);
    const issues = getIssues();
    const label = h("input", {class: "itl-rack-input", type: "text", maxlength: 28, value: link.label || "", placeholder: "məs. SW1-Gi0/1 → PP1-07", "aria-label": "Kabelin etiketi"});
    const len = h("input", {class: "itl-rack-input itl-rack-input--len", type: "number", min: "0.5", step: "0.5", value: String(link.len ?? 2), "aria-label": "Kabelin uzunluğu, metr"});
    const diag = h("ul", {class: "itl-rack-pop__diag"}), presets = h("div", {class: "itl-rack-len__presets", role: "group", "aria-label": "Hazır uzunluqlar, metr"});
    const limit = h("small", {class: "itl-rack-len__max"});
    const plan = P?.suggestLength ? P.suggestLength(link.a, link.b) : null;
    const save = () => {
        if (!lab.world.links[linkId]) return;
        if (label.value.trim() !== (link.label || "")) { P ? P.setLabel(linkId, label.value) : (link.label = label.value.trim(), lab.changed("label", {link: linkId})); ui.flag?.("label"); }
        const n = Number(String(len.value).replace(",", "."));
        if (Number.isFinite(n) && n > 0 && n !== link.len) { P ? P.setLength(linkId, n) : (link.len = n, lab.changed("cable-len", {link: linkId})); ui.flag?.("cable-len"); }
    };
    function paint() {
        diag.replaceChildren();
        const now = getIssues();
        if (now.length) for (const code of now) diag.append(h("li", {class: "is-bad"}, P?.issueText(code) || code));
        else diag.append(h("li", {class: "is-ok"}, "Baxış: kabel və birləşdiricilər sağlam görünür."));
        const held = presets.contains(document.activeElement) ? document.activeElement.getAttribute("data-fk") : null;   // fokus itməsin
        presets.replaceChildren();
        const pick = (m, text, title) => h("button", {type: "button", class: ["itl-rack-chip", link.len === m && "is-on", spec.maxLen && m > spec.maxLen && "is-warn"], "aria-pressed": String(link.len === m),
            "data-fk": `len:${text}`, title: title || (spec.maxLen && m > spec.maxLen ? `${fmt(m)} m — bu kabel üçün həddən artıqdır (maks. ${fmt(spec.maxLen)} m)` : `${fmt(m)} m`),
            onClick: () => { len.value = String(m); save(); paint(); }}, text);
        for (const m of P?.lengthPresets?.() || [1, 3, 5, 10, 30, 100, 300, 1200]) presets.append(pick(m, fmt(m)));
        if (plan && plan !== link.len) presets.append(pick(plan, `plana görə ≈ ${fmt(plan)}`, "Rəflərin və otaqların planına görə təxmini uzunluq"));
        if (held) ([...presets.children].find(n => n.getAttribute("data-fk") === held) || presets.querySelector(".is-on"))?.focus?.();
        const over = spec.maxLen && link.len > spec.maxLen;
        limit.textContent = spec.maxLen ? `maks. ${fmt(spec.maxLen)} m${over ? " — keçilib!" : ""}` : "";
        limit.classList.toggle("is-bad", !!over);
    }
    label.addEventListener("keydown", ev => { if (ev.key === "Enter") { save(); onDone(); } });
    len.addEventListener("keydown", ev => { if (ev.key === "Enter") { save(); onDone(); } });
    len.addEventListener("change", () => { save(); paint(); });
    const btn = (text, cls, fn, title) => h("button", {type: "button", class: ["itl-rack-btn", cls], title: title || null, onClick: fn}, text);
    paint();
    return h("div", {class: "itl-rack-pop__body"},
        h("div", {class: "itl-rack-pop__head"}, h("span", {class: "itl-rack-swatch", vars: {"--c": st.color === "#101215" || st.color === "#1a1d21" ? "#59626e" : st.color}}), h("strong", null, spec.title)),
        h("p", {class: "itl-rack-pop__ends"}, name(link.a), h("span", {"aria-hidden": "true"}, " ↔ "), name(link.b)),
        diag,
        h("div", {class: "itl-rack-len"},
            h("label", {class: "itl-rack-len__main"}, h("span", null, "Uzunluq"), len, h("b", {"aria-hidden": "true"}, "m"), limit),
            presets),
        h("label", {class: "itl-rack-field"}, h("span", null, "Etiket"), label),
        h("div", {class: "itl-rack-pop__row"},
            btn("Yadda saxla", "is-primary", () => { save(); onDone(); }),
            btn("Yenidən tax", "", () => { P?.reseat(linkId); ui.toast?.("Birləşdiricilər çıxarılıb «çıqq» səsinə qədər yenidən taxıldı.", "ok"); onDone(); }, "Hər iki ucluğu çıxarıb möhkəm taxır"),
            issues.includes("damaged") ? btn("Yenisi ilə əvəz et", "", () => { P?.replaceCable(linkId); ui.toast?.("Kabel eyni növ yenisi ilə əvəz olundu.", "ok"); onDone(); }) : null,
            btn("Çıxar", "is-danger", () => { onDone(); pull(linkId); })));
}
