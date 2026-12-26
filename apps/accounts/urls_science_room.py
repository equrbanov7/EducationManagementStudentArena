"""Laboratoriya otağının marşrutları — ``apps/accounts/urls.py``-ə daxil edilir (ad məkanı: ``accounts``)."""

from django.urls import path

from .views import science_room_code as science_code_views
from .views import science_room_ctf as science_ctf_views
from .views import science_room_exhibition as exhibition_views
from .views import science_room_materials as material_views
from .views import science_room_page as science_room_page_views
from .views import science_room_race as race_views
from .views import science_room_saves as science_room_views
from .views import science_room_yolka as yolka_views

science_room_urlpatterns = [
    # Laboratoriya otağı — tam pəncərəli səhifə (2026-12-04; dərin keçid: ?room=<fənn>&open=<təcrübə>).
    path("profile/lab/", science_room_page_views.science_room_page, name="science_room_page"),
    # Laboratoriya otağı (2026-11-29) — istifadəçinin saxladığı təcrübələr (model: apps.labs).
    path("profile/api/science-room/saves/", science_room_views.science_saves, name="science_saves"),
    path(
        "profile/api/science-room/saves/<int:pk>/",
        science_room_views.science_save_detail,
        name="science_save_detail",
    ),
    path(
        "profile/api/science-room/saves/<int:pk>/delete/",
        science_room_views.science_save_delete,
        name="science_save_delete",
    ),
    # Kod otağı və CTF otağı (2026-12-25) — icra / cavab yoxlaması yalnız serverdə.
    path("profile/api/science-room/code/", science_code_views.code_state, name="science_code"),
    path("profile/api/science-room/code/run/", science_code_views.code_run, name="science_code_run"),
    path("profile/api/science-room/code/check/", science_code_views.code_check, name="science_code_check"),
    path("profile/api/science-room/ctf/", science_ctf_views.ctf_list, name="science_ctf"),
    path("profile/api/science-room/ctf/<slug:pk>/", science_ctf_views.ctf_detail, name="science_ctf_detail"),
    path("profile/api/science-room/ctf/<slug:pk>/answer/", science_ctf_views.ctf_answer, name="science_ctf_answer"),
    path("profile/api/science-room/ctf/<slug:pk>/hint/", science_ctf_views.ctf_hint, name="science_ctf_hint"),
    path("profile/api/science-room/ctf/<slug:pk>/file/", science_ctf_views.ctf_file, name="science_ctf_file"),
    path("profile/api/science-room/ctf/<slug:pk>/sim/", science_ctf_views.ctf_sim, name="science_ctf_sim"),
    # Virtual sərgi zalı (2026-12-25) — «Dizayn» otağı.
    path("profile/api/science-room/exhibitions/", exhibition_views.exhibitions, name="science_exhibitions"),
    path("profile/api/science-room/exhibitions/mine/", exhibition_views.my_works, name="science_my_works"),
    path(
        "profile/api/science-room/exhibitions/<uuid:pk>/", exhibition_views.exhibition_detail, name="science_exhibition"
    ),
    path(
        "profile/api/science-room/exhibitions/<uuid:pk>/archive/",
        exhibition_views.exhibition_archive,
        name="science_exhibition_archive",
    ),
    path(
        "profile/api/science-room/exhibitions/<uuid:pk>/works/",
        exhibition_views.work_add,
        name="science_exhibition_add",
    ),
    path("profile/api/science-room/exhibitions/works/<uuid:pk>/", exhibition_views.work_update, name="science_work"),
    path(
        "profile/api/science-room/exhibitions/works/<uuid:pk>/review/",
        exhibition_views.work_review,
        name="science_work_review",
    ),
    path(
        "profile/api/science-room/exhibitions/works/<uuid:pk>/move/",
        exhibition_views.work_move,
        name="science_work_move",
    ),
    path(
        "profile/api/science-room/exhibitions/works/<uuid:pk>/delete/",
        exhibition_views.work_delete,
        name="science_work_delete",
    ),
    path(
        "profile/api/science-room/exhibitions/works/<uuid:pk>/image/",
        exhibition_views.work_image,
        name="science_work_image",
    ),
    path(
        "profile/api/science-room/exhibitions/<uuid:pk>/approve/",
        material_views.exhibition_approve,
        name="science_exhibition_approve",
    ),
    # Zalın fon musiqisi (2026-12-26): ``place`` — zalın id-si və ya hazır zalın açarı.
    path(
        "profile/api/science-room/exhibitions/music/<slug:place>/",
        exhibition_views.hall_music,
        name="science_hall_music",
    ),
    path(
        "profile/api/science-room/exhibitions/music/<slug:place>/delete/",
        exhibition_views.hall_music_delete,
        name="science_hall_music_delete",
    ),
    path(
        "profile/api/science-room/exhibitions/music/<slug:place>/file/",
        exhibition_views.hall_music_file,
        name="science_hall_music_file",
    ),
    # Əlavə materiallar (2026-12-25) — təcrübə, zal və lövhələr üçün; təsdiqdən sonra görünür.
    path("profile/api/science-room/materials/", material_views.materials, name="science_materials"),
    path("profile/api/science-room/materials/<uuid:pk>/", material_views.material_update, name="science_material"),
    path(
        "profile/api/science-room/materials/<uuid:pk>/review/",
        material_views.material_review,
        name="science_material_review",
    ),
    path(
        "profile/api/science-room/materials/<uuid:pk>/delete/",
        material_views.material_delete,
        name="science_material_delete",
    ),
    path(
        "profile/api/science-room/materials/<uuid:pk>/file/", material_views.material_file, name="science_material_file"
    ),
    # Tələbə yarışı (2026-12-25) — xal, reytinq, günün viktorinası.
    path("profile/api/science-room/race/", race_views.race_overview, name="science_race"),
    path("profile/api/science-room/race/board/", race_views.race_board, name="science_race_board"),
    path("profile/api/science-room/race/firsts/", race_views.race_firsts, name="science_race_firsts"),
    path("profile/api/science-room/race/stats/", race_views.race_stats, name="science_race_stats"),
    path("profile/api/science-room/race/staff/", race_views.race_staff, name="science_race_staff"),
    path("profile/api/science-room/race/season/", race_views.race_season, name="science_race_season"),
    path("profile/api/science-room/race/join/", race_views.race_join, name="science_race_join"),
    path("profile/api/science-room/race/leave/", race_views.race_leave, name="science_race_leave"),
    path(
        "profile/api/science-room/race/players/<uuid:pk>/reset/",
        race_views.race_reset_nickname,
        name="science_race_reset",
    ),
    path("profile/api/science-room/race/quiz/", race_views.race_quiz, name="science_race_quiz"),
    path("profile/api/science-room/race/quiz/start/", race_views.race_quiz_start, name="science_race_quiz_start"),
    path("profile/api/science-room/race/quiz/answer/", race_views.race_quiz_answer, name="science_race_quiz_answer"),
    path("profile/api/science-room/race/quiz/next/", race_views.race_quiz_next, name="science_race_quiz_next"),
    # «Yeni il yolkası» (2026-12-25) — bayram otağı: bir istifadəçiyə bir oyuncaq; arzular hamıya adsız.
    path("profile/lab/yolka/", yolka_views.yolka_page, name="yolka_page"),
    path("profile/api/yolka/", yolka_views.yolka_state, name="yolka_state"),
    path("profile/api/yolka/hang/", yolka_views.yolka_hang, name="yolka_hang"),
    path("profile/api/yolka/remove/", yolka_views.yolka_remove, name="yolka_remove"),
    path("profile/api/yolka/star/", yolka_views.yolka_star, name="yolka_star"),
    path("profile/api/yolka/wishes/", yolka_views.yolka_wishes, name="yolka_wishes"),
    path("profile/api/yolka/wishes/hide/", yolka_views.yolka_wish_hide, name="yolka_wish_hide"),
]
