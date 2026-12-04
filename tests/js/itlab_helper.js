"use strict";
// İT laboratoriyası testləri üçün köməkçi: `science_room` ağacını (kit + experiments + itlab) müvəqqəti
// `type: module` qovluğuna köçürür və nisbi yolla ES modul yükləyir.
//   const {load} = require("./itlab_helper");  const W = await load("itlab/sim/world.js");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const ROOT = path.resolve(__dirname, "../..");
const ROOM = path.join(ROOT, "apps/labs/static/labs/science_room");
let tmp = null;

function copyTree(src, dst) {
    fs.mkdirSync(dst, {recursive: true});
    for (const entry of fs.readdirSync(src, {withFileTypes: true})) {
        const from = path.join(src, entry.name), to = path.join(dst, entry.name);
        if (entry.isDirectory()) copyTree(from, to);
        else if (entry.name.endsWith(".js")) fs.copyFileSync(from, to);
    }
}

function ensure() {
    if (tmp) return tmp;
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "itlab-"));
    fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
    for (const dir of ["kit", "experiments", "itlab"]) {
        if (fs.existsSync(path.join(ROOM, dir))) copyTree(path.join(ROOM, dir), path.join(tmp, dir));
    }
    process.on("exit", () => fs.rmSync(tmp, {recursive: true, force: true}));
    return tmp;
}

/** science_room/ qovluğuna nisbi yol: load("itlab/sim/world.js") */
const load = rel => import(pathToFileURL(path.join(ensure(), rel)).href);

/** itlab/ altındakı bütün .js fayllarının siyahısı (mənbə yolları) — qayda testləri üçün. */
function itlabSources() {
    const out = [];
    const walk = dir => {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith(".js")) out.push(full);
        }
    };
    walk(path.join(ROOM, "itlab"));
    return out;
}

module.exports = {ROOT, ROOM, load, itlabSources};
