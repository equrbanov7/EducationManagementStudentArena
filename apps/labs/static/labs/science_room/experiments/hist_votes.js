// Siyasi elmlər · Seçki sistemləri. Uydurma Nağılyurdda 55 seçicinin eyni bülletenləri altı qayda ilə sayılır,
// parlament yerləri D'Hondt və Sent-Laqü ilə bölünür, sonra seçki dairələrinin sərhədi əl ilə çəkilir.
import * as M from "./hist_votes_model.js";
import {FACE, createDraw} from "./hist_votes_draw.js";
import {createSquare} from "./hist_votes_square.js";
import {createSeats} from "./hist_votes_seats.js";
import {createMap} from "./hist_votes_map.js";

const MODES = [["square", "Meydan: bir qalib"], ["seats", "Parlament yerləri"], ["map", "Seçki dairələri"]];
const HINT = {square: "Aşağıdan sayma qaydası seçin.", seats: "«Hamısını böl» basın, sonra üsulu dəyişin.", map: "Dairə kartını seçin və məntəqələri boyayın."};

export default {
    id: "hist_votes",
    title: "Seçki sistemləri",
    goal: "Eyni səslərin sayma qaydasından, yer bölgüsündən və dairə sərhədindən asılı olaraq necə başqa nəticə verdiyini sayaraq və ölçərək sübut edin.",
    width: 1200, height: 720,
    tasks: [
        {id: "rules", text: "Eyni bülletenləri müxtəlif qaydalarla sayın və jurnalda ən azı 4 fərqli qalib alın (5 namizədin hamısı iştirak etsin)"},
        {id: "condorcet", text: "Namizədləri cüt-cüt yarışdırın: 10 yarışın hamısını keçirin, sonra hər kəsə üstün gələn namizədin nişanına basın"},
        {id: "spoiler", text: "Pozucunu tapın: uduzan bir namizədi çıxarın ki, eyni qayda ilə eyni bülletenlərdən başqa qalib çıxsın"},
        {id: "seats", text: "Eyni səsləri və yer sayını D'Hondt və Sent-Laqü üsulu ilə bölün: jurnalda Sent-Laqünün Qallaher indeksi ən azı 0,3 kiçik olsun"},
        {id: "threshold", text: "Baryeri artırıb göstərin ki, səslər eyni qaldığı halda Qallaher indeksi ən azı 1,5 vahid böyüyür"},
        {id: "districts", text: "Eyni səslərdən iki düzgün xəritə çəkin: birində 47 % səsi olan Nar 5 yerdən 3-nü alsın, o birində heç birini"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, num = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(Math.round(v), a, b) : d);
        const state = {mode: MODES.some(m => m[0] === sv.mode) ? sv.mode : "square", groups: M.cleanGroups(sv.groups), active: M.NAMES.slice(), rule: null, winners: {}, duels: {},
            votes: M.PARTIES.map((p, i) => num(sv.votes?.[i], 1000, 50000, p.votes)), total: num(sv.total, 10, 100, 40), method: sv.method === "sainte" ? "sainte" : "dhondt", threshold: num(sv.threshold, 0, 12, 0), map: M.cleanMap(sv.map), brush: 0, undo: []};
        if (Array.isArray(sv.active)) { const a = M.NAMES.filter(c => sv.active.includes(c)); if (a.length >= 2) state.active = a; }
        const list = (v, fn, n) => (Array.isArray(v) ? v.filter(r => r && typeof r === "object").map(fn).filter(Boolean).slice(-n) : []);
        // jurnal sətirləri yenidən hesablanır: saxlanan yalnız girişlərdir
        const countRow = (rule, groups, active) => { const r = M.count(rule, groups, active), t = r.stages[r.stages.length - 1].tally; return {rule, ranks: groups.map(g => g.rank.join("")), sig: M.sign(groups), active: active.join(""), winner: r.winner, tally: t, points: !!r.stages[0].points, rounds: r.stages.length}; };
        const seatRow = q => { const votes = q.votes.slice(), r = M.allocate(votes, q.total, q.method, q.threshold); return {votes, total: q.total, method: q.method, threshold: q.threshold, seats: r.seats, lsq: r.lsq, wasted: r.wasted}; };
        const mapRow = m => { const j = M.judge(m); return {map: m.slice(), nar: j.nar, gap: j.gap, cut: j.cut, valid: j.valid}; };
        let counts = list(sv.counts, r => { const a = M.NAMES.filter(c => String(r.active).includes(c)); return M.RULES[r.rule] && a.length >= 2 ? countRow(r.rule, M.cleanGroups(Array.isArray(r.ranks) ? r.ranks.map(s => String(s).split("")) : null), a) : null; }, 30);
        let seatRows = list(sv.seatRows, r => (M.METHODS[r.method] && Array.isArray(r.votes) && r.votes.length === 6 && r.votes.every(Number.isFinite) ? seatRow({votes: r.votes.map(v => num(v, 1000, 50000, 1000)), total: num(r.total, 10, 100, 40), method: r.method, threshold: num(r.threshold, 0, 12, 0)}) : null), 20);
        let maps = list(sv.maps, r => (Array.isArray(r.map) ? mapRow(M.cleanMap(r.map)) : null), 20).filter(r => r.valid);
        const D = createDraw(kit, stage), changed = () => { ctx.changed(); };
        const full = () => state.active.every((a, i) => state.active.every((b, j) => j <= i || state.duels[a + b] != null));

        const hooks = {
            changed,
            // meydan
            rule(k) { if (square.busy()) return; ctx.hint(""); state.rule = k; ruleChips.set(k); if (k === "condorcet") { nextDuel(); return; } square.start(k); },
            duel(a, b) { if (square.busy()) return; if (!state.active.includes(a) || !state.active.includes(b)) { ctx.toast("Bu namizəd siyahıdan çıxarılıb.", {}); return; } state.rule = "condorcet"; ruleChips.set("condorcet"); ctx.hint(""); square.startDuel(a, b); },
            done(run) {
                if (run.rule === "duel") { const [a, b] = run.pair, t = run.stages[0].tally; state.duels[a + b] = t[a]; state.duels[b + a] = t[b]; if (full()) ctx.hint("Bütün yarışlar keçdi. Sətri tamam yaşıl olan namizədin nişanına basın."); return; }
                state.winners[run.rule] = run.winner; counts.push(countRow(run.rule, state.groups, state.active)); if (counts.length > 30) counts.shift(); afterCount(); ctx.announce(`${M.RULES[run.rule].name}: qalib ${FACE[run.winner].name}`);
            },
            nominate(c) {
                if (square.busy()) return; if (!full()) { ctx.toast(`Əvvəlcə bütün cütləri yarışdırın: ${Object.keys(state.duels).length / 2} / ${state.active.length * (state.active.length - 1) / 2}.`, {}); return; }
                const w = M.condorcet(state.groups, state.active); if (!w) { ctx.sound?.play("error"); ctx.toast("Hamını üstələyən namizəd yoxdur: üstünlük dairə boyu fırlanır. Bu, Kondorse paradoksudur.", {kind: "warn"}); return; }
                if (w !== c) { const b = state.active.find(x => x !== c && state.duels[c + x] < 28); ctx.sound?.play("error"); ctx.toast(`${FACE[c].name} ${FACE[b].name} ilə yarışda uduzur.`, {kind: "warn"}); return; }
                state.winners.condorcet = c; counts.push(countRow("condorcet", state.groups, state.active)); if (state.active.length === 5) ctx.complete?.("condorcet"); ctx.sound?.play("ding"); ctx.hint(""); ctx.toast(`${FACE[c].name}: Kondorse qalibi. Hər rəqiblə təkbətək yarışda çoxluq onun tərəfindədir.`, {kind: "ok"}); afterCount();
            },
            drop(c) { if (square.busy()) return; if (state.active.includes(c)) { if (state.active.length <= 2) { ctx.toast("Ən azı iki namizəd qalmalıdır.", {}); return; } state.active = state.active.filter(x => x !== c); } else state.active = M.NAMES.filter(x => x === c || state.active.includes(x)); fresh(); ctx.sound?.play("whoosh", {volume: 0.3}); changed(); },
            ballots() { fresh(); ctx.toast("Bülletenlər dəyişdi: saymaları yenidən aparın.", {}); changed(); },
            // parlament
            votes(i, v) { state.votes[i] = v; voteSliders[i].set(v); seats.invalidate(); }, method(m) { state.method = m; methodChips.set(m); seats.invalidate(); changed(); },
            seatsDone() { seatRows.push(seatRow(state)); if (seatRows.length > 20) seatRows.shift(); if (M.methodsDiffer(seatRows)) ctx.complete?.("seats"); if (M.thresholdBites(seatRows)) ctx.complete?.("threshold"); ctx.hint(""); showRows(); changed(); },
            // dairələr
            stroke() { state.undo.push(state.map.join("")); if (state.undo.length > 40) state.undo.shift(); ctx.hint(""); },
            undo() { const m = state.undo.pop(); if (m) { state.map = [...m].map(Number); map.dirty(); ctx.sound?.play("tick"); changed(); } },
            brush(d) { state.brush = d; brushChips.set(d); ctx.sound?.play("click"); }, rows() { hooks.stroke(); state.map = M.startMap(); map.dirty(); changed(); },
            save() {
                const j = map.judge(); if (!j.valid) { ctx.sound?.play("error"); ctx.toast("Hər dairədə düz 9 məntəqə olmalıdır və hamısı bir-birinə bitişməlidir.", {kind: "warn"}); return; }
                if (maps.some(r => r.map.join() === state.map.join())) { ctx.toast("Bu xəritə artıq jurnaldadır.", {}); return; } maps.push(mapRow(state.map)); if (maps.length > 20) maps.shift(); map.cheer(); ctx.sound?.play("ding"); if (M.twoMaps(maps)) { ctx.complete?.("districts"); ctx.toast("Səslər dəyişmədi, dəyişən yalnız sərhəd oldu.", {kind: "ok"}); } showRows(); changed();
            },
        };
        const base = {kit, D, stage, sound: ctx.sound, state, hooks}, square = createSquare(base), seats = createSeats(base), map = createMap(base), scene = () => ({square, seats, map})[state.mode];
        function fresh() { state.winners = {}; state.duels = {}; state.rule = null; ruleChips.set(null); square.clear(); syncActive(); }
        function nextDuel() { for (let i = 0; i < state.active.length; i++) for (let j = i + 1; j < state.active.length; j++) { const a = state.active[i], b = state.active[j]; if (state.duels[a + b] == null) { square.startDuel(a, b); return; } } ctx.toast("Bütün cütlər yarışıb: qalibin nişanına basın.", {}); }
        function afterCount() { if (M.distinctWinners(counts) >= 4) ctx.complete?.("rules"); if (M.spoiler(counts)) ctx.complete?.("spoiler"); showRows(); changed(); }

        stage.on("update", dt => scene().update(dt)); stage.on("background", g => scene().draw(g, stage.time));
        stage.add({z: 1, cursor: "pointer", hit: p => !!scene().targetAt(p), onPointerDown: p => scene().down(p)});

        // ── panel ──
        const read = ctx.side.section("Ölçmələr").readouts([{id: "win", label: "Son qalib", color: "#b5862a"}, {id: "dist", label: "Fərqli qalib", digits: 0, color: "#7c6aa6"}, {id: "lsq", label: "Qallaher indeksi", digits: 2, color: "#3f86bf"}, {id: "waste", label: "İtən səs", unit: "%", digits: 1, color: "#c8463f"}, {id: "nar", label: "Narın dairələri", color: "#c8463f"}, {id: "gap", label: "Səmərəlilik fərqi", unit: "%", digits: 0, color: "#4f9a57"}]);
        const modeChips = ctx.side.section("Zal").chips({value: state.mode, options: MODES.map(([value, label]) => ({value, label})), onChange: setMode}), secs = {};
        const s1 = secs.square = ctx.side.section("Sayma"); const ruleChips = s1.chips({label: "Qayda", value: null, options: Object.entries(M.RULES).map(([value, r]) => ({value, label: r.name, title: r.note})), onChange: k => { hooks.rule(k); ruleChips.set(state.rule); }}); const ruleNote = s1.note(""); s1.button({label: "Növbəti cütü yarışdır", onClick: () => hooks.rule("condorcet")});
        const cand = () => M.NAMES.map(c => ({value: c, label: FACE[c].name, color: FACE[c].color})); let pick = "A"; s1.chips({label: "Namizəd", value: pick, options: cand(), onChange: c => { pick = c; }}); const r1 = s1.row(); r1.button({label: "Çıxar / qaytar", onClick: () => hooks.drop(pick)}); r1.button({label: "Kondorse qalibidir", onClick: () => hooks.nominate(pick)});
        const activeNote = s1.note(""); let grp = 0; s1.chips({label: "Bülleten qrupu", value: 0, options: M.GROUPS.map((g, i) => ({value: i, label: `${g.n} nəfər`})), onChange: v => { grp = v; }});
        const r2 = s1.row(); r2.button({label: "Seçilmiş namizədi yuxarı qaldır", onClick: () => { if (square.busy()) return; const R = state.groups[grp].rank, i = R.indexOf(pick); if (i > 0) { R.splice(i, 1); R.splice(i - 1, 0, pick); hooks.ballots(); } }}); r2.button({label: "İlk bülletenlər", onClick: () => { if (square.busy()) return; state.groups = M.cleanGroups(null); fresh(); changed(); }});
        const s2 = secs.seats = ctx.side.section("Yer bölgüsü"); const methodChips = s2.chips({label: "Üsul", value: state.method, options: Object.entries(M.METHODS).map(([value, m]) => ({value, label: m.name})), onChange: hooks.method});
        const totalS = s2.slider({label: "Yerlərin sayı", min: 10, max: 100, step: 5, value: state.total, digits: 0, onInput: v => { state.total = v; seats.invalidate(); }, onChange: changed}), thS = s2.slider({label: "Baryer", min: 0, max: 12, step: 1, value: state.threshold, unit: "%", digits: 0, onInput: v => { state.threshold = v; seats.invalidate(); }, onChange: changed});
        const r3 = s2.row(); r3.button({label: "Hamısını böl", kind: "primary", onClick: () => seats.press.all()}); r3.button({label: "Bir yer ver", onClick: () => seats.press.one()}); const voteSliders = M.PARTIES.map((p, i) => s2.slider({label: `Səs: ${p.name}`, min: 1000, max: 50000, step: 100, value: state.votes[i], digits: 0, onInput: v => { state.votes[i] = v; seats.invalidate(); }, onChange: changed}));
        const s3 = secs.map = ctx.side.section("Dairələr"); const brushChips = s3.chips({label: "Boyanan dairə", value: 0, options: [0, 1, 2, 3, 4].map(d => ({value: d, label: String(d + 1)})), onChange: d => { state.brush = d; }});
        const cell = s3.input({label: "Məntəqəni dairəyə ver", placeholder: "sətir, sütun: 2, 5", submitLabel: "Boya", maxLength: 6, onSubmit: v => { const m = v.match(/^\s*([1-5])\D+([1-9])\s*$/); if (!m) { cell.message("Sətir 1–5, sütun 1–9, məsələn: 2, 5", "error"); return; } cell.message(""); hooks.stroke(); state.map[(m[1] - 1) * 9 + Number(m[2]) - 1] = state.brush; map.dirty(); changed(); }}); const r4 = s3.row(); r4.button({label: "Xəritəni jurnala yaz", kind: "primary", onClick: () => hooks.save()}); r4.button({label: "Geri al", onClick: () => hooks.undo()});
        ctx.side.section("Necə işləyir").note("Bülletendə namizədlər sırası ilə yazılıb. Hər qayda bu sıranın başqa hissəsinə baxır, ona görə qalib dəyişir; Errou teoremi göstərir ki, üç və daha çox namizəddə bütün ağlabatan şərtləri ödəyən sıralama qaydası yoxdur. Bərabərlikdə əlifba sırası götürülür. Yer bölgüsündə növbəti yer səsin bölənə nisbəti ən böyük olan partiyaya keçir: D'Hondt böyüklərə bir az kömək edir, Sent-Laqü daha mütənasibdir. Qallaher indeksi √(½ Σ(səs % − yer %)²). Səmərəlilik fərqi iki partiyanın itən səslərinin fərqidir. Nağılyurd, namizədlər və partiyalar uydurmadır; insanlar burada qaydaya görə səsini dəyişmir, real həyatda isə dəyişə bilər.", "key");
        const chart = ctx.bottom.chart({title: "Baryer və Qallaher indeksi", x: {label: "baryer, %", min: 0, max: 12}, y: {label: "indeks", min: 0, max: 15}, series: [{id: "dhondt", color: "#c8463f", type: "dots"}, {id: "sainte", color: "#3f86bf", type: "dots"}]}), chartM = ctx.bottom.chart({title: "Xəritələr: Narın aldığı dairələr", x: {label: "xəritə", min: 0, max: 6}, y: {label: "yer", min: 0, max: 5}, series: [{id: "n", color: "#c8463f", type: "bar"}]});
        ctx.bottom.legend([{color: "#c8463f", label: "D'Hondt"}, {color: "#3f86bf", label: "Sent-Laqü"}]);
        const table = ctx.bottom.table({columns: ["Təcrübə", "Şərt", "Nəticə", "Qalib / göstərici"], max: 80, empty: "Jurnal boşdur: bir qayda ilə səsləri sayın."});
        function showRows() {
            table.clear(); for (const r of maps) table.add(["Dairələr", `sərhəd uzunluğu ${r.cut}`, `Nar ${r.nar}, Çinar ${5 - r.nar}`, `səmərəlilik fərqi ${fmt(Math.abs(r.gap), 0)} %`]);
            for (const r of seatRows) table.add([M.METHODS[r.method].name, `${r.total} yer, baryer ${r.threshold} %`, r.seats.map((n, i) => `${M.PARTIES[i].name} ${n}`).join(", "), `indeks ${fmt(r.lsq, 2)}, itən səs ${fmt(r.wasted, 1)} %`]);
            for (const r of counts) table.add([M.RULES[r.rule].name, r.active.length === 5 ? "5 namizəd" : `${M.NAMES.filter(c => !r.active.includes(c)).map(c => FACE[c].name).join(", ")} yoxdur`, Object.entries(r.tally).map(([c, n]) => `${FACE[c].name} ${n}`).join(", "), r.winner ? FACE[r.winner].name : "qalib yoxdur"]);
            for (const k of ["dhondt", "sainte"]) chart.set(k, seatRows.filter(r => r.method === k).map(r => [r.threshold, r.lsq])); chart.axes(null, {max: Math.max(15, ...seatRows.map(r => r.lsq * 1.1))}); chartM.axes({max: Math.max(6, maps.length + 1)}); chartM.set("n", maps.map((r, i) => [i + 1, r.nar]));
        }
        function syncActive() { activeNote.set(`Yarışanlar: ${state.active.map(c => FACE[c].name).join(", ")}.`); }
        function setMode(m) { state.mode = m; ctx.hint(HINT[m]); for (const [k] of MODES) secs[k].host.hidden = k !== m; ctx.changed(); }
        let rt = 1; stage.on("update", (dt, real) => {
            if ((rt += real) < 0.2) return; rt = 0; const w = counts[counts.length - 1], got = seats.got(), any = seats.given() > 0, j = map.judge(); read.set("win", w ? (w.winner ? FACE[w.winner].name : "yoxdur") : "—"); read.set("dist", M.distinctWinners(counts)); read.set("lsq", any ? M.gallagher(state.votes, got) : "—"); read.set("waste", seats.result().wasted); read.set("nar", `${j.nar} / 5`); read.set("gap", Math.abs(j.gap)); ruleNote.set(state.rule ? M.RULES[state.rule].note : "Qaydanı seçin: seçicilər özləri düzüləcək.");
        });
        syncActive(); showRows(); setMode(state.mode); if (ctx.saved) ctx.hint("");
        return {
            save: () => ({mode: state.mode, groups: state.groups.map(g => g.rank), active: state.active, votes: state.votes, total: state.total, method: state.method, threshold: state.threshold, map: state.map, counts: counts.map(r => ({rule: r.rule, ranks: r.ranks, active: r.active})), seatRows: seatRows.map(r => ({votes: r.votes, total: r.total, method: r.method, threshold: r.threshold})), maps: maps.map(r => ({map: r.map}))}),
            reset() { counts = []; seatRows = []; maps = []; Object.assign(state, {groups: M.cleanGroups(null), active: M.NAMES.slice(), votes: M.PARTIES.map(p => p.votes), total: 40, method: "dhondt", threshold: 0, map: M.startMap(), brush: 0, undo: []}); fresh(); seats.invalidate(); map.dirty(); totalS.set(40); thS.set(0); methodChips.set("dhondt"); brushChips.set(0); state.votes.forEach((v, i) => voteSliders[i].set(v)); modeChips.set("square"); setMode("square"); showRows(); },
            destroy() { square.destroy(); seats.destroy(); map.destroy(); },
        };
    },
};
