// İT laboratoriyası — son istifadəçi cihazlarının UI-si: cihaz tabları və brauzer səhifələrinin reyestri.
//   desktop  «İş masası»  — kompüter / noutbuk        phone    «Telefon»    — IP telefon
//   pbxadmin «ATS paneli» — IP‑ATS                     apadmin  «AP paneli»  — Wi‑Fi giriş nöqtəsi
//   printer  «Printer»    — şəbəkə printeri
// Brauzer: `ui.pages.register(match, render)` — başqa modullar (BMC, vHost…) öz veb panellərini əlavə edir.
import {renderDesktop} from "./desktop.js";
import {renderPhone} from "./phone.js";
import {renderPbxAdmin} from "./pbxadmin.js";
import {renderApAdmin, renderPrinter} from "./apadmin.js";
import {registerPage, pagesApi} from "./pages.js";
import {preloadTerminal} from "./desk_term.js";

export {registerPage};

const WEB_PORTS = new Set([80, 443, 8080, 8443]);

export function installUi(ui) {
    const earlier = ui.pages && ui.pages !== pagesApi && Array.isArray(ui.pages.pending) ? ui.pages.pending : [];
    ui.pages = pagesApi;
    for (const item of earlier) registerPage(item.match || item[0], item.render || item[1]);
    preloadTerminal(ui);

    const tab = (id, title, order, kinds, render) => ui.registerDeviceTab({id, title, order, match: dev => kinds.includes(dev.kind), render: (container, dev) => render(ui, container, dev)});
    tab("desktop", "İş masası", 5, ["pc", "laptop"], renderDesktop);
    tab("phone", "Telefon", 5, ["phone"], renderPhone);
    tab("pbxadmin", "ATS paneli", 8, ["pbx"], renderPbxAdmin);
    tab("apadmin", "AP paneli", 8, ["ap"], renderApAdmin);
    tab("printer", "Printer", 8, ["printer"], renderPrinter);

    const web = (kind, render) => registerPage(ctx => ctx.dev?.kind === kind && WEB_PORTS.has(ctx.url.port),
        (container, ctx) => render(ui, container, ctx.dev, {embedded: true}));
    web("pbx", renderPbxAdmin);
    web("ap", renderApAdmin);
    web("printer", renderPrinter);
    return ui.pages;
}
