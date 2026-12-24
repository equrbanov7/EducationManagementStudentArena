/* Jurnal testlərinin ortaq qoşqusu (jsdom): bütün jurnal skriptləri birgə, saat və şəbəkə əl ilə idarə olunur.
   journal_no_loss.test.js və journal_reason_wait.test.js işlədir. */
"use strict";

const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const JS = (name) => fs.readFileSync(path.join(ROOT, "apps/registrar/static/registrar/js", name), "utf8");
const VAULT = "journal_unsent.js";
const ALL = [
    VAULT, "journal_grid_draft_store.js", "journal_grid.js", "journal_cell_lock_timer.js", "journal_cell_freeze.js", "journal_form_guard.js", "journal_tab_sync.js",
    "journal_cell_state.js", "journal_vault_link.js", "journal_leave_beacon.js", "journal_grid_autosave.js", "journal_savebar.js", "journal_idle_close.js",
];

function cell(enrollment, value = "", { lesson = "L1", lockAt } = {}) {
    const [status, score = ""] = value.split("|");
    const now = status === "absent" ? "qb" : score || (status === "present" ? "ie" : "");
    const opt = (v) => `<option value="${v}"${v === now ? " selected" : ""}>${v}</option>`;
    const key = `${lesson}__${enrollment}`;
    return (
        `<td data-jd-cell="${key}"><input type="hidden" name="orig__${key}" value="${value}" data-jd-orig>` +
        `<input type="hidden" name="att__${key}" value="${status}" data-jd-att data-jd-sem-att>` +
        `<input type="hidden" name="score__${key}" value="${score}" data-jd-sem-score>` +
        `<div class="jd2-semselect"${lockAt ? ` data-jd-lock-at="${lockAt}" data-jd-lock-next="time"` : ""}>` +
        `<select data-jd-semselect data-lesson="${lesson}">${["", "qb", "ie", "7", "8", "9"].map(opt).join("")}</select></div></td>`
    );
}

const BAR =
    '<span data-jd-save-summary data-msg-clean="clean" data-msg-pending="pending {n}" data-msg-unsaved="unsaved {n}" data-msg-held="held {n}" ' +
    'data-msg-nostore="nostore" data-msg-asked-ok="asked-ok" data-msg-asked-bad="asked-bad {n}">loading</span>' +
    '<span data-jd-autosave-status data-msg-saving="saving" data-msg-saved="saved" data-msg-partial="partial {n}" data-msg-conflict="conflict {n}" ' +
    'data-msg-retrying="retrying" data-msg-offline="offline" data-msg-failed="failed" data-msg-session="session"></span>' +
    '<button type="button" data-jd-autosave-retry hidden></button><button type="submit">save</button>';

const grid = (cells, attrs = "") =>
    `<form method="post" data-jd-draft="grid" data-jd-autosave data-jd-autosave-url="/j/o1/" ${attrs}>` +
    '<input type="hidden" name="csrfmiddlewaretoken" value="tok"><input type="hidden" name="action" value="save_marks">' +
    `<table><tbody><tr>${cells}</tr></tbody></table>${BAR}</form>`;

