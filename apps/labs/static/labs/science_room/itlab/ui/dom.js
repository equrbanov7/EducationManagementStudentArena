// İT laboratoriyası — kiçik DOM köməkçiləri (innerHTML və inline style atributu YOXDUR — CSP).
// Modulun üst səviyyəsində `document`-ə toxunulmur: node-da import oluna bilməlidir.
const SVG_NS = "http://www.w3.org/2000/svg";

function apply(el, attrs) {
    for (const [key, value] of Object.entries(attrs || {})) {
        if (value === null || value === undefined || value === false) continue;
        if (key === "class") el.setAttribute("class", Array.isArray(value) ? value.filter(Boolean).join(" ") : value);
        else if (key === "text") el.textContent = value;
        else if (key === "dataset") Object.assign(el.dataset, value);
        else if (key === "style") Object.assign(el.style, value);          // obyekt: CSSOM, atribut deyil
        else if (key === "vars") for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
        else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
        else el.setAttribute(key, value === true ? "" : String(value));
    }
}

function append(el, children) {
    for (const child of children.flat(Infinity)) {
        if (child === null || child === undefined || child === false) continue;
        el.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return el;
}

/** h("button", {class:"x", type:"button", onClick: fn}, "Mətn", childEl) */
export function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    apply(el, attrs);
    return append(el, children);
}

/** s("rect", {x:0, y:0, width:10, height:4, class:"port"}) — SVG elementi */
export function s(tag, attrs, ...children) {
    const el = document.createElementNS(SVG_NS, tag);
    apply(el, attrs);
    return append(el, children);
}

export function clear(el) { el.replaceChildren(); return el; }

/** Təhlükəsiz əlavə: null/false/iç-içə massivlər ötürülür (native append "null" mətni yazardı). */
export function put(el, ...children) { return append(el, children); }

/** Hadisə dinləyicilərini toplayıb birdəfəyə sökmək üçün: const d = disposer(); d.on(el,"click",fn); d.add(off); d.dispose() */
export function disposer() {
    const offs = [];
    return {
        on(target, type, fn, opts) { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); },
        add(fn) { if (typeof fn === "function") offs.push(fn); },
        dispose() { while (offs.length) { try { offs.pop()(); } catch (err) { console.error(err); } } },
    };
}
