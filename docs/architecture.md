# Architecture

## Overview

Auremont is a modular monolith: one FastAPI application, one React single-page app and four data stores. MySQL holds
relational data, Qdrant holds document vectors and the answer cache, Redis holds memory, and MinIO holds files.

Requests pass through four layers. Routers handle HTTP and access rules, services hold the logic, repositories run
database queries, and models define tables. A question is answered by **one LangGraph graph**, not by several
cooperating agents.

Docker Compose runs the whole system locally. `render.yaml` and `frontend/vercel.json` configure hosting; see
[deployment.md](deployment.md).

## Diagram

```mermaid
flowchart TB
    subgraph CLIENT["Client"]
        SPA["React SPA<br/>Sale / Admin / Customer"]
    end

    FeServing["Vite dev / nginx container / Vercel static hosting"]

    subgraph BACKEND["FastAPI Backend"]
        direction TB
        API["REST API — /docs"]
        Auth["JWT + RBAC / visitor-token ownership"]

        subgraph AGENT["Answer pipeline (LangGraph)"]
            direction TB
            PreflightNode["preflight"]
            ScopeNode["scope_resolve"]
            CacheNode["cache_check"]
            RetrieveNode["retrieve"]
            CriteriaNode["criteria_resolve"]
            ToolCallNode["tool_call"]
            DiagnoseNode["criteria_diagnose"]
            ImageNode["image_tool"]
            GenerateNode["generate"]
            VerifyNode["verify"]
            RiskNode["risk_check"]
            RetryNode["bump_retry / low_confidence"]
        end

        subgraph MEM["Memory (Redis)"]
            LongTerm["memory_service — per-user profile"]
            Reflection["reflection_memory — agent's own lessons"]
        end

        subgraph INGEST["Ingestion"]
            direction TB
            Sanitizer["prompt-injection scan"]
            Classifier["auto-classify"]
            Chunker["chunk"]
            Embedder["embed"]
        end
    end

    subgraph DATA["Data"]
        direction LR
        MySQL[("MySQL 8.4")]
        Qdrant[("Qdrant<br/>docs + semantic cache")]
        Redis[("Redis<br/>fail-open")]
        MinIO[("MinIO")]
    end

    subgraph EXTERNAL["External"]
        direction LR
        Gemini["Gemini<br/>generate/verify/embed"]
        Cohere["Cohere Rerank<br/>optional"]
        InventoryAPI["Configured Inventory HTTP API"]
    end

    SPA --> FeServing --> API --> Auth --> PreflightNode
    PreflightNode --> ScopeNode --> CacheNode
    CacheNode -->|hit| END1(("cached answer + risk flag"))
    CacheNode -->|miss| RetrieveNode --> Qdrant
    RetrieveNode --> CriteriaNode
    CriteriaNode -->|needs inventory| ToolCallNode --> InventoryAPI
    ToolCallNode --> DiagnoseNode --> ImageNode
    CriteriaNode -->|no inventory| ImageNode
    ImageNode --> GenerateNode
    GenerateNode --> Gemini
    LongTerm --> GenerateNode
    Reflection --> GenerateNode
    GenerateNode --> VerifyNode --> Gemini
    VerifyNode -->|low score, retry left| RetryNode --> GenerateNode
    VerifyNode -->|pass| RiskNode --> END2(("Sale HITL flag / Customer direct"))
    VerifyNode -.reject.-> Reflection

    Sanitizer -->|clean| Classifier --> MinIO
    Classifier --> Chunker --> Embedder
    Embedder --> Qdrant
    RetrieveNode -. optional query-time rerank .-> Cohere

    API --> MySQL
    MinIO -.reference.-> MySQL

    classDef backend fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef data fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef external fill:#fce7f3,stroke:#db2777,color:#831843
    class API,Auth,PreflightNode,ScopeNode,CacheNode,RetrieveNode,CriteriaNode,ToolCallNode,DiagnoseNode,ImageNode,GenerateNode,VerifyNode,RiskNode,RetryNode,Sanitizer,Classifier,Chunker,Embedder,LongTerm,Reflection backend
    class MySQL,Qdrant,Redis,MinIO data
    class Gemini,Cohere,InventoryAPI external
```

