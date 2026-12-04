// SERVER UI — «BMC» tabı: zolaqdankənar idarəetmə veb-interfeysi saxta brauzer çərçivəsində. Server sönülü olsa da
// (növbətçi qida varsa) işləyir. Əlçatmazdırsa brauzerin səhv səhifəsi səbəbi izah edir (qida / kabel / IP).
import {h, clear, disposer} from "../dom.js";
import {browserFrame, embedFrame, led, badge, meter, field, choice, btn, section, kv, fmtGB, simTime} from "./kit.js";
import {createScreen} from "./screen_view.js";

const logged = new WeakMap();          // lab → Set(devId) — pəncərə bağlanıb açılanda giriş qalsın
const SEV = {ok: "ok", warn: "warn", crit: "err", info: "ok"};
const HEALTH_AZ = {ok: "Sağlamdır", warn: "Xəbərdarlıq", crit: "Kritik"};
const STATE_AZ = {off: "Sönülüdür", post: "POST", setup: "BIOS/RAID utiliti", "no-boot": "Yüklənə bilmir", installer: "Quraşdırıcı", booting: "Yüklənir", running: "İşləyir", panic: "Kernel panic"};
const BOOT_AZ = {cd: "Virtual CD/DVD", disk: "Sərt disk", pxe: "Şəbəkə (PXE)", bios: "BIOS quraşdırması"};
const NAV = [["overview", "İcmal"], ["sensors", "Sensorlar"], ["power", "Qida"], ["media", "Virtual media"], ["console", "Uzaq konsol"], ["storage", "Saxlama"], ["sel", "Hadisə jurnalı"], ["net", "Şəbəkə"], ["user", "Parol"]];

