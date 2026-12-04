"use strict";
// Fiziki qat testləri üçün YERLİ kataloq (CONTRACT §4 formasında) — başqa agentlərin fayllarından asılı olmamaq üçün.
const {load} = require("./itlab_helper");

const range = (prefix, from, to, spec) => Array.from({length: to - from + 1}, (_, i) => ({id: `${prefix}${from + i}`, ...spec}));
const GE = {media: "rj45", speed: 1000, face: "front"};
const GER = {media: "rj45", speed: 1000, face: "rear"};
const psu = n => range("psu", 1, n, {media: "power", speed: 0, face: "rear", role: "psu"});
const CONSOLE = {id: "console", media: "console", speed: 0, face: "front", role: "console"};
const bays = n => Array.from({length: n}, (_, slot) => ({slot, disk: null}));

const MODELS = Object.fromEntries([
    {key: "rt-edge", kind: "router", line: "RT-EDGE", rack: {u: 1, depth: "full"}, watts: {idle: 45, max: 90}, weightKg: 5.4,
        ports: [...range("Gi0/", 0, 1, GE), ...range("Gi0/", 2, 3, {...GE, media: "sfp"}), CONSOLE, ...psu(2)]},
    {key: "sw-24g", kind: "switch", line: "SW-24G", rack: {u: 1, depth: "short"}, watts: {idle: 22, max: 38}, weightKg: 3.1,
        ports: [...range("Gi0/", 1, 24, GE), ...range("Gi0/", 25, 28, {...GE, media: "sfp"}), CONSOLE, ...psu(1)]},
    {key: "sw-24p", kind: "switch", line: "SW-24P PoE+", rack: {u: 1, depth: "short"}, watts: {idle: 35, max: 55}, poeBudgetW: 20, weightKg: 4.6,
        ports: [...range("Gi0/", 1, 24, {...GE, poe: true}), CONSOLE, ...psu(1)]},
    {key: "sw-l3-24x", kind: "l3switch", line: "SW-L3-24X", rack: {u: 1, depth: "full"}, watts: {idle: 60, max: 120}, weightKg: 6.2,
        ports: [...range("Gi0/", 1, 24, GE), ...range("Te0/", 1, 4, {...GE, media: "sfp+", speed: 10000}), {id: "mgmt", ...GE, role: "mgmt"}, CONSOLE, ...psu(2)]},
    {key: "srv-1u", kind: "server", line: "SRV-1U", rack: {u: 1, depth: "full"}, watts: {idle: 110, max: 350}, weightKg: 14, bays: 4,
        ports: [{id: "eno1", ...GER}, {id: "eno2", ...GER}, {id: "bmc", ...GER, role: "bmc"}, ...range("usb", 1, 2, {media: "usb", face: "front", role: "usb"}),
            {id: "vga", media: "usb", face: "rear", role: "vga"}, ...psu(2)],
        defaults: {os: {state: "off"}, hw: {bays: bays(4), raid: {arrays: []}}}},
    {key: "srv-2u", kind: "server", line: "SRV-2U", rack: {u: 2, depth: "full"}, watts: {idle: 180, max: 750}, weightKg: 26, bays: 8,
        ports: [...range("eno", 1, 4, GER), {id: "ens1f0", ...GER, media: "sfp+", speed: 10000}, {id: "ens1f1", ...GER, media: "sfp+", speed: 10000},
            {id: "bmc", ...GER, role: "bmc"}, ...psu(2)],
        defaults: {os: {state: "off"}, hw: {bays: bays(8), raid: {arrays: []}}}},
    {key: "pp-24", kind: "patchpanel", line: "PP-24 Cat6", rack: {u: 1, depth: "short"}, watts: {idle: 0, max: 0}, weightKg: 1.2,
        ports: [...range("", 1, 24, {...GE, role: "pass"}), ...range("R", 1, 24, {...GER, role: "pass"})]},
    {key: "pdu-8", kind: "pdu", line: "PDU-8 16A", rack: {u: 1, depth: "short"}, watts: {idle: 2, max: 3600}, maxWatts: 3600, weightKg: 2.1,
        ports: [...range("out", 1, 8, {media: "power-out", face: "rear", role: "outlet"}), {id: "in", media: "power", face: "rear", role: "inlet"}],
        defaults: {on: true}},
    {key: "pdu-mini", kind: "pdu", line: "PDU 300W", rack: {u: 1, depth: "short"}, watts: {idle: 0, max: 300}, maxWatts: 300,
        ports: [...range("out", 1, 4, {media: "power-out", face: "rear", role: "outlet"}), {id: "in", media: "power", face: "rear", role: "inlet"}]},
    {key: "ups-3k", kind: "ups", line: "UPS 3000VA", rack: {u: 2, depth: "full"}, watts: {idle: 25, max: 2700}, maxWatts: 2700, batteryWh: 900, weightKg: 31,
        ports: [...range("out", 1, 8, {media: "power-out", face: "rear", role: "outlet"}), {id: "in", media: "power", face: "rear", role: "inlet"}, {id: "mgmt", ...GER, role: "mgmt"}]},
    {key: "pc", kind: "pc", line: "PC", rack: null, watts: {idle: 60, max: 200},
        ports: [{id: "eth0", ...GER}, {id: "usb0", media: "usb", face: "front", role: "serial"}, {id: "power", media: "power", face: "rear", role: "psu"}]},
    {key: "laptop", kind: "laptop", line: "LAPTOP", rack: null, watts: {idle: 15, max: 65},
        ports: [{id: "eth0", ...GER}, {id: "wifi", media: "wifi", face: "front", role: "wifi"}, {id: "usb0", media: "usb", face: "front", role: "serial"}]},
    {key: "phone-ip", kind: "phone", line: "IP-PHONE", rack: null, watts: {idle: 3, max: 7},
        ports: [{id: "lan", ...GER, role: "lan", poe: true}, {id: "pc", ...GER, role: "pc"}]},
    {key: "ap-ac", kind: "ap", line: "AP-AC", rack: null, watts: {idle: 6, max: 13},
        ports: [{id: "eth0", ...GER, poe: true, role: "uplink"}, {id: "wifi", media: "wifi", face: "front", role: "radio"}]},
    {key: "printer", kind: "printer", line: "PRINTER", rack: null, watts: {idle: 10, max: 450},
        ports: [{id: "eth0", ...GER}, {id: "power", media: "power", face: "rear", role: "psu"}]},
    {key: "pbx-50", kind: "pbx", line: "IP-ATS 50", rack: {u: 1, depth: "short"}, watts: {idle: 20, max: 45},
        ports: [{id: "lan", ...GE}, {id: "wan", ...GE}, ...range("fxo", 1, 4, {media: "fxo", face: "front"}), ...range("fxs", 1, 2, {media: "fxs", face: "front"}), CONSOLE, ...psu(1)]},
    {key: "isp", kind: "isp", line: "ISP", rack: null, watts: {idle: 0, max: 0}, caps: ["always-on"],
        ports: [{id: "Gi0/0", ...GE}, {id: "Gi0/1", ...GE, media: "sfp"}], defaults: {on: true}},
    {key: "pstn", kind: "pstn", line: "PSTN", rack: null, watts: {idle: 0, max: 0}, caps: ["always-on"],
        ports: range("line", 1, 4, {media: "fxs", face: "front"})},
].map(m => [m.key, {title: m.line, summary: "", caps: [], ...m}]));

