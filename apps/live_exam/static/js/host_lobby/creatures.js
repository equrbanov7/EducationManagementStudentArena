/* creatures.js — səhnə personajları: DİNOZAVR və ƏJDAHA (sahib 2026-12-14: «dinozavr, əjdaha əlavə et, onlara da
 * animasiya ver, alov falan, maraqlı tipli bir şeylər etdir onlarla»).
 *
 *  • Lobbi: təxminən hər 24 s-dən bir növbə ilə — dinozavr döşəmə boyu yeriyir, ortada ayaq döyüb nərə çəkir
 *    (yüngül titrəyiş + toz); əjdaha səhnənin üstündən uçub keçir, yolun ortasında alov püskürür.
 *  • Reveal (düz cavab göstəriləndə): tək nömrəli sualda əjdaha uçub keçir və alov şırnağı buraxır, cüt nömrəlidə
 *    dinozavr aşağı sol küncdən boylanır, ayaq döyür, nərə çəkir və geri enir. Bomba partlayıbsa personaj çıxmır
 *    (partlayış öz şousudur). CAVAB PƏNCƏRƏSİNDƏ heç vaxt görünmürlər — plitələri örtməsinlər.
 *  • Final: podium rəqsi başlayanda dinozavr sol aşağıda rəqs edir (arabir nərə), əjdaha sağda süzür və
 *    vaxtaşırı göyə alov püskürür.
 *  • Ayar: `creature_show` (defolt açıq) — sol paneldəki «Oyun effektləri» və «Tənzimləmələr» çekməcəsi.
 *    «Rəsmi» üslubda, `prefers-reduced-motion`-da keçici səhnələr yoxdur (finalda personajlar statik dayanır).
 *  Yalnız təqdimat qatı: bal / protokol dəyişmir. Hərəkət CSS transform/opacity-dir (proyektor noutbukları üçün
 *  yüngül), elementlər səhnə bitəndə silinir. */
import { state } from './state.js?v=lx20261214c';
import { playFireBreath, playRoar, playWhoosh } from './audio.js?v=lx20261214c';
import { isFormal } from './style_mode.js?v=lx20261214c';
import { reducedMotion } from './utils.js?v=lx20261214c';
import { DINO_SVG, DRAGON_SVG, dustMarkup, flameMarkup, roarMarkup } from './creature_art.js?v=lx20261214c';

const LOBBY_FIRST_MS = 7000;
const LOBBY_EVERY_MS = 24000;
const REVEAL_DELAY_MS = 650;
// Final səhnəsi podium rəqsinə çatıb (stage.js `data-phase`) — personajlar bu andan görünür.
const FINALE_READY = '#finalPodium [data-stage][data-phase="party"], #finalPodium [data-stage][data-phase="static"]';
// Keçici səhnələrin müddəti (CSS animasiya müddətləri ilə eynidir — _creatures.css).
const SCENE_MS = { flyby: 4600, peek: 3800, walk: 11000 };
// Səhnə daxilində hadisə anları (ms): alov / nərə / ayaq döymə.
const CUE_MS = {
    flyby: { fire: 1750 },
    peek: { stomp: 1150, roar: 1350 },
    walk: { stomp: 4700, roar: 4900 },
};

let layer = null;
let lobbyTimer = 0;
let lobbyTurn = 0;
let lastRevealKey = "";
const sceneTimers = new Set();

/** Ayar + üslub + hərəkət seçimi: personajlar ümumiyyətlə göstərilsinmi. */
export const creaturesEnabled = () => state.sessionSettings?.creature_show !== false && !isFormal();
// Keçici (gəlib-gedən) səhnələr: əlavə olaraq azaldılmış hərəkət və gizli tab istisna.
const transientAllowed = () => creaturesEnabled() && !reducedMotion() && !document.hidden;

function ensureLayer() {
    if (layer && layer.isConnected) return layer;
    layer = document.createElement("div");
    layer.className = "hx-creatures";
    layer.dataset.creatures = "";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
    return layer;
}

function later(ms, fn) {
    const id = window.setTimeout(() => {
        sceneTimers.delete(id);
        fn();
    }, ms);
    sceneTimers.add(id);
    return id;
}

/** Personaj qabığı: .cr-actor (yol) → .cr-actor__flip (istiqamət) → .cr-actor__body (rəsm + effektlər). */
export function actorMarkup(kind, { scene = "", flip = false } = {}) {
    const art = kind === "dragon" ? DRAGON_SVG : DINO_SVG;
    const extras = kind === "dragon" ? flameMarkup() : `${roarMarkup()}${dustMarkup()}`;
    const classes = ["cr-actor", `cr-actor--${kind}`];
    if (scene) classes.push(`cr-scene--${scene}`);
    if (scene && flip) classes.push("is-reverse");
    return (
        `<div class="${classes.join(" ")}" data-creature="${kind}"${scene ? ` data-scene="${scene}"` : ""}>` +
        `<div class="cr-actor__flip${flip ? " is-flipped" : ""}"><div class="cr-actor__body">${art}${extras}</div></div>` +
        `</div>`
    );
}

function mount(kind, scene, flip) {
    const root = ensureLayer();
    const wrap = document.createElement("div");
    wrap.innerHTML = actorMarkup(kind, { scene, flip });
    const el = wrap.firstElementChild;
    root.appendChild(el);
    return el;
}

/** Ayaq döymə: personaj silkələnir, səhnə yüngülcə titrəyir (bomba titrəyişindən zəif). */
function stomp(el) {
    if (!el.isConnected) return;
    el.classList.remove("is-stomp");
    void el.offsetWidth;
    el.classList.add("is-stomp");
    document.body.classList.add("lx-stomp");
    window.setTimeout(() => document.body.classList.remove("lx-stomp"), 520);
}

