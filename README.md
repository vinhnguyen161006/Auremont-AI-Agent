<div align="center">
  <img src="./assets/logo-full.png" alt="Auremont" width="360" />

  <h3>AI assistant for real-estate sales teams</h3>

  <p>Answers questions about projects, prices and live stock from approved documents, cites its sources,<br/>and asks a person to confirm anything that touches a price or a commitment.</p>

  <img alt="Python 3.11" src="https://img.shields.io/badge/Python-3.11-5e4521?logo=python&logoColor=white" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-8a6731?logo=fastapi&logoColor=white" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-5e4521?logo=react&logoColor=white" />
  <img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-8a6731" />
</div>

**Status:** working prototype, built by a team of four during the AI20K Build Phase (Cohort 3). It runs end to end
with Docker Compose. It has not been used by real customers.

<img alt="Auremont home page" src="./assets/screenshot-home.jpg" width="720" />

## Overview

**Problem.** A real-estate consultant answers from long price tables, payment schedules and policy documents that
change every month, while unit availability changes during the day. A wrong price or discount can end in a contract
dispute.

**Solution.** Auremont answers in Vietnamese from documents an Admin has approved, looks up availability through an
inventory API instead of from documents, checks each draft with a second model call, and puts price and commitment
answers behind a confirmation step for the consultant.

| User | What they get |
| --- | --- |
| Sale | A co-pilot chat with sources, a confirmation card for risky answers, and an inbox of customers waiting for a person |
| Customer | A public chat limited to public documents, with a hand-off to a consultant after signing in |
| Admin | Document upload and review, conflict resolution, evaluation scores, Sale management, traces |

**Scope.** The catalogue covers 17 demo projects around Vinhomes Ocean Park. The inventory API is a mock that you
configure yourself; there is no connection to a real sales system.

## Key features

- **Grounded answers with citations.** Dense Gemini embeddings plus optional BM25, fused in Qdrant, with an optional
  Cohere rerank.
- **Live stock lookup.** Availability questions go to an HTTP inventory API, never to indexed documents.
- **Second-pass check.** A separate model call scores faithfulness, relevancy and completeness. One corrected retry
  is allowed when it fits the time budget; otherwise the assistant says it does not have enough information.
- **Human confirmation.** Rules, not a model, detect prices and commitments. A Sale must confirm such an answer
  before copying it.
- **Access control in retrieval.** The Qdrant filter requires an approved, current document that the asker is
  cleared to read, whatever the route allowed.
- **Safe ingestion.** Uploads are scanned for prompt injection, classified, reviewed by an Admin, then checked for
  duplicates and contradictions before they are published.
- **Hand-off and lead scoring.** Customers who need a person enter a queue ordered by a lead score.
- **Works when helpers fail.** An outage of Redis, Cohere or BM25 lowers quality but does not stop answers.

## Architecture

One FastAPI application (a modular monolith), one React single-page app and four data stores.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#f7f4ed", "primaryTextColor": "#2b2118", "primaryBorderColor": "#8a6731", "lineColor": "#a07c45", "edgeLabelBackground": "#f7f4ed"}}}%%
flowchart LR
    SPA["React SPA<br/>Sale, Customer, Admin"] -->|"REST /api/v1"| API["FastAPI<br/>routers"]
    API --> SVC["Services<br/>chat, documents, leads"]
    SVC --> REPO["Repositories"] --> MySQL[("MySQL")]
    SVC --> Qdrant[("Qdrant<br/>documents, answer cache")]
    SVC --> Redis[("Redis<br/>memory")]
    SVC --> MinIO[("MinIO<br/>files, images")]
    SVC --> Gemini["Gemini"]
    SVC -.optional.-> Cohere["Cohere Rerank"]
    SVC -.configured by you.-> Inventory["Inventory API"]
```

A question passes through one LangGraph graph:

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#f7f4ed", "primaryTextColor": "#2b2118", "primaryBorderColor": "#8a6731", "lineColor": "#a07c45", "edgeLabelBackground": "#f7f4ed"}}}%%
flowchart LR
    Q(["Question"]) --> P["Preflight<br/>policy, injection"] --> S["Resolve<br/>project scope"] --> C{"Answer<br/>cached?"}
    C -->|yes| A(["Answer"])
    C -->|no| R["Retrieve"] --> K["Read search<br/>criteria"]
    K -->|"asks about stock"| T["Inventory API"] --> I["Pick images"]
    K -->|otherwise| I
    I --> G["Generate"] --> V{"Verify"}
    V -->|pass| H["Price or<br/>commitment check"] --> A
    V -->|"fail, once"| G
    V -->|"fail again"| L(["Not enough<br/>information"])
```

Details, the data model and the reasons behind the main choices are in [docs/architecture.md](docs/architecture.md).

## Tech stack

