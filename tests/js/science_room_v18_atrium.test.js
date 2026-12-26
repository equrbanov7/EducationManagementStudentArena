// İkimərtəbəli muzey: qapılar üst-üstə düşmür, hər qapıya yol var, divardan keçilmir, pilləkən iki mərtəbəni birləşdirir, xatirə qanadı ayrıdır.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {pathToFileURL} = require("node:url");

const DIR = path.join(__dirname, "../../apps/labs/static/labs/science_room/gallery");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "atrium-"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
for (const f of ["atrium_walk.js", "layout.js", "motion.js"]) fs.copyFileSync(path.join(DIR, f), path.join(tmp, f));
const load = () => import(pathToFileURL(path.join(tmp, "atrium_walk.js")).href);
const read = f => fs.readFileSync(path.join(DIR, f), "utf8");
test.after(() => fs.rmSync(tmp, {recursive: true, force: true}));

const READY = ["history", "sculpture", "painting", "it", "ai", "demo", "illusions", "architecture", "carpet", "instruments", "nature", "space", "ancient", "inventions", "cultures", "wonders"];
/** n: xatirə zalı ilə birlikdə zalların ümumi sayı. */
function halls(n) {
    const own = READY.slice(0, Math.min(n, 17) - 1).map(id => ({id, title: id, builtin: true}));
    return {builtin: [{id: "heroes", title: "Xatirə", solemn: true, builtin: true}, ...own], halls: Array.from({length: Math.max(0, n - 17)}, (_, i) => ({id: `h${i}`, title: `Zal ${i}`}))};
}
const run = (stroll, seconds) => { for (let i = 0; i < seconds * 60; i++) stroll.update(1 / 60); };

for (const n of [7, 17, 40]) test(`${n} zal: qapılar yerləşir, üst-üstə düşmür və hamısına yol var`, async () => {
    const {planMuseum, createGround, findRoute, frontOf, SIZE, WING} = await load(), input = halls(n), plan = planMuseum({...input, free: true}), ground = createGround(plan);
    const ids = plan.doors.map(d => String(d.id)), {doors} = plan;
    assert.equal(new Set(ids).size, ids.length);
    for (const h of input.builtin) assert.ok(ids.includes(h.id), `${h.id} yoxdur`);
    assert.equal(doors.filter(d => d.kind === "hall" && !d.hall.builtin).length + plan.rest.length, input.halls.length, "itən zal yoxdur");
    assert.equal(ids.includes("more"), plan.rest.length > 0);
    assert.equal(plan.rest.length > 0, n === 40);
    assert.deepEqual(doors.map(d => d.no), doors.map((_, i) => i + 1));
    for (const [i, a] of doors.entries()) for (const b of doors.slice(i + 1)) if (a.floor === b.floor) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= SIZE.door + 0.6, `${a.id} / ${b.id}`);
    const [low, high] = [0, 1].map(f => doors.filter(d => d.floor === f && d.kind !== "memorial").length);
    assert.ok(low && high && Math.abs(low - high) <= 4, `mərtəbələr: ${low} / ${high}`);
    for (const d of doors.filter(d => d.kind !== "memorial")) {
        if (d.wall === "north") assert.ok(Math.abs(d.x) + SIZE.door / 2 < SIZE.half);
        else assert.ok(Math.abs(d.z) + SIZE.door / 2 < plan.depth);
        if (d.wall === "west" && !d.floor) assert.ok(Math.abs(d.z - plan.wing.z) - SIZE.door / 2 >= WING.half, `${d.id} qanadın girişindədir`);
    }
    for (const from of [plan.start, plan.arrive]) for (const d of doors) {
        const to = frontOf(d), route = findRoute(ground, from, to);
        assert.equal(ground.step(to.zone, to.x, to.z), to.zone, `${d.id}: qarşısı tutulub`);
        assert.ok(route, `${d.id}: yol yoxdur`);
        let at = from;
        for (const p of route) { assert.ok(ground.clear(at, p), `${d.id}: yol divardan keçir`); at = p; }
    }
});

test("bina zalların sayına görə uzanır, hazır zal çox olanda da kənarda qalmır", async () => {
    const {planMuseum} = await load(), many = Array.from({length: 45}, (_, i) => ({id: `b${i}`, builtin: true}));
    const plan = planMuseum({builtin: many, halls: [{id: "x"}, {id: "y"}], free: true});
    assert.equal(plan.doors.filter(d => d.kind === "hall" && d.hall.builtin).length, 45);
    assert.ok(planMuseum(halls(7)).depth < planMuseum(halls(40)).depth);
    for (let n = 1; n <= 70; n++) for (const free of [true, false]) { const input = halls(n), p = planMuseum({...input, free}); assert.equal(p.doors.filter(d => d.hall).length + p.rest.length, input.builtin.length + input.halls.length, `${n}`); }
    assert.equal(planMuseum({}).doors.length, 0);
});

