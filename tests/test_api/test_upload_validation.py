"""Upload validation — an uploaded file is untrusted input.

The parsers (PyMuPDF, python-docx) are the most exposed code in the ingestion path, so
what reaches them is constrained first. The extension is attacker-chosen and proves
nothing; these tests pin the content check that backs it up.
"""

import inspect

import pytest
from fastapi.testclient import TestClient

from backend.core.config import settings
from backend.core.deps import get_current_user
from backend.core.enums import UserRole
from backend.core.mysql_client import get_db
from backend.main import app
from backend.models.user import User
from backend.routers import documents, news
from backend.routers.documents import ALLOWED_UPLOAD_EXTENSIONS, _content_matches_extension

PDF_HEADER = b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"
DOCX_HEADER = b"PK\x03\x04\x14\x00\x06\x00"


def test_a_real_pdf_is_accepted():
    assert _content_matches_extension(".pdf", PDF_HEADER) is True


def test_a_real_docx_is_accepted():
    assert _content_matches_extension(".docx", DOCX_HEADER) is True


@pytest.mark.parametrize(
    "payload",
    [
        b"<!DOCTYPE html><script>alert(1)</script>",
        b"#!/bin/sh\nrm -rf /",
        b"MZ\x90\x00",
        b"",
    ],
    ids=["html", "shell-script", "executable", "empty"],
)
def test_content_renamed_to_pdf_is_rejected(payload):
    """The whole point: a hostile file renamed to .pdf must not reach the parser."""
    assert _content_matches_extension(".pdf", payload) is False


def test_a_pdf_renamed_to_docx_is_rejected():
    """Cross-format mismatch counts too — the docx parser would choke on PDF bytes."""
    assert _content_matches_extension(".docx", PDF_HEADER) is False


def test_an_extension_outside_the_allowlist_is_rejected():
    """Fails closed: an unlisted extension has no signature and cannot be admitted."""
    assert _content_matches_extension(".exe", b"MZ\x90\x00") is False
    assert ".exe" not in ALLOWED_UPLOAD_EXTENSIONS


@pytest.fixture
def admin_client(db_session):
    admin = User(id=1, username="admin", email="admin@example.com", hashed_password="x", role=UserRole.ADMIN)
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_current_user] = lambda: admin
    yield TestClient(app)
    app.dependency_overrides.clear()


def _upload(client: TestClient, content: bytes):
    return client.post("/api/v1/documents/upload", files={"file": ("prices.pdf", content, "application/pdf")})


def test_a_file_over_the_limit_is_refused_without_being_ingested(admin_client, monkeypatch):
    monkeypatch.setattr(settings, "upload_max_bytes", 32)
    monkeypatch.setattr(documents, "ingest_uploaded_document", lambda *_a, **_k: pytest.fail("reached ingestion"))

    assert _upload(admin_client, PDF_HEADER + b"0" * 32).status_code == 413


@pytest.mark.parametrize("handler", [documents.upload_document, news.upload_news_image])
def test_upload_handlers_run_in_the_threadpool(handler):
    """They call blocking parsers, Gemini and MinIO. As `async def` they would run on the
    event loop and freeze every other request for as long as one upload takes."""
    assert not inspect.iscoroutinefunction(handler)
