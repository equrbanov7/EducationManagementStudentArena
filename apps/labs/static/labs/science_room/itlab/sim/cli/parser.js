// NOS CLI — deklarativ əmr ağacı: qısaltma (unikal prefiks), «?» köməyi və Tab tamamlaması buradan pulsuz gəlir.
//
// Naxış dili (bir sətir = bir əmr forması):
//   "ip address <ip:ip> <mask:mask>"       açar sözlər + parametrlər <ad:tip>
//   "[no] shutdown"                         kvadrat mötərizə = isteğe bağlı qrup (iç-içə ola bilər)
//   "switchport mode <mode:access|trunk>"  sadalama: açar sözlər kimi qısaldılır, dəyər args.mode-a düşür
//   "<n:1-4094>"                            tam ədəd aralığı        "<text:line>"  sətrin qalanı
// Tiplər: ip, mask, word, line, if (interfeys adı — 1 və ya 2 token), aralıq a-b, sadalama a|b|c.
import {columns, isIp} from "./util.js";

/** Sətri tokenlərə bölür; hər tokenin sətirdəki mövqeyi saxlanır (xəta oxu «^» üçün). */
export function tokenize(line) {
    const out = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(line))) out.push({text: m[0], pos: m.index});
    return out;
}

const TYPES = {
    ip: {label: "A.B.C.D", help: "IP address", parse: (toks, i) => (isIp(toks[i].text) ? {n: 1, value: toks[i].text} : null)},
    mask: {label: "A.B.C.D", help: "IP subnet mask", parse: (toks, i) => (isIp(toks[i].text) ? {n: 1, value: toks[i].text} : null)},
    wild: {label: "A.B.C.D", help: "Wildcard bits", parse: (toks, i) => (isIp(toks[i].text) ? {n: 1, value: toks[i].text} : null)},
    word: {label: "WORD", help: "", parse: (toks, i) => ({n: 1, value: toks[i].text})},
    line: {label: "LINE", help: "", parse: (toks, i, env) => ({n: toks.length - i, value: env.line.slice(toks[i].pos).trimEnd()})},
};

/** Əlavə parametr tipi qeydiyyatı (məs. "if" — ifnames.js verir). */
export function defineType(name, spec) { TYPES[name] = spec; }

function paramSpec(type) {
    const range = /^(\d+)-(\d+)$/.exec(type);
    if (range) {
        const lo = Number(range[1]), hi = Number(range[2]);
        return {
            label: `<${lo}-${hi}>`, help: "",
            parse: (toks, i) => (/^\d+$/.test(toks[i].text) && Number(toks[i].text) >= lo && Number(toks[i].text) <= hi
                ? {n: 1, value: Number(toks[i].text)} : null),
        };
    }
    if (!TYPES[type]) throw new Error(`cli: naməlum parametr tipi "${type}"`);
    return TYPES[type];
}

// Naxış → variantlar (isteğe bağlı qruplar və sadalamalar açılır). Element: {kw, set?} | {name, type}
function parsePattern(pattern) {
    const parts = pattern.match(/\[|\]|<[^>]+>|[^\s[\]]+/g) || [];
    let pos = 0;
    function seq() {
        let variants = [[]];
        while (pos < parts.length && parts[pos] !== "]") {
            const part = parts[pos++];
            if (part === "[") {
                const inner = seq();
                pos++;                                       // "]"
                variants = variants.flatMap(v => [v, ...inner.map(x => [...v, ...x])]);
                continue;
            }
            const pm = /^<(\w+):([^>]+)>$/.exec(part);
            let items;
            if (pm && pm[2].includes("|")) items = pm[2].split("|").map(w => ({kw: w, set: [pm[1], w]}));
            else if (pm) items = [{name: pm[1], type: pm[2]}];
            else items = [{kw: part}];
            variants = variants.flatMap(v => items.map(item => [...v, item]));
        }
        return variants;
    }
    return seq();
}

const newNode = () => ({kws: [], params: [], run: null});

/**
 * Bir rejimin əmr ağacı. `words` — açar söz izahları: {"ip": "…", "ip address": "…"} (əvvəl tam yol, sonra tək söz).
 * add(pattern, help, run): help son açar sözün/parametrin izahıdır; run(c, args) işləyici.
 */
export function grammar(words = {}) {
    const root = newNode();
    const dict = {...words};
    const helpOf = (path, word) => dict[[...path, word].join(" ")] ?? dict[word] ?? "";

    function add(pattern, help, run) {
        for (const variant of parsePattern(pattern)) {
            let node = root;
            const path = [];
            variant.forEach((item, idx) => {
                const last = idx === variant.length - 1;
                let edge;
                if (item.kw !== undefined) {
                    edge = node.kws.find(e => e.word === item.kw);
                    if (!edge) node.kws.push(edge = {word: item.kw, set: item.set || null, help: "", node: newNode()});
                    if (!edge.help) edge.help = (last && !item.set && help) || helpOf(path, item.kw);
                } else {
                    edge = node.params.find(e => e.name === item.name && e.type === item.type);
                    if (!edge) node.params.push(edge = {name: item.name, type: item.type, spec: paramSpec(item.type), help: "", node: newNode()});
                    if (!edge.help) edge.help = dict[`<${item.name}>`] || (last && help) || edge.spec.help || "";
                }
                path.push(item.kw ?? `<${item.name}>`);
                node = edge.node;
            });
            node.run = run;
            node.help = help;
        }
    }
    return {root, add, words: dict};
}

