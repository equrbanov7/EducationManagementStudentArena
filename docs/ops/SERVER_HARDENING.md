# Server hardening: SSH, fail2ban web jail-ləri, logrotate

Son yeniləmə: 2026-12-19 (təhlükəsizlik dalğası).

Prod server (`wcuserver`) internetə yalnız `ems.wcu.edu.az` domeni ilə açıqdır: router yalnız 80 və 443 portlarını ötürür. Sahib serverə SSH ilə deyil, AnyDesk → ESXi konsolu / iLO ilə girir. Buna görə SSH-ı (22) yalnız LAN-a açıq saxlamaq olar.

Bütün dəyişikliklər tək skriptdədir: `scripts/ops/server_hardening.sh`. Təzə server də, `prod-host-maint` workflow-u da eyni skripti işlədir. Workflow onu host namespace-də root kimi işə salır (`nsenter`); sudo parolu lazım deyil.

| Rejim | Workflow (`🛠 Prod host maintenance`) | confirm | Nə edir |
|---|---|---|---|
| `fail2ban-web` | action = `fail2ban-web` | `F2B` | nginx security log üçün 3 jail, logrotate, fail2ban-ın docker-dən sonra qalxması |
| `ssh` | action = `harden-ssh` | `SSH` | sshd drop-in + ufw: 22 yalnız özəl şəbəkələrdən |
| — | action = `fail2ban-unban` + `ip` | `UNBAN` | IP-ni bütün jail-lərdən çıxarır |
| `all` | — (təzə serverdə `sudo scripts/ops/server_hardening.sh`) | — | apt fail2ban, ufw, docker log default, `ssh` + `fail2ban-web` |

`action = status` hər dəfə bunları da göstərir: ufw nömrəli qaydaları, sshd-nin effektiv parametrləri (`sshd -T`), fail2ban jail-ləri və ban sayları. IP siyahısı çap olunmur.

---

## 1. İşləmə sırası

1. **Kodu deploy et.** nginx `/var/log/emsarena-nginx/access.log` faylına yazmalıdır: `docker-compose.prod.yml`-dakı bind mount (`NGINX_SECLOG_DIR`, defolt `/var/log/emsarena-nginx`), format `emsarena_sec`. Bu olmadan jail-lər boş fayl oxuyur: zərər yoxdur, amma heç kim ban olunmur. `.env`-də `NGINX_SECLOG_DIR` dəyişdirilibsə, `jail.d/emsarena-web.local`-dakı `logpath` da dəyişdirilməlidir.
2. **`fail2ban-web`** (confirm = `F2B`).
3. **`harden-ssh`** (confirm = `SSH`). Bundan əvvəl LAN-dakı kompüterdən açarla SSH girişini yoxlayın (bölmə 3).
4. **`status`** — nəticəni yoxlayın (bölmə 2).

Hər addım idempotentdir: təkrar işlətmək olar.

## 2. Nə dəyişir və necə yoxlanır

### fail2ban web jail-ləri

| Jail | Nəyi sayır | Hədd | Ban |
|---|---|---|---|
| `emsarena-scan` | kəşfiyyat yolları: `/.env`, `/.git/`, `wp-login`, `wp-admin`, `xmlrpc.php`, `phpmyadmin`, `/cgi-bin/`, istənilən `.php`, `/actuator`, `/server-status`, `/vendor/phpunit`, `/.aws`, `/config.json` və s. Yalnız 4xx/5xx cavablı sorğular | 3 / 10 dəq | 24 saat, təkrarda artır (ən çox 30 gün) |
| `emsarena-badhost` | 444 — domen olmayan Host (bare IP, yad domen) | 5 / 10 dəq | 6 saat |
| `emsarena-flood` | 429 — nginx sürət limiti | 300 / 5 dəq | 15 dəq |

