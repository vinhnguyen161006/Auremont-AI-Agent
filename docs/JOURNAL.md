# Engineering journal

Notes from the AI20K Build Phase (Cohort 3), shortened and translated from the weekly journal. They describe the state
at that time; [architecture.md](architecture.md) describes the current code.

## Week 1: problem and first retrieval

**Done**

- Studied how consultants look up prices and policies.
- Set up FastAPI, Qdrant, MySQL, MinIO and React with Docker Compose.
- Built PDF ingestion, Gemini embeddings and a chat page with citations.

**Problems and answers**

| Problem | Answer |
| --- | --- |
| Plain text chunks split price tables and payment conditions | Chunk by section and table |
| Questions are typed with and without Vietnamese accents | Fold accents before detecting intent |

**Lesson.** Property documents are mostly numbers and tables. Careless chunking ruins the answers, and people trust an
answer more when it names the file and page.

## Week 2: better retrieval and safer ingestion

**Done**

- Added BM25 next to vector search, combined with Reciprocal Rank Fusion.
- Split documents into `PUBLIC` and `INTERNAL`.
- Added the prompt-injection scan and conflict detection between documents.

**Problems and answers**

| Problem | Answer |
| --- | --- |
| Vector search confuses similar codes such as `2PN` and `3PN` | Add keyword search |
| Internal documents could leak into customer chat | Filter by clearance inside Qdrant |

**Lesson.** Access rules belong in the query filter. A prompt instruction is not a security control.

## Week 3: pipeline, inventory and checks

**Done**

- Moved the flow into one LangGraph graph.
- Added the inventory lookup, the verifier with one retry, the confirmation card, the answer cache and Redis memory.

**Problems and answers**

| Problem | Answer |
| --- | --- |
| Catalogue names differ from inventory codes | `INVENTORY_PROJECT_MAP` and a warning when a project is not mapped |
| The model can invent or repeat old prices | Verifier score, plus rules that require confirmation for prices |
| Verifying every answer was slow | Skip it for image answers, questions about the conversation and answers without sources |

**Lesson.** Rules and a model check cover different mistakes, so both are useful. Optional services must fail without
stopping the answer.

## Planned at the time

A larger golden set, load testing, a security review and user testing were planned for weeks 4 to 6. The security
review is recorded in [security.md](security.md). Load testing and user testing have no recorded results.
