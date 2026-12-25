"""Uzun sidebar qruplarının açılan kateqoriyaları (sahib 2026-12-25: «digər çox olanlarda da olsun»).

Kilidlənən qaydalar:

* 8+ görünən bəndli qrup kateqoriyalara bölünür, kiçik qrup düz qalır; tək bəndli kateqoriya düz bənddir;
* kateqoriya görünürlüyə TOXUNMUR: hər standart rolun gördüyü bəndlər (markup daxil) bölünmədən əvvəlki ilə eynidir;
* yalnız aktiv bəndin kateqoriyası açıq gəlir.
"""

from __future__ import annotations

import re
from unittest import mock

from django.conf import settings
from django.contrib.auth import get_user_model
from django.template import Context, Template
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from apps.accounts.services import sidebar_subgroups as service
from apps.accounts.services.sidebar_subgroups import MIN_ITEMS, SUBGROUPS, arrange
from apps.accounts.templatetags.sidebar_subgroups import item_key
from apps.organizations.models import Membership, Organization
from core.constants import OrganizationType
from core.rls import bypass_rls

User = get_user_model()
ITEM_RE = re.compile(r'<li class="sidebar-menu-item">.*?</li>', re.S)
SUBGROUP_RE = re.compile(
    r'data-sidebar-subgroup="([a-z]+)">\s*<details class="sidebar-subgroup([^"]*)"([^>]*)>(.*?)</details>', re.S
)


def _item(key, active=False):
    cls = "sidebar-menu-link js-profile-section-link " + ("active" if active else "")
    return (
        f'<li class="sidebar-menu-item"><a href="/p/?section={key}" data-section="{key}" class="{cls}">{key}</a></li>'
    )


def _render(group, items):
    template = Template(
        "{% load sidebar_subgroups %}{% sidebar_subgroups group %}{{ items|safe }}{% endsidebar_subgroups %}"
    )
    return template.render(Context({"group": group, "items": "\n".join(items)}))


def _keys(group):
    return [key for subgroup in SUBGROUPS[group] for key in subgroup.items]


def _groups(html):
    aside = html[html.index('<aside class="profile-sidebar"') :]
    parts = re.split(r'data-sidebar-group="([a-z-]+)"', aside[: aside.index("</aside>")])
    return dict(zip(parts[1::2], parts[2::2]))


class SidebarSubgroupArrangeTest(SimpleTestCase):
    def test_map_is_consistent(self):
        sprite = (settings.BASE_DIR / "static/vendor/lucide/ems-nav.svg").read_text(encoding="utf-8")
        for group, subgroups in SUBGROUPS.items():
            with self.subTest(group=group):
                keys = _keys(group)
                self.assertEqual(len(keys), len(set(keys)))
                for subgroup in subgroups:
                    self.assertGreater(len(subgroup.items), 1)
                    self.assertIn(f'<symbol id="{subgroup.icon}"', sprite)

    def test_short_or_unknown_groups_stay_flat(self):
        keys = _keys("teaching-office")
        self.assertTrue(all(sub is None for sub, _ in arrange("teaching-office", keys[: MIN_ITEMS - 1])))
        self.assertTrue(any(sub for sub, _ in arrange("teaching-office", keys[:MIN_ITEMS])))
        self.assertTrue(all(sub is None for sub, _ in arrange("people", [str(n) for n in range(20)])))

    def test_single_item_is_flat_and_unmapped_item_comes_first(self):
        keys = ["retake-desk", *_keys("teaching-office")[:7], "brand-new"]
        result = arrange("teaching-office", keys)
        self.assertEqual(result[0], (None, [8]))
        self.assertEqual([sub and sub.code for sub, _ in result], [None, "structure", "plan", None])
        self.assertEqual(sorted(index for _, members in result for index in members), list(range(9)))

    def test_one_subgroup_alone_is_not_nested(self):
        keys = [*_keys("lessons")[:3], *(f"new-{n}" for n in range(6))]
        self.assertTrue(all(sub is None for sub, _ in arrange("lessons", keys)))

    def test_item_key_falls_back_to_the_link(self):
        self.assertEqual(item_key('<a href="/x/?section=a&amp;b=1" data-section="c">'), "c")
        self.assertEqual(item_key('<a href="/x/?section=exam-score-entry&amp;ese_full=1">'), "exam-score-entry")
        self.assertEqual(item_key('<a href="/jurnal/" target="_blank">'), "/jurnal/")


