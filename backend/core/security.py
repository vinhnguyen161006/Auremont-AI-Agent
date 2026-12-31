import logging
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from backend.core.config import settings

logger = logging.getLogger(__name__)

BCRYPT_MAX_BYTES = 72


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    """bcrypt reads 72 bytes at most; since 5.0 it raises on longer input instead of cutting it.

    Cutting here keeps accounts hashed by older versions working and an overlong guess a
    failed login. New passwords over the limit are refused by `schemas.user.Password`.
    """
    return bcrypt.checkpw(plain.encode()[:BCRYPT_MAX_BYTES], hashed.encode())


def create_access_token(subject: str, role: str) -> str:
    expire = datetime.now(UTC) + timedelta(minutes=settings.access_token_expire_minutes)
    return jwt.encode(
        {"sub": subject, "role": role, "type": "access", "exp": expire},
        settings.secret_key,
        algorithm=settings.algorithm,
    )


def create_refresh_token(subject: str) -> str:
    expire = datetime.now(UTC) + timedelta(days=settings.refresh_token_expire_days)
    return jwt.encode(
        {"sub": subject, "type": "refresh", "exp": expire},
        settings.secret_key,
        algorithm=settings.algorithm,
    )


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except jwt.PyJWTError as exc:
        logger.warning(
            "Token rejected.",
            extra={"event": "auth.token.rejected", "reason": type(exc).__name__},
        )
        return None
