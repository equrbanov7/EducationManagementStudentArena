/* QA 2026-12-26 — jurnalın brauzer tərəfi: qaralama, iki vərəq, səhv saat, ortaq kompüter (F1–F10). */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");
const H = require("./journal_harness.js");
const read = (rel) => fs.readFileSync(path.join(H.ROOT, rel), "utf8");
const DAY = 86400000;
const opened = [];
test.afterEach(() => opened.splice(0).forEach((w) => w.close()));

// ── Sərbəst iş lövhəsi (_jd_selfwork.html, bal rejimi) ──
const swCell = (e, v = "") =>
    `<td class="jd-sw2-cell"><input type="hidden" name="sworig__T1__${e}" value="${v}" data-jd-orig>` +
    `<div class="jd2-semselect"><select data-jd-swp name="swp__T1__${e}">` +
    ["", "1", "2", "3", "4", "5"].map((o) => `<option value="${o}"${o === v ? " selected" : ""}>${o || "—"}</option>`).join("") + "</select></div></td>";
const swLocked = (v) => `<td class="jd-sw2-cell"><span data-jd-swp-ro="${v}">${v}</span></td>`;
const board = (...cells) =>
    '<form method="post" action="/sw/" data-jd-draft="selfwork"><input type="hidden" name="csrfmiddlewaretoken" value="t"><table><tbody>' +
    cells.map((c) => `<tr data-jd-sw-row>${c}</tr>`).join("") + '</tbody></table><button type="submit">save</button></form>';
const val = (p, e) => p.w.document.querySelector(`[name="swp__T1__${e}"]`).value;
const pick = (p, e, v) => { const s = p.w.document.querySelector(`[name="swp__T1__${e}"]`); s.value = v; s.dispatchEvent(new p.w.Event("change", { bubbles: true })); };

test("F1 sərbəst iş: iki vərəq, kompüter sönür — birinci vərəqdə yazılan bal itməsin", () => {
    const a = H.open({ body: board(swCell("E1"), swCell("E2")) });
    const b = H.open({ body: board(swCell("E1"), swCell("E2")) }); // hər ikisi əvvəldən açıqdır
    pick(a, "E1", "5");
    b.tick(60000);
    pick(b, "E2", "3");
    const again = H.open({ body: board(swCell("E1"), swCell("E2")), store: { ...a.dump(), ...b.dump() } });
    assert.equal(val(again, "E2"), "3", "nəzarət: ikinci vərəqin balı qayıdır");
    assert.ok(val(again, "E1") === "5" || JSON.stringify(again.dump()).includes('"swp__T1__E1":"5"'), "E1 = 5 nə ekrandadır, nə brauzerdə");
});

test("F2 sərbəst iş: geri götürülüb yadda saxlanılan bal hər açılışda qayıtmasın", () => {
    // Dünən: E1-ə 5 yazılıb SAXLANILIB; sonra E2-yə 4 seçilib, göndərilməyib.
    const one = H.open({ body: board(swCell("E1", "5"), swCell("E2")) });
    pick(one, "E2", "4");
    // Bu gün E1-in 2 saatı bitib — oxu-only.
    const two = H.open({ body: board(swLocked("5"), swCell("E2")), store: one.dump() });
    assert.equal(val(two, "E2"), "4", "nəzarət: qaralama qayıdır");
    pick(two, "E2", ""); // müəllim fikrindən daşınır və saxlayır
    two.w.document.querySelector("form").dispatchEvent(new two.w.Event("submit", { bubbles: true, cancelable: true }));
    const three = H.open({ body: board(swLocked("5"), swCell("E2")), store: two.dump() });
    assert.equal(val(three, "E2"), "", "nəzarət: ilk açılışda boşdur");
    const four = H.open({ body: board(swLocked("5"), swCell("E2")), store: three.dump() });
    assert.equal(val(four, "E2"), "", "geri götürülmüş 4 növbəti açılışda yenidən ekrandadır");
});

