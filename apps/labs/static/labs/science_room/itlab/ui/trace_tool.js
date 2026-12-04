// İT laboratoriyası — «Paket izi» aləti: mənbə + hədəf seçilir (siyahıdan, topologiyada kliklə və ya IP yazmaqla),
// Ping/Traceroute göndərilir, zərf topologiyada hop-hop hərəkət edir, cədvəldə hər hopun OSI qatı və AZ izahı görünür.
// «Simulyasiya rejimi»: paket addım-addım (Əvvəlki/Növbəti) izlənir. Başqa alətlərin paketləri (lab "packet") də göstərilir.
import {h, clear, disposer} from "./dom.js";
import {glyph} from "./icons.js";
import {picker, chips} from "./windows_dialogs.js";
import {hopsTable, resultBanner, reasonText} from "./trace_hops.js";

const NO_SOURCE = new Set(["patchpanel", "wallport", "pdu", "kvm", "pstn"]);

export function createTraceTool(ui, el, {show}) {
    const lab = ui.lab, d = disposer();
    let src = null, kind = "ping", last = null, step = -1, timer = null, lastPkt = 0;
    const out = h("div", {class: "itl-trace-out"});
    const stepper = h("div", {class: "itl-trace-steps", hidden: true});
    const note = h("span", {class: "itl-trace-note", role: "status"});
    const dstInput = h("input", {class: "itl-input", type: "text", placeholder: "IP, ad və ya cihaz: 192.168.10.1, www.example.az, PC2", "aria-label": "Hədəf", autocomplete: "off", spellcheck: "false",
        onKeydown: ev => { if (ev.key === "Enter") { ev.preventDefault(); run(); } }});
    const devOptions = () => Object.values(lab.world.devices).filter(dv => !NO_SOURCE.has(dv.kind))
        .sort((a, b) => a.name.localeCompare(b.name, "az", {numeric: true})).map(dv => ({value: dv.id, label: dv.name, sub: lab.model(dv)?.line || dv.kind}));
    const srcPick = picker(ui.dialogs, {options: devOptions, value: src, placeholder: "Mənbə cihazı…", label: "Mənbə cihazı", search: true, onChange: v => { src = v; note.textContent = ""; }});
    const kindChips = chips([{value: "ping", label: "Ping", title: "ICMP echo: cavab qayıdırmı?"}, {value: "trace", label: "Traceroute", title: "Yol üzərindəki marşrutlaşdırıcılar"}], kind, v => { kind = v; }, {label: "Alət"});
    const simBtn = h("button", {type: "button", class: "itl-chip", onClick: () => ui.setSim(!ui.sim), title: "Simulyasiya rejimi: paketi addım-addım izləyin"}, glyph("next", {size: 13}), "Addım-addım");
    const pickBtn = (label, cb) => h("button", {type: "button", class: "itl-iconbtn", "aria-label": label, title: label, onClick: async () => { const id = await ui.pickDevice(label); if (id) cb(id); }}, glyph("target"));

    el.append(
        h("div", {class: "itl-trace-form"},
            h("div", {class: "itl-field"}, h("span", {}, "Mənbə"), h("div", {class: "itl-field-row"}, srcPick.el, pickBtn("Mənbəni topologiyada seçin", id => { src = id; srcPick.set(id); }))),
            h("div", {class: "itl-field is-grow"}, h("span", {}, "Hədəf"), h("div", {class: "itl-field-row"}, dstInput, pickBtn("Hədəfi topologiyada seçin", id => { dstInput.value = lab.dev(id)?.name || id; }))),
            h("div", {class: "itl-field"}, h("span", {}, "Alət"), kindChips.el),
            h("div", {class: "itl-field"}, h("span", {}, " "), h("div", {class: "itl-field-row"},
                h("button", {type: "button", class: "itl-btn is-primary", onClick: run}, glyph("envelope", {size: 15}), "Göndər"), simBtn))),
        h("div", {class: "itl-trace-bar"}, stepper, note), out);

    function resolveTarget(text) {
        const needle = text.toLocaleLowerCase("az");
        const dev = Object.values(lab.world.devices).find(dv => dv.id === text || dv.name.toLocaleLowerCase("az") === needle);
        return dev ? dev.id : text;
    }

    function buildPath(source, hops) {
        const path = [], idx = [];
        const push = id => { if (id && lab.dev(id) && path[path.length - 1] !== id) path.push(id); };
        push(source);
        for (const hop of hops || []) { push(hop.dev); idx.push(Math.max(0, path.length - 1)); }
        return {path, idx};
    }

    function setResult(next) {
        stopPlay();
        last = next;
        if (last && last.kind === "ping") Object.assign(last, buildPath(last.src, last.result?.hops));
        step = -1;
    }

    function run() {
        if (!lab.engine?.ping) { note.textContent = "Şəbəkə mühərriki hələ yüklənməyib."; return; }
        if (!src || !lab.dev(src)) { note.textContent = "Əvvəl mənbə cihazını seçin."; srcPick.el.focus(); return; }
        const text = dstInput.value.trim();
        if (!text) { note.textContent = "Hədəfi yazın: IP ünvanı, ad və ya cihaz."; dstInput.focus(); return; }
        const target = resolveTarget(text);
        if (target === src) { note.textContent = "Mənbə və hədəf eyni cihazdır."; return; }
        let result = null;
        ui.muted++;
        try { result = kind === "ping" ? lab.engine.ping(src, target, {count: ui.sim ? 1 : 4, quiet: true}) : lab.engine.traceroute(src, target, {quiet: true}); }
        catch (err) { console.error(err); note.textContent = "İz alınmadı: " + String(err?.message || err); }
        finally { ui.muted--; }
        if (!result) return;
        note.textContent = "";
        ui.flag("trace");
        if (kind === "ping" && result.ok) ui.flag("ping-ok");
        lab.log(`${kind === "ping" ? "Ping" : "Traceroute"} ${lab.dev(src).name} → ${text}: ${result.ok ? "uğurlu" : reasonText(result.reason) || "uğursuz"}`, {level: result.ok ? "info" : "warn", dev: src});
        setResult({kind, src, dst: text, result});
        present();
    }

    function present() {
        render();
        if (!last || last.kind !== "ping" || !last.path?.length) return;
        if (ui.currentView() !== "topology") ui.showView("topology");
        setTimeout(() => {
            if (!ui.topology || !last) return;
            if (ui.sim) goStep(0);
            else { ui.topology.clearStep(); ui.topology.animate(last.path, {ok: !!last.result.ok}); }
        }, 30);
    }

    function goStep(i) {
        if (!last?.result?.hops?.length) return;
        step = Math.max(0, Math.min(last.result.hops.length - 1, i));
        const isLast = step === last.result.hops.length - 1;
        ui.topology?.showStep(last.path, last.idx[step], {ok: !isLast || !!last.result.ok});
        render();
        out.querySelector(`[data-hop="${step}"]`)?.scrollIntoView?.({block: "nearest"});
    }
    function stopPlay() { if (timer) { clearInterval(timer); timer = null; } }
    function play() {
        if (timer) { stopPlay(); render(); return; }
        if (!last?.result?.hops?.length) return;
        if (step >= last.result.hops.length - 1) goStep(0);
        timer = setInterval(() => { if (!last || step >= last.result.hops.length - 1) { stopPlay(); render(); } else goStep(step + 1); }, 1100);
        render();
    }

    function renderStepper() {
        clear(stepper);
        const hops = last?.kind === "ping" ? last.result?.hops || [] : [];
        stepper.hidden = !ui.sim || !hops.length;
        if (stepper.hidden) return;
        const btn = (icon, label, fn, disabled) => h("button", {type: "button", class: "itl-btn is-small", disabled: disabled ? true : null, onClick: fn}, glyph(icon, {size: 13}), label);
        stepper.append(btn("prev", "Əvvəlki", () => { stopPlay(); goStep(step - 1); }, step <= 0),
            h("span", {class: "itl-mono"}, `addım ${Math.max(1, step + 1)} / ${hops.length}`),
            btn("next", "Növbəti", () => { stopPlay(); goStep(step + 1); }, step >= hops.length - 1),
            btn(timer ? "stop" : "play", timer ? "Dayandır" : "Oynat", play));
    }

    function tracerouteTable(result) {
        const rows = (result.hops || []).map(hp => h("tr", {class: hp.timeout ? "is-bad" : ""}, h("td", {class: "itl-hop-n"}, String(hp.n)),
            h("td", {}, hp.timeout ? "* * *" : h("strong", {}, hp.name || "")), h("td", {class: "itl-mono"}, hp.timeout ? "cavab yoxdur" : hp.ip || ""), h("td", {class: "itl-mono"}, hp.timeout ? "" : `${Math.round(hp.rtt ?? 0)} ms`)));
        return h("div", {class: "itl-tablewrap"}, h("table", {class: "itl-table itl-hops"},
            h("thead", {}, h("tr", {}, ["#", "Marşrutlaşdırıcı", "Ünvan", "Gecikmə"].map(t => h("th", {scope: "col"}, t)))), h("tbody", {}, rows)));
    }

    function render() {
        simBtn.classList.toggle("is-on", !!ui.sim);
        simBtn.setAttribute("aria-pressed", String(!!ui.sim));
        srcPick.refresh();
        renderStepper();
        clear(out);
        if (!last) {
            out.append(h("p", {class: "itl-empty"}, lab.engine?.ping
                ? "Mənbə və hədəfi seçib «Göndər» basın — paketin hər cihazda nə baş verdiyini görəcəksiniz. Cihazların öz konsolundan göndərilən ping-lər də burada görünür."
                : "Şəbəkə mühərriki yüklənməyib."));
            return;
        }
        const title = `${lab.dev(last.src)?.name || last.src} → ${last.dst}`;
        if (last.kind === "ping") {
            out.append(resultBanner(last.result, {title: `${title}: ${last.result.ok ? "çatdı" : "çatmadı" + (last.result.reason && last.result.reason !== "ok" ? " — " + reasonText(last.result.reason) : "")}`}));
            out.append(hopsTable(ui, last.result.hops, {active: ui.sim ? step : -1, onPick: i => { stopPlay(); if (!ui.sim) ui.setSim(true); if (ui.currentView() !== "topology") ui.showView("topology"); setTimeout(() => goStep(i), 30); }}));
        } else {
            out.append(resultBanner(last.result, {title: `Traceroute ${title}: ${last.result.ok ? "hədəfə çatdı" : "yarıda kəsildi" + (last.result.reason ? " — " + reasonText(last.result.reason) : "")}`}));
            out.append(tracerouteTable(last.result));
        }
    }

    d.add(lab.on("packet", trace => {
        if (ui.muted || ui.runner?.busy || !trace || !Array.isArray(trace.hops)) return;
        const now = typeof performance !== "undefined" ? performance.now() : 0;
        if (now - lastPkt < 350) return;
        lastPkt = now;
        const source = trace.src || trace.from || trace.hops[0]?.dev;
        if (!source || !lab.dev(source)) return;
        if (ui.sim) { setResult({kind: "ping", src: source, dst: String(trace.dst || trace.to || trace.hops[trace.hops.length - 1]?.name || ""), result: trace}); show(); present(); }
        else ui.topology?.animate(buildPath(source, trace.hops).path, {ok: trace.ok !== false});
    }));
    d.add(ui.on("trace-source", ({dev}) => { src = dev; srcPick.set(dev); show(); dstInput.focus(); }));
    d.add(ui.on("trace-pair", ({from, to}) => { if (!from || !to) return; src = from; srcPick.set(from); dstInput.value = lab.dev(to)?.name || to; kind = "ping"; kindChips.set("ping"); show(); run(); }));
    d.add(ui.on("trace-result", ({from, to, result}) => { src = from; srcPick.set(from); dstInput.value = lab.dev(to)?.name || String(to); setResult({kind: "ping", src: from, dst: dstInput.value, result}); show(); render(); }));
    d.add(ui.on("mode", () => { if (!ui.sim) { stopPlay(); step = -1; ui.topology?.clearStep(); } else if (last?.kind === "ping" && ui.topology) goStep(0); render(); }));
    render();

    return {
        refresh() { if (last && !lab.dev(last.src)) setResult(null); if (src && !lab.dev(src)) { src = null; srcPick.set(null); } srcPick.refresh(); },
        run, setSource(id) { src = id; srcPick.set(id); }, setTarget(text) { dstInput.value = text; },
        dispose() { stopPlay(); d.dispose(); },
    };
}
