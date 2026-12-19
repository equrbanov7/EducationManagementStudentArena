# Təhlükəsizlik sərtləşdirməsi 2026-12-19: infrastruktur hissəsi

Son yeniləmə: 2026-12-19. Bu sənəd `docker-compose.prod.yml`-ə əlavə olunan üç hissəni izah edir:

1. nginx-in ikinci, **təhlükəsizlik access logu** (host fail2ban və CrowdSec üçün);
2. **CrowdSec**: yalnız aşkarlama rejimində, heç nəyi bloklamır;
3. **ClamAV**: yüklənən faylların antivirus yoxlaması. Defoltda tətbiq onu işlətmir.

Bunlardan əlavə, Prometheus-a yeni alertlər qoşulub (bölmə 5). INFRA-01 (owner DB URL-i yalnız birdəfəlik
`release` servisində) artıq 2026-12-16-da tətbiq olunub; bax `docs/audits/2026-12-12-claude/INFRA-01_PLAN.md`.

---

## 1. nginx təhlükəsizlik logu

| Nə | Harada |
|---|---|
| Konfiq | `docker/nginx/nginx.conf`: `log_format emsarena_sec` və əsas server-də ikinci `access_log` |
| Konteynerdə yol | `/var/log/nginx-sec/access.log` |
| Host qovluğu | `.env` `NGINX_SECLOG_DIR` (defolt `/var/log/emsarena-nginx`) |
| Oxuyanlar | host fail2ban (istəyə bağlı) və `crowdsec` konteyneri (read-only) |

Necə işləyir:

- Format nginx-in standart «combined» formatıdır. CrowdSec-in `crowdsecurity/nginx-logs` parser-i və
  fail2ban-ın nginx filtrləri onu birbaşa tanıyır.
- Sorğu sətri (`?` və ondan sonrası) **yazılmır**. Axtarışlarda FİN və ad-soyad olur, ona görə bu PII-dir.
  Yol isə müştərinin göndərdiyi xam formada qalır (məs. `/wp-login.php/%2e%2e/x`), çünki CVE imzaları elə orada görünür.
- Log server səviyyəsindədir. Ona görə yad Host ilə gələn və səssizcə bağlanan sorğular (`444`) da, icazəsiz
  HTTP metodları (`405`) da loga düşür.
- Stdout-dakı əsas log (`emsarena_main` → Loki) olduğu kimi qalır.

### Rotasiya (sahib, bir dəfə)

nginx faylı açıq saxlayır və konteyner özü onu rotasiya etmir. Host-da logrotate qaydası qoyun.
`copytruncate` lazımdır, çünki nginx-ə siqnal göndərmək tələb olunmur:

```bash
sudo tee /etc/logrotate.d/emsarena-nginx-sec >/dev/null <<'EOF'
/var/log/emsarena-nginx/access.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
EOF
sudo logrotate -d /etc/logrotate.d/emsarena-nginx-sec   # quru yoxlama
```

---

## 2. CrowdSec: yalnız aşkarlama

- Servis `crowdsec`-dir (`crowdsecurity/crowdsec`, versiyası pin-lənib), konteyner adı `emsarena-crowdsec`.
- nginx təhlükəsizlik logunu oxuyur (`docker/crowdsec/acquis.yaml`). Kolleksiyalar:
  `crowdsecurity/nginx`, `crowdsecurity/base-http-scenarios`, `crowdsecurity/http-cve`.
- **Bouncer yoxdur.** CrowdSec heç bir IP-ni bloklamır. O, yalnız alert və «qərar» qeydə alır, amma bu qərarları
  heç kim icra etmir. Tətbiqin öz hücum qalxanı (`apps/monitoring/shield/`) əvvəlki kimi işləyir.
- LAN, docker körpüsü və loopback heç vaxt flag olunmur. Bunu
  `docker/crowdsec/parsers/s02-enrich/emsarena-lan-whitelist.yaml` təmin edir; aralıqlar nginx `geo $ems_zone`
  daxili zonası ilə eynidir.
- LAPI (8080) və metrik portu (6060) host-a açılmır. Prometheus 6060-ı daxili şəbəkədən oxuyur.
- Online API (CAPI): community blocklist qeydiyyatsız işləyir. Bunun qarşılığında CrowdSec-ə hücum edən IP və
  ssenari adı göndərilir. Bunu istəmirsinizsə `.env`-də `CROWDSEC_DISABLE_ONLINE_API=true` yazın və konteyneri
  yenidən yaradın.
- Heç bir servis CrowdSec-dən asılı deyil. O düşsə də tətbiq işləyir; vəziyyət `TargetDown` və `ContainerDown`
  alertlərində görünür.

### Qərarları necə oxumaq

```bash
# APP_DIR qovluğunda (compose faylının yanında)
docker compose -f docker-compose.prod.yml exec crowdsec cscli alerts list            # son alertlər
docker compose -f docker-compose.prod.yml exec crowdsec cscli alerts inspect <ID> -d  # bir alertin detalı
docker compose -f docker-compose.prod.yml exec crowdsec cscli decisions list          # qeydə alınmış (icra olunmayan) qərarlar
docker compose -f docker-compose.prod.yml exec crowdsec cscli metrics                 # parser/ssenari statistikası
```

Tapılan mənbəni bloklamaq lazımdırsa, bunu indiki kimi tətbiqin «IP blokları» bölməsindən edin.

Gələcək addım: host firewall bouncer-i (`crowdsec-firewall-bouncer`) quraşdırıb CrowdSec-i bloklama rejiminə
keçirmək. Bu ayrıca qərardır: əvvəlcə bir neçə həftə yalançı pozitivlər müşahidə olunmalıdır.

