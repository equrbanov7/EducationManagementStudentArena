"use strict";
// Laboratoriya otağı qabığının (room.js + room_lobby.js) jsdom testləri üçün köməkçi.
//   renderPanel(staticBase)  — labs/science_room/panel.html-i ({% include %}-lərlə birlikdə) sadə qaydalarla HTML-ə çevirir:
//       {% translate "…" %} → mətnin özü (az), {% static 'labs/science_room/x' %} → staticBase + x, {% url %} → "/x/",
//       {% if %}…{% endif %} və şərhlər atılır, {{ dəyişən }} boş qalır. Django işə düşmür — şablonlar bu alt çoxluqda saxlanılır.
//   templateSources()        — bütün panel şablonlarının birləşmiş mətni (kart / qapı siyahısı yoxlamaları üçün).
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");
const ROOM = path.join(ROOT, "apps/labs/static/labs/science_room");
const TEMPLATES = path.join(ROOT, "apps/labs/templates");
const PANEL_DIR = path.join(TEMPLATES, "labs/science_room");

function expand(rel, depth = 0) {
    if (depth > 6) throw new Error("include dərinliyi: " + rel);
    const src = fs.readFileSync(path.join(TEMPLATES, rel), "utf8");
    return src.replace(/\{% include "([^"]+)" %\}/g, (_, inner) => expand(inner, depth + 1));
}

function renderPanel(staticBase = "/static/labs/science_room/") {
    return expand("labs/science_room/panel.html")
        .replace(/\{% comment %\}[\s\S]*?\{% endcomment %\}/g, "")
        .replace(/\{#.*?#\}/g, "")
        .replace(/\{% if [^%]*%\}[\s\S]*?\{% endif %\}/g, "")
        .replace(/\{% translate (["'])((?:(?!\1).)*)\1[^%]*%\}/g, "$2")
        .replace(/\{% static (["'])labs\/science_room\/((?:(?!\1).)*)\1 %\}/g, (_, _q, rel) => staticBase + rel)
        .replace(/\{% static (["'])((?:(?!\1).)*)\1 %\}/g, "/static/$2")
        .replace(/\{% url [^%]*%\}/g, "/x/")
        .replace(/\{%[^%]*%\}/g, "")
        .replace(/\{\{[^}]*\}\}/g, "");
}

function templateSources() {
    const out = [];
    const walk = dir => {
        for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith(".html")) out.push(fs.readFileSync(full, "utf8"));
        }
    };
    walk(PANEL_DIR);
    return out.join("\n");
}

function copyTree(src, dst) {
    fs.mkdirSync(dst, {recursive: true});
    for (const entry of fs.readdirSync(src, {withFileTypes: true})) {
        const from = path.join(src, entry.name), to = path.join(dst, entry.name);
        if (entry.isDirectory()) copyTree(from, to);
        else if (entry.name.endsWith(".js")) fs.copyFileSync(from, to);
    }
}

module.exports = {ROOT, ROOM, PANEL_DIR, renderPanel, templateSources, copyTree};
