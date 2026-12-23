# Security Policy

Aizanoi Analytics is a public, static-first web project. Security fixes target the current `main` branch and the production deployment at [aizanoianalytics.com](https://aizanoianalytics.com). Older commits, abandoned branches, local modifications and third-party forks are unsupported.

## Reporting a vulnerability

Do not publish exploit details, credentials, private server information or proof-of-concept payloads in a normal public issue.

1. Prefer GitHub's private **Report a vulnerability** flow when available.
2. Otherwise open a minimal issue titled **`Security contact requested`** with no sensitive technical details so a private channel can be established.

Include the affected URL/component, realistic impact, minimal reproduction, browser/platform, required user interaction, suggested mitigation and whether production or source is affected. There is no guaranteed response SLA.

## Public security boundary

```text
Internet
   |
   +-- HTTPS / Nginx
           |
           +-- static HTML / CSS / JavaScript / JSON / assets
           +-- /arcade/kasaba-arena/api/ -> loopback Kasaba Arena service (the one exception)
```

There is no public generic Aizanoi Analytics Node/Express backend, public remote shell, terminal WebSocket, account system or general visitor API. There is exactly one server-side exception: the Kasaba Arena shared-world API under `/arcade/kasaba-arena/api/`, proxied to a loopback-only Python service that runs as its own unprivileged user. Visitors can only read the town's state there. Its admin commands need the owner's password, a session cookie, a same-origin request and a CSRF header, and can only queue game events (see [`docs/KASABA_ARENA_V2.md`](docs/KASABA_ARENA_V2.md)). Historical `/api/chat` returns `410 Gone`; other `/api/*` paths return `404`.

The former browser research Workbench is retired. Its local archive, notes, data tools, source reader, artifact viewer, projects, virtual terminal and monitor are absent from the supported frontend. Reports should be evaluated against current reachable code, while any change that accidentally restores these removed surfaces is security-relevant.

The service worker is same-origin, ignores `/api/*`, removes superseded AizanoiOS shell caches, bounds runtime entries and provides static offline fallback. It is not a data synchronization mechanism.

## In scope

Useful reports include:

- XSS in a normal user flow or a meaningful CSP bypass;
- path traversal or unintended file exposure;
- secrets committed to the repository;
- service worker behavior that escapes same-origin/static-delivery boundaries;
- a frontend or infrastructure change that restores a generic public backend, writable command path, remote shell or retired Workbench surface;
- dependency or GitHub Actions compromise with practical impact;
- deployment examples that encourage unsafe configuration.

## Generally out of scope

Without concrete impact, self-XSS requiring DevTools paste, browser extensions, modified local environments, unrealistic client-only denial of service, findings against third-party forks and generic scanner output are usually out of scope. Missing-header reports must account for headers emitted by production Nginx rather than the simple local static server.

## Secrets and production configuration

Never commit `.env` files, credentials, API tokens, passwords, SSH/TLS private keys, production backups, server snapshots or sensitive operational logs. Production TLS keys and server-specific configuration remain outside this repository. `infra/` contains sanitized examples, not live configuration.

## Security-sensitive changes

Extra review and regression coverage are required for:

- service worker install, activation, fetch and cache behavior;
- untrusted-string HTML rendering;
- `/api/*` routing and the Kasaba Arena API (`services/kasaba/ops/kasaba/service.py`);
- CSP and other security headers;
- GitHub Actions permissions or third-party actions;
- any proposal for another visitor-facing backend;
- any reintroduction of retired local-tool or shell behavior.

Prefer removing unnecessary attack surface over protecting an unnecessary server component.
