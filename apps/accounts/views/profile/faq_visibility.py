"""Keep the same operation-level audience for lists, chapter links and media."""

from .faq_tours import tour_catalog

GENERAL = "@general"


_EXTERNAL_FLAGS = {
    "external-language": "can_view_language_cohorts",
    "external-rooms": "faq_supervise_rooms",
    "external-seals": "can_manage_document_seals",
}


def required_capabilities(guide):
    if not guide:
        return set()
    flags = set(guide.flags)
    if guide.key.startswith("tour-"):
        role = guide.key.removeprefix("tour-").replace("-", "_")
        tour = tour_catalog().get(role, {})
        flags.update(tour.get("required_flags", ()))
        flags.update(_EXTERNAL_FLAGS[name] for name in tour.get("sections", ()) if name in _EXTERNAL_FLAGS)
    return flags


def guide_allowed(guide, sections, capabilities):
    if guide.section and guide.section not in sections:
        return False
    if not all(capabilities.get(flag) for flag in guide.flags):
        return False
    if not guide.key.startswith("tour-"):
        return True
    # The role film is the cabinet introduction every member of the role must watch
    # (owner, 2026-12-21). It shows only synthetic demo data, so membership plus the
    # recorded privileged actions decide; a missing everyday menu item (a dean who
    # does not teach, a switched-off module) must not hide the whole film.
    role = guide.key.removeprefix("tour-").replace("-", "_")
    tour = tour_catalog().get(role)
    if not tour or not {"dashboard", "faq"} <= set(sections):
        return False
    from apps.accounts.cabinet_film import FILM_ROLES

    if role in FILM_ROLES:
        # The new role film is the same one the mandatory video page shows to every
        # member (owner, 2026-12-22: a student saw the old clips here instead). Flags
        # recorded while filming (an appealable exam, an assignment) are situational,
        # so membership alone (``tour_member_<role>`` in ``guide.flags``) decides.
        return True
    for name in tour["sections"]:
        flag = _EXTERNAL_FLAGS.get(name)
        if flag and not capabilities.get(flag):
            return False
    return all(capabilities.get(flag) for flag in tour.get("required_flags", ()))


def upload_allowed(record, original, sections, capabilities, builtin_by_key):
    operations = record.required_guides
    if not operations:
        # Pre-existing custom uploads remain editable until classified.
        return original is not None
    if operations == [GENERAL]:
        return True
    if not isinstance(operations, list):
        return False
    for key in operations:
        guide = builtin_by_key.get(key) if isinstance(key, str) else None
        if not guide or not guide_allowed(guide, sections, capabilities):
            return False
    return True
