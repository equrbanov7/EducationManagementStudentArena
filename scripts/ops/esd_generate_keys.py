#!/usr/bin/env python3
"""ESD-nin iki əsas (master) açar dəstini yaradan / dəyişdirən / yoxlayan köməkçi — administrator SERVERDƏ işlədir.

    python3 scripts/ops/esd_generate_keys.py --out /root/esd-keys.env                    # ilk dəfə
    python3 scripts/ops/esd_generate_keys.py --out /root/esd-keys-2.env --rotate-from .env --only ca
    python3 scripts/ops/esd_generate_keys.py --check /root/esd-keys.env                  # nüsxəni yoxla

* Açarın özü HEÇ VAXT ekrana çıxmır: yalnız açar id-si və qısa iz (SHA-256-nın əvvəli) yazılır. İki nüsxənin
  izləri eynidirsə, nüsxələr eynidir.
* ``--out`` YENİ fayl olmalıdır (mövcud faylın üstünə yazılmır), rejimi 600-dür. ``.env``-ə bu skript toxunmur.
* Rotasiya: yeni açar ƏLAVƏ olunur, köhnə siyahıda QALIR. ESD_FILE köhnə açarı heç vaxt silinmir (köhnə fayllar
  onunla açılır); ESD_CA köhnə açarı yalnız `esd_ca_rewrap_keys` bütün təşkilatlar üçün bitəndən sonra silinir.
* İtki: ESD_FILE açarı itsə, onunla şifrlənmiş fayllar HƏMİŞƏLİK açılmır. ESD_CA açarı itsə, buraxan mərkəz oflayn
  kök açarla yenidən qurulur (`esd_ca_reissue_issuing`).

Yalnız standart kitabxana — server hostunda venv / konteyner tələb olunmur. Tam təlimat:
docs/operations/ESD_IMZA_MERKEZI.md
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import os
import re
import sys
from pathlib import Path

KEY_BYTES = 32
KEY_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,31}")
SETS = {"file": ("ESD_FILE_KEYS", "ESD_FILE_ACTIVE_KEY_ID"), "ca": ("ESD_CA_KEYS", "ESD_CA_ACTIVE_KEY_ID")}


class KeyFileError(Exception):
    """Mətnə açar dəyəri düşmür."""


def read_env(path: Path) -> dict[str, str]:
    """Yalnız ESD açar sətirləri; compose kimi — təkrarlanan addan SONUNCUSU keçərlidir."""
    names = {name for pair in SETS.values() for name in pair}
    values: dict[str, str] = {}
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError as exc:
        raise KeyFileError(f"{path} oxunmadı: {exc.strerror}") from None
    for line in lines:
        name, separator, value = line.strip().partition("=")
        if separator and name.strip() in names:
            values[name.strip()] = value.strip().strip("\"'")
    return values


def parse_keys(raw: str, variable: str) -> dict[str, bytes]:
    keys: dict[str, bytes] = {}
    for position, chunk in enumerate((part.strip() for part in raw.split(",") if part.strip()), start=1):
        key_id, _, encoded = chunk.partition(":")
        if not KEY_ID.fullmatch(key_id):
            raise KeyFileError(f"{variable}: {position}-ci yazıda açar id-si düzgün deyil")
        try:
            key = base64.b64decode(encoded, validate=True)
        except ValueError:
            raise KeyFileError(f"{variable}: «{key_id}» düzgün base64 deyil") from None
        if len(key) != KEY_BYTES:
            raise KeyFileError(f"{variable}: «{key_id}» {KEY_BYTES} bayt deyil")
        if key_id in keys:
            raise KeyFileError(f"{variable}: «{key_id}» iki dəfə verilib")
        keys[key_id] = key
    return keys


def fingerprint(key: bytes) -> str:
    return hashlib.sha256(b"esd-master-key:" + key).hexdigest()[:12]


def describe(values: dict[str, str], sets) -> list[str]:
    """Hər dəsti yoxlayır və sirsiz təsvirini qaytarır."""
    lines, seen = [], {}
    for name in sets:
        variable, active_variable = SETS[name]
        keys = parse_keys(values.get(variable, ""), variable)
        if not keys:
            raise KeyFileError(f"{variable} boşdur")
        active = values.get(active_variable, "")
        if active not in keys:
            raise KeyFileError(f"{active_variable} siyahıdakı açarlardan birinin id-si olmalıdır")
        for key_id, key in keys.items():
            if seen.setdefault(key, variable) != variable:
                raise KeyFileError("ESD_FILE_KEYS və ESD_CA_KEYS eyni açarı işlədir — ayrı olmalıdır")
            mark = "aktiv" if key_id == active else "köhnə (yalnız oxumaq üçün)"
            lines.append(f"  {variable}: id={key_id}  iz={fingerprint(key)}  {mark}")
    return lines


def write_new_file(path: Path, text: str) -> None:
    """600 rejimli YENİ fayl; yarımçıq qalarsa silinir."""
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0)
    try:
        descriptor = os.open(path, flags, 0o600)
    except FileExistsError:
        raise KeyFileError(f"{path} artıq mövcuddur — üstünə yazılmır, başqa ad verin") from None
    except OSError as exc:
        raise KeyFileError(f"{path} yaradılmadı: {exc.strerror}") from None
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            os.fchmod(handle.fileno(), 0o600)
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def generate(options) -> list[str]:
    key_id = options.key_id or f"k{dt.date.today():%Y%m%d}"
    if not KEY_ID.fullmatch(key_id):
        raise KeyFileError("--key-id: 1-32 latın hərfi, rəqəm, «-» və ya «_»")
    sets = [options.only] if options.only else list(SETS)
    existing = read_env(options.rotate_from) if options.rotate_from else {}
    values: dict[str, str] = {}
    for name in sets:
        variable, active_variable = SETS[name]
        old = existing.get(variable, "")
        old_keys = parse_keys(old, variable)
        if options.rotate_from and not old_keys:
            raise KeyFileError(f"{options.rotate_from} faylında {variable} yoxdur — dəyişdiriləcək açar tapılmadı")
        if key_id in old_keys:
            raise KeyFileError(f"{variable}: «{key_id}» artıq var — --key-id ilə başqa id verin")
        fresh = base64.b64encode(os.urandom(KEY_BYTES)).decode()
        values[variable] = ",".join(filter(None, [f"{key_id}:{fresh}", old]))
        values[active_variable] = key_id
    lines = describe(values, sets)
    write_new_file(options.out, "".join(f"{name}={value}\n" for name, value in values.items()))
    return [f"Yazıldı (rejim 600): {options.out}", *lines]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="ESD əsas açarlarını yaradır / yoxlayır (açarı ekrana çıxarmır).")
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--out", type=Path, help="Açarların yazılacağı YENİ fayl")
    action.add_argument("--check", type=Path, help="Mövcud faylı (.env və ya ehtiyat nüsxə) yoxla, heç nə yazma")
    parser.add_argument("--key-id", help="Açarın id-si (defolt: k + bugünkü tarix)")
    parser.add_argument("--only", choices=sorted(SETS), help="Yalnız bir dəst: file və ya ca")
    parser.add_argument("--rotate-from", type=Path, help="Mövcud .env: köhnə açarlar yeni siyahıda saxlanılır")
    options = parser.parse_args(argv)
    if options.check and (options.key_id or options.rotate_from):
        parser.error("--check ilə --key-id / --rotate-from işlənmir")
    try:
        if options.check:
            sets = [options.only] if options.only else list(SETS)
            lines = [f"Qaydasındadır: {options.check}", *describe(read_env(options.check), sets)]
        else:
            lines = generate(options)
    except KeyFileError as exc:
        print(f"XƏTA: {exc}", file=sys.stderr)
        return 1
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
