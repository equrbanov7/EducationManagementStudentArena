"""``media/esd/`` ümumi media ünvanından heç kimə, superadminə də verilmir."""

import tempfile
from pathlib import Path
from types import SimpleNamespace

from django.http import Http404
from django.test import RequestFactory, override_settings

import pytest

from core.media_views import protected_media


@pytest.mark.parametrize(
    "path", ["esd/a/file.bin", "bank_media/../esd/a/file.bin", "esd//a/file.bin", "./esd/a/file.bin"]
)
def test_vault_files_are_never_served(path):
    with tempfile.TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
        target = Path(root, "esd", "a", "file.bin")
        target.parent.mkdir(parents=True)
        target.write_bytes(b"cipher")
        request = RequestFactory().get("/media/x")
        request.user = SimpleNamespace(is_authenticated=True, is_superuser=True, is_active=True, pk=1)
        with pytest.raises(Http404):
            protected_media(request, path)
