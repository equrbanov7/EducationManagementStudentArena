"""CTF otağının tapşırıqları (2026-12-25): hər biri həll oluna bilir, cavab materialda açıq görünmür."""

import base64
import io
import json
import re
import zipfile

from django.test import SimpleTestCase

from PIL import Image

from apps.labs.science import ctf
from apps.labs.science.ctf import crypto, forensics, logic, network

USERS = (1, 2, 77, 90125)


def _json(challenge, user):
    return json.dumps(challenge.parts(challenge.puzzle(user)), ensure_ascii=False)


def _body(challenge, user, index=0):
    return challenge.parts(challenge.puzzle(user))[index]["body"]


def _sim(challenge, user, path, *, cookies=None, form=None):
    request = {"method": "POST" if form else "GET", "path": path, "cookies": cookies or {}, "form": form or {}}
    return challenge.sim(challenge.puzzle(user), request)


def _text(page):
    return " ".join(block.get("text", "") for block in page["blocks"])


class CtfRegistryTests(SimpleTestCase):
    def test_every_category_has_three_or_more_with_unique_ids(self):
        ids = [c.id for c in ctf.CHALLENGES]
        self.assertEqual(len(ids), len(set(ids)))
        for category in ctf.CATEGORIES:
            own = [c for c in ctf.CHALLENGES if c.category == category]
            self.assertGreaterEqual(len(own), 3, category)
            self.assertEqual([c.level for c in own], sorted(c.level for c in own), "asandan çətinə")
        for c in ctf.CHALLENGES:
            self.assertEqual(len(c.hints), 3)
            self.assertTrue(c.why and c.protect and c.story)
            self.assertTrue(all(ord(ch) < 128 for ch in c.word), c.id)

    def test_answer_is_personal_stable_and_never_plain_in_the_material(self):
        for c in ctf.CHALLENGES:
            with self.subTest(c.id):
                answers = {c.answer(c.puzzle(user)) for user in USERS}
                self.assertGreater(len(answers), 1)
                puzzle = c.puzzle(7)
                answer = c.answer(puzzle)
                self.assertEqual(answer, c.answer(c.puzzle(7)))
                self.assertEqual(_json(c, 7), _json(c, 7), "material sabitdir")
                self.assertNotIn(answer, _json(c, 7))
                self.assertNotIn(answer, json.dumps(ctf.summary(c), ensure_ascii=False))
                if c.file:
                    self.assertNotIn(answer.encode(), c.file(puzzle)[2])
                if c.sim:
                    self.assertNotIn(answer, json.dumps(_sim(c, 7, "/"), ensure_ascii=False))

    def test_answer_check_is_lenient_only_about_form(self):
        c = ctf.BY_ID["caesar"]
        flag = c.puzzle(5).flag
        for ok in (flag, f"  {flag.upper()} ", flag[4:-1]):
            self.assertTrue(c.is_correct(5, ok), ok)
        for bad in ("", "WCU{}", flag[:-2] + "}", c.puzzle(6).flag, "ə" * 40):
            self.assertFalse(c.is_correct(5, bad), bad)

    def test_explanation_only_after_solving(self):
        self.assertNotIn("why", ctf.summary(ctf.CHALLENGES[0]))
        self.assertEqual(ctf.summary(ctf.CHALLENGES[0])["hints"], [])


