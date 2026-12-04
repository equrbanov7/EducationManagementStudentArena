"""Yalnız ``accounts:science_room_page`` adını (LOBBY agentinin standalone səhifəsi) təqlid edən test urlconf-u."""

from django.http import HttpResponse
from django.urls import include, path

lab_patterns = [path("profile/lab/", lambda request: HttpResponse("lab"), name="science_room_page")]

urlpatterns = [path("accounts/", include((lab_patterns, "accounts"), namespace="accounts"))]
