// «Reytinq» və «İlk tapanlar» vərəqləri: üçlük, siyahı, öz yerim, yarışa qoşulma.
import {el} from "../shared/dom.js";
import {button, choices, fill, medal, panel} from "./common.js";

export function boardTab(ctx, hub) {
    const {t} = ctx;
    const state = {period: "week", scope: "all", room: ""};
    const list = el("div.rc-board"), mine = el("div.rc-mine"), filters = el("div.rc-filters");
    const node = el("div.rc-tab", {}, filters, mine, list);

    function roomPicker() {
        const current = el("span", {}, state.room ? ctx.room(state.room) : t.allRooms);
        const items = [["", t.allRooms], ...ctx.rooms].map(([id, name]) => el("button.rc-room", {type: "button", "aria-pressed": String(state.room === id), onclick: () => {
            state.room = id; current.textContent = name;
            menu.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === items.find(x => x.textContent === name))));
            toggle(false); open.focus(); refresh();
        }}, name));
        const menu = el("div.rc-rooms", {hidden: true, role: "group", "aria-label": t.room}, items);
        const open = el("button.rc-btn.is-ghost.rc-pick", {type: "button", "aria-expanded": "false", onclick: () => toggle(menu.hidden)}, `${t.room}: `, current);
        function toggle(on) { menu.hidden = !on; open.setAttribute("aria-expanded", String(on)); if (on) menu.querySelector("[aria-pressed='true']")?.focus(); }
        const box = el("div.rc-roomwrap", {}, open, menu);
        box.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { e.preventDefault(); e.stopPropagation(); toggle(false); open.focus(); } });
        box.addEventListener("focusout", e => { if (!menu.hidden && e.relatedTarget && !box.contains(e.relatedTarget)) toggle(false); });
        return box;
    }
    function drawFilters() {
        const me = hub.data.me;
        filters.replaceChildren(
            choices(t.period, [["week", t.week], ["month", t.month], ["semester", t.semester], ["all", t.all]], state.period, id => { state.period = id; refresh(); }),
            hub.data.student ? choices(t.scope, [["all", t.scopeAll], ["faculty", t.scopeFaculty, !me.faculty], ["group", t.scopeGroup, !me.group]], state.scope, id => { state.scope = id; refresh(); }) : "",
            roomPicker());
    }
    const move = n => !n ? el("span.rc-move") : el(`span.rc-move.is-${n > 0 ? "up" : "down"}`, {title: fill(n > 0 ? t.up : t.down, {n: Math.abs(n)})}, el("span", {"aria-hidden": "true"}, `${n > 0 ? "▲" : "▼"} ${Math.abs(n)}`), el("span.sr-visually-hidden", {}, fill(n > 0 ? t.up : t.down, {n: Math.abs(n)})));
    const who = row => el("span.rc-who", {}, el("strong", {}, row.name, row.me ? el("em", {}, t.you) : ""), row.group ? el("small", {}, row.group) : "");
    function resetButton(row) {
        const b = button(t.resetNick, async () => {
            if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = t.resetConfirm; return; }
            b.disabled = true;
            try { await ctx.api(`players/${row.id}/reset/`, {}); refresh(); } catch (err) { b.disabled = false; hub.toast(err.message); }
        }, "small");
        return b;
    }
    function draw(data) {
        drawMine(data.me);
        if (!data.rows.length) return el("p.rc-empty", {}, t.empty);
        const top = data.rows.slice(0, 3), podium = data.rows.length >= 3;
        const steps = podium ? el("ol.rc-podium", {"aria-label": t.tabBoard}, [top[1], top[0], top[2]].map(row => el(`li.rc-step.is-${row.rank}${row.me ? ".is-me" : ""}`, {}, medal(row.rank), who(row), el("b", {}, fill(t.points, {n: ctx.number(row.points)})), row.nick && row.id ? resetButton(row) : ""))) : "";
        const rest = podium ? data.rows.slice(3) : data.rows;
        const table = rest.length ? el("table.rc-table", {}, el("thead", {}, el("tr", {}, [t.rank, t.student, t.score].map(x => el("th", {scope: "col"}, x)))),
            el("tbody", {}, rest.map(row => el(`tr${row.me ? ".is-me" : ""}`, {}, el("td", {}, medal(row.rank), move(row.move)), el("td", {}, who(row), row.nick && row.id ? resetButton(row) : ""), el("td", {}, ctx.number(row.points)))))) : "";
        return [steps, table, el("p.rc-note", {}, fill(t.joinedCount, {n: data.total}))];
    }
    function drawMine(me) {
        if (!me) { mine.replaceChildren(el("p.rc-note", {}, t.staffNote)); return; }
        if (mine.querySelector("form")) return;                        // yazılan ləqəb itməsin
        const line = !me.points ? t.noPoints : me.rank === 1 ? t.leading : me.gap ? fill(t.gap, {n: ctx.number(me.gap)}) : "";
        const joined = hub.data.me.joined;
        mine.replaceChildren(el(`div.rc-me${joined ? "" : ".is-out"}`, {},
            me.rank && joined ? medal(me.rank) : "",
            el("div.rc-me-copy", {}, el("strong", {}, joined ? hub.data.me.shown : t.hidden), el("span", {}, joined ? line : me.rank ? fill(t.wouldBe, {n: me.rank}) : t.startHint)),
            el("b", {}, fill(t.points, {n: ctx.number(me.points)})),
            ctx.readOnly ? "" : button(joined ? t.change : t.join, form, joined ? "ghost" : "")));
    }
    /** Qoşulma / görünüş forması. Heç nə tələbənin razılığı olmadan göstərilmir. */
    function form() {
        const me = hub.data.me;
        let display = me.joined ? me.display : "name";
        const nick = el("input", {type: "text", maxLength: 20, value: me.nickname, autocomplete: "off", id: "rc-nick", "aria-describedby": "rc-nick-hint"});
        const field = el("div.rc-field", {hidden: display !== "nick"}, el("label", {for: "rc-nick"}, t.nickname), nick, el("small", {id: "rc-nick-hint"}, t.nickHint));
        const error = el("p.rc-error", {role: "alert"});
        const act = async (path, data, text) => { error.textContent = ""; try { hub.update(await ctx.api(path, data)); mine.replaceChildren(); hub.toast(text); refresh(); } catch (err) { error.textContent = err.message; } };
        const leave = me.joined ? button(t.leave, () => { if (leave.dataset.sure !== "1") { leave.dataset.sure = "1"; leave.textContent = t.leaveConfirm; return; } act("leave/", {}, t.left); }, "danger") : "";
        mine.replaceChildren(el("form.rc-join", {onsubmit: e => { e.preventDefault(); act("join/", {display, nickname: nick.value}, t.joined); }},
            el("p", {}, t.joinText), el("strong", {}, t.showAs),
            choices(t.showAs, [["name", `${t.asName}${me.name ? ": " + me.name : ""}`], ["nick", t.asNick]], display, id => { display = id; field.hidden = id !== "nick"; if (id === "nick") nick.focus(); }),
            field, error,
            el("div.rc-actions", {}, el("button.rc-btn", {type: "submit"}, me.joined ? t.saveLook : t.join), button(t.cancel, () => { mine.replaceChildren(); refresh(); }, "ghost"), leave)));
        mine.querySelector("[aria-checked='true']").focus();
    }
    function refresh() { return panel(list, ctx, () => ctx.api(`board/?${new URLSearchParams(state)}`), draw); }
    return {node, show() { drawFilters(); return refresh(); }, join() { drawFilters(); form(); }};
}

