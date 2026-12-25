// İT laboratoriyası — «Server otağı» görünüşünün kiçik HUD paneli: xətlər üzrə qida yükü, UPS batareyası,
// rəflərin temperaturu və xəbərdarlıqlar (klik → cihaza fokus). Yalnız GÖZLƏ görünən şeylər göstərilir:
// nasazlıq axtarışı (ticket) rejimində kabel problemləri burada açılmır — onları LED-lərdən tapmaq lazımdır.
// Qəza təlimi: hər xəttin yanında «Gərginliyi kəs / Bərpa et» — {type:"mains-fail", feed} nasazlığını yazır/silir;
// nəyin işlək qaldığı LED-lərdən, UPS-in batareya ehtiyatı isə bu paneldən (lab.tick ilə azalır) görünür.
import {h, clear} from "./dom.js";

const kw = w => (w >= 1000 ? `${(w / 1000).toFixed(2).replace(".", ",")} kVt` : `${Math.round(w)} Vt`);
const deg = c => `${String(Math.round(c * 10) / 10).replace(".", ",")} °C`;

export function createHud(ui, container, opts = {}) {
    const lab = ui.lab;
    let open = !ui.isNarrow?.(), sig = "";
    const body = h("div", {class: "itl-rack-hud__body"});
    const toggle = h("button", {type: "button", class: "itl-rack-hud__toggle", "aria-expanded": String(open), "aria-label": "Otaq panelini yığ / aç",
        onClick: () => { open = !open; root.classList.toggle("is-closed", !open); toggle.setAttribute("aria-expanded", String(open)); opts.onToggle?.(); }}, "Otağın vəziyyəti");
    const root = h("aside", {class: ["itl-rack-hud", !open && "is-closed"], "aria-label": "Otağın vəziyyəti: qida, temperatur, xəbərdarlıqlar"}, toggle, body);
    container.append(root);

    function bar(pct, level) {
        return h("span", {class: ["itl-rack-meter", level && `is-${level}`], role: "img", "aria-label": `${pct} faiz`},
            h("span", {class: "itl-rack-meter__fill", vars: {"--p": `${Math.max(0, Math.min(100, pct))}%`}}));
    }

    /** Xətti kəsir / bərpa edir və nəticəni bir cümlə ilə deyir (nə söndü, hansı UPS batareyaya keçdi). */
    function drill(feed, cut) {
        const P = lab.physical, devs = () => Object.values(lab.world.devices).filter(d => d.kind !== "vm");
        const alive = d => !!d.power.on && d.power.fed !== false;
        const before = new Set(devs().filter(alive).map(d => d.id));
        if (cut) P.fault({type: "mains-fail", feed}); else P.clearFault({type: "mains-fail", feed});
        P.recompute();
        ui.flag?.(cut ? "mains-cut" : "mains-restore");
        if (!cut) { ui.toast?.(`Xətt ${feed}: şəbəkə gərginliyi bərpa olundu.`, "ok"); return refresh(); }
        const dark = devs().filter(d => d.kind !== "pdu" && d.kind !== "ups" && before.has(d.id) && !alive(d)).map(d => d.name);
        const batt = devs().filter(d => d.kind === "ups" && P.load(d.id).onBattery).map(d => d.name);
        const cabled = devs().some(d => d.kind === "pdu" || d.kind === "ups" ? d.cfg?.feed === feed : false);
        const parts = [`Xətt ${feed}: şəbəkə gərginliyi kəsildi.`];
        if (dark.length) parts.push(`Söndü: ${dark.slice(0, 4).join(", ")}${dark.length > 4 ? ` və daha ${dark.length - 4}` : ""}.`);
        if (batt.length) parts.push(`Batareyaya keçdi: ${batt.join(", ")}.`);
        if (!dark.length && !batt.length) parts.push(cabled ? "Heç bir cihaz sönmədi — ehtiyat işləyir." : "Bu xətdən heç nə qidalanmır: ona PDU/UPS qoşulmayıb.");
        ui.toast?.(parts.join(" "), dark.length ? "warn" : "ok");
        refresh();
    }

    function collect() {
        const P = lab.physical;
        if (!P) return null;
        const room = P.room();
        const feeds = ["A", "B"].map(f => ({id: f, ...P.load(f)}));
        const ups = Object.values(lab.world.devices).filter(d => d.kind === "ups").map(d => ({id: d.id, name: d.name, on: d.power.on, ...P.load(d.id)}));
        const racks = Object.values(lab.world.racks).map(r => ({id: r.id, name: r.name, ...P.thermal(r.id), load: P.load(r.id)}));
        let warns = P.warnings();
        if (ui.scenario?.mode === "ticket") warns = warns.filter(w => w.code !== "cable");
        return {strict: room.strictPower, ambient: Math.round(room.ambientC * 10) / 10, feeds, ups, racks, warns};
    }

    function refresh() {
        const data = collect();
        if (!data) return;
        const next = JSON.stringify(data);
        if (next === sig) return;
        sig = next;
        const held = body.contains(document.activeElement) ? document.activeElement.getAttribute("data-feed") : null;   // fokus itməsin
        clear(body);
        const power = h("section", {class: "itl-rack-hud__sec"}, h("h5", null, "Qida"));
        for (const f of data.feeds) {
            const level = !f.ok ? "err" : f.pct > 100 ? "err" : f.pct > 80 ? "warn" : "";
            power.append(h("div", {class: ["itl-rack-hud__row", !f.ok && "is-dead"]},
                h("span", {class: ["itl-rack-feeddot", `is-${f.id}`]}, f.id),
                h("span", {class: "itl-rack-hud__label"}, f.ok ? `Xətt ${f.id}` : `Xətt ${f.id} — kəsilib`),
                opts.allowMainsDrill === false ? null : h("button", {type: "button", class: ["itl-rack-chip", "itl-rack-hud__cut", !f.ok && "is-on"], "aria-pressed": String(!f.ok), "data-feed": f.id,
                    "aria-label": f.ok ? `Xətt ${f.id}: şəbəkə gərginliyini kəs` : `Xətt ${f.id}: şəbəkə gərginliyini bərpa et`,
                    title: f.ok ? "Qəza təlimi: şəbəkə gərginliyini kəs — nəyin işlək qaldığına baxın" : "Şəbəkə gərginliyini bərpa et",
                    onClick: () => drill(f.id, f.ok)}, f.ok ? "Gərginliyi kəs" : "Bərpa et"),
                f.maxWatts ? bar(f.pct, level) : null,
                h("span", {class: "itl-rack-hud__val"}, f.maxWatts ? `${kw(f.watts)} / ${kw(f.maxWatts)}` : "qoşulmayıb")));
        }
        for (const u of data.ups) {
            power.append(h("div", {class: "itl-rack-hud__row"},
                h("span", {class: ["itl-rack-feeddot", "is-U"]}, "↯"),
                h("span", {class: "itl-rack-hud__label"}, u.name),
                bar(u.battPct ?? 100, u.onBattery ? (u.battPct <= 20 ? "err" : "warn") : ""),
                h("span", {class: "itl-rack-hud__val"}, !u.on ? "söndürülüb" : u.onBattery ? `batareya ${u.battPct} % · ≈ ${u.runtimeMin} dəq` : `${u.battPct} % · yük ${u.pct} %`)));
        }
        const strictBtn = h("button", {type: "button", class: ["itl-rack-chip", data.strict && "is-on"], "aria-pressed": String(data.strict),
            title: "Yandırılıbsa rəfdəki hər cihaz PDU/UPS-ə qida kabeli ilə taxılmalıdır; söndürülübsə kabelsiz cihaz bina şəbəkəsindən qidalı sayılır.",
            onClick: () => { lab.physical.strict(!data.strict); ui.touch?.(); }}, data.strict ? "Real qida: açıq" : "Real qida: qapalı");
        if (opts.allowStrictToggle !== false) power.append(strictBtn);
        const heat = h("section", {class: "itl-rack-hud__sec"}, h("h5", null, "İstilik"));
        heat.append(h("div", {class: "itl-rack-hud__row"}, h("span", {class: "itl-rack-hud__label"}, "Otaq"), h("span", {class: "itl-rack-hud__val"}, deg(data.ambient))));
        for (const r of data.racks) {
            heat.append(h("div", {class: ["itl-rack-hud__row", r.level !== "ok" && `is-${r.level === "crit" ? "err" : "warn"}`]},
                h("span", {class: "itl-rack-hud__label"}, `${r.name} · giriş`),
                h("span", {class: "itl-rack-hud__val"}, `${deg(r.inletC)} · ${kw(r.watts)} · ${Math.round(r.btu).toLocaleString("az").replace(/,/g, " ")} BTU/saat`)));
        }
        const warn = h("section", {class: "itl-rack-hud__sec"}, h("h5", null, `Xəbərdarlıqlar${data.warns.length ? ` (${data.warns.length})` : ""}`));
        if (!data.warns.length) warn.append(h("p", {class: "itl-rack-hud__ok"}, "Qida, soyutma və montaj qaydasındadır."));
        const list = h("ul", {class: "itl-rack-hud__warns"});
        for (const w of data.warns.slice(0, 12)) {
            list.append(h("li", null, h("button", {type: "button", class: ["itl-rack-hud__warn", `is-${w.level}`],
                onClick: () => opts.focus?.(w)}, w.text)));
        }
        if (data.warns.length) warn.append(list);
        body.append(power, heat, warn);
        if (held) body.querySelector(`[data-feed="${held}"]`)?.focus?.();
    }
    refresh();
    return {refresh, isOpen: () => open, dispose() { root.remove(); }};
}
