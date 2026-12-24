"""CTF — veb: yalnız SİMULYASİYA. Səhifələri bu fayl qaytarır; heç bir real sayta sorğu getmir, SQL icra olunmur.

Sorğu: ``{"method", "path", "cookies": {}, "form": {}}``. Cavab: ``{"status", "blocks": […], "source", "cookies": {}}`` —
brauzer blokları mətn kimi çəkir (HTML kimi yerləşdirmir), ``source`` isə «Mənbə kodu» görünüşü üçündür.
"""

from __future__ import annotations

import base64
import json
import re
from html import escape
from urllib.parse import parse_qs, urlsplit

from .base import Challenge, Puzzle


def _page(title: str, *blocks: dict, status: int = 200, cookies: dict | None = None, comment: str = "") -> dict:
    lines = ["<!doctype html>", f"<title>{escape(title)}</title>"]
    if comment:
        lines.append(f"<!-- {comment} -->")
    lines.append(f"<h1>{escape(title)}</h1>")
    for block in blocks:
        if block["type"] == "link":
            lines.append(f'<a href="{escape(block["href"])}">{escape(block["text"])}</a>')
        elif block["type"] == "form":
            lines.append(f'<form method="post" action="{escape(block["action"])}">')
            lines += [f'  <input name="{escape(f["name"])}">' for f in block["fields"]]
            lines.append(f'  <button>{escape(block["button"])}</button>\n</form>')
        elif block["type"] == "pre":
            lines.append(f"<pre>{escape(block['text'])}</pre>")
        else:
            lines.append(f"<p>{escape(block['text'])}</p>")
    heading = [{"type": "heading", "text": title}]
    return {"status": status, "blocks": heading + list(blocks), "source": "\n".join(lines), "cookies": cookies or {}}


def _p(text: str) -> dict:
    return {"type": "text", "text": text}


def _link(text: str, href: str) -> dict:
    return {"type": "link", "text": text, "href": href}


def _missing() -> dict:
    return _page("404 — səhifə tapılmadı", _p("Belə ünvan yoxdur."), _link("Ana səhifə", "/"), status=404)


def _split(request: dict) -> tuple[str, dict]:
    parts = urlsplit(request["path"])
    return parts.path.rstrip("/") or "/", {k: v[0] for k, v in parse_qs(parts.query).items()}


def _robots_dir(p: Puzzle) -> str:
    return f"/arxiv-{p.rng().randrange(1000, 9999)}"


def _robots(p: Puzzle, request: dict) -> dict:
    path, _query = _split(request)
    hidden = _robots_dir(p)
    if path == "/":
        return _page(
            "Şəhər Muzeyi", _p("Xoş gəlmisiniz! Muzey hər gün 10:00–18:00 açıqdır."), _link("Sərgilər", "/sergiler"),
            comment="axtaris sistemleri ucun fayl yerindedir",
        )  # fmt: skip
    if path == "/sergiler":
        return _page("Sərgilər", _p("Xalçalar, sikkələr və qədim xəritələr."), _link("Ana səhifə", "/"))
    if path == "/robots.txt":
        text = f"User-agent: *\nDisallow: {hidden}/\n"
        return {"status": 200, "blocks": [{"type": "pre", "text": text}], "source": text, "cookies": {}}
    if path == hidden:
        return _page("Köhnə arxiv", _p("Bu bölmə yalnız işçilər üçündür."), _p(f"Anbarın kodu: {p.flag}"))
    return _missing()


def _own_id(p: Puzzle) -> int:
    return p.rng().randrange(2010, 2090)


def _idor(p: Puzzle, request: dict) -> dict:
    path, query = _split(request)
    own = _own_id(p)
    secret = own - 1 - p.rng().randrange(3, 9)
    if path == "/":
        return _page(
            "Arayış xidməti", _p("Salam, Aytən! Sizin bir hazır arayışınız var."),
            _link(f"Arayış № {own}", f"/arayis?nomre={own}"),
        )  # fmt: skip
    if path != "/arayis":
        return _missing()
    number = query.get("nomre", "")
    if not number.isdecimal() or not own - 12 <= int(number) <= own:
        return _page("Arayış tapılmadı", _p("Bu nömrə ilə arayış yoxdur."), _link("Ana səhifə", "/"), status=404)
    if int(number) == secret:
        return _page(f"Arayış № {number}", _p("Sahibi: direktor müavini"), _p(f"Məxfi qeyd: {p.flag}"))
    if int(number) == own:
        return _page(f"Arayış № {number}", _p("Sahibi: Aytən"), _p("Arayış hazırdır, 2-ci mərtəbədən götürün."))
    return _page(f"Arayış № {number}", _p("Sahibi: başqa istifadəçi"), _p("Adi təhsil arayışı."))


