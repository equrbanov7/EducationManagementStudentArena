#!/usr/bin/env python3
"""Praktiki (kod) imtahanının səhv tərcümələri (QA 2026-12-20).

Uğurlu icra müəllimə «İmtahan dayandırıldı.», işləməyən icraçı «AI funksiyaları deaktivdir» kimi görünürdü —
kataloqa oxşar sözdən avtomatik götürülmüş mətnlər düşmüşdü. Yalnız aşağıdakı açarları dəyişir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

STATUS = "exams.model.coding_submission.choice.status"
ERROR = "exams.form.coding.error"
TERMINAL = "exams.template.coding_exam"

_PROBLEM = ("Məsələnin şərti", "Problem statement", "Условие задачи", "Problem metni", "Aufgabenstellung")
_TIME = (
    "Vaxt limiti (saniyə)",
    "Time limit (seconds)",
    "Лимит времени (секунды)",
    "Süre sınırı (saniye)",
    "Zeitlimit (Sekunden)",
)
_MEMORY = ("Yaddaş limiti (MB)", "Memory limit (MB)", "Лимит памяти (МБ)", "Bellek sınırı (MB)", "Speicherlimit (MB)")
_NEW_FILE = (
    "Fayl yaratmağa icazə ver",
    "Allow creating files",
    "Разрешить создание файлов",
    "Dosya oluşturmaya izin ver",
    "Dateierstellung erlauben",
)
_MANY_FILES = (
    "Bir neçə fayla icazə ver",
    "Allow multiple files",
    "Разрешить несколько файлов",
    "Birden fazla dosyaya izin ver",
    "Mehrere Dateien erlauben",
)
_RUN = (
    "Kodu işə salmağa icazə ver",
    "Allow running code",
    "Разрешить запуск кода",
    "Kod çalıştırmaya izin ver",
    "Codeausführung erlauben",
)

#: {(kontekst, msgid): (az, en, ru, tr, de)}
FIXES = {
    (STATUS, "success"): (
        "Uğurla işlədi",
        "Ran successfully",
        "Выполнено успешно",
        "Başarıyla çalıştı",
        "Erfolgreich ausgeführt",
    ),
    (STATUS, "runtime_error"): (
        "İcra xətası",
        "Runtime error",
        "Ошибка выполнения",
        "Çalışma zamanı hatası",
        "Laufzeitfehler",
    ),
    (STATUS, "compile_error"): (
        "Kompilyasiya xətası",
        "Compilation error",
        "Ошибка компиляции",
        "Derleme hatası",
        "Kompilierungsfehler",
    ),
    (STATUS, "timeout"): (
        "İcra vaxtı bitdi",
        "Execution timed out",
        "Превышено время выполнения",
        "Çalışma süresi doldu",
        "Zeitüberschreitung bei der Ausführung",
    ),
    (STATUS, "execution_disabled"): (
        "Kodun icrası söndürülüb",
        "Code execution is disabled",
        "Выполнение кода отключено",
        "Kod çalıştırma kapalı",
        "Codeausführung ist deaktiviert",
    ),
    (STATUS, "sandbox_unavailable"): (
        "Kod icraçısı əlçatan deyil",
        "Code runner is unavailable",
        "Сервис выполнения кода недоступен",
        "Kod çalıştırıcı kullanılamıyor",
        "Code-Runner ist nicht verfügbar",
    ),
    (ERROR, "test_cases_must_be_list"): (
        "Test halları siyahı olmalıdır.",
        "Test cases must be a list.",
        "Тестовые случаи должны быть списком.",
        "Test durumları bir liste olmalıdır.",
        "Testfälle müssen eine Liste sein.",
    ),
    (TERMINAL, "Terminal"): ("Terminal", "Terminal", "Терминал", "Terminal", "Terminal"),
    (TERMINAL, "Clear output"): (
        "Nəticəni təmizlə",
        "Clear output",
        "Очистить вывод",
        "Çıktıyı temizle",
        "Ausgabe leeren",
    ),
    (TERMINAL, "Reload preview"): (
        "Önizləməni yenilə",
        "Reload preview",
        "Обновить предпросмотр",
        "Önizlemeyi yenile",
        "Vorschau neu laden",
    ),
    ("exams.model.coding_question.field", "problem_statement"): _PROBLEM,
    ("exams.form.coding.label", "problem_statement"): _PROBLEM,
    ("exams.model.coding_question.field", "time_limit_seconds"): _TIME,
    ("exams.form.coding.label", "time_limit"): _TIME,
    ("exams.model.coding_question.field", "memory_limit_mb"): _MEMORY,
    ("exams.form.coding.label", "memory_limit"): _MEMORY,
    ("exams.model.coding_question.field", "allow_file_creation"): _NEW_FILE,
    ("exams.form.coding.label", "allow_file_creation"): _NEW_FILE,
    ("exams.model.coding_question.field", "allow_multiple_files"): _MANY_FILES,
    ("exams.form.coding.label", "allow_multiple_files"): _MANY_FILES,
    ("exams.model.coding_question.field", "enable_code_execution"): _RUN,
    ("exams.model.coding_question.help", "enable_code_execution"): _RUN,
    ("exams.form.coding.label", "enable_code_execution"): _RUN,
}


def _quote(text):
    return json.dumps(text, ensure_ascii=False)


def fix():
    """Faylın qalan hissəsini olduğu kimi saxlayır: yalnız uyğun girişin ``msgstr`` sətirləri əvəz olunur."""
    counts = {}
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        lines = path.read_text(encoding="utf-8").split("\n")
        changes = []
        for entry in polib.pofile(str(path)):
            wanted = FIXES.get((entry.msgctxt or "", entry.msgid))
            if entry.obsolete or wanted is None or entry.msgstr == wanted[index]:
                continue
            start = next(i for i in range(entry.linenum - 1, len(lines)) if lines[i].startswith("msgstr "))
            end = start + 1
            while end < len(lines) and lines[end].startswith('"'):
                end += 1
            changes.append((start, end, "msgstr " + _quote(wanted[index])))
        for start, end, text in sorted(changes, reverse=True):
            lines[start:end] = [text]
        if changes:
            path.write_text("\n".join(lines), encoding="utf-8")
        counts[lang] = len(changes)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fix()
