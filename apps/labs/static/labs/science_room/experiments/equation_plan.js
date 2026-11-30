// Kimya · Reaksiya konstruktoru — «plan»: yazılan mətndən tam reaksiya təsviri.
//   1) kit.chem.parseEquation; tam tənlikdirsə — tarazlanır (mümkün deyilsə səbəbi deyilir);
//   2) yalnız reagentlərdirsə — məhsullar bazadan (equation_data.js), olmasa qaydalardan (equation_rules.js);
//   3) növ, ΔH, müşahidələr, səhnə (qab, alov, qaz, çöküntü, rəng), kütlə cədvəli hesablanır.
// Kalorimetr modeli (sulu məhlul): reaksiyanın 0,02 mol «dəsti» 100 q məhlulda gedir →
// ΔT = −ΔH · 0,02 · 1000 / (100 · 4,18) °C (qaynama və donma ilə məhdudlanır).
import {REACTIONS, TYPES, PRESETS, PALETTE, selfCheck as dbCheck} from "./equation_data.js";
import {createRules} from "./equation_rules.js";

const TOXIC = new Set(["Cl2", "NO2", "SO2", "H2S", "CO", "NH3", "NO", "Br2"]);
const GAS_COLOR = {Cl2: "sarı-yaşıl", NO2: "qonur", Br2: "qırmızı-qonur", I2: "bənövşəyi"};
const HOOD = "Zəhərli qaz ayrılır — yalnız sorucu şkafda aparılır.";
const ACID = "Turşu və qələvi ilə işləyərkən qoruyucu eynək və əlcək taxın.";
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