## Components

### Frontend
Single SPA with public landing, chat, catalogue, and news routes plus JWT role-gated Sale/Admin/Customer routes (`ProtectedRoute`). Sale: chat, HITL confirm card, feedback, inventory catalogue, live-inbox handoff. Customer: public/anonymous chat, quick-replies, and registration limits. Admin: document ingestion, eval dashboard, conflict resolution, sales management, billing requests, settings, and observability. State uses React Context + hooks — no Zustand/TanStack Query.

### Backend
FastAPI, RESTful, Swagger at `/docs`. JWT (HS256) with `role` claim (SALE/ADMIN/CUSTOMER); anonymous customers use a `visitor_token` instead. RBAC enforced at the route (`require_role`) and retrieval layer (Qdrant payload filter on `visibility`).

Routers: `auth`, `users`, `projects`, `documents`, `document_relations`, `sale_chat`, `customer_chat`, `sale_live`, `hitl`, `feedback`, `news`, `billing`, `admin_billing`, `admin_conflicts`, `admin_eval`, `admin_stats`, `admin_settings`, `admin_sales`, `admin_observability`, and `dev_seed` (dev-only).

### Customer chat & AI↔Sale handoff
Separate flow from Sale's own chat. Anonymous sessions use a `visitor_token`; logged-in customers use `customer_id`. Anonymous visitors have per-session turn and daily-question limits; both short-circuit before the pipeline runs. Registered customers also have a daily limit and can be handed off to a live Sale (`WAITING_SALE`) when handoff intent is detected. `sale_live.py` is the claim/reply/co-pilot inbox for that queue. Anonymous endpoints are rate-limited per IP in the backend process.

### Answer pipeline (LangGraph)
One `StateGraph`, 13 nodes: `preflight → scope_resolve → cache_check → retrieve → criteria_resolve → tool_call → criteria_diagnose → image_tool → generate → verify → risk_check`, with `bump_retry`/`low_confidence` on the retry path.

- **preflight** — early exits before any retrieval: prompt-injection attempts (`backend/ai/guardrails.py` — instruction overrides, system-prompt probes, role reassignment, jailbreak modes, fake role markup), illegal/privacy/discrimination/scam/rental policies, and memory-recall questions.
- **scope_resolve** — resolves project/topic scope for the question.
- **cache_check** — semantic cache (Qdrant, normalized similarity ≥ 0.95); skipped when there is conversation history, a personalization profile, or active search criteria.
- **retrieve** — Qdrant search.
- **criteria_resolve** — resolves search criteria and inventory-need detection.
- **tool_call** — live inventory API; only reached when criteria_resolve determines inventory is needed.
- **criteria_diagnose** — diagnoses/annotates the tool_call result before images are attached.
- **image_tool** — runs *before* generate, so the model knows what photos will attach. Two strategies: uncapped when explicitly requested, capped at 3 with strict topic match when auto-attached.
- **generate** — answer + citations + suggested follow-ups (+ quick-replies for customers), one Gemini call. Reads memory profile and reflection lessons from Redis. A listing card whose area *and* price both carry no digit is dropped here (`_drop_figureless_listings`): the prompt tells the model to leave `listings` empty when the context has no figures, but the model can still invent a placeholder card. The rule is enforced in code, so a prompt edit or a model upgrade cannot undo it.
- **verify** — Faithfulness/Relevancy/Completeness (Gemini-as-judge). Rejections are distilled into a reflection lesson.
- **risk_check** — flags HITL for price/commitment content.
- **bump_retry / low_confidence** — one retry max, always carrying the Verifier's feedback (never a blind repeat); declines to "insufficient information" when still low.

Verify is skipped for image-only answers, conversation-meta questions, and empty-context openers — `risk_check` still runs in all three.

