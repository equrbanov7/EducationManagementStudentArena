// İT laboratoriyası — «lab» fasadı: dünya + hadisələr + altsistem qeydiyyatı (DOM yoxdur, node-da işləyir).
// Hər altsistem `install(lab)` ixrac edir və özünü bura qoşur (modullar bir-birini birbaşa import ETMİR):
//   lab.registerModels / registerCables / registerSfps  — kataloq (sim/catalog.js)
//   lab.sessions.register(name, {match(dev), create(lab, dev)})  — konsol sessiyaları (CLI, Linux, PC cmd)
//   lab.checks.register(type, fn(lab, check) → {ok, detail})     — tapşırıq yoxlamaları
//   lab.onTick(fn(dt))                                           — zamanla gedən proseslər
//   lab.<ad> = {...}                                             — öz API-si (engine, physical, server, voice)
import * as W from "./world.js";

export function createLab({world} = {}) {
    const listeners = new Map();
    const tickers = [];
    const sessionKinds = [];
    const sessionCache = new Map();
    const checkTypes = new Map();

    const lab = {
        world: world || W.createWorld(),
        models: {}, cables: {}, sfps: {},

        // ── hadisələr: "change" {kind, dev?, link?, port?}, "log" {level, text, dev?}, "packet" {trace}, "tick" ──
        on(evt, fn) {
            if (!listeners.has(evt)) listeners.set(evt, new Set());
            listeners.get(evt).add(fn);
            return () => listeners.get(evt)?.delete(fn);
        },
        emit(evt, payload) {
            for (const fn of [...(listeners.get(evt) || [])]) {
                try { fn(payload); } catch (err) { console.error(err); }
            }
        },
        /** Dünyanı dəyişən HƏR əməliyyatdan sonra çağırın: rev artır, keşlər köhnəlir, UI yenilənir. */
        changed(kind = "world", extra = {}) {
            lab.world.rev++;
            lab.emit("change", {kind, ...extra});
        },
        log(text, {level = "info", dev = null} = {}) {
            const row = {t: lab.world.clock, level, text, dev};
            lab.world.log.push(row);
            if (lab.world.log.length > 200) lab.world.log.splice(0, lab.world.log.length - 200);
            lab.emit("log", row);
        },

        // ── kataloq ──
        registerModels(models) { Object.assign(lab.models, models); },
        registerCables(cables) { Object.assign(lab.cables, cables); },
        registerSfps(sfps) { Object.assign(lab.sfps, sfps); },

        // ── qurma (ssenarilərin build()/solve() funksiyaları və UI eyni çağırışları işlədir) ──
        rack(id, opts = {}) { const r = W.addRack(lab.world, {id, ...opts}); lab.changed("rack", {rack: r.id}); return r; },
        add(modelKey, opts = {}) {
            const spec = lab.models[modelKey];
            if (!spec) throw new Error(`naməlum model: ${modelKey}`);
            const dev = W.addDevice(lab.world, spec, opts);
            lab.changed("device-add", {dev: dev.id});
            return dev;
        },
        remove(devId) {
            sessionCache.delete(devId);
            const ok = W.removeDevice(lab.world, devId);
            if (ok) lab.changed("device-remove", {dev: devId});
            return ok;
        },
        connect(a, b, cable = "cat6", opts = {}) {
            const res = W.connect(lab.world, a, b, cable, opts);
            if (res.ok) lab.changed("link-add", {link: res.link.id});
            return res;
        },
        disconnect(linkId) {
            const ok = W.disconnect(lab.world, linkId);
            if (ok) lab.changed("link-remove", {link: linkId});
            return ok;
        },
        dev(id) { return lab.world.devices[id] || null; },
        port(end) { const e = W.parseEnd(end); return W.portOf(lab.world, e.dev, e.port); },
        peer(end) { const e = W.parseEnd(end); return W.peerOf(lab.world, e.dev, e.port); },
        model(dev) { return lab.models[typeof dev === "string" ? lab.world.devices[dev]?.model : dev?.model] || null; },

        // ── konsol sessiyaları ──
        sessions: {
            register(name, kind) { sessionKinds.push({name, ...kind}); },
        },
        /** Cihazın konsol sessiyası (rejim vəziyyəti saxlanır). opts.fresh → yeni sessiya. Uyğun növ yoxdursa null. */
        cli(devId, opts = {}) {
            const dev = lab.world.devices[devId];
            if (!dev) return null;
            if (!opts.fresh && sessionCache.has(devId)) return sessionCache.get(devId);
            const kind = sessionKinds.find(k => k.match(dev));
            if (!kind) return null;
            // opts (məs. {fresh:true, via:"ssh", user}) sessiya fabrikinə ötürülür; «fresh» sessiya (uzaqdan
            // telnet/ssh) konsol sessiyasının keşini ƏVƏZ ETMİR — konsol öz rejimində qalır.
            const session = kind.create(lab, dev, opts);
            if (!opts.fresh) sessionCache.set(devId, session);
            return session;
        },
        /** Başsız icra: sətirləri cihazın konsolunda ardıcıl yerinə yetirir, hər sətrin çıxışını (mətn) qaytarır. */
        run(devId, lines) {
            const session = lab.cli(devId);
            if (!session) throw new Error(`konsol yoxdur: ${devId}`);
            return [].concat(lines).map(line => {
                const res = session.exec(line) || {};
                return (res.lines || []).map(l => (typeof l === "string" ? l : l.text)).join("\n");
            });
        },
        resetSessions() { sessionCache.clear(); },

        // ── tapşırıq yoxlamaları ──
        checks: {
            register(type, fn) { checkTypes.set(type, fn); },
            types() { return [...checkTypes.keys()]; },
            /** check = {type, ...} → {ok:boolean, detail?:string}. Naməlum növ → ok:false. */
            run(check) {
                if (!check || typeof check !== "object") return {ok: false, detail: "yoxlama yoxdur"};
                if (check.type === "all") {
                    for (const c of check.of || []) { const r = lab.checks.run(c); if (!r.ok) return r; }
                    return {ok: true};
                }
                if (check.type === "any") {
                    let last = {ok: false};
                    for (const c of check.of || []) { last = lab.checks.run(c); if (last.ok) return last; }
                    return last;
                }
                if (check.type === "not") return {ok: !lab.checks.run(check.of).ok};
                const fn = checkTypes.get(check.type);
                if (!fn) return {ok: false, detail: `naməlum yoxlama: ${check.type}`};
                try { return fn(lab, check) || {ok: false}; } catch (err) { return {ok: false, detail: String(err?.message || err)}; }
            },
        },

        // ── zaman ──
        onTick(fn) { tickers.push(fn); },
        tick(dt) {
            lab.world.clock += dt;
            for (const fn of tickers) {
                try { fn(dt); } catch (err) { console.error(err); }
            }
            lab.emit("tick", dt);
        },

        // ── saxlama ──
        save() { return W.serialize(lab.world); },
        /** Saxlanmış dünyanı yükləyir (uğursuzdursa false, dünya dəyişmir). */
        load(data) {
            const world = W.hydrate(data);
            if (!world) return false;
            lab.world = world;
            sessionCache.clear();
            lab.changed("load");
            return true;
        },
    };
    return lab;
}
