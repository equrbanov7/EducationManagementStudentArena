"""Qərar dialoqlarının mətnləri. ``comment``: ``""`` — sahə yoxdur, ``optional`` / ``required``; ``field`` — sorğudakı ad."""

from __future__ import annotations

from dataclasses import dataclass

from django.utils.translation import pgettext

from ..constants import MIN_REASON_LENGTH


@dataclass(frozen=True)
class Dialog:
    key: str
    title: str
    submit: str
    done: str
    text: str = ""
    tone: str = "primary"
    comment: str = "optional"
    field: str = "comment"
    person: bool = False
    first: bool = False
    min_length: int = MIN_REASON_LENGTH

    @property
    def id(self) -> str:
        return f"esdDialog-{self.key}"


def catalog() -> dict[str, Dialog]:
    decided = pgettext("esd.ui", "Qərarınız yazıldı.")
    saved = pgettext("esd.ui", "Dəyişiklik yadda saxlanıldı.")
    rows = (
        Dialog(
            "approve",
            pgettext("esd.ui", "Sənədi razılaşdırırsınız?"),
            pgettext("esd.ui", "Razılaşdır"),
            decided,
            tone="success",
        ),
        Dialog(
            "acknowledge",
            pgettext("esd.ui", "Sənədlə tanış oldunuz?"),
            pgettext("esd.ui", "Tanış oldum"),
            decided,
        ),
        Dialog(
            "execute",
            pgettext("esd.ui", "Tapşırıq icra olundu?"),
            pgettext("esd.ui", "İcra olundu"),
            decided,
            pgettext("esd.ui", "Nə edildiyini qısa yaza bilərsiniz."),
        ),
        Dialog(
            "register",
            pgettext("esd.ui", "Sənəd qeydiyyata alınsın?"),
            pgettext("esd.ui", "Qeydiyyata al"),
            decided,
            pgettext("esd.ui", "Reyestr nömrəsi avtomatik verilir və sonra dəyişmir."),
        ),
        Dialog(
            "return",
            pgettext("esd.ui", "Sənəd düzəlişə qaytarılsın?"),
            pgettext("esd.ui", "Qaytar"),
            decided,
            pgettext("esd.ui", "Müəllif düzəliş edib yenidən göndərəcək, razılaşdırma əvvəldən başlayacaq."),
            tone="warning",
            comment="required",
        ),
        Dialog(
            "reject",
            pgettext("esd.ui", "Sənəd rədd edilsin?"),
            pgettext("esd.ui", "Rədd et"),
            decided,
            pgettext("esd.ui", "Rədd edilmiş sənəd bağlanır və yenidən göndərilmir."),
            tone="danger",
            comment="required",
        ),
        Dialog(
            "reassign",
            pgettext("esd.ui", "Addım başqasına keçirilsin?"),
            pgettext("esd.ui", "Keçir"),
            saved,
            pgettext(
                "esd.ui", "Addım hazırkı şəxsdən götürülür; marşrutda başqa addımı yoxdursa, sənədi daha görməyəcək."
            ),
            comment="required",
            field="reason",
            person=True,
        ),
        Dialog(
            "submit",
            pgettext("esd.ui", "Sənəd göndərilsin?"),
            pgettext("esd.ui", "Göndər"),
            pgettext("esd.ui", "Sənəd göndərildi."),
            pgettext(
                "esd.ui",
                "Göndərəndən sonra məzmun və fayllar dəyişmir. Düzəliş yalnız sənəd sizə qaytarılanda mümkündür.",
            ),
            comment="",
            first=True,
        ),
        Dialog(
            "document-register",
            pgettext("esd.ui", "Sənəd qeydiyyata alınsın?"),
            pgettext("esd.ui", "Qeydiyyata al"),
            saved,
            pgettext("esd.ui", "Reyestr nömrəsi avtomatik verilir və sonra dəyişmir."),
            comment="",
        ),
        Dialog(
            "document-seal",
            pgettext("esd.ui", "Sənədə universitetin möhürü vurulsun?"),
            pgettext("esd.ui", "Möhürü vur"),
            pgettext("esd.ui", "Möhür vuruldu."),
            pgettext("esd.ui", "Möhür son imzalanmış nüsxəyə vurulur, reyestr nömrəsi dəyişmir."),
            comment="",
        ),
        Dialog(
            "close",
            pgettext("esd.ui", "Sənəd bağlansın?"),
            pgettext("esd.ui", "Sənədi bağla"),
            saved,
            pgettext("esd.ui", "Bağlanmış sənəddə daha heç bir əməl olmur."),
            comment="",
        ),
        Dialog(
            "cancel",
            pgettext("esd.ui", "Sənəd ləğv edilsin?"),
            pgettext("esd.ui", "Sənədi ləğv et"),
            saved,
            pgettext("esd.ui", "Ləğv edilmiş sənədi bərpa etmək olmur. Tarixçəsi qalır."),
            tone="danger",
            comment="required",
            field="reason",
        ),
    )
    return {row.key: row for row in rows}


__all__ = ["Dialog", "catalog"]
