# Öz CI runner-lərimiz (production serverdə, sərt limitli)

Repo private olanda GitHub-hosted dəqiqələr ödənişlidir. Bu qovluq CI job-larını öz serverimizdə işlədir:
label **`ems-ci`**. Deploy / data əməliyyatlarının runner-i ayrıdır və dəyişmir (`ems-prod`).

| Fayl | Nədir |
|---|---|
| `ci_runner.sh` | host skripti: `probe install pause pause-now resume status remove` (root lazım deyil) |
| `image/` | runner image-i (Ubuntu 24.04, versiyalar SHA-256 ilə pin-li) |
| `seccomp.json` | Docker-in defolt profili + yalnız namespace/mount çağırışları |
| `.github/workflows/ci-runner-setup.yml` | skripti serverdə işlədən manual workflow (yalnız `main`) |

## Limitlər (hamısı birlikdə; runner sayına bölünür)

12 CPU (hər runner-ə ayrıca 3 nüvə) · 20 GB RAM (swap yox) · ~40 GB disk · oxu 480 / yazı 240 MB/s · runner başına 4096 proses.
`cpu-shares=2`, `oom_score_adj=1000`: resurs çatmayanda sayt üstündür, birinci CI ölür.

Disk büdcəsi kernel kvotası DEYİL — konteynerdəki nəzarətçi ~30 saniyədən bir ölçür: bir job > 14 GB → kəsilir;
job-lar arasında qalan keş runner başına ≤ 5 GB (4 runner-də), artığı növbəti job-dan əvvəl silinir.
Ölçü (2026-12-20, arm64 Mac, 2 CPU / 4 GB): prod image qurma 320 s, tam smoke yığını 330 s, disk 7,5 GB; yaddaş
4 GB-a çatdı, amma job keçdi. İndi hər runner-də 5 GB var; job-lar yaddaşdan ölsə `runners=3` ilə `install` edin.
Host-da boş yer < 30 GB → yeni job götürülmür; < 20 GB → gedən job da dayandırılır.

## Quraşdırma

Repo **private** olmalıdır: ictimai repoda fork PR-ı öz kodunu `ems-ci`-yə yönəldə bilər (ilk quraşdırma 2026-12-20:
kənar iştirakçıların bütün run-ları təsdiqlə məhdudlaşdırılandan sonra edildi, repo sınaqdan sonra private oldu).

```bash
R=equrbanov7/EducationManagementStudentArena
gh workflow run ci-runner-setup.yml --ref main -f action=probe          # AppArmor / disk / yaddaş

# token 1 saat etibarlıdır; ekrana çıxmır
gh api -X POST repos/$R/actions/runners/registration-token -q .token | gh secret set CI_RUNNER_REG_TOKEN -R $R
gh workflow run ci-runner-setup.yml --ref main -f action=install -f runners=4
# iş bitən kimi (uğursuz olsa da):
gh secret delete CI_RUNNER_REG_TOKEN -R $R
gh api repos/$R/actions/runners -q '.runners[]|[.name,.status]|@tsv'    # ems-ci-1…4 online
```

`install` əvvəlcə özünüyoxlama işlədir (daxili Docker, `services:` portu, buildx, internet var / host və LAN yoxdur);
keçməsə heç bir runner qeydiyyatdan keçmir. Təkrar işlətmək təhlükəsizdir; qeydiyyatlı runner-ə token lazım deyil.

## CI-ni keçirmək / geri qaytarmaq

```bash
gh cache delete --all -R $R                              # bir dəfə: 26.04-də qurulmuş venv-lər 24.04-ə düşməsin
gh variable set CI_RUNS_ON -R $R --body '["ems-ci"]'     # yandır
gh variable delete CI_RUNS_ON -R $R                      # geri (GitHub-hosted)
```

Geri qaytaranda növbədə qalmış köhnə run-ları ləğv edib yenidən işlədin — label job yaranan anda yazılır.
`uptime-external.yml` həmişə GitHub-da qalır. Fork PR-ı dəyişəndən asılı olmayaraq GitHub-hosted-dır.

