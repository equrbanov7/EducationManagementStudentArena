"""Registrar models paketi (U14 bölgüsü) — sxem dəyişikliyi YOXDUR.

Köhnə tək ``models.py`` iki məntiqi modula bölünüb; bütün ictimai adlar burada
re-eksport olunur, ona görə ``from apps.registrar.models import X`` toxunulmaz
işləyir (migrasiyalar da dəyişməz qalır).
"""

from .absence_credit import AbsenceCredit
from .academic import (
    AcademicStatus,
    CourseOffering,
    DegreeLevel,
    Enrollment,
    EnrollmentKind,
    GroupElectiveChoice,
    Program,
    ScheduleSlot,
    SlotKind,
    StudentAcademicRecord,
    Subject,
    WeekType,
)
from .admission_meta import (
    AdmissionChannel,
    AdmissionRecordFields,
    AdmissionStatus,
    AdmissionTour,
    FundingType,
    InstructionLanguage,
)
from .at_risk_notice import AtRiskNotice
from .corrections import (
    ComponentScoreCorrection,
    CorrectionField,
    CorrectionReason,
    CorrectionReversal,
    CourseWorkCorrection,
    JournalCorrection,
    LessonCorrection,
    SelfWorkCorrection,
)
from .curriculum import Curriculum, CurriculumSubject
from .curriculum_meta import AssessmentForm, PlanStatus
from .exam_score_entry import (
    EVIDENCE_EXTENSIONS,
    ExamAssessment,
    ExamScoreEntry,
    ExamScoreEntryKind,
    ExamScoreSheet,
    ExamScoreSheetKind,
    ExamScoreSheetSource,
    exam_score_evidence_path,
    exam_score_sheet_path,
)
from .external_recognition import RECOGNITION_DOCUMENT_PREFIX, ExternalCreditRecognition, RecognitionProgram
from .grading import (
    ApprovalStatus,
    AssessmentComponent,
    AssessmentScheme,
    AttendanceStatus,
    ComponentKind,
    ComponentScore,
    CourseWork,
    CriterionScore,
    FinalGrade,
    Lesson,
    LessonKind,
    LessonMark,
    ResitReason,
    ResitRecord,
    ResitStatus,
    Rubric,
    RubricCriterion,
    SelfWorkMark,
    SelfWorkTopic,
)
from .guest_document import GUEST_DOCUMENT_EXTENSIONS, GuestRosterDocument, guest_document_path
from .handover import TeachingHandover
from .journal_close_notice import (
    JournalCloseNotice,
    JournalCloseScope,
)
from .journal_hygiene import HYGIENE_REASON_MIN_LENGTH, HygieneCategory, JournalHygieneDecision
from .journal_removal import REMOVAL_NOTE_MAX_LENGTH, JournalRemoval, RemovalAction, RemovalReason
from .journal_share import JournalShare, JournalShareSource
from .journal_unwritten_cell import JournalUnwrittenCell, UnwrittenKind, UnwrittenResolution
from .kollokvium_window import (
    KOLLOKVIUM_WINDOW_COUNT,
    KollokviumExtraGrant,
    KollokviumWindow,
)
from .lab_group import LAB_GROUP_NAME_MAX_LENGTH, LabGroup
from .language_cohort import LanguageLevelCohort, LanguageLevelPlacement
from .legacy_excuse import (
    LEGACY_EXCUSE_EXTENSIONS,
    LegacyExcuseDocument,
    LegacyExcuseMappingStatus,
)
from .legacy_grade import (
    LegacyGradeArtifact,
    LegacyGradeArtifactKind,
    LegacyGradeEvidenceKind,
    LegacyGradeFact,
    LegacyGradeMappingStatus,
    LegacyGradeReview,
    LegacyGradeReviewDecision,
)
from .movement import (
    MOVEMENT_DOCUMENT_EXTENSIONS,
    MOVEMENT_REASON_MIN_LENGTH,
    MovementKind,
    StudentMovement,
    movement_document_path,
)
from .offering_format import CourseFormat
from .passive_hours import PassiveHour
from .records_correction_entry import RecordsCorrectionCell, RecordsCorrectionEntry
from .retake import ACTIVE_STATUSES as RETAKE_ACTIVE_STATUSES
from .retake import CONSUMED_STATUSES as RETAKE_CONSUMED_STATUSES
from .retake import RetakeApplication, RetakeKind, RetakeRefundState, RetakeResultSource, RetakeStatus
from .retake_admin import RetakeTuition, RetakeWindow
from .retake_log import (
    ExamChanceGrant,
    ExamChanceReason,
    RetakeActorRole,
    RetakeApplicationEvent,
    RetakeEventAction,
    RetakeReceipt,
)
from .seminar_group import SeminarGroup
from .subgroup_placement import SubgroupPlacementEvent, SubgroupPlacementKind
from .transfer_evidence import GroupTransferEvidence

