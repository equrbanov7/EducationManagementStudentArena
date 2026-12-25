// İT laboratoriyası — iş masasının terminal tətbiqləri: «Əmr sətri» və «Serial konsol».
// Ortaq terminal vidceti (ui/terminal.js, CLI agenti) varsa o işlədilir; yoxdursa buradakı sadə terminal.
import {h, clear} from "../dom.js";
import {btn, ico, dot} from "./widgets.js";
import {createPcSession} from "../../sim/pc_shell.js";
import {deviceUp} from "../../sim/world.js";
import {openNano} from "../server/nano.js";

let shared = null;          // createTerminal (CLI agentinin vidceti) — installUi zamanı yüklənməyə çalışılır

export function preloadTerminal(ui) {
    if (typeof ui.createTerminal === "function") { shared = ui.createTerminal; return Promise.resolve(true); }
    return import("../terminal.js").then(mod => { if (typeof mod.createTerminal === "function") shared = mod.createTerminal; return !!shared; }).catch(() => false);
}

/** Sadə terminal: çıxış sahəsi + giriş sətri (tarixçə ↑/↓, Tab tamamlama, gecikməli sətirlər, gizli giriş). */
export function miniTerminal(container, session, {onExec = null, cls = ""} = {}) {
    let cur = session, timer = null, queue = [], secret = false, hIndex = -1;
    const history = [];
    const out = h("div", {class: "itl-ep-term-out", role: "log", "aria-live": "polite"});
    const prompt = h("span", {class: "itl-ep-term-prompt"});
    const input = h("input", {class: "itl-ep-term-input", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "Əmr sətri"});
    const row = h("div", {class: "itl-ep-term-row"}, prompt, input);
    const el = h("div", {class: ["itl-ep-term", cls], onClick: () => { if (!String(window.getSelection?.() || "")) input.focus(); }}, out, row);
    container.append(el);

    const line = (text, c = "") => { out.append(h("div", {class: ["itl-ep-term-line", c]}, text === "" ? " " : text)); };
    const bottom = () => { el.scrollTop = el.scrollHeight; };
    const sync = () => {
        let p = "";
        try { p = cur.prompt(); } catch { p = "> "; }
        prompt.textContent = p;
        input.type = secret ? "password" : "text";
        row.hidden = !!queue.length;
        bottom();
    };
    function drain() {
        timer = null;
        while (queue.length) {
            const item = queue[0];
            const delay = typeof item === "object" ? item.delay || 0 : 0;
            if (delay > 0 && !item.waited) { item.waited = true; timer = setTimeout(drain, delay); row.hidden = true; return; }
            queue.shift();
            line(typeof item === "string" ? item : item.text ?? "", typeof item === "object" ? item.cls : "");
            bottom();
        }
        sync();
        input.focus({preventScroll: true});
    }
    function flush() { if (timer) clearTimeout(timer); for (const item of queue) if (typeof item === "object") item.waited = true; drain(); }
    function run(text) {
        line(prompt.textContent + (secret ? "" : text), "is-cmd");
        if (text.trim() && !secret) { history.unshift(text); if (history.length > 50) history.length = 50; }
        hIndex = -1;
        let res;
        try { res = cur.exec(text) || {}; } catch (err) { res = {lines: [`error: ${String(err?.message || err)}`]}; }
        secret = !!res.secret;
        if (res.clear) clear(out);
        queue.push(...(res.lines || []));
        drain();
        onExec?.(text, res);
    }
    input.addEventListener("keydown", ev => {
        if (ev.key === "Enter") { ev.preventDefault(); const text = input.value; input.value = ""; run(text); }
        else if (ev.key === "Tab") {
            ev.preventDefault();
            let c;
            try { c = cur.complete?.(input.value); } catch { c = null; }
            if (!c) return;
            if (c.options?.length > 1) { line(prompt.textContent + input.value, "is-cmd"); line(c.options.join("   "), "is-dim"); bottom(); }
            input.value = c.line ?? input.value;
        } else if (ev.key === "ArrowUp") { ev.preventDefault(); if (hIndex < history.length - 1) input.value = history[++hIndex]; }
        else if (ev.key === "ArrowDown") { ev.preventDefault(); hIndex = Math.max(-1, hIndex - 1); input.value = hIndex < 0 ? "" : history[hIndex]; }
        else if (ev.key === "c" && ev.ctrlKey) { ev.preventDefault(); if (queue.length) { flush(); line("^C"); } else { line(prompt.textContent + input.value + "^C", "is-cmd"); input.value = ""; } }
        else if (ev.key === "l" && ev.ctrlKey) { ev.preventDefault(); clear(out); }
        else if (ev.key === "Escape" && input.value) { ev.preventDefault(); ev.stopPropagation(); input.value = ""; }
    });
    el.addEventListener("keydown", ev => { if (queue.length && ev.key === "c" && ev.ctrlKey) { ev.preventDefault(); flush(); line("^C"); } });

    const api = {
        el, focus: () => input.focus({preventScroll: true}),
        print(lines) { queue.push(...[].concat(lines)); drain(); },
        setSession(next) { cur = next; secret = false; sync(); },
        exec: run,
        dispose() { if (timer) clearTimeout(timer); el.remove(); },
    };
    let banner = [];
    try { banner = cur.banner?.() || []; } catch { banner = []; }
    api.print(banner);
    sync();
    return api;
}

