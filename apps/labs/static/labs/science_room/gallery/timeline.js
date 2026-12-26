// «Zaman xətti»: hazır zalların əsər və hadisələri əsrlər üzrə, Azərbaycan və dünya sıraları ilə. Məlumat timeline_data.js-dəndir.
import {el} from "../shared/dom.js";
import {drawn, loadPhotos} from "./photos.js";
import {REGIONS, byCentury, collect} from "./timeline_data.js";

const FEW = 6;                      // əsrin bir sırasında yığılmış halda görünən əsər sayı
const NARROW = "(max-width: 760px)";    // timeline.css ilə eyni hədd: şaquli görünüş

/** Uzun izahın ilk cümlələri. */
export function brief(text, limit = 260) {
    const all = String(text || "").trim();
    if (all.length <= limit) return all;
    const cut = all.slice(0, limit), stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return stop > 80 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function createTimeline(host) {
    const button = el("button.gx-btn", {onclick: open, title: "Bütün zalların əsərləri əsrlər üzrə bir xətdə"}, "Zaman xətti");
    let box = null;

    function close() { box?.close(); }
    function open() {
        if (box) return;
        host.stopTour?.();
        const {items, undated} = collect(host.builtin), groups = byCentury(items), chips = new Map(), smooth = host.calm ? "auto" : "smooth";
        const regions = Object.keys(REGIONS).filter(r => r !== "other" || items.some(i => i.region === "other"));
        const vertical = () => window.matchMedia?.(NARROW).matches;
        let picked = null, active = null, turn = 0;

        // ── xətt ──────────────────────────────────────────────────────────
        const chipOf = item => {
            const node = el("button.gx-tl-chip", {tabIndex: -1, onclick: () => pick(item), "aria-label": `${item.work.title}, ${item.work.year || "ili göstərilməyib"}`, title: item.work.title}, el("strong", {}, item.work.title), el("small", {}, item.work.year || item.work.author || ""));
            chips.set(item, node);
            return node;
        };
        const rowOf = (group, region) => {
            const list = group.rows[region], nodes = list.map(chipOf), row = el(`div.gx-tl-row.is-${region}`, {role: "group", "aria-label": `${REGIONS[region]}, ${group.name}`}, nodes);
            if (list.length <= FEW + 1) return row;
            const extra = nodes.slice(FEW), more = el("button.gx-tl-chip.gx-tl-more", {tabIndex: -1, "aria-expanded": "false", onclick: () => unfold(more.getAttribute("aria-expanded") === "false")});
            const unfold = on => { extra.forEach(n => { n.hidden = !on; }); more.setAttribute("aria-expanded", String(on)); more.textContent = on ? "Yığ" : `+${extra.length} əsər`; };
            extra.forEach(n => { n.unfold = () => unfold(true); });
            unfold(false); row.append(more);
            return row;
        };
        const parts = groups.map(group => el("section.gx-tl-century", {"aria-label": group.name}, regions.flatMap((r, i) => [i === 1 ? el("h4", {}, group.name, group.skipped > 0 ? el("small", {}, `arada ${group.skipped} əsr boşdur`) : null) : null, rowOf(group, r)])));
        const names = el("div.gx-tl-names", {"aria-hidden": "true"}, regions.flatMap((r, i) => [i === 1 ? el("i") : null, el("span", {}, REGIONS[r])]));
        const line = el(`div.gx-tl-line${regions.length > 2 ? ".has-other" : ""}`, {}, names, parts);
        const jumps = groups.map((group, i) => el("button.gx-tl-jump", {onclick: () => goTo(i), "aria-label": `${group.name}, ${group.total} əsər`}, group.name.replace(" əsr", ""), el("small", {"aria-hidden": "true"}, String(group.total))));
        const nav = el("nav.gx-tl-nav", {"aria-label": "Əsrlər"}, jumps);
        const card = el("aside.gx-tl-card", {hidden: true, "aria-label": "Seçilmiş əsər"});
        const rest = undated.length ? el("details.gx-tl-undated", {}, el("summary", {}, `İli dəqiq göstərilməyən əsərlər (${undated.length})`), el("div", {}, undated.map(item => { const chip = chipOf(item); chip.tabIndex = 0; return chip; }))) : null;
        const head = el("header.gx-tl-head", {}, el("div", {}, el("h3", {}, "Zaman xətti"), el("p.gx-note", {}, `${items.length} əsər və hadisə. Tarixi şəxslər doğulduğu və ya yaşadığı vaxta görə düzülüb.`)), el("button.gx-x", {"aria-label": "Zaman xəttini bağla", onclick: close}, "×"));
        box = el("dialog.gx-tl", {"aria-label": "Zaman xətti"}, head, nav, el("div.gx-tl-body", {}, line, card), rest);

        // ── sürüşdürmə ────────────────────────────────────────────────────
        function goTo(i) {
            if (vertical()) parts[i].scrollIntoView({block: "start", behavior: smooth});
            else line.scrollTo({left: parts[i].offsetLeft - names.offsetWidth, behavior: smooth});
            const first = parts[i].querySelector(".gx-tl-chip");
            if (first) { first.focus({preventScroll: true}); rove(first); }
        }
        let frame = 0;
        const mark = () => {
            frame = 0;
            const flat = !vertical(), from = flat ? line.scrollLeft + names.offsetWidth : line.scrollTop, end = flat ? line.scrollLeft + line.clientWidth >= line.scrollWidth - 2 : line.scrollTop + line.clientHeight >= line.scrollHeight - 2;
            let at = 0;
            parts.forEach((p, i) => { if ((flat ? p.offsetLeft : p.offsetTop) <= from + 40) at = i; });
            if (end && from > (flat ? names.offsetWidth : 0)) at = parts.length - 1;
            jumps.forEach((j, i) => { if (i === at) { if (!j.hasAttribute("aria-current")) { j.setAttribute("aria-current", "true"); nav.scrollLeft = j.offsetLeft - nav.clientWidth / 2; } } else j.removeAttribute("aria-current"); });
        };
        line.addEventListener("scroll", () => { frame ||= requestAnimationFrame(mark); }, {passive: true});
        line.addEventListener("wheel", e => {
            if (vertical() || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
            e.preventDefault(); line.scrollLeft += e.deltaY * (e.deltaMode ? 24 : 1);
        }, {passive: false});
        let drag = null, moved = false;
        line.addEventListener("pointerdown", e => { moved = false; if (e.pointerType === "mouse" && e.button === 0 && !vertical()) drag = {x: e.clientX, left: line.scrollLeft}; });
        line.addEventListener("pointermove", e => {
            if (!drag) return;
            if (!moved && Math.abs(e.clientX - drag.x) > 6) { moved = true; line.setPointerCapture(e.pointerId); line.classList.add("is-dragging"); }
            if (moved) line.scrollLeft = drag.left - (e.clientX - drag.x);
        });
        const drop = () => { drag = null; line.classList.remove("is-dragging"); };
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(name => line.addEventListener(name, drop));
        line.addEventListener("click", e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);

        // ── klaviatura: sıra boyunca, sıradan sıraya, əvvələ / sona ─────────
        const rows = () => regions.map(r => [...line.querySelectorAll(`.gx-tl-row.is-${r} .gx-tl-chip:not([hidden])`)]).filter(r => r.length);
        function rove(node) { if (active) active.tabIndex = -1; active = node; node.tabIndex = 0; }
        function visit(node) { rove(node); node.focus({preventScroll: true}); node.scrollIntoView({block: "nearest", inline: "center", behavior: smooth}); }
        const place = node => parts.indexOf(node.closest(".gx-tl-century"));
        line.addEventListener("keydown", e => {
            const all = rows(), r = all.findIndex(row => row.includes(e.target));
            if (r < 0) return;
            const row = all[r], i = row.indexOf(e.target), along = vertical() ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"], across = vertical() ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
            let to = null;
            if (along.includes(e.key)) to = row[i + (e.key === along[1] ? 1 : -1)];
            else if (across.includes(e.key)) { const other = all[r + (e.key === across[1] ? 1 : -1)], at = place(e.target); to = other?.reduce((best, n) => (Math.abs(place(n) - at) < Math.abs(place(best) - at) ? n : best)); }
            else if (e.key === "Home") to = row[0];
            else if (e.key === "End") to = row.at(-1);
            else return;
            e.preventDefault();
            if (to) visit(to);
        });
        line.addEventListener("focusin", e => { if (e.target.matches(".gx-tl-chip")) rove(e.target); });

        // ── qısa kart ─────────────────────────────────────────────────────
        async function pick(item) {
            const mine = ++turn, {work, hall} = item, picture = el("div.gx-tl-picture");
            chips.get(picked)?.removeAttribute("aria-current"); picked = item; chips.get(item).setAttribute("aria-current", "true");
            const heading = el("h4", {tabIndex: -1}, work.title);
            card.replaceChildren(
                el("div.gx-card-top", {}, el("small", {}, hall.title), el("button.gx-x", {"aria-label": "Kartı bağla", onclick: fold}, "×")), picture, heading,
                el("p.gx-who", {}, [work.year, work.role || work.author].filter(Boolean).join(" · ")), el("p.gx-text", {}, brief(work.description)),
                el("button.gx-btn.is-primary", {onclick: () => { close(); host.openHall(hall.id, {focus: work.id}); }}, "Zalda bax"));
            card.hidden = false; card.scrollTop = 0; box.classList.add("has-card"); heading.focus({preventScroll: true});
            if (line.contains(chips.get(item))) chips.get(item).scrollIntoView({block: "nearest", inline: "nearest", behavior: smooth});
            if (drawn(work)) await loadPhotos([work]);       // başqa zalın portreti hələ yüklənməyib
            if (mine === turn && box) picture.append(host.picture(work, false));
        }
        function fold() {
            turn += 1; card.hidden = true; box.classList.remove("has-card");
            const chip = chips.get(picked); chip?.removeAttribute("aria-current"); picked = null; chip?.focus({preventScroll: true});
        }

        box.addEventListener("keydown", e => e.stopPropagation());          // 3D zalın düymələri işləməsin
        box.addEventListener("cancel", e => { if (e.target === box && !card.hidden) { e.preventDefault(); fold(); } });
        box.addEventListener("close", () => { turn += 1; if (frame) cancelAnimationFrame(frame); box.remove(); box = null; });
        host.root.append(box); box.showModal();

        const opened = host.works?.()[host.at?.() ?? -1], start = items.find(i => i.work.id === opened?.id), first = (start && chips.get(start)) || line.querySelector(".gx-tl-chip");
        if (first) { first.unfold?.(); rove(first); first.focus({preventScroll: true}); if (start) first.scrollIntoView({block: "nearest", inline: "center"}); }
        mark();
    }
    return {button, open, destroy() { close(); button.remove(); }};
}
