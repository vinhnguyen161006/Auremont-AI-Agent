.PHONY: run test lint format typecheck check lock clean

run:
	uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000

test:
	pytest tests --cov=backend --cov-report=term-missing --cov-fail-under=80

lint:
	ruff check .
	ruff format --check .

format:
	ruff check --fix .
	ruff format .

typecheck:
	mypy backend

check: lint typecheck test

lock:
	uv pip compile --universal --python-version 3.11 --no-annotate requirements.in -o requirements.txt
	uv pip compile --universal --python-version 3.11 --no-annotate requirements-dev.in -o requirements-dev.txt

clean:
	find . -type d \( -name __pycache__ -o -name .pytest_cache -o -name .ruff_cache -o -name .mypy_cache \) -prune -exec rm -rf {} +
