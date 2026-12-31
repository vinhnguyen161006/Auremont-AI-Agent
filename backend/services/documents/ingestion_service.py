import hashlib
import json
import logging
import uuid
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from io import BytesIO
from pathlib import PurePath
from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.core.enums import (
    ConflictStatus,
    DocumentBlockReason,
    DocumentCategory,
    DocumentReviewStatus,
    DocumentStatus,
    LegalStatus,
)
from backend.core.gemini_client import embed_documents, is_gemini_quota_error
from backend.core.minio_client import ensure_bucket, get_minio_client
from backend.core.sparse_embedding import SparseEmbeddingError, embed_documents_sparse
from backend.models.document import (
    Document,
    document_categories,
    document_has_category,
)
from backend.models.project import Project
from backend.repositories.conflict_flag import create_conflict
from backend.repositories.document import (
    get_document,
    is_document_eligible_after_classification_approval,
    list_completed_siblings,
    update_document_classification_suggestion,
    update_document_status,
    update_document_storage_path,
)
from backend.services.documents import conflict_rules
from backend.services.documents.chunking_service import chunk_sections, chunk_sections_by_classification
from backend.services.documents.document_classification_service import (
    DocumentClassificationError,
    classify_document,
)
from backend.services.documents.document_conflict_service import (
    DocumentConflictAssessmentError,
    SemanticConflictAssessment,
    assess_semantic_conflict,
)
from backend.services.documents.document_security_service import SecurityFinding, scan_document_sections
from backend.services.documents.parser_service import ParsedSection, parse_document
from backend.services.documents.project_scope_service import (
    classification_project_catalog,
    resolve_classified_project,
)
from backend.services.documents.vector_store_service import (
    delete_document_vectors,
    index_document_chunks,
    sync_document_vector_metadata,
    update_document_vector_metadata,
)
from backend.utils.time import utcnow

logger = logging.getLogger(__name__)


class PromptInjectionError(ValueError):
    """The document contains instructions attempting to manipulate the AI."""

    def __init__(self, findings: tuple[SecurityFinding, ...]):
        super().__init__("Potential prompt-injection content detected.")
        self.findings = findings


class DocumentIngestionError(RuntimeError):
    """Failure while parsing, storing, embedding or indexing a document."""


class DocumentStateConflictError(DocumentIngestionError):
    """The document's current state does not allow this change. Trying again will not help."""


AI_SERVICE_QUOTA_PUBLIC_MESSAGE = (
    "Dịch vụ AI tạm thời đã đạt giới hạn sử dụng. Tài liệu đang được cách ly khỏi "
    "kết quả trả lời. Vui lòng thử lại sau; nếu lỗi tiếp diễn, hãy kiểm tra hạn mức dịch vụ AI."
)


class DocumentAIQuotaExceededError(DocumentIngestionError):
    """A safe, retryable document failure caused by upstream AI quota exhaustion."""

    def __init__(self) -> None:
        super().__init__(AI_SERVICE_QUOTA_PUBLIC_MESSAGE)


@dataclass(frozen=True)
class ConflictScanOutcome:
    """The two materially different reasons a new document must stay quarantined."""

    conflict_ids: tuple[int, ...] = ()
    duplicate_document_ids: tuple[int, ...] = ()


@dataclass(frozen=True)
class PreparedSemanticConflict:
    """A source-and-metadata-bound verdict computed before the DB scope lock."""

    sibling_id: int
    current_analysis_hash: str
    sibling_analysis_hash: str
    assessment: SemanticConflictAssessment | None


class SemanticConflictPreparationStaleError(DocumentIngestionError):
    """The locked comparison set differs from the one assessed outside the lock."""


SEMANTIC_CONFLICT_ANALYSIS_VERSION = "hybrid-semantic-v2-grounded"


@dataclass(frozen=True)
class _VectorMetadata:
    """The retrieval-visible state to publish to Qdrant once MySQL is authoritative.

    Captured before `db.commit()` because committing expires the ORM attributes, and a
    dataclass rather than a dict so each field still type-checks against the parameter it
    is passed to.
    """

    review_status: str
    legal_status: str
    category: str
    categories: list[str]
    visibility: str
    is_current: bool


def sanitize_and_scan(raw_text: str) -> str:
    """Compatibility wrapper for legacy raw-text ingestion."""
    scan = scan_document_sections([ParsedSection(text=raw_text, page=None)])
    if not scan.sections:
        raise DocumentIngestionError("Document contains no text.")
    if scan.should_block():
        raise PromptInjectionError(scan.findings)
    return scan.text


