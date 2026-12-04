// İT laboratoriyası — ATS panelinin bölmələri (daxili nömrələr, qruplar, şəhər xətləri, yığım planı, jurnal).
// Hər bölmə: fn(el, ctx). ctx = {ui, lab, dev, cfg /*qaralama*/, status, edit(fn) /*qaralamanı dəyişir*/, repaint()}.
// Dəyişikliklər QARALAMAYA yazılır; ATS-ə yalnız «Tətbiq et» ilə keçir (real ATS panellərindəki kimi).
import {h} from "../dom.js";
import {btn, ico, field, segmented, toggle, listbox, badge, dot, table, mmss, clockOf} from "./widgets.js";
import {validateExtension, validateGroup, validateTrunk, validateDialplan, SERVICE_CODES} from "../../sim/voice_pbx.js";
import {RESULT_TEXT} from "../../sim/voice_calls.js";

const form = {};        // bölmə üzrə açıq forma: {ext: {current, …}, group: …}
const stateOf = ctx => (form[ctx.dev.id] ??= {});

function showError(fields, res) {
    const target = fields[res.field] || Object.values(fields)[0];
    target?.error?.(res.error);
    target?.input?.focus();
}

export function viewDashboard(el, ctx) {
    const {status: st, lab} = ctx;
    const reg = st.extensions.filter(e => e.registered).length;
    const up = st.trunks.filter(t => t.up).length;
    const tile = (num, text, kind, icon) => h("div", {class: ["itl-ep-stat", kind && `is-${kind}`]}, ico(icon, {size: 22}), h("strong", {class: num.length > 8 ? "is-long" : null}, num), h("span", {}, text));
    el.append(h("div", {class: "itl-ep-stats"},
        tile(`${reg}/${st.extensions.length}`, "telefon qeydiyyatda", st.extensions.length && reg === st.extensions.length ? "ok" : reg ? "warn" : "", "user"),
        tile(String(st.calls.length), "aktiv zəng", st.calls.length ? "ok" : "", "phone"),
        tile(`${up}/${st.trunks.length}`, "şəhər xətti işləyir", st.trunks.length ? (up === st.trunks.length ? "ok" : "err") : "", "trunk"),
        tile(st.ip || "—", "ATS-in IP ünvanı", st.ip ? "" : "err", "eth")));
    el.append(h("h3", {}, "Daxili nömrələr"), table(["Nömrə", "Ad", "Vəziyyət", "Telefon", "IP"], st.extensions.map(e => [
        h("b", {class: "is-mono"}, e.num), e.name,
        h("span", {class: "itl-ep-state"}, dot(e.registered ? (e.busy ? "warn" : "ok") : "off"), e.registered ? (e.busy ? "Danışır" : "Qeydiyyatda") : "Qeydiyyatsız"),
        e.phoneName || "—", h("span", {class: "is-mono"}, e.ip || "—")]), {empty: "Hələ daxili nömrə yaradılmayıb — «Daxili nömrələr» bölməsindən əlavə edin."}));
    el.append(h("h3", {}, "Aktiv zənglər"), table(["Kimdən", "Kimə", "Vəziyyət", "Müddət", ""], st.calls.map(c => [
        h("span", {class: "is-mono"}, `${c.fromExt}${c.fromName ? " · " + c.fromName : ""}`), h("span", {class: "is-mono"}, `${c.number}${c.label ? " · " + c.label : ""}`),
        c.state === "connected" ? badge(c.hold ? "Gözləmədə" : "Danışıq", "ok") : badge(c.state === "ringing" ? "Zəng çalır" : "Yığılır", "warn"),
        c.state === "connected" ? mmss(lab.world.clock - c.tAnswer) : "—",
        btn("", () => lab.voice.hangup(c.id), {icon: "hangup", title: "Zəngi kəs", kind: "danger", small: true})]), {empty: "Hazırda zəng yoxdur."}));
    if (st.trunks.length) {
        el.append(h("h3", {}, "Şəhər xətləri"), h("ul", {class: "itl-ep-rows"}, st.trunks.map(t => h("li", {class: "itl-ep-rowitem"}, dot(t.up ? (t.call ? "warn" : "ok") : "err"),
            h("div", {class: "itl-ep-rowmain"}, h("strong", {}, `${t.name} · ${t.port.toUpperCase()}`), h("small", {}, t.up ? (t.call ? "Xətt məşğuldur" : t.detail) : t.detail)), badge(`prefiks ${t.prefix}`)))));
    }
}

