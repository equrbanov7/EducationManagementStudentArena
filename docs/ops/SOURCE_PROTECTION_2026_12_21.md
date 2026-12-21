# Mənbə kodunun qorunması — lisenziya qapısı + canary (2026-12-21)

Repo **private**-dir (əsas qoruma). Bu qat əlavədir: kodun bir nüsxəsi kənara düşsə, tətbiq
yalnız icazəli domendə (bizim serverdə) işləsin və icazəsiz işə düşmələr aşkarlansın.

## Hissələr

| Fayl | Rol |
|------|-----|
| `core/licensing.py` | Ed25519 imzalı nişanın yoxlanması (Django-suz, sırf məntiq) |
| `core/license_gate.py` | `LicenseGateMiddleware` — icazəsizi aşkarlayır / bloklayır |
| `config/settings/components/licensing.py` | Ayarlar + **açıq** açar (sirr deyil) |
| `templates/licensing/unlicensed.html` | 503 səhifəsi (icazəsiz nüsxə üçün) |
| `core/views.py::license_beacon` | Canary qəbulu (`/sistem/lisenziya-siqnali/`) |
| `.github/workflows/license-sign.yml` | Yeni nişan imzalayır (gizli açar yalnız secret-də) |

## Rejimlər (`LICENSE_MODE`)

- `off` — heç nə etmir. **Dev / test / CI defolt-u** (CI prod yığını bu dəyəri qoymur).
- `monitor` — bloklamır, yalnız log + metrika + canary.
- `enforce` — icazəsizdirsə bütün sorğulara 503. **Prod `.env`-də qoyulur.**

## Təhlükəsiz uğursuzluq

İcazə proses başında BİR dəfə yoxlanır (nişan imzası + `host == LICENSE_HOST`). Nişan
yoxdursa/yanlışdırsa prod-da yeni konteynerlər 503 verir → `/ping/` sağlamlıq yoxlaması keçmir →
**rolling deploy ləğv olur, köhnə konteynerlər işləməyə davam edir** (kəsinti yox). Nişanın
vaxtı `exp=0` (heç vaxt bitmir) seçilib ki, prod özü-özünü kəsməsin.

## Prod açarları

`.env` (env-update.yml və ya əl ilə):

```
LICENSE_MODE=enforce
LICENSE_HOST=ems.wcu.edu.az
LICENSE_TOKEN=<license-sign.yml nişanı>
```

`LICENSE_PUBLIC_KEY` və `LICENSE_CANARY_URL` kodda defolt verilib (override edilə bilər).
**GİZLİ imza açarı** yalnız GitHub secret `LICENSE_SIGNING_KEY`-dədir — repo-da və serverdə YOXDUR.

## Yeni nişan (başqa domen / müddətli nüsxə)

GitHub → Actions → **🔑 Lisenziya nişanı imzala** → host + gün. Nəticə (nişan) summary-dədir.

## Həddi — dürüst qeyd

Bu, qırılmaz DRM deyil. Kodu tam ələ keçirən adam `LICENSE_MODE=off` qoyub və ya canary
sətrini silib yan keçə bilər. Məqsəd: asan oğurluğa maneə + tələ (canary xəbərdarlığı) +
hüquqi sübut (`LICENSE`). **Əsas qoruma private repo-dur.**
