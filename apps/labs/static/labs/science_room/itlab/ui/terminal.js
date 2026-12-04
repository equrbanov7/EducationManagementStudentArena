// İT laboratoriyası — terminal vidceti (CONTRACT §5): istənilən Session üçün (NOS CLI, Linux qabığı, PC cmd).
//   createTerminal(container, session, {title?, onExec?, restore?}) → {el, focus(), print(lines), setSession(s), dispose()}
//   (restore:false → sessiyanın əvvəlki çıxışı bərpa olunmur, banner yenidən göstərilir)
// Real terminal hissi: sürüşən çıxış (son 2000 sətir), yanıb-sönən blok kursor, tarixçə (↑/↓), Tab tamamlaması,
// NOS-da «?» ani köməyi, Ctrl+C / Ctrl+L / Ctrl+Z / Ctrl+A / Ctrl+E / Ctrl+U, çoxsətirli yapışdırma (sətir-sətir icra),
// gizli giriş (parol), gecikməli çıxış (istənilən düymə dərhal tamamlayır), şrift ölçüsü düymələri.
// Yazı üçün gizli, amma real <textarea> işlədilir — mobil klaviatura və IME işləsin; çıxış role="log".
import {clear, disposer, h} from "./dom.js";
import {createPrinter} from "./terminal_out.js";

const MAX_HISTORY = 200;
const FONT_MIN = 11, FONT_MAX = 20, FONT_KEY = "itlTermFont";
const buffers = new WeakMap();          // session → {lines:[{text, cls}], history:[]} — pəncərə bağlanıb açılanda çıxış qalsın

function storedFont() {
    try { const v = Number(window.localStorage.getItem(FONT_KEY)); return v >= FONT_MIN && v <= FONT_MAX ? v : 13; } catch (err) { return 13; }
}

function commonPrefix(words) {
    let common = words[0] || "";
    for (const w of words) while (!w.startsWith(common)) common = common.slice(0, -1);
    return common;
}

function columns(words, width = 78) {
    const cell = Math.max(...words.map(w => w.length)) + 2;
    const per = Math.max(1, Math.floor(width / cell));
    const out = [];
    for (let i = 0; i < words.length; i += per) out.push(words.slice(i, i + per).map(w => w.padEnd(cell)).join("").trimEnd());
    return out;
}

