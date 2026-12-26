# Elektron sənəd dövriyyəsi və imza mərkəzi — RİM rəhbəri üçün təlimat

Bu sənəd açarların yaradılmasından gündəlik nəzarətə qədər hər addımı izah edir. Əmrləri serverin administratoru
yazır, RİM rəhbəri isə yanında olub nəticəni təsdiqləyir. Əmrlər `qku` təşkilatı üçün yazılıb.

> **Bu imza nəyi bildirir.** Universitetin elektron möhürü universitetin öz qaydaları ilə qüvvədədir: sənədi kimin
> verdiyini və sonradan dəyişdirilmədiyini göstərir. Dövlət tərəfindən tanınan gücləndirilmiş elektron imza deyil.

## 1. Dörd açar və onların yeri

| Açar | Nə işə yarayır | Harada saxlanılır | İtsə nə olur |
|---|---|---|---|
| **Fayl açarı** (`ESD_FILE_KEYS`) | Yüklənən sənədləri şifrələyir | Serverin `.env` faylı + seyfdə nüsxə | Həmin açarla yazılmış sənədlər **həmişəlik açılmır** |
| **Mərkəz açarı** (`ESD_CA_KEYS`) | Bazadakı möhür açarını şifrələyir | Serverin `.env` faylı + seyfdə nüsxə | Möhür dayanır, kök açarla yenidən qurulur |
| **Kök açar** (`wcu-root.pem`) | İmza mərkəzini yeniləyir | **Yalnız** iki USB-də, parolla | Mərkəz bitəndə (3 il) yenilənə bilmir |
| **Kök açarın parolu** | Kök açar faylını açır | Möhürlü zərfdə, USB-lərdən **ayrı** yerdə | Kök açarın özü itmiş sayılır |

İki qayda:

1. Bu açarlar heç vaxt məktub, mesaj, GitHub və ya ekran şəkli ilə göndərilmir. GitHub-dakı «Prod .env Update» əməli
   də **işlədilmir**: yazılan dəyər orada görünür.
2. Açarların nüsxəsi fayl nüsxələri (backup) ilə bir yerdə saxlanılmır. Əks halda nüsxəni oğurlayan sənədləri aça bilər.

## 2. Kim nəyə cavabdehdir

| İş | Məsul şəxs | Əvəz edən |
|---|---|---|
| Ümumi nəzarət, qərarlar | ______________________ (RİM rəhbəri) | ______________________ |
| Serverdə əmrlərin icrası | ______________________ | ______________________ |
| 1-ci USB və onun seyfi | ______________________ | ______________________ |
| 2-ci USB (başqa binada) | ______________________ | ______________________ |
| Kök açarın parolu (zərf) | ______________________ | ______________________ |
| Fayl və mərkəz açarlarının nüsxəsi | ______________________ | ______________________ |
| Yarımillik bərpa məşqi | ______________________ | ______________________ |

USB-ni və parolu eyni adam saxlamasın.

## 3. İşə başlamazdan əvvəl nə hazır olmalıdır

- [ ] Yuxarıdakı cədvəl doldurulub.
- [ ] İki yeni USB, bir zərf, iki seyf (ayrı binalarda) var.
- [ ] Hər gecəki kənar nüsxə (backup) işləyir: Sistem monitorinqində `OffsiteBackupStale` xəbərdarlığı yoxdur.
- [ ] `.env`-də `DOCUMENT_VERIFY_BASE_URL` universitetin açıq https ünvanıdır. Bu ünvan sertifikatların **içinə yazılır**,
      sonradan dəyişmək üçün sertifikatlar yenilənməlidir.
- [ ] `.env`-də `OBJECT_STORAGE_ENABLED` yoxdur və ya `False`-dur. Açıqdırsa sənədlər kənar anbara gedir və
      gecəlik nüsxəyə **düşmür** — əvvəlcə həmin anbarın öz nüsxəsi qurulmalıdır.
- [ ] `.env`-də `APP_MEM_LIMIT` ya yoxdur, ya da ən azı `4096M`-dir (yükləmələr diskə yox, yaddaşa buferlənir).
- [ ] İmtahan getmir.

**Sıra vacibdir: əvvəl açarlar (4-cü bölmə), sonra yeni versiya (5-ci bölmə).** Açarsız yeni versiya qoşula bilmir: yoxlama
quraşdırmanı dayandırır, sayt köhnə versiyada işləməyə davam edir, amma açarlar yazılana qədər **heç kim heç bir
yenilik qoşa bilmir**.

