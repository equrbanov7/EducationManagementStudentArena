"use strict";
// İT laboratoriyası — ENDPOINTS UI tüstü testi (jsdom): tablar qeyd olunur, iş masası / telefon / ATS / AP panelləri
// xətasız çəkilir və əsas hərəkətlər (statik IP, brauzer, zəng, «Tətbiq et», SSID) dünyanı gözlənildiyi kimi dəyişir.
const {test, before} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {makeLab, setIp, load} = require("./itlab_endpoints_stub");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let dom;
before(() => {
    dom = new JSDOM("<!doctype html><body></body>", {pretendToBeVisual: true});
    global.window = dom.window;
    global.document = dom.window.document;
});

async function scene() {
    const {lab} = await makeLab();
    lab.add("swp", {id: "sw1", name: "SW1"});
    lab.add("pc", {id: "pc1", name: "PC1"});
    lab.add("laptop", {id: "nb1", name: "NB1"});
    lab.add("srv", {id: "web1", name: "web1"});
    lab.add("pbx", {id: "pbx1", name: "ATS"});
    lab.add("ap", {id: "ap1", name: "AP1"});
    lab.add("printer", {id: "prn1", name: "PRN"});
    lab.add("phone", {id: "ph1", name: "T1"});
    lab.add("phone", {id: "ph2", name: "T2"});
    [["pc1:eth0", 1], ["web1:eth0", 2], ["pbx1:lan", 3], ["ap1:eth0", 4], ["prn1:eth0", 5], ["ph1:lan", 6], ["ph2:lan", 7]].forEach(([end, n]) => lab.connect(end, `sw1:Gi0/${n}`));
    setIp(lab, "web1:eth0", "192.168.10.5"); setIp(lab, "pbx1:lan", "192.168.10.6"); setIp(lab, "prn1:eth0", "192.168.10.7");
    setIp(lab, "ph1:lan", "192.168.10.21"); setIp(lab, "ph2:lan", "192.168.10.22");
    lab.dev("web1").cfg.dnsZone = {"intranet.lab": "192.168.10.5", "ats.lab": "192.168.10.6"};
    lab.dev("web1").services.push({name: "http", proto: "tcp", port: 80, up: true, page: {title: "İntranet", body: ["Salam", {link: {href: "ats.lab", text: "ATS"}}]}});
    for (const n of [1, 2]) { lab.voice.pbx.addExtension("pbx1", {num: `10${n}`, name: `Otaq ${n}`, secret: `s10${n}`}); lab.voice.setSip(`ph${n}`, {server: "192.168.10.6", ext: `10${n}`, secret: `s10${n}`}); }
    lab.changed("scene");
    const D = await load("itlab/ui/dom.js");
    const tabs = [], toasts = [];
    const ui = {lab, ctx: {sound: {play() {}}}, scenario: {}, ...D, registerDeviceTab: t => tabs.push(t), toast: (text, kind) => toasts.push([text, kind]), flag() {}};
    const {installUi} = await load("itlab/ui/endpoints/index.js");
    installUi(ui);
    const open = (devId, tabId) => {
        const host = document.createElement("div");
        document.body.replaceChildren(host);
        const tab = tabs.find(t => t.id === tabId);
        assert.equal(tab.match(lab.dev(devId)), true);
        return {host, handle: tab.render(host, lab.dev(devId))};
    };
    return {lab, ui, tabs, toasts, open};
}
const click = (root, sel, n = 0) => { const el = root.querySelectorAll(sel)[n]; assert.ok(el, `tapılmadı: ${sel}[${n}]`); el.click(); return el; };
const type = (el, value) => { el.value = value; el.dispatchEvent(new dom.window.Event("input", {bubbles: true})); };

test("installUi registers the device tabs and the page registry", async () => {
    const {tabs, ui, lab} = await scene();
    assert.deepEqual(tabs.map(t => t.id), ["desktop", "phone", "pbxadmin", "apadmin", "printer"]);
    assert.deepEqual(tabs.map(t => t.title), ["İş masası", "Telefon", "ATS paneli", "AP paneli", "Printer"]);
    assert.equal(typeof ui.pages.register, "function");
    assert.equal(tabs[0].match(lab.dev("nb1")), true);
    assert.equal(tabs[0].match(lab.dev("sw1")), false);
});