export function createTerminal(container, initialSession, opts = {}) {
    const d = disposer();
    let session = initialSession;
    let store = null;
    let secret = false;
    let histAt = -1, histDraft = "";
    let escaped = false;                  // Esc basılıb → növbəti Tab fokusdan çıxır (klaviatura tələsi olmasın)
    let fontPx = storedFont();
    let disposed = false;

    const out = h("div", {class: "itl-term-out", role: "log", "aria-live": "polite", "aria-label": "Terminal çıxışı"});
    const promptEl = h("span", {class: "itl-term-prompt"});
    const beforeEl = h("span", {class: "itl-term-typed"});
    const caretEl = h("span", {class: "itl-term-caret"}, " ");
    const afterEl = h("span", {class: "itl-term-typed"});
    const inputLine = h("div", {class: "itl-term-inputline"}, promptEl, beforeEl, caretEl, afterEl);
    const input = h("textarea", {
        class: "itl-term-input", rows: "1", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false",
        "aria-label": "Əmr sətri (Esc, sonra Tab — terminaldan çıxış)",
    });
    const screen = h("div", {class: "itl-term-screen"}, out, inputLine, input);
    const titleEl = h("span", {class: "itl-term-title"}, opts.title || "Terminal");
    const btn = (label, title, onClick) => h("button", {type: "button", class: "itl-term-btn", title, "aria-label": title, onClick}, label);
    const bar = h("div", {class: "itl-term-bar"}, h("span", {class: "itl-term-dot", "aria-hidden": "true"}), titleEl,
        h("span", {class: "itl-term-keys", "aria-hidden": "true"}, "Tab — tamamla · ? — kömək · ↑↓ — tarixçə"),
        btn("A−", "Şrifti kiçilt", () => zoom(-1)), btn("A+", "Şrifti böyüt", () => zoom(1)),
        btn("Kopyala", "Çıxışı mübadilə buferinə kopyala", copyAll), btn("Təmizlə", "Ekranı təmizlə (Ctrl+L)", () => { wipe(); focus(); }));
    const root = h("div", {class: "itl-term", role: "group", "aria-label": opts.title || "Terminal"}, bar, screen);
    container.append(root);

    const printer = createPrinter({out, screen, onIdle: renderInput, onLine: row => store?.lines.push(row), limit: () => trim()});

    function trim() {
        if (store && store.lines.length > 2000) store.lines.splice(0, store.lines.length - 2000);
    }

    function zoom(step) {
        fontPx = Math.max(FONT_MIN, Math.min(FONT_MAX, fontPx + step));
        root.style.setProperty("--itl-term-fs", `${fontPx}px`);
        try { window.localStorage.setItem(FONT_KEY, String(fontPx)); } catch (err) { /* saxlanmasa da olar */ }
    }

    function copyAll() {
        const sel = window.getSelection?.();
        const picked = sel && !sel.isCollapsed && out.contains(sel.anchorNode) ? String(sel) : "";
        const text = picked || [...out.children].map(el => el.textContent).join("\n");
        try { navigator.clipboard?.writeText(text); } catch (err) { /* icazə yoxdur */ }
    }

    function wipe() {
        printer.flush();
        clear(out);
        if (store) store.lines.length = 0;
    }

    function promptText() {
        try { return String(session.prompt() ?? ""); } catch (err) { return "> "; }
    }

    function renderInput() {
        if (disposed) return;
        inputLine.hidden = printer.busy();
        const value = input.value;
        const at = Math.min(input.selectionStart ?? value.length, value.length);
        promptEl.textContent = promptText();
        if (secret) {
            beforeEl.textContent = "";
            caretEl.textContent = " ";
            afterEl.textContent = "";
        } else {
            beforeEl.textContent = value.slice(0, at);
            caretEl.textContent = value[at] || " ";
            afterEl.textContent = value.slice(at + 1);
        }
        screen.scrollTop = screen.scrollHeight;
    }

    function setLine(text, at = text.length) {
        input.value = text;
        try { input.setSelectionRange(at, at); } catch (err) { /* jsdom */ }
        renderInput();
    }

    function show(lines, instant = false) {
        printer.push(lines, instant);
    }

    function applyResult(res, instant) {
        if (!res) return;
        if (res.clear) wipe();
        show(res.lines || [], instant);
        secret = !!res.secret;
        input.classList.toggle("is-secret", secret);
    }

    function submit(text, instant = false) {
        printer.flush();
        const prompt = promptText();
        show([{text: prompt + (secret ? "" : text), cls: "itl-term-echo"}], true);
        if (!secret && text.trim() && store.history[store.history.length - 1] !== text) {
            store.history.push(text);
            if (store.history.length > MAX_HISTORY) store.history.shift();
        }
        histAt = -1;
        let res;
        try { res = session.exec(text); } catch (err) { res = {lines: [`% ${String(err?.message || err)}`]}; }
        applyResult(res, instant);
        try { opts.onExec?.(text, res); } catch (err) { console.error(err); }
        setLine("");
    }

    function history(step) {
        const hist = store.history;
        if (!hist.length || secret) return;
        if (histAt < 0) { if (step > 0) return; histDraft = input.value; histAt = hist.length; }
        histAt += step;
        if (histAt >= hist.length) { histAt = -1; setLine(histDraft); return; }
        histAt = Math.max(0, histAt);
        setLine(hist[histAt]);
    }

    function complete() {
        if (secret || typeof session.complete !== "function") return;
        const value = input.value, at = input.selectionStart ?? value.length;
        const head = value.slice(0, at), tail = value.slice(at);
        let res;
        try { res = session.complete(head) || {line: head, options: []}; } catch (err) { return; }
        const options = res.options || [];
        let line = res.line ?? head;
        if (options.length > 1) {
            show([{text: promptText() + value, cls: "itl-term-echo"}, ...columns(options)], true);
            if (line === head) {                                    // sessiya ümumi prefiksi özü uzatmayıbsa
                const word = head.split(/\s+/).pop() || "";
                const common = commonPrefix(options);
                if (common.length > word.length && common.startsWith(word)) line = head.slice(0, head.length - word.length) + common;
            }
        }
        setLine(line + tail, line.length);
    }

    function inlineHelp() {
        if (secret || session.kind !== "nos" || typeof session.help !== "function") return false;
        const value = input.value;
        let lines;
        try { lines = session.help(value); } catch (err) { return false; }
        if (!Array.isArray(lines) || !lines.length) return false;
        show([{text: `${promptText()}${value}?`, cls: "itl-term-echo"}, ...lines], true);
        renderInput();
        return true;
    }

    function signal(name, echo) {
        printer.flush();
        show([{text: promptText() + (secret ? "" : input.value) + echo, cls: "itl-term-echo"}], true);
        let res = null;
        try { res = session.signal?.(name) || null; } catch (err) { res = null; }
        secret = false;
        input.classList.remove("is-secret");
        if (res) show((res.lines || []).filter(l => l !== "^Z" && l !== "^C"), true);
        setLine("");
    }

    function paste(text) {
        const parts = String(text).replace(/\r\n?/g, "\n").split("\n");
        if (parts.length === 1) return false;
        const at = input.selectionStart ?? input.value.length;
        parts[0] = input.value.slice(0, at) + parts[0];
        const last = parts.pop();
        for (const line of parts) submit(line, true);               // konfiq yapışdırmaq kimi: sətir-sətir, gecikməsiz
        setLine(last);
        return true;
    }

    function onKey(e) {
        if (e.isComposing) return;
        const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
        const key = e.key;
        if (key === "Escape") { escaped = true; if (printer.busy()) printer.flush(); return; }
        if (key === "Tab") {
            if (escaped || e.shiftKey) { escaped = false; return; }   // fokus terminaldan çıxır
            e.preventDefault();
            printer.flush();
            complete();
            return;
        }
        escaped = false;
        if (printer.busy()) {
            printer.flush();
            if (key === "Enter" || (ctrl && key.toLowerCase() === "c")) { e.preventDefault(); return; }
        }
        if (key === "Enter") { e.preventDefault(); submit(input.value); return; }
        if (key === "ArrowUp") { e.preventDefault(); history(-1); return; }
        if (key === "ArrowDown") { e.preventDefault(); history(1); return; }
        if (key === "?" && !ctrl && !e.metaKey) { if (inlineHelp()) e.preventDefault(); return; }
        if (!ctrl) return;
        const k = key.toLowerCase();
        if (k === "c") {
            const sel = window.getSelection?.();
            if (sel && !sel.isCollapsed && root.contains(sel.anchorNode)) return;   // seçilmiş mətn var → adi kopyalama
            e.preventDefault();
            signal("ctrl-c", "^C");
        } else if (k === "z") { e.preventDefault(); signal("ctrl-z", "^Z"); }
        else if (k === "l") { e.preventDefault(); wipe(); renderInput(); }
        else if (k === "a") { e.preventDefault(); setLine(input.value, 0); }
        else if (k === "e") { e.preventDefault(); setLine(input.value); }
        else if (k === "u") { e.preventDefault(); setLine(""); }
    }

    function onInput() {
        if (input.value.includes("\n")) {                            // mobil «Enter» və ya çoxsətirli daxiletmə
            const text = input.value;
            input.value = "";
            if (!paste(text)) setLine(text.replace(/\n/g, ""));
            return;
        }
        renderInput();
    }

    function focus() {
        try { input.focus({preventScroll: true}); } catch (err) { input.focus(); }
        renderInput();
    }

    function attach(next, {banner = true} = {}) {
        printer.flush();
        session = next;
        store = buffers.get(session);
        const fresh = !store;
        if (fresh) buffers.set(session, store = {lines: [], history: []});
        root.dataset.kind = session.kind || "";
        clear(out);
        secret = false;
        histAt = -1;
        const saved = store.lines.splice(0);
        if (opts.restore !== false) printer.push(saved, true);
        if ((fresh || opts.restore === false) && banner) {
            let lines = [];
            try { lines = session.banner?.() || []; } catch (err) { lines = []; }
            printer.push(lines, true);
        }
        setLine("");
    }

    d.on(input, "keydown", onKey);
    d.on(input, "input", onInput);
    d.on(input, "keyup", renderInput);
    d.on(input, "select", renderInput);
    d.on(input, "focus", () => root.classList.add("is-focused"));
    d.on(input, "blur", () => root.classList.remove("is-focused"));
    d.on(input, "paste", e => {
        const text = e.clipboardData?.getData("text") ?? "";
        if (text.includes("\n") || text.includes("\r")) { e.preventDefault(); paste(text); }
    });
    d.on(screen, "mouseup", () => {
        const sel = window.getSelection?.();
        if (!sel || sel.isCollapsed) focus();                        // mətn seçilibsə fokusu oğurlama — kopyalamaq olsun
    });
    root.style.setProperty("--itl-term-fs", `${fontPx}px`);
    attach(session);

    return {
        el: root,
        focus,
        /** Sessiyadan kənar sətirlər (məs. konsol jurnalı): gözləyən çıxışın ardınca, prompt-un üstündə görünür. */
        print(lines, {instant = false} = {}) { if (!disposed && lines?.length) { show(lines, instant); renderInput(); } },
        setSession(next, options) { attach(next, options); },
        setTitle(text) { titleEl.textContent = text; root.setAttribute("aria-label", text); },
        flush() { printer.flush(); renderInput(); },
        dispose() {
            disposed = true;
            printer.flush();
            printer.dispose();
            d.dispose();
            root.remove();
        },
    };
}
