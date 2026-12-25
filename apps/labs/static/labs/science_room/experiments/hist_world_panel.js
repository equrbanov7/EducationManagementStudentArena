// Dünya tarixi · yan panel: dövr seçimi, il, dövrün izahı, hadisə siyahıları, mənbə keçidi və iki tapşırığın köməkçiləri.
// Hamısı klaviatura ilə işləyir; siyahılar yalnız dövr, süzgəc və ya seçim dəyişəndə yenidən qurulur.
import {el} from "../shared/dom.js";
import {link} from "./hist_map_sources.js";
import {REGION_COLOR} from "./hist_world_draw.js";
import {parseYear, yearText} from "./hist_world_model.js";

/** «Mənbə: Vikipediya» keçidi, yeni vərəqdə açılır. */
function sourceLink(ref, about) {
    const src = link(ref), a = el("a", {href: src.url, target: "_blank", rel: "noopener noreferrer", title: src.title, "aria-label": `${src.label}, ${about}, yeni vərəqdə açılır`}, src.label);
    a.style.textDecoration = "underline"; a.style.display = "inline-block"; a.style.padding = "4px 0";
    return el("p.lab-note", {}, a);
}

export function createPanelUi(ctx, M, st, act) {
    const {side, bottom} = ctx, ctl = {}, key = {};
    const read = side.readouts([{id: "y", label: "İl"}, {id: "e", label: "Dövr"}, {id: "p", label: "Xəritədəki dövlətlər"}, {id: "v", label: "Baxılan hadisələr"}]);
    const tm = side.section("Zaman");
    ctl.era = tm.chips({label: "Dövr", value: M.eraOf(st.year).id, options: M.eras.map((e, i) => ({value: e.id, label: `${i + 1}. ${e.short}`, title: `${e.name}, ${e.years}`})), onChange: id => act.toEra(M.eras.findIndex(e => e.id === id))});
    const nav = tm.row();
    nav.button({label: "Əvvəlki dövr", onClick: () => act.stepEra(-1)}); ctl.play = nav.button({label: "Oxut", kind: "primary", onClick: () => act.togglePlay()}); nav.button({label: "Növbəti dövr", onClick: () => act.stepEra(1)});
    ctl.pos = tm.slider({label: "İl", min: 0, max: 1000, step: 1, value: Math.round(M.posOf(st.year) * 1000), format: v => yearText(M.yearOf(v / 1000)), onInput: v => act.drag(M.yearOf(v / 1000)), onChange: () => ctx.changed()});
    ctl.type = tm.input({label: "Dəqiq il yazın", placeholder: "1501 və ya e.ə. 331", submitLabel: "Keç", mono: false, maxLength: 12, onSubmit(v) {
        const y = parseYear(v, M.FIRST, M.LAST);
        if (y == null) { ctl.type.message(`${yearText(M.FIRST)} ilə ${M.LAST} arasında il yazın.`, "error"); return; }
        ctl.type.message(""); act.jump(y);
    }});
    const hop = tm.row(); hop.button({label: "Əvvəlki hadisə", onClick: () => act.stepEvent(-1)}); hop.button({label: "Növbəti hadisə", onClick: () => act.stepEvent(1)});
    const eraS = side.section(""), selS = side.section(""), homeS = side.section(""), worldS = side.section(""), quizS = side.section(""), ordS = side.section("");
    side.section("Necə işləyir").note("Xəritə sxematikdir: dairələr dövlətin harada yerləşdiyini göstərir, sərhədini yox. Qədim dövrün illəri təqribidir və mənbədən asılı olaraq dəyişə bilər. Lentdə hər dövrə bərabər yer verilib, ona görə qədim minilliklər sıx, son əsrlər geniş görünür. Hər hadisənin və dövlətin mənbəyi Vikipediya məqaləsidir; məqalələrin mövcudluğu 25.12.2026-da yoxlanıb.");
    const table = bottom.table({columns: ["#", "İl", "Hadisə", "Bölgə", "Dövr"], max: 40, empty: "Hələ heç bir hadisə açılmayıb. Xəritədəki nişana və ya siyahıdakı hadisəyə basın."});

    /** Bölmənin başlığı: bölmə hər dəfə boşaldılıb yenidən qurulur. */
    const head = (box, title) => { box.host.append(el("h4.lab-sec-title", {}, title)); return box; };
    /** Hadisə düyməsi: il və ad; seçiləndə həmin ilə keçir. */
    function eventButton(box, e) {
        const b = box.button({label: `${yearText(e.year)} · ${e.name}`, kind: st.sel?.kind === "event" && st.sel.id === e.id ? "primary" : "", onClick: () => act.pick(e.id)});
        b.el.style.justifyContent = "flex-start"; b.el.style.textAlign = "left"; b.el.style.width = "100%"; b.el.style.borderLeft = `4px solid ${REGION_COLOR[e.region]}`;
        return b;
    }
    function lists(era) {
        const keep = side.host.contains(document.activeElement) ? document.activeElement.textContent : "";
        eraS.clear(); const a = head(eraS, `${era.name} (${era.years})`); a.note(era.text);
        homeS.clear(); const h = head(homeS, "Azərbaycanda bu dövrdə"), mine = M.eventsOfEra(era, M.home);
        if (!mine.length) h.note("Bu dövr üçün Azərbaycan hadisəsi qeyd olunmayıb."); for (const e of mine) eventButton(h, e);
        worldS.clear(); const w = head(worldS, "Dünyada bu dövrdə");
        w.chips({label: "Bölgə", value: st.filter, options: [{value: "", label: "Hamısı"}, ...M.regions.filter(r => r.id !== M.home).map(r => ({value: r.id, label: r.name, color: REGION_COLOR[r.id]}))], onChange(v) { st.filter = v; key.list = ""; show(); ctx.changed(); }});
        const rest = M.eventsOfEra(era, st.filter).filter(e => e.region !== M.home);
        if (!rest.length) w.note("Bu dövrdə həmin bölgə üçün hadisə qeyd olunmayıb."); for (const e of rest) eventButton(w, e);
        if (keep) [...side.host.querySelectorAll("button")].find(b => b.textContent === keep)?.focus();
    }
    function selected() {
        selS.clear(); const box = head(selS, "Seçilmiş"), s = st.sel;
        if (!s) { box.note("Xəritədə nişana və ya dövlətin dairəsinə basın, yaxud aşağıdakı siyahıdan hadisə seçin."); return; }
        if (s.kind === "event") { const e = M.eventById.get(s.id); box.note(`${yearText(e.year)} · ${e.name}`, "ok"); box.note(`${e.text}.`); box.note(`Bölgə: ${M.regionName[e.region]}. Dövr: ${M.eraOf(e.year).name}.`); box.host.append(sourceLink(e.wiki, e.name)); }
        else { const p = M.powers.find(q => q.id === s.id); box.note(`${p.name} · ${M.spanText(p)}`, "ok"); box.note(`Bölgə: ${M.regionName[p.region]}. Ətraflı oxumaq üçün mənbəni açın.`); box.host.append(sourceLink(p.wiki, p.name)); }
    }
    // «Zamandaş hadisə»: Azərbaycan hadisəsi ilə eyni onillikdə dünyada nə baş verib?
    function quiz() {
        quizS.clear(); const box = head(quizS, "Zamandaş hadisə"), n = M.quiz.length, i = M.quiz.findIndex((q, k) => st.answers[k] !== q.right);
        if (i < 0) { box.note(`Dörd sualın hamısı düz tapılıb: ${M.quiz.map(q => `${M.eventById.get(q.about).name} — ${M.eventById.get(q.right).name}`).join("; ")}.`, "ok"); return; }
        const q = M.quiz[i], about = M.eventById.get(q.about);
        box.note(`Sual ${i + 1}/${n}. «${about.name}» (${yearText(about.year)}). Dünyada ona ən yaxın vaxtda hansı hadisə baş verib? Lenti həmin ilə gətirib xəritəyə baxın.`);
        const row = box.row(); row.button({label: `${yearText(about.year)}-ci ilə keç`, onClick: () => act.jump(about.year)});
        for (const id of M.options(i)) { const b = box.button({label: M.eventById.get(id).name, onClick: () => act.answer(i, id)}); b.el.style.width = "100%"; b.el.style.justifyContent = "flex-start"; b.el.style.textAlign = "left"; }
    }
    // «Sırala»: beş hadisəni ən qədimdən başlayaraq seçmək
    function order() {
        ordS.clear(); const box = head(ordS, "Hadisələri sırala"), done = st.order.length === M.order.length;
        box.note(done ? `Düzgün sıra: ${st.order.map(id => `${M.eventById.get(id).name} (${yearText(M.eventById.get(id).year)})`).join(" → ")}.` : "Beş hadisəni ən qədimdən ən yenisinə doğru bir-bir seçin. İllərini lentdən və ya siyahılardan tapın.", done ? "ok" : "");
        if (done) return;
        if (st.order.length) box.note(`Seçilib: ${st.order.map(id => M.eventById.get(id).name).join(" → ")}`);
        const row = box.row(); for (const id of [...M.order].sort()) if (!st.order.includes(id)) row.button({label: M.eventById.get(id).name, onClick: () => act.orderTap(id)});
        if (st.order.length) box.button({label: "Sıranı sıfırla", onClick: () => act.orderReset()});
    }
    function rows() { table.load(st.viewed.map((id, i) => { const e = M.eventById.get(id); return [i + 1, yearText(e.year), e.name, M.regionName[e.region], M.eraOf(e.year).short]; })); }

    /** Göstəriciləri təzələyir; ağır hissələr yalnız açarı dəyişəndə qurulur. */
    function show() {
        const era = M.eraOf(st.year), y = M.whole(st.year);
        read.set("y", yearText(y)); read.set("e", era.short); read.set("p", String(M.powersAt(st.year).length)); read.set("v", `${st.viewed.length}`);
        ctl.pos.set(Math.round(M.posOf(st.year) * 1000)); ctl.era.set(era.id); ctl.play.setLabel(st.playing ? "Dayandır" : "Oxut");
        const sk = st.sel ? st.sel.kind + st.sel.id : "", lk = era.id + st.filter + sk, qk = st.answers.join(), ok = st.order.join(), vk = st.viewed.join();
        if (lk !== key.list) { key.list = lk; lists(era); }
        if (sk !== key.sel) { key.sel = sk; selected(); }
        if (qk !== key.quiz) { key.quiz = qk; quiz(); }
        if (ok !== key.order) { key.order = ok; order(); }
        if (vk !== key.rows) { key.rows = vk; rows(); }
    }
    return {show, reset() { for (const k of Object.keys(key)) delete key[k]; ctl.type.set(""); ctl.type.message(""); show(); }};
}