def _encode_session(data: dict) -> str:
    return base64.b64encode(json.dumps(data, separators=(",", ":")).encode()).decode()


def _role(cookie: str) -> str:
    try:
        data = json.loads(base64.b64decode(cookie, validate=True))
    except (ValueError, RecursionError):
        return ""
    role = data.get("rol") if isinstance(data, dict) else None
    return role.strip().lower() if isinstance(role, str) else ""


def _cookie(p: Puzzle, request: dict) -> dict:
    path, _query = _split(request)
    session = request["cookies"].get("sessiya", "")
    if path == "/":
        fresh = {} if session else {"sessiya": _encode_session({"ad": "qonaq", "rol": "telebe"})}
        return _page(
            "Klub portalı", _p("Salam, qonaq! Siz tələbə kimi daxil olmusunuz."),
            _link("İdarə paneli", "/panel"), cookies=fresh,
        )  # fmt: skip
    if path != "/panel":
        return _missing()
    role = _role(session)
    if role == "admin":
        return _page("İdarə paneli", _p("Xoş gəldiniz, admin."), _p(f"Bərpa kodu: {p.flag}"))
    text = f"Sizin rolunuz: {role}. Bu səhifə yalnız «admin» üçündür." if role else "Sessiya oxunmadı."
    return _page("Giriş qadağandır", _p(text), _link("Ana səhifə", "/"), status=403)


_TOKEN = re.compile(r"\s*(?:'((?:[^']|'')*)'|(\d+)|([A-Za-z_]+)|(<>|!=|=|\(|\)))")


class _SqlError(ValueError):
    pass


class _Where:
    """``WHERE`` şərtinin oyuncaq hesablayıcısı (OR, AND, NOT, =, <>, mötərizə, ``--`` şərhi). Baza yoxdur."""

    def __init__(self, text: str, row: dict):
        self.row, self.tokens, self.at = row, [], 0
        position = 0
        while position < len(text) and text[position:].strip():
            if text[position:].lstrip().startswith(("--", "#")):
                break
            match = _TOKEN.match(text, position)
            if match is None:
                raise _SqlError(text[position:].strip()[:20])
            string, number, name, sign = match.groups()
            if string is not None:
                self.tokens.append(("value", string.replace("''", "'")))
            elif number is not None:
                self.tokens.append(("value", number))
            else:
                self.tokens.append(("name", name.lower()) if name else ("sign", sign))
            position = match.end()

    def _peek(self):
        return self.tokens[self.at] if self.at < len(self.tokens) else ("end", "")

    def _next(self):
        token = self._peek()
        self.at += 1
        return token

    def result(self) -> bool:
        value = self._or()
        if self._peek()[0] != "end":
            raise _SqlError(str(self._peek()[1]))
        return value

    def _or(self) -> bool:
        value = self._and()
        while self._peek() == ("name", "or"):
            self._next()
            value = self._and() or value
        return value

    def _and(self) -> bool:
        value = self._not()
        while self._peek() == ("name", "and"):
            self._next()
            value = self._not() and value
        return value

    def _not(self) -> bool:
        negate = False
        while self._peek() == ("name", "not"):
            self._next()
            negate = not negate
        return self._compare() != negate

    def _compare(self) -> bool:
        if self._peek() == ("sign", "("):
            self._next()
            value = self._or()
            if self._next() != ("sign", ")"):
                raise _SqlError(")")
            return value
        left = self._operand()
        if self._peek() in {("sign", "="), ("sign", "<>"), ("sign", "!=")}:
            sign = self._next()[1]
            return (left == self._operand()) == (sign == "=")
        return left not in {"", "0", "false"}

    def _operand(self) -> str:
        kind, value = self._next()
        if kind == "value":
            return value
        if kind == "name" and value in {"true", "false"}:
            return value
        if kind == "name" and value in self.row:
            return self.row[value]
        raise _SqlError(str(value) or "sətrin sonu")


