/* ═══════════════════════════════════════════════════════════════════════════
   Şəxsi elektron imzanın brauzer modulu (apps/digital_signatures/static/digital_signatures/js/personal_sign.js):
   əsl Web Crypto ilə açar, şifrələmə, imza, parolun dəyişməsi və parol qaydası.
   ═══════════════════════════════════════════════════════════════════════════ */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("node:vm");
const nodeCrypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const SCRIPT = fs.readFileSync(
    path.join(ROOT, "apps/digital_signatures/static/digital_signatures/js/personal_sign.js"), "utf8"
);
const PASSWORD = "mavi çinar yarpağı";
const CHALLENGE = { id: "c1", nonce: "ab12", purpose: "enrol" };

function load(crypto) {
    const window = { crypto: crypto, TextEncoder, btoa, atob };
    vm.runInThisContext("(function (window) {" + SCRIPT + "\n})")(window);
    return window.EMSPersonalSign;
}

const api = load(nodeCrypto.webcrypto);
const sha256 = (data) => nodeCrypto.createHash("sha256").update(data).digest("hex");
const bytes = (text) => Buffer.from(text, "base64");

function verify(spki, message, signature) {
    const key = nodeCrypto.createPublicKey({ key: spki, format: "der", type: "spki" });
    return nodeCrypto.verify("sha256", message, { key, dsaEncoding: "ieee-p1363" }, bytes(signature));
}

function storedKey(created) {
    return { blob: created.key_blob, params: created.key_params, fingerprint: sha256(bytes(created.public_key)) };
}

function possession(challenge, spki, blob) {
    return Buffer.from(
        ["ems-esign-" + challenge.purpose + "-v1", challenge.id, challenge.nonce, sha256(spki), sha256(blob)].join("|")
    );
}

const created = api.createKey({ password: PASSWORD, challenge: CHALLENGE });

test("a new key is wrapped with strong parameters and its possession is proved", async () => {
    const key = await created;
    const spki = bytes(key.public_key);
    assert.equal(key.challenge, "c1");
    assert.equal(key.key_params.alg, "A256GCM");
    assert.equal(key.key_params.kdf, "PBKDF2-SHA256");
    assert.ok(key.key_params.iterations >= 600000);
    assert.equal(bytes(key.key_params.salt).length, 16);
    assert.equal(bytes(key.key_params.iv).length, 12);
    assert.ok(verify(spki, possession(CHALLENGE, spki, bytes(key.key_blob)), key.signature));
    const text = JSON.stringify(key);
    assert.ok(!text.includes(PASSWORD) && !text.includes(Buffer.from(PASSWORD).toString("base64")));
    // Şifrli nüsxə açıq PKCS#8 deyil.
    assert.throws(() => nodeCrypto.createPrivateKey({ key: bytes(key.key_blob), format: "der", type: "pkcs8" }));
});

test("sign() returns a raw signature over exactly the prepared bytes", async () => {
    const key = await created;
    const data = Buffer.from("imzalanacaq baytlar");
    const prepared = { to_sign: data.toString("base64"), key: storedKey(key) };
    const result = await api.sign({ prepared, password: PASSWORD });
    assert.deepEqual(Object.keys(result), ["signature"]);
    assert.equal(bytes(result.signature).length, 64);
    assert.ok(verify(bytes(key.public_key), data, result.signature));
});

test("the same password typed with another Unicode form still opens the key", async () => {
    const prepared = { to_sign: "AAAA", key: storedKey(await created) };
    await api.sign({ prepared, password: PASSWORD.normalize("NFD") });
});

test("a wrong password, a swapped fingerprint and bad data are refused", async () => {
    const key = storedKey(await created);
    const sign = (changes, password) =>
        api.sign({ prepared: { to_sign: "AAAA", key: Object.assign({}, key, changes) }, password: password || PASSWORD });
    await assert.rejects(sign({}, "yanlış parol 123"), { code: "wrong_password" });
    await assert.rejects(sign({ fingerprint: "0".repeat(64) }), { code: "wrong_password" });
    await assert.rejects(sign({ params: Object.assign({}, key.params, { iterations: 1000 }) }), { code: "bad_data" });
    await assert.rejects(api.sign({ password: PASSWORD }), { code: "bad_data" });
});

test("changePassword keeps the key and needs the old password", async () => {
    const first = await created;
    const challenge = { id: "c2", nonce: "cd34", purpose: "password" };
    const newPassword = "yağışlı payız axşamı";
    const options = { key: storedKey(first), challenge, oldPassword: PASSWORD, newPassword };
    await assert.rejects(api.changePassword(Object.assign({}, options, { oldPassword: "başqa bir söz" })), {
        code: "wrong_password"
    });
    const changed = await api.changePassword(options);
    const spki = bytes(first.public_key);
    assert.ok(!("public_key" in changed));
    assert.notEqual(changed.key_blob, first.key_blob);
    assert.ok(verify(spki, possession(challenge, spki, bytes(changed.key_blob)), changed.signature));
    const key = { blob: changed.key_blob, params: changed.key_params, fingerprint: sha256(spki) };
    const result = await api.sign({ prepared: { to_sign: "AAAA", key }, password: newPassword });
    assert.ok(verify(spki, bytes("AAAA"), result.signature));
    await assert.rejects(api.sign({ prepared: { to_sign: "AAAA", key }, password: PASSWORD }), {
        code: "wrong_password"
    });
});

test("short and simple passwords are refused", () => {
    assert.equal(api.passwordProblem("qısa parol"), "short");
    for (const text of ["123456789012", "aaaaaaaaaaaa", "abcdefghijkl", "qwertyuiop12", "Password2026", "111122223333",
        "abcabcabcabc", "198519851985", "abababababab"]) {
        assert.equal(api.passwordProblem(text), "simple", text);
    }
    assert.equal(api.passwordProblem("AyselMəmmədova1", ["Aysel", "Məmmədova"]), "simple");
    for (const text of [PASSWORD, "yağışlı payız axşamı", "Tr7!kd92#mWq", "beş alma, üç armud"]) {
        assert.equal(api.passwordProblem(text, ["Aysel"]), "", text);
    }
});

test("a browser without Web Crypto gets a clear code", async () => {
    const old = load(undefined);
    assert.equal(old.isSupported(), false);
    await assert.rejects(old.createKey({ password: PASSWORD, challenge: CHALLENGE }), { code: "unsupported" });
});
