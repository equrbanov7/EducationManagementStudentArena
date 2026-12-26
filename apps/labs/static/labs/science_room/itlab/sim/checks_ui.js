// İT laboratoriyası — SHELL yoxlamaları: `fn` (ssenarinin öz funksiyası) və `visited` (telemetriya bayraqları).
// Bayraqlar dünyada yox, `lab.flags`-da saxlanır (UI saxlamasına düşür): lab.flag("cli:show").
// Konsol sessiyaları burada «dinlənir»: istifadəçi (və ya solve()) əmr icra edəndə bayraq qoyulur —
// beləliklə «konsolda show əmri icra edin» kimi tapşırıqlar başsız testdə də yoxlanıla bilir.
// `lab.flags.cmds` — icra olunmuş boş olmayan əmr sətirlərinin sayğacıdır (ssenarinin bal hesabatı üçün).
const SHOW_RE = /^\s*(do\s+)?sh(o|ow)?(\s|$)/i;
const PING_RE = /^\s*(do\s+)?ping(\s|$)/i;
const PING_OK_RE = /Success rate is (?!0 )\d+ percent|Reply from|bytes from|\b0% (packet )?loss/i;

function textOf(res) {
    return (res?.lines || []).map(l => (typeof l === "string" ? l : l?.text || "")).join("\n");
}

export function install(lab) {
    lab.flags = lab.flags && typeof lab.flags === "object" ? lab.flags : {};
    lab.scenario = lab.scenario || null;

    /** Telemetriya bayrağı: bir dəfə qoyulur; "flag" hadisəsi tapşırıqların yenidən yoxlanmasına səbəb olur. */
    lab.flag = (name, value = true) => {
        if (!name || lab.flags[name] === value) return;
        lab.flags[name] = value;
        lab.emit("flag", {name, value});
    };

    lab.checks.register("fn", (l, check) => {
        const fn = l.scenario?.fns?.[check.id];
        if (typeof fn !== "function") return {ok: false, detail: `Ssenari funksiyası tapılmadı: ${check.id}`};
        const res = fn(l, check);
        if (typeof res === "boolean") return {ok: res};
        return res && typeof res === "object" ? {...res, ok: !!res.ok} : {ok: false};
    });

    lab.checks.register("visited", (l, check) => {
        const ok = !!l.flags[check.what];
        return {ok, detail: ok ? "" : check.detail || "Bu addım hələ icra olunmayıb."};
    });

    // ── konsol sessiyalarının dinlənməsi ──
    const seen = new WeakSet();
    const origCli = lab.cli;
    lab.cli = (devId, opts) => {
        const session = origCli(devId, opts);
        if (!session || seen.has(session) || typeof session.exec !== "function") return session;
        seen.add(session);
        const exec = session.exec.bind(session);
        session.exec = line => {
            const res = exec(line);
            const text = String(line || "");
            if (text.trim()) {
                const dev = lab.world.devices[devId];
                lab.flag("cli");
                lab.flags.cmds = (Number(lab.flags.cmds) || 0) + 1;       // əmr sayğacı (bal rejimi: scenario.score); hadisə yaymır
                if (dev) lab.flag(`cli:${dev.kind}`);
                if (SHOW_RE.test(text) && textOf(res).trim()) lab.flag("cli:show");
                if (PING_RE.test(text)) { lab.flag("cli:ping"); if (PING_OK_RE.test(textOf(res))) lab.flag("ping-ok"); }
            }
            return res;
        };
        return session;
    };
}
