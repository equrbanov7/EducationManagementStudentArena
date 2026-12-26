// İT laboratoriyası — bal kartı (istəyə bağlı): ssenari `score(lab, {hintsUsed, solutionSeen})` funksiyası verirsə
// (məs. it_oncall — «Növbə hesabatı»), nəticəsi tapşırıq panelində cədvəl kimi göstərilir. Funksiya saf məlumat qaytarır:
//   {title, total, done, head: [sütun…], rows: [{label, cells: […], state: "ok"|"open"|"low"}], verdict, note}
// Bal yalnız oyundur: heç yerə göndərilmir, qiymətə və davamiyyətə təsir etmir.
import {h} from "./dom.js";
import {glyph} from "./icons.js";

export function scoreCard(ui) {
    const sc = ui.scenario;
    if (typeof sc?.score !== "function") return null;
    let data = null;
    try { data = sc.score(ui.lab, {hintsUsed: ui.state.hintsUsed || {}, solutionSeen: !!ui.state.solutionSeen}); } catch (err) { console.error(err); }
    if (!data || !Array.isArray(data.rows)) return null;
    return h("section", {class: ["itl-score", data.done && "is-done"], "aria-label": data.title || "Bal"},
        h("header", {}, glyph("flag", {size: 15}), h("h5", {}, data.title || "Bal"), data.total ? h("strong", {class: "itl-mono"}, data.total) : null),
        h("table", {},
            h("thead", {}, h("tr", {}, (data.head || []).map(text => h("th", {scope: "col"}, text)))),
            h("tbody", {}, data.rows.map(row => h("tr", {class: row.state ? `is-${row.state}` : null},
                h("th", {scope: "row"}, row.label), (row.cells || []).map(cell => h("td", {}, String(cell))))))),
        data.verdict ? h("p", {class: "itl-score-verdict"}, data.verdict) : null,
        data.note ? h("p", {class: "itl-score-note"}, data.note) : null);
}
