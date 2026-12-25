"use strict";
// «Kilidli otaq» (detektiv otağı): tapmacaların fizikası məlum qiymətlərlə, hər variantın həlli var, sübutsuz rəqəm qəbul olunmur.

const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.resolve(__dirname, "../../apps/labs/static/labs/science_room/experiments");
let M;
before(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "det-escape-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    fs.copyFileSync(path.join(DIR, "det_escape_model.js"), path.join(tmp, "m.js"));
    M = await import(pathToFileURL(path.join(tmp, "m.js")).href);
});
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ""} ${a} ≠ ${b}`);
const SEEDS = Array.from({length: 250}, (_, i) => i * 7919 + 13);

test("rooms are reproducible, and the code differs between plays", () => {
    assert.deepEqual(M.makeRoom(42), M.makeRoom(42));
    assert.ok(new Set(SEEDS.map(s => M.makeRoom(s).code.join(""))).size > 200);
    for (const s of SEEDS) { const r = M.makeRoom(s); assert.deepEqual([...r.order].sort(), [...M.PUZZLES].sort()); assert.ok(r.code.every((d, i) => d === r[r.order[i]].digit && d >= 0 && d <= 9)); }
    // iki səhv cavabdan sonra yalnız həmin tapmaca dəyişir
    const a = M.makeRoom(42), b = M.makeRoom(42, {water: 1});
    assert.notDeepEqual(a.water, b.water); assert.deepEqual(a.light, b.light); assert.deepEqual(a.order, b.order);
});

test("mirrors: reflection law, unsolved at the start, always solvable with three mirrors", () => {
    near(M.mirrorFor({x: 0, y: 0}, {x: 100, y: 0}, {x: 100, y: -100}), 135, 1e-9, "90° dönmə üçün 45° güzgü");
    for (const s of SEEDS) {
        const c = M.makeRoom(s).light;
        assert.equal(M.traceBeam(c.mirrors, c.blocks).ok, false, "başlanğıcda həll olunmamalıdır");
        // tələbə kimi: güzgülər növbə ilə, hər dəfə şüanın düşdüyü həqiqi nöqtəyə görə, 0,5° addımla
        const half = c.mirrors.map(m => ({...m})), way = [...c.mirrors, M.TARGET];
        half[0].a = Math.round(M.solveMirrors(c.mirrors)[0] * 2) / 2;
        for (const i of [1, 2, 2]) { const r = M.traceBeam(half, c.blocks), p = r.pts.slice(0, r.hits.length + 1); p[i + 1] ??= [half[i].x, half[i].y]; half[i].a = Math.round(M.mirrorFor({x: p[i][0], y: p[i][1]}, {x: p[i + 1][0], y: p[i + 1][1]}, way[i + 1]) * 2) / 2; }
        const t = M.traceBeam(half, c.blocks);
        assert.ok(t.ok, `toxum ${s}: 0,5° addımla çatmalıdır`);
        assert.deepEqual(t.hits.map(h => h.i), [0, 1, 2]);
        // düşmə bucağı = şüalar arasındakı bucağın yarısı
        const [p0, p1, p2] = t.pts, u = [p0[0] - p1[0], p0[1] - p1[1]], v = [p2[0] - p1[0], p2[1] - p1[1]];
        near(t.hits[0].inc, Math.acos((u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v)) * 90 / Math.PI, 0.01);
    }
});

test("colour filter: the digit is dark only in the key light, white light hides it", () => {
    let mixed = 0;
    for (const s of SEEDS.slice(0, 40)) {
        const c = M.makeRoom(s).light, dots = M.paintDots(c);
        assert.notEqual(c.key, c.decoyKey); assert.notEqual(c.digit, c.decoy);
        const lum = (d, f) => M.seen(d.refl, f).reduce((a, b) => a + b, 0), isIn = d => M.inDigit(c.digit, (d.x - 42) / 216, (d.y - 38) / 304);
        const inside = dots.filter(isIn), out = dots.filter(d => !isIn(d));
        assert.ok(inside.length > 12, "rəqəm kifayət qədər nöqtədən ibarətdir");
        assert.ok(Math.max(...inside.map(d => lum(d, c.key))) < 0.37 && Math.min(...out.map(d => lum(d, c.key))) > 0.6, "açar filtrdə tam ayrılır");
        const mid = inside.map(d => lum(d, "none")).sort((p, q) => p - q)[inside.length >> 1];
        mixed += out.filter(d => lum(d, "none") < mid).length / out.length / 40;
    }
    assert.ok(mixed > 0.12, "ağ işıqda fonda da eyni qədər tünd nöqtələr var");
    assert.ok(M.inDigit(1, 0.78, 0.3) && !M.inDigit(1, 0.22, 0.3) && M.inDigit(8, 0.5, 0.5) && !M.inDigit(0, 0.5, 0.5));
});

test("lever: moments, known example and a solution for every room", () => {
    // 600 q × 10 sm = 200 q × 30 sm
    const c = {mass: 600, arm: 2};
    near(M.torques(c, [0, 0, 6]).left, 0.6 * 9.81 * 0.1, 1e-12); near(M.torques(c, [0, 0, 6]).net, 0, 1e-12);
    assert.ok(M.balanced(c, [0, 0, 6])); assert.ok(!M.balanced(c, [0, 0, 0])); assert.ok(M.beamAngle(0.3) > 0 && M.beamAngle(-0.3) < 0 && M.beamAngle(0) === 0);
    for (const s of SEEDS) { const b = M.makeRoom(s).balance; assert.ok(M.balanceSolutions(b).length > 0, `toxum ${s}`); assert.equal(b.mass, b.digit * 100); }
});

test("Archimedes: weight loss equals the displaced water, density names one metal", () => {
    const c = {rho: 7870, vol: 60}, a = M.waterState(c, 0), w = M.waterState(c, 6);
    near(a.force, 4.632, 0.001); near(a.force - w.force, 0.5886, 1e-4, "ρ·g·V"); near(w.level - a.level, 60, 1e-9);
    // fiqur 6 sm batanda silindrdə su qalxır: 4,5 sm enmə 60 ml-lik fiquru tam batırır
    near(M.depthFor(c, 4.5), 6, 1e-9); assert.equal(M.depthFor(c, -3), 0); assert.equal(M.depthFor(c, 9), 6);
    near(M.waterState(c, 3).force, (a.force + w.force) / 2, 1e-9); near(M.densityOf(a.force, w.force), 7870, 1e-6);
    for (const s of SEEDS) {
        const r = M.makeRoom(s).water, x = M.waterState(r, 0).force, y = M.waterState(r, 6).force, read = v => Math.round(v * 100) / 100;
        const best = M.METALS.map((m, i) => [Math.abs(Math.log(M.densityOf(read(x), read(y)) / m.rho)), i]).sort((p, q) => p[0] - q[0]);
        assert.equal(M.METALS[best[0][1]].id, r.metal, "0,01 N dəqiqliyi ilə də metal tapılır"); assert.equal(r.digits[best[0][1]], r.digit);
        assert.equal(new Set(r.digits).size, M.METALS.length);
    }
});

test("magnet: weak far away, the ball follows through the maze and never through a wall", () => {
    assert.ok(M.pull(20) > M.STICK && M.pull(130) < M.STICK && M.pull(0) === 0);
    for (const s of SEEDS.slice(0, 25)) {
        const maze = M.makeMaze(M.makeRoom(s).magnet.maze), way = M.mazePath(maze);
        assert.equal(maze.open.size, M.MAZE.cols * M.MAZE.rows - 1, "mükəmməl labirint");
        const b = {...M.mazeStart(), vx: 0, vy: 0};
        // uzaqdakı maqnit kürəni tərpətmir
        for (let i = 0; i < 60; i++) M.stepBall(b, M.mazeGoal(), maze, 1 / 60);
        near(b.x, M.mazeStart().x, 1e-6);
        const mag = {...M.mazeStart()};
        for (const [x, y] of way) { const q = M.cellAt(x, y); for (let k = 0; k < 400; k++) { const d = Math.hypot(q.x - mag.x, q.y - mag.y); if (d < 1) break; const st = Math.min(d, 260 / 60); mag.x += (q.x - mag.x) / d * st; mag.y += (q.y - mag.y) / d * st; M.stepBall(b, mag, maze, 1 / 60); } }
        for (let i = 0; i < 90; i++) M.stepBall(b, mag, maze, 1 / 60);
        assert.ok(M.atGoal(b), `toxum ${s}: kürə yuvaya çatmalıdır (${b.x.toFixed(0)}, ${b.y.toFixed(0)})`);
    }
});

test("pendulum clock: 1 m beats once a second, required lengths are inside the case", () => {
    near(M.periodOf(0.994), 2.0, 0.001); near(M.beatsOf(M.lengthFor(80)), 80, 1e-9); near(M.lengthFor(60), 0.994, 0.001);
    for (const b of M.BEATS) { const L = M.lengthFor(b); assert.ok(L > M.LLIM[0] && L < M.LLIM[1]); assert.ok(M.clockOk({beats: b}, Math.round(L * 1000) / 1000)); assert.ok(!M.clockOk({beats: b}, L * 1.04)); }
});

test("a digit counts only after the experiment has been done", () => {
    const r = M.makeRoom(5);
    assert.equal(M.judge(r, "water", r.water.digit, false), "early");
    assert.equal(M.judge(r, "water", r.water.digit, true), "ok");
    assert.equal(M.judge(r, "water", (r.water.digit + 1) % 10, true), "wrong");
});
test("ordinal suffixes follow the number", () => { assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 16, 20, 30, 40, 50, 60, 70, 80, 90, 100, 109].map(M.nth).join(" "), "1-ci 2-ci 3-cü 4-cü 5-ci 6-cı 7-ci 8-ci 9-cu 10-cu 13-cü 16-cı 20-ci 30-cu 40-cı 50-ci 60-cı 70-ci 80-ci 90-cı 100-cü 109-cu"); });
