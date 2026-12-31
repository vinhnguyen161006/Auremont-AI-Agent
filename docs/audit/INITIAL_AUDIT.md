# Initial audit

State of the repository before the improvements, at commit `aa3b1a0`, examined on 1 January 2027. The result of the
work is in [FINAL_AUDIT.md](FINAL_AUDIT.md).

Severity: **CRITICAL** means data loss or an open door today. **HIGH** means a main path is broken or a control can be
bypassed. **MEDIUM** means wrong behaviour, risk under load or misleading documentation. **LOW** means small problems.

## 1. Overview

An assistant for real-estate sales teams. It answers in Vietnamese from approved documents, looks up stock through an
HTTP API, checks its answers with a second model call and asks a person to confirm prices and commitments. The backend
has about 28,500 lines of Python and the frontend about 16,800 lines of TypeScript.

## 2. Architecture

A modular monolith: FastAPI routers, services, repositories and models, with one LangGraph graph for answers. Layers
are respected in most places. Access rules are enforced on the route and again in the Qdrant filter.

## 3. Folder structure

The application folders are clear. The root and `docs/` also contained a course textbook with images
(`docs/guide/`), course worklogs, slides and scripts that sent AI usage logs to a course server.

## 4. Technology

Python 3.11, FastAPI, SQLAlchemy 2, Alembic, LangGraph, Gemini, Cohere, Qdrant, Redis, MinIO, MySQL 8.4, React 19,
Vite 8, TypeScript 6, Docker Compose, pytest, ruff, mypy, oxlint.

## 5. Strengths

- 1,400 passing tests that need no services, with 88% coverage of `backend/`.
- mypy and ruff clean on the backend.
- Access control inside the search, not only on routes.
- Prompt-injection checks on questions and documents, and rules for risky answers.
- Migrations tested against the models.
- Structured logs with request IDs and personal data removed from the audit trail.
- Optional services fail without stopping answers.

## 6. Technical debt

- `ingestion_service.py` had 1,767 lines, about 490 of them pure comparison rules.
- Three places in production code used `inspect.signature` only to accept test doubles.
- The document router chose between 409 and 503 by searching the text of error messages.
- `backend` imported from `scripts/`, and three loader scripts were nearly identical.
- Dependencies had no exact versions, and test tools were installed in the production image.

## 7. Security

No real credential was found in the working tree or in the nine commits. Findings 3, 5 and 7 below weaken security.

| Scan | Result |
| --- | --- |
| pip-audit | 73 findings in 3 packages: Pillow, ecdsa, python-jose |
| npm audit | 5 findings: 1 critical, 3 high, 1 moderate |
| bandit | 2 high, 1 medium, 13 low |
| gitleaks | 3 matches, all false positives |

## 8. Testing

| Check | Result |
| --- | --- |
| Unit, API and migration tests | 1,400 passed, 6 skipped |
| Coverage of `backend/` | 88% |
| mypy | clean, 129 files |
| ruff | clean on `backend`, `tests`, `eval`; 18 errors in `scripts` |
| Frontend lint and build | pass, 7 warnings |
| Docker images | build; backend 1.18 GB |
| Frontend tests | none |
| CI on GitHub | never completed a run |

## 9. Documentation

Long but partly wrong. The clone address pointed to another, private repository. The security page said that customers
never receive price answers, while the code and tests deliver them from public documents. The ingestion guide described
automatic approval, while the default needs an Admin. Many internal documents were in Vietnamese.

## 10. Findings and plan

| # | Severity | Finding | Plan |
| --- | --- | --- | --- |
| 1 | HIGH | CI used a self-hosted runner, and the repository has none, so every run was cancelled. On a public repository, such a runner would also execute code from forks | GitHub-hosted runners, parallel jobs |
| 2 | HIGH | The sample settings used HTTPS for the local MinIO, so storing a file failed | `MINIO_SECURE=false` locally |
| 3 | HIGH | Production accepted the sample `SECRET_KEY` from `.env.example`; anyone could forge a token | Refuse sample and empty keys |
| 4 | HIGH | Registering with an email over 50 characters returned 500 | Validate the length |
| 5 | HIGH | A password over 72 bytes returned 500 at registration and sign-in | Validate, and cut safely when checking |
| 6 | HIGH | Uploading a document blocked the event loop during parsing and model calls | Run in a worker thread |
| 7 | HIGH | A long `X-Request-ID` made the audit row fail silently, hiding sign-in attempts | Validate the header |
| 8 | MEDIUM | Parallel questions lost counts in the daily limit | Lock the row |
| 9 | MEDIUM | The Sales board loaded every message and audit row into memory | Count in SQL |
| 10 | MEDIUM | The anonymous turn limit was off by one | Three answers, block the fourth question |
| 11 | MEDIUM | Documentation of customer price answers did not match the code | Correct the text |
| 12 | MEDIUM | HTTP status chosen from error text | Typed exceptions |
| 13 | MEDIUM | Oversized ingestion module and test-only code in production | Move the rules, remove the shims |
| 14 | MEDIUM | Inverted dependency on `scripts/` and duplicate loaders | One loader module |
| 15 | MEDIUM | Dependencies not locked; `latest` image tags; Node 20 out of support | Lock, pin, upgrade Node |
| 16 | MEDIUM | Wrong or misleading documentation | Rewrite in English, checked against the code |
| 17 | LOW | The Windows start script did not start Redis; the Docker context included data and tests; nginx limited uploads to 1 MB | Fix each |

No CRITICAL finding.

Found later, during the work:

| # | Severity | Finding |
| --- | --- | --- |
| 18 | HIGH | `minio/minio` was removed from Docker Hub, so `docker compose up` failed on a new machine |
| 19 | MEDIUM | Changing the categories of an approved document returned 404 instead of 409 |
| 20 | LOW | A local `.env` with tracing enabled made the tests write a trace file |