function roar(el, key) {
    if (!el.isConnected) return;
    el.classList.add("is-roaring");
    playRoar(key);
    later(1100, () => el.classList.remove("is-roaring"));
}

function breathe(el, key) {
    if (!el.isConnected) return;
    el.classList.add("is-firing");
    playFireBreath(key);
    later(1300, () => el.classList.remove("is-firing"));
}

/** Keçici səhnə: biri gedərkən ikincisi başlamır (ekran qarışmasın). */
function playScene(kind, scene, key) {
    if (!transientAllowed()) return null;
    const root = ensureLayer();
    if (root.querySelector("[data-scene]")) return null;
    const flip = scene === "walk" && lobbyTurn % 4 === 2; // arabir sağdan sola yeriyir
    const el = mount(kind, scene, flip);
    const cues = CUE_MS[scene] || {};
    if (scene === "flyby") playWhoosh(`${key}:whoosh`);
    if (cues.fire) later(cues.fire, () => breathe(el, `${key}:fire`));
    if (cues.stomp) later(cues.stomp, () => stomp(el));
    if (cues.roar) later(cues.roar, () => roar(el, `${key}:roar`));
    later(SCENE_MS[scene] || 4000, () => el.remove());
    return el;
}

/* ── Lobbi ambiyansı ──────────────────────────────────────────────── */

function lobbyTick() {
    lobbyTimer = 0;
    if (state.sessionState !== "lobby" || !creaturesEnabled()) return;
    lobbyTurn += 1;
    const dragon = lobbyTurn % 2 === 0;
    playScene(dragon ? "dragon" : "dino", dragon ? "flyby" : "walk", `lobby:${lobbyTurn}`);
    lobbyTimer = window.setTimeout(lobbyTick, LOBBY_EVERY_MS);
}

function stopLobby() {
    window.clearTimeout(lobbyTimer);
    lobbyTimer = 0;
}

/* ── Reveal ───────────────────────────────────────────────────────── */

/** Düz cavab göstərildi: tək sualda əjdaha alovu, cüt sualda dinozavr nərəsi. Açarla idempotent. */
export function creaturesOnReveal(payload, question) {
    const key = `${payload?.question_id || 0}:${payload?.revealed_at || ""}`;
    if (key === lastRevealKey) return "";
    lastRevealKey = key;
    if (!transientAllowed() || Number(payload?.bomb_count || 0) > 0) return "";
    const index = Number(question?.index || payload?.question_index || 0);
    const kind = index % 2 === 1 ? "dragon" : "dino";
    later(REVEAL_DELAY_MS, () => {
        if (state.sessionState === "reveal") playScene(kind, kind === "dragon" ? "flyby" : "peek", `reveal:${key}`);
    });
    return kind;
}

/* ── Final ────────────────────────────────────────────────────────── */

/** Final səhnəsi (podium rəqsi başlayanda): iki personaj küncdə qalır və öz «şou»sunu edir. */
export function startFinaleCreatures() {
    const root = ensureLayer();
    root.querySelectorAll("[data-finale]").forEach((node) => node.remove());
    if (!creaturesEnabled()) return false;
    root.classList.add("is-finale");
    const dino = mount("dino", "", false);
    const dragon = mount("dragon", "", true);
    [dino, dragon].forEach((el) => {
        el.dataset.finale = "";
        el.classList.add("cr-finale");
    });
    dino.classList.add("cr-finale--dino");
    dragon.classList.add("cr-finale--dragon");
    return true;
}

export function stopFinaleCreatures() {
    if (!layer) return;
    layer.classList.remove("is-finale");
    layer.querySelectorAll("[data-finale]").forEach((node) => node.remove());
}

function clearTransient() {
    sceneTimers.forEach((id) => window.clearTimeout(id));
    sceneTimers.clear();
    layer?.querySelectorAll("[data-scene]").forEach((node) => node.remove());
    document.body.classList.remove("lx-stomp");
}

/** Vəziyyət / ayar dəyişəndə çağırılır (presentation.js, settings.js) — idempotent. */
export function syncCreatures() {
    const enabled = creaturesEnabled();
    if (!enabled) {
        stopLobby();
        clearTransient();
        stopFinaleCreatures();
        return;
    }
    if (state.sessionState === "lobby") {
        if (!lobbyTimer) lobbyTimer = window.setTimeout(lobbyTick, LOBBY_FIRST_MS);
    } else {
        stopLobby();
    }
    // Sual (cavab pəncərəsi) başlayanda keçici personaj dərhal çəkilsin — plitələri örtməsin.
    if (state.sessionState === "question" || state.sessionState === "finished") clearTransient();
    if (state.sessionState !== "finished") {
        stopFinaleCreatures();
    } else if (!layer?.querySelector("[data-finale]") && document.querySelector(FINALE_READY)) {
        // Keçid finalda yenidən açıldı — podium rəqsi artıq gedir, personajlar dərhal qayıtsın.
        startFinaleCreatures();
    }
}

/** Test / əl ilə nümayiş: `window.EMSLiveCreatures.play("dragon", "flyby")`. */
export function mountCreatures() {
    ensureLayer();
    window.EMSLiveCreatures = Object.freeze({
        play: (kind, scene) => playScene(kind === "dragon" ? "dragon" : "dino", scene || (kind === "dragon" ? "flyby" : "peek"), `manual:${Date.now()}`),
        finale: startFinaleCreatures,
    });
    syncCreatures();
}