| Part | Technology | Role |
| --- | --- | --- |
| API | FastAPI, Pydantic v2 | REST endpoints, validation, OpenAPI |
| Orchestration | LangGraph | The answer pipeline as one state graph with a bounded retry |
| Models | Gemini | Answers, verification, classification, embeddings |
| Vector store | Qdrant | Dense and BM25 search, payload filters for access control, answer cache |
| Database | MySQL 8.4, SQLAlchemy 2, Alembic | 21 tables, 34 migrations; SQLite works for local development |
| Memory | Redis 7 | Customer preferences, search criteria, lessons from rejected drafts |
| Files | MinIO (S3 API) | Original documents and project images |
| Frontend | React 19, TypeScript, Vite | One app with public, Customer, Sale and Admin routes |
| Quality | pytest, ruff, mypy, oxlint, DeepEval | Tests, linting, types, answer-quality evaluation |

## Project structure

```text
backend/
  ai/            prompts, intent detection, guardrails, citations
  core/          settings, clients, security, logging, tracing, demo data
  middleware/    request logging and Prometheus metrics
  models/        SQLAlchemy tables
  repositories/  database queries
  routers/       HTTP endpoints
  schemas/       request and response models
  services/
    chat/        answer pipeline, retrieval, cache, memory, inventory
    documents/   parsing, scanning, classification, chunking, indexing, conflicts
    leads/       lead scoring and customer summaries
frontend/        React application
migrations/      Alembic revisions
eval/            golden questions, graders, DeepEval suite
seed-data/       demo catalogue loaded at startup
tests/           unit, API, migration and end-to-end tests
docs/            architecture, deployment, security and developer guides
```

## Quick start

