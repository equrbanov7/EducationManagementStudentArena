// İT laboratoriyası — kömək axınları: «Həllə bax» (addımlar + CLI blokları), «Niyə alınmır?» diaqnostikası
// (yoxlamanı icra edir, alt-şərtləri ✓/✗ sadalayır, ping üçün hop-hop izi göstərir), mətn kopyalama.
import {h} from "./dom.js";
import {glyph} from "./icons.js";
import {hopsTable, resultBanner} from "./trace_hops.js";
import {pathOfHops} from "./topology_layout.js";

export const HINT_LABELS = ["İstiqamət", "Nəyə baxmalı", "Demək olar ki, cavab"];

export function copyText(ui, text) {
    const done = () => ui.toast("Kopyalandı", "ok");
    const fallback = () => {
        const area = h("textarea", {class: "itl-sr", "aria-hidden": "true"}, text);
        ui.root.append(area);
        area.select();
        try { document.execCommand("copy"); done(); } catch { ui.toast("Kopyalamaq alınmadı — mətni əl ilə seçin.", "warn"); }
        area.remove();
    };
    try {
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, fallback);
        else fallback();
    } catch { fallback(); }
}

function codeBlock(ui, lines, label) {
    const text = [].concat(lines).join("\n");
    return h("div", {class: "itl-code"},
        h("div", {class: "itl-code-head"}, h("span", {}, label || "CLI"),
            h("button", {type: "button", class: "itl-btn is-small is-ghost", onClick: () => copyText(ui, text)}, glyph("copy", {size: 13}), "Kopyala")),
        h("pre", {tabindex: "0"}, text));
}

/** «Həllə bax»: əvvəl təsdiq, sonra addımlar. `ui.state.solutionSeen` qeyd olunur. */
export async function showSolution(ui) {
    const sol = ui.scenario.solution;
    if (!sol) { ui.toast("Bu tapşırıq üçün hazır həll yoxdur.", "warn"); return; }
    if (!ui.state.solutionSeen) {
        const hintsLeft = ui.runner.tasks.some(t => (ui.state.hintsUsed[t.id] || 0) < (t.hints || []).length && !ui.runner.state(t.id).ok);
        const ok = await ui.confirm(["Əvvəl özünüz cəhd edin — öyrənməyin ən yaxşı yolu səhvi özünüz tapmaqdır.",
            hintsLeft ? "Hələ açılmamış ipucular var: onlar cavabı vermədən istiqamət göstərir." : "Bütün ipuculardan istifadə etmisiniz.", "Həll göstərilsin?"],
        {title: "Həllə bax", ok: "Həlli göstər", cancel: hintsLeft ? "Əvvəl ipucu" : "Hələ yox"});
        if (!ok) { if (hintsLeft) ui.tasks?.nextHint(); return; }
        ui.state.solutionSeen = true;
        ui.flag("solution");
        ui.touch();
        ui.lab.log("Hazır həll açıldı.", {level: "warn"});
    }
    const steps = (sol.steps || []).map((step, i) => {
        const dev = step.dev ? ui.lab.dev(step.dev) : null;
        return h("li", {class: "itl-sol-step"},
            h("span", {class: "itl-sol-n"}, String(i + 1)),
            h("div", {},
                h("p", {}, step.text, step.dev && h("button", {type: "button", class: "itl-tag is-link", title: "Cihazı aç", disabled: dev ? null : true,
                    onClick: () => { m.close(); ui.openDevice(step.dev, step.cli ? "cli" : undefined); }}, dev?.name || step.dev)),
                step.cli && step.cli.length ? codeBlock(ui, step.cli, dev ? `${dev.name} — CLI` : "CLI") : null,
                step.note && h("p", {class: "itl-sol-note"}, glyph("info", {size: 13}), step.note)));
    });
    const m = ui.modal({title: `Həll — ${ui.scenario.title}`, wide: true, cls: "is-solution", body: [
        sol.summary && h("p", {class: "itl-sol-summary"}, sol.summary),
        h("ol", {class: "itl-sol"}, steps),
        sol.why && h("div", {class: "itl-sol-why"}, h("strong", {}, "Niyə belədir?"), h("p", {}, sol.why)),
    ], actions: [{label: "Bağla", value: null, kind: "primary", autofocus: true}]});
    ui.tasks?.refresh();
}

// ── diaqnostika ──
const nameOf = (lab, id) => lab.dev(String(id || "").split(":")[0])?.name || String(id || "");
const endOf = (lab, end) => { const [dev, port] = String(end || "").split(":"); return port ? `${nameOf(lab, dev)}:${port}` : nameOf(lab, dev); };

