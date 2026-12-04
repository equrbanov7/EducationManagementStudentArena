// SERVER UI — cihaz tabları: «Ekran» (monitor: POST/BIOS/RAID/quraşdırıcı/terminal), «BMC» (uzaqdan idarəetmə veb-paneli),
// «vHost» (hipervizorun veb-müştərisi; yalnız vHost işləyəndə görünür). `installUi(ui)` SHELL tərəfindən çağırılır.
import {h} from "../dom.js";
import {createScreen} from "./screen_view.js";
import {renderBmc} from "./bmc_tab.js";
import {renderVhost} from "./vhost_tab.js";

const isHost = dev => !!dev && (dev.kind === "server" || dev.kind === "vm");

/** Öz qutumuzda çəkirik: pəncərənin gövdəsi (və brauzerin görünüşü) tablar arasında təkrar işlədilir — ona sinif yapışdırmırıq. */
function boxed(container, make, page = false) {
    const box = h("div", {class: ["itl-srv-pane", page && "is-page"]});
    container.append(box);
    const handle = make(box) || {};
    return {refresh: () => handle.refresh?.(), focus: () => handle.focus?.(), dispose() { handle.dispose?.(); box.remove(); }};
}

export function installUi(ui) {
    if (!ui?.registerDeviceTab || !ui.lab) return;
    const srv = () => ui.lab.server;
    ui.registerDeviceTab({
        id: "screen", title: "Ekran", order: 20,
        match: dev => isHost(dev) && !!srv(),
        render(container, dev) {
            srv().ensure(dev.id);
            ui.flag?.("server-screen-open");
            return boxed(container, box => createScreen(ui, box, dev.id));
        },
    });
    ui.registerDeviceTab({
        id: "bmc", title: "BMC", order: 30,
        match: dev => !!dev && dev.kind === "server" && !!srv() && dev.ports.some(p => p.role === "bmc"),
        render(container, dev) {
            srv().ensure(dev.id);
            return boxed(container, box => renderBmc(ui, box, dev));
        },
    });
    ui.registerDeviceTab({
        id: "vhost", title: "vHost", order: 40,
        match: dev => !!dev && dev.kind === "server" && !!srv() && dev.os?.distro === "vhost" && dev.os?.state === "running",
        render: (container, dev) => boxed(container, box => renderVhost(ui, box, dev)),
    });
    // PC brauzeri (ENDPOINTS: ui.pages): idarəetmə şəbəkəsindəki kompüterdən BMC və ya vHost ünvanına girəndə eyni panellər açılır.
    if (ui.pages?.register) {
        const web = ({url, res}) => (url?.port === 443 || url?.port === 80 ? res?.ip : "");
        ui.pages.register(c => c.dev?.kind === "server" && !!srv() && !!c.dev.hw?.bmc?.ip && c.dev.hw.bmc.ip === web(c),
            (container, c) => boxed(container, box => renderBmc(ui, box, c.dev, {embed: true}), true), {title: "BMC"});
        ui.pages.register(c => c.dev?.kind === "server" && !!srv() && c.dev.os?.distro === "vhost" && !!c.dev.os.hv?.mgmt?.ip && c.dev.os.hv.mgmt.ip === web(c),
            (container, c) => boxed(container, box => renderVhost(ui, box, c.dev, {embed: true}), true), {title: "vHost"});
    }
}

export {createScreen};