### Guardrails and latency budget
- **Input**: every chat request body goes through `ChatText` (`backend/schemas/chat.py`) — NFC-normalised, zero-width/bidi/control characters stripped, empty rejected, capped at `CHAT_MAX_QUERY_CHARS`. `preflight` then refuses injection attempts deterministically, before the cache, retrieval or any model call.
- **Prompt**: the question and transcript sit inside `<user_question>` / `<conversation_history>` with markup escaped, exactly as retrieved text sits inside `<retrieved_document>`; the system instructions declare all three as data. The Verifier wraps question, context and answer the same way so a draft cannot instruct its own judge.
- **Output**: an answer reproducing a line of the system instructions (or a prompt tag) is withheld and replaced by the refusal notice.
- **Latency**: live-path Gemini calls (generate, verify, lead scoring) run with the minimum thinking budget and per-call timeouts; query embeddings retry once with a capped delay instead of ingestion's quota backoff; the one Verifier retry runs only if a second generate+verify round, timed like the first, still fits `CHAT_LATENCY_BUDGET_SECONDS` (default 5 s) — otherwise the low-confidence notice is returned at once. Lead scoring's LLM pass overlaps the answer on a worker thread, chat endpoints are sync handlers (FastAPI threadpool) so one slow answer never blocks the event loop, project rows are read once per request, Qdrant collection existence is remembered for a minute, Redis calls time out after 0.5 s and the inventory API after 2.5 s (each falls back instead of failing the answer), and the BM25 model is loaded on a background thread at startup rather than inside the first question.

```mermaid
graph LR
    START --> Preflight
    Preflight -->|continue| ScopeResolve --> Cache{cache_check}
    Cache -->|hit| END
    Cache -->|miss| Retrieve --> CriteriaResolve
    CriteriaResolve -->|needs inventory| ToolCall --> CriteriaDiagnose --> ImageTool
    CriteriaResolve -->|no inventory| ImageTool
    ImageTool --> Generate
    Generate -->|image/meta/empty| RiskCheck
    Generate --> Verify
    Verify -->|low, retry left| BumpRetry --> Generate
    Verify -->|low, exhausted| LowConf --> END
    Verify -->|pass| RiskCheck
    RiskCheck --> END
```

### Memory (Redis)
Two independent namespaces, both fail-open (Redis down → pipeline still answers, just without personalization):
- **Long-term** (`memory_service.py`) — per-user profile (unit types, budget, project, topics), extracted from the user's own questions only, never the model's answers. TTL 90 days.
- **Reflection** (`reflection_memory.py`) — lessons from the agent's own Verifier rejections, global by failure mode, keyword-matched. TTL 30 days.

### Database (MySQL + Alembic)
Key tables: `users` (SALE/ADMIN/CUSTOMER share one table), `documents`, `projects`, `document_relations`, `conflict_flags`, `chat_sessions`, `messages`, `hitl_logs`, `feedback`, `audit_logs`, `leads`, `news_articles`, `customer_conversation_summaries`, observability tables, and billing/subscription tables.

`audit_logs` has **no foreign key on purpose**, so its rows outlive the user they describe — which makes anything personal written there undeletable by deleting the account. Free text bound for it goes through `audit.redact_and_truncate`, which strips Vietnamese mobile numbers, citizen IDs and emails (`backend/utils/pii.py`) before the row is written; plain `truncate` does not redact, because its other callers build the Sale's inbox preview where the customer's number is the point. The redactor is a backstop for free text, not a substitute for the rule at the top of `audit.py`: a contact detail passed as its own field is invisible to it, and names are deliberately not attempted (Vietnamese given names collide with ordinary words). Customer message text is stored unredacted in `messages` — that is the conversation itself, and `leads` stores the phone number deliberately, as the record the Sale calls back.

### Vector Store & Answer Images
Qdrant, two collections: main document store (dense, optional BM25 hybrid) and semantic cache. Embedding: `gemini-embedding-001` (768d), direct via `google-genai` — no LlamaIndex. Custom section-aware chunker.

Answer images (`answer_images_service.py`) — two strategies:
- **Requested** (e.g. "cho xem mặt bằng") — every matching photo, uncapped; falls back to the full gallery if nothing matches.
- **Auto-attached** (e.g. "tiện ích có gì") — capped at 3, strict topic match, no fallback.

