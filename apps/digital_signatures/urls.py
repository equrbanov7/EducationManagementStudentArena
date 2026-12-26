"""``/elektron-imza/…`` — açıq (sirr olmayan) sertifikat faylları (girişsiz) və ``kabinet/`` altında kabinet ucları.

Ünvandakı təşkilat UUID-si dəyişmir (slug dəyişə bilər) — ləğv siyahısının ünvanı sertifikatın içinə yazılır.
"""

from django.urls import path, register_converter

from . import views, views_cabinet


class SerialConverter:
    """X.509 seriya nömrəsi — kiçik hərfli onaltılıq, ən çox 20 bayt."""

    regex = "[0-9a-f]{1,40}"

    def to_python(self, value):
        return value

    def to_url(self, value):
        return str(value)


register_converter(SerialConverter, "x509serial")

app_name = "digital_signatures"

urlpatterns = [
    path("<uuid:organization_id>/zencir.pem", views.chain, name="chain"),
    path("<uuid:organization_id>/<x509serial:serial>.cer", views.authority_certificate, name="certificate"),
    path("<uuid:organization_id>/<x509serial:serial>.crl", views.revocation_list, name="crl"),
    path("kabinet/muraciet/basla/", views_cabinet.enrol_start, name="enrol_start"),
    path("kabinet/muraciet/gonder/", views_cabinet.enrol_finish, name="enrol_finish"),
    path("kabinet/muraciet/geri-gotur/", views_cabinet.enrol_withdraw, name="enrol_withdraw"),
    path("kabinet/parol/basla/", views_cabinet.password_start, name="password_start"),
    path("kabinet/parol/deyis/", views_cabinet.password_finish, name="password_finish"),
    path("kabinet/dayandir/", views_cabinet.suspend, name="suspend"),
    path("kabinet/numune/basla/", views_cabinet.sample_start, name="sample_start"),
    path("kabinet/numune/tamamla/", views_cabinet.sample_finish, name="sample_finish"),
    path("kabinet/merkez/muraciet/<uuid:request_id>/yoxla/", views_cabinet.request_check, name="request_check"),
    path("kabinet/merkez/muraciet/<uuid:request_id>/tesdiq/", views_cabinet.request_approve, name="request_approve"),
    path("kabinet/merkez/muraciet/<uuid:request_id>/imtina/", views_cabinet.request_refuse, name="request_refuse"),
    path(
        "kabinet/merkez/sertifikat/<uuid:certificate_id>/legv/",
        views_cabinet.certificate_revoke,
        name="certificate_revoke",
    ),
]
