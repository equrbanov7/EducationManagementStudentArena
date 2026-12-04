// İT laboratoriyası — topologiya annotasiyaları: yapışqan qeydlər və rəngli sahələr (məs. «Mühasibatlıq», «DMZ»).
// Dünyaya aid deyil — `ui.state.annotations`-da saxlanır: [{id, type:"note"|"area", x, y, w, h, text, color}].
import {s, clear} from "./dom.js";

export const NOTE_COLORS = [
    {key: "amber", title: "Sarı", value: "#ffb020"}, {key: "blue", title: "Mavi", value: "#3ea6ff"}, {key: "green", title: "Yaşıl", value: "#3ddc84"},
    {key: "red", title: "Qırmızı", value: "#ff5d5d"}, {key: "violet", title: "Bənövşəyi", value: "#a78bfa"},
];
const colorOf = key => (NOTE_COLORS.find(c => c.key === key) || NOTE_COLORS[0]).value;

function wrap(text, width) {
    const lines = [];
    for (const para of String(text || "").split("\n")) {
        let line = "";
        for (const word of para.split(/\s+/)) {
            if ((line + " " + word).trim().length > width && line) { lines.push(line); line = word; } else line = (line + " " + word).trim();
        }
        lines.push(line);
    }
    return lines.slice(0, 8);
}

export function createNotes(ui, {areas, notes, toWorld, changed}) {
    const list = () => (Array.isArray(ui.state.annotations) ? ui.state.annotations : (ui.state.annotations = []));
    let selected = null;

    function draw(a) {
        const col = colorOf(a.color), on = a.id === selected;
        const g = s("g", {class: ["itl-anno", `is-${a.type}`, on && "is-sel"], transform: `translate(${a.x} ${a.y})`, dataset: {anno: a.id}, tabindex: "0", role: "button",
            "aria-label": `${a.type === "area" ? "Sahə" : "Qeyd"}: ${a.text || "mətnsiz"}`});
        if (a.type === "area") {
            g.append(s("rect", {class: "itl-anno-box", width: a.w, height: a.h, rx: 10, fill: col, stroke: col}));
            g.append(s("text", {class: "itl-anno-title", x: 12, y: 22, fill: col}, a.text || "Sahə"));
            if (on) g.append(s("rect", {class: "itl-anno-grip", x: a.w - 12, y: a.h - 12, width: 12, height: 12, rx: 2, fill: col}));
        } else {
            const lines = wrap(a.text || "Qeyd", 24);
            const w = Math.max(90, Math.min(220, Math.max(...lines.map(l => l.length)) * 7.2 + 22)), hgt = lines.length * 17 + 16;
            a.w = w; a.h = hgt;
            g.append(s("rect", {class: "itl-anno-box", width: w, height: hgt, rx: 4, fill: col, stroke: col}));
            g.append(s("rect", {class: "itl-anno-tab", width: 4, height: hgt, fill: col}));
            lines.forEach((line, i) => g.append(s("text", {class: "itl-anno-text", x: 13, y: 21 + i * 17}, line)));
        }
        return g;
    }

    function render() {
        clear(areas); clear(notes);
        for (const a of list()) (a.type === "area" ? areas : notes).append(draw(a));
    }

    async function edit(id) {
        const a = list().find(x => x.id === id);
        if (!a) return;
        const text = await ui.prompt(a.type === "area" ? "Sahənin adı (məs. «Server otağı», «VLAN 20 — Mühasibatlıq»)." : "Qeydin mətni.",
            {title: a.type === "area" ? "Sahə" : "Qeyd", value: a.text || "", maxLength: a.type === "area" ? 40 : 200, multiline: a.type !== "area"});
        if (text === null) return;
        a.text = text;
        changed(); render();
    }

    function remove(id) {
        const i = list().findIndex(x => x.id === id);
        if (i < 0) return;
        list().splice(i, 1);
        if (selected === id) selected = null;
        changed(); render();
    }

    function add(type, p) {
        if (list().length >= 30) { ui.toast("Ən çox 30 qeyd/sahə əlavə etmək olar.", "warn"); return; }
        const n = list().reduce((m, a) => Math.max(m, Number(String(a.id).slice(1)) || 0), 0) + 1;
        const a = type === "area"
            ? {id: `a${n}`, type, x: Math.round(p.x - 150), y: Math.round(p.y - 100), w: 300, h: 200, text: "Yeni sahə", color: NOTE_COLORS[(n - 1) % NOTE_COLORS.length].key}
            : {id: `a${n}`, type: "note", x: Math.round(p.x - 60), y: Math.round(p.y - 20), w: 120, h: 40, text: "", color: "amber"};
        list().push(a);
        selected = a.id;
        changed(); render();
        edit(a.id);
    }

    function onDown(ev) {
        const g = ev.target.closest(".itl-anno");
        if (!g || ev.button !== 0) return;
        const a = list().find(x => x.id === g.dataset.anno);
        if (!a) return;
        ev.stopPropagation();
        if (ui.tool === "delete") { remove(a.id); return; }
        selected = a.id;
        const resize = ev.target.classList.contains("itl-anno-grip");
        const start = toWorld(ev.clientX, ev.clientY), o = {x: a.x, y: a.y, w: a.w, h: a.h};
        let moved = false;
        const move = e => {
            const p = toWorld(e.clientX, e.clientY), dx = Math.round(p.x - start.x), dy = Math.round(p.y - start.y);
            if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
            moved = true;
            if (resize) { a.w = Math.max(120, o.w + dx); a.h = Math.max(80, o.h + dy); } else { a.x = o.x + dx; a.y = o.y + dy; }
            render();
        };
        const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            if (moved) changed();
            render();
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    }
    function onDbl(ev) { const g = ev.target.closest(".itl-anno"); if (g) { ev.stopPropagation(); edit(g.dataset.anno); } }
    function onMenu(ev) {
        const g = ev.target.closest(".itl-anno");
        if (!g) return;
        ev.preventDefault(); ev.stopPropagation();
        const a = list().find(x => x.id === g.dataset.anno);
        if (!a) return;
        ui.menu(ev.clientX, ev.clientY, [
            {label: "Mətni dəyiş", icon: "edit", onClick: () => edit(a.id)},
            ...NOTE_COLORS.map(c => ({label: `Rəng: ${c.title}`, disabled: a.color === c.key, onClick: () => { a.color = c.key; changed(); render(); }})),
            "-", {label: "Sil", icon: "trash", danger: true, onClick: () => remove(a.id)}]);
    }
    function onKey(ev) {
        const g = ev.target.closest?.(".itl-anno");
        if (!g) return;
        if (ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); edit(g.dataset.anno); }
        if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); ev.stopPropagation(); remove(g.dataset.anno); }
    }
    for (const layer of [areas, notes]) {
        layer.addEventListener("pointerdown", onDown);
        layer.addEventListener("dblclick", onDbl);
        layer.addEventListener("contextmenu", onMenu);
        layer.addEventListener("keydown", onKey);
    }

    return {
        render, add, remove, edit,
        select(id) { if (selected !== id) { selected = id; render(); } },
        selected: () => selected,
        points() { return list().flatMap(a => [{x: a.x, y: a.y}, {x: a.x + (a.w || 0), y: a.y + (a.h || 0)}]); },
        dispose() {
            for (const layer of [areas, notes]) {
                layer.removeEventListener("pointerdown", onDown); layer.removeEventListener("dblclick", onDbl);
                layer.removeEventListener("contextmenu", onMenu); layer.removeEventListener("keydown", onKey);
            }
        },
    };
}
