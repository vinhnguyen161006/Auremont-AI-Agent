"""Startup guards on `Settings`: a misconfigured production app must refuse to boot."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.core.config import Settings

ENV_EXAMPLE = Path(__file__).parents[2] / ".env.example"


def _env_example_secret() -> str:
    for line in ENV_EXAMPLE.read_text(encoding="utf-8").splitlines():
        if line.startswith("SECRET_KEY="):
            return line.split("=", 1)[1].strip()
    raise AssertionError("SECRET_KEY is missing from .env.example")


@pytest.mark.parametrize(
    "secret_key",
    [Settings.DEFAULT_INSECURE_SECRET_KEY, _env_example_secret(), "", "   "],
    ids=["built-in default", ".env.example value", "empty", "blank"],
)
def test_production_refuses_a_secret_key_anyone_can_read(secret_key):
    with pytest.raises(ValidationError, match="SECRET_KEY"):
        Settings(_env_file=None, app_env="production", secret_key=secret_key)


def test_production_accepts_a_unique_secret_key():
    settings = Settings(_env_file=None, app_env="production", secret_key="k7Qw-unique-value-for-this-deployment-only")

    assert settings.is_production is True


def test_development_still_boots_with_the_example_file_copied_verbatim():
    assert Settings(_env_file=None, app_env="development", secret_key=_env_example_secret()).is_production is False