def ingest_uploaded_document(
    db: Session,
    *,
    document: Document,
    filename: str,
    file_bytes: bytes,
    content_type: str | None,
) -> Document:
    """The complete flow for an uploaded PDF/DOCX file.

    The Document row must exist in the DB first, because document.id is what makes the
    MinIO object key and the Qdrant point IDs stable.
    """
    vector_write_attempted = False
    try:
        update_document_status(db, document.id, DocumentStatus.PROCESSING)

        security_scan = scan_document_sections(parse_document(filename, file_bytes))
        sections = list(security_scan.sections)
        if not sections:
            raise DocumentIngestionError("Document contains no text.")
        if security_scan.should_block():
            raise PromptInjectionError(security_scan.findings)
        raw_text = security_scan.text

        classification_units = chunk_sections(sections, document_category=None)
        content_units = [
            {
                "section_index": unit.index,
                "page": unit.page,
                "content_type": unit.content_type,
                "content": unit.text,
            }
            for unit in classification_units
        ]

        project_catalog = classification_project_catalog(db)
        classification = classify_document(
            filename,
            raw_text,
            project_catalog=project_catalog,
            content_units=content_units,
        )
        project_resolution = resolve_classified_project(
            selected_project_id=document.project_id,
            suggested_project_id=classification.project_id,
            subdivision_names=classification.subdivision_names,
            catalog=project_catalog,
        )
        classification = classification.model_copy(
            update={
                "project_id": project_resolution.project_id,
                "requires_admin_review": (
                    classification.requires_admin_review or project_resolution.requires_admin_review
                ),
                "reason": (
                    f"{classification.reason} {project_resolution.note}".strip()
                    if project_resolution.note
                    else classification.reason
                ),
            }
        )
        auto_approve = (
            not settings.classification_require_admin_approval_before_indexing
            and classification.category != DocumentCategory.OTHER
            and not classification.requires_admin_review
            and classification.confidence >= settings.classification_auto_approve_threshold
        )
        document = update_document_classification_suggestion(
            db,
            document_id=document.id,
            classification=classification,
            auto_approve=auto_approve,
        )
        document.block_reason = None
        document.security_findings = [finding.as_dict() for finding in security_scan.findings]

        if not auto_approve:
            logger.info(
                "Document classification is waiting for Admin review.",
                extra={
                    "event": "document.classification.review_required",
                    "document_id": document.id,
                    "confidence": classification.confidence,
                    "threshold": settings.classification_auto_approve_threshold,
                    "model_requested_review": classification.requires_admin_review,
                },
            )

        object_key = _store_original_file(
            document_id=document.id,
            filename=filename,
            file_bytes=file_bytes,
            content_type=content_type,
        )
        update_document_storage_path(db, document.id, object_key)

        if not auto_approve:
            document.status = DocumentStatus.COMPLETED
            document.is_current = False
            db.commit()
            db.refresh(document)
            return document

        chunks = chunk_sections_by_classification(
            sections,
            primary_category=document.category,
            section_classifications=document.section_classifications,
        )
        if not chunks:
            raise DocumentIngestionError("No chunks were produced.")

        vector_write_attempted = True
        _embed_and_index(document, chunks, is_current=False)

        semantic_assessments = prepare_semantic_conflict_assessments(db, document, raw_text=raw_text)

        with _conflict_scope_lock(db, document):
            scan = scan_conflicts_for(
                db,
                document,
                raw_text=raw_text,
                semantic_assessments=semantic_assessments,
                commit=False,
            )
            has_duplicate = bool(scan.duplicate_document_ids)
            document.is_current = (
                not scan.conflict_ids
                and not has_duplicate
                and document.review_status == DocumentReviewStatus.APPROVED
                and document.legal_status
                not in {
                    LegalStatus.NOT_YET_EFFECTIVE,
                    LegalStatus.EXPIRED,
                    LegalStatus.REPEALED,
                    LegalStatus.REPLACED,
                }
            )

            if has_duplicate:
                _block_as_duplicate(document, scan.duplicate_document_ids, reviewed_by=None)
            else:
                document.block_reason = None
                document.status = DocumentStatus.COMPLETED
            document_id = document.id
            final_vector_metadata = _VectorMetadata(
                review_status=document.review_status,
                legal_status=document.legal_status,
                category=document.category,
                categories=document_categories(document),
                visibility=document.visibility,
                is_current=document.is_current,
            )
            db.commit()

            if final_vector_metadata.is_current or has_duplicate:
                try:
                    update_document_vector_metadata(
                        document_id,
                        review_status=final_vector_metadata.review_status,
                        legal_status=final_vector_metadata.legal_status,
                        category=final_vector_metadata.category,
                        categories=final_vector_metadata.categories,
                        visibility=final_vector_metadata.visibility,
                        is_current=final_vector_metadata.is_current,
                    )
                except Exception:
                    logger.exception(
                        "Final vector metadata sync is pending for document %s.",
                        document_id,
                        extra={
                            "event": "document.vector_metadata.sync_pending",
                            "document_id": document_id,
                        },
                    )

        return document

    except PromptInjectionError as exc:
        db.rollback()
        document.is_current = False
        document.status = DocumentStatus.BLOCKED
        document.block_reason = DocumentBlockReason.PROMPT_INJECTION
        document.security_findings = [finding.as_dict() for finding in exc.findings]
        db.commit()
        raise

    except Exception as exc:
        db.rollback()
        document.is_current = False
        db.commit()
        failed = update_document_status(db, document.id, DocumentStatus.FAILED)

        if vector_write_attempted:
            try:
                sync_document_vector_metadata(failed, is_current=False)
            except Exception:  # pragma: no cover - best-effort safety cleanup
                logger.exception(
                    "Could not quarantine vectors for failed document %s.",
                    failed.id,
                    extra={"event": "document.vector_quarantine.failed", "document_id": failed.id},
                )

        if isinstance(exc, DocumentAIQuotaExceededError):
            raise

        if is_gemini_quota_error(exc):
            raise DocumentAIQuotaExceededError() from exc

        if isinstance(exc, DocumentIngestionError):
            raise

        if isinstance(exc, DocumentClassificationError):
            raise DocumentIngestionError(f"Could not classify document {document.id} with the LLM.") from exc

        raise DocumentIngestionError(f"Could not ingest document {document.id}.") from exc


