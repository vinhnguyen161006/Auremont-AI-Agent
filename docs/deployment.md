# Deployment

## What is supported

| Target | State |
| --- | --- |
| Docker Compose on one machine | Tested: all six services start and the end-to-end tests pass |
| Render (API, Redis) with Vercel (frontend) | Configuration only. This guide's hosted steps have not been run end to end |

The API must run as **one instance**. Its rate limiter and short-lived caches are kept in process memory.

## Docker Compose

```bash
cp .env.example .env      # set GEMINI_API_KEY
docker compose up -d --build
curl http://localhost:8000/health/ready
```

| Service | Host port | Reachable from | Data volume |
| --- | --- | --- | --- |
| `backend` | 8000 | network | none |
| `frontend` | 5173 | network | none |
| `mysql` | 3307 | this machine only | `mysql_data` |
| `qdrant` | 6333 | this machine only | `qdrant_data` |
| `redis` | 6379 | this machine only | `redis_data` |
| `minio` | 9000, 9001 (console) | this machine only | `minio_data` |

On start, the backend container runs `alembic upgrade head`, creates the demo accounts (outside production), copies
the project images to MinIO and loads the catalogue. `/health/ready` returns 200 once MySQL, Qdrant and Redis answer.

MinIO no longer publishes `minio/minio` images, so the stack uses the build maintained by Chainguard, pinned by
digest.

Useful commands:

```bash
docker compose logs -f backend
docker compose down          # stop, keep data
docker compose down -v       # stop and delete all data
```

The passwords in `docker-compose.yml` are for local use. Do not reuse this file for a public server.

## Hosted setup

`render.yaml` defines the API and a Redis instance. You supply the rest:

1. **MySQL 8.4** reachable from Render. Put its URL in `DATABASE_URL`, in the form
   `mysql+pymysql://user:password@host:3306/name`.
2. **Qdrant**, for example Qdrant Cloud: `QDRANT_URL` and `QDRANT_API_KEY`.
3. **S3-compatible storage**: `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`. `MINIO_SECURE` is already
   `true` in the blueprint. Set `MINIO_PUBLIC_ENDPOINT` when browsers use a different host name.
4. **Secrets**: a random `SECRET_KEY` (for example `openssl rand -hex 32`), `GEMINI_API_KEY`, and optionally
   `COHERE_API_KEY`.
5. **Frontend on Vercel**: root directory `frontend`, with `VITE_API_URL` set to `https://<api-host>/api/v1` at build
   time. Add the site's address to `CORS_ORIGINS` on the API.

### Checklist

- [ ] `APP_ENV=production`. The API then refuses a sample `SECRET_KEY` and does not create the demo accounts.
- [ ] `TRUSTED_PROXY_COUNT` equals the number of proxies in front of the API (1 on Render). Too low puts all visitors
      in one rate-limit bucket; too high lets a client fake its address.
- [ ] `CORS_ORIGINS` lists only your own sites.
- [ ] `/metrics` is not reachable from the internet, or is protected by the proxy. The API does not protect it.
- [ ] `LOG_QUERY_TEXT=false` if questions must not appear in the audit log at all.
- [ ] The database and object storage are backed up.
- [ ] An Admin account exists. Demo accounts are not created in production, so insert the first Admin directly into
      `users`.

## Database migrations

Migrations run when the container starts. To run them by hand:

```bash
alembic upgrade head
alembic current
```

Back up the database first. `alembic downgrade -1` reverses one revision, and columns removed that way lose their
data.

## Continuous integration

`.github/workflows/ci.yml` runs linting, type checks, tests with a coverage floor, the frontend build and both image
builds on every pull request. It does not deploy.

`.github/workflows/answer-quality.yml` grades answers from the real model. It is started by hand and needs a
`GEMINI_API_KEY` repository secret.

## Monitoring

| Path | Meaning |
| --- | --- |
| `/health/live` | The process responds |
| `/health/ready` | MySQL, Qdrant and Redis respond; 503 otherwise |
| `/metrics` | Prometheus counters and latency histograms |

Logs are JSON lines on stdout, each with a `request_id` that is also returned in the `X-Request-ID` header. No
monitoring server is included; [SLO.md](../SLO.md) describes targets and example queries.
