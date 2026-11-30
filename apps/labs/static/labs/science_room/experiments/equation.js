// Kimya · Reaksiya konstruktoru. Müəllim reagentləri («Zn + HCl») və ya tam tənliyi
// («Fe2O3 + Al -> Al2O3 + Fe») yazır — reaksiya «canlanır»:
//   • lövhədə tənlik tarazlanır (kit.chem.balance: element/yük balansı matrisinin tam ədədli həlli);
//   • yalnız reagentlər yazılıbsa məhsullar 100+ reaksiyalıq bazadan, olmasa məktəb qaydalarından
//     (aktivlik sırası, həllolma cədvəli, turşu–əsas, oksidlər, yanma, parçalanma) proqnozlaşdırılır;
//   • laboratoriya səhnəsi müşahidəni göstərir (qaz, çöküntü, rəng, alov, partlayış, temperatur);
//   • molekul modelində atomlar reagentlərdən məhsullara keçir — atom sayı və kütlə saxlanılır.
// Temperatur: kalorimetr modeli (equation_plan.js); ΔH — 298 K üçün cədvəl qiymətləri (ΔfH°).
import {createPlanner} from "./equation_plan.js";
import {PRESETS, PALETTE} from "./equation_data.js";
import {createScene} from "./equation_scene.js";
import {createMolView} from "./equation_mol.js";
import {createBoard} from "./equation_board.js";
import {createGear, BENCH, VX} from "./equation_gear.js";

/** Bazanın və hazır nümayişlərin özünüyoxlaması (test üçün): selfCheck(kit.chem) → {total, presets, failures}. */
export function selfCheck(chem) { return createPlanner(chem).selfCheck(); }

const DEFAULT = "Zn + HCl";
const SIDE_RECT = {x: 762, y: 62, w: 416, h: 474}, BIG_RECT = {x: 20, y: 168, w: 1160, h: 382};

