"use strict";
// İT laboratoriyası — terminal vidceti (ui/terminal.js) və «CLI» tabı (ui/cli_tab.js) ƏSL DOM-da (jsdom).
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");
const {makeLab} = require("./itlab_cli_fixture");

let dom, createTerminal, installUi;

before(async () => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: true});
    global.window = dom.window;
    global.document = dom.window.document;
    ({createTerminal} = await load("itlab/ui/terminal.js"));
    ({installUi} = await load("itlab/ui/cli_tab.js"));
});

function mount(session, opts) {
    const host = document.createElement("div");
    document.body.append(host);
    const term = createTerminal(host, session, opts);
    const input = host.querySelector("textarea.itl-term-input");
    const key = (k, init = {}) => {
        const evt = new dom.window.KeyboardEvent("keydown", {key: k, bubbles: true, cancelable: true, ...init});
        input.dispatchEvent(evt);
        return evt;
    };
    const type = text => {
        input.value += text;
        input.setSelectionRange(input.value.length, input.value.length);
        input.dispatchEvent(new dom.window.Event("input", {bubbles: true}));
    };
    const enter = text => { if (text !== undefined) type(text); key("Enter"); term.flush(); };
    const lines = () => [...host.querySelectorAll(".itl-term-out .itl-term-line")].map(el => el.textContent.replace(/ /g, ""));
    const prompt = () => host.querySelector(".itl-term-prompt").textContent;
    const typed = () => [...host.querySelectorAll(".itl-term-inputline .itl-term-typed, .itl-term-inputline .itl-term-caret")].map(el => el.textContent).join("").replace(/ /g, "");
    return {host, term, input, key, type, enter, lines, prompt, typed};
}

async function switchLab() {
    const lab = await makeLab();
    lab.add("sw-24p", {id: "sw1", name: "SW1", on: true});
    lab.add("rt-4g", {id: "r1", name: "R1", on: true});
    lab.connect("sw1:Gi0/1", "r1:Gi0/0");
    return lab;
}

test("terminal: structure is accessible and input goes through a real textarea", async () => {
    const lab = await switchLab();
    const t = mount(lab.cli("sw1"), {title: "SW1 — konsol"});
    const root = t.host.querySelector(".itl-term");
    assert.equal(root.getAttribute("role"), "group");
    assert.equal(root.dataset.kind, "nos");
    assert.equal(t.host.querySelector(".itl-term-out").getAttribute("role"), "log");
    assert.match(t.input.getAttribute("aria-label"), /Əmr sətri/);
    assert.equal(t.host.querySelector(".itl-term-title").textContent, "SW1 — konsol");
    for (const btn of t.host.querySelectorAll("button")) {
        assert.equal(btn.getAttribute("type"), "button");
        assert.ok(btn.getAttribute("aria-label"));
    }
    assert.equal(t.host.querySelectorAll("select, [onclick], [onkeydown]").length, 0);
    assert.match(t.lines().join("\n"), /NOS Software, Version 4\.2/, "banner çap olunur");
    assert.equal(t.prompt(), "SW1>");
    t.term.dispose();
    assert.equal(t.host.querySelector(".itl-term"), null);
});

