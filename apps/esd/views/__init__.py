from .author.endpoints import (
    attachment_add,
    attachment_remove,
    document_create,
    document_submit,
    document_update,
    main_file_upload,
    route_set,
)
from .participant.endpoints import step_decide, step_reassign, step_sign_prepare
from .registrar.endpoints import (
    digest_view,
    document_cancel,
    document_close,
    document_register,
    document_seal,
    document_verify,
)
from .shared.downloads import attachment_download, signed_download, version_download, version_signatures
from .shared.endpoints import document_list, document_view, kind_list, people_search, search_remember

__all__ = [
    "attachment_add",
    "attachment_download",
    "attachment_remove",
    "digest_view",
    "document_cancel",
    "document_close",
    "document_create",
    "document_list",
    "document_register",
    "document_seal",
    "document_submit",
    "document_update",
    "document_verify",
    "document_view",
    "kind_list",
    "main_file_upload",
    "people_search",
    "search_remember",
    "route_set",
    "signed_download",
    "step_decide",
    "step_reassign",
    "step_sign_prepare",
    "version_download",
    "version_signatures",
]
