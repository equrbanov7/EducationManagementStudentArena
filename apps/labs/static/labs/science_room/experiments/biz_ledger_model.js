// «İkili yazılış» modeli (saf JS): kiçik ticarət firmasının bir ayı. Hər əməliyyat bir debet və bir kredit yazılışıdır.
//   Aktiv və xərc hesabları debetlə artır; öhdəlik, kapital və gəlir hesabları kreditlə artır.
//   Balans tənliyi: Aktiv = Öhdəlik + Kapital (kapitala ayın mənfəəti daxildir). Rəqəmlər şərtidir.

export const TYPES = {
    A: {name: "Aktiv", plus: "debet", color: "#3b82c4"},
    L: {name: "Öhdəlik", plus: "kredit", color: "#d4573e"},
    E: {name: "Kapital", plus: "kredit", color: "#8b5fbf"},
    R: {name: "Gəlir", plus: "kredit", color: "#3f9b6c"},
    X: {name: "Xərc", plus: "debet", color: "#cf954f"},
};

/** contra: aktivi azaldan hesab (yığılmış amortizasiya) — balansda mənfi işarə ilə, artımı kreditlə. */
export const ACCOUNTS = [
    {id: "cash", name: "Kassa və bank", short: "Kassa", type: "A"},
    {id: "recv", name: "Alıcıların borcu", short: "Alıcı borcu", type: "A"},
    {id: "inv", name: "Mallar", short: "Mallar", type: "A"},
    {id: "equip", name: "Avadanlıq", short: "Avadanlıq", type: "A"},
    {id: "accdep", name: "Yığılmış amortizasiya", short: "Yığ. amort.", type: "A", contra: true},
    {id: "pay", name: "Təchizatçıya borc", short: "Təchizatçı", type: "L"},
    {id: "loan", name: "Bank krediti", short: "Kredit", type: "L"},
    {id: "cap", name: "Nizamnamə kapitalı", short: "Kapital", type: "E"},
    {id: "rev", name: "Satış gəliri", short: "Satış", type: "R"},
    {id: "cogs", name: "Satılan malın maya dəyəri", short: "Maya dəyəri", type: "X"},
    {id: "wage", name: "Əməkhaqqı xərci", short: "Əməkhaqqı", type: "X"},
    {id: "rent", name: "İcarə xərci", short: "İcarə", type: "X"},
    {id: "intr", name: "Faiz xərci", short: "Faiz", type: "X"},
    {id: "depr", name: "Amortizasiya xərci", short: "Amort. xərci", type: "X"},
];
export const BY_ID = Object.fromEntries(ACCOUNTS.map(a => [a.id, a]));
export const isAccount = id => typeof id === "string" && Object.prototype.hasOwnProperty.call(BY_ID, id);
/** Hesabın artdığı tərəf: "dr" və ya "cr". */
export const normalSide = id => { const a = BY_ID[id]; return (a.type === "A" || a.type === "X") !== !!a.contra ? "dr" : "cr"; };