def _block_as_duplicate(document: Document, duplicate_ids: Sequence[int], *, reviewed_by: int | None) -> None:
    """Retire a document whose content already exists, recording which documents it repeats.

    `block_reason` is what the Admin list uses to label the block "Trùng tài liệu" rather
    than as an unexplained block, so every path that finds a duplicate must set it.
    """
    document.review_status = DocumentReviewStatus.REJECTED
    document.reviewed_by = reviewed_by
    document.reviewed_at = utcnow()
    document.status = DocumentStatus.BLOCKED
    document.block_reason = DocumentBlockReason.DUPLICATE_CONTENT
    document.is_current = False
    listed = ", ".join(str(document_id) for document_id in duplicate_ids)
    document.classification_reason = (
        f"{document.classification_reason or ''} Exact duplicate of document(s): {listed}."
    ).strip()


def _embed_and_index(document: Document, chunks: list, *, is_current: bool | None = None) -> None:
    """Embed chunks on both channels and write them to Qdrant.

    Shared by first ingestion and re-indexing so the two can never drift into producing
    differently-shaped points. First ingestion passes `is_current=False` to keep the new
    vectors quarantined until the conflict scan clears them.
    """
    vectors: list[list[float]] = []
    batch_size = 32

    for start in range(0, len(chunks), batch_size):
        batch = chunks[start : start + batch_size]
        vectors.extend(
            embed_documents(
                [chunk.text for chunk in batch],
                title=document.title,
            )
        )

    try:
        sparse_vectors = embed_documents_sparse([chunk.text for chunk in chunks])
    except SparseEmbeddingError as exc:
        raise DocumentIngestionError("Could not compute BM25 sparse vectors.") from exc

    index_document_chunks(
        document_id=document.id,
        title=document.title,
        project_id=document.project_id,
        visibility=document.visibility,
        chunks=chunks,
        vectors=vectors,
        sparse_vectors=sparse_vectors,
        category=document.category,
        categories=document_categories(document),
        review_status=document.review_status,
        legal_status=document.legal_status,
        is_current=document.is_current if is_current is None else is_current,
    )


def reindex_document(db: Session, *, document_id: int) -> Document:
    """Re-embed and re-index a document that is already stored, from its original file.

    Exists for schema and model migrations: enabling hybrid retrieval changed the shape
    of a Qdrant point, and every document ingested before that has to be rewritten to
    carry a sparse vector.

    Deliberately skips the prompt-injection scan, classification and conflict flagging —
    all three ran at upload and none depends on the embedding. Old vectors are removed
    first so a document whose chunk count shrank leaves nothing orphaned behind.
    """
    document = get_document(db, document_id)
    if document is None:
        raise DocumentIngestionError(f"Document {document_id} does not exist.")

    if not document.file_path:
        raise DocumentStateConflictError(f"Document {document_id} has no stored original file to re-index.")

    try:
        file_bytes = _read_original_file(document.file_path)
        sections = parse_document(document.title, file_bytes)

        chunks = chunk_sections_by_classification(
            sections,
            primary_category=document.category,
            section_classifications=document.section_classifications,
        )
        if not chunks:
            raise DocumentIngestionError("No chunks were produced.")

        delete_document_vectors(document.id)
        _embed_and_index(document, chunks)
    except DocumentAIQuotaExceededError:
        raise
    except DocumentIngestionError:
        raise
    except Exception as exc:
        if is_gemini_quota_error(exc):
            raise DocumentAIQuotaExceededError() from exc
        raise DocumentIngestionError(f"Could not re-index document {document_id}.") from exc

    logger.info(
        "Re-indexed document %s.",
        document.id,
        extra={"event": "document.reindex.success", "document_id": document.id, "chunk_count": len(chunks)},
    )
    return document