export function viewExtensions(el, ctx) {
    const {cfg, status: st} = ctx, fs = stateOf(ctx);
    const live = num => st.extensions.find(e => e.num === num);
    el.append(h("div", {class: "itl-ep-sechead"}, h("h3", {}, "Daxili nömrələr (SIP)"),
        btn("Yeni nömrə", () => { fs.ext = {current: null}; ctx.repaint(); }, {icon: "plus", kind: "primary", small: true})));
    if (fs.ext) {
        const cur = fs.ext.current !== null ? cfg.extensions[fs.ext.current] : null;
        const next = String(Math.max(100, ...cfg.extensions.map(e => Number(e.num) || 0)) + 1);
        const f = {
            num: field("Nömrə", {value: cur?.num ?? next, mono: true, width: "s", maxLength: 6}),
            name: field("Ad (kimin telefonu)", {value: cur?.name ?? "", placeholder: "məs. Qəbul otağı"}),
            secret: field("SIP parolu", {value: cur?.secret ?? `s${next}x`, mono: true, hint: "Telefonda eyni parol yazılmalıdır"}),
        };
        const save = () => {
            const res = validateExtension(cfg, {num: f.num.value(), name: f.name.value(), secret: f.secret.input.value}, cur);
            if (!res.ok) return showError(f, res);
            const idx = fs.ext.current;
            fs.ext = null;
            ctx.edit(c => {
                if (cur) {
                    const i = idx, old = c.extensions[i].num;
                    c.extensions[i] = res.value;
                    if (old !== res.value.num) for (const g of c.groups) g.members = g.members.map(m => (m === old ? res.value.num : m));
                } else c.extensions.push(res.value);
                c.extensions.sort((a, b) => a.num.localeCompare(b.num, "en", {numeric: true}));
            });
        };
        for (const x of Object.values(f)) x.input.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); save(); } });
        el.append(h("div", {class: "itl-ep-card is-form"}, h("h4", {}, cur ? `Nömrəni dəyiş: ${cur.num}` : "Yeni daxili nömrə"),
            h("div", {class: "itl-ep-formgrid"}, f.num.el, f.name.el, f.secret.el),
            h("div", {class: "itl-ep-actions"}, btn(cur ? "Dəyiş" : "Əlavə et", save, {kind: "primary", icon: "check"}), btn("Ləğv et", () => { fs.ext = null; ctx.repaint(); }, {kind: "ghost"}))));
        setTimeout(() => (cur ? f.name : f.num).input.focus(), 0);
    }
    el.append(table(["Nömrə", "Ad", "SIP parolu", "Vəziyyət", ""], cfg.extensions.map((e, i) => {
        const l = live(e.num);
        const secret = h("span", {class: "is-mono"}, "••••••");
        return [h("b", {class: "is-mono"}, e.num), e.name,
            h("span", {class: "itl-ep-secret"}, secret, btn("", () => { secret.textContent = secret.textContent === e.secret ? "••••••" : e.secret; }, {icon: "info", title: "Parolu göstər / gizlət", kind: "ghost", small: true})),
            h("span", {class: "itl-ep-state"}, dot(l?.registered ? "ok" : "off"), l ? (l.registered ? `Qeydiyyatda${l.phoneName ? " — " + l.phoneName : ""}` : "Qeydiyyatsız") : "Tətbiq edilməyib"),
            h("span", {class: "itl-ep-rowacts"}, btn("", () => { fs.ext = {current: i}; ctx.repaint(); }, {icon: "edit", title: "Dəyiş", kind: "ghost", small: true}),
                btn("", () => ctx.edit(c => {
                    c.extensions.splice(i, 1);
                    for (const g of c.groups) g.members = g.members.filter(m => m !== e.num);
                    if (c.dialplan.operator === e.num) c.dialplan.operator = "";
                    if (c.dialplan.inbound === e.num) c.dialplan.inbound = "";
                }), {icon: "trash", title: "Sil", kind: "ghost", small: true}))];
    }), {empty: "Daxili nömrə yoxdur. «Yeni nömrə» ilə hər telefon üçün bir nömrə yaradın."}));
}

