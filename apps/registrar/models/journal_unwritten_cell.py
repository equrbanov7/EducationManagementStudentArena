"""«Yazılmamış qeydlər» — müəllimin göndərdiyi, amma jurnala YAZILMAYAN xanaların server nüsxəsi (sahib 2026-12-23).

Sahib: «jurnal çox həssasdır, müəllimlərin yazdığı heç nə itməməlidir, heç vaxt.» 236 K «Fizika»da müəllimin
davamiyyəti yalnız auditoriya kompüterinin brauzerində qalmışdı və RİM onu bərpa edə bilmirdi.

Hər göndərişdən SONRA (``journal_unwritten.watch``) bazaya baxılır: göndərilən dəyər orada deyilsə (kilid, toqquşma,
səbəb tələbi, bağlı jurnal, server xətası — səbəb fərq etmir) sətir burada qalır. Bir müəllimin bir xanası üçün yalnız
SON yazılan dəyər açıqdır (``dedupe``), əvvəlki fərqli dəyər «replaced» kimi bağlanır — təkrar cəhdlər siyahını doldurmur. Xana sonradan yazılanda sətir özü bağlanır.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils.translation import pgettext_lazy

_CTX = "registrar.model.journal_unwritten"


class UnwrittenKind(models.TextChoices):
    MARK = "mark", pgettext_lazy(_CTX, "Davamiyyət / bal")
    MIDTERM = "midterm", pgettext_lazy(_CTX, "Midterm balı")


class UnwrittenResolution(models.TextChoices):
    WRITTEN = "written", pgettext_lazy(_CTX, "Sonradan yazılıb")
    RESTORED = "restored", pgettext_lazy(_CTX, "RİM bərpa edib")
    REPLACED = "replaced", pgettext_lazy(_CTX, "Müəllim sonra başqa qeyd yazıb")
    WITHDRAWN = "withdrawn", pgettext_lazy(_CTX, "Müəllim özü imtina edib")
    DISMISSED = "dismissed", pgettext_lazy(_CTX, "Lazım deyil")


class JournalUnwrittenCell(models.Model):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    offering = models.ForeignKey(
        "registrar.CourseOffering", on_delete=models.CASCADE, related_name="unwritten_cells", db_index=False
    )
    enrollment = models.ForeignKey("registrar.Enrollment", on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=8, choices=UnwrittenKind.choices)
    #: Dərs (``mark``) və ya qiymətləndirmə komponenti (``midterm``) — FK deyil: dərs silinsə də qeyd qalır.
    target_id = models.UUIDField()
    target_label = models.CharField(max_length=120, blank=True)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    #: ``status|bal`` (``journal_mark_version`` forması) və ya Midterm balı.
    value = models.CharField(max_length=40)
    seen_value = models.CharField(max_length=40, blank=True)
    reason = models.CharField(max_length=32)
    reason_text = models.CharField(max_length=300, blank=True)
    first_at = models.DateTimeField()
    last_at = models.DateTimeField()
    #: Açıq sətrin açarı (xana + müəllim); bağlananda ``NULL`` olur ki, sonrakı hadisə yeni sətir açsın.
    dedupe = models.CharField(max_length=32, null=True, unique=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    resolution = models.CharField(max_length=10, choices=UnwrittenResolution.choices, blank=True)

    class Meta:
        verbose_name = pgettext_lazy(_CTX, "yazılmamış jurnal qeydi")
        verbose_name_plural = pgettext_lazy(_CTX, "yazılmamış jurnal qeydləri")
        indexes = [
            models.Index(
                fields=["organization", "-last_at"],
                condition=models.Q(resolved_at__isnull=True),
                name="reg_unwritten_open_idx",
            ),
            models.Index(fields=["offering", "target_id", "enrollment"], name="reg_unwritten_cell_idx"),
        ]

    def __str__(self):
        return f"unwritten<{self.kind}:{self.target_id}:{self.enrollment_id}> {self.value}"


__all__ = ["JournalUnwrittenCell", "UnwrittenKind", "UnwrittenResolution"]
