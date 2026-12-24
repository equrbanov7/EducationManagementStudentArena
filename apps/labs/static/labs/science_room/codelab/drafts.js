// Qaralamalar: hər tapşırıq × dil üçün ayrı mətn. İki yerdə saxlanılır — serverdə (qabığın avtomatik saxlaması) və
// brauzerdə (dərhal, internet kəsiləndə də). Açılanda hər qaralamanın YENİSİ götürülür, ona görə heç nə itmir.
const MAX_SERVER_CHARS = 180_000;       // serverdəki limit 256 KB-dır; kiril/az hərfləri 2 bayt tutur
export const draftKey = (task, lang) => `${task}|${lang}`;

const clean = raw => {
    const out = {};
    for (const [key, item] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
        if (item && typeof item.c === "string" && Number.isFinite(item.at)) out[key] = {c: item.c, at: item.at};
    }
    return out;
};

export function mergeDrafts(a, b) {
    const out = clean(a);
    for (const [key, item] of Object.entries(clean(b))) if (!out[key] || item.at > out[key].at) out[key] = item;
    return out;
}

/** Serverə gedən hissə: limitdən böyükdürsə ən köhnə qaralamalar buraxılır (brauzerdə qalırlar). */
export function trimDrafts(drafts, limit = MAX_SERVER_CHARS) {
    const out = {};
    let size = 0;
    for (const [key, item] of Object.entries(drafts).sort((x, y) => y[1].at - x[1].at)) {
        size += JSON.stringify(item.c).length + key.length + 40;
        if (size > limit) break;
        out[key] = item;
    }
    return out;
}

export function createDrafts(saved, {storage = null, now = Date.now} = {}) {
    let drafts = clean(saved), storeKey = "", undo = null;
    const persist = () => {
        if (!storage || !storeKey) return;
        try { storage.setItem(storeKey, JSON.stringify(drafts)); } catch { /* yaddaş dolu / qadağan — server nüsxəsi qalır */ }
    };
    return {
        /** İstifadəçiyə məxsus açar serverdən gələndə brauzerdəki nüsxə ilə birləşdirilir. */
        attach(key) {
            storeKey = key;
            let local = {};
            try { local = JSON.parse(storage?.getItem(key) || "{}"); } catch { local = {}; }
            drafts = mergeDrafts(drafts, local);
            persist();
        },
        get: (task, lang) => drafts[draftKey(task, lang)]?.c,
        set(task, lang, code) { drafts[draftKey(task, lang)] = {c: code, at: now()}; persist(); },
        /** «Sıfırla» yalnız bir qaralamanı ilkin koda qaytarır və geri almaq olur. */
        clear(task, lang) {
            const key = draftKey(task, lang);
            undo = drafts[key] ? {key, item: drafts[key]} : null;
            delete drafts[key];
            if (undo) drafts[key] = {c: "", at: now()};
            persist();
            return !!undo;
        },
        restore() {
            if (!undo) return false;
            drafts[undo.key] = {c: undo.item.c, at: now()};
            undo = null;
            persist();
            return true;
        },
        toJSON: () => trimDrafts(drafts),
    };
}
