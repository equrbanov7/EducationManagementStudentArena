"use strict";
// «Seçki sistemləri»: beş qayda — beş qalib, Kondorse, pozucu namizəd, D'Hondt/Sent-Laqü, Qallaher, dairələr.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sr-votes-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "hist_votes_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const win = (r, a = M.NAMES, g = M.GROUPS) => M.count(r, g, a).winner;

test("the classic 55-voter profile: five rules, five winners", () => {
    assert.deepEqual(["plurality", "runoff", "irv", "borda", "condorcet"].map(r => win(r)), ["A", "B", "C", "D", "E"]);
    assert.deepEqual(M.count("plurality", M.GROUPS, M.NAMES).stages[0].tally, {A: 18, B: 12, C: 10, D: 9, E: 6});
    assert.deepEqual(M.count("borda", M.GROUPS, M.NAMES).stages[0].tally, {A: 72, B: 101, C: 107, D: 136, E: 134}); assert.equal(M.count("irv", M.GROUPS, M.NAMES).stages.length, 4);
    for (const s of M.count("irv", M.GROUPS, M.NAMES).stages) assert.equal(Object.values(s.tally).reduce((a, b) => a + b), 55);
});
test("duels: antisymmetric, E beats everyone; a rock–paper–scissors profile has no Condorcet winner", () => {
    for (const a of M.NAMES) for (const b of M.NAMES) if (a !== b) assert.equal(M.duel(M.GROUPS, a, b)[0], M.duel(M.GROUPS, b, a)[1]);
    assert.deepEqual(M.duel(M.GROUPS, "E", "A"), [37, 18]); assert.ok(["A", "B", "C", "D"].every(c => M.duel(M.GROUPS, "E", c)[0] > 27));
    const cyc = [["ABC", 1], ["BCA", 1], ["CAB", 1]].map(([r, n]) => ({n, rank: r.split("")})); assert.equal(M.condorcet(cyc, ["A", "B", "C"]), null);
});
test("spoiler: withdrawing a loser changes the plurality winner; the journal rules recognise it", () => {
    assert.equal(win("plurality", ["A", "B", "C", "E"]), "C"); const row = (rule, a) => ({rule, sig: "s", active: a.join(""), winner: win(rule, a)});
    assert.ok(M.spoiler([row("plurality", M.NAMES), row("plurality", ["A", "B", "C", "E"])])); assert.ok(!M.spoiler([row("plurality", M.NAMES), row("plurality", ["B", "C", "D", "E"])])); assert.ok(!M.spoiler([row("borda", M.NAMES), row("borda", ["A", "C", "D", "E"])]));
    assert.equal(M.distinctWinners(["plurality", "runoff", "irv", "borda"].map(r => row(r, M.NAMES))), 4);
});
test("seat allocation: textbook D'Hondt and Sainte-Laguë examples", () => {
    const v = [340000, 280000, 160000, 60000]; assert.deepEqual(M.allocate(v, 7, "dhondt").seats, [3, 3, 1, 0]);
    const w = [53000, 24000, 23000]; assert.deepEqual(M.allocate(w, 7, "dhondt").seats, [4, 2, 1]); assert.deepEqual(M.allocate(w, 7, "sainte").seats, [3, 2, 2]);
    for (const m of ["dhondt", "sainte"]) for (const n of [10, 37, 100]) assert.equal(M.allocate(v, n, m, 5).seats.reduce((a, b) => a + b), n); assert.deepEqual(M.allocate([1, 1], 4, "dhondt", 60).seats, [0, 0]);
});
test("Gallagher index: zero for perfect proportion, known hand value", () => {
    near(M.gallagher([50, 30, 20], [5, 3, 2]), 0); near(M.gallagher([50, 50], [10, 0]), 50); near(M.gallagher([40, 35, 25], [50, 30, 20]), Math.sqrt((100 + 25 + 25) / 2));
});
test("both seat tasks are reachable from the starting votes", () => {
    const votes = M.PARTIES.map(p => p.votes), row = (method, threshold) => ({votes, total: 40, method, threshold, ...M.allocate(votes, 40, method, threshold)});
    assert.ok(M.methodsDiffer([row("dhondt", 0), row("sainte", 0)])); assert.ok(!M.methodsDiffer([row("dhondt", 0), row("dhondt", 0)])); assert.ok(M.thresholdBites([row("dhondt", 0), row("dhondt", 5)])); assert.ok(!M.thresholdBites([row("dhondt", 0), row("sainte", 5)]));
});
test("districts: the same 47 % gives 0, 1 or 3 seats of 5; broken maps are rejected", () => {
    const J = s => M.judge([...s].map(Number)), sweep = J("332221114332221144322201144330001144330000044"), win3 = J("222233333222233331200444111000044111000444411"), start = M.judge(M.startMap());
    for (const j of [sweep, win3, start]) { assert.ok(j.valid); near(j.share, 47); } assert.deepEqual([sweep.nar, start.nar, win3.nar], [0, 1, 3]); assert.ok(M.twoMaps([sweep, win3])); assert.ok(!M.twoMaps([start, win3]));
    assert.ok(win3.gap > 0 && sweep.gap < -40, "səmərəlilik fərqi üstünlüyü göstərir"); const bad = M.startMap(); bad[0] = 4; bad[44] = 0; assert.equal(M.judge(bad).valid, false); assert.deepEqual(M.cleanMap([9]), M.startMap());
});
