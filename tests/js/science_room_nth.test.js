"use strict";
// Sıra sayı şəkilçisi: «3-ci», «4-ci» kimi səhv yazılışlar olmasın.
const {test} = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), {pathToFileURL} = require("node:url");
const ROOM = path.join(__dirname, "../../apps/labs/static/labs/science_room");

test("nth: şəkilçi son oxunan rəqəmə uyğundur", async () => {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nth-")), "nth.mjs");
    fs.copyFileSync(path.join(ROOM, "itlab/sim/nth.js"), tmp);
    const {nth} = await import(pathToFileURL(tmp).href);
    assert.equal([1, 2, 3, 4, 5, 6, 7, 8, 9].map(nth).join(" "), "1-ci 2-ci 3-cü 4-cü 5-ci 6-cı 7-ci 8-ci 9-cu");
    assert.equal([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 1000].map(nth).join(" "), "10-cu 20-ci 30-cu 40-cı 50-ci 60-cı 70-ci 80-ci 90-cı 100-cü 1000-ci");
    assert.equal([13, 26, 104, "2,5", 0].map(nth).join(" "), "13-cü 26-cı 104-cü 2,5-ci 0-cı");
});
