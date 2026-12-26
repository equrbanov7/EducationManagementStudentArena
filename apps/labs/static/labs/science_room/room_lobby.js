// Laboratoriya otağı — dəhliz (qapılar), otaq görünüşü, axtarış və «Yeni tabda aç» keçidləri.
// Qabıq (room.js) bu modulu `createLobby(root, …)` ilə qurur; təcrübənin özü qabıqda açılır.
//   görünüşlər: dəhliz (qapılar; axtarışda bütün otaqlardan düz nəticə siyahısı) → otaq (həmin fənnin kartları).
//   qapı: düymədir; klik / Enter → yarpaq 3D-də açılır, işıq dolur, sonra otağın kataloqu görünür.
//   prefers-reduced-motion → animasiyasız, dərhal keçid (CSS qısa solma verir).
const DOOR_MS = 760, LEAVE_MS = 170;

// EMSSearch (search_fold.js) yoxdursa: az hərflərini sadə formaya salan ehtiyat.
const plain = text => text.toLocaleLowerCase("az").replace(/[əıöüğşç]/g, ch => ({ə: "e", ı: "i", ö: "o", ü: "u", ğ: "g", ş: "s", ç: "c"})[ch]);
const matcher = q => (window.EMSSearch?.matcher ? window.EMSSearch.matcher(q, {compact: false}) : text => plain(text).includes(plain(q)));
const wait = ms => new Promise(resolve => window.setTimeout(resolve, ms));

