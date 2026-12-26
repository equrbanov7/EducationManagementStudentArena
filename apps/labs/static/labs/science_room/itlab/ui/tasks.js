// İT laboratoriyası — sağ panel: tapşırıqlar (canlı ✓), ipucular, «Niyə alınmır?» diaqnostikası, «Həllə bax»,
// «Öyrən» (anlayışlar + əmr yaddaşı), şəxsi qeydlər; `mode:"ticket"` üçün dəstək bileti kartı və bağlama forması.
import {h, clear, disposer} from "./dom.js";
import {glyph} from "./icons.js";
import {showSolution, showDiagnosis, copyText, HINT_LABELS} from "./tasks_help.js";
import {ticketCard, closingForm} from "./tasks_ticket.js";
import {scoreCard} from "./tasks_score.js";

const TABS = [{id: "tasks", title: "Tapşırıqlar", icon: "list"}, {id: "learn", title: "Öyrən", icon: "book"}, {id: "notes", title: "Qeydlər", icon: "note"}];

export function createTaskPanel(ui, container) {
    const sc = ui.scenario, d = disposer();
    const body = h("div", {class: "itl-side-body"});
    const count = h("span", {class: "itl-pill"});
    const tabsEl = h("div", {class: "itl-seg", role: "tablist", "aria-label": "Panel bölmələri"});
    let ticketTimer = null, focusTask = null;
    container.append(
        h("header", {class: "itl-pane-head"}, glyph(sc.mode === "ticket" ? "ticket" : "list"), h("h4", {}, sc.mode === "ticket" ? "Dəstək bileti" : "Tapşırıqlar"), count,
            h("button", {type: "button", class: "itl-iconbtn", "aria-label": "Paneli gizlət", title: "Paneli gizlət", onClick: () => ui.togglePanel("side")}, glyph("next"))),
        tabsEl, body);

    function paintTabs() {
        clear(tabsEl);
        for (const t of TABS) {
            const on = ui.state.sideTab === t.id;
            tabsEl.append(h("button", {type: "button", role: "tab", class: ["itl-seg-btn", on && "is-on"], "aria-selected": String(on),
                onClick: () => { ui.state.sideTab = t.id; ui.touch(); render(); }}, glyph(t.icon, {size: 14}), t.title));
        }
    }

    // ── tapşırıqlar ──
    function hintButton(task) {
        const used = ui.state.hintsUsed[task.id] || 0, total = (task.hints || []).length;
        if (!total) return null;
        return h("button", {type: "button", class: "itl-btn is-small is-ghost", disabled: used >= total ? true : null,
            title: used >= total ? "Bütün ipucular açılıb" : `Növbəti ipucu: ${HINT_LABELS[used] || ""}`,
            onClick: () => revealHint(task.id)}, glyph("hint", {size: 14}), used >= total ? "İpucular açılıb" : `İpucu ${used + 1}/${total}`);
    }

    function taskRow(task, index) {
        const st = ui.runner.state(task.id);
        const used = ui.state.hintsUsed[task.id] || 0;
        const hints = (task.hints || []).slice(0, used);
        const li = h("li", {class: ["itl-task", st.ok && "is-ok", !st.ok && st.ever && "is-was"], dataset: {task: task.id}},
            h("span", {class: "itl-task-mark", "aria-hidden": "true"}, st.ok ? glyph("check", {size: 14}) : String(index + 1)),
            h("div", {class: "itl-task-main"},
                h("p", {class: "itl-task-text"}, task.text, h("span", {class: "itl-sr"}, st.ok ? " — yerinə yetirilib" : " — gözləyir")),
                !st.ok && st.ever && h("p", {class: "itl-task-was"}, glyph("undo", {size: 12}), "əvvəl yerinə yetirilib — indi pozulub"),
                hints.length ? h("ol", {class: "itl-hints"}, hints.map((text, i) => h("li", {}, h("small", {}, HINT_LABELS[i] || `İpucu ${i + 1}`), h("span", {}, text)))) : null,
                !st.ok && h("div", {class: "itl-task-actions"}, hintButton(task),
                    h("button", {type: "button", class: "itl-btn is-small is-ghost", title: "Yoxlamanı indi icra et və nəyin çatışmadığını göstər",
                        onClick: () => showDiagnosis(ui, task)}, glyph("help", {size: 14}), "Niyə alınmır?"))));
        return li;
    }

    function revealHint(taskId) {
        const task = ui.runner.tasks.find(t => t.id === taskId);
        if (!task) return;
        const used = ui.state.hintsUsed[taskId] || 0;
        if (used >= (task.hints || []).length) return;
        ui.state.hintsUsed[taskId] = used + 1;
        ui.touch();
        focusTask = taskId;
        ui.state.sideTab = "tasks";
        render();
    }

    function renderTasks() {
        const tasks = ui.runner.tasks, done = ui.runner.doneNow(), all = ui.runner.allNow();
        if (sc.mode === "ticket") body.append(ticketCard(ui, {onTimer: t => { ticketTimer = t; }}));
        body.append(h("div", {class: "itl-progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(tasks.length), "aria-valuenow": String(done), "aria-label": "Tapşırıqların icrası"},
            h("span", {vars: {"--pct": `${tasks.length ? Math.round((done / tasks.length) * 100) : 0}%`}})));
        body.append(h("ol", {class: "itl-tasks"}, tasks.map(taskRow)));
        if (all) {
            body.append(sc.mode === "ticket" ? closingForm(ui, render) : h("div", {class: "itl-done"}, glyph("check", {size: 18}),
                h("div", {}, h("strong", {}, "Bütün tapşırıqlar yerinə yetirildi"), h("span", {}, ui.state.solutionSeen ? "Həllə baxmısınız — bir dəfə də köməksiz cəhd edin." : hintTotal() ? `İstifadə olunan ipucu: ${hintTotal()}.` : "İpucusuz — əla nəticə!"))));
        }
        const score = scoreCard(ui);                                      // bal rejimi (ssenaridə `score` varsa)
        if (score) body.append(score);
        body.append(h("div", {class: "itl-side-foot"},
            h("button", {type: "button", class: "itl-btn is-ghost", onClick: () => showSolution(ui)}, glyph("eye", {size: 15}), ui.state.solutionSeen ? "Həlli yenidən aç" : "Həllə bax"),
            h("button", {type: "button", class: "itl-btn is-ghost", onClick: () => ui.showBrief()}, glyph("info", {size: 15}), sc.mode === "ticket" ? "Bilet mətni" : "Tapşırıq mətni")));
        if (focusTask) {
            const row = body.querySelector(`[data-task="${focusTask}"]`);
            focusTask = null;
            row?.scrollIntoView?.({block: "nearest"});
            row?.classList.add("is-flash");
        }
    }
    const hintTotal = () => Object.values(ui.state.hintsUsed).reduce((a, b) => a + b, 0);

    // ── öyrən ──
    function renderLearn() {
        const learn = Array.isArray(sc.learn) ? sc.learn : [], cheats = Array.isArray(sc.cheats) ? sc.cheats : [];
        if (!learn.length && !cheats.length) { body.append(h("p", {class: "itl-empty"}, "Bu tapşırıq üçün əlavə material yoxdur.")); return; }
        if (learn.length) {
            body.append(h("h5", {class: "itl-side-h"}, "Anlayışlar"));
            body.append(h("dl", {class: "itl-learn"}, learn.map(item => {
                if (typeof item === "string") { const i = item.indexOf(" — "); return i > 0 && i < 40 ? [h("dt", {}, item.slice(0, i)), h("dd", {}, item.slice(i + 3))] : [h("dd", {class: "is-solo"}, item)]; }
                return [h("dt", {}, item.term || item.title || ""), h("dd", {}, item.text || "")];
            })));
        }
        if (cheats.length) {
            body.append(h("h5", {class: "itl-side-h"}, "Əmr yaddaşı"));
            body.append(h("ul", {class: "itl-cheats"}, cheats.map(c => h("li", {},
                h("code", {}, c.cmd), h("button", {type: "button", class: "itl-iconbtn is-small", "aria-label": `Kopyala: ${c.cmd}`, title: "Kopyala", onClick: () => copyText(ui, c.cmd)}, glyph("copy", {size: 13})),
                h("span", {}, c.text)))));
        }
        ui.flag("learn");
    }

    // ── qeydlər ──
    function renderNotes() {
        const area = h("textarea", {class: "itl-input itl-notes", rows: "14", maxlength: "3000", "aria-label": "Şəxsi qeydlər",
            placeholder: "Ünvan planı, VLAN nömrələri, yoxladığınız fərziyyələr… (avtomatik saxlanır)"}, ui.state.notes || "");
        area.addEventListener("input", () => { ui.state.notes = area.value; ui.touch(); });
        body.append(h("p", {class: "itl-side-tip"}, "Qeydlər bu işlə birlikdə saxlanır və yalnız sizə görünür."), area);
    }

    function render() {
        if (ticketTimer) { clearInterval(ticketTimer); ticketTimer = null; }
        paintTabs();
        const scroll = body.scrollTop;
        clear(body);
        body.dataset.tab = ui.state.sideTab;
        count.textContent = `${ui.runner.doneNow()}/${ui.runner.tasks.length}`;
        count.classList.toggle("is-ok", ui.runner.allNow());
        if (ui.state.sideTab === "learn") renderLearn();
        else if (ui.state.sideTab === "notes") renderNotes();
        else renderTasks();
        body.scrollTop = scroll;
    }

    render();
    return {
        /** Tapşırıq vəziyyəti dəyişəndə çağırılır (qeyd yazılarkən mətn sahəsi yenidən qurulmur). */
        refresh() { if (ui.state.sideTab !== "notes") render(); else { count.textContent = `${ui.runner.doneNow()}/${ui.runner.tasks.length}`; count.classList.toggle("is-ok", ui.runner.allNow()); } },
        /** Paneldəki «İpucu» düyməsi: ilk yerinə yetirilməmiş tapşırığın növbəti ipucunu açır. */
        nextHint() {
            const task = ui.runner.tasks.find(t => !ui.runner.state(t.id).ok && (ui.state.hintsUsed[t.id] || 0) < (t.hints || []).length) || ui.runner.tasks.find(t => !ui.runner.state(t.id).ok);
            if (!task) { ui.toast("Bütün tapşırıqlar yerinə yetirilib — ipucuna ehtiyac yoxdur.", "ok"); return; }
            if ((ui.state.hintsUsed[task.id] || 0) >= (task.hints || []).length) { focusTask = task.id; ui.state.sideTab = "tasks"; render(); ui.toast("Bu tapşırığın bütün ipucuları açılıb — «Niyə alınmır?» düyməsini sınayın.", ""); return; }
            revealHint(task.id);
        },
        dispose() { if (ticketTimer) clearInterval(ticketTimer); d.dispose(); clear(container); },
    };
}
