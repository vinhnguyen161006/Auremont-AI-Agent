# Security policy

## Reporting a vulnerability

Please report security issues privately through a
[GitHub security advisory](https://github.com/vinhnguyen161006/Auremont-AI-Agent/security/advisories/new), not a
public issue. Include what you did, what happened and what you expected.

Only `main` receives fixes.

## Secrets

No credential belongs in the repository. `.env` is ignored by git, and `.env.example` contains only names and local
sample values.

A key that was pushed is compromised, even if a later commit deletes it, because it stays in the history and in every
clone. Revoke it at the provider first, then clean up. The `gitleaks` pre-commit hook helps to catch this earlier:

```bash
pip install pre-commit
pre-commit install
```

Measures, known risks and scan results are described in [docs/security.md](docs/security.md).
