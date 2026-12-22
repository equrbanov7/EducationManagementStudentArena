# SOC runbook — hücum qalxanı və IP blokları (2026-12-15)

Bu sənəd sistemə kənardan gələn hücumları necə **görmək**, **dayandırmaq** və
**araşdırmaq** lazım olduğunu təsvir edir. Kod: `apps/monitoring/shield/`.

## 1. Nə avtomatik işləyir

| Qat | Nə edir | Harada |
|---|---|---|
| Kəşfiyyat skanı | `.env`, `.git`, `wp-admin`, `phpmyadmin`, `*.php`, backup faylları və s. → 404 + `attack_probe` hadisəsi + 3 xal | `shield/rules.py`, `shield/middleware.py` |
| Zərərli sorğu | SQL injection, XSS, path traversal, log4shell, əmr/şablon inyeksiyası → `attack_payload` + 2 xal (sessiyası olmayanlara) | eyni |
| 404 seli | anonim IP 5 dəq-də ≥ 60 dəfə 404 → `scan_404_flood` + 3 xal | eyni |
| Parol çiləmə | bir IP 10 dəq-də ≥ 10 fərqli istifadəçi adı → `credential_spray` (yüksək) | `shield/login_watch.py` |
| Hədəf hesab | bir istifadəçi adına 1 saatda ≥ 5 fərqli IP → `account_targeted` (yüksək) | eyni |
| Tələ adı | mövcud olmayan `admin`/`root`/`test`… ilə giriş → `decoy_login` + 2 xal | eyni |
| Uğursuzluqdan sonra uğur | ≥ 5 səhvdən sonra uğurlu giriş → `login_after_failures` (yüksək) | eyni |
| Avtomatik blok | 10 dəq-də ≥ 6 xal → IP bloklanır: 15 dəq → 1 saat → 24 saat (təkrarda artır, 7 gün yadda qalır) | `shield/blocklist.py` |
| Data mərkəzi IP-si (2026-12-22) | bulud/hostinq ünvanı (AWS, Google Cloud, Azure, Oracle, DigitalOcean, Linode, Vultr, Hetzner, OVH, Contabo, Scaleway, Alibaba, Tencent) **ilk** şübhəli hadisədə (`attack_probe`, anonim `attack_payload`, `decoy_login`, `scan_404_flood`, `credential_spray`) xal gözləmədən eyni pilləli blokla bloklanır; səbəbdə provayder yazılır («data mərkəzi IP-si (Google Cloud) — …»), «Avtomatik blokların tarixçəsi» onu göstərir. Adi sorğu (VPN ilə tələbə, Googlebot) bloklanmır. Diapazonlar repoda: `shield/data/datacenter_ranges.txt`, yeniləmə: `manage.py refresh_datacenter_ranges` (rəsmi siyahılar + hostinq ASN-ləri üçün RIPEstat; Cloudflare və Googlebot daxil deyil) | `shield/datacenter.py`, `shield/datacenter_sources.py` |
| Bildiriş | hər YENİ yüksək/kritik hadisə → superadminlərə və RİM rəhbərinə «TƏHLÜKƏSİZLİK: …» (eyni növ+mənbə 30 dəq-də 1 dəfə, saatda ≤ 20) | `shield/notify.py` |
| Metrika / alert | `ems_security_events_total`, `ems_shield_blocks_total`, `ems_shield_blocked_requests_total`; alertlər `emsarena-security` qrupunda | `docker/prometheus/alerts.yml` |
| WebSocket | bloklanmış IP-nin WS bağlantısı 4432 kodu ilə bağlanır | `apps/accounts/ws_gate.py` |
| nginx | icazəsiz HTTP metodu → 405; asılı bağlantılar dərhal sıfırlanır | `docker/nginx/nginx.conf` |

**Heç vaxt avtomatik bloklanmır:** universitet şəbəkəsi (`INTERNAL_NETWORKS`),
özəl/loopback ünvanlar və `ATTACK_SHIELD_ALLOWLIST`. Bu ünvanlar üçün yalnız
hadisə yazılır. Kampus NAT-ı arxasındakı yüzlərlə tələbəni bir səhv qaydaya görə
bağlamamaq üçün belədir.

## 2. Əl ilə blok — «Sistem idarəetməsi → IP blokları»

RİM rəhbəri və superadmin görür («başqasının adından» rejimində bağlıdır). Bölmədə:

- **Yeni blok:** IP (`185.100.1.10`) və ya şəbəkə (`185.100.1.0/24`), səbəb, müddət
  (1 saat / 6 saat / 1 gün / 7 gün / 30 gün / daimi).
- **Əl ilə bloklar (aktiv)** — «Bloku aç».
- **Avtomatik bloklar** — qalxanın bağladıqları; «Bloku aç» səviyyəni də sıfırlayır.
- **Son 24 saatın hücum mənbələri** — IP, hadisə sayı, növlər; «Blokla» formanı doldurur.
- **Trafik** (istəyə görə) — son 15 dəqiqədə ən çox sorğu göndərən IP-lər (Loki nginx loqu).
- **Tarixçə** — açılmış və müddəti bitmiş bloklar.

Qorunmalar: IPv4 üçün /16-dan, IPv6 üçün /48-dən geniş şəbəkə; özəl/loopback
diapazonlar; universitet şəbəkəsinin tək ünvandan böyük hissəsi; **öz IP-niz** —
bunlar bloklanmır. Hər əməliyyat audit jurnalına və `ip_block_manual` hadisəsinə yazılır.