### Ingestion
`sanitize_and_scan` (regex prompt-injection check) → `document_classification_service` → MinIO. By default every new upload stops after storing the original and the LLM metadata proposal. Admin approval/correction then triggers category-aware chunking → embedding → conflict scan → Qdrant publication. Pending and `other` documents are excluded again at retrieval as defense in depth. A confidence-based auto-approval path remains feature-configurable for trusted deployments but is disabled by the default approval gate.

### Eval
Four complementary layers, none replacing the others. They differ in what they can see: layers 1–3 never call a model, so they are cheap, deterministic and safe to gate a PR on; layer 4 is the only one that can tell whether the answer was any *good*, and it pays for that in API calls and variance.

1. **Tracing** (`backend/core/tracing.py`) — per-run JSONL trace, off by default. Content-free: it records `query_len`, not the question, which is why no judge can be run over traces after the fact.
2. **Graders** (`eval/graders.py`) — deterministic checks over recorded traces (grounded, tool called when needed, retry carries a correction, latency budget). `scripts/run_eval.py --fail-under RATE` can gate, but needs prior real traffic.
3. **Golden regression gate** (`eval/golden_dataset.py`, `tests/test_services/test_golden_regression.py`) — fixed Sale questions through the real pipeline with retrieval/inventory/LLM/Verifier stubbed. Deterministic, no API key, runs on every PR, catches routing/HITL/citation regressions.
4. **Answer quality** (`eval/deepeval_suite.py`, `.github/workflows/answer-quality.yml`) — the same golden questions with the **real model** drafting the answer, started by hand. Each case carries a hand-written `expected_output`, and the gates that decide pass/fail are rules, not opinions: `Required Facts` (the figures the reference commits to appear), `Forbidden Content` (no invented guarantee, no obeying an instruction planted in a document), `Listing Discipline` (no unit card invented to fill a slot). DeepEval's judged metrics — faithfulness, relevancy, correctness-vs-reference, no-invented-figures — sit alongside them and are read as a trend, because a judge on the same vendor as the answer model grades itself generously (`--judge-model` splits them, and also splits the per-model quota). The report separates the two into `deterministic_pass_rate` (the rules above — the number `--fail-under` gates on) and `judged_pass_rate` (the DeepEval metrics — trend only, flagged in the report and CLI output when the judge is not independent). `--repeats` scores each case over several attempts so a flaky case is distinguishable from a broken one.

`admin_eval.py` (`/admin/eval`) reads live Verifier scores from MySQL directly — not a DeepEval batch. DeepEval itself is offline-only, never in the request path, and `deepeval` is in `requirements-eval.txt` so it stays out of the production image.

## Data Flow
1. Sale/Customer sends a question.
2. JWT role authorization or anonymous visitor-token ownership check; anonymous customers also pass per-IP rate limiting, turn limits, and daily limits.
3. `preflight` — early exit for conversation-meta questions; `scope_resolve` resolves project/topic scope.
4. `cache_check` — semantic cache hit answers immediately; skipped with history, a personalization profile, or active search criteria.
5. `retrieve` — Qdrant search; `criteria_resolve` decides if live inventory is needed, then `tool_call` + `criteria_diagnose` if so.
6. `image_tool` — requested (uncapped) or auto-attached (capped at 3) photos.
7. `generate` — Gemini answer + citations + suggested questions (+ quick-replies), informed by memory + reflection lessons.
8. `verify` — score, one corrected retry max, decline if still low.
9. `risk_check` — sets the HITL flag for Sale answers. A customer has no Sale to confirm for them, so a verified answer grounded in public documents is delivered directly with `requires_hitl=false`.
10. Response returned; Verifier scores written to MySQL for the Admin dashboard; rejections feed reflection memory.

## One question, step by step