test("F3 sərbəst iş: bərpa olunan, YAZILMAMIŞ bal müəllimə bildirilir", () => {
    const one = H.open({ body: board(swCell("E1")) });
    pick(one, "E1", "5");
    const two = H.open({ body: board(swCell("E1")), store: one.dump(), extra: I18N });
    assert.equal(val(two, "E1"), "5", "nəzarət: bal ekrana qayıdıb");
    const guard = two.w.EMSJournalFormGuard;
    // jsdom-da layout yoxdur: getClientRects həmişə boşdur — qapının öz qərarını yoxlamaq üçün görünən edilir.
    two.w.document.querySelector("form").getClientRects = () => [1];
    const leaving = two.fire("beforeunload");
    assert.ok(guard.dirty() && leaving.defaultPrevented, "çıxışda soruşulur");
    assert.equal(two.w.document.querySelector("[data-jd-restored-bar]").textContent, "UNWRITTEN");
    const clean = H.open({ body: board(swCell("E1", "5")), store: one.dump(), extra: I18N });
    assert.equal(clean.w.document.querySelector("[data-jd-restored-bar]"), null, "bal artıq jurnaldadır");
});

test("F2 kilidlənmiş xananın yazılmamış balı qaralamada qalır, açıq xananınkı isə qalmır", () => {
    const one = H.open({ body: board(swCell("E1"), swCell("E2")) });
    pick(one, "E1", "5"); pick(one, "E2", "4");
    const two = H.open({ body: board(swLocked(""), swCell("E2")), store: one.dump() });
    const [old] = Object.keys(one.dump());
    const left = JSON.parse(two.dump()[old]);
    assert.equal(left.swp__T1__E1, "5");
    assert.equal(left.swp__T1__E2, undefined);
    const three = H.open({ body: board(swCell("E1"), swCell("E2")), store: { [old]: two.dump()[old] } });
    assert.equal(val(three, "E1"), "5", "xana açılanda qayıdır");
});

// ── form_draft.js ──
const I18N = '<div hidden data-ems-draft-i18n data-user="U" data-msg-restored="restored" data-msg-skipped="skipped {n}" data-msg-lost="LOST" data-msg-lost-close="close" data-msg-changed="changed {text}" data-msg-unwritten="UNWRITTEN" data-msg-discard="discard" data-saved=""></div>';
function page(body, { store = {}, shift = 0, scripts = [], user = "u1", before, url = "http://localhost/j/1/" } = {}) {
    const dom = new JSDOM(`<!doctype html><html><body>${I18N.replace('"U"', `"${user}"`)}${body}</body></html>`, { runScripts: "outside-only", url, virtualConsole: new VirtualConsole() });
    const w = dom.window;
    Object.entries(store).forEach(([k, v]) => w.localStorage.setItem(k, v));
    if (shift) { const real = w.Date.now.bind(w.Date); w.Date.now = () => real() + shift; }
    if (before) before(w);
    w.eval(read("static/js/ems_ajax_init.js"));
    scripts.forEach((s) => w.eval(read(s)));
    w.eval(read("static/js/core/form_draft_fields.js"));
    w.eval(read("static/js/core/form_draft.js"));
    opened.push(w);
    return w;
}
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const dump = (w) => Object.fromEntries([...Array(w.localStorage.length)].map((_, i) => [w.localStorage.key(i), w.localStorage.getItem(w.localStorage.key(i))]));
const set = (w, name, v) => { const f = w.document.querySelector(`[name="${name}"]`); f.value = v; ["input", "change"].forEach((t) => f.dispatchEvent(new w.Event(t, { bubbles: true }))); };
const get = (w, name) => w.document.querySelector(`[name="${name}"]`).value;
const JJ = "apps/registrar/static/registrar/js/joint_journal.js";
const joint = (...cells) =>
    '<div data-joint-journal><form method="post" data-joint-marks-form data-ems-draft="joint-marks" data-ems-draft-cells data-joint-now="0"><table><tr>' +
    cells.map(([e, att, score]) =>
        `<td><div data-joint-cell data-ems-draft-label="${e}"><input type="hidden" name="orig__L1__${e}" value="${att ? att + "|" + score : ""}">` +
        `<select data-joint-attendance name="att__L1__${e}">${att ? "" : '<option value="" selected>—</option>'}<option value="present"${att === "present" ? " selected" : ""}>i/e</option><option value="absent"${att === "absent" ? " selected" : ""}>q/b</option></select>` +
        `<input data-joint-score type="number" name="score__L1__${e}" value="${score}"></div></td>`).join("") +
    "</tr></table><button>save</button></form></div>";

