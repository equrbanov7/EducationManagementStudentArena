"""Yeni FAQ videolarını şifrəli əlavə paket kimi dərc edir (`faq_stock.json` → `supplements`).

    FAQ_STOCK_KEY="$(security find-generic-password -s EMSArena.FAQ.stock.20261128 -w)" \
        python3 -m tools.tutorials.films.pack_stock tour-muellim tour-telebe ...

Addımlar (diskə açıq tar yazılmır, açar heç yerdə çap olunmur):
1. `apps/accounts/guide_media/<ad>.mp4|vtt` axınla tar → `gpg --symmetric` (AES256).
2. Şifrəli fayl yenidən açılır və hər üzvün SHA-256-sı yoxlanılır (quraşdırıcının qaydası ilə).
3. `gh release upload` ilə qaralama `faq-stock-20261128` buraxılışına yüklənir.
4. Manifestə yeni paket əlavə olunur; əvvəlki paketlərdə həmin adlar `superseded_files`-a keçir.
Sonra: `python3 -m scripts.deploy.refresh_faq_stock_urls` (production ehtiyat keçidləri).
"""

import hashlib
import json
import os
import secrets
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
MEDIA = ROOT / "apps/accounts/guide_media"
MANIFEST = ROOT / "apps/accounts/views/profile/faq_stock.json"
RELEASE = "faq-stock-20261128"
OUT = Path(os.environ.get("FAQ_PACK_DIR", tempfile.gettempdir()))
KEY = os.environ.pop("FAQ_STOCK_KEY", "")  # alt proseslərə (gh, tar) keçməsin


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def gpg(home, *args, **kw):
    read, write = os.pipe()
    os.write(write, KEY.encode())
    os.close(write)
    cmd = ["gpg", "--homedir", home, "--no-options", "--batch", "--pinentry-mode", "loopback"]
    proc = subprocess.Popen([*cmd, "--passphrase-fd", str(read), *args], pass_fds=(read,), **kw)
    os.close(read)
    return proc


def build(files, target, home):
    proc = gpg(
        home, "--symmetric", "--cipher-algo", "AES256", "--compress-algo", "none", "--output", str(target),
        stdin=subprocess.PIPE,
    )  # fmt: skip
    with tarfile.open(fileobj=proc.stdin, mode="w|", format=tarfile.USTAR_FORMAT) as tar:
        for name in files:
            tar.add(MEDIA / name, arcname=name, recursive=False)
    proc.stdin.close()
    if proc.wait():
        raise SystemExit("gpg şifrələmə alınmadı")


def verify(files, target, home):
    """Paketi açıb hər üzvü say və hash ilə müqayisə edir (quraşdırıcının qaydası)."""
    proc = gpg(home, "--decrypt", str(target), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    seen = set()
    with tarfile.open(fileobj=proc.stdout, mode="r|") as tar:
        for item in tar:
            digest = hashlib.file_digest(tar.extractfile(item), "sha256").hexdigest()
            if item.name not in files or item.name in seen or digest != files[item.name]["sha256"]:
                raise SystemExit(f"yoxlama alınmadı: {item.name}")
            seen.add(item.name)
    proc.stdout.read()
    if proc.wait() or seen != set(files):
        raise SystemExit("paket natamamdır")


def main(stems):
    if not KEY or not stems:
        raise SystemExit(__doc__)
    files = {}
    for stem in stems:
        for ext in ("mp4", "vtt"):
            path = MEDIA / f"{stem}.{ext}"
            files[path.name] = {"sha256": sha(path), "size": path.stat().st_size}
    target = OUT / f"cabinet-films-{secrets.token_hex(8)}.gpg"
    # gpg-agent soketi üçün yol qısa olmalıdır (macOS: 104 bayt).
    with tempfile.TemporaryDirectory(prefix="faqgpg-", dir="/tmp") as home:
        build(files, target, home)
        verify(files, target, home)
    encrypted = {"sha256": sha(target), "size": target.stat().st_size}
    print(f"paket hazırdır: {len(files)} fayl, {encrypted['size'] / 1e6:.0f} MB, yoxlandı")
    subprocess.run(["gh", "release", "upload", RELEASE, str(target)], check=True)
    repo = subprocess.check_output(
        ["gh", "repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"], text=True
    ).strip()
    lines = subprocess.check_output(
        ["gh", "api", "--paginate", f"repos/{repo}/releases",
         "--jq", f'.[] | select(.tag_name=="{RELEASE}") | .assets[] | "\\(.id) \\(.name)"'], text=True,
    ).split("\n")  # fmt: skip
    asset_id = next(int(line.split()[0]) for line in lines if line.endswith(" " + target.name))
    manifest = json.loads(MANIFEST.read_text())
    for package in [manifest, *manifest.get("supplements", [])]:
        for name in files:
            if name in package["files"]:
                package.setdefault("superseded_files", {})[name] = package["files"].pop(name)
    manifest.setdefault("supplements", []).append({"asset_id": asset_id, "encrypted": encrypted, "files": files})
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    target.unlink()
    print(f"manifest yeniləndi: asset {asset_id}")


if __name__ == "__main__":
    main(sys.argv[1:])