/** Terminal açır: ortaq vidcet (varsa) və ya mini terminal. → {focus, print, setSession, dispose, exec?} */
export function mountTerminal(container, session, opts = {}) {
    if (shared) {
        try { const t = shared(container, session, opts); if (t) return t; } catch (err) { console.error(err); clear(container); }
    }
    return miniTerminal(container, session, opts);
}

/** «Əmr sətri» tətbiqi. */
export function cmdApp(ui, dev) {
    return {
        id: "cmd", title: "Əmr sətri", icon: "term", w: 600, h: 360,
        render(body, win) {
            const session = ui.lab.cli(dev.id) || createPcSession(ui.lab, dev);
            const wrap = h("div", {class: "itl-ep-termwrap"});
            body.append(wrap);
            let nano = null;
            const term = mountTerminal(wrap, session, {title: "Əmr sətri", onExec: (line, res) => {
                if (res?.exit) { win.close(); return; }
                ui.flag?.("pc:cmd");
                if (res?.editor) nano = openNano(wrap, session, res.editor, () => { nano = null; term.focus?.(); });       // ssh ilə açılan serverdə «nano»
            }});
            return {focus: () => (nano ? wrap.querySelector("textarea")?.focus() : term.focus?.()), dispose: () => term.dispose?.()};
        },
    };
}

/** «Serial konsol» tətbiqi: konsol kabeli ilə qoşulmuş cihazların siyahısı → seçiləndə onun konsolu açılır. */
export function serialApp(ui, dev) {
    return {
        id: "serial", title: "Serial konsol", icon: "serial", w: 620, h: 380,
        render(body, win) {
            const {lab} = ui;
            let term = null, openCom = null, sig = "";
            const root = h("div", {class: "itl-ep-serial"});
            body.append(root);

            function list() {
                const links = lab.pc?.consoleLinks(dev.id) || [];
                clear(root);
                root.append(h("div", {class: "itl-ep-serial-list"},
                    h("h3", {}, "Serial xətlər (COM)"),
                    h("p", {class: "itl-ep-hint"}, "Yeni cihazın ilk sazlanması konsol kabeli ilə edilir: kabelin bir ucu kompüterin USB portuna, o biri ucu cihazın CONSOLE portuna taxılır."),
                    links.length ? h("ul", {class: "itl-ep-rows"}, links.map(l => h("li", {class: "itl-ep-rowitem"},
                        dot(deviceUp(l.peer.dev) ? "ok" : "off"),
                        h("div", {class: "itl-ep-rowmain"}, h("strong", {}, `${l.com} — ${l.peer.dev.cfg?.hostname || l.peer.dev.name}`),
                            h("small", {}, `9600 bod · 8 bit · paritet yox · 1 stop bit${deviceUp(l.peer.dev) ? "" : " · cihaz sönülüdür"}`)),
                        btn("Qoşul", () => open(l), {kind: "primary", icon: "term", small: true}))))
                        : h("p", {class: "itl-ep-empty"}, ico("serial", {size: 22}), "Konsol kabeli taxılmayıb. Anbardan «Konsol kabeli» götürüb bu kompüterin USB portu ilə cihazın CONSOLE portunu birləşdirin.")));
            }
            function open(link) {
                clear(root);
                openCom = link.com;
                const session = createPcSession(lab, dev);
                const first = session.exec(`console ${link.com}`);
                const bar = h("div", {class: "itl-ep-serial-bar"}, dot("ok"), h("span", {}, `${link.com} · 9600 8N1 · ${link.peer.dev.cfg?.hostname || link.peer.dev.name}`),
                    btn("Xətti bağla", () => { term?.dispose?.(); term = null; openCom = null; list(); }, {kind: "ghost", small: true}));
                const wrap = h("div", {class: "itl-ep-termwrap"});
                root.append(bar, wrap);
                term = mountTerminal(wrap, session, {title: link.com, cls: "is-serial", onExec: () => { if (!session.nested()) { term?.dispose?.(); term = null; openCom = null; list(); } }});
                term.print?.((first.lines || []).filter(l => !(typeof l === "string" && l.startsWith("Type ~."))));
                win.setTitle(`Serial konsol — ${link.com}`);
                ui.flag?.("pc:console");
                term.focus?.();
            }
            const signature = () => (lab.pc?.consoleLinks(dev.id) || []).map(l => `${l.com}:${l.peer.dev.id}:${deviceUp(l.peer.dev)}`).join("|");
            sig = signature();
            list();
            return {
                refresh() { const next = signature(); if (next !== sig && !openCom) { sig = next; list(); } else sig = next; },
                focus: () => term?.focus?.(),
                dispose: () => term?.dispose?.(),
            };
        },
    };
}
