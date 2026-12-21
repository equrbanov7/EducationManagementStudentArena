/* Məcburi kabinet videosu (sahib 2026-12-21): pleyer və «Azad et» — göndərilən JS OLDUĞU KİMİ icra olunur. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const read = (name) => fs.readFileSync(path.resolve(__dirname, "../../apps/accounts/static/accounts/js", name), "utf8");
const settle = () => new Promise((resolve) => setImmediate(resolve));

function player({ position = 100, answers = [] } = {}) {
    const { window } = new JSDOM(
        `<!doctype html><div data-cabinet-film data-beat-url="/b/" data-duration="600" data-position="${position}">
         <video data-cfilm-video></video><progress data-cfilm-meter max="100"></progress><b data-cfilm-percent></b>
         <p data-cfilm-note data-text-seek="irəli olmaz" data-text-resync="davam" data-text-error="xəta" data-text-hidden="gizli"></p>
         <form data-cfilm-later></form><div data-cfilm-done hidden><a href="/x/">keç</a></div></div>`,
        { runScripts: "outside-only", url: "http://localhost/" }
    );
    const sent = [];
    window.EMSCore = { getCsrfToken: () => "t" };
    window.HTMLElement.prototype.scrollIntoView = () => {};
    window.fetch = (url, options) => {
        sent.push(Object.fromEntries(options.body));
        const answer = answers.shift() || { ok: true, position, done: false };
        return Promise.resolve({ ok: true, json: () => Promise.resolve(answer) });
    };
    const video = window.document.querySelector("video");
    const state = { time: 0, ended: false };
    Object.defineProperty(video, "currentTime", { get: () => state.time, set: (v) => { state.time = v; } });
    Object.defineProperty(video, "duration", { get: () => 600 });
    Object.defineProperty(video, "ended", { get: () => state.ended });
    window.eval(read("cabinet_film.js"));
    const fire = (name) => video.dispatchEvent(new window.Event(name));
    return { window, video, state, sent, fire, $: (s) => window.document.querySelector(s) };
}

test("the film resumes where the person stopped", () => {
    const p = player();
    p.fire("loadedmetadata");
    assert.equal(p.video.currentTime, 100);
    assert.equal(p.$("[data-cfilm-percent]").textContent, "16");
    p.window.close();
});

test("seeking forward returns to the watched place, seeking back is allowed", () => {
    const p = player();
    p.state.time = 500;
    p.fire("seeking");
    assert.equal(p.video.currentTime, 100);
    assert.equal(p.$("[data-cfilm-note]").textContent, "irəli olmaz");
    p.state.time = 40;
    p.fire("seeking");
    assert.equal(p.video.currentTime, 40);
    p.window.close();
});

test("only the server's answer opens the cabinet", async () => {
    const p = player({ position: 595, answers: [{ position: 300, done: false }, { position: 600, done: true }] });
    p.state.time = 600;
    p.state.ended = true;
    p.fire("ended");
    await settle(); await settle();
    assert.equal(p.sent[0].position, "600");
    assert.equal(p.$("[data-cfilm-done]").hidden, true);
    assert.equal(p.video.currentTime, 300);
    p.fire("ended");
    await settle(); await settle();
    assert.equal(p.$("[data-cfilm-done]").hidden, false);
    assert.equal(p.$("[data-cfilm-later]").hidden, true);
    p.window.close();
});

test("«Azad et» sends form fields — the view reads request.POST", async () => {
    const { window } = new JSDOM(
        `<!doctype html><div data-fw-root data-action-url="/azad/"></div><div id="fwExemptDialog">
         <form data-fw-form><input name="user" value="7"><textarea name="reason"></textarea><p data-fw-error hidden></p></form>
         <button data-fw-submit></button></div>`,
        { runScripts: "outside-only", url: "http://localhost/" }
    );
    const calls = [];
    const handlers = {};
    window.EMSDelegate = { on: (event, selector, fn) => { handlers[event + selector] = fn; } };
    window.EMSOverlay = { close() {} };
    window.EMSToast = { show() {} };
    window.EMSProfileLoadSection = () => {};
    window.EMSCore = { fetchJSON: (url, options) => { calls.push([url, options]); return Promise.resolve({ message: "ok" }); } };
    window.eval(read("profile/film_watch.js"));
    const form = window.document.querySelector("form");
    const submit = () => handlers["submit[data-fw-form]"]({ preventDefault() {} }, form);
    submit();
    assert.equal(calls.length, 0);
    assert.equal(form.querySelector("[data-fw-error]").hidden, false);
    form.elements.reason.value = "eşitmə";
    submit();
    await settle();
    assert.equal(calls[0][0], "/azad/");
    assert.deepEqual(Object.fromEntries(calls[0][1].body), { action: "exempt", user: "7", reason: "eşitmə" });
    window.close();
});