/** Yoxlamanın qısa AZ təsviri (alt-şərtlər siyahısı üçün). */
export function describeCheck(lab, c) {
    if (!c) return "";
    if (c.label) return c.label;
    switch (c.type) {
        case "ping": return `Ping: ${nameOf(lab, c.from)} → ${nameOf(lab, c.to)}`;
        case "tcp": return `TCP ${c.port}: ${nameOf(lab, c.from)} → ${nameOf(lab, c.to)}`;
        case "dns": return `DNS: ${nameOf(lab, c.from)} «${c.name}» adını çevirir`;
        case "dhcp": return `${nameOf(lab, c.dev)} DHCP ilə ünvan alıb`;
        case "link": return `Link qalxıb: ${endOf(lab, c.a)} ↔ ${endOf(lab, c.b)}`;
        case "cfg": return `${nameOf(lab, c.dev)}: ${String(c.path || "").replace(/^cfg\./, "")}`;
        case "port": return `${nameOf(lab, c.dev)} · ${c.port} portunun sazlaması`;
        case "vlan": return `${nameOf(lab, c.dev)}: VLAN ${c.id}${c.name ? ` «${c.name}»` : ""} mövcuddur`;
        case "route": return `${nameOf(lab, c.dev)}: ${c.to} üçün marşrut var`;
        case "noloop": return "Şəbəkədə L2 dövrəsi yoxdur";
        case "mounted": return `${nameOf(lab, c.dev)} rəfə quraşdırılıb`;
        case "powered": return `${nameOf(lab, c.dev)} qidalanır${c.redundant ? " (ehtiyatlı)" : ""}`;
        case "rackok": return "Rəf qaydaları pozulmayıb (yer, güc, hava axını)";
        case "cablekind": return `Düzgün kabel növü: ${c.cable}`;
        case "labeled": return "Kabel etiketlənib";
        case "os": return `${nameOf(lab, c.dev)}: əməliyyat sistemi ${c.state || "işləyir"}`;
        case "raid": return `${nameOf(lab, c.dev)}: RAID${c.level !== undefined ? " " + c.level : ""} massivi sağlamdır`;
        case "service": return `${nameOf(lab, c.dev)}: «${c.name}» xidməti işləyir`;
        case "vm": return `${nameOf(lab, c.host)}: virtual maşın${c.name ? " «" + c.name + "»" : ""}`;
        case "user": return `${nameOf(lab, c.dev)}: «${c.name}» istifadəçisi var`;
        case "disk": return `${nameOf(lab, c.dev)}: ${c.mount} diskində yer var`;
        case "bmc": return `${nameOf(lab, c.dev)}: BMC sazlanıb`;
        case "registered": return `${nameOf(lab, c.phone)} ATS-də qeydiyyatdan keçib`;
        case "call": return `Zəng: ${nameOf(lab, c.from)} → ${c.to}`;
        case "wifi": return `${nameOf(lab, c.dev)} «${c.ssid}» şəbəkəsinə qoşulub`;
        case "http": return `${nameOf(lab, c.from)} brauzerdə ${c.url || c.to} səhifəsini açır`;
        case "visited": return c.detail || "Addım icra olunub";
        case "fn": return "";
        case "not": return `ƏKSİ: ${describeCheck(lab, c.of)}`;
        default: return c.type;
    }
}

/** all/any ağacını yastı siyahıya açır: [{ok, label, detail, check}] */
export function explain(lab, check, out = []) {
    if (!check) return out;
    if (check.type === "all" || check.type === "any") { for (const c of check.of || []) explain(lab, c, out); return out; }
    const res = lab.checks.run(check);
    if (Array.isArray(res.items) && res.items.length) for (const item of res.items) out.push({ok: !!item.ok, label: item.text || item.label || "", detail: item.detail || "", check});
    else out.push({ok: !!res.ok, label: describeCheck(lab, check), detail: res.detail || "", check, res});
    return out;
}

function findPing(lab, check, rows) {
    for (const row of rows) {
        if (row.ok) continue;
        if (row.check?.type === "ping") return {from: row.check.from, to: row.check.to};
        if (row.res?.ping) return row.res.ping;
    }
    return null;
}

export function showDiagnosis(ui, task) {
    const lab = ui.lab;
    const total = lab.checks.run(task.check);
    const rows = explain(lab, task.check);
    ui.flag("diagnose");
    const body = [h("p", {class: "itl-diag-task"}, task.text)];
    if (total.ok) body.push(h("div", {class: "itl-result is-ok"}, glyph("check", {size: 18}), h("div", {}, h("strong", {}, "Bu tapşırıq hazırda yerinə yetirilib"), h("span", {}, "Yoxlama uğurla keçdi."))));
    else {
        body.push(h("div", {class: "itl-result is-err"}, glyph("cross", {size: 18}), h("div", {}, h("strong", {}, "Yoxlama keçmədi"),
            h("span", {}, total.detail || rows.find(r => !r.ok)?.detail || "Aşağıdakı şərtlərdən biri hələ ödənmir."))));
    }
    const listed = rows.filter(r => r.label);
    if (listed.length > 1 || (listed.length === 1 && rows.length === 1 && listed[0].check?.type !== "visited")) {
        body.push(h("ul", {class: "itl-diag-list"}, listed.map(r => h("li", {class: r.ok ? "is-ok" : "is-err"},
            h("span", {class: "itl-diag-mark"}, glyph(r.ok ? "check" : "cross", {size: 13})),
            h("div", {}, h("strong", {}, r.label), !r.ok && r.detail ? h("span", {}, r.detail) : null)))));
    }
    const ping = !total.ok && lab.engine?.ping ? findPing(lab, task.check, rows) : null;
    let trace = null;
    if (ping) {
        try { trace = lab.engine.ping(ping.from, ping.to, {count: 1, quiet: true}); } catch (err) { console.error(err); }
        if (trace) {
            body.push(h("h5", {class: "itl-side-h"}, `Paketin yolu: ${nameOf(lab, ping.from)} → ${nameOf(lab, ping.to)}`));
            body.push(resultBanner(trace));
            body.push(hopsTable(ui, trace.hops));
        }
    }
    const actions = [{label: "Bağla", value: null, kind: "primary", autofocus: true}];
    if (trace) actions.unshift({label: "Topologiyada göstər", value: "show", kind: "ghost"});
    ui.modal({title: "Niyə alınmır?", wide: !!trace, cls: "is-diag", body, actions}).done.then(v => {
        if (v !== "show") return;
        ui.showView("topology");
        setTimeout(() => ui.topology?.animate(pathOfHops(lab.world, ping.from, trace.hops), {ok: trace.ok}), 60);
        ui.emit("trace-result", {from: ping.from, to: ping.to, result: trace});
    });
}
