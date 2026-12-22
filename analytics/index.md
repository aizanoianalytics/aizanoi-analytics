# Analytics Index

Scope: analytics source/data-product work stored outside the production static frontend.

## Route by task

- Public Analytics product UI/route → `../frontend/analytics/` (owner routers: [`markets`](../frontend/analytics/markets/index.md), [`football`](../frontend/analytics/football/index.md))
- AizanoiOS Analytics catalog/routing → `../frontend/js/v3/registry.js`
- Aizanoi Markets source/data pipeline → [`../scripts/markets/index.md`](../scripts/markets/index.md)
- Club football dataset (raw CSV, provenance, known defects) → [`football/index.md`](football/index.md)
- New HR Collection source material → [`dashboards/new-hr-collection/index.md`](dashboards/new-hr-collection/index.md)
- Other Analytics source assets, models or supporting material → remain within this area and follow the nearest local documentation.

## Boundary

**Analytics** is the stable public product family and `/analytics/` is its stable public route. Dashboards are a format within Analytics, not a separate umbrella product.

Do not mix public generated/frontend output with source-side analytical material unless the build/runtime contract explicitly requires it.