test("terminal: type + Enter executes, echo keeps the prompt, history with arrows", async () => {
    const lab = await switchLab();
    const execs = [];
    const t = mount(lab.cli("sw1"), {onExec: line => execs.push(line)});
    t.type("ena");
    assert.equal(t.typed(), "ena");
    t.enter("ble");
    assert.equal(t.prompt(), "SW1#");
    assert.ok(t.lines().includes("SW1>enable"));
    t.enter("show vlan brief");
    assert.ok(t.lines().some(l => /^1 {4}default\s+active/.test(l)));
    t.enter("conf t");
    t.enter("hostname ACC1");
    assert.equal(t.prompt(), "ACC1(config)#");
    assert.equal(lab.dev("sw1").cfg.hostname, "ACC1");
    assert.deepEqual(execs, ["enable", "show vlan brief", "conf t", "hostname ACC1"]);
    // tarixçə
    t.key("ArrowUp");
    assert.equal(t.input.value, "hostname ACC1");
    t.key("ArrowUp");
    t.key("ArrowUp");
    assert.equal(t.input.value, "show vlan brief");
    t.key("ArrowDown");
    assert.equal(t.input.value, "conf t");
    t.key("ArrowDown");
    t.key("ArrowDown");
    assert.equal(t.input.value, "", "tarixçənin sonundan sonra qaralama (boş sətir) qayıdır");
    // xəta sətri prompt uzunluğuna görə düzlənir
    t.enter("bogus");
    const all = t.lines();
    const at = all.lastIndexOf("ACC1(config)#bogus");
    assert.equal(all[at + 1], `${" ".repeat("ACC1(config)#".length)}^`);
    assert.equal(all[at + 2], "% Invalid input detected at '^' marker.");
});

test("terminal: Tab completes, lists options; '?' shows inline help and keeps the line", async () => {
    const lab = await switchLab();
    const t = mount(lab.cli("sw1"));
    t.enter("enable");
    t.type("conf");
    const tab = t.key("Tab");
    assert.equal(tab.defaultPrevented, true);
    assert.equal(t.input.value, "configure ");
    t.type("t");
    t.key("Enter");
    assert.equal(t.prompt(), "SW1(config)#");
    t.type("do show in");
    t.key("Tab");
    assert.equal(t.input.value, "do show in", "bir neçə variant → sətir qalır");
    assert.ok(t.lines().includes("interfaces  inventory"));
    t.key("Enter");
    t.term.flush();
    t.type("interface ");
    const q = t.key("?");
    assert.equal(q.defaultPrevented, true);
    assert.equal(t.input.value, "interface ", "«?» sətrə yazılmır");
    assert.ok(t.lines().includes("SW1(config)#interface ?"));
    assert.ok(t.lines().some(l => /GigabitEthernet\s+GigabitEthernet IEEE 802\.3z/.test(l)));
    // Esc, sonra Tab — fokus terminaldan çıxa bilir (klaviatura tələsi yoxdur)
    t.key("Escape");
    assert.equal(t.key("Tab").defaultPrevented, false);
    assert.equal(t.key("Tab", {shiftKey: true}).defaultPrevented, false);
});

test("terminal: secret input is hidden, Ctrl shortcuts, multi-line paste runs line by line", async () => {
    const lab = await switchLab();
    lab.run("sw1", ["enable", "conf t", "enable secret Lab-2026", "end", "disable"]);
    const t = mount(lab.cli("sw1"));
    t.enter("enable");
    assert.equal(t.prompt(), "Password: ");
    t.type("Lab-2026");
    assert.equal(t.typed(), "", "parol ekranda görünmür");
    t.key("Enter");
    assert.equal(t.prompt(), "SW1#");
    assert.ok(!t.lines().join("\n").includes("Lab-2026"));
    t.key("ArrowUp");
    assert.equal(t.input.value, "enable", "parol tarixçəyə düşmür");
    t.key("u", {ctrlKey: true});
    assert.equal(t.input.value, "");
    // çoxsətirli yapışdırma — konfiq kimi
    const paste = new dom.window.Event("paste", {bubbles: true, cancelable: true});
    paste.clipboardData = {getData: () => "conf t\nvlan 30\n name ANBAR\nexit\nint gi0/2\r\n switchport access vl"};
    t.input.dispatchEvent(paste);
    assert.equal(paste.defaultPrevented, true);
    assert.equal(lab.dev("sw1").cfg.vlans[30].name, "ANBAR");
    assert.equal(t.prompt(), "SW1(config-if)#");
    assert.equal(t.input.value, " switchport access vl", "son (yarımçıq) sətir girişdə qalır");
    t.key("a", {ctrlKey: true});
    assert.equal(t.input.selectionStart, 0);
    t.key("e", {ctrlKey: true});
    assert.equal(t.input.selectionStart, t.input.value.length);
    // Ctrl+C sətri atır, Ctrl+Z konfiqdən çıxarır, Ctrl+L ekranı təmizləyir
    t.key("c", {ctrlKey: true});
    assert.equal(t.input.value, "");
    assert.ok(t.lines().some(l => l.endsWith("switchport access vl^C")));
    assert.equal(t.prompt(), "SW1#", "Ctrl+C konfiqurasiya rejimindən çıxarır");
    t.enter("conf t");
    t.key("z", {ctrlKey: true});
    assert.equal(t.prompt(), "SW1#");
    assert.ok(t.lines().some(l => /%SYS-5-CONFIG_I/.test(l)));
    t.key("l", {ctrlKey: true});
    assert.deepEqual(t.lines(), []);
    assert.equal(t.prompt(), "SW1#");
    // mobil klaviatura: «Enter» textarea-ya yeni sətir kimi düşür
    t.type("show clock\n");
    assert.ok(t.lines().includes("SW1#show clock"));
});

