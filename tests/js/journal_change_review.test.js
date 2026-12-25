"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { ALL, cell, grid, ok, open } = require("./journal_harness.js");

function setup(body, answer) {
    const p = open({ body, scripts: [...ALL, "journal_change_review.js"] });
    p.questions = [];
    p.w.EMSConfirm = { open(options) { p.questions.push(options.body); return Promise.resolve(answer); } };
    p.pick = (select, value) => {
        const wrap = select.parentElement;
        wrap.classList.add("bootstrap-single-select");
        const button = p.w.document.createElement("button");
        button.type = "button";
        button.className = "bootstrap-single-select__option";
        button.dataset.value = value;
        button.onclick = () => {
            select.value = value;
            select.dispatchEvent(new p.w.Event("change", { bubbles: true }));
        };
        wrap.appendChild(button);
        button.click();
    };
    return p;
}

for (const target of ["qb", "ie", "8", ""]) {
    test("cancel 7 → " + target + " leaves screen, payload and vault intact", async () => {
        const p = setup(grid(cell("E1", "present|7")), false);
        p.pick(p.selects[0], target);
        await p.settle();
        p.tick(900);
        assert.equal(p.questions.length, 1);
        assert.equal(p.selects[0].value, "7");
        assert.equal(p.td(0).querySelector("[data-jd-sem-score]").value, "7");
        assert.deepEqual(p.kept(), []);
        assert.equal(p.calls.length, 0);
    });
}
test("explicit correction is autosaved once, including the original score", async () => {
    const p = setup(grid(cell("E1", "present|7")), true);
    p.pick(p.selects[0], "qb");
    await p.settle();
    p.tick(900);
    assert.equal(p.questions.length, 1);
    assert.equal(p.calls.length, 1);
    assert.equal(p.calls[0].f.orig__L1__E1, "present|7");
    assert.equal(p.calls[0].f.att__L1__E1, "absent");
});
test("locking while confirming leaves the original score", async () => {
    const p = setup(grid(cell("E1", "present|7")), true);
    p.pick(p.selects[0], "ie");
    p.selects[0].disabled = true;
    await p.settle();
    assert.equal(p.selects[0].value, "7");
});
test("first attendance and adding a mark to attendance need no dialog", () => {
    const p = setup(grid(cell("E1")), false);
    p.pick(p.selects[0], "ie");
    p.pick(p.selects[0], "7");
    assert.deepEqual(p.questions, []);
    assert.deepEqual(p.kept(), ["L1__E1=present|7"]);
});
test("bulk attendance counts only empty cells and honours cancellation", async () => {
    const body = grid(cell("E1") + cell("E2", "present|7") + cell("E3", "absent|")).replace("<table>",
        '<table><thead><tr><th data-jd-hint-col="25.12"><button type="button" data-lesson="L1" data-jd-bulk="absent">q/b</button></th></tr></thead>');
    for (const ok of [true, false]) {
        const p = setup(body, ok);
        p.w.document.querySelector("[data-jd-bulk]").click();
        await p.settle();
        assert.match(p.questions[0], /25.12.*1.*q\/b/s);
        assert.deepEqual(Array.from(p.selects, s => s.value), [ok ? "qb" : "", "7", "qb"]);
    }
});
test("a midterm zero is an existing mark", async () => {
    const p = setup('<table><tr><td><div><select data-jd-kscore><option></option><option selected>0</option></select></div></td></tr></table>', false);
    const select = p.w.document.querySelector("select");
    p.pick(select, "");
    await p.settle();
    assert.match(p.questions[0], /0 → —/);
    assert.equal(select.value, "0");
});
test("empty cell navigation ignores zero, disabled and filled cells without making a mark", () => {
    const p = setup(grid(cell("E1") + cell("E2", "present|7") + cell("E3")).replace("</form>",
        '<button type="button" data-jd-empty-next><b></b></button></form>'), false);
    const button = p.w.document.querySelector("[data-jd-empty-next]");
    assert.equal(button.textContent, "2");
    const visited = [];
    p.selects.forEach(el => { el.scrollIntoView = () => visited.push(el); });
    button.click();
    assert.equal(visited[0], p.selects[0]);
    assert.deepEqual(p.kept(), []);
    p.selects[2].disabled = true;
    p.choose(0, "ie");
    p.tick(20);
    assert.equal(button.hidden, true);
});
test("joint journal clearing zero requires review before submit", async () => {
    const p = setup('<form data-joint-marks-form><div data-joint-cell><input name="orig__a" value="present|0">' +
        '<input type="number" data-joint-score aria-label="Student" value=""></div></form>', false);
    const form = p.w.document.querySelector("form[data-joint-marks-form]");
    const ev = new p.w.Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(ev);
    await p.settle();
    assert.equal(ev.defaultPrevented, true);
    assert.match(p.questions[0], /Student · 0 → i\/e/);
});
test("a pending clear is not a blank cell for a bulk action", async () => {
    const body = grid(cell("E1","present|7") + cell("E2")).replace("<table>",
        '<table><thead><tr><th><button type="button" data-lesson="L1" data-jd-bulk="present">i/e</button></th></tr></thead>');
    const p = setup(body, true);
    p.choose(0, "");
    p.w.document.querySelector("[data-jd-bulk]").click();
    await p.settle();
    assert.match(p.questions[0], /1.*i\/e/s);
    assert.deepEqual(Array.from(p.selects, s => s.value), ["", "ie"]);
});

test("an acknowledgement during review does not swallow the next confirmed choice", async () => {
    const p = setup(grid(cell("E1", "present|7")), true);
    p.pick(p.selects[0], "qb");
    await p.settle();
    p.tick(900);
    let decide;
    p.w.EMSConfirm.open = options => {
        assert.equal(options.confirmLabel, "q/b → i/e");
        return new Promise(resolve => { decide = resolve; });
    };
    p.pick(p.selects[0], "ie");
    p.calls[0].resolve(ok());
    await p.settle();
    decide(true);
    await p.settle();
    p.tick(900);
    assert.equal(p.calls[1].f.orig__L1__E1, "absent|");
    assert.equal(p.calls[1].f.att__L1__E1, "present");
    p.calls[1].resolve(ok());
    await p.settle();
    assert.deepEqual(p.kept(), []);
});

test("bulk selection cannot spill into another table for the same lesson", async () => {
    const body = grid(cell("E1")).replace("<table>",
        '<table><thead><tr><th><button type="button" data-lesson="L1" data-jd-bulk="absent">q/b</button></th></tr></thead>') +
        grid(cell("E2"));
    const p = setup(body, true);
    p.w.document.querySelector("[data-jd-bulk]").click();
    await p.settle();
    assert.deepEqual(Array.from(p.w.document.querySelectorAll("[data-jd-semselect]"), s => s.value), ["qb", ""]);
});
