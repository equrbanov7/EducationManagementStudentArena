// Zaman xəritəsi · yan panelin tapşırıq köməkçiləri: sıralama, müqayisə cavabı, karvan, müqavilələr. Hamısı klaviatura ilə işləyir.
import * as M from "./hist_map_model.js";
import {el} from "../shared/dom.js";

/** «Mənbə: Vikipediya» keçidi, yeni vərəqdə açılır. about — bir neçə keçid yan-yana olanda hansı mövzuya aiddir. */
export function sourceLink(src, about = src.title) {
    const a = el("a", {href: src.url, target: "_blank", rel: "noopener noreferrer", title: src.title, "aria-label": `${src.label}, ${about}, yeni vərəqdə açılır`}, src.label);
    a.style.textDecoration = "underline"; a.style.display = "inline-block"; a.style.padding = "4px 0"; return el("p.lab-note", {}, a);
}
/** Kətandakı kartdan eyni keçid. */
export function openSource(src) { const a = el("a", {href: src.url, target: "_blank", rel: "noopener noreferrer", hidden: true}); document.body.append(a); a.click(); a.remove(); }

export function createHelpers(ctx, st, act) {
    const {side, toast} = ctx;
    // karvan
    const trade = side.section("Karvan yolu"), roadT = trade.toggle({label: "Ticarət yollarını göstər", value: st.roads, onChange: v => act.roads(v)});
    const wayNote = trade.note(""), nextRow = trade.section(""), wayRow = trade.row();
    wayRow.button({label: "Geri", onClick: () => { if (st.path.length > 1) st.path.pop(); act.wayChanged(); }});
    wayRow.button({label: "Yola sal", kind: "primary", onClick: () => act.go()});
    let wayKey = "";
    function way() {
        const last = st.path.at(-1), near = M.STOPS.filter(c => M.linked(last, c) && !st.path.includes(c)), key = near.join() + st.path.length;
        const states = M.crossed(st.path, st.year).map(s => (s === "-" ? "rəngsiz ərazi" : M.STATES[s].s));
        wayNote.set(`${st.path.map(c => M.CITIES[c][0]).join(" → ")}. İl ${M.yearText(st.year)}, yolun keçdiyi dövlətlər: ${states.join(", ")}.`);
        if (key === wayKey) return; wayKey = key; nextRow.clear();
        for (const c of near) nextRow.button({label: `+ ${M.CITIES[c][0]}`, onClick: () => act.stop(c)});
    }
    // sıralama
    const ord = side.section("Dövlətləri sırala"), ordNote = ord.note(""), ordRow = ord.row();
    for (const s of M.ORDER) ordRow.button({label: M.STATES[s].s, onClick() {
        if (st.order.includes(s)) return;
        if (!M.ORDER.every(q => st.seen.includes(q))) { toast(`Əvvəl dördünün də kartını xəritədə açın: ${M.ORDER.filter(q => !st.seen.includes(q)).map(q => M.STATES[q].s).join(", ")}.`, {kind: "warn"}); return; }
        st.order.push(s);
        if (st.order.length === M.ORDER.length) { if (M.rightOrder(st.order)) { ctx.complete?.("order"); toast("Sıra düzgündür.", {kind: "ok"}); act.sound("ding"); } else { toast("Sıra düz deyil. Kartlardakı illərə bir də baxın.", {kind: "warn"}); act.sound("error"); st.order = []; } }
        order(); ctx.changed();
    }});
    ord.button({label: "Sıranı təmizlə", onClick() { st.order = []; order(); ctx.changed(); }});
    function order() { ordNote.set(st.order.length ? `Sıra: ${st.order.map(s => M.STATES[s].s).join(" → ")}` : "Ən əvvəl yaranandan başlayıb düymələri basın."); }
    // böyümə
    const gr = side.section("Ağqoyunlu neçə dəfə böyüdü?"), grIn = gr.input({label: "1475-ci ilin sahəsi ÷ 1430-cu ilin sahəsi", placeholder: "məsələn: 2,5", submitLabel: "Yoxla", mono: false, maxLength: 8, onSubmit(v) {
        const x = Number(v.replace(",", ".")); if (!v || !Number.isFinite(x)) { grIn.message("Ədəd yazın.", "error"); return; }
        const r = M.growOk(st.log, x);
        if (!r.rows) grIn.message("Əvvəl hər iki ildə Ağqoyunlunu seçib jurnala yazın.", "error");
        else if (!r.ok) grIn.message("Alınmadı: jurnaldakı iki sahəni bölün.", "error");
        else { grIn.message("Düzgündür.", "ok"); ctx.complete?.("grow"); act.sound("ding"); }
    }});
    // müqavilələr
    const tr = side.section("Hansı müqavilə?", {note: "Hər yer üçün seçin: Rusiyaya hansı müqavilənin ilində keçib?"}), trC = {};
    for (const [id, name] of M.TREATY) trC[id] = tr.chips({label: name, value: st.ans[id], options: [{value: "1813", label: "Gülüstan"}, {value: "1828", label: "Türkmənçay"}, {value: "none", label: "heç biri"}], onChange(v) { st.ans[id] = v; ctx.changed(); }});
    tr.button({label: "Cavabları yoxla", kind: "primary", onClick() {
        if (M.TREATY.some(t => !st.ans[t[0]])) { toast("Yeddi yerin hamısı üçün cavab seçin.", {kind: "warn"}); return; }
        const bad = M.treatyWrong(st.ans); if (bad) { toast(`${bad} cavab səhvdir. Lenti 1812 ilə 1829 arasında ağır-ağır aparın.`, {kind: "warn"}); act.sound("error"); return; }
        ctx.complete?.("treaty"); toast("Hamısı düzgündür: xəritəni oxuya bilirsiniz.", {kind: "ok"}); act.sound("ding");
    }});
    order(); way();
    return {way, roads: v => roadT.set(v), sync() { order(); way(); for (const [id] of M.TREATY) trC[id].set(st.ans[id]); roadT.set(st.roads); grIn.set(""); grIn.message(""); }};
}