export function viewGroups(el, ctx) {
    const {cfg} = ctx, fs = stateOf(ctx);
    el.append(h("div", {class: "itl-ep-sechead"}, h("h3", {}, "Zəng qrupları"),
        btn("Yeni qrup", () => { fs.group = {current: null, members: []}; ctx.repaint(); }, {icon: "plus", kind: "primary", small: true, disabled: !cfg.extensions.length})));
    el.append(h("p", {class: "itl-ep-hint"}, "Qrupun nömrəsinə zəng gələndə üzvlərin telefonları birlikdə çalır — kim birinci götürsə, o cavab verir (məs. satış şöbəsi)."));
    if (fs.group) {
        const cur = fs.group.current !== null ? cfg.groups[fs.group.current] : null;
        const f = {num: field("Qrup nömrəsi", {value: cur?.num ?? "600", mono: true, width: "s", maxLength: 6}), name: field("Ad", {value: cur?.name ?? "", placeholder: "məs. Satış şöbəsi"})};
        const members = new Set(fs.group.members);
        const strategy = segmented([{value: "ringall", label: "Hamısı birdən"}, {value: "hunt", label: "Növbə ilə (birinci boş)"}], cur?.strategy || "ringall", null, {label: "Zəng strategiyası"});
        const errEl = h("small", {class: "itl-ep-field-err", role: "alert"});
        const picks = h("div", {class: "itl-ep-checks", role: "group", "aria-label": "Üzvlər"}, cfg.extensions.map(e => {
            const b = h("button", {type: "button", role: "checkbox", class: ["itl-ep-check", members.has(e.num) && "is-on"], "aria-checked": String(members.has(e.num)),
                onClick: () => { if (members.has(e.num)) members.delete(e.num); else members.add(e.num); fs.group.members = [...members]; b.classList.toggle("is-on"); b.setAttribute("aria-checked", String(members.has(e.num))); }},
            h("b", {class: "is-mono"}, e.num), e.name);
            return b;
        }));
        const save = () => {
            const res = validateGroup(cfg, {num: f.num.value(), name: f.name.value(), members: [...members], strategy: strategy.value()}, cur);
            if (!res.ok) { if (res.field === "members") errEl.textContent = res.error; else showError(f, res); return; }
            const idx = fs.group.current;
            fs.group = null;
            ctx.edit(c => { if (cur) c.groups[idx] = res.value; else c.groups.push(res.value); });
        };
        el.append(h("div", {class: "itl-ep-card is-form"}, h("h4", {}, cur ? `Qrupu dəyiş: ${cur.num}` : "Yeni zəng qrupu"),
            h("div", {class: "itl-ep-formgrid"}, f.num.el, f.name.el), h("span", {class: "itl-ep-label"}, "Üzvlər"), picks, errEl,
            h("span", {class: "itl-ep-label"}, "Zəng strategiyası"), strategy.el,
            h("div", {class: "itl-ep-actions"}, btn(cur ? "Dəyiş" : "Əlavə et", save, {kind: "primary", icon: "check"}), btn("Ləğv et", () => { fs.group = null; ctx.repaint(); }, {kind: "ghost"}))));
    }
    el.append(table(["Nömrə", "Ad", "Üzvlər", "Strategiya", ""], cfg.groups.map((g, i) => [h("b", {class: "is-mono"}, g.num), g.name, h("span", {class: "is-mono"}, g.members.join(", ")),
        g.strategy === "hunt" ? "Növbə ilə" : "Hamısı birdən",
        h("span", {class: "itl-ep-rowacts"}, btn("", () => { fs.group = {current: i, members: [...g.members]}; ctx.repaint(); }, {icon: "edit", title: "Dəyiş", kind: "ghost", small: true}),
            btn("", () => ctx.edit(c => { c.groups.splice(i, 1); if (c.dialplan.operator === g.num) c.dialplan.operator = ""; if (c.dialplan.inbound === g.num) c.dialplan.inbound = ""; }), {icon: "trash", title: "Sil", kind: "ghost", small: true}))]),
    {empty: cfg.extensions.length ? "Zəng qrupu yoxdur." : "Əvvəlcə daxili nömrələr yaradın."}));
}

