"use strict";

const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {JSDOM} = require("jsdom");
const directory = path.resolve(__dirname, "../../apps/labs/static/labs/science_room");
function load(name) {
    const source = fs.readFileSync(path.join(directory, name + ".js")).toString("base64");
    return import("data:text/javascript;base64," + source);
}
function mount(experiment, svg, options = {}) {
    const inputs = Object.fromEntries(experiment.controls.map(control => [control.id, control.value]));
    const scene = experiment.render({...inputs, ...experiment.defaults, runs: 1, ...options});
    svg.innerHTML = scene.svg;
    return {update: scene.animate(svg), results: scene.results};
}
const frame = (elapsed, progress, reducedMotion = false) => ({elapsed, progress, reducedMotion});
const makeDom = () => new JSDOM('<svg xmlns="http://www.w3.org/2000/svg"/>', {contentType: "image/svg+xml"});

test("one clock starts at zero, freezes the display while paused, completes once, and cancels a reset run", async t => {
    const {createPlayback} = await load("playback");
    let now = 0, scheduled, delay, reducedMotion = false;
    t.mock.method(performance, "now", () => now);
    t.mock.method(globalThis, "setTimeout", (callback, ms) => { scheduled = callback; delay = ms; return 1; });
    t.mock.method(globalThis, "clearTimeout", () => { scheduled = undefined; });
    const original = globalThis.matchMedia;
    globalThis.matchMedia = () => ({get matches() { return reducedMotion; }});
    t.after(() => {
        if (original === undefined) delete globalThis.matchMedia;
        else globalThis.matchMedia = original;
    });

    const states = [], frames = [];
    let completions = 0;
    const clock = createPlayback({
        onFrame: f => frames.push(f),
        onState: s => states.push(s),
        onComplete: () => completions++
    });
    const advance = ms => {
        now += ms;
        const callback = scheduled;
        scheduled = undefined;
        callback?.();
    };
    clock.start(1);
    assert.equal(frames.at(-1).progress, 0);
    assert.ok(delay >= 1000 / 24);
    advance(250);
    assert.equal(frames.at(-1).progress, 0.25);
    clock.pause();
    assert.equal(scheduled, undefined);
    advance(8000);
    assert.equal(frames.at(-1).progress, 0.25);
    reducedMotion = true;
    clock.resume();
    assert.equal(frames.at(-1).progress, 0.25);
    assert.equal(frames.at(-1).reducedMotion, true);
    assert.ok(delay >= 250);
    advance(750);
    assert.equal(frames.at(-1).progress, 1);
    assert.equal(clock.state, "completed");
    assert.equal(completions, 1);
    assert.equal(scheduled, undefined);
    clock.start(6);
    clock.reset();
    advance(9000);
    assert.equal(completions, 1);
    assert.deepEqual(states, ["running", "paused", "running", "completed", "running", "idle"]);
});

test("all experiments advance without replacing SVG nodes, including each alternative instrument", async () => {
    const dom = makeDom(), svg = dom.window.document.documentElement;
    for (const subject of ["physics", "chemistry", "biology", "mathematics", "astronomy"]) {
        const {experiments} = await load(subject);
        for (const [id, experiment] of Object.entries(experiments)) {
            for (const {id: tool} of experiment.tools) {
                const {update} = mount(experiment, svg, {tool});
                const originalNodes = Array.from(svg.querySelectorAll("*"));
                update(frame(0, 0));
                const initial = svg.innerHTML;
                update(frame(2.47, 0.43));
                assert.notEqual(svg.innerHTML, initial, id + "/" + tool);
                update(frame(6, 1, true));
                assert.doesNotMatch(svg.innerHTML, /NaN|Infinity|undefined|<animate\b|<script/i);
                assert.deepEqual(Array.from(svg.querySelectorAll("*")), originalNodes);
            }
        }
    }
    dom.window.close();
});

