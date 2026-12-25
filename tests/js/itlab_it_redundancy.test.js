"use strict";
// «Ehtiyat xətlər: dövrə, STP və qəza sınağı» — ssenarinin məntiqi və bunun üçün əlavə olunan «spanning-tree … priority» əmri.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {load} = require("./itlab_helper");

async function start() {
    const sc = (await load("itlab/scenarios/it_redundancy.js")).default;
    const R = await load("itlab/ui/scenario_runner.js");
    const {createFullLab} = await load("itlab/sim/index.js");
    const lab = createFullLab();
    R.buildWorld(lab, sc);
    const check = id => lab.checks.run(sc.tasks.find(t => t.id === id).check);
    const cfg = (dev, ...lines) => lab.run(dev, ["enable", "configure terminal", ...lines, "end"]);
    return {sc, lab, check, cfg};
}
const stpOnAll = cfg => ["core", "swa", "swb"].forEach(d => cfg(d, "spanning-tree vlan 1-4094"));

test("başlanğıcda fırtına var: heç kim serverə çatmır", async () => {
    const {sc, lab} = await start();
    assert.ok(lab.engine.loops().length > 0);
    assert.equal(lab.engine.ping("pca", "10.1.20.10", {quiet: true}).ok, false);
    for (const t of sc.tasks) assert.equal(lab.checks.run(t.check).ok, false, t.id);
});

test("kabeli çıxarmaq fırtınanı dayandırır, amma tapşırıq qəbul edilmir", async () => {
    const {lab, check} = await start();
    lab.disconnect(lab.port("swa:Gi0/23").link);
    assert.equal(lab.engine.ping("pca", "10.1.20.10", {quiet: true}).ok, true, "«kabeli çıxaranda düzəlir»");
    assert.equal(check("dovre").ok, false);
});

test("STP fırtınanı dayandırır; kök qəsdən seçilməyib və kassanın ehtiyat yolu yoxdur", async () => {
    const {lab, check, cfg} = await start();
    stpOnAll(cfg);
    assert.equal(check("dovre").ok, true, check("dovre").detail);
    assert.notEqual(lab.engine.stp("swa").root, "core");
    assert.equal(check("kok").ok, false);
    const ring = check("halqa");
    assert.match(ring.detail, /PC-KASSA/);
    const links = JSON.stringify(lab.world.links);
    assert.ok(Object.values(lab.world.links).every(l => l.ok), "ölçmə kabeli kəsik qoymur");
    check("ehtiyat");
    assert.equal(JSON.stringify(lab.world.links), links);
});

test("spanning-tree priority: 4096-nın misli, running-config, yaddaş və yenidən yüklənmə", async () => {
    const {lab, check, cfg} = await start();
    stpOnAll(cfg);
    assert.match(cfg("core", "spanning-tree vlan 1-4094 priority 5000").join("\n"), /increments of 4096/);
    assert.equal(lab.dev("core").cfg.stpPriority, undefined);
    cfg("core", "spanning-tree vlan 1-4094 priority 4096");
    assert.equal(check("kok").ok, true, check("kok").detail);
    assert.match(lab.run("core", ["show running-config"])[0], /spanning-tree vlan 1-4094 priority 4096/);
    assert.match(lab.run("core", ["show spanning-tree"])[0], /priority 4096 sys-id-ext/);
    lab.run("core", ["write memory"]);
    assert.equal(lab.dev("core").nv.startup.cfg.stpPriority, 4096);
    cfg("core", "no spanning-tree vlan 1-4094 priority 4096");
    assert.equal(lab.dev("core").cfg.stpPriority, undefined);
    cfg("core", "spanning-tree vlan 1-4094 root primary");
    assert.equal(lab.engine.stp("swb").root, "core");
});

test("ehtiyat marşrut bir tərəfdə yazılsa keçmir; eyni məsafə ilə yazılsa «üzən» sayılmır", async () => {
    const {check, cfg} = await start();
    stpOnAll(cfg);
    cfg("rthq", "interface gi0/2", "no shutdown", "exit", "ip route 10.2.0.0 255.255.255.0 10.255.2.2 10");
    cfg("rtfl", "interface gi0/2", "no shutdown");
    assert.equal(check("ehtiyat").ok, false);
    cfg("rtfl", "ip route 0.0.0.0 0.0.0.0 10.255.2.1 10");
    assert.equal(check("ehtiyat").ok, true, check("ehtiyat").detail);
});

test("qəza sınağı: yalnız xətt həqiqətən kəsik ikən ölçüləndə və qaytarılandan sonra keçir", async () => {
    const {sc, lab, check, cfg} = await start();
    sc.solve(lab);
    lab.flags = {};
    assert.equal(check("sinaq").ok, false, "sınaq hələ olmayıb");
    lab.disconnect(lab.port("rthq:Gi0/1").link);
    assert.match(check("sinaq").detail, /qaytarın/);
    assert.equal(lab.connect("rthq:Gi0/1", "rtfl:Gi0/1", "cat6").ok, true);
    assert.equal(check("sinaq").ok, true, check("sinaq").detail);
    cfg("rthq", "interface gi0/1", "description X");
    assert.equal(check("saxla").ok, false, "yadda saxlanmamış dəyişiklik görünür");
});
