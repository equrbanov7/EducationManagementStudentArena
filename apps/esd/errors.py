"""ESD domen xətası. ``code`` maşın üçündür (HTTP statusunu view qatı ondan seçir), mətn istifadəçi üçündür."""

from __future__ import annotations


class EsdError(Exception):
    """``permission.*`` → 403, ``conflict.*`` → 409, qalanı → 400."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


__all__ = ["EsdError"]
