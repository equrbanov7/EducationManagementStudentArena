/* Seyfin ÖZÜ çatdırdığı qeyd ekrana da gəlir (QA 2026-12-25) — journal_vault_link.js: `jd:vault-changed`
   (detail.delivered) işləyicisi və `shown()`.

   Səssiz itki ssenarisi: müəllim boş xanaya 7 yazır, göndəriş çatmır (qeyd seyfdədir). Səhifə yenilənəndə bazada artıq
   başqa dəyər (i/e) var — qeyd xanaya qoyula bilmir, ekranda i/e qalır. ~1 dəqiqə sonra seyf 7-ni özü çatdırır (server
   qəbul edir). Əvvəl işləyici yalnız `rememberSent(7)` edirdi: ekranda i/e, xana «yazılmayıb» sayılırdı və çıxış
   göndərişi / növbəti avtomatik yazı i/e-ni `origsent=7` ilə TƏZƏ seçim kimi aparıb müəllimin 7-sini silirdi.
   İndi bu səhifədə toxunulmamış xana çatdırılan dəyərə çəkilir və heç nə yenidən göndərilmir. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { BAR, cell, grid, ok, open } = require("./journal_harness.js");

const NOW_MS = 1766650002000;
const kcell = (e, v) =>
    `<td data-jd-cell="C1__${e}"><input type="hidden" name="korig__C1__${e}" value="${v}" data-jd-orig><div class="jd2-semselect">` +
    `<select data-jd-kscore name="kscore__C1__${e}">${["", "10", "15", "20"].map((o) => `<option value="${o}"${o === v ? " selected" : ""}>${o}</option>`).join("")}</select></div></td>`;
const kform = (c) =>
    '<form method="post" data-jd-draft="kollokvium" data-jd-autosave data-jd-autosave-url="/k/o1/">' +
    `<input type="hidden" name="csrfmiddlewaretoken" value="tok"><table><tbody><tr>${c}</tr></tbody></table>${BAR}</form>`;

const field = (p, i, prefix) => p.td(i).querySelector(`input[name^="${prefix}"]`);
const orig = (p, i) => p.td(i).querySelector("input[data-jd-orig]");
const trace = (p, i) => p.td(i).querySelector("input[data-jd-origsent]");
const form = (p) => p.w.document.querySelector("form[data-jd-autosave]");
const pending = (p) => p.w.EMSJournalAutosave.changed(form(p), p.w.EMSJournalAutosave.state(form(p))).length;
const touch = (p, target) => target.dispatchEvent(new p.w.Event("pointerdown", { bubbles: true }));
const deliver = (p, entry) =>
    p.w.document.dispatchEvent(new p.w.CustomEvent("jd:vault-changed", { detail: { delivered: [{ off: "o1", kind: "mark", f: {}, seen: NOW_MS, ...entry }] } }));

// `fetch` də sayılır (journal_leave_beacon.js sendBeacon alınmayanda ona keçir).
function watch(p) {
    const fetched = [];
    p.w.fetch = (url, options) => { fetched.push({ url, body: String(options && options.body) }); return Promise.resolve(); };
    return fetched;
}

// Səhifədən çıxış: heç bir göndəriş (avtomatik yazı, çıxış göndərişi, seyf) bu xananı yenidən aparmır.
function leaveQuietly(p, fetched, sentBefore) {
    p.tick(900);
    p.tick(300000);
    assert.equal(p.calls.length, sentBefore, "no autosave / vault request after the delivery");
    assert.equal(p.fire("beforeunload").defaultPrevented, false, "nothing is at risk — no leave prompt");
    p.fire("pagehide");
    Object.defineProperty(p.w.document, "visibilityState", { value: "hidden", configurable: true });
    p.fire("visibilitychange", p.w.document);
    p.tick(5000);
    assert.deepEqual(p.beacons, [], "no exit beacon");
    assert.deepEqual(fetched, [], "no keepalive fetch");
    assert.equal(p.calls.length, sentBefore);
}

// Köhnə cihaz: `pick` çatmayıb (seyfdədir); yenilənən səhifədə bazanın dəyəri `db`-dir və qeyd xanaya qoyula bilmir.
async function stalePage(pick, db, { make = cell, wrap = grid } = {}) {
    const a = open({ body: wrap(make("E1", "") + make("E2", "")), now: 1766650000 });
    touch(a, a.selects[0]);
    a.choose(0, pick);
    a.tick(900);
    assert.equal(a.calls.length, 1);
    a.calls[0].reject(new TypeError("net"));
    await a.settle();
    assert.equal(a.kept().length, 1, "the pick is in the vault");

    const b = open({ body: wrap(make("E1", db) + make("E2", "")), store: a.dump(), now: 1766650100 });
    const fetched = watch(b);
    return { a, b, fetched };
}

// Seyf qeydi özü göndərir (vərəq onu aparmır: ekranda başqa dəyər durur).
function vaultSends(p) {
    for (let i = 0; i < 300 && !p.calls.length; i += 1) p.tick(1000);
    assert.equal(p.calls.length, 1, "the vault delivers the entry by itself");
    return p.calls[0];
}

test("1. the vault delivers a score to a cell the stale page shows as i/e: the screen takes the score and nothing is re-sent", async () => {
    const { b, fetched } = await stalePage("7", "present|");
    assert.equal(b.selects[0].value, "ie", "the entry could not be placed — the screen shows the database value");
    assert.deepEqual(b.kept(), ["L1__E1=present|7"]);
    assert.equal(pending(b), 0);
    b.td(0).classList.add("jd-cell--conflict");

    const call = vaultSends(b);
    assert.equal(call.url, "/j/o1/");
    assert.deepEqual([call.f.att__L1__E1, call.f.score__L1__E1], ["present", "7"]);
    call.resolve(ok({ server_now_ms: NOW_MS }));
    await b.settle();

    assert.equal(b.selects[0].value, "7", "the delivered score is on the screen");
    assert.deepEqual([field(b, 0, "att__").value, field(b, 0, "score__").value], ["present", "7"]);
    assert.equal(orig(b, 0).value, "present|7", "«the value I saw» is the delivered one");
    assert.equal(orig(b, 0).getAttribute("data-seen"), String(NOW_MS));
    assert.equal(trace(b, 0), null, "no unanswered-send trace");
    assert.equal(orig(b, 0).hasAttribute("data-picked"), false, "no pick moment is left to send");
    assert.equal(b.td(0).classList.contains("jd-cell--conflict"), false);
    assert.equal(pending(b), 0, "nothing is pending");
    assert.equal(b.w.EMSJournalAutosave.savedValue(form(b), b.selects[0]), "7");
    assert.deepEqual(b.kept(), [], "the vault is empty");
    assert.equal(b.summary(), "clean");
    assert.equal(b.selects[1].value, "", "the neighbour is untouched");

    leaveQuietly(b, fetched, 1);
    assert.equal(b.selects[0].value, "7");
    assert.deepEqual(b.kept(), []);
});

test("1b. the same through the event alone: i/e → delivered score, no request, no beacon, no pick", () => {
    const p = open({ body: grid(cell("E1", "present|") + cell("E2", "absent|")) });
    const fetched = watch(p);
    deliver(p, { cell: "L1__E1", v: "present|8" });
    assert.equal(p.selects[0].value, "8");
    assert.deepEqual([field(p, 0, "att__").value, field(p, 0, "score__").value], ["present", "8"]);
    assert.equal(orig(p, 0).value, "present|8");
    assert.equal(trace(p, 0), null);
    assert.equal(orig(p, 0).hasAttribute("data-picked"), false);
    assert.equal(pending(p), 0);
    assert.deepEqual(p.kept(), [], "showing a delivered value writes nothing into the vault");
    assert.deepEqual([p.selects[1].value, orig(p, 1).value], ["qb", "absent|"]);
    leaveQuietly(p, fetched, 0);
});

test("2a. a delivered q/b replaces the stale i/e on the screen", async () => {
    const { b, fetched } = await stalePage("qb", "present|");
    assert.equal(b.selects[0].value, "ie");
    vaultSends(b).resolve(ok({ server_now_ms: NOW_MS }));
    await b.settle();
    assert.equal(b.selects[0].value, "qb");
    assert.deepEqual([field(b, 0, "att__").value, field(b, 0, "score__").value], ["absent", ""]);
    assert.equal(orig(b, 0).value, "absent|");
    assert.equal(trace(b, 0), null);
    assert.equal(orig(b, 0).hasAttribute("data-picked"), false);
    assert.equal(pending(b), 0);
    assert.deepEqual(b.kept(), []);
    leaveQuietly(b, fetched, 1);
});

test("2b. a delivered score replaces a stale q/b, and a delivered i/e replaces a stale score", () => {
    const p = open({ body: grid(cell("E1", "absent|") + cell("E2", "present|9")) });
    const fetched = watch(p);
    deliver(p, { cell: "L1__E1", v: "present|7" });
    deliver(p, { cell: "L1__E2", v: "present|" });
    assert.deepEqual(p.selects.map((s) => s.value), ["7", "ie"]);
    assert.deepEqual([orig(p, 0).value, orig(p, 1).value], ["present|7", "present|"]);
    assert.deepEqual([field(p, 1, "att__").value, field(p, 1, "score__").value], ["present", ""]);
    assert.equal(pending(p), 0);
    leaveQuietly(p, fetched, 0);
});

test("2c. Midterm: the delivered score replaces the stale one on the screen and is not sent again", async () => {
    const { b, fetched } = await stalePage("15", "10", { make: kcell, wrap: kform });
    assert.equal(b.selects[0].value, "10", "the entry could not be placed");
    assert.deepEqual(b.kept(), ["C1__E1=15"]);

    const call = vaultSends(b);
    assert.equal(call.url, "/k/o1/");
    assert.equal(call.f.kscore__C1__E1, "15");
    call.resolve(ok({ server_now_ms: NOW_MS }));
    await b.settle();

    assert.equal(b.selects[0].value, "15");
    assert.equal(orig(b, 0).value, "15");
    assert.equal(trace(b, 0), null);
    assert.equal(orig(b, 0).hasAttribute("data-picked"), false);
    assert.equal(pending(b), 0);
    assert.deepEqual(b.kept(), []);
    leaveQuietly(b, fetched, 1);
});

test("3. a cell the teacher changed on this page keeps the newer choice; the delivered value is remembered and the choice is sent", async () => {
    const { b } = await stalePage("7", "present|");
    const call = vaultSends(b); // 7 yoldadır
    touch(b, b.selects[0]);
    b.choose(0, "8"); // müəllim bu səhifədə daha yeni qeyd yazır
    call.resolve(ok({ server_now_ms: NOW_MS }));
    await b.settle();

    assert.equal(b.selects[0].value, "8", "the newer on-screen choice is not overwritten");
    assert.deepEqual([field(b, 0, "att__").value, field(b, 0, "score__").value], ["present", "8"]);
    assert.equal(orig(b, 0).value, "present|", "«the value I saw» is not moved under the teacher's hand");
    assert.equal(trace(b, 0).value, "present|7", "the delivered value is known as the teacher's own write");
    assert.equal(pending(b), 1);

    b.tick(900);
    const sent = b.calls.at(-1);
    assert.notEqual(sent, call);
    assert.deepEqual([sent.f.att__L1__E1, sent.f.score__L1__E1], ["present", "8"]);
    assert.equal(sent.f.origsent__L1__E1, "present|7");
    assert.match(sent.f.picked__L1__E1, /^\d{13}$/);
    sent.resolve(ok({ server_now_ms: NOW_MS + 1000 }));
    await b.settle();
    assert.equal(b.selects[0].value, "8");
    assert.equal(orig(b, 0).value, "present|8");
    assert.deepEqual(b.kept(), []);
});

test("3b. the same through the event alone, for a mark and for Midterm", () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    p.choose(0, "9");
    deliver(p, { cell: "L1__E1", v: "absent|" });
    assert.equal(p.selects[0].value, "9");
    assert.equal(orig(p, 0).value, "present|");
    assert.equal(trace(p, 0).value, "absent|");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    assert.deepEqual([p.calls[0].f.score__L1__E1, p.calls[0].f.orig__L1__E1, p.calls[0].f.origsent__L1__E1], ["9", "present|", "absent|"]);

    const k = open({ body: kform(kcell("E1", "10")) });
    k.choose(0, "20");
    deliver(k, { kind: "midterm", cell: "C1__E1", v: "15" });
    assert.equal(k.selects[0].value, "20");
    assert.equal(orig(k, 0).value, "10");
    assert.equal(trace(k, 0).value, "15");
    k.tick(900);
    assert.deepEqual([k.calls[0].f.kscore__C1__E1, k.calls[0].f.korigsent__C1__E1], ["20", "15"]);
});

test("4. the delivered value is the one on the screen: «the value I saw» is refreshed and the sent-trace is cleared", async () => {
    const p = open({ body: grid(cell("E1", "present|")) });
    const fetched = watch(p);
    p.choose(0, "7");
    p.tick(900);
    p.calls[0].reject(new TypeError("net")); // cavab itib — cavabsız göndərişin izi qalır
    await p.settle();
    assert.equal(trace(p, 0).value, "present|7");
    assert.equal(pending(p), 1);
    const sent = p.calls.length;

    deliver(p, { cell: "L1__E1", v: "present|7" });
    assert.equal(p.selects[0].value, "7");
    assert.equal(orig(p, 0).value, "present|7");
    assert.equal(orig(p, 0).getAttribute("data-seen"), String(NOW_MS));
    assert.equal(trace(p, 0), null);
    assert.equal(orig(p, 0).hasAttribute("data-picked"), false);
    assert.equal(pending(p), 0);
    assert.equal(p.w.EMSJournalAutosave.savedValue(form(p), p.selects[0]), "7");

    // Sonrakı düzəliş müəllimin öz yazısı ilə toqquşma sayılmır: «gördüyüm dəyər» = 7.
    p.choose(0, "8");
    for (let i = 0; i < 300 && p.calls.length === sent; i += 1) p.tick(1000);
    assert.equal(p.calls.at(-1).f.orig__L1__E1, "present|7");
    assert.equal(fetched.length, 0);
});

test("5. a delivered value the select cannot show leaves an untouched cell exactly as it is: no trace, nothing pending, nothing sent", () => {
    const p = open({ body: grid(cell("E1", "present|") + cell("E2", "")) });
    const fetched = watch(p);
    deliver(p, { cell: "L1__E1", v: "present|5" }); // «5» seçimlərdə yoxdur
    assert.equal(p.selects[0].value, "ie");
    assert.deepEqual([field(p, 0, "att__").value, field(p, 0, "score__").value], ["present", ""]);
    assert.equal(orig(p, 0).value, "present|");
    assert.equal(trace(p, 0), null, "no unanswered-send trace: the stale screen value must not go out as a new choice");
    assert.equal(orig(p, 0).hasAttribute("data-picked"), false);
    assert.equal(pending(p), 0);
    assert.deepEqual(p.kept(), []);
    assert.equal(p.summary(), "clean");
    leaveQuietly(p, fetched, 0);

    const k = open({ body: kform(kcell("E1", "10")) });
    const kfetched = watch(k);
    deliver(k, { kind: "midterm", cell: "C1__E1", v: "12" });
    assert.equal(k.selects[0].value, "10");
    assert.equal(orig(k, 0).value, "10");
    assert.equal(trace(k, 0), null);
    assert.equal(pending(k), 0);
    leaveQuietly(k, kfetched, 0);

    // Müəllimin bu səhifədə dəyişdiyi xana: çatdırılan dəyər (seçimdə olmasa da) öz yazısı kimi yadda qalır.
    const t = open({ body: grid(cell("E1", "present|")) });
    t.choose(0, "8");
    deliver(t, { cell: "L1__E1", v: "present|5" });
    assert.equal(t.selects[0].value, "8");
    assert.equal(trace(t, 0).value, "present|5");
    t.tick(900);
    assert.deepEqual([t.calls[0].f.score__L1__E1, t.calls[0].f.origsent__L1__E1], ["8", "present|5"]);
});

test("6. a delivered clearing, another journal's cell and a closed cell change nothing", () => {
    const p = open({ body: grid(cell("E1", "present|") + cell("E2", "present|")) });
    p.selects[1].disabled = true;
    deliver(p, { cell: "L1__E1", v: "-" });
    deliver(p, { cell: "L1__E1", v: "present|7", off: "o2" });
    deliver(p, { cell: "L1__E1", v: "15", kind: "midterm" });
    deliver(p, { cell: "L1__E2", v: "present|7" });
    deliver(p, { cell: "L9__E9", v: "present|7" });
    assert.deepEqual(p.selects.map((s) => s.value), ["ie", "ie"]);
    assert.deepEqual([orig(p, 0).value, orig(p, 1).value], ["present|", "present|"]);
    assert.deepEqual([trace(p, 0), trace(p, 1)], [null, null]);
    assert.equal(pending(p), 0);
    p.tick(5000);
    assert.equal(p.calls.length, 0);
});

// Müstəqil yoxlamanın tapdığı: `shown()` ekranı düzəldəndə verdiyi `change` hadisəsi seyfdəki qeydi silirdi — arada
// eyni brauzerin başqa vərəqinin yazdığı DAHA YENİ (hələ çatmamış) qeyd itirdi.
test("7. showing a delivered value does not delete a newer undelivered vault entry of the same cell", async () => {
    const { b, fetched } = await stalePage("7", "present|");
    const call = vaultSends(b); // 7 yoldadır
    // Eyni brauzerin başqa vərəqi ortaq seyfə daha yeni qeyd yazır.
    b.w.EMSJournalUnsent.keep("o1", "mark", "L1__E1", "present|9", { orig__L1__E1: "present|", att__L1__E1: "present", score__L1__E1: "9" });
    assert.deepEqual(b.kept(), ["L1__E1=present|9"]);
    call.resolve(ok({ server_now_ms: NOW_MS }));
    await b.settle();

    assert.equal(b.selects[0].value, "7", "the delivered value is shown");
    assert.equal(orig(b, 0).value, "present|7");
    assert.deepEqual(b.kept(), ["L1__E1=present|9"], "the newer entry is still in the vault");
    assert.equal(pending(b), 0, "this page itself has nothing to send");
    assert.deepEqual(b.beacons, []);

    // Yeni qeyd də seyfdən gedir və ekrana gəlir.
    for (let i = 0; i < 600 && b.calls.length < 2; i += 1) b.tick(1000);
    assert.equal(b.calls.length, 2, "the vault delivers the newer entry too");
    assert.deepEqual([b.calls[1].f.att__L1__E1, b.calls[1].f.score__L1__E1], ["present", "9"]);
    b.calls[1].resolve(ok({ server_now_ms: NOW_MS + 60000 }));
    await b.settle();
    assert.equal(b.selects[0].value, "9");
    assert.equal(orig(b, 0).value, "present|9");
    assert.equal(trace(b, 0), null);
    assert.deepEqual(b.kept(), []);
    assert.equal(pending(b), 0);
    leaveQuietly(b, fetched, 2);
});

// Seyfdəki KÖHNƏ nüsxə (jurnalda artıq daha yeni qeyd var): server onu yazmır və `outdated_cells`-də qaytarır
// (journal_unsent.js `settle`). Belə xana «çatdırılmış» sayılmır — əks halda köhnə i/e ekrandakı 7-nin yerinə gələrdi.
test("8. a stale vault copy the server reports as outdated is not shown: the journal's newer value stays on the screen", async () => {
    const { b, fetched } = await stalePage("ie", "present|7");
    assert.equal(b.selects[0].value, "7", "the page shows the journal's value");
    assert.deepEqual(b.kept(), ["L1__E1=present|"], "the vault holds the older i/e copy");

    const call = vaultSends(b);
    assert.deepEqual([call.f.att__L1__E1, call.f.score__L1__E1], ["present", ""]);
    call.resolve(ok({ written: 0, server_now_ms: NOW_MS, outdated_cells: ["L1__E1"], unkept_cells: [], uncleared_cells: [] }));
    await b.settle();

    assert.equal(b.selects[0].value, "7", "the screen keeps the newer value");
    assert.deepEqual([field(b, 0, "att__").value, field(b, 0, "score__").value], ["present", "7"]);
    assert.equal(orig(b, 0).value, "present|7");
    assert.equal(trace(b, 0), null);
    assert.equal(orig(b, 0).hasAttribute("data-picked"), false);
    assert.deepEqual(b.kept(), [], "the stale copy is dropped from the vault");
    assert.equal(pending(b), 0);
    assert.equal(b.summary(), "clean");
    leaveQuietly(b, fetched, 1);
    assert.equal(b.selects[0].value, "7");
});
