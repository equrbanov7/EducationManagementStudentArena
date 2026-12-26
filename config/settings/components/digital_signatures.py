# flake8: noqa: F821  (paylaşılan namespace: adlar base.py-dən gəlir)
# Daxili elektron imza mərkəzi (apps/digital_signatures).
#
# ESD_CA_KEYS — server master açarları: «id:base64» cütləri, vergüllə (hər açar 32 bayt). Yaratmaq:
#   python -c "import os,base64;print('k1:'+base64.b64encode(os.urandom(32)).decode())"
# Rotasiya: yeni açarı ƏLAVƏ et (köhnəni saxla) → ESD_CA_ACTIVE_KEY_ID=yeni → `manage.py esd_ca_rewrap_keys`
# bütün təşkilatlar üçün → yalnız bundan sonra köhnəni sil. Açar itsə buraxan mərkəz oflayn kökdən yenilənir.
# Repoda, logda, hesabatda bu dəyərlər OLMAMALIDIR.
ESD_CA_KEYS = (os.getenv("ESD_CA_KEYS") or "").strip()
ESD_CA_ACTIVE_KEY_ID = (os.getenv("ESD_CA_ACTIVE_KEY_ID") or "").strip()

# Verilən rəsmi PDF-lərə qurumun elektron möhürü vurulsun? Defolt YOX — kod/bayt davranışı əvvəlki kimidir.
ESD_PDF_SEAL_ENABLED = _env_bool_setting("ESD_PDF_SEAL_ENABLED", False)

# İmza yoxlamasına qəbul edilən PDF-in ən böyük ölçüsü (publik «faylı müqayisə et» onsuz da 2 MB-dır).
ESD_PDF_INSPECT_MAX_MB = _env_int_setting("ESD_PDF_INSPECT_MAX_MB", 20, minimum=1)
