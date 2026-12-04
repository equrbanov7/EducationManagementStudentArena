// İT laboratoriyası — bütün UI modullarının qoşulması (CONTRACT §5). app.js bunu `ui` qurulandan sonra çağırır.
// Hər modul yalnız `ui`-nin genişlənmə nöqtələrindən istifadə edir: registerView / registerDeviceTab / registerShelfSection.
import {installUi as installRoom} from "./room_view.js";
import {installUi as installTopology} from "./topology.js";
import {installUi as installConfig} from "./config_tab.js";
import {installUi as installCli} from "./cli_tab.js";
import {installUi as installEndpoints} from "./endpoints/index.js";
import {installUi as installServer} from "./server/index.js";

// Sıra: ENDPOINTS SERVER-dən ƏVVƏL gəlir — `ui.pages.register(...)` orada yaranır, SERVER-in BMC/vHost səhifələri onu işlədir.
export const UI_INSTALLERS = [installRoom, installTopology, installConfig, installCli, installEndpoints, installServer];

export function installAllUi(ui) {
    for (const install of UI_INSTALLERS) {
        try { install(ui); } catch (err) { console.error(err); }
    }
}