test("terminal: delayed output types out, any key flushes it; print() adds lines; scrollback survives reopen", async () => {
    const lab = await switchLab();
    lab.engine = {ping: (src, dst, opts) => ({ok: true, sent: opts.count, recv: opts.count, rtt: [1, 1, 1, 1, 1]})};
    const session = lab.cli("sw1");
    const t = mount(session);
    t.enter("enable");
    t.type("ping 10.0.0.1");
    t.key("Enter");
    assert.equal(t.host.querySelector(".itl-term-inputline").hidden, true, "çıxış gedərkən prompt gizlidir");
    assert.ok(!t.lines().some(l => l.startsWith("Success rate")));
    const swallowed = t.key("Enter");
    assert.equal(swallowed.defaultPrevented, true);
    assert.ok(t.lines().includes("!!!!!"));
    assert.ok(t.lines().some(l => l.startsWith("Success rate is 100 percent (5/5)")));
    assert.equal(t.host.querySelector(".itl-term-inputline").hidden, false);
    t.term.print(["*Mar  1 00:00:01.000: %LINK-3-UPDOWN: Interface GigabitEthernet0/1, changed state to up"]);
    const logLine = [...t.host.querySelectorAll(".itl-term-line")].pop();
    assert.match(logLine.textContent, /%LINK-3-UPDOWN/);
    assert.ok(logLine.classList.contains("itl-term-log"));
    const count = t.lines().length;
    t.term.dispose();
    const again = mount(session);
    assert.equal(again.lines().length, count, "eyni sessiya yenidən açılanda əvvəlki çıxış qayıdır");
    again.key("ArrowUp");
    assert.equal(again.input.value, "ping 10.0.0.1");
    // başqa sessiyaya keçid
    again.term.setSession(lab.cli("r1"));
    assert.equal(again.prompt(), "R1>");
    assert.equal(again.host.querySelector(".itl-term").dataset.kind, "nos");
});

test("terminal is session-agnostic: works with a minimal foreign Session (no help/complete/signal)", () => {
    const seen = [];
    const session = {
        kind: "linux", banner: () => ["Linux Server 24 LTS"], prompt: () => "admin@srv1:~$ ",
        exec(line) { seen.push(line); return line === "clear" ? {lines: [], clear: true} : {lines: [`out:${line}`, {text: "slow", delay: 5000, cls: "x-mark"}]}; },
    };
    const t = mount(session);
    assert.deepEqual(t.lines(), ["Linux Server 24 LTS"]);
    t.type("ls -la?");
    assert.equal(t.key("?").defaultPrevented, false, "NOS olmayan sessiyada «?» adi simvoldur");
    t.key("Tab");
    t.key("Enter");
    t.key("x");
    assert.deepEqual(seen, ["ls -la?"]);
    assert.ok(t.lines().includes("out:ls -la?") && t.lines().includes("slow"));
    assert.ok(t.host.querySelector(".x-mark"));
    t.enter("clear");
    assert.deepEqual(t.lines(), []);
    t.key("c", {ctrlKey: true});
    t.key("z", {ctrlKey: true});
    assert.equal(t.prompt(), "admin@srv1:~$ ");
});