test("desktop: tray reflects the network, settings app saves a static address with validation", async () => {
    const {lab, open} = await scene();
    const {host, handle} = open("pc1", "desktop");
    assert.ok(host.querySelector(".itl-ep-desk"));
    assert.equal(host.querySelector(".itl-ep-tray-btn").dataset.state, "limited", "DHCP server yoxdur → ünvansız");
    click(host, ".itl-ep-deskicon", 0);
    const win = host.querySelector('.itl-ep-win[data-app="net"]');
    assert.ok(win, "«Şəbəkə parametrləri» pəncərəsi açıldı");
    click(win, ".itl-ep-seg-btn", 1);                                  // Əl ilə (statik)
    const inputs = win.querySelectorAll(".itl-ep-formgrid input");
    type(inputs[0], "192.168.10.300");
    click(win, ".itl-ep-actions .is-primary");
    assert.match(win.querySelector(".itl-ep-field-err").textContent, /IP ünvan düzgün deyil/);
    type(inputs[0], "192.168.10.11"); type(inputs[2], "192.168.10.1"); type(inputs[3], "192.168.10.5");
    click(win, ".itl-ep-actions .is-primary");
    assert.deepEqual(lab.port("pc1:eth0").l3, {ip: "192.168.10.11", mask: 24, dhcp: false});
    assert.deepEqual(lab.dev("pc1").cfg.dns, ["192.168.10.5"]);
    handle.refresh();
    assert.equal(host.querySelector(".itl-ep-tray-btn").dataset.state, "no-internet", "şlüz cavab vermir");
    assert.equal(host.querySelectorAll("select").length, 0);
    lab.dev("pc1").power.on = false;
    lab.changed("power");
    handle.refresh();
    assert.ok(host.querySelector(".itl-ep-desk.is-off"));
    assert.match(host.querySelector(".itl-ep-desk-offbox").textContent, /Kompüter sönülüdür/);
    click(host, ".itl-ep-desk-offbox button");
    assert.equal(lab.dev("pc1").power.on, true);
    handle.dispose();
    assert.equal(host.children.length, 0);
});