export function createPlanner(chem) {
    const rules = createRules(chem);
    const parse = s => chem.parseFormula(s);
    const keyOf = list => list.map(f => rules.akey(f.atoms)).sort().join("+");
    const byKey = new Map(), all = [];
    for (const r of REACTIONS) {
        const eq = chem.parseEquation(r.eq);
        const b = eq.ok && eq.right.length ? chem.balance(eq.left, eq.right) : {ok: false};
        if (!b.ok) continue;
        const rec = {r, left: eq.left, right: eq.right, lkey: keyOf(eq.left), pkey: keyOf(eq.right)};
        all.push(rec);
        const keys = r.keys ? r.keys.map(k => keyOf(chem.parseEquation(k).left)) : [rec.lkey];
        for (const k of keys) if (!byKey.has(k)) byKey.set(k, rec);
    }

    function fail(error, kind = "error") { return {ok: false, error, kind}; }

    function resolve(text) {
        const eq = chem.parseEquation(text);
        if (!eq.ok) return fail(eq.error);
        if (eq.left.length > 4 || eq.right.length > 6) return fail("Çox maddə yazılıb: ən çoxu 4 reagent və 6 məhsul.");
        for (const side of [eq.left, eq.right]) {
            const seen = new Set();
            for (const f of side) { const k = rules.akey(f.atoms); if (seen.has(k)) return fail(`${f.text} eyni tərəfdə iki dəfə yazılıb.`); seen.add(k); }
        }
        return eq.right.length ? full(eq, text) : reagents(eq, text);
    }

    function full(eq, text) {
        const els = side => new Set(side.flatMap(f => Object.keys(f.atoms)));
        const L = els(eq.left), R = els(eq.right);
        for (const [a, b, here, there] of [[L, R, "sol", "sağ"], [R, L, "sağ", "sol"]]) {
            for (const el of a) if (!b.has(el)) return fail(`Tarazlamaq mümkün deyil: ${el} (${rules.elName(el)}) ${here} tərəfdə var, ${there} tərəfdə isə yoxdur — atomlar yox ola və ya yoxdan yarana bilməz.`, "unbalanceable");
        }
        const typed = [...eq.left, ...eq.right].map(f => f.coef);
        const b = chem.balance(eq.left, eq.right);
        let coefs = b.coefs;
        if (!b.ok && b.reason === "many" && chem.isBalanced(eq.left, eq.right)) coefs = typed;
        else if (!b.ok && b.reason === "many") return fail("Bu tənliyin yeganə əmsal dəsti yoxdur (bir neçə ayrı reaksiyanın cəmidir). Əmsalları özünüz yazın — yoxlayım.", "unbalanceable");
        else if (!b.ok) return fail("Bu maddələrlə atomların sayını bərabərləşdirmək olmur — düsturları yoxlayın (məhsullardan biri səhv yazılıb).", "unbalanceable");
        const lk = keyOf(eq.left), pk = keyOf(eq.right);
        const rec = all.find(x => x.lkey === lk && x.pkey === pk);
        let meta = {source: "user"};
        if (rec) meta = {...rec.r, source: "db"};
        else {
            const pr = rules.predict(eq.left);
            if (pr?.products && keyOf(pr.products.map(parse)) === pk) meta = {...pr, t: pr.type, source: "rule"};
            else if (pr?.none) meta.warn = `Diqqət: tənlik formal olaraq tarazdır, amma bu reaksiya əslində getmir. ${pr.none}`;
            else if (byKey.get(lk) || pr?.products) meta.warn = `Diqqət: bu reagentlərdən adətən başqa məhsullar alınır (${(byKey.get(lk)?.right || pr.products.map(parse)).map(f => f.text).join(" + ")}). Tənlik yazdığınız kimi tarazlandı.`;
        }
        return build({text, mode: "full", left: eq.left, right: eq.right, coefs, typed, meta, reversible: eq.reversible || !!meta.rev});
    }

    function reagents(eq, text) {
        const lk = keyOf(eq.left), rec = byKey.get(lk);
        const noCoef = list => list.map(f => ({...f, coef: 1}));
        if (rec) {
            const own = new Set(rec.left.map(f => rules.akey(f.atoms)));
            const left = eq.left.filter(f => own.has(rules.akey(f.atoms)));
            const full_ = left.length === rec.left.length ? left : rec.left;
            const b = chem.balance(full_, rec.right);
            return build({text, mode: "reagents", left: noCoef(full_), right: rec.right, coefs: b.coefs, meta: {...rec.r, source: "db"},
                cats: eq.left.filter(f => !own.has(rules.akey(f.atoms))), reversible: !!rec.r.rev});
        }
        const pr = rules.predict(eq.left);
        if (pr?.products) {
            const right = pr.products.map(parse), b = chem.balance(eq.left, right);
            if (b.ok) return build({text, mode: "reagents", left: noCoef(eq.left), right, coefs: b.coefs, meta: {...pr, t: pr.type, source: "rule"}});
        }
        if (pr?.none) return build({text, mode: "reagents", left: noCoef(eq.left), right: [], coefs: eq.left.map(() => 1), meta: {t: "none", source: "rule"}, none: pr.none});
        if (eq.left.length === 1) {
            const fl = rules.flameOf(eq.left[0]);
            if (fl) return build({text, mode: "reagents", left: noCoef(eq.left), right: [], coefs: [1], meta: {t: "flame", source: "rule", show: "flametest", flame: fl.color, dur: 6}, flameTest: fl});
            return fail("Yalnız bir maddə yazılıb və o, qızdırıldıqda parçalanmır. İkinci reagenti əlavə edin, məsələn: " + eq.left[0].text + " + HCl", "unknown");
        }
        return fail(pr?.ask || "Bu reagentlər üçün məhsulları proqnozlaşdıra bilmədim. Məhsulları da yazın (A + B -> C + D) — tənliyi tarazlayıb molekul modelini göstərərəm.", "unknown");
    }

    function build({text, mode, left, right, coefs, typed, meta, cats = [], reversible = false, none = null, flameTest = null}) {
        const n = left.length;
        const lookL = left.map(f => rules.appearance(f));
        // Tək duz/əsas (parçalanma, alov sınağı) quru kristal kimi götürülür, məhlul kimi yox.
        if (n === 1 && lookL[0].st === "aq" && ["salt", "base"].includes(rules.classify(left[0]).kind)) lookL[0] = {st: "s", form: "powder", color: lookL[0].color || "#f4f4f0"};
        let aq = meta.t !== "burn" && lookL.some(l => l.st === "aq" || l.st === "l") && !left.every((f, i) => lookL[i].st === "l" && rules.classify(f).kind === "organic");
        if (meta.setup && ["jar", "jet", "dish", "tube"].includes(meta.setup)) aq = false;
        const lookR = right.map(f => rules.appearance(f, aq));
        const gasIn = lookL.some(l => l.st === "g");
        const marks = right.map((f, i) => (lookR[i].st === "g" && !gasIn ? "↑" : lookR[i].st === "s" && aq ? "↓" : ""));
        const species = [...left, ...right].map((f, i) => ({
            f, side: i < n ? "L" : "R", coef: coefs[i], name: rules.nameOf(f), look: i < n ? lookL[i] : lookR[i - n],
            M: f.mass, m: f.mass * coefs[i], mark: i < n ? "" : marks[i - n],
        }));
        const type = none ? "none" : meta.t || rules.typeOf(left, right);
        const hasO2 = left.some(f => f.source === "O2");
        // ΔH: bazadan; qayda/istifadəçi tənliyi üçün — yalnız sulu mühitdə və ya ion birləşməsi olmayanda cədvəldən.
        let dH = meta.dH ?? null;
        const ionic = [...left, ...right].some(f => ["acid", "base", "salt"].includes(rules.classify(f).kind));
        if (dH == null && meta.source !== "db" && right.length && (aq || !ionic)) dH = rules.enthalpy(left, right, coefs);
        if (dH != null) dH = Math.round(dH);
        const sign = none || flameTest ? 0 : dH != null ? Math.sign(dH) : meta.s ?? (type === "burn" ? -1 : 0);

        // ── görünən əlamətlər ───────────────────────────────────────────────
        const gi = lookR.findIndex((l, i) => l.st === "g" && !left.some(f => f.source === right[i].source));
        const gas = gi >= 0 && (!gasIn || aq) ? {f: right[gi], name: rules.nameOf(right[gi]), color: lookR[gi].color, colorName: GAS_COLOR[right[gi].source] || "rəngsiz"} : null;
        const pi = aq ? lookR.findIndex(l => l.st === "s") : -1;
        const ppt = pi >= 0 ? {f: right[pi], name: rules.nameOf(right[pi]), color: rules.pptColor(right[pi])[0], colorName: rules.pptColor(right[pi])[1]} : null;
        const colL = lookL.find(l => l.st === "aq" && l.color), colR = lookR.find(l => l.st === "aq" && l.color);
        let liq = none ? null : meta.liq || (aq && (colL || colR) ? [colL?.color || null, colR?.color || null] : null);
        if (meta.ind) liq = ["#e8408f", null];
        const dry = !aq;
        const auto = () => {
            const st = lookL.map(l => l.st);
            if (aq) return gas && st.includes("s") ? "flask" : "beaker";
            if (left.length === 1) return "tube";
            if (st.every(s => s === "g")) return type === "burn" ? "jet" : "jar";
            if (st.includes("g")) return type === "burn" ? (st.includes("s") || st.includes("l") ? "dish" : "jet") : "jar";
            return "dish";
        };
        const setup = meta.setup || auto();
        const simple = left.some(f => ["metal", "nonmetal"].includes(rules.classify(f).kind));
        const burning = dry && !none && (hasO2 || (type === "comb" && simple && /t°/.test(meta.cond || "")));
        const flame = meta.flame ?? (type === "burn" ? "#ff9a2e" : null);
        const glow = meta.glow ?? (burning && !flame && meta.source !== "db" ? 1 : 0);
        const heated = /t°|°C/.test(meta.cond || meta.cat || "") || setup === "tube";
        let dT = 0, Tmax = 20;
        if (aq && !none) {
            dT = meta.cold ? -40 : dH != null ? Math.max(-18, Math.min(75, -dH * 0.0478)) : sign * -6;
            Tmax = 20 + dT;
        } else if (!none) Tmax = meta.T || (flame ? 1200 : glow ? 900 : heated ? 420 : sign < 0 ? 60 : 20);
        const vis = {
            setup, show: meta.show || null, aq, gas, ppt, liq, flame, glow, heated,
            sparks: meta.sparks ?? (burning && glow ? 1 : 0), smoke: meta.smoke || (gas?.color && dry ? gas.color : null),
            boom: meta.boom || 0, light: meta.light || 0, foam: meta.foam || 0, steam: meta.steam || 0, glitter: meta.glitter || null,
            tree: meta.tree || null, cold: !!meta.cold, ind: !!meta.ind, dT, Tmax, dur: none ? 3 : meta.dur || 7,
        };

        // ── mətnlər ─────────────────────────────────────────────────────────
        const withMarks = right.map((f, i) => ({...f, mark: marks[i]}));
        const eqText = flameTest ? `${left[0].text} — alov sınağı` : none ? left.map(f => f.text).join(" + ") + " ↛" : chem.equationText(left, withMarks, {coefs, reversible});
        const notes = [];
        if (none) notes.push("Görünən dəyişiklik yoxdur: nə qaz, nə çöküntü, nə rəng, nə də istilik.");
        if (flameTest) notes.push(`Alov ${flameTest.name} rəngə boyanır — ${rules.elName(flameTest.el)} atomlarının şüalanması.`, "Bu, kimyəvi reaksiya deyil: qızmış atomların elektronları həyəcanlanır və geri qayıdanda müəyyən rəngli işıq buraxır. Atəşfəşanlığın rəngləri belə alınır.");
        if (meta.note) notes.push(meta.note + ".");
        if (gas && !/qaz|hidrogen|oksigen|CO₂|ammonyak/i.test(meta.note || "")) notes.push(`${cap(gas.colorName)} qaz ayrılır: ${gas.name} (${gas.f.text}↑).`);
        if (ppt && !/çök/i.test(meta.note || "")) notes.push(`${cap(ppt.colorName)} çöküntü əmələ gəlir: ${ppt.name} (${ppt.f.text}↓).`);
        if (liq && !meta.liq && !meta.ind && colL?.color !== colR?.color && !/rəng|mavi|yaşıl/i.test(meta.note || "")) notes.push(`Məhlulun rəngi dəyişir: ${colL?.colorName || "rəngsiz"} → ${colR?.colorName || "rəngsiz"}.`);
        if (aq && Math.abs(dT) >= 1) notes.push(dT > 0 ? `Məhlul isinir: təxminən +${Math.round(dT)} °C (100 q məhlulda 0,02 mol).` : `Məhlul soyuyur: təxminən ${Math.round(dT)} °C.`);
        const short = [];
        if (none) short.push("dəyişiklik yoxdur");
        if (flameTest) short.push(`alov ${flameTest.name}`);
        if (vis.boom >= 1) short.push("partlayış");
        if (flame && !flameTest) short.push("alov");
        if (vis.light) short.push("parlaq işıq");
        if (gas) short.push(`qaz ↑ ${gas.f.text}`);
        if (ppt) short.push(`çöküntü ↓ ${ppt.f.text} (${ppt.colorName})`);
        if (vis.foam) short.push("köpük");
        if (liq && liq[0] !== liq[1]) short.push("rəng dəyişir");
        if (vis.smoke && !gas) short.push("tüstü");
        if (vis.glow && !flame) short.push("közərmə");
        if (!short.length) short.push(sign < 0 ? "istilik ayrılır" : sign > 0 ? "istilik udulur" : "görünən əlamət zəifdir");
        let safety = meta.safe || null;
        if (!safety && !none && !flameTest) {
            if ([...left, ...right].some(f => TOXIC.has(f.source))) safety = HOOD;
            else if (left.some(f => { const c = rules.classify(f); return (c.kind === "acid" || c.kind === "base") && c.sol === "s"; })) safety = ACID;
        }
        const mL = species.filter(s => s.side === "L").reduce((a, s) => a + s.m, 0);
        let mR = species.filter(s => s.side === "R").reduce((a, s) => a + s.m, 0);
        if (Math.abs(mL - mR) < 1e-6) mR = mL;                 // riyazi olaraq bərabərdir — yuvarlaqlaşdırma fərqi görünməsin
        return {
            ok: true, text, mode, left, right, coefs, typed: typed || null, fixed: !!typed && typed.some((c, i) => c !== coefs[i]),
            cats: cats.map(f => ({f, name: rules.nameOf(f), look: rules.appearance(f)})), species, reversible,
            eqText, type, typeLabel: TYPES[type] + (type === "comb" && hasO2 && (flame || glow) ? " (yanma)" : ""),
            cond: meta.cat || meta.cond || "", why: meta.why || "", warn: meta.warn || "", source: meta.source,
            dH, sign, none, flameTest, vis, notes, obsShort: short.join("; "), safety, massL: mL, massR: mR,
            danger: vis.boom >= 1 || /müəllim nümayişi/.test(safety || ""),
        };
    }

    /** Tam özünüyoxlama: baza + hər yazının reagentlərdən tapılması + hazır nümayişlər + palitra. */
    function selfCheck() {
        const res = dbCheck(chem), failures = res.failures.slice();
        for (const rec of all) {
            const keys = rec.r.keys || [rec.left.map(f => f.source).join(" + ")];
            for (const k of keys) {
                const p = resolve(k);
                if (!p.ok || p.source !== "db") { failures.push(`${k}: bazadan tapılmadı (${p.error || p.source})`); continue; }
                if (!chem.isBalanced(p.left, p.right, p.coefs)) failures.push(`${k}: plan taraz deyil`);
                if (Math.abs(p.massL - p.massR) > 1e-6) failures.push(`${k}: kütlə balansı`);
            }
            const fullText = rec.r.eq, pf = resolve(fullText);
            if (!pf.ok || pf.source !== "db") failures.push(`${fullText}: tam tənlik bazaya uyğun gəlmədi`);
        }
        let presets = 0;
        for (const g of PRESETS) for (const item of g.items) {
            presets++;
            const p = resolve(item);
            if (!p.ok) failures.push(`nümayiş «${item}»: ${p.error}`);
            else if (g.group.startsWith("Getmir") && !p.none) failures.push(`nümayiş «${item}»: reaksiya getməməli idi`);
            else if (g.group === "Alov sınağı" && !p.flameTest) failures.push(`nümayiş «${item}»: alov sınağı deyil`);
            else if (!g.group.startsWith("Getmir") && g.group !== "Alov sınağı" && (p.none || !p.right.length)) failures.push(`nümayiş «${item}»: məhsul yoxdur`);
        }
        for (const f of PALETTE) if (!parse(f).ok) failures.push(`palitra «${f}» oxunmadı`);
        return {total: res.total, presets, palette: PALETTE.length, failures};
    }

    return {resolve, selfCheck, rules};
}
