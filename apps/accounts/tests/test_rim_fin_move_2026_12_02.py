"""RİM: «FİN başqa hesabdadır» — sahibin kartı, FİN üzrə axtarış, «FİN-i bu hesaba köçür» (sahib 2026-12-02).

Kilidlənən qaydalar:

* RİM redaktəsində tutulmuş FİN → 409 + sahibin qısa kartı (id, ad, istifadəçi adı, status, rollar) YALNIZ
  ``user.edit`` aktoruna; başqa təşkilatın hesabı üçün ad YOX, ümumi mesaj;
* dəqiq FİN axtarışı sahibi üzvlükdən / statusdan / status tabından asılı olmayaraq qaytarır (üzvlüksüz, silinmiş,
  arxiv) — «FİN üzrə tapıldı» nişanı ilə; üzvlüksüz sahibin kartı açılır;
* köçürmə atomikdir (sahibdən silinir + hədəfə yazılır + iki audit), səbəb ≥ 10 simvol, bağlı cüt rədd olunur,
  icazəsiz aktor rədd olunur; audit-də FİN-in özü YOX, yalnız HMAC izi.

Bütün FİN-lər uydurmadır.
"""

from __future__ import annotations

import json
import re
from unittest import mock

from django.urls import reverse

from apps.accounts.models import UserProfile
from apps.accounts.services.rim import fin_move
from apps.accounts.services.rim.policy import RimActor
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Organization
from core.constants import OrganizationType

from .test_rim_center import RIM_OPERATIONAL, RimCenterTestBase, add_member, make_role, make_user

FIN = "9ZX81QA"
REASON = "Şəxsiyyət vəsiqəsi ilə yoxlanıldı"


class RimFinMoveBase(RimCenterTestBase):
    def setUp(self):
        super().setUp()
        # Üzvlüksüz köhnə hesab — FİN onda qeydə alınıb (RİM adi axtarışında görünmür).
        self.holder = make_user("old.account", first="Nərmin", last="Qasımova", fin=FIN)
        # Hədəf: FİN-i özünə aid olduğunu sübut edən müəllim.
        self.target = make_user("new.teacher", first="Aynur", last="Testova", organization=self.org)
        add_member(self.target, self.org, self.teacher_role)

    def edit_fin(self, value=FIN):
        return self.act("edit", self.target, fin=value)

    def move(self, reason=REASON, value=FIN):
        return self.act("move_fin", self.target, fin=value, reason=reason)

    def fins(self):
        return (
            UserProfile.objects.get(user=self.holder).fin,
            UserProfile.objects.get(user=self.target).fin,
        )


class FinTakenHolderInfoTests(RimFinMoveBase):
    def test_taken_fin_returns_holder_card_to_rim_staff(self):
        self.login_operator()
        response = self.edit_fin()
        self.assertEqual(response.status_code, 409)
        payload = response.json()
        self.assertEqual(payload["error"], "fin_taken")
        holder = payload["holder"]
        self.assertTrue(holder["visible"])
        self.assertEqual(holder["user_id"], self.holder.pk)
        self.assertEqual(holder["username"], "old.account")
        self.assertIn("Qasımova", holder["full_name"])
        self.assertIn("no_membership", holder["flags"])
        self.assertTrue(holder["can_move"])
        self.assertEqual(holder["min_reason"], fin_move.MIN_MOVE_REASON)

    def test_holder_in_foreign_organization_is_not_disclosed(self):
        other_org = Organization.objects.create(
            name="Başqa Univ", org_type=OrganizationType.UNIVERSITY, owner=self.superuser, status="active"
        )
        add_member(self.holder, other_org, make_role(other_org, "teacher", 50))
        self.login_operator()
        holder = self.edit_fin().json()["holder"]
        self.assertFalse(holder["visible"])
        self.assertFalse(holder["can_move"])
        self.assertNotIn("user_id", holder)
        self.assertNotIn("full_name", holder)

    def test_non_rim_user_gets_no_holder_info(self):
        self.client.force_login(self.namesake)  # müəllim — RİM açarı yoxdur
        response = self.edit_fin()
        self.assertIn(response.status_code, (403, 404))
        self.assertNotIn("holder", response.json())
        self.assertNotIn("Qasımova", response.content.decode())