## 4. Fayl və mərkəz açarlarının yaradılması

Hər şey serverdə edilir. Skript açarı ekrana çıxarmır, yalnız «iz» (qısa yoxlama kodu) göstərir.

**4.1.** Skript serverdə hələ yoxdursa, layihədən bir faylı serverə köçürün (öz kompüterinizdə):

```bash
scp scripts/ops/esd_generate_keys.py ISTIFADECI@SERVER:/tmp/
```

**4.2.** Açarları yaradın. `/run` qovluğu diskdə deyil, yaddaşdadır:

```bash
sudo python3 /tmp/esd_generate_keys.py --out /run/esd-keys.env
```

Ekranda iki sətir görünür: `ESD_FILE_KEYS: id=… iz=… aktiv` və `ESD_CA_KEYS: id=… iz=… aktiv`. İzləri dəftərə yazın.

**4.3.** `.env` faylına əlavə edin. Əvvəlki sətirlər (varsa) çıxarılır, faylın sahibi və icazələri dəyişmir:

```bash
cd /home/wcu/EducationManagementStudentArena
sudo bash -c '
  set -e; umask 077
  grep -vE "^ESD_(FILE|CA)_(KEYS|ACTIVE_KEY_ID)=" .env > /run/env.new
  tail -c1 /run/env.new | read -r _ || echo >> /run/env.new
  cat /run/esd-keys.env >> /run/env.new
  cat /run/env.new > .env
  rm /run/env.new'
sudo python3 /tmp/esd_generate_keys.py --check .env
```

Sonuncu əmr «Qaydasındadır» yazmalı və **eyni izləri** göstərməlidir. İşləyən sayta hələ heç bir təsir yoxdur.

**4.4.** Ehtiyat nüsxə: `/run/esd-keys.env` faylını ayrıca, şifrli daşıyıcıya köçürün (server nüsxələri olan yerə yox) və
daşıyıcıdakı faylı yoxlayın — izlər eyni olmalıdır:

```bash
python3 /tmp/esd_generate_keys.py --check /YOL/esd-keys.env
```

**4.5.** Müvəqqəti faylı silin: `sudo rm /run/esd-keys.env`

## 5. Yeni versiyanın qoşulması

Adi qayda ilə, imtahan olmayan vaxt. Quraşdırma açarları özü yoxlayır. `esd.E001` və ya `digital_signatures.E001`
yazısı ilə dayanarsa, sayt köhnə versiyada işləyir: 4.3-ə qayıdın.

Qoşulandan sonra yoxlayın:

```bash
cd /home/wcu/EducationManagementStudentArena
docker compose -f docker-compose.prod.yml run --rm app python manage.py check --deploy --fail-level WARNING
```

Nəticə: `System check identified no issues`.

## 6. İmza mərkəzinin qurulması (bir dəfə)

**6.1.** Parolu hazırlayın: ən azı 12 simvol, tövsiyə — təsadüfi 5–6 söz. Kağıza yazıb zərfə qoyun.

**6.2.** Yaddaşda müvəqqəti qovluq açın və mərkəzi qurun. Parol iki dəfə soruşulur və ekranda görünmür:

```bash
cd /home/wcu/EducationManagementStudentArena
APP_UID="$(docker compose -f docker-compose.prod.yml run --rm -T app id -u)"
sudo install -d -m 700 -o "$APP_UID" /run/esd-root
docker compose -f docker-compose.prod.yml run --rm -v /run/esd-root:/root-key app \
  python manage.py esd_ca_bootstrap --organization qku --root-key-out /root-key/wcu-root.pem
```

Ekranda «İmza mərkəzi quruldu», seriya nömrələri, tarixlər və **«Kökün izi»** çıxır. Kökün izini dəftərə yazın.

**6.3.** Kök açarı iki USB-yə köçürün. Fayl parolla şifrlənib, ona görə öz kompüterinizə köçürmək olar:

```bash
# serverdə
sudo install -m 600 -o "$USER" /run/esd-root/wcu-root.pem "/run/user/$(id -u)/wcu-root.pem"
sudo sha256sum /run/esd-root/wcu-root.pem
# öz kompüterinizdə, hər USB üçün ayrıca
scp 'ISTIFADECI@SERVER:/run/user/$(id -u)/wcu-root.pem' /USB/wcu-root.pem
```

**6.4.** Hər USB-ni çıxarıb **yenidən taxın** və iki yoxlama edin:

