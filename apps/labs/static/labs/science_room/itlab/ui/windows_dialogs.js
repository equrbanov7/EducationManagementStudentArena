// İT laboratoriyası — dialoqlar, kontekst menyusu, popover və seçim siyahısı (native <select>/<dialog> YOXDUR).
// Hamısı `.itl-app` kökünün içində qurulur ki, tam ekranda da görünsün.
import {h, clear} from "./dom.js";
import {glyph} from "./icons.js";

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function createDialogs(root) {
    const open = new Set();

    /** Modal: {title, body: Node|Node[], actions:[{label, value, kind:"primary"|"danger"|"ghost", autofocus?}], wide, onClose(value) — sinxron} → {close(value), el, done: Promise} */
    function modal({title, body, actions = [], wide = false, cls = "", dismissable = true, onClose} = {}) {
        let settle;
        const done = new Promise(resolve => { settle = resolve; });
        const prev = document.activeElement;
        const box = h("div", {class: ["itl-modal", wide && "is-wide", cls], role: "dialog", "aria-modal": "true", "aria-label": title || "Dialoq"});
        // data-scroll-lock-ignore: dialoq səhnənin İÇİNDƏDİR, səhifə modalı deyil — qlobal kilid (modal_scroll_lock.js)
        // səhifə scroll-unu bağlamasın; əks halda kabinetdə ekrandan uzun səhnədə dialoqun aşağısı əlçatmaz qalırdı (2026-12-05).
        const overlay = h("div", {class: "itl-overlay", "data-scroll-lock-ignore": true}, box);
        const api = {
            el: box, done,
            close(value = null) {
                if (!open.has(api)) return;
                open.delete(api);
                document.removeEventListener("keydown", onEscape, true);
                overlay.remove();
                try { onClose?.(value); } catch (err) { console.error(err); }
                settle(value);
                if (prev && prev.isConnected && typeof prev.focus === "function") prev.focus({preventScroll: true});
            },
        };
        if (title) {
            box.append(h("header", {class: "itl-modal-head"}, h("h3", {}, title),
                dismissable && h("button", {type: "button", class: "itl-iconbtn", "aria-label": "Bağla", onClick: () => api.close(null)}, glyph("close"))));
        }
        box.append(h("div", {class: "itl-modal-body"}, body));
        if (actions.length) {
            box.append(h("footer", {class: "itl-modal-foot"}, actions.map(a => h("button", {type: "button", class: ["itl-btn", a.kind && `is-${a.kind}`],
                dataset: a.autofocus ? {autofocus: "1"} : {}, onClick: () => api.close(a.value)}, a.label))));
        }
        overlay.addEventListener("pointerdown", ev => { if (ev.target === overlay && dismissable) api.close(null); });
        overlay.addEventListener("keydown", ev => {
            ev.stopPropagation();
            if (ev.key === "Escape" && dismissable) { ev.preventDefault(); api.close(null); }
            if (ev.key === "Tab") {
                const items = [...box.querySelectorAll(FOCUSABLE)];
                if (!items.length) return;
                const first = items[0], last = items[items.length - 1];
                if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
                else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
            }
        });
        // Otaq qabığı təcrübə açılanda fokusu öz başlığına aparır: Esc dialoqdan kənarda basılsa da üstdəki dialoqu bağlamalıdır.
        const onEscape = ev => {
            if (ev.key !== "Escape" || !dismissable || overlay.contains(ev.target) || [...open].pop() !== api) return;
            ev.preventDefault();
            ev.stopPropagation();
            api.close(null);
        };
        document.addEventListener("keydown", onEscape, true);
        root.append(overlay);
        open.add(api);
        const focusFirst = () => (box.querySelector("[data-autofocus]") || box.querySelector(".itl-modal-body input, .itl-modal-body textarea") || box.querySelector(FOCUSABLE))?.focus({preventScroll: true});
        // Səhnə ekrandan uzundursa (kabinet) dialoqun aşağısı görünmürdü — görünən sahəyə gətir.
        // Gecikmə: təcrübə açılanda qabıq (room.js) özü səhnəyə yumşaq sürüşür; ondan sonra yoxlanılır.
        const reveal = () => {
            if (!box.isConnected || document.fullscreenElement || typeof box.scrollIntoView !== "function") return;
            const r = box.getBoundingClientRect();
            if (r.top < 0 || r.bottom > window.innerHeight) box.scrollIntoView({block: "nearest", behavior: "smooth"});
        };
        // requestAnimationFrame yox: jsdom-da (tests/js) yoxdur; iki gecikmə — dərhal və qabığın sürüşməsindən sonra.
        window.setTimeout(reveal, 0);
        window.setTimeout(() => {
            reveal();
            if (box.isConnected && !overlay.contains(document.activeElement) && [...open].pop() === api) focusFirst();
        }, 650);
        focusFirst();
        return api;
    }

    function confirmDialog(text, {title = "Təsdiq", ok = "Bəli", cancel = "Ləğv et", danger = false} = {}) {
        const lines = [].concat(text).map(t => h("p", {}, t));
        return modal({title, body: lines, actions: [{label: cancel, value: false, kind: "ghost"}, {label: ok, value: true, kind: danger ? "danger" : "primary", autofocus: true}]}).done.then(v => v === true);
    }

    function prompt(text, {title = "Dəyər daxil edin", value = "", placeholder = "", ok = "Yadda saxla", maxLength = 60, multiline = false} = {}) {
        const input = multiline
            ? h("textarea", {class: "itl-input", rows: "4", maxlength: String(maxLength), placeholder}, value)
            : h("input", {class: "itl-input", type: "text", value, maxlength: String(maxLength), placeholder, autocomplete: "off", spellcheck: "false"});
        const m = modal({title, body: [text && h("p", {}, text), input], actions: [{label: "Ləğv et", value: false, kind: "ghost"}, {label: ok, value: true, kind: "primary"}]});
        if (!multiline) input.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); m.close(true); } });
        input.select?.();
        return m.done.then(v => (v === true ? input.value.trim() : null));
    }

    // ── üzən səthlər (menyu / popover): kənara klik və Esc bağlayır ──
    let floating = null;
    function closeFloating() {
        if (!floating) return;
        const f = floating;
        floating = null;
        f.el.remove();
        document.removeEventListener("pointerdown", f.away, true);
        f.onClose?.();
    }
    function float(el, x, y, {onClose, anchor} = {}) {
        closeFloating();
        root.append(el);
        const rr = root.getBoundingClientRect();
        let left = x - rr.left, top = y - rr.top;
        const w = el.offsetWidth || 220, hgt = el.offsetHeight || 200;
        if (left + w > rr.width - 8) left = Math.max(8, (anchor ? anchor.left - rr.left : left) - w);
        if (top + hgt > rr.height - 8) top = Math.max(8, rr.height - hgt - 8);
        Object.assign(el.style, {left: `${Math.round(left)}px`, top: `${Math.round(top)}px`});
        const away = ev => { if (!el.contains(ev.target)) closeFloating(); };
        floating = {el, away, onClose};
        document.addEventListener("pointerdown", away, true);
        el.addEventListener("keydown", ev => {
            if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeFloating(); }
            if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                const items = [...el.querySelectorAll("button:not([disabled])")];
                if (!items.length) return;
                ev.preventDefault();
                const i = items.indexOf(document.activeElement);
                items[(i + (ev.key === "ArrowDown" ? 1 : items.length - 1) + (i < 0 && ev.key === "ArrowUp" ? 1 : 0)) % items.length].focus();
            }
        });
        (el.querySelector("[data-autofocus]") || el.querySelector("input, button:not([disabled])"))?.focus({preventScroll: true});
        return {close: closeFloating, el};
    }

    /** Kontekst menyusu: items = [{label, icon?, danger?, disabled?, hint?, onClick} | "-"] */
    function menu(x, y, items, {title} = {}) {
        const el = h("div", {class: "itl-menu", role: "menu"});
        if (title) el.append(h("div", {class: "itl-menu-title"}, title));
        for (const item of items) {
            if (!item) continue;
            if (item === "-") { el.append(h("div", {class: "itl-menu-sep", role: "separator"})); continue; }
            el.append(h("button", {type: "button", role: "menuitem", class: ["itl-menu-item", item.danger && "is-danger"], disabled: item.disabled || null,
                onClick: () => { closeFloating(); item.onClick?.(); }}, item.icon ? glyph(item.icon) : h("span", {class: "itl-menu-pad"}), h("span", {class: "itl-menu-label"}, item.label),
            item.hint && h("small", {}, item.hint)));
        }
        return float(el, x, y);
    }

    function popover(x, y, content, opts = {}) {
        const el = h("div", {class: ["itl-popover", opts.cls], role: "dialog", "aria-label": opts.label || "Seçim"}, content);
        return float(el, x, y, opts);
    }

    return {
        modal, confirm: confirmDialog, prompt, menu, popover, closeFloating,
        dispose() { closeFloating(); for (const m of [...open]) m.close(null); },
    };
}