class FinMoveTests(RimFinMoveBase):
    def test_move_transfers_fin_and_writes_audit_on_both_accounts(self):
        self.login_operator()
        response = self.move()
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            response.json()["fin_move_result"], {"from_user_id": self.holder.pk, "to_user_id": self.target.pk}
        )
        self.assertEqual(self.fins(), (None, FIN))
        self.assertFalse(UserProfile.objects.get(user=self.target).fin_self_reported)

        logs = AuditLog.objects.filter(changes__operation=fin_move.OPERATION)
        self.assertEqual({row.object_id for row in logs}, {str(self.holder.pk), str(self.target.pk)})
        for row in logs:
            dump = json.dumps([row.changes, row.old_values, row.new_values, row.reason], ensure_ascii=False)
            self.assertNotIn(FIN, dump)  # FİN-in özü audit-də YOXDUR
            self.assertEqual(row.changes["fin_fingerprint"], fin_move.fin_fingerprint(FIN))
            self.assertEqual(row.changes["from_user_id"], str(self.holder.pk))
            self.assertEqual(row.changes["to_user_id"], str(self.target.pk))

    def test_short_reason_is_refused(self):
        self.login_operator()
        response = self.move(reason="qısa")
        self.assertEqual((response.status_code, response.json()["error"]), (400, "reason_too_short"))
        self.assertEqual(self.fins(), (FIN, None))

    def test_linked_holder_is_refused(self):
        UserProfile.objects.filter(user=self.namesake).update(fin=FIN, fin_shared_with=self.holder)
        self.login_operator()
        response = self.move()
        self.assertEqual((response.status_code, response.json()["error"]), (409, "fin_holder_linked"))
        self.assertEqual(self.fins(), (FIN, None))
        self.assertFalse(self.edit_fin().json()["holder"]["can_move"])

    def test_free_fin_is_not_moved(self):
        UserProfile.objects.filter(user=self.holder).update(fin=None)
        self.login_operator()
        response = self.move()
        self.assertEqual((response.status_code, response.json()["error"]), (409, "fin_not_taken"))

    def test_move_is_atomic(self):
        actor = RimActor(
            user=self.operator, organization=self.org, level=88, is_superadmin=False, permissions=set(RIM_OPERATIONAL)
        )
        with mock.patch.object(fin_move, "log_action", side_effect=[None, RuntimeError("audit down")]):
            with self.assertRaises(RuntimeError):
                fin_move.move_fin(actor, self.target, fin=FIN, reason=REASON)
        self.assertEqual(self.fins(), (FIN, None))

    def test_permission_denied_for_non_rim_user(self):
        self.client.force_login(self.namesake)
        response = self.move()
        self.assertIn(response.status_code, (403, 404))
        self.assertEqual(self.fins(), (FIN, None))

    def test_search_only_operator_cannot_move(self):
        viewer = make_user("rim_viewer", first="Baxış", last="Operatoru", organization=self.org)
        add_member(viewer, self.org, make_role(self.org, "rim_viewer", 88, ["user.search"]))
        self.client.force_login(viewer)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = self.move()
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.fins(), (FIN, None))
        # FİN axtarışı da üzvlüksüz sahibi YALNIZ ``user.edit`` aktoruna göstərir.
        self.assertEqual(self.search(FIN).json()["results"], [])


class FinSearchTests(RimFinMoveBase):
    def found(self, query=FIN, **params):
        response = self.search(query, **params)
        self.assertEqual(response.status_code, 200)
        return {row["id"]: row for row in response.json()["results"]}

    def test_fin_of_user_without_membership_is_found(self):
        self.login_operator()
        rows = self.found(FIN.lower())
        self.assertIn(self.holder.pk, rows)
        self.assertIn("no_membership", rows[self.holder.pk]["fin_match"]["flags"])
        detail = self.client.get(reverse("accounts:rim_user_detail", args=[self.holder.pk]))
        self.assertEqual(detail.status_code, 200)
        self.assertTrue(detail.json()["user"]["fin_lookup"])

    def test_orphan_without_fin_card_stays_hidden(self):
        orphan = make_user("orphan.nofin", first="Heç", last="Kim")
        self.login_operator()
        self.assertEqual(self.client.get(reverse("accounts:rim_user_detail", args=[orphan.pk])).status_code, 404)

    def test_fin_of_deleted_profile_is_found_in_any_status_tab(self):
        deleted = make_user("deleted.one", first="Silinmiş", last="Hesab", fin="8DEL12X", organization=self.org)
        Membership.objects.create(user=deleted, organization=self.org, role=self.teacher_role, is_active=False)
        UserProfile.objects.filter(user=deleted).update(is_deleted=True)
        type(deleted).objects.filter(pk=deleted.pk).update(is_active=False)
        self.login_operator()
        rows = self.found("8DEL12X", status="active")
        self.assertIn(deleted.pk, rows)
        self.assertIn("deleted", rows[deleted.pk]["fin_match"]["flags"])

    def test_fin_of_archived_profile_is_found(self):
        archived = make_user("archived.one", first="Arxiv", last="Məzun", fin="7ARC34Y", organization=self.org)
        add_member(archived, self.org, self.student_role)
        UserProfile.objects.filter(user=archived).update(access_state=UserProfile.AccessState.ARCHIVED)
        self.login_operator()
        rows = self.found("7ARC34Y", status="blocked")
        self.assertIn(archived.pk, rows)
        self.assertIn("archived", rows[archived.pk]["fin_match"]["flags"])

    def test_name_like_query_is_not_a_fin(self):
        self.login_operator()
        payload = self.search("Ramazan").json()
        self.assertFalse(any(row.get("fin_match") for row in payload["results"]))

    def test_superuser_fin_is_never_found(self):
        UserProfile.objects.filter(user=self.superuser).update(fin="1SUP99Z")
        self.login_operator()
        self.assertNotIn(self.superuser.pk, self.found("1SUP99Z"))


class FinMoveTextsTests(RimFinMoveBase):
    def test_panel_ships_valid_i18n_json_with_fin_move_texts(self):
        self.login_operator()
        response = self.client.get(reverse("accounts:profile_section_fragment", kwargs={"section": "rim-center"}))
        html = response.json()["html"]
        blocks = re.findall(r"<script type=\"application/json\" data-rim-i18n>(.*?)</script>", html, re.S)
        merged = {}
        for block in blocks:
            merged.update(json.loads(block))
        self.assertEqual(merged["fin_move"], "FİN-i bu hesaba köçür")
        self.assertIn("%(fin)s", merged["fin_move_confirm"])  # şablonda «%%» yenidən «%» olur
        self.assertNotIn("%%", merged["fin_move_confirm"])
        self.assertIn("%(min)s", merged["fin_reason_short"])
