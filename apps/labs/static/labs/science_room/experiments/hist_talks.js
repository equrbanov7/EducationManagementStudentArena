// Beynəlxalq münasibətlər · Danışıqlar masası. Siz iki uydurma ölkənin vasitəçisisiniz: suallarla gizli prioritetləri açır,
// masadakı dörd relsdə paketi qurur, Pareto sərhədini və Neş həllini tapır, parlamentlərdən keçən sazişi imzalayırsınız.
import * as M from "./hist_talks_model.js";
import {BUTTONS, RAIL, WALL, beadValue, beadX, createScene, railY} from "./hist_talks_scene.js";
import {createBoard} from "./hist_talks_board.js";

const DAYS = 40, inside = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const zero = () => ({Z: {water: 0, transit: 0, tariff: 0, post: 0}, L: {water: 0, transit: 0, tariff: 0, post: 0}});

export default {
    id: "hist_talks",
    title: "Danışıqlar masası",
    goal: "Vasitəçi kimi iki ölkənin gizli prioritetlərini suallarla açın, güzəştləri mübadilə edib hər iki tərəfin və parlamentlərin qəbul edəcəyi sazişi tapın.",
    width: 1200, height: 720,
    tasks: [
        {id: "interests", text: "Suallar verin və hər ölkə üçün ən vacib məsələni dəftərdə düzgün ulduzlayın"},
        {id: "batna", text: "Etibarı ən azı 60-a çatdırıb hər iki tərəfdən razılaşma alınmasa nə qazanacağını (ehtiyat həddini, BATNA) səmimi öyrənin"},
        {id: "exchange", text: "İki təklif verin: ikincisi qarşılıqlı güzəştlə hər iki tərəfə birincidən ən azı 8 xal çox versin"},
        {id: "pareto", text: "Hər iki tərəfin qəbul etdiyi elə paket təklif edin ki, Pareto sərhədində olsun: daha heç nəyi pulsuz yaxşılaşdırmaq mümkün olmasın"},
        {id: "nash", text: "Neş həllini tapın: hədlərdən artıq faydaların hasili mümkün olan ən böyük hasilin ən azı 95 %-i olan paketi təklif edin"},
        {id: "treaty", text: "Sazişi imzalayın: paket hər iki parlamentdə ən azı 51 səs yığsın və Pareto sərhədindən ən çox 3 xal geri qalsın"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {fmt, fx} = kit, sv = ctx.saved && typeof ctx.saved === "object" ? ctx.saved : {}, int = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(Math.round(v), a, b) : d);
        let cs = M.createCase(int(sv.n, 0, M.CASES - 1, 0)), an = M.analyse(cs), pack = M.cleanPack(sv.pack), asked = zero(), stars = {Z: null, L: null}, told = {Z: null, L: null}, trust = {Z: 40, L: 40}, day = int(sv.day, 1, DAYS, 1), rows = [], signed = !!sv.signed;
        for (const s of M.SIDES) {
            for (const i of M.ISSUES) asked[s][i.id] = int(sv.asked?.[s]?.[i.id], 0, 2, 0);
            if (M.issue(sv.stars?.[s])) stars[s] = sv.stars[s]; trust[s] = int(sv.trust?.[s], 0, 100, 40);
            const h = sv.told?.[s]; if (h === 1 || h === 2) told[s] = M.batnaAnswer(cs, s, h === 2 ? 100 : 0);
        }
        const score = p => ({z: M.utility(cs, "Z", p), l: M.utility(cs, "L", p)}), makeRow = p => { const u = score(p); return {p: {...p}, ...u, ok: M.accepted(cs, u.z, u.l)}; };
        if (Array.isArray(sv.rows)) rows = sv.rows.filter(r => r && typeof r === "object").slice(-30).map(r => makeRow(M.cleanPack(r)));
        const S = createScene({kit, stage}), board = createBoard({kit, S}), sparks = fx.createParticles({z: 40});
        const say = {side: null, text: "", left: 0, talk: 0}; let drag = null, hover = null, vote = null, seal = signed ? 1 : 0, lastOffer = rows.length ? rows[rows.length - 1] : null, opening = ctx.saved ? 9 : 0, openStep = 0;
        const whyCount = () => M.SIDES.reduce((n, s) => n + M.ISSUES.filter(i => asked[s][i.id] === 2).length, 0), isOpen = () => rows.length >= 2 && whyCount() === 8;
        const speak = (side, text, secs = 6) => { Object.assign(say, {side, text, left: secs, talk: Math.min(2.4, secs)}); ctx.sound?.play("pop", {volume: 0.35, pitch: side === "Z" ? 0.7 : 0.95}); ctx.announce(`${M.COUNTRY[side].name}: ${text}`); };
        const same = (a, b) => a && Object.keys(M.START).every(k => a[k] === b[k]);
        const timeLeft = need => { if (day + need > DAYS) { ctx.sound?.play("error"); ctx.toast("40 gün bitdi, nümayəndələr evə qayıdır. «Yeni raund» ilə danışığı davam etdirin: öyrəndikləriniz qalır.", {kind: "warn"}); return false; } day += need; return true; };

        // ── suallar ──
        function ask(side, id) {
            opening = 9; ctx.hint(""); if (asked[side][id] === 2) { speak(side, M.reason(cs, side, id)); return; } if (!timeLeft(1)) return;
            asked[side][id]++;
            if (asked[side][id] === 1) { trust[side] = M.clamp(trust[side] + 2, 0, 100); speak(side, `${M.issue(id).name}: ${M.VAGUE[M.levelOf(cs.w[side][id])].toLocaleLowerCase("az")}`); }
            else { trust[side] = M.clamp(trust[side] + 7, 0, 100); speak(side, M.reason(cs, side, id)); }
            if (isOpen()) unlocked(); checkStars(false); ctx.changed(); syncAsk();
        }
        function star(side, id) { if (!asked[side][id]) { ctx.toast("Əvvəlcə bu məsələ haqqında sual verin, sonra ulduz qoyun.", {}); return; } stars[side] = id; ctx.sound?.play("tick"); checkStars(true); ctx.changed(); syncAsk(); }
        function checkStars(loud) {
            if (!stars.Z || !stars.L) return; const ok = M.SIDES.every(s => stars[s] === M.topIssue(cs, s));
            if (ok) ctx.complete?.("interests"); else if (loud) ctx.toast("Ulduzlardan ən azı biri yanlışdır. «Niyə?» soruşun: mövqenin arxasında maraq dayanır.", {kind: "warn"});
        }
        function batna(side) {
            opening = 9; if (told[side]?.honest) { speak(side, `Razılaşma alınmasa, öz yolumuzla ${told[side].value} xal qazanırıq.`); return; } if (!timeLeft(1)) return;
            const a = M.batnaAnswer(cs, side, trust[side]); told[side] = a;
            if (a.honest) speak(side, `Düzünü desək, razılaşmasaq, öz yolumuzla ${a.value} xal qazanırıq. Bundan az olsa, imzalamarıq.`, 7);
            else { trust[side] = M.clamp(trust[side] - 4, 0, 100); speak(side, `${a.value} xaldan azına heç baxmırıq!`, 6); ctx.toast("Bu, blef ola bilər: etibar 60-dan azdır. Səbəbləri soruşun, onlara uyğun təklif verin və bir də soruşun.", {kind: "warn"}); }
            if (told.Z?.honest && told.L?.honest) ctx.complete?.("batna"); ctx.changed(); syncAsk();
        }
        const unlocked = () => { ctx.sound?.play("ding"); ctx.toast("Bütün 2430 paket xəritədə göründü. Sarı xətt Pareto sərhədidir.", {kind: "ok"}); };

        // ── təklif və parlament ──
        function setPack(k, v) { pack = {...pack, [k]: v}; vote = null; if (seal && !signed) seal = 0; if (signed) { signed = false; seal = 0; } sync(); }
        function propose() {
            opening = 9; if (lastOffer && same(lastOffer.p, pack)) { ctx.toast("Bu paket artıq təklif olunub: relslərdə nəyisə dəyişin.", {}); return; } if (!timeLeft(2)) return;
            const was = isOpen(), r = makeRow(pack); rows.push(r); if (rows.length > 30) rows.shift(); lastOffer = r; vote = null; ctx.hint("");
            trust.Z = M.trustAfter(trust.Z, r.z, cs.r.Z); trust.L = M.trustAfter(trust.L, r.l, cs.r.L);
            const zOk = r.z >= cs.r.Z, lOk = r.l >= cs.r.L, bad = !zOk ? "Z" : "L", want = s => M.ISSUES.map(i => ({i, d: cs.w[s][i.id] * (1 - M.value(s, i.id, pack[i.id]))})).sort((a, b) => b.d - a.d)[0].i.name.toLocaleLowerCase("az");
            const slack = M.slack(an.front, r.z, r.l), product = M.nashProduct(r.z, r.l, cs.r) / an.nash.product;
            if (r.ok) { ctx.sound?.play("ding"); const s = r.z - cs.r.Z < r.l - cs.r.L ? "Z" : "L"; speak(s, slack > 8 ? `Qəbul edə bilərik, amma ikimiz də daha çox qazana bilərdik. Bizə ən çox lazım olan: ${want(s)}.` : "Bu, hər iki tərəf üçün yaxşı paketdir."); const q = board.point(r.z, r.l); sparks.emit({x: q.x, y: q.y, count: 18, kind: "dot", spread: 6.283, speed: 120, life: 0.7, size: 3, color: "#8fe08a"}); }
            else { ctx.sound?.play("thud"); speak(bad, `Yox. Razılaşmasaq, daha çox qazanırıq. Bizim üçün əsas məsələ: ${want(bad)}.`); }
            if (M.mutualGain(rows)) ctx.complete?.("exchange"); if (r.ok && slack <= 0.01) ctx.complete?.("pareto"); if (product >= 0.95) ctx.complete?.("nash");
            if (!was && isOpen()) unlocked(); showRows(); ctx.changed(); syncAsk();
        }
        function toParliament() {
            opening = 9; if (!lastOffer || !same(lastOffer.p, pack)) { ctx.toast("Parlamentə yalnız masada təklif olunmuş paket gedir: əvvəlcə «Təklif et» basın.", {kind: "warn"}); return; }
            if (!lastOffer.ok) { ctx.toast("Nümayəndələr razılaşmayıb: bu paket parlamentə göndərilmir.", {kind: "warn"}); return; } if (vote && vote.k < 1) return;
            vote = {res: M.ratify(pack), k: 0, done: false}; say.left = 0; ctx.sound?.play("whoosh", {volume: 0.4}); ctx.hint("");
        }
        function voted() {
            vote.done = true; const r = vote.res, slack = M.slack(an.front, lastOffer.z, lastOffer.l);
            if (r.pass) {
                signed = true; seal = 0.001; ctx.sound?.play("hit"); ctx.sound?.play("ding", {delay: 0.25}); sparks.emit({x: 400, y: 470, count: 46, kind: "dot", spread: 6.283, speed: 260, life: 1.2, size: 4, color: "#ffd46b", gravity: 160});
                if (slack <= 3 + 1e-6) { ctx.complete?.("treaty"); ctx.toast("Saziş imzalandı və hər iki parlament onu təsdiq etdi.", {kind: "ok"}); } else ctx.toast(`Saziş imzalandı, amma hər iki tərəf daha ${fmt(slack, 0)} xal qazana bilərdi: sərhədə yaxın paket axtarın.`, {});
            } else {
                ctx.sound?.play("error"); const s = r.Z.pass ? "L" : "Z", f = r[s].votes.filter(v => !v.yes), g = f.find(v => v.soften);
                ctx.toast(`${M.COUNTRY[s].name} parlamenti rədd etdi. ${g ? `«${g.name}» fraksiyası ${M.issue(g.issue).name.toLocaleLowerCase("az")} məsələsinə görə əleyhinədir: güzəşt verin və ya ${g.soften === "fund" ? "fermer fondu" : "mərhələli haqq"} əlavə edin.` : "Əleyhinə olan fraksiyaların məsələsinə baxın."}`, {kind: "warn"});
            }
            showRows(); ctx.changed();
        }
        function newRound() { day = 1; trust = {Z: Math.max(40, trust.Z - 5), L: Math.max(40, trust.L - 5)}; ctx.toast("Yeni raund başladı: 40 gün.", {}); ctx.changed(); }
        function newCase() { cs = M.createCase((cs.n + 1) % M.CASES); an = M.analyse(cs); wipe(); ctx.toast("Ölkələrin prioritetləri dəyişdi: sualları yenidən verin.", {}); ctx.changed(); }
        function wipe() { pack = {...M.START}; asked = zero(); stars = {Z: null, L: null}; told = {Z: null, L: null}; trust = {Z: 40, L: 40}; day = 1; rows = []; lastOffer = null; vote = null; signed = false; seal = 0; opening = 0; openStep = 0; say.left = 0; sync(); syncAsk(); showRows(); }

        // ── səhnə ──
        const act = {propose, vote: toParliament, fund: () => setPack("fund", !pack.fund), phase: () => setPack("phase", !pack.phase)};
        const beadAt = p => { const n = M.ISSUES.findIndex((i, k) => Math.abs(p.y - railY(k)) < 22 && p.x > RAIL.a - 26 && p.x < RAIL.b + 26); return n >= 0 ? M.ISSUES[n].id : null; };
        const targetAt = p => { for (const k of Object.keys(BUTTONS)) if (inside(BUTTONS[k], p)) return "btn:" + k; const b = beadAt(p); if (b) return "bead:" + b; if (vote?.done && inside(WALL, p)) return "wall"; return board.targetAt(p); };
        stage.add({z: 1, cursor: "pointer", hit: p => !!targetAt(p), onPointerDown(p) {
            const k = targetAt(p), [a, b, c] = k.split(":");
            if (a === "bead") { opening = 9; drag = b; const off = Math.abs(p.x - beadX(b, pack[b])) < 24 ? p.x - beadX(b, pack[b]) : 0, mv = q => { const v = M.snap(b, beadValue(b, q.x - off)); if (v !== pack[b]) { setPack(b, v); ctx.sound?.play("tick", {volume: 0.5, pitch: 0.7 + (beadX(b, v) - RAIL.a) / 500}); } }; mv(p); return {move: mv, up() { drag = null; ctx.changed(); if (!rows.length) ctx.hint("Sağdakı dəftərdə suallar verin, sonra «Təklif et» basın."); }}; }
            return {up(q) { if (targetAt(q) !== k) return; ctx.sound?.play("click", {volume: 0.5}); if (a === "btn") act[b](); else if (a === "ask") ask(b, c); else if (a === "star") star(b, c); else if (a === "batna") batna(b); else if (a === "wall") vote = null; }};
        }});
        const OPEN = [["Z", "Su bizim dağlardan axır. Hər məsələ bizim üçün həyati vacibdir!"], ["L", "Liman bizimdir. Bizim üçün də hər məsələ həlledicidir!"]];
        stage.on("update", dt => {
            sparks.update(dt); say.left -= dt; say.talk -= dt; hover = drag ? null : stage.pointer.inside ? targetAt(stage.pointer) : null;
            if (opening < 9) { opening += dt; if (openStep < 2 && opening > 0.6 + openStep * 3.4) { const [s, q] = OPEN[openStep++]; Object.assign(say, {side: s, text: q, left: 3.3, talk: 2}); } if (opening > 8) opening = 9; }
            if (vote && !vote.done) { vote.k = Math.min(1, vote.k + dt / 2.4); if (vote.k * 20 % 1 < dt * 8) ctx.sound?.play("tick", {volume: 0.15}); if (vote.k >= 1) voted(); }
            if (seal > 0 && seal < 1) seal = Math.min(1, seal + dt * 2.2); if (seal >= 1 && dt) sealT += dt;
        });
        let sealT = signed ? 9 : 0;
        const est = () => ({Z: M.utilityRange(cs, "Z", pack, asked.Z), L: M.utilityRange(cs, "L", pack, asked.L)});
        stage.on("background", g => {
            const t = stage.time, u = score(pack), mood = {Z: u.z >= cs.r.Z + 14 ? 1 : u.z >= cs.r.Z ? 0 : -1, L: u.l >= cs.r.L + 14 ? 1 : u.l >= cs.r.L ? 0 : -1}, h = hover?.split(":") || [];
            S.draw(g, {pack, t, trust, mood, talk: say.talk > 0 ? say.side : null, vote, drag, hover: h[0] === "bead" ? h[1] : null});
            const on = k => ({hover: h[1] === k && h[0] === "btn"}); S.button(g, BUTTONS.fund, "Fermer fondu", {...on("fund"), on: pack.fund}); S.button(g, BUTTONS.phase, "Mərhələli haqq", {...on("phase"), on: pack.phase}); S.button(g, BUTTONS.propose, "Təklif et", {...on("propose"), main: true, size: 18}); S.button(g, BUTTONS.vote, "Parlamentə göndər", {...on("vote"), size: 17});
            board.draw(g, {an, open: isOpen(), est: est(), rows, told, cs, t, progress: {why: whyCount(), offers: Math.min(2, rows.length)}, asked, stars, hover});
            kit.draw.tag(g, `${day}-${ord(day)} gün / ${DAYS}`, 86, 26, {size: 15, bg: day > 34 ? "#a5311d" : "rgba(20,12,6,.85)", color: "#fff0cf"});
            if (seal > 0 && sealT < 5) S.treaty(g, seal); if (say.left > 0) S.bubble(g, say.side, say.text, say.left); sparks.draw(g);
        });
        const ord = n => { const l = n % 10; return n === 10 || n === 30 || l === 9 ? "cu" : n === 40 || l === 6 ? "cı" : l === 3 || l === 4 ? "cü" : "ci"; };

        // ── panel ──
        const read = ctx.side.section("Ölçmələr").readouts([{id: "z", label: "Zirvəstanın faydası", color: M.COUNTRY.Z.color}, {id: "l", label: "Limanyanın faydası", color: M.COUNTRY.L.color}, {id: "gap", label: "Sərhədə qədər", color: "#d9a520"}, {id: "nash", label: "Artıq faydaların hasili", color: "#64748b"}, {id: "tz", label: "Etibar: Zirvəstan", digits: 0, color: M.COUNTRY.Z.color}, {id: "tl", label: "Etibar: Limanya", digits: 0, color: M.COUNTRY.L.color}]);
        const p1 = ctx.side.section("Paket"), sliders = {}; for (const i of M.ISSUES) sliders[i.id] = p1.slider({label: i.label, min: i.min, max: i.max, step: i.step, value: pack[i.id], unit: i.unit, digits: 0, onInput: v => setPack(i.id, v), onChange: () => ctx.changed()});
        const tg = {fund: p1.toggle({label: "Fermer fondu (Zirvəstan −3 xal)", value: pack.fund, onChange: v => setPack("fund", v)}), phase: p1.toggle({label: "Mərhələli haqq (Limanya −3 xal)", value: pack.phase, onChange: v => setPack("phase", v)})};
        const r1 = p1.row(); r1.button({label: "Təklif et", kind: "primary", onClick: propose}); r1.button({label: "Parlamentə göndər", onClick: toParliament});
        const p2 = ctx.side.section("Suallar"); let who = "Z", what = "water";
        p2.chips({label: "Kimdən", value: who, options: M.SIDES.map(s => ({value: s, label: M.COUNTRY[s].name, color: M.COUNTRY[s].color})), onChange: v => { who = v; }});
        p2.chips({label: "Nə haqqında", value: what, options: M.ISSUES.map(i => ({value: i.id, label: i.name})), onChange: v => { what = v; }});
        p2.button({label: "Soruş", kind: "primary", onClick: () => ask(who, what)}); const r2 = p2.row(); r2.button({label: "Ən vacib budur", onClick: () => star(who, what)}); r2.button({label: "Alınmasa nə edəcək?", onClick: () => batna(who)});
        const known = p2.note(""); const r3 = p2.row(); r3.button({label: "Yeni raund", onClick: newRound}); r3.button({label: "Başqa ssenari", onClick: newCase});
        ctx.side.section("Necə işləyir").note("Hər tərəfin faydası dörd məsələnin gizli çəkisindən yığılır (cəmi 100 xal), ilk güzəşt sonrakından dəyərlidir. BATNA: razılaşma alınmasa, tərəfin ən yaxşı başqa yolu; onun faydası ehtiyat həddidir, ondan az verən sazişi heç kim imzalamır. Məsələlər tərəflər üçün fərqli vacibdirsə, hərə ucuz güzəşti baha güzəştə dəyişir (log-rolling). Pareto sərhədində birinin payı yalnız o birinin hesabına artır. Neş həlli (Uz − dz)(Ul − dl) hasilini ən böyük edir. Real danışıqda xallar belə dəqiq bilinmir və müqayisə olunmur: bu, sadələşdirmədir. Ölkələr və münaqişə uydurmadır.", "key");
        const chart = ctx.bottom.chart({title: "Təkliflər: hər tərəfin faydası", x: {label: "təklif", min: 0, max: 8}, y: {label: "xal", min: 0, max: 100}, series: [{id: "z", color: M.COUNTRY.Z.color}, {id: "l", color: M.COUNTRY.L.color}, {id: "zd", color: M.COUNTRY.Z.color, type: "dots"}, {id: "ld", color: M.COUNTRY.L.color, type: "dots"}]});
        const chartN = ctx.bottom.chart({title: "Artıq faydaların hasili (Neş)", x: {label: "təklif", min: 0, max: 8}, y: {label: "ən böyüyün %-i", min: 0, max: 120}, series: [{id: "n", color: "#d9a520", type: "bar"}]});
        const table = ctx.bottom.table({columns: ["№", "Su", "Haqq", "Tarif", "Məntəqə", "Əlavə", "Zirvəstan", "Limanya", "Cavab"], empty: "Hələ təklif yoxdur: relslərdə paketi qurub «Təklif et» basın."});
        function showRows() {
            table.clear(); rows.forEach((r, i) => table.add([i + 1, r.p.water, r.p.transit, `${r.p.tariff} %`, r.p.post, [r.p.fund && "fond", r.p.phase && "mərhələli"].filter(Boolean).join(", ") || "—", fmt(r.z, 1), fmt(r.l, 1), signed && r === lastOffer ? "imzalandı" : r.ok ? "qəbul" : r.z < cs.r.Z && r.l < cs.r.L ? "ikisi də rədd" : r.z < cs.r.Z ? "Zirvəstan rədd" : "Limanya rədd"]));
            const max = Math.max(8, rows.length + 1), P = f => rows.map((r, i) => [i + 1, f(r)]); chart.axes({max}); chartN.axes({max}); chart.set("z", P(r => r.z)); chart.set("zd", P(r => r.z)); chart.set("l", P(r => r.l)); chart.set("ld", P(r => r.l)); chartN.set("n", rows.map((r, i) => [i + 1, 100 * M.nashProduct(r.z, r.l, cs.r) / an.nash.product]));
        }
        function sync() { for (const i of M.ISSUES) sliders[i.id].set(pack[i.id]); tg.fund.set(pack.fund); tg.phase.set(pack.phase); }
        function syncAsk() { known.set(M.SIDES.map(s => `${M.COUNTRY[s].name}: ${M.ISSUES.filter(i => asked[s][i.id]).map(i => { const [a, b] = M.known(cs, s, i.id, asked[s][i.id]); return `${i.name.toLocaleLowerCase("az")} ${a === b ? a : `${Math.round(a)}–${Math.round(b)}`}`; }).join(", ") || "hələ soruşulmayıb"}`).join(". ") + "."); }
        let rt = 1; stage.on("update", (dt, real) => {
            if ((rt += real) < 0.15) return; rt = 0; const e = est(), show = q => (q.exact ? `${fmt(q.mid, 1)} xal` : `${fmt(q.lo, 0)}–${fmt(q.hi, 0)} xal`), both = e.Z.exact && e.L.exact;
            read.set("z", show(e.Z)); read.set("l", show(e.L)); read.set("gap", isOpen() ? `${fmt(M.slack(an.front, e.Z.mid, e.L.mid), 1)} xal` : "—"); read.set("nash", both && told.Z?.honest && told.L?.honest ? M.nashProduct(e.Z.mid, e.L.mid, cs.r) : "—", 0); read.set("tz", trust.Z); read.set("tl", trust.L);
        });
        sync(); syncAsk(); showRows(); if (!ctx.saved) ctx.hint("Relsdəki daşı çəkin: xəritədə çay, qatarlar və məntəqə dəyişir.");
        return {
            save: () => ({n: cs.n, pack, asked, stars, told: {Z: told.Z ? (told.Z.honest ? 2 : 1) : 0, L: told.L ? (told.L.honest ? 2 : 1) : 0}, trust, day, signed, rows: rows.map(r => r.p)}),
            reset() { cs = M.createCase(0); an = M.analyse(cs); sealT = 0; wipe(); },
            destroy() { sparks.clear(); },
        };
    },
};