def reclassify_document(
    db: Session,
    *,
    document_id: int,
    category: str,
    reviewed_by: int,
    metadata_updates: dict[str, object] | None = None,
) -> Document:
    """Safely correct classification and conflict-scope metadata.

    A plain UPDATE can't do this: category drives how `chunk_sections` splits the document,
    how `scan_conflicts_for` compares it, and what retrieval filters on — a bare label
    change would leave old chunks answering under the new category. Project changes also
    need a re-index since `project_id` lives in every Qdrant payload.

    Fail-closed throughout: the document stops being retrievable before anything changes,
    and only becomes retrievable again once new chunks and a fresh conflict scan both
    succeed.
    """
    document = get_document(db, document_id, for_update=True)
    if document is None:
        raise DocumentIngestionError(f"Document {document_id} does not exist.")
    if document.status != DocumentStatus.COMPLETED:
        raise DocumentStateConflictError(
            f"Document {document_id} is not ready to be reclassified (status={document.status})."
        )
    if not document.file_path:
        raise DocumentStateConflictError(f"Document {document_id} has no stored original file to re-index.")

    was_pending_review = document.review_status == DocumentReviewStatus.PENDING
    previous_category = document.category
    previous_project_id = document.project_id
    updates = dict(metadata_updates or {})
    allowed_fields = {
        "project_id",
        "subcategory",
        "subdivision_names",
        "building_codes",
        "unit_types",
        "applicable_area",
        "document_summary",
        "version_label",
        "issued_date",
        "effective_date",
        "expiry_date",
        "applicable_period",
        "legal_document_type",
        "legal_document_number",
        "legal_issuer",
        "legal_domain",
        "legal_status",
        "categories",
        "section_classifications",
    }
    unexpected_fields = set(updates) - allowed_fields
    if unexpected_fields:
        raise DocumentIngestionError(
            "Unsupported controlled metadata correction fields: " + ", ".join(sorted(unexpected_fields)) + "."
        )

    target_project_id = updates.get("project_id", document.project_id)
    if target_project_id is not None and not isinstance(target_project_id, str):
        raise DocumentIngestionError("project_id must be a project catalogue id or null.")
    if target_project_id and db.get(Project, target_project_id) is None:
        raise DocumentStateConflictError(f"project_id '{target_project_id}' does not exist in the project catalogue.")

    raw_section_classifications = updates.get(
        "section_classifications",
        document.section_classifications or [],
    )
    target_section_classifications: list[dict[str, Any]] = (
        [item for item in raw_section_classifications if isinstance(item, dict)]
        if isinstance(raw_section_classifications, list)
        else []
    )
    section_categories = [str(item.get("category")) for item in target_section_classifications if item.get("category")]
    category_changed = category != document.category
    raw_categories = updates.get("categories")
    if "categories" in updates:
        target_categories = [str(value) for value in raw_categories] if isinstance(raw_categories, list) else []
    elif category_changed:
        target_categories = [str(category), *section_categories]
    else:
        target_categories = document_categories(document)
    target_categories = list(dict.fromkeys([str(category), *target_categories, *section_categories]))
    if "categories" in updates or category_changed or "section_classifications" in updates:
        updates["categories"] = target_categories
    categories_changed = target_categories != document_categories(document)
    section_categories_changed = target_section_classifications != (document.section_classifications or [])
    project_changed = target_project_id != document.project_id
    changed_fields = {field_name for field_name, value in updates.items() if value != getattr(document, field_name)}
    if not category_changed and not changed_fields and not was_pending_review:
        raise DocumentIngestionError(
            f"Document {document_id} is already categorised as {category} and has no metadata corrections."
        )
    if was_pending_review and category == DocumentCategory.OTHER:
        raise DocumentStateConflictError(
            "A document classified as 'other' cannot be approved for AI retrieval. "
            "Choose a supported business category or remove the document."
        )

    requires_reindex = (
        was_pending_review or category_changed or categories_changed or section_categories_changed or project_changed
    )
    previous_update_values = {field_name: getattr(document, field_name) for field_name in updates}

    if not was_pending_review:
        update_document_vector_metadata(
            document.id,
            review_status=document.review_status,
            legal_status=document.legal_status,
            category=previous_category,
            categories=document_categories(document),
            visibility=document.visibility,
            is_current=False,
        )
    document.is_current = False
    db.commit()

    chunks: list = []
    try:
        if requires_reindex:
            file_bytes = _read_original_file(document.file_path)
            sections = parse_document(document.title, file_bytes)
            chunks = chunk_sections_by_classification(
                sections,
                primary_category=category,
                section_classifications=target_section_classifications,
            )
            if not chunks:
                raise DocumentIngestionError("No chunks were produced for the corrected classification.")
            section_texts = [
                section.text if isinstance(section, ParsedSection) else str(section) for section in sections
            ]
            comparison_text = sanitize_and_scan("\n\n".join(value for value in section_texts if value.strip()))
        elif settings.semantic_conflict_detection_enabled:
            comparison_text = _read_original_text(document)
        else:
            comparison_text = None

        comparison_document = _comparison_document_with_updates(
            document,
            category=category,
            updates=updates,
        )
        semantic_assessments = prepare_semantic_conflict_assessments(
            db,
            comparison_document,
            raw_text=comparison_text,
        )

        with _conflict_scope_lock(db, document, scope=(target_project_id, str(category))):
            refreshed = get_document(db, document_id, for_update=True)
            if refreshed is None:  # pragma: no cover - deletion also requires this row lock
                raise DocumentIngestionError(f"Document {document_id} no longer exists.")
            if refreshed.status != DocumentStatus.COMPLETED:
                raise DocumentStateConflictError(
                    f"Document {document_id} is no longer ready to be corrected (status={refreshed.status})."
                )
            if was_pending_review and refreshed.review_status != DocumentReviewStatus.PENDING:
                raise DocumentStateConflictError(
                    f"Document {document_id} was reviewed while this approval was running; reload it and retry."
                )
            if (
                refreshed.category != previous_category
                or refreshed.project_id != previous_project_id
                or any(
                    getattr(refreshed, field_name) != previous_value
                    for field_name, previous_value in previous_update_values.items()
                )
            ):
                raise DocumentStateConflictError(
                    f"Document {document_id} changed while the correction was running; reload it and retry."
                )

            document = refreshed
            document.category = category
            for field_name, value in updates.items():
                setattr(document, field_name, value)
            document.review_status = DocumentReviewStatus.APPROVED
            document.reviewed_by = reviewed_by
            document.reviewed_at = utcnow()
            db.flush()

            if requires_reindex:
                delete_document_vectors(document.id)
                _embed_and_index(document, chunks, is_current=False)

            scan = scan_conflicts_for(
                db,
                document,
                raw_text=comparison_text,
                semantic_assessments=semantic_assessments,
                commit=False,
            )
            has_duplicate = bool(scan.duplicate_document_ids)
            if has_duplicate:
                _block_as_duplicate(document, scan.duplicate_document_ids, reviewed_by=reviewed_by)
            else:
                document.is_current = (
                    not scan.conflict_ids
                    and category != DocumentCategory.OTHER
                    and is_document_eligible_after_classification_approval(db, document)
                )
            db.commit()

            refreshed = get_document(db, document_id, for_update=True)
            if refreshed is None:  # pragma: no cover - deletion also requires this row lock
                raise DocumentIngestionError(f"Document {document_id} no longer exists.")
            document = refreshed
            publication_current = bool(
                document.is_current
                and document.status == DocumentStatus.COMPLETED
                and document.review_status == DocumentReviewStatus.APPROVED
                and document.category != DocumentCategory.OTHER
                and is_document_eligible_after_classification_approval(db, document)
            )
            if document.is_current != publication_current:
                document.is_current = publication_current
                db.flush()
            sync_document_vector_metadata(document, is_current=publication_current)
            db.commit()
    except Exception as exc:
        db.rollback()
        if was_pending_review and requires_reindex:
            try:
                persisted = get_document(db, document_id)
                if persisted is not None:
                    if persisted.is_current:
                        persisted.is_current = False
                        db.commit()
                        db.refresh(persisted)
                    sync_document_vector_metadata(persisted, is_current=False)
            except Exception:  # pragma: no cover - best-effort cross-store reconciliation
                logger.exception(
                    "Could not reassert pending vector quarantine for document %s.",
                    document_id,
                    extra={
                        "event": "document.approval.vector_quarantine.failed",
                        "document_id": document_id,
                    },
                )
        logger.exception(
            "Reclassifying document %s failed; it stays quarantined.",
            document_id,
            extra={
                "event": "document.reclassify.failed",
                "document_id": document_id,
                "from_category": previous_category,
                "to_category": category,
                "from_project_id": previous_project_id,
                "to_project_id": target_project_id,
            },
        )
        if isinstance(exc, DocumentAIQuotaExceededError):
            raise
        if is_gemini_quota_error(exc):
            raise DocumentAIQuotaExceededError() from exc
        if isinstance(exc, DocumentIngestionError):
            raise
        raise DocumentIngestionError(f"Could not reclassify document {document_id}.") from exc

    logger.info(
        "Reclassified document %s.",
        document_id,
        extra={
            "event": "document.reclassify.success",
            "document_id": document_id,
            "from_category": previous_category,
            "to_category": category,
            "from_project_id": previous_project_id,
            "to_project_id": target_project_id,
            "chunk_count": len(chunks),
            "is_current": document.is_current,
        },
    )
    db.refresh(document)
    return document


