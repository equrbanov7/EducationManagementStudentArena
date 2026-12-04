// İT laboratoriyası — iş masası tətbiqi «Brauzer»: ünvan sətri, geri/irəli/yenilə, yüklənmə göstəricisi.
// Sorğu `lab.pc.http()` ilə laboratoriya şəbəkəsində hesablanır (DNS → TCP → səhifə modeli); real internet YOXDUR.
import {h, clear} from "../dom.js";
import {ico} from "./widgets.js";
import {renderResult, renderStart} from "./pages.js";

const SLOW = new Set(["ERR_CONNECTION_TIMED_OUT", "DNS_PROBE_FINISHED_NO_INTERNET", "ERR_ADDRESS_UNREACHABLE"]);

export function browserApp(ui, dev, {home = ""} = {}) {
    return {
        id: "web", title: "Brauzer", icon: "globe", w: 720, h: 440,
        render(body, win) {
            const {lab} = ui;
            const stack = [];
            let index = -1, timer = null, current = null, handle = null, loading = false;

            const iconBtn = (name, label, fn) => h("button", {type: "button", class: "itl-ep-br-btn", "aria-label": label, title: label, onClick: fn}, ico(name, {size: 17}));
            const backBtn = iconBtn("back", "Geri", () => step(-1));
            const fwdBtn = iconBtn("fwd", "İrəli", () => step(1));
            const reloadBtn = iconBtn("reload", "Yenidən yüklə", () => reload());
            const homeBtn = iconBtn("home", "Başlanğıc səhifə", () => go(""));
            const lock = h("span", {class: "itl-ep-br-lock", "aria-hidden": "true"});
            const input = h("input", {class: "itl-ep-br-url", type: "text", inputmode: "url", spellcheck: "false", autocomplete: "off", placeholder: "Ünvan yazın: intranet.lab və ya 192.168.10.1",
                "aria-label": "Ünvan sətri",
                onKeydown: ev => { if (ev.key === "Enter") { ev.preventDefault(); go(input.value); } else if (ev.key === "Escape" && current) { ev.preventDefault(); ev.stopPropagation(); input.value = current.href || ""; } },
                onFocus: () => input.select()});
            const bar = h("div", {class: "itl-ep-br-progress is-idle"}, h("span", {}));
            const tabTitle = h("span", {class: "itl-ep-br-tabtitle"}, "Yeni vərəq");
            const view = h("div", {class: "itl-ep-br-view", tabindex: "0", "aria-live": "polite"});
            const status = h("div", {class: "itl-ep-br-status"});
            body.append(h("div", {class: "itl-ep-br"},
                h("div", {class: "itl-ep-br-tabs"}, h("span", {class: "itl-ep-br-tab"}, ico("globe", {size: 14}), tabTitle)),
                h("div", {class: "itl-ep-br-bar"}, backBtn, fwdBtn, reloadBtn, homeBtn, h("div", {class: "itl-ep-br-urlbox"}, lock, input)),
                bar, view, status));

            const nav = {go: url => go(url), reload: () => reload(), back: () => step(-1)};

            function tiles() {
                const info = lab.pc?.status(dev.id);
                const out = [];
                const gw = info?.active?.gateway;
                if (gw) out.push({href: gw, text: "Şlüz", sub: gw});
                for (const entry of dev.cfg?.bookmarks || []) out.push(typeof entry === "string" ? {href: entry} : entry);
                for (const item of stack) if (item.ok && !out.some(t => t.href === item.href)) out.push({href: item.href, text: item.title, sub: item.href});
                return out.slice(0, 6);
            }

            function show(res) {
                try { handle?.dispose?.(); } catch (err) { console.error(err); }
                handle = null;
                current = res ? {href: res.url?.href || input.value, ok: !!res.ok} : null;
                clear(view);
                clear(lock);
                view.scrollTop = 0;
                if (!res) {
                    renderStart(view, {nav, tiles: tiles()});
                    tabTitle.textContent = "Yeni vərəq";
                    input.value = "";
                    status.textContent = "";
                } else {
                    handle = renderResult(ui, view, res, nav);
                    const title = res.ok ? res.page.title : res.url?.host || "Xəta";
                    tabTitle.textContent = title;
                    input.value = res.url?.href || input.value;
                    lock.append(ico(res.ok && res.secure ? "lock" : res.ok ? "unlock" : "warn", {size: 14}));
                    lock.title = res.ok ? (res.secure ? "Bağlantı şifrələnib (HTTPS)" : "Bağlantı şifrələnməyib (HTTP)") : "Səhifə açılmadı";
                    status.textContent = res.ok ? `Hazırdır · ${res.ip}:${res.url.port}` : res.code;
                    if (res.ok) ui.flag?.("pc:browser");
                }
                win.setTitle(res ? `${tabTitle.textContent} — Brauzer` : "Brauzer");
                backBtn.disabled = index <= 0;
                fwdBtn.disabled = index >= stack.length - 1;
            }

            function load(address, {push = true} = {}) {
                if (timer) clearTimeout(timer);
                const text = String(address || "").trim();
                if (!text) {
                    if (push) { stack.splice(index + 1); stack.push({href: "", ok: true, title: "Yeni vərəq"}); index = stack.length - 1; }
                    loading = false; bar.classList.add("is-idle");
                    show(null);
                    return;
                }
                input.value = text;
                loading = true;
                bar.classList.remove("is-idle");
                bar.classList.remove("is-slow");
                status.textContent = `${text} gözlənilir…`;
                const res = lab.pc ? lab.pc.http(dev.id, text) : {ok: false, code: "ERR_INTERNET_DISCONNECTED", title: "Şəbəkə modulu yoxdur", text: "", tips: []};
                const slow = !res.ok && SLOW.has(res.code);
                if (slow) bar.classList.add("is-slow");
                timer = setTimeout(() => {
                    timer = null; loading = false; bar.classList.add("is-idle");
                    if (push) { stack.splice(index + 1); stack.push({href: res.url?.href || text, ok: res.ok, title: res.ok ? res.page.title : text}); index = stack.length - 1; }
                    show(res);
                }, slow ? 1900 : 420);
            }
            function go(address) { load(address, {push: true}); }
            function reload() { const cur = stack[index]; load(cur ? cur.href : input.value, {push: false}); }
            function step(delta) {
                const next = index + delta;
                if (next < 0 || next >= stack.length) return;
                index = next;
                load(stack[index].href, {push: false});
            }

            go(home);
            return {
                refresh() { if (!loading) { try { handle?.refresh?.(); } catch (err) { console.error(err); } } },
                focus: () => input.focus(),
                dispose() { if (timer) clearTimeout(timer); try { handle?.dispose?.(); } catch (err) { console.error(err); } },
                go,
            };
        },
    };
}
