// SERVER UI — «vHost» tabı: hipervizorun veb-müştərisi (saxta brauzerdə). Host resursları, virtual maşınlar (yarat,
// işə sal, konsol, ISO, snapshot), virtual kommutatorlar və VLAN-lı port qrupları, datastore.
import {h, clear, disposer} from "../dom.js";
import {browserFrame, embedFrame, led, badge, meter, field, choice, btn, section, kv, fmtGB, simTime} from "./kit.js";
import {createScreen} from "./screen_view.js";

const logged = new WeakMap();
const NAV = [["host", "Host"], ["vms", "Virtual maşınlar"], ["net", "Şəbəkə"], ["store", "Saxlama"]];
const VM_STATE = {off: "Sönülü", post: "POST", setup: "BIOS", "no-boot": "ƏS yoxdur", installer: "Quraşdırıcı", booting: "Yüklənir", running: "İşləyir", panic: "Xəta"};
const num = v => Number(String(v).replace(",", "."));

export function renderVhost(ui, container, dev, opts = {}) {
    const {lab} = ui, hostId = dev.id, S = lab.server;
    const d = disposer();
    const root = h("div", {class: "itl-srv-bmc itl-srv-hv"});
    container.append(root);
    let page = "host", mode = "", lastSig = "", view = null, consoleVm = null, form = null;
    const host = () => lab.dev(hostId);
    const isIn = () => logged.get(lab)?.has(hostId);
    const done = (res, okText) => { if (res?.ok) { if (okText) ui.toast?.(okText, "ok"); for (const w of res.warn || []) ui.toast?.(w, "warn"); } else ui.toast?.(res?.detail || "Əməliyyat alınmadı.", "err"); paint(true); return res; };
    const groups = () => (host().cfg.vswitches || []).flatMap(vs => vs.groups.filter(g => g.name !== "Management Network").map(g => ({v: g.name, label: `${g.name}${g.vlan ? ` (VLAN ${g.vlan})` : ""}`})));

    function vmForm() {
        const st = S.hv.stats(hostId);
        const name = field("Ad", {placeholder: "web-vm"}), cpu = field("vCPU", {value: "2", width: "90px"}), ram = field("RAM (GB)", {value: "4", width: "90px"}), disk = field("Disk (GB)", {value: "40", width: "90px"});
        const grp = choice("Şəbəkə (port qrupu)", groups(), groups()[0]?.v);
        const iso = choice("CD/DVD (ISO)", [{v: null, label: "Boş"}, ...S.bmc.isos().filter(x => x.key !== "vhost-8").map(x => ({v: x.key, label: x.title}))], "linux-server-24");
        return section("Yeni virtual maşın", h("p", {class: "itl-srv-muted"}, `Host: ${st.cpu.logical} məntiqi nüvə, ${st.ram.totalGB - st.ram.reserveGB} GB istifadə edilə bilən RAM, datastore-da ${fmtGB(st.ds.freeGB)} boş yer.`),
            h("div", {class: "itl-srv-form"}, name.el, cpu.el, ram.el, disk.el), grp.el, iso.el,
            h("div", {class: "itl-srv-row"}, btn("Yarat", () => {
                const r = S.vm.create(hostId, {name: name.value(), vcpu: num(cpu.value()), ramGB: num(ram.value()), diskGB: num(disk.value()), group: grp.value(), iso: iso.value()});
                if (!r.ok) { const f = {"bad-name": name, "name-exists": name, "vcpu-limit": cpu, "bad-vcpu": cpu, "ram-limit": ram, "bad-ram": ram, "disk-full": disk, "bad-disk": disk}[r.error]; f?.error(r.detail); ui.toast?.(r.detail, "err"); return; }
                form = null; ui.flag?.("vm-create"); done(r, `«${r.vm.name}» yaradıldı.`);
            }, "primary"), btn("Ləğv et", () => { form = null; paint(true); })));
    }

    function vmCard(vm) {
        const st = vm.os?.state || "off", on = vm.power.on && st !== "off";
        const snaps = S.vm.snapshots(vm.id);
        const net = vm.ports[0];
        return h("div", {class: ["itl-srv-vm", on && "is-on"]},
            h("div", {class: "itl-srv-row"}, led(on ? (st === "running" ? "ok" : st === "no-boot" || st === "panic" ? "err" : "busy") : "off", VM_STATE[st]), h("b", null, vm.name), badge(VM_STATE[st] || st, on ? (st === "running" ? "ok" : "warn") : ""),
                h("span", {class: "itl-srv-muted"}, `${vm.hw.cpu.cores} vCPU · ${String(vm.hw.ramGB).replace(".", ",")} GB RAM · ${fmtGB(vm.hw.raid.arrays[0]?.sizeGB || 0)} disk`)),
            kv([["Şəbəkə", `${net.vnet?.group || "—"}${net.l3?.ip ? ` · ${net.l3.ip}/${net.l3.mask}` : ""}`], ["ISO", vm.hw.media ? S.isos[vm.hw.media]?.title : "boş"], vm.os?.hostname && ["Hostname", vm.os.hostname]]),
            h("div", {class: "itl-srv-row"},
                on ? btn("Söndür", () => done(S.vm.stop(vm.id))) : btn("İşə sal", () => done(S.vm.start(vm.id)), "primary"),
                btn("Reset", () => done(S.vm.reset(vm.id)), "", {disabled: !on}),
                btn("Konsol", () => { consoleVm = vm.id; ui.flag?.("vm-console"); paint(true); }),
                btn(vm.hw.media ? "ISO-nu çıxar" : "ISO qoş", () => done(S.vm.mount(vm.id, vm.hw.media ? null : "linux-server-24"))),
                btn("Snapshot", () => done(S.vm.snapshot(vm.id, `snapshot ${snaps.length + 1}`), "Snapshot götürüldü.")),
                btn("Sil", async () => { if (!ui.confirm || await ui.confirm(`«${vm.name}» virtual maşını və diski silinsin?`)) done(S.vm.delete(vm.id), "VM silindi."); }, "ghost", {disabled: on})),
            choice("Port qrupu", groups(), net.vnet?.group, v => done(S.vm.set(vm.id, {group: v}))).el,
            snaps.length ? h("ul", {class: "itl-srv-snaps"}, snaps.map(s => h("li", null, h("span", null, `${s.name} · ${simTime(s.t)}`), btn("Qaytar", () => done(S.vm.revert(vm.id, s.id), "VM snapshot vəziyyətinə qaytarıldı.")), btn("Sil", () => done(S.vm.removeSnapshot(vm.id, s.id)), "ghost")))) : null);
    }

    const PAGES = {
        host() {
            const st = S.hv.stats(hostId), o = host().os, m = o.hv.mgmt;
            return h("div", {class: "itl-srv-grid"},
                section("Resurslar", meter("vCPU (ayrılmış / məntiqi nüvə)", st.cpu.alloc, st.cpu.logical * S.hypervisor.overcommit, `${st.cpu.alloc} / ${st.cpu.logical}`, st.cpu.alloc > st.cpu.logical ? "warn" : ""),
                    meter("RAM (işləyən VM-lər)", st.ram.runningGB + st.ram.reserveGB, st.ram.totalGB, `${st.ram.runningGB + st.ram.reserveGB} / ${st.ram.totalGB} GB`),
                    meter(`Datastore «${st.ds.name}»`, st.ds.usedGB, st.ds.sizeGB, `${fmtGB(st.ds.usedGB)} / ${fmtGB(st.ds.sizeGB)}`),
                    st.ram.allocGB > st.ram.totalGB - st.ram.reserveGB ? h("div", {class: "itl-srv-alert is-warn"}, `RAM overcommit: VM-lərə ${st.ram.allocGB} GB ayrılıb, host isə ${st.ram.totalGB - st.ram.reserveGB} GB verə bilir — hamısı eyni vaxtda işləyə bilməz.`) : null),
                section("Host", kv([["Hipervizor", `${S.hypervisor.name} ${o.version}`], ["Hostname", o.hostname], ["İdarəetmə ünvanı", `${m.ip}/${m.mask} (${m.dhcp ? "DHCP" : "statik"})`], ["İdarəetmə adapteri", `${m.port}${m.vlan ? ` · VLAN ${m.vlan}` : ""}`],
                    ["Virtual maşınlar", `${st.vms} (işləyən: ${st.running})`], ["SSH", o.hv.ssh ? "Aktivdir" : "Söndürülüb"]])));
        },
        vms() {
            const vms = S.vm.list(hostId);
            return h("div", {class: "itl-srv-grid"}, h("div", {class: "itl-srv-row"}, btn("Yeni VM", () => { form = "vm"; paint(true); }, "primary", {disabled: form === "vm"})),
                form === "vm" ? vmForm() : null,
                vms.length ? vms.map(vmCard) : h("p", {class: "itl-srv-muted"}, "Hələ virtual maşın yoxdur. «Yeni VM» ilə yaradın, ISO qoşub konsoldan əməliyyat sistemini quraşdırın."));
        },
        net() {
            const nicIds = host().ports.filter(p => p.l3 && p.role !== "bmc").map(p => p.id);
            const vsName = field("Kommutatorun adı", {placeholder: "vSwitch1"});
            const up = choice("Uplink (fiziki adapter)", [{v: null, label: "Yoxdur (daxili)"}, ...nicIds.map(v => ({v, label: v}))], null);
            return h("div", {class: "itl-srv-grid"},
                ...host().cfg.vswitches.map(vs => {
                    const gName = field("Port qrupu", {placeholder: "Serverlər", width: "180px"}), gVlan = field("VLAN ID", {value: "0", width: "90px", hint: "0 = teqsiz"});
                    return section(vs.name, h("div", {class: "itl-srv-row"}, h("span", {class: "itl-srv-muted"}, "Uplink:"), vs.uplinks.length ? vs.uplinks.map(u => badge(u, "ok")) : badge("yoxdur — yalnız host daxilində"),
                        btn("Kommutatoru sil", () => done(S.vswitch.remove(hostId, vs.id)), "ghost")),
                    h("ul", {class: "itl-srv-snaps"}, vs.groups.map(g => h("li", null, h("span", null, h("b", null, g.name), ` · ${g.vlan ? `VLAN ${g.vlan}` : "teqsiz"} · ${S.vm.list(hostId).filter(v => v.ports[0].vnet?.group === g.name).length} VM`),
                        g.name === "Management Network" ? null : btn("Sil", () => done(S.vswitch.removeGroup(hostId, vs.id, g.name)), "ghost")))),
                    h("div", {class: "itl-srv-form"}, gName.el, gVlan.el, h("div", {class: "itl-srv-form-btn"}, btn("Port qrupu əlavə et", () => { const r = S.vswitch.addGroup(hostId, vs.id, {name: gName.value(), vlan: num(gVlan.value())}); if (!r.ok) { (r.error === "bad-vlan" ? gVlan : gName).error(r.detail); ui.toast?.(r.detail, "err"); } else done(r, "Port qrupu əlavə olundu."); }))));
                }),
                section("Yeni virtual kommutator", h("div", {class: "itl-srv-form"}, vsName.el), up.el,
                    h("div", {class: "itl-srv-row"}, btn("Yarat", () => { const r = S.vswitch.create(hostId, {name: vsName.value(), uplinks: up.value() ? [up.value()] : []}); if (!r.ok) { vsName.error(r.detail); ui.toast?.(r.detail, "err"); } else done(r, "Virtual kommutator yaradıldı."); }, "primary")),
                    h("p", {class: "itl-srv-muted"}, "Port qrupunun VLAN ID-si VM trafikinə teq qoyur; uplink qoşulan fiziki kommutator portu trunk olmalı və həmin VLAN-ı buraxmalıdır.")));
        },
        store() {
            const st = S.hv.stats(hostId);
            return h("div", {class: "itl-srv-grid"}, section(`Datastore «${st.ds.name}»`, meter("İstifadə", st.ds.usedGB, st.ds.sizeGB, `${fmtGB(st.ds.usedGB)} / ${fmtGB(st.ds.sizeGB)}`),
                h("table", {class: "itl-srv-tbl"}, h("thead", null, h("tr", null, ["Virtual disk", "Ölçü"].map(x => h("th", null, x)))), h("tbody", null, S.vm.list(hostId).map(v => h("tr", null, h("td", {class: "itl-mono"}, `${v.name}/${v.name}.vdisk`), h("td", null, fmtGB(v.hw.raid.arrays[0]?.sizeGB || 0))))))),
                section("ISO kitabxanası", h("ul", {class: "itl-srv-snaps"}, S.bmc.isos().filter(x => x.key !== "vhost-8").map(x => h("li", null, h("span", null, h("b", null, x.title), ` · ${x.file}`))))));
        },
    };

    function loginPage() {
        const p = field("Parol", {type: "password"});
        const msg = h("p", {class: "itl-srv-login-msg", role: "alert"});
        return h("form", {class: "itl-srv-login", onSubmit(evt) {
            evt.preventDefault();
            if (p.input.value !== host().os.users[0]?.pass) { msg.textContent = "Parol səhvdir."; p.input.value = ""; return; }
            if (!logged.has(lab)) logged.set(lab, new Set());
            logged.get(lab).add(hostId); ui.flag?.("vhost"); paint(true);
        }}, h("div", {class: "itl-srv-login-logo is-hv"}, h("b", null, "vHost"), h("span", null, "Host Client")), kv([["İstifadəçi", "root"]]), p.el, msg, h("button", {type: "submit", class: "itl-btn is-primary"}, "Daxil ol"),
            h("p", {class: "itl-srv-muted"}, "Parol hipervizor quraşdırılarkən təyin edilən root paroludur."));
    }

    function paint(force) {
        const cur = host();
        const running = cur && S.hv.running(hostId);
        const ip = running ? cur.os.hv.mgmt.ip : "";
        const want = !running ? "down" : !ip ? "noip" : !isIn() ? "login" : consoleVm && lab.dev(consoleVm) ? `console:${consoleVm}` : `app:${page}:${form || ""}`;
        const sig = running ? JSON.stringify([cur.cfg.vswitches, cur.os.hv.mgmt, S.vm.list(hostId).map(v => [v.id, v.name, v.power.on, v.os?.state, v.os?.hostname, v.hw.cpu.cores, v.hw.ramGB, v.hw.media, v.ports[0].vnet, v.ports[0].l3, S.vm.snapshots(v.id).length])]) : "";
        if (!force && want === mode) {
            if (view?.refresh) { view.refresh(); return; }
            if (sig === lastSig) return;
            if (root.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
        }
        if (view?.dispose) view.dispose();
        view = null; mode = want; lastSig = sig;
        clear(root);
        const frame = opts.embed ? embedFrame() : browserFrame({url: `https:${"//"}${ip || "0.0.0.0"}/ui/${want.startsWith("app") ? `#/${page}` : ""}`, secure: false, title: "Özüimzalı sertifikat", onReload: () => paint(true)});
        root.append(frame.el);
        if (want === "down" || want === "noip") {
            frame.body.append(h("div", {class: "itl-srv-neterr"}, h("b", null, "Bu sayta daxil olmaq mümkün deyil"), h("span", {class: "itl-mono"}, "ERR_ADDRESS_UNREACHABLE"),
                h("p", null, want === "down" ? "Hipervizor işləmir. «Ekran» tabında hostun vəziyyətinə baxın." : "Hostun idarəetmə ünvanı yoxdur. «Ekran» tabında F2 → Configure Management Network ilə statik IP verin (və ya idarəetmə şəbəkəsində DHCP qurun).")));
            return;
        }
        if (want === "login") { frame.body.append(loginPage()); return; }
        const content = h("div", {class: "itl-srv-app-main"});
        const nav = h("nav", {class: "itl-srv-app-nav", "aria-label": "vHost bölmələri"}, NAV.map(([id, label]) => h("button", {type: "button", class: ["itl-srv-nav", id === page && !consoleVm && "is-on"], onClick: () => { page = id; consoleVm = null; form = null; paint(true); }}, label)),
            h("button", {type: "button", class: "itl-srv-nav is-out", onClick: () => { logged.get(lab)?.delete(hostId); paint(true); }}, "Çıxış"));
        const st = S.hv.stats(hostId);
        frame.body.append(h("div", {class: "itl-srv-app"}, h("header", {class: "itl-srv-app-top is-hv"}, h("b", null, "vHost"), h("span", null, cur.os.hostname), h("span", {class: "itl-srv-app-gap"}), h("span", null, `${st.running} / ${st.vms} VM işləyir`)),
            h("div", {class: "itl-srv-app-body"}, nav, content)));
        if (want.startsWith("console:")) {
            const vm = lab.dev(consoleVm);
            content.append(h("div", {class: "itl-srv-row"}, btn("← Virtual maşınlar", () => { consoleVm = null; page = "vms"; paint(true); }), h("b", null, `${vm.name} — konsol`),
                btn(vm.hw.media ? `ISO-nu çıxar (${S.isos[vm.hw.media]?.title})` : "Linux ISO qoş", () => { S.vm.mount(vm.id, vm.hw.media ? null : "linux-server-24"); paint(true); })));
            view = createScreen(ui, content, consoleVm, {compact: true});
        } else content.append(PAGES[page]());
    }

    paint(true);
    return {refresh: () => paint(false), dispose() { if (view?.dispose) view.dispose(); d.dispose(); root.remove(); }};
}
