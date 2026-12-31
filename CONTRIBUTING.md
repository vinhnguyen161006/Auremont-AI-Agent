# Contributing

## Setup

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env             # set GEMINI_API_KEY
mkdir -p data
alembic upgrade head             # uses SQLite when DATABASE_URL is empty
```

Optional: `pip install pre-commit && pre-commit install` runs ruff and a secret scan before each commit.

Cohere, Redis and BM25 are optional. When one is missing, the application logs it and continues with lower quality,
so check the logs if you expect them to be active. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for more.

## Dependencies

`requirements.in` and `requirements-dev.in` list what the project needs. `requirements.txt` and
`requirements-dev.txt` are generated from them with exact versions. Edit the `.in` files, then run `make lock`, which
needs [uv](https://docs.astral.sh/uv/).

## Before opening a pull request

CI runs these checks:

```bash
ruff check .
ruff format --check .
mypy backend
pytest tests --cov=backend --cov-fail-under=80
cd frontend && npm run lint && npm test && npm run build
```

The tests need no running services and never call a paid API. Only `tests/test_e2e` uses a live backend, and it is
skipped when none answers on port 8000.

## Branches and review

Work on a separate branch and open a pull request. `main` only receives merges. One maintainer other than the author
reviews each pull request; `.github/CODEOWNERS` requests the review.

Reviewers should ask:

- Does the description name a real failure or need?
- Is a behaviour change covered by a test that would have failed before?
- Does each risk ticked in the template have a test?

## Code style

- Write code, comments, documents and commit messages in English. Text shown to customers stays in Vietnamese.
- Do not use `#` comments in Python, except tool directives such as `# noqa`. Use a short docstring when the reason
  is not clear from the code.
- Explain why, not what.

## What needs care

- **Confirmation step.** Any path that shows an answer must run `guardrails.detect_commitment_risk` on the text that
  is shown.
- **Access filter in search.** The Qdrant filter is the second of two access layers. Tests check that no internal
  text reaches a public user.
- **Answer cache.** It matches by meaning. Do not cache anything tied to one session, such as images, unit lists or
  follow-up questions.
- **Prompts.** `backend/ai/prompts.py` decides what a Sale tells a customer. Review a wording change like a code
  change.

## Commits

Say why the change is needed. Never commit `.env`, customer data or uploaded documents.