export function viewTrunks(el, ctx) {
    const {cfg, dev, status: st, lab} = ctx, fs = stateOf(ctx);
    const fxo = dev.ports.filter(p => p.media === "fxo");
    el.append(h("div", {class: "itl-ep-sechead"}, h("h3", {}, "Şəhər xətləri (FXO trunk)"),
        btn("Yeni xətt", () => { fs.trunk = {current: null}; ctx.repaint(); }, {icon: "plus", kind: "primary", small: true, disabled: cfg.trunks.length >= fxo.length})));
    el.append(h("p", {class: "itl-ep-hint"}, `Şəhərə zəng: prefiks (adətən ${cfg.dialplan.outPrefix}) + nömrə. Xəttin işləməsi üçün ATS-in FXO portu telefon kabeli (RJ11) ilə şəhər telefon şəbəkəsinə qoşulmalıdır.`));
    if (fs.trunk) {
        const cur = fs.trunk.current !== null ? cfg.trunks[fs.trunk.current] : null;
        const free = fxo.filter(p => p.id === cur?.port || !cfg.trunks.some(t => t.port === p.id));
        const f = {name: field("Ad", {value: cur?.name ?? `Şəhər xətti ${cfg.trunks.length + 1}`}), prefix: field("Çıxış prefiksi", {value: cur?.prefix ?? cfg.dialplan.outPrefix, mono: true, width: "s", maxLength: 2})};
        const port = listbox(free.map(p => ({value: p.id, label: p.id.toUpperCase(), sub: p.link ? "kabel taxılıb" : "boş"})), cur?.port ?? free[0]?.id ?? null, null, {label: "FXO portu"});
        const errEl = h("small", {class: "itl-ep-field-err", role: "alert"});
        const save = () => {
            const res = validateTrunk(dev, cfg, {name: f.name.value(), port: port.value(), prefix: f.prefix.value()}, cur);
            if (!res.ok) { if (res.field === "port") errEl.textContent = res.error; else showError(f, res); return; }
            const idx = fs.trunk.current;
            fs.trunk = null;
            ctx.edit(c => { if (cur) c.trunks[idx] = res.value; else c.trunks.push(res.value); });
        };
        el.append(h("div", {class: "itl-ep-card is-form"}, h("h4", {}, cur ? "Xətti dəyiş" : "Yeni şəhər xətti"),
            h("div", {class: "itl-ep-formgrid"}, f.name.el, h("div", {class: "itl-ep-field"}, h("span", {class: "itl-ep-label"}, "FXO portu"), port.el, errEl), f.prefix.el),
            h("div", {class: "itl-ep-actions"}, btn(cur ? "Dəyiş" : "Əlavə et", save, {kind: "primary", icon: "check"}), btn("Ləğv et", () => { fs.trunk = null; ctx.repaint(); }, {kind: "ghost"}))));
    }
    el.append(table(["Ad", "Port", "Prefiks", "Xəttin vəziyyəti", ""], cfg.trunks.map((t, i) => {
        const l = st.trunks.find(x => x.port === t.port);
        return [t.name, h("b", {class: "is-mono"}, t.port.toUpperCase()), h("span", {class: "is-mono"}, t.prefix),
            h("span", {class: "itl-ep-state"}, dot(l ? (l.up ? "ok" : "err") : "off"), l ? l.detail : "Tətbiq edilməyib"),
            h("span", {class: "itl-ep-rowacts"}, btn("", () => { fs.trunk = {current: i}; ctx.repaint(); }, {icon: "edit", title: "Dəyiş", kind: "ghost", small: true}),
                btn("", () => ctx.edit(c => { c.trunks.splice(i, 1); }), {icon: "trash", title: "Sil", kind: "ghost", small: true}))];
    }), {empty: "Şəhər xətti qurulmayıb — xarici nömrələrə zəng etmək mümkün deyil."}));
    const numbers = Object.entries(lab.voice?.pstnNumbers || {});
    if (numbers.length) el.append(h("details", {class: "itl-ep-details"}, h("summary", {}, "Sınaq üçün şəhər nömrələri"),
        table(["Nömrə", "Kim", "Davranış"], numbers.map(([n, e]) => [h("span", {class: "is-mono"}, n), e.name, e.busy ? "məşğul" : e.answer === null ? "cavab vermir" : "cavab verir"]))));
}