Bloklanmış ünvan bütün sorğulara 403 alır (az + en mətn, `Retry-After`).
Sağlamlıq yoxlamaları (`/ping/`, `/healthz`, `/metrics/` …) toxunulmur.

## 3. Komanda sətri (veb əlçatan olmayanda)

```bash
python manage.py security_shield list
python manage.py security_shield block 185.100.1.10 --duration 24h --reason "parol çiləmə"
python manage.py security_shield unblock 185.100.1.10
python manage.py security_shield revoke-sessions <istifadəçi_adı>
```

`--duration`: `1h`, `6h`, `24h`, `7d`, `30d`, `permanent`.

## 4. Təcili söndürmə (kill switch)

`.env` (env-update workflow, redeploy ilə) — açarlar `docker-compose.prod.yml`-dəki `x-app-env`-dən konteynerə keçir:

| Dəyişən | Təsir |
|---|---|
| `ATTACK_SHIELD_ENABLED=False` | bütün qalxan söndürülür (əl ilə bloklar da) |
| `ATTACK_SHIELD_BLOCK_ENABLED=False` | yalnız avtomatik blok; aşkarlama və əl ilə bloklar qalır |
| `ATTACK_SHIELD_BLOCK_THRESHOLD`, `ATTACK_SHIELD_STRIKE_WINDOW`, `ATTACK_SHIELD_BLOCK_DURATIONS`, `ATTACK_SHIELD_404_THRESHOLD` | həssaslıq |
| `ATTACK_SHIELD_ALLOWLIST` | vergüllə ayrılmış IP/şəbəkələr — heç vaxt avtomatik bloklanmır (məs. tərəfdaş, monitorinq xidməti) |
| `ATTACK_SHIELD_DATACENTER_ENABLED=False` | data mərkəzi IP-lərinin ilk şübhəli hadisədə bloklanması söndürülür (adi xal qaydası qalır). UI-dan da: «Sistem tənzimləmələri → Giriş və parol cəhdləri → Data mərkəzi IP-lərini ilk şübhəli hadisədə blokla» |
| `SECURITY_TXT_CONTACT` | `/.well-known/security.txt` əlaqəsi (məs. `mailto:…`); boşdursa 404 |

Qalxan keşə (Redis) əsaslanır və **açıq uğursuzluq** prinsipi ilə işləyir:
keş və ya DB xətası olsa, sorğu bloklanmır.

## 5. Playbook-lar

### 5.1 Parol təxmini / çiləmə (`credential_spray`, `decoy_login`)
1. «IP blokları → hücum mənbələri»ndə IP-ni tap; kənar IP-dirsə 24 saat blokla.
2. Eyni anda çox IP (botnet) → `account_targeted` hadisələrinə bax; hədəf hesabların
   sahiblərinə parol dəyişməsini tövsiyə et.
3. Universitet IP-sidirsə bloklama — İT ilə həmin kompüteri tap.

### 5.2 Hesab ələ keçirilməsi şübhəsi (`login_after_failures`)
1. İstifadəçi ilə əlaqə saxla (sistemdən kənar kanalla).
2. `security_shield revoke-sessions <ad>` — bütün sessiyaları bağla.
3. Parolu sıfırla; audit jurnalında həmin sessiyanın etdiklərini yoxla.
4. Mənbə IP-ni blokla.

### 5.3 Skaner / kəşfiyyat (`attack_probe`, `scan_404_flood`)
Adətən avtomatik blok kifayətdir. Təkrarlanan şəbəkə (eyni /24) → şəbəkəni 7 gün blokla.

### 5.4 DDoS / həcm hücumu
Tətbiq səviyyəsindəki blok yalnız kiçik həcmdə kömək edir. Bağlantı doyursa,
problem nginx/şəbəkə qatındadır: provayder və ya CDN (bax §6). «Trafik» cədvəli
ən böyük mənbələri göstərir — onları şəbəkə ilə blokla.

### 5.5 Fidyə proqramı / məlumat itkisi
1. Tətbiqi texniki rejimə keçir, serverə girişi məhdudlaşdır.
2. Ehtiyat nüsxələrin toxunulmazlığını yoxla (gündəlik dump + off-site).
3. Bərpanı əvvəlcə ayrıca mühitdə sına, sonra prod-a köçür.

## 6. Sahib/infrastruktur qərarı tələb edən tövsiyələr (hələ edilməyib)

| Tədbir | Niyə hələ yox |
|---|---|
| Əməkdaşlar üçün MFA / passkey | istifadəçi axınına təsir — sahib qərarı |
| Sızmış parol yoxlaması (HIBP k-anonymity) | xarici xidmətə sorğu |
| Yeni cihazdan giriş e-poçtu | poçt həcmi, M365 limitləri |
| nginx `limit_req` login üçün | kampus NAT-ı arxasında yalan bloklar riski |
| WAF (ModSecurity/Coraza + OWASP CRS) | əvvəl yalnız aşkarlama rejimində sınanmalı |
| CrowdSec / fail2ban (host səviyyəsi) | serverə paket quraşdırılması |
| Cloudflare / DDoS qoruması | DNS və sertifikat dəyişikliyi |
| ClamAV ilə yüklənən faylların yoxlanması | resurs xərci |
| 3-2-1-1-0 ehtiyat (dəyişməz nüsxə) | B2 hesabı gözlənilir |
| SSH sərtləşdirmə (yalnız açar, root yox) | server girişi |
| Wazuh / SIEM | ayrıca server |
| CI-da ZAP + Trivy skanı | CI vaxtı |
| `Clear-Site-Data` çıxışda | oflayn jurnal qaralamalarını silər — edilməməlidir |
| DNS CAA qeydi | DNS idarəçisi |
