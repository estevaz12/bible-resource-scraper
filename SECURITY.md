# Security

## Supported versions

Security updates are applied on the default branch (`main`) for the current release line.

## Reporting a vulnerability

Please report security issues privately to the repository maintainers (via GitHub Security Advisories for this repo, if enabled, or direct message to maintainers). Do not open a public issue for undisclosed vulnerabilities.

## Dependency review

This project uses `npm audit` in CI (`audit-level=high`). Pull requests that update `package-lock.json` should be reviewed for supply-chain impact.

## Secrets and local config

- Do not commit real API keys, tokens, or personal paths. `.gitignore` excludes `.env` and `.env.*` (see `.env.example` for optional placeholder names only).
- If you add secret scanning in CI (e.g. gitleaks), document the policy here and keep ignore paths aligned with legitimate fixtures.
