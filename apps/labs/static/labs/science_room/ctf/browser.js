// Simulyasiya olunan brauzer: ünvan sətri, səhifə, mənbə kodu, kukilər. Sorğular yalnız laboratoriyanın öz API-sinə gedir;
// gələn səhifə bloklar şəklindədir və mətn kimi çəkilir — HTML yerləşdirilmir.
import {el, segmented} from "../shared/dom.js";

export function web(part, ctx) {
    let cookies = {}, page = null, view = "page", number = 0;
    const address = el("input.cf-input", {value: part.start, spellcheck: false, autocomplete: "off", "aria-label": "Ünvan", onkeydown: e => { if (e.key === "Enter") go(address.value); }});
    const screen = el("div.cf-web-screen", {tabIndex: 0, "aria-live": "polite"}), status = el("span.cf-muted");
    const tabs = segmented("cf", "Görünüş", [["page", "Səhifə"], ["source", "Mənbə kodu"], ["cookies", "Kukilər"]], view, v => { view = v; draw(); });

    async function go(path, form = null) {
        const mine = ++number;
        path = path.trim().replace(/^https?:\/\/[^/]*/, "") || "/";
        if (!path.startsWith("/")) path = "/" + path;
        address.value = path;
        status.textContent = "Yüklənir…";
        try {
            const res = await ctx.sim({path, cookies, method: form ? "POST" : "GET", form: form || {}});
            if (mine !== number) return;
            page = res.page;
            cookies = {...cookies, ...page.cookies};
            status.textContent = `Status: ${page.status}`;
            if (form) { view = "page"; tabs.set("page"); }
            draw();
        } catch (err) { if (mine === number) status.textContent = err.payload?.message || "Səhifə açılmadı."; }
    }
    function block(b) {
        if (b.type === "heading") return el("h5", {}, b.text);
        if (b.type === "pre") return el("pre", {}, b.text);
        if (b.type === "link") return el("button.cf-web-link", {onclick: () => go(b.href)}, b.text);
        if (b.type === "form") {
            const form = el("form.cf-web-form", {onsubmit: e => { e.preventDefault(); go(b.action, Object.fromEntries(new FormData(form))); }},
                b.fields.map(f => el("label", {}, el("span", {}, f.label), el("input", {name: f.name, autocomplete: "off", spellcheck: false, maxLength: 200}))),
                el("button.cf-web-submit", {type: "submit"}, b.button));
            return form;
        }
        return el("p", {}, b.text);
    }
    function draw() {
        if (!page) return;
        screen.classList.toggle("is-plain", view !== "page");
        if (view === "source") screen.replaceChildren(el("pre", {}, page.source));
        else if (view === "cookies") {
            const names = Object.keys(cookies);
            screen.replaceChildren(...(names.length ? names.map(name => el("label.cf-cookie", {}, el("b", {}, name), el("textarea", {rows: 3, spellcheck: false, value: cookies[name], oninput: e => { cookies[name] = e.target.value.trim(); }}))) : [el("p", {}, "Bu sayt hələ kuki yazmayıb.")]),
                ...(names.length ? [el("button.cf-btn.is-small", {onclick: () => { view = "page"; tabs.set("page"); go(address.value); }}, "Saxla və səhifəni yenilə")] : []));
        } else screen.replaceChildren(...page.blocks.map(block));
    }
    go(part.start);
    return el("section.cf-part", {}, el("div.cf-part-head", {}, el("strong", {}, "Simulyasiya brauzeri"), el("span.cf-gap"), status),
        el("div.cf-web", {}, el("div.cf-web-bar", {}, el("span.cf-web-host", {}, part.host), address, el("button.cf-btn.is-small", {onclick: () => go(address.value)}, "Aç")), tabs.node, screen));
}