export default {
    id: "equation",
    title: "Reaksiya konstruktoru",
    goal: "İstədiyiniz reagentləri və ya tam tənliyi yazın — reaksiya tarazlansın, laboratoriyada və molekul modelində canlansın.",
    tasks: [
        {id: "run", text: "Reagentləri yazın (məsələn: Zn + HCl) və reaksiyanı başladın"},
        {id: "balance", text: "Tam tənlik yazın (məsələn: Fe2O3 + Al -> Al2O3 + Fe) və əmsalların tarazlanmasını izləyin"},
        {id: "gas", text: "Qaz ayrılan reaksiya aparın"},
        {id: "precip", text: "Çöküntü əmələ gətirən reaksiya aparın"},
        {id: "noreact", text: "Reaksiyaya GİRMƏYƏN cütlük tapıb sınayın və səbəbini oxuyun (məsələn: Cu + HCl)"},
        {id: "types", text: "Ən azı 4 müxtəlif növdən reaksiya aparıb jurnalda növləri, ΔH işarəsini və kütlə balansını müqayisə edin"},
    ],
    mount(ctx) {
        const {stage, kit} = ctx, {draw, fx, chem} = kit, fmt = kit.fmt;
        const planner = createPlanner(chem), G = createGear(kit);
        const saved = ctx.saved || {};
        const st = {plan: null, view: saved.view === "mol" ? "mol" : "both", ran: false};
        const particles = stage.add(fx.createParticles({z: 60}));
        particles.max = 900;
        const board = createBoard({kit, chem});
        const mol = createMolView({kit, chem, rules: planner.rules, sound: ctx.sound});
        const scene = createScene({ctx, stage, particles, hooks: {
            kindOf: f => planner.rules.classify(f).kind,
            onState() { ctx.hint(""); },
            onReact() { mol.run(() => ctx.changed()); ctx.announce(st.plan.notes[0] || ""); },
            onDone() { logRun(); },
        }});
        const pretty = text => text.split(/\s*\+\s*/).map(s => chem.formulaText(s)).join(" + ");

        // ── səhnə qatları ───────────────────────────────────────────────────
        stage.on("background", g => draw.room(g, stage.W, stage.H, {benchY: BENCH, shelf: false, window: false, tint: "#e6eef3"}));
        stage.add({z: 2, draw(g) { board.draw(g); }});
        stage.add({z: 10, draw(g) { if (st.view === "both") scene.draw(g); }});
        stage.add({z: 66, draw(g) { if (st.view === "both") { scene.front(g); idleCue(g); } benchFront(g); }});
        stage.add({z: 80, draw(g) { mol.draw(g); }});
        const startBtn = stage.add({
            x: VX + 65, y: BENCH + 84, w: 236, h: 38, z: 90, cursor: "pointer",
            onClick() { start(); },
            draw(g, s, {hovered}) {
                const S = scene.S, idle = S.state === "idle", busy = S.state === "adding" || S.state === "reacting";
                const pulse = idle ? 0.5 + 0.5 * Math.sin(stage.time * 4) : 0;
                const x = this.x - this.w / 2, y = this.y - this.h;
                if (idle) { g.fillStyle = `rgba(37,99,235,${0.18 * pulse})`; draw.roundRect(g, x - 6 - pulse * 3, y - 6 - pulse * 3, this.w + 12 + pulse * 6, this.h + 12 + pulse * 6, 26); g.fill(); }
                g.fillStyle = busy ? "#475569" : hovered ? "#1d4ed8" : "#2563eb"; draw.roundRect(g, x, y, this.w, this.h, 20); g.fill();
                g.font = draw.font(15, 800); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
                g.fillText(busy ? "Reaksiya gedir…" : S.state === "done" ? "↻  Yenidən apar" : "▶  Reaksiyanı başlat", this.x, y + this.h / 2 + 1);
                g.textBaseline = "alphabetic";
            },
        });

        function idleCue(g) {
            const S = scene.S;
            if (S.state !== "idle" || !S.tiles.length || stage.dragging) return;
            const last = S.tiles[S.tiles.length - 1], x0 = last.home.x + 10, x1 = VX - 30, y = BENCH - 280, k = (stage.time * 0.9) % 1;
            g.globalAlpha = 0.55; g.setLineDash([6, 8]); g.lineDashOffset = -stage.time * 30;
            g.strokeStyle = "#2563eb"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0, BENCH - 124); g.quadraticCurveTo((x0 + x1) / 2 - 20, y - 70, x1, y + 20); g.stroke();
            g.fillStyle = "#2563eb"; g.beginPath(); g.moveTo(x1 + 4, y + 30); g.lineTo(x1 - 12, y + 18); g.lineTo(x1 + 4, y + 10); g.closePath(); g.fill();
            g.setLineDash([]); g.globalAlpha = 0.9 - k * 0.5;
            draw.tag(g, "qaba sürükləyin", (x0 + x1) / 2 - 10, y - 26, {size: 13, bg: "rgba(37,99,235,.92)", color: "#fff"});
            g.globalAlpha = 1;
        }
        function benchFront(g) {
            const p = st.plan, S = scene.S;
            if (!p) return;
            g.textAlign = "left"; g.textBaseline = "alphabetic";
            // vəziyyət sətri
            let text = "", color = "#e2e8f0";
            if (S.state === "idle") text = "Reagentləri qaba sürükləyin və ya «Reaksiyanı başlat» düyməsini basın.";
            else if (S.state === "adding") text = "Reagentlər əlavə olunur…";
            else if (S.state === "reacting") text = p.none ? "Müşahidə edin: dəyişiklik varmı?" : p.notes[0] || "";
            else if (p.none) { text = "Reaksiya getmir. " + p.none; color = "#fcd34d"; }
            else if (p.flameTest) { text = p.notes[0]; color = "#a7f3d0"; }
            else { text = "Məhsullar: " + p.species.filter(s => s.side === "R").map(s => `${s.name} (${s.f.text}${s.mark})`).join(", ") + "."; color = "#a7f3d0"; }
            g.font = draw.font(13.5, 700); g.fillStyle = color;
            G.wrap(g, text, 20, p.safety ? BENCH + 105 : BENCH + 116, 728, 16, 2);
            if (p.safety) {
                const amber = p.danger;
                g.fillStyle = amber ? "rgba(251,191,36,.16)" : "rgba(148,163,184,.14)"; draw.roundRect(g, 14, BENCH + 127, 734, 31, 8); g.fill();
                g.strokeStyle = amber ? "rgba(251,191,36,.55)" : "rgba(148,163,184,.4)"; g.lineWidth = 1; g.stroke();
                G.goggles(g, 40, BENCH + 144, amber ? "#fbbf24" : "#cbd5e1");
                g.font = draw.font(11.5, 700); g.fillStyle = amber ? "#fde68a" : "#e2e8f0";
                G.wrap(g, "Təhlükəsizlik: " + p.safety, 68, BENCH + 140, 674, 13, 2);
            }
            energy(g, p, S);
        }
        /** Enerji diaqramı: reagentlərin və məhsulların entalpiya səviyyələri, ΔH oxu. */
        function energy(g, p, S) {
            const x = 768, y = BENCH + 34, w = 404, h = 120;
            g.fillStyle = "rgba(15,23,42,.55)"; draw.roundRect(g, x, y, w, h, 10); g.fill();
            g.font = draw.font(13, 800); g.fillStyle = "#cbd5e1"; g.textAlign = "left";
            g.fillText("Enerji diaqramı", x + 12, y + 20);
            if (!p.right.length) { g.font = draw.font(13, 600); g.fillStyle = "#94a3b8"; g.fillText(p.none ? "Reaksiya getmir — enerji dəyişmir." : "Kimyəvi çevrilmə yoxdur.", x + 12, y + 62); return; }
            const s = p.sign, yl = y + 70 + s * 17, yr = y + 70 - s * 17;       // ekzo: məhsul aşağıda
            const lx0 = x + 18, lx1 = x + 120, rx0 = x + 196, rx1 = x + 298, top = Math.min(yl, yr) - 22;
            g.strokeStyle = "#93c5fd"; g.lineWidth = 3; g.beginPath(); g.moveTo(lx0, yl); g.lineTo(lx1, yl); g.stroke();
            g.strokeStyle = "#86efac"; g.beginPath(); g.moveTo(rx0, yr); g.lineTo(rx1, yr); g.stroke();
            g.strokeStyle = "rgba(226,232,240,.6)"; g.lineWidth = 1.5; g.setLineDash([4, 4]);
            g.beginPath(); g.moveTo(lx1, yl); g.bezierCurveTo(lx1 + 34, yl, lx1 + 26, top, (lx1 + rx0) / 2, top); g.bezierCurveTo(rx0 - 26, top, rx0 - 34, yr, rx0, yr); g.stroke(); g.setLineDash([]);
            g.font = draw.font(12, 700); g.fillStyle = "#bfdbfe"; g.fillText("reagentlər", lx0, yl + 16);
            g.fillStyle = "#bbf7d0"; g.fillText("məhsullar", rx0, yr + 16);
            if (s) draw.arrow(g, rx1 - 10, yl, rx1 - 10, yr + (s < 0 ? -3 : 3), s < 0 ? "#f87171" : "#60a5fa", 2.5);
            g.font = draw.font(14, 800); g.fillStyle = s < 0 ? "#fca5a5" : s > 0 ? "#93c5fd" : "#cbd5e1"; g.textAlign = "right";
            g.fillText(p.dH != null ? `ΔH = ${p.dH > 0 ? "+" : "−"}${Math.abs(p.dH)} kJ` : s ? "ΔH " + (s < 0 ? "< 0" : "> 0") : "ΔH — cədvəl qiyməti yoxdur", x + w - 12, y + 20);
            g.font = draw.font(12, 700);
            if (s) { g.fillText(s < 0 ? "ekzotermik:" : "endotermik:", x + w - 12, y + 62); g.fillText(s < 0 ? "istilik ayrılır" : "istilik udulur", x + w - 12, y + 78); }
            g.textAlign = "left";
            if (S.state === "reacting" || S.state === "done") {                // gedişat nöqtəsi
                const u = S.state === "done" ? 1 : S.p, bx = fx.lerp(lx1 - 30, rx0 + 30, u);
                const by = u < 0.5 ? fx.lerp(yl, top, Math.sin(u * Math.PI)) : fx.lerp(yr, top, Math.sin(u * Math.PI));
                g.fillStyle = "#fde047"; g.beginPath(); g.arc(bx, u <= 0 ? yl : by - 5, 5, 0, 6.283); g.fill();
            }
        }

        // ── yan panel ───────────────────────────────────────────────────────
        const sec = ctx.side.section("Reaksiya");
        const input = sec.input({
            label: "Reaksiyanı yazın", value: saved.input ?? saved.plan ?? DEFAULT, placeholder: "Zn + HCl", submitLabel: "Göstər", maxLength: 110,
            hint: "Yalnız reagentlər (Zn + HCl) və ya tam tənlik (H2 + O2 → H2O). İndekslər adi rəqəmlə yazılır: H2SO4.",
            insert: [{label: "→", insert: " → "}, {label: "+", insert: " + "}, "(", ")", "2", "3", "4"],
            onInput() { ctx.changed(); }, onSubmit: text => submit(text, true),
        });
        const row = sec.row();
        row.button({label: "Reaksiyanı başlat", icon: "▶", kind: "primary", onClick: () => start()});
        row.button({label: "Təmizlə", onClick() { input.set(""); input.message(""); input.focus(); ctx.changed(); }});
        const presetChips = [];
        const addPresets = (panel, grp) => presetChips.push(panel.chips({label: grp.group, options: grp.items.map(t => ({value: t, label: pretty(t)})), value: null,
            onChange(v) { presetChips.forEach(c => { if (c.get() !== v) c.set(null); }); if (submit(v, false)) start(); }}));
        addPresets(sec, {group: "Möhtəşəm nümayişlər — bir kliklə", items: PRESETS[0].items});
        const viewChips = sec.chips({label: "Görünüş", options: [{value: "both", label: "Laboratoriya + molekullar"}, {value: "mol", label: "Molekullar (böyük)"}], value: st.view, onChange: v => setView(v)});
        const res = ctx.side.section("Nəticə");
        const partSec = ctx.side.section("Hissəciklər (molekul modeli)");
        const demo = ctx.side.section("Hazır nümayişlər", {note: "Bir kliklə: reaksiya yüklənir və dərhal başlayır."});
        PRESETS.slice(1).forEach(grp => addPresets(demo, grp));
        const pal = ctx.side.section("Reagentlər", {note: "Toxunun — maddə yazı sahəsinə əlavə olunur (A + B). Sonra «Göstər»."});
        const palBox = pal.el("div", "lab-chips");
        for (const f of PALETTE) {
            const b = pal.el("button", "lab-chip", chem.formulaText(f));
            b.type = "button"; b.title = planner.rules.nameOf(chem.parseFormula(f));
            b.addEventListener("click", () => {
                const cur = input.get();
                input.set(!cur ? f : /(\+|->|→|=)$/.test(cur) ? cur + " " + f : cur + " + " + f);
                input.message(""); ctx.sound?.play("tick", {volume: 0.5}); ctx.changed();
            });
            palBox.append(b);
        }
        pal.host.append(palBox);
        const massSec = ctx.side.section("Kütlələr və mollar");
        ctx.side.section("Necə işləyir").note("Tənliyi yazın və ya hazır nümayiş seçin. Reagent şüşələrini qaba sürükləyin (və ya «Reaksiyanı başlat»). Lövhədə əmsallar tarazlanır, sağdakı ekranda atomların reagentlərdən məhsullara keçməsi görünür. Sürgülərlə reagent sayını dəyişin — artıq qalan maddəni görəcəksiniz.");

        const table = ctx.bottom.table({columns: ["#", "Tənlik", "Növ", "Müşahidə", "ΔH", "Kütlə balansı"], max: 60, empty: "Hələ reaksiya aparılmayıb — reagentləri yazın və başladın."});
        if (Array.isArray(saved.rows)) table.load(saved.rows);

        function title(panel, text) { panel.clear(); panel.host.append(panel.el("h4", "lab-sec-title", text)); }
        function showResult(p) {
            title(res, "Nəticə");
            res.note(p.eqText, "key");
            res.note(`Növ: ${p.typeLabel}${p.cond ? ` · şərt: ${p.cond}` : ""} · ${{db: "reaksiyalar bazası", rule: "qayda ilə proqnoz", user: "sizin tənliyiniz"}[p.source]}`);
            if (p.fixed) res.note("Əmsallar düzəldildi: " + p.species.map((s, i) => `${p.typed[i]} → ${s.coef}`).join(", ") + ".", "ok");
            if (p.none) res.note(p.none, "warn");
            if (p.warn) res.note(p.warn, "warn");
            if (p.why) res.note("Qayda: " + p.why);
            for (const n of p.notes) res.note("• " + n);
            if (p.right.length) res.note(p.dH != null ? `ΔH = ${p.dH > 0 ? "+" : "−"}${fmt(Math.abs(p.dH))} kJ — ${p.dH < 0 ? "ekzotermik (istilik ayrılır)" : "endotermik (istilik udulur)"}.` : p.sign ? `ΔH ${p.sign < 0 ? "< 0 — ekzotermik (istilik ayrılır)" : "> 0 — endotermik (istilik udulur)"}; dəqiq cədvəl qiyməti verilmir.` : "ΔH: etibarlı cədvəl qiyməti yoxdur.", p.sign < 0 ? "ok" : "");
            if (p.safety) res.note("Təhlükəsizlik: " + p.safety, "warn");
        }
        function showMass(p) {
            title(massSec, "Kütlələr və mollar (1 dəst)");
            if (!p.right.length) { massSec.note("Reaksiya getmədiyi üçün kütlə cədvəli qurulmur: reagentlər dəyişməz qalır."); return; }
            const wrap = massSec.el("div", "lab-table-wrap"), tb = massSec.el("table", "lab-table"), head = massSec.el("tr"), body = massSec.el("tbody");
            for (const c of ["Maddə", "n, mol", "M, q/mol", "m, q"]) head.append(massSec.el("th", null, c));
            const thead = massSec.el("thead"); thead.append(head);
            const line = cells => { const tr = massSec.el("tr"); cells.forEach(c => tr.append(massSec.el("td", null, c))); body.append(tr); return tr; };
            for (const side of ["L", "R"]) {
                for (const s of p.species.filter(x => x.side === side)) line([s.f.text, String(s.coef), fmt(s.M, 2), fmt(s.m, 2)]);
                line([side === "L" ? "Reagentlər cəmi" : "Məhsullar cəmi", "", "", fmt(side === "L" ? p.massL : p.massR, 2)]).className = "is-new";
            }
            tb.append(thead, body); wrap.append(tb); massSec.host.append(wrap);
            massSec.note(`Kütlənin saxlanması qanunu: ${fmt(p.massL, 2)} q = ${fmt(p.massR, 2)} q ✓`, "ok");
        }
        function showParticles(p) {
            title(partSec, "Hissəciklər (molekul modeli)");
            if (!p.right.length) { partSec.note("Reaksiya getmir: hissəciklər toqquşur, amma yeni maddə yaranmır."); return; }
            const sliders = [];
            const sync = () => { sliders.forEach((s, i) => s.set(mol.counts()[i])); info.set(describe()); };
            if (mol.maxSets() > 1) partSec.slider({label: "Dəst sayı (tam reaksiya)", min: 1, max: mol.maxSets(), step: 1, value: mol.defaultSets(), digits: 0,
                onInput(v) { mol.setCounts(p.left.map((f, i) => p.coefs[i] * v)); sync(); }, onChange: () => ctx.changed()});
            p.left.forEach((f, i) => sliders.push(partSec.slider({label: `${f.text} hissəcikləri`, min: 0, max: mol.maxCount(i), step: 1, value: mol.counts()[i], digits: 0,
                onInput(v) { const c = mol.counts(); c[i] = v; mol.setCounts(c); info.set(describe()); }, onChange: () => ctx.changed()})));
            const info = partSec.note(describe(), "key");
        }
        function describe() {
            const s = mol.stats();
            if (!s.sets) return "Reagentlərdən biri çatmır — reaksiya üçün hər reagentdən ən azı əmsalı qədər hissəcik lazımdır.";
            return `${s.sets} dəst reaksiyaya girəcək.` + (s.left.length ? ` Artıq qalacaq: ${s.left.map(l => `${l.n} ${l.f.text}`).join(", ")}.` : " Artıq qalan yoxdur — reagentlər stexiometrik nisbətdədir.") + (s.limiting ? ` Məhdudlaşdırıcı reagent: ${s.limiting.text}.` : "");
        }

        // ── məntiq ──────────────────────────────────────────────────────────
        function setView(v) {
            st.view = v;
            mol.setRect(v === "mol" ? BIG_RECT : SIDE_RECT);
            particles.hidden = v === "mol";
            scene.setInert(v === "mol");
            ctx.changed();
        }
        function load(p, animate, counts) {
            st.plan = p; st.ran = false;
            board.setPlan(p, animate);
            scene.setPlan(p);
            mol.setPlan(p, Array.isArray(counts) && counts.length === p.left.length ? counts.map((c, i) => fx.clamp(Math.round(Number(c) || 0), 0, 60)) : null);
            scene.setInert(st.view === "mol");
            showResult(p); showMass(p); showParticles(p);
        }
        /** Mətni oxuyub planı yükləyir. Uğurludursa true. */
        function submit(text, typed) {
            const t = (text || "").trim();
            const p = planner.resolve(t);
            if (!p.ok) {
                input.message(p.error, "error");
                board.setError(t || "?", p.error);
                ctx.sound?.play("error"); ctx.announce(p.error);
                return false;
            }
            input.set(t);
            input.message(p.none ? "Reaksiya getmir — səbəbi «Nəticə» bölməsində. Sınamaq üçün başladın." : p.fixed ? "Tənlik tarazlandı — əmsallar düzəldildi." : p.mode === "full" ? "Tənlik tarazdır ✓" : p.flameTest ? "Alov sınağı — başlatmaq üçün düyməni basın." : "Məhsullar tapıldı və tənlik tarazlandı ✓", p.none ? "" : "ok");
            if (typed) presetChips.forEach(c => c.set(null));
            load(p, true);
            if (p.mode === "full") ctx.complete?.("balance");
            ctx.hint(""); ctx.changed();
            return true;
        }
        function start() {
            const S = scene.S;
            if (S.state === "adding" || S.state === "reacting") return;
            if (input.get() !== (st.plan?.text ?? "") && !submit(input.get(), true)) return;
            ctx.hint("");
            scene.start();
        }
        function logRun() {
            const p = st.plan, n = table.rows().length + 1;
            const dh = p.dH != null ? `${p.dH > 0 ? "+" : "−"}${fmt(Math.abs(p.dH))} kJ (${p.dH < 0 ? "ekzo" : "endo"})` : p.sign ? (p.sign < 0 ? "ekzotermik" : "endotermik") : "—";
            table.add([n, p.eqText, p.typeLabel, p.none ? "dəyişiklik yoxdur: " + p.none : p.obsShort, p.right.length ? dh : "—", p.right.length ? `${fmt(p.massL, 2)} q = ${fmt(p.massR, 2)} q ✓` : "—"]);
            st.ran = true;
            if (p.none) ctx.complete?.("noreact");
            else if (!p.flameTest) {
                if (p.mode === "reagents") ctx.complete?.("run");
                if (p.vis.gas) ctx.complete?.("gas");
                if (p.vis.ppt) ctx.complete?.("precip");
            }
            checkTypes();
            ctx.announce(p.none ? "Reaksiya getmir" : "Reaksiya başa çatdı: " + p.obsShort);
            ctx.changed();
        }
        function checkTypes() {
            const kinds = new Set(table.rows().map(r => r[2].replace(/\s*\(.*\)$/, "")).filter(t => t !== "reaksiya getmir" && t !== "alov sınağı"));
            if (kinds.size >= 4) ctx.complete?.("types");
        }

        stage.on("update", (dt, real) => {
            if (board.update(real) && st.plan?.right.length) ctx.sound?.play("ding", {volume: 0.6});
            scene.update(dt, real);
            mol.update(dt);
        });

        mol.setRect(st.view === "mol" ? BIG_RECT : SIDE_RECT);
        particles.hidden = st.view === "mol";
        const first = planner.resolve(saved.plan || DEFAULT);
        load(first.ok ? first : planner.resolve(DEFAULT), false, first.ok ? saved.counts : null);
        checkTypes();
        if (!ctx.saved) ctx.hint("Reaksiyanı yazın və ya hazır nümayiş seçin, sonra «Reaksiyanı başlat».");

        return {
            save: () => ({input: input.get(), plan: st.plan?.text || DEFAULT, view: st.view, counts: mol.counts(), rows: table.rows()}),
            reset() {
                table.clear(); presetChips.forEach(c => c.set(null));
                viewChips.set("both"); setView("both");
                input.set(DEFAULT); input.message("");
                load(planner.resolve(DEFAULT), false);
            },
            destroy() { scene.destroy(); },
        };
    },
};
