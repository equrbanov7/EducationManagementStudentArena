// Biznes · İkili yazılış. Kiçik ticarət firmasının ayı: hər sənədi T-hesablara debet və kredit kimi yazın (jetonu sürükləyin və ya
// hesabın sol / sağ yarısına toxunun). Tərəzi balans tənliyini göstərir. İkinci rejim — audit: təcrübəçinin jurnalındakı səhvləri tapın.
import * as M from "./biz_ledger_model.js";
import {DOC, accountAt, createScene, journalRowAt, slotOf} from "./biz_ledger_scene.js";

const int = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d);
const defaults = () => ({mode: "month", seed: 1, step: 0, wrong: 0, streak: 0, tried: false, okProfit: false, okAssets: false, aseed: 1, fixes: {}, sel: -1, runs: 0});
const HOME = {x: DOC.x + DOC.w / 2, y: DOC.y + DOC.h - 30};

export default {
    id: "biz_ledger",
    title: "İkili yazılış",
    goal: "Kiçik firmanın bir aylıq əməliyyatlarını T-hesablara debet və kredit kimi yazın, balans tənliyinin necə qorunduğunu görün, sonra başqasının jurnalındakı səhvləri auditor kimi tapın.",
    width: 1200, height: 720,
    tasks: [
        {id: "bes-yazilis", text: "Ardıcıl beş əməliyyatı ilk cəhddə düzgün yazın: debet hesabı, kredit hesabı, «Yazılışı keçir»"},
        {id: "ay-bagla", text: "Ayın 14 əməliyyatının hamısını ən çox 3 səhv cəhdlə yazın (çox səhv olsa, «Yeni ay» ilə təzədən başlayın)"},
        {id: "menfeet", text: "Ay bağlanandan sonra T-hesablardan xalis mənfəəti hesablayıb daxil edin: gəlir − bütün xərclər"},
        {id: "balans-cemi", text: "Balans hesabatını qurun: aktivlərin cəmini daxil edin (yığılmış amortizasiya avadanlığı azaldır)"},
        {id: "tek-teref", text: "«Audit» rejimi: sınaq balansını pozan tək tərəfli yazılışı tapıb düzəldin — debet və kredit dövriyyəsi bərabərləşsin"},
        {id: "audit", text: "Auditdə dörd səhvin hamısını tapıb düzəldin; düzgün yazılışa ən çox bir dəfə toxunmaq olar"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, V = createScene(kit), saved = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : null;
        const st = defaults(); if (saved) load(saved);
        let ops = M.makeMonth(st.seed), audit = M.makeAudit(st.aseed), entry = {dr: null, cr: null}, tilt = 0;
        const glow = {}, parts = fx.createParticles({z: 40}); stage.add(parts);
        function load(s) {
            st.mode = s.mode === "audit" ? "audit" : "month"; st.seed = int(s.seed, 1, 1e6, 1); st.step = int(s.step, 0, M.STEPS, 0); st.wrong = int(s.wrong, 0, 999, 0); st.streak = int(s.streak, 0, 99, 0);
            st.tried = s.tried === true; st.okProfit = s.okProfit === true; st.okAssets = s.okAssets === true; st.aseed = int(s.aseed, 1, 1e6, 1); st.sel = int(s.sel, -1, M.STEPS - 1, -1); st.runs = int(s.runs, 0, 1e6, 0);
            st.fixes = {}; if (s.fixes && typeof s.fixes === "object") for (const [k, f] of Object.entries(s.fixes).slice(0, M.STEPS)) { const i = Number(k); if (Number.isInteger(i) && i >= 0 && i < M.STEPS && f && M.isAccount(f.dr) && M.isAccount(f.cr) && f.dr !== f.cr) st.fixes[i] = {dr: f.dr, cr: f.cr}; }
        }
        const isAudit = () => st.mode === "audit";
        const ledger = () => (isAudit() ? M.auditLedger(audit, st.fixes) : ops.slice(0, st.step));
        const current = () => (isAudit() ? audit.ops[st.sel] || null : ops[st.step] || null);
        /** Yarımçıq yazılış da tərəzidə görünür: tək tərəf tərəzini əyir. */
        const preview = () => { const op = current(); return op && (entry.dr || entry.cr) ? [...ledger().filter((_, i) => !(isAudit() && i === st.sel)), {dr: entry.dr, cr: entry.cr, amt: op.amt}] : ledger(); };

        function choose(id, side) {
            if (!current()) { ctx.toast(isAudit() ? "Əvvəlcə jurnaldan bir sətir seçin." : "Ay bağlanıb. «Yeni ay» basın və ya hesabat suallarına cavab verin.", {}); return; }
            entry[side] = entry[side] === id ? null : id; const other = side === "dr" ? "cr" : "dr"; if (entry[other] === entry[side]) entry[other] = null;
            ctx.sound?.play("tick"); ctx.hint(""); sync();
        }
        function burst(id) { const s = slotOf(id); glow[id] = 1; parts.emit({x: s.x + s.w / 2, y: s.y + s.h / 2, count: 14, kind: "spark", color: "#f2c14e", speed: 150, life: 0.6, spread: 6.28, size: 3}); }
        function post() {
            const op = current();
            if (!op) { ctx.toast(isAudit() ? "Əvvəlcə jurnaldan yoxlamaq istədiyiniz sətri seçin." : "Bu ayın bütün əməliyyatları yazılıb.", {}); return; }
            if (isAudit()) return fix(op);
            const r = M.check(op, entry);
            if (!r.ok) { if (r.why !== "empty" && r.why !== "same") { st.wrong++; st.streak = 0; st.tried = true; stage.shake?.(4, 0.3); ctx.changed(); } ctx.sound?.play("error", {volume: 0.5}); ctx.toast(M.hint(r.why), {kind: "warn"}); sync(); return; }
            if (!st.tried) st.streak++; st.tried = false; st.step++; burst(op.dr); burst(op.cr); entry = {dr: null, cr: null}; ctx.sound?.play("clink");
            ctx.toast(M.explain(op), {kind: "ok", duration: 5200}); ctx.announce(`${op.n} nömrəli əməliyyat yazıldı`);
            if (st.streak >= 5) ctx.complete?.("bes-yazilis");
            if (st.step === M.STEPS) {
                if (st.wrong <= 3) { ctx.complete?.("ay-bagla"); ctx.sound?.play("ding"); }
                else ctx.toast(`Ay bağlandı, amma ${st.wrong} səhv cəhd oldu. «Yeni ay» ilə bir də sınayın.`, {});
            }
            sync(); ctx.changed();
        }
        function fix(op) {
            if (!M.isAccount(entry.dr) || !M.isAccount(entry.cr)) { ctx.toast(M.hint("empty"), {kind: "warn"}); return; }
            const i = st.sel, wasError = i in audit.errors; st.fixes[i] = {dr: entry.dr, cr: entry.cr}; entry = {dr: null, cr: null};
            const right = st.fixes[i].dr === op.dr && st.fixes[i].cr === op.cr, sc = M.auditScore(audit, st.fixes);
            burst(st.fixes[i].dr); burst(st.fixes[i].cr);
            if (!wasError) { ctx.sound?.play("error", {volume: 0.5}); ctx.toast(right ? "Bu yazılış onsuz da düz idi: yanlış həyəcan sayıldı." : "Bu yazılış düz idi, indi isə pozuldu. Sənədə uyğun yenidən yazın.", {kind: "warn"}); }
            else if (right) { ctx.sound?.play("clink"); ctx.toast(`Tapdınız: ${M.ERROR_KINDS[audit.errors[i]]}. ${M.explain(op)}`, {kind: "ok", duration: 5200}); }
            else ctx.toast("Yazılış dəyişdi, amma hələ sənədə uyğun deyil.", {kind: "warn"});
            if (sc.oneSidedFixed) ctx.complete?.("tek-teref");
            if (sc.done && sc.alarms <= 1) { ctx.complete?.("audit"); ctx.sound?.play("ding"); }
            else if (sc.done) ctx.toast("Bütün səhvlər düzəldi, amma düzgün yazılışlara birdən çox toxundunuz. «Yeni audit» ilə bir də sınayın.", {});
            sync(); ctx.changed();
        }
        function select(i) { if (!isAudit() || i < 0 || i >= M.STEPS) return; st.sel = i; entry = {dr: null, cr: null}; ctx.sound?.play("click"); ctx.hint(""); sync(); ctx.changed(); }
        function fresh() {
            entry = {dr: null, cr: null}; st.runs++;
            if (isAudit()) { st.aseed = 1 + st.runs; st.fixes = {}; st.sel = -1; audit = M.makeAudit(st.aseed); ctx.toast("Yeni jurnal: səhvlər başqa yerdədir.", {}); }
            else { st.seed = 1 + st.runs; Object.assign(st, {step: 0, wrong: 0, streak: 0, tried: false, okProfit: false, okAssets: false}); ops = M.makeMonth(st.seed); ctx.toast("Yeni ay: əməliyyatlar eynidir, məbləğlər başqadır.", {}); }
            sync(); ctx.changed();
        }
        function setMode(m) { st.mode = m; entry = {dr: null, cr: null}; ctx.hint(m === "audit" ? "Jurnalda sətrə toxunun, sənədlə tutuşdurun; səhvdirsə, düzgün debet və krediti seçib «Düzəlişi yaz» basın." : ""); sync(); ctx.changed(); }
        function answer(kind, text) {
            const box = kind === "profit" ? profitI : assetsI, v = M.parseMoney(text);
            if (st.step < M.STEPS) { box.message("Əvvəlcə ayın bütün əməliyyatlarını yazın.", "error"); return; }
            if (!Number.isFinite(v)) { box.message("Yalnız rəqəm yazın, məsələn 1250.", "error"); return; }
            const t = M.totals(ops), truth = kind === "profit" ? t.profit : t.assets;
            if (!M.sameMoney(v, truth)) { ctx.sound?.play("error", {volume: 0.5}); box.message(kind === "profit" ? "Uyğun gəlmir. Gəlir hesabının qalığından beş xərc hesabının qalığını çıxın." : "Uyğun gəlmir. Aktiv hesablarının qalıqlarını toplayın, yığılmış amortizasiyanı çıxın.", "error"); return; }
            if (kind === "profit") { st.okProfit = true; ctx.complete?.("menfeet"); } else { st.okAssets = true; ctx.complete?.("balans-cemi"); }
            ctx.sound?.play("ding"); box.message("Düzdür.", "ok"); sync(); ctx.changed();
        }

        // ── səhnə ─────────────────────────────────────────────────
        stage.on("update", (dt, real) => {
            const want = -fx.clamp(M.totals(preview()).gap / 9000, -0.16, 0.16); tilt += (want - tilt) * Math.min(1, (real || dt) * 5);
            for (const k of Object.keys(glow)) { glow[k] -= (real || dt) * 1.1; if (glow[k] <= 0) delete glow[k]; }
        });
        stage.on("background", g => {
            const t = stage.time, led = ledger(), b = M.balances(led), op = current(), tot = M.totals(preview());
            const hover = stage.dragging === coin ? accountAt(coin) : null;
            V.desk(g, stage.W, stage.H);
            V.doc(g, op, isAudit() ? (op ? `Sənəd № ${op.n}` : "Sənəd: sətir seçin") : `Sənəd № ${Math.min(st.step + 1, M.STEPS)} / ${M.STEPS}`,
                isAudit() ? "Jurnaldakı sətrə toxunun — onun sənədi burada açılacaq. Yazılışı sənədlə tutuşdurun." : "Ayın bütün əməliyyatları yazılıb. Hesabat suallarına cavab verin.");
            V.builder(g, entry);
            const rows = isAudit() ? led.map(e => ({...e, mark: e.fixed ? "fixed" : ""})) : [...led.map(e => ({...e, mark: "ok"})), ...(op ? [{n: op.n, mark: "now"}] : [])];
            V.journal(g, rows, isAudit() ? st.sel : st.step, isAudit() ? "Təcrübəçinin jurnalı" : "Jurnal: yazılmış əməliyyatlar");
            for (const a of M.ACCOUNTS) {
                const pick = hover?.id === a.id ? hover.side : entry.dr === a.id ? "dr" : entry.cr === a.id ? "cr" : null;
                V.tacc(g, a, b[a.id], pick, glow[a.id] || 0, b[a.id].bal < 0);
            }
            V.legend(g); V.scale(g, tot, tilt, isAudit() || st.okAssets, t);
        });
        stage.add({z: 2, hit: p => !!accountAt(p), onClick(p) { const a = accountAt(p); if (a) choose(a.id, a.side); }});
        stage.add({z: 2, hit: p => isAudit() && journalRowAt(p) >= 0 && journalRowAt(p) < M.STEPS, onClick(p) { select(journalRowAt(p)); }});
        const coin = stage.add({
            x: HOME.x, y: HOME.y, z: 30, draggable: true, cursor: "grab",
            hit(p) { return !!current() && Math.abs(p.x - this.x) < 50 && Math.abs(p.y - this.y) < 22; },
            draw(g, _s, state) { const op = current(); if (op) V.coin(g, this.x, this.y, op.amt, state?.dragging); },
            onDrop(q) { const a = accountAt(q); if (a) choose(a.id, a.side); return false; },
        });

        // ── panel ─────────────────────────────────────────────────
        const read = ctx.side.section("Ölçmələr").readouts([
            {id: "step", label: "Əməliyyat", color: "#3b82c4"}, {id: "wrong", label: "Səhv cəhd", color: "#d4573e"}, {id: "streak", label: "Səhvsiz ardıcıl", color: "#3f9b6c"},
            {id: "turn", label: "Debet və kredit dövriyyəsi", color: "#8b5fbf"}, {id: "profit", label: "Xalis mənfəət", color: "#3f9b6c"}, {id: "assets", label: "Aktivlərin cəmi", color: "#3b82c4"},
        ]);
        const run = ctx.side.section("Yazılış");
        const modeC = run.chips({label: "Rejim", value: st.mode, options: [{value: "month", label: "Ayın əməliyyatları"}, {value: "audit", label: "Audit"}], onChange: setMode});
        const docN = run.note("");
        const rowS = run.slider({label: "Jurnal sətri", min: 1, max: M.STEPS, step: 1, value: Math.max(1, st.sel + 1), digits: 0, onInput: v => select(v - 1)});
        const opts = M.ACCOUNTS.map(a => ({value: a.id, label: a.short, color: M.TYPES[a.type].color, title: a.name}));
        const drC = run.chips({label: "Debet hesabı", value: null, options: opts, onChange: v => { entry.dr = null; choose(v, "dr"); }});
        const crC = run.chips({label: "Kredit hesabı", value: null, options: opts, onChange: v => { entry.cr = null; choose(v, "cr"); }});
        const rr = run.row(), postB = rr.button({label: "Yazılışı keçir", kind: "primary", onClick: post}); rr.button({label: "Təmizlə", onClick: () => { entry = {dr: null, cr: null}; sync(); }});
        const newB = run.button({label: "Yeni ay", onClick: fresh});
        const rep = ctx.side.section("Hesabat");
        const profitI = rep.input({label: "Ayın xalis mənfəəti, ₼", placeholder: "məsələn 1250", submitLabel: "Yoxla", maxLength: 12, onSubmit: v => answer("profit", v)});
        const assetsI = rep.input({label: "Aktivlərin cəmi, ₼", placeholder: "məsələn 30000", submitLabel: "Yoxla", maxLength: 12, onSubmit: v => answer("assets", v)});
        ctx.side.section("Necə işləyir").note("Hər əməliyyat iki hesaba eyni məbləğlə yazılır: birinin debetinə (sol), o birinin kreditinə (sağ). Aktiv və xərc hesabları debetlə artır, kreditlə azalır; öhdəlik, kapital və gəlir hesabları kreditlə artır. Ona görə Aktiv = Öhdəlik + Kapital bərabərliyi heç vaxt pozulmur, kapitala isə ayın mənfəəti (gəlir − xərc) əlavə olunur. Mənfəət kassadakı pul deyil: nisyə satış gəlirdir, amma pulu hələ gəlməyib. Sınaq balansı (debet = kredit) yalnız tək tərəfli yazılışı tutur; tərsinə, səhv hesaba və ya səhv məbləğlə yazılışı sənədlə tutuşdurmaq lazımdır. Firma və rəqəmlər şərtidir.");
        const chart = ctx.bottom.chart({title: "Pul və mənfəət əməliyyat-əməliyyat", x: {label: "əməliyyat", min: 0, max: M.STEPS}, y: {label: "₼"}, series: [{id: "cash", label: "Kassa", color: "#3b82c4"}, {id: "profit", label: "Mənfəət", color: "#3f9b6c"}]});
        ctx.bottom.legend([{label: "Kassa və bank", color: "#3b82c4"}, {label: "Yığılan mənfəət", color: "#3f9b6c"}]);
        const table = ctx.bottom.table({columns: ["Sınaq balansı: hesab", "Debet qalığı, ₼", "Kredit qalığı, ₼"], empty: "Hələ yazılış yoxdur."});
        function sync() {
            const led = ledger(), t = M.totals(led), a = isAudit(), sc = a ? M.auditScore(audit, st.fixes) : null, op = current();
            read.set("step", a ? `${sc.fixed} / ${sc.total} səhv düzəlib` : `${st.step} / ${M.STEPS}`); read.set("wrong", a ? `${sc.alarms} yanlış həyəcan` : String(st.wrong)); read.set("streak", a ? "—" : String(st.streak));
            read.set("turn", t.balanced ? `bərabərdir: ${M.fmtMoney(t.drSum)}` : `fərq ${M.fmtMoney(Math.abs(t.drSum - t.crSum))} ₼`);
            read.set("profit", a || st.okProfit ? `${M.fmtMoney(t.profit)} ₼` : "?"); read.set("assets", a || st.okAssets ? `${M.fmtMoney(t.assets)} ₼` : "?");
            modeC.set(st.mode); drC.set(entry.dr); crC.set(entry.cr); postB.setLabel(a ? "Düzəlişi yaz" : "Yazılışı keçir"); postB.disable(!op); newB.setLabel(a ? "Yeni audit" : "Yeni ay");
            rowS.disable(!a); if (a && st.sel >= 0) rowS.set(st.sel + 1);
            docN.set(op ? `Sənəd № ${op.n}: ${op.text}` : a ? "Sənədi görmək üçün jurnal sətrini seçin." : "Ayın bütün sənədləri yazılıb.");
            const rows = M.trial(led); table.clear(); table.add(["CƏMİ", M.fmtMoney(rows.reduce((s, r) => s + r.dr, 0)), M.fmtMoney(rows.reduce((s, r) => s + r.cr, 0))]);
            for (const r of rows.slice().reverse()) table.add([r.name, r.dr ? M.fmtMoney(r.dr) : "", r.cr ? M.fmtMoney(r.cr) : ""]);
            const cash = [[0, 0]], prof = [[0, 0]]; led.forEach((_, i) => { const u = M.totals(led.slice(0, i + 1)); cash.push([i + 1, u.b.cash.bal]); prof.push([i + 1, u.profit]); });
            chart.set("cash", cash); chart.set("profit", a || st.okProfit ? prof : prof.slice(0, Math.min(prof.length, M.STEPS)));
        }
        sync();
        if (!ctx.saved) ctx.hint("Sarı jetonu T-hesabın sol (debet) və sağ (kredit) yarısına aparın və ya hesaba toxunun, sonra «Yazılışı keçir» basın.");
        return {
            save: () => ({...st, fixes: {...st.fixes}}),
            reset() { Object.assign(st, defaults()); ops = M.makeMonth(1); audit = M.makeAudit(1); entry = {dr: null, cr: null}; parts.clear(); profitI.set(""); assetsI.set(""); profitI.message(""); assetsI.message(""); sync(); },
            destroy() { parts.clear(); },
        };
    },
};
