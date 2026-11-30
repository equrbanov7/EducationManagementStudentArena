// Kimya · Reaksiya masası — yan panel (seçilmiş qab, tərkib, reaksiyalar, klaviatura ilə idarə,
// təhlükəsizlik) və aşağı jurnal (temperatur və qaz qrafikləri, hadisələr cədvəli).
import {REAGENTS, SPECIES, pretty, formulaOf} from "./reactions_data.js";
import {contents, reactionList} from "./reactions_chem.js";

const OBS_COLORS = {gas: "#0284c7", ppt: "#7c3aed", color: "#db2777", hot: "#dc2626", cold: "#2563eb", foam: "#0d9488", boil: "#ea580c", none: "#64748b", fire: "#d97706", dis: "#ca8a04"};

/** Qabdakı müşahidələr (lövhə və panel üçün eyni siyahı). */
export function observations(v) {
    const out = [];
    if (v.broken) return out;
    const o = v.obs;
    const gases = Object.entries(o.gas).filter(([, r]) => r > 2e-6).map(([id]) => pretty(id));
    if (gases.length) out.push({k: "gas", text: `Qaz ayrılır: ${gases.join(", ")}`});
    const ppts = Object.entries(o.ppt).filter(([, r]) => r > 3e-6).map(([id]) => id);
    for (const id of ppts.slice(0, 2)) out.push({k: "ppt", text: `Çöküntü: ${pretty(id)} (${SPECIES[id]?.look || "bərk"})`});
    if (o.colorT > 0) out.push({k: "color", text: "Rəng dəyişir"});
    if (o.overflowT > 0) out.push({k: "foam", text: o.overflow > 0.5 && o.overflow >= (o.overflowLiq || 0) ? "Köpük qabdan daşır" : "Maye qabdan daşır"});
    else if (v.foam > 3) out.push({k: "foam", text: "Köpük əmələ gəlir"});
    if (o.boil > 0.02) out.push({k: "boil", text: "Qaynayır, buxar çıxır"});
    if (o.power > 4) out.push({k: "hot", text: "İstilik ayrılır"});
    else if (o.power < -1.5) out.push({k: "cold", text: "İstilik udulur (soyuyur)"});
    if (v.rxs.na_water?.active && v.rxs.na_water.rate * 368e3 > 450) out.push({k: "fire", text: "Alovlanır (H₂ yanır)"});
    if (o.dissolveT > 0) out.push({k: "dis", text: "Çöküntü həll olur"});
    if (o.splatterT > 0) out.push({k: "hot", text: "Sıçrayır!"});
    return out.map(x => ({...x, bg: OBS_COLORS[x.k]}));
}

