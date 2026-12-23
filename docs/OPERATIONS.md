# Operations and recovery checklist

This document separates source-controlled Aizanoi Analytics product work from provider/server actions that require independent evidence. Do not mark an item complete merely because configuration guidance exists in Git.

## GitHub repository controls

Recommended `main` policy:

- require pull requests before merge;
- block force-push and branch deletion;
- require the Aizanoi CI `validate`, `browser-smoke` and `lighthouse` jobs;
- enable Dependabot alerts and security updates;
- enable private vulnerability reporting;
- keep secret scanning/push protection enabled;
- use `.github/CODEOWNERS` for workflow, service-worker and security-sensitive source.

These settings live in GitHub repository administration, not in the static web runtime. Verify them in GitHub after configuration rather than inferring them from this file.

The expensive real-browser, per-product interaction and visual capture suites are **not** required checks. They are owned by the scheduled/manual `Aizanoi Full QA` workflow, and the Firefox/WebKit critical smoke by the weekly `Cross-browser critical smoke` workflow. See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full test-ownership map.

## Production deployment

Before every production frontend rollout:

1. record the exact Git commit SHA;
2. note the active release directory (`readlink -f` of the webroot): it is the rollback target. `scripts/deploy-public.sh` keeps it, plus five older ones, and switches back by itself when a check fails;
3. verify that directory is readable;
4. deploy with `scripts/deploy-public.sh` only;
5. verify that `/release.txt` shows the deployed commit;
6. run `nginx -t` before reloading any production Nginx configuration;
7. test `/`, the core AizanoiOS apps, the Aizanoi product landing `/worlds/`, the Aizanoi runtime `/worlds/aizanoi-225/` and the analytics products that are still published;
8. verify historical API fail-closed behavior;
9. verify security headers on both HTML and static-asset responses;
10. verify mutable HTML/JS/CSS revalidate rather than remaining fresh under an old release;
11. check for new browser/server errors;
12. keep the rollback until the release has been exercised normally.

Source-controlled reference: `infra/nginx/aizanoianalytics.com.conf.example`.

## Static delivery checks

Production Nginx should be verified for:

- gzip (and optionally Brotli if the installed module supports it);
- `application/manifest+json` for `.webmanifest`;
- revalidation/no-cache behavior for root HTML, manifest, `service-worker.js`, unhashed JS/CSS and Aizanoi code;
- longer caching only for relatively stable image/icon/media assets;
- `/.well-known/security.txt`;
- CSP matching the actual active browser runtime without permissions retained solely for retired Workbench tools;
- security headers remaining present on responses that also carry cache policy headers;
- no application `proxy_pass` other than `/arcade/kasaba-arena/api/` → `127.0.0.1:8642`, and no listener on the retired visitor backend;
- `.glb` as `model/gltf-binary` and gzipped, linked `.md` guides as `text/plain`;
- `/api/chat -> 410` and other `/api/* -> 404`.

The reference config intentionally uses Nginx `expires` inside cache-specific locations rather than location-level `add_header Cache-Control`; on common Nginx versions, a location-level `add_header` would otherwise stop inheritance of the server-level security headers.

The AizanoiOS service worker precaches only the small core shell with `cache: reload` and must fail installation rather than activate a partial precache. Product modules and Aizanoi intentionally remain network-lazy. Once requested, same-origin static assets use network-first delivery so mutable files can revalidate immediately after a release; a successful response refreshes the runtime cache and that cache is used only as the offline/network-failure fallback. When the core precache or delivery contract changes in a future release, bump the `aizanoi-os-shell-*` cache version so activation can retire the previous shell cache cleanly.

Do not use long-lived `immutable` caching until asset filenames are content-hashed.

## Off-site disaster recovery

A rollback directory on the same VPS protects against a bad deploy, not against VPS/disk/account loss.

Minimum off-site backup set:

- production frontend snapshot;
- sanitized inventory/checksums;
- `/etc/nginx` configuration;
- SSH daemon configuration;
- firewall/UFW state export;
- Fail2ban configuration;
- deployment/restore manifest.

Recommended retention:

- 7 daily copies;
- 4 weekly copies;
- encrypted storage in a different failure domain (for example a Storage Box/object store or separate provider);
- monthly restore drill into a disposable directory/host.

A restore drill is successful only when files are downloaded, checksums verified and the static site can be served from the restored copy.

## SSH monitoring

The current authentication method is an explicit operations decision and should not be silently changed by application deployment. Regardless of authentication method, monitor successful logins:

- retain auth logs;
- alert on accepted SSH login;
- periodically review source addresses and Fail2ban recidivism;
- verify provider Console/Rescue access before relying on emergency recovery;
- keep the root password long, unique and managed outside this repository.

## Release verification record

A production report should state facts under these headings:

```text
DEPLOYED COMMIT
ROLLBACK SNAPSHOT
CHECKSUM PARITY
ROOT / PWA
AIZANOIOS DESKTOP
AIZANOIOS TABLET
AIZANOIOS MOBILE
NEWS / DASHBOARDS / CORE APPS
Aizanoi
STATIC SECURITY
DELIVERY HEADERS
ERROR / REGRESSION CHECK
FINAL STATUS
```

Do not report real-browser interaction, provider firewall state, off-site backup success or PWA activation on a user's device unless it was actually observed.