test("photoelectric light arrives before any emission and an insufficient photon never frees an electron", async () => {
    const {photoelectric} = (await load("physics")).experiments;
    const dom = makeDom(), svg = dom.window.document.documentElement;
    const {update} = mount(photoelectric, svg, {tool: "sodium", wavelength: 430});
    const wave = svg.querySelector("[data-photon]"), electron = svg.querySelector("[data-electron]");
    update(frame(0, 0));
    const start = wave.getAttribute("transform");
    update(frame(0.9, 0.15));
    assert.notEqual(wave.getAttribute("transform"), start);
    assert.equal(electron.getAttribute("opacity"), "0");
    assert.equal(svg.querySelector("[data-meter] text").textContent, "—");
    update(frame(2.8, 0.47));
    assert.equal(wave.getAttribute("opacity"), "0");
    assert.equal(electron.getAttribute("opacity"), "1");
    assert.match(svg.querySelector("[data-meter] text").textContent, / V$/);
    const startFlight = electron.getAttribute("transform");
    update(frame(3.2, 0.53));
    assert.notEqual(electron.getAttribute("transform"), startFlight);
    mount(photoelectric, svg, {tool: "silver", wavelength: 430}).update(frame(4, 0.67));
    assert.equal(svg.querySelector("[data-electron]"), null);
    assert.match(svg.querySelector("[data-stage]").textContent, /ayrılmır/);
    dom.window.close();
});

test("the histogram counts only throws already shown, and astronomy advances from the preceding observation", async () => {
    const dom = makeDom(), svg = dom.window.document.documentElement;
    const {probability} = (await load("mathematics")).experiments;
    const trial = mount(probability, svg, {tool: "die", trials: 100, runs: 2});
    for (const p of [0, 0.25, 0.75, 1]) {
        const result = trial.update(frame(6 * p, p));
        const counts = Array.from(svg.querySelectorAll("[data-category] text"), n => Number(n.textContent));
        assert.equal(counts.reduce((sum, n) => sum + n, 0), Math.floor(100 * p));
        if (p === 1) assert.deepEqual(result.results, trial.results);
    }
    const {experiments} = await load("astronomy");
    for (const e of Object.values(experiments)) {
        const expected = e.render({...e.defaults, runs: 1}).results;
        const trial = mount(e, svg, {runs: 2});
        assert.deepEqual(trial.update(frame(0, 0)).results, expected);
        assert.deepEqual(trial.update(frame(6, 1)).results, trial.results);
    }
    dom.window.close();
});

test("the pigment develops after contact and a saturated-air potometer does not drift", async () => {
    const dom = makeDom(), svg = dom.window.document.documentElement;
    const {indicator, bubbles} = (await load("chemistry")).experiments;
    const testStrip = mount(indicator, svg, {tool: "strip", sample: 3}).update;
    testStrip(frame(0, 0));
    const tip = svg.querySelector("[data-tip]"), untested = tip.getAttribute("fill");
    testStrip(frame(1, 0.2));
    assert.equal(tip.getAttribute("fill"), untested);
    testStrip(frame(4, 0.7));
    assert.notEqual(tip.getAttribute("fill"), untested);
    mount(bubbles, svg, {soda: 0}).update(frame(3, 0.5));
    assert.equal(svg.querySelectorAll("[data-bubble]").length, 0);
    const {transpiration, photosynthesis} = (await load("biology")).experiments;
    const trial = mount(transpiration, svg, {humidity: 100, tool: "potometer"}).update;
    trial(frame(0, 0));
    const marker = svg.querySelector("[data-marker]"), start = marker.getAttribute("x");
    trial(frame(6, 1));
    assert.equal(marker.getAttribute("x"), start);
    mount(photosynthesis, svg, {light: 0, carbon: 100}).update(frame(3, 0.5));
    assert.equal(svg.querySelectorAll("[data-oxygen], [data-light]").length, 0);
    dom.window.close();
});
