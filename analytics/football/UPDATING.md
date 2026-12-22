# Updating the football data

`scripts/football/update-football.mjs` fetches season files from Football-Data.co.uk, checks them, stores them in `data/updates/`, recomputes every rating and rebuilds the published files, the simulator's and the time machine's included. It needs Node 22 and nothing else.

**Before the first run:** the site offers its files to private individuals, not for commercial use and not for "data training products using automated bots/scrapers/AI". Ask its owner for permission to fetch the files automatically and to show them. Nothing in this repository schedules the script.

## Commands

```bash
node scripts/football/update-football.mjs --fill-gaps --dry-run   # look first: fetch and check, write nothing
node scripts/football/update-football.mjs --fill-gaps             # once: this season and every incomplete one
node scripts/football/update-football.mjs                         # routine: this season
```

`--only T1,E0` limits the run to some divisions. The site refreshes its files at least twice a week, so twice a week is enough. A routine run asks for 38 files, one every three seconds, and files that did not change are not sent again.

## Publishing an update

`scripts/deploy-public.sh` refuses a tree with uncommitted changes, so treat an update like a news edition:

1. In a working clone, on a new branch from `main`, run the script.
2. Read its report. Exit code 0 means every file was fine; 1 means at least one was refused or not fetched, and the others were still stored.
3. Run `node --test tests/analytics-football-*.test.mjs`.
4. Commit `analytics/football/data/updates/`, `frontend/analytics/football/data/` and `frontend/analytics/football/lab/data/` together, open a pull request, merge when it is green, then deploy the merged commit.

If something looks wrong, throw the branch away. A run never changes `data/raw/`.

## What the script checks

A season is stored only when all of this holds; otherwise the old data stays and the report says why.

- The file has the expected columns and only the division asked for.
- Every date is real, inside the season and not after today; every score is plausible and agrees with the result letter.
- No club plays twice on one day.
- At most 2% of the matches we already hold for that season are absent from the file.
- No club appears under a spelling we do not know while its known name is missing. The report then names the line to add to `ALIASES` in `config.mjs`.

A refused file is asked for again on the next run, so after adding an alias run the script with `--only` and that division.

New club names, such as promoted clubs, are accepted but listed for a look.

A match counts as the same one when both clubs agree and the dates are at most ten days apart. The new row replaces the old values; where it is blank, the old value stays. So filling a gap never doubles a match.

If the site answers 401, 403 or 429, the script stops at once and asks for nothing more. Do not make it retry sooner.

## Not covered

- **European cups:** the country levels use `data/raw/europe.csv`. Refresh it once or twice a season with `import-europe.mjs`; see [`ELO.md`](ELO.md).
- **Argentina** changes its calendar often. Add each new season to `ARGENTINA` in `config.mjs`.
- **A league that goes quiet:** a season with no new results for four months is shown as stopped, and its clubs leave the current ratings. Nothing needs changing by hand.
