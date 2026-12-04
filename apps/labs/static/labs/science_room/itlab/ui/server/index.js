// SERVER UI — cihaz tabları: «Ekran» (monitor: POST/BIOS/RAID/quraşdırıcı/terminal), «BMC» (uzaqdan idarəetmə veb-paneli),
// «vHost» (hipervizorun veb-müştərisi; yalnız vHost işləyəndə görünür). `installUi(ui)` SHELL tərəfindən çağırılır.
import {createScreen} from "./screen_view.js";
import {renderBmc} from "./bmc_tab.js";
import {renderVhost} from "./vhost_tab.js";

const isHost = dev => !!dev && (dev.kind === "server" || dev.kind === "vm");

export function installUi(ui) {
    if (!ui?.registerDeviceTab || !ui.lab) return;
    const srv = () => ui.lab.server;
    ui.registerDeviceTab({
        id: "screen", title: "Ekran", order: 20,
        match: dev => isHost(dev) && !!srv(),
        render(container, dev) {
            container.classList.add("itl-srv-pane");
            srv().ensure(dev.id);
            ui.flag?.("server-screen-open");
            return createScreen(ui, container, dev.id);
        },
    });
    ui.registerDeviceTab({
        id: "bmc", title: "BMC", order: 30,
        match: dev => !!dev && dev.kind === "server" && !!srv() && dev.ports.some(p => p.role === "bmc"),
        render(container, dev) {
            container.classList.add("itl-srv-pane");
            srv().ensure(dev.id);
            return renderBmc(ui, container, dev);
        },
    });
    ui.registerDeviceTab({
        id: "vhost", title: "vHost", order: 40,
        match: dev => !!dev && dev.kind === "server" && !!srv() && dev.os?.distro === "vhost" && dev.os?.state === "running",
        render(container, dev) {
            container.classList.add("itl-srv-pane");
            return renderVhost(ui, container, dev);
        },
    });
}

export {createScreen};
