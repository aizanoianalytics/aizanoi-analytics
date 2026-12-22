# Updating the football data

`scripts/football/update-football.mjs` fetches season files from Football-Data.co.uk, checks them, stores them in `data/updates/`, recomputes every rating and rebuilds the published files, the simulator's and the time machine's included. It needs Node 22 and nothing else.

**Permission:** the site offers its files to private individuals, not for commercial use and not for "data training products using automated bots/scrapers/AI". Its owner gave permission on 22 December 2026 to fetch the files automatically and to show them here. The terms otherwise stand: do not resell the data or train on it, credit both sources wherever the data is shown, and ask again if the kind of fetching changes. `DATA_NOTES.md` records the provenance.

## Scheduled refresh

`scripts/football/scheduled-update.sh` does one run end to end without a person or a model in the loop, and `infra/systemd/aizanoi-football-update.service.example` with `.timer.example` runs it on **Monday and Thursday at 07:00 Europe/Istanbul** (`Persistent=true`, so a missed run catches up after boot). Nothing is enabled until the units are installed on the host:

```bash
sudo cp infra/systemd/aizanoi-football-update.service.example /etc/systemd/system/aizanoi-football-update.service
sudo cp infra/systemd/aizanoi-football-update.timer.example   /etc/systemd/system/aizanoi-football-update.timer
sudo systemctl daemon-reload
sudo systemctl enable --now aizanoi-football-update.timer
```

The service is a oneshot bounded by `TimeoutStartSec=5400` (90 minutes), `MemoryMax=3G`, `Nice=10` and `IOSchedulingClass=idle`.

**One run**

1. Its own clean clone at `/var/lib/aizanoi-football/checkout` takes `origin/main` and opens `data/football-YYYY-MM-DD`. Before the data site is asked for anything it checks `gh auth status` and a `git push --dry-run`; if either fails it stops there and says so.
2. `update-football.mjs` runs for this season; on the first run of a month it runs with `--fill-gaps`, so every incomplete season is asked for too.
3. No new match → it stops there: no commit, no PR, no deploy, no message.
4. With new data: the football tests run (`node --test --test-concurrency=1 tests/analytics-football-*.test.mjs` with `--max-old-space-size=2560`: one file at a time, because on a small host the data test and its neighbours together run v8 out of heap and it aborts), and the change must sit inside `analytics/football/data/updates/`, `frontend/analytics/football/data/` and `frontend/analytics/football/lab/data/` only.
5. A PR opens; `validate`, `browser-smoke` and `lighthouse` must all be listed and green (`browser-smoke` appears only once the others finish); the PR is squash merged on the head that was checked (`--match-head-commit`) and the merged commit is deployed by its exact SHA. `/`, `/analytics/` and `/analytics/football/` must answer 200, otherwise the previous release is put back.
6. The owner gets one line: new match count and the commit. Problems come with the reason.

**It leaves the PR open, merges nothing and deploys nothing** when a test or a check is red, the change leaves those three folders, the updater lists club names under "Please check", `main` carries unpublished work outside football, or a file is refused (the others still go through, and the refusal is reported). If the site answers 401, 403 or 429 the run stops at once and does not ask again that day.

**An updater error is never read as "nothing new":** a `Not fetched` file or `The rebuild failed` stops the run before any commit and says why; refused files alone do not stop it; a non-zero exit with no report at all is reported too. A GitHub check answer that is unreadable or empty is asked for again and is never counted as green.

**One message per bad run:** the script's exit trap and the unit's `ExecStopPost` (`scripts/football/service-stop-notify.sh`) both speak only once — whoever spoke first leaves `run-notified` behind so a run stopped by the unit's timeout or memory ceiling still gets exactly one line.

**State, logs, lock:** `/var/lib/aizanoi-football/` holds the clone, `update.lock` (a second copy leaves at once), `fill-gaps-month`, `site-refused-day` and `logs/`. The journal keeps the same output: `journalctl -u aizanoi-football-update`.

**Stop it, or run it by hand**

```bash
sudo systemctl disable --now aizanoi-football-update.timer   # stop the schedule, the unit stays installed
sudo systemctl start aizanoi-football-update.service         # one run now
bash scripts/football/scheduled-update.sh --dry-run          # fetch, check, test and say what it would do
bash scripts/football/scheduled-update.sh                    # a real run by hand
```

A run already in progress is finished (or stopped with `systemctl stop aizanoi-football-update.service`); a merged PR stays merged, so the webroot can be put back with the release directory named by the deploy script. Credentials for `gh` and for the deployment live on the host, never in this repository, and a notification never quotes them.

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
