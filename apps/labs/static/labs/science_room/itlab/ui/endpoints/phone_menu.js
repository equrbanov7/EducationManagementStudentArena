// İT laboratoriyası — IP telefonun ekran menyusu: vəziyyət, şəbəkə, SIP hesabı, zəng tarixçəsi.
// Real masaüstü telefondakı kimi ↑ / ↓ / OK / Geri və rəqəm düymələri ilə idarə olunur; mətn sahələrinə
// klaviaturadan da yazmaq olur (klaviaturada «*» nöqtə kimi işləyir — IP ünvan üçün).
import {h, clear} from "../dom.js";
import {mmss, clockOf} from "./widgets.js";

const RESULT = {answered: "", "no-answer": "cavabsız", busy: "məşğul", cancelled: "ləğv", rejected: "rədd", dropped: "kəsildi", transferred: "yönləndi",
    unreachable: "əlçatmaz", "no-route": "alınmadı", voicemail: "səsli poçt", elsewhere: "başqası cavab verdi"};

export function createMenu(ui, dev, {redial, flash, done}) {
    const {lab} = ui;
    const stack = [];                       // [{id, index}]
    let edit = null;                        // {label, value, secret, hint, save(value)}
    let draft = null;                       // şəbəkə / SIP qaralaması
    let input = null;

    const status = () => lab.voice?.status(dev.id) || {};
    const top = () => stack[stack.length - 1] || null;
    const push = id => { stack.push({id, index: 0}); };

    function netDraft() {
        const st = status();
        return {dhcp: !!st.dhcp, ip: st.dhcp ? "" : st.ip || "", mask: st.prefix && !st.dhcp ? prefixMask(st.prefix) : "255.255.255.0", gateway: st.dhcp ? "" : st.gateway || ""};
    }
    function prefixMask(p) { return [0, 1, 2, 3].map(i => 255 & (p >= (i + 1) * 8 ? 255 : p <= i * 8 ? 0 : 256 - 2 ** (8 - (p - i * 8)))).join("."); }

    function ask(label, value, save, {secret = false, hint = ""} = {}) { edit = {label, value: String(value ?? ""), save, secret, hint}; }

    function items(id) {
        const st = status();
        if (id === "root") {
            return [
                {text: "Vəziyyət", sub: st.registered ? `Qeydiyyatda: ${st.ext}` : "Qeydiyyat yoxdur", go: "info"},
                {text: "Şəbəkə", sub: st.ip ? `${st.ip} (${st.dhcp ? "DHCP" : "statik"})` : "IP yoxdur", go: "net"},
                {text: "SIP hesabı", sub: st.ext ? `Daxili ${st.ext}` : "sazlanmayıb", go: "sip"},
                {text: "Zəng tarixçəsi", sub: `${(st.history || []).length} qeyd`, go: "history"},
                {text: "Yenidən qeydiyyat", sub: "REGISTER göndər", run: () => { const r = lab.voice.register(dev.id); flash(r.ok ? "Qeydiyyat uğurludur" : "Qeydiyyat alınmadı", r.detail, r.ok ? "ok" : "err"); }},
                {text: st.dnd ? "Narahat etməyin: AÇIQ" : "Narahat etməyin: bağlı", sub: "DND", run: () => lab.voice.setDnd(dev.id, !st.dnd)},
            ];
        }
        if (id === "info") {
            return [
                ["Qeydiyyat", st.registered ? "Hazır" : "Yoxdur"], ["Səbəb", st.registered ? "—" : st.detail || "—"], ["Daxili nömrə", st.ext || "—"],
                ["SIP server", st.server ? `${st.server}${st.serverSource === "dhcp" ? " (DHCP opsiya 150)" : ""}` : "—"],
                ["IP ünvan", st.ip ? `${st.ip}/${st.prefix}` : "—"], ["Şlüz", st.gateway || "—"], ["Rejim", st.dhcp ? "DHCP" : "Statik"],
                ["MAC", String(st.mac || "").replace(/:/g, "-")], ["Qida", st.poe?.detail || "—"], ["Model", "IP-PHONE · proqram təminatı 2.6.1"],
            ].map(([k, v]) => ({text: k, sub: v, info: true}));
        }
        if (id === "net") {
            draft ??= netDraft();
            const set = (key, label) => ({text: label, sub: draft[key] || "—", run: () => ask(label, draft[key], v => { draft[key] = v.trim(); })});
            const list = [{text: "Rejim", sub: draft.dhcp ? "DHCP (avtomatik)" : "Statik (əl ilə)", run: () => { draft.dhcp = !draft.dhcp; }}];
            if (!draft.dhcp) list.push(set("ip", "IP ünvan"), set("mask", "Alt şəbəkə maskası"), set("gateway", "Şlüz"));
            list.push({text: "Yadda saxla", sub: draft.dhcp ? "DHCP-dən ünvan al" : "Statik ünvanı tətbiq et", run: saveNet});
            return list;
        }
        if (id === "sip") {
            draft ??= {server: dev.cfg?.sip?.server || "", ext: dev.cfg?.sip?.ext || "", secret: dev.cfg?.sip?.secret || ""};
            return [
                {text: "SIP server (ATS)", sub: draft.server || (st.serverSource === "dhcp" ? `avtomatik: ${st.server}` : "boş — DHCP opsiya 150"),
                    run: () => ask("SIP server (ATS IP)", draft.server, v => { draft.server = v.trim(); }, {hint: "Boş saxlasanız DHCP opsiya 150-dən götürülür"})},
                {text: "Daxili nömrə", sub: draft.ext || "—", run: () => ask("Daxili nömrə", draft.ext, v => { draft.ext = v.trim(); })},
                {text: "Parol", sub: draft.secret ? "•".repeat(Math.min(8, draft.secret.length)) : "—", run: () => ask("SIP parolu", draft.secret, v => { draft.secret = v; }, {secret: true})},
                {text: "Yadda saxla və qeydiyyatdan keç", sub: "REGISTER", run: () => {
                    const r = lab.voice.setSip(dev.id, draft);
                    draft = null; stack.length = 0; done();
                    flash(r.ok ? "Qeydiyyat uğurludur" : "Qeydiyyat alınmadı", r.detail, r.ok ? "ok" : "err");
                }},
            ];
        }
        if (id === "history") {
            const c = clockOf(lab.world);
            const rows = (st.history || []).map(e => ({
                text: `${e.dir === "out" ? "↗" : e.dir === "missed" ? "✕" : "↙"} ${e.num}${e.name ? " " + e.name : ""}`,
                sub: [e.dir === "out" ? "gedən" : e.dir === "missed" ? "buraxılmış" : "gələn", e.dur ? mmss(e.dur) : RESULT[e.result] || "", c.date].filter(Boolean).join(" · "),
                run: () => { stack.length = 0; done(); redial(e.num); }, missed: e.dir === "missed",
            }));
            return rows.length ? rows : [{text: "Tarixçə boşdur", sub: "", info: true}];
        }
        return [];
    }

    function saveNet() {
        let res;
        if (draft.dhcp) res = lab.pc ? lab.pc.setDhcp(dev.id) : {ok: false};
        else res = lab.pc ? lab.pc.setStatic(dev.id, {ip: draft.ip, mask: draft.mask, gateway: draft.gateway}) : {ok: false, error: "Şəbəkə modulu yoxdur."};
        const ok = draft.dhcp ? res.ok : res.ok;
        const text = draft.dhcp ? (ok ? `Ünvan alındı: ${res.lease.ip}` : "DHCP server cavab vermədi.") : (ok ? `Ünvan: ${res.ip}/${res.mask}` : res.error);
        if (ok || draft.dhcp) { draft = null; stack.length = 0; done(); lab.voice?.register(dev.id); }
        flash(ok ? "Şəbəkə yadda saxlandı" : "Alınmadı", text, ok ? "ok" : "err");
    }

    const api = {
        isOpen: () => stack.length > 0,
        open(id = "root") { stack.length = 0; draft = null; edit = null; push("root"); if (id !== "root") push(id); if (id === "history") lab.voice?.clearMissed(dev.id); },
        close() { stack.length = 0; draft = null; edit = null; },
        isEditing: () => !!edit,
        signature() {
            const t = top();
            return t ? JSON.stringify([t.id, t.index, stack.length, edit ? [edit.label] : null, items(t.id).map(i => [i.text, i.sub])]) : "";
        },
        softkeys() {
            if (edit) return [{label: "Saxla", run: () => api.key("ok")}, {label: "Sil", run: () => api.key("del")}, null, {label: "Ləğv", run: () => api.key("back")}];
            const info = top()?.id === "info";
            return [info ? null : {label: "Seç", run: () => api.key("ok")}, {label: "▲", run: () => api.key("up")}, {label: "▼", run: () => api.key("down")}, {label: "Geri", run: () => api.key("back")}];
        },
        /** key: "up" | "down" | "ok" | "back" | "del" | rəqəm / * / # */
        key(key) {
            const t = top();
            if (!t) return;
            if (edit) {
                if (key === "ok") { const cur = edit; edit = null; cur.save(input ? input.value : cur.value); }
                else if (key === "back") edit = null;
                else if (key === "del") { edit.value = (input ? input.value : edit.value).slice(0, -1); if (input) input.value = edit.value; return; }
                else if (/^[0-9*#]$/.test(key)) { edit.value = (input ? input.value : edit.value) + (key === "*" ? "." : key); if (input) input.value = edit.value; return; }
                return;
            }
            const list = items(t.id);
            if (key === "up") t.index = (t.index + list.length - 1) % list.length;
            else if (key === "down") t.index = (t.index + 1) % list.length;
            else if (key === "back") { stack.pop(); if (stack.length <= 1) draft = null; if (!stack.length) done(); }
            else if (key === "ok" || /^[1-9]$/.test(key)) {
                if (/^[1-9]$/.test(key)) { if (Number(key) > list.length) return; t.index = Number(key) - 1; }
                const item = list[t.index];
                if (!item || item.info) return;
                if (item.go) { push(item.go); if (item.go === "history") lab.voice?.clearMissed(dev.id); } else item.run?.();
            }
        },
        /** Menyunu LCD-nin məzmun sahəsinə çəkir. */
        render(el) {
            clear(el);
            input = null;
            const t = top();
            if (!t) return;
            const TITLE = {root: "Menyu", info: "Vəziyyət", net: "Şəbəkə", sip: "SIP hesabı", history: "Zəng tarixçəsi"};
            if (edit) {
                input = h("input", {class: "itl-ep-lcd-input", type: edit.secret ? "password" : "text", value: edit.value, "aria-label": edit.label, autocomplete: "off", spellcheck: "false",
                    onKeydown: ev => {
                        if (ev.key === "Enter") { ev.preventDefault(); api.key("ok"); done(true); }
                        else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); api.key("back"); done(true); }
                    }, onInput: () => { edit.value = input.value; }});
                el.append(h("div", {class: "itl-ep-lcd-title"}, edit.label), input, h("div", {class: "itl-ep-lcd-sub"}, edit.hint || "Klaviatura və ya düymələr · «*» = nöqtə"));
                setTimeout(() => { if (input?.isConnected) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } }, 0);
                return;
            }
            const list = items(t.id);
            t.index = Math.min(t.index, list.length - 1);
            const from = Math.max(0, Math.min(t.index - 1, list.length - 3));
            el.append(h("div", {class: "itl-ep-lcd-title"}, TITLE[t.id] || "", h("span", {}, `${t.index + 1}/${list.length}`)),
                h("ul", {class: "itl-ep-lcd-list"}, list.slice(from, from + 3).map((item, i) => h("li", {class: [from + i === t.index && "is-on", item.missed && "is-missed"]},
                    h("span", {}, item.info ? item.text : `${from + i + 1}. ${item.text}`), h("small", {}, item.sub || "")))));
        },
    };
    return api;
}