class CtfSolutionTests(SimpleTestCase):
    """Hər tapşırıq yalnız brauzerə gedən materialla, izahda deyilən üsulla həll olunur."""

    def solve(self, challenge_id, solver):
        challenge = ctf.BY_ID[challenge_id]
        for user in USERS:
            with self.subTest(challenge=challenge_id, user=user):
                self.assertTrue(challenge.is_correct(user, solver(challenge, user)))

    @staticmethod
    def _flag(text):
        return re.search(r"WCU\{[^}]+\}", text).group(0)

    def test_crypto(self):
        def caesar(c, u):
            variants = [crypto.shift_text(_body(c, u), [-n]) for n in range(1, 26)]
            return self._flag(next(v for v in variants if v.startswith("Salam!")))

        def onion(c, u):
            hexed = base64.b64decode(_body(c, u)).decode()
            return base64.b64decode(bytes.fromhex(hexed)).decode()

        def xor(c, u):
            data = bytes.fromhex(_body(c, u))
            return self._flag(bytes(b ^ data[0] ^ ord("H") for b in data).decode())

        def vigenere(c, u):
            riddle = _body(c, u, 1)
            key = next(k for k, v in crypto._KEYS.items() if v == riddle)
            return self._flag(crypto.shift_text(_body(c, u), [97 - ord(ch) for ch in key]))

        def rsa(c, u):
            n, e = map(int, re.findall(r"= (\d+)", _body(c, u)))
            p = next(d for d in range(3, int(n**0.5) + 1, 2) if n % d == 0)
            d = pow(e, -1, (p - 1) * (n // p - 1))
            blocks = [pow(int(line), d, n) for line in _body(c, u, 1).split()]
            return b"".join(m.to_bytes((m.bit_length() + 7) // 8, "big") for m in blocks).decode()

        for name, solver in {"caesar": caesar, "onion": onion, "xor": xor, "vigenere": vigenere, "rsa": rsa}.items():
            self.solve(name, solver)

    def test_stego(self):
        def meta(c, u):
            image = Image.open(io.BytesIO(c.file(c.puzzle(u))[2]))
            return base64.b64decode(image.text["Comment"]).decode()

        def invisible(c, u):
            bits = "".join({"\u200b": "0", "\u200c": "1"}.get(ch, "") for ch in _body(c, u))
            return bytes(int(bits[i : i + 8], 2) for i in range(0, len(bits), 8)).decode()

        self.solve("meta", meta)
        self.solve("invisible", invisible)
        # Mavi kanalın son biti: yazı naxışı az sahə tutur və istifadəçiyə görə dəyişir; digər kanallarda yoxdur.
        c = ctf.BY_ID["bits"]
        planes = []
        for user in (1, 2):
            image = Image.open(io.BytesIO(c.file(c.puzzle(user))[2]))
            blue = image.getchannel("B").tobytes()
            plane = bytes(b & 1 for b in blue)
            self.assertTrue(0.01 < sum(plane) / len(plane) < 0.2)
            planes.append(plane)
        self.assertNotEqual(*planes)

    def test_forensics(self):
        c = ctf.BY_ID["signature"]
        data = c.file(c.puzzle(1))[2]
        self.assertEqual(data[:8], bytes(8))
        Image.open(io.BytesIO(b"\x89PNG\r\n\x1a\n" + data[8:])).load()

        def log(c, u):
            lines = _body(c, u).splitlines()
            ip = next(line.split()[0] for line in lines if ".zip" in line)
            failed = [line for line in lines if line.startswith(ip) and " 401 " in line]
            self.assertGreaterEqual(len(failed), 10)
            return ip

        def carve(c, u):
            data = c.file(c.puzzle(u))[2]
            Image.open(io.BytesIO(data)).load()
            text = zipfile.ZipFile(io.BytesIO(data)).read("oxu_meni.txt").decode()
            return base64.b64decode(text.split(": ")[1]).decode()

        self.solve("log", log)
        self.solve("carve", carve)
        self.assertRegex(forensics._attacker(c.puzzle(1)), r"^203\.0\.113\.\d+$")

    def test_network(self):
        def rows(c, u):
            return c.parts(c.puzzle(u))[0]["rows"]

        def http(c, u):
            token = next(re.search(r"Basic (\S+)", r["data"]) for r in rows(c, u) if "Authorization" in r["data"])
            return base64.b64decode(token.group(1)).decode().split(":")[1]

        def scan(c, u):
            hits = [r for r in rows(c, u) if "[SYN, ACK]" in r["info"] and r["src"] == "10.30.0.15"]
            self.assertEqual(len(hits), 1)
            return f"{hits[0]['dst']}:{hits[0]['info'].split()[0]}"

        def leak(c, u):
            names = {
                re.search(r"([0-9a-f]+)\.(\d+)\.yenileme", r["info"]) for r in rows(c, u) if "yenileme" in r["info"]
            }
            parts = {int(m.group(2)): m.group(1) for m in names}
            return bytes.fromhex("".join(parts[k] for k in sorted(parts))).decode()

        self.solve("http", http)
        self.solve("scan", scan)
        self.solve("dnsleak", leak)
        self.assertTrue(all(site.endswith(".example") for site in network._SITES))

    def test_reverse(self):
        def check(c, u):
            body = _body(c, u)
            add = int(re.search(r"ord\(herf\) \+ (\d+)", body).group(1))
            return "".join(chr(n - add) for n in reversed(json.loads(re.search(r"\[.*\]", body).group(0))))

        def license_(c, u):
            body = _body(c, u)
            mask, step = map(int, re.search(r"\^ (\d+)\) \+ i \* (\d+)", body).groups())
            numbers = json.loads(re.search(r"\[.*\]", body).group(0))
            return "".join(chr((n - i * step) ^ mask) for i, n in enumerate(numbers))

        def machine(c, u):
            body = _body(c, u)
            key = int(re.search(r"MOV   k, 0x(\w+)", body).group(1), 16)
            add = int(re.search(r"ADD   a, 0x(\w+)", body).group(1), 16)
            step = int(re.search(r"ADD   k, 0x(\w+)", body).group(1), 16)
            out = []
            for i, value in enumerate(bytes.fromhex(_body(c, u, 1))):
                out.append(chr(((value - add) & 255) ^ ((key + i * step) & 255)))
            return "".join(out)

        self.solve("check", check)
        self.solve("license", license_)
        self.solve("machine", machine)

    def test_logic_puzzles_have_exactly_one_solution(self):
        lamps = ctf.BY_ID["lamps"]
        self.solve("lamps", lambda c, u: bytes(int(r, 2) for r in c.parts(c.puzzle(u))[0]["rows"]).decode())
        self.assertEqual(len(lamps.parts(lamps.puzzle(1))[0]["rows"][0]), 8)
        for user in range(1, 25):
            secret, clues = logic.safe_puzzle(ctf.BY_ID["safe"].puzzle(user))
            left = [
                c
                for c in logic.permutations("0123456789", 4)
                if all(logic._score(c, tuple(guess)) == (digits, exact) for guess, digits, exact in clues)
            ]
            self.assertEqual(["".join(c) for c in left], [secret])
            answer, rules = logic.switch_puzzle(ctf.BY_ID["switches"].puzzle(user))
            self.assertEqual(self._switch_solutions(rules), [answer])
            self.assertLessEqual(len(rules), 14)

    @staticmethod
    def _switch_solutions(rules):
        """Şərtlər yalnız MƏTNDƏN oxunur — istifadəçi nə görürsə, o da kifayət etməlidir."""

        def holds(text, s):
            at = [s["ABCDEFGHIJ".index(x)] for x in re.findall(r"\b([A-J])\b", text)]
            if text.startswith("Cəmi"):
                return sum(s) == int(re.search(r"\d+", text).group(0))
            if "eyni" in text:
                return at[0] == at[1]
            if "fərqli" in text:
                return at[0] != at[1]
            if "ikisi yanır" in text and "düz" in text:
                return sum(at) == 2
            if "düz biri" in text:
                return sum(at) == 1
            if "sönülüdür" in text:
                return not (at[0] and at[1])
            return bool(at[0] or at[1])

        found = [s for s in logic.product((0, 1), repeat=10) if all(holds(rule, s) for rule in rules)]
        return ["".join(map(str, s)) for s in found]

    def test_web(self):
        def robots(c, u):
            hidden = re.search(r"Disallow: (\S+)", _text(_sim(c, u, "/robots.txt"))).group(1)
            return self._flag(_text(_sim(c, u, hidden)))

        def idor(c, u):
            own = int(re.search(r"(\d+)", _sim(c, u, "/")["blocks"][-1]["href"]).group(1))
            pages = [_text(_sim(c, u, f"/arayis?nomre={own - n}")) for n in range(12)]
            return self._flag(next(t for t in pages if "WCU{" in t))

        def cookie(c, u):
            self.assertEqual(_sim(c, u, "/panel", cookies=_sim(c, u, "/")["cookies"])["status"], 403)
            token = base64.b64encode(b'{"ad":"qonaq","rol":"admin"}').decode()
            return self._flag(_text(_sim(c, u, "/panel", cookies={"sessiya": token})))

        def sqli(c, u):
            return self._flag(_text(_sim(c, u, "/giris", form={"ad": "admin' --", "parol": "x"})))

        for name, solver in {"robots": robots, "idor": idor, "cookie": cookie, "sqli": sqli}.items():
            self.solve(name, solver)

    def test_toy_sql_behaves_like_sql_and_never_crashes(self):
        c = ctf.BY_ID["sqli"]
        cases = {
            ("admin", "admin"): 401,
            ("admin'", "x"): 500,
            ("' OR 1=1 --", ""): 200,
            ("' or 'a'='a' -- ", ""): 200,
            ("x", "' OR '1'='1"): 200,
            ("x' OR 1=2 --", ""): 401,
            ("' UNION SELECT 1 --", ""): 500,
            ("' OR (1=1", ""): 500,
            ("' OR NOT 1=2 #", ""): 200,
            ("(" * 199, "'"): 500,
            ("'" + "(" * 190, ""): 500,
        }
        for (name, password), status in cases.items():
            with self.subTest(name[:20], password=password):
                page = _sim(c, 3, "/giris", form={"ad": name, "parol": password})
                self.assertEqual(page["status"], status, _text(page))
        for bad in ("[" * 400, "!!!", base64.b64encode(b"[1]").decode(), base64.b64encode(b'{"rol":5}').decode()):
            self.assertEqual(_sim(ctf.BY_ID["cookie"], 3, "/panel", cookies={"sessiya": bad})["status"], 403)
