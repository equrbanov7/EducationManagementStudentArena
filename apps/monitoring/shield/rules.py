"""Hücum imzaları — hansı sorğu kəşfiyyat/istismar cəhdidir (SOC 2026-12-15).

İki növ imza var:

* **Kəşfiyyat yolu** (``probe``) — avtomatik skanerlərin (WordPress, PHP, ``.env``/``.git`` sızması,
  VPN/router panelləri, Spring actuator…) yoxladığı yollar. Bu sistemdə belə yol YOXDUR (Django, PHP yox),
  ona görə real istifadəçi buraya heç vaxt düşmür — yüksək etibarlı siqnaldır, sorğu dərhal 404 alır.
* **Zərərli yük** (``payload``) — yolda və ya sorğu sətrində SQL injection, path traversal, Log4Shell,
  XSS, əmr inyeksiyası nümunələri. Sorğu tətbiqə BURAXILIR (ORM/şablonlar onsuz da təhlükəsizdir, axtarışda
  «union select» yazan proqramlaşdırma tələbəsi sınmasın) — yalnız qeydə alınır və anonim sorğuda «xal» yığır.

İmzalar tətbiqin real marşrutları ilə toqquşmur: ``tests/test_attack_shield.py`` hər kəşfiyyat nümunəsinin
Django resolver-də TAPILMADIĞINI yoxlayır. Yeni imza əlavə edəndə nümunəni ora da yaz.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import unquote_plus

#: Statik/media yolları yalnız yük imzaları ilə yoxlanır (fayl adı ``backup.sql`` ola bilər).
PROBE_EXEMPT_PREFIXES = ("/static/", "/media/", "/.well-known/")

_PROBE_RE = re.compile(
    r"""
    # Server tərəfi skript uzantıları — sistemdə yoxdur (Python/Django).
    \.(?:php\d?|phtml|phar|asp|aspx|ashx|asmx|axd|jsp|jspx|jspa|do|action|cgi|pl)(?:$|[/;])
    # Gizli fayl/qovluq sızması: /.env, /.git/config, /.aws/credentials, /.DS_Store …
    | (?:^|/)\.(?:env|git|svn|hg|bzr|aws|ssh|docker|kube|npmrc|pypirc|htaccess|htpasswd|ds_store|idea|vscode)
      (?:$|[/._-])
    # Ehtiyat/dump faylı axtarışı.
    | (?:^|/)(?:backup|backups|dump|db|database|site|www|wwwroot|data)\.(?:sql|zip|rar|7z|tar|tgz|gz|bak)$
    | (?:^|/)(?:id_rsa|id_ed25519|web\.config|config\.json\.bak|docker-compose\.ya?ml|wp-config)(?:$|[./])
    # Tanınmış CMS / panel / cihaz yolları.
    | ^/(?:wp-admin|wp-login|wp-content|wp-includes|wp-json|wordpress|xmlrpc|phpmyadmin|phpMyAdmin|pma|myadmin
          |mysqladmin|adminer|cgi-bin|fcgi-bin|vendor/phpunit|boaform|HNAP1|actuator|server-status|server-info
          |solr|jenkins|manager/html|owa|ecp|autodiscover|remote/login|global-protect|sslvpn|\+CSCOE\+|dana-na
          |druid|nacos|geoserver|telescope|_ignition|laravel|webdav|cpanel|whm|plesk|joomla|administrator
          |magento|typo3|drupal|bitrix|struts|axis2|jmx-console|web-console|invoker|hudson|setup\.cgi
          |GponForm|portal/redlion|ReportServer|mifs|cgi|shell|webshell|c99|r57)(?:$|[/._?-])
    """,
    re.IGNORECASE | re.VERBOSE,
)

_PAYLOAD_RULES: tuple[tuple[str, re.Pattern], ...] = (
    ("path_traversal", re.compile(r"(?:\.\.[/\\]|[/\\]\.\.(?:$|[/\\]))")),
    (
        "sensitive_file",
        re.compile(r"(?:/etc/(?:passwd|shadow|hosts|group)\b|win\.ini|boot\.ini|/proc/self/|c:\\windows)", re.I),
    ),
    ("log4shell", re.compile(r"\$\{\s*(?:jndi|env|sys|java|lower|upper|date|ctx|main)\s*:", re.I)),
    (
        "sql_injection",
        re.compile(
            r"(?:\bunion\b[\s/*+()]+(?:all[\s/*+()]+)?select\b"
            r"|\b(?:sleep|benchmark|pg_sleep|dbms_pipe\.receive_message)\s*\(\s*\d"
            r"|\bwaitfor\s+delay\s+'"
            r"|\binformation_schema\b|\bpg_catalog\b|\bsysobjects\b"
            r"|'\s*(?:or|and)\s+'?\d+'?\s*=\s*'?\d+"
            r"|;\s*(?:drop|truncate|alter)\s+table\b"
            r"|\bxp_cmdshell\b|\bload_file\s*\(|\binto\s+(?:out|dump)file\b)",
            re.I,
        ),
    ),
    (
        "xss",
        re.compile(
            r"(?:<\s*script\b|<\s*/\s*script\s*>|<[^>]*\bon(?:error|load|mouseover|focus|toggle)\s*="
            # «JavaScript: əsaslar» axtarışı yük deyil — yalnız sxemdən sonra kod gələndə.
            r"|javascript\s*:\s*(?:alert|eval|prompt|confirm|document|window|fetch|//)"
            r"|<\s*(?:iframe|svg|img|body|object|embed)\b[^>]*(?:on\w+|src)\s*=)",
            re.I,
        ),
    ),
    (
        "command_injection",
        re.compile(
            r"(?:[;|`]|\$\(|&&)\s*(?:cat|wget|curl|nc|ncat|bash|sh|zsh|python3?|perl|id|whoami|uname|ping|nslookup)"
            r"\b[\s;|&)`]",
            re.I,
        ),
    ),
    ("template_injection", re.compile(r"(?:\{\{\s*\d+\s*[*+]\s*\d+\s*\}\}|\{\{.*__class__|\$\{\{|<%=?\s*\d+\s*\*)")),
)

#: Var olmayan «klassik» hesab adları — botlar parol təxmin edərkən bunları sınayır.
DECOY_USERNAMES = frozenset(
    {
        "admin",
        "administrator",
        "root",
        "test",
        "test1",
        "guest",
        "user",
        "demo",
        "oracle",
        "postgres",
        "mysql",
        "sa",
        "ubnt",
        "support",
        "superuser",
        "sysadmin",
        "webmaster",
        "ftp",
        "pi",
    }
)

#: Yük yoxlamasında oxunan maksimum uzunluq — ReDoS və böyük sorğu sətirlərinə qarşı.
MAX_INSPECT_LENGTH = 4096


@dataclass(frozen=True)
class Match:
    kind: str  # "probe" | "payload"
    signature: str
    sample: str


def _decoded(text: str) -> str:
    """İkiqat URL-decode (``%252e%252e`` kimi qaçış cəhdləri) — uzunluq məhduddur."""
    text = (text or "")[:MAX_INSPECT_LENGTH]
    once = unquote_plus(text)
    return unquote_plus(once) if "%" in once else once


def classify_path(path: str) -> Match | None:
    path = (path or "")[:MAX_INSPECT_LENGTH]
    if any(path.startswith(prefix) for prefix in PROBE_EXEMPT_PREFIXES):
        return None
    found = _PROBE_RE.search(_decoded(path))
    if found:
        return Match(kind="probe", signature="probe_path", sample=path[:200])
    return None


def classify_payload(path: str, query: str) -> Match | None:
    target = _decoded(path) + "?" + _decoded(query)
    for name, pattern in _PAYLOAD_RULES:
        if pattern.search(target):
            return Match(kind="payload", signature=name, sample=(path + ("?" + query if query else ""))[:200])
    return None


def classify(path: str, query: str = "") -> Match | None:
    """Əvvəl kəşfiyyat yolu (yüksək etibar), sonra zərərli yük."""
    return classify_path(path) or classify_payload(path, query)


def is_decoy_username(username: str) -> bool:
    return (username or "").strip().lower() in DECOY_USERNAMES
