# Prediction Arena Runner

Scope: opens rounds, takes forecasts from files and scores them. It calls no model, needs no key and has no network access. The record it writes is public, in `frontend/analytics/football/arena/`.

- `arena.mjs` — commands. `store.mjs` — sealed files and the ledger. `prompt-v1.md` — the text every AI entrant gets.

## A week

```bash
# 1. After updating the match data, save the upcoming fixtures from
#    https://www.football-data.co.uk/fixtures.csv and open the round. House entrants forecast now.
node scripts/football/arena/arena.mjs open --id 2027-w03 --fixtures fixtures.csv --leagues T1,E0,SP1,I1,D1 --title "Week 3, 2027"
# 2. The same text for every model. Paste it into a chat, or send it through an API.
node scripts/football/arena/arena.mjs prompt --id 2027-w03 > prompt.txt
# 3. Save each JSON answer untouched and record it. One entry per model and round.
node scripts/football/arena/arena.mjs submit --id 2027-w03 --entrant <id> --model "<exact model name>" --method chat --file answer.json
# 4. Commit and push before the first kick-off.
# 5. When the results are in the match data, score the round and commit.
node scripts/football/arena/arena.mjs settle --id 2027-w03
node scripts/football/arena/arena.mjs check
```

Add a model to `entrants.json` (`"kind": "ai"`) before its first forecast. `replay` makes a round from finished matches for testing; replays are never ranked with live rounds.

## Before the first live round

The fixtures file is Football-Data.co.uk's, for private use and not for data training products that use automated bots, scrapers or AI. Ask its owner before using it here, or write the fixtures by hand in the same columns: `Div,Date,Time,HomeTeam,AwayTeam`, UK time, odds optional.

## Rules

- `round.json` and every file in `p/` are written once. The ledger chains their SHA-256 sums, so `check` fails when one is edited, removed or reordered.
- The times are this machine's clock. The public proof is the push on GitHub, so push before kick-off.
- A new prompt is a new file and version. Never edit a used one.
- Forecasts after a match's kick-off are refused; missing ones score as one third each.
- A match played more than three days late, or awarded, is void for everyone.
- Never invent, repair or round an AI model's answer. An invalid answer is not recorded: send the prompt again.
- Record odds as data only: no tips, stakes or links to bookmakers.
