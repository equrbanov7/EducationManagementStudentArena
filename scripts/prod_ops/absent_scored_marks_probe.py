"""q/b və ya üq xanasında BAL qalmış sətirlərin sayı (YALNIZ OXU, 2026-12-26).

``count_absent_scored_marks`` komandasını READ ONLY tranzaksiyada işlədir: jurnal üzrə say, tələbə / müəllim adı yoxdur.
"""

from django.core.management import call_command
from django.db import connection, transaction

with transaction.atomic():
    with connection.cursor() as cursor:
        cursor.execute("SET TRANSACTION READ ONLY")
    call_command("count_absent_scored_marks")
