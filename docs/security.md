# Security

How the application protects data, what the scans found, and what is still open. To report a problem, see
[SECURITY.md](../SECURITY.md).

## Measures in place

### Accounts and access

- Passwords use bcrypt. New passwords must be 8 to 72 bytes, because bcrypt ignores anything longer.
- JWTs are signed with HS256, and the algorithm is fixed when they are checked. Access tokens last 30 minutes and
  refresh tokens 7 days; one cannot be used as the other.
- In production the API refuses to start with an empty or sample `SECRET_KEY`.
- `require_role` checks the role on each protected route. Sessions are also checked against their owner.
- Sign-in allows 10 attempts per address in 5 minutes. Anonymous chat has its own limit per address, plus turn and
  daily limits.
- Demo accounts have public passwords and are created only when `APP_ENV` is a development or test name.

### Documents

- Upload is Admin-only, limited to 20 MB, and restricted to PDF and DOCX. The file signature must match the
  extension.
- Extracted text is scanned for prompt injection before it is stored or indexed.
- By default nothing is searchable until an Admin approves its metadata.
- Every search filters on `visibility`, `review_status` and `is_current` inside Qdrant. A customer cannot reach an
  internal document even if a route check fails.
- Files are opened through short-lived signed links, not a public bucket.

### The model

- Questions are normalised, stripped of invisible characters, limited in length and checked for known injection
  patterns before any model call.
- Questions, history and documents are passed to the model as marked data with escaped tags.
- An answer that repeats the system instructions is withheld.
- Prices and commitments are detected by rules, not by the model. A Sale must confirm such answers. Customers get
  them directly only when they are based on approved public documents.

### Logs

- Passwords, tokens and keys are masked before a log line is written.
- Phone numbers, identity numbers and emails are removed from question text in the audit log. Names are not.
- A client-supplied `X-Request-ID` is accepted only if it is short and simple; otherwise a new one is created.
- Traces hold counts and scores, never the question or the answer.

### Build and supply chain

- Python and Node dependencies are locked. Dependabot proposes updates monthly.
- The API container runs as a normal user. `.env` files are excluded from the image.
- In Docker Compose, the data stores listen on `127.0.0.1` only.
- CI has read-only repository permissions and runs on GitHub-hosted machines.

## Configuration and secrets

Secrets come from environment variables or a local `.env`, which git ignores. The variables that hold secrets are
`SECRET_KEY`, `DATABASE_URL`, `GEMINI_API_KEY`, `COHERE_API_KEY`, `QDRANT_API_KEY`, `MINIO_ACCESS_KEY`,
`MINIO_SECRET_KEY` and `INVENTORY_API_KEY`. Production settings are listed in
[deployment.md](deployment.md#checklist).

## Scan results

Run on 1 January 2027 against the current code.

| Tool | Scope | Before | After |
| --- | --- | --- | --- |
| pip-audit | Python dependencies | 73 findings in 3 packages | 1 finding, no fix released |
| npm audit | Frontend dependencies | 5 (1 critical, 3 high, 1 moderate) | 0 |
| bandit | `backend/` | 2 high, 1 medium, 13 low (with `scripts/`) | 2 low |
| gitleaks | All 9 commits | 3 matches | 3 matches, all false positives |

- **pip-audit:** Pillow 13.0.0, CVE-2026-137940. Pillow is installed by FastEmbed and the application never opens an
  image with it.
- **bandit:** both results are the demo password in `backend/core/seed.py`, which is not used in production.
- **gitleaks:** two placeholder keys in deleted course material and one fake token in a test. No real credential was
  found, so the history was not rewritten.

## Known risks

| Risk | Severity | Notes |
| --- | --- | --- |
| Tokens cannot be revoked | Medium | A stolen token works until it expires. Signing out only clears the browser |
| Tokens in `localStorage` | Medium | A script injected into the page could read them. No such hole is known; `HttpOnly` cookies would remove the risk |
| `/metrics` has no authentication | Medium | Shows route names and traffic. Block it at the proxy |
| Rate limits are per process | Medium | A second API instance would double them, and a restart clears them |
| Deleted documents keep their original file | Medium | The vectors and the database row go; the object in storage stays |
| Prompt injection filters use patterns | Medium | New wording can pass. The access filter and the confirmation step do not depend on them |
| Names are not redacted from the audit log | Low | Vietnamese given names are also common words |
| Question text goes to Gemini, and to Cohere when rerank is on | Low | Needed for the product; tell users before real use |
