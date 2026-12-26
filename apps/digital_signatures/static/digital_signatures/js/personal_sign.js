/**
 * EMSPersonalSign — işçinin şəxsi elektron imzasının brauzer tərəfi.
 *
 * Gizli açar burada yaranır və BURADA imza parolu ilə şifrlənir; serverə yalnız şifrli nüsxə, açıq açar və imzalar
 * gedir. Modul heç nə soruşmur, DOM-a və şəbəkəyə toxunmur, heç nəyi yaddaşda (localStorage və s.) saxlamır.
 *
 *   EMSPersonalSign.sign({ prepared, password }) → Promise<{ signature }>
 *       prepared — serverin `prepare_person_signature(...).for_browser()` JSON-u.
 *
 * İmza bölməsinin özü üçün:
 *   EMSPersonalSign.createKey({ password, challenge })            → müraciət üçün sahələr
 *   EMSPersonalSign.changePassword({ key, challenge, oldPassword, newPassword })
 *   EMSPersonalSign.passwordProblem(password, forbiddenWords)     → "" | "short" | "simple"
 *
 * Xəta `error.code` ilə gəlir: "wrong_password" | "unsupported" | "bad_data".
 */
(function (window) {
    "use strict";

    if (window.EMSPersonalSign) { return; }

    var ITERATIONS = 1000000;
    var MIN_ITERATIONS = 600000;
    var MIN_LENGTH = 12;
    var MIN_UNPREDICTABLE = 8;
    var CURVE = { name: "ECDSA", namedCurve: "P-256" };
    var SIGNING = { name: "ECDSA", hash: "SHA-256" };
    var KEYBOARD = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "qüertyuiopöğ", "asdfghjklıə", "zxcvbnmçş", "1234567890"];
    var COMMON = ["password", "parol", "sifre", "şifrə", "azerbaycan", "azərbaycan", "universitet", "university",
        "elektron", "imza", "admin", "welcome", "salam"];

    function fail(code) {
        var error = new Error("EMSPersonalSign: " + code);
        error.code = code;
        return error;
    }

    function subtle() {
        var api = window.crypto && window.crypto.subtle;
        if (!api) { throw fail("unsupported"); }
        return api;
    }

    function utf8(text) { return new window.TextEncoder().encode(text); }

    function toBase64(buffer) {
        var bytes = new Uint8Array(buffer);
        var text = "";
        for (var i = 0; i < bytes.length; i += 1) { text += String.fromCharCode(bytes[i]); }
        return window.btoa(text);
    }

    function fromBase64(text) {
        var raw;
        try {
            raw = window.atob(String(text));
        } catch (error) {
            throw fail("bad_data");
        }
        var bytes = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i += 1) { bytes[i] = raw.charCodeAt(i); }
        return bytes;
    }

    function toHex(buffer) {
        return Array.prototype.map.call(new Uint8Array(buffer), function (byte) {
            return ("0" + byte.toString(16)).slice(-2);
        }).join("");
    }

    function wipe(buffer) {
        if (buffer) { new Uint8Array(buffer.buffer || buffer).fill(0); }
    }

    async function sha256Hex(data) { return toHex(await subtle().digest("SHA-256", data)); }

    /* Eyni hərf müxtəlif klaviaturalarda fərqli kodlaşa bilər — NFKC eyni parolu eyni baytlara gətirir. */
    async function wrappingKey(password, salt, iterations) {
        var secret = utf8(String(password).normalize("NFKC"));
        try {
            var base = await subtle().importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
            return await subtle().deriveKey(
                { name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: iterations },
                base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
            );
        } finally {
            wipe(secret);
        }
    }

    /* Şifrli nüsxə öz açıq açarına bağlanır: serverdə başqa açarın nüsxəsi ilə dəyişdirilsə açılmır. */
    function binding(fingerprint) { return utf8("ems-esign-key-v1|" + fingerprint); }

    async function lock(pkcs8, password, fingerprint) {
        var salt = window.crypto.getRandomValues(new Uint8Array(16));
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        var key = await wrappingKey(password, salt, ITERATIONS);
        var blob = await subtle().encrypt(
            { name: "AES-GCM", iv: iv, additionalData: binding(fingerprint) }, key, pkcs8
        );
        return {
            blob: blob,
            params: {
                alg: "A256GCM", kdf: "PBKDF2-SHA256", iterations: ITERATIONS, salt: toBase64(salt), iv: toBase64(iv)
            }
        };
    }

    async function unlock(key, password) {
        var params = key && key.params;
        if (!params || params.alg !== "A256GCM" || params.kdf !== "PBKDF2-SHA256" ||
            !(params.iterations >= MIN_ITERATIONS)) {
            throw fail("bad_data");
        }
        var wrapping = await wrappingKey(password, fromBase64(params.salt), params.iterations);
        try {
            return await subtle().decrypt(
                { name: "AES-GCM", iv: fromBase64(params.iv), additionalData: binding(key.fingerprint) },
                wrapping, fromBase64(key.blob)
            );
        } catch (error) {
            throw error.code === "bad_data" ? error : fail("wrong_password");
        }
    }

    function importPrivate(pkcs8) { return subtle().importKey("pkcs8", pkcs8, CURVE, false, ["sign"]); }

    async function possession(privateKey, challenge, publicFingerprint, blob) {
        var text = [
            "ems-esign-" + challenge.purpose + "-v1", challenge.id, challenge.nonce, publicFingerprint,
            await sha256Hex(blob)
        ].join("|");
        return toBase64(await subtle().sign(SIGNING, privateKey, utf8(text)));
    }

    async function sign(options) {
        var prepared = options && options.prepared;
        if (!prepared || !prepared.to_sign || !prepared.key) { throw fail("bad_data"); }
        var data = fromBase64(prepared.to_sign);
        var pkcs8 = await unlock(prepared.key, options.password);
        try {
            var privateKey = await importPrivate(pkcs8);
            return { signature: toBase64(await subtle().sign(SIGNING, privateKey, data)) };
        } finally {
            wipe(pkcs8);
        }
    }

    async function createKey(options) {
        var pair = await subtle().generateKey(CURVE, true, ["sign", "verify"]);
        var spki = await subtle().exportKey("spki", pair.publicKey);
        var pkcs8 = await subtle().exportKey("pkcs8", pair.privateKey);
        try {
            var fingerprint = await sha256Hex(spki);
            var locked = await lock(pkcs8, options.password, fingerprint);
            return {
                challenge: options.challenge.id,
                public_key: toBase64(spki),
                key_blob: toBase64(locked.blob),
                key_params: locked.params,
                signature: await possession(pair.privateKey, options.challenge, fingerprint, locked.blob)
            };
        } finally {
            wipe(pkcs8);
        }
    }

    async function changePassword(options) {
        var pkcs8 = await unlock(options.key, options.oldPassword);
        try {
            var locked = await lock(pkcs8, options.newPassword, options.key.fingerprint);
            return {
                challenge: options.challenge.id,
                key_blob: toBase64(locked.blob),
                key_params: locked.params,
                signature: await possession(
                    await importPrivate(pkcs8), options.challenge, options.key.fingerprint, locked.blob
                )
            };
        } finally {
            wipe(pkcs8);
        }
    }

    /* ── İmza parolunun qaydası ─────────────────────────────────────────── */

    function inKeyboardRow(a, b) {
        return KEYBOARD.some(function (row) {
            var at = row.indexOf(a);
            return at >= 0 && (row.charAt(at + 1) === b || (at > 0 && row.charAt(at - 1) === b));
        });
    }

    /* Təkrar, ardıcıl (abc, 321) və klaviatura sırası ilə yazılan simvollar «gözlənilməz» sayılmır. */
    function unpredictable(text) {
        var count = 0;
        var seen = {};
        for (var i = 0; i < text.length; i += 1) {
            var step = i ? Math.abs(text.charCodeAt(i) - text.charCodeAt(i - 1)) : 9;
            var pair = text.slice(Math.max(0, i - 2), i + 1);
            var repeated = i > 1 && seen[pair];
            seen[pair] = true;
            if (step > 1 && !repeated && !(i && inKeyboardRow(text.charAt(i - 1), text.charAt(i)))) { count += 1; }
        }
        return count;
    }

    function passwordProblem(password, forbiddenWords) {
        var text = String(password || "").normalize("NFKC");
        if (Array.from(text).length < MIN_LENGTH) { return "short"; }
        text = text.toLowerCase();
        COMMON.concat(forbiddenWords || []).forEach(function (word) {
            word = String(word || "").normalize("NFKC").toLowerCase().trim();
            if (word.length > 2) { text = text.split(word).join(""); }
        });
        if (/^\d*$/.test(text) || new Set(text).size < 6) { return "simple"; }
        return unpredictable(text) < MIN_UNPREDICTABLE ? "simple" : "";
    }

    window.EMSPersonalSign = Object.freeze({
        sign: sign,
        createKey: createKey,
        changePassword: changePassword,
        passwordProblem: passwordProblem,
        isSupported: function () { return !!(window.crypto && window.crypto.subtle && window.TextEncoder); }
    });
})(window);