export function seeded(seed) {
    let s = (Math.floor(seed) >>> 0) || 1;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const BASE = [
    ["cash", "cap", 20000, "Təsisçi firmanın bank hesabına {a} ₼ qoydu."],
    ["cash", "loan", 10000, "Bankdan {a} ₼ kredit götürüldü, pul hesaba daxil oldu."],
    ["equip", "cash", 12000, "Vitrin və kassa aparatı alındı, {a} ₼ dərhal ödənildi."],
    ["inv", "pay", 8000, "Təchizatçıdan {a} ₼-lıq mal alındı, pulu sonra ödəniləcək."],
    ["rent", "cash", 1500, "Mağazanın bu aylıq icarə haqqı ödənildi: {a} ₼."],
    ["cash", "rev", 6000, "Mal nağd satıldı: alıcılar {a} ₼ ödədi."],
    ["cogs", "inv", 3600, "Nağd satılan malın maya dəyəri anbardan silindi: {a} ₼."],
    ["recv", "rev", 4000, "Mal nisyə satıldı: alıcı {a} ₼-ı sonra ödəyəcək."],
    ["cogs", "inv", 2400, "Nisyə satılan malın maya dəyəri anbardan silindi: {a} ₼."],
    ["pay", "cash", 5000, "Təchizatçıya borcun {a} ₼-ı ödənildi."],
    ["cash", "recv", 2500, "Nisyə alan alıcı borcunun {a} ₼-nı ödədi."],
    ["wage", "cash", 1800, "İşçilərə bu ayın əməkhaqqı ödənildi: {a} ₼."],
    ["intr", "cash", 150, "Banka kreditin aylıq faizi ödənildi: {a} ₼."],
    ["depr", "accdep", 200, "Avadanlığın aylıq amortizasiyası hesablandı: {a} ₼."],
];
export const STEPS = BASE.length;
const money = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Ayın əməliyyatları. seed = 1 — əsas rəqəmlər; başqa toxumda məbləğlər bir az dəyişir, məntiq eynidir. */
export function makeMonth(seed = 1) {
    const rng = seeded(seed * 7919 + 11), k = seed === 1 ? () => 1 : () => 0.8 + 0.5 * rng();
    const r100 = v => Math.max(100, Math.round(v / 100) * 100);
    const a = BASE.map(b => b[2]);
    if (seed !== 1) {
        a[0] = r100(20000 * k()); a[1] = r100(10000 * k()); a[2] = Math.min(r100(12000 * k()), a[0] + a[1] - 3000); a[2] = Math.round(a[2] / 600) * 600;
        a[3] = r100(8000 * k()); a[4] = r100(1500 * k()); a[5] = r100(6000 * k()); a[6] = Math.min(r100(a[5] * 0.6), a[3] - 200);
        a[7] = r100(4000 * k()); a[8] = Math.min(r100(a[7] * 0.6), a[3] - a[6]); a[9] = Math.min(r100(5000 * k()), a[3]);
        a[10] = Math.min(r100(2500 * k()), a[7]); a[11] = r100(1800 * k()); a[12] = Math.round(a[1] * 0.015 / 10) * 10; a[13] = a[2] / 60;
    }
    return BASE.map((b, i) => ({n: i + 1, dr: b[0], cr: b[1], amt: a[i], text: b[3].replace("{a}", money(a[i]))}));
}

/** Yazılışlar siyahısından hesab dövriyyələri. Tək tərəfli yazılış (dr və ya cr = null) audit üçündür. */
export function balances(entries) {
    const out = Object.fromEntries(ACCOUNTS.map(a => [a.id, {dr: 0, cr: 0, bal: 0, lines: []}]));
    entries.forEach((e, i) => {
        if (!e || !(e.amt > 0)) return;
        if (isAccount(e.dr)) { out[e.dr].dr += e.amt; out[e.dr].lines.push({side: "dr", amt: e.amt, n: e.n ?? i + 1}); }
        if (isAccount(e.cr)) { out[e.cr].cr += e.amt; out[e.cr].lines.push({side: "cr", amt: e.amt, n: e.n ?? i + 1}); }
    });
    for (const a of ACCOUNTS) { const o = out[a.id]; o.bal = normalSide(a.id) === "dr" ? o.dr - o.cr : o.cr - o.dr; }
    return out;
}

/** Hesabatların yekunları. equity — kapital + ayın mənfəəti. */
export function totals(entries) {
    const b = balances(entries), sum = f => ACCOUNTS.filter(f).reduce((s, a) => s + b[a.id].bal * (a.contra ? -1 : 1), 0);
    const revenue = sum(a => a.type === "R"), expense = sum(a => a.type === "X"), profit = revenue - expense;
    const assets = sum(a => a.type === "A"), liab = sum(a => a.type === "L"), capital = sum(a => a.type === "E");
    const drSum = ACCOUNTS.reduce((s, a) => s + b[a.id].dr, 0), crSum = ACCOUNTS.reduce((s, a) => s + b[a.id].cr, 0);
    return {b, revenue, expense, profit, assets, liab, capital, equity: capital + profit, drSum, crSum, balanced: Math.abs(drSum - crSum) < 1e-9, gap: assets - liab - capital - profit};
}

/** Sınaq balansı: hər hesabın qalığı debet və ya kredit sütununda. */
export function trial(entries) {
    const b = balances(entries);
    return ACCOUNTS.map(a => { const net = b[a.id].dr - b[a.id].cr; return {id: a.id, name: a.name, dr: net > 0 ? net : 0, cr: net < 0 ? -net : 0}; }).filter(r => r.dr || r.cr);
}

/** Tələbənin yazılışı düzgündürmü? why: "empty" | "same" | "swap" (tərəflər tərsinə) | "dr" | "cr" | "both". */
export function check(op, entry) {
    if (!entry || !isAccount(entry.dr) || !isAccount(entry.cr)) return {ok: false, why: "empty"};
    if (entry.dr === entry.cr) return {ok: false, why: "same"};
    if (entry.dr === op.dr && entry.cr === op.cr) return {ok: true, why: ""};
    if (entry.dr === op.cr && entry.cr === op.dr) return {ok: false, why: "swap"};
    return {ok: false, why: entry.dr !== op.dr && entry.cr !== op.cr ? "both" : entry.dr !== op.dr ? "dr" : "cr"};
}

/** Düzgün yazılışın izahı (cavabdan sonra göstərilir). */
export function explain(op) {
    const part = (id, side) => { const a = BY_ID[id], up = normalSide(id) === side; return `«${a.name}» — ${a.contra ? "aktivi azaldan hesab" : TYPES[a.type].name.toLowerCase()}, ${up ? "artır" : "azalır"} → ${side === "dr" ? "debet" : "kredit"}`; };
    return `${part(op.dr, "dr")}; ${part(op.cr, "cr")}.`;
}
/** Səhv cəhddən sonra cavabı deməyən ipucu. */
export function hint(why) {
    return {
        empty: "Əvvəlcə bir hesabın debetini, o biri hesabın kreditini seçin.",
        same: "Debet və kredit eyni hesab ola bilməz: əməliyyat iki hesaba toxunur.",
        swap: "Hesablar düzdür, tərəflər tərsinədir. Aktiv və xərc debetlə, öhdəlik, kapital və gəlir kreditlə artır.",
        dr: "Kredit düzdür, debet hesabı yox. Nə artdı və ya hansı borc azaldı?",
        cr: "Debet düzdür, kredit hesabı yox. Pul haradan gəldi və ya nə azaldı?",
        both: "Hər iki hesab səhvdir. Sənədi yenidən oxuyun: nə artdı, nə azaldı?",
    }[why] || "";
}

export const ERROR_KINDS = {
    swap: "debet və kredit tərsinə yazılıb",
    account: "xərc avadanlıq hesabına yazılıb",
    amount: "məbləğin rəqəmləri yerdəyişib",
    onesided: "kredit tərəfi yazılmayıb",
};
/** Rəqəmlərin yerdəyişməsi: fərq həmişə 9-a bölünür (2 400 → 4 200). */
export function transpose(v) {
    const s = String(v), i = s.search(/[1-9]/), j = i + 1;
    if (i < 0 || j >= s.length || s[i] === s[j]) return v + 900;
    return Number(s.slice(0, i) + s[j] + s[i] + s.slice(j + 1));
}

/** Təcrübəçinin jurnalı: düzgün ay + dörd müxtəlif səhv. errors: {sətir indeksi: növ}. */
export function makeAudit(seed = 1) {
    const ops = makeMonth(seed + 100), rng = seeded(seed * 104729 + 5), pick = list => list[Math.floor(rng() * list.length)];
    const errors = {}, free = list => list.filter(i => !(i in errors));
    errors[pick([4, 11, 12])] = "account";                       // icarə / əməkhaqqı / faiz → «Avadanlıq»
    errors[pick(free([2, 9, 10, 5]))] = "swap";
    errors[pick(free([6, 8, 3, 7].filter(i => transpose(ops[i].amt) !== ops[i].amt)))] = "amount";
    errors[pick(free([13, 11, 4, 12, 9]))] = "onesided";
    const booked = ops.map((o, i) => {
        const e = {n: o.n, dr: o.dr, cr: o.cr, amt: o.amt}, k = errors[i];
        if (k === "swap") { e.dr = o.cr; e.cr = o.dr; } else if (k === "account") e.dr = "equip"; else if (k === "amount") e.amt = transpose(o.amt); else if (k === "onesided") e.cr = null;
        return e;
    });
    return {seed, ops, booked, errors};
}

/** Auditin vəziyyəti. fixes: {indeks: {dr, cr}} — düzəliş həmişə sənəddəki məbləğlə yazılır. */
export function auditLedger(audit, fixes = {}) {
    return audit.booked.map((e, i) => { const f = fixes[i]; return f && isAccount(f.dr) && isAccount(f.cr) ? {n: e.n, dr: f.dr, cr: f.cr, amt: audit.ops[i].amt, fixed: true} : e; });
}
export function auditScore(audit, fixes = {}) {
    const led = auditLedger(audit, fixes), right = i => led[i].dr === audit.ops[i].dr && led[i].cr === audit.ops[i].cr && led[i].amt === audit.ops[i].amt;
    const errs = Object.keys(audit.errors).map(Number), fixed = errs.filter(right).length;
    const alarms = Object.keys(fixes).map(Number).filter(i => !(i in audit.errors)).length, broken = led.filter((_, i) => !right(i)).length;
    const one = errs.find(i => audit.errors[i] === "onesided"), t = totals(led);
    return {fixed, total: errs.length, alarms, broken, balanced: t.balanced, oneSidedFixed: right(one) && t.balanced, done: broken === 0};
}

/** Mənfəət və aktivlərin cəmi cavabları (±0,5 ₼). */
export const sameMoney = (answer, truth) => Number.isFinite(answer) && Math.abs(answer - truth) <= 0.5;
export function parseMoney(text) {
    const s = String(text ?? "").replace(/[\s₼]/g, "").replace("−", "-").replace(",", ".");
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
export const fmtMoney = v => (v < 0 ? "−" : "") + money(Math.abs(v));
