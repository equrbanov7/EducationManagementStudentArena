// İT laboratoriyası — saxta brauzerin səhifə qatı: səhifə render-lərinin reyestri + ümumi səhifə modeli + xəta səhifələri.
// Başqa modullar öz idarəetmə panellərini brauzerdə göstərmək üçün qeydiyyatdan keçir:
//   ui.pages.register(({dev, url, service, page}) => dev.kind === "server" && url.port === 443,
//                     (container, {dev, url, page, nav, ui}) => { …DOM…; return {refresh?(), dispose?()}; })
// Uyğun render tapılmasa, hədəfin `service.page {title, body}` modeli göstərilir. body: mətn | [mətn | {h} | {p} |
// {list:[…]} | {table:[[…]]} | {code} | {note} | {link:{href, text}}].
import {h, clear} from "../dom.js";
import {ico, btn} from "./widgets.js";

const registry = [];

/** match(ctx) → bool; render(container, ctx) → {refresh?, dispose?} | void. Son qeyd olunan əvvəl yoxlanır. */
export function registerPage(match, render, {title = ""} = {}) {
    if (typeof match !== "function" || typeof render !== "function") return () => {};
    const entry = {match, render, title};
    registry.unshift(entry);
    return () => { const i = registry.indexOf(entry); if (i >= 0) registry.splice(i, 1); };
}

export function findPage(ctx) {
    for (const entry of registry) {
        try { if (entry.match(ctx)) return entry; } catch (err) { console.error(err); }
    }
    return null;
}

function hue(text) {
    let x = 7;
    for (const ch of String(text)) x = (x * 31 + ch.codePointAt(0)) % 360;
    return x;
}

function block(item, nav) {
    if (item == null || item === false) return null;
    if (typeof item === "string") return item.split("\n").filter(Boolean).map(line => h("p", {}, line));
    if (Array.isArray(item)) return item.map(x => block(x, nav));
    const out = [];
    if (item.h) out.push(h("h2", {}, item.h));
    if (item.p) out.push(h("p", {}, item.p));
    if (item.note) out.push(h("p", {class: "itl-ep-site-note"}, ico("info", {size: 15}), item.note));
    if (item.code) out.push(h("pre", {class: "itl-ep-site-code"}, item.code));
    if (item.list) out.push(h("ul", {}, item.list.map(x => h("li", {}, x))));
    if (item.table) out.push(h("div", {class: "itl-ep-tablewrap"}, h("table", {class: "itl-ep-table"}, h("tbody", {}, item.table.map(r => h("tr", {}, [].concat(r).map(c => h("td", {}, c))))))));
    if (item.link) out.push(h("p", {}, h("button", {type: "button", class: "itl-ep-site-link", onClick: () => nav.go(item.link.href)}, item.link.text || item.link.href)));
    return out;
}

/** Ümumi sayt görünüşü (intranet səhifələri, provayderin nümunə saytları). */
export function renderSite(container, {res, nav}) {
    const {page, url} = res;
    const el = h("article", {class: "itl-ep-site", vars: {"--site-h": String(hue(url.host))}},
        h("header", {class: "itl-ep-site-head"},
            h("span", {class: "itl-ep-site-logo", "aria-hidden": "true"}, (page.title || url.host).trim().charAt(0).toUpperCase()),
            h("div", {}, h("strong", {}, page.title || url.host), h("small", {}, url.host)),
            h("nav", {class: "itl-ep-site-nav"}, (page.links || []).map(l => h("button", {type: "button", class: "itl-ep-site-link", onClick: () => nav.go(l.href)}, l.text || l.href)))),
        h("div", {class: "itl-ep-site-body"}, h("h1", {}, page.title || url.host), block(page.body, nav)),
        h("footer", {class: "itl-ep-site-foot"}, `${url.host} · laboratoriya şəbəkəsində nümunə səhifə · server ${res.ip}`));
    container.append(el);
}