test("desktop: mini terminal runs the pc session; browser renders pages, errors and registered admin GUIs", async () => {
    const {lab, ui, open} = await scene();
    lab.pc.setStatic("pc1", {ip: "192.168.10.11", mask: 24, dns: ["192.168.10.5"]});
    const T = await load("itlab/ui/endpoints/desk_term.js");
    const box = document.createElement("div");
    document.body.append(box);
    const term = T.miniTerminal(box, lab.cli("pc1"));
    assert.match(box.textContent, /Workstation OS \[Version/);
    term.exec("hostname");
    assert.match(box.querySelector(".itl-ep-term-out").textContent, /C:\\Users\\student>hostname\s*PC1/);
    assert.equal(box.querySelector(".itl-ep-term-prompt").textContent, "C:\\Users\\student>");
    term.dispose();

    const {host, handle} = open("pc1", "desktop");
    click(host, ".itl-ep-deskicon", 2);
    const win = host.querySelector('.itl-ep-win[data-app="web"]');
    const url = win.querySelector(".itl-ep-br-url");
    const go = async (address, wait = 600) => { url.value = address; url.dispatchEvent(new dom.window.KeyboardEvent("keydown", {key: "Enter", bubbles: true})); await sleep(wait); };
    await go("intranet.lab");
    assert.match(win.querySelector(".itl-ep-site h1").textContent, /İntranet/);
    assert.equal(url.value, "http" + "://intranet.lab");
    click(win, ".itl-ep-site-body .itl-ep-site-link");                   // səhifədəki keçid → ATS paneli (qeydiyyatlı render)
    await sleep(600);
    assert.ok(win.querySelector(".itl-ep-adm.is-pbx.is-embedded"), "ATS-in veb paneli brauzerdə açılır");
    await go("yox.lab");
    assert.equal(win.querySelector(".itl-ep-err-code").textContent, "DNS_PROBE_FINISHED_NXDOMAIN");
    await go("192.168.10.99", 2200);
    assert.equal(win.querySelector(".itl-ep-err-code").textContent, "ERR_CONNECTION_TIMED_OUT");
    ui.pages.register(ctx => ctx.dev.id === "web1", (container, ctx) => { container.append(ui.h("p", {class: "custom-page"}, `xüsusi: ${ctx.url.host}`)); });
    await go("192.168.10.5");
    assert.equal(win.querySelector(".custom-page").textContent, "xüsusi: 192.168.10.5");
    handle.dispose();
});

test("phone: keypad dials, the other phone rings and answers, LCD follows the call", async () => {
    const {lab, open} = await scene();
    const a = open("ph1", "phone");
    assert.match(a.host.querySelector(".itl-ep-lcd-body").textContent, /101/);
    assert.equal(a.host.querySelectorAll(".itl-ep-key").length, 12);
    for (const k of ["1", "0", "2"]) click(a.host, `.itl-ep-key[data-key="${k}"]`);
    assert.match(a.host.querySelector(".itl-ep-lcd-big").textContent, /102/);
    click(a.host, ".itl-ep-handset");
    assert.equal(lab.voice.calls().length, 1);
    assert.equal(lab.voice.calls()[0].number, "102");
    lab.tick(1);
    a.handle.refresh();
    assert.match(a.host.querySelector(".itl-ep-lcd-title").textContent, /Zəng gedir/);
    a.handle.dispose();

    const b = open("ph2", "phone");
    assert.ok(b.host.querySelector(".itl-ep-phone.is-ringing"));
    assert.match(b.host.querySelector(".itl-ep-lcd-body").textContent, /Gələn zəng/);
    click(b.host, ".itl-ep-softkey", 0);                                // «Cavab»
    assert.equal(lab.voice.calls()[0].state, "connected");
    b.handle.refresh();
    assert.match(b.host.querySelector(".itl-ep-lcd-title").textContent, /Danışıq/);
    click(b.host, ".itl-ep-softkey", 3);                                // «Bitir»
    assert.equal(lab.voice.calls().length, 0);
    click(b.host, '[data-fn="menu"]');
    assert.match(b.host.querySelector(".itl-ep-lcd-body").textContent, /Menyu/);
    b.handle.dispose();

    lab.disconnect(lab.port("ph1:lan").link);
    const c = open("ph1", "phone");
    assert.ok(c.host.querySelector(".itl-ep-phone.is-off"));
    assert.match(c.host.querySelector(".itl-ep-phone-offnote").textContent, /Telefon sönülüdür/);
    c.handle.dispose();
});

test("PBX panel: edits go to a draft and reach the PBX only after «Tətbiq et»; AP panel adds an SSID; printer prints", async () => {
    const {lab, open, toasts} = await scene();
    const p = open("pbx1", "pbxadmin");
    assert.match(p.host.querySelector(".itl-ep-stats").textContent, /2\/2/);
    click(p.host, ".itl-ep-adm-navbtn", 1);
    click(p.host, ".itl-ep-sechead .itl-ep-btn");
    const f = p.host.querySelectorAll(".itl-ep-card.is-form input");
    type(f[0], "101");
    click(p.host, ".itl-ep-card.is-form .is-primary");
    assert.match(p.host.querySelector(".itl-ep-card.is-form .itl-ep-field-err").textContent, /artıq istifadə olunur/);
    type(f[0], "105"); type(f[1], "Anbar");
    click(p.host, ".itl-ep-card.is-form .is-primary");
    assert.equal(p.host.querySelector(".itl-ep-card.is-form"), null, "forma bağlandı");
    assert.ok(p.host.querySelector(".itl-ep-adm-banner.is-dirty"));
    assert.equal(lab.dev("pbx1").cfg.pbx.extensions.length, 2, "hələ tətbiq olunmayıb");
    click(p.host, ".itl-ep-adm-banner .is-primary");
    await sleep(1300);
    assert.deepEqual(lab.dev("pbx1").cfg.pbx.extensions.map(e => e.num), ["101", "102", "105"]);
    assert.ok(p.host.querySelector(".itl-ep-adm-banner.is-ok"));
    p.handle.dispose();

    const a = open("ap1", "apadmin");
    click(a.host, ".itl-ep-sechead .itl-ep-btn");
    const g = a.host.querySelectorAll(".itl-ep-card.is-form input");
    type(g[0], "Ofis-WiFi"); type(g[1], "qisa");
    click(a.host, ".itl-ep-card.is-form .is-primary");
    assert.match(a.host.querySelector(".itl-ep-card.is-form .has-error .itl-ep-field-err").textContent, /8–63/);
    type(g[1], "parol1234");
    click(a.host, ".itl-ep-card.is-form .is-primary");
    assert.deepEqual(lab.dev("ap1").cfg.ssids.map(s => [s.name, s.security, s.psk]), [["Ofis-WiFi", "wpa2", "parol1234"]]);
    assert.match(a.host.querySelector(".itl-ep-ssids").textContent, /Ofis-WiFi/);
    a.handle.dispose();

    const r = open("prn1", "printer");
    click(r.host, ".itl-ep-prn-top .is-primary");
    assert.equal(lab.dev("prn1").cfg.jobs.length, 1);
    assert.ok(toasts.some(([text]) => /Sınaq səhifəsi/.test(text)));
    r.handle.refresh();
    assert.match(r.host.querySelector(".itl-ep-prn-jobs").textContent, /Sınaq səhifəsi/);
    r.handle.dispose();
});
