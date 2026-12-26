"""Bölmənin ünvanları — kabinet daxilində (``?section=esd-documents&esd_…``) və bildirişlərdə eyni."""

from __future__ import annotations

from urllib.parse import urlencode

from django.urls import reverse

SECTION = "esd-documents"


def query(**params) -> str:
    """``section=…&esd_tab=…`` — boş dəyərlər düşür, açarlar ``esd_`` prefiksi alır."""
    pairs = [("section", SECTION), *((f"esd_{name}", value) for name, value in params.items() if value)]
    return urlencode(pairs)


def cabinet_url(**params) -> str:
    return f"{reverse('accounts:profile')}?{query(**params)}"


def document_url(document_id) -> str:
    return cabinet_url(doc=str(document_id))


__all__ = ["SECTION", "cabinet_url", "document_url", "query"]