test("xatirə qanadı: ayrıca otaqda tək qapı, yaxınlığında oyun və əyləncə qapısı yoxdur; sərbəst otaq yalnız istənəndə", async () => {
    const {planMuseum, SIZE} = await load();
    for (const n of [7, 8, 17, 40]) {
        const plan = planMuseum({...halls(n), free: true}), gate = plan.doors.find(d => d.kind === "memorial"), free = plan.doors.find(d => d.kind === "free");
        assert.ok(gate.x < -SIZE.half - 5); assert.equal(plan.doors.filter(d => d.x < -SIZE.half - 0.1).length, 1);
        assert.equal(free.floor, 0); assert.equal(free.wall, "east");
        for (const d of plan.doors.filter(d => !d.floor && ["free", "illusions", "demo", "more"].includes(String(d.id)))) assert.ok(Math.hypot(d.x + SIZE.half, d.z - plan.wing.z) > 8, `${n}: ${d.id}`);
        assert.ok(!planMuseum({...halls(n), free: false}).doors.some(d => d.kind === "free"));
    }
    assert.equal(planMuseum({builtin: halls(7).builtin.slice(1)}).wing, null);
});

test("toqquşma: divar, sürahi, sütun, kürsü və pilləkənin yanı keçilmir", async () => {
    const {planMuseum, createGround, createStroll, SIZE, STAIR} = await load(), plan = planMuseum(halls(17)), ground = createGround(plan);
    assert.equal(ground.step("ground", SIZE.half, 0), null);
    assert.equal(ground.step("ground", 0, plan.depth), null);
    assert.equal(ground.step("ground", plan.statues[0].x, plan.statues[0].z), null);
    const column = plan.columns.find(c => !c.upper);
    assert.equal(ground.step("ground", column.x, column.z), null);
    assert.equal(ground.step("ground", STAIR.half, plan.stair.foot - 3), null, "pilləkənin böyrü");
    assert.equal(ground.step("ground", 0, plan.stair.top + 1), null, "pilləkənin altı");
    assert.equal(ground.step("upper", 0, 4), null, "eyvandan atriuma düşmək olmaz");
    // Hər istiqamətə uzun-uzadı itələmək: gəzən həmişə icazəli yerdə qalır.
    for (let i = 0; i < 24; i++) for (const start of [plan.start, plan.arrive]) {
        const s = createStroll(plan, ground); s.place({...start, yaw: (i / 24) * Math.PI * 2}); s.held.ahead = 1; s.held.run = true;
        for (let k = 0; k < 480; k++) { s.update(1 / 60); assert.equal(ground.step(s.now.zone, s.now.x, s.now.z), s.now.zone); }
    }
});

test("pilləkən: hündürlük fasiləsiz artır və yeriyərək yuxarı qalxılır, geri enilir", async () => {
    const {planMuseum, createGround, createStroll, stairHeight, SIZE, STAIR} = await load(), plan = planMuseum(halls(7)), {foot, top} = plan.stair;
    assert.equal(stairHeight(plan, foot), 0); assert.ok(Math.abs(stairHeight(plan, top) - SIZE.rise) < 1e-9);
    let last = 0;
    for (let z = foot; z >= top; z -= 0.05) { const h = stairHeight(plan, z); assert.ok(h >= last - 1e-9 && h - last < 0.04); last = h; }
    const step = SIZE.rise / 2 / STAIR.steps; assert.ok(step >= 0.14 && step <= 0.18, `pillə ${step}`); assert.ok(STAIR.tread >= 0.28);
    const s = createStroll(plan, createGround(plan)); s.held.ahead = 1; run(s, 9);
    assert.equal(s.now.zone, "upper"); assert.ok(Math.abs(s.now.y - SIZE.rise - 1.62) < 0.02);
    s.held.ahead = -1; run(s, 9);
    assert.equal(s.now.zone, "ground"); assert.ok(Math.abs(s.now.y - 1.62) < 0.02);
    s.stop(); run(s, 1); assert.equal(s.update(1 / 60), false, "duranda kadr çəkilmir");
});

test("hazır yolla getmək: ikinci mərtəbədəki qapıya çatır və qapıya baxır; əl ilə hərəkət yolu dayandırır", async () => {
    const {planMuseum, createGround, createStroll, frontOf, nearestDoor} = await load(), plan = planMuseum(halls(17)), s = createStroll(plan, createGround(plan)), door = plan.doors.filter(d => d.floor).at(-1);
    let ok = null; s.go(frontOf(door)).then(v => { ok = v; }); run(s, 25); await null; await null;
    assert.equal(ok, true); assert.equal(nearestDoor(plan, s.now), door);
    ok = null; s.go(plan.start).then(v => { ok = v; }); run(s, 0.5); s.held.ahead = 1; run(s, 0.2); await null; await null;
    assert.equal(ok, false); assert.equal(s.travelling, false);
});

test("mənbə qaydaları: ölçü, CSP, sabit zal sayı yoxdur, kontekst boşaldılır", () => {
    for (const f of ["atrium.js", "atrium_build.js", "atrium_walk.js"]) { const s = read(f); assert.ok(s.split("\n").length <= 600, f); assert.doesNotMatch(s, /innerHTML|https?:\/\/(?!\|)[a-z]/, f); }
    const s = read("atrium.js");
    assert.match(s, /forceContextLoss/); assert.match(s, /visibilitychange/); assert.match(s, /failIfMajorPerformanceCaveat/);
    assert.ok(s.indexOf("drop();\n        try { await (door.kind") > 0, "kontekst zal açılmazdan əvvəl boşaldılır");
    assert.match(read("atrium.css"), /prefers-reduced-motion/);
});