test("CLI tab: registered for network devices; dark screen while powered off; live logs via refresh", async () => {
    const lab = await switchLab();
    lab.add("pc", {id: "pc1", name: "PC1", on: true});
    const tabs = [];
    const flags = [];
    installUi({lab, registerDeviceTab: tab => tabs.push(tab), flag: name => flags.push(name)});
    assert.equal(tabs.length, 1);
    const tab = tabs[0];
    assert.equal(tab.id, "cli");
    assert.equal(tab.title, "CLI");
    assert.deepEqual(["sw1", "r1", "pc1"].map(id => tab.match(lab.dev(id))), [true, true, false]);

    lab.dev("sw1").power.on = false;
    const host = document.createElement("div");
    document.body.append(host);
    const handle = tab.render(host, lab.dev("sw1"));
    assert.equal(host.querySelector(".itl-term"), null);
    assert.equal(host.querySelector(".itl-cli-off-title").textContent, "Cihaz söndürülüb");
    assert.match(host.querySelector(".itl-cli-note").textContent, /Konsol portu ilə qoşulmusunuz/);
    lab.dev("sw1").power.on = true;
    handle.refresh();
    assert.ok(host.querySelector(".itl-term"));
    assert.equal(host.querySelector(".itl-cli-off"), null);
    assert.equal(host.querySelector(".itl-term-title").textContent, "SW1 — konsol");
    assert.ok(lab.dev("sw1").nv.startup, "konsol açılanda qurulmuş konfiq startup kimi qeyd olunur");
    handle.focus();
    assert.equal(document.activeElement, host.querySelector("textarea"));
    // qonşu cihazda port açılır → bu konsolda jurnal sətri görünür
    lab.run("r1", ["enable", "conf t", "interface gi0/0", "no shutdown", "end"]);
    handle.refresh();
    const text = [...host.querySelectorAll(".itl-term-line")].map(el => el.textContent).join("\n");
    assert.match(text, /%LINK-3-UPDOWN: Interface GigabitEthernet0\/1, changed state to up/);
    // əmr icra olunanda telemetriya bayrağı
    const input = host.querySelector("textarea");
    input.value = "enable";
    input.dispatchEvent(new dom.window.KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}));
    assert.deepEqual(flags, ["cli"]);
    lab.run("sw1", ["conf t", "hostname YENI-AD", "end"]);
    handle.refresh();
    assert.equal(host.querySelector(".itl-term-title").textContent, "YENI-AD — konsol");
    // qida kəsilir → ekran qaralır; qayıdanda cihaz startup-dan yüklənir
    lab.dev("sw1").power.on = false;
    lab.changed("power");
    handle.refresh();
    assert.equal(host.querySelector(".itl-term"), null);
    assert.ok(host.querySelector(".itl-cli.is-off"));
    lab.dev("sw1").power.on = true;
    lab.changed("power");
    handle.refresh();
    assert.equal(host.querySelector(".itl-term-prompt").textContent, "SW1>", "saxlanmamış hostname itdi");
    // saxlamadan bərpa (lab.load): tab yeni dünyanın sessiyasına keçir
    lab.run("sw1", ["enable", "conf t", "hostname BERPA", "end", "write memory"]);
    assert.equal(lab.load(JSON.parse(JSON.stringify(lab.save()))), true);
    handle.refresh();
    assert.equal(host.querySelector(".itl-term-prompt").textContent, "BERPA>");
    handle.dispose();
    assert.equal(host.children.length, 0);
});