/**
 * Çip qrupu (radio kimi): options = [{value, label, title?, dot?}] ; onChange(value). Native select əvəzi.
 * Qaytarır: {el, set(value), value()}
 */
export function chips(options, value, onChange, {label = "", cls = "", allowNone = false} = {}) {
    let cur = value;
    const el = h("div", {class: ["itl-chips", cls], role: "radiogroup", "aria-label": label || null});
    const paint = () => {
        clear(el);
        for (const opt of options) {
            const on = opt.value === cur;
            el.append(h("button", {type: "button", role: "radio", class: ["itl-chip", on && "is-on"], "aria-checked": String(on), title: opt.title || null, disabled: opt.disabled || null,
                onClick: () => { cur = on && allowNone ? null : opt.value; paint(); onChange?.(cur); }},
            opt.dot && h("span", {class: "itl-chip-dot", vars: {"--dot": opt.dot}}), opt.label));
        }
    };
    paint();
    return {el, value: () => cur, set(v) { cur = v; paint(); }};
}

/**
 * Açılan siyahı (listbox) — uzun seçimlər üçün (cihaz, interfeys). Düymə + popover.
 * options: () => [{value, label, sub?}] ; dialogs — createDialogs nəticəsi.
 */
export function picker(dialogs, {options, value = null, placeholder = "Seçin…", onChange, label = "", search = false} = {}) {
    let cur = value;
    const text = h("span", {class: "itl-picker-text"});
    const btn = h("button", {type: "button", class: "itl-picker", "aria-haspopup": "listbox", "aria-label": label || null}, text, glyph("chevron", {size: 14}));
    const paint = () => {
        const opt = options().find(o => o.value === cur);
        text.textContent = opt ? opt.label : placeholder;
        btn.classList.toggle("is-empty", !opt);
    };
    btn.addEventListener("click", () => {
        const r = btn.getBoundingClientRect();
        const listEl = h("div", {class: "itl-listbox", role: "listbox"});
        const fill = q => {
            clear(listEl);
            const needle = (q || "").trim().toLocaleLowerCase("az");
            const opts = options().filter(o => !needle || `${o.label} ${o.sub || ""}`.toLocaleLowerCase("az").includes(needle));
            if (!opts.length) listEl.append(h("p", {class: "itl-empty"}, "Uyğun seçim yoxdur"));
            for (const o of opts) {
                listEl.append(h("button", {type: "button", role: "option", class: ["itl-listbox-item", o.value === cur && "is-on"], "aria-selected": String(o.value === cur),
                    onClick: () => { cur = o.value; paint(); dialogs.closeFloating(); onChange?.(cur); btn.focus(); }}, h("span", {}, o.label), o.sub && h("small", {}, o.sub)));
            }
        };
        fill("");
        const body = [];
        if (search) body.push(h("input", {class: "itl-input", type: "search", placeholder: "Axtar…", "aria-label": "Axtar", onInput: ev => fill(ev.target.value)}));
        body.push(listEl);
        dialogs.popover(r.left, r.bottom + 4, body, {label: label || placeholder, cls: "is-list"});
    });
    paint();
    return {el: btn, value: () => cur, set(v) { cur = v; paint(); }, refresh: paint};
}
