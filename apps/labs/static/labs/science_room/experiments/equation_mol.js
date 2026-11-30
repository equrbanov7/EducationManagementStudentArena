// Kimya · Reaksiya konstruktoru — molekul modeli (PhET «Balancing Chemical Equations» / «Reactants,
// Products and Leftovers» üslubunda). Hər düsturdan kürə modeli qurulur (ELEMENTS rəngi/radiusu):
// ikiatomlu, mərkəzi atom + liqandlar, karbon zənciri/həlqəsi, ion birləşməsi üçün kation-anion qəfəsi.
// Reaksiya: hər «dəst» üçün əmsal qədər reagent hissəciyi görüşür, parıltı ilə atomlara ayrılır və
// HƏMİN atomlar məhsul hissəciklərinə yığılır — atom itmir, yaranmır (kütlənin saxlanması görünür).
// Reagent sayı bərabər olmayanda artıq qalan (və məhdudlaşdırıcı) reagent göstərilir.
import {AN, CAT} from "./equation_rules.js";
import {formula as drawFormula} from "./equation_gear.js";

export function createMolView({kit, chem, rules, sound}) {
    const {draw, fx} = kit, EL = chem.ELEMENTS;
    const V = {x: 762, y: 46, w: 416, h: 488};
    const rad = el => 0.35 + 0.65 * (EL[el]?.[3] ?? 1);
    const sprites = new Map(), cache = new Map();
    let plan = null, sp = [], mols = [], counts = [], live = [], base = 10, state = "idle", clock = 0, events = [], flashes = [], onDone = null, result = null, nextId = 1;

    // ── düsturdan kürə modeli ───────────────────────────────────────────────
    function molecular(atoms) {
        const out = [], els = Object.keys(atoms);
        if (els.length === 1) {
            const n = atoms[els[0]], r = rad(els[0]);
            for (let i = 0; i < n; i++) out.push(n <= 3 ? {el: els[0], x: (i - (n - 1) / 2) * r * 1.62, y: 0} : {el: els[0], x: Math.cos(i * 6.283 / n) * r * n / 3.6, y: Math.sin(i * 6.283 / n) * r * n / 3.6});
            return out;
        }
        const cands = els.filter(e => e !== "H" && e !== "O");
        const cEl = !cands.length ? "O" : atoms.C ? "C" : cands.reduce((a, b) => (atoms[b] < atoms[a] ? b : a));
        const k = atoms[cEl], rc = rad(cEl), D = rc * 1.7;
        const hOnO = cEl !== "O" && cEl !== "C" && atoms.O && atoms.H && atoms.H <= atoms.O;
        const ligs = [];
        for (const el of ["O", ...els.filter(e => e !== "O" && e !== "H" && e !== cEl), "H"]) {
            if (el === cEl || !atoms[el] || (el === "H" && hOnO)) continue;
            for (let i = 0; i < atoms[el]; i++) ligs.push(el);
        }
        const ringed = k > 6, Rr = D * k / 6.283, centers = [];
        for (let i = 0; i < k; i++) {
            const a = (i / k) * 6.283 - Math.PI / 2;
            centers.push(ringed ? {x: Math.cos(a) * Rr, y: Math.sin(a) * Rr, dir: a} : {x: (i - (k - 1) / 2) * D, y: k > 2 ? (i % 2 ? 0.3 : -0.3) * rc : 0, dir: k === 1 ? null : i === 0 ? Math.PI : i === k - 1 ? 0 : (i % 2 ? Math.PI / 2 : -Math.PI / 2)});
            out.push({el: cEl, x: centers[i].x, y: centers[i].y});
        }
        const per = centers.map(() => []);
        ligs.forEach((el, i) => per[i % k].push(el));
        let hLeft = hOnO ? atoms.H : 0;
        centers.forEach((c, ci) => {
            const m = per[ci].length;
            per[ci].forEach((el, j) => {
                let a;
                if (c.dir === null) a = m === 2 ? (cEl === "O" || (cEl === "S" && !hOnO && atoms.O === 2) ? Math.PI / 2 + (j ? 0.92 : -0.92) : j * Math.PI) : -Math.PI / 2 + (j / m) * 6.283 + (m === 4 ? Math.PI / 4 : 0);
                else if (ci > 0 && ci < k - 1 && !ringed) a = (j % 2 ? -1 : 1) * c.dir + (Math.floor(j / 2) - (Math.ceil(m / 2) - 1) / 2) * 0.9;
                else a = c.dir + (m === 1 ? 0 : (j / (m - 1) - 0.5) * Math.min(ringed ? 1.5 : 4.2, (ringed ? 0.8 : 1.5) * (m - 1)));
                const d = (rc + rad(el)) * 0.78, x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
                out.push({el, x, y});
                if (el === "O" && hLeft > 0) { hLeft--; const dh = (rad("O") + rad("H")) * 0.78; out.push({el: "H", x: x + Math.cos(a) * dh, y: y + Math.sin(a) * dh}); }
            });
        });
        return out;
    }
    const extent = list => list.reduce((m, a) => Math.max(m, Math.hypot(a.x, a.y) + rad(a.el)), 0);
    function ionic(c) {
        const centred = list => { const cx = list.reduce((s, a) => s + a.x, 0) / list.length, cy = list.reduce((s, a) => s + a.y, 0) / list.length; return list.map(a => ({el: a.el, x: a.x - cx, y: a.y - cy})); };
        const cat = c.c === "NH4" ? molecular({N: 1, H: 4}) : [{el: CAT[c.c][0], x: 0, y: 0}];
        const an = centred(molecular(chem.parseFormula(AN[c.a][0]).atoms));
        const Rc = extent(cat), Ra = extent(an), d = (Rc + Ra) * 0.8, out = [];
        const put = (grp, x, y) => grp.forEach(a => out.push({el: a.el, x: a.x + x, y: a.y + y}));
        const {nc, na} = c;
        if (Math.min(nc, na) === 1) {
            const one = nc === 1 ? cat : an, many = nc === 1 ? an : cat, m = Math.max(nc, na);
            if (m === 1) { put(cat, -d / 2, 0); put(an, d / 2, 0); return out; }
            put(one, 0, 0);
            for (let i = 0; i < m; i++) { const a = (m === 2 ? 0 : -Math.PI / 2) + (i / m) * 6.283; put(many, Math.cos(a) * d, Math.sin(a) * d); }
        } else {
            const first = nc > na ? cat : an, second = nc > na ? an : cat, total = nc + na;
            for (let i = 0; i < total; i++) put(i % 2 ? second : first, (i - (total - 1) / 2) * d, i % 2 ? d * 0.18 : -d * 0.18);
        }
        return out;
    }
    function template(f) {
        if (cache.has(f.source)) return cache.get(f.source);
        const c = rules.classify(f);
        const list = (c.kind === "salt" || c.kind === "base" || (c.kind === "oxide" && c.c)) ? ionic(c) : molecular(f.atoms);
        const cx = list.reduce((s, a) => s + a.x, 0) / list.length, cy = list.reduce((s, a) => s + a.y, 0) / list.length;
        list.forEach(a => { a.x -= cx; a.y -= cy; });
        const tpl = {atoms: list, R: extent(list), hx: list.reduce((m, a) => Math.max(m, Math.abs(a.x) + rad(a.el)), 0), hy: list.reduce((m, a) => Math.max(m, Math.abs(a.y) + rad(a.el)), 0)};
        cache.set(f.source, tpl);
        return tpl;
    }

    // ── hissəciklər ─────────────────────────────────────────────────────────
    const area = () => ({x0: V.x + 14, x1: V.x + V.w - 14, y0: V.y + 74, y1: V.y + V.h - 60});
    const piles = {L: {x: 0, y: 0, h: 0}, R: {x: 0, y: 0, h: 0}};       // bərk faza: sol — reagentlər, sağ — məhsullar
    function pileSlot(side, tpl) {
        const A = area(), p = piles[side], maxW = (A.x1 - A.x0) * 0.49, w = tpl.hx * base * 2, h = tpl.hy * base * 2;
        if (p.x + w > maxW && p.x > 0) { p.x = 0; p.y += p.h * 0.94; p.h = 0; }
        const slot = {x: side === "L" ? A.x0 + p.x + w / 2 + 2 : A.x1 - p.x - w / 2 - 2, y: A.y1 - p.y - h / 2};
        p.x += w * 0.96; p.h = Math.max(p.h, h);
        return slot;
    }
    function spawn(si, x, y, extra = {}) {
        const s = sp[si], R = s.tpl.R * base, speed = s.st === "g" ? 62 : 26, a = Math.random() * 6.283;
        const m = {id: nextId++, si, x, y, R, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, speed, rot: Math.random() * 6.283, vr: fx.rand(-0.7, 0.7) * (s.st === "g" ? 1.6 : 1),
            atoms: s.tpl.atoms.map(t => ({el: t.el})), state: "free", t: 0, glow: 0, ...extra};
        if (s.st === "s") { m.slot = pileSlot(s.side, s.tpl); m.rot = 0; m.vr = 0; m.lead = !mols.some(o => o.si === si && o.slot); }
        mols.push(m);
        live[si]++;
        return m;
    }
    const atomPos = (m, i) => {
        const t = sp[m.si].tpl.atoms[i], c = Math.cos(m.rot), s = Math.sin(m.rot);
        return {x: m.x + (t.x * c - t.y * s) * base, y: m.y + (t.x * s + t.y * c) * base};
    };
    function build() {
        mols = []; events = []; flashes = []; clock = 0; state = "idle"; result = null;
        if (!plan) return;
        const A = area();
        const totalAtoms = sp.reduce((sum, s, i) => sum + (s.side === "L" ? (counts[i] || 0) : 0) * s.tpl.atoms.length, 0) || 1;
        const maxR = Math.max(...sp.map(s => s.tpl.R));
        base = fx.clamp(Math.sqrt((V.w * (A.y1 - A.y0) * 0.4) / totalAtoms / 3.14) * 0.85, 4.5, V.w > 600 ? 25 : 17);
        base = Math.min(base, (V.w > 600 ? 130 : 84) / maxR);
        for (const k of ["L", "R"]) Object.assign(piles[k], {x: 0, y: 0, h: 0});
        live = sp.map(() => 0);
        sp.forEach((s, si) => {
            const n = s.cat ? 1 : s.side === "L" ? counts[si] || 0 : 0;
            for (let i = 0; i < n; i++) {
                let x = 0, y = 0;
                for (let tries = 0; tries < 24; tries++) {
                    x = fx.rand(A.x0 + s.tpl.R * base, A.x1 - s.tpl.R * base); y = fx.rand(A.y0 + s.tpl.R * base, A.y1 - s.tpl.R * base - 30);
                    if (!mols.some(o => Math.hypot(o.x - x, o.y - y) < o.R + s.tpl.R * base)) break;
                }
                const m = spawn(si, x, y);
                if (m.slot) { m.x = m.slot.x; m.y = m.slot.y; }
            }
        });
    }
    function stats() {
        if (!plan || plan.none || !plan.right.length) return {sets: 0, left: [], limiting: null};
        const n = plan.left.length;
        const sets = Math.min(...plan.left.map((f, i) => Math.floor((counts[i] || 0) / plan.coefs[i])));
        const left = plan.left.map((f, i) => ({f, n: (counts[i] || 0) - sets * plan.coefs[i]}));
        const ratio = plan.left.map((f, i) => (counts[i] || 0) / plan.coefs[i]);
        const min = Math.min(...ratio), uneven = ratio.some(r => r > min + 1e-9);
        return {sets, left: left.filter(l => l.n > 0), limiting: uneven && n > 1 ? plan.left[ratio.indexOf(min)] : null};
    }
    function pick(si, k, M) {
        const free = mols.filter(m => m.si === si && m.state === "free" && !m.busy).sort((a, b) => Math.hypot(a.x - M.x, a.y - M.y) - Math.hypot(b.x - M.x, b.y - M.y));
        return free.length >= k ? free.slice(0, k) : null;
    }
    function ringAround(M, list, scale) {
        const sum = list.reduce((s, R) => s + R, 0), rho = list.length === 1 ? 0 : Math.max(list[0] * 0.9, (sum / Math.PI) * scale), A = area();
        let acc = 0;
        return list.map(R => {
            const a = ((acc + R) / sum) * 6.283 - Math.PI / 2; acc += 2 * R;
            return {x: fx.clamp(M.x + Math.cos(a) * rho, A.x0 + R, A.x1 - R), y: fx.clamp(M.y + Math.sin(a) * rho, A.y0 + R, A.y1 - R)};
        });
    }
    function stepEvent(e) {
        const n = plan.left.length, A = area();
        if (e.stage === 0 && clock >= e.t) {
            const group = [];
            for (let i = 0; i < n; i++) { const got = pick(i, e.bump ? 1 : plan.coefs[i], e.M); if (!got) { e.stage = 3; return; } group.push(...got); }
            const pos = ringAround(e.M, group.map(m => m.R), 0.72);
            group.forEach((m, i) => { m.busy = true; m.state = "gather"; m.t = 0; m.from = {x: m.x, y: m.y}; m.to = pos[i]; });
            e.group = group; e.stage = 1; e.t = clock + 0.95;
        } else if (e.stage === 1 && clock >= e.t) {
            flashes.push({x: e.M.x, y: e.M.y, t: 0, bump: e.bump});
            if (e.bump) {
                e.group.forEach(m => { const a = Math.atan2(m.y - e.M.y, m.x - e.M.x) || Math.random() * 6; m.state = "free"; m.busy = false; m.vx = Math.cos(a) * m.speed * 2.4; m.vy = Math.sin(a) * m.speed * 2.4; });
                sound?.play("tick", {volume: 0.5, pitch: 0.7});
                e.stage = 3; return;
            }
            sound?.play("pop", {volume: 0.45, pitch: 0.8 + Math.random() * 0.5});
            const pool = [];
            e.group.forEach(m => { m.atoms.forEach((a, i) => pool.push({a, ...atomPos(m, i)})); live[m.si]--; mols.splice(mols.indexOf(m), 1); });
            const prods = [];
            plan.right.forEach((f, j) => { for (let c = 0; c < plan.coefs[n + j]; c++) prods.push(n + j); });
            const pos = ringAround(e.M, prods.map(si => sp[si].tpl.R * base), 1.12);
            e.made = prods.map((si, pi) => {
                const m = spawn(si, pos[pi].x, pos[pi].y, {state: "forming", rot: 0, busy: true});
                m.from = sp[si].tpl.atoms.map((t, ai) => {
                    const tx = m.x + t.x * base, ty = m.y + t.y * base;
                    let best = -1, bd = 1e9;
                    pool.forEach((p, k) => { if (p.a.el === t.el) { const d = (p.x - tx) ** 2 + (p.y - ty) ** 2; if (d < bd) { bd = d; best = k; } } });
                    const src = best >= 0 ? pool.splice(best, 1)[0] : {a: {el: t.el}, x: tx, y: ty};
                    m.atoms[ai] = src.a;                         // həmin atom — kimliyi saxlanır
                    return {x: src.x, y: src.y};
                });
                return m;
            });
            e.stage = 2; e.t = clock + 0.9;
        } else if (e.stage === 2 && clock >= e.t) {
            e.made.forEach(m => {
                const s = sp[m.si], a = Math.atan2(m.y - e.M.y, m.x - e.M.x) + fx.rand(-0.4, 0.4);
                m.state = "free"; m.busy = false; m.from = null; m.glow = 1;
                m.vx = Math.cos(a) * m.speed * 1.5; m.vy = s.st === "g" ? -Math.abs(Math.sin(a)) * m.speed * 1.8 - 20 : Math.sin(a) * m.speed * 1.5;
                if (m.y > A.y1) m.y = A.y1 - m.R;
            });
            e.stage = 3;
        }
    }
    function finish() {
        state = "done";
        result = stats();
        const cb = onDone; onDone = null;
        cb?.(result);
    }

    const api = {
        rect: V,
        setRect(r) { Object.assign(V, r); if (plan) build(); },
        /** Yeni plan. counts — reagent hissəciklərinin sayı (verilməsə 1 dəst × əmsal). */
        setPlan(p, cnt) {
            plan = p;
            sp = p ? [...p.species.map(s => ({f: s.f, side: s.side, st: s.look.st, tpl: template(s.f), coef: s.coef})), ...p.cats.map(c => ({f: c.f, side: "L", st: c.look.st, tpl: template(c.f), cat: true}))] : [];
            counts = p ? p.left.map((f, i) => cnt?.[i] ?? p.coefs[i] * api.defaultSets()) : [];
            build();
        },
        maxSets() { if (!plan) return 1; const sum = plan.left.reduce((s, f, i) => s + plan.coefs[i], 0); return Math.max(1, Math.min(6, Math.floor(40 / sum))); },
        defaultSets() { return Math.min(3, api.maxSets()); },
        maxCount(i) { return plan ? plan.coefs[i] * api.maxSets() + (plan.coefs[i] > 6 ? 0 : Math.min(4, plan.coefs[i] * 2)) : 1; },
        counts: () => counts.slice(),
        setCounts(arr) { counts = arr.slice(); build(); },
        stats, get state() { return state; }, get result() { return result; },
        reset() { build(); },
        run(done) {
            if (!plan) return;
            if (state !== "idle") build();
            state = "running"; onDone = done; clock = 0; events = [];
            const A = area(), spot = k => ({x: A.x0 + (A.x1 - A.x0) * [0.5, 0.27, 0.73][k % 3], y: A.y0 + (A.y1 - A.y0) * [0.4, 0.3, 0.52][k % 3]});
            if (plan.none) for (let k = 0; k < 3; k++) events.push({t: 0.3 + k * 1.1, stage: 0, M: spot(k), bump: true});
            else { const s = stats().sets; for (let k = 0; k < s; k++) events.push({t: 0.3 + k * Math.min(1.3, 6 / s), stage: 0, M: spot(k)}); }
            if (!events.length) finish();
        },
        update(dt) {
            if (!plan || !dt) return;
            clock += dt;
            const A = area();
            for (const m of mols) {
                m.glow = Math.max(0, m.glow - dt * 0.6);
                if (m.state === "gather") { m.t = Math.min(1, m.t + dt / 0.9); const k = fx.ease.inOutCubic(m.t); m.x = fx.lerp(m.from.x, m.to.x, k); m.y = fx.lerp(m.from.y, m.to.y, k); m.rot += m.vr * dt; continue; }
                if (m.state === "forming") { m.t = Math.min(1, m.t + dt / 0.85); continue; }
                if (m.slot) { m.x += (m.slot.x - m.x) * Math.min(1, dt * 3.2); m.y += (m.slot.y - m.y) * Math.min(1, dt * 3.2); continue; }
                const v = Math.hypot(m.vx, m.vy) || 1, k = 1 + (m.speed / v - 1) * Math.min(1, dt * 1.5);
                m.vx *= k; m.vy *= k;
                m.x += m.vx * dt; m.y += m.vy * dt; m.rot += m.vr * dt;
                if (m.x < A.x0 + m.R) { m.x = A.x0 + m.R; m.vx = Math.abs(m.vx); } else if (m.x > A.x1 - m.R) { m.x = A.x1 - m.R; m.vx = -Math.abs(m.vx); }
                if (m.y < A.y0 + m.R) { m.y = A.y0 + m.R; m.vy = Math.abs(m.vy); } else if (m.y > A.y1 - m.R) { m.y = A.y1 - m.R; m.vy = -Math.abs(m.vy); }
            }
            for (let i = 0; i < mols.length; i++) {                 // yumşaq toqquşma
                const a = mols[i];
                if (a.state !== "free" || a.slot) continue;
                for (let j = i + 1; j < mols.length; j++) {
                    const b = mols[j];
                    if (b.state !== "free" || b.slot) continue;
                    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = (a.R + b.R) * 0.88;
                    if (d >= min) continue;
                    const nx = dx / d, ny = dy / d, push = (min - d) / 2, va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
                    a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
                    if (va - vb > 0) { a.vx += (vb - va) * nx; a.vy += (vb - va) * ny; b.vx += (va - vb) * nx; b.vy += (va - vb) * ny; }
                }
            }
            for (const f of flashes) f.t += dt;
            flashes = flashes.filter(f => f.t < 0.7);
            if (state === "running") {
                events.forEach(stepEvent);
                if (events.every(e => e.stage === 3)) finish();
            }
        },
        draw(g) {
            const A = area();
            // ekran
            g.fillStyle = "rgba(15,23,42,.25)"; draw.roundRect(g, V.x + 4, V.y + 7, V.w, V.h, 18); g.fill();
            g.fillStyle = "#1f2937"; draw.roundRect(g, V.x - 7, V.y - 7, V.w + 14, V.h + 14, 20); g.fill();
            const bg = g.createLinearGradient(0, V.y, 0, V.y + V.h);
            bg.addColorStop(0, "#0d1a2c"); bg.addColorStop(1, "#16263d");
            g.fillStyle = bg; draw.roundRect(g, V.x, V.y, V.w, V.h, 13); g.fill();
            g.save(); draw.roundRect(g, V.x, V.y, V.w, V.h, 13); g.clip();
            g.fillStyle = "rgba(148,180,220,.08)";
            for (let x = V.x + 20; x < V.x + V.w; x += 28) for (let y = V.y + 76; y < A.y1; y += 28) g.fillRect(x, y, 1.6, 1.6);
            g.fillStyle = "rgba(148,180,220,.10)"; g.fillRect(V.x, A.y1 + 3, V.w, 1.5);
            g.font = draw.font(15, 800); g.fillStyle = "#dbeafe"; g.textAlign = "left"; g.textBaseline = "alphabetic";
            g.fillText("Molekul modeli", V.x + 16, V.y + 26);
            g.font = draw.font(12, 600); g.fillStyle = "rgba(191,219,254,.7)"; g.textAlign = "right";
            g.fillText("atomlar itmir və yaranmır", V.x + V.w - 16, V.y + 26);
            if (plan) {
                // canlı sayğaclar: «2 Zn · 4 HCl → 0 ZnCl₂ · 0 H₂»
                let x = V.x + 16;
                const n = plan.left.length, y = V.y + 54, fam = draw.FONT;
                sp.forEach((s, i) => {
                    if (s.cat) return;
                    if (i === n && plan.right.length) { g.fillStyle = "#93c5fd"; g.font = draw.font(15, 800); g.textAlign = "left"; g.fillText("→", x - 2, y); x += 22; }
                    const label = `${live[i]} `;
                    g.font = draw.font(14, 800); const w1 = g.measureText(label).width, w2 = drawFormula(g, s.f.text, 0, 0, 14, "", fam, false);
                    if (x + w1 + w2 + 18 > V.x + V.w - 8) return;
                    g.fillStyle = s.side === "L" ? "rgba(96,165,250,.20)" : "rgba(74,222,128,.20)"; draw.roundRect(g, x - 6, y - 16, w1 + w2 + 13, 23, 11); g.fill();
                    g.textAlign = "left"; g.font = draw.font(14, 800); g.fillStyle = "#ffe08a"; g.fillText(label, x, y);
                    drawFormula(g, s.f.text, x + w1, y, 14, "#f1f5f9", fam);
                    x += w1 + w2 + 18;
                });
                for (const m of mols) drawMol(g, m);
                for (const f of flashes) {
                    const k = f.t / 0.7;
                    if (f.bump) { g.strokeStyle = `rgba(248,113,113,${1 - k})`; g.lineWidth = 3; g.beginPath(); g.moveTo(f.x - 9, f.y - 9); g.lineTo(f.x + 9, f.y + 9); g.moveTo(f.x + 9, f.y - 9); g.lineTo(f.x - 9, f.y + 9); g.stroke(); continue; }
                    g.globalCompositeOperation = "lighter";
                    const grad = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, 30 + 90 * k);
                    grad.addColorStop(0, `rgba(255,244,200,${0.9 * (1 - k)})`); grad.addColorStop(1, "rgba(255,244,200,0)");
                    g.fillStyle = grad; g.beginPath(); g.arc(f.x, f.y, 30 + 90 * k, 0, 6.283); g.fill();
                    g.globalCompositeOperation = "source-over";
                    g.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k)})`; g.lineWidth = 2; g.beginPath(); g.arc(f.x, f.y, 14 + 70 * k, 0, 6.283); g.stroke();
                }
                // əfsanə + vəziyyət
                const elsUsed = [...new Set(sp.flatMap(s => s.tpl.atoms.map(a => a.el)))].slice(0, 7);
                let lx = V.x + 16;
                const ly = V.y + V.h - 36;
                g.textAlign = "left";
                for (const el of elsUsed) {
                    g.drawImage(sprite(el, 7), lx - 2, ly - 9, 18, 18);
                    g.font = draw.font(12.5, 700); g.fillStyle = "#cbd5e1";
                    const txt = `${el} — ${EL[el][1]}`;
                    if (lx + 20 + g.measureText(txt).width > V.x + V.w - 8) break;
                    g.fillText(txt, lx + 19, ly + 4); lx += 30 + g.measureText(txt).width;
                }
                g.font = draw.font(13.5, 700);
                const st = result || stats();
                let msg = plan.none ? "Hissəciklər toqquşur, amma yeni maddə yaranmır" : plan.flameTest ? "Kimyəvi çevrilmə yoxdur — atomlar yalnız işıq saçır" : `${st.sets} dəst reaksiyaya ${state === "done" ? "girdi ✓" : "girir"}`;
                if (st.left.length) msg += ` · artıq qalır: ${st.left.map(l => `${l.n} ${l.f.text}`).join(", ")}`;
                if (st.limiting) msg += ` · məhdudlaşdırıcı: ${st.limiting.text}`;
                g.fillStyle = st.left.length ? "#fcd34d" : "#a7f3d0";
                g.fillText(msg.length > 58 && V.w < 600 ? msg.slice(0, 57) + "…" : msg, V.x + 16, V.y + V.h - 12);
            }
            g.restore();
        },
    };

    function sprite(el, r) {
        const key = el + "|" + Math.round(r);
        if (sprites.has(key)) return sprites.get(key);
        const rr = Math.round(r), size = (rr + 2) * 4, c = document.createElement("canvas");
        c.width = c.height = size;
        const s = c.getContext("2d"), col = EL[el]?.[2] || "#cccccc";
        s.scale(2, 2);
        const cx = rr + 2, grad = s.createRadialGradient(cx - rr * 0.35, cx - rr * 0.4, rr * 0.08, cx, cx, rr);
        grad.addColorStop(0, fx.mix(col, "#ffffff", 0.7)); grad.addColorStop(0.45, col); grad.addColorStop(1, fx.mix(col, "#000000", 0.42));
        s.fillStyle = grad; s.beginPath(); s.arc(cx, cx, rr, 0, 6.283); s.fill();
        s.strokeStyle = "rgba(8,15,28,.55)"; s.lineWidth = 1; s.stroke();
        if (rr >= 8) {
            const [R, G, B] = fx.hexToRgb(col), dark = R * 0.3 + G * 0.59 + B * 0.11 > 150;
            s.font = `800 ${Math.round(rr * (el.length > 1 ? 0.82 : 0.95))}px system-ui, sans-serif`; s.textAlign = "center"; s.textBaseline = "middle";
            s.fillStyle = dark ? "rgba(15,23,42,.85)" : "rgba(255,255,255,.92)"; s.fillText(el, cx, cx + 0.5);
        }
        sprites.set(key, c);
        return c;
    }
    function drawMol(g, m) {
        const s = sp[m.si], tpl = s.tpl, e = m.state === "forming" ? fx.ease.inOutCubic(m.t) : 1;
        if (m.glow > 0 || s.cat) {
            g.strokeStyle = s.cat ? "rgba(253,224,71,.7)" : `rgba(134,239,172,${m.glow * 0.8})`; g.lineWidth = 2;
            if (s.cat) g.setLineDash([4, 4]);
            g.beginPath(); g.arc(m.x, m.y, m.R + 4, 0, 6.283); g.stroke(); g.setLineDash([]);
        }
        for (let i = 0; i < tpl.atoms.length; i++) {
            const t = tpl.atoms[i], r = rad(t.el) * base;
            let p = atomPos(m, i);
            if (m.state === "forming") p = {x: fx.lerp(m.from[i].x, p.x, e), y: fx.lerp(m.from[i].y, p.y, e)};
            const size = (Math.round(r) + 2) * 2;
            g.drawImage(sprite(t.el, r), p.x - size / 2, p.y - size / 2, size, size);
        }
        if (mols.length <= 18 && m.state === "free" && (!m.slot || m.lead)) {
            g.globalAlpha = 0.75;
            const w = drawFormula(g, s.f.text, 0, 0, 12, "", draw.FONT, false);
            drawFormula(g, s.f.text + (s.cat ? " (kat.)" : ""), m.x - w / 2, m.slot ? m.y - tpl.hy * base - 5 : m.y + m.R + 13, 12, "#cbd5e1", draw.FONT);
            g.globalAlpha = 1;
        }
    }
    return api;
}
