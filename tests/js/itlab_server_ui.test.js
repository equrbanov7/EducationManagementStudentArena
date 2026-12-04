"use strict";
// İT laboratoriyası — SERVER UI tüstü testi (jsdom): «Ekran» / «BMC» / «vHost» tabları qeyd olunur, hər vəziyyətdə
// xətasız çəkilir; klaviatura və kliklər simulyasiyanı gözlənildiyi kimi dəyişir; pəncərənin gövdəsinə sinif yapışmır.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {load} = require("./itlab_helper");
const {setup} = require("./itlab_server_helper");

let dom;
before(() => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: true});
    global.window = dom.window;
    global.document = dom.window.document;
});

async function scene() {
    const ctx = await setup();
    const {lab} = ctx;
    lab.add("srv-1u", {id: "s", name: "SRV1"});
    lab.dev("s").ports.find(p => p.id === "bmc").link = "l-test";          // stub mühərrik: portState həmişə up
    const D = await load("itlab/ui/dom.js");
    const tabs = [], pages = [], toasts = [], flags = [];
    const ui = {lab, ...D, registerDeviceTab: t => tabs.push(t), pages: {register: (match, render) => pages.push({match, render})},
        toast: (text, kind) => toasts.push([text, kind]), confirm: async () => true, flag: f => flags.push(f)};
    const {installUi} = await load("itlab/ui/server/index.js");
    installUi(ui);
    const open = tabId => {
        const host = document.createElement("div");
        host.className = "win-body";
        document.body.replaceChildren(host);
        const tab = tabs.find(t => t.id === tabId);
        assert.ok(tab && tab.match(lab.dev("s")), `tab uyğun gəlmir: ${tabId}`);
        return {host, handle: tab.render(host, lab.dev("s"))};
    };
    return {...ctx, ui, tabs, pages, toasts, flags, open};
}
const press = (el, key, init = {}) => el.dispatchEvent(new dom.window.KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init}));
const click = (root, sel, text) => {
    const el = [...root.querySelectorAll(sel)].find(x => !text || x.textContent.includes(text));
    assert.ok(el, `tapılmadı: ${sel} ${text || ""}`);
    el.click();
    return el;
};
const fill = (root, sel, value, n = 0) => { const el = root.querySelectorAll(sel)[n]; assert.ok(el, `tapılmadı: ${sel}[${n}]`); el.value = value; };

test("tablar: Ekran və BMC serverdə görünür, vHost yalnız hipervizor işləyəndə; gövdəyə sinif yapışmır", async () => {
    const {lab, srv, tabs, pages, open} = await scene();
    assert.deepEqual(tabs.map(t => [t.id, t.title]), [["screen", "Ekran"], ["bmc", "BMC"], ["vhost", "vHost"]]);
    assert.equal(tabs[2].match(lab.dev("s")), false);
    assert.equal(pages.length, 2, "BMC və vHost səhifələri PC brauzerinə qeyd olunur");
    const {host, handle} = open("screen");
    assert.equal(host.className, "win-body");
    assert.ok(host.querySelector(".itl-srv-pane .itl-srv-monitor"));
    handle.dispose();
    assert.equal(host.children.length, 0, "dispose öz qutusunu silir");
    assert.ok(srv.provision("s", {os: "vhost", pass: "Parol12345", ip: "10.0.0.5/24"}).ok);
    assert.equal(tabs[2].match(lab.dev("s")), true);
});

test("Ekran: sönülü → POST → BIOS (klaviatura) → quraşdırıcı → terminal", async () => {
    const {lab, srv, open} = await scene();
    const {host, handle} = open("screen");
    assert.match(host.textContent, /Siqnal yoxdur/);
    srv.disk.insert("s", 0, {sizeGB: 480, type: "ssd"}); srv.disk.insert("s", 1, {sizeGB: 480, type: "ssd"});
    click(host, ".itl-srv-monbar button", "Yandır");
    lab.tick(1); lab.tick(1); handle.refresh();
    assert.match(host.textContent, /Nimbus Systems/);
    assert.ok(host.querySelector(".itl-srv-postbar"));
    click(host, ".itl-srv-key", "F2");                                      // düymə sətri kliklə
    for (let i = 0; i < 6; i++) lab.tick(1);
    handle.refresh();
    assert.equal(lab.dev("s").os.state, "setup");
    const stage = host.querySelector(".itl-srv-stage");
    assert.ok(stage.querySelector(".itl-srv-tui.is-bios"));
    press(stage, "ArrowRight");                                             // Advanced
    assert.equal(stage.querySelector(".itl-srv-tab.is-on").textContent, "Advanced");
    assert.match(stage.querySelector(".itl-srv-w.is-focus").textContent, /Virtualization/);
    press(stage, "Enter"); press(stage, "F10");
    assert.ok(stage.querySelector(".itl-srv-dlg"), "saxlama dialoqu");
    press(stage, "Enter");
    assert.equal(lab.dev("s").hw.bios.vt, true);
    // RAID + ISO, sonra quraşdırıcı ekranı
    assert.ok(srv.raid.create("s", {level: 1, disks: [0, 1]}).ok);
    srv.bmc.mount("s", "linux-server-24"); srv.power("s", "reset"); srv.fastForward("s"); handle.refresh();
    assert.ok(stage.querySelector(".itl-srv-tui.is-installer"));
    assert.match(stage.querySelector(".itl-srv-step").textContent, /1 \/ 11/);
    click(stage, ".itl-srv-w.is-button", "Done");
    assert.match(stage.querySelector(".itl-srv-step").textContent, /2 \/ 11/, "siçanla da keçmək olur");
    assert.ok(srv.install("s", {hostname: "web1", user: "admin", pass: "Parol12345", mode: "none"}).ok);
    srv.bmc.eject("s"); srv.power("s", "reset"); srv.fastForward("s"); handle.refresh();
    assert.equal(lab.dev("s").os.state, "running");
    assert.ok(host.querySelector(".itl-srv-console .itl-term"), "işləyən sistemdə terminal yerləşdirilir");
    handle.dispose();
});