test("F4 birgə jurnal: kompüterin saatı geridə olub, sonra düzəlib — qaralama itməsin", async () => {
    const one = page(joint(["E1", "", ""]), { scripts: [JJ], shift: -30 * DAY });
    await wait();
    set(one, "score__L1__E1", "8");
    await wait(700);
    const two = page(joint(["E1", "", ""]), { scripts: [JJ], store: dump(one) });
    await wait();
    assert.equal(get(two, "score__L1__E1"), "8", "saat düzələn kimi qaralama «7 gündən köhnə» sayılıb silinib");
});

test("F4 server saatı məlumdursa 7 gün onunla sayılır; saatı bilinməyən qaralama silinmir", async () => {
    const key = "ems-draft:u1:/j/1/:joint-marks";
    const draft = (seen) => ({ [key]: JSON.stringify({ values: { "score__L1__E1#0": "8" }, base: { "score__L1__E1#0": "" }, at: 1, seen }) });
    const clock = (now) => (w) => { w.EMSJournalUnsent = { known: () => true, now: () => now }; };
    const open = async (seen, before) => { const w = page(joint(["E1", "", ""]), { scripts: [JJ], store: draft(seen), before }); await wait(); return w; };
    const now = Date.now();
    assert.equal(get(await open(now - 8 * DAY, clock(now)), "score__L1__E1"), "");
    assert.equal(get(await open(now - 8 * DAY), "score__L1__E1"), "8");
    const first = await open(undefined, clock(now));
    assert.equal(get(first, "score__L1__E1"), "8");
    assert.equal(JSON.parse(first.localStorage.getItem(key)).seen, now, "müddət ilk görünəndən sayılır");
});

test("F5 birgə jurnal: q/b → i/e + 8 bərpa olunur, «bağlıdır, jurnala düşməyib» deyilməsin", async () => {
    const one = page(joint(["E1", "absent", ""]), { scripts: [JJ] });
    await wait();
    set(one, "att__L1__E1", "present");
    set(one, "score__L1__E1", "8");
    await wait(700);
    const two = page(joint(["E1", "absent", ""]), { scripts: [JJ], store: dump(one) });
    await wait();
    assert.equal(get(two, "score__L1__E1"), "8", "nəzarət: bərpa olunub");
    assert.equal(two.document.querySelector("[data-ems-draft-lost]"), null, "açıq və bərpa olunmuş xana «bağlıdır» siyahısındadır");
});

test("F6 birgə jurnal: iki vərəq, kompüter sönür — birinci vərəqin xanası qalsın", async () => {
    const a = page(joint(["E1", "", ""], ["E2", "", ""]), { scripts: [JJ] });
    const b = page(joint(["E1", "", ""], ["E2", "", ""]), { scripts: [JJ] });
    await wait();
    set(a, "score__L1__E1", "8");
    await wait(700);
    Object.entries(dump(a)).forEach(([k, v]) => b.localStorage.setItem(k, v)); // ortaq localStorage
    set(b, "score__L1__E2", "9");
    await wait(700);
    const again = page(joint(["E1", "", ""], ["E2", "", ""]), { scripts: [JJ], store: dump(b) });
    await wait();
    assert.equal(get(again, "score__L1__E2"), "9", "nəzarət");
    assert.equal(get(again, "score__L1__E1"), "8", "E1 = 8 qaralamadan silinib");
});

