// «Canlı bazar» izdihamı: alıcıların yeriş yolları, bazarlıq anı, növbə, axşam dağılışması və
// tək köşkün qarşısından keçən müştərilər. Qərarları model verir — burada yalnız hərəkət və rəsm var.
import {N} from "./market_model.js";
import {LANES, MONO, ROWS, SCENE_W, look, slotAt} from "./market_draw.js";

const SPEED = 215;

export function createCrowd({D, stage, kit, sound}) {
    const {draw} = kit;
    const buyers = Array.from({length: N}, (_, i) => ({i, k: look(i, false), x: 0, y: 0, path: [], mode: "stroll", wait: 0, phase: i, dir: 1, carry: false, gone: false}));
    const sellers = Array.from({length: N}, (_, i) => ({k: look(i, true), joy: 0}));
    const floats = [];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const aisleY = (row, i) => ROWS[row] + 24 + (i % 4) * 4;

    function route(b, x, row) {
        const y = aisleY(row, b.i), path = [];
        if (Math.abs(y - b.y) > 20) {
            const lane = LANES.reduce((best, l) => (Math.abs(l - b.x) + Math.abs(l - x) < Math.abs(best - b.x) + Math.abs(best - x) ? l : best)) + (b.i % 5) * 4 - 8;
            path.push({x: lane, y: b.y}, {x: lane, y});
        }
        path.push({x, y});
        b.path = path;
    }
    function scatter() {
        for (const b of buyers) {
            const row = b.i % 3;
            Object.assign(b, {x: rnd(30, SCENE_W - 40), y: aisleY(row, b.i), path: [], mode: "stroll", wait: rnd(0, 3), carry: false, gone: false, sad: false});
        }
    }
    /** Səhər: hamı sol tərəfdən bazara girir. */
    function morning() {
        for (const b of buyers) Object.assign(b, {x: -20 - rnd(0, 150), y: aisleY(b.i % 3, b.i), path: [], mode: "shop", wait: rnd(0, 0.5), carry: false, gone: false, sad: false, target: null});
    }
    function leave(b) { b.mode = "leave"; route(b, -60, Math.max(0, ROWS.findIndex(r => b.y < r + 60))); }
    /** Axşam: alıb gedənlər yoxdur; əliboş qalanlar növbədə durur və ya gedir. */
    function evening(m) {
        const want = m.policy.ceiling != null ? buyers.filter(b => m.buyers[b.i].open) : [];
        const gap = Math.min(50, 640 / Math.max(1, want.length));
        for (const b of buyers) {
            const pos = want.indexOf(b);
            if (pos >= 0) {
                b.mode = "queue"; b.sad = true;
                const lane = LANES[0], tx = 50 + pos * gap;
                b.path = b.y > 600 ? [{x: tx, y: 688}] : [{x: lane, y: b.y}, {x: lane, y: 640}, {x: tx, y: 688}];
            } else if (!b.gone && b.mode !== "leave") { b.sad = m.buyers[b.i].open; leave(b); }
        }
    }
    function step(b, dt, speed) {
        const p = b.path[0];
        if (!p) return true;
        const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy), s = speed * dt;
        b.phase += dt * 11;
        if (Math.abs(dx) > 2) b.dir = Math.sign(dx);
        if (d <= s) { b.x = p.x; b.y = p.y; b.path.shift(); return !b.path.length; }
        b.x += dx / d * s; b.y += dy / d * s;
        return false;
    }
    function float(x, y, text, color) { for (let k = 0; k < 4 && floats.some(f => Math.abs(f.x - x) < 72 && Math.abs(f.y - f.age * 20 - y) < 24); k++) y -= 26; floats.push({x, y, text, color, age: 0}); if (floats.length > 30) floats.shift(); }

    function update(dt, m, onTrade) {
        for (const s of sellers) s.joy = Math.max(0, s.joy - dt * 1.6);
        for (let i = floats.length - 1; i >= 0; i--) { floats[i].age += dt; if (floats[i].age > 0.9) floats.splice(i, 1); }
        for (const b of buyers) {
            if (b.gone) continue;
            if (b.mode === "stroll") {
                b.wait -= dt;
                if (b.wait <= 0 && step(b, dt, 62)) { b.wait = rnd(1.5, 5); route(b, rnd(30, SCENE_W - 40), Math.random() < 0.75 ? Math.max(0, ROWS.findIndex(r => b.y < r + 60)) : Math.floor(rnd(0, 3))); }
            } else if (b.mode === "shop") {
                const mb = m.buyers[b.i];
                if (!mb.open) { if (b.wait > 0) b.wait -= dt; else if (step(b, dt, 90)) route(b, rnd(30, SCENE_W - 40), b.i % 3); continue; }
                if (b.wait > 0) { b.wait -= dt; if (b.wait > 0) continue; }
                if (b.target == null || !m.sellers[b.target].open) {
                    const s = m.choose(mb, b.last);
                    b.last = -1;
                    if (!s) { b.target = null; b.wait = 0.3; continue; }
                    b.target = s.i; b.talk = 0;
                    const slot = slotAt(s.slot);
                    route(b, slot.x + (b.i % 3) * 13 - 24, slot.row);
                }
                if (b.path.length) { step(b, dt, SPEED); continue; }
                b.talk += dt; b.dir = 1;
                if (b.talk < 0.42) continue;
                const s = m.sellers[b.target], slot = slotAt(s.slot), tr = m.meet(mb, s);
                if (tr) {
                    b.carry = true; sellers[s.i].joy = 1; leave(b); b.wait = 0;
                    float(slot.x, slot.y - 78, `${kit.fmt(tr.tag, 2)} ₼`, "#ffffff");
                    onTrade(tr);
                } else { b.last = b.target; b.target = null; b.wait = 0.05; }
            } else if (step(b, dt, b.mode === "queue" ? 260 : 170) && b.mode === "leave") b.gone = true;
        }
    }

    function drawMarket(g, m, {running, t}) {
        g.drawImage(D.back, 0, 0, SCENE_W, 720);
        m.sellers.forEach((s, i) => { const p = slotAt(s.slot); D.person(g, p.x - 6, p.y - 5 + Math.sin(t * 1.7 + i * 2) * 0.8, 0.98, sellers[i].k, {half: true, raise: sellers[i].joy}); });
        g.drawImage(D.front, 0, 0, SCENE_W, 720);
        for (const s of m.sellers) {
            const p = slotAt(s.slot), closed = !m.canSell(s), sold = running && !s.open && !closed;
            if (!closed && !sold) D.crate(g, p.x + 16, p.y - 39, 0.8, 6);
            D.slotTag(g, p.x, p.y, closed ? "bağlı" : sold ? "satıldı" : kit.fmt(m.tag(s), 2), closed ? "closed" : sold ? "sold" : "open");
        }
        for (const b of buyers.filter(q => !q.gone).sort((a, c) => a.y - c.y)) {
            const moving = b.path.length > 0 && (b.mode !== "stroll" || b.wait <= 0);
            D.person(g, b.x, b.y, 0.98, b.k, {walk: moving ? b.phase : null, dir: b.dir, carry: b.carry, sad: b.sad});
            if (b.mode === "shop" && b.target != null && !b.path.length && b.talk > 0) bubble(g, b.x + 4, b.y - 80, kit.fmt(Math.max(0, m.policy.payer === "buyer" ? m.buyers[b.i].bid - m.policy.tax : m.buyers[b.i].bid), 2));
        }
        for (const f of floats) {
            g.globalAlpha = Math.min(1, (0.9 - f.age) * 3); g.font = draw.font(16, 800); g.textAlign = "center";
            g.lineWidth = 4; g.strokeStyle = "rgba(20,70,40,.9)"; g.strokeText(f.text, f.x, f.y - f.age * 26); g.fillStyle = f.color; g.fillText(f.text, f.x, f.y - f.age * 26); g.globalAlpha = 1;
        }
    }
    function bubble(g, x, y, text) {
        g.font = draw.font(13, 700);
        g.fillStyle = "rgba(255,255,255,.95)"; g.beginPath(); g.roundRect(x - 21, y - 12, 42, 19, 8); g.fill();
        g.beginPath(); g.moveTo(x - 4, y + 6); g.lineTo(x + 5, y + 6); g.lineTo(x, y + 12); g.fill();
        g.fillStyle = "#24506e"; g.textAlign = "center"; g.fillText(text, x, y + 2.5);
    }

    // ── tək köşk ────────────────────────────────────────────────────
    const mono = {list: [], next: 0, clock: 0, sold: 0, active: false};
    function monoStart(willBuy) {
        mono.active = true; mono.clock = 0; mono.sold = 0;
        mono.list = buyers.map((b, i) => ({i: (i * 7) % N, k: b.k, x: -30, y: 640 + (i % 3) * 12, at: i * 0.2, buys: willBuy((i * 7) % N), state: 0, phase: i, wait: 0, carry: false}));
    }
    function monoUpdate(dt, onSale, onEnd) {
        for (let i = floats.length - 1; i >= 0; i--) { floats[i].age += dt; if (floats[i].age > 0.9) floats.splice(i, 1); }
        if (!mono.active) return;
        mono.clock += dt;
        let alive = false;
        for (const c of mono.list) {
            if (mono.clock < c.at) { alive = true; continue; }
            if (c.x > SCENE_W + 30) continue;
            alive = true;
            const stop = 170 + (c.i % 7) * 48;
            if (c.state === 0 && c.x >= stop) { c.state = 1; c.wait = 0.38; }
            if (c.state === 1) {
                c.wait -= dt;
                if (c.wait <= 0) { c.state = 2; if (c.buys) { c.carry = true; mono.sold++; float(c.x, c.y - 84, "alıram", "#dfffe6"); onSale(mono.sold); } else { c.sad = true; float(c.x, c.y - 84, "bahadır", "#ffd9d4"); } }
                continue;
            }
            c.x += dt * 235; c.phase += dt * 12;
        }
        if (!alive) { mono.active = false; onEnd(mono.sold); }
    }
    function drawMono(g, t) {
        g.drawImage(D.monoBack, 0, 0, SCENE_W, 720);
        D.person(g, MONO.x, MONO.y - 38, 1.75, sellers[1].k, {half: true, raise: mono.active ? 0.3 + 0.3 * Math.sin(t * 5) : 0});
        g.drawImage(D.monoFront, 0, 0, SCENE_W, 720);
        const crowd = mono.active ? mono.list : buyers.slice(0, 7).map((b, i) => ({k: b.k, x: 90 + i * 66, y: 652 + (i % 3) * 12, state: 1, i}));
        for (const c of crowd.slice().sort((a, b) => a.y - b.y)) {
            if (c.x < -25 || c.x > SCENE_W + 25) continue;
            D.person(g, c.x, c.y, 1.12, c.k, {walk: c.state === 1 ? null : c.phase, carry: c.carry, sad: c.sad});
        }
        for (const f of floats) { g.globalAlpha = Math.min(1, (0.9 - f.age) * 3); draw.tag(g, f.text, f.x, f.y - f.age * 20, {bg: "rgba(40,24,12,.86)", color: f.color, size: 14}); g.globalAlpha = 1; }
    }
    /** Göstəricinin altındakı adam: {kind, i, x, y}. */
    function at(p, m) {
        if (p.x > SCENE_W) return null;
        for (const b of buyers) if (!b.gone && Math.abs(p.x - b.x) < 17 && p.y < b.y + 4 && p.y > b.y - 72) return {kind: "buyer", i: b.i, x: b.x, y: b.y - 78};
        for (const s of m.sellers) { const q = slotAt(s.slot); if (Math.abs(p.x - q.x) < 36 && p.y < q.y && p.y > q.y - 80) return {kind: "seller", i: s.i, x: q.x, y: q.y - 84}; }
        return null;
    }
    scatter();
    return {scatter, morning, evening, update, drawMarket, monoStart, monoUpdate, drawMono, mono, at, buyers,
        clear() { floats.length = 0; mono.active = false; }};
}