export function viewDialplan(el, ctx) {
    const {cfg} = ctx;
    const dp = cfg.dialplan;
    const dests = [{value: "", label: "— təyin edilməyib —"}, ...cfg.extensions.map(e => ({value: e.num, label: `${e.num} — ${e.name}`, sub: "daxili nömrə"})),
        ...cfg.groups.map(g => ({value: g.num, label: `${g.num} — ${g.name}`, sub: "zəng qrupu"}))];
    const withIvr = dp.ivr ? [...dests, {value: dp.ivr.num, label: `${dp.ivr.num} — Səsli menyu`, sub: "IVR"}] : dests;
    const errEl = h("p", {class: "itl-ep-note is-err", role: "alert", hidden: true});
    const apply = patch => {
        const res = validateDialplan(cfg, patch);
        errEl.hidden = res.ok;
        if (!res.ok) { errEl.textContent = res.error; return false; }
        ctx.edit(c => { c.dialplan = res.value; });
        return true;
    };
    const prefix = field("Şəhərə çıxış prefiksi", {value: dp.outPrefix, mono: true, width: "s", maxLength: 2, hint: "məs. 9 → 9 012 555 01 01"});
    const ring = field("Zəng müddəti (saniyə)", {value: String(dp.ringSec), mono: true, width: "s", maxLength: 3, hint: "cavab verilməsə zəng kəsilir"});
    const commit = () => apply({outPrefix: prefix.value(), ringSec: Number(ring.value())});
    for (const x of [prefix, ring]) { x.input.addEventListener("change", commit); }
    const row = (label, control, hint) => h("div", {class: "itl-ep-field"}, h("span", {class: "itl-ep-label"}, label), control, hint && h("small", {class: "itl-ep-field-hint"}, hint));
    el.append(h("h3", {}, "Yığım planı"), errEl, h("div", {class: "itl-ep-formgrid"},
        row("Operator (0 yığılanda)", listbox(dests, dp.operator, v => apply({operator: v}), {label: "Operator"}).el, "0 yığan abunəçi bu nömrəyə düşür"),
        row("Şəhərdən gələn zənglər", listbox(withIvr, dp.inbound, v => apply({inbound: v}), {label: "Gələn zənglər"}).el, "boşdursa operatora gedir"),
        prefix.el, ring.el),
    toggle("Səsli poçt", dp.voicemail, v => apply({voicemail: v}), {hint: "cavab verilməyən daxili zənglər mesaj buraxır (*97 ilə dinlənir)"}).el);

    const ivrOn = toggle("Səsli menyu (IVR)", !!dp.ivr, v => apply({ivr: v ? {num: "700", greeting: "Xoş gəlmisiniz. Satış üçün 1, dəstək üçün 2 basın.", options: {}} : null, inbound: !v && dp.inbound === dp.ivr?.num ? "" : dp.inbound}),
        {hint: "zəng edənə səsli salam və düymə ilə seçim təklif edir"});
    el.append(h("h3", {}, "Səsli menyu"), ivrOn.el);
    if (dp.ivr) {
        const num = field("Menyunun nömrəsi", {value: dp.ivr.num, mono: true, width: "s", maxLength: 6});
        const greet = field("Salamlama mətni", {value: dp.ivr.greeting});
        const push = patch => apply({ivr: {...dp.ivr, num: num.value(), greeting: greet.value(), ...patch}});
        num.input.addEventListener("change", () => push({}));
        greet.input.addEventListener("change", () => push({}));
        el.append(h("div", {class: "itl-ep-card"}, h("div", {class: "itl-ep-formgrid"}, num.el, greet.el,
            ["1", "2", "3", "0"].map(key => row(`Düymə ${key}`, listbox(dests, dp.ivr.options?.[key] || "", v => push({options: {...dp.ivr.options, [key]: v}}), {label: `Düymə ${key}`}).el)))));
    }
    el.append(h("h3", {}, "Xidmət kodları"), table(["Kod", "Xidmət", "İzah"], [...Object.entries(SERVICE_CODES).map(([code, s]) => [h("b", {class: "is-mono"}, code), s.title, s.detail]),
        [h("b", {class: "is-mono"}, "0"), "Operator", dp.operator ? `→ ${dp.operator}` : "təyin edilməyib"], [h("b", {class: "is-mono"}, `${dp.outPrefix} + nömrə`), "Şəhər xətti", "FXO trunk ilə xarici zəng"]]));
}

export function viewCdr(el, ctx) {
    const {status: st, lab} = ctx;
    const base = clockOf({clock: 0});
    const at = t => { const c = clockOf({clock: t}); return `${c.time}:${c.sec}`; };
    el.append(h("div", {class: "itl-ep-sechead"}, h("h3", {}, `Zəng jurnalı (CDR) — ${base.date}`),
        btn("Təmizlə", () => lab.voice.pbx.clearCdr(ctx.dev.id), {kind: "ghost", small: true, icon: "trash", disabled: !st.cdr.length})));
    const kind = r => (r === "answered" ? "ok" : r === "busy" || r === "no-answer" || r === "cancelled" || r === "transferred" || r === "voicemail" ? "warn" : "err");
    el.append(table(["Vaxt", "Kimdən", "Kimə", "Müddət", "Nəticə"], st.cdr.map(r => [h("span", {class: "is-mono"}, at(r.t)), h("span", {class: "is-mono"}, r.from || "—"), h("span", {class: "is-mono"}, r.to),
        r.dur ? mmss(r.dur) : "—", badge(RESULT_TEXT[r.result] || r.result, kind(r.result))]), {empty: "Jurnal boşdur — hələ zəng edilməyib.", cls: "is-dense"}));
}