test("F6 iki vərəq: birinin təsdiqi / geri götürməsi o birinin xanasına toxunmur, silinən xana geri qayıtmır", async () => {
    const cells = [["E1", "", ""], ["E2", "", ""]];
    const a = page(joint(...cells), { scripts: [JJ] });
    const b = page(joint(...cells), { scripts: [JJ] });
    const share = (from, to) => { to.localStorage.clear(); Object.entries(dump(from)).forEach(([k, v]) => to.localStorage.setItem(k, v)); };
    const names = (w) => Object.keys(JSON.parse(Object.values(dump(w))[0] || '{"values":{}}').values).filter((n) => n.startsWith("score")).sort();
    await wait();
    set(a, "score__L1__E1", "8"); await wait(700); share(a, b);
    set(b, "score__L1__E2", "9"); await wait(700);
    assert.deepEqual(names(b), ["score__L1__E1#0", "score__L1__E2#0"]);
    b.document.querySelector("form").dispatchEvent(new b.Event("submit", { bubbles: true, cancelable: true }));
    const id = get(b, "ems_draft_id");
    const next = page(joint(["E1", "", ""], ["E2", "present", "9"]), { scripts: [JJ], store: dump(b), before: (w) => w.document.querySelector("[data-ems-draft-i18n]").setAttribute("data-saved", id) });
    await wait();
    assert.equal(get(next, "score__L1__E1"), "8", "B yazıldı — A-nın xanası qalır");
    assert.deepEqual(names(next), ["score__L1__E1#0"]);
    share(b, a);
    set(a, "att__L1__E1", ""); set(a, "score__L1__E1", ""); set(a, "att__L1__E1", ""); await wait(700);
    assert.deepEqual(names(a), ["score__L1__E2#0"], "A öz xanasını geri götürüb");
    share(a, b);
    set(b, "score__L1__E2", "7"); await wait(700);
    assert.deepEqual(names(b), ["score__L1__E2#0"], "geri götürülmüş xana B-dən qayıtmır");
});

// ── Kurs işi ──
const CW = "apps/registrar/static/registrar/js/journal_coursework.js";
const cw = (topic = "", score = "", seen = "") =>
    '<form method="post" data-jd-cw-form data-ems-draft="coursework" data-ems-draft-cells data-ems-draft-version="cw_enrollment cwseen__"><input type="hidden" name="cw_filled" value="" data-jd-cw-filled>' +
    `<input type="hidden" name="cwseen__E1" value="${seen}"><select name="cw_enrollment" data-jd-cw-student><option value="">Seçin…</option>` +
    `<option value="E1"${topic ? ` data-cw-topic="${topic}" data-cw-score="${score}" data-cw-date=""` : ""}>Əliyev</option></select>` +
    '<input type="text" name="cw_topic" data-jd-cw-topic><input type="number" name="cw_score" data-jd-cw-score><input name="cw_date" data-jd-cw-date>' +
    '<button type="submit">ok</button><button type="reset" data-jd-cw-reset>İmtina et</button></form>';

test("F7 kurs işi: köhnə qaralama sonra başqa yerdə yazılmış balın yerinə keçməsin", async () => {
    const one = page(cw(), { scripts: [CW] });
    await wait();
    set(one, "cw_enrollment", "E1"); set(one, "cw_topic", "Mövzu"); set(one, "cw_score", "70");
    await wait(700);
    // Evdə eyni tələbəyə 90 yazıb; bu kompüterdə səhifəni yenidən açır.
    const two = page(cw("Mövzu", "90", "v2"), { scripts: [CW], store: dump(one) });
    await wait();
    const bar = two.document.querySelector("[data-ems-draft-bar]");
    assert.equal(get(two, "cw_score"), "");
    assert.match(bar.textContent, /changed .*Mövzu · 70/, "yazdığı itmir — zolaqda görünür");
    bar.querySelector("button").click();
    assert.deepEqual(dump(two), {});
    const same = page(cw(), { scripts: [CW], store: dump(one) });
    await wait();
    assert.equal(get(same, "cw_score"), "70", "qeyd dəyişməyibsə bərpa olunur");
});

