"""«Risk altında olan tələbə» xəbərdarlıqlarının göndərilmə jurnalı (sahib 2026-12-08).

Bildirişin ÖZÜ ``notifications.InAppNotification``-dır; bu cədvəl yalnız «bu xəbər artıq göndərilib» faktını saxlayır
ki, tələbə eyni fənn + eyni səviyyə üçün ikinci dəfə bildiriş almasın və tyutor / dekanlıq həftəlik siyahını həftədə
bir dəfədən çox almasın. Bildirişin metadata-sına söykənmək olmazdı: istifadəçinin sildiyi bildiriş 30 gündən sonra
təmizlənir (``notifications.retention``) və xəbər təkrar gedərdi.

Açar (``key``) formaları — :mod:`apps.registrar.at_risk_notify`:

* ``qb:near:<enrollment_id>`` / ``qb:over:<enrollment_id>`` / ``midterm:<enrollment_id>`` — tələbəyə;
* ``digest:<il>-W<həftə>`` — tyutor / dekanlıq əməkdaşına həftəlik siyahı.

``(organization, recipient, key)`` unikaldır: eyni işin iki dəfə (və ya paralel) işləməsi ikinci yazını DB-də
dayandırır, bildiriş də eyni tranzaksiyada olduğu üçün təkrar getmir.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils.translation import pgettext_lazy

AT_RISK_KEY_MAX_LENGTH = 80


class AtRiskNotice(models.Model):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="at_risk_notices", db_index=False
    )
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    key = models.CharField(max_length=AT_RISK_KEY_MAX_LENGTH)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = pgettext_lazy("registrar.model.at_risk.meta", "risk xəbərdarlığı")
        verbose_name_plural = pgettext_lazy("registrar.model.at_risk.meta", "risk xəbərdarlıqları")
        constraints = [
            models.UniqueConstraint(fields=["organization", "recipient", "key"], name="uniq_at_risk_notice"),
        ]

    def __str__(self):
        return f"at-risk<{self.recipient_id}> {self.key}"
