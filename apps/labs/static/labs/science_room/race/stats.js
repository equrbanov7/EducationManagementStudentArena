// «Statistikam» (yalnız özümə) və heyət üçün adsız yekunlar.
import {el} from "../shared/dom.js";
import {fill, panel} from "./common.js";

const ICONS = {
    first_task: "M5 12l5 5 9-11", first_lab: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8", ten_labs: "M4 20V10M10 20V4M16 20v-8M21 20H3",
    explorer: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M15.5 8.5l-2 5-5 2 2-5z", whole_room: "M6 21V4h12v17M4 21h16M14.5 12v1.5", finder: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z",
    podium: "M3 20v-6h6v6M9 20V8h6v12M15 20v-9h6v9M2 20h20", streak: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9", quiz_ten: "M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18v.2M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
    quiz_perfect: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12l3 3 5-6", flags: "M6 21V4M6 5h11l-2 4 2 4H6", thousand: "M12 3l8 5v8l-8 5-8-5V8zM12 8v8M9 12h6",
};
function icon(id) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); path.setAttribute("d", ICONS[id] || ICONS.first_task);
    svg.append(path);
    return svg;
}
const tile = (label, value, sub = "") => el("div.rc-tile", {}, el("span", {}, label), el("b", {}, value), sub ? el("small", {}, sub) : "");
const bar = (label, done, total, text = `${done}/${total}`) => {
    const fillBar = el("i"); fillBar.style.setProperty("--p", String(total ? done / total : 0));
    return el(`li${done ? "" : ".is-zero"}`, {}, el("span", {}, label), el("span.rc-meter", {"aria-hidden": "true"}, fillBar), el("b", {}, text));
};
const shortDay = iso => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

export function statsTab(ctx) {
    const {t} = ctx, box = el("div.rc-stats"), node = el("div.rc-tab", {}, box);
    function chart(days) {
        const max = Math.max(...days.map(d => d.points), 1), readout = el("output.rc-readout");
        const say = d => { readout.textContent = `${shortDay(d.day)}: ${fill(t.points, {n: ctx.number(d.points)})}`; };
        const bars = days.map(d => {
            const b = el(`span.rc-bar${d.points ? "" : ".is-zero"}`, {onpointerenter: () => say(d)}, el("i"));
            b.firstChild.style.setProperty("--h", String(d.points / max));
            return b;
        });
        say(days[days.length - 1]);
        const label = days.filter(d => d.points).map(d => `${shortDay(d.day)}: ${d.points}`).join(", ") || t.noPoints;
        return el("figure.rc-chart", {}, el("figcaption", {}, el("strong", {}, t.last28), readout), el("div.rc-bars", {role: "img", "aria-label": `${t.last28}. ${label}`}, bars), el("div.rc-axis", {"aria-hidden": "true"}, [0, 9, 18, 27].map(i => el("span", {}, shortDay(days[i].day)))));
    }
    function draw(data) {
        const q = data.quiz, share = q.answered ? Math.round((q.correct / q.answered) * 100) + "%" : "—";
        const rooms = [...data.rooms].sort((a, b) => b.done / b.total - a.done / a.total);
        return [
            el("div.rc-tiles", {}, tile(t.total, ctx.number(data.points)), tile(t.labsDone, String(data.labs), fill(t.tasksDone, {n: data.tasks})), tile(t.streak, String(data.streak.now), fill(t.bestStreak, {n: data.streak.best})), tile(t.accuracy, share, fill(t.quizCount, {n: q.played}))),
            chart(data.days),
            el("h4", {}, `${t.badges} · ${data.badges.filter(b => b.value >= b.target).length}/${data.badges.length}`),
            el("ul.rc-badges", {}, data.badges.map(b => { const got = b.value >= b.target; return el(`li${got ? ".is-got" : ""}`, {}, el("span.rc-badge", {}, icon(b.id)), el("strong", {}, t[`b_${b.id}`]), el("small", {}, got ? t.badgeGot : `${b.value}/${b.target}`)); })),
            el("h4", {}, t.byRoom), el("ul.rc-meters", {}, rooms.map(r => bar(ctx.room(r.room), r.done, r.total))),
        ];
    }
    return {node, show: () => panel(box, ctx, () => ctx.api("stats/"), draw)};
}

export function staffTab(ctx) {
    const {t} = ctx, box = el("div.rc-stats"), node = el("div.rc-tab", {}, el("p.rc-lead", {}, t.staffText), box);
    const table = (first, rows) => el("table.rc-table", {}, el("thead", {}, el("tr", {}, [first, t.students, t.finished].map(x => el("th", {scope: "col"}, x)))), el("tbody", {}, rows.map(r => el("tr", {}, el("td", {}, r[0]), el("td", {}, String(r[1])), el("td", {}, String(r[2]))))));
    function draw({people, quiz, rooms, labs}) {
        return [
            el("div.rc-tiles", {}, tile(t.players, String(people.players)), tile(t.joinedPeople, String(people.joined)), tile(t.activeWeek, String(people.active)), tile(t.quizWeek, String(quiz.played))),
            el("div.rc-two", {}, [[t.byRoom, t.room, rooms.map(r => [ctx.room(r.room), r.students, r.finished])], [t.popular, t.lab, labs.map(r => [ctx.lab(r.experiment), r.students, r.finished])]].map(([title, first, rows]) => el("section", {}, el("h4", {}, title), rows.length ? table(first, rows) : el("p.rc-empty", {}, t.empty)))),
        ];
    }
    return {node, show: () => panel(box, ctx, () => ctx.api("staff/"), draw)};
}