```bash
sha256sum /USB/wcu-root.pem      # Mac-da: shasum -a 256 … ; Windows-da: certutil -hashfile … SHA256
openssl pkey -in /USB/wcu-root.pem -pubout -outform DER | openssl dgst -sha256
```

Birinci nəticə serverdəki ilə, ikinci nəticə (parol soruşulur) dəftərdəki **«Kökün izi»** ilə eyni olmalıdır. İkinci yoxlama
həm faylın, həm də parolun düzgün olduğunu sübut edir.

**6.5.** Yalnız hər iki USB yoxlanandan sonra serverdəkiləri silin:

```bash
sudo rm /run/esd-root/wcu-root.pem "/run/user/$(id -u)/wcu-root.pem" && sudo rmdir /run/esd-root
```

**6.6.** USB-ləri iki ayrı seyfə, parol zərfini üçüncü yerə qoyun. Kök açarın serverdə və kompüterdə nüsxəsi qalmamalıdır.

## 7. Möhürün yoxlanması və açılması

**7.1.** Nümunə sənədi möhürləyin və ümumi vəziyyəti yoxlayın:

```bash
docker compose -f docker-compose.prod.yml run --rm app \
  python scripts/ops/esd_health_check.py --organization qku --sample-out /tmp/numune.pdf
```

Axırıncı sətir `NƏTİCƏ: hər şey qaydasındadır` olmalıdır. Skript nümunənin dəyişdirilmiş variantının qəbul olunmadığını da
yoxlayır.

**7.2.** `.env`-də bu sətri dəyişin və yeni versiya qoşulan kimi adi quraşdırmanı işə salın. Bu dəyər sirr deyil:

```
ESD_PDF_SEAL_ENABLED=True
```

`.env` faylını dəyişmək özü kifayət etmir: konteynerlər yenidən yaradılmalıdır, bunu quraşdırma edir.

**7.3.** Kabinetdən bir rəsmi sənəd (məsələn, transkript) yükləyin. Sonra:

- sənəddəki QR kodu telefonla açın — yoxlama səhifəsi (`/yoxla/…`) sənədi tapmalı və möhür vaxtını göstərməlidir;
- eyni səhifədə həmin PDF-i seçib «Müqayisə et» düyməsini basın — «Fayl universitetin verdiyi nüsxə ilə tam eynidir»
  yazısı çıxmalıdır.

PDF oxuyan proqram (Adobe Reader) möhürü «naməlum imzalayan» kimi göstərə bilər. Bu normaldır: proqram universitetin
mərkəzini tanımır. Sertifikat zənciri açıqdır: `https://ÜNVAN/elektron-imza/<təşkilat nömrəsi>/zencir.pem`.

**Söndürmək lazım olsa:** `ESD_PDF_SEAL_ENABLED=False` və quraşdırma. Əvvəl möhürlənmiş sənədlər etibarlı qalır.

## 8. Avtomatik gedən işlər

| İş | Vaxt (Bakı) | Baş tutmasa |
|---|---|---|
| Ləğv siyahısının yenilənməsi (30 gün qüvvədədir) | Bazar ertəsi 04:15 | 9-cu bölmədəki `esd_ca_crl` əmri |
| «Möhürün müddəti bitir» bildirişi (son 30 gün, hər gün) | 08:40 | Tarixi öz təqviminizə də yazın |
| Sənəd tarixçəsinin günlük izi — audit jurnalına, onunla kənar nüsxəyə | 00:20 | Növbəti gecə buraxılmış günlər özü tamamlanır |

İmza mərkəzi qurulana qədər bu işlər heç nə etmir. Bildiriş superadminlərə və sənəd dövriyyəsini idarə hüququ olan
rəhbərlərə (`esd.manage`, o cümlədən tam hüquqlular) gedir.

## 9. Təqvim üzrə işlər

**Hər il — möhürün yenilənməsi** (bildiriş gələndə). Kök açar lazım deyil, köhnə sənədlər etibarlı qalır:

```bash
docker compose -f docker-compose.prod.yml run --rm app python manage.py esd_ca_renew_seal --organization qku
```

**Hər 3 ildən bir — mərkəzin yenilənməsi.** Bildirişdə «seyfdəki kök açar lazımdır» yazılır. USB-dəki faylı 6.2-dəki kimi
`/run/esd-root` qovluğuna qoyun (sahibi `$APP_UID`, rejimi 600), sonra:

```bash
sudo install -m 600 -o "$APP_UID" /USB/wcu-root.pem /run/esd-root/wcu-root.pem
docker compose -f docker-compose.prod.yml run --rm -v /run/esd-root:/root-key app \
  python manage.py esd_ca_reissue_issuing --organization qku --root-key /root-key/wcu-root.pem
```

