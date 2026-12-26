"use strict";
// Dünya tarixi (hist_world): məlumat faylının tamlığı, zaman şkalası, dövr sərhədləri, dövlətlərin görünməsi, tapşırıqların əlçatanlığı.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const EXP = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
const DATA = JSON.parse(fs.readFileSync(path.join(EXP, "hist_world_data.json"), "utf8"));
let W, G, S, M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "histworld-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const f of ["hist_world_model.js", "hist_world_geo.js", "hist_map_sources.js"]) fs.copyFileSync(path.join(EXP, f), path.join(tmp, f));
    W = await import(pathToFileURL(path.join(tmp, "hist_world_model.js")).href);
    G = await import(pathToFileURL(path.join(tmp, "hist_world_geo.js")).href);
    S = await import(pathToFileURL(path.join(tmp, "hist_map_sources.js")).href);
    M = W.createModel(DATA);
});

test("data file is valid and broken data is rejected", () => {
    assert.deepEqual(W.problems(DATA), []);
    assert.equal(M.eras.length, 8);
    assert.ok(M.events.length >= 100 && M.powers.length >= 50);
    const bad = structuredClone(DATA); bad.events[3].year = 99999; bad.powers[0].wiki = ""; bad.eras[2].from += 1;
    assert.ok(W.problems(bad).length >= 3);
    assert.throws(() => W.createModel(bad), /hist_world_data\.json/);
});
test("the world is covered and Azerbaijan is kept in front: every era and region has events", () => {
    for (const era of M.eras) {
        assert.ok(M.eventsOfEra(era).length >= 6, era.id);
        assert.ok(M.eventsOfEra(era, M.home).length >= 1, `${era.id}: Azərbaycan hadisəsi yoxdur`);
        assert.ok(M.powersAt((era.from + era.to) / 2).length >= 2, `${era.id}: dövlət azdır`);
    }
    for (const r of M.regions) assert.ok(M.events.filter(e => e.region === r.id).length >= 8, r.id);
    assert.ok(M.events.filter(e => e.region === M.home).length >= 25);
    for (const e of M.events.filter(q => q.region === M.home)) assert.ok(G.inInset(e.at), `${e.id}: Azərbaycan pəncərəsindən kənardır`);
});
test("every event and state has a Wikipedia source that builds a valid link", () => {
    for (const row of [...M.events, ...M.powers]) {
        const s = S.link(row.wiki);
        assert.match(s.url, /^https:\/\/(az|en)\.wikipedia\.org\/wiki\/[^\s/?#]+$/, row.id);
        assert.equal(decodeURIComponent(new URL(s.url).pathname.slice(6)).replaceAll("_", " "), s.title);
    }
});
test("time scale: equal room per era, monotonic, reversible; a boundary year belongs to the new era", () => {
    assert.equal(M.posOf(M.FIRST), 0); assert.equal(M.posOf(M.LAST), 1);
    M.eras.forEach((e, i) => {
        assert.ok(Math.abs(M.posOf(e.from) - i / 8) < 1e-12, e.id);
        assert.equal(M.eraOf(e.from), e);
        if (i) assert.equal(M.eraOf(e.from - 1), M.eras[i - 1]);
    });
    let last = -1;
    for (let y = M.FIRST; y <= M.LAST; y += 7) { const p = M.posOf(y); assert.ok(p > last, String(y)); last = p; assert.ok(Math.abs(M.yearOf(p) - y) < 1e-6, String(y)); }
    assert.equal(M.eraOf(-99999), M.eras[0]); assert.equal(M.eraOf(99999), M.eras[7]);
});
test("years are written and parsed the Azerbaijani way", () => {
    assert.equal(W.yearText(-331), "e.ə. 331"); assert.equal(W.yearText(1501), "1501");
    assert.equal(W.parseYear("e.ə. 331", M.FIRST, M.LAST), -331); assert.equal(W.parseYear("-65", M.FIRST, M.LAST), -65); assert.equal(W.parseYear("65 e.ə.", M.FIRST, M.LAST), -65);
    assert.equal(W.parseYear(" 1918 ", M.FIRST, M.LAST), 1918); assert.equal(W.parseYear("3000", M.FIRST, M.LAST), null); assert.equal(W.parseYear("abc", M.FIRST, M.LAST), null);
});
test("states fade in and out instead of popping, and are absent outside their years", () => {
    for (const p of M.powers) {
        assert.equal(M.presence(p, p.from - 1), 0, p.id);
        if (p.to < M.LAST) assert.equal(M.presence(p, p.to + 1), 0, p.id);
        const mid = M.presence(p, (p.from + p.to) / 2), edge = M.presence(p, p.from);
        assert.ok(mid > (p.to - p.from < 10 ? 0.8 : 0.99) && edge > 0 && edge < mid, p.id);
    }
    const names = y => M.powersAt(y).map(q => q.p.id);
    assert.ok(names(1550).includes("sefevi") && !names(1400).includes("sefevi"));
    assert.ok(names(2020).includes("azrespublika") || names(2020).some(id => M.powers.find(p => p.id === id).region === M.home));
});
test("nearby events: closest first, inside the era-sized window", () => {
    for (const y of [-3000, -500, 861, 1501, 1918, 2020]) {
        const list = M.eventsNear(y, 8), w = M.windowOf(y);
        assert.ok(list.every(e => Math.abs(e.year - y) <= w), String(y));
        for (let i = 1; i < list.length; i++) assert.ok(Math.abs(list[i - 1].year - y) <= Math.abs(list[i].year - y), String(y));
    }
    assert.ok(M.windowOf(-3000) > M.windowOf(1930));
    assert.ok(M.eventsNear(1918, 8).some(e => e.id === "axc1918"));
});
test("quiz: the right answer is the closest in time and can be seen next to the question's year", () => {
    assert.equal(M.quiz.length, 4);
    M.quiz.forEach((q, i) => {
        const about = M.eventById.get(q.about), gap = id => Math.abs(M.eventById.get(id).year - about.year);
        assert.equal(about.region, M.home, q.about); assert.notEqual(M.eventById.get(q.right).region, M.home);
        assert.ok(gap(q.right) <= 10, q.about);
        for (const id of q.wrong) assert.ok(gap(id) >= gap(q.right) + 25, `${q.about}: ${id} çox yaxındır`);
        assert.ok(gap(q.right) <= M.windowOf(about.year), `${q.about}: cavab həmin ildə xəritədə görünmür`);
        const opts = M.options(i);
        assert.deepEqual([...opts].sort(), [q.right, ...q.wrong].sort()); assert.ok(opts.length >= 3);
    });
    assert.ok(new Set(M.quiz.map((q, i) => M.options(i).indexOf(q.right))).size > 1, "düz cavab həmişə eyni yerdədir");
    assert.equal(M.quizRight(M.quiz.map(q => q.right)), 4); assert.equal(M.quizRight(M.quiz.map(q => q.wrong[0])), 0);
});
test("ordering task: only the chronological order passes", () => {
    const right = [...M.order].sort((a, b) => M.eventById.get(a).year - M.eventById.get(b).year);
    assert.equal(M.order.length, 5); assert.ok(M.rightOrder(right));
    assert.ok(!M.rightOrder([...right].reverse())); assert.ok(!M.rightOrder(right.slice(0, 4))); assert.ok(!M.rightOrder([right[0], right[0], right[2], right[3], right[4]]));
    assert.equal(new Set(right.map(id => M.eventById.get(id).year)).size, 5);
    assert.notDeepEqual([...M.order].sort(), right, "paneldəki düymələr düzgün sıra ilə düzülməməlidir");
});
test("progress counters ignore unknown ids", () => {
    assert.equal(M.erasDone(["ancient", "modern", "x"]), 2); assert.equal(M.regionsDone(M.regions.map(r => r.id)), 6); assert.equal(M.regionsDone(["zz"]), 0);
});
test("map projection: Baku lies inside the zoom window and the window is inside the canvas", () => {
    assert.ok(G.inInset(G.BAKU));
    const [x, y] = G.projInset(G.BAKU); assert.ok(x > G.INSET.x && x < G.INSET.x + G.INSET.w && y > G.INSET.y && y < G.INSET.y + G.INSET.h);
    for (const row of [...M.events, ...M.powers]) { const [px, py] = G.proj(row.at); assert.ok(px >= 0 && px <= 1200 && py >= 0 && py <= 604, row.id); }
});