## İmtahan günü

`pause` — gedən job bitir, yenisi götürülmür · `pause-now` — dərhal dayandırır · `resume`.
Avtomatik pauza yoxdur; `install` və `resume` aktiv imtahan / canlı sessiya varsa özü imtina edir (`force` ilə keçilir).
`ems-ci` pauzada olanda CI (və ona görə deploy) növbədə gözləyir — təcili deploy üçün `CI_RUNS_ON`-u silin.

## Necə işləyir və nə qoruyur

* Bir job = konteynerin bir ömrü. Job bitir → konteyner çıxır → `restart: unless-stopped` təmiz rootfs, `/tmp` və
  proseslərlə qaldırır. Yalnız keş (`daxili Docker image-ləri`, Python/Node, iş qovluğu) və qeydiyyat qalır.
* Hər runner-in ÖZ Docker daemon-u və şəbəkə namespace-i var: paralel job-ların 5432/6379/80 portları toqquşmur.
* `--privileged` YOXDUR; docker.sock, host şəbəkəsi/pid-i, tətbiq qovluğu, `.env` mount olunmur. Daxili «root» host-da
  hüquqsuz UID 880000-dir; xarici rootfs yalnız-oxudur.
* Çıxış süzgəci konteynerin öz namespace-indədir, job onu dəyişə bilmir: bütün özəl şəbəkələr (host, LAN, digər
  compose şəbəkələri, metadata) və saytın ictimai ünvanı bağlıdır.

**Nə əlçatan qalır:** internet; Docker-in daxili DNS-i (host-un resolver-i ilə daxili adlar da həll oluna bilər, amma
ünvanlara qoşulmaq olmur); GitHub-ın keşi. **Qalan risk:** runner host ilə eyni kernel-i bölüşür — kernel boşluğu ilə
qaçış nəzəri olaraq mümkündür (ayrı VM bunu bağlayardı); job runner-in öz qeydiyyat açarını oxuya və runner proqramının
faylını dəyişə bilir — ona görə `ems-ci`-də yalnız öz repomuzun kodu işləməlidir (şübhədə: `remove` + `install`).
`seccomp` mount/namespace çağırışlarına, `systempaths=unconfined` isə daxili `/proc` mount-una görə açılıb:
onlarsız daxili Docker konteyner yarada bilmir.

### AppArmor

Ubuntu hüquqsuz user namespace-i məhdudlaşdırır. Skript Ubuntu-nun özündə yüklü olan profillərdən birini
(`rootlesskit` → `podman` → `crun`) işlədir. Heç biri yoxdursa `install` dayanır; `--privileged`-ə keçmir. O halda
host-da bir dəfə root ilə `rootlesskit` profili yüklənməlidir (`apparmor` paketi) — bu, sahib qərarıdır.

## Yeniləmə

Runner proqramı özü yenilənir (GitHub köhnə versiyaya job vermir). Image üçün: `image/Dockerfile`-da versiya + SHA-256
dəyişin, merge edin, `install` işlədin.

## Silmək

```bash
gh variable delete CI_RUNS_ON -R $R
gh workflow run ci-runner-setup.yml --ref main -f action=remove -f confirm=REMOVE
gh api repos/$R/actions/runners -q '.runners[]|select(.name|startswith("ems-ci-"))|.id' \
  | xargs -I{} gh api -X DELETE repos/$R/actions/runners/{}
```

## Ölçülmüş göstəricilər (2026-12-20, 4 runner)

Tam CI təxminən 1 saat 40 dəqiqə, deploy əlavə 8 dəqiqə çəkir (GitHub-hosted: ~22 dəqiqə). CI gedəndə 2 saniyədən
uzun sorğular 14 538-dən 12, getməyəndə 8 597-dən 3 olub; diskə yazı gözləməsi orta 5.5 ms-dən 12 ms-ə qalxıb.
Yenidən ölçmək: `prod-audit.yml` → `scope=iowindow`, `window=<başlanğıc>/<son>` (UTC, oxu-yalnız).
