// «Alətlər» paneli: mətni çevirən kiçik proqramlar. Açar və qat haqqında qərarı istifadəçi verir.
import {copyText, el, segmented} from "../shared/dom.js";
import * as codec from "./codec.js";

const line = (key, text) => el("div.cf-try", {}, el("b", {}, key), el("span", {}, text));
const TOOLS = {
    base64: {name: "Base64", modes: [["d", "Aç"], ["e", "Kodla"]], run: (t, f) => (f.mode === "e" ? codec.b64encode(t) : codec.b64decode(t))},
    hex: {name: "Hex", modes: [["d", "Mətnə"], ["e", "Hex-ə"]], run: (t, f) => (f.mode === "e" ? codec.hexEncode(t) : codec.fromBytes(codec.hexBytes(t)))},
    binary: {name: "İkilik", modes: [["d", "Mətnə"], ["e", "0 və 1-ə"]], run: (t, f) => (f.mode === "e" ? codec.binaryEncode(t) : codec.binaryDecode(t))},
    caesar: {name: "Sezar", run: t => codec.caesarAll(t.slice(0, 400)).map(v => line(`−${v.key}`, v.text))},
    vigenere: {name: "Vijener", modes: [["d", "Aç"], ["e", "Şifrələ"]], fields: [["key", "Açar söz"]], run: (t, f) => codec.vigenere(t, f.key || "", f.mode !== "e")},
    xor: {name: "XOR", hint: "Hex baytlarını yapışdırın — 256 açarın hamısı yoxlanılır.", run: t => {
        const found = codec.xorAll(codec.hexBytes(t)).slice(0, 12);
        if (!found.length) throw new Error("Heç bir açar oxunan mətn vermədi.");
        return found.map(v => line(`0x${v.key.toString(16).padStart(2, "0")}`, v.text));
    }},
    invisible: {name: "Görünməz simvollar", hint: "U+200B = 0, U+200C = 1.", run: t => {
        const bits = codec.invisibleBits(t);
        return [line("Say", String(bits.length)), line("Bitlər", bits)];
    }},
    rsa: {name: "RSA", hint: "Bloklar hər sətirdə bir ədəddir.", fields: [["n", "n"], ["e", "e"]], run: (t, f) => {
        const r = codec.rsaSolve(f.n || "", f.e || "", t);
        return [line("p · q", `${r.p} · ${r.q}`), line("d", r.d), line("Bloklar", r.numbers.join("  ")), line("Mətn", r.text)];
    }},
};

export function createTools({toast}) {
    let current = "base64";
    const values = {mode: "d"};
    const input = el("textarea.cf-tool-in", {rows: 4, spellcheck: false, "aria-label": "Çevriləcək mətn", placeholder: "Mətni bura yapışdırın", oninput: run});
    const extra = el("div.cf-tool-extra"), hint = el("p.cf-muted"), out = el("div.cf-tool-out", {role: "status", tabIndex: 0, "aria-label": "Alətin nəticəsi"});
    let plain = "";
    const names = segmented("cf", "Alət", Object.entries(TOOLS).map(([id, t]) => [id, t.name]), current, pick);
    const copy = el("button.cf-link", {onclick: async () => toast((await copyText(plain)) ? "Köçürüldü" : "Köçürmək alınmadı")}, "Nəticəni köçür");
    const chain = el("button.cf-link", {onclick: () => { input.value = plain; run(); }}, "Nəticəni girişə qoy");
    const node = el("section.cf-tools", {"aria-label": "Alətlər"}, el("h4", {}, "Alətlər"), names.node, hint, extra, input, out, el("div.cf-row", {}, chain, copy));

    function pick(id) {
        current = id;
        const tool = TOOLS[id];
        hint.textContent = tool.hint || "";
        hint.hidden = !tool.hint;
        values.mode = "d";
        extra.replaceChildren(
            ...(tool.modes ? [segmented("cf", "İstiqamət", tool.modes, "d", mode => { values.mode = mode; run(); }).node] : []),
            ...(tool.fields || []).map(([key, name]) => el("label.cf-field", {}, el("span", {}, name), el("input", {value: values[key] || "", autocomplete: "off", spellcheck: false, oninput: e => { values[key] = e.target.value; run(); }}))));
        run();
    }
    function run() {
        plain = "";
        out.classList.remove("is-err");
        if (!input.value.trim() && !/[\u200b\u200c]/.test(input.value)) out.replaceChildren(el("span.cf-muted", {}, "Nəticə burada görünəcək."));
        else {
            try {
                const result = TOOLS[current].run(input.value, values);
                if (typeof result === "string") { plain = result; out.replaceChildren(result); }
                else { plain = result.at(-1).lastChild.textContent; out.replaceChildren(...result); }
            } catch (err) { out.classList.add("is-err"); out.replaceChildren(err.message); }
        }
        const many = current === "caesar" || current === "xor";
        copy.hidden = chain.hidden = !plain || many;
    }
    pick(current);
    return {node, load(text) { input.value = text; run(); input.focus(); }};
}