/** Cihazın veb interfeysi üçün render yoxdursa göstərilən sadə «cihaz səhifəsi». */
export function renderDevicePage(container, {res, dev}) {
    container.append(h("article", {class: "itl-ep-site is-device"},
        h("div", {class: "itl-ep-site-body"},
            h("h1", {}, dev?.cfg?.hostname || dev?.name || res.url.host),
            h("p", {}, "Bu cihazın veb interfeysi işləyir, amma bu laboratoriyada onun ayrıca idarəetmə səhifəsi yoxdur."),
            h("dl", {class: "itl-ep-kv"}, h("dt", {}, "Ünvan"), h("dd", {class: "is-mono"}, res.ip), h("dt", {}, "Xidmət"), h("dd", {class: "is-mono"}, `${res.service || "http"} / tcp ${res.url.port}`)))));
}

const ERR_ICON = {ERR_INTERNET_DISCONNECTED: "eth", HTTP_404: "info"};

/** Brauzerin xəta səhifəsi (AZ izah + texniki kod). */
export function renderError(container, {res, nav}) {
    const details = h("div", {class: "itl-ep-err-more", hidden: true},
        res.detail && h("p", {}, res.detail),
        h("p", {class: "is-mono"}, [res.url ? `URL: ${res.url.href}` : "", res.ip ? `IP: ${res.ip}` : "", res.reason ? `səbəb: ${res.reason}` : ""].filter(Boolean).join("  ·  ")));
    const el = h("div", {class: "itl-ep-err"},
        h("div", {class: "itl-ep-err-ico", "aria-hidden": "true"}, ico(ERR_ICON[res.code] || "warn", {size: 44})),
        h("h1", {}, res.title),
        h("p", {class: "itl-ep-err-text"}, res.url ? h("strong", {}, res.url.host) : null, res.url ? " — " : "", res.text),
        h("p", {class: "itl-ep-err-try"}, "Yoxlayın:"),
        h("ul", {}, (res.tips || []).map(t => h("li", {}, t))),
        h("code", {class: "itl-ep-err-code"}, res.code),
        h("div", {class: "itl-ep-actions"},
            btn("Yenidən yüklə", () => nav.reload(), {kind: "primary", icon: "reload"}),
            btn("Ətraflı", () => { details.hidden = !details.hidden; }, {kind: "ghost"})),
        details);
    container.append(el);
}

/** Yeni vərəq (başlanğıc səhifə). `tiles` — [{href, text, sub}] */
export function renderStart(container, {nav, tiles = []}) {
    container.append(h("div", {class: "itl-ep-newtab"},
        h("div", {class: "itl-ep-newtab-logo", "aria-hidden": "true"}, ico("globe", {size: 40})),
        h("h1", {}, "Yeni vərəq"),
        h("p", {}, "Ünvan sətrinə saytın adını və ya IP ünvanını yazıb Enter basın."),
        tiles.length ? h("div", {class: "itl-ep-tiles"}, tiles.map(t => h("button", {type: "button", class: "itl-ep-tile", onClick: () => nav.go(t.href)},
            h("span", {class: "itl-ep-tile-ico", vars: {"--site-h": String(hue(t.href))}}, (t.text || t.href).charAt(0).toUpperCase()),
            h("strong", {}, t.text || t.href), h("small", {}, t.sub || t.href)))) : null));
}

/**
 * Sorğu nəticəsini konteynerə çəkir. → {refresh?, dispose?} (qeydiyyatlı render-in qaytardığı).
 * nav: {go(url), reload(), back()}
 */
export function renderResult(ui, container, res, nav) {
    clear(container);
    if (!res) { renderStart(container, {nav}); return null; }
    if (!res.ok) { renderError(container, {res, nav}); return null; }
    const dev = ui.lab.dev(res.target);
    const ctx = {ui, lab: ui.lab, dev, url: res.url, service: res.service, page: res.page, res, nav};
    const entry = dev ? findPage(ctx) : null;
    if (entry) {
        try { return entry.render(container, ctx) || null; }
        catch (err) { console.error(err); clear(container); }
    }
    if (res.page.kind === "device" && !(Array.isArray(res.page.body) ? res.page.body.length : res.page.body)) renderDevicePage(container, {res, dev});
    else renderSite(container, {res, nav});
    return null;
}

export const pagesApi = {register: registerPage, find: findPage};
