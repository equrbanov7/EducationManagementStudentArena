import { mountBombDrawer } from './bomb_drawer.js?v=lx20261214c';
import { bindDebugToggle, log, tr } from './utils.js?v=lx20261214c';
import { state } from './state.js?v=lx20261214c';
import { setSfxVolume, stopAllLoops } from './audio.js?v=lx20261214c';
import { hydrateIcons } from './icons.js?v=lx20261214c';
import { setSessionState } from './presentation.js?v=lx20261214c';
import { applySessionSettings } from './settings.js?v=lx20261214c';
import {
    clearPendingStateSync,
    startLobbyResync,
    startStatePolling,
    stopLobbyResync,
    stopStatePolling,
    syncState,
} from './api.js?v=lx20261214c';
import { closeHostSockets, connectHostSockets, ensureInitialStateSync } from './sockets.js?v=lx20261214c';
import { bindAudioUnlockEvents, bindHostEvents } from './events.js?v=lx20261214c';
import { installHostController } from './controller.js?v=lx20261214c';
import { mountSoundDock } from './sound_dock.js?v=lx20261214c';
import { mountTypedDrawer } from './typed_drawer.js?v=lx20261214c';
import { bindCopyGuard } from './copy_guard.js?v=lx20261214c';
import { bindTimeSettingEvents, renderTimeSettings } from './time_setting.js?v=lx20261214c';
import { bindPlayersDrawer } from './players_drawer.js?v=lx20261214c';
import { applyStyleToDocument, setPresentationStyle } from './style_mode.js?v=lx20261214c';
import { mountPowerControls } from './powerups.js?v=lx20261214c';
import { mountCreatures } from './creatures.js?v=lx20261214c';

// 2026-10-19: təqdimat üslubu İLK render-dən əvvəl (lobbi səhnəsi baş hərflərlə çəkilsin).
setPresentationStyle(state.sessionSettings);
applyStyleToDocument();

// Tənzimləmə çekməcəsindəki səs sürüşdürücüsü (host_lobby_shell.js) bu qlobalı çağırır.
window.setSfxVolume = setSfxVolume;

hydrateIcons();
bindDebugToggle();
installHostController();
connectHostSockets();
bindHostEvents();
bindCopyGuard();
bindTimeSettingEvents();
bindPlayersDrawer();

setSessionState("lobby");
applySessionSettings(state.sessionSettings);
log(tr("hostReady", "Host ready"));

bindAudioUnlockEvents();
mountSoundDock();
mountTypedDrawer();
mountBombDrawer();
mountPowerControls();
mountCreatures();
renderTimeSettings();
ensureInitialStateSync();
startStatePolling();
startLobbyResync();

// Gizli tabdan qayıdanda vəziyyəti serverlə tutuşdur (WS qopubsa da).
document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.sessionState !== "finished") syncState();
});

window.addEventListener("beforeunload", () => {
    stopStatePolling();
    stopLobbyResync();
    clearPendingStateSync();
    closeHostSockets();
    stopAllLoops();
});
