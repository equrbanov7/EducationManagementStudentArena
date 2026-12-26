// «Qaliblər» vərəqi (2026-12-26): semestrin üçlüyü, otaqların çempionları və fakültələrarası yarış cədvəli.
// Üçlükdə və çempionlarda yalnız yarışa qoşulanlar görünür; fakültə cədvəli addsız cəmdir. Qaydalar serverdədir (race/season.py).
import {el} from "../shared/dom.js";
import {choices, fill, medal, panel} from "./common.js";

/** Yeni semestrin ilk iki həftəsi keçən semestrin qalibləri açıq gəlir (payız 1 sentyabrda, yaz 1 fevralda başlayır). */
export const justOver = (now = new Date()) => [1, 8].includes(now.getMonth()) && now.getDate() <= 14;
/** Fakültənin daimi rəngi: eyni ad həmişə eyni rəngi alır. */
const HUES = [212, 152, 28, 340, 266, 188, 48, 8, 118, 300];
export const hueOf = name => HUES[[...String(name)].reduce((sum, ch) => (sum * 31 + ch.codePointAt(0)) >>> 0, 7) % HUES.length];

export function seasonTab(ctx) {
    const {t} = ctx;
    const state = {which: justOver() ? "previous" : "current"};
    const filters = el("div.rc-filters"), box = el("div.rc-season");
    const node = el("div.rc-tab", {}, filters, box);

    const who = row => el("span.rc-who", {}, el("strong", {}, row.name, row.me ? el("em", {}, t.you) : ""), row.group ? el("small", {}, row.group) : "");
    const day = iso => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

    function head(season) {
        const title = fill(season.kind === "fall" ? t.seasonFall : t.seasonSpring, {year: season.year});
        const note = season.over ? t.seasonOver : season.days_left ? fill(t.seasonLeft, {n: season.days_left}) : t.seasonLast;
        return el(`header.rc-season-head${season.over ? ".is-over" : ""}`, {}, el("div", {}, el("strong", {}, title), el("small", {}, `${day(season.start)} – ${day(season.end)}`)), el("p", {}, note));
    }
    function bravo({season, podium: rows}) {
        return season.over && rows.length ? el("div.rc-bravo", {role: "status"}, el("i.rc-cup", {"aria-hidden": "true"}), el("strong", {}, fill(t.seasonBravo, {name: rows[0].name}))) : "";
    }
    function podium(rows) {
        if (!rows.length) return el("p.rc-empty", {}, t.seasonNobody);
        const order = rows.length >= 3 ? [rows[1], rows[0], rows[2]] : rows;
        return el(`ol.rc-podium.is-stairs${rows.length >= 3 ? "" : ".is-short"}`, {"aria-label": t.seasonPodium}, order.map(row => el(`li.rc-step.is-${row.rank}${row.me ? ".is-me" : ""}`, {}, row.rank === 1 ? el("i.rc-cup", {"aria-hidden": "true"}) : "", who(row), el("b", {}, fill(t.points, {n: ctx.number(row.points)})), el("span.rc-block", {}, medal(row.rank)))));
    }
    function faculties(rows) {
        if (!rows.length) return el("p.rc-empty", {}, t.facultyNone);
        const max = Math.max(...rows.map(r => r.points), 1);
        return el("table.rc-table.rc-faculties", {}, el("thead", {}, el("tr", {}, [t.rank, t.faculty, t.facultyPlayers, t.facultyAverage, t.score].map(x => el("th", {scope: "col"}, x)))),
            el("tbody", {}, rows.map(row => {
                const meter = el("i"); meter.style.setProperty("--p", String(row.points / max));
                const line = el(`tr${row.mine ? ".is-me" : ""}`, {},
                    el("td", {}, medal(row.rank)),
                    el("td", {}, el("span.rc-who", {}, el("strong", {}, row.name, row.mine ? el("em", {}, t.facultyMine) : "")), el("span.rc-meter", {"aria-hidden": "true"}, meter)),
                    el("td", {}, ctx.number(row.players)), el("td", {}, ctx.number(row.average)), el("td", {}, ctx.number(row.points)));
                line.style.setProperty("--hue", String(hueOf(row.name)));
                return line;
            })));
    }
    function champions(rows) {
        if (!rows.length) return "";
        const sorted = [...rows].sort((a, b) => ctx.room(a.room).localeCompare(ctx.room(b.room), "az"));
        return [el("h4", {}, t.seasonRooms), el("ul.rc-champions", {}, sorted.map(row => el(`li${row.me ? ".is-me" : ""}`, {}, el("span.rc-champ-room", {}, ctx.room(row.room)), who(row), el("b", {}, fill(t.points, {n: ctx.number(row.points)})))))];
    }
    function draw(data) {
        return [bravo(data), head(data.season), el("h4", {}, t.seasonPodium), podium(data.podium), el("h4", {}, t.facultyRace), el("p.rc-lead", {}, t.facultyText), faculties(data.faculties), champions(data.rooms)].flat();
    }
    function refresh() { return panel(box, ctx, () => ctx.api(`season/?${new URLSearchParams(state)}`), draw); }
    function drawFilters() {
        filters.replaceChildren(choices(t.seasonPick, [["current", t.seasonNow], ["previous", t.seasonPast]], state.which, id => { state.which = id; refresh(); }));
    }
    return {node, show() { drawFilters(); return refresh(); }};
}