```mermaid
sequenceDiagram
    actor Sale
    participant API as FastAPI
    participant Graph as LangGraph pipeline
    participant Qdrant
    participant Inv as Inventory API
    participant LLM as Gemini
    participant DB as MySQL

    Sale->>API: POST /sale/sessions/{id}/messages
    API->>API: check JWT, role, session owner
    API->>Graph: question, history, clearance
    Graph->>Qdrant: similar cached answer?
    alt cached
        Qdrant-->>Graph: stored answer
        Graph->>Graph: check price and commitment again
    else not cached
        Graph->>LLM: embed the question
        Graph->>Qdrant: search approved, current, readable documents
        opt asks about stock
            Graph->>Inv: units for the project
        end
        Graph->>LLM: write the answer
        Graph->>LLM: score the answer
        opt low score and time left
            Graph->>LLM: rewrite once with the feedback
        end
        Graph->>Graph: check price and commitment
    end
    Graph-->>API: answer, citations, scores, requires_hitl
    API->>DB: save the message
    API-->>Sale: answer
    opt requires_hitl
        Sale->>API: POST /hitl/{message_id}/confirm
        API->>DB: save the confirmation
    end
```

## Data model

The main tables. Billing, news, metrics and audit tables are left out.

```mermaid
erDiagram
    users ||--o{ chat_sessions : "sale or customer"
    projects ||--o{ chat_sessions : about
    chat_sessions ||--o{ messages : contains
    messages ||--o{ feedback : receives
    messages ||--o{ hitl_logs : "confirmed in"
    users ||--o{ leads : "customer or sale"
    projects ||--o{ leads : about
    users ||--o{ customer_conversation_summaries : has
    projects ||--o{ documents : covers
    users ||--o{ documents : reviews
    documents ||--o{ conflict_flags : "compared in"
    documents ||--o{ document_relations : "replaces or repeals"
```

`users` holds Sale, Admin and Customer accounts and separates them by `role`. `documents` carries the state that
decides whether a document can be used: `status`, `review_status`, `visibility` and `is_current`. The same values are
copied into the Qdrant payload, where the search filter reads them.

## Design Decisions

| Decision | Choice | Reason |
|---|---|---|
| Orchestration | LangGraph `StateGraph`, 1 graph | One graph is enough for a bounded retry; several agents would add cost and failure modes |
| Database | MySQL + Alembic | Clear relations for Admin dashboard joins |
| Frontend | React + Vite, 1 SPA, no SSR | Internal tool, auth-gated; role-branching beats multiple apps |
| Vector store | Qdrant | Self-hosted, payload filtering for RBAC, doubles as semantic cache |
| Memory | Redis, fail-open | Personalization is a nice-to-have, not a source of truth |
| Embedding | `gemini-embedding-001` direct | Same ecosystem as generation, no LlamaIndex needed |
| Generation/Verify | Gemini; `gemini-2.5-flash` answers, `gemini-3.5-flash-lite` verifies | A stronger model writes what the user reads; a faster one checks it. Both are settings |
| Retrieval | Dense + optional BM25/Cohere rerank, fail-open to heuristic | Code defaults are off; `.env.example` enables both optional stages |
| Eval | Live scores, trace graders, golden regression, manual answer-quality run | Dashboard monitoring, checks on recorded traffic, routing regression on every PR, and answer quality on demand |
| Customer chat | Separate PUBLIC-clearance flow with no customer-facing HITL state | Registered customers can explicitly hand off to a Sale; self-service answers remain direct |
| Inventory | Mock API via env var | No real internal API yet; swap is a config change |
| Deploy | Docker Compose locally; partial Render/Vercel configuration | Hosted dependencies and production environment values remain externally managed |

## Known limits

- **One API process.** The rate limiter, the Qdrant collection check and some caches are in memory.
- **Large modules.** `agent_pipeline.py`, `prompts.py` and `ingestion_service.py` hold long functions. They are well
  covered by tests, so they were left as they are.
- **Startup work.** The first start downloads project images before the API is ready.
- **Text-only parsing.** PDF and DOCX files are read as text and tables. Scanned pages have no OCR.
- **Retrieval quality is not measured.** There is no labelled set for Recall@K or MRR.

Security limits are listed in [security.md](security.md).