def _read_original_file(object_key: str) -> bytes:
    """Fetch a stored original back out of MinIO."""
    response = None
    try:
        response = get_minio_client().get_object(
            bucket_name=settings.minio_bucket_documents,
            object_name=object_key,
        )
        return response.read()
    except Exception as exc:
        raise DocumentIngestionError("Could not read the original file from MinIO.") from exc
    finally:
        if response is not None:
            response.close()
            response.release_conn()


def prepare_semantic_conflict_assessments(
    db: Session,
    document: Document,
    *,
    raw_text: str | None = None,
) -> dict[int, PreparedSemanticConflict]:
    """Run bounded semantic comparisons before the conflict-scope DB lock."""

    if not settings.semantic_conflict_detection_enabled:
        return {}

    current_text = raw_text if raw_text is not None else _read_original_text(document)
    current_content_key = conflict_rules.content_key(current_text)
    if not current_content_key:
        raise DocumentIngestionError(f"Document {document.id} has no comparable parsed content.")
    current_analysis_hash = _semantic_analysis_hash(document, current_content_key)

    prepared: dict[int, PreparedSemanticConflict] = {}
    remaining = settings.semantic_conflict_max_candidates
    for sibling in list_completed_siblings(db, document.project_id, exclude_id=document.id):
        if not conflict_rules.is_semantic_scope_candidate(document, sibling):
            continue

        sibling_text = _read_original_text(sibling)
        sibling_content_key = conflict_rules.content_key(sibling_text)
        if not sibling_content_key:
            raise DocumentIngestionError(
                f"Cannot verify conflicts because completed document {sibling.id} has no parsed source content."
            )
        if current_content_key == sibling_content_key or (
            conflict_rules.meaningful_content_key(current_text) == conflict_rules.meaningful_content_key(sibling_text)
        ):
            continue
        if conflict_rules.has_deterministic_conflict(
            document, sibling, current_text=current_text, sibling_text=sibling_text
        ):
            continue

        if remaining <= 0:
            message = (
                f"Semantic conflict candidate limit was exceeded for document {document.id}; "
                "the document cannot be published without assessing every relevant sibling."
            )
            if settings.semantic_conflict_fail_closed:
                raise DocumentIngestionError(message)
            logger.warning(
                message,
                extra={
                    "event": "document.conflict.semantic.candidate_limit_exceeded",
                    "document_id": document.id,
                    "candidate_limit": settings.semantic_conflict_max_candidates,
                },
            )
            break

        try:
            assessment = assess_semantic_conflict(
                sibling,
                sibling_text,
                document,
                current_text,
                facts_a=sibling.conflict_facts,
                facts_b=document.conflict_facts,
            )
        except DocumentConflictAssessmentError as exc:
            if settings.semantic_conflict_fail_closed:
                raise DocumentIngestionError(
                    f"Could not complete semantic conflict analysis for document {document.id}."
                ) from exc
            logger.warning(
                "Semantic conflict analysis was skipped after an LLM failure.",
                extra={
                    "event": "document.conflict.semantic.skipped",
                    "document_id": document.id,
                    "sibling_id": sibling.id,
                },
            )
            assessment = None

        prepared[sibling.id] = PreparedSemanticConflict(
            sibling_id=sibling.id,
            current_analysis_hash=current_analysis_hash,
            sibling_analysis_hash=_semantic_analysis_hash(sibling, sibling_content_key),
            assessment=assessment,
        )
        if assessment is not None:
            logger.info(
                "Semantic conflict assessment completed.",
                extra={
                    "event": "document.conflict.semantic.completed",
                    "document_id": document.id,
                    "sibling_id": sibling.id,
                    "decision": assessment.decision,
                    "confidence": assessment.confidence,
                    "analysis_version": SEMANTIC_CONFLICT_ANALYSIS_VERSION,
                },
            )
        remaining -= 1

    return prepared


