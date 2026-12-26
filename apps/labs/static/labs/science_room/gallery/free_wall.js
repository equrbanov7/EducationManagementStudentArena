// «Sərbəst otaq»: hamının birlikdə rənglədiyi və yazdığı divar. İki alət var: rəng sıçrayışı və yazı (sərbəst xətt qəsdən yoxdur: şəkli söz süzgəci oxuya bilmir).
// Söz süzgəci, limit və kimin nəyi gördüyü serverdədir (apps/labs/exhibition/free_wall.py). Rəsm: free_wall_art.js.
import {el, segmented} from "../shared/dom.js";
import {confirmSheet, sheet} from "./forms.js";
import {COLORS, covers, drawBall, drawSplash, drawText, drawWall, H, hit, layoutText, LOOKS, SIZES, W} from "./free_wall_art.js";

const URL_ = "/labs/exhibitions/wall/", POLL_MS = 12000, TEXT_MAX = 80, FLY_MS = 420, DRIP_MS = 1300;
export const WARNING = "Burada hər hərəkətin müəllifi qeydə alınır. Söyüş, təhqir, siyasi və dini təhrik, şəxsi məlumat yazmaq olmaz.";
const RULES = [
    "Rəngi seçin və divara toxunun. Yazı üçün «Yazı yaz» alətini götürün.",
    "Yazınız dərhal hamıya görünür. Adınız başqalarına göstərilmir, amma moderator kimin nə yazdığını görür.",
    "Söyüş, təhqir, hədə, siyasi və dini təhrik yazmaq olmaz.",
    "Heç kimin telefonunu, ünvanını, FİN-ini, hesab adını yazmayın. Keçid (link) də olmaz.",
    "Xoşagəlməz yazı görsəniz, «Şikayət et» düyməsini basın.",
];
const STATES = {visible: "Divarda", reported: "Şikayətə görə gizlidir", hidden: "Moderator gizlədib", removed: "Müəllif silib", rejected: "Süzgəc buraxmayıb"};
const REASONS = {insult: "söyüş və ya təhqir", hate: "nifrət sözü", violence: "hədə, zorakılıq", care: "özünə zərər, kömək lazım ola bilər", link: "keçid", contact: "əlaqə məlumatı", personal: "şəxsi məlumat"};
const HINTS = {splash: "Rəng seçin və divara toxunun.", text: "Yazını daxil edin, sonra divarda yerini seçin.", look: "Yazıya toxunun: şikayət etmək və ya öz yazınızı silmək olar."};
const FILTERS = [["all", "Hamısı"], ["reported", "Şikayətli"], ["rejected", "Buraxılmayan"], ["hidden", "Gizlədilmiş"], ["care", "Diqqət"]];
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
export const weekName = (week, at) => { const [, m, d] = week.split("-").map(Number); return at === 0 ? "Bu həftə" : `${d} ${MONTHS[m - 1]} həftəsi`; };
const when = iso => { const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const clamp = v => Math.min(1, Math.max(0, v));
const canvas = cls => { const c = el(`canvas.${cls}`, {"aria-hidden": "true"}); c.width = W; c.height = H; return c; };
const paper = c => { try { return c.getContext("2d"); } catch { return null; } };

export function createFreeWall(host) {
    const {root, calm} = host;
    const button = el("button.gx-btn", {onclick: () => open(), hidden: !!host.hall()?.solemn, title: "Divarı rəngləyin və ya yazı yazın"}, "Sərbəst otaq");
    let agreed = !!host.saved?.wall?.rules, room = null, dead = false;

    function open() {
        if (room || dead) return;
        host.stopTour?.();
        room = build();
        if (!agreed) rules();
    }
    function rules() {
        sheet(root, "Sərbəst otağın qaydaları", (body, close) => {
            const go = el("button.gx-btn.is-primary", {onclick: () => { agreed = true; host.changed?.(); close(); room?.focus(); }}, "Qaydaları oxudum");
            body.append(el("ul.gx-fw-rules", {}, RULES.map(t => el("li", {}, t))), el("div.gx-actions", {}, go));
            // Qaydalar oxunmadan bağlansa, otaq da bağlanır.
            body.closest("dialog").addEventListener("close", () => { if (!agreed) room?.close(); });
            setTimeout(() => go.focus(), 30);
        });
    }

    function build() {
        const base = canvas("gx-fw-base"), top = canvas("gx-fw-top"), c = paper(base), fx = paper(top);
        const brick = document.createElement("canvas"); brick.width = W; brick.height = H;
        const bc = paper(brick); if (bc) drawWall(bc);
        let marks = [], boxes = [], info = {}, version = "", week = "", weeks = [], tool = "splash", color = "red", size = "medium", look = "marker";
        let aim = {x: 0.5, y: 0.5, on: false}, ghost = null, busy = false, timer = 0, frame = 0, flights = [], gone = false, asking = 0, tall = 1, shape = "";

        // ── divar ──
        const wall = el("div.gx-fw-wall", {tabIndex: 0, role: "application", "aria-label": "Divar. Oxlarla nişanı gəzdirin, Enter ilə rəng atın və ya yazının yerini seçin.", onclick: e => { const p = point(e); if (p) act(p); }}, base, top);
        const view = el("div.gx-fw-view", {}, wall);
        const point = e => { const r = wall.getBoundingClientRect(); return r.width && r.height ? {x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height)} : null; };
        wall.addEventListener("keydown", e => {
            const step = e.shiftKey ? 0.1 : 0.025, move = {ArrowLeft: [-step / 2, 0], ArrowRight: [step / 2, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[e.key];
            if (move) { e.preventDefault(); aim = {x: clamp(aim.x + move[0]), y: clamp(aim.y + move[1]), on: true}; follow(); overlay(); }
            else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aim.on = true; act({x: aim.x, y: aim.y}); }
        });
        wall.addEventListener("blur", () => { aim.on = false; overlay(); });
        /** Telefonda divar ekrandan enlidir: nişan görünən hissədə qalır. */
        function follow() {
            const x = aim.x * wall.offsetWidth, y = aim.y * wall.offsetHeight, pad = Math.min(60, view.clientHeight / 4);
            if (x < view.scrollLeft + pad) view.scrollLeft = x - pad; else if (x > view.scrollLeft + view.clientWidth - pad) view.scrollLeft = x - view.clientWidth + pad;
            if (y < view.scrollTop + pad) view.scrollTop = y - pad; else if (y > view.scrollTop + view.clientHeight - pad) view.scrollTop = y - view.clientHeight + pad;
        }
        /** Alt panel böyüyəndə (ön baxış) divar kiçilmir, yalnız sürüşür; ölçü pəncərə dəyişəndə yenidən hesablanır. */
        function fit() {
            const w = view.clientWidth || 1, frameKey = `${w}x${window.innerHeight}`;
            tall = frameKey === shape ? Math.max(tall, view.clientHeight) : view.clientHeight || 1; shape = frameKey;
            const h = tall, wide = Math.max(w, h * (W / H));
            wall.style.setProperty("--gx-fw-w", `${Math.round(wide)}px`);
        }

        /** Alt qat: kərpic, sıçrayışlar, sonra bütün yazılar. Hələ axan sıçrayış üst qatdadır. */
        function paint() {
            if (!c) return;
            const flying = new Set(flights.map(f => f.mark?.id));
            c.drawImage(brick, 0, 0);
            marks.forEach(m => { if (m.kind === "splash" && !flying.has(m.id)) drawSplash(c, m); });
            boxes = marks.filter(m => m.kind === "text").map(m => { const box = layoutText(c, m); drawText(c, m, box); return box; });
        }
        function overlay(now = performance.now()) {
            if (!fx) return;
            fx.clearRect(0, 0, W, H);
            let done = false;
            for (const f of flights) {
                if (!f.landed) { const t = Math.min(1, (now - f.start) / FLY_MS); if (t < 1) drawBall(fx, f.shot, t); else if (f.mark) { f.landed = now; } else if (f.failed) f.over = true; else drawBall(fx, f.shot, 0.97); }
                if (f.landed) { const t = Math.min(1, (now - f.landed) / DRIP_MS); drawSplash(fx, f.mark, t); if (t >= 1) f.over = true; }
            }
            // Üst qatda axan rəng yazını örtməsin deyə yazılar onun üstündə yenidən çəkilir.
            if (flights.some(f => f.landed)) marks.forEach(m => { if (m.kind === "text") drawText(fx, m); });
            if (flights.some(f => f.over)) { flights = flights.filter(f => !f.over); done = true; }
            if (done) { paint(); if (!flights.length) fx.clearRect(0, 0, W, H); }
            if (ghost) { const box = layoutText(fx, ghost); fx.save(); fx.strokeStyle = "#1d1b19"; fx.lineWidth = 4; fx.setLineDash([16, 12]); fx.strokeRect(box.x - 14, box.y - 10, box.w + 28, box.h + 20); fx.restore(); drawText(fx, ghost, box); }
            if (aim.on && !ghost) {
                const x = aim.x * W, y = aim.y * H;
                for (const [w, s] of [[12, "#fffdf8"], [5, "#1d1b19"]]) { fx.lineWidth = w; fx.strokeStyle = s; fx.beginPath(); fx.arc(x, y, 34, 0, 7); fx.moveTo(x - 58, y); fx.lineTo(x - 16, y); fx.moveTo(x + 16, y); fx.lineTo(x + 58, y); fx.moveTo(x, y - 58); fx.lineTo(x, y - 16); fx.moveTo(x, y + 16); fx.lineTo(x, y + 58); fx.stroke(); }
            }
            if (flights.length && !frame && !gone) frame = requestAnimationFrame(t => { frame = 0; overlay(t); });
        }

        // ── server ──
        const say = (text, kind = "") => { status.hidden = false; status.className = `gx-fw-status${kind ? ` is-${kind}` : ""}`; status.textContent = text; };
        function clock() { clearTimeout(timer); if (!gone && !document.hidden) timer = setTimeout(load, POLL_MS); }
        async function load() {
            const turn = ++asking;
            clearTimeout(timer);
            try {
                const query = new URLSearchParams({...(week ? {week} : {}), ...(version ? {v: version} : {})}).toString();
                const data = await host.api(query ? `${URL_}?${query}` : URL_);
                if (gone || turn !== asking) return;
                if (!data.unchanged) take(data);
                if (status.classList.contains("is-net")) say("");
            } catch (err) { if (!gone && turn === asking) say(err.message || "Divar yüklənmədi.", "net"); }
            if (turn === asking) clock();
        }
        function take(data) {
            info = data; version = data.version || ""; marks = data.marks || [];
            if (data.week) week = data.week;
            if (data.weeks && data.weeks.join() !== weeks.join()) { weeks = data.weeks; drawWeeks(); }
            box.classList.toggle("is-closed", !!data.closed && !data.moderator);
            const writes = !!data.can_write && !host.readOnly;
            tools.hidden = !writes;
            note.hidden = writes; status.hidden = !writes && !status.classList.contains("is-net");
            note.textContent = data.closed ? "Otaq hazırda bağlıdır." : host.readOnly ? "Başqasının adından baxırsınız: divara yalnız baxmaq olar." : week && weeks[0] !== week ? "Köhnə həftənin divarı: yalnız baxmaq olar." : "Divara hazırda yalnız baxmaq olar.";
            mod.hidden = !data.moderator;
            if (!writes) cancel();
            const count = marks.filter(m => m.kind === "text").length;
            listButton.textContent = `Yazılar (${count})`;
            paint(); overlay();
        }
        const refresh = () => { version = ""; return load(); };
        const post = (path, data = {}) => host.api(URL_ + path, {method: "POST", data});
        function failed(err) {
            const kind = err.payload?.error === "care" ? "care" : "error";
            say(err.message || "Alınmadı. Yenidən cəhd edin.", kind);
            if (err.status === 403) refresh();
        }

        // ── hərəkət ──
        function act(p) {
            aim = {...aim, x: p.x, y: p.y};
            if (tool === "look") { const box = hit(boxes, p.x * W, p.y * H); if (box) list(box.id); else say("Burada yazı yoxdur. Yazıya toxunun və ya «Yazılar» siyahısını açın."); return; }
            if (!info.can_write || host.readOnly) return;
            if (tool === "text") place(p); else shoot(p);
        }
        async function shoot(p) {
            const shot = {kind: "splash", color, size, x: p.x, y: p.y}, flight = {shot, start: performance.now()};
            if (!calm && fx) { flights.push(flight); overlay(); }
            try {
                const {mark} = await post("", shot);
                if (gone) return;
                version = ""; marks = [...marks.filter(m => m.id !== mark.id), mark]; flight.mark = mark;
                if (calm || !fx) paint();
                say(`${COLORS[color][0]} rəng divara dəydi.`);
            } catch (err) { flight.failed = true; if (!gone) failed(err); }
        }
        const words = () => input.value.replace(/\s+/g, " ").trim();
        function place(p) {
            if (!words()) { say("Əvvəl yazını daxil edin, sonra divarda yer seçin.", "error"); input.focus(); return; }
            ghost = {kind: "text", color, size, look, x: p.x, y: p.y, text: words()};
            preview();
        }
        function preview() {
            if (!ghost) return;
            ghost = {...ghost, color, size, look, text: words() || ghost.text};
            const over = !!c && covers(boxes, layoutText(c, ghost));
            send.disabled = busy || over;
            hint.textContent = over ? "Burada başqa yazı var. Divarda boş yerə toxunun." : `Ön baxış: «${ghost.text}». Yerini dəyişmək üçün divara toxunun.`;
            confirmBar.hidden = false;
            follow(); overlay();
        }
        function cancel() { ghost = null; confirmBar.hidden = true; overlay(); }
        async function write() {
            if (!ghost || busy) return;
            busy = true; send.disabled = true;
            const {kind, x, y, text} = ghost;
            try {
                const {mark} = await post("", {kind, color, size, look, x, y, text});
                if (gone) return;
                version = ""; marks = [...marks, mark]; input.value = ""; counted(); cancel(); paint();
                listButton.textContent = `Yazılar (${marks.filter(m => m.kind === "text").length})`;
                say("Yazınız divardadır. Onu «Yazılar» siyahısından silə bilərsiniz.");
                wall.focus({preventScroll: true});
            } catch (err) { if (!gone) { failed(err); cancel(); } }
            busy = false;
        }

        // ── alətlər ──
        const pots = Object.entries(COLORS).map(([id, [name, hex]]) => {
            const pot = el("button.gx-fw-pot", {role: "radio", "aria-label": name, title: name, "data-color": id, onclick: () => pick(id)}, el("i", {"aria-hidden": "true"}));
            pot.style.setProperty("--gx-fw-c", hex);
            return pot;
        });
        function pick(id, focus) { color = id; pots.forEach(p => { const on = p.dataset.color === id; p.setAttribute("aria-checked", String(on)); p.tabIndex = on ? 0 : -1; if (on && focus) p.focus(); }); preview(); }
        const potBox = el("div.gx-fw-pots", {role: "radiogroup", "aria-label": "Rəng", onkeydown: e => {
            const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key], at = pots.indexOf(e.target);
            if (step && at >= 0) { e.preventDefault(); pick(pots[(at + step + pots.length) % pots.length].dataset.color, true); }
        }}, pots);
        const left = el("small", {"aria-hidden": "true"}, String(TEXT_MAX));
        const input = el("input", {type: "text", maxLength: TEXT_MAX, placeholder: "Məsələn: İmtahanlarda uğurlar!", "aria-label": "Divara yazılacaq mətn, ən çox 80 simvol", autocomplete: "off", oninput: () => { counted(); if (ghost) { if (words()) preview(); else cancel(); } }, onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); act({x: aim.x, y: aim.y}); } }});
        const counted = () => { left.textContent = String(TEXT_MAX - input.value.length); };
        const sizes = segmented("gx-fw", "Ölçü", Object.entries(SIZES).map(([id, [name]]) => [id, name]), size, id => { size = id; preview(); });
        const looks = segmented("gx-fw", "Yazının görünüşü", Object.entries(LOOKS), look, id => { look = id; preview(); });
        const writer = el("div.gx-fw-writer", {hidden: true}, el("div.gx-fw-input", {}, input, left), looks.node);
        const kinds = segmented("gx-fw", "Alət", [["splash", "Rəng at"], ["text", "Yazı yaz"], ["look", "Bax"]], tool, id => {
            tool = id; writer.hidden = id !== "text"; paints.hidden = id === "look"; cancel(); box.dataset.tool = id;
            say(HINTS[id]);
            if (id === "text") setTimeout(() => { if (!gone && tool === "text" && !window.matchMedia?.("(pointer: coarse)").matches) input.focus(); }, 0);
        });
        const paints = el("div.gx-fw-paints", {}, potBox, sizes.node);
        const send = el("button.gx-btn.is-primary", {onclick: write}, "Divara yaz"), hint = el("p", {role: "status"});
        const confirmBar = el("div.gx-fw-confirm", {hidden: true}, hint, el("div", {}, el("button.gx-btn", {onclick: () => { cancel(); input.focus(); }}, "Ləğv et"), send));
        const tools = el("div.gx-fw-tools", {hidden: true}, kinds.node, writer, paints), note = el("p.gx-fw-note", {}, "Divar yüklənir…"), status = el("p.gx-fw-status", {role: "status"}, HINTS.splash);
        const weekBox = el("div.gx-fw-weeks", {hidden: true});
        function drawWeeks() {
            weekBox.hidden = weeks.length < 2;
            weekBox.replaceChildren(segmented("gx-fw", "Həftə", weeks.map((w, i) => [w, weekName(w, i)]), week, id => { week = id; cancel(); refresh(); }).node);
        }
        const listButton = el("button.gx-btn", {onclick: () => list()}, "Yazılar"), mod = el("button.gx-btn", {hidden: true, onclick: journal}, "Jurnal");

        // ── yazıların siyahısı: ekran oxuyucusu və şikayət üçün ──
        function list(focusId = "") {
            sheet(root, "Divardakı yazılar", (body, close) => {
                const error = el("p.gx-error", {role: "alert"}), done = el("p.gx-note", {role: "status"});
                const rows = marks.filter(m => m.kind === "text").reverse().map(m => {
                    const li = el(`li${m.id === focusId ? ".is-picked" : ""}`, {tabIndex: -1, "data-id": m.id});
                    const run = (path, data, text, drop) => async e => { const b = e.currentTarget; b.disabled = true; error.textContent = ""; try { await post(`${m.id}/${path}/`, data); done.textContent = text; if (drop) li.remove(); else b.textContent = "Göndərildi"; refresh(); } catch (err) { b.disabled = false; error.textContent = err.message; } };
                    const say_ = (name, label, click, cls = "button.gx-btn") => el(cls, {"aria-label": `${label}: ${m.text}`, onclick: click}, name);
                    li.append(el("div", {}, el("strong", {}, m.text), el("small", {}, [COLORS[m.color]?.[0], m.mine ? "sizin yazınız" : "", m.author].filter(Boolean).join(" · "))));
                    if (!host.readOnly) li.append(el("div.gx-fw-row", {},
                        m.mine ? say_("Sil", "Sil", run("delete", {}, "Yazınız divardan silindi.", true)) : say_("Şikayət et", "Şikayət et", run("report", {}, "Şikayətiniz qeydə alındı.")),
                        info.moderator ? say_("Gizlət", "Gizlət", run("moderate", {action: "hide"}, "Yazı gizlədildi.", true)) : null));
                    return li;
                });
                body.append(done, error, rows.length ? el("ul.gx-fw-list", {}, rows) : el("p", {}, "Divarda hələ yazı yoxdur."));
                setTimeout(() => { const at = rows.find(r => r.dataset.id === focusId); at?.scrollIntoView?.({block: "nearest"}); at?.focus(); }, 40);
            }, {wide: true});
        }

        // ── moderator ──
        function journal() {
            sheet(root, "Divarın jurnalı", body => {
                let filter = "all", rows = [], more = false, closed = !!info.closed, care = 0, turn = 0;
                const error = el("p.gx-error", {role: "alert"}), out = el("ul.gx-fw-list"), next = el("button.gx-btn", {hidden: true, onclick: () => fetchRows(rows.at(-1)?.at)}, "Daha çox"), alarm = el("p.gx-state", {hidden: true});
                const lock = el("button.gx-btn", {onclick: async () => { lock.disabled = true; try { ({closed} = await post("room/", {closed: !closed})); label(); refresh(); } catch (err) { error.textContent = err.message; } lock.disabled = false; }});
                const label = () => { lock.textContent = closed ? "Otağı aç" : "Otağı bağla"; lock.classList.toggle("is-danger", !closed); };
                const act_ = (row, action, text) => el("button.gx-btn", {"aria-label": `${text}: ${row.author}, ${row.text || "sıçrayış"}`, onclick: async e => { e.currentTarget.disabled = true; try { await post(`${row.id}/moderate/`, {action}); refresh(); await fetchRows(); } catch (err) { error.textContent = err.message; await fetchRows(); } }}, text);
                const all = row => el("button.gx-link", {onclick: () => confirmSheet(root, "Hamısını gizlət", `${row.author}: bu istifadəçinin divardakı bütün yazıları və sıçrayışları gizlədilsin? Jurnalda qalacaq, hər birini ayrıca qaytarmaq olar.`, "Hamısını gizlət", async () => { await post(`${row.id}/moderate/`, {action: "hide_all"}); refresh(); await fetchRows(); })}, "Bu istifadəçinin hamısını gizlət");
                function draw() {
                    alarm.hidden = !care; alarm.textContent = `Son 14 gündə özünə zərərlə bağlı ${care} yazı cəhdi olub. «Diqqət» bölməsinə baxın və yazının müəllifi ilə nəzakətlə əlaqə saxlanmasını təşkil edin.`;
                    out.replaceChildren(...rows.map(row => el(`li${row.reason === "care" ? ".is-care" : ""}`, {},
                        el("div", {}, el("strong", {}, row.author || "Hesab silinib"), el("small", {}, `${when(row.at)} · ${row.kind === "text" ? "yazı" : `sıçrayış, ${(COLORS[row.color]?.[0] || "").toLocaleLowerCase("az")}`} · ${STATES[row.state] || row.state}${row.reason ? `: ${REASONS[row.reason] || row.reason}` : ""}${row.reports ? ` · şikayət: ${row.reports}` : ""}`), row.text ? el("p", {}, row.text) : null),
                        el("div.gx-fw-row", {}, row.state === "visible" || row.state === "reported" ? act_(row, "hide", "Gizlət") : null, row.state === "hidden" || row.state === "reported" ? act_(row, "show", "Divara qaytar") : null, row.author && row.state !== "removed" && row.state !== "rejected" ? all(row) : null))));
                    if (!rows.length) out.append(el("li", {}, "Burada heç nə yoxdur."));
                    next.hidden = !more;
                }
                async function fetchRows(before = "") {
                    const mine = ++turn;
                    try {
                        const data = await host.api(`${URL_}journal/?${new URLSearchParams({filter, ...(before ? {before} : {})})}`);
                        if (mine !== turn) return;
                        rows = before ? [...rows, ...data.rows] : data.rows; ({more, care, closed} = data); label(); draw();
                    } catch (err) { error.textContent = err.message; }
                }
                body.append(el("p.gx-note", {}, "Kim, nə vaxt, nə edib. Müəllif adını yalnız moderator görür, onu başqasına ötürməyin."), alarm, segmented("gx-fw", "Süzgəc", FILTERS, filter, id => { filter = id; error.textContent = ""; fetchRows(); }).node, error, out, el("div.gx-actions", {}, next, lock));
                label(); fetchRows();
            }, {wide: true});
        }

        // ── pəncərə ──
        const box = el("dialog.gx-fw", {"aria-label": "Sərbəst otaq", "data-tool": tool},
            el("header.gx-fw-head", {}, el("h3", {}, "Sərbəst otaq"), weekBox, el("div.gx-fw-row", {}, listButton, mod, el("button.gx-btn", {onclick: rules}, "Qaydalar"), el("button.gx-x", {"aria-label": "Otaqdan çıx", onclick: () => close()}, "×"))),
            el("p.gx-fw-warning", {}, WARNING), view, el("footer.gx-fw-foot", {}, status, confirmBar, note, tools));
        const seen = () => { if (document.hidden) clearTimeout(timer); else load(); };
        const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
        function close() { if (box.open) box.close(); else over(); }
        function over() {
            if (gone) return;
            gone = true; clearTimeout(timer); if (frame) cancelAnimationFrame(frame); watcher?.disconnect(); document.removeEventListener("visibilitychange", seen);
            box.remove(); room = null; if (!dead) button.focus?.();
        }
        box.addEventListener("close", over);
        box.addEventListener("cancel", e => { if (ghost) { e.preventDefault(); cancel(); } });
        box.addEventListener("keydown", e => e.stopPropagation());
        document.addEventListener("visibilitychange", seen);
        root.append(box); box.showModal(); watcher?.observe(view); fit();
        view.scrollLeft = (wall.offsetWidth - view.clientWidth) / 2;
        pick(color); paint(); load();
        return {close, focus: () => wall.focus({preventScroll: true})};
    }

    return {
        button, open,
        save: () => ({rules: agreed}),
        hallChanged: () => { button.hidden = !!host.hall()?.solemn; },
        destroy() { dead = true; room?.close(); button.remove(); },
    };
}