__all__ = [
    "AtRiskNotice",
    "LanguageLevelCohort",
    "LanguageLevelPlacement",
    "AbsenceCredit",
    "CourseFormat",
    "AcademicStatus",
    "ApprovalStatus",
    "AssessmentComponent",
    "AssessmentScheme",
    "AttendanceStatus",
    "ComponentKind",
    "ComponentScore",
    "CorrectionField",
    "CorrectionReason",
    "CourseWork",
    "CriterionScore",
    "CourseOffering",
    "JournalCloseNotice",
    "JournalCloseScope",
    "JournalCorrection",
    "LessonCorrection",
    "SelfWorkCorrection",
    "CourseWorkCorrection",
    "ComponentScoreCorrection",
    "CorrectionReversal",
    "AssessmentForm",
    "Curriculum",
    "CurriculumSubject",
    "DegreeLevel",
    "Enrollment",
    "EnrollmentKind",
    "EVIDENCE_EXTENSIONS",
    "ExamAssessment",
    "ExamScoreEntry",
    "RecordsCorrectionCell",
    "RecordsCorrectionEntry",
    "ExamScoreEntryKind",
    "ExamScoreSheetKind",
    "ExamScoreSheet",
    "ExamScoreSheetSource",
    "exam_score_evidence_path",
    "exam_score_sheet_path",
    "FinalGrade",
    "GroupElectiveChoice",
    "GroupTransferEvidence",
    "KOLLOKVIUM_WINDOW_COUNT",
    "KollokviumExtraGrant",
    "KollokviumWindow",
    "Lesson",
    "LessonKind",
    "LessonMark",
    "LEGACY_EXCUSE_EXTENSIONS",
    "LegacyExcuseDocument",
    "LegacyExcuseMappingStatus",
    "LegacyGradeArtifact",
    "LegacyGradeArtifactKind",
    "LegacyGradeEvidenceKind",
    "LegacyGradeFact",
    "LegacyGradeMappingStatus",
    "LegacyGradeReview",
    "LegacyGradeReviewDecision",
    "AdmissionRecordFields",
    "FundingType",
    "AdmissionChannel",
    "AdmissionStatus",
    "AdmissionTour",
    "InstructionLanguage",
    "MOVEMENT_DOCUMENT_EXTENSIONS",
    "GUEST_DOCUMENT_EXTENSIONS",
    "GuestRosterDocument",
    "guest_document_path",
    "SubgroupPlacementEvent",
    "SubgroupPlacementKind",
    "MOVEMENT_REASON_MIN_LENGTH",
    "MovementKind",
    "movement_document_path",
    "PlanStatus",
    "Program",
    "ResitReason",
    "ResitRecord",
    "ResitStatus",
    "RETAKE_ACTIVE_STATUSES",
    "RETAKE_CONSUMED_STATUSES",
    "RetakeActorRole",
    "RetakeApplication",
    "RetakeApplicationEvent",
    "RetakeEventAction",
    "RetakeKind",
    "RetakeReceipt",
    "RetakeRefundState",
    "RetakeResultSource",
    "RetakeStatus",
    "RetakeTuition",
    "RetakeWindow",
    "ExamChanceGrant",
    "ExternalCreditRecognition",
    "RECOGNITION_DOCUMENT_PREFIX",
    "RecognitionProgram",
    "ExamChanceReason",
    "Rubric",
    "RubricCriterion",
    "ScheduleSlot",
    "SelfWorkMark",
    "SelfWorkTopic",
    "TeachingHandover",
    "HYGIENE_REASON_MIN_LENGTH",
    "HygieneCategory",
    "JournalHygieneDecision",
    "JournalRemoval",
    "REMOVAL_NOTE_MAX_LENGTH",
    "RemovalAction",
    "RemovalReason",
    "JournalShare",
    "JournalUnwrittenCell",
    "UnwrittenKind",
    "UnwrittenResolution",
    "JournalShareSource",
    "LAB_GROUP_NAME_MAX_LENGTH",
    "LabGroup",
    "PassiveHour",
    "SeminarGroup",
    "SlotKind",
    "StudentAcademicRecord",
    "StudentMovement",
    "Subject",
    "WeekType",
]
