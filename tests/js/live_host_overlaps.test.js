/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-15 — aparıcı ekranında iki köhnə kəsişmə (sahib: «Yes, fix them»):
   1) bomba sualında üzən bomba sağdakı «0 / N cavab» sayğacını (×2 sikkə / ×4 qum saatı isə soldakı halqanı)
      örtürdü → rəsmlər artıq öz yuvasındadır: cavab vaxtı `.hx-qrow`-un yan sütununda halqanın / sayğacın
      ÜSTÜNDƏ (ölçü sətirdəki boş yerə görə), oxuma vaxtı oxuma zolağının uclarında; alçaq ekranda gizlənir;
   2) finalda panel düyməsi podium pərdəsinin altında qalırdı → konteyner finalda podiumun üstünə qalxır,
      tam ekran olduğu üçün kliklərə şəffafdır (podium düymələri işləyir), idarə elementləri klik qəbul edir.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const JS = path.join(ROOT, "apps/live_exam/static/js/host_lobby");
const CSS = path.join(ROOT, "apps/live_exam/static/css/host_lobby");
const read = (file) => fs.readFileSync(file, "utf8");

test("question scenes: power art sits in the qrow side columns (answers) and in the read bar (reading)", () => {
    const src = read(path.join(JS, "question.js"));
    const answers = src.slice(src.indexOf("function renderAnswersStage"));
    const qrow = answers.slice(answers.indexOf('<div class="hx-qrow">'), answers.indexOf("</div>", answers.indexOf('<div class="hx-qrow">')));
    assert.match(qrow, /\$\{hudMarkup\(\)\}[\s\S]*\$\{answeredMarkup\(\)\}[\s\S]*\$\{doubleSceneMarkup\(question\)\}\$\{quadSceneMarkup\(question\)\}\$\{bombArtMarkup\(question\)\}/);
    const reading = src.slice(src.indexOf("function renderQuestionOnlyStage"), src.indexOf("function hudMarkup"));
    assert.match(reading, /<div class="hx-readbar"[\s\S]*\$\{doubleSceneMarkup\(question\)\}\$\{quadSceneMarkup\(question\)\}[\s\S]*\$\{bombArtMarkup\(question\)\}/);
    assert.doesNotMatch(src, /bombSceneMarkup\(question\)/, "üzən (mütləq mövqeli) bomba artıq səhnəyə qoyulmur");
    assert.match(src, /\$\{bombVignetteMarkup\(question\)\}/, "qırmızı vinyet qalır");
});

test("slot CSS: explicit grid cells, size limited by the free space above the ring/counter, hidden on short screens", () => {
    const css = read(path.join(CSS, "_powerups_fx.css"));
    for (const [sel, col] of [[".hx-timer", 1], [".hx-qcard", 2], [".hx-answered", 3]]) {
        assert.match(css, new RegExp(`\\.hx-qrow > \\${sel} \\{ grid-column: ${col}; grid-row: 1; \\}`));
    }
    assert.match(css, /height: max\(0px, min\(clamp\(44px, 5\.4cqw, 104px\), calc\(\(100% - var\(--hx-side-ring\)\) \/ 2 - 10px\)\)\);/);
    assert.match(css, /\.hx-qrow > \.hx-bomb \{ grid-column: 3;/);
    assert.match(css, /@container hxstage \(max-width: 900px\) \{\s*\.hx-qrow > \.hx-bomb,/);
    assert.match(css, /@media \(max-height: 680px\) \{\s*\.hx-qrow > \.hx-bomb,\s*\.hx-qrow > \.hx-double,\s*\.hx-qrow > \.hx-quad \{ display: none; \}/);
    assert.match(css, /\.hx-readbar > \.hx-bomb,/);
});

test("finale: host container lifted above the podium but click-through; only controls take clicks", () => {
    const css = read(path.join(CSS, "_hud_top.css"));
    assert.match(css, /\[data-session-state="finished"\] \.host-container \{\s*z-index: 56;\s*pointer-events: none;\s*\}/);
    assert.match(css, /\[data-session-state="finished"\] :is\(\.host-sidebar-edge-toggle, \.host-quick-actions, \.host-sidebar-backdrop, \.control-bar\) \{\s*pointer-events: auto;/);
    const part5 = read(path.join(CSS, "_part5.css"));
    assert.match(part5, /\.final-podium \{[\s\S]*?z-index: 50;/, "podium z 50 — konteyner (56) onun üstündədir");
});