export function createPanel(ctx, lab, api) {
    const {kit} = ctx, fmt = kit.fmt;
    const side = ctx.side;

    const selSec = side.section("Seçilmiş qab");
    const selChips = selSec.chips({options: lab.vessels.map(r => ({value: r.v.def.id, label: r.v.def.short})), value: lab.sel, onChange: id => api.select(id)});
    const read = selSec.readouts([
        {id: "V", label: "Mayenin həcmi", unit: "mL", digits: 1, color: "#0284c7"},
        {id: "T", label: "Temperatur (termometr)", color: "#dc2626"},
        {id: "P", label: "Təzyiq", color: "#7c3aed"},
        {id: "pH", label: "pH (hesablanmış)", color: "#db2777"},
        {id: "gas", label: "Ayrılan qaz (20 °C)", unit: "mL", digits: 0, color: "#0d9488"},
        {id: "foam", label: "Köpük", unit: "mL", digits: 0, color: "#64748b"},
    ]);

    const compSec = side.section("Tərkib", {note: "Hal: aq — sulu məhlul, b — bərk, m — maye, q — qaz."});
    const compBox = side.el("dl", "lab-readouts");
    compSec.host.append(compBox);
    const compEmpty = compSec.note("Qab boşdur.");

    const rxSec = side.section("Reaksiyalar");
    const rxBox = side.el("div");
    rxBox.style.display = "grid"; rxBox.style.gap = ".45rem";
    rxSec.host.append(rxBox);
    const obsBox = side.el("div", "lab-legend");
    obsBox.style.marginTop = ".5rem";
    rxSec.host.append(obsBox);

    const addSec = side.section("Əlavə et (klaviatura ilə)", {note: "Siçanla: şüşəni rəfdən tutub qabın üstünə gətirin və saxlayın."});
    let rid = "HCl", level = 1;
    addSec.chips({label: "Reaktiv", options: REAGENTS.map(r => ({value: r.id, label: formulaOf(r), title: r.name})), value: rid, onChange: v => { rid = v; }});
    addSec.chips({label: "Miqdar", options: [{value: 0, label: "Az"}, {value: 1, label: "Orta"}, {value: 2, label: "Çox"}], value: level, onChange: v => { level = v; }});
    addSec.note("Az/Orta/Çox: maye 2/10/25 mL, damcı 1/3/6, bərk 1/2/4 qaşıq.");
    addSec.button({label: "Seçilmiş qaba əlavə et", kind: "primary", onClick: () => api.add(rid, level)});

    const eqSec = side.section("Avadanlıq");
    const r1 = eqSec.row();
    r1.button({label: "Ştativə (ocaq)", onClick: () => api.move("tripod")});
    r1.button({label: "Plitəyə", onClick: () => api.move("plate")});
    const r2 = eqSec.row();
    r2.button({label: "Masaya", onClick: () => api.move("bench")});
    r2.button({label: "Lavaboya tök", onClick: () => api.move("sink")});
    const burnerBtn = eqSec.button({label: "Bunzen ocağını yandır", onClick: () => api.burner()});
    const plateSlider = eqSec.slider({label: "Plitənin gücü", min: 0, max: 100, step: 5, value: Math.round(lab.plate.power * 100), unit: "%", digits: 0,
        onInput: v => { lab.plate.power = v / 100; }, onChange: () => ctx.changed()});
    const r3 = eqSec.row();
    const stopBtn = r3.button({label: "Tıxac", onClick: () => api.stopper()});
    const thermoBtn = r3.button({label: "Termometr", onClick: () => api.thermo()});
    r3.button({label: "Qarışdır", onClick: () => api.stir()});
    const r4 = eqSec.row();
    r4.button({label: "Çöp sınağı (qazı tanı)", onClick: () => api.splint()});
    const splintBtn = r4.button({label: "Çöp: yanan", onClick: () => api.splintMode()});
    eqSec.button({label: "Təmizlə (masanı sıfırla)", kind: "danger", onClick: () => api.clean()});

    side.section("Təhlükəsizlik").note("Bu, yalnız virtual laboratoriyadır. Real laboratoriyada bu təcrübələri yalnız müəllimin nəzarəti ilə, qoruyucu eynək, əlcək və xalatla aparın. Natrium, qatı turşu, 30 %-li H₂O₂, gümüş, barium və qurğuşun duzları təhlükəlidir. Qatı turşunu suya tökün, suyu turşuya yox! Bağlı qabı heç vaxt qızdırmayın və içində qaz ayrılan qabı tıxacla bağlamayın.", "warn");
    side.section("Necə işləyir").note("Reaktiv şüşəsini rəfdən sürükləyib qabın üstünə gətirin — şüşə əyiləcək və maye tökülməyə başlayacaq (bərk maddə qaşıq-qaşıq düşür). Qabı ştativə (altına Bunzen ocağını qoyub kranı çevirin) və ya plitəyə aparın, termometri və şüşə çubuğu qaba salın, tıxacı kolbaya taxın. Ayrılan qazı tanımaq üçün plitənin yanındakı yanan çöpü qabın ağzına gətirin: hidrogen «pıq» edir, karbon qazında alov sönür, oksigendə közərən çöp (çöpə klik edin) yenidən alovlanır. Qabı başqa qabın üstünə gətirsəniz, içindəkini ora tökərsiniz; lavaboya gətirsəniz boşaldarsınız. Reaksiyalar yalnız qabda həqiqətən olan maddələrə görə gedir: məhdudlaşdırıcı reagent tükənəndə dayanır, istilik və qaz miqdarı tənliyə uyğun hesablanır.");

    const chartT = ctx.bottom.chart({title: "Temperatur (termometrin olduğu qab)", x: {label: "t, s"}, y: {label: "T, °C"}, series: [{id: "T", color: "#dc2626"}]});
    const chartG = ctx.bottom.chart({title: "Ayrılan qazın ümumi həcmi (seçilmiş qab)", x: {label: "t, s"}, y: {label: "V, mL"}, series: [{id: "gas", color: "#0d9488"}]});
    const table = ctx.bottom.table({columns: ["#", "Vaxt", "Qab", "Hadisə", "T, °C"], max: 80, empty: "Hələ heç nə edilməyib."});

    let compSig = "", rxSig = "", obsSig = "";
    function cell(dtText, ddText, color) {
        const c = side.el("div", "lab-readout is-wide");
        if (color) c.style.setProperty("--accent", color);
        c.append(side.el("dt", null, dtText), side.el("dd", null, ddText));
        return c;
    }
    const stLabel = {aq: "aq", b: "b", m: "m"};

    function update(now) {
        const rec = lab.vessels.find(r => r.v.def.id === lab.sel) || lab.vessels[0];
        const v = rec.v;
        selChips.set(lab.sel);
        read.set("V", v.V);
        read.set("T", lab.tools.thermo === v.def.id ? `${fmt(v.T, 1)} °C` : "termometr yoxdur");
        read.set("P", v.broken ? "qab partlayıb" : v.sealed ? `${fmt(v.P, 2)} atm` : "açıq qab (1 atm)");
        read.set("pH", v.pH == null ? "—" : v.pH < 0 ? "< 0" : v.pH > 14 ? "> 14" : fmt(v.pH, 1));
        read.set("gas", v.gasTotal);
        read.set("foam", v.foam);
        // tərkib
        const list = contents(v);
        const sig = list.map(c => c.id + c.st + c.n.toPrecision(2)).join("|") + v.V.toFixed(0);
        if (sig !== compSig) {
            compSig = sig;
            const cells = [];
            if (v.V > 0.05) cells.push(cell("H₂O (m) — həlledici", `${fmt(v.V, 1)} mL`, "#38bdf8"));
            for (const c of list.slice(0, 9)) {
                const s = SPECIES[c.id];
                const unit = s?.unit ? `${fmt(c.n, 1)} mL` : c.n >= 0.001 ? `${fmt(c.n, 4)} mol` : c.n >= 1e-5 ? `${fmt(c.n * 1000, 2)} mmol` : `${fmt(c.n * 1e6, 1)} µmol`;
                const conc = c.c != null && !s?.unit && !s?.ind ? ` · ${fmt(c.c, c.c < 0.01 ? 4 : 2)} M` : "";
                const name = s?.name ? ` — ${s.name}` : s?.look && c.st === "b" ? ` — ${s.look}` : "";
                cells.push(cell(`${pretty(c.id)} (${stLabel[c.st]})${name}`, unit + conc, s?.color?.[0] || (typeof s?.color === "string" ? s.color : null) || "#94a3b8"));
            }
            compBox.replaceChildren(...cells);
            compEmpty.el.hidden = cells.length > 0;
        }
        // reaksiyalar
        const rl = reactionList(v, now);
        const rsig = rl.map(r => r.rec.rx.id + r.rec.active + r.lim).join("|");
        if (rsig !== rxSig) {
            rxSig = rsig;
            const nodes = rl.map(({rec: r, lim}) => {
                const p = side.el("p", "lab-note" + (r.active ? " is-key" : ""));
                const dh = r.rx.dH;
                p.append(document.createTextNode(r.rx.eq));
                const sub = side.el("span", null, ` ${r.active ? "▶ gedir" : "✓ dayandı"} · ${r.rx.name} · ΔH = ${fmt(dh, 1)} kJ${dh < 0 ? " (ekzotermik)" : " (endotermik)"}${lim && r.active ? ` · məhdudlaşdırıcı: ${pretty(lim)}` : ""}`);
                sub.style.display = "block"; sub.style.fontWeight = "500"; sub.style.fontSize = ".78rem"; sub.style.marginTop = ".2rem";
                p.append(sub);
                return p;
            });
            if (!nodes.length) {
                const multi = contents(v).filter(c => !SPECIES[c.id]?.ind).length >= 2;
                nodes.push(side.el("p", "lab-note" + (multi ? " is-warn" : ""), v.broken ? "Qab partlayıb." : multi ? "Reaksiya getmir — maddələr sadəcə qarışır (ionlar məhlulda qalır)." : "Hələ reaksiya yoxdur."));
            }
            rxBox.replaceChildren(...nodes);
        }
        const obs = observations(v);
        const osig = obs.map(o => o.text).join("|");
        if (osig !== obsSig) {
            obsSig = osig;
            obsBox.replaceChildren(...obs.map(o => { const s = side.el("span"); const i = side.el("i"); i.style.background = o.bg; s.append(i, document.createTextNode(o.text)); return s; }));
        }
        burnerBtn.setLabel(lab.burner.flame > 0 ? "Bunzen ocağını söndür" : "Bunzen ocağını yandır");
        stopBtn.setLabel(lab.tools.stopper === v.def.id ? "Tıxacı çıxar" : "Tıxac tax");
        thermoBtn.setLabel(lab.tools.thermo === v.def.id ? "Termometri çıxar" : "Termometri sal");
        splintBtn.setLabel(lab.splint?.mode === "glow" ? "Çöp: közərən" : "Çöp: yanan");
        if (Math.abs(plateSlider.get() - lab.plate.power * 100) > 2) plateSlider.set(Math.round(lab.plate.power * 100));
    }

    function stamp(t) { const s = Math.floor(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
    function log(time, rec, text, T) {
        table.add([table.rows().length + 1, stamp(time), rec ? rec.v.def.short : "—", text, T == null ? "—" : fmt(T, 1)]);
    }
    const series = {T: [], gas: []};
    let gasId = lab.sel, tId = null;
    function sample(t, recT, recG) {
        if (recG && recG.v.def.id !== gasId) { gasId = recG.v.def.id; series.gas = []; }
        if ((recT?.v.def.id || null) !== tId) { tId = recT?.v.def.id || null; if (recT) series.T = []; }
        if (recT) series.T.push([t, recT.v.T]);
        if (recG) series.gas.push([t, recG.v.gasTotal]);
        for (const k of ["T", "gas"]) { const arr = series[k]; while (arr.length && arr[0][0] < t - 180) arr.shift(); if (arr.length > 360) arr.splice(0, arr.length - 360); }
        const x0 = Math.max(0, t - 180);
        chartT.axes({min: x0, max: Math.max(x0 + 60, t)}, {min: Math.min(0, ...series.T.map(p => p[1])), max: Math.max(40, ...series.T.map(p => p[1] + 5))});
        chartG.axes({min: x0, max: Math.max(x0 + 60, t)});
        chartT.set("T", series.T); chartG.set("gas", series.gas);
    }
    return {
        update, log, sample, table,
        save: () => ({rows: table.rows(), series: {T: series.T.slice(-200), gas: series.gas.slice(-200)}}),
        load(o) {
            table.load(o?.rows || []);
            series.T = (o?.series?.T || []).filter(Array.isArray); series.gas = (o?.series?.gas || []).filter(Array.isArray);
            chartT.set("T", series.T); chartG.set("gas", series.gas);
        },
        clearSeries() { series.T = []; series.gas = []; chartT.clear(); chartG.clear(); },
        clearLog() { table.clear(); },
    };
}