function step(node, toks, i, env) {
    const text = toks[i].text.toLowerCase();
    const exact = node.kws.filter(e => e.word === text);
    const pref = exact.length ? exact : node.kws.filter(e => e.word.startsWith(text));
    if (pref.length === 1) return {edge: pref[0], n: 1};
    if (pref.length > 1) return {error: "ambiguous"};
    for (const edge of node.params) {
        const got = edge.spec.parse(toks, i, env);
        if (got) return {edge, n: got.n, value: got.value};
    }
    return {error: "invalid"};
}

/**
 * Tokenləri ağacda gəzir. Nəticə: {ok, node, args, used} | {error:"invalid"|"ambiguous"|"incomplete", pos, at}
 * `partial` → son tokeni yerinə yetirmədən dayan (kömək/tamamlama üçün düyünü qaytarır).
 */
export function walk(gram, line, env = {}, {upto = null} = {}) {
    const toks = tokenize(line);
    const end = upto === null ? toks.length : upto;
    const scope = {...env, line};
    const args = {};
    let node = gram.root;
    let i = 0;
    while (i < end) {
        const res = step(node, toks, i, scope);
        if (res.error) return {error: res.error, pos: toks[i].pos, at: i, node, args};
        if (res.edge.set) args[res.edge.set[0]] = res.edge.set[1];
        else if (res.edge.name) { args[res.edge.name] = res.value; (args._at ||= {})[res.edge.name] = toks[i].pos; }
        else (args._kw ||= []).push(res.edge.word);
        node = res.edge.node;
        i += res.n;
    }
    return {ok: true, node, args, toks};
}

/** Əmri təhlil edir: {run, args} və ya xəta {error, pos}. */
export function parse(gram, line, env) {
    const res = walk(gram, line, env);
    if (res.error) return res;
    if (!res.node.run) return {error: "incomplete", pos: line.length, node: res.node};
    const args = res.args;
    args.has = word => (args._kw || []).includes(word);
    args.no = (args._kw || [])[0] === "no";
    return {ok: true, run: res.node.run, args};
}

function describe(node) {
    const rows = [...node.kws].sort((a, b) => a.word.localeCompare(b.word)).map(e => [e.word, e.help]);
    for (const p of node.params) {
        if (p.spec.rows) rows.push(...p.spec.rows());
        else rows.push([p.spec.label, p.help]);
    }
    if (node.run) rows.push(["<cr>", ""]);
    const width = Math.max(...rows.map(r => r[0].length), 4) + 2;
    return rows.map(([word, text]) => `  ${word.padEnd(width)}${text}`.trimEnd());
}

/**
 * «?» köməyi. Sətir boşluqla bitirsə → növbəti tokenlərin izahlı siyahısı; yoxsa → son sözlə başlayan açar sözlər.
 * Qaytarır: sətirlər massivi; tanınmayan sətir üçün null (çağıran tərəf xəta çap edir).
 */
export function helpAt(gram, line, env) {
    const toks = tokenize(line);
    const open = !toks.length || /\s$/.test(line);
    if (open) {
        const res = walk(gram, line, env);
        if (res.error) return null;
        return describe(res.node);
    }
    const res = walk(gram, line, env, {upto: toks.length - 1});
    if (res.error) return null;
    const last = toks[toks.length - 1].text.toLowerCase();
    const words = res.node.kws.filter(e => e.word.startsWith(last)).map(e => e.word).sort();
    if (words.length) return columns(words);
    const labels = res.node.params.map(p => p.spec.label);
    const typed = step(res.node, toks, toks.length - 1, {...env, line});
    return !typed.error && labels.length ? columns(labels) : null;
}

/** Tab: son söz unikaldırsa tamamlanır (+ boşluq); bir neçə variant varsa ümumi prefiks + variant siyahısı. */
export function completeAt(gram, line, env) {
    const toks = tokenize(line);
    if (!toks.length || /\s$/.test(line)) return {line, options: []};
    const res = walk(gram, line, env, {upto: toks.length - 1});
    if (res.error) return {line, options: []};
    const lastTok = toks[toks.length - 1];
    const last = lastTok.text.toLowerCase();
    const words = res.node.kws.filter(e => e.word.startsWith(last)).map(e => e.word).sort();
    if (!words.length) return {line, options: []};
    const head = line.slice(0, lastTok.pos);
    if (words.length === 1) return {line: `${head}${words[0]} `, options: []};
    let common = words[0];
    for (const w of words) while (!w.startsWith(common)) common = common.slice(0, -1);
    return {line: head + (common.length > last.length ? common : lastTok.text), options: words};
}

/** Standart xəta sətirləri (oxun mövqeyi: prompt uzunluğu + tokenin mövqeyi). */
export function errorLines(res, promptLen) {
    if (res.error === "incomplete") return ["% Incomplete command."];
    if (res.error === "ambiguous") return [`% Ambiguous command:  "${(res.line || "").trim()}"`];
    return [`${" ".repeat(promptLen + res.pos)}^`, "% Invalid input detected at '^' marker.", ""];
}
