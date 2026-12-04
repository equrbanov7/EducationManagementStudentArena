// İT laboratoriyası — terminalın çıxış növbəsi: sətirləri ardıcıl çap edir, `delay` (sətirdən əvvəl fasilə, ms) və
// `typed` (sətri simvol-simvol yaz, ms/simvol — ping-in "!!!!!" sətri kimi) sahələrinə əməl edir.
// `prefers-reduced-motion` açıqdırsa və ya flush() çağırılsa hər şey dərhal çıxır. Simulyasiya fasiləsi (pause) bura aid deyil.
import {h} from "./dom.js";

const MAX_LINES = 2000;

function classify(text) {
    if (/^\*\w{3}\s+\d+\s[\d:.]+: %/.test(text)) return "itl-term-log";
    if (/^%\s?\S/.test(text)) return "itl-term-note";
    return "";
}

function norm(line) {
    if (typeof line === "string") return {text: line, delay: 0, typed: 0, cls: ""};
    return {text: String(line?.text ?? ""), delay: Number(line?.delay) || 0, typed: Number(line?.typed) || 0, cls: line?.cls || ""};
}

function reducedMotion() {
    try { return !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch (err) { return false; }
}

/** opts: {out, screen, onIdle(), onLine({text, cls}), limit()} → {push(lines, instant), flush(), busy(), dispose()} */
export function createPrinter({out, screen, onIdle, onLine, limit}) {
    const queue = [];
    let timer = null;
    let typing = null;                    // {row, el, at}

    function element(row, text) {
        const cls = ["itl-term-line", row.cls || classify(row.text)].filter(Boolean).join(" ");
        const el = h("div", {class: cls}, text === "" ? " " : text);
        out.append(el);
        while (out.childElementCount > MAX_LINES) out.firstElementChild.remove();
        screen.scrollTop = screen.scrollHeight;
        return el;
    }

    function record(row) {
        onLine?.({text: row.text, cls: row.cls || ""});
        limit?.();
    }

    function append(row) {
        element(row, row.text);
        record(row);
    }

    function stopTimer() {
        if (timer !== null) { clearTimeout(timer); timer = null; }
    }

    function typeStep() {
        timer = null;
        if (!typing) return;
        typing.at++;
        typing.el.textContent = typing.row.text.slice(0, typing.at);
        screen.scrollTop = screen.scrollHeight;
        if (typing.at < typing.row.text.length) { timer = setTimeout(typeStep, typing.row.typed); return; }
        record(typing.row);
        typing = null;
        pump();
    }

    function pump() {
        if (timer !== null || typing) return;
        while (queue.length) {
            const row = queue[0];
            if (row.delay > 0 && !row.waited) {
                row.waited = true;
                timer = setTimeout(() => { timer = null; pump(); }, row.delay);
                return;
            }
            queue.shift();
            if (row.typed > 0 && row.text.length > 1) {
                typing = {row, el: element(row, ""), at: 0};
                timer = setTimeout(typeStep, row.typed);
                return;
            }
            append(row);
        }
        onIdle?.();
    }

    function flush() {
        stopTimer();
        if (typing) {
            typing.el.textContent = typing.row.text;
            record(typing.row);
            typing = null;
        }
        while (queue.length) append(queue.shift());
        onIdle?.();
    }

    return {
        push(lines, instant = false) {
            for (const line of lines || []) queue.push(norm(line));
            if (instant || reducedMotion()) flush();
            else pump();
        },
        flush,
        busy: () => queue.length > 0 || !!typing,
        dispose() { stopTimer(); queue.length = 0; typing = null; },
    };
}
