"""A production media update must verify every file before replacing the current set."""

import hashlib
import io
import json
import shutil
import tarfile
from pathlib import Path

import pytest

from scripts.deploy import install_faq_stock as installer
from scripts.deploy.install_faq_stock import unpack, valid


def entry(data):
    return {"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def archive(path, items):
    with tarfile.open(path, "w") as out:
        for name, data in items:
            member = tarfile.TarInfo(name)
            member.size = len(data)
            out.addfile(member, io.BytesIO(data))


@pytest.mark.parametrize(
    "items",
    [
        [("lesson.mp4", b"xxxx")],
        [("../lesson.mp4", b"demo")],
        [("lesson.mp4", b"demo"), ("lesson.mp4", b"demo")],
        [],
    ],
)
def test_invalid_stock_rejected(tmp_path, items):
    stage = tmp_path / "staging"
    stage.mkdir()
    path = tmp_path / "demo.tar"
    archive(path, items)
    with pytest.raises(ValueError):
        unpack(path, stage, {"lesson.mp4": entry(b"demo")})
    assert not (tmp_path / "lesson.mp4").exists()


def test_exact_media_contents_and_permissions(tmp_path):
    payload = b"demo"
    stage = tmp_path / "staging"
    stage.mkdir()
    path = tmp_path / "demo.tar"
    archive(path, [("lesson.mp4", payload)])
    unpack(path, stage, {"lesson.mp4": entry(payload)})
    assert valid(stage / "lesson.mp4", entry(payload))
    assert (stage / "lesson.mp4").stat().st_mode & 0o222 == 0
    alias = stage / "other.mp4"
    alias.symlink_to(stage / "lesson.mp4")
    assert not valid(alias, entry(payload))


def test_supplement_preserves_base_and_installs_only_verified_new_set(tmp_path, monkeypatch):
    base = tmp_path / "apps/accounts/guide_media"
    base.mkdir(parents=True)
    base_video = base / "original.mp4"
    base_video.write_bytes(b"base")
    inode = base_video.stat().st_ino
    manifest = tmp_path / "inventory.json"
    extra = {"asset_id": 12, "encrypted": {"size": 50}, "files": {"lesson.vtt": entry(b"demo")}}
    manifest.write_text(json.dumps({"asset_id": 11, "files": {"original.mp4": entry(b"base")}, "supplements": [extra]}))
    monkeypatch.setattr(installer, "MANIFEST", manifest)
    monkeypatch.setenv("FAQ_STOCK_EXTRA_URLS", '{"12":"supplement-only"}')
    calls = []

    def fetch(package, work, stage, fallback):
        calls.append((package["asset_id"], fallback))
        parcel = Path(work) / "parcel.tar"
        archive(parcel, [("lesson.vtt", b"fail" if len(calls) == 1 else b"demo")])
        unpack(parcel, stage, package["files"])

    monkeypatch.setattr(installer, "fetch_package", fetch)
    with pytest.raises(ValueError, match="digest"):
        installer.install(tmp_path)
    assert not (base / "lesson.vtt").exists()
    assert base_video.read_bytes() == b"base"
    installer.install(tmp_path)
    installer.install(tmp_path)
    assert calls == [(12, "supplement-only"), (12, "supplement-only")]
    assert base_video.stat().st_ino == inode
    assert (base / "lesson.vtt").read_bytes() == b"demo"


def replacement_stock(tmp_path, monkeypatch, old_recording=b"old"):
    recordings = {
        11: [("tour.mp4", old_recording), ("tour.vtt", b"caption")],
        12: [("tour.mp4", b"new")],
    }
    parcels = {}
    for asset_id, files in recordings.items():
        parcel = tmp_path / f"{asset_id}.tar"
        archive(parcel, files)
        parcels[asset_id] = parcel
    manifest = tmp_path / "stock.json"
    manifest.write_text(
        json.dumps(
            {
                "asset_id": 11,
                "encrypted": entry(parcels[11].read_bytes()),
                "files": {"tour.vtt": entry(b"caption")},
                "superseded_files": {"tour.mp4": entry(b"old")},
                "supplements": [
                    {"asset_id": 12, "encrypted": entry(parcels[12].read_bytes()), "files": {"tour.mp4": entry(b"new")}}
                ],
            }
        )
    )
    calls = []

    def download(repo, asset_id, fallback):
        calls.append(asset_id)
        return parcels[asset_id].open("rb")

    def decrypt(args, **kwargs):
        shutil.copyfile(args[-1], args[args.index("--output") + 1])

    monkeypatch.setattr(installer, "MANIFEST", manifest)
    monkeypatch.setattr(installer, "signed_download", download)
    monkeypatch.setattr(installer.subprocess, "run", decrypt)
    monkeypatch.setenv("FAQ_STOCK_KEY", "local_test")
    monkeypatch.setenv("GITHUB_REPOSITORY", "test/example")
    return tmp_path / "apps/accounts/guide_media", calls


@pytest.mark.parametrize(
    "existing, downloads",
    [
        ({}, [11, 12]),
        ({"tour.mp4": b"old", "tour.vtt": b"caption"}, [12]),
        ({"tour.mp4": b"new"}, [11]),
    ],
)
def test_replacement_downloads_only_required_bundles(tmp_path, monkeypatch, existing, downloads):
    target, calls = replacement_stock(tmp_path, monkeypatch)
    target.mkdir(parents=True)
    for name, content in existing.items():
        (target / name).write_bytes(content)
    installer.install(tmp_path)
    installer.install(tmp_path)
    assert calls == downloads
    assert {path.name for path in target.iterdir()} == {"tour.mp4", "tour.vtt", ".gitkeep"}
    assert (target / "tour.mp4").read_bytes() == b"new"
    assert (target / "tour.vtt").read_bytes() == b"caption"


@pytest.mark.parametrize("corrupt", [b"bad", b"longer"])
def test_invalid_historical_member_preserves_installed_movie(tmp_path, monkeypatch, corrupt):
    target, calls = replacement_stock(tmp_path, monkeypatch, old_recording=corrupt)
    target.mkdir(parents=True)
    movie = target / "tour.mp4"
    movie.write_bytes(b"new")
    inode = movie.stat().st_ino
    with pytest.raises(ValueError, match="digest|Unexpected item"):
        installer.install(tmp_path)
    assert calls == [11]
    assert movie.stat().st_ino == inode
    assert movie.read_bytes() == b"new"
    assert not (target / "tour.vtt").exists()


def test_historical_entry_requires_one_later_owner():
    current = {"tour.mp4": entry(b"new")}
    owner = {"files": current}
    retired = {"files": {}, "superseded_files": {"tour.mp4": entry(b"old")}}
    for invalid in (
        [retired],
        [owner, retired],
        [retired, owner, owner],
        [{"files": current, "superseded_files": current}],
    ):
        with pytest.raises(ValueError, match="inventory"):
            installer.inventory(invalid)
