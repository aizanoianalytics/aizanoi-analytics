# Aizanoi News content

This directory stores Git-tracked source records used to build the public static News feed.

- `_template.json` is the canonical item example.
- publishable item files belong in `content/news/items/`.
- `scripts/news/build-news.mjs` validates those files and atomically generates the complete `frontend/news/` tree, including `index.json`.

The compiler runs only in the private Git checkout, never in the live Nginx webroot. It uses an exclusive PID lock, same-filesystem staging, complete staged-artifact validation, rollback backup and interrupted-build recovery before replacing the generated tree. Public readers see a release only after Git commit, CI and the exact-SHA deployment gate.

The generated public feed is intentionally summary-only. Full third-party article text must never be stored here.

Recommended categories:
- `ai`
- `technology`
- `economy-markets`
- `football`

Each item requires `retrievedAt`, named author and editor identities, a `corrections` history array, and at least one source with publisher, public URL and publication date. Summaries must be original and 80–600 characters.

Daily items use `kind: "daily"` (default if omitted). The daily edition is the current `news/YYYY-MM-DD/` page.

Weekly items add `"kind": "weekly"` and a `"week": "YYYY-Www"` label that must match the ISO week of their publication date. They generate a separate permanent page at `news/weekly/YYYY-MM-DD/` and a corresponding permanent article. The `index.json` feed exposes a parallel `weeklyEditions` array. Weekly summaries must be at least 240 characters to qualify as analysis paragraphs rather than headline rewrites.

The compiler writes:
- the visitor feed at `frontend/news/index.json`: all edition dates, but only the stories of the current daily and weekly edition, because every visitor's service worker downloads it (the archive's source of truth is this directory);
- the current landing at `/news/`;
- immutable daily paths at `/news/YYYY-MM-DD/`;
- section pages at `/news/category/<category>/` with the 30 latest stories, and one complete page per month at `/news/category/<category>/YYYY-MM/`;
- the list of weekly editions at `/news/weekly/`;
- RSS at `/news/rss.xml` with the 100 latest stories;
- `/news/sitemap.xml` and the root `/sitemap.xml`, where `lastmod` follows each story's `updatedAt`.

Publishing one day rewrites 14 existing files: the previous daily page, News home, feeds, sitemaps and the current section/month pages. A new weekly edition also refreshes the "Latest weekly" link of every earlier weekly page. Finished months, daily editions and articles do not change.

Inside an edition the highest `priority` leads; publication time only breaks ties. A dated `id` must carry the UTC date of `publishedAt`.

The compiler prints `Aizanoi News warning:` lines for publishable records that deserve a second look (a headline used before, a source dated after the story). They do not stop the build.

After the compiler, run `node scripts/search/build-search-index.mjs`: it reads the same item files and refreshes the global search index.

Build time is deterministic: `SOURCE_DATE_EPOCH` wins when set; otherwise it is derived from the newest item retrieval time (or Unix epoch for an empty collection).

Hermes should use `docs/HERMES_OPERATIONS.md` and `CONTENT_POLICY.md` for the publishing workflow.
