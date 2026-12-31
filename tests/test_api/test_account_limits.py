"""Account input at the edges of what the database and bcrypt can hold.

`users.username` is VARCHAR(50) and doubles as the login name of a self-registered account,
and bcrypt refuses secrets above 72 bytes. Both limits used to surface as a 500 after the
form was submitted; they belong in the request schema, where the applicant can fix them.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from backend.core.deps import get_optional_current_user
from backend.core.enums import UserRole
from backend.core.mysql_client import get_db
from backend.core.rate_limit import anonymous_rate_limit
from backend.core.security import hash_password, verify_password
from backend.main import app
from backend.models.user import User
from backend.routers import customer_chat

EMAIL_51_CHARS = f"{'a' * 39}@example.com"
PASSWORD_72_BYTES = "a1" * 36
PASSWORD_73_BYTES = PASSWORD_72_BYTES + "x"
ACCENTED_PASSWORD_OVER_72_BYTES = "ệ1" * 20


@pytest.fixture
def raw_db_client(db_session):
    """Surfaces an unhandled error as the 500 a real client would get."""
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_optional_current_user] = lambda: None
    app.dependency_overrides[anonymous_rate_limit] = lambda: None
    yield TestClient(app, raise_server_exceptions=False)
    app.dependency_overrides.clear()


def _register(client: TestClient, **overrides):
    payload = {"email": "buyer@example.com", "password": "matkhau123", "phone": "0912345678", **overrides}
    return client.post("/api/v1/customer/register", json=payload)


def _apply(client: TestClient, **overrides):
    payload = {
        "plan_id": "growth",
        "seats": 5,
        "company_name": "Example Realty",
        "contact_name": "Example Contact",
        "contact_email": "owner@example.com",
        "contact_phone": "0912345678",
        "password": "matkhau123",
        **overrides,
    }
    return client.post("/api/v1/billing/subscription-requests", json=payload)


def test_the_longest_storable_email_can_register(raw_db_client):
    assert _register(raw_db_client, email=EMAIL_51_CHARS[1:]).status_code == 201


def test_an_email_too_long_to_be_a_username_is_rejected_before_any_account_exists(raw_db_client, db_session):
    assert len(EMAIL_51_CHARS) == 51

    assert _register(raw_db_client, email=EMAIL_51_CHARS).status_code == 422
    assert db_session.query(User).count() == 0


def test_a_business_application_with_the_same_email_is_rejected(raw_db_client):
    assert _apply(raw_db_client, contact_email=EMAIL_51_CHARS).status_code == 422


@pytest.mark.parametrize("password", [PASSWORD_73_BYTES, ACCENTED_PASSWORD_OVER_72_BYTES], ids=["ascii", "accented"])
def test_a_password_bcrypt_cannot_hash_is_rejected(raw_db_client, password):
    assert _register(raw_db_client, password=password).status_code == 422
    assert _apply(raw_db_client, password=password).status_code == 422


def test_a_72_byte_password_registers(raw_db_client):
    assert _register(raw_db_client, password=PASSWORD_72_BYTES).status_code == 201


def test_logging_in_with_an_overlong_password_is_a_401_not_a_500(raw_db_client, db_session):
    db_session.add(
        User(username="seller", email="s@example.com", hashed_password=hash_password("pass1234"), role=UserRole.SALE)
    )
    db_session.commit()

    response = raw_db_client.post("/api/v1/auth/login", data={"username": "seller", "password": "x" * 100})

    assert response.status_code == 401


def test_a_hash_made_when_bcrypt_still_truncated_keeps_working():
    """bcrypt < 5 hashed only the first 72 bytes, so those accounts must still log in."""
    hashed_by_old_bcrypt = hash_password(PASSWORD_72_BYTES)

    assert verify_password(PASSWORD_72_BYTES + "ignored-by-bcrypt-4", hashed_by_old_bcrypt) is True


def test_losing_a_registration_race_is_a_conflict_not_a_500(raw_db_client, monkeypatch):
    """Two submits of one form both pass the email check; the UNIQUE index picks a winner."""

    def _lost_race(*_args, **_kwargs):
        raise IntegrityError("INSERT INTO users", {}, Exception("Duplicate entry"))

    monkeypatch.setattr(customer_chat, "create_user", _lost_race)

    assert _register(raw_db_client).status_code == 409
