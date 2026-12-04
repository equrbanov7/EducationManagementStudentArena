"use strict";
// İT laboratoriyası — ssenarilərin ümumi yoxlayıcısı (CONTRACT §6.5): itlab/scenarios/*.js altındakı HƏR ssenari üçün
//   • format düzgündür (id /^it_[a-z0-9_]+$/, 4–6 tapşırıq, hər birində 3 ipucu, həll, öyrənmə materialı);
//   • build()-dən sonra ən azı bir tapşırıq yerinə yetirilməyib;  • solve()-dan sonra BÜTÜN yoxlamalar keçir;
//   • experiments/<id>.js sarğısı var və mount müqaviləsini ixrac edir.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {ROOM, load} = require("./itlab_helper");

const DIR = path.join(ROOM, "itlab/scenarios");
const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(f => /^it_.*\.js$/.test(f)).sort() : [];
// Köməkçi modullar (it_x_data.js və s.) default ssenari ixrac etmir — onlar ötürülür.
const scenarioOf = async file => { const mod = await load(`itlab/scenarios/${file}`); return mod.default && typeof mod.default === "object" && mod.default.tasks ? mod.default : null; };

test("ssenari qovluğu: ən azı it_lan və it_sandbox var, id-lər unikaldır və fayl adı ilə eynidir", async () => {
    const ids = [];
    for (const file of files) {
        const sc = await scenarioOf(file);
        if (!sc) continue;
        assert.match(sc.id, /^it_[a-z0-9_]+$/, file);
        assert.equal(`${sc.id}.js`, file, `${file}: id fayl adı ilə eyni olmalıdır`);
        ids.push(sc.id);
    }
    assert.equal(new Set(ids).size, ids.length, "təkrarlanan ssenari id-si");
    for (const need of ["it_lan", "it_sandbox"]) assert.ok(ids.includes(need), `${need} yoxdur`);
});

for (const file of files) {
    test(`ssenari ${file}: format, build → ən azı bir ✗, solve → hamısı ✓`, async () => {
        const sc = await scenarioOf(file);
        if (!sc) return;
        const R = await load("itlab/ui/scenario_runner.js");
        const {createFullLab} = await load("itlab/sim/index.js");
        assert.deepEqual(R.validateScenario(sc), [], `${sc.id}: format`);
        assert.ok(Array.isArray(sc.learn) && sc.learn.length > 0, `${sc.id}: learn`);
        assert.ok(Array.isArray(sc.cheats) && sc.cheats.every(c => c.cmd && c.text), `${sc.id}: cheats`);
        assert.ok(typeof sc.solution.why === "string" && sc.solution.why.length > 20, `${sc.id}: solution.why`);

        const lab = createFullLab();
        R.buildWorld(lab, sc);
        for (const task of sc.tasks) assert.ok(lab.checks.types().includes(task.check.type) || ["all", "any", "not"].includes(task.check.type), `${sc.id}/${task.id}: naməlum yoxlama növü «${task.check.type}»`);
        const before = sc.tasks.map(t => lab.checks.run(t.check));
        assert.ok(before.some(r => !r.ok), `${sc.id}: build()-dən sonra bütün tapşırıqlar artıq yerinə yetirilib`);
        for (const [i, r] of before.entries()) if (!r.ok) assert.ok(typeof r.detail === "string" && r.detail.length > 5, `${sc.id}/${sc.tasks[i].id}: uğursuz yoxlama AZ izah (detail) verməlidir`);

        sc.solve(lab);
        for (let i = 0; i < 20; i++) lab.tick(0.5);                       // zamanla bitən proseslər (DHCP, yükləmə)
        const after = sc.tasks.map(t => [t.id, lab.checks.run(t.check)]);
        assert.deepEqual(after.filter(([, r]) => !r.ok).map(([id, r]) => `${id}: ${r.detail || ""}`), [], `${sc.id}: solve()-dan sonra keçməyən tapşırıqlar`);

        const saved = JSON.parse(JSON.stringify(lab.save()));              // dünya saf JSON-dur və bərpa olunur
        assert.ok(JSON.stringify(saved).length < 200 * 1024, `${sc.id}: saxlama 200 KB-dan böyükdür`);
        const again = createFullLab();
        again.scenario = sc;
        assert.equal(again.load(saved), true);
        again.flags = {...lab.flags};
        again.physical?.recompute?.();
        assert.deepEqual(sc.tasks.filter(t => !again.checks.run(t.check).ok).map(t => t.id), [], `${sc.id}: bərpadan sonra yoxlamalar keçmir`);
    });

    test(`ssenari ${file}: experiments sarğısı mount müqaviləsini ixrac edir`, async () => {
        const sc = await scenarioOf(file);
        if (!sc) return;
        assert.ok(fs.existsSync(path.join(ROOM, "experiments", `${sc.id}.js`)), `experiments/${sc.id}.js yoxdur`);
        const meta = (await load(`experiments/${sc.id}.js`)).default;
        assert.equal(meta.id, sc.id);
        assert.equal(meta.renderer, "dom");
        assert.equal(meta.layout, "wide");
        assert.equal(meta.exports, false);
        assert.equal(typeof meta.mount, "function");
        assert.ok(meta.title && meta.goal);
        assert.deepEqual(meta.tasks, sc.tasks.map(t => ({id: t.id, text: t.text})));
    });
}
