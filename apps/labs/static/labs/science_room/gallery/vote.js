// «Ayın tələbə işi»: tələbə divardakı tələbə işinə ayda bir səs verir. Qayda və say serverdədir (apps/labs/exhibition/vote.py);
// cari ayın səsləri heç kimə göstərilmir, qalib keçən ayın səslərindən gəlir.
import {el} from "../shared/dom.js";

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
/** "2026-11" → «noyabr 2026». */
export function monthLabel(key) {
    const [, year, month] = /^(\d{4})-(\d{2})$/.exec(key || "") || [];
    return MONTHS[month - 1] ? `${MONTHS[month - 1]} ${year}` : "";
}

/**
 * createVote(host) → {button(work): kart üçün node, winner(): qalib və ya null, ready: Promise, hallChanged(), destroy()}
 * winner() → {month: "2026-11", label: "noyabr 2026", votes, works: [{id, title, author, technique, year, ratio, version, hall, hall_title}]}
 */
export function createVote(host) {
    const url = host.ctx.urls?.votes || "/labs/exhibitions/vote/";
    let canVote = false, mine = null, best = null, votable = new Set(), hallId = "", turn = 0, dead = false, busy = false, card = null;

    const ready = host.api(url).then(data => {
        if (dead) return;
        mine = data.mine; canVote = data.can_vote && !host.readOnly;
        best = data.winner?.works?.length ? {...data.winner, label: monthLabel(data.winner.month)} : null;
        return hallChanged();
    }).catch(() => { /* sərgi səsvermə olmadan da işləyir */ });

    /** Zal dəyişəndə səs verilə bilən işlərin siyahısı təzələnir. */
    async function hallChanged() {
        const hall = host.hall(), mark = ++turn;
        votable = new Set(); hallId = hall?.id || ""; draw();
        if (!canVote || !hall || hall.builtin || hall.solemn) return;
        try {
            const data = await host.api(`${url}${hall.id}/`);
            if (dead || mark !== turn) return;
            votable = new Set(data.works); draw();
        } catch { /* düymə sadəcə görünmür */ }
    }
    function draw() {
        if (!card) return;
        const {work, node, press, note} = card, here = mine?.work === work.id;
        node.hidden = !canVote || hallId !== host.hall()?.id || !votable.has(work.id);
        node.classList.toggle("is-mine", here);
        press.disabled = busy || here;
        press.textContent = here ? "✓ Səsiniz bu işdədir" : mine?.work ? "Səsimi bu işə keçir" : "Ayın işi üçün səs ver";
        note.textContent = here ? "Ayın sonuna qədər səsinizi başqa işə keçirə bilərsiniz."
            : mine?.work ? `Bu ay «${mine.title}» işinə səs vermisiniz.`
                : mine ? "Səs verdiyiniz iş hazırda divarda deyil. Başqasını seçə bilərsiniz."
                    : "Ayda bir səs. Kimə səs verdiyinizi heç kim görmür, nəticə ay bitəndən sonra açıqlanır.";
    }
    async function send(work) {
        if (busy) return;
        busy = true; draw();
        try {
            const data = await host.api(url, {method: "POST", data: {work: work.id}});
            if (dead) return;
            mine = data.mine; host.ctx.toast("Səsiniz qəbul olundu", {kind: "ok"}); host.ctx.announce?.("Səsiniz qəbul olundu");
        } catch (err) { if (!dead) host.ctx.toast(err.message || "Səs göndərilmədi. Yenidən cəhd edin.", {kind: "warn"}); }
        finally {
            busy = false;
            if (!dead) { const held = card?.node.contains(document.activeElement) || document.activeElement === document.body; draw(); if (held && card?.press.disabled) card.node.focus(); }
        }
    }
    return {
        ready, hallChanged,
        /** Əsər kartının səs bölməsi: siyahı sonra gəlsə də özü görünür. */
        button(work) {
            const press = el("button.gx-btn", {onclick: () => send(work)}), note = el("small");
            card = {work, press, note, node: el("div.gx-vote", {hidden: true, tabIndex: -1, role: "group", "aria-label": "Ayın tələbə işi"}, press, note)};
            draw();
            return card.node;
        },
        winner: () => best,
        destroy() { dead = true; card = null; },
    };
}