test("F8 kurs işi: «İmtina et» — yenilənəndə imtina edilmiş yazı qayıtmasın", async () => {
    const one = page(cw(), { scripts: [CW] });
    await wait();
    set(one, "cw_enrollment", "E1"); set(one, "cw_topic", "Səhv mövzu"); set(one, "cw_score", "70");
    await wait(700);
    one.document.querySelector("[data-jd-cw-reset]").click();
    await wait(700);
    assert.equal(get(one, "cw_topic"), "", "nəzarət: forma boşalıb");
    const two = page(cw(), { scripts: [CW], store: dump(one) });
    await wait();
    assert.equal(get(two, "cw_topic"), "", "imtina edilmiş yazı qayıdıb");
});

test("F8 skriptin `form.reset()` çağırışı qaralamanı silmir", async () => {
    const w = page(cw(), { scripts: [CW] });
    await wait();
    set(w, "cw_topic", "Mövzu"); await wait(700);
    const before = dump(w);
    w.document.querySelector("form").reset(); await wait();
    assert.deepEqual(dump(w), before);
});

// ── Ortaq kompüter ──
const resp = (body) => ({ status: 200, ok: true, redirected: false, json: async () => body });
const SESSION_ROOT = '<div data-ems-session hidden data-user="A" data-msg-changed="CHANGED" data-title-changed="OTHER" data-ping-url="/p/" data-heartbeat="600" data-presence="0">' +
    '<h2 class="ems-session__title">ended</h2><span data-ems-session-text></span><a data-ems-session-login></a></div>';

test("F9 ortaq kompüter: başqa müəllim daxil olub — token yazılmır, forma getmir, yazılan A-nın qaralamasında qalır", async () => {
    let user = "B";
    const body = SESSION_ROOT + joint(["E1", "", ""]).replace("<table>", '<input type="hidden" name="csrfmiddlewaretoken" value="TOKEN-OF-A"><table>');
    const w = page(body, { user: "A", scripts: [JJ, "static/js/core/session_keepalive.js"], before: (x) => { x.fetch = async () => resp({ ok: true, authenticated: true, user_id: user, csrf_token: "TOKEN-OF-" + user }); } });
    await wait();
    set(w, "score__L1__E1", "8"); // A yazır, göndərmir; B başqa vərəqdə daxil olur
    assert.equal(await w.EMSSession.refreshToken(), null);
    assert.equal(get(w, "csrfmiddlewaretoken"), "TOKEN-OF-A");
    let went = 0;
    w.addEventListener("submit", (e) => { went += e.defaultPrevented ? 0 : 1; e.preventDefault(); });
    const form = w.document.querySelector("form");
    form.requestSubmit = () => form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
    form.requestSubmit();
    await wait();
    assert.equal(went, 0);
    const box = w.document.querySelector("[data-ems-session]");
    assert.equal(box.hidden, false);
    assert.match(box.textContent, /OTHER.*CHANGED/);
    assert.deepEqual(Object.keys(dump(w)), ["ems-draft:A:/j/1/:joint-marks"]);
    user = "A"; // A yenidən daxil olub — səhifə özü açılır
    form.requestSubmit();
    await wait();
    assert.equal(went, 1);
    assert.equal(get(w, "csrfmiddlewaretoken"), "TOKEN-OF-A");
});

test("F9 AJAX yazısı da başqa hesabın adı ilə getmir", async () => {
    const sent = [];
    const w = page(SESSION_ROOT, { user: "A", scripts: ["static/js/core/csrf.js", "static/js/core/http.js", "static/js/core/session_keepalive.js"],
        before: (x) => { x.fetch = async (url, o) => { if (o.method === "POST") sent.push(url); return { ...resp({ authenticated: true, user_id: "B", csrf_token: "T" }), text: async () => '{"csrf_failed":true}', ok: o.method !== "POST", status: o.method === "POST" ? 403 : 200 }; }; } });
    const code = () => w.EMSCore.fetchJSON("/x/", { method: "POST" }).then(() => "sent", (e) => e.payload.code);
    assert.equal(await code(), "user_changed"); // 403 (köhnə token) → təkrar B-nin tokeni ilə getmir
    assert.equal(await code(), "user_changed");
    assert.deepEqual(sent, ["/x/"]);
});

