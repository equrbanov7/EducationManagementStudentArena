/* ═══════════════════════════════════════════════════════════════════════════
   Səbəb gözləyən qeydlər itmir (sahib 2026-12-23, üçüncü yoxlama):
   * «Data bərpası» pəncərəsinin fonu, ✕ və Escape yalnız GİZLƏDİR; imtina təsdiqlə, sayı deyərək olur;
   * yazılan səbəb ikinci rədddə silinmir və səhifədəki sonrakı köhnə tarixli qeydlərdə özü işlədilir;
   * başqa cihazda açıq qalmış öz qeydləri jurnalın zolağından səbəblə yazılır.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { ALL, ROOT, cell, fail, grid, ok, open } = require("./journal_harness.js");

const SCRIPTS = [...ALL, "journal_full_edit.js", "journal_unwritten_banner.js"];
const DIALOG =
    '<div data-jd-fe-dialog hidden data-msg-reverted="rev {n}" data-discard-title="T" data-discard-body="lose {n}" data-discard-ok="yes" data-discard-back="back">' +
    '<div data-jd-fe-backdrop></div><button data-jd-fe-hide>x</button><p data-jd-fe-dialog-lessons data-label="L:"></p>' +
    '<textarea data-jd-fe-dialog-input data-min="3"></textarea><small data-jd-fe-dialog-error hidden></small>' +
    "<button data-jd-fe-cancel>c</button><button data-jd-fe-confirm>ok</button></div>";
const REASON =
    '<input type="hidden" name="full_edit_reason" value="" data-jd-autosave-extra data-jd-fe-reason>' +
    '<button type="button" data-jd-fe-reopen data-label="write ({n})" hidden></button>';
const fgrid = (cells) => grid(cells, "data-jd-full-edit").replace("<table>", REASON + "<table>").replace("data-msg-held=", 'data-msg-reason="reason {n}" data-msg-held=');
const refuse = (keys, more = {}) =>
    fail(409, { ok: false, safe: true, code: "reason_required", message: "R", reason_cells: keys, unwritten_cells: keys, written: 0, reason_lessons: [{ date: "08.12.2026", count: keys.length }], ...more });

function page(options = {}) {
    const p = open({ body: fgrid(cell("E1") + cell("E2") + cell("E3")), scripts: SCRIPTS, extra: DIALOG, ...options });
    const $ = (s) => p.w.document.querySelector(s);
    $("[data-jd-vault]").setAttribute("data-withdraw-url", "/w/");
    const marks = () => p.calls.filter((c) => c.url !== "/w/");
    return Object.assign(p, {
        $, marks,
        box: () => $("[data-jd-fe-dialog]"),
        input: () => $("[data-jd-fe-dialog-input]"),
        reopen: () => $("[data-jd-fe-reopen]"),
        withdrawn: () => p.calls.filter((c) => c.url === "/w/"),
        escape: () => p.w.document.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
        pick: async (i, v, answer) => {
            p.choose(i, v);
            p.tick(900);
            const call = marks().at(-1);
            if (answer) call.reject(answer);
            await p.settle();
            p.tick(1);
            return call;
        },
    });
}

test("the backdrop, ✕ and Escape only hide the dialog: the marks stay and nothing is withdrawn", async () => {
    for (const way of ["backdrop", "hide", "escape"]) {
        const p = page();
        await p.pick(0, "qb", refuse(["L1__E1"]));
        assert.equal(p.box().hidden, false);
        p.tick(2000);
        if (way === "escape") p.escape();
        else p.$(`[data-jd-fe-${way}]`).click();
        p.tick(60000);
        assert.equal(p.box().hidden, true, way);
        assert.equal(p.selects[0].value, "qb", way);
        assert.equal(p.withdrawn().length, 0, way);
        assert.ok(Object.keys(p.dump()).some((k) => k.startsWith("jdDraft:")), "the browser copy stays");
        assert.equal(p.summary(), "reason 1");
        assert.equal(p.reopen().hidden, false);
        assert.equal(p.reopen().textContent.trim(), "write (1)");
        assert.equal(p.fire("beforeunload").defaultPrevented, true);
    }
});

test("a click that lands on the backdrop while the teacher is still marking does nothing", async () => {
    const p = page();
    await p.pick(0, "qb", refuse(["L1__E1"]));
    p.$("[data-jd-fe-backdrop]").click();
    p.tick(500);
    p.$("[data-jd-fe-backdrop]").click();
    assert.equal(p.box().hidden, false);
});

test("after hiding, the button collects all waiting marks and one reason writes them", async () => {
    const p = page();
    await p.pick(0, "qb", refuse(["L1__E1"]));
    p.input().value = "yarımçıq səb";
    p.$("[data-jd-fe-hide]").click();
    await p.pick(1, "ie", refuse(["L1__E2"]));
    assert.equal(p.box().hidden, true, "a teacher who chose to continue is not interrupted on every mark");
    assert.equal(p.reopen().textContent.trim(), "write (2)");
    p.reopen().click();
    assert.equal(p.box().hidden, false);
    assert.equal(p.input().value, "yarımçıq səb", "the typed text survived hiding");
    p.input().value = "internet kəsilmişdi";
    p.$("[data-jd-fe-confirm]").click();
    const sent = p.marks().at(-1).f;
    assert.deepEqual([sent.att__L1__E1, sent.att__L1__E2, sent.full_edit_reason], ["absent", "present", "internet kəsilmişdi"]);
    p.marks().at(-1).resolve(ok({ written: 2 }));
    await p.settle();
    p.tick(1);
    assert.equal(p.reopen().hidden, true);
    assert.equal(p.summary(), "clean");
    const next = await p.pick(2, "qb");
    assert.equal(next.f.full_edit_reason, "internet kəsilmişdi", "later old-date marks reuse the reason");
    assert.equal(p.box().hidden, true);
});

test("«Yadda saxla» asks for the reason again after the dialog was hidden", async () => {
    const p = page();
    await p.pick(0, "qb", refuse(["L1__E1"]));
    p.$("[data-jd-fe-hide]").click();
    p.$("button[type=submit]").click();
    p.marks().at(-1).reject(refuse(["L1__E1"]));
    await p.settle();
    assert.equal(p.box().hidden, false);
});

test("a second refusal does not wipe the reason being typed", async () => {
    const p = page();
    p.choose(0, "qb");
    p.tick(900);
    p.choose(1, "qb"); // birinci sorğu hələ yoldadır
    p.marks()[0].reject(refuse(["L1__E1"]));
    await p.settle();
    p.input().value = "köhnə sistemdə qal";
    p.tick(900);
    p.marks()[1].reject(refuse(["L1__E2"]));
    await p.settle();
    assert.equal(p.input().value, "köhnə sistemdə qal");
    assert.equal(p.box().hidden, false);
});

test("a request sent before the reason was given is repeated with it, without asking again", async () => {
    const p = page();
    await p.pick(0, "qb", refuse(["L1__E1"]));
    p.choose(1, "qb");
    p.tick(900); // səbəbsiz sorğu yoldadır
    const early = p.marks().at(-1);
    p.input().value = "jurnal bağlı idi";
    p.$("[data-jd-fe-confirm]").click();
    early.reject(refuse(["L1__E2"]));
    await p.settle();
    p.tick(1000);
    assert.equal(p.box().hidden, true);
    const last = p.marks().at(-1).f;
    assert.deepEqual([last.att__L1__E1, last.att__L1__E2, last.full_edit_reason], ["absent", "absent", "jurnal bağlı idi"]);
    p.marks().at(-1).reject(refuse(["L1__E1", "L1__E2"])); // server yenə rədd edir → sonsuz dövrə yox, sual
    await p.settle();
    p.tick(1000);
    for (let i = 0; i < 3 && p.box().hidden; i += 1) {
        p.marks().at(-1).reject(refuse(["L1__E1", "L1__E2"]));
        await p.settle();
        p.tick(1000);
    }
    assert.equal(p.box().hidden, false);
});

test("«İmtina et» names the count, and discards only after the confirmation", async () => {
    const p = page();
    p.choose(0, "qb");
    await p.pick(1, "ie", refuse(["L1__E1", "L1__E2"]));
    p.$("[data-jd-fe-cancel]").click();
    assert.match(p.$(".jd-sw-del__body").textContent, /lose 2/);
    assert.equal(p.$(".jd-sw-del__cancel").textContent, "back");
    p.escape();
    assert.equal(p.$(".jd-sw-del-overlay"), null);
    assert.equal(p.box().hidden, false, "Escape closes only the question");
    p.$("[data-jd-fe-cancel]").click();
    p.$(".jd-sw-del__cancel").click();
    p.tick(1000);
    assert.deepEqual([p.selects[0].value, p.selects[1].value, p.withdrawn().length], ["qb", "ie", 0]);
    p.$("[data-jd-fe-cancel]").click();
    p.$(".jd-sw-del__ok").click();
    p.tick(1000);
    assert.deepEqual([p.selects[0].value, p.selects[1].value], ["", ""]);
    assert.equal(p.withdrawn().length, 1);
    assert.equal(p.box().hidden, true);
    assert.equal(p.reopen().hidden, true);
    assert.ok(p.toasts.includes("rev 2"));
});

test("the shipped template: only «İmtina et» discards", () => {
    const html = fs.readFileSync(path.join(ROOT, "apps/registrar/templates/registrar/partials/_jd_full_edit.html"), "utf8");
    assert.equal(html.split("data-jd-fe-cancel").length - 1, 1);
    assert.match(html, /jd-modal-backdrop" data-jd-fe-backdrop/);
    assert.match(html, /jd2-modal-close" data-jd-fe-hide/);
});

// ── Başqa cihazda açıq qalmış öz qeydləri ───────────────────────────────────
const row = (key, value, more = {}) => ({ id: (more.mine === false ? "x" : "") + key, key, kind: "mark", text: value, author: "M", reason: "R", at: "08.12.2026 10:55", mine: true, value, seen: "", age: 3600, label: "08.12.2026 · Seminar", ...more });
const banner = (rows) => {
    const item = (r) => `<li data-jd-unwritten-item="${r.id}">${r.key}</li>`;
    return (
        '<div data-jd-unwritten data-cell-tpl="{value}" data-count-tpl="left {n}" data-msg-failed="failed"><span data-jd-unwritten-text>left</span>' +
        '<button type="button" data-jd-unwritten-save data-label="save ({n})"></button>' +
        `<ul data-jd-unwritten-group>${rows.map(item).join("")}</ul></div>` +
        `<script id="jd-unwritten-cells" type="application/json">${JSON.stringify(rows)}</script>`
    );
};
const withRows = (rows, cells = cell("E1") + cell("E2")) => page({ body: banner(rows) + fgrid(cells) });

test("own open marks from another device: one reason writes both the cell on the page and the one that is not", async () => {
    const p = withRows([row("L1__E1", "absent|"), row("L7__E1", "present|8"), row("L1__E2", "absent|", { mine: false })]);
    const button = p.$("[data-jd-unwritten-save]");
    assert.equal(button.textContent, "save (2)", "another teacher's mark is not mine to write");
    button.click();
    assert.match(p.$("[data-jd-fe-dialog-lessons]").textContent, /08\.12\.2026 · Seminar \(2\)/);
    p.input().value = "auditoriyada qalıb";
    p.$("[data-jd-fe-confirm]").click();
    assert.equal(p.marks().length, 2);
    const off = p.marks().find((c) => c.f.att__L7__E1);
    const on = p.marks().find((c) => c.f.att__L1__E1);
    assert.deepEqual([off.f.score__L7__E1, off.f.orig__L7__E1, off.f.full_edit_reason, off.f.action, off.f.page_user], ["8", "", "auditoriyada qalıb", "save_marks", "u1"]);
    assert.ok(Number(off.f.age__L7__E1) >= 3600);
    assert.equal(on.f.full_edit_reason, "auditoriyada qalıb");
    assert.equal(p.selects[0].value, "qb");
    off.resolve(ok());
    on.resolve(ok());
    await p.settle();
    p.tick(1);
    assert.equal(p.$("[data-jd-unwritten-text]").textContent, "left 1");
    assert.equal(button.hidden, true);
    assert.deepEqual([...p.w.document.querySelectorAll("[data-jd-unwritten-item]")].map((li) => li.hidden), [true, true, false]);
    assert.ok(p.toasts.includes("written 1"));
});

test("a mark refused again or not delivered stays on the banner", async () => {
    const p = withRows([row("L7__E1", "present|8"), row("L7__E2", "absent|")]);
    const go = () => { p.$("[data-jd-unwritten-save]").click(); p.input().value = "səbəb"; p.$("[data-jd-fe-confirm]").click(); };
    go();
    p.marks()[0].reject(new TypeError("net"));
    await p.settle();
    assert.ok(p.toasts.includes("failed"));
    assert.equal(p.$("[data-jd-unwritten-save]").textContent, "save (2)");
    go();
    p.marks()[1].resolve(ok({ written: 1, conflict: 1, conflict_cells: ["L7__E2"], unwritten_cells: ["L7__E2"] }));
    await p.settle();
    assert.equal(p.$("[data-jd-unwritten-save]").textContent, "save (1)");
    assert.equal(p.$("[data-jd-unwritten]").hidden, false);
});

test("a newer value typed on this device is never replaced by the older one from the list", () => {
    const p = withRows([row("L1__E1", "absent|"), row("L1__E2", "absent|", { seen: "present|7" })]);
    p.choose(0, "9");
    assert.equal(p.$("[data-jd-unwritten-save]").textContent, "save (1)");
    p.$("[data-jd-unwritten-save]").click();
    p.input().value = "səbəb";
    p.$("[data-jd-fe-confirm]").click();
    assert.equal(p.selects[0].value, "9");
    assert.equal(p.selects[1].value, "", "the journal has moved on — the server decides (conflict)");
    const sent = p.marks().find((c) => c.f.att__L1__E2);
    assert.equal(sent.f.orig__L1__E2, "present|7");
});

test("discarding from the banner withdraws exactly those marks after the confirmation", () => {
    const p = withRows([row("L7__E1", "present|8"), row("L7__E2", "absent|")]);
    p.$("[data-jd-unwritten-save]").click();
    p.$("[data-jd-fe-cancel]").click();
    assert.match(p.$(".jd-sw-del__body").textContent, /lose 2/);
    p.$(".jd-sw-del__ok").click();
    assert.equal(p.withdrawn().length, 1);
    assert.equal(p.marks().length, 0);
    assert.equal(p.$("[data-jd-unwritten]").hidden, true);
});

test("on a tab without the grid the list is written too", () => {
    const p = page({ body: banner([row("L1__E1", "absent|")]) + "<p>Yekun</p>" });
    p.$("[data-jd-unwritten-save]").click();
    p.input().value = "səbəb";
    p.$("[data-jd-fe-confirm]").click();
    assert.equal(p.marks()[0].f.att__L1__E1, "absent");
    assert.equal(p.marks()[0].f.full_edit_reason, "səbəb");
});

test("a conflict or a colleague's row on the same cell never makes an open mark disappear from the banner", async () => {
    const p = withRows([row("L1__E1", "absent|"), row("L1__E1", "present|7", { mine: false })]);
    p.$("[data-jd-unwritten-save]").click();
    p.input().value = "səbəb";
    p.$("[data-jd-fe-confirm]").click();
    p.marks()[0].resolve(ok({ written: 0, conflict: 1, conflict_cells: ["L1__E1"], conflict_values: { L1__E1: "present|9" }, unwritten_cells: ["L1__E1"] }));
    await p.settle();
    p.tick(1);
    assert.equal(p.$("[data-jd-unwritten]").hidden, false);
    assert.equal(p.$("[data-jd-unwritten-text]").textContent, "left 2");
    p.w.EMSJournalUnsent.withdraw("o1", "mark", ["L1__E1"]);
    assert.equal(p.$("[data-jd-unwritten-text]").textContent, "left 1", "my withdrawal closes only my row");
});

test("a value typed on another device after this page was opened is not closed by writing or discarding the older one", () => {
    const later = 600000; // vərəq 10 dəqiqə açıqdır — telefonda yazılanı bilmir
    const p = withRows([row("L1__E1", "present|8"), row("L7__E1", "present|8")]);
    p.tick(later);
    p.$("[data-jd-unwritten-save]").click();
    p.input().value = "səbəb";
    p.$("[data-jd-fe-confirm]").click();
    const on = p.marks().find((c) => c.f.att__L1__E1).f;
    const off = p.marks().find((c) => c.f.att__L7__E1).f;
    assert.ok(Number(on.age__L1__E1) >= 4200, "the cell on the sheet: " + on.age__L1__E1);
    assert.ok(Number(off.age__L7__E1) >= 4200, "the cell sent directly: " + off.age__L7__E1);

    const q = withRows([row("L7__E1", "present|8")]);
    q.tick(later);
    q.$("[data-jd-unwritten-save]").click();
    q.$("[data-jd-fe-cancel]").click();
    q.$(".jd-sw-del__ok").click();
    assert.ok(Number(q.withdrawn()[0].f.age) >= 600);
});

test("discarding a mark that waits on the sheet closes only what this page has sent", async () => {
    const p = withRows([row("L1__E1", "absent|")]);
    await p.pick(0, "qb", refuse(["L1__E1"]));
    p.$("[data-jd-fe-hide]").click();
    p.tick(600000);
    p.$("[data-jd-unwritten-save]").click();
    p.$("[data-jd-fe-cancel]").click();
    p.$(".jd-sw-del__ok").click();
    p.tick(1);
    assert.equal(p.selects[0].value, "");
    assert.ok(p.withdrawn().length > 0);
    p.withdrawn().forEach((c) => assert.ok(Number(c.f.age) >= 600, "age " + c.f.age));
});

test("the reason is not carried to the next day by the draft", () => {
    const p = page();
    p.$("[data-jd-fe-reason]").value = "dünənki səbəb";
    p.choose(0, "qb");
    const key = Object.keys(p.dump()).find((k) => k.startsWith("jdDraft:"));
    const draft = JSON.parse(p.dump()[key]);
    assert.equal("full_edit_reason" in draft, false, "not written");
    const old = { "jdDraft:u1:o1:t:old": JSON.stringify({ ...draft, full_edit_reason: "dünənki səbəb" }) };
    const q = page({ store: old });
    assert.equal(q.selects[0].value, "qb", "the mark itself is restored");
    assert.equal(q.$("[data-jd-fe-reason]").value, "", "a draft saved by the older version");
});

test("the dialog opened from the banner names the lessons waiting on the sheet too", async () => {
    const heads = '<i id="jd-lesson-L1" data-jd-hint-col="08.12.2026 · Seminar"></i><i id="jd-lesson-L2" data-jd-hint-col="15.12.2026 · Mühazirə"></i>';
    const p = page({ body: heads + banner([row("L1__E1", "absent|")]) + fgrid(cell("E1") + cell("E2") + cell("E1", "", { lesson: "L2" })) });
    p.choose(0, "qb"); // zolaqdakı qeydin özü — iki dəfə sayılmır
    p.choose(1, "qb");
    await p.pick(2, "qb", refuse(["L1__E1", "L1__E2", "L2__E1"]));
    p.$("[data-jd-fe-hide]").click();
    p.$("[data-jd-unwritten-save]").click();
    assert.equal(p.$("[data-jd-fe-dialog-lessons]").textContent, "L: 08.12.2026 · Seminar (2), 15.12.2026 · Mühazirə (1)");
});