const CABLES = {
    "cat6": {key: "cat6", title: "Cat6", kind: "data", ends: ["rj45"], color: "#3ea6ff", maxLen: 100},
    "cat6x": {key: "cat6x", title: "Cat6 çarpaz", kind: "data", ends: ["rj45"], color: "#ff8c42", maxLen: 100},
    "fiber-mm": {key: "fiber-mm", title: "Optik MM", kind: "data", ends: ["sfp", "sfp+"], color: "#35d0c0", maxLen: 300},
    "fiber-sm": {key: "fiber-sm", title: "Optik SM", kind: "data", ends: ["sfp", "sfp+"], color: "#ffd23f", maxLen: 10000},
    "dac": {key: "dac", title: "DAC", kind: "data", ends: ["sfp+"], color: "#6b7280", maxLen: 5},
    "console": {key: "console", title: "Konsol", kind: "console", ends: ["console", "usb"], color: "#7dd3fc", maxLen: 3},
    "power-c13": {key: "power-c13", title: "Qida C13", kind: "power", ends: ["power", "power-out"], color: "#111827", maxLen: 3},
    "phone-rj11": {key: "phone-rj11", title: "RJ11", kind: "voice", ends: ["fxo", "fxs"], color: "#d1d5db", maxLen: 50},
};
const SFPS = {
    "sfp-sx": {key: "sfp-sx", title: "SFP SX", fiber: "mm", speed: 1000, fits: ["sfp", "sfp+"]},
    "sfp-lx": {key: "sfp-lx", title: "SFP LX", fiber: "sm", speed: 1000, fits: ["sfp", "sfp+"]},
    "sfp-t": {key: "sfp-t", title: "SFP T", fiber: null, speed: 1000, fits: ["sfp", "sfp+"]},
    "sfpp-sr": {key: "sfpp-sr", title: "SFP+ SR", fiber: "mm", speed: 10000, fits: ["sfp+"]},
    "sfpp-lr": {key: "sfpp-lr", title: "SFP+ LR", fiber: "sm", speed: 10000, fits: ["sfp+"]},
};

/** Yerli kataloqlu və fiziki qatlı təzə laboratoriya. */
async function makeLab({strict = true} = {}) {
    const {createLab} = await load("itlab/sim/lab.js");
    const {install} = await load("itlab/sim/physical.js");
    const lab = createLab();
    lab.registerModels(MODELS);
    lab.registerCables(CABLES);
    lab.registerSfps(SFPS);
    install(lab);
    lab.physical.strict(strict);
    return lab;
}

module.exports = {MODELS, CABLES, SFPS, makeLab};