You need Docker with Compose and a [Gemini API key](https://aistudio.google.com/).

```bash
git clone https://github.com/vinhnguyen161006/Auremont-AI-Agent.git
cd Auremont-AI-Agent
cp .env.example .env
```

Set `GEMINI_API_KEY` in `.env`, then start everything:

```bash
docker compose up -d --build
```

The container applies the migrations, creates the demo accounts and loads the catalogue. The first start also
downloads about 58 MB of project images, so give it a minute or two.

| Open | Address |
| --- | --- |
| Application | http://localhost:5173 |
| API reference (Swagger) | http://localhost:8000/docs |
| Readiness check | http://localhost:8000/health/ready |

Demo accounts, created only outside production: `sale_test` and `admin_test`, both with password `pass1234`.

A new installation has the catalogue but no documents. Sign in as `admin_test`, upload a PDF or DOCX, and approve it
before asking questions about it.

### Run without containers for the app

This needs Python 3.11 and Node.js 24. The database falls back to SQLite when `DATABASE_URL` is empty.

```bash
docker compose up -d --wait qdrant redis minio

python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
mkdir -p data
alembic upgrade head
uvicorn backend.main:app --reload
```

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

On Windows, `start-dev.bat` does the same with MySQL.

## Configuration

`.env.example` lists every variable with a working local value. These are the ones you are likely to change:

| Variable | Description | Required | Default |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Key for answers, checks and embeddings | Yes | empty |
| `SECRET_KEY` | Signs JWTs. Production refuses to start with a sample value | In production | development value |
| `APP_ENV` | Any value other than a development or test name counts as production | No | `development` |
| `DATABASE_URL` | SQLAlchemy URL | In production | SQLite in `data/` |
| `CORS_ORIGINS` | Allowed browser origins, comma-separated | In production | local ports |
| `QDRANT_URL`, `QDRANT_API_KEY` | Vector store | Yes | `http://localhost:6333` |
| `REDIS_URL` | Memory. Chat works without it, but the readiness check then returns 503 | Yes | `redis://localhost:6379/0` |
| `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` | File storage | Yes | local MinIO |
| `MINIO_SECURE` | Use HTTPS for MinIO | No | `false` |
| `INVENTORY_API_URL`, `INVENTORY_API_KEY` | Stock lookup. Empty means "stock cannot be checked" | No | empty |
| `INVENTORY_PROJECT_MAP` | Maps catalogue slugs to inventory codes, for example `the-palma=ocean-park-3` | No | empty |
| `HYBRID_SEARCH_ENABLED` | Add BM25 to vector search | No | `false`, sample file `true` |
| `RERANK_ENABLED`, `COHERE_API_KEY` | Rerank with Cohere | No | `false`, sample file `true` |
| `GEMINI_MODEL_ACCURATE` | Model that writes answers | No | `gemini-2.5-flash` |
| `GEMINI_MODEL_FAST` | Model that checks answers | No | `gemini-3.5-flash-lite` |
| `CHAT_LATENCY_BUDGET_SECONDS` | Time target for one answer; limits the retry | No | `5` |
| `TRUSTED_PROXY_COUNT` | Proxies in front of the API, for correct client addresses | Behind a proxy | `0` |

Types and defaults for all settings are in [backend/core/config.py](backend/core/config.py). Setting up a mock
inventory API takes three steps, described in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#mock-inventory-api).

## Usage

Sign in and ask a question as a Sale (needs `curl` and `jq`):

```bash
API=http://localhost:8000/api/v1

TOKEN=$(curl -s -X POST $API/auth/login -d "username=sale_test&password=pass1234" | jq -r .access_token)

SESSION=$(curl -s -X POST $API/sale/sessions -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"customer_name": "Demo", "project_id": "the-palma"}' | jq -r .id)

curl -s -X POST $API/sale/sessions/$SESSION/messages -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"content": "Chính sách thanh toán của The Palma là gì?"}'
```

The response holds the answer, its `citations`, the `verifier_score`, and `requires_hitl`, which is `true` when a
Sale has to confirm the answer first.

## API documentation

The API has 101 operations under `/api/v1`. Swagger at `/docs` is the reference; this table is only a map.

| Area | Paths | Access |
| --- | --- | --- |
| Sign-in | `/auth/login`, `/auth/refresh`, `/users/me` | Public, then any account |
| Customer chat | `/customer/...` | Visitor token or Customer |
| Sale chat and confirmation | `/sale/sessions/...`, `/hitl/{id}/confirm`, `/feedback` | Sale, Admin |
| Live inbox | `/sale/live-inbox/...` | Sale, Admin |
| Documents and relations | `/documents/...`, `/document-relations/...` | Admin |
| Admin | `/admin/...` | Admin |
| Catalogue, news, plans | `/projects/...`, `/news/...`, `/billing/plans` | Public to read |

Authentication uses a JWT in `Authorization: Bearer <token>`. Anonymous customers send the visitor token they got
when the session was created.

## Testing

```bash
pytest tests                                              # everything that needs no services
pytest tests --cov=backend --cov-report=term-missing      # with coverage
docker compose up -d && pytest tests/test_e2e             # end-to-end, against the running stack
make check                                                # lint, types, tests with an 80% coverage floor
```

| Suite | Location | Needs |
| --- | --- | --- |
| Unit and API | `tests/test_services`, `tests/test_api`, `tests/test_core`, `tests/test_utils` | Nothing: SQLite in memory, external calls stubbed |
| Golden questions | `tests/test_services/test_golden_regression.py` | Nothing: checks routing, citations and the confirmation flag |
| Migrations | `tests/test_migrations.py` | Nothing |
| End-to-end | `tests/test_e2e` | The Compose stack |

Last checked on 1 January 2027: 1,428 tests passed and 6 were skipped, with 88% coverage of `backend/`; all 16
end-to-end tests passed.

There are no automated frontend tests; the frontend is linted and type-checked.

## Deployment

The repository includes a Render blueprint for the API and Redis (`render.yaml`) and a Vercel rewrite for the
frontend. MySQL, Qdrant and object storage must be supplied separately. Steps and a checklist are in
[docs/deployment.md](docs/deployment.md).

The [demo frontend](https://p110-frontend.vercel.app/) is online. Its API has not been verified, so features that
need the backend may not work there.

## Evaluation

What has actually been measured:

| Evaluation | Size | Result |
| --- | --- | --- |
| DeepEval on golden questions, real model | 5 cases, 1 attempt each | 5 of 5 passed |
| Manual run on the full stack, August 2026 | 8 cases | All answers matched the source; 5 findings recorded |

Read these as a smoke test, not a benchmark. The sample is small, the judge was the same model as the answer model
(`gemini-3.5-flash-lite`), and the default answer model has changed since. Raw data:
[deepeval_report.json](eval/results/deepeval_report.json) and [report.md](eval/results/report.md).

Retrieval quality (Recall@K, MRR), throughput and production latency have not been measured. [SLO.md](SLO.md) lists
targets, not results.

## Security

- Passwords are hashed with bcrypt; access and refresh tokens are separate; sign-in and anonymous chat are throttled.
- Roles are checked on each route, and document access again inside the vector search.
- Uploaded documents and user questions are treated as untrusted input to the model.
- Personal data is redacted from the audit log.

Measures, scan results and known risks are in [docs/security.md](docs/security.md). To report a vulnerability, see
[SECURITY.md](SECURITY.md).

## Limitations

- The rate limiter and some caches live in process memory, so the API must run as one instance.
- Tokens cannot be revoked before they expire, and the frontend keeps them in `localStorage`.
- Answers on prices are as current as the documents an Admin uploads. Only the inventory API is live, and the
  repository has only been run with a mock one.
- Deleting a document removes its vectors but keeps the original file in object storage.
- Prompts, answers and the interface are in Vietnamese.

## Roadmap

Done: answer pipeline, document review and conflict handling, live hand-off, lead scoring, Admin dashboards,
deterministic regression tests.

Planned, not started:

- a labelled retrieval set with Recall@K and MRR
- frontend tests for sign-in, chat and the confirmation card
- a shared rate limiter in Redis, then more than one API instance
- token revocation

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, checks and review rules.

Team: Nguyễn Quang Vinh (lead), Hoàng Trường Giang, Lê Thị Trúc Linh, Đào Ngọc Duy.

## License

[MIT](LICENSE)
