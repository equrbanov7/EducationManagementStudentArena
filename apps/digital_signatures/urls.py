"""``/elektron-imza/…`` — yalnız açıq (sirr olmayan) sertifikat faylları; girişsiz.

Ünvandakı təşkilat UUID-si dəyişmir (slug dəyişə bilər) — ləğv siyahısının ünvanı sertifikatın içinə yazılır.
"""

from django.urls import path, register_converter

from . import views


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
]
