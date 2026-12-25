"use strict";
// «İzlər danışır» (detektiv otağı): izdən boy, addımdan sürət, əyləcdən sürət, kəsişmələrdən sıra.

const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "det-tracks-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "det_tracks_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ""} ${a} ≠ ${b}`);
const SEEDS = Array.from({length: 300}, (_, i) => i + 1);

test("skid marks: v = √(2μgd), and energy adds up over two surfaces", () => {
    near(M.skidSpeed([[0.7, 20]]), 16.57, 0.01, "quru asfaltda 20 m ≈ 60 km/saat");
    near(M.skidSpeed([[0.5, 4], [0.5, 6]]), M.skidSpeed([[0.5, 10]]), 1e-12);
    near(M.skidSpeed([[0.4, 40]]) / M.skidSpeed([[0.4, 10]]), 2, 1e-12, "dörd qat iz → iki qat sürət"); assert.equal(M.skidSpeed([[0.5, 0]]), 0);
    for (const s of SEEDS) { const v = M.speedOf(M.makeCase(s)) * 3.6; assert.ok(v > 20 && v < 45, `həyət üçün inandırıcı sürət: ${v}`); }
});
test("height from the shoe and back", () => { near(M.heightFrom(28.5), 180, 1e-9); near(M.heightFrom(M.soleFrom(165)), 165, 1e-9); });
test("Alexander's formula: a 1.4 m stride is a normal walk, 2.8 m is a run", () => {
    near(M.gaitSpeed(1.4, 1.75), 1.5, 0.1); assert.ok(M.gaitSpeed(2.8, 1.75) > 4.2 && M.gaitSpeed(2.8, 1.75) < 5.2);
    assert.equal(M.gaitOf(M.relStride(1.4, 1.75)), "walk"); assert.equal(M.gaitOf(M.relStride(2.9, 1.75)), "run"); assert.equal(M.gaitOf(2.4), "trot");
    for (const s of SEEDS) { const c = M.makeCase(s); assert.equal(M.gaitOf(M.relStride(c.walk, c.height / 100)), "walk"); assert.equal(M.gaitOf(M.relStride(c.run, c.runner)), "run"); }
});
test("track width and tread together name exactly one car", () => { assert.equal(new Set(M.CARS.map(c => c.track + c.tread)).size, 4); assert.ok(new Set(M.CARS.map(c => c.track)).size < 4 && new Set(M.CARS.map(c => c.tread)).size < 4, "tək bir əlamət kifayət etmir"); });
test("every pair of tracks crosses inside the yard, neighbours in time prove the order", () => {
    for (const car of M.CARS) for (const q of M.crossings(car.track)) assert.ok(q.x > 1 && q.x < 23 && q.y > 1 && q.y < 11.4, q.id);
    assert.equal(M.later("AB", ["A", "B", "C", "D"]), "B"); assert.equal(M.later("AC", ["C", "A", "B", "D"]), "A");
    assert.ok(M.proven(["A", "B", "C", "D"], ["AB", "BC", "CD"])); assert.ok(!M.proven(["A", "B", "C", "D"], ["AB", "AC", "AD", "BD"]));
    // sübut olunmuş sıra yeganədir: həmin üç kəsişmə dörd hadisənin 24 düzülüşündən yalnız birinə uyğundur
    const perms = l => (l.length < 2 ? [l] : l.flatMap((e, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [e, ...p])));
    for (const o of M.ORDERS) { const seen = o.slice(1).map((e, i) => [o[i], e].sort().join("")); assert.equal(perms(["A", "B", "C", "D"]).filter(p => seen.every(k => M.later(k, p) === M.later(k, o))).length, 1); }
});
test("each case has exactly one person who fits both the sole and the height", () => {
    for (const s of SEEDS) {
        const c = M.makeCase(s), fit = c.people.filter(p => p.sole === c.print && Math.abs(p.height - M.heightFrom(c.sole)) <= M.HEIGHT_ERR + 4);
        assert.equal(fit.length, 1, `variant ${s}`); assert.ok(fit[0].guilty); assert.equal(c.people[M.guiltyOf(c)], fit[0]);
        assert.ok(c.people.filter(p => p.sole === c.print).length === 2 && c.people.every(p => p.sole >= 0 && p.sole < 3 && p.height > 140 && p.height < 208)); assert.equal(new Set(c.people.map(p => p.name)).size, 4);
    }
    assert.deepEqual(M.makeCase(9), M.makeCase(9));
});
test("ordinal suffixes follow the number", () => { assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 16, 20, 30, 40, 50, 60, 70, 80, 90, 100, 109].map(M.nth).join(" "), "1-ci 2-ci 3-cü 4-cü 5-ci 6-cı 7-ci 8-ci 9-cu 10-cu 13-cü 16-cı 20-ci 30-cu 40-cı 50-ci 60-cı 70-ci 80-ci 90-cı 100-cü 109-cu"); });
