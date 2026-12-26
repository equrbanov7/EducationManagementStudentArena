"""ESD testlərinin səhnəsi: iki fakültə, müəllif, razılaşdıran, imzalayan, qeydiyyatçı, icraçı."""

from __future__ import annotations

import tempfile
import uuid

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone

from apps.esd.models import DocumentKind
from apps.esd.services import drafts, kinds, reauth, workflow
from apps.organizations.models import Membership, Organization, OrgUnit, Role
from core.constants import OrganizationType, OrgUnitType, RoleScopeType
from core.rls import bypass_rls

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
PASSWORD = "pw-Esd-12345!"


def pdf(name="senəd.pdf", extra=b""):
    return SimpleUploadedFile(name, PDF + extra, content_type="application/pdf")


def key():
    return uuid.uuid4().hex


def make_user(name):
    return get_user_model().objects.create_user(
        name, f"{name}@example.test", PASSWORD, first_name=name.title(), last_name="Soyad"
    )


def make_org(slug):
    return Organization.objects.create(
        name=slug.upper(),
        slug=slug,
        org_type=OrganizationType.UNIVERSITY,
        owner=make_user(f"{slug}-owner"),
        status="active",
        is_active=True,
    )


def make_unit(organization, name, unit_type=OrgUnitType.FACULTY, parent=None):
    return OrgUnit.objects.create(
        organization=organization,
        parent=parent,
        name=name,
        slug=f"{organization.slug}-{name}".lower(),
        unit_type=unit_type,
    )


def join(organization, user, permissions, *, unit=None, level=50, scope_type=None):
    """Hər çağırış öz rolunu yaradır — hüquq yalnız açarlardan gəlsin, rol adından yox."""
    scope_type = scope_type or (RoleScopeType.UNIT if unit else RoleScopeType.ORGANIZATION)
    role = Role.objects.create(
        organization=organization,
        name=f"r-{uuid.uuid4().hex[:12]}",
        display_name="Vəzifə",
        level=level,
        scope_type=scope_type,
        permissions=list(permissions),
    )
    return Membership.objects.create(organization=organization, user=user, role=role, scope_unit=unit, is_active=True)


class Scene:
    """Səhnə; ``TransactionTestCase`` ilə də birləşdirilir (paralel testlər)."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        override = self.settings(MEDIA_ROOT=folder.name)
        override.enable()
        self.addCleanup(override.disable)
        guard = bypass_rls()
        guard.__enter__()
        self.addCleanup(guard.__exit__, None, None, None)
        self.org = make_org("esd-a")
        self.faculty = make_unit(self.org, "fak-a")
        self.other_faculty = make_unit(self.org, "fak-b")
        self.chair = make_unit(self.org, "kaf-a", OrgUnitType.CHAIR, self.faculty)
        kinds.seed_document_kinds(self.org)
        self.author = self.person("author", ["esd.create"], unit=self.chair, scope_type=RoleScopeType.COURSE)
        self.approver = self.person("approver", [])
        self.second = self.person("second", [])
        self.signer = self.person("signer", [])
        self.registrar = self.person("registrar", ["esd.register", "esd.view_all"])
        self.executor = self.person("executor", [])

    def person(self, name, permissions, **options):
        user = make_user(f"{name}-{uuid.uuid4().hex[:6]}")
        join(self.org, user, permissions, **options)
        return user

    def kind(self, code="xidmeti-yazi"):
        return DocumentKind.objects.get(organization=self.org, code=code)

    def draft(self, *, code="xidmeti-yazi", upload=None, **fields):
        document = drafts.create_draft(
            organization=self.org,
            actor=self.author,
            kind_id=self.kind(code).pk,
            subject=fields.pop("subject", "Avadanlıq alınması"),
            **fields,
        )
        drafts.replace_main_file(
            document_id=document.pk, organization=self.org, actor=self.author, uploaded=upload or pdf()
        )
        document.refresh_from_db()
        return document

    def route(self, document, *steps):
        return drafts.set_route(
            document_id=document.pk,
            organization=self.org,
            actor=self.author,
            steps=[drafts.StepPlan(*step) for step in steps],
        )

    def submitted(self, *steps, **options):
        document = self.draft(**options)
        self.route(document, *steps)
        return self.submit(document)

    def submit(self, document):
        return workflow.submit(document_id=document.pk, organization=self.org, actor=self.author)

    def step(self, document, assignee, action=None):
        document.refresh_from_db()
        steps = document.steps.filter(version=document.current_version, assignee=assignee)
        return (steps.filter(action=action) if action else steps).get()

    def proof(self, user, step):
        return reauth.ReauthProof(str(user.pk), str(step.pk), "password", timezone.now())

    def decide(self, document, user, function, **options):
        step = self.step(document, user)
        options.setdefault("idempotency_key", key())
        if function is workflow.sign_step:
            options.setdefault("proof", self.proof(user, step))
        result = function(step_id=step.pk, organization=self.org, actor=user, **options)
        document.refresh_from_db()
        return result

    def fails(self, code, function, *args, **options):
        from apps.esd.errors import EsdError

        with self.assertRaises(EsdError) as caught:
            function(*args, **options)
        self.assertEqual(caught.exception.code, code)


class EsdTestCase(Scene, TestCase):
    """Servis testləri RLS-siz gedir; təcrid ayrıca ``test_db_guards``-dadır."""
