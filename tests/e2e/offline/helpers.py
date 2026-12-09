"""Brauzer köməkçiləri: xanaya dəyər yazmaq, «lie-fi» (onLine=true, sorğu ilişir/itir), server xətası."""

from __future__ import annotations

import re
import time

SET_CELL_JS = """([name, value]) => {
    const input = document.querySelector(`input[name="${name}"]`);
    const select = input.closest('td').querySelector('select[data-jd-semselect]');
    select.value = value;
    select.dispatchEvent(new Event('change', {bubbles: true}));
    return select.value;
}"""

CELL_VALUE_JS = """(name) => {
    const input = document.querySelector(`input[name="${name}"]`);
    return input.closest('td').querySelector('select[data-jd-semselect]').value;
}"""


def cell_name(lesson, enrollment) -> str:
    return f"att__{lesson.id}__{enrollment.id}"


def set_cell(page, lesson, enrollment, value: str) -> None:
    got = page.evaluate(SET_CELL_JS, [cell_name(lesson, enrollment), value])
    assert got == value, f"xana dəyəri qoyulmadı: {got!r} != {value!r}"


def cell_value(page, lesson, enrollment) -> str:
    return page.evaluate(CELL_VALUE_JS, cell_name(lesson, enrollment))


def wait_until(predicate, timeout: float = 15.0, interval: float = 0.25, page=None, message: str = ""):
    """Python tərəfdə gözləmə; `page` verilibsə Playwright hadisələri də işlənir (route handler-lər)."""
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = predicate()
        if last:
            return last
        if page is not None:
            page.wait_for_timeout(int(interval * 1000))
        else:
            time.sleep(interval)
    raise AssertionError(message or f"gözlənilən vəziyyət {timeout}s ərzində yaranmadı (son: {last!r})")


class Hold:
    """Uyğun sorğuları SAXLAYIR (lie-fi / yavaş şəbəkə): `release()` → serverə çatdırır, cavab da gəlir;
    `deliver_and_lose()` → serverə çatdırır (yazı olur), cavab İTİR; `drop()` → heç çatmır."""

    def __init__(self, context_or_page, pattern: str, method: str = "POST"):
        self.target = context_or_page
        self.regex = re.compile(pattern)
        self.method = method
        self.routes = []
        self.seen = 0
        self.target.route(self.regex, self._handler)

    def _handler(self, route):
        if route.request.method != self.method:
            route.fallback()  # başqa handler (və ya şəbəkə) həll etsin
            return
        self.seen += 1
        self.routes.append(route)

    def release(self):
        while self.routes:
            route = self.routes.pop(0)
            try:
                route.continue_()
            except Exception:  # noqa: BLE001 — brauzer sorğunu artıq ləğv edib
                pass

    def deliver_and_lose(self):
        delivered = 0
        while self.routes:
            route = self.routes.pop(0)
            try:
                route.fetch()  # server yazır
                delivered += 1
            except Exception:  # noqa: BLE001
                pass
            try:
                route.abort("connectionreset")  # brauzer cavabı görmür
            except Exception:  # noqa: BLE001
                pass
        return delivered

    def drop(self):
        while self.routes:
            route = self.routes.pop(0)
            try:
                route.abort("internetdisconnected")
            except Exception:  # noqa: BLE001
                pass

    def stop(self):
        self.target.unroute(self.regex, self._handler)


def fail_with(context_or_page, pattern: str, status: int, method: str = "POST", body: str = "", times: int = 0):
    """Uyğun sorğuya `status` ilə cavab (server sorğunu görmür). `times`>0 — yalnız ilk N sorğu."""
    regex = re.compile(pattern)
    counter = {"n": 0}

    def handler(route):
        if route.request.method != method or (times and counter["n"] >= times):
            route.fallback()
            return
        counter["n"] += 1
        route.fulfill(status=status, body=body or f"<html><body>{status}</body></html>", content_type="text/html")

    context_or_page.route(regex, handler)
    return counter