class SidebarSubgroupTagTest(SimpleTestCase):
    def test_only_the_active_subgroup_is_open_and_markup_is_untouched(self):
        items = [_item(key, active=key == "ip-blocks") for key in _keys("system")]
        html = _render("system", items)
        self.assertEqual(sorted(ITEM_RE.findall(html)), sorted(items))
        state = {code: (" open" in attrs, "has-active" in cls) for code, cls, attrs, _ in SUBGROUP_RE.findall(html)}
        self.assertEqual(state, {"organizations": (False, False), "users": (False, False), "security": (True, True)})
        self.assertNotIn("sidebar-menu-group-label", html)  # QA süpürgəsi qrup adını itirməsin

    def test_unexpected_markup_is_returned_as_is(self):
        items = [*(_item(key) for key in _keys("system")), "<li>başqa</li>"]
        self.assertEqual(_render("system", items), "\n".join(items))


@override_settings(UNIVERSITY_MODE=True)
class SidebarSubgroupRoleParityTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("sbg_owner", "sbg_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="Subgroup Univ",
                slug="subgroup-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            cls.users = {
                "owner": cls.owner,
                "superadmin": User.objects.create_superuser("sbg_su", "sbg_su@qku.edu.az", "pw"),
            }
            for role in cls.org.roles.all():
                user = User.objects.create_user(f"sbg_{role.name}", f"sbg_{role.name}@qku.edu.az", "pw")
                Membership.objects.create(user=user, organization=cls.org, role=role, is_primary=True, is_active=True)
                cls.users[role.name] = user

    def _page(self, user, **params):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = client.get(reverse("accounts:profile"), params)
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def test_every_role_sees_exactly_the_same_items(self):
        nested, seen = set(), {group: set() for group in SUBGROUPS}
        for name, user in self.users.items():
            with self.subTest(role=name):
                after = _groups(self._page(user))
                with mock.patch.object(service, "MIN_ITEMS", 10_000):
                    before = _groups(self._page(user))
                self.assertEqual(list(after), list(before))
                for group, html in before.items():
                    items = ITEM_RE.findall(html)
                    self.assertEqual(sorted(ITEM_RE.findall(after[group])), sorted(items), group)
                    if group == "system-settings":
                        continue
                    self.assertNotIn("data-sidebar-subgroup", html)
                    subgroups = SUBGROUP_RE.findall(after[group])
                    # Uzun qrup həmişə bölünür, qısa heç vaxt.
                    self.assertEqual(bool(subgroups), len(items) >= MIN_ITEMS, (group, len(items)))
                    for _code, _cls, _attrs, body in subgroups:
                        self.assertGreater(len(ITEM_RE.findall(body)), 1)
                    if subgroups:
                        nested.add(group)
                    if group in seen:
                        seen[group].update(item_key(item) for item in items)
        self.assertEqual(nested, set(SUBGROUPS))
        # Xəritədəki hər açar real bənddir (köhnə / səhv yazılmış açar qalmasın).
        for group in SUBGROUPS:
            self.assertEqual(set(_keys(group)) - seen[group], set(), group)

    def test_active_section_opens_its_subgroup(self):
        html = self._page(self.users["ikt_rehber"], section="lab-groups")
        opened = [
            code for code, _cls, attrs, _ in SUBGROUP_RE.findall(_groups(html)["teaching-office"]) if " open" in attrs
        ]
        self.assertEqual(opened, ["groups"])