export function firstsTab(ctx) {
    const {t} = ctx, box = el("div.rc-firsts-list"), node = el("div.rc-tab", {}, el("p.rc-lead", {}, t.firstsText), box);
    function draw({firsts}) {
        const items = Object.entries(firsts);
        if (!items.length) return el("p.rc-empty", {}, t.firstsNone);
        return el("ul", {}, items.sort((a, b) => ctx.lab(a[0]).localeCompare(ctx.lab(b[0]), "az")).map(([id, item]) => el("li", {}, el("strong", {}, ctx.lab(id)), finders(ctx, item))));
    }
    return {node, show: () => panel(box, ctx, () => ctx.api("firsts/"), draw)};
}

/** Bir təcrübənin ilk üçlüyü: yalnız qoşulanların adı, qalan yerlər say kimi. */
export function finders(ctx, item) {
    const {t} = ctx;
    if (!item) return el("span.rc-finders", {}, t.firstsOpen);
    const people = item.places.map(p => el(`span.rc-finder${p.me ? ".is-me" : ""}`, {title: p.group}, medal(p.place), p.name));
    const rest = item.free.length ? fill(t.firstsFree, {n: item.free.length}) : people.length ? "" : t.firstsHidden;
    return el("span.rc-finders", {}, people, rest ? el("small", {}, rest) : "");
}
