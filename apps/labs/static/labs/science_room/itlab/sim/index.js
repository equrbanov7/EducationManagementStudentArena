// İT laboratoriyası — tam laboratoriya: bütün altsistemlərin quraşdırıcıları bir yerdə (CONTRACT §3, «Aggregators»).
// Sıra vacibdir: kataloq/mühərrik → fiziki qat → CLI → server → PK/son cihazlar → telefoniya → SHELL yoxlamaları.
import {createLab} from "./lab.js";
import {install as installNet} from "./engine.js";
import {install as installPhysical} from "./physical.js";
import {install as installCli} from "./cli/index.js";
import {install as installServer} from "./server/index.js";
import {install as installPc} from "./pc.js";
import {install as installVoice} from "./voice.js";
import {install as installChecks} from "./checks_ui.js";

export const INSTALLERS = [installNet, installPhysical, installCli, installServer, installPc, installVoice, installChecks];

/** Bütün modulları qoşulmuş `lab`. world verilərsə (saxlanmış dünya) ondan başlayır. */
export function createFullLab(world) {
    const lab = createLab(world ? {world} : {});
    for (const install of INSTALLERS) install(lab);
    return lab;
}
