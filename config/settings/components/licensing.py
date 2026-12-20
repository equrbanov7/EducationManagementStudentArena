# ═══════════════════════════════════════════════════════════════════════════
# Mənbə kodunun qorunması — lisenziya qapısı (core.license_gate / core.licensing)
# ═══════════════════════════════════════════════════════════════════════════
# Repo private-dir (əsas qoruma). Bu qapı əlavə qatdır: kod kənara düşsə, tətbiq
# yalnız icazəli domendə (bizim serverdə) işləsin, icazəsiz işə düşmələr aşkarlansın.
#
#   LICENSE_MODE   off (defolt: dev/test/CI) | monitor (yalnız xəbərdarlıq) | enforce (bloklayır)
#   LICENSE_HOST   icazəli domen (prod .env: ems.wcu.edu.az)
#   LICENSE_TOKEN  həmin host üçün imzalanmış nişan (prod .env; repo-da YOXDUR)
#
# AÇIQ açar repo-da saxlanıla bilər (sirr deyil) — GİZLİ imza açarı yalnız sahibdədir
# (GitHub secret LICENSE_SIGNING_KEY, .github/workflows/license-sign.yml ilə yeni nişan).

import os  # noqa: E402 — komponent base namespace-ində exec olunur; security.py ilə eyni nümunə

LICENSE_MODE = os.getenv("LICENSE_MODE", "off").strip().lower()
LICENSE_HOST = os.getenv("LICENSE_HOST", "").strip()
LICENSE_TOKEN = os.getenv("LICENSE_TOKEN", "").strip()

# Ed25519 açıq açarı (base64url, xam 32 bayt) — sirr deyil, imza yalnız gizli açarla atılır.
LICENSE_PUBLIC_KEY = os.getenv(
    "LICENSE_PUBLIC_KEY",
    "e_jC2eSeF-sgu6JCgXaN3yk5-ED0a07aru1QR6qnR4c",
).strip()

# İcazəsiz nüsxə işə düşəndə siqnal (canary) bu ünvana gedir — sahibin serveri qeydə alır.
LICENSE_CANARY_URL = os.getenv(
    "LICENSE_CANARY_URL",
    "https://ems.wcu.edu.az/sistem/lisenziya-siqnali/",
).strip()