_COMPARISON_DOCUMENT_FIELDS = (
    "id",
    "title",
    "file_path",
    "project_id",
    "category",
    "categories",
    "section_classifications",
    "subcategory",
    "subdivision_names",
    "building_codes",
    "unit_types",
    "applicable_area",
    "version_label",
    "issued_date",
    "effective_date",
    "expiry_date",
    "applicable_period",
    "legal_document_number",
    "legal_status",
    "conflict_facts",
)


def _semantic_analysis_hash(document: Document, content_key: str) -> str:
    """Fingerprint every input that can change a semantic verdict.

    Conflict analysis happens before the project-wide advisory lock so the LLM never
    holds a database lock.  The locked scan must therefore reject not just changed file
    bytes, but also changed scope, effective dates and extracted conflict facts.
    """

    payload = {
        "content": content_key,
        "metadata": {
            field: getattr(document, field, None)
            for field in _COMPARISON_DOCUMENT_FIELDS
            if field not in {"id", "file_path"}
        },
    }
    encoded = json.dumps(
        payload,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def _comparison_document_with_updates(
    document: Document,
    *,
    category: str,
    updates: dict[str, object],
) -> Document:
    """Build a detached metadata view for pre-lock semantic assessment."""

    values = {field: getattr(document, field) for field in _COMPARISON_DOCUMENT_FIELDS}
    values["category"] = category
    values.update(updates)
    return Document(**values)


def flag_conflicts_for(
    db: Session,
    document: Document,
    *,
    raw_text: str | None = None,
    commit: bool = True,
) -> list[int]:
    """Compatibility wrapper returning only flags created/found by the scan."""
    semantic_assessments = prepare_semantic_conflict_assessments(db, document, raw_text=raw_text)
    return list(
        scan_conflicts_for(
            db,
            document,
            raw_text=raw_text,
            semantic_assessments=semantic_assessments,
            commit=commit,
        ).conflict_ids
    )


def scan_conflicts_for(
    db: Session,
    document: Document,
    *,
    raw_text: str | None = None,
    semantic_assessments: dict[int, PreparedSemanticConflict] | None = None,
    commit: bool = True,
) -> ConflictScanOutcome:
    """Apply deterministic rules plus precomputed, source-grounded LLM verdicts."""
    current_text = raw_text if raw_text is not None else _read_original_text(document)
    current_content_key = conflict_rules.content_key(current_text)
    if not current_content_key:
        raise DocumentIngestionError(f"Document {document.id} has no comparable parsed content.")
    current_analysis_hash = _semantic_analysis_hash(document, current_content_key)
    rule_candidates: list[
        tuple[
            Document,
            list[tuple[str, set[int], set[int]]],
            list[tuple[str, set[str], set[str]]],
        ]
    ] = []
    semantic_candidates: list[tuple[Document, SemanticConflictAssessment]] = []
    semantic_enabled = settings.semantic_conflict_detection_enabled
    prepared = semantic_assessments or {}
    semantic_candidate_count = 0

    for sibling in list_completed_siblings(db, document.project_id, exclude_id=document.id):
        rule_scope = document.project_id == sibling.project_id and conflict_rules.same_business_scope(document, sibling)
        semantic_scope = semantic_enabled and conflict_rules.is_semantic_scope_candidate(document, sibling)
        if not rule_scope and not semantic_scope:
            continue

        same_title = conflict_rules.title_key(sibling.title) == conflict_rules.title_key(document.title)
        same_identity = same_title or conflict_rules.shares_legal_identity(document, sibling)
        sibling_text = _read_original_text(sibling)
        sibling_content_key = conflict_rules.content_key(sibling_text)

        if not sibling_content_key:
            raise DocumentIngestionError(
                f"Cannot verify conflicts because completed document {sibling.id} has no parsed source content."
            )

        if current_content_key == sibling_content_key:
            return ConflictScanOutcome(duplicate_document_ids=(sibling.id,))
        if conflict_rules.meaningful_content_key(current_text) == conflict_rules.meaningful_content_key(sibling_text):
            return ConflictScanOutcome(duplicate_document_ids=(sibling.id,))

        price_differences: list[tuple[str, set[int], set[int]]] = []
        fact_differences: list[tuple[str, set[str], set[str]]] = []
        has_shared_price_scope = False
        if rule_scope:
            fact_differences = [
                *conflict_rules.business_fact_differences(sibling_text, current_text),
                *conflict_rules.textual_clause_differences(sibling_text, current_text),
            ]
        if (
            rule_scope
            and document_has_category(document, DocumentCategory.PRICE_LIST)
            and document_has_category(sibling, DocumentCategory.PRICE_LIST)
        ):
            old_price_facts = conflict_rules.price_facts(sibling_text)
            new_price_facts = conflict_rules.price_facts(current_text)
            price_differences = conflict_rules.price_differences_from_facts(old_price_facts, new_price_facts)
            has_shared_price_scope = bool((old_price_facts.keys() & new_price_facts.keys()) - {"__DOCUMENT_PRICES__"})

        rule_scope_is_grounded = bool(
            document.project_id
            or same_identity
            or conflict_rules.shares_explicit_scope(document, sibling)
            or conflict_rules.has_content_scope_evidence(has_shared_price_scope, fact_differences)
        )
        if rule_scope and rule_scope_is_grounded and (price_differences or fact_differences):
            rule_candidates.append((sibling, price_differences, fact_differences))
            continue

        if rule_scope and rule_scope_is_grounded and same_identity and not semantic_enabled:
            rule_candidates.append((sibling, price_differences, fact_differences))
            continue

        if not semantic_scope or not (
            document.project_id
            or same_identity
            or conflict_rules.shares_explicit_scope(document, sibling)
            or conflict_rules.shared_conflict_fact_keys(document, sibling)
        ):
            continue

        semantic_candidate_count += 1
        if semantic_candidate_count > settings.semantic_conflict_max_candidates:
            if settings.semantic_conflict_fail_closed:
                raise DocumentIngestionError(
                    f"Semantic conflict candidate limit was exceeded for document {document.id}."
                )
            continue

        prepared_pair = prepared.get(sibling.id)
        sibling_hash = _semantic_analysis_hash(sibling, sibling_content_key)
        if (
            prepared_pair is None
            or prepared_pair.current_analysis_hash != current_analysis_hash
            or prepared_pair.sibling_analysis_hash != sibling_hash
        ):
            raise SemanticConflictPreparationStaleError(
                f"Semantic comparison set changed before document {document.id} could be published."
            )
        assessment = prepared_pair.assessment
        if assessment is None:
            continue
        if assessment.decision == "compatible" and assessment.confidence >= settings.semantic_conflict_min_confidence:
            continue
        semantic_candidates.append((sibling, assessment))

    created: list[int] = []
    for sibling, price_differences, fact_differences in rule_candidates:
        conflict_type = "price" if price_differences else "business_fact" if fact_differences else "document_change"
        conflict = create_conflict(
            db,
            document_id_a=sibling.id,
            document_id_b=document.id,
            description=(
                f"Phát hiện nội dung khác nhau giữa '{sibling.title}' và "
                f"'{document.title}' trong cùng phạm vi áp dụng."
                f"{conflict_rules.format_price_differences(price_differences)}"
                f"{conflict_rules.format_fact_differences(fact_differences)} "
                "Kiểm tra và chọn bản được ưu tiên."
            ),
            detection_method="rule",
            confidence=1.0,
            conflict_type=conflict_type,
            evidence=conflict_rules.rule_evidence_payload(price_differences, fact_differences),
            analysis_version=SEMANTIC_CONFLICT_ANALYSIS_VERSION,
            commit=False,
        )
        if conflict.status == ConflictStatus.OPEN:
            created.append(conflict.id)

    for sibling, assessment in semantic_candidates:
        confirmed = assessment.decision == "conflict" and (
            assessment.confidence >= settings.semantic_conflict_min_confidence
        )
        description = (
            f"AI phát hiện mâu thuẫn ngữ nghĩa giữa '{sibling.title}' và '{document.title}': {assessment.summary}"
            if confirmed
            else (
                f"AI chưa thể loại trừ mâu thuẫn giữa '{sibling.title}' và '{document.title}': "
                f"{assessment.summary} Cần Admin kiểm tra bằng chứng hai phía."
            )
        )
        conflict = create_conflict(
            db,
            document_id_a=sibling.id,
            document_id_b=document.id,
            description=description,
            detection_method="llm",
            confidence=assessment.confidence,
            conflict_type=assessment.conflict_type or "semantic_uncertain",
            evidence=conflict_rules.semantic_evidence_payload(assessment),
            analysis_version=SEMANTIC_CONFLICT_ANALYSIS_VERSION,
            commit=False,
        )
        if conflict.status == ConflictStatus.OPEN:
            created.append(conflict.id)

    if commit:
        db.commit()

    return ConflictScanOutcome(conflict_ids=tuple(created))


@contextmanager
def _conflict_scope_lock(
    db: Session,
    document: Document,
    *,
    scope: tuple[str | None, str] | None = None,
) -> Iterator[None]:
    """Use a MySQL advisory lock to serialize conflict scans for one scope.

    SQLite is used by unit tests and has no cross-connection advisory lock. Production
    MySQL holds this named lock on a dedicated connection, independent of commits made
    by the ingestion session, until the compare-and-activate section has finished.
    """
    bind = db.get_bind()
    if not isinstance(bind, Engine):
        raise DocumentIngestionError("The conflict lock requires a SQLAlchemy engine binding.")
    if bind.dialect.name != "mysql":
        yield
        return

    scope_project_id, scope_category = scope or (document.project_id, str(document.category))
    if settings.semantic_conflict_detection_enabled:
        scope_project_id = "__all_projects__"
        scope_category = "__semantic_all_categories__"
    scope_key = f"{scope_project_id or '__global__'}:{scope_category}"
    digest = hashlib.sha256(scope_key.encode("utf-8")).hexdigest()[:40]
    lock_name = f"salesmate-ingest:{digest}"

    db.rollback()
    db.expire_all()
    db.connection()

    with bind.connect() as lock_connection:
        acquired = lock_connection.execute(
            text("SELECT GET_LOCK(:lock_name, :timeout_seconds)"),
            {"lock_name": lock_name, "timeout_seconds": 30},
        ).scalar()
        if acquired != 1:
            raise DocumentIngestionError("Timed out waiting for the document conflict-scan lock.")
        try:
            yield
        finally:
            try:
                lock_connection.execute(
                    text("SELECT RELEASE_LOCK(:lock_name)"),
                    {"lock_name": lock_name},
                )
            except Exception:  # pragma: no cover - connection cleanup only
                logger.exception(
                    "Could not release ingestion conflict lock %s.",
                    lock_name,
                    extra={"event": "document.conflict_lock.release_failed"},
                )
                lock_connection.invalidate()


def _read_original_text(document: Document) -> str:
    if not document.file_path:
        return ""
    response = get_minio_client().get_object(
        settings.minio_bucket_documents,
        document.file_path,
    )
    try:
        data = response.read()
    finally:
        response.close()
        response.release_conn()
    sections = parse_document(document.title, data)
    return "\n\n".join(section.text for section in sections)


def _store_original_file(
    *,
    document_id: int,
    filename: str,
    file_bytes: bytes,
    content_type: str | None,
) -> str:
    """Store the original file in MinIO; the DB keeps only the object key."""
    safe_filename = PurePath(filename).name
    object_key = f"documents/{document_id}/{uuid.uuid4().hex}-{safe_filename}"

    try:
        ensure_bucket(settings.minio_bucket_documents)

        get_minio_client().put_object(
            bucket_name=settings.minio_bucket_documents,
            object_name=object_key,
            data=BytesIO(file_bytes),
            length=len(file_bytes),
            content_type=content_type or "application/octet-stream",
        )
    except Exception as exc:
        raise DocumentIngestionError("Could not store original file in MinIO.") from exc

    return object_key
