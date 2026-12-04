// İT laboratoriyası — ssenari icraçısı (DOM yoxdur): dünyanın qurulması, tapşırıqların yoxlanması,
// saxlama paketinin yığılması/bərpası, rəf inventarı və cihaz adları. app.js və testlər bunu işlədir.
export const SAVE_VERSION = 1;
export const SAVE_SOFT_LIMIT = 200 * 1024;      // server 256 KB-dan böyüyünü rədd edir — ehtiyatla 200 KB

export const TRACKS = {
    datacenter: "Data mərkəzi", network: "Şəbəkə", server: "Server", voice: "Telefoniya", security: "Təhlükəsizlik", troubleshoot: "Nasazlıq axtarışı",
};
export const LEVELS = {1: "Başlanğıc", 2: "Orta", 3: "İrəli", 4: "Ekspert"};

const NAME_PREFIX = {
    router: "R", switch: "SW", l3switch: "CORE", firewall: "FW", server: "SRV", vm: "VM", nas: "NAS", pbx: "ATS", patchpanel: "PP", pdu: "PDU", ups: "UPS",
    pc: "PC", laptop: "NB", phone: "TEL", ap: "AP", printer: "PRN", isp: "ISP", pstn: "PSTN", kvm: "KVM", wallport: "WP",
};