function open({ body = "", store = {}, user = "u1", offering = "o1", scripts = ALL, extra = "", journal = true, throwing = false, now: serverNow = 0 } = {}) {
    const page = journal ? `<div class="jd-page" data-offering-id="${offering}" data-user-id="${user}">${body}</div>` : body;
    const vault =
        `<div hidden data-jd-vault data-user-id="${user}" ${serverNow ? `data-now="${serverNow}" ` : ""}data-mark-url="/j/00000000-0000-0000-0000-000000000000/" ` +
        'data-midterm-url="/k/00000000-0000-0000-0000-000000000000/" data-msg-stuck="stuck {n}" data-msg-written="written {n}" data-msg-kept="kept {n}"></div>';
    const dom = new JSDOM(`<!doctype html><html><body>${page}${extra}${vault}</body></html>`, { runScripts: "outside-only", url: "http://localhost/x/" });
    const w = dom.window;
    Object.entries(store).forEach(([k, v]) => w.localStorage.setItem(k, v));
    // `throwing` — true: yaddaş bağlıdır; funksiya: (açar) → bu yazı yer çatmadığı üçün alınmır.
    const setItem = w.Storage.prototype.setItem;
    if (throwing) w.Storage.prototype.setItem = function (k, v) {
        if (throwing === true || throwing(k)) throw new Error("quota");
        setItem.call(this, k, v);
    };
    let now = w.Date.now();
    let seq = 0;
    const timers = new Map();
    w.Date.now = () => now;
    w.setTimeout = (fn, ms) => { timers.set(++seq, { fn, at: now + (ms || 0) }); return seq; };
    w.setInterval = (fn, ms) => { timers.set(++seq, { fn, at: now + ms, every: ms }); return seq; };
    w.clearTimeout = (id) => timers.delete(id);
    const tick = (ms) => {
        const end = now + ms;
        for (;;) {
            const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!due) break;
            now = Math.max(now, due[1].at);
            if (due[1].every) due[1].at += due[1].every;
            else timers.delete(due[0]);
            due[1].fn();
        }
        now = end;
    };
    const calls = [];
    const beacons = [];
    const toasts = [];
    w.EMSToast = { show: (m) => toasts.push(m) };
    w.EMSCore = {
        getCsrfToken: () => "tok",
        fetchJSON: (url, o) => new Promise((resolve, reject) => calls.push({ url, f: Object.fromEntries([...o.body.entries()]), resolve, reject })),
    };
    w.navigator.sendBeacon = (url, body) => { beacons.push(Object.fromEntries([...body.entries()])); return true; };
    // Əsl kimi (static/js/ems_ajax_init.js): eyni hadisə + seçici ikinci dəfə yazılanda birinci işləyici ƏVƏZ OLUNUR.
    const delegated = new Map();
    w.EMSDelegate = {
        on: (type, selector, fn) => {
            const key = type + "|" + selector;
            const known = delegated.has(key);
            delegated.set(key, fn);
            if (known) return;
            w.document.addEventListener(type, (e) => {
                const m = e.target && e.target.closest && e.target.closest(selector);
                if (m) delegated.get(key)(e, m);
            });
        },
    };
    w.EMSReady = (fn) => fn();
    w.EMSReady.once = (key, fn) => fn();
    w.gettext = (s) => s;
    w.interpolate = (s) => s;
    scripts.forEach((name) => w.eval(JS(name)));
    const selects = [...w.document.querySelectorAll("select")];
    const reloads = { n: 0 };
    if (w.EMSJournalTabSync) w.EMSJournalTabSync.reload = () => { reloads.n += 1; };
    const fire = (name, target = w) => {
        const e = new w.Event(name, { cancelable: true, bubbles: true });
        target.dispatchEvent(e);
        return e;
    };
    return {
        w, tick, calls, jump: (ms) => { now += ms; }, beacons, toasts, selects, reloads, fire,
        choose: (i, v) => { selects[i].value = v; selects[i].dispatchEvent(new w.Event("change", { bubbles: true })); },
        settle: () => new Promise((r) => setImmediate(r)),
        dump: () => Object.fromEntries([...Array(w.localStorage.length)].map((_, i) => [w.localStorage.key(i), w.localStorage.getItem(w.localStorage.key(i))])),
        kept: () => (w.EMSJournalUnsent ? [...w.EMSJournalUnsent.list()].map((e) => e.cell + "=" + e.v).sort() : []), // massiv bu mühitin olsun
        summary: () => w.document.querySelector("[data-jd-save-summary]").textContent,
        td: (i) => selects[i].closest("td"),
    };
}
const ok = (more = {}) => ({ ok: true, safe: true, written: 1, skipped: 0, rejected: 0, conflict: 0, conflict_cells: [], unwritten_cells: [], ...more });
const fail = (status, payload) => Object.assign(new Error("x"), { status, payload });

module.exports = { ALL, BAR, JS, ROOT, VAULT, cell, fail, grid, ok, open };
