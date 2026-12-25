"use strict";
// Zaman xəritəsi (hist_map): poliqonlar, sahələr, keçid, kartların tamlığı, zaman şkalası, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M, T;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "histmap-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const f of fs.readdirSync(EXP)) if (/^hist_map_(geo|topo|data|model|sources|states_[abc])\.js$/.test(f)) fs.copyFileSync(path.join(EXP, f), path.join(tmp, f));
    M = await import(pathToFileURL(path.join(tmp, "hist_map_model.js")).href);
    T = await import(pathToFileURL(path.join(tmp, "hist_map_topo.js")).href);
});
const sum = ids => ids.split(" ").reduce((s, c) => s + M.topo.cells[c].km2, 0);
const near = (a, b, rel, m) => assert.ok(Math.abs(a / b - 1) <= rel, `${m}: ${a.toFixed(0)} ≈ ${b}`);
/** Hər keçidin içindən üç an + sakit illər. */
const moments = () => M.KEYS.flatMap((k, i) => (i ? [0.2, 0.5, 0.85].map(f => k.y - Math.min(k.over, k.y - M.KEYS[i - 1].y) * (1 - f)) : []).concat(k.y));

test("area function: 1°×1° at 40° N is 9 471 km² and the whole sphere is right", () => {
    near(T.sphereArea([[47, 39.5], [48, 39.5], [48, 40.5], [47, 40.5]]), 6371 ** 2 * (Math.PI / 180) * (Math.sin(40.5 * Math.PI / 180) - Math.sin(39.5 * Math.PI / 180)), 1e-9, "dərəcə");
    near(T.sphereArea([[47, 39.5], [48, 39.5], [48, 40.5], [47, 40.5]]), 9471, 0.004, "dərəcə km²");
    near(T.sphereArea([[-180, -90], [180, -90], [180, 90], [-180, 90]]), 510.06e6, 0.001, "Yer kürəsi");
});
test("modern outlines match the known areas of the countries (≤ 3 %)", () => {
    near(M.area("azer", 1995), 86600, 0.03, "Azərbaycan"); near(M.area("gurcustan", 1995), 69700, 0.03, "Gürcüstan"); near(M.area("ermenistan", 1995), 29743, 0.03, "Ermənistan"); near(sum("NAX"), 5500, 0.08, "Naxçıvan");
});
test("cells are simple polygons, inside the map, and tile it without gaps or overlaps", () => {
    let total = 0; const frame = T.ringArea([[0, 0], [M.WORLD.w, 0], [M.WORLD.w, M.WORLD.h], [0, M.WORLD.h]]);
    assert.equal(M.topo.faces.length, Object.keys(M.topo.cells).length);
    for (const f of M.topo.faces) assert.equal(f.names.length, 1, `üz: ${f.names}`);
    for (const c of Object.values(M.topo.cells)) {
        assert.equal(T.selfCross(c.ring), null, c.id); total += c.km2;
        for (const [x, y] of c.ring) assert.ok(x >= -0.01 && x <= M.WORLD.w + 0.01 && y >= -0.01 && y <= M.WORLD.h + 0.01, c.id);
    }
    near(total, frame, 1e-6, "cəm");
    for (let i = 0; i < 4000; i++) { const x = (i * 377.7) % M.WORLD.w, y = (i * 211.3) % M.WORLD.h, n = Object.values(M.topo.cells).filter(c => T.inRing(c.ring, x, y)).length; assert.ok(n <= 1, `${x},${y}: ${n}`); }
});
test("every moment, also in the middle of a change: pieces are simple, stay in the cell, areas add up", () => {
    const land = Object.values(M.topo.cells).filter(c => !c.sea).reduce((s, c) => s + c.km2, 0);
    for (const y of moments()) {
        let blank = 0;
        for (const q of M.regions(y)) {
            const c = M.topo.cells[q.id]; let inn = 0;
            for (const l of q.loops || []) {
                assert.equal(T.selfCross(l), null, `${y} ${q.id}`); inn += T.ringArea(l);
                for (const p of l) assert.ok(p[0] >= c.box[0] - 0.1 && p[0] <= c.box[2] + 0.1 && p[1] >= c.box[1] - 0.1 && p[1] <= c.box[3] + 0.1);
            }
            assert.ok(inn <= c.km2 * 1.0005, `${y} ${q.id} ${inn} > ${c.km2}`);
            blank += (q.outer === "-" ? c.km2 - inn : 0) + (q.inner === "-" ? inn : 0);
        }
        near(M.present(y).reduce((s, id) => s + M.area(id, y), blank), land, 1e-6, `il ${y}`);
    }
});
test("a disk clip equals πr² inside, the cell when it covers it, and a half for a half plane", () => {
    const sq = [[0, 0], [100, 0], [100, 100], [0, 100]], a = l => l.reduce((s, r) => s + T.signed(r), 0);
    near(a(T.clipDisk(sq, [50, 50], 30)), Math.PI * 900, 0.003, "daxildə"); assert.equal(T.clipDisk(sq, [50, 50], 90)[0], sq); assert.equal(T.clipDisk(sq, [-50, 50], 40).length, 0);
    near(a(T.clipDisk(sq, [0, 50], 40)), Math.PI * 1600 / 2, 0.006, "yarım"); assert.equal(T.clipDisk(sq, [50, 50], 60).length, 1);
});
test("morphing is continuous: conquered area only grows and ends exactly at the key year", () => {
    let last = M.area("sefevi", 1503); for (let y = 1503.25; y <= 1508; y += 0.25) { const a = M.area("sefevi", y); assert.ok(a >= last - 1, `${y}`); last = a; }
    near(M.area("sefevi", 1507.999), M.area("sefevi", 1508), 0.01, "1508");
});
test("every state on the map has a complete card and is shown only in its own time", () => {
    const seen = new Set(M.SNAPS.flatMap(s => Object.values(s))); seen.delete("-");
    for (const id of seen) assert.ok(M.STATES[id], id); for (const id of Object.keys(M.STATES)) assert.ok(seen.has(id), `işlənmir: ${id}`);
    for (const [id, s] of Object.entries(M.STATES)) {
        assert.ok(s.n && s.s && s.r && s.l && /^#[0-9a-f]{6}$/.test(s.c), id); assert.ok(s.e.length >= 2 && s.e.length <= 4, `${id} hadisələr`); assert.ok(s.cap.length >= 1);
        assert.ok(s.y[1] == null || s.y[1] > s.y[0], id); for (let i = 1; i < s.cap.length; i++) assert.ok(s.cap[i][0] > s.cap[i - 1][0], id);
    }
    M.SNAPS.forEach((snap, i) => { for (const id of new Set(Object.values(snap))) if (id !== "-") { const s = M.STATES[id], y = M.KEYS[i].y, next = M.KEYS[i + 1]; assert.ok(y >= s.y[0] && (s.y[1] == null || y <= s.y[1]), `${id} ${y}`); if (next && s.y[1] != null && Object.keys(snap).some(c => snap[c] === id && M.SNAPS[i + 1][c] === id)) assert.ok(next.y <= s.y[1], `${id} hələ ${next.y}`); } });
});
test("neighbours never share almost the same colour", () => {
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), bad = new Set();
    for (const k of M.KEYS) for (const b of M.borders(k.y)) if (M.STATES[b.a] && M.STATES[b.b]) { const p = rgb(M.STATES[b.a].c), q = rgb(M.STATES[b.b].c); if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 26) bad.add(`${b.a}/${b.b} ${k.y}`); }
    assert.deepEqual([...bad], []);
});
test("known holders of cities", () => {
    const want = [["tebriz", 1475, "aqq"], ["tebriz", 1502, "sefevi"], ["gence", 1000, "seddadi"], ["baki", 1400, "sirvan"], ["bagdad", 900, "xilafet"], ["tiflis", 1130, "gurcu"], ["gence", 1805, "rusiya"], ["naxcivan", 1820, "naxcivan"], ["naxcivan", 1828, "rusiya"], ["susa", 1780, "qarabag"], ["derbend", 600, "sasani"], ["qebele", -65, "alban"], ["trabzon", 1300, "trabzon"], ["baki", 1950, "azssr"], ["seki", 1530, "-"], ["susa", 1995, "azer"], ["tiflis", 1595, "osmanli"]];
    for (const [c, y, s] of want) assert.equal(M.holder(c, y), s, `${c} ${y}`);
});
test("own capital lies in the own territory (except where history put it elsewhere)", () => {
    const skip = new Set(["ermen"]); // Dvin 387-dən sonra Sasani tərəfdədir
    for (const k of M.KEYS) for (const s of M.present(k.y)) { const c = M.capitalOf(s, k.y); if (c.id && !skip.has(s) && !(s === "sefevi" && k.y === 1724)) // 1722–1729: İsfahan əfqanların əlindədir
             assert.equal(M.holder(c.id, k.y), s, `${s} ${k.y} ${c.name}`); }
});
test("time scale is monotonic and reversible; years are parsed", () => {
    let p = -1; for (let y = M.FIRST; y <= M.LAST; y += 1) { const q = M.posOf(y); assert.ok(q > p, String(y)); p = q; assert.ok(Math.abs(M.yearOf(q) - y) < 1e-6); }
    assert.equal(M.posOf(M.LAST), 1); assert.equal(M.parseYear("e.ə. 65"), -65); assert.equal(M.parseYear("1501"), 1501); assert.equal(M.parseYear("0"), null); assert.equal(M.parseYear("abc"), null); assert.equal(M.yearText(-312), "e.ə. 312"); assert.equal(M.whole(0.2), 1);
});
test("events and cities are on the map and have texts", () => {
    for (const e of M.EVENTS) { const [x, y] = M.proj(e.at); assert.ok(x > 0 && x < M.WORLD.w && y > 0 && y < M.WORLD.h && e.n && e.d, e.n); }
    for (const [id, c] of Object.entries(M.CITIES)) { const cell = M.cellAt(M.topo, ...M.cityXY(id)); assert.ok(cell && !cell.sea, `${c[0]} dənizdədir`); }
});
test("each task is reachable, and not by accident", () => {
    const row = (c, y) => ({city: c, y, s: M.holder(c, y)});
    assert.equal(M.holdDone([]), 0); assert.equal(M.holdDone(M.HOLD.map(q => row(q.city, q.y))), 3); assert.ok(M.HOLD.every(q => M.holder(q.city, q.y) !== "-"));
    assert.ok(!M.rightOrder(M.ORDER)); assert.ok(M.rightOrder(["saci", "seddadi", "eldeniz", "qaraq"]));
    assert.equal(M.movesDone([{s: "sefevi", y: 1555}, {s: "sefevi", y: 1598}]), 2); assert.equal(M.movesDone([{s: "sefevi", y: 1580}]), 0);
    const k = M.growRatio(); assert.ok(k > 3 && k < 80, `nisbət ${k}`); assert.deepEqual(M.growOk([{s: "aqq", y: 1430}, {s: "aqq", y: 1475}], k), {rows: true, ok: true}); assert.equal(M.growOk([], k).rows, false);
    const way = ["trabzon", "erzurum", "xoy", "tebriz", "sultaniyye", "qezvin", "rey", "nisapur"];
    assert.ok(M.tradeOk(way, 1320)); assert.ok(!M.tradeOk(way, 1455)); assert.ok(!M.tradeOk(way, 1750)); assert.ok(!M.tradeOk(way.slice(0, 5), 1320)); assert.ok(!M.tradeOk(["trabzon", "tebriz", "nisapur"], 1320));
    const right = Object.fromEntries(M.TREATY.map(t => [t[0], M.treatyOf(t[2])])); assert.deepEqual(right, {qarabag: "1813", irevan: "1828", seki: "1813", naxcivan: "1828", lenkeran: "1813", tebriz: "none", qars: "none"}); assert.equal(M.treatyWrong(right), 0); assert.equal(M.treatyWrong({}), 7);
});
test("every state and event has a Wikipedia source with a safe https address", () => {
    const ok = (s, what) => { assert.ok(s, `mənbə yoxdur: ${what}`); assert.match(s.url, /^https:\/\/(az|en)\.wikipedia\.org\/wiki\/[^\s/?#]+$/, what); assert.equal(decodeURIComponent(new URL(s.url).pathname.slice(6)).replaceAll("_", " "), s.title); assert.ok(s.label.startsWith("Mənbə: Vikipediya")); };
    for (const id of Object.keys(M.STATES)) ok(M.stateSource(id), id);
    for (const e of M.EVENTS) ok(M.eventSource(e.y), e.n);
    assert.equal(new Set(M.EVENTS.map(e => e.y)).size, M.EVENTS.length); assert.equal(M.stateSource("yoxdur"), null);
});
test("the Safavid capital years behind the task are 1555 and 1598", () => assert.deepEqual(M.MOVES.map(m => m[0]), [1555, 1598]));
