// İT laboratoriyası — bal kartı (istəyə bağlı): ssenari `score(lab, {hintsUsed, solutionSeen})` funksiyası verirsə
// (məs. it_oncall — «Növbə hesabatı»), nəticəsi tapşırıq panelində cədvəl kimi göstərilir. Funksiya saf məlumat qaytarır:
//   {title, total, done, head: [sütun…], rows: [{label, cells: […], state: "ok"|"open"|"low"}], verdict, note}
// Bal yalnız oyundur: heç yerə göndərilmir, qiymətə və davamiyyətə təsir etmir.
import {h} from "./dom.js";
import {glyph} from "./icons.js";

/** Balın necə yığıldığı: hər bilet bir hissə — dolu yer qazanılan bal, zolaqlı yer itirilən, boş yer hələ açıq bilet. */
function strip(rows) {
    if (!rows.every(row => row.max)) return null;
    const lost = rows.flatMap(row => row.lost || []), sum = why => lost.filter(x => x.why === why).reduce((s, x) => s + x.n, 0);
    const gone = [...new Set(lost.map(x => x.why))].map(why => `${why} −${sum(why)}`).join(", ");
    return h("div", {class: "itl-score-strip"},
        h("div", {class: "itl-score-bar", role: "img", "aria-label": rows.map(row => `${row.label}: ${row.state === "open" ? "açıqdır" : `${row.points} / ${row.max}`}`).join("; ")},
            rows.map(row => { const part = h("i", {class: `is-${row.state}`, title: `${row.label}: ${row.state === "open" ? "açıqdır" : `${row.points} / ${row.max}`}`}); part.style.setProperty("--p", `${Math.round((row.points / row.max) * 100)}%`); return part; })),
        gone ? h("small", {}, `İtirilən bal: ${gone}`) : null);
}

export function scoreCard(ui) {
    const sc = ui.scenario;
    if (typeof sc?.score !== "function") return null;
    let data = null;
    try { data = sc.score(ui.lab, {hintsUsed: ui.state.hintsUsed || {}, solutionSeen: !!ui.state.solutionSeen}); } catch (err) { console.error(err); }
    if (!data || !Array.isArray(data.rows)) return null;
    return h("section", {class: ["itl-score", data.done && "is-done"], "aria-label": data.title || "Bal"},
        h("header", {}, glyph("flag", {size: 15}), h("h5", {}, data.title || "Bal"), data.total ? h("strong", {class: "itl-mono"}, data.total) : null),
        strip(data.rows),
        h("table", {},
            h("thead", {}, h("tr", {}, (data.head || []).map(text => h("th", {scope: "col"}, text)))),
            h("tbody", {}, data.rows.map(row => h("tr", {class: row.state ? `is-${row.state}` : null},
                h("th", {scope: "row"}, row.label), (row.cells || []).map(cell => h("td", {}, String(cell))))))),
        data.verdict ? h("p", {class: "itl-score-verdict"}, data.verdict) : null,
        data.note ? h("p", {class: "itl-score-note"}, data.note) : null);
}