- **Ban harada yazılır:** `DOCKER-USER` iptables zəncirinə. nginx docker-in publish etdiyi portdadır, ona görə paket host-un `INPUT` zəncirinə düşmür və orada ban işləməzdi. Zəncir yoxdursa, skript onu yaradır.
- **Heç vaxt ban olunmayanlar (ignoreip):** `127.0.0.0/8`, `::1`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` — LAN, docker körpüləri, router.
- **Sifarişli yoxlama (pentest):** saytdakı «IP blokları → İcazəli IP-lər» siyahısındakı ünvan da ban olunmur (`ignorecommand` → `/usr/local/lib/emsarena/allowed-ip.sh`, bazadan oxuyur, cavab 1 dəqiqə yadda qalır). Baza oxunmasa adi qayda işləyir. Ünvan siyahıya ban olunandan SONRA əlavə edilibsə, bölmə 5-dəki `fail2ban-unban` lazımdır.
- **`backend = polling`:** `jail.local`-dakı `backend = systemd` fayl oxumur, ona görə hər jail onu özü ləğv edir.
- **Fayllar:** `scripts/ops/fail2ban/` → `/etc/fail2ban/filter.d/emsarena-*.conf`, `/etc/fail2ban/jail.d/emsarena-web.local`, `/usr/local/lib/emsarena/allowed-ip.sh`, `/etc/logrotate.d/emsarena-nginx` (gündəlik, 14 nüsxə, sıxılmış, `copytruncate`), `/etc/systemd/system/fail2ban.service.d/emsarena-docker.conf` (fail2ban docker-dən sonra qalxır).
- **Qoruma:** fayllar yazılandan sonra `logrotate -d` və `fail2ban-client -t` işləyir. Biri uğursuz olsa, əvvəlki fayllar bərpa olunur, fail2ban reload olunmur və job qırmızı olur.

**Yoxlama:**

- `status` bölməsində `fail2ban jail-ləri` altında `emsarena-scan`, `emsarena-badhost` və `emsarena-flood` görünməlidir.
- `prod-audit` → §14 «Təhlükəsizlik qatları» jail-lərin və security log-un yazıldığını göstərir.

### SSH (`harden-ssh`)

Drop-in: `/etc/ssh/sshd_config.d/00-emsarena-hardening.conf`

```
PermitRootLogin no
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
PermitEmptyPasswords no
KbdInteractiveAuthentication no
PasswordAuthentication no      ← yalnız şərt ödənəndə (aşağıya bax)
```

- **Niyə `00-`:** sshd hər parametr üçün birinci oxuduğu dəyəri götürür. `sshd_config.d/*.conf` faylları əlifba sırası ilə oxunur, ona görə `50-cloud-init.conf` (`PasswordAuthentication yes`) `99-` faylını ləğv edərdi. Köhnə `99-emsarena-hardening.conf` silinir; onun parametrləri yeni faylda var.
- **`PasswordAuthentication no` nə vaxt yazılır:** yalnız ən azı bir login istifadəçisinin (uid ≥ 1000, shell-i `nologin`/`false` deyil) `~/.ssh/authorized_keys` faylında oxunan açar olduqda. Fayl icazələri də `StrictModes`-a uyğun olmalıdır: home, `.ssh` və faylın özü başqası üçün yazıla bilən olmamalıdır. `root`-un açarı sayılmır, çünki `PermitRootLogin no` ilə root SSH ilə girə bilməz. Açar tapılmasa, parol girişi açıq qalır və job xülasəsində **WARNING** çıxır.
- **Qoruma:** fayl yazılandan sonra `sshd -t` işləyir. Uğursuz olsa, əvvəlki fayl bərpa olunur, sshd reload olunmur və job qırmızı olur. Uğurlu olsa, `systemctl reload ssh` işləyir: açıq sessiyalar qırılmır. Sonra `sshd -T` ilə effektiv dəyərlər çap olunur. Başqa konfiq bu dəyərləri ləğv edibsə, WARNING çıxır.
- **ufw:** 22/tcp yalnız `10.0.0.0/8`, `172.16.0.0/12` və `192.168.0.0/16`-dan açıqdır. Ümumi `allow 22/tcp` qaydaları (v4 və v6; `22`, `ssh`, `OpenSSH`, `limit`) LAN qaydaları əlavə olunandan **sonra** silinir. 80/443 və körpü qaydalarına (9100/8953) toxunulmur. Sonda `ufw status numbered` çap olunur.

**Yoxlama:**

- `status` → `sshd effektiv parametrləri`: `passwordauthentication no`, `permitrootlogin no`, `maxauthtries 3`.
- `status` → `ufw qaydaları`: 22 üçün yalnız 3 LAN qaydası olmalıdır, `Anywhere` qaydası olmamalıdır.
- LAN-dakı kompüterdən **yeni** SSH sessiyası açın.

## 3. Açar əlavə etmək (parol girişini bağlamazdan əvvəl)

1. ESXi konsolunda (və ya LAN-dakı SSH sessiyasında) login istifadəçisi kimi:
   ```
   mkdir -p ~/.ssh && chmod 700 ~/.ssh
   echo 'ssh-ed25519 AAAA… ad@kompüter' >> ~/.ssh/authorized_keys
   chmod 600 ~/.ssh/authorized_keys
   ```
2. LAN-dakı kompüterdən açarla girişi yoxlayın: `ssh -i ~/.ssh/id_ed25519 <istifadəçi>@<server LAN IP>`.
3. `harden-ssh`-i yenidən işlədin. Bu dəfə xülasədə `→ PasswordAuthentication no` görünməlidir.

## 4. Geri qaytarma

Hamısı ESXi konsolundan (root və ya sudo ilə):

- **SSH drop-in-i ləğv et:**
  ```
  rm /etc/ssh/sshd_config.d/00-emsarena-hardening.conf
  sshd -t && systemctl reload ssh
  ```
- **22-ni yenidən hər yerdən aç:**
  ```
  ufw allow 22/tcp
  ufw status numbered
  ```
  LAN qaydalarını silmək lazım deyil; istəsəniz `ufw delete <N>` ilə silin.
- **fail2ban web jail-lərini söndür:**
  ```
  rm /etc/fail2ban/jail.d/emsarena-web.local
  fail2ban-client reload
  ```
  Filter faylları qala bilər. Jail söndürüləndə fail2ban `DOCKER-USER`-dəki öz zəncirini və banları özü silir.
- **logrotate:** `rm /etc/logrotate.d/emsarena-nginx`

## 5. Səhvən ban olunan istifadəçi (unban)

Tələbələrin çoxu mobil operatorun CGNAT IP-sini paylaşır, yəni bir IP arxasında çox adam ola bilər. Biri kəşfiyyat yollarına sorğu göndərsə, həmin IP-dəki hamı 24 saatlıq bloklana bilər. Saytın açılmadığını deyən istifadəçi olarsa:

1. İstifadəçidən IP-ni öyrənin (məsələn, «what is my ip»).
2. `🛠 Prod host maintenance` → action = `fail2ban-unban`, ip = `<IP>`, confirm = `UNBAN`.
3. Xülasədə «əvvəl» hissəsi həmin IP-ni ban edən jail-ləri, «sonra» hissəsi isə boş nəticəni göstərməlidir.

Konsoldan: `fail2ban-client unban <IP>`.

Qeyd: tətbiqin öz qoruması (`apps/monitoring/shield`) ayrıca qatdır. Bu unban onu sıfırlamır.

## 6. Məhdudiyyətlər

- Router paketləri SNAT ilə ötürürsə (hairpin NAT), nginx bütün xarici sorğuları router-in LAN IP-si kimi görür. O IP `ignoreip`-dədir, ona görə heç kim ban olunmaz. Yoxlamaq üçün `prod-audit` §9-dakı nginx log-da xarici IP-lərin göründüyünə baxın.
- `prod-audit` runner istifadəçisi ilə işləyir (sudo yoxdur). fail2ban ban sayları və `sshd -T` orada görünməyə bilər; bu halda konfiq fayllarından oxunur. Tam görünüş üçün `prod-host-maint → status` işlədin.