test("BMC: əlçatmaz → giriş → bölmələr → virtual media və qida", async () => {
    const {lab, srv, open, toasts} = await scene();
    const {host, handle} = open("bmc");
    assert.match(host.textContent, /ERR_ADDRESS_UNREACHABLE/, "IP verilməyib");
    assert.ok(srv.bmc.setNetwork("s", {dhcp: false, ip: "10.10.99.21", mask: "255.255.255.0", gateway: ""}).ok);
    handle.refresh();
    assert.ok(host.querySelector(".itl-srv-login"));
    fill(host, ".itl-srv-login input", "admin", 0); fill(host, ".itl-srv-login input", "yanlis", 1);
    host.querySelector(".itl-srv-login").dispatchEvent(new dom.window.Event("submit", {bubbles: true, cancelable: true}));
    assert.match(host.querySelector(".itl-srv-login-msg").textContent, /səhvdir/);
    fill(host, ".itl-srv-login input", "admin", 0); fill(host, ".itl-srv-login input", "admin", 1);
    host.querySelector(".itl-srv-login").dispatchEvent(new dom.window.Event("submit", {bubbles: true, cancelable: true}));
    assert.match(host.textContent, /Standart parol dəyişdirilməyib/);
    for (const name of ["Sensorlar", "Qida", "Saxlama", "Hadisə jurnalı", "Şəbəkə", "Parol", "Uzaq konsol", "Virtual media"]) {
        click(host, ".itl-srv-nav", name);
        assert.equal(host.querySelector(".itl-srv-nav.is-on").textContent, name);
    }
    click(host, ".itl-srv-card button", "Qoş");
    assert.equal(srv.media("s"), "linux-server-24");
    click(host, ".itl-srv-nav", "Qida");
    click(host, ".itl-srv-row button", "Yandır");
    assert.equal(lab.dev("s").power.on, true);
    assert.ok(toasts.some(([, kind]) => kind === "ok"));
    handle.dispose();
});

test("vHost: giriş, VM yaratmaq, konsol", async () => {
    const {lab, srv, open} = await scene();
    assert.ok(srv.provision("s", {os: "vhost", pass: "Parol12345", ip: "10.0.0.5/24"}).ok);
    const {host, handle} = open("vhost");
    fill(host, ".itl-srv-login input", "Parol12345");
    host.querySelector(".itl-srv-login").dispatchEvent(new dom.window.Event("submit", {bubbles: true, cancelable: true}));
    assert.match(host.querySelector(".itl-srv-app-top").textContent, /0 \/ 0 VM/);
    click(host, ".itl-srv-nav", "Virtual maşınlar");
    click(host, "button", "Yeni VM");
    fill(host, ".itl-srv-form input", "web-vm", 0);
    click(host, ".itl-srv-row button", "Yarat");
    const vms = srv.vm.list("s");
    assert.equal(vms.length, 1);
    assert.equal(vms[0].name, "web-vm");
    click(host, ".itl-srv-vm button", "İşə sal");
    click(host, ".itl-srv-vm button", "Konsol");
    assert.ok(host.querySelector(".itl-srv-app-main .itl-srv-monitor.is-compact"));
    lab.tick(1); handle.refresh();
    assert.match(host.querySelector(".itl-srv-stage").textContent, /vHost Virtual BIOS/);
    click(host, ".itl-srv-nav", "Şəbəkə");
    assert.match(host.textContent, /vSwitch0/);
    handle.dispose();
});
