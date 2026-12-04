// İT laboratoriyası — `mode:"ticket"` üçün dəstək bileti kartı (nömrə, müraciət edən, prioritet, SLA sayğacı — kosmetik)
// və bileti bağlama forması («Səbəb nə idi?» — ssenarinin `rootCauses` siyahısından).
import {h} from "./dom.js";
import {glyph} from "./icons.js";

const PRIORITY = {1: {text: "Aşağı", cls: "low"}, 2: {text: "Orta", cls: "mid"}, 3: {text: "Yüksək", cls: "high"}, 4: {text: "Kritik", cls: "crit"}};

/** Sabit (təsadüfsüz) bilet nömrəsi: ssenari id-sindən. */
export function ticketNumber(id) {
    let x = 7;
    for (const ch of String(id)) x = (x * 31 + ch.charCodeAt(0)) % 9000;
    return `INC-${String(1000 + x)}`;
}

function mmss(sec) {
    const s = Math.max(0, Math.round(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function ticketCard(ui, {onTimer} = {}) {
    const sc = ui.scenario, t = sc.ticket || {};
    const pr = PRIORITY[t.priority || sc.level] || PRIORITY[2];
    const closed = !!ui.state.ticket.closed;
    const slaSec = (t.slaMinutes || sc.minutes || 20) * 60;
    const clock = h("strong", {class: "itl-mono"});
    const tick = () => {
        const left = slaSec - ui.lab.world.clock;
        clock.textContent = closed ? "dayandırılıb" : left > 0 ? mmss(left) : `+${mmss(-left)}`;
        clock.classList.toggle("is-late", !closed && left <= 0);
    };
    tick();
    if (!closed && onTimer) onTimer(setInterval(tick, 1000));
    return h("section", {class: ["itl-ticket", closed && "is-closed"], "aria-label": "Dəstək bileti"},
        h("header", {}, h("span", {class: "itl-mono itl-ticket-id"}, t.id || ticketNumber(sc.id)),
            h("span", {class: `itl-tag is-${pr.cls}`}, pr.text), h("span", {class: ["itl-tag", closed ? "is-ok" : "is-open"]}, closed ? "Həll olundu" : "Açıq")),
        h("h5", {}, t.subject || sc.title),
        h("dl", {},
            h("dt", {}, glyph("user", {size: 13}), "Müraciət edən"), h("dd", {}, t.from || "İstifadəçi dəstəyi"),
            h("dt", {}, glyph("clock", {size: 13}), "SLA"), h("dd", {}, clock)));
}

/** Bütün tapşırıqlar ✓ olandan sonra: kök səbəbi seçib bileti bağlamaq. */
export function closingForm(ui, rerender) {
    const sc = ui.scenario, state = ui.state.ticket;
    const causes = Array.isArray(sc.rootCauses) ? sc.rootCauses : [];
    if (state.closed) {
        const cause = causes.find(c => c.id === state.cause);
        return h("div", {class: "itl-done"}, glyph("check", {size: 18}), h("div", {}, h("strong", {}, "Bilet bağlandı"),
            h("span", {}, cause ? `Kök səbəb: ${cause.text}` : "Nasazlıq aradan qaldırıldı.")));
    }
    const close = cause => {
        state.closed = true; state.cause = cause;
        ui.flag("ticket-closed");
        ui.lab.log("Dəstək bileti bağlandı.", {level: "info"});
        ui.touch();
        ui.toast("Bilet bağlandı — əla iş!", "ok");
        rerender();
    };
    if (!causes.length) {
        return h("div", {class: "itl-close"}, h("strong", {}, "Nasazlıq aradan qalxıb"), h("p", {}, "İstifadəçiyə xəbər verin və bileti bağlayın."),
            h("button", {type: "button", class: "itl-btn is-primary", onClick: () => close(null)}, glyph("check", {size: 15}), "Bileti bağla"));
    }
    const feedback = h("p", {class: "itl-close-feedback", role: "status"});
    let picked = state.cause;
    const group = h("div", {class: "itl-radios", role: "radiogroup", "aria-label": "Səbəb nə idi?"});
    const paint = () => {
        group.replaceChildren(...causes.map(c => h("button", {type: "button", role: "radio", class: ["itl-radio", picked === c.id && "is-on"], "aria-checked": String(picked === c.id),
            onClick: () => { picked = c.id; feedback.textContent = ""; paint(); }}, h("span", {class: "itl-radio-dot"}), h("span", {}, c.text))));
    };
    paint();
    return h("div", {class: "itl-close"}, h("strong", {}, "Səbəb nə idi?"), h("p", {}, "Bileti bağlamazdan əvvəl nasazlığın kök səbəbini qeyd edin."), group, feedback,
        h("button", {type: "button", class: "itl-btn is-primary", onClick: () => {
            const cause = causes.find(c => c.id === picked);
            if (!cause) { feedback.textContent = "Əvvəl səbəbi seçin."; return; }
            if (causes.some(c => c.correct) && !cause.correct) {
                state.wrong = (state.wrong || 0) + 1;
                feedback.textContent = cause.why || "Bu, əlamət idi, kök səbəb deyil. Nəyi düzəltdiyinizi yada salın.";
                ui.touch();
                return;
            }
            close(cause.id);
        }}, glyph("check", {size: 15}), "Bileti bağla"));
}
