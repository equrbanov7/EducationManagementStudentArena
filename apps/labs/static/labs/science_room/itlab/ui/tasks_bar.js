// İT laboratoriyası — ssenari zolağı (başlıq, istiqamət, səviyyə, «Tapşırıqlar n/m», ipucu, «Həllə bax», simulyasiya rejimi,
// panel açarları) və ilk açılışda göstərilən giriş pəncərəsi (hekayə / dəstək bileti + «Başla»).
import {h, clear} from "./dom.js";
import {glyph} from "./icons.js";
import {TRACKS, LEVELS} from "./scenario_runner.js";
import {ticketCard} from "./tasks_ticket.js";

const TRACK_ICON = {datacenter: "grid", network: "layout", server: "terminal", voice: "phone", security: "warn", troubleshoot: "search"};
const MODE_AZ = {build: "Quraşdırma", ticket: "Nasazlıq bileti", sandbox: "Sərbəst rejim"};

function levelDots(level) {
    return h("span", {class: "itl-level", title: `Səviyyə: ${LEVELS[level] || ""}`, role: "img", "aria-label": `Səviyyə: ${LEVELS[level] || level}`},
        [1, 2, 3, 4].map(n => h("i", {class: n <= level ? "is-on" : ""})));
}

export function buildBar(ui, el, {onHint, onSolution, onTasks}) {
    const sc = ui.scenario;
    const pill = h("button", {type: "button", class: "itl-pill is-button", title: "Tapşırıqlar panelini aç", onClick: onTasks});
    const simBtn = h("button", {type: "button", class: "itl-btn is-ghost", "aria-pressed": "false", title: "Simulyasiya rejimi: paketləri addım-addım izləyin (aşağı panel → Paket izi)",
        onClick: () => ui.setSim(!ui.sim)}, glyph("pulse", {size: 15}), h("span", {class: "itl-bar-label"}, "Simulyasiya rejimi"));
    const solBtn = h("button", {type: "button", class: "itl-btn is-ghost", onClick: onSolution}, glyph("eye", {size: 15}), h("span", {class: "itl-bar-label"}, "Həllə bax"));
    const undoBtn = h("button", {type: "button", class: "itl-iconbtn", title: "Geri al (Ctrl+Z)", "aria-label": "Son əməliyyatı geri al", onClick: () => ui.undo()}, glyph("undo"));
    const redoBtn = h("button", {type: "button", class: "itl-iconbtn is-flip", title: "Təkrar et (Ctrl+Shift+Z)", "aria-label": "Geri alınanı təkrar et", onClick: () => ui.redo()}, glyph("undo"));
    const panelBtn = (name, ico, label) => h("button", {type: "button", class: "itl-iconbtn", dataset: {panel: name}, "aria-pressed": "true", title: label, "aria-label": label, onClick: () => ui.togglePanel(name)}, glyph(ico));
    const panels = [panelBtn("shelf", "panel", "Rəfi göstər / gizlət"), panelBtn("dock", "dock", "Aşağı paneli göstər / gizlət"), panelBtn("side", "list", "Tapşırıq panelini göstər / gizlət")];
    el.append(
        h("div", {class: "itl-bar-id"},
            h("span", {class: `itl-bar-badge is-${sc.track}`, title: TRACKS[sc.track] || ""}, glyph(TRACK_ICON[sc.track] || "grid", {size: 18})),
            h("div", {class: "itl-bar-text"},
                h("strong", {}, sc.title),
                h("small", {}, h("span", {}, TRACKS[sc.track] || ""), levelDots(sc.level), h("span", {}, LEVELS[sc.level] || ""), sc.minutes ? h("span", {}, `≈ ${sc.minutes} dəq`) : null, h("span", {class: "itl-tag"}, MODE_AZ[sc.mode] || sc.mode)))),
        h("div", {class: "itl-bar-actions"},
            h("button", {type: "button", class: "itl-btn is-ghost", onClick: () => showBrief(ui)}, glyph("info", {size: 15}), h("span", {class: "itl-bar-label"}, sc.mode === "ticket" ? "Bilet" : "Tapşırıq")),
            pill,
            h("button", {type: "button", class: "itl-btn is-ghost", onClick: onHint, title: "Növbəti ipucunu aç"}, glyph("hint", {size: 15}), h("span", {class: "itl-bar-label"}, "İpucu")),
            solBtn, simBtn,
            h("span", {class: "itl-bar-sep", "aria-hidden": "true"}), undoBtn, redoBtn,
            h("span", {class: "itl-bar-sep", "aria-hidden": "true"}), panels));

    function refresh() {
        const done = ui.runner.doneNow(), total = ui.runner.tasks.length, all = ui.runner.allNow();
        clear(pill);
        pill.append(glyph(all ? "check" : "list", {size: 14}), h("span", {class: "itl-pill-word"}, "Tapşırıqlar"), `${done}/${total}`);
        pill.classList.toggle("is-ok", all);
        simBtn.setAttribute("aria-pressed", String(!!ui.sim));
        simBtn.classList.toggle("is-on", !!ui.sim);
        solBtn.classList.toggle("is-seen", !!ui.state.solutionSeen);
        undoBtn.disabled = !ui.history?.canUndo();
        redoBtn.disabled = !ui.history?.canRedo();
        for (const b of panels) b.setAttribute("aria-pressed", String(ui.panelOpen(b.dataset.panel)));
    }
    refresh();
    return {refresh, dispose() { clear(el); }};
}

/** Giriş pəncərəsi: hekayə (və ya bilet), məqsəd, tapşırıqların qısa siyahısı. İlk açılışda «Başla». */
export function showBrief(ui, {first = false} = {}) {
    const sc = ui.scenario;
    const body = [
        h("div", {class: "itl-brief-meta"},
            h("span", {class: `itl-bar-badge is-${sc.track}`}, glyph(TRACK_ICON[sc.track] || "grid", {size: 18})),
            h("span", {}, TRACKS[sc.track] || ""), levelDots(sc.level), h("span", {}, LEVELS[sc.level] || ""),
            sc.minutes ? h("span", {}, `≈ ${sc.minutes} dəqiqə`) : null, h("span", {class: "itl-tag"}, MODE_AZ[sc.mode] || "")),
        sc.mode === "ticket" ? ticketCard(ui) : null,
        h("div", {class: "itl-brief-story"}, (sc.brief || []).map(p => h("p", {}, p))),
        sc.goal && h("div", {class: "itl-brief-goal"}, glyph("flag", {size: 16}), h("div", {}, h("strong", {}, "Məqsəd"), h("p", {}, sc.goal))),
        h("div", {class: "itl-brief-tasks"}, h("strong", {}, sc.mode === "ticket" ? "Nə etməlisiniz" : "Tapşırıqlar"),
            h("ol", {}, (sc.tasks || []).map(t => h("li", {class: ui.runner.state(t.id).ok ? "is-ok" : ""}, t.text)))),
        h("p", {class: "itl-brief-tip"}, glyph("hint", {size: 14}), "İlişsəniz: hər tapşırığın üç pilləli ipucu və «Niyə alınmır?» diaqnostikası var. Hazır həll yalnız siz istəyəndə açılır."),
    ];
    return ui.modal({title: sc.title, wide: true, cls: "is-brief", body, actions: [{label: first ? "Başla" : "Bağla", value: true, kind: "primary", autofocus: true}],
        onClose() {
            if (ui.state.briefSeen) return;
            ui.state.briefSeen = true;
            ui.flag("brief");
            ui.touch();
        }});
}