def _login(p: Puzzle, request: dict) -> dict:
    path, _query = _split(request)
    form = {"type": "form", "action": "/giris", "button": "Daxil ol",
            "fields": [{"name": "ad", "label": "İstifadəçi adı"}, {"name": "parol", "label": "Parol"}]}  # fmt: skip
    if path not in {"/", "/giris"}:
        return _missing()
    if path == "/" or request["method"] != "POST":
        return _page("Kitabxana — giriş", _p("Kataloqu görmək üçün daxil olun."), form, comment="admin hesabi: admin")
    name, password = request["form"].get("ad", ""), request["form"].get("parol", "")
    where = f"ad = '{name}' AND parol = '{password}'"
    try:
        matched = _Where(where, {"ad": "admin", "parol": p._digest.hex()}).result()
    except _SqlError as exc:
        return _page(
            "Server xətası", _p("Bazaya sorğu alınmadı:"),
            {"type": "pre", "text": f"SELECT * FROM istifadeciler WHERE {where}\nsintaksis xətası: «{exc}» yaxınlığında"},
            _link("Geri", "/"), status=500,
        )  # fmt: skip
    if matched:
        return _page("Xoş gəldiniz, admin", _p(f"Kataloqun əsas açarı: {p.flag}"))
    return _page("Giriş alınmadı", _p("Ad və ya parol səhvdir."), form, status=401)


def _site(host: str) -> list[dict]:
    return [{"kind": "web", "host": host, "start": "/"}]


CHALLENGES = (
    Challenge(
        id="robots", category="web", level=1, title="Robotlara demə", word="robots",
        story="Muzeyin saytında gizli bölmə var. Sahibi onu yalnız axtarış sistemlərindən «gizlədib».",
        hints=("Axtarış robotlarına nəyi oxumamağı deyən məşhur bir mətn faylı var.",
               "Ünvan sətrinə /robots.txt yazın.",
               "Disallow sətrindəki ünvanı açın."),
        why="robots.txt xahişdir, kilid deyil: hamı oxuya bilir və gizli bölmənin yerini özü göstərir.",
        protect="Daxili səhifəni giriş və icazə yoxlaması ilə qoruyun, siyahıda adını çəkməyin.",
        parts=lambda p: _site("muzey.example"), sim=_robots,
    ),
    Challenge(
        id="idor", category="web", level=1, title="Qonşunun arayışı", word="idor",
        story="Arayış xidməti nömrəyə görə sənəd açır. Bəs sənədin sizin olduğunu kim yoxlayır?",
        hints=("Öz arayışınızı açın və ünvan sətrinə diqqətlə baxın.",
               "nomre= dəyərini bir-bir azaldın.",
               "Sizdən əvvəlki 10 nömrə arasında direktor müavininin arayışı var."),
        why="Server sənədin sahibini yoxlamır, yalnız nömrəni oxuyur (IDOR — obyektə birbaşa istinad).",
        protect="Hər sorğuda «bu sənəd bu istifadəçinindir?» yoxlaması olmalıdır; təsadüfi nömrə yoxlamanı əvəz etmir.",
        parts=lambda p: _site("arayis.example"), sim=_idor,
    ),
    Challenge(
        id="cookie", category="web", level=2, title="Mən adminəm, inan", word="kuki",
        story="Klub portalı sizin kim olduğunuzu kukidən oxuyur və ona tam inanır.",
        hints=("Ana səhifəni açın, sonra simulyatorun «Kukilər» tabına baxın.",
               "sessiya dəyəri Base64-dür. Açanda ad və rol görünür.",
               "\"rol\":\"admin\" yazın, yenidən Base64-ə çevirib kukini dəyişin və /panel-i açın."),
        why="Kuki istifadəçinin brauzerindədir, onu istənilən cür dəyişmək olar. İmzasız kukiyə inanmaq rolu "
            "istifadəçinin özünə seçdirməkdir.",
        protect="Rolu serverdə saxlayın; kukidə yalnız təsadüfi sessiya nömrəsi və ya imzalanmış dəyər olsun.",
        parts=lambda p: _site("klub.example"), sim=_cookie,
    ),
    Challenge(
        id="sqli", category="web", level=3, title="Dırnaq işarəsi", word="sql",
        story="Kitabxananın giriş forması yazdığınızı birbaşa SQL sorğusuna yapışdırır. Parolu bilmədən admin kimi daxil olun. "
              "(Simulyasiyadır: baza yoxdur.)",
        hints=("İstifadəçi adına tək dırnaq (') yazın və xətaya baxın.",
               "Dırnaq mətni vaxtından əvvəl bağlayır. Ondan sonra yazdığınız sorğunun özünə çevrilir.",
               "SQL-də -- işarəsindən sonrası oxunmur. Mənbə kodundakı ad + ' + -- parol yoxlamasını ləğv edir."),
        why="Mətn ilə əmr bir sətirdə qarışıb: istifadəçinin yazdığı dırnaq sorğunun quruluşunu dəyişir (SQL inyeksiya).",
        protect="Parametrli sorğu işlədin: cursor.execute(\"… WHERE ad = %s\", [ad]). Xəta mətnini istifadəçiyə göstərməyin.",
        parts=lambda p: _site("kitabxana.example"), sim=_login,
    ),
)  # fmt: skip