Sonda 6.5-dəki kimi serverdəki faylı silin. Kök açarın özü 10 il qüvvədədir.

**Lazım olanda — ləğv siyahısı əl ilə:**

```bash
docker compose -f docker-compose.prod.yml run --rm app python manage.py esd_ca_crl --organization qku
```

**Hər 6 aydan bir** — USB-ləri 6.4-dəki kimi yoxlayın və 12-ci bölmədəki bərpa məşqini edin.

## 10. Fayl və mərkəz açarlarının planlı dəyişdirilməsi

Açar ələ keçməyibsə məcburi deyil. Yeni açar **əlavə olunur**, köhnə açar siyahıda qalır:

```bash
cd /home/wcu/EducationManagementStudentArena
sudo python3 scripts/ops/esd_generate_keys.py --out /run/esd-keys.env --rotate-from .env
```

1. 4.3, 4.4 və 4.5 addımlarını təkrarlayın, quraşdırma edin. Yalnız bir açarı dəyişmək üçün əmrə `--only ca` və ya
   `--only file` əlavə edin; bu halda 4.3-dəki `(FILE|CA)` yerinə yalnız `CA` və ya `FILE` yazın.
2. Mərkəz açarını dəyişmisinizsə, möhür açarını yeni açara keçirin (hər təşkilat üçün):

```bash
docker compose -f docker-compose.prod.yml run --rm app python manage.py esd_ca_rewrap_keys --organization qku
```

3. `esd_health_check.py` əmrini işlədin. Hər şey qaydasındadırsa, `ESD_CA_KEYS`-dən köhnə açarı çıxarmaq olar.

**`ESD_FILE_KEYS`-dən köhnə açar heç vaxt çıxarılmır** — əvvəlki sənədlər yalnız onunla açılır.

## 11. Açar itəndə və ya oğurlananda

Əvvəlcə RİM rəhbərinə xəbər verin və vaxtı yazın. Heç nəyi silməyin.

| Nə olub | Nə etməli |
|---|---|
| **Fayl açarı itib** | Seyfdəki nüsxəni `.env`-ə qaytarın (4.3) və quraşdırma edin. Nüsxə də yoxdursa, həmin sənədlər açılmır; yeni açar yalnız yeni sənədləri qoruyur |
| **Mərkəz açarı itib** | Seyfdəki nüsxəni qaytarın. Yoxdursa: `--only ca` ilə yeni açar yaradın, `.env`-ə yazın, quraşdırma edin, sonra 9-cu bölmədəki `esd_ca_reissue_issuing`. Köhnə sənədlər etibarlı qalır |
| **Server və ya `.env` oğurlanıb** | Serveri təmizləyəndən sonra hər iki açarı dəyişin (10-cu bölmə) və aşağıdakı «ləğv ilə yenilə» əmrini işlədin. Oğurlanmış fayl açarı ilə götürülmüş sənədləri geri qaytarmaq olmur — kimlərin sənədləri olduğunu müəyyən edib xəbər verin |
| **Bir USB itib** | Fayl parolla qorunur. İkinci USB-dən yeni nüsxə çıxarın, itki aktı yazın |
| **USB və parol birlikdə oğurlanıb** və ya **hər iki USB itib** | Kök açar etibarsızdır. `ESD_PDF_SEAL_ENABLED=False` edin və tərtibatçıya müraciət edin: kökü dəyişən əmr hazırda yoxdur |

**Ləğv ilə yenilə** (yalnız açarlar oğurlananda). Bundan sonra **əvvəl möhürlənmiş bütün sənədlər «ləğv olunub» görünür** və
yenidən verilməlidir:

```bash
docker compose -f docker-compose.prod.yml run --rm -v /run/esd-root:/root-key app \
  python manage.py esd_ca_reissue_issuing --organization qku --root-key /root-key/wcu-root.pem \
  --revoke-previous "Server açarları ələ keçib, bütün mərkəzlər ləğv olunur."
```

**Tək bir sertifikatı ləğv etmək** (səbəb ən azı 20 simvol, geri qaytarılmır):

```bash
docker compose -f docker-compose.prod.yml run --rm app python manage.py esd_ca_revoke \
  --organization qku --serial SERIYA --reason "Səbəbi burada tam yazın."
```

