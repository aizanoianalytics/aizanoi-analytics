# Football Lab Build

Scope: fits nothing at run time; walks the season files through the frozen match model and writes the data of the [football lab](../../../frontend/analytics/football/lab/index.md).

- `history.mjs` — walks every league season by season, for the goals model, beside the Elo forecasts of `../elo.mjs`.
- `strength.mjs` — strength of each club from one season's results alone, for the time machine.
- `rules.mjs` — reviewed league rules: tie-breaks, places, deductions, leagues left out.
- `build-lab.mjs` — writes the data, and scores the model and the simulator on seasons since 2020-21.

```bash
node scripts/football/build-football.mjs   # first, when the match data changed
node scripts/football/lab/build-lab.mjs    # about 30 seconds
node scripts/football/lab/build-lab.mjs --check
```

`../update-football.mjs` runs both after every match-data update, because the simulator's opening ratings and the scores depend on the season files.

## Each summer

Update `CURRENT`, the `now` places and `DEDUCTIONS` in `rules.mjs` for the new season.