/** opts.embed — PC brauzerinin içində (ui.pages): öz brauzer çərçivəsi çəkilmir, əlçatanlığı brauzer özü yoxlayıb. */
export function renderBmc(ui, container, dev, opts = {}) {
    const {lab} = ui, devId = dev.id, S = lab.server;
    const d = disposer();
    const host = h("div", {class: "itl-srv-bmc"});
    container.append(host);
    let page = "overview", view = null, mode = "", lastSig = "";
    const isIn = () => logged.get(lab)?.has(devId);
    const info = () => S.bmc.info(devId);
    const act = (res, okText) => { if (res?.ok) { if (okText) ui.toast?.(okText, "ok"); } else ui.toast?.(res?.detail || "Əməliyyat alınmadı.", "err"); paint(true); return res; };

    const PAGES = {
        overview(i) {
            const warn = i.defaultCreds ? h("div", {class: "itl-srv-alert is-warn", role: "alert"}, h("b", null, "Standart parol dəyişdirilməyib."), " admin / admin bütün dünyaya məlumdur — «Parol» bölməsində dəyişin.") : null;
            return h("div", {class: "itl-srv-grid"}, warn,
                section("Sistemin sağlamlığı", h("div", {class: "itl-srv-health"}, led(SEV[i.health.level], HEALTH_AZ[i.health.level]), h("b", null, HEALTH_AZ[i.health.level])),
                    i.health.issues.length ? h("ul", {class: "itl-srv-issues"}, i.health.issues.map(x => h("li", {class: `is-${SEV[x.sev]}`}, x.text))) : h("p", {class: "itl-srv-muted"}, "Aktiv nasazlıq yoxdur.")),
                section("Server", kv([["Model", i.model], ["Seriya nömrəsi", i.serial], ["BMC proqram təminatı", i.firmware], ["Prosessor", i.cpu], ["Yaddaş", `${i.ramGB} GB`],
                    ["Virtualizasiya (VT)", i.vt ? "Aktivdir" : "Söndürülüb (BIOS)"], ["Qida", STATE_AZ[i.power.state] || i.power.state], ["Əməliyyat sistemi", i.os ? `${i.os}${i.hostname ? ` — ${i.hostname}` : ""}` : "—"]])),
                section("Sürətli əməliyyatlar", h("div", {class: "itl-srv-row"}, btn(i.power.on ? "Söndür" : "Yandır", () => act(S.bmc.power(devId, i.power.on ? "off" : "on")), i.power.on ? "" : "primary"),
                    btn("Uzaq konsol", () => go("console")), btn("Virtual media", () => go("media")))));
        },
        sensors(i) {
            return section("Sensorlar", h("table", {class: "itl-srv-tbl"}, h("thead", null, h("tr", null, ["", "Sensor", "Dəyər", "Vəziyyət"].map(x => h("th", null, x)))),
                h("tbody", null, i.sensors.map(x => h("tr", null, h("td", null, led(SEV[x.status], x.status)), h("td", null, x.name), h("td", {class: "itl-mono"}, `${x.value}${x.unit ? " " + x.unit : ""}`), h("td", null, x.status === "ok" ? "Normal" : x.status === "warn" ? "Xəbərdarlıq" : "Kritik"))))),
                h("p", {class: "itl-srv-muted"}, "Giriş havasının temperaturu rəfin soyudulmasından asılıdır; server sönülü olanda ventilyatorlar dayanır, BMC isə işləyir."));
        },
        power(i) {
            return h("div", {class: "itl-srv-grid"},
                section("Qida idarəsi", h("div", {class: "itl-srv-health"}, led(i.power.on ? "ok" : "standby", ""), h("b", null, i.power.on ? `Server yanılıdır — ${STATE_AZ[i.power.state]}` : "Server sönülüdür (növbətçi qida var)")),
                    h("div", {class: "itl-srv-row"}, btn("Yandır", () => act(S.bmc.power(devId, "on"), "Server yandırıldı."), "primary", {disabled: i.power.on}), btn("Söndür", () => act(S.bmc.power(devId, "off"), "Server söndürüldü."), "", {disabled: !i.power.on}),
                        btn("Sıfırla (reset)", () => act(S.bmc.power(devId, "reset"), "Server sıfırlandı."), "", {disabled: !i.power.on}))),
                section("Növbəti yüklənmə (birdəfəlik)", choice("Qurğu", [{v: null, label: "BIOS sırası ilə"}, ...Object.entries(BOOT_AZ).map(([v, label]) => ({v, label}))], i.bootOnce, v => act(S.bmc.bootOnce(devId, v))).el,
                    h("p", {class: "itl-srv-muted"}, `BIOS-dakı sıra: ${i.bootOrder.filter(x => x !== "none").map(x => BOOT_AZ[x]).join(" → ") || "bütün qurğular söndürülüb"}. Birdəfəlik seçim yalnız növbəti yüklənməyə təsir edir.`)));
        },
        media(i) {
            return section("Virtual media (CD/DVD)", h("p", {class: "itl-srv-muted"}, "ISO obrazı serverə virtual CD/DVD kimi qoşulur. Quraşdırma bitəndən sonra obrazı çıxarmağı unutmayın — əks halda CD sırada birincidirsə server yenə quraşdırıcını yükləyəcək."),
                h("div", {class: "itl-srv-cards"}, S.bmc.isos().map(iso => h("div", {class: ["itl-srv-card", i.media === iso.key && "is-on"]},
                    h("b", null, iso.title), h("span", {class: "itl-mono itl-srv-muted"}, `${iso.file} · ${String(Math.round(iso.sizeMB / 102.4) / 10).replace(".", ",")} GB`),
                    i.media === iso.key ? btn("Çıxar (eject)", () => act(S.bmc.eject(devId), "Obraz çıxarıldı.")) : btn("Qoş (mount)", () => act(S.bmc.mount(devId, iso.key), `${iso.title} qoşuldu.`), "primary")))),
                h("p", {class: "itl-srv-muted"}, i.media ? "Obraz qoşulub. Yüklənmək üçün serveri sıfırlayın (Qida → Sıfırla)." : "Heç bir obraz qoşulmayıb."));
        },
        storage(i) {
            return h("div", {class: "itl-srv-grid"},
                section("Fiziki disklər", h("table", {class: "itl-srv-tbl"}, h("thead", null, h("tr", null, ["", "Yuva", "Disk", "Rol"].map(x => h("th", null, x)))),
                    h("tbody", null, i.disks.map(b => h("tr", null, h("td", null, led(b.role.state === "online" || b.role.state === "spare" || b.role.state === "free" ? "ok" : b.role.state === "rebuild" ? "busy" : b.role.state === "empty" ? "off" : "err", b.role.state)),
                        h("td", null, `Yuva ${b.slot}`), h("td", null, b.disk ? `${fmtGB(b.disk.sizeGB)} ${b.disk.type.toUpperCase()}` : "boş"), h("td", {class: "itl-mono"}, b.role.label)))))),
                section("Virtual disklər (RAID)", i.arrays.length ? i.arrays.map(a => h("div", {class: "itl-srv-vd"}, h("div", {class: "itl-srv-row"}, h("b", null, a.name), badge(a.level), badge(fmtGB(a.sizeGB)),
                    badge(a.state === "optimal" ? "Optimal" : a.state === "degraded" ? "Degraded" : a.state === "rebuilding" ? "Rebuild" : "Failed", a.state === "optimal" ? "ok" : a.state === "failed" ? "err" : "warn"), h("span", {class: "itl-srv-muted"}, `yuvalar: ${a.disks.join(", ")}`)),
                    a.state === "rebuilding" ? meter("Bərpa (rebuild)", a.progress, 100, `${Math.floor(a.progress)} %`) : null)) : h("p", {class: "itl-srv-muted"}, "Massiv yaradılmayıb. RAID utiliti: POST zamanı F10 (Uzaq konsol)."),
                h("p", {class: "itl-srv-muted"}, "Xarab diski «Fiziki» tabından çıxarıb yenisini taxın — rebuild özü başlayacaq.")));
        },
        sel(i) {
            return section("Sistem hadisə jurnalı (SEL)", h("div", {class: "itl-srv-row"}, btn("Jurnalı təmizlə", () => act(S.bmc.clearSel(devId)))),
                h("table", {class: "itl-srv-tbl is-log"}, h("thead", null, h("tr", null, ["", "Vaxt", "Hadisə"].map(x => h("th", null, x)))),
                    h("tbody", null, i.sel.length ? i.sel.map(e => h("tr", null, h("td", null, led(SEV[e.sev] || "ok", e.sev)), h("td", {class: "itl-mono"}, simTime(e.t)), h("td", {class: "itl-selectable"}, e.text))) : h("tr", null, h("td", {colspan: "3", class: "itl-srv-muted"}, "Qeyd yoxdur.")))));
        },
        net(i) {
            const ip = field("IPv4 ünvanı", {value: i.ip, mono: true, placeholder: "10.10.99.21"}), mask = field("Alt şəbəkə maskası", {value: i.mask ? maskText(i.mask) : "", mono: true, placeholder: "255.255.255.0"}), gw = field("Şlüz", {value: i.gateway, mono: true, placeholder: "10.10.99.1"});
            return section("BMC şəbəkə tənzimləmələri", kv([["MAC ünvanı", i.mac], ["Cari ünvan", i.ip ? `${i.ip}/${i.mask}` : "təyin edilməyib"]]),
                h("div", {class: "itl-srv-form"}, ip.el, mask.el, gw.el),
                h("div", {class: "itl-srv-row"}, btn("Yadda saxla", () => { const r = S.bmc.setNetwork(devId, {dhcp: false, ip: ip.value(), mask: mask.value(), gateway: gw.value()}); if (!r.ok) { ip.error(r.error === "bad-ip" ? r.detail : ""); mask.error(r.error === "bad-mask" ? r.detail : ""); gw.error(r.error === "bad-gateway" ? r.detail : ""); ui.toast?.(r.detail, "err"); } else { ui.toast?.("BMC ünvanı dəyişdirildi.", "ok"); paint(true); } }, "primary")),
                h("p", {class: "itl-srv-muted"}, "Ünvanı dəyişəndə brauzer yeni ünvana keçməlidir. BMC adətən ayrıca idarəetmə VLAN-ında saxlanır və internetə açılmır."));
        },
        user(i) {
            const p1 = field("Yeni parol", {type: "password"}), p2 = field("Yeni parol (təkrar)", {type: "password"});
            return section(`İstifadəçi: ${i.user}`, i.defaultCreds ? h("div", {class: "itl-srv-alert is-warn"}, "Hazırda standart parol işlədilir.") : h("div", {class: "itl-srv-alert is-ok"}, "Parol dəyişdirilib."),
                h("div", {class: "itl-srv-form"}, p1.el, p2.el),
                h("div", {class: "itl-srv-row"}, btn("Parolu dəyiş", () => { if (p1.input.value !== p2.input.value) { p2.error("Parollar eyni deyil."); return; } const r = S.bmc.setPassword(devId, p1.input.value); if (!r.ok) p1.error(r.detail); else { ui.toast?.("BMC parolu dəyişdirildi.", "ok"); paint(true); } }, "primary")));
        },
    };
    const maskText = p => { const n = p <= 0 ? 0 : (0xffffffff << (32 - p)) >>> 0; return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join("."); };

    function go(next) { page = next; paint(true); }

    function loginPage(i) {
        const u = field("İstifadəçi adı", {value: "", placeholder: "admin"}), p = field("Parol", {type: "password"});
        const msg = h("p", {class: "itl-srv-login-msg", role: "alert"});
        const submit = () => {
            if (!S.bmc.login(devId, u.value(), p.input.value)) { msg.textContent = "İstifadəçi adı və ya parol səhvdir."; p.input.value = ""; return; }
            if (!logged.has(lab)) logged.set(lab, new Set());
            logged.get(lab).add(devId);
            ui.flag?.("bmc");
            paint(true);
        };
        const form = h("form", {class: "itl-srv-login", onSubmit: evt => { evt.preventDefault(); submit(); }},
            h("div", {class: "itl-srv-login-logo"}, h("b", null, "BMC"), h("span", null, i.model)),
            u.el, p.el, msg, h("button", {type: "submit", class: "itl-btn is-primary"}, "Daxil ol"),
            i.defaultCreds ? h("p", {class: "itl-srv-muted"}, "Zavod etiketi: istifadəçi «admin», parol «admin».") : null);
        return form;
    }

    function errorPage(i) {
        return h("div", {class: "itl-srv-neterr"}, h("b", null, "Bu sayta daxil olmaq mümkün deyil"), h("span", {class: "itl-mono"}, i.reach.error === "no-ip" ? "ERR_ADDRESS_UNREACHABLE" : "ERR_CONNECTION_TIMED_OUT"),
            h("p", null, i.reach.detail), h("p", {class: "itl-srv-muted"}, "BMC serverin ayrıca «BMC» portundan işləyir: portu idarəetmə şəbəkəsinə qoşun və BIOS-da (POST zamanı F2 → BMC) ünvan verin."));
    }

    function paint(force) {
        const i = info();
        if (!i) { clear(host); host.append(h("div", {class: "itl-empty"}, "Bu cihazda BMC yoxdur.")); return; }
        const want = !i.reach.ok && !opts.embed ? "error" : !isIn() ? "login" : `app:${page}`;
        const sig = JSON.stringify(i, (k, v) => (k === "progress" && typeof v === "number" ? Math.floor(v) : v));
        if (!force && want === mode) {
            if (view?.refresh) { view.refresh(); return; }
            if (sig === lastSig) return;
            if (host.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;      // yazarkən formanı pozma
        }
        if (view?.dispose) view.dispose();
        view = null; mode = want; lastSig = sig;
        clear(host);
        const frame = opts.embed ? embedFrame() : browserFrame({url: `https:${"//"}${i.ip || "0.0.0.0"}/${want.startsWith("app") ? `#/${page}` : ""}`, secure: false, title: "Özüimzalı sertifikat", onReload: () => paint(true)});
        host.append(frame.el);
        if (want === "error") { frame.body.append(errorPage(i)); return; }
        if (want === "login") { frame.body.append(loginPage(i)); return; }
        const content = h("div", {class: "itl-srv-app-main"});
        const nav = h("nav", {class: "itl-srv-app-nav", "aria-label": "BMC bölmələri"}, NAV.map(([id, label]) => h("button", {type: "button", class: ["itl-srv-nav", id === page && "is-on"], "aria-current": id === page ? "page" : null, onClick: () => go(id)}, label)),
            h("button", {type: "button", class: "itl-srv-nav is-out", onClick: () => { logged.get(lab)?.delete(devId); paint(true); }}, "Çıxış"));
        frame.body.append(h("div", {class: "itl-srv-app"},
            h("header", {class: "itl-srv-app-top"}, h("b", null, "BMC"), h("span", null, i.model), h("span", {class: "itl-srv-app-gap"}), led(SEV[i.health.level], HEALTH_AZ[i.health.level]), h("span", null, HEALTH_AZ[i.health.level]), led(i.power.on ? "ok" : "standby", ""), h("span", null, i.power.on ? "Yanılıdır" : "Sönülüdür")),
            h("div", {class: "itl-srv-app-body"}, nav, content)));
        if (page === "console") {
            content.append(h("p", {class: "itl-srv-muted"}, "Uzaq konsol serverin monitorunu və klaviaturasını şəbəkə üzərindən verir — POST, BIOS və quraşdırıcı da görünür."));
            view = createScreen(ui, content, devId, {compact: true});
        } else content.append(PAGES[page](i));
    }

    paint(true);
    return {refresh: () => paint(false), dispose() { if (view?.dispose) view.dispose(); d.dispose(); host.remove(); }};
}
