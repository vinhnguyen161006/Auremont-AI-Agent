# Final audit

State after the improvements (pull requests #3 to #15), checked on 1 January 2027. The starting point is
in [INITIAL_AUDIT.md](INITIAL_AUDIT.md).

## A. Executive summary

The project already had a sound structure and good tests. The main problems were around it: CI had never completed a
run, a new clone could not start or store files, several inputs caused a 500 error or weakened security, and the
documentation did not match the code.

All HIGH and MEDIUM findings of the initial audit are fixed. The full stack starts from a clean clone with the commands
in the README, and the end-to-end tests pass against it.

The API contract is almost unchanged. The OpenAPI schema has the same 101 operations as before. The only difference is
a length limit on the email and password of the two sign-up forms, which used to fail with a 500 error. No migration
was added.

Not verified: answers from the real Gemini model (no key was available) and
the hosted deployment.

## B. Changes implemented

| Area | Previous state | Changes | Result |
| --- | --- | --- | --- |
| CI | Self-hosted runner that does not exist; every run cancelled | GitHub-hosted runners, four parallel jobs, 80% coverage floor, image builds | All thirteen pull requests pass on GitHub |
| Local setup | `minio/minio` no longer exists; the sample settings used HTTPS for MinIO | Maintained MinIO image pinned by digest, HTTP for local use | Six services start; 589 images and a test document stored |
| Accounts | Long email or password returned 500; a race on sign-up returned 500 | Shared `Password` and `AccountEmail` types; 409 on a race | 422 or 409, covered by tests |
| Tokens | Production accepted the sample key; `python-jose` had an open advisory | Sample and empty keys refused; PyJWT | Existing tokens still valid, `alg=none` refused |
| Audit trail | A long `X-Request-ID` made the audit row fail | Header validated | A 200-character value is replaced |
| Uploads | Parsing and model calls blocked all requests | Handlers run in worker threads; size checked first | Covered by tests |
| Limits | Daily count lost parallel questions; anonymous limit off by one | Row lock; corrected comparison | Three answers, the fourth question is blocked |
| Sales board | Loaded all messages and audit rows | Aggregates in SQL | Same results in tests, bounded memory |
| Structure | 1,767-line module, scripts imported by the backend, error text used as logic | `conflict_rules.py`, `catalogue_loader.py`, typed exceptions | Identical catalogue output for 17 projects |
| Dependencies | Not locked; test tools in the production image | Locked files, Dependabot, development tools separated | Backend image 1.18 GB to 952 MB |
| Repository | Course textbook, slides, worklogs, telemetry scripts | Removed | About 14,600 lines deleted |
| Documentation | Partly wrong, partly Vietnamese | Rewritten in English and checked against the code | Links, paths and commands checked |

## C. Architecture improvements

The architecture was kept. A modular monolith fits a team of four and one deployment.

- Comparison rules for documents are now pure functions in their own module, without database access.
- `backend` no longer depends on `scripts/`.
- State errors are exception classes, so changing a message can no longer change an HTTP status. This also corrected
  two wrong status codes.
- `agent_pipeline.py`, `prompts.py` and the two large dashboard endpoints were not split. They work and are tested,
  and splitting them would add risk without a clear gain.

## D. Code quality

- 43 of the 76 modified Python files changed only in comments and docstrings. Prose `#` comments in Python became short
  docstrings.
- Three uses of `inspect.signature` that served only the tests were removed, together with four unused schemas.
- ruff now covers the whole repository, including `scripts/` and `migrations/env.py`.
- The tests no longer read a developer's `.env` for tracing.

## E. Testing results

| Test category | Result | Notes |
| --- | --- | --- |
| Unit, API and migration tests | 1,428 passed, 6 skipped | 1,400 passed before. The skipped tests need DeepEval (1) or a running Redis (5) |
| End-to-end tests | 16 passed | Against the Compose stack with MySQL |
| Coverage | 88% of `backend/` | 12,054 statements, 1,419 not covered |
| Lint and format | Pass | `ruff check .`, `ruff format --check .` |
| Type check | Pass | mypy, 131 files |
| Frontend lint and build | Pass | 7 warnings about fast refresh |
| Workflow syntax | Pass | actionlint |
| Local run without containers for the app | Pass | SQLite, migrations, readiness and sign-in |
| Frontend tests | None | See section H |

One of nine parallel test processes crashed once with a segmentation fault while loading libraries, during a run that
overlapped with the start of the Docker stack. The same tests passed in every later run, and 40 repeated imports under
load did not reproduce it. The cause is unknown.

## F. Security audit

Fixed: the findings above, plus data stores that listened on all network interfaces.

| Scan | Before | After |
| --- | --- | --- |
| pip-audit | 73 | 1, without a released fix |
| npm audit | 5 | 0 |
| bandit | 16 | 2 low, demo password |
| gitleaks | 3 false positives | 3 false positives |

No real credential was found, so no key has to be replaced. Open risks are listed in
[security.md](../security.md#known-risks).

## G. Reproducibility

```bash
git clone https://github.com/vinhnguyen161006/Auremont-AI-Agent.git
cd Auremont-AI-Agent
cp .env.example .env          # set GEMINI_API_KEY
docker compose up -d --build
curl http://localhost:8000/health/ready
pytest tests/test_e2e         # after pip install -r requirements-dev.txt
```

On the test machine the first start took about three minutes, including the image builds. Without a real Gemini key,
the application runs, but it cannot answer questions or classify documents.

## H. Remaining issues

| Priority | Issue | Why it was left |
| --- | --- | --- |
| High | Retrieval quality is not measured | Needs a labelled question set made by people who know the domain |
| Medium | No frontend tests | A separate piece of work; start with sign-in, chat and the confirmation card |
| Medium | Tokens cannot be revoked and are kept in `localStorage` | Changes the sign-in contract |
| Medium | Rate limits are per process | Acceptable for one instance; needs Redis for more |
| Medium | `/metrics` has no authentication | Should be blocked at the proxy, which depends on the host |
| Medium | Deleting a document keeps the original file | A retention rule is a business decision |
| Medium | The readiness check needs Redis, although chat works without it | Changing it alters the health contract in `SLO.md` |
| Medium | Findings of the manual evaluation in August 2026 were not tested again | Needs a Gemini key |
| Low | `scripts/seed/generate_sub_zone_json.py` writes to a folder that nothing reads | Probably unused; the owner should confirm |
| Low | `/documents/ingest` is an older endpoint without file content | Still used by an end-to-end test |
| Low | Long functions in the answer pipeline and ingestion | Working and tested |
| Low | Pillow advisory without a fix | Not reachable from application code |

## I. CV readiness

**Ready to show, after the pull requests are merged.**

What the repository demonstrates well:

- a complete RAG system with access control inside the search, conflict handling and human confirmation
- tests that cover behaviour, including failures of external services
- a setup that another developer can run
- documentation that states limits openly

What an interviewer may question:

- there is no retrieval metric, and the answer evaluation has only five cases
- the frontend has no tests
- the inventory API is a mock, and the system has had no real users or load test

A small labelled retrieval set with Recall@K would add the most value for an AI Engineer application.