export function createLobby(root, {t, cards, fill, getSound}) {
    const $ = sel => root.querySelector(sel);
    const catalog = $("[data-catalog]"), lobby = $("[data-lobby]"), stage = $("[data-lobby-stage]");
    const head = $("[data-room-head]"), cardsBox = $("[data-cards]"), live = $("[data-lobby-announce]");
    const search = $("[data-search]"), roomSearch = $("[data-room-search]");
    const doors = new Map([...root.querySelectorAll("[data-door]")].map(btn => [btn.dataset.door, btn]));
    const links = [...root.querySelectorAll("[data-newtab]")];
    const standalone = root.dataset.standalone === "1";
    let room = null, experiment = null, token = 0, busy = false;

    const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const cell = subject => doors.get(subject)?.closest(".sr-door") || null;
    // Görünüş dəyişəndə hədəf ekrandan kənardadırsa (mobil: aşağıdakı qapı) — ona sürüşdür.
    function reveal(el, block) {
        const r = el.getBoundingClientRect?.();
        if (r && (r.top < 0 || r.top > window.innerHeight - 80 || r.left < 0 || r.right > window.innerWidth)) el.scrollIntoView?.({block, inline: "center", behavior: "auto"});
    }
    function announce(text) {
        // Eyni mətn ardıcıl gələndə də oxunsun deyə əvvəl boşaldılır.
        live.textContent = "";
        window.setTimeout(() => { live.textContent = text || ""; }, 30);
    }

    // ── süzgəc: otaqda fənn + otaq axtarışı; dəhlizdə yalnız ümumi axtarış ─────────────
    function applyFilter() {
        const q = (room ? roomSearch : search).value.trim();
        const match = q ? matcher(q) : null;
        let shown = 0;
        cards.forEach(card => {
            const ok = (!room || card.dataset.subject === room) && (!match || match(card.querySelector(".sr-card-copy").textContent));
            card.hidden = !ok;
            if (ok) shown++;
        });
        const listing = !!room || !!q;
        cardsBox.hidden = !listing;
        stage.hidden = !room && !!q;              // dəhlizdə axtarış: qapıların yerinə nəticələr
        $("[data-empty]").hidden = !listing || shown > 0;
        $("[data-count]").textContent = !room && q ? fill(t.found || "{count}", {count: shown}) : "";
        $("[data-room-count]").textContent = room ? fill(t.found || "{count}", {count: shown}) : "";
    }

    // ── «Yeni tabda aç» keçidləri + tam pəncərəli səhifədə ünvan sətri ──────────────────
    function syncLinks() {
        const params = new URLSearchParams();
        if (room) params.set("room", room);
        if (experiment) params.set("open", experiment);
        const query = params.toString();
        const url = (root.dataset.pageUrl || "") + (query ? `?${query}` : "");
        links.forEach(a => { a.href = url; a.hidden = standalone; });
        if (standalone && root.dataset.pageUrl) {
            try { window.history.replaceState(window.history.state, "", url); } catch { /* ünvan sətri məcburi deyil */ }
        }
    }

    function showRoom(subject) {
        const li = cell(subject);
        room = subject;
        catalog.dataset.view = "room";
        lobby.hidden = true;
        head.hidden = false;
        head.dataset.subject = subject;
        $("[data-room-title]").textContent = li.dataset.doorTitle || "";
        $("[data-show-works]")?.toggleAttribute("hidden", room !== "design");
        $("[data-room-tagline]").textContent = li.dataset.doorTagline || "";
        $("[data-room-number]").textContent = fill(t.roomNo || "{n}", {n: li.dataset.doorNumber || ""});
        roomSearch.value = "";
        applyFilter();
        syncLinks();
    }
    function showCorridor() {
        room = null;
        catalog.dataset.view = "corridor";
        head.hidden = true;
        lobby.hidden = false;
        applyFilter();
        syncLinks();
    }

    function doorSound(subject) {
        const sound = getSound?.();          // yalnız kit artıq yüklənibsə — qapı üçün ayrıca yüklənmir
        if (!sound?.enabled) return;
        try {
            if (subject === "it") { sound.play("ding", {volume: 0.35, pitch: 1.5}); sound.play("click", {volume: 0.5, delay: 0.16}); }
            else sound.play("whoosh", {volume: 0.3, pitch: 0.8});
        } catch { /* səs məcburi deyil */ }
    }

    /** Otağa giriş. animate=false: dərin keçid / saxlanmış işin açılması (dərhal, elansız). */
    async function enter(subject, {animate = true, focus = true, quiet = false} = {}) {
        const btn = doors.get(subject), li = cell(subject);
        if (!btn || busy) return false;
        const my = ++token;
        if (animate && !reduced() && !lobby.hidden && !stage.hidden) {
            busy = true;
            const s = stage.getBoundingClientRect(), d = btn.querySelector(".sr-door-frame").getBoundingClientRect();
            if (s.width && s.height) {
                stage.style.setProperty("--ox", `${(((d.left + d.width / 2 - s.left) / s.width) * 100).toFixed(1)}%`);
                stage.style.setProperty("--oy", `${(((d.top + d.height / 2 - s.top) / s.height) * 100).toFixed(1)}%`);
            }
            li.classList.add("is-open");
            stage.dataset.entering = subject;     // işığın rəngi otağa görə (İT: soyuq ağ-mavi)
            stage.classList.add("is-entering");
            doorSound(subject);
            await wait(DOOR_MS);
            busy = false;
            li.classList.add("is-instant");
            li.classList.remove("is-open");
            stage.classList.remove("is-entering");
            delete stage.dataset.entering;
            window.setTimeout(() => li.classList.remove("is-instant"), 60);
            if (my !== token || !root.isConnected) return false;
        }
        showRoom(subject);
        catalog.classList.add("is-arriving");
        window.setTimeout(() => catalog.classList.remove("is-arriving"), 520);
        if (!quiet) announce(li.dataset.doorAnnounce);
        if (focus) { reveal(root, "start"); $("[data-room-title]").focus({preventScroll: true}); }
        return true;
    }

    /** Dəhlizə qayıdış: otaq sönür, qapı açıq vəziyyətdən örtülür, fokus həmin qapıya qayıdır. */
    async function leave({animate = true, focus = true} = {}) {
        if (!room || busy) return;
        const from = room, li = cell(from), my = ++token;
        const anim = animate && !reduced();
        if (anim) {
            busy = true;
            catalog.classList.add("is-leaving");
            await wait(LEAVE_MS);
            catalog.classList.remove("is-leaving");
            busy = false;
            if (my !== token || !root.isConnected) return;
            li.classList.add("is-instant", "is-open");
            stage.classList.add("is-returning");
        }
        search.value = "";
        showCorridor();
        if (focus) { reveal(doors.get(from), "center"); doors.get(from).focus({preventScroll: true}); }
        announce(t.corridor);
        if (anim) {
            void li.offsetWidth;             // açıq vəziyyət tətbiq olunsun, sonra keçidlə örtülsün
            li.classList.remove("is-instant");
            window.requestAnimationFrame(() => li.classList.remove("is-open"));
            window.setTimeout(() => stage.classList.remove("is-returning"), 560);
        }
    }

    /** Qapıdakı say və irəliləyiş: avtomatik saxlamalardakı yerinə yetirilmiş tapşırıqların cəmi. */
    function setProgress(autosaves) {
        doors.forEach((btn, subject) => {
            const own = cards.filter(card => card.dataset.subject === subject);
            btn.querySelector("[data-door-count]").textContent = fill(t.found || "{count}", {count: own.length});
            let total = 0, done = 0;
            own.forEach(card => {
                const n = Number(card.dataset.taskTotal) || 0;
                total += n;
                done += Math.min(autosaves?.get(card.dataset.experiment)?.tasks_done || 0, n);
            });
            const box = btn.querySelector("[data-door-progress]");
            box.hidden = !total;
            if (!total) return;
            box.classList.toggle("is-complete", done === total);
            box.querySelector("i").style.setProperty("--p", `${Math.round((done / total) * 100)}%`);
            box.querySelector("b").textContent = fill(t.tasksShort || "{done}/{total}", {done, total});
        });
    }

    // ── hadisələr ─────────────────────────────────────────────────────────
    doors.forEach((btn, subject) => btn.addEventListener("click", () => enter(subject)));
    // Qapılar arasında ox düymələri ilə gəzmək (Tab da işləyir).
    $("[data-corridor]").addEventListener("keydown", e => {
        const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
        const list = [...doors.values()], at = list.indexOf(e.target.closest?.("[data-door]"));
        if (!step || at < 0) return;
        e.preventDefault();
        list[(at + step + list.length) % list.length].focus();
    });
    $("[data-leave]").addEventListener("click", () => leave());
    [search, roomSearch].forEach(input => {
        input.addEventListener("input", applyFilter);
        input.addEventListener("keydown", e => {
            if (e.key === "Escape" && input.value) { e.preventDefault(); input.value = ""; applyFilter(); }
            if (e.key === "Enter") { e.preventDefault(); cards.find(card => !card.hidden)?.querySelector("[data-open]").click(); }
        });
    });
    setProgress(null);
    showCorridor();

    return {
        enter, leave, setProgress, applyFilter,
        get room() { return room; },
        /** Təcrübə açıldı / bağlandı: otağı səssiz uyğunlaşdır (geri qayıdanda həmin otaq görünsün) və keçidləri yenilə. */
        attach(subject, experimentId) {
            if (subject && subject !== room && doors.has(subject)) { ++token; showRoom(subject); }
            experiment = experimentId || null;
            syncLinks();
        },
    };
}