---

## 3. ClamAV: yüklənən faylların yoxlanması

- Servis `clamav`-dır (`clamav/clamav:1.4.x`, LTS), konteyner adı `emsarena-clamav`. clamd TCP 3310-da
  yalnız daxili şəbəkədə dinləyir.
- İmza bazası `clamav_db` volume-undadır. Bazanı image-in içindəki `freshclam` gündə 4 dəfə yeniləyir.
- **İlk start bir neçə dəqiqə çəkir**, çünki baza internetdən yüklənir (bir neçə yüz MB). Healthcheck `start_period`
  15 dəqiqədir.
- `ConcurrentDatabaseReload no` qoyulub. Baza yenilənərkən yaddaş ikiqat artmır (1.5 GB limit aşılmır), amma
  yenilənmə anında skan bir neçə saniyə gözləyir.
- app və celery `clamav`-dan **asılı deyil** (`depends_on` yoxdur). Ölü clamav deploy-u dayandırmır.

### Yoxlamanı necə açmaq

Defoltda hər şey sönükdür. Addımları sırayla edin, hər addımdan sonra bir gün müşahidə edin.

1. **clamav sağlamdır?**
   ```bash
   docker compose -f docker-compose.prod.yml ps clamav            # (healthy) olmalıdır
   docker compose -f docker-compose.prod.yml exec clamav clamdcheck.sh
   ```
2. **Yoxlamanı açın (fail-open).** `.env`-də `CLAMAV_ENABLED=true` yazın və deploy edin. clamd cavab
   verməsə də yükləmə keçir, amma hadisə `upload_av_error` kimi sayılır və bu `SecurityAvDown` alertini
   yandırır. Virus tapılanda fayl rədd olunur və `SecurityUploadMalware` (critical) alerti yanır.
3. **İstəsəniz fail-closed edin.** `.env`-də `CLAMAV_FAIL_CLOSED=true` yazın. Bundan sonra clamd əlçatmaz
   olanda yükləmə rədd olunur. Bunu yalnız `SecurityAvDown` bir neçə gün susqun qalandan sonra edin, əks halda
   clamav restart olanda müəllimlər fayl yükləyə bilməz.

Geri qaytarmaq: `CLAMAV_FAIL_CLOSED=false`, lazım olsa `CLAMAV_ENABLED=false`, sonra deploy.

---

## 4. Yeni `.env` açarları

| Açar | Defolt | Məna |
|---|---|---|
| `NGINX_SECLOG_DIR` | `/var/log/emsarena-nginx` | nginx təhlükəsizlik logunun host qovluğu |
| `CLAMAV_ENABLED` | `false` | Yükləmələrin antivirus yoxlaması |
| `CLAMAV_FAIL_CLOSED` | `false` | clamd əlçatmazdırsa yükləməni rədd et |
| `CLAMAV_HOST` / `CLAMAV_PORT` / `CLAMAV_TIMEOUT` | `clamav` / `3310` / `10` | clamd ünvanı və gözləmə vaxtı (saniyə) |
| `CLAMAV_MEM_LIMIT` | `1536M` | clamav konteynerinin yaddaş tavanı |
| `CROWDSEC_DISABLE_ONLINE_API` | `false` | CrowdSec CAPI-ni (community blocklist və siqnal paylaşımı) söndürür |
| `CROWDSEC_MEM_LIMIT` | `512M` | crowdsec konteynerinin yaddaş tavanı |
| `PRIVILEGED_OUTSIDE_TOTP_REQUIRED` | `True` | İmtiyazlı hesab kənardan yalnız TOTP ilə daxil olur |
| `NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP` | `True` | Superadmin kənardan TOTP ilə daxil olur (`False` olsa kənardan giriş tam rədd edilir) |

---

## 5. Alertlər (`docker/prometheus/alerts.yml`, qrup `emsarena-security-hardening`)

| Alert | Şərt | Önəm |
|---|---|---|
| `SecurityLoginFailuresSpike` | 10 dəqiqədə 100-dən çox uğursuz/kilidlənmiş giriş | warning |
| `SecurityTotpFailures` | 15 dəqiqədə 10-dan çox səhv TOTP | warning |
| `SecuritySuperadminOutsideLogin` | Superadmin kənardan daxil olub | warning |
| `SecurityZoneDeniedSpike` | 10 dəqiqədə 50-dən çox zona rəddi | warning |
| `SecurityUploadMalware` | Yükləmədə virus | critical |
| `SecurityAvDown` | 15 dəqiqədə 20-dən çox antivirus xətası | warning |
| `CrowdSecAlerts` | 15 dəqiqədə 20-dən çox CrowdSec ssenarisi | warning |
| `CrowdSecNoNginxLog` | 30 dəqiqədir nginx təhlükəsizlik logundan sətir gəlmir | warning |

Tətbiq hadisələri `core/security_metrics.py`-dəki `ems_security_events_total{event=...}` sayğacından gəlir.
Label-lərdə IP və ya istifadəçi adı yoxdur. CrowdSec metrikləri `emsarena-crowdsec` scrape job-undandır.

---

## 6. Deploy-dan sonra yoxlama

```bash
docker compose -f docker-compose.prod.yml ps crowdsec clamav
ls -l /var/log/emsarena-nginx/access.log && tail -3 /var/log/emsarena-nginx/access.log   # sorğu sətri olmamalıdır
docker compose -f docker-compose.prod.yml exec crowdsec cscli metrics show acquisition    # access.log oxunur
docker compose -f docker-compose.prod.yml exec -T app env | grep -c MIGRATION_DATABASE_URL   # 0 (INFRA-01)
```
