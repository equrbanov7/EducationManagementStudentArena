// Səhifədən idarə olunan lövhələr: zalın üslubunda yeni lövhə və hazır lövhənin yazısı / şəkli.
// Hamısı təsdiqlənmiş «material»dır (is_main): hall:<zal> — yeni lövhə, exhibit:<lövhə> — düzəliş. Koda toxunmaq lazım deyil.
import {ART} from "./exhibit_ai_art.js";
import {ornament} from "./exhibit_figures.js";
import {person} from "./exhibit_heroes.js";
import {plaque} from "./exhibit_history.js";
import {panel} from "./exhibit_it.js";

const PALETTES = [["#eaf0f4", "#1f2f42", "#3f6fb5"], ["#eef0e6", "#24352c", "#2f7a5b"], ["#f0e9ee", "#3a2338", "#7a3f6c"], ["#f3ead6", "#4a2f1c", "#a8532a"], ["#f4efe2", "#1d2733", "#b07a1e"]];
const TALL = {size: [900, 1200], width_cm: 135}, WIDE = {size: [1200, 900], width_cm: 210};
const shade = text => [...text].reduce((sum, c) => sum + c.codePointAt(0), 0);
const net = g => ART.net(g, 1);
const MUSEUM = {...TALL, draw: (title, years, photo) => plaque(title, years, ["#efeae0", "#2c2a27", "#a8874a"], ornament, photo)};
// Şəkil yoxdursa, lövhə zalın öz naxışı ilə çəkilir.
const STYLE = {
    history: {...TALL, draw: (title, years, photo) => plaque(title, years, PALETTES[shade(title) % PALETTES.length], ornament, photo)},
    heroes: {...TALL, draw: (title, years, photo) => person(title, years, photo)},
    sculpture: {...TALL, draw: (title, years, photo) => plaque(title, years, ["#efeae0", "#2c2a27", "#a8874a"], ornament, photo)},
    painting: {...TALL, draw: (title, years, photo) => plaque(title, years, ["#1f3b33", "#f4ead2", "#c79a45"], ornament, photo)},
    it: {...WIDE, draw: (title, years, photo) => panel(title, years, shade(title) % 360, net, photo)},
    ai: {...WIDE, draw: (title, years, photo) => panel(title, years, shade(title) % 360, net, photo)},
    space: MUSEUM,
    illusions: MUSEUM,
    wonders: MUSEUM,
    architecture: MUSEUM,
    instruments: MUSEUM,
    nature: MUSEUM,
    ancient: MUSEUM,
    inventions: MUSEUM,
    cultures: MUSEUM,
    carpet: MUSEUM,
};
/** Sahibin qaydası: «Tariximizin simaları»nın girişində həmişə ilk iki lövhə durur, araya heç nə girmir. */
const LEAD = {history: 2};

const approved = r => r.is_main && r.status === "approved";
const last = (rows, test) => rows.filter(test).pop();
/** Lövhənin hazırda göstərilən düzəlişi: ən son təsdiqlənən. `kind`: "text" və ya "image". */
export const editOf = (work, rows, kind) => last(rows, r => approved(r) && r.kind === kind && r.place === `exhibit:${work.id}`);

/** Yazısı dəyişmiş hazır lövhələr. */
export function withEdits(works, rows) {
    return works.map(work => {
        const row = work.remake && editOf(work, rows, "text");
        return row ? {...work, title: row.title, year: row.years || null, author: row.role, ...("place" in work ? {} : {years: row.years, role: row.role}), description: row.body, source: row.source, edited: `${row.id}:${row.version}`, draw: work.remake(row.title, row.years)} : work;
    });
}
/** Zala əlavə olunan yeni lövhələr. */
export function newPlaques(hall, rows) {
    const style = STYLE[hall.id];
    return !style ? [] : rows.filter(r => approved(r) && r.place === `hall:${hall.id}` && (r.kind === "image" || r.kind === "text")).map(r => {
        const photo = `m-${r.id}`;
        return {
            id: photo, plaque: r.id, after: r.after, title: r.title, years: r.years, year: r.years || null, role: r.role, author: r.role, description: r.body, source: r.source, photo, edited: String(r.version),
            technique: "", embed: "", video: "", own: false, review_note: "", submitted_by: "", status: "approved", size: style.size, width_cm: style.width_cm, ratio: style.size[1] / style.size[0], draw: style.draw(r.title, r.years, photo),
        };
    });
}
/** Yeni lövhələri seçilən lövhədən sonraya, yeri göstərilməyəni zalın sonuna qoyur. */
export function hang(hall, works, fresh) {
    const lead = LEAD[hall.id] || 0, slots = works.map(() => []), tail = [];
    for (const work of fresh) {
        const at = work.after ? works.findIndex(w => w.id === work.after) : -1;
        (at < 0 ? tail : slots[Math.max(at, lead - 1)]).push(work);
    }
    return [...works.flatMap((work, i) => [work, ...slots[i]]), ...tail];
}
/** «Hansı lövhədən sonra» siyahısı. */
export const spots = (hall, works) => [{id: "end", name: "Zalın sonunda", group: "Yer"}, ...works.filter(w => !w.plaque && !w.material).slice(Math.max(0, (LEAD[hall.id] || 0) - 1)).map(w => ({id: w.id, name: w.title, group: "Bu lövhədən sonra"}))];