/** Yeni cihaz üçün boş ad: SW1, SW2, PC1 … */
export function autoName(lab, kind) {
    const prefix = NAME_PREFIX[kind] || "DEV";
    const used = new Set(Object.values(lab.world.devices).flatMap(d => [d.name, d.cfg?.hostname]));
    for (let n = 1; n < 500; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`;
    return `${prefix}${lab.world.seq}`;
}

/** Ssenarinin ilkin dünyasını qurur (mövcud dünya atılır). Uğursuz build() istisnası yuxarı ötürülür. */
export function buildWorld(lab, scenario) {
    lab.scenario = scenario;
    lab.flags = {};
    lab.load({v: 1});
    lab.world.log.length = 0;
    if (typeof scenario.build === "function") scenario.build(lab);
    lab.physical?.recompute?.();
    lab.nos?.saveAll?.();                          // qurulmuş konfiqurasiya startup-config sayılır (qida kəsilsə itməsin)
    lab.changed("build");
    return baselineOf(lab);
}

/** build()-dən sonrakı model sayları — rəfdən götürülənləri ayırmaq üçün. */
export function baselineOf(lab) {
    const base = {};
    for (const dev of Object.values(lab.world.devices)) base[dev.model] = (base[dev.model] || 0) + 1;
    return base;
}

/** Rəf: [{model, spec, count (Infinity = limitsiz), left}] — ssenarinin `inventory`-sinə görə. */
export function inventory(lab, scenario, baseline = {}) {
    const inv = scenario?.inventory;
    const now = baselineOf(lab);
    const rows = [];
    const push = (model, count) => {
        const spec = lab.models[model];
        if (!spec || spec.kind === "vm") return;                      // VM hipervizorda yaradılır, rəfdə olmur
        const used = Math.max(0, (now[model] || 0) - (baseline[model] || 0));
        rows.push({model, spec, count, left: count === Infinity ? Infinity : Math.max(0, count - used)});
    };
    if (inv === "all" || inv === undefined) for (const key of Object.keys(lab.models)) push(key, Infinity);
    else for (const item of Array.isArray(inv) ? inv : []) push(item.model, item.count ?? 1);
    return rows;
}

/**
 * Tapşırıq vəziyyətləri. onComplete(taskId) yalnız yoxlama ilk dəfə doğru olanda (və əvvəl tamamlanmayıbsa) çağırılır.
 * state(id) → {ok (indi), ever (nə vaxtsa), detail}
 */
export function createTaskRunner(lab, scenario, {completed = [], onComplete, onUpdate} = {}) {
    const tasks = Array.isArray(scenario?.tasks) ? scenario.tasks : [];
    const ever = new Set(completed.filter(id => tasks.some(t => t.id === id)));
    const now = new Map();
    let busy = false;

    function evaluate() {
        if (busy) return false;
        busy = true;
        let changed = false;
        try {
            for (const task of tasks) {
                let res;
                try { res = lab.checks.run(task.check); } catch (err) { res = {ok: false, detail: String(err?.message || err)}; }
                const ok = !!res?.ok;
                const prev = now.get(task.id);
                if (!prev || prev.ok !== ok || prev.detail !== (res?.detail || "")) changed = true;
                now.set(task.id, {ok, detail: res?.detail || "", extra: res});
                if (ok && !ever.has(task.id)) {
                    ever.add(task.id);
                    changed = true;
                    try { onComplete?.(task.id, task); } catch (err) { console.error(err); }
                }
            }
        } finally { busy = false; }
        if (changed) { try { onUpdate?.(); } catch (err) { console.error(err); } }
        return changed;
    }

    return {
        tasks, evaluate,
        get busy() { return busy; },
        state(id) { const s = now.get(id); return {ok: !!s?.ok, ever: ever.has(id), detail: s?.detail || "", extra: s?.extra || null}; },
        doneNow() { return tasks.filter(t => now.get(t.id)?.ok).length; },
        doneEver() { return tasks.filter(t => ever.has(t.id)).length; },
        allNow() { return tasks.length > 0 && tasks.every(t => now.get(t.id)?.ok); },
        completed() { return [...ever]; },
    };
}

export function freshUiState() {
    return {
        view: null, briefSeen: false, positions: {topo: null}, windows: {}, lastTab: {}, openWindows: [],
        hintsUsed: {}, solutionSeen: false, notes: "", flags: {}, completed: [], baseline: {}, annotations: [], locked: [], sel: null,
        panels: {shelf: true, side: true, dock: true}, dockTab: "log", sideTab: "tasks", ticket: {cause: null, closed: false}, topo: {grid: true, labels: true, power: false, manual: false},
    };
}

/** Saxlama paketi: {v, world, ui}. 200 KB-dan böyükdürsə əvvəl jurnal, sonra annotasiyalar atılır. */
export function packSave(lab, uiState) {
    const pack = {v: SAVE_VERSION, world: lab.save(), ui: {...structuredClone(uiState), flags: {...(lab.flags || {})}}};
    const size = () => JSON.stringify(pack).length;
    if (size() > SAVE_SOFT_LIMIT) pack.world.log = [];
    if (size() > SAVE_SOFT_LIMIT) { pack.ui.annotations = []; pack.ui.windows = {}; pack.ui.notes = String(pack.ui.notes || "").slice(0, 2000); }
    return pack;
}

/**
 * Saxlanmış işi bərpa edir. Uğursuzdursa (köhnə/korlanmış paket) false qaytarır — çağıran təzə build() edir.
 * Uğurludursa `uiState` saxlanmış dəyərlərlə doldurulur.
 */
export function restoreSave(lab, scenario, saved, uiState) {
    if (!saved || typeof saved !== "object" || saved.v !== SAVE_VERSION || !saved.world) return false;
    let ok = false;
    try { ok = lab.load(structuredClone(saved.world)); } catch (err) { console.error(err); ok = false; }
    if (!ok) return false;
    lab.scenario = scenario;
    const src = saved.ui && typeof saved.ui === "object" ? saved.ui : {};
    const fresh = freshUiState();
    for (const key of Object.keys(fresh)) {
        const v = src[key];
        if (v === undefined || v === null) continue;
        if (Array.isArray(fresh[key]) !== Array.isArray(v)) continue;
        if (typeof fresh[key] === "object" && fresh[key] !== null && !Array.isArray(fresh[key])) uiState[key] = {...fresh[key], ...structuredClone(v)};
        else if (fresh[key] === null || typeof v === typeof fresh[key]) uiState[key] = structuredClone(v);
    }
    lab.flags = {...(src.flags && typeof src.flags === "object" ? src.flags : {})};
    try { lab.physical?.recompute?.(); } catch (err) { console.error(err); }
    return true;
}

/** Ssenari → science-room təcrübə meta-məlumatı (mount-suz hissə; app.js mount əlavə edir). */
export function experimentMeta(scenario) {
    return {
        id: scenario.id, title: scenario.title, goal: scenario.goal,
        tasks: (scenario.tasks || []).map(t => ({id: t.id, text: t.text})),
        renderer: "dom", layout: "wide", exports: false,
    };
}

/** Ssenari formatının yoxlanması (§6.5) — xətaların siyahısı (boşdursa düzgündür). */
export function validateScenario(sc) {
    const errors = [];
    const need = (cond, msg) => { if (!cond) errors.push(msg); };
    need(sc && typeof sc === "object", "ssenari obyekt deyil");
    if (!sc) return errors;
    need(/^it_[a-z0-9_]+$/.test(sc.id || ""), `id uyğun deyil: ${sc.id}`);
    need(typeof sc.title === "string" && sc.title.length > 3, "title");
    need(typeof sc.goal === "string" && sc.goal.length > 10, "goal");
    need([1, 2, 3, 4].includes(sc.level), "level 1–4");
    need(Object.keys(TRACKS).includes(sc.track), `track: ${sc.track}`);
    need(["build", "ticket", "sandbox"].includes(sc.mode), `mode: ${sc.mode}`);
    need(Array.isArray(sc.brief) && sc.brief.length > 0, "brief");
    need(sc.inventory === "all" || Array.isArray(sc.inventory), "inventory");
    need(typeof sc.build === "function" && typeof sc.solve === "function", "build/solve");
    const tasks = Array.isArray(sc.tasks) ? sc.tasks : [];
    need(tasks.length >= 4 && tasks.length <= 6, `4–6 tapşırıq olmalıdır (${tasks.length})`);
    need(new Set(tasks.map(t => t.id)).size === tasks.length, "tapşırıq id-ləri unikal olmalıdır");
    for (const t of tasks) {
        need(typeof t.id === "string" && /^[a-z0-9-]+$/.test(t.id), `tapşırıq id: ${t.id}`);
        need(typeof t.text === "string" && t.text.length > 8, `${t.id}: mətn`);
        need(t.check && typeof t.check.type === "string", `${t.id}: check`);
        need(Array.isArray(t.hints) && t.hints.length === 3 && t.hints.every(x => typeof x === "string" && x.length > 5), `${t.id}: 3 ipucu`);
    }
    need(sc.solution && typeof sc.solution.summary === "string" && Array.isArray(sc.solution.steps) && sc.solution.steps.length > 0, "solution");
    return errors;
}