`.env`-in köhnə nüsxələrini (`.env.bak`, `.env.bak.*`) unutmayın: onlarda da açarlar var. Oğurluqdan sonra yeni
açarlar işləyəndə və yoxlama keçəndə həmin nüsxələri silin.

Mərkəz açarı itib mərkəz yenilənəndən sonra yoxlama skripti köhnə mərkəz üçün «uyğun master açar tapılmadı» yazmağa
davam edir. Bu gözləniləndir: yalnız **yeni** seriya nömrələri üçün problem yazılmamalıdır.

## 12. Bərpa məşqi (6 aydan bir)

Məqsəd: serverdən kənar nüsxə + seyfdəki açarlar birlikdə sənədləri həqiqətən açır. Canlı sayta toxunulmur. Boş yer
bazanın iki həcmi + bütün fayllar qədər olmalıdır.

**12.1.** Bazanı və faylları kənar nüsxədən müvəqqəti yerə çıxarın:

```bash
cd /home/wcu/EducationManagementStudentArena
D=/var/tmp/emsarena-offsite-restore; sudo install -d -m 700 $D
sudo OFFSITE_RESTORE_DIR=$D /usr/local/sbin/emsarena-offsite-backup.sh restic restore latest \
  --host emsarena-prod --path /emsarena.sql --target /restore
sudo OFFSITE_RESTORE_DIR=$D /usr/local/sbin/emsarena-offsite-backup.sh restic restore latest \
  --host emsarena-prod --path /backup/media --include /backup/media/esd --target /restore
sudo scripts/ops/restore_drill.sh --keep --db emsarena_restore_esd $D/emsarena.sql
```

**12.2.** Seyfdəki açarlarla yoxlayın. Açarlar `.env`-dən yox, **ehtiyat nüsxədən** götürülür — məşqin mənası budur:

```bash
sudo docker compose --env-file .env --env-file /YOL/esd-keys.env -f docker-compose.prod.yml run --rm -T \
  -v /var/tmp/emsarena-offsite-restore/backup/media:/app/media:ro release sh -c '
    export DATABASE_URL="${MIGRATION_DATABASE_URL%@*}@postgres:5432/emsarena_restore_esd"
    python scripts/ops/esd_health_check.py --organization qku'
```

Dörd sətir oxunur: fayllar açılır, açarlar açılır, tarixçə zənciri bütövdür, günlük izlər uyğundur. «Günlük həş uyğun
gəlmir» yazısı tarixçənin sonradan dəyişdirildiyini göstərə bilər: bazaya toxunmayın və araşdırma başladın.

**12.3.** Təmizləyin. Əmri yazmazdan əvvəl bazanın adını iki dəfə yoxlayın:

```bash
docker exec -i emsarena-postgres sh -c 'dropdb -U "$POSTGRES_USER" emsarena_restore_esd'
sudo rm -r /var/tmp/emsarena-offsite-restore
```

| Tarix | Kim | Fayl sayı | Nəticə |
|---|---|---|---|
| | | | |

## 13. Texniki qeydlər (administrator üçün)

- **Quraşdırma sırası.** `remote_deploy.sh`: `.env` yoxlaması → image → `check --deploy` → baza nüsxəsi → miqrasiya →
  yeniləmə. Açar yoxdursa `check --deploy`-da dayanır: miqrasiya olunmur, heç nə yenidən başlamır.
  `DEPLOY_CHECK_FAIL_LEVEL=ERROR` kömək etmir (bunlar «Error»-dur) və yoxlama yumşaldılmamalıdır.
- **`.env` tək kifayət deyil.** Compose `env_file` işlətmir: dəyişən yalnız `docker-compose.prod.yml`-dəki `x-app-env`
  siyahısında olanda konteynerə düşür. ESD dəyişənləri orada var: `app`, `celery_worker`, `celery_worker_heavy`,
  `celery_beat`, `release`.
- **Kənar nüsxə.** `offsite_backup.sh` bazanı və bütün media-nı (`media/esd/` daxil, şifrli halda) göndərir; `.env`
  göndərilmir. Yəni açarlar nüsxədə yoxdur və ayrıca saxlanmalıdır.
- **Yükləmələr.** Sənəd yüklənəndə app-da `/upload-tmp`, nginx-də `/var/cache/nginx/esd_body` işlənir — hər ikisi
  yaddaşdadır. Dolsa, o anda gedən yükləmə 500 alır, təkrar cəhd keçir. Ölçü: `APP_UPLOAD_TMPFS_SIZE`, `APP_MEM_LIMIT`.
  Serverdə swap varsa, yaddaşdakı məlumat ora düşə bilər.