test("F10 «İmtina et» sorğusu kimin səhifəsindən getdiyini deyir (page_user)", () => {
    const p = H.open({ body: H.grid(H.cell("E1")) });
    p.w.document.querySelector("[data-jd-vault]").setAttribute("data-withdraw-url", "/w/");
    p.w.EMSJournalUnsent.withdraw("o1", "mark", ["L1__E1"], 0, p.w.Date.now());
    const call = p.calls.find((c) => c.url === "/w/");
    assert.ok(call, "nəzarət: sorğu gedib");
    assert.equal(call.f.page_user, "u1");
});

// ── Təmiz çıxması gözlənilən yoxlamalar ──
test("C1 localStorage-ə müraciətin özü xəta verir (kukilər bağlı): qeyd yenə göndərilir, «clean» deyilmir", async () => {
    const orig = H.open;
    const p = orig({ body: H.grid(H.cell("E1")), scripts: [] });
    Object.defineProperty(p.w, "localStorage", { get() { throw new Error("SecurityError"); }, configurable: true });
    H.ALL.concat("journal_sheet_moved.js", "journal_tab_lock.js", "journal_offline_lock.js").forEach((n) => p.w.eval(H.JS(n)));
    p.choose(0, "7"); p.tick(10);
    assert.notEqual(p.summary(), "clean");
    p.tick(900);
    assert.equal(p.calls.length, 1);
    assert.equal(p.calls[0].f.score__L1__E1, "7");
    assert.ok(p.fire("beforeunload").defaultPrevented, "çıxışda soruşur");
});

test("C2 uçuşda 7 → 8 → 7 → — → 9: son dəyər yazılır, aralıqda «clean» deyilmir", async () => {
    const p = H.open({ body: H.grid(H.cell("E1")) });
    p.choose(0, "7"); p.tick(900);
    p.choose(0, "8"); p.choose(0, "7"); p.choose(0, ""); p.choose(0, "9");
    p.calls[0].resolve(H.ok()); await p.settle();
    assert.notEqual(p.summary(), "clean");
    p.tick(900);
    assert.equal(p.calls[1].f.score__L1__E1, "9");
    assert.equal(p.calls[1].f.orig__L1__E1, "present|7");
    p.calls[1].resolve(H.ok()); await p.settle(); p.tick(10);
    assert.equal(p.summary(), "clean");
    assert.deepEqual(p.kept(), []);
});

for (const [name, code] of [["500", 500], ["502", 502], ["429", 429], ["403 HTML", 403], ["200 HTML", 200]])
    test(`C3 server ${name}: qeyd seyfdə, «clean» yox; qayıdanda yazılır`, async () => {
        const p = H.open({ body: H.grid(H.cell("E1")) });
        p.choose(0, "7"); p.tick(900);
        if (code === 200) p.calls[0].resolve("<html>ok</html>"); else p.calls[0].reject(H.fail(code, "<html>err</html>"));
        await p.settle(); p.tick(10);
        assert.match(p.summary(), /unsaved/);
        assert.deepEqual(p.kept(), ["L1__E1=present|7"]);
        const n = p.calls.length;
        p.tick(301000);
        assert.ok(p.calls.length > n);
        p.calls[p.calls.length - 1].resolve(H.ok()); await p.settle(); p.tick(10);
        assert.equal(p.summary(), "clean");
    });

test("C4 kompüter qəfil sönür (pagehide yoxdur): qeyd növbəti açılışda qayıdır və göndərilir; başqa istifadəçidə yox", () => {
    const one = H.open({ body: H.grid(H.cell("E1")) });
    one.choose(0, "7");
    const other = H.open({ body: H.grid(H.cell("E1")), store: one.dump(), user: "u2" });
    other.tick(120000);
    assert.equal(other.selects[0].value, ""); assert.equal(other.calls.length, 0);
    const two = H.open({ body: H.grid(H.cell("E1")), store: other.dump() });
    assert.equal(two.selects[0].value, "7"); two.tick(900);
    assert.equal(two.calls[0].f.score__L1__E1, "7");
});
